import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { LAYOUTS, SHORT_QUERY, SPIN_SECONDS, TALL_QUERY, layoutName, shipOnScreen } from './shipLayout.js'
import POSTERS from './shipPosters.json'
import wide1x from '../../../assets/about/ship-rest-wide-1x.webp'
import wide2x from '../../../assets/about/ship-rest-wide-2x.webp'
import short1x from '../../../assets/about/ship-rest-short-1x.webp'
import short2x from '../../../assets/about/ship-rest-short-2x.webp'
import tall1x from '../../../assets/about/ship-rest-tall-1x.webp'
import tall2x from '../../../assets/about/ship-rest-tall-2x.webp'
import earthLarge from '../../../assets/about/earth-map-6144.webp'
import earthSmall from '../../../assets/about/earth-map-4096.webp'

// The About hero's live layer, over the photograph: the Earth turning below
// the sky, and the spacecraft leaving over it.
//
// What paints first is all still: the photograph already has the globe baked
// in at the angle the live one starts from (scripts/build-hero-orbit.mjs), and
// a still of the ship at rest (scripts/render-spacecraft-poster.mjs) sits over
// it. Where a live render is worth it, three.js, the model and an earth map are
// fetched once the hero photo is in and the page has loaded and gone idle.
// The canvas then crossfades in over the stills on its first frame, which is
// the same picture, and only once it has fully covered them does the globe
// start to turn, easing up to speed: one turn every SPIN_SECONDS.
//
// Everywhere else (reduced motion, Save-Data, under four cores or 4 GB, no
// WebGL2, or a lost context) the stills stay: the globe does not turn, and the
// ship makes its one movement with a CSS transform, from the same numbers
// (shipLayout.js).
//
// The page drives it through the handle: setProgress(eased) every frame of
// the hero's own timeline. Nothing here runs a loop of its own. The live scene
// draws only when the ship's progress or the globe's angle has moved, and the
// globe's clock only runs while the hero is on screen and the tab is visible,
// so a page scrolled past the hero, or a hidden tab, leaves the GPU idle.
//
// Decorative: everything is aria-hidden, nothing takes the pointer or focus.

const MODEL_URL = '/models/spacecraft.glb'
const EARTH_MAPS = { large: earthLarge, small: earthSmall }
// How long the globe takes to reach its full turning speed.
const SPIN_EASE_MS = 2500

const STILLS = {
  wide: [wide1x, wide2x],
  short: [short1x, short2x],
  tall: [tall1x, tall2x],
}

const srcSet = (name) => STILLS[name].map((src, i) => `${src} ${POSTERS[name].widths[i]}w`).join(', ')
const sizes = (name) => `${(POSTERS[name].width * 100).toFixed(2)}vw`

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Whether a live render is worth trying here. Both device numbers are coarse
// and Chromium-only, so a missing one counts as capable.
function wantsLive() {
  if (typeof window === 'undefined') return false
  if (prefersReducedMotion()) return false
  if (navigator.connection?.saveData) return false
  if ((navigator.hardwareConcurrency || 8) < 4) return false
  if ((navigator.deviceMemory || 8) < 4) return false
  return true
}

// three.js r182 needs WebGL2. Asked before three.js is downloaded, and the
// test context is handed straight back: browsers allow only a few at once.
function hasWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

function afterLoadAndIdle(signal) {
  return new Promise((resolve) => {
    const idle = () => {
      if (signal.aborted) return
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 1500 })
      else setTimeout(resolve, 200)
    }
    if (document.readyState === 'complete') idle()
    else window.addEventListener('load', idle, { once: true, signal })
  })
}

// The stage is position: fixed and fills the viewport.
const viewport = () => ({ width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight })

// Where the still sits at rest for this viewport: its width scales with the
// viewport's, like the live ship's, and its anchor goes on the resting point.
function stillBox({ width: vw, height: vh }) {
  const name = layoutName(vw, vh)
  const meta = POSTERS[name]
  const layout = LAYOUTS[name]
  const width = meta.width * vw
  const height = width * meta.aspect
  return {
    name,
    left: layout.S[0] * vw - meta.anchor[0] * width,
    top: layout.S[1] * vh - meta.anchor[1] * height,
    width,
    origin: `${meta.anchor[0] * 100}% ${meta.anchor[1] * 100}%`,
  }
}

/**
 * @param {object} props
 * @param {import('react').Ref} props.ref       gets { setProgress(eased) }
 * @param {boolean} props.ready                 the hero photo is in
 * @param {import('react').RefObject} props.boundsRef  the hero's scroll track:
 *   while it (plus the section that dissolves over it) is out of view, the live
 *   scene does not draw.
 */
export default function SpacecraftLayer({ ref, ready, boundsRef }) {
  const stillRef = useRef(null)
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const progressRef = useRef(0)
  const stillDrawnRef = useRef(NaN)
  const inViewRef = useRef(true)
  const dirtyRef = useRef(false)
  const stillOffRef = useRef(false)
  // The globe's clock: seconds turned so far, and when it was last advanced.
  // It starts once the canvas has covered the stills, and only runs while the
  // hero is on screen and the tab is visible.
  const spinRef = useRef({ on: false, since: 0, seconds: 0, last: 0 })

  const [live, setLive] = useState(wantsLive)
  // The canvas has drawn its first frame and is fading in over the still.
  const [canvasOn, setCanvasOn] = useState(false)
  // ...and has finished, so the still can go.
  const [stillOff, setStillOff] = useState(false)

  // Places the still for the current viewport and progress. Imperative, so a
  // scroll never costs a React render.
  const placeStill = (force = false) => {
    const still = stillRef.current
    // Once the canvas has taken over, the still is hidden and left where it is.
    if (!still || (stillOffRef.current && !force)) return
    const p = progressRef.current
    if (!force && Math.abs(p - stillDrawnRef.current) <= 1e-4) return
    stillDrawnRef.current = p
    const view = viewport()
    const box = stillBox(view)
    still.style.left = `${box.left}px`
    still.style.top = `${box.top}px`
    still.style.width = `${box.width}px`
    still.style.transformOrigin = box.origin
    const { x, y, k, rest } = shipOnScreen(LAYOUTS[box.name], view.width, view.height, p)
    still.style.transform = p > 0 ? `translate3d(${x - rest[0]}px, ${y - rest[1]}px, 0) scale(${k})` : ''
  }

  // Before the first paint, so the still never shows anywhere but its place.
  useLayoutEffect(() => {
    stillOffRef.current = stillOff
    placeStill(true)
  })

  const draw = (fn) => {
    if (!inViewRef.current || document.hidden) {
      dirtyRef.current = true
      return
    }
    dirtyRef.current = false
    fn()
  }

  // Where the globe has turned to, advanced to now.
  const spinAngle = () => {
    const spin = spinRef.current
    const now = performance.now()
    if (spin.on && inViewRef.current && !document.hidden) {
      // Capped, so a long frame (or a return to the tab) is not a jump.
      const dt = Math.min(now - spin.last, 100)
      const ease = Math.min(1, (now - spin.since) / SPIN_EASE_MS)
      spin.seconds += (dt / 1000) * ease * ease * (3 - 2 * ease)
    }
    spin.last = now
    return (spin.seconds / SPIN_SECONDS) * Math.PI * 2
  }

  useImperativeHandle(ref, () => ({
    setProgress(p) {
      progressRef.current = p
      placeStill()
      const scene = sceneRef.current
      if (!scene) return
      const angle = spinAngle()
      draw(() => scene.frame(p, angle))
    },
  }))

  // Window size: the still is re-placed, the live scene redraws.
  useEffect(() => {
    let frame = 0
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        placeStill(true)
        const scene = sceneRef.current
        if (scene) draw(() => scene.resize(viewport().width, viewport().height))
      })
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
  })

  // In view, and the tab showing: a draw that was skipped meanwhile happens.
  useEffect(() => {
    const target = boundsRef?.current
    const catchUp = () => {
      const scene = sceneRef.current
      if (!scene || !dirtyRef.current || !inViewRef.current || document.hidden) return
      dirtyRef.current = false
      spinRef.current.last = performance.now()
      const { width, height } = viewport()
      if (!scene.resize(width, height)) scene.render()
    }
    // The track ends where the bio starts to dissolve over the stage; it is
    // only fully covered once the bio's solid ground (62vh down) is past the
    // top of the screen, hence the extended top margin.
    const observer = target
      ? new IntersectionObserver(([entry]) => {
          inViewRef.current = entry.isIntersecting
          catchUp()
        }, { rootMargin: '65% 0px 0px 0px' })
      : null
    if (observer) observer.observe(target)
    document.addEventListener('visibilitychange', catchUp)
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', catchUp)
    }
  }, [boundsRef])

  // The live render.
  useEffect(() => {
    if (!live || !ready) return undefined
    const controller = new AbortController()
    const { signal } = controller
    let scene = null
    let fade = 0

    const fallBack = () => {
      if (signal.aborted) return
      setCanvasOn(false)
      setStillOff(false)
      setLive(false)
    }

    const onLost = (event) => {
      event.preventDefault()
      sceneRef.current = null
      scene?.dispose()
      scene = null
      stillDrawnRef.current = NaN
      fallBack()
    }

    ;(async () => {
      await afterLoadAndIdle(signal)
      if (signal.aborted) return
      if (!hasWebGL2()) {
        fallBack()
        return
      }
      const { createShipScene } = await import('./shipScene.js')
      const canvas = canvasRef.current
      if (signal.aborted || !canvas) return
      canvas.addEventListener('webglcontextlost', onLost, { signal })
      const { width, height } = viewport()
      scene = createShipScene(canvas, { modelUrl: MODEL_URL, maps: EARTH_MAPS, size: [width, height] })
      if (!(await scene.ready) || signal.aborted) return
      // The first frame: the ship where the page has it, the globe at angle 0,
      // which is the picture already on screen.
      spinRef.current = { on: false, since: 0, seconds: 0, last: performance.now() }
      scene.frame(progressRef.current, 0)
      const now = viewport()
      scene.resize(now.width, now.height)
      sceneRef.current = scene
      // One frame for the browser to present it, then the fade.
      requestAnimationFrame(() => {
        if (signal.aborted) return
        setCanvasOn(true)
        // Longer than the canvas's own .8s fade: the stills only go, and the
        // globe only starts to turn, once the canvas fully covers them.
        fade = window.setTimeout(() => {
          setStillOff(true)
          const at = performance.now()
          spinRef.current = { on: true, since: at, seconds: 0, last: at }
        }, 900)
      })
    })().catch(() => {
      scene?.dispose()
      scene = null
      sceneRef.current = null
      fallBack()
    })

    return () => {
      controller.abort()
      window.clearTimeout(fade)
      sceneRef.current = null
      scene?.dispose()
    }
  }, [live, ready])

  return (
    <div className="hero-ship" aria-hidden="true">
      <picture>
        <source media={TALL_QUERY} srcSet={srcSet('tall')} sizes={sizes('tall')} />
        <source media={SHORT_QUERY} srcSet={srcSet('short')} sizes={sizes('short')} />
        <img
          ref={stillRef}
          className="hero-ship-still"
          src={STILLS.wide[0]}
          srcSet={srcSet('wide')}
          sizes={sizes('wide')}
          alt=""
          decoding="async"
          fetchPriority="low"
          draggable={false}
          data-off={stillOff ? '' : undefined}
        />
      </picture>
      {live && <canvas ref={canvasRef} className="hero-ship-canvas" data-on={canvasOn ? '' : undefined} />}
    </div>
  )
}
