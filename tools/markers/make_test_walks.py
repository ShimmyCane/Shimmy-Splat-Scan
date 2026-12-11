#!/usr/bin/env python3
"""Make two synthetic walks of one room, each in its own ARKit frame, with printed cards on the floor.

Usage: python3 tools/markers/make_test_walks.py <out_dir> [frames_per_walk]

Writes <out_dir>/walk_A and <out_dir>/walk_B (makescan-v1 folders: transforms.json, images/,
sparse.ply) and <out_dir>/truth.json. The truth is the room frame of tools/make_test_dataset.py.

Each walk has its own ARKit frame, as a real recording does: the origin is where the walk started,
the heading is arbitrary, and the scale is a few per cent off. Walk A is the reference. Walk B is
turned by THETA_B, moved by T_B, and its scale is off by SCALE["B"]. For each walk:
    room = R @ (s * arkit) + t          with R_A = I, t_A = 0, s_A = 1.02, s_B = 0.97

This models a walk and nothing more. It has no ARKit drift, lens distortion, motion blur or
furniture to hide cards, so it tests the maths, not the accuracy of a phone recording.
"""
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, ".."))
from make_test_dataset import ROOM_MAX, ROOM_MIN, intrinsics, render  # noqa: E402
from markers_lib import dictionary, load_config, marker_m_for, write_ply  # noqa: E402

W, H = 1920, 1440     # the phone's video size
TEX_SIZES = (384, 192, 96, 48)            # card textures; the marker is exactly 2/3 of each card
SCALE = {"A": 1.02, "B": 0.97}              # ARKit distances are this factor off the room
THETA_B = math.radians(37.0)
T_B = np.array([1.3, 0.25, -0.6])
CARDS = {                                   # id: (centre in the room frame, heading about +Y)
    0: (np.array([-0.9, 0.0, 0.5]), 0.3),
    1: (np.array([0.8, 0.0, 0.7]), -0.5),
    2: (np.array([0.1, 0.0, -0.9]), 1.1),
    3: (np.array([-0.5, 0.0, -0.8]), 0.7),
}
# The graphical scale sheet: its two markers (ids from cards.json) lie on the floor, centres one baseline apart.
SHEET_CENTRE, SHEET_HEADING = np.array([-0.15, 0.0, 0.1]), 0.9


def add_sheet(cfg):
    """Put the scale sheet's two markers into CARDS (call once, after load_config)."""
    sh = cfg["scale_sheet"]
    x = card_rotation(SHEET_HEADING)[:, 0]
    for k, mid in enumerate(sh["ids"]):
        CARDS[mid] = (SHEET_CENTRE + (k - 0.5) * sh["baseline_m"] * x, SHEET_HEADING)


def sizes(cfg, cid):
    """(marker side, white card side) in metres. The sheet's markers sit on white paper 1.5x their size."""
    m = marker_m_for(cfg, cid)
    return m, (m * 1.5 if cid in cfg["scale_sheet"]["ids"] else cfg["card_m"])


def yaw(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]])


def look_at(pos, target):
    """ARKit camera-to-world: the camera looks down -Z, with +Y up."""
    z = -(target - pos) / np.linalg.norm(target - pos)
    x = np.cross([0.0, 1.0, 0.0], z)
    x /= np.linalg.norm(x)
    y = np.cross(z, x)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, pos
    return m


def walk_poses(label, n):
    """True camera poses (room frame) for one walk: an arc that looks at the cards."""
    if label == "A":
        centre, radius, a0, a1, target = (0.0, 0.0), 1.6, -70.0, 100.0, (0.0, 0.2, 0.0)
    else:
        centre, radius, a0, a1, target = (0.3, 0.0), 1.8, 120.0, 260.0, (0.0, 0.2, 0.1)
    out = []
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / max(1, n - 1))
        pos = np.array([centre[0] + radius * math.cos(a), 1.4 + 0.05 * math.sin(3 * a),
                        centre[1] + radius * math.sin(a)])
        out.append(look_at(pos, np.array(target)))
    return out


def card_rotation(phi):
    """Card axes in the room frame. X and Y lie flat on the floor and Z points up, out of the printed face."""
    x = np.array([math.cos(phi), 0.0, math.sin(phi)])
    z = np.array([0.0, 1.0, 0.0])
    return np.column_stack([x, np.cross(z, x), z])


def card_textures(cfg, marker_id):
    """The printed card at each texture size: a white margin with the ArUco marker centred. The smaller
    sizes are area-averaged from the largest, so they are antialiased."""
    base_size = TEX_SIZES[0]
    marker_m, card_m = sizes(cfg, marker_id)
    px = round(base_size * marker_m / card_m)
    off = (base_size - px) // 2
    base = np.full((base_size, base_size), 255, np.uint8)
    base[off:off + px, off:off + px] = cv2.aruco.generateImageMarker(
        dictionary(cfg["dictionary"]), marker_id, px, borderBits=1)
    return {s: base if s == base_size else cv2.resize(base, (s, s), interpolation=cv2.INTER_AREA)
            for s in TEX_SIZES}


def paint_cards(img, cfg, m_room, fx, fy, cx, cy, textures):
    """Warp each card that is in front of the camera onto the image. Cards lie on the floor, so nothing occludes them.
    The texture is chosen to be about twice the card's size on screen. Sampling a much sharper texture
    aliases the marker edges, which pulls the detected corners inward and makes the card look farther away."""
    pos, rot = m_room[:3, 3], m_room[:3, :3]
    for cid, (centre, phi) in CARDS.items():
        half = sizes(cfg, cid)[1] / 2
        corners = np.array([[-half, half, 0.0], [half, half, 0.0], [half, -half, 0.0], [-half, -half, 0.0]])
        world = centre + corners @ card_rotation(phi).T
        cam = (world - pos) @ rot                       # rows are R^T (X - p)
        depth = -cam[:, 2]
        if depth.min() < 0.05:
            continue
        dst = np.float32(np.column_stack([cx + fx * cam[:, 0] / depth, cy - fy * cam[:, 1] / depth]))
        on_screen = float(np.linalg.norm(dst[0] - dst[1]))
        fits = [s for s in TEX_SIZES if s >= 2 * on_screen]
        size = min(fits) if fits else max(TEX_SIZES)
        src = np.float32([[0, 0], [size - 1, 0], [size - 1, size - 1], [0, size - 1]])
        hm = cv2.getPerspectiveTransform(src, dst)
        warped = cv2.warpPerspective(textures[cid][size], hm, (W, H), flags=cv2.INTER_LINEAR)
        mask = cv2.warpPerspective(np.full((size, size), 255, np.uint8), hm, (W, H), flags=cv2.INTER_NEAREST)
        img[mask > 0] = warped[mask > 0, None]


def to_walk(m_room, R, t, s):
    """One camera pose in a walk's ARKit frame: room = R @ (s * arkit) + t."""
    m = np.eye(4)
    m[:3, :3] = R.T @ m_room[:3, :3]
    m[:3, 3] = R.T @ (m_room[:3, 3] - t) / s
    return m


def room_points(rng, n):
    """Random points on the six faces of the room (room frame), as a stand-in for sparse feature points."""
    pts = ROOM_MIN + (ROOM_MAX - ROOM_MIN) * rng.random((n, 3))
    axis = rng.integers(0, 3, n)
    side = rng.integers(0, 2, n)
    pts[np.arange(n), axis] = np.where(side == 0, ROOM_MIN[axis], ROOM_MAX[axis])
    return pts


def make_walk(root, label, cfg, n, rng):
    ds = os.path.join(root, f"walk_{label}")
    os.makedirs(os.path.join(ds, "images"), exist_ok=True)
    fx, fy, cx, cy = intrinsics(W, H)
    s = SCALE[label]
    R, t = (np.eye(3), np.zeros(3)) if label == "A" else (yaw(THETA_B), T_B)
    textures = {cid: card_textures(cfg, cid) for cid in CARDS}
    frames = []
    for i, m_room in enumerate(walk_poses(label, n)):
        img = np.array(render(m_room, W, H, fx, fy, cx, cy, W, H, True)[1])
        paint_cards(img, cfg, m_room, fx, fy, cx, cy, textures)
        name = f"{i:04d}.jpg"
        Image.fromarray(img).save(os.path.join(ds, "images", name), quality=92)
        frames.append({
            "file_path": f"images/{name}", "source_frame": i, "timestamp": i / 3.0,
            "transform_matrix": to_walk(m_room, R, t, s).tolist(),
            "fl_x": fx, "fl_y": fy, "cx": cx, "cy": cy, "w": W, "h": H,
        })
    meta = {
        "format": "makescan-v1",
        "camera_convention": "ARKit: camera looks down -Z, +Y up; transform_matrix is camera-to-world, row-major, metres",
        "walk": label, "ply_file_path": "sparse.ply",
        "w": W, "h": H, "fl_x": fx, "fl_y": fy, "cx": cx, "cy": cy,
        "frames": frames,
    }
    with open(os.path.join(ds, "transforms.json"), "w") as fh:
        json.dump(meta, fh, indent=2)
    pts = room_points(rng, 300)
    write_ply(os.path.join(ds, "sparse.ply"), ((pts - t) @ R) / s)   # room -> ARKit: R^T (X - t) / s
    return ds


def make(out_dir, n=24):
    cfg = load_config()
    add_sheet(cfg)
    os.makedirs(out_dir, exist_ok=True)
    rng = np.random.default_rng(5)
    walks = {label: make_walk(out_dir, label, cfg, n, rng) for label in ("A", "B")}
    truth = {
        "units": "metres, room frame",
        "walks": {
            "A": {"scale": SCALE["A"], "R": np.eye(3).tolist(), "t": [0.0, 0.0, 0.0]},
            "B": {"scale": SCALE["B"], "R": yaw(THETA_B).tolist(), "t": T_B.tolist()},
        },
        "cards": {str(cid): {"centre": c.tolist(), "heading": phi} for cid, (c, phi) in CARDS.items()},
    }
    with open(os.path.join(out_dir, "truth.json"), "w") as fh:
        json.dump(truth, fh, indent=2)
    return walks, truth


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 24
    walks, _ = make(sys.argv[1], n)
    for label, ds in walks.items():
        print(f"walk {label}: {n} frames in {ds}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
