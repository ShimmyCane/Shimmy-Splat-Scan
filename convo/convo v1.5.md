# Make 3D Scan — Convo v1.5 (project review)

Follows v1.4 (not edited). Jimmy asked for a review, a critique, a refined plan and a detailed to-do list that a smaller model can follow. The to-do list is `todo.md`. The exact file formats are in `spec/makescan-session-v1.md`. Answer the questions inline. Each has a default, so work can go ahead without an answer.

## Critique: what was weak in the v1.4 plan

1. **The hardest piece was scheduled third, and it blocked everything after it.** A Gaussian-splat trainer written for WebGPU is a research-sized job. Every later milestone (viewer, layers, export) waited on it. **Change:** prove the data first with an existing open-source trainer (Brush, which runs on WebGPU and reads nerfstudio-style datasets; licence and format still to be checked). Build the browser viewer and layers on its output. Writing or embedding a trainer moves later.
2. **Frame-to-pose matching was underspecified.** "Select frames at pose times" with a `<video>` element is not exact; seeking can land one frame off, and one frame at walking speed is 2–5 cm of pose error. **Change:** frame index `i` is the contract. The phone writes no B-frames and one pose line per appended frame. The laptop decodes with WebCodecs and counts frames. Checked here: headless Chromium reports H.264 decode support through WebCodecs, and WebGPU is present.
3. **Intrinsics were recorded once.** Autofocus moves the focal length a little during a recording. **Change:** `K` is recorded on every pose line.
4. **Dropped frames could misalign everything.** If the encoder is busy and skips a frame, but the pose is still written, every later pose is off by one. **Change:** write the pose only after the frame was appended.
5. **"Walls, floors and ceilings are large by default" had no way to find walls.** Without LiDAR there's no mesh classification, but ARKit plane detection with classification (wall, floor, ceiling, table, seat, door, window) works on A12 chips and later, which includes the XR and SE 3rd gen. **Change:** record plane anchors to `planes.json` (question 2).
6. **The export plan mixed formats that don't fit.** OBJ and glTF can't hold Gaussian splats in a way architecture programs read. **Change:** export splats as `.ply` (for splat viewers), the layers as coloured point clouds (`.ply`, which Rhino and CloudCompare open), and walls, floors, ceilings and tagged boxes as simple OBJ groups `large`. Which program you open them in decides the rest (question 3).
7. **Splat training starts better from a point cloud.** Splats are usually seeded from structure-from-motion points. We have none, because the sparse cloud was skipped. ARKit's raw feature points are a cheap seed if logged (question 1).
8. **Large session zips.** The current page loads the whole zip into memory. A 2-minute session is about 300 MB. **Change:** read zips by slices, accept a plain folder too, and turn each keyframe into a JPEG right away instead of keeping raw frames.
9. **Learning-curve risk on the phone side.** This is your first Xcode project, and the app can't be compiled in the development sandbox. **Change:** split milestone 1 into a recorder first (1a) and the live feedback second (1b), add a step-by-step Xcode setup with free signing, and add a session checker (`tools/check_session.py`) so the first real recording is validated before anything else is built.
10. **Accuracy expectations.** ARKit scale on phones without LiDAR is often within 1–3%. ±1 inch over a 5 m office is 0.5%. This stays a future target, to be measured, not assumed.
11. **Housekeeping:** the project `CLAUDE.md` still pointed to convo v1.2, the `04 AI` index still said "Option B", and "Defaults 2 and 3" was never confirmed. Fixed, except the confirmation, which is question 4.

## New order of work (details in todo.md)

| Step | What | Who can do it |
|---|---|---|
| A | Spec, synthetic session, session checker | Claude, in the sandbox |
| B | Laptop session loader (WebCodecs, frame selection, dataset writer) | Claude, tested headless on the synthetic session |
| C | iPhone recorder (1a), then live feedback (1b) | Claude writes, Jimmy builds in Xcode |
| D | First real office capture, checked with the session checker | Jimmy |
| E | Pipeline proof: train the dataset in Brush by hand | Jimmy, with Claude's steps |
| F | Browser splat viewer with walk mode | Claude |
| G | Layers: planes + boxes, split and export | Claude |
| H | Training inside the page (embed Brush, or our own) | Later |
| I | Object, area, scale and dimensions, LiDAR | Future |

## Questions

1. **Log ARKit feature points?** About 1–3 MB per session (`points.jsonl`, every 10th frame). It's not the on-device sparse cloud you skipped; the phone does no extra processing. It gives the trainer a starting point cloud. Default: **no** (keeps your v1.4 answer) until you say yes.
   - Answer:
2. **Record ARKit planes (walls, floors, ceilings) for the large layer?** Tiny file. It makes "walls, floors, ceilings are large by default" automatic instead of drawn by hand. Default: **yes**.
   - Answer:
3. **Which programs will open the exports?** For example AutoCAD, Revit, Rhino, SketchUp, Blender or a splat viewer. AutoCAD and Revit need point clouds in ReCap's `.rcp` format, which means converting from `.ply` or `.e57`. Default: `.ply` point clouds and OBJ, with E57 later if needed.
   - Answer:
4. **Confirm "Defaults 2 and 3"** = H.264 MP4 at 1920 × 1440, 30 fps, and one pose per frame. Default: **yes**.
   - Answer:
5. **Autofocus during recording.** On (sharper close-ups, focal length drifts slightly, recorded per frame) or off (fixed focus, steadier geometry, blurrier near objects). Default: **on**.
   - Answer:
6. **Trainer route.** OK to use Brush (open source, WebGPU, desktop app and web build) for the pipeline proof, if its licence checks out as Apache-2.0? Default: **yes**.
   - Answer:
