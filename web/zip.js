// Shimmy Splat Scan: lazy zip reader and folder reader.
// Reads only the zip directory up front, and file data on demand with Blob.slice,
// so a 300 MB+ session zip never has to fit in memory.
// Both readers return the same interface: { names, has(name), blob(name) }.
// Attaches to window.MakeScan.zip. No network.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const EOCD_SIG = 0x06054b50;
  const CEN_SIG = 0x02014b50;
  const LOC_SIG = 0x04034b50;
  const ZIP64_MSG = "This zip uses Zip64, which isn't supported. Copy the session folder instead.";

  async function u32At(blob, offset) {
    const v = new DataView(await blob.slice(offset, offset + 4).arrayBuffer());
    return v.getUint32(0, true);
  }

  // Read the central directory of a zip File/Blob without reading its data.
  async function openZip(file) {
    const size = file.size;
    if (size < 22) throw new Error('This is not a zip file (too small).');
    const tailLen = Math.min(size, 65557);
    const tailStart = size - tailLen;
    const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
    const tv = new DataView(tail.buffer);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tv.getUint32(i, true) === EOCD_SIG) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This is not a zip file (end record not found).');

    const count = tv.getUint16(eocd + 10, true);
    const cdSize = tv.getUint32(eocd + 12, true);
    const cdOffset = tv.getUint32(eocd + 16, true);
    if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) throw new Error(ZIP64_MSG);

    const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
    const bytes = new Uint8Array(cd.buffer);
    const decoder = new TextDecoder('utf-8');
    const entries = new Map();
    let p = 0;
    for (let n = 0; n < count; n++) {
      if (cd.getUint32(p, true) !== CEN_SIG) throw new Error('Zip directory is damaged.');
      const method = cd.getUint16(p + 10, true);
      const compSize = cd.getUint32(p + 20, true);
      const nameLen = cd.getUint16(p + 28, true);
      const extraLen = cd.getUint16(p + 30, true);
      const commentLen = cd.getUint16(p + 32, true);
      const localOffset = cd.getUint32(p + 42, true);
      const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;
      entries.set(name, { method, compSize, localOffset });
    }
    return makeSource(entries, async (name) => {
      const e = entries.get(name);
      if (!e) throw new Error('Missing file in zip: ' + name);
      const head = new DataView(await file.slice(e.localOffset, e.localOffset + 30).arrayBuffer());
      if (head.getUint32(0, true) !== LOC_SIG) throw new Error('Zip entry header is damaged: ' + name);
      const start = e.localOffset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = file.slice(start, start + e.compSize);
      if (e.method === 0) return data;
      if (e.method === 8) {
        const stream = data.stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).blob();
      }
      throw new Error('Unsupported zip compression method ' + e.method + '.');
    });
  }

  // A folder chosen with <input webkitdirectory>. Names keep the top folder,
  // so they match the zip layout (folder as top entry).
  function openFolder(fileList) {
    const entries = new Map();
    for (const f of Array.from(fileList || [])) {
      const name = f.webkitRelativePath || f.name;
      if (name) entries.set(name, f);
    }
    return makeSource(entries, async (name) => {
      const f = entries.get(name);
      if (!f) throw new Error('Missing file in folder: ' + name);
      return f;
    }, 'folder');
  }

  function makeSource(keys, readBlob, kind = 'zip') {
    const isMap = keys instanceof Map;
    const names = isMap ? [...keys.keys()] : keys;
    const cache = new Map();
    return {
      kind,
      names,
      has: (name) => (isMap ? keys.has(name) : names.includes(name)),
      blob: (name) => {
        if (!cache.has(name)) cache.set(name, readBlob(name));
        return cache.get(name);
      },
      text: async (name) => (await (await readBlob(name)).text()),
    };
  }

  // Find a file at the top of the source or one folder down. Returns its prefix
  // ('' or 'folder/') or null. Used to find session.json and transforms.json.
  function findPrefix(names, file) {
    if (names.includes(file)) return '';
    const hit = names.find((n) => {
      const parts = n.split('/');
      return parts.length === 2 && parts[1] === file;
    });
    return hit ? hit.slice(0, hit.length - file.length) : null;
  }

  M.zip = { openZip, openFolder, findPrefix, ZIP64_MSG };
})();
