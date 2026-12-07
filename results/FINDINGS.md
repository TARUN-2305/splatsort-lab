# Findings — two real scenes (preliminary)

*Runs on 6–7 Dec 2026, WebGL2 (RGBA32F float blending) on Intel UHD / Mesa ANGLE, headless Chrome 158, 512×512 per eye, 90° FOV, black background.*

*Side-by-side table: [compare_scenes.md](compare_scenes.md). Per-scene tables: `*_summary.md`. Train-only notes: [FINDINGS_train.md](FINDINGS_train.md). Triptychs: `snapshots/gpu_train/`, `snapshots/gpu_truck/`.*

| | **train** (Tanks & Temples) | **truck** (Tanks & Temples) |
|---|---|---|
| Splats | 1,026,508 | 2,541,226 |
| SHA-256 | `d371f544…2aa6af` | `62b11293…59b212` |
| Views | 10 **training-camera** poses (from antimatter15 `main.js`) | 10 **derived** poses: 5 m orbit around the truck, 1.6 m eye height |
| Scene scale (estimate) | 0.5 units/m (camera height ≈ 1.6 m) | 1.0 units/m (truck footprint ≈ 5.4 × 2.2 units vs a ≈ 5.5 × 2 m pickup) |
| Up axis | mean camera up | RANSAC ground-plane normal |
| Self-test | 7/7, GPU vs CPU 78.0 dB | 7/7, GPU vs CPU 75.5 dB |
| Protocol run | 4,781 conditions, 614 s | 4,841 conditions, 1,291 s |

The reference is a fresh, per-eye, full-precision view-z sort (the training-consistent order).

- **px5 / px2:** % of pixels whose max-channel error exceeds 0.05 / 2/255.
- Values are means over the 10 views; brackets are bootstrap 95% CIs.

## Hypotheses

| | Statement (from the proposal) | train | truck | Verdict |
|---|---|---|---|---|
| H1a | Stale view-z error rises monotonically with Δθ and is the same under eye-centred and neck-pivot rotation | yes | yes | **Supported** |
| H1b | Radial error is constant under eye-centred rotation and nearly constant under neck-pivot rotation; pivot error is exactly constant | yes (≤ 0.05 pp change) | yes (≤ 0.05 pp change) | **Supported** |
| H1c | A crossover θ× between stale z and fresh radial exists and lies below 25° on at least one real scene | mean curve > 32°; per view median 25.4° (19.5–31.3°, 4/10 not reached) | mean curve > 32° (px5), 27.9° (px2); per view median 23.9° (22.3–26.7°, 6/10 not reached) | **Not supported on the scene means; holds only for individual views** |
| H2 | A centre-eye z-sort adds zero error; a centre-eye radial sort adds a non-zero error | z bit-identical; radial +0.00 pp | z bit-identical; radial +0.02 pp | **z part supported; the radial penalty is negligible at 63 mm IPD** |
| H3 | At equal bits, log keys beat linear keys | yes, at every bit depth | yes, at every bit depth | **Supported**; about half the naïve gain is wasted range (F6) |

## Headline results

**F1 — Stale view-z sort.** px5 / px2 (%), neck model, yaw lag:

| Δθ | 1° | 4° | 8° | 16° | 32° |
|---|---:|---:|---:|---:|---:|
| train | 0.06 / 2.1 | 0.64 / 10.7 | 1.89 / 21.7 | 4.57 / 38.6 | 12.1 / 63.8 |
| truck | 0.03 / 1.2 | 0.23 / 6.8 | 0.81 / 14.9 | 2.01 / 27.4 | 6.65 / 44.4 |
| procedural fixture | 0.00 / 0.6 | 0.00 / 4.4 | 0.05 / 11.6 | 0.19 / 25.3 | 5.51 / 46.8 |

The shape of the curve is consistent across scenes; the magnitude is scene-dependent (train ≈ 2× truck in px5).

**F2 — Sort-age budget for the view-z key (px5 ≤ 1 %).**

| Scene | Max Δθ | L @ 100°/s | L @ 200°/s |
|---|---:|---:|---:|
| train | 4.9° | 49 ms | 24 ms |
| truck | 8.9° | 89 ms | 45 ms |

For the stricter px2 ≤ 5 %: 1.8° / 2.9°, i.e. 18 / 29 ms at 100°/s.

antimatter15's ≈ 8.1° re-sort skip threshold:

| Scene | px5 at 8° | Within the 1 % budget? |
|---|---:|---|
| train | 1.9 % | no |
| truck | 0.81 % | just yes |

**F3 — Radial / pivot keys are not free on z-trained models.** A *fresh* radial sort differs from the training-consistent image by:

| Scene | px5 | PSNR |
|---|---:|---:|
| train | 12.2 % | 30.4 dB |
| truck | 7.3 % | 32.0 dB |

A stale z-sort reaches that level only at roughly 24–32° of staleness: 240–320 ms of sort age at 100°/s. Pivot is marginally better than radial on both scenes (train 12.0 %, truck 6.9 %) and is exactly invariant to head rotation.

**F4 — Neck-pivot eye translation is negligible.** The eye moves up to 42 mm (train) and 50 mm (truck) at 32°. The radial-key error changes by at most 0.05 percentage points.

**F5 — Stereo sort sharing.**

- View-z: the centre-eye sort gives bit-identical images for both eyes (40 eye × view cases over the two scenes).
- Radial: no measurable penalty (+0.00 / +0.02 pp).

**F6 — Key encoding** (PSNR dB / px2 %), at 16 bits:

| | linear (all keys, antimatter15 style) | linear [near, max] | log | float16 |
|---|---|---|---|---|
| train | 47.0 / 4.03 | 53.4 / 1.32 | **59.7 / 0.27** | 48.3 / 2.91 |
| truck | 50.5 / 1.78 | 54.6 / 0.90 | **57.1 / 0.44** | 46.2 / 3.88 |

- The ranking linear < lin-vis < log holds at every bit depth from 8 to 20 on both scenes.
- At 16 bits, roughly half of the linear → log gain comes from excluding splats behind the camera from the key range; the rest comes from log spacing.
- On train, log ≈ lin-vis + ~2 bits; on truck, ≈ +1–1.5 bits.
- Float16 keys are no better than 16-bit linear integer keys.

**F7 — Async sort during head turns** (one synthetic trace with peaks ≈ 94 / 141 / 234 °/s; % of frames with px5 > 1 %):

| Sort interval | 11 ms | 33 ms | 100 ms | 250 ms |
|---|---:|---:|---:|---:|
| train | 0.7 | 9.6 | 30 | 46 |
| truck | 0 | 2.2 | 27 | 53 |

At long sort ages the frame count mostly reflects the trace's turn/hold structure. Mean px5 is the more informative number there (train 7.0 %, truck 3.6 % at 250 ms).

## What this supports saying in the paper (and what it does not)

**Supported:**

- On two trained scenes, the image error of stale global view-z sorting grows steadily from sub-degree offsets.
- The error budget is a handful of degrees, i.e. tens of milliseconds at moderate VR head speeds.
- A rotation-invariant radial key trades that for a constant error of roughly the magnitude of a 25–30° stale z-sort.
- A centre-eye z-sort is exact for parallel-axis stereo.
- Log-encoded keys reduce quantisation error, and part of the naïve linear key's error is range wasted on splats behind the camera.

**Not supported:**

- Any claim beyond these two scenes, this renderer family and this GPU.
- Perceptual visibility: px2 / px5 are not perceptual measures and FLIP has not been run.
- That radial sorting looks *worse to people*: the reference is the training-consistent render, not the photographs.

## Caveats

1. **Two scenes, 10 views each.** The truck views are derived, not the training cameras. Magnitudes differ ~2× between scenes.
2. **The reference is the z-trained render.** Radial or pivot keys could be closer to the photographs at some views.
3. **The 90° square per-eye FOV exceeds the training FOV,** so peripheral, poorly reconstructed regions count towards the error.
4. **Scales are estimates.** They affect only the neck and stereo conditions, whose effects were negligible.
5. **The E4 flicker metric is reference-relative** (compare within a key only). The E4 trace is synthetic and uses one view.
6. **Sort timings are single-threaded JavaScript** on the main thread and describe this implementation only.
