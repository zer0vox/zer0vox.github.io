import { useEffect, useState } from 'react'
import Moon from './Moon.jsx'
import { PHASES, tonightsMoon } from './tonight.js'

// What each phase button says it jumps to, for assistive tech. The page's moon
// passes through these in order: the opening is the new moon, the six stages of
// the dial are the six phases after it, and the close is the last sliver.
const DESTINATION = ['the start', 'Notice', 'Gather', 'Stillness', 'Ratio', 'Make', 'Release', 'the close']

/**
 * The eight phases as a row of buttons, and tonight's real moon above it.
 * `onGo(i)` scrolls to where the page's moon reaches phase i; `itemsRef.current`
 * collects the buttons so the page's animation loop can mark the current one
 * without a React render.
 */
export default function PhaseStrip({ onGo, itemsRef }) {
  // Worked out once, after the page is up: a page left open overnight keeps the
  // night it opened on, which is no loss. The line holds its space until then.
  const [tonight, setTonight] = useState(null)
  useEffect(() => {
    let live = true
    // If the astronomy code cannot load, the line just stays empty.
    tonightsMoon()
      .then((t) => live && setTonight(t))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  return (
    <nav className="ph-phases" aria-label="Moon phases">
      <div className={tonight ? 'ph-tonight is-known' : 'ph-tonight'}>
        <Moon className="ph-moon--tiny" phase={tonight ? tonight.phase : 0} />
        <span>{tonight ? `Tonight: ${tonight.name}` : ' '}</span>
      </div>
      <ol className="ph-phase-list">
        {PHASES.map((name, i) => (
          <li key={name}>
            <button
              type="button"
              className="ph-phase"
              aria-label={`${name}. Go to ${DESTINATION[i]}.`}
              ref={(el) => {
                itemsRef.current[i] = el
              }}
              onClick={() => onGo(i)}
            >
              <Moon phase={i / PHASES.length} />
              <span className="ph-phase-name">{name}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
