// Shimmy Splat Scan page wiring.
// Two modes, picked from what the zip or folder contains:
//   session.json            -> session mode: choose keyframes, make a makescan-v1 dataset
//   transforms.json         -> dataset mode: plot the path, export a depth point cloud (older captures)
// Modules loaded before this file: zip.js, mp4.js, select.js, frames.js, dataset.js.
// Everything runs in this browser. There are no network calls.
(() => {
  'use strict';

  const MS = window.MakeScan;
  const { zip, mp4, select: SEL, frames: FR, dataset: DS } = MS;

  const MAX_DEPTH_M = 6;          // dataset mode: ignore depth beyond this (metres)
  const MIN_DEPTH_M = 0.05;       // dataset mode: ignore depth closer than this (metres)
  const SAMPLE_EVERY = 5;         // sharpness pass: every 5th usable frame

  const $ = (id) => document.getElementById(id);
  const state = {
    dataset: null,          // dataset mode
    session: null,          // session mode
    keyframes: null,        // session mode: frame indices, in order
    keyframeInfo: null,     // { cutoff, rejectedShare, moveM, turnDeg, capped }
    previewUrl: null,
    testExclude: null,      // test hook: rectangle (480x360 grey space) ignored by sharpness
    kfSummary: null,        // the numbers behind the keyframe line, so it can be re-written in new units
    kfIndex: 0,             // the keyframe on show
  };
  MS.settings.onChange(() => { renderKeyframeInfo(); if (state.keyframes) renderFrameInfo(state.kfIndex); });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  // ---------- messages (errors at the bottom, never pop-ups) ----------
  function showError(message) {
    const box = $('errors');
    box.hidden = false;
    const p = document.createElement('p');
    p.textContent = message;
    box.appendChild(p);
  }
  function clearErrors() {
    const box = $('errors');
    box.textContent = '';
    box.hidden = true;
  }
  function progress(text) { $('progress').textContent = text; }

  // ---------- opening an input (zip or folder) ----------
  async function openInput(source) {
    const sessionPrefix = zip.findPrefix(source.names, 'session.json');
    if (sessionPrefix !== null) return { mode: 'session', session: await loadSession(source, sessionPrefix) };
    const datasetPrefix = zip.findPrefix(source.names, 'transforms.json');
    if (datasetPrefix !== null) return { mode: 'dataset', dataset: await loadDataset(source, datasetPrefix) };
    throw new Error('Not a Shimmy Splat Scan capture: no session.json or transforms.json inside. Check the file.');
  }

  // Session mode: read the small files; the video stays a Blob and is read by slices.
  async function loadSession(source, base) {
    const sj = JSON.parse(await source.text(base + 'session.json'));
    // Burst sessions from app 0.4.0 wrote the key as "spec". Both are accepted.
    const sessionFormat = sj.format || sj.spec;
    if (sessionFormat !== 'makescan-session-v1') throw new Error('Unknown session format: ' + sessionFormat);
    if (sj.mode === 'photos') return loadPhotoSession(source, base, sj);
    const files = sj.files || {};
    const poses = (await source.text(base + (files.poses || 'poses.jsonl')))
      .split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    if (poses.length === 0) throw new Error('poses.jsonl is empty.');

    let planes = null;
    if (source.names.includes(base + (files.planes || 'planes.json'))) {
      planes = JSON.parse(await source.text(base + (files.planes || 'planes.json'))).planes || [];
    }
    let pointsLines = null;
    if (source.names.includes(base + (files.points || 'points.jsonl'))) {
      pointsLines = (await source.text(base + (files.points || 'points.jsonl')))
        .split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    }

    const videoName = (sj.video && sj.video.file) || 'capture.mp4';
    const mp4Blob = await source.blob(base + videoName);
    const info = await mp4.readMp4(mp4Blob);
    const folderName = base ? base.replace(/\/$/, '') : (sj.started_at || 'session').replace(/[^0-9A-Za-z-]/g, '');
    return { sj, poses, planes, pointsLines, mp4Blob, info, folderName, warnings: [] };
  }

  // Photo sessions (spec 1.7): a burst of JPEG stills. poses.jsonl has one line per photo, with "file".
  // There is no capture.mp4. Missing photos are counted here and shown in the file list.
  async function loadPhotoSession(source, base, sj) {
    const poses = (await source.text(base + 'poses.jsonl'))
      .split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    if (poses.length === 0) throw new Error('poses.jsonl is empty.');
    const missing = [];
    let imageCount = 0;
    for (const p of poses) {
      if (p.file && source.names.includes(base + p.file)) imageCount++;
      else missing.push(p.file || `pose ${p.i}`);
    }
    let photoSize = { w: 0, h: 0 };
    const first = poses.find((p) => p.file && source.names.includes(base + p.file));
    if (first) {
      const bmp = await createImageBitmap(await source.blob(base + first.file));
      photoSize = { w: bmp.width, h: bmp.height };
      bmp.close();
    }
    let planes = null;
    if (source.names.includes(base + 'planes.json')) {
      planes = JSON.parse(await source.text(base + 'planes.json')).planes || [];
    }
    let pointsLines = null;
    if (source.names.includes(base + 'points.jsonl')) {
      pointsLines = (await source.text(base + 'points.jsonl')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    }
    const folderName = base ? base.replace(/\/$/, '') : (sj.started_at || 'session').replace(/[^0-9A-Za-z-]/g, '');
    return { sj, poses, planes, pointsLines, photos: true, source, base, photoSize, imageCount, missing, folderName, warnings: [] };
  }

  // Dataset mode (older makescan-v1 captures with depth maps).
  async function loadDataset(source, base) {
    const meta = JSON.parse(await source.text(base + 'transforms.json'));
    if (meta.format !== 'makescan-v1') throw new Error('Unknown capture format: ' + meta.format);
    const frames = [];
    for (const f of meta.frames) {
      frames.push({
        ...f,
        imageBytes: new Uint8Array(await (await source.blob(base + f.file_path)).arrayBuffer()),
        depthBytes: f.depth_file_path ? new Uint8Array(await (await source.blob(base + f.depth_file_path)).arrayBuffer()) : null,
      });
    }
    return { meta, frames };
  }

  // ---------- session panel ----------
  const fmtDuration = (s) => {
    const m = Math.floor(s / 60), r = s - m * 60;
    return m ? `${m} min ${r.toFixed(0)} s` : `${r.toFixed(1)} s`;
  };

  function showSession(s) {
    if (s.photos) return showPhotoSession(s);
    const { sj, poses, info } = s;
    const reasons = {};
    let normal = 0;
    for (const p of poses) {
      if (p.track === 'normal') normal++;
      const key = p.track === 'normal' ? 'normal' : `${p.track}/${p.reason}`;
      reasons[key] = (reasons[key] || 0) + 1;
    }
    const pct = (100 * normal / poses.length).toFixed(1);
    const dur = Number(sj.duration_s) || poses.length / (sj.video.fps_written || 30);
    $('sess-device').textContent = (sj.device && sj.device.model) || '–';
    $('sess-started').textContent = sj.started_at ? new Date(sj.started_at).toLocaleString() : '–';
    $('sess-duration').textContent = fmtDuration(dur);
    $('sess-frames').textContent = String(poses.length);
    $('sess-video').textContent = `${info.width} × ${info.height} · ${(s.mp4Blob.size / 1e6).toFixed(1)} MB`;
    $('sess-tracking').textContent = `${pct}% normal · ` + Object.entries(reasons)
      .filter(([k]) => k !== 'normal').map(([k, v]) => `${k}: ${v}`).join(', ');
    $('sess-dropped').textContent = String(sj.frames_dropped ?? 0);

    const warn = [];
    if (sj.ended_reason === null || sj.ended_reason === undefined) warn.push('The recording did not stop cleanly. Check the frames before using it.');
    else if (sj.ended_reason !== 'user') warn.push(`The recording ended early: ${sj.ended_reason}.`);
    if (info.width !== sj.video.width || info.height !== sj.video.height) warn.push('The video size does not match session.json.');
    $('sess-warn').textContent = warn.join(' ');
    $('sess-warn').hidden = warn.length === 0;

    // Which files the page found, and whether the session is ready to process.
    const size = (blob) => `${(blob.size / 1e6).toFixed(1)} MB`;
    const rows = [
      { name: 'session.json', state: 'ready', note: `${sj.format}, recorded ${sj.started_at ? new Date(sj.started_at).toLocaleString() : 'unknown time'}` },
      {
        name: 'capture.mp4',
        state: info.codec.startsWith('avc1') && info.samples.length > 0 ? 'ready' : 'missing',
        note: `${info.codec}, ${info.width} × ${info.height}, ${info.samples.length} frames, ${size(s.mp4Blob)}`,
      },
      {
        name: 'poses.jsonl',
        state: poses.length === info.samples.length ? 'ready' : 'missing',
        note: poses.length === info.samples.length
          ? `${poses.length} camera poses, one per video frame`
          : `${poses.length} poses but ${info.samples.length} video frames. The frames cannot be matched.`,
      },
      {
        name: 'planes.json',
        state: s.planes ? 'ready' : 'optional',
        note: s.planes ? `${s.planes.length} planes (walls, floor, ceiling)` : 'not in this session. Optional: needed for the large layer.',
      },
      {
        name: 'points.jsonl',
        state: s.pointsLines ? 'ready' : 'optional',
        note: s.pointsLines ? `${s.pointsLines.length} lines of feature points` : 'not in this session. Optional: a start cloud for training.',
      },
    ];
    renderFileRows(rows);
    const required = rows.filter((r) => r.name === 'capture.mp4' || r.name === 'poses.jsonl');
    const ready = required.every((r) => r.state === 'ready');
    $('sess-ready').textContent = ready
      ? 'Ready. The video and poses are both here. Choose keyframes next.'
      : 'Not ready. The video or the poses are missing or do not match. See the list below.';
    $('sess-ready').className = 'readiness ' + (ready ? 'ok' : 'bad');

    $('session').hidden = false;
    $('summary').hidden = true;
    $('preview').hidden = true;
    state.keyframes = null;
    $('make').disabled = true;
    $('kf-info').textContent = `Path: ${poses.length} frames. Press "Choose keyframes" to pick sharp, well-spread frames.`;
    $('kf-warn').hidden = true;
    drawSessionPlan(poses, SEL.usableFrames(poses), null);
    $('choose').disabled = false;
  }

  // One line per file: READY, MISSING or OPTIONAL, with a note.
  function renderFileRows(rows) {
    const list = $('sess-files');
    list.textContent = '';
    for (const r of rows) {
      const li = document.createElement('li');
      li.className = 'file ' + r.state;
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = r.state === 'ready' ? 'READY' : r.state === 'missing' ? 'MISSING' : 'OPTIONAL';
      const name = document.createElement('strong');
      name.textContent = r.name;
      const note = document.createElement('span');
      note.className = 'note';
      note.textContent = r.note;
      li.append(tag, ' ', name, ' — ', note);
      list.appendChild(li);
    }
  }

  // The session panel for a photo session. Photos and poses are needed. There is no video.
  function showPhotoSession(s) {
    const { sj, poses } = s;
    const reasons = {};
    let normal = 0;
    for (const p of poses) {
      if (p.track === 'normal') normal++;
      const key = p.track === 'normal' ? 'normal' : `${p.track}/${p.reason}`;
      reasons[key] = (reasons[key] || 0) + 1;
    }
    const pct = (100 * normal / poses.length).toFixed(1);
    const dur = Number(sj.duration_s) || Number(poses[poses.length - 1].pts) || 0;
    $('sess-device').textContent = (sj.device && sj.device.model) || '–';
    $('sess-started').textContent = sj.started_at ? new Date(sj.started_at).toLocaleString() : '–';
    $('sess-duration').textContent = fmtDuration(dur);
    $('sess-frames').textContent = `${poses.length} photos`;
    $('sess-video-label').textContent = 'Photos';
    $('sess-video').textContent = s.photoSize.w ? `${s.photoSize.w} × ${s.photoSize.h} JPEG · ${s.imageCount} files` : '–';
    $('sess-tracking').textContent = `${pct}% normal · ` + Object.entries(reasons)
      .filter(([k]) => k !== 'normal').map(([k, v]) => `${k}: ${v}`).join(', ');
    $('sess-dropped').textContent = String(sj.frames_dropped ?? 0);

    const warn = [];
    if (sj.ended_reason === null || sj.ended_reason === undefined) warn.push('The recording did not stop cleanly. Check the photos before using them.');
    else if (sj.ended_reason !== 'user') warn.push(`The recording ended early: ${sj.ended_reason}.`);
    if (s.missing.length) warn.push(`${s.missing.length} photo file(s) named in poses.jsonl are not in the session.`);
    $('sess-warn').textContent = warn.join(' ');
    $('sess-warn').hidden = warn.length === 0;

    const rows = [
      { name: 'session.json', state: 'ready', note: `${sj.format || sj.spec}, mode photos${sj.started_at ? `, recorded ${new Date(sj.started_at).toLocaleString()}` : ''}` },
      {
        name: 'images/',
        state: s.imageCount > 0 && s.missing.length === 0 ? 'ready' : 'missing',
        note: s.missing.length === 0 ? `${s.imageCount} JPEG photos, one for each pose` : `${s.missing.length} photo(s) missing`,
      },
      { name: 'poses.jsonl', state: 'ready', note: `${poses.length} camera poses, one per photo` },
      { name: 'capture.mp4', state: 'optional', note: 'not used by photo sessions (spec 1.7)' },
      {
        name: 'planes.json',
        state: s.planes ? 'ready' : 'optional',
        note: s.planes ? `${s.planes.length} planes (walls, floor, ceiling)` : 'not in this session. Optional: needed for the large layer.',
      },
      {
        name: 'points.jsonl',
        state: s.pointsLines ? 'ready' : 'optional',
        note: s.pointsLines ? `${s.pointsLines.length} lines of feature points` : 'not in this session. Optional: a start cloud for training.',
      },
    ];
    renderFileRows(rows);
    const ready = rows[1].state === 'ready' && rows[2].state === 'ready';
    $('sess-ready').textContent = ready
      ? 'Ready. The photos and poses are both here. Choose keyframes next.'
      : 'Not ready. Some photos named in poses.jsonl are missing. See the list below.';
    $('sess-ready').className = 'readiness ' + (ready ? 'ok' : 'bad');

    $('session').hidden = false;
    $('summary').hidden = true;
    $('preview').hidden = true;
    state.keyframes = null;
    $('make').disabled = true;
    $('kf-info').textContent = `Path: ${poses.length} photos. Press "Choose keyframes" to keep the usable ones.`;
    $('kf-warn').hidden = true;
    drawSessionPlan(poses, SEL.usableFrames(poses), null);
    $('choose').disabled = false;
  }

  // Plan view. Full path as a thin grey line, light dots for unusable frames,
  // dark arrows for keyframes (when chosen).
  function drawSessionPlan(poses, usable, keyframes) {
    const canvas = $('session-plan');
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    const xs = poses.map((p) => p.T[3]), zs = poses.map((p) => p.T[11]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const span = Math.max(maxX - minX, maxZ - minZ, 1) + 1.0;
    const cx0 = (minX + maxX) / 2, cz0 = (minZ + maxZ) / 2;
    const scale = W / span;
    const toPx = (x, z) => [W / 2 + (x - cx0) * scale, H / 2 + (z - cz0) * scale];

    g.strokeStyle = '#9b9182';
    g.lineWidth = 1.5;
    g.beginPath();
    poses.forEach((p, k) => {
      const [px, py] = toPx(p.T[3], p.T[11]);
      if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
    });
    g.stroke();

    const usableSet = new Set(usable);
    poses.forEach((p) => {
      if (usableSet.has(p.i)) return;
      const [px, py] = toPx(p.T[3], p.T[11]);
      g.fillStyle = '#cfc6b6';
      g.beginPath();
      g.arc(px, py, 3, 0, Math.PI * 2);
      g.fill();
    });

    if (keyframes) {
      const size = 12;
      keyframes.forEach((idx, k) => {
        const p = poses[idx];
        const [px, py] = toPx(p.T[3], p.T[11]);
        // Forward direction: camera looks down -Z. World x/z of -Z column.
        const dx = -p.T[2], dz = -p.T[10];
        const len = Math.hypot(dx, dz) || 1;
        const ux = dx / len, uz = dz / len;
        const tip = [px + ux * size * 1.6, py + uz * size * 1.6];
        const left = [px - uz * size * 0.6, py + ux * size * 0.6];
        const right = [px + uz * size * 0.6, py - ux * size * 0.6];
        g.fillStyle = k === 0 ? '#b5452c' : '#1d1b18';
        g.beginPath();
        g.moveTo(tip[0], tip[1]);
        g.lineTo(left[0], left[1]);
        g.lineTo(right[0], right[1]);
        g.closePath();
        g.fill();
      });
    }
  }

  // ---------- settings ----------
  function readSettings() {
    const num = (id, fallback) => {
      const v = Number($(id).value);
      return Number.isFinite(v) && v > 0 ? v : fallback;
    };
    return {
      moveM: num('opt-move', 0.10),
      turnDeg: num('opt-turn', 10),
      maxFrames: Math.round(num('opt-max', 300)),
      scale: Number($('opt-scale').value) || 1,
    };
  }

  // Point cleanup dropdown: the least number of sightings a point needs to be kept. 0 = write no sparse.ply.
  function pointMinLines() {
    const el = $('opt-points');
    const v = el ? Number(el.value) : 2;
    return Number.isFinite(v) && v >= 0 ? v : 2;
  }

  // ---------- keyframe choice (spec section 2, two passes) ----------
  async function chooseKeyframes() {
    const s = state.session;
    if (!s) return;
    clearErrors();
    if (s.photos) return chooseKeyframesFromPhotos(s);
    const opts = readSettings();
    const { poses } = s;
    const usable = SEL.usableFrames(poses);
    if (usable.length === 0) throw new Error('No usable frames: every frame was tracked badly.');
    const { candidates, moveM, turnDeg, capped } = SEL.candidatesWithCap(
      poses, usable, { moveM: opts.moveM, turnDeg: opts.turnDeg }, opts.maxFrames);

    // Pass 1: sharpness on every 5th usable frame, and on every frame in a candidate window.
    const need = new Set();
    usable.forEach((u, k) => { if (k % SAMPLE_EVERY === 0) need.add(u); });
    for (const c of candidates) for (const u of SEL.windowFor(c, usable)) need.add(u);
    const order = [...need].sort((a, b) => a - b);
    const sharp = new Array(poses.length);
    const { W, H } = { W: FR.SHARP_W, H: FR.SHARP_H };
    let done = 0;
    await FR.decodeFrames(s.mp4Blob, s.info, order, async (idx, frame) => {
      const grey = FR.frameToGrey(frame, W, H);
      sharp[idx] = FR.laplacianVariance(grey, W, H, state.testExclude);
      done++;
      if (done % 10 === 0 || done === order.length) progress(`Measuring sharpness: ${done} of ${order.length}…`);
      await tick();
    });

    const sample = usable.filter((u, k) => k % SAMPLE_EVERY === 0).map((u) => sharp[u]);
    const cutoff = SEL.focusCutoff(sample);
    const rejected = usable.filter((u) => !SEL.inFocus(u, sharp, cutoff)).length;
    const rejectedShare = rejected / usable.length;
    const keyframes = SEL.pickKeyframes(poses, sharp, usable, { candidateList: candidates, cutoff });

    state.keyframes = keyframes;
    state.keyframeInfo = { cutoff, rejectedShare, moveM, turnDeg, capped };
    drawSessionPlan(poses, usable, keyframes);

    const slider = $('frame-slider');
    slider.max = String(Math.max(0, keyframes.length - 1));
    slider.value = '0';
    $('preview').hidden = keyframes.length === 0;
    if (keyframes.length) await showKeyframe(0);

    state.kfSummary = { keyframes: keyframes.length, usable: usable.length, moveM, turnDeg, cutoff };
    renderKeyframeInfo();
    const warnings = [];
    if (rejectedShare > 0.4) warnings.push('Many frames are blurry. Move more slowly or add light.');
    if (capped) warnings.push(`More than ${opts.maxFrames} keyframes; the thresholds were raised to fit.`);
    if (keyframes.length < 10) warnings.push('Fewer than 10 keyframes. Try a smaller move or turn value.');
    $('kf-warn').textContent = warnings.join(' ');
    $('kf-warn').hidden = warnings.length === 0;
    $('make').disabled = keyframes.length === 0;
    progress(`Chose ${keyframes.length} keyframes.`);
  }

  // Photo sessions: the app took each photo when the phone was steady and had moved, so every usable
  // photo is kept. Sharpness is not measured for photos yet.
  async function chooseKeyframesFromPhotos(s) {
    const usable = SEL.usableFrames(s.poses);
    if (usable.length === 0) throw new Error('No usable photos: every photo was tracked badly.');
    state.keyframes = usable;
    state.keyframeInfo = null;
    drawSessionPlan(s.poses, usable, usable);
    const slider = $('frame-slider');
    slider.max = String(Math.max(0, usable.length - 1));
    slider.value = '0';
    $('preview').hidden = false;
    await showKeyframe(0);
    $('kf-info').textContent = `${usable.length} keyframes from ${usable.length} usable photos. Every usable photo is kept. Sharpness is not measured for photos yet.`;
    const warnings = [];
    if (usable.length < 10) warnings.push('Fewer than 10 usable photos. Scan a wider walk or more views.');
    $('kf-warn').textContent = warnings.join(' ');
    $('kf-warn').hidden = warnings.length === 0;
    $('make').disabled = usable.length === 0;
    progress(`Kept ${usable.length} photos.`);
  }

  // Show one keyframe: decode it on demand from the video.
  async function showKeyframe(k) {
    const s = state.session;
    const idx = state.keyframes[k];
    if (s.photos) {
      const pose = s.poses[idx];
      const blob = await s.source.blob(s.base + pose.file);
      if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = URL.createObjectURL(blob);
      $('frame-img').src = state.previewUrl;
      $('frame-info').textContent =
        `Photo ${k + 1} of ${state.keyframes.length} · ${pose.file} · t = ${pose.pts.toFixed(2)} s · ` +
        `at x ${MS.settings.length(pose.T[3])}, z ${MS.settings.length(pose.T[11])}`;
      return;
    }
    await FR.decodeFrames(s.mp4Blob, s.info, [idx], async (_i, frame) => {
      const blob = await FR.frameToJpeg(frame, frame.displayWidth, frame.displayHeight, 0.85);
      if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = URL.createObjectURL(blob);
      $('frame-img').src = state.previewUrl;
    });
    state.kfIndex = k;
    renderFrameInfo(k);
  }

  function renderKeyframeInfo() {
    const k = state.kfSummary;
    if (!k) return;
    $('kf-info').textContent =
      `${k.keyframes} keyframes from ${k.usable} usable frames. ` +
      `Each keyframe is at least ${MS.settings.length(k.moveM)} away or turned ${k.turnDeg.toFixed(0)}° from the last. ` +
      `Sharpness cut-off ${k.cutoff.toFixed(1)}.`;
  }

  function renderFrameInfo(k) {
    if (!state.session || !state.keyframes || state.keyframes[k] === undefined) return;
    const idx = state.keyframes[k];
    const pose = state.session.poses[idx];
    $('frame-info').textContent =
      `Keyframe ${k + 1} of ${state.keyframes.length} · frame ${idx} · t = ${pose.pts.toFixed(2)} s · ` +
      `at x ${MS.settings.length(pose.T[3])}, z ${MS.settings.length(pose.T[11])}`;
  }

  // ---------- dataset from keyframes ----------
  async function makeDataset() {
    const s = state.session;
    if (!s || !state.keyframes || state.keyframes.length === 0) return;
    clearErrors();
    const opts = readSettings();
    const scale = opts.scale;
    if (s.photos) return makeDatasetFromPhotos(s, scale);
    const outW = Math.round(s.info.width * scale), outH = Math.round(s.info.height * scale);
    const keyframes = state.keyframes;
    const jpegs = new Map();
    let done = 0;
    progress(`Frame 0 of ${keyframes.length}…`);
    await FR.decodeFrames(s.mp4Blob, s.info, keyframes, async (idx, frame) => {
      jpegs.set(idx, await FR.frameToJpeg(frame, outW, outH, 0.92));
      done++;
      progress(`Frame ${done} of ${keyframes.length}…`);
      await tick();
    });

    const kfRecords = keyframes.map((idx, k) => {
      const p = s.poses[idx];
      return {
        i: idx, pts: p.pts, T: p.T, K: p.K,
        file: `images/${String(k).padStart(4, '0')}.jpg`,
      };
    });
    const hasPly = !!(s.pointsLines && s.pointsLines.length) && pointMinLines() > 0;
    const ply = hasPly ? DS.buildSparsePly(s.pointsLines, pointMinLines()) : null;
    const transforms = DS.buildTransforms({
      sourceSession: s.folderName, w: s.info.width, h: s.info.height,
      keyframes: kfRecords, scale, plyFile: ply ? 'sparse.ply' : null,
    });

    const entries = [{ name: 'dataset/transforms.json', blob: new Blob([JSON.stringify(transforms, null, 1)], { type: 'application/json' }) }];
    kfRecords.forEach((kf, k) => entries.push({ name: 'dataset/' + kf.file, blob: jpegs.get(kf.i) }));
    if (ply) entries.push({ name: 'dataset/sparse.ply', blob: ply.blob });
    progress('Writing the zip…');
    await tick();
    const zipBlob = await DS.makeZip(entries);
    download(zipBlob, `make-scan-dataset-${s.folderName}.zip`);
    const note = ply ? `${ply.count} sparse points` : 'no sparse points';
    progress(`Made a dataset of ${keyframes.length} frames (${(zipBlob.size / 1e6).toFixed(1)} MB, ${note}).`);
  }

  // Photo sessions: the photos are copied as they are at full size. Other scales are re-encoded.
  async function makeDatasetFromPhotos(s, scale) {
    const keyframes = state.keyframes;
    const { w, h } = s.photoSize;
    const outW = Math.round(w * scale), outH = Math.round(h * scale);
    const kfRecords = [];
    const entries = [];
    let done = 0;
    for (let k = 0; k < keyframes.length; k++) {
      const pose = s.poses[keyframes[k]];
      const file = `images/${String(k).padStart(4, '0')}.jpg`;
      let blob = await s.source.blob(s.base + pose.file);
      if (scale !== 1) blob = await resizeJpeg(blob, outW, outH);
      entries.push({ name: 'dataset/' + file, blob });
      kfRecords.push({ i: keyframes[k], pts: pose.pts, T: pose.T, K: pose.K, file });
      done++;
      progress(`Photo ${done} of ${keyframes.length}…`);
      await tick();
    }
    const hasPly = !!(s.pointsLines && s.pointsLines.length) && pointMinLines() > 0;
    const ply = hasPly ? DS.buildSparsePly(s.pointsLines, pointMinLines()) : null;
    const transforms = DS.buildTransforms({
      sourceSession: s.folderName, w, h, keyframes: kfRecords, scale, plyFile: ply ? 'sparse.ply' : null,
    });
    entries.unshift({ name: 'dataset/transforms.json', blob: new Blob([JSON.stringify(transforms, null, 1)], { type: 'application/json' }) });
    if (ply) entries.push({ name: 'dataset/sparse.ply', blob: ply.blob });
    progress('Writing the zip…');
    await tick();
    const zipBlob = await DS.makeZip(entries);
    download(zipBlob, `make-scan-dataset-${s.folderName}.zip`);
    progress(`Made a dataset of ${keyframes.length} photos (${(zipBlob.size / 1e6).toFixed(1)} MB).`);
  }

  async function resizeJpeg(blob, w, h) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return new Promise((resolve, reject) => c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not resize a photo.'))), 'image/jpeg', 0.92));
  }

  // ---------- dataset mode: plot and depth export (unchanged behaviour) ----------
  function cameraPose(m) {
    return { x: m[0][3], y: m[1][3], z: m[2][3], dx: -m[0][2], dz: -m[2][2] };
  }

  function drawPlan(frames) {
    const canvas = $('plan');
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    const poses = frames.map((f) => cameraPose(f.transform_matrix));
    const xs = poses.map((p) => p.x), zs = poses.map((p) => p.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const span = Math.max(maxX - minX, maxZ - minZ, 1) + 1.0;
    const cx0 = (minX + maxX) / 2, cz0 = (minZ + maxZ) / 2;
    const scale = W / span;
    const toPx = (x, z) => [W / 2 + (x - cx0) * scale, H / 2 + (z - cz0) * scale];

    g.strokeStyle = '#9b9182';
    g.lineWidth = 1.5;
    g.beginPath();
    poses.forEach((p, i) => {
      const [px, py] = toPx(p.x, p.z);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    });
    g.stroke();

    const size = 12;
    poses.forEach((p, i) => {
      const [px, py] = toPx(p.x, p.z);
      const len = Math.hypot(p.dx, p.dz) || 1;
      const ux = p.dx / len, uz = p.dz / len;
      const tip = [px + ux * size * 1.6, py + uz * size * 1.6];
      const left = [px - uz * size * 0.6, py + ux * size * 0.6];
      const right = [px + uz * size * 0.6, py - ux * size * 0.6];
      g.fillStyle = i === 0 ? '#b5452c' : '#1d1b18';
      g.beginPath();
      g.moveTo(tip[0], tip[1]);
      g.lineTo(left[0], left[1]);
      g.lineTo(right[0], right[1]);
      g.closePath();
      g.fill();
    });
  }

  async function decodeImage(bytes) {
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const g = canvas.getContext('2d');
    g.drawImage(bitmap, 0, 0);
    bitmap.close && bitmap.close();
    return { w: canvas.width, h: canvas.height, data: g.getImageData(0, 0, canvas.width, canvas.height).data };
  }

  // Back-projects each depth pixel into camera space, then into world space with
  // the frame's camera-to-world matrix. Colours come from the matching JPEG pixel.
  async function buildCloud(ds, progressFn) {
    const { meta, frames } = ds;
    const dw = meta.depth_w, dh = meta.depth_h;
    const maxPoints = frames.length * dw * dh;
    const xyz = new Float32Array(maxPoints * 3);
    const rgb = new Uint8Array(maxPoints * 3);
    let n = 0;

    for (let fi = 0; fi < frames.length; fi++) {
      const f = frames[fi];
      if (!f.depthBytes) continue;
      progressFn(`Fusing frame ${fi + 1} of ${frames.length}…`);
      const { fl_x: fx, fl_y: fy, cx, cy, w: W, h: H, transform_matrix: M } = f;
      const img = await decodeImage(f.imageBytes);
      const sx = img.w / W, sy = img.h / H;
      const dv = new DataView(f.depthBytes.buffer, f.depthBytes.byteOffset, f.depthBytes.byteLength);

      for (let v = 0; v < dh; v++) {
        const yImg = (v + 0.5) * H / dh;
        for (let u = 0; u < dw; u++) {
          const d = dv.getFloat32((v * dw + u) * 4, true);
          if (!(d > MIN_DEPTH_M && d < MAX_DEPTH_M)) continue;   // also rejects NaN
          const xImg = (u + 0.5) * W / dw;
          const X = (xImg - cx) * d / fx;
          const Y = -(yImg - cy) * d / fy;
          const Z = -d;
          const wx = M[0][0] * X + M[0][1] * Y + M[0][2] * Z + M[0][3];
          const wy = M[1][0] * X + M[1][1] * Y + M[1][2] * Z + M[1][3];
          const wz = M[2][0] * X + M[2][1] * Y + M[2][2] * Z + M[2][3];
          const px = Math.min(img.w - 1, Math.floor(xImg * sx));
          const py = Math.min(img.h - 1, Math.floor(yImg * sy));
          const k = (py * img.w + px) * 4;
          xyz[n * 3] = wx; xyz[n * 3 + 1] = wy; xyz[n * 3 + 2] = wz;
          rgb[n * 3] = img.data[k]; rgb[n * 3 + 1] = img.data[k + 1]; rgb[n * 3 + 2] = img.data[k + 2];
          n++;
        }
      }
      await tick();
    }
    return { xyz: xyz.subarray(0, n * 3), rgb: rgb.subarray(0, n * 3), count: n };
  }

  function encodePly({ xyz, rgb, count }) {
    const header =
      'ply\n' +
      'format binary_little_endian 1.0\n' +
      'comment Shimmy Splat Scan point cloud. Metres, ARKit world frame (y up).\n' +
      `element vertex ${count}\n` +
      'property float x\nproperty float y\nproperty float z\n' +
      'property uchar red\nproperty uchar green\nproperty uchar blue\n' +
      'end_header\n';
    const headerBytes = new TextEncoder().encode(header);
    const stride = 15;
    const buffer = new ArrayBuffer(headerBytes.length + count * stride);
    const out = new Uint8Array(buffer);
    const dv = new DataView(buffer);
    out.set(headerBytes, 0);
    let off = headerBytes.length;
    for (let i = 0; i < count; i++) {
      dv.setFloat32(off, xyz[i * 3], true);
      dv.setFloat32(off + 4, xyz[i * 3 + 1], true);
      dv.setFloat32(off + 8, xyz[i * 3 + 2], true);
      out[off + 12] = rgb[i * 3];
      out[off + 13] = rgb[i * 3 + 1];
      out[off + 14] = rgb[i * 3 + 2];
      off += stride;
    }
    return new Blob([buffer], { type: 'application/octet-stream' });
  }

  function showDatasetCapture(ds) {
    const { meta, frames } = ds;
    const withDepth = frames.filter((f) => f.depthBytes).length;
    $('s-frames').textContent = String(frames.length);
    $('s-size').textContent = `${meta.frames[0].w} × ${meta.frames[0].h}`;
    $('s-depth').textContent = withDepth ? `${withDepth} of ${frames.length}` : 'none';
    $('summary').hidden = false;
    $('session').hidden = true;
    $('preview').hidden = true;
    $('export').disabled = withDepth === 0;
    drawPlan(frames);
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------- wiring ----------
  async function handleSource(source, label) {
    clearErrors();
    state.dataset = null;
    state.session = null;
    state.keyframes = null;
    $('summary').hidden = true;
    $('session').hidden = true;
    $('preview').hidden = true;
    progress(`Reading ${label}…`);
    try {
      const opened = await openInput(source);
      if (opened.mode === 'session') {
        state.session = opened.session;
        showSession(state.session);
        progress(`Loaded the session: ${state.session.poses.length} frames.`);
      } else {
        state.dataset = opened.dataset;
        showDatasetCapture(state.dataset);
        progress(`Loaded ${state.dataset.frames.length} keyframes.`);
      }
    } catch (err) {
      showError(err.message);
      progress('');
    }
  }

  async function openZipFile(file) {
    const source = await zip.openZip(file);
    await handleSource(source, file.name);
  }

  $('file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    clearErrors();
    try {
      await openZipFile(file);
    } catch (err) {
      showError(err.message);
      progress('');
    }
  });

  $('folder').addEventListener('change', async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    await handleSource(zip.openFolder(files), 'the folder');
  });

  // Drag and drop of one zip onto the drop area.
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('dragging'); }));
  drop.addEventListener('drop', async (e) => {
    const file = e.dataTransfer && e.dataTransfer.files[0];
    if (!file) return;
    clearErrors();
    try { await openZipFile(file); } catch (err) { showError(err.message); progress(''); }
  });

  $('frame-slider').addEventListener('input', async (event) => {
    if (!state.keyframes) return;
    clearErrors();
    try { await showKeyframe(Number(event.target.value)); } catch (err) { showError(err.message); }
  });

  $('choose').addEventListener('click', async () => {
    $('choose').disabled = true;
    $('make').disabled = true;
    try { await chooseKeyframes(); }
    catch (err) { showError('Choosing keyframes failed: ' + err.message); progress(''); }
    finally { $('choose').disabled = !state.session; $('make').disabled = !(state.keyframes && state.keyframes.length); }
  });

  $('make').addEventListener('click', async () => {
    $('make').disabled = true;
    try { await makeDataset(); }
    catch (err) { showError('Making the dataset failed: ' + err.message); progress(''); }
    finally { $('make').disabled = !(state.keyframes && state.keyframes.length); }
  });

  $('export').addEventListener('click', async () => {
    if (!state.dataset) return;
    clearErrors();
    $('export').disabled = true;
    try {
      const cloud = await buildCloud(state.dataset, (msg) => progress(msg));
      if (cloud.count === 0) throw new Error('No usable depth points found in this capture.');
      progress(`Writing ${cloud.count.toLocaleString()} points…`);
      await tick();
      download(encodePly(cloud), 'make-scan.ply');
      progress(`Exported ${cloud.count.toLocaleString()} points to make-scan.ply.`);
    } catch (err) {
      showError('Export failed: ' + err.message);
      progress('');
    } finally {
      $('export').disabled = false;
    }
  });

  // Hooks for the browser tests only. Not used by the page itself.
  window.__makeScan = {
    get session() { return state.session; },
    get keyframes() { return state.keyframes; },
    get keyframeInfo() { return state.keyframeInfo; },
    set testExclude(rect) { state.testExclude = rect; },
    buildCloud, encodePly, loadDataset,
  };
})();
