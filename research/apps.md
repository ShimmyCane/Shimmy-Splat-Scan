# Reference apps and tools

One entry per reference. "(vendor)" marks a claim from the maker's own listing or page. Sources are in `sources.md`.

Columns used in the table: **Capture** (phone-only or needs LiDAR), **Where it processes**, **Output**, **Our takeaway**.

| Reference | Capture | Where it processes | Output | Our takeaway |
|---|---|---|---|---|
| Scaniverse (Niantic Spatial) | Walk-around video; splats need iPhone 12 or newer (vendor) | On the phone, offline (vendor) | SPZ and other formats; splats and meshes | Coaching for walking and light. Phone-side training is possible, but XR may not qualify (see below). |
| Polycam | Camera-only Object Mode and AI spatial capture on iPhone 13 or newer (vendor); LiDAR for floor plans | Cloud | Meshes and splats; ARKit-based poses, globally optimised | Pose smoothing against drift. Floor plans need LiDAR, so we can't copy them. |
| Splatcam | Needs LiDAR (iPhone 12 Pro or later, vendor) | Training on a separate PC (vendor) | Zip with `transforms.json`, a PLY point cloud, and images | The closest match to our export. Shows the format works in practice. |
| Luma 3D Capture | Camera-only, iPhone 11 or newer (vendor) | Cloud | NeRFs and splats for Unreal, Unity and others | Export to game engines is a use we don't have. Reviews mention crashes and slow processing. |
| KIRI Engine | 3DGS from a short video; the name says LiDAR but the listing says camera quality is close (vendor) | Phone or cloud, not confirmed | Splat and mesh; reposition and scale before export | Editing the scene before export (move, rotate, scale) is a useful step. Not independently tested. |
| Matterport (Capture app) | Works without LiDAR, but LiDAR or ultra-wide is preferred (vendor) | Cloud, subscription (reviewer report) | Interactive tours | "Simple" and "complete" scan modes, and marking mirrors and windows. A subscription is a barrier. |
| Apple RoomPlan | Needs LiDAR (per Apple's docs; verify) | On the device | USDZ with walls and furniture; export is one way | Structured rooms (walls, doors, furniture). Probably needs LiDAR, so it doesn't fit the XR or SE. |
| Apple Object Capture | Photos on a Mac or PC | On the device or PC | Mesh | Good reference for photogrammetry. Not a splat tool. |
| NeRFCapture | ARKit poses, free iOS app (vendor) | Offline save, or stream to a NeRF trainer | Images and poses for NeRF tools | A free ARKit pose capture close to our design. Good for a spike. |
| Record3D | ARKit poses; Nerfstudio trains from it directly (Nerfstudio docs) | Offline | Nerfstudio-compatible data | Shows that ARKit poses work with a standard trainer. Needs iPhone 12 Pro for depth. |
| Splat3D Swift SDK | Records ARKit poses and sends them to a hosted API (vendor) | Cloud | Splats | An SDK to borrow the capture side from, if we don't want to write it. Hosted, so not private. |
| SplatKing | LiDAR capture, COLMAP export (release notes) | Phone | COLMAP model with poses, images and sparse points | A second export format that our dataset could also support. |
| Dinovi | Camera-only mode for non-LiDAR phones (listing) | On the phone (iOS 18 or later) | GLB, OBJ, USDZ, PLY, dataset zip; web viewer with `scan.sog` | Already in `schematic.md`. A reference for output and sharing. |
| Brush | Not a capture app: trainer on the PC | PC, WebGPU (not CUDA) | Splat `.ply` | Our first trainer. Runs on NVIDIA and other GPUs. |
| Postshot (Jawset) | Not a capture app: desktop trainer | PC, Windows and Apple silicon Mac | Splat `.ply` | A second trainer for comparison. A source says the free build can't export `.ply` (March 2026). |

## What the references say about phone hardware

- Scaniverse says only iPhone 12 or newer can capture and post splats (vendor). Our XR is an A12 phone, and the SE 3rd gen is A15. So the XR may be excluded from phone-side splats even though it can record. Check this before counting on phone training.
- Matterport and Luma both say camera-only capture works from around iPhone 11 (Luma) or with ultra-wide preferred (Matterport). Our XR and SE sit in that range.
- RoomPlan and Splatcam depend on LiDAR. Our phones have none, so these are references only.

## Takeaways by theme

- **Capture coaching:** Scaniverse (walk, don't spin in place, bright even light), Matterport (simple and complete scans, mirrors and windows).
- **Export format:** Splatcam, Record3D, NeRFCapture, Polycam (`transforms.json` with poses, images, a point cloud).
- **Privacy and cost:** Scaniverse and Dinovi process on the phone. Polycam, Luma and Matterport send captures to the cloud, and Matterport needs a subscription.
- **Drift:** Polycam's globally optimised poses (Nerfstudio docs).
- **Trainers:** Brush (WebGPU, NVIDIA and others), Postshot (Windows and Apple silicon), Nerfstudio (`transforms.json` loader).
