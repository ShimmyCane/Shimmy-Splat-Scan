#!/usr/bin/env python3
"""Convert a makescan-v1 dataset to a COLMAP text model (for LichtFeld Studio, 3DGS and gsplat).

Input : the dataset zip from the laptop page (folder with dataset/ inside), or the dataset folder.
Output: <out_dir>/images/*.jpg          the keyframes (copied)
        <out_dir>/sparse/0/cameras.txt  one PINHOLE camera per distinct intrinsics
        <out_dir>/sparse/0/images.txt   one pose per keyframe (world-to-camera, COLMAP convention)
        <out_dir>/sparse/0/points3D.txt the sparse points from sparse.ply, if the dataset has them

Conventions. makescan-v1 poses are camera-to-world in ARKit/OpenGL axes (the camera looks down
-Z, +Y up). COLMAP cameras look down +Z with +Y down. So the camera axes are flipped first:
C2W_colmap = C2W_arkit * diag(1, -1, -1, 1). Then COLMAP stores the inverse (world-to-camera)
as a quaternion (qw, qx, qy, qz) and a translation. Pixel coordinates are the same in both
(pixel centres at +0.5, origin at the image corner), so the principal point is unchanged.

Usage: python3 tools/makescan_to_colmap.py <dataset.zip | dataset folder> <out_dir>
"""
import json
import os
import shutil
import struct
import sys
import zipfile

import numpy as np

FLIP = np.diag([1.0, -1.0, -1.0, 1.0])
PLY_SIZES = {"float": 4, "float32": 4, "double": 8, "float64": 8, "uchar": 1, "uint8": 1,
             "char": 1, "int8": 1, "short": 2, "int16": 2, "ushort": 2, "uint16": 2,
             "int": 4, "int32": 4, "uint": 4, "uint32": 4}
PLY_FORMATS = {"float": "f", "float32": "f", "double": "d", "float64": "d", "uchar": "B", "uint8": "B",
               "char": "b", "int8": "b", "short": "h", "int16": "h", "ushort": "H", "uint16": "H",
               "int": "i", "int32": "i", "uint": "I", "uint32": "I"}


def quat_from_rotation(R):
    """COLMAP quaternion (qw, qx, qy, qz) for a rotation matrix (Shepperd's method)."""
    t = R[0, 0] + R[1, 1] + R[2, 2]
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        q = [0.25 * s, (R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s]
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        q = [(R[2, 1] - R[1, 2]) / s, 0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s]
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        q = [(R[0, 2] - R[2, 0]) / s, (R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s]
    else:
        s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        q = [(R[1, 0] - R[0, 1]) / s, (R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s]
    q = np.array(q)
    if q[0] < 0:
        q = -q
    return q / np.linalg.norm(q)


def world_to_camera(c2w_arkit):
    """(R, t, C2W in COLMAP axes) for an ARKit camera-to-world matrix."""
    c2w = np.asarray(c2w_arkit, float) @ FLIP
    w2c = np.linalg.inv(c2w)
    return w2c[:3, :3], w2c[:3, 3], c2w


def read_ply_points(data):
    """(xyz Nx3, rgb Nx3 or None) from a binary little-endian PLY (only the vertex element)."""
    end = data.find(b"end_header")
    if end < 0:
        raise ValueError("not a PLY file")
    header = data[:end].decode("latin1").split("\n")
    body = data[end + len(b"end_header"):]
    body = body[1:] if body[:1] == b"\r" else body
    body = body[1:] if body[:1] == b"\n" else body
    count, props = 0, []
    in_vertex = False
    for line in header:
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "element":
            in_vertex = parts[1] == "vertex"
            if in_vertex:
                count = int(parts[2])
        elif parts[0] == "property" and in_vertex:
            if parts[1] == "list":
                raise ValueError("list property in the vertex element is not supported")
            props.append((parts[1], parts[2]))
    fmt = "<" + "".join(PLY_FORMATS[t] for t, _ in props)
    stride = struct.calcsize(fmt)
    if count == 0:
        return np.zeros((0, 3)), None
    values = [struct.unpack_from(fmt, body, i * stride) for i in range(count)]
    names = [n for _, n in props]
    xi, yi, zi = names.index("x"), names.index("y"), names.index("z")
    xyz = np.array([[v[xi], v[yi], v[zi]] for v in values], float)
    if all(c in names for c in ("red", "green", "blue")):
        ri, gi, bi = names.index("red"), names.index("green"), names.index("blue")
        rgb = np.array([[v[ri], v[gi], v[bi]] for v in values], float)
    else:
        rgb = None
    return xyz, rgb


def load_dataset(src):
    """Returns (transforms dict, read(name) -> bytes, has(name) -> bool)."""
    if os.path.isdir(src):
        root = src if os.path.exists(os.path.join(src, "transforms.json")) else os.path.join(src, "dataset")
        def read(name):
            with open(os.path.join(root, name), "rb") as f:
                return f.read()
        def has(name):
            return os.path.exists(os.path.join(root, name))
    else:
        z = zipfile.ZipFile(src)
        names = z.namelist()
        prefix = "dataset/" if "dataset/transforms.json" in names else ""
        def read(name):
            return z.read(prefix + name)
        def has(name):
            return (prefix + name) in names
    return json.loads(read("transforms.json")), read, has


def convert(src, out_dir):
    t, read, has = load_dataset(src)
    frames = t["frames"]
    sparse = os.path.join(out_dir, "sparse", "0")
    os.makedirs(sparse, exist_ok=True)
    os.makedirs(os.path.join(out_dir, "images"), exist_ok=True)

    cameras, cam_lines, img_lines = {}, [], []
    for n, f in enumerate(frames, start=1):
        key = (int(f["w"]), int(f["h"]), round(f["fl_x"], 6), round(f["fl_y"], 6), round(f["cx"], 6), round(f["cy"], 6))
        if key not in cameras:
            cameras[key] = len(cameras) + 1
            w, h, fx, fy, cx, cy = key[0], key[1], f["fl_x"], f["fl_y"], f["cx"], f["cy"]
            cam_lines.append(f"{cameras[key]} PINHOLE {w} {h} {fx:.9f} {fy:.9f} {cx:.9f} {cy:.9f}")
        R, tvec, _ = world_to_camera(f["transform_matrix"])
        qw, qx, qy, qz = quat_from_rotation(R)
        name = os.path.basename(f["file_path"])
        img_lines.append(f"{n} {qw:.12f} {qx:.12f} {qy:.12f} {qz:.12f} {tvec[0]:.9f} {tvec[1]:.9f} {tvec[2]:.9f} {cameras[key]} {name}")
        img_lines.append("")
        with open(os.path.join(out_dir, "images", name), "wb") as fh:
            fh.write(read(f["file_path"]))

    point_lines = []
    if has("sparse.ply") or has("init.ply"):
        xyz, rgb = read_ply_points(read("sparse.ply" if has("sparse.ply") else "init.ply"))
        if rgb is None:
            rgb = np.full((len(xyz), 3), 128.0)
        for pid, (p, c) in enumerate(zip(xyz, rgb), start=1):
            point_lines.append(f"{pid} {p[0]:.9f} {p[1]:.9f} {p[2]:.9f} {int(c[0])} {int(c[1])} {int(c[2])} 1.0")

    with open(os.path.join(sparse, "cameras.txt"), "w") as fh:
        fh.write("# Camera list with one line of data per camera\n")
        fh.write("\n".join(cam_lines) + "\n")
    with open(os.path.join(sparse, "images.txt"), "w") as fh:
        fh.write("# Image list with two lines of data per image\n")
        fh.write("\n".join(img_lines) + "\n")
    with open(os.path.join(sparse, "points3D.txt"), "w") as fh:
        fh.write("# 3D point list with one line of data per point\n")
        fh.write("\n".join(point_lines) + ("\n" if point_lines else ""))
    return {"images": len(frames), "cameras": len(cameras), "points": len(point_lines)}


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    counts = convert(sys.argv[1], sys.argv[2])
    print(f"wrote {counts['images']} images, {counts['cameras']} cameras, {counts['points']} points to {sys.argv[2]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
