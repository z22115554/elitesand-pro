// SPDX-License-Identifier: MPL-2.0
'use strict';

const { randomUUID } = require('node:crypto');
const { getCatalog } = require('./startup-update-i18n');
const { REQUEST, RESPONSE } = require('../server/services/live-safety-coordinator');
const UNAVAILABLE = Object.freeze({ locked: true, unavailable: true });

async function requestLiveSafety(child, action, revision) {
  if (!child?.postMessage) return UNAVAILABLE;
  const id = randomUUID();
  return new Promise((resolve) => {
    const finish = (status) => {
      clearTimeout(timeout);
      child.removeListener('message', onMessage);
      child.removeListener('exit', onExit);
      resolve(status);
    };
    const onMessage = (message) => {
      if (message?.type === RESPONSE && message.id === id) {
        finish(message.status ? { ...message.status, saved: message.ok === true } : UNAVAILABLE);
      }
    };
    const onExit = () => finish(UNAVAILABLE);
    const timeout = setTimeout(onExit, action === 'refresh-status' ? 3500 : 2500);
    child.on('message', onMessage);
    child.once('exit', onExit);
    try { child.postMessage({ type: REQUEST, id, action, revision }); }
    catch (_) { onExit(); }
  });
}

function createLiveSafetyControl({ getChild, showDialog, getLocale }) {
  const request = (action, revision) => requestLiveSafety(getChild(), action, revision);
  const status = () => request('status');
  const textForStatus = (text, current) => {
    if (current.unavailable) return text.liveSafetyUnavailable;
    if (current.sessionActive) return text.liveSafetyActive;
    if (current.storageIssue === 'newer-version') return text.liveSafetyNewerRecord;
    return text.liveSafetyConfirmDetail;
  };

  async function confirmOffline(current = null) {
    // Recheck Twitch when an update is about to run or the user is opening an
    // existing lock. A missed EventSub offline event can be corrected in place.
    if (!current || current.locked) {
      const refreshed = await request('refresh-status');
      current = refreshed.unavailable ? await status() : refreshed;
    }
    if (!current.locked) return current;
    const allowed = !current.unavailable && current.sessionActive !== true && current.storageIssue !== 'newer-version';
    const text = getCatalog(getLocale());
    const title = text.liveSafetyTitle;
    const response = await showDialog({
      type: 'warning', title, message: title, detail: textForStatus(text, current),
      buttons: allowed ? [text.liveSafetyKeepLocked, text.liveSafetyUnlock] : [text.liveSafetyClose],
      defaultId: 0, cancelId: 0, noLink: true,
    });
    if (!allowed || response?.response !== 1) return current;
    const updated = await request('confirm', current.revision);
    if (updated.locked) {
      await showDialog({
        type: 'warning', title, message: text.liveSafetyStillLocked,
        detail: updated.storageIssue === 'write-failed' ? text.liveSafetySaveFailed : textForStatus(text, updated),
        buttons: [text.liveSafetyClose], noLink: true,
      });
    }
    return updated;
  }

  async function manage() {
    const current = await status();
    if (current.locked) return confirmOffline(current);
    return request('lock');
  }

  return { status, manage, confirmOffline };
}

function inspectInstallerMutex(file, fs) {
  // Setup holds the marker without sharing. A removable marker is debris
  // from an interrupted setup.
  try { fs.unlinkSync(file); return null; }
  catch (error) { if (error.code === 'ENOENT') return null; }

  try {
    const descriptor = fs.openSync(file, 'r');
    fs.closeSync(descriptor);
    return 'stale';
  } catch (error) {
    return error.code === 'ENOENT' ? null : 'busy';
  }
}

module.exports = { createLiveSafetyControl, inspectInstallerMutex, requestLiveSafety };
