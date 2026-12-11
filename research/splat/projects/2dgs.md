# 2D Gaussian Splatting (hbb1)

Source: https://github.com/hbb1/2d-gaussian-splatting. Full README and LICENSE.md read [read].

## Training

`python train.py -s <path to COLMAP or NeRF Synthetic dataset>`. Custom data follows the 3DGS COLMAP layout. "only supports the ideal pinhole camera format"; an off-centre principal point may stop training converging.

Regularisation flags: `--lambda_normal`, `--lambda_distortion`, `--depth_ratio` (0 = mean depth, 1 = median; "0 works for most cases").

## Mesh extraction [read]

- **Bounded** scenes: `python render.py -m <model> -s <COLMAP dataset>`. TSDF options `--depth_ratio`, `--voxel_size`, `--depth_trunc`. If omitted, they are estimated from camera info. "it is necessary to adjust the `depth_trunc` parameter" when the mesh is broken.
- **Unbounded** scenes: add `--mesh_res 1024`. "an unbounded TSDF fusion with space contraction and adaptive truncation". No tuning, but slower. The README suggests mean depth (`depth_ratio 0`) for large scenes.
- Caveat: the README's unbounded command and its quick examples disagree on flags (`--unbounded`, `--skip_test`, `--skip_train`). Check the script's `--help` before running.

## Evaluation [read]

DTU Chamfer distance (lower is better), Tanks and Temples F1 (higher is better), and Mip-NeRF 360 novel views. Reproduction numbers in the README: DTU mean 0.74 (paper 0.80), TNT mean F1 0.32.

## Licence [read]

Gaussian-Splatting License (research and evaluation only, no commercial use without consent).

## What we can learn

- Mesh from splats is a depth-fusion step: render depth from training views, fuse to a TSDF, run marching cubes. We can do the same with our own depth if we ever render depth.
- A bounded room is the easy case. The TSDF truncation needs tuning, so the mesh needs a check against known geometry (the ARKit walls are one reference).
