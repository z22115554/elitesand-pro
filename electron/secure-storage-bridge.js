'use strict';

/**
 * 桌面殼這一頭的加密保存（server/services/os-secure-storage.js 的另一端）。
 *
 * 伺服器子行程請殼用 Electron safeStorage 加密／解密一小段資料（播放模式登入的 YouTube 工作階段）。
 * 只回 base64 結果或「沒成功」，不記錄內容、不回錯誤訊息。Linux 上 safeStorage 退回「basic_text」
 * （其實沒有加密）時當作不可用，讓伺服器照實告訴使用者「保存得比較不安全」。
 */

const { REQUEST_TYPE, RESPONSE_TYPE, MAX_BYTES } = require('../server/services/os-secure-storage');

function encryptionAvailable(safeStorage, platform) {
  try {
    if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function') return false;
    if (safeStorage.isEncryptionAvailable() !== true) return false;
    if (platform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function') {
      const backend = safeStorage.getSelectedStorageBackend();
      if (backend === 'basic_text' || backend === 'unknown') return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

/** 處理一則請求，回傳要送回去的訊息（不是這個通道的訊息回 null）。 */
function handleSecureStorageRequest(message, { safeStorage, platform = process.platform } = {}) {
  if (!message || message.type !== REQUEST_TYPE || typeof message.requestId !== 'string' || message.requestId.length > 100) return null;
  const reply = (fields) => ({ type: RESPONSE_TYPE, requestId: message.requestId, ...fields });
  const available = encryptionAvailable(safeStorage, platform);
  if (message.op === 'probe') return reply({ ok: true, available });
  if (!available) return reply({ ok: false });
  if (typeof message.data !== 'string' || message.data.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) return reply({ ok: false });
  try {
    const input = Buffer.from(message.data, 'base64');
    if (message.op === 'encrypt') {
      const sealed = safeStorage.encryptString(input.toString('utf8'));
      return reply({ ok: true, data: Buffer.from(sealed).toString('base64') });
    }
    if (message.op === 'decrypt') {
      const plain = safeStorage.decryptString(input);
      return reply({ ok: true, data: Buffer.from(String(plain), 'utf8').toString('base64') });
    }
  } catch (_) {
    return reply({ ok: false });
  }
  return reply({ ok: false });
}

/** 掛在殼自己啟動的伺服器子行程上。 */
function attachSecureStorageResponder(child, options = {}) {
  if (!child || typeof child.on !== 'function' || typeof child.postMessage !== 'function') return false;
  child.on('message', (message) => {
    const response = handleSecureStorageRequest(message, options);
    if (!response) return;
    try { child.postMessage(response); } catch (_) { /* 子行程可能正在結束 */ }
  });
  return true;
}

module.exports = { attachSecureStorageResponder, handleSecureStorageRequest, encryptionAvailable };
