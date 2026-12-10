import { useEffect } from 'react'
import { starsImage } from './heroSky.js'

// Puts the stars that are above Nepal right now, looking north up the
// photograph, onto the element in `targetRef` as a background image. In
// daylight they are there all the same, just outshone, which is the point of
// the hero: scroll the light away and the real sky is behind it.
//
// The catalogue and astronomy-engine are fetched only once the hero photo is in
// (`ready`) and the page has loaded and gone idle, so they never compete with
// it, even on in-app navigation where the load event is long past; and never
// under reduced motion, where the night is never shown.
export function useRealStars(targetRef, options, ready) {
  useEffect(() => {
    if (!ready || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    let live = true
    let idle = 0

    const draw = () => {
      import('../../shared/sky/realSky.js')
        .then(({ starsInView }) => starsInView(options))
        .then((stars) => {
          if (live && targetRef.current) targetRef.current.style.backgroundImage = starsImage(stars)
        })
        // No stars is a quieter night, not a broken page.
        .catch(() => {})
    }

    const start = () => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(draw, { timeout: 1500 }) : window.setTimeout(draw, 200)
    }

    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })

    return () => {
      live = false
      window.removeEventListener('load', start)
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
  }, [targetRef, options, ready])
}
