// Where the About hero's spacecraft sits and where it goes, in plain numbers.
// No three.js here: the live scene (shipScene.js), the still that stands in
// for it (SpacecraftLayer.jsx) and the script that renders that still
// (scripts/render-spacecraft-poster.mjs) all place the ship from this file, so
// the three can never disagree.
//
// The background is NASA photograph iss073e0830977 (Nikon Z 9, 50 mm on a
// 36x24 mm sensor), and the 3D camera is that camera: its principal point is
// wherever the photo's centre lands after object-fit: cover, and its focal
// length is the lens's, scaled with the photo. ZOOM widens it: at the true
// 50 mm the ship only ever showed its tail, and against a star field a lens
// mismatch cannot be seen.

export const PHOTO = { width: 8256, height: 5504, focalPx: (50 * 5504) / 24 }
export const ZOOM = 0.55

// The two cuts of the photo the hero shows, in source pixels. Mirrored from
// CUTS in scripts/build-hero-orbit.mjs: change one, change the other.
export const CUTS = {
  wide: { left: 0, top: 0, width: 8256, height: 4800 },
  tall: { left: 3200, top: 0, width: 2214, height: 4428 },
}

// The same media queries as the hero's <picture> and About.css, so the ship
// is always placed for the cut that is actually on screen.
export const TALL_QUERY = '(max-aspect-ratio: 9/10)'
export const SHORT_QUERY = '(orientation: landscape) and (max-height: 500px)'

// Per layout, in viewport fractions:
//   pos     the photo's object-position
//   S       where the ship rests at progress 0 (its centre)
//   V       the point in the sky it flies toward: its vanishing point
//   span    wingspan at rest, as a fraction of the viewport's width
//   travel  how far it flies by progress 1, in multiples of its starting
//           distance from the camera
//   roll    bank about its own nose, in degrees
export const LAYOUTS = {
  wide: { cut: 'wide', pos: [0.5, 0.5], S: [0.7, 0.39], V: [0.965, 0.08], span: 0.28, travel: 3.0, roll: 14 },
  short: { cut: 'wide', pos: [0.5, 0], S: [0.7, 0.52], V: [0.985, 0.42], span: 0.21, travel: 2.6, roll: 18 },
  tall: { cut: 'tall', pos: [0.5, 0.5], S: [0.44, 0.53], V: [1.22, 0.26], span: 0.52, travel: 1.5, roll: 16 },
}

// The ship's wingspan in model units (public/models/spacecraft.glb is scaled
// so its longest side, nose to tail, is 1).
export const WINGSPAN = 0.874

// The Earth below the sky (hero/globe.js): a sphere of radius 1 placed in the
// photograph's camera, per cut. Everything is in source pixels of the photo,
// so the globe lands on the same pixels at any viewport, which is what lets
// scripts/build-hero-orbit.mjs bake it into the photo's cuts.
//   crest   where the top of the dome is, in the photo (x, y)
//   radius  how big it looks: its angular radius, degrees. Smaller is a
//           rounder dome seen from further off; larger, a flatter horizon.
//   zoom    the lens it is seen through, as a multiple of the photo's own
//   at      the place on Earth at the crest when it starts turning (lat, lon):
//           the Himalaya, above Pokhara
//   glow    the airglow line: its height above the limb and its thickness,
//           photo pixels
export const GLOBES = {
  wide: { crest: [4128, 2770], radius: 46, zoom: ZOOM, at: [28.25, 83.9], glow: { offset: 20, width: 6 } },
  tall: { crest: [4307, 2860], radius: 20, zoom: ZOOM, at: [28.25, 83.9], glow: { offset: 20, width: 6 } },
}

// One turn every SPIN_SECONDS, eastward like the Earth.
export const SPIN_SECONDS = 210

// The maps the globe is drawn with (scripts/build-earth-maps.mjs), and the
// latitudes each covers (south, north), in degrees. The globe turns about its
// own axis, so the latitudes on screen never change, and each map holds only
// the rows its screens can show, with a margin: the large one is for big
// screens showing the wide cut, the small one for everything else (it covers
// both cuts). Change GLOBES, check these.
export const EARTH_MAPS = {
  large: { width: 6144, band: [-6, 29.5] },
  small: { width: 4096, band: [-34, 29.5] },
}
// Every tile the maps are cut from covers this band.
export const EARTH_BAND = [-45, 32]

// How the globe is drawn: high-contrast greys, cool rather than warm, on the
// page's own black, lit softly from above and behind the camera, dimming a
// little toward its edge; and a thin green-teal line of airglow above the limb.
export const GLOBE_LOOK = {
  ink: '#e4e8ea',
  paper: '#08090a',
  contrast: 1.5,
  sun: [-0.35, 0.75, 0.55],
  ambient: 0.5,
  limb: 0.65,
  glow: { color: '#9ad6bf', intensity: 0.45, halo: 0.22 },
}

const sub = (a, b) => a.map((v, i) => v - b[i])
const add = (a, b) => a.map((v, i) => v + b[i])
const scale = (a, k) => a.map((v) => v * k)
const unit = (a) => scale(a, 1 / Math.hypot(...a))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

// The globe for one cut, in camera space (x right, y up, looking down -z):
// its centre, the axes of its own frame at angle 0 (ey is north), the lens it
// is seen through (in photo pixels), and the airglow line's height and width
// in radii.
export function globeGeometry(cut) {
  const g = GLOBES[cut]
  const f = PHOTO.focalPx * g.zoom
  const alpha = (g.radius * Math.PI) / 180
  // The ray through the crest grazes the sphere, so the centre is alpha
  // further down, in the vertical plane through that ray.
  const rd = unit([(g.crest[0] - PHOTO.width / 2) / f, -(g.crest[1] - PHOTO.height / 2) / f, -1])
  const down = unit(sub([0, -1, 0], scale(rd, -rd[1])))
  const distance = 1 / Math.sin(alpha)
  const center = scale(add(scale(rd, Math.cos(alpha)), scale(down, Math.sin(alpha))), distance)
  const crest = scale(rd, Math.cos(alpha) * distance)
  const up = unit(sub(crest, center))
  // At the crest, north is straight away from the camera (along the grazing
  // ray), so the turning carries the surface sideways, eastward to the right.
  const [lat, lon] = g.at.map((d) => (d * Math.PI) / 180)
  const ey = add(scale(rd, Math.cos(lat)), scale(up, Math.sin(lat)))
  const meridian = scale(sub(up, scale(ey, Math.sin(lat))), 1 / Math.cos(lat))
  const side = cross(ey, meridian)
  const ex = add(scale(meridian, Math.sin(lon)), scale(side, Math.cos(lon)))
  const ez = sub(scale(meridian, Math.cos(lon)), scale(side, Math.sin(lon)))
  const perPixel = 1 / (f * Math.tan(alpha))
  return {
    center,
    ex,
    ey,
    ez,
    focalPx: f,
    glowAlt: g.glow.offset * perPixel,
    glowWidth: g.glow.width * perPixel,
  }
}

// A rectangle of the photo (a cut, in source pixels) as if it were the
// viewport, drawn `width` pixels wide: what the bake renders.
export function rectMapping(rect, width) {
  const s = width / rect.width
  return { s, toScreen: (x, y) => [(x - rect.left) * s, (y - rect.top) * s] }
}

export function layoutName(vw, vh) {
  if (vw / vh <= 0.9) return 'tall'
  if (vw > vh && vh <= 500) return 'short'
  return 'wide'
}

// object-fit: cover with the layout's object-position: source pixel to
// viewport pixel.
export function photoMapping(layout, vw, vh) {
  const cut = CUTS[layout.cut]
  const s = Math.max(vw / cut.width, vh / cut.height)
  const offX = (vw - cut.width * s) * layout.pos[0]
  const offY = (vh - cut.height * s) * layout.pos[1]
  return {
    s,
    toScreen: (x, y) => [offX + (x - cut.left) * s, offY + (y - cut.top) * s],
  }
}

// The camera, in screen pixels: focal length and principal point.
export function lens(layout, vw, vh) {
  const map = photoMapping(layout, vw, vh)
  const [cx, cy] = map.toScreen(PHOTO.width / 2, PHOTO.height / 2)
  return { f: PHOTO.focalPx * map.s * ZOOM, cx, cy, map }
}

// A screen point as a unit ray from the camera (camera space: x right, y up,
// looking down -z).
export function ray({ f, cx, cy }, sx, sy) {
  const x = (sx - cx) / f
  const y = -(sy - cy) / f
  const n = Math.hypot(x, y, 1)
  return [x / n, y / n, -1 / n]
}

// Where the ship's centre is on screen at `progress`, and how large it is
// drawn relative to rest. The ship flies in a straight line toward V, so its
// centre slides from S toward V as it recedes: x = V + (S - V) * k, where k
// is its rest distance over its distance now, which is also its scale.
export function shipOnScreen(layout, vw, vh, progress) {
  const cam = lens(layout, vw, vh)
  const Sx = layout.S[0] * vw
  const Sy = layout.S[1] * vh
  const Vx = layout.V[0] * vw
  const Vy = layout.V[1] * vh
  const heading = ray(cam, Vx, Vy)
  const k = 1 / (1 + -heading[2] * layout.travel * progress)
  return { x: Vx + (Sx - Vx) * k, y: Vy + (Sy - Vy) * k, k, rest: [Sx, Sy] }
}
