// One definition, three call sites: the home CTA, the Philosophy closing line
// and the About closing line. It previously lived as a literal in each of them,
// which is how all three ended up pointing at an address that was never set up.
export const CONTACT_EMAIL = 'greenhueblues@gmail.com'

// A default subject so a message arrives already sorted, and so the reader is
// not staring at an empty compose window deciding how to open. Encoded because
// a raw space in a mailto is not valid in every client.
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Working together')}`

// Where the contact drawer posts: the Worker in workers/contact, which sends
// the message through Resend (the key never comes near the browser). Paste
// its URL here once it is deployed (`npx wrangler deploy` prints it), or set
// VITE_CONTACT_ENDPOINT in .env.local to point the dev server at
// `wrangler dev`. While it is empty the form still works: Send opens the
// visitor's mail app with the message already written.
const DEPLOYED_ENDPOINT = 'https://greenhueblues-contact.greenhueblues.workers.dev/'
export const CONTACT_ENDPOINT = import.meta.env.VITE_CONTACT_ENDPOINT || DEPLOYED_ENDPOINT
