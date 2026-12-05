// The shared shell of every email, and the few pieces the templates are built
// from. Email HTML is its own dialect: tables for layout, styles inline (many
// clients drop <style>), nothing that needs a script or a web font. The <style>
// block only adds extras for clients that read it: dark mode and narrow screens.
//
// The look follows the site: a quiet warm paper ground, one white card with a
// hairline edge, a serif heading (Georgia standing in for Zodiak, which mail
// clients cannot load) and a plain sans body. In dark mode it turns to the
// site's own ink (#050506) and ivory (#ecebe6).

import { escape } from './util.js'

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const SERIF = "Georgia,'Times New Roman',Times,serif"

const C = {
  paper: '#f4f3ef',
  card: '#ffffff',
  edge: '#e4e2dc',
  ink: '#111111',
  mute: '#5f5e5a',
  faint: '#8a8984',
  quote: '#f7f6f2',
}

/**
 * A whole email. `content` and `footer` are HTML built from the pieces below;
 * `title` and `preheader` are plain text.
 */
export function layout({ title, preheader, content, footer }) {
  // Pads the inbox preview so the body's first words do not trail in after
  // the preheader.
  const spacer = '&#847;&zwnj;&nbsp;'.repeat(60)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(title)}</title>
<style>
  body { margin: 0; padding: 0; width: 100% !important; -webkit-text-size-adjust: 100%; }
  table { border-collapse: collapse; }
  a { color: inherit; }
  @media (max-width: 620px) {
    .gh-pad { padding: 24px 12px !important; }
    .gh-card { padding: 30px 24px 28px !important; }
    .gh-h1 { font-size: 26px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .gh-bg { background: #050506 !important; }
    .gh-card { background: #0f1012 !important; border-color: #26272b !important; }
    .gh-ink, .gh-ink a { color: #ecebe6 !important; }
    .gh-mute { color: #b3b2ad !important; }
    .gh-faint, .gh-faint a { color: #85847f !important; }
    .gh-rule { border-color: #26272b !important; }
    .gh-quote { background: #16171a !important; border-color: #3a3b40 !important; color: #ecebe6 !important; }
  }
</style>
</head>
<body class="gh-bg" style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;">${escape(preheader)}${spacer}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="gh-bg" style="background:${C.paper};">
<tr><td align="center" class="gh-pad" style="padding:40px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;border-collapse:separate;">
<tr><td class="gh-ink" style="padding:0 4px 18px;font:600 15px/1.2 ${SANS};letter-spacing:-0.01em;color:${C.ink};">
<a href="https://greenhueblues.me" style="color:${C.ink};text-decoration:none;">greenhueblues</a>
</td></tr>
<tr><td class="gh-card" style="background:${C.card};border:1px solid ${C.edge};border-radius:16px;padding:40px 40px 36px;">
${content}
</td></tr>
<tr><td class="gh-faint" style="padding:20px 4px 0;font:12px/1.6 ${SANS};color:${C.faint};">
${footer}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

/** The serif heading at the top of the card. Plain text in. */
export const heading = (text) =>
  `<h1 class="gh-ink gh-h1" style="margin:0 0 20px;font:400 30px/1.15 ${SERIF};letter-spacing:-0.01em;color:${C.ink};">${escape(text)}</h1>`

/** A paragraph. HTML in: escape anything typed before passing it. */
export const paragraph = (html, { mute = false, last = false } = {}) =>
  `<p class="${mute ? 'gh-mute' : 'gh-ink'}" style="margin:0 0 ${last ? 0 : 16}px;font:15px/1.6 ${SANS};color:${mute ? C.mute : C.ink};">${html}</p>`

/** Label and value rows divided by hairlines. Values are HTML: escape them first. */
export const details = (rows) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
${rows
  .map(
    ([label, value]) =>
      `<tr>
<td class="gh-mute gh-rule" valign="top" width="88" style="padding:10px 12px 10px 0;border-top:1px solid ${C.edge};font:13px/1.5 ${SANS};color:${C.mute};">${escape(label)}</td>
<td class="gh-ink gh-rule" valign="top" style="padding:10px 0;border-top:1px solid ${C.edge};font:14px/1.5 ${SANS};color:${C.ink};word-break:break-word;">${value}</td>
</tr>`,
  )
  .join('\n')}
</table>`

/** A block of someone's own words, line breaks kept. Plain text in. */
export const quote = (text) =>
  `<div class="gh-quote" style="margin:0 0 24px;padding:18px 20px;background:${C.quote};border-left:2px solid ${C.edge};border-radius:4px;font:15px/1.6 ${SANS};color:${C.ink};white-space:pre-wrap;word-break:break-word;">${escape(text)}</div>`

/** A link styled as the site does: underlined, the same colour as the text. */
export const link = (href, text) =>
  `<a href="${escape(href)}" style="color:inherit;text-decoration:underline;text-underline-offset:2px;">${escape(text)}</a>`
