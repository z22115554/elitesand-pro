// SPDX-License-Identifier: MPL-2.0
'use strict';

// 直播安全鎖已停用（2026-11-30）。這支測試描述停用後的行為：
// 鎖永遠不生效、舊紀錄不會把人鎖住、面板沒有相關控制項；
// 同一條通道上跟鎖無關的兩件事（面板當掉的復原、更新交接的許可）照舊。
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createLiveLock, RECORD_NAME } = require('../server/services/live-safety-lock');
const { REQUEST, RESPONSE, attachLiveSafetyCoordinator } = require('../server/services/live-safety-coordinator');
const { createLiveSafetyControl, requestLiveSafety } = require('../electron/live-safety-control');
const { readLiveSafetyHint } = require('../electron/live-safety-record');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function profile(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-lock-retired-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return { directory, file: path.join(directory, RECORD_NAME) };
}

test('the lock never engages, whatever the start-up state or the observed stream state', (t) => {
  const { directory } = profile(t);
  const startups = [
    {},
    { previousShutdownWasClean: true },
    { previousShutdownWasUnclean: true },
    { previousSessionWasActive: true },
    { previousSessionWasActive: true, previousShutdownWasUnclean: true },
  ];
  for (const options of startups) {
    const lock = createLiveLock({ profileDirectory: directory, ...options });
    assert.equal(lock.getStatus().locked, false, JSON.stringify(options));
    for (const source of ['manual', 'obs', 'twitch']) {
      assert.equal(lock.observeSession({ active: true, source }).locked, false);
      assert.equal(lock.reportUnknown(source).locked, false);
      assert.equal(lock.reportOffline(source).locked, false);
    }
    assert.equal(lock.observeSession(null).locked, false);
    const engaged = lock.engageManual();
    assert.equal(engaged.ok, true);
    assert.equal(engaged.status.locked, false);
    assert.equal(lock.confirmUnlock('anything').ok, true);
    assert.equal(lock.getStatus().locked, false);
  }
});

test('a record left on disk by the build that had the lock does not lock and is cleaned up', (t) => {
  const { directory, file } = profile(t);
  const leftovers = [
    JSON.stringify({ version: 1, manual: true, held: true }),
    JSON.stringify({ version: 1, manual: false, held: true }),
    JSON.stringify({ version: 99, manual: true, held: true }),
    '{ not json',
    '',
  ];
  for (const content of leftovers) {
    fs.writeFileSync(file, content);
    const lock = createLiveLock({ profileDirectory: directory, previousSessionWasActive: true });
    assert.equal(lock.getStatus().locked, false, content);
    assert.equal(lock.getStatus().storageIssue, null, content);
    assert.equal(fs.existsSync(file), false, 'the stale record is removed');
    // 外殼在伺服器啟動前讀的那一份提示也不再看這個檔案
    fs.writeFileSync(file, content);
    assert.deepEqual(readLiveSafetyHint(directory), { level: 'normal', record: 'none' });
  }
  // 沒有資料夾、刪不掉都不可以丟例外
  assert.doesNotThrow(() => createLiveLock({ profileDirectory: path.join(directory, 'missing', 'deeper') }));
  assert.doesNotThrow(() => createLiveLock());
  assert.doesNotThrow(() => createLiveLock({}));
});

test('nothing is written to the profile by the retired lock', (t) => {
  const { directory, file } = profile(t);
  const lock = createLiveLock({ profileDirectory: directory, previousSessionWasActive: true });
  lock.observeSession({ active: true, source: 'twitch' });
  lock.engageManual();
  lock.reportUnknown('twitch');
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(fs.readdirSync(directory), []);
});

test('the update permit is available from start-up and is not revoked by stream changes', (t) => {
  const { directory } = profile(t);
  const lock = createLiveLock({ profileDirectory: directory, previousShutdownWasUnclean: true });
  const permit = lock.captureUpdatePermit();
  assert.match(permit, /^[a-f0-9-]{36}$/);
  assert.equal(lock.isUpdatePermitCurrent(permit), true);
  lock.observeSession({ active: true, source: 'obs' });
  lock.observeSession({ active: true, source: 'obs' });
  lock.reportOffline('obs');
  assert.equal(lock.isUpdatePermitCurrent(permit), true);
  assert.equal(lock.updateSignal(permit).aborted, false);
  assert.equal(lock.getStatus().revision, permit);
  // 別的程序（別的 lock 物件）的許可不能拿來用
  const other = createLiveLock({ profileDirectory: directory });
  assert.equal(other.isUpdatePermitCurrent(permit), false);
  assert.equal(other.updateSignal(permit).aborted, true);
  assert.equal(lock.isUpdatePermitCurrent(undefined), false);
});

test('the desktop shell never holds an update: no dialog, no server round trip, a stable revision', async () => {
  let dialogs = 0;
  let asked = 0;
  const control = createLiveSafetyControl({
    getChild: () => { asked += 1; return null; },
    showDialog: async () => { dialogs += 1; return { response: 0 }; },
    getLocale: () => 'zh-TW',
  });
  const first = await control.confirmOffline();
  const second = await control.status();
  const third = await control.manage();
  for (const status of [first, second, third]) assert.equal(status.locked, false);
  assert.equal(first.revision, second.revision);
  assert.equal(typeof first.revision, 'string');
  assert.equal(dialogs, 0);
  assert.equal(asked, 0);
  // 伺服器沒回應時，鎖也不會因此「當作鎖著」
  assert.equal((await createLiveSafetyControl({}).confirmOffline()).locked, false);
});

test('the shell wires updates through the retired control and no longer exposes lock IPC', () => {
  const shell = read('electron/shell.js');
  const preload = read('electron/preload.js');
  assert.doesNotMatch(shell, /elitesand:live-safety-(status|manage)/);
  assert.doesNotMatch(preload, /liveSafetyStatus|manageLiveSafety|live-safety-(status|manage)/);
  // 面板當掉的復原還在
  assert.match(shell, /elitesand:confirm-renderer-recovery/);
  assert.match(preload, /confirmRendererRecovery\(\)/);
  assert.match(shell, /requestLiveSafety\(serverProcess, 'renderer-lost'\)/);
  // 安裝程式執行中的檢查還在
  assert.match(shell, /inspectInstallerMutex/);
});

test('the panel has no lock control and no stream preflight; the recovery notice stays', () => {
  const html = read('public/index.html');
  const script = read('public/js/app-live-safety.js');
  const css = read('public/css/panel.css');
  const i18n = read('public/js/i18n.js');
  assert.doesNotMatch(html, /live-safety-control|live-preflight/);
  assert.doesNotMatch(script, /live-safety-control|live-preflight|manageLiveSafety|liveSafetyStatus|setTimeout/);
  assert.doesNotMatch(css, /live-safety-control|live-preflight/);
  for (const key of ['locked', 'enable', 'preflight', 'record', 'review', 'armAfterReview', 'emergencyMute']) {
    assert.equal(i18n.includes(`'liveSafety.${key}'`), false, key);
  }
  assert.match(html, /id="renderer-recovery-confirm"/);
  assert.match(html, /<script src="\/js\/app-live-safety\.js"><\/script>/);
  assert.match(script, /window\.AppLiveSafety = Object\.freeze\(\{ showRecovery \}\)/);
  for (const key of ['recover', 'recovered', 'recoveryFailed']) {
    assert.equal(i18n.includes(`'liveSafety.${key}'`), true, key);
  }
  assert.match(css, /#renderer-recovery-confirm \{/);
});

test('the unreleased notes and NEW badges no longer advertise the lock or the preflight', () => {
  const notes = read('public/js/whats-new-data.js');
  const badges = read('public/js/new-badges.js');
  assert.doesNotMatch(notes, /live-safety|live-preflight|直播安全鎖|直播預檢/);
  assert.doesNotMatch(badges, /live-safety|live-preflight/);
});

test('panel-crash recovery still travels over the same channel with the lock retired', async (t) => {
  const { directory } = profile(t);
  const lock = createLiveLock({ profileDirectory: directory });
  const server = new EventEmitter();
  const shell = new EventEmitter();
  // 伺服器端：parentPort 收訊息、回訊息
  const parentPort = {
    on: (event, handler) => server.on(event, handler),
    postMessage: (message) => setImmediate(() => shell.emit('message', message)),
  };
  let paused = 0;
  let released = 0;
  const recovery = {
    pauseAfterRendererLoss: () => { paused += 1; return { paused: true }; },
    releaseRendererRecovery: () => { released += 1; return { released: true }; },
  };
  attachLiveSafetyCoordinator(lock, parentPort, recovery, async () => {});
  // 外殼端：child.postMessage 送到伺服器
  const child = {
    postMessage: (message) => setImmediate(() => server.emit('message', { data: message })),
    on: (event, handler) => shell.on(event, handler),
    once: (event, handler) => shell.once(event, handler),
    removeListener: (event, handler) => shell.removeListener(event, handler),
  };
  assert.equal((await requestLiveSafety(child, 'renderer-lost')).paused, true);
  assert.equal((await requestLiveSafety(child, 'renderer-release')).released, true);
  assert.equal(paused, 1);
  assert.equal(released, 1);
  const status = await requestLiveSafety(child, 'status');
  assert.equal(status.locked, false);
  assert.ok(REQUEST && RESPONSE);
});
