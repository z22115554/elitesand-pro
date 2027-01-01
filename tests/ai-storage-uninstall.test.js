'use strict';
// Uninstall: static guards over the WHOLE of electron/installer.nsh (comments
// stripped), plus the app-side folder list the purge script reads. The
// deletion itself is tested in uninstall-purge.test.js; the small NSIS logic
// that remains is executed in ai-storage-uninstall-behaviour.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const storage = require('../electron/ai-storage');
const m = require('../electron/ai-storage-maintenance');

const nsh = fs.readFileSync(path.join(__dirname, '..', 'electron', 'installer.nsh'), 'utf8');
const executable = nsh.split(/\r?\n/).map((line) => line.replace(/^\s*;.*$/, '').replace(/\s;\s.*$/, '')).join('\n');

test('contract comment states the rule precisely', () => {
  assert.ok(nsh.includes('DATA-SAFETY CONTRACT'));
  assert.ok(nsh.includes('Installer, update and reinstall flows must never delete'));
  assert.ok(nsh.includes('Uninstall deletes data ONLY when the user explicitly chooses it on the'));
  assert.ok(nsh.includes('All of that deletion is performed by the validated, unit-tested script'));
});

test('whole script: NSIS never deletes data itself', () => {
  assert.ok(!/RMDir\s+\/r/i.test(executable), 'no recursive delete anywhere in the file');
  // The data-choice block itself deletes nothing and reads no path from a file.
  const block = executable.slice(executable.indexOf('Var EsDataChoice'), executable.indexOf('!endif', executable.indexOf('Var EsDataChoice')));
  assert.ok(block.length > 500);
  // The only deletion: the uninstaller's own result file from GetTempFileName.
  assert.deepEqual([...block.matchAll(/^\s*(RMDir|Delete|Rename)\b.*$/gim)].map((x) => x[0].trim()), ['Delete "$R2"']);
  assert.match(block, /GetTempFileName \$R2/);
  assert.deepEqual([...block.matchAll(/FileOpen \S+ "([^"]+)"/g)].map((x) => x[1]), ['$R2'], 'only the result file is read');
  // Lines read from it are only ever shown in messages.
  for (const reg of ['$R5', '$R6', '$R7', '$R8']) {
    const uses = [...block.matchAll(new RegExp(`^.*\\${reg}.*$`, 'gm'))].map((x) => x[0].trim());
    assert.ok(uses.every((u) => /^(StrCpy|Push|Pop|FileReadUTF16LE|StrCmp|MessageBox)\b/.test(u)), `${reg}: ${uses.join(' / ')}`);
    assert.ok(!uses.some((u) => /^(Delete|RMDir|Rename|nsExec|Exec)/.test(u)));
  }
  for (const forbidden of ['EsRemoveAllData', 'EsCleanupDeleteAll', 'deleteAppData', '--delete-app-data']) assert.ok(!executable.includes(forbidden), forbidden);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.notEqual(pkg.build.nsis.deleteAppDataOnUninstall, true);
});

test('purge is launched only from the real-uninstall, non-silent branch, with a fixed command', () => {
  const macro = executable.slice(executable.indexOf('!macro customUnInstall'), executable.indexOf('!macroend', executable.indexOf('!macro customUnInstall')));
  // Inside the real-uninstall branch (other cleanup may share that branch).
  const branch = macro.slice(macro.indexOf('${IfNot} ${isUpdated}'), macro.indexOf('${EndIf}', macro.indexOf('${IfNot} ${isUpdated}')));
  assert.ok(branch.includes('Call un.EsDataRemove'));
  assert.equal((executable.match(/Call un\.EsDataRemove/g) || []).length, 1, 'called from nowhere else');
  // The only other launches in the file are the installer's media-preserving robocopy (copy and verify, never delete).
  const execs = [...executable.matchAll(/nsExec::Exec\S*\s+'([^']+)'/g)].map((x) => x[1]).filter((cmd) => !cmd.startsWith('"$SYSDIR\\robocopy.exe"'));
  for (const cmd of [...executable.matchAll(/nsExec::Exec\S*\s+'([^']+)'/g)].map((x) => x[1])) assert.ok(!/\/(MIR|PURGE|MOV|MOVE)\b/i.test(cmd), cmd);
  assert.deepEqual(execs, ['"$INSTDIR\\resources\\tools\\updater-node.exe" "$INSTDIR\\resources\\tools\\uninstall-purge.js" $R1']);
  for (const name of ['INSTALL', 'APPDATA', 'TEMP', 'RESULT', 'PROTECT']) assert.ok(executable.includes(`SetEnvironmentVariable(t "ELITESAND_PURGE_${name}"`), name);
  assert.equal((executable.match(/\bExecWait\b|\bExecShell\b|^\s*Exec\s/gm) || []).length, 0, 'no other launcher');
  const remove = executable.slice(executable.indexOf('Function un.EsDataRemove'), executable.indexOf('FunctionEnd', executable.indexOf('Function un.EsDataRemove')));
  assert.ok(remove.indexOf('IfSilent EsDataDone') < remove.indexOf('nsExec::Exec'), 'silent never reaches the launch');
  const pre = executable.slice(executable.indexOf('Function un.EsDataChoicePre'), executable.indexOf('FunctionEnd', executable.indexOf('Function un.EsDataChoicePre')));
  assert.ok(pre.includes('StrCpy $EsDataChoice "0"') && /StrCmp \$EsDataIsUpdate "1" 0 \+2\s*\n\s*Abort/.test(pre) && !pre.includes('${isUpdated}') && /IfSilent 0 \+2\s*\n\s*Abort/.test(pre), 'page skipped on upgrade and silent; default keep');
  assert.ok(pre.includes('${NSD_Check} $EsDataRadioKeep'), 'keep is pre-selected');
  const leave = executable.slice(executable.indexOf('Function un.EsDataChoiceLeave'), executable.indexOf('FunctionEnd', executable.indexOf('Function un.EsDataChoiceLeave')));
  assert.match(leave, /MessageBox MB_YESNO\|MB_ICONEXCLAMATION\|MB_DEFBUTTON2 "\$\(EsDataAllConfirm\)" \/SD IDNO IDYES \+2\s*\n\s*Abort\s*\n\s*StrCpy \$EsDataChoice "2"/, 'all data needs a second Yes, default No');
  assert.ok(executable.includes('UninstPage custom un.EsDataChoicePre un.EsDataChoiceLeave'));
});

test('six languages for the page and both confirmations', () => {
  for (const key of ['EsDataTitle', 'EsDataSubtitle', 'EsDataKeep', 'EsDataAi', 'EsDataAll', 'EsDataAllConfirm', 'EsDataKeptAt', 'EsDataSongsAt', 'EsDataForeignKept', 'EsDataSomeSkipped', 'EsDataNoRuntime', 'EsDataMediaMissing']) {
    for (const lang of ['1033', '1028', '1041', '1042', '2052', '3082']) assert.match(nsh, new RegExp(`LangString ${key} ${lang} "[^"]+"`), `${key} ${lang}`);
  }
  assert.ok(nsh.includes('LangString EsDataAllConfirm 1028 "確定要刪除所有歌曲、歌詞和設定嗎？刪除後無法復原。如果只是要重新安裝來排除問題，建議保留資料。"'));
  assert.ok(nsh.includes('LangString EsDataKeep 1028 "保留所有資料"') && nsh.includes('LangString EsDataAll 1028 "刪除所有資料（歌曲、歌詞、設定）"'));
  assert.ok(nsh.includes('LangString EsDataForeignKept 1028 "你自己選的歌曲資料夾裡還有其他檔案，沒有刪除："'));
  assert.ok(nsh.includes('LangString EsDataMediaMissing 1028 "歌曲資料夾所在的硬碟沒有接上，那裡的歌曲沒有刪除："'));
  assert.ok(!/\p{Extended_Pictographic}/u.test(nsh));
});

test('the purge script ships as a plain tools file next to the bundled Node runtime', () => {
  const build = fs.readFileSync(path.join(__dirname, '..', 'tools', 'build-installer.ps1'), 'utf8');
  assert.ok(build.includes('Copy-Item -LiteralPath (Join-Path $Root "electron\\uninstall-purge.js") -Destination (Join-Path $Resources "tools\\uninstall-purge.js") -Force'));
  assert.ok(build.includes('"tools\\uninstall-purge.js"'), 'required in the installer output');
  const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'uninstall-purge.js'), 'utf8');
  const requires = [...src.matchAll(/require\('([^']+)'\)/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(requires)].sort(), ['fs', 'path'], 'plain Node only (cannot read app.asar)');
});

// ── App side: the AI folder list the purge script also reads ──────────────
function decode(file) {
  const bytes = fs.readFileSync(file);
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xfe], 'UTF-16LE byte-order mark');
  const text = bytes.subarray(2).toString('utf16le');
  return text.split('\r\n').filter(Boolean);
}
async function setup(t) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-歌單-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data'), parent = path.join(root, '外接 硬碟');
  for (const d of [data, parent]) await fsp.mkdir(d, { recursive: true });
  await fsp.mkdir(path.join(data, 'ai-runtime'));
  await fsp.writeFile(path.join(data, 'ai-runtime', 'x.bin'), 'x');
  await fsp.writeFile(path.join(data, '.session-marker'), '{"clean":true}');
  return { root, data, parent, list: path.join(data, storage.FOLDER_LIST) };
}
const opts = { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) };

test('folder list: written on move (also while copying), restore, stop tracking; Chinese paths survive', async (t) => {
  const f = await setup(t);
  m.queue(f.data, f.data, { action: 'move', parent: f.parent });
  let seenDuringCopy = null;
  const moved = await m.executePending(f.data, f.data, '/nowhere', { ...opts, onProgress: (p) => { if (p.step === 'copy' && !seenDuringCopy) seenDuringCopy = decode(f.list); } });
  assert.ok(moved.ok);
  assert.deepEqual(seenDuringCopy, [moved.directory]);
  assert.deepEqual(decode(f.list), [moved.directory]);
  await m.apply(f.data, moved.directory, '/nowhere', { action: 'restore', source: moved.directory, backup: f.data }, opts);
  assert.deepEqual(decode(f.list), [moved.directory]);
  await fsp.rm(moved.directory, { recursive: true });
  m.forgetBackup(f.data);
  assert.deepEqual(decode(f.list), []);
});

test('folder list: switching location and start-up sync', async (t) => {
  const f = await setup(t);
  const ext = path.join(f.parent, 'Elitesand-Pro-AI-abcdef012345');
  await fsp.mkdir(ext);
  await fsp.writeFile(path.join(ext, storage.ROOT_MARKER), '{}');
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: ext, known: [ext, path.join(f.parent, 'not-ours')] }));
  assert.equal(storage.syncFolderList(f.data), true);
  assert.deepEqual(decode(f.list), [ext]);
  assert.equal(storage.syncFolderList(f.data), false);
  storage.useDefaultLocation(f.data);
  assert.deepEqual(decode(f.list), [ext]);
  const shell = fs.readFileSync(path.join(__dirname, '..', 'electron', 'shell.js'), 'utf8');
  assert.ok(/if \(app\.isPackaged && processObject\.platform === 'win32'\) require\('\.\/ai-storage'\)\.syncFolderList\(dataDir/.test(shell));
});
