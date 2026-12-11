// Builds src/shared/sky/brightStars.js, the catalogue behind the About hero's
// night sky (src/shared/sky/realSky.js), from the Yale Bright Star Catalogue,
// 5th revised edition (Hoffleit & Warren 1991, CDS catalogue V/50).
//
//   node scripts/build-bright-stars.mjs
//
// Downloads the catalogue and its ReadMe (CDS's CfA mirror first, then CDS,
// then the Harvard copy), reads the byte columns from the ReadMe's byte-by-byte
// description and stops if they are not where this script expects them, then
// keeps the stars with V <= 5.5 that can ever enter the hero's frame. Nothing
// is written to disk but the module.
//
// The declination limit comes from the frame. For every camera bearing from
// -30 to +30 degrees it walks the outline of the frame (grown by the largest
// dot) and finds the lowest declination that is still above the horizon, with
// the horizon lowered by refraction. Precession can bring a star south by up
// to about 0.56 degrees between J2000 and 2100, so that comes off, then a
// margin, and the result is rounded down to half a degree.

import { gunzipSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { InverseRefraction, MakeTime, Rotation_EQD_EQJ, RotateVector, Vector } from 'astronomy-engine'
import { NEPAL } from '../src/shared/sky/realSky.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'src/shared/sky/brightStars.js')

const SOURCES = [
  // CDS's CfA mirror first: it is the one that has been answering.
  { readme: 'https://vizier.cfa.harvard.edu/ftp/cats/V/50/ReadMe', catalog: 'https://vizier.cfa.harvard.edu/ftp/cats/V/50/catalog.gz' },
  // CDS itself, kept as a fallback (it has not been answering at this path).
  { readme: 'https://cdsarc.cds.unistra.fr/ftp/V/50/ReadMe', catalog: 'https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz' },
  // Same files under other names; plain http only.
  { readme: 'http://tdc-www.harvard.edu/catalogs/bsc5.readme', catalog: 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz' },
]

const MAG_LIMIT = 5.5
const MISSING_BV = 0.6 // a Sun-like colour, for the few stars without a B-V

// realSky.js's default camera, and the bearings the hero may turn it to.
const FRAME = { width: 1600, height: 1200, focal: 1258, horizonY: 1075 }
const BEARINGS = { from: -30, to: 30, step: 0.25 }
const DOT = 1.9 // px, the largest dot: a star this far outside the frame still shows
const GOOD_UNTIL = 2100 // precession allowance runs to this year
const MARGIN = 1 // degree

// The columns used, as the ReadMe must describe them: label -> [first byte, last byte, format].
const COLUMNS = {
  HR: [1, 4, 'I4'],
  RAh: [76, 77, 'I2'],
  RAm: [78, 79, 'I2'],
  RAs: [80, 83, 'F4.1'],
  'DE-': [84, 84, 'A1'],
  DEd: [85, 86, 'I2'],
  DEm: [87, 88, 'I2'],
  DEs: [89, 90, 'I2'],
  Vmag: [103, 107, 'F5.2'],
  'B-V': [110, 114, 'F5.2'],
}

const DEG = Math.PI / 180

async function download() {
  for (const source of SOURCES) {
    try {
      const [readme, catalog] = await Promise.all([fetchOk(source.readme), fetchOk(source.catalog)])
      return {
        source,
        readme: Buffer.from(await readme.arrayBuffer()).toString('latin1'),
        catalog: gunzipSync(Buffer.from(await catalog.arrayBuffer())).toString('latin1'),
      }
    } catch (error) {
      console.warn(`${source.catalog}: ${error.message}, trying the next source`)
    }
  }
  throw new Error('no source answered')
}

async function fetchOk(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response
}

// The rows of "Byte-by-byte Description of file: catalog", keyed by label.
function readColumns(readme) {
  const start = readme.indexOf('Byte-by-byte Description of file: catalog')
  if (start < 0) throw new Error('ReadMe: no byte-by-byte description of the catalog file')
  const lines = readme.slice(start).split(/\r?\n/)
  const columns = {}
  let rules = 0
  for (const line of lines) {
    if (/^-{20,}/.test(line) && ++rules === 3) break
    const row = /^\s*(\d+)(?:-\s*(\d+))?\s+([AIF]\d+(?:\.\d+)?)\s+\S+\s+(\S+)/.exec(line)
    if (row) columns[row[4]] = [Number(row[1]), Number(row[2] ?? row[1]), row[3]]
  }
  for (const [label, expected] of Object.entries(COLUMNS)) {
    const found = columns[label]
    if (!found || found.join() !== expected.join()) {
      throw new Error(`ReadMe: ${label} is ${found ?? 'missing'}, expected ${expected}`)
    }
  }
  return columns
}

function readStars(catalog, columns) {
  const records = catalog.split(/\r?\n/).filter((line) => line.trim())
  if (records.length !== 9110) throw new Error(`catalog: ${records.length} records, expected 9110`)
  const field = (line, label) => {
    const [first, last] = columns[label]
    return line.slice(first - 1, last).trim()
  }
  const stars = []
  for (const line of records) {
    // 14 entries are novae or galaxies kept only for the numbering: no position.
    if (!field(line, 'RAh') || !field(line, 'Vmag')) continue
    const ra = Number(field(line, 'RAh')) + Number(field(line, 'RAm')) / 60 + Number(field(line, 'RAs')) / 3600
    const sign = field(line, 'DE-') === '-' ? -1 : 1
    const dec = sign * (Number(field(line, 'DEd')) + Number(field(line, 'DEm')) / 60 + Number(field(line, 'DEs')) / 3600)
    const bv = field(line, 'B-V')
    stars.push({ hr: Number(field(line, 'HR')), ra, dec, v: Number(field(line, 'Vmag')), bv: bv ? Number(bv) : null })
  }
  // A few stars everyone knows, to prove the columns were read right.
  const check = (hr, ra, dec, v) => {
    const star = stars.find((s) => s.hr === hr)
    if (!star || Math.abs(star.ra - ra) > 1e-3 || Math.abs(star.dec - dec) > 1e-3 || star.v !== v) {
      throw new Error(`catalog: HR ${hr} reads as ${JSON.stringify(star)}`)
    }
  }
  check(424, 2.530195, 89.264167, 2.02) // Polaris
  check(2491, 6.752472, -16.716111, -1.46) // Sirius
  check(7001, 18.615639, 38.783611, 0.03) // Vega
  return stars
}

// Apparent altitude and azimuth of a frame pixel, camera rolled level.
function skyAt(x, y, bearing) {
  const pitch = Math.atan((FRAME.horizonY - FRAME.height / 2) / FRAME.focal)
  const right = x - FRAME.width / 2
  const up = FRAME.height / 2 - y
  const ahead = FRAME.focal * Math.cos(pitch) - up * Math.sin(pitch)
  const rise = FRAME.focal * Math.sin(pitch) + up * Math.cos(pitch)
  return {
    altitude: Math.atan2(rise, Math.hypot(ahead, right)) / DEG,
    azimuth: bearing + Math.atan2(right, ahead) / DEG,
  }
}

// The lowest declination (of date) the frame ever shows above the horizon.
function lowestDeclination() {
  const sinLat = Math.sin(NEPAL.latitude * DEG)
  const cosLat = Math.cos(NEPAL.latitude * DEG)
  const [left, top] = [-DOT, -DOT]
  const [right, bottom] = [FRAME.width + DOT, FRAME.height + DOT]
  // With the camera level, a pixel's altitude does not depend on the bearing:
  // place the outline once, then only turn it.
  const outline = []
  for (let t = 0; t <= 1; t += 1 / 8000) {
    outline.push([left + (right - left) * t, top], [left, top + (bottom - top) * t], [right, top + (bottom - top) * t])
  }
  const points = outline
    .map(([x, y]) => ({ x, y, ...skyAt(x, y, 0) }))
    .filter((point) => point.altitude >= 0)
    .map((point) => ({ ...point, geometric: (point.altitude + InverseRefraction('normal', point.altitude)) * DEG }))
  let lowest = { dec: 90 }
  for (let bearing = BEARINGS.from; bearing <= BEARINGS.to; bearing += BEARINGS.step) {
    for (const { x, y, altitude, azimuth, geometric } of points) {
      const cosAz = Math.cos((bearing + azimuth) * DEG)
      const dec = Math.asin(sinLat * Math.sin(geometric) + cosLat * Math.cos(geometric) * cosAz) / DEG
      if (dec < lowest.dec) lowest = { dec, bearing, x, y, altitude, azimuth: bearing + azimuth }
    }
  }
  return lowest
}

// How far south precession can carry a star that sits at `dec` of date, back in
// J2000: the lowest J2000 declination of any point on that circle, up to GOOD_UNTIL.
function j2000Floor(dec) {
  let floor = dec
  for (let year = 2026; year <= GOOD_UNTIL; year += 2) {
    const toJ2000 = Rotation_EQD_EQJ(MakeTime(new Date(Date.UTC(year, 0, 1))))
    for (let ra = 0; ra < 360; ra += 0.5) {
      const c = Math.cos(dec * DEG)
      const v = RotateVector(toJ2000, new Vector(c * Math.cos(ra * DEG), c * Math.sin(ra * DEG), Math.sin(dec * DEG), null))
      floor = Math.min(floor, Math.asin(v.z) / DEG)
    }
  }
  return floor
}

const num = (value, places) => String(Number(value.toFixed(places)))

const { source, readme, catalog } = await download()
const columns = readColumns(readme)
const all = readStars(catalog, columns)

const lowest = lowestDeclination()
const floor = j2000Floor(lowest.dec)
const decLimit = Math.floor((floor - MARGIN) * 2) / 2
const kept = all.filter((s) => s.v <= MAG_LIMIT && s.dec >= decLimit)

const values = kept.map((s) => [num(s.ra, 4), num(s.dec, 3), num(s.v, 2), num(s.bv ?? MISSING_BV, 2)].join(','))
const rows = []
for (const star of values) {
  if (rows.length && rows.at(-1).length + star.length + 1 <= 100) rows[rows.length - 1] += `,${star}`
  else rows.push(star)
}
const span = (label) => {
  const [first, last] = columns[label]
  return first === last ? `${first}` : `${first}-${last}`
}

const header = `// Generated by scripts/build-bright-stars.mjs; do not edit. To regenerate:
//   node scripts/build-bright-stars.mjs
//
// Source: The Bright Star Catalogue, 5th Revised Ed. (Preliminary Version),
// Hoffleit D. & Warren Jr W.H., Astronomical Data Center, NSSDC/ADC (1991),
// CDS catalogue V/50, file "catalog", fetched from
// ${source.catalog}
// with the byte columns read from its ReadMe (${source.readme}):
// HR ${span('HR')}, RA J2000 ${span('RAh')}/${span('RAm')}/${span('RAs')}, Dec J2000 ${span('DE-')}/${span('DEd')}/${span('DEm')}/${span('DEs')}, V ${span('Vmag')}, B-V ${span('B-V')}.
//
// Licence: the ReadMe states no copyright or licence. CDS distributes its
// catalogues freely and asks that both be credited: Hoffleit & Warren (1991),
// via CDS/VizieR (doi:10.26093/cds/vizier). Only positions, V and B-V are used.
//
// Kept: V <= ${MAG_LIMIT} and J2000 Dec >= ${decLimit} degrees, ${kept.length} stars. The About hero's frame
// (${FRAME.width} x ${FRAME.height}, focal ${FRAME.focal} px, horizon at y ${FRAME.horizonY}) seen from
// ${NEPAL.latitude} N, turned anywhere from ${BEARINGS.from} to +${BEARINGS.to} degrees, never shows a
// declination below ${lowest.dec.toFixed(2)} of date above the horizon; less ${(lowest.dec - floor).toFixed(2)} for
// precession to ${GOOD_UNTIL} and a ${MARGIN} degree margin.
//
// Four numbers per star, in catalogue order: right ascension (J2000, hours),
// declination (J2000, degrees), V magnitude, B-V colour index (${MISSING_BV} where the
// catalogue has none).
`

const moduleText = `${header}export const BRIGHT_STARS = [
${rows.join(',\n')},
]
`
writeFileSync(out, moduleText)

console.log(`source       ${source.catalog}`)
console.log(`columns      ${Object.keys(COLUMNS).map((label) => `${label} ${span(label)}`).join(', ')}`)
console.log(`stars        ${all.length} with positions, ${all.filter((s) => s.v <= MAG_LIMIT).length} with V <= ${MAG_LIMIT}`)
console.log(
  `lowest dec   ${lowest.dec.toFixed(3)} of date, bearing ${lowest.bearing}, frame (${lowest.x.toFixed(1)}, ${lowest.y.toFixed(1)}), ` +
    `alt ${lowest.altitude.toFixed(3)} az ${lowest.azimuth.toFixed(2)}`,
)
console.log(`J2000 floor  ${floor.toFixed(3)} (precession to ${GOOD_UNTIL}: ${(lowest.dec - floor).toFixed(3)})`)
console.log(`dec limit    ${decLimit} (margin ${MARGIN})`)
console.log(`kept         ${kept.length} stars, ${kept.filter((s) => s.bv === null).length} without B-V`)
console.log(`wrote        ${out} (${Buffer.byteLength(moduleText)} bytes)`)
