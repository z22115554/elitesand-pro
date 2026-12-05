'use strict';

/**
 * 作業系統的加密保存（Electron safeStorage：Windows 是 DPAPI、macOS 是鑰匙圈），給伺服器用。
 *
 * 伺服器跑在 Electron 的 utility process 裡，自己拿不到 safeStorage；這裡透過 parentPort 跟桌面殼
 * （electron/secure-storage-bridge.js）來回傳一則訊息請它加密／解密。只有這個殼自己啟動、擁有的
 * 伺服器才有這條通道；一般 `npm start`、或殼回報作業系統沒有可用的加密時，available 就是 false，
 * 呼叫端改用自己的退路（例如登入模組的「只有目前使用者能讀的檔案」），並在畫面上照實說。
 *
 * 訊息內容只有要加解密的資料本身（base64），不寫日誌；逾時、出錯一律只回「沒成功」，不帶細節。
 */

const crypto = require('crypto');

const REQUEST_TYPE = 'elitesand:secure-storage-request';
const RESPONSE_TYPE = 'elitesand:secure-storage-response';
const MAX_BYTES = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;

function createOsSecureStorage({
  parentPort = process.parentPort,
  enabled = process.env.ELITESAND_SHELL === '1',
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const usable = !!enabled && !!parentPort && typeof parentPort.on === 'function' && typeof parentPort.postMessage === 'function';
  const waiting = new Map();
  let listening = false;
  let probed = null;

  function onMessage(event) {
    // utility process 的 parentPort 收到的是 MessageEvent（內容在 data）；測試用的假 port 直接給物件。
    const message = event && typeof event === 'object' && 'data' in event ? event.data : event;
    if (!message || message.type !== RESPONSE_TYPE || typeof message.requestId !== 'string') return;
    const pending = waiting.get(message.requestId);
    if (!pending) return;
    waiting.delete(message.requestId);
    clearTimeout(pending.timer);
    pending.resolve(message);
  }

  function request(op, data = '') {
    if (!usable) return Promise.resolve({ ok: false });
    if (!listening) { parentPort.on('message', onMessage); listening = true; }
    const requestId = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => { waiting.delete(requestId); resolve({ ok: false }); }, timeoutMs);
      waiting.set(requestId, { resolve, timer });
      try { parentPort.postMessage({ type: REQUEST_TYPE, requestId, op, data }); } catch (_) {
        clearTimeout(timer);
        waiting.delete(requestId);
        resolve({ ok: false });
      }
    });
  }

  /** 作業系統的加密能不能用（問一次就記住）。 */
  function probe() {
    probed ||= request('probe').then((reply) => reply.ok === true && reply.available === true).catch(() => false);
    return probed;
  }

  async function encrypt(text) {
    const plain = Buffer.from(String(text), 'utf8');
    if (plain.length > MAX_BYTES) throw new Error('too large');
    const reply = await request('encrypt', plain.toString('base64'));
    if (reply.ok !== true || typeof reply.data !== 'string' || !reply.data) throw new Error('os encryption failed');
    return Buffer.from(reply.data, 'base64');
  }

  async function decrypt(sealed) {
    const bytes = Buffer.isBuffer(sealed) ? sealed : Buffer.from(sealed || []);
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('invalid');
    const reply = await request('decrypt', bytes.toString('base64'));
    if (reply.ok !== true || typeof reply.data !== 'string') throw new Error('os decryption failed');
    return Buffer.from(reply.data, 'base64').toString('utf8');
  }

  return { usable, probe, encrypt, decrypt };
}

module.exports = { createOsSecureStorage, REQUEST_TYPE, RESPONSE_TYPE, MAX_BYTES };
