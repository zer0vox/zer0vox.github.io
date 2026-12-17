import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SiteNav, SiteFooter } from '../shell/SiteChrome'
import BlackHoleHero from './BlackHoleHero.jsx'
import HomeFinale from './HomeFinale.jsx'
import { sectionVars } from './scene/scene.js'
import { useHomeScene } from './scene/useHomeScene.js'
import { useNearViewport } from '../../shared/ui/useNearViewport.js'
import ProductList from './ProductList.jsx'
import './Home.css'

// The black hole ships with the page: its poster is the largest thing on the
// first screen, and a lazy chunk would put another round trip in front of it.
// The component itself is small; the WebGPU renderer (vgpu, the shaders) is
// still fetched on demand, after the poster is up.
//
// Keep the text and repository links available if the optional renderer
// is unavailable, including after a deploy replaces an old chunk URL.
const WarpCarousel = lazy(() =>
  import('./WarpCarousel.jsx').catch(() => ({ default: ProductList }))
)

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

// Reduced motion is a different page, not a slower one: no scrubbing, the
// carousel turns only by its own buttons, and the black hole holds still frames.
function useReducedMotion() {
  const [reduce, setReduce] = useState(() => window.matchMedia?.(REDUCED_QUERY).matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED_QUERY)
    if (!query) return undefined
    const change = () => setReduce(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return reduce
}

/**
 * One black hole, three camera stations, one scroll. The render is a fixed
 * layer behind the whole page (BlackHoleHero); useHomeScene moves the camera
 * and lights it from the scroll position.
 * Every section here is transparent, so the render is the ground under all
 * of it.
 */
export default function Home() {
  const reduce = useReducedMotion()
  const { rootRef, onReady, onCarousel } = useHomeScene({ reduce })
  const spreadRef = useRef(null)
  const [carouselOn, prepareWork] = useNearViewport(spreadRef, 1.2)

  return (
    <div className="home" ref={rootRef} style={sectionVars()}>
      <SiteNav />
      <BlackHoleHero onReady={onReady} />

      <main id="main">
        <header className="hero" id="top">
          <div className="copy">
            <h1 id="heroTitle">
              <span className="line"><span className="inner">Building mindful systems for a</span></span>{' '}
              <span className="line"><span className="inner">conscious world.</span></span>
            </h1>
            <Link
              to="/#work"
              className="scroll"
              aria-label="Scroll to What I've been making"
              onPointerEnter={prepareWork}
              onFocus={prepareWork}
              onPointerDown={prepareWork}
            >
              <span><span className="par">(</span>Scroll<span className="par">)</span></span>
              <svg viewBox="0 0 20 24" aria-hidden="true"><path d="M10 2v19m-7-7 7 7 7-7" /></svg>
            </Link>
          </div>
        </header>

        <section className="products" id="work" aria-labelledby="products-title" data-scroll-target=".products-spread">
          {/* The ring holds this title in its middle, then goes dark. */}
          <div className="products-intro">
            <div className="products-title-frame">
              <h2 className="products-title" id="products-title">What I&apos;ve been making</h2>
            </div>
          </div>

          <div className="products-spread" ref={spreadRef} tabIndex={-1} aria-labelledby="products-title" role="group">
            <div className="products-spread-frame">
              {carouselOn && (
                <Suspense fallback={null}>
                  <WarpCarousel ref={onCarousel} />
                </Suspense>
              )}
            </div>
          </div>
        </section>

        <section className="about" id="about">
          {/* One span, so the light can run through the lines in reading
              order (background-clip: text, sliced across the line boxes). */}
          <p className="about-copy">
            <span className="about-lit">
              greenhueblues is the personal creative practice of Sumip Chaudhary,
              based in Kathmandu and working globally.
            </span>
          </p>
          <Link to="/about" className="about-more">More About →</Link>
        </section>

        <HomeFinale />
      </main>

      <SiteFooter variant="home" />
    </div>
  )
}
