/**
 * Elitesand Pro OBS 顯示頁面控制器 v4 (Phase 7)
 * 透明背景 + 歌詞動畫，供 OBS 瀏覽器來源使用
 * 
 * Phase 7 增強：
 * - 變調與變速：Tone.js PitchShift + playbackRate
 * - 前奏倒數視覺節拍器（脈動圓點）
 * - 極細進度條（2px，OBS 專屬）
 * - 歌詞同步補償（playbackRate 感知）
 * - 狀態恢復含 pitch/speed 參數
 */
(function () {
  'use strict';

  // ─── 初始化 ───
  // 面板內嵌的預覽 iframe（?preview=1）註冊成 display-preview：伺服器餵一樣的資料，
  // 但不計入「OBS 已連線」數——否則面板一開就自帶 3 個假 display，連線燈永遠亮。
  const displayQuery = new URLSearchParams(location.search);
  const isPreviewClient = displayQuery.get('preview') === '1';
  // The Spout output window deliberately loads this same /display runtime.
  // It only receives a separate read-only socket identity; no rendering or
  // lyric-state logic is duplicated for the native output path.
  const isSpoutOutput = displayQuery.get('output') === 'spout';
  // 文字PV 後景層：/display?layer=back 是放在主播角色「下面」的另一個 OBS 來源，只畫背景圖形與後景裝飾。
  // 正式來源註冊成 display-back（不算進 OBS 歌詞來源數，另外回報「後景在畫了」）；面板預覽仍是 display-preview。
  const isBackLayer = displayQuery.get('layer') === 'back' && !isSpoutOutput;
  // 桌面版 Spout 也可以多開一路後景輸出（/display?output=spout&layer=back）：註冊成 display-spout-back，
  // 只跟 Spout 前景成對（OBS 的前景、後景完全不看它；反之亦然）。
  const isSpoutBack = isSpoutOutput && displayQuery.get('layer') === 'back';
  const layerState = createDisplayLayer(isBackLayer || isSpoutBack ? 'back' : 'front');
  SocketClient.init(isPreviewClient ? 'display-preview'
    : (isSpoutOutput ? (isSpoutBack ? 'display-spout-back' : 'display-spout') : (isBackLayer ? 'display-back' : 'display')));

  // 前景／後景的共用狀態（文字PV 轉接層讀 window.ElitesandDisplayLayer）：
  //   role       這一頁是 front 還是 back
  //   backReady  前景頁用：有沒有後景頁正在畫、而且看得見（正式來源看伺服器的 back-layer:status，面板預覽看父視窗）
  //   reportReady(bool)  後景頁用：文字PV 掛好／卸下時回報
  // 「後景在畫」＝掛好了 且 這個 OBS 來源看得見（見 backVisibility）：後景來源放在沒切到的場景裡時不算，
  // 前景頁就不會把後景裝飾交出去（交出去也沒人畫，觀眾看到的是少了一塊）。
  function createDisplayLayer(role) {
    const subs = new Set();
    let lastSent = null;
    const state = {
      role,
      backReady: false,
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      setBackReady(ready) {
        const next = !!ready;
        if (next === state.backReady) return;
        state.backReady = next;
        subs.forEach((fn) => { try { fn(next); } catch (e) { console.warn('[Display] 後景狀態通知失敗:', e && e.message); } });
      },
      reportReady(ready) {
        if (role !== 'back') return;
        state.selfReady = !!ready;
        state.sendReady(true);
      },
      // 實際送出的值＝掛好了 且 看得見；跟上次送的一樣就不送（force：重新連線時重報）
      sendReady(force) {
        const value = !!state.selfReady && backVisibility.visible();
        if (!force && value === lastSent) return;
        lastSent = value;
        if (isPreviewClient) {
          if (window.parent !== window) window.parent.postMessage({ type: 'lyrics-preview:back-ready', ready: value }, window.location.origin);
        } else if (SocketClient.connected()) {
          SocketClient.send('back-layer:ready', { ready: value });
        }
      },
      selfReady: false,
    };
    window.ElitesandDisplayLayer = state;
    return state;
  }

  // 後景來源看不看得見。OBS 瀏覽器來源（obs-browser）會在來源顯示／隱藏時送 obsSourceVisibleChanged（detail.visible），
  // 在節目畫面上線／下線時送 obsSourceActiveChanged（detail.active）；舊版只有 window.obsstudio.onVisibilityChange／onActiveChange。
  // 這些事件只在「變化」時送，頁面載入時已經在顯示的來源不會收到——初始值改看 document.visibilityState
  // （obs-browser 建立瀏覽器時對沒顯示的來源呼叫 WasHidden(true)）。不在 OBS 裡（沒有 window.obsstudio）或查不到時，
  // 一律當作看得見，行為跟以前一樣。看得見＝顯示中 且 不是「已知下線」。這幾個訊號在真的 OBS 裡的時序要實機確認。
  const backVisibility = (function () {
    const s = { shown: null, active: null };
    const docHidden = () => typeof document.visibilityState === 'string' && document.visibilityState === 'hidden';
    const changed = () => { if (layerState && layerState.role === 'back') layerState.sendReady(false); };
    function install() {
      if (!window.obsstudio) return;
      window.addEventListener('obsSourceVisibleChanged', (e) => { s.shown = !!(e && e.detail && e.detail.visible); changed(); });
      window.addEventListener('obsSourceActiveChanged', (e) => { s.active = !!(e && e.detail && e.detail.active); changed(); });
      // 舊版 obs-browser：只有回呼（新版兩種都會呼叫，結果一樣）
      const prevVis = window.obsstudio.onVisibilityChange;
      window.obsstudio.onVisibilityChange = function (v) { s.shown = !!v; changed(); if (typeof prevVis === 'function') prevVis.apply(this, arguments); };
      const prevAct = window.obsstudio.onActiveChange;
      window.obsstudio.onActiveChange = function (v) { s.active = !!v; changed(); if (typeof prevAct === 'function') prevAct.apply(this, arguments); };
    }
    if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', changed);
    return {
      install,
      visible() {
        if (!window.obsstudio) return true;
        const shown = s.shown != null ? s.shown : !docHidden();
        return shown && s.active !== false;
      },
      state: () => ({ obs: !!window.obsstudio, shown: s.shown, active: s.active, docHidden: docHidden() }),
    };
  }());

  if (isBackLayer || isSpoutBack) {
    document.body.classList.add('display-layer-back');
    // 後景頁只跑文字PV：其他模板一律換成什麼都不畫的空模板，整頁保持全透明（也不白跑 DOM 動畫）。
    if (typeof LyricTemplates !== 'undefined') LyricTemplates.register({ id: '__back-blank', label: '' });
    const setTemplate = KaraokeEngine.setTemplate;
    KaraokeEngine.setTemplate = (id) => setTemplate(id === 'jizura' ? 'jizura' : '__back-blank');
    // 重新連上伺服器（伺服器重啟、OBS 來源重整）時重報一次
    SocketClient.on('connection-change', (connected) => {
      if (connected && !isPreviewClient && layerState.selfReady) layerState.sendReady(true);
    });
    backVisibility.install();
    // 音波背景：只畫在後景頁（任何歌詞模板都能開）。時間用音訊時間，不含歌詞偏移。
    if (window.DisplayAudioViz) {
      window.DisplayAudioViz.attach({ getTimeMs: () => getCurrentTimeMs(), isPlaying: () => isControllerPlaying, isPreview: isPreviewClient });
    }
  } else if (!isPreviewClient) {
    // OBS 前景只看 OBS 後景來源（ready）；Spout 前景只看 Spout 後景輸出（spoutReady）。Spout 沒開後景時照舊畫完整的單層，
    // 不可以因為 OBS 的後景來源在畫就把後景裝飾交出去（反過來也一樣）
    const readyKey = isSpoutOutput ? 'spoutReady' : 'ready';
    SocketClient.on('back-layer:status', (status) => layerState.setBackReady(!!(status && status[readyKey] > 0)));
  } else {
    // 面板預覽：後景預覽 iframe 疊在這個 iframe 下面時，父視窗轉告它畫好了沒有
    window.addEventListener('message', (e) => {
      if (window.parent === window || e.source !== window.parent || e.origin !== window.location.origin) return;
      if (e.data && e.data.type === 'lyrics-preview:back-layer') layerState.setBackReady(!!e.data.ready);
    });
  }

  // /display 由 server 注入整組本機 JS/CSS 的內容指紋。正式 OBS 來源回報它，讓面板可以
  // 直接告知「已連線但仍跑舊快取」；預覽 iframe 不納入正式 OBS 狀態，刻意不回報。
  const displayRuntimeBuild = document.documentElement.dataset.elitesandDisplayBuild || '';
  SocketClient.on('connection-change', (connected) => {
    if (connected && !isPreviewClient && !isBackLayer && !isSpoutBack && displayRuntimeBuild) {
      SocketClient.send('client:build', { displayBuild: displayRuntimeBuild });
    }
  });

  // 初始化錯誤處理系統
  if (typeof ErrorHandler !== 'undefined') {
    ErrorHandler.init();
  }

  KaraokeEngine.init({
    container: document.getElementById('lyrics-container'),
    history: document.getElementById('lyrics-history'),
    active: document.getElementById('lyrics-active'),
    maxHistoryLines: 4,
  });

  const lyricsContainer = document.getElementById('lyrics-container');
  const metronomeEl = document.getElementById('intro-metronome');
  const metronomeCountdown = document.getElementById('metronome-countdown');
  const obsProgressFill = document.getElementById('obs-progress-fill');
  const obsProgressBar = document.getElementById('obs-progress-bar');
  // 底部進度條預設不顯示；設定送到、而且明確開啟時才顯示（見 applySettings）
  if (obsProgressBar) obsProgressBar.style.display = 'none';
  // OBS 顯示端是「純視覺」來源：這裡完全沒有音訊元素，時間軸純粹靠面板的
  // lyrics:sync 驅動。音訊一律由控制面板輸出（面板有使用者互動才能啟動 Web Audio
  // 做變調）；顯示端若也出聲會與面板形成雙重聲音，且無法變調 → 一個原調一個變調。
  //
  // ⚠️ 想讓顯示端重新出聲的話，另外還有兩層擋著，都要一起處理否則會靜默失效：
  //   1. app-state.js 的 READ_ONLY_TRACK_FIELDS 已把 filename／url 從送給疊加層的
  //      payload 移除，所以 track.filename 永遠是 undefined。
  //   2. socket-handler.js 的唯讀 middleware 只放行 READ_ONLY_EVENTS，
  //      顯示端送的 audio:error／audio:skip 會被伺服器拒絕並記 warn。
  // （2026-09 死碼清理：原本被 USE_LOCAL_AUDIO=false 永久關閉的 audioPlayer、
  //   AudioProcessor 與音訊錯誤處理整批移除；歌詞時鐘與變速補償完全不受影響。）
  // 預覽模式（控制面板內嵌 /display?preview=1）：忽略緊急隱藏，讓主播在面板始終看得到歌詞，
  // 即使 OBS 已被緊急隱藏（避免發現歌詞錯誤、按下緊急隱藏後自己也看不到）。
  const isPreview = new URLSearchParams(location.search).get('preview') === '1';
  if (isPreview) document.body.classList.add('preview-mode');

  const t = (key, vars) => (window.I18n && typeof window.I18n.t === 'function') ? window.I18n.t(key, vars) : key;
  const SAMPLE_LINE1_WORDS_HANT = [
    { text: '這', start: 0, duration: 260 }, { text: '是', start: 340, duration: 430 },
    { text: '一', start: 830, duration: 180 }, { text: '句', start: 1060, duration: 610 },
    { text: '示', start: 1740, duration: 220 }, { text: '範', start: 2030, duration: 430 },
    { text: '用', start: 2520, duration: 180 }, { text: '的', start: 2770, duration: 340 },
    { text: '歌詞 ', start: 3180, duration: 360 }, { text: 'This ', start: 3570, duration: 220 },
    { text: 'is ', start: 3810, duration: 150 }, { text: 'an ', start: 3970, duration: 120 },
    { text: 'example ', start: 4100, duration: 80 }, { text: 'lyric.', start: 4190, duration: 10 },
  ];
  const SAMPLE_LINE1_WORDS_HANS = SAMPLE_LINE1_WORDS_HANT.map((word) => ({
    ...word,
    text: word.text.replace(/這/g, '这').replace(/範/g, '范').replace(/歌詞/g, '歌词'),
  }));

  function previewSampleLines() {
    const locale = (window.I18n && typeof window.I18n.current === 'function') ? window.I18n.current() : 'zh-TW';
    const isZh = locale === 'zh-TW' || locale === 'zh-CN';
    return [
      // Deliberately uneven word timings make the Mirror preview prove that
      // its sung-glyph pulse follows source time, rather than a fixed rhythm.
      {
        time: 0,
        text: t('preview.sampleLine1'),
        phonetic: isZh ? 'zhè shì yī jù shì fàn yòng de gē cí' : '',
        xieyin: '',
        words: locale === 'zh-CN' ? SAMPLE_LINE1_WORDS_HANS : (locale === 'zh-TW' ? SAMPLE_LINE1_WORDS_HANT : []),
      },
      {
        time: 4200,
        text: t('preview.sampleLine2'),
        phonetic: isZh ? 'zì tǐ xiào guǒ cè shì' : '',
        xieyin: '',
        words: [],
      },
    ];
  }

  // 預覽範例：只在控制台按「示範歌詞」時載入，避免一開程式就卡一行假歌詞。
  // 這走真正的 lyrics pipeline，讓經典疊層與自訂模板（KTV/Pulse/Aura...）都能測字體效果。
  function renderPreviewSample() {
    if (!isPreview) return;
    if (!document.body.className.match(/style-/)) document.body.classList.add('style-cute');
    const sampleLines = previewSampleLines();
    previewSampleActive = true;
    KaraokeEngine.loadLyrics('', 'lrc', sampleLines);
    // Mirror is the only template whose core promise is a line-entry motion.
    // Let its sample replay that entry, then park on a settled frame
    // so the normal settings preview remains useful for typography checks.
    // 萬聖咒字的七種效果全是逐字進場／退場，停在固定一格看不出差別：一樣從頭播，
    // 播完第一句的退場、第二句進場後才停住（面板點效果時會再要求播一次）。
    const replayMirrorEntry = Boolean(document.getElementById('mirror-root'));
    const replaySpellbook = Boolean(document.getElementById('spellbook-root'));
    // 露珠匯流／撞拍積木：一次只登場一個詞，停在固定一格只看得到半句。播到第一句排好、換到第二句。
    const replayWordStage = Boolean(document.querySelector('.word-stage-canvas'));
    const replayMs = replayMirrorEntry ? 5100 : (replaySpellbook ? 6600 : (replayWordStage ? 7600 : 0));
    syncTimeMs = replayMs ? 0 : 1800;
    lastSyncTimestamp = performance.now();
    isControllerPlaying = replayMs > 0;
    KaraokeEngine.update(syncTimeMs);
    if (previewMotionTimer) window.clearTimeout(previewMotionTimer);
    if (replayMs) {
      previewMotionTimer = window.setTimeout(() => {
        if (!previewSampleActive) return;
        // Let the intentionally distant second sample line become visible.
        // This proves the temporal batch split in the normal settings preview
        // instead of parking before the next group can replace the first one.
        syncTimeMs = replayMs;
        lastSyncTimestamp = performance.now();
        isControllerPlaying = false;
        KaraokeEngine.update(syncTimeMs);
      }, replayMs);
    }
  }

  // ─── 同步時間追蹤 ───
  let syncTimeMs = 0;
  let lastSyncTimestamp = 0;
  let isControllerPlaying = false;
  let currentTrackData = null;
  let currentOffsetMs = 0; // Phase 5: 當前歌曲的時間偏移

  // ── 段落感知模板切換：實驗性，2026-09-08 使用者要求「直接用現用模板，不同段落套不同
  // 模板試看看」。2026-09-21 接上正式資料流（SongFormer，見 section-analysis-jobs.js）：
  // 優先用 track.sections（真的分析過的歌），沒有的話退回 SECTION_TEST_DATA 那筆手動
  // 測試曲（Ado - 唱，videoId pgXpM4l_MwI），不影響其他歌曲。setTemplate() 中途換模板
  // 的能力本來就有，不用重寫。
  const SECTION_TEST_DATA = {
    'pgXpM4l_MwI': [
      { start: 0, end: 0.23, label: 'start' },
      { start: 0.23, end: 22.6, label: 'intro' },
      { start: 22.6, end: 51.71, label: 'verse' },
      { start: 51.71, end: 66.24, label: 'pre_chorus' },
      { start: 66.24, end: 95.34, label: 'chorus' },
      { start: 95.34, end: 126.24, label: 'verse' },
      { start: 126.24, end: 140.79, label: 'bridge' },
      { start: 140.79, end: 155.34, label: 'pre_chorus' },
      { start: 155.34, end: 173.51, label: 'chorus' },
      { start: 173.51, end: 188.08, label: 'post_chorus' },
      { start: 188.08, end: 189.370354, label: 'end' },
    ],
  };
  // 段落標籤正規化：start/end 是幾乎零長度的邊界標記，沒有獨立設計的必要，
  // 併到最靠近的 intro/outro 語意上，面板的段落搭配頁只需要暴露 7 種可設定的段落。
  const SECTION_LABEL_ALIAS = { start: 'intro', end: 'outro' };
  let lastUserSelectedTemplateId = null; // 面板實際存的設定值，不是「目前掛載中」（可能被段落切換蓋掉）
  let lastLyricSettings = null; // applyLyricSettings() 收到的最新一份，段落搭配要讀 sectionAwareEnabled/sectionTemplateMap
  let sectionAwareBaseTemplateId = null;
  let sectionAwareLastApplied = null;

  // 段落之間有空隙（太短的段落被 sanitizeSections 丟掉）或第一段不是從 0 秒開始時，
  // 不可退回「最後一段」（通常是 outro）——那會讓主歌中間或前奏閃一下尾奏模板。
  // 跟 jizura 的 profileAt 一致：還沒到第一段用第一段，空隙沿用最近開始的那一段。
  function findSectionLabel(sections, tSec) {
    let label = sections.length ? sections[0].label : null;
    let latestStart = -Infinity;
    for (const s of sections) {
      if (tSec >= s.start && tSec < s.end) return s.label;
      if (tSec >= s.start && s.start >= latestStart) { latestStart = s.start; label = s.label; }
    }
    return label;
  }

  function applySectionAwareTemplate(timeMs) {
    const realSections = currentTrackData && Array.isArray(currentTrackData.sections) && currentTrackData.sections.length
      ? currentTrackData.sections : null;
    const sections = currentTrackData && (realSections || SECTION_TEST_DATA[currentTrackData.id]);
    const enabled = !!(lastLyricSettings && lastLyricSettings.sectionAwareEnabled);
    if (!sections || !enabled || !KaraokeEngine.setTemplate) {
      sectionAwareBaseTemplateId = null; sectionAwareLastApplied = null;
      return;
    }
    if (sectionAwareBaseTemplateId === null) sectionAwareBaseTemplateId = lastUserSelectedTemplateId || 'classic';
    const rawLabel = findSectionLabel(sections, timeMs / 1000);
    const label = SECTION_LABEL_ALIAS[rawLabel] || rawLabel;
    const map = (lastLyricSettings && lastLyricSettings.sectionTemplateMap) || {};
    const chosen = map[label];
    const target = (chosen && chosen !== '__follow__' && typeof LyricTemplates !== 'undefined' && LyricTemplates.has(chosen))
      ? chosen : sectionAwareBaseTemplateId;
    if (target !== sectionAwareLastApplied) {
      KaraokeEngine.setTemplate(target);
      sectionAwareLastApplied = target;
    }
  }
  let previewSampleActive = false;
  let previewMotionTimer = null;
  window.addEventListener('i18n:change', () => {
    if (previewSampleActive) renderPreviewSample();
  });

  // Phase 7: 變速狀態。顯示端沒有音訊，但 currentPlaybackRate 仍必須維護——
  // getCurrentTimeMs() 用它把「面板同步過來的時間」外推成歌詞時鐘，變速時歌詞
  // 才會跟著變快/變慢。變調（pitch）在純視覺端沒有任何效果，已於 2026-09 移除。
  let currentPlaybackRate = 1.0; // 播放速率，0.5 ~ 1.5
  let metronomeEnabled = false;  // 前奏倒數提示開關（預設關；面板的狀態送到後照它的）
  let emergencyOverlayHidden = false;
  let missedEmergencyShow = false;
  let audioDuration = 0;         // 當前歌曲總時長（秒），由面板 lyrics:sync 的 duration 驅動

  /**
   * Phase 7: 取得當前播放時間（毫秒）
   * 關鍵：考慮 playbackRate，當速率不為 1.0 時，時間推進速率也會改變
   */
  function getCurrentTimeMs() {
    if (!isControllerPlaying) return syncTimeMs;
    const elapsedReal = performance.now() - lastSyncTimestamp;
    // elapsedReal 是真實經過時間，乘以 playbackRate 得到音樂時間
    const elapsedMusic = elapsedReal * currentPlaybackRate;
    return syncTimeMs + elapsedMusic;
  }

  /**
   * 平滑顯示時鐘：直接吃時間值的模板（KTV 掃色、Aura 平滑）對時間顆粒極敏感。
   * 面板每 200ms 才同步一次，每次同步 syncTimeMs 硬重設會帶進網路抖動（±幾十 ms 的前後跳）。
   * 這裡維護一個「自走＋軟校正」的時鐘：每幀用 performance.now 自行推進，
   * 再以 6%/幀 的速度貼向同步目標；偏差超過 300ms（seek/切歌）直接跳過去。
   * 只給 animationLoop 用（每幀恰好呼叫一次，dt 計算才正確）。
   */
  let smoothClockMs = 0;
  let smoothClockWall = 0;
  function getSmoothTimeMs() {
    const target = getCurrentTimeMs();
    const now = performance.now();
    if (!isControllerPlaying || smoothClockWall === 0) {
      smoothClockMs = target;
      smoothClockWall = now;
      return target;
    }
    const dt = Math.min(now - smoothClockWall, 100);
    smoothClockWall = now;
    smoothClockMs += dt * currentPlaybackRate;
    const diff = target - smoothClockMs;
    if (Math.abs(diff) > 300) smoothClockMs = target;
    // 6% 是以 60fps 一幀（16.67ms）為基準；按實際 dt 換算，OBS 30fps 來源與高更新率
    // 螢幕的收斂時間才一致（固定每幀 6% 會讓 30fps 慢一倍、144Hz 快 2.4 倍）。
    else smoothClockMs += diff * (1 - Math.pow(1 - 0.06, dt / (1000 / 60)));
    return smoothClockMs;
  }

  // ─── 動畫更新迴圈 ───
  let animFrameId = null;

  function animationLoop() {
    try {
      lastRafWall = performance.now(); // 給 lyrics:sync 判斷 rAF 是否被 OBS 節流
      // 暫停／閒置時畫面不會變，不必讓每個 OBS 預覽每秒重算 60 次歌詞與樣式。
      // seek、設定與 state 事件都有自己的立即重繪路徑；重新播放後下一幀自然恢復。
      if (isControllerPlaying) {
        const timeMs = getSmoothTimeMs();
        // 拖曳/連續跳轉期間，重繪交給節流的同步事件處理，rAF 這幾幀不重複 render（避免雙重工作）
        if (!seekDriving) KaraokeEngine.update(timeMs);
        applySectionAwareTemplate(timeMs);

        // Phase 7: 更新前奏倒數視覺節拍器
        if (!emergencyOverlayHidden) updateIntroMetronome(timeMs);

        // Phase 7: 更新極細進度條
        updateProgressBar(timeMs);
      }
    } catch (e) {
      // 防止單一幀錯誤中斷整個迴圈
      console.warn('[Display] 動畫迴圈錯誤:', e.message);
    }
    animFrameId = requestAnimationFrame(animationLoop);
  }

  // ═══════════════════════════════════════════
  // Phase 7: 前奏倒數視覺節拍器
  // ═══════════════════════════════════════════

  let metronomeVisible = false;

  function updateIntroMetronome(timeMs) {
    if (!metronomeEnabled || !currentTrackData) {
      hideMetronome();
      return;
    }

    const firstLineTime = KaraokeEngine.getFirstLineTime();
    if (firstLineTime < 0) {
      hideMetronome();
      return;
    }

    // 和歌詞引擎使用相同的時間軸：正偏移提前開唱，負偏移延後。
    const timeToFirstLine = firstLineTime - (timeMs + currentOffsetMs);

    // 5 秒內顯示倒數
    if (timeToFirstLine > 0 && timeToFirstLine <= 5000) {
      showMetronome(timeToFirstLine);
    } else if (timeToFirstLine <= 0 && timeToFirstLine > -500) {
      // 第一句歌詞剛出現的瞬間（500ms 內），平滑消失
      if (metronomeVisible) {
        fadeOutMetronome();
      }
    } else {
      hideMetronome();
    }
  }

  function showMetronome(timeToFirstLineMs) {
    if (!metronomeEl) return;

    const remainingSec = Math.ceil(timeToFirstLineMs / 1000);

    // 更新倒數文字
    if (metronomeCountdown) {
      metronomeCountdown.textContent = remainingSec > 0 ? remainingSec.toString() : '';
    }

    // 根據剩餘時間調整脈動速度
    metronomeEl.classList.remove('pulse-slow', 'pulse-medium', 'pulse-fast');
    if (timeToFirstLineMs <= 1500) {
      metronomeEl.classList.add('pulse-fast');
    } else if (timeToFirstLineMs <= 3000) {
      metronomeEl.classList.add('pulse-medium');
    } else {
      metronomeEl.classList.add('pulse-slow');
    }

    if (!metronomeVisible) {
      metronomeEl.classList.remove('metronome-hidden');
      metronomeEl.classList.add('metronome-visible');
      metronomeVisible = true;
    }
  }

  function fadeOutMetronome() {
    if (!metronomeEl) return;

    // 使用 GSAP 平滑消失
    if (typeof gsap !== 'undefined') {
      gsap.to(metronomeEl, {
        opacity: 0,
        duration: 0.4,
        ease: 'power2.out',
        onComplete: () => {
          metronomeEl.classList.remove('metronome-visible');
          metronomeEl.classList.add('metronome-hidden');
          metronomeEl.style.opacity = '';
          metronomeVisible = false;
        },
      });
    } else {
      hideMetronome();
    }
  }

  function hideMetronome() {
    if (!metronomeEl || !metronomeVisible) return;
    metronomeEl.classList.remove('metronome-visible', 'pulse-fast', 'pulse-medium', 'pulse-slow');
    metronomeEl.classList.add('metronome-hidden');
    metronomeVisible = false;
  }

  // ═══════════════════════════════════════════
  // Phase 7: 極細進度條更新
  // ═══════════════════════════════════════════

  function updateProgressBar(timeMs) {
    if (!obsProgressFill) return;
    if (timeMs <= 0) {
      obsProgressFill.style.transform = 'scaleX(0)';
      return;
    }

    // 優先使用音訊的 duration，否則使用歌詞結束時間估算
    let totalMs = audioDuration * 1000;
    if (!totalMs || totalMs <= 0) {
      totalMs = KaraokeEngine.getLyricsEndTime();
    }

    if (totalMs <= 0) {
      obsProgressFill.style.transform = 'scaleX(0)';
      return;
    }

    const progress = Math.min(100, Math.max(0, (timeMs / totalMs) * 100));
    obsProgressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, progress / 100))})`;
  }

  // ─── Socket 事件處理 ───

  // 文字PV「換一組演出」：面板換了這首的變化號，換一份新的 track meta，模板下一幀就重新規劃（不重載頁面）
  SocketClient.on('track-jizura-salt:update', (data) => {
    if (!data || !currentTrackData || String(data.trackId) !== String(currentTrackData.id)) return;
    const salt = Number.isInteger(data.salt) && data.salt > 0 ? data.salt : 0;
    if ((currentTrackData.jizuraSalt || 0) === salt) return;
    currentTrackData = Object.assign({}, currentTrackData, { jizuraSalt: salt });
    syncTrackMetaDataset(currentTrackData);
  });

  // 播放歌曲
  SocketClient.on('play:track', (track) => {
    console.log('[Display] 收到播放指令:', track.title);
    currentTrackData = track;
    // Even a replay of the same playlist entry starts a new section selection.
    sectionAwareLastApplied = null;
    syncTrackMetaDataset(currentTrackData);
    audioDuration = Number.isFinite(track.duration) ? Math.max(0, track.duration) : 0;
    updateProgressBar(0);

    // Phase 5: 套用 offset
    currentOffsetMs = typeof track.offset === 'number' ? track.offset : 0;
    KaraokeEngine.setOffset(currentOffsetMs, { newTrack: true });
    if (typeof track.offset === 'number') {
      console.log(`[Display] 套用時間偏移: ${currentOffsetMs}ms`);
    }

    previewSampleActive = false;
    if (track.lyrics || (Array.isArray(track.parsedLyrics) && track.parsedLyrics.length > 0)) {
      KaraokeEngine.loadLyrics(track.lyrics, track.lyricsType || 'lrc', track.parsedLyrics);
    } else {
      // A new song with no lyrics must not reuse the previous song's source.
      KaraokeEngine.clearDisplay({ hard: true });
    }

    // 尊重 autoplay：載入待命（autoplay=false）時不要讓歌詞自走，等使用者按播放
    isControllerPlaying = track.autoplay !== false;
    syncTimeMs = 0;
    lastSyncTimestamp = performance.now();

    // Phase 7: 重置節拍器狀態
    hideMetronome();
  });

  // 播放/暫停
  SocketClient.on('play:toggle', ({ playing } = {}) => {
    isControllerPlaying = playing;
    if (playing) lastSyncTimestamp = performance.now();
  });

  // 播放清單播完最後一首、沒有下一首可接：清空歌詞，不能讓最後一句永遠卡在畫面上。
  SocketClient.on('play:stop', () => {
    isControllerPlaying = false;
    audioDuration = 0;
    updateProgressBar(0);
    currentTrackData = null;
    sectionAwareLastApplied = null;
    syncTrackMetaDataset(null);
    // hard：整首播完，連歌詞來源一起清掉並停時鐘，殘留的一幀 onFrame 也不會把最後一句畫回來
    KaraokeEngine.clearDisplay({ hard: true });
    hideMetronome();
  });

  // 跳轉
  SocketClient.on('play:seek', (time) => {
    if (typeof time !== 'number' || !isFinite(time)) return;
    // Capture the previous authoritative clock before applying an explicit seek.
    const pausedFromMs = isControllerPlaying === false && !previewSampleActive ? syncTimeMs : undefined;
    syncTimeMs = Math.max(0, time) * 1000;
    lastSyncTimestamp = performance.now();
    KaraokeEngine.update(syncTimeMs, { pausedSeekFromMs: pausedFromMs });
    updateProgressBar(syncTimeMs);
    hideMetronome();
    // 暫停時不執行播放動畫幀，仍要採用跳轉落點所在段落。
    if (!isControllerPlaying) applySectionAwareTemplate(syncTimeMs);
  });

  // 歌詞時間同步
  let seekExitTimer = null;
  let seekDriving = false;
  let lastRafWall = 0; // animationLoop 每幀更新；用於偵測 OBS 節流 rAF
  let seekDriveTimer = null;
  // 節流重繪：rapid 同步時最多每 ~70ms render 一次（含尾呼叫），避免渲染被淹沒卡死
  let lastRenderWall = 0;
  let pendingRender = null;
  function throttledRender() {
    const now = performance.now();
    if (now - lastRenderWall >= 70) {
      lastRenderWall = now;
      KaraokeEngine.update(syncTimeMs);
    } else if (!pendingRender) {
      pendingRender = setTimeout(() => {
        pendingRender = null;
        lastRenderWall = performance.now();
        KaraokeEngine.update(syncTimeMs);
      }, 70 - (now - lastRenderWall));
    }
  }
  SocketClient.on('lyrics:sync', (data) => {
    if (data && typeof data.currentTime === 'number') {
      const now = performance.now();
      // 分流關鍵（v5.2 修卡頓真因）：
      // 面板正常播放時每 200ms 就會發一次 lyrics:sync。過去這裡「每一次」同步都設
      // seekDriving 200ms → 播放期間旗標幾乎恆為 true → rAF 的 60fps 內插迴圈整個被跳過，
      // 畫面實際由 70ms 節流＋未內插的原始同步值驅動＝時間每 200ms 跳一格。
      // GSAP 系模板靠自己的 timeline 時鐘看不出來；直接吃時間值的模板（KTV 掃色、
      // Aura 平滑、先前的海報捲軸彈簧）就整個階梯狀——這才是「卡」的真因。
      // 只有面板明確標記的拖曳才走快速路徑；常規播放同步只更新時鐘基準，
      // 渲染完全交給 rAF 內插（60fps 平滑）。
      // 不要用封包間隔猜測拖曳：正常同步被誤判為 seek 時，rAF 會被停掉，
      // KTV 的掃色就退化成離散更新。面板拖曳時明確帶 seeking。
      const isScrubbing = data.seeking === true;
      syncTimeMs = data.currentTime * 1000;
      lastSyncTimestamp = now;
      // 純視覺顯示端沒有本地音訊 → 用面板同步來的 duration 驅動 OBS 進度條
      if (Number.isFinite(data.duration) && data.duration > 0) audioDuration = data.duration;

      if (isScrubbing) {
        // 明確 seek 立刻同步平滑時鐘，避免小幅跳轉被 6% 校正拖慢。
        smoothClockMs = syncTimeMs;
        smoothClockWall = now;
        // 拖曳/連續跳轉：跳過粒子/入場動畫避免卡死；停止拖曳 280ms 後退出並完整重繪
        if (KaraokeEngine.setFastMode) {
          KaraokeEngine.setFastMode(true);
          clearTimeout(seekExitTimer);
          seekExitTimer = setTimeout(() => {
            KaraokeEngine.setFastMode(false);
            KaraokeEngine.update(syncTimeMs);
          }, 280);
        }
        seekDriving = true; // 由同步事件驅動這幾幀，rAF 不重複 render
        clearTimeout(seekDriveTimer);
        seekDriveTimer = setTimeout(() => { seekDriving = false; }, 200);
        // 直接（節流）重繪：OBS 非作用場景會節流 rAF，拖曳時不能只靠 rAF
        throttledRender();
      } else {
        // 拖曳結束後立即還給 rAF，不能留下上一個 seek 的暫停尾巴。
        if (seekDriving) {
          seekDriving = false;
          clearTimeout(seekDriveTimer);
          if (KaraokeEngine.setFastMode) KaraokeEngine.setFastMode(false);
        }
        if (performance.now() - lastRafWall > 400) {
        // 安全網：OBS 非作用中場景會節流/凍結 rAF——此時常規同步順手補一幀，
        // 切回場景瞬間畫面才不會從很舊的位置跳過來
          KaraokeEngine.update(getCurrentTimeMs());
        }
      }
    }
  });

  // 風格切換（防呆：空值不套用，避免刷「未知風格」警告）
  SocketClient.on('style:change', (style) => {
    if (typeof style === 'string' && style) StylePresets.setStyle(style);
  });

  // 動畫風格微調（覆蓋當前 preset 的動畫參數）
  SocketClient.on('style:override', (overrides) => {
    StylePresets.setOverrides(overrides || {});
  });

  let fontAssetApplyVersion = 0;
  let appliedFontAssets = null;

  function quoteLocalFontFamily(family) {
    return `'${String(family).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }

  // 用 FontFace 直接載入掃描器驗證過的本機字型檔。這是 Windows 使用者字型在 Chromium/CEF
  // 沒有註冊成 CSS family 時的可靠路徑；失敗則保留原本的 CSS fallback，不讓 OBS 出現空字。
  async function applyLocalFontAssets(settings, fallbackStack) {
    const version = ++fontAssetApplyVersion;
    const loader = window.ElitesandFontAssets;
    const mainId = settings.fontAssetId;
    const latinId = settings.fontFamilyLatinAssetId;
    const canLoad = loader && typeof loader.isAssetId === 'function' && typeof loader.load === 'function';
    const key = JSON.stringify([mainId, latinId, settings.fontFamily, settings.fontFamilyLatin]);
    if (appliedFontAssets?.key === key) {
      document.documentElement.style.setProperty('--display-font-family', appliedFontAssets.stack);
      return { version, mainLoaded: appliedFontAssets.mainLoaded };
    }
    if (!canLoad || (!loader.isAssetId(mainId) && !loader.isAssetId(latinId))) {
      appliedFontAssets = null;
      return { version, mainLoaded: false };
    }
    try {
      const results = await Promise.allSettled([
        loader.isAssetId(mainId) ? loader.load(mainId) : null,
        loader.isAssetId(latinId) ? loader.load(latinId) : null,
      ]);
      if (version !== fontAssetApplyVersion) return;
      // A failed Latin face must not discard a successfully loaded CJK face (or vice versa).
      const [main, latin] = results.map(result => result.status === 'fulfilled' ? result.value : null);
      results.filter(result => result.status === 'rejected').forEach(result =>
        console.warn('[Elitesand] 本機字型載入失敗，改用 CSS 字型堆疊：', result.reason?.message || result.reason));
      const mainStack = main ? `${quoteLocalFontFamily(main.family)}, ${settings.fontFamily || fallbackStack}` : (settings.fontFamily || fallbackStack);
      const finalStack = latin
        ? `${quoteLocalFontFamily(latin.family)}, ${mainStack}`
        : (settings.fontFamilyLatin ? `${quoteLocalFontFamily(settings.fontFamilyLatin)}, ${mainStack}` : mainStack);
      document.documentElement.style.setProperty('--display-font-family', finalStack);
      // Cache only successful loads; a failed request must remain retryable.
      appliedFontAssets = results.every(result => result.status === 'fulfilled')
        ? { key, stack: finalStack, mainLoaded: !!main } : null;
      KaraokeEngine.notifyTemplateSettings?.(settings);
      return { version, mainLoaded: !!main };
    } catch (err) {
      if (version !== fontAssetApplyVersion) return;
      // display 是透明 OBS 輸出頁，不顯示錯誤遮罩；面板在選取前已會把錯誤提示給操作者。
      // 資源檔載不進來時，仍優先用 settings.fontFamily（含在地名＋英文別名的候選堆疊），
      // CEF 從 CSS 認得任何一個就照樣渲染；真的都不行才退到 Noto fallback。
      console.warn('[Elitesand] 本機字型載入失敗，改用 CSS 字型堆疊：', err?.message || err);
      document.documentElement.style.setProperty('--display-font-family', settings.fontFamily || fallbackStack);
      KaraokeEngine.notifyTemplateSettings?.(settings);
      return { version, mainLoaded: false };
    }
  }

  // 字型解析探針（診斷用，見 public/js/font-probe.js）。.ttc 等集合字型改走系統名稱
  // 解析後，名稱比不到時是「靜默用備援字」沒有錯誤訊號。這裡在顯示端量一次，探不到就
  // 送一個 diagnostic-only socket 事件給面板提示操作者——不改 state、不持久化、不 broadcast。
  let displayFontProbeTimer = null;
  function scheduleDisplayFontProbe(settings, applied) {
    clearTimeout(displayFontProbeTimer);
    // A verified binary face uses its internal family, not the original OS name.
    if (!applied || applied.version !== fontAssetApplyVersion || applied.mainLoaded) return;
    const version = applied.version;
    const probe = window.ElitesandFontProbe;
    // 只有正式 OBS display 來源回報；面板內的 preview iframe 與 Spout 輸出不回報（避免重複／洗版）。
    if (!probe || typeof probe.check !== 'function' || isSpoutOutput || isPreviewClient) return;
    const raw = (settings && typeof settings.fontFamily === 'string') ? settings.fontFamily : '';
    const names = raw.split(',').map((n) => n.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    if (!names.length) return;
    clearTimeout(displayFontProbeTimer);
    displayFontProbeTimer = setTimeout(async () => {
      let result;
      if (version !== fontAssetApplyVersion) return;
      try { result = await probe.check(names); } catch (_) { return; }
      if (version !== fontAssetApplyVersion) return;
      if (!result || result.resolved !== false || result.reason === 'no-candidates') return;
      try {
        SocketClient.send('font-probe:report', {
          name: String(names[0] || '').slice(0, 80),
          ts: Date.now(),
        });
      } catch (_) { /* 診斷用，送不出去就算了 */ }
    }, 450);
  }

  // 曲名／演出者給模板用（燈牌的下緣銘牌、間奏跑馬）。走 body.dataset 沿用既有慣例，
  // 模板不必自己去接 socket；沒有曲目時清掉，銘牌會整條隱藏。
  function syncTrackLabelDataset(track) {
    const title = track && typeof track.title === 'string' ? track.title.slice(0, 80) : '';
    const artist = track && typeof track.artist === 'string' ? track.artist.slice(0, 60) : '';
    if (title) document.body.dataset.lbTitle = title; else delete document.body.dataset.lbTitle;
    if (artist) document.body.dataset.lbArtist = artist; else delete document.body.dataset.lbArtist;
    return { title, artist };
  }

  function syncTrackMetaDataset(track, label) {
    if (window.DisplayAudioViz) window.DisplayAudioViz.setTrack(track);
    const { title, artist } = label || syncTrackLabelDataset(track);
    if (KaraokeEngine.setTrackMeta) {
      KaraokeEngine.setTrackMeta(track ? {
        id: track.id != null ? String(track.id) : '',
        title,
        artist,
        sections: Array.isArray(track.sections) ? track.sections : null,
        // 文字PV「換一組演出」的變化號（前景頁與後景頁都從同一首的這個欄位拿，規劃才會一致）
        jizuraSalt: Number.isInteger(track.jizuraSalt) && track.jizuraSalt > 0 ? track.jizuraSalt : 0,
      } : null);
    }
  }

  // ─── 歌詞外觀/位置設定（從控制面板即時推送，寫入 CSS 變數）───
  function applyLyricSettings(s) {
    if (!s || typeof s !== 'object') return;
    const previous = lastLyricSettings;
    lastLyricSettings = s; // 段落搭配需要最新的 sectionAwareEnabled / sectionTemplateMap。
    const root = document.documentElement.style;
    root.setProperty('--lyric-offset-x', `${Number.isFinite(s.offsetX) ? s.offsetX : 0}px`);
    root.setProperty('--lyric-offset-y', `${Number.isFinite(s.offsetY) ? s.offsetY : 0}px`);

    // DOM 模板僅移動 CSS 圖層，拖曳微調不必重建當前歌詞或重新播放進場。
    if (previous && (previous.offsetX !== s.offsetX || previous.offsetY !== s.offsetY)
        && !s.sectionAwareEnabled && s.template !== 'particle' && s.template !== 'spellbook') {
      const keys = new Set([...Object.keys(previous), ...Object.keys(s)]);
      const skip = ['offsetX', 'offsetY', 'lyricTemplateSettings', 'lyricPresets'];
      const positionOnly = [...keys].every(key => skip.includes(key) || previous[key] === s[key]
        || (key === 'sectionTemplateMap' && JSON.stringify(previous[key]) === JSON.stringify(s[key])));
      if (positionOnly) return;
    }
    const map = {
      fontSize: ['--display-font-size', v => `${v}px`],
      fontFamily: ['--display-font-family', v => v],
      fontWeight: ['--display-font-weight', v => String(v)],
      color: ['--lyric-color', v => v],
      activeColor: ['--lyric-color-active', v => v],
      // 打字機模板：左右對話泡泡底色（其他模板不吃這兩個變數）
      twBubbleRight: ['--tw-bubble-right', v => v],
      twBubbleLeft: ['--tw-bubble-left', v => v],
      // 紙帶逐字：紙條顏色（其他模板不吃）
      paperstripColor: ['--ps-strip-color', v => v],
      strokeWidth: ['--lyric-stroke-width', v => `${v}px`],
      strokeColor: ['--lyric-stroke-color', v => v],
      shadow: ['--lyric-shadow', v => v === 'none' ? '0 0 0 transparent' : v],
      historyOpacity: ['--lyric-history-opacity', v => String(v)],
      // 歷史歌詞字級：0 = 自動（CSS 內以主字級 58% 計算），>0 = 固定像素。
      // 回傳空字串時 setProperty 會移除該變數 → CSS 的 calc() fallback 生效。
      historyFontSize: ['--lyric-history-font-size', v => (Number(v) > 0 ? `${v}px` : '')],
      verticalPosition: ['--lyric-justify', v => v],   // flex-start/center/flex-end
      horizontalAlign: ['--lyric-align', v => v],
      textAlign: ['--lyric-text-align', v => v],
      paddingX: ['--lyric-padding-x', v => `${v}px`],
      paddingY: ['--lyric-padding-y', v => `${v}px`],
      maxWidth: ['--lyric-max-width', v => `${v}%`],
      // 文字排版細項
      lineHeight: ['--lyric-line-height', v => String(v)],
      letterSpacing: ['--lyric-letter-spacing', v => `${v}px`],
      activeScale: ['--lyric-active-scale', v => String(v)],
      // 合成字串（面板端組好）：發光與背景框。glow='none' 時退化成無視覺的合法 shadow，
      // 確保 active 行 text-shadow 的逗號列表永遠合法（base + glow 兩層）。
      glow: ['--lyric-active-glow', v => (v && v !== 'none') ? v : '0 0 0 transparent'],
      textBg: ['--lyric-text-bg', v => v],
      textBgPad: ['--lyric-text-bg-pad', v => v],
      // 羅馬字（拼音）與諧音外觀
      romajiColor: ['--lyric-romaji-color', v => v],
      romajiSize: ['--lyric-romaji-size', v => `${v}em`],
      xieyinColor: ['--lyric-xieyin-color', v => v],
      xieyinSize: ['--lyric-xieyin-size', v => `${v}em`],
    };
    for (const [key, [cssVar, fmt]] of Object.entries(map)) {
      if (s[key] !== undefined && s[key] !== null && s[key] !== '') {
        root.setProperty(cssVar, fmt(s[key]));
      }
    }
    // 底部極細進度條開關（預設開；OBS 不想要可在面板「歌詞顯示模式」關掉）
    if (obsProgressBar) obsProgressBar.style.display = (s.showProgressBar === true) ? '' : 'none';
    // KTV 伴唱是底部雙行絕對定位，原本 paddingY 的 0..300px 幅度對「上下位置」
    // 太小；把同一個「上下邊距」控制轉成較大的 KTV 專用位移，避免主設定區再多一條 Y 控制。
    if (typeof s.paddingY === 'number') {
      root.setProperty('--ktv-padding-y-offset', `${(s.paddingY - 48) * 3}px`);
    }
    // 中英文分離字體：把英文字體排在主字體「前面」——拉丁字母/數字先被英文字體吃掉，
    // 中日韓字元英文字體沒有字形、自動落到後面的主字體，兩套字體就分開了。
    // fontFamilyLatin 為空＝不指定（英文跟著主字體；上面的 map 已還原成純 fontFamily）。
    let fallbackFontStack = (typeof s.fontFamily === 'string' && s.fontFamily) ? s.fontFamily : root.getPropertyValue('--display-font-family');
    if (typeof s.fontFamilyLatin === 'string' && s.fontFamilyLatin.trim() && typeof s.fontFamily === 'string' && s.fontFamily) {
      const latin = s.fontFamilyLatin.trim();
      const quoted = /[,'"]/.test(latin) ? latin : `'${latin}'`;
      fallbackFontStack = `${quoted}, ${s.fontFamily}`;
      root.setProperty('--display-font-family', fallbackFontStack);
    }
    clearTimeout(displayFontProbeTimer);
    applyLocalFontAssets(s, fallbackFontStack).then(applied => {
      if (applied?.version === fontAssetApplyVersion) scheduleDisplayFontProbe(s, applied);
    });
    // 保留句數
    if (typeof s.historyLines === 'number') {
      KaraokeEngine.setMaxHistoryLines(s.historyLines);
    }
    // 逐字 KTV 模式已移除：經典疊層一律逐句（karaoke.js 的 wordByWord 保持預設 false）；
    // 逐字效果改用獨立的 KTV 伴唱模板。
    // 簡轉繁（setTraditional 內部已對未變更早退，不會多餘重渲染）
    if (typeof s.convertTraditional === 'boolean' && KaraokeEngine.setTraditional) {
      KaraokeEngine.setTraditional(s.convertTraditional);
    }
    // 動畫強度（folia 系模板讀 body dataset；先設好再切模板，mount 時才讀得到正確值）
    if (typeof s.animationIntensity === 'string') {
      document.body.dataset.lyricIntensity = s.animationIntensity;
    }
    // 排版模板專屬設定（直書句流的排向、燈牌的燈色/字型、KTV 間奏字樣、舞台系中央安全距離…）：
    // 由各模板在 register({ settings:[...] }) 自行宣告，LyricTemplateSettings 統一寫進
    // body.dataset / body.style / class，並清掉切走的模板殘留的同類 key。
    // 先於 setTemplate() 呼叫，dataset 才會在模板 mount 前就位。
    if (window.LyricTemplateSettings) window.LyricTemplateSettings.apply(s);
    // 歌詞水平位置：CSS 靠 body class 縮排容器；split 的逐行交替由各模板讀 dataset 處理。
    // 經典疊層完全不支援這個機制（面板已改用九宮格當它的位置控制、對應的四鍵整批隱藏），
    // 但 settings.lyricPosition 的值本身仍會保留使用者在動畫模板下的偏好（不強制清空），
    // 只是套用 class 時要看目前模板：經典疊層永遠不套用，避免使用者切回動畫時設過
    // 偏左/偏右，再切回經典疊層時 body 還留著 .lyric-pos-left/right，
    // 把 #lyrics-container 卡死在半邊、九宮格看起來像被鎖住只剩上中下能調。
    if (typeof s.lyricPosition === 'string') {
      document.body.dataset.lyricPos = s.lyricPosition;
      document.body.classList.remove('lyric-pos-left', 'lyric-pos-right', 'lyric-pos-split');
      const isClassic = s.template === 'classic' || s.template === 'columnflow';
      if (!isClassic && s.lyricPosition !== 'center') document.body.classList.add(`lyric-pos-${s.lyricPosition}`);
    }
    // 排版模板（v4）：setTemplate 內部已對同值早退，高頻重送設定不會反覆重建畫面
    if (typeof s.template === 'string' && KaraokeEngine.setTemplate) {
      lastUserSelectedTemplateId = s.template; // 段落感知切換要記住「使用者實際選的」，不是目前掛載中的
      sectionAwareBaseTemplateId = null; sectionAwareLastApplied = null; // 使用者手動換過模板，下一幀重新判斷基準
      KaraokeEngine.setTemplate(s.template);
    }
    // 通知目前模板「設定更新了」，讓純設定驅動、跟播放進度無關的畫面（例如直書句流的
    // 中央安全距離引導線）不必等下一次 onFrame／onSeek 就能即時反映——暫停或還沒開始播放時
    // 根本不會再有下一次。
    if (KaraokeEngine.notifyTemplateSettings) {
      KaraokeEngine.notifyTemplateSettings(s);
    }
    // 自訂背景（Phase 4）
    applyBackgroundSettings(s);
    // 音波背景（後景頁才有畫布；其他頁面呼叫了也不做事）
    if (window.DisplayAudioViz) window.DisplayAudioViz.applySettings(s);
  }

  // ─── 自訂背景（Phase 4）───
  // 搭 lyric-settings:update 便車，不新增 socket 事件。預設 displayBgImage='' = 完全透明，行為不變。
  // 注意：鍵名刻意加 display 前綴，避免與既有「歌詞文字背景框」的 bgColor/bgOpacity 撞名。
  const backgroundEl = document.getElementById('display-background');
  let lastDisplayBgOpacity = 1; // 記住使用者設定值，緊急隱藏解除時用它還原（而非硬回 1）
  function applyBackgroundSettings(s) {
    if (!backgroundEl) return;
    if (typeof s.displayBgImage === 'string') {
      backgroundEl.style.backgroundImage = s.displayBgImage
        ? `url('/background/${encodeURIComponent(s.displayBgImage)}')`
        : 'none';
    }
    if (typeof s.displayBgOpacity === 'number') {
      lastDisplayBgOpacity = Math.max(0, Math.min(1, s.displayBgOpacity));
      // Store changes while hidden without restoring the rendered background.
      if (!emergencyOverlayHidden) backgroundEl.style.opacity = String(lastDisplayBgOpacity);
    }
    if (typeof s.displayBgFit === 'string') {
      const sizeMap = { cover: 'cover', contain: 'contain', fill: '100% 100%' };
      backgroundEl.style.backgroundSize = sizeMap[s.displayBgFit] || 'cover';
    }
  }

  // 排版模式拖動中，收到的設定先暫存、伺服器回彈的舊位移要讓位給本地位置（見 preview-layout-frame.js
  // 的 filterIncoming）；沒開排版模式（含所有正式 OBS 來源）時 layoutController 永遠是 null，行為跟以前一樣。
  function applyIncomingLyricSettings(s, source) {
    const next = layoutController ? layoutController.filterIncoming(s, source) : s;
    if (next) applyLyricSettings(next);
  }
  SocketClient.on('lyric-settings:update', (s) => applyIncomingLyricSettings(s, 'socket'));

  // ─── 排版模式（只有面板內嵌的預覽 iframe 會用到）───
  // 正式 OBS 來源沒有 preview=1，下面的 message 監聽一開頭就擋掉；排版用的兩支腳本也只在父視窗
  // 要求時才動態載入，所以 OBS 不會多任何事件監聽、外框或腳本。
  let layoutController = null;
  let layoutQueue = null;
  function loadLayoutScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = reject;
      document.head.appendChild(el);
    });
  }
  function setLayoutMode(msg) {
    if (!isPreview) return;
    if (!msg.on && !layoutController && !layoutQueue) return;
    if (!layoutQueue) {
      layoutQueue = loadLayoutScript('/js/preview-layout.js')
        .then(() => loadLayoutScript('/js/preview-layout-frame.js'))
        .then(() => {
          layoutController = window.PreviewLayoutFrame.attach({
            root: () => document.getElementById('karaoke-display'),
            getSettings: () => lastLyricSettings,
            // 只換位移、其他設定沿用最新一份；DOM 模板因此只改 CSS 變數，不重建歌詞。
            applyOffset: (x, y) => {
              if (lastLyricSettings) applyLyricSettings({ ...lastLyricSettings, offsetX: x, offsetY: y });
              else {
                document.documentElement.style.setProperty('--lyric-offset-x', `${x}px`);
                document.documentElement.style.setProperty('--lyric-offset-y', `${y}px`);
              }
            },
            applySettings: applyLyricSettings,
            // 文字PV 的角色區域／頭臉框（千分比）：只換這四個值，其他設定沿用最新一份
            applyZone: (z, id) => {
              if (!lastLyricSettings) return;
              const k = id === 'head' ? ['jizuraHeadX', 'jizuraHeadY', 'jizuraHeadW', 'jizuraHeadH'] : ['jizuraAvatarX', 'jizuraAvatarY', 'jizuraAvatarW', 'jizuraAvatarH'];
              applyLyricSettings({ ...lastLyricSettings, [k[0]]: z.x, [k[1]]: z.y, [k[2]]: z.w, [k[3]]: z.h });
            },
            hasCanvasLyrics: () => Boolean(document.querySelector('#particle-root, #spellbook-root, #jizura-root, .word-stage-canvas')),
            isPlaying: () => isControllerPlaying && !previewSampleActive,
            showSample: renderPreviewSample,
            post: (data) => window.parent.postMessage(data, window.location.origin),
          });
        });
    }
    // 依序套用：開了又馬上關時，關的那一次一定排在開的後面。
    layoutQueue = layoutQueue.then(() => { if (layoutController) layoutController.set(msg); })
      .catch(() => { layoutQueue = null; });
  }

  // 面板即時預覽：控制面板內嵌的 /display?preview=1 iframe 會收到 postMessage，
  // 即時預覽只信任同源控制面板的父視窗。正式 OBS 來源透過 socket 更新。
  window.addEventListener('message', (e) => {
    if (!isPreview || window.parent === window || e.source !== window.parent || e.origin !== window.location.origin) return;
    const d = e.data;
    if (d && d.type === 'lyric-settings:preview' && d.settings) {
      applyIncomingLyricSettings(d.settings, 'panel');
      if (layoutController) layoutController.refresh();
    } else if (d && d.type === 'audio-viz:preview' && d.audioViz) {
      // 面板拖音波背景的滑桿時先送到預覽（不等伺服器往返）；只帶 audioViz，不動歌詞設定
      if (window.DisplayAudioViz) window.DisplayAudioViz.applySettings({ audioViz: d.audioViz });
    } else if (d && d.type === 'lyric-layout:set') {
      setLayoutMode(d);
    } else if (d && d.type === 'lyrics-preview:sample') {
      // replay＝面板自動要求的示範（萬聖咒字選效果）；真的有歌在播時不能把歌詞換掉
      if (d.replay && isControllerPlaying && !previewSampleActive) return;
      renderPreviewSample();
      // The interactive tour must unlock only after the real preview handled the sample.
      // Reply to the exact source window; no playback or server state is changed.
      window.parent.postMessage({ type: 'lyrics-preview:sample-ready' }, window.location.origin);
    }
  });

  // 羅馬拼音模式
  SocketClient.on('romanization:mode', (mode) => {
    KaraokeEngine.setRomanizationMode(mode);
  });

  // ─── 緊急隱藏（最高優先權，即時回應，不可有動畫延遲）───

  // 緊急隱藏＝只隱藏「自家的」疊加元素（歌詞/節拍器/進度條）。
  // 絕對不能用全黑遮罩蓋畫面——OBS 疊加層是透明的，黑幕會把使用者的整個場景蓋掉（實機回報）。
  function applyEmergencyHide(confirmed = true) {
    emergencyOverlayHidden = true;
    if (confirmed) missedEmergencyShow = false;
    lyricsContainer.style.opacity = '0';
    lyricsContainer.style.pointerEvents = 'none';
    hideMetronome();
    if (obsProgressFill) obsProgressFill.style.opacity = '0';
    if (backgroundEl) backgroundEl.style.opacity = '0';
    if (window.DisplayAudioViz) window.DisplayAudioViz.setHidden(true);
  }
  function clearEmergencyHide() {
    emergencyOverlayHidden = false;
    missedEmergencyShow = false;
    lyricsContainer.style.opacity = '1';
    lyricsContainer.style.pointerEvents = '';
    if (obsProgressFill) obsProgressFill.style.opacity = '';
    if (backgroundEl) applyBackgroundSettings({ displayBgOpacity: lastDisplayBgOpacity });
    if (window.DisplayAudioViz) window.DisplayAudioViz.setHidden(false);
  }

  SocketClient.on('emergency:hide', () => {
    if (isPreview) { document.body.classList.add('emergency-active'); return; } // 預覽不隱藏，只標記
    applyEmergencyHide();
  });

  SocketClient.on('emergency:show', () => {
    if (isPreview) { document.body.classList.remove('emergency-active'); return; }
    clearEmergencyHide();
  });

  // ─── 羅馬化完成推播 ───

  SocketClient.on('lyrics:romanized', (data) => {
    console.log('[Display] 收到羅馬化更新');
    if (data && data.parsedLyrics) {
      KaraokeEngine.updateRomanization(data.parsedLyrics);
    }
  });

  // ═══════════════════════════════════════════
  // Phase 5: 歌詞即時更新（手動覆蓋後）
  // ═══════════════════════════════════════════

  SocketClient.on('lyrics:updated', (data) => {
    console.log('[Display] 收到歌詞更新:', data.source);
    if (data && data.lyrics) {
      KaraokeEngine.loadLyrics(data.lyrics, data.lyricsType || 'lrc', data.parsedLyrics);
      // Loading lyrics clears their frame. At the frozen position there is no next playing frame.
      if (!isControllerPlaying && syncTimeMs > 0 && !previewSampleActive
          && !isBackLayer && !isSpoutBack && data.trackId && data.trackId === currentTrackData?.id) {
        KaraokeEngine.drawPausedLyricsEdit?.(syncTimeMs);
      }
    }
  });

  // ═══════════════════════════════════════════
  // Phase 5: 時間偏移更新
  // ═══════════════════════════════════════════

  SocketClient.on('offset:update', (data) => {
    if (data && currentTrackData && data.trackId === currentTrackData.id) {
      currentOffsetMs = data.offset || 0;
      KaraokeEngine.setOffset(currentOffsetMs);
      console.log(`[Display] 時間偏移更新: ${currentOffsetMs}ms`);
    }
  });

  // ═══════════════════════════════════════════
  // Phase 7: 變速更新
  //
  // 這裡刻意沒有 pitch:update 的監聽器：顯示端不出聲，變調在純視覺端沒有任何
  // 效果（2026-09 死碼清理移除）。變速則相反——必須收，因為歌詞時鐘要跟著變。
  // ═══════════════════════════════════════════

  SocketClient.on('speed:update', (rate) => {
    if (!Number.isFinite(rate)) return;
    const oldRate = currentPlaybackRate;
    const nextRate = Math.max(0.5, Math.min(1.5, rate));

    // 關鍵：速率變更時，必須重新校準 syncTimeMs
    // 因為 getCurrentTimeMs() 依賴 playbackRate 計算已過時間
    // 切換速率的瞬間，要將目前計算出的時間固定為新的 syncTimeMs
    if (oldRate !== nextRate) {
      // Capture elapsed music time at the OLD rate before changing the slope.
      // Otherwise the whole interval since the last sync is rescaled, causing a jump.
      syncTimeMs = getCurrentTimeMs();
      lastSyncTimestamp = performance.now();
    }
    currentPlaybackRate = nextRate;
  });

  // ═══════════════════════════════════════════
  // Phase 7: 前奏倒數提示開關
  // ═══════════════════════════════════════════

  SocketClient.on('metronome:update', (enabled) => {
    metronomeEnabled = !!enabled;
    if (!metronomeEnabled) {
      hideMetronome();
    }
    console.log(`[Display] 前奏倒數提示: ${metronomeEnabled ? '啟用' : '停用'}`);
  });

  // ═══════════════════════════════════════════
  // Phase 5: OBS 斷線重連狀態恢復
  // ═══════════════════════════════════════════

  SocketClient.on('state:recovery', (state) => {
    console.log('[Display] 收到完整狀態恢復');
    applyRecoveryState(state);
  });

  function restorePlaybackClock(state) {
    if (!Number.isFinite(state.currentTime * 1000) || typeof state.currentTime !== 'number' || state.currentTime < 0) return;
    // The server measures age using its own clock. Never compare its absolute
    // timestamp with this machine's Date.now(). Old servers safely omit age.
    const age = Number.isFinite(state.playbackAgeMs)
      && state.playbackAgeMs >= 0 && state.playbackAgeMs <= 30000 ? state.playbackAgeMs : 0;
    syncTimeMs = state.currentTime * 1000 + (state.isPlaying ? age * currentPlaybackRate : 0);
    lastSyncTimestamp = performance.now();
  }

  // 清除全部可能只送狀態快照，未另送 play:stop。缺欄、待命或示範預覽都不是停播。
  // 即使沒有歌詞，燈牌銘牌與音波還可能持有這首歌。
  function clearStoppedTrackSnapshot(state) {
    if (!currentTrackData || previewSampleActive || state.currentTrack !== null
      || state.currentTrackStarted !== false || state.isPlaying !== false || state.currentTime !== 0) return;
    currentTrackData = null;
    sectionAwareLastApplied = null;
    syncTrackMetaDataset(null);
    KaraokeEngine.clearDisplay({ hard: true });
    hideMetronome();
    audioDuration = 0;
    updateProgressBar(0);
  }

  function isUnchangedSectionSnapshot(state) {
    const current = currentTrackData;
    const next = state.currentTrack;
    return !previewSampleActive && lastLyricSettings?.sectionAwareEnabled
      && sectionAwareBaseTemplateId !== null && sectionAwareLastApplied !== null
      && sectionAwareLastApplied !== sectionAwareBaseTemplateId
      && current?.id && current.id === next?.id && current.entryId === next.entryId
      && JSON.stringify(current.sections ?? null) === JSON.stringify(next.sections ?? null)
      && JSON.stringify(lastLyricSettings) === JSON.stringify(state.lyricSettings);
  }

  SocketClient.on('state:sync', (state) => {
    clearStoppedTrackSnapshot(state);
    // 基本狀態同步（不含歌詞恢復）
    if (state.style) StylePresets.setStyle(state.style);
    if (state.styleOverrides) StylePresets.setOverrides(state.styleOverrides);
    if (state.romanizationMode) KaraokeEngine.setRomanizationMode(state.romanizationMode);
    if (state.emergencyHide && !isPreview) {
      applyEmergencyHide();
    } else {
      clearEmergencyHide();
    }

    // Phase 5: 套用 offset
    if (typeof state.currentOffset === 'number') {
      currentOffsetMs = state.currentOffset;
      KaraokeEngine.setOffset(currentOffsetMs);
    }

    // Phase 7: 套用 speed（pitch 在純視覺端沒有效果，不還原）
    if (Number.isFinite(state.playbackRate)) {
      currentPlaybackRate = Math.max(0.5, Math.min(1.5, state.playbackRate));
    }
    if (typeof state.metronomeEnabled === 'boolean') {
      metronomeEnabled = state.metronomeEnabled;
    }
    // The Lightboard plate reads these names in the existing settings render.
    // Keep the playback metadata/lyric handling below in its original order.
    const trackLabel = state.currentTrack && syncTrackLabelDataset(state.currentTrack);
    // An unrelated playlist/transport snapshot also carries settings. Don't
    // remount the base template while an unchanged section override is showing,
    // especially when paused and there will be no animation frame to restore it.
    if (state.lyricSettings && typeof state.lyricSettings === 'object' && !isUnchangedSectionSnapshot(state)) {
      applyLyricSettings(state.lyricSettings);
    }

    // 同步當前歌曲（僅在沒有歌詞時恢復）
    if (state.currentTrack) {
      currentTrackData = state.currentTrack;
      syncTrackMetaDataset(currentTrackData, trackLabel);

      if (typeof state.currentTrack.offset === 'number') {
        currentOffsetMs = state.currentTrack.offset;
        KaraokeEngine.setOffset(currentOffsetMs);
      }

      if (state.currentTrack.lyrics && (!KaraokeEngine.getLyrics().length || previewSampleActive)) {
        previewSampleActive = false;
        KaraokeEngine.loadLyrics(state.currentTrack.lyrics, state.currentTrack.lyricsType || 'lrc', state.currentTrack.parsedLyrics);
      }
    }

    if (state.isPlaying !== undefined) {
      isControllerPlaying = state.isPlaying;
    }

    restorePlaybackClock(state);
  });

  /**
   * 套用完整恢復狀態（OBS 重載時使用）
   */
  function applyRecoveryState(state) {
    if (!state) return;
    clearStoppedTrackSnapshot(state);

    // 風格
    if (state.style) StylePresets.setStyle(state.style);
    if (state.styleOverrides) StylePresets.setOverrides(state.styleOverrides);

    // 羅馬模式
    if (state.romanizationMode) KaraokeEngine.setRomanizationMode(state.romanizationMode);

    // 緊急隱藏
    if (state.emergencyHide && !isPreview) {
      applyEmergencyHide(state.emergencyHide === true);
    } else if (!isPreview && missedEmergencyShow && state.emergencyHide === false) {
      // OBS 斷線時可能漏收「顯示」。只有舊連線留下的隱藏才依復原解除；新 hide 仍優先。
      clearEmergencyHide();
    }

    // Offset
    if (typeof state.currentOffset === 'number') {
      currentOffsetMs = state.currentOffset;
      KaraokeEngine.setOffset(currentOffsetMs);
    }

    // Phase 7: 恢復 speed（pitch 在純視覺端沒有效果，不還原）
    if (Number.isFinite(state.playbackRate)) {
      currentPlaybackRate = Math.max(0.5, Math.min(1.5, state.playbackRate));
    }
    if (typeof state.metronomeEnabled === 'boolean') {
      metronomeEnabled = state.metronomeEnabled;
    }

    const trackLabel = state.currentTrack && syncTrackLabelDataset(state.currentTrack);
    // 套用持久化的歌詞外觀/位置設定（OBS 重載 / 重開程式時還原，否則會退回預設）
    if (state.lyricSettings && typeof state.lyricSettings === 'object') {
      applyLyricSettings(state.lyricSettings);
    }

    // 當前歌曲 + 歌詞
    if (state.currentTrack) {
      currentTrackData = state.currentTrack;
      syncTrackMetaDataset(currentTrackData, trackLabel);

      if (typeof state.currentTrack.offset === 'number') {
        currentOffsetMs = state.currentTrack.offset;
        KaraokeEngine.setOffset(currentOffsetMs);
      }

      // 斷線中可能漏收 play:track。完整恢復也接住只有解析資料的歌；
      // 省略歌詞欄位的摘要不表示已清空，不能據此丟掉剛套用的手動歌詞。
      const { id, lyrics, lyricsType, parsedLyrics, hasLyrics } = state.currentTrack;
      const noRaw = typeof id === 'string' && id.length > 0 && (lyrics === null || lyrics === '');
      const parsedOnly = noRaw && hasLyrics === true && Array.isArray(parsedLyrics)
        && parsedLyrics.some(line => Number.isFinite(line?.time) && typeof line.text === 'string');
      if (lyrics || parsedOnly) {
        previewSampleActive = false;
        KaraokeEngine.loadLyrics(lyrics, lyricsType || 'lrc', parsedLyrics);
      } else if (noRaw && !previewSampleActive && hasLyrics === false
        && (parsedLyrics === null || (Array.isArray(parsedLyrics) && parsedLyrics.length === 0))
        && KaraokeEngine.getLyrics()?.length) {
        KaraokeEngine.clearDisplay({ hard: true });
      }

    }

    // 播放狀態 + currentTime 補償
    if (typeof state.isPlaying === 'boolean') {
      isControllerPlaying = state.isPlaying;
    }

    restorePlaybackClock(state);
    const recoveredDuration = state.currentTrack?.duration;
    audioDuration = Number.isFinite(recoveredDuration) ? Math.max(0, recoveredDuration) : 0;
    updateProgressBar(state.currentTrack ? syncTimeMs : 0);
  }

  // ─── 啟動動畫迴圈 ───
  animFrameId = requestAnimationFrame(animationLoop);

  // ═══════════════════════════════════════════
  // 連線狀態橫幅
  // ═══════════════════════════════════════════

  SocketClient.on('connection-change', (connected) => {
    if (!connected && emergencyOverlayHidden) missedEmergencyShow = true;
    const banner = document.getElementById('connection-banner');
    if (!connected && banner) {
      banner.classList.add('visible');
    } else if (banner) {
      banner.classList.remove('visible');
    }
  });

  // ─── Phase 5: 頁面載入時主動請求狀態恢復 ───
  // 延遲 500ms 確保 Socket 連線已建立
  setTimeout(() => {
    if (SocketClient.connected()) {
      console.log('[Display] 主動請求狀態恢復');
      SocketClient.send('state:request');
    }
  }, 500);

  // ─── 清理 ───
  window.addEventListener('beforeunload', () => {
    if (animFrameId) cancelAnimationFrame(animFrameId);
  });
})();
