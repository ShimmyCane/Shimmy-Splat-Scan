# Processing (under construction)

Status: **under construction**, started 2026-12-11. Nothing here runs by itself yet. The working pieces live in `web/` (the laptop page) and `tools/` (the PC session checker). This folder records the whole pipeline in one place: what runs where, what is built, and what is still to do.

## Where it runs

| Stage | Now (2026-12) | Later |
|---|---|---|
| Capture (phone) | iPhone app, on-device | same |
| Session check | Windows PC, `tools/check_session.py` | same |
| Processing (frames, dataset, splat, layers, export) | Windows PC, the static page in `web/` | cloud job, once Jimmy decides (see below) |
| Explore the result | `web/viewer.html`, opened in Chrome or Edge | same, possibly hosted |
| Architecture formats (DXF, etc.) | not started | chosen later |

No capture is uploaded anywhere. A cloud step needs a separate decision: what is uploaded, who can see it, and where it is stored.

## Stages

1. **Capture.** The phone writes a session folder: `capture.mp4`, `poses.jsonl`, `points.jsonl`, `planes.json`, `session.json`, and optionally `photos.json`. Spec: `spec/makescan-session-v1.md`. Status: built (app 0.3.0), not run on a phone.
2. **Session check.** `tools/check_session.py` reads a session zip and prints PASS, WARN or FAIL. Status: built, tested on a synthetic session. Not yet on a real capture.
3. **Keyframes and dataset.** The page reads the video frame by frame, picks sharp keyframes, and writes a `makescan-v1` dataset (JPEG plus `transforms.json`). Spec section 2 and 3. Status: built in `web/` (session mode), 17 headless-browser checks pass. Not yet on the PC.
4. **Splat training.** First proof: Brush, an existing trainer, run by hand on the PC (guide in `docs/brush-proof.md`). Later: trainer inside the page. Status: guide written, not run (needs a discrete GPU).
5. **Viewer and layers.** Orbit and walk, the camera path, planes, scale check, draggable boxes, large and small layers. Status: built in `web/viewer.html`, tested in headless Chromium. Not yet on the PC.
6. **Export.** Output files, listed below. Status: layer export built and tested headless.
7. **Cloud processing.** Under construction. Same steps as 3 to 6, run on a server. Open questions for Jimmy: where it runs, who can see the data, what gets uploaded, and what it costs. Not started. No code sends a capture to a server.
8. **Architecture formats.** DXF or others, chosen once the viewer output is proven. Not started.

## Output files (stage 6)

Written by the viewer's layer export, into `make-scan-layers.zip`:

| File | What it is |
|---|---|
| `scan_full.ply` | Splat, all of the room (for splat viewers) |
| `scan_large.ply` | Splat, large layer (at least 3 ft × 3 ft: walls, floors, ceilings, big furniture) |
| `scan_small.ply` | Splat, small layer (everything else) |
| `points_large.ply` | Coloured point cloud, large layer (Rhino, CloudCompare, Blender) |
| `points_small.ply` | Coloured point cloud, small layer |
| `layers.obj` | Planes and tagged boxes, as group `large` |
| `layers.json` | Which splats and points are in each layer, and the settings used |

Splats stay in `.ply` because OBJ and glTF cannot carry them for architecture programs. See `schematic.md`, "Layers and export".

## Where results are kept

Keep results on the PC, outside the repo, for example `Documents\MakeScan\results\<session name>\`. Real captures and results must not go into git (see `CLAUDE.md`).

## Reference

Dinovi (an App Store app) shows one way to output a scan: a `.sog` file in a browser viewer, and a dataset zip. Used as a reference only, not as code (`schematic.md`, "Reference: Dinovi").

## Next steps

1. Run the session check on the first real capture (device checks, `ios/SIDELOAD.md`).
2. Run stages 3 to 6 on that capture on the PC, and write what happened into `convo/`.
3. Decide the cloud questions in stage 7 before any upload code is written.
