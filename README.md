# SplatSort Lab

An instrumented Gaussian-splat renderer for the CS373IA experiential-learning study **"Stale, Shared, Quantised: Measuring the Image Error of Approximate Depth Sorting in Real-Time Gaussian Splatting under VR Head Motion"**. The research question, literature and protocol are in [RESEARCH_PROPOSAL.md](RESEARCH_PROPOSAL.md).

The app renders every frame twice:

- **Reference:** a fresh, full-precision view-space-z depth sort for the exact eye pose.
- **Approximate:** a depth order computed for a *different* pose (stale, shared between eyes) or with a coarser key.

It then shows and measures the difference. Everything is plain JavaScript and WebGL2: no npm packages, no build step, no GPU vendor lock-in.

## Quick start

```bash
node tools/serve.mjs
```

Then open <http://localhost:8765/app/> in **Chrome or Firefox**. WebGL2 is required.

> The browser pane built into the Claude desktop app has WebGL switched off, so the app cannot render there. Use a normal browser.

## Five-minute demo script (for presenting to faculty)

1. **Show the problem.** On the procedural room, drag the **Δθ** slider from 0° up to 32°. The middle panel is drawn with an order sorted for a head pose Δθ earlier. The right panel lights up where the image is wrong, and the PSNR, pixel-error and pairs-out-of-order readouts update live.
2. **Change the key.** Switch to **Radial** with **Rotate about eye**. Moving Δθ now changes nothing, because radial order is invariant to rotation about the eye (P2). Switch to **Neck pivot**: radial now drifts a little, because the eye translates. The **Neck pivot** key is invariant again (P3).
3. **Stereo.** Set **Rendered eye = Left** and **Sort computed for = Centre eye**. With the view-z key the error panel is black, because a centre-eye z-sort is exact for both eyes (P1). With the radial key it is not.
4. **Quantisation.** Set Δθ = 0, choose **linear** and lower the bits to 8–10. Misordering appears as noisy bands. Switch to **log** at the same bit depth.
5. **Real-time view.** Switch the mismatch mode to **Sort age × head speed**, set the sort age to 250 ms (about antimatter15's async sort), and press **Play head turn**. The chart plots error against time while the gauge shows the sort's age and angular offset.
6. **Evidence.** Press **Self-test**: 7 checks, including the bit-exact invariances and a GPU-vs-CPU cross-check. Then press **Sweep Δθ for this view** to plot error curves and crossover angles.

## Running the experiments

| How | Command / action | Output |
|---|---|---|
| Browser | Tick E1–E4 / T in **Experiment runner**, choose resolution and max poses, then **Run experiments** | `results/gpu_<scene>_<exps>.json` and triptych PNGs in `results/snapshots/` (saved by the local server) |
| Headless Chrome (unattended) | `node tools/headless.mjs --url "http://localhost:8765/app/?run=e1,e2,e3,e4,timing&res=512&poses=12" --timeout 3600` | same as above |
| CPU only (no GPU) | `node tools/cpu_eval.mjs --scene procedural --exp e1,e2,e3 --res 256 --poses 4` | `results/cpu_<scene>_<exps>.json` |
| Self-test (CPU) | `node tools/cpu_eval.mjs --selftest` | PASS / FAIL lines |
| Tables + crossovers | `node tools/summarize.mjs results/<file>.json` | `results/<file>_summary.md` |

`tools/headless.mjs` uses any Chrome binary: set `--chrome <path>` or the `CHROME` environment variable. It uses a throwaway profile and runs on this laptop's Intel GPU through ANGLE. `--gpu swiftshader` forces software rendering.

**Experiments** (configured in `DEFAULT_CONFIG` in [app/src/protocol.js](app/src/protocol.js)):

- **E1, stale sort:** Δθ ∈ {0, 0.25, 0.5, 1, 2, 4, 8, 16, 32}° of yaw. Keys z/radial under the eye-centred model; z/radial/pivot under the neck-pivot model.
- **E2, stereo:** each eye rendered with its own sort versus the centre-eye sort.
- **E3, key encoding:** three integer encodings at 8–20 bits, plus float32 and float16 keys. The reference is a full-precision sort with the same key. The integer encodings are:
  - linear over all keys (antimatter15 style);
  - linear over the visible range [near, max];
  - log.
- **E4, playback:** a 3 s minimum-jerk head-yaw trace at 90 Hz (peaks ≈ 94, 141 and 234 °/s). The asynchronous sort runs at intervals of 0, 11.1, 33.3, 100 and 250 ms. Recorded per frame: error, flicker, sort age and Δθ.
- **T, timing:** sort time per key and encoding (15 repetitions, median and IQR).

**Metrics:**

- PSNR (`null` = bit-identical);
- % pixels whose max-channel error > 2/255 (`px2`) and > 0.05 (`px5`);
- mean max-channel error;
- normalised Kendall-τ inversion rate over splats that can reach the image;
- E4 flicker = mean |(Iₜ − Iₜ₋₁) − (Rₜ − Rₜ₋₁)|.

FLIP is not computed in-app. Saved triptych PNGs can be scored offline with NVlabs/flip.

## Real (pretrained) scenes

```bash
bash tools/download_scenes.sh train
```

This downloads 32.8 MB from huggingface.co/cakewalk/splat-data into `scenes/`. **Check the licence terms first and don't redistribute the files.** Then open:

```
http://localhost:8765/app/?scene=/scenes/train.splat&up=0,-1,0&bg=0,0,0
```

- **`up`** is the scene's vertical axis, used for head yaw. COLMAP-based captures are usually `0,-1,0`; adjust if the horizon is tilted.
- **`upm`** = scene units per metre. It scales the 8 cm neck offset and the 63 mm IPD, and matters only for the neck and stereo conditions. Calibrate it from a known length in the scene; for example, the train scene's rails use the 1.435 m standard gauge.
- **`max`** loads only the first N splats, for a slow GPU.
- **Experiment poses:** navigate (drag, W A S D / Q E, Shift for speed), click **Add view as experiment pose** for each of about 12 views, then **Save poses**. They are written to `app/config/poses/<scene>.json`, which both the browser runner and `cpu_eval.mjs` load automatically.

## Verification record (6 Dec 2026, this laptop: Intel UHD / Mesa ANGLE, Chrome 158 headless)

- GPU self-test **7/7 pass**:
  - P1, P2 and P3 hold **bit-for-bit**;
  - determinism and sensitivity checks pass;
  - WebGL2 versus the CPU reference renderer on the same order: **PSNR 90.1 dB**, 0.00% of pixels > 2/255.
- CPU self-test 6/6 pass.
- Full protocol E1–E4 + T on the procedural scene: 4 poses at 256², **4,355 conditions in 53.5 s**. The summary is in `results/gpu_procedural_e1-e2-e3-e4-timing_summary.md`.
- **The procedural scene is a test fixture, not a trained 3DGS model.** Its numbers validate the instrument; they are **not** findings about real scenes.
- **Real scenes** (Tanks & Temples, 512², 10 views each):
  - *train* (1,026,508 splats, training-camera views): self-test 7/7, GPU vs CPU 78.0 dB, full protocol in 614 s;
  - *truck* (2,541,226 splats, derived 5 m orbit views): self-test 7/7, GPU vs CPU 75.5 dB, full protocol in 1,291 s.
  - Findings, hypothesis verdicts and caveats: [results/FINDINGS.md](results/FINDINGS.md). Side-by-side table: `node tools/compare_scenes.mjs results/gpu_*.json` → [results/compare_scenes.md](results/compare_scenes.md).

## Paper

The draft IEEE conference paper is [paper/paper.tex](paper/paper.tex), compiled to [paper/paper.pdf](paper/paper.pdf) (6 pages).

- **Data:** every plotted and tabulated number is generated from `results/*.json` by `node tools/paper_data.mjs` into `paper/data/`.
- **Rebuild:** `cd paper && tectonic paper.tex`. Tectonic 0.17.0 is installed in `~/.local/bin`. The same source also compiles on Overleaf: upload `paper/` including `data/` and `figures/`, and choose XeLaTeX or pdfLaTeX.

## Layout

```
app/
  index.html  style.css
  src/   math.js scene.js pose.js sort.js        shared core (browser + Node)
         cpurender.js metrics.js aggregate.js protocol.js
         renderer.js chart.js main.js            WebGL2 renderer + dashboard
  config/poses/<scene>.json                      saved experiment poses
tools/   serve.mjs (static server + /api/save)   headless.mjs (DevTools driver)
         cpu_eval.mjs   summarize.mjs   export_splat.mjs   download_scenes.sh   png.mjs
results/ experiment JSON, summaries, snapshot PNGs
scenes/  .splat files (not to be redistributed)
pilot/   the original single-file pilot study
```

## Implementation notes and limitations

- **Renderer.** It is an original implementation of the 3DGS image formation model:
  - EWA projection with the 3DGS 1.3×FOV Jacobian clamp and a +0.3 px low-pass;
  - a 3σ quad;
  - α = min(0.99, o·e^power), discarded below 1/255;
  - front-to-back "under" blending into an RGBA32F target.

  The CPU renderer in `cpurender.js` uses identical maths. Neither does early ray termination.
- **Colour.** `.splat` files store a single RGB per splat, with no spherical harmonics, so view-dependent colour is not modelled. Reference and approximate images share this, so every measured difference comes from ordering.
- **Reference bias.** The reference is the view-z order that 3DGS models are trained with. Radial and pivot keys therefore carry an "inherent" error at Δθ = 0 (see Section 12.1 of the proposal).
- **Stereo assumption.** Eye axes are parallel. Headsets with canted displays break P1.
- **Sorting cost.** Sorting is single-threaded JavaScript on the main thread (stable LSD radix sort). Timings describe this implementation, not GPU sorts.
- **Server scope.** `tools/serve.mjs` listens on 127.0.0.1 only. It writes only `.json`/`.png`/`.md` files, and only inside `results/` or `app/config/poses/`.
