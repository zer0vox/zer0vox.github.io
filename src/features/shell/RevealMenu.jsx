import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { HomeLink } from './HomeLink.jsx'
import { SocialTextLinks } from '../../shared/ui/social.jsx'
import { CONTACT_EMAIL, CONTACT_MAILTO } from '../../shared/contact/contact.js'
import { openContact } from '../../shared/contact/openContact.js'
import { lockPage } from '../../shared/ui/lockPage.js'
import holeTall from '../../assets/blackhole/poster-tall.webp'
import ridgeline from '../../assets/philosophy/hero-ridgeline.webp'
import portrait from '../../assets/about/portrait.webp'
import gallery from '../../assets/limitless.webp'
import './RevealMenu.css'

gsap.registerPlugin(CustomEase)

// The drawer's slide, both ways: most of the distance at once, then a long
// settle. It is cubic-bezier(0.32, 0.72, 0, 1), the curve the bar's glass has
// always used, and the reason a half-second slide reads as smooth, not slow.
const EASE_SLIDE = CustomEase.create('rnavSlide', 'M0,0 C0.32,0.72 0,1 1,1')

// One list, read by the links, the pictures and the current-page mark.
// `path` is the route a link lands on, which is what decides whether the click
// replaces the page under the menu. `marks` is the route on which it is the
// current page; Contact is a section of the home page, so it never is.
// `contact` opens the contact drawer in place of following the link, from any
// page; the address stays the link's href for a modified click.
//
// Each link brings its own picture, the ones its page opens on, framed for
// the drawer's upright crop (`pos` is the object-position).
const LINKS = [
  { label: 'Home', to: '/#top', path: '/', marks: '/', home: true, shot: { src: holeTall, pos: '50% 6%' } },
  { label: 'Philosophy', to: '/philosophy', path: '/philosophy', marks: '/philosophy', shot: { src: ridgeline, pos: '50% 50%' } },
  { label: 'About', to: '/about', path: '/about', marks: '/about', shot: { src: portrait, pos: '50% 10%' } },
  { label: 'Contact', to: '/#contact', path: '/', contact: true, shot: { src: gallery, pos: '70% 50%' } },
]

// Each route renders its own SiteNav, so following a link to another page
// unmounts this menu along with the page it sits on. Left alone that reads as
// the drawer blinking out. Instead the click leaves a note here, the next
// page's menu finds it on mount, opens already in place and slides away, so
// the drawer appears to stay put while the page behind it changes.
//
// Module scope rather than state because it has to outlive the component that
// writes it. It expires so a click that never became a navigation (a slow
// chunk, a cancelled load) cannot surface on some later, unrelated page.
let handoff = null
const HANDOFF_TTL_MS = 4000

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// :focus-visible is what separates a keyboard arriving on a link from the
// programmatic focus the menu sets when it opens. Safari before 15.4 throws
// on the selector, and there a focused link is treated as keyboard focus.
function isFocusVisible(el) {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

// The only two things that move: the drawer slides as one piece, contents and
// all, and the scrim fades behind it. Built from `.to()` tweens towards these
// poses rather than fixed from/to pairs, so changing direction halfway (open,
// then straight back to closed) carries on from wherever the drawer is.
// 106% clears the drawer's own width plus the gap it keeps from the edge.
const CLOSED = { scrim: { opacity: 0 }, panel: { xPercent: 106, opacity: 1 } }
const OPEN = { scrim: { opacity: 1 }, panel: { xPercent: 0, opacity: 1 } }

// Reduced motion: no slide; the drawer fades in where it stands.
const CLOSED_STILL = { scrim: { opacity: 0 }, panel: { xPercent: 0, opacity: 0 } }

/**
 * The site menu: a "Menu" button for the bar, and the drawer it opens.
 *
 * The drawer slides in from the right with a picture above the links.
 * Pointing at a link wipes its picture in over the last one, and following a
 * link to another page hands the open drawer over to that page, which then
 * slides it away. A real modal: focus moves in, everything behind it is inert,
 * Escape and the scrim close it, and focus goes back to the button.
 */
export default function RevealMenu() {
  const { pathname, key } = useLocation()
  const [open, setOpen] = useState(false)
  // Read during render so the very first paint is already covered; consumed
  // (cleared) in the layout effect below, which StrictMode may run twice.
  const [entering] = useState(
    () => Boolean(handoff && handoff.path === pathname && performance.now() - handoff.at < HANDOFF_TTL_MS)
  )
  // The pictures are only requested once someone shows intent (pointer over,
  // focus on, or a press of the button), not on every page load.
  const [armed, setArmed] = useState(entering)
  const restIndex = Math.max(0, LINKS.findIndex((link) => link.marks === pathname))
  const [shot, setShot] = useState({ active: restIndex, prev: -1 })
  const [hot, setHot] = useState(-1)

  const toggleRef = useRef(null)
  const rootRef = useRef(null)
  const motionRef = useRef(null)
  const unlockRef = useRef(null)
  const openRef = useRef(false)
  const wasOpenRef = useRef(false)
  const restIndexRef = useRef(restIndex)

  useLayoutEffect(() => {
    restIndexRef.current = restIndex
  }, [restIndex])

  const arm = useCallback(() => setArmed(true), [])

  const openMenu = useCallback(() => {
    if (openRef.current) return
    openRef.current = true
    unlockRef.current = lockPage()
    setArmed(true)
    setOpen(true)
  }, [])

  // Synchronous on purpose. A same-page link calls this from its own click
  // handler, and the scroll it then asks for only happens if Lenis is already
  // running again by the time the click handler returns.
  const closeMenu = useCallback(({ restoreFocus = true } = {}) => {
    if (!openRef.current) return
    openRef.current = false
    unlockRef.current?.()
    unlockRef.current = null
    setOpen(false)
    setHot(-1)
    if (restoreFocus) toggleRef.current?.focus({ preventScroll: true })
  }, [])

  // The page this menu belongs to can be swapped out while it is open (a link
  // to another route, or the browser's back button): leave nothing locked.
  useEffect(
    () => () => {
      unlockRef.current?.()
      unlockRef.current = null
      openRef.current = false
    },
    []
  )

  // A history entry that changes only the hash (back from /#contact) keeps
  // this page, and this menu, mounted.
  useEffect(() => {
    closeMenu({ restoreFocus: false })
  }, [key, closeMenu])

  useEffect(() => {
    if (!open) return undefined

    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeMenu()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, closeMenu])

  // The motion. Built once per mount, in a layout effect, so the closed pose is
  // in place before the first paint and the drawer never flashes open.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return undefined

    const q = gsap.utils.selector(root)
    const scrim = q('.rnav-scrim')
    const panel = q('.rnav-panel')

    let anim = null
    const pose = (state) => {
      gsap.set(scrim, state.scrim)
      gsap.set(panel, state.panel)
    }
    const rest = () => {
      pose(reducedMotion() ? CLOSED_STILL : CLOSED)
      gsap.set(root, { visibility: 'hidden' })
    }

    const show = () => {
      anim?.kill()
      gsap.set(root, { visibility: 'visible' })

      if (reducedMotion()) {
        gsap.set(panel, { xPercent: 0 })
        anim = gsap.to([scrim, panel], { opacity: 1, duration: 0.2, ease: 'none' })
        return
      }

      anim = gsap
        .timeline()
        .to(scrim, { ...OPEN.scrim, duration: 0.28, ease: 'power1.out' }, 0)
        .to(panel, { ...OPEN.panel, duration: 0.38, ease: EASE_SLIDE }, 0)
    }

    // The same slide back out, a little quicker.
    const hide = (done) => {
      anim?.kill()
      const finish = () => {
        rest()
        done?.()
      }

      if (reducedMotion()) {
        anim = gsap.to([scrim, panel], { opacity: 0, duration: 0.2, ease: 'none', onComplete: finish })
        return
      }

      anim = gsap
        .timeline({ onComplete: finish })
        .to(panel, { ...CLOSED.panel, duration: 0.28, ease: EASE_SLIDE }, 0)
        .to(scrim, { ...CLOSED.scrim, duration: 0.24, ease: 'power1.out' }, 0)
    }

    motionRef.current = { show, hide }

    if (entering) {
      // Arrived from a link on the last page: open in full, let the new page
      // paint underneath for a couple of frames, then slide away.
      handoff = null
      pose(OPEN)
      gsap.set(root, { visibility: 'visible' })
      anim = gsap.delayedCall(0.06, () => hide())
    } else {
      rest()
    }

    return () => {
      anim?.kill()
      motionRef.current = null
    }
  }, [entering])

  // Play the motion for whichever way the menu was just asked to go.
  useLayoutEffect(() => {
    const motion = motionRef.current
    if (!motion) return

    if (open) {
      motion.show()
      // The first stop in the drawer, as for any modal dialog.
      rootRef.current?.querySelector('.rnav-close')?.focus({ preventScroll: true })
    } else if (wasOpenRef.current) {
      // Next time it opens on this page's own picture again, not the last one
      // pointed at. Done once it is out of sight.
      motion.hide(() => setShot({ active: restIndexRef.current, prev: -1 }))
    }

    wasOpenRef.current = open
  }, [open])

  const showShot = useCallback(
    (index) => setShot((current) => (current.active === index ? current : { active: index, prev: current.active })),
    []
  )

  const pointAt = (index) => (event) => {
    if (event.pointerType === 'touch') return
    setHot(index)
    showShot(index)
  }

  const focusOn = (index) => (event) => {
    if (!isFocusVisible(event.currentTarget)) return
    setHot(index)
    showShot(index)
  }

  const follow = (link) => (event) => {
    // A modified click opens a new tab; this page and its menu stay put.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

    // Contact: the menu slides away and the form slides in over the page you
    // are on. Focus comes back to the Menu button when the form closes.
    if (link.contact) {
      event.preventDefault()
      closeMenu({ restoreFocus: false })
      openContact({ returnFocus: toggleRef.current })
      return
    }

    if (link.path !== pathname) {
      // Another page: stay open and let that page's menu take over.
      handoff = { path: link.path, at: performance.now() }
      return
    }

    // This page (Home's glide to the top, Contact's section, or the route you
    // are on): release the lock first so the scroll can run, then slide away.
    // Focus goes back to the Menu button, without scrolling, rather than being
    // left on a link that is about to go inert.
    closeMenu()
  }

  const renderLink = (link, index) => {
    const props = {
      className: index === hot ? 'rnav-link is-hot' : 'rnav-link',
      onClick: follow(link),
      onPointerEnter: pointAt(index),
      onFocus: focusOn(index),
      onBlur: () => setHot(-1),
      children: <span className="rnav-link-text">{link.label}</span>,
    }

    return (
      <li className="rnav-item" key={link.label}>
        {link.home ? (
          <HomeLink {...props} markCurrent />
        ) : (
          <Link
            {...props}
            to={link.to}
            aria-current={link.marks && link.marks === pathname ? 'page' : undefined}
          />
        )}
      </li>
    )
  }

  const shotClass = (index) => {
    if (index === shot.active) return 'rnav-shot is-active'
    if (index === shot.prev) return 'rnav-shot is-prev'
    return 'rnav-shot'
  }

  const drawer = (
    <div
      className="rnav"
      id="site-menu"
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-menu-title"
      inert={!open}
      data-lenis-prevent=""
    >
      <div className="rnav-scrim" onClick={() => closeMenu()} />

      <div className="rnav-panel">
        <button type="button" className="rnav-close" aria-label="Close menu" onClick={() => closeMenu()}>
          <span className="rnav-close-icon" aria-hidden="true" />
        </button>

        <div className="rnav-media" aria-hidden="true">
          {LINKS.map((link, index) => (
            <div key={link.label} className={shotClass(index)} style={{ '--pos': link.shot.pos }}>
              {armed ? <img src={link.shot.src} alt="" decoding="async" draggable="false" /> : null}
            </div>
          ))}
        </div>

        <div className="rnav-body">
          <nav className="rnav-nav">
            <p className="rnav-label" id="site-menu-title">Navigation</p>
            <ul
              className="rnav-list"
              data-hot={hot >= 0 ? '' : undefined}
              onPointerLeave={() => setHot(-1)}
            >
              {LINKS.map(renderLink)}
            </ul>
          </nav>

          <div className="rnav-foot">
            <div className="rnav-social">
              <SocialTextLinks />
            </div>
            <a className="rnav-mail" href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <button
        type="button"
        className="nav-menu"
        ref={toggleRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="site-menu"
        onClick={openMenu}
        onPointerEnter={arm}
        onPointerDown={arm}
        onFocus={arm}
      >
        {/* The icon is the whole visible button; the word stays for screen
            readers, so the button is still announced as "Menu". */}
        <span className="visually-hidden">Menu</span>
        <span className="nav-menu-icon" aria-hidden="true" />
      </button>

      {/* Outside #root, so locking the page (inert) never locks the menu, and
          outside the bar, whose entrance leaves a transform on it that would
          otherwise become the containing block for this fixed drawer. */}
      {createPortal(drawer, document.body)}
    </>
  )
}
