// Experiment protocol shared by the browser runner (GPU backend) and tools/cpu_eval.mjs
// (CPU backend). A backend is { name, image(order, P, view, bg, slot) -> Float32Array RGB }.
//
//   E1 stale sort    sort pose lags the render pose by dθ (yaw or pitch), per key / head model
//   E2 stereo        left/right eye rendered with its own sort vs the centre-eye sort
//   E3 quantisation  linear vs log b-bit keys (+ float32 / float16 keys), fresh sort
//   E4 playback      head-turn trace at 90 Hz, async sort with interval/latency, per-frame error + flicker
//   T  timing        sort time per key encoding
// Reference = fresh, per-eye, full-precision (float64) view-z global sort at the render pose.

import { headPose, lagPose, eyeShift } from './pose.js';
import { sortOrder } from './sort.js';
import { compare, inversionRate, flicker } from './metrics.js';
import { project, makeView, renderCPU } from './cpurender.js';

export const DEFAULT_CONFIG = {
  view: { W: 512, H: 512, fovx: 90 },
  maxPoses: 12,
  e1: { dth: [0, 0.25, 0.5, 1, 2, 4, 8, 16, 32], axes: ['yaw'], models: { eye: ['z', 'radial'], neck: ['z', 'radial', 'pivot'] } },
  e2: { keys: ['z', 'radial', 'pivot'], eyes: [-1, 1] },
  e3: { keys: ['z'], modes: ['linear', 'linvis', 'log'], bits: [8, 10, 12, 14, 16, 20], floatModes: ['f32', 'f16'] },
  e4: {
    fps: 90, poses: 1, keys: ['z', 'radial', 'pivot'],
    sorts: [{ intervalMs: 0, latencyMs: 0 }, { intervalMs: 11.1, latencyMs: 11.1 }, { intervalMs: 33.3, latencyMs: 33.3 }, { intervalMs: 100, latencyMs: 100 }, { intervalMs: 250, latencyMs: 250 }],
    // minimum-jerk head yaw turns (deg, s); peak speed = 1.875 * |Δyaw| / dur
    trace: [{ hold: 0.2 }, { to: 30, dur: 0.6 }, { hold: 0.3 }, { to: -30, dur: 0.8 }, { hold: 0.3 }, { to: 20, dur: 0.4 }, { hold: 0.4 }],
  },
  timing: { reps: 15, configs: [{ mode: 'exact' }, { mode: 'f32' }, { mode: 'f16' }, { mode: 'linear', bits: 16 }, { mode: 'linear', bits: 12 }, { mode: 'log', bits: 16 }, { mode: 'linear', bits: 20 }] },
  snapshots: true,
};

const tick = () => new Promise((r) => setTimeout(r, 0));
const ctx = (scene) => ({ up: scene.up, upm: scene.upm });

// ------------------------------------------------------------------ head trace
export function headTrace(spec) {
  const segs = []; let t = 0, yaw = 0;
  for (const s of spec) {
    if (s.hold) { segs.push({ t0: t, t1: t + s.hold, y0: yaw, y1: yaw }); t += s.hold; }
    else { segs.push({ t0: t, t1: t + s.dur, y0: yaw, y1: s.to }); t += s.dur; yaw = s.to; }
  }
  const yawAt = (tt) => {
    const s = segs.find((g) => tt <= g.t1) || segs[segs.length - 1];
    const u = Math.min(1, Math.max(0, (tt - s.t0) / (s.t1 - s.t0 || 1)));
    return s.y0 + (s.y1 - s.y0) * (10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5);
  };
  return { duration: t, yawAt };
}
// Index of the sort whose result is on screen at time t (ms): latest k with k*I + L <= t.
export function sortStartAt(tMs, { intervalMs, latencyMs }) {
  if (!intervalMs) return tMs; // synchronous sort every frame
  const k = Math.floor((tMs - latencyMs) / intervalMs);
  return Math.max(0, k) * intervalMs;
}

// ------------------------------------------------------------------ condition counting
export function countWork(scene, cfg, exps) {
  const P = Math.min(cfg.maxPoses, scene.poses.length);
  let n = 0;
  if (exps.includes('e1')) for (const m of Object.keys(cfg.e1.models)) n += P * cfg.e1.axes.length * cfg.e1.models[m].length * cfg.e1.dth.length;
  if (exps.includes('e2')) n += P * cfg.e2.eyes.length * cfg.e2.keys.length * 2;
  if (exps.includes('e3')) n += P * cfg.e3.keys.length * (cfg.e3.modes.length * cfg.e3.bits.length + cfg.e3.floatModes.length);
  if (exps.includes('e4')) { const fr = Math.round(headTrace(cfg.e4.trace).duration * cfg.e4.fps); n += Math.min(cfg.e4.poses, P) * fr * (1 + cfg.e4.keys.length * cfg.e4.sorts.length); }
  if (exps.includes('timing')) n += cfg.timing.configs.length * 3;
  return n;
}

// ------------------------------------------------------------------ runner
export async function runExperiments({ scene, cfg = DEFAULT_CONFIG, backend, exps = ['e1', 'e2', 'e3'], onRow = () => {}, onProgress = () => {}, onSnapshot = null, shouldStop = () => false }) {
  const view = makeView(cfg.view.W, cfg.view.H, cfg.view.fovx), bg = scene.bg, C = ctx(scene);
  const poses = scene.poses.slice(0, cfg.maxPoses);
  const total = countWork(scene, cfg, exps);
  let done = 0;
  const base = { scene: scene.name, N: scene.N, backend: backend.name, W: view.W, H: view.H, fovx: view.fovx };
  const step = async () => { done++; onProgress(done, total); if (done % 2 === 0) await tick(); if (shouldStop()) throw new Error('stopped'); };
  const measure = (img, ref, order, refOrder, vis) => ({ ...compare(img, ref, view.W, view.H), inv: inversionRate(order, refOrder, vis) });
  const snap = (name, ref, img) => { if (cfg.snapshots && onSnapshot) onSnapshot(name, ref, img, view); };

  if (exps.includes('e1')) {
    for (let pi = 0; pi < poses.length; pi++) {
      const b = poses[pi], R = headPose(b, { model: 'neck', ...C });
      const refOrder = sortOrder(scene, R, { key: 'z' }).order;
      const ref = backend.image(refOrder, R, view, bg, 'ref'), vis = project(scene, R, view).vis;
      for (const axis of cfg.e1.axes) for (const model of Object.keys(cfg.e1.models)) for (const key of cfg.e1.models[model]) for (const dth of cfg.e1.dth) {
        const S = lagPose(b, { model, axis, dth, ...C });
        const { order, ms } = sortOrder(scene, S, { key });
        const img = backend.image(order, R, view, bg, 'apx');
        onRow({ ...base, exp: 'E1', pose: pi, axis, model, key, dth, eyeShift: eyeShift(S, R) / scene.upm, sortMs: ms, ...measure(img, ref, order, refOrder, vis) });
        if (pi === 0 && axis === 'yaw' && model === 'neck' && key !== 'pivot' && [0, 8, 32].includes(dth)) snap(`E1_${key}_dth${dth}`, ref, img);
        await step();
      }
    }
  }

  if (exps.includes('e2')) {
    for (let pi = 0; pi < poses.length; pi++) {
      const b = poses[pi], Cn = headPose(b, { model: 'neck', eye: 0, ...C });
      for (const eye of cfg.e2.eyes) {
        const E = headPose(b, { model: 'neck', eye, ...C });
        const refOrder = sortOrder(scene, E, { key: 'z' }).order;
        const ref = backend.image(refOrder, E, view, bg, 'ref'), vis = project(scene, E, view).vis;
        for (const key of cfg.e2.keys) for (const src of ['own', 'centre']) {
          const { order, ms } = sortOrder(scene, src === 'own' ? E : Cn, { key });
          const img = backend.image(order, E, view, bg, 'apx');
          onRow({ ...base, exp: 'E2', pose: pi, eye, key, src, sortMs: ms, ...measure(img, ref, order, refOrder, vis) });
          if (pi === 0 && eye === -1 && key === 'radial') snap(`E2_radial_${src}`, ref, img);
          await step();
        }
      }
    }
  }

  if (exps.includes('e3')) {
    for (let pi = 0; pi < poses.length; pi++) {
      const R = headPose(poses[pi], { model: 'neck', ...C }), vis = project(scene, R, view).vis;
      for (const key of cfg.e3.keys) {
        const refOrder = sortOrder(scene, R, { key }).order; // same key, full precision
        const ref = backend.image(refOrder, R, view, bg, 'ref');
        const conds = [...cfg.e3.modes.flatMap((mode) => cfg.e3.bits.map((bits) => ({ mode, bits }))), ...cfg.e3.floatModes.map((mode) => ({ mode, bits: mode === 'f32' ? 32 : 16 }))];
        for (const { mode, bits } of conds) {
          const { order, ms } = sortOrder(scene, R, { key, mode, bits });
          const img = backend.image(order, R, view, bg, 'apx');
          onRow({ ...base, exp: 'E3', pose: pi, key, mode, bits, sortMs: ms, ...measure(img, ref, order, refOrder, vis) });
          if (pi === 0 && key === 'z' && [8, 12].includes(bits) && mode !== 'f16') snap(`E3_${mode}${bits}`, ref, img);
          await step();
        }
      }
    }
  }

  if (exps.includes('e4')) {
    const tr = headTrace(cfg.e4.trace), frames = Math.round(tr.duration * cfg.e4.fps), dt = 1000 / cfg.e4.fps;
    for (let pi = 0; pi < Math.min(cfg.e4.poses, poses.length); pi++) {
      const b = poses[pi];
      const poseAt = (ms) => headPose(b, { model: 'neck', yaw: tr.yawAt(ms / 1000), ...C });
      // reference frames (kept to compute flicker for every configuration)
      const refs = [];
      for (let f = 0; f < frames; f++) {
        const R = poseAt(f * dt);
        refs.push(backend.image(sortOrder(scene, R, { key: 'z' }).order, R, view, bg, 'ref'));
        await step();
      }
      for (const key of cfg.e4.keys) for (const sc of cfg.e4.sorts) {
        let prev = null, cacheT = -1, cacheOrder = null;
        for (let f = 0; f < frames; f++) {
          const t = f * dt, ts = sortStartAt(t, sc);
          if (ts !== cacheT) { cacheOrder = sortOrder(scene, poseAt(ts), { key }).order; cacheT = ts; }
          const R = poseAt(t), img = backend.image(cacheOrder, R, view, bg, 'apx');
          const m = compare(img, refs[f], view.W, view.H);
          const yaw = tr.yawAt(t / 1000), yawPrev = tr.yawAt((t - dt) / 1000);
          onRow({ ...base, exp: 'E4', pose: pi, key, intervalMs: sc.intervalMs, latencyMs: sc.latencyMs, frame: f, t, yaw, yawVel: (yaw - yawPrev) / (dt / 1000), sortAgeMs: t - ts, dth: yaw - tr.yawAt(ts / 1000), ...m, flicker: prev ? flicker(img, prev, refs[f], refs[f - 1]) : 0 });
          prev = img;
          await step();
        }
      }
    }
  }

  if (exps.includes('timing')) {
    const R = headPose(poses[0], { model: 'neck', ...C });
    for (const tc of cfg.timing.configs) for (const key of ['z', 'radial', 'pivot']) {
      const ms = [];
      for (let k = 0; k < cfg.timing.reps; k++) ms.push(sortOrder(scene, R, { key, ...tc }).ms);
      ms.sort((a, b2) => a - b2);
      const q = (p) => ms[Math.floor(p * (ms.length - 1))];
      onRow({ ...base, exp: 'T', key, mode: tc.mode, bits: tc.bits ?? null, reps: ms.length, msMedian: q(0.5), msP25: q(0.25), msP75: q(0.75) });
      await step();
    }
  }
}

// ------------------------------------------------------------------ self-test
// Exact invariance checks (deterministic, must hold bit-for-bit) plus a determinism check.
// With `cpuView` the GPU image is also compared against the CPU reference renderer.
export async function selfTest(scene, backend, { view = makeView(256, 256, 90), cpuView = null } = {}) {
  const out = [], C = ctx(scene), b = scene.poses[0], bg = scene.bg;
  const same = (a, c) => a.length === c.length && a.every((v, i) => v === c[i]);
  const R = headPose(b, { model: 'neck', ...C });
  const img = (o, P, slot = 'apx') => backend.image(o, P, view, bg, slot);
  // P2: radial order invariant to rotation about the eye
  const r0 = sortOrder(scene, lagPose(b, { model: 'eye', dth: 0, ...C }), { key: 'radial' }).order;
  const r16 = sortOrder(scene, lagPose(b, { model: 'eye', dth: 16, ...C }), { key: 'radial' }).order;
  const i0 = img(r0, R, 'ref'), i16 = img(r16, R);
  out.push({ name: 'P2 radial key: eye-centred head turn of 16° leaves order and image unchanged', pass: same(r0, r16) && compare(i16, i0, view.W, view.H).identical });
  // P3: pivot order invariant to head rotation about the neck
  const q0 = sortOrder(scene, lagPose(b, { model: 'neck', dth: 0, ...C }), { key: 'pivot' }).order;
  const q16 = sortOrder(scene, lagPose(b, { model: 'neck', dth: 16, ...C }), { key: 'pivot' }).order;
  out.push({ name: 'P3 pivot key: neck-pivot head turn of 16° leaves order and image unchanged', pass: same(q0, q16) && compare(img(q16, R), img(q0, R, 'ref'), view.W, view.H).identical });
  // P1: view-z order identical for the centre eye and the left eye (parallel axes)
  const L = headPose(b, { model: 'neck', eye: -1, ...C }), Cn = headPose(b, { model: 'neck', eye: 0, ...C });
  const zL = sortOrder(scene, L, { key: 'z' }).order, zC = sortOrder(scene, Cn, { key: 'z' }).order;
  out.push({ name: 'P1 view-z key: centre-eye sort is identical to the left-eye sort', pass: same(zL, zC) && compare(img(zC, L), img(zL, L, 'ref'), view.W, view.H).identical });
  // radial is NOT invariant to the stereo offset (expected to differ)
  const rL = sortOrder(scene, L, { key: 'radial' }).order, rC = sortOrder(scene, Cn, { key: 'radial' }).order;
  out.push({ name: 'control: radial key differs between centre and left eye (expected)', pass: !same(rL, rC) });
  // determinism and sensitivity
  const z0 = sortOrder(scene, R, { key: 'z' }).order;
  const a = img(z0, R, 'ref'), a2 = img(z0, R);
  out.push({ name: 'determinism: same order renders the same image twice', pass: compare(a2, a, view.W, view.H).identical });
  const z8 = sortOrder(scene, lagPose(b, { model: 'neck', dth: 8, ...C }), { key: 'z' }).order;
  const m8 = compare(img(z8, R), a, view.W, view.H);
  out.push({ name: 'sensitivity: view-z sort stale by 8° changes the image', pass: !m8.identical, detail: `PSNR ${m8.psnr?.toFixed(1)} dB` });
  if (cpuView) {
    const g = backend.image(z0, R, cpuView, bg, 'ref'), c = renderCPU(scene, R, z0, cpuView);
    const m = compare(g, c, cpuView.W, cpuView.H);
    out.push({ name: `cross-check: ${backend.name} vs CPU renderer, same order (${cpuView.W}x${cpuView.H})`, pass: (m.psnr ?? Infinity) > 35, detail: `PSNR ${m.psnr === null ? '∞' : m.psnr.toFixed(1)} dB, ${(100 * m.px2).toFixed(2)}% px > 2/255` });
  }
  return out;
}
