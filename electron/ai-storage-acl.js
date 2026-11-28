'use strict';

// AI storage holds programs (Python, DLLs) that this app executes, not just
// media. Before anything is run from a folder outside the user profile, the
// folder itself must be private to the current Windows account.
//
// What has to be guaranteed: no other account can write into OUR folder or
// substitute a different folder at the same path.
//
//  - Writing into it: the folder is CREATED with its private DACL in one
//    call ([IO.Directory]::CreateDirectory(path, DirectorySecurity), i.e.
//    CreateDirectoryW with a security descriptor): owner = current user,
//    allow entries only for that user, SYSTEM and Administrators, inheritance
//    from the parent switched off. There is no moment in which the folder
//    exists with the parent's (shared) permissions, so no other account can
//    open a handle to it and keep using that handle later. The name is
//    random (12 hex characters); if it already exists we refuse rather than
//    adopt it. Everything we download later inherits that DACL.
//  - Component folders: once per start we also check the top-level component
//    folders (ai-runtime, ai-models, align-runtime, section-runtime): not a
//    link, owned by this account / SYSTEM / Administrators, and no allow
//    entry for any other account. A folder planted by someone else would be
//    owned by them.
//  - Residual risk (documented, accepted): the check runs once per start, so
//    an administrator-level attacker, or an attacker acting within one
//    session after the start-up check, is not covered; neither are files
//    below the top-level component folders (they inherit our DACL and other
//    accounts cannot create them without write access we never grant).
//  - Substituting it: whoever can rename/delete entries in a parent folder
//    (for example "Authenticated Users: Modify" inherited below D:\) could
//    rename our folder away and create their own folder with the same name.
//    That folder would be owned by THEM; an ordinary account cannot make
//    another account the owner, and it cannot give itself a DACL that lists
//    only our account. So the owner + DACL check below, repeated once per
//    app start before anything is executed from the folder, detects a
//    renamed or replaced folder. The verdict is then cached for that start,
//    which bounds the remaining window to one session on a shared PC.
//  - Junctions/symlinks anywhere in the path are rejected, so the path that
//    is checked is the path that is used.
//
// Therefore the rights other accounts have on ANCESTOR folders (the drive
// root, an install folder) are deliberately not judged: they cannot defeat
// the per-start owner + DACL check, and judging them made the default D:\
// permissions disqualify every secondary drive.
//
// Fail-safe: anything other than an explicit "ok" from the script means the
// folder is not used. Accounts are compared by SID, never by localized name.
// The path travels in an environment variable, never inside script text.
//
// This could not be exercised against real Windows ACLs in CI; the script
// stays short so it can be reviewed, and the Node-side parsing and decisions
// are unit tested (tests/ai-storage-acl.test.js).
const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const VERDICT_PREFIX = 'ELITESAND-ACL';
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
function Verdict([string]$state, [string]$reason) { [Console]::Out.WriteLine('ELITESAND-ACL ' + $state + ' ' + $reason); exit 0 }
try {
  $p = $env:ELITESAND_AI_ACL_PATH
  $create = $env:ELITESAND_AI_ACL_CREATE -eq '1'
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
  $admins = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
  $trusted = @($user.Value, $system.Value, $admins.Value, 'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')
  $root = [IO.Path]::GetPathRoot($p)
  if (-not $root -or -not (Test-Path -LiteralPath $root)) { Verdict 'missing' 'drive' }
  $drive = [IO.DriveInfo]::new($root)
  if (-not $drive.IsReady) { Verdict 'missing' 'drive' }
  if ($drive.DriveType -ne [IO.DriveType]::Fixed -or $drive.DriveFormat -ne 'NTFS') { Verdict 'unsafe' 'drive-type' }
  if ($create) {
    if (Test-Path -LiteralPath $p) { Verdict 'unsafe' 'exists' }
    $new = [Security.AccessControl.DirectorySecurity]::new()
    $new.SetOwner($user)
    $new.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($user, $system, $admins)) {
      $new.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    }
    [void][IO.Directory]::CreateDirectory($p, $new)
  }
  if (-not (Test-Path -LiteralPath $p)) { Verdict 'missing' 'folder' }
  $item = Get-Item -LiteralPath $p -Force
  if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Verdict 'unsafe' 'link' }
  for ($parent = $item.Parent; $null -ne $parent; $parent = $parent.Parent) {
    if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { Verdict 'unsafe' 'link' }
  }
  if ($create -and @(Get-ChildItem -LiteralPath $p -Force).Count -ne 0) { Verdict 'unsafe' 'not-empty' }
  $acl = Get-Acl -LiteralPath $p
  if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $user.Value) { Verdict 'unsafe' 'owner' }
  if (-not $acl.AreAccessRulesProtected) { Verdict 'unsafe' 'inherited' }
  $own = $false
  foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -ne 'Allow') { continue }
    if ($trusted -notcontains $rule.IdentityReference.Value) { Verdict 'unsafe' 'shared' }
    $full = [Security.AccessControl.FileSystemRights]::FullControl
    $inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
    if ($rule.IdentityReference.Value -eq $user.Value -and ($rule.FileSystemRights -band $full) -eq $full -and ($rule.InheritanceFlags -band $inherit) -eq $inherit -and $rule.PropagationFlags -eq 'None') { $own = $true }
  }
  if (-not $own) { Verdict 'unsafe' 'own-rule' }
  foreach ($name in @('ai-runtime', 'ai-models', 'align-runtime', 'section-runtime')) {
    $sub = [IO.Path]::Combine($p, $name)
    if (-not (Test-Path -LiteralPath $sub)) { continue }
    $si = Get-Item -LiteralPath $sub -Force
    if (-not $si.PSIsContainer -or ($si.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Verdict 'unsafe' 'component-link' }
    $sa = Get-Acl -LiteralPath $sub
    if ($trusted -notcontains $sa.GetOwner([Security.Principal.SecurityIdentifier]).Value) { Verdict 'unsafe' 'component-owner' }
    foreach ($rule in $sa.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and $trusted -notcontains $rule.IdentityReference.Value) { Verdict 'unsafe' 'component-shared' }
    }
  }
  Verdict 'ok' 'verified'
} catch {
  [Console]::Out.WriteLine('ELITESAND-ACL error ' + $_.Exception.GetType().Name)
  exit 3
}
`;

// A verdict is one of:
//   ok        - verified private folder of this account
//   missing   - drive or folder not present (unplugged SSD, renamed folder)
//   unsafe    - the folder exists but is not private (a real verdict)
//   transient - could not decide (timeout, PowerShell blocked or failed);
//               must be retryable and never persisted as a verdict
const STATES = new Set(['ok', 'missing', 'unsafe']);
const REASON = /^[a-z][a-z-]{0,30}$/;

function parseVerdict(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const parts = lines[i].split(' ');
    if (parts.length !== 3 || parts[0] !== VERDICT_PREFIX) continue;
    if (parts[1] === 'error') return { state: 'transient', reason: 'powershell-error' };
    if (STATES.has(parts[1]) && REASON.test(parts[2])) return { state: parts[1], reason: parts[2] };
    return { state: 'transient', reason: 'no-verdict' };
  }
  return { state: 'transient', reason: 'no-verdict' };
}

function classifyFailure(error) {
  if (!error) return { state: 'transient', reason: 'no-verdict' };
  if (error.killed || error.signal || error.code === 'ETIMEDOUT') return { state: 'transient', reason: 'timeout' };
  if (typeof error.code === 'string') return { state: 'transient', reason: 'spawn' };
  return { state: 'transient', reason: 'powershell-error' };
}

function powershellPath(env = process.env) {
  return path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

// Asynchronous: never blocks the Electron main process.
function checkPrivateRoot(directory, {
  create = false, timeoutMs = 20000, platform = process.platform, env = process.env,
  execFileImpl = execFile, existsSync = fs.existsSync,
} = {}) {
  if (platform !== 'win32' || typeof directory !== 'string' || !/^[a-z]:\\/i.test(directory)) {
    return Promise.resolve({ state: 'unsafe', reason: 'not-local-drive' });
  }
  const powershell = powershellPath(env);
  if (!existsSync(powershell)) return Promise.resolve({ state: 'transient', reason: 'spawn' });
  return new Promise((resolve) => {
    try {
      execFileImpl(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], {
        env: { ...env, ELITESAND_AI_ACL_PATH: directory, ELITESAND_AI_ACL_CREATE: create ? '1' : '0' },
        windowsHide: true, timeout: timeoutMs, encoding: 'utf8', maxBuffer: 64 * 1024,
      }, (error, stdout) => {
        const verdict = parseVerdict(stdout);
        // A printed verdict wins over the exit status; otherwise classify why
        // there is none.
        if (verdict.reason !== 'no-verdict' && verdict.reason !== 'powershell-error') resolve(verdict);
        else if (error) resolve(classifyFailure(error));
        else resolve(verdict);
      });
    } catch (error) { resolve(classifyFailure(error)); }
  });
}

module.exports = { checkPrivateRoot, parseVerdict, classifyFailure, SCRIPT, VERDICT_PREFIX };
