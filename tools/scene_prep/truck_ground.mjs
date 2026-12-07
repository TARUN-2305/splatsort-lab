// Truck scene: RANSAC ground plane (up axis) and rough object extents. Usage: node tools/scene_prep/truck_ground.mjs "$PWD" <out_geo.json>
import fs from 'node:fs';
const root = process.argv[2];
const { parseSplat } = await import(root + '/app/src/scene.js');
const { mulberry32, cross, normalize, dot, sub } = await import(root + '/app/src/math.js');
const buf = fs.readFileSync(root + '/scenes/truck.splat');
const s = parseSplat(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { name: 'truck' });
const N = s.N, P = (i) => [s.pos[3*i], s.pos[3*i+1], s.pos[3*i+2]];
// robust centre & extent
const pct = (arr, p) => { const a = Float64Array.from(arr).sort(); return a[Math.floor(p*(a.length-1))]; };
const idx = []; for (let i = 0; i < N; i += 5) if (s.rgba[4*i+3] > 180 && Math.max(s.scale[3*i], s.scale[3*i+1], s.scale[3*i+2]) < 0.05) idx.push(i);
console.log('N', N, 'opaque small sample', idx.length);
for (let k = 0; k < 3; k++) { const v = idx.map((i) => s.pos[3*i+k]); console.log('axis', k, 'p5', pct(v,.05).toFixed(2), 'p50', pct(v,.5).toFixed(2), 'p95', pct(v,.95).toFixed(2)); }
// RANSAC dominant plane
const r = mulberry32(3); let best = null;
for (let it = 0; it < 3000; it++) {
  const [a, b, c] = [0,1,2].map(() => P(idx[Math.floor(r()*idx.length)]));
  let n = cross(sub(b, a), sub(c, a)); const nn = Math.hypot(...n); if (nn < 1e-6) continue; n = n.map((x) => x/nn);
  const d0 = dot(n, a); let inl = 0;
  for (let j = 0; j < idx.length; j += 7) if (Math.abs(dot(n, P(idx[j])) - d0) < 0.03) inl++;
  if (!best || inl > best.inl) best = { n, d0, inl };
}
let up = best.n; // orient so that most splats are above the plane
let above = 0; for (const i of idx) if (dot(up, P(i)) - best.d0 > 0) above++;
if (above < idx.length / 2) { up = up.map((x) => -x); best.d0 = -best.d0; }
console.log('plane normal (up)', up.map((x) => x.toFixed(3)), 'inlier frac', (best.inl / (idx.length/7)).toFixed(3), 'angle to -y', (Math.acos(-up[1]) * 180 / Math.PI).toFixed(1), 'deg');
// heights above ground & horizontal density of object splats
const g = best.d0; const e1 = normalize(cross(up, Math.abs(up[0]) < 0.9 ? [1,0,0] : [0,0,1])), e2 = cross(up, e1);
const hs = idx.map((i) => dot(up, P(i)) - g);
console.log('height above ground p50', pct(hs,.5).toFixed(2), 'p90', pct(hs,.9).toFixed(2), 'p99', pct(hs,.99).toFixed(2));
const grid = new Map(), cell = 0.25;
for (const i of idx) { const p = P(i), h = dot(up, p) - g; if (h < 0.3 || h > 6) continue; const x = Math.floor(dot(e1, p)/cell), y = Math.floor(dot(e2, p)/cell); const k = x + ',' + y; grid.set(k, (grid.get(k) || 0) + 1); }
const cells = [...grid.entries()].sort((a, b) => b[1] - a[1]);
const thr = cells[Math.floor(cells.length * 0.02)][1];
const dense = cells.filter(([, n]) => n >= thr * 0.3).map(([k]) => k.split(',').map(Number));
const mx = dense.reduce((a, [x]) => a + x, 0) / dense.length, my = dense.reduce((a, [, y]) => a + y, 0) / dense.length;
let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of dense) { sxx += (x-mx)**2; syy += (y-my)**2; sxy += (x-mx)*(y-my); }
const ang = 0.5 * Math.atan2(2*sxy, sxx - syy);
const ax = [Math.cos(ang), Math.sin(ang)], bx = [-Math.sin(ang), Math.cos(ang)];
const la = dense.map(([x, y]) => ((x-mx)*ax[0] + (y-my)*ax[1]) * cell), lb = dense.map(([x, y]) => ((x-mx)*bx[0] + (y-my)*bx[1]) * cell);
const centreH = [mx*cell, my*cell];
const centre = [0,1,2].map((k) => e1[k]*centreH[0] + e2[k]*centreH[1] + up[k]*g);
console.log('object footprint along major axis', pct(la,.02).toFixed(2), pct(la,.98).toFixed(2), 'minor', pct(lb,.02).toFixed(2), pct(lb,.98).toFixed(2), 'dense cells', dense.length);
// object height: splats inside the footprint
const objH = []; for (const i of idx) { const p = P(i); const u = dot(e1, p) - centreH[0], v = dot(e2, p) - centreH[1]; const a2 = u*ax[0]+v*ax[1], b2 = u*bx[0]+v*bx[1]; if (Math.abs(a2) < 0.4*(pct(la,.98)-pct(la,.02)) && Math.abs(b2) < 0.4*(pct(lb,.98)-pct(lb,.02))) objH.push(dot(up, p) - g); }
console.log('object height p95', pct(objH,.95).toFixed(2), 'p99', pct(objH,.99).toFixed(2), 'n', objH.length);
fs.writeFileSync(process.argv[3], JSON.stringify({ up, g, e1, e2, centre, majorDir: [0,1,2].map((k) => e1[k]*ax[0] + e2[k]*ax[1]), halfMajor: (pct(la,.98)-pct(la,.02))/2, halfMinor: (pct(lb,.98)-pct(lb,.02))/2, objTop: pct(objH,.95) }, null, 1));
