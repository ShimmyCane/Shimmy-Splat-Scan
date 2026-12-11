# gsplat (second trainer)

Status: **set up, not run.** Nothing here has been trained on the PC. The scripts were written in a sandbox with no GPU and no PowerShell, so they have not been run at all.

## What it is

gsplat is a CUDA rasteriser library for Gaussian splatting, with an example trainer. Licence: **Apache-2.0** (checked in the LICENSE file of the 1.5.3 source package). Source: https://github.com/nerfstudio-project/gsplat

Why we use it: it is the second trainer in `research/splat/comparison-and-checks.md`, so Brush and gsplat can be compared on the same data. It trains from COLMAP folders, which `tools/makescan_to_colmap.py` writes from our dataset.

## Pinned versions

- `gsplat==1.5.3` from PyPI (the source archive's sha256 is `343f080c470e891ba3c697c03bdf0952cb982d1d535fdc24adb23c2cb4fba906`). The PyPI package has the rasteriser and the PLY exporter, but **not** the example trainer.
- Git tag `v1.5.3` of the repo, for `examples/simple_trainer.py`. **The tag is not checked from here.** The setup stops with a clear message if it is missing.
- PyTorch wheels for CUDA 12.8 (`download.pytorch.org/whl/cu128`).

## Set up (no training)

```bash
powershell -ExecutionPolicy Bypass -File "tools\gsplat\setup.ps1"
```

The script:
1. Checks that `nvidia-smi` is present and the driver supports CUDA 12.8 or newer.
2. Finds Python 3.12 (`py -3.12`), or any `python`, and makes a venv in `tools\gsplat\venv`.
3. Installs PyTorch and torchvision for CUDA 12.8, then `gsplat==1.5.3` and `ninja`.
4. Clones the repo at tag `v1.5.3` into `tools\gsplat\src` and prints the commit it got.
5. Checks that the CUDA Toolkit (`nvcc`) is present and imports torch and gsplat.

`venv` and `src` are ignored by git (`tools/gsplat/.gitignore`).

## Build requirements (not installed yet)

- **NVIDIA GPU and driver that supports CUDA 12.8** (the same driver check as LichtFeld; the RTX 4060 Laptop GPU qualifies).
- **CUDA Toolkit 12.8** (`nvcc`), installed separately. gsplat compiles its CUDA kernels on first use, and the Toolkit version must match PyTorch's CUDA version. The script only reports it.
- **Visual Studio 2022 with the C++ workload**, because the kernels are compiled with MSVC on Windows. Not checked by the script.
- **Python 3.12** (recommended). PyTorch's CUDA 12.8 wheels need a Python version they support.

## Train

```bash
powershell -ExecutionPolicy Bypass -File "tools\gsplat\run.ps1" -Data "C:\MakeScan\colmap\<session>" -Out "C:\MakeScan\results\gsplat\<session>"
```

Make the COLMAP folder first, from the dataset zip:

```bash
python "tools\makescan_to_colmap.py" "C:\MakeScan\datasets\make-scan-dataset-<session>.zip" "C:\MakeScan\colmap\<session>"
```

Options: `-Steps 7000` for a quick first try (the default is 30000), `-Strategy mcmc` for the MCMC strategy, and `-RandomInit` if the COLMAP folder has no points. Our synthetic test dataset has **no points**, and the default start from points (`sfm`) would need some. A real session may have points from `points.jsonl`.

The script sets these, which come from the gsplat README and its trainer config, and were **not run**:
- `--data_factor 1`: full-size keyframes (1920 × 1440). Raise it if the GPU runs out of memory.
- `--test_every 8`: every 8th image is held out for PSNR, SSIM and LPIPS. This is the first quality number the research asked for.
- `--save_ply`: writes the splat PLY. The name may differ; check with `python src\examples\simple_trainer.py default --help`.

The results go outside the repo, in `C:\MakeScan\results\gsplat\<session>`. The script refuses an `-Out` folder inside the repo.

## Things we know are not settled

- **Whether gsplat's COLMAP reader accepts our text files** (`cameras.txt`, `images.txt`, `points3D.txt`). Its docs describe COLMAP folders in general. If it asks for the binary files, the fix is a binary writer in `makescan_to_colmap.py`.
- **Whether the trainer's flags match** the names above. The README is the source, but the trainer code was not read in full.
- **Whether the trainer keeps world scale.** Check the trajectory against the room, as in E1.
- **The CUDA match.** A wrong CUDA Toolkit version fails at the first run, not at install time.
- **The tag v1.5.3 exists** on the repo. Not checked from the sandbox.
- **Time and memory** on the RTX 4060 Laptop GPU. Not measured.

## What to report back (Jimmy)

For each run: the training time, the final PSNR, SSIM and LPIPS from the stats folder, a screenshot, the splat count, and whether walls are doubled. Compare with Brush on the same dataset.

## Outputs

`C:\MakeScan\results\gsplat\<session>`. Keep it outside the repo. No capture or result goes to a server.
