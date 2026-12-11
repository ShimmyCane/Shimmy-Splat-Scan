// G2 check (Node part): split the F2 test splat into large and small layers, using the
// A1 session planes and the desk box, and check the export.
// Usage: node tests/layers.test.cjs <test-room.ply (tools/make_test_splat.py)> <planes.json (A1 session)>
// Expect: large = room (57600) + desk (2400) = 60000; small = mug (300). Counts within 1%.
const fs = require('fs');
const { loadWeb } = require('./lib/load-web.cjs');

const [plyArg, planesArg] = process.argv.slice(2);
if (!plyArg || !planesArg) {
  console.error('Usage: node tests/layers.test.cjs <test-room.ply> <planes.json>');
  process.exit(2);
}

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };
const check = (ok, good, bad) => (ok ? pass(good) : fail(bad));
const within = (got, want, pct) => Math.abs(got - want) <= (want * pct) / 100;

(async () => {
  const MS = loadWeb('ply.js', 'layers.js', 'dataset.js');
  const buf = fs.readFileSync(plyArg);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const info = MS.ply.parseHeader(ab);
  check(info.count === 60300, `splat file has ${info.count} splats (F2 prints 60300 with the mug bottom removed)`, `splat count ${info.count}`);
  const planes = JSON.parse(fs.readFileSync(planesArg, 'utf8')).planes;
  const room = planes.filter((p) => ['wall', 'floor', 'ceiling'].includes(p.classification));
  check(room.length === 6, `${room.length} room planes from the A1 session`, `room planes ${room.length}`);

  const desk = { name: 'desk', center: [0.8, 0.375, -1.2], size: [1.0, 0.75, 0.6], yaw_deg: 0 };
  const centres = MS.ply.readCentres(ab, info);

  // Without the box: the room is large. The desk's bottom edge is within 5 cm of the floor, so
  // about 120 desk splats are large by the floor rule. That is correct, so the allowance is 1%.
  const noBox = MS.layers.countFlags(MS.layers.classify(centres, [], planes));
  check(within(noBox.large, 57600, 1), `without the box: large ${noBox.large} (room only, expect 57600)`,
    `without the box: large ${noBox.large}, expected 57600`);

  // With the desk box: desk joins the large layer; the mug stays small.
  const withBox = MS.layers.countFlags(MS.layers.classify(centres, [desk], planes));
  check(within(withBox.large, 60000, 1), `with the desk box: large ${withBox.large} (expect 60000 within 1%)`,
    `with the desk box: large ${withBox.large}, expected 60000`);
  check(within(withBox.small, 300, 1), `small ${withBox.small} = the mug (expect 300 within 1%)`,
    `small ${withBox.small}, expected 300`);

  // Rotated box: the same desk turned 90 degrees about its centre still covers the desk.
  const turned = { ...desk, size: [0.6, 0.75, 1.0], yaw_deg: 90 };
  const turnedCount = MS.layers.countFlags(MS.layers.classify(centres, [turned], planes));
  check(within(turnedCount.large, 60000, 1), `a 90 degree turned box gives the same large count (${turnedCount.large})`,
    `turned box large ${turnedCount.large}`);

  // Size note: a 1 m x 0.6 m box is under 3 ft x 3 ft.
  const note = MS.layers.boxSizeNote({ size: [1.0, 0.75, 0.6] });
  check(note.startsWith('Smaller than 3 ft'), 'box under 3 ft x 3 ft gets the note', 'no size note for a small box');
  check(MS.layers.boxSizeNote({ size: [1.2, 0.75, 1.0] }) === '', 'box of 1.2 x 1.0 m gets no note', 'unexpected note');
  check(MS.layers.feetInches(0.9144) === '3 ft 0 in', 'feet and inches: 0.9144 m is 3 ft 0 in', `got ${MS.layers.feetInches(0.9144)}`);

  // Export entries: names, counts, and the large file's vertex count.
  const { entries, counts } = MS.layers.buildExportEntries({ buffer: ab, info, planes, boxes: [desk] });
  const names = entries.map((e) => e.name).join(', ');
  check(entries.length === 8 && entries.every((e) => e.blob.size > 0),
    `export has 8 non-empty entries (${names})`, `export entries: ${names}`);
  const largePly = Buffer.from(await entries.find((e) => e.name === 'scan_large.ply').blob.arrayBuffer());
  const largeHeader = MS.ply.parseHeader(largePly.buffer.slice(largePly.byteOffset, largePly.byteOffset + largePly.byteLength));
  check(largeHeader.count === counts.large, `scan_large.ply has ${largeHeader.count} splats, matching the count`,
    `scan_large.ply ${largeHeader.count} vs ${counts.large}`);
  const smallPly = Buffer.from(await entries.find((e) => e.name === 'scan_small.ply').blob.arrayBuffer());
  const smallHeader = MS.ply.parseHeader(smallPly.buffer.slice(smallPly.byteOffset, smallPly.byteOffset + smallPly.byteLength));
  check(smallHeader.count === counts.small && largeHeader.count + smallHeader.count === info.count,
    'large and small files together hold every splat once', 'large + small does not equal the total');

  const pts = await entries.find((e) => e.name === 'points_large.ply').blob.arrayBuffer();
  const ptsInfo = MS.ply.parseHeader(pts);
  check(ptsInfo.count > 0 && ptsInfo.props.map((p) => p.name).join(',') === 'x,y,z,red,green,blue',
    `points_large.ply has ${ptsInfo.count} coloured points`, 'points_large.ply header is not x y z red green blue');

  // OBJ parses: counts v and f, and every face index is in range.
  const obj = await entries.find((e) => e.name === 'layers.obj').blob.text();
  const vLines = obj.split('\n').filter((l) => l.startsWith('v '));
  const fLines = obj.split('\n').filter((l) => l.startsWith('f '));
  let badIndex = 0;
  for (const f of fLines) {
    for (const tok of f.slice(2).trim().split(/\s+/)) {
      const k = Number(tok);
      if (!(k >= 1 && k <= vLines.length)) badIndex++;
    }
  }
  check(obj.includes('o large') && badIndex === 0 && fLines.length === 6 + 6,
    `layers.obj: ${vLines.length} vertices, ${fLines.length} faces (6 room planes + 6 box faces), all indices in range`,
    `layers.obj: ${vLines.length} v, ${fLines.length} f, ${badIndex} bad indices`);
  check(obj.includes('metres') || obj.includes('Units: metres'), 'layers.obj says units are metres', 'no units comment');

  // Floater check (research check 5): none outside the test room; planted floaters are counted.
  const base = MS.layers.countOutsideRoom(centres, planes);
  check(base.outside === 0, `no splat of the test room is outside its planes (0 of ${base.total})`,
    `${base.outside} splats outside the test room`);
  const floaters = new Float32Array(centres.length + 3 * 140);
  floaters.set(centres, 0);
  for (let k = 0; k < 100; k++) { floaters.set([5, 1, 0], centres.length + 3 * k); }      // 5 m beyond the x=2 wall
  for (let k = 100; k < 140; k++) { floaters.set([0, -0.5, 0], centres.length + 3 * k); }  // 0.5 m below the floor
  const withFloaters = MS.layers.countOutsideRoom(floaters, planes);
  check(withFloaters.outside === 140, `140 planted floaters are counted (got ${withFloaters.outside})`,
    `planted floaters counted ${withFloaters.outside}, expected 140`);
  const tight = MS.layers.countOutsideRoom(floaters, planes, 0.6);
  check(tight.outside === 100, `a 0.6 m margin keeps only the 100 far floaters (got ${tight.outside})`,
    `margin 0.6 gives ${tight.outside}, expected 100`);

  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
