import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useRevealOnMount } from '../../shared/ui/reveal.js'
import { getLenis } from '../../shared/scroll/lenis.js'
import { SocialTextLinks } from '../../shared/ui/social.jsx'
import { HomeLink } from './HomeLink.jsx'
import RevealMenu from './RevealMenu.jsx'
import { Link } from 'react-router-dom'

// Every route opens on a full-bleed hero, and each names it differently: the
// home header, the philosophy opening photograph, the about parallax stage.
const HERO_SELECTOR = '.hero, .ph-open, .hero-wrap'

// The nav sits transparent over the hero and turns to glass once the hero has
// scrolled out from under it. Measured off the live hero rather than a magic
// scroll offset so it stays right across the three heroes' different heights,
// and off `bottom <= nav height` so the material appears exactly as page
// content starts passing beneath the bar. Nav padding deliberately doesn't
// change with the state: a bar that resized would move its own threshold.
function useScrolledPastHero(navRef) {
  const [pastHero, setPastHero] = useState(false)

  useEffect(() => {
    let frame = 0

    const measure = () => {
      frame = 0
      const hero = document.querySelector(HERO_SELECTOR)
      const navHeight = navRef.current?.offsetHeight ?? 0

      setPastHero(
        hero
          ? hero.getBoundingClientRect().bottom <= navHeight
          : window.scrollY > navHeight
      )
    }

    // Lenis drives the real window scroll, so the native event is enough.
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }

    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [navRef])

  return pastHero
}

// Sends both the viewport and the focus ring to the page content.
function skipToContent(event) {
  const main = document.getElementById('main')
  if (!main) return

  event.preventDefault()
  // tabIndex is set here rather than in the markup so `main` never becomes a
  // stop in the normal tab order — it only has to be focusable on demand.
  main.setAttribute('tabindex', '-1')
  main.focus({ preventScroll: true })

  const lenis = getLenis()
  if (lenis) lenis.scrollTo(main)
  else main.scrollIntoView()
}

// The bar is the wordmark and one button. The routes live in the menu that
// button opens (RevealMenu), at every width: one presentation of the links
// instead of a row on desktop and a sheet on phones that had to be kept in
// step with each other.
export function SiteNav() {
  const navRef = useRef(null)
  const pastHero = useScrolledPastHero(navRef)

  useRevealOnMount(navRef, { y: -6, duration: 0.32 })

  return (
    <>
      {/* First thing in the tab order on every route. Without it a keyboard or
          screen-reader visitor has to walk the whole nav before reaching the
          page itself, on every navigation. Invisible until it takes focus.

          The jump is handled here rather than left to the browser: Lenis owns
          the scroll position, and a native fragment jump sets scrollTop behind
          its back, which it then animates away from. Moving focus explicitly
          also covers the browsers that scroll to a fragment without focusing
          it — the failure mode where the page moves but the next Tab press
          lands back at the top of the nav. */}
      <a className="skip-link" href="#main" onClick={skipToContent}>Skip to content</a>
      <nav className={pastHero ? 'top is-glass' : 'top'} id="nav" ref={navRef}>
        <div className="inner">
          <HomeLink className="brand" aria-label="greenhueblues home"><img src="/brand/The-Continuum-greenhueblues.svg" width="1838" height="598" alt="" /></HomeLink>
          <RevealMenu />
        </div>
      </nav>
    </>
  )
}

// International Morse, the letters the home footer sends.
const MORSE = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..',
  j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.',
  s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..',
}

// The name in Morse, as marks laid out in Morse's own units: a dot is one, a
// dash three, one between marks and three between letters. --units is the
// line's length in them, so it runs exactly the width of the name. The home
// scene keys the marks in time; this is only their layout.
function MorseLine({ text }) {
  const letters = [...text].map((ch) => MORSE[ch.toLowerCase()]).filter(Boolean)
  const units =
    letters.reduce((sum, code) => sum + [...code].reduce((n, m) => n + (m === '-' ? 3 : 1), 0) + code.length - 1, 0) +
    3 * (letters.length - 1)
  return (
    <div className="word-code" aria-hidden="true" style={{ '--units': units }}>
      {letters.map((code, i) => (
        <span className="mc-letter" key={i}>
          {[...code].map((m, j) => (
            <span className={m === '-' ? 'mc-mark mc-dash' : 'mc-mark mc-dot'} key={j} />
          ))}
        </span>
      ))}
    </div>
  )
}

// variant="home": the home page's closing screen. No column labels and no
// Home link (it is the page you are on); an empty first row the black hole
// rests in, then the links and the name edge to edge. The name arrives as a
// signal: its Morse is keyed in light, then the original chrome artwork is revealed from
// above. Both are run by the home scene, so the mount tween below is skipped
// for it. Every other page gets the default.
export function SiteFooter({ variant }) {
  const wordRef = useRef(null)
  const home = variant === 'home'

  useEffect(() => {
    if (home || !wordRef.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const tween = gsap.from(wordRef.current, {
      y: 16, opacity: 0.5, duration: 0.55, ease: 'power3.out',
      scrollTrigger: { trigger: wordRef.current, start: 'top bottom', once: true },
    })
    return () => tween.revert()
  }, [home])

  if (home) {
    return (
      <footer className="ftr--home">
        <div className="ftr-inner">
          <div className="ftr-row">
            <nav aria-label="Site">
              <Link to="/philosophy">Philosophy</Link>
              <Link to="/about">About</Link>
            </nav>
            <div className="ftr-social">
              <SocialTextLinks />
            </div>
          </div>
          <div className="word"><img src="/brand/The-Continuum-greenhueblues.svg" width="1838" height="598" alt="greenhueblues" /></div>
          <MorseLine text="greenhueblues" />
          <div className="baseline">Copyright 2026. All rights reserved.</div>
        </div>
      </footer>
    )
  }

  return (
    <footer>
      <div className="ftr-inner">
        <div className="cols">
          <div className="col">
            <div className="h">Sitemap</div>
            <HomeLink>Home</HomeLink>
          </div>
          <div className="col">
            <div className="h">Practice</div>
            <Link to="/philosophy">Philosophy</Link>
            <Link to="/about">About</Link>
            <Link to="/#contact">Contact</Link>
          </div>
          <div className="col">
            <div className="h">Social</div>
            <SocialTextLinks />
          </div>
        </div>
        <div className="word" ref={wordRef}><img src="/brand/The-Continuum-greenhueblues.svg" width="1838" height="598" alt="greenhueblues" /></div>
        <div className="baseline">
          <div />
          <div>Copyright 2026. All rights reserved.</div>
        </div>
      </div>
    </footer>
  )
}
