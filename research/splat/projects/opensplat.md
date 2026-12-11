# OpenSplat (pierotofy, now part of WebODM)

Source: https://github.com/pierotofy/OpenSplat. Read in part [partial]; the page now shows the WebODM home.

## Inputs and outputs [partial]

- Reads camera poses and sparse points in "ODX, OpenSfM, COLMAP, OpenMVG or nerfstudio project format". (The page says ODX; check whether ODM was meant.)
- "The project must have sparse points included"; random initialisation is not supported.
- Writes `.ply` (default), `.splat`, `.spz` or `.rad`. `--output-cameras cameras.json` exports the cameras.

## Hardware [partial]

"Graphics card recommended, but not required!" CPU-only is "~100x slower". Roughly **2 GB GPU memory per million Gaussians**.

## Licence [partial]

**AGPLv3**. Code derived from splatfacto is Apache-2.0. AGPL matters if the code is run as a network service. We should not copy its code into our repo.

## What we can learn

- It reads nerfstudio `transforms.json`, the same layout our dataset writes. That makes it a candidate trainer for our exact output (see `comparison-and-checks.md`).
- The memory figure (2 GB per million) is a useful planning number for a laptop GPU.
