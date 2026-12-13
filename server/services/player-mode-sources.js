'use strict';

/**
 * 播放模式的「登入後的我的歌單」來源（Phase 2 接上 server/services/player-account.js）。
 *
 * provider 需要提供：
 *   available()        → 現在登入著（同步，看最近一次狀態）
 *   listPlaylists()    → Promise<Array<{ id, title, kind, count }>>：帳號自己的歌單（喜歡的音樂在第一個）
 *   withSession(run)   → 用登入的帳號跑一次：run(['--cookies', 檔案])；檔案跑完就刪
 *   checkSession()     → 帳號重試仍被要求登入時，背後確認工作階段是不是過期了（不擋任何東西）
 * 沒有 provider（或沒登入）時一切照 Phase 1：只用貼上的歌單連結、匿名下載。
 *
 * 對使用者的帳號保守：anonymousFirst 先匿名跑；只有匿名因為「需要登入」失敗才用帳號重試一次。
 * 直播匯入則只在本機使用者選擇單次備援時呼叫 withAccount，匿名失敗不自動改用帳號。
 */

const NOOP_ACCOUNT_PROVIDER = Object.freeze({
  available: () => false,
  listPlaylists: async () => [],
  withSession: async () => { const error = new Error('not signed in'); error.code = 'NOT_SIGNED_IN'; throw error; },
  checkSession: () => {},
});

let accountProvider = NOOP_ACCOUNT_PROVIDER;
let providerRevision = 0;

function setAccountProvider(provider) {
  providerRevision++;
  accountProvider = provider && typeof provider === 'object' ? { ...NOOP_ACCOUNT_PROVIDER, ...provider } : NOOP_ACCOUNT_PROVIDER;
}

function getAccountProvider() { return accountProvider; }

// 僅供行程內隔離匯入工作和暫存，不含帳號識別或登入資料。
function accountScope(expectedGeneration) {
  const generation = accountProvider.sessionGeneration ? accountProvider.sessionGeneration() : 0;
  if (!accountStatus().available || generation === null || (expectedGeneration !== undefined && generation !== expectedGeneration)) {
    throw Object.assign(new Error('請重新登入 YouTube Music'), { code: 'NOT_SIGNED_IN' });
  }
  return providerRevision + ':' + generation;
}

function accountStatus() {
  let available = false;
  try { available = accountProvider.available() === true; } catch (_) { available = false; }
  return { available };
}

async function accountPlaylists() {
  if (!accountStatus().available) return [];
  try {
    const list = await accountProvider.listPlaylists();
    return Array.isArray(list) ? list : [];
  } catch (_) { return []; }
}

/** 一定要用帳號（例如「喜歡的音樂」）：沒登入就丟 NOT_SIGNED_IN。 */
function withAccount(run) {
  if (!accountStatus().available) {
    const error = new Error('not signed in');
    error.code = 'NOT_SIGNED_IN';
    return Promise.reject(error);
  }
  return accountProvider.withSession(run);
}

/**
 * 先匿名 run([])；失敗而且 needsAccount(錯誤) 為真、又登入著，才用帳號再跑一次 run(['--cookies', 檔案])。
 * 帳號這次也失敗而且還是「需要登入」：請 provider 背後確認工作階段（過期就標成過期），錯誤照常往上丟
 * （這首就是失敗，播放照常往下走）。
 */
async function anonymousFirst(run, { needsAccount = () => false } = {}) {
  try {
    return await run([]);
  } catch (error) {
    let wanted = false;
    try { wanted = needsAccount(error) === true; } catch (_) { wanted = false; }
    if (!wanted || !accountStatus().available) throw error;
    try {
      return await accountProvider.withSession(run);
    } catch (retryError) {
      if (retryError?.code === 'NOT_SIGNED_IN') throw error;
      let stillNeeds = false;
      try { stillNeeds = needsAccount(retryError) === true; } catch (_) { stillNeeds = false; }
      if (stillNeeds) { try { accountProvider.checkSession(); } catch (_) { /* 確認不到也不影響 */ } }
      throw retryError;
    }
  }
}

module.exports = {
  setAccountProvider, getAccountProvider, accountScope, accountStatus, accountPlaylists, withAccount, anonymousFirst, NOOP_ACCOUNT_PROVIDER,
};
