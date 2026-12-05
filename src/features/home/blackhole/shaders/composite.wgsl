// Final grade: bloom, exposure, filmic tone map, a touch of lens, then grain
// and sRGB encoding for the canvas.

import { pcg3d, unitFloat } from "@vgpu/wgsl-std/hash";

struct Grade {
  resolution: vec2f,
  exposure: f32,
  bloom: f32,
  // Radial chromatic aberration at the frame corners, in UV.
  aberration: f32,
  vignette: f32,
  grain: f32,
  saturation: f32,
  // Frame counter: reseeds the grain so it reads as film, not a dirty screen.
  frame: f32,
}

@group(0) @binding(0) var<uniform> grade: Grade;
@group(0) @binding(1) var scene: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

// ACES fitted (Stephen Hill): sRGB -> AP1-ish, RRT+ODT curve, back.
// Highlights desaturate toward white the way film does, which is exactly what
// the white-hot inner disk wants.
fn acesFitted(color: vec3f) -> vec3f {
  let inputMat = mat3x3f(
    vec3f(0.59719, 0.35458, 0.04823),
    vec3f(0.07600, 0.90834, 0.01566),
    vec3f(0.02840, 0.13383, 0.83777),
  );
  let outputMat = mat3x3f(
    vec3f(1.60475, -0.53108, -0.07367),
    vec3f(-0.10208, 1.10813, -0.00605),
    vec3f(-0.00327, -0.07276, 1.07602),
  );
  let v = color * inputMat;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp((a / b) * outputMat, vec3f(0.0), vec3f(1.0));
}

fn srgbEncode(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn sampleHdr(uv: vec2f) -> vec3f {
  let s = textureSampleLevel(scene, linearSampler, uv, 0.0).rgb;
  let b = textureSampleLevel(bloomTex, linearSampler, uv, 0.0).rgb;
  return s + b * grade.bloom;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = grade.resolution.x / max(grade.resolution.y, 1.0);
  let d = uv - vec2f(0.5);
  let dist2 = dot(d * vec2f(aspect, 1.0), d * vec2f(aspect, 1.0)) / (aspect * aspect * 0.25 + 0.25);

  // Lens: red and blue land at slightly different scales toward the corners.
  let shift = d * grade.aberration * dist2;
  var hdr = vec3f(
    sampleHdr(uv - shift).r,
    sampleHdr(uv).g,
    sampleHdr(uv + shift).b,
  );

  hdr *= grade.exposure;
  var color = acesFitted(hdr);

  let gray = luma(color);
  color = max(mix(vec3f(gray), color, grade.saturation), vec3f(0.0));

  let vignette = 1.0 - grade.vignette * smoothstep(0.2, 1.25, dist2);
  color *= vignette;

  color = srgbEncode(color);

  // Grain plus a triangular dither, in display space where banding shows.
  // Strongest in the midtones, gone in pure black so the void stays black.
  let pixel = vec2u(uv * grade.resolution);
  let h = pcg3d(vec3u(pixel, u32(grade.frame)));
  let tri = unitFloat(h.x) + unitFloat(h.y) - 1.0;
  let lum = luma(color);
  let filmGrain = tri * grade.grain * smoothstep(0.0, 0.18, lum) * (1.0 - lum * 0.6);
  let dither = (unitFloat(h.z) + unitFloat(h.x ^ h.y) - 1.0) / 255.0;
  color += vec3f(filmGrain + dither);

  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
