# greenhueblues

Portfolio site for greenhueblues — a personal creative practice based in Kathmandu.
React + Vite, deployed to GitHub Pages at **[greenhueblues.me](https://greenhueblues.me)**.

## Running it

```bash
npm install
npm run dev      # vite dev server
npm run build    # production build into dist/
npm run preview  # serve the built output
npm run lint     # eslint
```

On `/about`, `?tune` opens a dev-only Tweakpane panel for the hero's numbers
(`useHeroTuner.js`); it never reaches a production build. The black hole's look
lives in `src/features/home/blackhole/settings.js`.

### Asset scripts

Generated files are committed, so none of these run during `build`. Re-run the
one that owns a file after changing its inputs, and look at the page before
committing the output.

```bash
npm run render:poster         # re-render the black hole posters from the live shaders, then size them
npm run render:blackhole      # one headless black hole render, for tuning (-- --w 1920 --h 1080 --out hero.png)
npm run size:posters          # srcset copies of the posters (render:poster already runs it)
npm run build:hero-layers     # About hero alpenglow layer from the master photo and the skyline
npm run generate:stack-marks  # About Stack marks as inline SVG, into src/features/about/stackMarks.js
npm run optimize:images       # WebP copies of the raster masters, written beside them
npm run optimize:models       # geometry pass over public/models (see MODELS.md)
npm run check:trophy          # asserts the procedural DAAI trophy's geometry is well formed
node scripts/build-bright-stars.mjs  # rebuilds src/shared/sky/brightStars.js from the Yale BSC5
```

`render:poster` and `render:blackhole` need a GPU that `npx vgpu doctor` reports
healthy. The poster, image and size scripts need `ffmpeg` on PATH.
`build:hero-layers` uses `sharp`, a direct devDependency. `build-bright-stars`
downloads the catalogue from CDS's CfA VizieR mirror first, then CDS itself,
then the Harvard copy, so it needs a network.

## Layout

Three routes (`/`, `/philosophy`, `/about`). Hash links (`#work`, `#contact`) are
in-page anchors, scrolled by Lenis. Features do not import each other; the app
shell composes them, and shared code is the only thing they both reach for.

- **`/`** the black hole: a WebGPU render (vgpu) held as a fixed, page-long layer
  that the scroll moves through three camera stations, with baked posters standing
  in before WebGPU is up or where it is missing. Then the product carousel
  (`#work`), the about teaser and the finale (`#contact`).
- **`/philosophy`** opens on a night photograph, a figure in silhouette over the
  valley's lights, with a blueprint reading of it revealed under the cursor.
  Then one real moon that turns through its phases as the page scrolls, the six
  stages of the dial, and a sparse seeded starfield behind the page. It ends at
  the footer.
- **`/about`** a photograph of the Annapurna range at golden hour that scroll
  takes into night: the alpenglow holds on the peaks, then the stars actually
  above Nepal at the visitor's moment come out behind the ridgeline. Then the
  portrait and story, the Stack marquee and the Experience timeline with its 3D
  chapter models (see [MODELS.md](MODELS.md)), each credited under the model
  while its chapter is on. It ends at the footer.

Home's finale is the site's only contact section. The footer's Contact link goes
to `/#contact`; the finale's button and the menu's Contact open one drawer
(`src/shared/contact/`) over the current page, which posts to the Worker in
`workers/contact`.

```
src/
  main.jsx                  bootstrap
  app/                      router, scroll lifecycle, global styles and @font-face
  features/
    home/                   landing scene, carousel, finale
      blackhole/            WebGPU black hole: pipeline, WGSL shaders, settings, posters
    about/                  about page, portrait, experience timeline
      AboutHero.jsx         photo hero: alpenglow, night masked to the real skyline
      heroSky.js            the night's SVG layers, in the photo's 1600x1200 frame
      useRealStars.js       draws the real star field once the hero photo is in
      stackMarks.js         Stack marks, generated (do not edit by hand)
      domain/               experience chapters and their models' credits
      models/               chapter model loader, procedural DAAI trophy
    philosophy/             philosophy page: photo hero, blueprint torch, dial
      Moon.jsx              the moon component; loads three.js and the maps when idle
      moonRender.js         three.js moon on NASA maps, Lommel-Seeliger shading
      moonPhase.js          how much of the disc a phase lights, for the glow
      sky.js                seeded static starfield
    shell/                  nav, footer, menu drawer
  shared/
    sky/                    the real sky over Nepal (realSky.js) and its star catalogue
                            (brightStars.js, generated)
    contact/                contact drawer, validation, Worker endpoint
    scroll/                 Lenis handle
    ui/                     loader, reveal, page lock, social links
  assets/                   imagery, black hole posters, moon maps, hero skyline
public/
  CNAME                     custom domain for GitHub Pages
  favicon.svg               golden-spiral tab icon (PHI construction)
  favicon-16.png, favicon-32.png  PNG fallback for browsers without SVG icons
  apple-touch-icon.png      iOS home-screen icon (180x180)
  greenhueblues.png         the wordmark: social share image
  fonts/                    self-hosted woff2 files, declared in src/app/index.css
  models/                   chapter GLBs (see MODELS.md)
scripts/                    asset builders (see Asset scripts)
workers/contact/            contact Worker, deployed on its own (see Deploying)
```

Design tokens (colour, type, spacing, easing) live in `:root` at the top of
[`src/app/index.css`](src/app/index.css). Ivory `--fg` on `--bg` (#050506), with
the two hues the name is made of, one job each: `--blue` is the way through
(links, focus, labels that name things) and `--green` is where you are (current
page, active stage). `--mist` is the display colour over the heroes. Tints come from the
`-rgb` triplets (`rgba(var(--fg-rgb), .x)`), not loose `rgba()` values.

`--sans` is Geist, `--display-font` is Zodiak at 300, `--mono` is Fragment Mono and
`--devanagari` is Noto Sans Devanagari, subset to the ten digits the site sets.
All of them are self-hosted from `public/fonts` and declared with `@font-face` at
the top of `index.css`, so the site makes no third-party font request. Zodiak is
preloaded in `index.html` because the hero headline is set in it.

## Data, marks and credits

- **Moon surface** (`src/assets/philosophy/moon/`): NASA Scientific Visualization
  Studio's CGI Moon Kit, public domain. The LRO camera's colour mosaic and the LOLA
  height map, downscaled to 1k and 512 px WebP. Credit NASA's Scientific
  Visualization Studio.
- **Stars** (`src/shared/sky/brightStars.js`): the Yale Bright Star Catalogue,
  5th revised edition (Hoffleit & Warren 1991), CDS catalogue V/50 via VizieR. Its
  ReadMe states no licence; CDS asks that the catalogue and CDS be credited. The
  file's header records the source URL, the columns read and the cuts applied.
  Positions are turned to the local sky by
  [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT).
- **Stack marks** (`src/features/about/stackMarks.js`): simple-icons (CC0) where it
  has the brand, otherwise Iconify sets: CoreUI Brands (CC0), Devicon Plain (MIT)
  and Web3 Icons Branded (MIT). The generated header records each mark's package,
  version and licence. Brand names and logos are trademarks of their owners.
- **About skyline** (`src/assets/about/hero-skyline.json`): traced from the hero
  photograph, with a SegFormer ADE20K segmentation (run through transformers.js)
  as a coarse sky prior and a per-column refinement at full resolution. That
  tooling lives outside the repo, and no model or weights ship with the site: only
  the traced points do. `scripts/build-hero-layers.mjs` describes the format.
- **3D models**: see [MODELS.md](MODELS.md). The circuit board ("Asus Z170-P
  Motherboard" by Lassi Kaukonen) and the radio ("Military Radio" by ForaMon) are
  both CC BY 4.0, and each is credited on the About page under its own chapter.
- **Fonts**: Zodiak (Indian Type Foundry, via Fontshare), Geist, Fragment Mono and
  Noto Sans Devanagari (the last three SIL Open Font License).

## Deploying

Push to `master`. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
builds the site and publishes `dist/` to GitHub Pages; the custom domain comes from
`public/CNAME`. Nothing else is needed — the repo is a user site served at the domain
root, so Vite's default `base: '/'` is correct.

The build (plugins in [`vite.config.js`](vite.config.js)) also inlines the entry
CSS, moves the app's scripts ahead of the poster preloads, and writes
`philosophy.html` and `philosophy/index.html` (and the same for `about`) with each
route's own title (`Philosophy | greenhueblues`, the same title the page sets
once it mounts) and share metadata, plus a `404.html` copy of the app,
`robots.txt` and `sitemap.xml`.

The contact Worker is not part of this deploy. It ships on its own with
`npx wrangler deploy` from `workers/contact`.
