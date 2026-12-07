# Stale, Shared, Quantised: Measuring the Image Error of Approximate Depth Sorting in Real-Time Gaussian Splatting under VR Head Motion

*Experiential Learning research proposal — CS373IA Computer Graphics and Virtual Reality, RV College of Engineering, Semester VII*
*Prepared 6 December 2026. Literature searched on 6 December 2026. Pilot data in `pilot/` was produced on this laptop on the same day.*

---

## 0. Summary

**Selected project.** Real-time Gaussian-splat renderers (in browsers, on phones and in VR) draw millions of semi-transparent splats with the painter's algorithm. That needs a depth sort every frame, and sorting is the bottleneck. So deployed renderers cut corners:

- they **sort asynchronously and keep drawing with an old order**;
- they **share one sort between both eyes**;
- they **quantise the sort key** to 16 bits or fewer;
- they **pick a key metric**: view-space depth *z* (what models are trained with) or radial distance (more stable when rotating).

Papers and engineering docs describe the effect of these shortcuts only qualitatively ("momentary artifacts", "minor visual compromises", "more stable under rotation"), or test them at a single typical camera speed. This project models all four shortcuts as one thing: a **mismatch between the pose the order was computed for and the pose the image is drawn from**. It then measures how image error grows with that mismatch under realistic VR head motion, and turns the measurements into practical budgets ("at 100°/s head speed, a *z*-sorted viewer may use a sort at most *L* ms old").

**What the faculty sees.** A browser app with three panels side by side: the correct render, the render with the approximate sort, and a heat-map of the error. Sliders control how stale the sort is, the key type, the head model, stereo sharing and the key bit depth. Errors appear and vanish live, with numbers and charts from real measurements.

**Why it is research, not an assignment.** The question is open. The two closest papers (Lumina, ISCA 2025; Neo, ASPLOS 2026) test sort reuse only along dataset camera paths, report one aggregate PSNR, and Lumina explicitly calls fast head rotation a "pathological case" it does not handle. The answer is measurable in a day. The one-day pilot already shows a non-trivial result. And the work extends a syllabus topic (depth sorting and visible-surface detection, Unit IV) onto a 2023–2026 rendering technique.

---

## 1. Assumptions (conservative, stated rather than asked)

| # | Assumption | Consequence |
|---|---|---|
| A1 | One student, 8 focused hours, this laptop: Intel UHD (Alder Lake-UP3 GT1) iGPU, 12 threads, 7 GB RAM, Node 24, Python 3.14 (no NumPy yet), ffmpeg 7. | No CUDA, no training. The stack is a WebGL2 page plus a dependency-free Node.js evaluator. |
| A2 | No VR headset is guaranteed. | VR conditions are **simulated**: head kinematics, stereo eye offsets, head-velocity ranges taken from published measurements. WebXR viewing is optional. |
| A3 | No human-subject study. | Visibility is judged with an image-difference metric (FLIP) plus pixel-threshold statistics. Perceptual claims stay modest. |
| A4 | Public pretrained 3DGS scenes may be used for non-commercial academic evaluation. | Check each scene's licence before use. Ship a download script with checksums, not the files. Procedural scenes are the fallback. |
| A5 | "Reference" means the standard 3DGS renderer's order: a fresh, per-eye, full-precision view-space-*z* global sort. | This is the order 3DGS models are optimised with (Kerbl et al. 2023; the Spark docs say the same). Section 12.1 covers the bias this introduces. |
| A6 | The `CLAUDE.md` in the parent `Downloads` folder belongs to a different project (an IKS documentary video). | It was not applied here. |

---

## 2. How the literature investigation was done

The search did not start from a project idea. It started from the syllabus areas and looked for evaluation holes in work from 2022–2026, checking each candidate against its closest papers.

**Areas scanned:**

- visible-surface determination and sorting for transparent primitives (Gaussian splatting, order-independent transparency);
- depth-buffer precision;
- VR latency compensation (timewarp/reprojection);
- VR hand interaction (tracking filters and collision);
- haptic force rendering (god-object/proxy, force smoothing);
- clipping-algorithm robustness.

**Sources:**

- arXiv (HTML full texts);
- ACM TOG / PACMCGIT / ASPLOS / ICLR proceedings pages;
- author project pages;
- open-source renderer code and docs (antimatter15/splat `main.js` and README; Spark docs and `SparkRenderer.d.ts` v2.1.0).

For each closest paper, the full text was read (via HTML) to establish what it does **and does not** measure. Section 18 lists every source with its type and quality.

**What the landscape scan showed, by area:**

- **Gaussian splatting sorting (most active, most open).** The global per-splat depth sort of 3DGS (Kerbl et al., TOG 2023) causes popping under rotation. StopThePop (Radl et al., TOG 2024) and VRSplat (Tu et al., PACMCGIT 2025) fix this with per-ray sorting in CUDA. Sort-free approaches (Hou et al., ICLR 2025) need retraining. Hardware papers reuse sorts across frames (Lumina 2025; Neo 2026) and report PSNR only along dataset trajectories. Web and VR viewers use stale, shared and quantised sorts with no published error characterisation. **This is the gap that was selected.**
- **Depth-buffer precision.** Thoroughly characterised analytically: Lapidous & Jiao 1999; Upchurch & Desbrun 2012; Reed's NVIDIA "Depth Precision Visualized". Little room for new findings.
- **Timewarp/reprojection.** Well studied in industry and academia (e.g., Meta's ATW write-up; perceptual rasterization). Disocclusion is a known limit. No small, clean hole was found that fits one day without a headset.
- **Hand-tracking filters and collision.** The jitter/lag trade-off of the One Euro filter (Casiez et al., CHI 2012) and the effect of jitter on selection (Batmaz & Stuerzlinger, SFU) are studied. No study was found that measures the filter's effect on collision-event correctness (missed or false contacts, penetration). The gap is plausible, but the result would hinge on a synthetic noise model. Weaker.
- **Haptic force smoothing.** Foundational work (Zilles & Salisbury 1995; Ruspini et al. 1997) already documents edge discontinuities. Without a haptic device, a one-day evaluation would measure only a proxy signal. Weak.
- **Clipping robustness.** Direction-dependent intersection rounding in Sutherland–Hodgman / Liang–Barsky can crack shared edges. This is a known practical pitfall with known fixes. Novelty is weak, though course alignment is high.

---

## 3. Candidate shortlist and selection

### 3.1 The five candidates

**C1. Sort-pose/render-pose mismatch in globally sorted Gaussian splatting (selected)**

1. **Area:** real-time rendering, visible-surface determination for transparent primitives, VR viewing.
2. **Problem:** renderers approximate the per-frame, per-eye depth sort (stale, shared or quantised order; z versus radial key). The visual cost of each approximation, as a function of head motion, is unknown.
3. **Established:** global z-sorting pops under rotation (StopThePop); radial sorting pops under translation (VRSplat); reusing a sort for ~6 frames at a "typical VR" trajectory costs ≤ 0.1 dB PSNR (Lumina); one-frame-stale, partially updated sorting costs < 0.1 dB at dataset trajectories (Neo).
4. **Under-investigated:**
   - error as a function of angular offset / head velocity / sort age;
   - which key minimises error under realistic head kinematics;
   - the cost of centre-eye sort sharing;
   - measured (not merely bounded) error of key quantisation, and linear versus perspective-matched encodings.
5. **Research question:** see Section 8.
6. **Why the gap is defensible:** four independent sources describe these approximations without measuring them (Lumina §8; Kleinbeck et al. 2024 §3.4.1; antimatter15 README; RoofGS §IV-A2). Lumina states rapid rotation is unhandled; Neo reports no quality numbers for its 2×–16× motion test.
7. **One-day approach:** fork the MIT-licensed antimatter15 WebGL viewer and make the sort synchronous and parameterised. Add a pose model, metrics and an experiment runner. Use the already-working CPU evaluator from the pilot as a cross-check.
8. **Visual:** reference / approximate / error-heat-map triptych with live sliders and a head-turn playback.
9. **Measurement:** FLIP, PSNR, % of pixels over a threshold, pair-inversion rate, sort time.
10. **Closest work:** Lumina and Neo, which are hardware papers measuring aggregate quality at fixed trajectories. This project is a controlled characterisation along the motion axis, plus key, stereo and quantisation factors.

**C2. Tracking-filter lag versus collision-event correctness for virtual hands**

- **Problem:** the One Euro / Kalman smoothing applied to tracked hands trades jitter for lag. How that changes contact events (missed or false touches, penetration depth, tunnelling through thin objects) is unmeasured.
- **Established:** jitter/lag thresholds for pointing (Casiez et al. 2012). Jitter degrades selection (Batmaz & Stuerzlinger). Engines struggle with hand–physics clipping (a UW course report).
- **Gap:** collision-event error versus filter parameters, hand speed and object thickness.
- **One-day approach:** a 2D/3D simulation with synthetic trajectories plus a noise model, discrete versus swept collision, and a parameter sweep.
- **Visual:** a hand passing through or bouncing off panels.
- **Measurement:** false/missed contact rate, penetration depth.
- **Weakness:** validity depends on an assumed noise model; no real tracker data is guaranteed. The gap evidence is "not found in searches", which is weaker than "explicitly flagged as open".

**C3. Force continuity of god-object haptic rendering on simplified meshes**

- **Problem:** force discontinuities at mesh edges grow as meshes are decimated (LOD); force shading smooths them.
- **Established:** the god-object (Zilles & Salisbury 1995), the virtual proxy (Ruspini et al. 1997), and documented edge/corner discontinuities.
- **Gap:** a modern quantification of force-signal jerk versus LOD level and smoothing.
- **One-day approach:** a simulated stylus sweeping across meshes at several decimation levels.
- **Visual:** force-vector field.
- **Measurement:** force discontinuity and jerk energy.
- **Weakness:** an old, well-trodden area. Perceptual relevance cannot be shown without a device.

**C4. Floating-point cracks from polygon clipping of shared edges**

- **Problem:** Sutherland–Hodgman computes an edge's intersection with a clip boundary differently depending on edge direction. Adjacent polygons can therefore get non-identical vertices and leave cracks or T-junctions.
- **Established:** the algorithms themselves (Sutherland & Hodgman 1974; Liang & Barsky 1984); canonical-ordering fixes are standard practice.
- **Gap:** frequency of cracks versus coordinate magnitude and precision (float32/float16).
- **One-day approach:** random meshes, clip, rasterise, count crack pixels.
- **Visual:** crack pixels lit red.
- **Weakness:** mostly a re-measurement of a known pitfall, so novelty is low.

**C5. Depth-buffer precision for near-field VR interaction in WebGL/WebXR**

- **Problem:** z-fighting onset for hand-scale near planes without reversed-Z.
- **Established:** a thorough analysis exists (Lapidous & Jiao 1999; Upchurch & Desbrun 2012; Reed 2015).
- **Gap:** only the WebXR-specific defaults.
- **Weakness:** essentially re-confirms known analysis.

### 3.2 Weighted ranking (decision aid, not a measurement)

| Candidate | Gap & novelty (25) | 1-day feasibility (25) | Evaluation quality (20) | Visual (15) | Course fit (10) | Reproducibility (5) | **Total** |
|---|---:|---:|---:|---:|---:|---:|---:|
| **C1 Sort-pose mismatch in splatting** | 20 | 20 | 18 | 13 | 8 | 4 | **83** |
| C2 Filter lag vs collision events | 12 | 22 | 13 | 11 | 9 | 5 | 72 |
| C4 Clipping cracks | 7 | 24 | 15 | 10 | 10 | 5 | 71 |
| C5 WebXR depth precision | 6 | 23 | 15 | 11 | 9 | 5 | 69 |
| C3 Haptic force continuity | 8 | 18 | 11 | 8 | 10 | 4 | 59 |

C1 wins on gap strength: it is the only candidate where published work explicitly leaves the question open. It also wins on evaluation quality. It loses some feasibility points because of the real-scene pipeline and the integrated GPU, but the pilot reduces that risk (Section 9).

---

## 4. Project identity (Deliverable 1)

**Title:** *Stale, Shared, Quantised: Measuring the Image Error of Approximate Depth Sorting in Real-Time Gaussian Splatting under VR Head Motion.*

**Abstract (proposal; to be rewritten with observed results).** Real-time 3D Gaussian Splatting composites semi-transparent primitives in a globally sorted depth order. Because sorting dominates frame cost on web, mobile and standalone-VR hardware, practical renderers approximate it. They render with an order computed for an earlier pose, reuse one eye's order for the other, quantise sort keys, or switch from view-space depth to radial distance. These shortcuts are justified qualitatively, and their cost under head motion has not been characterised. We cast all of them as a single *sort-pose/render-pose mismatch*. We derive simple invariance properties and bounds:

- view-depth order is invariant to translation;
- radial order is invariant to rotation about the eye;
- order by distance from the neck pivot is invariant to head rotation.

We then measure image error (FLIP, PSNR, affected-pixel fraction, pair-inversion rate) on public pretrained scenes and controlled procedural scenes. Factors are the angular offset, head kinematic model, key metric, stereo sharing and key quantisation. From the measured curves we derive crossover angles between keys and maximum sort ages for given head velocities. This is a preliminary experimental study of one renderer family on one hardware platform.

**Research area:** real-time rendering; visible-surface determination; VR viewing pipelines; radiance-field rendering.

**Problem statement:** For a globally sorted splat renderer, *how large is the image error introduced by sorting from the wrong pose (stale or shared) or with a coarse key, as a function of head motion and key design, and which key and sort age keep it below a visibility threshold?*

**Motivation:**

- Sorting is the dominant cost: Neo identifies it as the major bottleneck on edge devices; Lumina reports 3DGS at only 5–21 FPS on a mobile GPU against a 90 FPS VR requirement.
- Browser viewers sort at a few Hz while drawing at 60 Hz (antimatter15 README: "roughly 4fps" sort versus 60 fps render).
- VR viewers share sorts across eyes and reduce sort frequency (Kleinbeck et al. 2024).
- Designers currently choose these parameters by eye.

**Course alignment (CS373IA):**

- **Unit IV** — visible-surface detection: depth sorting (painter's algorithm); depth-precision analysis (applied here to sort keys); viewing pipeline and perspective projection (the EWA Jacobian); 3-D rotations.
- **Unit V** — kinematic modelling with homogeneous transforms and object hierarchies (pivot → head → eyes); viewing the 3-D world.
- **Unit II** — trackers and head tracking.
- **Unit I** — the graphics pipeline and state machine (WebGL2 = OpenGL ES 3.0), primitives, attributes and blending.
- **Course outcomes:** CO1 (pipeline concepts), CO2 (*analyse and choose* representation and sorting methods — the core of this study), CO3/CO4 (design and implement a CG/VR application), CO5 (written research communication).

**Practical significance:** a small, evidence-based design table for web/VR splat viewers (key choice, maximum sort age, minimum key bits) where today there are only rules of thumb.

---

## 5. Literature review (Deliverable 2)

| # | Paper / source | Year · venue · status | Approach | Key findings (as stated by the source) | Limitation / open point | Relation to this project |
|---|---|---|---|---|---|---|
| L1 | Kerbl, Kopanas, Leimkühler, Drettakis — *3D Gaussian Splatting for Real-Time Radiance Field Rendering* | 2023 · ACM TOG 42(4) · peer-reviewed · DOI 10.1145/3592433 | Tile-based rasteriser; GPU radix sort on a 64-bit key (tile ID + 32-bit view-space depth); front-to-back alpha blending | Real-time novel-view synthesis | Global per-splat sort is an approximation; later shown to pop | Defines the reference renderer and the training-consistent key (view-space z) |
| L2 | Radl, Steiner, Parger, Weinrauch, Kerbl, Steinberger — *StopThePop* | 2024 · ACM TOG 43(4), SIGGRAPH 2024 · peer-reviewed · DOI 10.1145/3658187 | Hierarchical per-ray resorting in CUDA | Global z-sort "only maintains consistency under translation, not rotation"; per-ray sorting removes popping; full per-pixel sort ≈100× slower | Needs a modified CUDA rasteriser (+ fine-tuning); does not study staleness, stereo sharing or key quantisation in global-sort renderers | Supplies the rotation/translation asymmetry; this study measures its consequences for approximate global sorts |
| L3 | Tu, Radl, Steiner, Steinberger, Kerbl, de la Torre — *VRSplat* | 2025 · Proc. ACM CGIT 8(1) (I3D) · peer-reviewed · DOI 10.1145/3728311 | StopThePop-style sorting + Mini-Splatting + optimal projection + foveated rasteriser for VR | 72+ FPS in VR without popping; user study (n = 25); notes that sorting by distance to the camera "results in popping during translation" | Desktop CUDA; does not quantify stale, shared or quantised global sorts | VR motivation; the other half of the z/radial duality |
| L4 | Feng, Lin, Cheng, Liu, Leng, Guo, Chen, Sun, Zhu — *Lumina* | 2025 · arXiv 2506.05682 (cs.AR); the author-hosted PDF is named ISCA 2025 — the arXiv page states no venue | **Sorting Sharing**: one sort reused for a window of N = 6 frames, computed ahead at a predicted pose with an expanded viewport | "only 0.2% of these Gaussian orders are changed" between frames; S²-only matches the baseline on synthetic scenes and costs −0.1 dB on real scenes; tested on videos with "average head rotation of 25 degrees at 90 FPS" | Single motion profile; PSNR/SSIM/LPIPS only; rapid head rotation called a pathological case (mitigation suggested, not evaluated); key metric and precision not discussed | **Closest work.** This project measures exactly the open axis (error versus angular offset) plus key metric, stereo and quantisation |
| L5 | Oh, Oh, Hwang, Kim, Sharma, Park — *Neo* | 2026 · ASPLOS 2026 · peer-reviewed · arXiv 2511.12930 | Reuse-and-update sorting: chunked partial re-sort of the previous frame's per-tile table; depths one frame stale | < 0.1 dB PSNR on six Tanks & Temples scenes; "99% of the sorting order remains largely consistent across consecutive frames" | Quality evaluated only on dataset trajectories; 2×–16× motion test reports throughput only; no rotation-specific test; key type unstated | Same gap as L4 |
| L6 | Kleinbeck, Schieber, Engel, Gutjahr, Roth — *Multi-Layer Gaussian Splatting for Immersive Anatomy Visualization* | 2024 · arXiv 2410.16978 · preprint | Unity VR splat viewer; centre-eye sorting shared by both eyes; reduced sort frequency | "minor visual compromises" | No error metric for sharing or reduced frequency; key type unstated | This project quantifies precisely these two choices |
| L7 | Hou et al. — *Sort-free Gaussian Splatting via Weighted Sum Rendering* | 2025 · ICLR 2025 · peer-reviewed · arXiv 2410.18931 | Learned weighted-sum blending, no sort | Removes popping; 1.23× faster on a mobile GPU | Requires retraining; different image formation | Alternative design point, out of scope (no training in one day) |
| L8 | Luo, Gong, Gao, Zhao — *RoofGS* | 2026 · arXiv 2608.15785 · preprint | 32-bit key: tile ID + **linear** quantised depth (19 bits at 1080p) | Argues only same-bin pairs can be misordered; whole-system loss 0.028 dB | No measured misordering rate; no depth-only ablation; no nonlinear encodings | This project **measures** what RoofGS **bounds**, and tests log encoding |
| L9 | antimatter15/splat (open-source WebGL viewer, MIT) | 2023– · software | Async CPU worker; 16-bit single-pass counting sort of a view-z key (no translation term); re-sort skipped while the view-direction dot product stays within 0.01 of 1 (≈ 8.1°) | README: sort ≈ 4 fps versus render 60 fps; "momentary artifacts when jumping … between different camera orientations" | No error measurement | Its parameters become test conditions (16-bit linear key, 8.1° skip threshold, ~250 ms sort age) |
| L10 | Spark (World Labs) renderer docs + `SparkRenderer.d.ts` v2.1.0; Spark 2.0 blog (Apr 2026) | 2025–26 · software docs | GPU distance computation, readback, two-pass radix sort in a Web Worker; `sortRadial` defaults to true | "radial sorting is more stable under viewpoint rotations"; "Most scenes are trained with the Z-depth sort metric and will render more accurately at certain viewpoints" | Qualitative only; key precision undocumented | The z-versus-radial trade-off this project quantifies |
| L11 | Andersson, Nilsson, Akenine-Möller, Oskarsson, Åström, Fairchild — *FLIP: A Difference Evaluator for Alternating Images* | 2020 · Proc. ACM CGIT 3(2) · peer-reviewed · DOI 10.1145/3406183 | Perceptual difference metric for rendered versus reference images | Designed for flipping between images — the viewing condition of popping | Not a substitute for a user study | Primary image-error metric |
| L12 | Marinšek, De Kunst, Callebaut, De Strycker, Van der Perre — *MmWave for Extended Reality: Open User Mobility Dataset…* | 2024 · arXiv 2407.02636 (accepted to IEEE Communications Magazine per arXiv) · open dataset on Zenodo | 6-DoF headset tracking in VR games | Head angular velocity "for the majority of time … below 100°/s"; notes, citing prior work, that users can exceed 360°/s; log-normal fit | Small user sample and game-specific (check paper) | Sets the realistic head-velocity range and can drive playback (E4) |
| L13 | Dodgson — *Variation and extrema of human interpupillary distance* | 2004 · Proc. SPIE 5291 · peer-reviewed | Survey of IPD data | Adult mean ≈ 63 mm | — | Stereo eye offset (±31.5 mm) |
| L14 | Oculus SDK default neck model (`DEFAULT_NECK_TO_EYE_HORIZONTAL 0.0805`, `…VERTICAL 0.075`) as quoted on Meta developer forums | 2014–16 · forum (low-quality source) | Eye centre 8.05 cm in front of and 7.5 cm above the neck pivot | — | Not a primary source; one population default | Head kinematic model; run a sensitivity sweep over the offset |
| L15 | Reed — *Depth Precision Visualized* (NVIDIA blog), citing Lapidous & Jiao (SIGGRAPH 1999) and Upchurch & Desbrun (2012) | 2015 · industry article | Analysis of z-buffer precision distributions | Perspective-matched / floating encodings spread precision better | About depth buffers, not sort keys | Motivates the log-encoded sort key (H3); a direct link to Unit IV |

**Where this project differs (precisely):**

- L4 and L5 ask whether reuse is acceptable *on average along recorded trajectories*. This project asks *how error scales with the pose mismatch, under which key, for VR head kinematics*. It produces curves and crossover points, not a single PSNR delta.
- L2 and L3 remove the approximation with per-ray sorting on desktop GPUs. This project characterises the approximation that web/mobile renderers actually ship.
- L6, L9 and L10 make the design choices this project measures, but without numbers.
- L8 provides the bound this project tests empirically.

---

## 6. Research gap and novelty statement (Deliverable 3)

- **What is known.** Global depth sorting is an approximation that pops: view-z under rotation, radial under translation (L2, L3). Consecutive frames' orders are highly similar (L4: 0.2% change; L5: 99% consistent). Reusing a sort for ~6 frames at a typical VR trajectory costs ≲ 0.1 dB PSNR (L4, L5).
- **What is not adequately understood.**
  1. How image error grows as the sort becomes older relative to head motion. Only one motion profile has been evaluated, and fast rotation is explicitly unhandled (L4 §8; L5 tests 2×–16× speed for throughput only).
  2. Which key metric minimises error once realistic VR head kinematics are included: the eye rotates about a neck pivot, so it also *translates*. This has only been stated qualitatively (L10).
  3. The cost of centre-eye sort sharing (L6: "minor visual compromises").
  4. The measured, not bounded, error of sort-key quantisation, and whether nonlinear encodings help (L8 uses linear and does not measure; L9 uses 16-bit linear).
- **Why it matters.** These are the exact knobs that decide whether a browser or standalone headset can show a splat scene at VR frame rates. Picking them wrongly causes visible popping or smearing during head turns, which is the most common motion in VR.
- **What this project investigates.** The error surface *E*(Δθ, key, head model, stereo source, encoding, bits) on four or more scenes, with derived crossover angles and sort-age budgets.
- **Why the closest work does not already cover it.** L4 and L5 are hardware-architecture papers. Their quality evaluation is a guard-rail ("no loss") on fixed trajectories, not a characterisation. L2 and L3 solve popping by changing the renderer, so they have no reason to characterise approximate global sorts. L6, L9 and L10 are engineering artefacts.

**Novelty statement (conservative).** *We found no published study, as of December 2026, that reports the image error of approximate global depth sorting in Gaussian splatting as a function of sort-pose/render-pose angular offset, compares view-depth, radial and pivot-distance keys under VR head kinematics, quantifies centre-eye sort sharing, or measures linear versus logarithmic sort-key quantisation.* The contribution is a controlled empirical characterisation, plus the elementary invariance arguments that explain it. It is **not** a new rendering algorithm, and the search cannot prove that no unpublished or non-indexed work exists. The "pivot-distance key" is a simple variant evaluated here. No priority is claimed for it.

---

## 7. Theory: one formulation for all four shortcuts

A renderer composites splats front-to-back in order π. With colour *c_i* and per-pixel opacity *α_i*:

$$C=\sum_{n} c_{\pi(n)}\,\alpha_{\pi(n)}\prod_{m<n}\bigl(1-\alpha_{\pi(m)}\bigr),\qquad \alpha_i=o_i\exp\!\left(-\tfrac12\Delta\mathbf{x}^\top\Sigma_i'^{-1}\Delta\mathbf{x}\right),\quad \Sigma_i'=JW\Sigma_iW^\top J^\top .$$

The order is π = sort(κ(·; *P_s*), *Q*): key κ evaluated at a **sort pose** *P_s* = (eye centre **c**, view direction **d**, pivot **q**), with quantiser *Q*. The image is projected at the **render pose** *P_r*. Every shortcut is a special case:

- **stale (async) sort:** *P_s* = pose(*t* − *L*);
- **shared stereo sort:** *P_s* = centre eye, *P_r* = left/right eye;
- **quantised key:** *Q* ≠ identity.

**Keys:**

- κ_z = **d**·(**p** − **c**) (view depth, training default);
- κ_r = ‖**p** − **c**‖ (radial);
- κ_q = ‖**p** − **q**‖ (distance from the neck pivot).

**Invariances** (elementary; the student derives and *verifies them bit-exactly*):

- **P1:** κ_z,i − κ_z,j = **d**·(**p**_i − **p**_j) does not depend on **c**. So a z-order is unchanged by any translation with a fixed view direction. With parallel eye axes, one centre-eye z-sort is **exact** for both eyes, and staleness under pure translation costs nothing. (antimatter15 already drops the translation term from its key and only re-sorts when the view *direction* changes, which is consistent with P1.)
- **P2:** κ_r depends only on **c**, so any rotation about the eye centre leaves the radial order unchanged.
- **P3:** κ_q is invariant to any head rotation about **q**, and identical for both eyes.

**Bounds on which pairs can swap:**

- **B1 (radial, eye translation δ):** |Δ(κ_r,i − κ_r,j)| ≤ 2‖δ‖, so only pairs with |r_i − r_j| ≤ 2‖δ‖ can invert.
- **B2 (view-z, rotation Δθ):** |Δ(κ_z,i − κ_z,j)| ≤ 2 sin(Δθ/2)·‖**p**_i − **p**_j‖.
- **B3 (monotone quantiser with bin width Δ):** only same-bin pairs can misorder (as RoofGS argues). The encodings differ in where the precision goes:
  - linear: Δ = (k_max − k_min)/(2^b − 1), constant **absolute** precision;
  - log: Δ/k ≈ (k_max/k_min)^{1/(2^b−1)} − 1, constant **relative** precision.

  The depth-buffer analogy (Unit IV) suggests relative precision suits perspective views better. That is hypothesis H3.

**Head kinematics (Unit V object hierarchy):**

$$\mathbf{c}(\theta)=\mathbf{q}+R(\theta)\,\mathbf{o},\qquad \mathbf{o}=(0,\;0.075,\;-0.0805)\,\text{m (L14)},\qquad \text{eyes at } \mathbf{c}\pm\tfrac{\text{IPD}}{2}\mathbf{r},\ \text{IPD}=63\text{ mm (L13)}.$$

So a head turn of Δθ moves the eye by ‖δ‖ = 2‖**o**‖ sin(Δθ/2) ≈ 0.11 m × Δθ[rad]. Under real head motion, radial order is therefore *not* exactly invariant (B1 applies), while pivot order is (P3).

**From angle to time:** Δθ = ω·*L*. At ω = 100°/s (the upper end of typical VR head speed, L12):

| Sort age *L* | Angular offset Δθ |
|---|---:|
| 11 ms (1 frame at 90 Hz) | 1.1° |
| 100 ms | 10° |
| 250 ms (antimatter15's ~4 Hz sort) | 25° |

---

## 8. Research questions and hypotheses (Deliverable 4)

- **RQ1 (primary):** How does image error grow with the angular offset Δθ between sort pose and render pose for view-z, radial and pivot keys, under eye-centred and neck-pivot head rotation? Beyond what offset θ× does a *stale z-sort* become worse than a *fresh radial sort*?
- **RQ2:** What error does sharing one centre-eye sort between both eyes add, per key?
- **RQ3:** At a fixed key bit budget, does a logarithmic key encoding reduce ordering-induced error compared with linear encoding? How does that depend on the scene's depth range?

**Hypotheses (each testable with the implementation):**

| ID | Hypothesis | Test |
|---|---|---|
| H1a | View-z error increases monotonically with Δθ, and is (near-)identical under eye-centred and neck-pivot models (P1) | Spearman ρ > 0 per scene; paired difference between head models ≈ 0 |
| H1b | Radial error is *exactly* constant in Δθ under eye-centred rotation (P2) and grows only weakly under neck-pivot rotation; pivot-key error is exactly constant under both (P3) | Bit-identical images across Δθ (exact test); slope of radial error versus Δθ |
| H1c | A crossover θ× exists and lies below 25° (the offset produced by a 250 ms-old sort at 100°/s) on at least one real scene | Interpolated crossover per scene with a bootstrap CI over view poses |
| H2 | A centre-eye z-sort produces **zero** extra error with parallel eye axes (P1). Radial sharing adds non-zero error confined to near content (B1: pairs within 63 mm radial separation) | Bit-identity for z; error versus content distance for radial |
| H3 | At equal bits (8–16), log encoding gives lower error than linear when the key range spans ≥ 1 order of magnitude; the advantage shrinks for compact scenes | Paired Wilcoxon over poses × scenes, per bit level; interaction with the "far splats present" factor |

**Variables:**

- **Independent:**
  - key ∈ {z, radial, pivot};
  - Δθ ∈ {0, 0.25, 0.5, 1, 2, 4, 8, 16, 32}° yaw (pitch as a secondary sweep);
  - head model ∈ {eye-centred, neck-pivot};
  - stereo source ∈ {own eye, centre eye};
  - encoding ∈ {float32, linear-b, log-b} with b ∈ {8, 10, 12, 14, 16, 20};
  - scene ∈ {procedural ± far splats, 3 real};
  - (E4) sort age *L* and a head-velocity trace.
- **Dependent:** mean FLIP; PSNR; % pixels with max-channel error > 2/255 and > 0.05; normalised Kendall-τ inversion rate over visible splats; (E4) temporal flicker; sort time in ms.
- **Controlled:** resolution, field of view, splat count (top-K by importance, if subsampled), fixed list of render poses, background colour, renderer code path, tie-break order (file order), browser, GPU, machine.

---

## 9. Pilot evidence (already run on this laptop — synthetic only)

`pilot/splatsort_pilot.mjs` is a dependency-free Node.js CPU reference renderer: 3DGS-style EWA projection, 0.3 px low-pass, front-to-back compositing with early termination. The test scene is a procedural room: floor, walls, 8 overlapping semi-transparent blob clusters, 600 large low-opacity "floaters" and optional far "sky" splats. That is 31,000 splats at 256×256, with 4 view yaws. The run took **103.6 s for 264 renders**. Full table: `pilot/out/pilot_summary.md`; images: `pilot/out/*.png` (reference | approximate | error × 4).

> **These numbers come from a synthetic scene that was never trained, so the z-sorted "reference" is arbitrary here. They validate the pipeline and the *shape* of the effects only. They say nothing about real 3DGS scenes.**

| Condition (mean of 4 yaws) | PSNR vs ref | % px err > 2/255 | % px err > 0.05 | % pairs inverted |
|---|---:|---:|---:|---:|
| z-key, stale by 1° | 58.4 dB | 1.0 | 0.00 | 0.45 |
| z-key, stale by 4° | 49.2 dB | 10.4 | 0.00 | 1.78 |
| z-key, stale by 8° (≈ antimatter15 skip threshold) | 44.8 dB | 20.3 | 0.28 | 3.67 |
| z-key, stale by 16° | 34.6 dB | 55.5 | 13.9 | 7.82 |
| z-key, stale by 32° | 27.1 dB | 78.4 | 26.0 | 16.7 |
| radial key, any Δθ, eye-centred rotation | 33.3 dB (constant) | 71.4 | 11.4 | 8.70 |
| pivot key, any Δθ, neck-pivot rotation | 33.5 dB (constant) | 69.0 | 11.0 | 8.60 |
| z-key, centre-eye sort used for left eye | **bit-identical** | 0 | 0 | 0 |
| radial key, centre-eye vs own-eye sort | 33.1 vs 33.1 dB | 71.1 vs 71.3 | 11.8 vs 11.7 | 8.74 vs 8.74 |
| linear 12-bit z vs log 12-bit z (far splats present) | 53.7 vs 62.8 dB | 2.74 vs 0.29 | 0.03 vs 0.00 | 0.21 vs 0.06 |
| linear 12-bit z vs log 12-bit z (no far splats) | 64.5 vs 66.0 dB | 0.23 vs 0.09 | 0 vs 0 | 0.03 vs 0.05 |

**What the pilot establishes:**

1. The measurement pipeline works, and effects span from invisible to obvious within the parameter range.
2. P1, P2 and P3 hold exactly: identical images or constant metrics.
3. A key crossover exists. On this scene, stale z overtakes fresh radial at ≈ 15–20° depending on the metric.
4. Log encoding gave ≈ 9 dB at equal bits when far splats were present, and only mixed small differences when they were absent. That is consistent with H3, which makes H3 worth testing on real scenes.

The 32° stale image visibly shows the classic artifact: an opaque blob turning translucent, and a seam where far splats are misordered.

---

## 10. Implementation blueprint (Deliverable 6)

> **Implementation status (6 Dec 2026):** built as **SplatSort Lab** — see [README.md](README.md). It differs from the plan below in three ways: the renderer is an original WebGL2 implementation rather than an antimatter15 fork (it uses the same `.splat` format, and its maths matches the CPU evaluator to 90 dB); it is served by `tools/serve.mjs`, which also saves results; and it adds a headless-Chrome runner. E1–E4 and T are implemented and verified on the procedural scene. Two real scenes (*train*, *truck*) have also been run. Preliminary findings and hypothesis verdicts, including a confound check that adds a visible-range linear encoding to E3, are in [results/FINDINGS.md](results/FINDINGS.md).

**Stack:** WebGL2 (= OpenGL ES 3.0 pipeline) + vanilla ES-module JavaScript, served statically (`python3 -m http.server`). The base is a fork of **antimatter15/splat** (MIT). It is chosen because it already loads `.splat` scenes and runs on integrated GPUs. Offline cross-checks use a **Node.js CPU evaluator** (extend `pilot/`). FLIP comes from **NVlabs/flip** (Python) in a venv; the fallback is PSNR plus threshold metrics in JS.

**Architecture:**

```
            ┌──────────── config.json (factor levels, pose list, seeds) ───────────┐
            ▼                                                                      ▼
 loader.js ──► scene (N splats: pos, cov, rgba)        pose.js: head model → P_s, P_r (eye/neck, ±IPD/2)
            │                                                   │
            ▼                                                   ▼
 sortkeys.js: κ_z | κ_r | κ_q  ──►  quantise (float | linear-b | log-b)  ──►  order π (stable tie-break)
            │                                                   │
            ▼                                                   ▼
 renderer.js (WebGL2): instanced quads, EWA in vertex shader, front-to-back blend, render-to-FBO @ P_r
            │
            ├──► readPixels ──► metrics.js: PSNR, %px>τ, Kendall-τ inversions (merge count), error heat-map
            │                          │
            ▼                          ▼
 ui.js: triptych + sliders + live chart     experiment.js: grid runner → results.json + PNG triptychs
                                                     │
                                                     ▼
                         analysis/ (FLIP, stats, figures)   ◄── cpu_eval.mjs (pilot renderer + .splat loader)
```

**Modules:**

| File | Responsibility | Notes |
|---|---|---|
| `loader.js` | Parse `.splat`: 32 B per splat = 3×f32 position, 3×f32 scale, 4×u8 RGBA, 4×u8 quaternion (antimatter15 format) | Optional `K` = load only the first K splats (antimatter15's converter orders splats by size × opacity; verify for your files) |
| `pose.js` | `pose(model, yaw, pitch, eyeSide)` → **c**, **r**, **u**, **d**, **q** | Port directly from `pilot/splatsort_pilot.mjs` |
| `sortkeys.js` | Keys, quantisers, sorting | Float: `Float32Array` keys + index argsort. ≤16 bits: counting sort. 20 bits: 2-pass radix. **Synchronous** in experiment mode |
| `renderer.js` | antimatter15 shader path, with `order` passed in instead of a worker; render to framebuffer at fixed resolution (e.g. 960×540) | Remove the worker's 0.01 skip threshold in experiment mode |
| `metrics.js` | PSNR, threshold %, inversion rate, heat-map texture | Port from the pilot |
| `experiment.js` | Loops over config → JSON rows + PNGs; records sort time (20 reps, median) | Download a JSON blob at the end |
| `ui.js` | Demo dashboard | See Section 11 |
| `cpu_eval.mjs` | Pilot renderer + `.splat` loader for cross-checks and invariance tests at 256–384 px | Already 90% written |
| `analysis/` | FLIP on saved PNG pairs; bootstrap CIs; Wilcoxon; plots | Python venv (`numpy`, `matplotlib`, `flip`) or JS fallback |

**Data:**

- Real scenes: antimatter15's `.splat` conversions hosted on Hugging Face (`cakewalk/splat-data`: e.g. `train.splat` 32.8 MB, `truck.splat` 81.3 MB, plus bicycle/garden/stump/treehill). These derive from the public 3DGS pretrained Mip-NeRF 360 and Tanks & Temples models. **Check the licence terms of the original pretrained models before use; do not redistribute.** Choose 3: train (compact), truck (outdoor), garden (large depth range).
- Procedural: the pilot room, with and without far splats.

---

## 11. Visual demonstration concept (Deliverable 5)

What a faculty member sees in the browser:

1. **Triptych view:** *Reference* (fresh per-eye float z-sort) | *Approximate* (current settings) | *Error heat-map* (×4 gain), with live PSNR, % affected pixels, inversion rate and sort ms.
2. **Controls:**
   - Δθ slider (0–45°), or a *sort-age* slider (ms) with a head-speed slider (°/s) that computes Δθ = ωL;
   - key selector: z / radial / pivot;
   - head model: eye / neck;
   - stereo toggle: own-eye or centre-eye sort, shown as left/right panes;
   - encoding: float / linear / log, with a bits slider.
3. **"Head-turn playback":** a recorded or synthetic head yaw trace plays. A gauge shows the sort's age and offset, and the approximate view smears or pops exactly when the gauge crosses the measured budget.
4. **Invariance demo:**
   - flip the key to *radial* and turn the head about the eye: the error panel stays constant;
   - switch to the neck model: small errors appear near close objects;
   - flip to *z* with stereo sharing: the error panel goes black (exact).
5. **Live chart** of the measured error-versus-Δθ curves with the current setting marked, plus the crossover point.

Each element shows the phenomenon being measured; none of it is decoration.

---

## 12. Experimental protocol (Deliverable 7)

**12.1 Baselines and references**

- **Primary reference R:** fresh, per-eye, float32 view-z global sort at the render pose. This is the order the models were optimised with.
- **Deployed-practice conditions:**
  - antimatter15-like: 16-bit linear z, stale up to the 8.1° skip threshold or a ~250 ms async age;
  - Spark-like: radial key;
  - Lumina-like: shared 6-frame window = 6 × 11 ms ≈ 67 ms age;
  - Kleinbeck-like: centre-eye sharing.
- **Bias note:** R favours the z-key at Δθ = 0 by construction. *Optional secondary reference (stretch goal):* per-pixel ray-ordered compositing on the CPU at 256². Each pixel sorts its contributors by *t*\* = **d**ᵀΣ⁻¹(μ − **o**)/(**d**ᵀΣ⁻¹**d**), as in StopThePop's per-ray depth. Run it on procedural scenes to see which global key is "physically" closer when there is no training bias.

**12.2 Test cases**

- **Scenes:** P1 procedural room with far splats; P2 the same without; R1 train; R2 truck; R3 garden.
- **Views:** 12 render poses per scene near the training cameras (antimatter15's preset camera list for train, plus yaw offsets), pitch −10°.

| Exp. | Factors | Renders (approx.) |
|---|---|---:|
| E1 stale | 9 Δθ × 3 keys × 2 head models × 12 poses × 4 scenes | ~2,600 |
| E2 stereo | 3 keys × 2 sources × 2 eyes × 12 poses × 4 scenes | ~580 |
| E3 quantisation | 2 encodings × 6 bit levels × 12 poses × 5 scenes | ~720 |
| E4 playback (optional) | 5 sort ages {0, 11, 33, 100, 250 ms} × 3 keys × 1 head trace (synthetic log-normal speed profile, or the L12 dataset if its licence permits) × 2 scenes, 300 frames each | ~9,000 frames (lower resolution) |
| T timing | sort ms per encoding/bits/N, 20 repetitions | — |

Rendering is deterministic, so there are no repeated trials for image metrics. Variability comes from poses and scenes. Timing uses 20 repetitions, with median and IQR reported.

**12.3 Metrics and why**

| Metric | Why it is relevant |
|---|---|
| Mean FLIP + 95th-percentile FLIP | Designed for the alternating rendered-versus-reference comparison that popping produces; closest available proxy for visibility without a user study |
| PSNR | Comparability with Lumina and Neo, which report PSNR deltas |
| % pixels with error > 2/255 and > 0.05 | Interpretable "area affected" at a just-noticeable and an obvious level |
| Kendall-τ inversion rate (visible splats) | Measures the *cause* (ordering error) independent of shading; directly tests P1–P3 and B1–B3 |
| Temporal flicker, E4: F_t = mean ‖(I_t − I_{t−1}) − (R_t − R_{t−1})‖ | Popping is temporal; counts frame-to-frame change not explained by the reference |
| Sort time (ms) | The cost side of every trade-off |

**12.4 Analysis**

- **H1a:** Spearman ρ per scene; paired difference between head models.
- **H1b and H2:** exact bit-identity checks (deterministic tests, not statistics).
- **H1c:** per-scene crossover θ× by linear interpolation on a log-Δθ axis, with a bootstrap 95% CI over the 12 poses.
- **H3:** paired Wilcoxon signed-rank per bit level (poses × scenes), plus the far-splat × encoding interaction.
- **Budget table:** for a threshold τ (e.g. mean FLIP equal to its value at Δθ = 1°, or ≤ 0.5% pixels > 0.05), the maximum sort age *L*_max = θ_τ/ω for ω ∈ {30, 100, 200, 360}°/s.

**12.5 Environment and logging**

- Record CPU, GPU, driver, OS, browser version, Node version, resolution and commit hash in `results/env.json`.
- Each result row: `{scene, pose_id, exp, key, model, dth, eye, src, enc, bits, flip_mean, flip_p95, psnr, px2, px5, inv, sort_ms}`.

**12.6 Figures for the paper**

1. System diagram.
2. Triptych examples.
3. Error vs Δθ, per key, per scene (log-x), with crossover markers.
4. Latency-budget heat-map (ω × L).
5. Stereo-sharing bars.
6. Bits vs error (linear vs log, ± far splats).
7. Sort-time vs error Pareto.

---

## 13. Expected contribution (separated)

1. **Technical implementation:** an instrumented WebGL2 splat renderer that decouples sort pose, key and quantiser from render pose, plus a CPU reference evaluator.
2. **Experimental:** a controlled measurement of approximate-sort error along the motion axis (Δθ, head model), key axis, stereo axis and precision axis, on public scenes.
3. **Research observation:**
   - the z/radial translation–rotation duality explains *when* each approximation is free (P1–P3);
   - the measured crossover angles and the quantisation results show how large the non-free cases are.
   These are expected observations, to be confirmed or refuted on real scenes.
4. **Practical:** a design table for web/VR splat viewers: which key, maximum sort age per head speed, minimum key bits and encoding. It is valid for the tested scenes and renderer family only.

A working app is **not** the contribution. The measured curves and their explanation are.

---

## 14. Eight-hour execution roadmap (Deliverable 8)

| Time | Phase | Must exist at the end | Checkpoint |
|---|---|---|---|
| 0:00–0:45 | Literature validation and setup | Read L2 §3, L4 §3.1/§8, L6 §2.3/§3.4.1 and the L9 README; clone antimatter15/splat; download 3 scenes (record checksums); open them in the browser | Train scene renders in the stock viewer |
| 0:45–1:30 | Architecture and experiment design | `config.json` (all factor levels, 12 poses per scene), file skeletons, metric definitions frozen | Design reviewed against Section 12; no open choices left |
| 1:30–2:15 | Core 1: sort module | `sortkeys.js`; renderer accepts an external order; render-to-FBO + `readPixels` | **A:** Δθ = 0, z-key image is bit-identical to the stock render |
| 2:15–3:00 | Core 2: poses + metrics | `pose.js`, `metrics.js` | **B:** invariance tests pass (z centre-eye = identical; radial, eye-centred, any Δθ = identical) |
| 3:00–3:45 | Core 3: runner | `experiment.js` with JSON/PNG export | **C:** E1 completes on one scene |
| 3:45–4:30 | Core 4: demo UI | `ui.js` triptych, sliders, live numbers | **D: working demo** (required before going further) |
| 4:30–5:30 | Experiments | E1–E3 on all scenes (runs unattended), timing T; E4 if ahead | `results/*.json` complete; spot-check images |
| 5:30–6:30 | Analysis and figures | FLIP on saved pairs, statistics, Figures 3–7, tables | Every hypothesis has a supported / refuted / inconclusive verdict with numbers |
| 6:30–8:00 | Paper and verification | 4–6 page IEEE paper; reproduce one figure from scratch with the README commands | Every number in the paper traces to `results/` |

**Cut order if behind schedule:**

1. drop E4;
2. drop the pitch sweep;
3. drop the pivot key;
4. use 2 real scenes plus procedural;
5. use 6 poses per scene;
6. skip FLIP (PSNR + threshold % only);
7. reduce the UI to sliders and numbers.

Never cut: E1 with z and radial on at least one real scene, and the invariance checks.

**Fallbacks:**

- **WebGL readback too slow or unreliable on the integrated GPU:** run all experiments in `cpu_eval.mjs` at 320–384 px with the top-K = 300k splats, and keep WebGL for the demo only.
- **Scene download or licence issue:** procedural scenes only, with conclusions explicitly limited.
- **FLIP install fails:** JS metrics only.
- **antimatter15 fork resists modification:** render with the CPU evaluator and build the demo as a canvas display of precomputed images per slider stop.

`pilot/` already covers the pose model, keys, quantisers, metrics and the inversion counter, which saves about an hour of the core phase.

---

## 15. Research-paper blueprint (Deliverable 9) — IEEE conference format, 4–6 pages

| Section | Content | Evidence required |
|---|---|---|
| Title, Abstract (≤ 200 words), Keywords | Gaussian splatting; depth sorting; visible-surface determination; virtual reality; latency; quantisation | Abstract states observed numbers only after experiments |
| I. Introduction | Sorting bottleneck → shortcuts in deployed renderers → no characterisation → RQs → contributions (4 bullets, Section 13 wording) | Citations L1, L4, L5, L9, L10 |
| II. Related Work | (a) Splat rendering and popping (L1–L3, L7); (b) sort reuse in accelerators (L4, L5); (c) VR splat viewers (L3, L6); (d) key precision (L8, L15) | Table condensed from Section 5 |
| III. Problem Statement and Gap | Unified mismatch formulation; explicit gap paragraph (Section 6) | — |
| IV. Methodology | Keys, P1–P3, B1–B3, head kinematics, latency mapping (Section 7) | Short derivations; Fig. 1 geometry sketch |
| V. System Design and Implementation | Architecture (Fig. 2), modules, data, resolution, hardware | Commit hash; scene list with sizes |
| VI. Experimental Setup | Factors, references, metrics with justification, poses, statistics | Section 12 tables |
| VII. Results and Discussion | E1 curves and crossovers; E2; E3; budget table; timing; qualitative triptychs | Figs. 3–7; every number from `results/`; CIs; refuted hypotheses reported as such |
| VIII. Limitations | One renderer family, one GPU, z-trained reference bias, FLIP ≠ user study, simulated head motion, neck constants from an SDK default, parallel-axis stereo assumption (canted displays break P1), few scenes | — |
| IX. Conclusion and Future Work | Design guidance; future work: adaptive re-sort trigger using B1/B2, per-pixel reference, headset user study, LoD interaction | — |
| References | 12–18 entries from Section 18, verified | DOI/URL for each |

**Wording rules:**

- say "on the tested scenes" and "preliminary";
- never "first" — use "we found no prior measurement";
- never present an expected result as observed;
- report the pilot only as a methods sanity check, never as a result about 3DGS.

---

## 16. Risk assessment (Deliverable 10)

| Risk | Likelihood | Impact | Mitigation / scope reduction |
|---|---|---|---|
| Effects on real scenes are tiny (all approximations "safe") | Medium | Medium | Still a valid finding that answers the RQ; the inversion rate and budget table remain informative; report it honestly |
| Integrated GPU too slow for 1–2.5 M splats | Medium | Medium | Lower resolution (960×540), top-K subsampling as a controlled variable, CPU evaluator fallback |
| GPU blending not bit-deterministic, breaking exact invariance tests | Low | Low | Use a tolerance for GPU; do the exact tests in the CPU evaluator |
| Reference bias (z-trained) unfairly penalises radial/pivot keys | Certain (by design) | Medium | State it; separate "inherent key error" (Δθ = 0) from "staleness error"; optional per-ray reference on procedural scenes |
| Loader / format mistakes on `.splat` | Medium | High | Checkpoint A (bit-identity with the stock viewer) catches them |
| Neck offset from a low-quality source | — | Low | Sensitivity sweep ‖**o**‖ ∈ {0, 5, 10, 15} cm |
| Head-motion data licence unclear | Medium | Low | Synthetic log-normal speed profile parameterised from L12's published description |
| Over-running the 8 hours | Medium | High | Cut list in Section 14; demo checkpoint at 4:30 is mandatory |
| Over-claiming | — | High | Wording rules in Section 15; pilot clearly labelled synthetic |

---

## 17. Reproducibility plan (Deliverable 11)

```
CGVR EL/
  RESEARCH_PROPOSAL.md         this document
  pilot/                       verified CPU pilot (node pilot/splatsort_pilot.mjs; node pilot/summarize.mjs)
  app/                         WebGL2 demo + experiment runner (static files, no build step)
    index.html  loader.js  pose.js  sortkeys.js  renderer.js  metrics.js  experiment.js  ui.js
    config.json                all factor levels, pose lists, seeds
  tools/
    cpu_eval.mjs               offline evaluator (pilot renderer + .splat loader)
    download_scenes.sh         URLs + SHA-256 written at first download (scenes are NOT committed)
  analysis/
    requirements.txt           numpy, matplotlib, flip (pinned versions)
    run_flip.py  stats.py  plots.py
  results/
    env.json  e1.json  e2.json  e3.json  e4.json  timing.json  figures/*.png
  paper/
    paper.tex (IEEEtran)  figures/
  README.md                    exact commands, expected runtimes, hardware used
```

- **Determinism:** fixed pose lists, fixed tie-break (file order), fixed seeds for procedural scenes, single machine, recorded browser and driver versions.
- **One-command reruns:**
  - `node tools/cpu_eval.mjs --exp e1 --scene train` (CPU);
  - open `app/index.html?run=e1` (GPU), which downloads `e1.json`;
  - `python analysis/plots.py results/` regenerates every figure.
- **Another student** needs only Node ≥ 18, a WebGL2 browser and Python 3 (for FLIP and plots). There is no GPU vendor dependency, no training and no paid service.

---

## 18. Evidence repository (Deliverable 12)

**Peer-reviewed papers**

- Kerbl et al., *3D Gaussian Splatting for Real-Time Radiance Field Rendering*, ACM TOG 42(4), 2023 — <https://doi.org/10.1145/3592433> · arXiv <https://arxiv.org/abs/2308.04079> · code <https://github.com/graphdeco-inria/gaussian-splatting>
- Radl et al., *StopThePop: Sorted Gaussian Splatting for View-Consistent Real-time Rendering*, ACM TOG 43(4), 2024 — <https://doi.org/10.1145/3658187> · <https://arxiv.org/abs/2402.00525> · <https://r4dl.github.io/StopThePop> · code <https://github.com/r4dl/StopThePop>
- Tu et al., *VRSplat: Fast and Robust Gaussian Splatting for Virtual Reality*, Proc. ACM CGIT 8(1), 2025 — <https://dl.acm.org/doi/full/10.1145/3728311> · <https://arxiv.org/abs/2505.10144>
- Oh et al., *Neo: Real-Time On-Device 3D Gaussian Splatting with Reuse-and-Update Sorting Acceleration*, ASPLOS 2026 — <https://arxiv.org/abs/2511.12930> · artefact <https://zenodo.org/records/17926773>
- Hou et al., *Sort-free Gaussian Splatting via Weighted Sum Rendering*, ICLR 2025 — <https://arxiv.org/abs/2410.18931> · <https://iclr.cc/virtual/2025/poster/27749>
- Andersson et al., *FLIP: A Difference Evaluator for Alternating Images*, Proc. ACM CGIT 3(2), 2020 — <https://doi.org/10.1145/3406183> · code <https://github.com/NVlabs/flip>
- Dodgson, *Variation and extrema of human interpupillary distance*, Proc. SPIE 5291, 2004, pp. 36–46.

**Preprints (state as such in the paper)**

- Feng et al., *Lumina: Real-Time Mobile Neural Rendering by Exploiting Computational Redundancy*, arXiv 2506.05682, 2025 (ISCA 2025 per the author-hosted PDF <https://chenc10.github.io/assets/pdf/2025_isca_lumina.pdf>; confirm before citing the venue) — <https://arxiv.org/abs/2506.05682>
- Kleinbeck et al., *Multi-Layer Gaussian Splatting for Immersive Anatomy Visualization*, arXiv 2410.16978, 2024 — <https://arxiv.org/abs/2410.16978> · code <https://github.com/roth-hex-lab/Multi-Layer-Anatomy-GS-Unity-Rendering>
- Luo et al., *RoofGS: Roofline-Guided End-to-End Acceleration of 3D Gaussian Splatting*, arXiv 2608.15785, 2026 — <https://arxiv.org/abs/2608.15785>
- Marinšek et al., *MmWave for Extended Reality: Open User Mobility Dataset, Characterisation, and Impact on Link Quality*, arXiv 2407.02636, 2024 — <https://arxiv.org/abs/2407.02636> · dataset <https://zenodo.org/records/10210058> (check licence)

**Software, documentation and data**

- antimatter15/splat (MIT) — <https://github.com/antimatter15/splat> · `main.js` <https://raw.githubusercontent.com/antimatter15/splat/main/main.js>
- Spark renderer docs — <https://sparkjs.dev/docs/spark-renderer/> · types v2.1.0 <https://cdn.jsdelivr.net/npm/@sparkjsdev/spark@2.1.0/dist/types/SparkRenderer.d.ts> · Spark 2.0 blog <https://www.worldlabs.ai/blog/spark-2.0>
- Scene files — <https://huggingface.co/cakewalk/splat-data/tree/main> (derived from the public 3DGS pretrained models; check terms)
- Reed, *Depth Precision Visualized* (NVIDIA) — <https://developer.nvidia.com/content/depth-precision-visualized>
- Oculus neck-model defaults (forum, low quality) — <https://communityforums.atmeta.com/discussions/dev-unity/0-4-3-head-rotation-pivot/321248>

**Background for the non-selected candidates** (not needed for the paper):

- Casiez, Roussel, Vogel, *1€ Filter* (CHI 2012) — <https://cristal.univ-lille.fr/~casiez/1euro>
- Batmaz & Stuerzlinger, jitter studies (SFU) — <https://vvise.iat.sfu.ca/user/data/papers/nojitter.pdf>
- Zilles & Salisbury, god-object (1995) — <https://cs277.stanford.edu/resources/papers/Zilles1995.pdf>
- Meta, *Asynchronous Timewarp Examined* — <https://developers.meta.com/horizon/blog/asynchronous-timewarp-examined/>

**Before submission:**

- open every DOI;
- confirm Lumina's venue and the exact page ranges;
- add the foundational textbook references (Hearn & Baker; Angel) from the syllabus for the painter's algorithm and depth sorting.

---

## 19. Verdict

**Why is this a worthwhile one-day research project rather than just another Computer Graphics college assignment?**

A typical assignment implements a known algorithm and shows that it runs. This project takes a known algorithm (depth sorting for transparent primitives, from the syllabus) inside a technique from 2023–2026. It targets the approximations real renderers ship today, and asks a question that the closest peer-reviewed papers explicitly leave open: *how wrong does the image get as the sort falls behind a turning head, and which key keeps it right?*

The question has a crisp, falsifiable structure. Three exact invariances must hold bit-for-bit, and the rest is a measured error surface with a crossover and a budget. One person can answer it in a day because the pilot already runs end-to-end on this laptop. The result is useful whichever way it comes out: either deployed shortcuts are safe up to a quantified budget, or they are not, and the data says where they break. The demo makes the phenomenon visible in seconds. The contribution is modest and honest: a characterisation, not a new renderer. That is the kind of contribution a technically knowledgeable examiner can probe without it collapsing.
