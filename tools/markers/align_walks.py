#!/usr/bin/env python3
"""Line up several walks of one room by their printed cards, and say how well they agree.

Usage: python3 tools/markers/align_walks.py <alignment.json> <obs_A.json> <obs_B.json> [...]

The observation files come from tools/markers/detect_cards.py, one per walk. The first walk is the
reference. For each walk:
  1. Scale. The factor that turns that walk's ARKit distances into real ones: from the graphical scale sheet (a known printed baseline, scale_sheet.py) when the walk saw it, otherwise from card pairs (scale_check.py).
  2. Card frames. Each card gives a frame in the walk's world: its centre and its two flat axes.
     Its centre is the median of its sightings, and its rotation is averaged over the sightings
     near that median, so one bad detection does not move the card.
  3. Rigid transform. The cards that a walk and the reference both see fix a rotation and a
     translation (a Kabsch fit over each card's centre and two axis points). A card that disagrees
     with the fit by more than TOL_M is dropped, and the fit is repeated.

Output: alignment.json. Each walk gets its scale and a 4x4 transform from its corrected world into
the reference frame, plus the residual of every card it shares with the reference. Each walk must
share at least one card with the reference. Walks that share none cannot be aligned by cards.
"""
import itertools
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scale_check  # noqa: E402
import scale_sheet  # noqa: E402

AXIS_M = 0.10     # the card's axis points are this far from its centre
SIGHT_TOL_M = 0.05  # sightings of one card within this distance of the median count as the same card
TOL_M = 0.03      # a shared card that disagrees with the fit by more than this is dropped
MAX_VIEW_DEG = 50.0  # sightings more oblique than this (from the card's normal) are left out: the corner
                     # error grows with the angle (about 0.2 % at 55-65 deg in tests), and it becomes a scale error


def view_angle_deg(o):
    """Angle between the card's normal and the line from the card to the camera (0 = straight on)."""
    c = np.asarray(o["cam_in_card"], float)
    return float(np.degrees(np.arccos(np.clip(abs(c[2]) / np.linalg.norm(c), -1.0, 1.0))))


def frontal(obs, max_deg=MAX_VIEW_DEG):
    return [o for o in obs if view_angle_deg(o) <= max_deg]


def walk_scale_info(obs):
    """The walk's scale and where it came from. The graphical scale sheet (a known printed baseline) is used
    when the walk saw both its markers from enough places; otherwise the card-pair estimate."""
    sheet = scale_sheet.sheet_config()
    res = scale_sheet.sheet_scale(frontal(obs), sheet["ids"], sheet["baseline_m"]) if sheet else None
    try:
        s_cards, n_cards = _card_pair_scale(obs)
    except ValueError:
        if not res:
            raise
        s_cards, n_cards = None, 0
    if res:
        return {"scale": res["scale"], "count": res["pairs"], "source": "scale sheet", "card_scale": s_cards}
    return {"scale": s_cards, "count": n_cards, "source": "cards", "card_scale": s_cards}


def walk_scale(obs):
    """(scale, count) for one walk: see walk_scale_info."""
    info = walk_scale_info(obs)
    return info["scale"], info["count"]


def _card_pair_scale(obs, gate=0.03, max_pairs=20000, seed=7):
    """The walk's scale: real distance / ARKit distance, from pairs of frontal sightings of one card.

    Least squares of the real baseline against the ARKit baseline, so long baselines count most (short
    ones are noisy; the median of the pair ratios was about 0.5 % high in tests). Pairs whose ratio is
    more than `gate` away from the median ratio are left out first, so one bad detection cannot pull it."""
    rng = np.random.default_rng(seed)
    by_id = {}
    for o in frontal(obs):
        by_id.setdefault(o["id"], []).append(o)
    metric, arkit = [], []
    for group in by_id.values():
        pairs = [(a, b) for a, b in itertools.combinations(group, 2) if a["frame"] != b["frame"]]
        if len(pairs) > max_pairs:
            pairs = [pairs[i] for i in rng.choice(len(pairs), max_pairs, replace=False)]
        for a, b in pairs:
            m = np.linalg.norm(np.array(a["cam_in_card"]) - np.array(b["cam_in_card"]))
            k = np.linalg.norm(np.array(a["cam_world"]) - np.array(b["cam_world"]))
            if m >= 0.2 and k >= 0.05:
                metric.append(m)
                arkit.append(k)
    if not metric:
        raise ValueError("no frame pairs see the same card with enough distance; walk further between views")
    metric, arkit = np.array(metric), np.array(arkit)
    ratio = metric / arkit
    keep = np.abs(ratio / np.median(ratio) - 1.0) < gate
    m, k = metric[keep], arkit[keep]
    return float((m * k).sum() / (k * k).sum()), int(keep.sum())


def card_sightings(obs, scale):
    """card id -> list of 4x4 card-to-world matrices, in the walk's world with its scale corrected."""
    out = {}
    for o in obs:
        M = np.asarray(o["c2w_cv"], float)
        Rc, tc = np.asarray(o["Rc"], float), np.asarray(o["tc"], float)
        T = np.eye(4)
        T[:3, :3] = M[:3, :3] @ Rc
        T[:3, 3] = M[:3, :3] @ tc + scale * M[:3, 3]
        out.setdefault(o["id"], []).append(T)
    return out


def robust_card_frame(mats):
    """One card frame from its sightings: median centre, rotation averaged over the sightings near it."""
    centres = np.array([m[:3, 3] for m in mats])
    med = np.median(centres, axis=0)
    keep = [m for m, c in zip(mats, centres) if np.linalg.norm(c - med) <= SIGHT_TOL_M] or mats
    u, _, vt = np.linalg.svd(np.mean([m[:3, :3] for m in keep], axis=0))
    R = u @ vt
    if np.linalg.det(R) < 0:
        u[:, -1] *= -1
        R = u @ vt
    T = np.eye(4)
    T[:3, :3] = R
    T[:3, 3] = med
    return T


def frame_points(T):
    o = T[:3, 3]
    return np.array([o, o + AXIS_M * T[:3, 0], o + AXIS_M * T[:3, 1]])


def kabsch(P, Q):
    """Rotation R and translation t that best map each row of P onto the matching row of Q."""
    pc, qc = P.mean(axis=0), Q.mean(axis=0)
    U, _, Vt = np.linalg.svd((P - pc).T @ (Q - qc))
    d = np.sign(np.linalg.det(Vt.T @ U.T)) or 1.0
    R = Vt.T @ np.diag([1.0, 1.0, d]) @ U.T
    return R, qc - R @ pc


def angle_deg(R):
    return float(np.degrees(np.arccos(np.clip((np.trace(R) - 1) / 2, -1.0, 1.0))))


def align_pair(ref_sightings, other_sightings):
    """Transform from the other walk's corrected world to the reference frame, from the cards both see."""
    shared = sorted(set(ref_sightings) & set(other_sightings))
    if not shared:
        raise ValueError("these walks share no printed card, so they cannot be aligned by cards")
    ref_frames = {c: robust_card_frame(ref_sightings[c]) for c in shared}
    oth_frames = {c: robust_card_frame(other_sightings[c]) for c in shared}
    used, dropped = list(shared), []
    while True:
        P = np.vstack([frame_points(oth_frames[c]) for c in used])
        Q = np.vstack([frame_points(ref_frames[c]) for c in used])
        R, t = kabsch(P, Q)
        resid = {c: float(np.linalg.norm(R @ oth_frames[c][:3, 3] + t - ref_frames[c][:3, 3])) for c in used}
        worst = max(resid, key=resid.get)
        if resid[worst] <= TOL_M or len(used) <= 1:
            break
        used.remove(worst)
        dropped.append(worst)
    T = np.eye(4)
    T[:3, :3], T[:3, 3] = R, t
    residuals = {}
    for c in shared:
        pos = float(np.linalg.norm(T[:3, :3] @ oth_frames[c][:3, 3] + T[:3, 3] - ref_frames[c][:3, 3]))
        rot = angle_deg(ref_frames[c][:3, :3].T @ T[:3, :3] @ oth_frames[c][:3, :3])
        residuals[str(c)] = {"position_m": pos, "angle_deg": rot}
    warnings = []
    if len(used) == 1:
        warnings.append("only one card agreed, so the fit has no check: add a second shared card")
    for c in dropped:
        warnings.append(f"card {c} disagreed with the other cards by {residuals[str(c)]['position_m']:.3f} m and was dropped")
    return {"transform": T, "shared": shared, "used": used, "dropped": dropped,
            "residuals": residuals, "warnings": warnings}


def align_walks(walks, scales=None):
    """walks: list of (label, observations); the first is the reference.
    scales: optional {label: scale} to use instead of estimating each walk's scale (for tests).
    Sightings more oblique than MAX_VIEW_DEG are left out of the scale and of the card frames."""
    kept = {label: [len(frontal(obs)), len(obs)] for label, obs in walks}
    walks = [(label, frontal(obs)) for label, obs in walks]
    label0, obs0 = walks[0]
    info0 = None if scales else walk_scale_info(obs0)
    s0 = scales[label0] if scales else info0["scale"]
    ref = card_sightings(obs0, s0)
    out = [{"label": label0, "scale": s0, "scale_source": "given" if scales else info0["source"], "transform": np.eye(4), "shared_with_reference": [],
            "used": [], "dropped": [], "residuals": {}, "warnings": [],
            "cards_seen": {str(c): len(v) for c, v in ref.items()}}]
    for label, obs in walks[1:]:
        info = None if scales else walk_scale_info(obs)
        s = scales[label] if scales else info["scale"]
        sight = card_sightings(obs, s)
        a = align_pair(ref, sight)
        out.append({"label": label, "scale": s, "scale_source": "given" if scales else info["source"],
                    "transform": a["transform"],
                    "shared_with_reference": a["shared"], "used": a["used"], "dropped": a["dropped"],
                    "residuals": a["residuals"], "warnings": a["warnings"],
                    "cards_seen": {str(c): len(v) for c, v in sight.items()}})
    return {"reference": label0, "units": "metres", "max_view_deg": MAX_VIEW_DEG,
            "sightings_kept": kept, "walks": out}


def to_json(alignment):
    walks = []
    for w in alignment["walks"]:
        d = dict(w)
        d["transform"] = np.asarray(w["transform"], float).tolist()
        walks.append(d)
    return {**alignment, "walks": walks}


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    out_path, paths = sys.argv[1], sys.argv[2:]
    walks = []
    for p in paths:
        with open(p) as fh:
            walks.append((os.path.splitext(os.path.basename(p))[0], json.load(fh)["observations"]))
    alignment = align_walks(walks)
    with open(out_path, "w") as fh:
        json.dump(to_json(alignment), fh, indent=2)
    for w in alignment["walks"]:
        line = f"{w['label']}: scale {w['scale']:.4f} (from {w.get('scale_source', 'cards')})"
        if w["label"] != alignment["reference"]:
            worst = max((r["position_m"] for r in w["residuals"].values()), default=float("nan"))
            line += (f"; shares cards {', '.join(w['shared_with_reference'])}; used {len(w['used'])}; "
                     f"worst card residual {scale_check.feet_inches(worst)}")
        else:
            line += " (reference)"
        print(line)
        for msg in w["warnings"]:
            print("  warning: " + msg)
    print(f"wrote {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
