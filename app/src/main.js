// SplatSort Lab — dashboard controller.
// URL parameters (all optional):
//   scene=<url of .splat>  up=0,-1,0  upm=<scene units per metre>  bg=0,0,0  max=<splat limit>
//   run=e1,e2,e3,e4,timing  res=512  poses=12      (run experiments automatically after loading)

import { SplatRenderer } from './renderer.js';
import { makeProcedural, parseSplat } from './scene.js';
import { headPose, lagPose, eyeShift } from './pose.js';
import { sortOrder } from './sort.js';
import { makeView, project } from './cpurender.js';
import { compare, inversionRate, toRGBA, heatRGBA } from './metrics.js';
import { runExperiments, selfTest, DEFAULT_CONFIG, headTrace, sortStartAt } from './protocol.js';
import { e1Curves, crossing } from './aggregate.js';
import { drawChart } from './chart.js';
import { mv, rotAxis, normalize, cross, add, scl, deg } from './math.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const vecParam = (k, d) => (params.get(k) ? params.get(k).split(',').map(Number) : d);
const tick = () => new Promise((r) => setTimeout(r, 0));
const KEYCOL = { z: '#e5a33a', radial: '#4fb3d9', pivot: '#a594f5' };

const S = { mismatch: 'angle', dth: 8, ageMs: 100, speed: 100, axis: 'yaw', key: 'z', model: 'neck', eye: 0, src: 'own', mode: 'exact', bits: 16, gainLog: 2, res: 384 };
let renderer, scene = null, base = null, current = null;
let dirty = true, busy = false, play = null, stopFlag = false, lastChart = null;

// ------------------------------------------------------------------ log & status
function log(msg, cls = '') {
  const el = $('log'), line = document.createElement('div');
  if (cls) line.className = cls;
  line.textContent = msg; el.appendChild(line); el.scrollTop = el.scrollHeight;
}
function status(extra = {}) {
  const chips = { scene: scene ? `${scene.name} · ${scene.N.toLocaleString()} splats` : 'no scene', gpu: renderer?.gpu, target: renderer ? `${renderer.fmt.name} target` : '', ...extra };
  $('status').innerHTML = '';
  for (const v of Object.values(chips)) if (v) { const s = document.createElement('span'); s.className = 'chip'; s.textContent = v; $('status').appendChild(s); }
}
const setRO = (id, value, label) => { $(id).textContent = value; if (label) $(id).nextElementSibling.textContent = label; };

// ------------------------------------------------------------------ controls
const effDth = () => (S.mismatch === 'angle' ? S.dth : (S.speed * S.ageMs) / 1000);
const gain = () => 2 ** S.gainLog;
function bindControls() {
  document.querySelectorAll('.seg[data-bind]').forEach((seg) => {
    const k = seg.dataset.bind, num = seg.hasAttribute('data-num');
    seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { S[k] = num ? Number(b.dataset.v) : b.dataset.v; syncControls(); dirty = true; }));
  });
  document.querySelectorAll('input[data-bind], select[data-bind]').forEach((el) => {
    el.addEventListener('input', () => { S[el.dataset.bind] = el.hasAttribute('data-num') ? Number(el.value) : el.value; syncControls(); dirty = true; });
  });
}
function describe() {
  const enc = ['linear', 'linvis', 'log'].includes(S.mode) ? `${S.mode} ${S.bits}-bit` : S.mode;
  const shared = S.src === 'centre' && S.eye !== 0 ? ' · centre-eye sort' : '';
  return `${{ z: 'view-z', radial: 'radial', pivot: 'pivot' }[S.key]} key · ${enc} · sorted ${effDth().toFixed(2)}° ${S.axis} earlier${shared}`;
}
function syncControls() {
  document.querySelectorAll('.seg[data-bind]').forEach((seg) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(S[seg.dataset.bind]) === b.dataset.v)));
  document.querySelectorAll('input[data-bind], select[data-bind]').forEach((el) => { if (String(el.value) !== String(S[el.dataset.bind])) el.value = S[el.dataset.bind]; });
  $('angleCtl').hidden = S.mismatch !== 'angle';
  $('timeCtl').hidden = S.mismatch !== 'time';
  $('dthOut').textContent = `${S.dth.toFixed(2)}°`;
  $('ageMsOut').textContent = `${S.ageMs} ms`;
  $('speedOut').textContent = `${S.speed} °/s → ${effDth().toFixed(1)}°`;
  $('bitsOut').textContent = S.bits;
  $('bits').disabled = !(['linear', 'linvis', 'log'].includes(S.mode));
  $('gainOut').textContent = `×${gain()}`;
  $('gainLabel').textContent = `max-channel |ref − approx| × ${gain()}`;
  $('apxLabel').textContent = describe();
}

// ------------------------------------------------------------------ scenes & poses
const clonePose = (p) => ({ c: [...p.c], r: [...p.r], u: [...p.u], f: [...p.f] });
async function loadScene(kind, file = null) {
  busy = true;
  try {
    if (kind === 'procedural' || kind === 'procedural-nosky') scene = makeProcedural({ sky: kind === 'procedural' });
    else {
      let buf, name;
      if (file) { buf = await file.arrayBuffer(); name = file.name.replace(/\.splat$/, ''); }
      else {
        log(`fetching ${kind} …`);
        const res = await fetch(kind);
        if (!res.ok) throw new Error(`${res.status} fetching ${kind}`);
        buf = await res.arrayBuffer(); name = kind.split('/').pop().replace(/\.splat$/, '');
      }
      scene = parseSplat(buf, { name, maxSplats: Number(params.get('max')) || Infinity, up: vecParam('up', [0, -1, 0]), upm: Number(params.get('upm')) || 1, bg: vecParam('bg', [0, 0, 0]) });
      try {
        const r = await fetch(`config/poses/${name}.json`, { cache: 'no-store' });
        if (r.ok) { const j = await r.json(); scene.poses = j.poses; if (j.up) scene.up = j.up; if (j.upm) scene.upm = j.upm; log(`loaded ${j.poses.length} saved poses for ${name}`); }
      } catch { /* no saved poses */ }
    }
    renderer.setScene(scene);
    base = clonePose(scene.poses[0]);
    refreshPoseSel(0);
    log(`scene ${scene.name}: ${scene.N.toLocaleString()} splats, ${scene.poses.length} experiment pose(s), up=[${scene.up}], units/m=${scene.upm}`, 'em');
    status();
    dirty = true;
  } catch (e) { log(`load failed: ${e.message}`, 'fail'); }
  busy = false;
}
function refreshPoseSel(sel = -1) {
  const ps = $('poseSel'); ps.innerHTML = '';
  scene.poses.forEach((_, i) => ps.add(new Option(`experiment pose ${i + 1}`, String(i))));
  ps.add(new Option('free navigation', 'free'));
  ps.value = sel >= 0 ? String(sel) : 'free';
}

// ------------------------------------------------------------------ navigation
const keysDown = new Set();
function rotateBase(R) {
  let f = normalize(mv(R, base.f)), u = normalize(mv(R, base.u));
  const r = normalize(cross(f, u)); u = normalize(cross(r, f));
  base.r = r; base.u = u; base.f = f;
}
function bindNavigation() {
  const cv = $('gl');
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { if (play) return; drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); cv.focus(); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || !base) return;
    const k = 180 / (cv.clientWidth / 3); // one panel width ≈ 180°
    rotateBase(rotAxis(scene.up, deg(-(e.clientX - drag.x) * k * 0.5)));
    rotateBase(rotAxis(base.r, deg(-(e.clientY - drag.y) * k * 0.5)));
    drag = { x: e.clientX, y: e.clientY }; $('poseSel').value = 'free'; dirty = true;
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('keydown', (e) => { if (['INPUT', 'SELECT'].includes(document.activeElement?.tagName)) return; keysDown.add(e.key.toLowerCase()); if (e.key === 'Shift') keysDown.add('shift'); });
  window.addEventListener('keyup', (e) => { keysDown.delete(e.key.toLowerCase()); if (e.key === 'Shift') keysDown.delete('shift'); });
  window.addEventListener('blur', () => keysDown.clear());
}
function moveStep(dt) {
  const sp = (scene.upm || 1) * 1.5 * dt * (keysDown.has('shift') ? 4 : 1);
  const m = [['w', base.f, 1], ['s', base.f, -1], ['d', base.r, 1], ['a', base.r, -1], ['e', scene.up, 1], ['q', scene.up, -1]];
  let moved = false;
  for (const [k, ax, sg] of m) if (keysDown.has(k)) { base.c = add(base.c, scl(normalize(ax), sg * sp)); moved = true; }
  if (moved) { $('poseSel').value = 'free'; dirty = true; }
}

// ------------------------------------------------------------------ live rendering
const sortCache = {};
function cachedSort(slot, P, opts) {
  const k = JSON.stringify([P.c, P.f, P.q, opts]);
  if (sortCache[slot]?.k === k) return sortCache[slot].v;
  const v = sortOrder(scene, P, opts);
  sortCache[slot] = { k, v };
  return v;
}
function livePoses() {
  const C = { up: scene.up, upm: scene.upm };
  return {
    R: headPose(base, { model: S.model, eye: S.eye, ...C }),
    P: lagPose(base, { model: S.model, axis: S.axis, dth: effDth(), eye: S.src === 'centre' ? 0 : S.eye, ...C }),
  };
}
function present(view) {
  const cv = $('gl');
  if (cv.width !== 3 * view.W || cv.height !== view.H) { cv.width = 3 * view.W; cv.height = view.H; }
  renderer.present('ref', 'apx', { bg: scene.bg, gain: gain(), panelW: view.W, panelH: view.H });
}
function draw() {
  const view = makeView(S.res, S.res, 90), { R, P } = livePoses();
  const ref = cachedSort('ref', R, { key: 'z' });
  const apx = cachedSort('apx', P, { key: S.key, mode: S.mode, bits: S.bits });
  renderer.setOrder('ref', ref.order); renderer.render('ref', R, view);
  renderer.setOrder('apx', apx.order); renderer.render('apx', R, view);
  present(view);
  current = { R, P, ref, apx, view };
  setRO('roDth', `${effDth().toFixed(2)}°`, 'sort-pose offset Δθ');
  setRO('roShift', `${((1000 * eyeShift(P, R)) / scene.upm).toFixed(1)} mm`, 'eye shift sort→render');
  setRO('roSort', `${apx.ms.toFixed(1)} ms`, 'sort time (this key)');
  clearTimeout(draw.timer);
  draw.timer = setTimeout(liveMetrics, scene.N > 200000 ? 250 : 30);
}
function showMetrics(m, inv) {
  setRO('roPx5', `${(100 * m.px5).toFixed(2)}%`);
  setRO('roPx2', `${(100 * m.px2).toFixed(2)}%`);
  setRO('roPsnr', m.identical ? 'identical' : `${m.psnr.toFixed(1)} dB`);
  if (inv !== undefined) setRO('roInv', `${(100 * inv).toFixed(3)}%`);
}
function liveMetrics() {
  if (!current || play || busy) return;
  const { R, ref, apx, view } = current;
  const m = compare(renderer.read('apx', scene.bg), renderer.read('ref', scene.bg), view.W, view.H);
  showMetrics(m, inversionRate(apx.order, ref.order, project(scene, R, view).vis));
}

// ------------------------------------------------------------------ chart
function renderChart() {
  const metric = $('metricSel').value, scaleK = metric === 'mae' ? 1 : 100;
  const unit = metric === 'mae' ? '' : ' %';
  if (!lastChart) { drawChart($('chart'), {}); return; }
  if (lastChart.type === 'playback') {
    $('chartTitle').textContent = 'Head-turn playback: error and sort-pose offset over time';
    const rows = lastChart.rows;
    drawChart($('chart'), {
      series: [
        { label: `${metric}${unit}`, color: KEYCOL[lastChart.key], points: rows.map((r) => [r.t, scaleK * r[metric]]) },
        { label: '|Δθ| (°, right axis)', color: '#6b737d', axis: 'y2', points: rows.map((r) => [r.t, Math.abs(r.dth)]) },
      ],
      xLabel: 'time (s)', yLabel: metric + unit, y2Label: '|Δθ| (°)', xTicks: [0, 0.5, 1, 1.5, 2, 2.5, 3], yFmt: (v) => (metric === 'mae' ? v.toFixed(3) : v.toFixed(1)),
    });
    return;
  }
  $('chartTitle').textContent = `Error vs sort-pose offset (${lastChart.label})`;
  const curves = e1Curves(lastChart.rows, metric);
  const series = curves.map((c) => ({ label: `${c.key}${curves.some((o) => o.model !== c.model) ? ' / ' + c.model : ''}`, color: KEYCOL[c.key], dash: c.model === 'eye', points: c.points.map(([x, y]) => [x, scaleK * y]) }));
  const markers = [];
  for (const z of curves.filter((c) => c.key === 'z')) for (const o of curves.filter((c) => c.key !== 'z' && c.model === z.model && c.axis === z.axis)) {
    const x = crossing(z.points, o.points[0][1]);
    if (x !== null && x > 0) markers.push({ x, label: `z = fresh ${o.key} @ ${x.toFixed(1)}°`, color: KEYCOL[o.key] });
  }
  drawChart($('chart'), { series, xLog: true, xLabel: 'Δθ: sort pose lags render pose (°, log scale)', yLabel: metric + unit, markers, yFmt: (v) => (metric === 'mae' ? v.toFixed(3) : v.toFixed(1)) });
}

// ------------------------------------------------------------------ demonstrations
const gpuBackend = (prefix) => ({ name: 'webgl2', image: (order, P, view, bg, slot) => renderer.image(prefix + slot, order, P, view, bg) });
function setBusy(b) {
  busy = b;
  for (const id of ['sweepBtn', 'testBtn', 'runBtn', 'sceneSel']) $(id).disabled = b;
  $('playBtn').disabled = b && !play;
  $('stopBtn').disabled = !b || !!play;
}

async function sweep() {
  setBusy(true);
  try {
    const view = makeView(S.res, S.res, 90), C = { up: scene.up, upm: scene.upm };
    const R = headPose(base, { model: S.model, eye: S.eye, ...C });
    const refO = sortOrder(scene, R, { key: 'z' }).order;
    const ref = renderer.image('s_ref', refO, R, view, scene.bg), vis = project(scene, R, view).vis;
    const keys = S.model === 'neck' ? ['z', 'radial', 'pivot'] : ['z', 'radial'];
    const rows = [];
    for (const key of keys) for (const dth of DEFAULT_CONFIG.e1.dth) {
      const P = lagPose(base, { model: S.model, axis: S.axis, dth, eye: S.src === 'centre' ? 0 : S.eye, ...C });
      const o = sortOrder(scene, P, { key, mode: S.mode, bits: S.bits }).order;
      const img = renderer.image('s_apx', o, R, view, scene.bg);
      rows.push({ exp: 'E1', model: S.model, key, axis: S.axis, dth, ...compare(img, ref, view.W, view.H), inv: inversionRate(o, refO, vis) });
      await tick();
    }
    lastChart = { type: 'sweep', rows, label: `this view, ${S.model} model, ${S.axis}` };
    renderChart();
    const z = rows.filter((r) => r.key === 'z');
    log(`sweep (${S.model}, ${S.axis}): view-z stale px5 = ${z.map((r) => `${r.dth}°:${(100 * r.px5).toFixed(2)}%`).join(' ')}`);
    for (const k of keys.slice(1)) { const r0 = rows.find((r) => r.key === k && r.dth === 0); log(`  fresh ${k} key: px5 ${(100 * r0.px5).toFixed(2)}%, PSNR ${r0.psnr?.toFixed(1)} dB (inherent difference from the z-trained reference)`); }
  } catch (e) { log(`sweep failed: ${e.message}`, 'fail'); }
  setBusy(false); dirty = true;
}

function togglePlayback() {
  if (play) { endPlayback(); return; }
  const tr = headTrace(DEFAULT_CONFIG.e4.trace);
  play = { tr, f: 0, frames: Math.round(tr.duration * 90), base0: clonePose(base), cacheT: -1, order: null, rows: [], key: S.key };
  $('playBtn').textContent = 'Stop playback';
  $('apxLabel').textContent = `${S.key} key · async sort, new order every ${S.ageMs} ms (playback)`;
  setBusy(true);
  log(`playback: ${tr.duration.toFixed(1)} s head-yaw trace at 90 Hz, ${S.key} key, async sort age ${S.ageMs} ms (${S.model} model)`);
}
function endPlayback() {
  if (!play) return;
  const rs = play.rows;
  if (rs.length) {
    const bad = rs.filter((r) => r.px5 > 0.01).length;
    log(`playback done: max |Δθ| ${Math.max(...rs.map((r) => Math.abs(r.dth))).toFixed(1)}°, mean px5 ${(100 * rs.reduce((s, r) => s + r.px5, 0) / rs.length).toFixed(2)}%, frames with px5 > 1%: ${bad}/${rs.length}`, 'em');
  }
  play = null; $('playBtn').textContent = 'Play head turn'; setBusy(false); syncControls(); dirty = true;
}
function playStep() {
  const p = play, dt = 1000 / 90, t = p.f * dt;
  if (p.f >= p.frames) { endPlayback(); return; }
  const C = { up: scene.up, upm: scene.upm }, srcEye = S.src === 'centre' ? 0 : S.eye;
  const yaw = p.tr.yawAt(t / 1000);
  const R = headPose(p.base0, { model: S.model, yaw, eye: S.eye, ...C });
  const ts = sortStartAt(t, { intervalMs: S.ageMs, latencyMs: S.ageMs });
  if (ts !== p.cacheT) { p.order = sortOrder(scene, headPose(p.base0, { model: S.model, yaw: p.tr.yawAt(ts / 1000), eye: srcEye, ...C }), { key: S.key, mode: S.mode, bits: S.bits }).order; p.cacheT = ts; }
  const view = makeView(S.res, S.res, 90);
  renderer.setOrder('ref', sortOrder(scene, R, { key: 'z' }).order); renderer.render('ref', R, view);
  renderer.setOrder('apx', p.order); renderer.render('apx', R, view);
  present(view);
  const m = compare(renderer.read('apx', scene.bg), renderer.read('ref', scene.bg), view.W, view.H);
  const vel = (yaw - p.tr.yawAt((t - dt) / 1000)) / (dt / 1000), dth = yaw - p.tr.yawAt(ts / 1000);
  p.rows.push({ t: t / 1000, px5: m.px5, px2: m.px2, mae: m.mae, inv: NaN, dth, vel });
  showMetrics(m);
  setRO('roDth', `${dth.toFixed(1)}°`, 'current sort-pose offset');
  setRO('roShift', `${vel.toFixed(0)} °/s`, 'head yaw speed');
  setRO('roSort', `${(t - ts).toFixed(0)} ms`, 'age of displayed sort');
  setRO('roInv', `${(t / 1000).toFixed(2)} s`, 'simulated time');
  if (p.f % 4 === 0) { lastChart = { type: 'playback', rows: p.rows, key: p.key }; renderChart(); }
  p.f++;
}

async function runSelfTest() {
  setBusy(true);
  log('self-test (GPU renderer; exact invariances must hold bit-for-bit) …', 'em');
  try {
    if (scene.N > 300000) log('(the GPU-vs-CPU cross-check renders this scene on the CPU and can take a few seconds)');
    const res = await selfTest(scene, gpuBackend('t_'), { view: makeView(256, 256, 90), cpuView: makeView(128, 128, 90) });
    for (const r of res) log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`, r.pass ? 'pass' : 'fail');
    log(`${res.filter((r) => r.pass).length}/${res.length} passed`, 'em');
  } catch (e) { log(`self-test error: ${e.message}`, 'fail'); }
  setBusy(false); dirty = true;
}

// ------------------------------------------------------------------ experiment runner
async function saveFile(relPath, data, type) {
  try {
    const res = await fetch(`/api/save?path=${encodeURIComponent(relPath)}`, { method: 'POST', body: data, headers: { 'Content-Type': type } });
    if (!res.ok) throw new Error(await res.text());
    return true;
  } catch (e) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    a.download = relPath.split('/').pop(); a.click();
    log(`server save failed (${e.message}); downloaded ${a.download} instead`, 'fail');
    return false;
  }
}
async function savePng(relPath, panels, W, H) {
  const c = document.createElement('canvas'); c.width = W * panels.length; c.height = H;
  const g = c.getContext('2d');
  panels.forEach((px, k) => g.putImageData(new ImageData(px, W, H), k * W, 0));
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return saveFile(relPath, blob, 'image/png');
}
async function runExp(exps = [...document.querySelectorAll('#expChecks input:checked')].map((i) => i.value)) {
  if (!exps.length) { log('select at least one experiment', 'fail'); return; }
  const cfg = structuredClone(DEFAULT_CONFIG), res = Number($('expRes').value);
  cfg.view = { W: res, H: res, fovx: 90 };
  cfg.maxPoses = Number($('expPoses').value);
  setBusy(true); stopFlag = false;
  const rows = [], snaps = [], t0 = performance.now(), name = `gpu_${scene.name}_${exps.join('-')}`;
  log(`running ${exps.join(', ')} on ${scene.name} (${Math.min(cfg.maxPoses, scene.poses.length)} pose(s), ${res}x${res}) …`, 'em');
  let complete = true;
  try {
    await runExperiments({
      scene, cfg, backend: gpuBackend('x_'), exps,
      onRow: (r) => rows.push(r),
      onProgress: (d, n) => { $('prog').value = d / n; $('runInfo').textContent = `${d} / ${n} conditions · ${((performance.now() - t0) / 1000).toFixed(0)} s`; },
      onSnapshot: (nm, ref, img, view) => snaps.push(savePng(`results/snapshots/gpu_${scene.name}/${nm}.png`, [toRGBA(ref, view.W, view.H), toRGBA(img, view.W, view.H), heatRGBA(img, ref, view.W, view.H)], view.W, view.H)),
      shouldStop: () => stopFlag,
    });
  } catch (e) { complete = false; log(e.message === 'stopped' ? 'stopped by user; saving partial results' : `experiment error: ${e.message}`, 'fail'); }
  const meta = { backend: 'webgl2', gpu: renderer.gpu, format: renderer.fmt.name, userAgent: navigator.userAgent, scene: scene.name, N: scene.N, up: scene.up, upm: scene.upm, cfg, exps, complete, date: new Date().toISOString(), seconds: (performance.now() - t0) / 1000 };
  const ok = await saveFile(`results/${name}.json`, JSON.stringify({ meta, rows }), 'application/json');
  await Promise.all(snaps);
  log(`${rows.length} rows in ${meta.seconds.toFixed(1)} s${ok ? ` → results/${name}.json` : ''}. Summarise with: node tools/summarize.mjs results/${name}.json`, 'em');
  if (rows.some((r) => r.exp === 'E1')) { lastChart = { type: 'sweep', rows: rows.filter((r) => r.exp === 'E1'), label: `E1, mean of ${Math.min(cfg.maxPoses, scene.poses.length)} poses` }; renderChart(); }
  setBusy(false); dirty = true;
  return { rows, meta };
}

// ------------------------------------------------------------------ boot
function frameLoop() {
  let last = performance.now(), frames = 0, fpsT = last;
  const step = (t) => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (scene && !busy && keysDown.size) moveStep(dt);
    if (scene && play) { playStep(); frames++; }
    else if (scene && dirty && !busy) { dirty = false; draw(); frames++; }
    if (t - fpsT > 1000) { status({ fps: frames ? `${frames} redraws/s` : '' }); frames = 0; fpsT = t; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function boot() {
  syncControls();
  try { renderer = new SplatRenderer($('gl')); }
  catch (e) { log(`WebGL2 unavailable: ${e.message}`, 'fail'); return; }
  bindControls(); bindNavigation();
  $('sceneSel').addEventListener('change', (e) => { if (e.target.value === 'file') $('fileIn').click(); else loadScene(e.target.value); });
  $('fileIn').addEventListener('change', (e) => { if (e.target.files[0]) loadScene('file', e.target.files[0]); });
  $('poseSel').addEventListener('change', (e) => { if (e.target.value !== 'free') { base = clonePose(scene.poses[Number(e.target.value)]); dirty = true; } });
  $('addPose').addEventListener('click', () => { scene.poses.push(clonePose(base)); refreshPoseSel(scene.poses.length - 1); log(`added experiment pose ${scene.poses.length}`); });
  $('savePoses').addEventListener('click', async () => {
    const ok = await saveFile(`app/config/poses/${scene.name}.json`, JSON.stringify({ scene: scene.name, up: scene.up, upm: scene.upm, poses: scene.poses }, null, 1), 'application/json');
    if (ok) log(`saved ${scene.poses.length} poses → app/config/poses/${scene.name}.json`);
  });
  $('sweepBtn').addEventListener('click', sweep);
  $('playBtn').addEventListener('click', togglePlayback);
  $('testBtn').addEventListener('click', runSelfTest);
  $('runBtn').addEventListener('click', () => runExp());
  $('stopBtn').addEventListener('click', () => { stopFlag = true; });
  $('metricSel').addEventListener('change', renderChart);
  $('clearLog').addEventListener('click', () => { $('log').innerHTML = ''; });
  window.addEventListener('resize', renderChart);
  status();
  log(`renderer: ${renderer.gpu} · ${renderer.fmt.name} render target${renderer.fmt.name !== 'RGBA32F' ? ' (reduced precision: float blending unavailable)' : ''}`);
  const sc = params.get('scene');
  if (sc) { const o = new Option(sc.split('/').pop(), sc); $('sceneSel').add(o, 0); $('sceneSel').value = sc; }
  await loadScene(sc || 'procedural');
  renderChart();
  frameLoop();
  if (params.get('run')) {
    if (params.get('res')) $('expRes').value = params.get('res');
    if (params.get('poses')) $('expPoses').value = params.get('poses');
    await runExp(params.get('run').split(','));
  }
  window.lab = { S, runExp, sweep, runSelfTest, get scene() { return scene; }, renderer: () => renderer }; // console access
}
boot();
