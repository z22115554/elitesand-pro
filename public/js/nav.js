/**
 * Elitesand Pro — 側欄導覽 + Onboarding + 預留功能掛載點
 *
 * 目前所有功能都在同一頁，導覽項以「捲動定位 + active 高亮」運作。
 * 商城 / 會員 / 模板 / 個人檔案的導覽項在 HTML 中以 hidden 預留，
 * 未來啟用時：
 *   1. 移除該 nav-item 的 hidden 屬性
 *   2. 在 FUTURE_VIEWS 註冊對應的 render 函式
 *   3. 切換邏輯已寫好，會自動處理
 */
(function () {
  'use strict';

  // ─── 預留：未來頁面的掛載點（目前皆為 null＝停用）───
  // 之後要啟用商城，只要把對應函式補上即可，切換骨架已就緒。
  const FUTURE_VIEWS = {
    templates: null,    // () => 渲染模板頁
    marketplace: null,  // () => 渲染商城頁
    account: null,      // () => 渲染個人檔案頁
  };

  const navItems = document.querySelectorAll('.nav-item[data-nav]');
  const pageTitle = document.querySelector('.page-title');

  // 頁面標題跟著「頂部分頁」走：次級頁面顯示所屬分頁的名稱（docs/UIUX-REDESIGN.md §3）
  const TITLE_KEYS = {
    karaoke: 'nav.live',
    'live-stage': 'stage.name',
    practice: 'nav.practice',
    'practice-cards': 'nav.practice',
    library: 'nav.songLibrary',
    settings: 'nav.output',
    setlist: 'nav.output',
    'overlay-show': 'nav.sub.overlayShow',
    moon: 'nav.output',
    halloween: 'nav.output',
    twitch: 'nav.requests',
    'public-request': 'nav.requests',
    general: 'nav.settingsTop',
    bgm: 'nav.bgm',
  };

  const views = document.querySelectorAll('.view[data-view]');
  const content = document.querySelector('.content');
  const subnav = document.getElementById('subnav');
  const primary = document.querySelector('.nav-group--primary');

  const navFor = (nav) => document.querySelector(`.nav-item[data-nav="${nav}"]`);
  const groupOf = (nav) => navFor(nav)?.dataset.parent || nav;

  // ─── 子分頁列 ───
  // 次級 .nav-item（帶 data-parent）搬進 #subnav；每個有次級頁的頂部分頁在最前面補一顆
  // 代表它自己的按鈕（例：畫面 → 「歌詞畫面」）。搬移不改變元素本身，既有的
  // `.nav-item[data-nav=…]` 選擇器、點擊監聽與徽章都照常運作。
  const subItems = Array.from(document.querySelectorAll('.nav-item[data-parent]'));
  const proxies = new Map();
  // 記住使用者在每個分組最後停在哪個子頁、每頁捲到哪裡（2026-09-28 使用者回報：
  // 在「畫面 › 歌單畫面」調設定，回直播頁再點「畫面」會回到歌詞畫面、捲動也回頂端）
  const lastInGroup = new Map();
  const scrollOf = new Map();
  let exactNext = false;
  if (subnav) {
    const parents = [...new Set(subItems.map((b) => b.dataset.parent))];
    parents.forEach((parentNav) => {
      const parent = navFor(parentNav);
      if (!parent) return;
      const proxy = document.createElement('button');
      proxy.type = 'button';
      proxy.className = 'nav-item nav-item--sub nav-item--proxy';
      proxy.dataset.group = parentNav;
      proxy.dataset.proxyFor = parentNav;
      const key = parent.dataset.subI18n;
      const label = document.createElement('span');
      label.className = 'nav-label';
      if (key) { label.dataset.i18n = key; label.textContent = window.I18n?.t?.(key) || key; }
      proxy.appendChild(label);
      // 子分頁列上的「歌詞畫面」這類代表鈕：一定要去母頁本身，不套用「回到上次的子頁」
      proxy.addEventListener('click', () => { exactNext = true; parent.click(); });
      subnav.appendChild(proxy);
      proxies.set(parentNav, proxy);
      subItems.filter((b) => b.dataset.parent === parentNav).forEach((b) => {
        b.dataset.group = parentNav;
        subnav.appendChild(b);
      });
    });
  }

  function renderSubnav(nav) {
    if (!subnav) return;
    const group = groupOf(nav);
    let visible = 0;
    subnav.querySelectorAll('.nav-item').forEach((b) => {
      const inGroup = b.dataset.group === group;
      b.classList.toggle('is-in-group', inGroup);
      const current = b.dataset.proxyFor ? b.dataset.proxyFor === nav : b.dataset.nav === nav;
      b.classList.toggle('active', current);
      // Shortcuts to another primary page are buttons, not extra tabs of this group.
      if (b.dataset.nav || b.dataset.proxyFor) {
        b.setAttribute('aria-selected', current ? 'true' : 'false');
        b.setAttribute('role', 'tab');
      }
      if (inGroup && !b.hidden) visible += 1;
    });
    const hide = visible < 2;
    if (subnav.hidden !== hide) subnav.hidden = hide;
  }

  // Keep the active control in the visible part of the strip on a small window,
  // including programmatic visits, without scrolling the panel underneath it.
  function revealButton(button) {
    const strip = button?.parentElement;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const area = strip.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    const inset = Math.max(0, Math.min(36, (area.width - target.width) / 2));
    if (target.left < area.left + inset) strip.scrollLeft += target.left - area.left - inset;
    else if (target.right > area.right - inset) strip.scrollLeft += target.right - area.right + inset;
  }
  // Space on a focused navigation button belongs to its native click, never
  // to the document's live play/pause shortcut.
  function keepButtonKeys(event) {
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
        (event.key === ' ' || event.key === 'Enter') && event.target === document.activeElement) {
      event.stopPropagation();
    }
  }
  for (const strip of [primary, subnav]) {
    if (!strip) continue;
    strip.addEventListener('focusin', event => revealButton(event.target.closest('.nav-item')));
    strip.addEventListener('keydown', keepButtonKeys);
    strip.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      const buttons = Array.from(strip.querySelectorAll('.nav-item')).filter(b => !b.hidden && !b.disabled && b.getClientRects().length);
      const current = buttons.indexOf(event.target);
      if (current < 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (current + step + buttons.length) % buttons.length;
      buttons[index].focus({preventScroll:true});
    });
    strip.addEventListener('wheel', event => {
      if (event.ctrlKey || event.shiftKey || event.metaKey || event.deltaX || !event.deltaY || strip.scrollWidth <= strip.clientWidth) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1;
      const previous = strip.scrollLeft;
      strip.scrollLeft += event.deltaY * unit;
      if (strip.scrollLeft !== previous) event.preventDefault();
    }, {passive:false});
  }
  if (primary && typeof ResizeObserver === 'function') {
    new ResizeObserver(() => revealButton(primary.querySelector('.nav-item.active'))).observe(primary);
  }

  function setActive(nav) {
    const group = groupOf(nav);
    navItems.forEach((b) => {
      if (b.closest('#subnav')) return;
      b.classList.toggle('active', b.dataset.nav === group);
      if (b.dataset.nav === group) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    renderSubnav(nav);
    if (pageTitle && TITLE_KEYS[nav]) {
      pageTitle.dataset.i18n = TITLE_KEYS[nav];
      pageTitle.textContent = window.I18n.t(TITLE_KEYS[nav]);
    }
    revealButton(navFor(group));
    revealButton(subnav?.querySelector('.nav-item.active'));
  }

  window.addEventListener('i18n:change', () => {
    const active = document.querySelector('.view.is-active[data-view]')?.dataset.view
      || document.querySelector('.nav-item.active[data-nav]')?.dataset.nav;
    if (active) setActive(active);
    proxies.forEach((proxy) => {
      const label = proxy.querySelector('[data-i18n]');
      if (label) label.textContent = window.I18n.t(label.dataset.i18n);
    });
  });

  // 只提醒尚未看過本年度活動的裝置；活動入口關閉時一併收起。
  const HALLOWEEN_SEEN_KEY = 'elitesand-halloween-2026-seen';
  const halloweenNav = navFor('halloween');
  const halloweenBadges = ['halloween-parent-new', 'halloween-nav-new']
    .map((id) => document.getElementById(id)).filter(Boolean);
  let halloweenSeen = false;
  try { halloweenSeen = localStorage.getItem(HALLOWEEN_SEEN_KEY) === '1'; } catch (_) { /* 僅保留本次狀態 */ }
  function syncHalloweenNotice() {
    const hidden = !halloweenNav || halloweenNav.hidden || halloweenSeen;
    halloweenBadges.forEach((badge) => { if (badge.hidden !== hidden) badge.hidden = hidden; });
  }
  syncHalloweenNotice();

  // 次級項目的 hidden 會被別的模組切換（例：中秋活動限時開放），要重算子分頁列
  if (subnav && typeof MutationObserver === 'function') {
    // 只看子項目自己的 hidden；#subnav 本身的 hidden 是 renderSubnav 設的，監聽它會無限迴圈
    new MutationObserver((records) => {
      if (!records.some((r) => r.target !== subnav)) return;
      if (records.some((r) => r.target === halloweenNav)) syncHalloweenNotice();
      const active = document.querySelector('.view.is-active[data-view]')?.dataset.view;
      if (active) renderSubnav(active);
    }).observe(subnav, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }

  // 真正切換視圖：顯示對應 data-view、隱藏其他
  function showView(nav, userSelected = false) {
    let matched = false;
    const previous = document.querySelector('.view.is-active[data-view]')?.dataset.view;
    if (content && previous && previous !== nav) scrollOf.set(previous, content.scrollTop);
    views.forEach((v) => {
      const on = v.dataset.view === nav;
      v.classList.toggle('is-active', on);
      if (on) matched = true;
    });
    if (matched) lastInGroup.set(groupOf(nav), nav);
    if (matched && nav === 'halloween') {
      halloweenSeen = true;
      try { localStorage.setItem(HALLOWEEN_SEEN_KEY, '1'); } catch (_) { /* 僅保留本次狀態 */ }
      syncHalloweenNotice();
    }
    if (content && previous !== nav) {
      const top = scrollOf.get(nav) || 0;
      content.scrollTop = top;
      // 有些頁面（歌曲庫虛擬捲動）顯示後才長出高度：下一個 frame 再補一次
      if (top) requestAnimationFrame(() => { if (content.scrollTop !== top) content.scrollTop = top; });
    }
    if (matched) {
      const detail = { view: nav };
      if (userSelected && previous === nav) detail.reselected = true;
      document.dispatchEvent(new CustomEvent('view:change', { detail }));
    }
    return matched;
  }

  navItems.forEach((btn) => {
    btn.addEventListener('click', (event) => {
      if (btn.hidden) return;
      let nav = btn.dataset.nav;
      const exact = exactNext;
      exactNext = false;
      // 頂欄分組鈕（使用者親手點的）→ 回到這組上次停留的子頁；
      // 程式觸發的 click（新手導覽、跳轉）要去指定的頁，不改道
      if (!exact && event.isTrusted && !btn.closest('#subnav') && !btn.dataset.parent) {
        const remembered = lastInGroup.get(nav);
        const target = remembered && remembered !== nav ? navFor(remembered) : null;
        if (target && !target.hidden) nav = remembered;
      }

      // 未來頁面（已註冊 render 函式）→ 呼叫之
      if (FUTURE_VIEWS[nav]) {
        setActive(nav);
        FUTURE_VIEWS[nav]();
        return;
      }

      setActive(nav);
      showView(nav, event.isTrusted === true);
    });
  });
  setActive(document.querySelector('.view.is-active[data-view]')?.dataset.view || 'karaoke');

  // 對外暴露：之後啟用商城/會員時可呼叫 EliteNav.enableView('marketplace', renderFn)
  window.EliteNav = {
    enableView(nav, renderFn) {
      FUTURE_VIEWS[nav] = renderFn;
      const item = document.querySelector(`.nav-item[data-nav="${nav}"]`);
      if (item) item.hidden = false;
    },
  };

  const audience = navFor('overlay-show');
  document.getElementById('public-request-open-overlay-show')?.addEventListener('keydown', keepButtonKeys);
  for (const id of ['output-open-overlay-show', 'public-request-open-overlay-show']) {
    document.getElementById(id)?.addEventListener('click', () => {
      audience?.click();
      audience?.focus({preventScroll:true});
    });
  }

  // Keep known audience anchors working even when their details are hidden.
  // Never use a URL value as a selector or to invoke an arbitrary control.
  const audienceAnchors = new Map([
    ['#overlay-show', ''], ['#overlay-show-card', ''], ['#overlay-show-title', ''],
    ['#overlay-show-postcard-group', 'postcard'], ['#overlay-show-raid-group', 'raid'],
    ['#alert-show-group', 'gift'], ['#alert-show-open', 'gift'],
  ]);
  function visitAudienceAnchor() {
    if (!audience || !window.location) return;
    const {hash, search} = window.location;
    const id = !hash && new URLSearchParams(search).get('view') === 'overlay-show'
      ? '' : audienceAnchors.get(hash);
    if (id === undefined) return;
    audience.click();
    document.dispatchEvent(new CustomEvent('audience:navigate', {detail:{tab:id ? 'alerts' : 'overview',id}}));
  }
  window.addEventListener('hashchange', visitAudienceAnchor);
  visitAudienceAnchor();

  // ─── Onboarding 提示（首次使用顯示一次）───
  const HINT_KEY = 'elite-onboard-dismissed';
  const hint = document.getElementById('onboard-hint');
  const hintClose = document.getElementById('onboard-close');
  if (hint) {
    let dismissed = false;
    try { dismissed = localStorage.getItem(HINT_KEY) === '1'; } catch (e) { /* 靜默 */ }
    // 全新使用者先由互動導覽接手；完成或略過後，這張短提示仍可作為回訪入口。
    if (!dismissed && (!window.OnboardingTour || window.OnboardingTour.isComplete())) hint.hidden = false;
    if (hintClose) {
      hintClose.addEventListener('click', () => {
        hint.hidden = true;
        try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* 靜默 */ }
      });
    }
  }

  // ─── 新手教學 modal：側欄「教學」按鈕、Onboarding 提示裡的連結都能開 ───
  const helpModal = document.getElementById('help-modal');
  if (helpModal) {
    const GUIDE_KEY = 'elite-guide-completed-v2';
    const LEGACY_GUIDE_KEY = 'elite-guide-completed-v1';
    const GUIDE_POSTPONED_KEY = 'elite-guide-postponed-v2';
    let firstRunRequired = false;
    const checklist = { environment: false, song: false, obs: false, websocket: false, twitch: false };
    const readiness = { control: SocketClient.connected(), obsWebSocket: typeof ObsWs !== 'undefined' && ObsWs.isConnected(), ytdlp: false, ffmpeg: false };
    const completeBtn = document.getElementById('guide-complete');
    const laterBtn = document.getElementById('guide-later');
    const openHelp = () => { helpModal.hidden = false; updateGuideRoute(); refreshReadiness(); };
    const closeHelp = (completed = false, postponed = false) => {
      if (firstRunRequired && !completed && !postponed) return;
      helpModal.hidden = true;
      if (completed) {
        firstRunRequired = false;
        if (closeBtn) closeBtn.hidden = false;
        try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) { /* 靜默 */ }
      } else if (postponed) {
        firstRunRequired = false;
        if (closeBtn) closeBtn.hidden = false;
        if (hint) hint.hidden = false;
        try { localStorage.setItem(GUIDE_POSTPONED_KEY, '1'); } catch (e) { /* 靜默 */ }
      }
    };
    const openBtn = document.getElementById('btn-open-help');
    const onboardOpenBtn = document.getElementById('onboard-open-help');
    const closeBtn = document.getElementById('help-close');
    if (openBtn) openBtn.addEventListener('click', openHelp);
    if (onboardOpenBtn) onboardOpenBtn.addEventListener('click', openHelp);
    if (closeBtn) closeBtn.addEventListener('click', () => closeHelp(false));
    // Esc 關閉（鍵盤使用者原本只能 Tab 到「關閉」）；第一次使用必須看完的規則照舊由 closeHelp 擋
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || helpModal.hidden || event.defaultPrevented) return;
      event.preventDefault();
      closeHelp(false);
    });
    document.addEventListener('onboarding:open-full-guide', openHelp);
    document.addEventListener('onboarding:open-advanced-guide', () => {
      openHelp();
      requestAnimationFrame(() => document.getElementById('guide-advanced-route')?.scrollIntoView({ block: 'center' }));
    });
    document.getElementById('guide-start-interactive')?.addEventListener('click', () => {
      helpModal.hidden = true;
      firstRunRequired = false;
      if (closeBtn) closeBtn.hidden = false;
      window.OnboardingTour?.start({ force: true });
    });
    const startAdvancedChapter = (kind) => {
      helpModal.hidden = true;
      firstRunRequired = false;
      if (closeBtn) closeBtn.hidden = false;
      const chapter = window.OnboardingTour?.getAdvancedState?.()?.[kind];
      const resume = !!chapter && ['in_progress', 'postponed'].includes(chapter.status);
      window.OnboardingTour?.startAdvanced({ kind, force: !resume, resume });
    };
    document.getElementById('guide-start-lyrics')?.addEventListener('click', () => startAdvancedChapter('lyrics'));
    document.getElementById('guide-start-obs')?.addEventListener('click', () => startAdvancedChapter('obs'));
    document.getElementById('guide-start-live')?.addEventListener('click', () => startAdvancedChapter('live'));
    if (completeBtn) completeBtn.addEventListener('click', () => {
      if (checklist.environment && checklist.song && checklist.obs) closeHelp(true);
    });
    if (laterBtn) laterBtn.addEventListener('click', () => closeHelp(false, true));
    helpModal.addEventListener('click', (e) => { if (e.target === helpModal) closeHelp(false); });

    // 新手路徑：先讓使用者看見一次歌詞，再慢慢處理下載工具與 OBS。
    let guideStartPath = null;
    const GUIDE_PREVIEW_COMPLETE_KEY = 'elite-guide-preview-complete-v1';
    let guideFirstSuccess = false;
    try { guideFirstSuccess = localStorage.getItem(GUIDE_PREVIEW_COMPLETE_KEY) === '1'; } catch (e) { /* 靜默 */ }
    const jumpToGuideTarget = (nav, targetId) => {
      helpModal.hidden = true;
      document.querySelector(`.nav-item[data-nav="${nav}"]`)?.click();
      requestAnimationFrame(() => {
        const target = document.getElementById(targetId);
        if (!target) return;
        // Route to the card's settings category before attempting scroll and focus.
        if (nav === 'general') document.dispatchEvent(new CustomEvent('ui:reveal', { detail: { target } }));
        if (target.tagName === 'DETAILS') target.open = true;
        target.classList.remove('guide-target-highlight');
        void target.offsetWidth;
        target.classList.add('guide-target-highlight');
        target.setAttribute('tabindex', '-1');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
        window.clearTimeout(target._guideHighlightTimer);
        target._guideHighlightTimer = window.setTimeout(() => target.classList.remove('guide-target-highlight'), 2400);
      });
    };
    const updateGuideRoute = () => {
      const route = document.getElementById('guide-route');
      const status = document.getElementById('guide-route-status');
      const confirm = document.getElementById('guide-confirm-preview');
      const interactive = document.getElementById('guide-start-interactive');
      const sample = document.getElementById('guide-start-sample');
      const song = document.getElementById('guide-start-song');
      const success = document.getElementById('guide-route-success');
      // 完成「最短路徑」後仍要保留基本互動導覽的回顧入口。
      // 只收起已完成的快速測試按鈕，不再把整個 section 隱藏。
      if (route) route.hidden = false;
      const tourCompleted = !!window.OnboardingTour?.isComplete?.();
      if (interactive) {
        const key = tourCompleted ? 'tour.guide.review' : 'tour.welcome.start';
        interactive.dataset.i18n = key;
        interactive.textContent = window.I18n ? window.I18n.t(key) : (tourCompleted ? '重新觀看新手導覽' : '開始互動導覽');
      }
      if (sample) sample.hidden = guideFirstSuccess;
      if (song) song.hidden = guideFirstSuccess;
      if (confirm) {
        confirm.hidden = guideFirstSuccess;
        confirm.disabled = !guideStartPath || guideFirstSuccess;
      }
      if (success) success.hidden = !guideFirstSuccess;
      if (status) status.textContent = guideFirstSuccess ? '第一次成功完成' : (guideStartPath === 'sample' ? (window.I18n ? window.I18n.t('help2.route.sampleStatus') : '確認直播頁準備區出現示範歌詞') : guideStartPath === 'song' ? '匯入完成後回來確認' : '選一種開始方式');
    };
    document.getElementById('guide-start-sample')?.addEventListener('click', () => {
      guideStartPath = 'sample';
      updateGuideRoute();
      jumpToGuideTarget('karaoke', 'lyric-now-line');
      document.getElementById('btn-preview-sample-lyrics')?.click();
    });
    document.getElementById('guide-start-song')?.addEventListener('click', () => {
      guideStartPath = 'song';
      updateGuideRoute();
      jumpToGuideTarget('karaoke', 'music-source-card');
    });
    document.getElementById('guide-confirm-preview')?.addEventListener('click', () => {
      if (!guideStartPath) return;
      guideFirstSuccess = true;
      try { localStorage.setItem(GUIDE_PREVIEW_COMPLETE_KEY, '1'); } catch (e) { /* 靜默 */ }
      updateGuideRoute();
    });

    document.querySelectorAll('.onboard-task[data-guide-nav][data-guide-target]').forEach((task) => {
      task.addEventListener('click', () => jumpToGuideTarget(task.dataset.guideNav, task.dataset.guideTarget));
    });

    function updateChecklist() {
      checklist.environment = readiness.control && readiness.ytdlp && readiness.ffmpeg;
      checklist.websocket = readiness.obsWebSocket;
      const tasks = {
        environment: ['guide-task-environment', '環境可用'],
        song: ['guide-task-song', '已加入第一首歌'],
        obs: ['guide-task-obs', 'OBS 歌詞來源已連線'],
        websocket: ['guide-task-websocket', 'OBS WebSocket 已連線（選配）'],
        twitch: ['guide-task-twitch', 'Twitch 已連線（選配）'],
      };
      Object.entries(tasks).forEach(([key, [id, doneText]]) => {
        const task = document.getElementById(id);
        if (!task) return;
        task.classList.toggle('done', checklist[key]);
        const mark = task.querySelector('.onboard-task-mark');
        if (mark) {
          const optional = key === 'twitch' || key === 'websocket';
          mark.textContent = checklist[key] ? '✓' : optional
            ? window.I18n?.translate?.('選') || '選'
            : String(['environment', 'song', 'obs'].indexOf(key) + 1);
        }
        if (checklist[key]) {
          const label = window.I18n?.translate(doneText) || doneText;
          if (task.getAttribute('aria-label') !== label) task.setAttribute('aria-label', label);
        } else {
          // No explicit label in the markup: let AT read the visible task again.
          task.removeAttribute('aria-label');
        }
      });
      const completed = ['environment', 'song', 'obs'].filter(key => checklist[key]).length;
      const progress = document.getElementById('guide-checklist-progress');
      if (progress) {
        progress.textContent = `${completed} / 3`;
        progress.classList.toggle('ok', completed === 3);
        progress.classList.toggle('pending', completed !== 3);
      }
      if (completeBtn) completeBtn.disabled = completed !== 3;
    }

    function setReadiness(id, state, text) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('pending', 'ok', 'error');
      el.classList.add(state === true ? 'ok' : state === 'pending' ? 'pending' : 'error');
      el.textContent = window.I18n ? window.I18n.translate(text) : text;
    }

    let ytdlpReadinessTimer;
    function refreshReadiness(options = {}) {
      clearTimeout(ytdlpReadinessTimer);
      const forceSystemCheck = options === true || options?.force === true;
      readiness.control = SocketClient.connected();
      setReadiness('guide-check-control', readiness.control, readiness.control ? '控制台已連線' : '控制台未連線');
      readiness.obsWebSocket = typeof ObsWs !== 'undefined' && ObsWs.isConnected();
      setReadiness('guide-check-websocket', readiness.obsWebSocket, readiness.obsWebSocket ? 'OBS WebSocket 已連線' : 'OBS WebSocket 未連線');
      const systemCheckRequest = fetch(forceSystemCheck ? '/api/system-check?force=1' : '/api/system-check', {
        cache: 'no-store',
        headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {},
      }).then((res) => res.json()).then((data) => {
        readiness.ytdlp = !!data.ytdlp?.available;
        readiness.ffmpeg = !!data.ffmpeg?.available;
        const preparingYtdlp = data.ytdlp?.failureReason === 'updating';
        setReadiness('guide-check-ytdlp', preparingYtdlp ? 'pending' : readiness.ytdlp, ytdlpReadinessText(data.ytdlp));
        clearTimeout(ytdlpReadinessTimer);
        if (preparingYtdlp && !helpModal.hidden) ytdlpReadinessTimer = setTimeout(refreshReadiness, 2000);
        const ffmpegMessage = ffmpegReadinessText(data.ffmpeg);
        setReadiness('guide-check-ffmpeg', readiness.ffmpeg, ffmpegMessage);
        const downloadBtn = document.getElementById('guide-ffmpeg-download');
        if (downloadBtn && !downloadBtn.dataset.busy) {
          downloadBtn.hidden = readiness.ffmpeg || !data.ffmpeg?.downloadable;
        }
        setReadiness('ffmpeg-status', readiness.ffmpeg, ffmpegMessage);
        const settingsFfmpegBtn = document.getElementById('ffmpeg-download-btn');
        if (settingsFfmpegBtn && !settingsFfmpegBtn.dataset.busy) {
          settingsFfmpegBtn.hidden = readiness.ffmpeg || !data.ffmpeg?.downloadable;
        }
        updateChecklist();
        return fetch('/api/update-check').then((res) => res.json()).then((update) => {
          const newer = update && update.hasUpdate && update.latestVersion;
          setReadiness('guide-check-version', true, newer
            ? window.I18n.t('guide.updateVersion', { version: update.latestVersion })
            : window.I18n.t('guide.currentVersion', { version: data.appVersion }));
        });
      }).catch(() => {
        readiness.ytdlp = false;
        readiness.ffmpeg = false;
        setReadiness('guide-check-ytdlp', false, 'yt-dlp 檢查失敗');
        setReadiness('guide-check-ffmpeg', false, 'FFmpeg 檢查失敗');
        setReadiness('ffmpeg-status', false, 'FFmpeg 檢查失敗');
        setReadiness('guide-check-version', false, '版本檢查失敗');
        updateChecklist();
      });
      PinAuth.fetchWithPin('/api/twitch/status').then(res => res.json()).then((data) => {
        checklist.twitch = !!data.connected;
        updateChecklist();
      }).catch(() => { checklist.twitch = false; updateChecklist(); });
      return systemCheckRequest;
    }

    // yt-dlp 沒通過檢查時分清楚原因：逾時（啟動慢、防毒掃描）和無法執行都不是「找不到」。
    function ytdlpReadinessText(info) {
      if (info?.available) return `yt-dlp ${info.version}`;
      if (info?.repairable) return window.I18n.t('guide.ytdlpRepairHint', { tool: 'yt-dlp' });
      const reasons = {
        updating: ['system.ytdlpUpdating', '正在準備 yt-dlp，完成後會重新檢查。'],
        timeout: ['guide.toolProbeTimeout', '{tool} 檢查逾時，請重新檢查。'],
        error: ['guide.toolProbeError', '{tool} 無法執行，請檢查權限或重新安裝元件。'],
      };
      const reason = typeof info?.failureReason === 'string' && Object.hasOwn(reasons, info.failureReason) ? reasons[info.failureReason] : null;
      if (!reason) return '找不到 yt-dlp';
      const localized = window.I18n?.t?.(reason[0], { tool: 'yt-dlp' });
      return localized && localized !== reason[0] ? localized : reason[1].replace('{tool}', 'yt-dlp');
    }

    function ffmpegReadinessText(info) {
      if (info?.available) return 'FFmpeg 已就緒';
      const reasons = {
        missing: ['guide.toolProbeMissing', '{tool} 找不到，請安裝或修復元件。'],
        timeout: ['guide.toolProbeTimeout', '{tool} 檢查逾時，請重新檢查。'],
        error: ['guide.toolProbeError', '{tool} 無法執行，請檢查權限或重新安裝元件。'],
      };
      for (const [tool, reason] of [['FFmpeg', info?.failureReason], ['FFprobe', info?.ffprobeFailureReason]]) {
        if (typeof reason !== 'string' || !Object.hasOwn(reasons, reason)) continue;
        const [key, fallback] = reasons[reason];
        const localized = window.I18n?.t?.(key, { tool });
        const text = localized && localized !== key ? localized : fallback.replace('{tool}', tool);
        return `${text} [${tool.toUpperCase()}_CHECK_${reason.toUpperCase()}]`;
      }
      return 'FFmpeg 檢查失敗';
    }

    function forceRefreshFfmpegReadiness() {
      readiness.ffmpeg = false;
      const checkingText = window.I18n ? window.I18n.t('guide.ffmpegChecking') : 'FFmpeg 檢查中…';
      setReadiness('guide-check-ffmpeg', 'pending', checkingText);
      setReadiness('ffmpeg-status', 'pending', checkingText);
      return refreshReadiness({ force: true });
    }

    SocketClient.on('connection-change', (connected) => {
      readiness.control = connected;
      setReadiness('guide-check-control', connected, connected ? '控制台已連線' : '控制台未連線');
      updateChecklist();
    });
    if (typeof ObsWs !== 'undefined') {
      ObsWs.on('status', (status) => {
        readiness.obsWebSocket = !!status?.connected;
        setReadiness('guide-check-websocket', status?.connecting ? 'pending' : readiness.obsWebSocket,
          status?.connecting ? 'OBS WebSocket 連線中' : readiness.obsWebSocket ? 'OBS WebSocket 已連線' : 'OBS WebSocket 未連線');
        updateChecklist();
      });
    }
    SocketClient.on('state:sync', (state) => {
      checklist.song = Array.isArray(state?.playlist) && state.playlist.length > 0;
      updateChecklist();
    });
    SocketClient.on('state:recovery', (state) => {
      checklist.song = Array.isArray(state?.playlist) && state.playlist.length > 0;
      updateChecklist();
    });
    SocketClient.on('playlist:update', (playlist) => {
      checklist.song = Array.isArray(playlist) && playlist.length > 0;
      updateChecklist();
    });
    SocketClient.on('client:counts', (counts) => {
      checklist.obs = Number(counts?.displays) > 0;
      updateChecklist();
    });
    const refreshBtn = document.getElementById('guide-check-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', () => refreshReadiness({ force: true }));
    const ffmpegCheckBtn = document.getElementById('ffmpeg-check-btn');
    if (ffmpegCheckBtn) {
      ffmpegCheckBtn.addEventListener('click', () => {
        ffmpegCheckBtn.disabled = true;
        forceRefreshFfmpegReadiness().finally(() => { ffmpegCheckBtn.disabled = false; });
      });
    }
    document.addEventListener('view:change', (event) => {
      if (event.detail?.view === 'general') forceRefreshFfmpegReadiness();
    });
    window.addEventListener('elitesand:ffmpeg-invalidated', forceRefreshFfmpegReadiness);

    const guideT = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
    // 「新手教學」的節點跟「連線與系統」設定卡的節點各自獨立顯示/隱藏，
    // 但都是同一顆下載按鈕的行為，共用同一段邏輯，用哪個 pillId 就回報到哪個狀態文字。
    // updateText 收進這個陣列，換語言時（見下方 i18n:change）逐一重畫按鈕文字。
    const ffmpegButtonTextUpdaters = [];
    function wireFfmpegDownloadButton(btn, pillId) {
      if (!btn) return;
      let latestProgress = null;
      let progressTimer = null;
      const progressText = () => {
        if (!latestProgress || latestProgress.stage !== 'download' || !latestProgress.totalBytes) {
          return guideT('guide.ffmpegDownloadingButton');
        }
        const downloaded = (Number(latestProgress.downloadedBytes || 0) / (1024 * 1024)).toFixed(1);
        const total = (Number(latestProgress.totalBytes || 0) / (1024 * 1024)).toFixed(1);
        const speed = (Number(latestProgress.speedBytesPerSec || 0) / (1024 * 1024)).toFixed(2);
        const percent = Math.max(0, Math.min(100, Math.floor(Number(latestProgress.percent || 0))));
        return guideT('guide.ffmpegDownloadingProgress', { percent, downloaded, total, speed });
      };
      const updateText = () => {
        btn.textContent = btn.dataset.busy === '1' ? progressText() : guideT('guide.ffmpegDownload');
      };
      const stopProgressPolling = () => {
        if (progressTimer) clearInterval(progressTimer);
        progressTimer = null;
        latestProgress = null;
      };
      const pollProgress = () => fetch('/api/ffmpeg/download/status', { cache: 'no-store' })
        .then((res) => res.json())
        .then((status) => {
          if (!status || btn.dataset.busy !== '1') return;
          latestProgress = status;
          updateText();
          setReadiness(pillId, 'pending', status.stage === 'download' ? progressText() : guideT('guide.ffmpegDownloading'));
        })
        .catch(() => {});
      ffmpegButtonTextUpdaters.push(updateText);
      updateText();
      btn.addEventListener('click', () => {
        btn.dataset.busy = '1';
        btn.disabled = true;
        latestProgress = null;
        updateText();
        setReadiness(pillId, 'pending', guideT('guide.ffmpegDownloading'));
        pollProgress();
        progressTimer = setInterval(pollProgress, 500);
        PinAuth.fetchWithPin('/api/ffmpeg/download', { method: 'POST' })
          .then((res) => res.json())
          .then((data) => {
            if (!data.ok) throw new Error(data.reason ? (window.I18n?.translate(data.reason) || data.reason) : guideT('guide.downloadFailed'));
            stopProgressPolling();
            delete btn.dataset.busy;
            btn.disabled = false;
            updateText();
            refreshReadiness();
          })
          .catch((err) => {
            stopProgressPolling();
            delete btn.dataset.busy;
            btn.disabled = false;
            updateText();
            setReadiness(pillId, false, guideT('guide.ffmpegDownloadFailed'));
            if (typeof ErrorHandler !== 'undefined') ErrorHandler.showToast(guideT('guide.ffmpegDownloadFailedWithError', { error: err.message }));
          });
      });
    }
    wireFfmpegDownloadButton(document.getElementById('guide-ffmpeg-download'), 'guide-check-ffmpeg');
    wireFfmpegDownloadButton(document.getElementById('ffmpeg-download-btn'), 'ffmpeg-status');

    // ─── AI 伴奏製作（實驗性）：對使用者只有一個完整元件，不再分開顯示
    // Python/WebGPU。真正的備援順序由 server 協調器負責。 ───
    (function wireAiSeparationDownload() {
      const statusEl = document.getElementById('ai-separation-status');
      const btn = document.getElementById('ai-separation-download-btn');
      if (!statusEl || !btn) return;

      function render(status) {
        const installing = window.AiSeparation.installingText?.(status);
        statusEl.textContent = installing || guideT(status.available ? 'aiInstall.stageDone' : 'aiInstall.notInstalled');
        btn.hidden = status.available && !status.active;
        btn.disabled = false;
        btn.textContent = guideT(status.active ? 'aiInstall.viewProgress' : 'aiInstall.downloadComponents');
      }

      function refresh() {
        window.AiSeparation.getBundleStatus().then(render)
          .catch(() => { statusEl.textContent = guideT('aiInstall.checkFailed'); });
      }

      window.AiSeparation.subscribeInstall?.(render);
      btn.addEventListener('click', async () => {
        await window.AiSeparation.openProgress();
        refresh();
      });

      document.addEventListener('view:change', (event) => {
        if (event.detail?.view === 'general') refresh();
      });
      refresh();
    })();

    // ─── 雙路音訊路由（實驗性）：docs/AI-SEPARATION-PLAN.md §14 路線 A ───
    // 裝置清單只在使用者按「重新整理」時才列舉（比照本機字體「瀏覽系統字體」的「使用者
    // 主動觸發」模式，不做 ondevicechange 即時熱插拔監聽，這輪範圍刻意縮小）。
    (function wireDualAudioRouting() {
      const card = document.getElementById('dual-audio-card');
      if (!card) return;
      const refreshBtn = document.getElementById('dual-audio-refresh-devices');
      const warningEl = document.getElementById('dual-audio-device-warning');
      const streamSel = document.getElementById('dual-audio-stream-device');
      const headphoneSel = document.getElementById('dual-audio-headphone-device');
      const toggle = document.getElementById('dual-audio-mode-toggle');
      const offsetSlider = document.getElementById('dual-audio-sync-offset');
      const offsetVal = document.getElementById('dual-audio-sync-offset-val');
      const headphoneVolumeSlider = document.getElementById('dual-audio-headphone-volume');
      const headphoneVolumeVal = document.getElementById('dual-audio-headphone-volume-val');
      const streamVolumeSlider = document.getElementById('dual-audio-stream-volume');
      const streamVolumeVal = document.getElementById('dual-audio-stream-volume-val');

      // 還原上次選過的偏移／開關／音量狀態（裝置下拉選單的還原值要等 populateDevices() 建好
      // 選項後才套得上，見下面 fillSelect 的 savedId 參數）。
      const initialState = (typeof AppShared.getDualAudioState === 'function') ? AppShared.getDualAudioState() : null;
      if (initialState) {
        toggle.checked = initialState.enabled === true;
        // An already-enabled route can be turned off without first listing devices.
        toggle.disabled = !toggle.checked;
        offsetSlider.value = initialState.syncOffsetMs;
        offsetVal.textContent = `${initialState.syncOffsetMs}ms`;
        const hpPct = Math.round((initialState.headphoneVolume ?? 1) * 100);
        const streamPct = Math.round((initialState.streamVolume ?? 1) * 100);
        headphoneVolumeSlider.value = hpPct;
        headphoneVolumeVal.textContent = `${hpPct}%`;
        streamVolumeSlider.value = streamPct;
        streamVolumeVal.textContent = `${streamPct}%`;
      }

      // 過濾 default/communications 這兩個「別名」，避免同一顆實體裝置在清單裡重複出現
      // （比照 docs §14 D2 的判斷邏輯）。
      function dedupedOutputDevices(devices) {
        return devices.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
      }

      function fillSelect(sel, devices, savedId) {
        sel.replaceChildren();
        const entry = (value, label) => {
          const option = document.createElement('option');
          option.value = value;
          if (!value) option.setAttribute?.('data-i18n', 'dualAudio.chooseOutput');
          else option.setAttribute?.('data-i18n-skip', '');
          option.textContent = label;
          sel.appendChild(option);
        };
        entry('', window.I18n.t('dualAudio.chooseOutput'));
        for (const device of devices) entry(device.deviceId, device.label || device.deviceId);
        sel.value = devices.some((device) => device.deviceId === savedId) ? savedId : '';
      }

      let enoughOutputs = null;
      let manualDeviceRefreshStarted = false;
      let pendingOutputLists = 0;
      let outputListConfirmed = false;
      let lastMicPromptError = '';
      if (typeof AppShared === 'object' && AppShared) {
        AppShared.getDualAudioUiDiagnostics = () => ({ lastMicPromptError });
      }
      function syncOutputToggle(enabled) {
        toggle.checked = enabled;
        // 拔掉任一路時，仍顯示實際狀態並讓使用者關閉；只有開啟需要兩個裝置。
        toggle.disabled = enoughOutputs !== true && enabled !== true;
        syncClickTestBtn();
      }

      async function populateDevices({ silent = false } = {}) {
        // A late startup permission check or enumeration must not take over an explicit refresh.
        if (!silent) manualDeviceRefreshStarted = true;
        const ownsRefreshUi = () => !silent || !manualDeviceRefreshStarted;
        if (!ownsRefreshUi()) return;
        pendingOutputLists++;
        outputListConfirmed = false;
        refreshBtn.disabled = true;
        refreshBtn.setAttribute?.('data-i18n', 'dualAudio.detecting');
        refreshBtn.textContent = window.I18n.t('dualAudio.detecting');
        try {
          // 裝置 label 要先取得任一個媒體權限才拿得到；用完立刻停止，不留下常駐的麥克風佔用。
          if (!silent) try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((t) => t.stop());
            lastMicPromptError = '';
          } catch (e) {
            /* 使用者拒絕權限：裝置清單可能沒有 label，仍繼續嘗試列舉 */
            lastMicPromptError = (e && typeof e.name === 'string' && e.name.trim()) ? e.name.trim().slice(0, 64) : 'Error';
          }
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!ownsRefreshUi()) return;
          const outputs = dedupedOutputDevices(all);
          AppShared.rememberAudioOutputLabels?.(outputs);
          const st = (typeof AppShared.getDualAudioState === 'function') ? AppShared.getDualAudioState() : {};
          fillSelect(streamSel, outputs, st.streamDeviceId);
          fillSelect(headphoneSel, outputs, st.headphoneDeviceId);
          outputListConfirmed = true;
          enoughOutputs = outputs.length >= 2;
          warningEl.hidden = enoughOutputs;
          [streamSel, headphoneSel].forEach((el) => { el.disabled = !enoughOutputs; });
          syncOutputToggle(st.enabled ?? toggle.checked);
          // 開頁面時的安靜自動列舉（見下方 Permissions API 那段）不彈 toast——只有使用者
          // 自己按「重新整理」才需要這個確認回饋，安靜載入跳出來反而像沒來由的通知。
          if (!silent) AppShared.showToast(`已偵測到 ${outputs.length} 個獨立音訊輸出裝置`, enoughOutputs ? 'success' : 'info');
        } catch (e) {
          outputListConfirmed = false;
          if (!silent) AppShared.showToast(`無法列舉音訊裝置：${e.message}`, 'error');
        } finally {
          pendingOutputLists--;
          if (ownsRefreshUi()) {
            refreshBtn.disabled = false;
            refreshBtn.setAttribute?.('data-i18n', 'dualAudio.refreshDevices');
            refreshBtn.textContent = window.I18n.t('dualAudio.refreshDevices');
          }
        }
      }
      refreshBtn.addEventListener('click', () => populateDevices());
      // 麥克風權限是同源永久記住的（Chrome 同意過後不會再跳提示）；已經同意過的話，
      // 開頁面就安靜列一次裝置，開關/下拉選單才不會每次重整頁面都要先手動按一次才能用。
      // 沒有 Permissions API 或還沒同意過就跳過，維持原本「使用者主動觸發」行為，
      // 絕不主動彈出授權請求本身。
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'microphone' }).then((status) => {
          if (status.state === 'granted') populateDevices({ silent: true });
        }).catch(() => { /* 瀏覽器不支援這個查詢，安靜跳過 */ });
      }

      async function pushDevices(change) {
        if (typeof AppShared.setDualAudioDevices === 'function') {
          const accepted = await AppShared.setDualAudioDevices(change);
          if (accepted === false) {
            const saved = AppShared.getDualAudioState();
            streamSel.value = saved.streamDeviceId;
            headphoneSel.value = saved.headphoneDeviceId;
          }
        }
      }
      // 沒列舉到的另一路會暫時顯示空白，不能因此清掉記住的裝置。
      streamSel.addEventListener('change', () => pushDevices({ streamDeviceId: streamSel.value }));
      headphoneSel.addEventListener('change', () => pushDevices({ headphoneDeviceId: headphoneSel.value }));

      toggle.addEventListener('change', async () => {
        if (toggle.checked && window.ElitesandShell && outputListConfirmed && pendingOutputLists === 0) {
          const saved = AppShared.getDualAudioState?.();
          const id = headphoneSel.value;
          if (saved?.enabled === false && id && id === streamSel.value
            && id === saved.headphoneDeviceId && id === saved.streamDeviceId) {
            syncOutputToggle(false);
            const name = headphoneSel.selectedOptions?.[0]?.textContent || window.I18n.t('dualAudio.issueUnnamed');
            AppShared.showToast(window.I18n.t('dualAudio.issue.same', { name }), 'warning');
            return;
          }
        }
        if (typeof AppShared.setDualAudioMode === 'function') await AppShared.setDualAudioMode(toggle.checked);
        syncOutputToggle(AppShared.getDualAudioState?.()?.enabled ?? toggle.checked);
      });

      offsetSlider.addEventListener('input', async () => {
        const ms = parseInt(offsetSlider.value, 10) || 0;
        offsetVal.textContent = `${ms}ms`;
        if (typeof AppShared.setDualAudioSyncOffset === 'function'
          && await AppShared.setDualAudioSyncOffset(ms) === false) {
          offsetSlider.value = AppShared.getDualAudioState().syncOffsetMs;
          offsetVal.textContent = `${offsetSlider.value}ms`;
        }
      });

      // 本地監聽／對外各自的音量：疊加在主音量之上，互不影響（這就是「調大聲、OBS
      // 端也跟著大聲」問題的解法——兩路各自一顆，設定一次很少再動）。
      headphoneVolumeSlider.addEventListener('input', () => {
        const pct = parseInt(headphoneVolumeSlider.value, 10) || 0;
        headphoneVolumeVal.textContent = `${pct}%`;
        if (typeof AppShared.setDualAudioHeadphoneVolume === 'function') AppShared.setDualAudioHeadphoneVolume(pct / 100);
      });
      streamVolumeSlider.addEventListener('input', () => {
        const pct = parseInt(streamVolumeSlider.value, 10) || 0;
        streamVolumeVal.textContent = `${pct}%`;
        if (typeof AppShared.setDualAudioStreamVolume === 'function') AppShared.setDualAudioStreamVolume(pct / 100);
      });

      // ─── 點擊對時測試（test7）───
      const clickTestBtn = document.getElementById('dual-audio-click-test');
      const clickTestStatus = document.getElementById('dual-audio-click-status');
      function syncClickTestBtn() {
        if (!clickTestBtn) return;
        const running = typeof AppShared.isDualAudioClickTestRunning === 'function' && AppShared.isDualAudioClickTestRunning();
        const key = running ? 'dualAudio.clickTestStop' : 'dualAudio.clickTestStart';
        clickTestBtn.dataset.i18n = key;
        clickTestBtn.textContent = window.I18n ? window.I18n.t(key) : (running ? '停止對時測試' : '開始對時測試');
        // 只有開始測試需要雙路；測試中即使裝置變少，也要能單獨停止嗒聲。
        clickTestBtn.disabled = !running && (!toggle.checked || enoughOutputs === false);
      }
      if (clickTestBtn) {
        window.addEventListener('dual-audio:click-test-stopped', syncClickTestBtn);
        const stopAndSyncClickTest = () => {
          if (AppShared.isDualAudioClickTestRunning?.()) AppShared.stopDualAudioClickTest?.();
          syncClickTestBtn();
        };
        card.addEventListener('settings-slim:card-hidden', stopAndSyncClickTest);
        card.addEventListener('toggle', () => { if (!card.open) stopAndSyncClickTest(); });
        clickTestBtn.addEventListener('click', () => {
          const running = typeof AppShared.isDualAudioClickTestRunning === 'function' && AppShared.isDualAudioClickTestRunning();
          if (running) {
            if (typeof AppShared.stopDualAudioClickTest === 'function') AppShared.stopDualAudioClickTest();
          } else if (typeof AppShared.startDualAudioClickTest === 'function') {
            const ok = AppShared.startDualAudioClickTest();
            if (!ok) {
              if (!window.ElitesandShell) {
                AppShared.showToast('請先開啟「雙路音訊路由」並播放一首歌，讓路由生效後再測試', 'info');
              } else {
                const selected = AppShared.getDualAudioState?.() || {};
                const physical = (id) => Boolean(id && id !== 'default' && id !== 'communications');
                const hasTwo = physical(selected.headphoneDeviceId) && physical(selected.streamDeviceId)
                  && selected.headphoneDeviceId !== selected.streamDeviceId;
                const key = hasTwo ? 'dualAudio.clickTestWaitForOutputs' : 'dualAudio.clickTestChooseOutputs';
                const message = window.I18n.t(key);
                // Keep the reason visible beside the button and announce it without moving focus.
                if (clickTestStatus) {
                  clickTestStatus.dataset.i18n = key;
                  clickTestStatus.textContent = message;
                } else AppShared.showToast(message, 'info');
              }
            } else if (clickTestStatus) {
              delete clickTestStatus.dataset.i18n;
              clickTestStatus.textContent = '';
            }
          }
          syncClickTestBtn();
        });
        document.addEventListener('view:change', (e) => {
          if (e.detail && e.detail.view !== 'general') stopAndSyncClickTest();
        });
        syncClickTestBtn();
      }
    })();

    // 兩顆下載按鈕（新手教學／連線與系統）共用同一組文字更新函式；換語言時要一起重畫。
    function updateFfmpegButtonText() {
      ffmpegButtonTextUpdaters.forEach((fn) => fn());
    }
    // 教學檢查清單的字是 JS 寫進去的；就算面板收著也要重畫，
    // 否則換語言後再打開會看到上一個語言的殘留。
    window.addEventListener('i18n:change', () => {
      updateGuideRoute();
      updateChecklist();
      refreshReadiness();
      updateFfmpegButtonText();
    });
    refreshReadiness();

    let guideCompleted = false;
    let guidePostponed = false;
    try {
      guideCompleted = localStorage.getItem(GUIDE_KEY) === '1' || localStorage.getItem(LEGACY_GUIDE_KEY) === '1';
      guidePostponed = localStorage.getItem(GUIDE_POSTPONED_KEY) === '1';
      if (guideCompleted) localStorage.setItem(GUIDE_KEY, '1');
    } catch (e) { /* 靜默 */ }
    updateChecklist();
    if (SocketClient.connected()) {
      // 導覽較晚載入，補註冊會收到 state:sync 和 client:counts，
      // 不必再用 state:request 取一次相同的完整播放清單。
      SocketClient.send('client:type', 'controller');
    }
    // v3 起首次體驗改由介面高亮導覽負責；舊版完整教學保留為查詢手冊。
    // 若互動導覽模組未載入，才安全退回原本的阻斷式教學。
    if (window.OnboardingTour) {
      window.OnboardingTour.maybeShowWelcome({
        legacyCompleted: guideCompleted,
        legacyPostponed: guidePostponed,
      });
    } else if (!guideCompleted && !guidePostponed) {
      firstRunRequired = true;
      if (closeBtn) closeBtn.hidden = true;
      if (hint) hint.hidden = true;
      openHelp();
    }
  }
})();
