// Truck scene: top-down CPU renders used to locate the truck and estimate scale. Usage: node tools/scene_prep/truck_topdown.mjs "$PWD" <geo.json> <out.png>
import fs from 'node:fs';
const [root, geoFile, out] = process.argv.slice(2);
const { parseSplat } = await import(root + '/app/src/scene.js');
const { sortOrder } = await import(root + '/app/src/sort.js');
const { renderCPU, makeView } = await import(root + '/app/src/cpurender.js');
const { toRGBA } = await import(root + '/app/src/metrics.js');
const { writePNG } = await import(root + '/tools/png.mjs');
const { add, scl, cross, normalize } = await import(root + '/app/src/math.js');
const geo = JSON.parse(fs.readFileSync(geoFile, 'utf8'));
const buf = fs.readFileSync(root + '/scenes/truck.splat');
const s = parseSplat(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { name: 'truck' });
const up = geo.up, e1 = geo.e1, e2 = geo.e2;
// ground point below the origin
const o = scl(up, geo.g);
const view = makeView(384, 384, 60);
const panels = [];
for (const H of [25, 60]) {
  const P = { c: add(o, scl(up, H)), f: scl(up, -1), u: e2, r: normalize(cross(scl(up, -1), e2)) };
  P.q = P.c;
  panels.push(toRGBA(renderCPU(s, P, sortOrder(s, P, { key: 'z' }).order, view, [0, 0, 0]), 384, 384));
}
writePNG(out, panels, 384, 384);
// print the mapping: screen right = P.r, screen up = e2 (image top)
console.log('top view centre (ground under origin)', o.map((x) => x.toFixed(2)), 'image right axis r =', normalize(cross(scl(up, -1), e2)).map((x) => x.toFixed(3)), 'image up axis e2 =', e2.map((x) => x.toFixed(3)));
console.log('half-width at ground: H=25 ->', (25 * Math.tan(Math.PI / 6)).toFixed(1), 'units; H=60 ->', (60 * Math.tan(Math.PI / 6)).toFixed(1));
