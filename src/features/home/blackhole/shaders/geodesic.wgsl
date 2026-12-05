// Light paths around a Schwarzschild (non-spinning) black hole.
//
// Units: the event horizon has radius 1 (r_s = 2GM/c^2 = 1), so the photon
// sphere sits at r = 1.5 and the shadow's edge at impact parameter 3*sqrt(3)/2.
//
// A photon stays in the plane spanned by its position and direction, so
// instead of marching it through 3D space (thousands of small steps, all of
// them stuck near the horizon) this integrates the photon orbit equation
//
//     u'' + u = 1.5 u^2        u = 1/r, ' = d/d(phi)
//
// inside that plane, with RK4 in the orbital angle. It is smooth everywhere,
// so a few dozen steps per half-turn are exact to well below a pixel, and two
// things fall out for free:
//
// - The accretion disk is the y = 0 plane, which cuts the orbital plane along
//   one line. Disk crossings therefore sit at known angles exactly pi apart;
//   only the radius there has to be interpolated.
// - Escape is exact. As u reaches 0 the ray runs along the radial unit vector
//   at that angle, so the sky direction needs no long march out to "infinity".

export const HORIZON: f32 = 1.0;
// Impact parameter of the photon sphere: rays aimed inside it are captured,
// so on screen it is the edge of the shadow.
export const B_CRIT: f32 = 2.598076211;
export const PI: f32 = 3.14159265359;
export const TAU: f32 = 6.28318530718;

// Radians of orbital angle per RK4 step. The orbit equation is so smooth that
// halving this moves no crossing by more than ~1e-5 r_s.
const STEP: f32 = 0.1;
// About four and a half revolutions. A ray still orbiting after that started
// within e^-28 of the critical impact parameter; it is drawn as captured.
const MAX_STEPS: i32 = 280;

// Camera and disk geometry. Everything a light path depends on lives here,
// so changing any of it means baking the paths again.
export struct View {
  resolution: vec2f,
  // Screen position of the hole in NDC (x right, y up, -1..1). Applied as a
  // lens shift, so an off-centre hole is not stretched by perspective.
  center: vec2f,
  // Camera elevation above the disk plane, in radians.
  pitch: f32,
  // Roll of the image about the screen centre, in radians.
  roll: f32,
  distance: f32,
  // Focal length in NDC units: a ray at screen height y leaves at atan(y/focal).
  focal: f32,
  diskInner: f32,
  diskOuter: f32,
  // +1 or -1: the disk's orbital direction. Part of the bake because the
  // refine pass stores each crossing's Doppler shift, which depends on it.
  spin: f32,
}

export struct Ray {
  origin: vec3f,
  dir: vec3f,
}

export fn cameraRay(uv: vec2f, view: View) -> Ray {
  let aspect = view.resolution.x / max(view.resolution.y, 1.0);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let lens = (ndc - view.center) * vec2f(aspect, 1.0);
  let c = cos(view.roll);
  let s = sin(view.roll);
  let screen = vec2f(lens.x * c - lens.y * s, lens.x * s + lens.y * c);

  let pitch = clamp(view.pitch, -1.5, 1.5);
  let eye = vec3f(0.0, sin(pitch), cos(pitch)) * view.distance;
  let forward = -normalize(eye);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);

  var ray: Ray;
  ray.origin = eye;
  ray.dir = normalize(forward * view.focal + right * screen.x + up * screen.y);
  return ray;
}

// Conserved impact parameter of a camera ray: |position x direction|.
export fn impactParameter(ray: Ray) -> f32 {
  return length(cross(ray.origin, ray.dir));
}

export struct Trace {
  // Disk-plane (x, z) of the first two disk crossings along the ray, nearest
  // first. Zero when absent: no real crossing lies inside the disk's inner edge.
  hit0: vec2f,
  hit1: vec2f,
  // Direction of travel of the traced ray at each crossing. The light itself
  // moves the opposite way, toward the camera.
  dir0: vec3f,
  dir1: vec3f,
  // Asymptotic direction of an escaped ray.
  sky: vec3f,
  hits: i32,
  escaped: bool,
}

fn orbitAccel(u: f32) -> f32 {
  return u * (1.5 * u - 1.0);
}

// Cubic Hermite interpolation across one step. Returns (u, du/dphi) at the
// fraction s of the step; matches RK4's own accuracy closely.
fn hermite(u0: f32, d0: f32, u1: f32, d1: f32, s: f32, h: f32) -> vec2f {
  let s2 = s * s;
  let s3 = s2 * s;
  let value = (2.0 * s3 - 3.0 * s2 + 1.0) * u0
    + (s3 - 2.0 * s2 + s) * h * d0
    + (3.0 * s2 - 2.0 * s3) * u1
    + (s3 - s2) * h * d1;
  let slope = ((6.0 * s2 - 6.0 * s) * u0
    + (3.0 * s2 - 4.0 * s + 1.0) * h * d0
    + (6.0 * s - 6.0 * s2) * u1
    + (3.0 * s2 - 2.0 * s) * h * d1) / h;
  return vec2f(value, slope);
}

export fn traceGeodesic(origin: vec3f, direction: vec3f, inner: f32, outer: f32) -> Trace {
  var result: Trace;

  // Orbital-plane basis: e1 along the start position, e2 along the part of
  // the direction perpendicular to it. Angle phi is measured from e1.
  let r0 = length(origin);
  let e1 = origin / r0;
  let d = normalize(direction);
  let cosB = dot(d, e1);
  let perp = d - e1 * cosB;
  var sinB = length(perp);
  var e2: vec3f;
  if (sinB > 1e-6) {
    e2 = perp / sinB;
  } else {
    // Aimed straight at or away from the hole: every plane through e1 holds
    // the ray. e1 always has a z component here, so this cross is non-zero.
    e2 = normalize(cross(e1, vec3f(1.0, 0.0, 0.0)));
    sinB = 1e-6;
  }

  var u = 1.0 / r0;
  var du = -u * cosB / sinB;
  var phi = 0.0;

  // y(phi) is proportional to cos(phi) e1.y + sin(phi) e2.y, which vanishes at
  // phi = atan2(-e1.y, e2.y) + k*pi. Start from the first root ahead.
  var nextCross = atan2(-e1.y, e2.y);
  nextCross = nextCross - PI * floor(nextCross / PI);
  if (nextCross < 1e-5) {
    nextCross += PI;
  }

  for (var i = 0; i < MAX_STEPS; i++) {
    let h = STEP;
    let k1u = du;
    let k1d = orbitAccel(u);
    let k2u = du + 0.5 * h * k1d;
    let k2d = orbitAccel(u + 0.5 * h * k1u);
    let k3u = du + 0.5 * h * k2d;
    let k3d = orbitAccel(u + 0.5 * h * k2u);
    let k4u = du + h * k3d;
    let k4d = orbitAccel(u + h * k3u);
    let u1 = u + h * (k1u + 2.0 * k2u + 2.0 * k3u + k4u) / 6.0;
    let du1 = du + h * (k1d + 2.0 * k2d + 2.0 * k3d + k4d) / 6.0;

    // Escape inside this step: u reaches 0 where the path is already a
    // straight line, so a linear root is exact enough.
    var stepEnd = phi + h;
    let escapes = u1 <= 0.0;
    if (escapes) {
      stepEnd = phi + h * (u / max(u - u1, 1e-12));
    }

    // At most one crossing per step: the step is far shorter than pi.
    if (nextCross <= stepEnd) {
      let at = hermite(u, du, u1, du1, (nextCross - phi) / h, h);
      let r = 1.0 / max(at.x, 1e-6);
      if (result.hits < 2 && r >= inner && r <= outer) {
        let radial = cos(nextCross) * e1 + sin(nextCross) * e2;
        let tangent = -sin(nextCross) * e1 + cos(nextCross) * e2;
        let point = radial * r;
        // d(point)/d(phi), scaled by u^2 to keep it finite.
        let travel = normalize(tangent * at.x - radial * at.y);
        if (result.hits == 0) {
          result.hit0 = point.xz;
          result.dir0 = travel;
        } else {
          result.hit1 = point.xz;
          result.dir1 = travel;
        }
        result.hits += 1;
      }
      nextCross += PI;
    }

    if (escapes) {
      result.escaped = true;
      result.sky = cos(stepEnd) * e1 + sin(stepEnd) * e2;
      break;
    }
    // Inside the horizon: captured.
    if (u1 >= 1.0) {
      break;
    }

    u = u1;
    du = du1;
    phi += h;
  }

  return result;
}

// Two-float direction encoding: (y, azimuth). Used for the G-buffer, where a
// 16-bit xyz would quantise star positions into visible blocks.
export fn encodeDirection(d: vec3f) -> vec2f {
  return vec2f(d.y, atan2(d.z, d.x));
}

export fn decodeDirection(e: vec2f) -> vec3f {
  let y = clamp(e.x, -1.0, 1.0);
  let horizontal = sqrt(max(1.0 - y * y, 0.0));
  return vec3f(cos(e.y) * horizontal, y, sin(e.y) * horizontal);
}
