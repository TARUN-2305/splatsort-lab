# Pilot summary (synthetic scene, 31k splats, 256x256, mean of 4 view yaws)

Reference = fresh per-eye float32 view-space-z sort. PILOT ON SYNTHETIC DATA: shapes of curves only, not results about real 3DGS scenes.

## E1 - stale sort (sort pose lags render pose by dθ of head yaw)

| head model | key | dθ (deg) | PSNR vs ref (dB) | % px err > 2/255 | % px err > 0.05 | % visible pairs inverted |
|---|---|---:|---:|---:|---:|---:|
| eye | z | 0 | identical | 0.00 | 0.00 | 0.000 |
| eye | z | 0.5 | 62.8 | 0.52 | 0.00 | 0.224 |
| eye | z | 1 | 58.4 | 1.01 | 0.00 | 0.447 |
| eye | z | 2 | 53.8 | 3.30 | 0.00 | 0.890 |
| eye | z | 4 | 49.2 | 10.36 | 0.00 | 1.776 |
| eye | z | 8 | 44.8 | 20.34 | 0.28 | 3.671 |
| eye | z | 16 | 34.6 | 55.52 | 13.85 | 7.824 |
| eye | z | 32 | 27.1 | 78.44 | 25.96 | 16.727 |
| eye | radial | 0 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 0.5 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 1 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 2 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 4 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 8 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 16 | 33.3 | 71.41 | 11.37 | 8.698 |
| eye | radial | 32 | 33.3 | 71.41 | 11.37 | 8.698 |
| neck | z | 0 | identical | 0.00 | 0.00 | 0.000 |
| neck | z | 0.5 | 63.2 | 0.46 | 0.00 | 0.224 |
| neck | z | 1 | 58.0 | 0.98 | 0.00 | 0.447 |
| neck | z | 2 | 53.3 | 4.70 | 0.00 | 0.890 |
| neck | z | 4 | 48.6 | 12.52 | 0.00 | 1.777 |
| neck | z | 8 | 44.2 | 21.56 | 0.31 | 3.674 |
| neck | z | 16 | 34.2 | 57.19 | 13.59 | 7.830 |
| neck | z | 32 | 26.8 | 79.07 | 26.67 | 16.779 |
| neck | radial | 0 | 33.1 | 71.10 | 11.70 | 8.743 |
| neck | radial | 0.5 | 33.1 | 71.11 | 11.69 | 8.743 |
| neck | radial | 1 | 33.1 | 71.11 | 11.69 | 8.744 |
| neck | radial | 2 | 33.1 | 71.13 | 11.73 | 8.744 |
| neck | radial | 4 | 33.1 | 71.11 | 11.80 | 8.744 |
| neck | radial | 8 | 33.1 | 71.07 | 11.82 | 8.745 |
| neck | radial | 16 | 33.1 | 71.10 | 11.93 | 8.743 |
| neck | radial | 32 | 33.1 | 70.95 | 11.86 | 8.732 |
| neck | pivot | 0 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 0.5 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 1 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 2 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 4 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 8 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 16 | 33.5 | 69.00 | 11.00 | 8.597 |
| neck | pivot | 32 | 33.5 | 69.00 | 11.00 | 8.597 |

## E2 - centre-eye sort reused for the left eye (IPD 63 mm, parallel view axes)

| key | sort computed from | PSNR vs ref (dB) | % px err > 2/255 | % px err > 0.05 | % visible pairs inverted |
|---|---|---:|---:|---:|---:|
| z | own-eye | identical | 0.00 | 0.00 | 0.000 |
| z | centre-eye | identical | 0.00 | 0.00 | 0.000 |
| radial | own-eye | 33.1 | 71.32 | 11.72 | 8.735 |
| radial | centre-eye | 33.1 | 71.06 | 11.81 | 8.744 |
| pivot | own-eye | 33.4 | 68.94 | 11.17 | 8.597 |
| pivot | centre-eye | 33.4 | 68.94 | 11.17 | 8.597 |

## E3 - quantised view-z key, fresh sort

| far "sky" splats | encoding | bits | PSNR vs ref (dB) | % px err > 2/255 | % px err > 0.05 | % visible pairs inverted |
|---|---|---:|---:|---:|---:|---:|
| yes | linear | 8 | 37.2 | 51.35 | 3.08 | 3.114 |
| yes | linear | 10 | 44.4 | 16.36 | 0.63 | 0.831 |
| yes | linear | 12 | 53.7 | 2.74 | 0.03 | 0.209 |
| yes | linear | 14 | 61.5 | 0.38 | 0.00 | 0.052 |
| yes | linear | 16 | 67.4 | 0.13 | 0.00 | 0.013 |
| yes | log | 8 | 45.9 | 11.16 | 0.42 | 0.975 |
| yes | log | 10 | 55.0 | 2.20 | 0.00 | 0.243 |
| yes | log | 12 | 62.8 | 0.29 | 0.00 | 0.061 |
| yes | log | 14 | 70.2 | 0.08 | 0.00 | 0.015 |
| yes | log | 16 | 76.3 | 0.04 | 0.00 | 0.004 |
| no | linear | 8 | 49.0 | 9.76 | 0.01 | 0.502 |
| no | linear | 10 | 56.6 | 1.09 | 0.00 | 0.124 |
| no | linear | 12 | 64.5 | 0.23 | 0.00 | 0.031 |
| no | linear | 14 | 72.1 | 0.02 | 0.00 | 0.008 |
| no | linear | 16 | 78.6 | 0.00 | 0.00 | 0.002 |
| no | log | 8 | 47.5 | 8.00 | 0.31 | 0.715 |
| no | log | 10 | 57.3 | 1.30 | 0.00 | 0.178 |
| no | log | 12 | 66.0 | 0.09 | 0.00 | 0.045 |
| no | log | 14 | 72.3 | 0.01 | 0.00 | 0.011 |
| no | log | 16 | 78.1 | 0.00 | 0.00 | 0.003 |
