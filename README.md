# Shimmy Splat Scan

Record a room on an iPhone (XR or SE, no LiDAR) with ARKit. Process the recording on a Windows laptop in the browser, train a splat, and view the room in two layers: large (at least 3 ft by 3 ft) and small. Nothing is uploaded, except improvement notes you choose to send.

Live: https://shimmycane.github.io/Shimmy-Splat-Scan/ (after GitHub Pages is turned on).

Start with `index.html`, or read `web/instructions.html` for the steps.

## Status

- Built and tested on synthetic data: the intake page (video and burst sessions), the viewer, the settings and notes, printed cards with walk alignment, and splat cleanup.
- Not yet done: a real recording from the phone, a real trained splat, and a check against a tape measure. The target is plus or minus one inch, and no size from this tool has been checked yet.

## Layout

- `index.html`: the entry page. `web/`: the pages (intake, viewer, instructions) and their scripts. `tools/`: the session checker, synthetic data, the card tools and graphical scale sheet, the alignment, the splat cleanup. `tests/`: the browser and script checks. `spec/`: the file formats. `docs/`: the guides. `ios/`: the phone app's sideload guide (the app is built by `.github/workflows/ios-build.yml` in this repo). `processing/`: the pipeline overview. `ai/`: the AI notes (brief, lessons, tracker).
- `schematic.md`: the design, the decisions and the milestones. `todo.md`: the build plan.

## Tests

Each check is run from the repo root: `python3 tests/markers-check.py`, `python3 tests/alignment-check.py`, `python3 tests/splat-cull-check.py`, `node tests/settings.test.cjs`, `node tests/pages.test.cjs <out>`. The browser tests for the intake and the viewer are listed in `CLAUDE.md`.

Graduated from `ShimmyCane/ShimmyAI` (folder `03 Projects/Shimmy Splat Scan`) on 2026-12-11. History before that date is in that repo.
