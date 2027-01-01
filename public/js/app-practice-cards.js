/* 練唱收藏卡（原生直播控台）：
   - 練唱右側「收藏」分頁維護輕量設定；點入口切至「練唱 › 收藏卡冊」子分頁。
   - 卡片 3D 繪圖與聲音引擎（/vendor/practice-cards/card-engine.js）只在切入卡冊或揭卡時按需載入。
   - 設定與藏品一律以伺服器為真實來源（鐵則 4）；立繪讀寫走 PinAuth.fetchWithPin（鐵則 16）。 */
(function () {
  'use strict';

  const ui = (id) => document.getElementById('pc-' + id);
  if (!ui('enabled') || typeof SocketClient === 'undefined') return;

  const t = (key, vars) => (window.I18n ? window.I18n.t('practice.cards.' + key, vars) : key);
  const notify = (msg, type = 'error') => {
    const text = typeof msg === 'string' ? msg : (msg?.message || t('failed'));
    window.AppShared?.showToast(text, type);
  };

  let settings = null;
  let fullState = null;
  const pages = ['packs', 'collection', 'catalog', 'history', 'profiles', 'artpool', 'demo', 'layout', 'shows'];
  let activePage = 'collection';
  let firstAlbumVisit = true;
  let returnFocus = null;
  let listChanged = false;
  let nextPack = null;
  let viewActive = false;
  let theatreOpen = false;
  let theatreRecord = null;
  let theatreDrawFn = null;
  let holdTimer = 0;
  let generation = 0;
  let pendingEarned = null;
  let summaryId = 0;
  let stateId = 0;
  let confirmedStateId = 0;
  let enginePromise = null;

  // 各頁籤介面狀態
  const filters = {
    collection: 'all', catalog: 'all', grade: '', best: false, trial: 'LR',
    search: '', song: '', order: 'time',
  };
  let editingProfileId = null;
  let editingPoolPortrait = false;
  let profileEditor = null;
  let profilePreviewDesign = 4;

  // 試抽表單狀態（完整調整表單，保留切頁不遺失）
  const inheritedDemoArt = new WeakMap();
  const demoState = {
    // null means the built-in suggestion. Even identical text typed by the
    // user must stay literal when the panel changes language.
    song: null,
    singer: null,
    key: '+2',
    score: 97.4,
    stats: null,
    designIdx: 4,
    pool: 'all',
    customArt: null,
    backSide: false,
    initializedSinger: false,
    stockCount: new Map(),
    simCount: 0,
  };
  const demoSong = () => demoState.song ?? t('sampleSong');
  const demoSinger = () => demoState.singer ?? t('singer');

  // ─── RPC 與 HTTP 立繪存取 ───
  function rpc(action, payload = {}) {
    return new Promise((resolve, reject) => {
      SocketClient.sendWithCallback('practice-card:' + action, payload, (reply, transport) => {
        if (reply?.ok) resolve(reply.data);
        else if (action === 'project-report' && reply?.error === '目前為緊急隱藏。若要投影戰報，請先解除隱藏，再按一次投影。')
          reject(new Error(t('report.emergencyHidden')));
        else {
          const error = new Error(reply?.error || t('failed'));
          if (action === 'issue' && !reply) error.issueTransport = transport?.code;
          reject(error);
        }
      }, { notifyIfDisconnectedAfterSend: true, reportTransportError: false,
        ...(action === 'show-reward' ? { timeoutMs: 30000 } : {}) });
    });
  }

  const PORTRAIT_ENDPOINT = '/api/practice-cards/portrait';
  async function asset(id) {
    const response = await PinAuth.fetchWithPin(PORTRAIT_ENDPOINT + '/' + encodeURIComponent(id));
    if (!response.ok) {
      const error = new Error(t('failed'));
      if (response.status === 404) error.code = 'CARD_ART_NOT_FOUND';
      throw error;
    }
    return response.blob();
  }
  async function upload(file) {
    const response = await PinAuth.fetchWithPin(PORTRAIT_ENDPOINT, {
      method: 'POST', body: file, headers: { 'Content-Type': file.type },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || t('failed'));
    }
    return response.json();
  }

  // ─── 按需載入 3D 卡片引擎 ───
  function ensureEngine() {
    if (window.PracticeCardEngine) return window.PracticeCardEngine.init().then(() => window.PracticeCardEngine);
    if (enginePromise) return enginePromise;
    enginePromise = new Promise((resolve, reject) => {
      if (!document.head) return reject(new Error(t('failed')));
      if (!document.querySelector('link[data-pc-fonts]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/vendor/practice-cards/fonts/fonts.css';
        link.dataset.pcFonts = '1';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = '/vendor/practice-cards/card-engine.js';
      script.onload = () => {
        if (!window.PracticeCardEngine) return reject(new Error(t('failed')));
        window.PracticeCardEngine.init().then(() => resolve(window.PracticeCardEngine), reject);
      };
      script.onerror = () => reject(new Error(t('failed')));
      document.head.appendChild(script);
    }).catch((err) => {
      enginePromise = null;
      throw err;
    });
    return enginePromise;
  }

  // ─── DOM 輔助 ───
  function el(tag, cls = '', ...children) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (cls === 'pc-card-song') node.setAttribute('data-i18n-skip', '');
    node.append(...children.filter((v) => v !== null && v !== undefined && v !== false));
    return node;
  }
  function makeBtn(label, onClick, cls = 'btn btn-sm', gate = null) {
    const b = el('button', cls, label);
    b.type = 'button';
    let working = false;
    const syncDisabled = () => { b.disabled = working || !!gate?.owner; };
    gate?.controls.push(syncDisabled);
    b.addEventListener('click', async () => {
      if (gate && (working || gate.owner)) return;
      working = true;
      syncDisabled();
      try { await onClick(b); }
      catch (err) { notify(err, 'error'); }
      finally { working = false; syncDisabled(); }
    });
    return b;
  }
  function makeSelect(ariaLabel, items, value, onChange) {
    const sel = document.createElement('select');
    sel.className = 'input';
    sel.setAttribute('aria-label', ariaLabel);
    for (const [k, label] of items) sel.add(new Option(label, k));
    sel.value = value;
    if (onChange) sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }
  function makeGradeBadge(engine, gradeId) {
    const g = engine.getMeta().grades.find((x) => x.id === gradeId) || engine.getMeta().grades[0];
    const span = el('span', 'pc-grade', g.id);
    span.style.setProperty('--grade-color', g.color);
    return span;
  }
  function makePackVisual(engine, gradeId) {
    const g = gradeId ? engine.getMeta().grades.find((x) => x.id === gradeId) : null;
    const wrap = el('div', 'pc-pack-visual',
      el('span', '', 'ELITESAND'),
      el('b', '', gradeId || 'E'),
      el('small', '', 'VOICE ARCHIVE'),
    );
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.setProperty('--pack-color', g ? g.color : '#e9b949');
    return wrap;
  }
  const timeFmt = new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const formatTime = (iso) => timeFmt.format(new Date(iso));
  const formatScore = (n) => Number(n).toFixed(1);
  function localTimeInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  // ─── 縮圖懶繪製佇列 ───
  const thumbQueue = new Map();
  let thumbPainting = false;
  const thumbObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const canvas = entry.target;
          if (!entry.isIntersecting) thumbQueue.delete(canvas);
          else if (canvas.isConnected && canvas._paint) thumbQueue.set(canvas, canvas._paint);
        }
        pumpThumbs();
      }, { rootMargin: '160px' })
    : null;

  async function pumpThumbs() {
    if (thumbPainting || !thumbQueue.size) return;
    thumbPainting = true;
    const [canvas, paint] = thumbQueue.entries().next().value;
    thumbQueue.delete(canvas);
    thumbObserver?.unobserve(canvas);
    try {
      if (canvas.isConnected) await paint(canvas);
    } catch (_) {
      if (canvas.isConnected) canvas.replaceWith(el('span', 'pc-no-art', t('viewCard')));
    } finally {
      thumbPainting = false;
      if (thumbQueue.size) requestAnimationFrame(pumpThumbs);
    }
  }
  function stopThumbs() {
    thumbObserver?.disconnect();
    thumbQueue.clear();
  }
  function makeThumbCanvas(paint) {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 336;
    canvas._paint = paint;
    if (thumbObserver) thumbObserver.observe(canvas);
    else paint(canvas).catch(() => {});
    return canvas;
  }

  // ─── 練唱右欄與導覽徽章同步 ───
  const sideFields = {
    enabled: 'enabled', singer: 'singer', profile: 'profileId',
    mode: 'mode', obs: 'obs', hold: 'holdSeconds',
  };

  // Both snapshot readers call this only after their latest reply wins.
  let layoutStateRead = 0, layoutSummaryRead = 0;
  function updateSummaryUI(data, source = 'state') {
    if (source === 'summary') layoutSummaryRead = summaryId;
    else layoutStateRead = stateId;
    settings = data.settings;
    const profileSel = ui('profile');
    if (profileSel) {
      profileSel.replaceChildren(
        new Option(t('default'), ''),
        ...(data.profiles || []).map((p) => {
          const option = new Option(p.name, p.id);
          option.setAttribute('data-i18n-skip', '');
          return option;
        }),
      );
    }
    for (const [name, key] of Object.entries(sideFields)) {
      const input = ui(name);
      if (!input) continue;
      input.disabled = false;
      if (input.type === 'checkbox') input.checked = !!settings[key];
      else if (document.activeElement !== input || input.tagName === 'SELECT') input.value = settings[key] ?? '';
    }
    const dur = ui('duration');
    if (dur) dur.hidden = !settings.obs;

    const packsBtn = ui('packs');
    if (packsBtn) {
      packsBtn.hidden = !data.pending;
      packsBtn.textContent = t('pending', { n: data.pending });
    }

    const navBadge = document.getElementById('practice-cards-nav-badge');
    if (navBadge) {
      navBadge.hidden = !data.pending;
      navBadge.textContent = String(data.pending || 0);
    }

    const tabCount = ui('tab-packs-count');
    if (tabCount) {
      tabCount.hidden = !data.pending;
      tabCount.textContent = String(data.pending || 0);
    }

    const viewEnabled = ui('view-enabled');
    if (viewEnabled) {
      viewEnabled.disabled = false;
      viewEnabled.checked = !!settings.enabled;
    }

    const summaryEl = ui('topbar-summary');
    if (summaryEl) {
      summaryEl.textContent = t('topbarSummary', {
        owned: data.owned || 0,
        pending: data.pending || 0,
      });
    }
  }

  async function refreshSummary() {
    const id = ++summaryId;
    if (!SocketClient.connected()) return;
    const data = await rpc('summary');
    if (id !== summaryId) return;
    updateSummaryUI(data, 'summary');
  }

  async function refreshFullState(rerender = true) {
    const id = ++stateId;
    if (!SocketClient.connected()) return null;
    const data = await rpc('state');
    if (id !== stateId || !SocketClient.connected()) return null;
    // Cards are immutable once opened. A settings broadcast must not reset the
    // user's search, loaded batches, or focus just to refresh the top bar.
    let recordsChanged = !listChanged && (!fullState || fullState.records.length !== data.records.length ||
      fullState.pending !== data.pending);
    // A same-count reconnect can update fullState without updating the mounted cards.
    if (recordsChanged && fullState && activePage === 'collection' &&
        data.records.length - fullState.records.length === data.pending - fullState.pending) {
      const body = ui('view-body');
      const before = body?.querySelector('.pc-collection-tools')?._openedCards;
      // Bound synchronous comparison to the tested collection size. Retry failed art by redrawing.
      if (before?.length && before.length <= 1200 && !body.querySelector('.pc-no-art')) {
        // These are JSON records. Check all nested metadata without serializing both snapshots.
        function sameSnapshot(a, b) {
          if (a === b) return true;
          if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
          const keys = Object.keys(a);
          if (keys.length !== Object.keys(b).length) return false;
          for (const key of keys) {
            if (!Object.hasOwn(b, key) || !sameSnapshot(a[key], b[key])) return false;
          }
          return true;
        }
        const after = data.records.filter(c => c.opened && c.spec);
        if (before.length === after.length && before.every((c, i) =>
          c.id && c.id === after[i].id && sameSnapshot(c, after[i])
        )) recordsChanged = false;
      }
    }
    listChanged ||= recordsChanged || fullState.canPublish !== data.canPublish ||
      fullState.settings.singer !== data.settings.singer ||
      (activePage === 'packs' && fullState.settings.enabled !== data.settings.enabled);
    fullState = data;
    confirmedStateId = id;
    updateSummaryUI(data);
    if (theatreOpen && nextPack) updateNextPack();
    if (rerender && viewActive && !theatreOpen) {
      if (canRecoverOfflinePage() || (listChanged && ['collection', 'packs', 'catalog', 'history'].includes(activePage))) renderActivePage();
    }
    return data;
  }

  for (const [name, key] of Object.entries(sideFields)) {
    const input = ui(name);
    if (!input) continue;
    input.addEventListener('change', async () => {
      const value = input.type === 'checkbox'
        ? input.checked
        : (input.type === 'number' ? input.valueAsNumber : input.value);
      if (input.type === 'number' && (!Number.isFinite(value) || !input.validity.valid)) {
        input.value = settings[key];
        return;
      }
      try {
        settings = await rpc('update', { [key]: value });
        const viewEnabled = ui('view-enabled');
        if (key === 'enabled' && viewEnabled) viewEnabled.checked = !!settings.enabled;
        if (key === 'obs' && ui('duration')) ui('duration').hidden = !settings.obs;
      } catch (e) {
        notify(e, 'error');
        if (input.type === 'checkbox') input.checked = settings[key];
        else input.value = settings[key];
      }
    });
  }

  const viewEnabledEl = ui('view-enabled');
  viewEnabledEl?.addEventListener('change', async () => {
    const checked = viewEnabledEl.checked;
    try {
      settings = await rpc('update', { enabled: checked });
      if (ui('enabled')) ui('enabled').checked = !!settings.enabled;
    } catch (e) {
      notify(e, 'error');
      viewEnabledEl.checked = !!settings?.enabled;
    }
  });

  // ─── 子分頁與頁籤切換 ───
  function setTabHighlight(page) {
    const tabs = ui('view-tabs');
    if (!tabs) return;
    tabs.toggleAttribute('data-pool-edit', page === 'profiles' && editingPoolPortrait);
    for (const btn of tabs.querySelectorAll('[data-pc-page]')) {
      const on = btn.dataset.pcPage === page;
      btn.tabIndex = on ? 0 : -1;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  async function selectPage(page, { forceState = false } = {}) {
    firstAlbumVisit = false;
    const target = pages.includes(page) ? page : 'collection';
    if (viewActive) {
      const scroller = ui('view-body')?.closest('.content');
      if (scroller) scroller.scrollTop = 0;
    }
    if (target === activePage && !forceState && fullState) return;
    if (activePage === 'collection' && target !== 'collection') cancelPendingCollectionInspect();
    if (target !== activePage && pendingAlbumCard) closeTheatre();
    if (target !== 'layout') stopLayoutTestObs();
    if (target !== 'profiles') editingPoolPortrait = false;
    activePage = target;
    setTabHighlight(activePage);
    if (!viewActive) return;
    await renderActivePage({ forceState });
  }

  function openView(page = 'collection') {
    firstAlbumVisit = false;
    if (viewActive) return selectPage(page).catch(notify);
    activePage = pages.includes(page) ? page : 'collection';
    setTabHighlight(activePage);
    const navBtn = document.querySelector?.('.nav-item[data-nav="practice-cards"]');
    navBtn?.click();
  }

  for (const page of ['packs', 'collection', 'profiles', 'demo', 'layout']) {
    const b = ui(page);
    if (b) b.onclick = () => openView(page);
  }

  ui('view-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pc-page]');
    if (!btn) return;
    selectPage(btn.dataset.pcPage).catch(notify);
  });

  ui('view-tabs')?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll('[data-pc-page]'));
    const current = buttons.indexOf(e.target);
    if (current < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const idx = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
      : (current + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[idx].focus({ preventScroll: true });
    buttons[idx].click();
  });

  // ─── 原生 3D 揭卡／單卡放大檢視舞台 ───
  function theatreRefs() {
    return {
      root: ui('theatre'),
      envCanvas: ui('theatre-env'),
      sparkCanvas: ui('theatre-spark'),
      stage: ui('theatre-stage'),
      mount: ui('theatre-mount'),
      case: ui('theatre-case'),
      score: ui('theatre-score'),
      meter: ui('theatre-meter'),
      seam: ui('theatre-seam'),
      stamp: ui('theatre-stamp'),
      manual: ui('theatre-manual'),
      message: ui('theatre-message'),
      percent: ui('theatre-percent'),
      automatic: ui('theatre-auto'),
      skip: ui('theatre-skip'),
    };
  }

  function updateSoundButton(engine) {
    const b = ui('theatre-sound');
    if (!b) return;
    const on = engine.getSound();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? t('soundOn') : t('soundOff');
  }

  async function manageDrop(id, dashboard = false) {
    const dialog = el('dialog', 'pc-drop');
    const content = el('div', 'pc-drop-content');
    const title = el('h3', '', t(dashboard ? 'drops.manage' : id ? 'drop' : 'shows.account'));
    if (dashboard) dialog.classList.add('pc-drop-manager');
    dialog.setAttribute('aria-label', title.textContent);
    const back = makeBtn(dashboard ? window.I18n.t('common.close') : t('back'), () => dialog.close(), 'btn btn-sm btn-ghost');
    dialog.append(el('div', 'pc-controls-row', title, back), content);
    document.body.appendChild(dialog);
    let timer;
    let authTab, activeCode, requestId = 0;
    function closeBlankTab() {
      if (authTab) authTab.close();
      authTab = null;
    }
    dialog.addEventListener('close', () => { clearTimeout(timer); closeBlankTab(); dialog.remove(); }, { once: true });
    if (!id) dialog.addEventListener('close', () => rpc('show-state').then(acceptShows).catch(notify), { once: true });
    dialog.showModal();
    async function call(action, data = {}) {
      const response = await PinAuth.fetchWithPin('/api/practice-cards/drop/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...data }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(payload.error || t('failed'));
      return payload;
    }
    function renderManager(identity, login, data) {
      const reload = makeBtn(t('drops.refresh'), () => draw());
      const totals = el('div', 'pc-drop-totals');
      for (const [label, used, cap] of [['published',data.published,data.publishLimit],['claimed',data.claimed,data.claimLimit]]) {
        const bar = el('progress');
        bar.max = cap;
        bar.value = used;
        bar.setAttribute('aria-label', t('drops.' + label));
        totals.append(el('div', '', el('div', 'pc-controls-row', t('drops.' + label),
          el('strong', '', used + ' / ' + cap)), bar));
      }
      const controls = el('div', 'pc-controls-row');
      function confirmStop(dropId) {
        const confirm = makeBtn(t(dropId ? 'dropEnd' : 'drops.stop'),
          () => draw(dropId ? 'end' : 'stop', { login, dropId }), 'btn btn-sm btn-danger');
        const cancel = makeBtn(t('cancel'), () => renderManager(identity,login,data));
        content.replaceChildren(el('strong', '', dropId
          ? data.history.find(row => row.id === dropId).song || t('drop') : login),
          el('span', '', t(dropId ? 'drops.endHint' : 'drops.stopHint')),
          el('div', 'pc-controls-row', cancel, confirm));
        cancel.focus();
      }
      controls.append(el('span', 'pc-section-sub', t('drops.reset')),
        data.paused ? makeBtn(t('drops.resume'), () => draw('resume',{ login }), 'btn btn-sm btn-primary')
          : makeBtn(t('drops.stop'), () => confirmStop(), 'btn btn-sm btn-danger'));
      const history = el('div','pc-drop-history');
      for (const row of data.history) {
        const date = new Date(row.created).toLocaleString(undefined, {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const active = row.state === 'active';
        const status = active && row.claimed === row.cap ? 'full' : row.state;
        const end = active ? ' · ' + t('dropUntil') + ' ' + new Date(row.expires).toLocaleTimeString(undefined,
          {hour:'2-digit',minute:'2-digit'}) : '';
        history.append(el('div', 'pc-drop-entry',
          el('div','',el('strong','',row.song || t('drop')),el('div','pc-section-sub',date + ' · ' + t('drops.' + status) + end)),
          el('span','', (row.claimed ?? '—') + ' / ' + row.cap),
          active && makeBtn(t('dropEnd'), () => confirmStop(row.id), 'btn btn-sm btn-ghost')));
      }
      if (!history.childElementCount) history.append(el('p','pc-section-sub',t('drops.empty')));
      const report = makeBtn(t('report.title'), () => window.PracticeCardReport.open(
        { content, login, call, rpc, t, el, makeBtn, localTimeInput, start:data.streamStart,
          back:() => renderManager(identity,login,data) }));
      controls.append(report);
      content.replaceChildren(identity, totals, controls);
      if (data.paused) content.append(el('strong','',t('drops.paused')));
      content.append(el('div','pc-controls-row',el('strong','',t('drops.history')),reload),history);
    }
    async function draw(action = 'status', args) {
      clearTimeout(timer);
      const ticket = ++requestId;
      const polling = action === 'poll';
      if (!polling) content.textContent = t('dropLoading');
      // Browsers need a user gesture for a new tab. Electron opens the final
      // Twitch URL in the system browser via the existing shell allowlist.
      if (action === 'bind' && !window.ElitesandShell) {
        try {
          authTab = window.open('', '_blank');
          if (authTab) authTab.opener = null;
        } catch { closeBlankTab(); }
      }
      try {
        const auth = polling ? await call('bind', { poll: true })
          : await call(['status', 'bind', 'unbind'].includes(action) ? action : 'status');
        if (!dialog.open || ticket !== requestId) return;
        if (!auth.bound) {
          const nodes = [];
          if (auth.code) {
            timer = setTimeout(() => draw('poll'), Math.max(1000, auth.pollAfterMs ?? 5000));
            if (polling && activeCode === auth.code) return;
            // Only the visible user code goes into Twitch's activation URL.
            const link = el('a', 'btn btn-sm btn-ghost', 'twitch.tv/activate');
            link.href = 'https://www.twitch.tv/activate?public=true&device-code=' + encodeURIComponent(auth.code);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            nodes.push(el('strong', '', auth.code), link);
            if (action === 'bind') {
              try {
                if (authTab && !authTab.closed) authTab.location.replace(link.href);
                else window.open(link.href, '_blank', 'noopener,noreferrer');
                authTab = null;
              } catch { /* Keep the link and code usable when pop-ups are blocked. */ }
            }
          }
          activeCode = auth.code;
          nodes.push(makeBtn(t(auth.code ? 'dropPoll' : id ? 'dropBind' : 'shows.link'), () => draw(auth.code ? 'poll' : 'bind'), 'btn btn-primary'));
          if (auth.code) nodes.push(makeBtn(t('cancel'), () => draw('unbind')));
          content.replaceChildren(...nodes);
          return;
        }
        if (polling) content.textContent = t('dropLoading');
        const identity = el('div', 'pc-controls-row', el('strong', '', 'Twitch · ' + auth.login),
          makeBtn(t('dropUnbind'), () => draw('unbind'), 'btn btn-sm btn-ghost'));
        if (dashboard) {
          const command = ['stop','resume','end'].includes(action) ? action : 'history';
          const data = await call(command, args || { login: auth.login });
          if (dialog.open) renderManager(identity, auth.login, data);
          return;
        }
        if (!id) {
          content.replaceChildren(identity);
          return;
        }
        const current = () => dialog.open && ticket === requestId;
        const data = await call(['publish', 'close'].includes(action) ? action : 'lookup', args);
        if (!current()) return;
        content.replaceChildren(identity);
        if (data.state === 'new') {
          const card = await rpc('prepare', { id });
          if (!current()) return;
          const select = makeSelect(t('dropLength'), [5, 15, 30, 60, 1440].map(n => [n, n + ' ' + t('dropMin')]), '15');
          const limit = el('input','input');
          Object.assign(limit, { type:'number', min:1, max:500, step:1, required:true, value:500 });
          limit.style.width = '7em';
          const publish = makeBtn(t('dropStart'), async b => {
            if (!current() || !limit.reportValidity()) return;
            b.textContent = t('dropLoading');
            try {
              const renderer = window.PracticeCardEngine;
              const materials = data.artPool
                ? await window.PracticeArtPool.compose(renderer, data, asset, (n, total) => {
                  if (!current()) return false;
                  b.textContent = t('art.composing', { n, total });
                  return true;
                })
                : await renderer.audienceMaterials(card, data.variants, asset);
              if (current()) await draw('publish', { materials, minutes: Number(select.value), claimLimit: limit.valueAsNumber });
            } catch (err) {
              if (current()) throw err;
            } finally { b.textContent = t('dropStart'); }
          }, 'btn btn-primary');
          content.append(el('strong', '', card.song + ' · ' + card.grade),
            data.artPool && el('span', 'pc-drop-materials', t('art.publishing', { name: data.artPool.name, n: data.artPool.entries.length })),
            el('span', '', t('dropConsent')), el('label', 'pc-controls-row', t('dropLength'), select),
            el('label','pc-controls-row', t('drops.limit'), limit), publish);
        } else if (data.full) {
          content.append(el('strong','',t('drops.full')),makeBtn(t('drops.manage'),()=>{
            dialog.close();
            return manageDrop(null,true);
          }));
        } else if (data.state === 'active') {
          const qr = el('img');
          qr.src = data.qr;
          qr.alt = t('dropQR');
          const link = el('input', 'input');
          link.readOnly = true;
          link.value = data.url;
          link.addEventListener('focus', () => link.select());
          content.append(qr, el('span', '', t('dropUntil') + ' ' + new Date(data.expires).toLocaleString()), link,
            el('div', 'pc-controls-row', makeBtn(t('dropCopy'), async b => {
              link.select();
              await navigator.clipboard.writeText(data.url);
              b.textContent = t('dropCopied');
            }, 'btn btn-sm btn-primary'), makeBtn(t('dropEnd'), () => draw('close'))));
          timer = setTimeout(() => { content.textContent = t('dropDone'); }, Math.max(0, data.expires - Date.now()));
        } else content.append(el('span', '', t('dropDone')));
      } catch (err) {
        if (!dialog.open || ticket !== requestId) return;
        content.textContent = err.message || t('failed');
        if (dashboard || polling || action === 'bind') content.append(makeBtn(t('drops.refresh'), () => draw()));
      } finally {
        if (action === 'bind') closeBlankTab();
      }
    }
    await draw();
  }

  function updateTheatreObsButton() {
    const b = ui('theatre-obs');
    if (!b) return;
    const engine = window.PracticeCardEngine;
    const relaying = !!engine?.isRelaying?.();
    b.hidden = !settings?.obs;
    b.setAttribute('aria-pressed', relaying ? 'true' : 'false');
    b.disabled = !canRelay();
    b.textContent = obsHidden ? t('obsEmergencyHidden') : !SocketClient.connected() ? t('offlineTitle')
      : relaying ? t('stopObsShow') : t('showOnObs');
  }

  // 從載入卡面開始保留主播舞台，包含沒有同步到 OBS 的本機開封。
  let theatreRequest = 0;
  let pendingAlbumCard = false;
  let pendingCollectionInspect = null;
  // An inspection that has not opened yet belongs to the Collection view that started it.
  function cancelPendingCollectionInspect() {
    if (pendingCollectionInspect !== theatreRequest) return;
    pendingCollectionInspect = null;
    theatreRequest++;
    returnFocus = null;
  }
  let obsHidden = false, obsEpoch = 0, hostRelaySession = '';
  function canRelay() { return !obsHidden && SocketClient.connected(); }
  function endLocalRelay() {
    hostRelaySession = ''; // The server already ended this session; don't echo another stop.
    window.PracticeCardEngine?.stopRelay?.();
    updateTheatreObsButton();
  }
  function setObsHidden(hidden) {
    if (obsHidden === hidden) return;
    obsHidden = hidden;
    if (hidden) { obsEpoch++; endLocalRelay(); }
    else updateTheatreObsButton();
  }
  let hostBusy = false;
  function setHostBusy(busy) {
    if (hostBusy === busy) return;
    hostBusy = busy;
    if (SocketClient.connected()) SocketClient.send('practice-card:host-busy', busy);
  }
  function closeTheatre() {
    pendingCollectionInspect = null;
    theatreRequest++;
    pendingAlbumCard = false;
    setHostBusy(false);
    clearTimeout(holdTimer);
    holdTimer = 0;
    const root = ui('theatre');
    if (!theatreOpen) return;
    theatreOpen = false;
    theatreRecord = null;
    theatreDrawFn = null;
    window.PracticeCardEngine?.unmountTheatre();
    if (root) root.hidden = true;
    nextPack = null;
    // Keep existing canvases, pagination and scroll position when inspecting a card.
    // Only the demo shares its live preview renderer with the reveal stage.
    const focus = returnFocus;
    returnFocus = null;
    if (viewActive && (canRecoverOfflinePage() || activePage === 'demo' ||
        (listChanged && ['packs', 'collection', 'catalog', 'history'].includes(activePage)))) {
      renderActivePage().then(() => {
        if (!theatreOpen && viewActive) ui('view-tabs')?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
      }).catch(notify);
    } else if (focus?.isConnected) focus.focus({ preventScroll: true });
  }

  async function openTheatreRecord(record, options = {}) {
    const request = ++theatreRequest, relayEpoch = canRelay() ? obsEpoch : -1;
    pendingCollectionInspect = options.collectionInspect && !theatreOpen ? request : null;
    pendingAlbumCard = options.fromAlbum === true && viewActive && !theatreOpen;
    if (!theatreOpen) returnFocus = document.activeElement;
    clearTimeout(holdTimer);
    setHostBusy(!!options.play);
    try {
      const engine = await ensureEngine();
      if (request !== theatreRequest) return;
      const resolved = typeof record === 'function' ? await record(engine, () => request === theatreRequest) : record;
      if (request !== theatreRequest) return;
      pendingCollectionInspect = null;
      pendingAlbumCard = false; // from here the theatre, not the originating page, owns it
      if (options.afterTake) {
        // Preparing the portrait can outlast a confirmed change to the post-song opening mode.
        if (settings.mode === 'queue') {
          setHostBusy(false);
          notify(t('earned'), 'success');
          return;
        }
        options = { ...options, auto: settings.mode === 'auto' };
      }
      await mountRecord(engine, resolved, options, relayEpoch);
    } catch (err) {
      if (request !== theatreRequest) return;
      closeTheatre();
      throw err;
    }
  }

  async function mountRecord(engine, record, { play = false, auto = false, drawAgain = null, initialBack = false }, relayEpoch) {
    clearTimeout(holdTimer);
    holdTimer = 0;
    engine.unmountPreview();

    const root = ui('theatre');
    if (!root) return closeTheatre();
    nextPack = null;
    updateNextPack();
    theatreRecord = record;
    theatreDrawFn = drawAgain;
    theatreOpen = true;
    root.hidden = false;

    const hint = ui('theatre-hint');
    if (hint) hint.textContent = t('zoomHint');
    const rollBtn = ui('theatre-roll');
    if (rollBtn) rollBtn.hidden = !drawAgain;
    updateSoundButton(engine);

    engine.mountTheatre(theatreRefs(), {
      isObs: false,
      onRelay(message) {
        if (message.kind === 'start') {
          // A slow automatic reveal must not undo a cut. A new manual inspection
          // uses play:false and is allowed after the host explicitly restores.
          if (!canRelay() || (message.play !== false && relayEpoch !== obsEpoch)) { endLocalRelay(); return; }
          hostRelaySession = message.session;
        } else if (message.session !== hostRelaySession) return;
        if (message.kind === 'stop') hostRelaySession = '';
        SocketClient.send('practice-card:relay', message);
      },
      onNotice: (msg) => notify(msg, 'info'),
      onStatus: (text) => { if (ui('theatre-live')) ui('theatre-live').textContent = text; },
      onState: (mode, rec, isBack) => {
        const flipBtn = ui('theatre-flip');
        if (flipBtn) flipBtn.textContent = isBack ? t('viewFront') : t('viewBack');
        updateTheatreObsButton();
        const anchor = ui('theatre-obs');
        let drop = ui('theatre-drop');
        const visible = mode === 'focus' && fullState?.canPublish && rec?.official && !rec.spec.sample;
        if (visible && !drop && anchor) {
          drop = makeBtn(t('drop'), () => manageDrop(theatreRecord.official), 'btn btn-sm btn-ghost');
          drop.id = 'pc-theatre-drop';
          anchor.before(drop);
        }
        if (drop) { drop.hidden = !visible; }
        if (mode === 'focus') ui('theatre-flip')?.focus?.({ preventScroll: true });
        else if (mode === 'opening') ui('theatre-skip')?.focus?.({ preventScroll: true });
      },
      onReveal: (rec) => {
        const holdSec = settings?.holdSeconds ?? 9;
        // Browsing a revealed card locally must not hold the audience queue forever.
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          engine.stopRelay();
          setHostBusy(false);
          updateTheatreObsButton();
        }, holdSec * 1000);
        if (rec?.official && !fullState?.records.find(c => c.id === rec.official)?.opened) {
          const request = theatreRequest;
          rpc('open', { id: rec.official }).then(async () => {
            // The server also broadcasts the change to all connected panels.
            if (!fullState?.records.find(c => c.id === rec.official)?.opened) await refreshFullState(true);
            if (request !== theatreRequest || !theatreOpen || activePage !== 'packs' || !viewActive) return;
            nextPack = { auto, current: rec.official };
            updateNextPack();
          }).catch((e) => notify(e, 'error'));
        }
      },
    });

    const depth = settings?.depth ?? 100;
    await engine.openInTheatre(record, {
      play,
      initialBack,
      auto: play ? (auto ?? settings?.mode === 'auto') : false,
      relayObs: !!(play && settings?.obs && canRelay() && relayEpoch === obsEpoch),
      depth,
    });
    updateTheatreObsButton();
  }

  async function playCardById(id, play = true, auto = false, { collectionInspect = false, fromAlbum = false, afterTake = false } = {}) {
    return openTheatreRecord(async (engine, current) => {
      const card = await rpc('prepare', { id });
      if (fromAlbum && !current()) return; // skip unpacking assets after a confirmed departure
      try {
        return await engine.unpackCard(card, asset);
      } catch (error) {
        // The shared image cache may be loading this art for another view.
        // Add recovery guidance only at the explicit inspection boundary.
        if (!play && card.opened && error?.code === 'CARD_ART_NOT_FOUND') {
          throw new Error(t('missingCardArtwork'));
        }
        throw error;
      }
    }, { play, auto, collectionInspect, fromAlbum, afterTake });
  }

  function updateNextPack() {
    const btn = ui('theatre-next');
    if (!btn) return;
    const waiting = nextPack ? fullState.records.filter(c => !c.opened && c.id !== nextPack.current) : [];
    btn.hidden = !waiting.length;
    ui('theatre-again')?.classList.toggle('btn-primary', btn.hidden);
    if (!btn.hidden) {
      nextPack.id = waiting[waiting.length - 1].id;
      btn.textContent = t('nextPack', { n: waiting.length });
    } else nextPack = null;
  }
  ui('theatre-next')?.addEventListener('click', async (event) => {
    if (!nextPack || !theatreOpen) return;
    const btn = event.currentTarget;
    btn.disabled = true;
    try { await playCardById(nextPack.id, true, nextPack.auto); }
    catch (e) { notify(e); }
    finally { btn.disabled = false; }
  });

  // 舞台按鈕綁定
  ui('theatre-back')?.addEventListener('click', closeTheatre);
  ui('theatre-flip')?.addEventListener('click', () => window.PracticeCardEngine?.flip());
  ui('theatre-skip')?.addEventListener('click', () => window.PracticeCardEngine?.skip());
  ui('theatre-auto')?.addEventListener('click', () => window.PracticeCardEngine?.automaticTear());
  ui('theatre-sound')?.addEventListener('click', () => {
    const engine = window.PracticeCardEngine;
    if (!engine) return;
    engine.setSound(!engine.getSound());
    updateSoundButton(engine);
  });
  ui('theatre-again')?.addEventListener('click', () => {
    if (!theatreRecord) return;
    openTheatreRecord(theatreRecord, { play: true, auto: false, drawAgain: theatreDrawFn }).catch(notify);
  });
  ui('theatre-roll')?.addEventListener('click', () => {
    if (theatreDrawFn) theatreDrawFn();
  });
  ui('theatre-obs')?.addEventListener('click', () => {
    const engine = window.PracticeCardEngine;
    if (!engine || !theatreRecord || !canRelay()) return;
    clearTimeout(holdTimer);
    holdTimer = 0;
    if (engine.isRelaying?.()) engine.stopRelay();
    else engine.startInspectRelay?.(theatreRecord);
    // Explicit OBS presentations have a separate server-owned stage lock.
    setHostBusy(false);
    updateTheatreObsButton();
  });

  document.addEventListener?.('keydown', (e) => {
    if (!theatreOpen || document.querySelector?.('dialog[open]')) return;
    const engine = window.PracticeCardEngine;
    if (!engine) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (ui('theatre')?.dataset.mode === 'opening') engine.skip();
      else closeTheatre();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      engine.nudgeTilt(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      engine.nudgeTilt(1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      engine.nudgeTilt(0);
    }
  });

  // 觀眾秀卡的設定與實際播放時機由伺服器管理。只刷新佇列，保留正在編輯的欄位。
  let updateShows = null;
  const showCount = ui('view-tabs')?.append && el('span', 'pc-tab-count');
  if (showCount) {
    showCount.hidden = true;
    const label = el('span', '', t('navShows'));
    label.dataset.i18n = 'practice.cards.navShows';
    const tab = el('button', '', label, showCount);
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', 'false');
    tab.dataset.pcPage = 'shows';
    ui('view-tabs').classList.add('wrap');
    ui('view-tabs').append(tab);
  }

  // 分群整理頂部分頁：高頻瀏覽／試抽在前，管理與 OBS 設定在後並加視覺分隔（保留所有既有 ID 與鍵盤順序）
  (function groupViewTabs() {
    const tabsEl = ui('view-tabs');
    if (!tabsEl || typeof tabsEl.querySelector !== 'function') return;
    const historyBtn = tabsEl.querySelector('[data-pc-page="history"]');
    const demoBtn = tabsEl.querySelector('[data-pc-page="demo"]');
    if (historyBtn && demoBtn && historyBtn.nextElementSibling !== demoBtn) {
      historyBtn.after(demoBtn);
    }
    const managePages = ['profiles', 'artpool', 'layout', 'shows'];
    let markedStart = false;
    for (const key of managePages) {
      const btn = tabsEl.querySelector(`[data-pc-page="${key}"]`);
      if (!btn) continue;
      btn.dataset.pcGroup = 'manage';
      if (!markedStart) {
        btn.dataset.pcGroupStart = 'manage';
        markedStart = true;
      }
    }
  })();

  function acceptShows(state) {
    if (!state?.settings || !Array.isArray(state.queue)) return;
    if (showCount) {
      showCount.hidden = !state.queue.length;
      showCount.textContent = String(state.queue.length);
    }
    if (viewActive && activePage === 'shows') {
      const waiting = state.reason === 'playing' && state.active?.awaitingObs;
      updateShows?.(waiting ? { ...state, reason: 'awaitingObs' } : state);
    }
  }

  async function renderShowsPage(root, engine, token) {
    const initial = await rpc('show-state');
    if (token !== renderToken || !viewActive) return;
    let snapshot = initial;
    const inputs = new Map();
    function field(key, input) {
      input.name = key;
      return el('label', 'pc-field', el('span', '', t('shows.' + key)), input);
    }
    function track(key, input) {
      inputs.set(key, input);
      input.addEventListener('change', async () => {
        if (!input.reportValidity()) {
          input.value = snapshot.settings[key];
          return;
        }
        const value = input.type === 'checkbox' ? input.checked
          : input.type === 'number' ? input.valueAsNumber : input.value.trim();
        const patch = { [key]: value };
        if (key === 'trigger' && value !== 'chat') patch.subOnly = false;
        input.disabled = true;
        try { acceptShows(await rpc('show-update', patch)); }
        catch (err) { notify(err); }
        finally {
          input.disabled = false;
          if (input.isConnected) syncFields(key);
        }
      });
      return input;
    }
    function toggle(key) {
      const check = el('input');
      check.type = 'checkbox';
      check.name = key;
      return el('label', 'pc-enable-toggle', el('span', 'switch', track(key, check), el('span', 'track')),
        t('shows.' + key));
    }
    function select(key, values) {
      const items = values.map(v => [v, key === 'minGrade' ? (v === 'N' ? t('allGrades') : v) : t('shows.' + v)]);
      return field(key, track(key, makeSelect(t('shows.' + key), items, snapshot.settings[key])));
    }
    function numeric(key, min, max) {
      const input = el('input', 'input');
      Object.assign(input, { type: 'number', min, max, required: true });
      return field(key, track(key, input));
    }
    const chatCommand = el('input', 'input');
    Object.assign(chatCommand, { type: 'text', autocomplete: 'off', spellcheck: false });
    chatCommand.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        chatCommand.blur();
      }
    });
    const example = el('p', 'pc-section-sub');
    example.id = 'pc-show-command-example';
    example.setAttribute('aria-live', 'polite');
    chatCommand.setAttribute('aria-describedby', example.id);
    const chat = el('div', 'pc-shows-points', field('chatCommand', track('chatCommand', chatCommand)), example);
    const rewardTitle = el('input', 'input');
    Object.assign(rewardTitle, { type: 'text', maxLength: 45, required: true, pattern: '.*\\S.*' });
    const cost = el('input', 'input');
    Object.assign(cost, { type: 'number', min: 1, max: 1000000, required: true, value: '100' });
    function syncReward() {
      rewardTitle.value = snapshot.settings.rewardTitle;
      cost.value = snapshot.settings.rewardCost ?? 100;
    }
    const createReward = makeBtn(t('shows.create'), async () => {
      if (!rewardTitle.reportValidity() || !cost.reportValidity()) return;
      const title = rewardTitle.value.trim();
      const amount = cost.valueAsNumber;
      rewardTitle.disabled = cost.disabled = true;
      try {
        const result = await rpc('show-reward', { title, cost: amount });
        if (result?.unconfirmed) notify(t('shows.createdUnconfirmed', { count: result.unconfirmed }), 'warning');
        else notify(t('shows.created'), 'success');
        acceptShows(await rpc('show-state'));
      } finally { rewardTitle.disabled = cost.disabled = false; }
    });
    const points = el('div', 'pc-shows-points',
      field('rewardTitle', rewardTitle),
      el('p', 'pc-section-sub', t('shows.pointsHint')),
      el('div', 'pc-field-grid-2', field('cost', cost), createReward));
    const subscribers = toggle('subOnly');
    const options = el('div', 'pc-profile-form-card',
      el('div', 'pc-field-grid-2', select('trigger', ['chat', 'points', 'both']),
        select('minGrade', ['N','R','SR','SSR','UR','LR'])),
      chat, points, subscribers, toggle('confirm'), toggle('once'),
      el('div', 'pc-field-grid-2', numeric('personalSeconds', 0, 3600), numeric('globalSeconds', 0, 600)),
      el('div', 'pc-field-grid-2', numeric('maxQueue', 1, 20), select('mode', ['light','normal','grand'])),
      toggle('sound'),
      el('div', 'pc-controls-row pc-shows-layout', el('span', 'pc-section-sub', t('shows.position')),
        makeBtn(t('navLayout'), () => selectPage('layout', { forceState: true }))));
    const help = el('p', 'pc-section-sub');
    help.setAttribute('role', 'status');
    const why = el('span', 'pc-record-badge');
    why.setAttribute('role', 'status');
    const account = makeBtn('', () => manageDrop(null), 'btn btn-sm btn-ghost');
    const header = el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('div', 'pc-controls-row', el('h3', 'pc-section-title', t('navShows')), why),
        help),
      el('div', 'pc-controls-row', account, toggle('enabled')));
    const action = (name, id) => rpc('show-action', { action: name, id }).then(acceptShows);
    const pause = makeBtn('', () => action(snapshot.paused ? 'resume' : 'pause'));
    const clear = makeBtn(t('shows.clear'), () => action('clear'), 'btn btn-sm btn-ghost');
    const title = el('h3', 'pc-section-title');
    const list = el('div', 'pc-shows-list');
    const queue = el('div', 'pc-history-list',
      el('div', 'pc-shows-toolbar', title, el('div', 'pc-controls-row', pause, clear)), list);

    function row(item, position) {
      const buttons = el('div', 'pc-controls-row');
      if (position === 0) buttons.append(makeBtn(t('shows.stop'), () => action('stop', item.id)));
      else {
        if (!item.approved) buttons.append(makeBtn(t('shows.approve'), () => action('approve', item.id), 'btn btn-sm btn-primary'));
        buttons.append(makeBtn(t('shows.remove'), () => action('remove', item.id), 'btn btn-sm btn-ghost'));
      }
      return el('div', 'pc-shows-item',
        position ? el('span', 'pc-summary-stat', String(position)) : el('span', 'pc-record-badge', t(item.awaitingObs ? 'shows.awaitingObs' : 'shows.playing')),
        el('div', 'pc-history-title', el('bdi', 'pc-card-song', item.displayName),
          el('div', 'pc-card-row', makeGradeBadge(engine, item.grade), el('bdi', 'pc-section-sub', item.song))), buttons);
    }
    function syncFields(force) {
      const suggested = snapshot.defaultChatCommand || t('shows.defaultCommand');
      const command = snapshot.settings.chatCommand || suggested;
      chatCommand.placeholder = suggested;
      for (const [key, input] of inputs) {
        if (key !== force && document.activeElement === input && (input.type === 'number' || key === 'chatCommand')) continue;
        if (input.type === 'checkbox') input.checked = snapshot.settings[key];
        else if (key === 'chatCommand') input.value = command;
        else input.value = snapshot.settings[key];
      }
      example.textContent = t('shows.commandExample', { command }) +
        (snapshot.customChatCommand ? ' ' + t('shows.commandReset', { command: suggested }) : '');
      chat.hidden = snapshot.settings.trigger === 'points';
      points.hidden = snapshot.settings.trigger === 'chat';
      subscribers.hidden = !points.hidden;
    }
    let queueKey;
    updateShows = next => {
      const changed = JSON.stringify(snapshot.settings) !== JSON.stringify(next.settings);
      const rewardChanged = snapshot.settings.rewardTitle !== next.settings.rewardTitle
        || snapshot.settings.rewardCost !== next.settings.rewardCost;
      snapshot = next;
      if (rewardChanged || queueKey === undefined) syncReward();
      if (changed || queueKey === undefined) syncFields();
      why.textContent = t('shows.' + (next.recovered && next.paused ? 'recovered' : next.reason));
      const hint = t(next.paused && next.loadTimedOut ? 'shows.loadTimedOut' : 'shows.hint');
      if (help.textContent !== hint) help.textContent = hint;
      account.textContent = t(next.bound ? 'shows.account' : 'shows.link');
      pause.textContent = t(next.paused ? 'shows.resume' : 'shows.pause');
      title.textContent = t('shows.queue') + ' · ' + next.queue.length + ' / ' + next.settings.maxQueue;
      clear.hidden = !next.queue.length;
      const key = JSON.stringify([next.active, next.queue]);
      if (key === queueKey) return;
      queueKey = key;
      const rows = next.queue.map((item, i) => row(item, i + 1));
      if (next.active) rows.unshift(row(next.active, 0));
      if (!rows.length) rows.push(el('p', 'pc-section-sub pc-shows-empty', t('shows.empty')));
      list.replaceChildren(...rows);
    };
    acceptShows(initial);
    root.replaceChildren(header, el('div', 'pc-shows', queue, options));
  }

  // ─── 原生控台頁籤繪製 ───
  function renderSeriesFilterBar(engine, filterKey, onSelect) {
    const meta = engine.getMeta();
    const groups = [['all', t('allSeries')], ...meta.series.map((s) => [String(s.index), s.title])];
    const bar = el('div', 'pc-series-bar');
    for (const [key, label] of groups) {
      const btn = el('button', 'pc-series-btn', label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', filters[filterKey] === key ? 'true' : 'false');
      btn.addEventListener('click', () => {
        const changed = filters[filterKey] !== key;
        filters[filterKey] = key;
        for (const item of bar.children) item.setAttribute('aria-pressed', item === btn ? 'true' : 'false');
        onSelect(changed);
      });
      bar.appendChild(btn);
    }
    return bar;
  }

  function renderPaginatedGrid(parent, items, buildCell, batchSize = 24) {
    const grid = el('div', 'pc-grid');
    const moreWrap = el('div', 'pc-more-wrap');
    let cursor = 0;
    const moreBtn = makeBtn(t('loadMore'), () => appendBatch(), 'btn btn-sm btn-ghost');
    moreWrap.appendChild(moreBtn);
    function appendBatch() {
      const end = Math.min(items.length, cursor + batchSize);
      while (cursor < end) grid.appendChild(buildCell(items[cursor++]));
      moreWrap.hidden = cursor >= items.length;
    }
    parent.append(grid, moreWrap);
    appendBatch();
  }

  function bestByDesign(cards) {
    const best = new Map();
    for (const c of cards) {
      const key = c.spec.seriesId;
      if (c.score > (best.get(key)?.score ?? -1)) best.set(key, c);
    }
    return best;
  }

  function buildHelpers(engine, state) {
    const meta = engine.getMeta();
    const designs = new Map(meta.catalogue.map((d) => [d.code, d]));
    const opened = state.records.filter((c) => c.opened && c.spec);
    const pending = state.records.filter((c) => !c.opened);
    const topByDesign = bestByDesign(opened);
    const findDesign = (c) => designs.get(c.spec?.seriesId);
    const findTitle = (c) => findDesign(c)?.title || t('cardFallback');
    return { meta, designs, opened, pending, topByDesign, findDesign, findTitle };
  }

  // ① 待開卡包
  function renderPacksPage(root, engine, state, h) {
    const headActions = [
      makeBtn(t('navDemo'), () => selectPage('demo'), 'btn btn-sm btn-ghost'),
      h.pending.length
        ? makeBtn(t('openOldest'), () => playCardById(h.pending[h.pending.length - 1].id, true, false, { fromAlbum: true }), 'btn btn-sm btn-primary')
        : null,
    ];
    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', t('navPacks')),
        el('p', 'pc-section-sub', t('packsSummary', { pending: h.pending.length, owned: h.opened.length })),
      ),
      el('div', 'pc-controls-row', ...headActions),
    ));

    if (!h.pending.length) {
      const visual = el('div', 'pc-empty-pack', makePackVisual(engine, null));
      root.appendChild(el('div', 'pc-empty',
        visual,
        el('h3', '', t('noPacksTitle')),
        el('p', '', state.settings.enabled ? t('noPacksEnabled') : t('noPacksDisabled')),
        el('div', 'pc-controls-row',
          makeBtn(t('goCollection'), () => selectPage('collection'), 'btn btn-sm btn-primary'),
          makeBtn(t('demo'), () => selectPage('demo'), 'btn btn-sm btn-ghost'),
        ),
      ));
      return;
    }

    renderPaginatedGrid(root, h.pending, (c) => {
      const trigger = el('button', 'pc-card-trigger',
        el('div', 'pc-card-media', makePackVisual(engine, c.grade)),
        el('div', 'pc-card-meta',
          el('div', 'pc-card-row', makeGradeBadge(engine, c.grade), el('span', 'pc-card-song', c.song)),
          el('span', 'pc-card-sub', formatScore(c.score) + ' · ' + formatTime(c.createdAt)),
        ),
      );
      trigger.type = 'button';
      trigger.title = t('openManual');
      trigger.addEventListener('click', () => playCardById(c.id, true, false, { fromAlbum: true }).catch(notify));

      const foot = el('div', 'pc-card-foot',
        makeBtn(t('openManual'), () => playCardById(c.id, true, false, { fromAlbum: true }), 'btn btn-sm'),
        makeBtn(t('openAuto'), () => playCardById(c.id, true, true, { fromAlbum: true }), 'btn btn-sm btn-ghost'),
      );
      return el('article', 'pc-card-cell', trigger, foot);
    });
  }

  // ② 我的收藏
  function renderCollectionPage(root, engine, state, h) {
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'input';
    search.value = filters.search;
    search.placeholder = t('searchPlaceholder');
    search.setAttribute('aria-label', t('searchPlaceholder'));

    const gradeSel = makeSelect(t('rarityFilter'), [
      ['', t('allGrades')],
      ...h.meta.grades.map((g) => [g.id, g.id]),
    ], filters.grade, (val) => { filters.grade = val; paintList(); });

    const sortSel = makeSelect(t('sortLabel'), [
      ['time', t('sortNewest')],
      ['score', t('sortScore')],
    ], filters.order, (val) => { filters.order = val; paintList(); });

    const manager = makeBtn(t('drops.manage'), () => manageDrop(null, true));
    const bestBtn = makeBtn(t('bestPerDesign'), () => {
      filters.best = !filters.best;
      bestBtn.setAttribute('aria-pressed', filters.best ? 'true' : 'false');
      bestBtn.classList.toggle('pc-filter-active', filters.best);
      paintList();
    }, 'btn btn-sm btn-ghost' + (filters.best ? ' pc-filter-active' : ''));
    bestBtn.setAttribute('aria-pressed', filters.best ? 'true' : 'false');

    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', t('navCollection')),
        el('p', 'pc-section-sub', t('collectionSummary', {
          owned: h.opened.length, unique: h.topByDesign.size, total: h.meta.catalogue.length,
        })),
      ),
      el('div', 'pc-controls-row', ...(h.opened.length ? [search, gradeSel, sortSel, bestBtn] : []), manager, window.PracticeCardVault?.button()),
    ));

    if (!h.opened.length) {
      root.appendChild(el('div', 'pc-empty',
        el('h3', '', t('noCollectionTitle')),
        el('p', '', h.pending.length ? t('noCollectionHasPacks') : t('noCollectionEmpty')),
        el('div', 'pc-controls-row',
          h.pending.length
            ? makeBtn(t('goPacks'), () => selectPage('packs'), 'btn btn-sm btn-primary')
            : makeBtn(t('demo'), () => selectPage('demo'), 'btn btn-sm btn-primary'),
        ),
      ));
      return;
    }

    const listHost = el('div', 'pc-body');
    // Reselecting the current series should keep any pages already loaded by the user.
    const series = renderSeriesFilterBar(engine, 'collection', (changed) => {
      if (changed) paintList();
    });
    const count = el('span', 'pc-summary-stat');
    count.setAttribute('role', 'status');
    const clear = makeBtn(t('clearFilters'), () => {
      Object.assign(filters, { search: '', grade: '', best: false });
      search.value = gradeSel.value = '';
      bestBtn.setAttribute('aria-pressed', 'false');
      bestBtn.classList.remove('pc-filter-active');
      if (filters.collection === 'all') paintList();
      else series.querySelector('button').click();
      search.focus({ preventScroll: true });
    }, 'btn btn-sm btn-ghost');
    const tools = el('div', 'pc-collection-tools', series, count, clear);
    tools._openedCards = h.opened;
    root.append(tools, listHost);

    // Retain a small set of finished thumbnails only while this page is mounted.
    // Re-sorting or narrowing a search should not recompose the full 3D artwork.
    const thumbs = new Map();
    let searchTimer, paintedSearch;
    function queueSearch(event) {
      clearTimeout(searchTimer);
      if (event.isComposing) return;
      filters.search = search.value;
      // Cancelling composition can restore the visible query or a still-pending one.
      if (filters.search === paintedSearch) return;
      searchTimer = setTimeout(() => { if (search.isConnected) paintList(); }, 130);
    }
    search.addEventListener('input', queueSearch);
    // Chromium can finish with only a composing input before compositionend.
    search.addEventListener('compositionend', queueSearch);

    function paintList() {
      clearTimeout(searchTimer);
      paintedSearch = filters.search;
      stopThumbs();
      listHost.replaceChildren();
      const q = filters.search.trim().toLowerCase();
      let list = h.opened.filter((c) =>
        (!filters.grade || filters.grade === c.grade) &&
        (filters.collection === 'all' || String(h.findDesign(c)?.b) === filters.collection) &&
        (c.song + ' ' + h.findTitle(c)).toLowerCase().includes(q)
      );
      if (filters.best) {
        // Pick the best matching performance, not the best outside this search.
        const best = bestByDesign(list);
        list = list.filter(c => best.get(c.spec.seriesId) === c);
      }
      const filtered = !!(q || filters.grade || filters.best || filters.collection !== 'all');
      count.hidden = clear.hidden = !filtered;
      count.textContent = filtered ? t('results', { n: list.length }) : '';
      if (filters.order === 'score') list.sort((a, b) => b.score - a.score);

      if (!list.length) {
        listHost.appendChild(el('div', 'pc-empty',
          el('h3', '', t('noMatchTitle')),
          el('p', '', t('noMatchHint')),
        ));
        return;
      }

      renderPaginatedGrid(listHost, list, (c) => {
        const canvas = thumbs.get(c.id) || makeThumbCanvas(async (cv) => {
          const rec = await engine.unpackCard(c, asset);
          if (!cv.isConnected) return;
          await engine.renderThumb(cv, rec);
          if (!cv.isConnected) return;
          if (thumbs.size >= 24) thumbs.delete(thumbs.keys().next().value);
          thumbs.set(c.id, cv);
        });
        const trigger = el('button', 'pc-card-trigger',
          el('div', 'pc-card-media', canvas),
          el('div', 'pc-card-meta',
            el('div', 'pc-card-row', makeGradeBadge(engine, c.grade), el('span', 'pc-card-song', c.song)),
            el('span', 'pc-card-sub', h.findTitle(c) + ' · ' + formatScore(c.score)),
            el('span', 'pc-card-sub', formatTime(c.createdAt)),
          ),
        );
        trigger.type = 'button';
        const inspect = () => playCardById(c.id, false, false, { collectionInspect: true, fromAlbum: true });
        trigger.addEventListener('click', () => inspect().catch(notify));

        const foot = el('div', 'pc-card-foot',
          state.canPublish
            ? makeBtn(t('drop'), () => manageDrop(c.id), 'btn btn-sm')
            : makeBtn(t('inspect'), inspect, 'btn btn-sm btn-ghost'),
          makeBtn(t('replay'), () => playCardById(c.id, true, true, { fromAlbum: true }), 'btn btn-sm btn-ghost'),
        );
        return el('article', 'pc-card-cell', trigger, foot);
      });
    }
    paintList();
  }

  // ③ 系列圖鑑
  function renderCatalogPage(root, engine, state, h) {
    const trialSel = makeSelect(t('trialGrade'), h.meta.grades.map((g) => [g.id, t('trialAs', { grade: g.id })]),
      filters.trial, (val) => { filters.trial = val; });

    const pityText = h.topByDesign.size < h.meta.catalogue.length && !h.pending.length && state.dry
      ? ' · ' + t('pityDry', { n: state.dry })
      : '';

    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', t('navCatalog')),
        el('p', 'pc-section-sub', t('catalogSummary', {
          unique: h.topByDesign.size, total: h.meta.catalogue.length,
        }) + pityText),
      ),
      el('div', 'pc-controls-row', trialSel),
    ));

    const listHost = el('div', 'pc-body');
    root.append(renderSeriesFilterBar(engine, 'catalog', paintCatalog), listHost);

    function jumpToDemo(designIdx, gradeId) {
      const idx = h.meta.grades.findIndex((g) => g.id === gradeId);
      const presetScores = [54.45, 68.12, 81.65, 91.35, 97.4, 99.6];
      const sc = presetScores[idx >= 0 ? idx : 5];
      demoState.designIdx = designIdx;
      demoState.pool = 'fixed';
      demoState.score = sc;
      demoState.stats = engine.detailsFromTotal(sc, demoSong());
      selectPage('demo');
    }

    function paintCatalog() {
      stopThumbs();
      listHost.replaceChildren();
      for (const s of h.meta.series) {
        if (filters.catalog !== 'all' && Number(filters.catalog) !== s.index) continue;
        const designsHere = h.meta.catalogue.filter((d) => d.b === s.index);
        const ownedCount = designsHere.filter((d) => h.topByDesign.has(d.code)).length;
        listHost.appendChild(el('div', 'pc-group-head',
          el('h3', '', s.title),
          el('span', '', ownedCount + ' / ' + designsHere.length),
        ));
        const grid = el('div', 'pc-grid pc-grid--catalog');
        for (const d of designsHere) {
          const card = h.topByDesign.get(d.code);
          const canvas = makeThumbCanvas(async (cv) => {
            if (card) {
              const rec = await engine.unpackCard(card, asset);
              await engine.renderThumb(cv, rec);
            } else {
              const rec = engine.buildPreviewRecord({
                designIdx: d.idx, song: d.song || t('sampleSong'), singer: state.settings.singer || d.voice || t('sampleVoice.neon'),
                key: '0', score: 99.6,
              });
              await engine.renderThumb(cv, rec);
            }
          });
          const trigger = el('button', 'pc-card-trigger',
            el('div', 'pc-card-media', canvas),
            el('div', 'pc-card-meta',
              el('span', 'pc-card-song', d.title),
              card
                ? el('div', 'pc-card-row', makeGradeBadge(engine, card.grade), el('span', 'pc-card-sub', formatScore(card.score)))
                : el('span', 'pc-card-sub', t('uncollected')),
            ),
          );
          trigger.type = 'button';
          trigger.title = d.title;
          trigger.addEventListener('click', () => {
            if (card) playCardById(card.id, false, false, { fromAlbum: true }).catch(notify);
            else jumpToDemo(d.idx, filters.trial);
          });
          const foot = el('div', 'pc-card-foot',
            makeBtn(t('tryDesign'), () => jumpToDemo(d.idx, filters.trial), 'btn btn-sm btn-ghost'),
          );
          grid.appendChild(el('article', 'pc-card-cell' + (card ? '' : ' is-locked'), trigger, foot));
        }
        listHost.appendChild(grid);
      }
    }
    paintCatalog();
  }

  // ④ 演唱紀錄
  function renderHistoryPage(root, engine, state, h) {
    const tracks = new Map();
    for (const c of state.records) {
      const k = engine.normalizeSong(c.song);
      if (!tracks.has(k)) tracks.set(k, []);
      tracks.get(k).push(c);
    }
    if (!tracks.has(filters.song)) filters.song = '';
    const songChoices = [
      ['', t('allSongs')],
      ...Array.from(tracks, ([key, list]) => [key, list[0].song + ' · ' + list.length]),
    ];
    const songSel = makeSelect(t('filterSong'), songChoices, filters.song, (val) => {
      filters.song = val;
      paintRows();
    });

    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', t('navHistory')),
        el('p', 'pc-section-sub', t('historySummary', { songs: tracks.size, total: state.records.length })),
      ),
      el('div', 'pc-controls-row', songSel),
    ));

    if (!tracks.size) {
      root.appendChild(el('div', 'pc-empty',
        el('h3', '', t('noHistoryTitle')),
        el('p', '', t('noHistoryHint')),
        makeBtn(t('demo'), () => selectPage('demo'), 'btn btn-sm btn-primary'),
      ));
      return;
    }

    const host = el('div', 'pc-body');
    root.appendChild(host);

    function paintRows() {
      host.replaceChildren();
      const rows = tracks.get(filters.song) || state.records;
      const bestBySong = new Map();
      for (const c of rows) {
        const id = engine.normalizeSong(c.song);
        if (c.score > (bestBySong.get(id)?.score ?? -1)) bestBySong.set(id, c);
      }
      const listEl = el('div', 'pc-history-list');
      const moreWrap = el('div', 'pc-more-wrap');
      let cursor = 0;
      const moreBtn = makeBtn(t('loadMore'), () => appendBatch(), 'btn btn-sm btn-ghost');
      moreWrap.appendChild(moreBtn);

      function appendBatch() {
        const batch = rows.slice(cursor, cursor + 40);
        for (const c of batch) {
          const isBest = bestBySong.get(engine.normalizeSong(c.song)) === c;
          const modeLabel = c.scoreMode === 'strict' ? t('modeStrict') : t('modeRelaxed');
          const metaLine = formatTime(c.createdAt) + ' · ' + modeLabel + ' · Key ' + (c.key || '0');
          const actionBtn = makeBtn(
            c.opened ? t('viewCard') : t('openPack'),
            () => (c.opened ? playCardById(c.id, false, false, { fromAlbum: true }) : playCardById(c.id, true, false, { fromAlbum: true })),
            c.opened ? 'btn btn-sm btn-ghost' : 'btn btn-sm btn-primary',
          );
          listEl.appendChild(el('div', 'pc-history-row',
            el('div', 'pc-history-title', el('span', 'pc-card-song', c.song), el('span', 'pc-card-sub', metaLine)),
            el('div', 'pc-history-score', makeGradeBadge(engine, c.grade), el('span', '', formatScore(c.score))),
            el('span', 'pc-record-badge', isBest ? t('songBest') : ''),
            el('span', 'pc-card-sub', c.opened ? h.findTitle(c) : t('pendingPack')),
            actionBtn,
          ));
        }
        cursor += batch.length;
        moreWrap.hidden = cursor >= rows.length;
      }

      host.append(listEl, moreWrap);
      appendBatch();
    }
    paintRows();
  }

  // ⑤ 形象與卡池
  function autographPad(id, preview) {
    const pad = el('canvas', 'pc-autograph-pad');
    pad.width = 600;
    pad.height = 180;
    pad.setAttribute('aria-label', t('autograph'));
    const ctx = pad.getContext('2d', { willReadFrequently: true });
    ctx.strokeStyle = ctx.fillStyle = '#30231e';
    ctx.lineCap = ctx.lineJoin = 'round';
    const history = [];
    let ink = false, dirty = false, ready = !id, pointer = null, last;
    const undo = el('button', 'btn btn-sm btn-ghost', t('undoStroke'));
    const clear = el('button', 'btn btn-sm btn-ghost', t('clearInk'));
    undo.type = clear.type = 'button';
    const summary = el('summary', '', t('autograph'));
    const panel = el('details', 'pc-autograph', summary, pad,
      el('div', 'pc-controls-row', undo, clear, el('span', 'pc-card-sub', t('inkPublic'))));
    function refresh() {
      undo.disabled = !history.length || pointer !== null;
      clear.disabled = !ink || pointer !== null;
      pad.setAttribute('aria-disabled', String(!ready));
    }
    function remember() {
      if (history.length >= 12) history.shift();
      history.push({ pixels: ctx.getImageData(0, 0, pad.width, pad.height), ink, dirty });
    }
    undo.onclick = () => {
      const prev = history.pop();
      if (!prev) return;
      ctx.putImageData(prev.pixels, 0, 0);
      ink = prev.ink;
      dirty = prev.dirty;
      refresh(); preview();
    };
    clear.onclick = () => {
      remember();
      ctx.clearRect(0, 0, pad.width, pad.height);
      dirty = true; ink = false;
      refresh(); preview();
    };
    function point(e) {
      const box = pad.getBoundingClientRect();
      return { x: (e.clientX - box.left) * pad.width / box.width,
        y: (e.clientY - box.top) * pad.height / box.height,
        width: e.pointerType === 'pen' ? 2.5 + 7 * e.pressure : 5.5 };
    }
    pad.onpointerdown = e => {
      if (!ready || pointer !== null || e.button !== 0) return;
      pad.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      remember();
      last = point(e);
      ctx.beginPath(); ctx.arc(last.x, last.y, last.width / 2, 0, Math.PI * 2); ctx.fill();
      ink = dirty = true;
      refresh();
    };
    pad.onpointermove = e => {
      if (e.pointerId !== pointer) return;
      const samples = e.getCoalescedEvents?.();
      for (const sample of samples?.length ? samples : [e]) {
        const p = point(sample);
        ctx.lineWidth = (last.width + p.width) / 2;
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        last = p;
      }
    };
    pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = e => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      refresh(); preview();
    };
    let recovery, reading = false;
    function offerRecovery() {
      if (!recovery) {
        const label = (node, key) => { node.dataset.i18n = 'practice.cards.' + key; return node; };
        const retry = makeBtn(t('retry'), async () => { if (await readInk() && panel.open && panel.isConnected) preview(); });
        const blank = makeBtn(t('inkStartBlank'), () => {
          if (ready) return;
          // Only a later explicit profile save unlinks the old artwork.
          ready = dirty = true; ink = false;
          ctx.clearRect(0, 0, pad.width, pad.height);
          recovery.hidden = true; refresh(); preview();
        });
        recovery = el('div', 'pc-controls-row',
          label(el('span', 'pc-card-sub', t('inkReadFailed')), 'inkReadFailed'),
          label(retry, 'retry'), label(blank, 'inkStartBlank'));
        panel.append(recovery);
      }
      recovery.hidden = false;
      panel.open = true;
    }
    async function readInk() {
      if (ready || reading) return false;
      reading = true;
      try {
        const bitmap = await createImageBitmap(await asset(id));
        try {
          if (ready) return false; // The operator already chose to start blank.
          ctx.drawImage(bitmap, 0, 0);
        } finally { bitmap.close(); }
        ready = ink = true;
        if (recovery) recovery.hidden = true;
        refresh(); return true;
      } catch (err) {
        if (ready) return false;
        offerRecovery(); if (!panel.isConnected) return false;
        throw err;
      } finally { reading = false; }
    }
    panel.ontoggle = () => { if (panel.open && panel.isConnected) preview(); };
    refresh();
    if (id) readInk().then(loaded => {
      if (loaded && panel.open && panel.isConnected) preview();
    }).catch(err => { if (panel.isConnected) notify(err, 'error'); });
    return {
      panel,
      image: () => ink ? pad : null,
      async save() {
        if (!dirty) return id || null;
        if (!ink) return null;
        const blob = await new Promise(resolve => pad.toBlob(resolve, 'image/png'));
        if (!blob) throw Error(t('failed'));
        return (await upload(blob)).assetId;
      },
    };
  }

  function renderProfilesPage(root, engine, state, h) {
    const list = state.profiles || [];
    const activeId = state.settings.profileId;
    const fromPool = editingPoolPortrait && list.some(p => p.id === editingProfileId);
    const backToPool = async () => {
      if (activePage !== 'profiles') return;
      const id = editingProfileId;
      await selectPage('artpool');
      const target = Array.from(root.querySelectorAll('.pc-art-person button')).find(b => b.dataset.profileId === id);
      target?.scrollIntoView({ block: 'center' });
      target?.focus({ preventScroll: true });
    };
    // Keep one in-memory editor across tabs, including the canvas strokes and
    // unsaved crop. Rebuild if another panel changed the underlying profile.
    const version = () => {
      const { profileId, singer, pool, startAt, endAt } = state.settings;
      return JSON.stringify([list, profileId, singer, pool, startAt, endAt]);
    };
    if (profileEditor && profileEditor.fromPool === fromPool && profileEditor.id === editingProfileId && profileEditor.version === version()) {
      root.append(...profileEditor.nodes);
      profileEditor.resume();
      return;
    }
    profileEditor = null;
    if (editingProfileId === null || (editingProfileId && !list.some(p => p.id === editingProfileId))) {
      editingProfileId = activeId || list[0]?.id || '';
    }
    const existing = list.find((p) => p.id === editingProfileId);
    const baseCrop = { zoom: 1, x: 0, y: 0 };
    const draft = {
      ...baseCrop, name: '', signature: '', ...existing,
      overrides: structuredClone(existing?.overrides || {}),
    };

    const currentProfile = list.find((p) => p.id === activeId);
    const choices = [
      ...list.map((p) => [p.id, p.name + (activeId === p.id ? ' · ' + t('inUse') : '')]),
      ['', t('newProfile')],
    ];
    const chooseSel = makeSelect(t('selectProfile'), choices, existing?.id || '', (id) => {
      editingProfileId = id;
      renderActivePage({ forceState: false });
    });

    const headBtns = fromPool ? [makeBtn(t('art.backToPool'), backToPool, 'btn btn-sm btn-ghost')] : [
      currentProfile ? makeBtn(t('useBuiltIn'), async () => {
        await rpc('update', { profileId: '' });
        editingProfileId = null;
        await refreshFullState(false);
        renderActivePage({ forceState: false });
      }, 'btn btn-sm btn-ghost') : null,
      chooseSel,
      existing ? makeBtn(t('newProfile'), () => {
        editingProfileId = '';
        renderActivePage({ forceState: false });
      }, 'btn btn-sm') : null,
    ];

    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', fromPool ? t('art.edit') + ' · ' + existing.name : t('navProfiles')),
        el('p', 'pc-section-sub', t('currentProfile', { name: currentProfile?.name || t('default') })),
      ),
      el('div', 'pc-controls-row', ...headBtns),
    ));

    // 左欄：預覽與拖曳上傳
    const dropzone = el('div', 'pc-dropzone');
    const designSel = makeSelect(t('previewDesign'),
      h.meta.catalogue.map((d) => [String(d.idx), h.meta.series[d.b].title + ' · ' + d.title]),
      String(profilePreviewDesign),
      (val) => { profilePreviewDesign = Number(val); syncSliders(); schedulePreview(); },
    );

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/webp';
    fileInput.hidden = true;

    let back = false;
    const flipBtn = makeBtn(t('seeBack'), () => showSide(!back), 'btn btn-sm btn-ghost');
    function showSide(value) {
      back = value;
      flipBtn.textContent = t(back ? 'seeFront' : 'seeBack');
      schedulePreview();
    }
    const previewCard = el('div', 'pc-profile-preview-card',
      dropzone, flipBtn,
      el('label', 'pc-field', el('span', '', t('previewDesign')), designSel),
    );

    // 右欄：形象表單
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 32;
    nameInput.value = draft.name;
    nameInput.placeholder = t('profileNamePh');

    const sigInput = document.createElement('input');
    sigInput.type = 'text';
    sigInput.maxLength = 24;
    sigInput.value = draft.signature;
    sigInput.placeholder = t('signaturePh');
    sigInput.oninput = () => showSide(true);
    const autograph = autographPad(draft.autographId, () => showSide(true));

    const statusNote = el('span', 'pc-card-sub', draft.assetId ? t('replaceHint') : t('uploadHint'));
    const uploadBtn = makeBtn(draft.assetId ? t('replaceArt') : t('uploadArt'), () => fileInput.click(), 'btn btn-sm');

    const code = () => h.meta.catalogue[profilePreviewDesign].code;
    const crop = () => draft.overrides[code()] || draft;

    const customCheck = document.createElement('input');
    customCheck.type = 'checkbox';
    const sliders = [
      ['zoom', t('zoom'), 35, 300],
      ['x', t('offsetX'), -150, 150],
      ['y', t('offsetY'), -250, 250],
    ].map(([key, labelText, min, max]) => {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min);
      range.max = String(max);
      const out = document.createElement('output');
      range.addEventListener('input', () => {
        crop()[key] = Number(range.value) / (key === 'zoom' ? 100 : 1);
        syncSliders();
        schedulePreview();
      });
      return { key, range, out, row: el('label', 'pc-slider-row', el('span', '', labelText), range, out) };
    });

    function syncSliders() {
      customCheck.checked = Boolean(draft.overrides[code()]);
      for (const s of sliders) {
        const val = Math.round(crop()[s.key] * (s.key === 'zoom' ? 100 : 1));
        s.range.value = String(val);
        s.out.value = val + (s.key === 'zoom' ? '%' : '');
      }
    }

    customCheck.addEventListener('change', () => {
      if (customCheck.checked) draft.overrides[code()] = { zoom: draft.zoom, x: draft.x, y: draft.y };
      else delete draft.overrides[code()];
      syncSliders();
      schedulePreview();
    });

    const resetBtn = makeBtn(t('resetCrop'), () => {
      Object.assign(crop(), baseCrop);
      syncSliders();
      schedulePreview();
    }, 'btn btn-sm btn-ghost');

    let previewTimer = 0;
    let previewRev = 0;
    function schedulePreview() {
      const rev = ++previewRev;
      clearTimeout(previewTimer);
      if (!draft.assetId && !back) {
        dropzone.replaceChildren(makeBtn(t('dropOrSelectArt'), () => fileInput.click(), 'btn btn-sm btn-ghost'));
        return;
      }
      previewTimer = setTimeout(async () => {
        if (!dropzone.isConnected) return;
        const cv = document.createElement('canvas');
        try {
          const portrait = back ? { autograph: autograph.image() }
            : await engine.resolvePortrait({ ...draft, autographId: null }, code(), asset);
          if (rev !== previewRev) return;
          const rec = engine.buildPreviewRecord({
            designIdx: profilePreviewDesign,
            song: t('sampleSong'),
            singer: state.settings.singer || draft.name || t('sampleVoice.neon'),
            key: '0',
            score: 99.6,
            portrait,
            signature: sigInput.value.trim(),
          });
          await engine.renderThumb(cv, rec, back);
          if (rev === previewRev && dropzone.isConnected) dropzone.replaceChildren(cv);
        } catch (err) {
          if (rev === previewRev) dropzone.replaceChildren(el('span', 'pc-no-art', err.message || t('loadArtFailed')));
        }
      }, 90);
    }

    let uploading = false;
    const ownsEditor = () => profileEditor === editorOwner && editingProfileId === editorOwner.id;
    function setUploading(value) {
      uploading = value;
      saveBtn.disabled = uploadBtn.disabled = value;
      if (saveOnly) saveOnly.disabled = value;
    }
    async function handleFile(file) {
      if (!file || uploading || formCard.inert || !ownsEditor()) return;
      setUploading(true);
      statusNote.textContent = t('readingArt');
      try {
        if (file.size > 15 * 1024 * 1024) throw new Error(t('artTooLarge'));
        await engine.decodePortrait(file);
        if (!ownsEditor()) return;
        const { assetId } = await upload(file);
        if (!ownsEditor()) return;
        draft.assetId = assetId;
        showSide(false);
        if (!nameInput.value.trim()) nameInput.value = file.name.replace(/\.[^.]+$/, '').slice(0, 32);
        statusNote.textContent = file.name;
        uploadBtn.textContent = t('replaceArt');
        syncSliders();
        schedulePreview();
      } catch (err) {
        if (ownsEditor()) {
          statusNote.textContent = err.message || t('loadArtFailed');
          notify(err, 'error');
        }
      } finally {
        setUploading(false);
      }
    }

    fileInput.addEventListener('change', () => { handleFile(fileInput.files[0]); fileInput.value = ''; });
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('is-over'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-over'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-over');
      handleFile(e.dataTransfer.files[0]);
    });

    const saveProfile = async (activate) => {
      if (uploading || formCard.inert || !ownsEditor()) return;
      if (!draft.assetId) throw new Error(t('needArt'));
      if (!nameInput.value.trim()) { nameInput.focus(); throw new Error(t('needProfileName')); }
      formCard.inert = true;
      const owner = profileEditor, view = renderToken;
      const currentForm = () => profileEditor === owner && view === renderToken &&
        viewActive && activePage === 'profiles' && formCard.isConnected;
      let saved;
      try {
        saved = await rpc('save-profile', {
          ...draft, name: nameInput.value.trim(), signature: sigInput.value.trim(),
          autographId: await autograph.save(),
        });
        // Bind this form (never a replacement editor) as soon as its save is acknowledged.
        // A manual retry of activation must update that portrait, not create another one.
        draft.id = saved.id;
        if (activate) {
          try { await rpc('update', { profileId: saved.id }); }
          catch { throw new Error(t('profileActivationUnconfirmed', { name: saved.name })); }
        }
        if (!currentForm()) return;
        try { await refreshFullState(false); }
        catch { throw new Error(t('profileRefreshFailed', { name: saved.name })); }
      } finally { formCard.inert = false; }
      if (!currentForm()) return;
      if (demoState.customArt?.assetId) demoState.customArt = null;
      profileEditor = null;
      editingProfileId = saved.id;
      notify(t(activate ? 'profileSaved' : 'art.profileSaved'), 'success');
      if (fromPool && editingPoolPortrait && editingProfileId === saved.id) return backToPool();
      await renderActivePage({ forceState: false });
    };
    const saveBtn = makeBtn(t(fromPool ? 'art.saveBack' : 'saveAndUse'),
      () => saveProfile(!fromPool), 'btn btn-sm btn-primary');
    const saveOnly = !fromPool && existing?.id !== activeId
      ? makeBtn(t('art.saveOnly'), () => saveProfile(false), 'btn btn-sm') : null;

    const confirmBox = el('div', 'pc-confirm-inline',
      el('span', '', t('removeProfileHint')),
      makeBtn(t('cancel'), () => { confirmBox.hidden = true; }, 'btn btn-sm btn-ghost'),
      makeBtn(t('confirmRemove'), async () => {
        await rpc('remove-profile', { id: existing.id });
        editingProfileId = null;
        await refreshFullState(false);
        notify(t('profileRemoved'), 'success');
        renderActivePage({ forceState: false });
      }, 'btn btn-sm btn-danger'),
    );
    confirmBox.hidden = true;

    const removeBtn = existing ? makeBtn(t('removeProfile'), () => { confirmBox.hidden = false; }, 'btn btn-sm btn-ghost') : null;

    const lockSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    lockSvg.setAttribute('viewBox', '0 0 16 16');
    lockSvg.setAttribute('width', '15');
    lockSvg.setAttribute('height', '15');
    lockSvg.setAttribute('aria-hidden', 'true');
    lockSvg.innerHTML = '<rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/>';

    const formCard = el('div', 'pc-profile-form-card',
      el('div', 'pc-privacy-note', lockSvg, el('span', '', t('privacyNote'))),
      el('div', 'pc-field-grid-2',
        el('label', 'pc-field', el('span', '', t('profileName')), nameInput),
        el('label', 'pc-field', el('span', '', t('signature')), sigInput),
      ),
      autograph.panel,
      el('div', 'pc-controls-row', uploadBtn, fileInput, statusNote),
      el('div', 'pc-controls-row',
        el('label', 'practice-check', customCheck, el('span', '', t('perDesignCrop'))),
        resetBtn,
      ),
      ...sliders.map((s) => s.row),
      el('div', 'pc-controls-row', saveBtn, saveOnly, !fromPool && removeBtn),
      confirmBox,
    );

    root.appendChild(el('div', 'pc-profiles-layout', previewCard, formCard));

    // 下方：發卡系列與期間限定卡片
    const cfg = state.settings;
    const poolGroups = [['all', t('allSeries')], ...h.meta.series.map((s) => [String(s.index), s.title])];
    const poolSel = makeSelect(t('poolSeries'), poolGroups, cfg.pool || 'all', updatePoolUI);
    const startInput = document.createElement('input');
    startInput.type = 'datetime-local';
    startInput.value = localTimeInput(cfg.startAt);
    const endInput = document.createElement('input');
    endInput.type = 'datetime-local';
    endInput.value = localTimeInput(cfg.endAt);
    const poolHint = el('p', 'pc-card-sub', '');
    const poolStatus = el('span', 'pc-card-sub', '');

    function updatePoolUI() {
      const isAll = poolSel.value === 'all';
      startInput.disabled = endInput.disabled = isAll;
      poolHint.textContent = isAll ? t('poolAllHint') : t('poolLimitedHint');
    }
    function describePool(s) {
      const name = poolGroups.find((g) => g[0] === String(s.pool))?.[1] || t('allSeries');
      const hasPeriod = s.startAt || s.endAt;
      let flag = '';
      if (hasPeriod && s.pool !== 'all') {
        if (s.startAt && Date.parse(s.startAt) > Date.now()) flag = ' · ' + t('periodUpcoming');
        else if (s.endAt && Date.parse(s.endAt) <= Date.now()) flag = ' · ' + t('periodEnded');
        else flag = ' · ' + t('periodActive');
      }
      poolStatus.textContent = name + flag;
    }

    const applyPoolBtn = makeBtn(t('applyPool'), async () => {
      if (!startInput.reportValidity() || !endInput.reportValidity()) return;
      const toIso = (f) => (poolSel.value !== 'all' && f.value ? new Date(f.value).toISOString() : '');
      const startAt = toIso(startInput);
      const endAt = toIso(endInput);
      if (startAt && endAt && startAt >= endAt) throw new Error(t('invalidPeriod'));
      const patch = { pool: poolSel.value, startAt, endAt };
      const shownStart = startInput.value, shownEnd = endInput.value;
      await rpc('update', patch);
      let newerDraft = false;
      if (profileEditor?.nodes.includes(poolPanel)) {
        Object.assign(cfg, patch);
        profileEditor.version = version();
        if (viewActive && activePage === 'profiles' && poolPanel.isConnected) {
          describePool(patch);
          newerDraft = poolSel.value !== patch.pool || startInput.value !== shownStart || endInput.value !== shownEnd;
          if (!newerDraft) {
            startInput.value = localTimeInput(startAt);
            endInput.value = localTimeInput(endAt);
          }
        }
      }
      notify(t('poolSaved') + (newerDraft ? ' ' + t('art.draft') : ''), 'success');
    }, 'btn btn-sm btn-primary');

    updatePoolUI();
    describePool(cfg);

    const poolPanel = el('div', 'pc-pool-card',
      el('div', 'pc-controls-row',
        el('h3', 'pc-section-title', t('poolTitle')),
        poolStatus,
      ),
      el('div', 'pc-pool-grid',
        el('label', 'pc-field', el('span', '', t('poolSeries')), poolSel),
        el('label', 'pc-field', el('span', '', t('periodStart')), startInput),
        el('label', 'pc-field', el('span', '', t('periodEnd')), endInput),
        applyPoolBtn,
      ),
      poolHint,
    );
    if (!fromPool) root.appendChild(poolPanel);
    const editorOwner = profileEditor = {
      fromPool,
      id: editingProfileId, version: version(), nodes: Array.from(root.children),
      resume() {
        confirmBox.hidden = true;
        describePool(cfg);
        schedulePreview();
      },
    };

    syncSliders();
    schedulePreview();
  }

  // ⑥ 試抽（完整調整表單＋3D 互動預覽）
  async function renderDemoPage(root, engine, state, h, isCurrent) {
    if (!demoState.stats) demoState.stats = engine.detailsFromTotal(demoState.score, demoSong());
    const activeProfile = (state.profiles || []).find((p) => p.id === state.settings.profileId);
    // Only inherited art follows the equipped profile; a desk-only upload stays the user's choice.
    const profileSource = activeProfile ? JSON.stringify([activeProfile.id, activeProfile.assetId,
      activeProfile.autographId, activeProfile.signature]) : '';
    if (demoState.customArt && inheritedDemoArt.has(demoState.customArt) &&
        inheritedDemoArt.get(demoState.customArt) !== profileSource) demoState.customArt = null;
    if (!demoState.initializedSinger) {
      demoState.singer = state.settings.singer || activeProfile?.name || null;
      demoState.initializedSinger = true;
    }
    if (!demoState.customArt && activeProfile?.assetId) {
      let resolved;
      try {
        // Keep the profile-wide crop as the fallback, not the first design's override.
        resolved = await engine.resolvePortrait({ ...activeProfile, overrides: null }, h.meta.catalogue[demoState.designIdx].code, asset);
      } catch (_) { /* 退回內建立繪 */ }
      // The local portrait can finish after the page that requested it was replaced.
      if (!isCurrent()) return;
      if (resolved) {
        demoState.customArt = { ...resolved, signature: activeProfile.signature, name: activeProfile.name,
          overrides: Object.fromEntries(Object.entries(activeProfile.overrides || {}).map(([code, crop]) => [code, { ...crop }])),
        };
        inheritedDemoArt.set(demoState.customArt, profileSource);
      }
    }

    // 左欄表單元件
    const songInput = document.createElement('input');
    songInput.type = 'text';
    songInput.maxLength = 22;
    songInput.value = demoSong();

    const singerInput = document.createElement('input');
    singerInput.type = 'text';
    singerInput.maxLength = 12;
    singerInput.value = demoSinger();

    const keyItems = [];
    for (let k = -12; k <= 12; k++) {
      const val = k > 0 ? '+' + k : String(k);
      keyItems.push([val, k === 0 ? t('originalKey') : val]);
    }
    const keySel = makeSelect(t('keyLabel'), keyItems, demoState.key);

    const totalInput = document.createElement('input');
    totalInput.type = 'number';
    totalInput.className = 'pc-demo-total-input';
    totalInput.min = '0';
    totalInput.max = '100';
    totalInput.step = '0.01';
    totalInput.value = demoState.score.toFixed(2);
    totalInput.id = 'pc-demo-total-input';

    const rankEl = el('div', 'pc-demo-rank');

    const metersHost = el('div', 'pc-demo-meters');
    const meterInputs = h.meta.detailLabels.map((labelText, i) => {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = '0'; range.max = '100'; range.step = '0.01';
      range.setAttribute('aria-label', labelText);
      const num = document.createElement('input');
      num.type = 'number';
      num.min = '0'; num.max = '100'; num.step = '0.01';
      num.setAttribute('aria-label', labelText);
      metersHost.appendChild(el('label', 'pc-demo-meter-row', el('span', '', labelText), range, num));
      return { range, num, index: i };
    });

    const presetsHost = el('div', 'pc-demo-presets');
    const presetScores = [54.45, 68.12, 81.65, 91.35, 97.4, 99.6];
    const presetBtns = h.meta.grades.map((g, i) => {
      const b = el('button', 'pc-preset-btn', el('span', '', g.id), el('small', '', g.min + '+'));
      b.type = 'button';
      b.title = g.material + ' · ' + g.min + '+';
      b.addEventListener('click', () => {
        demoState.stats = engine.detailsFromTotal(presetScores[i], demoSong());
        syncDemoNumbers();
      });
      presetsHost.appendChild(b);
      return b;
    });

    const poolItems = [
      ['all', t('poolAllRandom')],
      ['fixed', t('poolFixedDesign')],
      ...h.meta.series.map((s) => [String(s.index), s.title + ' · ' + t('poolRandom')]),
    ];
    const poolSel = makeSelect(t('drawPool'), poolItems, demoState.pool, (val) => {
      demoState.pool = val;
      if (!Number.isNaN(Number(val))) {
        const idx = h.meta.catalogue.findIndex((d) => d.b === Number(val));
        if (idx >= 0) { demoState.designIdx = idx; refresh3DPreview(); }
      }
    });

    const artGate = { owner: null, controls: [] };
    const drawBtn = makeBtn(t('simulateDraw'), runSimulatedDraw, 'btn btn-sm btn-primary', artGate);

    const formCard = el('div', 'pc-demo-form-card',
      el('div', 'pc-demo-basics',
        el('label', 'pc-field', el('span', '', t('songLabel')), songInput),
        el('label', 'pc-field', el('span', '', t('singer')), singerInput),
        el('label', 'pc-field', el('span', '', t('keyLabel')), keySel),
      ),
      el('div', 'pc-demo-score-bar',
        el('div', 'pc-demo-score-left', el('label', '', t('simTotal')), totalInput),
        rankEl,
      ),
      metersHost,
      presetsHost,
      el('div', 'pc-demo-draw-row',
        el('label', 'pc-field', el('span', '', t('drawPool')), poolSel),
        drawBtn,
      ),
      el('p', 'pc-card-sub', t('demoNote')),
    );

    // 右欄 3D 預覽舞台
    const leftSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>';
    const rightSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5 7 7-7 7"/></svg>';
    const prevBtn = el('button', 'pc-demo-arrow');
    prevBtn.type = 'button'; prevBtn.innerHTML = leftSvg; prevBtn.setAttribute('aria-label', t('prevDesign'));
    const nextBtn = el('button', 'pc-demo-arrow');
    nextBtn.type = 'button'; nextBtn.innerHTML = rightSvg; nextBtn.setAttribute('aria-label', t('nextDesign'));

    const host3D = el('div', 'pc-demo-host');
    host3D.tabIndex = 0;
    host3D.setAttribute('role', 'button');
    host3D.setAttribute('aria-label', t('previewAria'));
    host3D.title = t('previewAria');

    const viewport = el('div', 'pc-demo-viewport', prevBtn, host3D, nextBtn);

    const captionEl = el('div', 'pc-demo-caption');
    const depthRange = document.createElement('input');
    depthRange.type = 'range';
    depthRange.min = '0'; depthRange.max = '150'; depthRange.step = '5';
    depthRange.value = String(state.settings.depth ?? 100);
    const depthOut = document.createElement('output');
    depthOut.textContent = depthRange.value + '%';
    const depthWrap = el('label', 'pc-demo-depth', el('span', '', t('depth')), depthRange, depthOut);
    depthWrap.hidden = !h.meta.hasWebGL;

    let tempPortraitIntent = 0;
    const artFileInput = document.createElement('input');
    artFileInput.type = 'file';
    artFileInput.accept = 'image/png,image/webp,image/jpeg';
    artFileInput.hidden = true;

    const uploadTempBtn = makeBtn(demoState.customArt ? t('replaceArt') : t('uploadArt'), () => artFileInput.click(), 'btn btn-sm btn-ghost');
    const flipBtn = makeBtn(t('viewBack'), () => engine.flip(), 'btn btn-sm btn-ghost');
    const zoomBtn = makeBtn(t('zoomInspect'), () => openTheatreRecord(buildDemoRecord(false), {
      play: false, initialBack: demoState.backSide, drawAgain: runSimulatedDraw,
    }), 'btn btn-sm btn-ghost', artGate);

    // 臨時立繪裁切面板
    const tempFileLabel = el('span', '', demoState.customArt?.name || '');
    const demoCrop = () => demoState.customArt?.overrides?.[h.meta.catalogue[demoState.designIdx].code] || demoState.customArt;
    const adjustControls = [
      ['zoom', t('zoom'), 35, 300, 100],
      ['x', t('offsetX'), -80, 80, 0],
      ['y', t('offsetY'), -100, 100, 0],
    ].map(([key, labelText, min, max, def]) => {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min); range.max = String(max);
      const scale = key === 'zoom' ? 100 : 1;
      const out = document.createElement('output');
      function syncCrop() {
        const extent = demoState.customArt?.assetId && (key === 'x' ? 150 : key === 'y' ? 250 : 0);
        range.min = String(extent ? -extent : min); range.max = String(extent || max);
        const value = Math.round((demoCrop()?.[key] ?? def / scale) * scale);
        range.value = String(value);
        out.textContent = value + (key === 'zoom' ? '%' : '');
      }
      range.addEventListener('input', () => {
        if (demoCrop()) {
          demoCrop()[key] = Number(range.value) / scale;
          refresh3DPreview(60);
        }
      });
      return { key, range, out, def, syncCrop, row: el('label', 'pc-slider-row', el('span', '', labelText), range, out) };
    });

    const adjustBox = el('div', 'pc-demo-adjust',
      el('div', 'pc-demo-adjust-head',
        tempFileLabel,
        el('div', 'pc-controls-row',
          makeBtn(t('resetCrop'), () => {
            for (const c of adjustControls) {
              c.range.value = String(c.def);
              c.out.textContent = c.def + (c.key === 'zoom' ? '%' : '');
              if (demoCrop()) demoCrop()[c.key] = c.key === 'zoom' ? 1 : 0;
            }
            refresh3DPreview(30);
          }, 'btn btn-sm btn-ghost'),
          makeBtn(t('removeArt'), () => {
            ++tempPortraitIntent;
            demoState.customArt = null;
            adjustBox.hidden = true;
            uploadTempBtn.textContent = t('uploadArt');
            setPendingArt(null);
            refresh3DPreview(30);
          }, 'btn btn-sm btn-ghost'),
        ),
      ),
      ...adjustControls.map((c) => c.row),
    );
    adjustBox.hidden = !demoState.customArt;

    const stageCard = el('div', 'pc-demo-stage-card',
      viewport,
      el('div', 'pc-demo-caption-bar', captionEl, depthWrap),
      el('div', 'pc-demo-actions', uploadTempBtn, artFileInput, flipBtn, zoomBtn),
      adjustBox,
    );

    root.appendChild(el('div', 'pc-demo-layout', formCard, stageCard));

    // 互動邏輯
    function nextDesign(delta) {
      const scope = demoState.pool;
      const available = h.meta.catalogue.map((d) => d.idx).filter((idx) => Number.isNaN(Number(scope)) || h.meta.catalogue[idx].b === Number(scope));
      const pos = available.indexOf(demoState.designIdx);
      return available[(pos + delta + available.length) % available.length];
    }

    function randomDesign() {
      const scope = demoState.pool;
      if (scope === 'fixed') return demoState.designIdx;
      const b = scope === 'all' ? Math.floor(Math.random() * h.meta.series.length) : Number(scope);
      const opts = h.meta.catalogue.filter((d) => d.b === b);
      return opts[Math.floor(Math.random() * opts.length)].idx;
    }

    function buildDemoRecord(forIssue = false, idxOverride = null) {
      const idx = idxOverride ?? demoState.designIdx;
      const d = h.meta.catalogue[idx];
      const score = engine.totalFromDetails(demoState.stats);
      const g = engine.gradeFor(score);
      let edId = h.meta.editions[g.tier].id;
      let number = 0;
      if (forIssue) {
        const songName = demoSong().trim() || t('sampleUntitled');
        const available = h.meta.editions.filter((e) => e.min <= score && (demoState.stockCount.get(engine.poolKey(songName, d.code, e.id)) || 0) < e.cap);
        if (available.length) {
          let r = Math.random() * available.reduce((s, e) => s + e.weight, 0);
          const picked = available.find((e) => (r -= e.weight) < 0) || available[0];
          edId = picked.id;
          const pk = engine.poolKey(songName, d.code, edId);
          number = 1 + (demoState.stockCount.get(pk) || 0);
          demoState.stockCount.set(pk, number);
        }
        demoState.simCount++;
      }
      return engine.buildPreviewRecord({
        designIdx: idx,
        song: demoSong().trim() || t('sampleUntitled'),
        singer: demoSinger().trim() || t('singer'),
        key: demoState.key,
        score,
        stats: demoState.stats,
        portrait: demoState.customArt,
        editionId: edId,
        number,
        sample: true,
        mintId: 'SIM' + String(demoState.simCount + 1).padStart(5, '0'),
      });
    }

    function runSimulatedDraw() {
      if (artGate.owner) return;
      const pickedIdx = randomDesign();
      demoState.designIdx = pickedIdx;
      const rec = buildDemoRecord(true, pickedIdx);
      openTheatreRecord(rec, { play: true, auto: false, drawAgain: runSimulatedDraw }).catch(notify);
    }

    let previewDebounce = 0;
    function refresh3DPreview(delay = 0) {
      clearTimeout(previewDebounce);
      for (const c of adjustControls) c.syncCrop();
      const d = h.meta.catalogue[demoState.designIdx];
      captionEl.replaceChildren(el('small', '', h.meta.series[d.b].title), el('span', '', d.title));
      previewDebounce = setTimeout(() => {
        if (!host3D.isConnected || theatreOpen) return;
        engine.showPreview(buildDemoRecord(false)).catch((err) => notify(err, 'error'));
      }, delay);
    }

    function syncDemoNumbers(skipEl = null) {
      const total = engine.totalFromDetails(demoState.stats);
      demoState.score = total;
      const g = engine.gradeFor(total);
      if (skipEl !== totalInput) totalInput.value = total.toFixed(2);
      rankEl.replaceChildren(makeGradeBadge(engine, g.id), el('span', '', g.material));
      for (const m of meterInputs) {
        const v = demoState.stats[m.index];
        m.range.value = String(v);
        if (skipEl !== m.num) m.num.value = v.toFixed(2);
      }
      presetBtns.forEach((b, i) => b.setAttribute('aria-pressed', g.tier === i ? 'true' : 'false'));
      refresh3DPreview(100);
    }

    songInput.addEventListener('input', () => { demoState.song = songInput.value; refresh3DPreview(160); });
    singerInput.addEventListener('input', () => { demoState.singer = singerInput.value; refresh3DPreview(160); });
    keySel.addEventListener('change', () => { demoState.key = keySel.value; refresh3DPreview(80); });

    totalInput.addEventListener('input', () => {
      if (totalInput.value === '') return;
      demoState.stats = engine.detailsFromTotal(totalInput.value, demoSong());
      syncDemoNumbers(totalInput);
    });
    totalInput.addEventListener('blur', () => { totalInput.value = demoState.score.toFixed(2); });

    for (const m of meterInputs) {
      const onChange = (src) => {
        if (src.value === '') return;
        demoState.stats[m.index] = engine.normaliseScore(src.value);
        syncDemoNumbers(src);
      };
      m.range.addEventListener('input', () => onChange(m.range));
      m.num.addEventListener('input', () => onChange(m.num));
      m.num.addEventListener('blur', () => syncDemoNumbers());
    }

    prevBtn.addEventListener('click', () => { demoState.designIdx = nextDesign(-1); refresh3DPreview(); });
    nextBtn.addEventListener('click', () => { demoState.designIdx = nextDesign(1); refresh3DPreview(); });

    depthRange.addEventListener('input', () => {
      const n = Number(depthRange.value);
      depthOut.textContent = n + '%';
      engine.setDepth(n);
    });
    depthRange.addEventListener('change', () => {
      rpc('update', { depth: Number(depthRange.value) }).catch((e) => notify(e, 'error'));
    });

    async function loadTempPortrait(file) {
      if (!file) return;
      const intent = ++tempPortraitIntent;
      const stillCurrent = () => intent === tempPortraitIntent && isCurrent();
      try {
        const pic = await engine.decodePortrait(file);
        if (!stillCurrent()) return;
        demoState.customArt = pic;
        tempFileLabel.textContent = pic.name || file.name;
        uploadTempBtn.textContent = t('replaceArt');
        adjustBox.hidden = false;
        for (const c of adjustControls) {
          c.range.value = String(c.def);
          c.out.textContent = c.def + (c.key === 'zoom' ? '%' : '');
        }
        refresh3DPreview(30);
      } catch (err) {
        if (stillCurrent()) notify(err, 'error');
      }
    }

    function setPendingArt(owner) {
      artGate.owner = owner;
      for (const sync of artGate.controls) sync();
    }
    async function selectTempArt(file) {
      if (!file) return;
      // A saved portrait can be relayed to OBS; its temporary replacement is local only.
      // Don't use the previous portrait while the operator's latest choice is decoding.
      const owner = {};
      setPendingArt(owner);
      try { await loadTempPortrait(file); }
      finally {
        if (artGate.owner === owner) setPendingArt(null);
      }
    }
    artFileInput.addEventListener('change', () => { selectTempArt(artFileInput.files[0]); artFileInput.value = ''; });
    viewport.addEventListener('dragover', (e) => { e.preventDefault(); viewport.classList.add('is-over'); });
    viewport.addEventListener('dragleave', () => viewport.classList.remove('is-over'));
    viewport.addEventListener('drop', (e) => {
      e.preventDefault();
      viewport.classList.remove('is-over');
      selectTempArt(e.dataTransfer.files[0]);
    });

    engine.setDepth(state.settings.depth ?? 100);
    engine.mountPreview(host3D, {
      onFlip: (isBack) => {
        demoState.backSide = isBack;
        flipBtn.textContent = isBack ? t('viewFront') : t('viewBack');
      },
    });
    syncDemoNumbers();
  }

  // ⑦ OBS 排版模式（16:9 透明預覽畫布、拖曳／四角縮放、中線／三分線吸附、復原重做、即時 OBS 測試）
  let layoutHistory = null;
  let layoutPreviewMode = 'card'; // 'card' | 'pack'
  let layoutTestSession = '';

  function stopLayoutTestObs(send = true) {
    if (!layoutTestSession) return;
    if (send) SocketClient.send('practice-card:relay', { kind: 'stop', session: layoutTestSession });
    layoutTestSession = '';
    const button = ui('layout-test');
    if (button) button.textContent = t('layoutTestObs');
  }

  function renderLayoutPage(root, engine, state, h) {
    if (!layoutHistory) {
      layoutHistory = window.PreviewLayout?.createHistory
        ? window.PreviewLayout.createHistory(50)
        : {
            entries: [], cursor: 0,
            push(entry) {
              this.entries = [...this.entries.slice(0, this.cursor), entry].slice(-50);
              this.cursor = this.entries.length;
            },
            canUndo() { return this.cursor > 0; },
            canRedo() { return this.cursor < this.entries.length; },
            undo() { return this.canUndo() ? { value: this.entries[--this.cursor].before } : null; },
            redo() { return this.canRedo() ? { value: this.entries[this.cursor++].after } : null; },
          };
    }

    const cur = {
      x: Number.isFinite(state.settings.obsX) ? state.settings.obsX : 0,
      y: Number.isFinite(state.settings.obsY) ? state.settings.obsY : 0,
      scale: Number.isFinite(state.settings.obsScale) ? state.settings.obsScale : 100,
    };
    const clampVal = (v, min, max) => Math.max(min, Math.min(max, v));
    const round1 = (v) => Math.round(v * 10) / 10;
    const samePos = (a, b) => a && b && a.x === b.x && a.y === b.y && a.scale === b.scale;

    let saveTimer = 0;
    function commitToServer(next, immediate = false) {
      Object.assign(state.settings, { obsX: next.x, obsY: next.y, obsScale: next.scale });
      if (settings) Object.assign(settings, { obsX: next.x, obsY: next.y, obsScale: next.scale });
      if (layoutTestSession) {
        SocketClient.send('practice-card:relay', {
          kind: 'layout', session: layoutTestSession, x: next.x, y: next.y, scale: next.scale,
        });
      }
      clearTimeout(saveTimer);
      const send = () => rpc('update', { obsX: next.x, obsY: next.y, obsScale: next.scale }).catch((e) => notify(e, 'error'));
      if (immediate) send();
      else saveTimer = setTimeout(send, 120);
    }

    const readoutEl = el('p', 'pc-section-sub', '');

    function historyButton(label, step) {
      const button = el('button', 'btn btn-sm btn-ghost', t(label));
      button.type = 'button';
      button.addEventListener('click', () => {
        const change = layoutHistory[step]();
        if (!change) return;
        Object.assign(cur, change.value);
        syncVisuals();
        commitToServer(cur, true);
      });
      return button;
    }
    const undoBtn = historyButton('layoutUndo', 'undo');
    const redoBtn = historyButton('layoutRedo', 'redo');

    function rememberPosition(before) {
      layoutHistory.push({ scope: 'practice-card-layout', before, after: { ...cur } });
    }

    const applyPreset = (x, y, scale) => {
      const before = { ...cur };
      cur.x = x; cur.y = y; cur.scale = scale;
      if (!samePos(before, cur)) {
        rememberPosition(before);
      }
      syncVisuals();
      commitToServer(cur, true);
    };

    const leftPreset = makeBtn(t('layoutLeft'), () => applyPreset(-28, 0, 85), 'btn btn-sm btn-ghost');
    const centerPreset = makeBtn(t('layoutCenter'), () => applyPreset(0, 0, 100), 'btn btn-sm btn-ghost');
    const rightPreset = makeBtn(t('layoutRight'), () => applyPreset(28, 0, 85), 'btn btn-sm btn-ghost');
    const resetBtn = makeBtn(t('layoutReset'), () => applyPreset(0, 0, 100), 'btn btn-sm btn-ghost');

    const modeSeg = el('div', 'segmented pc-layout-mode-seg');
    const cardModeBtn = el('button', layoutPreviewMode === 'card' ? 'active' : '', t('layoutModeCard'));
    const packModeBtn = el('button', layoutPreviewMode === 'pack' ? 'active' : '', t('layoutModePack'));
    cardModeBtn.type = packModeBtn.type = 'button';
    modeSeg.append(cardModeBtn, packModeBtn);

    const testObsBtn = makeBtn(layoutTestSession ? t('stopObsShow') : t('layoutTestObs'), async () => {
      if (layoutTestSession) {
        stopLayoutTestObs();
        testObsBtn.textContent = t('layoutTestObs');
        return;
      }
      const sampleRec = engine.buildPreviewRecord({
        designIdx: demoState.designIdx ?? 4,
        song: demoSong().trim() || t('sampleSong'),
        singer: state.settings.singer || t('singer'),
        key: '0',
        score: 98.4,
        sample: true,
      });
      const session = crypto.randomUUID?.() || (Date.now() + '-' + Math.random());
      layoutTestSession = session;
      let result;
      try {
        result = await rpc('layout-test', { session, spec: sampleRec.spec, layout: { ...cur } });
      } catch (err) {
        if (session === layoutTestSession) stopLayoutTestObs(SocketClient.connected());
        throw err;
      }
      if (session !== layoutTestSession) return;
      if (result !== 'sent') {
        stopLayoutTestObs(false);
        if (result === 'offline' || result === 'busy') {
          return notify(t(result === 'offline' ? 'layoutTestOffline' : 'layoutTestBusy'), 'info');
        }
        return notify(t('failed'));
      }
      testObsBtn.textContent = t('stopObsShow');
      notify(t('layoutTestSent'), 'info');
    }, 'btn btn-sm btn-primary');
    testObsBtn.id = 'pc-layout-test';

    root.appendChild(el('div', 'pc-section-head',
      el('div', 'pc-section-title-group',
        el('h3', 'pc-section-title', t('navLayout')),
        readoutEl,
      ),
      el('div', 'pc-controls-row pc-layout-controls', leftPreset, centerPreset, rightPreset, undoBtn, redoBtn, resetBtn, modeSeg, testObsBtn),
    ));

    // 16:9 預覽畫布
    const guideV50 = el('div', 'pc-layout-guide pc-layout-guide--v'); guideV50.style.left = '50%';
    const guideV33 = el('div', 'pc-layout-guide pc-layout-guide--v'); guideV33.style.left = '33.333%';
    const guideV67 = el('div', 'pc-layout-guide pc-layout-guide--v'); guideV67.style.left = '66.667%';
    const guideH50 = el('div', 'pc-layout-guide pc-layout-guide--h'); guideH50.style.top = '50%';
    const guideH33 = el('div', 'pc-layout-guide pc-layout-guide--h'); guideH33.style.top = '33.333%';
    const guideH67 = el('div', 'pc-layout-guide pc-layout-guide--h'); guideH67.style.top = '66.667%';
    const gridEl = el('div', 'pc-layout-grid', guideV50, guideV33, guideV67, guideH50, guideH33, guideH67);
    const hostRef = el('div', 'pc-layout-host-ref', t('layoutHostRef'));

    const innerBox = el('div', 'pc-layout-item-inner');
    const itemTag = el('span', 'pc-layout-item-tag', '');
    const pouchBounds = el('div', 'pc-layout-pouch-bounds');
    const handles = ['nw', 'ne', 'sw', 'se'].map((dir) => {
      const hd = el('div', 'pc-layout-handle pc-layout-handle--' + dir);
      hd.dataset.handle = dir;
      return hd;
    });

    const itemEl = el('div', 'pc-layout-item', pouchBounds, innerBox, itemTag, ...handles);
    const canvasEl = el('div', 'pc-layout-canvas', gridEl, hostRef, itemEl);
    canvasEl.tabIndex = 0;
    canvasEl.setAttribute('aria-label', t('layoutCanvasAria'));

    // 繪製縮圖或卡包進卡片框
    function paintPreviewContent() {
      innerBox.replaceChildren();
      if (layoutPreviewMode === 'pack') {
        innerBox.appendChild(makePackVisual(engine, 'LR'));
      } else {
        const cv = document.createElement('canvas');
        innerBox.appendChild(cv);
        const rec = engine.buildPreviewRecord({
          designIdx: demoState.designIdx ?? 4,
          song: demoSong().trim() || t('sampleSong'),
          singer: state.settings.singer || t('singer'),
          key: '0',
          score: 98.4,
        });
        engine.renderThumb(cv, rec).catch(() => {});
      }
      cardModeBtn.classList.toggle('active', layoutPreviewMode === 'card');
      packModeBtn.classList.toggle('active', layoutPreviewMode === 'pack');
    }
    cardModeBtn.addEventListener('click', () => { layoutPreviewMode = 'card'; paintPreviewContent(); });
    packModeBtn.addEventListener('click', () => { layoutPreviewMode = 'pack'; paintPreviewContent(); });

    // 下方微調滑桿列
    const makeSlider = (key, labelText, min, max, step, suffix) => {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min); range.max = String(max); range.step = String(step);
      const out = document.createElement('output');
      let dragStart = null;
      range.addEventListener('pointerdown', () => { dragStart = { ...cur }; });
      range.addEventListener('input', () => {
        cur[key] = Number(range.value);
        syncVisuals();
        commitToServer(cur, false);
      });
      range.addEventListener('change', () => {
        if (dragStart && !samePos(dragStart, cur)) {
          rememberPosition(dragStart);
        }
        dragStart = null;
        syncVisuals();
        commitToServer(cur, true);
      });
      return { key, range, out, suffix, row: el('label', 'pc-slider-row', el('span', '', labelText), range, out) };
    };

    const sX = makeSlider('x', t('layoutPosX'), -50, 50, 0.1, '%');
    const sY = makeSlider('y', t('layoutPosY'), -50, 50, 0.1, '%');
    const sScale = makeSlider('scale', t('layoutSize'), 40, 140, 1, '%');

    // 底部 OBS 同步開關與停留秒數
    const obsCheck = document.createElement('input');
    obsCheck.type = 'checkbox';
    obsCheck.checked = !!state.settings.obs;
    obsCheck.addEventListener('change', async () => {
      try {
        const updated = await rpc('update', { obs: obsCheck.checked });
        Object.assign(state.settings, updated);
        if (settings) Object.assign(settings, updated);
        if (ui('obs')) ui('obs').checked = !!updated.obs;
        if (ui('duration')) ui('duration').hidden = !updated.obs;
        if (!updated.obs) { stopLayoutTestObs(); testObsBtn.textContent = t('layoutTestObs'); }
      } catch (e) {
        obsCheck.checked = !!state.settings.obs;
        notify(e, 'error');
      }
    });

    const holdInput = document.createElement('input');
    holdInput.type = 'number';
    holdInput.min = '2'; holdInput.max = '60'; holdInput.step = '1';
    holdInput.value = String(state.settings.holdSeconds ?? 9);
    holdInput.addEventListener('change', async () => {
      const val = holdInput.valueAsNumber;
      if (!Number.isFinite(val) || !holdInput.validity.valid) {
        holdInput.value = String(state.settings.holdSeconds ?? 9);
        return;
      }
      try {
        const updated = await rpc('update', { holdSeconds: val });
        Object.assign(state.settings, updated);
        if (settings) Object.assign(settings, updated);
        if (ui('hold')) ui('hold').value = String(updated.holdSeconds);
      } catch (e) {
        holdInput.value = String(state.settings.holdSeconds ?? 9);
        notify(e, 'error');
      }
    });

    function clearGuides() {
      for (const g of [guideV50, guideV33, guideV67, guideH50, guideH33, guideH67]) g.classList.remove('is-active');
    }

    function syncVisuals() {
      canvasEl.style.setProperty('--obs-x', String(cur.x));
      canvasEl.style.setProperty('--obs-y', String(cur.y));
      canvasEl.style.setProperty('--obs-scale', String(cur.scale));
      const xStr = (cur.x > 0 ? '+' : '') + cur.x.toFixed(cur.x % 1 ? 1 : 0) + '%';
      const yStr = (cur.y > 0 ? '+' : '') + cur.y.toFixed(cur.y % 1 ? 1 : 0) + '%';
      sX.range.value = String(cur.x); sX.out.value = xStr;
      sY.range.value = String(cur.y); sY.out.value = yStr;
      sScale.range.value = String(cur.scale); sScale.out.value = cur.scale + '%';
      const pxX = Math.round((cur.x / 100) * 1920);
      const pxY = Math.round((cur.y / 100) * 1080);
      readoutEl.textContent = cur.x === 0 && cur.y === 0 && cur.scale === 100
        ? t('layoutReadoutDefault')
        : `X ${xStr} (${pxX >= 0 ? '+' : ''}${pxX}px) · Y ${yStr} (${pxY >= 0 ? '+' : ''}${pxY}px) · ${cur.scale}%`;
      itemTag.textContent = `${xStr}, ${yStr} · ${cur.scale}%`;
      undoBtn.disabled = !layoutHistory.canUndo();
      redoBtn.disabled = !layoutHistory.canRedo();
      resetBtn.disabled = cur.x === 0 && cur.y === 0 && cur.scale === 100;
    }

    // 拖曳移動與四角等比縮放
    let gesture = null;
    const SNAP_PCT = 1.6;
    const snapLinesX = [
      { target: 0, el: guideV50 },
      { target: -16.7, el: guideV33 },
      { target: 16.7, el: guideV67 },
    ];
    const snapLinesY = [
      { target: 3, el: guideH50 },
      { target: -13.7, el: guideH33 },
      { target: 19.7, el: guideH67 },
    ];

    itemEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      canvasEl.focus({ preventScroll: true });
      const handle = e.target.closest('[data-handle]')?.dataset.handle || null;
      const rect = canvasEl.getBoundingClientRect();
      gesture = {
        id: e.pointerId,
        handle,
        startX: e.clientX,
        startY: e.clientY,
        orig: { ...cur },
        rect,
      };
      itemEl.setPointerCapture?.(e.pointerId);
    });

    itemEl.addEventListener('pointermove', (e) => {
      if (!gesture || e.pointerId !== gesture.id) return;
      clearGuides();
      if (gesture.handle) {
        const dx = e.clientX - gesture.startX;
        const dy = e.clientY - gesture.startY;
        const signX = gesture.handle.includes('w') ? -1 : 1;
        const signY = gesture.handle.includes('n') ? -1 : 1;
        const deltaPx = (dx * signX + dy * signY) * 0.5;
        const baseH = gesture.rect.height * 0.5;
        const nextScale = Math.round(clampVal(gesture.orig.scale + (deltaPx / Math.max(40, baseH)) * 200, 40, 140));
        cur.scale = nextScale;
      } else {
        const dxPct = ((e.clientX - gesture.startX) / Math.max(1, gesture.rect.width)) * 100;
        const dyPct = ((e.clientY - gesture.startY) / Math.max(1, gesture.rect.height)) * 100;
        let nx = clampVal(round1(gesture.orig.x + dxPct), -50, 50);
        let ny = clampVal(round1(gesture.orig.y + dyPct), -50, 50);
        if (!e.altKey) {
          for (const g of snapLinesX) {
            if (Math.abs(nx - g.target) <= SNAP_PCT) { nx = g.target; g.el.classList.add('is-active'); break; }
          }
          for (const g of snapLinesY) {
            if (Math.abs(ny - g.target) <= SNAP_PCT) { ny = g.target; g.el.classList.add('is-active'); break; }
          }
        }
        cur.x = nx;
        cur.y = ny;
      }
      syncVisuals();
      commitToServer(cur, false);
    });

    const endGesture = (e) => {
      if (!gesture || (e.pointerId != null && e.pointerId !== gesture.id)) return;
      const orig = gesture.orig;
      gesture = null;
      clearGuides();
      if (!samePos(orig, cur)) {
        rememberPosition(orig);
        commitToServer(cur, true);
      }
      syncVisuals();
    };
    itemEl.addEventListener('pointerup', endGesture);
    itemEl.addEventListener('pointercancel', endGesture);

    // 鍵盤微調（方向鍵 1%，Shift+方向鍵 5%，Ctrl+Z/Y 復原重做）
    canvasEl.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        (e.shiftKey ? redoBtn : undoBtn).click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoBtn.click();
        return;
      }
      const step = e.shiftKey ? 5 : 1;
      let dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;
      e.preventDefault();
      const orig = { ...cur };
      cur.x = round1(clampVal(cur.x + dx, -50, 50));
      cur.y = round1(clampVal(cur.y + dy, -50, 50));
      if (!samePos(orig, cur)) {
        rememberPosition(orig);
        syncVisuals();
        commitToServer(cur, true);
      }
    });

    root.appendChild(el('div', 'pc-layout-card-panel',
      el('div', 'pc-layout-canvas-wrap', canvasEl),
      el('div', 'pc-layout-sliders', sX.row, sY.row, sScale.row),
      el('div', 'pc-layout-footer-bar',
        el('div', 'pc-controls-row',
          el('label', 'practice-check', obsCheck, el('span', '', t('obs'))),
          el('label', 'pc-layout-hold-inline', el('span', '', t('hold')), holdInput),
        ),
        el('span', 'pc-card-sub', t('layoutHint')),
      ),
    ));

    paintPreviewContent();
    syncVisuals();
    window.ObsLiveBackdrop?.refresh?.();
  }

  let renderToken = 0, offlinePage = null;
  function canRecoverOfflinePage() {
    return offlinePage?.token === renderToken && confirmedStateId > offlinePage.after && SocketClient.connected();
  }
  async function renderActivePage({ forceState = false } = {}) {
    const body = ui('view-body');
    if (!body || !viewActive) return;
    const token = ++renderToken, beforeRead = stateId;
    offlinePage = null;
    updateShows = null;
    stopThumbs();
    window.PracticeCardEngine?.unmountPreview();

    if (!window.PracticeCardEngine || !fullState || forceState) {
      body.replaceChildren(el('div', 'pc-loading', t('loading')));
    }

    try {
      const [engine, reply] = await Promise.all([
        ensureEngine(),
        (!fullState || forceState) ? refreshFullState(false) : Promise.resolve(fullState),
      ]);
      if (token !== renderToken || !viewActive) return;
      // A background refresh may have already superseded this read. Use only a newer confirmed reply.
      const state = reply || (SocketClient.connected() && confirmedStateId > beforeRead ? fullState : null);
      if (!state) {
        offlinePage = { token, after: beforeRead };
        body.replaceChildren(el('div', 'pc-empty', el('h3', '', t('offlineTitle')), el('p', '', t('offlineHint'))));
        return;
      }
      body.replaceChildren();
      const h = buildHelpers(engine, state);
      if (firstAlbumVisit) {
        firstAlbumVisit = false;
        if (h.pending.length) activePage = 'packs';
      }
      setTabHighlight(activePage);
      listChanged = false;
      if (activePage === 'packs') renderPacksPage(body, engine, state, h);
      else if (activePage === 'collection') renderCollectionPage(body, engine, state, h);
      else if (activePage === 'catalog') renderCatalogPage(body, engine, state, h);
      else if (activePage === 'history') renderHistoryPage(body, engine, state, h);
      else if (activePage === 'profiles') renderProfilesPage(body, engine, state, h);
      else if (activePage === 'artpool') window.PracticeArtPool.render(body, engine, state, {
        el, t, makeBtn, makeSelect, localTimeInput, notify, asset, rpc, upload, openTheatreRecord, manageDrop,
        // A hidden album stays connected; starting practice also cancels a pending reveal.
        captureTrial() {
          const request = theatreRequest;
          return () => viewActive && renderToken === token && theatreRequest === request;
        },
        reload: () => renderActivePage({ forceState: true }),
        edit(id) { editingPoolPortrait = true; editingProfileId = id; selectPage('profiles').catch(notify); },
      });
      else if (activePage === 'demo') await renderDemoPage(body, engine, state, h, () => token === renderToken && viewActive);
      else if (activePage === 'layout') renderLayoutPage(body, engine, state, h);
      else if (activePage === 'shows') await renderShowsPage(body, engine, token);
    } catch (err) {
      if (token !== renderToken) return;
      body.replaceChildren(el('div', 'pc-empty',
        el('h3', '', t('failed')),
        el('p', '', err.message || ''),
        makeBtn(t('retry'), () => renderActivePage({ forceState: true }), 'btn btn-sm'),
      ));
    }
  }

  // Only confirm the outcome of an already-sent request. A lookup performs no
  // draw even if the campaign, portrait, song or opening mode has changed.
  const unconfirmedIssues = new Map();
  let receiptConnection = 0;
  function warnIssue(entry) {
    if (!entry.warned) notify(t('issueUnconfirmed'), 'warning');
    entry.warned = true;
  }
  async function checkIssueReceipt(entry) {
    if (unconfirmedIssues.get(entry.eventId) !== entry || entry.checking || !SocketClient.connected()) return;
    entry.checking = true;
    const epoch = receiptConnection, connection = SocketClient.getId?.();
    try {
      if (!connection) { warnIssue(entry); return; }
      const receipt = await rpc('issue-receipt', { eventId: entry.eventId });
      if (unconfirmedIssues.get(entry.eventId) !== entry) return;
      if (epoch !== receiptConnection || connection !== SocketClient.getId?.() || !SocketClient.connected() ||
          receipt?.committed !== true) { warnIssue(entry); return; }
      notify(t('issueRecovered'), 'success');
      refreshSummary().catch(() => {});
    } catch {
      if (unconfirmedIssues.get(entry.eventId) === entry) warnIssue(entry);
    } finally {
      if (unconfirmedIssues.get(entry.eventId) === entry) unconfirmedIssues.delete(entry.eventId);
    }
  }
  function confirmLater(eventId) {
    if (unconfirmedIssues.has(eventId)) return;
    if (unconfirmedIssues.size >= 16) {
      const oldest = unconfirmedIssues.values().next().value;
      unconfirmedIssues.delete(oldest.eventId);
      warnIssue(oldest);
    }
    const entry = { eventId, checking: false, warned: false };
    unconfirmedIssues.set(eventId, entry);
    if (SocketClient.connected()) return checkIssueReceipt(entry);
    warnIssue(entry);
  }

  // ─── 練唱結算發卡（契約維持與既有測試一致）───
  async function issue(take, { trackId, song }) {
    if (!settings?.enabled || !trackId || take.source !== 'mic' || take.scope?.type !== 'full' ||
        !Number.isFinite(take.score) || !Number.isSafeInteger(take.at) || take.at <= 0 ||
        !(take.observedSeconds >= 2 && take.voicedSeconds >= 0.5)) return;
    const attempt = generation;
    const { at, source, score, key, seconds, lines, scoreMode, tech, maxCombo, tiers, mixedContext } = take;
    const eventId = trackId + ':' + at;
    try {
      const { card, reused } = await rpc('issue', {
        eventId, trackId, song,
        result: { source, scope: { type: 'full' }, score, key, seconds, lines, scoreMode, tech, maxCombo, tiers, mixedContext },
      });
      unconfirmedIssues.delete(eventId);
      if (reused) return;
      if (settings.mode === 'queue' || attempt !== generation || theatreOpen) {
        notify(t('earned'), 'success');
      } else {
        const opening = playCardById(card.id, true, settings.mode === 'auto', { afterTake: true });
        // openTheatreRecord assigns its ticket synchronously before preparing the art.
        const ticket = theatreRequest;
        pendingEarned = ticket;
        try { await opening; }
        finally { if (pendingEarned === ticket) pendingEarned = null; }
      }
    } catch (e) {
      if (e.issueTransport === 'TIMEOUT' || e.issueTransport === 'DISCONNECTED_AFTER_SEND') {
        await confirmLater(eventId);
      } else if (e.issueTransport === 'DISCONNECTED') notify(t('issueOfflineUnconfirmed'), 'warning');
      else notify(e, 'error');
    }
  }

  // ─── 視圖切換監聽 ───
  document.addEventListener?.('view:change', (e) => {
    const on = e?.detail?.view === 'practice-cards';
    if (on === viewActive) return;
    viewActive = on;
    if (on) {
      renderActivePage({ forceState: true }).catch(notify);
    } else {
      cancelPendingCollectionInspect();
      if (pendingAlbumCard) closeTheatre();
      stopThumbs();
      stopLayoutTestObs();
      window.PracticeCardEngine?.unmountPreview();
    }
  });

  // ─── 對外 API ───
  window.PracticeCards = {
    rpc, asset, upload, issue, openView,
    close: closeTheatre,
    show: (opts = {}) => {
      if (opts.page === 'play' && opts.id) return playCardById(opts.id, true, !!opts.auto);
      return openView(opts.page || 'collection');
    },
    relay: (message) => SocketClient.send('practice-card:relay', message),
    nativePlaybackStarted() {
      generation++; // An issue acknowledgement can also be in flight before prepare.
      if (!theatreOpen && pendingEarned !== null && pendingEarned === theatreRequest) closeTheatre();
    },
    playbackStarted() { generation++; closeTheatre(); },
  };

  function acceptLayoutChange(event) {
    if (event?.action !== 'update' || !event.layoutV1 || Object.keys(event).length !== 2 ||
        !viewActive || activePage !== 'layout' ||
        !SocketClient.connected() || !fullState?.settings || !settings ||
        layoutStateRead !== stateId || layoutSummaryRead !== summaryId) return false;
    const { x, y, scale } = event.layoutV1;
    if (Object.keys(event.layoutV1).length !== 3 || ![x,y].every(n => Number.isFinite(n) && Math.abs(n) <= 50 && Math.round(n*10)/10 === n) ||
        !Number.isInteger(scale) || scale < 40 || scale > 140) return false;
    // The open editor owns its working position. Update the next mount, not its controls or undo history.
    const delta = { obsX:x, obsY:y, obsScale:scale };
    fullState = { ...fullState, settings:{ ...fullState.settings, ...delta } };
    settings = { ...settings, ...delta };
    return true;
  }

  function sync(event) {
    if (acceptLayoutChange(event)) return;
    if (event?.action === 'restore' && viewActive && !theatreOpen) {
      renderActivePage({ forceState:true }).catch(notify);
      return;
    }
    refreshSummary().catch(notify);
    if (viewActive) refreshFullState(true).catch(notify);
  }

  SocketClient.on('practice-card:changed', sync);
  SocketClient.on('practice-card:layout-ended', session => {
    if (session === layoutTestSession) stopLayoutTestObs(false);
  });
  SocketClient.on('practice-card:shows', acceptShows);
  SocketClient.on('practice-card:relay-ended', session => {
    if (session && session === hostRelaySession) endLocalRelay();
  });
  SocketClient.on('emergency:hide', () => setObsHidden(true));
  SocketClient.on('emergency:show', () => setObsHidden(false));
  SocketClient.on('state:sync', state => {
    if (typeof state?.emergencyHide === 'boolean') setObsHidden(state.emergencyHide);
  });
  SocketClient.on('connection-change', (connected) => {
    receiptConnection++;
    if (connected) {
      updateTheatreObsButton();
      if (hostBusy) SocketClient.send('practice-card:host-busy', true);
      sync();
      for (const entry of unconfirmedIssues.values()) void checkIssueReceipt(entry);
      if (viewActive && activePage === 'shows') {
        if (updateShows) rpc('show-state').then(acceptShows).catch(notify);
        else renderActivePage({ forceState: true }).catch(notify);
      }
    } else {
      obsEpoch++;
      endLocalRelay();
      stopLayoutTestObs(false);
      for (const name of Object.keys(sideFields)) {
        const input = ui(name);
        if (input) input.disabled = true;
      }
      if (viewEnabledEl) viewEnabledEl.disabled = true;
    }
  });

  window.addEventListener('i18n:change', () => {
    profileEditor = null;
    refreshSummary().catch(notify);
    if (viewActive) renderActivePage({ forceState: false }).catch(notify);
  });

  if (SocketClient.connected()) sync();
})();
