# Shimmy Splat Scan — Claude Code guide

This repo stands alone. Its AI notes are in `ai/`. Rules that apply to the whole repo are in the Rules section below.

Purpose: record a room on an iPhone XR or SE (no LiDAR) with ARKit (video plus per-frame poses), then process and view it in a static, client-side web page on a laptop. Output: a navigable 3D result in two layers, large (≥ 3 ft × 3 ft) and small.

- Design: `schematic.md` (read first).
- Build plan: `todo.md` (work top to bottom; tick only after the check has run). File formats: `spec/makescan-session-v1.md` (the contract between phone and page).
- Questions and answers: `convo/`. Latest is `convo v1.10.md` (graphical scale replaces the dots; the .ipa question). Before it: `convo v1.9.md` (answers to v1.8, graduation). Earlier: `convo v1.8.md` (what existed then, three questions), `convo v1.7.md` (Windows-only build setup). Never edit an old convo; start a new version.
- AI notes: `ai/brief.md` and `ai/lessons.md`. The shared note between the iOS and processing streams is `ai/tracker.md`: read it first.
- Research: `research/README.md` (other 3D capture apps and tools, what they do, and upsides for this project; sources in `research/sources.md`).
- Processing overview (under construction): `processing/README.md` and `processing/index.html`. Processing runs on the PC now; cloud is future.
- Layout: `web/` (static viewer, no build step), `ios/` (Swift app and XcodeGen spec, compiled by CI; to be built), `tools/` (synthetic data generators, session checker, `app-screens.html` mockup of the app screens), `spec/` (file formats), `docs/` (step-by-step guides for Jimmy), `research/` (other capture apps and tools; `research/splat/` has public splat projects and the checks they suggest), `tests/` (headless-browser end-to-end test).
- Run the viewer: open `web/index.html` in Chrome or Edge. Load a session zip (phone) or a dataset zip (depth, older).
- Tests (sandbox, no phone):
  - `python3 tools/make_test_session.py <dir>` makes a synthetic phone session. `python3 tools/check_session.py <zip>` checks one.
  - `node tests/mp4.test.cjs <capture.mp4>`, `node tests/select.test.cjs <poses.jsonl>`, `node tests/dataset-zip.test.cjs <session.zip> <out>`.
  - `node tests/run-session-e2e.cjs <session.zip> <out>` (session mode in headless Chromium, 17 checks).
  - `python3 tools/make_test_dataset.py <dir> 12` then `node tests/run-e2e.cjs <zip> <out>` (dataset mode, 10 checks).
  - COLMAP for LichtFeld: `python3 tools/makescan_to_colmap.py <dataset zip> <out>`, then `python3 tests/colmap-check.py <out> <dataset zip>` (poses and pixels; uses pycolmap if installed).
  - Photo session (burst mode): `python3 tools/make_test_photos.py <dir>` then `node tests/run-photo-session-e2e.cjs <zip> <out>` (15 checks).
  - Printed marker cards, graphical scale sheet and scale check: `python3 tests/markers-check.py` (see `tools/markers/README.md`).
  - Lining up walks by the cards: `python3 tests/alignment-check.py` (two synthetic walks with the scale sheet; about 30 s).
  - Splat cleanup (culls bad splats; never changes the original): `python3 tests/splat-cull-check.py` (10 checks). Run `python3 tools/splat_cull.py <in.ply> <out.ply> --planes planes.json --report report.json`.
  - Web pages: `node tests/settings.test.cjs` (units and eye height) and `node tests/pages.test.cjs <out>` (page links, settings drawer, notes, 19 checks).
- iOS: CI builds the app. The workflow is `.github/workflows/ios-build.yml`. How to install it: `ios/SIDELOAD.md`.

Rules:
- Keep everything client-side. Never add an upload to a server, and never add secret keys. One exception, approved by Jimmy on 2026-12-11: improvement notes may be saved to a Supabase notes table (`web/config.js`). The Supabase publishable (anon) key and project URL are meant to be public and may be committed (Jimmy, 2026-12-11). A secret, service-role or other private key must never be committed: flag it at once if one appears. Captures, sessions, datasets and layers are never sent.
- Do not commit real captures of rooms, clients or people. Use synthetic or small test clips.
- Accuracy target is ±1 inch. Do not claim a measurement is accurate until it has been checked against a tape measure on a known object.
- The phone has no LiDAR. Do not build features that depend on depth or a live mesh without marking them as future.
- Verify iOS code with the GitHub Actions iOS build (`.github/workflows/ios-build.yml`). A green build means it compiles; device behaviour is still unverified until Jimmy runs it. Jimmy has no Mac: the app is sideloaded from Windows (`ios/SIDELOAD.md`).
- Never put signing certificates, an Apple ID or any secret in the repo or the workflow.

## How to talk with me (architecture work only)
I am a practicing architect. For architecture work here, speak as a peer, briefly.
- Precise, not pretentious. No academic or showy jargon; don't explain basics.
- In schematic design, abstract language helps (spine, hinge, anchor, gradient,
  compress and release). Get exact as the work moves into detail.
- My meaning of a term wins over the industry one. If a term's meaning is unclear,
  ask once what I mean, then use it my way.
- Say program (requirements), design option (branch), review set (draft PR),
  issue (merge or deploy), revision (change after issue), punch item (small fix),
  RFI (a question for me), close out (wrap up).
- Keep real names for commands, files and code. Before a hard-to-undo step,
  say both: "Issue it (merge the pull request)".
- When I use a programmer's word, give the architect's term once and carry on.
- On building code questions, say what you could not verify.
