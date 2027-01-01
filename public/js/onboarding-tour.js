/**
 * Elitesand Pro — interactive onboarding tour.
 *
 * Keeps business state in the existing app modules. This file only navigates,
 * positions the spotlight, and listens for visible completion signals.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'elite-interactive-tour-v3';
  const ADVANCED_LYRICS_STORAGE_KEY = 'elite-advanced-lyrics-tour-v1';
  const ADVANCED_OBS_STORAGE_KEY = 'elite-advanced-obs-tour-v1';
  const ADVANCED_LIVE_STORAGE_KEY = 'elite-advanced-live-tour-v1';
  const HALLOWEEN_STORAGE_KEY = 'elite-halloween-tour-2026-v1';
  const CHRISTMAS_STORAGE_KEY = 'elite-christmas-tour-2026-v1';
  const CARDS_STORAGE_KEY = 'elite-practice-cards-tour-v1';
  const CARD_POOL_STORAGE_KEY = 'elite-practice-card-pool-tour-v1';
  const PRACTICE_STORAGE_KEY = 'elite-practice-tour-v1';
  const PUBLIC_REQUEST_STORAGE_KEY = 'elite-public-request-tour-v1';
  // 舊版導覽的完成／延後紀錄：刻意不再讀取，留著是為了標明「這些 key 已經不會擋住新使用者」
  // （tests/onboarding-tour.test.js 會檢查它們仍列在這裡）。
  const LEGACY_COMPLETE_KEYS = ['elite-guide-completed-v2', 'elite-guide-completed-v1']; // eslint-disable-line no-unused-vars
  const LEGACY_POSTPONED_KEY = 'elite-guide-postponed-v2'; // eslint-disable-line no-unused-vars
  const TOUR_VERSION = 6; // 6：2026-10 面板改版，主線改走新版面（升級者會再看到一次歡迎）
  const ADVANCED_TOUR_VERSION = 7; // 7：2026-10-09 教學加細（歌詞章 6 步）、AI 伴奏與雙路音訊移到第三章「伴奏與直播現場」
  const HOLE_PADDING = 9;
  const VIEWPORT_MARGIN = 10;
  const CARD_GAP = 30;
  const MIN_TOUR_VIEWPORT_WIDTH = 640;
  const MIN_TOUR_VIEWPORT_HEIGHT = 480;

  // v6（2026-10-04 面板改版）：主線照「第一次開台」的實際動線——
  // 頂欄 → 加歌框 → 清單準備徽章 → 準備區（換歌詞／對時）→ 播放列 → 畫面三層 → 拖進 OBS。
  // 目標一律用 index.html 裡的靜態容器（瘦身腳本是把元素搬進新容器，id 不變）。
  const STEPS = [
    {
      id: 'navigation',
      view: 'karaoke',
      target: '.sidebar',
      mobileTarget: '.nav-item[data-nav="karaoke"]',
      title: 'tour.step.navigation.title',
      body: 'tour.step.navigation.body',
      hint: 'tour.step.navigation.hint',
    },
    {
      id: 'source',
      view: 'karaoke',
      target: '#music-source-card',
      mobileTarget: '#music-source-card',
      title: 'tour.step.source.title',
      body: 'tour.step.source.body',
      mobileBody: 'tour.step.source.mobileBody',
      hint: 'tour.step.source.hint',
      action: 'sample',
      requiresSource: true,
    },
    {
      id: 'readiness',
      view: 'karaoke',
      cardInside: true,
      target: '#playlist',
      mobileTarget: '#playlist',
      title: 'tour.step.readiness.title',
      body: 'tour.step.readiness.body',
      hint: 'tour.step.readiness.hint',
    },
    {
      id: 'prep',
      view: 'karaoke',
      cardInside: true,
      target: '#live-prep',
      mobileTarget: '.offset-row',
      title: 'tour.step.prep.title',
      body: 'tour.step.prep.body',
      hint: 'tour.step.prep.hint',
    },
    {
      id: 'player',
      view: 'karaoke',
      target: '.now-playing-hero',
      mobileTarget: '.np-controls',
      title: 'tour.step.player.title',
      body: 'tour.step.player.body',
      hint: 'tour.step.player.hint',
    },
    {
      id: 'style',
      view: 'settings',
      target: '#template-buttons',
      mobileTarget: '.lyric-template-card.active',
      title: 'tour.step.style.title',
      body: 'tour.step.style.body',
      hint: 'tour.step.style.hint',
      action: 'cycleStyle',
    },
    {
      id: 'obs',
      view: 'general',
      // 桌面版教拖放（#obs-launcher 在 /api/obs-launcher 回來後才顯示；未顯示時 spotlight 退回整張卡）
      target: '#obs-launcher',
      fallbackTarget: '#obs-url-card',
      mobileTarget: '#copy-obs-url',
      title: 'tour.step.obs.title',
      body: 'tour.step.obs.body',
      hint: 'tour.step.obs.hint',
    },
  ];

  const ADVANCED_LYRICS_STEPS = [
    {
      id: 'lyrics-source',
      view: 'karaoke',
      target: '#btn-lyrics-picker',
      mobileTarget: '#btn-lyrics-picker',
      title: 'tour.advanced.step.lyricsSource.title',
      body: 'tour.advanced.step.lyricsSource.body',
      hint: 'tour.advanced.step.lyricsSource.hint',
    },
    {
      id: 'lyrics-paste',
      view: 'karaoke',
      target: '#btn-paste-lyrics',
      mobileTarget: '#btn-paste-lyrics',
      title: 'tour.advanced.step.lyricsPaste.title',
      body: 'tour.advanced.step.lyricsPaste.body',
      hint: 'tour.advanced.step.lyricsPaste.hint',
    },
    {
      id: 'lyrics-align',
      view: 'karaoke',
      target: '#offset-align',
      mobileTarget: '#offset-align',
      title: 'tour.advanced.step.lyricsAlign.title',
      body: 'tour.advanced.step.lyricsAlign.body',
      hint: 'tour.advanced.step.lyricsAlign.hint',
    },
    {
      id: 'lyrics-nudge',
      view: 'karaoke',
      prepTab: 'sync',
      target: '.offset-row',
      mobileTarget: '.offset-row',
      title: 'tour.advanced.step.lyricsNudge.title',
      body: 'tour.advanced.step.lyricsNudge.body',
      hint: 'tour.advanced.step.lyricsNudge.hint',
    },
    {
      id: 'lyrics-timeline',
      view: 'karaoke',
      prepTab: 'sync',
      target: '#btn-lyrics-timeline',
      mobileTarget: '#btn-lyrics-timeline',
      title: 'tour.advanced.step.lyricsTimeline.title',
      body: 'tour.advanced.step.lyricsTimeline.body',
      hint: 'tour.advanced.step.lyricsTimeline.hint',
    },
    {
      id: 'lyrics-badges',
      view: 'karaoke',
      target: '#playlist',
      mobileTarget: '#playlist',
      title: 'tour.advanced.step.lyricsBadges.title',
      body: 'tour.advanced.step.lyricsBadges.body',
      hint: 'tour.advanced.step.lyricsBadges.hint',
    },
  ];

  const ADVANCED_OBS_STEPS = [
    {
      id: 'obs-drag',
      view: 'general',
      target: '#obs-launcher',
      fallbackTarget: '#obs-url-card',
      mobileTarget: '#copy-obs-url',
      title: 'tour.advanced.step.obsDrag.title',
      body: 'tour.advanced.step.obsDrag.body',
      hint: 'tour.advanced.step.obsDrag.hint',
    },
    {
      id: 'obs-add',
      view: 'general',
      // 整張卡片太高：1280×800 時導覽卡放不下，會變成「請把視窗拉大」。只聚光網址那一列
      target: '#obs-url-row',
      mobileTarget: '#obs-url',
      title: 'tour.advanced.step.obsUrl.title',
      body: 'tour.advanced.step.obsUrl.body',
      hint: 'tour.advanced.step.obsUrl.hint',
    },
    {
      id: 'obs-status',
      view: 'general',
      target: '#display-source-status',
      mobileTarget: '#display-source-status',
      title: 'tour.advanced.step.obsStatus.title',
      body: 'tour.advanced.step.obsStatus.body',
      hint: 'tour.advanced.step.obsStatus.hint',
    },
    {
      id: 'obs-websocket',
      view: 'general',
      target: '#obs-ws-connect',
      mobileTarget: '#obs-ws-connect',
      title: 'tour.advanced.step.obsWebSocket.title',
      body: 'tour.advanced.step.obsWebSocket.body',
      hint: 'tour.advanced.step.obsWebSocket.hint',
    },
    {
      id: 'obs-create',
      view: 'general',
      target: '#obs-ws-create',
      mobileTarget: '#obs-ws-create',
      title: 'tour.advanced.step.obsCreate.title',
      body: 'tour.advanced.step.obsCreate.body',
      hint: 'tour.advanced.step.obsCreate.hint',
    },
  ];

  const ADVANCED_LIVE_STEPS = [
    {
      id: 'live-ai-separation',
      view: 'karaoke',
      prepTab: 'ai',
      target: '#home-ai-make-all',
      mobileTarget: '#home-ai-make-all',
      title: 'tour.advanced.step.liveAiSeparation.title',
      body: 'tour.advanced.step.liveAiSeparation.body',
      hint: 'tour.advanced.step.liveAiSeparation.hint',
    },
    {
      id: 'live-dual-audio',
      view: 'general',
      // 整張卡片太高（同 obs-add），聚光第一個要動的「重新整理裝置清單」
      target: '#dual-audio-refresh-devices',
      mobileTarget: '#dual-audio-refresh-devices',
      title: 'tour.advanced.step.liveDualAudio.title',
      body: 'tour.advanced.step.liveDualAudio.body',
      hint: 'tour.advanced.step.liveDualAudio.hint',
    },
    {
      id: 'live-setlist',
      view: 'setlist',
      target: '#copy-setlist-url',
      mobileTarget: '#copy-setlist-url',
      title: 'tour.advanced.step.liveSetlist.title',
      body: 'tour.advanced.step.liveSetlist.body',
      hint: 'tour.advanced.step.liveSetlist.hint',
    },
    {
      id: 'live-delete-played',
      view: 'karaoke',
      target: '#playlist-filter-mode',
      mobileTarget: '#playlist-filter-mode',
      title: 'tour.advanced.step.liveDeletePlayed.title',
      body: 'tour.advanced.step.liveDeletePlayed.body',
      hint: 'tour.advanced.step.liveDeletePlayed.hint',
    },
    {
      id: 'live-session',
      view: 'karaoke',
      prepTab: 'session',
      target: '#session-status',
      mobileTarget: '#session-status',
      title: 'tour.advanced.step.liveSession.title',
      body: 'tour.advanced.step.liveSession.body',
      hint: 'tour.advanced.step.liveSession.hint',
    },
    {
      id: 'live-chapters',
      view: 'karaoke',
      prepTab: 'session',
      target: '#btn-copy-chapters',
      mobileTarget: '#btn-copy-chapters',
      title: 'tour.advanced.step.liveChapters.title',
      body: 'tour.advanced.step.liveChapters.body',
      hint: 'tour.advanced.step.liveChapters.hint',
    },
    {
      id: 'live-twitch',
      view: 'general',
      target: '#twitch-connect',
      mobileTarget: '#twitch-connect',
      title: 'tour.advanced.step.liveTwitch.title',
      body: 'tour.advanced.step.liveTwitch.body',
      hint: 'tour.advanced.step.liveTwitch.hint',
    },
  ];

  const HALLOWEEN_STEPS = [
    ['mode', '.view[data-view="halloween"] [role="radiogroup"]'],
    ['potions', '#halloween-potions-form .potion-row'],
    ['tags', '#halloween-config-form .seasonal-tier-grid'],
    ['donation', '#halloween-add-form'],
    ['brew', '#halloween-cauldron-actions'],
    ['obs', '.view[data-view="halloween"] .seasonal-preview-frame'],
  ].map(([id, target]) => ({
    id: `halloween-${id}`, view: 'halloween', target,
    title: `halloween.tour.${id}.title`, body: `halloween.tour.${id}.body`, hint: 'halloween.tour.hint',
  }));
  // 聖誕活動分頁：第一次點進去才自動開始；各子分頁由 ui:reveal 切過去
  const CHRISTMAS_STEPS = [
    ['donation', '#christmas-add-form'],
    ['obs', '.view[data-view="christmas"] .seasonal-preview-frame'],
    ['setup', '#christmas-config-form'],
    ['cardSend', '#christmas-cards-panel'],
    ['cardPreview', '#christmas-cards-preview-panel'],
    ['cardSession', '#christmas-cards-session-panel'],
  ].map(([id, target]) => ({
    id: `christmas-${id}`, view: 'christmas', target,
    cardInside: id === 'cardSend' || id === 'cardPreview',
    title: `christmas.tour.${id}.title`, body: `christmas.tour.${id}.body`, hint: 'christmas.tour.hint',
  }));
  // 練唱分頁：第一次點進去才開始；右欄設定的分頁由 ui:reveal 切到目標所在那一頁
  const PRACTICE_STEPS = [
    ['stage', '#practice-stage'],
    ['source', '#practice-pane-input'],
    ['key', '#view-practice .practice-key'],
    ['score', '#view-practice .practice-score-card'],
    ['display', '#practice-pane-display'],
    ['obs', '#practice-pane-obs'],
  ].map(([id, target]) => ({
    id: `practice-${id}`, view: 'practice', target,
    // 音軌幾乎佔滿畫面，外面放不下導覽卡：允許放進音軌裡的右下角
    cardInside: id === 'stage',
    title: `practice.tour.${id}.title`, body: `practice.tour.${id}.body`, hint: 'practice.tour.hint',
  }));
  // 只聚光卡冊的固定入口，避免導覽切頁丟掉未儲存的立繪或中斷 OBS 排版測試。
  const CARDS_STEPS = ['demo', 'profiles', 'artpool', 'enable', 'packs', 'collection', 'layout', 'shows'].map(id => ({
    id: 'cards-' + id, view: 'practice-cards',
    target: id === 'enable' ? '#view-practice-cards .pc-enable-toggle' : '#pc-view-tabs [data-pc-page="' + id + '"]',
    title: 'cards.tour.' + id + '.title', body: 'cards.tour.' + id + '.body', hint: 'practice.tour.hint',
  }));

  // 只指向當前編輯器中的欄位。空卡池也能看完整教學，不建立示範資料。
  const CARD_POOL_STEPS = [
    ['event', '.pc-art-info'],
    ['portraits', '.pc-art-tools'],
    ['odds', '.pc-art-rows:has(.pc-art-row)', '.pc-art-empty'],
    ['stock', '.pc-art-row:has(input[type="checkbox"]:checked) .pc-art-limit', '.pc-art-row:last-child .pc-art-limit, .pc-art-empty'],
    ['test', '.pc-art-trial'],
    ['save', '.pc-art-actions'],
    ['share', '#pc-view-tabs [data-pc-page="collection"]'],
  ].map(([id, target, fallbackTarget]) => ({
    id: 'card-pool-' + id, view: 'practice-cards', target,
    ...(fallbackTarget ? { fallbackTarget } : {}),
    title: 'cardPool.tour.' + id + '.title', body: 'cardPool.tour.' + id + '.body', hint: 'practice.tour.hint',
  }));

  // 觀眾點歌分頁：先介紹點歌頁（開關、連結、自訂網址），再介紹觀眾演出（明信片、揪團、訂閱與贈訂演出）。
  // 連結那一區要開啟點歌頁後才會出現：還沒開的人退回整張點歌頁卡片，文字裡也有說明。
  const PUBLIC_REQUEST_STEPS = [
    ['intro', '#public-request-status-card'],
    ['toggle', '#public-request-enable-switch'],
    ['link', '#public-request-share-row', '#public-request-status-card'],
    ['slug', '#public-request-slug-field', '#public-request-status-card'],
    ['overlay', '#overlay-show-card', null, ''],
    ['postcard', '#overlay-show-postcard-group', null, 'postcard'],
    ['raid', '#overlay-show-raid-group', null, 'raid'],
    ['alerts', '#alert-show-group', null, 'gift'],
    ['manage', '#alert-show-open', null, 'gift'],
  ].map(([id, target, fallbackTarget, alertId]) => ({
    id: `public-request-${id}`,
    view: alertId === undefined ? 'public-request' : 'overlay-show',
    ...(alertId !== undefined ? {audience:{tab:alertId ? 'alerts' : 'overview',id:alertId}} : {}),
    target,
    ...(fallbackTarget ? { fallbackTarget } : {}),
    // 觀眾演出卡片很高，外面常放不下導覽卡：允許放進卡片裡
    cardInside: id === 'overlay',
    title: `publicRequest.tour.${id}.title`, body: `publicRequest.tour.${id}.body`, hint: 'publicRequest.tour.hint',
  }));
  const ADVANCED_STEPS = [...ADVANCED_LYRICS_STEPS, ...ADVANCED_OBS_STEPS, ...ADVANCED_LIVE_STEPS];

  // A modeless dialog can also have [open]. Only a top-layer modal should take the tour's focus.
  const blockingModalSelector = root.CSS?.supports?.('selector(dialog:modal)')
    ? '[aria-modal="true"], dialog:modal' : '[aria-modal="true"]';
  const dom = {};
  let basicState = loadState();
  let advancedLyricsState = loadAdvancedLyricsState();
  let advancedObsState = loadAdvancedObsState();
  let advancedLiveState = loadAdvancedLiveState();
  let halloweenState = loadStoredState(HALLOWEEN_STORAGE_KEY, 1, HALLOWEEN_STEPS);
  let christmasState = loadStoredState(CHRISTMAS_STORAGE_KEY, 1, CHRISTMAS_STEPS);
  let cardsState = loadStoredState(CARDS_STORAGE_KEY, 1, CARDS_STEPS);
  let cardPoolState = loadStoredState(CARD_POOL_STORAGE_KEY, 1, CARD_POOL_STEPS);
  let practiceState = loadStoredState(PRACTICE_STORAGE_KEY, 1, PRACTICE_STEPS);
  let publicRequestState = loadStoredState(PUBLIC_REQUEST_STORAGE_KEY, 1, PUBLIC_REQUEST_STEPS);
  let state = basicState;
  let tourKind = 'basic';
  let activeTarget = null;
  let allowCardInside = false;   // 這一步的目標很大時，導覽卡可以放進目標框裡（步驟設定 cardInside）
  let active = false;
  let viewportBlocked = false;
  let viewportBlockReason = null;
  let debugBypassRequirements = false;
  let deferredWelcomeTimer = null;
  let placementFrame = 0;
  let renderToken = 0;
  let renderPending = false;
  let suspendedByModal = false;
  let initialized = false;
  let playlistObserver = null;
  let modalObserver = null;
  let targetObserver = null;
  let returnFocus = null;
  let compactViewport = Number(root.innerWidth) <= 760;

  function t(key, vars) {
    return root.I18n ? root.I18n.t(key, vars) : key;
  }

  function defaultState(version = TOUR_VERSION) {
    return {
      version,
      status: 'not_started',
      currentStep: 0,
      stepId: null,
      path: null,
      completedAt: null,
      postponedAt: null,
    };
  }

  function loadState() {
    return loadStoredState(STORAGE_KEY, TOUR_VERSION, STEPS);
  }

  function loadAdvancedLyricsState() {
    return loadStoredState(ADVANCED_LYRICS_STORAGE_KEY, ADVANCED_TOUR_VERSION, ADVANCED_LYRICS_STEPS);
  }

  function loadAdvancedObsState() {
    return loadStoredState(ADVANCED_OBS_STORAGE_KEY, ADVANCED_TOUR_VERSION, ADVANCED_OBS_STEPS);
  }

  function loadAdvancedLiveState() {
    return loadStoredState(ADVANCED_LIVE_STORAGE_KEY, ADVANCED_TOUR_VERSION, ADVANCED_LIVE_STEPS);
  }

  function loadStoredState(key, version, steps) {
    try {
      const parsed = JSON.parse(root.localStorage.getItem(key) || 'null');
      if (!parsed || parsed.version !== version) return defaultState(version);
      const next = { ...defaultState(version), ...parsed };
      const byId = steps.findIndex((step) => step.id === parsed.stepId);
      const byIndex = Math.min(steps.length - 1, Math.max(0, Math.floor(Number(parsed.currentStep) || 0)));
      next.currentStep = byId >= 0 ? byId : byIndex;
      next.stepId = steps[next.currentStep]?.id || null;
      if (!['not_started', 'in_progress', 'postponed', 'completed'].includes(next.status)) next.status = 'not_started';
      return next;
    } catch (_) {
      return defaultState(version);
    }
  }

  const ADVANCED_KINDS = {
    lyrics: { steps: ADVANCED_LYRICS_STEPS, storageKey: ADVANCED_LYRICS_STORAGE_KEY },
    obs: { steps: ADVANCED_OBS_STEPS, storageKey: ADVANCED_OBS_STORAGE_KEY },
    live: { steps: ADVANCED_LIVE_STEPS, storageKey: ADVANCED_LIVE_STORAGE_KEY },
    halloween: { steps: HALLOWEEN_STEPS, storageKey: HALLOWEEN_STORAGE_KEY, version: 1 },
    christmas: { steps: CHRISTMAS_STEPS, storageKey: CHRISTMAS_STORAGE_KEY, version: 1 },
    cards: { steps: CARDS_STEPS, storageKey: CARDS_STORAGE_KEY, version: 1 },
    cardPool: { steps: CARD_POOL_STEPS, storageKey: CARD_POOL_STORAGE_KEY, version: 1 },
    practice: { steps: PRACTICE_STEPS, storageKey: PRACTICE_STORAGE_KEY, version: 1 },
    publicRequest: { steps: PUBLIC_REQUEST_STEPS, storageKey: PUBLIC_REQUEST_STORAGE_KEY, version: 1 },
  };
  // 頁面教學：第一次點進那一頁才自動開始，頁上的「重新看教學」可以再看；完成畫面用 <kind>.tour.complete.*。
  // 之後別的頁面要加，只要在這裡加一筆、在 ADVANCED_KINDS 登記步驟、補翻譯即可。
  const PAGE_TOURS = {
    halloween: { view: 'halloween', replayButton: 'halloween-start-tour', getState: () => halloweenState },
    christmas: { view: 'christmas', replayButton: 'christmas-start-tour', getState: () => christmasState },
    cards: { view: 'practice-cards', replayButton: 'pc-start-tour', getState: () => cardsState },
    cardPool: { view: 'practice-cards', getState: () => cardPoolState },
    practice: { view: 'practice', replayButton: 'practice-start-tour', getState: () => practiceState },
    publicRequest: { view: 'public-request', replayButton: 'public-request-start-tour', getState: () => publicRequestState },
  };

  function saveState() {
    state.stepId = currentSteps()[state.currentStep]?.id || null;
    if (tourKind === 'lyrics') advancedLyricsState = state;
    else if (tourKind === 'obs') advancedObsState = state;
    else if (tourKind === 'live') advancedLiveState = state;
    else if (tourKind === 'halloween') halloweenState = state;
    else if (tourKind === 'christmas') christmasState = state;
    else if (tourKind === 'cards') cardsState = state;
    else if (tourKind === 'cardPool') cardPoolState = state;
    else if (tourKind === 'practice') practiceState = state;
    else if (tourKind === 'publicRequest') publicRequestState = state;
    else basicState = state;
    const key = ADVANCED_KINDS[tourKind]?.storageKey || STORAGE_KEY;
    try { root.localStorage.setItem(key, JSON.stringify(state)); } catch (_) { /* device-local best effort */ }
  }

  function selectTour(kind) {
    tourKind = ADVANCED_KINDS[kind] ? kind : 'basic';
    state = tourKind === 'lyrics' ? advancedLyricsState
      : tourKind === 'obs' ? advancedObsState
        : tourKind === 'live' ? advancedLiveState : PAGE_TOURS[tourKind] ? PAGE_TOURS[tourKind].getState() : basicState;
  }

  function currentSteps() {
    return ADVANCED_KINDS[tourKind]?.steps || STEPS;
  }

  function cacheDom() {
    dom.welcome = document.getElementById('tour-welcome');
    dom.welcomeStart = document.getElementById('tour-welcome-start');
    dom.welcomeHelp = document.getElementById('tour-welcome-help');
    dom.welcomeLater = document.getElementById('tour-welcome-later');
    dom.root = document.getElementById('tour-root');
    dom.card = document.getElementById('tour-card');
    dom.highlight = document.getElementById('tour-highlight');
    dom.connector = document.getElementById('tour-connector');
    dom.masks = Object.fromEntries(Array.from(document.querySelectorAll('[data-tour-mask]')).map((el) => [el.dataset.tourMask, el]));
    dom.viewportWarning = document.getElementById('tour-viewport-warning');
    dom.viewportWarningBody = document.getElementById('tour-viewport-warning-body');
    dom.viewportWarningCurrent = document.getElementById('tour-viewport-warning-current');
    dom.viewportLeave = document.getElementById('tour-viewport-leave');
    dom.viewportSkip = document.getElementById('tour-viewport-skip');
    dom.progress = document.getElementById('tour-progress');
    dom.title = document.getElementById('tour-title');
    dom.body = document.getElementById('tour-body');
    dom.hint = document.getElementById('tour-hint');
    dom.status = document.getElementById('tour-status');
    dom.action = document.getElementById('tour-action');
    dom.back = document.getElementById('tour-back');
    dom.next = document.getElementById('tour-next');
    dom.close = document.getElementById('tour-close');
    dom.leaveConfirm = document.getElementById('tour-leave-confirm');
    dom.leaveResume = document.getElementById('tour-leave-resume');
    dom.leaveButton = document.getElementById('tour-leave-confirm-button');
    dom.complete = document.getElementById('tour-complete');
    dom.completeKicker = document.getElementById('tour-complete-kicker');
    dom.completeTitle = document.getElementById('tour-complete-title');
    dom.completeBody = document.getElementById('tour-complete-body');
    dom.completeUse = document.getElementById('tour-complete-use');
    dom.completeAdvanced = document.getElementById('tour-complete-advanced');
    dom.completeHelp = document.getElementById('tour-complete-help');
  }

  function init() {
    if (initialized) return;
    cacheDom();
    if (!dom.root || !dom.welcome || !dom.card) return;
    initialized = true;

    dom.welcomeStart?.addEventListener('click', () => start({ resume: state.status === 'in_progress' }));
    dom.welcomeHelp?.addEventListener('click', () => openFullGuide(dom.welcome));
    dom.welcomeLater?.addEventListener('click', postponeWelcome);
    dom.back?.addEventListener('click', previous);
    dom.restart = document.createElement('button');
    dom.restart.type = 'button';
    dom.restart.className = 'btn btn-ghost';
    dom.restart.hidden = true;
    dom.restart.addEventListener('click', () => start({ kind: 'cardPool', force: true }));
    dom.back.before(dom.restart);
    dom.next?.addEventListener('click', next);
    dom.close?.addEventListener('click', requestLeave);
    dom.leaveResume?.addEventListener('click', resumeAfterLeavePrompt);
    dom.leaveButton?.addEventListener('click', leave);
    dom.viewportLeave?.addEventListener('click', requestLeave);
    dom.viewportSkip?.addEventListener('click', next);
    dom.action?.addEventListener('click', runStepAction);
    dom.completeUse?.addEventListener('click', closeCompletion);
    for (const [kind, page] of Object.entries(PAGE_TOURS)) {
      if (!page.replayButton) continue;
      const replay = document.getElementById(page.replayButton);
      replay?.addEventListener('click', () => {
        const selected = contextKind(kind);
        start({ kind: selected, resume: selected === 'cardPool' && cardPoolState.status === 'in_progress' });
      });
      if (replay) replay.disabled = false;
    }
    dom.completeAdvanced?.addEventListener('click', () => {
      dom.complete.hidden = true;
      if (tourKind === 'lyrics') {
        startAdvanced({
          kind: 'obs',
          force: advancedObsState.status === 'completed',
          resume: advancedObsState.status === 'in_progress',
        });
      } else {
        document.dispatchEvent(new CustomEvent('onboarding:open-advanced-guide'));
      }
    });
    dom.completeHelp?.addEventListener('click', () => openFullGuide(dom.complete));

    root.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('scroll', schedulePlacement, true);
    document.addEventListener('keydown', onKeyDown, true);
    root.addEventListener('i18n:change', refreshTranslation);
    document.addEventListener('practice-cards:pool-ready', maybeStartPageTour);
    document.addEventListener('view:change', () => {
      if (active) root.setTimeout(() => renderStep({ skipNavigation: true }), 0);
      else root.setTimeout(maybeStartPageTour, 0);
    });

    const playlist = document.getElementById('playlist');
    if (playlist && typeof MutationObserver !== 'undefined') {
      playlistObserver = new MutationObserver(updateRequirementState);
      playlistObserver.observe(playlist, { childList: true, subtree: true, attributes: true });
    }
    if (document.body && typeof MutationObserver !== 'undefined') {
      modalObserver = new MutationObserver(handleBlockingModalChange);
      modalObserver.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'class', 'aria-hidden', 'open'],
      });
    }
    maybeStartPageTour();
  }

  // Finishing or postponing the old blocking guide (elite-guide-*) must NOT
  // suppress this interactive tour: it is a new feature those users have
  // never seen, so upgraders are treated as first-time users and still get
  // the welcome prompt at least once. Kept only as a no-op so the legacy
  // keys/options stay documented at the call site.
  function migrateLegacy(options = {}) {
    void options;
  }

  function maybeShowWelcome(options = {}) {
    const audioSetup = root.AudioComponentSetup;
    if (audioSetup && !audioSetup.startupSettled) {
      audioSetup.whenStartupSettled.then(() => maybeShowWelcome(options));
      return false;
    }
    init();
    if (active) return false;
    selectTour('basic');
    migrateLegacy(options);
    if (!initialized || state.status === 'completed' || state.status === 'postponed') return false;
    if (!isSafeToInterrupt()) {
      root.clearTimeout(deferredWelcomeTimer);
      deferredWelcomeTimer = root.setTimeout(() => maybeShowWelcome(options), 2500);
      return false;
    }
    const hint = document.getElementById('onboard-hint');
    if (hint) hint.hidden = true;
    rememberFocus();
    dom.welcomeStart.textContent = state.status === 'in_progress' ? t('tour.welcome.resume') : t('tour.welcome.start');
    dom.welcome.hidden = false;
    dom.welcomeStart.focus();
    return true;
  }

  function isSafeToInterrupt() {
    const audio = document.getElementById('audio-player');
    if (audio && !audio.paused && !audio.ended) return false;
    return !findBlockingModal();
  }

  function postponeWelcome() {
    selectTour('basic');
    state.status = 'postponed';
    state.postponedAt = new Date().toISOString();
    saveState();
    dom.welcome.hidden = true;
    const hint = document.getElementById('onboard-hint');
    if (hint) hint.hidden = false;
    restoreFocus();
  }

  function start(options = {}) {
    init();
    if (!initialized) return false;
    root.clearTimeout(deferredWelcomeTimer);
    deferredWelcomeTimer = null;
    selectTour(options.kind);
    const force = !!options.force;
    const resume = !!options.resume;
    if (force || !resume || state.status === 'completed' || state.status === 'postponed') {
      state = { ...defaultState(tourKind === 'basic' ? TOUR_VERSION : (ADVANCED_KINDS[tourKind]?.version || ADVANCED_TOUR_VERSION)), status: 'in_progress' };
    } else {
      state.status = 'in_progress';
      state.currentStep = clampStep(state.currentStep);
    }
    saveState();
    dom.welcome.hidden = true;
    dom.complete.hidden = true;
    dom.root.hidden = false;
    dom.root.classList.toggle('tour-pool', tourKind === 'cardPool');
    dom.restart.hidden = tourKind !== 'cardPool' || !resume || !state.currentStep;
    dom.leaveConfirm.hidden = true;
    active = true;
    suspendedByModal = false;
    renderToken += 1;
    renderPending = true;
    dom.next.disabled = true;
    document.body.classList.add('tour-active');
    renderStep();
    document.dispatchEvent(new CustomEvent('onboarding:started', { detail: { kind: tourKind, step: state.currentStep } }));
    return true;
  }

  function startAdvanced(options = {}) {
    const kind = ADVANCED_KINDS[options.kind] ? options.kind : 'lyrics';
    return start({ ...options, kind });
  }

  function contextKind(kind) {
    return kind === 'cards' && document.querySelector('#pc-view-tabs [data-pc-page="artpool"][aria-selected="true"]')
      ? 'cardPool' : kind;
  }

  function maybeStartPageTour() {
    if (!initialized || active) return;
    const view = document.querySelector('.view.is-active[data-view]')?.dataset.view;
    const kind = contextKind(Object.keys(PAGE_TOURS).find((key) => PAGE_TOURS[key].view === view));
    if (kind === 'cardPool' && !document.querySelector('.pc-art-editor')) return;
    // Opening a portrait from the pool is still part of the same editing task.
    if (kind === 'cards' && document.querySelector('#pc-view-tabs[data-pool-edit]')) return;
    if (!kind || PAGE_TOURS[kind].getState().status !== 'not_started') return;
    if (kind === 'christmas' && document.querySelector('.view[data-view="christmas"]')?.dataset.christmasEnded === 'true') return;
    if (root.EulaGate?.cleared === false || !dom.welcome.hidden || !dom.complete.hidden || findBlockingModal()) return;
    if (root.AudioComponentSetup?.startupSettled === false) return;
    start({ kind });
  }

  function clampStep(value, steps = currentSteps()) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(steps.length - 1, Math.max(0, Math.floor(number)));
  }

  async function renderStep(options = {}) {
    if (!active || suspendedByModal || !dom.root || dom.root.hidden) return;
    if (viewportBlocked && viewportBlockReason === 'placement' && !options.retryViewport) return;
    if (!ensureSafeViewport()) return;
    const token = ++renderToken;
    renderPending = true;
    dom.next.disabled = true;
    const steps = currentSteps();
    const step = steps[clampStep(state.currentStep, steps)];
    dom.root.classList.toggle('tour-pool-odds', step.id === 'card-pool-odds');
    state.currentStep = steps.indexOf(step);
    saveState();

    if (!options.skipNavigation) {
      switchView(step.view);
      if (step.audience) document.dispatchEvent(new CustomEvent('audience:navigate', { detail: step.audience }));
    }
    // 首頁重構後，部分導覽目標被移進「準備工作」分頁（add / sync / audio / session / ai）。
    // 目標元素在收合的分頁裡是 hidden、拿不到位置——聚光前先把那一頁切出來。
    if (step.prepTab && root.HomePrepTabs && typeof root.HomePrepTabs.show === 'function') {
      root.HomePrepTabs.show(step.prepTab);
    }
    allowCardInside = !!step.cardInside;
    const resolvedTarget = await resolveTarget(step);
    if (token !== renderToken || !active) return;
    activeTarget = resolvedTarget;
    observeActiveTarget(activeTarget);
    updateCard(step);
    await nextFrame();
    if (token !== renderToken || !active) return;
    if (!place(activeTarget)) {
      renderPending = false;
      return;
    }
    renderPending = false;
    updateRequirementState();
    if (dom.leaveConfirm.hidden) focusPrimary(step);
    document.dispatchEvent(new CustomEvent('onboarding:step', { detail: { kind: tourKind, id: step.id, index: state.currentStep } }));
  }

  function switchView(view) {
    const current = document.querySelector('.view.is-active[data-view]')?.dataset.view;
    if (current === view) return;
    document.querySelector(`.nav-item[data-nav="${view}"]`)?.click();
  }

  async function resolveTarget(step) {
    const primary = root.innerWidth <= 760 && step.mobileTarget ? step.mobileTarget : step.target;
    for (let attempt = 0; attempt < 10; attempt++) {
      // 主目標可能還沒顯示（例如 #obs-launcher 要等 /api/obs-launcher 回來）：前幾次等主目標，
      // 之後退回 fallbackTarget（通常是包住它的整張卡），不要讓導覽卡在「找不到目標」。
      const selector = step.fallbackTarget && (tourKind === 'cardPool' || attempt >= 5) && !document.querySelector(primary)?.getClientRects().length
        ? step.fallbackTarget
        : primary;
      const target = document.querySelector(selector);
      if (target) openAncestors(target);
      if (target && !target.hidden && target.getClientRects().length) {
        if (tourKind === 'cardPool') {
          target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          return target;
        }
        const compact = root.innerWidth <= 760;
        const reduceMotion = !!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        // 目標左右都放不下導覽卡（很寬的卡片、設定頁的整列）時，置中會讓上下都只剩一半空間，
        // 文字較長的導覽卡就放不下而跳出「請把視窗拉大」（2026-10-09 在 1280×812 實測）。
        // 這種目標改捲到上方，把整個下半部留給導覽卡。
        const box = target.getBoundingClientRect();
        const sideRoom = Math.max(root.innerWidth - box.right, box.left);
        const topAligned = compact || sideRoom < (dom.card?.getBoundingClientRect().width || 370) + 40;
        target.scrollIntoView({
          behavior: compact || reduceMotion ? 'auto' : 'smooth',
          block: topAligned ? 'start' : 'center',
          inline: 'center',
        });
        await delay(attempt === 0 ? 220 : 60);
        return target;
      }
      await delay(60);
    }
    return null;
  }

  function openAncestors(target) {
    // 改版後有些頁面一次只顯示一類設定（設定頁分類）：先請該頁把目標所在的分類切出來
    document.dispatchEvent(new CustomEvent('ui:reveal', { detail: { target } }));
    let parent = target.parentElement;
    while (parent) {
      if (parent.tagName === 'DETAILS') parent.open = true;
      parent = parent.parentElement;
    }
  }

  function updateCard(step) {
    const steps = currentSteps();
    if (!dom.restart.hidden) dom.restart.textContent = t('cardPool.tour.restart');
    dom.body.scrollTop = 0;
    dom.progress.textContent = t('tour.progress', { current: state.currentStep + 1, total: steps.length });
    dom.title.textContent = t(step.title);
    dom.body.textContent = t(root.innerWidth <= 760 && step.mobileBody ? step.mobileBody : step.body);
    dom.hint.textContent = t(step.hint);
    dom.back.disabled = state.currentStep === 0;
    dom.next.textContent = state.currentStep === steps.length - 1 ? t('tour.finish') : t('tour.next');
    dom.close.textContent = t('tour.leave.label');
    dom.close.setAttribute('aria-label', t('tour.leave.label'));
    dom.status.hidden = true;
    dom.status.textContent = '';
    configureAction(step);
    if (!activeTarget) showStatus(t('tour.targetUnavailable'), 'error');
  }

  function configureAction(step) {
    dom.action.hidden = !step.action;
    if (!step.action) return;
    if (step.action === 'sample') dom.action.textContent = t('tour.action.sample');
    if (step.action === 'cycleStyle') dom.action.textContent = t('tour.action.nextStyle');
    if (step.action === 'copyObs') dom.action.textContent = t('tour.action.copyObs');
  }

  function updateRequirementState() {
    if (!active || suspendedByModal || renderPending) return;
    const step = currentSteps()[state.currentStep];
    if (!step) return;
    const sourceReady = debugBypassRequirements || state.path === 'sample' || hasPlaylistTrack();
    if (step.requiresSource) {
      dom.next.disabled = !sourceReady;
      if (sourceReady) showStatus(t(state.path === 'sample' ? 'tour.status.sampleReady' : 'tour.status.songReady'));
      else {
        dom.status.hidden = false;
        dom.status.classList.remove('is-error');
        dom.status.textContent = t('tour.status.waitingSource');
      }
    } else {
      dom.next.disabled = false;
    }
  }

  function hasPlaylistTrack() {
    const playlist = document.getElementById('playlist');
    if (!playlist) return false;
    if (playlist.querySelector('.playlist-item, .pi-item, [data-track-id], [data-entry-id]')) return true;
    return Array.from(playlist.children).some((child) => !child.classList.contains('playlist-empty'));
  }

  async function runStepAction() {
    const steps = currentSteps();
    const step = steps[state.currentStep];
    if (!step) return;
    if (step.action === 'sample') {
      const button = document.getElementById('btn-preview-sample-lyrics');
      if (!button || button.disabled) {
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      dom.action.disabled = true;
      // 2026-10 改版：示範歌詞直接顯示在直播頁準備區（不切到畫面頁）；等準備區真的出現示範文字才解鎖。
      const acknowledgment = waitForPrepSample();
      try {
        button.click();
      } catch (_) {
        dom.action.disabled = false;
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      const ready = await acknowledgment;
      dom.action.disabled = false;
      if (!ready || !active || steps[state.currentStep]?.id !== 'source') {
        showStatus(t('tour.status.sampleUnavailable'), 'error');
        return;
      }
      state.path = 'sample';
      saveState();
      // 切回原本的導覽步驟視圖，聚光燈回到「加入音樂」。
      switchView(step.view);
      if (step.prepTab && root.HomePrepTabs) root.HomePrepTabs.show(step.prepTab);
      showStatus(t('tour.status.sampleReady'));
      updateRequirementState();
      root.setTimeout(() => renderStep({ skipNavigation: true }), 0);
      return;
    }
    if (step.action === 'copyObs') {
      const button = document.getElementById('copy-obs-url');
      if (!button || button.disabled) {
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      try { button.click(); } catch (_) {
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      showStatus(t('tour.status.obsCopied'));
      return;
    }
    if (step.action === 'cycleStyle') {
      const styles = Array.from(document.querySelectorAll('#template-buttons .lyric-template-card:not([hidden])'))
        .filter((button) => !button.disabled);
      const current = styles.findIndex((button) => button.classList.contains('active'));
      const button = styles[(current + 1 + styles.length) % styles.length];
      if (!button) {
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      try { button.click(); } catch (_) {
        showStatus(t('tour.targetUnavailable'), 'error');
        return;
      }
      showStatus(t('tour.status.styleChanged'));
      if (root.innerWidth <= 760) root.setTimeout(() => renderStep({ skipNavigation: true }), 0);
    }
  }

  function showStatus(message, kind = 'ok') {
    dom.status.hidden = false;
    dom.status.textContent = message;
    dom.status.classList.toggle('is-error', kind === 'error');
  }

  // 準備區的「目前歌詞」真的換成示範文字（lyric-extras.js 發 sample-lyrics:shown）才算成功
  function waitForPrepSample(timeoutMs = 2000) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('sample-lyrics:shown', onShown);
        root.clearTimeout(timer);
        resolve(value);
      };
      const onShown = () => {
        const line = document.getElementById('lyric-now-line');
        finish(!!(line && line.dataset.sample === '1' && line.textContent.trim()));
      };
      const timer = root.setTimeout(() => finish(false), timeoutMs);
      document.addEventListener('sample-lyrics:shown', onShown);
    });
  }

  function next() {
    if (renderPending || (dom.next.disabled && !viewportBlocked)) return;
    const steps = currentSteps();
    if (state.currentStep >= steps.length - 1) {
      complete();
      return;
    }
    dom.next.disabled = true;
    state.currentStep += 1;
    saveState();
    // A placement failure is per-step (it depends on that step's target
    // size), not a property of the viewport itself — moving to a different
    // step must always get a fresh attempt instead of staying frozen behind
    // the previous step's "resize your window" warning.
    if (viewportBlocked && viewportBlockReason === 'placement') hideViewportWarning();
    renderStep({ retryViewport: true });
  }

  function previous() {
    if (renderPending || (state.currentStep <= 0 && !viewportBlocked)) return;
    dom.next.disabled = true;
    state.currentStep = Math.max(0, state.currentStep - 1);
    saveState();
    if (viewportBlocked && viewportBlockReason === 'placement') hideViewportWarning();
    renderStep({ retryViewport: true });
  }

  function complete() {
    const steps = currentSteps();
    state.status = 'completed';
    state.currentStep = steps.length - 1;
    state.completedAt = new Date().toISOString();
    saveState();
    active = false;
    viewportBlocked = false;
    viewportBlockReason = null;
    renderPending = false;
    suspendedByModal = false;
    renderToken += 1;
    activeTarget = null;
    targetObserver?.disconnect();
    dom.root.hidden = true;
    if (dom.viewportWarning) dom.viewportWarning.hidden = true;
    dom.card.hidden = false;
    dom.highlight.hidden = false;
    dom.leaveConfirm.hidden = true;
    document.body.classList.remove('tour-active');
    updateCompletionContent();
    dom.complete.hidden = false;
    dom.completeUse.focus();
    document.dispatchEvent(new CustomEvent('onboarding:completed', { detail: { kind: tourKind } }));
  }

  function updateCompletionContent() {
    const prefix = tourKind === 'lyrics'
      ? 'tour.advanced.lyricsComplete'
      : tourKind === 'obs' ? 'tour.advanced.obsComplete'
        : tourKind === 'live' ? 'tour.advanced.liveComplete'
          : PAGE_TOURS[tourKind] ? `${tourKind}.tour.complete` : 'tour.complete';
    dom.completeKicker.textContent = t(`${prefix}.kicker`);
    dom.completeTitle.textContent = t(`${prefix}.title`);
    dom.completeBody.textContent = t(`${prefix}.body`);
    dom.completeUse.textContent = t('tour.complete.use');
    dom.completeHelp.textContent = t('tour.complete.fullGuide');
    dom.completeHelp.hidden = !!PAGE_TOURS[tourKind];
    // Only the lyrics chapter chains into another chapter (OBS); OBS and Live
    // are both terminal, so they have no "next chapter" button to show.
    dom.completeAdvanced.hidden = tourKind === 'obs' || tourKind === 'live' || !!PAGE_TOURS[tourKind];
    dom.completeAdvanced.textContent = t(tourKind === 'lyrics' ? 'tour.advanced.complete.nextObs' : 'tour.complete.advanced');
  }

  function closeCompletion() {
    dom.complete.hidden = true;
    (document.querySelector('.nav-item.active') || document.getElementById('btn-open-help'))?.focus({ preventScroll: true });
  }

  function requestLeave() {
    if (tourKind === 'practice') {
      leave();
      return;
    }
    dom.leaveConfirm.hidden = false;
    dom.leaveResume.focus();
  }

  function resumeAfterLeavePrompt() {
    dom.leaveConfirm.hidden = true;
    focusTourElement(viewportBlocked ? dom.viewportLeave : dom.close);
  }

  function leave() {
    state.status = 'in_progress';
    saveState();
    active = false;
    viewportBlocked = false;
    viewportBlockReason = null;
    renderPending = false;
    suspendedByModal = false;
    renderToken += 1;
    activeTarget = null;
    targetObserver?.disconnect();
    dom.leaveConfirm.hidden = true;
    dom.root.hidden = true;
    if (dom.viewportWarning) dom.viewportWarning.hidden = true;
    dom.card.hidden = false;
    dom.highlight.hidden = false;
    document.body.classList.remove('tour-active');
    document.getElementById(tourKind === 'cardPool' ? 'pc-start-tour' : 'btn-open-help')?.focus();
    document.dispatchEvent(new CustomEvent('onboarding:paused', { detail: { kind: tourKind, step: state.currentStep } }));
  }

  function openFullGuide(layer) {
    if (layer) layer.hidden = true;
    if (active) {
      active = false;
      viewportBlocked = false;
      viewportBlockReason = null;
      renderPending = false;
      suspendedByModal = false;
      renderToken += 1;
      targetObserver?.disconnect();
      dom.root.hidden = true;
      if (dom.viewportWarning) dom.viewportWarning.hidden = true;
      dom.card.hidden = false;
      dom.highlight.hidden = false;
      document.body.classList.remove('tour-active');
    }
    document.dispatchEvent(new CustomEvent('onboarding:open-full-guide'));
  }

  function refreshTranslation() {
    if (dom.welcome && !dom.welcome.hidden) {
      dom.welcomeStart.textContent = state.status === 'in_progress' ? t('tour.welcome.resume') : t('tour.welcome.start');
    }
    if (viewportBlocked) updateViewportWarning();
    else if (active) renderStep({ skipNavigation: true });
    if (dom.complete && !dom.complete.hidden) updateCompletionContent();
  }

  function schedulePlacement() {
    if (!active || suspendedByModal || renderPending || viewportBlocked) return;
    root.cancelAnimationFrame(placementFrame);
    placementFrame = root.requestAnimationFrame(() => {
      if (!active || suspendedByModal || renderPending || viewportBlocked) return;
      if (tourKind === 'cardPool' && activeTarget) {
        // 批次上傳、移除或重建編輯器後，避免沿用已離開 DOM 的欄位。
        const step = currentSteps()[state.currentStep];
        const target = document.querySelector(step.target) || (step.fallbackTarget && document.querySelector(step.fallbackTarget));
        if (target !== activeTarget) {
          renderStep({ skipNavigation: true });
          return;
        }
        activeTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      }
      if (activeTarget && (!activeTarget.isConnected || !activeTarget.getClientRects().length)) {
        activeTarget = null;
        showStatus(t('tour.targetUnavailable'), 'error');
      }
      place(activeTarget);
    });
  }

  function handleResize() {
    if (active && !isViewportSafe(root.innerWidth, root.innerHeight)) {
      showViewportWarning('size');
      return;
    }
    if (active && viewportBlocked) {
      hideViewportWarning();
      if (!suspendedByModal) renderStep({ skipNavigation: true, retryViewport: true });
      return;
    }
    const nextCompactViewport = root.innerWidth <= 760;
    if (active && !suspendedByModal && tourKind === 'cardPool') {
      compactViewport = nextCompactViewport;
      if (activeTarget?.contains(document.activeElement)) {
        document.activeElement.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      }
      schedulePlacement();
      return;
    }
    if (nextCompactViewport !== compactViewport) {
      compactViewport = nextCompactViewport;
      if (active && !suspendedByModal) renderStep({ skipNavigation: true });
      return;
    }
    schedulePlacement();
  }

  function ensureSafeViewport() {
    if (!isViewportSafe(root.innerWidth, root.innerHeight)) {
      showViewportWarning('size');
      return false;
    }
    if (viewportBlocked && viewportBlockReason === 'size') hideViewportWarning();
    return !viewportBlocked;
  }

  function showViewportWarning(reason = 'size') {
    if (!active || !dom.root || !dom.viewportWarning) return;
    const wasBlocked = viewportBlocked;
    viewportBlocked = true;
    viewportBlockReason = reason;
    renderPending = false;
    renderToken += 1;
    activeTarget = null;
    targetObserver?.disconnect();
    setMask(dom.masks.top, 0, 0, root.innerWidth, root.innerHeight);
    setMask(dom.masks.right, 0, 0, 0, 0);
    setMask(dom.masks.bottom, 0, 0, 0, 0);
    setMask(dom.masks.left, 0, 0, 0, 0);
    dom.card.hidden = true;
    dom.highlight.hidden = true;
    dom.connector.hidden = true;
    dom.viewportWarning.hidden = false;
    updateViewportWarning();
    if (!wasBlocked) {
      focusTourElement(dom.viewportLeave);
      document.dispatchEvent(new CustomEvent('onboarding:viewport-blocked', {
        detail: {
          reason,
          width: root.innerWidth,
          height: root.innerHeight,
          minimumWidth: MIN_TOUR_VIEWPORT_WIDTH,
          minimumHeight: MIN_TOUR_VIEWPORT_HEIGHT,
        },
      }));
    }
  }

  function hideViewportWarning() {
    viewportBlocked = false;
    viewportBlockReason = null;
    if (dom.viewportWarning) dom.viewportWarning.hidden = true;
    if (dom.card) dom.card.hidden = false;
    if (dom.highlight) dom.highlight.hidden = false;
  }

  function updateViewportWarning() {
    if (!dom.viewportWarning || dom.viewportWarning.hidden) return;
    if (dom.viewportWarningBody) {
      dom.viewportWarningBody.textContent = t('tour.viewportTooSmall.body', {
        width: MIN_TOUR_VIEWPORT_WIDTH,
        height: MIN_TOUR_VIEWPORT_HEIGHT,
      });
    }
    if (dom.viewportWarningCurrent) {
      dom.viewportWarningCurrent.textContent = t('tour.viewportTooSmall.current', {
        width: Math.max(0, Math.floor(Number(root.innerWidth) || 0)),
        height: Math.max(0, Math.floor(Number(root.innerHeight) || 0)),
      });
    }
    if (dom.viewportSkip) {
      // A placement failure ('placement') is specific to this step's target;
      // an actually-too-small window ('size') blocks every step's card, so
      // skipping ahead would not help and the button stays hidden.
      const steps = currentSteps();
      dom.viewportSkip.hidden = viewportBlockReason !== 'placement' || state.currentStep >= steps.length - 1;
    }
  }

  function place(target) {
    const viewportWidth = root.innerWidth;
    const viewportHeight = root.innerHeight;
    if (!target || !target.getClientRects().length) {
      setMask(dom.masks.top, 0, 0, viewportWidth, viewportHeight);
      setMask(dom.masks.right, 0, 0, 0, 0);
      setMask(dom.masks.bottom, 0, 0, 0, 0);
      setMask(dom.masks.left, 0, 0, 0, 0);
      setBox(dom.highlight, -20, -20, 0, 0);
      dom.connector.hidden = true;
      centerCard();
      return true;
    }

    const rect = target.getBoundingClientRect();
    const hole = {
      left: clamp(rect.left - HOLE_PADDING, VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN),
      top: clamp(rect.top - HOLE_PADDING, VIEWPORT_MARGIN, viewportHeight - VIEWPORT_MARGIN),
      right: clamp(rect.right + HOLE_PADDING, VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN),
      bottom: clamp(rect.bottom + HOLE_PADDING, VIEWPORT_MARGIN, viewportHeight - VIEWPORT_MARGIN),
    };
    hole.width = Math.max(1, hole.right - hole.left);
    hole.height = Math.max(1, hole.bottom - hole.top);

    // 只用一片遮罩、用 clip-path 挖洞：四片相鄰的遮罩在 125% 這類非整數縮放下，
    // 交界那一排實體像素會被兩片各蓋一半、疊成兩倍暗，畫面上多出一條細線。
    setMask(dom.masks.top, 0, 0, viewportWidth, viewportHeight, hole);
    setMask(dom.masks.bottom, 0, 0, 0, 0);
    setMask(dom.masks.left, 0, 0, 0, 0);
    setMask(dom.masks.right, 0, 0, 0, 0);
    setBox(dom.highlight, hole.left, hole.top, hole.width, hole.height);
    if (tourKind === 'cardPool') {
      dom.connector.hidden = true;
      return true;
    }
    return placeCard(hole, viewportWidth, viewportHeight);
  }

  function setMask(element, left, top, width, height, hole) {
    if (!element) return;
    setBox(element, left, top, width, height);
    if (!hole) { element.style.clipPath = ''; return; }
    const l = Math.round(hole.left);
    const t2 = Math.round(hole.top);
    const r = Math.round(hole.right);
    const b = Math.round(hole.bottom);
    // evenodd：外框整個視窗、內框是要看的那塊；點擊也只有洞裡穿得過去
    element.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l}px ${t2}px, ${l}px ${b}px, ${r}px ${b}px, ${r}px ${t2}px, ${l}px ${t2}px)`;
  }

  function setBox(element, left, top, width, height) {
    if (!element) return;
    element.style.left = `${Math.round(left)}px`;
    element.style.top = `${Math.round(top)}px`;
    element.style.width = `${Math.max(0, Math.round(width))}px`;
    element.style.height = `${Math.max(0, Math.round(height))}px`;
  }

  function placeCard(hole, viewportWidth, viewportHeight) {
    const cardRect = dom.card.getBoundingClientRect();
    const cardWidth = cardRect.width || Math.min(370, viewportWidth - 24);
    const cardHeight = cardRect.height || 280;
    const placement = calculateCardPlacement(hole, viewportWidth, viewportHeight, cardWidth, cardHeight);
    if (!placement.fits && allowCardInside && hole.width >= cardWidth + 48 && hole.height >= cardHeight + 48) {
      dom.card.style.left = `${Math.round(hole.right - cardWidth - 24)}px`;
      dom.card.style.top = `${Math.round(hole.bottom - cardHeight - 24)}px`;
      dom.connector.hidden = true;
      return true;
    }
    if (!placement.fits) {
      showViewportWarning('placement');
      return false;
    }
    dom.card.style.left = `${Math.round(placement.left)}px`;
    dom.card.style.top = `${Math.round(placement.top)}px`;
    const card = {
      left: placement.left,
      top: placement.top,
      right: placement.left + cardWidth,
      bottom: placement.top + cardHeight,
      width: cardWidth,
      height: cardHeight,
    };
    if (rectanglesIntersect(card, hole)) {
      showViewportWarning('placement');
      return false;
    }
    placeConnector(hole, card, placement.side);
    return true;
  }

  function calculateCardPlacement(hole, viewportWidth, viewportHeight, cardWidth, cardHeight) {
    const available = {
      right: viewportWidth - hole.right,
      left: hole.left,
      bottom: viewportHeight - hole.bottom,
      top: hole.top,
    };
    const candidates = [
      {
        side: 'right',
        left: hole.right + CARD_GAP,
        top: clamp(hole.top + (hole.height - cardHeight) / 2, VIEWPORT_MARGIN, viewportHeight - cardHeight - VIEWPORT_MARGIN),
      },
      {
        side: 'left',
        left: hole.left - cardWidth - CARD_GAP,
        top: clamp(hole.top + (hole.height - cardHeight) / 2, VIEWPORT_MARGIN, viewportHeight - cardHeight - VIEWPORT_MARGIN),
      },
      {
        side: 'bottom',
        left: clamp(hole.left + (hole.width - cardWidth) / 2, VIEWPORT_MARGIN, viewportWidth - cardWidth - VIEWPORT_MARGIN),
        top: hole.bottom + CARD_GAP,
      },
      {
        side: 'top',
        left: clamp(hole.left + (hole.width - cardWidth) / 2, VIEWPORT_MARGIN, viewportWidth - cardWidth - VIEWPORT_MARGIN),
        top: hole.top - cardHeight - CARD_GAP,
      },
    ];
    const preferredSides = ['right', 'left', 'bottom', 'top'];
    const valid = candidates.filter((candidate) => {
      const card = {
        left: candidate.left,
        top: candidate.top,
        right: candidate.left + cardWidth,
        bottom: candidate.top + cardHeight,
      };
      return card.left >= VIEWPORT_MARGIN
        && card.top >= VIEWPORT_MARGIN
        && card.right <= viewportWidth - VIEWPORT_MARGIN
        && card.bottom <= viewportHeight - VIEWPORT_MARGIN
        && !rectanglesIntersect(card, hole);
    });
    const side = preferredSides.find((name) => valid.some((candidate) => candidate.side === name));
    if (side) return { ...valid.find((candidate) => candidate.side === side), fits: true };

    const fallbackSide = Object.entries(available).sort((a, b) => b[1] - a[1])[0]?.[0] || 'right';
    const fallback = candidates.find((candidate) => candidate.side === fallbackSide) || candidates[0];
    return {
      left: clamp(fallback.left, VIEWPORT_MARGIN, viewportWidth - cardWidth - VIEWPORT_MARGIN),
      top: clamp(fallback.top, VIEWPORT_MARGIN, viewportHeight - cardHeight - VIEWPORT_MARGIN),
      side: fallback.side,
      fits: false,
    };
  }

  function placeConnector(hole, card, side) {
    if (!dom.connector || root.innerWidth <= 760) {
      if (dom.connector) dom.connector.hidden = true;
      return;
    }
    const holeCenter = { x: hole.left + hole.width / 2, y: hole.top + hole.height / 2 };
    const cardCenter = { x: card.left + card.width / 2, y: card.top + card.height / 2 };
    let from;
    let to;
    if (side === 'right') {
      from = { x: hole.right, y: holeCenter.y };
      to = { x: card.left, y: cardCenter.y };
    } else if (side === 'left') {
      from = { x: card.left + card.width, y: cardCenter.y };
      to = { x: hole.left, y: holeCenter.y };
    } else if (side === 'bottom') {
      from = { x: holeCenter.x, y: hole.bottom };
      to = { x: cardCenter.x, y: card.top };
    } else {
      from = { x: cardCenter.x, y: card.top + card.height };
      to = { x: holeCenter.x, y: hole.top };
    }
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 18) {
      dom.connector.hidden = true;
      return;
    }
    dom.connector.hidden = false;
    dom.connector.style.left = `${Math.round(from.x)}px`;
    dom.connector.style.top = `${Math.round(from.y)}px`;
    dom.connector.style.width = `${Math.round(length)}px`;
    dom.connector.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  }

  function centerCard() {
    const rect = dom.card.getBoundingClientRect();
    dom.card.style.left = `${Math.max(10, (root.innerWidth - rect.width) / 2)}px`;
    dom.card.style.top = `${Math.max(10, (root.innerHeight - rect.height) / 2)}px`;
  }

  function focusPrimary(step) {
    focusTourElement(step.requiresSource && !dom.action.hidden ? dom.action : dom.next);
  }

  function onKeyDown(event) {
    if (dom.welcome && !dom.welcome.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        postponeWelcome();
      } else if (event.key === 'Tab') {
        trapSurfaceFocus(event, dom.welcome);
      }
      return;
    }
    if (dom.complete && !dom.complete.hidden) {
      if (event.key === 'Tab') trapSurfaceFocus(event, dom.complete);
      return;
    }
    if (suspendedByModal) return;
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (dom.leaveConfirm.hidden) requestLeave();
      else resumeAfterLeavePrompt();
      return;
    }
    if (!dom.leaveConfirm.hidden) {
      if (event.key === 'Tab') trapSurfaceFocus(event, dom.leaveConfirm);
      return;
    }
    if (viewportBlocked) {
      if (event.key === 'Tab') trapSurfaceFocus(event, dom.viewportWarning);
      return;
    }
    if (event.key === 'ArrowRight' && !isTextEntry(event.target)) {
      event.preventDefault();
      next();
      return;
    }
    if (event.key === 'ArrowLeft' && !isTextEntry(event.target)) {
      event.preventDefault();
      previous();
      return;
    }
    if (event.key === 'Tab') trapFocus(event);
  }

  function trapFocus(event) {
    const cardFocusables = Array.from(dom.card.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'));
    if (tourKind === 'cardPool' && dom.body.scrollHeight > dom.body.clientHeight) {
      dom.body.tabIndex = -1;
      cardFocusables.splice(1, 0, dom.body);
    }
    const targetFocusables = activeTarget
      ? Array.from(activeTarget.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'))
      : [];
    if (activeTarget?.matches('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])')) targetFocusables.unshift(activeTarget);
    const focusables = cardFocusables.concat(targetFocusables).filter((el) => el.getClientRects().length);
    if (!focusables.length) return;
    const current = focusables.indexOf(document.activeElement);
    const nextIndex = event.shiftKey
      ? (current <= 0 ? focusables.length - 1 : current - 1)
      : (current < 0 || current === focusables.length - 1 ? 0 : current + 1);
    event.preventDefault();
    focusTourElement(focusables[nextIndex]);
  }

  function trapSurfaceFocus(event, surface) {
    const focusables = Array.from(surface.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.getClientRects().length);
    if (!focusables.length) return;
    const current = focusables.indexOf(document.activeElement);
    const nextIndex = event.shiftKey
      ? (current <= 0 ? focusables.length - 1 : current - 1)
      : (current < 0 || current === focusables.length - 1 ? 0 : current + 1);
    event.preventDefault();
    focusTourElement(focusables[nextIndex]);
  }

  function focusTourElement(element) {
    if (!element) return;
    element.focus({ preventScroll: true });
    if (element.closest('#tour-card') || (tourKind === 'cardPool' && activeTarget?.contains(element))) {
      element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    }
  }

  function findBlockingModal() {
    return Array.from(document.querySelectorAll(blockingModalSelector)).find((element) => (
      !element.closest('#tour-welcome, #tour-root, #tour-complete')
      && !element.hidden
      && element.getClientRects().length
    )) || null;
  }

  function handleBlockingModalChange(records) {
    // The same open attribute also toggles ordinary <details> sections.
    if (records?.length && records.every(r => r.attributeName === 'open' && r.target.tagName !== 'DIALOG')) return;
    maybeStartPageTour();
    if (!active) return;
    const editingPortrait = tourKind === 'cardPool' && document.querySelector('#pc-view-tabs[data-pool-edit]');
    // The editor can be opened directly from step three. Resume when the
    // pool comes back, or keep the step for later if a different tab opens.
    if (tourKind === 'cardPool' && !editingPortrait && contextKind('cards') !== 'cardPool') {
      leave();
      return;
    }
    const blocker = editingPortrait || findBlockingModal();
    if (blocker && !suspendedByModal) {
      suspendedByModal = true;
      renderPending = false;
      renderToken += 1;
      dom.root.hidden = true;
      document.body.classList.remove('tour-active');
      return;
    }
    if (!blocker && suspendedByModal) {
      suspendedByModal = false;
      dom.root.hidden = false;
      document.body.classList.add('tour-active');
      renderStep();
    }
  }

  function observeActiveTarget(target) {
    targetObserver?.disconnect();
    if (!target || !document.body || typeof MutationObserver === 'undefined') return;
    targetObserver = new MutationObserver((records) => {
      if (!active || suspendedByModal || renderPending || !activeTarget) return;
      if (tourKind === 'cardPool' && records.some(record => record.target.closest?.('#view-practice-cards'))) {
        schedulePlacement();
        return;
      }
      if (!activeTarget.isConnected || activeTarget.hidden || activeTarget.getAttribute('aria-hidden') === 'true' || !activeTarget.getClientRects().length) {
        renderStep({ skipNavigation: true });
      }
    });
    targetObserver.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'class', 'aria-hidden', 'open'],
    });
  }

  function rememberFocus() {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      returnFocus = document.activeElement;
    }
  }

  function restoreFocus() {
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function isTextEntry(element) {
    return !!element?.matches?.('input, textarea, select, [contenteditable="true"]');
  }

  function isViewportSafe(width, height) {
    const viewportWidth = Number(width);
    const viewportHeight = Number(height);
    return Number.isFinite(viewportWidth)
      && Number.isFinite(viewportHeight)
      && viewportWidth >= MIN_TOUR_VIEWPORT_WIDTH
      && viewportHeight >= MIN_TOUR_VIEWPORT_HEIGHT;
  }

  function rectanglesIntersect(a, b) {
    return a.left < b.right
      && a.right > b.left
      && a.top < b.bottom
      && a.bottom > b.top;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  function delay(ms) {
    return new Promise((resolve) => root.setTimeout(resolve, ms));
  }

  function nextFrame() {
    return new Promise((resolve) => root.requestAnimationFrame(() => root.requestAnimationFrame(resolve)));
  }

  function isComplete() {
    return basicState.status === 'completed';
  }

  // 第一次使用的導覽已經處理完（開始過、完成或先跳過），而且現在沒有導覽自己的畫面在前面：
  // 給 PIN 提示這類「之後再問也可以」的對話框判斷能不能出來，免得和歡迎畫面疊在一起
  function firstRunSettled() {
    if (active || (dom.welcome && !dom.welcome.hidden) || (dom.complete && !dom.complete.hidden)) return false;
    return basicState.status !== 'not_started';
  }

  // Used by automated visual QA. It does not persist bypass state.
  function debugStart(step = 0, options = {}) {
    const kind = ADVANCED_KINDS[options.kind] ? options.kind : 'basic';
    selectTour(kind);
    debugBypassRequirements = options.bypassRequirements !== false;
    state = {
      ...defaultState(kind === 'basic' ? TOUR_VERSION : (ADVANCED_KINDS[kind]?.version || ADVANCED_TOUR_VERSION)),
      status: 'in_progress',
      currentStep: clampStep(step),
      path: options.sample === false ? null : 'sample',
    };
    saveState();
    start({ resume: true, kind });
  }

  root.OnboardingTour = {
    init,
    start,
    startAdvanced,
    maybeShowWelcome,
    isComplete,
    firstRunSettled,
    openWelcome() {
      init();
      selectTour('basic');
      rememberFocus();
      dom.welcomeStart.textContent = state.status === 'in_progress' ? t('tour.welcome.resume') : t('tour.welcome.start');
      dom.welcome.hidden = false;
      dom.welcomeStart.focus();
    },
    getState() { return { ...basicState }; },
    getAdvancedState() {
      return { lyrics: { ...advancedLyricsState }, obs: { ...advancedObsState }, live: { ...advancedLiveState } };
    },
    debugStart,
    debugGoTo(step, options = {}) {
      const kind = ADVANCED_KINDS[options.kind] ? options.kind : tourKind;
      selectTour(kind);
      state.currentStep = clampStep(step);
      saveState();
      if (viewportBlocked && viewportBlockReason === 'placement') hideViewportWarning();
      if (!active) start({ resume: true, kind });
      else renderStep({ retryViewport: true });
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      TOUR_VERSION,
      ADVANCED_TOUR_VERSION,
      MIN_TOUR_VIEWPORT_WIDTH,
      MIN_TOUR_VIEWPORT_HEIGHT,
      STEPS: STEPS.map((step) => ({ ...step })),
      ADVANCED_LYRICS_STEPS: ADVANCED_LYRICS_STEPS.map((step) => ({ ...step })),
      ADVANCED_OBS_STEPS: ADVANCED_OBS_STEPS.map((step) => ({ ...step })),
      ADVANCED_LIVE_STEPS: ADVANCED_LIVE_STEPS.map((step) => ({ ...step })),
      ADVANCED_STEPS: ADVANCED_STEPS.map((step) => ({ ...step })),
      HALLOWEEN_STEPS: HALLOWEEN_STEPS.map((step) => ({ ...step })),
      CARDS_STEPS: CARDS_STEPS.map((step) => ({ ...step })),
      CARD_POOL_STEPS: CARD_POOL_STEPS.map((step) => ({ ...step })),
      CHRISTMAS_STEPS: CHRISTMAS_STEPS.map((step) => ({ ...step })),
      PUBLIC_REQUEST_STEPS: PUBLIC_REQUEST_STEPS.map((step) => ({ ...step })),
      clamp,
      clampStep,
      isViewportSafe,
      rectanglesIntersect,
      calculateCardPlacement,
    };
  }

  if (typeof document !== 'undefined') {
    // 首次啟動要先過 EULA 同意閘門：導覽是全螢幕歡迎層，先冒出來會蓋掉條款
    // （實測過：導覽的「開始互動導覽」按鈕壓在閘門之上而且按得下去，等於閘門形同虛設）。
    // eula-gate.js 在本檔之前載入並同步掛上 window.EulaGate；沒有它（或它判定不需同意、
    // 查詢失敗）就照舊立刻啟動，不讓導覽因為等不到訊號而永遠不出現。
    const gate = root.EulaGate;
    const startWhenAllowed = () => {
      if (gate && !gate.cleared && gate.whenCleared && typeof gate.whenCleared.then === 'function') {
        gate.whenCleared.then(init, init);
        return;
      }
      init();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startWhenAllowed, { once: true });
    else startWhenAllowed();
  }
})(typeof window !== 'undefined' ? window : globalThis);
