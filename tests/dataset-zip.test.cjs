// B1 and B5 checks in Node.
// Usage: node tests/dataset-zip.test.cjs <session.zip> <out_dir>
//  B1: web/zip.js reads the session zip lazily and returns the same bytes as the files.
//  B5: web/dataset.js writes a store-only zip that Python's zipfile accepts (testzip() = None).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadWeb } = require('./lib/load-web.cjs');

const [zipArg, outArg] = process.argv.slice(2);
if (!zipArg || !outArg) {
  console.error('Usage: node tests/dataset-zip.test.cjs <session.zip> <out_dir>');
  process.exit(2);
}
fs.mkdirSync(outArg, { recursive: true });

let failed = 0;
const pass = (m) => console.log('PASS: ' + m);
const fail = (m) => { console.error('FAIL: ' + m); failed++; };

(async () => {
  const MakeScan = loadWeb('zip.js', 'dataset.js');
  const zip = MakeScan.zip;
  const dataset = MakeScan.dataset;

  // ---- B1: lazy reader
  const file = new Blob([fs.readFileSync(zipArg)]);
  file.name = path.basename(zipArg);
  const src = await zip.openZip(file);
  const prefix = zip.findPrefix(src.names, 'session.json');
  prefix === 'session-20261210-120000/' ? pass(`session.json found under "${prefix}"`) : fail(`prefix is ${JSON.stringify(prefix)}`);

  const poses = (await src.text(prefix + 'poses.jsonl')).trim().split('\n');
  poses.length === 120 ? pass('poses.jsonl read through the zip: 120 lines') : fail(`poses lines ${poses.length}`);

  const mp4 = new Uint8Array(await (await src.blob(prefix + 'capture.mp4')).arrayBuffer());
  const mp4Disk = fs.readFileSync(path.join(path.dirname(zipArg), 'session-20261210-120000', 'capture.mp4'));
  Buffer.compare(Buffer.from(mp4), mp4Disk) === 0
    ? pass(`capture.mp4 (stored) matches the file byte for byte (${mp4.length} bytes)`)
    : fail('capture.mp4 bytes differ from the file on disk');

  const names = src.names.filter((n) => !n.endsWith('/'));
  try { await src.blob('no/such/file.txt'); fail('missing file did not throw'); }
  catch (e) { pass('missing file throws a clear error: ' + e.message); }

  // ---- B5: dataset zip written by the page's code, read back by Python
  const pts = (await src.text(prefix + 'points.jsonl')).trim().split('\n').map((l) => JSON.parse(l));
  const ply = dataset.buildSparsePly(pts);
  if (!ply) {
    fail('sparse.ply has no points (no point id seen in two lines)');
  } else {
    pass(`sparse.ply: ${ply.count} points merged from ${pts.length} lines`);
    fs.writeFileSync(path.join(outArg, 'sparse-from-js.ply'), Buffer.from(await ply.blob.arrayBuffer()));
  }

  // Point cleanup dropdown: keeping single sightings never gives fewer points; stricter never gives more.
  {
    const all = dataset.mergePoints(pts, 1), two = dataset.mergePoints(pts, 2), three = dataset.mergePoints(pts, 3);
    const n = (m) => (m ? m.count : 0);
    n(all) >= n(two) && n(two) >= n(three)
      ? pass(`point cleanup: keep-all ${n(all)} >= drop-once ${n(two)} >= drop-under-3 ${n(three)}`)
      : fail(`point cleanup counts out of order: ${n(all)}, ${n(two)}, ${n(three)}`);
  }

  const entries = [
    { name: 'dataset/transforms.json', blob: new Blob([JSON.stringify({ format: 'makescan-v1', frames: [] })]) },
    { name: 'dataset/images/0000.jpg', blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]) },
    { name: 'dataset/images/0001.jpg', blob: new Blob([new Uint8Array(3 * 1024 * 1024).fill(7)]) },
  ];
  if (ply) entries.push({ name: 'dataset/sparse.ply', blob: ply.blob });
  const outZip = path.join(outArg, 'dataset-from-js.zip');
  fs.writeFileSync(outZip, Buffer.from(await (await dataset.makeZip(entries)).arrayBuffer()));

  const py = `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
bad = z.testzip()
names = z.namelist()
print(json.dumps({"bad": bad, "names": names, "method": [i.compress_type for i in z.infolist()][:1]}))
`;
  const res = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', py, outZip], { encoding: 'utf8' }));
  res.bad === null ? pass('Python zipfile testzip() = None (CRCs good)') : fail('testzip reports ' + res.bad);
  res.names.length === entries.length ? pass(`zip lists ${res.names.length} entries`) : fail(`zip lists ${res.names.length} entries`);
  res.method[0] === 0 ? pass('entries are stored (method 0)') : fail('entries are not stored');

  // Round-trip: read our dataset zip back with our own reader.
  const back = await zip.openZip(new Blob([fs.readFileSync(outZip)]));
  const tj = await back.text('dataset/transforms.json');
  tj.includes('makescan-v1') ? pass('our reader reads the dataset zip back') : fail('round-trip text differs');

  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
