/**
 * 歌詞相關 socket 事件
 *
 * 涵蓋：每首歌的時間偏移（offset）、歌詞外觀/位置設定、手動歌詞覆蓋（貼上/上傳）。
 */

const { isDeepStrictEqual } = require('node:util');
const OpenCC = require('opencc-js');
const { createLogger } = require('../../utils/logger');
const { LyricsEngine } = require('../../services/lyrics-engine');
const { parseOffset } = require('../../services/lrc-parser');
const AudioProcessor = require('../../services/audio-processor');
const { addRomanization, needsRomanization } = require('../../services/romanizer');
const { sanitizeParsedLyrics, sanitizeJsonObject, MAX_LYRICS_LENGTH, MAX_OFFSET_MS, lrcDefaultOffset, KNOWN_LYRIC_SOURCES } = require('../../utils/track-schema');
const path = require('path');
const fs = require('fs');
const lyricOffsetSync = require('../../services/lyric-offset-sync');
const libraryStore = require('../../services/library-store');
const autoSync = require('../../services/auto-sync');
const preciseSync = require('../../services/precise-sync');
const alignModel = require('../../services/align-model-jobs');
const alignRuntime = require('../../services/align-runtime-provider');
const { emitToControlClients } = require('../../utils/socket-broadcast');
const { downloadsDir } = require('../../utils/app-paths');
const { isTemplateOff, resolveTemplateId } = require('../../utils/seasonal-templates');

// 自動對時同一首只跑一次（連點、兩台遙控器同時按）；跨 socket 共用。
const autoSyncRunning = new Map();
// 每首最近一次自動對時套用前的狀態，給「還原」用（記憶體內，重開就沒有）
const autoSyncUndo = new Map();
const AUTO_SYNC_SEARCH_TIMEOUT_MS = 25000;

const MAX_XIEYIN_OVERRIDE_LENGTH = 500;

const log = createLogger('Socket');

// 使用者還在按 +/-0.1s 微調時不要每按一下就送一次；等 10 秒沒再變動才算「定案值」。
const LYRIC_OFFSET_SYNC_DEBOUNCE_MS = 10000;

// 歌曲庫逐字升級：同一首同時只跑一次；新舊歌詞至少要有這個比例的行相同才換。
const wordUpgradeRunning = new Set();
const WORD_UPGRADE_MIN_OVERLAP = 0.5;

// 比對前一律轉成簡體：酷狗／QQ 的逐字歌詞是簡體，舊的逐句歌詞（Apple、LRCLIB）常是繁體。
// 不轉的話同一首歌一行都對不上，被標成「歌詞可能不對」。繁→簡是多對一，比簡→繁穩定（刮／颳、后／後）。
const toSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });

/** 新歌詞裡有多少比例的行，在舊歌詞（原文或譯文）裡找得到同樣的字（忽略空白、標點、大小寫、簡繁）。 */
function lyricsOverlapRatio(oldLines, newLines) {
  const norm = (value) => toSimplified(String(value || '')).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const known = new Set();
  for (const line of oldLines || []) {
    if (!line) continue;
    for (const value of [line.text, line.translation]) {
      const key = norm(value);
      if (key) known.add(key);
    }
  }
  if (known.size === 0) return 1; // 舊的沒有可比對的字（例如只有空殼）：不擋
  const candidates = (newLines || []).map((line) => norm(line && line.text)).filter(Boolean);
  if (candidates.length === 0) return 0;
  return candidates.filter((key) => known.has(key)).length / candidates.length;
}

// lyricsKey：調整當下這首用的歌詞來源類別（10 秒後才送，來源要在排程時就記下來）。
function scheduleLyricOffsetSync(ctx, trackId, offsetMs, lyricsKey = null) {
  const timers = ctx.lyricOffsetSyncTimers;
  const existing = timers.get(trackId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    timers.delete(trackId);
    lyricOffsetSync.submitOffset({ videoId: trackId, offsetMs, lyricsKey })
      .catch((error) => log.warn(`歌詞偏移回饋送出失敗：${error.message}`));
  }, LYRIC_OFFSET_SYNC_DEBOUNCE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  timers.set(trackId, timer);
}

function cancelLyricOffsetSync(ctx, trackId) {
  const existing = ctx.lyricOffsetSyncTimers.get(trackId);
  if (existing) {
    clearTimeout(existing);
    ctx.lyricOffsetSyncTimers.delete(trackId);
  }
}

const { TEMPLATE_IDS: LYRIC_TEMPLATES, sanitizeLyricPosition } = require('../../../public/js/lyric-template-defaults');
const { sanitize: sanitizeAudioViz } = require('../../../public/js/audio-viz-settings');
// 已安裝的客製模板 id 由這個 store 在執行期加進 LYRIC_TEMPLATES（同一個陣列參照）。
const customTemplateStore = () => require('../../services/custom-template-store').getCustomTemplateStore();

function sanitizeParticleSettings(settings) {
  if (settings.particleVerticalPosition !== undefined && !['top', 'middle', 'bottom'].includes(settings.particleVerticalPosition)) delete settings.particleVerticalPosition;
  if (settings.particleOrient !== undefined && !['horizontal', 'vertical'].includes(settings.particleOrient)) delete settings.particleOrient;
  // 2026-09-12：particleEntrance 重新開放——不是原本 demo 那個「逐一挑聚散風格」的旋鈕，
  // 是新的二選一：'auto'（風／雨／渦流／雙束四種逐句輪替，預設）｜'quaddrift'（全部改用
  // 從直書句流搬來的「四相漂字」整字進場，退場仍走原本的塵粒散開）。
  if (settings.particleEntrance !== undefined && !['auto', 'quaddrift'].includes(settings.particleEntrance)) delete settings.particleEntrance;
  // 其餘仍是已移除的舊旋鈕：動態只吃系統偏好；安全區與陰影開關改用共用機制（邊距／描邊陰影）。
  for (const k of ['particleReduced', 'particleSafe', 'particleShadow']) {
    if (settings[k] !== undefined) delete settings[k];
  }
}

function sanitizeLyricTemplateSettings(value) {
  if (!value || typeof value !== 'object') return undefined;
  const out = {};
  LYRIC_TEMPLATES.forEach((id) => {
    if (value[id] && typeof value[id] === 'object') {
      out[id] = { ...value[id], template: id };
      sanitizeParticleSettings(out[id]);
      sanitizeLyricPosition(out[id], id);
      delete out[id].lyricTemplateSettings;
      delete out[id].lyricPresets;
      if (id === 'columnflow' && out[id].columnflowVariant && !['sen', 'fuda'].includes(out[id].columnflowVariant)) {
        delete out[id].columnflowVariant;
      }
      if (id === 'columnflow' && out[id].columnflowEntrance && !['native', 'drift'].includes(out[id].columnflowEntrance)) {
        delete out[id].columnflowEntrance;
      }
      if (id === 'columnflow' && out[id].columnflowPlacement && !['left', 'right', 'split'].includes(out[id].columnflowPlacement)) {
        delete out[id].columnflowPlacement;
      }
      if (id === 'jizura' && out[id].jizuraPlacement && !['sides', 'full', 'bottom'].includes(out[id].jizuraPlacement)) {
        delete out[id].jizuraPlacement;
      }
      if (id === 'jizura' && out[id].jizuraMotion && !['smooth', 'koma'].includes(out[id].jizuraMotion)) {
        delete out[id].jizuraMotion;
      }
      if (id === 'jizura' && out[id].jizuraParts && !['base', 'extended'].includes(out[id].jizuraParts)) {
        delete out[id].jizuraParts;
      }
      if (id === 'jizura' && out[id].jizuraHorrorLevel && !['accent', 'dense'].includes(out[id].jizuraHorrorLevel)) {
        delete out[id].jizuraHorrorLevel;
      }
      if (id === 'jizura' && out[id].jizuraInterlude && !['auto', 'rings', 'off', 'beats'].includes(out[id].jizuraInterlude)) {
        delete out[id].jizuraInterlude;
      }
      if (id === 'jizura' && out[id].jizuraBgSwitch !== undefined && !['section', 'line'].includes(out[id].jizuraBgSwitch)) delete out[id].jizuraBgSwitch;
      // 後景方案：depth＝背景＋裝飾＋背後大字（預設）｜center＝背景＋裝飾＋文字PV 置中
      if (id === 'jizura' && out[id].jizuraBackMode !== undefined && !['depth', 'center'].includes(out[id].jizuraBackMode)) delete out[id].jizuraBackMode;
      // 後景「置中PV」的種子：same（預設）｜different
      if (id === 'jizura' && out[id].jizuraBackSeed !== undefined && !['same', 'different'].includes(out[id].jizuraBackSeed)) delete out[id].jizuraBackSeed;
      // 後景「置中PV」的間奏畫面：follow（跟前景，預設）｜auto｜rings｜off｜beats
      if (id === 'jizura' && out[id].jizuraBackInterlude !== undefined && !['follow', 'auto', 'rings', 'off', 'beats'].includes(out[id].jizuraBackInterlude)) delete out[id].jizuraBackInterlude;
      if (id === 'jizura' && out[id].jizuraOriginal !== undefined && typeof out[id].jizuraOriginal !== 'boolean') delete out[id].jizuraOriginal;
      if (id === 'jizura' && out[id].jizuraFlashy !== undefined && typeof out[id].jizuraFlashy !== 'boolean') delete out[id].jizuraFlashy;
      if (id === 'jizura' && out[id].jizuraFlair !== undefined && !['auto', 'restrained', 'ornate', 'full'].includes(out[id].jizuraFlair)) delete out[id].jizuraFlair;
      if (id === 'jizura') {
        for (const key of ['jizuraHeavy', 'jizuraLarge', 'jizuraHorror', 'jizuraHorrorPalette', 'jizuraBackLayer']) {
          if (out[id][key] !== undefined && typeof out[id][key] !== 'boolean') delete out[id][key];
        }
        // 後景濃淡（整層不透明度 %）：20–100 的整數
        if (out[id].jizuraBackOpacity !== undefined
          && (!Number.isInteger(out[id].jizuraBackOpacity) || out[id].jizuraBackOpacity < 20 || out[id].jizuraBackOpacity > 100)) {
          delete out[id].jizuraBackOpacity;
        }
        // 角色區域（千分比）：0–1000 的整數；寬高至少 50；整個框要在畫面內
        for (const [key, min] of [['jizuraAvatarX', 0], ['jizuraAvatarY', 0], ['jizuraAvatarW', 50], ['jizuraAvatarH', 50]]) {
          if (out[id][key] !== undefined && (!Number.isInteger(out[id][key]) || out[id][key] < min || out[id][key] > 1000)) delete out[id][key];
        }
        if (Number.isInteger(out[id].jizuraAvatarX) && Number.isInteger(out[id].jizuraAvatarW) && out[id].jizuraAvatarX + out[id].jizuraAvatarW > 1000) { delete out[id].jizuraAvatarX; delete out[id].jizuraAvatarW; }
        if (Number.isInteger(out[id].jizuraAvatarY) && Number.isInteger(out[id].jizuraAvatarH) && out[id].jizuraAvatarY + out[id].jizuraAvatarH > 1000) { delete out[id].jizuraAvatarY; delete out[id].jizuraAvatarH; }
        // 前景／後景整層大小（%）：50–150 的整數
        for (const key of ['jizuraFrontScale', 'jizuraBackScale']) {
          if (out[id][key] !== undefined && (!Number.isInteger(out[id][key]) || out[id][key] < 50 || out[id][key] > 150)) delete out[id][key];
        }
        // 頭臉框（千分比）：0–1000 的整數；寬高至少 30；整個框要在畫面內
        for (const [key, min] of [['jizuraHeadX', 0], ['jizuraHeadY', 0], ['jizuraHeadW', 30], ['jizuraHeadH', 30]]) {
          if (out[id][key] !== undefined && (!Number.isInteger(out[id][key]) || out[id][key] < min || out[id][key] > 1000)) delete out[id][key];
        }
        if (Number.isInteger(out[id].jizuraHeadX) && Number.isInteger(out[id].jizuraHeadW) && out[id].jizuraHeadX + out[id].jizuraHeadW > 1000) { delete out[id].jizuraHeadX; delete out[id].jizuraHeadW; }
        if (Number.isInteger(out[id].jizuraHeadY) && Number.isInteger(out[id].jizuraHeadH) && out[id].jizuraHeadY + out[id].jizuraHeadH > 1000) { delete out[id].jizuraHeadY; delete out[id].jizuraHeadH; }
      }
      if (id === 'columnflow' && out[id].columnflowMaxLines !== undefined) {
        if (!Number.isInteger(out[id].columnflowMaxLines) || out[id].columnflowMaxLines < 1 || out[id].columnflowMaxLines > 6) {
          delete out[id].columnflowMaxLines;
        }
      }
    }
  });
  return out;
}

function sanitizeLyricPresets(value) {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((p) => p && typeof p.name === 'string' && p.settings && typeof p.settings === 'object')
    .slice(0, 24)
    .map((p, i) => ({
      id: String(p.id || Date.now() + '-' + i),
      name: p.name.slice(0, 40),
      settings: sanitizeLyricPosition({ ...p.settings }, p.settings.template),
    }));
}

/**
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 * @param {ReturnType<import('../../state/app-state').createAppState>} ctx
 */
const normLyricSource = (value) => (KNOWN_LYRIC_SOURCES.includes(value) ? value : 'manual');

function registerLyricsHandlers(io, socket, ctx) {
  const {
    playState, trackOffsets, manualLyricsCache,
    persistState, broadcastState,
  } = ctx;

  // 目前播放中或清單裡對應 trackId 的所有 track 物件（currentTrack 與 playlist 項可能不同參照）。
  const tracksById = (trackId) => {
    const list = [];
    if (playState.currentTrack && playState.currentTrack.id === trackId) list.push(playState.currentTrack);
    for (const t of (Array.isArray(playState.playlist) ? playState.playlist : [])) {
      if (t && t.id === trackId && !list.includes(t)) list.push(t);
    }
    return list;
  };
  const lyricsSourceOf = (trackId) => {
    const t = tracksById(trackId)[0];
    return (t && t.lyricsSource) || '';
  };
  // 把某個偏移值記進「該 track × 該來源」的桶子（換來源後切回來時可還原）。
  const rememberOffsetForSource = (trackId, source, ms) => {
    if (!source) return;
    for (const t of tracksById(trackId)) {
      t.lyricsOffsetsBySource = { ...(t.lyricsOffsetsBySource || {}), [source]: ms };
    }
  };

  const emitLiveTrackChange = (event, data) => {
    if (ctx.isReadOnlyProjected?.()) emitToControlClients(io, event, data);
    else io.emit(event, data);
  };
  const notifyPlayerLibraryLyrics = (trackId) => {
    if (ctx.isReadOnlyProjected?.()) ctx.playerMode?.onLibraryLyricsUpdated?.({ trackId });
  };
  const emitOffsetUpdate = (trackId, offset) => {
    emitLiveTrackChange('offset:update', { trackId, offset });
    if (ctx.isReadOnlyProjected?.()) ctx.playerMode?.onLibraryOffsetUpdated?.(trackId);
  };

  // 比對最後的值看不出「重置到相同的數字」或原地修改諧音，手動操作時直接讓舊的對時失效。
  const markSyncChanged = (trackId, { readingOnly = false } = {}) => {
    const running = autoSyncRunning.get(trackId);
    if (running) running.changed = true;
    const undo = autoSyncUndo.get(trackId);
    if (undo && (!readingOnly || undo.lyrics)) undo.changed = true;
  };

  // ─── 時間偏移控制 ───

  socket.on('offset:adjust', (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      log.warn('offset:adjust 收到無效 payload');
      return;
    }
    const { trackId, delta } = data;

    // 驗證 trackId 為字串
    if (!trackId || typeof trackId !== 'string') {
      log.warn(`offset:adjust 收到無效的 trackId: ${trackId}`);
      return;
    }
    // 驗證 delta 為數字
    if (typeof delta !== 'number' || !isFinite(delta)) {
      log.warn(`offset:adjust 收到無效的 delta: ${delta}`);
      return;
    }

    // 限制的是「調整後的總偏移」，不是單次 delta——先前只夾住單次 delta，累積多次小幅微調
    // （±0.1s／±0.5s 按鈕）就能繞過上限，跟「對齊第一句」一次到位卻被砍掉的結果不一致。
    const currentOffset = trackOffsets.get(trackId) ?? lrcDefaultOffset(tracksById(trackId)[0] || libraryStore.getEntry(trackId));
    const newOffset = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, currentOffset + delta));
    markSyncChanged(trackId);
    trackOffsets.set(trackId, newOffset);

    // 如果是當前播放的歌曲，更新即時 offset
    if (playState.currentTrack && playState.currentTrack.id === trackId) {
      playState.currentOffset = newOffset;
    }

    rememberOffsetForSource(trackId, lyricsSourceOf(trackId), newOffset);

    log.info(`Offset 調整: ${trackId}: ${currentOffset}ms → ${newOffset}ms (Δ${delta}ms)`);

    emitOffsetUpdate(trackId, newOffset);
    // offset:update 是所有即時端都已訂閱的細粒度事件；不再讓連按對齊鍵
    // 夾帶完整 state:sync，重連時仍會從已更新的 playState 取得正確初始值。
    persistState();
    scheduleLyricOffsetSync(ctx, trackId, newOffset, lyricOffsetSync.lyricsKeyFor(tracksById(trackId)[0]));
  });

  socket.on('offset:set', (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      log.warn('offset:set 收到無效 payload');
      return;
    }
    const { trackId, offset } = data;

    // 驗證 trackId 為字串
    if (!trackId || typeof trackId !== 'string') {
      log.warn(`offset:set 收到無效的 trackId: ${trackId}`);
      return;
    }
    // 驗證 offset 為數字
    if (typeof offset !== 'number' || !isFinite(offset)) {
      log.warn(`offset:set 收到無效的 offset: ${offset}`);
      return;
    }

    markSyncChanged(trackId);
    const clampedOffset = setTrackOffset(trackId, offset);
    log.info(`Offset 設定: ${trackId}: ${clampedOffset}ms`);
    scheduleLyricOffsetSync(ctx, trackId, clampedOffset, lyricOffsetSync.lyricsKeyFor(tracksById(trackId)[0]));
  });

  function setTrackOffset(trackId, offset) {
    const clampedOffset = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, offset));
    trackOffsets.set(trackId, clampedOffset);
    if (playState.currentTrack && playState.currentTrack.id === trackId) {
      playState.currentOffset = clampedOffset;
    }
    rememberOffsetForSource(trackId, lyricsSourceOf(trackId), clampedOffset);
    emitOffsetUpdate(trackId, clampedOffset);
    persistState();
    return clampedOffset;
  }

  // 批次升級逐字歌詞會直接換清單和歌曲庫的原文，沒有手動歌詞快取可供比對。
  function matchesLibraryLyrics(trackId, snapshot) {
    const latest = tracksById(trackId)[0] || libraryStore.getEntry(trackId);
    return !!latest && (latest.lyrics || '') === snapshot.lyrics
      && (latest.lyricsType || 'lrc') === snapshot.lyricsType
      && normLyricSource(latest.lyricsSource || 'manual') === snapshot.source
      && lrcDefaultOffset(latest) === snapshot.fileOffset;
  }

  function rememberAutoSyncUndo(trackId, previousOffsetMs, appliedOffsetMs, lyrics, snapshot) {
    const appliedLyrics = manualLyricsCache.get(trackId);
    autoSyncUndo.set(trackId, {
      offsetMs: previousOffsetMs, appliedOffsetMs, lyrics, appliedLyrics,
      librarySnapshot: appliedLyrics ? null : snapshot,
    });
  }

  // 自動對時：用 AI 分離出的人聲算整首偏移（services/auto-sync.js）。只有高信心才套用，
  // 低信心時不動任何東西。人聲檔是前提——沒有就回 NEEDS_SEPARATION，由面板走既有的分離流程。
  // 目前的歌詞對不上時，再搜其他歌詞來源（逐字歌詞優先），找到能可靠對上的才換過去。
  // 裝了「精準對時」元件（中文歌）時多兩件事：上面兩步都只看人聲活動、都對不上時，改用模型
  // 「聽得出唱什麼」的證據再判斷一次（目前的歌詞優先，再來其他來源）；整首對上之後，
  // 版本不同（間奏長短不一）而差超過 0.3 秒的句子逐句校正。
  // 不送社群偏移回饋：這個值不是人聽過確認的。
  socket.on('offset:auto', async (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const trackId = data && typeof data === 'object' ? data.trackId : null;
    if (!trackId || typeof trackId !== 'string') return reply({ ok: false, code: 'INVALID_TRACK' });
    // 不在播放清單裡的歌（歌曲庫批次建練唱音軌）就用歌曲庫的資料
    const track = tracksById(trackId)[0] || libraryStore.getEntry(trackId);
    if (!track) return reply({ ok: false, code: 'TRACK_NOT_FOUND' });
    // 批次（建練唱音軌）不動使用者標成「已對時」的歌；手動按自動對時則照做
    if (data.skipConfirmed && ctx.trackSyncConfirmed && ctx.trackSyncConfirmed.has(trackId)) return reply({ ok: true, applied: false, reason: 'CONFIRMED' });
    const manual = manualLyricsCache.get(trackId);
    // 在歌詞時間軸編輯器親手對過時間／改過字的歌：自動流程（匯入後、練唱建音軌、歌曲庫批次）整首不碰；
    // 使用者在這首按「自動對時」時只調整首偏移，不換歌詞來源、不逐句校正（見 handEdited 的分支）。
    const handEdited = manual ? manual.edited === true : libraryStore.getEntry(trackId)?.lyricsEdited === true;
    if (handEdited && data.explicit !== true) return reply({ ok: true, applied: false, reason: 'HAND_EDITED' });
    let lines = manual?.parsedLyrics || track.parsedLyrics;
    if (!Array.isArray(lines) || !lines.length) {
      const raw = manual?.lyrics || track.lyrics || '';
      const type = manual?.lyricsType || track.lyricsType;
      lines = LyricsEngine.parseByType(raw, type);
    }
    const vocalsFile = track.vocalsFile || libraryStore.getEntry(trackId)?.vocalsFile;
    // 只接受 downloadsDir 底下的單純檔名（跟 /audio/:filename 同一條規則）
    const vocalsPath = vocalsFile && path.basename(vocalsFile) === vocalsFile ? path.join(downloadsDir, vocalsFile) : null;
    if (!vocalsPath || !fs.existsSync(vocalsPath)) return reply({ ok: false, code: 'NEEDS_SEPARATION' });
    if (autoSyncRunning.has(trackId)) return reply({ ok: false, code: 'BUSY' });
    const previousOffsetMs = trackOffsets.has(trackId) ? trackOffsets.get(trackId) : null;
    const currentLyrics = manual?.lyrics || track.lyrics || '';
    const currentSource = normLyricSource(manual?.source || track.lyricsSource || 'manual');
    const snapshot = {
      lyrics: currentLyrics,
      lyricsType: manual?.lyricsType || track.lyricsType || 'lrc',
      source: currentSource,
      fileOffset: lrcDefaultOffset(track),
    };
    // 模型或搜尋其他來源都要花時間：這段期間使用者若自己換了歌詞或調了偏移，不可再拿舊的判斷蓋掉。
    const run = { changed: false };
    const changedMeanwhile = () => {
      if (run.changed || manualLyricsCache.get(trackId) !== manual
        || (trackOffsets.has(trackId) ? trackOffsets.get(trackId) : null) !== previousOffsetMs
        || (data.skipConfirmed && ctx.trackSyncConfirmed?.has(trackId))) return true;
      return !manual && !matchesLibraryLyrics(trackId, snapshot);
    };
    autoSyncRunning.set(trackId, run);
    // 匿名統計（EULA §7.9(b)，2.4.0 起）：真的開始對一首有人聲檔的歌做自動對時
    try { require('../../services/usage-telemetry').recordFeature('auto_sync'); } catch (_) { /* 不影響對時 */ }
    try {
      // 鐵則 12：ffmpeg 一律排進共用佇列，不跟匯入轉碼同時跑（兩邊各解一首 15 分鐘的音檔很吃記憶體）。
      const samples = await AudioProcessor.runFfmpegQueued(() => autoSync.decodeMono(vocalsPath));
      const stat = fs.statSync(vocalsPath);
      const model = {
        ready: alignRuntime.isAvailable(),
        cacheKey: `${vocalsPath}|${stat.size}|${stat.mtimeMs}`,
      };
      const hasTimestamps = lines.some((l) => l && l.time > 0);
      const chinese = (list) => model.ready && preciseSync.isChineseLyrics(list);
      // 既有用戶只在手動操作並同意後，才由 PIN 保護的下載 API 啟動安裝。
      const preciseInstalling = !handEdited && !model.ready && preciseSync.isChineseLyrics(lines) && alignRuntime.isInstalling();

      const current = hasTimestamps ? autoSync.estimateOffset(samples, lines) : { accepted: false, reason: 'NO_TIMESTAMPS' };
      // 套用到目前這份歌詞（只改偏移，或連同逐句校正）
      const applyToCurrent = async (plan) => {
        const retimed = handEdited ? null : await retimeWithModel(samples, model.cacheKey, lines, plan);
        if (changedMeanwhile()) {
          log.info(`自動對時未套用: ${trackId}: 對時期間歌詞或偏移被改過`);
          return reply({ ok: true, applied: false, reason: 'CHANGED' });
        }
        if (retimed) applyManualLyrics(trackId, currentLyrics, snapshot.lyricsType, retimed.lines, currentSource);
        const offsetMs = setTrackOffset(trackId, plan.offsetMs);
        const previousLyrics = retimed ? { ...snapshot, parsedLyrics: lines } : null;
        rememberAutoSyncUndo(trackId, previousOffsetMs, offsetMs, previousLyrics, snapshot);
        if (retimed) notifyPlayerLibraryLyrics(trackId);
        log.info(`自動對時: ${trackId}: ${previousOffsetMs ?? '無'} → ${offsetMs}ms (${plan.how})${retimed ? `，逐句校正 ${retimed.moved} 句` : ''}`);
        return reply({ ok: true, applied: true, offsetMs, retimedLines: retimed ? retimed.moved : 0, ...(handEdited ? { handEdited: true } : {}) });
      };
      if (current.method === 'piecewise' && handEdited) {
        return reply({ ok: true, applied: false, reason: 'VERSION_MISMATCH', handEdited: true });
      }
      if (current.accepted) {
        return await applyToCurrent({ ...current, how: `z=${current.peakZ.toFixed(1)}, k=${current.peakRatio.toFixed(2)}, ${current.method}` });
      }
      // 手動對時的歌：目前這份歌詞對不上就停在這裡，不搜其他來源、不用模型換歌詞
      if (handEdited) {
        log.info(`自動對時未套用: ${trackId}: 手動對時的歌只試整首偏移（${current.reason}）`);
        return reply({ ok: true, applied: false, reason: current.reason, handEdited: true });
      }

      socket.emit('offset:auto-progress', { trackId, stage: 'sources' });
      const found = await findAlignedSource(samples, track, currentLyrics, model);
      let candidate = found.best;
      const verifyCurrent = hasTimestamps && ['LOW_CONFIDENCE', 'VERSION_MISMATCH'].includes(current.reason);
      const refineCurrent = (center, windowMs, original) => autoSync.refineOffsetNear(samples, lines, center, windowMs, original);
      if (!candidate && verifyCurrent && alignModel.hasSenseVoice()) {
        const language = preciseSync.detectLanguage(lines);
        if (language && language !== 'zh') {
          socket.emit('offset:auto-progress', { trackId, stage: 'precise' });
          const versions = [{ key: 'current', lines: preciseSync.toWorkerLines(lines, language) }];
          const scores = await alignModel.analyzeGlobal(samples, model.cacheKey, versions, language);
          const result = scores?.current;
          const offsetMs = preciseSync.currentModelOffset(result, current, language, refineCurrent);
          if (Number.isFinite(offsetMs)) return await applyToCurrent({ offsetMs, how: 'SenseVoice ' + language });
        }
      }
      if (!candidate && model.ready) {
        const versions = [];
        if (verifyCurrent && chinese(lines)) versions.push({ key: 'current', lines: preciseSync.toWorkerLines(lines) });
        found.forModel.forEach((c, i) => versions.push({ key: String(i), lines: preciseSync.toWorkerLines(c.lines) }));
        if (versions.length) {
          socket.emit('offset:auto-progress', { trackId, stage: 'precise' });
          const results = await alignModel.analyzeGlobal(samples, model.cacheKey, versions);
          const r = results && results.current;
          const verified = preciseSync.currentModelOffset(r, current, 'zh', refineCurrent);
          if (Number.isFinite(verified)) {
            return await applyToCurrent({ offsetMs: verified, how: `精準對時 z=${r.peakZ.toFixed(1)}, k=${r.peakRatio.toFixed(2)}` });
          }
          const passing = [];
          found.forModel.forEach((c, i) => {
            const m = results && results[String(i)];
            if (!preciseSync.modelPasses(m)) return;
            const offsetMs = autoSync.refineOffsetNear(samples, c.lines, preciseSync.modelCenterMs(m), preciseSync.REFINE_WINDOW_MS);
            passing.push({ ...c, result: { ...c.result, accepted: true, offsetMs, peakZ: m.peakZ }, how: `精準對時 z=${m.peakZ.toFixed(1)}` });
          });
          passing.sort((x, y) => Number(y.wordLevel) - Number(x.wordLevel) || y.result.peakZ - x.result.peakZ);
          candidate = passing[0] || null;
        }
      }
      if (candidate && changedMeanwhile()) {
        log.info(`自動對時未套用: ${trackId}: 對時期間歌詞或偏移被改過`);
        return reply({ ok: true, applied: false, reason: 'CHANGED' });
      }
      if (candidate) {
        const retimed = await retimeWithModel(samples, model.cacheKey, candidate.lines, candidate.result);
        if (changedMeanwhile()) {
          log.info(`自動對時未套用: ${trackId}: 對時期間歌詞或偏移被改過`);
          return reply({ ok: true, applied: false, reason: 'CHANGED' });
        }
        const fileOffset = candidate.type === 'lrc' ? lrcDefaultOffset({ lrcOffset: parseOffset(candidate.lyrics) }) : 0;
        applyManualLyrics(trackId, candidate.lyrics, candidate.type, retimed ? retimed.lines : candidate.lines,
          normLyricSource(candidate.source), { fileOffset });
        const offsetMs = setTrackOffset(trackId, candidate.result.offsetMs);
        const previousLyrics = snapshot.lyrics || lines.length ? { ...snapshot, parsedLyrics: lines } : null;
        rememberAutoSyncUndo(trackId, previousOffsetMs, offsetMs, previousLyrics, snapshot);
        notifyPlayerLibraryLyrics(trackId);
        log.info(`自動對時換歌詞來源: ${trackId}: ${candidate.source}${candidate.wordLevel ? '（逐字）' : ''} → ${offsetMs}ms (${candidate.how})${retimed ? `，逐句校正 ${retimed.moved} 句` : ''}`);
        return reply({
          ok: true, applied: true, offsetMs, switchedSource: candidate.sourceLabel || candidate.source, wordLevel: candidate.wordLevel,
          retimedLines: retimed ? retimed.moved : 0,
        });
      }
      log.info(`自動對時未套用: ${trackId}: ${current.reason}`);
      // 中文歌、沒有精準對時元件：正在背景補裝就說裝好再試；自動補裝失敗過就提示去設定頁裝（元件只支援 Windows）
      const suggestPrecise = !model.ready && !preciseInstalling && process.platform === 'win32' && preciseSync.isChineseLyrics(lines);
      reply({ ok: true, applied: false, reason: current.reason, spreadMs: current.spreadMs ?? null, suggestPrecise, preciseInstalling });
    } catch (err) {
      log.warn(`自動對時失敗: ${trackId}: ${err.message}`);
      reply({ ok: false, code: 'ANALYSIS_FAILED' });
    } finally {
      autoSyncRunning.delete(trackId);
    }
  });

  // 整首偏移定了之後，逐句強制對齊；有把握的句子才改時間，都只是小修就回 null（只套偏移）。
  async function retimeWithModel(samples, cacheKey, lines, plan) {
    const { offsetMs, lineBaseOffsets } = plan;
    const step = plan.method === 'piecewise' ? plan : null;
    const baseline = step ? step.lines : lines;
    try {
      const language = preciseSync.isChineseLyrics(lines) ? 'zh' : preciseSync.detectLanguage(lines);
      if (!language || (language === 'zh' ? !alignRuntime.isAvailable() : !alignModel.hasSenseVoice())) return step;
      const alignment = await alignModel.alignLines(samples, cacheKey, preciseSync.toWorkerLines(lines, language),
        offsetMs, 8, lineBaseOffsets, language);
      if (!alignment) return step;
      // DP uses original timestamps. Vote against the corrected baseline so the step is applied once.
      const result = preciseSync.retimeLines(baseline, offsetMs, alignment, {
        onsetNear: autoSync.vocalOnsetFinder(samples), requireOnset: language !== 'zh',
      });
      if (!result.lines) return step;
      const moved = result.lines.filter((l, i) => l?.time !== lines[i]?.time).length;
      return { ...result, moved };
    } catch (err) {
      log.warn('精準對時失敗，保留人聲對時結果：' + err.message);
      return step;
    }
  }

  // 搜其他來源的歌詞，逐一用同一份人聲對時。可靠對上的候選裡逐字歌詞優先，其次看信心。
  // 對不上的中文候選另外交回去，讓呼叫端在需要時一次交給精準對時模型判斷。
  async function findAlignedSource(samples, track, currentLyrics, model) {
    let rows = [];
    let timeout;
    try {
      rows = await Promise.race([
        LyricsEngine.searchAllSources(track.artist || '', track.title || '', track.duration || 0),
        new Promise((resolve) => { timeout = setTimeout(() => resolve([]), AUTO_SYNC_SEARCH_TIMEOUT_MS); }),
      ]);
    } catch (err) {
      log.warn(`自動對時搜尋歌詞來源失敗: ${err.message}`);
      return { best: null, forModel: [] };
    } finally {
      clearTimeout(timeout);
    }
    const accepted = [];
    const forModel = [];
    for (const c of rows || []) {
      // 每個候選都要跑一次 FFT 對時（4 分鐘的歌約 0.3 秒）：中間讓出事件迴圈，
      // 不然候選一多，直播中的歌詞同步、OBS、HTTP 會整個卡住好幾秒。
      await new Promise((resolve) => setImmediate(resolve));
      if (!c || !c.lyrics || c.lyrics === currentLyrics || !['lrc', 'krc', 'srt'].includes(c.type)) continue;
      let parsed = Array.isArray(c.parsedLyrics) && c.parsedLyrics.length ? c.parsedLyrics
        : (c.type === 'krc' ? LyricsEngine.parseKrc(c.lyrics) : LyricsEngine.parseLrc(c.lyrics));
      parsed = sanitizeParsedLyrics(parsed) || [];
      if (!parsed.some((l) => l.time > 0)) continue;
      const result = autoSync.estimateOffset(samples, parsed);
      const entry = { ...c, lines: parsed, result, wordLevel: autoSync.isWordLevel(parsed) };
      if (result.accepted) accepted.push({ ...entry, how: `z=${result.peakZ.toFixed(1)}` });
      else if (result.reason !== 'VERSION_MISMATCH' && model && model.ready && preciseSync.isChineseLyrics(parsed)) forModel.push(entry);
    }
    accepted.sort((x, y) => Number(y.wordLevel) - Number(x.wordLevel) || y.result.peakZ - x.result.peakZ);
    return { best: accepted[0] || null, forModel };
  }

  // 還原上一次自動對時。偏移或歌詞已被手動改過，就保留使用者的新版本。
  socket.on('offset:auto-undo', (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const trackId = data && typeof data === 'object' ? data.trackId : null;
    const undo = trackId && autoSyncUndo.get(trackId);
    if (!undo) return reply({ ok: false, code: 'NOTHING_TO_UNDO' });
    const now = trackOffsets.has(trackId) ? trackOffsets.get(trackId) : null;
    if (undo.changed || now !== undo.appliedOffsetMs || manualLyricsCache.get(trackId) !== undo.appliedLyrics
      || (undo.librarySnapshot && !matchesLibraryLyrics(trackId, undo.librarySnapshot))) {
      autoSyncUndo.delete(trackId);
      return reply({ ok: false, code: 'CHANGED' });
    }
    autoSyncUndo.delete(trackId);
    if (undo.lyrics) {
      const { lyrics, lyricsType, parsedLyrics, source, fileOffset } = undo.lyrics;
      applyManualLyrics(trackId, lyrics, lyricsType, parsedLyrics, normLyricSource(source), { fileOffset });
    }
    if (undo.offsetMs == null) {
      trackOffsets.delete(trackId);
      const fileOffset = lrcDefaultOffset(tracksById(trackId)[0] || libraryStore.getEntry(trackId));
      rememberOffsetForSource(trackId, lyricsSourceOf(trackId), fileOffset);
      if (playState.currentTrack && playState.currentTrack.id === trackId) playState.currentOffset = fileOffset;
      emitOffsetUpdate(trackId, fileOffset);
      persistState();
    } else {
      setTrackOffset(trackId, undo.offsetMs);
    }
    if (undo.lyrics) notifyPlayerLibraryLyrics(trackId);
    log.info(`自動對時已還原: ${trackId}`);
    reply({ ok: true, restoredLyrics: !!undo.lyrics });
  });

  // 「這首已經對好時間」：只是給主播看的準備標記，不影響播放。只發給控制端（OBS 不需要）。
  socket.on('sync:confirm', (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    const { trackId, confirmed } = data;
    if (!trackId || typeof trackId !== 'string' || typeof confirmed !== 'boolean') return;
    const set = ctx.trackSyncConfirmed;
    if (!set) return;
    if (confirmed) set.add(trackId); else set.delete(trackId);
    emitToControlClients(io, 'sync:confirmed', { trackId, confirmed });
    persistState();
  });

  socket.on('offset:reset', (trackId) => {
    if (!trackId) return;

    markSyncChanged(trackId);
    trackOffsets.delete(trackId);
    cancelLyricOffsetSync(ctx, trackId);
    // 重置＝回到歌詞檔自帶的 [offset:]（沒有就是 0）；不然下次播放又會種回去，跟這裡顯示的 0 對不上。
    const fileOffset = lrcDefaultOffset(tracksById(trackId)[0] || libraryStore.getEntry(trackId));
    rememberOffsetForSource(trackId, lyricsSourceOf(trackId), fileOffset);
    if (fileOffset) trackOffsets.set(trackId, fileOffset);

    if (playState.currentTrack && playState.currentTrack.id === trackId) {
      playState.currentOffset = fileOffset;
    }

    log.info(`Offset 重置: ${trackId}`);
    emitOffsetUpdate(trackId, fileOffset);
    persistState();
  });

  // ─── 歌詞外觀/位置設定 ───

  socket.on('lyric-settings:update', (settings, ack) => {
    settings = sanitizeJsonObject(settings);
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      if (typeof ack === 'function') ack({ ok: false, error: '歌詞設定格式無效' });
      return;
    }
    // 排版模板白名單防呆：未知值不落地，避免顯示端收到無法辨識的模板 id
    if (settings.template && !LYRIC_TEMPLATES.includes(settings.template)) {
      delete settings.template;
    }
    // 季節限定模板下架期間：套用預設或舊預設帶進來也不可選到它
    if (isTemplateOff(settings.template)) settings.template = resolveTemplateId(settings.template);
    const templateSettings = sanitizeLyricTemplateSettings(settings.lyricTemplateSettings);
    sanitizeParticleSettings(settings);
    sanitizeLyricPosition(settings, settings.template || playState.lyricSettings.template);
    if (templateSettings) settings.lyricTemplateSettings = templateSettings;
    else delete settings.lyricTemplateSettings;
    // 客製模板：模板自己的設定（customOptions，含各模板快照裡的）依它 manifest 的宣告驗證；
    // 不是客製模板就不留。
    customTemplateStore().sanitizeLyricSettings(settings, playState.lyricSettings.template);
    // 手機只能套用預設，不管理清單。舊版手機會跟著外觀送回先前看到的整份清單。
    const lyricPresets = socket.clientType === 'remote' ? undefined : sanitizeLyricPresets(settings.lyricPresets);
    if (lyricPresets) settings.lyricPresets = lyricPresets;
    else delete settings.lyricPresets;
    // 動畫強度（folia 系模板用）白名單
    if (settings.animationIntensity && !['calm', 'normal', 'chaotic'].includes(settings.animationIntensity)) {
      delete settings.animationIntensity;
    }
    // 歌詞水平位置白名單
    if (settings.lyricPosition && !['center', 'left', 'right', 'split'].includes(settings.lyricPosition)) {
      delete settings.lyricPosition;
    }
    if (settings.columnflowVariant && !['sen', 'fuda'].includes(settings.columnflowVariant)) {
      delete settings.columnflowVariant;
    }
    if (settings.columnflowEntrance && !['native', 'drift'].includes(settings.columnflowEntrance)) {
      delete settings.columnflowEntrance;
    }
    if (settings.columnflowPlacement && !['left', 'right', 'split'].includes(settings.columnflowPlacement)) {
      delete settings.columnflowPlacement;
    }
    if (settings.columnflowMaxLines !== undefined
      && (!Number.isInteger(settings.columnflowMaxLines) || settings.columnflowMaxLines < 1 || settings.columnflowMaxLines > 6)) {
      delete settings.columnflowMaxLines;
    }
    // 燈牌只吃兩款真點陣字型；未知值不落地（顯示端會退回 cubic11，但別讓髒值進 state）
    if (settings.lightboardFont && !['cubic11', 'boutique9x9'].includes(settings.lightboardFont)) {
      delete settings.lightboardFont;
    }
    // 燈牌間奏跑馬門檻：夾在 1.5–20 秒
    if (settings.lightboardIdleGapMs !== undefined) {
      const g = Math.round(Number(settings.lightboardIdleGapMs));
      settings.lightboardIdleGapMs = Number.isFinite(g) ? Math.max(1500, Math.min(20000, g)) : 2500;
    }
    // 萬聖咒字：逐字效果／上下位置白名單
    if (settings.spellbookEffect && !['rune', 'ouija', 'bats', 'drip', 'talisman', 'moon', 'thread', 'cycle'].includes(settings.spellbookEffect)) {
      delete settings.spellbookEffect;
    }
    if (settings.spellbookPosition && !['bottom', 'middle', 'top'].includes(settings.spellbookPosition)) {
      delete settings.spellbookPosition;
    }
    // 紙帶逐字排向白名單
    if (settings.paperstripOrient && !['horizontal', 'vertical'].includes(settings.paperstripOrient)) {
      delete settings.paperstripOrient;
    }
    // KTV 間奏／結尾自訂字樣：字串、去頭尾空白、限長 40；非字串直接丟掉
    for (const key of ['ktvInterludeText', 'ktvEndingText']) {
      if (settings[key] === undefined) continue;
      if (typeof settings[key] !== 'string') { delete settings[key]; continue; }
      settings[key] = settings[key].replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40);
    }
    // 對話氣泡長間奏貼圖：開關布林化、門檻夾在 3–20 秒
    if (settings.twStickerEnabled !== undefined) {
      settings.twStickerEnabled = !!settings.twStickerEnabled;
    }
    if (settings.twStickerGapMs !== undefined) {
      const g = Math.round(Number(settings.twStickerGapMs));
      settings.twStickerGapMs = Number.isFinite(g) ? Math.max(3000, Math.min(20000, g)) : 6000;
    }
    // 本機字型資源只接受掃描器產生的 opaque ID。實際檔案路徑從不進 state，也不接受
    // 客戶端拼出的 URL；顯示端仍會由 API 再做一次 ID/realpath 驗證。
    // 空字串／null 是「明確清除」：切回內建字體堆疊時，必須把舊的本機字型資源 ID 一起寫掉，
    // 否則 delete 掉這個鍵 → 合併時保留舊值 → 顯示端每次重連都把舊字型 FontFace 疊回堆疊最前面
    // （使用者實測：選過本機字型後怎麼換都換不掉、連內建 Noto 都被蓋住）。
    for (const key of ['fontAssetId', 'fontFamilyLatinAssetId']) {
      if (settings[key] === undefined) continue;
      if (settings[key] === '' || settings[key] === null) { settings[key] = ''; continue; }
      if (typeof settings[key] !== 'string' || !/^[A-Za-z0-9_-]{16,32}$/.test(settings[key])) {
        delete settings[key];
      }
    }
    // 音波背景（後景來源畫的頻譜圖形）：整包清理成合法值；不是物件就不落地
    if (settings.audioViz !== undefined) {
      if (settings.audioViz && typeof settings.audioViz === 'object' && !Array.isArray(settings.audioViz)) settings.audioViz = sanitizeAudioViz(settings.audioViz);
      else delete settings.audioViz;
    }
    // 合併（容許部分更新）
    playState.lyricSettings = { ...playState.lyricSettings, ...settings };
    customTemplateStore().finalizeLyricSettings(playState.lyricSettings);
    // 只發 lyric-settings:update（顯示端據此直接套 CSS 變數）。
    // 不再 broadcastState()：整包 state:sync 會讓顯示端跑到 setRomanizationMode/狀態恢復等流程、
    // 重渲染當前行 → 每次拖滑桿 OBS 都重跑入場動畫+粒子（卡頓感來源）。設定本來就不需要整包同步。
    io.emit('lyric-settings:update', playState.lyricSettings);
    persistState((result) => {
      if (typeof ack === 'function') ack(result);
    });
  });

  // ─── 手動歌詞覆蓋 ───

  socket.on('lyrics:manual', (data) => {
    if (!data || typeof data !== 'object') return;
    const { trackId, lyrics, lyricsType } = data;
    let parsedLyrics = data.parsedLyrics;
    const newSource = normLyricSource(data.source);

    // 驗證 trackId 為字串
    if (!trackId || typeof trackId !== 'string') {
      log.warn('lyrics:manual 收到無效的 trackId');
      return;
    }
    // 驗證 lyrics 為非空字串
    if (!lyrics || typeof lyrics !== 'string' || !lyrics.trim()) {
      log.warn(`lyrics:manual 收到無效的歌詞內容: trackId=${trackId}`);
      return;
    }
    // 驗證歌詞長度上限（5MB）
    if (lyrics.length > MAX_LYRICS_LENGTH) {
      log.warn(`lyrics:manual 歌詞內容過大: ${lyrics.length} bytes (上限 1MB), trackId=${trackId}`);
      return;
    }

    if (Array.isArray(parsedLyrics)) parsedLyrics = sanitizeParsedLyrics(parsedLyrics);
    const completeTimeline = Array.isArray(parsedLyrics) && parsedLyrics.length > 0
      && parsedLyrics.length === data.parsedLyrics.length;

    // 已對時的目前歌曲：只在完整版本確定相同才略過時間軸的空套用。
    // 不重跑羅馬化、不改「已編輯」旗標；回送權威狀態覆蓋面板的樂觀更新。
    if (data.keepOffset === true && data.edited !== true && ctx.trackSyncConfirmed?.has(trackId)
      && completeTimeline) {
      const track = playState.currentTrack;
      const manual = manualLyricsCache.get(trackId);
      const effective = manual || track;
      if (track?.id === trackId && track.lyricsSource === newSource && (!manual || manual.source === newSource)
        && effective.lyrics === lyrics && effective.lyricsType === lyricsType
        && effective.parsedLyrics?.length === parsedLyrics.length
        && isDeepStrictEqual(sanitizeParsedLyrics(effective.parsedLyrics), parsedLyrics)) {
        broadcastState();
        return;
      }
    }

    // 若前端沒帶 parsedLyrics（例如從「歌詞選擇器」套用，parsedLyrics 為 null），
    // 伺服器自行解析，否則後面的羅馬化 / 諧音判斷拿到 null 會直接跳過 → 拼音諧音永遠不出現。
    if (!Array.isArray(parsedLyrics) || parsedLyrics.length === 0) {
      try {
        parsedLyrics = LyricsEngine.parseByType(lyrics, lyricsType);
      } catch (e) {
        log.warn(`lyrics:manual 伺服器端解析失敗: ${e.message}`);
        parsedLyrics = null;
      }
    }

    // 手機匯入增強 LRC：標頭只作為預設。換來源前先辨認會還原的偏移桶；
    // 同來源沿用下方的舊預設判斷，保留與它不同的調整（包括手動調到 0）。
    const imported = lyricsType === 'krc' && newSource === 'manual' && !Number.isFinite(data.lrcOffset)
      && Number.isFinite(data.importedLrcOffset) ? lrcDefaultOffset({ lrcOffset: data.importedLrcOffset }) : 0;
    const prior = data.keepOffset === true ? null : (tracksById(trackId)[0] || libraryStore.getEntry?.(trackId));
    const previousFileOffset = lrcDefaultOffset(prior);
    const keepAdjustment = !!imported && (prior?.lyricsSource && prior.lyricsSource !== newSource
      ? Number.isFinite(prior.lyricsOffsetsBySource?.[newSource])
      : trackOffsets.has(trackId) && trackOffsets.get(trackId) !== previousFileOffset);
    // 編輯同份時間軸沿用檔案預設，換詞則一併寫入這份歌詞的預設（包含 0）。
    const fileOffset = data.keepOffset === true ? undefined : lrcDefaultOffset({
      lrcOffset: Number.isFinite(data.lrcOffset) ? data.lrcOffset : (lyricsType === 'krc' ? imported : parseOffset(lyrics)),
    });
    applyManualLyrics(trackId, lyrics, lyricsType, parsedLyrics, newSource, { edited: data.edited === true, fileOffset });

    // 歌詞時間軸編輯器：同一份歌詞改時間／改字，原始文字是面板依編輯結果重新產生的（[offset:] 照原樣保留）。
    // 不可走下面「換了一份新歌詞」的偏移邏輯：以前編輯器送 lrcOffset 0，會把歌詞檔自帶的 offset 當成
    // 舊歌詞留下的值清掉，使用者沒動過偏移的歌套用一次就整首偏掉。
    if (data.keepOffset === true) {
      notifyPlayerLibraryLyrics(trackId);
      persistState();
      return;
    }

    // 貼上／上傳的 LRC 自帶 [offset:]：面板會立刻套用，伺服器（OBS 歌詞）也要一起套，
    // 不然兩邊差一個 offset，下一次狀態同步面板還會被拉回舊值。也記成這首的預設（重置回到它）。
    // 面板（時間軸編輯器）有送解析好的 lrcOffset 就用它；沒送（舊面板、手機）就從逐行歌詞自己解析；轉成 KRC 的標頭另作預設。
    if (fileOffset) {
      if (!keepAdjustment) setTrackOffset(trackId, fileOffset);
    }
    // 現在的偏移剛好就是舊歌詞自帶的那個值＝當初是自動套上的、使用者沒調過：新歌詞不沿用。
    else if (previousFileOffset && (trackOffsets.get(trackId) ?? previousFileOffset) === previousFileOffset) setTrackOffset(trackId, 0);
    notifyPlayerLibraryLyrics(trackId);
    persistState();
  });

  // 套用一份歌詞到某首歌（手動貼上／歌詞選擇器／自動對時換來源共用）。
  // parsedLyrics 已由呼叫端解析好；這裡負責快取、來源偏移桶、清單與目前歌曲回寫（鐵則 17）、
  // 廣播、歌曲庫寫回與非同步羅馬化。
  // options.edited：這份是使用者在時間軸編輯器親手改過的（改字／逐字時間）。記在快取與歌曲庫，
  // 啟動時的歌詞重洗（lyrics-reclean）看到就整首不碰。同一份文字再套用（例如自動對時只挪時間）沿用標記。
  function applyManualLyrics(trackId, lyrics, lyricsType, parsedLyrics, newSource, options = {}) {
    const previous = manualLyricsCache.get(trackId);
    const edited = options.edited === true || !!(previous && previous.edited && previous.lyrics === lyrics);
    manualLyricsCache.set(trackId, {
      lyrics,
      lyricsType: lyricsType || 'lrc',
      parsedLyrics: parsedLyrics || null,
      source: newSource,
      timestamp: Date.now(),
      ...(edited ? { edited: true } : {}),
    });

    log.info(`手動歌詞已暫存: ${trackId} (類型: ${lyricsType || 'lrc'}, ${lyrics.length} 字元)`);

    // 同步更新 playState.playlist 裡對應的項目（不限目前播放中的那首）。
    // P2 的清單摘要雖不再送 lyrics／parsedLyrics，仍從這份原始資料推導 hasLyrics／lyricsType；
    // 若不回寫，下一次 broadcastState() 仍會把面板剛套用好的歌詞準備度覆蓋掉。
    // 換歌詞來源時的時間偏移記憶：把目前偏移存進「舊來源」桶子，載入「新來源」的
    // （沒調過就是 0）。這樣 Apple→QQ→Apple 來回切不用每次重調。
    const oldSource = lyricsSourceOf(trackId);
    if (oldSource && oldSource !== newSource) {
      const track = tracksById(trackId)[0];
      rememberOffsetForSource(trackId, oldSource, trackOffsets.get(trackId) ?? lrcDefaultOffset(track));
      const bucket = track?.lyricsOffsetsBySource || {};
      const restored = Number.isFinite(bucket[newSource]) ? bucket[newSource] : 0;
      trackOffsets.set(trackId, restored);
      if (playState.currentTrack && playState.currentTrack.id === trackId) playState.currentOffset = restored;
      emitOffsetUpdate(trackId, restored);
      log.info(`歌詞來源 ${oldSource}→${newSource}：偏移切換為 ${restored}ms`);
    }
    for (const t of tracksById(trackId)) {
      t.lyrics = lyrics;
      t.lyricsType = lyricsType || 'lrc';
      t.parsedLyrics = parsedLyrics;
      t.lyricsSource = newSource;
      if (options.fileOffset !== undefined) {
        if (options.fileOffset) t.lrcOffset = options.fileOffset;
        else delete t.lrcOffset;
      }
    }
    // 換了歌詞，之前的「已對時」不再成立
    if (ctx.trackSyncConfirmed && ctx.trackSyncConfirmed.delete(trackId)) {
      emitToControlClients(io, 'sync:confirmed', { trackId, confirmed: false });
    }

    // 如果是當前播放的歌曲，即時更新歌詞
    if (playState.currentTrack && playState.currentTrack.id === trackId) {
      emitLiveTrackChange('lyrics:updated', {
        trackId,
        lyrics,
        lyricsType: lyricsType || 'lrc',
        parsedLyrics,
        source: newSource,
      });
    }

    broadcastState();
    persistState();

    // 歌曲庫是下次重開／重新加入播放清單時的來源：選好的歌詞立刻寫回，不等下一次播放。
    // 也讓歌曲庫頁（不在播放清單裡的歌）可以直接換歌詞（2026-09-28 使用者需求）。
    try {
      libraryStore.updateMeta(trackId, {
        lyrics, lyricsType: lyricsType || 'lrc', parsedLyrics: parsedLyrics || null,
        lyricsSource: newSource, lyricsSuspect: false, lyricsEdited: edited,
        ...(options.fileOffset !== undefined ? { lrcOffset: options.fileOffset } : {}),
      });
      io.emit('library:lyrics-updated', { trackId, hasLyrics: true, lyricsType: lyricsType || 'lrc', lyricsLocked: true, lyricsSuspect: false });
    } catch (e) { log.warn(`手動歌詞寫回歌曲庫失敗（不影響顯示）: ${e.message}`); }

    // 手動歌詞也要羅馬化 + 諧音（非同步處理，不阻擋回應）
    // 修正：原本手動貼上的日文歌詞不會產生羅馬拼音與諧音行
    //
    // 2026-09 診斷：切換來源後羅馬拼音/諧音消失、且完全沒有後續 log 的回報——
    // log.info('手動歌詞已暫存') 之後應該緊接著 needsRomanization 判斷式，但
    // 連「✓ 手動歌詞羅馬化完成」跟「羅馬化失敗」都沒有印出來，代表這個 if
    // 本身沒有進去。先印出判斷式吃到的實際值，不要再靠讀程式碼猜。
    log.info(`lyrics:manual 羅馬化判斷：trackId=${trackId} isArray=${Array.isArray(parsedLyrics)} length=${Array.isArray(parsedLyrics) ? parsedLyrics.length : 'n/a'} needsRomanization=${Array.isArray(parsedLyrics) ? needsRomanization(parsedLyrics) : 'n/a'}`);
    if (parsedLyrics && Array.isArray(parsedLyrics) && needsRomanization(parsedLyrics)) {
      const appliedEntry = manualLyricsCache.get(trackId);
      addRomanization(parsedLyrics)
        .then((romanized) => {
          // 羅馬化要一點時間（第一次還要載入日文字典）；在歌詞選擇器連續試好幾個來源時，
          // 舊來源的結果會比新來源晚到。過期的結果不可寫回：否則快取、歌曲庫與顯示端
          // 會拿到「新來源的歌詞文字＋舊來源的逐行內容」，OBS 上直接顯示成上一個來源的歌詞。
          if (manualLyricsCache.get(trackId) !== appliedEntry) {
            log.info(`手動歌詞羅馬化結果已過期（期間又換了歌詞），略過: ${trackId}`);
            return;
          }
          // xieyin:override updates the original lines in place. Romanization
          // keeps their order but clones them before the async G2P result arrives.
          // Carry over manual readings (including empty ones) before publishing.
          for (let i = 0; i < romanized.length; i += 1) {
            const latest = parsedLyrics[i];
            const line = romanized[i];
            if (latest?.xieyinManual === true && line.time === latest.time && line.text === latest.text) {
              line.xieyin = latest.xieyin;
              line.xieyinManual = true;
            }
          }
          appliedEntry.parsedLyrics = romanized;
          for (const t of tracksById(trackId)) t.parsedLyrics = romanized;
          try { libraryStore.updateMeta(trackId, { parsedLyrics: romanized }); } catch (_) { /* 靜默 */ }
          persistState();

          // 若仍是當前歌曲，推播羅馬化結果給顯示端
          if (playState.currentTrack && playState.currentTrack.id === trackId) {
            emitLiveTrackChange('lyrics:romanized', {
              parsedLyrics: romanized,
              type: lyricsType || 'lrc',
              query: 'manual:' + trackId,
            });
            log.info(`✓ 手動歌詞羅馬化完成: ${trackId}`);
          }
          notifyPlayerLibraryLyrics(trackId);
        })
        .catch((err) => {
          log.warn(`手動歌詞羅馬化失敗（不影響顯示原文）: ${err.message}`);
        });
    }
  }

  // ─── 使用者手動修正單行諧音（docs/JAPANESE-XIEYIN-V2-PLAN.md Phase 6）───
  //
  // 諧音（不管舊版羅馬字還是 Haqumei v2）不存在唯一正解，自動結果算錯或
  // 使用者聽感不喜歡時，讓他直接改。用 line.time 對應到哪一行（跟
  // lyrics:romanized 的合併邏輯同一套規則，不能用索引——伺服器過濾製作
  // 資訊行後行數可能跟前端不同）。改過的行標記 xieyinManual=true，
  // xieyin.js 的 addXieyin() 與 romanizer.js 的 upgradeJapaneseXieyinWithV2()
  // 都會跳過標記過的行/word，之後重新羅馬化（換來源、重新整理）不會覆蓋
  // 使用者自己改過的字。
  //
  // 失效策略：覆寫直接寫在該行的物件上，不是另外存一份用 time 索引的表——
  // 換歌詞來源會拿到全新的 parsedLyrics 陣列（不同物件、很可能時間戳也不同），
  // 舊的手動修正自然就不會被套到不相干的新行上，不需要額外的比對/清除邏輯。
  // ─── 歌曲庫：把逐句歌詞升級成逐字（2026-11-11）───
  //
  // 歌詞有快取，以前抓到逐句的歌不會因為後來多了逐字來源就自己變成逐字。這裡一次處理一首
  // （面板依序呼叫、可中途停止），只在「線上找到逐字版、而且內容跟現有歌詞是同一首」時才換掉。
  // 一律不碰：使用者自己貼上／上傳或在歌詞選擇器手動選過的歌（manualLyricsCache 有紀錄，
  // 或歌曲庫記成 manual）、本來就是逐字的歌。偏移不動：多半是影片開頭長度造成的，換來源照樣適用。
  socket.on('library:upgrade-word-lyrics', async (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const trackId = data && typeof data.id === 'string' ? data.id : '';
    if (!trackId) return reply({ ok: false, status: 'invalid' });
    if (wordUpgradeRunning.has(trackId)) return reply({ ok: false, status: 'busy' });
    wordUpgradeRunning.add(trackId);
    try {
      reply({ ok: true, ...(await upgradeToWordLyrics(trackId)) });
    } catch (error) {
      log.warn(`逐字歌詞升級失敗 ${trackId}: ${error.message}`);
      reply({ ok: false, status: 'error' });
    } finally {
      wordUpgradeRunning.delete(trackId);
    }
  });

  async function upgradeToWordLyrics(trackId) {
    if (manualLyricsCache.has(trackId)) return { status: 'manual' };
    const entry = libraryStore.getEntry(trackId);
    if (!entry || !entry.title) return { status: 'missing' };
    if (entry.lyricsSource === 'manual' || entry.lyricsEdited === true) return { status: 'manual' };
    if (entry.lyricsType === 'krc') return { status: 'already' };

    // 搜尋或補拼音時，歌曲可能已移除、換來源或被編輯。不要用舊結果更新新歌或清掉標記。
    const checkSource = () => {
      if (manualLyricsCache.has(trackId)) return { status: 'manual' };
      const latest = libraryStore.getEntry(trackId);
      if (!latest) return { status: 'missing' };
      if (latest.lyricsEdited === true || latest.lyricsSource === 'manual') return { status: 'manual' };
      if (latest.lyricsType === 'krc') return { status: 'already' };
      if (latest.title !== entry.title || latest.artist !== entry.artist || latest.lyrics !== entry.lyrics
          || latest.lyricsType !== entry.lyricsType || latest.lyricsSource !== entry.lyricsSource) return { status: 'stale' };
      return null;
    };
    const result = await LyricsEngine.search(entry.artist || '', entry.title, Number(entry.duration) || 0, false);
    const afterSearch = checkSource();
    if (afterSearch) return afterSearch;
    // 只找到純文字（沒有時間軸）跟逐字升級無關，也不拿它來判斷現有歌詞是不是對錯歌。
    if (!result || !result.lyrics || result.type === 'txt') return { status: 'not-found' };
    const isWord = result.type === 'krc';
    let parsed = Array.isArray(result.parsedLyrics) && result.parsedLyrics.length
      ? result.parsedLyrics.map((line) => ({ ...line }))
      : (isWord ? LyricsEngine.parseKrc(result.lyrics) : LyricsEngine.parseLrc(result.lyrics));
    if (!Array.isArray(parsed) || parsed.length === 0) return { status: 'not-found' };

    // 同一首的保險：新歌詞至少一半的行，在舊歌詞（含譯文）裡找得到相同的字。
    // 用歌名歌手搜尋偶爾會對到同名的另一首；對不上就不換，寧可留著逐句。
    const oldLines = Array.isArray(entry.parsedLyrics) && entry.parsedLyrics.length
      ? entry.parsedLyrics
      : (entry.lyrics ? LyricsEngine.parseLrc(entry.lyrics) : []);
    if (lyricsOverlapRatio(oldLines, parsed) < WORD_UPGRADE_MIN_OVERLAP) {
      // 搜尋已經要求歌名／歌手／時長對得上，內容卻幾乎不一樣：比較可能是現在這份歌詞
      // 當初比對錯拿到的（同名別首、翻唱）。不自動換（也可能是新的錯），只標出來讓使用者自己看。
      if (entry.lyricsSuspect !== true) {
        libraryStore.updateMeta(trackId, { lyricsSuspect: true });
        io.emit('library:lyrics-updated', { trackId, hasLyrics: true, lyricsType: entry.lyricsType || 'lrc', lyricsSuspect: true });
      }
      return { status: 'mismatch' };
    }
    if (entry.lyricsSuspect === true) {
      libraryStore.updateMeta(trackId, { lyricsSuspect: false });
      io.emit('library:lyrics-updated', { trackId, hasLyrics: true, lyricsType: entry.lyricsType || 'lrc', lyricsSuspect: false });
    }
    if (!isWord) return { status: 'not-found' };

    if (needsRomanization(parsed)) {
      parsed = await addRomanization(parsed).catch(() => parsed);
      const afterRomanization = checkSource();
      if (afterRomanization) return afterRomanization;
    }
    const lyricsSource = result.source || null;
    // 逐字 KRC 沒有 [offset:]：舊逐句歌詞留下的 lrcOffset 不再適用（同 lyrics:manual）。
    libraryStore.updateMeta(trackId, { lyrics: result.lyrics, lyricsType: 'krc', parsedLyrics: parsed, lyricsSource, lyricsSuspect: false, lrcOffset: 0 });

    // 剛好在播放清單（或正在播）的那首：記憶體裡的物件也要換，下一次 broadcastState 才不會用舊的蓋回去（鐵則 17）
    const live = tracksById(trackId);
    const previousFileOffset = lrcDefaultOffset(live[0] || entry);
    if (previousFileOffset && (trackOffsets.get(trackId) ?? previousFileOffset) === previousFileOffset) setTrackOffset(trackId, 0);
    for (const t of live) {
      t.lyrics = result.lyrics;
      t.lyricsType = 'krc';
      delete t.lrcOffset;
      t.parsedLyrics = parsed;
      t.lyricsSource = lyricsSource;
    }
    if (playState.currentTrack && playState.currentTrack.id === trackId) {
      emitLiveTrackChange('lyrics:updated', { trackId, lyrics: result.lyrics, lyricsType: 'krc', parsedLyrics: parsed, source: lyricsSource });
    }
    // 播放模式和直播的目前歌曲可以完全不同，兩邊分開判斷。
    notifyPlayerLibraryLyrics(trackId);
    if (live.length) {
      broadcastState();
      persistState();
    }
    io.emit('library:lyrics-updated', { trackId, hasLyrics: true, lyricsType: 'krc', lyricsSuspect: false });
    log.info(`歌曲庫逐字升級：${entry.artist || ''} - ${entry.title}（來源 ${lyricsSource}）`);
    return { status: 'upgraded', source: lyricsSource };
  }

  socket.on('xieyin:override', (data) => {
    if (!data || typeof data !== 'object') return;
    const { trackId, lineTime, xieyin } = data;

    if (!trackId || typeof trackId !== 'string') {
      log.warn('xieyin:override 收到無效的 trackId');
      return;
    }
    if (typeof lineTime !== 'number' || !isFinite(lineTime)) {
      log.warn(`xieyin:override 收到無效的 lineTime: ${lineTime}`);
      return;
    }
    if (typeof xieyin !== 'string') {
      log.warn('xieyin:override 收到無效的 xieyin');
      return;
    }
    const trimmed = xieyin.trim().slice(0, MAX_XIEYIN_OVERRIDE_LENGTH);

    let applied = 0;
    const applyTo = (parsedLyrics) => {
      if (!Array.isArray(parsedLyrics)) return;
      const line = parsedLyrics.find((l) => l && l.time === lineTime);
      if (!line) return;
      line.xieyin = trimmed;
      line.xieyinManual = true;
      applied += 1;
    };

    const manualLines = manualLyricsCache.get(trackId)?.parsedLyrics;
    const tracks = tracksById(trackId);
    applyTo(manualLines);
    for (const t of tracks) applyTo(t.parsedLyrics);

    if (applied === 0) {
      log.warn(`xieyin:override 找不到對應的歌詞行：trackId=${trackId} lineTime=${lineTime}`);
      return;
    }

    // 媒體庫是下次重開/重新加入播放清單時的真實來源，不寫回去的話這次手動
    // 修正只活在當前這次播放 session。
    markSyncChanged(trackId, { readingOnly: true });
    const parsedLyrics = manualLines || tracks.find((t) => Array.isArray(t.parsedLyrics))?.parsedLyrics;
    if (parsedLyrics) {
      try { libraryStore.updateMeta(trackId, { parsedLyrics }); } catch (e) { /* 靜默：不影響當下顯示 */ }
    }

    log.info(`使用者手動修正諧音：trackId=${trackId} lineTime=${lineTime}`);
    emitLiveTrackChange('xieyin:overridden', { trackId, lineTime, xieyin: trimmed });
    notifyPlayerLibraryLyrics(trackId);
    broadcastState();
    persistState();
  });
}

module.exports = registerLyricsHandlers;
module.exports.LYRIC_TEMPLATES = Object.freeze([...LYRIC_TEMPLATES]);
module.exports.lyricsOverlapRatio = lyricsOverlapRatio;
