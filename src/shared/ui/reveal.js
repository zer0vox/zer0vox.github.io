import { useEffect } from 'react'
import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'

// A small GSAP reveal hook: useRevealOnMount plays the nav's entrance
// (SiteChrome). It replaced framer-motion, whose 39 kB gzip on every route
// bought nothing GSAP does not already do natively.
//
// The eases are the original cubic-beziers, not lookalikes: CustomEase takes a
// bezier as an SVG path, so `cubic-bezier(x1,y1,x2,y2)` is 'M0,0 Cx1,y1 x2,y2 1,1'
// and the motion is identical rather than merely similar.
gsap.registerPlugin(CustomEase)

// framer-motion's `ease: 'easeOut'` is cubic-bezier(0, 0, 0.58, 1).
export const EASE_OUT = CustomEase.create('ghbEaseOut', 'M0,0 C0,0 0.58,1 1,1')

// Reveals honour the OS "reduce motion" setting by landing on the finished
// state immediately. framer-motion did not do this on its own, so this is a
// small behavioural gain that comes with the swap rather than a cost of it.
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Only name the axes that actually move. Handing GSAP `x: 0, y: 0` would write
// a `transform: translate(0px, 0px)` onto an element that had no transform at
// all, and a transform makes the element a containing block and a stacking
// context — enough to move a fixed-position child or reorder a z-index. A
// fade-only caller (no x, no y) must stay untransformed.
const axes = (x, y, at) => {
  const out = { opacity: at }
  if (x) out.x = at ? 0 : x
  if (y) out.y = at ? 0 : y
  return out
}

// Replaces `initial` + `animate`: plays once as soon as the element mounts.
export function useRevealOnMount(ref, { x = 0, y = 0, duration = 0.6, delay = 0, ease = EASE_OUT } = {}) {
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined

    if (prefersReducedMotion()) {
      gsap.set(el, axes(x, y, 1))
      return undefined
    }

    const tween = gsap.fromTo(el, axes(x, y, 0), {
      ...axes(x, y, 1),
      duration,
      delay,
      ease,
    })
    return () => tween.kill()
  }, [ref, x, y, duration, delay, ease])
}
