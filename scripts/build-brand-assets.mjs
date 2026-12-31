import { copyFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

// Render the approved artwork; never redraw, recolor or crop the source SVGs.
const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const symbol = await readFile(`${publicDir}brand/The-Continuum-Symbol.svg`)
const logo = await readFile(`${publicDir}brand/The-Continuum-greenhueblues.svg`)
const background = '#050506'

await copyFile(`${publicDir}brand/The-Continuum-Symbol.svg`, `${publicDir}favicon.svg`)
for (const size of [16, 32]) {
  await sharp(symbol).resize(size, size).png().toFile(`${publicDir}favicon-${size}.png`)
}
for (const [name, size] of [
  ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512],
  ['greenhueblues.png', 1080],
]) {
  await sharp(symbol).resize(size, size).flatten({ background }).png().toFile(`${publicDir}${name}`)
}
const shareLogo = await sharp(logo).resize({ width: 1080 }).png().toBuffer()
await sharp({ create: { width: 1200, height: 630, channels: 3, background } })
  .composite([{ input: shareLogo, gravity: 'centre' }])
  .png().toFile(`${publicDir}brand/continuum-social.png`)
console.log('Rendered Continuum favicons, app icons and social preview.')
