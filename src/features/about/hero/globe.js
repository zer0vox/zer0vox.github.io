import * as THREE from 'three'
import { GLOBE_LOOK, globeGeometry, PHOTO } from './shipLayout.js'

// The Earth under the About hero's sky: a real globe, drawn as one
// full-screen pass that ray-traces a sphere through the photograph's own lens
// (so its silhouette is exact at any size, with no mesh to facet and no
// texture seam), textured with the grayscale map that
// scripts/build-earth-maps.mjs makes from NASA's Blue Marble data.
//
// The same pass renders it twice over:
//   - live, behind the spacecraft in the hero's canvas, turning slowly;
//   - baked, at angle 0, into the hero's photograph by
//     scripts/build-hero-orbit.mjs, so the first paint already has the globe
//     and the live canvas fades in over an identical picture.
// The airglow line above the limb never changes as the globe turns, so it
// lives only in the baked photograph; the live pass draws the globe alone
// (`airglow: false`), or the line would be added twice.

const VERTEX = /* glsl */ `
  void main() {
    // One triangle that covers the screen.
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec2 uBand;        // the map's latitude range: south, north (radians)
  uniform vec3 uCenter;      // the sphere's centre, camera space, radius 1
  uniform mat3 uToBody;      // camera space -> the globe's own frame (y = north)
  uniform vec2 uPrincipal;   // the lens's centre, drawing-buffer pixels
  uniform float uFocal;      // its focal length, drawing-buffer pixels
  uniform vec3 uSun;         // toward the light, camera space
  uniform float uAmbient;
  uniform vec3 uInk;         // what map white becomes (linear)
  uniform vec3 uPaper;       // what map black becomes (linear)
  uniform float uContrast;
  uniform float uLimb;       // how much the globe dims toward its edge
  uniform float uAirglow;    // 0 live, 1 baked
  uniform vec3 uGlowColor;   // linear
  uniform float uGlowAlt;    // the line's height above the surface, radii
  uniform float uGlowWidth;
  uniform float uGlowHalo;

  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  void main() {
    vec2 p = gl_FragCoord.xy;
    vec3 rd = normalize(vec3((p - uPrincipal) / uFocal, -1.0));
    float b = dot(rd, uCenter);
    float cc = dot(uCenter, uCenter);
    // How close the ray passes to the centre, in radii.
    float d = sqrt(max(cc - b * b, 0.0));
    // One pixel's width at that distance, for an anti-aliased edge.
    float pixel = b / uFocal;
    float cover = clamp((1.0 - d) / pixel + 0.5, 0.0, 1.0);

    // The hit, clamped to the silhouette so derivatives stay smooth at the edge.
    float t = b - sqrt(max(1.0 - d * d, 0.0));
    vec3 n = normalize(t * rd - uCenter);
    vec3 q = uToBody * n;
    float lat = asin(clamp(q.y, -1.0, 1.0));
    float lon = atan(q.x, q.z);
    float u = lon / 6.2831853 + 0.5;
    float v = (uBand.y - lat) / (uBand.y - uBand.x);
    // Longitude wraps at the antimeridian: take derivatives from whichever of
    // two parameterisations is continuous here, so no seam line appears.
    vec2 uv = vec2(u, v);
    vec2 uvAlt = vec2(fract(u + 0.5), v);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec2 dxAlt = dFdx(uvAlt), dyAlt = dFdy(uvAlt);
    if (abs(dxAlt.x) + abs(dyAlt.x) < abs(dx.x) + abs(dy.x)) { dx = dxAlt; dy = dyAlt; }
    float g = textureGrad(uMap, vec2(u, clamp(v, 0.0, 1.0)), dx, dy).r;

    // Map value -> light: the map is sRGB-encoded grey.
    float lum = pow(g, 2.2);
    lum = pow(lum, uContrast);
    float mu = max(dot(n, -rd), 0.0);
    float light = uAmbient + (1.0 - uAmbient) * max(dot(n, uSun), 0.0);
    light *= mix(1.0, smoothstep(0.0, 0.45, mu), uLimb);
    vec3 surface = mix(uPaper, uInk, lum) * light;

    // The airglow: a thin line of light a little above the limb, on rays that
    // miss the globe. Pure added light (colour, no alpha).
    // A thin bright core, and a faint haze either side of it.
    float alt = d - 1.0;
    float off = alt - uGlowAlt;
    float glow = exp(-pow(off / uGlowWidth, 2.0)) + uGlowHalo * exp(-abs(off) / (uGlowWidth * 3.5));
    glow *= uAirglow * step(0.0, alt);

    vec3 col = toSRGB(surface) * cover + toSRGB(uGlowColor * glow) * (1.0 - cover);
    gl_FragColor = vec4(col, cover);
  }
`

/**
 * Loads one of the earth maps as a single-channel texture: decoded off the
 * main thread (createImageBitmap), stored on the GPU as R8, mipmapped and
 * anisotropically filtered (the surface near the crest is seen almost edge
 * on). The decoded copy is let go once it is on the GPU.
 */
export async function loadEarthMap(renderer, url) {
  const loader = new THREE.ImageBitmapLoader()
  loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const bitmap = await loader.loadAsync(url)
  const texture = new THREE.Texture(bitmap)
  texture.format = THREE.RedFormat
  texture.colorSpace = THREE.NoColorSpace
  texture.flipY = false
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  texture.needsUpdate = true
  texture.onUpdate = () => {
    texture.onUpdate = null
    bitmap.close?.()
  }
  return texture
}

/**
 * The globe as a mesh to add to a scene (drawn first, no depth).
 * @param {{ airglow?: boolean }} options  airglow: true for the bake only.
 */
export function createGlobe({ airglow = false } = {}) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))

  const look = GLOBE_LOOK
  const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear()
  const uniforms = {
    uMap: { value: null },
    uBand: { value: new THREE.Vector2() },
    uCenter: { value: new THREE.Vector3() },
    uToBody: { value: new THREE.Matrix3() },
    uPrincipal: { value: new THREE.Vector2() },
    uFocal: { value: 1 },
    uSun: { value: new THREE.Vector3(...look.sun).normalize() },
    uAmbient: { value: look.ambient },
    uInk: { value: new THREE.Vector3(...linear(look.ink).toArray()) },
    uPaper: { value: new THREE.Vector3(...linear(look.paper).toArray()) },
    uContrast: { value: look.contrast },
    uLimb: { value: look.limb },
    uAirglow: { value: airglow ? 1 : 0 },
    uGlowColor: { value: new THREE.Vector3(...linear(look.glow.color).toArray()).multiplyScalar(look.glow.intensity) },
    uGlowAlt: { value: 0 },
    uGlowWidth: { value: 0 },
    uGlowHalo: { value: look.glow.halo },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1

  // The globe's frame at angle 0, and scratch space for turning it.
  let shape = null
  let shapeKey = ''
  const ex = new THREE.Vector3()
  const ez = new THREE.Vector3()
  const ax = new THREE.Vector3()
  const az = new THREE.Vector3()

  return {
    mesh,
    setMap(texture, band) {
      uniforms.uMap.value = texture
      uniforms.uBand.value.set(THREE.MathUtils.degToRad(band[0]), THREE.MathUtils.degToRad(band[1]))
    },
    /**
     * @param {string} cut       which photo cut is on screen ('wide' | 'tall')
     * @param {{ s: number, toScreen: Function }} map  photo px -> CSS px
     * @param {number} height    the drawing area, CSS px
     * @param {number} ratio     device pixels per CSS px
     * @param {number} angle     how far it has turned, radians
     */
    update(cut, map, height, ratio, angle) {
      if (shapeKey !== cut) {
        shape = globeGeometry(cut)
        shapeKey = cut
        uniforms.uCenter.value.fromArray(shape.center)
        uniforms.uGlowAlt.value = shape.glowAlt
        uniforms.uGlowWidth.value = shape.glowWidth
      }
      const [cx, cy] = map.toScreen(PHOTO.width / 2, PHOTO.height / 2)
      uniforms.uPrincipal.value.set(cx * ratio, (height - cy) * ratio)
      uniforms.uFocal.value = shape.focalPx * map.s * ratio
      // Turn the frame about the north axis: eastward, like the Earth.
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      ex.fromArray(shape.ex)
      ez.fromArray(shape.ez)
      ax.copy(ex).multiplyScalar(c).addScaledVector(ez, -s)
      az.copy(ez).multiplyScalar(c).addScaledVector(ex, s)
      const ey = shape.ey
      // Rows are the body axes: q = M * n gives body coordinates.
      uniforms.uToBody.value.set(ax.x, ax.y, ax.z, ey[0], ey[1], ey[2], az.x, az.y, az.z)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
