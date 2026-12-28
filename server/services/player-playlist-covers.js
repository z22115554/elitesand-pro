'use strict';

/**
 * 播放模式左欄「我的歌單」的封面：把帳號歌單的封面圖下載一份到本機，面板一律用本機網址顯示。
 *
 * - 為什麼不讓面板直接載 Google 的圖：播放模式的封面都是同源（背景配色要讀封面像素，跨網域讀不到），
 *   也不想每次打開面板都去跟 Google 要圖。
 * - 下載用一般的匿名請求（不帶任何 cookie），只接受登入模組認得的 Google 圖片網域，不跟隨轉址，
 *   只收 JPEG／PNG／WebP、有大小上限。失敗就沒有封面，面板照舊畫底色。
 * - 歌單不在清單裡了就刪掉它的封面；登出時整個資料夾清空。
 */

const { createHash } = require('node:crypto');
const fs = require('fs');
const path = require('path');
const { THUMBNAIL_HOSTS } = require('./youtube-account/playlists');
const { safeRemove } = require('../utils/safe-remove');

const ID_PATTERN = /^[A-Za-z0-9_-]{2,64}$/;
const FILE_PATTERN = /^([A-Za-z0-9_-]{2,64})\.(jpg|png|webp)$/;
const EXTENSIONS = ['jpg', 'png', 'webp'];
const DEFAULT_MAX_BYTES = 1.5 * 1024 * 1024;

function allowedUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (!THUMBNAIL_HOSTS.some((pattern) => pattern.test(url.hostname))) return null;
    return url.toString();
  } catch (_) {
    return null;
  }
}

/** 看檔頭決定副檔名；不是這三種圖就回 null。 */
function imageExtension(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function createPlaylistCovers({
  dir = null,
  fetchImpl = (...args) => globalThis.fetch(...args),
  maxBytes = DEFAULT_MAX_BYTES,
  timeoutMs = 8000,
} = {}) {
  const sourceById = new Map(); // id → 下載時用的網址（換了網址就重抓）
  let index = null; // id → { file, version }：面板每次要狀態都會問，不要每次都讀硬碟
  let running = null;

  function loadIndex() {
    if (index) return index;
    index = new Map();
    let names = [];
    try { names = dir ? fs.readdirSync(dir) : []; } catch (_) { names = []; }
    for (const name of names) {
      const match = name.match(FILE_PATTERN);
      if (!match) continue;
      const file = path.join(dir, name);
      try {
        // 重開時沿用既有檔案，不逐張讀圖計算雜湊。
        const { size, mtimeMs } = fs.statSync(file);
        index.set(match[1], { file, version: `disk-${size}-${mtimeMs}` });
      } catch (_) { /* 讀不到就當沒有 */ }
    }
    return index;
  }

  function fileFor(rawId) {
    const id = String(rawId || '');
    if (!dir || !ID_PATTERN.test(id)) return null;
    return loadIndex().get(id)?.file || null;
  }

  /** 面板用的本機網址；換了圖時不命中舊圖的瀏覽器快取。 */
  function urlFor(rawId) {
    const id = String(rawId || '');
    if (!dir || !ID_PATTERN.test(id)) return null;
    const entry = loadIndex().get(id);
    return entry ? `/api/player/playlist-cover/${encodeURIComponent(id)}?v=${entry.version}` : null;
  }

  function removeOtherFormats(id, keepExt) {
    for (const ext of EXTENSIONS) {
      if (ext === keepExt) continue;
      try { fs.unlinkSync(path.join(dir, `${id}.${ext}`)); } catch (_) { /* 本來就沒有或刪不掉 */ }
    }
  }

  async function download(id, url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { redirect: 'error', signal: controller.signal, credentials: 'omit' });
      if (!response || !response.ok) return false;
      const declared = Number(response.headers?.get?.('content-length')) || 0;
      if (declared > maxBytes) return false;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > maxBytes) return false;
      const ext = imageExtension(buffer);
      if (!ext) return false;
      const version = createHash('sha256').update(buffer).digest('base64url');
      fs.mkdirSync(dir, { recursive: true });
      const target = path.join(dir, `${id}.${ext}`);
      const temp = `${target}.part`;
      fs.writeFileSync(temp, buffer);
      // Keep the published cover until its replacement has actually landed.
      fs.renameSync(temp, target);
      loadIndex().set(id, { file: target, version });
      removeOtherFormats(id, ext);
      return true;
    } catch (_) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 對齊目前的帳號歌單：[{ id, thumbnailUrl }]。缺的、換了網址的才下載（一次一張）；
   * 不在清單裡的刪掉。回傳有沒有任何封面變了。
   */
  function sync(list) {
    if (!dir) return Promise.resolve(false);
    const wanted = new Map();
    for (const entry of Array.isArray(list) ? list : []) {
      const id = String(entry?.id || '');
      const url = allowedUrl(entry?.thumbnailUrl);
      if (ID_PATTERN.test(id) && url) wanted.set(id, url);
    }
    const previous = running || Promise.resolve();
    const mine = previous.catch(() => {}).then(async () => {
      let changed = false;
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { names = []; }
      for (const name of names) {
        const match = name.match(FILE_PATTERN);
        if (match && wanted.has(match[1])) continue;
        try { fs.unlinkSync(path.join(dir, name)); changed = true; } catch (_) { /* 刪不掉就算了 */ }
        if (match) { sourceById.delete(match[1]); loadIndex().delete(match[1]); }
      }
      for (const [id, url] of wanted) {
        if (fileFor(id)) {
          if (!sourceById.has(id)) { sourceById.set(id, url); continue; } // 上次開程式抓的，先沿用
          if (sourceById.get(id) === url) continue;
        }
        if (await download(id, url)) { sourceById.set(id, url); changed = true; }
      }
      return changed;
    });
    running = mine;
    return mine.finally(() => { if (running === mine) running = null; });
  }

  /** 登出：整個資料夾清空。 */
  async function clear() {
    if (running) { try { await running; } catch (_) { /* 照樣清 */ } }
    sourceById.clear();
    index = new Map();
    if (!dir) return;
    // 中文路徑安全的刪除（見 server/utils/safe-remove.js）。
    try { safeRemove(dir); } catch (_) { /* 本來就沒有或刪不掉 */ }
  }

  return { sync, clear, fileFor, urlFor };
}

module.exports = { createPlaylistCovers, imageExtension, allowedUrl };
