'use strict';

/**
 * server/shell-entry.js 的內容（拆出來才能測試；shell-entry.js 本身只呼叫一次 startShellEntry）。
 * 說明見 shell-entry.js。
 */

const { RESPONSE_TYPE } = require('../services/os-secure-storage');

const HARD_CAP_MS = 3000;
const PREPARE_BUDGET_MS = 2500;

function messageOf(event) {
  return event && typeof event === 'object' && 'data' in event ? event.data : event;
}

/** 開機前的準備：把兩個登入 store 掛上共用的保存層，再讓它把登入讀好。 */
async function prepareCredentials({ budgetMs = PREPARE_BUDGET_MS } = {}) {
  const { getCredentialVault } = require('../services/credential-vault');
  require('../services/twitch-store');
  require('../services/nekolive-auth-store').getNekoliveAuthStore();
  return getCredentialVault().prepare({ budgetMs });
}

/**
 * @param {object} [options] 測試用：換掉準備工作、真正的開機、parentPort 與計時器。
 */
function startShellEntry({
  parentPort = process.parentPort,
  prepare = prepareCredentials,
  boot = () => require('../index'),
  hardCapMs = HARD_CAP_MS,
  timers = globalThis,
} = {}) {
  const buffered = [];
  const canBuffer = !!parentPort && typeof parentPort.on === 'function' && typeof parentPort.emit === 'function';
  const hold = (event) => {
    // 加解密的回覆由 os-secure-storage 自己處理，不用收；其餘都先留著。
    const message = messageOf(event);
    if (message && message.type === RESPONSE_TYPE) return;
    buffered.push(event);
  };
  if (canBuffer) parentPort.on('message', hold);

  let booted = false;
  let capTimer = null;
  const done = new Promise((resolve) => {
    function startServer() {
      if (booted) return;
      booted = true;
      if (capTimer) timers.clearTimeout(capTimer);
      // 這裡丟出的錯跟直接執行 index.js 時一樣會讓行程結束（不吞掉）。
      boot();
      if (canBuffer) {
        parentPort.removeListener('message', hold);
        for (const event of buffered.splice(0)) parentPort.emit('message', event);
      }
      resolve();
    }
    capTimer = timers.setTimeout(startServer, hardCapMs);
    let preparing;
    try { preparing = Promise.resolve(prepare()); } catch (_) { preparing = Promise.resolve(); }
    // 用 setImmediate 離開 promise 的範圍：index.js 載入時丟出的錯才不會變成被吞掉的 rejection。
    preparing.then(() => timers.setImmediate(startServer), () => timers.setImmediate(startServer));
  });
  return { done, buffered };
}

module.exports = { startShellEntry, prepareCredentials, HARD_CAP_MS, PREPARE_BUDGET_MS };
