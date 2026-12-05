// Procedural sky, sampled by the escape direction of each light path, so it is
// lensed by the hole for free: stars near the shadow smear into arcs and a
// second image of the sky wraps the photon ring.
//
// Stars live on the six faces of a cube map, one per cell. Each is filtered
// against the pixel's footprint on the sky (from screen derivatives of the
// escape direction), so a star stays a stable point however hard the lens
// stretches or squeezes it. The layered cube-face scheme follows vgpu's
// optimized-black-hole example (MIT).

import { pcg3d, unitFloat } from "@vgpu/wgsl-std/hash";

const WARM: vec3f = vec3f(1.16, 0.93, 0.72);
const COOL: vec3f = vec3f(0.84, 0.95, 1.16);
const MAX_FILTER_PX: f32 = 3.5;

fn faceCoords(d: vec3f) -> vec3f {
  let m = abs(d);
  if (m.x >= m.y && m.x >= m.z) {
    return vec3f(d.yz / m.x, select(1.0, 0.0, d.x > 0.0));
  }
  if (m.y >= m.z) {
    return vec3f(d.xz / m.y, select(3.0, 2.0, d.y > 0.0));
  }
  return vec3f(d.xy / m.z, select(5.0, 4.0, d.z > 0.0));
}

fn faceProject(d: vec3f, axis: i32) -> vec2f {
  if (axis == 0) {
    return d.yz / abs(d.x);
  }
  if (axis == 1) {
    return d.xz / abs(d.y);
  }
  return d.xy / abs(d.z);
}

struct Footprint {
  // Maps a face-space offset to pixels.
  toPixels: mat2x2f,
  pixelsPerUnit: f32,
  major: f32,
}

fn footprint(d: vec3f, axis: i32, ddx: vec3f, ddy: vec3f) -> Footprint {
  let base = faceProject(d, axis);
  let jx = faceProject(d + ddx, axis) - base;
  let jy = faceProject(d + ddy, axis) - base;
  let det = jx.x * jy.y - jx.y * jy.x;
  let safeDet = select(det, 1e-24, abs(det) < 1e-24);
  var f: Footprint;
  f.toPixels = mat2x2f(vec2f(jy.y, -jx.y), vec2f(-jy.x, jx.x)) * (1.0 / safeDet);
  f.pixelsPerUnit = inverseSqrt(max(abs(det), 1e-24));
  f.major = max(length(jx), length(jy));
  return f;
}

struct Layer {
  cells: f32,
  fill: f32,
  peak: f32,
  radius: f32,
  seed: i32,
}

// One layer of stars: at most one per cell, with a steep brightness
// distribution so most are faint and a handful carry the field.
fn starLayer(face: vec3f, layer: Layer, fp: Footprint, gain: f32) -> vec3f {
  let faceIndex = i32(face.z);
  let grid = face.xy * layer.cells;
  let cell = floor(grid);
  let h = pcg3d(bitcast<vec3u>(vec3i(vec2i(cell), faceIndex * 131 + layer.seed)));
  let presence = unitFloat(h.x);

  // Face corners are denser than face centres; thin them to match.
  let compression = 1.0 + dot(face.xy, face.xy);
  let fill = layer.fill / (compression * sqrt(compression));

  // Far from the lens a cell can be smaller than a pixel: fall back to the
  // layer's mean light there instead of aliasing into sparkle.
  let cellsPerPixel = layer.cells * fp.major;
  let radiusPx = clamp(layer.radius * sqrt(compression * sqrt(compression)) * fp.pixelsPerUnit, 1.0, MAX_FILTER_PX);
  let starPx = layer.radius * fp.pixelsPerUnit;
  let energy = min(1.0, starPx * starPx);

  var light = vec3f(0.0);
  if (presence < fill) {
    let jitter = vec2f(unitFloat(h.y), unitFloat(h.z)) - vec2f(0.5);
    let center = cell + vec2f(0.5) + jitter * 0.8;
    let offsetPx = fp.toPixels * ((grid - center) / layer.cells);
    let distancePx = length(offsetPx);
    // Almost every pixel of a cell lies outside its star's filtered disc,
    // where the falloff is exactly zero: skip the brightness and colour.
    if (distancePx < radiusPx) {
      let falloff = 1.0 - smoothstep(0.0, radiusPx, distancePx);
      let rank = presence / max(fill, 1e-6);
      let flux = pow(1.0 - rank, 5.0) * 0.92 + 0.08 * (1.0 - rank);
      let tint = mix(WARM, COOL, unitFloat(h.y ^ h.z));
      light = tint * (falloff * falloff * layer.peak * flux * energy);
    }
  }
  let mean = layer.peak * fill * 0.25 * 3.14 * layer.radius * layer.radius * layer.cells * layer.cells;
  return mix(light, vec3f(mean), smoothstep(1.0, 3.0, cellsPerPixel)) * gain;
}

// Distant galaxies: rare, faint, tilted ellipses with a warm core.
fn galaxies(face: vec3f, fp: Footprint, gain: f32) -> vec3f {
  let cells = 7.0;
  let faceIndex = i32(face.z);
  let grid = face.xy * cells;
  let cell = floor(grid);
  let h = pcg3d(bitcast<vec3u>(vec3i(vec2i(cell), faceIndex * 977 + 5)));
  if (unitFloat(h.x) > 0.11) {
    return vec3f(0.0);
  }
  let center = cell + vec2f(0.25) + vec2f(unitFloat(h.y), unitFloat(h.z)) * 0.5;
  let angle = unitFloat(h.x ^ h.y) * 3.14159;
  let axis = mix(0.22, 0.6, unitFloat(h.y ^ h.z));
  let size = mix(0.0016, 0.0042, unitFloat(h.z ^ h.x)) * cells;
  let delta = grid - center;
  let c = cos(angle);
  let s = sin(angle);
  let local = vec2f(c * delta.x + s * delta.y, (-s * delta.x + c * delta.y) / axis) / size;
  let rho = length(local);
  // Keep at least a pixel wide so a far galaxy fades rather than flickers.
  let pixelSize = 1.0 / max(fp.pixelsPerUnit * size / cells, 1e-3);
  let soft = max(rho, 0.0) + pixelSize * 0.25;
  let core = exp(-7.0 * sqrt(soft));
  let disk = exp(-2.2 * soft);
  let color = vec3f(1.0, 0.86, 0.7) * core * 1.4 + vec3f(0.72, 0.8, 1.0) * disk * 0.35;
  return color * 0.11 * gain * mix(0.5, 1.0, unitFloat(h.y));
}

export fn shadeStars(direction: vec3f, ddx: vec3f, ddy: vec3f, gain: f32) -> vec3f {
  let d = normalize(direction);
  let face = faceCoords(d);
  let fp = footprint(d, i32(face.z) / 2, ddx, ddy);

  var anchor: Layer;
  anchor.cells = 22.0;
  anchor.fill = 0.55;
  anchor.peak = 7.0;
  anchor.radius = 0.0009;
  anchor.seed = 17;

  var field: Layer;
  field.cells = 64.0;
  field.fill = 0.6;
  field.peak = 1.6;
  field.radius = 0.0006;
  field.seed = 71;

  var dust: Layer;
  dust.cells = 150.0;
  dust.fill = 0.55;
  dust.peak = 0.45;
  dust.radius = 0.00035;
  dust.seed = 149;

  return starLayer(face, anchor, fp, gain)
    + starLayer(face, field, fp, gain)
    + starLayer(face, dust, fp, gain)
    + galaxies(face, fp, gain);
}
