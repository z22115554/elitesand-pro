// SPDX-License-Identifier: MPL-2.0
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createLiveLock } = require('../server/services/live-safety-lock');
const { createStartupUpdateGate } = require('../electron/startup-update-gate');
const { assertLiveSafetyHandoff } = require('../server/services/app-updater-runner-v2');
const { beginProtectedUpdate, setLiveSafetyLock, registerUpdateHandoff, finishProtectedShutdown } = require('../server/services/live-safety-runtime');

// 直播安全鎖已停用，但這段交接保護照舊：更新器只有在程式「正常關閉」後才動手。
test('only a clean shutdown authorizes the detached updater, even with the lock retired', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-m1-handoff-'));
  t.after(() => { setLiveSafetyLock(null); fs.rmSync(directory, { recursive: true, force: true }); });
  const lock = createLiveLock({ profileDirectory: directory });
  setLiveSafetyLock(lock);

  // 不用先解鎖：一啟動就拿得到許可，直播狀態改變也不會撤銷它。
  const first = beginProtectedUpdate();
  assert.ok(first && /^[a-f0-9-]{36}$/.test(first.commitId));
  lock.observeSession({ active: true, source: 'obs' });
  lock.observeSession({ active: true, source: 'twitch' });
  assert.equal(first.isCurrent(), true);
  assert.equal(first.signal.aborted, false);

  registerUpdateHandoff(first, directory);
  const plan = { workRoot: directory, liveSafetyCommitId: first.commitId };
  // 程式還沒正常關閉（或當機、被強制結束）：沒有許可檔，更新器拒絕動手。
  assert.throws(() => assertLiveSafetyHandoff(plan), { code: 'ENOENT' });
  finishProtectedShutdown({ reason: 'crash' });
  assert.throws(() => assertLiveSafetyHandoff(plan), { code: 'ENOENT' });
  // 正常關閉：寫下許可，更新器放行；許可只對這一次更新有效。
  finishProtectedShutdown({ reason: 'parent-message' });
  assert.doesNotThrow(() => assertLiveSafetyHandoff(plan));
  assert.throws(() => assertLiveSafetyHandoff({ ...plan, liveSafetyCommitId: '00000000-0000-4000-8000-000000000000' }), /does not match/);
});

test('a held required update cannot apply and the same signed policy can run on a later startup', async () => {
  let allow = false;
  let accepted = 0;
  let shown = 0;
  const plan = { planId: 'signed-plan-001', urgency: 'required', delivery: 'incremental', targetVersion: '1.4.0' };
  const newGate = () => createStartupUpdateGate({
    allowApply: async () => allow,
    onRequiredSafetyHold: async (heldPlan) => { assert.equal(heldPlan, plan); shown++; },
    request: async ({ action }) => {
      if (action === 'check') return { ok: true, kind: 'plan', plan };
      accepted++;
      return { ok: true };
    },
    promptRequired: async () => 'open',
  });
  assert.equal((await newGate().run()).decision, 'required-live-safety-held');
  assert.equal(accepted, 0);
  assert.equal(shown, 1);
  allow = true;
  assert.equal((await newGate().run()).decision, 'accepted-required');
  assert.equal(accepted, 1);
});

test('a snoozed optional update is resolved before prompting for live safety', async () => {
  let checks = 0;
  const gate = createStartupUpdateGate({
    request: async () => ({ ok: true, kind: 'plan', plan: {
      planId: 'optional-delay-01', urgency: 'optional', delivery: 'incremental', targetVersion: '1.4.1',
    } }),
    allowApply: async () => { checks++; return false; },
    deferStore: { getDeferUntil: () => Date.now() + 60_000 },
  });
  assert.equal((await gate.run()).decision, 'deferred-target');
  assert.equal(checks, 0);
});

test('an external installer only checks for a currently running app', () => {
  const nsh = fs.readFileSync(path.join(__dirname, '../electron/installer.nsh'), 'utf8');
  const guard = nsh.match(/Function EsGuardRunningApp([\s\S]+?)FunctionEnd/)[1];
  assert.match(guard, /nsProcess::_FindProcess "Elitesand Pro\.exe"/);
  assert.doesNotMatch(guard, /FileRead|FileOpen|held-v1|offline-v1/);
  assert.equal((nsh.match(/LangString EsCloseBeforeSetup [0-9]+/g) || []).length, 5);
});

test('a safety lock engaged while accepting a required update still shows the reason before exit', async () => {
  const plan = { planId: 'signed-plan-002', urgency: 'required', delivery: 'incremental', targetVersion: '1.4.0' };
  const notices = [];
  const gate = createStartupUpdateGate({
    request: async ({ action }) => action === 'check'
      ? { ok: true, kind: 'plan', plan } : { ok: false, code: 'LIVE_SAFETY_LOCKED' },
    promptRequired: async () => 'open',
    onRequiredSafetyHold: async (heldPlan) => notices.push(heldPlan.targetVersion),
  });
  assert.equal((await gate.run()).decision, 'required-live-safety-held');
  assert.deepEqual(notices, ['1.4.0']);
});

test('a stale installer lock is removed, while a live handle remains blocking', (t) => {
  const { inspectInstallerMutex } = require('../electron/live-safety-control');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-m1-setup-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const marker = path.join(temp, 'setup.lock');
  assert.equal(inspectInstallerMutex(marker, fs), null);
  fs.writeFileSync(marker, '');
  assert.equal(inspectInstallerMutex(marker, fs), null);
  assert.equal(fs.existsSync(marker), false);
  const denied = () => { throw Object.assign(new Error('sharing violation'), { code: 'EPERM' }); };
  assert.equal(inspectInstallerMutex(marker, { unlinkSync: denied, openSync: denied }), 'busy');
  assert.equal(inspectInstallerMutex(marker, { unlinkSync: denied, openSync: () => 8, closeSync() {} }), 'stale');
});
