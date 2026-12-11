// B4 check: web/select.js (spec section 2) on hand-made poses, and on the A1 session if
// a poses.jsonl path is given.
// Usage: node tests/select.test.cjs [poses.jsonl from the A1 session]
const fs = require('fs');
const { loadWeb } = require('./lib/load-web.cjs');

const S = loadWeb('select.js').select;
let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));

// Camera-to-world pose at position (x,y,z), yawed by yawDeg about +Y. Row-major, 16 numbers.
function pose(i, x, y, z, yawDeg = 0, track = 'normal', reason = null) {
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return { i, track, reason, T: [c, 0, s, x, 0, 1, 0, y, -s, 0, c, z, 0, 0, 0, 1] };
}
const ones = (n) => Array.from({ length: n }, () => 1);

// 1. Standing still: one keyframe, the first.
{
  const poses = Array.from({ length: 10 }, (_, i) => pose(i, 0, 1.4, 0));
  const r = S.selectAll(poses, ones(10));
  check(r.keyframes.length === 1 && r.keyframes[0] === 0,
    'standing still gives 1 keyframe (the first)',
    `standing still gave ${JSON.stringify(r.keyframes)}`);
}

// 2. Straight walk of 1 m over 100 frames: about 10 candidates.
{
  const poses = Array.from({ length: 100 }, (_, i) => pose(i, i * 0.01, 1.4, 0));
  const r = S.selectAll(poses, ones(100));
  check(r.candidates.length >= 9 && r.candidates.length <= 11,
    `1 m walk gives ${r.candidates.length} candidates (expected about 10)`,
    `1 m walk gave ${r.candidates.length} candidates`);
}

// 3. Turn in place of 90 degrees over 90 frames: about 9 candidates.
{
  const poses = Array.from({ length: 90 }, (_, i) => pose(i, 0, 1.4, 0, i));
  const r = S.selectAll(poses, ones(90));
  check(r.candidates.length >= 8 && r.candidates.length <= 10,
    `90 degree turn gives ${r.candidates.length} candidates (expected about 9)`,
    `90 degree turn gave ${r.candidates.length} candidates`);
}

// 4. Limited frames are never chosen; the 15 after relocalizing are dropped.
{
  const poses = Array.from({ length: 60 }, (_, i) => {
    if (i >= 20 && i <= 22) return pose(i, i * 0.2, 1.4, 0, 0, 'limited', 'excessiveMotion');
    if (i === 30) return pose(i, i * 0.2, 1.4, 0, 0, 'limited', 'relocalizing');
    return pose(i, i * 0.2, 1.4, 0);
  });
  const usable = S.usableFrames(poses);
  const r = S.selectAll(poses, ones(60));
  const bad = r.keyframes.filter((k) => (k >= 20 && k <= 22) || (k >= 30 && k <= 45));
  check(bad.length === 0, 'no keyframe in limited frames or the 15 after relocalizing',
    `keyframes in dropped range: ${bad}`);
  check(!usable.includes(30) && !usable.includes(45) && usable.includes(46),
    'usable set drops exactly frames 30..45 after the relocalizing frame',
    `usable around 30: ${usable.filter((u) => u >= 28 && u <= 47)}`);
}

// 5. The sharpest frame in a window is picked (here i+2).
{
  const poses = Array.from({ length: 30 }, (_, i) => pose(i, i * 0.2, 1.4, 0));
  const sharp = ones(30);
  sharp[12] = 10;
  const usable = S.usableFrames(poses);
  const pick = S.pickKeyframes(poses, sharp, usable, { candidateList: [10], cutoff: 0.5 });
  check(pick.length === 1 && pick[0] === 12, 'window of candidate 10 picks the sharpest, frame 12',
    `picked ${pick}`);
}

// 6. Blurry frames (below half the median) are never picked; all-blurry window gives nothing.
{
  const poses = Array.from({ length: 30 }, (_, i) => pose(i, i * 0.2, 1.4, 0));
  const sharp = Array.from({ length: 30 }, () => 10);
  sharp[12] = 2;                      // below 0.5 * median (5)
  for (let k = 17; k <= 23; k++) sharp[k] = 1;   // whole window of candidate 20 blurry
  const usable = S.usableFrames(poses);
  const cutoff = S.focusCutoff(usable.map((u) => sharp[u]));
  const pick = S.pickKeyframes(poses, sharp, usable, { candidateList: [12, 20], cutoff });
  check(!pick.includes(12), 'a blurry sharp-looking frame is never picked (frame 12)',
    `picked blurry frame 12: ${pick}`);
  check(!pick.some((k) => k >= 17 && k <= 23), 'a window where all frames are blurry yields no keyframe',
    `picked from the blurry window: ${pick}`);
  check(Math.abs(cutoff - 5) < 1e-9, 'focus cut-off is 0.5 x median',
    `cut-off ${cutoff}`);
}

// 7. The A1 session poses, with its injected problems and blurred frames.
const a1 = process.argv[2];
if (!a1) {
  console.log('SKIP: A1 session checks (pass the poses.jsonl path to run them)');
} else {
  const poses = fs.readFileSync(a1, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const sharp = poses.map((p) => (p.i >= 90 && p.i <= 93 ? 0.1 : 1));   // blurred frames 90-93
  const r = S.selectAll(poses, sharp);
  const inRange = (k, a, b) => k >= a && k <= b;
  const bad = r.keyframes.filter((k) => inRange(k, 40, 44) || inRange(k, 70, 85) || inRange(k, 90, 93));
  check(bad.length === 0, 'A1: no keyframe in 40-44, 70-85 or the blurred 90-93',
    `A1 keyframes in forbidden ranges: ${bad}`);
  check(r.keyframes.length >= 10 && r.keyframes.length <= 120,
    `A1: ${r.keyframes.length} keyframes (expected 10 to 120)`,
    `A1: ${r.keyframes.length} keyframes`);
}

console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
process.exitCode = failed ? 1 : 0;
