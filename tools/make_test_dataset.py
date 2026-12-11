#!/usr/bin/env python3
"""Make a synthetic Shimmy Splat Scan dataset for testing the web viewer.

A box room (x -2..2, y 0..2.5, z -2..2 metres) is rendered from known camera
poses, with exact depth, so the viewer's output can be checked against the
room bounds. No iPhone needed.

Usage:
    python3 make_test_dataset.py <out_dir> [frames]

Writes:
    <out_dir>/dataset/transforms.json, images/*.jpg, depth/*.f32
    <out_dir>/make-scan-test.zip   (same layout, zipped, deflate)

Dataset format (makescan-v1), matching the iOS app:
    transforms.json: nerfstudio-style keys (w, h, fl_x, fl_y, cx, cy,
    frames[].file_path, frames[].transform_matrix) plus
    frames[].depth_file_path. Camera-to-world, row-major, ARKit convention
    (camera looks down -Z, +Y up, metres).
    depth/*.f32: float32 little-endian, metres, row-major, depth_w x depth_h.
"""
import json
import math
import os
import sys
import zipfile

import numpy as np
from PIL import Image

W, H = 1920, 1440     # image size, sensor (landscape) orientation
DW, DH = 256, 192     # depth map size
HFOV_DEG = 65.0
ROOM_MIN = np.array([-2.0, 0.0, -2.0])
ROOM_MAX = np.array([2.0, 2.5, 2.0])


def intrinsics(w, h):
    fx = w / (2 * math.tan(math.radians(HFOV_DEG) / 2))
    return fx, fx, w / 2.0, h / 2.0


def camera_pose(i, n):
    """Camera-to-world 4x4 for frame i of n, walking a loop inside the room."""
    a = 2 * math.pi * i / n
    pos = np.array([0.6 * math.cos(a), 1.4 + 0.1 * math.sin(3 * a), 0.6 * math.sin(a)])
    target = np.array([2.5 * math.cos(a + 0.7), 1.0, 2.5 * math.sin(a + 0.7)])
    fwd = target - pos
    fwd /= np.linalg.norm(fwd)
    z = -fwd                      # camera +Z points backwards (ARKit)
    up = np.array([0.0, 1.0, 0.0])
    x = np.cross(up, z)
    x /= np.linalg.norm(x)
    y = np.cross(z, x)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, pos
    return m


def render(m, img_w, img_h, fx, fy, cx, cy, out_w, out_h, want_color):
    """Ray-cast the room. Returns (depth, colour). Depth is z-depth in metres."""
    u = (np.arange(out_w) + 0.5) * (img_w / out_w)
    v = (np.arange(out_h) + 0.5) * (img_h / out_h)
    uu, vv = np.meshgrid(u, v)
    dc = np.stack([(uu - cx) / fx, -(vv - cy) / fy, -np.ones_like(uu)], axis=-1)
    rot, p = m[:3, :3], m[:3, 3]
    dw = dc @ rot.T
    with np.errstate(divide="ignore", invalid="ignore"):
        t_max = np.where(dw > 0, (ROOM_MAX - p) / dw, np.inf)
        t_min = np.where(dw < 0, (ROOM_MIN - p) / dw, np.inf)
    per_axis = np.minimum(t_max, t_min)
    t = per_axis.min(axis=-1)
    depth = t                      # dc has z = -1, so z-depth equals t
    if not want_color:
        return depth, None
    axis = per_axis.argmin(axis=-1)
    hit = p + t[..., None] * dw
    parity = (np.floor(hit * 2).sum(axis=-1)).astype(int) % 2
    base = np.array([[200, 90, 80], [120, 170, 110], [90, 120, 200]], dtype=float)
    color = base[axis] * (0.85 + 0.15 * parity)[..., None]
    return depth, np.clip(color, 0, 255).astype(np.uint8)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
    ds = os.path.join(out, "dataset")
    os.makedirs(os.path.join(ds, "images"), exist_ok=True)
    os.makedirs(os.path.join(ds, "depth"), exist_ok=True)

    fx, fy, cx, cy = intrinsics(W, H)
    frames = []
    for i in range(n):
        m = camera_pose(i, n)
        _, color = render(m, W, H, fx, fy, cx, cy, W, H, True)
        depth, _ = render(m, W, H, fx, fy, cx, cy, DW, DH, False)
        name = f"{i:04d}"
        Image.fromarray(color).save(os.path.join(ds, "images", name + ".jpg"), quality=92)
        depth.astype("<f4").tofile(os.path.join(ds, "depth", name + ".f32"))
        frames.append({
            "file_path": f"images/{name}.jpg",
            "depth_file_path": f"depth/{name}.f32",
            "timestamp": i / 3.0,
            "transform_matrix": m.tolist(),
            "fl_x": fx, "fl_y": fy, "cx": cx, "cy": cy, "w": W, "h": H,
        })

    meta = {
        "format": "makescan-v1",
        "camera_convention": "ARKit: camera looks down -Z, +Y up; transform_matrix is camera-to-world, row-major, metres",
        "depth_format": "float32 little-endian, metres, row-major, depth_w x depth_h",
        "depth_w": DW, "depth_h": DH,
        "frames": frames,
    }
    with open(os.path.join(ds, "transforms.json"), "w") as f:
        json.dump(meta, f, indent=2)

    zip_path = os.path.join(out, "make-scan-test.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(ds):
            for fn in sorted(files):
                full = os.path.join(root, fn)
                z.write(full, os.path.relpath(full, out))
    print(zip_path)


if __name__ == "__main__":
    main()
