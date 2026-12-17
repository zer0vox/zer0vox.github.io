import { Suspense, lazy, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { getLenis, setLenis } from '../shared/scroll/lenis.js'
import LiquidLoader from '../shared/ui/LiquidLoader.jsx'
import Home from '../features/home/Home.jsx'
import ContactDrawer from '../shared/contact/ContactDrawer.jsx'
import { trackPageview } from '../shared/analytics/posthog.js'

// Home stays a static import: it is the landing route and the one whose LCP
// matters, and making it lazy would put a second round trip in front of first
// paint for the most common entry to the site.
//
// The other two are split off. They are not small — between them they pull
// their own stylesheets, the About parallax hero and the whole Experience
// timeline — and none of it belongs in the bytes a first-time visitor to the
// home page has to download before anything appears.
const loadPhilosophy = () => import('../features/philosophy/Philosophy.jsx')
const loadAbout = () => import('../features/about/About.jsx')
const Philosophy = lazy(loadPhilosophy)
const About = lazy(loadAbout)

// ...but a split route that is only fetched on click trades first-load bytes
// for a blank pause at the moment of navigation. So a route's chunk is warmed
// the moment someone reaches for a link to it: a pointer over it, keyboard
// focus on it, or a finger landing on it, which all come a beat before the
// click. Warming both on idle instead made every home visit download two
// pages it mostly never shows, on a phone's slow first load included.
const ROUTE_CHUNKS = {
  '/philosophy': loadPhilosophy,
  '/about': loadAbout,
}

function usePrefetchRoutes() {
  useEffect(() => {
    if (navigator.connection?.saveData) return
    const warm = (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!link) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return
      ROUTE_CHUNKS[url.pathname.replace(/\/$/, '')]?.().catch(() => {})
    }
    const opts = { passive: true, capture: true }
    document.addEventListener('pointerover', warm, opts)
    document.addEventListener('touchstart', warm, opts)
    document.addEventListener('focusin', warm, opts)
    return () => {
      document.removeEventListener('pointerover', warm, opts)
      document.removeEventListener('touchstart', warm, opts)
      document.removeEventListener('focusin', warm, opts)
    }
  }, [])
}

// What the loader says it is waiting for. A split route is fetched by name, so
// the name is known before a byte of it has arrived — and "Loading About" is
// the difference between a loading screen and a shape on a black page.
const ROUTE_NAMES = {
  '/philosophy': 'Loading Philosophy',
  '/about': 'Loading About'
}

// Mount inside Suspense so even a cold deep link waits for its target.
function ScrollToRoute() {
  const { pathname, hash, key } = useLocation()
  useEffect(() => {
    const cancel = new AbortController()
    let observer
    const frame = requestAnimationFrame(() => {
      const anchor = document.getElementById(hash.slice(1))
      const selector = anchor?.dataset.scrollTarget
      const target = selector ? anchor.querySelector(selector) : anchor
      const atTop = !target || hash === '#top'
      const destination = () => {
        if (atTop) return 0
        const offset = (Number(target.dataset.scrollOffset) || 0) * window.innerHeight
        return target.getBoundingClientRect().top + window.scrollY + offset
      }
      const land = (top, immediate) => {
        const lenis = getLenis()
        if (lenis) {
          lenis.resize()
          lenis.scrollTo(top, { immediate, duration: 0.82 })
        } else window.scrollTo({ top, behavior: 'instant' })
      }
      let top = destination()
      if (!atTop) {
        target.setAttribute('tabindex', '-1')
        target.focus({ preventScroll: true })
      }
      land(top, atTop)

      // A late carousel can become a taller text list on devices without
      // WebGL. Keep the linked section anchored until the next user input.
      if (atTop) return
      observer = new ResizeObserver(() => {
        const next = destination()
        if (Math.abs(next - top) < 1) return
        top = next
        land(top, true)
      })
      observer.observe(document.getElementById('main'))
      const release = () => {
        observer.disconnect()
        cancel.abort()
      }
      for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
        window.addEventListener(type, release, { passive: true, capture: true, signal: cancel.signal })
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      cancel.abort()
    }
  }, [pathname, hash, key])
  return null
}

export default function App() {
  const { pathname } = useLocation()

  usePrefetchRoutes()

  useEffect(() => {
    trackPageview(pathname)
  }, [pathname])

  useEffect(() => {
    // A reader who has asked their OS for reduced motion should not be given
    // scroll they did not ask for: Lenis animates the scroll position itself,
    // which is exactly the kind of movement WCAG 2.3.3 is about. Native
    // scrolling is left in place for them, and the navigation effect below
    // falls back to an instant jump because there is no Lenis to hand it to.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined

    const lenis = new Lenis({
      lerp: 0.14,
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.2
    })
    setLenis(lenis)

    // One clock for scroll and animation. Lenis steps on GSAP's ticker, at the
    // front of it (prioritized), so every scrubbed tween and the home page's
    // scene loop read the scroll position of the frame they draw, not the one
    // before. ScrollTrigger hears about each Lenis step directly instead of
    // waiting for the native scroll event. Lag smoothing off: after a long
    // frame GSAP would otherwise pretend less time had passed, and the scroll
    // and the tweens tied to it would drift apart.
    gsap.registerPlugin(ScrollTrigger)
    lenis.on('scroll', ScrollTrigger.update)
    const raf = (time) => lenis.raf(time * 1000)
    gsap.ticker.add(raf, false, true)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(raf)
      gsap.ticker.lagSmoothing(500, 33)
      lenis.destroy()
      setLenis(null)
    }
  }, [])

  return (
    // A `null` fallback meant a split route that had not been warmed yet — a
    // cold visit straight to /about, or a click before the link-intent prefetch
    // has warmed the chunk — left the viewport empty for as long as the chunk
    // took. The loader carries its own entry delay, so on the common path
    // (chunk already in the module cache) it still resolves without ever
    // painting.
    <>
      <Suspense fallback={<LiquidLoader label={ROUTE_NAMES[pathname] ?? 'Loading'} />}>
        <ScrollToRoute />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/philosophy" element={<Philosophy />} />
          <Route path="/about" element={<About />} />
        </Routes>
      </Suspense>
      {/* One contact drawer for every page, opened with openContact(). */}
      <ContactDrawer />
    </>
  )
}
