// Shimmy Splat Scan: exact frame decoding by index (WebCodecs), plus sharpness and JPEG helpers.
// Needs a browser with WebCodecs for H.264 (Chrome or Edge). Attaches to window.MakeScan.frames.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const SHARP_W = 480, SHARP_H = 360;
  const MAX_QUEUE = 8;

  let scratch = null;   // one reusable canvas, so decoding does not allocate per frame
  function canvas(w, h) {
    if (!scratch || scratch.width !== w || scratch.height !== h) scratch = new OffscreenCanvas(w, h);
    return scratch;
  }

  // Decode the listed frame indices. Samples are fed from the last key frame at or
  // before the first wanted index. Each VideoFrame's timestamp is its frame index, so
  // the output says which frame it is. onFrame(index, frame) may be async; the frame
  // is closed after it finishes.
  async function decodeFrames(mp4Blob, info, wantedIndices, onFrame) {
    const wanted = new Set(wantedIndices);
    if (wanted.size === 0) return;
    const sorted = [...wanted].sort((a, b) => a - b);
    const first = sorted[0], last = sorted[sorted.length - 1];

    const config = { codec: info.codec, codedWidth: info.width, codedHeight: info.height, description: info.description };
    const support = await VideoDecoder.isConfigSupported(config);
    if (!support.supported) throw new Error("This browser can't decode H.264. Use Chrome or Edge.");

    let start = 0;
    for (let n = first; n >= 0; n--) if (info.samples[n].isKey) { start = n; break; }

    const pending = [];
    let decoderError = null;
    const decoder = new VideoDecoder({
      output: (frame) => {
        const index = frame.timestamp;
        if (!wanted.has(index)) { frame.close(); return; }
        // Close the frame when the caller is done with it; an unclosed frame stalls the decoder.
        pending.push(Promise.resolve()
          .then(() => onFrame(index, frame))
          .finally(() => frame.close()));
      },
      error: (e) => { decoderError = e; },
    });
    decoder.configure(config);

    for (let n = start; n <= last; n++) {
      const s = info.samples[n];
      while (decoder.decodeQueueSize > MAX_QUEUE) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      const data = new Uint8Array(await mp4Blob.slice(s.offset, s.offset + s.size).arrayBuffer());
      decoder.decode(new EncodedVideoChunk({ type: s.isKey ? 'key' : 'delta', timestamp: n, data }));
      if (decoderError) break;
    }
    await decoder.flush();
    decoder.close();
    await Promise.all(pending);
    if (decoderError) throw new Error('Video decode failed: ' + decoderError.message);
  }

  // Luma (0.299 R + 0.587 G + 0.114 B) at SHARP_W x SHARP_H, as Float32Array.
  function frameToGrey(frame, w = SHARP_W, h = SHARP_H) {
    const c = canvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(frame, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const out = new Float32Array(w * h);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) {
      out[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
    }
    return out;
  }

  // Variance of the 4-neighbour Laplacian over interior pixels.
  // `exclude` is an optional {x, y, w, h} rectangle to ignore (used only by the test
  // barcode, which would otherwise dominate the measure).
  function laplacianVariance(grey, w = SHARP_W, h = SHARP_H, exclude = null) {
    const inEx = (x, y) => exclude && x >= exclude.x && x < exclude.x + exclude.w && y >= exclude.y && y < exclude.y + exclude.h;
    let n = 0, sum = 0, sumSq = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (inEx(x, y)) continue;
        const k = y * w + x;
        const lap = 4 * grey[k] - grey[k - 1] - grey[k + 1] - grey[k - w] - grey[k + w];
        n++; sum += lap; sumSq += lap * lap;
      }
    }
    if (n === 0) return 0;
    const mean = sum / n;
    return sumSq / n - mean * mean;
  }

  async function frameToJpeg(frame, outW, outH, quality = 0.92) {
    const c = new OffscreenCanvas(outW, outH);
    c.getContext('2d').drawImage(frame, 0, 0, outW, outH);
    return c.convertToBlob({ type: 'image/jpeg', quality });
  }

  // Test helper: read the frame-number barcode (spec test rig, 24 px cells, 16 cells).
  // Returns the frame number, or -1 if the barcode region is not the expected grey/white/black.
  function readStamp(frame) {
    const w = frame.displayWidth, h = frame.displayHeight;
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(frame, 0, 0, w, h);
    const scale = w / 960;                 // barcode is drawn for a 960-wide synthetic frame
    let value = 0;
    for (let k = 0; k < 16; k++) {
      const x = Math.round((k * 24 + 12) * scale), y = Math.round(12 * scale);
      const d = g.getImageData(x, y, 1, 1).data;
      const luma = 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2];
      value = value * 2 + (luma > 128 ? 1 : 0);
    }
    return value;
  }

  M.frames = {
    decodeFrames, frameToGrey, laplacianVariance, frameToJpeg, readStamp,
    SHARP_W, SHARP_H,
  };
})();
