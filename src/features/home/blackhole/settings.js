// The black hole's look, shared by the browser renderer and the headless
// poster render so the two cannot drift apart.
//
// Units are the hole's: the event horizon has radius 1, the shadow's edge sits
// at an impact parameter of about 2.6, and the disk starts at the innermost
// stable orbit, r = 3.

const DEG = Math.PI / 180

// -1: the left side of the disk comes toward the camera and runs hotter.
// Shared by the bake (each crossing's Doppler shift) and the per-frame look
// (which way the gas flows), so both must read it from here.
export const SPIN = -1

// The page's fixed canvas overhangs the viewport by this many CSS px on every
// side (BlackHoleHero.css), so pointer parallax, a zoom residual or the
// footer drift never uncovers an edge. Stations place the hole in viewport
// px, so they add it back.
export const OVERSCAN = 12

function baseFraming(portrait) {
  if (portrait) {
    // Phones: the hole sits high, larger relative to the width, so the disk
    // still runs off both edges and the copy has the lower third to itself.
    return {
      center: [0, 0.3],
      pitch: 7.5 * DEG,
      roll: -14 * DEG,
      distance: 34,
      // Shadow radius as a fraction of the frame width.
      shadow: 0.175,
      diskInner: 3,
      diskOuter: 17,
    }
  }

  return {
    center: [0.0, 0.12],
    pitch: 7 * DEG,
    roll: -17 * DEG,
    distance: 34,
    // Shadow radius as a fraction of the frame height.
    shadow: 0.165,
    diskInner: 3,
    diskOuter: 17,
  }
}

/** Camera framing. Changing any of this means re-baking the light paths. */
export function framingFor(width, height) {
  return baseFraming(width / Math.max(height, 1) < 0.9)
}

/** The hero hole's height as a fraction of the hero: 0.44 wide, 0.35 tall. */
export function heroHoleFraction(portrait) {
  return (1 - baseFraming(portrait).center[1]) / 2
}

/** NDC y on the overscanned canvas of a hole `holePx` below the viewport top. */
export function holeNdcY(holePx, canvasCssH) {
  return 1 - (2 * (holePx + OVERSCAN)) / Math.max(canvasCssH, 1)
}

/**
 * Framing for one of the page's camera stations, on the overscanned canvas.
 * `w` and `h` are the canvas's layout size in CSS px, which is what the
 * renderer's framing callback receives. Hole positions and sizes are given
 * in viewport terms and converted here, so the canvas being 24 px larger than
 * the screen never moves or grows the hole.
 *
 *   hero    { zoom = 1, holePx }  the hero framing pushed in `zoom` times
 *           about a hole `holePx` below the viewport top (default 0.44 or
 *           0.35 of svh). At zoom 1 it is today's hero frame, pixel for pixel.
 *   orbit   { cx, cy, halfW }     edge-on, the hole on a card's centre
 *           (viewport px), shadow radius 0.96 of the card's half-width.
 *   finale  {}                    small and centred, tilted a few degrees.
 *
 * Every station also reads { svh, portrait }: the small-viewport height (the
 * hero's height) and the layout's orientation. Both default from the canvas
 * size; pass the page's own so the framing and the layout agree.
 */
export function stationFraming(name, w, h, opts = {}) {
  const vw = Math.max(1, w - 2 * OVERSCAN)
  const svh = opts.svh ?? Math.max(1, h - 2 * OVERSCAN)
  const portrait = opts.portrait ?? vw / svh < 0.9
  // viewUniform reads the shadow as a fraction of the canvas height, or of
  // its width when portrait; `radius` is in CSS px.
  const shadowOf = (radius) => radius / (portrait ? w : h)

  if (name === 'hero') {
    const base = baseFraming(portrait)
    const zoom = opts.zoom ?? 1
    const holePx = opts.holePx ?? heroHoleFraction(portrait) * svh
    // The hole's size is measured against the hero, not the larger canvas.
    const radius = base.shadow * (portrait ? vw : svh)
    return { ...base, center: [0, holeNdcY(holePx, h)], shadow: shadowOf(radius * zoom), portrait }
  }

  if (name === 'orbit') {
    const cx = opts.cx ?? vw / 2
    const cy = opts.cy ?? svh / 2
    const halfW = opts.halfW ?? 0.1 * (portrait ? vw : svh)
    return {
      center: [(2 * (cx + OVERSCAN)) / w - 1, holeNdcY(cy, h)],
      pitch: 0.03,
      roll: 0,
      distance: 34,
      shadow: shadowOf(0.96 * halfW),
      diskInner: 3,
      diskOuter: 17,
      portrait,
    }
  }

  if (name === 'finale') {
    // Radii as verified at viewport size: 0.095 of the height, or 0.13 of
    // the width on a phone.
    const f = portrait
      ? { hole: 0.47, pitch: 0.07, roll: -0.087, radius: 0.13 * vw }
      : { hole: 0.5, pitch: 0.061, roll: -0.07, radius: 0.095 * svh }
    return {
      center: [0, holeNdcY(f.hole * svh, h)],
      pitch: f.pitch,
      roll: f.roll,
      distance: 34,
      shadow: shadowOf(f.radius),
      diskInner: 3,
      diskOuter: 17,
      portrait,
    }
  }

  throw new Error(`blackhole: unknown station "${name}"`)
}

// The station posters that stand in for the live render without WebGPU
// (scripts/render-blackhole-poster.mjs into src/assets/blackhole/). Each is
// framingFor(w, h) overridden by `framing`, defaultLook() by `look` and
// defaultGrade() by `grade`. A poster adapter maps one onto the live station
// with a similarity transform worked out from these numbers.
const WIDE = { w: 2400, h: 1350 }
const TALL = { w: 1080, h: 2160 }
const FINALE_WIDE = { pitch: 0.061, roll: -0.07, shadow: 0.095, center: [0, 0] }
const FINALE_TALL = { pitch: 0.07, roll: -0.087, shadow: 0.13, center: [0, 0.06] }
export const STATION_POSTERS = {
  ring: {
    look: { ignite: 0, ringHold: 1, ring: 1.3 },
    grade: { vignette: 0 },
    wide: { ...WIDE, framing: { shadow: 0.264, center: [0, 0] } },
    tall: { ...TALL, framing: { shadow: 0.35, center: [0, 0] } },
  },
  orbit: {
    look: {},
    grade: { exposure: 0.986 },
    wide: { ...WIDE, framing: { pitch: 0.03, roll: 0, shadow: 0.15, center: [0, -0.046] } },
    tall: { ...TALL, framing: { pitch: 0.03, roll: 0, shadow: 0.235, center: [0, 0.12] } },
  },
  'finale-stars': {
    look: { ignite: 0, ring: 0 },
    grade: { exposure: 0.896 },
    wide: { ...WIDE, framing: FINALE_WIDE },
    tall: { ...TALL, framing: FINALE_TALL },
  },
  'finale-corona': {
    look: { ignite: 0.3, ringHold: 1, ring: 0.95 },
    grade: {},
    wide: { ...WIDE, framing: FINALE_WIDE },
    tall: { ...TALL, framing: FINALE_TALL },
  },
  'finale-lit': {
    look: { ignite: 1, ring: 1.1 },
    grade: { exposure: 1.187 },
    wide: { ...WIDE, framing: FINALE_WIDE },
    tall: { ...TALL, framing: FINALE_TALL },
  },
}

/**
 * Where a framing puts the hole, in viewport CSS px: { x, y, radius }.
 * `w`, `h` are the canvas's layout size, as for stationFraming.
 */
export function framingHole(framing, w, h) {
  const portrait = framing.portrait != null ? !!framing.portrait : w / h < 0.9
  return {
    x: ((framing.center[0] + 1) / 2) * w - OVERSCAN,
    y: ((1 - framing.center[1]) / 2) * h - OVERSCAN,
    radius: framing.shadow * (portrait ? w : h),
  }
}

/**
 * Where a poster's hole lands at rest (no transform), in viewport CSS px:
 * { x, y, radius }. `name` is 'hero' or a STATION_POSTERS key, `portrait`
 * the same (max-aspect-ratio: 9/10) test that picks the poster file. Mirrors
 * BlackHoleHero.css: the hero poster covers the layer at object-position
 * 50% 44% (35% tall); a station poster covers a box 10% larger per side,
 * centred. Against framingHole() of the live station this gives the
 * similarity transform (scale, then translate) that lays one on the other.
 */
export function posterHole(name, w, h, portrait) {
  const hero = name === 'hero'
  const size = portrait ? TALL : WIDE
  const entry = hero ? { ...size, framing: {} } : STATION_POSTERS[name][portrait ? 'tall' : 'wide']
  const f = { ...framingFor(entry.w, entry.h), ...entry.framing }
  const grow = hero ? 1 : 1.2
  const bw = w * grow
  const bh = h * grow
  const s = Math.max(bw / entry.w, bh / entry.h)
  const dw = entry.w * s
  const dh = entry.h * s
  const posY = hero ? heroHoleFraction(portrait) : 0.5
  const left = (w - bw) / 2 + (bw - dw) * 0.5
  const top = (h - bh) / 2 + (bh - dh) * posY
  return {
    x: left + ((f.center[0] + 1) / 2) * dw - OVERSCAN,
    y: top + ((1 - f.center[1]) / 2) * dh - OVERSCAN,
    radius: f.shadow * (entry.w / entry.h < 0.9 ? dw : dh),
  }
}

const B_CRIT = (3 * Math.sqrt(3)) / 2

/**
 * The View uniform for a framing at a pixel size. Focal length is derived
 * from the wanted shadow size, so the hole keeps its on-screen scale across
 * aspect ratios.
 */
export function viewUniform(framing, width, height) {
  const aspect = width / Math.max(height, 1)
  // A station framing says which way it measured its shadow; near the 0.9
  // cut-over the pixel aspect alone could read it the other way.
  const portrait = framing.portrait != null ? !!framing.portrait : aspect < 0.9
  // Apparent shadow radius in NDC-height units is b_crit * focal / distance.
  const shadowNdc = portrait ? framing.shadow * 2 * aspect : framing.shadow * 2
  return {
    resolution: [width, height],
    center: framing.center,
    pitch: framing.pitch,
    roll: framing.roll,
    distance: framing.distance,
    focal: (shadowNdc * framing.distance) / B_CRIT,
    diskInner: framing.diskInner,
    diskOuter: framing.diskOuter,
    spin: SPIN,
  }
}

/** Disk, sky and ring. All of it is per-frame: no re-bake. */
export function defaultLook() {
  return {
    time: 0,
    ignite: 1,
    yaw: 0,
    brightness: 3.0,
    doppler: 0.5,
    iridescence: 1.0,
    turbulence: 1.15,
    density: 4.0,
    detail: 3.2,
    stretch: 1.25,
    swirl: 0.55,
    spin: SPIN,
    film: 0.1,
    speed: 0.32,
    ring: 1,
    stars: 1,
    // Keeps the photon ring lit while ignite puts the disk out (sky.wgsl).
    ringHold: 0,
  }
}

export function defaultGrade() {
  return {
    exposure: 1.12,
    bloom: 1.0,
    aberration: 0.0035,
    vignette: 0.32,
    grain: 0.018,
    saturation: 1.12,
    bloomThreshold: 0.5,
    bloomKnee: 0.5,
    bloomRadius: 1,
  }
}
