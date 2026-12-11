// Browser test for the shared page chrome (web/chrome.js): the page links, the settings button and
// drawer, the saved settings, and notes kept on this computer. Runs on index.html, viewer.html and
// instructions.html over file://.
// Usage: node tests/pages.test.cjs <out_dir>
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const outDir = path.resolve(process.argv[2] || '.');
fs.mkdirSync(outDir, { recursive: true });
const WEB = path.resolve(__dirname, '../web');
const url = (page) => 'file://' + path.join(WEB, page);

let failed = 0;
const check = (ok, good, bad) => { console.log((ok ? 'PASS: ' : 'FAIL: ') + (ok ? good : bad)); if (!ok) failed++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const badRequests = [];
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (/^(file|blob|data):/.test(u)) return route.continue();
    badRequests.push(u);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Every page has the same three links, and marks the current one.
  for (const name of ['index.html', 'viewer.html', 'instructions.html']) {
    await page.goto(url(name));
    await page.waitForSelector('#settings-button');
    const links = await page.$$eval('.site-nav a', (as) => as.map((a) => a.getAttribute('href')));
    check(links.join(',') === 'index.html,viewer.html,instructions.html', `${name}: the page links are index, viewer, instructions`, `links: ${links}`);
    const current = await page.$eval('.site-nav a[aria-current="page"]', (a) => a.getAttribute('href'));
    check(current === name, `${name}: marked as the current page`, `current: ${current}`);
  }

  // Links work between the pages.
  await page.goto(url('index.html'));
  await page.click('.site-nav a[href="viewer.html"]');
  await page.waitForURL(/viewer\.html$/);
  check(true, 'the Viewer link opens viewer.html', '');
  await page.click('.site-nav a[href="instructions.html"]');
  await page.waitForURL(/instructions\.html$/);
  check(true, 'the Instructions link opens instructions.html', '');

  // The settings button opens the drawer, and Escape closes it.
  const drawerHidden = () => page.$eval('#settings-drawer', (d) => d.hidden);
  check(await drawerHidden() === true, 'the drawer starts closed', 'the drawer starts open');
  await page.click('#settings-button');
  check(await drawerHidden() === false, 'the settings button opens the drawer', 'the drawer did not open');
  await page.screenshot({ path: path.join(outDir, 'settings-drawer.png') });
  await page.keyboard.press('Escape');
  check(await drawerHidden() === true, 'Escape closes the drawer', 'the drawer did not close');

  // Units and eye height are saved, and come back after a reload.
  await page.click('#settings-button');
  await page.click('input[name="units"][value="metric"]');
  await page.fill('#eye-in', '70');
  await page.keyboard.press('Tab');
  await page.reload();
  await page.waitForSelector('#settings-button');
  await page.click('#settings-button');
  const units = await page.$eval('input[name="units"]:checked', (r) => r.value);
  const eye = await page.$eval('#eye-in', (i) => i.value);
  check(units === 'metric' && eye === '70', 'metres and 70 inches are kept after a reload', `units ${units}, eye ${eye}`);
  await page.click('input[name="units"][value="imperial"]');
  await page.fill('#eye-in', '63');
  await page.keyboard.press('Tab');

  // A note is kept on this computer (no notes table is set up yet).
  await page.fill('#note-text', 'Test note: the walk button is hard to find.');
  await page.click('#note-send');
  const status = await page.textContent('#note-status');
  check(status.includes('Saved on this computer'), 'a note is saved on this computer until the notes table is set up', `status: ${status}`);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('makescan.notes.v1') || '[]').length);
  check(kept === 1, 'the note is in the local queue', `queued: ${kept}`);
  const empty = await page.evaluate(async () => { document.getElementById('note-text').value = ''; document.getElementById('note-send').click(); return document.getElementById('note-status').textContent; });
  check(empty.includes('Write a note first'), 'an empty note is refused', `status: ${empty}`);

  // Nothing leaves the computer, and the pages run without errors.
  check(badRequests.length === 0, 'no network requests (only file:, blob: and data:)', `requests: ${badRequests.slice(0, 3).join(' | ')}`);
  check(errors.length === 0, 'no page errors', `errors: ${errors.slice(0, 3).join(' | ')}`);

  await browser.close();
  console.log(failed ? `${failed} page check(s) FAILED` : 'all page checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
