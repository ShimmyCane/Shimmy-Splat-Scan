// Shimmy Splat Scan: keyframe selection (spec section 2). Pure functions, no DOM, so
// they can be unit tested in Node. Attaches to window.MakeScan.select.
//
// Poses: array from poses.jsonl, where poses[k].i === k. Each has T (16 numbers,
// row-major camera-to-world), track ("normal" | "limited" | "notAvailable") and
// reason (string or null).
// Sharpness: array indexed by frame i, higher is sharper. Missing entries count as
// "not measured", which is treated as out of focus.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const RELOC_DROP = 15;               // frames dropped after a relocalizing frame

  function position(T) {
    return [T[3], T[7], T[11]];
  }

  // Rotation angle (radians) between two camera-to-world matrices, from the top-left 3x3.
  function rotationAngle(A, B) {
    // trace(Ra^T Rb) = sum over i,j of Ra[i][j] * Rb[i][j]
    let trace = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) trace += A[r * 4 + c] * B[r * 4 + c];
    return Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
  }

  // Rule 1 and 2: frames that are tracked well and not in the 15 frames after relocalizing.
  function usableFrames(poses) {
    const dropped = new Set();
    poses.forEach((p) => {
      if (p.track === 'limited' && p.reason === 'relocalizing') {
        for (let k = 1; k <= RELOC_DROP; k++) dropped.add(p.i + k);
      }
    });
    return poses
      .filter((p) => p.track === 'normal' && !dropped.has(p.i))
      .map((p) => p.i);
  }

  // Rule 2a: cut-off is half the median of the sampled sharpness values.
  function focusCutoff(samples) {
    const v = samples.filter((x) => Number.isFinite(x)).slice().sort((a, b) => a - b);
    if (v.length === 0) return 0;
    const mid = v.length >> 1;
    const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
    return 0.5 * median;
  }

  function inFocus(i, sharp, cutoff) {
    const s = sharp[i];
    return Number.isFinite(s) && s >= cutoff;
  }

  // Rule 3: a candidate is a usable frame that moved or turned enough since the last candidate.
  function candidates(poses, usable, { moveM = 0.10, turnDeg = 10 } = {}) {
    const turnRad = (turnDeg * Math.PI) / 180;
    const out = [];
    let last = null;
    for (const i of usable) {
      if (last === null) { out.push(i); last = i; continue; }
      const a = poses[last].T, b = poses[i].T;
      const pa = position(a), pb = position(b);
      const dist = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      if (dist >= moveM || rotationAngle(a, b) >= turnRad) {
        out.push(i);
        last = i;
      }
    }
    return out;
  }

  // Usable frames within `radius` of frame i (rule 4 window).
  function windowFor(i, usable, radius = 3) {
    return usable.filter((u) => Math.abs(u - i) <= radius);
  }

  // Rule 4: for each candidate, the sharpest in-focus usable frame in its window.
  // Ties go to the candidate. Duplicates removed, order kept.
  function pickKeyframes(poses, sharp, usable, { candidateList, cutoff }) {
    const picked = [];
    const seen = new Set();
    for (const c of candidateList) {
      let best = null;
      for (const u of windowFor(c, usable)) {
        if (!inFocus(u, sharp, cutoff)) continue;
        if (best === null || sharp[u] > sharp[best] || (sharp[u] === sharp[best] && u === c)) best = u;
      }
      if (best !== null && !seen.has(best)) { seen.add(best); picked.push(best); }
    }
    return picked;
  }

  // Rule 5: if more than maxFrames candidates, raise both thresholds by 25% and retry (at most 20 times).
  function candidatesWithCap(poses, usable, opts = {}, maxFrames = 300) {
    let moveM = opts.moveM ?? 0.10;
    let turnDeg = opts.turnDeg ?? 10;
    let list = candidates(poses, usable, { moveM, turnDeg });
    for (let tries = 0; list.length > maxFrames && tries < 20; tries++) {
      moveM *= 1.25;
      turnDeg *= 1.25;
      list = candidates(poses, usable, { moveM, turnDeg });
    }
    return { candidates: list, moveM, turnDeg, capped: list.length > maxFrames };
  }

  // Full selection when sharpness is known for every usable frame (used by tests).
  function selectAll(poses, sharp, opts = {}) {
    const usable = usableFrames(poses);
    const { candidates: list, moveM, turnDeg } = candidatesWithCap(poses, usable, opts, opts.maxFrames ?? 300);
    const cutoff = focusCutoff(usable.map((u) => sharp[u]));
    return {
      usable,
      candidates: list,
      keyframes: pickKeyframes(poses, sharp, usable, { candidateList: list, cutoff }),
      cutoff, moveM, turnDeg,
    };
  }

  M.select = {
    rotationAngle, usableFrames, focusCutoff, inFocus, candidates,
    windowFor, pickKeyframes, candidatesWithCap, selectAll,
  };
})();
