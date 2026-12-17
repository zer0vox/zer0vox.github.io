import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { useHeroTuner } from './useHeroTuner'
import LiquidLoader from '../../shared/ui/LiquidLoader.jsx'
import SpacecraftLayer from './hero/SpacecraftLayer.jsx'
import { SHORT_QUERY, TALL_QUERY } from './hero/shipLayout.js'
import wide1280 from '../../assets/about/hero-orbit-wide-1280.webp'
import wide1920 from '../../assets/about/hero-orbit-wide-1920.webp'
import wide2560 from '../../assets/about/hero-orbit-wide-2560.webp'
import tall600 from '../../assets/about/hero-orbit-tall-600.webp'
import tall720 from '../../assets/about/hero-orbit-tall-720.webp'

// The About hero: the southern Milky Way from the International Space Station
// (NASA iss073e0830977), the real Earth below it as a giant dome, turning
// slowly (NOAA-20 VIIRS imagery of the same day), and the spacecraft leaving
// over it. Pinned while the scroll sends the ship away: it flies in a straight
// line along its own nose toward a point high in the sky, and perspective
// shrinks and slows it until it is a small blue glint among the stars. The
// sky does not move, and the globe only turns, on its own clock, not the
// scroll's. See hero/ for the globe and the ship, and
// scripts/build-hero-orbit.mjs for how the photo is cut and graded and the
// globe baked into it.
//
// The picture is one <picture>, with the globe already in it at the angle the
// live one starts from: a wide cut, and a tall one for portrait screens (the
// same media queries the ship and the globe are placed by, hero/shipLayout.js).

// What the picture asks for: its rendered width is the larger of the
// viewport's width and its height times the cut's aspect (object-fit: cover).
const TALL_SRCSET = `${tall600} 600w, ${tall720} 720w`
const TALL_SIZES = '(max-aspect-ratio: 1/2) 50vh, 100vw'
// A phone on its side never needs the 2560: it is under 500px tall.
const SHORT_SRCSET = `${wide1280} 1280w, ${wide1920} 1920w`
const WIDE_SRCSET = `${wide1280} 1280w, ${wide1920} 1920w, ${wide2560} 2560w`
const WIDE_SIZES = '(max-aspect-ratio: 43/25) 172vh, 100vw'

// The authored values. Every one of these is dial-able in dev via Tweakpane
// (run the dev server and hit /about?tune), see useHeroTuner.js. Tune by eye,
// then paste the result back in here.
const TUNING = {
  lerp: 0.18,           // how hard the scrub lags the scroll
  appearAt: 0.1,        // standfirst reveals
  appearFadeFrom: 0.78, // standfirst + cue retire
}

// Past this a loading state has become a wall. A visitor on a bad connection
// should get the hero as it is rather than a blob that never lifts.
const HERO_TIMEOUT_MS = 8000

// The picture is the hero; the loader covers the wait for it, and the live
// layer waits for it too. A photo that fails to load must not hold the
// page: a failure counts as arrived.
function useHeroPhotoReady(imgRef) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const img = imgRef.current
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      setReady(true)
    }
    if (!img || (img.complete && img.naturalWidth)) {
      done()
      return undefined
    }
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
    const timeout = setTimeout(done, HERO_TIMEOUT_MS)
    return () => {
      settled = true
      clearTimeout(timeout)
      img.removeEventListener('load', done)
      img.removeEventListener('error', done)
    }
  }, [imgRef])

  return ready
}

export default function AboutHero() {
  const wrapRef = useRef(null)
  const photoRef = useRef(null)
  const shipRef = useRef(null)
  const appearRef = useRef(null)
  const arrowRef = useRef(null)
  const btnRef = useRef(null)
  const distRef = useRef(null)
  const photoReady = useHeroPhotoReady(photoRef)

  // In production this stays === TUNING for the life of the page, so the
  // effect below runs exactly once; only the dev panel ever replaces it.
  const [t, setTuning] = useState(TUNING)
  useHeroTuner(TUNING, setTuning)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const appearEl = appearRef.current
    const btn = btnRef.current

    // Reduced motion: the hero is not pinned, the line is simply there, and
    // the ship stays at rest.
    if (reduced) {
      if (appearEl) {
        appearEl.style.opacity = '1'
        appearEl.style.transform = 'none'
      }
      return undefined
    }

    const tl = gsap.timeline({ paused: true, defaults: { duration: 1, ease: 'none' } })
      // The scroll cue is hero furniture too: retire it with the section
      // rather than leaving it floating over the bio that scrolls up next.
      .fromTo(arrowRef.current, { opacity: 1 }, { opacity: 0, duration: 1 - t.appearFadeFrom }, t.appearFadeFrom)

    let eased = 0
    let appearDone = false
    let raf = 0

    const showAppear = () => {
      if (!appearEl) return
      appearEl.style.transition =
        'opacity .38s var(--ease), transform .38s var(--ease)'
      appearEl.style.opacity = '1'
      appearEl.style.transform = 'translateY(0)'
      appearDone = true
    }

    let span
    const measure = () => {
      span = (distRef.current?.offsetHeight ?? window.innerHeight * 2) - window.innerHeight
    }
    measure()
    window.addEventListener('resize', measure)
    const scrollProgress = () => {
      const y = window.pageYOffset || document.documentElement.scrollTop || 0
      const raw = span > 0 ? Math.min(1, Math.max(0, y / span)) : 0
      return raw * raw * (3 - 2 * raw)
    }

    let last = 0
    const tick = (time) => {
      const dt = last ? Math.min(64, time - last) : 1000 / 60
      last = time
      const p = scrollProgress()
      eased += (p - eased) * (1 - (1 - t.lerp) ** (dt * .06))
      if (Math.abs(p - eased) < 0.0005) eased = p
      tl.progress(eased)
      // The ship is on the same clock as everything else in the hero.
      shipRef.current?.setProgress(eased)

      if (!appearDone) {
        if (eased > t.appearAt) showAppear()
      } else if (appearEl) {
        // Once revealed, the line tracks scroll on the way out: it fades over
        // the tail of the pinned range, and comes back if you scroll up.
        const out = eased > t.appearFadeFrom
          ? Math.min(1, (eased - t.appearFadeFrom) / (1 - t.appearFadeFrom))
          : 0
        // The cue's hit area is invisible but still clickable, so it has to
        // stand down with the arrow or it hijacks clicks meant for the bio.
        if (btn && btn.inert !== (out > 0)) btn.inert = out > 0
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

    if (appearEl) {
      appearEl.style.transition = 'none'
      appearEl.style.opacity = '0'
      appearEl.style.transform = 'translateY(9px)'
    }
    eased = scrollProgress()
    tl.progress(eased)
    if (btn) btn.inert = eased > t.appearFadeFrom
    shipRef.current?.setProgress(eased)
    // Let the globe retain its own clock until the bio covers the sky.
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf)
      if (entry.isIntersecting) {
        last = 0
        eased = scrollProgress()
        raf = requestAnimationFrame(tick)
      }
    }, { rootMargin: '70% 0px 0px' })
    watch.observe(wrapRef.current)

    return () => {
      watch.disconnect()
      window.removeEventListener('resize', measure)
      cancelAnimationFrame(raf)
      tl.kill()
      if (btn) btn.inert = false
    }
  }, [t])

  return (
    <div className="hero-wrap" ref={wrapRef}>
      <LiquidLoader show={!photoReady} label="Loading About" />
      <div className="hero-dist" ref={distRef} />
      <div className="hero-stage">
        <picture className="hero-photo" aria-hidden="true">
          <source media={TALL_QUERY} srcSet={TALL_SRCSET} sizes={TALL_SIZES} />
          <source media={SHORT_QUERY} srcSet={SHORT_SRCSET} sizes="100vw" />
          <img ref={photoRef} src={wide1920} srcSet={WIDE_SRCSET} sizes={WIDE_SIZES} alt="" fetchPriority="high" />
        </picture>
        <div className="hero-scrim" aria-hidden="true" />
        <SpacecraftLayer ref={shipRef} ready={photoReady} boundsRef={wrapRef} />

        <Link className="hero-arrowbtn" to="/about#meet" ref={btnRef} aria-label="Scroll to Sumip Chaudhary">
          <svg ref={arrowRef} className="hero-cue" viewBox="0 0 24 36" aria-hidden="true">
            <path d="M12 2v31m-9-9 9 9 9-9" />
          </svg>
        </Link>

        <h1 className="hero-appear" ref={appearRef}>
          I believe in consciousness.<span>So Should You.</span>
        </h1>
      </div>
      <div className="hero-spacer" />
    </div>
  )
}
