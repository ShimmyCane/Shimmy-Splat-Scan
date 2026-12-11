#!/usr/bin/env python3
"""Checks for the printed marker cards and the scale check. Run: python3 tests/markers-check.py

No phone or room needed. Checks: the config is in inches and US Letter; each card decodes to its ID at
300 dpi, its marker is 3.0 in, and nothing is printed just under the marker; the PDF has the right
pages and page size and, if pdftoppm is installed, the printed page decodes with 3.0 in markers; a
projected card gives back its pose, with and without pixel noise; the scale check recovers a known 3%
ARKit scale error; the drift and tape checks; and the feet-and-inches text.
"""
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MARKERS = os.path.join(HERE, "..", "tools", "markers")
sys.path.insert(0, MARKERS)
import make_cards  # noqa: E402
import make_scale_sheet  # noqa: E402
import scale_check  # noqa: E402
import scale_sheet  # noqa: E402
from markers_lib import (METRES_PER_INCH, camera_matrix, detector, load_config,  # noqa: E402
                         marker_corners_m, pose_of_card)

FAILS = 0


def check(name, ok, detail=""):
    global FAILS
    if not ok:
        FAILS += 1
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))


def look_at(cam, target):
    """Camera-to-world rotation (OpenCV: x right, y down, z forward) from cam towards target."""
    z = target - cam
    z = z / np.linalg.norm(z)
    x = np.cross(np.array([0.0, -1.0, 0.0]), z)
    x = x / np.linalg.norm(x)
    y = np.cross(z, x)
    return np.column_stack([x, y, z])


def synthetic_observations(cards, cameras, arkit_scale):
    """Cards fixed in the real world (metres). ARKit positions are real / arkit_scale."""
    obs = []
    mid = np.mean(list(cards.values()), axis=0)
    for f, C in enumerate(cameras):
        R = look_at(C, mid)
        for cid, P in cards.items():
            obs.append({
                "frame": f, "id": cid,
                "cam_in_card": (C - P).tolist(),           # real metres
                "cam_world": (C / arkit_scale).tolist(),   # ARKit units
                "c2w_cv": np.hstack([R, (C / arkit_scale).reshape(3, 1)]).tolist(),
                "tc": (R.T @ (P - C)).tolist(),            # card centre in the camera frame, real metres
            })
    return obs


def test_config():
    cfg = load_config()
    check("cards.json: marker is 3.0 in", abs(cfg["marker_in"] - 3.0) < 1e-9, str(cfg["marker_in"]))
    check("cards.json: card is 4.5 in", abs(cfg["card_in"] - 4.5) < 1e-9, str(cfg["card_in"]))
    check("cards.json: sheet is US Letter", cfg["page"] == "Letter", cfg["page"])
    check("load_config converts inches to metres",
          abs(cfg["marker_m"] - 3.0 * METRES_PER_INCH) < 1e-12
          and abs(cfg["card_m"] - 4.5 * METRES_PER_INCH) < 1e-12)
    return cfg


def test_card_decode(cfg):
    det = detector(cfg)
    dpi = cfg["dpi"]
    marker_px = round(cfg["marker_in"] * dpi)
    bad, sides, gap_ok = [], [], True
    img = None
    for mid in cfg["ids"]:
        img = np.array(make_cards.make_card(cfg, mid))
        corners, ids, _ = det.detectMarkers(img)
        found = [] if ids is None else ids.ravel().tolist()
        if found != [mid]:
            bad.append((mid, found))
        for c in corners:
            q = c.reshape(4, 2)
            sides.append(float(np.linalg.norm(q[0] - q[1])))
        margin = (img.shape[0] - marker_px) // 2
        below = img[margin + marker_px + 2: margin + marker_px + round(0.12 * dpi)]
        gap_ok = gap_ok and int(below.min()) == 255
    check("every card decodes to its own ID at 300 dpi", not bad, "" if not bad else str(bad))
    check("card is 4.5 in square", img.shape == (round(4.5 * dpi), round(4.5 * dpi)), str(img.shape))
    check("marker side is 3.0 in (within 1%)",
          bool(sides) and all(abs(s - marker_px) <= 0.01 * marker_px for s in sides),
          f"min {min(sides):.1f}, max {max(sides):.1f} px, expected {marker_px}")
    check("nothing printed just under the marker", gap_ok)


def test_pose():
    K = camera_matrix(1500.0, 1500.0, 960.0, 720.0)
    Rc = cv2.Rodrigues(np.radians(np.array([20.0, 10.0, 0.0])))[0]
    tc = np.array([0.10, -0.05, 1.2])
    cfg = load_config()
    obj = marker_corners_m(cfg["marker_m"]) @ Rc.T + tc
    px, _ = cv2.projectPoints(obj, np.zeros(3), np.zeros(3), K, None)
    R, t = pose_of_card(px, cfg["marker_m"], K)
    err_t, err_r = float(np.abs(t - tc).max()), float(np.abs(R - Rc).max())
    check("PnP returns the true card pose (no noise)", err_t < 1e-6 and err_r < 1e-6,
          f"translation {err_t:.1e} m, rotation {err_r:.1e}")
    rng = np.random.default_rng(3)
    _, t2 = pose_of_card(px + rng.normal(0.0, 0.3, px.shape), cfg["marker_m"], K)
    err = float(np.linalg.norm(t2 - tc))
    check("PnP with 0.3 px corner noise is within 1 cm at 1.2 m", err < 0.01, f"{err * 1000:.1f} mm")


def test_pdf(cfg):
    tmp = tempfile.mkdtemp(prefix="markers-pdf-")
    try:
        pdf = os.path.join(tmp, "markers.pdf")
        r = subprocess.run([sys.executable, os.path.join(MARKERS, "make_cards.py"), pdf],
                           capture_output=True, text=True)
        ok = r.returncode == 0 and os.path.exists(pdf)
        check("make_cards.py writes the PDF", ok, r.stderr.strip()[-200:])
        if not ok:
            return
        data = open(pdf, "rb").read()
        want = math.ceil(len(cfg["ids"]) / 2)
        pages = len(re.findall(rb"/Type\s*/Page(?!s)", data))
        check("one sheet per two cards", pages == want, f"{pages} pages, want {want}")
        box = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]", data)
        if box:
            w, h = float(box.group(1)), float(box.group(2))
            check("PDF page is US Letter, 8.5 x 11 in", abs(w - 612) < 0.5 and abs(h - 792) < 0.5,
                  f"{w:g} x {h:g} pt")
        else:
            check("PDF page is US Letter, 8.5 x 11 in", False, "no MediaBox found")
        if not shutil.which("pdftoppm"):
            print("SKIP printed-page check: pdftoppm is not installed")
            return
        subprocess.run(["pdftoppm", "-r", "300", "-gray", "-f", "1", "-l", "1", "-png", pdf,
                        os.path.join(tmp, "page")], check=True)
        png = [n for n in os.listdir(tmp) if n.startswith("page") and n.endswith(".png")]
        page = cv2.imread(os.path.join(tmp, png[0]), cv2.IMREAD_GRAYSCALE)
        check("printed page is 2550 x 3300 px at 300 dpi", page.shape == (3300, 2550), str(page.shape))
        corners, ids, _ = detector(cfg).detectMarkers(page)
        found = sorted(ids.ravel().tolist()) if ids is not None else []
        check("printed page 1 decodes its first two IDs", found == sorted(cfg["ids"][:2]), str(found))
        marker_px = round(cfg["marker_in"] * cfg["dpi"])
        sides = [float(np.linalg.norm(c.reshape(4, 2)[0] - c.reshape(4, 2)[1])) for c in corners]
        check("printed markers are 3.0 in (within 1%)",
              bool(sides) and all(abs(s - marker_px) <= 0.01 * marker_px for s in sides),
              ", ".join(f"{s:.1f}" for s in sides) + " px")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_scale():
    tmp = tempfile.mkdtemp(prefix="markers-scale-")
    try:
        cards = {0: np.array([0.0, 0.0, 0.0]), 1: np.array([1.0, 0.0, 0.0])}
        rng = np.random.default_rng(11)
        cameras = [np.array([rng.uniform(-1.5, 2.5), rng.uniform(0.8, 1.6), rng.uniform(-2.5, -0.5)])
                   for _ in range(30)]
        obs = synthetic_observations(cards, cameras, 1.03)
        obs_path = os.path.join(tmp, "obs.json")
        with open(obs_path, "w") as fh:
            json.dump({"observations": obs}, fh)
        res = scale_check.run(obs_path)
        check("scale check recovers a 3% ARKit scale error",
              res is not None and abs(res["scale"] - 1.03) < 1e-6,
              f"{res['scale']:.6f}" if res else "no result")
        check("drift is zero for noise-free views",
              res is not None and bool(res["drift"])
              and max(d["spread_m"] for d in res["drift"].values()) < 1e-6)
        rows = scale_check.tape_check(obs, [{"a": 0, "b": 1, "inches": 39.37}])
        check("tape check: cards 1 m apart, image gives 1 m",
              bool(rows) and abs(rows[0][4] - 1.0) < 1e-9 and abs(rows[0][3] - 39.37 * METRES_PER_INCH) < 1e-12,
              f"image {rows[0][4]:.6f} m" if rows else "no rows")
        tape_path = os.path.join(tmp, "tape.json")
        with open(tape_path, "w") as fh:
            json.dump({"pairs": [{"a": 0, "b": 1, "inches": 39.37}]}, fh)
        check("scale check prints the tape line without error",
              scale_check.run(obs_path, tape_path) is not None)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_sheet():
    cfg = load_config()
    sh = cfg["scale_sheet"]
    img, centres = make_scale_sheet.make_sheet(cfg)
    arr = np.array(img)
    dpi = cfg["dpi"]
    check("scale sheet page is Letter landscape at 300 dpi", arr.shape == (2550, 3300), str(arr.shape))
    corners, ids, _ = detector(cfg).detectMarkers(arr)
    found = {} if ids is None else {int(i): c.reshape(4, 2) for i, c in zip(ids.ravel(), corners)}
    check("scale sheet decodes both marker IDs", sorted(found) == sorted(sh["ids"]), str(sorted(found)))
    if sorted(found) == sorted(sh["ids"]):
        sides = [float(np.linalg.norm(q[0] - q[1])) for q in found.values()]
        want = sh["marker_in"] * dpi
        check("scale sheet markers are 2.0 in (within 1%)", all(abs(x - want) <= 0.01 * want for x in sides),
              ", ".join(f"{x:.1f}" for x in sides) + " px")
        c0, c1 = (found[i].mean(axis=0) for i in sh["ids"])
        base_in = float(np.linalg.norm(c1 - c0)) / dpi
        check("scale sheet marker centres are 8.000 in apart (within 0.01 in)", abs(base_in - sh["baseline_in"]) < 0.01,
              f"{base_in:.4f} in")
    # The known baseline fixes the scale: markers 8 in apart on the floor, ARKit 3% short, noise-free.
    L = sh["baseline_m"]
    cards = {sh["ids"][0]: np.array([0.0, 0.0, 0.0]), sh["ids"][1]: np.array([L, 0.0, 0.0])}
    rng = np.random.default_rng(21)
    cams = [np.array([rng.uniform(-1.0, 1.0), rng.uniform(0.8, 1.5), rng.uniform(-1.8, -0.6)]) for _ in range(30)]
    obs = synthetic_observations(cards, cams, 1.03)
    res = scale_sheet.sheet_scale(obs, sh["ids"], L, max_view_deg=89)
    check("sheet scale recovers a 3% ARKit scale error from the known baseline",
          res is not None and abs(res["scale"] - 1.03) < 1e-6, f"{res['scale']:.6f}" if res else "no result")
    chk = scale_sheet.print_check(obs, sh["ids"], L)
    check("print check reads 1.000 when the image baseline is the printed one",
          chk is not None and abs(chk["ratio"] - 1.0) < 1e-9, str(chk))
    few = scale_sheet.sheet_scale([o for o in obs if o["frame"] < 3], sh["ids"], L, max_view_deg=89)
    check("too few frame pairs: the sheet scale is not used", few is None)
    tmp = tempfile.mkdtemp(prefix="markers-sheet-")
    try:
        path = os.path.join(tmp, "obs.json")
        with open(path, "w") as fh:
            json.dump({"observations": obs, "scale_sheet": {"ids": sh["ids"], "baseline_m": L}}, fh)
        out = scale_check.run(path)
        check("scale_check uses the sheet scale when it is present",
              out is not None and out["sheet"] is not None and abs(out["scale"] - 1.03) < 1e-6)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_feet_inches():
    cases = [(4.0, "4.0 in"), (11.96, "1 ft 0.0 in"), (28.5, "2 ft 4.5 in"), (48.0, "4 ft 0.0 in"),
             (-6.3, "-6.3 in")]
    bad = []
    for inches, want in cases:
        got = scale_check.feet_inches(inches * METRES_PER_INCH)
        if got != want:
            bad.append((inches, got, want))
    check("feet-and-inches text", not bad, "" if not bad else str(bad))


def main():
    cfg = test_config()
    test_card_decode(cfg)
    test_pose()
    test_pdf(cfg)
    test_scale()
    test_sheet()
    test_feet_inches()
    print("RESULT: all checks passed" if FAILS == 0 else f"RESULT: {FAILS} check(s) FAILED")
    return 0 if FAILS == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
