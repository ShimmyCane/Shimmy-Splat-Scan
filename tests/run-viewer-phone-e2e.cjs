// F.2 browser test for web/viewer.html at iPhone sizes (file://).
// Usage: node tests/run-viewer-phone-e2e.cjs <test-room.ply> <out_dir>
//   test-room.ply : python3 tools/make_test_splat.py <file>
// Checks, for an iPhone XR and an iPhone 8 profile (the same 375 x 667 screen as the iPhone SE, 3rd gen):
// the page fits the screen width with no sideways scroll; the 3D view stops the browser zooming
// (touch-action: none); Walk is off and the hint says double-tap; no page errors; no network requests.
// The two-tap flight is built but not checked here: it needs a real phone (see the note in the run).
// Screenshots go to out_dir for Jimmy to look at.
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');

const [plyArg, outArg] = process.argv.slice(2);
if (!plyArg || !outArg) {
  console.error('Usage: node tests/run-viewer-phone-e2e.cjs <test-room.ply> <out_dir>');
  process.exit(2);
}
const plyPath = path.resolve(plyArg);
const outDir = path.resolve(outArg);
fs.mkdirSync(outDir, { recursive: true });
const pageUrl = 'file://' + path.resolve(__dirname, '../web/viewer.html');

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));

async function runDevice(browser, name) {
  const context = await browser.newContext({ ...devices[name], acceptDownloads: true });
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
  const tag = name.replace(/\s+/g, '-');

  await page.goto(pageUrl);
  await page.waitForFunction(() => !!window.__viewer, null, { timeout: 30000 });
  await page.setInputFiles('#splat-file', plyPath);
  await page.waitForFunction(() => document.getElementById('i-count').textContent !== '–', null, { timeout: 180000 });

  // Layout at phone size
  const vw = page.viewportSize().width;
  const stageW = await page.evaluate(() => document.getElementById('stage').getBoundingClientRect().width);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // The page's panels keep about 10% padding on each side, so the 3D view is about 80% of the screen width.
  check(stageW >= vw * 0.8, `${name}: the 3D view is ${Math.round(stageW)} px wide on a ${vw} px screen`,
    `${name}: the 3D view is only ${Math.round(stageW)} px on a ${vw} px screen`);
  const walkOff = await page.evaluate(() => document.getElementById('mode-walk').disabled);
  const touchHint = await page.evaluate(() => document.getElementById('mode-hint').textContent);
  check(walkOff && touchHint.includes('Double-tap'), `${name}: Walk is off on a touch screen and the hint says double-tap`,
    `${name}: walk disabled ${walkOff}, hint "${touchHint}"`);
  check(overflow <= 1, `${name}: no sideways scrolling`, `${name}: the page is ${overflow} px wider than the screen`);
  const touchAction = await page.evaluate(() => getComputedStyle(document.querySelector('#stage canvas')).touchAction);
  check(touchAction === 'none', `${name}: the 3D view stops the browser zooming (touch-action none)`,
    `${name}: touch-action is "${touchAction}"`);

  // NOT CHECKED HERE: the two-tap flight. The sandbox's touch input arrives seconds apart (the software
  // renderer blocks each event), so the 350 ms double-tap window cannot be exercised. It needs a real phone.
  console.log(`NOTE: ${name}: two-tap flight not checked in this sandbox (taps arrive seconds apart); needs a real phone`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, `viewer-${tag}-fullpage.png`), fullPage: true });

  check(badRequests.length === 0, `${name}: no network requests`, `${name}: blocked requests: ${badRequests.slice(0, 3).join(', ')}`);
  check(pageErrors.length === 0, `${name}: no page errors`, `${name}: page errors: ${pageErrors.slice(0, 3).join(' | ')}`);
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const name of ['iPhone XR', 'iPhone 8']) {
    await runDevice(browser, name);
  }
  await browser.close();
  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
