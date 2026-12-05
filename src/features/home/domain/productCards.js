// Paints the face of one product card for the carousel (WarpCarousel.jsx),
// which uploads it as one layer of a texture array.
//
// Ported from "Warp Carousel" by Louis Studios, https://21st.dev/@louisstudios
// (MIT licence). paintMesh, paintCard and their helpers are the original's
// (meshGrid / bspline / paintMesh / sizeForCap / paintCard): the same 7x6
// colour mesh smoothed by a cubic B-spline with a fixed-seed dither, the same
// 256x320 board, the same positions, sizes and alphas for the title, the thin
// numeral and its unit, the footer and the three motifs. Changed: the face is
// set in the site's Geist instead of Inter, the slider's knob can be placed
// with `knob`, and the colour families come from FAMILIES below (the
// original's own palettes) instead of each card carrying its own.

// The board every card is laid out on, in stage units (the carousel's own).
export const CARD_W = 256
export const CARD_H = 320

export const CARD_FONT = '"Geist", "Inter", system-ui, "Helvetica Neue", Arial, sans-serif'

const FONT_FACES = ['300 50px "Geist"', '400 50px "Geist"', '500 50px "Geist"']

// Canvas text does not wait for web fonts. True when the faces are already in.
export function cardFontsLoaded() {
  try {
    return !document.fonts?.check || FONT_FACES.every((f) => document.fonts.check(f))
  } catch {
    return true
  }
}

// Resolves either way, so a font that never loads costs the card its face,
// not the carousel.
export function cardFontsReady() {
  if (!document.fonts?.load) return Promise.resolve()
  return Promise.all(FONT_FACES.map((f) => document.fonts.load(f).catch(() => null))).then(() => undefined)
}

// The original's four palettes, by colour. `mesh` is the 7x6 grid of colours
// the face is smoothed from (row-major, top to bottom), `numeral` the
// number's gradient (left, right), `accent` the motif's colour and `glow` the
// band of light the card lays above and below the stage.
export const FAMILIES = {
  blue: {
    numeral: ['#3ad2ff', '#8cf6ff'],
    accent: '#7fe8ff',
    glow: '#12b0e8',
    mesh: [
      '#022852', '#031e3f', '#031934', '#021831', '#021b36', '#022246',
      '#022345', '#020e1e', '#01040f', '#000416', '#020b31', '#021c57',
      '#01172f', '#01010c', '#03001d', '#0a0f4c', '#112383', '#0b36af',
      '#021142', '#050b47', '#0c2e8f', '#165bd4', '#1675fd', '#167bff',
      '#03288e', '#0438af', '#0d66e7', '#107eec', '#30afff', '#71dcff',
      '#0356e8', '#0259ec', '#0945b0', '#001a49', '#3f7c9d', '#d4ffff',
      '#0365ff', '#0256ea', '#052a87', '#00001f', '#1f4c7b', '#9ee7ff',
    ],
  },
  violet: {
    numeral: ['#e2a6ff', '#fff6ff'],
    accent: '#d9a8ff',
    glow: '#62bce8',
    mesh: [
      '#4c2d5f', '#3b2245', '#3e285b', '#33204f', '#381844', '#572571',
      '#644096', '#4f3688', '#8358f6', '#8d54f3', '#5e20ac', '#6e24b7',
      '#482e6d', '#261b48', '#825bf6', '#d48cff', '#d07bff', '#b359ff',
      '#2d1837', '#140a1b', '#2c1d66', '#3a2383', '#693bca', '#8b42ef',
      '#411c5b', '#300753', '#3b006e', '#500f79', '#7e31c1', '#9541f3',
      '#44245a', '#3f0c69', '#6f15b9', '#d17cff', '#e2a3ff', '#a668ff',
      '#4b2f60', '#4d2172', '#6819aa', '#9b48dc', '#965dc9', '#7745c4',
    ],
  },
  sun: {
    numeral: ['#f4eeb6', '#c4c688'],
    accent: '#f6efc0',
    glow: '#dacbe9',
    mesh: [
      '#ff623e', '#f57337', '#e49435', '#fba03f', '#ef6b36', '#f14c36',
      '#f29a3e', '#a0a92e', '#a2ba36', '#fffe65', '#ffd852', '#f2863b',
      '#a5b12e', '#46821d', '#6a6127', '#b88b44', '#b6bd41', '#c4b838',
      '#7e9f27', '#3b5a19', '#412c10', '#0d1700', '#255b0c', '#98ad28',
      '#a5b232', '#3e7c1e', '#002800', '#00300f', '#5b9745', '#c1b833',
      '#f3983b', '#b3b431', '#6fa31f', '#9bc976', '#edd896', '#fd8c3d',
      '#ff5f3b', '#ff7d47', '#ffa880', '#ffc1d8', '#ff8d99', '#ff5438',
    ],
  },
  magenta: {
    numeral: ['#fffdf8', '#e8603f'],
    accent: '#ff6a3d',
    glow: '#6cc0ea',
    mesh: [
      '#48001c', '#400119', '#41011d', '#4b021e', '#47021a', '#480019',
      '#7e0036', '#8c0033', '#4b0120', '#10000c', '#1f010b', '#390116',
      '#e84396', '#ff568c', '#dc433c', '#0e0705', '#090004', '#2f0213',
      '#ff9fd9', '#ff6f90', '#a53625', '#190d05', '#050002', '#2f0110',
      '#ff67b5', '#b11348', '#000000', '#11000c', '#3e021b', '#8a0c31',
      '#e31771', '#5d0027', '#3a0021', '#620030', '#640627', '#dc184a',
      '#c10b5f', '#920245', '#ab054f', '#910041', '#650226', '#c01240',
    ],
  },
}

// A product's card, as the painter and the carousel read it.
export function cardFor(product) {
  const c = product.card
  return { ...FAMILIES[c.family], ...c, logo: product.logo }
}

// ── Images ─────────────────────────────────────────────────────────────────
// The logos and strips are drawn into the face, so they have to be decoded
// before it is painted. Loaded once per src and kept; one that fails to load
// is left out of the face rather than holding the carousel back.
const images = new Map()

function loadImage(src) {
  if (!images.has(src)) {
    const img = new Image()
    img.decoding = 'async'
    const ready = new Promise((resolve) => {
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
    })
    img.src = src
    images.set(src, { img, ready })
  }
  return images.get(src).ready
}

const imageSources = (cards) =>
  cards.flatMap((c) => [c.logo?.src, c.strip?.src]).filter(Boolean)

const loaded = (src) => {
  const entry = images.get(src)
  return entry && entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null
}

// True when the fonts and every card's images are in.
export function cardAssetsLoaded(cards) {
  return cardFontsLoaded() && imageSources(cards).every((src) => loaded(src))
}

// Resolves when the fonts and images have arrived or failed.
export function cardAssetsReady(cards) {
  return Promise.all([cardFontsReady(), ...imageSources(cards).map(loadImage)]).then(() => undefined)
}

// ── Colour helpers ─────────────────────────────────────────────────────────
export function parseColor(value, fallback = [0, 0, 0]) {
  const s = (value || '').trim()
  let m = /^#([0-9a-f]{3,8})$/i.exec(s)
  if (m) {
    let h = m[1]
    if (h.length <= 4) h = h.split('').map((c) => c + c).join('')
    const n = parseInt(h.slice(0, 6), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(s)
  if (m) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map((v) => parseFloat(v))
    return [p[0] || 0, p[1] || 0, p[2] || 0]
  }
  return fallback
}

const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`

// Uniform cubic B-spline weights for parameter t, into out[0..3].
function bspline(t, out) {
  const u = 1 - t
  out[0] = (u * u * u) / 6
  out[1] = (3 * t * t * t - 6 * t * t + 4) / 6
  out[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6
  out[3] = (t * t * t) / 6
}

function meshGrid(colors) {
  const fallback = ['#1d1d3a', '#3b2f8f', '#2a6fd6', '#0d0d24']
  const cs = (colors && colors.length ? colors : fallback).map((c) => parseColor(c))
  const grid = []
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 6; c++) {
      if (cs.length === 42) grid.push(cs[r * 6 + c])
      else grid.push(cs[Math.min(cs.length - 1, Math.round(((r * 6 + c) / 41) * (cs.length - 1)))])
    }
  }
  return grid
}

// The face's colour: the 7x6 mesh smoothed by a cubic B-spline both ways,
// with a fixed-seed dither against banding.
//
// The original evaluates the spline at every pixel of the face. That is a
// few million weighted sums per card, and on the home page it ran while the
// hero was starting up, holding the main thread for seconds. The spline has
// no detail finer than a fifth of the card, so it is evaluated here on a
// grid an eighth of the size and drawn up with smoothing; only the dither,
// which has to be per pixel to do its job, runs at full size.
const MESH_SCALE = 8

function meshImage(w, h, colors) {
  const grid = meshGrid(colors)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const img = ctx.createImageData(w, h)
  const data = img.data
  const wx = new Float32Array(w * 4)
  const ix = new Int32Array(w * 4)
  const b = [0, 0, 0, 0]
  for (let x = 0; x < w; x++) {
    const u = ((x + 0.5) / w) * 5
    const i = Math.floor(u)
    bspline(u - i, b)
    for (let k = 0; k < 4; k++) {
      wx[x * 4 + k] = b[k]
      ix[x * 4 + k] = Math.min(5, Math.max(0, i - 1 + k))
    }
  }
  const row = new Float32Array(6 * 3)
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * 6
    const j = Math.floor(v)
    bspline(v - j, b)
    row.fill(0)
    for (let k = 0; k < 4; k++) {
      const r = Math.min(6, Math.max(0, j - 1 + k))
      const wk = b[k]
      for (let c = 0; c < 6; c++) {
        const col = grid[r * 6 + c]
        row[c * 3] += col[0] * wk
        row[c * 3 + 1] += col[1] * wk
        row[c * 3 + 2] += col[2] * wk
      }
    }
    for (let x = 0; x < w; x++) {
      let R = 0
      let G = 0
      let B = 0
      for (let k = 0; k < 4; k++) {
        const wk = wx[x * 4 + k]
        const o = ix[x * 4 + k] * 3
        R += row[o] * wk
        G += row[o + 1] * wk
        B += row[o + 2] * wk
      }
      const p = (y * w + x) * 4
      data[p] = R
      data[p + 1] = G
      data[p + 2] = B
      data[p + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

function paintMesh(ctx, w, h, colors) {
  // The coarse grid keeps the same pixel-centre sampling, so drawn up it
  // lands where the full-size evaluation would have.
  const small = meshImage(Math.max(24, Math.ceil(w / MESH_SCALE)), Math.max(30, Math.ceil(h / MESH_SCALE)), colors)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, w, h)
  ctx.restore()

  // The original's dither: the same generator and amplitude, per pixel.
  const img = ctx.getImageData(0, 0, w, h)
  const data = img.data
  let seed = 1234567
  for (let p = 0; p < data.length; p += 4) {
    seed = (seed * 1103515245 + 12345) & 2147483647
    const n = (seed / 2147483647 - 0.5) * 1.6
    data[p] += n
    data[p + 1] += n
    data[p + 2] += n
  }
  ctx.putImageData(img, 0, 0)
}

const fontStr = (weight, px, family) => `${weight} ${px}px ${family}`

// The font size, in board units, whose cap height (of `glyph`) is `cap`.
function sizeForCap(ctx, weight, family, cap, glyph = '0') {
  ctx.font = fontStr(weight, 100, family)
  const asc = ctx.measureText(glyph).actualBoundingBoxAscent || 71
  return (cap / asc) * 100
}

// Paints `card` (see cardFor) onto `canvas`, whose width is the texture's;
// the board is scaled to fit (256 units across).
export function paintCard(canvas, card, family = CARD_FONT) {
  const W = canvas.width
  const H = canvas.height
  // CPU-backed: the face is read back for the dither and uploaded to WebGL
  // from here, and a GPU-backed canvas would make every step of the paint
  // wait on whatever else the GPU is drawing.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  const scale = W / CARD_W
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, W, H)
  paintMesh(ctx, W, H, card.mesh)
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.textBaseline = 'alphabetic'

  const white = [255, 255, 255]
  const accent = parseColor(card.accent || '#ffffff')

  // Title (two lines, top left) and footer.
  const titlePx = sizeForCap(ctx, 300, family, 7.9, 'H')
  ctx.font = fontStr(300, titlePx, family)
  ctx.fillStyle = rgba(white, 0.9)
  const title = Array.isArray(card.title) ? card.title : (card.title || '').split('\n')
  title
    .slice(0, 2)
    .forEach((line, i) => ctx.fillText(line, 17, 37 + i * 14))
  if (card.footer) {
    ctx.fillStyle = rgba(white, 0.88)
    ctx.fillText(card.footer, 17, 295)
  }

  // The numeral: cap height 50 units, its unit at 0.31 of that.
  const numPx = sizeForCap(ctx, 300, family, 50)
  const unitPx = numPx * 0.31
  ctx.font = fontStr(300, numPx, family)
  const value = card.value || ''
  const valueW = ctx.measureText(value).width
  ctx.font = fontStr(300, unitPx, family)
  const unitW = card.unit ? ctx.measureText(card.unit).width + 4 : 0
  const detail = card.detail || 'none'
  const x0 =
    (detail === 'wave' ? 112 : detail === 'cross' ? 106 : 127) -
    (valueW + unitW) / 2 +
    (detail === 'cross' ? unitW / 2 : 0)
  const n0 = parseColor((card.numeral && card.numeral[0]) || '#ffffff')
  const n1 = parseColor((card.numeral && card.numeral[1]) || '#ffffff')
  const grad = ctx.createLinearGradient(x0, 0, x0 + valueW, 0)
  grad.addColorStop(0, rgba(n0, 1))
  grad.addColorStop(1, rgba(n1, 1))

  if (detail === 'ring') {
    // A tick dial round the numeral, brighter and longer at the bottom.
    for (let i = 0; i < 132; i++) {
      const a = (i / 132) * Math.PI * 2 - Math.PI / 2
      const jitter = 0.5 + 0.5 * Math.sin(i * 12.9898) * Math.sin(i * 4.1414 + 1.3)
      const lit = 0.5 + 0.5 * Math.cos(a + Math.PI / 2)
      const len = 4 + 4.5 * Math.abs(jitter) + 2 * lit
      const alpha = 0.22 + 0.5 * lit * lit
      ctx.strokeStyle = rgba(accent, alpha)
      ctx.lineWidth = 1 + 0.7 * lit
      const r = 68
      ctx.beginPath()
      ctx.moveTo(126 + Math.cos(a) * r, 156 + Math.sin(a) * r)
      ctx.lineTo(126 + Math.cos(a) * (r + len), 156 + Math.sin(a) * (r + len))
      ctx.stroke()
    }
  } else if (detail === 'slider') {
    const t =
      card.knob !== undefined
        ? Math.max(0, Math.min(1, card.knob))
        : Math.max(0, Math.min(100, parseFloat(value) || 0)) / 100
    const x1 = 24
    const x2 = 232
    const y = 197.5
    const kx = x1 + 4 + (x2 - x1 - 8) * t * 0.86
    const track = ctx.createLinearGradient(x1, 0, x2, 0)
    track.addColorStop(0, rgba(accent, 0.15))
    track.addColorStop(Math.max(0.01, (kx - x1) / (x2 - x1)), rgba(accent, 0.85))
    track.addColorStop(1, rgba(accent, 0.35))
    ctx.fillStyle = track
    ctx.fillRect(x1, y - 0.6, x2 - x1, 1.2)
    ctx.save()
    ctx.shadowColor = rgba(accent, 0.95)
    ctx.shadowBlur = 9 * scale
    ctx.fillStyle = rgba(white, 1)
    ctx.beginPath()
    ctx.arc(kx, y, 4.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    const labels = card.labels || []
    ctx.font = fontStr(400, sizeForCap(ctx, 400, family, 5.2, 'H'), family)
    ctx.fillStyle = rgba(white, 0.6)
    if (labels[0]) ctx.fillText(labels[0], 14, 208)
    if (labels[1]) {
      ctx.textAlign = 'right'
      ctx.fillText(labels[1], 230, 208)
      ctx.textAlign = 'left'
    }
  } else if (detail === 'wave') {
    ctx.fillStyle = 'rgba(20, 0, 8, 0.32)'
    ctx.beginPath()
    ctx.arc(27, 157, 18, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = rgba(white, 0.75)
    ctx.lineWidth = 0.9
    const plus = (x, y, r) => {
      ctx.beginPath()
      ctx.moveTo(x - r, y)
      ctx.lineTo(x + r, y)
      ctx.moveTo(x, y - r)
      ctx.lineTo(x, y + r)
      ctx.stroke()
    }
    plus(27, 157, 3)
    plus(199, 157, 3)
    for (let i = 0; i < 56; i++) {
      const x = 43 + i * 3
      const h = 1.5 + 6.5 * Math.abs(Math.sin(i * 1.7 + 0.4) * Math.cos(i * 0.53))
      const mark = i === 23
      ctx.fillStyle = mark ? rgba(accent, 0.95) : rgba(white, 0.3)
      ctx.fillRect(x, 204 - (mark ? 8 : h), mark ? 1.4 : 0.9, mark ? 16 : h * 2)
    }
  } else if (detail === 'cross') {
    ctx.fillStyle = rgba(white, 0.28)
    ctx.fillRect(105.5, 66, 0.8, 182)
    ctx.fillRect(12, 156.5, 186, 0.8)
    const labels = card.labels || []
    ctx.font = fontStr(300, numPx * 0.72, family)
    ctx.fillStyle = rgba(white, 0.07)
    ctx.textAlign = 'center'
    ctx.fillText(String(Math.max(0, (parseFloat(value) || 0) - 8)), 106, 122)
    ctx.textAlign = 'left'
    const badge = (x, y, text) => {
      ctx.fillStyle = 'rgba(10, 0, 30, 0.35)'
      ctx.beginPath()
      ctx.arc(x, y, 6.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = rgba(white, 0.7)
      ctx.font = fontStr(500, 4.2, family)
      ctx.textAlign = 'center'
      ctx.fillText(text, x, y + 1.5)
      ctx.textAlign = 'left'
    }
    if (labels[1]) badge(28, 137, labels[1])
    if (labels[2]) badge(181, 170, labels[2])
    if (labels[0]) {
      ctx.font = fontStr(400, 5.2, family)
      const w = ctx.measureText(labels[0]).width
      const x = 208 - w - 10
      ctx.fillStyle = rgba(white, 0.1)
      ctx.beginPath()
      ctx.roundRect(x, 25, w + 10, 11, 3)
      ctx.fill()
      ctx.fillStyle = rgba(white, 0.55)
      ctx.fillText(labels[0], x + 5, 32.5)
    }
  }

  // The product's own logo, top right, level with the title. Pixel art is
  // scaled without smoothing, so it stays pixel art.
  const logo = card.logo && loaded(card.logo.src)
  if (logo) {
    const size = 30
    const aspect = logo.naturalWidth / logo.naturalHeight || 1
    const w = aspect >= 1 ? size : size * aspect
    const h = aspect >= 1 ? size / aspect : size
    ctx.save()
    ctx.imageSmoothingEnabled = !card.logo.pixel
    ctx.globalAlpha = 0.95
    ctx.drawImage(logo, CARD_W - 17 - w, 21 + (size - h) / 2, w, h)
    ctx.restore()
  }

  // A strip of equal frames (the pup's moods), in a row under the motif.
  const strip = card.strip && loaded(card.strip.src)
  if (strip) {
    const n = card.strip.count
    const fw = strip.naturalWidth / n
    const fh = strip.naturalHeight
    const size = 17
    const gap = 3.5
    const total = n * size + (n - 1) * gap
    ctx.save()
    ctx.imageSmoothingEnabled = false
    for (let i = 0; i < n; i++) {
      ctx.drawImage(strip, i * fw, 0, fw, fh, (CARD_W - total) / 2 + i * (size + gap), 241, size, (size * fh) / fw)
    }
    ctx.restore()
  }

  // The numeral and its unit, with a soft glow of the numeral's right colour.
  ctx.save()
  ctx.shadowColor = rgba(n1, 0.35)
  ctx.shadowBlur = 10 * scale
  ctx.font = fontStr(300, numPx, family)
  ctx.fillStyle = grad
  ctx.fillText(value, x0, 186)
  if (card.unit) {
    ctx.font = fontStr(300, unitPx, family)
    ctx.fillStyle = rgba(n1, 1)
    ctx.fillText(card.unit, x0 + valueW + 4, 136 + unitPx * 0.72)
  }
  ctx.restore()
}

