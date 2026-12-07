#!/usr/bin/env node
// Drive SplatSort Lab in headless Chrome over the DevTools protocol (no npm packages).
// Useful for unattended experiment runs and for checking the WebGL2 path.
//
//   node tools/headless.mjs --url "http://localhost:8765/app/" --eval "lab.runSelfTest()" --shot shot.png
//   node tools/headless.mjs --url "http://localhost:8765/app/?run=e1,e2,e3&res=512" --wait-for "document.querySelector('#runBtn') && !document.querySelector('#runBtn').disabled && lab.S" --timeout 3600
// Options: --chrome <path> (default: $CHROME or google-chrome)  --gpu swiftshader|default
//          --profile <dir> (throwaway profile, default: OS temp dir)  --size 1600,1000

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const url = opt('url', 'http://localhost:8765/app/');
const chrome = opt('chrome', process.env.CHROME || 'google-chrome');
const port = Number(opt('port', 9223));
const profile = opt('profile', fs.mkdtempSync(path.join(os.tmpdir(), 'splatsort-chrome-')));
const [w, h] = opt('size', '1600,1000').split(',').map(Number);
const gpuFlags = opt('gpu', 'default') === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist'];
const timeoutS = Number(opt('timeout', 120));

const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', `--window-size=${w},${h}`, ...gpuFlags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let stderr = ''; proc.stderr.on('data', (d) => { stderr += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (code) => { try { proc.kill(); } catch {} process.exit(code); };

let target;
for (let i = 0; i < 100 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
}
if (!target) { console.error('could not reach Chrome DevTools\n' + stderr.slice(-2000)); done(1); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(), listeners = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else listeners.forEach((f) => f(m));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
listeners.push((m) => {
  if (m.method === 'Runtime.consoleAPICalled') console.log(`[console.${m.params.type}]`, m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') console.log('[exception]', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
const loaded = new Promise((r) => listeners.push((m) => { if (m.method === 'Page.loadEventFired') r(); }));
await send('Page.navigate', { url });
await loaded;

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const waitFor = opt('wait-for', "window.lab && window.lab.scene && !document.getElementById('runBtn').disabled");
const t0 = Date.now();
while (!(await evaluate(`!!(${waitFor})`).catch(() => false))) {
  if (Date.now() - t0 > timeoutS * 1000) { console.error(`timed out waiting for: ${waitFor}`); done(1); }
  await sleep(500);
}
if (opt('eval')) { const v = await evaluate(opt('eval')); if (v !== undefined) console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1)); }
if (opt('print-log', 'yes') === 'yes') console.log(await evaluate("document.getElementById('log').innerText"));
if (opt('shot')) { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(opt('shot'), Buffer.from(s.result.data, 'base64')); console.error(`screenshot -> ${opt('shot')}`); }
done(0);
