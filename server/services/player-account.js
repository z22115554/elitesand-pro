'use strict';

/**
 * 播放模式的「登入 YouTube Music」：把登入模組（server/services/youtube-account）接到播放模式。
 *
 * ── 這個工作階段是帳密等級的秘密 ───────────────────────────────────────────────
 * - 這裡只碰「狀態」（登入了沒、結果代碼、保存方式、帳號歌單的標題、首數與本機封面網址），從來不拿 cookie 值；
 *   歌單封面另外用不帶 cookie 的匿名請求向 Google 圖片網域下載一份到本機（player-playlist-covers.js）；
 *   cookie 只活在登入模組裡、它的保存檔、以及每次 yt-dlp 執行時產生又刪掉的 cookies.txt。
 * - 送給面板的 socket 事件、HTTP 回應、日誌都只有上面那些狀態與代碼。
 * - 保存檔加密：桌面殼提供作業系統加密（os-secure-storage.js ↔ electron/secure-storage-bridge.js）
 *   時交給登入模組用；沒有時（一般 npm start、或作業系統說不能加密）登入照樣能用，模組改存在
 *   只有目前使用者能讀的檔案，面板照實說「這台電腦上保存得比較不安全」。
 *
 * ── 什麼時候用到登入的帳號（對使用者的帳號保守）────────────────────────────────
 * - 列出帳號的歌單；打開帳號的歌單（「喜歡的音樂」一定要；其他先匿名，讀不到才用帳號）。
 * - 播放模式匿名遇到登入限制時才自動重試；直播匯入、檢查與歌單掃描由本機使用者逐次選擇備援。
 * - 帳號被拒（工作階段過期）只會把狀態改成「已過期」，從不停止或卡住播放。
 * ────────────────────────────────────────────────────────────────────────────
 */

const path = require('path');
const { randomInt } = require('crypto');
const { createLogger } = require('../utils/logger');
const { createPlaylistCovers } = require('./player-playlist-covers');

const log = createLogger('PlayerAccount');
const MAX_PLAYLISTS = 200;

function clip(value, max = 300) {
  return Array.from(String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim()).slice(0, max).join('');
}

function createPlayerAccount({
  dataDir = null,
  secureStorage = null,
  createAccount = (options) => require('./youtube-account').createYouTubeAccount(options),
  emit = () => {},
  coverFetch = undefined,
} = {}) {
  // 帳號歌單的封面：下載一份到本機（匿名請求、不帶 cookie），面板只用本機網址。
  const covers = createPlaylistCovers({ dir: dataDir ? path.join(dataDir, 'player-playlist-covers') : null, ...(coverFetch ? { fetchImpl: coverFetch } : {}) });
  let ready = null;
  let encrypted = false;
  let status = { signedIn: false, code: 'signed-out', protection: null, browserAvailable: null, signInInProgress: false };
  let loaded = false;
  let playlists = [];
  let playlistsCode = null;
  let playlistsLoading = false;
  let playlistSession = 0;
  let lastOutcome = null;
  let signInPromise = null;
  // 用隨機起點避免重開程式後舊面板認錯帳號。只在登入、登出時換代，不含身份資料。
  let sessionGeneration = randomInt(1, 2 ** 47);
  const currentGeneration = () => status.signedIn && !signInPromise ? sessionGeneration : null;

  function init() {
    ready ||= (async () => {
      const storage = secureStorage || require('./os-secure-storage').createOsSecureStorage();
      let available = false;
      try { available = await storage.probe(); } catch (_) { available = false; }
      encrypted = available === true;
      const options = { ...(dataDir ? { dataDir } : {}), ...(encrypted ? { encrypt: storage.encrypt, decrypt: storage.decrypt } : {}) };
      return createAccount(options);
    })();
    return ready;
  }

  /** 給面板的狀態（沒有任何 cookie 值）。 */
  function publicStatus() {
    return {
      loaded,
      signedIn: !!status.signedIn,
      sessionGeneration: currentGeneration(),
      signingIn: !!signInPromise,
      code: status.signedIn ? null : (status.code || 'signed-out'),
      // 'os-encrypted'｜'user-only-file'（比較不安全）｜'memory-only'（不存檔，重開要再登入）
      protection: status.protection || null,
      osEncryption: encrypted,
      browserAvailable: status.browserAvailable,
      outcome: lastOutcome,
      playlists: playlists.map((pl) => {
        const cover = pl.kind === 'liked' ? null : covers.urlFor(pl.id);
        return cover ? { ...pl, cover } : { ...pl };
      }),
      playlistsCode,
      playlistsLoading,
    };
  }

  function changed() {
    try { emit(publicStatus()); } catch (_) { /* 面板之後自己來拿也行 */ }
  }

  function forgetPlaylists() {
    // Returning from a read started by a previous session must not change the panel.
    playlistSession++;
    playlistsLoading = false;
    playlists = [];
    playlistsCode = null;
  }

  async function refreshStatus({ verify = false, finishSignIn = false } = {}) {
    try {
      const account = await init();
      const next = await account.status({ verify });
      status = {
        signedIn: next.signedIn === true,
        code: next.code || null,
        protection: next.protection || null,
        browserAvailable: next.browserAvailable === true,
        signInInProgress: next.signInInProgress === true,
      };
    } catch (_) {
      status = { ...status, signedIn: false, code: 'internal-error' };
    }
    if (finishSignIn) signInPromise = null;
    loaded = true;
    if (!status.signedIn) {
      forgetPlaylists();
      if (status.code !== 'internal-error') covers.clear().catch(() => {});
    }
    changed();
    return publicStatus();
  }

  async function loadPlaylists() {
    if (!status.signedIn || playlistsLoading) return publicStatus();
    const session = playlistSession;
    const current = () => session === playlistSession && status.signedIn;
    playlistsLoading = true;
    changed();
    try {
      const account = await init();
      if (!current()) return publicStatus();
      const result = await account.listMyPlaylists();
      if (!current()) return publicStatus();
      if (result.code === 'superseded') {
        playlistsLoading = false;
        changed();
        return publicStatus();
      }
      if (result.ok) {
        // 喜歡的音樂排第一（模組已經這樣排；這裡再保證一次）。
        const list = (Array.isArray(result.playlists) ? result.playlists : []).slice(0, MAX_PLAYLISTS)
          .filter((pl) => pl && typeof pl.id === 'string' && /^[A-Za-z0-9_-]{2,64}$/.test(pl.id))
          .map((pl) => ({ id: pl.id, title: clip(pl.title) || null, kind: pl.kind === 'liked' ? 'liked' : 'playlist', count: Number.isFinite(pl.trackCount) ? pl.trackCount : null }));
        list.sort((a, b) => (a.kind === 'liked' ? -1 : 0) - (b.kind === 'liked' ? -1 : 0));
        playlists = list;
        playlistsCode = null;
        const thumbs = (Array.isArray(result.playlists) ? result.playlists : [])
          .filter((pl) => pl && pl.kind !== 'liked' && list.some((item) => item.id === pl.id))
          .map((pl) => ({ id: pl.id, thumbnailUrl: pl.thumbnailUrl }));
        // 背後抓封面，不擋清單；有新封面再通知面板一次。
        covers.sync(thumbs).then((coversChanged) => { if (coversChanged && current()) changed(); }).catch(() => {});
      } else {
        playlistsCode = result.code || 'unexpected-response';
        log.warn(`我的歌單讀取失敗：${playlistsCode}`);
        if (result.code === 'session-expired') {
          playlists = [];
          lastOutcome = 'session-expired';
          playlistsLoading = false;
          return refreshStatus();
        }
      }
    } catch (_) {
      if (!current()) return publicStatus();
      playlistsCode = 'internal-error';
    } finally {
      if (session === playlistSession) playlistsLoading = false;
    }
    changed();
    return publicStatus();
  }

  /** 開始登入（另開一個瀏覽器視窗）；馬上回來，結果之後用 emit 通知。播放完全不受影響。 */
  async function signIn() {
    if (signInPromise) return { ok: false, code: 'in-progress' };
    const account = await init();
    lastOutcome = null;
    signInPromise = (async () => {
      let result;
      try { result = await account.signIn(); } catch (_) { result = { ok: false, code: 'internal-error' }; }
      if (result.ok) {
        sessionGeneration++;
        forgetPlaylists();
      }
      lastOutcome = result.code || (result.ok ? 'signed-in' : 'internal-error');
      log.info(`登入結果：${lastOutcome}`);
      await refreshStatus({ finishSignIn: true });
      if (result.ok) await loadPlaylists();
      return result;
    })();
    changed();
    return { ok: true, started: true };
  }

  async function cancelSignIn() {
    const account = await init();
    const result = account.cancelSignIn();
    return { ok: true, wasRunning: !!result?.wasRunning };
  }

  async function signOut() {
    sessionGeneration++;
    const account = await init();
    let result;
    try { result = await account.signOut(); } catch (_) { result = { ok: false, code: 'sign-out-incomplete' }; }
    lastOutcome = result.ok ? 'signed-out' : (result.code || 'sign-out-incomplete');
    forgetPlaylists();
    await refreshStatus();
    return { ok: result.ok === true, code: result.code || null };
  }

  /**
   * 用登入的帳號跑一次 yt-dlp：run(['--cookies', 檔案]) —— 檔案在 run 結束後刪掉。
   * 沒登入就不跑（丟 NOT_SIGNED_IN，呼叫端當成沒有重試）。
   */
  async function withSession(run) {
    const account = await init();
    return account.cookieArgsFor((args, info) => {
      if (!info?.signedIn || !Array.isArray(args) || !args.length) {
        const error = new Error('not signed in');
        error.code = 'NOT_SIGNED_IN';
        throw error;
      }
      return run(args);
    });
  }

  /**
   * 用帳號重試也失敗、而且還是「需要登入」：可能只是這首歌本身限制，也可能是工作階段被拒了。
   * 背後確認一次（讀一次帳號歌單；登入模組有冷卻，不會連續打）；確定被拒才標成過期。從不擋播放。
   */
  function checkSessionInBackground() {
    if (!status.signedIn) return;
    refreshStatus({ verify: true }).then((next) => {
      if (!next.signedIn && next.code === 'session-expired') {
        lastOutcome = 'session-expired';
        playlists = [];
        changed();
      }
    }).catch(() => {});
  }

  /** player-mode-sources 的帳號來源（同步的 available 看最近一次狀態）。 */
  const provider = Object.freeze({
    available: () => status.signedIn === true,
    sessionGeneration: currentGeneration,
    listPlaylists: async () => playlists.map((pl) => ({ ...pl })),
    withSession,
    checkSession: checkSessionInBackground,
  });

  let playlistsTried = false;
  /** 登入著、這次開程式還沒讀過帳號歌單：背後讀一次（不重複、不在開程式時就打網路）。 */
  function ensurePlaylistsOnce() {
    if (playlistsTried || !status.signedIn) return;
    playlistsTried = true;
    loadPlaylists().catch(() => {});
  }

  /** 封面路由用：這份帳號歌單在本機的封面檔（沒有回 null）。 */
  function coverFileFor(id) {
    if (!status.signedIn || !playlists.some((pl) => pl.id === id && pl.kind !== 'liked')) return null;
    return covers.fileFor(id);
  }

  return {
    init,
    coverFileFor,
    refreshStatus,
    ensurePlaylistsOnce,
    publicStatus,
    loadPlaylists,
    signIn,
    cancelSignIn,
    signOut,
    withSession,
    provider,
    _waitForSignIn: () => signInPromise || Promise.resolve(null),
  };
}

// 目前這個程式裡的那一份（HTTP 路由用；socket-handler 建立時登記）。
let activeAccount = null;
function setActive(account) { activeAccount = account || null; }
function getActive() { return activeAccount; }

module.exports = { createPlayerAccount, setActive, getActive };
