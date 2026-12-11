#!/usr/bin/env python3
"""Make a synthetic phone session (spec makescan-session-v1) with known answers.

No iPhone needed. The room, camera path and intrinsics come from
make_test_dataset.py, so the answers are known exactly.

Usage:
    python3 make_test_session.py <out_dir> [--frames 120] [--w 960] [--h 720]

Writes:
    <out_dir>/session-20261210-120000/   session.json, capture.mp4, poses.jsonl,
                                         planes.json, points.jsonl
    <out_dir>/session-20261210-120000.zip  the folder, folder as top entry

Injected problems (for the frame-selection tests):
    frames 40-44  track "limited", reason "excessiveMotion"
    frame  70     track "limited", reason "relocalizing"
    frames 90-93  blurred (out of focus)
Every frame has a binary barcode in the top-left corner: bit (15-k) of the
frame number is drawn as cell k (white = 1). Read it to prove which frame
was decoded.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_test_dataset import ROOM_MAX, ROOM_MIN, camera_pose, intrinsics, render  # noqa: E402

FOLDER = "session-20261210-120000"
CELL = 24
BLUR_FRAMES = {90, 91, 92, 93}
LIMITED = {i: "excessiveMotion" for i in range(40, 45)}
LIMITED[70] = "relocalizing"


def ray_hits(m, w, h, fx, fy, cx, cy, us, vs):
    """World hit points for pixel grid (us x vs). Same maths as render()."""
    uu, vv = np.meshgrid(us, vs)
    dc = np.stack([(uu - cx) / fx, -(vv - cy) / fy, -np.ones_like(uu)], axis=-1)
    rot, p = m[:3, :3], m[:3, 3]
    dw = dc @ rot.T
    with np.errstate(divide="ignore", invalid="ignore"):
        t_max = np.where(dw > 0, (ROOM_MAX - p) / dw, np.inf)
        t_min = np.where(dw < 0, (ROOM_MIN - p) / dw, np.inf)
    t = np.minimum(t_max, t_min).min(axis=-1)
    return p + t[..., None] * dw


def stamp(img, i):
    """Draw the frame-number barcode in the top-left corner, with a grey band below/right."""
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 16 * CELL + 3, CELL + 3], fill=(128, 128, 128))
    for k in range(16):
        bit = (i >> (15 - k)) & 1
        d.rectangle([k * CELL, 0, k * CELL + CELL - 1, CELL - 1],
                    fill=(255, 255, 255) if bit else (0, 0, 0))


def planes_json():
    """Six planes of the box room. T is plane-to-world, local +Y = normal into the room."""
    lo, hi = ROOM_MIN, ROOM_MAX
    mid = (lo + hi) / 2
    # (name, classification, centre, normal into room, in-plane x axis, corners in world)
    defs = [
        ("floor", "floor", [mid[0], lo[1], mid[2]], [0, 1, 0], [1, 0, 0],
         [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], lo[1], hi[2]], [lo[0], lo[1], hi[2]]]),
        ("ceiling", "ceiling", [mid[0], hi[1], mid[2]], [0, -1, 0], [1, 0, 0],
         [[lo[0], hi[1], lo[2]], [hi[0], hi[1], lo[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]]),
        ("wall_xmin", "wall", [lo[0], mid[1], mid[2]], [1, 0, 0], [0, 0, 1],
         [[lo[0], lo[1], lo[2]], [lo[0], lo[1], hi[2]], [lo[0], hi[1], hi[2]], [lo[0], hi[1], lo[2]]]),
        ("wall_xmax", "wall", [hi[0], mid[1], mid[2]], [-1, 0, 0], [0, 0, 1],
         [[hi[0], lo[1], lo[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [hi[0], hi[1], lo[2]]]),
        ("wall_zmin", "wall", [mid[0], mid[1], lo[2]], [0, 0, 1], [1, 0, 0],
         [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]]),
        ("wall_zmax", "wall", [mid[0], mid[1], hi[2]], [0, 0, -1], [1, 0, 0],
         [[lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]]),
    ]
    planes = []
    for name, cls, centre, n, a, corners in defs:
        X = np.array(a, float)
        Y = np.array(n, float)
        Z = np.cross(X, Y)
        O = np.array(centre, float)
        T = np.eye(4)
        T[:3, 0], T[:3, 1], T[:3, 2], T[:3, 3] = X, Y, Z, O
        boundary = []
        for c in corners:
            rel = np.array(c, float) - O
            boundary.append([float(rel @ X), float(rel @ Z)])
        xs = [b[0] for b in boundary]
        zs = [b[1] for b in boundary]
        planes.append({
            "id": f"00000000-0000-4000-8000-{len(planes):012d}",
            "name": name,
            "alignment": "vertical" if cls == "wall" else "horizontal",
            "classification": cls,
            "T": [round(float(v), 6) for v in T.reshape(-1)],
            "center": [0.0, 0.0, 0.0],
            "extent": [round(max(xs) - min(xs), 6), round(max(zs) - min(zs), 6)],
            "boundary": [[round(x, 6), round(z, 6)] for x, z in boundary],
        })
    return {"planes": planes}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out_dir")
    ap.add_argument("--frames", type=int, default=120)
    ap.add_argument("--w", type=int, default=960)
    ap.add_argument("--h", type=int, default=720)
    args = ap.parse_args()
    n, w, h = args.frames, args.w, args.h
    fx, fy, cx, cy = intrinsics(w, h)

    folder = os.path.join(args.out_dir, FOLDER)
    os.makedirs(folder, exist_ok=True)
    tmp = tempfile.mkdtemp()
    try:
        poses_lines, point_lines = [], []
        us = np.linspace(0.05 * w, 0.95 * w, 20)
        vs = np.linspace(0.05 * h, 0.95 * h, 10)
        for i in range(n):
            m = camera_pose(i, n)
            _, colour = render(m, w, h, fx, fy, cx, cy, w, h, True)
            img = Image.fromarray(colour)
            if i in BLUR_FRAMES:
                img = img.filter(ImageFilter.GaussianBlur(6))
            stamp(img, i)                      # stamped after blur, so the barcode stays sharp
            img.save(os.path.join(tmp, f"{i:04d}.png"))

            track = "limited" if i in LIMITED else "normal"
            reason = LIMITED.get(i)
            poses_lines.append(json.dumps({
                "i": i, "pts": round(i / 30, 6), "t": round(1000.0 + i / 30, 6),
                "T": [round(float(v), 6) for v in m.reshape(-1)],
                "K": [round(fx, 6), round(fy, 6), round(cx, 6), round(cy, 6)],
                "track": track, "reason": reason,
            }))

            if i % 10 == 0:
                hits = ray_hits(m, w, h, fx, fy, cx, cy, us, vs).reshape(-1, 3)
                ids, xyz = [], []
                for p in hits:
                    key = (int(round(p[0] * 100)) + 5000) * 10**8 \
                        + (int(round(p[1] * 100)) + 5000) * 10**4 \
                        + (int(round(p[2] * 100)) + 5000)
                    ids.append(str(key))
                    xyz.extend(round(float(c), 6) for c in p)
                point_lines.append(json.dumps({"i": i, "ids": ids, "xyz": xyz}))

        video = os.path.join(folder, "capture.mp4")
        subprocess.run([
            "ffmpeg", "-y", "-loglevel", "error", "-framerate", "30",
            "-i", os.path.join(tmp, "%04d.png"),
            "-c:v", "libx264", "-profile:v", "high", "-bf", "0", "-g", "30",
            "-pix_fmt", "yuv420p", "-crf", "16", video,
        ], check=True)

        with open(os.path.join(folder, "poses.jsonl"), "w") as f:
            f.write("\n".join(poses_lines) + "\n")
        with open(os.path.join(folder, "points.jsonl"), "w") as f:
            f.write("\n".join(point_lines) + "\n")
        with open(os.path.join(folder, "planes.json"), "w") as f:
            json.dump(planes_json(), f, indent=1)

        session = {
            "format": "makescan-session-v1",
            "app_version": "0.1.0",
            "device": {"model": "synthetic", "ios": "none"},
            "started_at": "2026-12-10T12:00:00Z",
            "stopped_at": "2026-12-10T12:00:04Z",
            "ended_reason": "user",
            "video": {"file": "capture.mp4", "codec": "h264", "width": w, "height": h,
                      "fps_written": 30, "arkit_fps": 30, "frame_stride": 1},
            "arkit": {"config": "synthetic", "world_alignment": "gravity",
                      "plane_detection": ["horizontal", "vertical"], "autofocus": True},
            "camera_convention": "arkit",
            "frames_written": n,
            "frames_dropped": 0,
            "duration_s": round(n / 30, 3),
            "thermal_max": "nominal",
            "files": {"poses": "poses.jsonl", "planes": "planes.json", "points": "points.jsonl"},
        }
        with open(os.path.join(folder, "session.json"), "w") as f:
            json.dump(session, f, indent=1)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    zip_path = os.path.join(args.out_dir, FOLDER + ".zip")
    with zipfile.ZipFile(zip_path, "w") as z:
        for root, _, files in os.walk(folder):
            for fn in sorted(files):
                full = os.path.join(root, fn)
                method = zipfile.ZIP_STORED if fn.endswith(".mp4") else zipfile.ZIP_DEFLATED
                z.write(full, os.path.relpath(full, args.out_dir), compress_type=method)

    mb = os.path.getsize(os.path.join(folder, "capture.mp4")) / 1e6
    print(f"frames: {n}  size: {w}x{h}  video: {mb:.2f} MB")
    print(f"folder: {folder}")
    print(f"zip:    {zip_path}")


if __name__ == "__main__":
    main()
