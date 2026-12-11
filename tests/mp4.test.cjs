// B2 check: web/mp4.js lists the same samples as ffprobe.
// Usage: node tests/mp4.test.cjs <capture.mp4>
// Compares every sample's offset/size/key flag with `ffprobe -show_packets`.
const fs = require('fs');
const { execFileSync } = require('child_process');
const { loadWeb } = require('./lib/load-web.cjs');

const file = process.argv[2];
if (!file) {
  console.error('Usage: node tests/mp4.test.cjs <capture.mp4>');
  process.exit(2);
}

(async () => {
  let failed = 0;
  const pass = (m) => console.log('PASS: ' + m);
  const fail = (m) => { console.error('FAIL: ' + m); failed++; };

  const MakeScan = loadWeb('mp4.js');
  const buf = fs.readFileSync(file);
  const info = await MakeScan.mp4.readMp4(new Blob([buf]));

  const probe = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v', '-show_packets',
    '-show_entries', 'packet=pos,size,flags', '-of', 'json', file,
  ], { encoding: 'utf8' }));
  const packets = probe.packets;

  info.codec.startsWith('avc1.') ? pass(`codec ${info.codec}`) : fail(`codec ${info.codec}`);
  info.hasReordering === false ? pass('no ctts (no B-frame reordering)') : fail('file has ctts / reordering');
  info.samples.length === packets.length
    ? pass(`${info.samples.length} samples, matches ffprobe packet count`)
    : fail(`samples ${info.samples.length} != packets ${packets.length}`);

  let mismatch = null;
  info.samples.forEach((s, n) => {
    const p = packets[n];
    if (!p || Number(p.pos) !== s.offset || Number(p.size) !== s.size || (p.flags.includes('K') !== s.isKey)) {
      if (!mismatch) mismatch = { n, got: s, want: p };
    }
  });
  mismatch
    ? fail(`sample ${mismatch.n}: got ${JSON.stringify(mismatch.got)} want ${JSON.stringify(mismatch.want)}`)
    : pass('every sample has the same offset, size and key flag as ffprobe');

  const keys = info.samples.filter((s) => s.isKey).length;
  console.log(`      ${info.width}x${info.height}, timescale ${info.timescale}, ${keys} key frames, description ${info.description.length} bytes`);
  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('FAIL: ' + e.stack); process.exitCode = 1; });
