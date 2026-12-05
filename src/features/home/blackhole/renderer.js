// Browser lifecycle for the page's black hole: device, canvas sizing, the
// paced render loop, pausing, camera stations, pointer input, and the values
// GSAP animates.
//
// vgpu and the shaders are imported dynamically, so a browser without WebGPU
// never downloads them.

import { createPipeline } from './pipeline.js'
import { OVERSCAN, defaultGrade, defaultLook, framingFor, viewUniform } from './settings.js'

const MAX_DT = 0.1
// Physical pixels the shade pass may cover. Above it the canvas renders at a
// lower density and the browser scales it up: the glow hides the difference,
// a laptop fan does not.
const PIXEL_BUDGET = 2.4e6
const PIXEL_BUDGET_SMALL = 1.4e6
// Wait this long after the last resize before re-baking, so dragging a
// window edge stretches the last frame instead of tracing paths every frame.
const RESIZE_SETTLE_MS = 140
// Adaptive quality, cheapest loss first. Presentation is capped at 60 fps
// (a 120 Hz panel would double the GPU bill for motion nobody can see). If
// presented frames run 45% over the cap's interval for a whole window, step
// down a tier: first to 30 fps (the disk moves slowly, and the page's camera
// moves are CSS transforms that stay at full rate), then to fewer pixels,
// twice.
const TIERS = [
  { fps: 60, budget: 1 },
  { fps: 30, budget: 1 },
  { fps: 30, budget: 0.6 },
  { fps: 30, budget: 0.36 },
]
const SLOW_FACTOR = 1.45
const QUALITY_WINDOW = 90
// A tier that stepped down gets one chance per session to come back, after
// this many presented frames in a row arrive on time. One chance only, or a
// machine on the edge would see-saw between two tiers all visit.
const PROBE_AFTER = 300
// Frames not counted after a resume: the first intervals after a pause say
// nothing about the steady state.
const SETTLE_FRAMES = 30
const DEFAULT_POINTER = 0.11

export function supportsWebGpu() {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu
}

/**
 * @param {object} opts
 * @param {HTMLCanvasElement} opts.canvas
 * @param {boolean} [opts.still]  render only when asked (resize, bake, redraw), no motion
 * @param {(error: unknown) => void} [opts.onLost]  device lost or a frame failed
 * @param {(cssW: number, cssH: number) => object} [opts.framing]  the camera
 *   for the canvas's layout size; re-evaluated on every resize
 */
export function createBlackHole({ canvas, still = false, onLost, framing = framingFor }) {
  const baseLook = defaultLook()
  const look = defaultLook()
  const grade = defaultGrade()
  const gradeFrame = { ...grade }

  // What GSAP animates. The intro, the hero scroll and the page scene write
  // separate fields, so none of them can fight another; they are combined per
  // frame in updateUniforms (gains multiply, yaw adds).
  const params = {
    exposure: 1,
    ignite: 1,
    spin: 1,
    yaw: 0,
    scrollExposure: 1,
    scrollSpin: 1,
    scrollYaw: 0,
    // Radians the scene turns toward a mouse at the window's edge. Change it
    // through setPointerGain, which also moves the current target.
    pointer: DEFAULT_POINTER,
    // The page's channels. pageIgnite puts the disk out from its outer edge
    // in; ringHold keeps the photon ring lit without it; ring and stars are
    // gains; gate is a second exposure that holds a fresh bake dark until the
    // page lets it in; flow scales only the disk's clock; vignette scales the
    // grade's vignette.
    pageIgnite: 1,
    ringHold: 0,
    ring: 1,
    stars: 1,
    gate: 1,
    flow: 1,
    vignette: 1,
  }

  let disposed = false
  let vgpu = null
  let gpu = null
  let surface = null
  let pipeline = null

  let raf = 0
  let redrawRaf = 0
  let running = false
  let started = false
  let active = true
  let lastTick = 0
  let lastPresent = 0

  // Light paths to (re)build before the next visible frame.
  let needTrace = false
  let needRefine = false
  let pendingResize = false
  let resizeTimer = 0
  let size = [0, 0]
  // The framing the current bake was traced with, for getState().
  let framingNow = null

  // A camera change in flight (setFraming): traced and refined on frames the
  // viewer never sees, presented on the third.
  let bake = null
  let bakeRaf = 0
  let lastBakeMs = 0

  let tier = 0
  let fpsCap = 60
  let tracking = true
  let settle = 0
  let windowFrames = 0
  let windowMs = 0
  let onTime = 0
  const probed = TIERS.map(() => false)
  // A budget tier earned its probe, but stepping up re-bakes at a new size;
  // it waits for the next bake the page marks as dark.
  let stepUpWhenDark = false

  // Starts mid-flow: at t = 0 the shear cross-fade sits at its seam.
  let diskTime = 24
  let pointerX = 0
  let pointerTarget = 0
  let pointerYaw = 0

  let docVisible = typeof document === 'undefined' ? true : !document.hidden
  let onScreen = true
  let observer = null
  let intersection = null
  const smallQuery = window.matchMedia('(max-width: 767px)')

  const mark = (name) => performance.mark?.(`bh:${name}`)
  const paceFps = () => Math.min(TIERS[tier].fps, fpsCap)

  function measure() {
    // Layout size, not getBoundingClientRect: the intro and the page scale
    // the canvas's parents, and a transform must not resize the render (or
    // trigger a re-bake).
    const cssW = Math.max(1, canvas.clientWidth)
    const cssH = Math.max(1, canvas.clientHeight)
    const budget = (smallQuery.matches ? PIXEL_BUDGET_SMALL : PIXEL_BUDGET) * TIERS[tier].budget
    // The budget is for what is on screen; the overscan rides along at the
    // same density, so the hero renders exactly as sharp as it did when the
    // canvas was the size of the screen.
    const seen = Math.max(1, cssW - 2 * OVERSCAN) * Math.max(1, cssH - 2 * OVERSCAN)
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(budget / seen))
    return [Math.max(1, Math.round(cssW * dpr)), Math.max(1, Math.round(cssH * dpr))]
  }

  function viewFor(fn, px) {
    framingNow = fn(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight))
    return viewUniform(framingNow, px[0], px[1])
  }

  function resizeTargets(next) {
    size = next
    surface.resize(next)
    pipeline.resize(next, grade)
    pipeline.setGrade(grade)
  }

  function applySize(next) {
    resizeTargets(next)
    pipeline.setView(viewFor(framing, next))
    needTrace = true
    needRefine = true
  }

  function updateUniforms(dt) {
    if (!still) diskTime += dt * params.spin * params.scrollSpin * params.flow
    pointerYaw += (pointerTarget - pointerYaw) * (1 - Math.exp(-dt / 0.7))
    // Land exactly on the target once within 1e-4 rad (a star moves ~0.1 px).
    // An exponential ease never stops changing on its own, and the sky pass
    // redraws whenever the yaw changes; snapping lets it settle and cache.
    if (Math.abs(pointerTarget - pointerYaw) < 1e-4) pointerYaw = pointerTarget
    look.time = diskTime
    look.ignite = params.ignite * params.pageIgnite
    look.yaw = params.yaw + params.scrollYaw + pointerYaw
    look.ringHold = params.ringHold
    look.ring = baseLook.ring * params.ring
    look.stars = baseLook.stars * params.stars
    pipeline.setLook(look)
    gradeFrame.exposure = grade.exposure * params.exposure * params.scrollExposure * params.gate
    gradeFrame.vignette = grade.vignette * params.vignette
    pipeline.setGradeFrame(gradeFrame)
  }

  /** One presented frame; re-bakes inline if the size changed under a bake. */
  function present(dt) {
    if (pendingResize) {
      pendingResize = false
      const next = measure()
      if (next[0] !== size[0] || next[1] !== size[1]) applySize(next)
    }
    updateUniforms(dt)
    const trace = needTrace
    const refine = needRefine
    needTrace = false
    needRefine = false
    vgpu.frame(gpu, (f) => pipeline.encode(f, surface, { trace, refine }))
  }

  function fail(error) {
    if (disposed) return
    dispose()
    onLost?.(error)
  }

  function stepTo(next, probe = false) {
    const before = TIERS[tier]
    if (probe) probed[next] = true
    tier = next
    windowFrames = 0
    windowMs = 0
    onTime = 0
    stepUpWhenDark = false
    settle = SETTLE_FRAMES
    if (TIERS[tier].budget !== before.budget) {
      pendingResize = true
      // A bake already in flight picks the new size up itself.
      if (!bake) rebake()
    }
  }

  function trackQuality(interval) {
    if (still || !tracking) return
    if (settle > 0) {
      settle--
      return
    }
    const fps = paceFps()
    // Probe one tier up, once per session, after a long run of frames on
    // time; never while a lower cap would hide the faster tier anyway.
    if (tier > 0 && !probed[tier - 1] && fpsCap >= TIERS[tier - 1].fps) {
      onTime = interval <= (1000 / fps) * 1.15 ? onTime + 1 : 0
      if (onTime >= PROBE_AFTER) {
        onTime = 0
        if (TIERS[tier - 1].budget === TIERS[tier].budget) stepTo(tier - 1, true)
        else stepUpWhenDark = true
      }
    }
    windowFrames++
    windowMs += interval
    if (windowFrames < QUALITY_WINDOW) return
    const average = windowMs / windowFrames
    windowFrames = 0
    windowMs = 0
    if (tier < TIERS.length - 1 && average > (1000 / fps) * SLOW_FACTOR) stepTo(tier + 1)
  }

  function tick(now) {
    raf = requestAnimationFrame(tick)
    // A bake holds the last presented frame until it swaps.
    if (bake) return
    // 2 ms of slack so a frame that lands a hair early is not skipped.
    if (lastPresent && now - lastPresent < 1000 / paceFps() - 2) return
    const interval = lastTick ? now - lastTick : 0
    const dt = Math.min(interval / 1000, MAX_DT)
    lastTick = now
    lastPresent = now
    // Frames right after a resume or a re-bake are not representative.
    if (interval > 0 && interval < 250 && !needTrace) trackQuality(interval)
    try {
      present(dt)
    } catch (error) {
      fail(error)
    }
  }

  function reconcile() {
    if (!started || disposed) return
    const shouldRun = !still && docVisible && onScreen && active
    if (shouldRun && !running) {
      running = true
      lastTick = 0
      lastPresent = 0
      windowFrames = 0
      windowMs = 0
      settle = SETTLE_FRAMES
      raf = requestAnimationFrame(tick)
    } else if (!shouldRun && running) {
      running = false
      cancelAnimationFrame(raf)
    }
  }

  /**
   * Re-frame the camera. The new light paths are traced and refined on two
   * frames that present nothing (the canvas keeps showing the old frame), and
   * the first frame with the new framing is presented on the third, in the
   * same animation frame that calls `onSwap`: a page that holds a CSS
   * transform over the old frame resets it there, and the two land together.
   * Runs while paused and in still mode too. A newer request replaces one in
   * flight, whose promise then settles false without calling its onSwap.
   *
   * `dark: true` says nothing is visible right now, so a pending quality
   * step-up that needs a new canvas size may ride along with this bake.
   *
   * @param {(cssW: number, cssH: number) => object} fn
   * @param {{ onSwap?: () => void, dark?: boolean }} [opts]
   * @returns {Promise<boolean>} true once the new framing is on screen
   */
  function setFraming(fn, { onSwap, dark = false } = {}) {
    if (disposed) return Promise.resolve(false)
    framing = fn
    if (!started) {
      // The startup bake has not run yet; it reads `framing` itself.
      return ready.then(
        () => {
          if (disposed) return false
          onSwap?.()
          return true
        },
        () => false,
      )
    }
    if (bake) {
      cancelAnimationFrame(bakeRaf)
      bake.resolve(false)
    }
    return new Promise((resolve) => {
      bake = { fn, onSwap, dark, resolve, t0: performance.now() }
      mark('bake:start')
      runBake(bake)
    })
  }

  // A re-bake the renderer starts itself (resize, quality tier): same frames,
  // no swap callback.
  function rebake() {
    setFraming(framing)
  }

  function runBake(job) {
    let step = 0
    const advance = (now) => {
      if (disposed || bake !== job) return
      try {
        if (step === 0) {
          if (job.dark && stepUpWhenDark) stepTo(tier - 1, true)
          // Pick up any size change now, so it costs no extra bake.
          pendingResize = false
          const next = measure()
          if (next[0] !== size[0] || next[1] !== size[1]) resizeTargets(next)
          pipeline.setView(viewFor(job.fn, size))
          vgpu.frame(gpu, (f) => pipeline.encode(f, surface, { trace: true, present: false }))
        } else if (step === 1) {
          vgpu.frame(gpu, (f) => pipeline.encode(f, surface, { refine: true, present: false }))
          needTrace = false
          needRefine = false
        } else {
          const dt = still || !lastTick ? 0 : Math.min((now - lastTick) / 1000, MAX_DT)
          if (!still) lastTick = now
          lastPresent = now
          present(dt)
          bake = null
          // Same animation frame as the present above: see setFraming.
          job.onSwap?.()
          lastBakeMs = performance.now() - job.t0
          performance.measure?.('bh:bake', 'bh:bake:start')
          // The bake frames stretched the interval the next tick will see.
          settle = Math.max(settle, 2)
          job.resolve(true)
          return
        }
      } catch (error) {
        bake = null
        job.resolve(false)
        fail(error)
        return
      }
      step++
      bakeRaf = requestAnimationFrame(advance)
    }
    bakeRaf = requestAnimationFrame(advance)
  }

  /** Hold or resume the render loop; a held loop keeps its last frame. */
  function setActive(on) {
    active = !!on
    reconcile()
  }

  /** Cap presented frames per second, under the quality tier's own cap. */
  function setFps(cap) {
    fpsCap = cap > 0 ? cap : 60
  }

  /** Pointer yaw in radians at the window's edge; 0 recentres and ignores the mouse. */
  function setPointerGain(gain) {
    params.pointer = Math.max(0, gain)
    pointerTarget = pointerX * params.pointer
  }

  /** Off while the page knows frames will be uneven (a carousel drawing alongside). */
  function setQualityTracking(on) {
    if (tracking === !!on) return
    tracking = !!on
    windowFrames = 0
    windowMs = 0
    onTime = 0
    settle = SETTLE_FRAMES
  }

  /** Present once with the current params: for a paused loop or still mode. */
  function redraw() {
    if (!started || disposed || bake) return
    if (running) {
      // The loop presents on its next tick whatever the fps cap says.
      lastPresent = 0
      return
    }
    cancelAnimationFrame(redrawRaf)
    redrawRaf = requestAnimationFrame(() => {
      if (disposed || bake) return
      try {
        present(0)
      } catch (error) {
        fail(error)
      }
    })
  }

  function getState() {
    return {
      baking: !!bake,
      tier,
      framing: framingNow,
      active,
      running,
      fps: paceFps(),
      size: [...size],
      lastBakeMs,
    }
  }

  const onResize = () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      const next = measure()
      if (next[0] === size[0] && next[1] === size[1]) return
      pendingResize = true
      if (!bake) rebake()
    }, RESIZE_SETTLE_MS)
  }

  const onPointerMove = (event) => {
    if (event.pointerType !== 'mouse') return
    const x = event.clientX / Math.max(window.innerWidth, 1)
    pointerX = Math.max(-1, Math.min(1, x * 2 - 1))
    pointerTarget = pointerX * params.pointer
  }
  const recenter = () => {
    pointerX = 0
    pointerTarget = 0
  }
  const onPointerOut = (event) => {
    if (event.relatedTarget === null) recenter()
  }
  const onVisibility = () => {
    docVisible = !document.hidden
    if (!docVisible) recenter()
    reconcile()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    running = false
    cancelAnimationFrame(raf)
    cancelAnimationFrame(redrawRaf)
    cancelAnimationFrame(bakeRaf)
    bake?.resolve(false)
    bake = null
    clearTimeout(resizeTimer)
    observer?.disconnect()
    intersection?.disconnect()
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerout', onPointerOut)
    window.removeEventListener('blur', recenter)
    document.removeEventListener('visibilitychange', onVisibility)
    try {
      pipeline?.destroy()
      surface?.dispose()
    } finally {
      gpu?.dispose()
    }
  }

  // Resolves once a finished frame is on the canvas: the caller fades it in
  // from there. Rejects when WebGPU is missing or anything in setup fails.
  // Setup stages are marked on the performance timeline (bh:*), so a slow
  // start can be read straight off a DevTools trace.
  const ready = (async () => {
    if (!supportsWebGpu()) throw new Error('WebGPU unavailable')
    mark('start')
    const [api, { shaders }] = await Promise.all([import('vgpu'), import('./shaders.js')])
    mark('modules')
    if (disposed) return
    vgpu = api
    gpu = await vgpu.init()
    mark('device')
    if (disposed) {
      gpu.dispose()
      return
    }
    gpu.lost.then((info) => fail(new Error(`WebGPU device lost: ${info?.message ?? 'unknown'}`)))

    size = measure()
    surface = vgpu.surface(gpu, canvas, { size, alphaMode: 'opaque' })
    pipeline = createPipeline(vgpu, gpu, shaders)
    applySize(size)
    await pipeline.prewarm(surface.format)
    mark('compiled')
    if (disposed) return

    // The one-off bake runs on frames the viewer never sees (the canvas is
    // still transparent), one stage per frame, so no single frame carries
    // the whole cost. The framing is read again here: the page may have
    // chosen its station while the shaders compiled.
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    await nextFrame()
    if (disposed) return
    pipeline.setView(viewFor(framing, size))
    vgpu.frame(gpu, (f) => pipeline.encode(f, surface, { trace: true, present: false }))
    await nextFrame()
    if (disposed) return
    vgpu.frame(gpu, (f) => pipeline.encode(f, surface, { refine: true, present: false }))
    needTrace = false
    needRefine = false
    await nextFrame()
    if (disposed) return
    updateUniforms(0)
    vgpu.frame(gpu, (f) => pipeline.encode(f, surface))
    await gpu.settled()
    mark('ready')
    if (disposed) return

    observer = new ResizeObserver(onResize)
    observer.observe(canvas)
    intersection = new IntersectionObserver(
      (entries) => {
        onScreen = entries[entries.length - 1]?.isIntersecting ?? onScreen
        reconcile()
      },
      { threshold: 0 },
    )
    intersection.observe(canvas)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerout', onPointerOut, { passive: true })
    window.addEventListener('blur', recenter)
    document.addEventListener('visibilitychange', onVisibility)

    started = true
    reconcile()
  })().catch((error) => {
    const wasDisposed = disposed
    dispose()
    if (!wasDisposed) throw error
  })

  return {
    ready,
    params,
    dispose,
    setFraming,
    setActive,
    setFps,
    setPointerGain,
    setQualityTracking,
    redraw,
    getState,
  }
}
