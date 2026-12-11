// Shimmy Splat Scan: MP4 box reader.
// Lists every video sample of an H.264 MP4 with its byte offset, size and key-frame
// flag, reading by slices. It never decodes video. Attaches to window.MakeScan.mp4.
// Spec: the phone writes no B-frames, so decode order equals presentation order.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const td = new TextDecoder('latin1');
  const hex2 = (b) => b.toString(16).toUpperCase().padStart(2, '0');

  // Box header at `offset` inside a Blob. Returns { type, start, size, headerSize }.
  async function readHeader(blob, offset, limit) {
    const end = Math.min(limit, offset + 16);
    const v = new DataView(await blob.slice(offset, end).arrayBuffer());
    if (v.byteLength < 8) return null;
    let size = v.getUint32(0, true) === 0 ? 0 : v.getUint32(0);
    const type = td.decode(new Uint8Array(v.buffer, 4, 4));
    let headerSize = 8;
    if (size === 1) {
      size = v.getUint32(8) * 2 ** 32 + v.getUint32(12);
      headerSize = 16;
    } else if (size === 0) {
      size = limit - offset;   // box runs to the end of its container
    }
    if (size < headerSize) throw new Error(`Bad MP4 box size for "${type}" at byte ${offset}.`);
    return { type, start: offset, size, headerSize };
  }

  // Children of a box body held in a DataView `dv` (offset 0 = start of that body).
  function children(dv) {
    const out = [];
    let p = 0;
    while (p + 8 <= dv.byteLength) {
      let size = dv.getUint32(p);
      const type = td.decode(new Uint8Array(dv.buffer, dv.byteOffset + p + 4, 4));
      let header = 8;
      if (size === 1) { size = dv.getUint32(p + 8) * 2 ** 32 + dv.getUint32(p + 12); header = 16; }
      else if (size === 0) size = dv.byteLength - p;
      if (size < header || p + size > dv.byteLength) break;
      out.push({ type, body: new DataView(dv.buffer, dv.byteOffset + p + header, size - header) });
      p += size;
    }
    return out;
  }
  const child = (dv, type) => children(dv).find((c) => c.type === type)?.body || null;

  // Read the body of the top-level 'moov' box, walking past 'mdat' and friends.
  async function readMoov(blob) {
    let offset = 0;
    while (offset < blob.size) {
      const h = await readHeader(blob, offset, blob.size);
      if (!h) break;
      if (h.type === 'moov') {
        const bytes = await blob.slice(h.start + h.headerSize, h.start + h.size).arrayBuffer();
        return new DataView(bytes);
      }
      offset += h.size;
    }
    throw new Error('No moov box found. The file may be incomplete.');
  }

  function readU32Array(dv, count, bodyOffset, stride, readAt) {
    const out = new Array(count);
    for (let i = 0; i < count; i++) out[i] = readAt(dv, bodyOffset + i * stride);
    return out;
  }

  async function readMp4(blob) {
    const moov = await readMoov(blob);
    const traks = children(moov).filter((c) => c.type === 'trak').map((c) => c.body);
    let track = null;
    for (const trak of traks) {
      const mdia = child(trak, 'mdia');
      const hdlr = mdia && child(mdia, 'hdlr');
      if (hdlr && td.decode(new Uint8Array(hdlr.buffer, hdlr.byteOffset + 8, 4)) === 'vide') { track = trak; break; }
    }
    if (!track) throw new Error('No video track in this file.');

    const mdia = child(track, 'mdia');
    const mdhd = child(mdia, 'mdhd');
    const version = mdhd.getUint8(0);
    const timescale = version === 1 ? mdhd.getUint32(20) : mdhd.getUint32(12);

    const stbl = child(child(mdia, 'minf'), 'stbl');
    const stsd = child(stbl, 'stsd');
    // stsd body: version/flags (4), entry_count (4), then the sample entries.
    const entry = children(new DataView(stsd.buffer, stsd.byteOffset + 8, stsd.byteLength - 8))[0];
    if (!entry) throw new Error('Video track has no sample description.');
    if (entry.type !== 'avc1' && entry.type !== 'avc3') {
      throw new Error(`Not H.264 (found ${entry.type}). Record with the H.264 setting.`);
    }
    const eb = entry.body;                       // VisualSampleEntry body
    const width = eb.getUint16(24);
    const height = eb.getUint16(26);
    const avcC = child(new DataView(eb.buffer, eb.byteOffset + 78, eb.byteLength - 78), 'avcC');
    if (!avcC) throw new Error('Missing avcC box (codec setup).');
    const description = new Uint8Array(avcC.buffer.slice(avcC.byteOffset, avcC.byteOffset + avcC.byteLength));
    const codec = 'avc1.' + hex2(description[1]) + hex2(description[2]) + hex2(description[3]);

    // Sample sizes
    const stsz = child(stbl, 'stsz');
    const fixedSize = stsz.getUint32(4);
    const sampleCount = stsz.getUint32(8);
    const sizes = fixedSize
      ? new Array(sampleCount).fill(fixedSize)
      : readU32Array(stsz, sampleCount, 12, 4, (d, o) => d.getUint32(o));

    // Chunk offsets (32-bit stco, or 64-bit co64)
    const stco = child(stbl, 'stco');
    const co64 = child(stbl, 'co64');
    let chunkOffsets;
    if (stco) {
      const n = stco.getUint32(4);
      chunkOffsets = readU32Array(stco, n, 8, 4, (d, o) => d.getUint32(o));
    } else if (co64) {
      const n = co64.getUint32(4);
      chunkOffsets = readU32Array(co64, n, 8, 8, (d, o) => d.getUint32(o) * 2 ** 32 + d.getUint32(o + 4));
    } else {
      throw new Error('No chunk offset table (stco/co64).');
    }

    // Samples per chunk (run-length table)
    const stsc = child(stbl, 'stsc');
    const runs = [];
    const runCount = stsc.getUint32(4);
    for (let r = 0; r < runCount; r++) {
      const o = 8 + r * 12;
      runs.push({ firstChunk: stsc.getUint32(o), perChunk: stsc.getUint32(o + 4) });
    }

    // Expand to one offset per sample
    const samples = new Array(sampleCount);
    let s = 0;
    for (let c = 0; c < chunkOffsets.length && s < sampleCount; c++) {
      const chunkNo = c + 1;
      let perChunk = 0;
      for (const run of runs) if (run.firstChunk <= chunkNo) perChunk = run.perChunk;
      let offset = chunkOffsets[c];
      for (let k = 0; k < perChunk && s < sampleCount; k++) {
        samples[s] = { offset, size: sizes[s], isKey: true };
        offset += sizes[s];
        s++;
      }
    }
    if (s !== sampleCount) throw new Error('Sample table is inconsistent.');

    // Key frames (stss, 1-based). Without stss every sample is a key frame.
    const stss = child(stbl, 'stss');
    if (stss) {
      for (const x of samples) x.isKey = false;
      const n = stss.getUint32(4);
      for (let k = 0; k < n; k++) {
        const idx = stss.getUint32(8 + k * 4) - 1;
        if (samples[idx]) samples[idx].isKey = true;
      }
    }

    return {
      codec,
      width,
      height,
      timescale,
      description,
      samples,
      hasReordering: !!child(stbl, 'ctts'),
    };
  }

  M.mp4 = { readMp4 };
})();
