#!/usr/bin/env python3
"""Check tools/splat_cull.py: each rule removes exactly the bad splats planted for it, and the real
splats all survive. Run: python3 tests/splat-cull-check.py

Plants known bad splats into the synthetic room (tools/make_test_splat.py): 20 with NaN values, 30 with
almost no opacity, 25 far too big, 40 outside the room, and 140 floaters alone in the air. Every
planted splat has f_dc_0 = 99, so it can be told apart from the real ones. Then it runs the cull and
checks the counts and that no real splat was removed.
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, '..', 'tools')
sys.path.insert(0, TOOLS)
import splat_cull  # noqa: E402

FAILS = 0


def check(name, ok, detail=''):
    global FAILS
    if not ok:
        FAILS += 1
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))


def main():
    tmp = tempfile.mkdtemp(prefix='splat-cull-')
    try:
        base_path = os.path.join(tmp, 'room.ply')
        subprocess.run([sys.executable, os.path.join(TOOLS, 'make_test_splat.py'), base_path],
                       check=True, capture_output=True)
        with open(base_path, 'rb') as fh:
            header, base = splat_cull.read_ply(fh.read())
        n_base = len(base)
        rng = np.random.default_rng(9)
        template = base[:1].copy()

        def make(count):
            rows = np.repeat(template, count)
            for name in rows.dtype.names:
                if name not in ('x', 'y', 'z'):
                    rows[name] = template[name][0]
            rows['opacity'] = 3.0
            rows['scale_0'] = rows['scale_1'] = rows['scale_2'] = math.log(0.02)
            rows['f_dc_0'] = 99.0
            return rows

        # 1. broken values
        broken = make(20)
        broken['x'] = np.nan
        # 2. almost invisible
        transparent = make(30)
        transparent['opacity'] = math.log(0.01 / 0.99)
        transparent['x'] = rng.uniform(-1.5, 1.5, 30)
        transparent['y'] = rng.uniform(0.5, 2.0, 30)
        transparent['z'] = rng.uniform(-1.5, 1.5, 30)
        # 3. far too big
        big = make(25)
        big['scale_0'] = big['scale_1'] = big['scale_2'] = math.log(2.0)
        big['x'] = rng.uniform(-1.5, 1.5, 25)
        big['y'] = rng.uniform(0.5, 2.0, 25)
        big['z'] = rng.uniform(-1.5, 1.5, 25)
        # 4. outside the room
        outside = make(40)
        outside['x'] = rng.uniform(2.6, 3.4, 40)
        outside['y'] = rng.uniform(0.5, 1.5, 40)
        outside['z'] = rng.uniform(-1.0, 1.0, 40)
        # 5. floaters in the air, well clear of the desk and the walls
        floaters = make(140)
        pts = []
        while len(pts) < 140:
            p = rng.uniform([-1.6, 0.5, -1.6], [1.6, 2.0, 1.6])
            in_desk = (-0.4 < p[0] < 1.7) and (-0.4 < p[1] < 1.15) and (-1.9 < p[2] < -0.5)
            if not in_desk:
                pts.append(p)
        pts = np.array(pts)
        floaters['x'], floaters['y'], floaters['z'] = pts[:, 0], pts[:, 1], pts[:, 2]

        combined = np.concatenate([base, broken, transparent, big, outside, floaters])
        src = os.path.join(tmp, 'planted.ply')
        splat_cull.write_ply(src, header, combined)

        planes = [
            {'classification': 'floor', 'T': [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
             'boundary': [[-2, -2], [2, -2], [2, 2], [-2, 2]]},
            {'classification': 'ceiling', 'T': [1, 0, 0, 0, 0, 1, 0, 2.5, 0, 0, 1, 0, 0, 0, 0, 1],
             'boundary': [[-2, -2], [2, -2], [2, 2], [-2, 2]]},
        ]
        dst = os.path.join(tmp, 'clean.ply')
        s = splat_cull.cull(src, dst, planes=planes)
        r = s['removed_by_rule']
        check(f'broken values: {r["broken"]} removed (planted 20)', r['broken'] == 20)
        check(f'transparent: {r["transparent"]} removed (planted 30)', r['transparent'] == 30)
        check(f'too big: {r["too_big"]} removed (planted 25)', r['too_big'] == 25)
        check(f'outside the room: {r["outside"]} removed (planted 40)', r['outside'] == 40)
        check(f'isolated floaters: {r["isolated"]} removed (planted 140)', r['isolated'] == 140,
              f'{r["isolated"]} removed')

        with open(dst, 'rb') as fh:
            _, kept = splat_cull.read_ply(fh.read())
        real_kept = int(np.sum(kept['f_dc_0'] != 99.0))
        check(f'all {n_base} real splats are kept ({real_kept} found)', real_kept == n_base,
              f'{n_base - real_kept} real splats removed')
        check(f'the output holds only the kept splats ({len(kept)})', len(kept) == s['kept'] == real_kept)
        check('the output still reads back as a valid splat file', np.isfinite(kept['x']).all())

        # Without planes the outside rule is skipped, and the report says so.
        s2 = splat_cull.cull(src, os.path.join(tmp, 'noplanes.ply'), planes=None)
        check('without planes the outside rule is skipped and reported',
              s2['removed_by_rule']['outside'] == 0 and any('skipped' in n for n in s2['notes']),
              str(s2['notes']))

        # Real splats survive a stricter setting only if it does not touch surfaces (the default is the reference).
        check('the default settings remove nothing from the clean room',
              splat_cull.cull(base_path, os.path.join(tmp, 'clean_room.ply'), planes=planes)['removed'] == 0)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print('RESULT: all splat cull checks passed' if FAILS == 0 else f'RESULT: {FAILS} splat cull check(s) FAILED')
    return 0 if FAILS == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
