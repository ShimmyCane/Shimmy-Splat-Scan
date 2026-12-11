// Shimmy Splat Scan: binary PLY helpers for splat files (3DGS layout) and point clouds.
// Reads the header, the vertex properties, and splat centres. Writes subsets of rows
// with the same header. Attaches to window.MakeScan.ply. No network.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const SIZES = {
    char: 1, int8: 1, uchar: 1, uint8: 1,
    short: 2, int16: 2, ushort: 2, uint16: 2,
    int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4,
    double: 8, float64: 8,
  };

  // Parse the header of a binary little-endian PLY. Only the first element is used (vertices).
  function parseHeader(buffer) {
    const probe = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1 << 16));
    const text = new TextDecoder('latin1').decode(probe);
    const endIdx = text.indexOf('end_header');
    if (!text.startsWith('ply') || endIdx < 0) throw new Error('This is not a PLY file.');
    let dataStart = endIdx + 'end_header'.length;
    if (text[dataStart] === '\r') dataStart++;
    if (text[dataStart] === '\n') dataStart++;
    const lines = text.slice(0, endIdx).split('\n').map((l) => l.trim());
    if (!lines.some((l) => l === 'format binary_little_endian 1.0')) {
      throw new Error('Only binary little-endian PLY files are supported.');
    }
    let count = null;
    const props = [];
    let inVertex = false;
    let elementsSeen = 0;
    for (const line of lines) {
      const parts = line.split(/\s+/);
      if (parts[0] === 'element') {
        elementsSeen++;
        inVertex = parts[1] === 'vertex';
        if (inVertex) count = Number(parts[2]);
        if (elementsSeen > 1 && inVertex === false && count !== null) break;
      } else if (parts[0] === 'property' && inVertex) {
        if (parts[1] === 'list') throw new Error('List properties are not supported in the vertex element.');
        const size = SIZES[parts[1]];
        if (!size) throw new Error('Unknown PLY property type: ' + parts[1]);
        props.push({ type: parts[1], name: parts[2], size });
      }
    }
    if (count === null || props.length === 0) throw new Error('PLY has no vertex element.');
    let offset = 0;
    for (const p of props) { p.offset = offset; offset += p.size; }
    const stride = offset;
    if (dataStart + count * stride > buffer.byteLength) throw new Error('PLY is shorter than its header says.');
    return { count, props, stride, dataStart, headerText: text.slice(0, dataStart) };
  }

  function propIndex(info, name) {
    return info.props.findIndex((p) => p.name === name);
  }

  // Read one float-like property as a Float32Array over all vertices.
  function readProperty(buffer, info, name) {
    const p = info.props.find((q) => q.name === name);
    if (!p) return null;
    const dv = new DataView(buffer);
    const out = new Float32Array(info.count);
    for (let i = 0; i < info.count; i++) {
      const o = info.dataStart + i * info.stride + p.offset;
      out[i] = p.type === 'double' || p.type === 'float64' ? dv.getFloat64(o, true) : dv.getFloat32(o, true);
    }
    return out;
  }

  // Splat centres as Float32Array(3n): x, y, z per vertex.
  function readCentres(buffer, info = parseHeader(buffer)) {
    const x = readProperty(buffer, info, 'x');
    const y = readProperty(buffer, info, 'y');
    const z = readProperty(buffer, info, 'z');
    if (!x || !y || !z) throw new Error('PLY has no x, y, z properties.');
    const out = new Float32Array(info.count * 3);
    for (let i = 0; i < info.count; i++) {
      out[i * 3] = x[i]; out[i * 3 + 1] = y[i]; out[i * 3 + 2] = z[i];
    }
    return out;
  }

  // A PLY file of the same vertex layout, containing only the rows where keep[i] is true.
  // Props are written as float (or the original type). Returns a Blob.
  function subsetPly(buffer, info, keep, extraComment = '') {
    const rows = [];
    for (let i = 0; i < info.count; i++) if (keep[i]) rows.push(i);
    const header = headerFor(info, rows.length, extraComment);
    const enc = new TextEncoder().encode(header);
    const body = new Uint8Array(rows.length * info.stride);
    const src = new Uint8Array(buffer);
    rows.forEach((row, k) => {
      body.set(src.subarray(info.dataStart + row * info.stride, info.dataStart + (row + 1) * info.stride), k * info.stride);
    });
    return new Blob([enc, body], { type: 'application/octet-stream' });
  }

  function headerFor(info, count, extraComment = '') {
    const lines = ['ply', 'format binary_little_endian 1.0'];
    lines.push('comment Shimmy Splat Scan layer export' + (extraComment ? '. ' + extraComment : ''));
    lines.push(`element vertex ${count}`);
    for (const p of info.props) lines.push(`property ${p.type} ${p.name}`);
    lines.push('end_header');
    return lines.join('\n') + '\n';
  }

  // Coloured point cloud (x y z float, red green blue uchar) from splat centres.
  // colour = clamp(0.5 + 0.2820948 * f_dc, 0, 1) * 255. Skips splats with sigmoid(opacity) < minOpacity.
  function pointCloudPly(buffer, info, keep, minOpacity = 0.3) {
    const x = readProperty(buffer, info, 'x');
    const y = readProperty(buffer, info, 'y');
    const z = readProperty(buffer, info, 'z');
    const fdc = ['f_dc_0', 'f_dc_1', 'f_dc_2'].map((n) => readProperty(buffer, info, n));
    const op = readProperty(buffer, info, 'opacity');
    if (!x || !y || !z || fdc.some((a) => !a)) throw new Error('Splat file has no colour (f_dc) properties.');
    const rows = [];
    for (let i = 0; i < info.count; i++) {
      if (!keep[i]) continue;
      if (op) {
        const sig = 1 / (1 + Math.exp(-op[i]));
        if (sig < minOpacity) continue;
      }
      rows.push(i);
    }
    const stride = 15;
    const buf = new ArrayBuffer(rows.length * stride);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    rows.forEach((i, k) => {
      const o = k * stride;
      dv.setFloat32(o, x[i], true); dv.setFloat32(o + 4, y[i], true); dv.setFloat32(o + 8, z[i], true);
      for (let c = 0; c < 3; c++) {
        const v = Math.min(1, Math.max(0, 0.5 + 0.2820948 * fdc[c][i]));
        u8[o + 12 + c] = Math.round(v * 255);
      }
    });
    const header =
      'ply\nformat binary_little_endian 1.0\ncomment Shimmy Splat Scan points from splat centres. Metres, Y up.\n' +
      `element vertex ${rows.length}\n` +
      'property float x\nproperty float y\nproperty float z\n' +
      'property uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n';
    return new Blob([new TextEncoder().encode(header), buf], { type: 'application/octet-stream' });
  }

  M.ply = { parseHeader, readProperty, readCentres, subsetPly, pointCloudPly, propIndex };
})();
