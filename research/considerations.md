# Considerations for our 3D capture

Each item has an **upside** (what it gains us), a **cost**, and where it would land in the project. Items marked **(vendor)** rest on a maker's own claim, so test them before relying on them. Sources are in `sources.md`.

## Upsides to build in

### 1. Make the export match the common format
- **Upside:** Other tools (Nerfstudio, Postshot, LichtFeld Studio, Brush) can open our captures without conversion. Splatcam's export is a zip with `transforms.json`, a PLY point cloud, and images, and it is already used by these tools.
- **Cost:** Small. Our `makescan-v1` dataset is already close to the nerfstudio layout. We would check the exact field names against the Nerfstudio loader.
- **Lands in:** `spec/makescan-session-v1.md` (dataset section) and the dataset writer in `web/`.

### 2. Coach the walk on screen
- **Upside:** Scaniverse tells people to walk, not orbit in place, and to use bright, even light (vendor). Our live feedback already shows coverage, so it can say the same in words.
- **Idea:** ARKit gives a light estimate per frame. A warning like "Too dark. Turn on a light" would be a cheap, useful addition.
- **Lands in:** `ios/MakeScan/Feedback/` (feedback panels) and the capture screen.

### 3. Offer a "simple" and a "complete" scan
- **Upside:** Matterport lets the user spend less time on floors and ceilings (simple) or cover the whole room (complete). For a whole office, this could save a lot of time.
- **Lands in:** the capture plan and the feedback thresholds (`CaptureController`).

### 4. Mark mirrors and windows
- **Upside:** Matterport asks the user to mark mirrors and windows after the scan, because they confuse the result. Mirrors also hurt our splat and the large layer (planes).
- **Idea:** A tag in the viewer, the same tool as the boxes, marks a region as "mirror" or "window". The planes and splat in that region are then ignored or flagged.
- **Lands in:** the viewer's box tool (step G, `web/layers.js`).

### 5. Plan for drift
- **Upside:** Polycam describes its poses as globally optimised, which makes them robust to drift (Nerfstudio docs). Our accuracy target (±1 inch) depends on this.
- **Idea:** A "return to the start" prompt, so the session closes a loop. The laptop can then correct drift from the start point. Check that the loop closes before processing. This needs the spec to keep the start pose.
- **Lands in:** the capture coaching (item 2) and the processing stage (`processing/README.md`, stage 3).

### 6. Edit before export
- **Upside:** KIRI Engine lets the user reposition, rotate and scale the scene before export (80.lv, vendor). This fixes the scale and the floor level, which we need for the ±1 inch check.
- **Lands in:** the viewer's scale check and the export step (`web/layers.js`).

### 7. Keep it private
- **Upside:** Scaniverse processes on the phone and keeps models private until shared (vendor). Our design already sends nothing to a server. That is a clear selling point, and a reason to keep the processing on the PC.
- **Lands in:** `CLAUDE.md` rules, and the processing area.

### 8. Support a second export for architecture
- **Upside:** SplatKing exports a COLMAP model with poses, images and sparse points (release notes). Some architecture or photogrammetry tools read COLMAP, so this widens the audience.
- **Cost:** Medium. Only worth doing when someone needs it.
- **Lands in:** `processing/README.md`, stage 8 (architecture formats).

## Cautions

### A. Phone-side training may not reach our XR
- Scaniverse says only iPhone 12 or newer can capture and post splats (vendor). Our XR is an A12 phone and may be excluded. Plan for the laptop, as now.

### B. LiDAR-only features are out of reach
- RoomPlan and Splatcam depend on LiDAR (per Apple and the listing). Our phones have none. Do not plan features that need them. The schematic already says the same.

### C. Licence
- The original 3D Gaussian Splatting code is non-commercial (`schematic.md`, "Risks"). Check the licence of any trainer or viewer code before reusing it. Brush and Spark were chosen with this in mind.

### D. Cost and access
- Matterport needs a subscription before processing (reviewer report). Postshot's free build may not export `.ply` (a university guide, March 2026). If we use a trainer that is free only in part, the export we need may be paid. Check the tier before choosing.

### E. Reviews are mixed on cloud tools
- Luma reviewers report crashes during scanning and slow processing (App Store reviews). A local, PC-based pipeline avoids this, but it is slower to set up.

### F. Vendor claims are not tested
- Everything in `apps.md` is from listings and snippets. Before a design choice depends on a claim, test it on our phone, or read the maker's technical documentation.

## What to decide next

1. Confirm the export format (item 1) before writing more dataset code.
2. Test the XR against Scaniverse's splat requirement (cheap: install and try), before deciding phone-side training is out.
3. Add item 2 (light and walk coaching) to the next feedback round, since it needs no new hardware.
