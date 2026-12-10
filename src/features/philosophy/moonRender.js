import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'

// The real moon, rendered with three.js. The surface is NASA's CGI Moon Kit
// (Scientific Visualization Studio, public domain): the Lunar Reconnaissance
// Orbiter camera's colour mosaic, and the LOLA laser altimeter's height map for
// the relief that shows along the terminator. Moon.jsx fetches and decodes the
// maps and hands them in.
//
// One renderer serves every moon on the page. Each moon asks it for a frame at
// a phase and a size and copies the result onto its own 2D canvas, so the page
// holds one WebGL context however many moons it shows. Nothing renders on a
// loop: a frame is drawn only when a moon's phase or size changes.
//
// Shading is Lommel-Seeliger, the reflectance law for the lunar regolith, not
// the Lambert shading of an ordinary sphere. It is why the full moon looks like
// a flat disc instead of a ball darkening towards its edge.

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D colourMap;
  uniform sampler2D heightMap;
  uniform vec3 sunDir;
  uniform vec2 texel;
  uniform float relief;
  uniform float earthshine;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    vec3 n = normalize(vNormal);
    // Antialiasing shades a pixel on the outline at its centre, which can fall
    // just off the disc, where the interpolated normal points behind the limb
    // and would catch a sun that is behind the moon.
    n = normalize(vec3(n.xy, max(n.z, 0.0)));

    // East and north on the surface, for tilting the normal by the slope of the
    // height map. East is the direction the map's u grows in.
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
    vec3 north = cross(n, east);
    float h = texture2D(heightMap, vUv).r;
    float dEast = texture2D(heightMap, vUv + vec2(texel.x, 0.0)).r - h;
    float dNorth = texture2D(heightMap, vUv + vec2(0.0, texel.y)).r - h;
    // Relief fades out towards the limb, where the map is seen edge-on and its
    // slopes would only read as noise.
    float edge = smoothstep(0.1, 0.5, n.z);
    vec3 surface = normalize(n - relief * edge * (dEast * east + dNorth * north));

    // Incidence and emergence both from the same (tilted) facet: with the sun
    // behind the viewer they are equal, every facet returns the same light, and
    // the full moon is flat, as the real one is.
    float mu0 = max(dot(surface, sunDir), 0.0);  // cosine of the sun's incidence
    float mu = max(surface.z, 0.05);             // cosine of emergence: the camera is on +z
    // Slopes may catch the light a little past the terminator, as peaks do, but
    // not far into the night side.
    float day = smoothstep(-0.06, 0.04, dot(n, sunDir));
    float sunlit = 2.0 * mu0 / (mu0 + mu) * day;

    vec3 albedo = texture2D(colourMap, vUv).rgb;
    // Earthshine: sunlight back from the Earth, faint and from straight ahead.
    // It is what shows the unlit part of a young moon as a dim grey disc.
    vec3 colour = albedo * (sunlit + earthshine * n.z);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>

    // The night side is never darker than the sky it is seen against: the air
    // in front of it glows like the air around it. So only what is lit covers
    // what is behind, and the dark side lets the page's own sky through, over
    // the night colour or over a photograph alike. (The page masks its stars
    // out behind the moon, so none shows through.) The canvas is premultiplied,
    // so the colour must not exceed the alpha.
    float bright = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
    float cover = max(0.05, smoothstep(0.0, 0.12, bright));
    gl_FragColor = vec4(min(gl_FragColor.rgb, vec3(cover)), cover);
  }
`

// A map as a texture. `flipped` says the image was already turned upside down
// as it was decoded (an ImageBitmap), which WebGL needs and cannot do itself
// for a bitmap.
function mapTexture({ image, flipped }, colorSpace) {
  const t = new Texture(image)
  t.colorSpace = colorSpace
  t.flipY = !flipped
  // Mipmapped: the map is larger than any moon on the page, and sampling it
  // unfiltered sparkles.
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

// Hand the main thread back between the expensive steps of getting ready, so
// none of them adds up to one long task.
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * The shared renderer, made from the two decoded maps. It resolves once the
 * maps are on the GPU and the shader is compiled, so the first moon drawn costs
 * no more than any other.
 */
export async function createMoonRenderer({ colour, height }) {
  const colourMap = mapTexture(colour, SRGBColorSpace)
  const heightMap = mapTexture(height, NoColorSpace)

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      colourMap: { value: colourMap },
      heightMap: { value: heightMap },
      sunDir: { value: new Vector3(0, 0, 1) },
      texel: { value: new Vector2(1 / height.image.width, 1 / height.image.height) },
      relief: { value: 9 },
      earthshine: { value: 0.01 },
    },
  })

  // The map's longitude 0, the middle of the near side, sits at u = 0.5, which
  // three.js wraps to +x. A quarter turn brings it round to face the camera.
  const moon = new Mesh(new SphereGeometry(1, 96, 64), material)
  moon.rotation.y = -Math.PI / 2

  const scene = new Scene()
  scene.add(moon)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  camera.position.z = 3

  // The WebGL context can be taken away: the browser drops the oldest one when
  // a page makes too many (the About page's scene makes several), and a GPU
  // reset drops them all. Then a new renderer is made on a new canvas; three.js
  // uploads the maps to it again from the images it still holds.
  let renderer = null
  const current = () => {
    if (renderer && !renderer.getContext().isContextLost()) return renderer
    renderer?.dispose()
    const canvas = document.createElement('canvas')
    // A new canvas is 300 by 150: square it before anything reads its size.
    canvas.width = 1
    canvas.height = 1
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = SRGBColorSpace
    return renderer
  }

  current()
  await breathe()
  renderer.initTexture(colourMap)
  await breathe()
  renderer.initTexture(heightMap)
  await breathe()
  // Compiles without blocking where the browser can link shaders in parallel.
  await renderer.compileAsync(scene, camera)

  return {
    /**
     * Render the moon at `phase` (0 new, 0.25 first quarter, 0.5 full, 0.75 last
     * quarter) into a square `px` pixels across. Returns the renderer's canvas,
     * to be copied out at once (the next call draws over it), or null if the
     * context was lost while drawing.
     */
    render(phase, px) {
      const r = current()
      const canvas = r.domElement
      if (canvas.width !== px || canvas.height !== px) r.setSize(px, px, false)
      // The sun goes round from behind the moon (new) to the right (first
      // quarter, lit on the right as seen from the north), to behind the
      // viewer (full), to the left (last quarter).
      const a = phase * Math.PI * 2
      material.uniforms.sunDir.value.set(Math.sin(a), 0, -Math.cos(a))
      r.render(scene, camera)
      return r.getContext().isContextLost() ? null : canvas
    },
  }
}
