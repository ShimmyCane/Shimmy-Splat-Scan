// B7: browser test for session mode (web/index.html via file://).
// Usage: node tests/run-session-e2e.cjs <session.zip> <out_dir>
// Needs the A1 synthetic session: python3 tools/make_test_session.py <dir>, then pass its zip.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const [zipArg, outArg] = process.argv.slice(2);
if (!zipArg || !outArg) {
  console.error('Usage: node tests/run-session-e2e.cjs <session.zip> <out_dir>');
  process.exit(2);
}
const zipPath = path.resolve(zipArg);
const outDir = path.resolve(outArg);
fs.mkdirSync(outDir, { recursive: true });
const indexUrl = 'file://' + path.resolve(__dirname, '../web/index.html');
const SESSION_NAME = 'session-20261210-120000';

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });

  await page.goto(indexUrl);
  await page.setInputFiles('#file', zipPath);
  await page.waitForSelector('#session:not([hidden])', { timeout: 60000 });

  // ---- session panel
  const frames = (await page.textContent('#sess-frames')).trim();
  check(frames === '120', 'session panel shows 120 frames', `frames "${frames}"`);
  const video = (await page.textContent('#sess-video')).trim();
  check(video.startsWith('960 × 720'), `video size ${video.split('·')[0].trim()}`, `video "${video}"`);
  const tracking = (await page.textContent('#sess-tracking')).trim();
  check(tracking.startsWith('95.0% normal'), `tracking ${tracking.split('·')[0].trim()}`, `tracking "${tracking}"`);
  const ready = (await page.textContent('#sess-ready')).trim();
  check(ready.startsWith('Ready.'), 'files: video and poses found, session ready', `readiness: "${ready}"`);
  const fileRows = await page.$$eval('#sess-files li', (els) => els.map((e) => e.textContent));
  check(fileRows.length === 5 && fileRows.some((t) => t.includes('capture.mp4') && t.includes('READY')) && fileRows.some((t) => t.includes('poses.jsonl') && t.includes('READY')),
    'file list shows capture.mp4 and poses.jsonl as READY', `file rows: ${JSON.stringify(fileRows)}`);
  await page.screenshot({ path: path.join(outDir, 'session-loaded.png'), fullPage: true });

  // ---- 1. frame-exact decoding (the most important check)
  const decoded = await page.evaluate(async () => {
    const s = window.__makeScan.session;
    const M = window.MakeScan;
    const out = {};
    await M.frames.decodeFrames(s.mp4Blob, s.info, [0, 1, 37, 59, 119], async (idx, frame) => {
      out[idx] = M.frames.readStamp(frame);
    });
    return out;
  });
  const wantIdx = [0, 1, 37, 59, 119];
  const badStamp = wantIdx.filter((k) => decoded[k] !== k);
  check(badStamp.length === 0,
    `decoded frames ${wantIdx.join(', ')} read back as ${wantIdx.map((k) => decoded[k]).join(', ')}`,
    `frame-exact decode failed: ${badStamp.map((k) => `${k} read ${decoded[k]}`).join(', ')}`);

  // ---- 2. keyframe choice. The test barcode is excluded from the sharpness measure,
  // because real phone frames have no barcode (see todo B3 item 1a).
  // Grey space is 480 x 360, so the full-size strip 0..388 x 0..28 is 0..194 x 0..14.
  await page.evaluate(() => { window.__makeScan.testExclude = { x: 0, y: 0, w: 200, h: 16 }; });
  await page.click('#choose');
  await page.waitForFunction(() => {
    const t = document.getElementById('kf-info').textContent;
    return t.includes('keyframes from') || document.getElementById('errors').hidden === false;
  }, null, { timeout: 240000 });
  const errText = await page.textContent('#errors');
  check(!errText, 'no error after choosing keyframes', 'error: ' + errText);
  const kfs = await page.evaluate(() => window.__makeScan.keyframes);
  const info = await page.evaluate(() => window.__makeScan.keyframeInfo);
  const inRange = (k, a, b) => k >= a && k <= b;
  const bad = kfs.filter((k) => inRange(k, 40, 44) || inRange(k, 70, 85) || inRange(k, 90, 93));
  check(bad.length === 0, 'no keyframe in 40-44, 70-85 or the blurred 90-93',
    `keyframes in forbidden ranges: ${bad}`);
  check(kfs.length >= 10 && kfs.length <= 120, `${kfs.length} keyframes (expected 10 to 120)`,
    `${kfs.length} keyframes, outside 10..120`);
  console.log(`      cut-off ${info.cutoff.toFixed(2)}, rejected share ${(info.rejectedShare * 100).toFixed(1)}%`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'session-keyframes.png'), fullPage: true });

  // ---- 3. dataset download, checked by Python
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 240000 }),
    page.click('#make'),
  ]);
  const dsPath = path.join(outDir, download.suggestedFilename());
  await download.saveAs(dsPath);
  check(path.basename(dsPath) === `make-scan-dataset-${SESSION_NAME}.zip`,
    `download named ${path.basename(dsPath)}`, `download name ${path.basename(dsPath)}`);

  const py = `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
t = json.loads(z.read('dataset/transforms.json'))
print(json.dumps({
  "bad": z.testzip(),
  "jpgs": len([n for n in names if n.startswith('dataset/images/') and n.endswith('.jpg')]),
  "frames": len(t['frames']),
  "ply": 'dataset/sparse.ply' in names,
  "ply_path": t.get('ply_file_path'),
  "format": t['format'],
  "w": t['w'], "h": t['h'],
  "first_file": t['frames'][0]['file_path'],
  "cam_model": t['camera_model'],
  "ply_bytes": z.getinfo('dataset/sparse.ply').file_size if 'dataset/sparse.ply' in names else 0,
  "test_count": t.get('test_count'), "train_count": t.get('train_count'), "test_every": t.get('test_every'),
}))
`;
  const info2 = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', py, dsPath], { encoding: 'utf8' }));
  check(info2.bad === null, 'dataset zip CRCs good (testzip = None)', 'testzip: ' + info2.bad);
  check(info2.jpgs === kfs.length && info2.frames === kfs.length,
    `${info2.jpgs} JPEGs and ${info2.frames} transform frames = keyframes`,
    `JPEGs ${info2.jpgs}, frames ${info2.frames}, keyframes ${kfs.length}`);
  check(info2.format === 'makescan-v1' && info2.cam_model === 'OPENCV' && info2.first_file === 'images/0000.jpg',
    'transforms.json has format makescan-v1, OPENCV and images/0000.jpg',
    `format ${info2.format} model ${info2.cam_model} first ${info2.first_file}`);
  check(info2.test_every === 8 && info2.test_count === Math.ceil(kfs.length / 8) && info2.train_count + info2.test_count === kfs.length,
    `held-out views: ${info2.test_count} test and ${info2.train_count} train frames (every 8th)`,
    `split: test ${info2.test_count}, train ${info2.train_count}, every ${info2.test_every}`);
  check(info2.ply && info2.ply_path === 'sparse.ply' && info2.ply_bytes > 15,
    `sparse.ply present with ${Math.floor((info2.ply_bytes - 150) / 15)}+ points`,
    'sparse.ply missing or empty');

  // ---- 4. the dataset zip loads back in dataset mode with the same keyframe count
  await page.setInputFiles('#file', dsPath);
  await page.waitForSelector('#summary:not([hidden])', { timeout: 60000 });
  const back = (await page.textContent('#s-frames')).trim();
  check(back === String(kfs.length), `dataset mode reloads ${back} keyframes`,
    `dataset mode shows "${back}", expected ${kfs.length}`);

  // ---- 5. folder input gives the same frame count
  const folderIn = path.join(outDir, 'folder-input', SESSION_NAME);
  fs.mkdirSync(folderIn, { recursive: true });
  execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c',
    'import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',
    zipPath, path.join(outDir, 'folder-input')]);
  await page.setInputFiles('#folder', folderIn);
  await page.waitForSelector('#session:not([hidden])', { timeout: 60000 });
  const folderFrames = (await page.textContent('#sess-frames')).trim();
  check(folderFrames === '120', 'folder input gives the same 120 frames', `folder frames "${folderFrames}"`);

  // ---- 6. bad input shows a visible error at the bottom
  const bad2 = path.join(outDir, 'random-file.zip');
  fs.writeFileSync(bad2, 'hello, this is not a zip');
  await page.setInputFiles('#file', bad2);
  await page.waitForFunction(() => !document.getElementById('errors').hidden, null, { timeout: 10000 });
  const err2 = await page.textContent('#errors');
  check(err2.includes('not a zip'), 'random file shows a visible error at the bottom', 'error text: ' + err2);

  // ---- 7. screenshots for Jimmy at 1280 x 900
  await page.setInputFiles('#file', zipPath);
  await page.waitForSelector('#session:not([hidden])', { timeout: 60000 });
  await page.screenshot({ path: path.join(outDir, 'session-page-1280x900.png'), fullPage: true });

  check(pageErrors.length === 0, 'no page errors', 'page errors: ' + pageErrors.join(' | '));

  await browser.close();
  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
