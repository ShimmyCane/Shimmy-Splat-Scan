// F3 and G1/G2 browser test for web/viewer.html (file://).
// Usage: node tests/run-viewer-e2e.cjs <test-room.ply> <session.zip> <out_dir>
//   test-room.ply : python3 tools/make_test_splat.py <file>
//   session.zip   : the A1 synthetic session (python3 tools/make_test_session.py <dir>)
// Checks: the splat loads from file://; orbit and walk draw pixels; no network requests
// except file:, blob: and data:; session planes and the scale check; the desk box layers
// (large 60000 within 1%, small 300); layers.json load and save; the layers zip; and
// screenshots at 1280 x 800 for Jimmy. F.1: W from orbit goes to walk, Escape leaves walk, and a
// double-click on the splat flies to it (orbit and walk), stopping 1 m short with the eye height kept.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const [plyArg, sessionArg, outArg] = process.argv.slice(2);
if (!plyArg || !sessionArg || !outArg) {
  console.error('Usage: node tests/run-viewer-e2e.cjs <test-room.ply> <session.zip> <out_dir>');
  process.exit(2);
}
const plyPath = path.resolve(plyArg);
const sessionPath = path.resolve(sessionArg);
const outDir = path.resolve(outArg);
fs.mkdirSync(outDir, { recursive: true });
const pageUrl = 'file://' + path.resolve(__dirname, '../web/viewer.html');

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));
const within = (got, want, pct) => Math.abs(got - want) <= (want * pct) / 100;
// Wait until the splat under a screen point can be picked. Spark reads its sorted splat list, which the
// renderer builds in a worker: on a software GPU that can take a long time. Returns the seconds waited, or -1.
const pickReady = async (page, m) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    if (await page.evaluate(([x, y]) => window.__viewer.pickSplatAt(x, y), [m.x, m.y])) return (Date.now() - t0) / 1000;
    await page.waitForTimeout(250);
  }
  return -1;
};
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const distTo = (cam, p) => Math.hypot(cam.x - p[0], cam.y - p[1], cam.z - p[2]);

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 800 } });

  // Network: anything other than file:, blob: and data: is a failure.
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
  await page.waitForFunction(() => !!window.__viewer, null, { timeout: 30000 });

  // ---- 1. load the splat
  await page.setInputFiles('#splat-file', plyPath);
  await page.waitForFunction(() => document.getElementById('i-count').textContent !== '–', null, { timeout: 120000 });
  const count = await page.evaluate(() => window.__viewer.splatCount);
  check(count === 60300, `splat loaded from file:// with ${count} splats`, `splat count ${count}, expected 60300`);
  // The first frames can take a while on a software GPU, so poll for pixels.
  let ink1 = 0;
  for (let t = 0; t < 40 && ink1 <= 20; t++) {
    await page.waitForTimeout(250);
    ink1 = await page.evaluate(() => window.__viewer.canvasNonBlank());
  }
  check(ink1 > 20, `orbit view is not blank (${ink1} sampled pixels differ from the background)`, 'orbit view looks blank');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'viewer-orbit-1280x800.png') });

  // ---- 2. walk mode: W moves the camera forward and the eye stays 1.6 m above the floor
  await page.click('#mode-walk');
  const mode = await page.evaluate(() => window.__viewer.mode);
  check(mode === 'walk', 'walk mode on', `mode is ${mode}`);
  await page.evaluate(() => window.__viewer.setCameraPose(0, 1.6, 2.5, 0, 1.2, 0));
  const before = await page.evaluate(() => window.__viewer.camera());
  await page.keyboard.down('w');
  await page.waitForTimeout(900);
  await page.keyboard.up('w');
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => window.__viewer.camera());
  const floor = await page.evaluate(() => window.__viewer.floorY);
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  // The viewer caps each frame at 0.1 s, so a slow software renderer walks less per second.
  check(moved > 0.2, `walking forward moved the camera ${moved.toFixed(2)} m in 0.9 s (frame-capped)`, `camera moved only ${moved.toFixed(2)} m`);
  check(Math.abs(after.y - (floor + 1.6)) < 0.01, `eye height is ${(after.y - floor).toFixed(2)} m above the floor`,
    `eye height ${(after.y - floor).toFixed(2)} m, expected 1.6`);
  const ink2 = await page.evaluate(() => window.__viewer.canvasNonBlank());
  check(ink2 > 20, 'walk view is not blank', 'walk view looks blank');
  await page.screenshot({ path: path.join(outDir, 'viewer-walk-1280x800.png') });
  await page.click('#mode-orbit');
  check((await page.evaluate(() => window.__viewer.mode)) === 'orbit', 'back to orbit mode', 'orbit mode did not return');

  // ---- 2b. F.1: W from orbit goes to walk, Escape leaves it, and double-click flies closer
  await page.evaluate(() => window.__viewer.setCameraPose(0, 1.6, 2.5, 0, 1.2, 0));
  await page.keyboard.down('w');
  await page.keyboard.up('w');
  const modeAfterW = await page.evaluate(() => window.__viewer.mode);
  check(modeAfterW === 'walk', 'W from orbit switches to walk mode', `mode after W: ${modeAfterW}`);
  await page.keyboard.press('Escape');
  const modeAfterEsc = await page.evaluate(() => window.__viewer.mode);
  check(modeAfterEsc === 'orbit', 'Escape leaves walk mode', `mode after Escape: ${modeAfterEsc}`);

  // The canvas can sit below the fold, so scroll it into view before each double-click.
  const canvasMid = async () => {
    const loc = page.locator('#stage canvas');
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  await page.evaluate(() => window.__viewer.setCameraPose(0, 1.6, 1.0, 0, 1.2, -1.5));   // inside the room, facing the back wall
  await frames(page);
  const orbitBefore = await page.evaluate(() => window.__viewer.camera());
  const mid = await canvasMid();
  const waitedOrbit = await pickReady(page, mid);
  check(waitedOrbit >= 0, `the splat at the centre of the view can be picked (ready after ${waitedOrbit.toFixed(1)} s)`, 'the centre of the view never picked a splat within 3 min');
  await page.mouse.dblclick(mid.x, mid.y);
  await page.waitForTimeout(1500);
  const orbitFlight = await page.evaluate(() => window.__viewer.lastFly());
  const orbitFlying = await page.evaluate(() => window.__viewer.flying());
  check(!!orbitFlight && !orbitFlying, 'double-click on the splat flies to it (orbit)', `flight: ${JSON.stringify(orbitFlight)}, flying: ${orbitFlying}`);
  if (orbitFlight) {
    const orbitAfter = await page.evaluate(() => window.__viewer.camera());
    const d0 = distTo(orbitBefore, orbitFlight.hit), d1 = distTo(orbitAfter, orbitFlight.hit);
    check(Math.abs(d1 - orbitFlight.stop) < 0.05, `orbit: the camera ends ${d1.toFixed(2)} m from the point (${orbitFlight.stop.toFixed(2)} m short, as set)`,
      `orbit: distance ${d1.toFixed(3)}, expected ${orbitFlight.stop}`);
    check(d1 < d0 - 0.2, `orbit: the camera moved ${(d0 - d1).toFixed(2)} m closer`, `orbit: no move closer (${d0.toFixed(2)} -> ${d1.toFixed(2)})`);
  }

  await page.click('#mode-walk');
  await page.keyboard.down('w');                      // walk a step first, as a user would
  await page.waitForTimeout(400);
  await page.keyboard.up('w');
  const walkBefore = await page.evaluate(() => window.__viewer.camera());
  const walkMid = await canvasMid();
  const waitedWalk = await pickReady(page, walkMid);
  check(waitedWalk >= 0, `walk: the splat at the centre of the view can be picked (ready after ${waitedWalk.toFixed(1)} s)`, 'walk: the centre of the view never picked a splat within 3 min');
  await page.mouse.dblclick(walkMid.x, walkMid.y);
  await page.waitForTimeout(1500);
  const walkFlight = await page.evaluate(() => window.__viewer.lastFly());
  const walkAfter = await page.evaluate(() => window.__viewer.camera());
  const walkFloor = await page.evaluate(() => window.__viewer.floorY);
  check(!!walkFlight && Math.abs(walkAfter.y - (walkFloor + 1.6)) < 0.01,
    `walk: the flight keeps the eye ${(walkAfter.y - walkFloor).toFixed(2)} m above the floor`,
    `walk: eye ${(walkAfter.y - walkFloor).toFixed(2)} m, expected 1.6`);
  if (walkFlight) {
    const d0 = distTo(walkBefore, walkFlight.hit), d1 = distTo(walkAfter, walkFlight.hit);
    check(d1 < d0 - 0.2, `walk: the camera moved ${(d0 - d1).toFixed(2)} m closer`, `walk: no move closer (${d0.toFixed(2)} -> ${d1.toFixed(2)})`);
  }
  await page.keyboard.press('Escape');   // leaves walk mode (and the pointer lock, if one is held)
  await page.click('#mode-orbit');
  check((await page.evaluate(() => window.__viewer.mode)) === 'orbit', 'back to orbit after the walk flight', 'orbit mode did not return');

  // ---- 3. session zip: planes, camera path and the scale check
  await page.setInputFiles('#session-file', sessionPath);
  await page.waitForFunction(() => window.__viewer.planeCount > 0, null, { timeout: 60000 });
  const planes = await page.evaluate(() => window.__viewer.planeCount);
  check(planes === 6, '6 room planes read from the session', `planes ${planes}`);
  const warn = await page.evaluate(() => window.__viewer.scaleWarning);
  check(warn.startsWith('Scale check OK'), 'scale check says OK (splat height matches the room planes)', `scale check: ${warn}`);

  const outsideText = (await page.textContent('#i-outside')).trim();
  check(outsideText.startsWith('0 of 60,300'), `splats outside the room: ${outsideText}`,
    `outside count text: "${outsideText}"`);

  // ---- 4. layers with no boxes: only the room is large
  await page.waitForFunction(() => window.__viewer.layerCounts && window.__viewer.layerCounts.large > 50000, null, { timeout: 120000 });
  const noBox = await page.evaluate(() => window.__viewer.layerCounts);
  check(within(noBox.large, 57600, 1.0), `no boxes: large ${noBox.large} (room only, about 57600)`, `no boxes: large ${noBox.large}`);
  check(noBox.large + noBox.small === count, 'large and small together hold every splat', 'layer totals do not match');

  // ---- 5. load a layers.json with the desk box (G1: load), layers become 60000 / 300
  const deskJson = path.join(outDir, 'layers-desk.json');
  fs.writeFileSync(deskJson, JSON.stringify({
    format: 'makescan-layers-v1',
    boxes: [{ name: 'desk', center: [0.8, 0.375, -1.2], size: [1.0, 0.75, 0.6], yaw_deg: 0 }],
  }));
  await page.setInputFiles('#load-layers', deskJson);
  await page.waitForFunction(() => window.__viewer.boxCount === 1, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__viewer.layerCounts && window.__viewer.layerCounts.small < 1000, null, { timeout: 120000 });
  const withDesk = await page.evaluate(() => window.__viewer.layerCounts);
  check(within(withDesk.large, 60000, 1.0), `desk box: large ${withDesk.large} (expect 60000 within 1%)`, `desk box: large ${withDesk.large}`);
  check(within(withDesk.small, 300, 2.0), `desk box: small ${withDesk.small} = the mug (expect 300)`, `desk box: small ${withDesk.small}`);
  await page.waitForTimeout(400);

  // Small layer hidden: screenshot for Jimmy.
  await page.uncheck('#layer-small');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'viewer-small-hidden-1280x800.png') });
  await page.check('#layer-small');

  // ---- 6. layers.json save (download)
  const [saved] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#save-layers')]);
  const savedPath = path.join(outDir, saved.suggestedFilename());
  await saved.saveAs(savedPath);
  const savedDoc = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
  check(savedDoc.format === 'makescan-layers-v1' && savedDoc.boxes.length === 1 && savedDoc.boxes[0].name === 'desk',
    'layers.json saved with the desk box', `saved: ${JSON.stringify(savedDoc).slice(0, 200)}`);

  // ---- 7. export the layers zip and check it with Python
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), page.click('#export-layers')]);
  const zipOut = path.join(outDir, dl.suggestedFilename());
  await dl.saveAs(zipOut);
  const py = `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
print(json.dumps({"bad": z.testzip(), "names": names,
  "large_bytes": z.getinfo('layers/scan_large.ply').file_size,
  "obj": z.read('layers/layers.obj').decode('utf8')[:40]}))
`;
  const res = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', py, zipOut], { encoding: 'utf8' }));
  check(res.bad === null, 'layers zip CRCs good (testzip = None)', 'testzip: ' + res.bad);
  const want = ['scan_full.ply', 'scan_large.ply', 'scan_small.ply', 'points_large.ply', 'points_small.ply', 'layers.obj', 'layers.json', 'README.txt'];
  check(want.every((n) => res.names.includes('layers/' + n)), 'layers zip has all 8 files in layers/',
    'missing: ' + want.filter((n) => !res.names.includes('layers/' + n)).join(', '));
  check(res.obj.startsWith('# Shimmy Splat Scan layers'), 'layers.obj starts with the header comment', 'layers.obj header: ' + res.obj);

  // ---- 7b. drag the desk box (G1): move it, then resize one face. The camera must not move.
  const dragTo = async (from, dx, dy) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) {
      await page.mouse.move(from.x + (dx * k) / 10, from.y + (dy * k) / 10);
    }
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  // Bring the stage into view, so the box and its handles are on screen to drag.
  const screenOf = async (i) => {
    await page.locator('#stage').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    return page.evaluate((k) => window.__viewer.boxScreen(k), i);
  };
  const camBefore = await page.evaluate(() => window.__viewer.camera());
  const screen = await screenOf(0);
  const centreBefore = await page.evaluate(() => window.__viewer.boxState(0).center);
  await dragTo(screen.centre, 90, 0);
  const afterMove = await page.evaluate(() => window.__viewer.boxState(0).center);
  const movedBy = Math.hypot(afterMove[0] - centreBefore[0], afterMove[2] - centreBefore[2]);
  check(movedBy > 0.2, `dragging the box moved its centre ${movedBy.toFixed(2)} m on the floor`,
    `box did not move enough: ${movedBy.toFixed(3)} m`);
  const camAfterMove = await page.evaluate(() => window.__viewer.camera());
  const camMove = Math.hypot(camAfterMove.x - camBefore.x, camAfterMove.y - camBefore.y, camAfterMove.z - camBefore.z);
  check(camMove < 0.001, 'the camera did not move during the box drag (orbit was paused)',
    `camera moved ${camMove.toFixed(3)} m during a box drag`);

  // The split rebuilds two splat meshes, which takes a while on a software GPU. Poll for the change.
  let afterDragLayers = null;
  for (let t = 0; t < 120; t++) {
    afterDragLayers = await page.evaluate(() => window.__viewer.layerCounts);
    if (afterDragLayers && afterDragLayers.large !== withDesk.large) break;
    await page.waitForTimeout(500);
  }
  check(afterDragLayers && afterDragLayers.large !== withDesk.large,
    `layers recomputed after the move (large ${afterDragLayers && afterDragLayers.large}, was ${withDesk.large})`,
    'layers did not change after moving the box');

  // Resize: drag an x face handle outward. Pick one that is inside the canvas, since the box
  // may have moved near an edge.
  const canvasRect = await page.evaluate(() => {
    const r = document.querySelector('#stage canvas').getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
  const screen2 = await screenOf(0);
  const inside = (h) => h.x > canvasRect.left + 20 && h.x < canvasRect.right - 20 && h.y > canvasRect.top + 20 && h.y < canvasRect.bottom - 20;
  const handle = screen2.handles.find((h) => h.axis === 'x' && h.sign === 1 && inside(h))
    || screen2.handles.find((h) => h.axis === 'x' && h.sign === -1 && inside(h));
  check(!!handle, `an x face handle is on screen to grab (${handle ? handle.sign : 'none'})`, 'no x face handle inside the canvas');
  const sizeBefore = (await page.evaluate(() => window.__viewer.boxState(0))).size[0];
  // Drag outward: +80 px for the +x face, -80 px for the -x face.
  await dragTo({ x: handle.x, y: handle.y }, 80 * handle.sign, 0);
  const sizeAfter = (await page.evaluate(() => window.__viewer.boxState(0))).size[0];
  check(sizeAfter - sizeBefore > 0.1, `dragging an x face grew the box from ${sizeBefore.toFixed(2)} m to ${sizeAfter.toFixed(2)} m`,
    `resize did not grow the box: ${sizeBefore.toFixed(3)} -> ${sizeAfter.toFixed(3)}`);
  const camAfterResize = await page.evaluate(() => window.__viewer.camera());
  const camResize = Math.hypot(camAfterResize.x - camBefore.x, camAfterResize.y - camBefore.y, camAfterResize.z - camBefore.z);
  check(camResize < 0.001, 'the camera still did not move during the resize', `camera moved ${camResize.toFixed(3)} m during resize`);

  // ---- 8. bad input shows an error at the bottom
  const bad = path.join(outDir, 'not-a-splat.ply');
  fs.writeFileSync(bad, 'hello, this is not a PLY');
  await page.setInputFiles('#splat-file', bad);
  await page.waitForFunction(() => !document.getElementById('errors').hidden, null, { timeout: 15000 });
  const err = await page.textContent('#errors');
  check(err.includes('not a PLY'), 'a non-PLY file shows a visible error at the bottom', 'error text: ' + err);

  check(badRequests.length === 0, 'no network requests (only file:, blob: and data:)',
    'blocked requests: ' + badRequests.slice(0, 3).join(', '));
  check(pageErrors.length === 0, 'no page errors', 'page errors: ' + pageErrors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
