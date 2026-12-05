// Renders the home hero's black hole headless, on this machine's GPU, through
// the exact pipeline the browser runs (src/features/home/blackhole/pipeline.js).
//
//   node scripts/render-blackhole.mjs --w 1920 --h 1080 --out hero.png
//   node scripts/render-blackhole.mjs --w 1280 --h 720 --time 12 --look brightness=3
//
// Used for two things: looking at the shader without a browser while tuning
// it, and baking the poster that stands in for the canvas before WebGPU is
// up, or on a device without it (see `npm run render:poster`).

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { resolveShader } from '@vgpu/wgsl/runtime'
import { prepareShader } from '@vgpu/wgsl/prepare'
import * as vgpu from 'vgpu/node'
import { createPipeline } from '../src/features/home/blackhole/pipeline.js'
import { defaultGrade, defaultLook, framingFor, viewUniform } from '../src/features/home/blackhole/settings.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const shaderDir = resolve(root, 'src/features/home/blackhole/shaders')

function parseArgs(argv) {
  const args = { w: 1600, h: 900, out: 'blackhole.png', time: 6, look: {}, grade: {}, framing: {}, frames: 1, profile: 0 }
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '')
    const value = argv[i + 1]
    if (['look', 'grade', 'framing'].includes(key)) {
      const [k, v] = value.split('=')
      args[key][k] = v.includes(',') ? v.split(',').map(Number) : Number(v)
      i++
    } else if (key in args) {
      args[key] = key === 'out' ? value : Number(value)
      i++
    }
  }
  return args
}

async function loadShaders() {
  const names = ['bake', 'refine', 'sky', 'shade', 'bloomDown', 'bloomUp', 'composite']
  const out = {}
  for (const name of names) {
    const entry = resolve(shaderDir, `${name}.wgsl`)
    const resolved = await resolveShader({ entry })
    out[name] = prepareShader(resolved, entry)
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const size = [args.w, args.h]
const shaders = await loadShaders()
// --profile 1 times every pass on the GPU (needs timestamp queries).
const gpu = await vgpu.init(args.profile ? { requiredFeatures: ['timestamp-query'] } : {})

try {
  const pipeline = createPipeline(vgpu, gpu, shaders)
  const look = { ...defaultLook(), time: args.time, ...args.look }
  const grade = { ...defaultGrade(), ...args.grade }
  const framing = { ...framingFor(size[0], size[1]), ...args.framing }

  pipeline.resize(size, grade)
  pipeline.setView(viewUniform(framing, size[0], size[1]))
  pipeline.setLook(look)
  pipeline.setGrade(grade)

  const output = vgpu.target(gpu, { size, format: 'rgba8unorm' })
  await pipeline.prewarm('rgba8unorm')

  const timer = args.profile ? vgpu.timer(gpu) : null
  const spans = {}
  let timedFrames = 0
  timer?.onResults((result) => {
    timedFrames++
    for (const [name, ms] of Object.entries(result)) spans[name] = (spans[name] ?? 0) + ms
  })

  // Bake once and time it on its own, then time a plain shaded frame.
  let t0 = performance.now()
  vgpu.frame(gpu, (f) => pipeline.encode(f, output, { trace: true, refine: true, timer }))
  await gpu.settled()
  const bakeMs = performance.now() - t0
  const bakeSpans = { ...spans }
  for (const k of Object.keys(spans)) delete spans[k]
  timedFrames = 0

  // Average over a run of frames submitted back to back, settled once at the
  // end, so per-submit latency does not dominate the number.
  const frames = Math.max(1, args.frames)
  t0 = performance.now()
  for (let i = 0; i < frames; i++) {
    pipeline.setLook({ ...look, time: args.time + i / 60 })
    pipeline.setGradeFrame(grade)
    vgpu.frame(gpu, (f) => pipeline.encode(f, output, { timer }))
  }
  await gpu.settled()
  const shadeMs = (performance.now() - t0) / frames
  if (timer) {
    // Results land a frame or two late; give them a moment.
    await new Promise((r) => setTimeout(r, 250))
    const avg = Object.fromEntries(Object.entries(spans).map(([k, v]) => [k, +(v / Math.max(timedFrames, 1)).toFixed(2)]))
    console.log(JSON.stringify({ bakeFrame: bakeSpans, perFrameAvg: avg, timedFrames }))
    timer.dispose()
  }

  const pixels = await output.color.read({ mipLevel: 0, region: 'all' })
  const png = new PNG({ width: size[0], height: size[1] })
  png.data.set(pixels)
  const outPath = resolve(process.cwd(), args.out)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, PNG.sync.write(png))
  console.log(
    JSON.stringify({ out: outPath, size, bakeAndFrameMs: +bakeMs.toFixed(1), frameMs: +shadeMs.toFixed(1) }),
  )
  pipeline.destroy()
} finally {
  gpu.dispose()
}
