// Run once after each bake. Two jobs:
//
// 1. Edge refinement. Most pixels sit inside one smooth region of a light-path
//    map, but along the shadow and the disk's silhouettes a single centre ray
//    decides the whole pixel, which aliases into stair steps on the brightest
//    curves of the image. Pixels whose neighbours disagree are re-traced with a
//    3x3 grid of rays, and the shared coverage of each layer is stored.
// 2. Per-crossing constants. Each crossing's pixel footprint on the disk, how
//    steeply the light crosses the disk plane, and its relativistic shift all
//    depend on the light path alone (they are invariant under the scene's
//    yaw), so they are computed here once instead of in every frame.
//
// Outputs: cover = (first-crossing coverage, second-crossing coverage, captured
// share); foot = (footprint of crossing 0, footprint of crossing 1);
// light = (slant 0, shift 0, slant 1, shift 1).

import { View, cameraRay, decodeDirection, traceGeodesic } from "./geodesic.wgsl";
import { crossingFootprint } from "./footprint.wgsl";
import { orbitalShift } from "./disk.wgsl";

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var gHit0: texture_2d<f32>;
@group(0) @binding(2) var gHit1: texture_2d<f32>;
@group(0) @binding(3) var gSky: texture_2d<f32>;
@group(0) @binding(4) var gDirs: texture_2d<f32>;

const SUB: i32 = 3;
// A jump in crossing radius this large between neighbours means the first
// crossing changed from one image of the disk to another.
const RADIUS_JUMP: f32 = 1.5;

struct Sample {
  hit0: bool,
  hit1: bool,
  captured: bool,
  r0: f32,
}

struct RefineOut {
  @location(0) cover: vec4f,
  @location(1) foot: vec4f,
  @location(2) light: vec4f,
}

fn load(texel: vec2i) -> Sample {
  var s: Sample;
  let p0 = textureLoad(gHit0, texel, 0).xy;
  let p1 = textureLoad(gHit1, texel, 0).xy;
  s.r0 = length(p0);
  s.hit0 = s.r0 > 1.0;
  s.hit1 = length(p1) > 1.0;
  s.captured = textureLoad(gSky, texel, 0).x >= 2.0;
  return s;
}

// Coverage of each layer: exact flags inside a region, re-traced at an edge.
fn coverage(texel: vec2i, dims: vec2i, center: Sample) -> vec4f {
  var edge = false;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let n = load(clamp(texel + vec2i(dx, dy), vec2i(0), dims - vec2i(1)));
      if (n.hit0 != center.hit0 || n.hit1 != center.hit1 || n.captured != center.captured) {
        edge = true;
      }
      if (n.hit0 && center.hit0 && abs(n.r0 - center.r0) > RADIUS_JUMP) {
        edge = true;
      }
    }
  }

  if (!edge) {
    return vec4f(f32(center.hit0), f32(center.hit1), f32(center.captured), 0.0);
  }

  var hit0 = 0.0;
  var hit1 = 0.0;
  var captured = 0.0;
  for (var sy = 0; sy < SUB; sy++) {
    for (var sx = 0; sx < SUB; sx++) {
      let offset = (vec2f(f32(sx), f32(sy)) + vec2f(0.5)) / f32(SUB);
      let subUv = (vec2f(texel) + offset) / vec2f(dims);
      let ray = cameraRay(subUv, view);
      let t = traceGeodesic(ray.origin, ray.dir, view.diskInner, view.diskOuter);
      hit0 += select(0.0, 1.0, t.hits > 0);
      hit1 += select(0.0, 1.0, t.hits > 1);
      captured += select(1.0, 0.0, t.escaped);
    }
  }
  let n = f32(SUB * SUB);
  return vec4f(hit0 / n, hit1 / n, captured / n, 1.0);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> RefineOut {
  let dims = vec2i(textureDimensions(gHit0, 0));
  let texel = clamp(vec2i(uv * vec2f(dims)), vec2i(0), dims - vec2i(1));
  let center = load(texel);

  var out: RefineOut;
  out.cover = coverage(texel, dims, center);
  out.foot = vec4f(0.0);
  out.light = vec4f(0.0);
  if (center.hit0) {
    let p0 = textureLoad(gHit0, texel, 0).xy;
    let dirs = textureLoad(gDirs, texel, 0);
    let travel0 = decodeDirection(dirs.xy);
    out.foot = vec4f(crossingFootprint(gHit0, gHit1, p0, texel, dims), 0.0, 0.0);
    out.light = vec4f(abs(travel0.y), orbitalShift(p0, travel0, view.spin), 0.0, 0.0);
    if (center.hit1) {
      let p1 = textureLoad(gHit1, texel, 0).xy;
      let travel1 = decodeDirection(dirs.zw);
      out.foot = vec4f(out.foot.xy, crossingFootprint(gHit0, gHit1, p1, texel, dims));
      out.light = vec4f(out.light.xy, abs(travel1.y), orbitalShift(p1, travel1, view.spin));
    }
  }
  return out;
}
