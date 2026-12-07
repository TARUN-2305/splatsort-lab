// Image and ordering metrics. Images are Float32Array RGB in [0,1], rows top to bottom.

export function compare(img, ref, W, H) {
  let se = 0, bad2 = 0, bad5 = 0, sumMax = 0;
  for (let p = 0; p < W * H; p++) {
    let m = 0;
    for (let ch = 0; ch < 3; ch++) { const d = img[3 * p + ch] - ref[3 * p + ch]; se += d * d; const a = d < 0 ? -d : d; if (a > m) m = a; }
    sumMax += m;
    if (m > 2 / 255) bad2++;
    if (m > 0.05) bad5++;
  }
  const mse = se / (3 * W * H);
  return {
    identical: mse === 0,
    psnr: mse === 0 ? null : 10 * Math.log10(1 / mse), // null = bit-identical (JSON has no Infinity)
    px2: bad2 / (W * H),   // fraction of pixels whose max channel error > 2/255
    px5: bad5 / (W * H),   // ... > 0.05
    mae: sumMax / (W * H), // mean of per-pixel max channel error
  };
}

// Normalised Kendall-tau distance between `order` and `refOrder`, restricted to splats with
// vis[i] = 1 (those that can reach the image). O(n log n) merge-sort inversion count.
export function inversionRate(order, refOrder, vis) {
  const rank = new Int32Array(refOrder.length);
  let m = 0;
  for (let n = 0; n < refOrder.length; n++) if (vis[refOrder[n]]) rank[refOrder[n]] = m++;
  if (m < 2) return 0;
  let a = new Int32Array(m), k = 0;
  for (let n = 0; n < order.length; n++) if (vis[order[n]]) a[k++] = rank[order[n]];
  let tmp = new Int32Array(m), inv = 0;
  for (let w = 1; w < m; w *= 2) {
    for (let lo = 0; lo < m; lo += 2 * w) {
      const mid = Math.min(lo + w, m), hi = Math.min(lo + 2 * w, m);
      let i = lo, j = mid, t = lo;
      while (i < mid && j < hi) { if (a[i] <= a[j]) tmp[t++] = a[i++]; else { tmp[t++] = a[j++]; inv += mid - i; } }
      while (i < mid) tmp[t++] = a[i++];
      while (j < hi) tmp[t++] = a[j++];
    }
    [a, tmp] = [tmp, a];
  }
  return inv / ((m * (m - 1)) / 2);
}

// Temporal flicker not explained by the reference: mean |(I_t - I_{t-1}) - (R_t - R_{t-1})|.
export function flicker(I, Ip, R, Rp) {
  let s = 0;
  for (let i = 0; i < I.length; i++) { const d = I[i] - Ip[i] - (R[i] - Rp[i]); s += d < 0 ? -d : d; }
  return s / I.length;
}

// Error heat-map (black -> red -> yellow) of max channel |img - ref| * gain, as RGBA bytes.
export function heatRGBA(img, ref, W, H, gain = 4) {
  const out = new Uint8ClampedArray(4 * W * H);
  for (let p = 0; p < W * H; p++) {
    const m = Math.min(1, gain * Math.max(Math.abs(img[3 * p] - ref[3 * p]), Math.abs(img[3 * p + 1] - ref[3 * p + 1]), Math.abs(img[3 * p + 2] - ref[3 * p + 2])));
    out[4 * p] = 255 * Math.min(1, 2 * m); out[4 * p + 1] = 255 * Math.max(0, 2 * m - 1); out[4 * p + 2] = 0; out[4 * p + 3] = 255;
  }
  return out;
}

export function toRGBA(img, W, H) {
  const out = new Uint8ClampedArray(4 * W * H);
  for (let p = 0; p < W * H; p++) { for (let ch = 0; ch < 3; ch++) out[4 * p + ch] = Math.round(255 * img[3 * p + ch]); out[4 * p + 3] = 255; }
  return out;
}
