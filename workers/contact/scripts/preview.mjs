// Renders both emails with sample data into .preview/ (git-ignored), to open
// in a browser while working on the templates. Sends nothing.
//   npm run preview
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { acknowledgement } from '../templates/acknowledgement.js'
import { notification } from '../templates/notification.js'

const sample = {
  name: 'Sam Rivera',
  email: 'sam@example.com',
  subject: 'A small project',
  message:
    'Hi! I came across your work and wondered if you take on small projects.\n\nI have a half-formed idea for a site and would love to talk it through.',
}

const out = new URL('../.preview/', import.meta.url)
await mkdir(out, { recursive: true })
for (const [name, email] of [
  ['notification', notification(sample, new Date())],
  ['acknowledgement', acknowledgement(sample)],
]) {
  await writeFile(new URL(`${name}.html`, out), email.html)
  await writeFile(new URL(`${name}.txt`, out), `Subject: ${email.subject}\n\n${email.text}\n`)
  console.log(`${email.subject}\n  ${fileURLToPath(new URL(`${name}.html`, out))}`)
}
