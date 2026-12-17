// Builds the About hero's background from NASA photograph iss073e0830977
// (Earth's night limb from the International Space Station, 27 September
// 2025, over the Indian Ocean, with the southern Milky Way and the Carina
// Nebula above the airglow), with the hero's globe baked in, and the
// about-story horizon cut from the result.
//
//   npm run build:hero-orbit
//   npm run build:hero-orbit -- --out some/dir     (look before replacing)
//
// Run npm run build:earth-maps first: the globe is drawn with those maps.
//
// The 17.8 MB original is not in git. Download it once into models-src/ (the
// folder is gitignored, like the spacecraft's STL master):
//
//   https://images-assets.nasa.gov/image/iss073e0830977/iss073e0830977~orig.jpg
//   -> models-src/iss073e0830977.jpg
//
// NASA material is not protected by copyright unless noted, and the record
// notes none. Credit: Image courtesy of the Earth Science and Remote Sensing
// Unit, NASA Johnson Space Center (photographer: JAXA astronaut Kimiya Yui).
//
// What the grade does, and does not do. The sky is still the photograph:
// nothing is painted into it, moved or removed. Four adjustments, all per
// pixel or global:
//
//   1. A 3 px median at full resolution, before anything else: the frame is
//      ISO 25600, and its single-pixel noise otherwise survives the downscale
//      as grit. Stars are several pixels across at this size and come through.
//   2. Hue only, where the site's palette rules a colour out: the Milky Way's
//      violet and periwinkle (red keeping up with blue) lose most of their red,
//      so they read steel blue, and the warm, khaki half of the airglow is
//      pulled toward sage green. Greys stay grey.
//   3. A black point, so the sky sits on the page's own near-black.
//   4. Only the sky: the photo's own limb, its airglow and the ocean below go
//      to the page's black, from a little above the airglow down (the limb is
//      found in the photo itself, per column, not assumed). The hero's Earth is
//      the globe (src/features/about/hero/globe.js), and two horizons would
//      fight.
//
// Then the globe, at the angle the live one starts from, is rendered over
// each cut in headless Chromium with the site's own module, so the first
// paint already has it and the live canvas fades in over the same picture.
//
// Writes WebP into src/assets/about/:
//   hero-orbit-wide-{1280,1920,2560}.webp  landscape cut (most of the frame)
//   hero-orbit-tall-{600,720}.webp          portrait cut around the Carina Nebula
//   story-airglow-{1600,2560}.webp          the globe's crest and airglow line,
//                                           for the about-story horizon
//
// Every cut's rectangle (in source pixels) is exported as CUTS below and
// mirrored in src/features/about/hero/shipLayout.js, which places the
// spacecraft and the globe through the photo's own lens: change one, change
// the other.

import { existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { IMPORT_MAP, PAGE_HELPERS, root, serveRepo } from './lib/serve-repo.mjs'

const SOURCE = resolve(root, 'models-src/iss073e0830977.jpg')

export const CUTS = {
  // Full width, sky-heavy: the globe's crest lands about 58% down.
  wide: { left: 0, top: 0, width: 8256, height: 4800, sizes: [2560, 1920, 1280], quality: 62, globe: 'wide', map: 'large' },
  // Phone portrait, centred just left of the Carina Nebula.
  // Capped at 720 wide: a DPR-3 phone would otherwise pull a 250 to 430 kB file
  // for a background it shows at 422 CSS pixels.
  tall: { left: 3200, top: 0, width: 2214, height: 4428, sizes: [720, 600], quality: 62, globe: 'tall', map: 'small' },
  // The globe's crest and the airglow line over it, for the horizon under
  // about-story: the middle of the wide cut, around the crest.
  band: { left: 1376, top: 2560, width: 5504, height: 900, sizes: [2560, 1600], quality: 62, globe: 'wide', map: 'large' },
}

function parseArgs(argv) {
  const args = { out: resolve(root, 'src/assets/about') }
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === '--out') args.out = resolve(process.cwd(), argv[i + 1])
    else throw new Error(`build-hero-orbit: unknown option ${argv[i]}`)
  }
  return args
}

const rawOf = ({ width, height, channels }) => ({ width, height, channels })

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 2. Hue. In display (sRGB) values, 0-255.
//    violet: both red and blue exceed green; most of red's share of that goes.
//    blue:   blue leads; red gives up part of blue's lead, so the Milky Way's
//            faint glow reads steel blue rather than periwinkle.
//    warm:   red exceeds blue; most of the difference goes, which turns the
//            olive half of the airglow toward green and leaves greys grey.
//    green:  green leads; a little of its lead moves from red to blue, so
//            the airglow's lower half reads sage rather than khaki.
const VIOLET = 0.9
const BLUE = 0.55
const WARM = 0.6
const GREEN_RED = 0.4
const GREEN_BLUE = 0.3
// 3. Black point: v * GAIN + LIFT.
const GAIN = 1.13
const LIFT = -14

function grade(data, channels) {
  for (let i = 0; i < data.length; i += channels) {
    let r = data[i]
    const g = data[i + 1]
    let b = data[i + 2]
    const v = Math.min(r - g, b - g)
    if (v > 0) r -= v * VIOLET
    const lead = b - Math.max(r, g)
    if (lead > 0) r -= lead * BLUE
    if (r > b) r = b + (r - b) * (1 - WARM)
    const green = g - Math.max(r, b)
    if (green > 0) {
      r -= green * GREEN_RED
      b += green * GREEN_BLUE
    }
    data[i] = r * GAIN + LIFT
    data[i + 1] = g * GAIN + LIFT
    data[i + 2] = b * GAIN + LIFT
  }
}

// The airglow's bright line, per column: the greenest row (green over the
// mean of red and blue) in a band around where the limb is, smoothed with a
// quadratic fit, since the limb is an arc. Returned in full-resolution rows.
async function findLimb(graded, info) {
  const step = 8
  const small = await sharp(graded, { raw: rawOf(info) })
    .resize(Math.round(info.width / step), Math.round(info.height / step), { kernel: 'cubic' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { data, info: s } = small
  const xs = []
  const ys = []
  for (let x = 2; x < s.width - 2; x += 2) {
    let best = -1e9
    let at = 0
    for (let y = Math.round(s.height * 0.4); y < Math.round(s.height * 0.75); y++) {
      let score = 0
      for (let dx = -2; dx <= 2; dx++) {
        const i = (y * s.width + x + dx) * s.channels
        score += data[i + 1] - (data[i] + data[i + 2]) / 2 + data[i + 1] * 0.5
      }
      if (score > best) {
        best = score
        at = y
      }
    }
    xs.push(x * step)
    ys.push(at * step)
  }
  // Least squares y = a + b x + c x^2.
  let n = 0, sx = 0, sx2 = 0, sx3 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0
  for (let k = 0; k < xs.length; k++) {
    const x = xs[k] / info.width
    const y = ys[k]
    n += 1; sx += x; sx2 += x * x; sx3 += x ** 3; sx4 += x ** 4
    sy += y; sxy += x * y; sx2y += x * x * y
  }
  const M = [[n, sx, sx2], [sx, sx2, sx3], [sx2, sx3, sx4]]
  const V = [sy, sxy, sx2y]
  const det3 = (m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  const D = det3(M)
  const coef = [0, 1, 2].map((c) => det3(M.map((row, r) => row.map((v, k) => (k === c ? V[r] : v)))) / D)
  return (x) => {
    const u = x / info.width
    return coef[0] + coef[1] * u + coef[2] * u * u
  }
}

// 4. Only the sky: from FADE_FROM above the airglow's bright line to FADE_TO
//    above it, the photo goes to the page's black (--bg, #050506).
const FADE_FROM = 520
const FADE_TO = 190
const BLACK = [5, 5, 6]

function skyOnly(graded, info, limbAt) {
  const { width, height, channels } = info
  for (let x = 0; x < width; x++) {
    const line = limbAt(x)
    for (let y = Math.max(0, Math.floor(line - FADE_FROM)); y < height; y++) {
      const w = smoothstep(line - FADE_FROM, line - FADE_TO, y)
      const i = (y * width + x) * channels
      for (let c = 0; c < 3; c++) graded[i + c] = Math.round(graded[i + c] + (BLACK[c] - graded[i + c]) * w)
    }
  }
}

// The globe, rendered by the site's own module (hero/globe.js) at angle 0
// over a rectangle of the photo: premultiplied RGBA, rows top-down. Its glow
// is added light (colour with no alpha), so it is composited as such.
const PAGE = `<!doctype html>
<html><head><meta charset="utf-8">
${IMPORT_MAP}
</head><body>
<script type="module">
  import * as THREE from 'three'
  import { createGlobe, loadEarthMap } from '/src/features/about/hero/globe.js'
  import { EARTH_MAPS, rectMapping } from '/src/features/about/hero/shipLayout.js'
  ${PAGE_HELPERS}
  window.renderGlobe = async ({ globe: cut, map, rect, width, height }) => {
    const canvas = document.createElement('canvas')
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true })
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    renderer.setClearColor(0x000000, 0)
    const texture = await loadEarthMap(renderer, '/src/assets/about/earth-map-' + EARTH_MAPS[map].width + '.webp')
    const globe = createGlobe({ airglow: true })
    globe.setMap(texture, EARTH_MAPS[map].band)
    const scene = new THREE.Scene()
    scene.add(globe.mesh)
    globe.update(cut, rectMapping(rect, width), height, 1, 0)
    renderer.render(scene, new THREE.PerspectiveCamera())
    const gl = renderer.getContext()
    const px = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const rows = new Uint8Array(px.length)
    const stride = width * 4
    for (let y = 0; y < height; y++) rows.set(px.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride)
    globe.dispose()
    texture.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    return toBase64(rows)
  }
  window.globeReady = true
</script></body></html>`

async function withGlobePage(fn) {
  const server = await serveRepo(PAGE)
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    page.on('pageerror', (error) => console.error('[globe]', error.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.globeReady)
    return await fn(page)
  } finally {
    await browser.close()
    server.close()
  }
}

function overSky(sky, globe) {
  for (let i = 0, j = 0; i < sky.length; i += 3, j += 4) {
    const keep = 1 - globe[j + 3] / 255
    for (let c = 0; c < 3; c++) sky[i + c] = Math.min(255, Math.round(sky[i + c] * keep + globe[j + c]))
  }
  return sky
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!existsSync(SOURCE)) {
    throw new Error(`build-hero-orbit: missing ${SOURCE}. Download the original first (see the header of this file).`)
  }
  for (const map of ['large', 'small']) {
    const file = resolve(root, `src/assets/about/earth-map-${map === 'large' ? 6144 : 4096}.webp`)
    if (!existsSync(file)) throw new Error(`build-hero-orbit: missing ${file}. Run npm run build:earth-maps first.`)
  }
  mkdirSync(args.out, { recursive: true })

  const { data, info } = await sharp(SOURCE, { limitInputPixels: false })
    .median(3)
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  // Float while grading, so nothing clips between steps.
  const work = new Float32Array(data.length)
  for (let i = 0; i < data.length; i++) work[i] = data[i]
  grade(work, info.channels)
  const graded = Buffer.alloc(data.length)
  for (let i = 0; i < work.length; i++) graded[i] = Math.max(0, Math.min(255, Math.round(work[i])))

  const limbAt = await findLimb(graded, info)
  console.log(`limb: crest y ${Math.round(limbAt(info.width / 2))} at the centre, ${Math.round(limbAt(0))} at the left edge, ${Math.round(limbAt(info.width))} at the right`)
  skyOnly(graded, info, limbAt)

  await withGlobePage(async (page) => {
    for (const [name, cut] of Object.entries(CUTS)) {
      for (const w of cut.sizes) {
        const h = Math.round((w * cut.height) / cut.width)
        const sky = await sharp(graded, { raw: rawOf(info) })
          .extract({ left: cut.left, top: cut.top, width: cut.width, height: cut.height })
          .resize(w, h, { kernel: 'lanczos3' })
          .raw()
          .toBuffer()
        const rect = { left: cut.left, top: cut.top, width: cut.width, height: cut.height }
        const globe = Buffer.from(await page.evaluate((o) => window.renderGlobe(o), { globe: cut.globe, map: cut.map, rect, width: w, height: h }), 'base64')
        const file = resolve(args.out, `${name === 'band' ? 'story-airglow' : `hero-orbit-${name}`}-${w}.webp`)
        await sharp(overSky(sky, globe), { raw: { width: w, height: h, channels: 3 } })
          .webp({ quality: cut.quality, effort: 6, smartSubsample: true })
          .toFile(file)
        console.log(`${(statSync(file).size / 1024).toFixed(1).padStart(7)} KiB  ${w}x${h}  ${file}`)
      }
    }
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
