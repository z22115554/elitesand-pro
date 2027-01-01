# SPDX-License-Identifier: MPL-2.0
# 安裝聲嶼人聲橋接的 OBS 外掛到「目前電腦的 OBS 外掛資料夾」，不需要系統管理員權限。
#   預設位置：C:\ProgramData\obs-studio\plugins\elitesand-vocal-bridge\（OBS 30 起支援；OBS 33 仍會載入）
#   可攜版 OBS：-PortableObs <OBS 資料夾>（裡面有 bin\64bit\obs64.exe 的那一層）
# 會先備份已存在的舊版本，並寫一份安裝清單，移除時只刪清單上的檔案。
param([string]$PortableObs = '')
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Name = 'elitesand-vocal-bridge'
$Src = Join-Path $Here "obs-plugin\$Name"
# Exit 2 and 3 also let the desktop guide distinguish a running OBS from a denied write.
function Fail($m, $code = 1) { Write-Host ''; Write-Host "【失敗】$m"; exit $code }

# 可攜版或使用者資料夾可能包含中括號；所有實體路徑都必須按原字串處理。
if (-not (Test-Path -LiteralPath (Join-Path $Src "bin\64bit\$Name.dll"))) {
    Fail "找不到要安裝的外掛（$Src\bin\64bit\$Name.dll）。請先執行 build-windows.cmd，再從 out 資料夾執行這個檔案。"
}
if (Get-Process -Name obs64 -ErrorAction SilentlyContinue) {
    Fail 'OBS 正在執行。請先完全關閉 OBS（包含系統匣圖示），再執行一次。' 2
}
# Electron may inherit a PSModulePath from a different PowerShell edition.
# Resolve the built-in hash command before touching any existing installation.
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1') -ErrorAction Stop
Get-Command -Name Get-FileHash -ErrorAction Stop | Out-Null
# 找 OBS 並檢查版本（只提示；找不到也可以裝，OBS 之後安裝一樣會載入）
$obsExe = $null
if ($PortableObs) {
    $obsExe = Join-Path $PortableObs 'bin\64bit\obs64.exe'
} else {
    foreach ($k in @('HKLM:\SOFTWARE\OBS Studio', 'HKLM:\SOFTWARE\WOW6432Node\OBS Studio')) {
        try { $d = (Get-ItemProperty -Path $k -ErrorAction Stop).'(default)'; if ($d) { $obsExe = Join-Path $d 'bin\64bit\obs64.exe'; break } } catch { }
    }
    if (-not $obsExe -or -not (Test-Path -LiteralPath $obsExe)) { $obsExe = Join-Path $env:ProgramFiles 'obs-studio\bin\64bit\obs64.exe' }
}
if (Test-Path -LiteralPath $obsExe) {
    $obsVer = (Get-Item -LiteralPath $obsExe).VersionInfo.ProductVersion
    Write-Host "找到 OBS：$obsExe（版本 $obsVer）"
    if ($obsVer -match '^(\d+)\.(\d+)') {
        $mj = [int]$Matches[1]; $mn = [int]$Matches[2]
        if ($mj -lt 31 -or ($mj -eq 31 -and $mn -lt 1)) {
            Write-Host '注意：這個外掛是以 OBS 31.1.1 編譯的，OBS 31.1 以前的版本沒有驗證過，可能無法載入。建議先把 OBS 更新到最新版。'
        } elseif ($mj -gt 33) {
            Write-Host '注意：這個 OBS 比外掛驗證過的範圍（到 33.0）新，可能不再載入舊位置的外掛；裝完請照說明確認有沒有載入。'
        }
    }
} else {
    Write-Host '找不到 OBS 的安裝位置（不影響安裝）。OBS 必須是 64 位元、從 obsproject.com 安裝的版本；'
    Write-Host '可攜版 OBS 請改用：powershell -NoProfile -ExecutionPolicy Bypass -File install-plugin.ps1 -PortableObs <OBS 資料夾>'
    Write-Host 'Steam 版 OBS 的位置不同，這個腳本沒有驗證過。'
}
if ($PortableObs) {
    if (-not (Test-Path -LiteralPath (Join-Path $PortableObs 'bin\64bit\obs64.exe'))) { Fail "這不是 OBS 資料夾（裡面要有 bin\64bit\obs64.exe）：$PortableObs" }
    $binDst = Join-Path $PortableObs 'obs-plugins\64bit'
    $dataDst = Join-Path $PortableObs "data\obs-plugins\$Name"
    $root = $dataDst
} else {
    $root = Join-Path $env:ProgramData "obs-studio\plugins\$Name"
    $binDst = Join-Path $root 'bin\64bit'
    $dataDst = Join-Path $root 'data'
}
Write-Host "安裝到：$root"
try {
    New-Item -ItemType Directory -Force -Path $binDst, $dataDst | Out-Null
    $probe = Join-Path $binDst ([IO.Path]::GetRandomFileName())
    [IO.File]::Open($probe, [IO.FileMode]::CreateNew).Dispose()
    Remove-Item -LiteralPath $probe
} catch {
    Fail "無法寫入 $binDst（$($_.Exception.Message)）。這台電腦的 ProgramData 權限被收緊了：請改用「以系統管理員身分執行」，或用 -PortableObs 安裝到可攜版 OBS。" 3
}
$manifest = Join-Path $dataDst 'install-manifest.txt'
if (Test-Path -LiteralPath (Join-Path $binDst "$Name.dll")) {
    $bak = "$root.bak-$(Get-Date -Format yyyyMMdd-HHmmss)"
    Write-Host "已有舊版本，先備份到：$bak"
    New-Item -ItemType Directory -Force -Path $bak | Out-Null
    Get-ChildItem -LiteralPath $binDst -File -Filter "$Name.*" | Copy-Item -Destination $bak
    if (Test-Path -LiteralPath $dataDst) { Copy-Item -Recurse -LiteralPath $dataDst -Destination (Join-Path $bak 'data') }
}
$files = @()
foreach ($f in Get-ChildItem -LiteralPath (Join-Path $Src 'bin\64bit') -File) {
    Copy-Item -LiteralPath $f.FullName -Destination $binDst -Force
    $files += (Join-Path $binDst $f.Name)
}
foreach ($f in Get-ChildItem -LiteralPath (Join-Path $Src 'data') -Recurse -File) {
    $rel = $f.FullName.Substring((Join-Path $Src 'data').Length + 1)
    $dst = Join-Path $dataDst $rel
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
    Copy-Item -LiteralPath $f.FullName -Destination $dst -Force
    $files += $dst
}
$lines = @("# 聲嶼人聲橋接外掛安裝清單 $(Get-Date)") + ($files | ForEach-Object {
    "$((Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLower())  $_" })
$lines + "manifest  $manifest" | Set-Content -LiteralPath $manifest -Encoding UTF8
Write-Host ''
Write-Host '完成。打開 OBS 後：'
Write-Host '  1. 說明 → 記錄檔 → 檢視目前的記錄檔，搜尋 elitesand-vocal-bridge，應看到 "plugin loaded"。'
Write-Host '  2. 來源清單按「＋」，應看到「聲嶼人聲（處理後，含自動備援）」。'
Write-Host '移除：執行 uninstall-plugin.cmd（移除前請先在 OBS 刪除「聲嶼人聲」來源）。'
