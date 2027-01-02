# Build the same native inputs required by the desktop installer on a clean Windows runner.
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$audio = Join-Path $project 'native\audio-engine'
$bridge = Join-Path $audio 'obs-bridge\windows'

& (Join-Path $PSScriptRoot 'prepare-spout-native.ps1')
if ($LASTEXITCODE -ne 0) { throw 'Spout output build failed.' }

& (Join-Path $project 'live-stage\integrations\spout\build-native.cmd') (Join-Path $project '.local')
if ($LASTEXITCODE -ne 0) { throw 'Live Stage native build failed.' }

& (Join-Path $bridge 'build-windows.ps1')
if ($LASTEXITCODE -ne 0) { throw 'Vocal engine or OBS bridge build failed.' }

$bin = Join-Path $audio 'bin'
New-Item -ItemType Directory -Path $bin -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $bridge 'out\engine\elitesand-vocal-engine.exe') -Destination $bin -Force
& node (Join-Path $PSScriptRoot 'package-live-stage.js') --check-native
if ($LASTEXITCODE -ne 0) { throw 'Installer native preflight failed.' }
