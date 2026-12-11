# Spec: makescan-session-v1 (phone output) and makescan-v1 (laptop dataset)

Status: draft 2026-12-10, from the project review. This file is the contract between the iPhone app (`ios/`) and the laptop page (`web/`). If code and this file disagree, fix the code or update this file in the same commit. Jimmy's answers to the v1.5 questions are in `convo/convo v1.6.md`: points and planes are both written, autofocus is on, and out-of-focus frames are rejected. Build setup (`convo/convo v1.7.md`): Jimmy has a Windows PC only; the app is compiled by GitHub Actions and sideloaded (section 4). "Laptop" below means that Windows PC.

## 1. Session folder (written by the phone)

```
session-YYYYMMDD-HHMMSS/
  session.json     required. Written at start, rewritten at stop.
  capture.mp4      required. H.264, no B-frames, sensor orientation.
  poses.jsonl      required. One line per frame written to capture.mp4.
  planes.json      required. ARKit plane anchors at stop.
  points.jsonl     required. ARKit raw feature points, every 10th frame.
  photos.json      optional. Written when the video is saved to Photos: {"local_ids": ["..."]}. The laptop ignores it.
```

The folder name uses local time. Shared as a zip of the folder (the folder itself is the top entry), or copied as a folder. On Windows the usual route is iTunes (or the Apple Devices app) → the iPhone → File Sharing → Shimmy Splat Scan; the app enables this with `UIFileSharingEnabled`. Sessions are saved on the PC outside the repo.

### 1.1 session.json

```json
{
  "format": "makescan-session-v1",
  "app_version": "0.1.0",
  "device": { "model": "iPhone11,8", "ios": "18.1" },
  "started_at": "2026-12-11T14:03:22Z",
  "stopped_at": "2026-12-11T14:04:03Z",
  "ended_reason": "user",
  "video": {
    "file": "capture.mp4", "codec": "h264",
    "width": 1920, "height": 1440,
    "fps_written": 30, "arkit_fps": 60, "frame_stride": 2
  },
  "arkit": {
    "config": "ARWorldTrackingConfiguration",
    "world_alignment": "gravity",
    "plane_detection": ["horizontal", "vertical"],
    "autofocus": true
  },
  "camera_convention": "arkit",
  "frames_written": 1230,
  "frames_dropped": 4,
  "duration_s": 41.0,
  "thermal_max": "fair",
  "files": { "poses": "poses.jsonl", "planes": "planes.json", "points": "points.jsonl" }
}
```

- `ended_reason`: `"user"`, `"interrupted"` (app sent to background or a call arrived), `"thermal"` (stopped at critical heat) or `"error"`. At start the phone writes the file with `"stopped_at": null` and `"ended_reason": null`. If the laptop reads `null`, the recording did not finish cleanly. Load it anyway and show a warning.
- `device.model` is the `utsname.machine` string (for example `iPhone11,8` = XR, `iPhone14,6` = SE 3rd gen).
- `frame_stride`: ARKit delivers frames at `arkit_fps`. The phone writes every `frame_stride`-th frame, so `fps_written = arkit_fps / frame_stride`.
- `camera_convention: "arkit"` means: camera looks down −Z, +Y is up in the image, +X is right in the image, in **sensor (landscape) orientation**, the same as `ARFrame.capturedImage`. This is also the OpenGL and nerfstudio convention.
- World frame: ARKit world, gravity-aligned, +Y up, metres. The origin is where the session started.

### 1.2 capture.mp4

- H.264 High profile, 4:2:0, `width × height` from session.json (1920 × 1440 on XR and SE).
- **No B-frames** (`AVVideoAllowFrameReorderingKey = false`). So decode order = presentation order = frame index `i`.
- Key frame at least every 30 frames (`AVVideoMaxKeyFrameIntervalKey = 30`). This lets the laptop seek.
- No rotation transform. The image is stored exactly as the sensor delivers it (landscape), even if the phone was held upright.
- No audio track.
- Presentation time of frame `i` = `pts` in its poses.jsonl line, with a timescale of 90000.

### 1.3 poses.jsonl

One JSON object per line, one line per frame that was **successfully appended** to capture.mp4, in order. A frame the encoder dropped gets no line. Example (one line):

```json
{"i":0,"pts":0.0,"t":53211.408315,"T":[0.99,0.01,-0.12,0.31,0.0,1.0,0.02,1.42,0.12,-0.02,0.99,0.87,0,0,0,1],"K":[1596.2,1596.2,958.7,721.3],"track":"normal","reason":null}
```

| Key | Meaning |
|---|---|
| `i` | Frame index in capture.mp4, starting at 0, no gaps. |
| `pts` | Presentation time in the video, seconds, `t − t_first`. |
| `t` | `ARFrame.timestamp` (seconds since the phone booted). |
| `T` | Camera-to-world matrix, 16 numbers, **row-major**, metres. Built from `frame.camera.transform` (see 1.6). |
| `K` | `[fx, fy, cx, cy]` in pixels of the full video frame, from `frame.camera.intrinsics`. Recorded per frame because autofocus changes it slightly. |
| `track` | `"normal"`, `"limited"` or `"notAvailable"`. |
| `reason` | When limited: `"initializing"`, `"excessiveMotion"`, `"insufficientFeatures"` or `"relocalizing"`. Otherwise `null`. |

Numbers: write matrix values with at least 6 decimals and `t` with 6 decimals.

### 1.4 planes.json

Written once at stop from `session.currentFrame.anchors`, keeping only `ARPlaneAnchor`s.

```json
{ "planes": [
  { "id": "UUID", "alignment": "vertical", "classification": "wall",
    "T": [16 numbers, row-major plane-to-world],
    "center": [x, y, z], "extent": [width, length],
    "boundary": [[x, z], [x, z], ...] }
] }
```

- `classification`: `wall`, `floor`, `ceiling`, `table`, `seat`, `door`, `window` or `none`. Plane classification needs an A12 chip or later (XR and SE 3rd gen qualify) and no LiDAR. If `ARPlaneAnchor.isClassificationSupported` is false, write `"none"`.
- `center` and `boundary` are in the plane's local frame (plane lies in local x–z). `extent` comes from `planeExtent.width` and `.height` (iOS 16+).
- Use: walls, floors and ceilings go to the **large** layer automatically.

### 1.5 points.jsonl

Written (v1.6 answer 1). The phone only logs what ARKit already has; it builds no point cloud. Every 10th written frame (`i % 10 == 0`), one line `{"i": frame index, "ids": [UInt64 as strings], "xyz": [x0,y0,z0, x1,...]}` from `frame.rawFeaturePoints` (world coordinates, metres). Skip the line if `rawFeaturePoints` is nil. A session from an older app version may lack this file; the laptop must still load it. The laptop merges points by id (average position) and writes `sparse.ply` for splat start-up. By default a point must appear in at least two lines. The intake page has a "Point cleanup" dropdown (Jimmy, 2026-12-11: answer to v1.8 question 1): drop points seen only once (default), keep them, drop points seen fewer than 3 times, or write no sparse points. The choice only changes `sparse.ply`; `points.jsonl` is never altered.

### 1.6 Matrix and intrinsics conversion (Swift)

ARKit's `simd_float4x4` is **column-major**: `m.columns.c[r]` is row `r`, column `c`.

```swift
func rowMajor(_ m: simd_float4x4) -> [Float] {
    let c = [m.columns.0, m.columns.1, m.columns.2, m.columns.3]
    var out: [Float] = []
    for r in 0..<4 { for col in 0..<4 { out.append(c[col][r]) } }
    return out
}
// Intrinsics (simd_float3x3, column-major):
// fx = K.columns.0.x, fy = K.columns.1.y, cx = K.columns.2.x, cy = K.columns.2.y
```

Check: in the row-major list, entries 3, 7 and 11 are the camera position (x, y, z), and entries 12–15 are `0, 0, 0, 1`.

### 1.7 Photo session (version 0.4.0)

A photo scan is a burst of full-resolution stills, not a video. Its folder:

```
session-YYYYMMDD-HHMMSS/
  session.json     "mode": "photos". Written at start, rewritten at stop.
  images/          NNNN.jpg, one full-resolution JPEG per photo, sensor orientation, quality 0.9.
  poses.jsonl      one line per photo, same fields as 1.3, plus "file": "images/NNNN.jpg".
  photos.json      optional, as in 1.1 (Photos link).
```

- The picture and its pose come from the same ARFrame (ARKit high-resolution capture), so no time matching is needed. `pts` is the frame time minus the first photo's time.
- A photo is taken when the chosen gap has passed (1.0 to 3.0 s in 0.1 s steps), the phone is not moving fast (under 0.3 m/s and about 57° a second), and it has moved at least 0.10 m or turned about 10° since the last photo. In Steady mode, the gap is replaced by the phone's accelerometer and gyro being still for 0.3 s. A Manual photo or the volume-up key takes a photo whatever the timing.
- There is no capture.mp4, planes.json or points.jsonl in this version. The laptop must not expect them.
- Shutter speed is not set by the app. ARKit controls the camera exposure, so sharpness depends on the light.

## 2. Frame selection (laptop)

Applied to poses.jsonl to choose keyframes. Defaults, adjustable on the page:

1. Drop frames whose `track` is not `"normal"`.
2. Drop the 15 frames (0.5 s at 30 fps) after any frame that was `limited` with reason `relocalizing`, because poses can jump after relocalization.
2a. **Drop out-of-focus frames** (v1.6 answer 5). Measure sharpness (step 4's measure) on every 5th usable frame, take the median, and reject any frame whose sharpness is below **0.5 × that median**. Frames scored later in step 4 use the same cut-off. If more than 40% of frames are rejected, keep the cut-off but show a warning: "Many frames are blurry. Move more slowly or add light."
3. Walk the remaining frames in order. A frame is a **candidate** when the camera has moved at least **0.10 m** or turned at least **10°** since the last keyframe. The first usable frame is always a keyframe.
4. For each candidate, look at frames `i−3 … i+3` (usable ones only) and keep the **sharpest**: the highest variance of the Laplacian on a 480 × 360 grey copy.
5. Cap at **300** keyframes. If there are more, raise the movement thresholds by 25% and repeat.

Rotation angle between two camera-to-world matrices A and B: `acos(clamp((trace(Ra^T · Rb) − 1) / 2, −1, 1))`, where `R` is the top-left 3 × 3.

## 3. Dataset makescan-v1 (written by the laptop)

```
dataset/
  transforms.json
  images/0000.jpg ...      selected keyframes, JPEG quality 92
  sparse.ply               from points.jsonl (omitted if the session has none)
```

```json
{
  "format": "makescan-v1",
  "camera_convention": "arkit",
  "camera_model": "OPENCV",
  "source_session": "session-20261211-140322",
  "w": 1920, "h": 1440,
  "ply_file_path": "sparse.ply",
  "frames": [
    { "file_path": "images/0000.jpg", "transform_matrix": [[4 numbers],[...],[...],[0,0,0,1]],
      "fl_x": 1596.2, "fl_y": 1596.2, "cx": 958.7, "cy": 721.3, "w": 1920, "h": 1440,
      "timestamp": 12.4, "source_frame": 372 }
  ]
}
```

- `transform_matrix` is the 4 × 4 nested-array form of `T` (row r = `T[4r .. 4r+3]`).
- `camera_model`, `w`, `h`, `fl_x`, `fl_y`, `cx`, `cy`, `file_path`, `transform_matrix` and `ply_file_path` are nerfstudio keys, so nerfstudio-style trainers (for example Brush or nerfstudio splatfacto) can read the folder. Omit `ply_file_path` when there is no sparse.ply.
- **Downscaling** for training by factor `s` (for example 0.5): image size `round(w·s) × round(h·s)`, and `fl_x·s`, `fl_y·s`, `(cx + 0.5)·s − 0.5`, `(cy + 0.5)·s − 0.5`.
- Older viewer fields `depth_file_path`, `depth_w`, `depth_h` stay optional for LiDAR captures later.

## 4. App packaging (phone side)

The values the XcodeGen spec (`ios/project.yml`, todo C1a) and the build workflow (todo C1b) must use. Change them here first.

| Item | Value |
|---|---|
| Product and scheme name | `MakeScan` |
| Display name | `Shimmy Splat Scan` |
| Bundle id | `com.shimmy.makescan` (Sideloadly may rewrite it; the app must not depend on it) |
| Deployment target | iOS 17.0, iPhone only (`TARGETED_DEVICE_FAMILY = 1`), portrait only |
| `NSCameraUsageDescription` | "Shimmy Splat Scan uses the camera to record the room." |
| `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace` | `YES` (sessions visible in iTunes File Sharing and the Files app) |
| `UIRequiredDeviceCapabilities` | `[arkit]` |
| Version | `MARKETING_VERSION` = `app_version` in session.json (start at `0.1.0`) |
| Build output | unsigned `MakeScan-unsigned.ipa` (`Payload/MakeScan.app`), GitHub Actions artifact `MakeScan-unsigned`, kept 14 days |
| Signing | none in CI; Sideloadly signs on Jimmy's PC with a free Apple ID (valid 7 days). No certificates, Apple ID or secrets in the repo |
| Session storage on the phone | `Documents/Sessions/session-YYYYMMDD-HHMMSS/`; zips for sharing in `Documents/Exports/` |
