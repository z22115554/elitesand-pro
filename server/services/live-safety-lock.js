// SPDX-License-Identifier: MPL-2.0
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const RECORD_NAME = 'live-safety-lock.json';

// 直播安全鎖已停用（2026-11-30）。
//
// 這支程式沒有「執行中自動更新」：更新只在每次啟動、面板出現之前決定一次，
// 之後只有使用者自己按「檢查更新」才會開始。鎖能擋的只剩使用者自己在直播中
// 去按更新，代價卻是一條常駐、沒人看得懂的橫幅，以及「必要更新＋鎖著 → 說明後
// 關閉程式」這條更糟的路。所以鎖不再生效：永遠回報未鎖定，觀察到直播也不做任何事。
//
// 這個物件還留著，是因為同一條通道還負責兩件跟鎖無關、仍然需要的事：
//   1. 面板當掉時暫停伴奏並等使用者確認（live-safety-coordinator 的
//      renderer-lost／renderer-release，需要有 lock 物件才會掛上）。
//   2. 更新交接的許可：captureUpdatePermit／isUpdatePermitCurrent 讓
//      live-safety-runtime 只在「正常關閉」時寫下 live-safety-approved，
//      更新器看到它才動手（當機或被強制結束就不動）。這個保護照舊。
//
// 舊版留下的鎖定紀錄檔不再讀取，啟動時順手刪掉（刪不掉也沒關係）。
function createLiveLock({ profileDirectory } = {}) {
  if (profileDirectory) {
    try { fs.unlinkSync(path.join(profileDirectory, RECORD_NAME)); }
    catch (_) { /* 沒有檔案或刪不掉都不影響：這個檔案已經沒有人讀。 */ }
  }
  const revision = randomUUID();
  const neverAborted = new AbortController().signal;
  const status = Object.freeze({
    locked: false, sessionActive: false, source: null, manual: false,
    recoveryPending: false, storageIssue: null, revision,
  });
  const getStatus = () => status;
  const unlocked = () => ({ ok: true, status });

  return {
    getStatus,
    observeSession: getStatus,
    reportOffline: getStatus,
    reportUnknown: getStatus,
    engageManual: unlocked,
    confirmUnlock: unlocked,
    captureUpdatePermit: () => revision,
    isUpdatePermitCurrent: (permit) => permit === revision,
    updateSignal: (permit) => (permit === revision ? neverAborted : AbortSignal.abort()),
  };
}

module.exports = { createLiveLock, RECORD_NAME };
