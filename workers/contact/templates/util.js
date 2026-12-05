// Small helpers shared by the email templates.

/** Escapes text for HTML, attributes included. Everything a visitor typed goes through this. */
export const escape = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/** "5 December 2026 at 15:20 Kathmandu time (2026-12-05 09:35 UTC)". */
export function sentAt(date) {
  const utc = `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
  try {
    const kathmandu = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu',
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(date)
    return `${kathmandu} Kathmandu time (${utc})`
  } catch {
    return utc
  }
}

/**
 * The first name, only if it is plainly a name: letters, apostrophes,
 * hyphens. Anything else (a link, an address, a sentence) gives '', so an
 * email to a visitor never carries text a stranger chose.
 */
export function firstName(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? ''
  return /^\p{L}[\p{L}\p{M}'’-]{0,29}$/u.test(first) ? first : ''
}
