#!/usr/bin/env node
// Local static server for SplatSort Lab, plus a narrow save endpoint so experiment results
// land in the project folder. Listens on 127.0.0.1 only. No dependencies.
//   node tools/serve.mjs            -> http://localhost:8765/app/
//   PORT=9000 node tools/serve.mjs
// POST /api/save?path=<rel>  writes the request body to <rel>, which must be inside
// results/ or app/config/poses/ and end in .json, .png or .md.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8765);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.splat': 'application/octet-stream', '.svg': 'image/svg+xml' };
const WRITABLE = ['results', path.join('app', 'config', 'poses')];
const SAVE_EXT = new Set(['.json', '.png', '.md']);
const MAX_BODY = 256 * 1024 * 1024;

function inside(rel, dir) { const p = path.resolve(ROOT, rel); return p === path.resolve(ROOT, dir) || p.startsWith(path.resolve(ROOT, dir) + path.sep); }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, body, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };

  if (req.method === 'POST' && url.pathname === '/api/save') {
    const rel = url.searchParams.get('path') || '';
    if (!rel || path.isAbsolute(rel) || !SAVE_EXT.has(path.extname(rel)) || !WRITABLE.some((d) => inside(rel, d))) return send(403, `refused: ${rel}`);
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const file = path.resolve(ROOT, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.concat(chunks));
      console.log(`saved ${rel} (${size} bytes)`);
      send(200, JSON.stringify({ ok: true, path: rel }), 'application/json');
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'method not allowed');
  if (url.pathname === '/') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (!inside(rel, '.')) return send(403, 'forbidden');
  let file = path.resolve(ROOT, rel);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return send(404, 'not found');
  const st = fs.statSync(file);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => console.log(`SplatSort Lab: http://localhost:${PORT}/app/  (root ${ROOT})`));
