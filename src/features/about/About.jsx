import { useEffect } from 'react'
import { SiteNav, SiteFooter } from '../shell/SiteChrome'
import AboutHero from './AboutHero'
import ExperienceTimeline from './ExperienceTimeline'
import PortraitSlab from './PortraitSlab.jsx'
import { STACK_MARKS as marks } from './stackMarks.js'
import './About.css'

// Ported from the "About.dc.html" file in the greenhueblues Claude Design
// project. One piece of that design is intentionally not here: the
// Three.js/GLTF "logo story" scroll-section for the MandaapX building model
// (new dependency, separate brand, deferred on purpose). The mountain hero
// is real (see the note in AboutHero.jsx for what's placeholder vs. ported),
// and Meet the man and the Stack marquee are ported close to verbatim,
// restyled onto this site's own tokens. The page has no contact band of its
// own: Home's finale (/#contact) is the one contact section.

// The stack as the logo row from the source design. The marks are generated
// into stackMarks.js from icon packages (scripts/generate-stack-marks.mjs; the
// sources and licences are in its header) and drawn inline in the text colour,
// so the row makes no requests of its own.
const STACK = [
  { name: 'React', mark: marks.react },
  { name: 'Astro', mark: marks.astro },
  { name: 'Python', mark: marks.python },
  { name: 'C', mark: marks.c },
  { name: 'C++', mark: marks.cplusplus },
  { name: 'MATLAB', mark: marks.matlab },
  { name: 'MongoDB', mark: marks.mongodb },
  { name: 'Ethereum', mark: marks.ethereum },
  { name: 'Remix IDE', mark: marks.remix },
  { name: 'MetaMask', mark: marks.metamask },
  { name: 'Flutter', mark: marks.flutter },
  { name: 'Express', mark: marks.express },
  { name: 'Node', mark: marks.nodedotjs },
  { name: 'Proteus', mark: marks.proteus },
  { name: 'Salesforce', mark: marks.salesforce },
  { name: 'Photoshop', mark: marks.photoshop },
  { name: 'Illustrator', mark: marks.illustrator },
]

export default function About() {
  useEffect(() => {
    const previous = document.title
    document.title = 'About | greenhueblues'
    return () => {
      document.title = previous
    }
  }, [])

  // Doubled so the -50% keyframe loops seamlessly.
  const marquee = [...STACK, ...STACK]

  return (
    <div className="about-page">
      <SiteNav />

      <main id="main">

      <AboutHero />

      <section className="meet wrap" id="meet">
        <div className="meet-cols">
          <PortraitSlab />
          <div className="meet-body">
            <p className="meet-lead">
              I&apos;m a tech enthusiast who loves to build, whether that means
              writing code, designing systems, or turning an idea into something
              real.
            </p>
            <p>
              Outside of tech, I&apos;m drawn to art, music, and most forms of
              creative expression. I also love meeting people and hearing their
              stories. I believe everyone has something unique about them, and
              there&apos;s always something to learn from another person.
            </p>
            <p>
              I believe in trying things, making mistakes, learning, and moving
              on. Don&apos;t be afraid to get it wrong, and don&apos;t waste time
              making excuses for it.
            </p>
            <div className="meet-credit">
              <div className="meet-credit-name">Sumip Chaudhary</div>
              <div className="meet-credit-role">Vision for greenhueblues</div>
            </div>
          </div>
        </div>
      </section>

      <section className="about-story wrap" id="about-story">
        <div className="about-story-cols">
          <p className="about-story-head">Green keeps me grounded. Blue keeps me limitless.</p>
          <div className="about-story-body">
            <p>
              Green is nature: hiking trails, the animals I stop to watch, fields and trees I
              can&apos;t walk past without noticing. It&apos;s the part of me that stays grounded.
            </p>
            <p>
              Blue has two stories. One is the joke people make when they meet me: that I look
              like a fairly serious, maybe even a little sad, guy. The real one is the sea and
              the ocean, which is what actually moves me: that pull toward feeling limitless.
            </p>
            <p className="about-story-pull">
              Where green meets blue is where my thoughts actually resonate. That&apos;s
              greenhueblues.
            </p>
            <p>
              It&apos;s not a company. Not yet. That&apos;s a later-in-life plan. For now
              it&apos;s simply the name I put on the work.
            </p>
          </div>
        </div>
      </section>

      <section className="stack wrap" id="stack">
        <div className="stack-mask">
          <div className="stack-track" aria-hidden="true">
            {marquee.map(({ name, mark }, i) => (
              <span className="stack-item" key={`${name}-${i}`}>
                <svg className="stack-logo" viewBox={mark.viewBox}>
                  <path d={mark.d} fill="currentColor" fillRule={mark.fillRule} />
                </svg>
                <span className="stack-name">{name}</span>
              </span>
            ))}
          </div>
          {/* The marquee is decorative and duplicated; this is the real list. */}
          <ul className="visually-hidden">
            {STACK.map(({ name }) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      </section>

      <ExperienceTimeline />

      </main>
      <SiteFooter />
    </div>
  )
}
