import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { lit } from './moonPhase.js'
import colour1k from '../../assets/philosophy/moon/lroc-color-1k.webp'
import height1k from '../../assets/philosophy/moon/ldem-height-1k.webp'
import colour512 from '../../assets/philosophy/moon/lroc-color-512.webp'
import height512 from '../../assets/philosophy/moon/ldem-height-512.webp'

// A moon at any phase: the real surface, rendered by three.js (moonRender.js)
// and copied onto this component's own 2D canvas.
//
// `phase` runs 0 to 1 around one cycle: 0 is a new moon, 0.25 first quarter,
// 0.5 full, 0.75 last quarter, back to a new moon at 1.
//
// Philosophy.jsx turns the page's moon from inside its animation loop, so that
// must not cost a React render: the page holds a ref and calls
// `ref.current.setPhase(p)`, which draws at most one frame per animation frame.

// ---------------------------------------------------------------------------
// The engine: three.js and the two maps, fetched once the page has loaded and
// gone quiet. No moon is the largest thing on screen, and none should hold up
// the text the reader came for. The maps download alongside three.js, and are
// decoded off the main thread.
//
// Without WebGL (switched off, or a blocklisted GPU) there is no moon to draw:
// three.js is not even fetched, the moons stay hidden, and the strip still
// reads as eight names. The promise resolves to null then, and never rejects.

let engine = null

function canWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    // Give the test context straight back: browsers allow only a few at once.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

// A map, decoded off the main thread and already turned upside down for WebGL.
// A browser that cannot do that decodes it as an <img> instead.
async function loadMap(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${res.status}`)
    const image = await createImageBitmap(await res.blob(), {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    return { image, flipped: true }
  } catch {
    const image = new Image()
    image.src = url
    await image.decode()
    return { image, flipped: false }
  }
}

function loadEngine() {
  if (!engine) {
    engine = new Promise((resolve) => {
      const go = () => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 1500 }) : setTimeout(resolve, 200))
      if (document.readyState === 'complete') go()
      else window.addEventListener('load', go, { once: true })
    })
      .then(() => {
        if (!canWebGL()) return null
        // On a phone the largest moon is 40 CSS pixels: the half-size maps are
        // still sharper than the screen, at a quarter of the bytes.
        const small = window.matchMedia('(max-width: 900px)').matches
        return Promise.all([
          import('./moonRender.js'),
          loadMap(small ? colour512 : colour1k),
          loadMap(small ? height512 : height1k),
        ]).then(([m, colour, height]) => m.createMoonRenderer({ colour, height }))
      })
      .catch(() => null)
  }
  return engine
}

// ---------------------------------------------------------------------------
// Drawing. The page's moon turns with the scroll, so it draws in the next
// animation frame. The rest (the strip, tonight's) are drawn once, one per idle
// moment, so a slow phone never meets them all in one long task.

const urgent = new Set()
const backlog = new Set()
let frameId = 0
let idleId = 0

const later = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 32))

function runUrgent() {
  frameId = 0
  const jobs = [...urgent]
  urgent.clear()
  jobs.forEach((job) => job())
}

function runBacklog() {
  idleId = 0
  const [job] = backlog
  if (!job) return
  backlog.delete(job)
  job()
  if (backlog.size) idleId = later(runBacklog)
}

function schedule(job, now) {
  if (now) {
    backlog.delete(job)
    urgent.add(job)
    if (!frameId) frameId = requestAnimationFrame(runUrgent)
  } else if (!urgent.has(job)) {
    backlog.add(job)
    if (!idleId) idleId = later(runBacklog)
  }
}

function unschedule(job) {
  urgent.delete(job)
  backlog.delete(job)
}

// One moon's drawing state, made once per component. It is handed its two
// elements when it mounts, so nothing here is read during a React render.
function createPainter(initialPhase) {
  const s = { phase: initialPhase, drawn: NaN, px: 0, renderer: null, live: false, turning: false, root: null, canvas: null }

  const draw = () => {
    const c = s.canvas
    if (!s.live || !s.renderer || !c || !c.clientWidth) return
    const px = Math.round(c.clientWidth * Math.min(2, window.devicePixelRatio || 1))
    if (s.phase === s.drawn && px === s.px) return
    const frame = s.renderer.render(s.phase, px)
    // The context went while drawing: the next request makes a new one.
    if (!frame) return
    if (c.width !== px || c.height !== px) {
      c.width = px
      c.height = px
    }
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, px, px)
    ctx.drawImage(frame, 0, 0, px, px)
    s.drawn = s.phase
    s.px = px
    s.root?.classList.add('is-drawn')
  }

  const request = () => {
    if (s.renderer) schedule(draw, s.turning)
  }

  return {
    // `turning` marks a moon driven from an animation loop.
    setPhase(next, turning) {
      s.phase = next
      if (turning) s.turning = true
      s.root?.style.setProperty('--lit', lit(next).toFixed(3))
      request()
    },
    mount(root, canvas) {
      s.root = root
      s.canvas = canvas
      s.live = true
      loadEngine().then((r) => {
        if (!s.live || !r) return
        s.renderer = r
        request()
      })
      // The page's moon changes size with the viewport: redraw it sharp.
      const resize = new ResizeObserver(request)
      if (s.canvas) resize.observe(s.canvas)
      return () => {
        s.live = false
        resize.disconnect()
        unschedule(draw)
      }
    },
  }
}

export default function Moon({ phase = 0, className, ref }) {
  const rootRef = useRef(null)
  const canvasRef = useRef(null)
  const [painter] = useState(() => createPainter(phase))

  useImperativeHandle(ref, () => ({ setPhase: (next) => painter.setPhase(next, true) }), [painter])

  // A phase passed as a prop (the strip's moons, tonight's) draws once.
  useEffect(() => {
    painter.setPhase(phase, false)
  }, [painter, phase])

  useEffect(() => painter.mount(rootRef.current, canvasRef.current), [painter])

  return (
    <div
      ref={rootRef}
      className={className ? `ph-moon ${className}` : 'ph-moon'}
      style={{ '--lit': lit(phase).toFixed(3) }}
      aria-hidden="true"
    >
      <span className="ph-moon-glow" />
      <canvas ref={canvasRef} className="ph-moon-canvas" />
    </div>
  )
}
