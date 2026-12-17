import { useEffect, useState } from 'react'

// Keep content mounted once seen. The second result lets a link or
// keyboard focus warm a destination before scrolling starts.
export function useNearViewport(ref, screens = 1) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || on) return
    const io = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setOn(true)
    }, { rootMargin: `0px 0px ${Math.round(window.innerHeight * screens)}px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, on, screens])
  return [on, () => setOn(true)]
}
