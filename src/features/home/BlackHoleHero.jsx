import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { OVERSCAN, heroHoleFraction, stationFraming } from './blackhole/settings.js'
import { HERO_POSTER, STATION_POSTERS, TALL_QUERY } from './blackhole/posters.js'
import './BlackHoleHero.css'

const DEFAULT_POINTER = 0.11

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Whether the live render is worth trying here. Reduced motion gets the still
// pictures: a ray tracer running for a page that is asked to hold still is all
// cost. So does a visitor saving data, and a weak device (under four cores or
// 4 GB): the posters are the same image, without minutes of GPU work. Both
// device numbers are coarse and Chromium-only, so a missing one counts as
// capable.
function wantsLive() {
  if (typeof navigator === 'undefined' || !navigator.gpu) return false
  if (prefersReducedMotion()) return false
  if (navigator.connection?.saveData) return false
  if ((navigator.hardwareConcurrency || 8) < 4) return false
  if ((navigator.deviceMemory || 8) < 4) return false
  return true
}

// navigator.gpu only says the API exists. Asking for an adapter says whether a
// real GPU is behind it, before ~80 kB of vgpu and shaders are downloaded to
// find out. A software (fallback) adapter would trace the hole on the CPU.
async function hasHardwareAdapter() {
  try {
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter) return false
    return !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter)
  } catch {
    return false
  }
}

// Loaded and decoded, so a reveal starts on a picture and not on an empty box.
// A failed load resolves too: the page goes on without its poster.
function whenDecoded(img) {
  if (!img) return Promise.resolve()
  const loaded = img.complete
    ? Promise.resolve()
    : new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true })
        img.addEventListener('error', resolve, { once: true })
      })
  return loaded.then(() => img.decode?.()).catch(() => {})
}

// After the poster's first frames have been drawn and the browser has a quiet
// moment: the live render's download and shader compile then never compete
// with the picture that is the page's largest paint.
function whenSettled() {
  return new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(resolve, { timeout: 1200 })
        else setTimeout(resolve, 200)
      }),
    )
  })
}

/**
 * The page's black hole: one fixed layer behind everything, a ray-traced
 * black hole rendered with WebGPU (vgpu), turned a little by the pointer. It
 * owns no scroll timeline: the page drives it through the handle passed to
 * `onReady` (see makeHandle below).
 *
 * The hero poster, rendered from the same shaders, is always what paints
 * first: it is preloaded from index.html at the size the screen needs, and
 * revealed as soon as it has loaded. Only then, where a live render is wanted
 * (wantsLive, hasHardwareAdapter), is the renderer fetched and started; it
 * crossfades over the poster once its first frame is ready. Everywhere else
 * the posters are the black hole, including one per camera station.
 *
 * Decorative: aria-hidden, no pointer events, nothing to focus.
 */
export default function BlackHoleHero({ onReady }) {
  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const layerRef = useRef(null)
  const canvasRef = useRef(null)
  const scrimRef = useRef(null)
  const floorRef = useRef(null)
  const dimRef = useRef(null)
  // Filled in place as station pictures mount, so a page holding
  // handle.posters sees them arrive.
  const postersRef = useRef({})
  const onReadyRef = useRef(onReady)
  // Settles when the hero poster starts to show; the live render waits on it.
  const posterShownRef = useRef(null)
  // 'gpu': a live render is wanted (and may still be starting). 'poster':
  // posters only, chosen up front or after the live render failed.
  const [mode, setMode] = useState(() => (wantsLive() ? 'gpu' : 'poster'))
  // The live canvas is up and opaque, so the hero poster under it can go.
  const [liveShown, setLiveShown] = useState(false)
  // Station posters only exist in poster mode (a live render never downloads
  // them), and only once the visitor starts to move down the page: until then
  // nothing but the hero is on screen, and five pictures nobody has scrolled
  // to yet would only slow a phone's first load. The first station is a good
  // screen of scrolling away, time enough for its picture to arrive.
  const [stationsOn, setStationsOn] = useState(false)

  useEffect(() => {
    onReadyRef.current = onReady
  })

  useEffect(() => {
    if (mode !== 'poster' || !STATION_POSTERS.length) return undefined
    const events = ['scroll', 'wheel', 'touchmove', 'keydown']
    let frame = 0
    const off = () => events.forEach((type) => window.removeEventListener(type, show))
    function show() {
      off()
      frame = requestAnimationFrame(() => setStationsOn(true))
    }
    // Already down the page: a deep link, or a refresh mid-scroll.
    if (window.scrollY > 0) show()
    else events.forEach((type) => window.addEventListener(type, show, { passive: true }))
    return () => {
      off()
      cancelAnimationFrame(frame)
    }
  }, [mode])

  // The hero poster's reveal, once per mount and in either mode: it rises out
  // of the dark and settles about the hole. Past half the hero there is no
  // hero to light (a deep link or a refresh), so it just fades in.
  useEffect(() => {
    const layer = layerRef.current
    const scrim = scrimRef.current
    if (!layer || !scrim) return undefined
    const reduce = prefersReducedMotion()
    const portrait = window.matchMedia(TALL_QUERY).matches
    // The scrim is exactly the hero's box (100svh from the viewport top).
    const svh = scrim.offsetHeight || window.innerHeight
    // The reveal scales about the hole, not the middle of the larger layer.
    gsap.set(layer, { transformOrigin: `50% ${OVERSCAN + heroHoleFraction(portrait) * svh}px` })

    let cancelled = false
    let tween = null
    posterShownRef.current = whenDecoded(postersRef.current.hero?.querySelector('img')).then(() => {
      if (cancelled) return
      if (reduce || window.scrollY > 0.5 * svh) {
        tween = gsap.to(layer, { opacity: 1, duration: reduce ? 0 : 0.6, ease: 'power2.inOut' })
        return
      }
      tween = gsap.fromTo(layer, { opacity: 0, scale: 1.08 }, { opacity: 1, scale: 1, duration: 2.6, ease: 'expo.out' })
    })
    return () => {
      cancelled = true
      tween?.kill()
    }
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    const layer = layerRef.current
    const scrim = scrimRef.current
    if (!stage || !layer || !scrim) return undefined

    const parallax = cssParallax(layer, prefersReducedMotion())
    const svh = () => scrim.offsetHeight || window.innerHeight
    let blackHole = null
    let cancelled = false
    let fade = null

    const announce = (renderer) => {
      if (cancelled || !onReadyRef.current) return
      const handle = makeHandle({
        mode: renderer ? 'gpu' : 'poster',
        renderer,
        parallax,
        els: {
          root: rootRef.current,
          stage,
          layer,
          scrim,
          floor: floorRef.current,
          dim: dimRef.current,
          canvas: renderer ? canvasRef.current : null,
        },
        posters: postersRef.current,
      })
      // The page's code, not ours: a throw there must not read as a failed
      // render and drop the page to posters.
      try {
        onReadyRef.current(handle)
      } catch (error) {
        ;(window.reportError ?? console.error)(error)
      }
    }

    if (mode === 'poster') {
      // After the commit's effects have all run: a child's effects run
      // before its parent's, and the page sets up its scene in its own.
      queueMicrotask(() => announce(null))
      return () => {
        cancelled = true
        parallax.dispose()
      }
    }

    const canvas = canvasRef.current
    performance.mark?.('bh:mount')
    ;(posterShownRef.current ?? Promise.resolve())
      .then(whenSettled)
      .then(() => !cancelled && hasHardwareAdapter())
      .then((hardware) => {
        if (cancelled) return undefined
        if (!hardware) {
          setMode('poster')
          return undefined
        }
        // Fetch the WebGPU runtime and shaders alongside the renderer
        // module, not after it.
        import('vgpu').catch(() => {})
        import('./blackhole/shaders.js').catch(() => {})
        return import('./blackhole/renderer.js').then(({ createBlackHole }) => {
          if (cancelled) return undefined
          blackHole = createBlackHole({
            canvas,
            onLost: () => !cancelled && setMode('poster'),
            // The hero station until the page says otherwise.
            framing: (w, h) =>
              stationFraming('hero', w, h, { svh: svh(), portrait: window.matchMedia(TALL_QUERY).matches }),
          })
          return blackHole.ready.then(() => {
            if (cancelled) return
            // Before the crossfade, so the page can gate a deep link's first
            // frames before the canvas shows.
            announce(blackHole)
            fade = gsap.to(canvas, {
              opacity: 1,
              duration: 1.6,
              ease: 'power2.inOut',
              onComplete: () => !cancelled && setLiveShown(true),
            })
          })
        })
      })
      .catch(() => {
        if (!cancelled) setMode('poster')
      })

    return () => {
      cancelled = true
      fade?.kill()
      parallax.dispose()
      blackHole?.dispose()
    }
  }, [mode])

  const showPoster = mode === 'poster' || !liveShown
  const keepPoster = (key, el) => {
    if (el) postersRef.current[key] = el
    else delete postersRef.current[key]
  }

  return (
    <div className="bh" aria-hidden="true" ref={rootRef}>
      <div className="bh-stage" ref={stageRef}>
        <div className="bh-layer" ref={layerRef}>
          {showPoster && (
            <picture className="bh-poster" ref={(el) => keepPoster('hero', el)}>
              <source media={TALL_QUERY} srcSet={HERO_POSTER.tall.srcSet} sizes={HERO_POSTER.tall.sizes} />
              {/* The page's largest paint: fetched first, at high priority
                  (index.html preloads the same srcset). */}
              <img
                src={HERO_POSTER.wide.src}
                srcSet={HERO_POSTER.wide.srcSet}
                sizes={HERO_POSTER.wide.sizes}
                alt=""
                fetchPriority="high"
              />
            </picture>
          )}
          {mode === 'poster' &&
            stationsOn &&
            STATION_POSTERS.map(({ key, wide, tall }) => (
              <picture
                key={key}
                className={`bh-p bh-p--${key}`}
                ref={(el) => keepPoster(key, el)}
              >
                <source media={TALL_QUERY} srcSet={tall.srcSet} sizes={tall.sizes} />
                <img src={wide.src} srcSet={wide.srcSet} sizes={wide.sizes} alt="" decoding="async" />
              </picture>
            ))}
          {mode === 'gpu' && <canvas className="bh-canvas" ref={canvasRef} />}
        </div>
      </div>
      <div className="bh-dim" ref={dimRef} />
      <div className="bh-scrim" ref={scrimRef} />
      <div className="bh-floor" ref={floorRef} />
    </div>
  )
}

// A few pixels of CSS parallax on .bh-layer, on top of the live yaw. Its
// strength follows the page's pointer gain, so it eases out with the yaw.
function cssParallax(layer, reduce) {
  if (reduce) return { setGain() {}, dispose() {} }
  const toX = gsap.quickTo(layer, 'x', { duration: 1.4, ease: 'power3.out' })
  const toY = gsap.quickTo(layer, 'y', { duration: 1.4, ease: 'power3.out' })
  let gain = 1
  let nx = 0
  let ny = 0
  const apply = () => {
    toX(nx * -10 * gain)
    toY(ny * -6 * gain)
  }
  const move = (event) => {
    if (event.pointerType !== 'mouse' || gain <= 0) return
    nx = (event.clientX / window.innerWidth) * 2 - 1
    ny = (event.clientY / window.innerHeight) * 2 - 1
    apply()
  }
  window.addEventListener('pointermove', move, { passive: true })
  return {
    setGain(next) {
      if (next === gain) return
      gain = next
      apply()
    },
    dispose() {
      window.removeEventListener('pointermove', move)
    },
  }
}

/**
 * What the page drives. The same shape in both modes, so a scene can hold
 * one reference; in poster mode the render calls are no-ops and the page
 * moves the poster layers itself.
 *
 *   mode            'gpu' | 'poster'
 *   root, stage, layer, scrim, floor, dim, canvas   the layer's elements
 *   posters         { hero, ring, orbit, stars, corona, lit }: picture
 *                   elements present right now (poster mode, or the hero
 *                   placeholder); stations appear after window load
 *   params          the renderer's live params (a detached copy in poster mode)
 *   pointerOn       pointer yaw and parallax are on (setting it toggles them)
 *   setFraming, setActive, setFps, setPointerGain, setQualityTracking,
 *   redraw, getState                       see renderer.js
 */
function makeHandle({ mode, renderer, parallax, els, posters }) {
  const params = renderer?.params ?? {
    exposure: 1,
    ignite: 1,
    spin: 1,
    yaw: 0,
    scrollExposure: 1,
    scrollSpin: 1,
    scrollYaw: 0,
    pointer: DEFAULT_POINTER,
    pageIgnite: 1,
    ringHold: 0,
    ring: 1,
    stars: 1,
    gate: 1,
    flow: 1,
    vignette: 1,
  }
  let gain = params.pointer
  const setPointerGain = (next) => {
    gain = Math.max(0, next)
    if (renderer) renderer.setPointerGain(gain)
    else params.pointer = gain
    parallax.setGain(gain / DEFAULT_POINTER)
  }
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  return {
    mode,
    ...els,
    posters,
    params,
    get pointerOn() {
      return gain > 0
    },
    set pointerOn(on) {
      setPointerGain(on ? DEFAULT_POINTER : 0)
    },
    setPointerGain,
    setFraming: renderer
      ? renderer.setFraming
      : (fn, { onSwap } = {}) =>
          nextFrame().then(() => {
            onSwap?.()
            return true
          }),
    setActive: renderer ? renderer.setActive : () => {},
    setFps: renderer ? renderer.setFps : () => {},
    setQualityTracking: renderer ? renderer.setQualityTracking : () => {},
    redraw: renderer ? renderer.redraw : () => {},
    getState: renderer
      ? () => ({ mode, ...renderer.getState() })
      : () => ({ mode, baking: false, tier: 0, framing: null, active: false, running: false }),
  }
}
