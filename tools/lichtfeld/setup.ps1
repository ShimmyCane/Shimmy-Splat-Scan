# Set up LichtFeld Studio for Shimmy Splat Scan.
# What it does: checks the NVIDIA driver, clones LichtFeld Studio at a pinned commit into .\src
# (ignored by git), initialises its submodules, and reports which other build tools are present.
# It does NOT build or run LichtFeld.
#
# Pinned: tag v0.5.4.3, commit 06c9a040677c0f302dc0e169ff5d5641a9f9c88a
# LichtFeld Studio is GPLv3 or later. Its source and build outputs stay out of this repo's history.
#
# Usage (PowerShell, from the repo root):
#   powershell -ExecutionPolicy Bypass -File "tools\lichtfeld\setup.ps1"

$ErrorActionPreference = 'Stop'
$Pin = '06c9a040677c0f302dc0e169ff5d5641a9f9c88a'
$Tag = 'v0.5.4.3'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root 'src'

# 1. NVIDIA driver. The driver must be 570 or newer, and must support CUDA 12.8 or newer.
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if (-not $smi) { throw 'nvidia-smi was not found. Install the NVIDIA driver first.' }
$header = (nvidia-smi | Select-String 'Driver Version' | Select-Object -First 1).ToString()
$m = [regex]::Match($header, 'Driver Version:\s*([\d.]+).*CUDA Version:\s*([\d.]+)')
if (-not $m.Success) { throw "Could not read the driver version from nvidia-smi: $header" }
$driver = [version]$m.Groups[1].Value
$cuda = [version]$m.Groups[2].Value
Write-Host "NVIDIA driver $driver, driver supports CUDA $cuda"
if ($driver -lt [version]'570.0') { throw "Driver $driver is older than 570. Update the driver." }
if ($cuda -lt [version]'12.8') { throw "The driver supports CUDA $cuda. LichtFeld needs 12.8 or newer." }

# 2. git (required)
$git = Get-Command git -ErrorAction SilentlyContinue
if (-not $git) { throw 'git was not found. Install Git for Windows.' }

# 3. Clone, pin, and initialise submodules (external/libvterm is a submodule and is needed)
if (-not (Test-Path $Src)) {
    git clone https://github.com/MrNeRF/LichtFeld-Studio.git $Src
    if ($LASTEXITCODE -ne 0) { throw 'git clone failed.' }
}
git -C $Src fetch --tags origin
if ($LASTEXITCODE -ne 0) { throw 'git fetch failed.' }
git -C $Src checkout --detach $Pin
if ($LASTEXITCODE -ne 0) { throw "Could not check out $Pin." }
$head = (git -C $Src rev-parse HEAD).Trim()
if ($head -ne $Pin) { throw "Checked out $head, expected $Pin." }
git -C $Src submodule update --init --recursive
if ($LASTEXITCODE -ne 0) { throw 'git submodule update failed.' }

# 4. Other build tools. This only reports; the build checks them again. See README.md.
function Show-Tool([string]$Name, [bool]$Found, [string]$Detail) {
    if ($Found) { Write-Host "  [ok]      $Name $Detail" } else { Write-Host "  [missing] $Name $Detail" }
}
Write-Host ''
Write-Host 'Other build tools:'

$cl = Get-Command cl -ErrorAction SilentlyContinue
Show-Tool 'MSVC cl.exe (Visual Studio 2022, run from the x64 developer prompt)' ($null -ne $cl) ''

$clang = Get-Command clang-cl -ErrorAction SilentlyContinue
Show-Tool 'clang-cl (VS component: C++ Clang Compiler for Windows)' ($null -ne $clang) ''

$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if ($cmake) {
    $cv = ((cmake --version | Select-Object -First 1) -replace 'cmake version ', '').Trim()
    $cvNum = ($cv -split '-')[0]
    Show-Tool 'CMake 3.30 or newer' ([version]$cvNum -ge [version]'3.30') "($cv)"
} else {
    Show-Tool 'CMake 3.30 or newer' $false ''
}

$nvcc = Get-Command nvcc -ErrorAction SilentlyContinue
if ($nvcc) {
    $nv = [regex]::Match((nvcc --version | Out-String), 'release (\d+\.\d+)')
    $nvText = $nv.Groups[1].Value
    Show-Tool 'CUDA Toolkit 12.8 or newer (nvcc)' ($nv.Success -and ([version]$nvText -ge [version]'12.8')) "($nvText)"
} else {
    Show-Tool 'CUDA Toolkit 12.8 or newer (nvcc)' $false ''
}

$ninja = Get-Command ninja -ErrorAction SilentlyContinue
Show-Tool 'Ninja (needed by the CMake presets)' ($null -ne $ninja) ''

Show-Tool 'vcpkg (VCPKG_ROOT is set)' ([bool]$env:VCPKG_ROOT) "($env:VCPKG_ROOT)"
Show-Tool 'Vulkan SDK (VULKAN_SDK is set; not named in the docs)' ([bool]$env:VULKAN_SDK) "($env:VULKAN_SDK)"

$py = Get-Command python -ErrorAction SilentlyContinue
if ($py) {
    $pv = (python --version 2>&1 | Out-String).Trim()
    Show-Tool 'Python 3.12 (recommended by the build script)' ($pv -match '3\.12') "($pv)"
} else {
    Show-Tool 'Python 3.12 (recommended by the build script)' $false ''
}

$drive = (Get-Item $Root).PSDrive
$freeGB = [math]::Round($drive.Free / 1GB, 1)
Show-Tool "Free space on $($drive.Name): (30 GB or more recommended)" ($freeGB -ge 30) "($freeGB GB free)"

Write-Host ''
Write-Host "LichtFeld Studio $Tag is in: $Src (submodules initialised)"
Write-Host 'Nothing was built or run. Build steps are in README.md.'
