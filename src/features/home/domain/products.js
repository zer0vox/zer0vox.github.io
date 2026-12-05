// The products on the home page's carousel, in the order it turns through
// them. Copy comes from the portfolio (sumip1.is-a.dev) and the repos'
// READMEs; edit it here, not in the components.
//
//   name    the card's title and the caption's heading
//   kind    one line: what it is
//   body    two sentences at most: what it does, in the product's own terms
//   stack   the main tools, in the order they matter
//   repo    where the code lives
//   logo    the product's own mark (src/assets/products): white or full
//           colour, for the dark card and caption; `pixel` keeps pixel art
//           crisp when it is scaled
//   card    the face domain/productCards.js paints for the carousel, in the
//           Warp Carousel's card layout: a two-line title (top left, one line per entry), one
//           real number with its unit, a footer line, the motif under the
//           number ('wave', 'slider' or 'ring', with its labels), and the
//           colour family (FAMILIES in productCards.js: mesh, numeral, glow)

import kurtenMark from '../../../assets/products/kurten-mark.svg'
import ylaceMark from '../../../assets/products/ylace-mark.svg'
import tokenPup from '../../../assets/products/token-pup.png'
import tokenPupMoods from '../../../assets/products/token-pup-moods.png'

export const PRODUCTS = [
  {
    id: 'kurten',
    name: 'Kurten',
    kind: 'E-commerce for limited clothing drops',
    body:
      'Storefront and staff admin for a clothing brand’s seasonal drops: eSewa checkout verified on the server, stock per size that cannot oversell, and Lemons, a Gemini shop assistant that answers only from the store’s own data.',
    stack: ['Next.js', 'Payload CMS', 'PostgreSQL', 'eSewa', 'Gemini API'],
    repo: 'https://github.com/zer0vox/kurten',
    // The store's own logo: the monogram over a Smith chart (kurten/store/src/app/icon.svg).
    logo: { src: kurtenMark },
    card: {
      title: ['Kurten', 'stock hold at checkout'],
      value: '15',
      unit: 'min',
      footer: 'Oversell-proof, per size',
      detail: 'wave',
      family: 'magenta',
    },
  },
  {
    id: 'ylace',
    name: 'YLACE',
    kind: 'RF lab antenna design studio',
    body:
      'Sizes Yagi-Uda, rhombic, vee, log-periodic and parabolic dish antennas for a target frequency, then renders a live 3D model, an SVG blueprint and a cut list, all computed in the browser.',
    stack: ['React', 'TypeScript', 'Three.js', 'Vite'],
    repo: 'https://github.com/zer0vox/YLACE',
    // The app ships no logo; this one was drawn for the site: the Y as a vee
    // antenna, with its beam in the app's signal blue.
    logo: { src: ylaceMark },
    card: {
      title: ['YLACE', 'antenna families'],
      value: '5',
      footer: 'Computed in the browser',
      detail: 'slider',
      labels: ['Yagi-Uda', 'Dish'],
      knob: 0.25,
      family: 'blue',
    },
  },
  {
    id: 'token-pup',
    name: 'Token Pup',
    kind: 'A desktop pet that tracks your Claude usage',
    body:
      'A pixel-art German Shepherd for the Windows desktop whose mood follows how much Claude usage you have left: a full bowl means a happy pup, an empty one a sleepy pup.',
    stack: ['Electron', 'TypeScript', 'Vitest'],
    repo: 'https://github.com/zer0vox/ctt',
    // The app's own icon (ctt/build/icon.png), and its seven mood faces in the
    // README's order, Ecstatic to Sniffing (ctt/scripts/preview-out/design).
    logo: { src: tokenPup, pixel: true },
    card: {
      title: ['Token Pup', 'pixel-art desktop pet'],
      value: '7',
      unit: 'moods',
      footer: 'Tracks your Claude usage',
      detail: 'ring',
      family: 'sun',
      strip: { src: tokenPupMoods, count: 7 },
    },
  },
]

