// The accretion disk's material: what one crossing of a light path through the
// disk plane looks like, given where it crossed, the direction the light left
// in, and how large a pixel is there.
//
// The disk is infinitely thin; its body comes from the material. Gas density
// sets opacity and filament brightness sets emission, independently, so dense
// but cool lanes read as dark dust in front of the glowing streaks. Viewed
// edge-on the path through the slab gets longer, so the near side thickens and
// brightens on its own.

import { HORIZON, PI, TAU } from "./geodesic.wgsl";

export struct Look {
  // Disk clock in seconds. The renderer advances it by spin * dt, so spin
  // speed can be eased without the pattern jumping.
  time: f32,
  // Intro reveal, 0..1: the disk lights from its inner edge outward.
  ignite: f32,
  // Scene rotation about the disk axis, in radians. Paths are axisymmetric,
  // so this costs nothing: the baked crossings are rotated, not retraced.
  yaw: f32,
  brightness: f32,
  // 0 = symmetric disk, 1 = full relativistic beaming.
  doppler: f32,
  iridescence: f32,
  turbulence: f32,
  density: f32,
  // Radial frequency of the filaments, per horizon radius.
  detail: f32,
  // Angular frequency of the filaments: lower is longer streaks.
  stretch: f32,
  // Log-spiral winding of the streaks.
  swirl: f32,
  // +1 or -1: which way the disk turns, so which side approaches the camera.
  spin: f32,
  // Offset into the pearlescent palette: rotates which hue sits where.
  film: f32,
  // Angular speed at the inner edge, in radians per second.
  speed: f32,
  ring: f32,
  stars: f32,
  // 0..1 floor under the photon ring's ignite fade (sky.wgsl). The page puts
  // the disk out on scroll but keeps the ring, so the two cannot share one
  // knob. At 0 the ring follows ignite exactly as in the intro.
  ringHold: f32,
}

export struct DiskSample {
  // Light the crossing adds, already weighted by its own coverage.
  color: vec3f,
  // How much of what lies behind it the crossing hides.
  alpha: f32,
}

const NOISE_SIZE: f32 = 64.0;
// The pattern is advected by Keplerian shear, which winds without limit. Two
// copies half a period apart are cross-faded so the shear never exceeds one
// period's worth; the rigid part of the rotation still runs forever.
const SHEAR_PERIOD: f32 = 16.0;
const SHEAR_REF_RADIUS: f32 = 6.0;

// One trilinear fetch with a smoothstep-shaped blend: placing the sample at
// i + smoothstep(f) makes the hardware filter interpolate with C1 weights.
fn noise(tex: texture_3d<f32>, smp: sampler, p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let w = f * f * (3.0 - 2.0 * f);
  return textureSampleLevel(tex, smp, (i + w + vec3f(0.5)) / NOISE_SIZE, 0.0).r;
}

// Noise on the disk with no seam at phi = +-pi: the angle walks a circle of
// radius fa in noise space, so fa sets features per radian. `cs` is
// (cos, sin) of the angle, computed once per field rather than per octave.
fn polarNoise(tex: texture_3d<f32>, smp: sampler, cs: vec2f, r: f32, fa: f32, fr: f32, seed: f32) -> f32 {
  return noise(tex, smp, vec3f(cs * fa, r * fr + seed));
}

// How much of an octave survives a pixel's footprint: fades to the mean once
// a feature is smaller than about a pixel, which is what keeps the compressed
// lensed images near the shadow from shimmering.
fn octaveVisibility(foot: vec2f, fa: f32, fr: f32) -> f32 {
  return clamp(1.0 - 1.15 * max(foot.x * fr, foot.y * fa), 0.0, 1.0);
}

fn polarFbm(
  tex: texture_3d<f32>, smp: sampler, cs: vec2f, r: f32, foot: vec2f,
  fa0: f32, fr0: f32, octaves: i32, lacA: f32, lacR: f32, seed: f32,
) -> f32 {
  var sum = 0.0;
  var norm = 0.0;
  var amp = 0.5;
  var fa = fa0;
  var fr = fr0;
  var s = seed;
  for (var i = 0; i < octaves; i++) {
    let vis = octaveVisibility(foot, fa, fr);
    var v = 0.5;
    if (vis > 0.003) {
      v = mix(0.5, polarNoise(tex, smp, cs, r, fa, fr, s), vis);
    }
    sum += amp * v;
    norm += amp;
    fa *= lacA;
    fr *= lacR;
    s += 19.31;
    amp *= 0.56;
  }
  return sum / norm;
}

// Ridged noise: thin bright crests where the noise crosses its midpoint.
// These are the disk's filaments.
fn polarRidged(
  tex: texture_3d<f32>, smp: sampler, cs: vec2f, r: f32, foot: vec2f,
  fa0: f32, fr0: f32, octaves: i32, lacA: f32, lacR: f32, seed: f32,
) -> f32 {
  var sum = 0.0;
  var norm = 0.0;
  var amp = 0.5;
  var fa = fa0;
  var fr = fr0;
  var s = seed;
  for (var i = 0; i < octaves; i++) {
    let vis = octaveVisibility(foot, fa, fr);
    var v = 0.33;
    if (vis > 0.003) {
      let n = polarNoise(tex, smp, cs, r, fa, fr, s);
      v = mix(0.33, pow(1.0 - abs(n * 2.0 - 1.0), 2.8), vis);
    }
    sum += amp * v;
    norm += amp;
    fa *= lacA;
    fr *= lacR;
    s += 37.17;
    amp *= 0.62;
  }
  return sum / norm;
}

fn rotate2(cs: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(cs.x * c - cs.y * s, cs.x * s + cs.y * c);
}

// Low-frequency flow that bends the streaks into long waves and, toward the
// outer edge, tears them into wisps. Sampled once per crossing in the frame
// that rotates rigidly at the reference speed, and shared by both shear
// phases: its features are a radian or more across, so the shear between the
// phases barely moves them, and sharing it saves over a third of the fetches.
struct Warp {
  // Radial and angular displacement applied to the fine detail.
  dr: f32,
  da: f32,
  // The warp's share of the hue signal, and signed turbulence for the edge.
  film: f32,
  rim: f32,
}

fn diskWarp(
  tex: texture_3d<f32>, smp: sampler, a: f32, r: f32, rn: f32, foot: vec2f, look: Look,
) -> Warp {
  let outward = smoothstep(0.0, 1.0, rn);
  let chaos = look.turbulence * (0.14 + 1.75 * outward * outward);
  // The gas boils slowly even in its own rotating frame.
  let boil = look.time * 0.012;

  let cs = vec2f(cos(a), sin(a));
  let warpA = polarFbm(tex, smp, cs, r, foot, 0.55, 0.16, 2, 1.9, 2.1, 3.7 + boil) - 0.5;
  let warpB = polarFbm(tex, smp, rotate2(cs, 2.1), r, foot, 1.5, 0.44, 2, 1.8, 2.0, 41.3 - boil) - 0.5;
  // A tighter eddy layer on top, so streaks wander at the scale of a few
  // filaments as well as at the scale of the disk.
  let eddy = polarFbm(tex, smp, rotate2(cs, -1.3), r, foot, 3.2, 1.6, 2, 1.9, 2.0, 77.0 + boil * 2.0) - 0.5;

  var w: Warp;
  w.dr = (warpA * 2.6 + warpB * 1.5) * chaos + eddy * (0.22 + 0.6 * outward) * look.turbulence;
  w.da = (warpB * 0.9 - warpA * 0.35) * chaos * 0.3 / max(r * 0.2, 0.6);
  w.film = warpA * 0.9 + warpB * 1.2 + eddy * 0.9;
  w.rim = warpA + warpB * 0.6;
  return w;
}

struct Detail {
  // Gas column: drives opacity.
  gas: f32,
  // Filament brightness: drives emission.
  glow: f32,
  // The detail's share of the hue signal.
  film: f32,
}

// The fine structure, advected with the gas: filaments, clumps and the
// hairline sheen, displaced by the shared warp.
fn diskDetail(
  tex: texture_3d<f32>, smp: sampler, a: f32, r: f32, warp: Warp, foot: vec2f, look: Look,
) -> Detail {
  let rw = r + warp.dr;
  let aw = a + warp.da;
  let csw = vec2f(cos(aw), sin(aw));

  let threads = polarRidged(tex, smp, csw, rw, foot, look.stretch, look.detail, 5, 1.3, 1.95, 7.1);
  let clumps = polarFbm(tex, smp, csw, rw, foot, 0.85, 0.36, 3, 1.75, 1.9, 113.0);
  // Hairline striations far finer than the filaments: the brushed-silk sheen.
  let hair = polarFbm(tex, smp, csw, rw, foot, look.stretch * 0.6, look.detail * 4.5, 2, 1.4, 2.2, 211.0);

  let smoke = smoothstep(0.32, 0.8, clumps);
  var d: Detail;
  d.gas = clumps * 0.8 + threads * 0.5 + (hair - 0.5) * 0.3;
  // Diffuse glowing smoke plus the filaments riding on it.
  d.glow = (0.3 * smoke + threads * (0.35 + 1.45 * smoke)) * (0.78 + 0.44 * hair);
  d.film = (threads - 0.4) * 0.9 + (hair - 0.5) * 0.8;
  return d;
}

// Blackbody-ish ramp for the gas, from cool copper to white heat.
fn thermal(t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0);
  let c0 = vec3f(0.30, 0.11, 0.06);
  let c1 = vec3f(0.84, 0.38, 0.12);
  let c2 = vec3f(1.00, 0.62, 0.25);
  let c3 = vec3f(1.00, 0.80, 0.49);
  let c4 = vec3f(1.00, 0.92, 0.77);
  var c = mix(c0, c1, smoothstep(0.0, 0.3, x));
  c = mix(c, c2, smoothstep(0.25, 0.55, x));
  c = mix(c, c3, smoothstep(0.5, 0.78, x));
  c = mix(c, c4, smoothstep(0.74, 1.0, x));
  return c;
}

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

// The pearlescent sheen: a closed loop of soft hues (peach gold, rose,
// lavender, ice blue) that thin films and nacre cycle through. Curated rather
// than physical: true interference passes through lime green, which turns
// the disk into a petrol spill.
fn pearl(t: f32) -> vec3f {
  let x = fract(t) * 4.0;
  let gold = vec3f(1.00, 0.77, 0.50);
  let rose = vec3f(1.00, 0.50, 0.76);
  let lilac = vec3f(0.66, 0.52, 1.00);
  let ice = vec3f(0.45, 0.82, 1.00);
  let s = smoothstep(0.0, 1.0, fract(x));
  if (x < 1.0) {
    return mix(gold, rose, s);
  }
  if (x < 2.0) {
    return mix(rose, lilac, s);
  }
  if (x < 3.0) {
    return mix(lilac, ice, s);
  }
  return mix(ice, gold, s);
}

// Relativistic frequency shift of light from the gas at a crossing: Doppler
// from the orbital motion times gravitational redshift. Depends only on the
// light path and the spin direction, so the refine pass bakes it.
// `travel` is the traced ray's direction, camera into scene; the light itself
// moves along -travel.
export fn orbitalShift(plane: vec2f, travel: vec3f, spin: f32) -> f32 {
  let r = length(plane);
  let tangent = normalize(vec3f(-plane.y, 0.0, plane.x)) * spin;
  let beta = min(sqrt(0.5 / max(r - HORIZON, 0.25)), 0.7);
  let gamma = inverseSqrt(1.0 - beta * beta);
  let cosA = dot(tangent, -normalize(travel));
  let delta = 1.0 / (gamma * (1.0 - beta * cosA));
  // Gravitational redshift dims and reddens the innermost gas.
  let redshift = sqrt(max(1.0 - HORIZON / r, 0.05));
  return delta * redshift;
}

// `slantIn` is |travel.y| (how steeply the light crosses the disk plane) and
// `shift` is orbitalShift(); both are baked per crossing by refine.wgsl.
export fn shadeDisk(
  plane: vec2f, slantIn: f32, shift: f32, foot: vec2f, inner: f32, outer: f32, look: Look,
  tex: texture_3d<f32>, smp: sampler,
) -> DiskSample {
  var sample: DiskSample;
  sample.color = vec3f(0.0);
  sample.alpha = 0.0;

  let r = length(plane);
  let rn = clamp((r - inner) / max(outer - inner, 1e-3), 0.0, 1.0);

  // Intro: light the disk from the inner edge outward.
  let front = look.ignite * 1.35 - 0.2;
  let lit = 1.0 - smoothstep(front - 0.2, front + 0.05, rn);
  if (lit <= 0.0) {
    return sample;
  }

  let phi = atan2(plane.y, plane.x);

  // Keplerian flow: the inner edge turns at look.speed, outer gas slower.
  let omega = look.speed * pow(inner / r, 1.5);
  let omegaRef = look.speed * pow(inner / SHEAR_REF_RADIUS, 1.5);
  let rigid = fract(look.time * omegaRef / TAU) * TAU;
  let cycle = look.time / SHEAR_PERIOD;
  let u0 = fract(cycle);
  let u1 = fract(cycle + 0.5);
  let w0 = 1.0 - abs(2.0 * u0 - 1.0);
  let spiral = look.swirl * log(r / inner);
  let rigidAngle = phi - look.spin * rigid + spiral;
  let a0 = rigidAngle - look.spin * (omega - omegaRef) * (u0 - 0.5) * SHEAR_PERIOD;
  let a1 = rigidAngle - look.spin * (omega - omegaRef) * (u1 - 0.5) * SHEAR_PERIOD;

  let warp = diskWarp(tex, smp, rigidAngle, r, rn, foot, look);
  // Both phases, unconditionally and side by side. Two call sites, not the
  // four an if/else per phase needs: each is a full inlined copy of the
  // detail noise, and shader compile time (what the hero waits on before it
  // lights) grows with every copy. Straight-line, the GPU overlaps the two
  // phases' texture fetches; a loop or branch around them serialises the
  // fetches and costs a quarter more per frame than it saves.
  let d0 = diskDetail(tex, smp, a0, r, warp, foot, look);
  let d1 = diskDetail(tex, smp, a1, r, warp, foot, look);
  let blend = mix(vec3f(d1.gas, d1.glow, d1.film), vec3f(d0.gas, d0.glow, d0.film), w0);
  // Cross-fading two independent patterns flattens contrast mid-blend;
  // rescale about the mean by the blend's own variance to hide the beat.
  let spread = inverseSqrt(max(w0 * w0 + (1.0 - w0) * (1.0 - w0), 0.5));
  let gas = 0.62 + (blend.x - 0.62) * spread;
  let glow = max(blend.y * mix(1.0, spread, 0.6), 0.0);
  let film = clamp(0.5 + warp.film + blend.z, 0.0, 1.0);
  let rim = warp.rim;

  // Radial envelope: a crisp inner edge at the last stable orbit, a frayed,
  // turbulent outer edge.
  let innerEdge = smoothstep(0.0, 0.025, rn);
  let outerEdge = 1.0 - smoothstep(0.28 + rim * 0.3, 1.0, rn);
  let envelope = innerEdge * outerEdge;

  // Opacity: gas column along the light's path through the slab. Grazing
  // paths are longer, which is what thickens the near side edge-on.
  let slant = max(slantIn, 0.03);
  let path = min(1.0 / slant, 18.0);
  let column = smoothstep(0.45, 1.05, gas) * envelope;
  let thickness = mix(0.2, 0.55, rn);
  let tau = column * thickness * pow(path, 0.85) * look.density;
  let alpha = (1.0 - exp(-tau)) * lit;

  // Relativistic beaming from the orbital motion (see orbitalShift).
  let g = mix(1.0, shift, look.doppler);
  let beaming = clamp(pow(g, 3.0), 0.15, 3.5);

  // Temperature falls as r^-3/4 (thin-disk profile); beaming shifts it.
  let heat = pow(inner / r, 0.75);
  let hot = clamp(pow(heat, 1.15) * pow(g, 0.85) * 1.1, 0.0, 1.0);
  var tint = thermal(hot);

  // Iridescence lives in the cooler outer gas and along filament edges; the
  // white-hot inner disk stays white. The hue drifts with the gas, with
  // radius and with viewing angle, so each lensed image of the same gas
  // catches a different colour, as nacre does.
  let hue = film * 1.6 + rn * 0.9 + (1.0 - slant) * 0.35 + look.film;
  let sheen = pearl(hue);
  let iridWeight = look.iridescence
    * smoothstep(0.1, 0.58, rn)
    * (1.0 - smoothstep(0.6, 0.95, hot))
    * (0.45 + 0.55 * smoothstep(0.15, 0.6, film));
  tint = mix(tint, sheen * max(luma(tint), 0.32) * 1.2, clamp(iridWeight, 0.0, 1.0));

  // Emission: bright rim at the inner edge, falling off outward.
  let profile = pow(inner / r, 1.35) * (1.0 + 1.4 * exp(-rn * 26.0));
  let source = tint * profile * glow * beaming * look.brightness * lit;

  // A thin layer glows in proportion to its column, a thick one saturates.
  sample.color = source * mix(alpha, min(tau, 1.0), 0.35) * envelope;
  sample.alpha = alpha;
  return sample;
}
