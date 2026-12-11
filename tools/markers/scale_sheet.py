"""The graphical scale sheet in the pose-correction step. See make_scale_sheet.py and README.md.

The sheet carries two ArUco markers (ids in cards.json "scale_sheet") whose centres are exactly
baseline_in apart. Two uses:

print_check: in a frame that sees both markers, the distance between them from the image alone,
    compared with the printed baseline. Near 1.000 means the print size and the marker detection agree.

sheet_scale: the scale factor for ARKit translations. A frame that sees marker A and another frame
    that sees marker B each place their marker in the walk's world as  s * T + R * tc  (T is the ARKit
    camera position, R * tc the PnP offset in real metres, s the unknown scale). The two markers must
    end up exactly baseline apart, which fixes s for that pair of frames. The median over many pairs
    is the sheet scale. A known printed length is a stronger anchor than the card-to-card ratio alone.

No cv2 here: observations come from detect_cards.py.
"""
import json
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
METRES_PER_INCH = 0.0254
MIN_PAIRS = 12           # fewer valid frame pairs than this and the sheet scale is not used


def sheet_config(path=None):
    """{'ids': [a, b], 'marker_m', 'baseline_m'} from cards.json, or None when the file has no sheet."""
    with open(path or os.path.join(HERE, "cards.json")) as fh:
        s = json.load(fh).get("scale_sheet")
    if not s:
        return None
    return {"ids": list(s["ids"]), "marker_m": s["marker_in"] * METRES_PER_INCH,
            "baseline_m": s["baseline_in"] * METRES_PER_INCH}


def _view_deg(o):
    c = np.asarray(o["cam_in_card"], float)
    return math.degrees(math.acos(min(1.0, abs(c[2]) / np.linalg.norm(c))))


def print_check(obs, ids, baseline_m):
    """Median of (printed baseline / image baseline) over frames that see both markers, or None."""
    by_frame = {}
    for o in obs:
        if o["id"] in ids:
            by_frame.setdefault(o["frame"], {})[o["id"]] = o
    ratios = []
    for cards in by_frame.values():
        if ids[0] in cards and ids[1] in cards:
            d = float(np.linalg.norm(np.array(cards[ids[0]]["tc"]) - np.array(cards[ids[1]]["tc"])))
            if d > 0:
                ratios.append(baseline_m / d)
    if not ratios:
        return None
    return {"frames": len(ratios), "ratio": float(np.median(ratios)),
            "spread": float(np.percentile(ratios, 84) - np.percentile(ratios, 16)) / 2}


def sheet_scale(obs, ids, baseline_m, max_view_deg=50.0, min_move_m=0.15, max_pairs=20000, seed=7):
    """Scale for ARKit translations from the known marker baseline: {'scale', 'pairs'} or None."""
    A = [o for o in obs if o["id"] == ids[0] and _view_deg(o) <= max_view_deg]
    B = [o for o in obs if o["id"] == ids[1] and _view_deg(o) <= max_view_deg]
    if not A or not B:
        return None

    def parts(o):
        M = np.asarray(o["c2w_cv"], float)
        return M[:3, 3], M[:3, :3] @ np.asarray(o["tc"], float)

    pa, pb = [parts(o) for o in A], [parts(o) for o in B]
    idx = [(i, j) for i in range(len(A)) for j in range(len(B)) if A[i]["frame"] != B[j]["frame"]]
    if len(idx) > max_pairs:
        pick = np.random.default_rng(seed).choice(len(idx), max_pairs, replace=False)
        idx = [idx[k] for k in pick]
    roots = []
    for i, j in idx:
        u = pa[i][0] - pb[j][0]
        v = pa[i][1] - pb[j][1]
        a = float(u @ u)
        if math.sqrt(a) < min_move_m:
            continue                              # same spot: the pair says nothing about scale
        b, c = float(u @ v), float(v @ v) - baseline_m ** 2
        disc = b * b - a * c
        if disc < 0:
            continue
        cand = [(-b + sg * math.sqrt(disc)) / a for sg in (1.0, -1.0)]
        cand = [r for r in cand if 0.5 < r < 2.0]
        if cand:
            roots.append(min(cand, key=lambda r: abs(r - 1.0)))
    if len(roots) < MIN_PAIRS:
        return None
    return {"scale": float(np.median(roots)), "pairs": len(roots)}
