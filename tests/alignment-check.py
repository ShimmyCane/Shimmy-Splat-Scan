#!/usr/bin/env python3
"""Checks for aligning walks by their printed cards, on two synthetic walks with known truth.

Usage: python3 tests/alignment-check.py   (about a minute; writes to a temporary folder)

tools/markers/make_test_walks.py makes two walks of one room. Each has its own ARKit frame and its
own scale error, and both see the same printed cards. The checks run the real steps (detect_cards,
align_walks, merge_walks, scale_check) and compare the results with the truth.

Synthetic only: no ARKit drift, lens distortion, motion blur or furniture. This tests the maths, not
a phone recording. Distances are printed in feet and inches, as on the sheets.
"""
import math
import os
import shutil
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tools", "markers"))
sys.path.insert(0, os.path.join(HERE, "..", "tools"))
import align_walks  # noqa: E402
import detect_cards  # noqa: E402
import make_test_walks  # noqa: E402
import merge_walks  # noqa: E402
import scale_check  # noqa: E402
import scale_sheet  # noqa: E402
from makescan_to_colmap import read_ply_points  # noqa: E402

FAILS = 0
INCH = 0.0254          # the project's accuracy target: plus or minus one inch


def check(name, ok, detail=""):
    global FAILS
    if not ok:
        FAILS += 1
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))


def inches(metres):
    return scale_check.feet_inches(metres)


def main():
    tmp = tempfile.mkdtemp(prefix="alignment-check-")
    try:
        walks, truth = make_test_walks.make(tmp, 24)

        # ---- 1. detection: every card is decoded in both walks
        obs = {}
        for label in ("A", "B"):
            obs[label], _ = detect_cards.run(walks[label], os.path.join(tmp, f"obs_{label}.json"))
            counts = {cid: sum(1 for o in obs[label] if o["id"] == cid) for cid in range(4)}
            check(f"walk {label}: every card is decoded in at least 5 frames", min(counts.values()) >= 5, str(counts))

        # ---- 2. scale: each walk's own scale error is recovered
        for label in ("A", "B"):
            s_est, _ = align_walks.walk_scale(obs[label])
            s_true = truth["walks"][label]["scale"]
            err = abs(s_est - s_true) / s_true
            check(f"walk {label}: scale recovered as {s_est:.4f} (true {s_true:.2f})", err < 0.005,
                  f"error {100 * err:.2f} %")

        # ---- 2b. the graphical scale sheet: detected, the print check reads 1, and it sets each walk's scale
        sheet = scale_sheet.sheet_config()
        for label in ("A", "B"):
            seen = {cid: sum(1 for o in obs[label] if o["id"] == cid) for cid in sheet["ids"]}
            check(f"walk {label}: both scale sheet markers are decoded in at least 5 frames", min(seen.values()) >= 5, str(seen))
            chk = scale_sheet.print_check(obs[label], sheet["ids"], sheet["baseline_m"])
            check(f"walk {label}: scale sheet print check is 1.000 within 1% ({chk['ratio']:.4f})" if chk else
                  f"walk {label}: scale sheet print check ran", bool(chk) and abs(chk["ratio"] - 1.0) < 0.01)
            info = align_walks.walk_scale_info(obs[label])
            s_true = truth["walks"][label]["scale"]
            check(f"walk {label}: scale taken from the sheet ({info['scale']:.4f}, true {s_true:.2f}, "
                  f"cards alone {info['card_scale']:.4f})",
                  info["source"] == "scale sheet" and abs(info["scale"] - s_true) / s_true < 0.005)

        # ---- 3. alignment: walk B's transform into walk A's frame (which is the room frame)
        walk_list = [("A", obs["A"]), ("B", obs["B"])]
        alignment = align_walks.align_walks(walk_list)
        T_B = np.asarray(alignment["walks"][1]["transform"], float)
        R_true = np.array(truth["walks"]["B"]["R"], float)
        t_true = np.array(truth["walks"]["B"]["t"], float)
        rot_err = align_walks.angle_deg(R_true.T @ T_B[:3, :3])
        t_err = float(np.linalg.norm(T_B[:3, 3] - t_true))
        check(f"walk B aligned to A: rotation error {rot_err:.3f} deg", rot_err < 0.5)
        check(f"walk B aligned to A: position error {inches(t_err)}", t_err < INCH, inches(t_err))
        check("no card was dropped from the fit", not alignment["walks"][1]["dropped"],
              str(alignment["walks"][1]["dropped"]))

        # ---- 4. merge: one dataset in the room frame, checked by detecting the cards again
        out = os.path.join(tmp, "merged")
        result = merge_walks.merge(alignment, out, [walks["A"], walks["B"]])
        check(f"merged dataset has all {result['frames']} frames from both walks", result["frames"] == 48,
              str(result["frames"]))
        merged_obs, _ = detect_cards.run(out, os.path.join(tmp, "obs_merged.json"))

        by_id = {}
        for o in align_walks.frontal(merged_obs):
            by_id.setdefault(o["id"], []).append(o)
        worst_c, worst_h = 0.0, 0.0
        for cid, items in sorted(by_id.items()):
            # the same frontal sightings the alignment uses (oblique ones are left out; see align_walks.py)
            centre = np.median(np.array([o["card_centre_world"] for o in items]), axis=0)
            worst_c = max(worst_c, float(np.linalg.norm(centre - np.array(truth["cards"][str(cid)]["centre"]))))
            x_axes = np.array([np.asarray(o["c2w_cv"], float)[:3, :3] @ np.asarray(o["Rc"], float)[:, 0]
                               for o in items])
            xm = x_axes.mean(axis=0)
            xm /= np.linalg.norm(xm)
            phi_est = math.atan2(xm[2], xm[0])
            d_phi = abs((phi_est - truth["cards"][str(cid)]["heading"] + math.pi) % (2 * math.pi) - math.pi)
            worst_h = max(worst_h, math.degrees(d_phi))
        check(f"merged: each card's centre is within 1 in of the truth (worst {inches(worst_c)})",
              worst_c < INCH, inches(worst_c))
        check(f"merged: each card's heading is within 0.5 deg (worst {worst_h:.2f} deg)", worst_h < 0.5)

        s_merged, _ = align_walks.walk_scale(merged_obs)
        check(f"merged: one scale for both walks ({s_merged:.4f}, want 1.000)", abs(s_merged - 1.0) < 0.003)

        xyz, _ = read_ply_points(open(os.path.join(out, "sparse.ply"), "rb").read())
        lo, hi = make_test_walks.ROOM_MIN - INCH, make_test_walks.ROOM_MAX + INCH
        inside = np.all((xyz >= lo) & (xyz <= hi), axis=1)
        check(f"merged: all {len(xyz)} sparse points lie on the room walls and floor (within 1 in)",
              bool(inside.all()), f"{int((~inside).sum())} outside")

        # ---- 5. negative cases: the scale step matters, one bad sighting does not matter, no shared card is refused
        unscaled = align_walks.align_walks(walk_list, scales={"A": 1.0, "B": 1.0})
        T_bad = np.asarray(unscaled["walks"][1]["transform"], float)
        t_bad = float(np.linalg.norm(T_bad[:3, 3] - t_true))
        check(f"without the scale step, walk B is off by {inches(t_bad)} (so the step is needed)",
              t_bad > INCH, inches(t_bad))

        bad_B = [dict(o) for o in obs["B"]]
        victim = next(o for o in bad_B if o["id"] == 2)
        outlier = dict(victim)
        outlier["tc"] = (np.asarray(victim["tc"], float) + np.array([0.4, 0.0, 0.0])).tolist()
        bad_B.append(outlier)
        with_bad = align_walks.align_walks([("A", obs["A"]), ("B", bad_B)])
        T_out = np.asarray(with_bad["walks"][1]["transform"], float)
        t_out = float(np.linalg.norm(T_out[:3, 3] - t_true))
        check(f"one bad card sighting (0.4 m off) moves walk B by only {inches(t_out)}", t_out < INCH,
              inches(t_out))

        sA = align_walks.card_sightings(obs["A"], 1.0)
        try:
            align_walks.align_pair(sA, {9: sA[0]})
            refused = False
        except ValueError:
            refused = True
        check("walks that share no printed card are refused, not guessed", refused)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("RESULT: all alignment checks passed" if FAILS == 0 else f"RESULT: {FAILS} alignment check(s) FAILED")
    return 0 if FAILS == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
