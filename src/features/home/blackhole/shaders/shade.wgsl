// Per-frame shading. Reads the baked light paths and lights the disk's
// crossings over the sky (stars and photon ring), which sky.wgsl renders into
// its own target only when it changes. Writes linear HDR; bloom and the grade
// happen downstream.

import { View } from "./geodesic.wgsl";
import { Look, shadeDisk } from "./disk.wgsl";

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> look: Look;
@group(0) @binding(2) var gHit0: texture_2d<f32>;
@group(0) @binding(3) var gHit1: texture_2d<f32>;
@group(0) @binding(4) var gCover: texture_2d<f32>;
// Per-crossing constants baked by refine.wgsl: footprints, and slant/shift.
@group(0) @binding(5) var gFoot: texture_2d<f32>;
@group(0) @binding(6) var gLight: texture_2d<f32>;
@group(0) @binding(7) var noiseTex: texture_3d<f32>;
@group(0) @binding(8) var noiseSampler: sampler;
@group(0) @binding(9) var skyTex: texture_2d<f32>;

fn rotatePlane(p: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(c * p.x + s * p.y, -s * p.x + c * p.y);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(gHit0, 0));
  let texel = clamp(vec2i(uv * vec2f(dims)), vec2i(0), dims - vec2i(1));

  // A second crossing only exists behind a first, so a pixel with no first
  // crossing (sky and shadow, most of the frame) skips the rest of the
  // G-buffer.
  let raw0 = textureLoad(gHit0, texel, 0).xy;
  var raw1 = vec2f(0.0);
  var foot = vec4f(0.0);
  var light = vec4f(0.0);
  if (length(raw0) > 1.0) {
    raw1 = textureLoad(gHit1, texel, 0).xy;
    foot = textureLoad(gFoot, texel, 0);
    light = textureLoad(gLight, texel, 0);
  }
  let cover = textureLoad(gCover, texel, 0);

  // Front to back: each layer adds its light weighted by how much is still
  // transparent in front of it, and the work stops once nothing shows
  // through. Where the near disk is opaque, the far image and the sky behind
  // it are never shaded.
  //
  // Two explicit calls, not a loop over the crossings: measured, a loop here
  // costs about a quarter more per frame. Only the crossing's position is
  // rotated by the scene's yaw; everything refine baked is yaw-invariant.
  var color = vec3f(0.0);
  var through = 1.0;
  if (length(raw0) > 1.0) {
    let s = shadeDisk(rotatePlane(raw0, look.yaw), light.x, light.y, foot.xy,
      view.diskInner, view.diskOuter, look, noiseTex, noiseSampler);
    color += s.color * cover.x;
    through *= 1.0 - s.alpha * cover.x;
  }
  if (through > 0.01 && length(raw1) > 1.0) {
    let s = shadeDisk(rotatePlane(raw1, look.yaw), light.z, light.w, foot.zw,
      view.diskInner, view.diskOuter, look, noiseTex, noiseSampler);
    color += s.color * cover.y * through;
    through *= 1.0 - s.alpha * cover.y;
  }
  if (through > 0.01) {
    color += textureLoad(skyTex, texel, 0).rgb * through;
  }

  return vec4f(color, 1.0);
}
