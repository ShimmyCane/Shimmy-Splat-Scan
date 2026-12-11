# Public splat projects at a glance

Status is as read on 2026-12-11. "Read" is how far we read the source (see README for tags).

| Project | What it does | Licence (as stated) | Input | Output | Mesh | Read |
|---|---|---|---|---|---|---|
| [3DGS official](https://github.com/graphdeco-inria/gaussian-splatting) (graphdeco-inria) | Reference training of 3D Gaussian splats, plus a viewer | Gaussian-Splatting License: research and evaluation only, no commercial use without consent | COLMAP folder (`images/`, `sparse/0/` as .bin) or NeRF Synthetic | Model folder, checkpoints at saved iterations | No | [read] |
| [gsplat](https://github.com/nerfstudio-project/gsplat) (nerfstudio) | CUDA rasteriser library and example trainers (3DGS, 2DGS, MCMC) | Apache-2.0 | COLMAP (default) or NCore | Checkpoints; PLY optional (`save_ply`) | No | [partial] |
| [2D Gaussian Splatting](https://github.com/hbb1/2d-gaussian-splatting) (hbb1) | Flat 2D surfels with depth and normal terms; mesh by TSDF | Gaussian-Splatting License (research only) | COLMAP or NeRF Synthetic | Model folder; mesh from `render.py` | Yes (TSDF + marching cubes) | [read] |
| [Gaussian Opacity Fields](https://github.com/autonomousvision/gaussian-opacity-fields) (autonomousvision) | Geometry from 3DGS-style splats; mesh by marching tetrahedra | Gaussian-Splatting License (non-commercial) | 3DGS-style folder (example: Tanks and Temples) | Model folder; PLY mesh | Yes (`extract_mesh.py`) | [read] |
| [OpenSplat](https://github.com/pierotofy/OpenSplat) (pierotofy, now WebODM) | C++ trainer; works on CPU (very slow) or GPU | AGPLv3 (its splatfacto-derived code is Apache-2.0) | COLMAP, nerfstudio, OpenSfM, OpenMVG, ODX. Needs sparse points | .ply (default), .splat, .spz, .rad | No | [partial] |
| [Brush](https://github.com/ArthurBrussee/brush) (ArthurBrussee) | Training in Rust/WebGPU: desktop, mobile, browser | Apache-2.0 | COLMAP or nerfstudio `transforms.json` | .ply | No | [read] |
| [GaussianSplats3D](https://github.com/mkkellogg/GaussianSplats3D) (mkkellogg) | Three.js viewer for splats | MIT | .ply, .splat, .ksplat | Viewer only | No | [partial] |
| [Spark](https://github.com/sparkjsdev/spark) | Three.js splat renderer (we vendor it) | MIT | .ply, .spz, .splat and others | Viewer only | No | [search] |

## Notes that matter for us

- **Our input is ARKit poses, not COLMAP.** The official 3DGS and gsplat readers expect COLMAP folders. Brush and OpenSplat read nerfstudio `transforms.json`, which is what our dataset writes. The COLMAP writer is in the todo (E1 step 3) and is still needed for the official trainers.
- **The licences split the field.** Official 3DGS, 2DGS and GOF are research-only. gsplat and Brush are Apache-2.0. Any commercial use rules out the Inria-licensed code.
- **Mesh support is only in the research trainers.** The mesh methods (2DGS, GOF) are CUDA projects. Nothing in the browser produces a mesh today.
- **Our viewer choice is supported.** GaussianSplats3D's own README says it is "no longer in active development" and recommends Spark (read [partial]).
