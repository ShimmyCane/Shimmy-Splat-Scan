# Gaussian Opacity Fields (autonomousvision)

Source: https://github.com/autonomousvision/gaussian-opacity-fields. README, `extract_mesh.py` and LICENSE.md read [read].

## Pipeline

- Setup needs Python 3.8, torch 1.12.1 with CUDA 11.3, the `diff-gaussian-rasterization` and `simple-knn` submodules, and a CMake/CGAL build of `tetra-triangulation`.
- Train: `python train.py -s <dataset> -m <out> -r 2 --use_decoupled_appearance` (`-r 2` halves the images; the appearance flag handles lighting changes).
- Extract: `python extract_mesh.py -m <out> --iteration 30000`. Flags: `--filter_mesh`, `--texture_mesh` (per-vertex colour), `--near` (0.02), `--far` (1e6).
- Viewer: `mesh_viewer.py <mesh>.ply` (Open3D).

## How the mesh is made [read]

`extract_mesh.py` always runs **marching tetrahedra** with a binary search (8 steps, exports step 7). It builds the mesh from the **training cameras**. Output: a PLY under `test/ours_<iter>/fusion/`. There is no flag to choose TSDF instead.

## Input [partial]

Says it uses the 3DGS data format. Example datasets: Mip-NeRF 360, NeRF-Synthetic, DTU, Tanks and Temples.

## Evaluation [partial]

Geometry evaluation on DTU and Tanks and Temples. The README names no held-out view protocol.

## Licence [read]

Gaussian-Splatting License: "non-commercially, i.e., for research and/or evaluation purposes only".

## What we can learn

- Marching tetrahedra on the Gaussians gives a closed mesh without a depth-fusion step, but needs the same training cameras.
- Follow-up work (Sorted Opacity Fields, from search) reports faster extraction. Not read.
