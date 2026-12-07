// Train scene: parse the training-camera list from antimatter15/splat main.js (as data, never executed),
// estimate up axis and ground height. Usage: node tools/scene_prep/train_cameras.mjs <cameras.js5> scenes/train.splat "$PWD" <out.json>
// where cameras.js5 = the "let cameras = [...]" array cut out of main.js.
import fs from 'node:fs';
const [camFile, splatFile, root] = process.argv.slice(2);
// object literal -> JSON (data only, never evaluated)
let txt = fs.readFileSync(camFile, 'utf8').replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/,(\s*[\]}])/g, '$1');
const cams = JSON.parse(txt);
const { parseSplat } = await import(root + '/app/src/scene.js');
const buf = fs.readFileSync(splatFile);
const s = parseSplat(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { name: 'train' });
const col = (R, j) => [R[0][j], R[1][j], R[2][j]];
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const poses = cams.map((c) => ({ c: c.position, r: col(c.rotation, 0), u: col(c.rotation, 1).map((x) => -x), f: col(c.rotation, 2), img: c.img_name }));
const up = norm(poses.reduce((a, p) => a.map((x, i) => x + p.u[i]), [0, 0, 0]));
console.log('N', s.N, 'up (mean camera up)', up.map((x) => x.toFixed(3)));
console.log('camera up · mean up:', poses.map((p) => (p.u[0]*up[0]+p.u[1]*up[1]+p.u[2]*up[2]).toFixed(3)).join(' '));
const hc = poses.map((p) => p.c[0]*up[0]+p.c[1]*up[1]+p.c[2]*up[2]);
console.log('camera heights along up', hc.map((h) => h.toFixed(2)).join(' '));
// camera ring centre and radius
const ctr = [0,1,2].map((k) => poses.reduce((a, p) => a + p.c[k], 0) / poses.length);
console.log('camera centroid', ctr.map((x) => x.toFixed(2)), 'dists from centroid', poses.map((p) => Math.hypot(...p.c.map((x, k) => x - ctr[k])).toFixed(2)).join(' '));
// height histogram of opaque splats within 6 units (horizontal) of the camera centroid
const bins = new Map(); let cnt = 0;
for (let i = 0; i < s.N; i++) {
  if (s.rgba[4*i+3] < 128) continue;
  const p = [s.pos[3*i], s.pos[3*i+1], s.pos[3*i+2]];
  const d = p.map((x, k) => x - ctr[k]); const h = d[0]*up[0]+d[1]*up[1]+d[2]*up[2];
  const hor = Math.hypot(d[0]-h*up[0], d[1]-h*up[1], d[2]-h*up[2]);
  if (hor > 6) continue;
  const b = Math.round(h * 10) / 10; bins.set(b, (bins.get(b) || 0) + 1); cnt++;
}
const hcm = hc.reduce((a, x) => a + x, 0) / hc.length - (ctr[0]*up[0]+ctr[1]*up[1]+ctr[2]*up[2]);
console.log('opaque splats near cameras', cnt, '; mean camera height rel. centroid', hcm.toFixed(2));
const sorted = [...bins.entries()].sort((a, b) => a[0] - b[0]).filter(([h]) => h > -4 && h < 3);
for (const [h, n] of sorted) console.log(h.toFixed(1).padStart(5), String(n).padStart(6), '#'.repeat(Math.round(n / cnt * 400)));
fs.writeFileSync(process.argv[5], JSON.stringify({ up, poses }, null, 1));
