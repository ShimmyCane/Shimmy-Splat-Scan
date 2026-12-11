# Research: how other 3D capture apps approach it

Started 2026-12-11. Purpose: see how existing capture apps and tools design capture, processing and output, and pull out ideas for our own customised 3D capture (iPhone XR or SE, no LiDAR, processing on the Windows PC).

## Files

- `apps.md`: one entry per reference. What it captures, where it processes, what it exports, and what its listing claims.
- `drift-options.md`: ways to reduce drift without LiDAR (capture, ARKit, physical markers, laptop pose graph), with a suggested order and a test plan.
- `considerations.md`: the upsides and cautions for our project, each linked to the part of the project it would change.
- `sources.md`: every link used, and how much was verified.
- `splat/`: public splat projects (3D Gaussian Splatting, gsplat, 2DGS, Gaussian Opacity Fields, OpenSplat, Brush, GaussianSplats3D): how they train, their licences, mesh methods, and the checks they suggest. Start at `splat/README.md`.

## How this was done, and its limits

- Based on App Store listings, vendor pages, and search snippets. Full pages were not read.
- Claims marked **(vendor)** are what the maker says. Nothing here has been tested by us.
- Apps change quickly. Recheck the listing before a decision depends on it.

## Short answer

1. **Nobody offers what we want exactly.** Most apps either train on the phone (Scaniverse, Luma, Dinovi) or send the capture to the cloud (Polycam, Matterport, Luma). Our route, record on the phone and process on a PC we own, is less common, which is a privacy upside.
2. **The common export is a folder of images, camera poses in `transforms.json`, and a point cloud `.ply`.** Splatcam, Record3D, Polycam and NeRFCapture all use something close to it. Our `makescan-v1` dataset is already close. Matching it exactly is cheap and lets other tools open our captures.
3. **Good capture is coached.** Scaniverse tells you to walk, not orbit in place, and to use even light. Matterport offers a "simple" and a "complete" scan, and asks you to mark mirrors and windows. We have none of this yet, and it is a cheap upside.
4. **Drift is the known weak point.** Polycam says its poses are globally optimised, which makes them robust to drift, where raw ARKit poses drift. Our 1-inch target depends on this, so it needs a plan (see `considerations.md`).
5. **The main risks are licence and cost.** The original 3D Gaussian Splatting code is non-commercial (`schematic.md`). Several tools sell subscriptions or limit free exports.
