// The night behind the page: a sparse, static starfield. Each layer is one 1px
// element whose box-shadow list is the stars, so the whole sky is two elements
// and no images. Two layers so they can twinkle out of step; the positions come
// from a seeded generator, so it is the same sky on every visit and every build.

function mulberry32(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function layer(seed, count) {
  const random = mulberry32(seed)
  return Array.from({ length: count }, () => {
    const x = (random() * 100).toFixed(2)
    const y = (random() * 100).toFixed(2)
    const alpha = (0.28 + random() * 0.6).toFixed(2)
    // One star in five is a little larger than a pixel.
    const grow = random() < 0.2 ? 0.6 : 0
    return `${x}vw ${y}vh 0 ${grow}px rgba(236,235,230,${alpha})`
  }).join(',')
}

export const STARS_A = layer(7, 34)
export const STARS_B = layer(23, 30)
