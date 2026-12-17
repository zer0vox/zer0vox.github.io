import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { EARTH_MAPS, LAYOUTS, WINGSPAN, layoutName, lens, photoMapping } from './shipLayout.js'
import { createGlobe, loadEarthMap } from './globe.js'

// The About hero's live layer: the Earth turning below the sky (globe.js) and
// the spacecraft leaving over it, public/models/spacecraft.glb (built from the
// user's own STL by scripts/build-spacecraft.mjs), drawn on one transparent
// canvas over the NASA photograph, through the photograph's own lens
// (shipLayout.js). The ship makes one clean movement: it flies along its own
// nose toward a vanishing point in the sky, and perspective shrinks and slows
// it. The globe only turns.
//
// Renders on demand only: frame() draws when the ship's progress or the
// globe's angle has actually moved, resize() draws at the new size, and
// nothing runs in between. The page decides when the globe's clock runs.
//
// Also loaded, unchanged, by scripts/render-spacecraft-poster.mjs (with
// `globe: false`) to render the still that stands in for the ship, so the two
// always match.

// The look. Dark, worked gunmetal lit as a hull in Earth's shadow would be:
// a cool key from the camera side, the site's --mist as a grazing rim, and the
// airglow's green-teal from below.
const LOOK = {
  hull: '#3e3f42',
  metalness: 0.5,
  roughness: 0.58,
  envIntensity: 0.7,
  // Wear: triplanar value noise in object space (the GLB has no UVs), so it
  // travels with the ship. Breaks up the clean, CG-perfect sheen.
  roughVar: 0.22,
  albedoVar: 0.3,
  wearFine: 38,
  // Per-pixel film grain, about the photograph's own (ISO 25600), so the hull
  // sits in the picture instead of on it.
  grain: 0.02,
  key: { color: '#e2e8ee', intensity: 2.4, dir: [-1.6, 2.6, 1.4] },
  rim: { color: '#bcd5e6', intensity: 1.0, dir: [2.5, 0.4, -2.0] },
  fill: { color: '#7fae9f', intensity: 0.4, dir: [0.3, -1, -0.2] },
  // Earthshine: the grey globe below, lighting the undersides a little.
  earth: { color: '#d9dee2', intensity: 0.55, dir: [0, -1, 0.35] },
  exposure: 1.0,
  // Engines: --blue. A small hot core on each recess floor, under the lip.
  engine: '#5fa8e0',
  core: '#eaf7ff',
  coreMain: 0.2,
  corePod: 0.6,
  halo: 1.9,
  haloIntensity: 0.1,
  plume: 0.5,
  // As it leaves, the engines open up, so that what is left at the end is a
  // small blue glint among the stars rather than a dark speck: core and halo
  // gain this much by progress 1, and the halo grows to hold its size.
  thrustCore: 1.5,
  thrustHalo: 3,
  thrustHaloSize: 1.5,
}

// The three nozzles, measured from the 300k-triangle master (anchors.json in
// the asset step; see MODELS.md). GLB space: Y up, nose toward -Z, exhaust
// toward +Z. `radius` is the opening, `floor` the bottom of the recess. Each
// pod has a hub and four vanes inside, so a glow on its floor shows as four
// bright slots.
const NOZZLES = [
  { id: 'main', position: [-0.0006, -0.0062, 0.4998], radius: 0.039, floor: { z: 0.4861, radius: 0.029 } },
  { id: 'pod-starboard', position: [0.3916, -0.0376, 0.3866], radius: 0.024, floor: { z: 0.3645, radius: 0.018 } },
  { id: 'pod-port', position: [-0.3914, -0.0376, 0.3865], radius: 0.025, floor: { z: 0.3642, radius: 0.019 } },
]

// What the hull sees: black space above, the grey globe below (its cloud and
// ocean averaged), and between them the airglow line.
const ENV_VERTEX = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const ENV_FRAGMENT = `varying vec3 vDir;
  void main(){
    vec3 d = normalize(vDir);
    float e = d.y;
    float limb = -0.07;
    vec3 space = vec3(0.0025, 0.0035, 0.0075);
    vec3 earth = vec3(0.035, 0.038, 0.042);
    float band = exp(-pow((e - limb - 0.018) / 0.03, 2.0));
    vec3 col = e > limb ? space : mix(earth, earth * 1.6, smoothstep(-0.6, limb, e));
    col += vec3(0.12, 0.30, 0.22) * band;
    gl_FragColor = vec4(col, 1.0);
  }`

const NOISE = /* glsl */ `
  float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float wear(vec3 p){ return 0.55 * vnoise(p * 7.0) + 0.3 * vnoise(p * 23.0) + 0.15 * vnoise(p * uWearFine); }
`

// Glows add light to the photo under the canvas without touching its alpha:
// colour ONE/ONE, alpha ZERO/ONE. On a premultiplied canvas a pixel with
// colour and no alpha is pure added light.
const ADDITIVE = {
  transparent: true,
  depthWrite: false,
  toneMapped: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
}

function radialTexture(stops) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, colour] of stops) gradient.addColorStop(at, colour)
  g.fillStyle = gradient
  g.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function hullMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: LOOK.hull,
    metalness: LOOK.metalness,
    roughness: LOOK.roughness,
    envMapIntensity: LOOK.envIntensity,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRoughVar = { value: LOOK.roughVar }
    shader.uniforms.uAlbedoVar = { value: LOOK.albedoVar }
    shader.uniforms.uWearFine = { value: LOOK.wearFine }
    shader.uniforms.uGrain = { value: LOOK.grain }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\nuniform float uRoughVar, uAlbedoVar, uWearFine, uGrain;\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat w = wear(vObj);\ndiffuseColor.rgb *= 1.0 + (w - 0.5) * 2.0 * uAlbedoVar;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (w - 0.5) * 2.0 * uRoughVar, 0.08, 1.0);')
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n{ vec2 g = gl_FragCoord.xy; float n = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453); float c = fract(sin(dot(g, vec2(39.346, 11.135))) * 24634.6345); gl_FragColor.rgb += (vec3(n) + vec3(0.0, 0.25, 0.5) * (c - 0.5) - 0.5) * uGrain; }'
      )
  }
  return material
}

// A faint exhaust: bright at the nozzle, gone a short way back, and only
// along the line of sight through it.
function plumeMaterial(color, strength) {
  return new THREE.ShaderMaterial({
    ...ADDITIVE,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float t = 1.0 - vUv.y;
        float along = pow(1.0 - t, 2.4);
        float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
        gl_FragColor = vec4(uColor * along * core * uStrength, 0.0);
      }`,
  })
}

const EARTH_MAP_BANDS = { large: EARTH_MAPS.large.band, small: EARTH_MAPS.small.band }

// Which earth map a viewport gets: the large one only for a big window
// showing the wide cut (shipLayout.js EARTH_MAPS). Phones, on their side too,
// get the small one.
const LARGE_MAP_FROM = 1000
const mapFor = (cut, width) => (cut === 'wide' && width >= LARGE_MAP_FROM ? 'large' : 'small')

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {string} options.modelUrl
 * @param {{ large: string, small: string }} [options.maps]  earth map URLs;
 *   leave out for the ship alone (the poster script)
 * @param {[number, number]} [options.size]  the first size it will be drawn
 *   at, CSS px, so the right earth map is fetched with the model
 * @param {number} [options.maxPixelRatio]
 * @returns the scene's handle. `ready` settles once the model (and the earth
 *   map) are in and the shaders are compiled; nothing draws before then.
 */
export function createShipScene(canvas, { modelUrl, maps = null, size = [0, 0], maxPixelRatio = 1.75 }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = LOOK.exposure

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200)
  const disposables = []
  const own = (thing) => {
    disposables.push(thing)
    return thing
  }

  // Environment.
  {
    const envScene = new THREE.Scene()
    const material = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: ENV_VERTEX, fragmentShader: ENV_FRAGMENT })
    const geometry = new THREE.SphereGeometry(10, 48, 24)
    envScene.add(new THREE.Mesh(geometry, material))
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = own(pmrem.fromScene(envScene, 0, 0.1, 100)).texture
    pmrem.dispose()
    geometry.dispose()
    material.dispose()
  }

  // Lights, all following the ship so its lighting holds as it recedes.
  const lights = ['key', 'rim', 'fill', 'earth'].map((name) => {
    const light = new THREE.DirectionalLight(LOOK[name].color, LOOK[name].intensity)
    scene.add(light, light.target)
    return { light, dir: new THREE.Vector3(...LOOK[name].dir).normalize() }
  })

  const ship = new THREE.Group()
  scene.add(ship)

  // The Earth, drawn first and behind everything.
  const globe = maps ? createGlobe() : null
  if (globe) scene.add(globe.mesh)
  const earthMaps = {}
  let mapShown = null
  function showMap(key) {
    if (!globe) return Promise.resolve()
    if (!earthMaps[key]) {
      earthMaps[key] = loadEarthMap(renderer, maps[key]).then((texture) => {
        if (disposed) texture.dispose()
        else own(texture)
        return texture
      })
    }
    return earthMaps[key].then((texture) => {
      if (disposed || mapShown === key) return
      // A later size may have asked for the other map meanwhile.
      if (key !== wantedMap()) return
      mapShown = key
      globe.setMap(texture, EARTH_MAP_BANDS[key])
      render()
    })
  }
  const wantedMap = () => mapFor(LAYOUTS[layoutName(state.width, state.height)].cut, state.width)

  const coreTexture = own(radialTexture([[0, '#ffffff'], [0.12, '#dff1ff'], [0.34, '#86bde8'], [0.62, '#2a5a85'], [1, '#000000']]))
  const haloTexture = own(radialTexture([[0, '#ffffff'], [0.07, '#9fd0f2'], [0.22, '#2f5f86'], [0.5, '#0b1a28'], [1, '#000000']]))
  const engines = []

  function addEngines() {
    const blue = new THREE.Color(LOOK.engine)
    for (const n of NOZZLES) {
      const main = n.id === 'main'
      const group = new THREE.Group()
      group.position.set(...n.position)
      ship.add(group)

      // The hot core, on the recess floor: the lip shadows its edge, and in
      // the pods the vanes cut it into slots.
      const coreMaterial = own(new THREE.MeshBasicMaterial({ ...ADDITIVE, map: coreTexture, color: new THREE.Color(LOOK.core) }))
      const core = new THREE.Mesh(own(new THREE.CircleGeometry(n.floor.radius * 1.05, 40)), coreMaterial)
      core.position.z = n.floor.z - n.position[2] + 0.0008
      group.add(core)

      // Light scattering in the lens, not a shape in space: only there while
      // the nozzle faces the camera (see setEngines).
      const haloMaterial = own(new THREE.SpriteMaterial({ ...ADDITIVE, map: haloTexture, color: blue.clone() }))
      const halo = new THREE.Sprite(haloMaterial)
      halo.position.z = 0.012
      group.add(halo)
      engines.push({
        group,
        core: coreMaterial,
        coreStrength: main ? LOOK.coreMain : LOOK.corePod,
        halo,
        haloSize: n.radius * LOOK.halo * (main ? 1 : 0.92),
        haloStrength: LOOK.haloIntensity * (main ? 1 : 0.8),
      })

      const length = main ? 0.22 : 0.15
      const plumeGeometry = own(new THREE.CylinderGeometry(n.radius * 0.35, n.radius * 0.95, length, 32, 1, true))
      plumeGeometry.rotateX(Math.PI / 2)
      plumeGeometry.translate(0, 0, length / 2)
      group.add(new THREE.Mesh(plumeGeometry, own(plumeMaterial(LOOK.engine, LOOK.plume * (main ? 1 : 0.85)))))

      // Blue thrown onto the collars and nowhere else: with decay 2 a light
      // this close is strong, so it is kept faint and short.
      const light = new THREE.PointLight(LOOK.engine, main ? 0.003 : 0.002, 0.18, 2)
      light.position.z = 0.03
      group.add(light)
    }
  }

  const toCamera = new THREE.Vector3()
  const exhaust = new THREE.Vector3()
  const origin = new THREE.Vector3()
  function setEngines(progress) {
    for (const e of engines) {
      e.core.color.set(LOOK.core).multiplyScalar(e.coreStrength * (1 + LOOK.thrustCore * progress))
      e.group.getWorldPosition(origin)
      toCamera.copy(camera.position).sub(origin).normalize()
      exhaust.set(0, 0, 1).transformDirection(e.group.matrixWorld)
      const facing = Math.max(0, exhaust.dot(toCamera))
      e.halo.material.color.set(LOOK.engine).multiplyScalar(e.haloStrength * (1 + LOOK.thrustHalo * progress) * facing ** 1.5)
      e.halo.scale.setScalar(e.haloSize * (1 + LOOK.thrustHaloSize * progress))
    }
  }

  let model = null
  let disposed = false
  const ratioFor = (devicePixelRatio) => Math.min(maxPixelRatio, devicePixelRatio)
  const state = {
    progress: 0,
    angle: 0,
    drawn: NaN,
    drawnAngle: NaN,
    width: size[0],
    height: size[1],
    ratio: ratioFor(window.devicePixelRatio || 1),
    sized: false,
  }

  const ready = (async () => {
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    const [gltf] = await Promise.all([loader.loadAsync(modelUrl), state.width ? showMap(wantedMap()) : null])
    if (disposed) return false
    model = gltf.scene
    model.traverse((o) => {
      if (!o.isMesh) return
      own(o.geometry)
      o.material = own(hullMaterial())
    })
    ship.add(model)
    addEngines()
    // Compiled off the critical path where the browser can (parallel shader
    // compile), so the first frame is not one long task. Without the extension
    // compileAsync only polls, and three warns, so compile plainly instead.
    if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera)
    else renderer.compile(scene, camera)
    return !disposed
  })()

  const up = new THREE.Vector3(0, 1, 0)
  const zAxis = new THREE.Vector3(0, 0, 1)
  const lookAt = new THREE.Matrix4()
  const roll = new THREE.Quaternion()
  const start = new THREE.Vector3()
  const heading = new THREE.Vector3()

  function place() {
    const { width: vw, height: vh, progress } = state
    const layout = LAYOUTS[layoutName(vw, vh)]
    const cam = lens(layout, vw, vh)
    globe?.update(layout.cut, photoMapping(layout, vw, vh), vh, state.ratio, state.angle)

    // The photo's camera, its principal point off-centre where cover-fit put it.
    const fullW = 2 * Math.max(cam.cx, vw - cam.cx)
    const fullH = 2 * Math.max(cam.cy, vh - cam.cy)
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fullH / 2 / cam.f))
    camera.aspect = fullW / fullH
    camera.setViewOffset(fullW, fullH, fullW / 2 - cam.cx, fullH / 2 - cam.cy, vw, vh)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    const toRay = (sx, sy, out) => out.set((sx - cam.cx) / cam.f, -(sy - cam.cy) / cam.f, -1).normalize()
    toRay(layout.S[0] * vw, layout.S[1] * vh, start)
    toRay(layout.V[0] * vw, layout.V[1] * vh, heading)
    const depth = (cam.f * WINGSPAN) / (layout.span * vw)
    start.multiplyScalar(depth / -start.z)
    ship.position.copy(start).addScaledVector(heading, layout.travel * depth * progress)
    lookAt.lookAt(origin.set(0, 0, 0), heading, up)
    ship.quaternion.setFromRotationMatrix(lookAt).multiply(roll.setFromAxisAngle(zAxis, THREE.MathUtils.degToRad(layout.roll)))
    ship.updateMatrixWorld(true)

    for (const { light, dir } of lights) {
      light.target.position.copy(ship.position)
      light.position.copy(ship.position).addScaledVector(dir, 5)
      light.target.updateMatrixWorld()
    }
    setEngines(progress)
  }

  function render() {
    if (!model || disposed || !state.sized || (globe && !mapShown)) return false
    place()
    renderer.render(scene, camera)
    state.drawn = state.progress
    state.drawnAngle = state.angle
    return true
  }

  return {
    ready,
    /**
     * Draws a frame only if the ship's progress or the globe's angle (radians)
     * has moved since the last one.
     */
    frame(progress, angle = state.angle) {
      state.progress = progress
      state.angle = angle
      if (Math.abs(progress - state.drawn) <= 1e-4 && Math.abs(angle - state.drawnAngle) <= 1e-6) return false
      return render()
    },
    setProgress(progress) {
      return this.frame(progress)
    },
    resize(width, height, devicePixelRatio = window.devicePixelRatio || 1) {
      const ratio = ratioFor(devicePixelRatio)
      if (state.sized && width === state.width && height === state.height && ratio === state.ratio) return false
      state.width = width
      state.height = height
      state.ratio = ratio
      state.sized = true
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      // A new size can call for the other earth map; the one on screen stays
      // until it is in.
      if (globe && wantedMap() !== mapShown) showMap(wantedMap())
      return render()
    },
    render,
    /** The ship's box on screen, in CSS pixels: [x, y, width, height]. For tools. */
    screenBox() {
      if (!model) return null
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      const v = new THREE.Vector3()
      model.traverse((o) => {
        if (!o.isMesh) return
        const p = o.geometry.attributes.position
        for (let i = 0; i < p.count; i += 3) {
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera)
          const x = ((v.x + 1) / 2) * state.width
          const y = ((1 - v.y) / 2) * state.height
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
        }
      })
      return [x0, y0, x1 - x0, y1 - y0]
    },
    dispose() {
      disposed = true
      for (const thing of disposables) thing.dispose?.()
      globe?.dispose()
      scene.environment = null
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
