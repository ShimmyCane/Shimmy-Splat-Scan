# GaussianSplats3D (mkkellogg)

Source: https://github.com/mkkellogg/GaussianSplats3D. Read in part [partial].

## What it is

Three.js viewer for splats. **MIT** (repo sidebar; LICENSE text not opened).

## Status [partial]

"this repo is no longer in active development". The author recommends **Spark** (github.com/sparkjsdev/spark). That is the renderer we vendored, so the choice is supported.

## Formats and limits [partial]

- Imports `.ply`, `.splat` and its own `.ksplat` (a trimmed, compressed `.ply`). Level 1 compression goes from 32-bit to 16-bit values; level 2 compresses the spherical-harmonic coefficients to 8-bit.
- Sorting runs on the **CPU**: "Artifacts are visible when you move or rotate too fast".
- "Sub-optimal performance on mobile devices". Very large scenes "will probably crash". Limits: about 16M splats at SH degree 0, 11M at degree 1, 8M at degree 2.

## What we can learn

- Sorting on the CPU causes visible popping on fast camera moves. Check our viewer (Spark) for the same at walking speed.
- Count limits matter: a room scan could approach them, so we should record splat counts per layer.
