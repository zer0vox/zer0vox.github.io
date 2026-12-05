// Bakes every pixel's light path once: where it crosses the disk (twice at
// most) and where it ends up on the sky. The per-frame shader only reads this,
// so the expensive part runs again only when the camera or the canvas changes.

import { View, cameraRay, encodeDirection, traceGeodesic } from "./geodesic.wgsl";

@group(0) @binding(0) var<uniform> view: View;

// Sky value written for captured rays. A real encoded direction has |y| <= 1.
const CAPTURED: f32 = 4.0;

struct GBuffer {
  @location(0) hit0: vec2f,
  @location(1) hit1: vec2f,
  @location(2) sky: vec2f,
  @location(3) dirs: vec4f,
}

@fragment fn fs_main(@location(0) uv: vec2f) -> GBuffer {
  let ray = cameraRay(uv, view);
  let traced = traceGeodesic(ray.origin, ray.dir, view.diskInner, view.diskOuter);

  var out: GBuffer;
  out.hit0 = traced.hit0;
  out.hit1 = traced.hit1;
  out.sky = select(vec2f(CAPTURED, 0.0), encodeDirection(traced.sky), traced.escaped);
  out.dirs = vec4f(encodeDirection(traced.dir0), encodeDirection(traced.dir1));
  return out;
}
