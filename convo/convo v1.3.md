# Make 3D Scan — Convo v1.3

Follows v1.0, v1.1 and v1.2 (not edited). New requirement from Jimmy, with the defaults I'd recommend. Please confirm or change each one.

## Requirement (as stated)

> I want on-device processing with ability to save the video and the pose info for later processing on a larger platform (such as static website that can rely on heavier laptop capabilities).

## What this means

Two stages, with the raw recording as the source of truth:

1. **On the iPhone (XR or SE):**
   - Records a **video** and a **pose stream** (camera position and direction for every frame, from ARKit).
   - Does the light processing itself: live feedback (feature points, coverage, tracking), and a **sparse 3D point cloud** built from ARKit's feature points, with metric scale.
   - Saves a **session folder** (video, poses, device info, and the sparse cloud) and lets you share it (Files, AirDrop, iCloud Drive).
2. **On the laptop (static website, no upload):**
   - Loads the session. Pulls frames out of the video at the pose times.
   - Trains the Gaussian splat and builds the viewer, layers and export.
   - Heavy work (dense splat training) happens here, not on the phone.

Dense splat training on the phone is **not** in the plan. The XR and SE are older chips, and training would be slow and hot. It can be revisited later as an optional stretch.

## Recommended defaults

| Item | Default | Why |
|---|---|---|
| Video codec | **H.264 MP4** | Chrome and Edge decode it on laptops; HEVC is less reliable in browsers. |
| Video size | **1920 × 1440** (the ARKit camera image), **30 fps** | Enough detail for splats; keeps file size manageable. |
| Video size on disk | About **10–20 MB per minute** | Estimate; to be measured on the device. |
| Pose stream | **One pose per video frame** (camera-to-world, metres, tracking state, timestamp), plus the intrinsics once per session | Each video frame has its exact pose, so no interpolation is needed. |
| On-device output | **Sparse point cloud** (`sparse_points.ply`) from ARKit feature points, with the camera path | Real metric points on the phone, cheap to make. |
| Where it's saved | **Session folder** in the app's Documents, shared as a zip | Visible in the Files app; you choose where to keep it. |
| Keyframes | **Not saved on the phone.** Extracted later from the video by the laptop page | The video is the archive; keyframes can be re-extracted with different settings. |

## Session folder (proposed)

```
session-<timestamp>/
  session.json       device model, iOS version, start time, image size, fps,
                     intrinsics, ARKit config, format version ("makescan-session-v1")
  capture.mp4        H.264 video from the camera image
  poses.jsonl        one line per video frame:
                     {"t": seconds from start, "frame": n, "transform": [16 numbers, row-major camera-to-world],
                      "tracking": "normal" | "limited:<reason>"}
  sparse_points.ply  optional, on-device sparse cloud (x, y, z, colour, observation count)
```

The laptop page turns a session into the `makescan-v1` format (keyframe JPEGs and `transforms.json`) before training, so the training and viewer code stays the same.

## Open questions

1. **Scope check:** is that split right, with the phone doing feedback and the sparse cloud, and the laptop doing the dense splat? (Recommended: yes.)
2. **Video quality:** is 1920 × 1440 at 30 fps good, or do you want a higher setting? A higher setting gives sharper splats but larger files and slower laptop decoding.
3. **Laptop:** what laptop will run the website, and which browser? Chrome or Edge on a laptop with a discrete GPU is the best case for WebGPU. A laptop with only integrated graphics will train much more slowly.
4. **Keep the raw session forever?** Each room may be a few hundred MB across video and poses. Should old sessions be deleted after they're processed, or kept?
5. **Sparse cloud:** is the on-device sparse cloud useful enough to keep, or should the phone skip it to save battery?
