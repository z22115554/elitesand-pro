// SPDX-License-Identifier: MPL-2.0
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { atomicWriteRaw } = require('../server/services/atomic-store-file');
const { createLiveLock } = require('../server/services/live-safety-lock');

const stopped = { active: false };

function setup(t) {
  const profileDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-m1-lock-'));
  t.after(() => fs.rmSync(profileDirectory, { recursive: true, force: true }));
  return {
    profileDirectory,
    file: path.join(profileDirectory, 'live-safety-lock.json'),
    open: (options) => createLiveLock({ profileDirectory, ...options }),
  };
}

function unlock(lock) {
  return lock.confirmUnlock(lock.getStatus().revision);
}

test('a fresh profile blocks unknown session state until trusted observation or explicit confirmation', (t) => {
  const { open, file } = setup(t);
  const lock = open();
  assert.equal(lock.getStatus().locked, true);
  assert.equal(lock.getStatus().sessionActive, null);
  assert.equal(lock.captureUpdatePermit(), null);
  assert.equal(fs.existsSync(file), false);
  assert.equal(unlock(lock).status.locked, false);
  assert.equal(fs.existsSync(file), true);
});

test('a clean inactive startup and an offline observer disconnect leave updates available', (t) => {
  const { open } = setup(t);
  const lock = open({ previousShutdownWasClean: true });
  assert.equal(lock.getStatus().locked, false);
  lock.reportOffline('obs');
  const permit = lock.captureUpdatePermit();
  assert.equal(lock.reportUnknown('obs').locked, false);
  assert.equal(lock.isUpdatePermitCurrent(permit), true);
  assert.equal(open({ previousShutdownWasClean: true, previousSessionWasActive: true }).getStatus().locked, true);
  assert.equal(open({ previousShutdownWasClean: true, previousShutdownWasUnclean: true }).getStatus().locked, true);
});

test('each supported session source keeps the lock active and stops only when known inactive', (t) => {
  const lock = setup(t).open();
  for (const source of ['manual', 'obs', 'twitch']) {
    assert.equal(lock.observeSession({ active: true, source }).source, source);
    assert.equal(lock.getStatus().locked, true);
    assert.equal(unlock(lock).ok, false);
    assert.equal(lock.observeSession(stopped).locked, false);
  }
});

test('manual lock survives restart, a detector reporting offline and session reset', (t) => {
  const { open, file } = setup(t);
  const before = open();
  before.observeSession(stopped);
  assert.equal(before.engageManual().ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, manual: true, held: true });
  const after = open();
  assert.equal(after.getStatus().manual, true);
  assert.equal(after.observeSession(stopped).locked, true);
  assert.equal(unlock(after).status.locked, false);
  assert.equal(open().observeSession(stopped).locked, false);
});

test('the pre-cleanup active session keeps recovery locked when the setlist clears after 24h', (t) => {
  const { open } = setup(t);
  const after = open({ previousSessionWasActive: true });
  // The existing setlist restoration has already downgraded its stale state.
  assert.equal(after.observeSession(stopped).recoveryPending, true);
  assert.equal(open().observeSession(stopped).locked, true);
  assert.equal(unlock(after).status.locked, false);
});

test('settled in-memory live state is written so an abrupt restart cannot clear it', (t) => {
  const { open } = setup(t);
  open().observeSession({ active: true, source: 'obs' });
  const after = open();
  assert.equal(after.observeSession(stopped).locked, true);
  assert.equal(after.getStatus().recoveryPending, true);
});

test('a lock written by an isolated Node process survives termination of that process', { timeout: 5000 }, async (t) => {
  const { open, profileDirectory } = setup(t);
  const script = `
    const { createLiveLock } = require(${JSON.stringify(require.resolve('../server/services/live-safety-lock'))});
    const lock = createLiveLock({ profileDirectory: process.argv[1] });
    lock.observeSession({ active: true, source: 'obs' });
    process.send(lock.getStatus());
    process.on('message', () => {});
  `;
  const child = spawn(process.execPath, ['-e', script, profileDirectory], {
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const exited = once(child, 'exit');
  const [status] = await Promise.race([once(child, 'message'), exited.then(() => {
    throw new Error('Test child exited before reporting the saved lock');
  })]);
  assert.equal(status.locked, true);
  assert.equal(status.storageIssue, null);
  assert.equal(child.kill('SIGKILL'), true);
  await exited;
  assert.equal(open().observeSession(stopped).recoveryPending, true);
});

test('an unclean idle shutdown protects unknown status until a detector confirms offline', (t) => {
  const { open } = setup(t);
  const after = open({ previousShutdownWasUnclean: true });
  assert.equal(after.captureUpdatePermit(), null);
  assert.equal(after.reportOffline('obs').locked, false);
  assert.ok(after.captureUpdatePermit());
});

test('losing the known live session does not turn a later offline sample into consent', (t) => {
  const lock = setup(t).open();
  lock.observeSession({ active: true, source: 'twitch' });
  const uncertain = lock.observeSession(null);
  assert.equal(uncertain.recoveryPending, true);
  assert.equal(lock.confirmUnlock(uncertain.revision - 1).ok, false);
  assert.equal(lock.observeSession(stopped).locked, true);
  assert.equal(unlock(lock).status.locked, false);
});

test('a delayed confirmation cannot undo a manual lock or a new live session', (t) => {
  const lock = setup(t).open();
  const offline = lock.observeSession(stopped);
  lock.engageManual();
  assert.equal(lock.confirmUnlock(offline.revision).ok, false);
  const armed = lock.getStatus();
  lock.observeSession({ active: true, source: 'obs' });
  assert.equal(lock.confirmUnlock(armed.revision).ok, false);
  assert.equal(lock.getStatus().manual, true);
});

test('a disk error leaves the lock closed and explicit unlock needs a successful write', (t) => {
  const { open, file } = setup(t);
  let failing = false;
  const lock = open({
    write(...args) {
      if (failing) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
      atomicWriteRaw(...args);
    },
  });
  lock.observeSession(stopped);
  lock.engageManual();
  failing = true;
  assert.equal(unlock(lock).ok, false);
  assert.equal(lock.getStatus().locked, true);
  assert.equal(lock.getStatus().storageIssue, 'write-failed');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).held, true);
  failing = false;
  assert.equal(unlock(lock).status.locked, false);
});

test('invalid records require explicit repair and future records are preserved byte for byte', (t) => {
  const { open, file } = setup(t);
  fs.writeFileSync(file, '{broken');
  const invalid = open();
  assert.equal(invalid.observeSession(stopped).locked, true);
  assert.equal(invalid.engageManual().ok, false);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
  assert.equal(unlock(invalid).status.locked, false);
  invalid.observeSession({ active: true, source: 'obs' });
  assert.equal(open().observeSession(stopped).locked, true);

  const futureBytes = '{"version":2,"manual":true,"held":true}';
  fs.writeFileSync(file, futureBytes);
  const future = open();
  assert.equal(future.observeSession(stopped).storageIssue, 'newer-version');
  assert.equal(future.engageManual().ok, false);
  assert.equal(unlock(future).ok, false);
  assert.equal(fs.readFileSync(file, 'utf8'), futureBytes);
});

test('duplicate observations leave the permit valid, and another controller cannot use it', (t) => {
  const { open } = setup(t);
  const lock = open();
  lock.observeSession(stopped);
  const permit = lock.captureUpdatePermit();
  lock.observeSession(stopped);
  assert.equal(lock.isUpdatePermitCurrent(permit), true);
  assert.equal(lock.isUpdatePermitCurrent(Object.freeze({})), false);
  const restarted = open();
  restarted.observeSession(stopped);
  assert.equal(restarted.isUpdatePermitCurrent(permit), false);
});

for (const [name, intervene] of [
  ['manual lock', (lock) => lock.engageManual()],
  ['new live session', (lock) => lock.observeSession({ active: true, source: 'obs' })],
  ['unknown status', (lock) => lock.observeSession(null)],
  ['live then offline before prepare ends', (lock) => {
    lock.observeSession({ active: true, source: 'twitch' });
    lock.observeSession(stopped);
  }],
]) {
  test(`100 update preparation interleavings refuse a stale permit: ${name}`, async (t) => {
    const { open } = setup(t);
    const lock = open();
    for (let sample = 0; sample < 100; sample++) {
      lock.observeSession(stopped);
      if (lock.getStatus().locked) assert.equal(unlock(lock).ok, true);
      const permit = lock.captureUpdatePermit();
      assert.ok(permit);
      let finishPrepare;
      const prepared = new Promise((resolve) => { finishPrepare = resolve; });
      const activated = prepared.then(() => lock.isUpdatePermitCurrent(permit));
      intervene(lock);
      finishPrepare();
      assert.equal(await activated, false);
    }
  });
}

test('an offline or disconnected observer does not clear a concurrent positive', (t) => {
  const lock = setup(t).open();
  lock.observeSession({ active: true, source: 'obs' });
  lock.observeSession({ active: true, source: 'twitch' });
  assert.equal(lock.reportOffline('twitch').sessionActive, true);
  assert.equal(lock.getStatus().source, 'obs');
  assert.equal(unlock(lock).ok, false);
  assert.equal(lock.reportUnknown('obs').sessionActive, null);
  assert.equal(lock.reportOffline('twitch').locked, true);
  assert.equal(unlock(lock).status.locked, false);
});

test('desktop confirmation requires a native affirmative decision and rechecks the revision', async (t) => {
  const { EventEmitter } = require('node:events');
  const { createLiveSafetyControl } = require('../electron/live-safety-control');
  const { attachLiveSafetyCoordinator } = require('../server/services/live-safety-coordinator');
  const lock = setup(t).open();
  const child = new EventEmitter();
  const parent = new EventEmitter();
  child.postMessage = (data) => parent.emit('message', { data });
  parent.postMessage = (message) => child.emit('message', message);
  attachLiveSafetyCoordinator(lock, parent);
  let response = 0;
  let startsDuringDialog = false;
  const control = createLiveSafetyControl({
    getChild: () => child, getLocale: () => 'zh-TW',
    showDialog: async () => {
      if (startsDuringDialog) lock.observeSession({ active: true, source: 'obs' });
      return { response };
    },
  });
  assert.equal((await control.manage()).locked, true);
  response = 1;
  assert.equal((await control.manage()).locked, false);
  assert.equal((await control.manage()).manual, true);
  startsDuringDialog = true;
  const blocked = await control.manage();
  assert.equal(blocked.locked, true);
  assert.equal(blocked.manual, true);
});

test('check again reconciles a missed Twitch offline event through the existing lock', async (t) => {
  const { EventEmitter } = require('node:events');
  const { createLiveSafetyControl } = require('../electron/live-safety-control');
  const { attachLiveSafetyCoordinator } = require('../server/services/live-safety-coordinator');
  const twitchRequests = require('../server/services/twitch-service/requests');
  const lock = setup(t).open();
  lock.observeSession({ active: true, source: 'twitch' });
  const child = new EventEmitter();
  const parent = new EventEmitter();
  child.postMessage = (data) => parent.emit('message', { data });
  parent.postMessage = (message) => child.emit('message', message);
  let payload = {};
  let newerOnline = false;
  const twitch = {
    ...twitchRequests,
    auth: { userId: '42' },
    streamOnline: true,
    async helix() {
      if (newerOnline) this.streamEventRevision = 1;
      return { ok: true, json: async () => payload };
    },
    stopRequestSession() { this.streamOnline = false; },
    onStreamOffline() { lock.reportOffline('twitch'); },
  };
  attachLiveSafetyCoordinator(lock, parent, null, () => twitch.refreshLiveState());
  const dialogs = [];
  const control = createLiveSafetyControl({
    getChild: () => child,
    getLocale: () => 'ja',
    showDialog: async (options) => { dialogs.push(options); return { response: 0 }; },
  });
  assert.equal((await control.manage()).locked, true, 'malformed Twitch response is not offline');
  payload = { data: [] };
  newerOnline = true;
  assert.equal((await control.manage()).locked, true, 'a newer stream event wins over the request');
  newerOnline = false;
  assert.equal((await control.manage()).locked, false, 'fresh Twitch offline report clears the stale active source');
  assert.deepEqual(dialogs.map(({ buttons }) => buttons), [['閉じる'], ['閉じる']]);
});
