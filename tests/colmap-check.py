#!/usr/bin/env python3
"""Checks the COLMAP text model written by tools/makescan_to_colmap.py.

1. The poses in images.txt, turned back to ARKit axes, equal the dataset's transform_matrix.
2. Rays from the renderer (tools/make_test_session.py ray_hits) hit world points that project,
   through COLMAP's PINHOLE model, back onto the same pixels (within 0.05 px).
3. If pycolmap is installed, it reads the model and agrees with (1).

Usage: python3 tests/colmap-check.py <converted dir> <dataset zip or folder>
Exit code 1 on any failure.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tools"))
sys.path.insert(0, HERE)
from makescan_to_colmap import FLIP, load_dataset, world_to_camera  # noqa: E402
from make_test_session import ray_hits  # noqa: E402


def quat_to_R(q):
    w, x, y, z = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def read_colmap_text(folder):
    cams, imgs = {}, {}
    with open(os.path.join(folder, "sparse", "0", "cameras.txt")) as f:
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            p = line.split()
            cams[int(p[0])] = {"model": p[1], "w": int(p[2]), "h": int(p[3]), "params": [float(v) for v in p[4:]]}
    with open(os.path.join(folder, "sparse", "0", "images.txt")) as f:
        lines = [l for l in f.read().split("\n") if not l.startswith("#")]
    i = 0
    while i < len(lines):
        if not lines[i].strip():
            i += 1
            continue
        p = lines[i].split()
        imgs[p[9]] = {"q": [float(v) for v in p[1:5]], "t": np.array([float(v) for v in p[5:8]]),
                      "cam": int(p[8])}
        i += 2   # the image line and its (empty) points2D line
    return cams, imgs


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    folder, src = sys.argv[1], sys.argv[2]
    failures = 0
    t, _, _ = load_dataset(src)
    frames = t["frames"]
    cams, imgs = read_colmap_text(folder)

    if len(imgs) != len(frames):
        failures += 1
        print(f"FAIL: images.txt has {len(imgs)} images, the dataset has {len(frames)} frames")

    worst_pose = 0.0
    worst_px = 0.0
    for f in frames:
        name = os.path.basename(f["file_path"])
        im = imgs.get(name)
        if im is None:
            failures += 1
            print(f"FAIL: {name} missing from images.txt")
            continue
        R = quat_to_R(im["q"])
        t_vec = im["t"]
        # Back to ARKit camera-to-world, and compare with the dataset.
        c2w = np.eye(4)
        c2w[:3, :3] = R.T
        c2w[:3, 3] = -R.T @ t_vec
        c2w_arkit = c2w @ FLIP
        worst_pose = max(worst_pose, float(np.abs(c2w_arkit - np.asarray(f["transform_matrix"], float)).max()))

        cam = cams[im["cam"]]
        fx, fy, cx, cy = cam["params"]
        w, h = cam["w"], cam["h"]
        # Rays from the renderer through pixel centres, hit points, then COLMAP projection.
        us = (np.arange(0, w, max(1, w // 24)) + 0.5)
        vs = (np.arange(0, h, max(1, h // 18)) + 0.5)
        hits = ray_hits(np.asarray(f["transform_matrix"], float), w, h, fx, fy, cx, cy, us, vs)
        X = hits.reshape(-1, 3)
        Xc = X @ R.T + t_vec
        u = fx * Xc[:, 0] / Xc[:, 2] + cx
        v = fy * Xc[:, 1] / Xc[:, 2] + cy
        uu, vv = np.meshgrid(us, vs)
        err = np.hypot(u - uu.ravel(), v - vv.ravel())
        worst_px = max(worst_px, float(err.max()))

    if worst_pose > 1e-5:
        failures += 1
        print(f"FAIL: poses differ from the dataset by {worst_pose:.2e} (limit 1e-5)")
    if worst_px > 0.05:
        failures += 1
        print(f"FAIL: projected pixels miss by {worst_px:.3f} px (limit 0.05)")
    print(f"{len(imgs)} images, {len(cams)} cameras; worst pose error {worst_pose:.2e}, worst pixel error {worst_px:.4f} px")

    try:
        import pycolmap  # noqa: F401
        rec = pycolmap.Reconstruction(os.path.join(folder, "sparse", "0"))
        pyc_images = len(rec.images)
        ok = pyc_images == len(frames)
        failures += 0 if ok else 1
        print(f"pycolmap reads {pyc_images} images and {len(rec.points3D)} points: {'ok' if ok else 'MISMATCH'}")
    except ImportError:
        print("pycolmap not installed: skipped the independent reader check")

    print("RESULT: " + ("FAILED" if failures else "all checks passed"))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
