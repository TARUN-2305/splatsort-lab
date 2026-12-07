// Global depth ordering of splats: sort keys, key encodings, stable radix argsort.
//
// keys:  'z'      view-space depth   d·(p - c)
//        'radial' distance to the eye ‖p - c‖
//        'pivot'  distance to the neck pivot ‖p - q‖
// modes: 'exact'  float64 key (reference)
//        'f32'    key rounded to float32   (what a float32 GPU sort sees)
//        'f16'    key rounded to float16
//        'linear' b-bit integer bucket, linear over [min,max] of all keys (antimatter15 style,
//                 so splats behind the camera widen the range)
//        'linvis' b-bit integer bucket, linear over [NEAR, max] (keys below NEAR clamped):
//                 isolates the effect of the wasted behind-camera range from log spacing
//        'log'    b-bit integer bucket, linear in ln(max(key, NEAR))
// Order is ascending key = front to back. Ties keep file order (stable sort).
//
// For 'z' in 'exact' and 'linear' modes the constant term d·c is omitted: it does not
// change the order, and dropping it makes the order bit-for-bit independent of the eye
// position (invariance P1). Rounded and log modes need the true depth, so keep it.

export const NEAR = 0.2; // must match the renderer's near cull distance (3DGS uses 0.2)
export const KEYS = ['z', 'radial', 'pivot'];
export const MODES = ['exact', 'f32', 'f16', 'linear', 'linvis', 'log'];

export function f16round(x) {
  if (x === 0 || !Number.isFinite(x)) return x;
  const a = Math.abs(x);
  if (a >= 65520) return Math.sign(x) * Infinity;
  const e = Math.max(Math.floor(Math.log2(a)), -14);
  const q = 2 ** (e - 10);
  return Math.round(x / q) * q; // ties-to-even ignored (affects measure-zero cases only)
}

export function computeKeys(scene, P, key, mode) {
  const N = scene.N, p = scene.pos, k = new Float64Array(N);
  if (key === 'z') {
    const [dx, dy, dz] = P.f;
    const off = mode === 'exact' || mode === 'linear' ? 0 : dx * P.c[0] + dy * P.c[1] + dz * P.c[2];
    for (let i = 0; i < N; i++) k[i] = dx * p[3 * i] + dy * p[3 * i + 1] + dz * p[3 * i + 2] - off;
  } else {
    const o = key === 'radial' ? P.c : key === 'pivot' ? P.q : null;
    if (!o) throw new Error(`unknown key ${key}`);
    for (let i = 0; i < N; i++) {
      const x = p[3 * i] - o[0], y = p[3 * i + 1] - o[1], z = p[3 * i + 2] - o[2];
      k[i] = Math.sqrt(x * x + y * y + z * z);
    }
  }
  return k;
}

// Stable LSD radix argsort over 16-bit digits of one or two Uint32 key words.
function radixArgsort(words, N) { // words: [{arr: Uint32Array, bits}] least significant first
  let src = new Uint32Array(N), dst = new Uint32Array(N);
  for (let i = 0; i < N; i++) src[i] = i;
  const count = new Uint32Array(65536);
  for (const { arr, bits } of words) {
    for (let shift = 0; shift < bits; shift += 16) {
      count.fill(0);
      for (let i = 0; i < N; i++) count[(arr[i] >>> shift) & 0xffff]++;
      let nz = 0; for (let b = 0; b < 65536 && nz < 2; b++) if (count[b]) nz++;
      if (nz < 2) continue; // digit constant across all keys: pass is a no-op
      let sum = 0; for (let b = 0; b < 65536; b++) { const c = count[b]; count[b] = sum; sum += c; }
      for (let i = 0; i < N; i++) { const id = src[i]; dst[count[(arr[id] >>> shift) & 0xffff]++] = id; }
      [src, dst] = [dst, src];
    }
  }
  return src;
}

// Float64 keys -> order-preserving unsigned 64-bit (hi, lo) words.
function sortFloat64(keys) {
  const N = keys.length, f = new Float64Array(keys), u = new Uint32Array(f.buffer);
  const lo = new Uint32Array(N), hi = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    let l = u[2 * i], h = u[2 * i + 1]; // little endian
    if (h & 0x80000000) { h = ~h >>> 0; l = ~l >>> 0; } else h = (h | 0x80000000) >>> 0;
    lo[i] = l; hi[i] = h;
  }
  return radixArgsort([{ arr: lo, bits: 32 }, { arr: hi, bits: 32 }], N);
}

export function sortOrder(scene, P, { key = 'z', mode = 'exact', bits = 16 } = {}) {
  const t0 = performance.now();
  const k = computeKeys(scene, P, key, mode);
  const N = scene.N;
  let order;
  if (mode === 'exact' || mode === 'f32' || mode === 'f16') {
    if (mode === 'f32') for (let i = 0; i < N; i++) k[i] = Math.fround(k[i]);
    if (mode === 'f16') for (let i = 0; i < N; i++) k[i] = f16round(k[i]);
    order = sortFloat64(k);
  } else if (mode === 'linear' || mode === 'linvis' || mode === 'log') {
    if (mode === 'log') for (let i = 0; i < N; i++) k[i] = Math.log(Math.max(k[i], NEAR));
    if (mode === 'linvis') for (let i = 0; i < N; i++) k[i] = Math.max(k[i], NEAR);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < N; i++) { if (k[i] < lo) lo = k[i]; if (k[i] > hi) hi = k[i]; }
    const L = 2 ** bits - 1, s = hi > lo ? L / (hi - lo) : 0;
    const b = new Uint32Array(N);
    for (let i = 0; i < N; i++) b[i] = Math.min(L, Math.floor((k[i] - lo) * s));
    order = radixArgsort([{ arr: b, bits }], N);
  } else throw new Error(`unknown mode ${mode}`);
  return { order, ms: performance.now() - t0 };
}
