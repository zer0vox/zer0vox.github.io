// The greenhueblues.me contact form's sender. The site is static (GitHub
// Pages, public repo), so the Resend key cannot live in the page: the drawer
// posts here, and this Worker checks the message and sends it through Resend
// to the inbox in CONTACT_TO_EMAIL, with Reply-To set to the visitor. Once
// that has gone, it sends the visitor a short acknowledgement (ACK_ENABLED),
// at most one per address a day. Nothing is stored and nothing a visitor typed
// is logged.
//
//   POST /   { name, email, subject?, message, website?, id? }  JSON
//     200 { ok: true, ack }                        ack: the visitor was sent a confirmation
//     400 { ok: false, error: 'invalid', fields: { name?, email?, subject?, message? } }
//     403 { ok: false, error: 'forbidden' }        a browser origin not on the list
//     413 { ok: false, error: 'too_large' }
//     415 { ok: false, error: 'unsupported' }      not JSON
//     429 { ok: false, error: 'rate_limited', retryAfter }  seconds
//     500 { ok: false, error: 'not_configured' }   a secret or variable missing
//     502 { ok: false, error: 'send_failed' }      Resend refused or was unreachable
//
// Secrets and variables (wrangler.toml, `wrangler secret put`):
//   RESEND_API_KEY      secret, never in a file that is committed
//   CONTACT_TO_EMAIL    where messages go
//   CONTACT_FROM_EMAIL  a sender on the domain verified in Resend
//   ALLOWED_ORIGINS     comma-separated sites allowed to post from a browser
//   ACK_ENABLED         "true" sends visitors an acknowledgement; anything else turns it off
//   CONTACT_LIMITER     Durable Object binding: 5 messages per sender per 10 minutes,
//                       1 acknowledgement per email address per day

import { Resend } from 'resend'
import { LIMITS, normalise, validate } from '../../../src/shared/contact/validate.js'
import { acknowledgement } from '../templates/acknowledgement.js'
import { notification } from '../templates/notification.js'

export const RATE = { limit: 5, windowMs: 10 * 60 * 1000 }
// One acknowledgement per address per day. The form takes any address, so
// without this it could be pointed at a stranger's inbox again and again.
export const ACK_RATE = { limit: 1, windowMs: 24 * 60 * 60 * 1000 }
// The whole JSON body: every field at its limit, with room for escaping.
const MAX_BODY = 4 * (LIMITS.name + LIMITS.email + LIMITS.subject + LIMITS.message) + 1024
const ID = /^[A-Za-z0-9-]{8,64}$/

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const allowed = allowedOrigin(origin, env)
    const cors = corsHeaders(allowed)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: allowed || !origin ? 204 : 403, headers: cors })
    }
    if (request.method !== 'POST') {
      return json({ ok: false, error: 'method_not_allowed' }, 405, { ...cors, Allow: 'POST, OPTIONS' })
    }
    // A browser on another site. Requests with no Origin at all (curl, a
    // server) are let through: the origin check is about other web pages
    // borrowing this form, and the rate limit covers everything else.
    if (origin && !allowed) return json({ ok: false, error: 'forbidden' }, 403, cors)

    if (!env.RESEND_API_KEY || !env.CONTACT_TO_EMAIL || !env.CONTACT_FROM_EMAIL) {
      console.error('contact: missing RESEND_API_KEY, CONTACT_TO_EMAIL or CONTACT_FROM_EMAIL')
      return json({ ok: false, error: 'not_configured' }, 500, cors)
    }

    if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
      return json({ ok: false, error: 'unsupported' }, 415, cors)
    }
    const declared = Number(request.headers.get('Content-Length') ?? 0)
    if (declared > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413, cors)
    const raw = await request.text()
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413, cors)

    let body
    try {
      body = JSON.parse(raw)
    } catch {
      return json({ ok: false, error: 'invalid', fields: {} }, 400, cors)
    }
    if (!body || typeof body !== 'object') return json({ ok: false, error: 'invalid', fields: {} }, 400, cors)

    // The honeypot: a field people never see, so only a bot fills it. It is
    // told the message went, and nothing is sent.
    if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true }, 200, cors)

    const limited = await rateLimit(request, env)
    if (limited) {
      return json({ ok: false, error: 'rate_limited', retryAfter: limited }, 429, {
        ...cors,
        'Retry-After': String(limited),
      })
    }

    const fields = normalise(body)
    const errors = validate(fields)
    if (Object.keys(errors).length) return json({ ok: false, error: 'invalid', fields: errors }, 400, cors)

    const { subject, text, html } = notification(fields, new Date())
    const resend = new Resend(env.RESEND_API_KEY)
    const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : null
    try {
      const { error } = await resend.emails.send(
        {
          from: `Contact Form <${env.CONTACT_FROM_EMAIL}>`,
          to: [env.CONTACT_TO_EMAIL],
          replyTo: fields.email,
          subject,
          text,
          html,
        },
        // The drawer sends one id per message and keeps it through retries, so
        // a retry after a lost response cannot deliver the message twice.
        id ? { idempotencyKey: `contact-${id}` } : undefined,
      )
      if (error) {
        // The error's kind and status only: never the message or the sender.
        console.error('contact: resend refused', error.name, error.statusCode)
        return json({ ok: false, error: 'send_failed' }, 502, cors)
      }
    } catch (error) {
      console.error('contact: resend unreachable', error?.name)
      return json({ ok: false, error: 'send_failed' }, 502, cors)
    }

    // Only once the message itself has gone: never confirm one that did not.
    const ack = await acknowledge(resend, fields, env, id)
    return json({ ok: true, ack }, 200, cors)
  },
}

/**
 * The note back to the visitor. Its failure is not the visitor's problem: the
 * message reached the inbox, so this only reports whether the note went too.
 */
async function acknowledge(resend, fields, env, id) {
  if (env.ACK_ENABLED !== 'true') return false
  // Keyed on the address, not the sender: that is what protects a stranger.
  // A limiter fault counts as limited here, since sending is the risk.
  if ((await hit(env, `ack:${fields.email.toLowerCase()}`, ACK_RATE)) !== 0) return false

  const { subject, text, html } = acknowledgement(fields)
  try {
    const { error } = await resend.emails.send(
      {
        from: `greenhueblues <${env.CONTACT_FROM_EMAIL}>`,
        to: [fields.email],
        // The sending address does not receive mail; replies go to the inbox.
        replyTo: env.CONTACT_TO_EMAIL,
        subject,
        text,
        html,
      },
      id ? { idempotencyKey: `ack-${id}` } : undefined,
    )
    if (error) {
      console.error('contact: acknowledgement refused', error.name, error.statusCode)
      return false
    }
    return true
  } catch (error) {
    console.error('contact: acknowledgement unreachable', error?.name)
    return false
  }
}

/** Five messages per sender (IP) per ten minutes. Returns seconds to wait, or 0. */
async function rateLimit(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const wait = await hit(env, `ip:${ip}`, RATE)
  // A limiter fault should not take the form down with it.
  return wait > 0 ? wait : 0
}

/**
 * Counts one use of `name` against `rule`, as a sliding window in a Durable
 * Object (Cloudflare's rate-limit binding only counts over 10 or 60 seconds).
 * The name is hashed, so no IP or email address is ever stored, and the object
 * deletes its timestamps once the window has passed. Returns the seconds to
 * wait, 0 if allowed, or -1 if the limiter failed. Without the binding (a
 * local test) nothing is limited.
 */
async function hit(env, name, rule) {
  if (!env.CONTACT_LIMITER) return 0
  const key = await sha256(`greenhueblues-contact:${name}`)
  const stub = env.CONTACT_LIMITER.get(env.CONTACT_LIMITER.idFromName(key))
  try {
    const res = await stub.fetch(`https://limiter/hit?limit=${rule.limit}&window=${rule.windowMs}`, {
      method: 'POST',
    })
    const { retryAfter } = await res.json()
    return retryAfter || 0
  } catch {
    return -1
  }
}

/** One key's recent uses: timestamps only, gone once they expire. */
export class ContactLimiter {
  constructor(state) {
    this.storage = state.storage
  }

  async fetch(request) {
    const params = new URL(request?.url ?? 'https://limiter/').searchParams
    const limit = Number(params.get('limit')) || RATE.limit
    const windowMs = Number(params.get('window')) || RATE.windowMs
    const now = Date.now()
    const recent = ((await this.storage.get('hits')) ?? []).filter((t) => now - t < windowMs)
    if (recent.length >= limit) {
      await this.storage.put('hits', recent)
      const retryAfter = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000))
      return Response.json({ retryAfter })
    }
    recent.push(now)
    await this.storage.put('hits', recent)
    await this.storage.setAlarm(now + windowMs)
    return Response.json({ retryAfter: 0 })
  }

  async alarm() {
    await this.storage.deleteAll()
  }
}

function allowedOrigin(origin, env) {
  if (!origin) return null
  const list = String(env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  return list.includes(origin) ? origin : null
}

function corsHeaders(origin) {
  const headers = { Vary: 'Origin' }
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'Content-Type'
    headers['Access-Control-Max-Age'] = '86400'
  }
  return headers
}

function json(data, status, headers) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
