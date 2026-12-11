# Shimmy Splat Scan — Brief

Last updated: 2026-12-10 (Parts A and B done, C written)

## Progress (2026-12-10, build session, PR #22)

- **Part A done:** `tools/make_test_session.py` and `tools/check_session.py`. Checked.
- **Part B done (sandbox):** `web/zip.js`, `mp4.js`, `select.js`, `frames.js`, `dataset.js`, `app.js` (session mode added beside dataset mode). Checked by `tests/mp4.test.cjs`, `tests/select.test.cjs`, `tests/dataset-zip.test.cjs`, `tests/run-session-e2e.cjs` (17 browser checks) and the old `tests/run-e2e.cjs` (10 checks, still passes).
- **Parts F and G built in the sandbox (2026-12-10):** viewer and synthetic splat (F2, F3), layer split and export (G2), box editing as form fields (G1). Checked: `tests/run-viewer-e2e.cjs` (21 checks), `tests/layers.test.cjs` (count and export checks). Renderer: Spark, vendored (see schematic decisions). Not run on the PC or the phone.
- **Part C compiled by CI (2026-12-10):** green on the first run, run 48658054398 (https://github.com/ShimmyCane/ShimmyAI/actions/runs/48658054398), about 2 minutes. Artifact MakeScan-unsigned, 137 KB. One warning: "All interface orientations must be supported unless the app requires full screen". Left for now. Part C was originally written as: `ios/project.yml`, `ios/MakeScan/*.swift` (recorder per spec C2), `.github/workflows/ios-build.yml`, `ios/SIDELOAD.md` (includes GitHub Actions build steps for Jimmy). Device behaviour is still unverified until Jimmy runs it.
- **C3 (live feedback) compiled by CI** on 2026-12-10, run 48675290363, no new warnings. Device walk check is Jimmy's.
- **Not built:** D1 (Jimmy's capture), E1 (Brush run), C2 and C3 device checks. C1d (hello app) was superseded by C2.
- **Decision made by Claude, not Jimmy:** the test barcode skews the sharpness measure. The test excludes the barcode strip (`window.__makeScan.testExclude`). The spec is unchanged.
- **Decision made by Claude, not Jimmy:** Part C is in the same PR as the web work, because Jimmy asked to continue with PR #22. The todo had asked for a separate PR.

## Current state

- Direction: **hybrid**. The iPhone app records a raw session (H.264 video and per-frame ARKit poses) and shows live feedback. A static web page on a discrete-GPU laptop does the processing and viewing.
- Device: **iPhone XR or SE (3rd gen), no LiDAR.** Depth and live mesh are future items.
- Computer: **Windows PC only, no Mac** (convo v1.7). The app is compiled on a GitHub Actions macOS runner and sideloaded with Sideloadly and a free Apple ID.
- Requirements: convo v1.4. Project review: convo v1.5. Answers: convo v1.6 (points and planes recorded, standalone viewer first, autofocus on with blurry frames rejected, Brush confirmed). No open questions. Layers are large (≥ 3 ft × 3 ft) and small. Boxes tag large objects. Export glTF or OBJ, no DXF.
- First test: a typical office scene (room scale). Scale and dimensions are deferred, so the ±1 inch target is future work.
- Sparse on-device cloud: dropped. Raw sessions are kept. The laptop selects frames.
- Live feedback mockup: `tools/app-screens.html`.
- Web viewer: dataset mode (makescan-v1 zip with depth) and session mode (phone session zip or folder: keyframes, dataset download) both built and tested on synthetic data.
- Swift app: written (C2 recorder), not compiled yet. Compiled by GitHub Actions.
- Splat training: not started. First proof will use Brush (existing WebGPU trainer) by hand.
- Build plan: `todo.md`, parts A–I, written for a smaller model. Formats: `spec/makescan-session-v1.md`.

## Architecture (current)

- **Phone:** record `capture.mp4` + `poses.jsonl` + `session.json` → share the session zip.
- **Laptop:** load session → decode video and select frames at pose times → makescan-v1 dataset → Gaussian splat training from known poses (WebGPU) → orbit and walk viewer → tag large objects → export full and large/small layers.

Structure-from-motion in the browser is not needed, because ARKit provides the poses. See `schematic.md`.

## Verified

- Dinovi App Store listing and share page were read (2026-12-10). Listing: on-device 3DGS, camera-only mode for non-LiDAR phones, exports including mesh, PLY, and dataset ZIP; iOS 18+. Share page: Next.js viewer serving `scan.sog`.
- Web viewer end-to-end test passes all 10 checks in headless Chromium on the synthetic dataset (re-run 2026-12-10 during the review).
- Sandbox headless Chromium: WebCodecs `VideoDecoder.isConfigSupported` is true for H.264 (avc1.640028) and WebGPU is present, on `file://` and localhost pages; both are missing on `about:blank`. ffmpeg and ffprobe are installed, so synthetic H.264 sessions can be made.
- MP4 sample-entry offsets used in todo B2 (width at body offset 24, `avcC` at 78) checked on an ffmpeg-made file.
- Network: dinovi.app and apps.apple.com were added to the Default environment's allowlist on 2026-12-10.
- Part A1: synthetic session (120 frames, 960 × 720) gives h264, no B-frames, 120 frames, and barcode frame 37 reads `0000000000100101` (2026-12-10).
- Part A2: `check_session.py` passes the A1 zip with no FAIL or WARN (tracking 95.0% normal). A deleted line in poses.jsonl FAILs on index gap and frame count (2026-12-10).
- Sharpness on the synthetic data: the barcode dominates the measure. Without the barcode strip, sharp frame 50 scores 11.3 and blurred frame 91 scores 1.2 (2026-12-10).

## Unverified

- **±1 inch accuracy on phone-only ARKit captures.** Not measured. Deferred with scale and dimensions.
- **ARKit drift over an office-sized room** on XR or SE. The first capture tests this.
- **Frame-exact H.264 decoding** in the page: support is reported, but no decode has run yet (todo B3/B7).
- Brush: licence, dataset format, and whether it keeps metric scale (todo E1).
- ARKit plane classification on XR and SE 3rd gen in a real office (A12+ is documented as enough).
- Swift app: not written. It will be compiled by CI once C1b (the GitHub Actions iOS build) runs; until then nothing is compiled.
- Sideload chain on Windows (Sideloadly, free Apple ID, Developer Mode, Trust) on the XR or SE: not tried. C1d's hello app proves it.
- 7-day re-sign and free-account app ID limits in practice.
- iTunes File Sharing as the way to copy sessions to the PC.
- GitHub Actions macOS minutes available on the account (private repo, higher rate).
- WebGPU splat training speed on the discrete-GPU laptop.
- iPhone XR and SE ARKit behaviour with 1920 × 1440 at 30 fps video.
- Storage per session (video plus poses) on the phone and the laptop.
- Licence fit of any reused 3DGS code (the original is non-commercial).

## Next steps

1. Read the CI log for the iOS build on this branch. Fix every `error:` in one push. Check the Actions minutes first.
2. Jimmy: sideload the green build (`ios/SIDELOAD.md`) and run the C2 device checks.
3. C3 live feedback (after the C2 device checks pass), then D (first office capture) and E (Brush proof).
4. F (standalone viewer), then G (layers).
5. Splat-side risk found in A1/B5: the sparse cloud is thin. Only ids seen in two or more lines are kept, so the synthetic session gives 8 points. Check on Jimmy's first real capture.

## 2026-12-11: home screen and app screens (iOS)
- Added: home screen as the first screen (placeholder logo, one-paragraph description, buttons for Start a scan, Sessions, How a scan works, Help, Version history). Version 0.2.0 (build 2).
- Verified: mockup of the screens renders (`tools/app-screens.html`). Swift is compiled only by the GitHub iOS build, which is the check for this change.
- Not verified: anything on a phone. The logo is a placeholder. The sample run text says sizes are not yet checked against a tape measure.

## 2026-12-11: playback with pose overlay, and Photos save and delete (iOS, 0.3.0 build 3)
- Added: Play back with pose overlay (AVPlayer on capture.mp4, with the camera path map and per-frame numbers). Toggle to hide the overlay.
- Added: Save video to Photos (add-only permission). Delete from Photos asks for read and write permission first, then iOS confirms. The asset IDs are kept in photos.json in the session folder. The on-phone session is kept.
- Verified: nothing yet. The Swift compiles only in the GitHub iOS build. Device behaviour of the overlay and the Photos prompts is unverified.
- Open: the overlay's position numbers are from ARKit world space (metres from the start of the session), not checked against a tape measure.

## 2026-12-11: processing area (under construction)
- Added `processing/README.md` and `processing/index.html`: one place for the pipeline, what runs where (PC now, cloud later), status of each stage, and the output file names the viewer writes.
- Cloud processing is recorded as a future stage with open questions. No upload code exists, and none should be added until Jimmy decides.
- Verified: the output names were taken from `web/layers.js` and `web/viewer.js`. The status page was not rendered in a browser.

## 2026-12-11: research on other 3D capture apps
- Added `research/`: `README.md` (short answer), `apps.md` (12 references), `considerations.md` (8 upsides, 6 cautions), `sources.md`.
- Method: web search snippets and App Store listings. Full pages were not read. Vendor claims are marked as such.
- Most useful upsides: export in the common `transforms.json` layout, on-screen walk and light coaching, simple and complete scan modes, marking mirrors and windows, and a plan for drift.
- Open: whether the XR can run Scaniverse-style phone training (vendor says iPhone 12 or newer). Test on the phone before deciding.

## 2026-12-11: drift options and the shared tracker
- Added `research/drift-options.md`: 13 options in four groups (capture discipline, ARKit on the phone, physical markers, laptop pose graph), a suggested order, and a test plan. Items marked (verify) still need checking in Apple's or the tool's docs.
- Added `04 AI/Shimmy Splat Scan/tracker.md`: the note the iOS and processing streams use to pass items. It has 16 items, handoffs and a decision log. Read it first in each session.
- Note: `processing/`, `research/` and the iOS code are on this branch until PR #24 merges to `main`. Processing must not rely on them before then.

## 2026-12-11: photo burst mode and logo (0.4.0 build 4)
- Added photo burst mode (`PhotoRecorder.swift`, `CaptureController`): full-resolution stills from ARKit's high-resolution capture, each with its pose from the same frame. Taken only when the phone is steady and has moved 10 cm or turned about 10°. Spec 1.7.
- Video mode is unchanged. Playback is hidden for photo sessions.
- New logo in the app and the app icon (1024 PNG, opaque). The icon is rendered from HTML, not designed in an editor.
- Not possible: a fast shutter speed. ARKit controls exposure, so the app cannot set it. Sharpness depends on light and steadiness.
- Not built: the printed floor cards (drift option 6), and the laptop side of photo sessions (T-019).
- Unverified: the rate of ARKit high-resolution capture on the XR and SE, and the phone's heat during a burst.

## 2026-12-11: photo controls, countdown ring, dataset instructions
- Photo mode: time between photos (0.5 to 3 s), 3-2-1 countdown ring, Start, Pause or Resume, Finish. Build passed on the countdown commit.
- `docs/dataset-zip.md`: how to check a session, make the makescan-v1 dataset zip in the browser, and extract the frames. Written from the web page's real labels and warnings.
- Photo sessions are not read by the web page yet (T-019). The instructions say so.
