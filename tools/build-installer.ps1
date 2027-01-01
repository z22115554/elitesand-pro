param(
  [string]$OutputRoot = "",
  [switch]$Release,
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

# -Release＝這份成品要對外發布，必須帶有效的 Authenticode 簽章。
#
# 內部 updater 的 Ed25519 簽章保護的是「Elitesand 自己送出的更新內容」，跟作業系統
# 認不認這個 Installer 是兩回事。Installer 沒簽章時 Windows 會顯示未知發行者、
# SmartScreen 信任度低、使用者無從分辨官方檔案與被替換的仿冒檔。
#
# 開發／測試 build 不帶這個開關，維持原本行為（會印警告，提醒成品不可外流）。
function Assert-AuthenticodeValid {
  param(
    [Parameter(Mandatory = $true)][string]$LiteralPath,
    [Parameter(Mandatory = $true)][string]$Label
  )
  if (-not (Test-Path -LiteralPath $LiteralPath)) {
    throw "Cannot verify signature; missing $Label at $LiteralPath"
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $LiteralPath
  if ($signature.Status -ne 'Valid') {
    throw "$Label is not validly signed (status: $($signature.Status)). Refusing to publish an unsigned release artifact."
  }
  Write-Host "Authenticode OK - $Label signed by: $($signature.SignerCertificate.Subject)"
}

function Get-Sha256Hex {
  param([Parameter(Mandatory = $true)][string]$LiteralPath)
  $stream = [System.IO.File]::OpenRead($LiteralPath)
  $hasher = [System.Security.Cryptography.SHA256]::Create()
  try {
    return [BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
  } finally {
    $hasher.Dispose()
    $stream.Dispose()
  }
}

function Assert-Inside {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Parent
  )
  $resolvedPath = [System.IO.Path]::GetFullPath($Path)
  $resolvedParent = [System.IO.Path]::GetFullPath($Parent)
  $prefix = $resolvedParent.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
  if ($resolvedPath -ne $resolvedParent -and -not $resolvedPath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to write outside workspace: $resolvedPath"
  }
}

function Get-RelativeWorkspacePath {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Parent
  )
  $resolvedPath = [System.IO.Path]::GetFullPath($Path)
  $resolvedParent = [System.IO.Path]::GetFullPath($Parent).TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar)
  $parentUri = [System.Uri]::new($resolvedParent + [System.IO.Path]::DirectorySeparatorChar)
  $pathUri = [System.Uri]::new($resolvedPath)
  return [System.Uri]::UnescapeDataString($parentUri.MakeRelativeUri($pathUri).ToString()).Replace('\', '/')
}

$Root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
# Spout is required in every distributable; fail before tests or staging changes.
$SpoutAddonSource = Join-Path $Root ".local\spout-output-build\elitesand_spout_output.node"
if (-not (Test-Path -LiteralPath $SpoutAddonSource -PathType Leaf) -or (Get-Item -LiteralPath $SpoutAddonSource).Length -eq 0) {
  throw "Required Spout native addon is missing or empty: $SpoutAddonSource. Run tools/build-spout-native.ps1 before packaging."
}
$SpoutAddonHash = Get-Sha256Hex -LiteralPath $SpoutAddonSource
$StageBuild = Join-Path $Root "tools\package-live-stage.js"
$NodeCommand = Get-Command node -ErrorAction Stop
& $NodeCommand.Source $StageBuild --check-native
if ($LASTEXITCODE -ne 0) { throw "Live Stage native preflight failed." }
$TestCommand = Get-Command npm.cmd -ErrorAction Stop
if ($Release -and $SkipTests) { throw "-SkipTests cannot be used with -Release." }
if (-not $SkipTests) {
  Write-Host "Running required test gate before packaging..."
  & $TestCommand.Source --prefix $Root test
  if ($LASTEXITCODE -ne 0) { throw "npm test failed; refusing to package an unverified installer." }
} else {
  Write-Warning "Skipping npm test gate (-SkipTests). Internal dev/test build only."
}
$Resources = Join-Path $Root "dist\.electron-builder-resources"
$PortableOutput = Join-Path $Resources "portable"
$RootPackagePath = Join-Path $Root "package.json"
$Package = Get-Content -LiteralPath $RootPackagePath -Raw -Encoding UTF8 | ConvertFrom-Json
$PortableStage = Join-Path $PortableOutput "Elitesand-Pro-v$($Package.version)-portable"
$AppStage = Join-Path $Resources "app"
$DefaultInstallerOutput = Join-Path $Root "dist\releases\v$($Package.version)\installer"
$InstallerOutput = if ([string]::IsNullOrWhiteSpace($OutputRoot)) { $DefaultInstallerOutput } else { [System.IO.Path]::GetFullPath($OutputRoot) }
$InstallerLicense = Join-Path $Resources "EULA-installer.txt"

Assert-Inside -Path $Resources -Parent $Root
Assert-Inside -Path $PortableOutput -Parent $Root
Assert-Inside -Path $PortableStage -Parent $Root
Assert-Inside -Path $AppStage -Parent $Root
Assert-Inside -Path $InstallerOutput -Parent $Root

if (Test-Path -LiteralPath $Resources) {
  Remove-Item -LiteralPath $Resources -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Resources | Out-Null

function Test-InstallerBootOutsideRepo {
  param([Parameter(Mandatory = $true)][string]$UnpackedResources)

  . (Join-Path $PSScriptRoot 'ci/installer-runtime.ps1')

  $bootRoot = Join-Path $env:TEMP ("elitesand-installer-boot-" + [System.IO.Path]::GetRandomFileName())
  $bootUserData = Join-Path $bootRoot "user-data"
  $unpackedRoot = Split-Path -Parent $UnpackedResources
  $appExe = Join-Path $unpackedRoot "Elitesand Pro.exe"
  $seedPath = Join-Path $UnpackedResources "tools\yt-dlp.exe"
  $runtimePath = Join-Path $bootUserData "tools\yt-dlp\yt-dlp.exe"
  $trustStatePath = Join-Path $bootUserData "tools\yt-dlp\runtime-state.json"
  $basePort = 39000 + (Get-Random -Maximum 700)

  function Invoke-PackagedBootPhase {
    param(
      [Parameter(Mandatory = $true)][string]$Label,
      [Parameter(Mandatory = $true)][int]$Port
    )
    $safeLabel = $Label -replace '[^A-Za-z0-9_-]', '-'
    Write-Host "Installer boot check [$Label]: launching packaged Electron outside the repo..."
    $env:PORT = "$Port"
    $env:ELITESAND_SHELL_PORT = "$Port"
    # Give /api/health enough time to be observed, then exercise the normal
    # Electron before-quit -> utilityProcess graceful-shutdown path instead of
    # force-killing the server between restart phases.
    $env:ELITESAND_SHELL_QUIT_AFTER_READY_MS = "2500"
    $phaseProcess = $null
    try {
      # Windows PowerShell 5.1 has a Start-Process bug where combining -PassThru
      # with redirected stdout/stderr can leave Process.ExitCode as $null even
      # after WaitForExit(). Do not redirect this short-lived packaged E2E; the
      # process exit code then remains reliable and is a stronger assertion than
      # log scraping.
      $phaseProcess = Start-Process -FilePath $appExe -ArgumentList @("--user-data-dir=$bootUserData") -PassThru -WindowStyle Hidden

      $healthy = $false
      for ($i = 0; $i -lt 60; $i++) {
        if ($phaseProcess.HasExited) { break }
        try {
          $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 2
          if ($response.StatusCode -eq 200) { $healthy = $true; break }
        } catch { Start-Sleep -Milliseconds 500 }
      }
      if (-not $healthy) {
        $exitDetail = ""
        if ($phaseProcess.HasExited) {
          $phaseProcess.WaitForExit()
          $phaseProcess.Refresh()
          $exitDetail = " Electron exit code: $($phaseProcess.ExitCode)."
        }
        throw "Installer boot check [$Label] failed: packaged Electron app never became healthy on port $Port.$exitDetail"
      }

      for ($i = 0; $i -lt 80 -and -not $phaseProcess.HasExited; $i++) {
        Start-Sleep -Milliseconds 250
        $phaseProcess.Refresh()
      }
      if (-not $phaseProcess.HasExited) {
        # 只看結束碼看不出卡在哪：把這次隔離 userData 裡 App 自己寫的日誌尾段印出來（CI 上才查得到原因）。
        Get-ChildItem -LiteralPath $bootUserData -Recurse -File -Filter '*.log' -ErrorAction SilentlyContinue |
          Sort-Object LastWriteTime | Select-Object -Last 3 | ForEach-Object {
            Write-Host "----- $($_.FullName) (last 60 lines) -----"
            Get-Content -LiteralPath $_.FullName -Tail 60 -Encoding UTF8 | ForEach-Object { Write-Host $_ }
          }
        throw "Installer boot check [$Label] did not exit through the normal packaged shutdown path."
      }
      $phaseProcess.WaitForExit()
      $phaseProcess.Refresh()
      $phaseExitCode = $phaseProcess.ExitCode
      if ($phaseExitCode -ne 0) {
        throw "Installer boot check [$Label] exited with code $phaseExitCode."
      }
      Write-Host "Installer boot check [$Label] passed."
    } finally {
      if ($phaseProcess -and -not $phaseProcess.HasExited) {
        try { Stop-Process -Id $phaseProcess.Id -Force -Confirm:$false } catch {}
      }
    }
  }

  try {
    if (-not (Test-Path -LiteralPath $appExe)) { throw "Installer boot check cannot find $appExe" }
    if (-not (Test-Path -LiteralPath $seedPath)) { throw "Installer boot check cannot find protected yt-dlp seed $seedPath" }
    New-Item -ItemType Directory -Force -Path $bootRoot, $bootUserData | Out-Null
    $env:ELITESAND_SHELL_HEADLESS = "1"
    $env:ELITESAND_SHELL_USER_DATA_DIR = $bootUserData

    # Phase 1: real app.asar + external-resource integrity verification must seed
    # an isolated writable yt-dlp runtime and record the exact protected seed hash.
    $seedHash = Get-Sha256Hex -LiteralPath $seedPath
    Invoke-PackagedBootPhase -Label "initial-seed" -Port $basePort
    if (-not (Test-Path -LiteralPath $runtimePath) -or -not (Test-Path -LiteralPath $trustStatePath)) {
      throw "Installer yt-dlp lifecycle check did not create runtime copy + trust sidecar."
    }
    $runtimeHash = Get-Sha256Hex -LiteralPath $runtimePath
    $trust = Get-Content -LiteralPath $trustStatePath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($runtimeHash -ne $seedHash -or [string]$trust.runtimeHash -ne $seedHash -or [string]$trust.seedHash -ne $seedHash) {
      throw "Installer yt-dlp lifecycle check: initial runtime is not anchored to the protected packaged seed."
    }
    if ([int]$trust.schemaVersion -ne 1 -or [string]$trust.provenance -ne 'seed') {
      throw "Installer yt-dlp lifecycle check: initial trust sidecar has an unexpected schema/provenance."
    }

    # Phase 2: simulate the post-`yt-dlp -U` state that the packaged updater is
    # allowed to approve. The runtime bytes change only in userData; the sidecar
    # is updated atomically by production code after a successful real update.
    Add-InstallerSmokeRuntimeMarker -LiteralPath $runtimePath -Marker "`napproved-runtime-e2e"
    $approvedHash = Get-Sha256Hex -LiteralPath $runtimePath
    $trust.runtimeHash = $approvedHash
    $trust.runtimeVersion = '2099.01.01'
    $trust.provenance = 'official-update'
    $trust.updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    [System.IO.File]::WriteAllText($trustStatePath, ($trust | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    Invoke-PackagedBootPhase -Label "approved-runtime-restart" -Port ($basePort + 1)
    if ((Get-Sha256Hex -LiteralPath $runtimePath) -ne $approvedHash) {
      throw "Installer yt-dlp lifecycle check: restart rejected an explicitly approved runtime copy."
    }
    if ((Get-Sha256Hex -LiteralPath $seedPath) -ne $seedHash) {
      throw "Installer yt-dlp lifecycle check: approved runtime update mutated the protected packaged seed."
    }

    # Phase 3: mutate runtime without updating the app-owned trust record. Startup
    # must fail closed on that copy, restore the verified seed, and still boot.
    Add-InstallerSmokeRuntimeMarker -LiteralPath $runtimePath -Marker "`nunapproved-tamper-e2e"
    if ((Get-Sha256Hex -LiteralPath $runtimePath) -eq $approvedHash) {
      throw "Installer yt-dlp lifecycle check fixture failed to change the runtime hash."
    }
    Invoke-PackagedBootPhase -Label "tamper-recovery" -Port ($basePort + 2)
    $recoveredHash = Get-Sha256Hex -LiteralPath $runtimePath
    $recoveredTrust = Get-Content -LiteralPath $trustStatePath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($recoveredHash -ne $seedHash -or [string]$recoveredTrust.runtimeHash -ne $seedHash -or [string]$recoveredTrust.provenance -ne 'seed') {
      throw "Installer yt-dlp lifecycle check: unapproved runtime mutation was not reseeded from the trusted package."
    }
    if ((Get-Sha256Hex -LiteralPath $seedPath) -ne $seedHash) {
      throw "Installer yt-dlp lifecycle check: protected packaged seed changed during restart/tamper recovery."
    }
    Write-Host "Installer packaged yt-dlp lifecycle passed: seed -> approved runtime -> restart -> tamper reseed; packaged seed stayed immutable."
  } finally {
    Remove-Item Env:PORT, Env:ELITESAND_SHELL_HEADLESS, Env:ELITESAND_SHELL_PORT, Env:ELITESAND_SHELL_USER_DATA_DIR, Env:ELITESAND_SHELL_QUIT_AFTER_READY_MS -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $bootRoot) {
      try { Remove-Item -LiteralPath $bootRoot -Recurse -Force } catch {}
    }
  }
}

try {
  $EulaText = [System.IO.File]::ReadAllText((Join-Path $Root "EULA.txt"), [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText($InstallerLicense, $EulaText, [System.Text.UTF8Encoding]::new($true))
  $InstallerLicenseBytes = [System.IO.File]::ReadAllBytes($InstallerLicense)
  if ($InstallerLicenseBytes.Length -lt 3 -or $InstallerLicenseBytes[0] -ne 0xEF -or $InstallerLicenseBytes[1] -ne 0xBB -or $InstallerLicenseBytes[2] -ne 0xBF) {
    throw "NSIS installer EULA must be UTF-8 with a BOM."
  }
  if ([System.IO.File]::ReadAllText($InstallerLicense, [System.Text.UTF8Encoding]::new($true)) -cne $EulaText) {
    throw "NSIS installer EULA diverged from the approved EULA.txt."
  }

  $portableParams = @{ OutputRoot = $PortableOutput; NoZip = $true }
  if ($SkipTests) { $portableParams.SkipTests = $true }
  & (Join-Path $PSScriptRoot "build-portable.ps1") @portableParams
  if ($LASTEXITCODE -ne 0) { throw "Portable staging failed; installer build stopped." }

  foreach ($name in @("app", "tools", "licenses")) {
    $source = Join-Path $PortableStage $name
    if (-not (Test-Path -LiteralPath $source)) { throw "Portable staging is missing $name" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $Resources $(if ($name -eq "app") { "app" } else { $name })) -Recurse -Force
  }

  # Python sidecar 腳本必須是磁碟上的真實檔案。2026-08-30 實機證據：打包版的
  # supervisor spawn 出來後 python 立刻回
  # `can't open file '...\resources\app.asar\ai\supervisor.py': [Errno 2]`（exit 2），
  # 於是 probe 失敗 → CUDA 被判為不可用 → CPU 備援用同一個 supervisor 一起垮，
  # 打包版的 AI 分離 100% 不能用。放在 resources\tools\ 之下，就跟 yt-dlp.exe 一樣
  # 自動被 write-packaged-resource-integrity.js 的雜湊清單涵蓋。
  $AiSidecarSource = Join-Path $PortableStage "app\ai"
  if (-not (Test-Path -LiteralPath $AiSidecarSource)) {
    throw "Portable staging is missing app\ai; the AI separation sidecar would be absent from the installer."
  }
  Copy-Item -LiteralPath $AiSidecarSource -Destination (Join-Path $Resources "tools\ai") -Recurse -Force

  # Japanese xieyin v2 uses the bundled Haqumei runtime instead of the user's
  # system Python. Keep it outside app.asar so python.exe can load the native
  # wheel and its embedded dictionary; the resource-integrity manifest covers
  # every file under resources/tools.
  $HaqumeiRuntimeSource = Join-Path $PortableStage "runtime\g2p"
  if (-not (Test-Path -LiteralPath (Join-Path $HaqumeiRuntimeSource "python.exe"))) {
    throw "Portable staging is missing runtime\g2p\python.exe; bundled Japanese G2P cannot start."
  }
  Copy-Item -LiteralPath $HaqumeiRuntimeSource -Destination (Join-Path $Resources "tools\g2p") -Recurse -Force

  # A dedicated Node runtime executes updater-v2 outside the Electron process.
  # It is integrity-protected as a resources/tools file and remains immutable
  # across incremental updates; changing it forces the next full Installer.
  $UpdaterNodeSource = Join-Path $PortableStage "runtime\node.exe"
  $UpdaterNodeTarget = Join-Path $Resources "tools\updater-node.exe"
  if (-not (Test-Path -LiteralPath $UpdaterNodeSource)) {
    throw "Portable staging is missing runtime\node.exe; secure updater runtime cannot be created."
  }
  Copy-Item -LiteralPath $UpdaterNodeSource -Destination $UpdaterNodeTarget -Force

  # The uninstaller runs this script with updater-node.exe to delete data the
  # user chose to delete (electron/installer.nsh only asks and launches it).
  # Plain Node cannot read app.asar, so it ships as a plain tools file.
  Copy-Item -LiteralPath (Join-Path $Root "electron\uninstall-purge.js") -Destination (Join-Path $Resources "tools\uninstall-purge.js") -Force

  # Keep the engine executable outside ASAR and its protocol client inside.
  $VocalEngine = Join-Path $Root "native\audio-engine\bin\elitesand-vocal-engine.exe"
  $VocalClientDir = Join-Path $AppStage "native\audio-engine\client"
  New-Item -ItemType Directory -Path $VocalClientDir -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $Root "native\audio-engine\client\vocal-engine-client.js") -Destination $VocalClientDir
  if (Test-Path -LiteralPath $VocalEngine -PathType Leaf) {
    $VocalTools = Join-Path $Resources "tools\vocal"
    New-Item -ItemType Directory -Path $VocalTools -Force | Out-Null
    Copy-Item -LiteralPath $VocalEngine -Destination $VocalTools
    # Stage only the optional Windows bridge installer, never install it into OBS here.
    $BridgeOut = Join-Path $Root "native\audio-engine\obs-bridge\windows\out"
    $BridgeFiles = @(
      "install-plugin.cmd", "install-plugin.ps1", "uninstall-plugin.cmd", "uninstall-plugin.ps1",
      "obs-plugin\elitesand-vocal-bridge\bin\64bit\elitesand-vocal-bridge.dll",
      "obs-plugin\elitesand-vocal-bridge\data\locale\zh-TW.ini",
      "obs-plugin\elitesand-vocal-bridge\data\locale\en-US.ini",
      "obs-plugin\elitesand-vocal-bridge\data\locale\ja-JP.ini",
      "obs-plugin\elitesand-vocal-bridge\data\locale\ko-KR.ini",
      "obs-plugin\elitesand-vocal-bridge\data\locale\zh-CN.ini",
      "obs-plugin\elitesand-vocal-bridge\data\locale\es-ES.ini",
      "obs-plugin\elitesand-vocal-bridge\LICENSE.txt"
    )
    if (Test-Path -LiteralPath (Join-Path $BridgeOut $BridgeFiles[4]) -PathType Leaf) {
      foreach ($Relative in $BridgeFiles) {
        $BridgeTarget = Join-Path (Join-Path $VocalTools "obs") $Relative
        New-Item -ItemType Directory -Path (Split-Path -Parent $BridgeTarget) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $BridgeOut $Relative) -Destination $BridgeTarget -ErrorAction Stop
      }
    } else {
      Write-Warning "OBS bridge installer missing. Build the bridge to include the optional installation kit."
    }
    foreach ($lib in @("miniaudio", "libsamplerate", "airwindows", "signalsmith-basics", "signalsmith-dsp")) {
      Copy-Item -LiteralPath (Join-Path $Root "third-party-licenses\$lib") -Destination (Join-Path $Resources "licenses\$lib") -Recurse -Force
    }
  } else {
    Write-Warning "No vocal engine binary; desktop mixing will be unavailable."
  }

  foreach ($name in @("electron", "assets")) {
    $source = Join-Path $Root $name
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing required Electron application directory: $source" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $AppStage $name) -Recurse -Force
  }

  if (-not (Test-Path -LiteralPath (Join-Path $AppStage "node_modules\express\package.json"))) {
    throw "Staged app is missing node_modules\express; refusing to build a broken installer."
  }

  $AppRoot = $AppStage
  foreach ($name in @("data", "downloads", "logs")) {
    $runtimeDir = Join-Path $AppRoot $name
    if (Test-Path -LiteralPath $runtimeDir) { Remove-Item -LiteralPath $runtimeDir -Recurse -Force }
    if (Test-Path -LiteralPath $runtimeDir) { throw "Installer app still contains $name" }
  }

  $OriginalRootPackageBytes = [System.IO.File]::ReadAllBytes($RootPackagePath)
  $BuilderMetadataWritten = $false
  $BuilderVersion = [string]$Package.version
  if ($BuilderVersion -match '^(\d+)\.(\d+)\.(\d+)\.(\d+)$') {
    $BuilderVersion = "$($Matches[1]).$($Matches[2]).$($Matches[3])+$($Matches[4])"
  }
  $BuilderOutputRelative = Get-RelativeWorkspacePath -Path $InstallerOutput -Parent $Root
  if ($BuilderOutputRelative -eq '..' -or $BuilderOutputRelative.StartsWith('../')) {
    throw "Installer output must stay inside the workspace."
  }
  if ($BuilderVersion -ne [string]$Package.version -or -not [string]::IsNullOrWhiteSpace($OutputRoot)) {
    $BuilderPackage = Get-Content -LiteralPath $RootPackagePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $BuilderPackage.version = $BuilderVersion
    if ($null -eq $BuilderPackage.build -or $null -eq $BuilderPackage.build.directories) {
      throw "package.json is missing build.directories; cannot prepare installer metadata."
    }
    $BuilderPackage.build.directories.output = $BuilderOutputRelative
    $ArtifactName = "Elitesand Pro Setup $($Package.version).`${ext}"
    if ($BuilderPackage.build.PSObject.Properties.Name -contains 'artifactName') {
      $BuilderPackage.build.artifactName = $ArtifactName
    } else {
      $BuilderPackage.build | Add-Member -NotePropertyName artifactName -NotePropertyValue $ArtifactName
    }
    if ($BuilderPackage.build.PSObject.Properties.Name -contains 'buildVersion') {
      $BuilderPackage.build.buildVersion = [string]$Package.version
    } else {
      $BuilderPackage.build | Add-Member -NotePropertyName buildVersion -NotePropertyValue ([string]$Package.version)
    }
    [System.IO.File]::WriteAllText(
      $RootPackagePath,
      ($BuilderPackage | ConvertTo-Json -Depth 20),
      [System.Text.UTF8Encoding]::new($false)
    )
    $BuilderMetadataWritten = $true
    Write-Host "Installer metadata version: $BuilderVersion (public version remains $($Package.version))"
  }

  $StagedAppPackagePath = Join-Path $AppStage "package.json"
  $StagedAppPackage = Get-Content -LiteralPath $StagedAppPackagePath -Raw -Encoding UTF8 | ConvertFrom-Json
  $StagedAppPackage.version = $BuilderVersion
  if ($StagedAppPackage.PSObject.Properties.Name -contains 'build') {
    [void]$StagedAppPackage.PSObject.Properties.Remove('build')
  }
  if ($StagedAppPackage.PSObject.Properties.Name -contains 'elitesandPublicVersion') {
    $StagedAppPackage.elitesandPublicVersion = [string]$Package.version
  } else {
    $StagedAppPackage | Add-Member -NotePropertyName elitesandPublicVersion -NotePropertyValue ([string]$Package.version)
  }
  [System.IO.File]::WriteAllText($StagedAppPackagePath, ($StagedAppPackage | ConvertTo-Json -Depth 20), [System.Text.UTF8Encoding]::new($false))

  $SourceMapOut = Join-Path $Root "dist\.source-maps\v$($Package.version)"
  # Include the Windows desktop stage before sealing external tools into the ASAR manifest.
  & $NodeCommand.Source $StageBuild $AppStage (Join-Path $Resources "tools") $SourceMapOut
  if ($LASTEXITCODE -ne 0) { throw "Live Stage staging failed; installer build stopped." }
  & $NodeCommand.Source (Join-Path $Root "tools\build-production-bundles.js") $AppStage --electron-only --sourcemap-out $SourceMapOut
  if ($LASTEXITCODE -ne 0) { throw "Electron shell minification failed; Installer build stopped." }
  $PortableManifest = Get-Content -LiteralPath (Join-Path $PortableStage "portable-manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  & $NodeCommand.Source (Join-Path $Root "tools\write-packaged-resource-integrity.js") $AppStage (Join-Path $Resources "tools") $PortableManifest.ytdlpSeed.version $PortableManifest.ytdlpSeed.sha256
  if ($LASTEXITCODE -ne 0) { throw "Packaged external-resource integrity manifest generation failed." }

  if ($Release) {
    # 先擋在建置之前：跑完整包再發現沒憑證，等於白等十幾分鐘。
    if ([string]::IsNullOrWhiteSpace($env:CSC_LINK) -and [string]::IsNullOrWhiteSpace($env:WIN_CSC_LINK)) {
      throw "-Release requires a code signing certificate. Set CSC_LINK (or WIN_CSC_LINK) and CSC_KEY_PASSWORD before building a release installer."
    }
  }

  Push-Location $Root
  try {
    $BuilderArgs = @("--win", "nsis", "--publish", "never")
    if ($Release) {
      # package.json 的 forceCodeSigning 維持 false，讓開發機不用憑證也能打包測試；
      # 對外發布時用 CLI override 打開，簽不出來就讓 electron-builder 直接失敗。
      $BuilderArgs += "-c.forceCodeSigning=true"
    }
    & (Join-Path $Root "node_modules\.bin\electron-builder.cmd") @BuilderArgs
    if ($LASTEXITCODE -ne 0) { throw "electron-builder failed." }
  } finally {
    Pop-Location
    if ($BuilderMetadataWritten) {
      [System.IO.File]::WriteAllBytes($RootPackagePath, $OriginalRootPackageBytes)
    }
  }

  $UnpackedRoot = Join-Path $InstallerOutput "win-unpacked"
  $UnpackedResources = Join-Path $InstallerOutput "win-unpacked\resources"
  foreach ($required in @("app.asar", "tools\spout\elitesand_spout_output.node", "tools\yt-dlp.exe", "tools\updater-node.exe", "tools\uninstall-purge.js", "tools\ai\supervisor.py", "tools\ai\worker.py", "tools\ai\kim_cpu.py", "tools\ai\kim_cuda.py", "tools\ai\kim_pointwise.py", "tools\ai\kim_stream.py", "tools\ai\haqumei_sidecar.py", "tools\ai\pitch_guide_worker.py", "tools\g2p\python.exe", "tools\g2p\python311.dll", "tools\g2p\python311.zip", "tools\g2p\python311._pth", "tools\g2p\Lib\site-packages\haqumei\haqumei.pyd")) {
    if (-not (Test-Path -LiteralPath (Join-Path $UnpackedResources $required))) {
      throw "Installer output is missing $required; the built installer would be broken on user machines."
    }
  }
  if ((Get-Sha256Hex -LiteralPath (Join-Path $UnpackedResources "tools\spout\elitesand_spout_output.node")) -ne $SpoutAddonHash) {
    throw "Installer Spout native addon does not match the verified source."
  }
  Write-Host "Installer Spout native addon verified: sha256 $SpoutAddonHash"
  if (Test-Path -LiteralPath (Join-Path $UnpackedResources "app")) {
    throw "Installer output still contains raw resources\app; refusing a bypassable ASAR build."
  }
  & $NodeCommand.Source (Join-Path $Root "tools\verify-electron-package.js") $UnpackedRoot
  if ($LASTEXITCODE -ne 0) { throw "Secure Electron package verification failed." }

  $InstallerPath = Join-Path $InstallerOutput "Elitesand Pro Setup $($Package.version).exe"
  $InstallerHashPath = "$InstallerPath.sha256"
  if (-not (Test-Path -LiteralPath $InstallerPath) -or (Get-Item -LiteralPath $InstallerPath).Length -eq 0) {
    throw "Installer output is missing or empty: $InstallerPath"
  }
  $InstallerHash = Get-Sha256Hex -LiteralPath $InstallerPath
  [System.IO.File]::WriteAllText($InstallerHashPath, $InstallerHash, [System.Text.Encoding]::ASCII)
  if ((Get-Content -LiteralPath $InstallerHashPath -Raw -Encoding ASCII) -notmatch '^[a-f0-9]{64}$') {
    throw "Installer SHA-256 file is not exactly 64 hexadecimal characters."
  }

  # 簽章驗收。electron-builder 的 forceCodeSigning 只保證「簽章步驟沒被跳過」，不保證
  # 產出的成品在使用者機器上驗得過（憑證過期、鏈不完整都會過建置但裝不起來），所以這裡
  # 用 OS 自己的驗證器再確認一次。Installer 與解包後的主程式都要驗——只簽外層的話，
  # 使用者安裝完之後執行的那個 exe 仍然是未知發行者。
  if ($Release) {
    Assert-AuthenticodeValid -LiteralPath $InstallerPath -Label "Installer"
    Assert-AuthenticodeValid -LiteralPath (Join-Path $UnpackedRoot "Elitesand Pro.exe") -Label "Application executable"
  } else {
    Write-Warning "Unsigned build (no -Release switch). This artifact is for local testing only and must not be distributed."
  }

  Test-InstallerBootOutsideRepo -UnpackedResources $UnpackedResources

  # Persist a small hash-only description of the immutable Electron runtime.
  # The next release can build update.zip from this file without retaining the
  # entire previous win-unpacked directory, and clients can verify their local
  # runtime against it before updater-v2 replaces EXE/app.asar.
  $IncrementalBaselinePath = Join-Path $InstallerOutput "incremental-baseline.json"
  & $NodeCommand.Source (Join-Path $Root "tools\write-update-baseline.js") $UnpackedRoot $IncrementalBaselinePath
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $IncrementalBaselinePath)) {
    throw "Incremental runtime baseline generation failed."
  }

  Write-Host "Installer build complete: $InstallerOutput"
  Write-Host "Incremental baseline: $IncrementalBaselinePath"
} finally {
  if (Test-Path -LiteralPath $Resources) { Remove-Item -LiteralPath $Resources -Recurse -Force }
}

