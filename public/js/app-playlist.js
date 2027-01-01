/**
 * 播放清單 UI —— 渲染／拖曳排序／移除／曲目編輯／匯出匯入。
 *
 * 跨模組共用狀態透過 AppShared.state（getter/setter 代理到 app.js 內部變數）讀寫；
 * playTrack/stopPlayback/showToast/updateMiniPlayerInfo 是播放模組（目前仍在 app.js，
 * 之後批次搬到 app-playback.js）透過 AppShared 暴露的函式。
 *
 * 對外暴露 AppShared.renderPlaylist/setMarqueeText/measureMarquee/updateMarquee，
 * 供播放模組更新「正在播放」大標題與跑馬燈用。
 */
(function () {
  'use strict';

  const { formatTime, escapeHtml, safeHttpUrl } = SharedUtils;
  const { dom } = AppShared;
  const state = AppShared.state;
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;

  // 歌單變動時才加總，每秒只扣掉正在播的那一列已走過的時間。
  let remainingEstimate = null;
  let elapsedRow = null;
  let elapsedSeconds = 0;
  function paintRemainingTime() {
    if (!dom.playlistCount || !remainingEstimate) return;
    const { count, entryId, duration, total } = remainingEstimate;
    const used = entryId && elapsedRow === entryId ? Math.min(elapsedSeconds, duration) : 0;
    const time = total - used;
    const label = t('playlist.count', { count }) + (time > 0 ? t('playlist.remaining', { time: formatTime(time) }) : '');
    if (dom.playlistCount.textContent !== label) dom.playlistCount.textContent = label;
  }

  function updatePlaylistElapsed(entryId, seconds) {
    if (!entryId || state.playlist[state.currentTrackIndex]?.entryId !== entryId ||
        !Number.isFinite(seconds) || seconds < 0) return;
    const elapsed = Math.floor(seconds);
    if (elapsedRow === entryId && elapsedSeconds === elapsed) return;
    elapsedRow = entryId;
    elapsedSeconds = elapsed;
    if (remainingEstimate?.entryId === entryId && remainingEstimate.duration > 0) paintRemainingTime();
  }

  // 搜尋／篩選與批次選取只存在目前控制台，絕不寫進 state.json 或廣播給 OBS。
  // 選取 key 綁在記憶體中的歌曲物件。同步換掉物件時，只承接可確認是同首、同一列的勾選；
  // 不以歌曲 id 將勾選套到另一筆重複歌曲。
  let playlistFilterQuery = '';
  let playlistFilterMode = 'all';
  let selectionMode = false;
  let selectionKeySerial = 0;
  const selectionKeyByTrack = new WeakMap();
  const selectedTrackKeys = new Set();

  function getSelectionKey(track) {
    if (!track || typeof track !== 'object') return '';
    let key = selectionKeyByTrack.get(track);
    if (!key) {
      selectionKeySerial += 1;
      key = `playlist-track-${selectionKeySerial}`;
      selectionKeyByTrack.set(track, key);
    }
    return key;
  }

  // 暫停、繼續和換曲也會送 state:sync。新物件只承接同曲、同一列的勾選；
  // 舊版沒列 ID、ID 重複或剛成為目前歌曲，都不能把別列帶進批次移除。
  function carryPlaylistSelection(previous, incoming, currentIndex) {
    if (!selectionMode || !selectedTrackKeys.size) return;
    const uniqueRows = (rows) => {
      const byId = new Map();
      for (const row of rows) {
        const id = row?.entryId;
        if (typeof id === 'string' && id) byId.set(id, byId.has(id) ? null : row);
      }
      return byId;
    };
    const prior = uniqueRows(previous);
    for (const [id, row] of uniqueRows(incoming)) {
      if (!row || row === incoming[currentIndex] || !row.id) continue;
      const old = prior.get(id);
      if (!old || old.id !== row.id) continue;
      const key = selectionKeyByTrack.get(old);
      if (selectedTrackKeys.has(key)) selectionKeyByTrack.set(row, key);
    }
  }

  function normalizeFilterText(value) {
    const text = String(value || '').normalize('NFKC').toLocaleLowerCase('zh-TW');
    // 同歌曲庫搜尋：簡繁也當成一樣（只用來比對）。字典還沒載入時，搜尋字有漢字就先載、載好重畫一次。
    const s2t = AppShared.lyricS2T;
    if (!s2t) return text;
    if (s2t.ready()) return s2t.fold(text);
    if (/\p{Script=Han}/u.test(text) && !s2tFoldRequested) {
      s2tFoldRequested = true;
      s2t.ensure().then((conv) => { if (conv) AppShared.renderPlaylist(); });
    }
    return text;
  }
  let s2tFoldRequested = false;

  function isTrackPlayed(track, index, currentTrackIndex = state.currentTrackIndex) {
    if (track && track.entryId && state.playedEntryIds instanceof Set) {
      if (state.playedEntryIds.has(track.entryId)) return true;
      if (state.playedEntryIdsSynced) return false;
    }
    // 舊伺服器／尚未收到新版 state:sync 時維持原本的索引推算，避免 UI 短暫全部變未唱。
    return currentTrackIndex >= 0 && index < currentTrackIndex;
  }

  // 連續輸入時，只重算搜尋欄位有變動的歌曲。字典載好後，先前的原文比對也要重算。
  const playlistSearchCache = new WeakMap();
  function playlistSearchText(track) {
    const { title, artist, performer, originalArtist } = track;
    const dictionary = AppShared.lyricS2T?.ready() ? AppShared.lyricS2T : null;
    const cached = playlistSearchCache.get(track);
    if (cached && cached.dictionary === dictionary && cached.title === title && cached.artist === artist &&
        cached.performer === performer && cached.originalArtist === originalArtist) return cached.text;
    const text = normalizeFilterText([title, artist, performer, originalArtist].filter(Boolean).join(' '));
    playlistSearchCache.set(track, { title, artist, performer, originalArtist, dictionary, text });
    return text;
  }

  function trackMatchesFilter(track, index, currentTrackIndex, query) {
    if (query && !playlistSearchText(track).includes(query)) return false;

    switch (playlistFilterMode) {
      case 'upcoming': return index !== currentTrackIndex && !isTrackPlayed(track, index, currentTrackIndex);
      case 'played': return isTrackPlayed(track, index, currentTrackIndex) && index !== currentTrackIndex;
      case 'no-lyrics': return !(track.hasLyrics || track.lyrics);
      case 'missing-audio': return !!track.audioMissing;
      default: return true;
    }
  }

  function isFilterActive() {
    return !!playlistFilterQuery.trim() || playlistFilterMode !== 'all';
  }

  function reconcileSelectedTracks() {
    if (!selectedTrackKeys.size) return;
    const currentTrackIndex = state.currentTrackIndex;
    const validKeys = new Set(state.playlist.map((track, index) => (
      index === currentTrackIndex ? null : getSelectionKey(track)
    )).filter(Boolean));
    selectedTrackKeys.forEach((key) => {
      if (!validKeys.has(key)) selectedTrackKeys.delete(key);
    });
  }

  function selectedTracks() {
    const currentTrackIndex = state.currentTrackIndex;
    return state.playlist.map((track, index) => ({ track, index, key: getSelectionKey(track) }))
      .filter(({ index, key }) => index !== currentTrackIndex && selectedTrackKeys.has(key));
  }

  function visibleSelectableTracks() {
    const currentTrackIndex = state.currentTrackIndex;
    const query = normalizeFilterText(playlistFilterQuery).trim();
    return state.playlist.map((track, index) => ({ track, index, key: getSelectionKey(track) }))
      .filter(({ track, index }) => index !== currentTrackIndex && trackMatchesFilter(track, index, currentTrackIndex, query));
  }

  function syncPlaylistTools(visibleCount, selectedCount = 0, selectableVisibleCount = 0, allVisibleSelected = false) {
    const playlist = state.playlist;
    const activeFilter = isFilterActive();

    if (dom.playlist) {
      dom.playlist.classList.toggle('is-selecting', selectionMode);
      dom.playlist.classList.toggle('is-filtered', activeFilter);
    }
    if (dom.playlistFilterResult) {
      dom.playlistFilterResult.textContent = playlist.length
        ? (activeFilter
          ? t('playlist.visibleCount', { visible: visibleCount, total: playlist.length })
          : t('playlist.totalCount', { count: playlist.length }))
        : '';
    }
    if (dom.playlistFilterEmpty) {
      dom.playlistFilterEmpty.hidden = playlist.length === 0 || visibleCount > 0;
    }
    if (dom.btnPlaylistFilterClear) dom.btnPlaylistFilterClear.disabled = !activeFilter;
    if (dom.btnPlaylistSelect) {
      dom.btnPlaylistSelect.textContent = selectionMode ? t('playlist.doneSelecting') : t('common.select');
      dom.btnPlaylistSelect.setAttribute('aria-pressed', String(selectionMode));
      dom.btnPlaylistSelect.disabled = playlist.length === 0;
    }
    if (dom.playlistSelectionToolbar) dom.playlistSelectionToolbar.hidden = !selectionMode;
    if (dom.playlistSelectionCount) dom.playlistSelectionCount.textContent = t('playlist.selectedCount', { count: selectedCount });
    if (dom.btnPlaylistSelectVisible) {
      dom.btnPlaylistSelectVisible.disabled = selectableVisibleCount === 0;
      dom.btnPlaylistSelectVisible.textContent = allVisibleSelected
        ? t('playlist.deselectVisible')
        : t('playlist.selectVisible');
    }
    if (dom.btnPlaylistSelectionRemove) {
      dom.btnPlaylistSelectionRemove.disabled = selectedCount === 0;
      dom.btnPlaylistSelectionRemove.textContent = selectedCount
        ? t('playlist.removeSelectedCount', { count: selectedCount })
        : t('playlist.removeSelected');
    }
  }

  function setSelectionMode(nextSelectionMode) {
    selectionMode = !!nextSelectionMode;
    if (!selectionMode) selectedTrackKeys.clear();
    renderPlaylist();
  }

  function toggleTrackSelection(selectionKey) {
    if (!selectionMode || !selectionKey) return;
    if (selectedTrackKeys.has(selectionKey)) selectedTrackKeys.delete(selectionKey);
    else selectedTrackKeys.add(selectionKey);
    renderPlaylist();
  }

  // state:sync can replace the array before the next frame has repainted these rows.
  function indexOfRenderedPlayTarget(entryId, trackKey, selectionKey, renderedIndex) {
    const tracks = state.playlist;
    if (!entryId) {
      const track = tracks[renderedIndex];
      // Legacy rows have no durable occurrence ID: only accept the same rendered object.
      return track && selectionKey === getSelectionKey(track) ? renderedIndex : -1;
    }
    let found = -1;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (track?.entryId !== entryId) continue;
      if (found >= 0 || String(track.id) !== trackKey) return -1;
      found = i;
    }
    return found;
  }

  // ═══════════════════════════════════════════
  // 播放列表渲染
  // ═══════════════════════════════════════════

  // 點擊委派給外層容器一次綁定（取代過去每次 render 都重新對每一列 addEventListener），
  // 短時間內大量加歌（例如連續從媒體庫「加入清單」）不會讓監聽器數量隨歌曲數疊加。
  dom.playlist.addEventListener('click', (e) => {
    if (e.target.closest('.pi-select')) return;
    const item = e.target.closest('.playlist-item');
    // 選取模式的清單列只負責「選／不選」：不能在批次操作途中誤觸播放、刪除、
    // 編輯或改歌詞，避免直播中的目前歌曲與待處理選取集合互相干擾。
    if (selectionMode && item) {
      if (!item.classList.contains('active')) toggleTrackSelection(item.dataset.selectionKey);
      return;
    }
    const removeBtn = e.target.closest('.pi-remove');
    if (removeBtn) {
      e.stopPropagation();
      if (!item) return;
      // 同步後到下一幀重畫前，舊位置可能已經換成另一筆同名歌曲。
      const { playEntryId, trackKey, selectionKey } = item.dataset;
      const index = indexOfRenderedPlayTarget(playEntryId, trackKey, selectionKey, parseInt(item.dataset.index, 10));
      if (index < 0) {
        AppShared.showToast(t('playlist.removeRow.changed'), 'warning');
        return;
      }
      removeTrack(index);
      return;
    }
    const editBtn = e.target.closest('.pi-edit');
    if (editBtn) {
      e.stopPropagation();
      if (!item) return;
      const { playEntryId, trackKey, selectionKey } = item.dataset;
      const index = indexOfRenderedPlayTarget(playEntryId, trackKey, selectionKey, parseInt(item.dataset.index, 10));
      if (index >= 0) openTrackEditModal(index);
      return;
    }
    const syncToggle = e.target.closest('[data-sync-toggle]');
    if (syncToggle) {
      e.stopPropagation();
      const track = state.playlist[parseInt(syncToggle.dataset.syncToggle, 10)];
      if (track && track.id) SocketClient.send('sync:confirm', { trackId: track.id, confirmed: !track.syncConfirmed });
      return;
    }
    const lyricsFixBtn = e.target.closest('[data-lyrics-fix]');
    if (lyricsFixBtn) {
      e.stopPropagation();
      if (!item) return;
      const { playEntryId, trackKey, selectionKey } = item.dataset;
      const idx = indexOfRenderedPlayTarget(playEntryId, trackKey, selectionKey, parseInt(item.dataset.index, 10));
      if (idx < 0) return;
      const track = state.playlist[idx];
      if (track && window.LivePrep) window.LivePrep.select(track.id, track.entryId);
      if (track && window.LyricPicker) window.LyricPicker.open(track);
      return;
    }
    if (e.target.closest('.pi-handle')) return; // 點到拖曳把手不算選歌
    if (item) {
      // 2026-09-28 使用者決定：維持單擊＝載入待命（不自動播放）；直播頁準備區跟著目前載入的歌。
      // 2026-11-02：正在播放時點到別首會把現在唱的歌切掉，先確認（直播中誤觸）
      const { playEntryId, trackKey, selectionKey } = item.dataset;
      const index = indexOfRenderedPlayTarget(playEntryId, trackKey, selectionKey, parseInt(item.dataset.index, 10));
      if (index < 0) return;
      const row = state.playlist[index];
      // Reclicking the visibly playing live row is not a request to reload it in standby.
      // If the rendered row is stale or has no confirmed occurrence, keep the existing path.
      if (index === state.currentTrackIndex && row && selectionKey
          && selectionKeyByTrack.get(row) === selectionKey
          && item.closest('[data-view="karaoke"].is-active')
          && AppShared.isLiveEntryPlaying?.(row.entryId)) return;
      if (AppShared.isPlaying && AppShared.isPlaying() && index !== state.currentTrackIndex && window.PanelConfirm) {
        const next = state.playlist[index];
        const playing = state.playlist[state.currentTrackIndex];
        const sameEntry = (track, candidate) => track === candidate || !!(track?.entryId && track.entryId === candidate?.entryId);
        window.PanelConfirm.request({
          title: t('playlist.switchConfirm.title'),
          summary: t('playlist.switchConfirm.summary', { title: (next && next.title) || '' }),
          confirmLabel: t('playlist.switchConfirm.confirm'),
          tone: 'neutral',
        }).then((ok) => {
          if (!ok) return;
          const latestIndex = playEntryId
            ? indexOfRenderedPlayTarget(playEntryId, trackKey)
            : next ? state.playlist.findIndex(track => sameEntry(track, next)) : -1;
          if (latestIndex < 0) {
            AppShared.showToast(t('playlist.removeRow.missing'), 'warning');
            return;
          }
          if (latestIndex === state.currentTrackIndex) return;
          if (AppShared.isPlaying() && !sameEntry(state.playlist[state.currentTrackIndex], playing)) {
            AppShared.showToast(t('playlist.switchConfirm.currentChanged'), 'warning');
            return;
          }
          AppShared.playTrack(latestIndex, false, { restoreInStandby: true });
        });
        return;
      }
      AppShared.playTrack(index, false, { restoreInStandby: true });
    }
  });

  dom.playlist.addEventListener('change', (e) => {
    const checkbox = e.target.closest('.pi-select');
    if (!checkbox || checkbox.disabled) return;
    toggleTrackSelection(checkbox.dataset.selectionKey);
  });

  function markUnplayed(track, confirm) {
    const payload = { entryId: track.entryId, trackId: track.id, confirm };
    const title = track.title || '';
    SocketClient.sendWithCallback('playlist:mark-unplayed', payload, async (result) => {
      if (result?.ok) return AppShared.showToast(t('playlist.unplayed.done', { title }), 'success');
      if (!confirm && result?.code === 'CONFIRM') {
        const { current, count } = result.confirm;
        const multiple = count > 1 ? t('playlist.unplayed.multiple', { count }) : '';
        const confirmed = await window.PanelConfirm?.request({
          title: t('playlist.unplayed.confirm', { title }),
          summary: current ? t('playlist.unplayed.stop') : multiple,
          impact: current ? multiple : '',
          confirmLabel: t('playlist.markUnplayed'),
          tone: 'danger',
        });
        if (confirmed) markUnplayed(track, result.confirm);
        return;
      }
      AppShared.showToast(t('playlist.unplayed.failed'), 'warning');
    }, { reportTransportError: false, notifyIfDisconnectedAfterSend: true });
  }

  if (dom.playlistRowMenu) {
    const rowMenu = dom.playlistRowMenu;
    const markUnplayedButton = rowMenu.querySelector('button');
    let target = null;
    function closeMenu() {
      if (!target) return;
      rowMenu.hidden = true;
      target = null;
    }
    function targetTrack() {
      if (!target || selectionMode || window.PlayerMode?.isActive()) return null;
      const { row, entryId, trackId } = target;
      if (!row.isConnected || row.hidden || row.dataset.playEntryId !== entryId) return null;
      if (!entryId || !state.playedEntryIds?.has(entryId)) return null;
      return state.playlist[indexOfRenderedPlayTarget(entryId, trackId)];
    }
    dom.playlist.addEventListener('contextmenu', (event) => {
      closeMenu();
      const row = event.target.closest('.playlist-item');
      if (!row) return;
      target = { row, entryId: row.dataset.playEntryId, trackId: row.dataset.trackKey, focus: document.activeElement };
      if (!targetTrack()) return closeMenu();
      event.preventDefault();
      rowMenu.hidden = false;
      const rect = row.getBoundingClientRect();
      const keyboard = !event.clientX && !event.clientY;
      const x = keyboard ? rect.left : event.clientX;
      const y = keyboard ? rect.bottom : event.clientY;
      rowMenu.style.left = Math.max(4, Math.min(x, innerWidth - rowMenu.offsetWidth - 4)) + 'px';
      rowMenu.style.top = Math.max(4, Math.min(y, innerHeight - rowMenu.offsetHeight - 4)) + 'px';
      markUnplayedButton.focus({ preventScroll: true });
    });
    markUnplayedButton.addEventListener('click', () => {
      const track = targetTrack();
      closeMenu();
      if (track) markUnplayed(track);
    });
    rowMenu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        const focus = target?.focus;
        closeMenu();
        focus?.focus({ preventScroll: true });
      }
    });
    document.addEventListener('pointerdown', (event) => {
      if (target && !rowMenu.contains(event.target)) closeMenu();
    }, true);
    const checkMenu = () => { if (target && !targetTrack()) closeMenu(); };
    document.addEventListener('playlist:rendered', checkMenu);
    document.addEventListener('playlist:filtered', checkMenu);
    rowMenu.addEventListener('focusout', closeMenu);
    dom.playlist.addEventListener('scroll', closeMenu);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
  }

  // ── 拖曳排序（HTML5 Drag & Drop）──
  // 只有從左側把手（.pi-handle）按下去才允許拖曳，避免與「點整列載入歌曲」互相干擾。
  // 機制本身跟收藏歌單（media-library.js）共用 SharedUtils.attachRowDragReorder，
  // 這裡只提供「這個模板長怎樣」跟「算出 from/to 之後怎麼套用」。
  const rowOrderKey = row => row.entryId ? 'e:' + row.entryId : 's:' + row.id;
  let dragOrder = null;
  SharedUtils.attachRowDragReorder({
    listEl: dom.playlist,
    rowSelector: '.playlist-item',
    handleSelector: '.pi-handle',
    canReorder: () => !selectionMode,
    onDragStart: () => {
      // state:sync 會先換資料，DOM 要到下一幀才重畫；不要把舊畫面上的列當成新列。
      const rows = dom.playlist.children;
      const tracks = state.playlist;
      dragOrder = rows.length === tracks.length && tracks.every((track, i) => rows[i].dataset.selectionKey === getSelectionKey(track))
        ? tracks.map(rowOrderKey) : null;
    },
    onDrop: (from, to) => { moveTrack(from, to, dragOrder); dragOrder = null; },
  });

  dom.playlist.addEventListener('dragend', () => { dragOrder = null; });

  // 把第 from 首移到「插入點 to」（to 為移除前的插入索引），並同步正在播放的索引與其他端
  function moveTrack(from, to, order) {
    const playlist = state.playlist;
    if (from < 0 || from >= playlist.length) return;
    let insertAt = to > from ? to - 1 : to; // 先移除再插入，落點在 from 之後要往前補 1
    insertAt = Math.max(0, Math.min(playlist.length - 1, insertAt));
    if (insertAt === from) return;
    // 送順序意圖，不用整份舊歌單覆寫直播中剛加入、插隊或移除的歌曲。
    const changed = () => {
      if (SocketClient.connected()) SocketClient.send('state:request');
      AppShared.showToast(t('playlist.reorder.changed'), 'warning');
    };
    if (!order || order.length !== playlist.length || order.some((id, i) => id !== rowOrderKey(playlist[i]))) {
      changed(); return;
    }
    SocketClient.sendWithCallback('playlist:update', { kind: 'move-row', order, from, to: insertAt }, result => {
      if (result?.ok) return;
      if (result?.code === 'PLAYLIST_ORDER_CHANGED') { changed(); return; }
      if (result?.code === 'PLAYLIST_ORDER_AMBIGUOUS') {
        AppShared.showToast(t('playlist.reorder.ambiguous'), 'warning'); return;
      }
      if (SocketClient.connected()) SocketClient.send('state:request');
      AppShared.showToast(t('playlist.reorder.unconfirmed'), 'warning');
    }, { reportTransportError: false });
  }

  // 手動修改歌名/歌手：自動抓詞偶爾會抓錯（機率不高），提供手動修正入口。
  const trackEditModal = document.getElementById('track-edit-modal');
  const trackEditTitleInput = document.getElementById('track-edit-title');
  const trackEditArtistInput = document.getElementById('track-edit-artist');
  const trackEditArtistCandidates = document.getElementById('track-edit-artist-candidates');
  // 同一個視窗播放清單和歌曲庫共用：誰開的就由誰的 onSave 決定怎麼存。
  let trackEditSave = null;

  function openTrackEditDialog({ title = '', artist = '', candidates = [], onSave }) {
    if (!trackEditModal || typeof onSave !== 'function') return;
    trackEditSave = onSave;
    trackEditTitleInput.value = title;
    trackEditArtistInput.value = artist;
    if (trackEditArtistCandidates) {
      trackEditArtistCandidates.replaceChildren(...(candidates || []).map((name) => {
        const option = document.createElement('option'); option.value = name; return option;
      }));
    }
    trackEditModal.hidden = false;
    trackEditTitleInput.focus();
  }
  function closeTrackEditModal() { if (trackEditModal) trackEditModal.hidden = true; trackEditSave = null; }
  window.TrackEditDialog = Object.freeze({ open: openTrackEditDialog, close: closeTrackEditModal });

  function openTrackEditModal(index) {
    const playlist = state.playlist;
    if (index < 0 || index >= playlist.length) return;
    const target = playlist[index];
    const original = { title: target.title || '', artist: target.artist || '' };
    openTrackEditDialog({
      ...original,
      candidates: target.artistCandidates || [],
      onSave: (newTitle, newArtist) => savePlaylistTrackName(target, newTitle, newArtist, original),
    });
  }

  if (trackEditModal) {
    document.getElementById('track-edit-cancel').addEventListener('click', closeTrackEditModal);
    trackEditModal.addEventListener('click', (e) => { if (e.target === trackEditModal) closeTrackEditModal(); });
    document.getElementById('track-edit-save').addEventListener('click', () => {
      if (!trackEditSave) { closeTrackEditModal(); return; }
      const newTitle = trackEditTitleInput.value.trim();
      if (!newTitle) { AppShared.showToast('歌名不能空白', 'warning'); return; }
      trackEditSave(newTitle, trackEditArtistInput.value.trim());
    });
  }

  function savePlaylistTrackName(staleTrack, newTitle, newArtist, original = null) {
    const entryId = staleTrack?.entryId;
    if (!entryId || !state.playlist.some(track => track?.entryId === entryId)) {
      AppShared.showToast(t(entryId ? 'playlist.removeRow.missing' : 'playlist.renameRow.notReady'), 'warning');
      return;
    }
    const payload = { entryId, title: newTitle, artist: newArtist };
    if (original) {
      payload.changedFields = ['title', 'artist'].filter((key) => payload[key] !== original[key].trim());
      if (!payload.changedFields.length) { closeTrackEditModal(); return; }
    }
    const editing = trackEditSave;
    SocketClient.sendWithCallback('playlist:rename-row', payload, (result, transport) => {
      if (trackEditSave !== editing) return;
      if (result?.ok === true) {
        AppShared.showToast(t('library.edit.saved'), 'success');
        if (trackEditTitleInput.value.trim() === newTitle && trackEditArtistInput.value.trim() === newArtist) closeTrackEditModal();
      } else {
        const key = transport?.code === 'DISCONNECTED' ? 'playlist.renameRow.notSent'
          : result?.code === 'PLAYLIST_ROW_MISSING' ? 'playlist.removeRow.missing'
          : result?.ok === false ? 'playlist.renameRow.rejected' : 'library.edit.noReply';
        AppShared.showToast(t(key), 'warning');
      }
    }, { reportTransportError: false });
  }

  // 歌曲準備度：依 lyricsType 判斷有沒有「能對上時間軸」的歌詞。
  // 'krc'＝逐字同步、'lrc'＝逐句同步、'txt'＝純文字（無時間戳）、無 lyrics＝無歌詞。
  // 文字標籤（非顏色）呈現，避免不識別顏色意涵時看不懂三種狀態差異。
  function lyricsReadiness(track) {
    // 同步清單只保留 hasLyrics／lyricsType；目前歌曲才保留原始 lyrics，兩者都能正確顯示準備度。
    const hasLyrics = !!(track.hasLyrics || track.lyrics);
    if (hasLyrics && track.lyricsType === 'krc') {
      return { level: 'word', text: '逐字', label: '已有逐字同步歌詞，點擊可更換來源' };
    }
    // srt／vtt 也是每句有時間軸的格式，不能被標成「純文字（沒有時間軸）」。
    if (hasLyrics && ['lrc', 'srt', 'vtt'].includes(track.lyricsType)) {
      return { level: 'line', text: '逐句', label: '已有逐句同步歌詞，點擊可更換來源' };
    }
    if (hasLyrics) {
      return { level: 'plain', text: '純文字', label: '只有純文字歌詞（沒有時間軸，跑動畫時只能整段顯示）。點擊挑選有時間軸的版本' };
    }
    return { level: 'none', text: '無歌詞', label: '尚無歌詞。點擊搜尋或選擇歌詞' };
  }

  function playlistExtrasMarkup(track, i) {
    const readiness = lyricsReadiness(track);
    const manualBadge = track.manualLyrics ? '<span class="pi-badge pi-badge--manual">已選歌詞</span>' : '';
    const offsetMs = track.offset || 0;
    const offsetBadge = offsetMs !== 0
      ? `<span class="pi-badge">${offsetMs > 0 ? '+' : ''}${(offsetMs / 1000).toFixed(1)}s</span>`
      : '';
    // 音檔遺失：YouTube 來源顯示「可自動補回」與下載進度，本機檔顯示「需要重新匯入」（missing-audio-recovery.js）
    const audioBadge = !track.audioMissing ? ''
      : window.MissingAudio ? window.MissingAudio.badgeHtml(track, i)
        : '<span class="pi-badge pi-badge--danger" title="音檔遺失，播放前需要重新下載">音檔遺失</span>';
    const separatedBadge = track.separationStatus === 'done'
      ? `<span class="pi-badge pi-badge--separated" title="${escapeHtml(t('playlist.separatedAutoTitle'))}">已分離</span>`
      : '';
    const durationWarningBadge = track.lyricsDurationVerified === false && offsetMs === 0
      ? `<span class="pi-badge pi-badge--warning" data-lyrics-fix="${i}" role="button" tabindex="0" title="找到的歌詞沒有驗到官方時長吻合，影片可能含額外片段。點擊挑選時長更吻合的歌詞來源；如果就是目前播放中的這首，也可以到下方「歌詞時間偏移」手動校正起始點——校正後（offset 不為 0）這個警示會自動消失">時長未驗證</span>`
      : '';
    const syncBadge = track.syncConfirmed
      ? `<button type="button" class="pi-badge pi-badge--synced" data-sync-toggle="${i}" title="${escapeHtml(t('ready.sync.ok'))}">${escapeHtml(t('ready.syncBadge'))}</button>`
      : '';
    return `${audioBadge}<button class="pi-lyrics-status pi-lyrics-status--${readiness.level}" data-lyrics-fix="${i}" title="${escapeHtml(readiness.label)}" aria-label="${escapeHtml(readiness.label)}">${readiness.text}</button>${manualBadge}${offsetBadge}${durationWarningBadge}${separatedBadge}${syncBadge}`;
  }

  // 自動翻譯會改寫歌詞按鈕的文字與提示；比較翻譯前的來源，避免每次同步
  // 都把相同的按鈕拆掉，讓已停在上面的鍵盤焦點消失。
  const extrasSourceByRow = new WeakMap();

  function playlistArtistText(track) {
    const artist = track.artist || (track.needsArtistConfirmation
      ? (window.I18n ? t('playlist.originalArtistUnconfirmed') : '原唱待確認')
      : (window.I18n ? t('player.unknownArtist') : '未知歌手'));
    const cover = track.performer ? (window.I18n
      ? t('playlist.coverArtist', { name: track.performer })
      : `翻唱：${track.performer}`) : '';
    return `${artist}${cover ? ` · ${cover}` : ''}`;
  }

  function playlistItemMarkup(track, i, selectionKey, isActive, isSelected, extrasMarkup) {
    const coverUrl = safeHttpUrl(track.cover);
    const coverImg = coverUrl
      ? `<img class="pi-cover" src="${escapeHtml(coverUrl)}" alt="" loading="lazy" decoding="async">`
      : '<div class="pi-cover"></div>';
    const selectionLabel = t(isActive ? 'playlist.selectActiveRow' : 'playlist.selectRow', { title: track.title || '' });
    return `
        <input class="pi-select" type="checkbox" data-selection-key="${escapeHtml(selectionKey)}" aria-label="${escapeHtml(selectionLabel)}"${isActive ? ' disabled' : ''}${isSelected ? ' checked' : ''}>
        <span class="pi-handle" title="按住拖曳調整順序" aria-hidden="true"><svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg></span>
        ${coverImg}
        <div class="pi-meta">
          <div class="pi-title marquee-text"><span>${escapeHtml(track.title)}</span></div>
          <div class="pi-artist marquee-text"><span>${escapeHtml(playlistArtistText(track))}</span></div>
        </div>
        <span class="pi-extras">${extrasMarkup}</span>
        <button class="pi-edit" data-edit="${i}" title="${escapeHtml(t('playlist.editRow', { title: track.title || '' }))}" aria-label="${escapeHtml(t('playlist.editRow', { title: track.title || '' }))}">✎</button>
        <button class="pi-remove" data-remove="${i}" title="${escapeHtml(t('playlist.removeRow', { title: track.title || '' }))}" aria-label="${escapeHtml(t('playlist.removeRow', { title: track.title || '' }))}">×</button>`;
  }

  // 量測單一「歌名/歌手名跑馬燈」是否需要滾動（文字寬度是否超出容器），只在真的溢出時才動畫。
  function measureMarquee(el) {
    const span = el.querySelector('span');
    if (!span) return;
    el.classList.remove('is-overflowing');
    el.style.removeProperty('--marquee-dist');
    const overflow = span.scrollWidth - el.clientWidth;
    if (overflow > 4) {
      el.classList.add('is-overflowing');
      el.style.setProperty('--marquee-dist', `${-overflow}px`);
      el.style.setProperty('--marquee-duration', `${Math.max(4, overflow / 25)}s`);
    }
  }
  // 跑馬燈的文字動畫只改 transform，不改量測用的 span 寬度。
  // 整份清單先讀完所有寬度，再寫有變動的 class / 樣式，避免交錯造成重排。
  function updateMarquee(scopeEl, elements = (scopeEl || dom.playlist).querySelectorAll('.marquee-text')) {
    const els = Array.from(elements);
    const measured = els.map((el) => {
      const span = el.querySelector('span');
      return span ? (span.scrollWidth || el.scrollWidth) - el.clientWidth : null;
    });
    els.forEach((el, i) => {
      const overflow = measured[i];
      if (overflow === null) return;
      const overflowing = overflow > 4;
      if (el.classList.contains('is-overflowing') !== overflowing) {
        el.classList.toggle('is-overflowing', overflowing);
      }
      const dist = overflowing ? `${-overflow}px` : '';
      if (el.style.getPropertyValue('--marquee-dist') !== dist) {
        if (dist) el.style.setProperty('--marquee-dist', dist);
        else el.style.removeProperty('--marquee-dist');
      }
      if (overflowing) {
        const duration = `${Math.max(4, overflow / 25)}s`;
        if (el.style.getPropertyValue('--marquee-duration') !== duration) el.style.setProperty('--marquee-duration', duration);
      }
    });
  }
  let playlistMarqueeFrame = 0;
  const visibleMarqueeRows = new Set();
  const marqueeObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target.parentNode !== dom.playlist) continue;
        if (isIntersecting) {
          visibleMarqueeRows.add(target);
        } else if (visibleMarqueeRows.delete(target)) {
          target.querySelectorAll('.is-overflowing').forEach(el => el.classList.remove('is-overflowing'));
        }
      }
      schedulePlaylistMarqueeUpdate();
    })
    : null;

  function forgetMarqueeRow(row) {
    marqueeObserver?.unobserve(row);
    visibleMarqueeRows.delete(row);
  }

  function schedulePlaylistMarqueeUpdate() {
    if (playlistMarqueeFrame) return;
    playlistMarqueeFrame = requestAnimationFrame(() => {
      playlistMarqueeFrame = 0;
      const visible = marqueeObserver
        ? Array.from(visibleMarqueeRows).flatMap(row => Array.from(row.querySelectorAll('.marquee-text')))
        : undefined;
      updateMarquee(dom.playlist, visible);
    });
  }
  window.addEventListener?.('resize', schedulePlaylistMarqueeUpdate);
  document.fonts?.addEventListener?.('loadingdone', schedulePlaylistMarqueeUpdate);
  // 設定「現在播放」標題/歌手（頂部大字），文字過長時比照播放清單加跑馬燈滾動。
  function setMarqueeText(el, text) {
    if (!el) return;
    let span = el.querySelector(':scope > span');
    if (!span) {
      el.textContent = ''; // 清掉初始 HTML 裡的純文字節點（例如「尚未播放」），避免跟新建的 span 並存
      span = document.createElement('span');
      el.appendChild(span);
      el.classList.add('marquee-text');
    }
    span.textContent = text;
    requestAnimationFrame(() => measureMarquee(el));
  }

  function notifyPlaylistRendered() {
    // 直播頁準備區等清單的使用者也要接到清空事件。
    if (typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('playlist:rendered'));
  }

  let renderedPlaylist, renderedTrackIndex;
  let renderedRows;
  function sameRenderedRow(track,i) {
    const old = renderedRows[i];
    return old.track === track && old.entryId === track.entryId && old.id === track.id
      && old.title === track.title && old.artist === track.artist && old.duration === track.duration
      && old.missing === track.audioMissing && old.played === (i !== renderedTrackIndex && isTrackPlayed(track,i,renderedTrackIndex));
  }
  function renderPlaylist({ filterOnly = false } = {}) {
    const playlist = state.playlist;
    const currentTrackIndex = state.currentTrackIndex;
    const filterQuery = normalizeFilterText(playlistFilterQuery).trim();
    reconcileSelectedTracks();
    const nodes = dom.playlist.children;
    const reuseRows = filterOnly && playlist.length && playlist === renderedPlaylist
      && currentTrackIndex === renderedTrackIndex && nodes.length === playlist.length
      && renderedRows.length === playlist.length && playlist.every(sameRenderedRow);
    if (!reuseRows) {
      // 剩餘時間仍從目前列往後估算：跳過的前排雖未唱，連續播放不會往前補播。
      remainingEstimate = { count: playlist.length, entryId: playlist[currentTrackIndex]?.entryId, duration: 0, total: 0 };
      for (let i = Math.max(0, currentTrackIndex); i < playlist.length; i++) {
        if (i !== currentTrackIndex && isTrackPlayed(playlist[i], i, currentTrackIndex)) continue;
        const duration = Number(playlist[i]?.duration);
        if (!Number.isFinite(duration) || duration <= 0) continue;
        if (i === currentTrackIndex) remainingEstimate.duration = duration;
        remainingEstimate.total += duration;
      }
      paintRemainingTime();
    }
    if (playlist.length === 0) {
      renderedRows = renderedPlaylist = null;
      marqueeObserver?.disconnect();
      visibleMarqueeRows.clear();
      selectedTrackKeys.clear();
      selectionMode = false;
      dom.playlist.innerHTML = `
        <div class="playlist-empty">${escapeHtml(t('playlist.empty'))}</div>`;
      syncPlaylistTools(0);
      notifyPlaylistRendered();
      return;
    }
    if (dom.playlist.querySelector('.playlist-empty')) dom.playlist.innerHTML = '';

    // 逐位置比對：同一位置的曲目沒變（同 id）就地更新 active/played 狀態，不重建 DOM
    // （尤其是 <img class="pi-cover">，重建等於強迫瀏覽器重新解碼圖片）；只有真的新增/
    // 順序改變的位置才重建該列。短時間連續加很多首歌時，這讓每次 render 只需要處理「新
    // 增的那幾列」，不會把已經在清單裡的歌全部重新蓋一次，避免 O(歌曲數²) 的重複解圖成本。
    const existing = reuseRows ? null : Array.from(dom.playlist.children);
    if (!reuseRows) renderedRows = [];
    let visibleCount = 0;
    let selectedCount = 0;
    let selectableVisibleCount = 0;
    let allVisibleSelected = true;
    playlist.forEach((track, i) => {
      const isActive = i === currentTrackIndex;
      const isPlayed = !isActive && isTrackPlayed(track, i, currentTrackIndex);
      const selectionKey = getSelectionKey(track);
      const isSelected = selectedTrackKeys.has(selectionKey);
      const isVisible = trackMatchesFilter(track, i, currentTrackIndex, filterQuery);
      if (isVisible) visibleCount += 1;
      if (!isActive) {
        if (isSelected) selectedCount += 1;
        if (isVisible) {
          selectableVisibleCount += 1;
          if (!isSelected) allVisibleSelected = false;
        }
      }
      if (reuseRows) {
        const row = renderedRows[i].row;
        if (row.hidden === isVisible) row.hidden = !isVisible;
        return;
      }
      const key = track.id != null ? String(track.id) : `${track.title}|${track.artist}|${i}`;
      const node = existing[i];
      const playEntryId = typeof track.entryId === 'string' ? track.entryId : '';
      const extrasMarkup = playlistExtrasMarkup(track, i);
      const rowClass = `playlist-item ${isActive ? 'active' : ''} ${isPlayed ? 'played' : ''} ${isSelected ? 'is-selected' : ''} ${track.audioMissing ? 'audio-missing' : ''}`;
      const index = String(i);
      const draggable = !selectionMode;
      const hidden = !isVisible;
      if (node && node.dataset.trackKey === key) {
        // 重複寫入相同屬性也會通知 DOM 觀察器，搜尋時只更新有變化的值。
        if (node.className !== rowClass) node.className = rowClass;
        if (node.dataset.index !== index) node.dataset.index = index;
        if (node.dataset.selectionKey !== selectionKey) node.dataset.selectionKey = selectionKey;
        if (node.dataset.playEntryId !== playEntryId) node.dataset.playEntryId = playEntryId;
        if (node.draggable !== draggable) node.draggable = draggable;
        if (node.hidden !== hidden) node.hidden = hidden;
        const removeBtn = node.querySelector('.pi-remove');
        if (removeBtn && removeBtn.dataset.remove !== index) removeBtn.dataset.remove = index;
        const editBtn = node.querySelector('.pi-edit');
        if (editBtn && editBtn.dataset.edit !== index) editBtn.dataset.edit = index;
        // 換語言或改歌名後提示要跟著變（這一列是就地重用，不會重建）
        const titleVars = { title: track.title || '' };
        for (const [btn, label] of [[removeBtn, t('playlist.removeRow', titleVars)], [editBtn, t('playlist.editRow', titleVars)]]) {
          if (btn && btn.title !== label) { btn.title = label; btn.setAttribute('aria-label', label); }
        }
        const selectInput = node.querySelector('.pi-select');
        if (selectInput) {
          if (selectInput.dataset.selectionKey !== selectionKey) selectInput.dataset.selectionKey = selectionKey;
          if (selectInput.checked !== isSelected) selectInput.checked = isSelected;
          if (selectInput.disabled !== isActive) selectInput.disabled = isActive;
          const label = t(isActive ? 'playlist.selectActiveRow' : 'playlist.selectRow', titleVars);
          if (selectInput.getAttribute('aria-label') !== label) selectInput.setAttribute('aria-label', label);
        }
        // 同 id 但文字可能變了（例如使用者手動修正歌名/歌手）：只更新文字節點，
        // 刻意不動 <img class="pi-cover">，避免每次 render 都重新解碼封面圖。
        const titleSpan = node.querySelector('.pi-title span');
        if (titleSpan && titleSpan.textContent !== track.title) { titleSpan.textContent = track.title; }
        const artistSpan = node.querySelector('.pi-artist span');
        const artistText = playlistArtistText(track);
        if (artistSpan && artistSpan.textContent !== artistText) { artistSpan.textContent = artistText; }
        // 補檔進度會直接更新 DOM，缺檔列仍照原本方式核對。
        if (track.audioMissing || extrasSourceByRow.get(node) !== extrasMarkup) {
          const extras = node.querySelector('.pi-extras');
          if (extras && extras.innerHTML !== extrasMarkup) extras.innerHTML = extrasMarkup;
          extrasSourceByRow.set(node, extrasMarkup);
        }
      } else {
        const fresh = document.createElement('div');
        fresh.className = rowClass;
        fresh.dataset.index = index;
        fresh.dataset.trackKey = key;
        fresh.dataset.selectionKey = selectionKey;
        fresh.dataset.playEntryId = playEntryId;
        fresh.draggable = draggable;
        fresh.hidden = hidden;
        fresh.innerHTML = playlistItemMarkup(track, i, selectionKey, isActive, isSelected, extrasMarkup);
        extrasSourceByRow.set(fresh, extrasMarkup);
        if (node) {
          forgetMarqueeRow(node);
          dom.playlist.replaceChild(fresh, node);
        } else dom.playlist.appendChild(fresh);
        marqueeObserver?.observe(fresh);
        existing[i] = fresh;
      }
      renderedRows.push({row: existing[i], track, entryId: track.entryId, id: track.id,
        title: track.title, artist: track.artist, duration: track.duration, missing: track.audioMissing, played: isPlayed});
    });
    // 清掉多餘的尾端節點（歌曲被移除時清單變短）
    while (dom.playlist.children.length > playlist.length) {
      forgetMarqueeRow(dom.playlist.lastChild);
      dom.playlist.removeChild(dom.playlist.lastChild);
    }
    syncPlaylistTools(visibleCount, selectedCount, selectableVisibleCount,
      selectableVisibleCount > 0 && allVisibleSelected);
    schedulePlaylistMarqueeUpdate();
    if (reuseRows) {
      if (typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('playlist:filtered'));
      return;
    }
    renderedPlaylist = playlist;
    renderedTrackIndex = currentTrackIndex;
    notifyPlaylistRendered();
  }

  const pendingPlaylistRowRemovals = new Set();
  // 完整寫出每個翻譯鍵，讓翻譯檢查找得到；不要改回字首拼接。
  const PLAYLIST_REMOVE_ROW_MESSAGE_KEYS = {
    notSent: 'playlist.removeRow.notSent',
    becameCurrent: 'playlist.removeRow.becameCurrent',
    missing: 'playlist.removeRow.missing',
    activeRejected: 'playlist.removeRow.activeRejected',
    rejected: 'playlist.removeRow.rejected',
    unconfirmed: 'playlist.removeRow.unconfirmed',
  };

  function removeNonCurrentPlaylistRow(entryId) {
    if (pendingPlaylistRowRemovals.has(entryId)) return;
    pendingPlaylistRowRemovals.add(entryId);
    SocketClient.sendWithCallback('playlist:remove-row', { entryId }, (result, transport) => {
      pendingPlaylistRowRemovals.delete(entryId);
      if (result?.ok === true) return;
      const reason = transport?.code === 'DISCONNECTED' ? 'notSent'
        : result?.code === 'PLAYLIST_ROW_CURRENT' ? 'becameCurrent'
        : result?.code === 'PLAYLIST_ROW_MISSING' ? 'missing'
        : result?.ok === false ? 'rejected' : 'unconfirmed';
      // The authoritative push owns the list and playback cursor, not this ACK.
      console.warn('[PlaylistRemoveRow]', reason);
      AppShared.showToast(t(PLAYLIST_REMOVE_ROW_MESSAGE_KEYS[reason]), 'warning');
    }, { reportTransportError: false });
  }

  async function removeTrack(index) {
    const staleTrack = state.playlist[index];
    if (!staleTrack) return;
    // 刪除前先確認（避免直播中誤觸把歌刪掉）
    const confirmed = await window.PanelConfirm?.request({
      title: `從播放清單移除「${staleTrack.title || '這首歌'}」？`,
      summary: '這首歌會從本次播放清單移除。',
      impact: '手動歌詞修正與歌詞同步微調會保留；日後重新加入同一首歌時會自動恢復。',
      tone: 'danger',
      confirmLabel: '移除歌曲',
    });
    if (!confirmed) return;
    // 確認視窗開著的這幾秒，清單可能已被伺服器同步換成新陣列（點歌插播、手機加歌、自動換下一首）。
    // 一律以「現在」的清單為準、用 entryId 找回同一列：拿開窗前的舊陣列刪完再整份送出，
    // 會把這段時間別人加進來的歌整個蓋掉，索引也可能已經指到別首。
    const playlist = state.playlist;
    index = playlist.findIndex((t) => t === staleTrack || (staleTrack.entryId && t && t.entryId === staleTrack.entryId));
    if (index < 0) { AppShared.showToast('這首已不在播放清單裡', 'warning'); return; }
    const entryId = playlist[index].entryId;
    if (index !== state.currentTrackIndex && typeof entryId === 'string' && entryId) {
      removeNonCurrentPlaylistRow(entryId);
      return;
    }
    if (!SocketClient.connected()) {
      console.warn('[PlaylistRemoveFallback]', 'notSent');
      AppShared.showToast(t('playlist.removeRow.notSent'), 'warning');
      return;
    }
    const previousIndex = state.currentTrackIndex;
    const removesCurrent = index === previousIndex;
    const previousPlaylist = removesCurrent ? null : playlist.slice();
    playlist.splice(index, 1);

    if (removesCurrent) {
      if (playlist.length > 0) {
        const newIndex = Math.min(index, playlist.length - 1);
        // 下一首缺檔時 playTrack 只會提示／排補檔，還沒接手音訊。
        // 先收掉已移除的舊曲，否則清單同步後沒有目前列，連暫停鍵也無法停止它。
        const missing = playlist[newIndex]?.audioMissing === true;
        if (AppShared.playTrack(newIndex) === false && missing) {
          AppShared.stopPlayback();
          state.currentTrackIndex = -1;
        }
      } else {
        AppShared.stopPlayback();
        state.currentTrackIndex = -1;
      }
    } else if (index < state.currentTrackIndex) {
      state.currentTrackIndex--;
    }

    renderPlaylist();
    // The active row keeps its original playback handoff before syncing the list.
    const previewIndex = state.currentTrackIndex;
    const outgoing = playlist.slice();
    SocketClient.sendWithCallback('playlist:update', outgoing, (result, transport) => {
      if (result?.ok === true) return;
      const reason = transport?.code === 'DISCONNECTED' ? 'notSent'
        : result?.ok !== false ? 'unconfirmed' : removesCurrent ? 'activeRejected' : 'rejected';
      // Reverting an array cannot undo a play/stop; a timeout does not prove rejection.
      // Only a definitely unsent or rejected legacy non-current edit may undo its own preview.
      if (previousPlaylist && reason !== 'unconfirmed' && state.playlist === playlist
          && state.currentTrackIndex === previewIndex && playlist.length === outgoing.length
          && outgoing.every((track, i) => playlist[i] === track)) {
        state.playlist = previousPlaylist;
        state.currentTrackIndex = previousIndex;
        renderPlaylist();
      }
      console.warn('[PlaylistRemoveFallback]', reason);
      AppShared.showToast(t(PLAYLIST_REMOVE_ROW_MESSAGE_KEYS[reason]), 'warning');
    }, { reportTransportError: false });
  }

  // ── 清單搜尋、篩選與批次移除 ──
  // 這一組狀態只屬於當前桌面控制台；同步到其他端的仍是既有 playlist:update。
  // 批次操作刻意不允許選到目前播放曲，因此不用停止/跳歌，也不會讓 OBS 歌詞中斷。
  function clearPlaylistFilter() {
    playlistFilterQuery = '';
    playlistFilterMode = 'all';
    if (dom.playlistFilter) dom.playlistFilter.value = '';
    if (dom.playlistFilterMode) dom.playlistFilterMode.value = 'all';
    renderPlaylist({ filterOnly: true });
    if (dom.playlistFilter) dom.playlistFilter.focus();
  }

  function toggleVisibleTrackSelection() {
    const visible = visibleSelectableTracks();
    if (visible.length === 0) return;
    const allVisibleSelected = visible.every(({ key }) => selectedTrackKeys.has(key));
    visible.forEach(({ key }) => {
      if (allVisibleSelected) selectedTrackKeys.delete(key);
      else selectedTrackKeys.add(key);
    });
    renderPlaylist();
  }

  async function removeSelectedTracks() {
    const selected = selectedTracks();
    if (selected.length === 0) return;
    const confirmed = await window.DangerConfirm?.request({
      title: `確認移除 ${selected.length} 首歌曲`,
      summary: `即將從播放清單移除 ${selected.length} 首已選歌曲。`,
      impact: '正在播放的歌曲不能批次選取，因此不會停止、跳歌或影響 OBS。這只會移出播放清單；音檔、媒體庫、手動歌詞與同步微調都會保留。',
      phrase: `移除 ${selected.length} 首歌曲`,
      confirmLabel: '移除已選歌曲',
    });
    if (!confirmed) return;

    const previousPlaylist = state.playlist.slice();
    const previousIndex = state.currentTrackIndex;
    const keysToRemove = new Set(selected.map(({ key }) => key));
    const entryIdsToRemove = new Set(selected.map(({ track }) => track && track.entryId).filter(Boolean));
    // 用確認後「現在」的清單判斷：確認視窗開著時清單可能被同步換成新陣列（物件不同、索引也變了），
    // 所以除了選取當下的物件，也用 entryId 認同一列；這期間剛好換成目前歌曲的那一列不刪（批次不碰正在播的歌）。
    const shouldRemove = (track, index) => index !== previousIndex && !!track
      && (keysToRemove.has(getSelectionKey(track)) || (!!track.entryId && entryIdsToRemove.has(track.entryId)));
    const removedBeforeCurrent = previousIndex >= 0
      ? state.playlist.filter((track, index) => index < previousIndex && shouldRemove(track, index)).length
      : 0;
    state.playlist = state.playlist.filter((track, index) => !shouldRemove(track, index));
    if (previousIndex >= 0) state.currentTrackIndex = previousIndex - removedBeforeCurrent;
    selectedTrackKeys.clear();
    selectionMode = false;
    renderPlaylist();

    // playlist:update 能保留同 id 的手動歌詞與 offset，也能正確處理清單內的重複曲目。
    SocketClient.sendWithCallback('playlist:update', state.playlist, (result) => {
      if (result?.ok) {
        state.playlist = result.playlist || state.playlist;
        renderPlaylist();
        AppShared.showToast(`已從播放清單移除 ${selected.length} 首歌曲`, 'success');
        return;
      }
      state.playlist = previousPlaylist;
      state.currentTrackIndex = previousIndex;
      renderPlaylist();
      AppShared.showToast(`歌曲未刪除：${result?.error || '伺服器沒有回應'}`, 'error');
    });
  }

  if (dom.playlistFilter) {
    const field = dom.playlistFilter;
    let composing = false;
    const apply = () => {
      const query = field.value || '';
      if (query === playlistFilterQuery) return;
      playlistFilterQuery = query;
      renderPlaylist({ filterOnly: true });
    };
    field.addEventListener('compositionstart', () => { composing = true; });
    field.addEventListener('compositionend', () => { composing = false; apply(); });
    field.addEventListener('input', (e) => { if (!composing && !e.isComposing) apply(); });
  }
  if (dom.playlistFilterMode) {
    dom.playlistFilterMode.addEventListener('change', (e) => {
      playlistFilterMode = e.target.value || 'all';
      renderPlaylist({ filterOnly: true });
    });
  }
  if (dom.btnPlaylistFilterClear) dom.btnPlaylistFilterClear.addEventListener('click', clearPlaylistFilter);
  if (dom.btnPlaylistSelect) dom.btnPlaylistSelect.addEventListener('click', () => setSelectionMode(!selectionMode));
  if (dom.btnPlaylistSelectVisible) dom.btnPlaylistSelectVisible.addEventListener('click', toggleVisibleTrackSelection);
  if (dom.btnPlaylistSelectionCancel) dom.btnPlaylistSelectionCancel.addEventListener('click', () => setSelectionMode(false));
  if (dom.btnPlaylistSelectionRemove) dom.btnPlaylistSelectionRemove.addEventListener('click', removeSelectedTracks);

  // 實際清空播放清單（不含確認視窗）：「清除全部」按鈕與「開始新場次」共用同一份，
  // 避免兩個入口各自維護一份清空邏輯、日後改一邊忘了改另一邊。
  function performClearPlaylist() {
    return new Promise((resolve) => {
      SocketClient.sendWithCallback('playlist:update', [], (result) => {
        if (result?.ok) {
          AppShared.stopPlayback();
          state.playlist = [];
          state.currentTrackIndex = -1;
          renderPlaylist();
        }
        resolve(result);
      });
    });
  }
  AppShared.clearPlaylist = performClearPlaylist;

  // 一鍵清除整個播放清單（含確認警告）
  async function clearAllTracks() {
    const playlist = state.playlist;
    if (playlist.length === 0) { AppShared.showToast('播放清單已經是空的'); return; }
    const confirmed = await window.PanelConfirm?.request({
      title: '清空本次播放清單？',
      summary: `即將清除這次播放清單的 ${playlist.length} 首歌。`,
      impact: '歌曲音檔、媒體庫紀錄、手動歌詞與同步微調都會保留；之後可從媒體庫重新加入。',
      tone: 'danger',
      confirmLabel: '清除全部',
    });
    if (!confirmed) return;
    const result = await performClearPlaylist();
    if (result?.ok) AppShared.showToast('已清除播放清單', 'success');
    else AppShared.showToast(`清除失敗：${result?.error || '伺服器沒有回應'}`, 'error');
  }
  if (dom.btnPlaylistClear) dom.btnPlaylistClear.addEventListener('click', clearAllTracks);

  // ═══════════════════════════════════════════
  // 播放清單匯出匯入（App 內取名/選清單，不跳系統檔案總管，存在伺服器固定資料夾）
  // ═══════════════════════════════════════════

  if (dom.btnPlaylistExport && dom.playlistExportModal) {
    dom.btnPlaylistExport.addEventListener('click', () => {
      if (dom.playlistExportError) dom.playlistExportError.classList.remove('is-visible');
      if (dom.playlistExportName) {
        dom.playlistExportName.value = t('playlist.defaultExportName', { date: new Date().toISOString().slice(0, 10) });
      }
      dom.playlistExportModal.hidden = false;
      if (dom.playlistExportName) { dom.playlistExportName.focus(); dom.playlistExportName.select(); }
    });
  }
  if (dom.playlistExportCancel && dom.playlistExportModal) {
    dom.playlistExportCancel.addEventListener('click', () => { dom.playlistExportModal.hidden = true; });
  }
  if (dom.playlistExportModal) {
    dom.playlistExportModal.addEventListener('click', (e) => {
      if (e.target === dom.playlistExportModal) dom.playlistExportModal.hidden = true;
    });
  }
  function confirmPlaylistExport() {
    const name = dom.playlistExportName ? dom.playlistExportName.value.trim() : '';
    SocketClient.sendWithCallback('playlist:export-save', name, (result) => {
      if (result && result.ok) {
        dom.playlistExportModal.hidden = true;
        AppShared.showToast(`播放清單已匯出：${result.filename}`, 'success');
      } else if (dom.playlistExportError) {
        dom.playlistExportError.textContent = result?.code === 'PLAYLIST_EXPORT_NAME_UNVERIFIED' && window.I18n
          ? t('playlist.exportNameUnverified') : (result && result.error) || '匯出失敗，請重試';
        dom.playlistExportError.classList.add('is-visible');
      }
    });
  }
  if (dom.playlistExportConfirm) {
    dom.playlistExportConfirm.addEventListener('click', confirmPlaylistExport);
  }
  if (dom.playlistExportName) {
    dom.playlistExportName.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.repeat) return;
      confirmPlaylistExport();
    });
  }

  function applyImportedPlaylist(data, onSuccess) {
    if (data && Array.isArray(data.playlist)) {
      SocketClient.sendWithCallback('playlist:import', data, (result) => {
        if (!result?.ok) return AppShared.showToast(`匯入失敗：${result?.error || '伺服器沒有確認'}`, 'error');
        state.playlist = result.playlist || data.playlist;
        state.currentTrackIndex = data.currentTrackIndex >= 0 ? data.currentTrackIndex : -1;
        renderPlaylist(); AppShared.showToast(`已匯入 ${state.playlist.length} 首歌曲`, 'success');
        if (typeof onSuccess === 'function') onSuccess();
      });
      return;
    }
    AppShared.showToast('無效的播放清單格式', 'error');
  }

  function renderPlaylistImportList(files) {
    if (!dom.playlistImportList) return;
    if (!files || files.length === 0) {
      dom.playlistImportList.innerHTML = '';
      if (dom.playlistImportEmpty) dom.playlistImportEmpty.hidden = false;
      return;
    }
    if (dom.playlistImportEmpty) dom.playlistImportEmpty.hidden = true;
    dom.playlistImportList.innerHTML = files.map((f, i) => {
      const date = new Date(f.savedAt).toLocaleString('zh-TW', { hour12: false });
      return `<button class="btn btn-ghost playlist-import-item" type="button" data-import-filename="${escapeHtml(f.filename)}">
        <span data-i18n-skip>${escapeHtml(f.name)}</span><span class="pi-artist playlist-import-item__date">${escapeHtml(date)}</span>
      </button>`;
    }).join('');
    dom.playlistImportList.querySelectorAll('[data-import-filename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filename = btn.getAttribute('data-import-filename');
        SocketClient.sendWithCallback('playlist:import-saved', filename, (result) => {
          if (!result?.ok) return AppShared.showToast(`匯入失敗：${result?.error || '伺服器沒有確認'}`, 'error');
          state.playlist = result.playlist;
          state.currentTrackIndex = -1;
          renderPlaylist();
          dom.playlistImportModal.hidden = true;
          AppShared.showToast(`已匯入 ${state.playlist.length} 首歌曲`, 'success');
        });
      });
    });
  }

  if (dom.btnPlaylistImport && dom.playlistImportModal) {
    dom.btnPlaylistImport.addEventListener('click', () => {
      SocketClient.sendWithCallback('playlist:export-list', null, (files) => {
        renderPlaylistImportList(files);
        dom.playlistImportModal.hidden = false;
      });
    });
  }
  if (dom.playlistImportCancel && dom.playlistImportModal) {
    dom.playlistImportCancel.addEventListener('click', () => { dom.playlistImportModal.hidden = true; });
  }
  if (dom.playlistImportModal) {
    dom.playlistImportModal.addEventListener('click', (e) => {
      if (e.target === dom.playlistImportModal) dom.playlistImportModal.hidden = true;
    });
  }

  // 供其他模組（app.js 目前仍持有的播放邏輯、之後的 app-playback.js）呼叫
  AppShared.carryPlaylistSelection = carryPlaylistSelection;
  AppShared.renderPlaylist = renderPlaylist;
  AppShared.updatePlaylistElapsed = updatePlaylistElapsed;
  AppShared.setMarqueeText = setMarqueeText;
  AppShared.measureMarquee = measureMarquee;
  AppShared.updateMarquee = updateMarquee;
  window.addEventListener('i18n:change', renderPlaylist);
})();
