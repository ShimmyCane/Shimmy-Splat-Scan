# 3D Gaussian Splatting (official, Inria)

Source: https://github.com/graphdeco-inria/gaussian-splatting. Read in full [read].

## Pipeline

1. **Input**: a folder with `images/` and `sparse/0/` holding `cameras.bin`, `images.bin` and `points3D.bin` (COLMAP model). Camera models must be `SIMPLE_PINHOLE` or `PINHOLE`. Raw photos go through `convert.py` (which runs COLMAP).
2. **Train**: `python train.py -s <dataset>`. Default is 30,000 iterations; saves at 7,000 and 30,000.
3. **Hold out**: all images train by default. `--eval` withholds a MipNeRF-360-style test split. `--test_iterations` (default 7000 and 30000) reports L1 and PSNR on it.
4. **Evaluate**: `render.py -m <model>`, then `metrics.py -m <model>`. `full_eval.py` runs the paper's evaluation.
5. **Output**: a model folder under `output/`. The README does not name the saved file format.

## Hardware [read]

"CUDA-ready GPU with Compute Capability 7.0+", and "24 GB VRAM (to train to paper evaluation quality)". The FAQ estimates about 8 GB for reference-like quality; the authors call that an estimate. Software: CUDA 11 (they used 11.8; "known issues with 11.6"). Windows builds used Visual Studio 2019.

## Licence [read]

Custom Gaussian-Splatting License (Inria and MPII): "non-commercially, i.e., for research and/or evaluation purposes only". Commercial use needs "PRIOR AND EXPLICIT CONSENT OF LICENSORS". `utils/loss_utils.py` is MIT (pytorch-ssim).

## What we can learn

- The held-out split (`--eval`) is the standard way to judge quality. We have none yet.
- The COLMAP layout is the common input. Our ARKit poses would need a COLMAP writer (or a trainer that reads our format).
- Training defaults are 30k iterations with checkpoints; we should record which iteration we judged.
