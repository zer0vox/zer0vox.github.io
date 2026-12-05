import { Link, useLocation } from 'react-router-dom'
import { getLenis } from '../../shared/scroll/lenis.js'

// The Home link points at the home hero, which the router alone cannot always
// deliver: if the location is already `/#top`, clicking it changes neither
// pathname nor hash, so App's navigation effect never re-runs and the click
// does nothing. Handled here for the same-page case only. From another route
// the Link navigates normally and App lands the new page at the top.
//
// Deliberately a glide rather than the instant jump App uses for `#top`. That
// jump is right when you are arriving on a fresh route; scrolling the page you
// are already reading should move, so you can see where you were taken.
function scrollHomeToTop(event, pathname) {
  if (pathname !== '/') return

  const lenis = getLenis()
  if (!lenis) return // Reduced motion: let the browser do its normal thing.

  event.preventDefault()
  lenis.scrollTo(0)
}

// Every link that means "the top of the home page" goes through this: the
// brand, the menu's Home item and the footer's Sitemap entry. Keeping them one
// component is the point. The footer's copy is exactly the one that was once
// left pointing at #work when the nav item was renamed, because there was
// nothing tying them together.
//
// A caller's onClick runs first, so the menu can release its scroll lock
// before the glide to the top is asked for. A stopped Lenis ignores scrollTo.
export function HomeLink({ className, markCurrent = false, onClick, children, ...rest }) {
  const { pathname } = useLocation()
  const current = markCurrent && pathname === '/'

  return (
    <Link
      {...rest}
      to="/#top"
      className={[className, current ? 'is-current' : null].filter(Boolean).join(' ') || undefined}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) scrollHomeToTop(event, pathname)
      }}
    >
      {children}
    </Link>
  )
}
