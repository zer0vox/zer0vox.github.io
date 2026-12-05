// Bloom, upsample half: a 3x3 tent filter over the smaller level, added onto
// the matching downsampled level. Walking back up the pyramid this way sums
// every scale, from a tight glow around the photon ring to the wide haze that
// lifts the space around the disk.

struct Up {
  // 1 / source size, in UV.
  texel: vec2f,
  // Tent radius, in source texels.
  radius: f32,
  // How much of this level's own detail is kept against the wider glow.
  weight: f32,
}

@group(0) @binding(0) var<uniform> up: Up;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var base: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

fn tap(uv: vec2f, offset: vec2f) -> vec3f {
  return textureSampleLevel(source, linearSampler, uv + offset * up.texel * up.radius, 0.0).rgb;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var wide = tap(uv, vec2f(0.0, 0.0)) * 4.0;
  wide += (tap(uv, vec2f(-1.0, 0.0)) + tap(uv, vec2f(1.0, 0.0))
    + tap(uv, vec2f(0.0, -1.0)) + tap(uv, vec2f(0.0, 1.0))) * 2.0;
  wide += tap(uv, vec2f(-1.0, -1.0)) + tap(uv, vec2f(1.0, -1.0))
    + tap(uv, vec2f(-1.0, 1.0)) + tap(uv, vec2f(1.0, 1.0));
  wide /= 16.0;
  let near = textureSampleLevel(base, linearSampler, uv, 0.0).rgb;
  return vec4f(near * up.weight + wide, 1.0);
}
