"""Shared code for the printed card markers (ArUco). See README.md in this folder.

Conventions: poses in the dataset are ARKit camera-to-world (camera looks down -Z, +Y up).
OpenCV (and COLMAP) cameras look down +Z with +Y down. FLIP converts between them.
Card frame: X right, Y up, Z out of the card (the card lies flat, Z points up in the room).
"""
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from makescan_to_colmap import FLIP, load_dataset  # noqa: E402  (reuses the dataset reader)

METRES_PER_INCH = 0.0254


def load_config(path=None):
    """cards.json. Sizes are written in inches (marker_in, card_in); the maths here uses metres."""
    with open(path or os.path.join(HERE, "cards.json")) as f:
        cfg = json.load(f)
    for key in ("marker", "card"):
        cfg[f"{key}_m"] = cfg[f"{key}_in"] * METRES_PER_INCH
    sheet = cfg.get("scale_sheet")
    if sheet:
        sheet["marker_m"] = sheet["marker_in"] * METRES_PER_INCH
        sheet["baseline_m"] = sheet["baseline_in"] * METRES_PER_INCH
    return cfg


def marker_m_for(cfg, marker_id):
    """Printed marker side in metres for this ID: the scale sheet's markers are smaller than the cards."""
    sheet = cfg.get("scale_sheet")
    return sheet["marker_m"] if sheet and marker_id in sheet["ids"] else cfg["marker_m"]


def dictionary(name):
    return cv2.aruco.getPredefinedDictionary(getattr(cv2.aruco, name))


def detector(cfg):
    """ArUco detector with subpixel corner refinement. Without it the corners are about 1 px off on a
    20-40 px marker, which made the card distance about 4 % too long in tests."""
    params = cv2.aruco.DetectorParameters()
    params.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
    return cv2.aruco.ArucoDetector(dictionary(cfg["dictionary"]), params)


def marker_corners_m(marker_m):
    """Marker corners in the card frame, in ArUco order: top-left, top-right, bottom-right, bottom-left."""
    h = marker_m / 2.0
    return np.array([[-h, h, 0], [h, h, 0], [h, -h, 0], [-h, -h, 0]], float)


def camera_matrix(fx, fy, cx, cy):
    return np.array([[fx, 0, cx], [0, fy, cy], [0, 0, 1.0]], float)


def pose_of_card(corners_px, marker_m, K):
    """Card pose in the camera (OpenCV). Returns (R, t): card points -> camera points."""
    ok, rvec, tvec = cv2.solvePnP(marker_corners_m(marker_m), corners_px.reshape(4, 2).astype(np.float64),
                                  K, None, flags=cv2.SOLVEPNP_IPPE_SQUARE)
    if not ok:
        return None
    R, _ = cv2.Rodrigues(rvec)
    return R, tvec.reshape(3)


def arkit_to_opencv_c2w(c2w_arkit):
    """ARKit camera-to-world -> OpenCV camera-to-world."""
    return np.asarray(c2w_arkit, float) @ FLIP


def read_dataset(src):
    """(list of frame dicts with image bytes, width, height) from a makescan-v1 zip or folder."""
    t, read, has = load_dataset(src)
    frames = []
    for f in t["frames"]:
        frames.append({"frame": f["source_frame"], "file": f["file_path"], "w": int(f["w"]), "h": int(f["h"]),
                       "K": camera_matrix(f["fl_x"], f["fl_y"], f["cx"], f["cy"]),
                       "c2w": np.asarray(f["transform_matrix"], float), "image": read(f["file_path"])})
    return frames


def write_ply(path, xyz, rgb=None):
    """Binary little-endian PLY in the layout of the app's sparse.ply: x y z floats, then red green blue bytes."""
    xyz = np.asarray(xyz, float)
    n = len(xyz)
    if rgb is None:
        rgb = np.full((n, 3), 128, np.uint8)
    header = (f"ply\nformat binary_little_endian 1.0\nelement vertex {n}\n"
              "property float x\nproperty float y\nproperty float z\n"
              "property uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n")
    rec = np.zeros(n, dtype=[("x", "<f4"), ("y", "<f4"), ("z", "<f4"), ("r", "u1"), ("g", "u1"), ("b", "u1")])
    rec["x"], rec["y"], rec["z"] = xyz[:, 0], xyz[:, 1], xyz[:, 2]
    rec["r"], rec["g"], rec["b"] = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    with open(path, "wb") as fh:
        fh.write(header.encode("ascii"))
        fh.write(rec.tobytes())
