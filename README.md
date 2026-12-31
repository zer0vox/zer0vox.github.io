# greenhueblues

Portfolio site for greenhueblues — a personal creative practice based in Kathmandu.
React + Vite, deployed to GitHub Pages at **[greenhueblues.me](https://greenhueblues.me)**.

## Brand identity

The established identity is **The Continuum**. See [BRAND.md](BRAND.md) for the
canonical SVGs, usage rules and `npm run build:brand` asset generation.

## Running it

### PostHog analytics

Create a PostHog project and copy its **project API key** (the public `phc_…`
token, not a personal API key). In GitHub repository Settings → Secrets and
variables → Actions → Variables, add `VITE_POSTHOG_KEY` and `VITE_POSTHOG_HOST`.
Use `https://us.i.posthog.com` for US Cloud or `https://eu.i.posthog.com` for
EU Cloud. The GitHub Pages workflow includes these values in the next build.
For a local production preview, set them in `.env.local` before running
`npm run build` and `npm run preview`. Development mode does not send events.

Only route pageviews are explicitly captured. Autocapture, session recording,
surveys and feature flag requests are disabled. PostHog's browser SDK stores
visitor/session identifiers and sends standard browser and referrer properties.
Review any applicable privacy disclosure and consent requirements before launch.
Without the token, the site makes no PostHog requests.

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
npm run build:earth-maps      # About hero globe maps from NASA GIBS (VIIRS, 2025-09-27)
npm run build:hero-orbit      # About hero picture: the ISS photo's sky with the globe baked in
npm run build:spacecraft      # public/models/spacecraft.glb from the STL master in models-src/
npm run render:spacecraft-poster  # the spacecraft's resting stills, one per hero layout
npm run generate:stack-marks  # About Stack marks as inline SVG, into src/features/about/stackMarks.js
npm run optimize:images       # WebP copies of the raster masters, written beside them
npm run optimize:models       # geometry pass over public/models (see MODELS.md)
npm run check:trophy          # asserts the procedural DAAI trophy's geometry is well formed
```

`render:poster` and `render:blackhole` need a GPU that `npx vgpu doctor` reports
healthy. The poster, image and size scripts need `ffmpeg` on PATH.
The About hero's sources are not in git: `models-src/` is gitignored and holds
the spacecraft's STL master, the ISS photograph and the GIBS tiles. Each script's
header names the exact file or URL; `build:earth-maps` downloads its tiles on
the first run, so it needs a network once. Run them in order (`build:earth-maps`,
then `build:hero-orbit`, then `render:spacecraft-poster`): the picture bakes the
globe from the maps, and the stills are placed over the picture. The last two
render in headless Chromium through Playwright, with `sharp` for the WebP.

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
- **`/about`** the southern Milky Way from the International Space Station, the
  real Earth below as a giant dome that turns once every three and a half
  minutes (the clouds of the photograph's own day), and the spacecraft, which
  the scroll sends away into the stars. The globe and the ship share one
  three.js canvas, drawn only while the hero is on screen; the picture already
  has the globe in it at the angle the live one starts from, and is all that
  reduced motion, Save-Data, weak devices and no WebGL2 get. Then the portrait
  and story (over a strip of the same horizon), the Stack list and the
  Experience timeline with its 3D chapter models (see [MODELS.md](MODELS.md)),
  each credited under the model while its chapter is on. It ends at the footer.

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
      AboutHero.jsx         pinned hero: the picture, the standfirst, the scroll clock
      hero/                 the live layer: SpacecraftLayer.jsx (stills, gating,
                            spin clock), shipScene.js (one renderer: ship + globe),
                            globe.js (ray-traced Earth), shipLayout.js (cuts,
                            lens, ship paths, globe placement)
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
    contact/                contact drawer, validation, Worker endpoint
    scroll/                 Lenis handle
    ui/                     loader, reveal, page lock, social links
  assets/                   imagery, black hole posters, moon maps, About hero cuts
                            and Earth maps
public/
  CNAME                     custom domain for GitHub Pages
  favicon.svg               The Continuum symbol (approved SVG)
  favicon-16.png, favicon-32.png  PNG fallback for browsers without SVG icons
  apple-touch-icon.png      iOS home-screen icon (180x180)
  greenhueblues.png         legacy square preview: The Continuum symbol
  fonts/                    self-hosted woff2 files, declared in src/app/index.css
  models/                   chapter GLBs and the About spacecraft (see MODELS.md)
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
- **About sky** (`src/assets/about/hero-orbit-*.webp`, `story-airglow-*.webp`):
  NASA photograph [iss073e0830977](https://images.nasa.gov/details/iss073e0830977),
  taken from the International Space Station on 27 September 2025. Image
  courtesy of the Earth Science and Remote Sensing Unit, NASA Johnson Space
  Center. NASA imagery is not under copyright unless noted, and the record notes
  none. The 17.8 MB original stays in `models-src/`; `scripts/build-hero-orbit.mjs`
  records the download URL and every adjustment of the grade.
- **About Earth** (`src/assets/about/earth-map-{6144,4096}.webp`): VIIRS on
  NOAA-20, Corrected Reflectance (True Color), the daily mosaic for 27 September
  2025 (the photograph's own day), from NASA's Global Imagery Browse Services
  (GIBS, part of EOSDIS; the imagery behind
  [NASA Worldview](https://worldview.earthdata.nasa.gov)), layer
  `VIIRS_NOAA20_CorrectedReflectance_TrueColor`. Turned to one grey and cut to
  the latitudes the hero can show; nothing painted in or taken out (the light
  streaks over some oceans are sunglint). `scripts/build-earth-maps.mjs` records
  the request.
- **About spacecraft** (`public/models/spacecraft.glb`): built by
  `scripts/build-spacecraft.mjs` from the STL master
  `models-src/Futuristic_Spacecraft_Model.stl` (not in git). Its source and
  licence are not recorded yet; see [MODELS.md](MODELS.md).
- **Stack marks** (`src/features/about/stackMarks.js`): simple-icons (CC0) where it
  has the brand, otherwise Iconify sets: CoreUI Brands (CC0), Devicon Plain (MIT)
  and Web3 Icons Branded (MIT). The generated header records each mark's package,
  version and licence. Brand names and logos are trademarks of their owners.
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

The build generates a service worker from scripts/asset-worker.js. It caches
content-addressed assets as they are requested. HTML, contact submissions and
unversioned public files use the browser's normal network and HTTP cache.
A new worker waits for existing tabs to close before replacing the old one.

After a build, run node scripts/check-ui.mjs to check navigation, reduced
motion, the WebGL fallback and repeat-visit caching in Chromium.

The contact Worker is not part of this deploy. It ships on its own with
`npx wrangler deploy` from `workers/contact`.
