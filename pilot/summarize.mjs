#!/usr/bin/env node
// Aggregates out/pilot_results.json (mean over the 4 render yaws) into out/pilot_summary.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
const rows = JSON.parse(fs.readFileSync(path.join(dir, 'pilot_results.json'), 'utf8'));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const isId = (r) => r.identical ?? r.psnr === null;

function group(filter, keyFn) {
  const m = new Map();
  for (const r of rows.filter(filter)) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}
function cells(a) {
  const finite = a.filter((r) => !isId(r)).map((r) => r.psnr);
  const psnr = finite.length === 0 ? 'identical' : mean(finite).toFixed(1) + (finite.length < a.length ? ` (${a.length - finite.length}/${a.length} identical)` : '');
  return [psnr, (100 * mean(a.map((r) => r.pxOver2of255))).toFixed(2), (100 * mean(a.map((r) => r.pxOver5pct))).toFixed(2), (100 * mean(a.map((r) => r.inv))).toFixed(3)];
}
const HEAD = '| PSNR vs ref (dB) | % px err > 2/255 | % px err > 0.05 | % visible pairs inverted |';
const SEP = '|---:|---:|---:|---:|';
let md = '# Pilot summary (synthetic scene, 31k splats, 256x256, mean of 4 view yaws)\n\n';
md += 'Reference = fresh per-eye float32 view-space-z sort. PILOT ON SYNTHETIC DATA: shapes of curves only, not results about real 3DGS scenes.\n\n';

md += '## E1 - stale sort (sort pose lags render pose by dθ of head yaw)\n\n| head model | key | dθ (deg) ' + HEAD + '\n|---|---|---:' + SEP + '\n';
for (const [k, a] of group((r) => r.exp === 'E1_stale', (r) => `${r.model}|${r.key}|${r.dth}`)) md += `| ${k.split('|').join(' | ')} | ${cells(a).join(' | ')} |\n`;

md += '\n## E2 - centre-eye sort reused for the left eye (IPD 63 mm, parallel view axes)\n\n| key | sort computed from ' + HEAD + '\n|---|---' + SEP + '\n';
for (const [k, a] of group((r) => r.exp === 'E2_stereo', (r) => `${r.key}|${r.src}`)) md += `| ${k.split('|').join(' | ')} | ${cells(a).join(' | ')} |\n`;

md += '\n## E3 - quantised view-z key, fresh sort\n\n| far "sky" splats | encoding | bits ' + HEAD + '\n|---|---|---:' + SEP + '\n';
for (const [k, a] of group((r) => r.exp === 'E3_quant', (r) => `${r.sky ? 'yes' : 'no'}|${r.mode}|${r.bits}`)) md += `| ${k.split('|').join(' | ')} | ${cells(a).join(' | ')} |\n`;

fs.writeFileSync(path.join(dir, 'pilot_summary.md'), md);
console.log(md);
