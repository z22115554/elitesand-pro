# SPDX-License-Identifier: MPL-2.0
# 聲嶼人聲橋接：Windows 一鍵建置（OBS 外掛＋人聲引擎＋診斷工具）
#
# 只檢查與提示，不會自動安裝任何系統層級的東西。
# 外部下載只有 OBS 官方外掛範本的相依套件（OBS 原始碼、obs-deps、Qt），版本與 SHA-256 固定在
# ..\plugin\buildspec.json，由範本的 CMake 下載並驗證。
# 說明：同一個資料夾的 BUILD-WINDOWS.txt
#
# 用法：在檔案總管雙擊 build-windows.cmd；或在 PowerShell 執行
#   powershell -NoProfile -ExecutionPolicy Bypass -File build-windows.ps1 [-SkipEngine] [-SkipPlugin] [-Clean]

param(
    [switch]$SkipEngine,
    [switch]$SkipPlugin,
    [switch]$Clean
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Bridge = Split-Path -Parent $Here
$AudioEngine = Split-Path -Parent $Bridge
$PluginDir = Join-Path $Bridge 'plugin'
$EngineBuild = Join-Path $Here 'build-engine'
$Out = Join-Path $Here 'out'
$LogDir = Join-Path $Here 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Log = Join-Path $LogDir "build-$Stamp.txt"

function Say($msg) { Write-Host $msg; Add-Content -Path $Log -Value $msg -Encoding UTF8 }
function Step($n, $msg) { Say ''; Say "==== 步驟 $n：$msg ====" }
function Fail($what, $causes) {
    Say ''
    Say "【失敗】$what"
    if ($causes) {
        Say '常見原因與處理：'
        foreach ($c in $causes) { Say "  - $c" }
    }
    Say ''
    Say "完整紀錄：$Log"
    Say '回報問題時，請附上這個紀錄檔（不含任何密碼或個人資料）。'
    exit 1
}
function RunLogged($title, $exe, $argList, $causes) {
    # 用呼叫運算子（&）執行：參數裡的空白會被正確加上引號（Start-Process 不會）
    Say "執行：$exe $($argList -join ' ')"
    $part = Join-Path $LogDir "$Stamp-$title.txt"
    $writer = New-Object System.IO.StreamWriter($part, $false, (New-Object System.Text.UTF8Encoding($true)))
    $tail = New-Object System.Collections.Generic.Queue[string]
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'  # Windows PowerShell 5.1：外部程式寫到 stderr 不可以變成例外
    try {
        & $exe @argList 2>&1 | ForEach-Object {
            $line = "$_"
            Write-Host $line
            $writer.WriteLine($line)
            $tail.Enqueue($line)
            if ($tail.Count -gt 40) { [void]$tail.Dequeue() }
        }
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $old
        $writer.Close()
    }
    Add-Content -Path $Log -Value "（完整輸出：$part）" -Encoding UTF8
    if ($code -ne 0) {
        Say '---- 最後 40 行輸出 ----'
        foreach ($l in $tail) { Say $l }
        Fail "$title（結束碼 $code）" $causes
    }
}

Say "聲嶼人聲橋接 Windows 建置  $(Get-Date)"
Say "倉庫位置：$AudioEngine"

# ------------------------------------------------------------------
Step 1 '檢查電腦與資料夾'
if (-not [Environment]::Is64BitOperatingSystem) { Fail '需要 64 位元 Windows 10 或 11。' $null }
$build = [Environment]::OSVersion.Version.Build
Say "Windows 組建：$build"
if ($build -lt 19041) { Fail 'Windows 版本太舊（需要 Windows 10 2004 或更新）。' @('請先更新 Windows。') }
if ($Bridge -match '[^\x00-\x7F]' -or $Bridge -match ' ') {
    Fail "倉庫路徑含有中文、全形字或空白：$Bridge" @(
        'OBS 的建置工具不保證支援這類路徑。',
        '請把整個倉庫資料夾搬到例如 C:\src\Elitesand-Pro-src（只有英文、數字、沒有空白），再執行一次。')
}
if ($Bridge.Length -gt 70) {
    Say "注意：倉庫路徑有 $($Bridge.Length) 個字元，OBS 的建置資料夾很深，可能超過 Windows 的 260 字元路徑上限。"
    Say '      如果之後出現「路徑太長」或找不到檔案的錯誤，請把倉庫搬到較短的位置（例如 C:\src\esp）再執行。'
}
$drive = (Get-Item $Here).PSDrive
$freeGB = [math]::Round($drive.Free / 1GB, 1)
Say "磁碟 $($drive.Name): 可用 $freeGB GB"
if ($freeGB -lt 12) {
    Fail "磁碟空間不足（需要約 12 GB，目前 $freeGB GB）。" @('OBS 原始碼、相依套件與建置產物需要約 8–12 GB；清出空間後再執行。')
}

# ------------------------------------------------------------------
Step 2 '檢查 Visual Studio 2022（C++ 工具）'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vsHelp = @(
    '請安裝「Visual Studio 2022 Build Tools」（免費）：https://aka.ms/vs/17/release/vs_BuildTools.exe',
    '安裝畫面勾選工作負載「使用 C++ 的桌面開發」（Desktop development with C++）。',
    '右側「安裝詳細資料」確認有勾：MSVC v143 - VS 2022 C++ x64/x86 建置工具、Windows 11 SDK（10.0.22621 或更新）。',
    '已經裝了 Visual Studio 2022（Community 等版本）也可以，只要有上面兩個元件；用 Visual Studio Installer 的「修改」補勾。',
    '只有 Visual Studio 2026 不行：這個建置固定用 VS 2022 的產生器（OBS 官方範本的設定），兩個版本可以並存。')
if (-not (Test-Path $vswhere)) { Fail '找不到 Visual Studio Installer（vswhere.exe）。' $vsHelp }
$vsPath = & $vswhere -products '*' -version '[17.0,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -latest -property installationPath
if (-not $vsPath) {
    $other = & $vswhere -products '*' -property displayName
    if ($other) { Say "已安裝的 Visual Studio：$($other -join '、')" }
    Fail '找不到含 C++ 工具的 Visual Studio 2022（17.x）。' $vsHelp
}
$vsVer = & $vswhere -products '*' -version '[17.0,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -latest -property catalog_productDisplayVersion
Say "Visual Studio：$vsPath（$vsVer）"

# ------------------------------------------------------------------
Step 3 '檢查 CMake'
# 先找 PATH 上的 cmake，找不到再用 Visual Studio 附的（「使用 C++ 的桌面開發」預設會裝「適用於 Windows 的 C++ CMake 工具」）
$cmakeExe = $null
$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if ($cmake) { $cmakeExe = $cmake.Source }
if (-not $cmakeExe) {
    $vsCmake = Join-Path $vsPath 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
    if (Test-Path $vsCmake) { $cmakeExe = $vsCmake; Say "PATH 上沒有 cmake，改用 Visual Studio 附的：$vsCmake" }
}
if (-not $cmakeExe) {
    Fail '找不到 CMake。' @(
        '方法一：請到 https://cmake.org/download/ 下載「Windows x64 Installer」（3.28 或更新，建議 3.30.x），安裝時選「Add CMake to the system PATH for the current user」。',
        '方法二：用 Visual Studio Installer 的「修改」，在「使用 C++ 的桌面開發」右側勾選「適用於 Windows 的 C++ CMake 工具」。',
        '裝完要關掉這個視窗，再重新雙擊 build-windows.cmd。')
}
$verLine = (& $cmakeExe --version | Select-Object -First 1)
Say "CMake：$verLine（$cmakeExe）"
if ($verLine -match '(\d+)\.(\d+)\.(\d+)') {
    $cv = [version]"$($Matches[1]).$($Matches[2]).$($Matches[3])"
    if ($cv -lt [version]'3.28.0') {
        Fail "CMake 版本太舊（$cv，需要 3.28 或更新）。" @('請到 https://cmake.org/download/ 安裝新版（安裝時選加入 PATH），關掉這個視窗再重新執行。')
    }
} else {
    Fail '無法判斷 CMake 版本。' @('請確認輸入 cmake --version 會顯示版本號。')
}

# ------------------------------------------------------------------
Step 4 '檢查 Windows SDK'
# SDK 不一定裝在 C:\Program Files (x86)：先看登錄檔的 KitsRoot10（使用者可能裝到別的磁碟），找不到才用預設位置
$kitsRoot = $null
foreach ($k in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows Kits\Installed Roots', 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots')) {
    try { $v = (Get-ItemProperty -Path $k -Name KitsRoot10 -ErrorAction Stop).KitsRoot10; if ($v -and (Test-Path $v)) { $kitsRoot = $v; break } } catch { }
}
if (-not $kitsRoot) { $kitsRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10' }
$kits = Join-Path $kitsRoot 'Include'
$sdks = @()
if (Test-Path $kits) {
    $sdks = Get-ChildItem $kits -Directory | Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' } |
        ForEach-Object { [version]$_.Name } | Sort-Object
    $sdks = @($sdks)
}
if ($sdks.Count -eq 0) { Fail '找不到 Windows 10/11 SDK。' $vsHelp }
$best = $sdks[-1]
Say "Windows SDK：$($sdks -join '、')（使用 $best）"
if ($best -lt [version]'10.0.22621.0') { Fail "Windows SDK 太舊（最新是 $best，需要 10.0.22621 或更新）。" $vsHelp }

# ------------------------------------------------------------------
Step 5 '檢查 Git（可選）'
$git = Get-Command git -ErrorAction SilentlyContinue
if ($git) {
    Push-Location $AudioEngine
    try { $rev = (& git rev-parse --short HEAD 2>$null); Say "Git：$($git.Source)  目前版本 $rev" } catch { }
    Pop-Location
} else {
    Say '沒有 Git：不影響建置（只是紀錄裡不會有版本號）。需要的話：https://git-scm.com/download/win'
}

if ($Clean) {
    Step 6 '清除舊的建置（-Clean）'
    foreach ($d in @((Join-Path $PluginDir 'build_x64'), $EngineBuild, $Out)) {
        if (Test-Path $d) { Say "刪除 $d"; Remove-Item -Recurse -Force $d }
    }
    Say '（OBS 相依套件 plugin\.deps 保留；要重新下載請自己刪除那個資料夾）'
}

$genCauses = @(
    '網路連不到 github.com（公司或學校網路、防火牆）：換一個網路再試。',
    '下載到一半中斷或雜湊不符：刪除 native\audio-engine\obs-bridge\plugin\.deps 資料夾後重新執行。',
    '防毒軟體鎖住檔案：暫時把這個倉庫資料夾加入防毒排除，再重試。',
    'Windows SDK 或 C++ 工具不完整：用 Visual Studio Installer 的「修改」補勾（見步驟 3 的說明）。')

# ------------------------------------------------------------------
if (-not $SkipPlugin) {
    Step 7 'OBS 外掛：準備 OBS 相依套件並產生專案（第一次約 10–30 分鐘）'
    Say '第一次會下載 OBS 原始碼與官方相依套件（約 1–2 GB）並編譯 libobs，請耐心等候。'
    Push-Location $PluginDir
    try {
        RunLogged '外掛-設定' $cmakeExe @('--preset', 'windows-x64', "-DCMAKE_SYSTEM_VERSION=$best") $genCauses
        Step 8 'OBS 外掛：編譯'
        RunLogged '外掛-編譯' $cmakeExe @('--build', 'build_x64', '--config', 'RelWithDebInfo', '--parallel') @(
            '編譯錯誤：請把紀錄檔交給開發者（這部分在原作者的環境無法實測，最可能出問題）。')
    } finally { Pop-Location }
}

# ------------------------------------------------------------------
if (-not $SkipEngine) {
    Step 9 '人聲引擎與工具：產生專案並編譯'
    RunLogged '引擎-設定' $cmakeExe @('-S', $AudioEngine, '-B', $EngineBuild, '-G', 'Visual Studio 17 2022', '-A', 'x64',
        '-DBUILD_TESTING=OFF', "-DCMAKE_SYSTEM_VERSION=$best") $genCauses
    RunLogged '引擎-編譯' $cmakeExe @('--build', $EngineBuild, '--config', 'Release', '--parallel', '--target',
        'elitesand-vocal-engine', 'elitesand-vocal-check', 'elitesand-bridge-probe') @(
        'MSVC 編譯錯誤：引擎過去只在 MinGW 交叉編譯過，請把紀錄檔交給開發者。',
        '暫時替代：可以先用開發者另外提供、以 MinGW 交叉編譯的測試版引擎。')
}

# ------------------------------------------------------------------
Step 10 '整理產物'
if (Test-Path $Out) { Remove-Item -Recurse -Force $Out }
$pluginName = 'elitesand-vocal-bridge'
$pOut = Join-Path $Out "obs-plugin\$pluginName"
if (-not $SkipPlugin) {
    $dll = Get-ChildItem (Join-Path $PluginDir 'build_x64') -Recurse -Filter "$pluginName.dll" |
        Where-Object { $_.FullName -match 'RelWithDebInfo' } | Select-Object -First 1
    if (-not $dll) { Fail "編譯完成但找不到 $pluginName.dll。" @('請把紀錄檔交給開發者。') }
    New-Item -ItemType Directory -Force -Path (Join-Path $pOut 'bin\64bit') | Out-Null
    Copy-Item $dll.FullName (Join-Path $pOut 'bin\64bit')
    $pdb = Join-Path $dll.DirectoryName "$pluginName.pdb"
    if (Test-Path $pdb) { Copy-Item $pdb (Join-Path $pOut 'bin\64bit') }
    Copy-Item -Recurse (Join-Path $PluginDir 'data') (Join-Path $pOut 'data')
    Copy-Item (Join-Path $PluginDir 'LICENSE') (Join-Path $pOut 'LICENSE.txt')
}
if (-not $SkipEngine) {
    $eOut = Join-Path $Out 'engine'
    New-Item -ItemType Directory -Force -Path $eOut | Out-Null
    foreach ($exe in @('elitesand-vocal-engine.exe', 'elitesand-vocal-check.exe', 'elitesand-bridge-probe.exe')) {
        $f = Get-ChildItem $EngineBuild -Recurse -Filter $exe | Where-Object { $_.FullName -match '\\Release\\' } |
            Select-Object -First 1
        if (-not $f) { Fail "找不到 $exe。" @('請把紀錄檔交給開發者。') }
        Copy-Item $f.FullName $eOut
    }
}
foreach ($s in @('install-plugin.ps1', 'uninstall-plugin.ps1', 'install-plugin.cmd', 'uninstall-plugin.cmd',
                 'bridge-test-console.cmd', 'BUILD-WINDOWS.txt', 'REAL-MACHINE-TEST.txt',
                 'REAL-MACHINE-TEST-2.txt')) {
    $src = Join-Path $Here $s
    if (Test-Path $src) { Copy-Item $src $Out }
}
Copy-Item (Join-Path $Bridge 'tools\bridge-test-console.js') $Out
$sums = Get-ChildItem $Out -Recurse -File | Where-Object { $_.Extension -in '.dll', '.exe' } |
    ForEach-Object { "$((Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower())  $($_.FullName.Substring($Out.Length + 1))" }
$sums | Set-Content -Path (Join-Path $Out 'SHA256SUMS.txt') -Encoding UTF8
$sums | ForEach-Object { Say $_ }

Say ''
Say '==== 完成 ===='
Say "產物資料夾：$Out"
Say '下一步：'
Say '  1. 關掉 OBS。'
Say '  2. 雙擊 out\install-plugin.cmd（不需要系統管理員；會裝到 C:\ProgramData\obs-studio\plugins\）。'
Say '  3. 打開 OBS，照 REAL-MACHINE-TEST.txt 的步驟測試（第二輪真機測試照 REAL-MACHINE-TEST-2.txt）。'
Say "紀錄檔：$Log"
