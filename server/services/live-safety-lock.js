// SPDX-License-Identifier: MPL-2.0
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { atomicWriteRaw } = require('./atomic-store-file');

const RECORD_VERSION = 1;
const RECORD_NAME = 'live-safety-lock.json';
const SESSION_SOURCES = new Set(['manual', 'obs', 'twitch']);

function readRecord(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { record: null, issue: null };
    return { record: null, issue: 'unreadable' };
  }

  let record;
  try {
    record = JSON.parse(raw);
  } catch {
    return { record: null, issue: 'invalid' };
  }
  if (Number.isInteger(record?.version) && record.version > RECORD_VERSION) {
    return { record: null, issue: 'newer-version' };
  }
  if (record?.version !== RECORD_VERSION
    || typeof record.manual !== 'boolean'
    || typeof record.held !== 'boolean'
    || (record.manual && !record.held)) {
    return { record: null, issue: 'invalid' };
  }
  return { record, issue: null };
}

function createLiveLock({
  profileDirectory,
  previousSessionWasActive = false,
  previousShutdownWasUnclean = false,
  previousShutdownWasClean = false,
  write = atomicWriteRaw,
}) {
  const file = path.join(profileDirectory, RECORD_NAME);
  const saved = readRecord(file);
  let manual = saved.record?.manual === true;
  let recoveryPending = saved.record?.held === true || previousSessionWasActive === true;
  let storageIssue = saved.issue;
  // An unclean idle restart has unknown status until a trusted observer or the
  // user confirms it. A previously observed live session still requires consent.
  const cleanIdle = previousShutdownWasClean && !previousShutdownWasUnclean && !recoveryPending && !storageIssue;
  let sessionActive = cleanIdle ? false : null;
  let source = null;
  const liveSources = new Set();
  let revision = randomUUID();
  let updateWork = new AbortController();
  let lastRecord = saved.record ? JSON.stringify(saved.record) : null;

  function canWriteAutomatically() {
    return storageIssue === null || storageIssue === 'write-failed';
  }

  function invalidate() {
    revision = randomUUID();
    updateWork.abort();
    updateWork = new AbortController();
  }

  function getStatus() {
    return Object.freeze({
      locked: sessionActive !== false || manual || recoveryPending || storageIssue !== null,
      sessionActive, source, manual, recoveryPending, storageIssue, revision,
    });
  }

  function persist(nextManual, nextRecovery) {
    if (storageIssue === 'newer-version') return false;
    const nextRecord = JSON.stringify({
      version: RECORD_VERSION,
      manual: nextManual,
      held: nextManual || nextRecovery || sessionActive === true,
    });
    if (nextRecord === lastRecord && storageIssue === null) return true;
    try {
      write(file, nextRecord, { mode: 0o600 });
      lastRecord = nextRecord;
      storageIssue = null;
      return true;
    } catch {
      storageIssue = 'write-failed';
      recoveryPending = true;
      invalidate();
      return false;
    }
  }

  function setSession(session) {
    const active = typeof session?.active === 'boolean' ? session.active : null;
    const nextSource = active !== null && SESSION_SOURCES.has(session.source) ? session.source : null;
    if (active === sessionActive && nextSource === source) return getStatus();
    if (active === null && sessionActive === true) recoveryPending = true;
    sessionActive = active;
    source = nextSource;
    invalidate();
    // Preserve bad/future records on read. Repair requires an explicit
    // confirmation and a verified stopped session.
    if (canWriteAutomatically() && (manual || recoveryPending || active === true || lastRecord !== null)) {
      persist(manual, recoveryPending);
    }
    return getStatus();
  }

  function observeSession(session) {
    if (session?.active === true) liveSources.add(SESSION_SOURCES.has(session.source) ? session.source : 'manual');
    else liveSources.clear();
    return setSession(session);
  }

  function reportOffline(observer) {
    liveSources.delete(observer);
    if (liveSources.size) return setSession({ active: true, source: [...liveSources].at(-1) });
    return setSession({ active: false, source: observer });
  }

  function reportUnknown(observer) {
    if (!liveSources.delete(observer)) return getStatus();
    recoveryPending = true;
    invalidate();
    if (canWriteAutomatically()) persist(manual, recoveryPending);
    if (liveSources.size) return setSession({ active: true, source: [...liveSources].at(-1) });
    return setSession(null);
  }

  function engageManual() {
    if (manual && storageIssue === null) return { ok: true, status: getStatus() };
    manual = true;
    invalidate();
    const ok = canWriteAutomatically() && persist(true, recoveryPending);
    return { ok, status: getStatus() };
  }

  function confirmUnlock(expectedRevision) {
    if (expectedRevision !== revision || sessionActive === true) {
      return { ok: false, status: getStatus() };
    }
    if (!getStatus().locked) return { ok: true, status: getStatus() };
    if (!persist(false, false)) return { ok: false, status: getStatus() };
    sessionActive = false;
    source = 'manual';
    manual = false;
    recoveryPending = false;
    invalidate();
    return { ok: true, status: getStatus() };
  }

  function captureUpdatePermit() {
    return getStatus().locked ? null : revision;
  }

  function isUpdatePermitCurrent(permit) {
    return permit === revision && !getStatus().locked;
  }

  return {
    getStatus, observeSession, reportOffline, reportUnknown, engageManual, confirmUnlock,
    captureUpdatePermit, isUpdatePermitCurrent,
    updateSignal: (permit) => isUpdatePermitCurrent(permit) ? updateWork.signal : AbortSignal.abort(),
  };
}

module.exports = { createLiveLock, RECORD_NAME };
