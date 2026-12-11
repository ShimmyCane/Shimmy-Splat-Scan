#!/usr/bin/env python3
"""How far is ARKit's scale from the printed cards? And how steady is each card between views?

Usage: python3 tools/markers/scale_check.py <observations.json> [tape.json]

Method. Each card's pose comes from the image and the printed size, so the camera's distance to a
card is in real units whatever ARKit says. For two frames that both see the same card, the distance
between the camera positions from the card (real) and the distance between the ARKit camera
positions (ARKit units) give a scale ratio. The median over many frame pairs is the factor that
turns ARKit distances into real ones: multiply ARKit translations by it.

Drift. After that correction, each card's centre estimated from each frame should agree. The
spread (largest distance from the median) is a drift measure for that card. It only means something
for a walk that returns to where it saw the card.

Scale sheet. If the walk saw the printed graphical scale sheet (two markers a known 8 in apart,
ids in cards.json), its known baseline gives the scale directly (scale_sheet.py) and replaces the
card-pair estimate. The print check says whether the printed size and the detection agree.

Tape (optional). tape.json: {"pairs": [{"a": 0, "b": 1, "inches": 48}]}. Two cards seen in one
frame give a distance from the image alone. Measure the same two cards on the floor with a tape,
then compare. The ratio shows how far the printed size (and so the scale) is off.

Output is in feet and inches. Internal values stay in metres, because ARKit and the dataset use them.
"""
import itertools
import json
import sys

import os
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scale_sheet  # noqa: E402

METRES_PER_INCH = 0.0254


def feet_inches(metres):
    """'2 ft 4.5 in', or '4.5 in' under a foot. Rounds to 0.1 in first, so 11.96 in reads as '1 ft 0.0 in'."""
    total = round(abs(metres) / METRES_PER_INCH, 1)
    sign = "-" if metres < 0 else ""
    feet = int(total // 12)
    inches = round(total - 12 * feet, 1)
    if feet == 0:
        return f"{sign}{inches:.1f} in"
    return f"{sign}{feet} ft {inches:.1f} in"


def scale_ratios(obs, min_metric=0.2, min_arkit=0.05, max_pairs=20000, seed=7):
    """Real distance / ARKit distance for pairs of frames that see the same card (distances in metres)."""
    by_id = {}
    for o in obs:
        by_id.setdefault(o["id"], []).append(o)
    rng = np.random.default_rng(seed)
    ratios = []
    for group in by_id.values():
        pairs = [(a, b) for a, b in itertools.combinations(group, 2) if a["frame"] != b["frame"]]
        if len(pairs) > max_pairs:
            pairs = [pairs[i] for i in rng.choice(len(pairs), max_pairs, replace=False)]
        for a, b in pairs:
            metric = np.linalg.norm(np.array(a["cam_in_card"]) - np.array(b["cam_in_card"]))
            arkit = np.linalg.norm(np.array(a["cam_world"]) - np.array(b["cam_world"]))
            if metric >= min_metric and arkit >= min_arkit:
                ratios.append(metric / arkit)
    return np.array(ratios)


def card_drift(obs, scale):
    """Spread of each card's centre (metres) across its views, after the scale correction."""
    by_id = {}
    for o in obs:
        c2w = np.array(o["c2w_cv"])
        centre = c2w[:3, :3] @ np.array(o["tc"]) + scale * c2w[:3, 3]
        by_id.setdefault(o["id"], []).append((o["frame"], centre))
    out = {}
    for cid, items in by_id.items():
        if len(items) < 3:
            continue
        centres = np.array([c for _, c in items])
        med = np.median(centres, axis=0)
        out[cid] = {"views": len(items), "spread_m": float(np.linalg.norm(centres - med, axis=1).max())}
    return out


def tape_check(obs, tape_pairs):
    """For each tape pair seen together in a frame: (frame, a, b, measured metres, image metres)."""
    rows = []
    by_frame = {}
    for o in obs:
        by_frame.setdefault(o["frame"], {})[o["id"]] = o
    for pair in tape_pairs:
        a, b = pair["a"], pair["b"]
        measured_m = pair["inches"] * METRES_PER_INCH
        for frame in sorted(by_frame):
            cards = by_frame[frame]
            if a in cards and b in cards:
                d = float(np.linalg.norm(np.array(cards[a]["tc"]) - np.array(cards[b]["tc"])))
                rows.append((frame, a, b, measured_m, d))
    return rows


def run(obs_path, tape_path=None):
    with open(obs_path) as fh:
        data = json.load(fh)
    obs = data["observations"]
    sheet = data.get("scale_sheet") or scale_sheet.sheet_config()
    if len(obs) < 2:
        print("Not enough observations for a scale estimate.")
        return None
    ratios = scale_ratios(obs)
    if len(ratios) == 0:
        print("No frame pairs with enough baseline. Walk further between views of the same card.")
        return None
    s = float(np.median(ratios))
    lo, hi = np.percentile(ratios, [16, 84])
    print(f"scale pairs: {len(ratios)}; scale factor for ARKit positions: {s:.4f} "
          f"(16-84%: {lo:.4f}-{hi:.4f})")
    print(f"ARKit distances are {100 * (1 / s - 1):+.2f}% from the printed-card scale")
    print(f"multiply ARKit translations by {s:.4f} to correct them")
    sheet_res = None
    if sheet:
        chk = scale_sheet.print_check(obs, sheet["ids"], sheet["baseline_m"])
        if chk:
            print(f"scale sheet print check: {chk['frames']} frames see both markers; printed baseline / image "
                  f"baseline {chk['ratio']:.4f} (should be close to 1.0000)")
        sheet_res = scale_sheet.sheet_scale(obs, sheet["ids"], sheet["baseline_m"])
        if sheet_res:
            print(f"scale sheet: {sheet_res['pairs']} frame pairs; scale factor from the known "
                  f"{feet_inches(sheet['baseline_m'])} baseline: {sheet_res['scale']:.4f} "
                  f"(card pairs gave {s:.4f})")
            s = sheet_res["scale"]
            print(f"using the scale sheet: multiply ARKit translations by {s:.4f}")
        elif any(o["id"] in sheet["ids"] for o in obs):
            print("scale sheet seen but not enough frame pairs to use it (see both markers from more places)")
    drift = card_drift(obs, s)
    for cid in sorted(drift):
        d = drift[cid]
        print(f"card {cid}: {d['views']} views, drift spread {feet_inches(d['spread_m'])} after scale correction")
    if tape_path:
        with open(tape_path) as fh:
            pairs = json.load(fh)["pairs"]
        for frame, a, b, measured_m, image_m in tape_check(obs, pairs):
            print(f"tape {a}-{b}: measured {feet_inches(measured_m)}, image {feet_inches(image_m)}, "
                  f"measured / image {measured_m / image_m:.4f} (frame {frame})")
    return {"scale": s, "ratios": len(ratios), "drift": drift, "sheet": sheet_res}


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    run(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    return 0


if __name__ == "__main__":
    sys.exit(main())
