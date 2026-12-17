import { useCallback, useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { onLenis } from '../../../shared/scroll/lenis.js'
import { OVERSCAN, framingHole, posterHole, stationFraming } from '../blackhole/settings.js'
import {
  CHANNELS,
  MARKERS,
  RUNGS,
  RUNG_DOWN_AT,
  computeScene,
  heroHoleAt,
  restState,
  rungFor,
  smooth,
  smoothLog,
  smoothstep,
  stageResidual,
  track,
} from './scene.js'

gsap.registerPlugin(ScrollTrigger)

// The same test BlackHoleHero and the posters use for a tall frame.
const TALL_QUERY = '(max-aspect-ratio: 9/10)'
// Below this the layer counts as out, and a station may change behind it.
const DARK = 0.01
// Below this a layer on its way out stops rendering altogether.
const PAUSE_DARK = 0.002
// Channels land exactly on their target this close, so a scene at rest stops
// changing (and the sky pass, which keys on exact values, stays cached).
const SNAP = 1e-4
// Every channel this close to its target for two frames: nothing is moving.
const SETTLED = 1e-3
const SCRUB = 0.24
// The gate: a fast close when a jump lands somewhere that needs another
// station, and a slow open over the fresh bake.
const GATE_CLOSE = 0.15
const GATE_OPEN = 0.32
// What each station poster already carries of the page's exposure (its grade
// over the live 1.12), so poster mode does not darken it twice.
const POSTER_EXPOSURE = { hero: 1, ring: 1, orbit: 0.88, stars: 0.8, corona: 1, lit: 1.06 }
const POSTER_KEYS = Object.keys(POSTER_EXPOSURE)
const POSTER_NAMES = {
  hero: 'hero',
  ring: 'ring',
  orbit: 'orbit',
  stars: 'finale-stars',
  corona: 'finale-corona',
  lit: 'finale-lit',
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const stationKey = (st) => (!st ? 'none' : st.name === 'hero' ? `hero@${st.zoom}` : st.name)

// The renderer's look, as opposed to its camera: these belong to the station
// whose frame is on screen, and change station only while the layer is dark.
const LOOK = ['pageIgnite', 'ringHold', 'ring', 'scrollExposure', 'scrollSpin', 'scrollYaw', 'stars', 'vignette']

// The scroll position where a station's own range ends, nearest y: every
// station is dark at its ends, so this is how it leaves the screen.
function stationEdge(name, y, m) {
  if (name === 'hero') return Math.min(y, m.m3 - 1)
  if (name === 'orbit') return y < m.m3 ? m.m3 : Math.min(y, m.D - 1)
  return Math.max(y, m.D)
}

/**
 * Drives the home page: the black hole layer (BlackHoleHero's handle) and the
 * scrubbed type, from the scroll position. The scene asks the carousel where its front card sits, to put the
 * orbit station behind it. Returns the callbacks Home hands to those
 * components and the root ref the scene finds its sections under.
 */
export function useHomeScene({ reduce }) {
  const rootRef = useRef(null)
  const sceneRef = useRef(null)
  // Kept across scene rebuilds (a reduced-motion change), since neither
  // component announces itself twice.
  const handleRef = useRef(null)
  const carouselRef = useRef(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const scene = reduce ? createRestScene(root) : createScrollScene(root)
    sceneRef.current = scene
    if (handleRef.current) scene.attach(handleRef.current)
    if (carouselRef.current) scene.carousel(carouselRef.current)
    return () => {
      sceneRef.current = null
      scene.destroy()
    }
  }, [reduce])

  const onReady = useCallback((handle) => {
    handleRef.current = handle
    sceneRef.current?.attach(handle)
  }, [])
  // A callback ref: the carousel's handle on mount, null on unmount.
  const onCarousel = useCallback((handle) => {
    carouselRef.current = handle
    sceneRef.current?.carousel(handle)
  }, [])

  return { rootRef, onReady, onCarousel }
}

// ── Shared: measuring, station framings, posters ──────────────────────────

function findSections(root) {
  const $ = (s) => root.querySelector(s)
  return {
    hero: $('.hero'),
    heroCopy: $('.hero .copy'),
    intro: $('.products-intro'),
    title: $('.products-title'),
    spread: $('.products-spread'),
    frame: $('.products-spread-frame'),
    about: $('.about'),
    aboutCopy: $('.about-copy'),
    lit: $('.about-lit'),
    finale: $('.finale'),
    finaleFrame: $('.finale-frame'),
    footer: $('.ftr--home'),
  }
}

// The page's layout, as the scene needs it. Read only on a refresh: the
// frame loop never touches layout.
function measurePage(els, m, carousel) {
  const sy = window.scrollY
  const docTop = (el) => el.getBoundingClientRect().top + sy
  const svh = els.hero.offsetHeight || window.innerHeight
  Object.assign(
    m,
    MARKERS({
      vh: window.innerHeight,
      svh,
      heroH: svh,
      introTop: docTop(els.intro),
      introH: els.intro.offsetHeight,
      spreadTop: docTop(els.spread),
      spreadH: els.spread.offsetHeight,
      finaleTop: docTop(els.finale),
      finaleH: els.finale.offsetHeight,
      maxScroll: ScrollTrigger.maxScroll(window),
    }),
  )
  m.portrait = window.matchMedia(TALL_QUERY).matches
  // Where the front card rests while the spread is pinned: its offset in the
  // sticky frame, which sits at the viewport top while it is stuck.
  const front = carousel?.getFrontRect()
  m.card = front
    ? { cx: front.cx, cy: front.cy - els.frame.getBoundingClientRect().top, halfW: front.halfW }
    : null
  return m
}

// The camera for a station, as the renderer's framing callback. It reads the
// markers when called, so a re-bake the renderer starts itself (a resize)
// picks up the latest measurements.
function framingOf(st, m) {
  if (st.name === 'hero') {
    return (w, h) =>
      stationFraming('hero', w, h, { zoom: st.zoom, holePx: st.H * m.heroH, svh: m.svh, portrait: m.portrait })
  }
  if (st.name === 'orbit') {
    return (w, h) =>
      stationFraming('orbit', w, h, {
        cx: m.card?.cx,
        cy: m.card?.cy,
        halfW: m.card?.halfW,
        svh: m.svh,
        portrait: m.portrait,
      })
  }
  return (w, h) => stationFraming('finale', w, h, { svh: m.svh, portrait: m.portrait })
}

// What a station's bake depends on besides its name: when this changes, the
// frame on screen is stale.
function signatureOf(st, m) {
  const base = `${m.svh}|${m.portrait}|${window.innerWidth}`
  if (st.name === 'hero') return `${base}|${m.heroH}`
  if (st.name === 'orbit') {
    const c = m.card
    return `${base}|${c ? `${c.cx.toFixed(1)},${c.cy.toFixed(1)},${c.halfW.toFixed(1)}` : '-'}`
  }
  return base
}

/**
 * Lays each station poster on the live hole of its station with a similarity
 * transform (the poster's own hole, from settings.js, scaled and moved onto
 * the live one). The hero and ring posters land on the hero hole at zoom 1:
 * the stage's transform carries the zoom on top, exactly as it does for the
 * canvas.
 */
function layoutPosters(handle, m) {
  const layer = handle.layer
  const w = layer.clientWidth
  const h = layer.clientHeight
  if (!w || !h) return
  const portrait = m.portrait
  const opts = { svh: m.svh, portrait }
  const holeOf = (name, extra) => framingHole(stationFraming(name, w, h, { ...opts, ...extra }), w, h)
  const hero = holeOf('hero', { zoom: 1, holePx: heroHoleAt(portrait) * m.heroH })
  const to = {
    hero,
    ring: hero,
    orbit: holeOf('orbit', { cx: m.card?.cx, cy: m.card?.cy, halfW: m.card?.halfW }),
    stars: holeOf('finale'),
  }
  to.corona = to.stars
  to.lit = to.stars
  for (const key of POSTER_KEYS) {
    const el = handle.posters[key]
    if (!el) continue
    const from = posterHole(POSTER_NAMES[key], w, h, portrait)
    // The hero poster fills the layer; a station's box is 10% larger a side.
    const grow = key === 'hero' ? 0 : 0.1
    const left = -OVERSCAN - grow * w
    const top = -OVERSCAN - grow * h
    el.style.transformOrigin = `${(from.x - left).toFixed(2)}px ${(from.y - top).toFixed(2)}px`
    el.style.transform = `translate(${(to[key].x - from.x).toFixed(2)}px, ${(to[key].y - from.y).toFixed(2)}px) scale(${(
      to[key].radius / from.radius
    ).toFixed(5)})`
  }
}

/**
 * Poster opacities for a station and its channels, and the darkening the
 * render's exposure would have given (the .bh-dim overlay), net of what each
 * poster already carries.
 */
function posterWeights(name, ch) {
  const w = { hero: 0, ring: 0, orbit: 0, stars: 0, corona: 0, lit: 0 }
  let baked = 1
  if (name === 'hero') {
    w.hero = smoothstep(0, 1, ch.pageIgnite)
    w.ring = ch.ringHold * Math.min(1, ch.ring / 1.3) * (1 - w.hero)
  } else if (name === 'orbit') {
    w.orbit = 1
    baked = POSTER_EXPOSURE.orbit
  } else {
    // The three finale posters share their stars, so they stack cleanly.
    w.stars = 1
    w.lit = clamp((ch.pageIgnite - 0.3) / 0.7, 0, 1)
    w.corona = Math.min(1, ch.ring / 0.95) * (1 - w.lit)
    baked = POSTER_EXPOSURE.stars
    baked += (POSTER_EXPOSURE.corona - baked) * w.corona
    baked += (POSTER_EXPOSURE.lit - baked) * w.lit
  }
  return { w, dim: 1 - Math.min(1, ch.exposure / baked) }
}

// Writes a style only when its value changed: most frames change nothing.
function makeWriter() {
  const last = new Map()
  const write = (el, prop, value) => {
    if (!el) return
    let seen = last.get(el)
    if (!seen) last.set(el, (seen = {}))
    if (seen[prop] === value) return
    seen[prop] = value
    if (prop.startsWith('--')) el.style.setProperty(prop, value)
    else el.style[prop] = value
  }
  write.reset = () => last.clear()
  return write
}

// ── The scroll scene ───────────────────────────────────────────────────────

function createScrollScene(root) {
  const els = findSections(root)
  const write = makeWriter()
  const m = { portrait: window.matchMedia(TALL_QUERY).matches, card: null }
  let destroyed = false
  let handle = null
  let carousel = null
  let lenis = null

  // Smoothed channels, and this frame's targets.
  const v = {}
  let target = null
  let settled = 0

  // The station on screen, and the one being baked.
  let shown = null
  // The station the look channels follow: the one on screen, or the one
  // being baked behind a shut gate.
  let look = null
  let pending = null
  let bakedSig = ''
  let stale = false
  // The hero zoom and hole height of the frame on screen: CSS carries the rest.
  let Zb = 1
  let Hb = heroHoleAt(m.portrait)

  const gate = { v: 1 }
  let gateTween = null
  let gateClosing = false

  // What the renderer has last been told, so each call is made only on a change.
  let running = null
  let fpsNow = 0
  let qualityNow = null
  let gainNow = null
  let flowTo = null
  let flowTarget = 1
  let posterCount = -1
  // Compile the carousel shader as the visitor leaves the hero.
  let warmed = false
  const warm = () => {
    if (warmed || !carousel) return
    warmed = true
    // Idle time: making the context is main-thread work.
    const arm = () => !destroyed && carousel?.arm()
    if (typeof requestIdleCallback === 'function') requestIdleCallback(arm, { timeout: 1500 })
    else arm()
  }

  const debug = import.meta.env.DEV && new URLSearchParams(window.location.search).has('bh-debug')
  const swapTest = debug && new URLSearchParams(window.location.search).get('bh-debug') === 'swap'
  let swapAt = 0

  ScrollTrigger.config({ ignoreMobileResize: true })
  const unLenis = onLenis((next) => {
    lenis = next
  })

  let lastY = NaN
  const measure = () => {
    lastY = NaN
    measurePage(els, m, carousel)
  }
  measure()

  // ── Station changes ──
  function wanted(name) {
    if (name !== 'hero') return { name }
    const rungs = RUNGS[m.portrait ? 'tall' : 'wide']
    const goal = pending ?? shown
    let zoom = rungFor(v.Z, rungs)
    if (goal?.name === 'hero') {
      // Down a rung only once the residual would be a real downscale.
      if (zoom < goal.zoom && v.Z / goal.zoom >= RUNG_DOWN_AT) zoom = goal.zoom
      if (zoom === goal.zoom || swapTest) return goal
    }
    // The last rung bakes where the hold rests, so the residual there is none.
    return { name: 'hero', zoom, H: zoom === rungs.at(-1) ? 0.5 : v.H }
  }

  function closeGate() {
    if (gateClosing) return
    gateClosing = true
    gateTween?.kill()
    gateTween = gsap.to(gate, { v: 0, duration: GATE_CLOSE, ease: 'power1.in' })
  }

  function shutGate() {
    gateClosing = true
    gateTween?.kill()
    gateTween = null
    gate.v = 0
  }

  function openGate() {
    gateClosing = false
    gateTween?.kill()
    gateTween = gsap.to(gate, {
      v: 1,
      duration: GATE_OPEN,
      ease: 'power1.inOut',
      onComplete: () => {
        gateTween = null
      },
    })
  }

  function request(st, dark) {
    pending = st
    if (dark && st.name !== look) {
      // Behind the shut gate: the new station's look at once, so it neither
      // carries the old one in nor eases into its own once lit.
      look = st.name
      const now = computeScene(window.scrollY, m, m.portrait)
      for (const k of LOOK) v[k] = now[k]
    }
    const sig = signatureOf(st, m)
    handle
      .setFraming(framingOf(st, m), {
        dark,
        // The same animation frame the new bake is presented in: the CSS
        // that carried the old frame is reset with it.
        onSwap: () => {
          shown = st
          pending = null
          bakedSig = sig
          stale = false
          if (st.name === 'hero') {
            Zb = st.zoom
            Hb = st.H
          }
          writeStage()
          if (dark) openGate()
        },
      })
      .then((ok) => {
        if (!ok && pending === st) pending = null
      })
  }

  function stepStation() {
    const want = wanted(target.station)
    if (handle.mode === 'poster') {
      shown = want
      return
    }
    const goal = pending ?? shown
    if (stationKey(goal) === stationKey(want) && !(stale && !pending)) {
      // Scrolled back before the cut: nothing to change after all.
      if (gateClosing && !pending) openGate()
      return
    }
    // Another rung of the same station is an exact similarity of the frame
    // on screen, so it may swap while lit.
    if (!stale && goal?.name === want.name && !gateClosing) {
      request(want, false)
      return
    }
    if (v.layerOpacity * gate.v < DARK) {
      shutGate()
      request(want, true)
      return
    }
    // A jump (or a fast flick) past a dark point: close the gate first.
    closeGate()
  }

  // ── Applying ──
  function writeStage() {
    if (!handle) return
    let transform
    if ((shown?.name ?? 'hero') === 'hero') {
      // Posters have no rungs: the hero poster takes the whole zoom.
      const poster = handle.mode === 'poster'
      const r = stageResidual(v.Z, v.H, poster ? 1 : Zb, poster ? heroHoleAt(m.portrait) : Hb, m.heroH)
      write(handle.stage, 'transformOrigin', `50% ${r.originY.toFixed(2)}px`)
      transform =
        Math.abs(r.scale - 1) < 1e-5 && Math.abs(r.ty) < 0.01
          ? 'none'
          : `translate3d(0, ${r.ty.toFixed(2)}px, 0) scale(${r.scale.toFixed(5)})`
    } else {
      transform = Math.abs(v.stageY) < 0.01 ? 'none' : `translate3d(0, ${v.stageY.toFixed(2)}px, 0)`
    }
    write(handle.stage, 'transform', transform)
  }

  function applyLayer(y) {
    const disp = v.layerOpacity * gate.v
    write(handle.root, 'opacity', disp.toFixed(4))
    writeStage()
    write(handle.scrim, 'opacity', v.scrim.toFixed(4))
    write(handle.floor, 'opacity', v.floor.toFixed(4))
    if (gainNow === null || Math.abs(v.pointerGain - gainNow) > 1e-4 || (v.pointerGain === 0 && gainNow !== 0)) {
      gainNow = v.pointerGain
      handle.setPointerGain(gainNow)
    }

    if (handle.mode === 'poster') {
      const keys = Object.keys(handle.posters).length
      if (keys !== posterCount) {
        posterCount = keys
        layoutPosters(handle, m)
      }
      const { w, dim } = posterWeights(shown?.name ?? 'hero', {
        ...v,
        exposure: v.scrollExposure * gate.v,
      })
      for (const key of POSTER_KEYS) write(handle.posters[key], 'opacity', w[key].toFixed(4))
      write(handle.dim, 'opacity', dim.toFixed(4))
    } else {
      const p = handle.params
      p.pageIgnite = v.pageIgnite
      p.ringHold = v.ringHold
      p.ring = v.ring
      p.scrollExposure = v.scrollExposure
      p.scrollSpin = v.scrollSpin
      p.scrollYaw = v.scrollYaw
      p.stars = v.stars
      p.vignette = v.vignette
      p.gate = gate.v

      // The disk runs a little faster while the page is scrolled past it.
      const pinned = y >= m.P0 && y < m.P1
      const flow = pinned && lenis ? 1 + 0.5 * Math.min(Math.abs(lenis.velocity) / 40, 1) : 1
      if (Math.abs(flow - flowTarget) > 0.01 || (flow === 1 && flowTarget !== 1)) {
        flowTarget = flow
        flowTo?.(flow)
      }

      if (target.fps !== fpsNow) handle.setFps((fpsNow = target.fps))
      if (target.quality !== qualityNow) handle.setQualityTracking((qualityNow = target.quality))
      let run = true
      if (target.active === 'dark') run = disp >= PAUSE_DARK
      else if (target.active === 'settle') run = settled < 2
      if (run !== running) {
        running = run
        handle.setActive(run)
        // Hold the settled frame, not the one before it.
        if (!run && target.active === 'settle') handle.redraw()
      }
    }
  }

  // ── The frame loop ──
  function tick(time, deltaMs) {
    if (destroyed) return
    const dt = Math.min(Math.max(deltaMs, 0) / 1000, 0.1)
    const y = window.scrollY
    // A settled poster has no time-driven lighting. Wake on motion, a
    // remeasure or late station images, without polling the style system.
    if (handle?.mode === 'poster' && y === lastY && settled > 2 &&
        posterCount === Object.keys(handle.posters).length && !gateTween && !pending &&
        (!carousel || warmed || y < 0.2 * m.m1)) return
    lastY = y
    target = computeScene(y, m, m.portrait)
    // Past a cut, the frame on screen is still the last station's until the
    // new one is baked: keep lighting it as that station leaves it (dark),
    // never with the next station's look (which re-lit the hero's disk,
    // pushed in, on the way out of the ring).
    if (handle?.mode === 'gpu' && look && look !== target.station) {
      const edge = computeScene(stationEdge(look, y, m), m, m.portrait)
      for (const k of LOOK) target[k] = edge[k]
      target.layerOpacity = 0
    }
    let still = true
    for (const k of CHANNELS) {
      const t = target[k]
      let x = v[k]
      if (x === undefined) x = t
      else if (k === 'Z') {
        x = smoothLog(x, t, dt, 0.09)
        if (Math.abs(Math.log(x / t)) < SNAP) x = t
      } else {
        x = smooth(x, t, dt, 0.09)
        if (Math.abs(x - t) < SNAP) x = t
      }
      if (Math.abs(x - t) > SETTLED) still = false
      v[k] = x
    }
    settled = still && !gateTween && !pending ? settled + 1 : 0

    // The stage fades in as the spread rises toward its pin.
    write(els.frame, '--stage', track(y, [[m.P0 - 0.85 * m.VH, 0], [m.P0 - 0.25 * m.VH, 1]]).toFixed(4))
    if (!warmed && y >= 0.2 * m.m1) warm()

    if (!handle) return
    if (swapTest && shown?.name === 'hero' && !pending && time - swapAt > 1.2) {
      // ?bh-debug=swap: flip between the two rungs around the current zoom,
      // to look for a one-frame size pop at the swap.
      swapAt = time
      const rungs = RUNGS[m.portrait ? 'tall' : 'wide']
      const low = rungFor(v.Z, rungs)
      const high = rungs[rungs.indexOf(low) + 1] ?? rungs[rungs.indexOf(low) - 1]
      request({ name: 'hero', zoom: shown.zoom === low ? high : low, H: v.H }, false)
    }
    stepStation()
    applyLayer(y)
  }

  // ── Scrubbed type ──
  const tweens = []
  const scrub = (start, end, apply) => {
    const proxy = { p: 0 }
    const tween = gsap.to(proxy, {
      p: 1,
      ease: 'none',
      immediateRender: false,
      onUpdate: () => apply(start() + proxy.p * (end() - start())),
      scrollTrigger: { start, end, scrub: SCRUB },
    })
    tweens.push(tween)
    apply(clamp(window.scrollY, start(), end()))
    return tween
  }

  // The hero copy goes before it passes under the nav.
  scrub(
    () => 0.3 * m.m1,
    () => 0.62 * m.m1,
    (y) => write(els.heroCopy, 'opacity', (1 - clamp((y - 0.3 * m.m1) / (0.32 * m.m1), 0, 1)).toFixed(4)),
  )

  // The ring title: in as the disk goes out, out as it rises toward the nav.
  scrub(
    () => 0.5 * m.m1,
    () => m.m2 + 0.35 * m.VH,
    (y) => {
      const o =
        track(y, [[0.5 * m.m1, 0], [0.85 * m.m1, 1]]) *
        track(y, [[m.m2 + 0.1 * m.VH, 1], [m.m2 + 0.35 * m.VH, 0]])
      write(els.title, 'opacity', o.toFixed(4))
    },
  )

  // About: one band of light runs through the sentence in reading order.
  if (els.lit && els.aboutCopy) {
    tweens.push(
      gsap.fromTo(
        els.lit,
        { '--sweep': 0 },
        {
          '--sweep': 1,
          ease: 'none',
          immediateRender: false,
          scrollTrigger: { trigger: els.aboutCopy, start: 'top 80%', end: 'bottom 45%', scrub: SCRUB },
        },
      ),
    )
  }

  // The finale: the underline draws out from the centre as the horizon
  // spreads, and the copy leaves before it can cross the lit disk.
  scrub(
    () => m.F1 + 0.55 * (m.F2 - m.F1),
    () => m.F2 + 0.25 * m.VH,
    (y) => {
      const pin = m.F2 - m.F1
      write(els.finaleFrame, '--line', track(y, [[m.F1 + 0.55 * pin, 0], [m.F1 + 0.85 * pin, 1]]).toFixed(4))
      write(els.finaleFrame, 'opacity', track(y, [[m.F2, 1], [m.F2 + 0.25 * m.VH, 0]]).toFixed(4))
    },
  )

  // The footer's sign-off: the name's Morse keyed in light, then the name.
  const signalOff = els.footer ? createSignal(els.footer) : () => {}

  // ── Refresh ──
  const onRefreshInit = () => measure()
  const onRefresh = () => {
    if (!handle) return
    const goal = pending ?? shown
    if (goal && handle.mode === 'gpu' && signatureOf(goal, m) !== bakedSig) stale = true
    if (handle.mode === 'poster') layoutPosters(handle, m)
  }
  ScrollTrigger.addEventListener('refreshInit', onRefreshInit)
  ScrollTrigger.addEventListener('refresh', onRefresh)
  document.fonts?.ready?.then(() => !destroyed && ScrollTrigger.refresh())

  // A failed WebGL setup swaps a fixed stage for a flowing list. Its
  // measured height also changes on zoom and when the caption wraps.
  const spreadWatch = new ResizeObserver(() => ScrollTrigger.refresh())
  spreadWatch.observe(els.spread)
  gsap.ticker.add(tick)

  // ── Dev ──
  let hudOff = () => {}
  if (debug) hudOff = mountHud(() => ({ handle, shown, pending, Zb, gate: gate.v }))
  if (import.meta.env.DEV) {
    window.__homeScene = {
      markers: m,
      get state() {
        return {
          y: window.scrollY,
          v: { ...v },
          target,
          station: stationKey(shown),
          look,
          pending: pending && stationKey(pending),
          gate: gate.v,
          Zb,
          Hb,
          renderer: handle?.getState?.(),
        }
      },
      // A marker by name (m1, P0, F2...), plus `plus` screens; or a number.
      goto(name, plus = 0) {
        const y = (typeof name === 'number' ? name : m[name]) + plus * m.VH
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true })
        else window.scrollTo(0, y)
        return y
      },
      refresh: () => ScrollTrigger.refresh(),
    }
  }

  return {
    attach(next) {
      handle = next
      write.reset()
      running = null
      fpsNow = 0
      qualityNow = null
      gainNow = null
      posterCount = -1
      pending = null
      stale = false
      gateTween?.kill()
      gateTween = null
      gateClosing = false
      gate.v = 1
      flowTarget = 1
      flowTo = next.mode === 'gpu' ? gsap.quickTo(next.params, 'flow', { duration: 0.8, ease: 'power3.out' }) : null
      // Start from where the page is, not from the top.
      const y = window.scrollY
      target = computeScene(y, m, m.portrait)
      for (const k of CHANNELS) v[k] = target[k]
      if (next.mode === 'gpu') {
        // The renderer started on the hero frame, at zoom 1.
        shown = { name: 'hero', zoom: 1, H: heroHoleAt(m.portrait) }
        look = 'hero'
        Zb = 1
        Hb = shown.H
        bakedSig = signatureOf(shown, m)
        const want = wanted(target.station)
        // A deep link or a refresh mid-page: dark until the right station
        // is up, so the hero frame is never seen there.
        if (stationKey(want) !== stationKey(shown)) {
          shutGate()
          request(want, true)
        }
      } else {
        shown = wanted(target.station)
        look = null
      }
      applyLayer(y)
    },
    // Mounted (or gone): the front card's place may have changed.
    carousel(next) {
      carousel = next
      ScrollTrigger.refresh()
    },
    destroy() {
      destroyed = true
      spreadWatch.disconnect()
      gsap.ticker.remove(tick)
      ScrollTrigger.removeEventListener('refreshInit', onRefreshInit)
      ScrollTrigger.removeEventListener('refresh', onRefresh)
      tweens.forEach((t) => {
        t.scrollTrigger?.kill()
        t.kill()
      })
      gateTween?.kill()
      signalOff()
      unLenis()
      hudOff()
      if (handle?.mode === 'gpu') handle.setActive(false)
      // Hand the type back to the stylesheet (a reduced-motion switch keeps
      // the page mounted, and its rest states are plain CSS).
      for (const el of [els.heroCopy, els.title, els.finaleFrame]) el?.style.removeProperty('opacity')
      for (const [el, prop] of [
        [els.frame, '--stage'],
        [els.lit, '--sweep'],
        [els.finaleFrame, '--line'],
        [els.footer, '--fill'],
      ])
        el?.style.removeProperty(prop)
      if (import.meta.env.DEV && window.__homeScene?.markers === m) delete window.__homeScene
    },
  }
}

// ── The footer's signal ────────────────────────────────────────────────────
//
// Played in time, not scrubbed: Morse is a rhythm. Once the name is half in
// view its code is keyed mark by mark at true Morse proportions (a dash three
// dots, one unit between marks, three between letters, seven at the end),
// then the line goes out and the name fills with light from above. It plays
// once per visit to the footer: leaving the footer altogether resets it.

// One Morse unit, in seconds: the whole name takes about 3.8 s.
const MORSE_UNIT = 0.019

function createSignal(footer) {
  const code = footer.querySelector('.word-code')
  const word = footer.querySelector('.word')
  const letters = code ? [...code.querySelectorAll('.mc-letter')] : []
  if (!word || !letters.length) {
    footer.style.setProperty('--fill', '100%')
    return () => footer.style.removeProperty('--fill')
  }

  const marks = []
  const tl = gsap.timeline({ paused: true })
  let t = 0
  letters.forEach((letter, i) => {
    if (i) t += 3 * MORSE_UNIT
    ;[...letter.children].forEach((mark, j) => {
      if (j) t += MORSE_UNIT
      const len = (mark.classList.contains('mc-dash') ? 3 : 1) * MORSE_UNIT
      marks.push(mark)
      tl.call(() => mark.classList.add('is-on', 'is-sent'), null, t)
      tl.call(() => mark.classList.remove('is-on'), null, t + len)
      t += len
    })
  })
  t += 7 * MORSE_UNIT
  tl.to(code, { opacity: 0, duration: 0.5, ease: 'power1.in' }, t)
  tl.to(footer, { '--fill': '100%', duration: 0.82, ease: 'power2.out' }, t + 0.15)

  const reset = () => {
    tl.pause(0)
    for (const mark of marks) mark.classList.remove('is-on', 'is-sent')
    gsap.set(code, { opacity: 1 })
    gsap.set(footer, { '--fill': '0%' })
  }
  reset()

  let played = false
  const play = ScrollTrigger.create({
    trigger: word,
    start: 'center bottom',
    onEnter: () => {
      if (played) return
      played = true
      tl.play(0)
    },
  })
  const rearm = ScrollTrigger.create({
    trigger: footer,
    start: 'top bottom',
    onLeaveBack: () => {
      played = false
      reset()
    },
  })

  return () => {
    play.kill()
    rearm.kill()
    tl.kill()
    for (const mark of marks) mark.classList.remove('is-on', 'is-sent')
    code.style.removeProperty('opacity')
    footer.style.removeProperty('--fill')
  }
}

// ── Reduced motion: still frames ───────────────────────────────────────────
//
// No scrubbing and no camera: the section mid-screen picks one of four rest
// states, and a change of state is a quarter-second fade through black with
// the new frame baked in between.

function createRestScene(root) {
  const els = findSections(root)
  const m = { portrait: window.matchMedia(TALL_QUERY).matches, card: null }
  const measure = () => measurePage(els, m, null)
  measure()

  let destroyed = false
  let handle = null
  let current = 'hero'
  let shownRest = null
  let busy = false
  let fade = null

  const sections = new Map(
    [
      [els.hero, 'hero'],
      [els.intro, 'ring'],
      [els.spread, 'stars'],
      [els.about, 'stars'],
      [els.finale, 'lit'],
      [els.footer, 'lit'],
    ].filter(([el]) => el),
  )
  // A line across the middle of the screen: whichever section it crosses.
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) current = sections.get(e.target)
      go()
    },
    { rootMargin: '-50% 0px -50% 0px' },
  )
  sections.forEach((_, el) => io.observe(el))

  const toOpacity = (to, duration) =>
    new Promise((resolve) => {
      fade?.kill()
      fade = gsap.to(handle.root, { opacity: to, duration, ease: 'power1.inOut', onComplete: resolve })
    })
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

  function setRest(r) {
    const live = handle.mode === 'gpu'
    handle.scrim.style.opacity = String(r.scrim)
    handle.floor.style.opacity = String(r.floor)
    handle.setPointerGain(0)
    if (live) {
      handle.stage.style.transform = 'none'
      Object.assign(handle.params, {
        pageIgnite: r.pageIgnite,
        ringHold: r.ringHold,
        ring: r.ring,
        scrollExposure: r.scrollExposure,
        scrollSpin: r.scrollSpin,
        scrollYaw: r.scrollYaw,
        stars: r.stars,
        vignette: r.vignette,
        gate: 1,
      })
      return
    }
    // Posters: the ring is the hero poster's frame pushed in about the hole.
    if (r.station === 'hero') {
      const res = stageResidual(r.zoom, r.H, 1, heroHoleAt(m.portrait), m.heroH)
      handle.stage.style.transformOrigin = `50% ${res.originY}px`
      handle.stage.style.transform = `translate3d(0, ${res.ty}px, 0) scale(${res.scale})`
    } else {
      handle.stage.style.transform = 'none'
    }
    layoutPosters(handle, m)
    const { w, dim } = posterWeights(r.station, { ...r, exposure: r.scrollExposure })
    for (const key of POSTER_KEYS) {
      const el = handle.posters[key]
      if (el) el.style.opacity = String(w[key])
    }
    handle.dim.style.opacity = String(dim)
  }

  let bakedKey = null
  async function go() {
    if (!handle || busy || destroyed) return
    const name = current
    if (name === shownRest) return
    busy = true
    const first = shownRest === null
    if (!first) await toOpacity(0, 0.25)
    else if (name !== 'hero') handle.root.style.opacity = '0'
    if (destroyed) return
    const r = restState(name, m.portrait)
    setRest(r)
    const st = r.station === 'hero' ? { name: 'hero', zoom: r.zoom, H: r.H } : { name: r.station }
    if (handle.mode === 'gpu' && stationKey(st) !== bakedKey) {
      await handle.setFraming(framingOf(st, m), { dark: true })
      bakedKey = stationKey(st)
    } else {
      handle.redraw()
      await nextFrame()
    }
    if (destroyed) return
    shownRest = name
    await toOpacity(1, first && name === 'hero' ? 0 : 0.25)
    busy = false
    if (current !== shownRest) go()
  }

  let resizeTimer = 0
  const onResize = () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      measure()
      if (!handle || shownRest === null) return
      const r = restState(shownRest, m.portrait)
      setRest(r)
      if (handle.mode === 'gpu') {
        const st = r.station === 'hero' ? { name: 'hero', zoom: r.zoom, H: r.H } : { name: r.station }
        handle.setFraming(framingOf(st, m), { dark: true })
      }
    }, 200)
  }
  window.addEventListener('resize', onResize)

  return {
    attach(next) {
      handle = next
      // The renderer started on the hero frame.
      bakedKey = next.mode === 'gpu' ? stationKey({ name: 'hero', zoom: 1 }) : null
      shownRest = null
      busy = false
      go()
    },
    carousel() {},
    destroy() {
      destroyed = true
      io.disconnect()
      fade?.kill()
      clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
    },
  }
}

// ── ?bh-debug: what the renderer is doing, on screen ───────────────────────
function mountHud(read) {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  Object.assign(el.style, {
    position: 'fixed',
    left: '8px',
    bottom: '8px',
    zIndex: '400',
    padding: '6px 8px',
    font: '11px/1.45 ui-monospace, monospace',
    whiteSpace: 'pre',
    color: '#e3d2b5',
    background: 'rgba(0, 0, 0, 0.7)',
    pointerEvents: 'none',
  })
  document.body.appendChild(el)
  const timer = setInterval(() => {
    const { handle, shown, pending, Zb, gate } = read()
    const s = handle?.getState?.() ?? {}
    const live = s.mode === 'poster' ? 'poster' : s.running ? 'live' : 'paused'
    el.textContent =
      `tier ${s.tier ?? '-'}  fps ${s.fps ?? '-'}  ${live}\n` +
      `station ${stationKey(shown)}${pending ? ` > ${stationKey(pending)}` : ''}  Zb ${Zb}\n` +
      `bake ${s.lastBakeMs ? s.lastBakeMs.toFixed(1) : '-'} ms  gate ${gate.toFixed(2)}`
  }, 250)
  return () => {
    clearInterval(timer)
    el.remove()
  }
}
