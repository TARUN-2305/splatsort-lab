// Head / eye kinematics (an object hierarchy: neck pivot -> head -> eyes).
//
// A "neutral" pose {c, r, u, f} is the eye centre and its right/up/forward axes.
// headPose() applies a head rotation (yaw about the scene's up axis, pitch about the
// neutral right axis) using one of two models:
//   'eye'  - the head rotates about the eye centre (pure rotation of the camera)
//   'neck' - the head rotates about a neck pivot q; the eye centre sits NECK_UP above and
//            NECK_FWD in front of q (Oculus SDK default neck model), so it also translates.
// eye = -1 / 0 / +1 selects left eye / centre / right eye (offset IPD/2 along r).

import { add, sub, scl, mv, mm, rotAxis, deg, norm } from './math.js';

export const NECK_UP_M = 0.075;   // m, Oculus SDK default neck-to-eye vertical
export const NECK_FWD_M = 0.0805; // m, Oculus SDK default neck-to-eye horizontal
export const IPD_M = 0.063;       // m, mean adult IPD (Dodgson 2004)

export function headPose(base, { model = 'neck', yaw = 0, pitch = 0, eye = 0, up = [0, 1, 0], upm = 1, neckScale = 1 } = {}) {
  const R = mm(rotAxis(up, deg(yaw)), rotAxis(base.r, deg(pitch)));
  const r = mv(R, base.r), u = mv(R, base.u), f = mv(R, base.f);
  const o0 = add(scl(base.u, NECK_UP_M * upm * neckScale), scl(base.f, NECK_FWD_M * upm * neckScale));
  const q = sub(base.c, o0);
  let c = model === 'neck' ? add(q, mv(R, o0)) : base.c.slice();
  if (eye) c = add(c, scl(r, (eye * IPD_M * upm) / 2));
  return { c, r, u, f, q };
}

// Eye translation (scene units) caused by a head rotation under the neck model.
export const eyeShift = (a, b) => norm(sub(a.c, b.c));

// The pose used to compute the sort order when it lags the render pose by dθ degrees.
export function lagPose(base, { model, axis = 'yaw', dth = 0, eye = 0, up, upm }) {
  return headPose(base, { model, eye, up, upm, yaw: axis === 'yaw' ? -dth : 0, pitch: axis === 'pitch' ? -dth : 0 });
}
