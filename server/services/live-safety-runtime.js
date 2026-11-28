// SPDX-License-Identifier: MPL-2.0
'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { atomicWriteRaw } = require('./atomic-store-file');

const BLOCKED = 'LIVE_SAFETY_LOCKED';
const MESSAGE = '直播安全鎖已啟用。確認下播並解除鎖定後再試。';
const INSTALLER_MUTEX = '.live-safety-installer-running';
let lock = null;
let handoff = null;

function setLiveSafetyLock(current) {
  lock = current;
}

function isLiveSafetyLocked() {
  return lock?.getStatus().locked === true;
}

function beginProtectedUpdate() {
  if (!lock) return { isCurrent: () => true };
  const permit = lock.captureUpdatePermit();
  if (!permit) return null;
  return { isCurrent: () => lock.isUpdatePermitCurrent(permit), signal: lock.updateSignal(permit), commitId: randomUUID() };
}

function registerUpdateHandoff(guard, workRoot) {
  if (guard?.commitId) handoff = { guard, workRoot };
}

function finishProtectedShutdown({ reason }) {
  if (!lock) return;
  const offline = !isLiveSafetyLocked();
  // A crashed/forced exit cannot authorize the detached updater: it must
  // see this final record after both host and server have exited.
  if (reason === 'parent-message' && offline && handoff?.guard.isCurrent()) {
    atomicWriteRaw(path.join(handoff.workRoot, 'live-safety-approved'), handoff.guard.commitId);
  }
}

module.exports = {
  BLOCKED, MESSAGE, INSTALLER_MUTEX, setLiveSafetyLock,
  isLiveSafetyLocked, beginProtectedUpdate, registerUpdateHandoff, finishProtectedShutdown,
};
