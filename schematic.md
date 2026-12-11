# Shimmy Splat Scan — Schematic

> Also available as a styled page: [schematic.html](./schematic.html). This text file stays the source for decisions.

> Status: idea stage, started 2026-12-10. Direction: **hybrid**. The iPhone app records a raw session (video and per-frame poses) and shows live feedback. A static web page on a discrete-GPU laptop does the heavy processing and viewing. Requirements are in [convo v1.4](./convo/convo%20v1.4.md). The project review is in [convo v1.5](./convo/convo%20v1.5.md), and Jimmy's answers to it are in [convo v1.6](./convo/convo%20v1.6.md). The Windows-only build setup is in [convo v1.7](./convo/convo%20v1.7.md) (latest). The build plan is [todo.md](./todo.md), and the exact file formats are in [spec/makescan-session-v1.md](./spec/makescan-session-v1.md).

## Vision

Capture a space on an iPhone, keep the raw recording, and process it later on a laptop. The result is a navigable 3D model, in two layers: **large** (things at least 3 ft × 3 ft, including walls, floors, ceilings and big furniture) and **small** (everything else), so the architectural view can hide the small items. Nothing is uploaded to a server.

## Device

- **Capture phone:** iPhone XR or SE (3rd gen). **No LiDAR.** Metric camera poses come from ARKit's visual-inertial tracking.
- **Processing laptop:** Windows PC with a discrete GPU, Chrome or Edge, running the static website. **No Mac.**
- **App build:** a GitHub Actions macOS runner compiles the Swift app from an XcodeGen spec (`ios/project.yml`) into an unsigned `.ipa`. Jimmy installs it from Windows with Sideloadly and a free Apple ID. Sessions come back to the PC through iTunes File Sharing.
- **Future:** a LiDAR iPhone Pro would add depth maps and a live mesh. Not built or tested.

## Accuracy target

- **±1 inch (about ±25 mm).** Hard target for the future. **Unverified** for phone-only room capture. Scale and dimensions are deferred, so this isn't tested in the first build.

## Test and scope by stage

| Stage | Subject | What it delivers |
|---|---|---|
| 1 | **Office scene** (first test, room scale) | Walk-around capture saved as a session, viewed as a splat, layers checked by eye |
| 2 | **Object** | Orbit capture of a single item, for detail checks |
| 3 | **Area** (multiple rooms) | Several rooms in one result, with adjacency checks |

Measurement and dimensions come later, and must meet the ±1 inch target before they're promised.

## Pipeline

```mermaid
flowchart LR
    subgraph PHONE["iPhone (Swift app, ARKit), on-device"]
        R["Record video (H.264, no B-frames)<br/>+ pose and intrinsics per frame<br/>+ ARKit planes"]
        F["Live feedback:<br/>feature points, coverage, tracking"]
        R -. shows .-> F
        R --> SES["Session folder"]
    end
    SES -->|"share: Files / AirDrop / iCloud"| LOAD
    subgraph LAPTOP["Laptop, static website, no upload"]
        LOAD["Load session (zip or folder)"] --> SEL["Pick keyframes by index<br/>(WebCodecs decode, sharpness)"]
        SEL --> DS["makescan-v1 dataset<br/>(JPEG + transforms.json)"]
        DS --> T["Splat training<br/>first: Brush (existing, WebGPU)<br/>later: inside the page"]
        T --> V["Viewer: orbit and walk"]
        V --> G["Large layer: ARKit walls/floors/ceilings<br/>+ tagged boxes"]
        G --> X["Export: splat .ply per layer,<br/>point cloud .ply, OBJ for planes and boxes"]
    end
```

The browser step doesn't need structure-from-motion, because ARKit provides the poses.

## Session folder (phone output)

Saved on the phone in the app's Documents folder, and shared as a zip:

```
session-YYYYMMDD-HHMMSS/
  session.json       device, iOS, times, video size and fps, ARKit config,
                     frames written and dropped, why it stopped
  capture.mp4        H.264, 1920 × 1440, 30 fps, no B-frames, sensor orientation
  poses.jsonl        one line per frame actually written to the video:
                     {"i", "pts", "t", "T" (16 numbers, row-major camera-to-world, metres),
                      "K" (fx, fy, cx, cy), "track", "reason"}
  planes.json        ARKit plane anchors with classification (wall, floor, ceiling ...)
  points.jsonl       ARKit feature points, every 10th frame (seed for splat training)
```

Full field definitions: [spec/makescan-session-v1.md](./spec/makescan-session-v1.md). The frame index `i` is the link between a pose and a video frame: the phone writes a pose only after its frame was appended, and the laptop decodes frames by counting.

The video is the archive, and it's kept after processing. Frames are not saved on the phone. The laptop selects which frames to use, so the selection can change without recapturing, and not every frame is used.

## Dataset (makescan-v1, laptop side)

Made by the laptop page from a session, and used for training and the viewer:

- `transforms.json`: format name, camera convention (ARKit: camera looks down −Z, +Y up, the same as nerfstudio), `camera_model`, and for each frame `file_path`, `transform_matrix` (camera-to-world, row-major, metres), `timestamp`, `source_frame`, and that frame's `fl_x`, `fl_y`, `cx`, `cy`, `w`, `h`.
- `images/NNNN.jpg`: selected frames from the video, in sensor orientation (same as the intrinsics).
- `sparse.ply` and `ply_file_path`: merged from the session's feature points.
- `depth/NNNN.f32` and `depth_file_path`: **optional**. Not written by XR or SE sessions. Used by the depth export when present (LiDAR, later).

The format follows nerfstudio-style keys, so other splat trainers can read it.

## Live feedback (on the phone)

No LiDAR, so no live mesh. The live view uses signals that work on XR and SE. A visual mockup is at `mockups/live-feedback.html`.

- **Camera image with ARKit feature points**, coloured by how many **different viewpoints** saw them: red for 1–2 views, amber for 3–5, green for 6+. A new viewpoint counts when the camera has moved 5 cm or turned 5° since the last one; counting raw frames would turn everything green in a fraction of a second.
- **Low-coverage marker:** a dashed outline and a short note, such as "Left wall: seen 1–2 times. Go back."
- **Camera path map:** where you've been and which way each frame was looking.
- **Tracking state and warnings:** "slow down", "point at a textured area", "tracking lost".

These show coverage and tracking. They don't prove a measurement is accurate.

## Layers and export

- **Large** layer: things at least 3 ft × 3 ft. Walls, floors and ceilings come from ARKit plane detection with classification, which works without LiDAR on A12 chips and later (XR and SE 3rd gen). Other large objects are tagged by drawing a box in the viewer.
- **Small** layer: everything else.
- A splat is large if its centre is inside a tagged box, or within 5 cm of a wall, floor or ceiling plane.
- Export: splat `.ply` files (full, large, small) for splat viewers; coloured point clouds `.ply` per layer for Rhino, CloudCompare and Blender; `layers.obj` with the planes and boxes as group `large`. OBJ and glTF can't carry splats in a form architecture programs read, so splats stay in `.ply`. **No DXF** for now. Results are opened first in our standalone viewer (step F); the architecture programs and their formats are chosen later.

## Known risks and unknowns

- **Room-scale drift:** the first test is an office scene, so ARKit pose drift over the room is the main risk to the splat and layers.
- **Browser video decoding:** planned with WebCodecs and a small MP4 reader, decoding by frame index. The sandbox's headless Chromium reports H.264 support in WebCodecs on `file://` pages (checked 2026-12-10); an actual decode has not run yet.
- **Splat training** is the biggest job. A WebGPU trainer written from scratch is research-sized, so the first proof uses an existing trainer (Brush) by hand. Licence, dataset format and world scale handling still to be checked.
- **Trainer may rescale the scene.** Some trainers normalise the world, which would break metric layers and the camera overlay. Check in E1.
- **Accuracy:** ARKit scale without LiDAR is often within 1–3%; ±1 inch over 5 m is 0.5%. Measure, don't assume.
- **Phone heat and dropped frames:** H.264 recording plus ARKit on an XR for minutes may heat the phone. The app records the thermal state and dropped frames.
- **Free signing:** the sideloaded app stops opening after 7 days; re-install with Sideloadly weekly. A free Apple ID also limits how many sideloaded apps and new app IDs are allowed per week.
- **Actions minutes:** the repo is private, so macOS build minutes count at a higher rate than Linux. Builds run only on changes under `ios/`; check the account allowance.
- **No local debugger:** no Xcode on hand, so debugging is by build logs and testing on the phone. Expect several fix rounds on the first builds.
- **Storage:** raw sessions are kept, so a room may be a few hundred MB, and that adds up across rooms.
- **Licence:** the original 3DGS code is non-commercial. Check the licence of any reused code.
- **Tagging effort:** manual boxes may be slow for a whole office.

## Reference: Dinovi (checked 2026-12-10)

- App Store listing: on-device 3DGS training, with a camera-only mode for non-LiDAR phones (360° objects or free capture). Exports GLB, OBJ, USDZ, PLY, and a dataset ZIP (images, poses, and LiDAR depth when present). Requires iOS 18 or later.
- Share page: a Next.js browser viewer serving the scan as `scan.sog`.
- A reference for the output, and proof that camera-only capture is workable. Not code we use.

## Milestones

Reordered in the v1.5 review: prove the data before building the trainer. Step letters match `todo.md`.

Order of work: A, B and C are done. Then D.0 (printed cards), D.1–D.3 (drift), E and E.1 (cleanup), F.1–F.2 (viewer), G (done), H.1–H.2 (training in the page), I (future). Lettering was changed on 2026-12-11: printed cards are D.0 because D.1 depends on them, and splat cleanup is E.1 because it runs on a trained splat.

- **A. Test data and checker:** done. Synthetic session (frame numbers stamped in the image) and `tools/check_session.py`.
- **B. Laptop session loader:** done. Zip or folder, MP4 reader, WebCodecs decode by index, frame selection, dataset writer. Tested headless.
- **C. Capture app (Swift):** done. C1a XcodeGen spec, C1b GitHub Actions build, C1c sideload guide, C1d hello-ARKit app; C2 recorder (milestone 1a) and C3 live feedback (1b). Installed by Jimmy with Sideloadly.
  - **C.1 Burst photo sessions (spec 1.7):** done.
- **D. First office capture:** done, checked with the session checker.
  - **D.0 Printed cards and walk alignment:** not yet. Needs refining before D.1 can use it. Tested on synthetic walks only.
  - **D.1 Clean up drift from the alignments:** not yet. Uses the card alignments from D.0.
  - **D.2 Clean up drift on the iPhone:** not yet.
  - **D.3 Sync to Supabase over Wi-Fi (alternative to the file share):** not yet. Proposed, not approved. The privacy rule says sessions are never sent, so this needs Jimmy's approval first.
- **E. Pipeline proof:** done. Brush run by hand; decides whether drift is a problem.
  - **E.1 Splat cleanup:** not yet. The tool exists (`tools/splat_cull.py`) but has not run on a real trained splat.
  - **E.2 gsplat (second trainer):** set up, not run. `tools/gsplat/` pins gsplat 1.5.3 (Apache-2.0). It reads a COLMAP folder from our dataset. Needs Jimmy's PC run.
  - **E.3 LichtFeld Studio (third trainer):** set up, not built. `tools/lichtfeld/` pins v0.5.4.3 (GPLv3 or later). Needs Jimmy's build and run.
- **F. Standalone viewer:** built, tested headless. Vendored splat renderer, orbit and walk. The first place results are opened (v1.6).
  - **F.1 Upgrade the viewer:** built, tested headless on the synthetic splat. Double-click a splat to walk closer (it stops 1 m short). W A S D from orbit go to walk, and Escape leaves it. Pan was already there. Q/E height not added: it would change the walk's eye-height rule. Not checked on the PC or the phone.
  - **F.2 Access the viewer on the iPhone:** both, as Jimmy chose on 2026-12-11. (1) The viewer is built into the app (0.6.0, Home > View a scan), so it works offline. The app build compiles in CI, which is the only check so far; not run on a phone. (2) The online viewer stays on GitHub Pages, for a faster device. Phone layout tested in emulation; the two-tap flight is not checked on a phone.
- **G. Layers and export:** built, tested headless. Planes plus boxes, split, export.
- **H. Training inside the page:** not done.
  - **H.1 Train inside the page:** not yet.
  - **H.2 Upload the trained result back to the database:** not yet. Proposed, not approved. The privacy rule says splats and layers are never sent, so this needs Jimmy's approval first.
- **I. Future:** not done. Object and area capture, scale and dimensions against ±1 inch, LiDAR, E57.

Other open steps are in `todo.md` Part J (J1–J10): first CI run from this repo, GitHub Pages, photo sessions in `check_session.py`, the first real session, the cleanup default, the accuracy check with the scale sheet, scale correction in the normal flow, Windows setup for the tools, cleanup on a real splat, and refreshing the brief. `todo.md` also still shows C1c (sideload guide) and C3 (Jimmy's walk check) as open.

## Current state (2026-12-11)

- **Phone app 0.5.0, run on Jimmy's phone (2026-12-11):** video sessions and burst photo sessions (spec 1.7). The burst writes one full-size JPEG per photo with its pose, when the phone is steady and has moved.
- **Intake page (`web/index.html`):** reads video and photo sessions, from a zip or a folder. Checks the files (READY, MISSING, OPTIONAL). Every usable photo becomes a keyframe. The dataset is made from the full-size photos. Tested on synthetic sessions of both kinds.
- **Viewer (`web/viewer.html`):** walk stays inside the room outline from the session planes. Saved views, save image (PNG), frame rate. Units and walk eye height from Settings.
- **Page chrome (every page):** page links, a settings button (units, eye height), an instructions page, and a notes form. Notes go to a Supabase notes table (insert only); until it is set up they stay on the computer.
- **Printed cards (`tools/markers/`):** a Letter PDF of ten ArUco cards, a detector, a scale check, and walk alignment with a merge into one dataset. Tested on synthetic walks only.
- **Splat cleanup (`tools/splat_cull.py`):** five rules (broken values, transparent, too big, outside the room, isolated), each reported. Never changes the original. Tested on planted splats in the synthetic room; thresholds need checking on a real scan.
- **Not yet done:** the card and dot review for the poses; a real trained splat through the cleanup; the ±1 inch check against a tape measure.

## Current state (2026-12-10)

- **Web viewer (done, tested on synthetic data):** loads a makescan-v1 zip, plots the camera path, and exports a point cloud from depth maps. Passes 10 headless-browser checks. Depth export is only useful on LiDAR captures. It does not yet read session folders (milestone 2).
- **Live feedback mockup (done):** `mockups/live-feedback.html`.
- **Session format (specified):** `spec/makescan-session-v1.md`. Not yet implemented on the phone or the laptop.
- **Build plan:** `todo.md`, step by step, written so a smaller model can follow it.
- **Swift app (not written):** milestone 1. Will be compiled by the GitHub Actions iOS build once C1b exists; device behaviour stays unverified until Jimmy runs it.
- **Part A (2026-12-10):** synthetic session generator and session checker built and checked (`tools/make_test_session.py`, `tools/check_session.py`). Part B onward not started.
- **Part E (Brush proof guide written, not run):** `docs/brush-proof.md`.
- **Parts F and G (sandbox):** viewer (`web/viewer.html`), synthetic splat, layer split and export. Checked in headless Chromium and Node. Not checked on the PC or the phone.
- **Splat training (not started).**

## Privacy

- Captures of real rooms or clients stay out of git. Use synthetic or small test clips.
- Processing stays on the laptop, in the browser. The page does not send captures to any server.
- One exception, approved by Jimmy on 2026-12-11: improvement notes may be saved to a Supabase notes table (insert only for the page). No capture, session, dataset or layer is ever sent.

## Decisions log

- 2026-12-10: Option B chosen (fully client-side). Pose estimation in the browser was the main risk.
- 2026-12-10: Hybrid chosen. iPhone app captures with ARKit poses; the browser processes and views.
- 2026-12-10: Device is iPhone XR or SE (3rd gen), no LiDAR. Depth and live mesh are future items.
- 2026-12-10: Layers are large (≥ 3 ft × 3 ft) and small. Large objects are tagged by boxes. Export is glTF or OBJ, no DXF.
- 2026-12-10 (v1.4): first test is an office scene (room scale). Scale and dimensions are deferred.
- 2026-12-10 (v1.4): phone records the session and does live feedback only. The on-device sparse cloud is dropped.
- 2026-12-10 (v1.4): raw sessions are kept. The laptop selects frames; not every frame is used.
- 2026-12-10 (v1.4): laptop is a discrete-GPU machine running Chrome or Edge.
- 2026-12-10 (v1.5 review): frame index is the pose-to-frame link (no B-frames, pose written only after the frame is appended, WebCodecs decode by counting). Intrinsics recorded per frame.
- 2026-12-10 (v1.5 review): order changed to data first: loader and recorder, then a pipeline proof with an existing trainer (Brush), then viewer and layers. Training inside the page moves later.
- 2026-12-10 (v1.5 review): ARKit planes proposed for walls, floors and ceilings (default yes). Feature-point log proposed for splat start-up (default no until Jimmy answers).
- 2026-12-10 (v1.5 review): exports are splat `.ply`, point cloud `.ply` and OBJ for planes and boxes, since OBJ and glTF can't carry splats for architecture programs.
- 2026-12-10 (v1.6): feature points and planes are both recorded. Autofocus on; the laptop rejects out-of-focus frames (sharpness below half the median).
- 2026-12-10 (v1.6): results open first in our standalone viewer (step F); architecture-program formats later. Brush confirmed for the pipeline proof. The Swift app goes in a separate PR.
- 2026-12-10 (F1): splat renderer is Spark 2.4.0 on three 0.187.0, bundled once into a classic script and vendored under `web/vendor/spark/`. Rejected: gsplat (its worker and wasm are fetched, which fails on `file://`); Spark and three as separate ES modules (Chromium blocks module scripts on `file://`); PlayCanvas (66 MB, not evaluated further).
- 2026-12-10 (G1 partial): boxes are edited with number fields and turn buttons. Drag handles are not built.
- 2026-12-10 (v1.7): Jimmy has a Windows PC only. iPhone app is compiled on a GitHub Actions macOS runner (XcodeGen, unsigned .ipa) and sideloaded with Sideloadly and a free Apple ID. TestFlight, Swift Playgrounds, buying a Mac and the no-app fallbacks were rejected for now. The workflow file at repo-root `.github/workflows/` is an accepted exception to the project-boundary rule.
- 2026-12-11: the project is named Shimmy Splat Scan (repo Shimmy-Splat-Scan) and has its own repo. Internal names (`MakeScan`, `makescan-v1`, `com.shimmy.makescan`) are unchanged on purpose.
- 2026-12-11: burst photo mode (app 0.4.0, spec 1.7). Intake reads photo sessions; every usable photo is a keyframe; sharpness is not measured for photos yet.
- 2026-12-11: the burst `session.json` key is `format`, as the spec says. The app wrote `spec` and the page rejected every burst zip; the page now accepts either, and the app writes `format`.
- 2026-12-11: printed cards are a Letter PDF (3.0 in marker, 4.5 in card, a 4 in bar). Walks are aligned by the cards; sightings more than 50 degrees off a card's normal are left out.
- 2026-12-11: notes go to the Architecture Supabase project (`makescan_notes`, insert only, approved by Jimmy). The Family project is not used.
- 2026-12-11: splat cleanup has five rules, each reported. The thresholds are defaults for review.
- 2026-12-11: milestones re-lettered. Status as reported by Jimmy: A, B, C, C.1, D, E, F base, G done. Printed cards (D.0), drift clean-up (D.1–D.2), splat cleanup (E.1) and viewer upgrades (F.1–F.2) not yet.
- 2026-12-11: second and third trainers set up for the PC, not run: gsplat 1.5.3 (Apache-2.0, `tools/gsplat/`) and LichtFeld Studio v0.5.4.3 (GPLv3 or later, `tools/lichtfeld/`). Both read the COLMAP folder from `tools/makescan_to_colmap.py`. Nothing trained in the sandbox (no GPU).
- 2026-12-11: app version is 0.5.0 (build 5). The next app version is 0.6.0.
- 2026-12-11 (F.2): the viewer goes in the app (0.6.0) and the online viewer stays, since a phone may be slower. Jimmy chose both.
- 2026-12-11 (F.1): double-click to walk closer, W A S D from orbit, Escape leaves walk. Q/E height not added, pending a decision on the walk's eye-height rule.
- 2026-12-11 (proposed, not approved): D.3 (sync sessions to Supabase over Wi-Fi) and H.2 (upload trained results to the database). Both conflict with the privacy rule, which allows Supabase for notes only. Needs Jimmy's approval before any work.
