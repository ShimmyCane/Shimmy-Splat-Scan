// Held-out views check (research/splat/comparison-and-checks.md, check 1).
// Every 8th keyframe, starting with the first, is marked "test" in transforms.json.
// Usage: node tests/dataset-split.test.cjs   (no inputs needed)
const { loadWeb } = require('./lib/load-web.cjs');

const DS = loadWeb('dataset.js').dataset;
let failed = 0;
const check = (ok, good, bad) => { (ok ? console.log('PASS: ' + good) : console.error('FAIL: ' + bad)); if (!ok) failed++; };

const kfs = Array.from({ length: 21 }, (_, k) => ({
  i: k * 5, pts: k / 3, T: [1, 0, 0, k, 0, 1, 0, 1.4, 0, 0, 1, 0, 0, 0, 0, 1],
  K: [700, 700, 480, 360], file: `images/${String(k).padStart(4, '0')}.jpg`,
}));
const t = DS.buildTransforms({ sourceSession: 'test', w: 960, h: 720, keyframes: kfs, scale: 1 });

check(DS.TEST_EVERY === 8, 'test_every is 8 (the 3DGS and gsplat convention)', `test_every ${DS.TEST_EVERY}`);
check(t.test_every === 8, 'transforms.json records test_every: 8', `test_every in json ${t.test_every}`);
const testIdx = t.frames.map((f, k) => (f.split === 'test' ? k : -1)).filter((k) => k >= 0);
check(JSON.stringify(testIdx) === '[0,8,16]', 'test frames are keyframes 0, 8 and 16 (21 keyframes)', `test indices ${testIdx}`);
check(t.test_count === 3 && t.train_count === 18, `counts: ${t.train_count} train, ${t.test_count} test`,
  `counts ${t.train_count}/${t.test_count}`);
check(t.frames.every((f) => f.split === 'train' || f.split === 'test'), 'every frame has a split', 'a frame has no split');
check(t.frames.length === t.train_count + t.test_count, 'train and test together cover every frame', 'split counts do not add up');

// The split must not change the frames themselves: same paths, same poses.
check(t.frames[5].file_path === 'images/0005.jpg' && t.frames[5].source_frame === 25, 'frame fields are unchanged', 'frame fields changed');

console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
process.exitCode = failed ? 1 : 0;
