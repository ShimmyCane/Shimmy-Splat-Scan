// Shimmy Splat Scan: makescan-v1 dataset writer (spec section 3). Attaches to window.MakeScan.dataset.
// - makeZip: a store-only (no compression) zip built from Blob parts, so JPEG data is
//   never copied into one big buffer. CRC-32 is computed in 1 MB slices.
// - buildTransforms: transforms.json with nerfstudio-style keys.
// - buildSparsePly: merged feature points as a binary little-endian PLY.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const MAX_ZIP = 4 * 1024 ** 3;
  const SLICE = 1024 * 1024;

  // ---------- CRC-32 (polynomial 0xEDB88320) ----------
  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crcUpdate(crc, bytes) {
    let c = crc;
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return c;
  }

  async function crc32OfBlob(blob) {
    let crc = 0xffffffff;
    for (let off = 0; off < blob.size; off += SLICE) {
      const bytes = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + SLICE)).arrayBuffer());
      crc = crcUpdate(crc, bytes);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  // DOS date/time for the zip headers.
  function dosDateTime(d = new Date()) {
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time, date };
  }

  // entries: [{ name, blob }]. Returns a zip Blob (method 0 = stored), UTF-8 names.
  async function makeZip(entries) {
    const enc = new TextEncoder();
    const { time, date } = dosDateTime();
    const parts = [];
    const central = [];
    let offset = 0;
    let total = 0;

    for (const e of entries) total += e.blob.size;
    if (total > MAX_ZIP) throw new Error('The dataset is over 4 GB. Use fewer frames or the half-size option.');

    for (const e of entries) {
      const name = enc.encode(e.name);
      const crc = await crc32OfBlob(e.blob);
      const size = e.blob.size;

      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);          // version needed
      local.setUint16(6, 0x0800, true);      // UTF-8 names
      local.setUint16(8, 0, true);           // stored
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, size, true);
      local.setUint32(22, size, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, e.blob);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);            // version made by
      cen.setUint16(6, 20, true);            // version needed
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, time, true);
      cen.setUint16(14, date, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, size, true);
      cen.setUint32(24, size, true);
      cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);

      offset += 30 + name.length + size;
    }

    const cenSize = central.reduce((s, b) => s + b.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, cenSize, true);
    end.setUint32(16, offset, true);
    if (offset + cenSize > MAX_ZIP) throw new Error('The dataset is over 4 GB.');

    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  // Camera-to-world rows from a row-major 16-number T.
  function rows4(T) {
    return [0, 1, 2, 3].map((r) => [T[r * 4], T[r * 4 + 1], T[r * 4 + 2], T[r * 4 + 3]]);
  }

  // Build transforms.json (spec section 3). keyframes: [{ i, pts, pose, file }] in order.
  // scale: 1 (full) or 0.5 (half). Intrinsics scale by the spec formula.
  // Held-out views (research/splat/comparison-and-checks.md, check 1): every TEST_EVERY-th keyframe,
  // starting with the first, is marked "test". The same rule as 3DGS (--eval) and gsplat
  // (test_every 8). A trainer must skip the "test" frames when it fits, then score them.
  const TEST_EVERY = 8;

  function isTestKeyframe(k) {
    return k % TEST_EVERY === 0;
  }

  function buildTransforms({ sourceSession, w, h, keyframes, scale = 1, plyFile = null }) {
    const ow = Math.round(w * scale), oh = Math.round(h * scale);
    const frames = keyframes.map((kf, k) => {
      const [fx, fy, cx, cy] = kf.K;
      const sx = scale, sy = scale;
      return {
        file_path: kf.file,
        transform_matrix: rows4(kf.T),
        fl_x: fx * sx,
        fl_y: fy * sy,
        cx: (cx + 0.5) * scale - 0.5,
        cy: (cy + 0.5) * scale - 0.5,
        w: ow,
        h: oh,
        timestamp: kf.pts,
        source_frame: kf.i,
        split: isTestKeyframe(k) ? 'test' : 'train',
      };
    });
    const testCount = frames.filter((f) => f.split === 'test').length;
    const out = {
      format: 'makescan-v1',
      camera_convention: 'arkit',
      camera_model: 'OPENCV',
      source_session: sourceSession,
      w: ow,
      h: oh,
      test_every: TEST_EVERY,
      train_count: frames.length - testCount,
      test_count: testCount,
      frames,
    };
    if (plyFile) out.ply_file_path = plyFile;
    return out;
  }

  // Merge feature points by id (average position). Keeps ids seen in at least minLines lines
  // (default 2: drops points seen only once; 1 keeps every point).
  // pointsLines: array of { i, ids: [string], xyz: [x0,y0,z0, ...] }.
  // Returns { xyz: Float32Array, count } or null when nothing survives.
  function mergePoints(pointsLines, minLines = 2) {
    const acc = new Map();   // id -> { sx, sy, sz, n, lines }
    for (const line of pointsLines) {
      const seenHere = new Set();
      line.ids.forEach((id, k) => {
        let a = acc.get(id);
        if (!a) { a = { sx: 0, sy: 0, sz: 0, n: 0, lines: 0 }; acc.set(id, a); }
        a.sx += line.xyz[k * 3]; a.sy += line.xyz[k * 3 + 1]; a.sz += line.xyz[k * 3 + 2];
        a.n++;
        if (!seenHere.has(id)) { seenHere.add(id); a.lines++; }
      });
    }
    const kept = [...acc.values()].filter((a) => a.lines >= minLines);
    if (kept.length === 0) return null;
    const xyz = new Float32Array(kept.length * 3);
    kept.forEach((a, k) => {
      xyz[k * 3] = a.sx / a.n; xyz[k * 3 + 1] = a.sy / a.n; xyz[k * 3 + 2] = a.sz / a.n;
    });
    return { xyz, count: kept.length };
  }

  // Binary little-endian PLY with x y z (float) and red green blue (uchar, mid-grey).
  function buildSparsePly(pointsLines, minLines = 2) {
    const merged = mergePoints(pointsLines, minLines);
    if (!merged) return null;
    const { xyz, count } = merged;
    const header =
      'ply\nformat binary_little_endian 1.0\n' +
      'comment Shimmy Splat Scan sparse feature points. Metres, ARKit world frame.\n' +
      `element vertex ${count}\n` +
      'property float x\nproperty float y\nproperty float z\n' +
      'property uchar red\nproperty uchar green\nproperty uchar blue\n' +
      'end_header\n';
    const hb = new TextEncoder().encode(header);
    const stride = 15;
    const buf = new ArrayBuffer(hb.length + count * stride);
    const out = new Uint8Array(buf);
    const dv = new DataView(buf);
    out.set(hb, 0);
    let off = hb.length;
    for (let k = 0; k < count; k++) {
      dv.setFloat32(off, xyz[k * 3], true);
      dv.setFloat32(off + 4, xyz[k * 3 + 1], true);
      dv.setFloat32(off + 8, xyz[k * 3 + 2], true);
      out[off + 12] = 128; out[off + 13] = 128; out[off + 14] = 128;
      off += stride;
    }
    return { blob: new Blob([buf], { type: 'application/octet-stream' }), count };
  }

  M.dataset = { makeZip, crc32OfBlob, buildTransforms, mergePoints, buildSparsePly, isTestKeyframe, TEST_EVERY };
})();
