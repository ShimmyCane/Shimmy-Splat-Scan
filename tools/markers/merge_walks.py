#!/usr/bin/env python3
"""Merge aligned walks into one makescan-v1 dataset in the reference frame.

Usage: python3 tools/markers/merge_walks.py <alignment.json> <out_dir> <walk folder> [<walk folder> ...]

The folders go in the same order as the walks in alignment.json (the reference first). Each camera
pose becomes  transform @ [R, s * t]: its ARKit pose with the position scaled by the walk's scale,
then moved into the reference frame by that walk's transform. Sparse points get the same treatment.
Images are copied as <label>_NNNN.jpg, so frames from different walks never collide.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, ".."))
from makescan_to_colmap import load_dataset, read_ply_points  # noqa: E402
from markers_lib import write_ply  # noqa: E402

DROP_KEYS = {"file_path", "transform_matrix", "depth_file_path"}


def merged_pose(T, scale, c2w):
    m = np.array(c2w, float)
    m[:3, 3] *= scale
    return T @ m


def merge(alignment, out_dir, folders):
    walks = alignment["walks"]
    if len(walks) != len(folders):
        raise ValueError(f"alignment has {len(walks)} walks but {len(folders)} folders were given")
    os.makedirs(os.path.join(out_dir, "images"), exist_ok=True)
    frames, cloud, template = [], [], None
    for w, folder in zip(walks, folders):
        label, s = w["label"], float(w["scale"])
        T = np.asarray(w["transform"], float)
        meta, read, has = load_dataset(folder)
        if template is None:
            template = meta
        for f in meta["frames"]:
            name = f"{label}_{os.path.basename(f['file_path'])}"
            with open(os.path.join(out_dir, "images", name), "wb") as fh:
                fh.write(read(f["file_path"]))
            nf = {k: v for k, v in f.items() if k not in DROP_KEYS}
            nf["file_path"] = f"images/{name}"
            nf["walk"] = label
            nf["transform_matrix"] = merged_pose(T, s, f["transform_matrix"]).tolist()
            frames.append(nf)
        if has("sparse.ply"):
            xyz, rgb = read_ply_points(read("sparse.ply"))
            cloud.append(((s * np.asarray(xyz, float)) @ T[:3, :3].T + T[:3, 3], rgb))
    meta_out = {k: v for k, v in template.items() if k not in ("frames", "ply_file_path", "walk")}
    meta_out.update({"format": "makescan-v1", "merged_from": [w["label"] for w in walks],
                     "ply_file_path": "sparse.ply", "frames": frames})
    with open(os.path.join(out_dir, "transforms.json"), "w") as fh:
        json.dump(meta_out, fh, indent=2)
    points = sum(len(c[0]) for c in cloud)
    if cloud:
        xyz = np.vstack([c[0] for c in cloud])
        rgb = np.vstack([c[1] if c[1] is not None else np.full((len(c[0]), 3), 128, np.uint8) for c in cloud])
        write_ply(os.path.join(out_dir, "sparse.ply"), xyz, rgb)
    return {"frames": len(frames), "points": points}


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    with open(sys.argv[1]) as fh:
        alignment = json.load(fh)
    result = merge(alignment, sys.argv[2], sys.argv[3:])
    print(f"merged {result['frames']} frames and {result['points']} points into {sys.argv[2]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
