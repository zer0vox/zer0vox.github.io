// The message itself, sent to the site's inbox (CONTACT_TO_EMAIL) with the
// visitor as Reply-To, so pressing Reply answers them directly.

import { details, heading, layout, link, paragraph, quote } from './layout.js'
import { escape, firstName, sentAt } from './util.js'

/** { subject, text, html } for a normalised, validated message. */
export function notification(fields, date) {
  const subject = `[Contact Us] ${fields.subject || 'New message'} — ${fields.name}`
  const when = sentAt(date)
  const who = firstName(fields.name) || 'them'

  const text = [
    'New message from the contact form on greenhueblues.me',
    '',
    `Name: ${fields.name}`,
    `Email: ${fields.email}`,
    `Subject: ${fields.subject || '(none)'}`,
    `Sent: ${when}`,
    '',
    'Message:',
    fields.message,
    '',
    `Reply to this email to answer ${who} directly.`,
  ].join('\n')

  const html = layout({
    title: subject,
    // The inbox preview shows the start of the message itself.
    preheader: fields.message.replace(/\s+/g, ' ').slice(0, 140),
    content: [
      heading(`New message from ${fields.name}`),
      details([
        ['Email', link(`mailto:${fields.email}`, fields.email)],
        ['Subject', escape(fields.subject || '(none)')],
        ['Sent', escape(when)],
      ]),
      quote(fields.message),
      paragraph(`Reply to this email to answer ${escape(who)} directly.`, { mute: true, last: true }),
    ].join('\n'),
    footer: `Sent from the contact form on ${link('https://greenhueblues.me', 'greenhueblues.me')}.`,
  })

  return { subject, text, html }
}
