# gsplat (nerfstudio)

Source: https://github.com/nerfstudio-project/gsplat. README [read]; `examples/simple_trainer.py` read in part [partial] (about 40 of 67 kB verbatim; the rest is a summary).

## What it is

"CUDA accelerated rasterization of gaussian splatting", a Python library inspired by 3DGS. Licence: **Apache-2.0** [read].

## Inputs and trainer [partial]

- Dataset type: `colmap` (default) or `ncore`. Initialisation: `sfm` (default), `random` or `lidar`.
- `examples/simple_trainer.py` options that matter for quality:
  - strategy `DefaultStrategy` or `MCMCStrategy`;
  - `antialiased` (off by default: "Might slightly hurt quantitative metrics");
  - `depth_loss` (experimental, off by default);
  - `load_exposure` (on by default, reads EXIF);
  - `post_processing`: `bilateral_grid` or `ppisp` (experimental);
  - `max_steps` 30,000; `sh_degree` 3.
- `simple_trainer_2dgs.py` adds a normal-consistency loss (from step 7,000).
- **Our nerfstudio `transforms.json` is not in the listed dataset types** [partial]. Check before relying on it.

## Outputs [partial]

Result folder: `ckpts/`, `stats/`, `renders/`, `ply/`, `tb/`, `cfg.yml`. PLY export is off by default ("storage size can be large").

## Evaluation [read + partial]

- Metrics: PSNR, SSIM (torchmetrics, data range 1.0), LPIPS (AlexNet by default).
- Held-out split: `test_every 8`, "Every N images there is a test image". Evaluation at steps 7,000 and 30,000, batch size 1, means per view.
- The README claims the same PSNR, SSIM and LPIPS as the official 3DGS on Mip-NeRF 360 (`benchmarks/basic.sh`).

## Mesh

None found in the README, the examples folder, or the two trainers [partial].

## What we can learn

- A held-out view split every 8 images, with PSNR, SSIM and LPIPS per view, is a cheap, standard quality check we can copy.
- Anti-aliasing and exposure handling are options with a real effect. Phone video changes exposure, so `load_exposure` is worth testing.
