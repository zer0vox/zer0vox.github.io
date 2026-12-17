// Renders the About hero spacecraft's resting pose as transparent stills: the
// picture that is on screen before (and, on reduced motion, weak devices,
// Save-Data or no WebGL2, instead of) the live canvas. It loads the real scene
// module, src/features/about/hero/shipScene.js, in headless Chromium, so the
// still and the live render are the same pixels.
//
//   npm run render:spacecraft-poster
//   npm run render:spacecraft-poster -- --out some/dir   (look before replacing)
//
// One still per hero layout (shipLayout.js), each rendered at a reference
// viewport at 2x and cropped to the ship, then a 1x copy:
//   src/assets/about/ship-rest-{wide,short,tall}-{1x,2x}.webp
// and src/features/about/hero/shipPosters.json, which says where each sits:
// its width as a fraction of the viewport (the live ship's size is set the
// same way) and the point in it that is the ship's centre, which goes on the
// layout's resting point S.
//
// The canvas is premultiplied and the engine glows are pure added light
// (colour with no alpha), which a PNG or WebP cannot hold. Each pixel's alpha
// is raised to its brightest channel instead: over the dark sky that is the
// same light, and it is what keeps the glows in the still.
//
// Re-run after changing the look in shipScene.js, a layout in shipLayout.js,
// or the model. Needs Playwright's Chromium (WebGL2 works headless).

import { statSync } from 'node:fs'
import { writeFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { IMPORT_MAP, root, serveRepo } from './lib/serve-repo.mjs'

// The viewport each still is rendered for. Its size on any other viewport is
// scaled from the width, like the live ship's.
const REFERENCES = { wide: [1440, 900], short: [844, 390], tall: [390, 844] }
const SCALE = 2
const MARGIN = 4 // device pixels of empty edge kept round the crop

function parseArgs(argv) {
  const args = { out: resolve(root, 'src/assets/about'), meta: resolve(root, 'src/features/about/hero/shipPosters.json') }
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === '--out') {
      args.out = resolve(process.cwd(), argv[i + 1])
      args.meta = join(args.out, 'shipPosters.json')
    } else throw new Error(`render-spacecraft-poster: unknown option ${argv[i]}`)
  }
  return args
}

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8">
<style>html, body { margin: 0; background: transparent; } canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; }</style>
${IMPORT_MAP}
</head><body><canvas id="ship"></canvas>
<script type="module">
  import { createShipScene } from '/src/features/about/hero/shipScene.js'
  import { LAYOUTS, layoutName } from '/src/features/about/hero/shipLayout.js'

  window.renderPoster = async (scale, margin) => {
    const canvas = document.getElementById('ship')
    const scene = createShipScene(canvas, { modelUrl: '/public/models/spacecraft.glb', maxPixelRatio: scale })
    if (!(await scene.ready)) throw new Error('scene did not load')
    const vw = innerWidth
    const vh = innerHeight
    scene.resize(vw, vh, scale)

    // Read in the same task as the draw, before the buffer is presented.
    const gl = canvas.getContext('webgl2')
    const W = gl.drawingBufferWidth
    const H = gl.drawingBufferHeight
    const px = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)

    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4
        if (Math.max(px[i], px[i + 1], px[i + 2], px[i + 3]) > 2) {
          const row = H - 1 - y
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (row < y0) y0 = row
          if (row > y1) y1 = row
        }
      }
    }
    x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin)
    x1 = Math.min(W - 1, x1 + margin); y1 = Math.min(H - 1, y1 + margin)
    const w = x1 - x0 + 1
    const h = y1 - y0 + 1

    // Premultiplied, bottom-up -> straight alpha, top-down, with added light
    // carried as alpha (see the header).
    const out = new ImageData(w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((H - 1 - (y0 + y)) * W + x0 + x) * 4
        const o = (y * w + x) * 4
        const a = Math.max(px[i + 3], px[i], px[i + 1], px[i + 2])
        if (!a) continue
        out.data[o] = Math.round((px[i] * 255) / a)
        out.data[o + 1] = Math.round((px[i + 1] * 255) / a)
        out.data[o + 2] = Math.round((px[i + 2] * 255) / a)
        out.data[o + 3] = a
      }
    }
    const c2 = document.createElement('canvas')
    c2.width = w
    c2.height = h
    c2.getContext('2d').putImageData(out, 0, 0)
    const layout = LAYOUTS[layoutName(vw, vh)]
    const box = scene.screenBox()
    scene.dispose()
    return {
      png: c2.toDataURL('image/png'),
      crop: [x0, y0, w, h],
      rest: [layout.S[0] * vw * scale, layout.S[1] * vh * scale],
      box,
    }
  }
  window.posterReady = true
</script></body></html>`

async function main() {
  const args = parseArgs(process.argv.slice(2))
  await mkdir(args.out, { recursive: true })
  const server = await serveRepo(PAGE)
  const { port } = server.address()
  const browser = await chromium.launch()
  const meta = {}
  try {
    for (const [name, [vw, vh]] of Object.entries(REFERENCES)) {
      const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: SCALE })
      page.on('pageerror', (error) => console.error(`[${name}]`, error.message))
      await page.goto(`http://127.0.0.1:${port}/`)
      await page.waitForFunction(() => window.posterReady)
      const shot = await page.evaluate(([scale, margin]) => window.renderPoster(scale, margin), [SCALE, MARGIN])
      await page.close()

      const png = Buffer.from(shot.png.split(',')[1], 'base64')
      const [, , w, h] = shot.crop
      const files = {}
      for (const [suffix, width] of [['2x', w], ['1x', Math.round(w / SCALE)]]) {
        const file = join(args.out, `ship-rest-${name}-${suffix}.webp`)
        await sharp(png)
          .resize(width, Math.round((width * h) / w), { kernel: 'lanczos3' })
          .webp({ quality: 82, alphaQuality: 90, effort: 6 })
          .toFile(file)
        const { size } = statSync(file)
        files[suffix] = { width, bytes: size }
        console.log(`${name} ${suffix}: ${width}px, ${(size / 1024).toFixed(1)} KiB`)
      }

      meta[name] = {
        reference: [vw, vh],
        // CSS width as a fraction of the viewport's width, and its aspect.
        width: +(w / SCALE / vw).toFixed(5),
        aspect: +(h / w).toFixed(5),
        // The ship's centre (its resting point S), as a fraction of the still.
        anchor: [+((shot.rest[0] - shot.crop[0]) / w).toFixed(5), +((shot.rest[1] - shot.crop[1]) / h).toFixed(5)],
        widths: [files['1x'].width, files['2x'].width],
      }
    }
  } finally {
    await browser.close()
    server.close()
  }
  await writeFile(args.meta, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`wrote ${args.meta}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
