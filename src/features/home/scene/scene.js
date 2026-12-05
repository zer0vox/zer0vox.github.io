// The home page as one camera move: where the black hole is, how it is lit
// and what the renderer should be doing, as a pure function of the scroll
// position. No DOM here. useHomeScene.js measures the page into markers, asks
// computeScene() for targets every frame, smooths them and applies them to
// the render (or to the posters standing in for it).
//
// The page shows one black hole from three hand-framed camera positions
// ("stations"): the hero, seen edge-on behind the products (orbit), and
// small and centred for the finale. A station changes only while the layer
// is dark, because changing it re-traces every light path.

import { OVERSCAN } from '../blackhole/settings.js'

/**
 * Section lengths, the one place they live. Home.jsx hands them to the CSS
 * as custom properties (sectionVars), so the layout and the markers below
 * cannot disagree. svh for the screens a section fills, vh for scroll that
 * only drives the scene (a pin's length), as the URL bar must not stretch it.
 */
export const SECTION = {
  // The products title frame: one screen, then 30 VH of hold and 50 VH of
  // release beyond it.
  intro: '130svh',
  // The spread's pin, on top of its own screen: a short hold with the orbit
  // station behind the front card while the carousel turns on its own.
  spreadPin: '60vh',
  spreadPinNarrow: '50vh',
  about: '90svh',
  finalePin: '50vh',
  footer: '100svh',
}

export function sectionVars() {
  return {
    '--sec-intro': SECTION.intro,
    '--sec-spread-pin': SECTION.spreadPin,
    '--sec-spread-pin-narrow': SECTION.spreadPinNarrow,
    '--sec-about': SECTION.about,
    '--sec-finale-pin': SECTION.finalePin,
    '--sec-footer': SECTION.footer,
  }
}

// Zoom rungs for the fall: the renderer re-bakes at each one, and CSS only
// carries the residual in between, so the largest upscale ever shown is the
// gap between two rungs and the ring is native at the bottom.
export const RUNGS = { wide: [1, 1.265, 1.6], tall: [1, 1.414, 2.0] }
// A smoothed zoom approaches its rung and never lands on it; this close counts.
const RUNG_REACH = 0.002
// Back down a rung once the residual would be a downscale past this.
export const RUNG_DOWN_AT = 0.985

export const heroHoleAt = (portrait) => (portrait ? 0.35 : 0.44)
export const zoomAtRing = (portrait) => RUNGS[portrait ? 'tall' : 'wide'].at(-1)

/** The largest rung the zoom has reached. */
export function rungFor(Z, rungs) {
  let rung = rungs[0]
  for (const r of rungs) if (Z >= r - RUNG_REACH) rung = r
  return rung
}

/**
 * Scroll positions the scene is laid out on, from the page as measured at
 * the last ScrollTrigger refresh (lengths in px, tops as document offsets).
 *   m1  products intro top: the fall is over, the ring holds
 *   m2  the ring starts to go (end of the 30 VH hold)
 *   m3  dark: the hole re-bakes side-on (orbit)
 *   P0  spread pinned, P1 released
 *   D   dark again: the finale station bakes
 *   F0  finale enters, F1 pinned, F2 released
 *   E   the end of the page
 */
export function MARKERS(r) {
  const VH = r.vh
  const m1 = r.introTop
  const m2 = m1 + r.introH - VH
  const m3 = m2 + 0.5 * VH
  const P0 = r.spreadTop
  const P1 = P0 + r.spreadH - VH
  const D = P1 + 0.3 * VH
  const F1 = r.finaleTop
  const F0 = F1 - VH
  const F2 = F1 + r.finaleH - VH
  const E = Math.max(F2 + 1, r.maxScroll)
  return { VH, svh: r.svh, heroH: r.heroH, m1, m2, m3, P0, P1, D, F0, F1, F2, E }
}

// ── Eases, GSAP's names (power1 is quadratic, power2 cubic) ──
export const ease = {
  none: (x) => x,
  in1: (x) => x * x,
  out1: (x) => 1 - (1 - x) * (1 - x),
  inOut1: (x) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)),
  out2: (x) => 1 - (1 - x) ** 3,
  sineInOut: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/**
 * Piecewise keyframes: [[p0, v0], [p1, v1, ease], ...]. Holds the first value
 * before p0 and the last after the end; each segment eases with the ease on
 * its end key (linear when it has none).
 */
export function track(p, keys) {
  if (p <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [p1, v1, e = ease.none] = keys[i]
    if (p <= p1) {
      const [p0, v0] = keys[i - 1]
      return v0 + (v1 - v0) * e((p - p0) / Math.max(p1 - p0, 1e-9))
    }
  }
  return keys[keys.length - 1][1]
}

/** Which station the scroll position needs: the cut points are m3 and D. */
export function requiredStation(y, m) {
  if (y < m.m3) return 'hero'
  if (y < m.D) return 'orbit'
  return 'finale'
}

// The channels computeScene returns and the page smooths. Z (the hero zoom)
// is smoothed in log space, so a push-in eases at the same rate at 1x and 2x.
export const CHANNELS = [
  'Z',
  'H',
  'stageY',
  'layerOpacity',
  'pageIgnite',
  'ringHold',
  'ring',
  'scrollExposure',
  'scrollSpin',
  'scrollYaw',
  'stars',
  'vignette',
  'scrim',
  'floor',
  'pointerGain',
]

/**
 * Targets for every channel at scroll position `y`:
 *   Z, H          hero zoom and the hole's height (fraction of the hero)
 *   stageY        px the whole layer drifts (the footer)
 *   layerOpacity  the layer's opacity (the dark cuts are where it is 0)
 *   pageIgnite, ringHold, ring, scrollExposure, scrollSpin, scrollYaw,
 *   stars, vignette   the renderer's page params
 *   scrim, floor  opacities of the hero's scrim and the footer's floor
 *   pointerGain   pointer yaw at the window edge (rad); off below the hero
 *   fps           frame cap
 *   active        'run'; 'settle' (pause once nothing moves); 'dark' (pause
 *                 once the layer is out)
 *   quality       whether the renderer may judge its frame times
 *   station       'hero' | 'orbit' | 'finale'
 */
export function computeScene(y, m, portrait) {
  const VH = m.VH
  const Zh = zoomAtRing(portrait)
  const H0 = heroHoleAt(portrait)
  const station = requiredStation(y, m)

  // The fall: the camera pushes into the hole while the disk goes out from
  // its outer edge in, the intro run backwards. e = t^2 keeps the first
  // screen close to the hero the visitor came for.
  if (y < m.m1) {
    const t = clamp01(y / Math.max(m.m1, 1))
    const e = t * t
    return {
      station,
      Z: Zh ** e,
      H: H0 + (0.5 - H0) * e,
      stageY: 0,
      layerOpacity: 1,
      pageIgnite: track(t, [[0.1, 1], [0.85, 0, ease.sineInOut]]),
      // The ring stays lit while ignite drops below the 0.6 it needs.
      ringHold: track(t, [[0.4, 0], [0.8, 1]]),
      ring: 1 + 0.3 * t,
      scrollExposure: 1 - 0.08 * t,
      scrollSpin: 1 + 1.8 * t,
      scrollYaw: -0.32 * t,
      stars: 1,
      // Out before the first rung swap, so no vignette ever pops.
      vignette: track(t, [[0.2, 1], [0.7, 0]]),
      scrim: track(t, [[0, 1], [0.35, 0]]),
      floor: 0,
      pointerGain: track(t, [[0.3, 0.11], [0.5, 0]]),
      fps: 60,
      active: 'run',
      quality: true,
    }
  }

  // The ring: no disk at all, the photon ring alone around the title.
  const ring = {
    station,
    Z: Zh,
    H: 0.5,
    stageY: 0,
    layerOpacity: 1,
    pageIgnite: 0,
    ringHold: 1,
    ring: 1.3,
    scrollExposure: 0.92,
    scrollSpin: 2.8,
    scrollYaw: -0.32,
    stars: 1,
    vignette: 0,
    scrim: 0,
    floor: 0,
    pointerGain: 0,
    fps: 60,
    active: 'settle',
    quality: true,
  }
  if (y < m.m2) return ring

  // Release: the ring dissolves to black with a last small push.
  if (y < m.m3) {
    const r = clamp01((y - m.m2) / Math.max(m.m3 - m.m2, 1))
    return {
      ...ring,
      Z: Zh * (1 + 0.12 * r),
      layerOpacity: 1 - ease.in1(r),
      ring: track(r, [[0, 1.3], [0.7, 0, ease.in1]]),
      active: 'dark',
    }
  }

  // Orbit: the same hole seen edge-on, behind the cards. Nothing that keys
  // the sky moves here, so the sky stays cached the whole pin.
  if (y < m.D) {
    let layerOpacity = 1
    let active = 'run'
    if (y < m.P0) {
      const o = (y - m.m3) / Math.max(m.P0 - m.m3, 1)
      layerOpacity = track(o, [[0.1, 0], [0.9, 1, ease.inOut1]])
    } else if (y >= m.P1) {
      // The light leaves before the cards do.
      const x = clamp01((y - m.P1) / Math.max(m.D - m.P1, 1))
      layerOpacity = 1 - ease.out2(x)
      active = 'dark'
    }
    return {
      station,
      Z: Zh * 1.12,
      H: 0.5,
      stageY: 0,
      layerOpacity,
      pageIgnite: 1,
      ringHold: 0,
      ring: 1,
      scrollExposure: 0.88,
      scrollSpin: 0.8,
      scrollYaw: 0,
      stars: 0.8,
      vignette: 1,
      scrim: 0,
      floor: 0,
      pointerGain: 0,
      fps: 30,
      active,
      // The carousel draws alongside; frame times here say nothing.
      quality: false,
    }
  }

  // The finale station from here to the end. About: the lensed stars only,
  // the unlit hole invisible among them.
  const stars = {
    station,
    Z: Zh * 1.12,
    H: 0.5,
    stageY: 0,
    layerOpacity: track(y, [[m.D + 0.1 * VH, 0], [m.D + 0.45 * VH, 1, ease.inOut1]]),
    pageIgnite: 0,
    ringHold: 1,
    ring: 0,
    scrollExposure: 0.8,
    scrollSpin: 1,
    scrollYaw: 0,
    stars: 1,
    vignette: 1,
    scrim: 0,
    floor: 0,
    pointerGain: 0,
    fps: 60,
    active: 'settle',
    quality: true,
  }
  const entry = m.F0 + 0.2 * VH
  if (y < entry) return stars

  // The corona gathers as the finale frame rises.
  if (y < m.F1) {
    const k = ease.out1(clamp01((y - entry) / Math.max(m.F1 - entry, 1)))
    return {
      ...stars,
      layerOpacity: 1,
      ring: 0.95 * k,
      pageIgnite: 0.3 * k,
      scrollExposure: 0.8 + 0.2 * k,
      active: 'run',
    }
  }

  // Pinned: the hero's ignition, scrubbed. The disk spreads out of the
  // corona into a horizon under the title.
  if (y < m.F2) {
    const p = clamp01((y - m.F1) / Math.max(m.F2 - m.F1, 1))
    return {
      ...stars,
      layerOpacity: 1,
      pageIgnite: track(p, [[0.15, 0.3], [0.75, 1, ease.sineInOut]]),
      ring: 0.95 + 0.15 * p,
      scrollExposure: 1 + 0.06 * p,
      active: 'run',
    }
  }

  // The footer: the eclipse rises at a tenth of the page's speed and dims
  // into the floor the wordmark stands on.
  const f = clamp01((y - m.F2) / Math.max(m.E - m.F2, 1))
  return {
    ...stars,
    stageY: -0.1 * m.svh * f,
    layerOpacity: 1,
    pageIgnite: 1,
    ring: 1.1 - 0.2 * f,
    scrollExposure: 1.06 - 0.31 * f,
    scrollSpin: 1 - 0.3 * f,
    stars: 1 - 0.4 * f,
    floor: track(f, [[0, 0], [0.5, 1]]),
    fps: 30,
    active: 'run',
  }
}

/**
 * Reduced motion has no camera move: four rest states, each a still frame,
 * picked by which section is mid-screen.
 */
export function restState(name, portrait) {
  const base = {
    stageY: 0,
    pageIgnite: 1,
    ringHold: 0,
    ring: 1,
    scrollExposure: 1,
    scrollSpin: 1,
    scrollYaw: 0,
    stars: 1,
    vignette: 1,
    scrim: 0,
    floor: 0,
  }
  if (name === 'hero') {
    return { ...base, station: 'hero', zoom: 1, H: heroHoleAt(portrait), scrim: 1 }
  }
  if (name === 'ring') {
    return {
      ...base,
      station: 'hero',
      zoom: zoomAtRing(portrait),
      H: 0.5,
      pageIgnite: 0,
      ringHold: 1,
      ring: 1.3,
      scrollExposure: 0.92,
      vignette: 0,
    }
  }
  if (name === 'stars') {
    return { ...base, station: 'finale', pageIgnite: 0, ringHold: 1, ring: 0, scrollExposure: 0.8 }
  }
  return { ...base, station: 'finale', ringHold: 1, ring: 1.1, scrollExposure: 1.06, floor: 1 }
}

/** Exponential smoothing toward `t` with time constant `tau` (seconds). */
export function smooth(v, t, dt, tau = 0.15) {
  return v + (t - v) * (1 - Math.exp(-dt / tau))
}

/** The same in log space, for zoom. */
export function smoothLog(v, t, dt, tau = 0.15) {
  return Math.exp(smooth(Math.log(v), Math.log(t), dt, tau))
}

/**
 * The CSS that carries a hero zoom between bakes. The renderer holds a frame
 * baked at zoom Zb with the hole at Hb; scaling it about the hole and moving
 * it by the change in H is an exact similarity transform of that frame (a
 * pinhole camera), so only sharpness differs until the next rung bakes.
 * originY is in the stage's own box, which starts OVERSCAN above the viewport.
 */
export function stageResidual(Z, H, Zb, Hb, heroH) {
  return { originY: OVERSCAN + Hb * heroH, ty: (H - Hb) * heroH, scale: Z / Zb }
}
