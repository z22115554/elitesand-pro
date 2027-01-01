# SPDX-License-Identifier: MPL-2.0
# 移除聲嶼人聲橋接的 OBS 外掛：只刪安裝清單上的檔案，不碰 OBS 的其他設定。
#
# 移除之前會掃描 OBS 的場景集合檔：如果有麥克風還停在「待命」（外掛暫時把它的輸出軌道設成全部不勾，
# 原值記在「聲嶼人聲」來源裡），外掛移除後那支麥克風在直播與錄影裡會沒有聲音。
# 這時會明確警告，並提供「先備份場景集合檔，再把軌道還原成原值」（只改那支麥克風的軌道，其他內容一個字都不動）。
#
# 參數：
#   -Yes                不詢問（可自動化）：遇到待命中的麥克風一律「備份後還原軌道」，然後移除外掛
#   -KeepTracks         不還原軌道（只顯示警告與手動做法）
#   -RestoreTracksOnly  只還原軌道，不移除外掛（例如外掛被 OBS 的外掛管理員停用、或已經手動刪掉）
#   -PortableObs <資料夾>  可攜版 OBS（場景集合在 <資料夾>\config\obs-studio\basic\scenes）
#   -ScenesDir <資料夾>    直接指定場景集合資料夾（一般不需要）
# 結束代碼：0 完成或使用者取消；1 失敗；2 還有麥克風停在待命而且沒有還原（-KeepTracks 或選擇不還原）
param(
    [string]$PortableObs = '',
    [string]$ScenesDir = '',
    [switch]$Yes,
    [switch]$KeepTracks,
    [switch]$RestoreTracksOnly
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$Name = 'elitesand-vocal-bridge'
$SourceId = 'elitesand_vocal_bridge_source'
function Fail($m) { Write-Host ''; Write-Host "【失敗】$m"; exit 1 }

# ---------------------------------------------------------------- 場景集合檔：找出停在待命的麥克風

# 同時支援 ConvertFrom-Json 的物件與 JavaScriptSerializer 的字典
function Get-P($o, [string]$n) {
    if ($null -eq $o) { return $null }
    if ($o -is [System.Collections.IDictionary]) { if ($o.Contains($n)) { return $o[$n] } else { return $null } }
    $p = $o.PSObject.Properties[$n]
    if ($p) { return $p.Value }
    return $null
}

function Read-Json([string]$text) {
    try { return ($text | ConvertFrom-Json) } catch {
        # Windows PowerShell 5.1 的 ConvertFrom-Json 有約 2 MB 的長度上限：改用 .NET 的解析器
        Add-Type -AssemblyName System.Web.Extensions
        $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
        $ser.MaxJsonLength = [int]::MaxValue
        $ser.RecursionLimit = 1000
        return $ser.DeserializeObject($text)
    }
}

function Tracks-Text([long]$m) {
    $t = @()
    for ($i = 0; $i -lt 6; $i++) { if ($m -band (1 -shl $i)) { $t += ($i + 1) } }
    if ($t.Count -eq 0) { return "全部不勾（設定值 $m）" }
    return ('軌道 ' + ($t -join '、') + "（設定值 $m）")
}

# 回傳 @{ Source; Name; Uuid; Mixers }（一般來源與 6 個全域音訊裝置）
function Get-AllSources($doc) {
    $list = @()
    foreach ($s in @(Get-P $doc 'sources')) { if ($s) { $list += $s } }
    foreach ($k in 'DesktopAudioDevice1', 'DesktopAudioDevice2', 'AuxAudioDevice1', 'AuxAudioDevice2', 'AuxAudioDevice3', 'AuxAudioDevice4') {
        $s = Get-P $doc $k
        if ($s) { $list += $s }
    }
    return $list
}

function Find-Standby([string]$dir) {
    $found = @()
    if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { return $found }
    foreach ($f in Get-ChildItem -LiteralPath $dir -Filter '*.json' -File) {
        if ($f.Extension -ne '.json') { continue }
        try { $text = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8); $doc = Read-Json $text }
        catch { Write-Host "  （略過無法讀取的檔案：$($f.Name)）"; continue }
        $all = Get-AllSources $doc
        foreach ($v in $all) {
            if ((Get-P $v 'id') -ne $SourceId) { continue }
            $st = Get-P $v 'settings'
            $uuid = [string](Get-P $st 'saved_for_uuid')
            $saved = Get-P $st 'saved_mixers'
            if (-not $uuid -or $null -eq $saved -or [long]$saved -eq 0) { continue }
            foreach ($m in $all) {
                if ([string](Get-P $m 'uuid') -ne $uuid) { continue }
                $cur = Get-P $m 'mixers'
                if ($null -ne $cur -and [long]$cur -eq 0) {
                    $found += [pscustomobject]@{
                        File = $f.FullName; Collection = [string](Get-P $doc 'name'); Vocal = [string](Get-P $v 'name')
                        Mic = [string](Get-P $m 'name'); Uuid = $uuid; Saved = [long]$saved
                    }
                }
            }
        }
    }
    return $found
}

# 只改文字裡「uuid 為 $uuid 的那個物件」自己這一層的 "mixers" 數字，其他內容一個字元都不動。
function Set-MixersText([string]$text, [string]$uuid, [long]$value) {
    $pat = '(?<![\w_])"uuid"\s*:\s*"' + [regex]::Escape($uuid) + '"'
    $ms = [regex]::Matches($text, $pat)
    if ($ms.Count -ne 1) { throw "在檔案裡找到 $($ms.Count) 個 uuid $uuid（預期 1 個）" }
    $i = $ms[0].Index + $ms[0].Length
    $depth = 0
    $n = $text.Length
    while ($i -lt $n) {
        $c = $text[$i]
        if ($c -eq '"') {
            $j = $i + 1
            while ($j -lt $n -and $text[$j] -ne '"') { if ($text[$j] -eq '\') { $j++ }; $j++ }
            $key = $text.Substring($i + 1, $j - $i - 1)
            $k = $j + 1
            while ($k -lt $n -and [char]::IsWhiteSpace($text[$k])) { $k++ }
            if ($depth -eq 0 -and $key -eq 'mixers' -and $k -lt $n -and $text[$k] -eq ':') {
                $k++
                while ($k -lt $n -and [char]::IsWhiteSpace($text[$k])) { $k++ }
                $s = $k
                while ($k -lt $n -and ($text[$k] -match '[0-9\-]')) { $k++ }
                if ($k -eq $s) { throw 'mixers 後面不是數字' }
                return $text.Substring(0, $s) + [string]$value + $text.Substring($k)
            }
            $i = $j + 1
            continue
        }
        if ($c -eq '{' -or $c -eq '[') { $depth++ }
        elseif ($c -eq '}' -or $c -eq ']') { $depth--; if ($depth -lt 0) { break } }
        $i++
    }
    throw "找不到 uuid $uuid 那個來源的 mixers"
}

function Restore-Tracks($items) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $ok = $true
    foreach ($grp in ($items | Group-Object File)) {
        $file = $grp.Name
        try {
            $orig = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)
            $text = $orig
            foreach ($it in $grp.Group) { $text = Set-MixersText $text $it.Uuid $it.Saved }
            # 驗證：重新解析，該麥克風的軌道是原值、其他內容與原檔完全相同
            $a = Read-Json $orig
            $b = Read-Json $text
            foreach ($it in $grp.Group) {
                $m = Get-AllSources $b | Where-Object { [string](Get-P $_ 'uuid') -eq $it.Uuid } | Select-Object -First 1
                if (-not $m -or [long](Get-P $m 'mixers') -ne $it.Saved) { throw '還原後檢查失敗（軌道值不對）' }
                $m0 = Get-AllSources $a | Where-Object { [string](Get-P $_ 'uuid') -eq $it.Uuid } | Select-Object -First 1
                if ($m0 -is [System.Collections.IDictionary]) { $m0['mixers'] = $it.Saved } else { $m0.mixers = $it.Saved }
            }
            if ((ConvertTo-Json -InputObject $a -Depth 100 -Compress) -ne (ConvertTo-Json -InputObject $b -Depth 100 -Compress)) {
                throw '還原後檢查失敗（除了軌道以外有其他內容不同）'
            }
            $bak = "$file.elitesand-backup-$stamp"
            [System.IO.File]::WriteAllText($bak, $orig, (New-Object System.Text.UTF8Encoding $false))
            [System.IO.File]::WriteAllText($file, $text, (New-Object System.Text.UTF8Encoding $false))
            Write-Host "  已還原：$file"
            Write-Host "  備份在：$bak"
        } catch {
            $ok = $false
            Write-Host "  【沒有改動】$file：$($_.Exception.Message)"
        }
    }
    return $ok
}

# ---------------------------------------------------------------- 主流程

foreach ($p in 'obs64', 'obs32', 'obs') {
    if (Get-Process -Name $p -ErrorAction SilentlyContinue) { Fail 'OBS 正在執行。請先完全關閉 OBS（包含右下角系統匣的圖示），再執行一次。' }
}
if ($PortableObs) {
    $dataDst = Join-Path $PortableObs "data\obs-plugins\$Name"
    $root = $dataDst
    if (-not $ScenesDir) { $ScenesDir = Join-Path $PortableObs 'config\obs-studio\basic\scenes' }
} else {
    $root = Join-Path $env:ProgramData "obs-studio\plugins\$Name"
    $dataDst = Join-Path $root 'data'
    if (-not $ScenesDir -and $env:APPDATA) { $ScenesDir = Join-Path $env:APPDATA 'obs-studio\basic\scenes' }
}

Write-Host "檢查 OBS 場景集合：$ScenesDir"
$standby = @(Find-Standby $ScenesDir)
$leftStandby = $false
if ($standby.Count -gt 0) {
    Write-Host ''
    Write-Host '【注意】下面的麥克風還停在「待命」：輸出軌道目前全部不勾，原本的設定記在「聲嶼人聲」來源裡。'
    Write-Host '        直接移除外掛的話，這些麥克風在直播與錄影裡會沒有聲音。'
    foreach ($s in $standby) {
        Write-Host ("  場景集合「{0}」：麥克風「{1}」（由「{2}」待命），原本是 {3}" -f $s.Collection, $s.Mic, $s.Vocal, (Tracks-Text $s.Saved))
    }
    $doRestore = $false
    if ($KeepTracks) {
        $doRestore = $false
    } elseif ($Yes) {
        $doRestore = $true
    } else {
        Write-Host ''
        $ans = Read-Host '要先備份場景集合檔，再把這些麥克風的軌道還原成原本的設定嗎？（輸入 y 還原，n 不還原）'
        $doRestore = ($ans -eq 'y')
    }
    if ($doRestore) {
        if (-not (Restore-Tracks $standby)) {
            Fail '有檔案沒有還原成功（上面有原因，檔案沒有被改動），外掛沒有移除。可以改用 OBS 手動勾回軌道（見下面）後再執行一次。'
        }
        Write-Host '軌道已還原。只改了上面那些麥克風的「軌道」設定；濾鏡、音量、靜音等其他設定都沒有動。'
    } else {
        $leftStandby = $true
        Write-Host ''
        Write-Host '沒有還原。移除外掛後請在 OBS 手動勾回：「編輯」→「進階音訊屬性」→ 找到上面那支麥克風 → 把「軌道」勾回原本的設定。'
    }
} else {
    Write-Host '沒有停在待命的麥克風。'
}

if ($RestoreTracksOnly) {
    Write-Host '（只還原軌道，沒有移除外掛）'
    if ($leftStandby) { exit 2 }
    exit 0
}

if (-not $Yes) {
    $ans = Read-Host '確定要移除 OBS 外掛「聲嶼人聲」嗎？（輸入 y 繼續）'
    if ($ans -ne 'y') { Write-Host '已取消，沒有移除任何檔案。'; exit 0 }
}
$manifest = Join-Path $dataDst 'install-manifest.txt'
if (-not (Test-Path -LiteralPath $manifest)) { Fail "找不到安裝清單：$manifest（可能沒有用 install-plugin 安裝，或已經移除）。" }
$removed = 0
foreach ($line in Get-Content -LiteralPath $manifest -Encoding UTF8) {
    if ($line.StartsWith('#')) { continue }
    $path = ($line -split '  ', 2)[1]
    if ($path -and (Test-Path -LiteralPath $path -PathType Leaf)) { Remove-Item -LiteralPath $path -Force; $removed++ }
}
# 僅清理安裝程式建立、如今已空的目錄。可攜版 OBS 的執行檔目錄由其他外掛共用。
$dirs = @((Join-Path $dataDst 'locale'), $dataDst)
if (-not $PortableObs) { $dirs += @((Join-Path $root 'bin\64bit'), (Join-Path $root 'bin'), $root) }
foreach ($d in $dirs) {
    if ((Test-Path -LiteralPath $d -PathType Container) -and -not (Get-ChildItem -LiteralPath $d -Force)) {
        Remove-Item -LiteralPath $d -Force
    }
}
Write-Host "已移除 $removed 個檔案。"
Write-Host '場景裡的「聲嶼人聲」來源會顯示為無法使用的來源，可以在 OBS 裡直接刪除它。'
if ($leftStandby) { exit 2 }
exit 0
