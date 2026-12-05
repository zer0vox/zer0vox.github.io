// The short note back to the visitor: the message arrived, a reply will come.
// It repeats nothing they wrote (no message, no subject; the first name only
// when it is plainly a name), so the form cannot be used to put a stranger's
// words in someone else's inbox.

import { heading, layout, link, paragraph } from './layout.js'
import { firstName } from './util.js'

const SITE = 'https://greenhueblues.me'

/** { subject, text, html } for a normalised, validated message. */
export function acknowledgement(fields) {
  const name = firstName(fields.name)
  const subject = 'Thanks for your message'
  const title = name ? `Thanks, ${name}.` : 'Thanks for your message.'
  const lines = [
    'Your message arrived safely, and I’ll reply to this address soon.',
    'If you think of anything to add, just reply to this email.',
  ]
  const footer =
    'You received this because this email address was entered in the contact form on greenhueblues.me. If that wasn’t you, you can safely ignore it.'

  const text = [title, '', ...lines.flatMap((line) => [line, '']), 'greenhueblues', SITE, '', '--', footer].join('\n')

  const html = layout({
    title: subject,
    preheader: lines[0],
    content: [
      heading(title),
      paragraph(lines[0]),
      paragraph(lines[1]),
      paragraph(`greenhueblues<br>${link(SITE, 'greenhueblues.me')}`, { mute: true, last: true }),
    ].join('\n'),
    footer: footer.replace('greenhueblues.me', link(SITE, 'greenhueblues.me')),
  })

  return { subject, text, html }
}
