'use strict';

/**
 * 登入資料的加密保存（Twitch、NekoLive 的登入）。
 *
 * 原本這些登入是明文 JSON 放在 data/ 裡。這裡在外面包一層：登入照舊先寫明文檔（跟以前一樣同步、
 * 一樣可靠），寫完再在背景交給作業系統加密成 .sealed 檔，確認加密檔讀得回來之後才把明文檔刪掉。
 * 「先讓登入成立，再加密」——加密這一步不管卡在哪裡，都不會讓使用者掉登入。
 *
 * 讀的規則（由新到舊）：明文主檔 → 明文備份 → 加密檔 → 加密檔的備份。
 * 明文檔只要還在就一定不比加密檔舊（明文刪除的順序是「先刪旁邊的副本、最後才刪主檔」，
 * 中途失敗就停手），所以「明文在就用明文」永遠不會讀到舊登入。
 * 明文備份也排在加密檔前面：它只會由「加密之後才寫的明文」產生（加密完成時明文備份一定先被刪掉），
 * 所以它也不會比加密檔舊。
 *
 * 什麼時候不啟用（inactive）：不是桌面殼啟動的（沒有加解密通道）、平台不在名單內、設了關閉開關
 * ELITESAND_CREDENTIAL_VAULT=0，或啟動時問殼、殼明確回答「這台電腦的加密不能用」。不啟用時整個照舊走明文檔，行為跟沒有這個模組時一樣；
 * 既有的加密檔不讀、不改、不刪。唯一的例外是使用者明確解除連結：那時連加密檔一起刪，
 * 否則下次啟用時舊登入會自己跑回來。
 *
 * 加解密要問桌面殼。殼可能一時沒空回話（例如停在一個對話框上）——那不代表打不開，
 * 這裡會在背景繼續問；問到之後如果使用者還沒重新登入，就把存著的登入交給已經在跑的服務（onChange）。
 * 只有殼明確回答「解不開」才算打不開（locked）：檔案原封不動，畫面提示重新登入。
 *
 * 日誌只寫固定的幾個代號，不寫內容、不寫解析錯誤的訊息。
 */

const fs = require('fs');
const path = require('path');
const { createSealedCredentialFile } = require('./sealed-credential-file');

const KILL_SWITCH_ENV = 'ELITESAND_CREDENTIAL_VAULT';
// 啟用的平台名單：只有 Windows（DPAPI，不會跳出任何詢問）。macOS 的鑰匙圈需要穩定的程式簽章，
// 目前的 mac 版做不到，所以 macOS／Linux 照舊用明文檔。要臨時關掉可設 ELITESAND_CREDENTIAL_VAULT=0。
const ENABLED_PLATFORMS = Object.freeze(['win32']);
// 等桌面殼回話的上限。殼忙完才回也沒關係，所以給得很長；啟動時另外有自己的短上限，不會等這麼久。
const REPLY_WAIT_MS = 60 * 1000;
// 殼沒回話時，隔多久再問一次（最後一個值之後就一直用它）。
const PENDING_RETRY_MS = Object.freeze([1000, 5000, 30 * 1000]);
// 加密沒成功時，隔多久再試；試完這幾次就等下次存檔或下次啟動（明文檔還在，登入不受影響）。
const SEAL_RETRY_MS = Object.freeze([2000, 15 * 1000, 2 * 60 * 1000, 10 * 60 * 1000]);
const DEFAULT_PREPARE_BUDGET_MS = 2500;

function clone(value) {
  return value === null || value === undefined ? null : JSON.parse(JSON.stringify(value));
}

function createCredentialVault({
  storage = null,
  platform = process.platform,
  env = process.env,
  enabledPlatforms = ENABLED_PLATFORMS,
  logger = null,
  timers = globalThis,
  pendingRetryMs = PENDING_RETRY_MS,
  sealRetryMs = SEAL_RETRY_MS,
} = {}) {
  // 啟動時問殼若得到「不能用」，prepare() 會把它改成 false（之後整個照舊走明文）。
  let active = !!storage && storage.usable === true
    && Array.isArray(enabledPlatforms) && enabledPlatforms.includes(platform)
    && (env || {})[KILL_SWITCH_ENV] !== '0';
  const items = [];
  let chain = Promise.resolve(); // 加密工作一個一個來

  function note(item, code) {
    try { logger?.info?.(`登入資料保存（${item.purpose}）：${code}`); } catch (_) { /* 日誌失敗不影響登入 */ }
  }

  function emit(item) {
    for (const listener of [...item.listeners]) {
      try { listener({ value: clone(item.value), notice: item.notice }); } catch (_) { /* 服務自己處理 */ }
    }
  }

  function cancelTimers(item) {
    if (item.retryTimer) { timers.clearTimeout(item.retryTimer); item.retryTimer = null; }
    if (item.sealTimer) { timers.clearTimeout(item.sealTimer); item.sealTimer = null; }
  }

  // ─── 明文檔 ───

  function plainNames(item) {
    const base = path.basename(item.store.file);
    return fs.readdirSync(path.dirname(item.store.file)).filter((name) => name === base || name.startsWith(`${base}.`));
  }

  /**
   * 把明文檔全部刪掉：先刪旁邊的副本（備份、遷移前副本、壞檔、暫存檔），最後才刪主檔。
   * 任何一個刪不掉就停手回 false——主檔還在，下次啟動讀到的仍是最新的登入。
   */
  function removePlain(item) {
    const directory = path.dirname(item.store.file);
    const base = path.basename(item.store.file);
    let names;
    try { names = plainNames(item); } catch (error) {
      return !!error && error.code === 'ENOENT';
    }
    for (const name of names.filter((candidate) => candidate !== base)) {
      try { fs.unlinkSync(path.join(directory, name)); } catch (error) {
        if (!error || error.code !== 'ENOENT') return false;
      }
    }
    try { fs.unlinkSync(item.store.file); } catch (error) {
      if (!error || error.code !== 'ENOENT') return false;
    }
    return true;
  }

  // ─── 加密（背景） ───

  function scheduleSeal(item, delayMs = 0) {
    const gen = item.gen;
    const enqueue = () => {
      item.sealTimer = null;
      chain = chain.then(() => sealJob(item, gen)).catch(() => {});
    };
    if (delayMs > 0) {
      item.sealTimer = timers.setTimeout(enqueue, delayMs);
      item.sealTimer.unref?.();
    } else {
      enqueue();
    }
  }

  function retrySeal(item) {
    const delay = sealRetryMs[item.sealAttempts];
    item.sealAttempts += 1;
    if (delay === undefined) { note(item, 'seal-failed'); return; }
    scheduleSeal(item, delay);
  }

  async function sealJob(item, gen) {
    if (!active || item.gen !== gen || item.phase !== 'plain') return;
    let document;
    try { document = item.store.toDocument(item.value); } catch (_) { return; }
    const result = await item.sealed.write(storage, document, { stillWanted: () => item.gen === gen });
    // 等加密的期間又存了新的或清掉了：這一輪作廢，明文檔一個都不能刪。
    if (item.gen !== gen || item.phase !== 'plain') return;
    if (result.state !== 'ok') { retrySeal(item); return; }
    if (!removePlain(item)) { retrySeal(item); return; }
    item.phase = 'sealed';
    item.sealAttempts = 0;
    note(item, 'sealed');
  }

  // ─── 讀加密檔（背景） ───

  function lock(item) {
    item.phase = 'locked';
    item.value = null;
    item.notice = 'unreadable';
    note(item, 'locked');
    emit(item);
  }

  function startHydration(item) {
    const gen = item.gen;
    item.hydration = (async () => {
      let result;
      try { result = await item.sealed.read(storage); } catch (_) { result = { state: 'locked' }; }
      if (item.gen !== gen || item.phase !== 'pending') return; // 等的期間使用者已經重新登入或解除連結
      if (result.state === 'retry') {
        const delay = pendingRetryMs[Math.min(item.pendingAttempts, pendingRetryMs.length - 1)];
        item.pendingAttempts += 1;
        item.retryTimer = timers.setTimeout(() => { item.retryTimer = null; startHydration(item); }, delay);
        item.retryTimer.unref?.();
        return;
      }
      if (result.state === 'missing') { item.phase = 'none'; item.value = null; return; }
      const parsed = result.state === 'ok' ? item.store.fromDocument(result.document) : null;
      if (!parsed || parsed.state !== 'ok' || parsed.value === null || parsed.value === undefined) { lock(item); return; }
      item.value = parsed.value;
      item.phase = 'sealed';
      item.notice = null;
      item.pendingAttempts = 0;
      note(item, 'opened');
      // 加密檔確認可用了；若旁邊還有讀不出來的明文殘檔（壞檔），一併清掉。清不掉也不影響登入。
      removePlain(item);
      emit(item);
    })().catch(() => {});
    return item.hydration;
  }

  /** 第一次碰到這個項目時，同步看磁碟上有什麼、決定走哪條路。只有「只剩加密檔」才需要等。 */
  function hydrateSync(item) {
    const main = item.store.peek('main');
    const backup = main.state === 'ok' ? null : item.store.peek('last-good');
    const blocked = (peeked) => !!peeked && (peeked.state === 'future' || peeked.state === 'io-error');
    if (blocked(main) || blocked(backup)) {
      // 較新版本寫的檔、或現在讀不到的檔：整個交回原本的 store 處理（它會拒寫保護原檔），不加密也不刪。
      item.phase = 'delegated';
      item.firstLoad = { value: item.store.load() };
      return;
    }
    const plainReadable = main.state === 'ok' || (backup && backup.state === 'ok');
    if (plainReadable || !item.sealed.exists()) {
      // 有讀得出來的明文、或根本沒有加密檔：照原本的方式載入（含舊格式遷移、壞檔保全）。
      const value = item.store.load();
      if (item.store.getStatus().writeBlocked) {
        item.phase = 'delegated';
        item.firstLoad = { value };
        return;
      }
      if (value === null || value === undefined) {
        // 明文主檔明確寫著「沒有登入」（解除連結後留下的）：以它為準，舊的加密檔不可以把登入帶回來。
        if (plainReadable && item.clearOnEmptySave) { item.phase = 'none'; clear(item); return; }
        item.phase = 'none';
        item.value = null;
        return;
      }
      item.value = clone(value);
      item.phase = 'plain';
      note(item, 'plain');
      scheduleSeal(item);
      return;
    }
    item.phase = 'pending';
    item.value = null;
    startHydration(item);
  }

  // ─── 對外的四個動作 ───

  function load(item) {
    if (!active) {
      const value = item.store.load();
      item.notice = (value === null || value === undefined) && item.sealed.exists() ? 'unreadable' : null;
      return value;
    }
    if (item.phase === 'new') hydrateSync(item);
    if (item.phase === 'delegated') {
      if (item.firstLoad) { const { value } = item.firstLoad; item.firstLoad = null; return value; }
      return item.store.load();
    }
    return clone(item.value);
  }

  function save(item, value) {
    const empty = value === null || value === undefined;
    if (!active) {
      const ok = item.store.save(value);
      if (empty && item.clearOnEmptySave) {
        // 存「沒有登入」就是解除連結：明文照舊寫，另外把加密檔也刪掉。
        const sealedGone = item.sealed.remove();
        item.notice = null;
        return ok && sealedGone;
      }
      if (ok) item.notice = null;
      return ok;
    }
    if (item.phase === 'new') hydrateSync(item);
    if (empty && item.clearOnEmptySave) return clear(item);
    if (item.phase === 'delegated') return item.store.save(value);
    // 先照舊同步寫明文檔：這一步成功，登入就確定存下來了。
    if (!item.store.save(value)) return false;
    cancelTimers(item);
    item.gen += 1;
    item.value = clone(value);
    item.phase = 'plain';
    item.notice = null;
    item.sealAttempts = 0;
    scheduleSeal(item);
    return true;
  }

  /** 使用者明確解除連結：加密檔、它的備份、所有明文副本都要刪掉。有刪不掉的就回 false。 */
  function clear(item) {
    if (active && item.phase === 'new') hydrateSync(item); // 先弄清楚明文檔歸誰管（較新版本的檔不可以硬刪）
    cancelTimers(item);
    item.gen += 1;
    const sealedGone = item.sealed.remove();
    let plainGone;
    if (!active || item.phase === 'delegated') {
      // 不啟用、或明文檔交回原本的 store 管的時候：明文照原本的方式刪。
      plainGone = item.store.remove();
    } else {
      // 啟用時連遷移前副本、壞檔這些旁邊的明文也一起刪。
      plainGone = removePlain(item);
      item.phase = 'none';
    }
    item.value = null;
    item.notice = null;
    return sealedGone && plainGone;
  }

  function wrapStore({ purpose, store, sealedFile, clearOnEmptySave = false } = {}) {
    if (!purpose || !store || !sealedFile) throw new Error('credential-vault 需要 purpose、store、sealedFile');
    const item = {
      purpose,
      store,
      sealed: createSealedCredentialFile({ file: sealedFile, purpose }),
      clearOnEmptySave: !!clearOnEmptySave,
      // new → plain（明文在、等加密）｜sealed（只剩加密檔）｜none｜pending（等殼回話）｜locked｜delegated
      phase: 'new',
      gen: 0,
      value: null,
      notice: null,
      firstLoad: null,
      hydration: null,
      retryTimer: null,
      sealTimer: null,
      pendingAttempts: 0,
      sealAttempts: 0,
      listeners: new Set(),
    };
    items.push(item);
    return {
      file: store.file,
      sealedFile,
      load: () => load(item),
      save: (value) => save(item, value),
      remove: () => clear(item),
      clear: () => clear(item),
      /** 給畫面用的提示：'unreadable'（之前的登入在這台電腦上打不開）或 null。 */
      notice: () => item.notice,
      /** 存著的登入晚一點才讀到（或確定打不開）時通知；回傳取消訂閱的函式。 */
      onChange: (listener) => {
        if (typeof listener !== 'function') return () => {};
        item.listeners.add(listener);
        return () => item.listeners.delete(listener);
      },
      getStatus: () => store.getStatus(),
    };
  }

  /** 問殼這台電腦的加密能不能用：'yes'｜'no'｜'unknown'（沒回話、或後端不會回答這個問題）。 */
  async function askAvailability() {
    try {
      if (typeof storage.availability === 'function') return await storage.availability();
      if (typeof storage.probe === 'function') return (await storage.probe()) === true ? 'yes' : 'no';
    } catch (_) { /* 當作不知道 */ }
    return 'unknown';
  }

  /**
   * 啟動時先把登入讀好，讓服務一建立就拿得到。明文檔在的話完全不用等；
   * 只剩加密檔時最多等 budgetMs，等不到就先開機，背景繼續問（之後由 onChange 補上）。
   *
   * 一開始先問殼加密能不能用：明確說不能用就整個不啟用（照舊走明文）；
   * 在時限內沒回話則照常啟用——真的不能用時加密只會一直失敗，明文留著，登入不受影響。
   */
  async function prepare({ budgetMs = DEFAULT_PREPARE_BUDGET_MS } = {}) {
    if (!active) return { active: false, pending: 0 };
    const TIME_UP = Symbol('time-up');
    let timer = null;
    const budget = new Promise((resolve) => { timer = timers.setTimeout(() => resolve(TIME_UP), Math.max(0, budgetMs)); });
    try {
      const verdict = await Promise.race([askAvailability(), budget]);
      if (verdict === 'no' && items.every((item) => item.phase === 'new')) {
        active = false;
        return { active: false, pending: 0 };
      }
      for (const item of items) if (item.phase === 'new') hydrateSync(item);
      const waiting = items.filter((item) => item.phase === 'pending' && item.hydration).map((item) => item.hydration);
      if (waiting.length) await Promise.race([Promise.all(waiting), budget]);
    } finally {
      if (timer) timers.clearTimeout(timer);
    }
    return { active: true, pending: items.filter((item) => item.phase === 'pending').length };
  }

  /** 結束前給背景的加密工作一點時間收尾。沒做完也沒關係：明文檔還在，下次啟動會接著做。 */
  async function flush(timeoutMs = 1500) {
    if (!active) return;
    let timer = null;
    const limit = new Promise((resolve) => { timer = timers.setTimeout(resolve, Math.max(0, timeoutMs)); timer.unref?.(); });
    let settled = chain;
    // 等的期間可能又排進新的工作，追到沒有新的為止（或時間到）。
    const drain = (async () => {
      for (;;) {
        await settled;
        if (settled === chain) return;
        settled = chain;
      }
    })();
    await Promise.race([drain, limit]);
    if (timer) timers.clearTimeout(timer);
  }

  /** 給診斷與測試看的狀態：只有代號，沒有內容。 */
  function describe() {
    return { active, items: items.map((item) => ({ purpose: item.purpose, state: active ? item.phase : 'inactive', notice: item.notice })) };
  }

  return {
    get active() { return active; },
    wrapStore,
    prepare,
    flush,
    describe,
  };
}

let shared = null;

/** 整個伺服器共用的那一個（Twitch、NekoLive 的 store 都掛在這裡）。 */
function getCredentialVault() {
  if (!shared) {
    const { createOsSecureStorage } = require('./os-secure-storage');
    const { createLogger } = require('../utils/logger');
    shared = createCredentialVault({
      storage: createOsSecureStorage({ timeoutMs: REPLY_WAIT_MS, unrefTimers: true }),
      logger: createLogger('CredentialVault'),
    });
  }
  return shared;
}

module.exports = {
  createCredentialVault,
  getCredentialVault,
  KILL_SWITCH_ENV,
  ENABLED_PLATFORMS,
  DEFAULT_PREPARE_BUDGET_MS,
};
