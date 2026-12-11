# Make 3D Scan — Convo v1.6

Follows v1.5 (not edited). Records Jimmy's answers to the v1.5 questions and what changes. The Swift app will be done in a separate PR.

## Answers to v1.5

1. **Log ARKit feature points:** **yes**. The phone writes `points.jsonl` (every 10th written frame). The laptop merges the points into `sparse.ply` to give splat training a starting point cloud. This replaces the v1.4 "skip" for this file only. The phone still builds no point cloud itself.
2. **Record ARKit planes:** **yes**. `planes.json` is written at stop, and walls, floors and ceilings go to the large layer automatically.
3. **Which programs open the exports:** **start with a standalone viewer** (todo part F). Our own viewer is the first place results are opened. Which architecture programs (and formats such as E57 or `.rcp`) to support is decided later.
4. **Defaults 2 and 3:** **confirmed**. H.264 MP4 at 1920 × 1440, 30 fps, and one pose per frame.
5. **Autofocus:** **on**, and **reject frames that are out of focus**. The laptop drops blurry frames before choosing keyframes.
6. **Brush for the pipeline proof:** **yes**, if its licence checks out as Apache-2.0.

## What changes

- **Spec:** `points.jsonl` moves from optional to written. A new rule in frame selection drops out-of-focus frames: a frame is rejected when its sharpness is below half the median sharpness of the session.
- **Order of work in this repo (sandbox):** A (test data, checker) → B (session loader) → F (standalone viewer, tested on a synthetic splat) → G (layers). The Swift app (part C) goes in its own PR. D and E wait for the first real capture.
- **Exports:** the layer files are first made for our viewer (`scan_full.ply`, `scan_large.ply`, `scan_small.ply`). Point-cloud and OBJ exports for architecture programs stay in the plan, but come after the viewer.

## Open items (not questions)

- None. The next step is todo part A.
