// The black hole's poster pictures as responsive images: one srcset per shape
// (tall for portrait screens, wide for the rest), so a phone downloads a copy
// sized for it instead of the 1080 or 2400 px master. The copies come from
// scripts/size-posters.mjs; a missing one is left out of the srcset.
//
// index.html preloads the hero's two sets with these exact srcset and sizes
// strings. Keep the two in step: if they differ, the browser fetches one file
// for the preload and another for the picture.

import { POSTER_WIDTHS } from './posterWidths.js'

// Which poster a screen gets. Matches the renderer's portrait test.
export const TALL_QUERY = '(max-aspect-ratio: 9/10)'

const FILES = import.meta.glob('../../../assets/blackhole/poster-*.webp', {
  eager: true,
  import: 'default',
})
const url = (file) => FILES[`../../../assets/blackhole/${file}.webp`]

// How wide each picture is drawn, per shape. The hero poster covers the layer
// (the viewport plus 12px of overscan a side); a station poster covers a box
// 10% larger a side. object-fit: cover, so on a screen narrower than the
// picture it is the height that sets the width. Tall masters are 1:2, wide
// 16:9.
const SIZES = {
  hero: {
    tall: '(max-aspect-ratio: 1/2) calc(50vh + 12px), calc(100vw + 24px)',
    wide: '(max-aspect-ratio: 16/9) calc(177.8vh + 43px), calc(100vw + 24px)',
  },
  station: {
    tall: '(max-aspect-ratio: 1/2) calc(60vh + 15px), calc(120vw + 29px)',
    wide: '(max-aspect-ratio: 16/9) calc(213.3vh + 51px), calc(120vw + 29px)',
  },
}

/**
 * { src, srcSet, sizes } for one poster, or null when its master is not
 * rendered. `base` is the master's file name without .webp, e.g. 'poster-tall'
 * or 'poster-ring-wide'.
 */
function sources(base, shape, kind) {
  const src = url(base)
  if (!src) return null
  const widths = POSTER_WIDTHS[shape]
  const srcSet = widths
    .map((w, i) => [i === widths.length - 1 ? src : url(`${base}-${w}`), w])
    .filter(([file]) => file)
    .map(([file, w]) => `${file} ${w}w`)
    .join(', ')
  return { src, srcSet, sizes: SIZES[kind][shape] }
}

export const HERO_POSTER = {
  tall: sources('poster-tall', 'tall', 'hero'),
  wide: sources('poster-wide', 'wide', 'hero'),
}

// The page's other camera stations, shown only without a live render.
export const STATION_POSTERS = [
  ['ring', 'ring'],
  ['orbit', 'orbit'],
  ['finale-stars', 'stars'],
  ['finale-corona', 'corona'],
  ['finale-lit', 'lit'],
]
  .map(([name, key]) => {
    const wide = sources(`poster-${name}-wide`, 'wide', 'station')
    const tall = sources(`poster-${name}-tall`, 'tall', 'station')
    return { key, wide: wide ?? tall, tall: tall ?? wide }
  })
  .filter((station) => station.wide)
