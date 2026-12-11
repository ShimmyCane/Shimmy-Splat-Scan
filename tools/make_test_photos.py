#!/usr/bin/env python3
"""Make a synthetic photo session (spec 1.7) for testing the page: JPEG stills, each with its pose.

Usage: python3 tools/make_test_photos.py <out_dir> [photos] [app]

With 'app', session.json has the keys the phone app 0.4.0 wrote ("spec" instead of "format").

Writes <out_dir>/session-photos-test/ (session.json, poses.jsonl, images/NNNN.jpg) and
<out_dir>/session-photos-test.zip. The room and camera path are those of make_test_dataset.py.
No iPhone needed.
"""
import json
import os
import sys
import zipfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from make_test_dataset import camera_pose, intrinsics, render  # noqa: E402

W, H = 960, 720


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    out = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
    app_shape = len(sys.argv) > 3 and sys.argv[3] == 'app'
    root = os.path.join(out, "session-photos-test")
    os.makedirs(os.path.join(root, "images"), exist_ok=True)
    fx, fy, cx, cy = intrinsics(W, H)
    poses = []
    for i in range(n):
        m = camera_pose(i, n)
        color = render(m, W, H, fx, fy, cx, cy, W, H, True)[1]
        name = f"images/{i:04d}.jpg"
        Image.fromarray(color).save(os.path.join(root, name), quality=90)
        poses.append({
            "i": i, "pts": float(i), "t": 53000.0 + i,
            "T": [round(float(x), 6) for x in m.reshape(-1)],
            "K": [fx, fy, cx, cy], "track": "normal", "reason": None, "file": name,
        })
    if app_shape:
        # What app 0.4.0 wrote (PhotoRecorder.swift): the key was "spec", not "format".
        session = {
            "spec": "makescan-session-v1", "mode": "photos", "app_version": "0.4.0",
            "started_at": "2026-12-11T12:00:00Z", "ended": True, "ended_reason": "user",
            "duration_s": float(n), "photos": n, "camera_convention": "arkit",
            "files": {"poses": "poses.jsonl", "images": "images"},
        }
    else:
        session = {
            "format": "makescan-session-v1", "mode": "photos", "app_version": "0.4.0",
            "started_at": "2026-12-11T12:00:00Z", "duration_s": float(n), "ended_reason": "user",
            "frames_dropped": 0, "device": {"model": "iPhone11,8", "ios": "18.1"},
        }
    with open(os.path.join(root, "session.json"), "w") as fh:
        json.dump(session, fh, indent=2)
    with open(os.path.join(root, "poses.jsonl"), "w") as fh:
        for p in poses:
            fh.write(json.dumps(p) + "\n")
    zip_path = os.path.join(out, "session-photos-test.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for dirpath, _, files in os.walk(root):
            for fn in sorted(files):
                full = os.path.join(dirpath, fn)
                z.write(full, os.path.relpath(full, out))
    print(f"wrote {zip_path}: {n} photos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
