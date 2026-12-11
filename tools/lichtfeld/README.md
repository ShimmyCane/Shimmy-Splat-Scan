# LichtFeld Studio (alternative trainer)

Status: **set up, not built, not run.** You asked for the setup only. Nothing here has been tested on the PC.

## What it is

LichtFeld Studio is a Gaussian splat trainer with a viewer. It can train from COLMAP data, which is its preferred input. Its source is GPLv3 or later. Source: https://github.com/MrNeRF/LichtFeld-Studio

## Pinned version

- Tag `v0.5.4.3`
- Commit `06c9a040677c0f302dc0e169ff5d5641a9f9c88a`

The setup clones this exact commit, so later upstream changes don't affect it.

## Set up (checkout only)

```bash
powershell -ExecutionPolicy Bypass -File "tools\lichtfeld\setup.ps1"
```

The script:
1. Checks that `nvidia-smi` is present, the driver is 570 or newer, and the driver supports CUDA 12.8 or newer.
2. Checks that git is installed.
3. Clones LichtFeld into `tools\lichtfeld\src`, checks out the pinned commit, and initialises the submodules (`external/libvterm`).
4. Reports which other build tools are present (Visual Studio, CMake, CUDA Toolkit, Ninja, vcpkg, Python, free disk space). It reports only. The build checks them again.

It doesn't build anything. The `src`, `build`, `output` and `vcpkg` folders are ignored by git.

## Build requirements at the pinned commit (not installed yet)

Each item says where it comes from, read from the pinned commit `06c9a040`.

### Required

- **64-bit Windows** with an **NVIDIA GPU of compute capability 7.5 or newer**. AMD and Intel GPUs are not supported (`README.md` in LichtFeld).
- **NVIDIA driver 570 or newer** (`README.md`). Your driver is 595.79, which passes. `setup.ps1` checks this.
- **CUDA Toolkit 12.8 or newer**, installed separately from the driver (`docs/building_and_distribution.md`; `build_lichtfeld.ps1` check 4 looks for `nvcc` 12.x). This is a separate install from the driver's CUDA version.
- **Visual Studio 2022, version 17.10 or newer**, with the **"Desktop development with C++"** workload and the **"C++ Clang Compiler for Windows"** component (`docs/building_and_distribution.md`). The component provides `clang-cl`, which builds one of the dependencies (libplacebo).
- **CMake 3.30 or newer** (`docs/building_and_distribution.md`; `build_lichtfeld.ps1` check 3).
- **Ninja.** The CMake presets use the Ninja generator (`CMakePresets.json`), so `cmake --preset` needs it on the PATH. The build script calls Ninja optional, but the presets don't work without it.
- **vcpkg**, with the `VCPKG_ROOT` environment variable set (`docs/building_and_distribution.md`). The dependency list is in `vcpkg.json`, and vcpkg builds most of them itself. The build script clones vcpkg to `tools\lichtfeld\vcpkg` if it isn't there.
- **PowerShell 5 or newer**, for `setup.ps1` and `build_lichtfeld.ps1` (`build_lichtfeld.ps1` check 1).
- **Git**, with the submodules initialised. `external/libvterm` is a submodule. `setup.ps1` does this step.
- **An x64 developer command prompt for Visual Studio 2022.** The docs say to build from an "initialized Windows x64 MSVC/CUDA development shell". CI runs `vcvars64.bat` first (`.github/workflows/windows.yml`).
- **About 30 GB of free disk space** (`build_lichtfeld.ps1` check 7: 30 GB is fine, 15 to 30 GB gets a warning).

### Recommended

- **Python 3.12** (`build_lichtfeld.ps1` check 8 recommends it). vcpkg also builds its own Python 3.12.13 for the embedded Python (`vcpkg.json` overrides), so a system Python is not strictly needed.

### Only if something is missing

- **Perl.** Needed only when the libvterm encoding tables aren't in the submodule (`cmake/FetchLibvterm.cmake`). I checked the submodule: the tables are there, so Perl isn't needed. The older wiki gives Perl 5.42 or newer.
- **Vulkan SDK.** CMake calls `find_package(Vulkan REQUIRED)`. The docs don't name an SDK, and I haven't confirmed whether vcpkg's Vulkan packages are enough on Windows. If configure can't find Vulkan, install the LunarG Vulkan SDK. `setup.ps1` reports whether `VULKAN_SDK` is set.

### Not needed

- A separate NASM. The CI overlay fetches its own NASM through vcpkg (`.github/overlays/x264/portfile.cmake`). I haven't confirmed that this also covers a local build.

## Build commands (not run)

From the x64 developer prompt, inside `tools\lichtfeld\src`:

```bash
cmake --preset windows-release
cmake --build --preset windows-release
```

The output folder is `build-windows-release` (from `CMakePresets.json` at the same commit). The executable is somewhere under that folder. Find it with `dir /s LichtFeld-Studio.exe` from `build-windows-release`, because the exact location wasn't verified.

## COLMAP input (made from our dataset)

Convert a dataset (the zip from the laptop page) to a COLMAP text model:

```bash
python "tools\makescan_to_colmap.py" "C:\MakeScan\datasets\make-scan-dataset-<session>.zip" "C:\MakeScan\colmap\<session>"
```

The output folder has `images\` and `sparse\0\` with the three text files. The check that the poses and pixels agree is `tests\colmap-check.py` (it needs Python with numpy and, optionally, pycolmap).

## Command-line training (for later)

The wrapper finds the built executable and runs the documented form. It is `tools\lichtfeld\run.ps1`, and it needs a COLMAP folder (below), not the dataset folder:

```bash
powershell -ExecutionPolicy Bypass -File "tools\lichtfeld\run.ps1" -Data "C:\MakeScan\colmap\<session>" -Out "C:\MakeScan\results\lichtfeld\<session>"
```

The docs say `--headless --export ply` writes a splat PLY from the command line. That's the CLI export we'd use. It needs a COLMAP dataset, see below. The wrapper was written and **not run**. Its exe lookup assumes the `build-windows-release` folder from the build steps above.

## Known build problems (from the older wiki's troubleshooting)

These come from an older version, so check them against the current build if they come up:
- "catastrophic error: out of memory" during the build: build with fewer parallel jobs.
- Permission errors from vcpkg: exclude the vcpkg folder from antivirus and pause search or sync services.
- A non-English Visual Studio language pack can break vcpkg: remove the non-English packs.

## Things we know are not settled

- Whether LichtFeld trains well from our data. The reader accepts COLMAP text files (`cameras.txt`, `images.txt`, `points3D.txt`), which `tools/makescan_to_colmap.py` writes. The source read is checked; a training run isn't.
- Whether it handles one camera per image. Not stated in its docs.
- Mesh export. Not stated. Its docs describe splat PLY export only.

## Outputs

Keep trained results outside the repo, for example `Documents\MakeScan\results\lichtfeld\`.
