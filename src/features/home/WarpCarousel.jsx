import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { PRODUCTS } from './domain/products.js'
import {
  CARD_FONT,
  CARD_H,
  CARD_W,
  cardAssetsLoaded,
  cardAssetsReady,
  cardFor,
  paintCard,
  parseColor,
} from './domain/productCards.js'
import './WarpCarousel.css'

/*
 * Warp Carousel, ported from "Warp Carousel" by Louis Studios
 * https://21st.dev/@louisstudios (MIT licence, (c) Louis Studios).
 *
 * The original's pipeline, unchanged: one full-screen WebGL2 fragment pass
 * ray-casts up to four cards on a ring (the card in front flat to the
 * viewer, the others turned away and seen from behind), sorts them by depth
 * and composites them over a stage lit by one soft elliptical glow per card
 * above and below. Past |u| = 236 stage units a horizontal lens folds the
 * outer strip of each card into the big curved flares that run off the
 * edges, one lens sample per colour channel for the fringes. The ring path
 * (poseAt), the spin curve, the glow shapes, the shaders and the
 * spin / spring / fade / drag state machine are the original's numbers.
 *
 * Adapted here: the three product faces (productCards.js), the dark page
 * background, the caption, buttons and counter under the stage, autoplay
 * that waits while the stage is hovered, keyboard-focused or off screen and
 * never runs under reduced motion, a render loop that sleeps between turns,
 * and the captions as a plain list when WebGL2 is missing.
 */

// ── Geometry (stage units; the stage is 720 x 440 units at its smallest) ──
const CW = CARD_W // 256
const CH = CARD_H // 320
const CR = 10 // corner radius
const F = 734.103 // focal length: a card at depth z sits at F + z from the eye
const STAGE_W = 720
const STAGE_H = 440

const C = {
  qA: 0.46401,
  XLA: 165.774,
  zA: 35.354,
  psiA: 1.44638,
  a1: 1.31454,
  a2: 1.10948,
  qB: 0.74999,
  XB: 204.525,
  ZB: 355.405,
  bB: 0.69311,
  bE: 0.04614,
  vC: 203.134,
  aC: 229.26,
  kB: 0.01087,
  bP: 0.99129,
  qPR: 1.01828,
  bPL: 1.0092,
  qPL: 1.07139,
}

// [x, z, yaw] of the card `q` slots from the front (q signed, fractional).
// The card's near edge swings round an arc, then out along the flare.
function poseAt(q0) {
  let q = q0
  if (Math.abs(q) < 1) q -= C.kB * Math.sin(Math.PI * q) ** 2
  const sg = q < 0 ? -1 : 1
  const s = Math.abs(q)
  const D = CW / 2
  if (s <= C.qA) {
    const b = s / C.qA
    const x = -D + (C.XLA + D) * Math.pow(b, C.a1)
    const z = C.zA * b ** 4
    const yaw = C.psiA * Math.pow(b, C.a2)
    return [sg * (x + D * Math.cos(yaw)), z + D * Math.sin(yaw), sg * yaw]
  }
  const dx = ((C.XLA + D) * C.a1) / C.qA
  const dz = (C.zA * 4) / C.qA
  const dyaw = (C.psiA * C.a2) / C.qA
  let X
  let Z
  if (s <= C.qB) {
    const len = C.qB - C.qA
    const t = (s - C.qA) / len
    const x0 = C.XLA + CW * Math.cos(C.psiA)
    const z0 = C.zA + CW * Math.sin(C.psiA)
    const vx = dx - CW * Math.sin(C.psiA) * dyaw
    const vz = dz + CW * Math.cos(C.psiA) * dyaw
    const h00 = 2 * t ** 3 - 3 * t ** 2 + 1
    const h10 = t ** 3 - 2 * t ** 2 + t
    const h01 = -2 * t ** 3 + 3 * t ** 2
    const h11 = t ** 3 - t ** 2
    X = h00 * x0 + h10 * len * vx * C.bB + h01 * C.XB + h11 * len * C.vC * C.bE
    Z = h00 * z0 + h10 * len * vz * C.bB + h01 * C.ZB
  } else {
    const t = s - C.qB
    X = C.XB + C.vC * t + C.aC * t * t
    Z = C.ZB
  }
  const qEnd = sg < 0 ? C.qPL : C.qPR
  const bias = sg < 0 ? C.bPL : C.bP
  const len = qEnd - C.qA
  const t = Math.min(1, (s - C.qA) / len)
  const yaw =
    (2 * t ** 3 - 3 * t ** 2 + 1) * C.psiA +
    (t ** 3 - 2 * t ** 2 + t) * len * dyaw * bias +
    (-2 * t ** 3 + 3 * t ** 2) * Math.PI
  return [sg * (X - D * Math.cos(yaw)), Z - D * Math.sin(yaw), sg * yaw]
}

// ── Spin curve: frames (30 fps) -> progress, through these keys ──────────
const KEY_F = [0, 3, 6, 8, 10, 11, 12, 13, 14, 16, 18, 21, 25, 30, 36, 45, 55, 70, 88, 110]
const KEY_P = [
  0, 0.02175, 0.12069, 0.22549, 0.35493, 0.43254, 0.51436, 0.5952, 0.6751, 0.83199, 0.9709, 1.12669,
  1.27958, 1.40975, 1.53561, 1.68385, 1.79183, 1.89191, 1.95233, 2,
]
const REST = 0.06511 // the ring rests this far past a card, so the front card leans a touch
const START_FRAME = 81.828 // the first frame shown: the ring is already turning in
const SPIN_FRAMES = 110
const TANGENTS = (() => {
  const n = KEY_F.length
  const h = KEY_F.slice(1).map((f, i) => f - KEY_F[i])
  const d = h.map((hi, i) => (KEY_P[i + 1] - KEY_P[i]) / hi)
  const m = new Array(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0
    else {
      const w1 = 2 * h[i] + h[i - 1]
      const w2 = h[i] + 2 * h[i - 1]
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    }
  }
  const end = (d[0] + d[n - 2]) / 2
  m[0] = end
  m[n - 1] = end
  return m
})()

function spin(f) {
  if (f <= 0) return 0
  if (f >= SPIN_FRAMES) return 1
  let i = 0
  while (i < KEY_F.length - 2 && f > KEY_F[i + 1]) i++
  const h = KEY_F[i + 1] - KEY_F[i]
  const t = (f - KEY_F[i]) / h
  const h00 = 2 * t ** 3 - 3 * t ** 2 + 1
  const h10 = t ** 3 - 2 * t ** 2 + t
  const h01 = -2 * t ** 3 + 3 * t ** 2
  const h11 = t ** 3 - t ** 2
  return (h00 * KEY_P[i] + h10 * h * TANGENTS[i] + h01 * KEY_P[i + 1] + h11 * h * TANGENTS[i + 1]) / 2
}

// The spin stretched over n frames (a long autoplay gap holds the tail).
function spinN(f, n) {
  if (n <= SPIN_FRAMES + 0.5) return spin((f * SPIN_FRAMES) / Math.max(1, n))
  const k = 80
  return f <= k ? spin(f) : spin(k + ((f - k) * (SPIN_FRAMES - k)) / (n - k))
}

const FIRST_DELAY = (SPIN_FRAMES - START_FRAME) / 30

// [centre x, half width, strength] of the glow a card lays above and below
// the stage: the weighted spread of its visible face along x.
function glowShape(pose) {
  const [px, pz, yaw] = pose
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  if (c <= 0.02) return [0, 1, 0]
  const B = F + pz
  const far = B - 0.5 * CW * Math.abs(s)
  let sum = 0
  let sx = 0
  let sxx = 0
  for (let u = -360; u <= 360; u += 3) {
    const win = Math.exp(-((Math.abs(u - 9) / 138) ** 4))
    if (win < 0.003) continue
    const k = u / 1.8 / F
    const den = s * k - c
    if (Math.abs(den) < 1e-4) continue
    const t = (px - B * k) / den
    const depth = B + t * s
    if (depth < 4 || (u / 1.8 / F) * depth * s - depth * c >= 0) continue
    const dtdk = (B * c - px * s) / (den * den)
    const fp = Math.min(Math.abs(dtdk / F) * 2.2, 40) + 0.5
    const cov = Math.max(0, Math.min(1, (CW * 0.5 - Math.abs(t)) / fp + 0.5))
    if (cov <= 0) continue
    const near = Math.min(1, F / depth)
    const fade = Math.exp(-((Math.max(depth - far, 0) / 36) ** 1.5))
    const w = cov * near * near * fade * c * win
    sum += w
    sx += w * u
    sxx += w * u * u
  }
  if (sum < 0.5) return [0, 1, 0]
  const mean = sx / sum
  const sd = Math.sqrt(Math.max(1, sxx / sum - mean * mean))
  const half = Math.max(6, sd / 0.581)
  return [mean, half, (sum * 3) / (1.813 * half)]
}

// ── Shaders (the original's, except render() now returns premultiplied colour for a transparent canvas) ─────────────────────────────────────
const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec2 uRes;
uniform float uUnit;
uniform vec4 uPose[8];
uniform vec3 uGlowCol[8];
uniform vec3 uGlowShape[8];
uniform vec3 uBg;
uniform float uWarp;
uniform float uMix;
out vec4 outColor;

const float F = ${F.toFixed(2)};
const float CW = ${CW.toFixed(1)};
const float CH = ${CH.toFixed(1)};
const float CR = ${CR.toFixed(1)};

// horizontal lens: output |u| -> source |u|. Past the start of the flare the slope collapses and then
// turns back, so the outer flare is a hugely stretched (and folded) strip of the card just past |u| = 232
float lensH(float a){
  if (a <= 232.0) return a;
  float k[9] = float[9](232.0, 238.0, 245.0, 253.0, 262.0, 275.0, 295.0, 325.0, 360.0);
  float d[9] = float[9](1.1759, 1.0671, 1.0156, 1.0965, 0.6487, 0.2700, -0.1991, -0.4782, -0.0318);
  float s = 232.0;
  for (int i = 0; i < 8; i++){
    if (a <= k[i]) break;
    float x = min(a, k[i+1]);
    float t = (x - k[i]) / (k[i+1] - k[i]);
    s += (x - k[i]) * mix(1.0, mix(d[i], d[i+1], t * 0.5), uWarp);
  }
  if (a > 360.0) s += (a - 360.0) * mix(1.0, d[8], uWarp);
  return s;
}
float lensS(float a){
  float t = clamp((a - 262.0) / 93.0, 0.0, 2.0);
  return 1.0 + uWarp * (0.42 * pow(t, 1.5) + 0.045 * smoothstep(320.0, 360.0, a));
}

float sdRound(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// premultiplied colour of one card along a source ray
vec4 shadeCard(vec4 pose, vec2 ps, float fx, float fy, out float depth){
  depth = 1e9;
  if (pose.w < 0.0) return vec4(0.0);
  float k = ps.x / F;
  float c = cos(pose.z), sn = sin(pose.z);
  float den = sn * k - c;
  if (abs(den) < 1e-5) return vec4(0.0);
  float A = pose.x, B = F + pose.y;
  float s = (A - B * k) / den;
  float t = B + s * sn;
  if (t < 4.0) return vec4(0.0);
  float y = t * ps.y / F;
  float dsdk = (B * c - A * sn) / (den * den);
  float fs = min(abs(dsdk / F) * fx, 48.0);
  float fyc = min(t / F * fy, 48.0);
  vec2 p = vec2(s, y);
  float d = sdRound(p, vec2(CW, CH) * 0.5, CR);
  vec2 q = abs(p) - vec2(CW, CH) * 0.5 + CR;
  vec2 n = q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  if (q.x > 0.0 && q.y > 0.0) n = normalize(q);
  float fp = length(vec2(fs * n.x, fyc * n.y)) + 1e-4;
  if (d > fp) return vec4(0.0);
  float cov = clamp(0.5 - d / fp, 0.0, 1.0);
  if (cov <= 0.0) return vec4(0.0);
  vec2 uv = vec2(s / CW + 0.5, 0.5 - y / CH);
  vec4 tex = textureGrad(uTex, vec3(uv, pose.w), vec2(fs / CW, 0.0), vec2(0.0, fyc / CH));
  depth = t;
  return vec4(tex.rgb, 1.0) * cov;
}

vec4 scene(vec2 ps, float fx, float fy, int base){
  vec4 col[4];
  float dep[4];
  for (int i = 0; i < 4; i++) col[i] = shadeCard(uPose[base + i], ps, fx, fy, dep[i]);
  // sort by depth (4 entries)
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++)
      if (j < 3 - i && dep[j] > dep[j+1]) {
        float td = dep[j]; dep[j] = dep[j+1]; dep[j+1] = td;
        vec4 tc = col[j]; col[j] = col[j+1]; col[j+1] = tc;
      }
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 4; i++) acc += (1.0 - acc.a) * col[i];
  return acc;
}

// the top and bottom glows: every card that faces the viewer lays one whole soft ellipse of its glow
// colour (centre, half width and strength come from glowShape on the CPU), so during a turn the bands
// slide, narrow and cross-fade colour but are never cut off
vec4 glowAt(vec2 pu, float halfH, int base){
  vec4 sum = vec4(0.0);
  // the bands sit just inside the top and bottom of a 5:4 stage; taller stages keep them near the cards
  float gH = min(halfH, 288.0);
  float dy = min(abs((gH - 11.0) - pu.y), abs(pu.y + (gH - 12.0)));
  if (dy > 40.0) return sum;
  for (int i = 0; i < 4; i++){
    vec3 sh = uGlowShape[base + i];
    if (sh.z <= 0.0) continue;
    float E = exp(-pow(abs(pu.x - sh.x) / sh.y, 4.0));
    if (E < 0.002) continue;
    float v = exp(-pow(dy / (18.5 * (0.45 + 0.55 * sqrt(E))), 3.0));
    float w = sh.z * E * v;
    sum += vec4(uGlowCol[base + i] * w, w);
  }
  return sum;
}

vec3 stage(vec2 pu, float halfH, int base){
  vec4 g = glowAt(pu, halfH, base);
  if (g.a <= 0.0) return uBg;
  float I = clamp(g.a, 0.0, 1.0);
  vec3 drop = uBg - g.rgb / g.a;
  return uBg - drop * pow(vec3(I), vec3(0.8, 1.6, 1.0)); // per-channel falloff exponents, not a colour
}

// Returns premultiplied colour with the cards' coverage as alpha. The canvas is
// transparent so Home's black hole layer shows around the cards (it used to be
// opaque --bg). With uBg at zero the glows come out as colour with no alpha,
// which the page composites additively: light over whatever is behind.
vec4 render(vec2 pu, float halfH, int base){
  // stages wider than 5:4 simply run the outermost flare column on to the edge
  float au = min(abs(pu.x), 360.0);
  float px = 1.0 / uUnit;
  vec3 bg = stage(pu, halfH, base);
  if (au < 236.0 || uWarp <= 0.0) {
    vec4 c = scene(pu, px, px, base);
    return vec4(c.rgb + (1.0 - c.a) * bg, c.a);
  }
  // flare zone: one lens sample per channel. The smear is a widened texture footprint, so it stays smooth
  // with no tap banding; vertically red is spread furthest and blue least, which gives the cyan then blue rim
  float e = 0.064 * uWarp * smoothstep(275.0, 360.0, au);
  float S0 = lensS(au);
  float sg = pu.x < 0.0 ? -1.0 : 1.0;
  float blur = 1.0 + 30.0 * pow(smoothstep(240.0, 340.0, au), 1.5) * uWarp;
  float fyb = 1.0 + 15.0 * smoothstep(280.0, 352.0, au) * uWarp;
  // the stretched outer flare reads a touch brighter, as if lit through the lens
  float gain = 1.0 + 0.17 * smoothstep(285.0, 350.0, au) * uWarp;
  vec3 acc;
  float accA = 0.0;
  for (int ch = 0; ch < 3; ch++){
    // each channel reads a slightly different strip at the outer edge: red nearest the centre, blue furthest,
    // so cards entering or leaving the flare split into cyan, blue and amber ghosts
    float off = uWarp * (ch == 0 ? -20.92 : (ch == 1 ? 0.0 : 11.91));
    float h = lensH(au) + off * smoothstep(289.8, 344.9, au);
    float h0 = lensH(au - 0.5) + off * smoothstep(289.8, 344.9, au - 0.5);
    float h1 = lensH(au + 0.5) + off * smoothstep(289.8, 344.9, au + 0.5);
    float fx = px * max(abs(h1 - h0), 0.02) * blur;
    float S = S0 * (ch == 0 ? 1.0 + e : (ch == 1 ? 1.0 : 1.0 - e));
    vec4 c = scene(vec2(sg * h, pu.y / S), fx, px / S * fyb, base);
    c.rgb = min(c.rgb * gain, vec3(c.a));
    acc[ch] = (c.rgb + (1.0 - c.a) * bg)[ch];
    accA = max(accA, c.a);
  }
  return vec4(acc, accA);
}

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 pu = (fc - 0.5 * uRes) / uUnit;
  float halfH = 0.5 * uRes.y / uUnit;
  vec4 col = render(pu, halfH, 0);
  if (uMix > 0.0) col = mix(col, render(pu, halfH, 4), uMix);
  outColor = col;
}`

const UNIFORMS = ['uTex', 'uRes', 'uUnit', 'uPose', 'uGlowCol', 'uGlowShape', 'uBg', 'uWarp', 'uMix']

// Sets up the context and the shader, then hands the result to `done` (null
// on failure). The shader is long, and asking for its status straight after
// compiling makes the main thread wait for the whole compile (seconds, on
// some drivers). With KHR_parallel_shader_compile the compile runs off the
// main thread and is polled once a frame instead. Returns a cancel function.
function createGL(canvas, done) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    // Transparent and premultiplied: the shader writes premultiplied colour
    // with card coverage as alpha, so the page shows through between cards.
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  })
  if (!gl) {
    done(null)
    return () => {}
  }
  const shader = (type, src) => {
    const sh = gl.createShader(type)
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    return sh
  }
  const vs = shader(gl.VERTEX_SHADER, VERT)
  const fs = shader(gl.FRAGMENT_SHADER, FRAG)
  const prog = gl.createProgram()
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.bindAttribLocation(prog, 0, 'aPos')
  gl.linkProgram(prog)

  let cancelled = false
  let raf = 0
  const finish = () => {
    if (cancelled) return
    const ok = gl.getProgramParameter(prog, gl.LINK_STATUS)
    if (!ok) {
      for (const sh of [vs, fs]) {
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(sh))
      }
      console.warn(gl.getProgramInfoLog(prog))
    }
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!ok) {
      gl.deleteProgram(prog)
      done(null)
      return
    }
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const loc = {}
    for (const name of UNIFORMS) loc[name] = gl.getUniformLocation(prog, name)
    done({
      gl,
      prog,
      buf,
      tex: gl.createTexture(),
      aniso: gl.getExtension('EXT_texture_filter_anisotropic'),
      loc,
      layers: 0,
    })
  }

  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  if (!parallel) finish()
  else {
    const poll = () => {
      raf = 0
      if (cancelled) return
      if (gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) finish()
      else raf = requestAnimationFrame(poll)
    }
    raf = requestAnimationFrame(poll)
  }
  return () => {
    cancelled = true
    if (raf) cancelAnimationFrame(raf)
  }
}

function uploadCards(ctx, faces) {
  const { gl, tex, aniso } = ctx
  const w = faces[0].width
  const h = faces[0].height
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, w, h, faces.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  faces.forEach((face, i) => {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, face)
  })
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  ctx.layers = faces.length
}

// ── Settings ──────────────────────────────────────────────────────────────
const CARDS = PRODUCTS.map(cardFor)
const REAL = PRODUCTS.length
// The ring holds the cards repeated until there are at least four on it, as
// the original does; a ring entry shows layer (entry mod REAL).
const RING = (() => {
  let n = REAL
  while (n < 4) n += REAL
  return n
})()
const GAP = 3.6667 // seconds between autoplay turns
const STEP = 2 // cards per autoplay turn
const WARP = 1
const GLOWS = CARDS.map((c) => parseColor(c.glow || '#7fd0f0'))

const mod = (n, m) => ((n % m) + m) % m
const now = () => performance.now() / 1000

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    if (!window.matchMedia) return undefined
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return reduced
}

// ── Component ──────────────────────────────────────────────────────────────
// Where the front card sits on screen, in viewport px: Home centres the black
// hole's orbit station behind it. Measured from the ring's rest pose, so it
// holds still while the ring turns.
function frontRect(stage) {
  const r = stage.getBoundingClientRect()
  const u = Math.min(r.width / STAGE_W, r.height / STAGE_H)
  const [x, z, yaw] = poseAt(REST)
  const D = CW / 2
  const edge = (k) => {
    const X = x + k * D * Math.cos(yaw)
    const s = F / (F + z + k * D * Math.sin(yaw))
    return { x: X * s * u, h: (CH / 2) * s * u }
  }
  const a = edge(-1)
  const b = edge(1)
  return {
    cx: r.left + r.width / 2 + (a.x + b.x) / 2,
    cy: r.top + r.height / 2,
    halfW: Math.abs(b.x - a.x) / 2,
    halfH: Math.max(a.h, b.h),
  }
}

export default function WarpCarousel({ ref }) {
  const stageRef = useRef(null)
  const canvasRef = useRef(null)
  const reduced = usePrefersReducedMotion()

  // Nothing is set up until the stage is within a screen of the viewport,
  // and then only in idle time: the GL context, the shader and the faces all
  // cost real time, and on the home page they would otherwise land on top of
  // the hero's start-up. There is no separate WebGL2 probe: creating a
  // context can take a second or two while the GPU is busy with the rest of
  // the page, so the carousel's own context is the test (webgl is null until
  // it answers, false if it cannot be made).
  const [near, setNear] = useState(false)
  const [webgl, setWebgl] = useState(null)
  // getFrontRect for Home's orbit station; arm() to start the context and the
  // shader early: the first compile of a shader this size can take seconds.
  useImperativeHandle(
    ref,
    () => ({
      getFrontRect: () => (stageRef.current ? frontRect(stageRef.current) : null),
      arm: () => setNear(true),
    }),
    [],
  )
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || near) return undefined
    let idle = null
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || idle) return
        const arm = () => setNear(true)
        idle =
          typeof requestIdleCallback === 'function'
            ? { id: requestIdleCallback(arm, { timeout: 2000 }), idle: true }
            : { id: setTimeout(arm, 600), idle: false }
      },
      { rootMargin: '100% 0px' },
    )
    io.observe(stage)
    return () => {
      io.disconnect()
      if (idle?.idle) cancelIdleCallback(idle.id)
      else if (idle) clearTimeout(idle.id)
    }
  }, [near])
  const [index, setIndex] = useState(0)

  // Motion state, as the original keeps it. `to` is where the ring is headed
  // (always index + REST, or an integer after a throw), so a new index is
  // counted from there even when it arrives mid-turn.
  const motion = useRef({
    P: index,
    from: index,
    to: index,
    t0: 0,
    n: SPIN_FRAMES,
    v: 0,
    mode: 'rest',
    nextAuto: Infinity,
    autoPending: false,
    fadeFrom: index,
    fadeT0: 0,
    dragX: 0,
    dragP: 0,
    downX: 0,
    base: 0,
    moved: false,
    lastT: 0,
    visible: true,
    hiddenAt: 0,
    hold: false,
  })
  const opts = useRef({ reduced })
  const api = useRef({ kick: () => {}, draw: () => {} })
  const shown = useRef(index)

  const request = useCallback((i) => setIndex(i), [])

  // Reduced motion switched on or off: wake the loop so autoplay follows.
  useEffect(() => {
    opts.current.reduced = reduced
    api.current.kick()
  }, [reduced])

  // A new index: spin there (or fade, under reduced motion).
  useEffect(() => {
    const m = motion.current
    const prev = shown.current
    shown.current = index
    if (prev === index) return
    const dx = index - prev
    const t = now()
    const auto = m.autoPending
    m.autoPending = false
    const base = Math.round(m.to - REST)
    if (opts.current.reduced) {
      m.fadeFrom = m.P
      m.P = Math.round(m.P) + dx
      m.to = m.P
      m.mode = 'fade'
      m.fadeT0 = t
    } else if (m.mode === 'spring') {
      // Mid-throw: settle on the new card instead.
      m.to += dx
    } else {
      m.from = m.P
      m.to = base + dx + REST
      m.t0 = t
      m.n = auto ? GAP * 30 : SPIN_FRAMES
      m.mode = 'spin'
    }
    if (!auto) m.nextAuto = t + GAP
    api.current.kick()
  }, [index])

  // The renderer: set up once, torn down on unmount (StrictMode-safe).
  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!near || webgl === false || !stage || !canvas) return undefined

    let ctx = null
    let disposed = false
    let raf = 0
    let timer = 0
    let faces = []
    let texW = 0
    let painted = false
    const m = motion.current

    // One face per task, so painting the set never holds the main thread for
    // longer than one face takes; they are uploaded together once all are
    // done. A newer size (a resize mid-paint) abandons the older set.
    let paintGen = 0
    let paintTimer = 0
    const paintAll = (w) => {
      texW = w
      const gen = ++paintGen
      const next = []
      const step = () => {
        paintTimer = 0
        if (disposed || gen !== paintGen) return
        const c = document.createElement('canvas')
        c.width = w
        c.height = Math.round((w * CH) / CW)
        paintCard(c, CARDS[next.length], CARD_FONT)
        next.push(c)
        if (next.length < CARDS.length) {
          paintTimer = setTimeout(step, 0)
          return
        }
        faces = next
        if (ctx) uploadCards(ctx, faces)
        draw(now())
        kick()
      }
      step()
    }

    let W = 0
    let H = 0
    let unit = 1
    const resize = () => {
      const r = stage.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = Math.max(2, Math.round(r.width * dpr))
      H = Math.max(2, Math.round(r.height * dpr))
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      unit = Math.min(W / STAGE_W, H / STAGE_H)
      const w = Math.min(1024, Math.max(256, Math.round(CW * unit * 1.25)))
      if (painted && w !== texW) paintAll(w)
    }

    // The four ring entries nearest P, with their poses.
    const poseSet = (P) =>
      Array.from({ length: RING }, (_, c) => ({ c, q: mod(c - P + RING / 2, RING) - RING / 2 }))
        .sort((a, b) => Math.abs(a.q) - Math.abs(b.q))
        .slice(0, 4)
        .map(({ c, q }) => (Math.abs(q) > 2.05 ? { pose: [0, 0, 0], layer: -1 } : { pose: poseAt(q), layer: c % REAL }))

    const progressAt = (t) => {
      if (m.mode === 'spin') {
        const f = (t - m.t0) * 30
        m.P = m.from + (m.to - m.from) * spinN(f, m.n)
        if (f >= m.n) m.mode = 'rest'
      } else if (m.mode === 'spring') {
        const dt = Math.min(0.034, Math.max(0, t - m.lastT))
        m.lastT = t
        const sub = 4
        for (let i = 0; i < sub; i++) {
          const a = -60 * (m.P - m.to) - 13 * m.v
          m.v += (a * dt) / sub
          m.P += (m.v * dt) / sub
        }
        if (Math.abs(m.P - m.to) < 4e-4 && Math.abs(m.v) < 0.003) {
          m.P = m.to
          m.v = 0
          m.mode = 'rest'
        }
      } else if (m.mode === 'fade') {
        const k = Math.min(1, (t - m.fadeT0) / 0.45)
        if (k >= 1) m.mode = 'rest'
        return { P: m.P, Pb: m.fadeFrom, mix: 1 - k * k * (3 - 2 * k) }
      }
      return { P: m.P, Pb: 0, mix: 0 }
    }

    const poses = new Float32Array(32)
    const glowCol = new Float32Array(24)
    const glowShp = new Float32Array(24)
    const fill = (set, off) => {
      set.forEach((e, i) => {
        const k = off + i
        poses[k * 4] = e.pose[0]
        poses[k * 4 + 1] = e.pose[1]
        poses[k * 4 + 2] = e.pose[2]
        poses[k * 4 + 3] = e.layer
        const g = e.layer >= 0 ? GLOWS[e.layer] : [255, 255, 255]
        glowCol[k * 3] = g[0] / 255
        glowCol[k * 3 + 1] = g[1] / 255
        glowCol[k * 3 + 2] = g[2] / 255
        const s = e.layer >= 0 ? glowShape(e.pose) : [0, 1, 0]
        glowShp[k * 3] = s[0]
        glowShp[k * 3 + 1] = s[1]
        glowShp[k * 3 + 2] = s[2]
      })
    }

    const draw = (t) => {
      if (disposed || !ctx || !faces.length) return
      const { P, Pb, mix } = progressAt(t)
      const { gl, prog, loc } = ctx
      gl.viewport(0, 0, W, H)
      gl.useProgram(prog)
      fill(poseSet(P), 0)
      if (mix > 0) fill(poseSet(Pb), 4)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, ctx.tex)
      gl.uniform1i(loc.uTex, 0)
      gl.uniform2f(loc.uRes, W, H)
      gl.uniform1f(loc.uUnit, unit)
      gl.uniform4fv(loc.uPose, poses)
      gl.uniform3fv(loc.uGlowCol, glowCol)
      gl.uniform3fv(loc.uGlowShape, glowShp)
      // Zero, not --bg: the canvas is transparent now and the ground is the
      // page behind it, so the glows are pure light added on top.
      gl.uniform3f(loc.uBg, 0, 0, 0)
      gl.uniform1f(loc.uWarp, WARP)
      gl.uniform1f(loc.uMix, mix)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const autoOn = () => !opts.current.reduced && !m.hold

    // One frame. Runs every frame while the ring moves; at rest it sleeps
    // until the next autoplay turn is due (or for good, when autoplay waits).
    const loop = () => {
      raf = 0
      clearTimeout(timer)
      timer = 0
      if (disposed || !m.visible) return
      const t = now()
      if (autoOn() && m.mode !== 'drag' && m.mode !== 'spring' && t >= m.nextAuto) {
        m.nextAuto = Math.max(m.nextAuto + GAP, t + GAP * 0.5)
        m.autoPending = true
        request(shown.current + STEP)
      }
      draw(t)
      if (m.mode !== 'rest') raf = requestAnimationFrame(loop)
      else if (autoOn()) timer = setTimeout(kick, Math.max(0, (m.nextAuto - t) * 1000) + 16)
    }
    const kick = () => {
      if (!raf && !disposed && m.visible) {
        clearTimeout(timer)
        timer = 0
        raf = requestAnimationFrame(loop)
      }
    }
    api.current = { kick, draw: () => draw(now()) }

    // Start: with autoplay the ring is already turning in from one turn back.
    const t0 = now()
    if (!opts.current.reduced) {
      m.from = shown.current - STEP + REST
      m.to = shown.current + REST
      m.t0 = t0 - START_FRAME / 30
      m.n = SPIN_FRAMES
      m.mode = 'spin'
      m.P = m.from + (m.to - m.from) * spin(START_FRAME)
      m.nextAuto = t0 + FIRST_DELAY
    } else {
      m.nextAuto = t0 + GAP
    }

    // The context and its shader; the ring draws once both they and the
    // faces are in. No WebGL2 after all (the shader failed): the list.
    // Declared first: without the parallel-compile extension, createGL calls
    // back before it returns.
    let cancelGL = () => {}
    const onGL = (c) => {
      if (disposed) return
      if (!c) {
        setWebgl(false)
        return
      }
      ctx = c
      if (faces.length) uploadCards(ctx, faces)
      draw(now())
      kick()
    }
    cancelGL = createGL(canvas, onGL)

    resize()
    // The faces wait for the fonts and the logos: canvas text keeps whatever
    // face it was painted in, and an image not yet decoded draws nothing.
    // resize() paints them once painted is set.
    const paintNow = () => {
      if (disposed) return
      painted = true
      texW = 0
      resize()
    }
    if (cardAssetsLoaded(CARDS)) paintNow()
    else cardAssetsReady(CARDS).then(paintNow)

    const ro = new ResizeObserver(() => {
      resize()
      draw(now())
    })
    ro.observe(stage)

    // Off screen or in a background tab: freeze the clock, so a turn picks
    // up where it was.
    const setVisible = (v) => {
      const t = now()
      if (v === m.visible) return
      if (!v) m.hiddenAt = t
      else {
        const dt = t - m.hiddenAt
        m.t0 += dt
        m.fadeT0 += dt
        m.nextAuto += dt
        m.lastT = t
      }
      m.visible = v
      if (v) kick()
    }
    let inView = true
    const io = new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting)
      setVisible(inView && document.visibilityState === 'visible')
    })
    io.observe(stage)
    const onVis = () => setVisible(inView && document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVis)

    let lost = false
    const onLost = (e) => {
      e.preventDefault()
      lost = true
    }
    const onRestored = () => {
      if (!lost) return
      lost = false
      ctx = null
      cancelGL = createGL(canvas, (c) => {
        if (disposed || !c) return
        ctx = c
        if (faces.length) uploadCards(ctx, faces)
        draw(now())
        kick()
      })
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)

    return () => {
      disposed = true
      cancelGL()
      clearTimeout(paintTimer)
      if (raf) cancelAnimationFrame(raf)
      clearTimeout(timer)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      if (ctx) {
        ctx.gl.deleteTexture(ctx.tex)
        ctx.gl.deleteBuffer(ctx.buf)
        ctx.gl.deleteProgram(ctx.prog)
      }
      api.current = { kick: () => {}, draw: () => {} }
    }
  }, [near, webgl, request])

  // Autoplay waits while the stage is pointed at or keyboard-focused.
  const setHold = (on) => {
    const m = motion.current
    if (m.hold === on) return
    m.hold = on
    if (!on) {
      m.nextAuto = now() + GAP
      api.current.kick()
    }
  }
  const pointerOver = useRef(false)
  const focusVisible = useRef(false)
  const syncHold = () => setHold(pointerOver.current || focusVisible.current)

  // ── Drag, tap, keys (the original's numbers) ──
  const onPointerDown = (e) => {
    if (e.button > 0) return
    const m = motion.current
    e.currentTarget.setPointerCapture?.(e.pointerId)
    m.base = Math.round(m.to - REST)
    m.mode = 'drag'
    m.dragX = e.clientX
    m.downX = e.clientX
    m.dragP = m.P
    m.v = 0
    m.moved = false
    m.lastT = now()
    api.current.kick()
  }
  const onPointerMove = (e) => {
    const m = motion.current
    if (m.mode !== 'drag') return
    const r = stageRef.current.getBoundingClientRect()
    const u = Math.min(r.width / STAGE_W, r.height / STAGE_H)
    const t = now()
    const P = m.dragP - (e.clientX - m.dragX) / (u * 300)
    const dt = Math.max(1 / 240, t - m.lastT)
    m.v = 0.6 * m.v + 0.4 * ((P - m.P) / dt)
    m.P = P
    m.lastT = t
    if (Math.abs(e.clientX - m.downX) > 5) m.moved = true
    api.current.draw()
  }
  const onPointerUp = (e) => {
    const m = motion.current
    if (m.mode !== 'drag') return
    const t = now()
    m.nextAuto = t + GAP
    if (!m.moved) {
      // A tap: on a side card, turn to it; anywhere else, carry on.
      const r = stageRef.current.getBoundingClientRect()
      const x = (e.clientX - r.left - r.width / 2) / Math.min(r.width / STAGE_W, r.height / STAGE_H)
      if (Math.abs(m.P - m.to) > 1e-3) {
        m.mode = 'spring'
        m.lastT = t
      } else m.mode = 'rest'
      if (x > 168) request(shown.current + 1)
      else if (x < -168) request(shown.current - 1)
      api.current.kick()
      return
    }
    if (t - m.lastT > 0.08) m.v = 0
    const target = Math.round(m.P + m.v * 0.16)
    m.to = target
    m.mode = 'spring'
    m.lastT = t
    const next = shown.current + (target - m.base)
    if (next !== shown.current) {
      shown.current = next
      setIndex(next)
    }
    api.current.kick()
  }
  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    request(shown.current + (e.key === 'ArrowRight' ? 1 : -1))
  }

  if (webgl === false) {
    return (
      <ul className="wc-list" aria-label="Products">
        {PRODUCTS.map((p) => (
          <li className="wc-caption" key={p.id}>
            <Caption product={p} />
          </li>
        ))}
      </ul>
    )
  }

  const active = mod(index, REAL)
  const product = PRODUCTS[active]

  return (
    <div
      className="wc"
      role="region"
      aria-roledescription="carousel"
      aria-label="Products"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        focusVisible.current = e.target.matches?.(':focus-visible') ?? false
        syncHold()
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          focusVisible.current = false
          syncHold()
        }
      }}
    >
      <div
        className="wc-stage"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return
          pointerOver.current = true
          syncHold()
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'mouse') return
          pointerOver.current = false
          syncHold()
        }}
      >
        <canvas className="wc-canvas" ref={canvasRef} aria-hidden="true" />
      </div>

      <div className="wc-foot">
        {/* Every caption sits in the same cell, hidden but for the one in
            front, so the cell takes the tallest and nothing above or below
            moves as the products change. */}
        <div className="wc-caption-cell">
          <div className="wc-caption" aria-live="polite" aria-atomic="true">
            <Caption product={product} />
          </div>
          {PRODUCTS.map((p) => (
            <div className="wc-caption wc-caption--sizer" aria-hidden="true" key={p.id}>
              <Caption product={p} />
            </div>
          ))}
        </div>
        <div className="wc-controls">
          <button
            type="button"
            className="wc-btn"
            onClick={() => request(shown.current - 1)}
            aria-label="Previous product"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <span className="wc-count" aria-hidden="true">
            {String(active + 1).padStart(2, '0')} <span>/ {String(REAL).padStart(2, '0')}</span>
          </span>
          <button
            type="button"
            className="wc-btn"
            onClick={() => request(shown.current + 1)}
            aria-label="Next product"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

function Caption({ product }) {
  return (
    <>
      <div className="wc-cap-head">
        {product.logo && (
          <img
            className={product.logo.pixel ? 'wc-logo wc-logo--pixel' : 'wc-logo'}
            src={product.logo.src}
            alt=""
            width="44"
            height="44"
            decoding="async"
          />
        )}
        <div>
          <h3 className="wc-name">{product.name}</h3>
          <p className="wc-kind">{product.kind}</p>
        </div>
      </div>
      <p className="wc-body">{product.body}</p>
      <div className="wc-cap-side">
        <p className="wc-stack">{product.stack.join(' / ')}</p>
        <a className="wc-repo" href={product.repo} target="_blank" rel="noreferrer">
          View on GitHub
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M7 17L17 7M9 7h8v8" />
          </svg>
        </a>
      </div>
    </>
  )
}

