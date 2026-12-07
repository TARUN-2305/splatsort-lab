#!/usr/bin/env node
// Write the procedural test scene as an antimatter15-format .splat file (tests the loader).
//   node tools/export_splat.mjs [--nosky] [out=scenes/procedural.splat]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeProcedural, writeSplat } from '../app/src/scene.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sky = !process.argv.includes('--nosky');
const out = path.resolve(ROOT, process.argv.slice(2).find((a) => !a.startsWith('--')) || `scenes/procedural${sky ? '' : '-nosky'}.splat`);
const scene = makeProcedural({ sky });
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(writeSplat(scene)));
console.log(`${scene.N} splats -> ${path.relative(ROOT, out)} (load with ?scene=/${path.relative(ROOT, out)}&up=0,1,0&bg=0.5,0.5,0.5)`);
