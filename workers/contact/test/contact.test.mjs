// The Worker end to end in Node, with Resend's API stubbed out: nothing here
// sends a real email. Run with `npm test` in workers/contact.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import worker, { ContactLimiter, RATE } from '../src/index.js'

const SITE = 'https://greenhueblues.me'
let sent
let resendReply

beforeEach(() => {
  sent = []
  resendReply = () => Response.json({ id: 'test-email-id' })
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.resend\.com\/emails/)
    sent.push({ body: JSON.parse(init.body), headers: new Headers(init.headers) })
    return resendReply()
  }
})

// A Durable Object namespace with real ContactLimiter instances on in-memory storage.
function limiterNamespace() {
  const objects = new Map()
  const memory = () => {
    const data = new Map()
    return {
      get: async (k) => data.get(k),
      put: async (k, v) => void data.set(k, v),
      setAlarm: async () => {},
      deleteAll: async () => void data.clear(),
    }
  }
  return {
    idFromName: (name) => name,
    get(id) {
      if (!objects.has(id)) objects.set(id, new ContactLimiter({ storage: memory() }))
      const object = objects.get(id)
      // As in Cloudflare: the object receives a Request.
      return { fetch: (url, init) => object.fetch(new Request(url, init)) }
    },
  }
}

const env = (extra = {}) => ({
  RESEND_API_KEY: 're_test_not_a_real_key',
  CONTACT_TO_EMAIL: 'greenhueblues@gmail.com',
  CONTACT_FROM_EMAIL: 'hello@greenhueblues.me',
  ALLOWED_ORIGINS: `${SITE},http://127.0.0.1:5180`,
  CONTACT_LIMITER: limiterNamespace(),
  ...extra,
})

const post = (body, { origin = SITE, ip = '203.0.113.7', type = 'application/json' } = {}) =>
  new Request('https://greenhueblues-contact.example.workers.dev/', {
    method: 'POST',
    headers: { 'Content-Type': type, 'CF-Connecting-IP': ip, ...(origin ? { Origin: origin } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const good = {
  name: 'Test Visitor',
  email: 'visitor@example.com',
  subject: 'A small project',
  message: 'Hello!\nThis is a test <b>message</b> & more.',
  website: '',
  id: 'c0ffee00-1234-4abc-9def-000000000001',
}

test('sends one email with the right from, to, reply-to and subject', async () => {
  const res = await worker.fetch(post(good), env())
  assert.equal(res.status, 200)
  // ACK_ENABLED is off in env(), so this is the message alone.
  assert.deepEqual(await res.json(), { ok: true, ack: false })
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE)
  assert.equal(sent.length, 1)
  const { body, headers } = sent[0]
  assert.equal(body.from, 'Contact Form <hello@greenhueblues.me>')
  assert.deepEqual(body.to, ['greenhueblues@gmail.com'])
  assert.equal(body.reply_to, 'visitor@example.com')
  assert.equal(body.subject, '[Contact Us] A small project — Test Visitor')
  assert.match(body.text, /Name: Test Visitor/)
  assert.match(body.text, /Sent: .*UTC/)
  assert.match(body.text, /This is a test <b>message<\/b> & more\./)
  // The HTML template: the heading, the address as a link, the message escaped.
  assert.match(body.html, /<h1[^>]*>New message from Test Visitor<\/h1>/)
  assert.match(body.html, /href="mailto:visitor@example\.com"/)
  assert.match(body.html, /This is a test &lt;b&gt;message&lt;\/b&gt; &amp; more\./)
  assert.doesNotMatch(body.html, /<b>message<\/b>/)
  assert.equal(headers.get('Idempotency-Key'), `contact-${good.id}`)
  assert.equal(headers.get('Authorization'), 'Bearer re_test_not_a_real_key')
})

test('no subject falls back to "New message"', async () => {
  await worker.fetch(post({ ...good, subject: '   ' }), env())
  assert.equal(sent[0].body.subject, '[Contact Us] New message — Test Visitor')
})

test('line breaks cannot reach the subject line', async () => {
  await worker.fetch(post({ ...good, name: 'Eve\r\nBcc: x@example.com', subject: 'Hi\nthere' }), env())
  assert.equal(sent[0].body.subject, '[Contact Us] Hi there — Eve Bcc: x@example.com')
})

test('rejects a missing name, a bad email, an empty or over-long message', async () => {
  for (const [patch, field] of [
    [{ name: '' }, 'name'],
    [{ email: 'not-an-email' }, 'email'],
    [{ email: '' }, 'email'],
    [{ message: '   ' }, 'message'],
    [{ message: 'x'.repeat(5001) }, 'message'],
  ]) {
    const res = await worker.fetch(post({ ...good, ...patch }), env())
    assert.equal(res.status, 400, field)
    const data = await res.json()
    assert.equal(data.error, 'invalid')
    assert.ok(data.fields[field], `${field} error`)
  }
  assert.equal(sent.length, 0)
})

test('accepts a message of exactly 5000 characters', async () => {
  const res = await worker.fetch(post({ ...good, message: 'x'.repeat(5000) }), env())
  assert.equal(res.status, 200)
})

test('the honeypot is told it worked, and nothing is sent', async () => {
  const res = await worker.fetch(post({ ...good, website: 'https://spam.example' }), env())
  assert.equal(res.status, 200)
  assert.equal(sent.length, 0)
})

test('five per sender per ten minutes, then 429 with Retry-After', async () => {
  const e = env()
  for (let i = 0; i < RATE.limit; i++) assert.equal((await worker.fetch(post(good), e)).status, 200)
  const res = await worker.fetch(post(good), e)
  assert.equal(res.status, 429)
  const data = await res.json()
  assert.equal(data.error, 'rate_limited')
  assert.ok(data.retryAfter > 0 && data.retryAfter <= 600)
  assert.equal(res.headers.get('Retry-After'), String(data.retryAfter))
  // Another sender is unaffected.
  assert.equal((await worker.fetch(post(good, { ip: '198.51.100.9' }), e)).status, 200)
  assert.equal(sent.length, RATE.limit + 1)
})

test('a browser on another site is refused; curl with no Origin is not', async () => {
  const res = await worker.fetch(post(good, { origin: 'https://evil.example' }), env())
  assert.equal(res.status, 403)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null)
  assert.equal((await worker.fetch(post(good, { origin: null }), env())).status, 200)
})

test('CORS preflight from the site', async () => {
  const res = await worker.fetch(
    new Request('https://x.workers.dev/', { method: 'OPTIONS', headers: { Origin: SITE } }),
    env(),
  )
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE)
  assert.match(res.headers.get('Access-Control-Allow-Methods'), /POST/)
})

test('a Resend failure is a 502 with no detail passed on', async () => {
  resendReply = () =>
    Response.json({ name: 'validation_error', message: 'secret detail', statusCode: 422 }, { status: 422 })
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args.join(' '))
  try {
    const res = await worker.fetch(post(good), env())
    assert.equal(res.status, 502)
    const text = await res.text()
    assert.equal(text, JSON.stringify({ ok: false, error: 'send_failed' }))
    // The log names the error but carries nothing the visitor typed.
    assert.ok(errors.length)
    assert.ok(errors.every((line) => !line.includes('visitor@example.com') && !line.includes('Test Visitor')))
  } finally {
    console.error = original
  }
})

test('missing configuration is a 500, not a crash', async () => {
  const res = await worker.fetch(post(good), env({ RESEND_API_KEY: '' }))
  assert.equal(res.status, 500)
  assert.equal((await res.json()).error, 'not_configured')
})

// --- The acknowledgement -----------------------------------------------------

const withAck = (extra) => env({ ACK_ENABLED: 'true', ...extra })

test('with ACK_ENABLED the visitor gets a short acknowledgement after the message', async () => {
  const res = await worker.fetch(post(good), withAck())
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true, ack: true })
  assert.equal(sent.length, 2)
  // The message to the inbox goes first.
  assert.deepEqual(sent[0].body.to, ['greenhueblues@gmail.com'])
  const { body, headers } = sent[1]
  assert.equal(body.from, 'greenhueblues <hello@greenhueblues.me>')
  assert.deepEqual(body.to, ['visitor@example.com'])
  // Replies reach the inbox, not the send-only address.
  assert.equal(body.reply_to, 'greenhueblues@gmail.com')
  assert.equal(body.subject, 'Thanks for your message')
  assert.match(body.text, /^Thanks, Test\./)
  assert.match(body.html, /<h1[^>]*>Thanks, Test\.<\/h1>/)
  assert.equal(headers.get('Idempotency-Key'), `ack-${good.id}`)
})

test('the acknowledgement repeats nothing the visitor wrote', async () => {
  const spam = { ...good, subject: 'Cheap pills at spam.example', message: 'Visit https://spam.example now' }
  await worker.fetch(post(spam), withAck())
  const { body } = sent[1]
  for (const part of [body.subject, body.text, body.html]) {
    assert.doesNotMatch(part, /spam\.example|Cheap pills/)
  }
})

test('a name that is not plainly a name is not used in the greeting', async () => {
  await worker.fetch(post({ ...good, name: 'https://spam.example Bob', email: 'a@example.com' }), withAck())
  assert.match(sent[1].body.text, /^Thanks for your message\./)
  assert.doesNotMatch(sent[1].body.html, /spam\.example/)
})

test('one acknowledgement per address per day, whoever sends', async () => {
  const e = withAck()
  assert.equal((await (await worker.fetch(post(good), e)).json()).ack, true)
  // Another sender, the same address: the message still goes, the note does not.
  const res = await worker.fetch(post(good, { ip: '198.51.100.20' }), e)
  assert.deepEqual(await res.json(), { ok: true, ack: false })
  // Case does not make it a new address.
  const upper = await worker.fetch(post({ ...good, email: 'Visitor@Example.com' }, { ip: '198.51.100.21' }), e)
  assert.equal((await upper.json()).ack, false)
  assert.equal(sent.length, 4)
})

test('a refused acknowledgement does not fail the message', async () => {
  let call = 0
  resendReply = () =>
    ++call === 1 ? Response.json({ id: 'ok' }) : Response.json({ name: 'validation_error', statusCode: 422 }, { status: 422 })
  const original = console.error
  console.error = () => {}
  try {
    const res = await worker.fetch(post(good), withAck())
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true, ack: false })
  } finally {
    console.error = original
  }
})

test('no acknowledgement when the message itself fails', async () => {
  resendReply = () => Response.json({ name: 'internal_server_error', statusCode: 500 }, { status: 500 })
  const original = console.error
  console.error = () => {}
  try {
    const res = await worker.fetch(post(good), withAck())
    assert.equal(res.status, 502)
    assert.equal(sent.length, 1)
  } finally {
    console.error = original
  }
})

test('not JSON, not POST, too large', async () => {
  assert.equal((await worker.fetch(post('name=x', { type: 'application/x-www-form-urlencoded' }), env())).status, 415)
  assert.equal((await worker.fetch(new Request('https://x.workers.dev/'), env())).status, 405)
  assert.equal((await worker.fetch(post({ ...good, message: 'x'.repeat(40000) }), env())).status, 413)
  assert.equal(sent.length, 0)
})
