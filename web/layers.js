// Shimmy Splat Scan: large and small layers (todo G1 and G2). Pure functions, no DOM.
// Attaches to window.MakeScan.layers.
//
// A splat is LARGE if its centre is inside any tagged box, or within PLANE_TOL metres of a
// wall, floor or ceiling plane and inside that plane's boundary. Otherwise it is SMALL.
// Boxes: { name, center: [x,y,z], size: [sx,sy,sz], yaw_deg }. Yaw is about +Y.
// Planes: from planes.json: { classification, T (row-major plane-to-world), boundary: [[x,z]...] }.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});

  const PLANE_TOL = 0.05;          // metres (spec 2 and the todo)
  const BOX_TOL = 1e-3;            // metres; float32 centres can sit exactly on a face
  const LARGE_PLANE_CLASSES = new Set(['wall', 'floor', 'ceiling']);
  const FT_PER_M = 3.28084;

  // World point -> box-local point (undo translation, then rotate by -yaw about Y).
  function insideBox(px, py, pz, box, tol = BOX_TOL) {
    const [cx, cy, cz] = box.center;
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const a = -((box.yaw_deg || 0) * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const lx = c * dx + s * dz;
    const lz = -s * dx + c * dz;
    const [sx, sy, sz] = box.size;
    return Math.abs(lx) <= sx / 2 + tol && Math.abs(dy) <= sy / 2 + tol && Math.abs(lz) <= sz / 2 + tol;
  }

  // Ray-casting point-in-polygon in the plane's local x-z.
  function inPolygon(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }

  // Distance test and boundary test in the plane's local frame. T is row-major plane-to-world.
  function nearRoomPlane(px, py, pz, plane, tol = PLANE_TOL) {
    const T = plane.T;
    // Columns of the rotation, and the origin.
    const X = [T[0], T[4], T[8]], Y = [T[1], T[5], T[9]], Z = [T[2], T[6], T[10]];
    const O = [T[3], T[7], T[11]];
    const dx = px - O[0], dy = py - O[1], dz = pz - O[2];
    const ly = dx * Y[0] + dy * Y[1] + dz * Y[2];
    if (Math.abs(ly) > tol) return false;
    const lx = dx * X[0] + dy * X[1] + dz * X[2];
    const lz = dx * Z[0] + dy * Z[1] + dz * Z[2];
    return inPolygon(lx, lz, plane.boundary);
  }

  // Floater check (research/splat/comparison-and-checks.md, check 5). A splat more than `margin` metres
  // behind any room plane (wall, floor or ceiling, normal into the room) is outside the room.
  // This is exact for a convex room such as a box. For an L-shaped room the infinite planes
  // would over-count, so read the number as a sign, not a measure.
  function countOutsideRoom(centres, planes = [], margin = 0.2) {
    const roomPlanes = planes.filter((p) => LARGE_PLANE_CLASSES.has(p.classification));
    const n = centres.length / 3;
    let outside = 0;
    for (let i = 0; i < n; i++) {
      const x = centres[i * 3], y = centres[i * 3 + 1], z = centres[i * 3 + 2];
      for (const p of roomPlanes) {
        const T = p.T;
        const dx = x - T[3], dy = y - T[7], dz = z - T[11];
        const d = dx * T[1] + dy * T[5] + dz * T[9];   // distance along the plane's normal (local +Y)
        if (d < -margin) { outside++; break; }
      }
    }
    return { outside, total: n, share: n ? outside / n : 0 };
  }

  // Flags per splat: 1 = large, 0 = small. centres: Float32Array(3n).
  function classify(centres, boxes = [], planes = []) {
    const n = centres.length / 3;
    const flags = new Uint8Array(n);
    const roomPlanes = planes.filter((p) => LARGE_PLANE_CLASSES.has(p.classification));
    for (let i = 0; i < n; i++) {
      const x = centres[i * 3], y = centres[i * 3 + 1], z = centres[i * 3 + 2];
      let large = false;
      for (const b of boxes) {
        if (insideBox(x, y, z, b)) { large = true; break; }
      }
      if (!large) {
        for (const p of roomPlanes) {
          if (nearRoomPlane(x, y, z, p)) { large = true; break; }
        }
      }
      flags[i] = large ? 1 : 0;
    }
    return flags;
  }

  function countFlags(flags) {
    let large = 0;
    for (let i = 0; i < flags.length; i++) if (flags[i]) large++;
    return { large, small: flags.length - large, total: flags.length };
  }

  function feetInches(metres) {
    const totalIn = Math.round(metres * FT_PER_M * 12);
    return `${Math.floor(totalIn / 12)} ft ${totalIn % 12} in`;
  }

  // A box is large by size if its two largest sides are both at least 3 ft (0.914 m).
  function boxSizeNote(box) {
    const s = [...box.size].sort((a, b) => b - a);
    return s[1] >= 0.914 ? '' : 'Smaller than 3 ft × 3 ft; it will still count as large because you tagged it.';
  }

  // Boxes as 8 corners in world space (for OBJ and for drawing).
  function boxCorners(box) {
    const [cx, cy, cz] = box.center;
    const [hx, hy, hz] = box.size.map((v) => v / 2);
    const a = ((box.yaw_deg || 0) * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const local = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz],
      [-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz],
    ];
    return local.map(([x, y, z]) => [cx + c * x + s * z, cy + y, cz - s * x + c * z]);
  }

  // Plane boundary corners in world space.
  function planeWorldPolygon(plane) {
    const T = plane.T;
    return plane.boundary.map(([x, z]) => [
      T[0] * x + T[2] * z + T[3],
      T[4] * x + T[6] * z + T[7],
      T[8] * x + T[10] * z + T[11],
    ]);
  }

  const BOX_FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

  // layers.obj: group "large" with planes as polygons and boxes as six quads. Metres, Y up.
  function buildObj(planes, boxes) {
    const lines = [
      '# Shimmy Splat Scan layers. Units: metres. Y is up.',
      '# Group "large": room planes (wall, floor, ceiling) and tagged boxes.',
      'o large',
    ];
    let base = 1;
    for (const p of planes) {
      if (!LARGE_PLANE_CLASSES.has(p.classification)) continue;
      const poly = planeWorldPolygon(p);
      for (const v of poly) lines.push(`v ${v[0].toFixed(6)} ${v[1].toFixed(6)} ${v[2].toFixed(6)}`);
      lines.push('f ' + poly.map((_, k) => base + k).join(' '));
      base += poly.length;
    }
    for (const b of boxes) {
      const corners = boxCorners(b);
      for (const v of corners) lines.push(`v ${v[0].toFixed(6)} ${v[1].toFixed(6)} ${v[2].toFixed(6)}`);
      for (const f of BOX_FACES) lines.push('f ' + f.map((k) => base + k).join(' '));
      base += 8;
    }
    return lines.join('\n') + '\n';
  }

  function layersJson(boxes) {
    return JSON.stringify({
      format: 'makescan-layers-v1',
      units: 'metres',
      boxes: boxes.map((b) => ({ name: b.name, center: b.center, size: b.size, yaw_deg: b.yaw_deg || 0 })),
    }, null, 2);
  }

  function readmeText(counts) {
    return [
      'Shimmy Splat Scan layer export',
      '',
      'Units are metres. Y is up (ARKit world frame).',
      '',
      'scan_full.ply     every splat, 3DGS layout. Opens in splat viewers.',
      'scan_large.ply    splats in the large layer (walls, floor, ceiling, tagged boxes).',
      'scan_small.ply    everything else (small layer).',
      'points_large.ply  coloured points from large-layer splat centres (Rhino, CloudCompare, Blender).',
      'points_small.ply  coloured points from small-layer splat centres.',
      'layers.obj        room planes and tagged boxes, group "large".',
      'layers.json       the boxes you tagged.',
      '',
      `Splats: ${counts.total} total, ${counts.large} large, ${counts.small} small.`,
      '',
      'Accuracy: these files are not checked against a tape measure yet. Do not quote sizes from them.',
      '',
    ].join('\n');
  }

  // Build the export entries (name, Blob). Uses dataset.js's makeZip in the page.
  function buildExportEntries({ buffer, info, planes, boxes }) {
    const centres = M.ply.readCentres(buffer, info);
    const flags = classify(centres, boxes, planes);
    const counts = countFlags(flags);
    const large = flags.map((f) => (f ? 1 : 0));
    const small = flags.map((f) => (f ? 0 : 1));
    const all = new Uint8Array(flags.length).fill(1);
    const entries = [
      { name: 'scan_full.ply', blob: M.ply.subsetPly(buffer, info, all, 'all splats') },
      { name: 'scan_large.ply', blob: M.ply.subsetPly(buffer, info, large, 'large layer') },
      { name: 'scan_small.ply', blob: M.ply.subsetPly(buffer, info, small, 'small layer') },
      { name: 'points_large.ply', blob: M.ply.pointCloudPly(buffer, info, large) },
      { name: 'points_small.ply', blob: M.ply.pointCloudPly(buffer, info, small) },
      { name: 'layers.obj', blob: new Blob([buildObj(planes, boxes)], { type: 'text/plain' }) },
      { name: 'layers.json', blob: new Blob([layersJson(boxes)], { type: 'application/json' }) },
      { name: 'README.txt', blob: new Blob([readmeText(counts)], { type: 'text/plain' }) },
    ];
    return { entries, flags, counts };
  }

  M.layers = {
    PLANE_TOL, BOX_TOL,
    insideBox, nearRoomPlane, inPolygon, classify, countFlags, countOutsideRoom,
    boxSizeNote, boxCorners, buildObj, layersJson, feetInches, buildExportEntries,
  };
})();
