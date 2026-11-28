'use strict';
// The small NSIS logic that remains in the uninstaller (which branch runs,
// the launch command, how the exit code is reported), executed from the REAL
// electron/installer.nsh through tests/helpers/nsis-emulator.js, an
// approximation of NSIS (see its header). The page functions use nsDialogs
// macros and are only checked as text (ai-storage-uninstall.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, runUninstallMacro, VirtualFs } = require('./helpers/nsis-emulator');

const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'installer.nsh'), 'utf8');
const fns = load(src);
const INSTDIR = 'D:\\Elitesand Pro';
const vars = { INSTDIR, APPDATA: 'C:\\Users\\創作者\\AppData\\Roaming', TEMP: 'C:\\Users\\創作者\\AppData\\Local\\Temp', PROFILE: 'C:\\Users\\創作者', DOCUMENTS: 'C:\\Users\\創作者\\Documents', DESKTOP: 'C:\\Users\\創作者\\Desktop', MUSIC: 'C:\\Users\\創作者\\Music', PICTURES: 'C:\\Users\\創作者\\Pictures', VIDEOS: 'C:\\Users\\創作者\\Videos', LOCALAPPDATA: 'C:\\Users\\創作者\\AppData\\Local' };

function uninstall({ choice = '0', silent = false, isUpdated = false, runtime = true, exitCode = '0', result = ['', '', '', ''] } = {}) {
  const v = new VirtualFs();
  if (runtime) {
    v.add(INSTDIR + '\\resources\\tools\\updater-node.exe', { file: true });
    v.add(INSTDIR + '\\resources\\tools\\uninstall-purge.js', { file: true });
  }
  const seen = [];
  const env = { regs: { EsDataChoice: choice, R0: 'callerR0', R3: 'callerR3', R8: 'callerR8' }, stack: [], vars, fs: v, log: [], handles: {}, silent, isUpdated,
    onExec: (cmd, envVars, e) => {
      seen.push(envVars);
      if (exitCode === 'error' || exitCode === 'timeout') return exitCode;
      // What the script writes into the result file the uninstaller created.
      e.fs.add(envVars.ELITESAND_PURGE_RESULT, { file: true, lines: result.map((l) => l + '\r\n') });
      return exitCode;
    } };
  runUninstallMacro(src, fns, env);
  return { env, seen, execs: env.log.filter((l) => l.startsWith('Exec ')), messages: env.log.filter((l) => l.startsWith('MessageBox')), deletes: env.log.filter((l) => l.startsWith('Delete ')) };
}
const NODE = `"${INSTDIR}\\resources\\tools\\updater-node.exe" "${INSTDIR}\\resources\\tools\\uninstall-purge.js"`;

test('keep (default): runs the read-only locate mode, one message with where the data and songs are', () => {
  const r = uninstall({ choice: '0', result: ['', '', '', 'F:\\歌\\Elitesand Pro Media'] });
  assert.deepEqual(r.execs, [`Exec ${NODE} locate`]);
  assert.deepEqual(r.messages, ['MessageBox MB_OK|MB_ICONINFORMATION <EsDataKeptAt> | C:\\Users\\創作者\\AppData\\Roaming\\Elitesand Pro | <EsDataSongsAt> | F:\\歌\\Elitesand Pro Media']);
  assert.deepEqual([r.env.regs.R0, r.env.regs.R3, r.env.regs.R8, r.env.stack.length], ['callerR0', 'callerR3', 'callerR8', 0]);
  assert.equal(uninstall({ choice: '0' }).messages[0], 'MessageBox MB_OK|MB_ICONINFORMATION <EsDataKeptAt> | C:\\Users\\創作者\\AppData\\Roaming\\Elitesand Pro');
  assert.equal(uninstall({ choice: '0', runtime: false }).messages[0], 'MessageBox MB_OK|MB_ICONINFORMATION <EsDataKeptAt> | C:\\Users\\創作者\\AppData\\Roaming\\Elitesand Pro', 'no runtime: still says where the data is');
});

test('AI only / all data: mode on the command line, every path through environment variables', () => {
  for (const [choice, mode] of [['1', 'ai'], ['2', 'all']]) {
    const r = uninstall({ choice });
    assert.deepEqual(r.execs, [`Exec ${NODE} ${mode}`]);
    const e = r.seen[0];
    assert.equal(e.ELITESAND_PURGE_INSTALL, INSTDIR);
    assert.equal(e.ELITESAND_PURGE_APPDATA, vars.APPDATA);
    assert.equal(e.ELITESAND_PURGE_TEMP, vars.TEMP);
    assert.match(e.ELITESAND_PURGE_RESULT, /^C:\\Users\\創作者\\AppData\\Local\\Temp\\nsa\d+\.tmp$/);
    assert.deepEqual(e.ELITESAND_PURGE_PROTECT.split('|'), ['C:\\Users\\創作者', 'C:\\Users\\創作者\\Documents', 'C:\\Users\\創作者\\Desktop', 'C:\\Users\\創作者\\Music', 'C:\\Users\\創作者\\Pictures', 'C:\\Users\\創作者\\Videos', vars.APPDATA, 'C:\\Users\\創作者\\AppData\\Local', vars.TEMP]);
    assert.deepEqual(r.messages, [], 'success: nothing more to say');
    assert.deepEqual(r.deletes, [`Delete ${e.ELITESAND_PURGE_RESULT}`], 'only its own result file');
    assert.equal(r.env.stack.length, 0);
  }
});

test('an install folder at a drive root reaches the script unchanged (no quoting involved)', () => {
  const saved = vars.INSTDIR;
  vars.INSTDIR = 'D:\\';
  try {
    const v = new VirtualFs().add('D:\\\\resources\\tools\\updater-node.exe', { file: true }).add('D:\\\\resources\\tools\\uninstall-purge.js', { file: true });
    const seen = [];
    const env = { regs: { EsDataChoice: '2' }, stack: [], vars, fs: v, log: [], handles: {}, onExec: (cmd, e) => { seen.push([cmd, e]); return '0'; } };
    runUninstallMacro(src, fns, env);
    assert.equal(seen[0][1].ELITESAND_PURGE_INSTALL, 'D:\\');
    assert.ok(seen[0][0].endsWith('uninstall-purge.js" all'), 'the command line carries no user path at its end');
  } finally { vars.INSTDIR = saved; }
});

test('results: kept own folder, disconnected drive, skipped items with the real log path', () => {
  const kept = uninstall({ choice: '2', exitCode: '2', result: ['', 'E:\\真正保留的 Elitesand Pro Media', '', ''] });
  assert.deepEqual(kept.messages, ['MessageBox MB_OK|MB_ICONINFORMATION <EsDataForeignKept> | E:\\真正保留的 Elitesand Pro Media']);
  const missing = uninstall({ choice: '2', exitCode: '16', result: ['', '', 'G:\\Elitesand Pro Media', ''] });
  assert.deepEqual(missing.messages, ['MessageBox MB_OK|MB_ICONINFORMATION <EsDataMediaMissing> | G:\\Elitesand Pro Media']);
  for (const code of ['1', '4', '8', '5']) {
    const r = uninstall({ choice: '2', exitCode: code, result: ['C:\\Temp\\Elitesand Pro uninstall 1-abc.txt', '', '', ''] });
    assert.deepEqual(r.messages, ['MessageBox MB_OK|MB_ICONEXCLAMATION <EsDataSomeSkipped> | C:\\Temp\\Elitesand Pro uninstall 1-abc.txt'], code);
  }
  assert.equal(uninstall({ choice: '2', exitCode: '19', result: ['L', 'K', 'M', ''] }).messages.length, 3);
});

test('runtime missing or not startable: nothing deleted, location shown', () => {
  for (const r of [uninstall({ choice: '2', runtime: false }), uninstall({ choice: '2', exitCode: 'error' }), uninstall({ choice: '1', exitCode: 'timeout' })]) {
    assert.ok(r.messages.length === 1 && r.messages[0].startsWith('MessageBox MB_OK|MB_ICONEXCLAMATION <EsDataNoRuntime> | C:\\Users'), JSON.stringify(r.messages));
  }
  assert.deepEqual(uninstall({ choice: '2', runtime: false }).execs, []);
});

test('silent uninstall and upgrades: nothing launched, nothing shown', () => {
  for (const r of [uninstall({ choice: '2', silent: true }), uninstall({ choice: '2', isUpdated: true })]) {
    assert.deepEqual([r.execs, r.messages], [[], []]);
  }
  assert.deepEqual(uninstall({ choice: '2', isUpdated: true }).env.calls || [], [], 'not even called on upgrade');
});
