/**
 * 前端共用工具函式（formatTime / escapeHtml / getAudioErrorMessage）
 *
 * 這三個函式原本在 app.js/controller.js/setlist.js/display.js/error-handler.js/
 * media-library.js 各自重複一份，現在統一放這裡。四個頁面（index/controller/setlist/display）
 * 都要在自己專屬的 script 之前載入這個檔案。
 */
window.SharedUtils = (function () {
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;

  function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  // 統一採用跳脫 &<>"' 五個字元＋null/undefined 防呆的版本（原 lyric-extras.js 版）。
  // 原本 app.js/controller.js/error-handler.js 用的是 div.textContent→innerHTML 版本，
  // 實測不會跳脫雙引號（"）——這在拿去組 HTML 屬性（如 title="..."）時是真的會被
  // 雙引號提早結束屬性、注入額外屬性的風險，不是理論問題。統一改用這個更完整的版本。
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // External cover metadata is displayed in several independent surfaces.
  // Keep URL policy in one place: browser-relative cover paths are allowed,
  // but data:, file:, javascript:, and malformed values never reach an img
  // attribute or CSS background-image declaration.
  function safeHttpUrl(value) {
    if (!value) return '';
    try {
      const base = typeof location !== 'undefined' ? location.origin : 'http://localhost';
      const url = new URL(String(value), base);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch (_) {
      return '';
    }
  }

  // Native MediaError codes and play() rejection names are distinct. This
  // message also reaches the server log and controller; never include raw details.
  function getAudioErrorMessage(error, source) {
    const message = (label, code) => `${tr(label)} [${code}]`;
    if (source === 'media') {
      switch (error?.code) {
        case 1: return message('音訊載入被中斷', 'AUDIO_LOAD_ABORTED');
        case 2: return message('音訊讀取中途失敗', 'AUDIO_FETCH_FAILED');
        case 3: return message('音訊解碼失敗，請更換來源', 'AUDIO_DECODE_FAILED');
        case 4: return message('無法使用這個音訊來源', 'AUDIO_SOURCE_UNUSABLE');
      }
    } else if (source === 'play') {
      switch (error?.name) {
        case 'NotAllowedError': return message('播放被系統阻擋，請在聲嶼主畫面按播放再試一次', 'AUDIO_PLAY_BLOCKED');
        case 'NotSupportedError': return message('無法使用這個音訊來源', 'AUDIO_SOURCE_UNUSABLE');
        case 'AbortError': return message('音訊播放被中斷', 'AUDIO_PLAY_ABORTED');
      }
    }
    return message('音訊播放失敗', 'AUDIO_PLAY_FAILED');
  }

  // 播放清單（app-playlist.js）與收藏歌單（media-library.js）各自實作過一份幾乎一模一樣的
  // HTML5 拖曳排序（把手按下才武裝、dragover 畫 drop-above/drop-below 提示、以滑鼠 Y 座標
  // 對半判斷插在目標上/下方）。兩邊只有「怎麼把最終順序套用回自己的資料」不同，機制本身
  // 統一收在這裡，之後修拖曳手感或瀏覽器相容性問題只需要改一個地方。
  //
  // 回傳值只負責算「拖了哪一列（fromIndex）」跟「要插進目前可見列表的第幾格
  // （toIndexRaw，尚未做移除後的位移調整）」——這兩個數字的語意跟兩邊原本各自算出來的
  // 完全相同，呼叫端可以直接沿用自己原本「how to apply」那段程式碼不用改。
  //
  // @param {Object} options
  // @param {HTMLElement} options.listEl - 外層容器，事件監聽掛在這裡（事件代理）
  // @param {string} options.rowSelector - 每一列的 CSS 選擇器
  // @param {string} options.handleSelector - 拖曳把手的 CSS 選擇器（只有從這裡按下才允許拖曳）
  // @param {() => boolean} options.canReorder - 目前是否允許拖曳排序（例如搜尋中/多選模式時要擋）
  // @param {(fromIndex: number, toIndexRaw: number, droppedOnBlank: boolean) => void} options.onDrop - 放開滑鼠時呼叫，
  //   toIndexRaw 是「移除 fromIndex 那一列之前」的插入位置（跟舊版兩邊各自的語意一致）
  function attachRowDragReorder({ listEl, rowSelector, handleSelector, canReorder, onDrop, onDragStart }) {
    if (!listEl) return;
    let dragFromEl = null;
    let armed = false;
    function clearDropMarkers() {
      listEl.querySelectorAll('.drop-above, .drop-below').forEach((n) => n.classList.remove('drop-above', 'drop-below'));
    }
    listEl.addEventListener('pointerdown', (e) => { armed = canReorder() && !!e.target.closest(handleSelector); });
    listEl.addEventListener('dragstart', (e) => {
      const row = e.target.closest(rowSelector);
      if (!row || !armed || !canReorder()) { e.preventDefault(); return; }
      dragFromEl = row;
      row.classList.add('dragging');
      if (onDragStart) onDragStart(row);
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', ''); } catch (_) { /* 某些瀏覽器不允許 */ }
    });
    listEl.addEventListener('dragover', (e) => {
      if (!dragFromEl) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const row = e.target.closest(rowSelector);
      clearDropMarkers();
      if (!row || row === dragFromEl) return;
      const rect = row.getBoundingClientRect();
      row.classList.add(e.clientY < rect.top + rect.height / 2 ? 'drop-above' : 'drop-below');
    });
    listEl.addEventListener('drop', (e) => {
      if (!dragFromEl) return;
      e.preventDefault();
      const rows = Array.from(listEl.querySelectorAll(rowSelector));
      const from = rows.indexOf(dragFromEl);
      if (from === -1) return;
      const targetRow = e.target.closest(rowSelector);
      let to;
      if (targetRow) {
        const rect = targetRow.getBoundingClientRect();
        to = rows.indexOf(targetRow) + (e.clientY < rect.top + rect.height / 2 ? 0 : 1);
      } else {
        to = rows.length; // 拖到清單空白處＝移到最後
      }
      onDrop(from, to, !targetRow);
    });
    listEl.addEventListener('dragend', () => {
      dragFromEl = null;
      armed = false;
      clearDropMarkers();
      listEl.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging'));
    });
  }


  // Timed rows can come from old saved tracks and manual edits. Sort once at
  // load time, preserving the order of lines that share the same timestamp.
  function orderedLyricLines(lines) {
    if (!Array.isArray(lines)) return [];
    const ordered = [];
    let previousTime = -Infinity;
    let needsSort = false;
    for (const line of lines) {
      if (!Number.isFinite(line?.time)) continue;
      if (line.time < previousTime) needsSort = true;
      previousTime = line.time;
      ordered.push(line);
    }
    return needsSort ? ordered.sort((a, b) => a.time - b.time) : ordered;
  }

  // Returns the last row at or before timeMs. Normal playback usually stays
  // on the same row or moves one ahead. Seeking uses a bounded binary search.
  function findLyricLineIndex(lines, timeMs, currentIndex) {
    const length = lines.length;
    if (!length || !(timeMs >= lines[0].time)) return -1;

    if (currentIndex >= 0 && currentIndex < length) {
      const next = lines[currentIndex + 1];
      if (timeMs >= lines[currentIndex].time && (!next || timeMs < next.time)) return currentIndex;
      const afterNext = lines[currentIndex + 2];
      if (next && timeMs >= next.time && (!afterNext || timeMs < afterNext.time)) return currentIndex + 1;
    }

    let low = 0;
    let high = length - 1;
    while (low < high) {
      const mid = (low + high + 1) >>> 1;
      if (lines[mid].time <= timeMs) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  function parseLrcLyrics(lrcText) {
    const lines = lrcText.split('\n');
    const parsed = [];

    for (const line of lines) {
      // 與 server/services/lrc-parser.js 同一套時間標籤規則（含 [mm:ss]、一位小數、冒號小數）。
      const regex = /\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/g;
      const timestamps = [];
      let match;
      while ((match = regex.exec(line)) !== null) timestamps.push(parseLrcTimestamp(match[1]));

      // 增強 LRC 的逐字時間 <mm:ss.xx> 一併拿掉（同 server/services/lrc-parser.js）
      const text = line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '')
        .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').replace(/[ \t]{2,}/g, ' ').trim();
      if (timestamps.length > 0 && text) {
        for (const time of timestamps) parsed.push({ time, text, phonetic: '', words: [] });
      }
    }

    parsed.sort((a, b) => a.time - b.time);
    return parsed;
  }

  function parseLrcTimestamp(tag) {
    // 與 server/utils/time-utils.js parseTimestampToMs 相同：小數可省略、可用冒號，
    // 小數部分當十進位小數（.4 → 400ms），不再把 [01:23] 解析成 0 秒。
    const match = String(tag).match(/(\d+):(\d+)(?:[.:](\d+))?/);
    if (!match) return 0;
    const fractionMs = match[3] ? Math.round(Number(`0.${match[3]}`) * 1000) : 0;
    return (parseInt(match[1], 10) * 60 + parseInt(match[2], 10)) * 1000 + fractionMs;
  }

  return { parseLrcLyrics, parseLrcTimestamp, formatTime, escapeHtml, safeHttpUrl, getAudioErrorMessage, attachRowDragReorder, orderedLyricLines, findLyricLineIndex };
})();
