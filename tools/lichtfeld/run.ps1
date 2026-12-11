# Train LichtFeld Studio headless on a COLMAP folder (made by tools\makescan_to_colmap.py),
# then export the splat PLY. Results go outside the repo. Build LichtFeld first (README.md).
#
# Usage (PowerShell, from the repo root):
#   powershell -ExecutionPolicy Bypass -File "tools\lichtfeld\run.ps1" -Data "C:\MakeScan\colmap\<session>" -Out "C:\MakeScan\results\lichtfeld\<session>"
#
# The flags (-d, -o, --headless, --export ply) are the ones in LichtFeld's docs at the pinned commit.
# They were not run on the PC.

param(
    [Parameter(Mandatory = $true)][string]$Data,
    [Parameter(Mandatory = $true)][string]$Out
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = Split-Path -Parent (Split-Path -Parent $Root)
$Build = Join-Path $Root 'src\build-windows-release'

$exe = $null
if (Test-Path $Build) {
    $exe = Get-ChildItem -Path $Build -Recurse -Filter 'LichtFeld-Studio.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
}
if (-not $exe) { throw "LichtFeld-Studio.exe was not found under $Build. Build LichtFeld first (see README.md)." }
if (-not (Test-Path (Join-Path $Data 'sparse\0'))) { throw "$Data has no sparse\0 folder. Make it with tools\makescan_to_colmap.py." }

$outFull = [System.IO.Path]::GetFullPath($Out)
if ($outFull.StartsWith([System.IO.Path]::GetFullPath($Repo), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Choose an -Out folder outside the repo (got $outFull)."
}
New-Item -ItemType Directory -Force -Path $outFull | Out-Null

Write-Host "Training LichtFeld Studio from $Data into $outFull"
& $exe.FullName -d (Resolve-Path $Data).Path -o $outFull --headless --export ply
if ($LASTEXITCODE -ne 0) { throw "LichtFeld Studio failed (exit code $LASTEXITCODE). Check the output above." }
Write-Host "Done. Look in $outFull for the exported PLY."
