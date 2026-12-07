// Scene representation, procedural test scene, and the antimatter15 ".splat" format.
//
// Canonical scene object (shared by the WebGL renderer, the CPU renderer and the sorter):
//   { name, N,
//     pos:  Float32Array(3N)  world positions
//     cov:  Float32Array(6N)  world covariance  xx xy xz yy yz zz
//     rgba: Uint8Array(4N)    colour + opacity (8 bit, as in .splat files)
//     scale?, quat?           Float32Array(3N), (4N) when known (needed to write .splat)
//     bg:   [r,g,b]           background colour used when compositing
//     up:   [x,y,z]           world "up" (axis of head yaw)
//     upm:  number            scene units per metre (for neck offset and IPD)
//     poses: [{c,r,u,f}]      neutral head poses used by experiments }

import { quatToMat, quatMul, quatAxis, mulberry32, deg, add, mv, rotAxis, mm, normalize, cross, scl, sub } from './math.js';

export function covFromScaleQuat(s, q) {
  const R = quatToMat(q);
  const S = [s[0] * s[0], s[1] * s[1], s[2] * s[2]];
  const out = new Array(6);
  [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].forEach(([i, j], k) => {
    out[k] = R[i * 3] * R[j * 3] * S[0] + R[i * 3 + 1] * R[j * 3 + 1] * S[1] + R[i * 3 + 2] * R[j * 3 + 2] * S[2];
  });
  return out;
}

function pack(name, list, extra) {
  const N = list.length;
  const pos = new Float32Array(3 * N), cov = new Float32Array(6 * N), rgba = new Uint8Array(4 * N);
  const scale = new Float32Array(3 * N), quat = new Float32Array(4 * N);
  list.forEach((g, i) => {
    pos.set(g.p, 3 * i); scale.set(g.s, 3 * i); quat.set(g.q, 4 * i);
    cov.set(covFromScaleQuat(g.s, g.q), 6 * i);
    rgba.set(g.c.map((v) => Math.round(255 * Math.max(0, Math.min(1, v)))), 4 * i);
    rgba[4 * i + 3] = Math.round(255 * Math.max(0, Math.min(1, g.o)));
  });
  return { name, N, pos, cov, rgba, scale, quat, ...extra };
}

// ------------------------------------------------------------------ procedural scene
// A room (floor, three walls), 8 overlapping semi-transparent blob clusters at 1-5 m,
// 600 large low-opacity "floaters" and (optionally) far "sky" splats at 40-80 m.
// Units are metres, +Y is up, the viewer stands at the origin looking down -Z.
export const PROC_PIVOT = [0, 1.5, 0];
export function makeProcedural({ seed = 7, sky = true } = {}) {
  const r = mulberry32(seed);
  const G = [];
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const jit = (a) => quatMul(quatAxis([0, 1, 0], (r() - 0.5) * a), quatAxis([1, 0, 0], (r() - 0.5) * a));
  const randQ = () => { const q = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; const n = Math.hypot(...q); return q.map((v) => v / n); };
  const push = (p, q, s, c, o) => G.push({ p, q, s, c, o });

  for (let i = 0; i < 6000; i++) { // floor y = 0
    const x = -5 + 10 * r(), z = -8 + 10 * r();
    const base = (Math.floor(x) + Math.floor(z)) & 1 ? [0.55, 0.38, 0.22] : [0.32, 0.22, 0.14];
    push([x, 0, z], jit(0.3), [0.08 + 0.08 * r(), 0.006, 0.08 + 0.08 * r()], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.6 + 0.4 * r());
  }
  for (let i = 0; i < 4000; i++) { // back wall z = -8
    const x = -5 + 10 * r(), y = 4 * r();
    const base = Math.floor(y * 2) & 1 ? [0.75, 0.72, 0.62] : [0.45, 0.55, 0.62];
    push([x, y, -8], jit(0.3), [0.12 + 0.08 * r(), 0.12 + 0.08 * r(), 0.006], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.7 + 0.3 * r());
  }
  for (const sx of [-5, 5]) for (let i = 0; i < 2000; i++) { // side walls
    const z = -8 + 10 * r(), y = 4 * r();
    const base = Math.floor(z) & 1 ? [0.62, 0.45, 0.42] : [0.4, 0.42, 0.55];
    push([sx, y, z], jit(0.3), [0.006, 0.12 + 0.08 * r(), 0.12 + 0.08 * r()], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.7 + 0.3 * r());
  }
  const hues = [[0.85, 0.25, 0.2], [0.2, 0.7, 0.3], [0.25, 0.35, 0.9], [0.9, 0.8, 0.2], [0.75, 0.3, 0.8], [0.2, 0.8, 0.85], [0.95, 0.55, 0.15], [0.9, 0.9, 0.9]];
  for (let k = 0; k < 8; k++) { // blob clusters
    const ang = deg(-60 + 120 * (k / 7)) + (r() - 0.5) * 0.2, dist = 1.2 + 3.8 * r();
    const ctr = [Math.sin(ang) * dist, 0.6 + 1.4 * r(), -Math.cos(ang) * dist], rad = 0.25 + 0.3 * r();
    for (let i = 0; i < 2000; i++) {
      let d; do { d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; } while (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 > 1);
      const shade = 0.6 + 0.4 * (0.5 + 0.5 * d[1]);
      push(add(ctr, d.map((v) => v * rad)), randQ(), [0.01 + 0.05 * r(), 0.01 + 0.05 * r(), 0.005 + 0.02 * r()], hues[k].map((v) => clamp01(v * shade + 0.1 * (r() - 0.5))), 0.3 + 0.65 * r());
    }
  }
  for (let i = 0; i < 600; i++) { // floaters
    push([-4 + 8 * r(), 0.2 + 2.8 * r(), -7 + 6.2 * r()], randQ(), [0.1 + 0.3 * r(), 0.1 + 0.3 * r(), 0.05 + 0.2 * r()], [0.4 + 0.4 * r(), 0.4 + 0.4 * r(), 0.4 + 0.4 * r()], 0.05 + 0.2 * r());
  }
  if (sky) for (let i = 0; i < 400; i++) { // far background
    const az = deg(-80 + 160 * r()), el = deg(5 + 60 * r()), R0 = 40 + 40 * r(), s0 = 2 + 4 * r();
    push([Math.sin(az) * Math.cos(el) * R0, 1.5 + Math.sin(el) * R0, -Math.cos(az) * Math.cos(el) * R0], randQ(), [s0, s0, s0 * 0.3], [0.45 + 0.1 * r(), 0.6 + 0.1 * r(), 0.85 + 0.1 * r()], 0.8);
  }
  for (let i = G.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [G[i], G[j]] = [G[j], G[i]]; } // file-like order
  return pack(sky ? 'procedural' : 'procedural-nosky', G, {
    bg: [0.5, 0.5, 0.5], up: [0, 1, 0], upm: 1,
    poses: [-30, -10, 10, 30].map((yaw) => neutralPoseAt(PROC_PIVOT, yaw, -10)),
  });
}

// Neutral head pose (eye centre + axes) for a head whose neck pivot is at `pivot`.
export function neutralPoseAt(pivot, yawDeg, pitchDeg, upm = 1) {
  const R = mm(rotAxis([0, 1, 0], deg(yawDeg)), rotAxis([1, 0, 0], deg(pitchDeg)));
  const r = mv(R, [1, 0, 0]), u = mv(R, [0, 1, 0]), f = mv(R, [0, 0, -1]);
  const c = add(pivot, mv(R, [0, 0.075 * upm, -0.0805 * upm]));
  return { c, r, u, f };
}

// A pose looking at the middle of the scene from outside its central bounding box.
export function defaultPose(scene) {
  const N = scene.N, step = Math.max(1, Math.floor(N / 20000));
  const xs = [[], [], []];
  for (let i = 0; i < N; i += step) for (let k = 0; k < 3; k++) xs[k].push(scene.pos[3 * i + k]);
  const pct = (a, p) => { a.sort((x, y) => x - y); return a[Math.floor(p * (a.length - 1))]; };
  const ctr = xs.map((a) => pct(a.slice(), 0.5));
  const ext = Math.max(...xs.map((a) => pct(a.slice(), 0.9) - pct(a.slice(), 0.1)));
  const up = normalize(scene.up);
  let f = normalize(cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const rgt = normalize(cross(f, up));
  const c = sub(ctr, scl(f, 0.6 * ext));
  return { c, r: rgt, u: up, f };
}

// ------------------------------------------------------------------ .splat format
// antimatter15/splat layout, 32 bytes per splat:
//   f32 x3 position | f32 x3 scale | u8 x4 RGBA | u8 x4 quaternion (w,x,y,z) as q*128+128
export function parseSplat(buf, { name = 'splat', maxSplats = Infinity, up = [0, -1, 0], upm = 1, bg = [0, 0, 0] } = {}) {
  const N = Math.min(Math.floor(buf.byteLength / 32), maxSplats);
  const f = new Float32Array(buf, 0, (N * 32) / 4), u = new Uint8Array(buf, 0, N * 32);
  const pos = new Float32Array(3 * N), cov = new Float32Array(6 * N), rgba = new Uint8Array(4 * N);
  const scale = new Float32Array(3 * N), quat = new Float32Array(4 * N);
  for (let i = 0; i < N; i++) {
    pos[3 * i] = f[8 * i]; pos[3 * i + 1] = f[8 * i + 1]; pos[3 * i + 2] = f[8 * i + 2];
    const s = [f[8 * i + 3], f[8 * i + 4], f[8 * i + 5]];
    let q = [0, 1, 2, 3].map((k) => (u[32 * i + 28 + k] - 128) / 128);
    const n = Math.hypot(...q) || 1; q = q.map((v) => v / n);
    scale.set(s, 3 * i); quat.set(q, 4 * i);
    cov.set(covFromScaleQuat(s, q), 6 * i);
    for (let k = 0; k < 4; k++) rgba[4 * i + k] = u[32 * i + 24 + k];
  }
  const scene = { name, N, pos, cov, rgba, scale, quat, bg, up, upm, poses: [] };
  scene.poses = [defaultPose(scene)];
  return scene;
}

export function writeSplat(scene) {
  if (!scene.scale || !scene.quat) throw new Error('scene has no scale/quat');
  const out = new ArrayBuffer(scene.N * 32), f = new Float32Array(out), u = new Uint8Array(out);
  for (let i = 0; i < scene.N; i++) {
    for (let k = 0; k < 3; k++) { f[8 * i + k] = scene.pos[3 * i + k]; f[8 * i + 3 + k] = scene.scale[3 * i + k]; }
    for (let k = 0; k < 4; k++) {
      u[32 * i + 24 + k] = scene.rgba[4 * i + k];
      u[32 * i + 28 + k] = Math.max(0, Math.min(255, Math.round(scene.quat[4 * i + k] * 128 + 128)));
    }
  }
  return out;
}
