import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { CONTACT_EMAIL, CONTACT_ENDPOINT } from './contact.js'
import { LIMITS, normalise, validate } from './validate.js'
import { onOpenContact } from './openContact.js'
import { lockPage } from '../ui/lockPage.js'
import finaleLit from '../../assets/blackhole/poster-finale-lit-tall.webp'
import './ContactDrawer.css'

gsap.registerPlugin(CustomEase)

// The menu's slide, so the two drawers move as one family: most of the
// distance at once, then a long settle.
const EASE_SLIDE = CustomEase.create('contactSlide', 'M0,0 C0.32,0.72 0,1 1,1')

const EMPTY = { name: '', email: '', subject: '', message: '' }
// The counter under the message appears only this close to the limit.
const COUNT_FROM = LIMITS.message - 500

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`

// A message written out for the visitor's own mail app: the way out when the
// form cannot send (the Worker not deployed yet, or down).
const mailtoFor = (fields) => {
  const subject = fields.subject || 'Working together'
  const body = fields.message ? `${fields.message}\n\n${fields.name}` : ''
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`
}

/**
 * The contact form, in a drawer that slides in from the right like the menu.
 * Mounted once (App) and opened from anywhere with openContact(). It posts
 * to the Worker in workers/contact, which sends the message through Resend;
 * the rules for a valid message are shared with that Worker (validate.js).
 * What was typed survives closing the drawer, and is cleared once it is sent.
 * Nothing is kept anywhere else: no storage, no cookies.
 */
export default function ContactDrawer() {
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState(EMPTY)
  const [checked, setChecked] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  // idle | sending | sent | error
  const [status, setStatus] = useState('idle')
  const [failure, setFailure] = useState(null)
  const [sentTo, setSentTo] = useState(null)

  const rootRef = useRef(null)
  const formRef = useRef(null)
  const trapRef = useRef(null)
  const motionRef = useRef(null)
  const unlockRef = useRef(null)
  const returnRef = useRef(null)
  const openRef = useRef(false)
  const wasOpenRef = useRef(false)
  // One id per message, kept through retries, so the Worker can tell Resend
  // a retry is the same message (idempotency) and it never arrives twice.
  const idRef = useRef(null)
  const titleId = useId()
  const uid = useId()

  const show = useCallback((returnFocus) => {
    returnRef.current = returnFocus
    if (openRef.current) return
    openRef.current = true
    unlockRef.current = lockPage()
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    if (!openRef.current) return
    openRef.current = false
    unlockRef.current?.()
    unlockRef.current = null
    setOpen(false)
    returnRef.current?.focus?.({ preventScroll: true })
  }, [])

  useEffect(() => onOpenContact(show), [show])

  // Where focus goes once a change of view has rendered: the thank-you's
  // heading after a send, the first field for another message.
  const focusNextRef = useRef(null)
  useEffect(() => {
    const selector = focusNextRef.current
    if (!selector) return
    focusNextRef.current = null
    rootRef.current?.querySelector(selector)?.focus({ preventScroll: true })
  }, [status])

  // Leave nothing locked if the app goes away with the drawer open.
  useEffect(
    () => () => {
      unlockRef.current?.()
      unlockRef.current = null
    },
    [],
  )

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  // The motion: the panel slides as one piece and the scrim fades behind it,
  // as the menu does. Built once, before the first paint, so the closed drawer
  // never flashes.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const scrim = root.querySelector('.cd-scrim')
    const panel = root.querySelector('.cd-panel')
    let anim = null

    const rest = () => {
      gsap.set(scrim, { opacity: 0 })
      gsap.set(panel, reducedMotion() ? { xPercent: 0, opacity: 0 } : { xPercent: 106, opacity: 1 })
      gsap.set(root, { visibility: 'hidden' })
    }
    const slideIn = () => {
      anim?.kill()
      gsap.set(root, { visibility: 'visible' })
      if (reducedMotion()) {
        gsap.set(panel, { xPercent: 0 })
        anim = gsap.to([scrim, panel], { opacity: 1, duration: 0.2, ease: 'none' })
        return
      }
      anim = gsap
        .timeline()
        .to(scrim, { opacity: 1, duration: 0.28, ease: 'power1.out' }, 0)
        .to(panel, { xPercent: 0, opacity: 1, duration: 0.38, ease: EASE_SLIDE }, 0)
    }
    const slideOut = (done) => {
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
        .to(panel, { xPercent: 106, duration: 0.28, ease: EASE_SLIDE }, 0)
        .to(scrim, { opacity: 0, duration: 0.24, ease: 'power1.out' }, 0)
    }

    motionRef.current = { slideIn, slideOut }
    rest()
    return () => {
      anim?.kill()
      motionRef.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const motion = motionRef.current
    if (!motion) return
    if (open) {
      if (!idRef.current) idRef.current = newId()
      motion.slideIn()
      // The first field where typing is the obvious next step; on a touch
      // screen the close button instead, so the keyboard does not jump up
      // over the drawer before it has arrived.
      const root = rootRef.current
      const fine = window.matchMedia?.('(pointer: fine)').matches
      const first = status === 'sent' ? root?.querySelector('.cd-title') : fine ? root?.querySelector('input') : null
      ;(first ?? root?.querySelector('.cd-close'))?.focus({ preventScroll: true })
    } else if (wasOpenRef.current) {
      // A sent message's thank-you is done with once the drawer is away.
      motion.slideOut(() => {
        setStatus((s) => (s === 'sent' ? 'idle' : s))
        setFailure(null)
      })
    }
    wasOpenRef.current = open
    // status is read for the focus target only; the motion runs on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const fields = normalise(values)
  const errors = checked ? { ...validate(fields), ...serverErrors } : {}

  const change = (name) => (event) => {
    const value = event.target.value
    setValues((v) => ({ ...v, [name]: value }))
    if (serverErrors[name]) {
      setServerErrors((current) => {
        const next = { ...current }
        delete next[name]
        return next
      })
    }
    if (status === 'error') setStatus('idle')
  }

  const submit = async (event) => {
    event.preventDefault()
    if (status === 'sending') return
    setChecked(true)
    setServerErrors({})
    const found = validate(fields)
    if (Object.keys(found).length) {
      const firstBad = ['name', 'email', 'subject', 'message'].find((k) => found[k])
      formRef.current?.elements.namedItem(firstBad)?.focus()
      return
    }

    // Not deployed yet: the visitor's own mail app, with the message written.
    if (!CONTACT_ENDPOINT) {
      window.location.assign(mailtoFor(fields))
      return
    }

    setStatus('sending')
    // The thank-you's picture, fetched while the message is on its way.
    new Image().src = finaleLit
    setFailure(null)
    try {
      const res = await fetch(CONTACT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, website: trapRef.current?.value ?? '', id: idRef.current }),
        signal: AbortSignal.timeout?.(20000),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) {
        // `ack`: the Worker also sent the visitor a confirmation email.
        setSentTo({ name: fields.name.split(/\s+/)[0], email: fields.email, ack: data.ack === true })
        setValues(EMPTY)
        setChecked(false)
        idRef.current = newId()
        focusNextRef.current = '.cd-title'
        setStatus('sent')
        return
      }
      if (res.status === 400 && data.fields && Object.keys(data.fields).length) {
        setServerErrors(data.fields)
        setStatus('idle')
        return
      }
      setFailure(res.status === 429 ? 'rate' : 'send')
      setStatus('error')
    } catch {
      setFailure('send')
      setStatus('error')
    }
  }

  const sendAnother = () => {
    focusNextRef.current = 'input'
    setStatus('idle')
  }

  const field = (name, label, { type = 'text', autoComplete, inputMode, optional = false, multiline = false } = {}) => {
    const id = `${uid}-${name}`
    const errorId = `${id}-error`
    const countId = `${id}-count`
    const error = errors[name]
    const long = multiline && values.message.length >= COUNT_FROM
    const describedBy = [error && errorId, long && countId].filter(Boolean).join(' ') || undefined
    const props = {
      id,
      name,
      value: values[name],
      onChange: change(name),
      maxLength: LIMITS[name] + (multiline ? 500 : 0),
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
      'aria-required': optional ? undefined : true,
      autoComplete,
      inputMode,
    }
    return (
      <div className={error ? 'cd-field is-invalid' : 'cd-field'}>
        <label className="cd-label" htmlFor={id}>
          {label}
          {optional ? <span className="cd-optional"> (optional)</span> : null}
        </label>
        {multiline ? (
          <textarea className="cd-input cd-textarea" rows={6} {...props} />
        ) : (
          <input className="cd-input" type={type} {...props} />
        )}
        {long ? (
          <p className="cd-count" id={countId}>
            {values.message.length.toLocaleString('en-GB')} of {LIMITS.message.toLocaleString('en-GB')} characters
          </p>
        ) : null}
        {error ? (
          <p className="cd-error" id={errorId}>
            {error}
          </p>
        ) : null}
      </div>
    )
  }

  const drawer = (
    <div
      className="cd"
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      inert={!open}
      data-lenis-prevent=""
    >
      <div className="cd-scrim" onClick={close} />

      <div className="cd-panel">
        <button type="button" className="cd-close" aria-label="Close the contact form" onClick={close}>
          <span className="cd-close-icon" aria-hidden="true" />
        </button>

        <div className={status === 'sent' && sentTo ? 'cd-body is-sent' : 'cd-body'}>
          {status === 'sent' && sentTo ? (
            // Composed like the menu drawer: a picture above, the words
            // settled at the foot. The picture is the finale's lit black hole.
            <div className="cd-sent">
              <div className="cd-sent-media" aria-hidden="true">
                <img src={finaleLit} alt="" decoding="async" draggable="false" />
              </div>
              <div className="cd-sent-copy">
                <h2 className="cd-title" id={titleId} tabIndex={-1}>
                  Thank you, {sentTo.name}.
                </h2>
                <p className="cd-lede" role="status">
                  {sentTo.ack ? (
                    <>
                      Your message is on its way. A short confirmation is heading to{' '}
                      <span className="cd-strong">{sentTo.email}</span>, and I&apos;ll reply there.
                    </>
                  ) : (
                    <>
                      Your message is on its way. I&apos;ll reply to <span className="cd-strong">{sentTo.email}</span>.
                    </>
                  )}
                </p>
                <div className="cd-actions">
                  <button type="button" className="cd-send" onClick={close}>
                    Close
                  </button>
                  <button type="button" className="cd-quiet" onClick={sendAnother}>
                    Send another message
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <h2 className="cd-title" id={titleId} tabIndex={-1}>
                Start a conversation
              </h2>
              <p className="cd-lede">
                A project, a question, or a half-formed idea. Tell me a little about it and I&apos;ll reply by email.
              </p>

              <form className="cd-form" ref={formRef} onSubmit={submit} noValidate>
                {field('name', 'Name', { autoComplete: 'name' })}
                {field('email', 'Email', { type: 'email', autoComplete: 'email', inputMode: 'email' })}
                {field('subject', 'Subject', { optional: true })}
                {field('message', 'Message', { multiline: true })}

                {/* The honeypot: off screen and out of the tab order, so only
                    a bot fills it in. */}
                <div className="cd-trap" aria-hidden="true">
                  <label htmlFor={`${uid}-website`}>Website</label>
                  <input id={`${uid}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" ref={trapRef} />
                </div>

                {status === 'error' ? (
                  <p className="cd-alert" role="alert">
                    {failure === 'rate'
                      ? "You've sent a few messages in a short while. Please try again in a few minutes, or "
                      : "Your message didn't go through. Please try again in a moment, or "}
                    <a href={mailtoFor(fields)}>email me directly</a>.
                  </p>
                ) : null}

                <div className="cd-actions">
                  <button
                    type="submit"
                    className="cd-send"
                    // aria-disabled, not disabled: a disabled button drops
                    // focus to the page, and a keyboard user would lose
                    // their place while the message is sending.
                    aria-disabled={status === 'sending' || undefined}
                    aria-busy={status === 'sending' || undefined}
                  >
                    {status === 'sending' ? 'Sending…' : 'Send message'}
                    <span className="cd-arrow" aria-hidden="true">
                      →
                    </span>
                  </button>
                  <p className="cd-alt">
                    Prefer email? <a href={mailtoFor(fields)}>{CONTACT_EMAIL}</a>
                  </p>
                </div>

                <p className="cd-note">
                  Your details are used only to reply to you. Nothing is stored on this site.
                </p>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )

  return createPortal(drawer, document.body)
}
