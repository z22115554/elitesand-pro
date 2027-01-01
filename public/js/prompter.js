/**
 * 跟唱視圖 —— 給主播自己看的整句歌詞（不逐字），左邊播放清單、右邊歌詞、下面播放器。
 * 純顯示 + 遠端遙控：跟 /controller 一樣不擁有音訊本體，播放/暫停/上下首只送 socket 指令，
 * 真正動到 <audio> 的仍是控制面板（app-playback.js）。
 *
 * 時間軸只需要「目前唱到哪一句」的精確度，不像 /display 的逐字模板要 60fps 內插，
 * 所以用簡單的輪詢時鐘（setInterval）取代 display.js 那套 smoothClock，足夠且好懂。
 */
(function () {
  'use strict';

  const { formatTime, escapeHtml } = SharedUtils;
  const t = (key, values) => (
    typeof window !== 'undefined' && window.I18n ? window.I18n.t(key, values) : key
  );

  SocketClient.init('prompter');

  // ─── 簡轉繁（opencc-js cn→tw）：與 karaoke.js／setlist.js 同一套轉換邏輯，套用在歌詞文字上。
  // 這裡是獨立頁面，有自己的 opencc-cn2t.js 載入與轉換快取，不共用其他頁面的實例。
  let s2tEnabled = true; // 預設開啟；實際值以伺服器同步的 lyricSettings.convertTraditional 為準
  let _s2tConv = null;
  function getS2T() {
    if (_s2tConv) return _s2tConv;
    try {
      if (typeof OpenCC !== 'undefined' && OpenCC.Converter) _s2tConv = OpenCC.Converter({ from: 'cn', to: 'tw' });
    } catch (e) { _s2tConv = null; }
    return _s2tConv;
  }
  function s2t(str) {
    if (!s2tEnabled || !str) return str;
    const conv = getS2T();
    if (!conv) return str;
    try { return conv(str); } catch (e) { return str; }
  }
  // 日文歌詞不做簡轉繁（同 karaoke.js）：opencc 會把日文漢字換成中文繁體字形（会→會、学校→學校），
  // 還會讓振假名因為「轉換後跟原文不一樣」而整句不顯示。整首以假名為主或這句有假名就不轉。
  const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/;
  function isJapaneseSong(lines) {
    let total = 0;
    let kana = 0;
    for (const l of lines || []) {
      const text = l && typeof l.text === 'string' ? l.text : '';
      // 只算有漢字或假名的句子（J-pop 的英文副歌不算進分母）。
      const hasKana = KANA_RE.test(text);
      if (!hasKana && !/[\u3040-\u30FF\u3400-\u9FFF]/.test(text)) continue;
      total += 1;
      if (hasKana) kana += 1;
    }
    return kana > 0 && kana * 3 >= total;
  }

  const dom = {
    connectionStatus: document.getElementById('connection-status'),
    connectionText: document.getElementById('connection-text'),
    playlist: document.getElementById('pt-playlist'),
    lyrics: document.getElementById('pt-lyrics'),
    npTitle: document.getElementById('pt-np-title'),
    npArtist: document.getElementById('pt-np-artist'),
    btnPrev: document.getElementById('pt-btn-prev'),
    btnPlay: document.getElementById('pt-btn-play'),
    playIcon: document.getElementById('pt-play-icon'),
    btnNext: document.getElementById('pt-btn-next'),
    timeCurrent: document.getElementById('pt-time-current'),
    timeTotal: document.getElementById('pt-time-total'),
    progressTrack: document.getElementById('pt-progress-track'),
    progressFill: document.getElementById('pt-progress-fill'),
    progressThumb: document.querySelector('.pt-progress-thumb'),
    settingsBtn: document.getElementById('pt-settings-btn'),
    settingsModal: document.getElementById('pt-settings-modal'),
    settingsClose: document.getElementById('pt-settings-close'),
    setFont: document.getElementById('pt-set-font'),
    fontLocalGroup: document.getElementById('pt-font-local'),
    fontStatus: document.getElementById('pt-font-status'),
    setSize: document.getElementById('pt-set-size'),
    setSizeVal: document.getElementById('pt-set-size-val'),
    setColor: document.getElementById('pt-set-color'),
    setStrokeW: document.getElementById('pt-set-stroke-w'),
    setStrokeWVal: document.getElementById('pt-set-stroke-w-val'),
    setStrokeC: document.getElementById('pt-set-stroke-c'),
    setRomaji: document.getElementById('pt-set-romaji'),
    setXieyin: document.getElementById('pt-set-xieyin'),
    setFurigana: document.getElementById('pt-set-furigana'),
    setTranslation: document.getElementById('pt-set-translation'),
    setReset: document.getElementById('pt-set-reset'),
  };

  // ═══════════════════════════════════════════
  // 歌詞外觀設定（只存這台裝置的 localStorage，不是伺服器 state.json 的一部分——
  // 純粹是「這台螢幕看起來要多大多粗」的個人偏好，不影響 OBS 或其他裝置）
  // ═══════════════════════════════════════════
  const APPEARANCE_KEY = 'es-prompter-appearance';
  const FONT_STACKS = {
    default: 'var(--font)',
    serif: "'Noto Serif TC', Georgia, 'Times New Roman', serif",
    mono: "ui-monospace, 'JetBrains Mono', 'Noto Sans Mono TC', monospace",
    system: "system-ui, -apple-system, 'Noto Sans TC', sans-serif",
  };
  const LOCAL_FONT_PREFIX = 'local:';
  const FONT_FALLBACK = "'Noto Sans TC', 'Microsoft JhengHei', system-ui, sans-serif";
  const DEFAULT_APPEARANCE = {
    font: 'default', fontAssetId: '', size: 27, color: '#f2f3f5', strokeWidth: 0, strokeColor: '#000000',
    // 預設關閉：跟 OBS 顯示端的 romanizationMode 預設 'original' 一致，沒資料的歌不會顯示空行。
    showRomaji: false, showXieyin: false, showFurigana: false,
    // 預設開：雙語歌詞的譯文以前會以獨立一行出現在這裡，改成附在原文下方後維持看得到的習慣。
    showTranslation: true,
  };

  function localFontValue(family) { return `${LOCAL_FONT_PREFIX}${family}`; }
  function localFontFamily(value) {
    return typeof value === 'string' && value.startsWith(LOCAL_FONT_PREFIX)
      ? value.slice(LOCAL_FONT_PREFIX.length).trim()
      : '';
  }
  // 家族名稱 → 這款字所有可用於 CSS font-family 比對的候選名稱（含自己）。伺服器解析字型檔
  // 的 name 表時，同一款字常有一個以上「家族名稱」（nameID 1 相容家族／16 印刷家族），
  // 作業系統實際拿去比對已安裝字型的是哪一個因字型而異——只套用我們選的那一個名稱，
  // 對不上系統註冊名稱時會整組靜默 fallback 回預設字體（2026-08-24 使用者實測「辰宇落雁體
  // 2.0」踩到這個坑）。改成把整組候選都放進 font-family 堆疊，任何一個系統認得就會生效。
  let localFontAliases = {};
  let localFontAssets = {};
  function quoteFontFamily(family) {
    if (!family) return FONT_STACKS.default;
    const candidates = (Array.isArray(localFontAliases[family]) && localFontAliases[family].length)
      ? localFontAliases[family] : [family];
    const quoted = candidates
      .map((name) => `'${String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`)
      .join(', ');
    return `${quoted}, ${FONT_FALLBACK}`;
  }
  function resolveFontStack(value) {
    const local = localFontFamily(value);
    return local ? quoteFontFamily(local) : (FONT_STACKS[value] || FONT_STACKS.default);
  }

  function loadAppearance() {
    try {
      const raw = localStorage.getItem(APPEARANCE_KEY);
      if (!raw) return { ...DEFAULT_APPEARANCE };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_APPEARANCE, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch (e) { return { ...DEFAULT_APPEARANCE }; }
  }
  function saveAppearance(appearance) {
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance)); } catch (e) { /* 靜默：無痕模式等環境可能拒絕寫入 */ }
  }

  let appearance = loadAppearance();

  // 舊版會把預設白色跟著字級一起存下來。新選的同色則保留使用者的明確選擇。
  function customLyricColor() {
    return appearance.customColor || appearance.color !== DEFAULT_APPEARANCE.color ? appearance.color : '';
  }

  function syncColorInput() {
    dom.setColor.value = customLyricColor() || getComputedStyle(document.documentElement).getPropertyValue('--text').trim();
  }

  let fontAssetApplyVersion = 0;

  function applyAppearance() {
    const r = dom.lyrics.style;
    const fallbackStack = resolveFontStack(appearance.font);
    r.setProperty('--pt-font', fallbackStack);
    const version = ++fontAssetApplyVersion;
    const assetId = appearance.fontAssetId;
    if (window.ElitesandFontAssets?.isAssetId?.(assetId)) {
      window.ElitesandFontAssets.load(assetId).then((asset) => {
        if (version === fontAssetApplyVersion) r.setProperty('--pt-font', `'${asset.family}', ${fallbackStack}`);
      }).catch(() => {
        // 「某個字型資源檔載入失敗」不等於「讀不到系統字體」——不要覆寫 loadSystemFonts()
        // 設好的狀態去誤報「無法讀取本機字體」。--pt-font 已先設成含家族名稱的 fallback
        // 堆疊，CEF 認得就照樣渲染（使用者實測「辰宇落雁體 2.0」等就是走這條）。
        if (version === fontAssetApplyVersion) console.warn('[prompter] 字型資源載入失敗，改用 CSS fallback:', assetId);
      });
    }
    r.setProperty('--pt-size', `${appearance.size}px`);
    r.setProperty('--pt-color', customLyricColor() || 'var(--text)');
    r.setProperty('--pt-stroke-w', `${appearance.strokeWidth}px`);
    r.setProperty('--pt-stroke-c', appearance.strokeColor);
  }

  function syncAppearanceInputs() {
    ensureSelectedFontOption();
    dom.setFont.value = appearance.font;
    dom.setSize.value = appearance.size;
    dom.setSizeVal.textContent = `${appearance.size}px`;
    syncColorInput();
    dom.setStrokeW.value = appearance.strokeWidth;
    dom.setStrokeWVal.textContent = `${appearance.strokeWidth}px`;
    dom.setStrokeC.value = appearance.strokeColor;
    dom.setRomaji.checked = appearance.showRomaji;
    dom.setXieyin.checked = appearance.showXieyin;
    dom.setFurigana.checked = appearance.showFurigana;
    if (dom.setTranslation) dom.setTranslation.checked = appearance.showTranslation !== false;
  }

  function updateAppearance(patch) {
    appearance = { ...appearance, ...patch };
    saveAppearance(appearance);
    applyAppearance();
  }

  // 拼音/諧音會改變歌詞區的 DOM 結構（多加/少一行），不只是 CSS 變數，要重繪才會生效；
  // 跟 updateAppearance() 分開是因為那個給連續拖曳的滑桿用（字級/描邊寬度），每次
  // input 事件都整批重繪歌詞會很浪費，也會讓目前這句的高亮閃一下。
  function updateLyricsDisplayOptions(patch) {
    appearance = { ...appearance, ...patch };
    saveAppearance(appearance);
    renderLyricsSkeleton();
    updateLyricsHighlight();
  }

  applyAppearance();
  syncAppearanceInputs();

  let systemFontsLoaded = false;
  let systemFontsLoading = null;
  let lastFontStatus = { key: 'prompter.fontLoading', values: undefined };

  function ensureSelectedFontOption() {
    if (!dom.setFont || !appearance.font || Array.from(dom.setFont.options).some((option) => option.value === appearance.font)) return;
    const family = localFontFamily(appearance.font);
    if (!family || !dom.fontLocalGroup) return;
    const option = document.createElement('option');
    option.value = appearance.font;
    option.textContent = family;
    option.style.fontFamily = family;
    dom.fontLocalGroup.appendChild(option);
  }

  function setFontStatus(key, values) {
    lastFontStatus = { key, values };
    if (dom.fontStatus) dom.fontStatus.textContent = t(key, values);
  }

  async function loadSystemFonts() {
    if (systemFontsLoaded) return;
    if (systemFontsLoading) return systemFontsLoading;
    systemFontsLoading = (async () => {
      setFontStatus('prompter.fontLoadingActive');
      const names = new Set();
      const aliases = {};
      try {
        const response = await fetch('/api/fonts');
        const data = await response.json();
        if (data && data.success && Array.isArray(data.fonts)) {
          data.fonts.forEach((family) => { if (typeof family === 'string' && family.trim()) names.add(family.trim()); });
          if (data.aliases && typeof data.aliases === 'object') Object.assign(aliases, data.aliases);
          if (data.assets && typeof data.assets === 'object') Object.assign(localFontAssets, data.assets);
        }
      } catch (_) { /* 伺服器掃描失敗時仍嘗試瀏覽器 Font Access API */ }
      if (typeof window.queryLocalFonts === 'function') {
        try {
          (await window.queryLocalFonts()).forEach((font) => {
            if (font && typeof font.family === 'string' && font.family.trim()) names.add(font.family.trim());
          });
        } catch (_) { /* 使用者拒絕授權時仍保留伺服器掃描結果 */ }
      }
      localFontAliases = aliases;
      const families = [...names].sort((a, b) => a.localeCompare(b, window.I18n?.current?.() || 'zh-TW'));
      if (dom.fontLocalGroup) {
        dom.fontLocalGroup.textContent = '';
        const fragment = document.createDocumentFragment();
        families.forEach((family) => {
          const option = document.createElement('option');
          option.value = localFontValue(family);
          option.textContent = family;
          option.style.fontFamily = family;
          fragment.appendChild(option);
        });
        dom.fontLocalGroup.appendChild(fragment);
      }
      systemFontsLoaded = families.length > 0;
      ensureSelectedFontOption();
      dom.setFont.value = appearance.font;
      setFontStatus(systemFontsLoaded ? 'prompter.fontLoaded' : 'prompter.fontUnavailable', { count: families.length });
    })().finally(() => { systemFontsLoading = null; });
    return systemFontsLoading;
  }

  // 小面板不是鋪滿全螢幕的 .modal，沒有背景遮罩可以點擊關閉，改成「點面板外面任何地方」
  // 跟 Escape 都能關閉（跟專案其他 modal 的 Escape 慣例一致）。
  function closeSettingsPopover() { dom.settingsModal.hidden = true; }
  dom.settingsBtn.addEventListener('click', () => {
    syncColorInput();
    dom.settingsModal.hidden = false;
    loadSystemFonts();
  });
  dom.settingsClose.addEventListener('click', closeSettingsPopover);
  document.addEventListener('click', (e) => {
    if (dom.settingsModal.hidden) return;
    if (dom.settingsModal.contains(e.target) || dom.settingsBtn.contains(e.target)) return;
    closeSettingsPopover();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.settingsModal.hidden) { e.preventDefault(); closeSettingsPopover(); }
  });
  let fontSelectionVersion = 0;
  dom.setFont.addEventListener('change', async () => {
    const version = ++fontSelectionVersion;
    const nextFont = dom.setFont.value;
    const family = localFontFamily(nextFont);
    let assetId = localFontAssets[family]?.id || '';
    if (assetId && window.ElitesandFontAssets?.isAssetId?.(assetId)) {
      // 盡量先把資源檔載進 document.fonts（CEF 有些「為目前使用者安裝」的字體只認這條）；
      // 載不動就不擋選字、不記 assetId（避免每次 applyAppearance() 重試失敗），改讓
      // --pt-font 的 fallback 堆疊（含家族名稱與英文別名）由 CSS 接手渲染。
      try { await window.ElitesandFontAssets.load(assetId); } catch (_) { assetId = ''; }
    }
    // A slow asset cannot replace a newer selection or a reset.
    if (version !== fontSelectionVersion) return;
    updateAppearance({ font: nextFont, fontAssetId: assetId });
  });
  dom.setSize.addEventListener('input', () => {
    dom.setSizeVal.textContent = `${dom.setSize.value}px`;
    updateAppearance({ size: Number(dom.setSize.value) });
  });
  dom.setColor.addEventListener('input', () => updateAppearance({ color: dom.setColor.value, customColor: true }));
  dom.setStrokeW.addEventListener('input', () => {
    dom.setStrokeWVal.textContent = `${dom.setStrokeW.value}px`;
    updateAppearance({ strokeWidth: Number(dom.setStrokeW.value) });
  });
  dom.setStrokeC.addEventListener('input', () => updateAppearance({ strokeColor: dom.setStrokeC.value }));
  dom.setRomaji.addEventListener('change', () => updateLyricsDisplayOptions({ showRomaji: dom.setRomaji.checked }));
  dom.setXieyin.addEventListener('change', () => updateLyricsDisplayOptions({ showXieyin: dom.setXieyin.checked }));
  dom.setFurigana.addEventListener('change', () => updateLyricsDisplayOptions({ showFurigana: dom.setFurigana.checked }));
  if (dom.setTranslation) dom.setTranslation.addEventListener('change', () => updateLyricsDisplayOptions({ showTranslation: dom.setTranslation.checked }));
  dom.setReset.addEventListener('click', () => {
    fontSelectionVersion++;
    appearance = { ...DEFAULT_APPEARANCE };
    saveAppearance(appearance);
    applyAppearance();
    syncAppearanceInputs();
    renderLyricsSkeleton();
    updateLyricsHighlight();
  });

  // ─── 狀態 ───
  let playlist = [];
  let currentTrackIndex = -1;
  let currentTrackId = null;
  let currentEntryId = null;
  let isPlaying = false;
  let currentOffsetMs = 0;
  let currentPlaybackRate = 1.0;
  let parsedLines = []; // 目前歌曲的整句歌詞：[{time, text}]，來自 track.parsedLyrics
  let activeLineIndex = -1;
  let lastDuration = 0;
  let isScrubbing = false;
  let scrubPointerId = null;
  let scrubSeconds = 0;

  // 輪詢時鐘：syncTimeMs 是「上次同步當下」的音樂時間，lastSyncTimestamp 是那一刻的
  // performance.now()；兩者相減乘上速率，推算出「現在」的音樂時間，跟 display.js 同一套算法。
  let syncTimeMs = 0;
  let lastSyncTimestamp = 0;
  function getCurrentTimeMs() {
    if (isScrubbing) return scrubSeconds * 1000;
    if (!isPlaying) return syncTimeMs;
    const elapsedReal = performance.now() - lastSyncTimestamp;
    return syncTimeMs + elapsedReal * currentPlaybackRate;
  }

  function reconcileCurrentTrackIndex(track) {
    currentTrackId = track && track.id != null ? track.id : null;
    currentEntryId = track && track.entryId != null ? track.entryId : null;
    currentTrackIndex = PlaylistState.reconcilePlaylist(playlist, currentTrackId, currentEntryId).currentTrackIndex;
    ensureNotesFor(currentTrackId);
    return currentTrackIndex;
  }

  // ═══════════════════════════════════════════
  // 連線狀態
  // ═══════════════════════════════════════════
  SocketClient.on('connection-change', (connected) => {
    const banner = document.getElementById('connection-banner');
    if (connected) {
      dom.connectionStatus.className = 'status-dot connected';
      dom.connectionText.textContent = t('status.connected');
      if (banner) banner.classList.remove('visible');
    } else {
      dom.connectionStatus.className = 'status-dot disconnected';
      dom.connectionText.textContent = t('status.connecting');
      if (banner) banner.classList.add('visible');
    }
  });

  // ═══════════════════════════════════════════
  // 播放清單
  // ═══════════════════════════════════════════
  // 逐列比對更新（同 controller.js）：state:sync 幾乎每次狀態變化都會觸發這裡，
  // 2000 首時整份 innerHTML 重建會讓跟唱視圖卡頓；只重畫內容有變的列，點擊用單一委派監聽。
  let playlistRows = []; // [{ el, sig }]
  let playlistClickBound = false;

  function renderPlaylist() {
    if (!playlistClickBound) {
      playlistClickBound = true;
      let press = null;
      const trackForTarget = (target) => {
        const item = target.closest('.pt-playlist-item');
        return item && dom.playlist.contains(item) ? playlist[parseInt(item.dataset.index, 10)] : null;
      };
      // Rows are reused at their slots. A queue update must not retarget a press
      // already in progress, even for another occurrence of the same song.
      const entryKey = (track) => track.entryId != null ? `entry:${track.entryId}` : track.id != null ? `track:${track.id}` : track;
      dom.playlist.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const track = trackForTarget(event.target);
        press = track ? { pointerId: event.pointerId, key: entryKey(track) } : null;
      });
      dom.playlist.addEventListener('pointercancel', (event) => {
        if (press?.pointerId === event.pointerId) press = null;
      });
      dom.playlist.addEventListener('click', (event) => {
        const original = press;
        press = null;
        const track = trackForTarget(event.target);
        if (!track) return;
        const samePointer = event.pointerId == null || event.pointerId === original?.pointerId;
        if (event.detail > 0 && original && samePointer && original.key !== entryKey(track)) return;
        SocketClient.send('play:track', track);
      });
    }
    if (playlist.length === 0) {
      playlistRows = [];
      dom.playlist.innerHTML = `<div class="pt-playlist-empty">${escapeHtml(t('prompter.playlistEmpty'))}</div>`;
      return;
    }
    if (playlistRows.length === 0) dom.playlist.innerHTML = ''; // 清掉空清單提示

    playlist.forEach((track, i) => {
      if (!track) return;
      const isActive = i === currentTrackIndex;
      const sig = JSON.stringify([track.title || '', track.artist || '', isActive ? 1 : 0]);
      let row = playlistRows[i];
      if (!row) {
        const el = document.createElement('div');
        dom.playlist.appendChild(el);
        row = { el, sig: null };
        playlistRows[i] = row;
      }
      row.el.dataset.index = String(i);
      if (row.sig !== sig) {
        row.el.className = `pt-playlist-item ${isActive ? 'active' : ''}`;
        row.el.innerHTML = `
        <div class="pt-playlist-item-title">${escapeHtml(track.title || '')}</div>
        <div class="pt-playlist-item-artist">${escapeHtml(track.artist || '')}</div>`;
        row.sig = sig;
      }
    });

    while (playlistRows.length > playlist.length) {
      const row = playlistRows.pop();
      if (row && row.el.parentNode) row.el.parentNode.removeChild(row.el);
    }
  }

  // ═══════════════════════════════════════════
  // 歌詞（整句，不逐字）
  // ═══════════════════════════════════════════
  // ═══════════════════════════════════════════
  // 歌曲筆記（主播私用）：整首筆記在右側欄、逐句筆記直接顯示在那一句下面。
  // 存在伺服器 data/song-notes.json，只經 control 房間的事件讀寫，OBS／唯讀端拿不到。
  // ═══════════════════════════════════════════
  const notesDom = {
    btn: document.getElementById('pt-notes-btn'),
    dot: document.getElementById('pt-notes-dot'),
    panel: document.getElementById('pt-notes'),
    close: document.getElementById('pt-notes-close'),
    song: document.getElementById('pt-notes-song'),
    retry: document.getElementById('pt-notes-retry'),
    unsent: document.getElementById('pt-notes-unsent'),
    status: document.getElementById('pt-notes-status'),
    orphans: document.getElementById('pt-notes-orphans'),
    orphanList: document.getElementById('pt-notes-orphan-list'),
  };
  let notes = { songNote: '', lines: [] };
  let notesTrackId = null;
  let notesRequestSeq = 0;
  let notesSongVisit = 0;
  let notesWriteSeq = 0;
  let songNoteRead = '';
  let songNoteTimer = null;
  let songNoteDirty = false;
  let songNoteUnsent = false; // This visit only: confirmed offline before sending.
  let lineNoteEditor = null;
  let xieyinEditor = null;

  // 側欄開關：寬視窗記在這台裝置（預設開）；窄視窗（例如置頂縮小）預設收起，只在這次開著。
  const NOTES_OPEN_KEY = 'elitesand.prompter.notesOpen';
  const narrowQuery = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
  let notesOpenWide = true;
  let notesOpenNarrow = false;
  try { notesOpenWide = localStorage.getItem(NOTES_OPEN_KEY) !== '0'; } catch (_) { /* 用預設 */ }
  const isNarrow = () => !!(narrowQuery && narrowQuery.matches);
  function applyNotesOpen() {
    const open = isNarrow() ? notesOpenNarrow : notesOpenWide;
    document.body.classList.toggle('pt-notes-open', open);
    if (notesDom.btn) notesDom.btn.setAttribute('aria-pressed', open ? 'true' : 'false');
  }
  function setNotesOpen(open) {
    if (isNarrow()) notesOpenNarrow = open;
    else {
      notesOpenWide = open;
      try { localStorage.setItem(NOTES_OPEN_KEY, open ? '1' : '0'); } catch (_) { /* 只在這次有效 */ }
    }
    applyNotesOpen();
  }
  notesDom.btn?.addEventListener('click', () => setNotesOpen(!document.body.classList.contains('pt-notes-open')));
  notesDom.close?.addEventListener('click', () => setNotesOpen(false));
  narrowQuery?.addEventListener?.('change', applyNotesOpen);
  applyNotesOpen();

  // 比對前兩邊都過同一個 cn→tw：換了歌詞來源（繁體逐句 → 酷狗／QQ 的簡體逐字）時，筆記才對得回同一句，
  // 不會整批掉到「待核對」。只用來比對，不改顯示。
  const normLine = (value) => {
    let text = String(value || '');
    const conv = getS2T();
    if (conv) { try { text = conv(text); } catch (e) { /* 字典還沒載好：用原文比 */ } }
    return text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  };
  const LINE_NOTE_MAX_DRIFT_MS = 2000;

  /** 逐句筆記對回目前歌詞：同樣的字、時間差 2 秒內、取最近的一句。對不上的列為「待核對」。 */
  function matchLineNotes() {
    const byIndex = new Map();
    const orphans = [];
    for (const item of notes.lines) {
      const key = normLine(item.text);
      let best = -1;
      let bestGap = Infinity;
      parsedLines.forEach((line, i) => {
        if (byIndex.has(i) || normLine(line.text) !== key) return;
        const gap = Math.abs(line.time - item.time);
        if (gap <= LINE_NOTE_MAX_DRIFT_MS && gap < bestGap) { best = i; bestGap = gap; }
      });
      if (best >= 0) byIndex.set(best, item);
      else orphans.push(item);
    }
    return { byIndex, orphans };
  }

  function lineNoteHtml(i, item) {
    if (item) {
      return `<div class="pt-line-note" data-note-index="${i}" title="${escapeHtml(t('prompter.notes.editTitle'))}">${escapeHtml(item.note)}</div>`;
    }
    if (currentTrackId == null || songNoteRead) return '';
    return `<button type="button" class="pt-line-note-add" data-note-index="${i}" title="${escapeHtml(t('prompter.notes.addTitle'))}">${escapeHtml(t('prompter.notes.add'))}</button>`;
  }

  function setNotesStatus(key) {
    if (notesDom.status) notesDom.status.textContent = key ? t(key) : '';
  }

  function renderNotesPanel(orphans) {
    const hasTrack = currentTrackId != null;
    if (notesDom.unsent) notesDom.unsent.hidden = !songNoteUnsent;
    if (notesDom.song) {
      notesDom.song.disabled = !hasTrack;
      notesDom.song.readOnly = !!songNoteRead;
      notesDom.song.placeholder = t(songNoteRead || (hasTrack ? 'prompter.notes.songPlaceholder' : 'prompter.notes.noTrack'));
      if (notesDom.retry) notesDom.retry.hidden = songNoteRead !== 'prompter.notes.readFailed';
      if (!songNoteDirty && !songNoteUnsent && document.activeElement !== notesDom.song) notesDom.song.value = notes.songNote || '';
    }
    const list = orphans || matchLineNotes().orphans;
    if (notesDom.orphans) notesDom.orphans.hidden = list.length === 0;
    if (notesDom.orphanList) {
      notesDom.orphanList.innerHTML = list.map((item) => {
        const at = notes.lines.indexOf(item);
        return `<li class="pt-notes-orphan">
          <div class="pt-notes-orphan-note">${escapeHtml(item.note)}</div>
          <div class="pt-notes-orphan-line">${escapeHtml(t('prompter.notes.orphanLine', { text: item.text || '' }))}</div>
          <button type="button" class="pt-notes-orphan-del" data-orphan="${at}" title="${escapeHtml(t('prompter.notes.delete'))}" aria-label="${escapeHtml(t('prompter.notes.delete'))}">×</button>
        </li>`;
      }).join('');
    }
    if (notesDom.dot) notesDom.dot.hidden = !(notes.songNote || notes.lines.length);
  }

  function sendNotes(partial) {
    const trackId = notesTrackId;
    const visit = notesSongVisit;
    if (trackId == null) return;
    const seq = ++notesWriteSeq;
    setNotesStatus('prompter.notes.saving');
    const wholeSong = Object.prototype.hasOwnProperty.call(partial, 'songNote');
    SocketClient.sendWithCallback('song-notes:set', { trackId, ...partial }, (res, transport) => {
      if (visit !== notesSongVisit || seq !== notesWriteSeq) return;
      if (!res || !res.ok) {
        // Never turn an unsent draft back into a queued save. Reconnect only reads.
        if (wholeSong && transport?.code === 'DISCONNECTED') songNoteUnsent = true;
        setNotesStatus('prompter.notes.failed');
        return;
      }
      if (String(res.trackId) !== String(trackId)) return;
      notes.lines = Array.isArray(res.notes.lines) ? res.notes.lines : [];
      if (!wholeSong || !songNoteDirty) notes.songNote = res.notes.songNote || '';
      if (!songNoteDirty) setNotesStatus('prompter.notes.saved');
    });
  }

  function flushSongNote() {
    if (songNoteTimer) { clearTimeout(songNoteTimer); songNoteTimer = null; }
    if (!songNoteDirty || !notesDom.song) return;
    songNoteDirty = false;
    songNoteUnsent = false;
    notes.songNote = notesDom.song.value;
    sendNotes({ songNote: notes.songNote });
    renderNotesPanel();
  }
  notesDom.song?.addEventListener('input', () => {
    if (songNoteRead) return;
    songNoteDirty = true;
    setNotesStatus('prompter.notes.saving');
    if (songNoteTimer) clearTimeout(songNoteTimer);
    songNoteTimer = setTimeout(flushSongNote, 800);
  });
  notesDom.song?.addEventListener('blur', flushSongNote);

  notesDom.orphanList?.addEventListener('click', (e) => {
    const del = e.target.closest('.pt-notes-orphan-del');
    if (!del) return;
    const at = Number(del.dataset.orphan);
    if (!Number.isInteger(at) || at < 0 || at >= notes.lines.length) return;
    notes.lines = notes.lines.filter((_, i) => i !== at);
    sendNotes({ lines: notes.lines });
    renderLyricsSkeleton();
    updateLyricsHighlight();
  });

  /** 換歌時載入那首的筆記。同一首不重抓（播放清單同步也會走到這裡）。 */
  function ensureNotesFor(trackId) {
    const next = trackId == null ? null : String(trackId);
    if (next === notesTrackId) return;
    flushSongNote();
    notesTrackId = next;
    notesSongVisit += 1;
    notes = { songNote: '', lines: [] };
    songNoteDirty = false;
    songNoteUnsent = false;
    setNotesStatus('');
    if (notesDom.song) notesDom.song.value = '';
    songNoteRead = next == null ? '' : 'prompter.notes.reading';
    if (next == null) renderNotesPanel([]);
    else refreshNotes();
  }
  const NOTES_STARTUP_READ_UNAVAILABLE = 'prompter.notes.startupReadUnavailable';
  function completeNoteSnapshot(value) {
    return typeof value?.songNote === 'string' && Array.isArray(value.lines);
  }
  function applyNotes(value) {
    notes.lines = Array.isArray(value.lines) ? value.lines : [];
    if (songNoteRead) {
      // 焦點可能還留在上一首的輸入框。第一次載入必須顯示新歌原文，之後的同步才保護正在編輯的內容。
      songNoteRead = '';
      notes.songNote = value.songNote;
      if (notesDom.song) notesDom.song.value = notes.songNote;
    } else if (!songNoteDirty && document.activeElement !== notesDom.song) notes.songNote = value.songNote || '';
    renderLyricsSkeleton();
    updateLyricsHighlight();
  }
  function refreshNotes() {
    if (notesTrackId == null) return;
    const trackId = notesTrackId;
    const seq = ++notesRequestSeq;
    if (songNoteRead && songNoteRead !== NOTES_STARTUP_READ_UNAVAILABLE) {
      songNoteRead = 'prompter.notes.reading';
      renderNotesPanel([]);
    }
    SocketClient.sendWithCallback('song-notes:get', { trackId }, (res) => {
      if (seq !== notesRequestSeq || trackId !== notesTrackId) return;
      const sameTrack = res?.trackId != null && String(res.trackId) === trackId;
      if (!res?.ok && sameTrack && res.error === 'NOTE_READ_UNAVAILABLE') {
        if (songNoteRead) {
          songNoteRead = NOTES_STARTUP_READ_UNAVAILABLE;
          renderNotesPanel([]);
        }
        return;
      }
      if (!res?.ok || !sameTrack || !completeNoteSnapshot(res.notes)) {
        if (songNoteRead && songNoteRead !== NOTES_STARTUP_READ_UNAVAILABLE) {
          songNoteRead = 'prompter.notes.readFailed';
          renderNotesPanel([]);
        }
        return;
      }
      applyNotes(res.notes);
    });
  }
  notesDom.retry?.addEventListener('click', () => {
    if (songNoteRead === 'prompter.notes.readFailed') refreshNotes();
  });
  SocketClient.on('connection-change', (connected) => { if (connected) refreshNotes(); });

  SocketClient.on('song-notes:updated', (data) => {
    if (songNoteRead === NOTES_STARTUP_READ_UNAVAILABLE ||
        !data || String(data.trackId) !== notesTrackId || !data.notes) return;
    if (songNoteRead) {
      if (!completeNoteSnapshot(data.notes)) return;
      notesRequestSeq++;
    }
    applyNotes(data.notes);
  });

  // 點「＋ 筆記」或既有的逐句筆記：原地改，Enter 存、Esc 取消、清空＝刪除。
  function beginLineNoteEdit(el) {
    const idx = Number(el.dataset.noteIndex);
    const line = parsedLines[idx];
    if (!line || notesTrackId == null) return;
    const existing = matchLineNotes().byIndex.get(idx) || null;
    const holder = document.createElement('div');
    holder.className = 'pt-line-note pt-line-note-editing';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pt-line-note-input';
    input.maxLength = 200;
    input.value = existing ? existing.note : '';
    input.placeholder = t('prompter.notes.editPlaceholder');
    holder.appendChild(input);
    el.replaceWith(holder);
    const editor = { trackId: notesTrackId, lines: parsedLines, input };
    lineNoteEditor = editor;
    input.focus();
    input.select();
    let settled = false;
    const finish = (save) => {
      if (settled) return;
      settled = true;
      if (lineNoteEditor !== editor) return;
      lineNoteEditor = null;
      if (save && editor.trackId === notesTrackId) {
        const value = input.value.trim();
        if (value !== (existing ? existing.note : '')) {
          // 同首的即時推播可能已替換筆記物件；以最新配對取代當句，別重加一份或蓋掉其他句。
          const latest = matchLineNotes().byIndex.get(idx);
          const rest = notes.lines.filter((item) => item !== latest);
          notes.lines = value ? [...rest, { time: Math.round(line.time), text: String(line.text || ''), note: value }].sort((a, b) => a.time - b.time) : rest;
          sendNotes({ lines: notes.lines });
        }
      }
      renderLyricsSkeleton();
      updateLyricsHighlight();
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (ev) => ev.stopPropagation());
  }

  function ownsXieyinInput(editor) {
    const { trackId, entryId, index, time, source, original, input } = editor;
    const line = parsedLines[index];
    return trackId != null && trackId === currentTrackId && entryId === currentEntryId &&
      appearance.showXieyin && input.isConnected && line && line.time === time &&
      line.text === source && line.xieyin === original;
  }

  function renderLyricsSkeleton() {
    if (xieyinEditor) {
      // 無關的歌單和筆記推播不能讓輸入框失焦。真換歌／換句時先撤銷舊輸入，
      // 避免 innerHTML 移除焦點後的 blur 把打到一半的字存到新歌曲。
      if (ownsXieyinInput(xieyinEditor)) {
        renderNotesPanel();
        return;
      }
      xieyinEditor = null;
    }
    if (lineNoteEditor) {
      const { trackId, lines, input } = lineNoteEditor;
      // 同一份歌詞的推播可更新資料，但不能重建正在輸入的 DOM（焦點、選取與輸入法）。
      if (trackId === notesTrackId && input.isConnected &&
          (lines === parsedLines || (lines.length === parsedLines.length &&
            lines.every((line, i) => line.time === parsedLines[i].time && line.text === parsedLines[i].text)))) {
        renderNotesPanel();
        return;
      }
      // 真換歌詞或歌曲，舊輸入不能再寫入此時的筆記。
      lineNoteEditor = null;
    }
    if (!parsedLines.length) {
      renderNotesPanel();
      const key = currentTrackId == null ? 'player.noTrack' : 'prompter.noLyrics';
      dom.lyrics.innerHTML = `<div class="pt-lyrics-empty">${escapeHtml(t(key))}</div>`;
      activeLineIndex = -1;
      return;
    }
    // 拼音/諧音不經過 s2t()：跟 karaoke.js 同一套規則，簡轉繁只轉「原文 Han 字」，
    // 拼音/諧音是輔助發音用的獨立資料，不是原文的一部分，轉了反而可能跟實際讀音對不上。
    const japaneseSong = isJapaneseSong(parsedLines);
    const s2tText = (text) => (japaneseSong || KANA_RE.test(String(text || '')) ? text : s2t(text));
    const renderFurigana = (line) => {
      const segments = Array.isArray(line.furigana) ? line.furigana : [];
      const source = String(line.text || '');
      const converted = s2tText(source);
      // Ruby data belongs to the exact original characters. If a conversion or
      // stale async payload no longer matches, show plain text rather than put
      // a potentially wrong reading above a different character.
      if (!segments.length || converted !== source || segments.map((segment) => segment.text || '').join('') !== source) {
        return escapeHtml(converted);
      }
      return segments.map((segment) => {
        const text = escapeHtml(segment.text || '');
        const reading = escapeHtml(segment.reading || '');
        return reading ? `<ruby>${text}<rt>${reading}</rt></ruby>` : text;
      }).join('');
    };
    const noteMatch = matchLineNotes();
    dom.lyrics.innerHTML = parsedLines.map((line, i) => {
      const romaji = appearance.showRomaji && line.phonetic
        ? `<div class="pt-line-romaji">${escapeHtml(line.phonetic)}</div>` : '';
      const xieyin = appearance.showXieyin && line.xieyin
        ? `<div class="pt-line-xieyin" data-line-time="${line.time}" title="${escapeHtml(t('prompter.xieyinEditHint'))}">${escapeHtml(line.xieyin)}</div>` : '';
      const translation = appearance.showTranslation !== false && line.translation
        ? `<div class="pt-line-translation">${escapeHtml(s2t(line.translation))}</div>` : '';
      return `<div class="pt-line" data-index="${i}">
        <div class="pt-line-text">${appearance.showFurigana ? renderFurigana(line) : escapeHtml(s2tText(line.text || ''))}</div>
        ${romaji}${xieyin}${translation}${lineNoteHtml(i, noteMatch.byIndex.get(i))}
      </div>`;
    }).join('');
    activeLineIndex = -1;
    renderNotesPanel(noteMatch.orphans);
  }

  function updateLyricsHighlight(followIntro = false) {
    if (!parsedLines.length) return;
    // 64.02 秒轉回毫秒會略小於 64020。只消除浮點誤差，保留真正的次毫秒差距。
    const timeMs = getCurrentTimeMs();
    const nearestMs = Math.round(timeMs);
    const adjustedMs = (Math.abs(timeMs - nearestMs) <= Math.abs(timeMs) * Number.EPSILON
      ? nearestMs : timeMs) + currentOffsetMs;
    const idx = window.SharedUtils.findLyricLineIndex(parsedLines, adjustedMs, activeLineIndex);
    // 回到前奏或剛換曲時，首句還沒唱到也要看得到；同一段前奏的更新保留手動捲讀。
    if (idx < 0 && (activeLineIndex >= 0 || followIntro)) {
      if (typeof dom.lyrics.scrollTo === 'function') dom.lyrics.scrollTo({ top: 0, behavior: 'instant' });
      else dom.lyrics.scrollTop = 0;
    }
    if (idx === activeLineIndex) return;
    // 拖曳/跳轉可能一次跨好幾句（不是逐句遞增），舊的 --next 標記可能停在中途某一句沒被清到，
    // 統一整批清掉重貼，比只清「前一個 active」跟「前一個 next」兩個定點更保險。
    dom.lyrics.querySelectorAll('.pt-line--active, .pt-line--next').forEach((el) => {
      el.classList.remove('pt-line--active', 'pt-line--next');
      el.classList.add('pt-line--past');
    });
    // 回拖後，原先唱過的行可能又是待唱；還原這次跨過的區段，不重建歌詞。
    if (idx < activeLineIndex) {
      for (let i = idx + 2; i <= activeLineIndex + 1; i++) {
        (dom.lyrics.children ? dom.lyrics.children[i] : dom.lyrics.querySelector(`[data-index="${i}"]`))?.classList.remove('pt-line--past');
      }
    }
    activeLineIndex = idx;
    const el = idx >= 0 ? dom.lyrics.querySelector(`[data-index="${idx}"]`) : null;
    if (el) {
      el.classList.remove('pt-line--past');
      el.classList.add('pt-line--active');
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    const nextEl = idx >= 0 ? dom.lyrics.querySelector(`[data-index="${idx + 1}"]`) : dom.lyrics.querySelector('[data-index="0"]');
    if (nextEl) { nextEl.classList.remove('pt-line--past'); nextEl.classList.add('pt-line--next'); }
  }

  // 點歌詞跳到那一句的起點：用事件代理綁在容器上，因為 renderLyricsSkeleton() 每次都整批
  // 重建 innerHTML，綁在個別 .pt-line 上的監聽器會跟著舊 DOM 一起被丟掉。
  // line.time 是「音訊時間 + offset」的調整後時間軸（見 updateLyricsHighlight 的 adjustedMs、
  // 跟歌詞時間軸編輯器 app-lyrics-timeline.js 寫入 line.time 時的算法一致），所以要還原成
  // 音訊本身的秒數就得先扣掉 offset，否則歌詞/音訊有偏移時，點下去反而會跳到偏移過的位置。
  // 點諧音那一行可以直接改（docs/JAPANESE-XIEYIN-V2-PLAN.md Phase 6）：諧音本來就
  // 沒有唯一正解，算錯或不喜歡就讓使用者自己改，不用等程式修好。放在點擊歌詞跳轉的
  // 同一個代理監聽器前面判斷，命中就直接處理完 return，不會再往下觸發跳轉那段。
  function beginXieyinEdit(xieyinEl) {
    const lineTime = Number(xieyinEl.dataset.lineTime);
    if (!Number.isFinite(lineTime)) return;
    const originalText = xieyinEl.textContent;
    const index = Number(xieyinEl.closest('.pt-line')?.dataset.index);
    const owner = parsedLines[index];
    if (!owner || owner.time !== lineTime || currentTrackId == null) return;
    xieyinEl.classList.add('pt-line-xieyin-editing');
    xieyinEl.textContent = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pt-line-xieyin-input';
    input.value = originalText;
    input.placeholder = t('prompter.xieyinEditPlaceholder');
    input.maxLength = 500;
    xieyinEl.appendChild(input);
    const editor = { trackId: currentTrackId, entryId: currentEntryId, index, time: lineTime,
      source: owner.text, original: originalText, input };
    xieyinEditor = editor;
    input.focus();
    input.select();

    let settled = false;
    const finish = (save) => {
      if (settled) return;
      settled = true;
      if (xieyinEditor !== editor) return;
      xieyinEditor = null;
      if (save && ownsXieyinInput(editor)) {
        const newValue = input.value.trim();
        if (newValue !== originalText) {
          SocketClient.send('xieyin:override', { trackId: editor.trackId, lineTime, xieyin: newValue });
          // 樂觀更新：伺服器稍後回來的 xieyin:overridden 會是同一個值，不會抖動。
          const line = parsedLines.find((l) => l.time === lineTime);
          if (line) line.xieyin = newValue;
        }
      }
      renderLyricsSkeleton();
      updateLyricsHighlight();
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (ev) => ev.stopPropagation());
  }

  dom.lyrics.addEventListener('click', (e) => {
    const noteEl = e.target.closest('.pt-line-note-add, .pt-line-note');
    if (noteEl) {
      if (!noteEl.classList.contains('pt-line-note-editing')) beginLineNoteEdit(noteEl);
      return;
    }
    const xieyinEl = e.target.closest('.pt-line-xieyin');
    if (xieyinEl && !xieyinEl.classList.contains('pt-line-xieyin-editing')) {
      beginXieyinEdit(xieyinEl);
      return;
    }
    const lineEl = e.target.closest('.pt-line');
    if (!lineEl) return;
    const idx = parseInt(lineEl.dataset.index, 10);
    const line = parsedLines[idx];
    if (!line || typeof line.time !== 'number') return;
    const seconds = Math.max(0, (line.time - currentOffsetMs) / 1000);
    const payload = currentTrackId != null ? { time: seconds, trackId: currentTrackId, entryId: currentEntryId } : seconds;
    SocketClient.send('play:seek', payload);
    isScrubbing = false;
    syncTimeMs = seconds * 1000;
    lastSyncTimestamp = performance.now();
    setProgressDisplay(seconds);
    updateLyricsHighlight();
  });

  // 播放中才需要輪詢（省電）；暫停時畫面已經是正確狀態，不必每 250ms 重算一次。
  let tickTimer = null;
  function ensureTicking() {
    if (tickTimer || !isPlaying) return;
    tickTimer = setInterval(() => {
      updateLyricsHighlight();
      if (!isScrubbing) setProgressDisplay(getCurrentTimeMs() / 1000);
    }, 250);
  }
  function stopTicking() {
    if (!tickTimer) return;
    clearInterval(tickTimer);
    tickTimer = null;
  }

  // ═══════════════════════════════════════════
  // 播放控制（純遠端指令，這頁沒有 <audio>）
  // ═══════════════════════════════════════════
  function setPlayIcon() { dom.playIcon.textContent = isPlaying ? '❚❚' : '▶'; }

  dom.btnPrev.addEventListener('click', () => SocketClient.send('play:prev'));
  dom.btnNext.addEventListener('click', () => SocketClient.send('play:next'));
  dom.btnPlay.addEventListener('click', () => SocketClient.send('play:toggle'));

  function setProgressDisplay(seconds) {
    const safeDuration = Number.isFinite(lastDuration) && lastDuration > 0 ? lastDuration : 0;
    const safeSeconds = Math.max(0, Math.min(safeDuration || Number.MAX_SAFE_INTEGER, Number(seconds) || 0));
    const ratio = safeDuration ? safeSeconds / safeDuration : 0;
    const percent = Math.max(0, Math.min(100, ratio * 100));
    dom.timeCurrent.textContent = formatTime(safeSeconds);
    dom.timeTotal.textContent = formatTime(safeDuration);
    dom.progressFill.style.width = `${percent}%`;
    if (dom.progressThumb) dom.progressThumb.style.left = `${percent}%`;
    dom.progressTrack.setAttribute('aria-valuemax', String(Math.round(safeDuration)));
    dom.progressTrack.setAttribute('aria-valuenow', String(Math.round(safeSeconds)));
    dom.progressTrack.setAttribute('aria-valuetext', `${formatTime(safeSeconds)} / ${formatTime(safeDuration)}`);
  }

  function secondsFromPointer(clientX) {
    if (!lastDuration) return null;
    const rect = dom.progressTrack.getBoundingClientRect();
    if (!rect.width) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * lastDuration;
  }

  function previewScrub(seconds) {
    if (seconds == null) return;
    scrubSeconds = seconds;
    syncTimeMs = seconds * 1000;
    lastSyncTimestamp = performance.now();
    setProgressDisplay(seconds);
    updateLyricsHighlight();
  }

  function commitScrub() {
    if (!isScrubbing) return;
    isScrubbing = false;
    dom.progressTrack.classList.remove('is-scrubbing');
    const payload = currentTrackId != null
      ? { time: scrubSeconds, trackId: currentTrackId, entryId: currentEntryId }
      : scrubSeconds;
    SocketClient.send('play:seek', payload);
    syncTimeMs = scrubSeconds * 1000;
    lastSyncTimestamp = performance.now();
  }

  dom.progressTrack.addEventListener('pointerdown', (event) => {
    if (isScrubbing) return;
    const seconds = secondsFromPointer(event.clientX);
    if (seconds == null) return;
    event.preventDefault();
    isScrubbing = true;
    scrubPointerId = event.pointerId;
    dom.progressTrack.classList.add('is-scrubbing');
    dom.progressTrack.setPointerCapture?.(event.pointerId);
    previewScrub(seconds);
  });
  dom.progressTrack.addEventListener('pointermove', (event) => {
    if (!isScrubbing || event.pointerId !== scrubPointerId) return;
    previewScrub(secondsFromPointer(event.clientX));
  });
  dom.progressTrack.addEventListener('pointerup', (event) => {
    if (!isScrubbing || event.pointerId !== scrubPointerId) return;
    previewScrub(secondsFromPointer(event.clientX));
    commitScrub();
    dom.progressTrack.releasePointerCapture?.(event.pointerId);
  });
  const finishPointerScrub = (event) => {
    if (event.pointerId === scrubPointerId) commitScrub();
  };
  dom.progressTrack.addEventListener('pointercancel', finishPointerScrub);
  dom.progressTrack.addEventListener('lostpointercapture', finishPointerScrub);
  dom.progressTrack.addEventListener('keydown', (event) => {
    if (!lastDuration || isScrubbing) return;
    const current = Math.max(0, Math.min(lastDuration, getCurrentTimeMs() / 1000));
    const step = event.shiftKey ? 10 : 5;
    let target = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') target = current - step;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') target = current + step;
    if (event.key === 'Home') target = 0;
    if (event.key === 'End') target = lastDuration;
    if (target == null) return;
    event.preventDefault();
    isScrubbing = true;
    previewScrub(Math.max(0, Math.min(lastDuration, target)));
    commitScrub();
  });

  // 羅馬化是非同步的：歌曲切過來當下伺服器可能還沒跑完 kuromoji/pinyin-pro，之後才用這個
  // 事件補推。用「時間」對齊合併回 parsedLines，不能用索引——伺服器過濾製作資訊行後行數
  // 可能跟本地不同，索引對齊會把拼音/諧音貼到錯的句子（跟 karaoke.js 同一套規則，見
  // memory lyrics-romanization-pipeline）。
  SocketClient.on('lyrics:romanized', (data) => {
    // 2026-09 診斷：切換歌詞來源後拼音/諧音要切歌才會出現的回報，一直找不到
    // 確切原因——這支處理器完全沒有任何 log，出問題時沒辦法分辨是「事件根本
    // 沒收到」「收到了但 parsedLines 是空的」還是「byTime 對不起來」。跟
    // display.js 的 [Display] 收到羅馬化更新 對齊，先把可觀測性補上。
    console.log('[Prompter] 收到 lyrics:romanized', {
      hasData: !!data,
      incomingLines: data && Array.isArray(data.parsedLyrics) ? data.parsedLyrics.length : null,
      localLines: parsedLines.length,
      query: data && data.query,
    });
    if (!data || !Array.isArray(data.parsedLyrics) || !parsedLines.length) return;
    // 時間＋原文一起對：這是全體廣播，別首歌（匯入中）或剛被換掉的歌詞來源的結果也會送來，
    // 只比時間會把別首的拼音／諧音貼到剛好同一個時間戳的行上。
    const romanizationKey = (time, text) => time + '|' + String(text == null ? '' : text).replace(/\s+/g, '');
    const byTime = new Map();
    for (const rl of data.parsedLyrics) {
      if (rl && typeof rl.time === 'number') byTime.set(romanizationKey(rl.time, rl.text), rl);
    }
    let changed = false;
    let matched = 0;
    for (const line of parsedLines) {
      const rl = byTime.get(romanizationKey(line.time, line.text));
      if (!rl) continue;
      matched += 1;
      if (rl.phonetic && rl.phonetic !== line.phonetic) { line.phonetic = rl.phonetic; changed = true; }
      if (rl.xieyin && rl.xieyin !== line.xieyin) { line.xieyin = rl.xieyin; changed = true; }
      if (Array.isArray(rl.furigana) && JSON.stringify(rl.furigana) !== JSON.stringify(line.furigana)) { line.furigana = rl.furigana; changed = true; }
    }
    console.log(`[Prompter] lyrics:romanized 依時間對齊：${matched}/${parsedLines.length} 行命中，changed=${changed}`);
    if (changed && (appearance.showRomaji || appearance.showXieyin || appearance.showFurigana)) {
      renderLyricsSkeleton();
      updateLyricsHighlight();
    }
  });

  // 使用者手動修正諧音（自己這邊已經樂觀更新過；這裡主要是同步「別的裝置也開著
  // 跟唱視圖」或「伺服器重新推播」的情況，同一個值重複套用也不會有副作用）。
  SocketClient.on('xieyin:overridden', (data) => {
    if (!data || typeof data.lineTime !== 'number' || typeof data.xieyin !== 'string') return;
    if (currentTrackId != null && data.trackId !== currentTrackId) return;
    const line = parsedLines.find((l) => l.time === data.lineTime);
    if (!line || line.xieyin === data.xieyin) return;
    line.xieyin = data.xieyin;
    if (appearance.showXieyin) renderLyricsSkeleton();
  });

  // 回到「尚未播放」的空狀態：state:sync 沒帶 currentTrack、以及播放清單播完最後一首
  // 沒有下一首可接時（play:stop）都要走這裡，兩處各自維護一份很容易漏改其中一邊。
  function resetToEmpty() {
    reconcileCurrentTrackIndex(null);
    dom.npTitle.textContent = t('player.noTrack');
    dom.npArtist.textContent = '';
    parsedLines = [];
    lastDuration = 0;
    isPlaying = false;
    syncTimeMs = 0;
    isScrubbing = false;
    dom.progressTrack.classList.remove('is-scrubbing');
    scrubSeconds = 0;
    setProgressDisplay(0);
    setPlayIcon();
    renderLyricsSkeleton();
    stopTicking();
  }

  // 播放清單播完最後一首、沒有下一首可接：過去這裡沒有任何訊號，歌詞會永遠卡在最後一句。
  SocketClient.on('play:stop', () => {
    resetToEmpty();
    renderPlaylist();
  });

  SocketClient.on('play:track', (track) => {
    if (!track) return;
    reconcileCurrentTrackIndex(track);
    dom.npTitle.textContent = track.title || t('player.noTrack');
    dom.npArtist.textContent = track.artist || '';
    currentOffsetMs = typeof track.offset === 'number' ? track.offset : 0;
    parsedLines = window.SharedUtils.orderedLyricLines(track.parsedLyrics);
    renderLyricsSkeleton();
    isPlaying = track.autoplay !== false;
    lastDuration = Number(track.duration) > 0 ? Number(track.duration) : 0;
    if (isScrubbing) dom.progressTrack.classList.remove('is-scrubbing');
    isScrubbing = false;
    scrubSeconds = 0;
    syncTimeMs = 0;
    lastSyncTimestamp = performance.now();
    setProgressDisplay(0);
    setPlayIcon();
    updateLyricsHighlight(true);
    if (isPlaying) ensureTicking(); else stopTicking();
    renderPlaylist();
  });

  SocketClient.on('play:toggle', (payload) => {
    if (!payload || typeof payload.playing !== 'boolean') return;
    isPlaying = payload.playing;
    lastSyncTimestamp = performance.now();
    setPlayIcon();
    if (isPlaying) ensureTicking(); else stopTicking();
  });

  SocketClient.on('play:seek', (time) => {
    if (typeof time !== 'number' || !isFinite(time)) return;
    if (isScrubbing) return;
    syncTimeMs = time * 1000;
    lastSyncTimestamp = performance.now();
    setProgressDisplay(time);
    updateLyricsHighlight();
  });

  // 面板每 200ms 廣播一次 lyrics:sync；網路抖動可能讓某次送到的 currentTime 比本地已經
  // 推算出的時間還早個幾十毫秒（不是真的倒轉，單純抖動）。跟 display.js 踩過的同一種時鐘
  // 抖動坑（見 memory display-clock-granularity）：不設防線，快跳到下一句的時候就會先退回
  // 上一句一下、再跳回來。那邊靠 getSmoothTimeMs() 逐幀平滑；這裡只需要整句級的精度，
  // 用最簡單的「小幅倒退就忽略、只有真的 seek（落差夠大）才接受」即可。
  const SYNC_REGRESSION_TOLERANCE_MS = 400;
  SocketClient.on('lyrics:sync', (data) => {
    if (!data || typeof data.currentTime !== 'number') return;
    if (typeof data.duration === 'number' && data.duration > 0) {
      lastDuration = data.duration;
    }
    if (isScrubbing) return;
    const proposedMs = data.currentTime * 1000;
    if (isPlaying) {
      const estimatedMs = getCurrentTimeMs();
      const regressedMs = estimatedMs - proposedMs;
      if (regressedMs > 0 && regressedMs < SYNC_REGRESSION_TOLERANCE_MS) {
        // 忽略抖動時保留時間與牆鐘基準；只重設時間戳會讓下次輪詢從舊的時間重新算。
        setProgressDisplay(estimatedMs / 1000);
        return;
      }
    }
    syncTimeMs = proposedMs;
    lastSyncTimestamp = performance.now();
    setProgressDisplay(data.currentTime);
    // 不等下一次輪詢：面板拖曳進度條時（seeking）落點可能跨好幾句，
    // 拖到哪就該立刻反映在哪，等 250ms 的輪詢會讓歌詞明顯慢半拍。
    updateLyricsHighlight();
  });

  // 簡轉繁設定：跟歌詞顯示頁／歌單頁共用同一份 lyricSettings（同一套 lyric-settings:update
  // 事件），設定改變時重繪目前這份歌詞（不必等下一次 play:track）。
  SocketClient.on('lyric-settings:update', (settings) => {
    if (!settings || typeof settings.convertTraditional !== 'boolean') return;
    if (settings.convertTraditional === s2tEnabled) return;
    s2tEnabled = settings.convertTraditional;
    renderLyricsSkeleton();
    updateLyricsHighlight();
  });

  SocketClient.on('offset:update', (data) => {
    if (!data || !playlist[currentTrackIndex] || data.trackId !== playlist[currentTrackIndex].id) return;
    currentOffsetMs = data.offset || 0;
    updateLyricsHighlight();
  });

  SocketClient.on('speed:update', (rate) => {
    if (!Number.isFinite(rate)) return;
    const nextRate = Math.max(0.5, Math.min(1.5, rate));
    if (nextRate === currentPlaybackRate) return;
    const at = performance.now();
    // 先用舊速率結算已經走過的時間，再從這一刻套用新速率。
    if (isPlaying && !isScrubbing) syncTimeMs += (at - lastSyncTimestamp) * currentPlaybackRate;
    lastSyncTimestamp = at;
    currentPlaybackRate = nextRate;
  });

  SocketClient.on('playlist:update', (newPlaylist) => {
    playlist = Array.isArray(newPlaylist) ? newPlaylist : [];
    reconcileCurrentTrackIndex((currentTrackId || currentEntryId) ? { id: currentTrackId, entryId: currentEntryId } : null);
    renderPlaylist();
  });

  // 清單重排也會同步整份狀態。暫停看後面的歌詞時，只有同一列、同一落點和相同的顯示內容才沿用 DOM。
  let previousPausedTime = null;
  let previousActiveSnapshot = null;
  function samePrompterRows(next) {
    return next.length > 0 && next.length === parsedLines.length && next.every((line, i) => {
      const old = parsedLines[i];
      return line.time === old.time && line.text === old.text && line.translation === old.translation
        && line.phonetic === old.phonetic && line.xieyin === old.xieyin
        && (line.furigana === old.furigana || JSON.stringify(line.furigana) === JSON.stringify(old.furigana));
    });
  }

  // 完整狀態同步（連線/重連時）
  SocketClient.on('state:sync', (state) => {
    if (!state) return;
    const pausedTime = state.isPlaying === false && state.currentTrack && Number.isFinite(state.currentTime)
      ? state.currentTime : null;
    const stillPaused = pausedTime !== null && previousPausedTime === pausedTime && !isPlaying
      && !isScrubbing && syncTimeMs === pausedTime * 1000;
    previousPausedTime = pausedTime;
    const previousS2T = s2tEnabled;
    if (state.lyricSettings && typeof state.lyricSettings.convertTraditional === 'boolean') {
      s2tEnabled = state.lyricSettings.convertTraditional;
    }
    const hasCurrentTrack = Object.prototype.hasOwnProperty.call(state, 'currentTrack');
    const hasPlaylist = Array.isArray(state.playlist);
    const activeSnapshot = state.isPlaying === true && hasPlaylist && state.currentTrack?.entryId != null
      ? { size: state.playlist.length, entryId: state.currentTrack.entryId,
          source: state.currentTrack.lyricsSource, type: state.currentTrack.lyricsType } : null;
    const previousActive = previousActiveSnapshot;
    previousActiveSnapshot = activeSnapshot;
    // Queue-only changes at the same clock sample do not need to recreate
    // lyric rows. Continue to apply the server clock and highlight below.
    const activeQueueChangeAtSameClock = previousActive && activeSnapshot && previousActive.size !== activeSnapshot.size
      && previousActive.entryId === activeSnapshot.entryId
      && previousActive.source === activeSnapshot.source && previousActive.type === activeSnapshot.type
      && isPlaying && !isScrubbing && !xieyinEditor && !lineNoteEditor
      && Number.isFinite(state.currentTime) && state.currentTime >= 0 && state.currentTime * 1000 === syncTimeMs;
    // 斷線時可能錯過 play:track。只採信明確換曲／換列的靜止落點，不用播中的舊取樣猜進度。
    const followIntro = state.isPlaying === false && Number.isFinite(state.currentTime) && state.currentTime >= 0
      && currentTrackId && state.currentTrack?.id && (state.currentTrack.id !== currentTrackId
        || (currentEntryId && state.currentTrack.entryId && state.currentTrack.entryId !== currentEntryId));
    if (hasPlaylist) playlist = state.playlist;

    if (typeof state.isPlaying === 'boolean') { isPlaying = state.isPlaying; setPlayIcon(); }
    if (typeof state.playbackRate === 'number') currentPlaybackRate = state.playbackRate;

    if (state.currentTrack) {
      const track = state.currentTrack;
      const sameEntry = track.id != null && track.id === currentTrackId
        && track.entryId != null && track.entryId === currentEntryId;
      // 斷線時可能錯過換歌。上一列的拖曳和長度不可套到重連後的歌。
      if (track.id !== currentTrackId || (track.entryId ?? null) !== currentEntryId) {
        if (isScrubbing) dom.progressTrack.classList.remove('is-scrubbing');
        isScrubbing = false;
        scrubSeconds = 0;
        lastDuration = 0;
        syncTimeMs = 0;
        lastSyncTimestamp = performance.now();
      }
      const previousOffset = currentOffsetMs;
      reconcileCurrentTrackIndex(track);
      dom.npTitle.textContent = track.title || t('player.noTrack');
      dom.npArtist.textContent = track.artist || '';
      currentOffsetMs = typeof state.currentOffset === 'number' ? state.currentOffset : (track.offset || 0);
      const nextLines = window.SharedUtils.orderedLyricLines(track.parsedLyrics);
      const reuse = (stillPaused || activeQueueChangeAtSameClock) && sameEntry && previousOffset === currentOffsetMs && previousS2T === s2tEnabled
        && samePrompterRows(nextLines);
      parsedLines = nextLines;
      if (!reuse) renderLyricsSkeleton();
      if (typeof state.duration === 'number' && state.duration > 0) lastDuration = state.duration;
      else if (typeof track.duration === 'number' && track.duration > 0) lastDuration = track.duration;
      if (typeof state.currentTime === 'number') {
        syncTimeMs = state.currentTime * 1000;
        lastSyncTimestamp = performance.now();
      }
      setProgressDisplay(typeof state.currentTime === 'number' ? state.currentTime : 0);
      updateLyricsHighlight(followIntro);
      if (isPlaying) ensureTicking(); else stopTicking();
    } else if (hasCurrentTrack) {
      resetToEmpty();
    }

    if (hasPlaylist || hasCurrentTrack) renderPlaylist();
  });

  window.addEventListener('i18n:change', () => {
    setNotesStatus('');
    if (currentTrackId == null) dom.npTitle.textContent = t('player.noTrack');
    dom.connectionText.textContent = dom.connectionStatus.classList.contains('connected')
      ? t('status.connected')
      : t('status.connecting');
    renderPlaylist();
    renderLyricsSkeleton();
    updateLyricsHighlight();
    setFontStatus(lastFontStatus.key, lastFontStatus.values);
  });
})();

// 跟唱視圖是從控制面板另開的視窗：「回控制面板」先試著關掉自己，瀏覽器不讓關就換回面板頁
document.getElementById('pt-back-btn')?.addEventListener('click', () => {
  window.close();
  setTimeout(() => { if (!window.closed) window.location.href = '/'; }, 150);
});

// ─── 視窗置頂（桌面版跟唱視窗才有）───
// 瀏覽器開的 /prompter 沒有 ElitesandPrompter，按鈕維持隱藏。
(function initPrompterPin() {
  const api = window.ElitesandPrompter;
  const button = document.getElementById('pt-pin-btn');
  if (!api || !button) return;
  const t = (key) => (window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key) : key);
  const render = (pinned) => {
    button.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    const label = t(pinned ? 'prompter.unpin' : 'prompter.pin');
    button.title = label;
    button.setAttribute('aria-label', label);
  };
  api.getAlwaysOnTop().then((state) => {
    if (!state) return; // 主程序不認這個視窗：維持隱藏
    button.hidden = false;
    render(state.pinned);
  }).catch(() => {});
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    api.setAlwaysOnTop(next).then((state) => { if (state) render(state.pinned); }).catch(() => {});
  });
  window.addEventListener('i18n:change', () => render(button.getAttribute('aria-pressed') === 'true'));
})();

// 保護筆記提示中的引號按鈕字樣（如「＋ 筆記」），避免在 280px 窄欄裡於詞中斷行。
(function keepNotesHintTokenIntact() {
  const el = document.querySelector('.pt-notes-hint[data-i18n="prompter.notes.lineHint"]');
  if (!el) return;
  const apply = () => {
    const raw = el.textContent || '';
    const match = raw.match(/(「[^」]+」|“[^”]+”|"[^"]+")/);
    if (!match || match.index == null) return;
    const before = raw.slice(0, match.index);
    const token = match[0];
    const after = raw.slice(match.index + token.length);
    el.textContent = '';
    if (before) el.appendChild(document.createTextNode(before));
    const span = document.createElement('span');
    span.className = 'pt-nowrap';
    span.textContent = token;
    el.appendChild(span);
    if (after) el.appendChild(document.createTextNode(after));
  };
  apply();
  window.addEventListener('i18n:change', () => setTimeout(apply, 0));
})();
