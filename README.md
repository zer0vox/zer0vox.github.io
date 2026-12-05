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

## Layout

Three routes (`/`, `/philosophy`, `/about`). Hash links (`#work`, `#contact`) are
in-page anchors, scrolled by Lenis. Features do not import each other; the app
shell composes them, and shared code is the only thing they both reach for.

```
src/
  main.jsx                  bootstrap
  app/                      router, scroll lifecycle, global styles
  features/
    home/                   landing scene, carousel, black-hole renderer
    about/                  about page, experience timeline, chapter models
    philosophy/             philosophy page
    shell/                  nav, footer, menu
  shared/                   scroll, contact, loader, reveal
  assets/                   imagery
public/
  CNAME                     custom domain for GitHub Pages
  favicon.svg               golden-spiral tab icon (PHI construction)
  favicon-16.png, favicon-32.png  PNG fallback for browsers without SVG icons
  apple-touch-icon.png      iOS home-screen icon (180x180)
  greenhueblues.png         the wordmark: social share image
```

Design tokens (colour, type, spacing, easing) live in `:root` at the top of
[`src/app/index.css`](src/app/index.css). `--sans` is Inter, `--mono` is Fragment Mono,
`--script` is Caveat, all loaded from Google Fonts.

## Deploying

Push to `master`. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
builds the site and publishes `dist/` to GitHub Pages; the custom domain comes from
`public/CNAME`. Nothing else is needed — the repo is a user site served at the domain
root, so Vite's default `base: '/'` is correct.
