// Aggregation helpers shared by the dashboard charts and tools/summarize.mjs.

export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);

// Bootstrap 95% CI of the mean (deterministic PRNG so reruns print the same numbers).
export function bootCI(a, reps = 1000) {
  if (a.length < 2) return [NaN, NaN];
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ms = [];
  for (let r = 0; r < reps; r++) { let t = 0; for (let i = 0; i < a.length; i++) t += a[Math.floor(rnd() * a.length)]; ms.push(t / a.length); }
  ms.sort((x, y) => x - y);
  return [ms[Math.floor(0.025 * reps)], ms[Math.floor(0.975 * reps)]];
}

// Metric accessor: PSNR of a bit-identical image (null) is reported as +Infinity; for curves
// use px5 / px2 / mae / inv which are always finite.
export const val = (r, metric) => (metric === 'psnr' ? (r.psnr ?? Infinity) : r[metric]);

export function group(rows, keyFn) {
  const m = new Map();
  for (const r of rows) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}

// E1 curves: one series per (model, key, axis): [[dθ, mean metric over poses]].
export function e1Curves(rows, metric = 'px5') {
  const g = group(rows.filter((r) => r.exp === 'E1'), (r) => `${r.model}|${r.key}|${r.axis}`);
  return [...g.entries()].map(([k, rs]) => {
    const [model, key, axis] = k.split('|');
    const byD = group(rs, (r) => r.dth);
    const points = [...byD.entries()].map(([d, a]) => [Number(d), mean(a.map((r) => val(r, metric)))]).sort((a, b) => a[0] - b[0]);
    return { model, key, axis, points };
  });
}

// Smallest dθ at which a rising curve reaches `level` (log-linear interpolation in dθ).
export function crossing(points, level) {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    if (y0 < level && y1 >= level) {
      if (x0 <= 0) return x1 * Math.min(1, Math.max(0, (level - y0) / (y1 - y0 || 1)));
      const t = (level - y0) / (y1 - y0 || 1);
      return Math.exp(Math.log(x0) + t * (Math.log(x1) - Math.log(x0)));
    }
    if (i === 1 && y0 >= level) return x0;
  }
  return null; // never reached within the tested range
}
