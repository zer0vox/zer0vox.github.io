// The widths each black hole poster is published at, smallest first. The last
// one is the master render itself (render-blackhole-poster.mjs); the others
// are copies made by scripts/size-posters.mjs. Plain data with no imports, so
// the Node script and the browser code read the same list.
export const POSTER_WIDTHS = {
  tall: [480, 800, 1080],
  wide: [1440, 1920, 2400],
}
