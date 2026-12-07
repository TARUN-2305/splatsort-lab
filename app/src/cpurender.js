// CPU reference splat renderer (3DGS-style EWA projection, front-to-back compositing).
// It follows the same maths as the WebGL shader so the two can cross-check each other.
// Used by the Node tools, the browser self-test, and as a fallback experiment backend.

import { NEAR } from './sort.js';

export function makeView(W, H, fovxDeg) {
  const fx = W / 2 / Math.tan((fovxDeg * Math.PI) / 360);
  return { W, H, fx, fy: fx, fovx: fovxDeg };
}

// Per-splat screen-space ellipse for pose P. vis[i] = 1 if the splat can touch the image.
export function project(scene, P, view) {
  const { N, pos, cov } = scene, { W, H, fx, fy } = view;
  const u = new Float32Array(N), v = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), C = new Float32Array(N), rad = new Float32Array(N);
  const vis = new Uint8Array(N);
  const [r0, r1, r2] = P.r, [u0, u1, u2] = P.u, [f0, f1, f2] = P.f;
  const limx = (1.3 * W) / 2 / fx, limy = (1.3 * H) / 2 / fy; // 1.3 x tan(half FOV), as in 3DGS
  for (let i = 0; i < N; i++) {
    const dx = pos[3 * i] - P.c[0], dy = pos[3 * i + 1] - P.c[1], dz = pos[3 * i + 2] - P.c[2];
    const tz = f0 * dx + f1 * dy + f2 * dz;
    if (tz < NEAR) continue;
    const tx = r0 * dx + r1 * dy + r2 * dz, ty = u0 * dx + u1 * dy + u2 * dz;
    // Jacobian evaluated at the view-clamped position (3DGS computeCov2D) so that splats far
    // outside the frustum at grazing angles do not blow up into screen-filling ellipses.
    const jx = Math.min(limx, Math.max(-limx, tx / tz)), jy = Math.min(limy, Math.max(-limy, ty / tz));
    // rows of M = J * V (2x3); J is the Jacobian of (px, py) w.r.t. view coords, py points down
    const a0 = fx / tz, a2 = (-fx * jx) / tz, b1 = -fy / tz, b2 = (fy * jy) / tz;
    const m0x = a0 * r0 + a2 * f0, m0y = a0 * r1 + a2 * f1, m0z = a0 * r2 + a2 * f2;
    const m1x = b1 * u0 + b2 * f0, m1y = b1 * u1 + b2 * f1, m1z = b1 * u2 + b2 * f2;
    const c0 = cov[6 * i], c1 = cov[6 * i + 1], c2 = cov[6 * i + 2], c3 = cov[6 * i + 3], c4 = cov[6 * i + 4], c5 = cov[6 * i + 5];
    const s0x = c0 * m0x + c1 * m0y + c2 * m0z, s0y = c1 * m0x + c3 * m0y + c4 * m0z, s0z = c2 * m0x + c4 * m0y + c5 * m0z;
    const s1x = c0 * m1x + c1 * m1y + c2 * m1z, s1y = c1 * m1x + c3 * m1y + c4 * m1z, s1z = c2 * m1x + c4 * m1y + c5 * m1z;
    const a = m0x * s0x + m0y * s0y + m0z * s0z + 0.3;
    const b = m0x * s1x + m0y * s1y + m0z * s1z;
    const c = m1x * s1x + m1y * s1y + m1z * s1z + 0.3;
    const det = a * c - b * b;
    if (!(det > 0)) continue;
    const mid = 0.5 * (a + c), lam = mid + Math.sqrt(Math.max(0.1, mid * mid - det));
    const r = Math.ceil(3 * Math.sqrt(lam));
    const px = W / 2 + (fx * tx) / tz, py = H / 2 - (fy * ty) / tz;
    if (px + r < 0 || px - r > W || py + r < 0 || py - r > H) continue;
    u[i] = px; v[i] = py; A[i] = c / det; B[i] = -b / det; C[i] = a / det; rad[i] = r; vis[i] = 1;
  }
  return { u, v, A, B, C, rad, vis };
}

// Returns Float32Array(3*W*H), rows top to bottom, composited over scene.bg.
export function renderCPU(scene, P, order, view, bg = scene.bg) {
  const { W, H } = view, pr = project(scene, P, view);
  const img = new Float32Array(3 * W * H), T = new Float32Array(W * H).fill(1);
  const rgba = scene.rgba;
  for (let n = 0; n < order.length; n++) {
    const i = order[n];
    if (!pr.vis[i]) continue;
    const cu = pr.u[i], cv = pr.v[i], r = pr.rad[i], Ai = pr.A[i], Bi = pr.B[i], Ci = pr.C[i];
    const o = rgba[4 * i + 3] / 255, cr = rgba[4 * i] / 255, cg = rgba[4 * i + 1] / 255, cb = rgba[4 * i + 2] / 255;
    // pixels whose centres lie inside the [c-r, c+r] square (same coverage as the GPU quad)
    const x0 = Math.max(0, Math.ceil(cu - r - 0.5)), x1 = Math.min(W - 1, Math.floor(cu + r - 0.5));
    const y0 = Math.max(0, Math.ceil(cv - r - 0.5)), y1 = Math.min(H - 1, Math.floor(cv + r - 0.5));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cv;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cu;
        const power = -0.5 * (Ai * dx * dx + Ci * dy * dy) - Bi * dx * dy;
        if (power > 0) continue;
        const al = Math.min(0.99, o * Math.exp(power));
        if (al < 1 / 255) continue;
        const p = y * W + x, w = T[p] * al;
        img[3 * p] += w * cr; img[3 * p + 1] += w * cg; img[3 * p + 2] += w * cb;
        T[p] *= 1 - al;
      }
    }
  }
  for (let p = 0; p < W * H; p++) for (let ch = 0; ch < 3; ch++) img[3 * p + ch] += T[p] * bg[ch];
  return img;
}
