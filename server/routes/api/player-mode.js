'use strict';

/**
 * 播放模式的 HTTP 路由（會下載、處理檔案或跑 yt-dlp 的都在這裡，一律 requirePin）。
 * 播放／偏移／換歌詞這些即時操作走 socket（server/routes/handlers/player-mode.js）。
 *
 * - POST /api/player/fetch               下載一首到播放暫存（面板經單工匯入佇列呼叫）
 * - POST /api/player/playlists           貼上的播放清單連結 → 存進「我的歌單」
 * - POST /api/player/playlists/:id/refresh
 * - POST /api/player/library-add         加進歌曲庫
 * - POST /api/player/cache/clear         清除暫存
 * - GET  /api/player/audio/:key          播放用音檔（與 /audio 同一套媒體存取規則，見 server/index.js）
 * - GET  /api/player/cover/:key          封面縮圖（播放暫存裡的；同一套媒體存取規則）
 * - GET  /api/player/playlist-cover/:id  帳號歌單封面（下載到本機的那份；同一套媒體存取規則）
 *
 * 登入 YouTube Music（server/services/player-account.js）——跟「借用瀏覽器登入狀態」一樣保護：
 * 控制權限＋PIN（requirePin），而且只接受這台電腦上的面板（非本機一律 403）。回應只有狀態與代碼，
 * 從來不含 cookie。
 * - GET  /api/player/account                       狀態（登入了沒、保存方式、帳號歌單標題）
 * - POST /api/player/account/sign-in               開始登入（另開瀏覽器視窗；馬上回來，結果走 socket）
 * - POST /api/player/account/cancel                取消登入
 * - POST /api/player/account/sign-out              登出（刪掉保存的工作階段與登入用的瀏覽器設定檔）
 * - POST /api/player/account/playlists/refresh     重新讀取帳號的歌單
 * - POST /api/player/account/playlists/:id/open    打開一份帳號的歌單（讀內容）
 */

const express = require('express');
const router = express.Router();
const requirePin = require('../../middleware/require-pin');
const { classifyImportError } = require('../../utils/import-error');
const { createLogger } = require('../../utils/logger');
const { getClientAddress, isLoopbackAddress } = require('../../utils/pin-setup-policy');

const log = createLogger('PlayerModeAPI');
const service = () => require('../../services/player-mode').getActive();

function unavailable(res) {
  return res.status(503).json({ success: false, code: 'PLAYER_MODE_UNAVAILABLE', error: '播放模式尚未就緒' });
}

router.post('/player/fetch', requirePin, async (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  const key = String(req.body?.key || '');
  const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.slice(0, 64) : '';
  try {
    const result = await player.fetchToCache(key, { requestId });
    if (!result.ok) {
      const status = result.code === 'PLAYER_BLOCKED' ? 409 : 400;
      return res.status(status).json({ success: false, code: result.code, reason: result.reason || '' });
    }
    res.json({ success: true, cached: !!result.cached, item: result.item });
  } catch (err) {
    const classified = classifyImportError(err);
    if (classified.code !== 'IMPORT_CANCELLED') {
      log.warn(`播放模式下載失敗 (${classified.code})`);
      player.failed(key, classified.message);
    }
    res.status(classified.status || 500).json({
      success: false,
      code: classified.code,
      error: classified.message,
      recovery: classified.recovery,
      retryable: classified.retryable,
    });
  }
});

router.post('/player/playlists', requirePin, async (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  try {
    const result = await player.addPlaylist(String(req.body?.url || ''));
    if (!result.ok) return res.status(400).json({ success: false, code: result.code });
    res.json({ success: true, existing: !!result.existing, playlist: result.playlist });
  } catch (err) {
    log.warn(`讀取播放清單失敗：${err.message}`);
    res.status(502).json({ success: false, code: 'PLAYLIST_READ_FAILED', error: err.message });
  }
});

router.post('/player/playlists/:id/refresh', requirePin, async (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  try {
    const result = await player.refreshPlaylist(String(req.params.id || ''));
    if (result.code === 'PLAYLIST_REFRESH_SAVE_FAILED') return res.status(500).json({ success: false, code: result.code });
    if (!result.ok) return res.status(result.code === 'NOT_FOUND' ? 404 : 400).json({ success: false, code: result.code });
    res.json({ success: true, playlist: result.playlist });
  } catch (err) {
    log.warn(`重新讀取播放清單失敗：${err.message}`);
    res.status(502).json({ success: false, code: 'PLAYLIST_READ_FAILED', error: err.message });
  }
});

router.post('/player/library-add', requirePin, async (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  try {
    const result = await player.addToLibrary(String(req.body?.key || ''));
    if (!result.ok) return res.status(result.code === 'ALREADY_IN_LIBRARY' ? 409 : 400).json({ success: false, code: result.code, title: result.title || '' });
    res.json({ success: true, title: result.title, id: result.id });
  } catch (err) {
    log.warn(`加進歌曲庫失敗：${err.message}`);
    res.status(500).json({ success: false, code: 'LIBRARY_ADD_FAILED', error: err.message });
  }
});

router.post('/player/cache/clear', requirePin, (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  const result = player.clearCache();
  if (!result.ok) return res.status(500).json({ success: false, code: 'PLAYER_CACHE_CLEAR_INCOMPLETE', removed: result.removed, usage: result.usage });
  res.json({ success: true, removed: result.removed, usage: result.usage });
});

router.get('/player/audio/:key', (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  const file = player.audioPathFor(String(req.params.key || ''));
  if (!file) return res.status(404).json({ error: '音訊檔案不存在' });
  res.set('Cache-Control', 'no-store');
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: '音訊檔案不存在' });
  });
});

// 封面縮圖（播放暫存裡的；跟音檔同一套媒體存取規則，見 server/index.js）。沒有就 404，面板改用底色。
router.get('/player/cover/:key', (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  const file = player.coverPathFor(String(req.params.key || ''));
  if (!file) return res.status(404).json({ error: '沒有封面' });
  res.set('Cache-Control', 'private, max-age=600');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: '沒有封面' });
  });
});

// ─── 登入 YouTube Music ───

const account = () => require('../../services/player-account').getActive();

// 帳號歌單的封面（下載到本機的那份；跟封面同一套媒體存取規則）。沒有就 404，面板改用底色。
router.get('/player/playlist-cover/:id', (req, res) => {
  const file = account()?.coverFileFor?.(String(req.params.id || ''));
  if (!file) return res.status(404).json({ error: '沒有封面' });
  res.set('Cache-Control', 'private, max-age=600');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: '沒有封面' });
  });
});

/** 只給這台電腦上的面板用（帳號工作階段是帳密等級的秘密）。 */
function desktopOnly(req, res, next) {
  if (!isLoopbackAddress(getClientAddress(req))) {
    return res.status(403).json({ success: false, code: 'ACCOUNT_LOCAL_ONLY', error: '登入 YouTube Music 只能在這台電腦上的面板操作。' });
  }
  return next();
}

function accountUnavailable(res) {
  return res.status(503).json({ success: false, code: 'ACCOUNT_UNAVAILABLE' });
}

router.get('/player/account', requirePin, desktopOnly, async (req, res) => {
  const service = account();
  if (!service) return accountUnavailable(res);
  const status = await service.refreshStatus();
  res.set('Cache-Control', 'no-store');
  // 直播匯入的確認視窗只讀本機狀態，尚未取得同意，不觸發帳號歌單請求。
  if (req.query?.statusOnly === '1') {
    const { signedIn, signingIn, sessionGeneration, code, outcome } = status;
    return res.json({ success: true, account: { signedIn, signingIn, sessionGeneration, code, outcome } });
  }
  service.ensurePlaylistsOnce();
  res.json({ success: true, account: service.publicStatus ? service.publicStatus() : status });
});

router.post('/player/account/sign-in', requirePin, desktopOnly, async (req, res) => {
  const service = account();
  if (!service) return accountUnavailable(res);
  const result = await service.signIn();
  res.status(result.ok ? 202 : 409).json({ success: result.ok === true, code: result.code || null, account: service.publicStatus() });
});

router.post('/player/account/cancel', requirePin, desktopOnly, async (req, res) => {
  const service = account();
  if (!service) return accountUnavailable(res);
  const result = await service.cancelSignIn();
  res.json({ success: true, wasRunning: !!result.wasRunning });
});

router.post('/player/account/sign-out', requirePin, desktopOnly, async (req, res) => {
  const service = account();
  if (!service) return accountUnavailable(res);
  const result = await service.signOut();
  res.status(result.ok ? 200 : 500).json({ success: result.ok === true, code: result.code || null, account: service.publicStatus() });
});

router.post('/player/account/playlists/refresh', requirePin, desktopOnly, async (req, res) => {
  const service = account();
  if (!service) return accountUnavailable(res);
  const status = await service.loadPlaylists();
  res.json({ success: !status.playlistsCode, code: status.playlistsCode || null, account: status });
});

router.post('/player/account/playlists/:id/open', requirePin, desktopOnly, async (req, res) => {
  const player = service();
  if (!player) return unavailable(res);
  const id = String(req.params.id || '');
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(id)) return res.status(400).json({ success: false, code: 'INVALID_PLAYLIST' });
  try {
    const result = await player.openAccountPlaylist(id);
    if (!result.ok) return res.status(result.code === 'NOT_FOUND' ? 404 : 400).json({ success: false, code: result.code });
    res.json({ success: true, playlist: result.playlist });
  } catch (err) {
    // 錯誤訊息可能帶著 yt-dlp 的指令列（含暫時 cookies 檔的路徑）：只記代碼，不回傳原文。
    log.warn(`讀取帳號歌單失敗（${err?.code || 'PLAYLIST_READ_FAILED'}）`);
    res.status(502).json({ success: false, code: err?.code === 'NOT_SIGNED_IN' ? 'NOT_SIGNED_IN' : 'PLAYLIST_READ_FAILED' });
  }
});

module.exports = router;
