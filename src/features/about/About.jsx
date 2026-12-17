import { useEffect, useRef } from 'react'
import { useNearViewport } from '../../shared/ui/useNearViewport.js'
import { SiteNav, SiteFooter } from '../shell/SiteChrome'
import AboutHero from './AboutHero'
import ExperienceTimeline from './ExperienceTimeline'
import PortraitSlab from './PortraitSlab.jsx'
import { STACK_MARKS as marks } from './stackMarks.js'
import airglow1600 from '../../assets/about/story-airglow-1600.webp'
import airglow2560 from '../../assets/about/story-airglow-2560.webp'
import './About.css'

// Ported from the "About.dc.html" file in the greenhueblues Claude Design
// project. One piece of that design is intentionally not here: the
// Three.js/GLTF "logo story" scroll-section for the MandaapX building model
// (new dependency, separate brand, deferred on purpose). The hero is the
// Milky Way from a NASA photograph over a turning globe of the real Earth,
// with the spacecraft leaving (see AboutHero.jsx and hero/), and Meet the man
// and the Stack list are ported close to verbatim,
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
  const meetRef = useRef(null)
  const [nearBio] = useNearViewport(meetRef, 0.85)

  useEffect(() => {
    const previous = document.title
    document.title = 'About | greenhueblues'
    return () => {
      document.title = previous
    }
  }, [])


  return (
    <div className="about-page">
      <SiteNav />

      <main id="main">

      <AboutHero />

      <section className="meet wrap" id="meet" ref={meetRef}>
        <div className="meet-cols">
          {nearBio ? <PortraitSlab /> : <div className="meet-portrait" aria-hidden="true" />}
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
        {/* The section's horizon: the crest of the hero's Earth and its
            airglow line, where the green meets the dark. It has its own room
            under the copy and never sits behind text. */}
        <div className="about-story-horizon" aria-hidden="true">
          {nearBio && <img
            src={airglow1600}
            srcSet={`${airglow1600} 1600w, ${airglow2560} 2560w`}
            sizes="100vw"
            alt=""
            loading="lazy"
            decoding="async"
          />}
        </div>
        <p className="about-story-credit">
          Stars: International Space Station photograph{' '}
          <a href="https://images.nasa.gov/details/iss073e0830977" target="_blank" rel="noreferrer noopener">
            iss073e0830977
          </a>
          , image courtesy of the Earth Science and Remote Sensing Unit, NASA Johnson Space Center. Earth: VIIRS on
          NOAA-20, 27 September 2025, the same day, from{' '}
          <a href="https://worldview.earthdata.nasa.gov" target="_blank" rel="noreferrer noopener">
            NASA Worldview
          </a>
          .
        </p>
      </section>

      <section className="stack wrap" id="stack">
        <ul className="stack-track">
          {STACK.map(({ name, mark }) => (
            <li className="stack-item" key={name}>
              <svg className="stack-logo" viewBox={mark.viewBox} aria-hidden="true">
                <path d={mark.d} fill="currentColor" fillRule={mark.fillRule} />
              </svg>
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </section>

      <ExperienceTimeline />

      </main>
      <SiteFooter />
    </div>
  )
}
