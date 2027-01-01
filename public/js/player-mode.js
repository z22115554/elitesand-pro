/**
 * 播放模式（面板）：一個帶歌詞輸出的播放器畫面，跟直播模式分開。
 *
 * - 「直播｜播放」切換在頂部導覽；選擇存在伺服器（重開後保留）。播放模式時一般頁面全部收起，只剩這一頁。
 * - 播放模式有自己的佇列（伺服器 server/services/player-mode.js），這裡完全不碰直播的播放清單、
 *   已唱歌單、session 與目前歌曲；直播的播放器（app-playback.js）在播放模式中也不會出聲。
 * - 音檔：YouTube 的歌經「同一條」單工匯入佇列（AppShared.queueYouTubeImport，target=player）
 *   下載到播放暫存；最多只預先下載下一首。歌曲庫的歌直接播。
 * - 出聲前先問伺服器（player:start）：黑名單的歌伺服器不會放行。
 * - 歌詞輸出：預覽、偏移、對齊、換一份（共用歌詞選擇器）、動畫模板（共用快捷模板與模板設定）。
 * - 切換狀態（連點以最後一下為準）在 player-mode-switch.js；轉場、背景顏色、換歌的動態在 player-mode-motion.js。
 *   換模式時先停聲音（modeEffects），再播轉場：聲音不等動畫。
 */
(function () {
  'use strict';

  const screen = document.getElementById('player-mode-screen');
  const modeSwitch = document.getElementById('pm-mode-switch');
  if (!screen || !modeSwitch || typeof SocketClient === 'undefined' || !window.PlayerModeSwitch || !window.PlayerModeMotion) return;
  const Motion = window.PlayerModeMotion;

  const t = (key, vars) => (window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key, vars) : key);
  const toast = (message, type) => window.AppShared?.showToast?.(message, type);
  const $ = (id) => document.getElementById(id);
  const SYNC_INTERVAL_MS = 200;
  const VOLUME_KEY = 'elitesand.player.volume';
  const MODE_KEY = 'elitesand.player.lastMode'; // 只用來在伺服器回話前先畫對畫面（伺服器說的才算數）

  const els = {
    search: $('pm-search'), searchForm: $('pm-search-form'),
    playlists: $('pm-playlists'), playlistsEmpty: $('pm-playlists-empty'),
    queueCount: $('pm-queue-count'), libraryCount: $('pm-library-count'),
    addLink: $('pm-add-link'), addLinkForm: $('pm-add-link-form'), addLinkInput: $('pm-add-link-input'),
    acct: $('pm-acct'), acctOut: $('pm-acct-out'), acctWait: $('pm-acct-wait'), acctMsg: $('pm-acct-msg'), acctWeak: $('pm-acct-weak'),
    acctSignIn: $('pm-acct-signin'), acctCancel: $('pm-acct-cancel'),
    acctMenuBtn: $('pm-acct-menu-btn'), acctMenu: $('pm-acct-menu'), acctMenuNote: $('pm-acct-menu-note'),
    acctRefresh: $('pm-acct-refresh'), acctSignOut: $('pm-acct-signout'),
    cacheUsage: $('pm-cache-usage'), cacheClear: $('pm-cache-clear'),
    art: $('pm-now-art'), title: $('pm-now-title'), artist: $('pm-now-artist'), state: $('pm-now-state'),
    timeCur: $('pm-time-cur'), timeTotal: $('pm-time-total'), seek: $('pm-seek'),
    shuffle: $('pm-shuffle'), prev: $('pm-prev'), play: $('pm-play'), next: $('pm-next'), repeat: $('pm-repeat'),
    volume: $('pm-volume'), nowAdd: $('pm-now-add'),
    notice: $('pm-notice'), viewTitle: $('pm-view-title'), viewSub: $('pm-view-sub'), list: $('pm-list'),
    queueFilter: $('pm-queue-filter'), queueFilterInput: $('pm-queue-filter-input'), queueFilterClear: $('pm-queue-filter-clear'),
    recs: $('pm-recs'), recsMsg: $('pm-recs-msg'), recsList: $('pm-recs-list'), autoplay: $('pm-autoplay'),
    lines: $('pm-lines-list'), linesEmpty: $('pm-lines-empty'),
    obsPill: $('pm-obs-pill'), obsText: $('pm-obs-text'),
    lyricsStatus: $('pm-lyrics-status'), swap: $('pm-lyrics-swap'),
    offsetValue: $('pm-offset-value'), align: $('pm-offset-align'), offsetReset: $('pm-offset-reset'),
    tiles: $('pm-tiles'), copyObs: $('pm-copy-obs'),
    reqMode: $('pm-req-mode'), reqOffline: $('pm-req-offline'), reqOpenTwitch: $('pm-req-open-twitch'), reqSettings: $('pm-req-settings'), reqList: $('pm-req-list'),
    barArt: $('pm-bar-art'), barTitle: $('pm-bar-title'), barArtist: $('pm-bar-artist'),
    full: $('pm-full'), fullArt: $('pm-full-art'), fullTitle: $('pm-full-title'), fullArtist: $('pm-full-artist'), fullLyrics: $('pm-full-lyrics'),
    fullOpen: $('pm-full-open'), fullToggle: $('pm-full-toggle'), fullClose: $('pm-full-close'),
    out: $('pm-out'), outSub: $('pm-out-sub'), sheetResize: $('pm-sheet-resize'),
  };

  const audio = new Audio();
  audio.preload = 'auto';

  let mode = 'live';
  let state = null;          // 伺服器的 player:state
  let now = null;            // 伺服器的 player:now（含歌詞）
  let view = { kind: 'queue', id: null, query: '' };
  let queueFilter = '';      // 佇列搜尋的字（離開佇列就清掉）
  let viewItems = [];
  const known = new Map();   // key -> 伺服器標的狀態（ready／failed／blocked、歌詞種類）
  const jobs = new Map();    // key -> { phase: 'waiting' | 'downloading', percent, controller }
  let loadedKey = null;
  let audioReady = false;
  let startPending = null;
  let mayRecoverOutput = true;
  let lastSyncAt = 0;
  let searchController = null;
  let noticeTimer = null;
  let popover = null;
  let seeking = false;
  let audioGeneration = 0;
  let pauseVersion = 0;
  let seekGesture = null;

  // ═══════════════════════ 小工具 ═══════════════════════

  function send(event, data) {
    return new Promise((resolve) => {
      SocketClient.sendWithCallback(event, data || {}, (result) => resolve(result || { ok: false }));
    });
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function fmtBytes(bytes) {
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(1)} GB`;
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  const ICONS = {
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h3v12H4zm5 0h3v12H9z"/></svg>',
    enqueue: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h9v1.6H2zm0 4h9v1.6H2zm0 4h6v1.6H2zm10-1V8h1.6v2H16v1.6h-2.4V14H12v-2.4H9.6V10z"/></svg>',
    library: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h3v12H2zm4 0h3v12H6zm4.2.6 2.9-.8 3 11.6-2.9.8z"/></svg>',
    block: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm0 1.6c1.2 0 2.3.4 3.2 1.1L3.7 11.2A5.4 5.4 0 0 1 8 2.6zm0 10.8c-1.2 0-2.3-.4-3.2-1.1l7.5-7.5A5.4 5.4 0 0 1 8 13.4z"/></svg>',
    refresh: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.6 6.4A6 6 0 1 0 14 9h-1.7a4.4 4.4 0 1 1-1-3.9L9.5 7H15V1.5z"/></svg>',
    note: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5 14 1v9.5a2.2 2.2 0 1 1-1.5-2.1V3.4L7.5 4.3v7.7a2.2 2.2 0 1 1-1.5-2.1z"/></svg>',
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 1.5a5.5 5.5 0 0 1 4.4 8.8l3.2 3.2-1.1 1.1-3.2-3.2A5.5 5.5 0 1 1 7 1.5zm0 1.6a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8z"/></svg>',
    wait: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5A6.5 6.5 0 1 0 14.5 8H13A5 5 0 1 1 8 3z"/></svg>',
    remove: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 2.4 4.5 4.5 4.5-4.5 1.1 1.1L9.1 8l4.5 4.5-1.1 1.1L8 9.1l-4.5 4.5-1.1-1.1L6.9 8 2.4 3.5z"/></svg>',
  };

  function iconButton(icon, label, onClick, className = '') {
    const button = el('button', `pm-icon-btn ${className}`.trim());
    button.type = 'button';
    button.innerHTML = ICONS[icon];
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', (event) => { event.stopPropagation(); onClick(); });
    return button;
  }

  // ═══════════════════════ 模式 ═══════════════════════

  const liveRegions = [document.querySelector('.app > .main'),
    ...[...(modeSwitch.parentElement?.children || [])].filter((node) => node !== modeSwitch && !node.classList.contains('new-badge'))];
  const transition = Motion.createTransition({ screen, switchEl: modeSwitch, live: liveRegions });
  const ambient = Motion.createAmbient({ screen, cover: els.art });

  function readRememberedMode() {
    try { return localStorage.getItem(MODE_KEY) === 'player' ? 'player' : 'live'; } catch (_) { return 'live'; }
  }

  function renderSwitch() {
    modeSwitch.querySelectorAll('[data-pm-mode]').forEach((button) => {
      const active = button.dataset.pmMode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  function applyMode(next, info = {}) {
    const from = info.from || mode;
    mode = next === 'player' ? 'player' : 'live';
    const isPlayer = mode === 'player';
    if (isPlayer && from !== mode) {
      window.AppShared?.cancelAudioErrorSkip?.();
      // 播放模式蓋住直播校準面板；停止測試音，不拆歌曲的雙路輸出。
      window.AppShared?.stopDualAudioClickTest?.();
    }
    // 聲音先處理（立刻），轉場之後才開始
    window.PlayerModeSwitch.modeEffects(from, mode, {
      isLivePlaying: () => !!window.AppShared?.isPlaying?.(),
      pauseLive: () => document.getElementById('btn-play')?.click(),
      stopPlayerAudio: stopAudio,
      cancelPlayerJobs: () => cancelJobs(new Set()),
      bgm: window.AppBgm,
    });
    // The handoff can pause the live song in its outro (or find a pause already
    // pending). That pause is not an end: keep the standby song and BGM hold.
    if (isPlayer && from !== mode) window.AppShared?.cancelOutroPauseFinish?.();
    document.body.classList.toggle('is-player-mode', isPlayer);
    renderSwitch();
    transition.go(mode, { instant: info.cause === 'initial' || info.cause === 'boot' });
    try { localStorage.setItem(MODE_KEY, mode); } catch (_) { /* 無痕模式 */ }
    if (isPlayer) { renderAll(); reconcile(); } else setFull(false);
  }

  const switcher = window.PlayerModeSwitch.createModeSwitch({
    initial: readRememberedMode(),
    send: (next) => send('player:mode:set', { mode: next }),
    apply: applyMode,
    onConfirmedMode(next) {
      if (next === 'player') document.dispatchEvent(new Event('player-mode:confirmed-entry'));
    },
    onError: (result) => toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error'),
  });

  modeSwitch.querySelectorAll('[data-pm-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.pmMode === switcher.current() && !switcher.pending()) return;
      switcher.request(button.dataset.pmMode);
    });
  });
  // 方向鍵在兩顆之間移動（radiogroup 的慣例）
  modeSwitch.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = switcher.current() === 'player' ? 'live' : 'player';
    modeSwitch.querySelector(`[data-pm-mode="${next}"]`)?.focus();
    switcher.request(next);
  });
  els.copyObs?.addEventListener('click', () => document.getElementById('copy-obs-url-top')?.click());

  // OBS 連線狀態：照抄直播頂欄那顆的文字與狀態
  (function mirrorObsStatus() {
    const source = document.getElementById('display-source-status');
    if (!source || !els.obsPill) return;
    const sync = () => {
      els.obsText.textContent = source.textContent.trim();
      els.obsPill.classList.toggle('is-connected', source.classList.contains('connected') && !source.classList.contains('disconnected'));
    };
    sync();
    new MutationObserver(sync).observe(source, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
  }());

  // ═══════════════════════ 音訊引擎 ═══════════════════════

  function stopAudio() {
    audioGeneration++;
    seeking = false;
    audio.pause();
    audio.removeAttribute('src');
    try { audio.load(); } catch (_) { /* 已經是空的 */ }
    loadedKey = null;
    audioReady = false;
    startPending = null;
    renderTransport();
  }

  function loadAudio(info) {
    stopAudio();
    loadedKey = info.key;
    audio.src = info.audioUrl;
    audio.volume = Number(els.volume?.value || 80) / 100;
    audio.load();
  }

  async function requestStart() {
    if (!now || !loadedKey || loadedKey !== now.key || startPending) return;
    const attempt = {};
    startPending = attempt;
    const key = loadedKey;
    const result = await send('player:start', { key });
    if (startPending !== attempt || key !== loadedKey) return;
    startPending = null;
    if (!result.ok) {
      if (result.code === 'BLOCKED') stopAudio();
      return;
    }
    const generation = audioGeneration;
    const beforePause = pauseVersion;
    try {
      if (!ownsOutput() || !state.playback.isPlaying) return;
      mayRecoverOutput = false;
      audio.currentTime = result.currentTime || 0;
      await audio.play();
    } catch (error) {
      if (key !== loadedKey || generation !== audioGeneration) return;
      // 重連定位時 play() 仍可能在等音檔。面板主動暫停而中斷它，不是壞檔。
      if (error?.name === 'AbortError' && beforePause !== pauseVersion) return;
      // 瀏覽器不讓自動出聲（還沒點過頁面）：不算這首壞掉，停在暫停，等使用者按播放。
      if (error?.name === 'NotAllowedError') send('player:toggle', { playing: false });
      else send('player:failed', { key, reason: t('playerMode.reason.cannotPlay'), mediaOutput: true });
    }
    renderTransport();
  }

  function ownsOutput() {
    return !!state?.playback?.outputSocketId && state.playback.outputSocketId === SocketClient.getId?.();
  }

  function shouldOpenOutput() {
    const playback = state?.playback;
    return playback?.wantPlay
      && (!playback.outputSocketId || ownsOutput())
      && (!playback.started || (!playback.outputSocketId && mayRecoverOutput));
  }

  audio.addEventListener('canplay', () => {
    if (audioReady) return;
    audioReady = true;
    renderAlignAvailability();
    if (shouldOpenOutput()) requestStart();
  });
  audio.addEventListener('timeupdate', () => {
    if (!loadedKey) return;
    renderProgress();
    renderPreview();
    const nowMs = Date.now();
    if (!audio.paused && nowMs - lastSyncAt >= SYNC_INTERVAL_MS && SocketClient.connected()) {
      lastSyncAt = nowMs;
      SocketClient.send('player:sync', { key: loadedKey, currentTime: audio.currentTime, duration: audio.duration || 0 });
    }
  });
  audio.addEventListener('ended', () => { if (loadedKey) send('player:ended', { key: loadedKey }); });
  audio.addEventListener('error', () => {
    if (!loadedKey || !audio.getAttribute('src')) return;
    const key = loadedKey;
    stopAudio();
    send('player:failed', { key, reason: t('playerMode.reason.cannotPlay'), mediaOutput: true });
  });
  audio.addEventListener('play', renderTransport);
  audio.addEventListener('pause', renderTransport);

  /** 依伺服器狀態決定要載哪首、要不要下載、要不要預先下載下一首。 */
  function reconcile() {
    if (mode !== 'player' || !state) { if (loadedKey) stopAudio(); return; }
    // player:state 與 player:now 分開到：兩份說的不是同一首時先等另一份，不要拿舊的那首做決定。
    if ((state.queue.currentKey || null) !== (now?.key || null)) return;
    const current = now;
    const upNextKey = state.queue.upNextKey;
    const keep = new Set([current?.key, upNextKey].filter(Boolean));
    cancelJobs(keep);
    if (!current) { if (loadedKey) stopAudio(); return; }
    if (state.playback.outputSocketId && !ownsOutput()) {
      mayRecoverOutput = false;
      if (loadedKey) stopAudio();
      return;
    }
    if (!state.playback.isPlaying && !audio.paused) {
      pauseVersion++;
      audio.pause();
    }
    if (ownsOutput() && state.playback.isPlaying && current.key === loadedKey && audio.paused && audioReady && !startPending) {
      // Another control panel can pause or resume this renderer; it never produces a second output.
      audio.play().catch((error) => {
        if (ownsOutput() && state?.queue?.currentKey === current.key && audio.paused && error?.name === 'NotAllowedError') {
          send('player:toggle', { playing: false });
        }
      });
    }
    if (current.key !== loadedKey) {
      if (current.ready && current.audioUrl) loadAudio(current);
      else if (loadedKey) stopAudio();
      // 只有要播（按了播放／自動接歌）才下載；重開程式後停在這首不會自己開始抓。
      if (!current.ready && current.status !== 'blocked' && state.playback.wantPlay) ensureDownload(current);
    } else if (audioReady && shouldOpenOutput() && !startPending) {
      // 單曲循環播完、或暫停中被要求重新開始：同一首從頭再來一次。
      requestStart();
    }
    // 只預先下載「下一首」：這首已經好了、或正在下載（排在它後面，同一條單工佇列一次只跑一首）。
    if (upNextKey && (current.ready || jobs.has(current.key))) {
      const item = state.queue.items.find((it) => it.key === upNextKey);
      if (item && item.status === 'waiting' && item.url) ensureDownload(item);
    }
  }

  function ensureDownload(item) {
    if (jobs.has(item.key) || !item.url || !window.AppShared?.queueYouTubeImport) return;
    const controller = new AbortController();
    const job = { phase: 'waiting', percent: 0, controller };
    jobs.set(item.key, job);
    renderStatuses();
    window.AppShared.queueYouTubeImport(item.url, {
      target: 'player',
      playerKey: item.key,
      label: item.title || '',
      sourceKey: 'playerMode.job.source',
      silentFailure: true,
      signal: controller.signal,
      onUpdate(update) {
        if (jobs.get(item.key) !== job) return;
        if (update.status === 'active') {
          job.phase = 'downloading';
          if (Number.isFinite(update.percent)) job.percent = Math.round(update.percent);
          renderStatuses(null, item.key);
        }
      },
    }).then(() => {
      finishDownload(item.key, job, true);
    }).catch((error) => {
      if (!finishDownload(item.key, job, error?.code === 'IMPORT_CANCELLED')) return;
      if (controller.signal.aborted || error?.code === 'IMPORT_CANCELLED' || error?.playerServerHandled) return;
      send('player:failed', { key: item.key, reason: error?.message || t('playerMode.reason.unknown') });
    });
  }

  // 單曲循環等操作可能只取消預抓，不會再送清單。同一首可能又排又取消，要等這些工作都結束。
  const retiringDownloads = new Map();
  function finishDownload(key, job, confirmed) {
    if (jobs.get(key) === job) {
      jobs.delete(key);
      renderStatuses();
      return true;
    }
    const group = retiringDownloads.get(key);
    if (!group?.pending.delete(job)) return false;
    if (!confirmed) group.uncertain = true;
    if (!group.pending.size) {
      retiringDownloads.delete(key);
      if (!group.uncertain && !jobs.has(key) && mode === 'player') renderStatuses(key);
    }
    return false;
  }

  function cancelJobs(keep) {
    for (const [key, job] of jobs) {
      if (keep.has(key)) continue;
      // Drop ownership before abort handlers or a later completion can fire.
      jobs.delete(key);
      const group = retiringDownloads.get(key) || { pending: new Set() };
      group.pending.add(job);
      retiringDownloads.set(key, group);
      job.controller.abort();
    }
  }

  // ═══════════════════════ 伺服器事件 ═══════════════════════

  function absorbState(next, keepPreview = false) {
    if (view.readingBlockStatus) view.readingBlockStatus = false;
    state = next;
    for (const item of next.queue.items) known.set(item.key, item);
    switcher.fromServer(next.mode);
    renderAll(keepPreview);
    reconcile();
  }

  SocketClient.on('player:cover:update', ({ key, cover, playlistCovers, cache }) => {
    if (!state || !cover || !Motion.sameOrigin(cover)) return;
    const withCover = (item) => item.key === key ? { ...item, cover } : item;
    if (known.has(key)) known.set(key, withCover(known.get(key)));
    state.queue.items = state.queue.items.map(withCover);
    const sourceCovers = new Map(playlistCovers);
    const changed = new Map();
    state.playlists = state.playlists.map(playlist => {
      const cover = sourceCovers.get(playlist.id);
      if (!sourceCovers.has(playlist.id) || (playlist.cover || null) === cover) return playlist;
      changed.set(playlist.id, cover);
      return { ...playlist, cover };
    });
    state.cache = cache;
    const current = now?.key === key && state.queue.currentKey === key;
    if (current) now = withCover(now);
    if (mode === 'player') {
      updatePlaylistCovers(changed);
      renderCacheUsage();
      if (current) renderNowCover();
    }
  });

  SocketClient.on('player:state', (next) => {
    // 佇列增刪、順序或循環更新不含新歌詞；同一首的實際歌詞更新仍由 player:now 重畫。
    const sameTrack = now?.key && now.key === state?.queue.currentKey && now.key === next.queue.currentKey;
    const queueSizeChanged = Array.isArray(state?.queue.items) && Array.isArray(next.queue.items) &&
      state.queue.items.length !== next.queue.items.length;
    const keepPreview = sameTrack && state.mode === 'player' && next.mode === 'player' &&
      (queueSizeChanged || state.queue.shuffle !== next.queue.shuffle || state.queue.repeat !== next.queue.repeat) &&
      ['started', 'isPlaying', 'wantPlay', 'outputSocketId'].every(k => state.playback?.[k] === next.playback?.[k]);
    absorbState(next, keepPreview);
  });
  SocketClient.on('player:now', (payload) => {
    if (view.readingBlockStatus) view.readingBlockStatus = false;
    now = payload || null;
    if (now) {
      // 全文只由 now 負責：換歌單後，已離開佇列的列不會再用摘要覆蓋。
      const { parsedLyrics: _activeLyrics, ...rowSummary } = now;
      known.set(now.key, { ...known.get(now.key), ...rowSummary });
    }
    renderNow();
    // Invalidate the preview before painting this snapshot, even if playback is paused.
    renderOutput();
    renderPreview();
    reconcile();
  });
  SocketClient.on('player:mode', (payload) => switcher.fromServer(payload?.mode));
  SocketClient.on('player:offset', (payload) => {
    if (now && payload && payload.key === now.key) { now.offsetMs = payload.offsetMs; renderOutput(); renderPreview(true); }
  });
  SocketClient.on('player:halt', (payload) => {
    if (payload && payload.key === loadedKey) stopAudio();
  });
  SocketClient.on('player:notice', (payload) => showNotice(payload));

  async function refresh() {
    const result = await send('player:get');
    if (!result.ok) return;
    now = result.now || null;
    absorbState(result.state);
    renderNow();
    renderOutput();
    const requests = await send('player:requests:get');
    if (requests.ok) absorbRequests(requests);
    loadAccount();
  }
  SocketClient.on('connection-change', (connected) => {
    if (connected) refresh();
    else {
      if (view.readingBlockStatus) view.readingBlockStatus = false;
      mayRecoverOutput = true;
      state = null;
      if (loadedKey) stopAudio();
    }
  });
  if (SocketClient.connected?.()) refresh();

  // ═══════════════════════ 提示 ═══════════════════════

  function showNotice(payload, tone = 'warn') {
    if (!payload || !els.notice) return;
    let text = payload.text || '';
    if (payload.kind === 'blocked') text = payload.reason ? t('playerMode.notice.blocked', { title: payload.title, reason: payload.reason }) : t('playerMode.notice.blockedNoReason', { title: payload.title });
    else if (payload.kind === 'failed') text = t('playerMode.notice.failed', { title: payload.title, reason: payload.reason || t('playerMode.reason.unknown') });
    else if (payload.kind === 'stopped') text = t('playerMode.notice.stopped');
    if (!text) return;
    els.notice.textContent = text;
    els.notice.classList.toggle('is-info', tone === 'info');
    els.notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { els.notice.hidden = true; }, 7000);
  }

  // ═══════════════════════ 左欄：來源 ═══════════════════════

  /** 左欄來源的封面：只接受同源網址（伺服器給的本機路由）；讀不到就拿掉，留底色。 */
  function addSourceCover(art, url) {
    if (!url || !Motion.sameOrigin(url)) return;
    const img = el('img', 'pm-src-img');
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    img.src = url;
    art.append(img);
  }

  function updatePlaylistCovers(changed) {
    if (!changed.size) return;
    for (const art of els.playlists.querySelectorAll('[data-cover-playlist-id]')) {
      if (!changed.has(art.dataset.coverPlaylistId)) continue;
      art.querySelector('.pm-src-img')?.remove();
      addSourceCover(art, changed.get(art.dataset.coverPlaylistId));
    }
  }

  function renderCacheUsage() {
    const usage = state.cache || { bytes: 0, capBytes: 0 };
    els.cacheUsage.textContent = t('playerMode.cache.usage', { used: fmtBytes(usage.bytes || 0), cap: fmtBytes(usage.capBytes || 0) });
  }

  function renderSources() {
    if (!state) return;
    els.queueCount.textContent = state.queue.items.length ? String(state.queue.items.length) : '';
    els.libraryCount.textContent = state.libraryCount ? String(state.libraryCount) : '';
    els.playlists.replaceChildren();
    // 登入後：帳號的歌單（喜歡的音樂第一個）排在貼上的連結前面。
    const accountLists = state.account?.signedIn ? (state.account.playlists || []) : [];
    accountLists.forEach((playlist, index) => {
      const row = el('div', 'pm-src pm-src--playlist pm-src--account');
      row.classList.toggle('is-active', view.kind === 'account' && view.id === playlist.id);
      const open = el('button', 'pm-src-open');
      open.type = 'button';
      const art = el('span', `pm-src-art ${playlist.kind === 'liked' ? 'pm-src-art--liked' : `pm-src-art--${(index + 3) % 6}`}`);
      art.setAttribute('aria-hidden', 'true');
      // 帳號歌單的封面：伺服器下載到本機的那份（還沒抓到、或喜歡的音樂就是底色）。
      addSourceCover(art, playlist.cover);
      open.append(art, el('span', 'pm-src-name', accountPlaylistTitle(playlist)), el('span', 'pm-src-count', playlist.count ?? ''));
      open.addEventListener('click', () => openAccountPlaylist(playlist.id));
      row.append(open);
      els.playlists.append(row);
    });
    state.playlists.forEach((playlist, index) => {
      const row = el('div', 'pm-src pm-src--playlist');
      row.classList.toggle('is-active', view.kind === 'playlist' && view.id === playlist.id);
      const open = el('button', 'pm-src-open');
      open.type = 'button';
      const art = el('span', `pm-src-art pm-src-art--${index % 6}`);
      art.dataset.coverPlaylistId = playlist.id;
      art.setAttribute('aria-hidden', 'true');
      // 第一首已經在暫存裡的歌的封面（本機路由；伺服器只給本機的）。沒有就是漸層底色。
      addSourceCover(art, playlist.cover);
      open.append(art, el('span', 'pm-src-name', playlist.title), el('span', 'pm-src-count', playlist.count));
      open.addEventListener('click', () => openPlaylist(playlist.id));
      const acts = el('span', 'pm-src-acts');
      acts.append(
        iconButton('refresh', t('playerMode.playlist.refresh'), () => refreshPlaylist(playlist)),
        iconButton('remove', t('playerMode.playlist.remove'), () => removePlaylist(playlist)),
      );
      row.append(open, acts);
      els.playlists.append(row);
    });
    els.playlistsEmpty.hidden = state.playlists.length > 0 || accountLists.length > 0;
    screen.querySelectorAll('[data-pm-view]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.pmView === view.kind);
    });
    renderAccount();
    renderCacheUsage();
  }

  screen.querySelectorAll('[data-pm-view]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.pmView === 'library') openLibrary();
      else openQueue();
    });
  });

  function setListView(next) {
    // 離開搜尋時中止串流，讓正在看的清單不受晚到的結果或錯誤影響。
    const previous = searchController;
    searchController = null;
    view = next;
    previous?.abort();
  }

  function openQueue() {
    setListView({ kind: 'queue', id: null, query: '' });
    viewItems = [];
    renderAll();
  }

  async function openPlaylist(id) {
    const opening = { kind: 'playlist', id, query: '', readingBlockStatus: true };
    setListView(opening);
    viewItems = [];
    renderList(t('playerMode.list.loading'));
    renderSources();
    const result = await send('player:playlist:get', { id });
    if (view !== opening) return;
    if (!result.ok) { openQueue(); return; }
    viewItems = result.playlist.items;
    // A newer playback snapshot can arrive while this list is opening. Only
    // reconcile an explicit block-state change when no such snapshot won during
    // this read; never write that display decision into the shared row cache.
    const sameAuthority = opening.readingBlockStatus;
    opening.readingBlockStatus = false;
    for (const item of viewItems) {
      const cached = known.get(item.key);
      if (!cached) {
        known.set(item.key, item);
      } else if (sameAuthority && confirmedRowStatus(cached.status) && confirmedRowStatus(item.status)
          && (cached.status === 'blocked') !== (item.status === 'blocked')) {
        (opening.confirmedBlockRows ||= new WeakMap()).set(item, cached);
      }
    }
    renderAll();
  }

  async function openLibrary() {
    const requestedView = { kind: 'library', id: null, query: '' };
    setListView(requestedView);
    viewItems = [];
    renderList(t('playerMode.list.loading'));
    renderSources();
    const result = await send('player:library:list');
    if (view !== requestedView) return;
    viewItems = result.ok ? result.items : [];
    for (const item of viewItems) known.set(item.key, item);
    renderAll();
  }

  async function openAccountPlaylist(id) {
    const requestedView = { kind: 'account', id, query: '' };
    setListView(requestedView);
    viewItems = [];
    renderList(t('playerMode.list.loading'));
    renderSources();
    let data = {};
    try {
      const res = await PinAuth.fetchWithPin(`/api/player/account/playlists/${encodeURIComponent(id)}/open`, { method: 'POST' });
      data = await res.json().catch(() => ({}));
    } catch (_) { data = { code: 'PLAYLIST_READ_FAILED' }; }
    // A → B → A can leave an older request for the same playlist in flight.
    if (view !== requestedView) return;
    if (!data.success) {
      renderList(t(data.code === 'EMPTY_PLAYLIST' ? 'playerMode.empty.playlist' : 'playerMode.account.list.openFailed'));
      return;
    }
    view.title = data.playlist.title || '';
    viewItems = data.playlist.items;
    for (const item of viewItems) if (!known.has(item.key)) known.set(item.key, item);
    renderAll();
  }

  // ═══════════════════════ 登入 YouTube Music ═══════════════════════
  // 狀態從伺服器來（player:state 的 account，只有狀態與代碼）；操作走受保護、只給本機的路由。

  let accountLocal = true;     // 不是這台電腦上的面板（例如從區網開的）：整塊不顯示
  let accountBusy = false;

  function accountPlaylistTitle(playlist) {
    if (playlist?.kind === 'liked') return t('playerMode.account.liked');
    return playlist?.title || t('playerMode.account.untitled');
  }

  const ACCOUNT_MESSAGES = {
    'browser-missing': 'playerMode.account.msg.browserMissing',
    'browser-failed-to-start': 'playerMode.account.msg.browserFailed',
    'timed-out': 'playerMode.account.msg.timedOut',
    cancelled: 'playerMode.account.msg.cancelled',
    'protocol-error': 'playerMode.account.msg.protocolError',
    'storage-insecure': 'playerMode.account.msg.storageInsecure',
    'storage-failed': 'playerMode.account.msg.storageFailed',
    'storage-locked': 'playerMode.account.msg.storageLocked',
    'session-expired': 'playerMode.account.msg.sessionExpired',
    'sign-out-incomplete': 'playerMode.account.msg.signOutIncomplete',
    'in-progress': 'playerMode.account.msg.inProgress',
    'internal-error': 'playerMode.account.msg.internalError',
    'signed-out': 'playerMode.account.msg.signedOut',
  };
  const PLAYLIST_MESSAGES = {
    'network-error': 'playerMode.account.list.network',
    'timed-out': 'playerMode.account.list.network',
    'rate-limited': 'playerMode.account.list.slowDown',
    'cooling-down': 'playerMode.account.list.slowDown',
    'service-unavailable': 'playerMode.account.list.unavailable',
  };

  function accountMessage(account) {
    // 剛發生的結果優先；沒有的話看「為什麼現在沒登入」（例如工作階段過期、之前的登入打不開）。
    const code = account.outcome && account.outcome !== 'signed-in' ? account.outcome
      : (!account.signedIn && ['session-expired', 'storage-locked'].includes(account.code) ? account.code : null);
    if (code && ACCOUNT_MESSAGES[code]) return { text: t(ACCOUNT_MESSAGES[code]), tone: code === 'signed-out' || code === 'cancelled' ? 'info' : 'warn' };
    if (account.signedIn && account.playlistsCode) {
      return { text: t(PLAYLIST_MESSAGES[account.playlistsCode] || 'playerMode.account.list.unexpected'), tone: 'warn' };
    }
    return null;
  }

  function renderAccount() {
    const account = state?.account || {};
    const show = accountLocal && account.loaded === true;
    els.acct.hidden = !show;
    els.acctMenuBtn.hidden = !(show && account.signedIn);
    if (!show) { closeAccountMenu(); return; }
    const signingIn = !!account.signingIn;
    els.acctOut.hidden = account.signedIn || signingIn;
    els.acctWait.hidden = !signingIn;
    els.acctSignIn.disabled = accountBusy;
    els.acctCancel.disabled = accountBusy;
    const message = signingIn ? null : accountMessage(account);
    els.acctMsg.hidden = !message;
    if (message) { els.acctMsg.textContent = message.text; els.acctMsg.classList.toggle('is-info', message.tone === 'info'); }
    // 沒有作業系統的加密：照實說保存得比較不安全（或根本不存）。
    const weak = account.osEncryption === false && account.protection && account.protection !== 'os-encrypted';
    els.acctWeak.hidden = !weak;
    if (weak) els.acctWeak.textContent = t(account.protection === 'memory-only' ? 'playerMode.account.weak.memory' : 'playerMode.account.weak.file');
    els.acctMenuNote.textContent = account.playlistsLoading ? t('playerMode.account.list.loading') : t('playerMode.account.signedIn');
    if (!account.signedIn) closeAccountMenu();
  }

  async function accountRequest(pathname, method = 'POST') {
    try {
      const res = await PinAuth.fetchWithPin(pathname, { method });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'ACCOUNT_LOCAL_ONLY') { accountLocal = false; renderAccount(); }
      return { ok: res.ok, ...data };
    } catch (_) { return { ok: false }; }
  }

  async function loadAccount() {
    const data = await accountRequest('/api/player/account', 'GET');
    if (data.ok && data.account && state) { state.account = { available: !!data.account.signedIn, ...data.account }; renderSources(); }
  }

  els.acctSignIn?.addEventListener('click', async () => {
    if (accountBusy) return;
    accountBusy = true; renderAccount();
    const data = await accountRequest('/api/player/account/sign-in');
    accountBusy = false;
    if (data.account && state) state.account = { available: !!data.account.signedIn, ...data.account };
    if (!data.ok && data.code && ACCOUNT_MESSAGES[data.code] && state) state.account = { ...state.account, outcome: data.code };
    renderSources();
  });
  els.acctCancel?.addEventListener('click', () => { accountRequest('/api/player/account/cancel'); });

  function closeAccountMenu() {
    if (els.acctMenu.hidden) return;
    els.acctMenu.hidden = true;
    els.acctMenuBtn.setAttribute('aria-expanded', 'false');
  }
  els.acctMenuBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const open = els.acctMenu.hidden;
    els.acctMenu.hidden = !open;
    els.acctMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) els.acctRefresh.focus();
  });
  els.acctMenu?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeAccountMenu(); els.acctMenuBtn.focus(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...els.acctMenu.querySelectorAll('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    items[(i + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  });
  document.addEventListener('click', (event) => { if (!els.acctMenu.contains(event.target)) closeAccountMenu(); });
  els.acctRefresh?.addEventListener('click', async () => {
    closeAccountMenu();
    const data = await accountRequest('/api/player/account/playlists/refresh');
    if (data.account && state) { state.account = { available: !!data.account.signedIn, ...data.account }; renderSources(); }
  });
  els.acctSignOut?.addEventListener('click', async () => {
    closeAccountMenu();
    const data = await accountRequest('/api/player/account/sign-out');
    if (data.account && state) state.account = { available: !!data.account.signedIn, ...data.account };
    if (view.kind === 'account') openQueue(); else renderSources();
  });

  let latestPlaylistAdd = 0;
  async function addPlaylistLink(url) {
    const source = view;
    const request = ++latestPlaylistAdd;
    // 歌單仍會儲存並提示結果；慢回覆不應把人帶離新頁面或帶回上一份匯入。
    const ownsView = () => mode === 'player' && view === source && request === latestPlaylistAdd;
    showListMessage(t('playerMode.playlist.loading'));
    try {
      const res = await PinAuth.fetchWithPin('/api/player/playlists', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && data.success === false && data.code === 'PLAYLIST_ADD_SAVE_FAILED') {
        toast(t('playerMode.playlist.addSaveFailed'), 'error');
        if (ownsView()) renderAll();
        return;
      }
      if (!res.ok || !data.success) throw new Error(data.error || data.code || String(res.status));
      toast(data.existing ? t('playerMode.playlist.exists') : t('playerMode.playlist.added', { title: data.playlist.title, count: data.playlist.count }), 'success');
      if (ownsView()) openPlaylist(data.playlist.id);
    } catch (error) {
      toast(t('playerMode.playlist.failed', { message: error.message }), 'error');
      if (ownsView()) renderAll();
    }
  }

  async function refreshPlaylist(playlist) {
    try {
      const res = await PinAuth.fetchWithPin(`/api/player/playlists/${encodeURIComponent(playlist.id)}/refresh`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.code === 'PLAYLIST_REFRESH_SUPERSEDED') return;
      if (!res.ok && data.success === false && data.code === 'PLAYLIST_REFRESH_SAVE_FAILED') {
        toast(t('playerMode.playlist.refreshSaveFailed'), 'error');
        return;
      }
      if (!res.ok || !data.success) throw new Error(data.error || data.code || String(res.status));
      toast(t('playerMode.playlist.refreshed', { title: data.playlist.title }), 'success');
      if (view.kind === 'playlist' && view.id === playlist.id) openPlaylist(playlist.id);
    } catch (error) {
      toast(t('playerMode.playlist.failed', { message: error.message }), 'error');
    }
  }

  async function removePlaylist(playlist) {
    const result = await send('player:playlist:remove', { id: playlist.id });
    if (!result.ok) return;
    toast(t('playerMode.playlist.removed', { title: playlist.title }));
    if (view.kind === 'playlist' && view.id === playlist.id) openQueue();
  }

  // 收起「加入歌單連結」：關閉鈕或 Esc。清掉沒送出的字，焦點回到開啟鈕。
  function closeAddLink() {
    if (els.addLinkForm.hidden) return;
    els.addLinkForm.hidden = true;
    els.addLinkInput.value = '';
    els.addLink.focus();
  }
  document.getElementById('pm-add-link-close')?.addEventListener('click', closeAddLink);
  els.addLinkForm.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeAddLink();
  });
  els.addLink.addEventListener('click', () => {
    els.addLinkForm.hidden = !els.addLinkForm.hidden;
    if (!els.addLinkForm.hidden) els.addLinkInput.focus();
  });
  els.addLinkForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = els.addLinkInput.value.trim();
    if (!url) return;
    els.addLinkInput.value = '';
    els.addLinkForm.hidden = true;
    addPlaylistLink(url);
  });

  let cacheClearPending = false;
  els.cacheClear.addEventListener('click', async () => {
    if (cacheClearPending) return;
    cacheClearPending = true;
    // aria-disabled keeps the keyboard focus while the guard prevents duplicate requests.
    els.cacheClear.setAttribute('aria-disabled', 'true');
    els.cacheClear.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let code;
    try {
      const res = await PinAuth.fetchWithPin('/api/player/cache/clear', { method: 'POST', signal: controller.signal });
      if (res.status === 401 || res.status === 403) code = 'CACHE_CLEAR_ACCESS';
      else {
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success === true) {
          toast(t('playerMode.toast.cacheCleared'), 'success');
          return;
        }
        code = data?.code === 'PLAYER_CACHE_CLEAR_INCOMPLETE' ? data.code
          : res.ok ? 'CACHE_CLEAR_INVALID_REPLY' : 'CACHE_CLEAR_REJECTED';
      }
    } catch (_) {
      code = 'CACHE_CLEAR_NO_RESPONSE';
    } finally {
      clearTimeout(timeout);
      cacheClearPending = false;
      els.cacheClear.removeAttribute('aria-busy');
      els.cacheClear.removeAttribute('aria-disabled');
    }
    console.warn('[PlayerMode] ' + code);
    const message = code === 'CACHE_CLEAR_ACCESS' ? t('playerMode.toast.cacheClearAccess')
      : code === 'PLAYER_CACHE_CLEAR_INCOMPLETE' ? t('playerMode.toast.cacheClearIncomplete')
        : t('playerMode.toast.cacheClearUnconfirmed');
    toast(message, 'error');
  });

  // ─── 佇列搜尋框：打字就篩；Esc 先清字，再按一次離開輸入框 ───
  els.queueFilterInput?.addEventListener('input', () => {
    queueFilter = els.queueFilterInput.value;
    renderList();
  });
  els.queueFilterInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (queueFilter) clearQueueFilter(); else els.queueFilterInput.blur();
  });
  els.queueFilterClear?.addEventListener('click', () => {
    clearQueueFilter();
    els.queueFilterInput.focus();
  });

  // ─── 自動播放（佇列播完接推薦的歌）：先換畫面，伺服器說不行再換回來 ───
  els.autoplay?.addEventListener('click', async () => {
    if (!state) return;
    const value = state.autoplay === false;
    state.autoplay = value;
    els.autoplay.setAttribute('aria-checked', value ? 'true' : 'false');
    const result = await send('player:autoplay', { value });
    if (result.ok) return;
    if (state) state.autoplay = !value;
    els.autoplay.setAttribute('aria-checked', value ? 'false' : 'true');
    toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error');
  });

  // ─── 搜尋框：網址（單曲＝播放、清單＝存進我的歌單）或關鍵字 ───
  els.searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = els.search.value.trim();
    if (!text) return;
    if (/youtu\.?be|youtube\.com/i.test(text)) {
      const result = await send('player:open-url', { url: text });
      if (result.kind === 'playlist') { els.search.value = ''; addPlaylistLink(result.url); return; }
      if (result.kind === 'video') { els.search.value = ''; if (!result.ok) toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error'); return; }
    }
    runSearch(text);
  });

  async function runSearch(query) {
    if (query.length < 2 || query.length > 100 || !window.AppShared?.requestYouTubeSearch) return;
    const searchView = { kind: 'search', id: null, query };
    setListView(searchView);
    const controller = new AbortController();
    searchController = controller;
    viewItems = [];
    renderSources();
    renderList(t('playerMode.list.searching'));
    let results = [];
    try {
      await window.AppShared.requestYouTubeSearch({ query, limit: 10, requestId: `pm-search-${Date.now()}` }, (data) => {
        if (view !== searchView || controller.signal.aborted) return;
        const byId = new Map(results.map((r) => [r.videoId, r]));
        for (const r of Array.isArray(data.results) ? data.results : []) if (r?.videoId && !r.unavailable) byId.set(r.videoId, r);
        results = [...byId.values()].slice(0, 30);
        annotateSearch(results, searchView);
      }, controller);
    } catch (error) {
      if (view !== searchView || controller.signal.aborted) return;
      if (!results.length) renderList(t('playerMode.empty.searchFailed', { message: error.message }));
    } finally {
      if (searchController === controller) searchController = null;
    }
  }

  async function annotateSearch(results, searchView) {
    const items = results.map((r) => ({ key: `yt:${r.videoId}`, title: r.title, channel: r.channel, artist: r.channel, duration: r.duration }));
    const result = await send('player:annotate', { items });
    if (view !== searchView) return;
    viewItems = result.ok ? result.items : [];
    // 漸進搜尋只更新結果列，不重建目前歌詞、歌單與待決定點歌的按鈕。
    renderList();
  }

  // ═══════════════════════ 中間：正在播放＋清單 ═══════════════════════

  function statusFor(item) {
    const job = jobs.get(item.key);
    const info = rowInfo(item);
    if (info.status === 'blocked') return { text: t('playerMode.status.blocked'), cls: 'is-blocked', title: info.reason || '' };
    if (job && job.phase === 'downloading') return { text: t('playerMode.status.downloading', { percent: job.percent || 0 }), cls: 'is-busy', ring: job.percent || 0 };
    if (job) return { text: t('playerMode.status.waiting'), cls: 'is-wait', ring: -1 };
    if (info.status === 'failed') {
      const reason = info.reason || t('playerMode.reason.unknown');
      return { text: t('playerMode.status.failed', { reason }), cls: 'is-failed', title: reason };
    }
    if (info.status === 'ready') return { text: t('playerMode.status.ready'), cls: 'is-ready' };
    if (isLocalAudioUnavailable(info)) {
      return { text: t('playerMode.status.localAudioUnavailable'), cls: 'is-failed',
        title: t('playerMode.status.checkLocalAudio'), localAudioUnavailable: true };
    }
    return { text: '', cls: '' };
  }

  function isLocalAudioUnavailable(item) {
    // For normalized library rows, waiting means the service cannot resolve local audio.
    // A healthy file is already ready in the snapshot, even while the media element loads.
    return item?.source === 'library' && typeof item.key === 'string' &&
      item.key.length > 4 && item.key.startsWith('lib:') &&
      item.status === 'waiting' && item.ready !== true && item.audioUrl == null;
  }

  function confirmedRowStatus(status) {
    return status === 'blocked' || status === 'ready' || status === 'waiting' || status === 'failed';
  }

  function rowInfo(item) {
    const cached = known.get(item.key);
    const info = { ...item, ...cached };
    // Reference equality also lets a later row/queue push win after opening.
    if (cached && view.confirmedBlockRows?.get(item) === cached) {
      info.status = item.status;
      info.reason = item.reason;
    }
    return info;
  }

  function lyricTag(item) {
    const info = rowInfo(item);
    if (info.status === 'blocked') return { text: t('playerMode.tag.blocked'), cls: 'pm-tag--blocked' };
    if (!info.lyricLevel) return null;
    if (info.lyricLevel === 'none' && info.lyricsPending) return { text: t('playerMode.tag.searching'), cls: '' };
    if (info.lyricLevel === 'word') return { text: t('playerMode.tag.word'), cls: 'pm-tag--word' };
    if (info.lyricLevel === 'line') return { text: t('playerMode.tag.line'), cls: '' };
    return { text: t('playerMode.tag.none'), cls: 'pm-tag--none' };
  }

  function currentListItems() {
    return view.kind === 'queue' ? (state?.queue.items || []) : viewItems;
  }

  function showListMessage(text) { renderList(text); }

  function emptyState(text, icon, busy) {
    const box = el('div', `pm-empty${busy ? ' is-busy' : ''}`);
    const ic = el('span', 'pm-empty-ic');
    ic.setAttribute('aria-hidden', 'true');
    ic.innerHTML = ICONS[icon] || ICONS.note;
    box.append(ic, el('p', '', text));
    return box;
  }

  // ─── 佇列搜尋：歌名、歌手、點歌人，不分大小寫；簡繁用同一個簡轉繁字典比（字典沒載好時照原字比） ───
  let foldKicked = false;
  function foldText(text) {
    const lower = String(text || '').toLowerCase();
    const conv = window.AppShared?.lyricS2T;
    if (!conv || typeof conv.fold !== 'function') return lower;
    if (!foldKicked && typeof conv.ready === 'function' && !conv.ready() && typeof conv.ensure === 'function') {
      foldKicked = true;
      Promise.resolve(conv.ensure()).then(() => { if (queueFilter.trim()) renderList(); }).catch(() => {});
    }
    const folded = conv.fold(lower);
    return typeof folded === 'string' ? folded : lower;
  }

  function queueMatcher(text) {
    const lower = text.trim().toLowerCase();
    const folded = foldText(lower);
    return (item) => {
      const hay = [item.title, item.artist, item.requestedBy?.name].filter(Boolean).join('\n');
      return hay.toLowerCase().includes(lower) || foldText(hay).includes(folded);
    };
  }

  function clearQueueFilter({ render = true } = {}) {
    queueFilter = '';
    if (els.queueFilterInput) els.queueFilterInput.value = '';
    if (render) renderList();
  }

  function renderList(message) {
    if (view.kind !== 'queue' && queueFilter) clearQueueFilter({ render: false });
    const all = message ? [] : currentListItems();
    const filtering = !message && view.kind === 'queue' && !!queueFilter.trim();
    // 篩選時每一列帶著它在佇列裡原本的號碼（不重新編號）
    let rows = all.map((item, index) => ({ item, index }));
    if (filtering) {
      const matches = queueMatcher(queueFilter);
      rows = rows.filter(({ item }) => matches(item));
    }
    const titles = {
      queue: t('playerMode.view.queue'),
      library: t('playerMode.view.library'),
      search: t('playerMode.view.search', { query: view.query }),
      playlist: (state?.playlists.find((pl) => pl.id === view.id) || {}).title || '',
      account: accountPlaylistTitle((state?.account?.playlists || []).find((pl) => pl.id === view.id) || { title: view.title || '' }),
    };
    els.viewTitle.textContent = titles[view.kind] || '';
    els.viewSub.textContent = filtering ? t('playerMode.queueFilter.count', { shown: rows.length, total: all.length })
      : all.length ? t('playerMode.view.count', { count: all.length }) : '';
    els.list.replaceChildren();
    renderQueueTools(all.length, filtering);
    if (message || !rows.length) {
      const busy = !!message && (message === t('playerMode.list.loading') || message === t('playerMode.list.searching') || message === t('playerMode.playlist.loading'));
      const text = message || (filtering ? t('playerMode.queueFilter.empty') : t(view.kind === 'queue' ? 'playerMode.empty.queue'
        : view.kind === 'library' ? 'playerMode.empty.library'
          : view.kind === 'search' ? 'playerMode.empty.search' : 'playerMode.empty.playlist'));
      els.list.append(emptyState(text, busy ? 'wait' : view.kind === 'search' || filtering ? 'search' : 'note', busy));
      return;
    }
    const currentKey = state?.queue.currentKey;
    rows.forEach(({ item, index }) => els.list.append(renderRow(item, index, item.key === currentKey)));
  }

  /** 佇列搜尋框與底部的推薦歌曲：只在看播放佇列時出現（搜尋中先收起推薦）。 */
  function renderQueueTools(count, filtering) {
    const inQueue = view.kind === 'queue';
    if (els.queueFilter) els.queueFilter.hidden = !inQueue || (!count && !queueFilter);
    if (els.queueFilterClear) els.queueFilterClear.hidden = !queueFilter;
    renderRecs(inQueue && count > 0 && !filtering);
  }

  function renderRecs(show) {
    if (!els.recs) return;
    els.recs.hidden = !show || !state;
    if (els.recs.hidden) { els.recsList.replaceChildren(); return; }
    const recs = state.recommendations || {};
    els.autoplay.setAttribute('aria-checked', state.autoplay === false ? 'false' : 'true');
    const items = Array.isArray(recs.items) ? recs.items : [];
    els.recsList.replaceChildren(...items.map((item, index) => renderRow(item, index, false, { source: 'rec' })));
    const message = items.length ? '' : t(recs.loading ? 'playerMode.recs.loading' : 'playerMode.recs.empty');
    els.recsMsg.textContent = message;
    els.recsMsg.hidden = !message;
  }

  function renderIndexCell(node, index, isCurrent) {
    node.replaceChildren();
    if (isCurrent) {
      const eq = el('span', 'pm-eq');
      eq.setAttribute('aria-hidden', 'true');
      eq.append(el('i'), el('i'), el('i'));
      node.append(eq);
    } else {
      node.textContent = String(index + 1);
    }
  }

  // 進度仍逐列比對；狀態未變就保留原本的文字與進度環。換清單後舊節點可一併回收。
  const statusPaints = new WeakMap();
  function fillStatus(node, status) {
    const old = statusPaints.get(node);
    if (old && old.cls === status.cls && old.title === status.title &&
        old.text === status.text && old.ring === status.ring) return;
    node.replaceChildren();
    node.className = `pm-row-s ${status.cls}`;
    if (status.ring !== undefined) {
      const ring = el('span', `pm-ring${status.ring < 0 ? ' pm-ring--wait' : ''}`);
      ring.setAttribute('aria-hidden', 'true');
      if (status.ring >= 0) ring.style.setProperty('--pm-p', `${Math.max(0, Math.min(100, status.ring))}%`);
      node.append(ring);
    }
    if (status.text) node.append(el('span', '', status.text));
    if (status.title) node.title = status.title; else node.removeAttribute('title');
    statusPaints.set(node, status);
  }

  /** source='rec'：佇列底部的推薦歌曲（點了＝立刻播放，像搜尋結果；沒有佇列號碼）。 */
  function renderRow(item, index, isCurrent, { source = 'view' } = {}) {
    const fromRec = source === 'rec';
    const row = el('div', 'pm-row');
    row.dataset.key = item.key;
    row.setAttribute('role', 'listitem');
    row.classList.toggle('is-current', isCurrent);
    const info = rowInfo(item);
    row.classList.toggle('is-blocked', info.status === 'blocked');
    const idx = el('span', 'pm-row-i');
    if (!fromRec) renderIndexCell(idx, index, isCurrent);
    const main = el('button', 'pm-row-main');
    main.type = 'button';
    main.append(el('span', 'pm-row-t', item.title));
    // 觀眾點的歌：標出是誰點的（聊天室／忠誠點數）
    if (item.requestedBy?.name) {
      main.classList.add('has-req');
      const req = el('span', `pm-row-req${item.requestedBy.source === 'channel-points' ? ' is-points' : ''}`, t('playerMode.requests.requestedBy', { name: item.requestedBy.name }));
      req.title = item.requestedBy.source === 'channel-points' ? t('playerMode.requests.source.pointsPlain') : t('playerMode.requests.source.chat');
      main.append(req);
    }
    if (isCurrent) main.setAttribute('aria-current', 'true');
    main.addEventListener('click', () => (fromRec ? send('player:play-now', { item }) : playFromView(item)));
    const tag = lyricTag(item);
    const tagEl = el('span', `pm-tag ${tag ? tag.cls : 'is-empty'}`, tag ? tag.text : '');
    const statusEl = el('span', 'pm-row-s');
    statusEl.dataset.statusKey = item.key;
    fillStatus(statusEl, statusFor(item));
    const acts = el('span', 'pm-row-acts');
    if ((fromRec || view.kind !== 'queue') && info.status !== 'blocked') acts.append(iconButton('enqueue', t('playerMode.action.enqueue'), () => enqueue(item)));
    if (item.key.startsWith('yt:') && info.status === 'ready') acts.append(iconButton('library', t('playerMode.action.addLibrary'), () => addToLibrary(item)));
    if (!fromRec && view.kind === 'queue' && !isCurrent) acts.append(iconButton('remove', t('playerMode.action.removeFromQueue'), () => removeFromQueue(item)));
    if (item.canBlacklist && info.status !== 'blocked') acts.append(iconButton('block', t('playerMode.action.blacklist'), () => addToBlacklist(item), 'is-danger'));
    row.classList.toggle('has-acts', acts.childElementCount > 0);
    row.append(idx, main, el('span', 'pm-row-a', item.artist || ''), tagEl, statusEl,
      el('span', 'pm-row-d', item.duration ? fmtTime(item.duration) : ''), acts);
    return row;
  }

  /** 只更新狀態欄（下載進度每秒變好幾次，不必整份清單重畫）。 */
  function renderStatuses(retiredKey, progressKey) {
    // Active progress only changes the job's cells; lifecycle and general refreshes still use the whole list.
    let nodes;
    if (progressKey) {
      nodes = els.list.querySelectorAll(`[data-status-key="${CSS.escape(progressKey)}"]`);
    } else if (retiredKey) {
      nodes = Array.from(els.list.querySelectorAll('.pm-row-s.is-busy, .pm-row-s.is-wait'))
        .filter((node) => node.dataset.statusKey === retiredKey);
    } else {
      nodes = els.list.querySelectorAll('[data-status-key]');
    }
    if (nodes.length) {
      // 下載進度一秒可能更新多次。同一輪只整理一次，重複 key 保留原 find() 的第一筆。
      const byKey = new Map();
      const remaining = new Set(Array.from(nodes, (node) => node.dataset.statusKey));
      for (const item of currentListItems()) {
        const key = item.key;
        if (remaining.delete(key)) byKey.set(key, item);
        if (!remaining.size) break;
      }
      nodes.forEach((node) => {
        const key = node.dataset.statusKey;
        fillStatus(node, statusFor(byKey.get(key) || { key }));
      });
    }
    if (!retiredKey) renderNowState();
  }

  async function playFromView(item) {
    if (view.kind === 'queue') return send('player:play', { key: item.key });
    if (view.kind === 'search') return send('player:play-now', { item });
    const result = await send('player:play-items', { items: viewItems, startKey: item.key });
    if (result.ok) openQueue();
    return result;
  }

  async function enqueue(item) {
    const result = await send('player:enqueue', { item });
    if (result.ok) toast(t('playerMode.toast.enqueued'));
  }

  async function addToLibrary(item) {
    try {
      const res = await PinAuth.fetchWithPin('/api/player/library-add', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: item.key }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) toast(t('playerMode.toast.libraryAdded', { title: data.title }), 'success');
      else if (data.code === 'ALREADY_IN_LIBRARY') toast(t('playerMode.toast.libraryExists', { title: data.title || item.title }), 'info');
      else if (data.code === 'NOT_READY') toast(t('playerMode.toast.libraryNotReady'), 'info');
      else throw new Error(data.error || data.code || String(res.status));
    } catch (error) {
      toast(t('playerMode.toast.failed', { message: error.message }), 'error');
    }
  }

  async function removeFromQueue(item) {
    const result = await send('player:queue:remove', { key: item.key });
    if (!result.ok && result.code === 'IS_CURRENT') toast(t('playerMode.toast.removeCurrent'), 'info');
    else if (!result.ok && result.code !== 'NOT_FOUND') toast(t('playerMode.toast.failed', { message: result.error || result.code || '' }), 'error');
  }

  async function addToBlacklist(item) {
    const requestView = view;
    const result = await send('player:blacklist:add', { key: item.key });
    if (!result.ok) {
      toast(t('playerMode.toast.failed', { message: result.error || result.code || '' }), 'error');
      return;
    }
    toast(result.exists ? t('playerMode.toast.blacklistExists') : t('playerMode.toast.blacklisted'), 'success');
    // 佇列由伺服器推送。其他清單只重查這首：批次 annotate 有筆數上限，不能拿回覆取代清單。
    if (view !== requestView || view.kind === 'queue' || !viewItems.some((row) => row.key === item.key)) return;
    const refreshed = await send('player:annotate', { items: [item] });
    const row = refreshed.ok && Array.isArray(refreshed.items) ? refreshed.items[0] : null;
    if (view !== requestView || row?.key !== item.key || row.status !== 'blocked' ||
      !viewItems.some((entry) => entry.key === item.key)) return;
    const blocked = { status: row.status, reason: row.reason };
    viewItems = viewItems.map((entry) => entry.key === item.key ? { ...entry, ...blocked } : entry);
    if (known.has(item.key)) known.set(item.key, { ...known.get(item.key), ...blocked });
    renderAll();
  }

  function renderNowState() {
    if (!els.state) return;
    const status = now ? statusFor(now) : null;
    const localUnavailable = status?.localAudioUnavailable === true;
    els.state.classList.toggle('is-local-audio-unavailable', localUnavailable);
    const text = !now || (now.ready && loadedKey === now.key) ? ''
      : localUnavailable ? status.title : status.text;
    if (!localUnavailable || els.state.textContent !== text) els.state.textContent = text;
  }

  let shownTrackKey;
  function renderNowCover() {
    // 只用本機的封面（播放暫存裡的縮圖）；不是同源的網址一律不載入，用穩定的底色。
    const coverUrl = now?.cover && Motion.sameOrigin(now.cover) ? now.cover : '';
    Motion.swapCover(els.art, coverUrl);
    [els.barArt, els.fullArt].forEach((art) => { if (art) Motion.swapCover(art, coverUrl); });
    const trackKey = now ? `${now.key}|${now.cover || ''}` : null;
    if (trackKey !== shownTrackKey) { shownTrackKey = trackKey; ambient.setTrack(now); }
  }

  function renderNow() {
    const has = !!now;
    screen.classList.toggle('pm-has-now', has);
    Motion.swapText(els.title, has ? now.title : t('playerMode.now.none'));
    Motion.swapText(els.artist, has ? (now.artist || '') : t('playerMode.empty.hint'));
    renderNowCover();
    if (els.barTitle) els.barTitle.textContent = has ? now.title : t('playerMode.now.none');
    if (els.barArtist) els.barArtist.textContent = has ? (now.artist || '') : '';
    if (els.fullTitle) els.fullTitle.textContent = has ? now.title : t('playerMode.now.none');
    if (els.fullArtist) els.fullArtist.textContent = has ? (now.artist || '') : '';
    els.nowAdd.hidden = !(has && now.key.startsWith('yt:') && now.ready);
    renderNowState();
    renderTransport();
    renderProgress();
  }

  function renderTransport() {
    renderAlignAvailability();
    const playing = !!state?.playback?.isPlaying;
    screen.classList.toggle('is-playing', playing && mode === 'player');
    els.play.innerHTML = playing ? ICONS.pause : ICONS.play;
    const label = playing ? t('playerMode.transport.pause') : t('playerMode.transport.play');
    els.play.title = label;
    els.play.setAttribute('aria-label', label);
    const repeat = state?.queue.repeat || 'off';
    els.repeat.classList.toggle('is-on', repeat !== 'off');
    els.repeat.dataset.repeat = repeat;
    const repeatLabel = t(repeat === 'one' ? 'playerMode.transport.repeatOne' : repeat === 'all' ? 'playerMode.transport.repeatAll' : 'playerMode.transport.repeatOff');
    els.repeat.title = repeatLabel;
    els.repeat.setAttribute('aria-label', repeatLabel);
    els.shuffle.classList.toggle('is-on', !!state?.queue.shuffle);
    els.shuffle.setAttribute('aria-pressed', state?.queue.shuffle ? 'true' : 'false');
    const disabled = !now;
    [els.play, els.prev, els.next].forEach((button) => { button.disabled = disabled && !(state?.queue.items.length); });
  }

  function renderProgress() {
    const duration = loadedKey && Number.isFinite(audio.duration) ? audio.duration : (now?.duration || 0);
    const current = ownsOutput() ? audio.currentTime : (state?.playback?.currentTime || 0);
    els.timeTotal.textContent = fmtTime(duration);
    els.seek.disabled = !ownsOutput();
    if (!seeking) {
      // 拖曳時由 input 一起顯示滑頭、時間與填色，不用尚未跳轉的音訊位置蓋回。
      els.timeCur.textContent = fmtTime(current);
      els.seek.max = String(Math.max(1, Math.round(duration * 10)));
      els.seek.value = String(Math.round(current * 10));
      els.seek.style.setProperty('--pm-fill', `${duration ? Math.min(100, (current / duration) * 100) : 0}%`);
    }
  }

  // 一次拖曳只屬於按下時載入的音檔；換歌又換回同曲也算不同次載入。
  els.seek.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && event.isPrimary) seekGesture = { generation: audioGeneration, pointerId: event.pointerId };
  });
  function finishSeekPointer(event) {
    const gesture = seekGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (event.type === 'pointercancel') gesture.cancelled = true;
    // 滑桿原生的 change 可能在 pointerup 之後才發，讓它先判斷原手勢。
    setTimeout(() => {
      if (seekGesture !== gesture) return;
      seekGesture = null;
      seeking = false;
      renderProgress();
    }, 0);
  }
  window.addEventListener('pointerup', finishSeekPointer, true);
  window.addEventListener('pointercancel', finishSeekPointer, true);
  els.seek.addEventListener('input', () => {
    seekGesture ||= { generation: audioGeneration };
    if (!loadedKey || seekGesture.cancelled || seekGesture.generation !== audioGeneration) return;
    seeking = true;
    const time = Number(els.seek.value) / 10;
    els.timeCur.textContent = fmtTime(time);
    els.seek.style.setProperty('--pm-fill', `${(Number(els.seek.value) / Number(els.seek.max || 1)) * 100}%`);
  });
  els.seek.addEventListener('change', () => {
    const gesture = seekGesture;
    seekGesture = null;
    seeking = false;
    if (mode !== 'player' || !ownsOutput() || !loadedKey || !audioReady ||
        (gesture && (gesture.cancelled || gesture.generation !== audioGeneration))) {
      renderProgress();
      return;
    }
    commitPlayerSeek(Number(els.seek.value) / 10);
  });

  function commitPlayerSeek(time) {
    audio.currentTime = time;
    SocketClient.send('player:seek', { key: loadedKey, time });
    SocketClient.send('player:sync', { key: loadedKey, currentTime: time, duration: audio.duration || 0, seeking: true });
  }

  // A handled shortcut must never fall through to the hidden live transport.
  function handleSeekShortcut(delta) {
    if (switcher.pending()) return true;
    if (mode !== 'player') return false;
    const dragging = seeking || seekGesture?.generation === audioGeneration;
    if (!canAlignCurrentLine() || state?.queue?.currentKey !== loadedKey
        || startPending || dragging || !Number.isFinite(delta)) return true;
    const duration = audio.duration;
    const current = audio.currentTime;
    if (!(Number.isFinite(duration) && duration > 0 && Number.isFinite(current))) return true;
    const target = Math.max(0, Math.min(duration, current + delta));
    if (target !== current) {
      commitPlayerSeek(target);
      renderProgress();
    }
    return true;
  }

  // Only the in-window play/pause shortcut uses this; the desktop media key is separate.
  function handlePanelPlayShortcut(event, nativeSpace) {
    const pending = switcher.pending();
    if (!pending && mode !== 'player') return false;
    const committed = !pending && switcher.knowsServer();
    const control = nativeSpace && event.target?.closest?.(
      'button, input, select, textarea, a[href], summary, [role="button"], [role="checkbox"], [role="radio"], [role="switch"]');
    if (control) {
      const live = window.AppShared?.dom;
      // Live may still hold focus just after a mode switch. Never activate either hidden transport.
      if (control === live?.btnPlay || control === live?.miniBtnPlay) return true;
      if (control !== els.play || committed) return 'native';
      return true;
    }
    if (committed && !event.repeat && els.play && !els.play.disabled) els.play.click();
    return true;
  }

  els.play.addEventListener('click', async () => {
    if (state?.playback.started) {
      if (state.playback.isPlaying) {
        await send('player:toggle', { playing: false });
      } else if (state.playback.outputSocketId) {
        // Restart sound only in the renderer that owns it.
        await send('player:toggle', { playing: true });
      } else {
        mayRecoverOutput = true;
        const result = await send('player:toggle', { playing: true });
        if (result.ok && audioReady && shouldOpenOutput()) requestStart();
      }
      return;
    }
    if (!now && state?.queue.items.length) { send('player:play', { key: state.queue.items[0].key }); return; }
    const result = await send('player:toggle', { playing: !(state?.playback.wantPlay) });
    if (result.ok && audioReady && state?.playback.wantPlay) requestStart();
  });
  els.prev.addEventListener('click', () => {
    // 播超過三秒按上一首＝回到這首開頭
    if (ownsOutput() && loadedKey && audio.currentTime > 3) {
      audio.currentTime = 0;
      SocketClient.send('player:seek', { key: loadedKey, time: 0 });
      return;
    }
    send('player:prev');
  });
  els.next.addEventListener('click', () => send('player:next'));
  els.shuffle.addEventListener('click', () => send('player:shuffle', { value: !state?.queue.shuffle }));
  els.repeat.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    const current = state?.queue.repeat || 'off';
    send('player:repeat', { value: order[(order.indexOf(current) + 1) % order.length] });
  });
  els.nowAdd.addEventListener('click', () => { if (now) addToLibrary(now); });

  (function initVolume() {
    let saved = 80;
    try { const value = Number(localStorage.getItem(VOLUME_KEY)); if (Number.isFinite(value) && value >= 0 && value <= 100 && localStorage.getItem(VOLUME_KEY) !== null) saved = value; } catch (_) { /* 無痕模式 */ }
    els.volume.value = String(saved);
    const apply = () => {
      audio.volume = Number(els.volume.value) / 100;
      els.volume.style.setProperty('--pm-fill', `${els.volume.value}%`);
    };
    apply();
    els.volume.addEventListener('input', () => {
      apply();
      try { localStorage.setItem(VOLUME_KEY, els.volume.value); } catch (_) { /* 無痕模式 */ }
    });
  }());

  // ═══════════════════════ 右欄：歌詞輸出 ═══════════════════════

  function timedLines() {
    return Array.isArray(now?.parsedLyrics) ? now.parsedLyrics.filter((line) => line && Number.isFinite(line.time) && line.text) : [];
  }

  function currentMs() { return loadedKey ? audio.currentTime * 1000 : 0; }

  function lineIndexAt(lines, adjusted) {
    let index = -1;
    for (let i = 0; i < lines.length; i++) { if (lines[i].time <= adjusted) index = i; else break; }
    return index;
  }

  function wordStart(line, word) {
    if (Number.isFinite(word.start)) return line.time + word.start;
    if (Number.isFinite(word.time)) return word.time >= line.time ? word.time : line.time + word.time;
    return null;
  }

  // 歌詞預覽：整首的句子排成一串，目前這句捲到中間並放大；逐字歌詞的這一句照每個字的時間填色
  // （沒有逐字時間的句子用整句的長度當一次填完）。暫停時填色停住，播放、拖進度、改偏移時重新對時。
  const LINE_H = 50;
  let builtKey = '';

  // 簡轉繁：跟直播的歌詞預覽、OBS 同一個設定與規則（AppShared.lyricS2T，日文歌不轉）。只轉顯示的字，不動原文。
  // 字典第一次要用時才載入，載好重畫一次。
  let s2tKicked = false;
  const s2t = () => window.AppShared?.lyricS2T || null;
  function s2tTag() {
    const conv = s2t();
    if (!conv || !conv.enabled()) return 's';
    if (!conv.ready()) {
      if (!s2tKicked) { s2tKicked = true; conv.ensure().then(() => { builtKey = ''; lastPreviewKey = ''; renderPreview(true); }); }
      return 's';
    }
    return 't';
  }
  function showLine(line, lines) {
    const conv = s2t();
    return conv ? conv.convert(String(line?.text || ''), null, lines) : String(line?.text || '');
  }
  function showWord(text, line, lines) {
    const conv = s2t();
    return conv ? conv.convert(String(text || ''), line.text, lines) : String(text || '');
  }
  let shownIndex = null;
  let lastPreviewKey = '';

  function buildLines(lines) {
    const key = `${now?.key}|${lines.length}|${now?.lyricLevel}|${now?.lyricsPending ? 1 : 0}|${lines[0]?.text || ''}|${lines[lines.length - 1]?.text || ''}|${s2tTag()}`;
    if (key === builtKey) return;
    builtKey = key;
    shownIndex = null;
    els.lines.classList.add('is-reset');
    els.lines.replaceChildren(...lines.map((line) => {
      const li = el('li');
      li.append(el('span', '', showLine(line, lines)));
      return li;
    }));
    const empty = !lines.length;
    els.linesEmpty.hidden = !empty;
    els.linesEmpty.textContent = !empty ? '' : !now ? t('playerMode.empty.hint') : !now.ready ? t('playerMode.lyrics.waiting') : now.lyricsPending ? t('playerMode.lyrics.searching') : t('playerMode.lyrics.none');
    void els.lines.offsetWidth;
  }

  function fillLine(li, line, next, adjusted, lines) {
    const span = li.firstChild;
    const end = next ? next.time : line.time + 4000;
    const words = Array.isArray(line.words) ? line.words : [];
    // 中間詞延續到下一個起點（同 KTV 的連續掃色）；尾詞才用來源的實際收音時間。
    const last = words[words.length - 1];
    const lastStart = last && wordStart(line, last);
    const lastEnd = Number.isFinite(lastStart) && lastStart >= line.time && Number.isFinite(last.duration) && last.duration > 0
      ? lastStart + last.duration : null;
    const hasLastEnd = Number.isFinite(lastEnd);
    const finalEnd = hasLastEnd ? Math.min(lastEnd, next ? next.time : Infinity) : end;
    const singleWindow = words.length === 1 && hasLastEnd && last.text === line.text;
    const timed = words.length > 1 && words.every((word) => wordStart(line, word) !== null);
    const parts = timed
      ? words.map((word, i) => ({
        text: showWord(word.text, line, lines),
        start: wordStart(line, word),
        end: i + 1 < words.length ? wordStart(line, words[i + 1]) : finalEnd,
      }))
      : [{ text: showLine(line, lines), start: singleWindow ? lastStart : line.time, end: singleWindow ? finalEnd : end }];
    span.replaceChildren(...parts.map((part) => {
      const w = el('span', 'pm-w', part.text);
      if (adjusted >= part.end) w.classList.add('is-done');
      else {
        const dur = Math.max(0.05, (part.end - part.start) / 1000);
        w.style.setProperty('--pm-d', `${dur}s`);
        w.style.setProperty('--pm-s', `${(part.start - adjusted) / 1000}s`);
        w.classList.add('is-filling');
      }
      return w;
    }));
  }

  function renderPreview(force) {
    const lines = timedLines();
    buildLines(lines);
    const adjusted = currentMs() + (now?.offsetMs || 0);
    const index = lineIndexAt(lines, adjusted);
    const previewKey = `${builtKey}|${index}`;
    if (!force && previewKey === lastPreviewKey) return;
    lastPreviewKey = previewKey;
    const items = els.lines.children;
    if (shownIndex !== null && items[shownIndex]) {
      items[shownIndex].classList.remove('is-cur');
      items[shownIndex].firstChild.style.fontSize = '';
      items[shownIndex].firstChild.textContent = lines[shownIndex] ? showLine(lines[shownIndex], lines) : '';
    }
    shownIndex = index >= 0 ? index : null;
    if (index >= 0 && items[index]) {
      items[index].classList.add('is-cur');
      if (now?.lyricLevel === 'word') fillLine(items[index], lines[index], lines[index + 1], adjusted, lines);
      fitCurrentLine(items[index].firstChild);
    }
    centerLine(index);
    if (els.lines.classList.contains('is-reset')) requestAnimationFrame(() => els.lines.classList.remove('is-reset'));
  }

  // 目前這句放不下一行時換行；兩行還放不下就一點一點縮字（最小 15px），整句一定看得到、不截成「…」
  const CUR_MIN_FONT = 15;
  function fitCurrentLine(span) {
    span.style.fontSize = '';
    let size = parseFloat(getComputedStyle(span).fontSize) || 23;
    while (size > CUR_MIN_FONT && span.offsetHeight > size * 1.3 * 2 + 2) {
      size -= 1;
      span.style.fontSize = `${size}px`;
    }
  }

  // 句子高度不一定一樣（目前這句可能換成兩行），所以照實際位置把這句捲到正中間；還沒開唱時第一句排在中間下面一格
  function centerLine(index) {
    const boxH = els.lines.parentElement?.clientHeight || 0;
    const li = index >= 0 ? els.lines.children[index] : null;
    const y = li ? boxH / 2 - (li.offsetTop + li.offsetHeight / 2) : boxH / 2 + LINE_H / 2;
    els.lines.style.setProperty('--pm-lines-y', `${Math.round(y)}px`);
  }

  // 右欄寬度變了（視窗縮放）：換行與置中要重算
  if (typeof ResizeObserver === 'function' && els.lines.parentElement) {
    let lastW = 0;
    let lastH = 0;
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect?.width || 0);
      const h = Math.round(entries[0]?.contentRect?.height || 0);
      if (!w || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;
      if (shownIndex !== null && els.lines.children[shownIndex]) fitCurrentLine(els.lines.children[shownIndex].firstChild);
      centerLine(shownIndex === null ? -1 : shownIndex);
    }).observe(els.lines.parentElement);
  }

  // 對時：播放／暫停／拖進度後，填色從現在的位置重新開始
  ['play', 'seeked'].forEach((name) => audio.addEventListener(name, () => renderPreview(true)));

  function canAlignCurrentLine() {
    // Secondary panels have no live audio clock. A server snapshot can also be stale.
    return mode === 'player' && !!now && loadedKey === now.key && audioReady && ownsOutput();
  }

  function renderAlignAvailability() {
    els.align.disabled = !canAlignCurrentLine() || !timedLines().length;
  }

  function renderOutput(keepPreview = false) {
    const has = !!now;
    const level = now?.lyricLevel || 'none';
    els.lyricsStatus.textContent = !has ? '' : !now.ready
      ? t(isLocalAudioUnavailable(now) ? 'playerMode.status.localAudioUnavailable' : 'playerMode.lyrics.waiting')
      : level === 'word' ? t('playerMode.lyrics.word') : level === 'line' ? t('playerMode.lyrics.line')
      : now.lyricsPending ? t('playerMode.lyrics.searching') : t('playerMode.lyrics.none');
    // 先播、歌詞還在背景找：不標成「沒有歌詞」
    els.lyricsStatus.classList.toggle('is-missing', has && now.ready && level === 'none' && !now.lyricsPending);
    els.swap.disabled = !has;
    const offset = has ? (now.offsetMs || 0) / 1000 : 0;
    els.offsetValue.textContent = t('playerMode.offset.value', { value: `${offset >= 0 ? '+' : '−'}${Math.abs(offset).toFixed(2)}` });
    screen.querySelectorAll('[data-pm-offset]').forEach((button) => { button.disabled = !has; });
    renderAlignAvailability();
    els.offsetReset.disabled = !has;
    renderOutSub();
    if (!keepPreview) {
      lastPreviewKey = '';
      builtKey = '';
    }
  }

  screen.querySelectorAll('[data-pm-offset]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!now) return;
      send('player:offset', { key: now.key, op: 'adjust', value: Math.round(Number(button.dataset.pmOffset) * 1000) });
    });
  });
  els.offsetReset.addEventListener('click', () => { if (now) send('player:offset', { key: now.key, op: 'reset' }); });
  els.align.addEventListener('click', () => {
    if (!canAlignCurrentLine()) return;
    const lines = timedLines();
    if (!now || !lines.length) { toast(t('playerMode.offset.noLine'), 'info'); return; }
    const nowMs = currentMs();
    const adjusted = nowMs + (now.offsetMs || 0);
    const index = lineIndexAt(lines, adjusted);
    // 「這一句」＝正在唱的那句；歌詞早了一點時下一句也可能才是剛開口的那句，取離現在最近的一句。
    const candidates = [lines[Math.max(0, index)], lines[index + 1]].filter(Boolean);
    const target = candidates.reduce((best, line) => (Math.abs(line.time - adjusted) < Math.abs(best.time - adjusted) ? line : best), candidates[0]);
    send('player:offset', { key: now.key, op: 'set', value: Math.round(target.time - nowMs) });
  });
  els.swap.addEventListener('click', () => {
    if (!now || !window.LyricPicker?.open) return;
    const key = now.key;
    window.LyricPicker.open({ id: key, title: now.title, artist: now.artist, duration: now.duration }, {
      float: true,
      onApply: async (candidate) => {
        const result = await send('player:lyrics:set', { key, lyrics: candidate.lyrics, lyricsType: candidate.type, source: candidate.source });
        if (result.ok) toast(t('playerMode.lyrics.applied', { source: candidate.sourceLabel || candidate.source || '' }), 'success');
      },
    });
  });

  // ─── 動畫：快捷模板當磚塊，「全部模板」列出所有模板；換的是同一份歌詞設定 ───
  function templateName(id) {
    return window.QuickTemplates?.templateName ? window.QuickTemplates.templateName(id) : id;
  }

  /** 模板預覽：模板選擇器的同一批小預覽圖；沒有預覽圖的模板（自訂模板）用字示意。 */
  function thumbFor(id) {
    const thumb = el('span', 'pm-tile-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    const fallback = () => {
      thumb.replaceChildren();
      thumb.classList.add('is-text');
      const b = el('b', '', 'Aa');
      thumb.append(b);
    };
    if (/^[a-z0-9_-]+$/i.test(id)) {
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', fallback, { once: true });
      img.src = `/assets/template-previews/${encodeURIComponent(id)}.webp`;
      thumb.append(img);
    } else fallback();
    return thumb;
  }

  function tileIds() {
    const available = window.LyricTemplates?.available?.() || [];
    const ids = [];
    for (const id of window.QuickTemplates?.slots?.() || []) if (id && available.includes(id) && !ids.includes(id)) ids.push(id);
    for (const id of available) { if (ids.length >= 5) break; if (!ids.includes(id)) ids.push(id); }
    return ids.slice(0, 5);
  }

  function selectTemplate(id) {
    // user:false：不觸發「記住每首歌的模板」（那會寫直播清單裡的歌）。
    window.LyricTemplates?.select?.(id, { user: false });
    renderTiles();
  }

  function renderOutSub() {
    if (!els.outSub) return;
    const id = window.LyricTemplates?.current?.();
    const parts = [];
    if (now) parts.push(els.offsetValue.textContent);
    if (id) parts.push(templateName(id));
    els.outSub.textContent = parts.join(' · ');
  }

  function renderTiles() {
    if (!els.tiles) return;
    renderOutSub();
    const current = window.LyricTemplates?.current?.();
    els.tiles.replaceChildren();
    for (const id of tileIds()) {
      const tile = el('button', 'pm-tile');
      tile.type = 'button';
      tile.setAttribute('role', 'radio');
      tile.setAttribute('aria-checked', id === current ? 'true' : 'false');
      tile.classList.toggle('is-selected', id === current);
      tile.append(thumbFor(id), el('span', 'pm-tile-name', templateName(id)));
      tile.addEventListener('click', () => selectTemplate(id));
      els.tiles.append(tile);
    }
    const all = el('button', 'pm-tile pm-tile--all');
    all.type = 'button';
    const dots = el('span', 'pm-tile-thumb', '···');
    dots.setAttribute('aria-hidden', 'true');
    all.append(dots, el('span', 'pm-tile-name', t('playerMode.anim.all')));
    all.addEventListener('click', (event) => { event.stopPropagation(); togglePopover(all); });
    els.tiles.append(all);
  }

  function closePopover() {
    if (!popover) return;
    popover.remove();
    popover = null;
  }

  function togglePopover(anchor) {
    if (popover) { closePopover(); return; }
    const current = window.LyricTemplates?.current?.();
    popover = el('div', 'pm-popover');
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', t('playerMode.anim.all'));
    const head = el('div', 'pm-popover-head');
    head.append(el('strong', '', t('playerMode.anim.all')));
    const close = el('button', 'pm-mini', t('common.close'));
    close.type = 'button';
    close.addEventListener('click', closePopover);
    head.append(close);
    const grid = el('div', 'pm-popover-grid');
    for (const id of window.LyricTemplates?.available?.() || []) {
      const button = el('button', 'pm-tile');
      button.type = 'button';
      button.classList.toggle('is-selected', id === current);
      button.append(thumbFor(id), el('span', 'pm-tile-name', templateName(id)));
      button.addEventListener('click', () => { selectTemplate(id); closePopover(); });
      grid.append(button);
    }
    popover.append(head, grid);
    anchor.closest('.pm-sheet').append(popover);
    popover.querySelector('.pm-tile')?.focus();
  }

  document.addEventListener('click', (event) => { if (popover && !popover.contains(event.target)) closePopover(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closePopover(); });
  window.addEventListener('lyric-template:change', renderTiles);

  // ═══════════════════════ 播放器版面：全螢幕、輸出設定、右欄寬度 ═══════════════════════

  // 全螢幕「正在播放」：把同一份歌詞預覽搬進去（不另外畫一份），收合時搬回右欄
  function setFull(on) {
    const linesBox = els.lines.parentElement;
    if (!els.full || !linesBox) return;
    const open = !!on && mode === 'player';
    if (open === !els.full.hidden) return;
    els.full.hidden = !open;
    screen.classList.toggle('is-full', open);
    els.fullToggle?.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) els.fullLyrics.append(linesBox);
    else els.out.before(linesBox);
    if (open) els.fullClose?.focus();
    else if (document.activeElement === document.body) els.fullToggle?.focus();
  }
  els.fullOpen?.addEventListener('click', () => setFull(true));
  els.fullToggle?.addEventListener('click', () => setFull(els.full.hidden));
  els.fullClose?.addEventListener('click', () => setFull(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && els.full && !els.full.hidden && !popover) setFull(false);
  });

  // 輸出設定（換歌詞、偏移、樣式）平常收起來，記住上次開或關
  const OUT_KEY = 'elitesand-pm-output-open';
  try { if (els.out && localStorage.getItem(OUT_KEY) === '1') els.out.open = true; } catch (_) { /* 無痕模式 */ }
  els.out?.addEventListener('toggle', () => {
    try { localStorage.setItem(OUT_KEY, els.out.open ? '1' : '0'); } catch (_) { /* 無痕模式 */ }
  });

  // 右欄寬度：拖左邊緣，或用方向鍵；記在這台電腦
  const SIDE_KEY = 'elitesand-pm-side-width';
  const SIDE_MIN = 320;
  const SIDE_MAX = 720;
  const sideMax = () => Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(window.innerWidth * 0.5)));
  let preferredSideWidth = null;
  let effectiveSideWidth = 0;
  function setSideWidth(px, save) {
    const w = Math.round(Math.max(SIDE_MIN, Math.min(sideMax(), px)));
    if (w !== effectiveSideWidth) {
      effectiveSideWidth = w;
      screen.style.setProperty('--pm-side-w', `${w}px`);
      els.sheetResize?.setAttribute('aria-valuenow', String(w));
    }
    if (save) {
      preferredSideWidth = w;
      try { localStorage.setItem(SIDE_KEY, String(w)); } catch (_) { /* 無痕模式 */ }
    }
  }
  try {
    const saved = Number(localStorage.getItem(SIDE_KEY));
    if (Number.isFinite(saved) && saved > 0) preferredSideWidth = Math.max(SIDE_MIN, Math.min(SIDE_MAX, saved));
  } catch (_) { /* 無痕模式 */ }
  // A narrow viewport constrains the visible width, not the user's preference.
  const applyPreferredSideWidth = () => { if (preferredSideWidth !== null) setSideWidth(preferredSideWidth, false); };
  applyPreferredSideWidth();
  window.addEventListener('resize', applyPreferredSideWidth);
  if (els.sheetResize) {
    const resizer = els.sheetResize;
    resizer.setAttribute('aria-valuemin', String(SIDE_MIN));
    resizer.setAttribute('aria-valuemax', String(SIDE_MAX));
    resizer.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      resizer.setPointerCapture(event.pointerId);
      resizer.classList.add('is-dragging');
      const right = resizer.parentElement.getBoundingClientRect().right;
      const move = (e) => setSideWidth(right - e.clientX, false);
      const up = (e) => {
        resizer.classList.remove('is-dragging');
        resizer.removeEventListener('pointermove', move);
        resizer.removeEventListener('pointerup', up);
        resizer.removeEventListener('pointercancel', up);
        setSideWidth(right - e.clientX, true);
      };
      resizer.addEventListener('pointermove', move);
      resizer.addEventListener('pointerup', up);
      resizer.addEventListener('pointercancel', up);
    });
    resizer.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = resizer.parentElement.getBoundingClientRect().width;
      setSideWidth(current + (event.key === 'ArrowLeft' ? 24 : -24), true);
    });
  }
  window.addEventListener('lyric-templates:ready', renderTiles);
  window.addEventListener('quick-templates:change', renderTiles);

  // ═══════════════════════ 頂部小選單：介面語言、說明 ═══════════════════════
  // 直播的頂部列在播放模式被蓋住，語言與說明從這裡也到得了（同一個 I18n.setLocale、同一個說明視窗）。

  const topMenu = { btn: $('pm-top-menu-btn'), menu: $('pm-top-menu'), locales: $('pm-top-menu-locales'), help: $('pm-top-menu-help') };
  const LOCALE_NAMES = [['zh-TW', '繁體中文'], ['en', 'English'], ['ja', '日本語'], ['ko', '한국어'], ['zh-CN', '简体中文'], ['es', 'Español']];

  function renderTopMenu() {
    if (!topMenu.locales) return;
    const current = window.I18n?.current?.() || 'zh-TW';
    topMenu.locales.replaceChildren(...LOCALE_NAMES.map(([value, name]) => {
      const item = el('button', '', name);
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', value === current ? 'true' : 'false');
      item.lang = value;
      item.addEventListener('click', () => { closeTopMenu(); window.I18n?.setLocale?.(value); });
      return item;
    }));
  }
  function closeTopMenu() {
    if (!topMenu.menu || topMenu.menu.hidden) return;
    topMenu.menu.hidden = true;
    topMenu.btn.setAttribute('aria-expanded', 'false');
  }
  topMenu.btn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const open = topMenu.menu.hidden;
    if (open) renderTopMenu();
    topMenu.menu.hidden = !open;
    topMenu.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) (topMenu.menu.querySelector('[aria-checked="true"]') || topMenu.help).focus();
  });
  topMenu.menu?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closeTopMenu(); topMenu.btn.focus(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...topMenu.menu.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    items[(i + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  });
  document.addEventListener('click', (event) => { if (topMenu.menu && !topMenu.menu.contains(event.target)) closeTopMenu(); });
  // 說明視窗在直播畫面外面（body 底下），用 nav.js 已經在聽的同一個事件打開。
  topMenu.help?.addEventListener('click', () => { closeTopMenu(); document.dispatchEvent(new Event('onboarding:open-full-guide')); });

  // ═══════════════════════ 觀眾點歌 ═══════════════════════
  // 規則、上限、回覆、退款都是直播模式 Twitch 頁那一套（伺服器 player-mode-requests.js）；這裡只選收歌方式、處理待決定的點歌。

  let requests = { requestMode: 'review', twitch: { connected: false }, items: [] };
  let requestModeOwner = null;
  let confirmedRequestMode = requests.requestMode;
  const reqBusy = new Set();

  function absorbRequests(payload) {
    if (!payload || typeof payload !== 'object') return;
    const validMode = ['off', 'review', 'auto'].includes(payload.requestMode);
    if (validMode) {
      confirmedRequestMode = payload.requestMode;
      requestModeOwner = null;
    }
    requests = {
      requestMode: validMode ? payload.requestMode : 'review',
      twitch: payload.twitch || { connected: false },
      items: Array.isArray(payload.items) ? payload.items : [],
    };
    renderRequests();
  }

  function renderRequests() {
    if (!els.reqMode) return;
    const connected = !!requests.twitch?.connected;
    els.reqMode.hidden = !connected;
    if (els.reqSettings) els.reqSettings.hidden = !connected;
    if (els.reqOffline) els.reqOffline.hidden = connected;
    els.reqMode.querySelectorAll('[data-pm-req-mode]').forEach((button) => {
      const on = button.dataset.pmReqMode === requests.requestMode;
      button.setAttribute('aria-checked', on ? 'true' : 'false');
      button.tabIndex = on ? 0 : -1;
    });
    // 待決定的點歌：「我來決定」時一定顯示；其他方式只在還有之前留下的點歌時顯示。
    const items = requests.items;
    const show = items.length > 0 || (connected && requests.requestMode === 'review');
    els.reqList.hidden = !show;
    els.reqList.replaceChildren();
    if (!show) return;
    if (!items.length) {
      els.reqList.append(el('p', 'pm-hint pm-req-empty', t('playerMode.requests.empty')));
      return;
    }
    for (const item of items) els.reqList.append(renderRequestRow(item));
  }

  function renderRequestRow(item) {
    const row = el('div', 'pm-req-row');
    row.setAttribute('role', 'listitem');
    const busy = item.busy || reqBusy.has(item.requestId);
    const info = el('div', 'pm-req-info');
    const top = el('div', 'pm-req-top');
    top.append(el('span', 'pm-req-who', item.requester || t('playerMode.requests.viewer')));
    top.append(el('span', `pm-req-src${item.source === 'channel-points' ? ' is-points' : ''}`,
      item.source === 'channel-points' ? t('playerMode.requests.source.points', { cost: item.cost || 0 }) : t('playerMode.requests.source.chat')));
    info.append(top, el('div', 'pm-req-song', [item.title, item.author].filter(Boolean).join(' · ')));
    const acts = el('div', 'pm-req-acts');
    const button = (label, className, onClick) => {
      const b = el('button', className, label);
      b.type = 'button';
      b.disabled = busy;
      b.addEventListener('click', onClick);
      return b;
    };
    if (item.placed) {
      // 歌已經放進佇列，只差 Twitch 那邊（點數、回覆）沒同步成功：只能重試同步。
      acts.append(button(t('playerMode.requests.action.retry'), 'pm-go', () => placeRequest(item, 'end')));
    } else {
      acts.append(
        button(t('playerMode.requests.action.next'), 'pm-go', () => placeRequest(item, 'next')),
        button(t('playerMode.requests.action.end'), 'pm-mini', () => placeRequest(item, 'end')),
        button(t('playerMode.requests.action.reject'), 'pm-mini pm-mini--danger', () => rejectRequest(item)),
      );
      if (item.videoId) {
        const blockBtn = button(t('playerMode.requests.action.block'), 'pm-mini pm-mini--danger', () => blockRequest(item));
        blockBtn.title = t('playerMode.requests.action.blockHint');
        acts.append(blockBtn);
      }
    }
    row.append(info, acts);
    return row;
  }

  async function placeRequest(item, placement) {
    if (reqBusy.has(item.requestId)) return;
    reqBusy.add(item.requestId);
    renderRequests();
    const result = await send('player:request:place', { requestId: item.requestId, placement });
    reqBusy.delete(item.requestId);
    renderRequests();
    if (result.ok) {
      const key = result.currentOnly ? 'playerMode.requests.toast.current'
        : placement === 'next' ? 'playerMode.requests.toast.placedNext' : 'playerMode.requests.toast.placedEnd';
      toast(t(key, { title: item.title, name: item.requester || t('playerMode.requests.viewer') }), 'success');
      if (result.synced === false) toast(t('playerMode.requests.toast.syncMismatch'), 'warning');
    } else if (result.code === 'SETTLEMENT_FAILED') toast(t('playerMode.requests.toast.syncFailed'), 'error');
    else if (result.code !== 'PLAYER_BLOCKED') toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error');
  }

  async function rejectRequest(item) {
    if (reqBusy.has(item.requestId)) return;
    reqBusy.add(item.requestId);
    renderRequests();
    const result = await send('player:request:reject', { requestId: item.requestId });
    reqBusy.delete(item.requestId);
    renderRequests();
    if (result.ok) toast(t(item.source === 'channel-points' ? 'playerMode.requests.toast.rejectedRefund' : 'playerMode.requests.toast.rejected'), 'info');
    else toast(t('playerMode.requests.toast.syncFailed'), 'error');
  }

  async function blockRequest(item) {
    if (reqBusy.has(item.requestId)) return;
    reqBusy.add(item.requestId);
    renderRequests();
    const result = await send('player:request:block', { requestId: item.requestId });
    reqBusy.delete(item.requestId);
    renderRequests();
    if (result.ok) {
      toast(t(item.source === 'channel-points' ? 'playerMode.requests.toast.blockedRefund' : 'playerMode.requests.toast.blocked', { title: item.title || '' }), 'info');
      if (result.synced === false) toast(t('playerMode.requests.toast.syncMismatch'), 'warning');
    } else if (result.code === 'SETTLEMENT_FAILED') {
      toast(t('playerMode.requests.toast.syncFailed'), 'error');
    } else {
      toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error');
    }
  }

  function openTwitchSettings() {
    document.querySelector('.nav-item[data-nav="twitch"]')?.click();
    if (switcher.current() !== 'live' || switcher.pending()) switcher.request('live');
  }

  els.reqOpenTwitch?.addEventListener('click', openTwitchSettings);
  els.reqSettings?.addEventListener('click', openTwitchSettings);

  els.reqMode?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-pm-req-mode]');
    if (!button || button.dataset.pmReqMode === requests.requestMode) return;
    const owner = {};
    requestModeOwner = owner;
    requests.requestMode = button.dataset.pmReqMode;
    renderRequests();
    const result = await send('player:requests:mode', { mode: button.dataset.pmReqMode });
    // 更新的操作或伺服器確認值已接管；舊的失敗回覆不得蓋掉它。
    if (requestModeOwner === owner) {
      requestModeOwner = null;
      if (!result.ok) {
        requests.requestMode = confirmedRequestMode;
        renderRequests();
      } else if (result.requestMode === button.dataset.pmReqMode) {
        confirmedRequestMode = result.requestMode;
      }
    }
    if (!result.ok) toast(t('playerMode.toast.failed', { message: result.code || '' }), 'error');
  });
  // 單選鈕組：左右方向鍵換選項
  els.reqMode?.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const buttons = [...els.reqMode.querySelectorAll('[data-pm-req-mode]')];
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const nextButton = buttons[(index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
    nextButton.focus();
    nextButton.click();
  });

  SocketClient.on('player:requests', absorbRequests);
  SocketClient.on('player:request:notice', (payload) => {
    if (!payload) return;
    const name = payload.requester || t('playerMode.requests.viewer');
    if (payload.kind === 'new') toast(t('playerMode.requests.toast.new', { name, title: payload.title || '' }), 'info');
    else if (payload.kind === 'auto') showNotice({ text: t(payload.currentOnly ? 'playerMode.requests.toast.current' : 'playerMode.requests.notice.auto', { name, title: payload.title || '' }) }, 'info');
    else if (payload.kind === 'blocked') {
      // 影片 id 規則在讀影片資料前就擋下，這時還不知道歌名。
      showNotice({ text: payload.title ? t('playerMode.requests.notice.blocked', { name, title: payload.title }) : t('playerMode.requests.notice.blockedNoTitle', { name }) });
    }
  });

  // ═══════════════════════ 重畫 ═══════════════════════

  function renderAll(keepPreview = false) {
    renderRequests();
    renderSources();
    renderList();
    renderNow();
    renderOutput(keepPreview);
    renderPreview();
    renderTiles();
  }

  window.addEventListener('i18n:change', () => { renderAll(); builtKey = ''; renderPreview(true); });
  renderAll();
  // 上次在播放模式：伺服器回話前先直接畫成播放模式（不播轉場），避免一開 App 先看到直播再被蓋掉
  if (switcher.current() === 'player') applyMode('player', { from: 'live', cause: 'boot' });

  window.PlayerMode = Object.freeze({
    isActive: () => mode === 'player',
    handlePanelPlayShortcut,
    handleSeekShortcut,
    mode: () => mode,
    getAudioDiagnostics: () => ({
      playerAudioPaused: audio.paused,
      playerAudioMuted: audio.muted,
      playerAudioVolumePct: Math.round((audio.volume || 0) * 100),
    }),
  });
}());
