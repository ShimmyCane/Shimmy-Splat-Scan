#!/usr/bin/env python3
"""Cull obviously bad splats from a 3D Gaussian Splatting .ply, and report what each rule removed.

Usage: python3 tools/splat_cull.py <in.ply> <out.ply> [--planes planes.json] [--report report.json]
         [--min-opacity 0.05] [--max-scale 0.5] [--room-margin 0.2] [--radius 0.1] [--min-neighbours 3]

Rules, applied in this order. Each removed splat is counted under the first rule that catches it:
  1. broken    any x, y, z, opacity, scale, rotation or colour value is NaN or infinite.
  2. transparent   opacity (after the sigmoid) is below --min-opacity.
  3. too big   the largest axis (exp of scale, in metres) is above --max-scale.
  4. outside   the splat centre is outside the room: beyond the floor outline, below the floor or
               above the ceiling, each plus --room-margin. Needs planes.json (session zip). Skipped
               without it, and the report says so.
  5. isolated  fewer than --min-neighbours other splats in the 27 cells around it (cell size = --radius,
               so about 0.1 to 0.3 m). Floaters sit alone; surfaces are dense.

The original file is never changed. The output keeps the same layout (binary little-endian,
one vertex element), with only the kept splats. Thresholds are judgement calls: check the result
on a real scan before using it.
"""
import argparse
import json
import sys

import numpy as np

NUMPY_TYPES = {
    'float': 'f4', 'float32': 'f4', 'double': 'f8', 'float64': 'f8',
    'uchar': 'u1', 'uint8': 'u1', 'char': 'i1', 'int8': 'i1',
    'ushort': 'u2', 'uint16': 'u2', 'short': 'i2', 'int16': 'i2',
    'uint': 'u4', 'uint32': 'u4', 'int': 'i4', 'int32': 'i4',
}
ATTRS = ['opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3',
         'f_dc_0', 'f_dc_1', 'f_dc_2']


def read_ply(data):
    """(header bytes, structured array of vertices). Only the vertex element is supported."""
    marker = b'end_header'
    end = data.find(marker)
    if end < 0:
        raise ValueError('not a PLY file (no end_header)')
    nl = data.find(b'\n', end)
    header_end = nl + 1
    header = data[:header_end]
    lines = header.decode('latin1').splitlines()
    if not lines or lines[0] != 'ply':
        raise ValueError('not a PLY file')
    if 'format binary_little_endian 1.0' not in lines:
        raise ValueError('only binary little-endian PLY is supported')
    count, fields, in_vertex = None, [], False
    for line in lines:
        parts = line.split()
        if not parts:
            continue
        if parts[0] == 'element':
            in_vertex = parts[1] == 'vertex'
            if in_vertex:
                count = int(parts[2])
            elif count is not None:
                raise ValueError('only one vertex element is supported')
        elif parts[0] == 'property' and in_vertex:
            if parts[1] == 'list':
                raise ValueError('list properties are not supported')
            if parts[1] not in NUMPY_TYPES:
                raise ValueError(f'unknown PLY property type {parts[1]}')
            fields.append((parts[2], '<' + NUMPY_TYPES[parts[1]]))
    if count is None or not fields:
        raise ValueError('no vertex element')
    dtype = np.dtype(fields)
    body = data[header_end:header_end + count * dtype.itemsize]
    if len(body) != count * dtype.itemsize:
        raise ValueError('the file is shorter than its header says')
    return header, np.frombuffer(body, dtype=dtype, count=count)


def write_ply(path, header, rows):
    """Write rows with the input header, its vertex count replaced."""
    lines = header.decode('latin1').splitlines(keepends=True)
    out = []
    for line in lines:
        if line.startswith('element vertex '):
            out.append(f'element vertex {len(rows)}\n')
        else:
            out.append(line)
    with open(path, 'wb') as fh:
        fh.write(''.join(out).encode('latin1'))
        fh.write(rows.tobytes())


def inside_polygon(x, z, poly):
    """Even-odd ray test, vectorised over points (same rule as web/layers.js inPolygon)."""
    inside = np.zeros(len(x), bool)
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        cross = (zi > z) != (zj > z)
        with np.errstate(divide='ignore', invalid='ignore'):
            xint = (xj - xi) * (z - zi) / (zj - zi) + xi
        inside ^= cross & (x < xint)
        j = i
    return inside


def dist_to_boundary(x, z, poly):
    """Distance from each point to the nearest edge of the outline (vectorised over points)."""
    best = np.full(len(x), np.inf)
    j = len(poly) - 1
    for i in range(len(poly)):
        ax, az = poly[j]
        bx, bz = poly[i]
        abx, abz = bx - ax, bz - az
        length2 = abx * abx + abz * abz
        if length2 > 0:
            s = np.clip(((x - ax) * abx + (z - az) * abz) / length2, 0.0, 1.0)
        else:
            s = np.zeros(len(x))
        px, pz = ax + s * abx - x, az + s * abz - z
        best = np.minimum(best, np.sqrt(px * px + pz * pz))
        j = i
    return best


def room_from_planes(planes):
    """(floor outline in world x, z, floor height, ceiling height), each None when missing.
    Uses the same transform as web/room.js and the viewer (row-major plane-to-world)."""
    floor = next((p for p in planes if p.get('classification') == 'floor' and len(p.get('boundary', [])) >= 3), None)
    ceiling = next((p for p in planes if p.get('classification') == 'ceiling'), None)
    outline = None
    floor_y = None
    if floor is not None:
        T = floor['T']
        outline = [(T[0] * x + T[2] * z + T[3], T[8] * x + T[10] * z + T[11]) for x, z in floor['boundary']]
        floor_y = T[7]
    ceiling_y = ceiling['T'][7] if ceiling is not None else None
    return outline, floor_y, ceiling_y


def neighbour_counts(xyz, cell):
    """For each splat, how many other splats are in the 27 cells around it (cell size = cell)."""
    idx = np.floor(xyz / cell).astype(np.int64) + 1000
    key = (idx[:, 0] * 4096 + idx[:, 1]) * 4096 + idx[:, 2]
    uniq, counts = np.unique(key, return_counts=True)
    total = np.zeros(len(xyz), np.int64)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                nk = ((idx[:, 0] + dx) * 4096 + (idx[:, 1] + dy)) * 4096 + (idx[:, 2] + dz)
                pos = np.searchsorted(uniq, nk)
                pos = np.clip(pos, 0, len(uniq) - 1)
                found = uniq[pos] == nk
                total += np.where(found, counts[pos], 0)
    return total - 1


def cull(src, dst, planes=None, min_opacity=0.05, max_scale=0.5, room_margin=0.2, radius=0.1, min_neighbours=3):
    with open(src, 'rb') as fh:
        header, rows = read_ply(fh.read())
    n = len(rows)
    names = rows.dtype.names
    for required in ('x', 'y', 'z') + tuple(ATTRS):
        if required not in names:
            raise ValueError(f'the file has no {required} property (not a 3DGS splat file)')
    cols = {k: rows[k].astype(np.float64) for k in ('x', 'y', 'z') + tuple(ATTRS)}
    xyz = np.stack([cols['x'], cols['y'], cols['z']], axis=1)

    removed = {}
    alive = np.ones(n, bool)

    def apply(name, bad):
        bad = bad & alive
        removed[name] = int(bad.sum())
        alive[bad] = False

    finite = np.isfinite(np.stack([cols[k] for k in cols], axis=1)).all(axis=1)
    apply('broken', ~finite)

    opacity = 1.0 / (1.0 + np.exp(-np.clip(cols['opacity'], -60, 60)))
    apply('transparent', opacity < min_opacity)

    biggest = np.exp(np.clip(np.stack([cols['scale_0'], cols['scale_1'], cols['scale_2']], axis=1), -60, 10)).max(axis=1)
    apply('too_big', biggest > max_scale)

    outline, floor_y, ceiling_y = room_from_planes(planes) if planes else (None, None, None)
    report_notes = []
    if outline is None and ceiling_y is None:
        report_notes.append('outside: skipped, no room planes (use --planes with the session planes.json)')
        removed['outside'] = 0
    else:
        outside = np.zeros(n, bool)
        if outline is not None:
            # Past the walls by more than the margin. A splat on a wall is not outside.
            beyond = ~inside_polygon(xyz[:, 0], xyz[:, 2], outline)
            outside |= beyond & (dist_to_boundary(xyz[:, 0], xyz[:, 2], outline) > room_margin)
        if floor_y is not None:
            outside |= xyz[:, 1] < floor_y - room_margin
        if ceiling_y is not None:
            outside |= xyz[:, 1] > ceiling_y + room_margin
        apply('outside', outside)

    neigh = neighbour_counts(xyz[alive], radius)
    isolated = np.zeros(n, bool)
    isolated[np.flatnonzero(alive)] = neigh < min_neighbours
    apply('isolated', isolated)

    keep = alive
    write_ply(dst, header, rows[keep])
    summary = {
        'input': n, 'kept': int(keep.sum()), 'removed': n - int(keep.sum()),
        'removed_by_rule': removed, 'notes': report_notes,
        'settings': {'min_opacity': min_opacity, 'max_scale_m': max_scale, 'room_margin_m': room_margin,
                     'radius_m': radius, 'min_neighbours': min_neighbours,
                     'planes': bool(planes)},
    }
    return summary


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--planes', help='planes.json from the session (room outline and ceiling)')
    ap.add_argument('--report', help='write the summary as JSON here')
    ap.add_argument('--min-opacity', type=float, default=0.05)
    ap.add_argument('--max-scale', type=float, default=0.5, help='largest axis in metres')
    ap.add_argument('--room-margin', type=float, default=0.2, help='metres beyond the room walls, floor and ceiling')
    ap.add_argument('--radius', type=float, default=0.1, help='neighbour cell size in metres')
    ap.add_argument('--min-neighbours', type=int, default=3)
    a = ap.parse_args()
    planes = None
    if a.planes:
        try:
            with open(a.planes) as fh:
                planes = json.load(fh).get('planes', [])
        except (OSError, ValueError) as err:
            print(f'could not read the planes file {a.planes}: {err}', file=sys.stderr)
            return 2
    s = cull(a.src, a.dst, planes, a.min_opacity, a.max_scale, a.room_margin, a.radius, a.min_neighbours)
    if a.report:
        with open(a.report, 'w') as fh:
            json.dump(s, fh, indent=2)
    print(f"input {s['input']} splats; kept {s['kept']} ({100 * s['kept'] / max(1, s['input']):.2f} %)")
    labels = {'broken': 'broken values', 'transparent': f"transparent (opacity < {a.min_opacity})",
              'too_big': f"too big (largest axis > {a.max_scale} m)", 'outside': 'outside the room',
              'isolated': f"isolated (< {a.min_neighbours} neighbours within {a.radius} m)"}
    for k in ('broken', 'transparent', 'too_big', 'outside', 'isolated'):
        print(f"  removed {s['removed_by_rule'].get(k, 0):>7}  {labels[k]}")
    for note in s['notes']:
        print('  note: ' + note)
    print(f"wrote {a.dst}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
