// Re-renders the black hole's poster images from the live shaders, so the
// fallback for browsers without WebGPU always matches what everyone else sees:
// the hero, and the page's other camera stations (ring, orbit and the three
// finale states) that the poster adapter moves through on scroll.
//
//   npm run render:poster
//   npm run render:poster -- --only ring,orbit --out some/dir
//
// --only keeps posters whose name contains one of the words; --out writes
// somewhere other than src/assets/blackhole, to look before replacing.
//
// Needs a GPU that `npx vgpu doctor` reports healthy, and ffmpeg on PATH for
// the WebP encode (the same dependency as scripts/optimize-images.mjs).

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STATION_POSTERS } from '../src/features/home/blackhole/settings.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseArgs(argv) {
  const args = { only: [], out: resolve(root, 'src/assets/blackhole') }
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === '--only') args.only = argv[i + 1].split(',')
    else if (argv[i] === '--out') args.out = resolve(process.cwd(), argv[i + 1])
    else throw new Error(`render-blackhole-poster: unknown option ${argv[i]}`)
  }
  return args
}

// The hero is framingFor's own frame at the default look. The stations come
// from settings.js, the same numbers the poster adapter uses to lay each one
// over the live station's hole, so the pixels and the maths cannot drift.
//
// Stations encode at 90, not the hero's 84: at 84 the encoder drops up to a
// sixth of the faint stars, and different ones in each poster, so the sky
// would twinkle as the finale posters crossfade over one another. They load
// lazily and only without WebGPU, so the extra ~200 kB is cheap. The hero
// stays at 84 so it does not change.
const posters = [
  { name: 'poster-wide', w: 2400, h: 1350, quality: 84 },
  { name: 'poster-tall', w: 1080, h: 2160, quality: 84 },
]
for (const [station, entry] of Object.entries(STATION_POSTERS)) {
  for (const shape of ['wide', 'tall']) {
    const { w, h, framing } = entry[shape]
    posters.push({ name: `poster-${station}-${shape}`, w, h, framing, look: entry.look, grade: entry.grade, quality: 90 })
  }
}

// render-blackhole.mjs takes overrides as repeated `--<group> key=value`,
// with vectors comma-separated.
const overrides = (group, values = {}) =>
  Object.entries(values).flatMap(([k, v]) => [`--${group}`, `${k}=${[].concat(v).join(',')}`])

const args = parseArgs(process.argv.slice(2))
const work = mkdtempSync(join(tmpdir(), 'blackhole-poster-'))
const picked = posters.filter(({ name }) => !args.only.length || args.only.some((word) => name.includes(word)))

try {
  mkdirSync(args.out, { recursive: true })
  for (const { name, w, h, framing, look, grade, quality } of picked) {
    const png = join(work, `${name}.png`)
    execFileSync(
      process.execPath,
      [
        resolve(root, 'scripts/render-blackhole.mjs'),
        '--w', String(w),
        '--h', String(h),
        '--out', png,
        // Grain is noise to an encoder: keep only the dither.
        '--grade', 'grain=0.004',
        ...overrides('framing', framing),
        ...overrides('look', look),
        ...overrides('grade', grade),
      ],
      { stdio: 'inherit' },
    )
    const webp = join(args.out, `${name}.webp`)
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', webp])
    console.log(`${name}.webp  ${(statSync(webp).size / 1024).toFixed(0)} kB`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}

// The smaller srcset copies, remade from the masters just written. Only for
// the real asset folder: a trial render under --out has no page to serve it.
if (args.out === resolve(root, 'src/assets/blackhole')) {
  execFileSync(process.execPath, [resolve(root, 'scripts/size-posters.mjs')], { stdio: 'inherit' })
}
