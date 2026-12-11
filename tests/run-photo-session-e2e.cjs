// Photo session (spec 1.7) browser test for web/index.html (file://).
// Usage: node tests/run-photo-session-e2e.cjs <session-photos-test.zip> <out_dir>
//   make the zip with: python3 tools/make_test_photos.py <dir>
// Checks: the page reads a photo session with no video; the file list shows the photos and poses
// READY and the video OPTIONAL; every usable photo is a keyframe; the dataset zip holds the
// full-size JPEGs and a transforms.json with one frame per photo.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const [zipArg, outArg] = process.argv.slice(2);
if (!zipArg || !outArg) {
  console.error('Usage: node tests/run-photo-session-e2e.cjs <session-photos-test.zip> <out_dir>');
  process.exit(2);
}
const zipPath = path.resolve(zipArg);
const outDir = path.resolve(outArg);
fs.mkdirSync(outDir, { recursive: true });
const pageUrl = 'file://' + path.resolve(__dirname, '../web/index.html');

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });

  const badRequests = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (/^(file|blob|data):/.test(url)) return route.continue();
    badRequests.push(url);
    return route.abort();
  });

  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });

  await page.goto(pageUrl);
  await page.setInputFiles('#file', zipPath);
  await page.waitForFunction(() => document.getElementById('sess-ready').textContent !== '–', null, { timeout: 60000 });

  const ready = (await page.textContent('#sess-ready')).trim();
  check(ready.startsWith('Ready.') && ready.includes('photos'), `photo session is ready: "${ready}"`, `readiness: "${ready}"`);
  const frames = (await page.textContent('#sess-frames')).trim();
  check(frames === '12 photos', 'the session panel counts 12 photos', `frames: "${frames}"`);
  const video = await page.textContent('#sess-video-label');
  check(video.trim() === 'Photos', 'the video row is relabelled Photos', `label: "${video}"`);

  const rows = await page.$$eval('#sess-files li', (els) => els.map((e) => e.textContent));
  const rowOf = (name) => rows.find((t) => t.includes(name)) || '';
  check(rowOf('images/').includes('READY'), 'the file list shows images/ READY', `rows: ${JSON.stringify(rows)}`);
  check(rowOf('poses.jsonl').includes('READY'), 'the file list shows poses.jsonl READY', `rows: ${JSON.stringify(rows)}`);
  check(rowOf('capture.mp4').includes('OPTIONAL'), 'the file list shows capture.mp4 OPTIONAL (not used)', `rows: ${JSON.stringify(rows)}`);
  await page.screenshot({ path: path.join(outDir, 'photo-session-loaded.png'), fullPage: true });

  await page.click('#choose');
  await page.waitForFunction(() => !document.getElementById('make').disabled, null, { timeout: 60000 });
  const kf = (await page.textContent('#kf-info')).trim();
  check(kf.startsWith('12 keyframes from 12 usable photos'), `every usable photo is a keyframe: "${kf.slice(0, 60)}"`, `keyframes: "${kf}"`);
  const preview = await page.getAttribute('#frame-img', 'src');
  check(!!preview && preview.startsWith('blob:'), 'the first photo is shown in the preview', `preview src: ${preview}`);

  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#make')]);
  const zipOut = path.join(outDir, dl.suggestedFilename());
  await dl.saveAs(zipOut);
  check(/^make-scan-dataset-.*\.zip$/.test(dl.suggestedFilename()), `dataset zip downloaded: ${dl.suggestedFilename()}`, `file name ${dl.suggestedFilename()}`);

  const py = `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
imgs = [n for n in names if n.startswith('dataset/images/') and n.endswith('.jpg')]
t = json.loads(z.read('dataset/transforms.json'))
f0 = t['frames'][0]
print(json.dumps({"images": len(imgs), "frames": len(t['frames']), "w": t['w'], "h": t['h'],
                  "first": f0['file_path'], "matrix_rows": len(f0['transform_matrix']),
                  "has_ply": 'dataset/sparse.ply' in names, "bad": z.testzip()}))
`;
  const info = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', py, zipOut]).toString());
  check(info.images === 12 && info.frames === 12, `dataset has 12 JPEGs and 12 transform frames`, JSON.stringify(info));
  check(info.w === 960 && info.h === 720, 'dataset size is the full photo size (960 × 720)', JSON.stringify(info));
  check(info.first === 'images/0000.jpg' && info.matrix_rows === 4, 'transform_matrix is 4 rows, first file images/0000.jpg', JSON.stringify(info));
  check(info.has_ply === false && info.bad === null, 'no sparse.ply (no points in this session), zip CRCs good', JSON.stringify(info));

  check(badRequests.length === 0, 'no network requests (only file:, blob: and data:)', `requests: ${badRequests.slice(0, 3).join(' | ')}`);
  check(pageErrors.length === 0, 'no page errors', `page errors: ${pageErrors.slice(0, 3).join(' | ')}`);

  await browser.close();
  console.log(failed === 0 ? 'ALL PHOTO-SESSION CHECKS PASSED' : `${failed} PHOTO-SESSION CHECK(S) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
