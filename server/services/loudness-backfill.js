/**
 * 統一音量 — 既有歌庫的響度回填。
 *
 * 新歌在匯入/上傳時就量好響度；這裡負責「加入功能前就存在」的歌：
 * 啟動延遲一段時間後，逐首量測播放清單中「有音檔但還沒有 loudnessLufs」的歌，
 * 量完直接寫回 playState.playlist（單一事實來源，鐵則 17），同步進媒體庫，
 * 全部完成才廣播一次 state:sync——不在直播中反覆打擾 OBS。
 *
 * 量測一律走 AudioProcessor.measureLoudnessQueued（共用 ffmpeg 佇列，鐵則 12），
 * 任何單首失敗都跳過，絕不讓回填影響主流程。
 */
const fs = require('fs');
const path = require('path');
const { createLogger } = require('../utils/logger');

const DEFAULT_START_DELAY_MS = 10000;

function createLoudnessBackfill({
  playState,
  persistState,
  broadcastState,
  measure,
  audioExists,
  updateLibraryMeta = () => {},
  readLibraryFilename = () => null,
  instrumentals = null,
  startDelayMs = DEFAULT_START_DELAY_MS,
  logger = createLogger('Loudness'),
} = {}) {
  if (!playState || typeof measure !== 'function' || typeof audioExists !== 'function') {
    throw new TypeError('createLoudnessBackfill requires playState, measure, and audioExists');
  }

  let running = false;

  function pendingTracks() {
    return (playState.playlist || []).filter((track) => track
      && typeof track.filename === 'string' && track.filename
      && typeof track.loudnessLufs !== 'number'
      && audioExists(track.filename));
  }

  async function runOnce() {
    if (running) return { measured: 0, skipped: 0 };
    running = true;
    let measured = 0;
    let skipped = 0;
    try {
      const originalPlaylist = playState.playlist;
      for (const track of pendingTracks()) {
        const filename = track.filename;
        let lufs = null;
        try { lufs = await measure(filename); } catch (_) { lufs = null; }
        if (typeof lufs !== 'number' || !Number.isFinite(lufs)) { skipped++; continue; }
        // 補回音檔可能在量測期間就地換掉這一列；舊檔值不屬於新檔。
        if (track.filename !== filename) { skipped++; continue; }
        track.loudnessLufs = lufs;
        // 拖曳排序會複製列；量測落在舊參照時，只補同一列、同一檔案且還沒量到的現值。
        if (track.entryId && playState.playlist !== originalPlaylist) {
          const row = playState.playlist?.find(item => item?.entryId === track.entryId);
          if (row && row.id === track.id && row.filename === filename && typeof row.loudnessLufs !== 'number') {
            row.loudnessLufs = lufs;
          }
        }
        const current = playState.currentTrack;
        // 同曲快照仍一起補；若同一 ID 已指向明確不同的檔案就保留新值。
        if (current && current.id === track.id && (!current.filename || current.filename === filename)) {
          current.loudnessLufs = lufs;
        }
        const libraryFilename = readLibraryFilename(track.id);
        if (!libraryFilename || libraryFilename === filename) {
          updateLibraryMeta(track.id, { loudnessLufs: lufs });
        }
        measured++;
      }
      if (measured > 0) {
        logger.info(`響度回填完成: ${measured} 首（略過 ${skipped} 首）`);
        if (typeof persistState === 'function') persistState();
        if (typeof broadcastState === 'function') broadcastState();
      }
    } catch (err) {
      logger.warn(`響度回填中止（不影響主流程）: ${err.message}`);
    } finally {
      running = false;
    }
    return { measured, skipped };
  }

  function start() {
    const timer = setTimeout(() => {
      runOnce();
      // 只補播放清單裡實際有雙軌的舊歌，不阻塞啟動，也不把整座媒體庫排進 ffmpeg。
      instrumentals?.backfill(playState.playlist || []);
    }, startDelayMs);
    timer.unref?.();
    return timer;
  }

  return { start, runOnce, pendingTracks };
}

// 伴奏是另一份檔案，可能用同名覆寫。只在背景工作及載歌時檢查身分，
// 不在每次 state:sync 對整張歌單 stat，也不在量好後廣播／改正在播的增益。
function createInstrumentalLoudness({ downloadsDir, peekEntry, updateMeta, measure, logger = createLogger('Loudness') }) {
  const pending = new Map();
  const valid = (value) => Number.isFinite(value) && value >= -70 && value < 0;
  function source(id) {
    const entry = peekEntry(id);
    if (entry?.separationStatus !== 'done' || !entry.vocalsFile) return null;
    const file = entry.instrumentalFile;
    return typeof file === 'string' && file && !/[\\/:\0]/.test(file)
      && file !== '.' && file !== '..' ? file : null;
  }

  async function stampOf(file) {
    try {
      const s = await fs.promises.lstat(path.join(downloadsDir, file));
      return s.isFile() && s.size > 0 ? [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':') : null;
    } catch (_) { return null; }
  }

  // 播放只查快取；未命中時立即回 null，ffmpeg 量完留給下一次載入。
  async function lookup(id, warm = false) {
    const file = source(id);
    if (!file) return null;
    const stamp = await stampOf(file);
    if (!stamp || source(id) !== file) return null;
    const cached = peekEntry(id).instrumentalLoudness;
    if (cached?.file === file && cached.stamp === stamp && valid(cached.lufs)) {
      return { file, lufs: cached.lufs };
    }
    const key = JSON.stringify([id, file, stamp]);
    if (!pending.has(key)) {
      const job = Promise.resolve().then(() => measure(file)).then(async (lufs) => {
        if (!valid(lufs) || await stampOf(file) !== stamp || source(id) !== file) return;
        updateMeta(id, { instrumentalLoudness: { file, stamp, lufs } });
      }).catch((err) => logger.warn(`伴奏響度回填失敗（不影響播放）: ${err.message}`))
        .finally(() => pending.delete(key));
      pending.set(key, job);
    }
    if (warm) await pending.get(key);
    return null;
  }

  async function backfill(playlist) {
    const ids = new Set(playlist.filter(t => t?.instrumentalFile && t.vocalsFile).map(t => t.id));
    for (const id of ids) await lookup(id, true);
  }

  return { lookup, backfill };
}

module.exports = { createLoudnessBackfill, createInstrumentalLoudness, DEFAULT_START_DELAY_MS };
