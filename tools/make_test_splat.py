#!/usr/bin/env python3
"""Make a synthetic 3D Gaussian Splatting .ply for testing the viewer (todo F2).

The room is the test box room from make_test_dataset.py (x -2..2, y 0..2.5, z -2..2).
It contains a desk (1.0 x 0.75 x 0.6 m at (0.8, 0.375, -1.2)) and a 0.1 m mug on it.
Splats sit on the surfaces only. Each one is a standard 3DGS binary PLY, with no
higher-order spherical harmonics.

Usage:
    python3 make_test_splat.py <out.ply> [--density 800]

Prints the splat count per object. G2's test compares its layer counts against these.
"""
import argparse
import sys

import numpy as np

SH_C0 = 0.28209479177387814           # 3DGS colour convention: rgb = 0.5 + SH_C0 * f_dc
OPACITY_LOGIT = 3.0                   # stored as logit; sigmoid(3) is about 0.95
SCALE_LOG = float(np.log(0.02))       # 2 cm splats
ROOM_MIN = np.array([-2.0, 0.0, -2.0])
ROOM_MAX = np.array([2.0, 2.5, 2.0])
DESK_CENTER = np.array([0.8, 0.375, -1.2])
DESK_SIZE = np.array([1.0, 0.75, 0.6])
MUG_CENTER = np.array([0.6, 0.80, -1.2])
MUG_SIZE = 0.1


def face(origin, u, v, a, b, n):
    """Uniform points on a rectangle: origin + s*u + t*v, s in [0,a], t in [0,b]."""
    return origin, np.asarray(u, float), np.asarray(v, float), a, b, n


def sample_face(rng, origin, u, v, a, b, n):
    s = rng.uniform(0, a, n)
    t = rng.uniform(0, b, n)
    pts = origin[None, :] + s[:, None] * u[None, :] + t[:, None] * v[None, :]
    return pts


def area(a, b):
    return a * b


def build_objects(density, rng):
    """Returns a list of (name, points Nx3, rgb 3-tuple, layer hint). Layer hint is for logging only."""
    lo, hi = ROOM_MIN, ROOM_MAX
    W, H, D = hi - lo
    out = []

    # Room surfaces. Each face is (origin, u, v, extent_u, extent_v).
    room = {
        "wall_xmin": ((np.array([lo[0], lo[1], lo[2]]), [0, 0, 1], [0, 1, 0], D, H), (0.80, 0.72, 0.62)),
        "wall_xmax": ((np.array([hi[0], lo[1], lo[2]]), [0, 0, 1], [0, 1, 0], D, H), (0.86, 0.80, 0.70)),
        "wall_zmin": ((np.array([lo[0], lo[1], lo[2]]), [1, 0, 0], [0, 1, 0], W, H), (0.75, 0.82, 0.78)),
        "wall_zmax": ((np.array([lo[0], lo[1], hi[2]]), [1, 0, 0], [0, 1, 0], W, H), (0.70, 0.78, 0.86)),
        "floor": ((np.array([lo[0], lo[1], lo[2]]), [1, 0, 0], [0, 0, 1], W, D), (0.45, 0.33, 0.22)),
        "ceiling": ((np.array([lo[0], hi[1], lo[2]]), [1, 0, 0], [0, 0, 1], W, D), (0.96, 0.95, 0.92)),
    }
    for name, ((origin, u, v, a, b), rgb) in room.items():
        n = max(1, int(round(area(a, b) * density)))
        pts = sample_face(rng, origin, np.array(u, float), np.array(v, float), a, b, n)
        out.append(("room:" + name, pts, rgb))

    # Desk: top and four sides (the bottom sits on the floor, so it is not sampled).
    c = DESK_CENTER - DESK_SIZE / 2          # min corner
    dx, dy, dz = DESK_SIZE
    desk_faces = [
        ("desk_top", (np.array([c[0], c[1] + dy, c[2]]), [1, 0, 0], [0, 0, 1], dx, dz)),
        ("desk_front", (np.array([c[0], c[1], c[2]]), [1, 0, 0], [0, 1, 0], dx, dy)),
        ("desk_back", (np.array([c[0], c[1], c[2] + dz]), [1, 0, 0], [0, 1, 0], dx, dy)),
        ("desk_left", (np.array([c[0], c[1], c[2]]), [0, 0, 1], [0, 1, 0], dz, dy)),
        ("desk_right", (np.array([c[0] + dx, c[1], c[2]]), [0, 0, 1], [0, 1, 0], dz, dy)),
    ]
    for name, (origin, u, v, a, b) in desk_faces:
        n = max(1, int(round(area(a, b) * density)))
        pts = sample_face(rng, origin, np.array(u, float), np.array(v, float), a, b, n)
        out.append(("desk:" + name, pts, (0.62, 0.42, 0.26)))

    # Mug: a 0.1 m cube on the desk, five visible faces (no bottom). Minimum count so it is visible.
    m = MUG_CENTER - MUG_SIZE / 2
    s = MUG_SIZE
    mug_faces = [
        (np.array([m[0], m[1], m[2]]), [1, 0, 0], [0, 1, 0], s, s),
        (np.array([m[0], m[1], m[2] + s]), [1, 0, 0], [0, 1, 0], s, s),
        (np.array([m[0], m[1], m[2]]), [0, 0, 1], [0, 1, 0], s, s),
        (np.array([m[0] + s, m[1], m[2]]), [0, 0, 1], [0, 1, 0], s, s),
        # The bottom face (y = m[1]) rests on the desk top and is not visible, so it is not sampled.
        # Sampling it would put splats exactly on the desk-box boundary.
        (np.array([m[0], m[1] + s, m[2]]), [1, 0, 0], [0, 0, 1], s, s),
    ]
    mug_pts = []
    per_face = max(60, int(round(area(s, s) * density * 4)))
    for origin, u, v, a, b in mug_faces:
        mug_pts.append(sample_face(rng, origin, np.array(u, float), np.array(v, float), a, b, per_face))
    out.append(("mug", np.vstack(mug_pts), (0.80, 0.20, 0.15)))
    return out


def write_ply(path, xyz, rgb):
    n = xyz.shape[0]
    f_dc = (rgb - 0.5) / SH_C0
    header_lines = [
        "ply",
        "format binary_little_endian 1.0",
        "comment synthetic 3DGS splats for Shimmy Splat Scan tests (todo F2)",
        f"element vertex {n}",
        "property float x", "property float y", "property float z",
        "property float nx", "property float ny", "property float nz",
        "property float f_dc_0", "property float f_dc_1", "property float f_dc_2",
        "property float opacity",
        "property float scale_0", "property float scale_1", "property float scale_2",
        "property float rot_0", "property float rot_1", "property float rot_2", "property float rot_3",
        "end_header",
    ]
    data = np.zeros((n, 17), dtype="<f4")
    data[:, 0:3] = xyz
    # normals stay zero
    data[:, 6:9] = f_dc[None, :]
    data[:, 9] = OPACITY_LOGIT
    data[:, 10:13] = SCALE_LOG
    data[:, 13] = 1.0                    # rot_0 = w, identity quaternion
    with open(path, "wb") as f:
        f.write(("\n".join(header_lines) + "\n").encode("ascii"))
        f.write(data.tobytes())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--density", type=float, default=800.0, help="splats per square metre of surface")
    args = ap.parse_args()

    rng = np.random.default_rng(7)
    objects = build_objects(args.density, rng)

    xyz = np.vstack([o[1] for o in objects]).astype("<f4")
    rgb = np.vstack([np.tile(np.array(o[2], float), (o[1].shape[0], 1)) for o in objects])
    write_ply(args.out, xyz, rgb)

    totals = {}
    for name, pts, _ in objects:
        group = name.split(":")[0] if ":" in name else name
        totals[group] = totals.get(group, 0) + pts.shape[0]
    print(f"total splats: {xyz.shape[0]}")
    for name, pts, _ in objects:
        print(f"  {name:18s} {pts.shape[0]:7d}")
    print("by group:")
    for g, n in totals.items():
        print(f"  {g:18s} {n:7d}")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    sys.exit(main())
