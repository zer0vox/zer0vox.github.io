// Smaller copies of the black hole posters, for srcset. The renders are made
// at 1080 (tall) and 2400 (wide) px across, which is right for a large or
// high-density screen and three to five times the pixels a phone shows. Each
// master gets downscaled copies beside it (poster-tall-480.webp and so on);
// the browser picks one per screen from the srcset in posters.js.
//
//   npm run size:posters
//
// render-blackhole-poster.mjs runs this after every render, so the copies
// never fall behind the masters. Needs ffmpeg on PATH, like the other image
// scripts. Encodes at each master's own quality (84 for the hero, 90 for the
// stations: see render-blackhole-poster.mjs for why the stations need more).

import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { POSTER_WIDTHS } from '../src/features/home/blackhole/posterWidths.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(root, 'src/assets/blackhole')

// Masters only: poster-<name>-tall.webp / -wide.webp, and the hero's own
// poster-tall.webp / poster-wide.webp. A copy ends in its width.
const masters = readdirSync(dir).filter((file) => /^poster(-[a-z-]+)?-?(tall|wide)\.webp$/.test(file))

for (const file of masters) {
  const shape = file.endsWith('-tall.webp') || file === 'poster-tall.webp' ? 'tall' : 'wide'
  const quality = /^poster-(tall|wide)\.webp$/.test(file) ? 84 : 90
  const widths = POSTER_WIDTHS[shape].slice(0, -1) // the last width is the master itself
  for (const width of widths) {
    const out = join(dir, file.replace(/\.webp$/, `-${width}.webp`))
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', join(dir, file),
      '-vf', `scale=${width}:-2:flags=lanczos`,
      '-c:v', 'libwebp',
      '-quality', String(quality),
      '-compression_level', '6',
      '-preset', 'picture',
      out,
    ])
    const kb = (n) => `${(n / 1024).toFixed(0)} kB`
    console.log(`${file} -> ${width}w  ${kb(statSync(join(dir, file)).size)} -> ${kb(statSync(out).size)}`)
  }
}
