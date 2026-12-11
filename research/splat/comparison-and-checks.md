# What the public projects mean for our pipeline

This is a recommendation list, not a decision. Each item says what it is for, where it came from, and how we would check it.

## 1. Which trainer should read our dataset?

Our dataset is nerfstudio-style `transforms.json` with ARKit poses and per-frame intrinsics.

| Option | Reads our format? | Licence | Runs on | Note |
|---|---|---|---|---|
| **Brush** | Yes [read] | Apache-2.0 | Windows GPU, browser | First proof already planned (todo E1). Best fit for the browser plan. |
| **OpenSplat** | Yes (nerfstudio) [partial] | AGPLv3 | CPU (about 100× slower) or GPU | Needs sparse points. Fine for a personal run; copyleft if we ever distribute or serve it. |
| **gsplat** | Not in its listed types [partial] | Apache-2.0 | CUDA GPU | Reads COLMAP. Needs our COLMAP writer, or a check that `transforms.json` works. |
| **3DGS official** | No, needs COLMAP [read] | Research only | CUDA GPU, 24 GB for paper quality | Reference, not for use. |

**Recommendation:** keep Brush as the first proof. Add a second run with gsplat (after the COLMAP writer exists) so two trainers can be compared on the same data. Do not use the research-only code for anything we might sell or share commercially.

## 2. Mesh: what is available, and what we should do

| Option | How | Licence | Note |
|---|---|---|---|
| Planes and boxes (ours, already built) | `layers.obj`: ARKit planes plus tagged boxes | Ours | Covers the large layer for a room. Not a surface mesh of furniture. |
| 2DGS TSDF | Render depth from training views, fuse, marching cubes [read] | Research only | Needs `depth_trunc` tuning for bounded scenes. |
| Gaussian Opacity Fields | Marching tetrahedra on the Gaussians, from training cameras [read] | Research only | No TSDF step. Needs CUDA build. |
| Our own marching cubes on splat density | Not researched | Ours | Idea only. Would run in the browser on the CPU. |

**Recommendation:** for the room, ship `layers.obj` (planes and boxes) first, since it is already built and measured against ARKit planes. A full surface mesh of objects needs a CUDA trainer with research-only licence, so decide the licence question before building on it. Record that decision in `schematic.md`.

## 3. Checks we should add (ordered by value)

1. **Held-out views.** 3DGS and gsplat both hold out every 8th image (`--eval`, `test_every 8`) and report PSNR, SSIM and LPIPS. We have no quality number at all. Add: hold out every 8th keyframe in the dataset writer, and report the same three metrics for each trainer run. This is the only check in the list that scores the splat without a tape measure. Source: [read, 3DGS] and [partial, gsplat].
2. **Camera model per frame.** The 3DGS reader accepts only `SIMPLE_PINHOLE` or `PINHOLE`. Our autofocus changes fx slightly during a recording (the checker reports this as INFO). Options: (a) one COLMAP camera entry per frame; (b) lock focus during a session so one intrinsic set holds. Check: the fx spread from `check_session.py` on the first real capture. Source: [read, 3DGS and 2DGS].
3. **Exposure.** The phone's auto-exposure changes brightness over a walk. gsplat has `load_exposure` (EXIF) and an appearance option. Check: train once with and once without, compare held-out PSNR. Source: [partial, gsplat] and [read, GOF].
4. **Start cloud.** Brush uses `init.ply` when it exists. The sparse-point rule (only points seen in two or more frames) gives 8 points on the synthetic session. Check: train with the sparse cloud, with a random start, and compare held-out PSNR. Our start cloud is currently thin, so this check decides whether convo v1.8 question 1 matters. Source: [read, Brush and OpenSplat].
5. **Floaters outside the room.** Count splats that sit outside the room planes' bounds by more than a margin (for example 0.2 m). This needs only `planes.json` and the splat file, both of which we already read. Source: floater issue from search (TIDI-GS, [search]); the check itself is ours.
6. **Splat counts and limits.** Record splats per layer after training. GaussianSplats3D lists limits (about 8M to 16M by SH degree) and says large scenes "will probably crash" [partial]. OpenSplat says about 2 GB GPU memory per million Gaussians [partial]. Check: count and memory at the first real run.
7. **Pruning, reported before and after refinement.** Search results (LMnOP, GaussianPOP) report quality right after pruning and again after a refinement run. Report both, so a pruned splat is not judged on its worst moment. Source: [search] only.
8. **Mesh check against the ARKit planes.** For any surface mesh, measure how far its wall and floor points lie from the ARKit plane of the same wall. That is a cheap accuracy check that uses data we already have. Idea only; not yet tested.
9. **Viewer sorting at walking speed.** GaussianSplats3D reports popping from CPU sorting on fast moves [partial]. Check Spark (our viewer) by moving the camera at walking speed with a large splat file and watching for popping. Frame time at the largest count we expect.
10. **Delivery size.** PLY is the full-precision archive. Compressed formats (SOG, SPZ, `.ksplat`) cut size by large factors, but they are lossy [search for SOG and SPZ; GaussianSplats3D for `.ksplat`]. Check: the size and the held-out PSNR of each format against the PLY.

## 3a. Status of the checks (updated in this PR)

- **Check 1, held-out views: built as a split only.** `web/dataset.js` marks every 8th keyframe, starting with the first, as `"split": "test"` in `transforms.json` (keys `test_every`, `train_count`, `test_count`). Tested: `tests/dataset-split.test.cjs`, and the session test. **Not done:** no trainer reads the split yet, so there is no PSNR, SSIM or LPIPS number. Our key names are our own. nerfstudio and gsplat use their own split fields, so a trainer may ignore ours and train on every frame. Check that with the first trainer run.
- **Check 5, floaters outside the room: built.** `web/layers.js` `countOutsideRoom` counts splats more than 0.2 m behind any room plane (walls, floor, ceiling). It is exact for a convex room (a box) and over-counts for an L-shaped room. Shown in the viewer's Scan panel. Tested: 0 of 60,300 on the synthetic room, and planted floaters are counted (`tests/layers.test.cjs`). Not tested on a real capture.
- Checks 2, 3, 4, 6 to 10: not built. They need a real capture or a trainer run.

## 4. Viewer

Our choice (Spark, vendored) is supported by GaussianSplats3D's own note that it is no longer maintained and that Spark is the successor. Keep Spark. Re-check the list of supported formats in the vendored package before writing a format into the spec.

## 5. What is still not known

- The PlayCanvas format pages (PLY, compressed PLY, SOG, SPZ, SPLAT) could not be read: the host did not resolve in the sandbox. Their size and quality claims are search-only.
- Licences for the search-only projects (Frankensplat, WebSplatter, teamchong/splat, jeantimex/splat, Visionary, GaussForge) are not verified.
- The projects are not run. Every number in this folder comes from their own documents.

## Order I would follow

1. Add held-out views to the dataset writer (check 1). Cheap, and it gives the first quality number.
2. Run Brush on the synthetic dataset and on the first real capture (todo E1), with and without `init.ply` (check 4).
3. Write the COLMAP writer, then run gsplat (check 1 again, and check 2).
4. Add the floater count to the layers code (check 5).
5. Decide the licence question before any surface mesh work (section 2).
