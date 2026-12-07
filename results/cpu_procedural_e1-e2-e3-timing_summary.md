# Summary: results/cpu_procedural_e1-e2-e3-timing.json

scene **procedural** (31000 splats) · backend **cpu** · 128x128, FOV 90° · 2026-12-06T17:40:48.549Z

Means over view poses; brackets = bootstrap 95% CI over poses. px2 / px5 = % pixels whose max channel error exceeds 2/255 / 0.05; inv = % visible splat pairs out of order.

## E1 — stale sort

| axis | head model | key | dθ (°) | eye shift (mm) | PSNR (dB) | px2 % | px5 % | inv % |
|---|---|---|---:|---:|---:|---:|---:|---:|
| yaw | eye | z | 0 | 0.0 | identical | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 |
| yaw | eye | z | 0.25 | 0.0 | 70.9 | 0.03 [NaN, NaN] | 0.00 [NaN, NaN] | 0.15 |
| yaw | eye | z | 0.5 | 0.0 | 60.7 | 0.85 [NaN, NaN] | 0.00 [NaN, NaN] | 0.30 |
| yaw | eye | z | 1 | 0.0 | 59.7 | 0.88 [NaN, NaN] | 0.00 [NaN, NaN] | 0.60 |
| yaw | eye | z | 2 | 0.0 | 56.9 | 1.37 [NaN, NaN] | 0.00 [NaN, NaN] | 1.19 |
| yaw | eye | z | 4 | 0.0 | 53.0 | 3.31 [NaN, NaN] | 0.00 [NaN, NaN] | 2.31 |
| yaw | eye | z | 8 | 0.0 | 48.5 | 10.94 [NaN, NaN] | 0.00 [NaN, NaN] | 4.39 |
| yaw | eye | z | 16 | 0.0 | 43.4 | 23.56 [NaN, NaN] | 0.10 [NaN, NaN] | 8.61 |
| yaw | eye | z | 32 | 0.0 | 36.0 | 45.21 [NaN, NaN] | 6.23 [NaN, NaN] | 19.42 |
| yaw | eye | radial | 0 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 0.25 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 0.5 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 1 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 2 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 4 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 8 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 16 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | eye | radial | 32 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | neck | z | 0 | 0.0 | identical | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 |
| yaw | neck | z | 0.25 | 0.4 | 70.9 | 0.03 [NaN, NaN] | 0.00 [NaN, NaN] | 0.15 |
| yaw | neck | z | 0.5 | 0.8 | 60.7 | 0.85 [NaN, NaN] | 0.00 [NaN, NaN] | 0.30 |
| yaw | neck | z | 1 | 1.6 | 59.7 | 0.88 [NaN, NaN] | 0.00 [NaN, NaN] | 0.60 |
| yaw | neck | z | 2 | 3.2 | 56.9 | 1.37 [NaN, NaN] | 0.00 [NaN, NaN] | 1.19 |
| yaw | neck | z | 4 | 6.4 | 53.0 | 3.31 [NaN, NaN] | 0.00 [NaN, NaN] | 2.31 |
| yaw | neck | z | 8 | 12.9 | 48.5 | 10.94 [NaN, NaN] | 0.00 [NaN, NaN] | 4.39 |
| yaw | neck | z | 16 | 25.7 | 43.4 | 23.56 [NaN, NaN] | 0.10 [NaN, NaN] | 8.61 |
| yaw | neck | z | 32 | 50.9 | 36.0 | 45.21 [NaN, NaN] | 6.23 [NaN, NaN] | 19.42 |
| yaw | neck | radial | 0 | 0.0 | 37.5 | 42.27 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | neck | radial | 0.25 | 0.4 | 37.5 | 42.24 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | neck | radial | 0.5 | 0.8 | 37.5 | 42.24 [NaN, NaN] | 3.41 [NaN, NaN] | 7.97 |
| yaw | neck | radial | 1 | 1.6 | 37.5 | 42.22 [NaN, NaN] | 3.39 [NaN, NaN] | 7.97 |
| yaw | neck | radial | 2 | 3.2 | 37.5 | 42.21 [NaN, NaN] | 3.39 [NaN, NaN] | 7.97 |
| yaw | neck | radial | 4 | 6.4 | 37.5 | 42.24 [NaN, NaN] | 3.39 [NaN, NaN] | 7.98 |
| yaw | neck | radial | 8 | 12.9 | 37.5 | 42.17 [NaN, NaN] | 3.39 [NaN, NaN] | 7.99 |
| yaw | neck | radial | 16 | 25.7 | 37.5 | 42.15 [NaN, NaN] | 3.39 [NaN, NaN] | 8.02 |
| yaw | neck | radial | 32 | 50.9 | 37.6 | 41.67 [NaN, NaN] | 3.31 [NaN, NaN] | 8.06 |
| yaw | neck | pivot | 0 | 0.0 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 0.25 | 0.4 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 0.5 | 0.8 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 1 | 1.6 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 2 | 3.2 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 4 | 6.4 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 8 | 12.9 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 16 | 25.7 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |
| yaw | neck | pivot | 32 | 50.9 | 37.6 | 41.50 [NaN, NaN] | 3.28 [NaN, NaN] | 7.90 |

**Crossover** — smallest staleness dθ at which a stale view-z sort is as bad as a *fresh* radial / pivot sort (same head model, metric = px5 and px2):

| axis | head model | vs key | level px5 % | dθ× (px5) | level px2 % | dθ× (px2) |
|---|---|---|---:|---:|---:|---:|
| yaw | eye | radial | 3.41 | 23.3° | 42.27 | 29.1° |
| yaw | neck | radial | 3.41 | 23.3° | 42.27 | 29.1° |
| yaw | neck | pivot | 3.28 | 22.9° | 41.50 | 28.4° |

## E2 — one centre-eye sort reused for each eye

| key | sort from | PSNR (dB) | px2 % | px5 % | inv % |
|---|---|---:|---:|---:|---:|
| z | own eye | identical | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 |
| z | centre eye | identical | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | 0.00 |
| radial | own eye | 37.5 | 42.40 [41.61, 43.18] | 3.36 [3.16, 3.55] | 7.96 |
| radial | centre eye | 37.5 | 42.42 [41.83, 43.02] | 3.38 [3.18, 3.58] | 7.96 |
| pivot | own eye | 37.6 | 41.58 [40.95, 42.22] | 3.27 [3.09, 3.45] | 7.90 |
| pivot | centre eye | 37.6 | 41.58 [40.95, 42.22] | 3.27 [3.09, 3.45] | 7.90 |

## E3 — sort-key encoding (fresh sort; reference = full-precision sort with the same key)

| key | encoding | bits | PSNR (dB) | px2 % | px5 % | inv % | sort ms |
|---|---|---:|---:|---:|---:|---:|---:|
| z | linear | 8 | 36.3 | 57.92 [NaN, NaN] | 4.35 [NaN, NaN] | 4.18 | 1.8 |
| z | linear | 10 | 45.0 | 21.35 [NaN, NaN] | 0.05 [NaN, NaN] | 1.13 | 0.6 |
| z | linear | 12 | 53.8 | 2.73 [NaN, NaN] | 0.00 [NaN, NaN] | 0.28 | 0.7 |
| z | linear | 14 | 60.0 | 0.56 [NaN, NaN] | 0.00 [NaN, NaN] | 0.07 | 0.7 |
| z | linear | 16 | 66.1 | 0.15 [NaN, NaN] | 0.00 [NaN, NaN] | 0.02 | 0.8 |
| z | linear | 20 | 88.9 | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 | 0.9 |
| z | log | 8 | 47.0 | 12.88 [NaN, NaN] | 0.05 [NaN, NaN] | 1.08 | 2.1 |
| z | log | 10 | 55.1 | 2.49 [NaN, NaN] | 0.00 [NaN, NaN] | 0.27 | 0.9 |
| z | log | 12 | 63.0 | 0.29 [NaN, NaN] | 0.00 [NaN, NaN] | 0.07 | 1.7 |
| z | log | 14 | 72.1 | 0.02 [NaN, NaN] | 0.00 [NaN, NaN] | 0.02 | 1.2 |
| z | log | 16 | 80.1 | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 | 1.3 |
| z | log | 20 | 90.2 | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 | 1.3 |
| z | f32 | 32 | identical | 0.00 [NaN, NaN] | 0.00 [NaN, NaN] | 0.00 | 1.7 |
| z | f16 | 16 | 68.4 | 0.04 [NaN, NaN] | 0.00 [NaN, NaN] | 0.04 | 3.2 |

## T — sort time (keys + argsort, single thread)

| key | encoding | bits | median ms | IQR ms |
|---|---|---:|---:|---|
| z | exact |  | 0.9 | 0.8–0.9 |
| radial | exact |  | 0.8 | 0.8–0.8 |
| pivot | exact |  | 1.0 | 1.0–1.1 |
| z | f32 |  | 1.1 | 1.1–1.2 |
| radial | f32 |  | 0.8 | 0.8–0.9 |
| pivot | f32 |  | 0.8 | 0.8–0.9 |
| z | f16 |  | 2.3 | 2.3–2.4 |
| radial | f16 |  | 2.2 | 2.1–2.4 |
| pivot | f16 |  | 2.3 | 2.3–2.4 |
| z | linear | 16 | 0.6 | 0.6–0.6 |
| radial | linear | 16 | 0.4 | 0.4–0.6 |
| pivot | linear | 16 | 0.4 | 0.4–0.4 |
| z | linear | 12 | 0.4 | 0.3–0.4 |
| radial | linear | 12 | 0.3 | 0.3–0.4 |
| pivot | linear | 12 | 0.5 | 0.5–0.6 |
| z | log | 16 | 0.6 | 0.6–0.6 |
| radial | log | 16 | 0.6 | 0.6–0.6 |
| pivot | log | 16 | 0.6 | 0.6–0.6 |
| z | linear | 20 | 0.6 | 0.5–0.6 |
| radial | linear | 20 | 0.6 | 0.5–0.6 |
| pivot | linear | 20 | 0.6 | 0.5–0.6 |
