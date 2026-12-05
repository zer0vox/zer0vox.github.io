import { CONTACT_EMAIL, CONTACT_MAILTO } from '../../shared/contact/contact.js'
import { openContact } from '../../shared/contact/openContact.js'

// The home page's contact screen: the black hole's climax. The frame holds
// while the disk lights under the title (the home scene scrubs that, and the
// button's underline with it, through --line), so nothing here animates on its
// own. It is only words: the light around them is the render behind the page.
// The button opens the contact drawer; the address stays underneath for anyone
// who would rather write from their own mail. The other pages keep ContactCta.
export default function HomeFinale() {
  return (
    <section className="finale" id="contact" data-scroll-offset="0.45" aria-labelledby="finale-title">
      <div className="finale-frame">
        <h2 className="finale-title" id="finale-title">
          Let&apos;s work together.
        </h2>
        <div className="finale-reach">
          <p className="finale-lede">
            A project, a question, or a half-formed idea that needs somewhere to go.
          </p>
          <button
            type="button"
            className="finale-mail"
            aria-haspopup="dialog"
            onClick={(event) => openContact({ returnFocus: event.currentTarget })}
          >
            Start a conversation
            <span className="finale-mail-arrow" aria-hidden="true">
              →
            </span>
          </button>
          <p className="finale-alt">
            or write to <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>
          </p>
        </div>
      </div>
    </section>
  )
}
