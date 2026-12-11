# Set up gsplat for Shimmy Splat Scan.
# What it does: checks the NVIDIA driver, creates a Python venv in .\venv (git-ignored), installs
# PyTorch with CUDA 12.8, installs gsplat 1.5.3 from PyPI, and clones the gsplat repo at tag v1.5.3
# into .\src (git-ignored) for examples\simple_trainer.py. It does NOT train anything.
#
# gsplat is Apache-2.0. Pins:
#   gsplat 1.5.3 on PyPI. Source archive sha256 343f080c470e891ba3c697c03bdf0952cb982d1d535fdc24adb23c2cb4fba906
#   git tag v1.5.3 on github.com/nerfstudio-project/gsplat (the script stops if the tag is missing)
#   PyTorch wheels for CUDA 12.8 from download.pytorch.org/whl/cu128
#
# Usage (PowerShell, from the repo root):
#   powershell -ExecutionPolicy Bypass -File "tools\gsplat\setup.ps1"

$ErrorActionPreference = 'Stop'
$GsplatVersion = '1.5.3'
$GsplatTag = 'v1.5.3'
$TorchIndex = 'https://download.pytorch.org/whl/cu128'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root 'src'
$Venv = Join-Path $Root 'venv'
$Vpy = Join-Path $Venv 'Scripts\python.exe'

function Invoke-Checked([string]$What, [scriptblock]$Block) {
    & $Block
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)." }
}

# 1. NVIDIA driver. CUDA 12.8 PyTorch wheels need a driver that supports CUDA 12.8 or newer.
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if (-not $smi) { throw 'nvidia-smi was not found. Install the NVIDIA driver first.' }
$header = (nvidia-smi | Select-String 'Driver Version' | Select-Object -First 1).ToString()
$m = [regex]::Match($header, 'Driver Version:\s*([\d.]+).*CUDA Version:\s*([\d.]+)')
if (-not $m.Success) { throw "Could not read the driver version from nvidia-smi: $header" }
$driver = [version]$m.Groups[1].Value
$cuda = [version]$m.Groups[2].Value
Write-Host "NVIDIA driver $driver, driver supports CUDA $cuda"
if ($cuda -lt [version]'12.8') { throw "The driver supports CUDA $cuda. gsplat with CUDA 12.8 needs 12.8 or newer." }

# 2. git and Python (3.10 to 3.12 recommended; the py launcher is preferred)
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'git was not found. Install Git for Windows.' }
$pyExe = $null
$pyArgs = @()
if (Get-Command py -ErrorAction SilentlyContinue) {
    & py -3.12 --version *> $null
    if ($LASTEXITCODE -eq 0) { $pyExe = 'py'; $pyArgs = @('-3.12') }
}
if (-not $pyExe) {
    if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Python was not found. Install Python 3.12 (python.org) first.' }
    $pyExe = 'python'
}
$pyVer = (& $pyExe @pyArgs --version 2>&1 | Out-String).Trim()
Write-Host "Python: $pyVer"

# 3. Venv (git-ignored)
if (-not (Test-Path $Vpy)) {
    Invoke-Checked 'Creating the venv' { & $pyExe @pyArgs -m venv $Venv }
}
Invoke-Checked 'pip upgrade' { & $Vpy -m pip install --upgrade pip }

# 4. PyTorch with CUDA 12.8, then gsplat. gsplat compiles its CUDA kernels on first use, so
#    the CUDA Toolkit (nvcc) must be installed too. See README.md.
Invoke-Checked 'PyTorch install' { & $Vpy -m pip install torch torchvision --index-url $TorchIndex }
Invoke-Checked 'gsplat install' { & $Vpy -m pip install "gsplat==$GsplatVersion" ninja }

# 5. The example trainer is not in the PyPI package. Clone the repo at the matching tag.
if (-not (Test-Path $Src)) {
    Invoke-Checked 'git clone' { git clone https://github.com/nerfstudio-project/gsplat.git $Src }
}
Invoke-Checked 'git fetch' { git -C $Src fetch --tags origin }
Invoke-Checked "checkout $GsplatTag" { git -C $Src checkout --detach $GsplatTag }
$head = (git -C $Src rev-parse HEAD).Trim()
Write-Host "gsplat source at $GsplatTag, commit $head"

$req = Join-Path $Src 'examples\requirements.txt'
if (Test-Path $req) {
    Invoke-Checked 'example requirements' { & $Vpy -m pip install -r $req }
}

# 6. Checks that need no training
$nvcc = Get-Command nvcc -ErrorAction SilentlyContinue
if ($nvcc) {
    $nv = [regex]::Match((nvcc --version | Out-String), 'release (\d+\.\d+)').Groups[1].Value
    Write-Host "CUDA Toolkit nvcc: $nv (should match the PyTorch CUDA version, 12.8)"
} else {
    Write-Host '[missing] CUDA Toolkit (nvcc). gsplat cannot compile its kernels without it.'
}
Invoke-Checked 'import check' {
    & $Vpy -c "import importlib.metadata as m, torch; print('torch', torch.__version__, 'cuda available:', torch.cuda.is_available(), '| gsplat', m.version('gsplat'))"
}
Write-Host ''
Write-Host "gsplat $GsplatVersion is set up in $Venv, source in $Src."
Write-Host 'Nothing was trained. The first real run compiles the CUDA kernels and can take several minutes.'
