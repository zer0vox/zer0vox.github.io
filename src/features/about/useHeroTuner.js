import { useEffect } from 'react'

// Dev-only Tweakpane panel for the About hero.
//
// Every number in that hero (the drift, tint ceiling, the night's edge, when
// the standfirst retires) was originally picked by feel and never looked at on
// a real screen. This hands you the dials: drag, watch, and when it feels
// right, copy the values into AboutHero.jsx / About.css.
//
// `import.meta.env.DEV` is statically false in a production build, so Rollup
// drops this whole branch and Tweakpane never enters the bundle.
export function useHeroTuner(values, onChange) {
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    if (new URLSearchParams(window.location.search).get('tune') === null) return undefined

    let pane
    let disposed = false

    // Loaded dynamically so it stays out of the graph unless ?tune is present.
    import('tweakpane').then(({ Pane }) => {
      if (disposed) return

      const state = { ...values }
      pane = new Pane({ title: 'hero — greenhueblues', expanded: true })

      const motion = pane.addFolder({ title: 'motion' })
      motion.addBinding(state, 'frameY', { min: -240, max: 0, step: 1, label: 'frame y' })
      motion.addBinding(state, 'sweepFrom', { min: -40, max: 100, step: 1, label: 'shadow from %' })
      motion.addBinding(state, 'sweepTo', { min: -60, max: 60, step: 1, label: 'shadow to %' })

      const tone = pane.addFolder({ title: 'tone' })
      tone.addBinding(state, 'nightTint', { min: 0, max: 1, step: 0.01, label: 'night tint' })
      tone.addBinding(state, 'glowTo', { min: 0, max: 1.6, step: 0.01, label: 'glow peak' })

      const timing = pane.addFolder({ title: 'timing' })
      timing.addBinding(state, 'glowPeakAt', { min: 0.05, max: 0.95, step: 0.01, label: 'glow peak at' })
      timing.addBinding(state, 'starsFrom', { min: 0, max: 0.85, step: 0.01, label: 'stars from' })
      timing.addBinding(state, 'lerp', { min: 0.02, max: 0.4, step: 0.01, label: 'scroll lag' })
      timing.addBinding(state, 'appearAt', { min: 0, max: 0.6, step: 0.01, label: 'line in at' })
      timing.addBinding(state, 'appearFadeFrom', { min: 0.4, max: 1, step: 0.01, label: 'line out from' })

      pane.on('change', () => onChange({ ...state }))

      pane
        .addButton({ title: 'log values for pasting' })
        .on('click', () => console.log('[hero]', JSON.stringify(state, null, 2)))
    })

    return () => {
      disposed = true
      pane?.dispose()
    }
    // Mount-only: the panel owns its own state once open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
