# Train gsplat on a COLMAP folder (made by tools\makescan_to_colmap.py), then keep the splat PLY.
# Results go outside the repo. Run tools\gsplat\setup.ps1 first.
#
# Usage (PowerShell, from the repo root):
#   powershell -ExecutionPolicy Bypass -File "tools\gsplat\run.ps1" -Data "C:\MakeScan\colmap\<session>" -Out "C:\MakeScan\results\gsplat\<session>"
#   add -Steps 7000 for a quick first try, -Strategy mcmc for the MCMC strategy, -RandomInit if the COLMAP folder has no points3D.txt points.
#
# The flags below come from the gsplat README and its trainer's config. They were not run on the PC.
# If the trainer rejects a flag, run:  python src\examples\simple_trainer.py default --help
# and fix the name here.

param(
    [Parameter(Mandatory = $true)][string]$Data,
    [Parameter(Mandatory = $true)][string]$Out,
    [int]$Steps = 30000,
    [ValidateSet('default', 'mcmc')][string]$Strategy = 'default',
    [switch]$RandomInit
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = Split-Path -Parent (Split-Path -Parent $Root)
$Src = Join-Path $Root 'src'
$Vpy = Join-Path $Root 'venv\Scripts\python.exe'
$Trainer = Join-Path $Src 'examples\simple_trainer.py'

if (-not (Test-Path $Vpy)) { throw 'The venv is missing. Run tools\gsplat\setup.ps1 first.' }
if (-not (Test-Path $Trainer)) { throw "The trainer is missing at $Trainer. Run tools\gsplat\setup.ps1 first." }
if (-not (Test-Path (Join-Path $Data 'sparse\0'))) { throw "$Data has no sparse\0 folder. Make it with tools\makescan_to_colmap.py." }

# Keep results and captures out of the repo.
$outFull = [System.IO.Path]::GetFullPath($Out)
if ($outFull.StartsWith([System.IO.Path]::GetFullPath($Repo), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Choose an -Out folder outside the repo (got $outFull)."
}
New-Item -ItemType Directory -Force -Path $outFull | Out-Null

$init = if ($RandomInit) { 'random' } else { 'sfm' }
$trainArgs = @(
    $Strategy,
    '--data_dir', (Resolve-Path $Data).Path,
    '--result_dir', $outFull,
    '--data_factor', '1',          # full-size keyframes (1920 x 1440); raise it if the GPU runs out of memory
    '--test_every', '8',           # every 8th image held out for PSNR, SSIM and LPIPS
    '--max_steps', "$Steps",
    '--init_type', $init,
    '--save_ply'
)

Write-Host "Training gsplat ($Strategy, $Steps steps, init $init) into $outFull"
Push-Location (Join-Path $Src 'examples')
try {
    & $Vpy 'simple_trainer.py' @trainArgs
    if ($LASTEXITCODE -ne 0) { throw "Training failed (exit code $LASTEXITCODE). Check the message above." }
} finally {
    Pop-Location
}
Write-Host "Done. Look in $outFull for the ply folder and the stats folder."
