// Truck scene: 10 orbit poses (5 m radius, 1.6 m eye height) -> app/config/poses/truck.json + contact sheet.
// Usage: node tools/scene_prep/truck_orbit_poses.mjs "$PWD" <geo.json> app/config/poses/truck.json <sheet.png>
import fs from 'node:fs';
const [root, geoFile, outPoses, outPng] = process.argv.slice(2);
const { parseSplat } = await import(root + '/app/src/scene.js');
const { sortOrder } = await import(root + '/app/src/sort.js');
const { renderCPU, makeView } = await import(root + '/app/src/cpurender.js');
const { toRGBA } = await import(root + '/app/src/metrics.js');
const { writePNG } = await import(root + '/tools/png.mjs');
const { add, sub, scl, dot, cross, normalize } = await import(root + '/app/src/math.js');
const geo = JSON.parse(fs.readFileSync(geoFile, 'utf8'));
const buf = fs.readFileSync(root + '/scenes/truck.splat');
const s = parseSplat(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { name: 'truck' });
const up = geo.up, e2 = geo.e2, rr = normalize(cross(scl(up, -1), e2));
const o = scl(up, geo.g);
// truck centre: centroid of splats 0.3-2.5 units above ground within 4 units (horizontal) of the ground point under the origin
let C = [0, 0, 0], n = 0;
for (let i = 0; i < s.N; i++) {
  const p = [s.pos[3*i], s.pos[3*i+1], s.pos[3*i+2]], d = sub(p, o), h = dot(d, up);
  if (h < 0.3 || h > 2.5) continue;
  const hor = sub(d, scl(up, h)); if (Math.hypot(...hor) > 4) continue;
  C = add(C, sub(p, scl(up, h))); n++;
}
C = scl(C, 1 / n);
console.log('truck ground centre', C.map((x) => x.toFixed(2)), 'from', n, 'splats');
const R = 5, EYE = 1.6, TGT = 0.9, poses = [];
for (let k = 0; k < 10; k++) {
  const phi = (k * 36 * Math.PI) / 180;
  const c = add(add(C, scl(add(scl(e2, Math.cos(phi)), scl(rr, Math.sin(phi))), R)), scl(up, EYE));
  const f = normalize(sub(add(C, scl(up, TGT)), c));
  const r = normalize(cross(f, up)), u = cross(r, f);
  poses.push({ c, r, u, f, orbitDeg: k * 36 });
}
fs.writeFileSync(outPoses, JSON.stringify({ scene: 'truck', source: 'Derived (not training cameras): 10 views on a 5 m radius orbit around the truck at 1.6 m eye height, looking at the truck at 0.9 m height. Up = normal of the RANSAC-fitted ground plane.', up, upm: 1.0, upmNote: 'Estimated from the truck footprint in a top-down render (~5.4 x 2.2 units vs a ~5.5 x 2 m pickup): ~1.0 units/m.', poses }, null, 1));
const view = makeView(160, 160, 90), panels = [];
for (const P of poses) { P.q = P.c; panels.push(toRGBA(renderCPU(s, P, sortOrder(s, P, { key: 'z' }).order, view, [0, 0, 0]), 160, 160)); }
writePNG(outPng, panels.slice(0, 5), 160, 160);
writePNG(outPng.replace('.png', '_b.png'), panels.slice(5), 160, 160);
console.log('wrote', poses.length, 'poses');
