// How large one pixel is on the disk, around a baked crossing. Computed once
// per bake by the refine pass and stored, because it depends only on the
// light paths: the per-frame shader reads it back instead of re-deriving it
// from sixteen neighbour loads every frame.

// Of a neighbour's two crossings, the one continuing the same image of the
// disk as p: the nearest. Where the near side of the disk ends, the far side's
// lensed image moves from the second slot to the first between two pixels; a
// plain screen derivative would see a jump of ten units there and blur the
// whole quad.
fn sameImage(hit0: texture_2d<f32>, hit1: texture_2d<f32>, p: vec2f, texel: vec2i, dims: vec2i) -> vec2f {
  let t = clamp(texel, vec2i(0), dims - vec2i(1));
  let a = textureLoad(hit0, t, 0).xy;
  let b = textureLoad(hit1, t, 0).xy;
  let da = select(1e9, distance(a, p), length(a) > 1.0);
  let db = select(1e9, distance(b, p), length(b) > 1.0);
  return select(b, a, da <= db);
}

// A pixel's extent on the disk around crossing p, as (radial units, radians).
// Anisotropic: edge-on, a pixel spans far more radius than angle. Each axis
// takes the smaller of the forward and backward differences, so a silhouette
// on one side does not inflate it. Invariant under the scene's yaw.
export fn crossingFootprint(hit0: texture_2d<f32>, hit1: texture_2d<f32>, p: vec2f, texel: vec2i, dims: vec2i) -> vec2f {
  let r = length(p);
  if (r <= 1.0) {
    return vec2f(0.0);
  }
  let xf = sameImage(hit0, hit1, p, texel + vec2i(1, 0), dims) - p;
  let xb = p - sameImage(hit0, hit1, p, texel - vec2i(1, 0), dims);
  let yf = sameImage(hit0, hit1, p, texel + vec2i(0, 1), dims) - p;
  let yb = p - sameImage(hit0, hit1, p, texel - vec2i(0, 1), dims);
  let gx = select(xb, xf, dot(xf, xf) < dot(xb, xb));
  let gy = select(yb, yf, dot(yf, yf) < dot(yb, yb));
  let drx = dot(p, gx) / r;
  let dry = dot(p, gy) / r;
  let dax = (p.x * gx.y - p.y * gx.x) / (r * r);
  let day = (p.x * gy.y - p.y * gy.x) / (r * r);
  return min(vec2f(max(abs(drx), abs(dry)), max(abs(dax), abs(day))), vec2f(4.0));
}
