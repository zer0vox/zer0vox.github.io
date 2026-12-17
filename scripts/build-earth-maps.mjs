// Builds the map the About hero's globe is drawn with (src/features/about/
// hero/globe.js): one grayscale equirectangular strip of the real Earth as
// NASA's satellites saw it on 27 September 2025, the day the hero's ISS
// photograph was taken.
//
//   npm run build:earth-maps
//   npm run build:earth-maps -- --out some/dir     (look before replacing)
//
// Source: VIIRS on NOAA-20, Corrected Reflectance (True Color), the daily
// global mosaic for 2025-09-27, from NASA's Global Imagery Browse Services
// (GIBS, part of NASA EOSDIS, the imagery behind NASA Worldview). It is
// requested as eight tiles of 45 degrees of longitude, covering only the
// latitudes the hero can show (EARTH_BAND), at 2048 x 3504 pixels each, and
// kept in models-src/earth/viirs-noaa20-20250927/ (gitignored, like the
// spacecraft's STL and the hero photograph). Missing tiles are downloaded on
// the first run; each request is TILE_URL below with its bounding box.
//
// NASA imagery is not protected by copyright unless noted, and GIBS notes
// none. Credits are in README.md.
//
// What it does: the tiles' brightness, as one grey (cloud white, land grey,
// ocean dark), cut to each map's band (EARTH_MAPS), written as
// single-channel WebP. Nothing is
// painted in or taken out; the light streaks over some oceans are sunglint,
// the Sun's reflection along each satellite pass, and are part of the picture.
// The globe turns about its own axis, so the latitudes on screen never change
// and every row outside the band would be bytes and GPU memory for nothing.
//
// Writes into src/assets/about/:
//   earth-map-6144.webp   big screens showing the wide cut
//   earth-map-4096.webp   everything else
// Then run npm run build:hero-orbit, which bakes the globe into the hero
// photograph with these maps.

import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { EARTH_BAND as BAND, EARTH_MAPS } from '../src/features/about/hero/shipLayout.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TILES = resolve(root, 'models-src/earth/viirs-noaa20-20250927')
const DATE = '2025-09-27'
const LAYER = 'VIIRS_NOAA20_CorrectedReflectance_TrueColor'
const TILE_COUNT = 8
const TILE_WIDTH = 2048
const TILE_HEIGHT = Math.round((TILE_WIDTH * (BAND[1] - BAND[0])) / (360 / TILE_COUNT))
const QUALITY = 62

// WMS 1.3.0 in EPSG:4326 takes the box as south, west, north, east.
const TILE_URL = (west, east) =>
  'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0' +
  `&LAYERS=${LAYER}&STYLES=&CRS=EPSG:4326&BBOX=${BAND[0]},${west},${BAND[1]},${east}` +
  `&WIDTH=${TILE_WIDTH}&HEIGHT=${TILE_HEIGHT}&FORMAT=image/jpeg&TIME=${DATE}`

function parseArgs(argv) {
  const args = { out: resolve(root, 'src/assets/about') }
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === '--out') args.out = resolve(process.cwd(), argv[i + 1])
    else throw new Error(`build-earth-maps: unknown option ${argv[i]}`)
  }
  return args
}

async function tiles() {
  mkdirSync(TILES, { recursive: true })
  const files = []
  for (let i = 0; i < TILE_COUNT; i++) {
    const west = -180 + (360 / TILE_COUNT) * i
    const file = resolve(TILES, `tile-${i}.jpg`)
    if (!existsSync(file)) {
      const url = TILE_URL(west, west + 360 / TILE_COUNT)
      console.log(`fetching ${url}`)
      const response = await fetch(url)
      const type = response.headers.get('content-type') || ''
      if (!response.ok || !type.startsWith('image/')) throw new Error(`build-earth-maps: ${response.status} ${type} for ${url}`)
      writeFileSync(file, Buffer.from(await response.arrayBuffer()))
    }
    files.push(file)
  }
  return files
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  mkdirSync(args.out, { recursive: true })
  const files = await tiles()

  const width = TILE_WIDTH * TILE_COUNT
  const strip = await sharp({ create: { width, height: TILE_HEIGHT, channels: 3, background: '#000' } })
    .composite(files.map((input, i) => ({ input, left: i * TILE_WIDTH, top: 0 })))
    .png()
    .toBuffer()

  for (const { width: w, band } of Object.values(EARTH_MAPS)) {
    // The map's own rows of the strip, then its size.
    const top = Math.round(((BAND[1] - band[1]) / (BAND[1] - BAND[0])) * TILE_HEIGHT)
    const rows = Math.round(((band[1] - band[0]) / (BAND[1] - BAND[0])) * TILE_HEIGHT)
    const h = Math.round((rows * w) / width)
    const file = resolve(args.out, `earth-map-${w}.webp`)
    await sharp(strip)
      .extract({ left: 0, top, width, height: rows })
      .resize(w, h, { kernel: 'lanczos3' })
      .toColourspace('b-w')
      .webp({ quality: QUALITY, effort: 6 })
      .toFile(file)
    console.log(`${(statSync(file).size / 1024).toFixed(1).padStart(7)} KiB  ${w}x${h}  latitude ${band[0]} to ${band[1]}  ${file}`)
  }
  console.log(`VIIRS NOAA-20 true colour, ${DATE}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
