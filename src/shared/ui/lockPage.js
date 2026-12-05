import { getLenis } from '../scroll/lenis.js'

// Everything an open drawer (the menu, the contact form) has to hold still,
// and the way back.
//
// Lenis animates the scroll position itself, so it has to be stopped, not just
// covered; a stopped Lenis also ignores scrollTo, which is why the menu
// releases this lock *before* any same-page link asks for a scroll.
// `scrollbar-gutter: stable` keeps the gutter when the scrollbar goes, so a
// desktop with classic scrollbars does not see the page jump sideways.
// The body's `overflow-x: hidden` (index.css) is clipped instead while the
// page is held: once the root's overflow is hidden, the body's own value stops
// passing to the window and makes the body a scroll box of its own, which
// unpins every sticky frame (the home finale's title jumped off screen behind
// the drawer). `clip` hides the same overflow without being a scroll box.
// #root goes inert so focus, clicks and the accessibility tree are confined to
// the drawer, which is portalled outside it. Returns the undo.
export function lockPage() {
  const html = document.documentElement
  const root = document.getElementById('root')
  const lenis = getLenis()
  const { body } = document
  const previous = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter, bodyX: body.style.overflowX }

  lenis?.stop()
  html.style.scrollbarGutter = 'stable'
  body.style.overflowX = 'clip'
  html.style.overflow = 'hidden'
  if (root) root.inert = true

  return () => {
    if (root) root.inert = false
    html.style.overflow = previous.overflow
    html.style.scrollbarGutter = previous.gutter
    body.style.overflowX = previous.bodyX
    lenis?.start()
  }
}
