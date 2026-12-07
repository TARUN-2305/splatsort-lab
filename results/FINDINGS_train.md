# First real-scene results — Tanks & Temples *train* (preliminary, one scene)

> Superseded as the main write-up by [FINDINGS.md](FINDINGS.md), which covers train and truck together. This file keeps the train-specific detail.

*Run on 6 Dec 2026. Raw rows:*

- *`results/gpu_train_e1-e2-e3-e4-timing.json` (4,781 conditions, 614 s);*
- *`results/gpu_train_e3.json` (E3 rerun with the visible-range linear encoding, 200 conditions, 36 s).*

*Full tables: the matching `*_summary.md` files. Triptychs: `results/snapshots/gpu_train/`.*

## Setup

| Item | Value |
|---|---|
| Scene | `scenes/train.splat` (antimatter15 conversion of the 3DGS pretrained *train* model), 1,026,508 splats, SHA-256 `d371f544…2aa6af` |
| Views | the 10 training-camera poses embedded in antimatter15/splat `main.js` (`app/config/poses/train.json`) |
| Rendering | 512×512 per eye, 90° horizontal FOV, black background, WebGL2 RGBA32F float blending, Intel UHD (Mesa ANGLE), headless Chrome 158 |
| Reference | fresh, per-eye, full-precision (float64) **view-z** global sort, i.e. the order the model was trained with |
| Head model | neck pivot: eye 7.5 cm above and 8.05 cm in front of the pivot; IPD 63 mm; scene scale **estimated** at 0.5 units/m (ground ≈ 0.8 units below the cameras, assuming ≈ 1.6 m camera height) |
| Self-test | 7/7 pass on this scene, including bit-exact P1–P3 and GPU vs CPU renderer = 78.0 dB |

Metrics:

- **px2 / px5:** % of pixels whose max-channel error exceeds 2/255 / 0.05;
- **inv:** % of visible splat pairs out of order;
- **CI:** bootstrap 95% CI over the 10 views.

## Findings

**F1 — Stale view-z sorting degrades steadily, and much faster than on the procedural fixture (H1a supported).** Mean over 10 views, neck model, yaw lag:

| Δθ | 0.25° | 1° | 4° | 8° | 16° | 32° |
|---|---:|---:|---:|---:|---:|---:|
| PSNR (dB) | 58.6 | 51.3 | 42.6 | 38.5 | 34.4 | 29.0 |
| px2 % | 0.43 | 2.12 | 10.7 | 21.7 | 38.6 | 63.8 |
| px5 % | 0.01 | 0.06 | 0.64 | 1.89 [0.95, 3.08] | 4.57 | 12.1 |

The curves are identical under the eye-centred and neck-pivot models, as P1 predicts. At 8°, px5 is 1.89% here versus 0.05% on the procedural room, so sensitivity is strongly scene-dependent.

**F2 — Invariances hold on the real scene (H1b supported).**

- Radial key under eye-centred rotation: error is exactly constant in Δθ.
- Radial key under the neck model, with the eye moving up to 42 mm at 32°: px5 changes by at most 0.05 percentage points.
- Pivot key: exactly constant.

**F3 — Switching to a radial key is not free on a z-trained model (H1c not supported on the mean).**

- A *fresh* radial sort differs from the training-consistent image by px5 = 12.2% (30.4 dB). A fresh pivot sort differs by 12.0% (30.5 dB).
- A stale z-sort reaches the same level only at Δθ ≈ 32° on the mean curves. Per view, the median crossover is **25.4°** (range 19.5–31.3°), and 4 of 10 views do not cross within 32°.
- H1c predicted θ× < 25°. That fails on the mean curves and holds only for some individual views.
- Practical reading: on this scene, a z-sort that is ~25–32° out of date is about as wrong as a perfectly fresh radial sort. Radial sorting pays off only when the sort is older than roughly 250–320 ms at 100°/s.

**F4 — Sort-age budget for the view-z key** (largest Δθ with mean error under a threshold; L = Δθ/ω):

| threshold | Δθ | L @ 30°/s | L @ 100°/s | L @ 200°/s |
|---|---:|---:|---:|---:|
| px5 ≤ 1 % | 4.9° | 163 ms | 49 ms | 24 ms |
| px5 ≤ 0.1 % | 1.3° | 43 ms | 13 ms | 7 ms |
| px2 ≤ 5 % | 1.8° | 61 ms | 18 ms | 9 ms |
| px2 ≤ 1 % | 0.5° | 17 ms | 5 ms | 3 ms |

antimatter15's re-sort skip threshold of ≈ 8.1° corresponds to px5 ≈ 1.9% (CI 0.95–3.1%), which is above the 1% budget.

**F5 — Centre-eye sort sharing (H2 supported).**

- View-z key: the centre-eye sort gives **bit-identical** images for both eyes in all 20 eye × view cases (P1).
- Radial key: no measurable penalty at IPD = 63 mm (px5 12.15% centre-eye vs 12.16% own-eye).

**F6 — Key encoding: log spacing helps, and half of the naïve gap is wasted range (H3 supported, confound separated).** At 16 bits:

| Encoding | PSNR (dB) | px2 % |
|---|---:|---:|
| linear over all keys (antimatter15 style) | 47.0 | 4.03 |
| linear over visible [near, max] | 53.4 | 1.32 |
| **log** | **59.7** | **0.27** |
| float16 | 48.3 | 2.91 |
| float32 | 100.3 | 0.00 |

- Across bit depths, log ≈ visible-range linear + ~2 bits ≈ all-range linear + ~3–3.5 bits.
- The all-range key at view 1 spans −73.7 to +30.8 scene units: splats far *behind* the camera widen the range.
- So the 16-bit linear keys used in practice change about 4% of pixels by more than 2/255 on this scene.

**F7 — Async sort during a head turn (E4).** Minimum-jerk yaw trace at 90 Hz with peaks ≈ 94/141/234 °/s; one view:

| sort interval | max |Δθ| | mean px5 % | frames with px5 > 1 % |
|---|---:|---:|---:|
| every frame (sync) | 0° | 0.00 | 0 % |
| 11.1 ms (1 frame stale) | 3.2° | 0.04 | 0.7 % |
| 33.3 ms | 13.4° | 0.30 | 9.6 % |
| 100 ms | 38.1° | 1.81 | 30 % |
| 250 ms (≈ antimatter15's 4 Hz) | 53.8° | 6.99 | 46 % |

**F8 — Cost** (single-threaded JS on the main thread, 1M splats; describes this implementation only):

| Encoding | Sort time |
|---|---|
| float64 radix | 46–67 ms |
| float32 | 35–39 ms |
| 16-bit linear | 15–18 ms |
| 16-bit log | 25–28 ms |

My float16 path is slow (84–101 ms) because of a naïve JavaScript rounding step.

## Caveats (state these in the paper)

1. **One trained scene, 10 views, one GPU.** The procedural fixture behaves very differently, so the magnitudes are scene-dependent. Run at least two more scenes (e.g. truck, garden) before generalising.
2. **The reference is the z-trained render, not photographs.** "Error" means deviation from training-consistent output. Radial and pivot keys could be closer to the photographs at some views. Comparing against held-out photographs would settle this.
3. **The 90°×90° per-eye view exceeds the training FOV** (≈ 80°×50°), so the periphery (sky smears, floaters) contributes to the error. A rerun at the training intrinsics is a useful sensitivity check.
4. **The scene scale is an estimate** (0.5 units/m). It affects only the neck and stereo conditions, whose effects were negligible here.
5. **The E4 flicker metric is relative to the reference.** For radial and pivot keys it mostly reflects the reference's own rotation popping. Compare flicker only within a key.
6. **px2 and px5 are threshold statistics, not perceptual metrics.** FLIP on the saved triptychs is still to do. The E4 trace is synthetic and uses one view.
