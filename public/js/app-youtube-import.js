/**
 * 音樂來源匯入 —— 本機檔案上傳 + YouTube 網址/播放清單處理。
 *
 * 從 app.js 拆出來的第一個模組。跨模組共用的播放清單狀態透過
 * AppShared.state（getter/setter 代理到 app.js 內部變數）讀寫，
 * playTrack/renderPlaylist/showToast 透過 AppShared 暴露的函式呼叫。
 *
 * 對外暴露 AppShared.queueYouTubeImport，供 window.VKState.importYouTubeUrl（app.js）
 * 與媒體庫（media-library.js）重新匯入使用——併發下載會 OOM，一律走這個佇列。
 */
(function () {
  'use strict';

  const { dom } = AppShared;
  const state = AppShared.state;
  const fallbackCatalog = Object.freeze({ ...(window.I18n?.catalogs?.['zh-TW'] || {}) });
  const fallbackT = (key, vars = {}) => {
    const template = fallbackCatalog[key];
    return typeof template === 'string'
      ? template.replace(/\{([^}]+)\}/g, (token, name) => Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : token)
      : '';
  };
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : fallbackT(key, vars);
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;
  const currentLocale = () => window.I18n?.current?.() || 'zh-TW';
  const notifyFfmpegInvalidated = (code) => {
    if (code === 'FFMPEG_MISSING') window.dispatchEvent(new CustomEvent('elitesand:ffmpeg-invalidated'));
  };
  const formatNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? new Intl.NumberFormat(currentLocale()).format(number) : '—';
  };
  const stageKeys = Object.freeze({
    '正在檢查影片': 'import.stage.inspecting',
    '正在檢查時長與內容類型': 'import.stage.inspectDetails',
    '等待中': 'import.stage.waiting',
    '準備匯入': 'import.stage.preparing',
    '等待使用者確認': 'import.stage.waitingForConfirmation',
    '需要確認影片資訊': 'import.stage.needsAssessment',
    '準備下載': 'import.stage.preparingDownload',
    '已通過匯入檢查': 'import.stage.checkPassed',
    '正在取得影片資訊': 'import.stage.gettingInfo',
    '正在下載': 'import.stage.downloading',
    '正在轉換音訊': 'import.stage.convertingAudio',
    '正在搜尋歌詞': 'import.stage.searchingLyrics',
    '正在使用瀏覽器登入狀態重試': 'import.stage.browserCookieRetry',
    '已完成': 'import.stage.completed',
    '已取消': 'import.stage.cancelled',
    '已略過': 'import.stage.skipped',
    '失敗': 'import.stage.failed',
    '處理中': 'import.stage.processing',
  });
  // Keep Socket stages/errors and external metadata raw in job state. Only local
  // stages and UI framing are translated when rendering the current locale.
  const localizedStage = (value) => stageKeys[value] ? t(stageKeys[value]) : String(value || '');
  const progressStatus = (stage, percent, error) => t('import.progress.status', {
    stage: localizedStage(stage),
    percent: Number.isFinite(percent) ? t('import.progress.percent', { value: formatNumber(Math.round(percent)) }) : '',
    error: error ? t('import.progress.error', { message: error }) : '',
  });

  // ═══════════════════════════════════════════
  // 本地檔案上傳
  // ═══════════════════════════════════════════

  dom.browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.fileInput.click();
  });

  dom.dropZone.addEventListener('click', () => {
    dom.fileInput.click();
  });

  dom.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.dropZone.classList.add('dragover');
  });

  dom.dropZone.addEventListener('dragleave', () => {
    dom.dropZone.classList.remove('dragover');
  });

  const liveDropAudioExtensions = ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'aac', 'wma'];
  const liveDropAudioPattern = new RegExp('\\.(' + liveDropAudioExtensions.join('|') + ')$', 'i');
  dom.dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.dropZone.classList.remove('dragover');
    const dropped = Array.from(e.dataTransfer.files);
    const files = dropped.filter((file) => liveDropAudioPattern.test(file.name));
    if (files.length > 0) {
      uploadFiles(files);
    } else if (dropped.length > 0 && Array.from(e.dataTransfer.types || []).includes('Files')) {
      AppShared.showToast(t('import.audioDropUnsupported', {
        count: dropped.length,
        formats: liveDropAudioExtensions.map((extension) => '.' + extension).join(', '),
      }), 'warning');
    }
  });

  dom.fileInput.addEventListener('change', () => {
    const files = Array.from(dom.fileInput.files);
    if (files.length > 0) uploadFiles(files);
    dom.fileInput.value = '';
  });

  // 上傳中的檔案（名稱＋大小＋修改時間）：上傳要幾秒，使用者以為沒反應會再拖一次 → 同一批不重送
  const uploadingKeys = new Set();
  const fileKey = (file) => `${file.name}|${file.size}|${file.lastModified}`;

  async function uploadFiles(files) {
    const fresh = files.filter((file) => !uploadingKeys.has(fileKey(file)));
    if (!fresh.length) {
      AppShared.showToast(t('import.alreadyUploading'), 'info');
      return;
    }
    files = fresh;
    // 驗證檔案
    if (typeof ErrorHandler !== 'undefined') {
      for (const file of files) {
        const validation = ErrorHandler.validateAudioFile(file);
        if (!validation.valid) {
          AppShared.showToast(validation.message, 'warning');
          return;
        }
      }
    }

    const limit = 20; // Match the /api/upload multipart limit after local filtering.
    if (files.length > limit) {
      const message = AppShared.getAudioUploadFailure({ code: 'LOCAL_AUDIO_UPLOAD_TOO_MANY', limit })
        || t('import.audioUploadTooMany', { limit });
      AppShared.showToast(t('import.uploadFailed', { message }), 'error');
      return;
    }

    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    const keys = files.map(fileKey);
    const showUploading = uploadingKeys.size === 0;
    keys.forEach((key) => uploadingKeys.add(key));
    // 讓畫面立刻有回應（直播頁在清單尾端顯示「正在加入」列）
    // 兩個本機事件共用同一個 detail，讓畫面依批次結束，不依順序或名稱。
    const uploadDetail = { names: files.map((file) => file.name) };
    document.dispatchEvent(new CustomEvent('upload:start', { detail: uploadDetail }));

    let importedToLibrary = false;
    try {
      if (showUploading) dom.dropZone.innerHTML = `<div class="hint">${t('import.uploading')}</div>`;

      const res = await PinAuth.fetchWithPin('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => null);
      const failedFiles = data ? AppShared.getAudioUploadFailure(data) : '';
      if (!data || (!data.success && !data.error && !failedFiles)) {
        AppShared.showToast(t('import.localUploadUnconfirmed'), 'warning');
        return;
      }
      if (!res.ok || data.success !== true) {
        const reason = failedFiles || data.error || t('import.fileRejected');
        AppShared.showToast(t('import.uploadFailed', { message: reason }), 'error');
        return;
      }
      if (!Array.isArray(data.tracks) || !data.tracks.length) {
        AppShared.showToast(t('import.localUploadUnconfirmed'), 'warning');
        return;
      }

      // Upload confirms library import, not admission into the playback queue.
      importedToLibrary = true;
      const { result, transportError } = await new Promise(resolve => {
        SocketClient.sendWithCallback('playlist:add', data.tracks,
          (result, transportError) => resolve({ result, transportError }));
      });
      const warnings = Array.isArray(data.warnings) ? [...data.warnings] : [];
      if (failedFiles) warnings.unshift(failedFiles);
      if (transportError?.code === 'DISCONNECTED' || result?.ok === false) {
        warnings.unshift(t('import.localPlaylistNotAdded'));
      } else if (result?.ok === true && Number.isSafeInteger(result.added) && result.added > 0 && result.added <= data.tracks.length) {
        if (result.added < data.tracks.length) warnings.unshift(t('import.localPlaylistPartlyAdded', { added: result.added, total: data.tracks.length }));
        // The server's playlist broadcast gives these entries their real IDs.
        const addedEntryId = result.tracks?.[0]?.entryId;
        if (state.currentTrackIndex === -1 && addedEntryId) {
          // 單曲播完也可能沒有目前曲；只待命本批首個已確認的列，不重播清單開頭。
          const index = state.playlist.findIndex(track => track.entryId === addedEntryId);
          if (index >= 0) AppShared.playTrack(index, false);
        }
      } else {
        warnings.unshift(t('import.localPlaylistUnconfirmed'));
      }
      if (warnings.length) AppShared.showToast(warnings.join('；'), 'warning');
    } catch (_) {
      AppShared.showToast(t(importedToLibrary ? 'import.localPlaylistUnconfirmed' : 'import.localUploadUnconfirmed'), 'warning');
    } finally {
      keys.forEach((key) => uploadingKeys.delete(key));
      document.dispatchEvent(new CustomEvent('upload:end', { detail: uploadDetail }));
      // A different dropped batch can still be uploading after this one ends.
      if (uploadingKeys.size === 0) {
        dom.dropZone.innerHTML = `
        <div class="hint">${t('source.dropFiles')}</div>
        <div class="sub">${t('source.supportedFormats')}</div>
        <button id="browse-btn" class="btn btn-sm" type="button">${t('source.chooseFiles')}</button>`;
        // The live toolbar can open this picker while another batch waits for its ACK.
        // Keep the input and its change listener even when restoring the drop-zone hint.
        const picker = document.getElementById('file-input');
        if (picker) picker.accept = '.mp3,.flac,.wav,.m4a,.ogg,.aac,.wma';
        dom.browseBtn = document.getElementById('browse-btn');
        dom.browseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          dom.fileInput.click();
        });
      }
    }
  }

  // ═══════════════════════════════════════════
  // YouTube 處理
  // ═══════════════════════════════════════════

  let youtubeSearchGeneration = 0;
  let activeSearchRequestId = '';
  let activeSearchAbortController = null;
  let activePageRequest = null;
  let loadingMoreYouTube = false;
  const searchPageSize = 10;
  let lastYouTubeSearchQuery = '';
  let youtubeSearchUi = { key: '', vars: {}, results: [], hasMore: false };

  const isMusicResult = row => row?.source === 'youtube-music';
  const hasMusicChoice = rows => rows.some(row => isMusicResult(row) && !row.unavailable);

  function createYouTubeSourcePicker(resultsNode, onChange) {
    const controls = document.createElement('div');
    controls.className = 'youtube-search-sources';
    controls.setAttribute('role', 'group');
    const empty = document.createElement('p');
    empty.className = 'youtube-search-status';
    let source = 'youtube-music', chosen = false;
    const shownGeneral = new Set();
    const isGeneral = (row) => (row.source || 'youtube') === 'youtube';
    const inGeneral = (row) => isGeneral(row) || shownGeneral.has(row.videoId);
    const buttons = ['youtube-music', 'youtube'].map(value => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'btn btn-sm btn-ghost';
      button.dataset.source = value;
      button.addEventListener('click', () => {
        const changed = source !== value;
        source = value;
        chosen = true;
        onChange(changed);
      });
      controls.appendChild(button); return button;
    });
    controls.hidden = true; empty.hidden = true;
    resultsNode.before(controls, empty);
    return {
      reset() {
        source = 'youtube-music';
        chosen = false;
        shownGeneral.clear();
      },
      get source() { return source; },
      matches(result) { return source === 'youtube-music' ? isMusicResult(result) : inGeneral(result); },
      update(results, pending, active) {
        const musicCount = results.filter(isMusicResult).length;
        const musicAvailable = hasMusicChoice(results);
        const waiting = pending && !musicAvailable;
        if (!chosen) {
          source = waiting || musicAvailable || (musicCount && !results.some(isGeneral)) ? 'youtube-music' : 'youtube';
        }
        if (source === 'youtube') {
          // Server de-duplicates by video ID and may relabel a visible general
          // result as Music. It is still the same choice in the current tab.
          for (const row of results) {
            if (isGeneral(row)) shownGeneral.add(row.videoId);
          }
        }
        const generalCount = waiting ? 0 : results.filter(inGeneral).length;
        controls.hidden = !active || waiting;
        controls.setAttribute('aria-label', t('youtubeSearch.sources'));
        buttons.forEach((button, index) => {
          button.disabled = waiting;
          const label = t(index === 0 ? 'youtubeSearch.musicSource' : 'youtubeSearch.otherSource', { count: formatNumber(index === 0 ? musicCount : generalCount) });
          if (button.textContent !== label) button.textContent = label;
          button.setAttribute('aria-pressed', String(button.dataset.source === source));
        });
        empty.hidden = !active || waiting || source !== 'youtube-music' || musicCount > 0;
        empty.textContent = t('youtubeSearch.musicEmpty');
      },
    };
  }
  AppShared.createYouTubeSourcePicker = createYouTubeSourcePicker;
  const youtubeSourcePicker = dom.youtubeSearchResults
    ? createYouTubeSourcePicker(dom.youtubeSearchResults, (sourceChanged) => renderYouTubeSearch(false, sourceChanged))
    : null;

  function setYouTubeMode(mode) {
    const searchMode = mode === 'search';
    dom.youtubeModeLink?.classList.toggle('active', !searchMode);
    dom.youtubeModeSearch?.classList.toggle('active', searchMode);
    dom.youtubeModeLink?.setAttribute('aria-selected', String(!searchMode));
    dom.youtubeModeSearch?.setAttribute('aria-selected', String(searchMode));
    if (dom.youtubeLinkPanel) dom.youtubeLinkPanel.hidden = searchMode;
    if (dom.youtubeSearchPanel) dom.youtubeSearchPanel.hidden = !searchMode;
    if (searchMode) dom.youtubeSearchQuery?.focus();
  }

  // 串流每次帶回整批結果。只重畫資料真的變動的列，保留焦點、縮圖與佇列按鈕。
  const renderedSearchRows = new WeakMap();
  const searchRowFields = ['title', 'channel', 'duration', 'viewCount', 'metadataPending', 'thumbnail',
    'unavailable', 'liveStatus', 'isShort', 'isCompilation'];
  function searchResultMeta(result) {
    if (result.metadataPending && (!result.channel || !(result.duration > 0))) {
      return t(youtubeSearchUi.complete ? 'youtubeSearch.metadataIncomplete' : 'youtubeSearch.metadataPending');
    }
    const parts = [result.channel || t('youtubeSearch.unknownChannel'),
      result.duration > 0 ? formatDuration(result.duration) : t('youtubeSearch.unknownDuration')];
    if (Number.isFinite(result.viewCount)) parts.push(t('youtubeSearch.views', { count: formatNumber(result.viewCount) }));
    return parts.join(' · ');
  }

  function renderYouTubeSearch(force = false, sourceChanged = false) {
    if (!dom.youtubeSearchStatus || !dom.youtubeSearchResults) return;
    dom.youtubeSearchStatus.textContent = youtubeSearchUi.key ? t(youtubeSearchUi.key, youtubeSearchUi.vars) : '';
    const previousSource = youtubeSourcePicker?.source;
    youtubeSourcePicker?.update(youtubeSearchUi.results, !!youtubeSearchUi.musicPending, !!youtubeSearchUi.key);
    const orderForSource = sourceChanged || previousSource !== youtubeSourcePicker?.source;
    // 有結果或有狀態訊息（含搜尋中）就給一個「清除結果」，讓使用者收掉這一大塊。
    if (dom.youtubeSearchClear) {
      dom.youtubeSearchClear.hidden = !(youtubeSearchUi.results.length || youtubeSearchUi.key);
    }
    if (dom.youtubeSearchMore) {
      dom.youtubeSearchMore.hidden = !(youtubeSearchUi.hasMore && youtubeSearchUi.results.length && youtubeSourcePicker?.source === 'youtube');
      dom.youtubeSearchMore.disabled = loadingMoreYouTube || (!!activeSearchRequestId && youtubeSearchUi.nextOffset < searchPageSize);
      dom.youtubeSearchMore.textContent = loadingMoreYouTube ? t('youtubeSearch.loadingMore') : t('youtubeSearch.loadMore');
    }
    const visibleIds = new Set(youtubeSearchUi.results.map(result => result.videoId));
    const existingRows = new Map([...dom.youtubeSearchResults.children].map(row => [row.dataset.videoId, row]));
    for (const [id, row] of existingRows) if (!visibleIds.has(id)) row.remove();
    for (const result of youtubeSearchUi.results) {
      const existing = existingRows.get(result.videoId);
      if (existing) {
        const hidden = !youtubeSourcePicker.matches(result);
        const newlyVisible = existing.hidden && !hidden;
        if (existing.hidden !== hidden) existing.hidden = hidden;
        // A tab switch can use the snapshot's source order. During streaming,
        // newly visible cards follow those already in reach of the pointer.
        if (orderForSource || newlyVisible) dom.youtubeSearchResults.appendChild(existing);
        const previous = renderedSearchRows.get(existing);
        if (force || !previous || (result.metadataPending && previous.complete !== youtubeSearchUi.complete)
          || searchRowFields.some(key => previous.result[key] !== result[key])) {
          updateSearchResultRow(existing, result);
          renderedSearchRows.set(existing, { result, complete: youtubeSearchUi.complete });
        }
        continue;
      }
      const row = document.createElement('article');
      row.className = 'youtube-search-result';
      row.dataset.videoId = result.videoId;
      row.hidden = !youtubeSourcePicker.matches(result);

      const thumbnail = document.createElement('img');
      thumbnail.className = 'youtube-search-thumb';
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      thumbnail.hidden = !result.thumbnail;
      if (result.thumbnail) thumbnail.src = result.thumbnail;
      thumbnail.addEventListener('error', () => { thumbnail.hidden = true; });

      const copy = document.createElement('div');
      copy.className = 'youtube-search-copy';
      const title = document.createElement('div');
      title.className = 'youtube-search-title';
      title.textContent = result.title;
      title.title = result.title;
      const meta = document.createElement('div');
      meta.className = 'youtube-search-meta';
      meta.textContent = searchResultMeta(result);
      copy.append(title, meta);
      if (result.unavailable || result.isShort || result.isCompilation) {
        const badge = document.createElement('span');
        const isComp = !result.unavailable && !result.isShort && result.isCompilation;
        badge.className = isComp ? 'youtube-search-badge is-compilation' : 'youtube-search-badge';
        badge.textContent = result.liveStatus === 'is_live'
          ? t('youtubeSearch.live')
          : result.liveStatus === 'is_upcoming'
            ? t('youtubeSearch.upcoming')
            : result.isShort
              ? t('youtubeSearch.short')
              : t('youtubeSearch.compilation');
        copy.appendChild(badge);
      }

      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'btn btn-sm';
      choose.textContent = t('youtubeSearch.choose');
      choose.disabled = !!result.unavailable;
      choose.addEventListener('click', () => {
        choose.dataset.queued = '1';
        choose.disabled = true;
        choose.textContent = t('youtubeSearch.queued');
        const latest = youtubeSearchUi.results.find(row => row.videoId === result.videoId) || result;
        queueYouTubeImport(result.url, {
          sourceKey: 'source.youtubeModeSearch',
          label: latest.title,
          autoSeparate: !!dom.youtubeAutoSeparate?.checked,
          autoSync: !!window.ImportPrefs?.get().sync,
        }).catch(() => {
          delete choose.dataset.queued;
          choose.disabled = false;
          choose.textContent = t('youtubeSearch.choose');
        });
      });
      row.append(thumbnail, copy, choose);
      renderedSearchRows.set(row, { result, complete: youtubeSearchUi.complete });
      dom.youtubeSearchResults.appendChild(row);
    }
  }

  function updateSearchResultRow(row, result) {
    const title = row.querySelector('.youtube-search-title');
    title.textContent = result.title; title.title = result.title;
    row.querySelector('.youtube-search-meta').textContent = searchResultMeta(result);
    const image = row.querySelector('img');
    if (image.getAttribute('src') !== result.thumbnail) {
      if (result.thumbnail) image.src = result.thumbnail;
      else image.removeAttribute('src');
      image.hidden = !result.thumbnail;
    }
    let badge = row.querySelector('.youtube-search-badge');
    if (result.unavailable || result.isShort || result.isCompilation) {
      if (!badge) { badge = document.createElement('span'); row.querySelector('.youtube-search-copy').appendChild(badge); }
      badge.className = 'youtube-search-badge' + (!result.unavailable && !result.isShort && result.isCompilation ? ' is-compilation' : '');
      badge.textContent = t(result.liveStatus === 'is_live' ? 'youtubeSearch.live' : result.liveStatus === 'is_upcoming' ? 'youtubeSearch.upcoming' : result.isShort ? 'youtubeSearch.short' : 'youtubeSearch.compilation');
    } else badge?.remove();
    const choose = row.querySelector('button');
    choose.disabled = choose.dataset.queued === '1' || !!result.unavailable;
    choose.textContent = t(choose.dataset.queued === '1' ? 'youtubeSearch.queued' : 'youtubeSearch.choose');
  }

  function cancelActiveYouTubeSearch() {
    const cancel = (requestId) => {
      if (!requestId) return;
      PinAuth.fetchWithPin('/api/youtube/cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId }),
      }).catch(() => {});
    };
    activeSearchAbortController?.abort();
    activePageRequest?.controller.abort();
    cancel(activeSearchRequestId);
    cancel(activePageRequest?.requestId);
    activePageRequest = null;
    activeSearchAbortController = null;
    activeSearchRequestId = '';
  }

  function youtubeSearchErrorMessage(data, response) {
    if (data?.code === 'YOUTUBE_SEARCH_TIMEOUT') return t('youtubeSearch.timeout');
    if (data?.code === 'YOUTUBE_SEARCH_RUNTIME_MISSING') return t('youtubeSearch.runtimeMissing');
    if (data?.code === 'YOUTUBE_SEARCH_INVALID_QUERY') return t('validation.searchLength');
    if (data?.code === 'IMPORT_CANCELLED') return '';
    return t('youtubeSearch.unavailable', { status: response?.status || 0 });
  }

  async function requestYouTubeSearch(body, onResults, controller) {
    const response = await PinAuth.fetchWithPin('/api/youtube/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, stream: true }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35000)]),
    });
    // Each update is a cumulative snapshot. Keep early YouTube results out
    // of all three search views until a Music title can be selected. Detailed
    // metadata can arrive later. Paging is already an explicit user choice.
    let released = body.more === true || body.offset > 0;
    let held = null;
    const accept = (data) => {
      if (!response.ok || !data.success) {
        const error = new Error(youtubeSearchErrorMessage(data, response));
        error.code = data.code || 'YOUTUBE_SEARCH_FAILED'; throw error;
      }
      if (!released) {
        const rows = Array.isArray(data.results) ? data.results : [];
        // A cached partial result may be followed by a fresh Music lookup.
        const musicEmpty = data.musicPending === false && !data.partial && !rows.some(isMusicResult);
        if (data.type !== 'done' && !musicEmpty && !hasMusicChoice(rows)) {
          if (rows.length) held = data;
          return;
        }
        held = null;
        released = true;
      }
      onResults(data);
    };
    if (!response.headers.get('content-type')?.includes('application/x-ndjson') || !response.body) {
      accept({ ...(await response.json()), type: 'done' }); return;
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', completed = false;
    const line = (value) => {
      if (!value.trim()) return;
      const data = JSON.parse(value);
      accept(data);
      if (data.type === 'done') completed = true;
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        if (buffer.length > 512 * 1024) throw new Error(t('youtubeSearch.unavailable', { status: response.status }));
        let end;
        while ((end = buffer.indexOf('\n')) >= 0) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1); }
        if (done) { if (buffer.trim()) line(buffer); break; }
      }
      if (!completed) throw new Error(t('youtubeSearch.unavailable', { status: response.status }));
    } catch (error) {
      // Keep a usable fallback on a broken stream, never on Clear or a new search.
      if (!held || controller.signal.aborted || error?.code === 'IMPORT_CANCELLED') throw error;
      onResults({ ...held, type: 'done', musicPending: false, partial: true });
    } finally { reader.releaseLock(); }
  }
  AppShared.requestYouTubeSearch = requestYouTubeSearch;

  function applyYouTubeSearchUpdate(data, more = false) {
    // Once the general cursor covers page one, Music can keep enriching it
    // while a separate request advances the cursor. Join the two snapshots
    // by ID, retaining Music's rank and the latest page's independent cursor.
    const first = more ? youtubeSearchUi.first : data;
    let extra = youtubeSearchUi.extra;
    if (more) {
      const tail = new Map(extra?.results || []);
      for (const row of data.results || []) if (row?.videoId && tail.size < 50) tail.set(row.videoId, row);
      extra = { ...data, results: tail };
    }
    const rows = new Map();
    for (const result of first.results || []) {
      if (result?.videoId && rows.size < 50) rows.set(result.videoId, result);
    }
    for (const [id, result] of extra?.results || []) if (!rows.has(id) && rows.size < 50) rows.set(id, result);
    const results = [...rows.values()];
    const cursor = extra || first;
    const complete = first.type === 'done' && cursor.type === 'done';
    const key = !complete ? 'youtubeSearch.streamingResults'
      : first.partial || cursor.partial ? 'youtubeSearch.partialResults' : results.length ? 'youtubeSearch.resultCount' : 'youtubeSearch.empty';
    youtubeSearchUi = {
      key, vars: { count: formatNumber(results.length) }, results, first, extra,
      hasMore: !!cursor.hasMore && results.length < 50,
      nextOffset: Number.isInteger(cursor.nextOffset) ? cursor.nextOffset : results.length,
      musicPending: first.type !== 'done' && !!first.musicPending,
      complete,
    };
    renderYouTubeSearch();
  }

  function preserveYouTubeSearchFailure(error, more = false) {
    if (youtubeSearchUi.results.length) {
      const last = more ? { nextOffset: youtubeSearchUi.nextOffset, hasMore: youtubeSearchUi.hasMore } : youtubeSearchUi.first;
      applyYouTubeSearchUpdate({ ...last, type: 'done', partial: true }, more);
      return;
    }
    youtubeSearchUi = { key: 'youtubeSearch.failed', vars: { message: error.message }, results: [], hasMore: false };
    renderYouTubeSearch();
  }

  async function searchYouTube() {
    const query = String(dom.youtubeSearchQuery?.value || '').replace(/\s+/g, ' ').trim();
    // Even an invalid submission supersedes the previous search or page.
    const generation = ++youtubeSearchGeneration;
    cancelActiveYouTubeSearch();
    loadingMoreYouTube = false;
    youtubeSourcePicker?.reset();
    if (query.length < 2 || query.length > 100) {
      lastYouTubeSearchQuery = '';
      youtubeSearchUi = { key: 'youtubeSearch.failed', vars: { message: t('validation.searchLength') }, results: [], hasMore: false };
      renderYouTubeSearch(); return;
    }
    const requestId = `yt-search-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    activeSearchAbortController = controller;
    activeSearchRequestId = requestId;
    lastYouTubeSearchQuery = query;
    youtubeSearchUi = { key: 'youtubeSearch.searching', vars: {}, results: [], hasMore: false, nextOffset: 0, musicPending: true };
    renderYouTubeSearch();
    // A new query can replace a pending search; Clear cancels it as well.
    if (dom.youtubeSearchSubmit) dom.youtubeSearchSubmit.disabled = false;
    try {
      await requestYouTubeSearch({ query, limit: searchPageSize, requestId }, (data) => {
        if (generation === youtubeSearchGeneration) applyYouTubeSearchUpdate(data);
      }, controller);
    } catch (error) {
      if (generation !== youtubeSearchGeneration || controller.signal.aborted || error?.code === 'IMPORT_CANCELLED') return;
      preserveYouTubeSearchFailure(error);
    } finally {
      if (generation === youtubeSearchGeneration) {
        activeSearchRequestId = ''; activeSearchAbortController = null;
        if (dom.youtubeSearchSubmit) dom.youtubeSearchSubmit.disabled = false;
        renderYouTubeSearch();
      }
    }
  }

  // Paging advances the general-source cursor, independently of Music extras
  // and displayed de-duplicated row count. Partial pages can be continued too.
  async function loadMoreYouTubeSearch() {
    if (loadingMoreYouTube || (activeSearchRequestId && youtubeSearchUi.nextOffset < searchPageSize)
      || !youtubeSearchUi.hasMore || !lastYouTubeSearchQuery || !youtubeSearchUi.results.length) return;
    loadingMoreYouTube = true;
    const generation = youtubeSearchGeneration;
    const offset = youtubeSearchUi.nextOffset ?? youtubeSearchUi.results.length;
    const requestId = `yt-search-more-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    activePageRequest = { controller, requestId };
    renderYouTubeSearch();
    try {
      await requestYouTubeSearch({ query: lastYouTubeSearchQuery, limit: searchPageSize, more: true, offset, requestId }, (data) => {
        if (generation === youtubeSearchGeneration) applyYouTubeSearchUpdate(data, true);
      }, controller);
    } catch (error) {
      if (generation === youtubeSearchGeneration && !controller.signal.aborted) preserveYouTubeSearchFailure(error, true);
    } finally {
      if (generation === youtubeSearchGeneration) {
        loadingMoreYouTube = false; activePageRequest = null;
        renderYouTubeSearch();
      }
    }
  }

  // 「清除結果」：收掉整塊搜尋結果與狀態列，保留輸入框內容方便微調再搜。
  function clearYouTubeSearchResults() {
    youtubeSearchGeneration += 1; // 作廢仍在飛的回應
    cancelActiveYouTubeSearch();
    loadingMoreYouTube = false;
    youtubeSourcePicker?.reset();
    youtubeSearchUi = { key: '', vars: {}, results: [], hasMore: false };
    renderYouTubeSearch();
    if (dom.youtubeSearchSubmit) dom.youtubeSearchSubmit.disabled = false;
    dom.youtubeSearchQuery?.focus();
  }

  dom.youtubeModeLink?.addEventListener('click', () => setYouTubeMode('link'));
  dom.youtubeModeSearch?.addEventListener('click', () => setYouTubeMode('search'));
  dom.youtubeSearchSubmit?.addEventListener('click', searchYouTube);
  dom.youtubeSearchClear?.addEventListener('click', clearYouTubeSearchResults);
  dom.youtubeSearchMore?.addEventListener('click', loadMoreYouTubeSearch);
  dom.youtubeSearchQuery?.addEventListener('keydown', (event) => {
    // IME 選字的 Enter 不是送出；部分瀏覽器在組字結束時只回報 229。
    if (event.key === 'Enter' && !event.repeat && !event.isComposing && event.keyCode !== 229) searchYouTube();
  });

  dom.ytFetchBtn.addEventListener('click', fetchYouTube);
  dom.youtubeAutoSeparate?.addEventListener('change', async () => {
    if (!dom.youtubeAutoSeparate.checked) return;
    try {
      if (!await window.AiSeparation.ensureReady()) dom.youtubeAutoSeparate.checked = false;
    } catch (error) {
      dom.youtubeAutoSeparate.checked = false;
      AppShared.showToast(t('import.separation.prepareFailed', { message: error.message }), 'error');
    }
  });
  let playlistScanPending = false;
  let ytUrlEditRevision = 0;
  dom.ytUrl.addEventListener('input', () => { ytUrlEditRevision++; });
  dom.ytUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.repeat && !e.isComposing && e.keyCode !== 229) fetchYouTube();
  });

  function postPlaylist(url, consent) {
    return PinAuth.fetchWithPin('/api/youtube/playlist', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(consent ? { url, useAccount: true, accountGeneration: consent.accountGeneration } : { url }),
    });
  }

  function reportPlaylistScan(code, key) {
    console.warn(`[YouTube] ${code}`);
    AppShared.showToast(t(key), 'warning');
    setYtProgressKey(key, {}, true);
  }

  function playlistResultVars(imported, skipped, failed, cancelled) {
    return {
      imported: formatNumber(imported),
      skipped: skipped ? t('import.playlist.skippedSuffix', { count: formatNumber(skipped) }) : '',
      cancelled: cancelled ? t('import.playlist.cancelledSuffix', { count: formatNumber(cancelled) }) : '',
      failed: failed ? t('import.playlist.failedSuffix', { count: formatNumber(failed) }) : '',
    };
  }

  function queueResultVars(imported, failed) {
    return {
      count: formatNumber(imported),
      failed: failed ? t('import.queue.failedSuffix', { count: formatNumber(failed) }) : '',
    };
  }

  async function fetchYouTubePlaylist(url) {
    if (playlistScanPending) return;
    playlistScanPending = true;
    const field = dom.ytUrl, originalDraft = field.value, draftRevision = ytUrlEditRevision;
    let ownsButton = true;
    const releaseScan = () => {
      if (!ownsButton) return;
      ownsButton = false;
      playlistScanPending = false;
      dom.ytFetchBtn.disabled = false;
      dom.ytFetchBtn.textContent = t('source.importAudio');
    };
    setYtProgressKey('import.playlist.loading', {}, false, true);
    dom.ytFetchBtn.disabled = true;
    dom.ytFetchBtn.textContent = t('import.playlist.processing');
    // 先驗證整份回覆，再交給既有單工佇列。
    try {
      let response = await postPlaylist(url);
      let data = await response.json().catch(() => null);
      if (!response.ok && data?.code === 'PLAYLIST_NEEDS_ACCOUNT' && data.accountFallback === true) {
        const consent = await requestBrowserCookieRetry(undefined, true);
        if (!consent?.useAccount) {
          setYtProgressKey('import.playlist.cancelled', {}, true);
          return;
        }
        // 授權僅用來讀取歌單曲目，不傳給下面的批次下載工作。
        response = await postPlaylist(url, consent);
        data = await response.json().catch(() => null);
        if (!response.ok && data?.code === 'YOUTUBE_ACCOUNT_REQUIRED') return reportPlaylistScan(data.code, 'youtubeAuth.expired');
        if (!response.ok && ['YOUTUBE_AUTH_REQUIRED', 'PLAYLIST_NEEDS_ACCOUNT'].includes(data?.code)) return reportPlaylistScan(data.code, 'youtubeAuth.denied');
      }
      if (!response.ok) {
        // Only recognized API diagnostics may replace the neutral scan failure.
        // Keep raw tool output and request arguments out of the UI and console.
        const scanFailureKeys = {
          YTDLP_MISSING: 'system.ytdlpMissingHint',
          YTDLP_UNUSABLE: 'import.playlist.ytdlpUnusable',
          NETWORK_OFFLINE: 'missingAudio.failure.offline',
          YOUTUBE_UNREACHABLE: 'import.playlist.youtubeUnreachable',
          IMPORT_TIMEOUT: 'import.playlist.scanTimedOut',
        };
        if (Object.hasOwn(scanFailureKeys, data?.code)) return reportPlaylistScan(data.code, scanFailureKeys[data.code]);
      }
      if (response.status === 429) return reportPlaylistScan('YOUTUBE_RATE_LIMITED', 'missingAudio.failure.rateLimited');
      if (response.status === 400) return reportPlaylistScan('YOUTUBE_PLAYLIST_LINK_INVALID', 'import.playlist.linkInvalid');
      if (response.status === 401 || response.status === 403) return reportPlaylistScan('YOUTUBE_PLAYLIST_LOCAL_DENIED', 'import.playlist.localDenied');
      if (response.status === 404) return reportPlaylistScan('YOUTUBE_PLAYLIST_NO_ENTRIES', 'import.playlist.noEntries');
      if (!response.ok) return reportPlaylistScan('YOUTUBE_PLAYLIST_SCAN_UNCONFIRMED', 'import.playlist.scanUnconfirmed');
      const entries = data?.entries;
      if (data?.success !== true || !Array.isArray(entries) || data.total !== entries.length ||
          typeof data.needsConfirm !== 'boolean' ||
          !entries.every(entry => typeof entry?.url === 'string' && entry.url.trim())) {
        return reportPlaylistScan('YOUTUBE_PLAYLIST_SCAN_UNCONFIRMED', 'import.playlist.scanUnconfirmed');
      }
      if (!entries.length) return reportPlaylistScan('YOUTUBE_PLAYLIST_NO_ENTRIES', 'import.playlist.noEntries');
      if (data.needsConfirm) {
        const all = await window.PanelConfirm?.request({
          title: t('import.playlist.confirmTitle', { count: formatNumber(data.total) }),
          summary: t('import.playlist.confirmSummary'),
          impact: t('import.playlist.confirmImpact'),
          confirmLabel: t('import.playlist.confirmStart'),
        });
        if (!all) { setYtProgressKey('import.playlist.cancelled', {}, true); return; }
      }
      const imports = entries.map((entry, index) => queueYouTubeImport(entry.url, {
        source: `播放清單 ${index + 1}/${entries.length}`,
        sourceKey: 'import.playlist.source',
        sourceVars: { index: index + 1, total: entries.length },
        label: entry.title || '',
        labelKey: entry.title ? '' : 'import.playlist.itemFallbackLabel',
        labelVars: { index: index + 1 },
        autoSeparate: !!dom.youtubeAutoSeparate?.checked,
        autoSync: !!window.ImportPrefs?.get().sync,
        // 播放清單一次排幾十~幾百首，中間某首抓不到 metadata（下架/私人/地區限制）
        // 是常態，不是需要使用者判斷的例外——inspectImport() 靠這個旗標決定要不要
        // 為了純技術性失敗跳出確認視窗卡住後面所有還沒處理的歌。
        isBatch: true,
      }, index === 0 || index === entries.length - 1));
      if (dom.ytUrl === field && ytUrlEditRevision === draftRevision && field.value === originalDraft) {
        field.value = '';
      }
      releaseScan();
      setYtProgressKey('import.playlist.queued', { count: imports.length }, false, true);
      const results = await Promise.allSettled(imports);
      const imported = results.filter(result => result.status === 'fulfilled').length;
      const skipped = results.filter(result => result.status === 'rejected' && result.reason?.code === 'IMPORT_SKIPPED').length;
      const cancelled = results.filter(result => result.status === 'rejected' && result.reason?.code === 'IMPORT_CANCELLED').length;
      const failed = results.length - imported - skipped - cancelled;
      const resultVars = playlistResultVars(imported, skipped, failed, cancelled);
      AppShared.showToast(t('import.playlist.complete', resultVars), skipped || failed ? 'warning' : (cancelled ? 'info' : 'success'));
      setYtProgressPlaylistResult(imported, skipped, failed, cancelled, true);
    } catch (_) {
      if (ownsButton) reportPlaylistScan('YOUTUBE_PLAYLIST_SCAN_UNCONFIRMED', 'import.playlist.scanUnconfirmed');
      else {
        AppShared.showToast(t('import.playlist.failed', { message: t('import.error.serverUnconfirmed') }), 'error');
        setYtProgress('');
      }
    } finally {
      releaseScan();
    }
  }

  // ═══════════════════════════════════════════
  // YouTube 匯入佇列
  // 一次只下載一首（yt-dlp+ffmpeg+metadata 解析同時跑多份會 OOM，實機回報）。
  // 貼連結驗證通過即清空輸入欄，使用者可連續快速加歌，佇列在背景逐首處理。
  // 媒體庫「加入清單」的重新下載也走同一佇列。
  // ═══════════════════════════════════════════
  const ytImportQueue = [];   // work job objects waiting to start
  const ytImportJobs = [];    // recent queue/active/completed/failed history
  // 面板最多呈現 20 筆，保留目前進行中的工作；保留有限的終態歷史供重試/查錯即可，不能讓千首匯入把錯誤、
  // assessment 與 Promise callback 無限留在 renderer 記憶體。
  const MAX_RETAINED_TERMINAL_IMPORT_JOBS = 120;
  let ytImportActive = false;
  let activeImportJob = null;
  let ytImportDoneCount = 0;  // 本批已完成數（佇列清空時歸零）
  const activeRequestIds = new Set();
  const workCenter = document.getElementById('work-center');
  const workCenterList = document.getElementById('work-center-list');
  const workCenterClear = document.getElementById('work-center-clear');
  const RISK_WARNING_DISABLED_KEY = 'elite-youtube-risk-warning-disabled-v1';
  const riskPreference = document.getElementById('youtube-risk-preference');
  const riskPreferenceReset = document.getElementById('youtube-risk-reset');

  function riskWarningsDisabled() {
    try { return localStorage.getItem(RISK_WARNING_DISABLED_KEY) === '1'; } catch (_) { return false; }
  }

  function setRiskWarningsDisabled(disabled) {
    try {
      if (disabled) localStorage.setItem(RISK_WARNING_DISABLED_KEY, '1');
      else localStorage.removeItem(RISK_WARNING_DISABLED_KEY);
    } catch (_) { /* 無痕模式可能拒絕 localStorage */ }
    if (riskPreference) riskPreference.hidden = !disabled;
  }

  setRiskWarningsDisabled(riskWarningsDisabled());
  riskPreferenceReset?.addEventListener('click', () => {
    setRiskWarningsDisabled(false);
    AppShared.showToast(t('import.riskWarningsReenabled'), 'success');
  });

  function formatDuration(seconds) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  }

  let activeRiskAssessment = null;

  function renderRiskAssessment(assessment) {
    const title = document.getElementById('youtube-risk-title');
    const author = document.getElementById('youtube-risk-author');
    const duration = document.getElementById('youtube-risk-duration');
    const warnings = document.getElementById('youtube-risk-reasons');
    const thumbnail = document.getElementById('youtube-risk-thumbnail');
    if (!title || !author || !duration || !warnings || !thumbnail) return false;
    title.textContent = assessment.title || t('import.assessment.unknownTitle');
    author.textContent = assessment.author || t('import.assessment.unknownChannel');
    duration.textContent = assessment.duration > 0 ? formatDuration(assessment.duration) : t('import.assessment.unknownDuration');
    warnings.textContent = '';
    for (const reason of assessment.warnings || [t('import.assessment.unavailable')]) {
      const item = document.createElement('li'); item.textContent = reason; warnings.appendChild(item);
    }
    thumbnail.hidden = !assessment.thumbnail;
    if (assessment.thumbnail) thumbnail.src = assessment.thumbnail;
    return true;
  }

  function confirmRiskAssessment(assessment, signal) {
    if (signal?.aborted) return Promise.resolve(false);
    if (!assessment?.warning || riskWarningsDisabled()) return Promise.resolve(true);
    const modal = document.getElementById('youtube-risk-modal');
    if (!modal) return Promise.resolve(false);
    const remember = document.getElementById('youtube-risk-disable');
    const skip = document.getElementById('youtube-risk-skip');
    const proceed = document.getElementById('youtube-risk-proceed');
    if (!remember || !skip || !proceed || !renderRiskAssessment(assessment)) return Promise.resolve(false);
    activeRiskAssessment = assessment;
    remember.checked = false;
    modal.hidden = false;
    return new Promise((resolve) => {
      let finished = false;
      const finish = (allowed, explicitChoice = false) => {
        if (finished) return;
        finished = true;
        if (explicitChoice && remember.checked) setRiskWarningsDisabled(true);
        modal.hidden = true;
        activeRiskAssessment = null;
        signal?.removeEventListener('abort', onAbort);
        skip.removeEventListener('click', onSkip);
        proceed.removeEventListener('click', onProceed);
        modal.removeEventListener('click', onBackdrop);
        resolve(allowed);
      };
      const onAbort = () => finish(false);
      const onSkip = () => finish(false, true);
      const onProceed = () => finish(true, true);
      const onBackdrop = (event) => { if (event.target === modal) finish(false); };
      skip.addEventListener('click', onSkip);
      proceed.addEventListener('click', onProceed);
      modal.addEventListener('click', onBackdrop);
      signal?.addEventListener('abort', onAbort, { once: true });
      proceed.focus();
    });
  }

  function requestBrowserCookieRetry(signal, playlist = false, allowed = {}) {
    const element = name => document.getElementById('youtube-cookie-' + name);
    const modal = element('modal'), select = element('browser');
    const cancel = element('cancel'), retry = element('retry'), account = element('account');
    // 歌單掃描和單曲佇列可同時進行，不能讓同一次點擊授權兩個工作。
    if (signal?.aborted || !modal?.hidden || !select || !cancel || !retry || !account) return Promise.resolve('');

    return new Promise((resolve) => {
      const advanced = element('advanced'), status = element('status');
      const browserAllowed = !playlist && allowed.browserCookieFallback === true;
      const accountAllowed = playlist || allowed.accountFallback === true;
      account.hidden = !accountAllowed;
      const previousFocus = document.activeElement;
      let finished = false, busy = false, current = null, timer, ownsSignIn = false;
      const cancelSignIn = () => PinAuth.fetchWithPin('/api/player/account/cancel', { method: 'POST' }).catch(() => {});
      const finish = (choice = '') => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        if (ownsSignIn && !choice?.useAccount) cancelSignIn();
        modal.hidden = true;
        signal?.removeEventListener('abort', onCancel);
        cancel.removeEventListener('click', onCancel);
        retry.removeEventListener('click', onRetry);
        account.removeEventListener('click', onAccount);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKeydown);
        previousFocus?.focus?.();
        resolve(choice);
      };
      const approveAccount = () => finish({ useAccount: true, accountGeneration: current.sessionGeneration });
      const onCancel = () => finish('');
      const onRetry = () => { if (browserAllowed && !busy) finish(String(select.value || '')); };
      const onBackdrop = event => { if (event.target === modal) onCancel(); };
      const onKeydown = event => { if (event.key === 'Escape') onCancel(); };

      function render(key = '') {
        advanced.hidden = !browserAllowed || busy;
        status.hidden = !key;
        status.textContent = key ? t(key) : '';
        account.disabled = busy || !current;
        account.textContent = t(busy ? 'youtubeAuth.waiting' : current?.signedIn ? 'youtubeAuth.useAccount'
          : current?.code === 'session-expired' ? 'youtubeAuth.reconnect' : 'youtubeAuth.signIn');
      }

      // 只有按下帳號按鈕才可登入或重試。初次讀取狀態、其他面板登入成功都不代表同意。
      async function refresh(start = false) {
        if (finished) return;
        try {
          const res = start
            ? await PinAuth.fetchWithPin('/api/player/account/sign-in', { method: 'POST' })
            : await PinAuth.fetchWithPin('/api/player/account?statusOnly=1', { method: 'GET' });
          const data = await res.json();
          if (start && res.ok && data.success && data.account?.signingIn) {
            if (finished) { cancelSignIn(); return; }
            ownsSignIn = true;
          }
          if (finished) return;
          if ((!res.ok && data.code !== 'in-progress') || !data.account) throw new Error();
          current = data.account;
          if (!busy) { render(current.signingIn ? 'youtubeAuth.pending' : ''); return; }
          if (current.signedIn) { approveAccount(); return; }
          if (current.signingIn) {
            timer = setTimeout(() => refresh(), 1200);
            return;
          }
          ownsSignIn = false;
          busy = false;
          render(current.outcome === 'browser-missing' ? 'playerMode.account.msg.browserMissing' : 'youtubeAuth.failed');
        } catch (_) {
          if (finished) return;
          if (ownsSignIn) cancelSignIn();
          ownsSignIn = false;
          busy = false;
          current = null;
          render('youtubeAuth.unavailable');
        }
      }
      function onAccount() {
        if (finished || busy || !accountAllowed || !current) return;
        if (current.signedIn) { approveAccount(); return; }
        busy = true;
        render('youtubeAuth.pending');
        refresh(!current.signingIn);
      }
      element('summary').textContent = t(playlist ? 'youtubeAuth.playlist' : 'youtubeAuth.summary');
      const song = playlist ? null : activeImportJob;
      const id = song?.url?.match(/(?:[?&]v=|youtu\.be\/|\/(?:shorts|live|embed)\/)([\w-]{11})(?:[?&#]|$)/i)?.[1];
      element('target').textContent = song?.label || (id ? 'youtu.be/' + id : '');
      element('target').hidden = !element('target').textContent;
      advanced.open = !accountAllowed;
      modal.hidden = false;
      render(accountAllowed ? 'youtubeAuth.checking' : '');
      cancel.addEventListener('click', onCancel);
      retry.addEventListener('click', onRetry);
      account.addEventListener('click', onAccount);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKeydown);
      signal?.addEventListener('abort', onCancel, { once: true });
      cancel.focus();
      if (accountAllowed) refresh();
    });
  }

  function youtubeRequestBody(job, extra = {}) {
    const body = {
      url: job.url,
      requestId: job.requestId,
      isBatch: job.isBatch === true,
      ...(job.autoSeparate && !job.skipPlaylistInsert ? { autoSeparate: true } : {}),
      // 音檔遺失補回：伺服器把下載結果掛回這一筆媒體庫紀錄（見 missing-audio-recovery.js）
      ...(job.restoreTrackId ? { restoreTrackId: job.restoreTrackId } : {}),
      ...extra,
    };
    // Cookie 來源只活在「目前這一個 job」；不寫 localStorage、不進 playlist/state。
    if (job.useAccount) {
      body.useAccount = true;
      body.accountGeneration = job.accountGeneration;
    } else if (job.cookieBrowser) body.cookieBrowser = job.cookieBrowser;
    return body;
  }

  function throwIfImportCancelled(job) {
    if (job.cancelRequested) {
      const error = new Error(t('import.stage.cancelled'));
      error.code = 'IMPORT_CANCELLED';
      throw error;
    }
  }

  async function chooseImportAuth(job, error) {
    throwIfImportCancelled(job);
    const confirmation = new AbortController();
    job.cookieConfirmController = confirmation;
    try {
      return await requestBrowserCookieRetry(confirmation.signal, false, error);
    } finally {
      job.cookieConfirmController = null;
    }
  }

  async function authorizeImportRetry(job, error) {
    if (error?.code !== 'YOUTUBE_AUTH_REQUIRED' || (!error.browserCookieFallback && !error.accountFallback) ||
        job.isBatch || job.twitchRequestId || job.requestedBy || job.cookieBrowser || job.useAccount) return false;
    const choice = await chooseImportAuth(job, error);
    throwIfImportCancelled(job);
    if (!choice) return false;
    job.useAccount = choice.useAccount === true;
    job.accountGeneration = choice.accountGeneration;
    job.cookieBrowser = job.useAccount ? '' : choice;
    job.assessment = null;
    updateJob(job, {
      status: 'active',
      stage: job.useAccount ? t('youtubeAuth.retrying') : '正在使用瀏覽器登入狀態重試',
      messageKey: job.useAccount ? 'youtubeAuth.retrying' : 'import.stage.browserCookieRetry',
      messageVars: {},
    });
    throwIfImportCancelled(job);
    return true;
  }

  function accountFailure(job, data) {
    if (data.code === 'YOUTUBE_RATE_LIMITED') return t('missingAudio.failure.rateLimited');
    if (data.code === 'YOUTUBE_COOKIES_UNAVAILABLE') return t('youtubeAuth.browserFailed');
    if (!job.useAccount && !job.cookieBrowser) return '';
    if (data.code === 'YOUTUBE_ACCOUNT_REQUIRED') return t('youtubeAuth.expired');
    if (data.code === 'YOUTUBE_AUTH_REQUIRED') return t('youtubeAuth.denied');
    return '';
  }

  async function inspectWithAuthFallback(job) {
    try {
      return await inspectImport(job);
    } catch (error) {
      if (!(await authorizeImportRetry(job, error))) throw error;
      throwIfImportCancelled(job);
      return inspectImport(job);
    }
  }

  async function inspectImport(job) {
    if (job.assessment) return job.assessment;
    updateJob(job, { stage: '正在檢查影片', messageKey: 'import.stage.inspectDetails' });
    throwIfImportCancelled(job);
    const allowLibraryHit = !job.restoreTrackId && !job.replaceTrackId && !job.isBatch && !job.twitchRequestId
      && !job.requestedBy && !job.useAccount && !job.cookieBrowser;
    const response = await PinAuth.fetchWithPin('/api/youtube/inspect', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(youtubeRequestBody(job, allowLibraryHit ? { allowLibraryHit: true, autoSeparate: job.autoSeparate } : {})),
    });
    const data = await response.json();
    if (response.ok && data.success && data.assessment) {
      if (allowLibraryHit && data.cachedTrack && !data.assessment.warning) {
        job.localImport = { response, track: data.cachedTrack, separationReady: data.separationReady === true };
      }
      return data.assessment;
    }
    if (data.code === 'IMPORT_CANCELLED') {
      const cancelled = new Error(data.error || t('import.stage.cancelled'));
      cancelled.code = 'IMPORT_CANCELLED';
      throw cancelled;
    }
    if (job.useAccount || job.cookieBrowser || data.code === 'YOUTUBE_RATE_LIMITED') {
      const reason = accountFailure(job, data) || [data.error, data.recovery].filter(Boolean).map(tr).join(' ');
      throw Object.assign(new Error(reason || t('import.error.unknown')), { code: data.code || 'IMPORT_FAILED' });
    }
    if (data.code === 'YOUTUBE_AUTH_REQUIRED') {
      const auth = new Error([data.error, data.recovery].filter(Boolean).map(tr).join(' '));
      auth.code = 'YOUTUBE_AUTH_REQUIRED';
      auth.retryable = data.retryable !== false;
      auth.browserCookieFallback = data.browserCookieFallback === true;
      auth.accountFallback = data.accountFallback === true;
      throw auth;
    }
    // 「根本抓不到 metadata」（私人/下架/地區限制，yt-dlp 全部策略＋oEmbed 都失敗）是純技術性
    // 失敗，不是需要使用者判斷的內容風險。批次匯入（播放清單）沒有人一直盯著看，跳確認視窗
    // 會讓整條佇列卡在這支壞影片前面，後面幾十~幾百首都不會處理（實測回報：一支影片抓不到
    // 資料，300 首的匯入卡住 6 分鐘沒有任何進度）。批次時直接當這首失敗、跳到下一首；
    // 單首匯入（使用者就在螢幕前）才維持原本「問一下要不要仍然嘗試下載」的行為。
    if (job.isBatch) {
      const unreachable = new Error(t('import.assessment.unavailableWithReason', { message: data.error || t('import.assessment.unknownReason') }));
      unreachable.code = 'IMPORT_METADATA_UNAVAILABLE';
      unreachable.retryable = false;
      throw unreachable;
    }
    return {
      warning: true,
      warningTypes: ['metadata-unavailable'],
      warnings: [t('import.assessment.unavailableWithReason', { message: data.error || t('import.assessment.unknownReason') })],
      title: job.label,
      author: '', duration: 0, thumbnail: '',
    };
  }

  function jobLabelParts(url, source) {
    try {
      const id = new URL(url).searchParams.get('v') || url.split('/').filter(Boolean).pop();
      return { key: 'import.job.defaultLabel', vars: { source: source || t('import.job.defaultSource'), id: id || t('import.job.unresolvedLink') } };
    } catch (_) {
      return { key: 'import.job.defaultLabel', vars: { source: source || t('import.job.defaultSource'), id: t('import.job.unresolvedLink') } };
    }
  }

  function displayJobSource(job) {
    if (job.sourceKey) return t(job.sourceKey, formatImportVars(job.sourceVars));
    return job.source || t('import.job.defaultSource');
  }

  function displayJobLabel(job) {
    if (job.label) return job.label;
    if (job.labelKey) return t(job.labelKey, formatImportVars(job.labelVars));
    const fallback = jobLabelParts(job.url, displayJobSource(job));
    return t(fallback.key, fallback.vars);
  }

  function displayJobState(job, queueIndex) {
    if (job.status === 'queued') return t('import.job.queued', { position: formatNumber(queueIndex + 1) });
    if (job.cancelSeparationPreparation) return t('import.separation.starting');
    if (job.progressStage) return progressStatus(job.progressStage, job.percent, job.progressError);
    if (job.postActionKey) return t(job.postActionKey, formatImportVars(job.postActionVars));
    if (job.completedPlacement) return t('import.job.completed', { placement: t(job.completedPlacement), title: job.completedTitle || '' });
    if (job.errorMessage) return t('import.error.importFailed', { message: job.errorMessage });
    if (job.messageKey) return t(job.messageKey, job.messageVars);
    if (job.message) return job.message;
    if (job.stage) return localizedStage(job.stage);
    return localizedStage(job.status);
  }

  function renderWorkCenter() {
    if (!workCenter || !workCenterList) return;
    // 已完成的歌已經在播放清單裡，不必再列；只剩已完成的工作時整塊收起
    workCenter.hidden = !ytImportJobs.some((job) => job.status !== 'completed');
    workCenterList.textContent = '';
    const pending = ytImportQueue.filter((job) => job.status === 'queued');
    const visible = ytImportJobs.slice(0, 20);
    // 大歌單是逐首處理：更新的排隊項目不能把正在進行的工作和取消鍵擠出清單。
    if (activeImportJob && ['active', 'cancelling', 'placing', 'separating'].includes(activeImportJob.status)
        && !visible.includes(activeImportJob) && ytImportJobs.includes(activeImportJob)) {
      visible.pop();
      visible.unshift(activeImportJob);
    }
    for (const job of visible) {
      const row = document.createElement('div');
      row.className = 'work-item';
      row.dataset.jobId = job.id;
      row.dataset.status = job.status;
      const title = document.createElement('div');
      title.className = 'work-item-title';
      title.textContent = displayJobLabel(job);
      title.title = job.url;
      const stateEl = document.createElement('div');
      stateEl.className = 'work-item-state';
      stateEl.dataset.state = job.status;
      const queueIndex = pending.indexOf(job);
      stateEl.textContent = displayJobState(job, queueIndex);
      const retryInTwitch = job.twitchRequestId && (job.status === 'failed' || job.status === 'cancelled');
      if (retryInTwitch) {
        stateEl.textContent = `${t('twitch.request.retryFromPanel')} · ${stateEl.textContent}`;
        stateEl.title = stateEl.textContent;
      }
      const actions = document.createElement('div');
      actions.className = 'work-item-actions';
      if (job.status === 'queued' || job.status === 'active' || job.status === 'cancelling') {
        const cancel = document.createElement('button');
        cancel.type = 'button'; cancel.className = 'btn btn-sm btn-ghost'; cancel.dataset.workAction = 'cancel';
        cancel.textContent = job.status === 'cancelling' ? t('import.job.cancelling') : t('import.job.cancel');
        cancel.disabled = job.status === 'cancelling';
        actions.appendChild(cancel);
      } else if (job.status === 'separating' && job.separationTrackId != null) {
        // 分離是匯入後的可選後處理；歌已經進清單了，這個取消只停分離、不影響匯入結果。
        const cancelSep = document.createElement('button');
        cancelSep.type = 'button'; cancelSep.className = 'btn btn-sm btn-ghost';
        cancelSep.dataset.workAction = 'cancel-separation';
        cancelSep.textContent = t('import.job.cancel');
        actions.appendChild(cancelSep);
      } else if (!retryInTwitch && (job.status === 'failed' || job.status === 'cancelled')) {
        const retry = document.createElement('button');
        retry.type = 'button'; retry.className = 'btn btn-sm btn-ghost'; retry.dataset.workAction = 'retry'; retry.textContent = t('import.job.retry');
        actions.appendChild(retry);
      }
      row.append(title, stateEl, actions);
      if ((job.status === 'active' || job.status === 'separating') && Number.isFinite(job.percent)) {
        const progress = document.createElement('div');
        progress.className = 'work-item-progress';
        const fill = document.createElement('span');
        fill.style.setProperty('--work-progress', `${Math.max(0, Math.min(100, job.percent))}%`);
        progress.appendChild(fill); row.appendChild(progress);
      }
      workCenterList.appendChild(row);
    }
  }

  function updateJob(job, partial) {
    const next = { ...partial };
    if ((Object.prototype.hasOwnProperty.call(next, 'stage') || Object.prototype.hasOwnProperty.call(next, 'messageKey'))
      && !Object.prototype.hasOwnProperty.call(next, 'progressStage')) next.progressStage = '';
    Object.assign(job, next, { updatedAt: Date.now() });
    // 音檔遺失補回（silentFailure）的失敗／取消由那首歌自己那一列顯示原因與「再試一次」；
    // 這裡再留一張通用失敗卡會出現兩套說法，而且補回成功後那張卡還留著（2026-11-28 實測）。
    if (job.silentFailure && ['cancelled', 'failed'].includes(job.status)) {
      const index = ytImportJobs.indexOf(job);
      if (index >= 0) ytImportJobs.splice(index, 1);
    }
    if (['completed', 'cancelled', 'failed'].includes(job.status)) pruneTerminalImportJobs();
    renderWorkCenter();
    if (typeof job.onUpdate === 'function') { try { job.onUpdate(job); } catch (_) { /* 呼叫端 UI 錯誤不影響匯入 */ } }
  }

  function pruneTerminalImportJobs() {
    let retained = 0;
    // 新工作永遠插在開頭；由新到舊掃描可保留最近完成的終態工作，同時不碰 queued/active。
    for (let i = 0; i < ytImportJobs.length; i++) {
      if (!['completed', 'cancelled', 'failed'].includes(ytImportJobs[i].status)) continue;
      retained++;
      if (retained > MAX_RETAINED_TERMINAL_IMPORT_JOBS) {
        ytImportJobs.splice(i, 1);
        i--;
      }
    }
  }

  function cancelQueuedJob(job) {
    const index = ytImportQueue.indexOf(job);
    if (index < 0) return false;
    ytImportQueue.splice(index, 1);
    const error = new Error('匯入已取消'); error.code = 'IMPORT_CANCELLED';
    updateJob(job, { status: 'cancelled', stage: '已取消', messageKey: 'import.job.cancelledBeforeStart' });
    job.reject(error);
    return true;
  }

  async function cancelImportJob(job) {
    if (job.status === 'queued') { cancelQueuedJob(job); return; }
    if (job !== activeImportJob || !job.requestId || job.status === 'placing' || job.status === 'separating') return;
    if (job.cancelSeparationPreparation) {
      job.cancelSeparationPreparation();
      return;
    }
    job.cancelRequested = true;
    const confirmation = job.riskConfirmController || job.duplicateConfirmController || job.cookieConfirmController;
    if (confirmation) {
      confirmation.abort();
      return;
    }
    if (job.audioSetupController) {
      job.audioSetupController.abort();
      return;
    }
    const requestId = job.requestId;
    const stillCancelling = () => activeImportJob === job && job.requestId === requestId && job.status === 'cancelling';
    updateJob(job, { status: 'cancelling', messageKey: 'import.job.stopping' });
    try {
      const response = await PinAuth.fetchWithPin('/api/youtube/cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId }),
      });
      const result = await response.json();
      if (!response.ok && stillCancelling()) {
        updateJob(job, result.message
          ? { status: 'active', message: result.message, messageKey: '' }
          : { status: 'active', messageKey: 'import.job.cannotCancel' });
      }
    } catch (error) {
      // The import may have completed or moved to a new stage while the cancel response was pending.
      if (!stillCancelling()) return;
      updateJob(job, { status: 'active', messageKey: 'import.job.cancelFailed', messageVars: { message: error.message } });
    }
  }

  workCenterList?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-work-action]');
    const row = button?.closest('[data-job-id]');
    const job = row && ytImportJobs.find((item) => item.id === row.dataset.jobId);
    if (!button || !job) return;
    if (button.dataset.workAction === 'cancel') cancelImportJob(job);
    if (button.dataset.workAction === 'cancel-separation' && job.separationTrackId != null) {
      button.disabled = true;
      window.AiSeparation?.cancel(job.separationTrackId);
    }
    if (button.dataset.workAction === 'retry' && !job.twitchRequestId) {
      // Retain the destination callback, and retry only placement if audio already arrived.
      if (job.onLibraryImported) ytImportJobs.splice(ytImportJobs.indexOf(job), 1);
      queueYouTubeImport(job.url, {
        source: job.source,
        sourceKey: job.sourceKey,
        sourceVars: job.sourceVars,
        requestedBy: job.requestedBy,
        placement: job.placement,
        label: job.label,
        labelKey: job.labelKey,
        labelVars: job.labelVars,
        autoSeparate: job.autoSeparate,
        autoSync: job.autoSync,
        practice: job.practice,
        restoreTrackId: job.restoreTrackId,
        skipPlaylistInsert: job.skipPlaylistInsert,
        onLibraryImported: job.onLibraryImported,
        libraryImportedTrack: job.libraryImportedTrack,
        retryOf: !job.skipPlaylistInsert && job.target !== 'player' ? job : null,
      }).catch(() => {});
    }
  });
  workCenterClear?.addEventListener('click', () => {
    for (let i = ytImportJobs.length - 1; i >= 0; i--) {
      if (['completed', 'cancelled', 'failed'].includes(ytImportJobs[i].status)) ytImportJobs.splice(i, 1);
    }
    renderWorkCenter();
  });

  SocketClient.on('youtube:progress', (data) => {
    if (!data || !activeRequestIds.has(data.requestId)) return;
    const stage = data.stage || '處理中';
    const error = stage === '失敗' ? data.error || '' : '';
    setYtProgressStage(stage, data.percent, error, stage === '已完成', stage !== '已完成' && stage !== '失敗');
    if (activeImportJob?.requestId === data.requestId) {
      updateJob(activeImportJob, { stage, progressStage: stage, progressError: error, percent: data.percent, messageKey: '' });
    }
  });

  function separationStartError(data) {
    if (data?.error === 'AI_RUNTIME_NOT_READY') return tr('AI 分離元件尚未安裝，請先到「設定」下載');
    if (data?.error === 'ALREADY_PROCESSING') return tr('這首歌已經在分離中');
    if (data?.error === 'WEBGPU_ENGINE_OFFLINE') return tr('WebGPU 分離引擎離線，請確認桌面版已啟動');
    if (data?.error === 'WEBGPU_ENGINE_BUSY') return tr('WebGPU 分離引擎正在跑另一首歌，請稍後再試');
    if (data?.error === 'WEBGPU_MODEL_NOT_READY') return tr('WebGPU 分離模型尚未下載，請先到「設定」下載');
    return tr(data?.error || t('import.error.serverUnconfirmed'));
  }

  async function separateImportedTrack(job, track) {
    const cancelledError = () => Object.assign(new Error(t('import.separation.cancelled')), { code: 'SEPARATION_CANCELLED' });
    const readiness = window.AiSeparation.ensureReady();
    // The song is already in the queue. Cancel only this caller's wait, not the
    // shared readiness check or install prompt, and don't cancel the finished download.
    const cancelled = new Promise((_, reject) => {
      job.cancelSeparationPreparation = () => reject(cancelledError());
    });
    let ready;
    try {
      updateJob(job, { stage: '', percent: 0 });
      ready = await Promise.race([readiness, cancelled]);
    } finally {
      job.cancelSeparationPreparation = null;
    }
    if (!ready) {
      throw new Error(window.AiSeparation.installingText?.() || t('import.separation.notEnabled'));
    }
    updateJob(job, {
      status: 'separating', stage: '', percent: 0, separationTrackId: track.id,
      postActionKey: 'import.separation.starting', postActionVars: {},
    });
    let finished = false;
    let accepted = false;
    let acceptedJobId = null;
    const earlyTerminals = new Map();
    let connectionEpoch = 0;
    let needRecovery = !SocketClient.connected();
    let checkingEpoch = -1;
    let timer = null;
    let resolveCompletion;
    let rejectCompletion;
    const completion = new Promise((resolve, reject) => {
      resolveCompletion = resolve;
      rejectCompletion = reject;
    });
    // Timeout or progress can settle completion while the HTTP request is still pending.
    completion.catch(() => {});
    const onProgress = (data) => {
      if (!data || String(data.trackId) !== String(track.id) || finished) return;
      const progressJobId = data.jobId ? String(data.jobId) : null;
      if (acceptedJobId && progressJobId && progressJobId !== acceptedJobId) return;
      if (!accepted && ['done', 'error', 'cancelled'].includes(data.stage)) {
        // The previous separation of this same song can finish before our POST returns.
        // Keep the first terminal per identity until the response confirms which job we started.
        if (!earlyTerminals.has(progressJobId)) earlyTerminals.set(progressJobId, data);
        return;
      }
      if (data.stage === 'done') {
        finished = true;
        resolveCompletion();
        return;
      }
      if (data.stage === 'error') {
        finished = true;
        const message = data.error === 'ENGINE_INTERRUPTED'
          ? t('aiJob.engineInterrupted')
          : data.errorMessage || data.error || t('import.separation.unknownFailure');
        rejectCompletion(new Error(message));
        return;
      }
      if (data.stage === 'cancelled') {
        // 使用者取消了分離——歌曲本身已經匯入成功，不當成匯入失敗。
        finished = true;
        rejectCompletion(cancelledError());
        return;
      }
      if (data.stage === 'queued') {
        updateJob(job, {
          status: 'separating', percent: 0,
          postActionKey: 'import.separation.queued',
          postActionVars: { position: data.queuePosition || 1 },
        });
        return;
      }
      const percent = Number.isFinite(data.percent) ? data.percent : 0;
      updateJob(job, {
        status: 'separating', percent,
        postActionKey: 'import.separation.state',
        postActionVars: {
          state: window.AiSeparation.label(data),
          percent: Number.isFinite(data.percent) ? `${formatNumber(Math.round(percent))}%` : '',
        },
      });
    };
    async function checkAfterReconnect() {
      if (!accepted || finished || !needRecovery || !SocketClient.connected() || checkingEpoch === connectionEpoch) return;
      const epoch = connectionEpoch;
      checkingEpoch = epoch;
      let active = null;
      try {
        const response = await fetch('/api/ai-separation/bundle-status', {
          cache: 'no-store', signal: AbortSignal.timeout(8000),
        });
        const snapshot = response.ok ? await response.json() : null;
        if (Array.isArray(snapshot?.jobs)) {
          active = snapshot.jobs.find(entry => entry && String(entry.trackId) === String(track.id) &&
            (!acceptedJobId || String(entry.jobId) === acceptedJobId));
        }
      } catch {
        // The track already imported. A failed lookup is not a separation failure.
      }
      if (finished || epoch !== connectionEpoch || !SocketClient.connected()) return;
      needRecovery = false;
      if (active) return; // The live listener remains attached for this job's actual result.
      finished = true;
      const unknown = new Error(t('import.separation.reconnectUnconfirmed'));
      unknown.code = 'SEPARATION_RECONNECT_UNCONFIRMED';
      rejectCompletion(unknown);
    }
    function onConnectionChange(connected) {
      if (!connected) {
        connectionEpoch += 1;
        needRecovery = true;
        return;
      }
      void checkAfterReconnect();
    }
    const unsubscribe = window.AiSeparation.subscribe(onProgress, { replay: false });
    SocketClient.on('connection-change', onConnectionChange);
    timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      rejectCompletion(new Error(t('import.separation.timeout')));
    }, 2 * 60 * 60 * 1000);
    try {
      const response = await PinAuth.fetchWithPin(`/api/library/${encodeURIComponent(track.id)}/separate`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        finished = true;
        throw new Error(separationStartError(data));
      }
      accepted = true;
      acceptedJobId = data.jobId == null ? null : String(data.jobId);
      for (const [jobId, result] of earlyTerminals) {
        // A queued ACK or legacy terminal may have no identity. Keep first-terminal behavior there.
        if (acceptedJobId && jobId && jobId !== acceptedJobId) continue;
        onProgress(result);
        break;
      }
      earlyTerminals.clear();
      void checkAfterReconnect();
      await completion;
    } finally {
      finished = true;
      earlyTerminals.clear();
      if (timer) clearTimeout(timer);
      unsubscribe();
      SocketClient.off('connection-change', onConnectionChange);
    }
  }

  function queueYouTubeImport(url, options = {}, paintEnqueue = true) {
    return new Promise((resolve, reject) => {
      const job = {
        id: `work-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url,
        source: options.source || 'YouTube',
        sourceKey: options.sourceKey || (!options.source ? 'import.job.defaultSource' : ''),
        sourceVars: options.sourceVars || {},
        requestedBy: options.requestedBy || null,
        twitchRequestId: options.twitchRequestId || null,
        label: options.label || '',
        labelKey: options.labelKey || '',
        labelVars: options.labelVars || {},
        replaceTrackId: options.replaceTrackId || null,
        restoreTrackId: options.restoreTrackId || null,
        onUpdate: typeof options.onUpdate === 'function' ? options.onUpdate : null,
        silentFailure: options.silentFailure === true,
        // Twitch retries must stay with the original request (placement and settlement).
        twitchRequestId: options.twitchRequestId || null,
        placement: options.placement === 'next' ? 'next' : 'end',
        assessment: options.assessment || null,
        autoSeparate: options.autoSeparate === true,
        // 匯入後自動對時要靠分離出的人聲，所以只跟著「製作伴奏」一起成立
        autoSync: options.autoSeparate === true && options.autoSync === true,
        // 練唱音高同樣要靠分離出的人聲；沒指定時跟著「匯入後」偏好（每個匯入入口都一致）
        practice: options.autoSeparate === true
          && (options.practice !== undefined ? options.practice === true : !!globalThis.ImportPrefs?.get().practice),
        isBatch: options.isBatch === true,
        skipPlaylistInsert: options.skipPlaylistInsert === true,
        onLibraryImported: options.skipPlaylistInsert === true && typeof options.onLibraryImported === 'function' ? options.onLibraryImported : null,
        libraryImportedTrack: options.libraryImportedTrack || null,
        // 播放模式：下載到播放暫存（不進歌曲庫、不進播放清單），一樣排在這條單工佇列裡。
        target: options.target === 'player' ? 'player' : 'library',
        playerKey: options.target === 'player' ? String(options.playerKey || '') : '',
        cookieBrowser: '', useAccount: false,
        status: 'queued', stage: '等待中', percent: 0, resolve, reject, createdAt: Date.now(),
      };
      if (job.twitchRequestId) {
        // Retrying from the source replaces that request's old failed card, not another
        // viewer's separate request for the same YouTube URL.
        const previous = ytImportJobs.findIndex((item) => item.twitchRequestId === job.twitchRequestId
          && (item.status === 'failed' || item.status === 'cancelled'));
        if (previous >= 0) ytImportJobs.splice(previous, 1);
      }
      ytImportQueue.push(job);
      ytImportJobs.unshift(job);
      // Generic Retry replaces only the explicitly selected attempt, not a
      // separate import of the same URL or a different destination.
      const retryOf = options.retryOf;
      if (retryOf && (retryOf.status === 'failed' || retryOf.status === 'cancelled')) {
        const previous = ytImportJobs.indexOf(retryOf);
        if (previous >= 0) ytImportJobs.splice(previous, 1);
      }
      // 呼叫端（音檔遺失補回）可以用 AbortSignal 取消：排隊中直接移除，進行中走跟按鈕一樣的取消。
      if (options.signal) {
        if (options.signal.aborted) { setTimeout(() => cancelImportJob(job), 0); }
        else options.signal.addEventListener('abort', () => cancelImportJob(job), { once: true });
      }
      // A playlist scan enqueues its rows in one synchronous loop. Keep its
      // first paint and final totals without rebuilding the same UI in between.
      if (paintEnqueue) {
        renderWorkCenter();
        if (ytImportActive) updateYtQueueProgress();
      }
      if (!ytImportActive) drainYtImportQueue();
    });
  }

  function updateYtQueueProgress() {
    const total = ytImportDoneCount + ytImportQueue.length + (ytImportActive ? 1 : 0);
    const nth = ytImportDoneCount + 1;
    setYtProgressQueue(nth, total, false, true);
  }

  async function finishLibraryOnlyImport(job, track) {
    let completedPlacement = 'import.placement.added';
    if (job.onLibraryImported) {
      job.libraryImportedTrack = track;
      activeRequestIds.delete(job.requestId);
      updateJob(job, { status: 'placing', messageKey: 'bgm.importAdding' });
      completedPlacement = await job.onLibraryImported(track);
      job.libraryImportedTrack = null;
    }
    updateJob(job, {
      status: 'completed', stage: '已完成', completedPlacement,
      completedTitle: track.title, percent: 100, messageKey: '', errorMessage: '',
    });
    job.resolve(track);
  }

  async function drainYtImportQueue() {
    ytImportActive = true;
    ytImportDoneCount = 0;
    let ok = 0, fail = 0;
    let audioSetupDeclined = false;
    while (ytImportQueue.length) {
      const job = ytImportQueue.shift();
      const requestId = `yt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      activeImportJob = job;
      updateJob(job, { status: 'active', requestId, stage: '準備匯入', messageKey: 'import.stage.preparing', percent: 0, errorMessage: '', completedPlacement: '' });
      updateYtQueueProgress();
      try {
        if (job.target === 'player') {
          await runPlayerCacheJob(job, requestId);
          ok++;
          ytImportDoneCount++;
          renderWorkCenter();
          continue;
        }
        if (job.onLibraryImported && job.libraryImportedTrack) {
          await finishLibraryOnlyImport(job, job.libraryImportedTrack);
          ok++;
          ytImportDoneCount++;
          continue;
        }
        const assessment = await inspectWithAuthFallback(job);
        const localImport = job.localImport;
        delete job.localImport;
        throwIfImportCancelled(job);
        let allowed;
        if (assessment?.warning && !riskWarningsDisabled()) {
          // 後續批次項目仍檢查影片，但既然這輪無法下載，就不再要求確認風險。
          if (job.isBatch && audioSetupDeclined && window.AudioComponentSetup) {
            const skipped = new Error(t('audioSetup.importSkipped'));
            skipped.code = 'IMPORT_SKIPPED';
            throw skipped;
          }
          const confirmation = new AbortController();
          job.riskConfirmController = confirmation;
          try {
            updateJob(job, { stage: '等待使用者確認', messageKey: 'import.stage.needsAssessment' });
            allowed = await confirmRiskAssessment(assessment, confirmation.signal);
          } finally {
            job.riskConfirmController = null;
          }
        } else {
          allowed = await confirmRiskAssessment(assessment);
        }
        throwIfImportCancelled(job);
        if (!allowed) {
          const skipped = new Error(t('import.stage.skipped')); skipped.code = 'IMPORT_SKIPPED'; throw skipped;
        }
        if (!localImport && window.AudioComponentSetup) {
          updateJob(job, { stage: '準備音訊處理元件', messageKey: 'audioSetup.title' });
          job.audioSetupController = new AbortController();
          let audioReady = false;
          try {
            audioReady = !audioSetupDeclined && await window.AudioComponentSetup.ensureReady({
              signal: job.audioSetupController.signal,
            });
          } finally {
            job.audioSetupController = null;
          }
          if (!audioReady || job.cancelRequested) {
            audioSetupDeclined = !job.cancelRequested;
            const skipped = new Error(t('audioSetup.importSkipped'));
            skipped.code = job.cancelRequested ? 'IMPORT_CANCELLED' : 'IMPORT_SKIPPED';
            throw skipped;
          }
        }
        let res, data;
        if (localImport) {
          res = localImport.response;
          data = { success: true, track: localImport.track };
        } else {
          updateJob(job, { status: 'active', stage: '準備下載', messageKey: 'import.stage.checkPassed' });
          throwIfImportCancelled(job);
          // 使用者已確認這次匯入，也勾了製作伴奏。用下載時間準備引擎，不等探測結果。
          if (job.autoSeparate && !job.skipPlaylistInsert) void window.AiSeparation?.warmUpForImport?.();
          activeRequestIds.add(requestId);
          res = await PinAuth.fetchWithPin('/api/youtube', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(youtubeRequestBody(job)),
          });
          data = await res.json();
          if (!res.ok && data?.code === 'YOUTUBE_AUTH_REQUIRED' && await authorizeImportRetry(job, data)) {
            throwIfImportCancelled(job);
            res = await PinAuth.fetchWithPin('/api/youtube', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(youtubeRequestBody(job)),
            });
            data = await res.json();
          }
        }
        // 落地前去重：伺服器發現「歌手+歌名」跟既有一首歌相符（不同 YouTube 上傳的同一首歌）。
        // 批次匯入時伺服器直接沿用既有版本，不會走到這裡；只有單首匯入才需要問使用者
        // 「取代」還是「略過」——批次沒有人一直盯著，跳確認視窗會卡住整條佇列（同一個教訓
        // 在 metadata-unavailable 那次已經踩過）。
        if (!job.isBatch && data && data.code === 'DUPLICATE_SONG') {
          throwIfImportCancelled(job);
          const existing = data.existing || {};
          const label = existing.artist ? `${existing.artist} - ${existing.title}` : (existing.title || job.label || job.url);
          let replace = false;
          if (window.PanelConfirm) {
            const controller = new AbortController();
            job.duplicateConfirmController = controller;
            try {
              replace = await window.PanelConfirm.request({
                title: t('import.duplicate.title'),
                summary: t('import.duplicate.summary', { label }),
                impact: t('import.duplicate.impact'),
                confirmLabel: t('import.duplicate.replace'),
                tone: 'neutral',
                signal: controller.signal,
              });
            } finally {
              job.duplicateConfirmController = null;
            }
          }
          throwIfImportCancelled(job);
          if (!replace) {
            const skipped = new Error(t('import.stage.skipped')); skipped.code = 'IMPORT_SKIPPED'; throw skipped;
          }
          res = await PinAuth.fetchWithPin('/api/youtube', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(youtubeRequestBody(job, { forceReplace: true })),
          });
          data = await res.json();
        }
        // BGM 匯入：只要下載進媒體庫、不進目前播放清單／不自動載入待命——BGM 是旁路
        // 待機清單，跟正在唱的歌完全分開（鐵則：不可污染 playState.playlist）。
        if (res.ok && data.success && data.track && job.skipPlaylistInsert) {
          await finishLibraryOnlyImport(job, data.track);
          ok++;
        } else if (res.ok && data.success && data.track) {
          let placement = null;
          if (job.requestedBy) data.track.requestedBy = { name: job.requestedBy };
          const replaceIndex = job.replaceTrackId ? state.playlist.findIndex((track) => track.id === job.replaceTrackId) : -1;
          if (replaceIndex >= 0) {
            const previous = state.playlist[replaceIndex];
            data.track = {
              ...data.track,
              ...previous,
              filename: data.track.filename,
              duration: data.track.duration || previous.duration,
              cover: data.track.cover || previous.cover,
            };
            state.playlist.splice(replaceIndex, 1, data.track);
            SocketClient.sendWithCallback('playlist:update', state.playlist, (result) => {
              if (!result?.ok) AppShared.showToast(t('import.error.playlistUpdateFailed', { message: result?.error || t('import.error.serverUnconfirmed') }), 'error');
            });
            AppShared.renderPlaylist();
            if (state.currentTrackIndex === -1 && !AppShared.isPlaying?.()) AppShared.playTrack(replaceIndex, false);
          } else {
            // 等清單廣播和 ACK 給出正式 entryId 才待命，否則 state:sync 會把同首音檔載入兩次。
            const next = job.placement === 'next';
            let payload = next ? data.track : [data.track];
            if (job.twitchRequestId) {
              payload = next
                ? { track: data.track, twitchRequestId: job.twitchRequestId }
                : { tracks: [data.track], twitchRequestId: job.twitchRequestId };
            }
            placement = await new Promise((resolve) => SocketClient.sendWithCallback(
              next ? 'playlist:insert-next' : 'playlist:add', payload, resolve,
              { reportTransportError: false, notifyIfDisconnectedAfterSend: true }
            ));
            const row = next || job.twitchRequestId ? placement?.track : placement?.tracks?.[0];
            // 舊版插播 ACK 只有位置，視為已加入，但不能拿舊索引選歌。
            const legacyNext = next && !job.twitchRequestId && !row;
            if (!placement?.ok || (!legacyNext && (!row?.entryId || row.id !== data.track.id))) {
              const error = new Error(placement?.error ? tr(placement.error) : t('import.error.serverUnconfirmed'));
              const fallback = placement?.ok === false ? 'PLAYLIST_INSERT_FAILED' : 'PLAYLIST_INSERT_UNCONFIRMED';
              error.code = job.twitchRequestId ? fallback : placement?.code || fallback;
              throw error;
            }
            if (!next && !job.twitchRequestId) placement = { ...placement, track: row };
          }
          if (state.currentTrackIndex === -1 && placement?.ok && !placement.replayed && !AppShared.isPlaying?.()) {
            // The insert index describes the server's earlier snapshot. A later push
            // may reorder or remove that row before this acknowledgement arrives.
            const inserted = placement.track;
            if (typeof inserted?.entryId === 'string' && inserted.entryId) {
              const liveIndex = state.playlist.findIndex(track => track?.entryId === inserted.entryId
                && track.id === inserted.id);
              if (liveIndex >= 0) AppShared.playTrack(liveIndex, false);
            }
          }
          const placementKey = job.placement === 'next'
            ? (placement?.placement === 'next' ? 'import.placement.next' : 'import.placement.endBecauseIdle')
            : 'import.placement.added';
          if (job.autoSeparate) {
            try {
              // 僅伺服器剛核對過的兩軌可略過製作。對時和練唱仍依照這次匯入的選擇執行。
              if (!localImport?.separationReady) await separateImportedTrack(job, data.track);
              // 練唱音軌照歌詞時間切音符，勾了練唱就一定先對時
              if ((job.autoSync || job.practice) && window.AutoSync) {
                updateJob(job, { postActionKey: 'import.autoSync.running', postActionVars: {} });
                await window.AutoSync.syncTrack(data.track.id);
              }
              // 練唱音高放在對時之後：音符是照歌詞時間切的，先對好時間才不會一做完就過期
              if (job.practice && window.PracticePrep) {
                updateJob(job, { postActionKey: 'import.practice.running', postActionVars: {} });
                try {
                  await window.PracticePrep.prepare(data.track.id);
                } catch (practiceError) {
                  const key = window.PracticePrep?.failureKey?.(practiceError) || 'import.practice.result.incomplete';
                  AppShared.showToast(t(key), 'warning');
                }
              }
              updateJob(job, {
                status: 'completed', stage: '已完成', completedPlacement: placementKey,
                completedTitle: data.track.title, percent: 100, messageKey: '', errorMessage: '',
                postActionKey: 'import.separation.completed', postActionVars: { title: data.track.title },
              });
            } catch (separationError) {
              const cancelled = separationError.code === 'SEPARATION_CANCELLED';
              const unconfirmed = separationError.code === 'SEPARATION_RECONNECT_UNCONFIRMED';
              const noteKey = cancelled ? 'import.separation.cancelled'
                : unconfirmed ? 'import.separation.reconnectUnconfirmed' : 'import.separation.failedAfterImport';
              const noteVars = cancelled || unconfirmed ? {} : { message: separationError.message };
              if (!cancelled) AppShared.showToast(t(noteKey, noteVars), 'warning');
              updateJob(job, {
                status: 'completed', stage: '已完成', completedPlacement: placementKey,
                completedTitle: data.track.title, percent: 100, messageKey: '', errorMessage: '',
                postActionKey: noteKey,
                postActionVars: noteVars,
              });
            }
          } else {
            updateJob(job, {
              status: 'completed', stage: '已完成', completedPlacement: placementKey,
              completedTitle: data.track.title, percent: 100, messageKey: '', errorMessage: '',
            });
          }
          ok++;
          job.resolve(job.twitchRequestId && placement?.ok
            ? { ...data.track, entryId: placement.track.entryId, twitchPlacement: placement.placement, twitchInsertAt: placement.insertAt }
            : data.track);
        } else {
          const errorMsg = data.error ? tr(data.error) : t('import.error.unknown');
          const recovery = data.recovery ? ` ${tr(data.recovery)}` : '';
          const error = new Error(accountFailure(job, data) || errorMsg + recovery);
          error.code = data.code || 'IMPORT_FAILED';
          error.retryable = data.retryable !== false;
          if (data.details) error.details = String(data.details);
          notifyFfmpegInvalidated(error.code);
          if (!job.silentFailure) AppShared.showToast(t('import.error.importFailed', { message: error.message }), error.code === 'IMPORT_CANCELLED' ? 'info' : 'error');
          fail++;
          updateJob(job, {
            status: error.code === 'IMPORT_CANCELLED' ? 'cancelled' : 'failed',
            stage: error.code === 'IMPORT_CANCELLED' ? '已取消' : '失敗', messageKey: '', message: '', errorMessage: error.code === 'IMPORT_CANCELLED' ? '' : error.message, errorCode: error.code,
          });
          job.reject(error);
        }
      } catch (err) {
        const intentionallyStopped = err.code === 'IMPORT_CANCELLED' || err.code === 'IMPORT_SKIPPED';
        notifyFfmpegInvalidated(err.code);
        const twitchPlacementFailure = job.twitchRequestId && (err.code === 'PLAYLIST_INSERT_FAILED' || err.code === 'PLAYLIST_INSERT_UNCONFIRMED');
        const placementFailure = job.status === 'placing' && job.libraryImportedTrack;
        if (!intentionallyStopped && !job.silentFailure && !twitchPlacementFailure) {
          AppShared.showToast(placementFailure ? err.message : t('import.error.importFailed', { message: err.message }), 'error');
        }
        if (!intentionallyStopped) fail++;
        updateJob(job, {
          status: intentionallyStopped ? 'cancelled' : 'failed',
          stage: err.code === 'IMPORT_SKIPPED' ? '已略過' : err.code === 'IMPORT_CANCELLED' ? '已取消' : '失敗',
          messageKey: '', message: placementFailure ? err.message : '',
          errorMessage: intentionallyStopped || placementFailure ? '' : err.message,
          errorCode: err.code || 'NETWORK_ERROR',
        });
        job.reject(err);
      } finally {
        activeRequestIds.delete(requestId);
        job.cookieBrowser = '';
        job.useAccount = false;
        job.accountGeneration = undefined;
        if (activeImportJob === job) activeImportJob = null;
      }
      ytImportDoneCount++;
      renderWorkCenter();
    }
    ytImportActive = false;
    ytImportDoneCount = 0;
    if (ok > 0) {
      setYtProgressQueueResult(ok, fail, true);
    } else {
      setYtProgress('');
    }
  }

  // 播放模式的下載：不做匯入前的風險確認視窗（背景預先下載時不能卡住佇列），
  // 也不問重複歌曲；伺服器端仍走同一條下載＋歌詞管線（/api/player/fetch）。
  async function runPlayerCacheJob(job, requestId) {
    if (window.AudioComponentSetup) {
      updateJob(job, { stage: '準備音訊處理元件', messageKey: 'audioSetup.title' });
      job.audioSetupController = new AbortController();
      let audioReady = false;
      try {
        audioReady = await window.AudioComponentSetup.ensureReady({ signal: job.audioSetupController.signal });
      } finally {
        job.audioSetupController = null;
      }
      if (!audioReady || job.cancelRequested) {
        const skipped = new Error(t('audioSetup.importSkipped'));
        skipped.code = job.cancelRequested ? 'IMPORT_CANCELLED' : 'IMPORT_SKIPPED';
        throw skipped;
      }
    }
    updateJob(job, { status: 'active', stage: '準備下載', messageKey: 'import.stage.checkPassed' });
    activeRequestIds.add(requestId);
    const res = await PinAuth.fetchWithPin('/api/player/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: job.playerKey, requestId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const error = new Error(data.error ? tr(data.error) : t('import.error.unknown'));
      error.code = data.code || 'IMPORT_FAILED';
      error.reason = data.reason || '';
      // 伺服器已經記下這首失敗（或黑名單）並處理換歌，面板不必再回報一次。
      error.playerServerHandled = true;
      throw error;
    }
    updateJob(job, {
      status: 'completed', stage: '已完成', completedPlacement: 'playerMode.job.cached',
      completedTitle: data.item?.title || job.label, percent: 100, messageKey: '', errorMessage: '',
    });
    job.resolve(data.item || null);
  }

  function fetchYouTube() {
    if (playlistScanPending) return;
    let url = dom.ytUrl.value.trim();
    if (!url) {
      AppShared.showToast(t('import.enterYouTubeLink'), 'warning');
      return;
    }
    // 播放清單連結（含 list=）→ 走分批匯入（伺服器端已逐首處理）。
    // 例外：YouTube 自動合輯（list=RD…）。點任何一首推薦歌，網址列就會變成
    // watch?v=…&list=RD…&start_radio=1——使用者要的是那一首，不是幾十首隨機電台。
    const listId = (url.match(/[?&]list=([A-Za-z0-9_-]+)/) || [])[1] || '';
    const singleInMix = /^RD/.test(listId)
      && /[?&]v=[A-Za-z0-9_-]{6,}|youtu\.be\/[A-Za-z0-9_-]{6,}/i.test(url);
    if (listId && !singleInMix) {
      return fetchYouTubePlaylist(url);
    }
    if (singleInMix) {
      // 只留影片本身：媒體庫記下的來源網址不帶那串合輯參數（之後重新下載、比對同一首都用它）。
      const videoId = (url.match(/[?&]v=([A-Za-z0-9_-]{6,})|youtu\.be\/([A-Za-z0-9_-]{6,})/i) || []).slice(1).find(Boolean);
      if (videoId) url = `https://www.youtube.com/watch?v=${videoId}`;
    }
    // 驗證 URL 格式
    if (typeof ErrorHandler !== 'undefined') {
      const validation = ErrorHandler.validateYouTubeUrl(url);
      if (!validation.valid) {
        AppShared.showToast(validation.message, 'warning');
        return;
      }
      if (validation.url) url = validation.url; // 剝掉網址後面黏著的標點
    }

    // 驗證通過＝知道要抓什麼了 → 立即清空欄位讓使用者能接著貼下一首；下載交給佇列。
    dom.ytUrl.value = '';
    queueYouTubeImport(url, { autoSeparate: !!dom.youtubeAutoSeparate?.checked, autoSync: !!window.ImportPrefs?.get().sync })
      .catch(() => { /* 失敗已在佇列內 toast，這裡吞掉避免 unhandled */ });
  }

  // YT 進度文字。busy=true 時附加動態點點（CSS 動畫），讓使用者知道程式在跑而不是卡住。
  let _ytProgressClearTimer = null;
  let ytProgressState = { type: 'text', text: '', busy: false };
  const formatImportVars = (vars = {}) => Object.fromEntries(Object.entries(vars).map(([key, value]) => [key,
    typeof value === 'number' && Number.isFinite(value) ? formatNumber(value) : value,
  ]));

  function progressText() {
    if (ytProgressState.type === 'key') return t(ytProgressState.key, formatImportVars(ytProgressState.vars));
    if (ytProgressState.type === 'stage') return progressStatus(ytProgressState.stage, ytProgressState.percent, ytProgressState.error);
    if (ytProgressState.type === 'playlistResult') {
      const { imported, skipped, failed, cancelled } = ytProgressState;
      const key = cancelled && !imported ? 'import.playlist.complete' : 'import.playlist.completeProgress';
      return t(key, playlistResultVars(imported, skipped, failed, cancelled));
    }
    if (ytProgressState.type === 'queueResult') {
      return t('import.queue.complete', queueResultVars(ytProgressState.imported, ytProgressState.failed));
    }
    if (ytProgressState.type === 'queue') {
      const detail = ytProgressState.total > 1
        ? t('import.progress.queuePosition', { current: formatNumber(ytProgressState.current), total: formatNumber(ytProgressState.total) })
        : t('import.progress.firstItem');
      return t('import.progress.downloadingAndProcessing', { detail });
    }
    return ytProgressState.text || '';
  }

  function renderYtProgress() {
    if (!dom.ytProgress) return;
    const message = progressText();
    dom.ytProgress.textContent = message;
    if (ytProgressState.busy && message) {
      const dots = document.createElement('span');
      dots.className = 'busy-dots';
      dom.ytProgress.appendChild(dots);
    }
  }

  function setYtProgressState(next, autoClear, busy) {
    if (_ytProgressClearTimer) { clearTimeout(_ytProgressClearTimer); _ytProgressClearTimer = null; }
    ytProgressState = { ...next, busy: !!busy };
    renderYtProgress();
    if (autoClear) {
      _ytProgressClearTimer = setTimeout(() => {
        ytProgressState = { type: 'text', text: '', busy: false };
        renderYtProgress();
        _ytProgressClearTimer = null;
      }, 4000);
    }
  }

  function setYtProgress(msg, autoClear, busy) {
    setYtProgressState({ type: 'text', text: msg || '' }, autoClear, busy);
  }

  function setYtProgressKey(key, vars, autoClear, busy) {
    setYtProgressState({ type: 'key', key, vars: vars || {} }, autoClear, busy);
  }

  function setYtProgressStage(stage, percent, error, autoClear, busy) {
    setYtProgressState({ type: 'stage', stage, percent, error }, autoClear, busy);
  }

  function setYtProgressPlaylistResult(imported, skipped, failed, cancelled, autoClear) {
    setYtProgressState({ type: 'playlistResult', imported, skipped, failed, cancelled }, autoClear);
  }

  function setYtProgressQueueResult(imported, failed, autoClear) {
    setYtProgressState({ type: 'queueResult', imported, failed }, autoClear);
  }

  function setYtProgressQueue(current, total, autoClear, busy) {
    setYtProgressState({ type: 'queue', current, total }, autoClear, busy);
  }

  // 供 window.VKState.importYouTubeUrl（app.js）與媒體庫（media-library.js）呼叫
  AppShared.queueYouTubeImport = queueYouTubeImport;
  window.addEventListener('i18n:change', () => {
    renderWorkCenter();
    renderYtProgress();
    renderYouTubeSearch(true);
    if (activeRiskAssessment) renderRiskAssessment(activeRiskAssessment);
    if (dom.ytFetchBtn) dom.ytFetchBtn.textContent = dom.ytFetchBtn.disabled ? t('import.playlist.processing') : t('source.importAudio');
    const uploadingHint = dom.dropZone?.querySelector('.hint');
    if (uploadingHint && !dom.dropZone.querySelector('#file-input')) uploadingHint.textContent = t('import.uploading');
  });
})();
