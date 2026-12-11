# Design System: greenhueblues

> Hand this file to Claude Code. It is the single source of truth for the site's
> visual language. When building or editing UI, match these tokens and patterns
> exactly. Do **not** introduce new colors, fonts, spacing values, or radii that
> aren't defined here. Extend the system on purpose, not by accident.

The canonical token definitions live in [`src/app/index.css`](src/app/index.css) under `:root`.
This document explains how to *use* them. If the two ever disagree, `index.css` wins:
update this doc to match.

Where things live:

| What | Where |
|---|---|
| Site tokens, fonts, nav bar, shared hero, footer, loader | `src/app/index.css` |
| Menu button and drawer | `src/features/shell/RevealMenu.css` / `RevealMenu.jsx` |
| Contact form drawer | `src/shared/contact/ContactDrawer.css` / `ContactDrawer.jsx` |
| Home (black hole, scoped palette, the contact finale) | `src/features/home/Home.css`, `BlackHoleHero.css`, `WarpCarousel.css`, `HomeFinale.jsx` |
| Philosophy (night photograph and blueprint torch, real moon) | `src/features/philosophy/Philosophy.css`, `Moon.jsx`, `moonRender.js`, `moonPhase.js` |
| About (real skyline and stars) | `src/features/about/About.css`, `AboutHero.jsx`, `heroSky.js`, `useRealStars.js` |
| Real sky data | `src/shared/sky/realSky.js`, `brightStars.js` |
| Reveal hooks and eases | `src/shared/ui/reveal.js` |
| Self-hosted fonts | `public/fonts/` (Zodiak is also preloaded in `index.html`) |

There is no Tailwind. Styling is plain CSS per feature, reading the `:root` tokens.

---

## 1. Design principles

The aesthetic is **dark, quiet, editorial, physically real**. Keep these in mind:

- **Home is the design reference.** Every page takes its hero markup, type and
  restraint from Home. If a pattern isn't on Home, it needs a reason to exist.
- **Ivory on near-black.** `--fg` ivory ink on `--bg` `#050506`. The name is the
  palette: blue and green each have exactly one job (section 2).
- **No template furniture.** No eyebrows above headings, no labelled rule rows
  ("(01) MEET THE MAN ------ KATHMANDU"), no hero side strips (registration marks,
  vertical labels, colour bars). A section that needs a name gets a real display heading.
- **One clean movement per element.** No staggered word rises, no parallax entrance
  choreography, no contents animating separately from their container.
- **Real things are real.** The moon, the sky, a skyline, a logo: real data and
  established libraries, never hand-drawn stand-ins (section 10).
- **Motion is a whisper.** Slow easing, `prefers-reduced-motion` respected everywhere.

---

## 2. Color

Defined as CSS variables in `:root` of `src/app/index.css`. **Always reference the
variable, never the raw hex.**

| Token | Value | Use for |
|---|---|---|
| `--bg` | `#050506` | Page ground. Mirrored in `index.html` (`theme-color`, boot screen): change both together |
| `--bg-rgb` | `5, 5, 6` | Ground tints: `rgba(var(--bg-rgb), .x)` |
| `--surface` | `#0f1012` | Raised panels: the menu drawer, the contact drawer |
| `--fg` | `#ecebe6` | Ivory ink. Primary text (the disk's white, not screen white) |
| `--fg-rgb` | `236, 235, 230` | Every ink tint: lines, glass, hover fills |
| `--fg-mute` | `rgba(var(--fg-rgb), 0.7)` | Secondary text, ledes, controls on busy grounds |
| `--fg-dim` | `rgba(var(--fg-rgb), 0.52)` | Tertiary text: captions, meta, labels |
| `--line` | `rgba(var(--fg-rgb), 0.15)` | Hairline borders and dividers |
| `--blue` | `#5fa8e0` | **Action**: links, focus rings, labels that name things |
| `--blue-rgb` | `95, 168, 224` | Blue tints and glows |
| `--green` | `#8fc58a` | **You are here**: current page, active stage, active year |
| `--green-rgb` | `143, 197, 138` | Green tints and glows |
| `--mist` | `#bcd5e6` | Hero display titles (ivory with a third of the blue in it) |
| `--teal-rgb` | `119, 183, 181` | Blends that cross from blue to green |
| `--accent` | `var(--blue)` | Alias used by focus rings and About's mono labels (`.xp-card-period`, `.meet-credit-role`) |
| `--accent-green` | `var(--green)` | Alias for green |

**Rules**
- **Blue = the way through.** Links, focus, labels that name things.
- **Green = where you are.** The current-page dot in the menu (`.rnav-link[aria-current="page"]`),
  the active stage on the Philosophy dial (`.ph-lens-mark.is-on`, `.ph-num-hot`), the
  active About year (`.xp-rail-btn.is-on`). Never use green for an action.
- **Mist** is for hero display titles only, because full blue would read as a link.
- **Tints come from the rgb triplets**, never loose values: write `rgba(var(--fg-rgb), .14)`,
  not `rgba(255,255,255,.14)` or `rgba(13,13,13,.5)`.
- Selection is `rgba(var(--blue-rgb), 0.38)` under `--fg`; caret and `accent-color` are `--blue`.
- Glows and chrome (the loader blob and its halo, the About backdrop) stay in the
  blue to teal to green range. No violet, magenta, maroon or periwinkle; the old
  `#a8c7ff` periwinkle accent is gone.
- The only filled button off the blue moments is ivory (`.cd-send`, section 7).

### Home's scoped palette
Home overrides the tokens on `.home` (in `src/features/home/Home.css`, not `:root`)
so the page matches the black-hole render: black ground (`--bg: #000`), ivory ink,
a warm mist title (`--mist: #e8e1d5`), and champagne (`--champagne: #e3d2b5`, also
`--accent` there) which only ever appears as light: an edge, an underline, a focus
ring. **No blue, teal or green on Home.** Don't move these into `:root`, and don't
retint Home to the site palette.

The contact form's error colour is local to the drawer: `--cd-alert-rgb: 242, 139, 125`
(soft coral). Don't reuse it elsewhere.

---

## 3. Typography

One workhorse, one display voice, one mono. All self-hosted from `public/fonts`
via `@font-face` in `index.css`; no Google Fonts or CDN requests.

| Var | Family | Role |
|---|---|---|
| `--sans` | **Geist** (300, 400, 500, 700) | Everything by default: UI, body, controls, wordmark |
| `--display-font` | **Zodiak** variable, used at `--display-weight: 300` | Headlines: hero titles, section display, drawer links, Home's finale, footer word |
| `--mono` | **Fragment Mono** (400, italic) | Small label voice: footer column heads, counters, the loader caption, model credits |
| `--devanagari` | **Noto Sans Devanagari** (digits only) | The ten Devanagari digits, nothing else |

Stacks (copy exactly):
- `--sans: "Geist", -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
- `--display-font: "Zodiak", Georgia, "Times New Roman", serif`
- `--mono: "Fragment Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace`

### Type scale

| Var | Value | Use |
|---|---|---|
| `--hero-size` | `clamp(22px, 2.8vw, 40px)` | Hero `h1` on every page (deliberately *not* huge) |
| `--display` | `clamp(40px, 5vw, 70px)` | Section display (e.g. carousel titles) |
| `--huge` | `clamp(44px, 7.2vw, 112px)` | Defined; currently unused |
| `--body` | `1.125rem` | Base body size |

Other recurring sizes (hardcoded where used): wordmark `28px` (22 under 810, 17 under
480, 15 under 360); drawer links `clamp(36px, 3.3vw, 52px)`; footer word
`clamp(64px, 11.5vw, 176px)`; small labels `13–14px`.

### Weights & tracking
- **Display** (Zodiak): `font-weight: var(--display-weight)` (300), `font-optical-sizing: auto`.
  `letter-spacing: var(--display-tracking)` (`-0.022em`) for big moments (hero, statement,
  drawer links); `var(--display-tracking-sm)` (`-0.012em`) for mid-size display
  where hairlines need room. The footer word uses `-0.03em`. Don't pull tracking harder:
  the serifs start to touch.
- **Hero `h1`**: display font, `--hero-size`, `line-height: 1.05`, `color: var(--mist)`,
  `max-width: 22ch` (none under 810), `text-wrap: balance`.
- **Wordmark**: Geist 700, `letter-spacing: -0.025em`, `line-height: 1`.
- **Body**: Geist 400, `line-height: 1.2` default, `1.5` for reading copy (`.ph-statement-body`, `max-width: 52ch`).
- Use `text-wrap: balance` on large headings.

---

## 4. Spacing & layout

| Var | Value | Meaning |
|---|---|---|
| `--max` | `1600px` | Max content width |
| `--pad-x` | `16px` | Horizontal page padding |
| `--nav-inset` | `28px` (`18px` under 810) | Nav capsule interior padding; matches its 28px corner |
| `--section-y` | `clamp(80px, 10vw, 160px)` (`clamp(56px, 10vw, 80px)` under 480) | Vertical rhythm between sections |

- Density modifiers: `[data-density="compact"]` sets `--section-y: clamp(56px, 7vw, 110px)`;
  `[data-density="airy"]` sets `clamp(120px, 14vw, 220px)`. Honor them on an ancestor.
- **Container:** `.wrap { max-width: var(--max); margin-inline: auto; padding-inline: var(--pad-x); }`.
  Full-bleed bands (`footer`) put the material edge to edge and apply the same
  max-width to an inner element (`.ftr-inner`) so text stays on the page grid.
- Heroes are `height: 100vh; height: 100svh;` (vh first as fallback). Never a hard
  `min-height` floor: it breaks landscape phones.
- Grid gaps cluster around `12, 16, 22, 24, 32`; fluid gaps use `clamp()`.
- Stacking: content `z-index: 1–2`, nav `50`, menu drawer `120`, contact drawer `130`,
  skip link `200`, route loader `300`.

---

## 5. Radii, borders, shadows

- **Radii:** `999px` for pills, capsules and the nav glass (`22px` under 480); `24px`
  drawers (`22px` on phones), with inner media concentric
  (`calc(var(--rnav-radius) - var(--rnav-pad))`); `50%` circular icon buttons;
  `8px` skip link. Form fields have no radius (underline only).
- **Borders:** hairline `1px solid var(--line)`. Drawers use `box-shadow: inset 0 0 0 1px rgba(var(--fg-rgb), 0.07)`
  instead of a border.
- **Glass:** nav capsule and small controls use `backdrop-filter: blur(...) saturate(...)`
  over an ink-tint gradient, with an `@supports not (backdrop-filter)` fallback to a tinted
  panel. No blur on scrims: it would resample the live WebGL hero every frame.
  The nav capsule's filter ends in `brightness(2.5) brightness(0.4)`: a brightness
  ceiling, not a dimmer. Anything darker than 40% passes through unchanged, and a pale
  photograph under the bar is held at a mid grey the ivory wordmark still reads
  against. Keep the pair together, in that order.
- **Shadows:** sparing. The nav capsule: inset ink rims plus `0 14px 38px rgba(0, 0, 0, 0.34)`.
  Avoid heavy box-shadows on flat UI.
- **Focus:** always visible. Site default `outline: 2px solid var(--accent); outline-offset: 3px;`
  on `:focus-visible`. Inside drawers the ring is ivory (`rgba(var(--fg-rgb), 0.85)`); on Home it is
  `1px solid var(--champagne)`. Never remove a focus outline without a replacement.

---

## 6. Motion

| Var | Value |
|---|---|
| `--ease` | `cubic-bezier(.2, .7, .2, 1)` |

**One clean movement per element.** Each thing that moves does one thing, once.
No staggered text, no parallax entrances, no contents animating separately from
their container, no spinning or scaling icons on entrance.

- Default transition: `.25s var(--ease)`. Hover feedback `.25–.4s`.
- **Drawers** (menu and contact) slide in from the right as one panel:
  GSAP, `xPercent: 106 -> 0`, `0.55s` in / `0.42s` out, ease
  `cubic-bezier(0.32, 0.72, 0, 1)` (CustomEase `M0,0 C0.32,0.72 0,1 1,1`), with a
  `0.4s` / `0.32s` scrim fade. Reduced motion: no slide, a `0.2s` fade in place.
- **Link hover:** `opacity: 0.7`, gated by `@media (hover: hover)` so it doesn't latch on iOS.
  In the drawer, pointing at one link quiets the others to `0.4`; words never move on hover.
- **Reveals:** use `useRevealOnMount` in `src/shared/ui/reveal.js` (GSAP; it lands on the
  final state when reduced motion is on). The nav's entrance is its one caller. Don't add
  framer-motion.
- **Smooth scroll:** Lenis, which bows out under reduced motion; `scroll-behavior: smooth`
  is gated to `no-preference`.
- **Ambient loops** (the loader blob) animate only compositor properties (`transform`,
  `rotate`, `scale`, `opacity`). Anything that keeps running while it is off screen (the
  black hole render, the carousel) stops when it leaves the viewport, via
  IntersectionObserver. Loader loop lengths are a φ series: `3.82s / 6.18s / 10s / 16.18s`.
- **Never animate text by changing its characters.** No scramble, decode or glyph flicker.
- **Always** guard decorative motion with `@media (prefers-reduced-motion: reduce)`:
  keep the material, drop the motion. Don't just hide the element.

Known exceptions, older than this rule: the Home hero title's two `.line` spans
rise once on load (`heroLineIn`, `1s`, delays `.05s` / `.20s`), and Philosophy
raises its statement lead and body separately, staggers the practice paragraphs
(`0.1`) and the dial copy (`0.07`). Don't copy these patterns to new elements.

---

## 7. Components (reference patterns)

Copy these patterns rather than reinventing.

### Hero (Home's markup, used by every page)
```html
<header class="hero" id="top">
  <div class="copy">
    <h1 id="heroTitle">
      <span class="line"><span class="inner">First line</span></span>
      <span class="line"><span class="inner">second line.</span></span>
    </h1>
    <span class="scroll"><span class="par">(</span>Scroll<span class="par">)</span></span>
  </div>
</header>
```
- Copy is bottom-anchored (`bottom: 36px`), on the `--max` grid, `1fr auto` columns
  (one column under 810). Title per section 3; the picture behind it is the page's own
  real render or photograph.
- Philosophy's `.ph-open-title` uses the same type values (display font, `--hero-size`,
  `--display-tracking`, `line-height: 1.05`, `--mist`, `22ch`, balance), bottom-anchored
  over the page's own picture: the night photograph (`hero-ridgeline.webp`), with its
  blueprint reading revealed under the cursor (the torch).
- Nothing else in a hero: no eyebrow, no side strip, no labelled rule.
- Known deviation: the About hero's `.hero-appear` line is set in mono italic near the top
  of the frame, not in Home's markup.

### Nav bar
- `nav.top`, `position: fixed`, `22px` vertical padding (`14px` under 480). Wordmark at one
  end, the Menu button at the other. Nothing else in the bar.
- Past the hero it gains `.is-glass`: a liquid-glass capsule on `::before`
  (blur 20px, saturate 180%, the brightness ceiling from section 5, lit inset rim) that
  fades in over `0.5s`. "The hero" is whatever matches `HERO_SELECTOR` in `SiteChrome.jsx`
  (`.hero`, `.ph-open`, `.hero-wrap`); a new page's hero must match it too. On Home the
  capsule is replaced by a plain top shade.

### Menu drawer (`RevealMenu`)
- Button: `.nav-menu`, a 44px glass circle with two rules; on hover the lower rule
  reaches full length. The word "Menu" is visually hidden.
- Drawer: narrow, anchored right, full height minus a `12px` gap (`8px` on phones),
  width `clamp(340px, 26vw, 460px)` (about 3 of 12 columns), `--surface` ink, `24px` corner.
  On phones it leaves a 48px strip of page to tap closed. Portalled into `<body>`.
- A picture per link wipes in from the bottom on hover (`clip-path`, `0.9s`); links in
  Zodiak; current page marked with a small green dot. Below `max-height: 560px` the picture
  goes and the links scroll.
- One slide in, one slide out (section 6). Scrim `rgba(0, 0, 0, 0.5)`, no blur.

### Contact drawer
Same family as the menu: right-anchored, same gap, corner, ink, close button and slide;
a little wider at `clamp(360px, 30vw, 480px)`.

### Button: primary (ivory pill)
```css
/* .cd-send */
display: inline-flex; align-items: center; gap: 10px;
min-height: 50px; padding: 0 24px; border: 0; border-radius: 999px;
background: var(--fg); color: var(--bg);
font-size: 15px; font-weight: 500;
/* :hover { background: #fff; } arrow nudges translateX(3px) */
```

### Button: quiet (text)
```css
/* .cd-quiet */
min-height: 44px; background: none; border: 0; color: var(--fg-mute); font-size: 14px;
text-decoration: underline; text-decoration-thickness: 1px;
text-underline-offset: 4px; text-decoration-color: rgba(var(--fg-rgb), 0.3);
```

### Icon button (glass circle)
`44px` square, `border-radius: 50%`, `1px solid rgba(var(--fg-rgb), 0.16)`,
`background: rgba(var(--fg-rgb), 0.06)`, `backdrop-filter: blur(12px) saturate(160%)`,
`color: var(--fg)`; hover raises the fill to `0.12` and the border to `0.26`, and the
button itself does not move. See `.nav-menu`. The drawers' close buttons (`.rnav-close`,
`.cd-close`) are the darker 48px variant that has to read over a photograph.

### Input (underline field)
```css
/* .cd-input */
padding: 8px 0 10px; border: 0; border-bottom: 1px solid rgba(var(--fg-rgb), 0.2);
border-radius: 0; background: transparent; color: var(--fg); font-size: 16px; /* no iOS zoom */
/* :hover  { border-bottom-color: rgba(var(--fg-rgb), 0.36); }
   :focus  { outline: none; border-bottom-color: var(--fg); box-shadow: 0 1px 0 0 var(--fg); } */
```
Labels above fields: `13px`, `--fg-dim`, sans (not mono caps).

### Contact (Home's finale, `#contact`)
The site's one contact section is Home's finale (`HomeFinale.jsx`), in Home's scoped
palette: only words over the black hole render. A Zodiak title, a lede, a "Start a
conversation" button set like an address (its champagne underline draws out with the
render's horizon) that opens the contact drawer, and the plain address under it for
anyone who would rather use their own mail. Philosophy and About have no contact band
and end at the footer; the footer's Contact link goes to `/#contact`, and the menu's
Contact opens the drawer over the current page. Don't add a contact band back to a page.

### Loader (`<LiquidLoader show label />`)
The one loading state on the site. Full-bleed `--bg` cover at `z-index: 300` with a
morphing chrome blob, the wordmark, and a mono caption naming what is loading.
- One material: near-black metal, blue to green specular pools under a
  `contrast(132%) saturate(118%)` grade, and a sea-blue halo. Don't give it another palette.
- The pre-React boot screen in `index.html` is a hand copy of it with the colours written
  out (`--blue-rgb` as `95, 168, 224`; wordmark and caption in the ivory `236, 235, 230`
  at `.7` and `.52`), because the tokens don't exist yet when it paints. Retune the two
  together so the boot screen hands over to the loader without a visible change.
- Enters with an interruptible `opacity` **transition** delayed `.14s`, never a keyframed
  fade, so a fast load never paints it.
- Used for the pre-React boot (a standalone copy lives inline in `index.html`), the route
  `Suspense` fallback in `App.jsx`, the About hero layers, and inline
  (`.ghb-loader--inline`) for the About experience model. Anything else that makes a
  visitor wait uses it too.

### Section heading
A real display heading in Zodiak, not a mono label above a rule. Counters, where the
sequence means something (carousel, method stages, experience years), use the
carousel's form `(01) / 06` in Fragment Mono.

### Footer
`footer` on `rgba(var(--bg-rgb), 0.7)` with a `--line` top rule; three link columns
(mono `13px` `--fg-dim` heads, 18px/500 links); the wordmark set in Zodiak at
`clamp(64px, 11.5vw, 176px)`.

---

## 8. Responsive breakpoints

Primary layout break is **810px** (hero copy to one column, nav inset shrinks,
footer to two columns, drawers go phone-width). Others in use: `900px` (About's Meet
columns and Experience stage, Philosophy's dial copy drops under the drum), `767px`
(Home), `700px` (About), `480px` (footer one column, smaller nav), `360px`, plus
`max-height: 560px` for short windows in the drawers.

A phone on its side gets its own query, `(orientation: landscape) and (max-height: 500px)`:
Home's finale starts its title under the nav and ends it above the black hole's upper
ring, with the rest of the copy under the lower ring. On About the hero line moves up
into the clear sky, and the Experience stage goes back to rail, model and card side by
side, all below the 88px nav (the card's notes are hidden there, but stay in the
screen-reader outline). `ExperienceScene.jsx` asks the
same query through `matchMedia` to aim its camera, and shares the `900px` break: change
the CSS and the scene together. Touch screens `701px` and wider
(`(hover: none) and (min-width: 701px)`) show the Stack names under each logo, since
there is no hover to reveal them.

Test at 360, 390, 480, 810 and 1280 and up, and in landscape on a phone (844x390).

---

## 9. Accessibility (non-negotiable)

- Visible `:focus-visible` rings (section 5); a mouse click leaves no ring.
- Honor `prefers-reduced-motion` everywhere (section 6).
- Skip link (`.skip-link`) to `main#main`.
- `.visually-hidden` for copy carried only by a canvas or transform-driven element.
- `--fg-dim` (52% ink) is for non-essential meta; it holds 4.5:1 for 13–14px text on the
  ground, not for primary reading copy. Quieted drawer links stay at `0.4` (3:1 at that size).
- Touch targets ≥ 44px under `@media (pointer: coarse)`, without changing the
  fine-pointer layout.
- Form fields at 16px so phones don't zoom on focus.

---

## 10. Copy and content

- **No em dashes** in visible copy (JSX text, alt, aria, meta, data). Use a comma,
  colon, period or parentheses. Year ranges use an unspaced en dash (2021–2025).
  Code comments may keep theirs.
- **No catalogue labels or counts:** no Fig./Pl./Sec. numbers, "oldest first",
  "17 tools", technique notes or design-narrating captions. Page titles read
  `Page | greenhueblues`.
- **No text scramble**, decode or glyph flicker, on reveal or on hover. Text appears
  plainly or with a calm opacity rise.
- **Real things use real data and proper libraries.** The Philosophy moon is three.js
  with NASA's CGI Moon Kit maps, and its hero is a real night photograph; the About
  hero uses a skyline traced from the photograph (`hero-skyline.json`), an alpenglow
  layer keyed from it, and real BSC5 stars placed by astronomy-engine for the
  visitor's moment (`src/shared/sky/realSky.js`); stack logos
  are self-hosted SVG (`stackMarks.js`). Never ship hand-placed craters, stars or
  logo look-alikes. Lazy-load heavy libraries after load and idle, and check WebGL2
  before importing three.
- Self-host assets. No CDN hotlinks for fonts, logos or images.

---

## 11. Do / Don't for Claude Code

**Do**
- Reference `--tokens`; write tints from the rgb triplets.
- Start every hero from Home's markup and type.
- Keep blue for action and green for you-are-here.
- Give each moving element one clean movement, with a reduced-motion fallback.
- Reuse the drawer, loader, button and field patterns above.
- Ask before introducing a genuinely new pattern.

**Don't**
- Add new fonts, a third hue, or warm colours outside Home's scoped champagne.
- Add eyebrows, labelled rule rows, hero side strips or catalogue labels.
- Stagger, parallax or choreograph entrances; spin or scale icons on entrance.
- Scramble or flicker text.
- Draw a stand-in for something real.
- Use em dashes in visible copy.
- Hardcode a colour that already has a token, or a raw `rgba(255,255,255,…)`.
- Remove focus outlines or ignore reduced motion.
