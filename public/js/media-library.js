/**
 * 媒體庫前端 — 唱過的歌歷史 + 播放次數 + 以 YouTube 網址重新匯入
 *
 * 資料來源：伺服器 data/library.json（socket: library:get / library:list）
 * 重新匯入：透過 window.VKState.importYouTubeUrl(url)（重用 app.js 的播放清單邏輯）
 * 清理音檔 / 清空：socket library:cleanupAudio / library:clear
 */
(function () {
  'use strict';

  const { escapeHtml, safeHttpUrl } = SharedUtils;
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;
  const tx = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;

  const listEl = document.getElementById('library-list');
  const emptyEl = document.getElementById('library-empty');
  if (!listEl) return;

  let cache = [];
  // 媒體庫還原會帶完整歌詞與 parsedLyrics。逐首等待伺服器 ack，避免快速點選
  // 多首歌曲時，把多份大型資料同時塞進 Socket、state:sync 與 DOM 更新流程。
  const restoreQueue = [];
  let restoreQueueRunning = false;

  function toast(msg, type) {
    if (typeof ErrorHandler !== 'undefined' && ErrorHandler.showToast) {
      ErrorHandler.showToast(msg, type || 'info');
    } else {
      const t = document.getElementById('app-toast');
      if (t) { t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); }
    }
  }

  function fmtDuration(sec) {
    if (!sec || sec < 0) return '';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const d = new Date(ts), now = Date.now();
    const diff = now - ts;
    if (diff < 60000) return tr('剛剛');
    if (diff < 3600000) return tr(`${Math.floor(diff / 60000)} 分鐘前`);
    if (diff < 86400000) return tr(`${Math.floor(diff / 3600000)} 小時前`);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  let searchQuery = '';
  let searchViewRaf = 0;
  let dictionaryRequested = false;
  const foldedSearchText = new WeakMap();
  let sortBy = 'plays';
  let libraryCollator;
  let sortedFor;
  let sortedLibrary = null;
  let reorderableView = false;
  // 歌曲庫篩選（2026-09-27 改版 P4）：all／no-lyrics／backing／no-backing
  let filterMode = 'all';
  const selectedIds = new Set(); // 多選批次：媒體庫 id（字串）
  let backingBatchSubmitting = false;
  let practiceBatchPreparing = false;
  let practiceBatch = null;       // 批次建練唱音軌進行中：{ stop }
  let wordBatch = null;           // 批次升級逐字歌詞進行中：{ stop }
  const WORD_UPGRADE_TIMEOUT_MS = 120000; // 每首的等待上限（一輪來源查詢＋羅馬化）
  let viewCache = [];

  // 媒體庫最多可能有 10k 首；不能把每一列都常駐 DOM。一般列由 46px 封面 +
  // 10px 上下 padding + 1px border 撐成約 68px，再加既有 8px gap = 76px step。
  // 這裡保留完整 viewCache（搜尋/排序仍對全量資料運算），DOM 只畫目前視窗附近。
  const VIRTUAL_ROW_HEIGHT = 68;
  const VIRTUAL_ROW_GAP = 8;
  const VIRTUAL_ROW_STEP = VIRTUAL_ROW_HEIGHT + VIRTUAL_ROW_GAP;
  const VIRTUAL_OVERSCAN_ROWS = 20;
  const VIRTUAL_MAX_ROWS = 100;
  // 格狀顯示（2026-09-28）：卡片高度固定，虛擬捲動改以「一列 N 張卡」為單位計算。
  const GRID_CARD_HEIGHT = 238;
  const GRID_GAP = 12;
  const GRID_MIN_CARD = 190;
  const VIEW_MODE_KEY = 'elite-library-view-mode';
  let viewMode = 'grid';
  try { if (localStorage.getItem(VIEW_MODE_KEY) === 'list') viewMode = 'list'; } catch (_) { /* 靜默 */ }
  let gridCols = 1;
  function layoutMetrics() {
    if (viewMode === 'grid') {
      const width = listEl.clientWidth || 0;
      gridCols = Math.max(1, Math.floor((width + GRID_GAP) / (GRID_MIN_CARD + GRID_GAP)));
      if (listEl.style.getPropertyValue?.('--lib-grid-cols') !== String(gridCols)) {
        listEl.style.setProperty('--lib-grid-cols', String(gridCols));
      }
    }
    return currentLayoutMetrics();
  }

  function currentLayoutMetrics() {
    return viewMode === 'grid'
      ? { cols: gridCols, step: GRID_CARD_HEIGHT + GRID_GAP, gap: GRID_GAP }
      : { cols: 1, step: VIRTUAL_ROW_STEP, gap: VIRTUAL_ROW_GAP };
  }

  let virtualStart = 0;
  let virtualEnd = 0;
  let virtualScrollRaf = 0;
  let virtualForceRender = false;
  const restorePendingIds = new Map();

  // 儲存歌單（伺服器 data/playlists.json；socket savedPlaylists:*）。
  // 歌單只是媒體庫 id 的有序集合，選中某個歌單時清單依歌單順序顯示、排序選單停用。
  let savedPlaylists = [];
  let bgmTrackIds = []; // BGM 清單目前的完整成員（原始 id，跟 saved playlists 分開管理）
  let activePlaylistId = null;
  // BGM 待機清單當成一個「系統內建、不能改名/刪除」的假歌單塞進同一套 chip／篩選機制，
  // 這樣使用者可以像切收藏歌單一樣切到「只看 BGM」的畫面，同一顆＋/−按鈕、同一套拖曳排序，
  // 不用另外做一套 UI。真正的讀寫仍然各自呼叫 bgm:* / savedPlaylists:* 對應的事件，
  // 兩者的資料完全分開，只是共用這層瀏覽介面。
  const BGM_PLAYLIST_ID = '__bgm__';

  // 收到伺服器清單→存快取後套用目前的搜尋/排序再渲染
  function render(list) {
    const focused = document.activeElement;
    const row = focused?.matches?.('.lib-select') && !focused.disabled && listEl.contains(focused)
      ? focused.closest('.lib-row[data-id]') : null;
    const view = row ? listEl.closest('.view') : null;
    const id = view?.classList.contains('is-active') ? row.dataset.id : null;
    cache = Array.isArray(list) ? list : [];
    sortedLibrary = null;
    if (selectedIds.size) {
      const known = new Set(cache.map((item) => String(item.id)));
      for (const id of selectedIds) {
        if (!known.has(id)) selectedIds.delete(id);
      }
    }
    applyView();
    // A full snapshot replaces rows. Retain only the same mounted keyboard target.
    if (id && !focused.isConnected && document.activeElement === document.body
        && listEl.closest('.view') === view && view.classList.contains('is-active')) {
      for (const nextRow of listEl.querySelectorAll('.lib-row[data-id]')) {
        if (nextRow.dataset.id !== id) continue;
        const checkbox = nextRow.querySelector('.lib-select');
        if (checkbox && !checkbox.disabled && checkbox.getClientRects().length) {
          checkbox.focus({ preventScroll: true });
        }
        break;
      }
    }
  }

  function sortView(arr) {
    const byPlays = (a, b) => (b.playCount || 0) - (a.playCount || 0) || (b.lastPlayed || 0) - (a.lastPlayed || 0);
    if (sortBy === 'recent') return arr.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
    if (sortBy === 'title' || sortBy === 'artist') {
      libraryCollator ||= new Intl.Collator('zh-Hant');
      return arr.sort((a, b) => libraryCollator.compare(a[sortBy] || '', b[sortBy] || ''));
    }
    return arr.sort(byPlays);
  }

  function pausePreviewPanels() {
    listEl.querySelectorAll('.lib-separate-preview-panel audio').forEach((audio) => audio.pause());
  }

  function closePreviewPanels() {
    pausePreviewPanels();
    listEl.querySelectorAll('.lib-separate-preview-panel').forEach((panel) => panel.remove());
  }

  function virtualSpacer(rowCount, metrics = layoutMetrics()) {
    if (rowCount <= 0) return null;
    const height = Math.max(0, rowCount * metrics.step - metrics.gap);
    const spacer = document.createElement('div');
    spacer.className = 'lib-virtual-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    spacer.style.height = `${height}px`;
    spacer.style.flex = `0 0 ${height}px`;
    return spacer;
  }

  // 回傳的 start/end/firstVisible/lastVisible 都是「項目索引」；清單模式一列一首，
  // 格狀模式一列 cols 首，換算都在這裡做，呼叫端不用分兩套。
  function getVirtualRange() {
    if (!viewCache.length) return { start: 0, end: 0, firstVisible: 0, lastVisible: 0 };
    const { cols, step, gap } = layoutMetrics();
    const totalRows = Math.ceil(viewCache.length / cols);
    const rect = listEl.getBoundingClientRect();
    const viewportHeight = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 720);
    // 視窗上緣若只剩列間距，上一列的卡片已完全離開畫面。
    const firstRow = Math.min(totalRows - 1, Math.floor(Math.max(0, gap - rect.top) / step));
    const visibleRows = Math.max(1, Math.ceil(viewportHeight / step) + 2);
    const lastRow = Math.min(totalRows, firstRow + visibleRows);
    const overscan = viewMode === 'grid' ? Math.max(2, Math.ceil(VIRTUAL_OVERSCAN_ROWS / cols)) : VIRTUAL_OVERSCAN_ROWS;
    const maxRows = viewMode === 'grid' ? Math.max(4, Math.floor(VIRTUAL_MAX_ROWS / cols)) : VIRTUAL_MAX_ROWS;
    // 優先放入實際可見的列。只有可見卡片本身超過上限時才擴充，不為預載擴充。
    const viewportEndRow = Math.min(totalRows, Math.max(firstRow + 1, Math.ceil((viewportHeight - rect.top) / step)));
    const requiredRows = viewportEndRow - firstRow;
    const targetRows = Math.max(requiredRows, Math.min(maxRows, visibleRows + overscan * 2));
    let startRow = Math.max(0, firstRow - Math.min(overscan, targetRows - requiredRows));
    let endRow = Math.min(totalRows, startRow + targetRows);
    if (endRow - startRow < targetRows) startRow = Math.max(0, endRow - targetRows);
    return {
      start: startRow * cols,
      end: Math.min(viewCache.length, endRow * cols),
      firstVisible: firstRow * cols,
      lastVisible: Math.min(viewCache.length, lastRow * cols),
    };
  }

  // 格狀卡片只有約 190px 寬：主要動作（加入、伴奏）留在底部平分，
  // 次要的「加到收藏歌單」「從媒體庫移除」收到封面右上角，滑過才出現（五語都不會被截字）。
  // 改歌名／歌手（以前只能在播放清單改）。NEW 只掛在畫面上第一張卡，不要每張都一個。
  function editButtonHtml(tagNew) {
    const label = escapeHtml(tx('library.edit.button'));
    const badge = tagNew ? ' data-new-feature="library-edit-meta" data-new-placement="after"' : '';
    return `<button class="btn btn-sm btn-ghost lib-edit" type="button" title="${label}" aria-label="${label}"${badge}>✎</button>`;
  }

  // 音檔遺失：跟播放清單、直播準備頁同一套說法（YouTube 來源可自動補回／本機檔需要重新匯入）。
  function missingAudioHtml(item) {
    if (!item.audioMissing || !window.MissingAudio) return '';
    const status = window.MissingAudio.statusOf(item);
    const attr = `data-missing-audio-track="${escapeHtml(String(item.id))}" data-missing-audio-title="${escapeHtml(item.title || '')}"`;
    const kind = status.kind || item.audioRecovery;
    let action = '';
    if (status.key === 'working') {
      action = window.MissingAudio.get(item.id) ? `<button type="button" class="pi-audio-action" data-missing-audio-action="cancel" ${attr}>${escapeHtml(tx('missingAudio.cancel'))}</button>` : '';
    } else if (kind === 'redownload' && !(status.key === 'failed' && status.retryable === false)) {
      action = `<button type="button" class="pi-audio-action" data-missing-audio-action="redownload" ${attr}>${escapeHtml(tx(status.key === 'failed' ? 'missingAudio.retry' : 'missingAudio.redownloadNow'))}</button>`;
    } else {
      // 本機檔、沒有來源，或影片已下架（再試也不會好）：給「重新匯入」。
      action = `<button type="button" class="pi-audio-action" data-missing-audio-action="reimport" ${attr}>${escapeHtml(tx('missingAudio.reimport'))}</button>`;
    }
    const progressAttr = status.key === 'working' && window.MissingAudio.get(item.id) ? ` data-missing-audio-progress="${escapeHtml(String(item.id))}"` : '';
    return `<span class="lib-audio-state pi-badge ${status.key === 'working' ? 'pi-badge--recovering' : 'pi-badge--warning'}"${progressAttr} title="${escapeHtml(status.text)}">${escapeHtml(status.text)}</span> ${action}`;
  }

  function removeButtonHtml() {
    return `<button class="btn btn-sm btn-ghost lib-remove" type="button" title="${tr('從媒體庫移除')}" aria-label="${tr('從媒體庫移除')}">✕</button>`;
  }

  function renderLibraryRow(item, tagNew = false) {
    const row = document.createElement('div');
    row.className = 'lib-row';
    row.dataset.id = item.id;

    const coverUrl = safeHttpUrl(item.cover);
    const restoreLabel = restorePendingIds.get(String(item.id));
    const reorderable = canReorderCollection();
    if (reorderable) row.draggable = true;

    const level = lyricsLevel(item);
    const compact = viewMode === 'grid';
    const checked = selectedIds.has(String(item.id));
    if (checked) row.className = 'lib-row is-selected';
    if (item.audioMissing) row.classList.add('lib-audio-missing');
    row.innerHTML = `
      <input class="lib-select" type="checkbox"${checked ? ' checked' : ''} aria-label="${escapeHtml(tx('library.batch.selectOne', { title: item.title || '' }))}">
      ${reorderable ? `<span class="lib-handle" title="${escapeHtml(tx('library.playlists.dragToReorder'))}" aria-hidden="true">⋮⋮</span>` : ''}
      <div class="lib-cover">${coverUrl ? '' : '♪'}${compact && hasBacking(item) ? `<span class="lib-cover-badge">${escapeHtml(tx('library.grid.backingBadge'))}</span>` : ''}${compact ? coverProgressHtml(item) : ''}${compact && item.audioMissing ? `<div class="lib-audio-line lib-audio-line--cover">${missingAudioHtml(item)}</div>` : ''}${compact ? `<div class="lib-cover-tools">${editButtonHtml(tagNew)}${playlistButtonHtml()}${removeButtonHtml()}</div>` : ''}</div>
      <div class="lib-meta">
        <div class="lib-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
        <div class="lib-sub" data-i18n-skip>${escapeHtml(item.artist || tr('未知歌手'))}${item.duration ? ' · ' + fmtDuration(item.duration) : ''}</div>
        <div class="lib-stats">▶ ${tr(`${item.playCount || 0} 次`)} · ${!compact && item.lastPlayed ? `${fmtDate(item.lastPlayed)} · ` : ''}<button type="button" class="lib-lyrics-state lib-lyrics-state--${level}" data-lib-lyrics title="${escapeHtml(tx(item.lyricsLocked ? 'library.lyrics.manualHint' : 'library.lyrics.change'))}">${escapeHtml(tx(`library.lyrics.${level}`))}${item.lyricsLocked && item.hasLyrics ? escapeHtml(tx('library.lyrics.manualSuffix')) : ''}</button>${item.lyricsSuspect ? ` <button type="button" class="lib-lyrics-flag" data-lib-lyrics title="${escapeHtml(tx('library.lyrics.suspectHint'))}">${escapeHtml(tx('library.lyrics.suspect'))}</button>` : ''}</div>${!compact && item.audioMissing ? `<div class="lib-audio-line">${missingAudioHtml(item)}</div>` : ''}
      </div>
      <div class="lib-actions">
        <button class="btn btn-sm lib-reimport" type="button"${restoreLabel ? ' disabled' : ''}>${restoreLabel || (compact ? tx('library.grid.add') : tr('加入清單'))}</button>
        ${separationButtonHtml(item, compact)}
        ${compact ? '' : editButtonHtml(tagNew) + playlistButtonHtml() + removeButtonHtml()}
      </div>`;

    // Do not interpolate external metadata into a style attribute. The URL
    // has already passed the shared HTTP(S) allow-list before CSSOM receives it.
    if (coverUrl) {
      const cover = row.querySelector('.lib-cover');
      if (cover) cover.style.backgroundImage = `url(${JSON.stringify(coverUrl)})`;
    }
    return row;
  }

  function renderVirtualWindow(force = false, previousView = null) {
    if (!viewCache.length) {
      virtualStart = 0;
      virtualEnd = 0;
      if (listEl.childNodes.length) {
        pausePreviewPanels();
        listEl.innerHTML = '';
      }
      return;
    }

    const range = getVirtualRange();
    // 只有可見範圍快碰到 overscan 邊界才換 window。除了減少 DOM churn，也避免使用者
    // 正在操作試聽面板時，僅僅捲幾個像素就把 <audio> 節點重建掉。
    const guard = viewMode === 'grid' ? gridCols * 2 : Math.max(4, Math.floor(VIRTUAL_OVERSCAN_ROWS / 2));
    const withinCurrentWindow = virtualEnd > virtualStart
      && range.firstVisible >= virtualStart + guard
      && range.lastVisible <= virtualEnd - guard;
    if (!force && withinCurrentWindow) return;
    if (!force && range.start === virtualStart && range.end === virtualEnd) return;

    const previousStart = virtualStart;
    const reusable = new Map();
    if (!force || previousView) {
      const prior = previousView || viewCache;
      let index = previousStart;
      for (const row of listEl.childNodes) {
        if (!row.classList?.contains('lib-row')) continue;
        // NEW 標記跟著目前第一張，兩個視窗交界的首列重新畫。
        if (index !== previousStart) reusable.set(prior[index], row);
        index++;
      }
    }

    virtualStart = range.start;
    virtualEnd = range.end;
    const reuseRows = reusable.size > 0;
    if (reuseRows) closePreviewPanels();
    else pausePreviewPanels();

    // 先量版面、在離線的 fragment 組好整批卡片，最後一次換上。
    // 舊寫法先清空 listEl 再量寬度 → 瀏覽器被迫排版一個空清單，捲動位置被夾回頂端：
    // 在第五排按「做伴奏」或伴奏做完時整頁彈回最上面（2026-09-28 使用者回報）。
    const metrics = currentLayoutMetrics();
    const scroller = scrollParent(listEl);
    const keepTop = scroller ? scroller.scrollTop : 0;
    const nodes = [];
    const topSpacer = virtualSpacer(Math.ceil(virtualStart / metrics.cols), metrics);
    if (topSpacer) nodes.push(topSpacer);
    for (let i = virtualStart; i < virtualEnd; i += 1) {
      const item = viewCache[i];
      const first = i === virtualStart;
      const retained = !first && reusable.get(item);
      if (retained) reusable.delete(item); // 同首若出現多次，每列仍有自己的 DOM。
      nodes.push(retained || renderLibraryRow(item, first));
    }
    const bottomSpacer = virtualSpacer(Math.ceil(viewCache.length / metrics.cols) - Math.ceil(virtualEnd / metrics.cols), metrics);
    if (bottomSpacer) nodes.push(bottomSpacer);
    if (reuseRows && typeof listEl.insertBefore === 'function') {
      const retained = new Set(nodes);
      for (const child of Array.from(listEl.children)) {
        if (!retained.has(child)) child.remove();
      }
      let cursor = listEl.firstElementChild;
      for (const node of nodes) {
        if (node === cursor) cursor = cursor.nextElementSibling;
        else listEl.insertBefore(node, cursor);
      }
    } else if (typeof listEl.replaceChildren === 'function') {
      listEl.replaceChildren(...nodes);
    } else {
      listEl.innerHTML = '';
      nodes.forEach((node) => listEl.appendChild(node));
    }
    if (scroller && scroller.scrollTop !== keepTop) scroller.scrollTop = keepTop;
    if (window.NewBadges) window.NewBadges.scan(listEl);
  }

  // 歌曲庫實際捲動的是外層 .content（不是 listEl 本身）
  function scrollParent(node) {
    if (typeof getComputedStyle !== 'function') return null;
    for (let el = node && node.parentElement; el; el = el.parentElement) {
      const overflowY = getComputedStyle(el).overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    }
    return document.scrollingElement || null;
  }

  function scheduleVirtualRender(force = false) {
    if (force) virtualForceRender = true;
    if (virtualScrollRaf) return;
    virtualScrollRaf = requestAnimationFrame(() => {
      virtualScrollRaf = 0;
      const libraryView = listEl.closest('.view');
      if (libraryView && !libraryView.classList.contains('is-active') && !virtualForceRender) return;
      const shouldForce = virtualForceRender;
      virtualForceRender = false;
      renderVirtualWindow(shouldForce);
    });
  }

  function hasBacking(it) {
    return it.separationStatus === 'done' || !!(it.vocalsFile && it.instrumentalFile);
  }
  const FILTERS = {
    all: () => true,
    'no-lyrics': (it) => !it.hasLyrics || it.lyricsType === 'txt',
    // 有時間軸但只到整句：可以試著升級成逐字
    'line-lyrics': (it) => lyricsLevel(it) === 'line' && !it.lyricsLocked,
    backing: hasBacking,
    'no-backing': (it) => !hasBacking(it),
    // 音檔遺失（換電腦、清過下載資料夾）：可以在這個篩選下「補回全部」（missing-audio-recovery.js）
    'missing-audio': (it) => !!it.audioMissing,
  };

  // 歌詞狀態字樣：跟直播頁準備區用同一套判斷（逐字／逐句／純文字／無歌詞）
  function lyricsLevel(it) {
    if (!it.hasLyrics) return 'none';
    if (it.lyricsType === 'krc') return 'word';
    if (it.lyricsType === 'txt') return 'plain';
    return 'line';
  }

  function renderFilterCounts(base) {
    const filterRoot = document.getElementById('lib-filter');
    if (filterRoot) {
      const counts = { all: base.length, 'no-lyrics': 0, 'line-lyrics': 0, backing: 0, 'no-backing': 0, 'missing-audio': 0 };
      for (const item of base) {
        if (FILTERS['no-lyrics'](item)) counts['no-lyrics']++;
        if (FILTERS['line-lyrics'](item)) counts['line-lyrics']++;
        if (hasBacking(item)) counts.backing++;
        if (item.audioMissing) counts['missing-audio']++;
      }
      counts['no-backing'] = base.length - counts.backing;
      filterRoot.querySelectorAll('[data-count]').forEach((el) => {
        const text = String(counts[el.dataset.count] ?? '');
        if (el.textContent !== text) el.textContent = text;
      });
    }
    const countEl = document.getElementById('lib-count');
    const total = tx('library.countSongs', { count: cache.length });
    if (countEl && countEl.textContent !== total) countEl.textContent = total;
  }

  function renderBatchBar() {
    const bar = document.getElementById('lib-batch');
    if (!bar) return;
    const n = selectedIds.size;
    const countEl = document.getElementById('lib-batch-count');
    if (countEl) countEl.textContent = n ? tx('library.batch.selected', { count: n }) : '';
    ['lib-batch-queue', 'lib-batch-backing', 'lib-batch-clear'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = n === 0 || (id === 'lib-batch-backing' && backingBatchSubmitting);
    });
    // 練唱音軌批次跑的時候選取已清掉，按鈕要留著讓人按「停止」
    const practiceBtn = document.getElementById('lib-batch-practice');
    if (practiceBtn) practiceBtn.disabled = practiceBatchPreparing || (n === 0 && !practiceBatch);
    const wordBtn = document.getElementById('lib-batch-word');
    if (wordBtn) wordBtn.disabled = n === 0 && !wordBatch;
    bar.classList.toggle('has-selection', n > 0);
    const all = document.getElementById('lib-select-all');
    if (all) {
      let picked = 0;
      if (n) {
        for (const item of viewCache) {
          if (selectedIds.has(String(item.id))) picked++;
        }
      }
      all.checked = viewCache.length > 0 && picked === viewCache.length;
      all.indeterminate = picked > 0 && picked < viewCache.length;
    }
  }

  function foldLibrarySearch(value, dictionary) {
    const text = String(value || '').normalize('NFKC').toLowerCase();
    return dictionary ? dictionary.fold(text) : text;
  }

  function searchLibrary(base, query, dictionary) {
    if (!query) return base;
    const useDictionary = !!dictionary;
    return base.filter((item) => {
      const { title, artist } = item;
      let entry = foldedSearchText.get(item);
      if (!entry || entry.useDictionary !== useDictionary || entry.title !== title || entry.artist !== artist) {
        entry = {
          useDictionary, title, artist,
          searchTitle: foldLibrarySearch(title, dictionary),
          searchArtist: foldLibrarySearch(artist, dictionary),
        };
        foldedSearchText.set(item, entry);
      }
      return entry.searchTitle.includes(query) || entry.searchArtist.includes(query);
    });
  }

  function scheduleSearchView() {
    if (!searchViewRaf) searchViewRaf = requestAnimationFrame(() => applyView(true));
  }

  // 套用搜尋過濾 + 排序 → 渲染
  function applyView(queryOnly = false) {
    if (searchViewRaf) cancelAnimationFrame(searchViewRaf);
    searchViewRaf = 0;
    const s2t = window.AppShared?.lyricS2T;
    const dictionary = s2t?.ready() ? s2t : null;
    const q = foldLibrarySearch(searchQuery.trim(), dictionary);
    if (s2t && !dictionary && !dictionaryRequested && /\p{Script=Han}/u.test(q)) {
      dictionaryRequested = true;
      s2t.ensure().then((converter) => {
        if (converter && searchQuery.trim()) scheduleSearchView();
      });
    }
    const activePlaylist = getActivePlaylist();
    if (!activePlaylist && (!sortedLibrary || sortedFor !== sortBy)) {
      sortedFor = sortBy;
      sortedLibrary = sortView(cache.slice());
    }
    // 排序不改變篩選語義，同一份歌庫及排序方式只排序一次。
    const base = activePlaylist ? cache : sortedLibrary;
    let view = searchLibrary(base, q, dictionary);
    renderFilterCounts(view);
    if (filterMode !== 'all' && FILTERS[filterMode]) view = view.filter(FILTERS[filterMode]);
    if (activePlaylist) {
      // 依歌單順序，不套排序選單；歌單裡已不在媒體庫的 id 自然被略過（摘要列會標出數量）
      const byId = new Map(view.map((it) => [String(it.id), it]));
      view = activePlaylist.trackIds.map((id) => byId.get(String(id))).filter(Boolean);
    }

    const previousView = viewCache;
    const reorderable = canReorderCollection();
    const reuse = queryOnly && reorderableView === reorderable;
    reorderableView = reorderable;
    if (reuse && previousView.length === view.length && view.every((item, index) => item === previousView[index])) return;
    viewCache = view;
    if (sortSelect) sortSelect.disabled = !!activePlaylist;
    if (!view.length) {
      renderVirtualWindow(true);
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.textContent = activePlaylist && !activePlaylist.trackIds.length
          ? tx('library.playlists.empty')
          : cache.length
            ? (filterMode === 'all' ? tr('找不到符合的歌曲') : tx('library.filter.emptyForFilter'))
            : tr('尚無記錄，播放任一首歌後會自動加入。');
      }
      renderBatchBar();
      return;
    }
    if (emptyEl) emptyEl.hidden = true;
    renderVirtualWindow(true, reuse ? previousView : null);
    renderBatchBar();
  }

  // ─── AI 人聲分離 ───
  // 2026-09-28 使用者決定：按鈕與功能名稱拿掉「實驗性」字樣。
  // compact＝格狀卡片用的短版（一列放得下）：做伴奏／百分比／試聽，完成狀態改在封面上標。
  function separationStateOf(item) {
    const liveState = window.AiSeparation?.get(item.id);
    const status = !liveState
      ? (item.separationStatus || 'none')
      : liveState.stage === 'done'
        ? 'done'
        : liveState.stage === 'error'
          ? (item.separationStatus === 'done' ? 'done' : 'failed')
          : 'processing';
    return { status, liveState };
  }

  // 格狀卡片：製作中把封面變成進度條（按鈕只寫「製作中」，版面不跑位）
  function coverProgressHtml(item) {
    const { status, liveState } = separationStateOf(item);
    if (status !== 'processing') return '';
    const percent = liveState?.percent ?? 0;
    const label = liveState?.stage === 'queued'
      ? tx('library.grid.queued', { n: liveState.queuePosition || 1 })
      : `${percent}%`;
    return `<div class="lib-cover-progress" style="--p:${percent}%"><span class="lib-cover-progress-fill"></span><b class="lib-cover-progress-text">${escapeHtml(label)}</b>
      <button class="lib-separate-cancel lib-cover-cancel" type="button" title="${escapeHtml(tx('aiJob.cancelAction'))}" aria-label="${escapeHtml(tx('aiJob.cancelAction'))}">✕</button></div>`;
  }

  function separationButtonHtml(item, compact = false) {
    const liveState = window.AiSeparation?.get(item.id);
    // 即時工作狀態優先，且 done/error 也直接採信——不要因為 library:list 尚未把
    // separationStatus 廣播回來就把「剛完成」畫回「製作伴奏中」（兩個事件會競速）。
    const status = !liveState
      ? (item.separationStatus || 'none')
      : liveState.stage === 'done'
        ? 'done'
        : liveState.stage === 'error'
          ? (item.separationStatus === 'done' ? 'done' : 'failed')
          : 'processing';
    if (status === 'done' && compact) {
      return `<button class="btn btn-sm lib-separate-preview" type="button">${tr('試聽')}</button>`;
    }
    if (status === 'processing' && compact) {
      return `<button class="btn btn-sm lib-separate is-making" type="button" disabled>${escapeHtml(tx('library.grid.making'))}</button>`;
    }
    if (compact) {
      return `<button class="btn btn-sm btn-ghost lib-separate" type="button" title="${tx('aiJob.action')}">${tx(status === 'failed' ? 'library.grid.retryBacking' : 'library.grid.makeBacking')}</button>`;
    }
    if (status === 'done') {
      // ✓ 前綴：分離過的歌在清單裡要能一眼掃到，跟其他還沒分離的區分開，不用逐行讀文字。
      return `<button class="btn btn-sm btn-ghost lib-separate" type="button" disabled>✓ ${tx('aiJob.completedAction')}</button>
        <button class="btn btn-sm lib-separate-preview" type="button">${tr('試聽')}</button>`;
    }
    if (status === 'processing') {
      // 進度視覺化：跟 nav.js 的 FFmpeg 下載、app-youtube-import.js 的 .work-item-progress
      // 同一套「細長進度條 + --work-progress CSS 變數」寫法，不是這輪才發明的新元件。
      // 按鈕文字本身仍保留百分比/階段字樣（排隊中/下載模型中/分離中），進度條只是視覺加強。
      const percent = liveState?.percent ?? 0;
      const label = liveState ? window.AiSeparation.label(liveState) : tr('製作伴奏中…');
      return `<div class="lib-separate-wrap">
        <div class="lib-separate-row">
          <button class="btn btn-sm lib-separate" type="button" disabled>${label}${percent ? ` ${percent}%` : ''}</button>
          <button class="btn btn-sm btn-ghost lib-separate-cancel" type="button" title="${tx('aiJob.cancelAction')}" aria-label="${tx('aiJob.cancelAction')}">✕</button>
        </div>
        <div class="lib-separate-progress"><span style="--work-progress:${percent}%"></span></div>
      </div>`;
    }
    const label = status === 'failed' ? tx('aiJob.retryAction') : tx('aiJob.action');
    return `<button class="btn btn-sm btn-ghost lib-separate" type="button">${label}</button>`;
  }

  // 純試聽用：一個統一播放鍵＋兩條獨立音量滑桿（人聲/伴奏），兩個 <audio> 元素本身不顯示
  // 原生控制列，只當成播放引擎用，靠這裡的單一按鈕同步播放/暫停/進度。純原生 <audio>.volume
  // 就能各自調音量，不需要 Web Audio GainNode——這是刻意的最小風險做法，不碰 app-playback.js
  // 既有的（脆弱、已經過大量實戰強化的）主播放引擎。正式的分離播放模式（含變調/變速）已經
  // 另外接在 app-playback.js，這裡維持純試聽用途不變。
  // 滑桿填色軌道（--range-fill，CSS 見 panel.css）：純色軌道只能靠旁邊數字判斷音量/進度，
  // 使用者實測回報「看不出高低」，這裡讓滑桿本身視覺化目前位置，比照 app-playback.js
  // 音量滑桿同一套做法。
  function updateRangeFill(el) {
    if (!el) return;
    const min = parseFloat(el.min) || 0;
    const max = parseFloat(el.max) || 100;
    const pct = max > min ? ((parseFloat(el.value) - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct))}%`);
  }

  function fmtClock(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function togglePreview(item, row) {
    const existing = row.nextElementSibling;
    if (existing && existing.classList.contains('lib-separate-preview-panel')) {
      const vocalsEl = existing.querySelector('.lib-separate-preview-vocals');
      const instEl = existing.querySelector('.lib-separate-preview-instrumental');
      if (vocalsEl) vocalsEl.pause();
      if (instEl) instEl.pause();
      existing.remove();
      return;
    }
    const panel = document.createElement('div');
    panel.className = 'lib-separate-preview-panel';
    panel.innerHTML = `
      <div class="lib-separate-preview-transport">
        <button class="btn btn-sm btn-primary lib-separate-preview-play" type="button" aria-label="${tr('播放試聽')}">▶</button>
        <input class="lib-separate-preview-seek" type="range" min="0" max="1000" value="0">
        <span class="lib-separate-preview-time val">0:00 / 0:00</span>
      </div>
      <div class="lib-separate-preview-volumes">
        <label class="lib-separate-preview-vol-row">${tr('人聲')}
          <input class="lib-separate-preview-vol-vocals" type="range" min="0" max="100" value="100">
        </label>
        <label class="lib-separate-preview-vol-row">${tr('伴奏')}
          <input class="lib-separate-preview-vol-instrumental" type="range" min="0" max="100" value="100">
        </label>
      </div>
      <audio class="lib-separate-preview-vocals" preload="metadata" src="/audio/${encodeURIComponent(item.vocalsFile || '')}"></audio>
      <audio class="lib-separate-preview-instrumental" preload="metadata" src="/audio/${encodeURIComponent(item.instrumentalFile || '')}"></audio>`;
    row.insertAdjacentElement('afterend', panel);

    const vocalsEl = panel.querySelector('.lib-separate-preview-vocals');
    const instEl = panel.querySelector('.lib-separate-preview-instrumental');
    const playBtn = panel.querySelector('.lib-separate-preview-play');
    const seekEl = panel.querySelector('.lib-separate-preview-seek');
    const timeEl = panel.querySelector('.lib-separate-preview-time');
    let isSeeking = false;

    // 伴奏當「主軌」驅動進度條/時間顯示，跟正式分離播放模式（app-playback.js）同一個決定：
    // 一律用同一條做時間基準，避免兩邊各自的 timeupdate 互相打架。
    instEl.addEventListener('timeupdate', () => {
      if (isSeeking || !instEl.duration) return;
      seekEl.value = Math.round((instEl.currentTime / instEl.duration) * 1000);
      updateRangeFill(seekEl);
      timeEl.textContent = `${fmtClock(instEl.currentTime)} / ${fmtClock(instEl.duration)}`;
    });
    // 一次試聽共用兩軌。已暫停或重試時，上一輪 play() 的遲到失敗不得停掉新一輪。
    let previewRun = null;
    function stopPreview() {
      previewRun = null;
      instEl.pause();
      vocalsEl.pause();
      playBtn.textContent = '▶';
      playBtn.setAttribute('aria-label', tr('播放試聽'));
    }
    function failPreview(run, audio, error) {
      if (!run || run !== previewRun) return;
      stopPreview();
      if (!panel.isConnected) return;
      const code = audio.error?.code;
      const track = audio === instEl ? '伴奏' : '人聲';
      console.warn('[LibraryPreview]', track, code || error?.name || 'play');
      toast(tx(code ? 'library.preview.readFailed' : 'library.preview.playFailed', { track: tr(track) }), 'warning');
    }
    instEl.addEventListener('ended', stopPreview);
    const tracks = [instEl, vocalsEl];
    for (const audio of tracks) {
      audio.addEventListener('error', () => failPreview(previewRun, audio));
    }

    playBtn.addEventListener('click', () => {
      if (previewRun) return stopPreview();
      const run = {};
      previewRun = run;
      const failed = tracks.find(audio => audio.error);
      if (failed) return failPreview(run, failed);
      vocalsEl.currentTime = instEl.currentTime;
      playBtn.textContent = '⏸';
      playBtn.setAttribute('aria-label', tx('library.preview.pause'));
      for (const audio of tracks) {
        audio.play().catch(error => failPreview(run, audio, error));
      }
    });

    seekEl.addEventListener('input', () => {
      isSeeking = true;
      updateRangeFill(seekEl);
      if (instEl.duration) {
        const t = (seekEl.value / 1000) * instEl.duration;
        timeEl.textContent = `${fmtClock(t)} / ${fmtClock(instEl.duration)}`;
      }
    });
    seekEl.addEventListener('change', () => {
      if (instEl.duration) {
        const t = (seekEl.value / 1000) * instEl.duration;
        instEl.currentTime = t;
        vocalsEl.currentTime = t;
      }
      isSeeking = false;
    });

    const volVocalsEl = panel.querySelector('.lib-separate-preview-vol-vocals');
    const volInstEl = panel.querySelector('.lib-separate-preview-vol-instrumental');
    updateRangeFill(seekEl);
    updateRangeFill(volVocalsEl);
    updateRangeFill(volInstEl);
    volVocalsEl.addEventListener('input', (e) => {
      vocalsEl.volume = e.target.value / 100;
      updateRangeFill(e.target);
    });
    volInstEl.addEventListener('input', (e) => {
      instEl.volume = e.target.value / 100;
      updateRangeFill(e.target);
    });
  }

  const pendingSeparationStarts = new Map();

  async function startSeparation(item, row) {
    const btn = row.querySelector('.lib-separate');
    const key = String(item.id);
    // A virtualized row can be replaced while waiting for the component or HTTP reply.
    if (!btn || btn.disabled || pendingSeparationStarts.has(key)) return;
    const start = { sent: false, cancelledJobIds: new Set() };
    pendingSeparationStarts.set(key, start);
    btn.disabled = true;
    try {
      await startSeparationRequest(item, btn, start);
    } finally {
      pendingSeparationStarts.delete(key);
    }
  }

  async function startSeparationRequest(item, btn, start) {
    try {
      if (!await window.AiSeparation.ensureReady()) {
        btn.disabled = false;
        return;
      }
    } catch (error) {
      btn.disabled = false;
      toast(tr(`無法準備 AI 伴奏元件：${error.message}`), 'error');
      return;
    }
    btn.textContent = viewMode === 'grid' ? tx('library.grid.making') : tx('aiJob.preparing');
    try {
      start.sent = true;
      const res = await PinAuth.fetchWithPin(`/api/library/${encodeURIComponent(item.id)}/separate`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        // reason 先各自過一次 tr()，再組進外層「啟動分離失敗：{0}」樣板——不然伺服器回傳的
        // 中文訊息（例如「找不到這首歌的音檔」）會被包在已翻譯的外層句子裡卻本身沒被翻譯，
        // 變成中英夾雜；data.error 若是 ALREADY_PROCESSING 這種代碼，tr() 對到沒有的
        // 詞條會原樣傳回，不影響顯示。
        const reason = data.error === 'AI_RUNTIME_NOT_READY'
          ? tr('AI 分離元件尚未安裝，請先到「設定」下載')
          : data.error === 'ALREADY_PROCESSING'
            ? tr('這首歌已經在分離中')
            : data.error === 'WEBGPU_ENGINE_OFFLINE'
              ? tr('WebGPU 分離引擎離線，請確認桌面版已啟動')
              : data.error === 'WEBGPU_ENGINE_BUSY'
                ? tr('WebGPU 分離引擎正在跑另一首歌，請稍後再試')
                : data.error === 'WEBGPU_MODEL_NOT_READY'
                  ? tr('WebGPU 分離模型尚未下載，請先到「設定」下載')
                  : tr(data.error || '伺服器沒有確認');
        toast(tr(`啟動分離失敗：${reason}`), 'error');
        btn.disabled = false;
        btn.textContent = tx('aiJob.action');
        return;
      }
      // The start reply can arrive after the same job has already been cancelled.
      if (start.cancelledJobIds.has(data.jobId)) return;
      const cached = cache.find((x) => x.id === item.id);
      if (cached) cached.separationStatus = 'processing';
      if (viewMode === 'grid') applyView();
    } catch (err) {
      toast(tr(`啟動分離失敗：${err.message}`), 'error');
      btn.disabled = false;
      btn.textContent = tx('aiJob.action');
    }
  }

  async function cancelSeparation(item, row) {
    const btn = row.querySelector('.lib-separate-cancel');
    if (btn) { btn.disabled = true; btn.textContent = '…'; }
    const ok = await window.AiSeparation.cancel(item.id);
    if (!ok) {
      // 多半是工作剛好在按下的瞬間完成了；恢復按鈕，等 done/error 廣播翻面。
      toast(tr('取消失敗，工作可能已經結束'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = '✕'; }
    }
    // 成功時 server 廣播 stage:'cancelled'，下面的 subscriber 會把狀態改回 none 並重畫。
  }

  // SocketClient 跟 PinAuth 一樣是頂層 const 宣告，不會掛在 window 上（見上面
  // fetchWithPin 那個 bug 的教訓）；直接用裸變數，不要再用 window.SocketClient 判斷，
  // 那個判斷式恆假，等於整段訂閱從沒真的執行過。
  window.AiSeparation?.subscribeCancelledIdentity?.((trackId, jobId) => {
    const start = pendingSeparationStarts.get(trackId);
    if (start?.sent) start.cancelledJobIds.add(jobId);
  });

  window.AiSeparation?.subscribe((data) => {
    if (!data || !data.trackId) return;
    const row = listEl.querySelector(`.lib-row[data-id="${CSS.escape(String(data.trackId))}"]`);
    const btn = row && row.querySelector('.lib-separate');
    const cached = cache.find((x) => String(x.id) === String(data.trackId));
    const working = !['done', 'error', 'cancelled'].includes(data.stage);
    if (working && viewMode === 'list' && cached?.separationStatus === 'processing'
        && btn && !btn.disabled && !row.querySelector('.lib-separate-cancel')) {
      // 重試的清單先到時，舊的失敗狀態會先畫出重試鈕。收到新進度才補回這一組控制。
      const slot = btn.closest('.lib-separate-wrap') || btn;
      slot.outerHTML = separationButtonHtml(cached);
      return;
    }
    if (viewMode === 'grid' && row && working) {
      const cover = row.querySelector('.lib-cover-progress');
      if (!cover) { if (cached) cached.separationStatus = 'processing'; applyView(); return; }
      const pct = typeof data.percent === 'number' ? data.percent : 0;
      cover.style.setProperty('--p', `${pct}%`);
      const text = cover.querySelector('.lib-cover-progress-text');
      if (text) text.textContent = data.stage === 'queued' ? tx('library.grid.queued', { n: data.queuePosition || 1 }) : `${pct}%`;
      return;
    }
    if (data.stage === 'done') {
      // library:list 與 separation:progress(stage:done) 是兩個獨立 socket 事件、會競速：
      // 伺服器先送 library:list、再送 done。若 library:list 先到，那次 render() 讀到的
      // liveState.stage 還停在 'inference'（done 事件還沒被 ingest），separationButtonHtml
      // 就照舊畫「製作伴奏中 100%」，之後沒有任何事件再觸發重畫——所以要切畫面或等
      // 下一首完成才會翻成「✓ 已完成」。done 事件走到這裡時 ingest 已把 state 設成 done，
      // 補一次重畫（含 separationStatus 回填，避免 library:list 已重置 cache）才會立即翻面。
      if (cached) cached.separationStatus = 'done';
      toast(tr('人聲分離完成'), 'success');
      applyView();
    } else if (data.stage === 'error') {
      if (cached) cached.separationStatus = 'failed';
      if (row && btn) {
        // 工作已結束，只清這列的進度與取消，不重建媒體庫或中斷別首的試聽。
        const cancel = row.querySelector('.lib-separate-cancel');
        const restoreFocus = cancel && document.activeElement === cancel;
        cancel?.remove();
        row.querySelector('.lib-cover-progress')?.remove();
        row.querySelector('.lib-separate-progress')?.remove();
        btn.classList.remove('is-making');
        btn.disabled = false;
        btn.textContent = tx(viewMode === 'grid' ? 'library.grid.retryBacking' : 'aiJob.retryAction');
        if (restoreFocus) btn.focus({ preventScroll: true });
      }
      const message = data.error === 'ENGINE_INTERRUPTED'
        ? tx('aiJob.engineInterrupted')
        : tr(`人聲分離失敗：${data.errorMessage || data.error || ''}`);
      toast(message, 'error');
    } else if (data.stage === 'cancelled') {
      // 取消：狀態回到可再點的 none，重畫整列（按鈕從「✕/進度條」翻回「製作 AI 伴奏」）。
      if (cached) cached.separationStatus = 'none';
      toast(tr('已取消人聲分離'), 'success');
      applyView();
    } else if (data.stage === 'queued') {
      // GPU/CPU 一次只分離一首（鐵則 #12 同一套理由），2026-08-23 起第二首以後不再直接
      // 被拒絕，而是排隊等前一首完成——按鈕文字要能看出「還沒開始跑」，不是卡住。
      if (btn) btn.textContent = tr(`排隊中（第 ${data.queuePosition || 1} 位）…`);
    } else if (btn) {
      // worker.py 的 progress 是 0.0-1.0 的比例，不是 0-100（見 ai/worker.py）。
      const pct = typeof data.percent === 'number' ? data.percent : null;
      const label = window.AiSeparation.label(data);
      btn.textContent = pct !== null ? `${label} ${pct}%` : label;
      const fill = row && row.querySelector('.lib-separate-progress > span');
      if (fill && pct !== null) fill.style.setProperty('--work-progress', `${pct}%`);
    }
  });

  // 媒體庫列採事件代理：virtual window 換頁時只替換列 DOM，不需要替每個按鈕重新
  // 綁 listener；10k 資料量下 listener 數量仍維持常數。
  listEl.addEventListener('click', (event) => {
    const row = event.target.closest('.lib-row');
    if (!row || !listEl.contains(row)) return;
    const item = cache.find((entry) => String(entry.id) === String(row.dataset.id));
    if (!item) return;
    if (event.target.closest('[data-lib-lyrics]')) {
      // 歌曲庫直接換歌詞：共用直播頁的歌詞選擇器（此時會以浮窗開啟），套用後伺服器寫回歌曲庫
      if (window.LyricPicker) window.LyricPicker.open({ id: item.id, title: item.title, artist: item.artist, duration: item.duration });
      return;
    }
    if (event.target.closest('.lib-edit')) {
      openEditDialog(item);
      return;
    }
    if (event.target.closest('.lib-reimport')) {
      reimport(item, row);
      return;
    }
    if (event.target.closest('.lib-remove')) {
      removeItem(item.id);
      return;
    }
    if (event.target.closest('.lib-playlist-add')) {
      openPlaylistPopover(item, event.target.closest('.lib-playlist-add'));
      return;
    }
    if (event.target.closest('.lib-playlist-remove')) {
      removeFromActivePlaylist(item);
      return;
    }
    if (event.target.closest('.lib-separate-cancel')) {
      cancelSeparation(item, row);
      return;
    }
    if (event.target.closest('.lib-separate-preview')) {
      togglePreview(item, row);
      return;
    }
    if (event.target.closest('.lib-separate')) startSeparation(item, row);
  });

  // scroll 不會 bubble，但 capture 可以接到視窗與內層可捲容器；用單一 RAF 合併同一幀
  // 的多個 scroll 事件。resize 也只需重新算一次 window。
  document.addEventListener('scroll', () => scheduleVirtualRender(), true);
  window.addEventListener('resize', () => {
    closePlaylistPopover();
    scheduleVirtualRender(true);
  });

  function openEditDialog(item) {
    if (!window.TrackEditDialog) return;
    window.TrackEditDialog.open({
      title: item.title || '',
      artist: item.artist || '',
      onSave: (title, artist) => {
        SocketClient.sendWithCallback('library:update-meta', { id: String(item.id), title, artist }, (res) => {
          if (!res || !res.ok) {
            toast(tx('library.edit.failed', { error: res?.error || tx('library.edit.noReply') }), 'error');
            return;
          }
          item.title = res.title;
          item.artist = res.artist;
          sortedLibrary = null;
          window.TrackEditDialog.close();
          toast(tx('library.edit.saved'), 'success');
          applyView();
        });
      },
    });
  }

  function requestSocket(event, data) {
    return new Promise((resolve) => {
      SocketClient.sendWithCallback(event, data, (response) => resolve(response || null));
    });
  }

  async function runRestoreQueue() {
    if (restoreQueueRunning) return;
    restoreQueueRunning = true;
    try {
      while (restoreQueue.length) {
      const job = restoreQueue.shift();
      const { item, btn, originalLabel } = job;
      const itemKey = String(item.id);
      restorePendingIds.set(itemKey, tr('加入中…'));
      const visibleBtn = () => {
        const visibleRow = listEl.querySelector(`.lib-row[data-id="${CSS.escape(itemKey)}"]`);
        return visibleRow?.querySelector('.lib-reimport') || btn;
      };
      const setButton = (label, disabled) => {
        const currentBtn = visibleBtn();
        if (!currentBtn) return;
        currentBtn.disabled = disabled;
        currentBtn.textContent = label;
      };
      setButton(tr('加入中…'), true);
      const fail = (message) => {
        toast(message, 'error');
        restorePendingIds.delete(itemKey);
        setButton(originalLabel, false);
      };

      const resp = await requestSocket('library:reimport', item.id);
      if (resp?.track) {
        const result = await window.VKState.addLibraryTrack(resp.track);
        if (result?.ok) {
          toast(tr(`已加入清單：${item.title}`), 'success');
          restorePendingIds.delete(itemKey);
          setButton(tr('已加入'), true);
        } else {
          fail(tr(`加入播放清單失敗：${result?.error || tr('伺服器沒有確認')}`));
        }
      } else if (resp?.needsDownload && resp.url && window.MissingAudio) {
        // 音檔遺失：先把音檔補回同一筆紀錄（保留歌詞、偏移、分離結果等），再照一般流程加入清單。
        restorePendingIds.set(itemKey, tr('排隊下載中…'));
        setButton(tr('排隊下載中…'), true);
        const final = await window.MissingAudio.recover({ id: item.id, title: item.title, url: resp.url, duration: item.duration });
        const again = final.status === 'done' ? await requestSocket('library:reimport', item.id) : null;
        const added = again?.track ? await window.VKState.addLibraryTrack(again.track) : null;
        if (added?.ok) {
          toast(tr(`已加入清單：${item.title}`), 'success');
          restorePendingIds.delete(itemKey);
          setButton(tr('已加入'), true);
        } else {
          fail(again?.error === 'audio_storage_unavailable' ? tx('missingAudio.failure.sourceFailed')
            : tr(`重新匯入失敗：${final.status === 'done' ? (added?.error || tr('伺服器沒有確認')) : window.MissingAudio.failureText(final.category)}`));
        }
      } else if (resp?.needsDownload && resp.url && window.VKState.importYouTubeUrl) {
        restorePendingIds.set(itemKey, tr('排隊下載中…'));
        setButton(tr('排隊下載中…'), true);
        try {
          await window.VKState.importYouTubeUrl(resp.url);
          toast(tr(`已加入清單：${item.title}`), 'success');
          restorePendingIds.delete(itemKey);
          setButton(tr('已加入'), true);
        } catch (err) {
          fail(tr(`重新匯入失敗：${err.message}`));
        }
      } else {
        fail(resp?.error === 'audio_storage_unavailable' ? tx('missingAudio.failure.sourceFailed')
          : tr('無法重新匯入：無本機音檔也無 YouTube 網址'));
      }
      }
    } finally {
      restoreQueueRunning = false;
    }
  }

  // BGM 篩選畫面下的「加入清單」：這裡的「清單」指 BGM 待機清單，不是正在唱的播放清單。
  // 這首歌本來就已經是 BGM 成員（不然不會出現在這個篩選畫面裡），會走到這條路純粹是
  // 因為音檔不在本機——只需要重新下載/確認音檔，絕對不能呼叫共用的 runRestoreQueue()，
  // 那條路唯一功能就是把歌塞進 playState.playlist（正在唱的清單），跟 BGM 完全是兩件事。
  async function reimportForBgm(item, row) {
    const btn = row.querySelector('.lib-reimport');
    if (!btn || btn.disabled) return;
    const originalLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = tr('加入中…');
    try {
      const resp = await requestSocket('library:reimport', item.id);
      if (resp?.track) {
        // 音檔其實已經在本機，只是 BGM 可播放清單快照還沒反映——重新整理一次即可。
        toast(tr(`已加入 BGM 清單：${item.title}`), 'success');
      } else if (resp?.needsDownload && resp.url && typeof AppShared.queueYouTubeImport === 'function') {
        btn.textContent = tr('排隊下載中…');
        await AppShared.queueYouTubeImport(resp.url, { skipPlaylistInsert: true, source: 'BGM', sourceKey: 'bgm.importSource' });
        toast(tr(`已加入 BGM 清單：${item.title}`), 'success');
      } else {
        toast(resp?.error === 'audio_storage_unavailable' ? tx('missingAudio.failure.sourceFailed')
          : tr('無法重新匯入：無本機音檔也無 YouTube 網址'), 'error');
        btn.disabled = false;
        btn.textContent = originalLabel;
        return;
      }
      refreshBgmMembership();
      btn.textContent = tr('已加入');
    } catch (err) {
      toast(tr(`重新匯入失敗：${err.message}`), 'error');
      btn.disabled = false;
      btn.textContent = originalLabel;
    }
  }

  async function reimport(item, row) {
    if (activePlaylistId === BGM_PLAYLIST_ID) return reimportForBgm(item, row);
    if (!window.VKState) { toast(tr('匯入功能未就緒'), 'error'); return; }
    // 重複加入警告：已在播放清單中就先問，確認後仍會再加一首到清單末端
    if (window.VKState.isInPlaylist && window.VKState.isInPlaylist(item.id)) {
      const confirmed = await window.PanelConfirm?.request({
        title: `再次加入「${item.title}」？`,
        summary: '這首歌已在播放清單中。',
        impact: '確認後會在清單末端再加入一首，不會移除原本的歌曲。',
        confirmLabel: '再加入一首',
      });
      if (!confirmed) return;
    }
    const btn = row.querySelector('.lib-reimport');
    if (!btn || btn.disabled) return;
    const originalLabel = btn.textContent;
    btn.disabled = true;
    const pendingLabel = restoreQueueRunning ? tr('加入佇列中…') : tr('加入中…');
    btn.textContent = pendingLabel;
    restorePendingIds.set(String(item.id), pendingLabel);
    restoreQueue.push({ item, btn, originalLabel });
    runRestoreQueue();
  }

  async function removeItem(id) {
    // 刪除前先確認（媒體庫紀錄含播放次數/歌詞記憶，誤刪要重新匯入）
    const item = cache.find((x) => x.id === id);
    const title = item ? (item.title || '這首歌') : '這首歌';
    const fullLibraryEvent = 'library:list';
    const targetId = String(id);
    let retired = false;
    function observeLibrary(list) {
      if (retired || !Array.isArray(list)) return;
      // This push is the server's complete Library summary, not the active filter.
      let present = false;
      for (const entry of list) {
        const entryId = entry?.id;
        if (!(typeof entryId === 'string' && entryId) && !Number.isFinite(entryId)) return;
        if (String(entryId) === targetId) present = true;
      }
      if (!present) retired = true;
    }
    SocketClient.on(fullLibraryEvent, observeLibrary);
    let confirmed;
    try {
      confirmed = await window.PanelConfirm?.request({
        title: `從媒體庫移除「${title}」？`,
        summary: '這首歌的媒體庫紀錄會被移除。',
        impact: '播放紀錄與媒體庫記憶會一併清除；目前播放清單與已下載音檔不受影響。',
        tone: 'danger',
        confirmLabel: '移除紀錄',
      });
    } finally {
      SocketClient.off(fullLibraryEvent, observeLibrary);
    }
    if (!confirmed) return;
    if (retired) {
      toast(tx('library.removeStale'), 'warning');
      return;
    }
    SocketClient.sendWithCallback('library:remove', id, (res) => {
      if (!res?.ok) return toast(tr(`刪除失敗：${res?.error || tr('伺服器沒有確認')}`), 'error');
      cache = cache.filter((x) => x.id !== id); render(cache); toast(tr('已從媒體庫移除'), 'success');
    });
  }

  function refresh() {
    if (!SocketClient.connected()) return;
    SocketClient.sendWithCallback('library:get', null, (list) => {
      // A timeout/disconnect is not an empty library. An actual [] still clears the view.
      if (Array.isArray(list)) render(list);
    });
  }

  const storageCard = document.getElementById('library-storage');
  const storagePath = document.getElementById('library-storage-path');
  const storageStatus = document.getElementById('library-storage-status');
  const storageChoose = document.getElementById('library-storage-choose');
  let storageInfo = null;
  let legacyPromptShown = false;
  let mediaMigrationState = '';
  const MEDIA_MIGRATION_ACK_MS = 30 * 60 * 1000;

  function renderStorage(info) {
    storageInfo = info || null;
    if (!storageCard || !info?.ok) return;
    storageCard.hidden = false;
    if (storagePath) storagePath.textContent = info.mediaDir || '';
    if (storageStatus && !mediaMigrationState) {
      if (info.migrationSourceReadFailed) {
        storageStatus.textContent = tx('library.storage.sourceFailed');
      } else if (info.migrationSourceDir && (!info.mediaDirExists || !info.mediaEntryCount)) {
        storageStatus.textContent = tr(`目前位置沒有歌曲；搬遷時會自動從原始位置搬移（${info.migrationSourceEntryCount} 個項目）。`);
      } else if (!info.migrationSourceDir) {
        storageStatus.textContent = tr('目前記錄的位置找不到歌曲；請先確認歌曲沒有被移除。');
      } else {
        storageStatus.textContent = info.legacyMigrationRequired
          ? tr('找到舊版歌曲；搬遷後，新下載的歌曲會存到你選擇的磁碟。')
          : tr('新下載與匯入的音檔會存放在這裡。');
      }
    }
    if (storageChoose) storageChoose.disabled = !!mediaMigrationState || !window.ElitesandShell?.chooseMediaLocation;
  }

  function mediaMigrationFailureText(result) {
    if (result?.error === 'stop_playback_first') return tr('請先停止播放中的歌曲，再搬遷媒體庫。');
    if (result?.diagnostic === 'MEDIA_MIGRATION_VALIDATION' && typeof result.validationMessage === 'string') {
      return `${tr(result.validationMessage)} [MEDIA_MIGRATION_VALIDATION]`;
    }
    const stages = {
      MEDIA_MIGRATION_SOURCE: 'library.storage.sourceFailed',
      MEDIA_MIGRATION_LOCAL_AUDIO_UPLOAD: 'library.storage.localAudioUploadInProgress',
      MEDIA_MIGRATION_RESTART_REQUIRED: 'library.storage.finishRestart',
      MEDIA_MIGRATION_PREPARE: 'library.storage.prepareFailed',
      MEDIA_MIGRATION_COPY: 'library.storage.copyFailed',
      MEDIA_MIGRATION_SETTINGS: 'library.storage.settingsFailed',
    };
    const diagnostic = Object.hasOwn(stages, result?.diagnostic) ? result.diagnostic : 'MEDIA_MIGRATION_FAILED';
    const detail = diagnostic === 'MEDIA_MIGRATION_SOURCE' ? ''
      : result?.reason === 'disk_full' ? tx('aiInstall.diskFull')
      : (result?.reason === 'permission' ? tx('library.storage.permission') : '');
    return [tx(stages[diagnostic] || 'library.storage.failed'), detail, `[${diagnostic}]`].filter(Boolean).join(' ');
  }

  async function migrateStorage({ prompted = false } = {}) {
    if (mediaMigrationState) return;
    if (!window.ElitesandShell?.chooseMediaLocation) {
      toast(tr('請在 Elitesand Pro 桌面版中設定媒體位置。'), 'error');
      return;
    }
    const parentDir = await window.ElitesandShell.chooseMediaLocation();
    if (!parentDir) return;
    if (!prompted) {
      const confirmed = await window.PanelConfirm?.request({
        title: tr('搬遷媒體庫？'),
        summary: tr('歌曲、歌詞與封面會先複製到新位置，再移除原本的副本。若目標資料夾已名為 Elitesand Pro Media，會直接使用它，不會再建立一層。'),
        impact: tr('搬遷時請先停止播放；完成後 Elitesand Pro 會重新啟動。'),
        confirmLabel: tr('搬遷並重新啟動'),
      });
      if (!confirmed) return;
    }
    if (mediaMigrationState) return;
    mediaMigrationState = 'pending';
    if (storageChoose) storageChoose.disabled = true;
    if (storageStatus) storageStatus.textContent = tx('library.storage.migrationPending');
    const { result, transport } = await new Promise((resolve) => {
      SocketClient.sendWithCallback('library:storage:migrate', { parentDir }, (result, transport) => resolve({ result, transport }), {
        timeoutMs: MEDIA_MIGRATION_ACK_MS, notifyIfDisconnectedAfterSend: true,
      });
    });
    if (transport?.code === 'DISCONNECTED') {
      mediaMigrationState = '';
      renderStorage(storageInfo);
      if (storageChoose) storageChoose.disabled = false;
      toast(tx('library.storage.migrationNotSent'), 'warning');
      return;
    }
    if (transport || typeof result?.ok !== 'boolean') {
      mediaMigrationState = 'unknown';
      const notice = tx('library.storage.migrationUnknown');
      if (storageStatus) storageStatus.textContent = notice;
      toast(notice, 'warning');
      return;
    }
    mediaMigrationState = result.ok ? 'complete' : '';
    if (!mediaMigrationState) {
      renderStorage(storageInfo);
      if (storageChoose) storageChoose.disabled = false;
    }
    if (!result?.ok) {
      toast(mediaMigrationFailureText(result), 'error');
      return;
    }
    if (storageStatus) storageStatus.textContent = tr('搬遷完成，正在重新啟動。');
    toast(result.oldFilesRemoved ? tr('搬遷完成，正在重新啟動。') : tr('歌曲已複製完成；原位置仍有檔案，正在重新啟動。'), 'success');
    setTimeout(async () => {
      let restarting;
      try { restarting = await window.ElitesandShell.restartAfterMediaMigration?.(); } catch (_) { /* show manual restart guidance */ }
      if (restarting !== true) toast(tr('搬遷完成，但無法自動重新啟動；請手動關閉並重新開啟 Elitesand Pro。'), 'error');
    }, 500);
  }

  async function promptLegacyMigration() {
    if (!storageInfo?.legacyMigrationRequired || storageInfo.migrationSourceReadFailed || legacyPromptShown) return;
    legacyPromptShown = true;
    const confirmed = await window.PanelConfirm?.request({
      title: tr('找到舊版歌曲'),
      summary: tr('舊歌曲目前仍存放在原本的應用程式資料夾。你可以現在搬到安裝磁碟或其他位置。'),
      impact: tr('不搬遷也能繼續使用；下次進入媒體庫仍可隨時設定。'),
      confirmLabel: tr('選擇位置並搬遷'),
    });
    if (confirmed) migrateStorage({ prompted: true });
  }

  function refreshStorage() {
    if (!SocketClient.connected()) return;
    SocketClient.sendWithCallback('library:storage:get', null, (info) => {
      renderStorage(info);
      promptLegacyMigration();
    });
  }

  // ─── 工具列 ───
  const btnRefresh = document.getElementById('lib-refresh');
  const btnCleanup = document.getElementById('lib-cleanup');
  const btnClear = document.getElementById('lib-clear');
  const searchInput = document.getElementById('lib-search');
  const sortSelect = document.getElementById('lib-sort');

  if (searchInput) {
    // 重建結果會停掉兩軌試聽；選字中不套用，內容有變才重畫。
    const applySearch = (event) => {
      if (event.isComposing || searchInput.value === searchQuery) return;
      searchQuery = searchInput.value;
      scheduleSearchView();
    };
    searchInput.addEventListener('input', applySearch);
    searchInput.addEventListener('compositionend', applySearch);
  }
  if (sortSelect) sortSelect.addEventListener('change', () => { sortBy = sortSelect.value; applyView(); });
  // 清單／格狀切換：純顯示偏好，記在這台裝置（不是歌詞／歌單設定，不涉及鐵則 4）
  const viewToggle = document.getElementById('lib-view-toggle');
  function applyViewMode() {
    if (listEl.classList && typeof listEl.classList.toggle === 'function') listEl.classList.toggle('is-grid', viewMode === 'grid');
    viewToggle?.querySelectorAll('[data-view-mode]').forEach((b) => {
      const on = b.dataset.viewMode === viewMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  applyViewMode();
  viewToggle?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-view-mode]');
    if (!btn || btn.dataset.viewMode === viewMode) return;
    viewMode = btn.dataset.viewMode === 'grid' ? 'grid' : 'list';
    try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch (_) { /* 靜默 */ }
    applyViewMode();
    renderVirtualWindow(true);
  });

  // 換歌詞後（不論在直播頁或歌曲庫換）伺服器會通知；只更新這首的狀態，不重抓整個歌曲庫
  SocketClient.on('library:lyrics-updated', (data) => {
    const hit = data && cache.find((entry) => String(entry.id) === String(data.trackId));
    if (!hit) return;
    hit.hasLyrics = !!data.hasLyrics;
    hit.lyricsType = data.lyricsType || null;
    if ('lyricsLocked' in data) hit.lyricsLocked = !!data.lyricsLocked;
    if ('lyricsSuspect' in data) hit.lyricsSuspect = !!data.lyricsSuspect;
    applyView();
  });

  const filterEl = document.getElementById('lib-filter');
  if (filterEl) filterEl.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-filter]');
    if (!tab) return;
    // The active filter is already applied; rebuilding its rows would stop audio previews.
    if (tab.dataset.filter === filterMode && tab.classList.contains('is-active')) return;
    filterMode = tab.dataset.filter;
    filterEl.querySelectorAll('[data-filter]').forEach((b) => {
      const on = b === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    applyView();
    renderMissingBatch();
  });

  // ─── 批次補回（「音檔遺失」篩選）───
  // 換電腦或清過下載資料夾：有網址的歌逐首排隊重新下載（同一個匯入佇列，一次一首），可取消，
  // 結束列出成功幾首、失敗幾首與原因。本機匯入的檔案沒辦法自動補，只會算在「需要重新匯入」。
  const missingBatchEl = document.createElement('div');
  missingBatchEl.className = 'lib-missing-batch';
  missingBatchEl.id = 'lib-missing-batch';
  missingBatchEl.hidden = true;
  if (filterEl && filterEl.parentNode) filterEl.parentNode.insertBefore(missingBatchEl, filterEl.nextSibling);
  let missingBatchState = null; // { done, total, ok, failed, running, finished }

  function renderMissingBatch() {
    const show = filterMode === 'missing-audio' && !!window.MissingAudio;
    missingBatchEl.hidden = !show;
    if (!show) return;
    const missing = cache.filter((it) => it.audioMissing);
    const recoverable = missing.filter((it) => it.audioRecovery === 'redownload');
    const local = missing.length - recoverable.length;
    const st = missingBatchState;
    let html = '';
    if (st && st.running) {
      const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
      const label = tx('missingAudio.batch.running', { done: st.done, total: st.total });
      const cancelLabel = tx('missingAudio.cancel');
      const children = missingBatchEl.children;
      const [status, progress, cancel] = children || [];
      // Progress can arrive between pressing and releasing Cancel. Keep that button and its focus.
      if (!st.finished && children?.length === 3 && status.tagName === 'SPAN'
          && progress.className === 'lib-missing-batch-progress' && cancel.dataset.missingBatch === 'cancel') {
        if (status.textContent !== label) status.textContent = label;
        if (progress.style.getPropertyValue('--ma-progress') !== `${pct}%`) {
          progress.style.setProperty('--ma-progress', `${pct}%`);
        }
        if (cancel.textContent !== cancelLabel) cancel.textContent = cancelLabel;
        return;
      }
      html = `<span>${escapeHtml(label)}</span>
        <span class="lib-missing-batch-progress" style="--ma-progress:${pct}%"><span></span></span>
        <button type="button" class="btn btn-sm btn-ghost" data-missing-batch="cancel">${escapeHtml(cancelLabel)}</button>`;
    } else {
      html = `<span>${escapeHtml(tx('missingAudio.batch.summary', { recoverable: recoverable.length, local }))}</span>
        <button type="button" class="btn btn-sm" data-missing-batch="start"${recoverable.length ? '' : ' disabled'}>${escapeHtml(tx('missingAudio.batch.start', { count: recoverable.length }))}</button>`;
    }
    if (st && st.finished) {
      html += `<p class="lib-missing-batch-result" role="status">${escapeHtml(tx('missingAudio.batch.result', { ok: st.ok, failed: st.failed.length, cancelled: st.cancelled || 0 }))}</p>`;
      if (st.failed.length) {
        html += `<ul class="lib-missing-batch-result">${st.failed.slice(0, 50).map((f) => `<li>${escapeHtml(f.title || f.id)}：${escapeHtml(window.MissingAudio.failureText(f.category))}</li>`).join('')}</ul>`;
      }
    }
    missingBatchEl.innerHTML = html;
  }

  missingBatchEl.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-missing-batch]');
    if (!button || !window.MissingAudio) return;
    if (button.dataset.missingBatch === 'cancel') { window.MissingAudio.cancelBatch(); return; }
    if (window.MissingAudio.isBatchRunning()) return;
    const items = cache.filter((it) => it.audioMissing && it.audioRecovery === 'redownload');
    if (!items.length) return;
    missingBatchState = { done: 0, total: items.length, ok: 0, failed: [], running: true, finished: false };
    renderMissingBatch();
    const summary = await window.MissingAudio.runBatch(items, {
      onProgress: (progress) => { missingBatchState = { ...progress, running: true, finished: false }; renderMissingBatch(); },
    });
    missingBatchState = { ...(summary || missingBatchState), running: false, finished: true };
    renderMissingBatch();
    if (summary) {
      toast(tx('missingAudio.batch.result', { ok: summary.ok, failed: summary.failed.length, cancelled: summary.cancelled || 0 }), summary.failed.length ? 'warning' : 'success');
    }
  });
  document.addEventListener('missing-audio:change', (event) => {
    if (event.detail && event.detail.progress) return; // 進度由徽章就地更新
    if (filterMode === 'missing-audio' || cache.some((it) => it.audioMissing)) scheduleVirtualRender(true);
    renderMissingBatch();
  });

  // ─── 多選批次 ───
  listEl.addEventListener('change', (event) => {
    const box = event.target.closest('.lib-select');
    if (!box) return;
    const row = box.closest('.lib-row');
    if (!row) return;
    const id = String(row.dataset.id);
    if (box.checked) selectedIds.add(id); else selectedIds.delete(id);
    row.classList.toggle('is-selected', box.checked);
    renderBatchBar();
  });
  // Selection-only gestures do not change row contents. Keep the visible
  // rows and any open two-track preview mounted while updating their checks.
  function syncVisibleSelection() {
    listEl.querySelectorAll('.lib-row[data-id]').forEach((row) => {
      const selected = selectedIds.has(row.dataset.id);
      const box = row.querySelector('.lib-select');
      if (box && box.checked !== selected) box.checked = selected;
      row.classList.toggle('is-selected', selected);
    });
  }
  document.getElementById('lib-select-all')?.addEventListener('change', (event) => {
    viewCache.forEach((it) => {
      if (event.target.checked) selectedIds.add(String(it.id)); else selectedIds.delete(String(it.id));
    });
    syncVisibleSelection();
    renderBatchBar();
  });
  function selectedItems() {
    return viewCache.filter((it) => selectedIds.has(String(it.id)))
      .concat(cache.filter((it) => selectedIds.has(String(it.id)) && !viewCache.includes(it)));
  }
  function clearSelection({ selectionOnly = false } = {}) {
    selectedIds.clear();
    if (selectionOnly) syncVisibleSelection();
    else renderVirtualWindow(true);
    renderBatchBar();
  }
  document.getElementById('lib-batch-clear')?.addEventListener('click', () => clearSelection({ selectionOnly: true }));
  // 排進播放清單：走既有的還原佇列（逐首等 ack；缺音檔的會排進 YouTube 下載佇列，鐵則 12）
  document.getElementById('lib-batch-queue')?.addEventListener('click', () => {
    if (!window.VKState) { toast(tr('匯入功能未就緒'), 'error'); return; }
    // 單首「加入清單」遇到重複會先問；批次不逐首跳確認，直接略過已在播放清單裡的歌並告知數量
    const picked = selectedItems();
    const inPlaylist = (item) => !!(window.VKState.isInPlaylist && window.VKState.isInPlaylist(item.id));
    const items = picked.filter((item) => !inPlaylist(item));
    const skipped = picked.length - items.length;
    if (!items.length) { toast(tx('library.batch.allInPlaylist'), 'info'); clearSelection(); return; }
    items.forEach((item) => {
      restorePendingIds.set(String(item.id), tr('加入佇列中…'));
      restoreQueue.push({ item, btn: null, originalLabel: tr('加入清單') });
    });
    toast(tx(skipped ? 'library.batch.queuedSkipped' : 'library.batch.queued', { count: items.length, skipped }), 'success');
    clearSelection();
    runRestoreQueue();
  });
  // 製作伴奏：先確認 AI 元件就緒（安裝流程在 AiSeparation 內），再逐首送出；伺服器一次只跑一首，其餘排隊
  document.getElementById('lib-batch-backing')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    if (backingBatchSubmitting) return;
    const items = selectedItems().filter((it) => !hasBacking(it) && it.separationStatus !== 'processing');
    if (!items.length) { toast(tx('library.batch.nothingToBack'), 'info'); return; }
    // 元件檢查可能共用同一個 Promise；送出期間佇列通知也會重畫工具列。
    backingBatchSubmitting = true;
    btn.disabled = true;
    try {
      await submitBackingBatch(items);
    } finally {
      backingBatchSubmitting = false;
      btn.disabled = selectedIds.size === 0;
    }
  });

  async function submitBackingBatch(items) {
    try {
      if (!await window.AiSeparation.ensureReady()) return;
    } catch (error) {
      toast(tr(`無法準備 AI 伴奏元件：${error.message}`), 'error');
      return;
    }
    let started = 0;
    let failed = 0;
    for (const item of items) {
      try {
        const res = await PinAuth.fetchWithPin(`/api/library/${encodeURIComponent(item.id)}/separate`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          started += 1;
          const cached = cache.find((x) => x.id === item.id);
          if (cached) cached.separationStatus = 'processing';
        } else if (data.error !== 'ALREADY_PROCESSING') {
          failed += 1;
        }
      } catch (_) {
        failed += 1;
      }
    }
    toast(tx(failed ? 'library.batch.backingPartial' : 'library.batch.backingStarted', { count: started, failed }), failed ? 'error' : 'success');
    clearSelection();
    applyView();
  }

  // 升級成逐字歌詞：一次一首請伺服器重新搜尋，線上有同一首的逐字版才換（伺服器端會跳過手動歌詞、
  // 本來就是逐字的歌、以及內容對不上的結果）。跑的時候再按一次＝做完這首就停。
  document.getElementById('lib-batch-word')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    const label = btn.querySelector('[data-i18n]') || btn;
    if (wordBatch) { wordBatch.stop = true; label.textContent = tx('library.batch.practiceStopping'); return; }
    const items = selectedItems().filter((it) => it.hasLyrics && it.lyricsType !== 'krc' && !it.lyricsLocked);
    if (!items.length) { toast(tx('library.batch.wordUpgradeNothing'), 'info'); return; }
    const run = wordBatch = { stop: false };
    clearSelection();
    const counts = { upgraded: 0, skipped: 0, notFound: 0, suspect: 0 };
    for (let i = 0; i < items.length && !run.stop; i++) {
      label.textContent = tx('library.batch.wordUpgradeRunning', { done: i, total: items.length });
      // 伺服器要把所有歌詞來源問一輪（找不到的歌最久，實測 8～12 秒，偶爾更久）再羅馬化。
      // 用預設 8 秒會每首都跳「伺服器回應逾時」，而且上一首還在查就送出下一首、結果全算成略過。
      const res = await new Promise((resolve) => {
        SocketClient.sendWithCallback('library:upgrade-word-lyrics', { id: String(items[i].id) },
          (r) => resolve(r || {}), { timeoutMs: WORD_UPGRADE_TIMEOUT_MS });
      });
      if (res.status === 'upgraded') counts.upgraded += 1;
      else if (res.status === 'mismatch') counts.suspect += 1;
      else if (res.status === 'not-found' || res.status === 'error') counts.notFound += 1;
      else counts.skipped += 1;
    }
    wordBatch = null;
    label.textContent = tx('library.batch.wordUpgrade');
    renderBatchBar();
    const summary = tx(run.stop ? 'library.batch.wordUpgradeStopped' : 'library.batch.wordUpgradeDone', counts)
      + (counts.suspect ? tx('library.batch.wordUpgradeSuspect', counts) : '');
    toast(summary, counts.suspect ? 'warning' : (counts.upgraded ? 'success' : 'info'));
    applyView();
  });

  // 建立練唱音軌：每首照單首的順序——沒有伴奏先做伴奏、自動對時（標成「已對時」的不動）、分析原唱音高。
  // 一次一首（分離與音高分析在伺服器本來就排隊）；跑的時候再按一次＝做完這首就停。
  document.getElementById('lib-batch-practice')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    const label = btn.querySelector('[data-i18n]') || btn;
    if (practiceBatchPreparing) return;
    if (practiceBatch) { practiceBatch.stop = true; label.textContent = tx('library.batch.practiceStopping'); return; }
    if (!window.PracticePrep || !window.AutoSync || !window.AiSeparation) { toast(tx('library.batch.practiceUnavailable'), 'error'); return; }
    const items = selectedItems();
    if (!items.length) return;
    // 都已經有伴奏（人聲）的話不需要分離元件；有缺的才先確認（沒裝會跳出原本的安裝視窗）
    if (items.some((it) => !hasBacking(it))) {
      practiceBatchPreparing = true;
      btn.disabled = true;
      try {
        if (!await window.AiSeparation.ensureReady()) return;
      } catch (error) {
        toast(tr(`無法準備 AI 伴奏元件：${error.message}`), 'error');
        return;
      } finally {
        practiceBatchPreparing = false;
        renderBatchBar();
      }
    }
    const run = practiceBatch = { stop: false };
    clearSelection();
    let done = 0; let failed = 0; let handEdited = 0;
    for (let i = 0; i < items.length && !run.stop; i++) {
      label.textContent = tx('library.batch.practiceRunning', { done: i, total: items.length });
      const id = String(items[i].id);
      try {
        // 在歌詞時間軸編輯器親手對過時間的歌不自動對時（伺服器回 HAND_EDITED），練唱音高照做
        const sync = await window.AutoSync.syncTrack(id, { quiet: true, skipConfirmed: true });
        if (sync && sync.reason === 'HAND_EDITED') handEdited += 1;
        await window.PracticePrep.prepare(id);
        done += 1;
      } catch (_) {
        failed += 1;
      }
    }
    practiceBatch = null;
    label.textContent = tx('library.batch.practice');
    renderBatchBar();
    const key = run.stop ? 'library.batch.practiceStopped' : failed ? 'library.batch.practicePartial' : 'library.batch.practiceDone';
    toast(tx(key, { count: done, failed }) + (handEdited ? tx('library.batch.practiceHandEdited', { count: handEdited }) : ''), failed ? 'warning' : 'success');
    applyView();
  });

  if (btnRefresh) btnRefresh.addEventListener('click', refresh);
  if (storageChoose) storageChoose.addEventListener('click', () => migrateStorage());

  function reportCleanupDirectoryFailure(result) {
    if (result?.error !== 'directory_read_failed') return false;
    toast(tx('library.cleanup.directoryReadFailed'), 'error');
    return true;
  }
  if (btnCleanup) btnCleanup.addEventListener('click', async () => {
    const preview = await new Promise((resolve) => SocketClient.sendWithCallback('library:cleanupAudioPreview', null, resolve));
    if (reportCleanupDirectoryFailure(preview)) return;
    if (!preview?.ok || !preview.previewId) { toast(tr('音檔清理失敗：伺服器沒有確認'), 'error'); return; }
    const confirmed = await window.DangerConfirm?.request({
      title: '確認清理音檔',
      summary: `即將清理 ${preview.deleted} 個可重新下載的音檔，釋放 ${(preview.freedBytes / 1048576).toFixed(1)}MB。`,
      impact: '本機上傳、封面、BGM、收藏歌單與處理中的音檔會保留；清理的音檔需重新下載才能播放。',
      phrase: '清理音檔',
      confirmLabel: '清理音檔',
    });
    if (!confirmed) return;
    SocketClient.sendWithCallback('library:cleanupAudio', { previewId: preview.previewId }, (res) => {
      if (reportCleanupDirectoryFailure(res)) return;
      if (res?.error === 'preview_required') {
        toast(tr('音檔清理預覽已失效，請再按一次「清理音檔」重新確認。'), 'warning');
      } else if (res?.ok && typeof res.deleted === 'number') {
        toast(tr(`已清理 ${res.deleted} 個音檔，釋放 ${(res.freedBytes / 1048576).toFixed(1)}MB`), 'success');
      } else toast(tr('音檔清理失敗：伺服器沒有確認'), 'error');
    });
  });

  if (btnClear) btnClear.addEventListener('click', async () => {
    const confirmed = await window.DangerConfirm?.request({
      title: '確認清空媒體庫',
      summary: `即將清除媒體庫中的 ${cache.length} 筆歌曲紀錄。`,
      impact: '這會刪除播放紀錄、重新匯入資訊及媒體庫保存的歌詞／設定；不會刪除目前播放清單或已下載音檔，且無法復原。',
      phrase: '清空媒體庫',
      confirmLabel: '清空媒體庫',
    });
    if (!confirmed) return;
    SocketClient.sendWithCallback('library:clear', null, (res) => {
      if (res?.ok) { cache = []; render([]); toast(tr('媒體庫已清空'), 'success'); }
      else toast(tr('清空失敗：伺服器沒有確認'), 'error');
    });
  });

  // ─── 儲存歌單 ───
  const chipsEl = document.getElementById('lib-playlist-chips');
  const newForm = document.getElementById('lib-playlist-new');
  const newNameInput = document.getElementById('lib-playlist-new-name');
  const newSubmitBtn = newForm?.querySelector('button[type=submit]');
  const newFromQueueBtn = document.getElementById('lib-playlist-new-from-queue');
  const newCancelBtn = document.getElementById('lib-playlist-new-cancel');
  const actionsEl = document.getElementById('lib-playlist-actions');
  const summaryEl = document.getElementById('lib-playlist-summary');
  const loadBtn = document.getElementById('lib-playlist-load');
  const renameBtn = document.getElementById('lib-playlist-rename');
  const deleteBtn = document.getElementById('lib-playlist-delete');
  let playlistPopover = null;

  function getActivePlaylist() {
    if (activePlaylistId === BGM_PLAYLIST_ID) return { id: BGM_PLAYLIST_ID, name: tx('bgm.playlistTitle'), trackIds: bgmTrackIds, isBgm: true };
    return activePlaylistId ? savedPlaylists.find((p) => p.id === activePlaylistId) || null : null;
  }

  function playlistError(res) {
    const code = res?.error;
    const key = code ? `library.playlists.error.${code}` : null;
    const text = key ? tx(key) : null;
    return text && text !== key ? text : (code || tx('library.playlists.serverNoAck'));
  }

  function playlistButtonHtml() {
    if (activePlaylistId) {
      return `<button class="btn btn-sm btn-ghost lib-playlist-remove" type="button" title="${escapeHtml(tx('library.playlists.removeFrom'))}">−</button>`;
    }
    // BGM 一定存在（系統內建），所以「加入歌單」小面板永遠至少有一個可選目標，
    // 不能再比照舊邏輯「沒有收藏歌單就整顆按鈕都不顯示」——那樣會讓完全沒建過
    // 收藏歌單的使用者（多數新使用者）從主列表完全點不到「加入 BGM」。
    return `<button class="btn btn-sm btn-ghost lib-playlist-add" type="button" title="${escapeHtml(tx('library.playlists.addTo'))}">＋</button>`;
  }

  function renderPlaylistChips(libraryById) {
    if (!chipsEl) return;
    chipsEl.innerHTML = '';
    const libraryIds = libraryById || new Set(cache.map((it) => String(it.id)));
    const mk = (label, id, active) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lib-playlist-chip' + (active ? ' active' : '');
      b.dataset.playlistId = id || '';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      b.textContent = label;
      return b;
    };
    chipsEl.appendChild(mk(tx('library.playlists.all'), '', !activePlaylistId));
    const bgmPresent = bgmTrackIds.filter((id) => libraryIds.has(String(id))).length;
    const bgmChip = mk(`${tx('bgm.playlistTitle')} · ${bgmPresent}`, BGM_PLAYLIST_ID, activePlaylistId === BGM_PLAYLIST_ID);
    bgmChip.classList.add('lib-playlist-chip-bgm');
    chipsEl.appendChild(bgmChip);
    for (const p of savedPlaylists) {
      const present = p.trackIds.filter((id) => libraryIds.has(String(id))).length;
      const chip = mk(`${p.name} · ${present}`, p.id, p.id === activePlaylistId);
      chip.title = p.name;
      chipsEl.appendChild(chip);
    }
    const add = mk(tx('library.playlists.new'), '', false);
    add.classList.add('lib-playlist-chip-new');
    add.dataset.action = 'new';
    chipsEl.appendChild(add);

    const active = getActivePlaylist();
    const isBgmActive = activePlaylistId === BGM_PLAYLIST_ID;
    if (actionsEl) actionsEl.hidden = !active;
    // BGM 是系統內建的固定清單，不能改名/刪除，也絕不能整批「載入播放清單」——
    // 那會違反 BGM 完全不進 playState.playlist 的鐵則，跟一般收藏歌單不是同一件事。
    if (loadBtn) loadBtn.hidden = isBgmActive;
    if (renameBtn) renameBtn.hidden = isBgmActive;
    if (deleteBtn) deleteBtn.hidden = isBgmActive;
    if (active && summaryEl) {
      const total = active.trackIds.length;
      const missing = active.trackIds.filter((id) => !libraryIds.has(String(id))).length;
      summaryEl.textContent = missing
        ? tx('library.playlists.summaryMissing', { count: total, missing })
        : tx('library.playlists.summary', { count: total });
    }
  }

  function setActivePlaylist(id) {
    activePlaylistId = id || null;
    closePlaylistPopover();
    renderPlaylistChips();
    applyView();
  }

  function applySavedPlaylists(list) {
    savedPlaylists = Array.isArray(list) ? list : [];
    // BGM 不是這份清單的成員，是另一套獨立資料——被判定「消失了」清掉目前篩選會把
    // 使用者踢出正在看的 BGM 畫面，每次任何一份收藏歌單變動都會誤觸。
    if (activePlaylistId && activePlaylistId !== BGM_PLAYLIST_ID && !savedPlaylists.some((p) => p.id === activePlaylistId)) {
      activePlaylistId = null;
    }
    renderPlaylistChips();
    applyView();
  }

  function refreshSavedPlaylists({ reportTransportError = true } = {}) {
    if (!SocketClient.connected()) return;
    SocketClient.sendWithCallback('savedPlaylists:get', null, (list) => {
      if (Array.isArray(list)) applySavedPlaylists(list);
    }, { reportTransportError });
  }

  // BGM 清單成員（見 app-bgm.js）：這裡只讀成員關係——決定「加入歌單」小面板的勾選狀態、
  // 「BGM」這個假歌單 chip 的篩選內容與人數。實際播放完全是 app-bgm.js 自己的事，不碰。
  function refreshBgmMembership() {
    if (!SocketClient.connected()) return;
    SocketClient.sendWithCallback('bgm:list', null, (result) => {
      if (result?.ok === false || !Array.isArray(result?.trackIds)) return;
      bgmTrackIds = result.trackIds;
      renderPlaylistChips();
      if (activePlaylistId === BGM_PLAYLIST_ID) applyView();
    });
  }

  function showNewForm(show) {
    if (!newForm) return;
    newForm.hidden = !show;
    if (show) {
      if (!creatingPlaylist) newNameInput.value = '';
      requestAnimationFrame(() => newNameInput.focus());
    }
  }

  let creatingPlaylist = false;
  function setPlaylistCreating(pending) {
    creatingPlaylist = pending;
    if (newSubmitBtn) newSubmitBtn.disabled = pending;
    if (newFromQueueBtn) newFromQueueBtn.disabled = pending;
    if (newNameInput) newNameInput.readOnly = pending;
    newForm?.setAttribute('aria-busy', String(pending));
  }

  function createPlaylist(fromQueue) {
    if (creatingPlaylist) return;
    const name = newNameInput?.value.trim();
    if (!name) { toast(tx('library.playlists.error.name_required'), 'error'); newNameInput?.focus(); return; }
    const trackIds = fromQueue ? (window.VKState?.getPlaylistIds?.() || []) : [];
    if (fromQueue && !trackIds.length) { toast(tx('library.playlists.queueEmpty'), 'error'); return; }
    setPlaylistCreating(true);
    SocketClient.sendWithCallback('savedPlaylists:create', { name, trackIds }, (res, transportError) => {
      setPlaylistCreating(false);
      if (res?.ok !== true) {
        if (res?.ok === false) return toast(playlistError(res), 'error');
        if (transportError?.code === 'DISCONNECTED') return toast(tx('library.playlists.createNotSent'), 'warning');
        // 已送出但沒確認，不等於未建立。先讀回，不自動再送一次。
        console.warn('[SavedPlaylists] CREATE_UNCONFIRMED');
        refreshSavedPlaylists({ reportTransportError: false });
        return toast(tx('library.playlists.createUnconfirmed'), 'warning');
      }
      showNewForm(false);
      toast(fromQueue
        ? tx('library.playlists.createdFromQueue', { name: res.playlist.name, count: res.playlist.trackIds.length })
        : tx('library.playlists.created', { name: res.playlist.name }), 'success');
      // 廣播會再送一次完整清單；先本地更新讓 chip 立刻出現並切過去
      savedPlaylists = savedPlaylists.filter((p) => p.id !== res.playlist.id).concat([res.playlist]);
      setActivePlaylist(res.playlist.id);
    }, { reportTransportError: false });
  }

  function renamePlaylist() {
    const active = getActivePlaylist();
    if (!active || active.isBgm) return;
    const chip = chipsEl?.querySelector(`.lib-playlist-chip[data-playlist-id="${CSS.escape(active?.id || '')}"]`);
    if (!chip) return;
    // 就地改名：chip 換成輸入框，Enter 送出、Esc 取消、失焦視同送出
    const input = document.createElement('input');
    input.className = 'input lib-playlist-chip-input';
    input.type = 'text';
    input.maxLength = 60;
    input.value = active.name;
    chip.replaceWith(input);
    let done = false;
    const finish = (commit) => {
      if (done) return; done = true;
      const name = input.value.trim();
      if (commit && name && name !== active.name) {
        SocketClient.sendWithCallback('savedPlaylists:rename', { id: active.id, name }, (res) => {
          if (!res?.ok) toast(playlistError(res), 'error');
          else active.name = res.playlist.name;
          renderPlaylistChips();
        });
      } else renderPlaylistChips();
    };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.focus();
    input.select();
  }

  async function deletePlaylist() {
    const active = getActivePlaylist();
    if (!active || active.isBgm) return;
    const confirmed = await window.PanelConfirm?.request({
      title: tx('library.playlists.deleteTitle', { name: active.name }),
      summary: tx('library.playlists.deleteSummary'),
      impact: tx('library.playlists.deleteImpact'),
      tone: 'danger',
      confirmLabel: tx('library.playlists.delete'),
    });
    if (!confirmed) return;
    SocketClient.sendWithCallback('savedPlaylists:delete', active.id, (res) => {
      if (!res?.ok) return toast(playlistError(res), 'error');
      const remaining = savedPlaylists.filter((p) => p.id !== active.id);
      // 伺服器的清單推播可能已移除這份歌單，回覆到達時不要重繪或重置新選擇。
      if (remaining.length === savedPlaylists.length) return;
      savedPlaylists = remaining;
      if (activePlaylistId === active.id) setActivePlaylist(null);
      else renderPlaylistChips();
    });
  }

  async function loadActivePlaylist() {
    const active = getActivePlaylist();
    if (!active || active.isBgm || !window.VKState) return;
    const byId = new Map(cache.map((it) => [String(it.id), it]));
    const items = active.trackIds.map((id) => byId.get(String(id))).filter(Boolean);
    if (!items.length) { toast(tx('library.playlists.empty'), 'error'); return; }
    const dup = items.filter((it) => window.VKState.isInPlaylist?.(it.id)).length;
    const confirmed = await window.PanelConfirm?.request({
      title: tx('library.playlists.loadTitle', { name: active.name }),
      summary: tx('library.playlists.loadSummary', { count: items.length }),
      impact: tx('library.playlists.loadImpact', { dup }),
      confirmLabel: tx('library.playlists.loadConfirm'),
    });
    if (!confirmed) return;
    // 走跟單首「加入清單」完全相同的逐首佇列：一次只還原一首，音檔不在的走 YouTube 匯入佇列
    for (const item of items) {
      const key = String(item.id);
      if (restorePendingIds.has(key)) continue;
      restorePendingIds.set(key, tr('加入佇列中…'));
      restoreQueue.push({ item, btn: null, originalLabel: tr('加入清單') });
    }
    renderVirtualWindow(true);
    toast(tx('library.playlists.loadQueued', { count: items.length }), 'info');
    runRestoreQueue();
  }

  function removeFromActivePlaylist(item) {
    const active = getActivePlaylist();
    if (!active) return;
    if (active.isBgm) {
      SocketClient.sendWithCallback('bgm:removeTracks', { trackIds: [item.id] }, (res) => {
        if (!res?.ok) return toast(playlistError(res), 'error');
        bgmTrackIds = res.trackIds || bgmTrackIds;
        renderPlaylistChips();
        applyView();
      });
      return;
    }
    SocketClient.sendWithCallback('savedPlaylists:removeTracks', { id: active.id, trackIds: [item.id] }, (res) => {
      if (!res?.ok) return toast(playlistError(res), 'error');
      active.trackIds = res.playlist.trackIds;
      renderPlaylistChips();
      applyView();
    });
  }

  // ─── 收藏歌單內拖曳排序 ───
  // 搜尋／篩選中不可拖（看到的是子集合，順序語義不明確）；伺服器 setOrder 會把面板看不到的
  // 「已不在媒體庫」id 依原順序補回末端，所以這裡只送目前可見全量的順序即可。
  // 機制本身跟播放清單（app-playlist.js）共用 SharedUtils.attachRowDragReorder。
  function canReorderCollection() {
    return !!activePlaylistId && !searchQuery.trim() && filterMode === 'all';
  }
  SharedUtils.attachRowDragReorder({
    listEl,
    rowSelector: '.lib-row',
    handleSelector: '.lib-handle',
    canReorder: canReorderCollection,
    onDragStart: () => closePlaylistPopover(),
    onDrop: (rowFrom, rowTo, droppedOnBlank) => {
      // DOM 索引從目前掛載的第一列算起；送往歌單的順序則包含整份可用曲目。
      const from = virtualStart + rowFrom;
      const to = droppedOnBlank ? viewCache.length : virtualStart + rowTo;
      const ids = viewCache.map((it) => String(it.id));
      let insertAt = to > from ? to - 1 : to;
      insertAt = Math.max(0, Math.min(ids.length - 1, insertAt));
      if (insertAt === from) return;
      const [moved] = ids.splice(from, 1);
      ids.splice(insertAt, 0, moved);
      reorderActivePlaylist(ids);
    },
  });

  function reorderActivePlaylist(orderedIds) {
    const active = getActivePlaylist();
    if (!active) return;
    const previous = active.trackIds.slice();
    // 先樂觀重排讓畫面立刻跟手，伺服器拒絕才回滾
    const placed = new Set(orderedIds);
    const optimistic = orderedIds.concat(previous.filter((id) => !placed.has(String(id))));
    if (active.isBgm) {
      bgmTrackIds = optimistic;
      applyView();
      SocketClient.sendWithCallback('bgm:setOrder', { trackIds: orderedIds }, (res) => {
        if (!res?.ok) { bgmTrackIds = previous; applyView(); toast(playlistError(res), 'error'); return; }
        bgmTrackIds = res.trackIds || bgmTrackIds;
        applyView();
      });
      return;
    }
    active.trackIds = optimistic;
    applyView();
    SocketClient.sendWithCallback('savedPlaylists:setOrder', { id: active.id, trackIds: orderedIds }, (res) => {
      if (!res?.ok) { active.trackIds = previous; applyView(); toast(playlistError(res), 'error'); return; }
      active.trackIds = res.playlist.trackIds;
      applyView();
    });
  }

  // 「＋」小面板：列出所有歌單＋勾選框，勾／取消勾即時送出
  function closePlaylistPopover() {
    if (!playlistPopover) return;
    playlistPopover.remove();
    playlistPopover = null;
  }

  function openPlaylistPopover(item, anchor) {
    closePlaylistPopover();
    const pop = document.createElement('div');
    pop.className = 'lib-playlist-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', tx('library.playlists.addTo'));
    const key = String(item.id);
    if (!savedPlaylists.length) {
      const empty = document.createElement('p');
      empty.className = 'field-hint m-0';
      empty.textContent = tx('library.playlists.noneYet');
      pop.appendChild(empty);
    }
    for (const p of savedPlaylists) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = p.trackIds.some((id) => String(id) === key);
      cb.addEventListener('change', () => {
        cb.disabled = true;
        const event = cb.checked ? 'savedPlaylists:addTracks' : 'savedPlaylists:removeTracks';
        SocketClient.sendWithCallback(event, { id: p.id, trackIds: [item.id] }, (res) => {
          cb.disabled = false;
          if (!res?.ok) { cb.checked = !cb.checked; return toast(playlistError(res), 'error'); }
          p.trackIds = res.playlist.trackIds;
          renderPlaylistChips();
        });
      });
      const text = document.createElement('span');
      text.dataset.i18nSkip = '1';
      text.textContent = p.name;
      label.appendChild(cb);
      label.appendChild(text);
      pop.appendChild(label);
    }

    // BGM 待機清單：跟收藏歌單分開管理，但共用同一個「加入歌單」入口——這是使用者
    // 從媒體庫把已下載的歌重新加回 BGM 清單（例如刪掉又想加回來）唯一的路徑，
    // 不需要重新匯入一次。
    const divider = document.createElement('hr');
    divider.className = 'lib-playlist-popover-divider';
    pop.appendChild(divider);
    const bgmLabel = document.createElement('label');
    const bgmCb = document.createElement('input');
    bgmCb.type = 'checkbox';
    bgmCb.checked = bgmTrackIds.some((id) => String(id) === key);
    bgmCb.addEventListener('change', () => {
      bgmCb.disabled = true;
      const event = bgmCb.checked ? 'bgm:addTracks' : 'bgm:removeTracks';
      SocketClient.sendWithCallback(event, { trackIds: [item.id] }, (res) => {
        bgmCb.disabled = false;
        if (!res?.ok) { bgmCb.checked = !bgmCb.checked; return toast(playlistError(res), 'error'); }
        if (Array.isArray(res.trackIds)) bgmTrackIds = res.trackIds;
      });
    });
    const bgmText = document.createElement('span');
    bgmText.textContent = tx('bgm.playlistTitle');
    bgmLabel.appendChild(bgmCb);
    bgmLabel.appendChild(bgmText);
    pop.appendChild(bgmLabel);
    // 放進頁面後再量實際大小，視窗底部空間不夠時改往上展開。
    const rect = anchor.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const margin = 8;
    pop.style.top = pop.style.left = '0px';
    pop.style.maxWidth = `${Math.max(1, clientWidth - margin * 2)}px`;
    document.body.appendChild(pop);
    let { width, height } = pop.getBoundingClientRect();
    const maxHeight = Math.max(1, clientHeight - margin * 2);
    if (height > maxHeight) {
      pop.style.maxHeight = `${maxHeight}px`;
      ({ width, height } = pop.getBoundingClientRect());
    }
    const below = rect.bottom + 6;
    const top = below + height <= clientHeight - margin ? below : rect.top - height - 6;
    pop.style.top = `${Math.round(Math.max(margin, Math.min(clientHeight - margin - height, top)))}px`;
    pop.style.left = `${Math.round(Math.max(margin, Math.min(clientWidth - margin - width, rect.right - width)))}px`;
    playlistPopover = pop;
    requestAnimationFrame(() => pop.querySelector('input')?.focus());
  }

  document.addEventListener('pointerdown', (e) => {
    if (playlistPopover && !playlistPopover.contains(e.target) && !e.target.closest('.lib-playlist-add')) closePlaylistPopover();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && playlistPopover) closePlaylistPopover(); });
  document.addEventListener('scroll', (e) => {
    // 捲動選單本身不會改變按鈕位置，只有外部捲動才需要收起。
    if (e.target instanceof Node && playlistPopover?.contains(e.target)) return;
    closePlaylistPopover();
  }, true);

  if (chipsEl) chipsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.lib-playlist-chip');
    if (!chip) return;
    if (chip.dataset.action === 'new') { showNewForm(newForm?.hidden !== false); return; }
    setActivePlaylist(chip.dataset.playlistId || null);
  });
  if (newForm) newForm.addEventListener('submit', (e) => { e.preventDefault(); createPlaylist(false); });
  if (newFromQueueBtn) newFromQueueBtn.addEventListener('click', () => createPlaylist(true));
  if (newCancelBtn) newCancelBtn.addEventListener('click', () => showNewForm(false));
  if (newNameInput) newNameInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') showNewForm(false); });
  if (loadBtn) loadBtn.addEventListener('click', loadActivePlaylist);
  if (renameBtn) renameBtn.addEventListener('click', renamePlaylist);
  if (deleteBtn) deleteBtn.addEventListener('click', deletePlaylist);
  SocketClient.on('savedPlaylists:list', applySavedPlaylists);
  SocketClient.on('bgm:playlist', (payload) => {
    if (!Array.isArray(payload?.trackIds)) return;
    bgmTrackIds = payload.trackIds;
    renderPlaylistChips();
    if (activePlaylistId === BGM_PLAYLIST_ID) applyView();
  });
  renderPlaylistChips();

  // ─── 事件：切到媒體庫視圖時自動刷新；伺服器推播時更新 ───
  document.addEventListener('player-mode:confirmed-entry', closePreviewPanels);
  document.addEventListener('view:change', (e) => {
    if (e.detail && e.detail.view === 'library') {
      // An explicit click on the already-visible tab is not a refresh.
      // Keep the live preview and its controls; Refresh and new entries still reload.
      if (e.detail.reselected === true) return;
      scheduleVirtualRender(true);
      refresh();
      refreshStorage();
      refreshSavedPlaylists();
      refreshBgmMembership();
    } else if (e.detail?.view === 'karaoke') {
      // 回到直播後沒有試聽控制列，別讓人聲和伴奏在背景跟著直播一起播。
      closePreviewPanels();
    }
  });
  SocketClient.on('library:list', (list) => {
    render(list || []);
    let libraryById;
    if (Array.isArray(list) && typeof window.AppBgm?.syncLibraryTitles === 'function') {
      // Use the same membership lookup for the chips; do not walk the Library twice.
      libraryById = new Map();
      for (const item of cache) libraryById.set(String(item.id), item);
      window.AppBgm.syncLibraryTitles(libraryById);
    }
    renderPlaylistChips(libraryById);
    renderMissingBatch();
  });
  // 導播台、迷你播放器或遙控器都能在其他頁起播。等 SoundTouch 確認新一輪播放，
  // 只收起已藏到背景且仍在播的試聽，保留前景操作與已暫停的試聽。
  let libraryLivePlaying = false;
  window.AppShared?.subscribePracticePlayback?.(snapshot => {
    const playing = snapshot?.valid === true && snapshot.playing === true;
    const started = playing && !libraryLivePlaying;
    libraryLivePlaying = playing;
    if (!started || listEl.closest('.view')?.classList.contains('is-active') !== false) return;
    for (const panel of listEl.querySelectorAll('.lib-separate-preview-panel')) {
      const tracks = Array.from(panel.querySelectorAll('audio'));
      if (!tracks.some(audio => audio.paused === false)) continue;
      tracks.forEach(audio => audio.pause());
      panel.remove();
    }
  });
  // 語系切換時重繪：render() 只在收到伺服器資料才會跑，光切語言不會自動更新已經畫出來的列。
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('i18n:change', () => { renderPlaylistChips(); if (cache.length) applyView(); });
  }
  SocketClient.on('connection-change', (ok) => { if (ok) { /* 連線後若正在媒體庫視圖則刷新 */
    const v = document.querySelector('.view[data-view="library"]');
    if (v && v.classList.contains('is-active')) {
      refresh();
      refreshStorage();
      refreshSavedPlaylists();
      refreshBgmMembership();
    }
  } });
})();
