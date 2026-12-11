// The social profiles.
//
// Previously this lived inside SiteChrome.jsx, where the nav and the footer both
// reached for it. The nav no longer carries these at all — three profile links
// competing with three routes is noise in a bar that has to survive a 360px
// screen — so they appear as words in the footer and the menu drawer. One list,
// so the two can never disagree.
//
// `label` is what the footer shows; `name` is what a screen reader announces,
// because a link whose entire accessible name is "X" says nothing on its own.
//
// rel="me" states that the profile at the other end belongs to the same person
// as this site — the convention identity consumers read to confirm the link is
// reciprocal. It is also what the stylesheet matches on. noopener/noreferrer are
// the usual hardening for target="_blank": without noopener the opened page gets
// a handle on this window.

const SOCIAL_LINKS = [
  { label: 'X', name: 'greenhueblues on X', href: 'https://x.com/sumip780' },
  { label: 'Instagram', name: 'greenhueblues on Instagram', href: 'https://www.instagram.com/mipxyz____/' },
  { label: 'LinkedIn', name: 'Sumip Chaudhary on LinkedIn', href: 'https://www.linkedin.com/in/sumip-chaudhary/' },
  { label: 'GitHub', name: 'zer0vox on GitHub', href: 'https://www.github.com/zer0vox' }
]

function SocialAnchor({ link, className, children }) {
  return (
    <a
      key={link.label}
      className={className}
      href={link.href}
      aria-label={link.name}
      target="_blank"
      rel="me noopener noreferrer"
    >
      {children}
    </a>
  )
}

// Footer: words, in the column with the other link lists.
export function SocialTextLinks() {
  return SOCIAL_LINKS.map((link) => (
    <SocialAnchor key={link.label} link={link}>
      {link.label}
    </SocialAnchor>
  ))
}
