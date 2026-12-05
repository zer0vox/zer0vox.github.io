import { Suspense, lazy, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SiteNav, SiteFooter } from '../shell/SiteChrome'
import HomeFinale from './HomeFinale.jsx'
import { sectionVars } from './scene/scene.js'
import { useHomeScene } from './scene/useHomeScene.js'
import './Home.css'

// The black hole is decorative and loads its WebGPU renderer (vgpu) on
// demand, so the hero copy paints before any of it arrives. A failed chunk
// load (flaky network, a deploy that replaced the chunk) renders nothing
// instead of throwing: with no error boundary above it, a rejected lazy import
// would unmount the whole page. The same goes for the carousel, a WebGL2
// pipeline below the fold.
const BlackHoleHero = lazy(() =>
  import('./BlackHoleHero.jsx').catch(() => ({ default: () => null }))
)
const WarpCarousel = lazy(() =>
  import('./WarpCarousel.jsx').catch(() => ({ default: () => null }))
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
 * and lights it from the scroll position. The carousel turns on its own.
 * Every section here is transparent, so the render is the ground under all
 * of it.
 */
export default function Home() {
  const reduce = useReducedMotion()
  const { rootRef, onReady, onCarousel } = useHomeScene({ reduce })

  useEffect(() => {
    requestAnimationFrame(() => {
      document.querySelectorAll('#heroTitle .line').forEach((line) => line.classList.add('in'))
    })
  }, [])

  return (
    <div className="home" ref={rootRef} style={sectionVars()}>
      <SiteNav />
      <Suspense fallback={null}>
        <BlackHoleHero onReady={onReady} />
      </Suspense>

      <main id="main">
        <header className="hero" id="top">
          <div className="copy">
            <h1 id="heroTitle">
              <span className="line"><span className="inner">Building mindful systems for a</span></span>
              <span className="line"><span className="inner">conscious world.</span></span>
            </h1>
            <span className="scroll"><span className="par">(</span>Scroll<span className="par">)</span></span>
          </div>
        </header>

        <section className="products" id="work" aria-labelledby="products-title" data-scroll-offset="1.3">
          {/* The ring holds this title in its middle, then goes dark. */}
          <div className="products-intro">
            <div className="products-title-frame">
              <h2 className="products-title" id="products-title">What I&apos;ve been making</h2>
            </div>
          </div>

          <div className="products-spread">
            <div className="products-spread-frame">
              <Suspense fallback={null}>
                <WarpCarousel ref={onCarousel} />
              </Suspense>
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
