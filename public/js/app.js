/**
 * Elitesand Pro 控制面板主程式 v4 (Phase 7)
 * 負責檔案上傳、YouTube 處理、播放控制、UI 互動
 * 
 * Phase 7 增強：
 * - 🎹 變調 Slider（-12 ~ +12 半音）
 * - 🏃 變速 Slider（0.5x ~ 1.5x）
 * - Tone.js AudioProcessor 即時音訊處理
 * - 前奏倒數提示開關
 * - playbackRate 歌詞同步補償
 */
(function () {
  'use strict';

  const { escapeHtml } = SharedUtils;
  const { dom } = AppShared;
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;

  // ─── 初始化 Socket ───
  SocketClient.init('controller');

  // 初始化錯誤處理系統
  if (typeof ErrorHandler !== 'undefined') {
    ErrorHandler.init();
  }

  // ─── 狀態 ───
  let playlist = [];
  let currentTrackIndex = -1;
  let playedEntryIds = new Set();
  let lastPlayedEntryId = null;
  let syncedPlaylistRenderFrame = 0;

  // playlist:update 與緊接的 state:sync 都要套用狀態，但同一 frame 只畫一次清單。
  function scheduleSyncedPlaylistRender() {
    if (syncedPlaylistRenderFrame) return;
    syncedPlaylistRenderFrame = requestAnimationFrame(() => {
      syncedPlaylistRenderFrame = 0;
      AppShared.renderPlaylist();
    });
  }

  function applySyncedPlaylist(nextPlaylist, currentTrackId, currentTrack, currentEntryId) {
    // playlist:update 只帶摘要時，保留本機目前歌曲的完整歌詞；state:sync 則以
    // 伺服器附帶的 currentTrack 為準，其他歌曲不常駐解析歌詞。
    // 優先比對 entryId：同一首歌在清單裡出現不只一次時，只比 id 會誤判成本機目前這列
    // 一直都是「目前歌曲」（永遠命中第一個相符的）。
    const localMatchesCurrent = currentEntryId != null
      ? PlaylistState.getEntryIdAtIndex(playlist, currentTrackIndex) === currentEntryId
      : PlaylistState.getTrackIdAtIndex(playlist, currentTrackIndex) === currentTrackId;
    const localCurrentTrack = localMatchesCurrent ? playlist[currentTrackIndex] : null;
    const shownTitle = localCurrentTrack ? localCurrentTrack.title : null;
    const shownArtist = localCurrentTrack ? (localCurrentTrack.artist || '') : null;
    const hydratedPlaylist = PlaylistState.mergeCurrentTrackDetails(
      nextPlaylist,
      currentTrack,
      localCurrentTrack,
    );
    const reconciled = PlaylistState.reconcilePlaylist(hydratedPlaylist, currentTrackId, currentEntryId);
    AppShared.carryPlaylistSelection?.(playlist, reconciled.playlist, reconciled.currentTrackIndex);
    playlist = reconciled.playlist;
    currentTrackIndex = reconciled.currentTrackIndex;
    scheduleSyncedPlaylistRender();
    // playTrack() 換歌當下，清單裡那一列還沒被這次 sync 帶來的完整歌詞 hydrate，「歌詞純文字」
    // 預覽框只能先樂觀顯示「此歌曲無歌詞」；hydrate 完成後這裡要補畫一次，不然框會卡在舊字樣，
    // 明明整首都有逐字歌詞（OBS 那邊靠 currentTrack 直接播動畫，不受這個框影響）也還是顯示沒有。
    const nowCurrent = currentTrackIndex >= 0 ? playlist[currentTrackIndex] : null;
    if (nowCurrent) renderLyricsPreview(nowCurrent.lyrics);
    // 別處（歌曲庫、另一台面板）改了目前這首的歌名／歌手：上方播放器與迷你播放器也要換。
    // 只在畫面上正顯示這首的舊名字時才換，停止後的「尚未播放」不去動它。
    if (nowCurrent && shownTitle !== null && (nowCurrent.title !== shownTitle || (nowCurrent.artist || '') !== shownArtist)) {
      const titleEl = document.getElementById('track-title');
      const onScreen = titleEl ? (titleEl.querySelector(':scope > span') || titleEl).textContent : null;
      if (onScreen === shownTitle) {
        AppShared.setMarqueeText(titleEl, nowCurrent.title);
        AppShared.setMarqueeText(document.getElementById('track-artist'), nowCurrent.artist || '');
        AppShared.updateMiniPlayerInfo(nowCurrent.title, nowCurrent.artist || '', nowCurrent.cover);
      }
    }
  }

  // 對外暴露當前歌曲，供歌詞選擇器（lyric-extras.js）使用
  window.VKState = {
    getCurrentTrack: () => (currentTrackIndex >= 0 && playlist[currentTrackIndex]) ? playlist[currentTrackIndex] : null,
    // 供媒體庫（media-library.js）以 YouTube 網址重新匯入並加入播放清單。
    // 走同一個匯入佇列：快速連點多首也只會一次下載一首，不會併發把記憶體吃爆（OOM 實機回報）。
    importYouTubeUrl: (url) => AppShared.queueYouTubeImport(url),
    redownloadMissingTrack: (trackId) => {
      const track = playlist.find((item) => item.id === trackId);
      // 新流程：掛回同一筆紀錄（missing-audio-recovery.js），清單那一列顯示進度
      if (track && window.MissingAudio) {
        return window.MissingAudio.recover(track).then((final) => {
          if (final.status !== 'done') throw new Error(final.status === 'cancelled' ? t('missingAudio.failure.cancelled') : window.MissingAudio.failureText(final.category));
          return final.result?.track || track;
        });
      }
      if (!track?.url) return Promise.reject(new Error('找不到可重新下載的 YouTube 來源'));
      return AppShared.queueYouTubeImport(track.url, { source: '重新下載', sourceKey: 'import.job.redownloadSource', replaceTrackId: track.id });
    },
    // 媒體庫即時還原：直接把伺服器組好的 track（含本機檔名/歌詞/變調）加入清單，零下載。
    // 一律附加到清單末端（允許重複，由呼叫端先確認）；重複曲沿用同一 id＝共享該首的變調/歌詞記憶。
    addLibraryTrack: (track) => new Promise((resolve) => {
      if (!track || !track.id) { resolve({ ok: false, error: '歌曲資料無效' }); return; }
      const wasIdle = currentTrackIndex === -1;
      // 先送加入、再載入第一首，維持伺服器收到 playlist:add → play:track 的順序。
      // 媒體庫端會逐首等到這個 ack，避免多個完整歌詞物件同時堆在 Socket / state:sync。
      SocketClient.sendWithCallback('playlist:add', [track], (result) => {
        if (result?.ok) {
          // 伺服器先廣播清單再回 ACK。等待期間可能有人重排、刪除、選歌或加入另一首。
          const added = result.tracks?.[0];
          const index = added?.entryId && added.id === track.id
            ? playlist.findIndex(row => row.entryId === added.entryId && row.id === track.id) : -1;
          const shouldLoadFirstTrack = wasIdle && index >= 0 && currentTrackIndex === -1 && !AppShared.isPlaying?.();
          if (shouldLoadFirstTrack) AppShared.playTrack(index, false);
          resolve(result);
          return;
        }
        resolve({ ok: false, error: result?.error || '伺服器沒有確認加入播放清單' });
      }, { notifyIfDisconnectedAfterSend: true });
    }),
    // 媒體庫用來判斷是否要跳「重複加入」確認
    isInPlaylist: (id) => playlist.some((t) => t.id === id),
    // 目前播放清單正在使用的本機檔名（給音檔清理參考；伺服器端亦自行計算）
    getPlaylistFilenames: () => playlist.map((t) => t.filename).filter(Boolean),
    // 儲存歌單「用目前播放清單建立」：依清單順序取 id（重複曲只留第一次出現）
    getPlaylistIds: () => Array.from(new Set(playlist.map((t) => t.id).filter(Boolean))),
    // 供歌詞選擇器（lyric-extras.js）套用候選歌詞給任一首歌（不限當前播放中的那首）：
    // 更新本地清單顯示（歌詞狀態 dot 立即翻色）＋通知伺服器暫存，函式本身已處理兩者。
    applyManualLyrics: (trackId, lyrics, lyricsType, parsedLyrics, lrcOffset, source, options) =>
      AppShared.applyManualLyrics(trackId, lyrics, lyricsType, parsedLyrics, lrcOffset, source, options),
  };
  let isEmergencyHidden = false;

  // ─── 核心狀態代理到 AppShared.state（供之後拆出去的其他模組讀寫）───
  // 用 getter/setter 代理到上面這幾個區域變數本體，不是複製一份快照。
  // app.js 內部繼續用原本的裸變數名稱（playlist/currentTrackIndex/...），完全不用改
  // 既有的呼叫點；其他模組（例如 app-youtube-import.js）透過 AppShared.state.playlist
  // 讀寫時，動的就是這裡的同一份變數。currentOffsetMs/lastPlayTimeMs/currentPitchShift/
  // currentPlaybackRate 這幾個只有播放相關程式碼會用到，改由 app-playback.js 當本體
  // （見該檔案開頭的 Object.defineProperty）。
  Object.defineProperty(AppShared.state, 'playlist', {
    get: () => playlist, set: (v) => { playlist = v; },
  });
  Object.defineProperty(AppShared.state, 'currentTrackIndex', {
    get: () => currentTrackIndex, set: (v) => { currentTrackIndex = v; },
  });
  Object.defineProperty(AppShared.state, 'playedEntryIds', {
    get: () => playedEntryIds,
    set: (v) => { playedEntryIds = v instanceof Set ? v : new Set(Array.isArray(v) ? v : []); },
  });
  Object.defineProperty(AppShared.state, 'lastPlayedEntryId', {
    get: () => lastPlayedEntryId,
    set: (v) => { lastPlayedEntryId = typeof v === 'string' && v ? v : null; },
  });
  // 跨模組會呼叫到的核心函式（函式本體現在還在 app.js 裡，之後批次搬到各自的檔案時
  // 只要把函式定義搬過去、這裡的曝露方式不用變）。
  AppShared.renderLyricsPreview = (...args) => renderLyricsPreview(...args);


  // ═══════════════════════════════════════════
  // 分頁切換
  // ═══════════════════════════════════════════

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      const tabId = `tab-${btn.dataset.tab}`;
      document.getElementById(tabId).classList.add('active');
    });
  });

  // 跟唱視圖：給主播自己看的整句歌詞頁，開新分頁——不是要複製網址貼進 OBS，
  // 所以直接開，不是走「歌詞網址/歌單網址」那種複製到剪貼簿的模式。
  // 入口不只一個（頂欄、直播頁右欄），都走同一個動作。
  document.querySelectorAll('[data-open-prompter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.open('/prompter', '_blank', 'noopener');
    });
  });

  // 歌詞詳細設定 Modal（入口位於右側固定預覽下方）。
  (function initDisplayAdvancedModal() {
    const btn = document.getElementById('btn-display-advanced');
    const modal = document.getElementById('display-advanced-modal');
    const close = document.getElementById('display-advanced-close');
    const search = document.getElementById('lyrics-settings-search');
    const searchStatus = document.getElementById('lyrics-settings-search-status');
    if (!btn || !modal) return;
    if (modal.parentElement !== document.body) document.body.appendChild(modal);
    const workspaceText = (key, fallback, vars) => {
      const translated = window.I18n?.t?.(key, vars);
      return translated && translated !== key ? translated : fallback;
    };

    const workspace = window.SettingsWorkspace?.create(modal, {
      onSelect: () => {
        if (!search?.value) return;
        clearSearch();
      },
    });
    modal._settingsWorkspace = workspace;
    const sections = Array.from(modal.querySelectorAll('.mw-settings > details.card-collapse'));
    let focusBeforeOpen = null;
    let openState = null;
    const isUnavailableForTemplate = (element, section) => {
      let node = element;
      while (node && node !== section) {
        if (node.hidden || node.classList.contains('is-search-hidden')) return true;
        node = node.parentElement;
      }
      return section.hidden || section.classList.contains('is-search-hidden');
    };
    const sectionSearchText = (section) => {
      const terms = [section.dataset.lyricsSearch || ''];
      section.querySelectorAll('summary, label, .field-hint, .sub').forEach((element) => {
        if (!isUnavailableForTemplate(element, section)) terms.push(element.textContent || '');
      });
      return terms.join(' ').replace(/\s+/g, ' ').toLocaleLowerCase();
    };
    const clearSearch = () => {
      if (search) search.value = '';
      sections.forEach((section, index) => {
        section.classList.remove('is-search-hidden');
        if (openState) section.open = openState[index];
      });
      openState = null;
      workspace?.setSearching(false);
      if (searchStatus) searchStatus.textContent = workspaceText('settings.workspace.searchHint', '只會顯示目前模板可用的設定。');
    };
    const applySearch = () => {
      const query = (search ? search.value : '').trim().toLocaleLowerCase();
      if (!query) { clearSearch(); return; }
      if (!openState) openState = sections.map((section) => section.open);
      let matches = 0;
      sections.forEach((section) => {
        section.classList.remove('is-search-hidden');
        const matched = !section.hidden && sectionSearchText(section).includes(query);
        section.classList.toggle('is-search-hidden', !matched);
        if (matched) { section.open = true; matches += 1; }
      });
      workspace?.setSearching(true);
      if (searchStatus) searchStatus.textContent = matches
        ? workspaceText('settings.workspace.searchMatches', `找到 ${matches} 個目前模板可用的設定分類。`, { count: matches })
        : workspaceText('settings.workspace.searchNoMatches', '目前模板沒有相符設定；可改用另一個關鍵字或切換模板。');
    };
    const closeModal = () => {
      clearSearch();
      modal.hidden = true;
      window.PreviewLifecycle?.refresh();
      (focusBeforeOpen || btn).focus();
    };
    const openModal = () => {
      focusBeforeOpen = document.activeElement;
      modal.hidden = false;
      window.PreviewLifecycle?.refresh();
      workspace?.sync();
      window.setTimeout(() => (search || close || btn).focus(), 0);
    };

    btn.addEventListener('click', openModal);
    if (close) close.addEventListener('click', closeModal);
    if (search) search.addEventListener('input', applySearch);
    window.addEventListener('i18n:change', () => {
      if (search?.value.trim()) applySearch();
      else clearSearch();
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeModal(); return; }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter((element) => element.getAttribute('aria-disabled') !== 'true' && !element.hidden && !element.closest('[hidden], .is-search-hidden, .settings-workspace__section-hidden'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  })();

  // 預覽底色黑/白切換：在每個預覽 wrap 注入小鈕，全部一起切換並記憶
  (function initPreviewBgToggle() {
    const KEY = 'vk-preview-bg';
    const SEL = '.obs-preview-wrap, .setlist-preview-wrap';
    const wraps = document.querySelectorAll(SEL);
    if (!wraps.length) return;
    // 關鍵：預覽是 <iframe>（/display?preview=1、/setlist），iframe 的「畫布底色」由
    // color-scheme 決定，預設 normal＝白底——即使 iframe 內文件 html/body 設了背景透明，
    // 瀏覽器仍會用白色畫布把它畫出來，蓋掉後面 wrap 的黑底。這正是「深色模式下切黑沒反應、
    // 永遠一片白」的真正原因。
    // 注意：color-scheme 必須設在 iframe「裡面那份文件自己的 <html>」上才有效——設在父層
    // <iframe> 標籤本身完全沒用（試過，iframe 內文件的 computed color-scheme 還是
    // normal，白底沒變；這是兩個獨立的 browsing context，父層的 color-scheme 不會傳進去）。
    // 所以一定要透過 contentDocument 直接改內部文件的 <html> style。
    // 另外 iframe 的 src 是非同步載入，若 applyBg 執行時內部文件還沒載完（例如剛設完
    // src 那一刻 contentDocument 還是 about:blank），之後真正的頁面載入完成會整份換掉
    // <html>，把我們設的 color-scheme 沖掉——所以要在 iframe 的 load 事件也重新套用一次。
    const setIframeColorScheme = (iframe, light) => {
      try {
        const idoc = iframe.contentDocument;
        if (idoc && idoc.documentElement) idoc.documentElement.style.colorScheme = light ? 'light' : 'dark';
      } catch (e) { /* 跨網域等例外情況靜默忽略 */ }
    };
    const applyBg = (wrap, light) => {
      wrap.classList.toggle('bg-light', light);
      wrap.style.backgroundColor = light ? '#ffffff' : '';
      wrap.querySelectorAll('iframe').forEach((f) => {
        setIframeColorScheme(f, light);
        f.dataset.previewLight = light ? '1' : '0'; // 給 load 事件重新套用時查目前狀態
      });
    };
    const startLight = localStorage.getItem(KEY) === 'light';
    wraps.forEach((wrap) => {
      applyBg(wrap, startLight);
      wrap.querySelectorAll('iframe').forEach((f) => {
        f.addEventListener('load', () => setIframeColorScheme(f, f.dataset.previewLight === '1'));
      });
      if (wrap.querySelector('.preview-bg-toggle')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preview-bg-toggle';
      btn.title = '切換預覽底色（黑／白）';
      btn.setAttribute('aria-label', '切換預覽底色');
      btn.textContent = '◐';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const makeLight = !wrap.classList.contains('bg-light');
        document.querySelectorAll(SEL).forEach((w) => applyBg(w, makeLight));
        localStorage.setItem(KEY, makeLight ? 'light' : 'dark');
      });
      wrap.appendChild(btn);
    });
  })();

  // ═══════════════════════════════════════════
  // 緊急隱藏
  // ═══════════════════════════════════════════

  // 只有顏色看不出現在藏住了沒（直播中很關鍵）：文字跟著換成「已隱藏・點此恢復」，報讀器也讀得到
  function renderEmergencyButton() {
    const key = isEmergencyHidden ? 'home.emergencyActive' : 'home.emergency';
    const label = window.I18n ? window.I18n.t(key) : null;
    const miniBtn = typeof document !== 'undefined' && document.getElementById
      ? document.getElementById('mini-btn-emergency') : null;
    for (const btn of [dom.btnEmergency, miniBtn]) {
      if (!btn) continue;
      btn.classList.toggle('active', isEmergencyHidden);
      btn.setAttribute('aria-pressed', String(isEmergencyHidden));
      btn.setAttribute('data-i18n', key);
      if (label) btn.textContent = label;
    }
  }

  // 手機或另一個面板按下時，伺服器會直接廣播，不一定另發 state:sync。
  function syncEmergencyButton(hidden) {
    if (hidden === isEmergencyHidden) return;
    isEmergencyHidden = hidden;
    renderEmergencyButton();
  }

  SocketClient.on('emergency:hide', () => syncEmergencyButton(true));
  SocketClient.on('emergency:show', () => syncEmergencyButton(false));

  function toggleEmergencyHide() {
    const hidden = !isEmergencyHidden;
    if (SocketClient.send(hidden ? 'emergency:hide' : 'emergency:show') === false) return;
    syncEmergencyButton(hidden);
  }
  dom.btnEmergency.addEventListener('click', toggleEmergencyHide);
  const miniEmergencyEl = typeof document !== 'undefined' && document.getElementById
    ? document.getElementById('mini-btn-emergency') : null;
  if (miniEmergencyEl) miniEmergencyEl.addEventListener('click', toggleEmergencyHide);

  // 「已對時」標記（清單「對」格、準備區按鈕）。伺服器只發給控制端。
  SocketClient.on('sync:confirmed', (data) => {
    if (!data || !data.trackId) return;
    const confirmed = !!data.confirmed;
    playlist.forEach((track) => { if (track && track.id === data.trackId) track.syncConfirmed = confirmed; });
    if (AppShared.state.currentTrack && AppShared.state.currentTrack.id === data.trackId) AppShared.state.currentTrack.syncConfirmed = confirmed;
    AppShared.renderPlaylist();
    document.dispatchEvent(new CustomEvent('sync:confirmed', { detail: { trackId: data.trackId, confirmed } }));
  });

  // Socket offset 更新
  SocketClient.on('offset:update', (data) => {
    if (!data?.trackId) return;
    let changed = false;
    for (const track of playlist) {
      if (track?.id !== data.trackId) continue;
      track.offset = data.offset || 0;
      changed = true;
    }
    if (!changed) return;
    const current = playlist[currentTrackIndex]?.id === data.trackId;
    if (current) AppShared.state.currentOffsetMs = data.offset || 0;
    if (current || playlist[AppShared.prepTargetIndex?.()]?.id === data.trackId) AppShared.updateOffsetDisplay();
    AppShared.renderPlaylist();
  });



  // ═══════════════════════════════════════════
  // 歌詞預覽渲染
  // ═══════════════════════════════════════════

  let lastLyricsPreviewText;
  let lastLyricsPreviewLocale;
  let lastSubtitlePreviewLines = null;
  let lastSubtitlePreviewHtml = null;
  function renderLyricsPreview(lrcText, track = playlist[currentTrackIndex]) {
    const textValue = lrcText || '';
    const locale = window.I18n?.current?.();
    const subtitleLines = textValue && track?.lyrics === textValue
      && (track.lyricsType === 'srt' || track.lyricsType === 'vtt')
      && Array.isArray(track.parsedLyrics) && track.parsedLyrics.length
      ? track.parsedLyrics : null;
    if (textValue === lastLyricsPreviewText && locale === lastLyricsPreviewLocale
        && subtitleLines === lastSubtitlePreviewLines) return;
    lastLyricsPreviewText = textValue;
    lastLyricsPreviewLocale = locale;
    lastSubtitlePreviewLines = subtitleLines;
    if (!lrcText) {
      lastSubtitlePreviewHtml = null;
      dom.lyricsPreview.innerHTML = `<div class="lyric-preview-empty">${escapeHtml(t('prompter.noLyrics'))}</div>`;
      return;
    }

    let html = '';
    if (subtitleLines) {
      // The playback parser has already separated cue metadata from lyric text.
      for (const line of subtitleLines) {
        if (typeof line?.text === 'string' && line.text.trim()) html += `<div class="lyrics-line">${escapeHtml(line.text.trim())}</div>`;
        if (typeof line?.translation === 'string' && line.translation.trim()) html += `<div class="lyrics-line">${escapeHtml(line.translation.trim())}</div>`;
      }
    } else {
      for (const line of lrcText.split('\n')) {
        const text = line
          .replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '')
          .replace(/\[offset:\s*[+-]?\d+\s*\]/gi, '')
          .replace(/<\d+(?:,\d+)?>/g, '')
          .trim();
        if (text) html += `<div class="lyrics-line">${escapeHtml(text)}</div>`;
      }
    }

    html ||= '<div class="lyric-preview-empty">無法解析歌詞</div>';
    // An unchanged socket snapshot may contain a newly deserialized array.
    if (!subtitleLines || html !== lastSubtitlePreviewHtml) dom.lyricsPreview.innerHTML = html;
    lastSubtitlePreviewHtml = subtitleLines ? html : null;
  }


  window.addEventListener('i18n:change', () => {
    lastLyricsPreviewLocale = undefined;
    lastLyricsPreviewText = undefined;
    renderLyricsPreview(playlist[currentTrackIndex]?.lyrics);
  });

  // ═══════════════════════════════════════════
  // Socket 狀態同步
  // ═══════════════════════════════════════════

  SocketClient.on('state:sync', (state) => {
    // 歌詞設定面板（lyric-extras.js）比較晚載入，可能錯過第一份；留一份給它補採用
    if (state.lyricSettings && typeof state.lyricSettings === 'object') AppShared.serverLyricSettings = state.lyricSettings;
    const recovering = state.rendererRecoveryPending === true;
    if (recovering && !AppShared.rendererRecoveryPending) window.AppBgm?.holdAfterRendererLoss?.();
    AppShared.rendererRecoveryPending = recovering;
    window.AppLiveSafety?.showRecovery(AppShared.rendererRecoveryPending);
    if (state.style) {
      StylePresets.setStyle(state.style);
      document.querySelectorAll('#style-buttons .style-thumb').forEach((b) => {
        b.classList.toggle('active', b.dataset.style === state.style);
      });
    }
    if (state.romanizationMode) {
      // 「單獨羅馬拼音」選項已移除；殘留的 'romanized' 自動遷移成「原文+拼音」並回寫伺服器
      let mode = state.romanizationMode;
      if (mode === 'romanized') {
        mode = 'both';
        SocketClient.send('romanization:mode', mode);
      }
      dom.romanizationMode.value = mode;
    }
    if (typeof state.emergencyHide === 'boolean') syncEmergencyButton(state.emergencyHide);
    if (Array.isArray(state.playedEntryIds)) {
      playedEntryIds = new Set(state.playedEntryIds.filter((entryId) => typeof entryId === 'string' && entryId));
      AppShared.state.playedEntryIdsSynced = true;
    } else if (Array.isArray(state.playlist)) {
      AppShared.state.playedEntryIdsSynced = false;
    }
    lastPlayedEntryId = typeof state.lastPlayedEntryId === 'string' && state.lastPlayedEntryId
      ? state.lastPlayedEntryId
      : null;
    if (Array.isArray(state.playlist)) {
      applySyncedPlaylist(
        state.playlist,
        state.currentTrack && state.currentTrack.id,
        state.currentTrack,
        state.currentTrack && state.currentTrack.entryId,
      );
    }
    if (typeof AppShared.restorePlaybackState === 'function') {
      AppShared.restorePlaybackState(
        state.currentTrack || null,
        state.currentTime,
        state.currentTrackStarted === true,
      );
    }
    // Phase 5: offset 恢復
    if (typeof state.currentOffset === 'number') {
      AppShared.state.currentOffsetMs = state.currentOffset;
      AppShared.updateOffsetDisplay();
    }
    // Phase 7: pitch/speed 恢復
    if (typeof state.pitchShift === 'number') {
      AppShared.state.currentPitchShift = state.pitchShift;
      if (dom.pitchSlider) dom.pitchSlider.value = state.pitchShift;
      if (dom.pitchValue) {
        const sign = state.pitchShift >= 0 ? '+' : '';
        dom.pitchValue.textContent = sign + state.pitchShift;
      }
    }
    if (typeof state.playbackRate === 'number') {
      AppShared.state.currentPlaybackRate = state.playbackRate;
      if (dom.speedSlider) dom.speedSlider.value = state.playbackRate;
      if (dom.speedValue) dom.speedValue.textContent = state.playbackRate.toFixed(2) + 'x';
      // audioPlayer.playbackRate 的設定已由下面的 applyPitchAndSpeed() 一併處理，不用重複設
    }
    if (typeof state.metronomeEnabled === 'boolean') {
      if (dom.metronomeToggle) dom.metronomeToggle.checked = state.metronomeEnabled;
    }
    AppShared.applyPitchAndSpeed();
  });

  SocketClient.on('playlist:update', (newPlaylist) => {
    const currentTrackId = PlaylistState.getTrackIdAtIndex(playlist, currentTrackIndex);
    const currentEntryId = PlaylistState.getEntryIdAtIndex(playlist, currentTrackIndex);
    applySyncedPlaylist(newPlaylist, currentTrackId, undefined, currentEntryId);
  });

  // Phase 5: 歌詞更新（手動覆蓋後）
  SocketClient.on('lyrics:updated', (data) => {
    if (!data?.trackId) return;
    const current = playlist[currentTrackIndex];
    let changed = false;
    for (const track of playlist) {
      if (track?.id !== data.trackId) continue;
      // 重複點唱共用歌曲資料，完整歌詞只留在正在使用的那一列。
      if (track === current) {
        track.lyrics = data.lyrics;
        track.parsedLyrics = data.parsedLyrics;
      }
      track.lyricsType = data.lyricsType;
      track.hasLyrics = !!data.lyrics || !!data.parsedLyrics?.length;
      track.manualLyrics = true;
      if (typeof data.source === 'string' && data.source) track.lyricsSource = data.source;
      changed = true;
    }
    if (current?.id === data.trackId) {
      renderLyricsPreview(data.lyrics, data);
      if (typeof AppShared.renderHomeLyricNow === 'function') AppShared.renderHomeLyricNow(true);
    }
    if (changed) AppShared.renderPlaylist();
  });

  // Phase 5: 音訊錯誤通知
  SocketClient.on('audio:error', async (data) => {
    const scoped = data?.code === 'AUDIO_FILE_MISSING' && Number.isSafeInteger(data.desktopMissingAudioAttempt);
    const intent = scoped ? AppShared.desktopMissingAudioOwner?.take(data) : null;
    if (scoped && !intent) return;
    // 音檔遺失：交給補回流程（自動重新下載，清單那一列顯示進度，補好後自動播放），不再跳確認視窗。
    if (data?.code === 'AUDIO_FILE_MISSING' && data.trackId && window.MissingAudio) {
      const index = playlist.findIndex((item) => item.id === data.trackId && (!intent || item.entryId === data.entryId));
      if (index >= 0) {
        // 伺服器比面板早發現檔案不見（清單還沒同步到）：先在本機標上，補回流程才知道要做什麼。
        const row = playlist[index];
        row.audioMissing = true;
        if (data.url && !row.url) row.url = data.url;
        if (!row.audioRecovery) row.audioRecovery = data.retryable ? 'redownload' : (row.source === 'youtube' ? 'no-source' : 'reimport');
        const options = intent ? { restoreInStandby: intent.standby, isPlaybackOwner: intent.isPlaybackOwner } : {};
        window.MissingAudio.onPlayMissing(index, !intent?.standby, options);
        return;
      }
    }
    if (!scoped && data?.code === 'AUDIO_FILE_MISSING' && data.retryable && data.trackId) {
      const accepted = await window.PanelConfirm?.request({
        title: `重新下載「${data.title || '這首歌'}」？`,
        summary: '此歌曲的本機音檔遺失，現在可重新下載。',
        impact: '會加入下載佇列，不會清除現有播放清單或歌詞設定。',
        confirmLabel: '重新下載',
      });
      if (accepted) {
        window.VKState.redownloadMissingTrack(data.trackId)
          .then(() => AppShared.showToast(`已重新下載「${data.title || '這首歌'}」`, 'success'))
          .catch((error) => AppShared.showToast(`重新下載失敗：${error.message}`, 'error'));
      }
      return;
    }
    AppShared.showToast(data?.message || '音訊播放錯誤', 'error');
  });

  SocketClient.on('audio:skip', (data) => {
    AppShared.showToast('正在跳到下一首...', 'info');
  });

  // 羅馬化完成通知
  SocketClient.on('lyrics:romanized', (data) => {
    if (data && data.query) {
      console.log('[App] 羅馬化完成:', data.query);
    }
  });


})();
