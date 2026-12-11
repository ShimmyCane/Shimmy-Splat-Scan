// Shimmy Splat Scan: standalone splat viewer (todo F3) and layer tagging (G1).
// Renders with Spark on three.js (vendored in vendor/spark, a classic script so it runs from file://).
// Orbit and walk modes. Optional session zip for room planes and the camera path. Boxes tag
// large objects; layers split the splat into large and small; export writes the layer files.
// Attaches nothing global except window.__viewer (hooks for the browser test).
(() => {
  'use strict';
  const MS = window.MakeScan;
  const { THREE, OrbitControls, PointerLockControls, SparkRenderer, SplatMesh } = window.MSVendor;
  const { ply, layers, zip, dataset } = MS;

  const WALK_SPEED = 1.2, RUN_SPEED = 3.0;
  // Touch screens (F.2): no double-click, no keys, no pointer lock. Walk needs a keyboard for now.
  const touchUI = window.matchMedia('(pointer: coarse)').matches;
  const CLOSE_M = 1.0, FLY_S = 0.6;   // double-click: stop this far short of the point, over this many seconds
  const eyeM = () => MS.settings.eyeHeightM();   // from Settings (default 5 ft 3 in, about 1.6 m)
  const FT_PER_M = 3.28084;
  const PAPER = 0xf4efe6;

  const $ = (id) => document.getElementById(id);
  const state = {
    bytes: null, info: null, centres: null,        // the loaded splat file
    splat: null, large: null, small: null,         // Spark meshes: full, and the two layers
    planes: [], floorY: null, bounds: null,
    session: null, pathLine: null, planeLines: [],
    boxes: [], boxObjs: new Map(), nextBox: 1,
    mode: 'orbit', keys: {}, layerTimer: null, layerRun: 0,
    counts: null,
    fly: null, lastFly: null, flights: 0,         // double-click flight (F.1)
    lockTimer: null,                              // walk-mode pointer lock, held back for a double-click
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  // ---------- messages ----------
  function showError(message) {
    const box = $('errors');
    box.hidden = false;
    const p = document.createElement('p');
    p.textContent = message;
    box.appendChild(p);
  }
  function clearErrors() { $('errors').textContent = ''; $('errors').hidden = true; }
  function setStatus(text) { $('status').textContent = text; }
  function progress(text) { $('progress').textContent = text; }

  // ---------- renderer and scene ----------
  const stage = $('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(stage.clientWidth || 800, 560);
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);
  const camera = new THREE.PerspectiveCamera(60, (stage.clientWidth || 800) / 560, 0.02, 500);
  camera.position.set(0, eyeM(), 3);
  const spark = new SparkRenderer({ renderer });
  scene.add(spark);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1, 0);
  orbit.update();
  const pointer = new PointerLockControls(camera, renderer.domElement);
  pointer.addEventListener('unlock', () => { if (state.mode === 'walk') setMode('orbit'); });

  // Walk mode: a single click locks the pointer after a short wait. A double-click must not lock it,
  // because a locked pointer no longer reports where it is on the screen, so the flight would miss.
  renderer.domElement.addEventListener('click', (e) => {
    clearTimeout(state.lockTimer);
    if (state.mode === 'walk' && !pointer.isLocked && e.detail === 1) {
      state.lockTimer = setTimeout(() => { if (state.mode === 'walk') pointer.lock(); }, 250);
    }
  });
  // F.1: double-click a splat to walk closer. Any press or wheel turn takes control back.
  renderer.domElement.addEventListener('dblclick', (e) => {
    clearTimeout(state.lockTimer);
    if (pickAt(e.clientX, e.clientY)) return;          // a box: the box drag owns the pointer
    const hit = pickSplat(e.clientX, e.clientY);
    if (hit) startFly(hit);
  });
  renderer.domElement.addEventListener('pointerdown', () => cancelFly());
  renderer.domElement.addEventListener('wheel', () => cancelFly(), { passive: true });
  // Touch (F.2): there is no double-click on a touchscreen, so two quick taps in the same spot count as one.
  let lastTap = null;
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const now = performance.now();
    const twice = lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24;
    if (!twice) { lastTap = { t: now, x: e.clientX, y: e.clientY }; return; }
    lastTap = null;
    if (pickAt(e.clientX, e.clientY)) return;          // a box: the box drag owns the pointer
    const hit = pickSplat(e.clientX, e.clientY);
    if (hit) startFly(hit);
  });

  window.addEventListener('resize', () => {
    const w = stage.clientWidth || 800;
    renderer.setSize(w, 560);
    camera.aspect = w / 560;
    camera.updateProjectionMatrix();
  });

  // Walk movement (W A S D, Shift to run), eye height above the floor.
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
  function walkStep(dt) {
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-8) return;
    fwd.normalize();
    right.crossVectors(fwd, camera.up).normalize();
    move.set(0, 0, 0);
    if (state.keys.w) move.add(fwd);
    if (state.keys.s) move.sub(fwd);
    if (state.keys.d) move.add(right);
    if (state.keys.a) move.sub(right);
    if (move.lengthSq() > 0) {
      const speed = state.keys.shift ? RUN_SPEED : WALK_SPEED;
      camera.position.addScaledVector(move.normalize(), speed * dt);
    }
    camera.position.y = (state.floorY ?? 0) + eyeM();
  }

  let lastTime = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    if (state.fly) stepFly(now);
    else if (state.mode === 'orbit') orbit.update();
    else walkStep(dt);
    renderer.render(scene, camera);
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Escape' && state.mode === 'walk') { setMode('orbit'); return; }
    if ('wasd'.includes(k) && k.length === 1) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;   // leave Ctrl+S and friends alone
      cancelFly();
      if (state.mode === 'orbit') setMode('walk');      // W A S D walk at once, as in SuperSplat's fly mode
      state.keys[k] = true;
    }
    if (e.key === 'Shift') state.keys.shift = true;
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if ('wasd'.includes(k) && k.length === 1) state.keys[k] = false;
    if (e.key === 'Shift') state.keys.shift = false;
  });

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    if (mode === 'walk') {
      orbit.enabled = false;
      if (state.floorY !== null) camera.position.y = state.floorY + eyeM();
      $('mode-walk').classList.add('primary');
      $('mode-orbit').classList.remove('primary');
      $('mode-hint').textContent = 'Walk: click the view to look around. W A S D to move, Shift to run. Double-click a point to move closer. Esc leaves walk mode.';
    } else {
      if (pointer.isLocked) pointer.unlock();
      camera.getWorldDirection(fwd);
      orbit.target.copy(camera.position).addScaledVector(fwd, 2);
      orbit.enabled = true;
      orbit.update();
      $('mode-orbit').classList.add('primary');
      $('mode-walk').classList.remove('primary');
      $('mode-hint').textContent = orbitHint();
    }
  }
  $('mode-orbit').addEventListener('click', () => setMode('orbit'));
  $('mode-walk').addEventListener('click', () => setMode('walk'));

  // ---------- bounds, floor, scale ----------
  function percentile(values, p) {
    const sorted = Float32Array.from(values).sort();
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
    return sorted[idx];
  }

  function computeBounds() {
    const c = state.centres;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < c.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (c[i + k] < min[k]) min[k] = c[i + k];
        if (c[i + k] > max[k]) max[k] = c[i + k];
      }
    }
    state.bounds = { min, max };
  }

  function floorFromPlanes() {
    const floor = state.planes.find((p) => p.classification === 'floor');
    return floor ? floor.T[7] : null;
  }

  function computeFloor() {
    const fromPlane = floorFromPlanes();
    if (fromPlane !== null) { state.floorY = fromPlane; return; }
    const ys = new Float32Array(state.centres.length / 3);
    for (let i = 0; i < ys.length; i++) ys[i] = state.centres[i * 3 + 1];
    state.floorY = percentile(ys, 0.02);
  }

  function feet(m) { return MS.settings.length(m); }

  function updateInfo() {
    const b = state.bounds;
    const sizeX = b.max[0] - b.min[0], sizeZ = b.max[2] - b.min[2];
    $('i-count').textContent = state.info ? state.info.count.toLocaleString() : '–';
    $('i-size').textContent = `${feet(sizeX)} × ${feet(sizeZ)}`;
    $('i-floor').textContent = state.floorY === null ? '–' : `y = ${feet(state.floorY)}`;
    const ys = new Float32Array(state.centres.length / 3);
    for (let i = 0; i < ys.length; i++) ys[i] = state.centres[i * 3 + 1];
    const splatHeight = percentile(ys, 0.98) - percentile(ys, 0.02);
    $('i-height').textContent = feet(splatHeight);
    updateScaleCheck(splatHeight);
    updateOutside();
  }

  // Floater check: splats well outside the room planes (only when planes are loaded).
  function updateOutside() {
    const el = $('i-outside');
    if (!state.planes.length || !state.centres) { el.textContent = 'needs a session (room planes)'; return; }
    const r = layers.countOutsideRoom(state.centres, state.planes);
    el.textContent = `${r.outside.toLocaleString()} of ${r.total.toLocaleString()} (${(100 * r.share).toFixed(2)}%)`;
  }

  function updateScaleCheck(splatHeight) {
    const ceiling = state.planes.find((p) => p.classification === 'ceiling');
    const floor = state.planes.find((p) => p.classification === 'floor');
    const warn = $('scale-warn');
    if (!ceiling || !floor) { warn.hidden = true; return; }
    const planeHeight = ceiling.T[7] - floor.T[7];
    const diff = Math.abs(splatHeight - planeHeight) / planeHeight;
    warn.hidden = false;
    if (diff > 0.10) {
      warn.className = 'warn';
      warn.textContent = `The splat is ${feet(splatHeight)} from floor to top, but the room planes say ${feet(planeHeight)}. The trainer may have rescaled the scene. Check before using the layers.`;
    } else {
      warn.className = 'how';
      warn.textContent = `Scale check OK: the splat height is within 10% of the room planes (${feet(planeHeight)}).`;
    }
  }

  // ---------- splat loading ----------
  function disposeMesh(mesh) {
    if (!mesh) return;
    scene.remove(mesh);
    if (typeof mesh.dispose === 'function') mesh.dispose();
  }

  async function loadSplatFile(file) {
    clearErrors();
    progress(`Reading ${file.name}…`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = ply.parseHeader(bytes.buffer);
    const centres = ply.readCentres(bytes.buffer, info);

    disposeMesh(state.splat);
    disposeMesh(state.large);
    disposeMesh(state.small);
    state.large = state.small = null;
    state.bytes = bytes;
    state.info = info;
    state.centres = centres;
    state.counts = null;

    state.splat = new SplatMesh({ fileBytes: bytes.slice(), fileType: 'ply', fileName: file.name });
    scene.add(state.splat);
    await state.splat.initialized;

    computeBounds();
    computeFloor();
    frameView();
    updateInfo();
    enableControls(true);
    setStatus(`Loaded ${file.name}: ${info.count.toLocaleString()} splats.`);
    progress('');
    scheduleLayers(0);
  }

  function frameView() {
    const b = state.bounds;
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    orbit.target.set(cx, state.floorY + 1, cz);
    // Start inside the room, near one corner, looking at the middle (a scan is viewed from inside).
    camera.position.set(cx + size * 0.3, state.floorY + size * 0.55, cz + size * 0.35);
    camera.near = Math.max(0.02, size / 2000);
    camera.far = Math.max(200, size * 20);
    camera.updateProjectionMatrix();
    orbit.update();
  }

  function orbitHint() {
    return touchUI
      ? 'Orbit: drag to turn, pinch to zoom, two fingers to pan. Double-tap a point to move closer. Walk needs a keyboard, so it is off on a phone.'
      : 'Orbit: drag to turn, wheel to zoom, right-drag to pan. Double-click a point to move closer. W A S D to walk.';
  }

  function enableControls(on) {
    for (const id of ['mode-orbit', 'mode-walk', 'reset', 'add-box', 'save-layers', 'export-layers', 'load-layers']) {
      $(id).disabled = !on;
    }
    $('load-layers').disabled = !on;
    if (touchUI) $('mode-walk').disabled = true;
    $('walk-help').hidden = touchUI;
    if (on && touchUI) $('mode-hint').textContent = orbitHint();
  }

  // ---------- session (planes and camera path) ----------
  async function loadSessionFile(file) {
    clearErrors();
    const src = await zip.openZip(file);
    const prefix = zip.findPrefix(src.names, 'session.json');
    if (prefix === null) throw new Error('This zip has no session.json. Load a session zip, or leave it empty.');
    // Read everything first, then assign, so no reader sees planes without the rest.
    const planesName = prefix + 'planes.json';
    const planes = src.names.includes(planesName) ? JSON.parse(await src.text(planesName)).planes || [] : [];
    const poses = (await src.text(prefix + 'poses.jsonl')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    state.planes = planes;
    state.session = { poses, folder: prefix };
    buildPathAndPlanes();
    $('show-path').disabled = false;
    $('show-path').checked = true;
    if (state.centres) {
      computeFloor();
      updateInfo();
      frameView();
      scheduleLayers(0);
    }
    setStatus(`Session loaded: ${poses.length} camera poses and ${state.planes.length} planes.`);
  }

  function buildPathAndPlanes() {
    disposePathObjects();
    const pts = state.session.poses.map((p) => new THREE.Vector3(p.T[3], p.T[7], p.T[11]));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    state.pathLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9b9182 }));
    scene.add(state.pathLine);

    const colour = { wall: 0x1d1b18, floor: 0x6b645a, ceiling: 0xb5452c };
    for (const p of state.planes) {
      const loop = p.boundary.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const m = new THREE.Matrix4().set(
        p.T[0], p.T[1], p.T[2], p.T[3],
        p.T[4], p.T[5], p.T[6], p.T[7],
        p.T[8], p.T[9], p.T[10], p.T[11],
        0, 0, 0, 1);
      const geometry = new THREE.BufferGeometry().setFromPoints(loop);
      const line = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color: colour[p.classification] || 0x9b9182 }));
      line.applyMatrix4(m);
      scene.add(line);
      state.planeLines.push(line);
    }
    applyOverlayVisibility();
  }

  function disposePathObjects() {
    if (state.pathLine) { scene.remove(state.pathLine); state.pathLine.geometry.dispose(); state.pathLine = null; }
    for (const l of state.planeLines) { scene.remove(l); l.geometry.dispose(); }
    state.planeLines = [];
  }

  function applyOverlayVisibility() {
    const on = $('show-path').checked;
    if (state.pathLine) state.pathLine.visible = on;
    for (const l of state.planeLines) l.visible = on;
  }
  $('show-path').addEventListener('change', applyOverlayVisibility);

  // ---------- boxes (G1) ----------
  // Each box has a line drawing, an invisible solid to pick it with, and four face handles.
  // Drag the box to move it on the floor. Drag a face handle to resize that side (the opposite
  // face stays put). The orbit controls are paused during a box drag.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitEdges = new THREE.EdgesGeometry(unitBox);
  const handleGeometry = new THREE.SphereGeometry(0.07, 12, 8);
  const handleMaterial = new THREE.MeshBasicMaterial({ color: 0x1d1b18 });
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xb5452c });
  const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const HANDLES = [['x', 1], ['x', -1], ['z', 1], ['z', -1]];

  function boxObjects(box) {
    let obj = state.boxObjs.get(box.id);
    if (!obj) {
      const line = new THREE.LineSegments(unitEdges, lineMaterial);
      const hit = new THREE.Mesh(unitBox, hitMaterial);
      hit.userData = { boxId: box.id };
      const handles = HANDLES.map(([axis, sign]) => {
        const h = new THREE.Mesh(handleGeometry, handleMaterial);
        h.userData = { boxId: box.id, axis, sign };
        return h;
      });
      obj = { line, hit, handles };
      for (const o of [line, hit, ...handles]) scene.add(o);
      state.boxObjs.set(box.id, obj);
    }
    return obj;
  }

  // A point given in the box's own frame (offsets from its centre, before yaw) in world space.
  // Yaw is about +Y. This matches layers.js boxCorners.
  function boxWorldPoint(box, lx, ly, lz) {
    const a = ((box.yaw_deg || 0) * Math.PI) / 180;
    const c = Math.cos(a), sn = Math.sin(a);
    return [box.center[0] + c * lx + sn * lz, box.center[1] + ly, box.center[2] - sn * lx + c * lz];
  }

  function boxMesh(box) {
    const obj = boxObjects(box);
    const rot = ((box.yaw_deg || 0) * Math.PI) / 180;
    for (const o of [obj.line, obj.hit]) {
      o.position.set(box.center[0], box.center[1], box.center[2]);
      o.scale.set(box.size[0], box.size[1], box.size[2]);
      o.rotation.set(0, rot, 0);
    }
    HANDLES.forEach(([axis, sign], i) => {
      const hx = axis === 'x' ? (sign * box.size[0]) / 2 : 0;
      const hz = axis === 'z' ? (sign * box.size[2]) / 2 : 0;
      obj.handles[i].position.set(...boxWorldPoint(box, hx, 0, hz));
    });
    return obj.line;
  }

  function removeBoxObjects(id) {
    const obj = state.boxObjs.get(id);
    if (!obj) return;
    for (const o of [obj.line, obj.hit, ...obj.handles]) scene.remove(o);
    state.boxObjs.delete(id);
  }

  // ---- picking and dragging
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundHit = new THREE.Vector3();
  let drag = null;

  function setRayFromEvent(clientX, clientY) {
    camera.updateMatrixWorld();          // the ray uses the camera's matrix, which only a rendered frame refreshes
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);
  }

  // Handles win over box bodies, so a face can be grabbed even when the box is in front of it.
  function pickAt(clientX, clientY) {
    setRayFromEvent(clientX, clientY);
    const handles = [...state.boxObjs.values()].flatMap((o) => o.handles);
    const h = raycaster.intersectObjects(handles, false)[0];
    if (h) return { kind: 'handle', boxId: h.object.userData.boxId, axis: h.object.userData.axis, sign: h.object.userData.sign };
    const bodies = [...state.boxObjs.values()].map((o) => o.hit);
    const b = raycaster.intersectObjects(bodies, false)[0];
    if (b) return { kind: 'move', boxId: b.object.userData.boxId };
    return null;
  }

  // F.1: the splat under the pointer (Spark's SplatMesh gives the hit point; it skips nearly clear splats).
  function pickSplat(clientX, clientY) {
    setRayFromEvent(clientX, clientY);
    const meshes = [state.splat, state.large, state.small].filter((m) => m && m.visible);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return hit ? hit.point.clone() : null;
  }

  function cancelFly() { state.fly = null; }

  // End CLOSE_M short of the point along the view (or half way, if it is nearer than that).
  // Orbit mode makes the point the orbit centre. Walk mode keeps the eye height and looks at the point.
  function startFly(hit) {
    const from = camera.position.clone();
    const dir = hit.clone().sub(from);
    const dist = dir.length();
    if (dist < 0.05) return;
    dir.divideScalar(dist);
    const stop = Math.min(CLOSE_M, dist * 0.5);
    const to = hit.clone().addScaledVector(dir, -stop);
    if (state.mode === 'walk') to.y = (state.floorY ?? 0) + eyeM();
    const q0 = camera.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(to, hit, camera.up));
    state.fly = { t0: performance.now(), from, to, fromT: orbit.target.clone(), toT: hit.clone(), q0, q1 };
    state.lastFly = { hit: [hit.x, hit.y, hit.z], stop };
    state.flights++;
  }

  // Smoothstep over FLY_S seconds, timed by the clock (not frames), so a slow renderer still arrives.
  function stepFly(now) {
    const f = state.fly;
    const k = Math.min(1, (now - f.t0) / (FLY_S * 1000));
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(f.from, f.to, e);
    if (state.mode === 'orbit') {
      orbit.target.lerpVectors(f.fromT, f.toT, e);
      orbit.update();
    } else {
      camera.quaternion.slerpQuaternions(f.q0, f.q1, e);
    }
    if (k >= 1) state.fly = null;
  }

  // Move the face on one side of the box to where the pointer is. The opposite face stays fixed.
  function resizeBox(d, p) {
    const s0 = d.start;
    const a = (s0.yaw * Math.PI) / 180;
    const c = Math.cos(a), sn = Math.sin(a);
    const dx = p.x - s0.center[0], dz = p.z - s0.center[2];
    const lx = c * dx - sn * dz;          // pointer in the box's own frame
    const lz = sn * dx + c * dz;
    const idx = d.axis === 'x' ? 0 : 2;
    const u = d.axis === 'x' ? lx : lz;
    const half = s0.size[idx] / 2;
    const newSize = Math.max(0.05, d.sign * u + half);
    const shift = -d.sign * (half - newSize / 2);   // centre moves by half the change, along the axis
    const sx = d.axis === 'x' ? shift : 0, sz = d.axis === 'z' ? shift : 0;
    d.box.center[0] = s0.center[0] + c * sx + sn * sz;
    d.box.center[2] = s0.center[2] - sn * sx + c * sz;
    d.box.size[idx] = newSize;
  }

  stage.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'orbit' || e.button !== 0) return;
    const target = pickAt(e.clientX, e.clientY);
    if (!target) return;
    const box = state.boxes.find((b) => b.id === target.boxId);
    if (!box) return;
    e.stopPropagation();                  // keep the orbit controls from starting a rotation
    e.preventDefault();
    groundPlane.constant = -box.center[1];
    if (!raycaster.ray.intersectPlane(groundPlane, groundHit)) return;
    orbit.enabled = false;
    drag = {
      kind: target.kind, box, axis: target.axis, sign: target.sign,
      start: { center: [...box.center], size: [...box.size], yaw: box.yaw_deg || 0 },
      grab: [groundHit.x - box.center[0], groundHit.z - box.center[2]],
    };
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    setRayFromEvent(e.clientX, e.clientY);
    if (!raycaster.ray.intersectPlane(groundPlane, groundHit)) return;
    if (drag.kind === 'move') {
      drag.box.center[0] = groundHit.x - drag.grab[0];
      drag.box.center[2] = groundHit.z - drag.grab[1];
    } else {
      resizeBox(drag, groundHit);
    }
    boxMesh(drag.box);
  });

  window.addEventListener('pointerup', () => {
    if (!drag) return;
    drag = null;
    orbit.enabled = state.mode === 'orbit';
    renderBoxes();
    scheduleLayers(200);
  });

  function addBox() {
    const t = orbit.target;
    const box = {
      id: state.nextBox++,
      name: `box ${state.nextBox - 1}`,
      center: [t.x, state.floorY + 0.5, t.z],
      size: [1, 1, 1],
      yaw_deg: 0,
    };
    state.boxes.push(box);
    boxMesh(box);
    renderBoxes();
    scheduleLayers(300);
  }

  function removeBox(id) {
    removeBoxObjects(id);
    state.boxes = state.boxes.filter((b) => b.id !== id);
    renderBoxes();
    scheduleLayers(300);
  }

  // Redraw the list and every box, and schedule the layer split.
  function renderBoxes() {
    const list = $('boxes');
    list.textContent = '';
    const update = () => {
      for (const b of state.boxes) boxMesh(b);
      scheduleLayers(300);
      renderBoxes();
    };
    for (const box of state.boxes) {
      const row = document.createElement('div');
      row.className = 'box-row';
      row.appendChild(field('Name', 'text', box.name, (v) => { box.name = v; update(); }));
      row.appendChild(field('Centre x (m)', 'number', box.center[0], (v) => { box.center[0] = v; update(); }, 0.05));
      row.appendChild(field('Centre z (m)', 'number', box.center[2], (v) => { box.center[2] = v; update(); }, 0.05));
      row.appendChild(field('Width x (m)', 'number', box.size[0], (v) => { box.size[0] = Math.max(0.05, v); update(); }, 0.05));
      row.appendChild(field('Height y (m)', 'number', box.size[1], (v) => { box.size[1] = Math.max(0.05, v); update(); }, 0.05));
      row.appendChild(field('Depth z (m)', 'number', box.size[2], (v) => { box.size[2] = Math.max(0.05, v); update(); }, 0.05));
      row.appendChild(field('Turn (°)', 'number', box.yaw_deg, (v) => { box.yaw_deg = v; update(); }, 1));

      const rot = document.createElement('div');
      rot.className = 'row';
      rot.appendChild(button('Turn −15°', () => { box.yaw_deg -= 15; update(); }));
      rot.appendChild(button('Turn +15°', () => { box.yaw_deg += 15; update(); }));
      rot.appendChild(button('Delete', () => removeBox(box.id)));
      row.appendChild(rot);

      const info = document.createElement('p');
      info.className = 'how';
      info.textContent = `${box.name}: ${feet(box.size[0])} wide × ${feet(box.size[2])} deep, ${feet(box.size[1])} tall.`;
      row.appendChild(info);
      const note = layers.boxSizeNote(box);
      if (note) {
        const w = document.createElement('p');
        w.className = 'warn';
        w.textContent = note;
        row.appendChild(w);
      }
      list.appendChild(row);
    }
    for (const box of state.boxes) boxMesh(box);
  }

  function field(label, type, value, onChange, step) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    wrap.textContent = label;
    const input = document.createElement('input');
    input.type = type;
    input.value = typeof value === 'number' ? String(Number(value.toFixed(3))) : value;
    if (step) input.step = String(step);
    input.addEventListener('change', () => {
      const v = type === 'number' ? Number(input.value) : input.value;
      if (type === 'number' && !Number.isFinite(v)) return;
      onChange(v);
    });
    wrap.appendChild(input);
    return wrap;
  }

  function button(text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  $('add-box').addEventListener('click', addBox);

  $('save-layers').addEventListener('click', () => {
    const blob = new Blob([layers.layersJson(state.boxes)], { type: 'application/json' });
    download(blob, 'layers.json');
  });

  $('load-layers').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    clearErrors();
    try {
      const doc = JSON.parse(await file.text());
      if (doc.format !== 'makescan-layers-v1') throw new Error('This is not a layers.json file (format makescan-layers-v1).');
      for (const id of [...state.boxObjs.keys()]) removeBoxObjects(id);
      state.boxes = doc.boxes.map((b) => ({
        id: state.nextBox++, name: b.name, center: b.center, size: b.size, yaw_deg: b.yaw_deg || 0,
      }));
      for (const b of state.boxes) boxMesh(b);
      renderBoxes();
      scheduleLayers(0);
    } catch (err) {
      showError('Could not load layers.json: ' + err.message);
    }
  });

  // ---------- layers (split and show) ----------
  function scheduleLayers(delay) {
    clearTimeout(state.layerTimer);
    state.layerTimer = setTimeout(() => { buildLayers().catch((e) => showError('Layers failed: ' + e.message)); }, delay);
  }

  async function buildLayers() {
    if (!state.bytes) return;
    const run = ++state.layerRun;
    const flags = layers.classify(state.centres, state.boxes, state.planes);
    const counts = layers.countFlags(flags);
    if (run !== state.layerRun) return;
    const largeKeep = flags.map((f) => (f ? 1 : 0));
    const smallKeep = flags.map((f) => (f ? 0 : 1));
    const largeBlob = ply.subsetPly(state.bytes.buffer, state.info, largeKeep);
    const smallBlob = ply.subsetPly(state.bytes.buffer, state.info, smallKeep);
    const largeBytes = new Uint8Array(await largeBlob.arrayBuffer());
    const smallBytes = new Uint8Array(await smallBlob.arrayBuffer());
    if (run !== state.layerRun) return;

    disposeMesh(state.large);
    disposeMesh(state.small);
    state.large = counts.large ? new SplatMesh({ fileBytes: largeBytes, fileType: 'ply', fileName: 'large.ply' }) : null;
    state.small = counts.small ? new SplatMesh({ fileBytes: smallBytes, fileType: 'ply', fileName: 'small.ply' }) : null;
    if (state.large) scene.add(state.large);
    if (state.small) scene.add(state.small);
    if (state.large) await state.large.initialized;
    if (state.small) await state.small.initialized;
    if (run !== state.layerRun) return;

    state.counts = counts;
    state.splat.visible = false;
    $('layer-large').disabled = false;
    $('layer-small').disabled = false;
    $('export-layers').disabled = false;
    applyLayerVisibility();
    $('layer-count').textContent =
      `Large: ${counts.large.toLocaleString()} splats · Small: ${counts.small.toLocaleString()} splats. ` +
      (state.planes.length ? '' : 'No session loaded, so only the boxes make large splats.');
  }

  function applyLayerVisibility() {
    if (state.large) state.large.visible = $('layer-large').checked;
    if (state.small) state.small.visible = $('layer-small').checked;
  }
  $('layer-large').checked = true;
  $('layer-small').checked = true;
  $('layer-large').addEventListener('change', applyLayerVisibility);
  $('layer-small').addEventListener('change', applyLayerVisibility);

  // ---------- export and save ----------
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

  $('export-layers').addEventListener('click', async () => {
    if (!state.bytes) return;
    clearErrors();
    $('export-layers').disabled = true;
    try {
      progress('Building the layer files…');
      await tick();
      const { entries, counts } = layers.buildExportEntries({
        buffer: state.bytes.buffer, info: state.info, planes: state.planes, boxes: state.boxes,
      });
      const zipBlob = await dataset.makeZip(entries.map((e) => ({ name: 'layers/' + e.name, blob: e.blob })));
      download(zipBlob, 'make-scan-layers.zip');
      progress(`Exported ${counts.large} large and ${counts.small} small splats.`);
    } catch (err) {
      showError('Export failed: ' + err.message);
    } finally {
      $('export-layers').disabled = false;
    }
  });

  $('reset').addEventListener('click', () => { if (state.centres) frameView(); });

  // ---------- file inputs ----------
  $('splat-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try { await loadSplatFile(file); }
    catch (err) { showError('Could not load the splat: ' + err.message); setStatus(''); }
  });

  $('session-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try { await loadSessionFile(file); }
    catch (err) { showError('Could not load the session: ' + err.message); }
  });

  // Hooks for the browser test only.
  window.__viewer = {
    get splatCount() { return state.info ? state.info.count : 0; },
    get layerCounts() { return state.counts; },
    get mode() { return state.mode; },
    get floorY() { return state.floorY; },
    get boxCount() { return state.boxes.length; },
    get planeCount() { return state.planes.length; },
    get scaleWarning() { return $('scale-warn').textContent; },
    setMode,
    boxState(i) {
      const b = state.boxes[i];
      return b ? { center: [...b.center], size: [...b.size], yaw_deg: b.yaw_deg } : null;
    },
    // Screen pixels of a box's centre and its four face handles (for the browser test).
    boxScreen(i) {
      const b = state.boxes[i];
      if (!b) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      const toPx = (p) => {
        const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
      };
      const handles = HANDLES.map(([axis, sign]) => {
        const hx = axis === 'x' ? (sign * b.size[0]) / 2 : 0;
        const hz = axis === 'z' ? (sign * b.size[2]) / 2 : 0;
        return { axis, sign, ...toPx(boxWorldPoint(b, hx, 0, hz)) };
      });
      return { centre: toPx(b.center), handles };
    },
    // True when the drawn canvas has pixels that are not the paper background.
    canvasNonBlank() {
      const src = renderer.domElement;
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const pr = (PAPER >> 16) & 255, pg = (PAPER >> 8) & 255, pb = PAPER & 255;
      let differ = 0;
      for (let i = 0; i < d.length; i += 4 * 97) {
        if (Math.abs(d[i] - pr) + Math.abs(d[i + 1] - pg) + Math.abs(d[i + 2] - pb) > 24) differ++;
      }
      return differ;
    },
    camera: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
    lastFly: () => state.lastFly,
    flights: () => state.flights,
    flying: () => !!state.fly,
    setCameraPose(x, y, z, lookX, lookY, lookZ) {
      camera.position.set(x, y, z);
      camera.lookAt(lookX, lookY, lookZ);
      if (state.mode === 'orbit') { orbit.target.set(lookX, lookY, lookZ); orbit.update(); }
    },
  };

  MS.settings.onChange(() => { if (state.bounds) updateInfo(); renderBoxes(); renderViews(); });

  enableControls(false);
})();
