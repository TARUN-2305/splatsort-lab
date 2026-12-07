// Minimal dependency-free line chart for the dashboard (canvas 2D, DPR-aware).
// series: [{ label, color, points: [[x, y], ...], dash?: bool, axis?: 'y' | 'y2' }]

export function drawChart(canvas, { series = [], xLog = false, xLabel = '', yLabel = '', y2Label = '', yFmt = (v) => v.toFixed(1), xTicks = null, markers = [], title = '' } = {}) {
  const dpr = window.devicePixelRatio || 1, cssW = canvas.clientWidth, cssH = canvas.clientHeight;
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue('--ink-2').trim() || '#9aa3ad', grid = css.getPropertyValue('--line').trim() || '#2a2f36';
  const L = 52, R = y2Label ? 46 : 14, T = 26, B = 34, w = cssW - L - R, h = cssH - T - B;
  g.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  g.fillStyle = ink;
  if (title) { g.textAlign = 'left'; g.fillText(title, L, 14); }
  const all = series.filter((s) => (s.axis || 'y') === 'y').flatMap((s) => s.points);
  const all2 = series.filter((s) => s.axis === 'y2').flatMap((s) => s.points);
  if (!all.length) { g.textAlign = 'center'; g.fillText('no data yet — run a sweep, a playback or an experiment', L + w / 2, T + h / 2); return; }
  const fx = (x) => (xLog ? Math.log2(Math.max(x, xMin)) : x);
  const xsAll = [...all, ...all2].map((p) => p[0]);
  const pos = xsAll.filter((x) => x > 0);
  const xMin = xLog ? (pos.length ? Math.min(...pos) / 2 : 0.125) : Math.min(...xsAll);
  const xMax = Math.max(...xsAll);
  const X = (x) => L + ((fx(x) - fx(xMin)) / (fx(xMax) - fx(xMin) || 1)) * w;
  const yMax = Math.max(1e-9, ...all.map((p) => p[1])) * 1.08, Y = (y) => T + h - (y / yMax) * h;
  const y2Max = all2.length ? Math.max(1e-9, ...all2.map((p) => Math.abs(p[1]))) * 1.08 : 1, Y2 = (y) => T + h - (y / y2Max) * h;
  // grid + y ticks
  g.strokeStyle = grid; g.lineWidth = 1; g.textAlign = 'right';
  for (let k = 0; k <= 4; k++) {
    const yv = (yMax * k) / 4, yy = Y(yv);
    g.beginPath(); g.moveTo(L, yy); g.lineTo(L + w, yy); g.stroke();
    g.fillText(yFmt(yv), L - 6, yy + 4);
    if (all2.length) { g.textAlign = 'left'; g.fillText(((y2Max * k) / 4).toFixed(0), L + w + 6, yy + 4); g.textAlign = 'right'; }
  }
  // x ticks
  const ticks = (xTicks || [...new Set(xsAll)].sort((a, b) => a - b)).filter((t) => t >= Math.min(...xsAll) && t <= xMax);
  g.textAlign = 'center';
  const step = Math.max(1, Math.ceil(ticks.length / 10));
  ticks.forEach((t, i) => { if (i % step) return; const xx = X(t); g.beginPath(); g.moveTo(xx, T + h); g.lineTo(xx, T + h + 4); g.stroke(); g.fillText(String(t), xx, T + h + 16); });
  g.fillText(xLabel, L + w / 2, cssH - 4);
  g.save(); g.translate(12, T + h / 2); g.rotate(-Math.PI / 2); g.fillText(yLabel, 0, 0); g.restore();
  if (y2Label) { g.save(); g.translate(cssW - 8, T + h / 2); g.rotate(Math.PI / 2); g.fillText(y2Label, 0, 0); g.restore(); }
  // markers (vertical)
  markers.forEach((m, k) => {
    const xx = X(m.x); g.strokeStyle = m.color; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(xx, T + 14); g.lineTo(xx, T + h); g.stroke(); g.setLineDash([]);
    const tw = g.measureText(m.label).width, right = xx + 4 + tw > L + w;
    g.fillStyle = m.color; g.textAlign = right ? 'right' : 'left';
    g.fillText(m.label, right ? xx - 4 : xx + 4, T + 26 + 13 * k); g.fillStyle = ink;
  });
  // series
  for (const s of series) {
    const yy = s.axis === 'y2' ? Y2 : Y;
    g.strokeStyle = s.color; g.lineWidth = s.axis === 'y2' ? 1.25 : 2; g.setLineDash(s.dash ? [6, 4] : []);
    g.beginPath();
    s.points.forEach(([x, y], i) => (i ? g.lineTo(X(x), yy(y)) : g.moveTo(X(x), yy(y))));
    g.stroke(); g.setLineDash([]);
    if (s.points.length < 40 && s.axis !== 'y2') { g.fillStyle = s.color; for (const [x, y] of s.points) { g.beginPath(); g.arc(X(x), yy(y), 2.5, 0, 7); g.fill(); } }
  }
  // legend
  let lx = L + 8; g.textAlign = 'left';
  for (const s of series) {
    g.strokeStyle = s.color; g.lineWidth = 2; g.setLineDash(s.dash ? [6, 4] : []);
    g.beginPath(); g.moveTo(lx, T + 4); g.lineTo(lx + 16, T + 4); g.stroke(); g.setLineDash([]);
    g.fillStyle = ink; g.fillText(s.label, lx + 20, T + 8);
    lx += 28 + g.measureText(s.label).width;
  }
}
