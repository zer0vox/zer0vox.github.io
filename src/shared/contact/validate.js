// The contact form's rules, in one place: the drawer checks a message with
// these before sending it, and the Worker (workers/contact) checks it again
// with the same code before anything reaches Resend. Plain JS with no imports,
// so both the browser bundle and the Worker bundle can take it as it is.

export const LIMITS = { name: 100, email: 254, subject: 150, message: 5000 }

// Deliberately loose: one @, something on each side, a dot in the domain, no
// spaces or angle brackets. Anything stricter turns away real addresses.
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/

// Control characters other than tab and newline, which only a paste from
// somewhere odd (or a script) puts in a form.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

const line = (value) =>
  String(value ?? '')
    .replace(CONTROL, '')
    // A single-line field never carries a line break (the subject and name go
    // into an email subject line).
    .replace(/[\r\n\t]+/g, ' ')
    .trim()

/** The fields as they will be sent: strings, trimmed, cleaned. */
export function normalise(input = {}) {
  return {
    name: line(input.name),
    email: line(input.email),
    subject: line(input.subject),
    message: String(input.message ?? '')
      .replace(CONTROL, '')
      .replace(/\r\n?/g, '\n')
      .trim(),
  }
}

/**
 * What is wrong with a normalised message, as { field: sentence }. Empty when
 * it can be sent. The sentences are shown under the fields as they are.
 */
export function validate(fields) {
  const errors = {}
  if (!fields.name) errors.name = 'Please add your name.'
  else if (fields.name.length > LIMITS.name) errors.name = `Please keep your name under ${LIMITS.name} characters.`

  if (!fields.email) errors.email = 'Please add your email so I can reply.'
  else if (fields.email.length > LIMITS.email || !EMAIL.test(fields.email))
    errors.email = "That email address doesn't look quite right."

  if (fields.subject.length > LIMITS.subject)
    errors.subject = `Please keep the subject under ${LIMITS.subject} characters.`

  if (!fields.message) errors.message = 'Please write a message.'
  else if (fields.message.length > LIMITS.message)
    errors.message = `Please keep your message under ${LIMITS.message.toLocaleString('en-GB')} characters.`

  return errors
}
