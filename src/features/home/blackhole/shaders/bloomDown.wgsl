// Bloom, downsample half. Each pass halves the image with the 13-tap filter
// from Jimenez, "Next Generation Post Processing in Call of Duty: Advanced
// Warfare" (SIGGRAPH 2014): wide enough that the pyramid has no blocky
// artefacts, cheap because it rides bilinear fetches. The first pass also
// soft-thresholds and Karis-averages, which stops a few very bright stars or
// photon-ring texels from blooming into flickering blobs.

struct Down {
  // 1 / source size, in UV.
  texel: vec2f,
  // 1 on the first pass out of the HDR scene, 0 after.
  prefilter: f32,
  threshold: f32,
  knee: f32,
}

@group(0) @binding(0) var<uniform> down: Down;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;

fn tap(uv: vec2f, offset: vec2f) -> vec3f {
  return textureSampleLevel(source, linearSampler, uv + offset * down.texel, 0.0).rgb;
}

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

// Weight a 4-tap group by 1 / (1 + luma): the Karis average.
fn karis(a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec4f {
  let wa = 1.0 / (1.0 + luma(a));
  let wb = 1.0 / (1.0 + luma(b));
  let wc = 1.0 / (1.0 + luma(c));
  let wd = 1.0 / (1.0 + luma(d));
  return vec4f(a * wa + b * wb + c * wc + d * wd, wa + wb + wc + wd);
}

fn softThreshold(c: vec3f) -> vec3f {
  let brightness = max(c.r, max(c.g, c.b));
  let knee = max(down.knee, 1e-4);
  var soft = clamp(brightness - down.threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee);
  let contribution = max(soft, brightness - down.threshold) / max(brightness, 1e-4);
  return c * contribution;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let a = tap(uv, vec2f(-2.0, -2.0));
  let b = tap(uv, vec2f(0.0, -2.0));
  let c = tap(uv, vec2f(2.0, -2.0));
  let d = tap(uv, vec2f(-2.0, 0.0));
  let e = tap(uv, vec2f(0.0, 0.0));
  let f = tap(uv, vec2f(2.0, 0.0));
  let g = tap(uv, vec2f(-2.0, 2.0));
  let h = tap(uv, vec2f(0.0, 2.0));
  let i = tap(uv, vec2f(2.0, 2.0));
  let j = tap(uv, vec2f(-1.0, -1.0));
  let k = tap(uv, vec2f(1.0, -1.0));
  let l = tap(uv, vec2f(-1.0, 1.0));
  let m = tap(uv, vec2f(1.0, 1.0));

  var color: vec3f;
  if (down.prefilter > 0.5) {
    // Five overlapping 2x2 groups, each Karis-weighted, blended 0.5/0.125x4.
    let g0 = karis(j, k, l, m);
    let g1 = karis(a, b, d, e);
    let g2 = karis(b, c, e, f);
    let g3 = karis(d, e, g, h);
    let g4 = karis(e, f, h, i);
    let sum = g0 * 0.5 + (g1 + g2 + g3 + g4) * 0.125;
    color = softThreshold(sum.rgb / max(sum.a, 1e-4));
  } else {
    color = e * 0.125
      + (a + c + g + i) * 0.03125
      + (b + d + f + h) * 0.0625
      + (j + k + l + m) * 0.125;
  }
  return vec4f(color, 1.0);
}
