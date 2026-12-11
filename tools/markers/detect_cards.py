#!/usr/bin/env python3
"""Find the printed cards in a dataset's keyframes and estimate each card's pose.

Usage: python3 tools/markers/detect_cards.py <dataset zip | folder> <observations.json> [cards.json]

For each keyframe and each card seen in it, writes one observation: the card's pose from the
camera (PnP with the printed marker size; the scale sheet's markers, ids in cards.json, are smaller), the camera position in the card's frame (metres,
independent of ARKit's scale), the camera position in ARKit's world, and the card centre in the
world from that frame.
"""
import json
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from markers_lib import (arkit_to_opencv_c2w, detector, load_config, marker_m_for,  # noqa: E402
                         pose_of_card, read_dataset)  # noqa: E402


def run(src, out, cfg_path=None):
    cfg = load_config(cfg_path)
    det = detector(cfg)
    observations = []
    skipped_size = 0
    for f in read_dataset(src):
        img = cv2.imdecode(np.frombuffer(f["image"], np.uint8), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        if img.shape[1] != f["w"] or img.shape[0] != f["h"]:
            skipped_size += 1
            continue
        corners, ids, _ = det.detectMarkers(img)
        if ids is None:
            continue
        c2w_cv = arkit_to_opencv_c2w(f["c2w"])
        for corner, mid in zip(corners, ids.ravel()):
            pose = pose_of_card(corner, marker_m_for(cfg, int(mid)), f["K"])
            if pose is None:
                continue
            Rc, tc = pose                       # card points -> camera points (OpenCV)
            pts = corner.reshape(4, 2)
            side_px = float(np.linalg.norm(pts[0] - pts[1]))
            observations.append({
                "frame": int(f["frame"]),
                "id": int(mid),
                "side_px": side_px,
                "corners": pts.tolist(),
                "Rc": Rc.tolist(),
                "tc": tc.tolist(),
                "cam_in_card": (-Rc.T @ tc).tolist(),
                "cam_world": f["c2w"][:3, 3].tolist(),
                "c2w_cv": c2w_cv.tolist(),
                "card_centre_world": (c2w_cv[:3, :3] @ tc + c2w_cv[:3, 3]).tolist(),
            })
    with open(out, "w") as fh:
        json.dump({"marker_m": cfg["marker_m"], "dictionary": cfg["dictionary"],
                   "scale_sheet": cfg.get("scale_sheet"),
                   "skipped_size_mismatch": skipped_size, "observations": observations}, fh)
    return observations, skipped_size


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    obs, skipped = run(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    ids = sorted({o["id"] for o in obs})
    frames = len({o["frame"] for o in obs})
    print(f"{len(obs)} observations of {len(ids)} card IDs {ids} in {frames} frames"
          + (f"; {skipped} frames skipped (image size differs from the intrinsics)" if skipped else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
