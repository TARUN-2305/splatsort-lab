#!/usr/bin/env node
// Offline CPU evaluator: runs the same protocol as the browser runner, with the CPU
// reference renderer. GPU-independent cross-check, and a fallback when WebGL is slow.
//
//   node tools/cpu_eval.mjs --selftest
//   node tools/cpu_eval.mjs --scene procedural --exp e1,e2,e3 --res 256 --poses 4
//   node tools/cpu_eval.mjs --scene scenes/train.splat --up 0,-1,0 --upm 1 --bg 0,0,0 --max 300000 --exp e1
// Output: results/cpu_<scene>_<exps>.json and results/snapshots/cpu_<scene>/*.png

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeProcedural, parseSplat } from '../app/src/scene.js';
import { runExperiments, selfTest, DEFAULT_CONFIG } from '../app/src/protocol.js';
import { renderCPU, makeView } from '../app/src/cpurender.js';
import { toRGBA, heatRGBA } from '../app/src/metrics.js';
import { writePNG } from './png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => a.startsWith('--') ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true] : null).filter(Boolean));
const vec = (s, d) => (s ? s.split(',').map(Number) : d);

function loadScene() {
  const s = args.scene || 'procedural';
  if (s === 'procedural' || s === 'procedural-nosky') return makeProcedural({ sky: s === 'procedural' });
  const buf = fs.readFileSync(path.resolve(s));
  const scene = parseSplat(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), {
    name: path.basename(s, '.splat'), maxSplats: args.max ? Number(args.max) : Infinity,
    up: vec(args.up, [0, -1, 0]), upm: Number(args.upm || 1), bg: vec(args.bg, [0, 0, 0]),
  });
  const posesFile = path.join(ROOT, 'app', 'config', 'poses', `${scene.name}.json`);
  if (fs.existsSync(posesFile)) scene.poses = JSON.parse(fs.readFileSync(posesFile, 'utf8')).poses;
  return scene;
}

const backend = { name: 'cpu', image: (order, P, view, bg) => renderCPU({ ...scene, bg }, P, order, view, bg) };
const scene = loadScene();
console.error(`scene ${scene.name}: ${scene.N} splats, ${scene.poses.length} poses`);

if (args.selftest) {
  const res = await selfTest(scene, backend, { view: makeView(128, 128, 90) });
  for (const r of res) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  (' + r.detail + ')' : ''}`);
  process.exit(res.every((r) => r.pass) ? 0 : 1);
}

const cfg = structuredClone(DEFAULT_CONFIG);
const res = Number(args.res || 256);
cfg.view = { W: res, H: res, fovx: Number(args.fov || 90) };
cfg.maxPoses = Number(args.poses || 4);
if (args.dth) cfg.e1.dth = vec(args.dth);
const exps = String(args.exp || 'e1,e2,e3').split(',');
const rows = [];
const snapDir = path.join(ROOT, 'results', 'snapshots', `cpu_${scene.name}`);
fs.mkdirSync(snapDir, { recursive: true });
const t0 = Date.now();
await runExperiments({
  scene, cfg, backend, exps,
  onRow: (r) => rows.push(r),
  onProgress: (d, n) => { if (d % 25 === 0 || d === n) process.stderr.write(`\r${d}/${n}`); },
  onSnapshot: (name, ref, img, view) => writePNG(path.join(snapDir, `${name}.png`), [toRGBA(ref, view.W, view.H), toRGBA(img, view.W, view.H), heatRGBA(img, ref, view.W, view.H)], view.W, view.H),
});
const out = path.join(ROOT, 'results', `cpu_${scene.name}_${exps.join('-')}.json`);
fs.writeFileSync(out, JSON.stringify({ meta: { backend: 'cpu', scene: scene.name, N: scene.N, cfg, node: process.version, date: new Date().toISOString(), seconds: (Date.now() - t0) / 1000 }, rows }, null, 0));
console.error(`\n${rows.length} rows in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${path.relative(ROOT, out)}`);
