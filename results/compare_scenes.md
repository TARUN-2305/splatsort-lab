# Cross-scene comparison

**procedural**: 31,000 splats, 256² · **train**: 1,026,508 splats, 512² · **truck**: 2,541,226 splats, 512²

## E1 — stale view-z sort (neck model, yaw): % pixels with error > 0.05 / > 2/255

| dθ | procedural px5 | train px5 | truck px5 | procedural px2 | train px2 | truck px2 |
|---|---:|---:|---:|---:|---:|---:|
| 0.25° | 0.00 | 0.01 | 0.01 | 0.10 | 0.43 | 0.27 |
| 1° | 0.00 | 0.06 | 0.03 | 0.60 | 2.12 | 1.19 |
| 4° | 0.00 | 0.64 | 0.23 | 4.37 | 10.73 | 6.75 |
| 8° | 0.05 | 1.89 | 0.81 | 11.64 | 21.71 | 14.93 |
| 16° | 0.19 | 4.57 | 2.01 | 25.26 | 38.60 | 27.42 |
| 32° | 5.51 | 12.07 | 6.65 | 46.82 | 63.78 | 44.37 |

## Fresh radial / pivot key vs the z-trained reference, and the crossover with a stale z-sort (px5)

| scene | fresh radial px5 % | fresh pivot px5 % | crossover z→radial (mean curve) | crossover per view: median (range, not reached) |
|---|---:|---:|---:|---:|
| procedural | 4.24 | 4.06 | 27.1° | 24.4° (23.3–27.2°, 1/4 n/r) |
| train | 12.16 | 11.96 | > 32° | 25.4° (19.5–31.3°, 4/10 n/r) |
| truck | 7.34 | 6.93 | > 32° | 23.9° (22.3–26.7°, 6/10 n/r) |

## Sort-age budget for the view-z key: largest dθ with mean px5 ≤ 1 % and the sort age it allows

| scene | dθ (px5 ≤ 1 %) | L @ 100°/s | L @ 200°/s | dθ (px2 ≤ 5 %) | L @ 100°/s |
|---|---:|---:|---:|---:|---:|
| procedural | 17.78° | 178 ms | 89 ms | 4.25° | 42 ms |
| train | 4.88° | 49 ms | 24 ms | 1.83° | 18 ms |
| truck | 8.91° | 89 ms | 45 ms | 2.93° | 29 ms |

## E2 — centre-eye sort shared by both eyes (px5 %, own eye → centre eye)

| scene | z | radial | pivot |
|---|---:|---:|---:|
| procedural | 0.00 → 0.00 (bit-identical) | 4.24 → 4.25 | 4.06 → 4.06 |
| train | 0.00 → 0.00 (bit-identical) | 12.16 → 12.15 | 11.95 → 11.95 |
| truck | 0.00 → 0.00 (bit-identical) | 7.33 → 7.35 | 6.94 → 6.94 |

## E3 — key encoding: PSNR (dB) / px2 % at 12 and 16 bits

| scene | linear 12 | lin-vis 12 | log 12 | linear 16 | lin-vis 16 | log 16 | f16 |
|---|---:|---:|---:|---:|---:|---:|---:|
| procedural | 52.0 / 4.23 | — | 62.2 / 0.36 | 65.8 / 0.18 | — | 73.8 / 0.07 | 65.4 / 0.20 |
| train | 30.4 / 28.38 | 36.6 / 16.31 | 44.7 / 5.49 | 47.0 / 4.03 | 53.4 / 1.32 | 59.7 / 0.27 | 48.3 / 2.91 |
| truck | 33.6 / 17.19 | 37.6 / 11.35 | 42.3 / 7.11 | 50.5 / 1.78 | 54.6 / 0.90 | 57.1 / 0.44 | 46.2 / 3.88 |

## E4 — async view-z sort during the head-turn trace: % frames with px5 > 1 %

| scene | every 0 ms | every 11.1 ms | every 33.3 ms | every 100 ms | every 250 ms |
|---|---:|---:|---:|---:|---:|
| procedural | 0.00 | 0.00 | 0.00 | 8.15 | 45.56 |
| train | 0.00 | 0.74 | 9.63 | 30.37 | 45.56 |
| truck | 0.00 | 0.00 | 2.22 | 26.67 | 52.96 |
