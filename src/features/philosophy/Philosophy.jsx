import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SiteNav, SiteFooter } from '../shell/SiteChrome'
import heroImg from '../../assets/philosophy/hero-ridgeline.webp'
import markBandImg from '../../assets/philosophy/mark-band.webp'
import practiceImg from '../../assets/philosophy/practice.webp'
import markLogo from '../../assets/philosophy/greenhueblues-mark.webp'
import ContactCta from '../../shared/ui/ContactCta.jsx'
import Moon from './Moon.jsx'
import PhaseStrip from './PhaseStrip.jsx'
import { STARS_A, STARS_B } from './sky.js'
import { PHASES } from './tonight.js'
import { scrollToOffset } from '../../shared/scroll/lenis.js'
import './Philosophy.css'

// The six stages the dial turns through. Devanagari numerals are the design's,
// and they are also what the particle canvas rasterises.
const STAGES = [
  {
    n: '०१', label: 'NOTICE',
    body: "Nothing starts as an idea. It starts as a snag: a ratio in a stairwell, a colour on a ridge at five in the morning, a sentence overheard wrong. I write it down before I understand it, because understanding it early is how you lose it."
  },
  {
    n: '०२', label: 'GATHER',
    body: "Then I collect without judging. Photographs, fragments, numbers, other people's work. The archive is allowed to be incoherent for a very long time. Sorting it too soon only preserves the categories I already had."
  },
  {
    n: '०३', label: 'STILLNESS',
    body: "And then I leave it alone. The work of this stage is refusal: not touching the thing until it asks to be touched. Weeks, usually. Whatever survives the silence was worth making."
  },
  {
    n: '०४', label: 'RATIO',
    body: "Structure comes before surface. I look for the proportion the idea already wants: where it divides, where it repeats, where it stops. Get the division right and the styling has almost nothing left to decide."
  },
  {
    n: '०५', label: 'MAKE',
    body: "Only now, materials. I build the smallest version that can be wrong, show it to two people, and then keep removing until nothing else can come out without the thing falling over."
  },
  {
    n: '०६', label: 'RELEASE',
    body: "It goes out unexplained. If it needs a paragraph to stand up, it isn't finished. By the time anyone sees it I've stopped looking at it. I'm already noticing the next one."
  }
]

const SPREAD = 24        // degrees of drum between one stage and the next
const LENS_PITCH = SPREAD * 3  // px the focal scale travels per stage
const INERTIA = 0.13     // fraction of the gap the dial closes per 60fps frame
const DETENTS = true     // let the drum settle onto the nearest stage at rest
const DEV_DIGITS = '०१२३४५६७८९'
// One moon, for the whole page. It starts as a hair of a new moon over the
// opening, grows through the statement and the photograph, and the six stages of
// the dial are the six phases after it (Notice a waxing crescent, Ratio the full
// moon, Release the last quarter), so the drum and the moon are the same turn.
// After the dial it thins to the last sliver by the close and is new again at the
// foot of the page, ready for the next Notice. Make sits on the waning side
// because that is where things are taken away; Release is half dark again.
const PHASE_COUNT = PHASES.length
const stagePhase = (stage) => (stage + 1) / PHASE_COUNT

// Where the moon is at the start of each stretch of page before and after the
// dial, as [section, phase]; layout() turns the sections into scroll offsets.
const BEFORE_DIAL = [['top', 0.02], ['statement', 0.06], ['view', 0.1]]
const AFTER_DIAL = [['mark', 0.85], ['practice', 0.875], ['cta', 0.95], ['end', 1]]

// Phase at scroll offset y along a list of [offset, phase] stops, in order.
function along(stops, y) {
  if (y <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    if (y <= stops[i][0]) {
      const [y0, p0] = stops[i - 1]
      const [y1, p1] = stops[i]
      return p0 + ((p1 - p0) * (y - y0)) / Math.max(1, y1 - y0)
    }
  }
  return stops[stops.length - 1][1]
}

const toDevanagari = (n) => String(n).padStart(2, '0').replace(/\d/g, (d) => DEV_DIGITS[+d])

export default function Philosophy() {
  const trackRef = useRef(null)
  const dialRef = useRef(null)
  const copyRef = useRef(null)
  const readRef = useRef(null)
  const heroRef = useRef(null)
  const bpRef = useRef(null)
  const ringRef = useRef(null)
  const glyphRef = useRef(null)
  const ticksRef = useRef(null)
  const scaleRef = useRef(null)
  const lensIndexRef = useRef(null)
  const moonRef = useRef(null)
  const statementRef = useRef(null)
  const markRef = useRef(null)
  const practiceRef = useRef(null)
  // The phase strip's buttons, so the loop can mark the current one, and the
  // jump the strip calls (set by the loop, which owns the page's layout).
  const phaseItemsRef = useRef([])
  const goRef = useRef(null)

  useEffect(() => {
    const previous = document.title
    document.title = 'Philosophy | greenhueblues'
    return () => {
      document.title = previous
    }
  }, [])

  // The photograph's band loads its pictures only when it is a screen or so
  // away: it sits below the opening, and nobody needs it on the first paint.
  useEffect(() => {
    const el = heroRef.current
    if (!el) return undefined
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        el.classList.add('is-near')
        watch.disconnect()
      },
      { rootMargin: '200px 0px' }
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      const rise = (target, vars = {}) =>
        gsap.from(target, {
          y: 28,
          opacity: 0,
          duration: 0.9,
          ease: 'power3.out',
          scrollTrigger: { trigger: target, start: 'top 82%' },
          ...vars
        })

      rise('.ph-statement-lead')
      rise('.ph-statement-body', { y: 20, duration: 0.75 })
      rise('.ph-practice-head')
      rise('.ph-practice-body p', { y: 20, stagger: 0.1 })
    })

    return () => ctx.revert()
  }, [])

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // Everything the loop mutates lives here rather than in state: none of it
    // should ever cause a React render.
    const torch = { x: 0, y: 0, tx: 0, ty: 0, r: 0, tr: 0, on: false }
    const ptr = { x: 0, y: 0, in: false }
    let parts = []
    let glyphShown = -1
    let idx = 0
    let target = 0
    let vel = 0
    let lastCopy = -1
    // NaN so the first frame always paints, whatever phase the page opens on.
    let lastPhase = NaN
    let lastDrawnPhase = NaN
    let lastActive = -1
    let wasGone = false
    const moonEl = document.querySelector('.ph-moon--page')
    let lastTarget = null
    let rest = 0
    let lastT = 0
    let rafId = 0

    // Frame-rate independent damping: `rate` is the fraction closed per 60fps frame.
    const damp = (rate, dt) => 1 - Math.pow(1 - rate, dt * 60)

    // Where the page sits within the 320vh track, expressed as a stage index.
    // Read every frame rather than on scroll events, so it stays correct no
    // matter how Lenis drives the scroll position.
    const measure = () => {
      const track = trackRef.current
      if (!track) return
      const rect = track.getBoundingClientRect()
      const total = Math.max(1, rect.height - window.innerHeight)
      const p = Math.min(1, Math.max(0, -rect.top / total))
      target = p * (STAGES.length - 1)
    }

    // Where the moon's stretches of page start, as scroll offsets: the centre of
    // each section is when it is the one on screen. Measured again whenever the
    // page changes height (fonts, resize), not per frame.
    const layout = {
      before: [[0, BEFORE_DIAL[0][1]]],
      after: [[0, AFTER_DIAL[0][1]]],
      dialStart: 0,
      dialEnd: 1,
      practice: 0,
    }
    const measureLayout = () => {
      const vh = window.innerHeight
      const sy = window.scrollY
      const centre = (el) => {
        if (!el) return 0
        const r = el.getBoundingClientRect()
        return Math.max(0, r.top + sy + r.height / 2 - vh / 2)
      }
      const track = trackRef.current
      if (!track) return
      const tr = track.getBoundingClientRect()
      layout.dialStart = tr.top + sy
      layout.dialEnd = Math.max(layout.dialStart + 1, tr.top + sy + tr.height - vh)
      const where = {
        top: 0,
        statement: centre(statementRef.current),
        view: centre(heroRef.current),
        mark: centre(markRef.current),
        practice: centre(practiceRef.current),
        cta: centre(document.getElementById('contact')),
        end: Math.max(0, document.documentElement.scrollHeight - vh),
      }
      layout.practice = where.practice
      // Offsets must only ever increase, or the interpolation runs backwards.
      const stops = (list, from) => {
        let prev = from
        return list.map(([name, phase]) => {
          prev = Math.max(prev + 1, where[name])
          return [prev, phase]
        })
      }
      const before = stops(BEFORE_DIAL, -1)
      before.push([Math.max(layout.dialStart, before[before.length - 1][0] + 1), stagePhase(0)])
      layout.before = before
      layout.after = [[layout.dialEnd, stagePhase(STAGES.length - 1)], ...stops(AFTER_DIAL, layout.dialEnd)]
    }

    // Where the page's moon is in its cycle. Over the dial it is the drum's own
    // position, so the moon and the stage names always agree.
    const phaseNow = () => {
      const y = window.scrollY
      // Outside the dial, carry whatever the drum still has to catch up, so a
      // fast scroll out of either end turns the moon on instead of snapping it.
      const lag = stagePhase(idx) - stagePhase(target)
      let p
      if (y < layout.dialStart) p = along(layout.before, y) + lag
      else if (y > layout.dialEnd) p = along(layout.after, y) + lag
      else p = stagePhase(idx)
      // With reduced motion the moon holds on a named phase, like the copy does.
      return reduced ? Math.round(p * PHASE_COUNT) / PHASE_COUNT : p
    }

    const sizeGlyphCanvas = () => {
      const c = glyphRef.current
      if (!c) return null
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = c.clientWidth
      const h = c.clientHeight
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr)
        c.height = Math.round(h * dpr)
        glyphShown = -1
      }
      return { c, dpr, w, h }
    }

    // Sample the numeral's pixels and hand each particle a new home; particles
    // that already exist fly there from where they are, so the glyph dissolves
    // and reforms rather than cutting.
    const buildGlyph = (ch, w, h) => {
      // Below 900px the drum rides at 36% of the stage and the copy sits under
      // it, which leaves the numeral and the stage names both wanting the middle
      // of the screen -- on a phone the particles were landing straight on top of
      // GATHER and STILLNESS. The numeral is the one that can move: the names are
      // the content. Right and a little high clears the label column at every
      // narrow size, and it is free space here because .ph-lens, which owns that
      // edge on desktop, is display:none under the same breakpoint.
      const narrow = w < 900
      const size = narrow
        ? Math.min(h * 0.30, w * 0.40)
        : Math.min(h * 0.72, w * 0.42)
      const gx = narrow ? w * 0.74 : w / 2
      const gy = narrow ? h * 0.30 : h * 0.5
      const off = document.createElement('canvas')
      const S = 132
      off.width = S
      off.height = S
      const o = off.getContext('2d')
      o.fillStyle = '#fff'
      o.textAlign = 'center'
      o.textBaseline = 'middle'
      o.font = '500 ' + Math.round(S * 0.82) + "px 'Noto Sans Devanagari', serif"
      o.fillText(ch, S / 2, S / 2 + S * 0.02)
      const data = o.getImageData(0, 0, S, S).data

      const pts = []
      for (let y = 0; y < S; y += 1) {
        for (let x = 0; x < S; x += 1) {
          if (data[(y * S + x) * 4 + 3] > 130) {
            pts.push([(x / S - 0.5) * size + gx, (y / S - 0.5) * size + gy])
          }
        }
      }

      const n = pts.length
      for (let i = parts.length; i < n; i++) {
        parts.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 0,
          vy: 0,
          tx: 0,
          ty: 0,
          s: 0.5 + Math.random() * 1.2,
          k: 0.012 + Math.random() * 0.045,
          a: 0.11 + Math.random() * 0.28,
          live: true
        })
      }
      parts.forEach((p, i) => {
        p.live = i < n
        if (p.live) {
          p.tx = pts[i][0] + (Math.random() - 0.5) * 3
          p.ty = pts[i][1] + (Math.random() - 0.5) * 3
        }
      })
    }

    const paintGlyph = (dt) => {
      const m = sizeGlyphCanvas()
      if (!m) return
      const { c, dpr, w, h } = m
      const ci = Math.max(0, Math.min(STAGES.length - 1, Math.round(idx)))
      if (ci !== glyphShown) {
        glyphShown = ci
        buildGlyph(STAGES[ci].n, w, h)
      }

      const ctx = c.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      // Additive, so where the grains crowd along a stroke they accumulate into
      // a glow. A per-particle shadowBlur would look the same and cost far more.
      ctx.globalCompositeOperation = 'lighter'
      // Spin of the dial throws the particles sideways — the glyph smears as it turns.
      const kick = Math.min(60, Math.abs(vel) * 900)
      const f = dt * 60
      const pr = ptr.in ? 120 : 0
      const pr2 = pr * pr

      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]
        if (!p.live) continue
        p.vx += (p.tx - p.x) * p.k * f
        p.vy += (p.ty - p.y) * p.k * f
        if (pr) {
          const dx = p.x - ptr.x
          const dy = p.y - ptr.y
          const d2 = dx * dx + dy * dy
          if (d2 < pr2 && d2 > 0.01) {
            const d = Math.sqrt(d2)
            const push = (1 - d / pr) * 2.6 * f
            p.vx += (dx / d) * push
            p.vy += (dy / d) * push
          }
        }
        p.vx *= Math.pow(0.9, f)
        p.vy *= Math.pow(0.9, f)
        p.x += p.vx * f + (Math.random() - 0.5) * 0.35
        p.y += p.vy * f + (Math.random() - 0.5) * 0.35
        const jx = kick ? (Math.random() - 0.5) * kick : 0
        ctx.globalAlpha = p.a * (kick ? 0.55 : 1)
        ctx.fillStyle = i % 9 === 0 ? '#5fa8e0' : '#ecebe6' // --blue, --fg
        ctx.fillRect(p.x + jx, p.y, p.s, p.s)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }

    // The cursor is a torch: it masks in the blueprint reading of the photograph.
    const paintTorch = (dt) => {
      if (!torch.on) return
      const k = damp(0.16, dt)
      torch.x += (torch.tx - torch.x) * k
      torch.y += (torch.ty - torch.y) * k
      torch.r += (torch.tr - torch.r) * damp(0.09, dt)
      const bp = bpRef.current
      const ring = ringRef.current
      if (bp) {
        const m = 'radial-gradient(circle ' + torch.r.toFixed(1) + 'px at ' + torch.x.toFixed(1) + 'px ' + torch.y.toFixed(1) + 'px, #000 0%, rgba(0,0,0,.9) 38%, rgba(0,0,0,.45) 66%, transparent 82%)'
        bp.style.maskImage = m
        bp.style.webkitMaskImage = m
        bp.style.opacity = torch.r > 4 ? '1' : '0'
      }
      if (ring) {
        ring.style.transform = 'translate3d(' + torch.x.toFixed(1) + 'px,' + torch.y.toFixed(1) + 'px,0) scale(' + (torch.r / 150).toFixed(3) + ')'
        ring.style.opacity = torch.r > 4 ? '1' : '0'
      }
    }

    const paint = () => {
      const dial = dialRef.current
      if (!dial) return
      const W = window.innerWidth
      const H = window.innerHeight
      // A drum seen edge-on: the column is straight and vertical, the type
      // rides the cylinder — no arc across the screen.
      const x = Math.max(16, 0.08 * W)
      // Narrow screens put the copy under the drum instead of beside it, so the
      // drum rides higher and tighter to leave that band clear. Keep in step
      // with the 900px breakpoint and .ph-guide-* in Philosophy.css.
      const narrow = W < 900
      const cy = (narrow ? 0.36 : 0.5) * H
      const ry = (narrow ? 0.24 : 0.38) * H
      const fade = SPREAD * 3.4

      dial.querySelectorAll('.ph-dial-item').forEach((el, i) => {
        const a = (i - idx) * SPREAD
        const r = (a * Math.PI) / 180
        const y = cy + ry * Math.sin(r)
        const depth = Math.cos(r)
        const f = Math.max(0, 1 - Math.abs(a) / fade)
        el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translateY(-50%) perspective(900px) rotateX(' + (-a * 0.9).toFixed(2) + 'deg) scale(' + (0.58 + 0.42 * Math.max(0, depth)).toFixed(3) + ')'
        el.style.opacity = depth <= 0.02 ? '0' : (0.04 + 0.96 * Math.pow(f, 1.7)).toFixed(3)
        el.style.color = f > 0.985 ? 'var(--fg)' : 'rgba(var(--fg-rgb), .72)'
      })

      // Turn the lens. Minor ticks repeat every 9px, so only the remainder of
      // the travel has to move; the stops carry the whole distance.
      if (ticksRef.current) {
        const off = (((idx * LENS_PITCH) % 9) + 9) % 9
        ticksRef.current.style.transform = 'translate3d(0,' + (-off).toFixed(2) + 'px,0)'
      }
      if (scaleRef.current) {
        scaleRef.current.querySelectorAll('.ph-lens-mark').forEach((el, i) => {
          const d = i - idx
          el.style.transform = 'translate3d(0,' + (d * LENS_PITCH).toFixed(2) + 'px,0)'
          el.classList.toggle('is-on', Math.abs(d) < 0.06)
        })
      }

      // Past the dial the moon steps aside: the copy below runs under where it
      // sits. The strip keeps showing where the page is in its cycle.
      const gone = window.scrollY > layout.dialEnd + window.innerHeight * 0.2
      if (gone !== wasGone) {
        wasGone = gone
        moonEl?.classList.toggle('is-away', gone)
      }

      // The moon, and which of the eight named phases it is nearest to.
      const phase = Math.round(phaseNow() * 1000) / 1000
      // While it is faded out it is not redrawn; it catches up on its way back.
      if (!gone && phase !== lastDrawnPhase) {
        lastDrawnPhase = phase
        moonRef.current?.setPhase(phase)
      }
      if (phase !== lastPhase) {
        lastPhase = phase
        const active = Math.round(phase * PHASE_COUNT) % PHASE_COUNT
        if (active !== lastActive) {
          lastActive = active
          phaseItemsRef.current.forEach((button, i) => {
            if (!button) return
            if (i === active) button.setAttribute('aria-current', 'true')
            else button.removeAttribute('aria-current')
          })
        }
      }

      const ci = Math.max(0, Math.min(STAGES.length - 1, Math.round(idx)))
      if (ci !== lastCopy) {
        lastCopy = ci
        const copies = copyRef.current ? copyRef.current.querySelectorAll('.ph-copy-item') : []
        copies.forEach((el, i) => {
          const on = i === ci
          if (reduced) {
            el.style.opacity = on ? '1' : '0'
            return
          }
          // The outgoing stage leaves faster than the incoming one arrives, so
          // the two never sit at half strength together.
          gsap.to(el, {
            opacity: on ? 1 : 0,
            duration: on ? 0.45 : 0.22,
            ease: on ? 'power2.out' : 'power1.in',
            overwrite: 'auto'
          })
          if (on) {
            gsap.fromTo(
              el.querySelectorAll('.ph-copy-body'),
              { y: 12, opacity: 0 },
              { y: 0, opacity: 1, duration: 0.55, stagger: 0.07, ease: 'power3.out', overwrite: 'auto' }
            )
          }
        })
        // The index catching a stop: a short flare on the caret, like a lens
        // clicking into a detent.
        if (!reduced && lensIndexRef.current) {
          gsap.fromTo(
            lensIndexRef.current,
            { scaleY: 3, opacity: 1 },
            { scaleY: 1, opacity: 0.85, duration: 0.45, ease: 'power3.out', overwrite: 'auto' }
          )
        }
        if (readRef.current) readRef.current.textContent = toDevanagari(ci + 1)
      }
    }

    const loop = (now) => {
      const t = now || performance.now()
      const dt = Math.min(0.05, Math.max(0.001, (t - (lastT || t)) / 1000))
      lastT = t

      measure()

      const rate = reduced ? 1 : INERTIA
      const prev = idx
      let goal = target
      let ease = damp(rate, dt)

      // Detent: once the wheel is at rest, the drum drifts onto the nearest stage.
      if (!reduced && DETENTS) {
        const v = Math.abs(target - (lastTarget ?? target))
        lastTarget = target
        rest = v < 0.008 ? Math.min(1, rest + dt * 4) : 0
        if (rest > 0 && target > 0.02 && target < STAGES.length - 1.02) {
          goal = target + (Math.round(target) - target) * rest
          ease = damp(Math.max(rate, 0.11), dt)
        }
      }

      idx += (goal - idx) * ease
      if (Math.abs(goal - idx) < 0.0002) idx = goal
      vel = idx - prev
      paintTorch(dt)
      paintGlyph(dt)
      paint()
      rafId = requestAnimationFrame(loop)
    }

    const onGlyphMove = (e) => {
      const gc = glyphRef.current
      if (!gc) return
      const r = gc.getBoundingClientRect()
      ptr.x = e.clientX - r.left
      ptr.y = e.clientY - r.top
      ptr.in = true
    }
    const onGlyphOut = () => {
      ptr.in = false
    }

    const hero = heroRef.current
    const onHeroMove = (e) => {
      const r = hero.getBoundingClientRect()
      torch.tx = e.clientX - r.left
      torch.ty = e.clientY - r.top
      if (!torch.on) {
        torch.x = torch.tx
        torch.y = torch.ty
        torch.on = true
      }
      torch.tr = 190
    }
    const onHeroLeave = () => {
      torch.tr = 0
    }

    if (!reduced) {
      window.addEventListener('mousemove', onGlyphMove, { passive: true })
      window.addEventListener('mouseout', onGlyphOut)
      if (hero) {
        hero.addEventListener('mousemove', onHeroMove)
        hero.addEventListener('mouseleave', onHeroLeave)
      }
    }

    // The numerals are rasterised from a webfont, so redraw once it has landed.
    let cancelled = false
    document.fonts?.ready.then(() => {
      if (!cancelled) glyphShown = -1
    })

    // Phase i's place on the page: the opening for the new moon, the dial stage
    // for the six after it (the drum then settles on that stage), the close for
    // the last sliver.
    goRef.current = (i) => {
      measureLayout()
      const stage = Math.min(STAGES.length - 1, Math.max(0, i - 1))
      const y =
        i === 0
          ? 0
          : i === PHASE_COUNT - 1
            ? layout.practice
            : layout.dialStart + (stage / (STAGES.length - 1)) * (layout.dialEnd - layout.dialStart)
      if (reduced) window.scrollTo(0, Math.round(y))
      else scrollToOffset(Math.round(y))
    }

    measureLayout()
    let layoutFrame = 0
    const remeasure = () => {
      cancelAnimationFrame(layoutFrame)
      layoutFrame = requestAnimationFrame(measureLayout)
    }
    window.addEventListener('resize', remeasure)
    const heightWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(remeasure) : null
    heightWatch?.observe(document.body)
    document.fonts?.ready.then(remeasure)

    rafId = requestAnimationFrame(loop)

    return () => {
      cancelled = true
      goRef.current = null
      cancelAnimationFrame(layoutFrame)
      window.removeEventListener('resize', remeasure)
      heightWatch?.disconnect()
      cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', onGlyphMove)
      window.removeEventListener('mouseout', onGlyphOut)
      if (hero) {
        hero.removeEventListener('mousemove', onHeroMove)
        hero.removeEventListener('mouseleave', onHeroLeave)
      }
      parts = []
    }
  }, [])

  return (
    <div className="ph">
      <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', width: 0, height: 0 }}>
        <filter id="phBpEdges" colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -1 0 -1 4 -1 0 -1 0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="3.2" />
            <feFuncG type="linear" slope="3.2" />
            <feFuncB type="linear" slope="3.2" />
          </feComponentTransfer>
          <feColorMatrix type="matrix" values="0 0 0 0 0.658 0 0 0 0 0.78 0 0 0 0 1 0.34 0.5 0.16 0 0" />
        </filter>
      </svg>

      <div className="ph-sky" aria-hidden="true">
        <span className="ph-stars ph-stars--a" style={{ boxShadow: STARS_A }} />
        <span className="ph-stars ph-stars--b" style={{ boxShadow: STARS_B }} />
      </div>

      {/* One moon for the whole page, fixed in place; the loop below turns it. */}
      <Moon ref={moonRef} className="ph-moon--page" phase={0.02} />

      <SiteNav />

      <main id="main">

      <section className="ph-open" id="top">
        <div className="ph-open-copy">
          <h1 className="ph-open-title">
            How an idea gets from a ridgeline at five in the morning to something you can hold in your hands.
          </h1>
          <PhaseStrip itemsRef={phaseItemsRef} onGo={(i) => goRef.current?.(i)} />
        </div>
      </section>

      <section className="ph-statement" id="statement" ref={statementRef}>
        <div className="inner">
          {/* Hard break on the sentence boundary: in Zodiak both sentences
              set the same width, so balance alone can float the second "I"
              up onto line one. "I don't have ideas." fits one line at every
              width, down to the 36px floor on a 390px phone. */}
          <p className="ph-statement-lead">I don&apos;t have ideas.<br /> I notice them, then get out of the way.</p>
          <p className="ph-statement-body">
            What follows is the whole method, such as it is. It is not a process diagram and it does not run
            in a straight line. It turns, and the same six stages keep coming back around.
          </p>
        </div>
      </section>

      {/* The photograph, as a band between the statement and the dial. Its
          blueprint layer is revealed under the cursor, as it was in the hero. */}
      <section className="ph-view" id="view" ref={heroRef}>
        <img
          className="ph-view-photo"
          src={heroImg}
          alt="A person seen from behind, in silhouette, looking out over a city lit up at night."
          width="2560"
          height="1920"
          loading="lazy"
          decoding="async"
        />
        <div className="ph-view-bloom" aria-hidden="true" />

        <div className="ph-blueprint" ref={bpRef} aria-hidden="true">
          <div className="ph-bp-grid" />
          <div className="ph-bp-edges" />
          <svg className="ph-bp-lines" viewBox="0 0 1600 900" preserveAspectRatio="none">
            <g fill="none" style={{ stroke: 'var(--blue)' }} strokeWidth="1" vectorEffect="non-scaling-stroke">
              <path className="flow-a" d="M-40 300 C 380 120, 900 250, 1660 90" strokeOpacity=".5" strokeDasharray="10 8" />
              <path className="flow-b" d="M-40 120 C 460 260, 1000 60, 1660 220" strokeOpacity=".38" strokeDasharray="6 10" />
              <path className="flow-c" d="M-40 430 C 520 330, 1040 420, 1660 330" strokeOpacity=".26" strokeDasharray="3 12" />
              <path d="M200 470 L 640 96 L 1180 470" strokeOpacity=".2" />
              <circle cx="640" cy="96" r="5" strokeOpacity=".8" />
              <circle cx="640" cy="96" r="58" strokeOpacity=".3" />
              <circle cx="640" cy="96" r="126" strokeOpacity=".17" />
              <circle cx="640" cy="96" r="210" strokeOpacity=".1" />
              <circle cx="1290" cy="250" r="4" strokeOpacity=".7" />
              <circle cx="1290" cy="250" r="46" strokeOpacity=".22" />
              <circle cx="1290" cy="250" r="104" strokeOpacity=".12" />
              <path d="M1290 250 L 1290 470" strokeOpacity=".18" strokeDasharray="2 6" />
              <path d="M640 96 L 640 470" strokeOpacity=".18" strokeDasharray="2 6" />
            </g>
          </svg>
          <div className="ph-bp-v" />
          <div className="ph-bp-h" />
          <div className="ph-bp-box" />
          <div className="ph-bp-box-inner" />
        </div>

        <div className="ph-ring" ref={ringRef} aria-hidden="true" />
        <div className="ph-view-scrim" aria-hidden="true" />
      </section>

      <section className="ph-dial-track" id="dial" ref={trackRef}>
        <div className="ph-dial-stage">
          <div className="ph-dial-glow" aria-hidden="true" />
          <canvas className="ph-glyph" ref={glyphRef} aria-hidden="true" />

          <div className="ph-guide-l" aria-hidden="true" />
          <div className="ph-guide-r" aria-hidden="true" />

          <div className="ph-lens" aria-hidden="true">
            <div className="ph-lens-ticks" ref={ticksRef} />
            <div className="ph-lens-scale" ref={scaleRef}>
              {STAGES.map((stage) => (
                <div className="ph-lens-mark" key={stage.label}>
                  <span className="ph-lens-num">{stage.n}</span>
                  <span className="ph-lens-tick" />
                </div>
              ))}
            </div>
            <div className="ph-lens-index" ref={lensIndexRef} />
          </div>

          <div className="ph-dial" ref={dialRef} aria-hidden="true">
            {STAGES.map((stage) => (
              <div className="ph-dial-item" key={stage.label}>
                <span className="ph-dial-num">
                  <span className="ph-num-dim">{stage.n.slice(0, 1)}</span>
                  <span className="ph-num-hot">{stage.n.slice(1)}</span>
                </span>
                <span className="ph-dial-label">{stage.label}</span>
              </div>
            ))}
          </div>

          <div className="ph-dial-ui">
            <div className="ph-readout">
              <span className="dev now" ref={readRef}>०१</span>
              <span aria-hidden="true">/</span>
              <span className="dev">०६</span>
            </div>

            <div className="ph-copy" ref={copyRef}>
              {STAGES.map((stage) => (
                <div className="ph-copy-item" key={stage.label}>
                  <p className="ph-copy-body">{stage.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* The dial is aria-hidden — decorative — so the stages are also spelled
          out here in document order for screen readers and for no-JS. */}
      <ul className="visually-hidden">
        {STAGES.map((stage) => (
          <li key={stage.label}>
            <strong>{stage.label}.</strong> {stage.body}
          </li>
        ))}
      </ul>

      <section className="ph-mark" ref={markRef}>
        <div className="ph-mark-photo" aria-hidden="true" style={{ backgroundImage: `url(${markBandImg})` }} />
        <div className="ph-mark-scrim" aria-hidden="true" />
        <div className="ph-mark-band">
          <span className="ph-mark-text">with resilience. with</span>
          <div className="ph-mark-logo">
            <img src={markLogo} alt="greenhueblues" />
          </div>
        </div>
      </section>

      <section className="ph-practice" ref={practiceRef}>
        <div className="ph-practice-photo" aria-hidden="true" style={{ backgroundImage: `url(${practiceImg})` }} />
        <div className="ph-practice-scrim" aria-hidden="true" />
        <div className="ph-practice-blur" aria-hidden="true" />
        <div className="inner">
          <div className="ph-practice-cols">
            <p className="ph-practice-head">The dial does not stop.</p>
            <div className="ph-practice-body">
              <p>
                Release feeds noticing, and the next thing is already sitting in the archive waiting for its
                proportion. Most of what I collect never becomes anything, and that is the point: the archive
                is not a pipeline.
              </p>
              <p className="ph-practice-pull">It is a place to be wrong cheaply for a long time.</p>
            </div>
          </div>
        </div>
      </section>

      <ContactCta />

      </main>
      <SiteFooter />
    </div>
  )
}
