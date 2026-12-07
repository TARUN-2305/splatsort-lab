#!/usr/bin/env node
// Summarise one or more results/*.json files (from the browser runner or cpu_eval) into
// markdown tables: means over view poses, bootstrap 95% CIs, and E1 crossover angles.
//   node tools/summarize.mjs results/gpu_procedural_e1-e2-e3.json [more.json ...]
import fs from 'node:fs';
import { mean, bootCI, group, e1Curves, crossing } from '../app/src/aggregate.js';

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node tools/summarize.mjs results/<file>.json ...'); process.exit(1); }
const pct = (x) => (100 * x).toFixed(2);
const psnrCell = (rs) => {
  const fin = rs.filter((r) => r.psnr !== null).map((r) => r.psnr);
  if (!fin.length) return 'identical';
  return mean(fin).toFixed(1) + (fin.length < rs.length ? ` (${rs.length - fin.length}/${rs.length} identical)` : '');
};
const ciCell = (a, f = pct) => { if (a.length < 2) return f(mean(a)); const [lo, hi] = bootCI(a); return `${f(mean(a))} [${f(lo)}, ${f(hi)}]`; };

for (const file of files) {
  const { meta, rows } = JSON.parse(fs.readFileSync(file, 'utf8'));
  let md = `# Summary: ${file}\n\nscene **${meta.scene}** (${meta.N} splats) · backend **${meta.backend}**${meta.gpu ? ` (${meta.gpu}, ${meta.format})` : ''} · ${meta.cfg.view.W}x${meta.cfg.view.H}, FOV ${meta.cfg.view.fovx}° · ${meta.date}\n\n`;
  md += 'Means over view poses; brackets = bootstrap 95% CI over poses. px2 / px5 = % pixels whose max channel error exceeds 2/255 / 0.05; inv = % visible splat pairs out of order.\n\n';

  const e1 = rows.filter((r) => r.exp === 'E1');
  if (e1.length) {
    md += '## E1 — stale sort\n\n| axis | head model | key | dθ (°) | eye shift (mm) | PSNR (dB) | px2 % | px5 % | inv % |\n|---|---|---|---:|---:|---:|---:|---:|---:|\n';
    for (const [k, rs] of group(e1, (r) => `${r.axis}|${r.model}|${r.key}|${r.dth}`)) {
      const [axis, model, key, dth] = k.split('|');
      md += `| ${axis} | ${model} | ${key} | ${dth} | ${(1000 * mean(rs.map((r) => r.eyeShift))).toFixed(1)} | ${psnrCell(rs)} | ${ciCell(rs.map((r) => r.px2))} | ${ciCell(rs.map((r) => r.px5))} | ${pct(mean(rs.map((r) => r.inv)))} |\n`;
    }
    md += '\n**Crossover** — smallest staleness dθ at which a stale view-z sort is as bad as a *fresh* radial / pivot sort (same head model, metric = px5 and px2):\n\n| axis | head model | vs key | level px5 % | dθ× (px5) | level px2 % | dθ× (px2) |\n|---|---|---|---:|---:|---:|---:|\n';
    const c5 = e1Curves(e1, 'px5'), c2 = e1Curves(e1, 'px2');
    for (const z5 of c5.filter((c) => c.key === 'z')) {
      const z2 = c2.find((c) => c.key === 'z' && c.model === z5.model && c.axis === z5.axis);
      for (const other of ['radial', 'pivot']) {
        const o5 = c5.find((c) => c.key === other && c.model === z5.model && c.axis === z5.axis);
        const o2 = c2.find((c) => c.key === other && c.model === z5.model && c.axis === z5.axis);
        if (!o5) continue;
        const l5 = o5.points[0][1], l2 = o2.points[0][1];
        const x5 = crossing(z5.points, l5), x2 = crossing(z2.points, l2);
        md += `| ${z5.axis} | ${z5.model} | ${other} | ${pct(l5)} | ${x5 === null ? '> ' + z5.points.at(-1)[0] + '°' : x5.toFixed(1) + '°'} | ${pct(l2)} | ${x2 === null ? '> ' + z2.points.at(-1)[0] + '°' : x2.toFixed(1) + '°'} |\n`;
      }
    }
    // per-pose crossovers (spread across views)
    const poseIds = [...new Set(e1.map((r) => r.pose))];
    if (poseIds.length > 1) {
      md += '\nPer-view crossover (each view\'s own curves; median and range over views, "n/r" = not reached by 32°):\n\n| head model | vs key | metric | median dθ× | min–max | views not reached |\n|---|---|---|---:|---|---:|\n';
      for (const model of [...new Set(e1.map((r) => r.model))]) for (const other of ['radial', 'pivot']) for (const metric of ['px5', 'px2']) {
        const xs = [];
        for (const p of poseIds) {
          const cs = e1Curves(e1.filter((r) => r.pose === p && r.model === model && r.axis === 'yaw'), metric);
          const z = cs.find((c) => c.key === 'z'), o = cs.find((c) => c.key === other);
          if (z && o) xs.push(crossing(z.points, o.points[0][1]));
        }
        if (!xs.length) continue;
        const fin = xs.filter((x) => x !== null).sort((a, b) => a - b);
        const med = fin.length ? fin[Math.floor((fin.length - 1) / 2)] : null;
        md += `| ${model} | ${other} | ${metric} | ${med === null ? 'n/r' : med.toFixed(1) + '°'} | ${fin.length ? fin[0].toFixed(1) + '–' + fin.at(-1).toFixed(1) + '°' : '—'} | ${xs.length - fin.length}/${xs.length} |\n`;
      }
    }
    // sort-age budgets for the view-z key (neck model): largest dθ whose mean error stays under a threshold
    const zc = (metric) => e1Curves(e1.filter((r) => r.model === 'neck' && r.axis === 'yaw' && r.key === 'z'), metric)[0];
    if (zc('px5')) {
      md += '\n**Sort-age budget, view-z key** — the largest tested staleness dθ_τ with mean error below a threshold τ (log-interpolated), and the sort age it allows at head speed ω (L = dθ_τ / ω):\n\n| threshold τ | dθ_τ | L @ 30°/s | L @ 100°/s | L @ 200°/s | L @ 360°/s |\n|---|---:|---:|---:|---:|---:|\n';
      for (const [metric, tau, label] of [['px5', 0.001, 'px5 ≤ 0.1 %'], ['px5', 0.01, 'px5 ≤ 1 %'], ['px2', 0.01, 'px2 ≤ 1 %'], ['px2', 0.05, 'px2 ≤ 5 %']]) {
        const x = crossing(zc(metric).points, tau);
        const cell = (w) => (x === null ? `> ${((1000 * 32) / w).toFixed(0)} ms` : `${((1000 * x) / w).toFixed(0)} ms`);
        md += `| ${label} | ${x === null ? '> 32°' : x.toFixed(2) + '°'} | ${cell(30)} | ${cell(100)} | ${cell(200)} | ${cell(360)} |\n`;
      }
    }
    md += '\n';
  }

  const e2 = rows.filter((r) => r.exp === 'E2');
  if (e2.length) {
    md += '## E2 — one centre-eye sort reused for each eye\n\n| key | sort from | PSNR (dB) | px2 % | px5 % | inv % |\n|---|---|---:|---:|---:|---:|\n';
    for (const [k, rs] of group(e2, (r) => `${r.key}|${r.src}`)) {
      const [key, src] = k.split('|');
      md += `| ${key} | ${src} eye | ${psnrCell(rs)} | ${ciCell(rs.map((r) => r.px2))} | ${ciCell(rs.map((r) => r.px5))} | ${pct(mean(rs.map((r) => r.inv)))} |\n`;
    }
    md += '\n';
  }

  const e3 = rows.filter((r) => r.exp === 'E3');
  if (e3.length) {
    md += '## E3 — sort-key encoding (fresh sort; reference = full-precision sort with the same key)\n\n| key | encoding | bits | PSNR (dB) | px2 % | px5 % | inv % | sort ms |\n|---|---|---:|---:|---:|---:|---:|---:|\n';
    for (const [k, rs] of group(e3, (r) => `${r.key}|${r.mode}|${r.bits}`)) {
      const [key, mode, bits] = k.split('|');
      md += `| ${key} | ${mode} | ${bits} | ${psnrCell(rs)} | ${ciCell(rs.map((r) => r.px2))} | ${ciCell(rs.map((r) => r.px5))} | ${pct(mean(rs.map((r) => r.inv)))} | ${mean(rs.map((r) => r.sortMs)).toFixed(1)} |\n`;
    }
    md += '\n';
  }

  const e4 = rows.filter((r) => r.exp === 'E4');
  if (e4.length) {
    md += '## E4 — head-turn playback with an asynchronous sort\n\n| key | sort interval / latency (ms) | max sort age (ms) | max |dθ| (°) | mean px5 % | 95th pct px5 % | frames with px5 > 1 % | mean flicker (×1e-3) |\n|---|---|---:|---:|---:|---:|---:|---:|\n';
    for (const [k, rs] of group(e4, (r) => `${r.key}|${r.intervalMs}|${r.latencyMs}`)) {
      const [key, iv, lat] = k.split('|');
      const p5 = rs.map((r) => r.px5).sort((a, b) => a - b);
      md += `| ${key} | ${iv} / ${lat} | ${Math.max(...rs.map((r) => r.sortAgeMs)).toFixed(0)} | ${Math.max(...rs.map((r) => Math.abs(r.dth))).toFixed(1)} | ${pct(mean(p5))} | ${pct(p5[Math.floor(0.95 * (p5.length - 1))])} | ${pct(rs.filter((r) => r.px5 > 0.01).length / rs.length)} | ${(1000 * mean(rs.map((r) => r.flicker))).toFixed(2)} |\n`;
    }
    md += '\n';
  }

  const t = rows.filter((r) => r.exp === 'T');
  if (t.length) {
    md += '## T — sort time (keys + argsort, single thread)\n\n| key | encoding | bits | median ms | IQR ms |\n|---|---|---:|---:|---|\n';
    for (const r of t) md += `| ${r.key} | ${r.mode} | ${r.bits ?? ''} | ${r.msMedian.toFixed(1)} | ${r.msP25.toFixed(1)}–${r.msP75.toFixed(1)} |\n`;
  }

  const outFile = file.replace(/\.json$/, '_summary.md');
  fs.writeFileSync(outFile, md);
  console.log(md);
  console.error(`-> ${outFile}`);
}
