#!/usr/bin/env node
// Side-by-side comparison of headline numbers across scenes (one results JSON per scene).
// Later files override earlier ones per experiment (e.g. pass a separate E3 rerun last).
//   node tools/compare_scenes.mjs results/gpu_procedural_*.json results/gpu_train_*.json results/gpu_truck_*.json
// Writes results/compare_scenes.md
import fs from 'node:fs';
import { mean, group, e1Curves, crossing } from '../app/src/aggregate.js';

const files = process.argv.slice(2);
const scenes = new Map(); // scene -> { exp -> rows }
for (const f of files) {
  const { meta, rows } = JSON.parse(fs.readFileSync(f, 'utf8'));
  const s = scenes.get(meta.scene) || { N: meta.N, res: meta.cfg.view.W, exps: {} };
  for (const [exp, rs] of group(rows, (r) => r.exp)) s.exps[exp] = rs; // later file wins
  scenes.set(meta.scene, s);
}
const names = [...scenes.keys()];
const pct = (x) => (x === undefined || Number.isNaN(x) ? '—' : (100 * x).toFixed(2));
const head = (cols) => `| ${cols.join(' | ')} |\n|${cols.map((_, i) => (i ? '---:' : '---')).join('|')}|\n`;
let md = `# Cross-scene comparison\n\n${names.map((n) => `**${n}**: ${scenes.get(n).N.toLocaleString()} splats, ${scenes.get(n).res}²`).join(' · ')}\n\n`;

md += '## E1 — stale view-z sort (neck model, yaw): % pixels with error > 0.05 / > 2/255\n\n' + head(['dθ', ...names.map((n) => `${n} px5`), ...names.map((n) => `${n} px2`)]);
const dths = [0.25, 1, 4, 8, 16, 32];
for (const d of dths) {
  const cell = (n, m) => { const rs = (scenes.get(n).exps.E1 || []).filter((r) => r.model === 'neck' && r.key === 'z' && r.axis === 'yaw' && r.dth === d); return rs.length ? pct(mean(rs.map((r) => r[m]))) : '—'; };
  md += `| ${d}° | ${names.map((n) => cell(n, 'px5')).join(' | ')} | ${names.map((n) => cell(n, 'px2')).join(' | ')} |\n`;
}
md += '\n## Fresh radial / pivot key vs the z-trained reference, and the crossover with a stale z-sort (px5)\n\n' + head(['scene', 'fresh radial px5 %', 'fresh pivot px5 %', 'crossover z→radial (mean curve)', 'crossover per view: median (range, not reached)']);
for (const n of names) {
  const e1 = (scenes.get(n).exps.E1 || []).filter((r) => r.model === 'neck' && r.axis === 'yaw');
  if (!e1.length) continue;
  const cs = e1Curves(e1, 'px5'), z = cs.find((c) => c.key === 'z'), ra = cs.find((c) => c.key === 'radial'), pv = cs.find((c) => c.key === 'pivot');
  const x = crossing(z.points, ra.points[0][1]);
  const per = [...new Set(e1.map((r) => r.pose))].map((p) => { const c2 = e1Curves(e1.filter((r) => r.pose === p), 'px5'); return crossing(c2.find((c) => c.key === 'z').points, c2.find((c) => c.key === 'radial').points[0][1]); });
  const fin = per.filter((v) => v !== null).sort((a, b) => a - b);
  md += `| ${n} | ${pct(ra.points[0][1])} | ${pv ? pct(pv.points[0][1]) : '—'} | ${x === null ? '> 32°' : x.toFixed(1) + '°'} | ${fin.length ? `${fin[Math.floor((fin.length - 1) / 2)].toFixed(1)}° (${fin[0].toFixed(1)}–${fin.at(-1).toFixed(1)}°, ${per.length - fin.length}/${per.length} n/r)` : `n/r in ${per.length}/${per.length}`} |\n`;
}
md += '\n## Sort-age budget for the view-z key: largest dθ with mean px5 ≤ 1 % and the sort age it allows\n\n' + head(['scene', 'dθ (px5 ≤ 1 %)', 'L @ 100°/s', 'L @ 200°/s', 'dθ (px2 ≤ 5 %)', 'L @ 100°/s']);
for (const n of names) {
  const e1 = (scenes.get(n).exps.E1 || []).filter((r) => r.model === 'neck' && r.axis === 'yaw' && r.key === 'z');
  if (!e1.length) continue;
  const x5 = crossing(e1Curves(e1, 'px5')[0].points, 0.01), x2 = crossing(e1Curves(e1, 'px2')[0].points, 0.05);
  const f = (x, w) => (x === null ? '> 32°' : `${((1000 * x) / w).toFixed(0)} ms`);
  md += `| ${n} | ${x5 === null ? '> 32°' : x5.toFixed(2) + '°'} | ${f(x5, 100)} | ${f(x5, 200)} | ${x2 === null ? '> 32°' : x2.toFixed(2) + '°'} | ${f(x2, 100)} |\n`;
}
md += '\n## E2 — centre-eye sort shared by both eyes (px5 %, own eye → centre eye)\n\n' + head(['scene', 'z', 'radial', 'pivot']);
for (const n of names) {
  const e2 = scenes.get(n).exps.E2 || [];
  if (!e2.length) continue;
  const c = (k) => { const own = e2.filter((r) => r.key === k && r.src === 'own'), cen = e2.filter((r) => r.key === k && r.src === 'centre'); return `${pct(mean(own.map((r) => r.px5)))} → ${pct(mean(cen.map((r) => r.px5)))}${cen.every((r) => r.identical) ? ' (bit-identical)' : ''}`; };
  md += `| ${n} | ${c('z')} | ${c('radial')} | ${c('pivot')} |\n`;
}
md += '\n## E3 — key encoding: PSNR (dB) / px2 % at 12 and 16 bits\n\n' + head(['scene', 'linear 12', 'lin-vis 12', 'log 12', 'linear 16', 'lin-vis 16', 'log 16', 'f16']);
for (const n of names) {
  const e3 = scenes.get(n).exps.E3 || [];
  if (!e3.length) continue;
  const c = (mode, bits) => { const rs = e3.filter((r) => r.key === 'z' && r.mode === mode && (bits === null || r.bits === bits)); return rs.length ? `${mean(rs.map((r) => r.psnr ?? 200)).toFixed(1)} / ${pct(mean(rs.map((r) => r.px2)))}` : '—'; };
  md += `| ${n} | ${c('linear', 12)} | ${c('linvis', 12)} | ${c('log', 12)} | ${c('linear', 16)} | ${c('linvis', 16)} | ${c('log', 16)} | ${c('f16', null)} |\n`;
}
md += '\n## E4 — async view-z sort during the head-turn trace: % frames with px5 > 1 %\n\n';
const ivs = [0, 11.1, 33.3, 100, 250];
md += head(['scene', ...ivs.map((v) => `every ${v} ms`)]);
for (const n of names) {
  const e4 = (scenes.get(n).exps.E4 || []).filter((r) => r.key === 'z');
  if (!e4.length) continue;
  md += `| ${n} | ${ivs.map((v) => { const rs = e4.filter((r) => r.intervalMs === v); return rs.length ? pct(rs.filter((r) => r.px5 > 0.01).length / rs.length) : '—'; }).join(' | ')} |\n`;
}
fs.writeFileSync('results/compare_scenes.md', md);
console.log(md);
