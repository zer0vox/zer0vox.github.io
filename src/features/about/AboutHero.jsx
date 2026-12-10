import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { useHeroTuner } from './useHeroTuner'
import LiquidLoader from '../../shared/ui/LiquidLoader.jsx'
import mountainPhoto from '../../assets/about/mountain-photo.webp'
import alpenglow from '../../assets/about/hero-alpenglow.webp'
import skyline from '../../assets/about/hero-skyline.json'
import { FRAME, HORIZON_Y, NIGHT_SKY, skyMask } from './heroSky.js'
import { useRealStars } from './useRealStars.js'

// The About hero: one real photograph of the Annapurna range at golden hour,
// pinned while the scroll brings night down on it.
//
// Everything in the frame is either the photo or derived from it, and every
// layer that is cut from the 4:3 frame shares --hero-bg-pos and --hero-bg-size
// (About.css), so they stay aligned to the pixel on any viewport:
//
//   photo     the photograph itself
//   tint      darkens the land as the light goes
//   glow      the lit summits, screen-blended: alpenglow holds on the peaks
//             after the valley has gone dark, then the light leaves them too
//   night     the night sky, masked to the sky above the ridgeline, so the
//             real peaks stand against it. Its leading edge is the earth's
//             shadow rising from the horizon: `sweep` carries a soft-edged
//             mask upward while `sky` counter-moves by the same amount, so the
//             sky stays put and only the edge travels. Both are transforms,
//             so the scrub never repaints.
//
// The whole frame drifts up as one piece; nothing inside it slides against
// anything else.
const CUE_POINTS = '599,584 599,623 590,613 590,616 600,626 610,616 610,613 601,623 601,584'

// The sky above the true ridgeline (traced from the photograph, see
// scripts/build-hero-layers.mjs): the night is only ever drawn there, so the
// real peaks stand in front of it.
const SKY_MASK = skyMask(skyline.points)

// The camera that took the photo, as far as the frame can tell: a phone's
// ~51 degree vertical field, eye level at HORIZON_Y, facing just east of
// north up the range. The stars are placed through the same lens.
const CAMERA = { width: FRAME.width, height: FRAME.height, focal: 1258, horizonY: HORIZON_Y, azimuth: 10, roll: 0 }

// The frame is shown 1.3 to 2x its own size, and a star smaller than a
// screen pixel just vanishes: the faintest are drawn at about one pixel.
// The observer stands on the south side of the Annapurna range, where a
// north-facing view like this one is taken from (approximate: half a degree
// either way moves the sky by a few frame pixels).
const STARS = {
  observer: { latitude: 28.4, longitude: 83.9, height: 3000 },
  camera: CAMERA,
  sizes: { min: 0.8, max: 2.4 },
}

// The authored values. Every one of these is dial-able in dev via Tweakpane
// (run the dev server and hit /about?tune), see useHeroTuner.js. Tune by eye,
// then paste the result back in here.
const TUNING = {
  frameY: -56,          // how far the whole photograph drifts up
  sweepFrom: 60,        // night's edge at rest, % of the layer: below the frame
  sweepTo: -16,         // ...and at full night: clear above it
  nightTint: 1,         // how dark the land gets
  glowTo: 1,            // alpenglow at its strongest
  glowPeakAt: 0.45,     // when the last light is strongest
  starsFrom: 0.4,       // stars come out
  lerp: 0.12,           // how hard the scrub lags the scroll
  appearAt: 0.1,        // standfirst reveals
  appearFadeFrom: 0.78, // standfirst + cue retire
}

// The rasters the frame needs before it can be shown at all. They arrive
// independently and the composite is wrong until the last one lands, so the
// loader holds the frame rather than letting it assemble itself on screen.
const HERO_LAYERS = [mountainPhoto, alpenglow]

// Past this a loading state has become a wall. A visitor on a bad connection
// should get the hero half-composited rather than a blob that never lifts.
const HERO_TIMEOUT_MS = 8000

// The layers are CSS backgrounds, so there is no load event on any element to
// wait for. Pulling the same URLs through an Image() gives one: the browser
// serves both requests from a single fetch.
function useHeroLayersReady() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let settled = false
    let pending = HERO_LAYERS.length

    const done = () => {
      if (settled) return
      settled = true
      setReady(true)
    }

    // A layer that 404s or is blocked must not hold the page: a failure counts
    // as arrived, and the hero simply renders without it.
    const arrived = () => {
      pending -= 1
      if (pending === 0) done()
    }

    const images = HERO_LAYERS.map((src) => {
      const img = new Image()
      img.onload = arrived
      img.onerror = arrived
      img.src = src
      return img
    })

    const timeout = setTimeout(done, HERO_TIMEOUT_MS)

    return () => {
      clearTimeout(timeout)
      settled = true
      images.forEach((img) => {
        img.onload = null
        img.onerror = null
      })
    }
  }, [])

  return ready
}

export default function AboutHero() {
  const navigate = useNavigate()
  const layersReady = useHeroLayersReady()
  const frameRef = useRef(null)
  const tintRef = useRef(null)
  const glowRef = useRef(null)
  const sweepRef = useRef(null)
  const skyRef = useRef(null)
  const starsRef = useRef(null)
  const appearRef = useRef(null)
  const arrowRef = useRef(null)
  const btnRef = useRef(null)
  const distRef = useRef(null)

  // In production this stays === TUNING for the life of the page, so the
  // effect below runs exactly once; only the dev panel ever replaces it.
  const [t, setTuning] = useState(TUNING)
  useHeroTuner(TUNING, setTuning)
  useRealStars(starsRef, STARS, layersReady)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const appearEl = appearRef.current
    const btn = btnRef.current
    const arrow = arrowRef.current

    const onEnter = () => gsap.to(arrow, { y: 10, duration: 0.8, ease: 'back.inOut(3)', overwrite: 'auto' })
    const onLeave = () => gsap.to(arrow, { y: 0, duration: 0.5, ease: 'power3.out', overwrite: 'auto' })
    const onClick = () => navigate('/about#meet')
    btn?.addEventListener('mouseenter', onEnter)
    btn?.addEventListener('mouseleave', onLeave)
    btn?.addEventListener('click', onClick)

    const removeListeners = () => {
      btn?.removeEventListener('mouseenter', onEnter)
      btn?.removeEventListener('mouseleave', onLeave)
      btn?.removeEventListener('click', onClick)
    }

    if (reduced) {
      if (appearEl) {
        appearEl.style.opacity = '1'
        appearEl.style.transform = 'none'
        appearEl.style.filter = 'none'
      }
      return removeListeners
    }

    const glowPeak = Math.min(0.95, Math.max(0.05, t.glowPeakAt))
    const tl = gsap.timeline({ paused: true, defaults: { duration: 1, ease: 'none' } })
      .fromTo(frameRef.current, { y: 0 }, { y: t.frameY }, 0)
      .fromTo(tintRef.current, { opacity: 0 }, { opacity: t.nightTint }, 0)
      .fromTo(glowRef.current, { opacity: 0.35 }, { opacity: t.glowTo, duration: glowPeak }, 0)
      .to(glowRef.current, { opacity: 0, duration: 1 - glowPeak }, glowPeak)
      // y: 0 so GSAP drops the px offset it parses from the resting CSS transform.
      .fromTo(sweepRef.current, { y: 0, yPercent: t.sweepFrom }, { y: 0, yPercent: t.sweepTo }, 0)
      .fromTo(skyRef.current, { y: 0, yPercent: -t.sweepFrom }, { y: 0, yPercent: -t.sweepTo }, 0)
      .fromTo(starsRef.current, { opacity: 0 }, { opacity: 1, duration: Math.max(0.05, 0.9 - t.starsFrom) }, t.starsFrom)
      // The scroll cue is hero furniture too: retire it with the section
      // rather than leaving it floating over the bio that scrolls up next.
      .fromTo(arrowRef.current, { opacity: 1 }, { opacity: 0, duration: 1 - t.appearFadeFrom }, t.appearFadeFrom)

    let eased = 0
    let appearArmed = false
    let appearDone = false
    let raf = 0

    const showAppear = () => {
      if (!appearEl) return
      appearEl.style.transition =
        'opacity 1.1s cubic-bezier(.2,.7,.2,1), transform 1.1s cubic-bezier(.2,.7,.2,1), filter 1.1s cubic-bezier(.2,.7,.2,1)'
      appearEl.style.opacity = '1'
      appearEl.style.transform = 'translateY(0)'
      appearEl.style.filter = 'blur(0px)'
      appearDone = true
    }

    const scrollProgress = () => {
      const y = window.pageYOffset || document.documentElement.scrollTop || 0
      const distHeight = distRef.current ? distRef.current.offsetHeight : window.innerHeight * 2
      const span = distHeight - window.innerHeight
      const raw = span > 0 ? Math.min(1, Math.max(0, y / span)) : 0
      return raw * raw * (3 - 2 * raw)
    }

    const tick = () => {
      const p = scrollProgress()
      eased += (p - eased) * t.lerp
      if (Math.abs(p - eased) < 0.0005) eased = p
      tl.progress(eased)

      if (!appearDone) {
        if (!appearArmed) {
          appearArmed = true
          if (appearEl && eased <= t.appearAt) {
            appearEl.style.transition = 'none'
            appearEl.style.opacity = '0'
            appearEl.style.transform = 'translateY(9px)'
            appearEl.style.filter = 'blur(6px)'
            void appearEl.offsetWidth
          }
        }
        if (eased > t.appearAt) showAppear()
      } else if (appearEl) {
        // Once revealed, the line tracks scroll on the way out: it fades over
        // the tail of the pinned range, and comes back if you scroll up.
        const out = eased > t.appearFadeFrom
          ? Math.min(1, (eased - t.appearFadeFrom) / (1 - t.appearFadeFrom))
          : 0
        // The cue's hit area is invisible but still clickable, so it has to
        // stand down with the arrow or it hijacks clicks meant for the bio.
        if (btn) btn.style.pointerEvents = out > 0 ? 'none' : ''
        if (out > 0) {
          appearEl.style.transition = 'none'
          appearEl.style.opacity = String(1 - out)
        } else if (appearEl.style.opacity !== '1') {
          appearEl.style.transition = 'opacity .4s cubic-bezier(.2,.7,.2,1)'
          appearEl.style.opacity = '1'
        }
      }

      raf = requestAnimationFrame(tick)
    }

    eased = scrollProgress()
    tl.progress(eased)
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      tl.kill()
      removeListeners()
    }
  }, [navigate, t])

  return (
    // The flag the stylesheet fades the frame in on. Holding the hero back
    // until its layers exist is not the same job as the loader on top of it:
    // the loader says a wait is happening, this stops the wait being spent
    // looking at half a composite.
    <div className="hero-wrap" data-hero-ready={layersReady ? '' : undefined}>
      <LiquidLoader show={!layersReady} label="Loading About" />
      <div className="hero-dist" ref={distRef} />
      <div className="hero-stage">
        <div className="hero-frame" ref={frameRef} aria-hidden="true">
          <div className="hero-layer hero-photo" style={{ backgroundImage: `url(${mountainPhoto})` }} />
          <div className="hero-layer hero-scrim" />
          <div className="hero-layer hero-nighttint" ref={tintRef} />
          <div className="hero-layer hero-glow" ref={glowRef} style={{ backgroundImage: `url(${alpenglow})` }} />
          <div
            className="hero-layer hero-night"
            style={{ maskImage: SKY_MASK, WebkitMaskImage: SKY_MASK }}
          >
            <div className="hero-layer hero-sweep" ref={sweepRef}>
              <div className="hero-layer hero-sky" ref={skyRef} style={{ backgroundImage: NIGHT_SKY }}>
                <div className="hero-layer hero-stars" ref={starsRef} />
              </div>
            </div>
          </div>
        </div>

        <svg className="hero-overlay" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <polyline ref={arrowRef} className="hero-cue" points={CUE_POINTS} />
          <rect ref={btnRef} className="hero-arrowbtn" width="120" height="90" x="540" y="562" opacity="0" />
        </svg>

        <div className="hero-appear" ref={appearRef}>
          I believe in consciousness.<span>So Should You.</span>
        </div>
      </div>
      <div className="hero-spacer" />
    </div>
  )
}
