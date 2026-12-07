#!/usr/bin/env node
// Pilot study: "sort-pose / render-pose mismatch" in globally depth-sorted Gaussian splatting.
//
// A CPU reference renderer (3DGS-style EWA splat projection + front-to-back alpha
// compositing, Kerbl et al. 2023) on a procedurally generated scene. The depth ORDER
// is computed from a "sort pose" and a "sort key", the image is rendered from a
// "render pose". Every approximation studied (stale async sort, centre-eye sort shared
// by both eyes, quantised sort keys) is an instance of this mismatch.
//
// Reference image = fresh per-eye float view-space-z sort (what 3DGS models are trained with).
// No dependencies. Usage:  node splatsort_pilot.mjs [outDir]
// This is a PILOT on SYNTHETIC data. Its numbers are not results about real 3DGS scenes.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- constants
const W = 256, H = 256;
const FOVX = (90 * Math.PI) / 180;
const FOC = W / 2 / Math.tan(FOVX / 2);
const BG = [0.5, 0.5, 0.5];
const NECK_UP = 0.075, NECK_FWD = 0.0805; // Oculus SDK default neck-to-eye offsets (m)
const IPD = 0.063;                         // mean adult IPD, Dodgson 2004 (m)
const PIVOT = [0, 1.5, 0];                 // neck pivot in world (m)

// ---------------------------------------------------------------- math helpers
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const deg = (d) => (d * Math.PI) / 180;
function rotYX(yaw, pitch) { // R = Ry(yaw) * Rx(pitch), returns 3x3 row-major
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [cy, sy * sp, sy * cp, 0, cp, -sp, -sy, cy * sp, cy * cp];
}
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
function randRot(r) { // random rotation from a random unit quaternion
  let x = r() * 2 - 1, y = r() * 2 - 1, z = r() * 2 - 1, w = r() * 2 - 1;
  const n = Math.hypot(x, y, z, w); x /= n; y /= n; z /= n; w /= n;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
          2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
          2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}

// ---------------------------------------------------------------- scene
function makeScene({ seed = 7, sky = true } = {}) {
  const r = mulberry32(seed);
  const G = [];
  const push = (p, R, s, c, o) => {
    // Sigma = R diag(s^2) R^T, stored as xx xy xz yy yz zz
    const S = [s[0] * s[0], s[1] * s[1], s[2] * s[2]];
    const cov = [0, 0, 0, 0, 0, 0];
    const idx = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]];
    idx.forEach(([i, j], k) => { cov[k] = R[i * 3] * R[j * 3] * S[0] + R[i * 3 + 1] * R[j * 3 + 1] * S[1] + R[i * 3 + 2] * R[j * 3 + 2] * S[2]; });
    G.push({ p, cov, c, o });
  };
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const jitterRot = (a) => rotYX((r() - 0.5) * a, (r() - 0.5) * a);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  // floor (y = 0)
  for (let i = 0; i < 6000; i++) {
    const x = -5 + 10 * r(), z = -8 + 10 * r();
    const chk = (Math.floor(x) + Math.floor(z)) & 1;
    const base = chk ? [0.55, 0.38, 0.22] : [0.32, 0.22, 0.14];
    push([x, 0, z], jitterRot(0.3), [0.08 + 0.08 * r(), 0.006, 0.08 + 0.08 * r()], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.6 + 0.4 * r());
  }
  // back wall (z = -8) and side walls (x = +-5)
  for (let i = 0; i < 4000; i++) {
    const x = -5 + 10 * r(), y = 4 * r();
    const band = Math.floor(y * 2) & 1;
    const base = band ? [0.75, 0.72, 0.62] : [0.45, 0.55, 0.62];
    push([x, y, -8], jitterRot(0.3), [0.12 + 0.08 * r(), 0.12 + 0.08 * r(), 0.006], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.7 + 0.3 * r());
  }
  for (const sx of [-5, 5]) for (let i = 0; i < 2000; i++) {
    const z = -8 + 10 * r(), y = 4 * r();
    const band = Math.floor(z) & 1;
    const base = band ? [0.62, 0.45, 0.42] : [0.40, 0.42, 0.55];
    push([sx, y, z], jitterRot(0.3), [0.006, 0.12 + 0.08 * r(), 0.12 + 0.08 * r()], base.map((v) => clamp01(v + 0.08 * (r() - 0.5))), 0.7 + 0.3 * r());
  }
  // object clusters: overlapping semi-transparent ellipsoidal blobs at 1-5 m
  const hues = [[0.85, 0.25, 0.2], [0.2, 0.7, 0.3], [0.25, 0.35, 0.9], [0.9, 0.8, 0.2], [0.75, 0.3, 0.8], [0.2, 0.8, 0.85], [0.95, 0.55, 0.15], [0.9, 0.9, 0.9]];
  for (let k = 0; k < 8; k++) {
    const ang = deg(-60 + 120 * (k / 7)) + (r() - 0.5) * 0.2;
    const dist = 1.2 + 3.8 * r();
    const ctr = [Math.sin(ang) * dist, 0.6 + 1.4 * r(), -Math.cos(ang) * dist];
    const rad = 0.25 + 0.3 * r();
    for (let i = 0; i < 2000; i++) {
      let d; do { d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; } while (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 > 1);
      const p = add(ctr, scl(d, rad));
      const s = [0.01 + 0.05 * r(), 0.01 + 0.05 * r(), 0.005 + 0.02 * r()];
      const shade = 0.6 + 0.4 * (0.5 + 0.5 * d[1]);
      push(p, randRot(r), s, hues[k].map((v) => clamp01(v * shade + 0.1 * (r() - 0.5))), 0.3 + 0.65 * r());
    }
  }
  // large low-opacity "floaters" (typical of optimised 3DGS scenes)
  for (let i = 0; i < 600; i++) {
    const p = [-4 + 8 * r(), 0.2 + 2.8 * r(), -7 + 6.2 * r()];
    const s = [0.1 + 0.3 * r(), 0.1 + 0.3 * r(), 0.05 + 0.2 * r()];
    push(p, randRot(r), s, [0.4 + 0.4 * r(), 0.4 + 0.4 * r(), 0.4 + 0.4 * r()], 0.05 + 0.2 * r());
  }
  // far background "sky" splats (creates a large depth range, as in outdoor captures)
  if (sky) for (let i = 0; i < 400; i++) {
    const az = deg(-80 + 160 * r()), el = deg(5 + 60 * r()), R0 = 40 + 40 * r();
    const p = [Math.sin(az) * Math.cos(el) * R0, 1.5 + Math.sin(el) * R0, -Math.cos(az) * Math.cos(el) * R0];
    const s0 = 2 + 4 * r();
    push(p, randRot(r), [s0, s0, s0 * 0.3], [0.45 + 0.1 * r(), 0.6 + 0.1 * r(), 0.85 + 0.1 * r()], 0.8);
  }
  // shuffle so that ties in quantised keys break in an arbitrary (file-like) order
  for (let i = G.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [G[i], G[j]] = [G[j], G[i]]; }
  const N = G.length;
  const pos = new Float64Array(3 * N), cov = new Float64Array(6 * N), col = new Float32Array(3 * N), opa = new Float32Array(N);
  G.forEach((g, i) => { pos.set(g.p, 3 * i); cov.set(g.cov, 6 * i); col.set(g.c, 3 * i); opa[i] = g.o; });
  return { N, pos, cov, col, opa };
}

// ---------------------------------------------------------------- head / eye poses
// model 'eye': head rotates about the eye centre. model 'neck': head rotates about a neck
// pivot, the eye centre sits NECK_UP above and NECK_FWD in front of it (Oculus SDK default).
function pose(model, yawDeg, pitchDeg, eyeSide = 0) {
  const R = rotYX(deg(yawDeg), deg(pitchDeg));
  const right = mv(R, [1, 0, 0]), up = mv(R, [0, 1, 0]), fwd = mv(R, [0, 0, -1]);
  const off = [0, NECK_UP, -NECK_FWD];
  const eye0 = add(PIVOT, off); // eye position at yaw = pitch = 0
  let c = model === 'neck' ? add(PIVOT, mv(R, off)) : eye0;
  c = add(c, scl(right, (eyeSide * IPD) / 2));
  return { c, right, up, fwd, q: PIVOT };
}

// ---------------------------------------------------------------- sorting
function sortKeys(S, P, key) {
  const k = new Float64Array(S.N);
  for (let i = 0; i < S.N; i++) {
    const x = S.pos[3 * i], y = S.pos[3 * i + 1], z = S.pos[3 * i + 2];
    if (key === 'z') k[i] = P.fwd[0] * (x - P.c[0]) + P.fwd[1] * (y - P.c[1]) + P.fwd[2] * (z - P.c[2]);
    else if (key === 'radial') k[i] = Math.hypot(x - P.c[0], y - P.c[1], z - P.c[2]);
    else if (key === 'pivot') k[i] = Math.hypot(x - P.q[0], y - P.q[1], z - P.q[2]);
    else throw new Error(key);
  }
  return k;
}
// quant: {mode:'float'} | {mode:'linear'|'log', bits}
function sortOrder(S, P, key, quant = { mode: 'float' }) {
  const k = sortKeys(S, P, key);
  const N = S.N;
  if (quant.mode === 'float') {
    const idx = Array.from({ length: N }, (_, i) => i);
    idx.sort((a, b) => k[a] - k[b] || a - b);
    return Int32Array.from(idx);
  }
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) v[i] = quant.mode === 'log' ? Math.log(Math.max(k[i], 0.05)) : k[i];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  const levels = 2 ** quant.bits - 1;
  const comp = new Float64Array(N);
  for (let i = 0; i < N; i++) comp[i] = Math.floor(((v[i] - lo) / (hi - lo)) * levels) * N + i; // stable tie-break
  comp.sort();
  const out = new Int32Array(N);
  for (let i = 0; i < N; i++) out[i] = comp[i] % N;
  return out;
}

// ---------------------------------------------------------------- rendering
function project(S, P) {
  const N = S.N;
  const u = new Float32Array(N), v = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), C = new Float32Array(N), rad = new Int32Array(N);
  const vis = new Uint8Array(N);
  const V = [P.right, P.up, P.fwd];
  for (let i = 0; i < N; i++) {
    const d = [S.pos[3 * i] - P.c[0], S.pos[3 * i + 1] - P.c[1], S.pos[3 * i + 2] - P.c[2]];
    const tx = V[0][0] * d[0] + V[0][1] * d[1] + V[0][2] * d[2];
    const ty = V[1][0] * d[0] + V[1][1] * d[1] + V[1][2] * d[2];
    const tz = V[2][0] * d[0] + V[2][1] * d[1] + V[2][2] * d[2];
    if (tz < 0.2) continue;
    // M = J * V  (2x3), J = d(u,v)/d(tx,ty,tz) with v pointing down
    const j00 = FOC / tz, j02 = (-FOC * tx) / (tz * tz), j11 = -FOC / tz, j12 = (FOC * ty) / (tz * tz);
    const m0 = [j00 * V[0][0] + j02 * V[2][0], j00 * V[0][1] + j02 * V[2][1], j00 * V[0][2] + j02 * V[2][2]];
    const m1 = [j11 * V[1][0] + j12 * V[2][0], j11 * V[1][1] + j12 * V[2][1], j11 * V[1][2] + j12 * V[2][2]];
    const c6 = S.cov.subarray(6 * i, 6 * i + 6);
    const Sg = [[c6[0], c6[1], c6[2]], [c6[1], c6[3], c6[4]], [c6[2], c6[4], c6[5]]];
    const sm = (m, n) => { let s = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += m[a] * Sg[a][b] * n[b]; return s; };
    const a = sm(m0, m0) + 0.3, b = sm(m0, m1), c = sm(m1, m1) + 0.3;
    const det = a * c - b * b;
    if (det <= 0) continue;
    const mid = 0.5 * (a + c), lam = mid + Math.sqrt(Math.max(0.1, mid * mid - det));
    const r = Math.ceil(3 * Math.sqrt(lam));
    const px = W / 2 + (FOC * tx) / tz, py = H / 2 - (FOC * ty) / tz;
    if (px + r < 0 || px - r >= W || py + r < 0 || py - r >= H) continue;
    u[i] = px; v[i] = py; A[i] = c / det; B[i] = -b / det; C[i] = a / det; rad[i] = Math.min(r, 2 * W); vis[i] = 1;
  }
  return { u, v, A, B, C, rad, vis };
}
function render(S, renderPose, order) {
  const pr = project(S, renderPose);
  const img = new Float32Array(3 * W * H), T = new Float32Array(W * H).fill(1);
  for (let n = 0; n < order.length; n++) {
    const i = order[n];
    if (!pr.vis[i]) continue;
    const cu = pr.u[i], cv = pr.v[i], r = pr.rad[i], Ai = pr.A[i], Bi = pr.B[i], Ci = pr.C[i], o = S.opa[i];
    const cr = S.col[3 * i], cg = S.col[3 * i + 1], cb = S.col[3 * i + 2];
    const x0 = Math.max(0, Math.floor(cu - r)), x1 = Math.min(W - 1, Math.ceil(cu + r));
    const y0 = Math.max(0, Math.floor(cv - r)), y1 = Math.min(H - 1, Math.ceil(cv + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cv;
      for (let x = x0; x <= x1; x++) {
        const p = y * W + x, t = T[p];
        if (t < 1e-4) continue;
        const dx = x + 0.5 - cu;
        const power = -0.5 * (Ai * dx * dx + Ci * dy * dy) - Bi * dx * dy;
        if (power > 0) continue;
        const al = Math.min(0.99, o * Math.exp(power));
        if (al < 1 / 255) continue;
        const w = t * al;
        img[3 * p] += w * cr; img[3 * p + 1] += w * cg; img[3 * p + 2] += w * cb;
        T[p] = t * (1 - al);
      }
    }
  }
  for (let p = 0; p < W * H; p++) for (let ch = 0; ch < 3; ch++) img[3 * p + ch] += T[p] * BG[ch];
  return img;
}

// ---------------------------------------------------------------- metrics
function metrics(img, ref) {
  let se = 0, bad2 = 0, bad5 = 0;
  for (let p = 0; p < W * H; p++) {
    let m = 0;
    for (let ch = 0; ch < 3; ch++) { const d = img[3 * p + ch] - ref[3 * p + ch]; se += d * d; m = Math.max(m, Math.abs(d)); }
    if (m > 2 / 255) bad2++;
    if (m > 0.05) bad5++;
  }
  const mse = se / (3 * W * H);
  // psnr is null when the image is bit-identical to the reference (JSON has no Infinity)
  return { identical: mse === 0, psnr: mse === 0 ? null : 10 * Math.log10(1 / mse), pxOver2of255: bad2 / (W * H), pxOver5pct: bad5 / (W * H) };
}
// fraction of ordered pairs (among splats visible in the render pose) that are inverted
// relative to the reference order: normalised Kendall tau distance, O(n log n) merge count.
function inversionRate(order, refOrder, vis) {
  const rank = new Int32Array(refOrder.length);
  let m = 0;
  for (let n = 0; n < refOrder.length; n++) if (vis[refOrder[n]]) rank[refOrder[n]] = m++;
  const seq = []; for (const i of order) if (vis[i]) seq.push(rank[i]);
  let inv = 0; const tmp = new Int32Array(seq.length); const a = Int32Array.from(seq);
  for (let w = 1; w < a.length; w *= 2) for (let lo = 0; lo < a.length; lo += 2 * w) {
    const mid = Math.min(lo + w, a.length), hi = Math.min(lo + 2 * w, a.length);
    let i = lo, j = mid, k = lo;
    while (i < mid && j < hi) { if (a[i] <= a[j]) tmp[k++] = a[i++]; else { tmp[k++] = a[j++]; inv += mid - i; } }
    while (i < mid) tmp[k++] = a[i++]; while (j < hi) tmp[k++] = a[j++];
    for (let t = lo; t < hi; t++) a[t] = tmp[t];
  }
  const n = a.length;
  return inv / ((n * (n - 1)) / 2);
}

// ---------------------------------------------------------------- PNG output
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function writePNG(file, panels) { // panels: array of Float32 RGB images (W x H), laid side by side
  const PW = W * panels.length, raw = Buffer.alloc((PW * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (PW * 3 + 1)] = 0;
    panels.forEach((img, k) => { for (let x = 0; x < W; x++) for (let ch = 0; ch < 3; ch++) raw[y * (PW * 3 + 1) + 1 + (k * W + x) * 3 + ch] = Math.round(255 * Math.max(0, Math.min(1, img[3 * (y * W + x) + ch]))); });
  }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(PW, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
function errMap(img, ref, gain = 4) { // grey-level |difference| x gain, shown in a red-yellow ramp
  const e = new Float32Array(3 * W * H);
  for (let p = 0; p < W * H; p++) {
    const m = Math.min(1, gain * Math.max(Math.abs(img[3 * p] - ref[3 * p]), Math.abs(img[3 * p + 1] - ref[3 * p + 1]), Math.abs(img[3 * p + 2] - ref[3 * p + 2])));
    e[3 * p] = Math.min(1, 2 * m); e[3 * p + 1] = Math.max(0, 2 * m - 1); e[3 * p + 2] = 0;
  }
  return e;
}

// ---------------------------------------------------------------- experiments
const rows = [];
const log = (o) => { rows.push(o); console.log(JSON.stringify(o)); };
const t0 = Date.now();
const scene = makeScene({ sky: true });
console.error(`scene: ${scene.N} splats`);
const YAWS = [-30, -10, 10, 30], PITCH = -10;
const DTH = [0, 0.5, 1, 2, 4, 8, 16, 32];

// E1: stale sort. Sort pose lags the render pose by dθ of head yaw.
for (const model of ['eye', 'neck']) {
  for (const yaw of YAWS) {
    const R = pose(model, yaw, PITCH);
    const refOrder = sortOrder(scene, R, 'z');
    const ref = render(scene, R, refOrder);
    const vis = project(scene, R).vis;
    for (const key of model === 'neck' ? ['z', 'radial', 'pivot'] : ['z', 'radial']) {
      for (const dth of DTH) {
        const Sp = pose(model, yaw - dth, PITCH);
        const ord = sortOrder(scene, Sp, key);
        const img = render(scene, R, ord);
        log({ exp: 'E1_stale', model, key, yaw, dth, ...metrics(img, ref), inv: inversionRate(ord, refOrder, vis) });
        if (model === 'neck' && yaw === 10 && (dth === 0 || dth === 8 || dth === 32) && key !== 'pivot') {
          writePNG(path.join(OUT, `E1_${model}_${key}_dth${dth}.png`), [ref, img, errMap(img, ref)]);
        }
      }
    }
  }
}

// E2: one sort from the centre eye reused for the left eye (no staleness).
for (const yaw of YAWS) {
  const L = pose('neck', yaw, PITCH, -1), Cn = pose('neck', yaw, PITCH, 0);
  const refOrder = sortOrder(scene, L, 'z');
  const ref = render(scene, L, refOrder);
  const vis = project(scene, L).vis;
  for (const key of ['z', 'radial', 'pivot']) {
    for (const src of ['own-eye', 'centre-eye']) {
      const ord = sortOrder(scene, src === 'own-eye' ? L : Cn, key);
      log({ exp: 'E2_stereo', key, src, yaw, ...metrics(render(scene, L, ord), ref), inv: inversionRate(ord, refOrder, vis) });
    }
  }
}

// E3: quantised view-z key (fresh sort), linear vs log encoding, with / without far splats.
for (const sky of [true, false]) {
  const S = sky ? scene : makeScene({ sky: false });
  for (const yaw of YAWS) {
    const R = pose('neck', yaw, PITCH);
    const refOrder = sortOrder(S, R, 'z');
    const ref = render(S, R, refOrder);
    const vis = project(S, R).vis;
    for (const mode of ['linear', 'log']) for (const bits of [8, 10, 12, 14, 16]) {
      const ord = sortOrder(S, R, 'z', { mode, bits });
      log({ exp: 'E3_quant', sky, mode, bits, yaw, ...metrics(render(S, R, ord), ref), inv: inversionRate(ord, refOrder, vis) });
    }
  }
}

fs.writeFileSync(path.join(OUT, 'pilot_results.json'), JSON.stringify(rows, null, 1));
console.error(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${rows.length} rows -> ${OUT}`);
