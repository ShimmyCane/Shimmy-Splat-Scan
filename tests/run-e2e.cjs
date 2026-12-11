// End-to-end test for the Shimmy Splat Scan web viewer.
// Usage: node run-e2e.cjs <path/to/make-scan-test.zip> <out_dir>
// Loads web/index.html in headless Chromium, loads the synthetic capture,
// exports the .ply, and checks it against the known test room
// (x -2..2, y 0..2.5, z -2..2 metres) and the expected point count.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const [zipArg, outArg] = process.argv.slice(2);
if (!zipArg || !outArg) {
  console.error('Usage: node run-e2e.cjs <zip> <out_dir>');
  process.exit(2);
}
const zipPath = path.resolve(zipArg);
const outDir = path.resolve(outArg);
fs.mkdirSync(outDir, { recursive: true });
const indexUrl = 'file://' + path.resolve(__dirname, '../web/index.html');

const EXPECTED_FRAMES = 12;
const DW = 256, DH = 192;
const EXPECTED_POINTS = EXPECTED_FRAMES * DW * DH;   // every depth pixel hits a wall
const ROOM = { minX: -2, maxX: 2, minY: 0, maxY: 2.5, minZ: -2, maxZ: 2 };
const TOL = 0.02;

function fail(msg) { console.error('FAIL: ' + msg); process.exitCode = 1; }
function pass(msg) { console.log('PASS: ' + msg); }

function parsePly(buf) {
  const text = buf.toString('latin1', 0, Math.min(buf.length, 2000));
  const end = text.indexOf('end_header\n');
  if (end < 0) throw new Error('no end_header');
  const header = text.slice(0, end);
  const bodyStart = end + 'end_header\n'.length;
  const count = Number(header.match(/element vertex (\d+)/)[1]);
  const dv = new DataView(buf.buffer, buf.byteOffset + bodyStart, count * 15);
  const pts = { count, outside: 0, minY: Infinity, maxY: -Infinity, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, colourSum: 0 };
  for (let i = 0; i < count; i++) {
    const o = i * 15;
    const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    pts.minX = Math.min(pts.minX, x); pts.maxX = Math.max(pts.maxX, x);
    pts.minY = Math.min(pts.minY, y); pts.maxY = Math.max(pts.maxY, y);
    pts.minZ = Math.min(pts.minZ, z); pts.maxZ = Math.max(pts.maxZ, z);
    if (x < ROOM.minX - TOL || x > ROOM.maxX + TOL || y < ROOM.minY - TOL || y > ROOM.maxY + TOL || z < ROOM.minZ - TOL || z > ROOM.maxZ + TOL) pts.outside++;
    pts.colourSum += dv.getUint8(o + 12) + dv.getUint8(o + 13) + dv.getUint8(o + 14);
  }
  return pts;
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 900, height: 1100 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });

  await page.goto(indexUrl);
  await page.setInputFiles('#file', zipPath);
  await page.waitForSelector('#summary:not([hidden])', { timeout: 60000 });

  const frames = (await page.textContent('#s-frames')).trim();
  frames === String(EXPECTED_FRAMES) ? pass(`loaded ${frames} keyframes`) : fail(`expected ${EXPECTED_FRAMES} keyframes, got "${frames}"`);
  const depthText = (await page.textContent('#s-depth')).trim();
  depthText === `${EXPECTED_FRAMES} of ${EXPECTED_FRAMES}` ? pass(`depth on all frames (${depthText})`) : fail(`depth count "${depthText}"`);
  const size = (await page.textContent('#s-size')).trim();
  size === '1920 × 1440' ? pass(`image size ${size}`) : fail(`image size "${size}"`);

  const exportEnabled = await page.isEnabled('#export');
  exportEnabled ? pass('export button enabled') : fail('export button disabled');

  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'viewer-loaded.png'), fullPage: true });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120000 }),
    page.click('#export'),
  ]);
  const plyPath = path.join(outDir, 'make-scan.ply');
  await download.saveAs(plyPath);
  const buf = fs.readFileSync(plyPath);
  const pts = parsePly(buf);

  pts.count === EXPECTED_POINTS ? pass(`PLY has ${pts.count} points (expected ${EXPECTED_POINTS})`) : fail(`PLY has ${pts.count} points, expected ${EXPECTED_POINTS}`);
  pts.outside === 0 ? pass('all points inside the test room (±2 cm)') : fail(`${pts.outside} points outside the room`);
  console.log(`      bounds x ${pts.minX.toFixed(2)}..${pts.maxX.toFixed(2)}  y ${pts.minY.toFixed(2)}..${pts.maxY.toFixed(2)}  z ${pts.minZ.toFixed(2)}..${pts.maxZ.toFixed(2)}`);
  pts.colourSum > 0 ? pass('points carry colour') : fail('all points are black');

  await page.screenshot({ path: path.join(outDir, 'viewer-exported.png'), fullPage: true });

  pageErrors.length === 0 ? pass('no page errors') : fail('page errors: ' + pageErrors.join(' | '));

  // Bad input must show a visible error at the bottom, not crash.
  const bad = path.join(outDir, 'not-a-zip.zip');
  fs.writeFileSync(bad, 'hello');
  await page.setInputFiles('#file', bad);
  await page.waitForSelector('#errors:not([hidden])', { timeout: 10000 });
  const errText = await page.textContent('#errors');
  errText.includes('not a zip') ? pass('bad file shows a visible error') : fail('error text: ' + errText);

  await browser.close();
  console.log(process.exitCode ? 'RESULT: FAILED' : 'RESULT: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
