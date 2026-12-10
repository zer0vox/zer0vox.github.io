// Rebuilds the About hero's alpenglow layer from the master photograph.
//
//   npm run build:hero-layers
//
// Inputs
//   src/assets/about/mountain-photo.jpg   the 4032x3024 master
//   src/assets/about/hero-skyline.json    the true ridgeline in the 1600x1200
//                                         frame every hero layer shares
//
// Output
//   src/assets/about/hero-alpenglow.png / .webp   1600x1200, no alpha
//
// The alpenglow is the photo's own sunlit rock and snow on black: a soft key
// on luminance and warmth (smoothsteps, never a threshold, so nothing
// posterizes), kept below the skyline and above the valley, where the low sun
// actually reaches. The hero screen-blends it over the darkened photo, so the
// summits hold their light after the valley has gone.
//
// How the skyline was made (it is data, so this script only reads it): the
// master was segmented with a SegFormer ADE20K model through transformers.js
// for a coarse sky prior, then the boundary was refined per column at full
// resolution with a GrabCut-style colour model solved as a dynamic-programming
// skyline y(x). That tooling is heavy and lives outside the repo; to redo it,
// run the same two steps and write the result in the hero-skyline.json format
// ({ frame, points: [[x, y], ...] } in frame px, left edge to right edge).

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const asset = (name) => resolve(root, 'src/assets/about', name)

const W = 1600
const H = 1200

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

const { points } = JSON.parse(readFileSync(asset('hero-skyline.json'), 'utf8'))

// Ridge height per frame column, linearly interpolated between the points.
const ridge = new Float32Array(W)
for (let i = 0, x = 0; x < W; x++) {
  while (i < points.length - 2 && points[i + 1][0] < x + 0.5) i++
  const [x0, y0] = points[i]
  const [x1, y1] = points[i + 1]
  ridge[x] = y0 + (y1 - y0) * Math.min(1, Math.max(0, (x + 0.5 - x0) / (x1 - x0 || 1)))
}

const photo = await sharp(asset('mountain-photo.jpg'))
  .resize(W, H, { kernel: 'lanczos3' })
  .removeAlpha()
  .raw()
  .toBuffer()

const out = Buffer.alloc(W * H * 3)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3
    const r = linear(photo[i] / 255)
    const g = linear(photo[i + 1] / 255)
    const b = linear(photo[i + 2] / 255)
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const warmth = (r - b) / (r + g + b + 1e-4)
    // Rock only (a sub-pixel feather on the ridge), and the low sun only
    // reaches the upper faces: fade out toward the valley floor.
    const land = smoothstep(ridge[x] - 0.5, ridge[x] + 1, y)
    const height = 1 - smoothstep(ridge[x] + 140, ridge[x] + 330, y)
    const key = smoothstep(0.1, 0.42, lum) * smoothstep(0.08, 0.3, warmth) * land * height
    out[i] = Math.round(photo[i] * key)
    out[i + 1] = Math.round(photo[i + 1] * key)
    out[i + 2] = Math.round(photo[i + 2] * key)
  }
}

const img = sharp(out, { raw: { width: W, height: H, channels: 3 } }).blur(0.6)
await img.clone().png({ compressionLevel: 9 }).toFile(asset('hero-alpenglow.png'))
const { size } = await img.clone().webp({ quality: 78, effort: 6 }).toFile(asset('hero-alpenglow.webp'))
console.log('hero-alpenglow.webp', size, 'bytes')
