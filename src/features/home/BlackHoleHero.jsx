import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { supportsWebGpu } from './blackhole/renderer.js'
import { OVERSCAN, heroHoleFraction, stationFraming } from './blackhole/settings.js'
import posterWide from '../../assets/blackhole/poster-wide.webp'
import posterTall from '../../assets/blackhole/poster-tall.webp'
import './BlackHoleHero.css'

// If the live render is not up by then, show the poster in its place and keep
// going; the canvas crossfades over it when it is ready. Shader compilation is
// the slow part, and a busy main thread (other components booting) delays
// module evaluation too, so a slow start is no reason to give up on it.
const PLACEHOLDER_AFTER_MS = 2500

const TALL_QUERY = '(max-aspect-ratio: 9/10)'
const DEFAULT_POINTER = 0.11

// Station posters for browsers without WebGPU, rendered by
// `npm run render:poster`. Globbed rather than imported so a station whose
// files are not rendered yet is simply left out instead of breaking the
// build. The URLs are only strings until poster mode mounts the pictures.
const STATION_FILES = import.meta.glob('../assets/blackhole/poster-*-{wide,tall}.webp', {
  eager: true,
  import: 'default',
})
const STATIONS = [
  ['ring', 'ring'],
  ['orbit', 'orbit'],
  ['finale-stars', 'stars'],
  ['finale-corona', 'corona'],
  ['finale-lit', 'lit'],
]
  .map(([name, key]) => {
    const wide = STATION_FILES[`../assets/blackhole/poster-${name}-wide.webp`]
    const tall = STATION_FILES[`../assets/blackhole/poster-${name}-tall.webp`]
    return { name, key, wide: wide ?? tall, tall: tall ?? wide }
  })
  .filter((station) => station.wide)

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The page's black hole: one fixed layer behind everything, a ray-traced
 * black hole rendered with WebGPU (vgpu), lit by a GSAP intro and turned a
 * little by the pointer. It owns no scroll timeline: the page drives it
 * through the handle passed to `onReady` (see makeHandle below). Browsers
 * without WebGPU get posters rendered from the same shaders.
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
  // 'gpu': live render (possibly still starting). 'poster': WebGPU missing
  // or failed, posters only.
  const [mode, setMode] = useState(() => (supportsWebGpu() ? 'gpu' : 'poster'))
  // Poster shown under a live render that is still starting.
  const [placeholder, setPlaceholder] = useState(false)
  // Station posters wait for the page's own load, and only exist in poster
  // mode: a live render never downloads them.
  const [stationsOn, setStationsOn] = useState(false)

  useEffect(() => {
    onReadyRef.current = onReady
  })

  useEffect(() => {
    if (mode !== 'poster' || !STATIONS.length) return undefined
    let frame = 0
    const show = () => {
      frame = requestAnimationFrame(() => setStationsOn(true))
    }
    if (document.readyState === 'complete') show()
    else window.addEventListener('load', show, { once: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('load', show)
    }
  }, [mode])

  useEffect(() => {
    const stage = stageRef.current
    const layer = layerRef.current
    const scrim = scrimRef.current
    if (!stage || !layer || !scrim) return undefined

    const reduce = prefersReducedMotion()
    const portrait = window.matchMedia(TALL_QUERY).matches
    // The scrim is exactly the hero's box (100svh from the viewport top).
    const svh = () => scrim.offsetHeight || window.innerHeight
    // Past half the hero there is no hero to light: the page has scrolled (a
    // deep link or a refresh), so the render just fades in where it is.
    const deep = () => window.scrollY > 0.5 * svh()
    // The intro scales about the hole, not the middle of the larger canvas.
    gsap.set(layer, { transformOrigin: `50% ${OVERSCAN + heroHoleFraction(portrait) * svh()}px` })

    const ctx = gsap.context(() => {}, rootRef.current)
    const parallax = cssParallax(layer, reduce)
    let blackHole = null
    let cancelled = false
    let placeholderTimer = 0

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

    const revealPoster = () =>
      ctx.add(() => {
        if (reduce || deep()) {
          gsap.to(layer, { opacity: 1, duration: reduce ? 0 : 0.6, ease: 'power2.inOut' })
          return
        }
        gsap.fromTo(
          layer,
          { opacity: 0, scale: 1.08 },
          { opacity: 1, scale: 1, duration: 2.6, ease: 'expo.out', delay: 0.1 },
        )
      })

    if (mode === 'poster') {
      // Already visible if it was the placeholder for a render that failed.
      if (+getComputedStyle(layer).opacity < 0.01) revealPoster()
      // After the commit's effects have all run: a child's effects run
      // before its parent's, and the page sets up its scene in its own.
      queueMicrotask(() => announce(null))
      return () => {
        cancelled = true
        parallax.dispose()
        ctx.revert()
      }
    }

    const canvas = canvasRef.current
    performance.mark?.('bh:mount')
    // Start fetching the WebGPU runtime and shaders now, alongside the
    // renderer module, instead of after it.
    import('vgpu').catch(() => {})
    import('./blackhole/shaders.js').catch(() => {})

    let placeholderShown = false
    placeholderTimer = window.setTimeout(() => {
      if (cancelled) return
      placeholderShown = true
      setPlaceholder(true)
      revealPoster()
    }, PLACEHOLDER_AFTER_MS)

    import('./blackhole/renderer.js')
      .then(({ createBlackHole }) => {
        if (cancelled) return undefined
        blackHole = createBlackHole({
          canvas,
          still: reduce,
          onLost: () => !cancelled && setMode('poster'),
          // The hero station until the page says otherwise.
          framing: (w, h) =>
            stationFraming('hero', w, h, { svh: svh(), portrait: window.matchMedia(TALL_QUERY).matches }),
        })
        const params = blackHole.params
        // Start dark, unlit and spinning fast; the intro settles all three.
        if (!reduce) Object.assign(params, { exposure: 0, ignite: 0, spin: 5, yaw: 0.55 })

        return blackHole.ready.then(() => {
          window.clearTimeout(placeholderTimer)
          if (cancelled) return
          const skip = placeholderShown || reduce || deep()
          if (skip) {
            Object.assign(params, { exposure: 1, ignite: 1, spin: 1, yaw: 0 })
            // The startup frame was drawn dark; show the settled one.
            blackHole.redraw()
          }
          // Before any reveal, so the page can gate a deep link's first
          // frames before the canvas fades in.
          announce(blackHole)
          ctx.add(() => {
            if (skip) {
              // Something is already on screen, or there is no hero to
              // light: crossfade, no ignition.
              gsap.set(layer, { opacity: 1 })
              gsap.to(canvas, {
                opacity: 1,
                duration: placeholderShown ? 1.6 : 0.6,
                ease: 'power2.inOut',
                onComplete: () => !cancelled && setPlaceholder(false),
              })
              return
            }
            gsap.set([layer, canvas], { opacity: 1 })
            gsap
              .timeline()
              // Stars first, then the disk lights from its inner edge out
              // while its spin and the camera settle.
              .to(params, { exposure: 1, duration: 2.6, ease: 'power2.out' }, 0)
              .to(params, { ignite: 1, duration: 4.2, ease: 'power1.inOut' }, 0.35)
              .to(params, { spin: 1, duration: 5, ease: 'power3.out' }, 0)
              .to(params, { yaw: 0, duration: 5.4, ease: 'expo.out' }, 0)
              .fromTo(layer, { scale: 1.1 }, { scale: 1, duration: 5.4, ease: 'expo.out' }, 0)
          })
        })
      })
      .catch(() => {
        if (!cancelled) setMode('poster')
      })

    return () => {
      cancelled = true
      window.clearTimeout(placeholderTimer)
      parallax.dispose()
      ctx.revert()
      blackHole?.dispose()
    }
  }, [mode])

  const showPoster = mode === 'poster' || placeholder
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
              <source media={TALL_QUERY} srcSet={posterTall} />
              <img src={posterWide} alt="" decoding="async" />
            </picture>
          )}
          {mode === 'poster' &&
            stationsOn &&
            STATIONS.map(({ key, wide, tall }) => (
              <picture
                key={key}
                className={`bh-p bh-p--${key}`}
                ref={(el) => keepPoster(key, el)}
              >
                <source media={TALL_QUERY} srcSet={tall} />
                <img src={wide} alt="" decoding="async" />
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
