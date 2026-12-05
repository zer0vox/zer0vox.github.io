// Everything behind the disk: the lensed star field and the photon ring.
//
// None of it moves unless the scene's yaw changes (pointer, scroll, intro) or
// the ring fades (the intro's ignite, the page's ring and ringHold), so it
// renders into its own target only then, and the per-frame shade pass reads it
// back with one load. At rest that takes the star field, about a third of the
// shade pass, out of every frame.

import { View, B_CRIT, cameraRay, decodeDirection, impactParameter } from "./geodesic.wgsl";
import { Look } from "./disk.wgsl";
import { shadeStars } from "./stars.wgsl";

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> look: Look;
@group(0) @binding(2) var gSky: texture_2d<f32>;
@group(0) @binding(3) var gCover: texture_2d<f32>;

fn rotateY(v: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

// The thin photon ring: light that circled the hole more times than the two
// crossings the bake keeps. It hugs the critical impact parameter, a pixel or
// two wide, brighter on the side whose gas is coming toward us.
fn photonRing(b: f32, bFoot: f32, screen: vec2f) -> vec3f {
  let width = max(bFoot * 0.7, 0.004);
  let x = (b - B_CRIT * 1.003) / width;
  let core = exp(-x * x) * select(1.0, 0.25, x < 0.0);
  let halo = exp(-max(b - B_CRIT, 0.0) / 0.09) * smoothstep(B_CRIT - width, B_CRIT + width, b);
  // Screen-space side of the hole, in the disk's own (un-rolled) frame.
  let side = -look.spin * normalize(screen + vec2f(1e-5)).x;
  let beam = 1.0 + 0.6 * look.doppler * side;
  // The intro lights the ring with the disk; ringHold keeps it lit after the
  // disk has gone out.
  let ignite = max(smoothstep(0.1, 0.6, look.ignite), look.ringHold);
  return vec3f(1.0, 0.84, 0.64) * (core * 0.95 + halo * 0.07) * beam * look.ring * ignite;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(gSky, 0));
  let texel = clamp(vec2i(uv * vec2f(dims)), vec2i(0), dims - vec2i(1));
  let skyRaw = textureLoad(gSky, texel, 0).xy;
  let cover = textureLoad(gCover, texel, 0);

  // Screen derivatives first, in uniform control flow.
  let skyDir = rotateY(decodeDirection(skyRaw), -look.yaw);
  let skyDx = dpdx(skyDir);
  let skyDy = dpdy(skyDir);
  let ray = cameraRay(uv, view);
  let b = impactParameter(ray);
  let bFoot = fwidth(b);

  // Screen offset from the hole in the disk's frame, for the ring's beaming.
  let aspect = view.resolution.x / max(view.resolution.y, 1.0);
  let lens = (vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - view.center) * vec2f(aspect, 1.0);
  let cr = cos(view.roll);
  let sr = sin(view.roll);
  let screen = vec2f(lens.x * cr - lens.y * sr, lens.x * sr + lens.y * cr);

  var color = photonRing(b, bFoot, screen);
  if (skyRaw.x < 2.0) {
    // Sub-pixel shadow edge from the refine pass: the captured share of the
    // pixel is black.
    color += shadeStars(skyDir, skyDx, skyDy, look.stars) * (1.0 - cover.z);
  }
  return vec4f(color, 1.0);
}
