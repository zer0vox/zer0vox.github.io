// The real night over Nepal, for the About hero. The hero photo looks north at
// the Annapurna range, and its night sky is the one actually over Nepal at the
// visitor's moment: every naked-eye star the photo's camera would catch, from
// the Yale Bright Star Catalogue (brightStars.js), turned to the local horizon
// by Astronomy Engine, dimmed by the air it shines through and coloured by its
// own temperature. No DOM here: starsInView returns dots and the hero draws
// them. The library and the catalogue are loaded on demand, since neither is
// needed for the first paint.

/** Where the sky is seen from: Kathmandu, 1400 m above the sea. */
export const NEPAL = { latitude: 27.7172, longitude: 85.324, height: 1400 }

const DEG = Math.PI / 180

// The hero photo's camera: a 1600 x 1200 frame, the horizon low in it, looking
// a little east of north. scripts/build-bright-stars.mjs sizes the catalogue
// for this frame; keep the two in step.
const CAMERA = { width: 1600, height: 1200, focal: 1258, horizonY: 1075, azimuth: 10, roll: 0 }
const SIZES = { min: 0.45, max: 1.9 }

// Atmospheric extinction in V, magnitudes per airmass. Green (1992, ICQ 14, 55)
// sums Rayleigh scattering 0.1451 exp(-h / 7.996 km), ozone 0.016 and an average
// aerosol load 0.120 exp(-h / 1.5 km), which is 0.19 at 1.4 km on a clean night.
// The humid nights Schaefer (1987, S&T 73, 426) describes run 0.25 to 0.4, and a
// valley under winter haze is one of those: 0.28, Green's figure for an average
// night at sea level.
const EXTINCTION = 0.28

// The opacity of the faintest star drawn. Brighter stars reach 1, then grow.
const OPACITY_FLOOR = 0.35

/**
 * Relative airmass along a line of sight, Kasten & Young (1989, Applied Optics
 * 28, 4735): 1 at the zenith, about 38 at the horizon.
 *
 * @param {number} altitude apparent altitude, degrees
 * @returns {number}
 */
function airmass(altitude) {
  return 1 / (Math.sin(altitude * DEG) + 0.50572 * (altitude + 6.07995) ** -1.6364)
}

/**
 * One lobe of a piecewise Gaussian: a different width either side of the mean.
 *
 * @param {number} wave wavelength, nm
 * @param {number} mean nm
 * @param {number} below inverse width below the mean, 1/nm
 * @param {number} above inverse width above the mean, 1/nm
 * @returns {number}
 */
function lobe(wave, mean, below, above) {
  const t = (wave - mean) * (wave < mean ? below : above)
  return Math.exp(-0.5 * t * t)
}

// The CIE 1931 2-degree observer's colour matching functions, from the
// multi-lobe piecewise Gaussian fit of Wyman, Sloan & Shirley (2013, JCGT 2(2),
// 1, table 1), sampled every 5 nm from 380 to 780 nm as [wave, x, y, z, ...].
let observerTable = null

function colourMatching() {
  if (!observerTable) {
    observerTable = []
    for (let wave = 380; wave <= 780; wave += 5) {
      observerTable.push(
        wave,
        0.362 * lobe(wave, 442.0, 0.0624, 0.0374) +
          1.056 * lobe(wave, 599.8, 0.0264, 0.0323) -
          0.065 * lobe(wave, 501.1, 0.049, 0.0382),
        0.821 * lobe(wave, 568.8, 0.0213, 0.0247) + 0.286 * lobe(wave, 530.9, 0.0613, 0.0322),
        1.217 * lobe(wave, 437.0, 0.0845, 0.0278) + 0.681 * lobe(wave, 459.0, 0.0385, 0.0725),
      )
    }
  }
  return observerTable
}

// Second radiation constant hc/k, in nm K.
const C2 = 1.438776877e7

// sRGB-encoded colour per B-V; there are only a few hundred distinct values.
const colours = new Map()

/**
 * The colour of a star from its B-V index, before any whitening: B-V to
 * effective temperature (Ballesteros 2012, EPL 97, 34008), the black body at
 * that temperature through the CIE 1931 observer to XYZ, XYZ to linear sRGB
 * (IEC 61966-2-1), scaled so the strongest channel is 1 (the colour, not the
 * brightness: that is the dot's size and opacity), then the sRGB transfer curve.
 *
 * @param {number} bv B-V colour index, magnitudes
 * @returns {number[]} [r, g, b], each 0..1, sRGB-encoded
 */
function starColour(bv) {
  let rgb = colours.get(bv)
  if (rgb) return rgb
  // The formula runs away below B-V -0.67; no catalogue star is that blue.
  const index = Math.min(2, Math.max(-0.4, bv))
  const kelvin = 4600 * (1 / (0.92 * index + 1.7) + 1 / (0.92 * index + 0.62))
  const table = colourMatching()
  let X = 0
  let Y = 0
  let Z = 0
  for (let i = 0; i < table.length; i += 4) {
    const wave = table[i]
    const radiance = wave ** -5 / Math.expm1(C2 / (wave * kelvin))
    X += radiance * table[i + 1]
    Y += radiance * table[i + 2]
    Z += radiance * table[i + 3]
  }
  const linear = [
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  ].map((c) => Math.max(0, c))
  const peak = Math.max(...linear)
  rgb = linear.map((c) => {
    const v = c / peak
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
  })
  colours.set(bv, rgb)
  return rgb
}

/**
 * @param {number[]} rgb sRGB-encoded, 0..1
 * @param {number} whiteness 0 keeps the colour, 1 is white
 * @returns {string} '#rrggbb'
 */
function toHex(rgb, whiteness) {
  return (
    '#' +
    rgb
      .map((c) => Math.round((c + (1 - c) * whiteness) * 255).toString(16).padStart(2, '0'))
      .join('')
  )
}

const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places

let catalogue = null

/**
 * The stars in the hero photo's frame at a given moment, as dots to draw.
 *
 * Positions: J2000 catalogue vectors are turned to the observer's horizon with
 * one Astronomy Engine matrix per call (precession, nutation and the Earth's
 * spin), then refracted. Brightness: V plus atmospheric extinction (0.28 mag
 * per airmass), so stars sink and fade towards the horizon; anything fainter
 * than `limitMag` after that is dropped. Size and opacity follow the flux,
 * 10^(-0.4 m): the faint majority are points of the smallest size whose opacity
 * climbs from 0.35 to 1, and brighter stars grow, area in proportion to flux,
 * up to the largest size. Colour is the star's black-body colour, mixed towards
 * white because the eye sees stars nearly white.
 *
 * The camera is a rectilinear pinhole in frame pixels. Facing north, east is to
 * the right: x grows with azimuth.
 *
 * @param {object} [options]
 * @param {Date} [options.date] the moment, default now
 * @param {{ latitude: number, longitude: number, height: number }} [options.observer]
 *   degrees north, degrees east, metres; default NEPAL
 * @param {object} [options.camera] missing fields take the defaults
 * @param {number} [options.camera.width] frame width, px (1600)
 * @param {number} [options.camera.height] frame height, px (1200)
 * @param {number} [options.camera.focal] focal length, px (1258)
 * @param {number} [options.camera.horizonY] y of the true (astronomical) horizon on
 *   the centre column, px (1075); sets the pitch, atan((horizonY - height / 2) / focal)
 * @param {number} [options.camera.azimuth] compass bearing of the frame centre,
 *   degrees, 0 north, 90 east (10)
 * @param {number} [options.camera.roll] turn about the line of sight, degrees;
 *   positive turns the sky clockwise in the frame (0)
 * @param {number} [options.limitMag] faintest apparent magnitude drawn, after
 *   extinction (5.5, the catalogue's own limit)
 * @param {{ min: number, max: number }} [options.sizes] dot radius range, px
 * @param {number} [options.whiteness] 0 keeps the black-body colour, 1 is white (0.6)
 * @returns {Promise<Array<{ x: number, y: number, r: number, fill: string, opacity: number, mag: number }>>}
 *   frame px, radius px, '#rrggbb', 0..1 and apparent magnitude after
 *   extinction; only stars above the horizon whose dot touches the frame,
 *   sorted faint to bright so the brightest paint last
 */
export async function starsInView({
  date = new Date(),
  observer = NEPAL,
  camera = CAMERA,
  limitMag = 5.5,
  sizes = SIZES,
  whiteness = 0.6,
} = {}) {
  const [{ Observer, MakeTime, Rotation_EQJ_HOR, RotateVector, HorizonFromVector, Vector }, stars] =
    await Promise.all([import('astronomy-engine'), loadCatalogue()])
  const { width, height, focal, horizonY, azimuth, roll } = { ...CAMERA, ...camera }
  const { min, max } = { ...SIZES, ...sizes }

  const time = MakeTime(date)
  const site = new Observer(observer.latitude, observer.longitude, observer.height ?? 0)
  const toHorizon = Rotation_EQJ_HOR(time, site)

  const pitch = Math.atan((horizonY - height / 2) / focal)
  const cosPitch = Math.cos(pitch)
  const sinPitch = Math.sin(pitch)
  const cosRoll = Math.cos(roll * DEG)
  const sinRoll = Math.sin(roll * DEG)

  const found = []
  for (let i = 0; i < stars.length; i += 4) {
    const ra = stars[i] * 15 * DEG
    const dec = stars[i + 1] * DEG
    const cosDec = Math.cos(dec)
    const j2000 = new Vector(cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec), time)
    const sky = HorizonFromVector(RotateVector(toHorizon, j2000), 'normal')
    const altitude = sky.lat
    if (altitude <= 0) continue
    const mag = stars[i + 2] + EXTINCTION * airmass(altitude)
    if (mag > limitMag) continue

    // Into the camera: ahead (level, towards the frame centre's bearing), right
    // and up, then pitched up about the right axis. The bearing goes in through
    // its sine and cosine, so 359 and 1 degree are 2 apart and the north wrap
    // needs no special case.
    const bearing = (sky.lon - azimuth) * DEG
    const level = Math.cos(altitude * DEG)
    const ahead = level * Math.cos(bearing)
    const right = level * Math.sin(bearing)
    const up = Math.sin(altitude * DEG)
    const depth = ahead * cosPitch + up * sinPitch
    if (depth <= 0) continue
    const u = (focal * right) / depth
    const v = (-focal * (up * cosPitch - ahead * sinPitch)) / depth
    const x = width / 2 + u * cosRoll - v * sinRoll
    const y = height / 2 + u * sinRoll + v * cosRoll

    const ink = OPACITY_FLOOR * 10 ** (-0.4 * (mag - limitMag))
    const r = Math.max(min, Math.min(max, min * Math.sqrt(Math.max(1, ink))))
    if (x < -r || x > width + r || y < -r || y > height + r) continue
    found.push({ x, y, r, opacity: Math.min(1, ink), mag, bv: stars[i + 3] })
  }

  found.sort((a, b) => b.mag - a.mag)
  return found.map(({ x, y, r, opacity, mag, bv }) => ({
    x: round(x, 2),
    y: round(y, 2),
    r: round(r, 2),
    fill: toHex(starColour(bv), whiteness),
    opacity: round(opacity, 2),
    mag: round(mag, 2),
  }))
}

function loadCatalogue() {
  catalogue ??= import('./brightStars.js').then((module) => module.BRIGHT_STARS)
  return catalogue
}
