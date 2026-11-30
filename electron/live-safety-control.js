// SPDX-License-Identifier: MPL-2.0
'use strict';

const { randomUUID } = require('node:crypto');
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

// 直播安全鎖已停用（見 server/services/live-safety-lock.js 的說明）。
// 外殼裡所有「更新前先問鎖」的地方都還在呼叫這三個函式；它們現在固定回報
// 未鎖定、不問伺服器、不跳任何對話框，所以啟動更新與手動檢查更新都照沒有鎖
// 之前的流程走，「必要更新被鎖住 → 說明後關閉」那條路走不到。
// revision 固定，是因為呼叫端會比對前後兩次的 revision 是否相同。
const RETIRED = Object.freeze({ locked: false, sessionActive: false, revision: 'retired' });

function createLiveSafetyControl() {
  const status = async () => RETIRED;
  return { status, manage: status, confirmOffline: status };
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
