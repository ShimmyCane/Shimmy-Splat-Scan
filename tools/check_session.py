#!/usr/bin/env python3
"""Check a Shimmy Splat Scan phone session (spec makescan-session-v1) before anything else.

Usage:
    python3 check_session.py <session folder or .zip>

Prints PASS / WARN / FAIL lines and a summary. Exit code 1 if any FAIL.
Needs Python 3, numpy, and ffprobe (from ffmpeg) on PATH.
"""
import json
import math
import os
import subprocess
import sys
import tempfile
import zipfile

import numpy as np

FT_PER_M = 3.28084


class Report:
    def __init__(self):
        self.fails = 0

    def _line(self, level, msg):
        print(f"{level:<5} {msg}")

    def ok(self, msg):
        self._line("PASS", msg)

    def warn(self, msg):
        self._line("WARN", msg)

    def fail(self, msg):
        self.fails += 1
        self._line("FAIL", msg)

    def info(self, msg):
        self._line("INFO", msg)


def extract_zip(path, dest):
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            if name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
                raise SystemExit(f"Refusing unsafe name in zip: {name}")
        z.extractall(dest)


def find_session_dir(root):
    if os.path.isfile(os.path.join(root, "session.json")):
        return root
    for entry in sorted(os.listdir(root)):
        sub = os.path.join(root, entry)
        if os.path.isfile(os.path.join(sub, "session.json")):
            return sub
    return None


def read_jsonl(path):
    out = []
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            out.append((n, json.loads(line)))
    return out


def probe_video(path):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v", "-count_frames",
           "-show_entries", "stream=codec_name,width,height,nb_read_frames,has_b_frames",
           "-of", "json", path]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or "ffprobe failed")
    streams = json.loads(res.stdout).get("streams", [])
    if not streams:
        raise RuntimeError("no video stream")
    s = streams[0]
    return {
        "codec": s.get("codec_name"),
        "width": s.get("width"),
        "height": s.get("height"),
        "frames": int(s.get("nb_read_frames", 0) or 0),
        "b_frames": int(s.get("has_b_frames", 0) or 0),
    }


def check(folder, r):
    # 1. session.json
    try:
        with open(os.path.join(folder, "session.json"), encoding="utf-8") as f:
            sj = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        r.fail(f"session.json does not parse: {e}")
        return
    video = sj.get("video", {})
    if sj.get("format") != "makescan-session-v1":
        r.fail(f"format is {sj.get('format')!r}, expected makescan-session-v1")
        return
    missing = [k for k in ("width", "height", "fps_written") if video.get(k) is None]
    if missing:
        r.fail(f"session.json video is missing {', '.join(missing)}")
        return
    r.ok("session.json parses and has the format and video fields")
    w, h, fps = int(video["width"]), int(video["height"]), float(video["fps_written"])

    # 2. ended_reason
    reason = sj.get("ended_reason")
    if reason is None:
        r.warn("ended_reason is null: recording did not stop cleanly")
    elif reason != "user":
        r.warn(f"recording ended for reason: {reason}")
    else:
        r.ok("recording ended by the user")

    # 3. poses.jsonl: parses, i runs 0.. with no gaps, pts strictly increases
    poses_name = sj.get("files", {}).get("poses", "poses.jsonl")
    try:
        poses = [p for _, p in read_jsonl(os.path.join(folder, poses_name))]
    except (OSError, json.JSONDecodeError) as e:
        r.fail(f"{poses_name} does not parse: {e}")
        return
    if not poses:
        r.fail("poses.jsonl has no lines")
        return
    bad_i = next((k for k, p in enumerate(poses) if p.get("i") != k), None)
    if bad_i is not None:
        r.fail(f"poses.jsonl: index gap at line {bad_i + 1} (i={poses[bad_i].get('i')}, expected {bad_i})")
    else:
        r.ok(f"poses.jsonl: {len(poses)} lines, i runs 0..{len(poses) - 1} with no gaps")
    bad_pts = next((k for k in range(1, len(poses)) if not poses[k]["pts"] > poses[k - 1]["pts"]), None)
    if bad_pts is not None:
        r.fail(f"pts does not increase at frame {poses[bad_pts]['i']}")
    else:
        r.ok("pts strictly increases")

    # 4. dropped-frame gaps
    pts = np.array([p["pts"] for p in poses], float)
    gaps = int(np.sum(np.diff(pts) > 1.5 / fps))
    if gaps:
        r.warn(f"{gaps} dropped-frame gaps (pts jumps more than 1.5 frame intervals)")
    else:
        r.ok("no dropped-frame gaps in pts")

    # 5. video
    video_name = video.get("file", "capture.mp4")
    try:
        info = probe_video(os.path.join(folder, video_name))
    except (OSError, RuntimeError) as e:
        r.fail(f"ffprobe on {video_name} failed: {e}")
        info = None
    if info:
        probs = []
        if info["codec"] != "h264":
            probs.append(f"codec is {info['codec']}, expected h264")
        if (info["width"], info["height"]) != (w, h):
            probs.append(f"video is {info['width']}x{info['height']}, session.json says {w}x{h}")
        if info["b_frames"] != 0:
            probs.append(f"video has B-frames ({info['b_frames']})")
        if info["frames"] != len(poses):
            probs.append(f"video has {info['frames']} frames, poses.jsonl has {len(poses)} lines")
        if probs:
            for p in probs:
                r.fail(p)
        else:
            r.ok(f"video: h264 {w}x{h}, {info['frames']} frames, no B-frames, matches poses")

    # 6-8. matrices, intrinsics, jumps; collect positions
    T = np.array([p["T"] for p in poses], float)
    if T.shape[1] != 16:
        r.fail("T does not have 16 numbers")
        return
    Ms = T.reshape(-1, 4, 4)
    bad_mat = None
    for k, M in enumerate(Ms):
        R = M[:3, :3]
        if not np.allclose(M[3], [0, 0, 0, 1], atol=1e-6):
            bad_mat = (poses[k]["i"], "last row is not 0 0 0 1")
            break
        if np.max(np.abs(R.T @ R - np.eye(3))) >= 1e-3 or abs(np.linalg.det(R) - 1) >= 1e-3:
            bad_mat = (poses[k]["i"], "rotation part is not orthonormal with det 1")
            break
    if bad_mat:
        r.fail(f"frame {bad_mat[0]}: {bad_mat[1]}")
    else:
        r.ok("every T is a proper rigid transform")

    K = np.array([p["K"] for p in poses], float)
    if info:
        bad_k = None
        for k, p in enumerate(poses):
            fxk, fyk, cxk, cyk = K[k]
            if not (0.5 * w < fxk < 2 * w) or abs(cxk - w / 2) >= 0.1 * w or abs(cyk - h / 2) >= 0.1 * h:
                bad_k = p["i"]
                break
        if bad_k is not None:
            r.fail(f"frame {bad_k}: intrinsics out of range for {w}x{h}")
        else:
            r.ok("every K is within range for the video size")
        r.info(f"fx range {K[:, 0].min():.1f} .. {K[:, 0].max():.1f} px (autofocus drift)")

    pos = Ms[:, :3, 3]
    steps = np.linalg.norm(np.diff(pos, axis=0), axis=1) if len(pos) > 1 else np.zeros(0)
    jumps = [int(poses[k + 1]["i"]) for k in np.where(steps > 0.20)[0]]
    if jumps:
        shown = ", ".join(str(j) for j in jumps[:10])
        r.warn(f"{len(jumps)} position jumps over 0.20 m (likely relocalization), frames: {shown}")
    else:
        r.ok("no position jumps over 0.20 m")

    # 9. tracking
    reasons = {}
    normal = 0
    for p in poses:
        if p.get("track") == "normal":
            normal += 1
        key = p.get("track") if p.get("reason") is None else f"{p.get('track')}/{p.get('reason')}"
        reasons[key] = reasons.get(key, 0) + 1
    pct = 100.0 * normal / len(poses)
    line = f"tracking: {pct:.1f}% normal; " + ", ".join(f"{k}: {v}" for k, v in sorted(reasons.items()))
    (r.ok if pct >= 90 else r.warn)(line)

    # 10. summary
    duration = float(sj.get("duration_s") or pts[-1])
    path_len = float(steps.sum())
    lo, hi = pos.min(axis=0), pos.max(axis=0)
    size = hi - lo
    r.info(f"duration {duration:.1f} s, frames {len(poses)}, path length {path_len:.2f} m")
    r.info("bounding box of camera positions: " + " x ".join(
        f"{s:.2f} m ({s * FT_PER_M:.1f} ft)" for s in size))
    if info:
        mb = os.path.getsize(os.path.join(folder, video_name)) / 1e6
        r.info(f"video size {mb:.1f} MB")

    # 11. planes
    planes_name = sj.get("files", {}).get("planes", "planes.json")
    ppath = os.path.join(folder, planes_name)
    if not os.path.isfile(ppath):
        r.warn(f"{planes_name} is missing")
    else:
        try:
            with open(ppath, encoding="utf-8") as f:
                planes = json.load(f).get("planes", [])
        except (OSError, json.JSONDecodeError) as e:
            r.fail(f"{planes_name} does not parse: {e}")
            planes = None
        if planes is not None:
            counts = {}
            for pl in planes:
                c = pl.get("classification", "none")
                counts[c] = counts.get(c, 0) + 1
            r.info("planes by classification: " + (", ".join(f"{k} {v}" for k, v in sorted(counts.items())) or "none"))
            if counts.get("wall", 0) == 0:
                r.warn("no walls detected")
            else:
                r.ok(f"{counts['wall']} wall plane(s) found")

    # 12. points
    pname = sj.get("files", {}).get("points", "points.jsonl")
    qpath = os.path.join(folder, pname)
    if not os.path.isfile(qpath):
        r.warn(f"{pname} is missing (the sparse cloud will be empty)")
    else:
        try:
            lines = read_jsonl(qpath)
        except (OSError, json.JSONDecodeError) as e:
            r.fail(f"{pname} does not parse: {e}")
            lines = None
        if lines is not None:
            frame_set = {p["i"] for p in poses}
            problems = []
            all_ids = set()
            for n, rec in lines:
                i = rec.get("i")
                ids = rec.get("ids", [])
                xyz = rec.get("xyz", [])
                if i is None or i % 10 != 0 or i not in frame_set:
                    problems.append(f"line {n}: i={i} is not a written frame that is a multiple of 10")
                if len(xyz) != 3 * len(ids):
                    problems.append(f"line {n}: len(xyz) != 3 * len(ids)")
                all_ids.update(ids)
            if problems:
                r.fail(problems[0] + (f" (+{len(problems) - 1} more)" if len(problems) > 1 else ""))
            else:
                r.ok(f"points.jsonl: {len(lines)} lines, {len(all_ids)} unique point ids")


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    target = os.path.abspath(sys.argv[1])
    tmp = None
    if os.path.isfile(target) and target.lower().endswith(".zip"):
        tmp = tempfile.mkdtemp(prefix="check-session-")
        extract_zip(target, tmp)
        root = tmp
    elif os.path.isdir(target):
        root = target
    else:
        print(f"FAIL  not a folder or .zip: {target}")
        return 1

    r = Report()
    try:
        folder = find_session_dir(root)
        if folder is None:
            r.fail("no session.json at the top level or one folder down")
        else:
            r.info(f"session: {os.path.basename(folder)}")
            check(folder, r)
    finally:
        if tmp:
            import shutil
            shutil.rmtree(tmp, ignore_errors=True)
    print("RESULT: " + ("FAILED" if r.fails else "no FAIL lines"))
    return 1 if r.fails else 0


if __name__ == "__main__":
    sys.exit(main())
