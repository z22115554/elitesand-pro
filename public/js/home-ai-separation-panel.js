/* 首頁「AI 伴奏」分頁 —— 把 AI 人聲分離做成本場直播的準備步驟。
 *
 * 純前端：
 *  - 清單資料讀 AppShared.state.playlist（已 enriched 的 separationStatus /
 *    vocalsFile / instrumentalFile），不自己維護 state。
 *  - 即時進度訂閱 window.AiSeparation.subscribe()（既有）。
 *  - 觸發分離走既有路由 POST /api/library/:id/separate 與 …/separate/cancel，
 *    一律用 window.AiSeparation（内含 ensureReady 安裝流程 + PinAuth）。
 *  - 不新增 socket 事件、不觸發整包狀態廣播。
 */
(function () {
  'use strict';

  const panel = document.querySelector('[data-prep-panel="ai"]');
  if (!panel || !window.AppShared || !window.AiSeparation) return;

  const state = AppShared.state;
  const T = (k, v) => (window.I18n ? window.I18n.t(k, v) : k);
  const escapeHtml = (window.SharedUtils && SharedUtils.escapeHtml)
    || ((s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const toast = (msg, type) => (AppShared.showToast ? AppShared.showToast(msg, type) : null);

  const els = {
    engine: panel.querySelector('#home-ai-engine'),
    install: panel.querySelector('#home-ai-install'),
    makeAll: panel.querySelector('#home-ai-make-all'),
    retryFailed: panel.querySelector('#home-ai-retry-failed'),
    openGuide: panel.querySelector('#home-ai-open-guide'),
    list: panel.querySelector('#home-ai-track-list'),
    coverage: panel.querySelector('#home-ai-coverage'),
  };

  const liveByTrack = new Map(); // trackId -> {stage, percent, queuePosition}
  let installed = null;          // null=未知, true/false
  let engineReadFailed = false;
  let webgpuReady = false;
  let queueingAll = false;
  let renderTimer = 0;

  function trackId(track, index) {
    return String(track && track.id != null ? track.id : index);
  }

  function statusOf(track, index) {
    const live = liveByTrack.get(trackId(track, index));
    if (live && live.stage && !['done', 'cancelled', 'error'].includes(live.stage)) return { key: 'working', live };
    if (live && live.stage === 'error') return { key: 'failed' };
    if (track.separationStatus === 'done' || (track.instrumentalFile && track.vocalsFile)) return { key: 'done' };
    if (track.separationStatus === 'processing') return { key: 'working', live: null };
    if (track.separationStatus === 'failed') return { key: 'failed' };
    return { key: 'none' };
  }

  function renderEngine() {
    const installing = window.AiSeparation.installingText?.();
    if (installing) {
      delete els.engine.dataset.i18n;
      els.engine.textContent = installing;
      els.install.hidden = false;
      els.install.dataset.i18n = 'aiInstall.viewProgress';
      els.install.textContent = T('aiInstall.viewProgress');
      return;
    }
    const canRecheck = installed === null && engineReadFailed;
    const engineKey = installed === null
      ? (canRecheck ? 'aiInstall.statusFailed' : 'home.ai.engineChecking')
      : (!installed ? 'home.ai.engineMissing' : webgpuReady ? 'home.ai.engineReadyWebgpu' : 'home.ai.engineReady');
    const actionKey = canRecheck ? 'guide.ffmpegRecheck' : 'aiInstall.downloadComponents';
    els.engine.dataset.i18n = engineKey;
    els.engine.textContent = T(engineKey);
    els.install.dataset.i18n = actionKey;
    els.install.textContent = T(actionKey);
    els.install.hidden = installed !== false && !canRecheck;
  }

  function render() {
    // Progress state is still collected for the live workspace, but a closed
    // disclosure has no rows to paint until the user expands it again.
    if (panel.hidden || (panel.tagName === 'DETAILS' && !panel.open)) return;
    renderEngine();
    const list = Array.isArray(state.playlist) ? state.playlist : [];
    if (!list.length) {
      els.list.innerHTML = `<div class="playlist-empty">${escapeHtml(T('home.ai.empty'))}</div>`;
      els.coverage.textContent = '';
      els.makeAll.disabled = true;
      els.retryFailed.hidden = true;
      return;
    }
    let done = 0; let pending = 0; let failed = 0;
    const frag = document.createDocumentFragment();
    list.forEach((track, index) => {
      const st = statusOf(track, index);
      const missing = track.audioMissing === true;
      if (st.key === 'done') done += 1;
      else if (!missing && st.key === 'failed') { failed += 1; pending += 1; }
      else if (!missing && st.key === 'none') pending += 1;

      const row = document.createElement('div');
      row.className = 'home-ai-row';
      row.dataset.id = trackId(track, index);

      const title = document.createElement('span');
      title.className = 'home-ai-row-title';
      title.textContent = track.title || T('home.ai.untitled');
      title.title = track.title || '';

      const chip = document.createElement('span');
      const needsSource = missing && (st.key === 'none' || st.key === 'failed');
      const chipClass = needsSource ? 'is-failed'
        : { done: 'is-done', working: 'is-working', failed: 'is-failed', none: 'is-none' }[st.key];
      chip.className = `home-ai-chip ${chipClass}`;
      chip.textContent = needsSource
        ? (window.MissingAudio?.statusOf?.(track)?.text || T('home.ai.startSourceMissing'))
        : (st.key === 'working' && st.live)
          ? window.AiSeparation.label(st.live) + (typeof st.live.percent === 'number' ? ` ${st.live.percent}%` : '')
          : T(`home.ai.status.${st.key}`);

      const actions = document.createElement('div');
      actions.className = 'home-ai-row-actions';
      if (!missing && (st.key === 'none' || st.key === 'failed')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm' + (st.key === 'none' ? ' btn-primary' : '');
        b.textContent = T(st.key === 'failed' ? 'home.ai.retry' : 'home.ai.make');
        b.addEventListener('click', () => makeOne(track, index, b));
        actions.appendChild(b);
      } else if (st.key === 'working') {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm btn-ghost';
        b.textContent = '✕';
        b.title = T('aiJob.cancelAction');
        b.setAttribute('aria-label', T('aiJob.cancelAction'));
        b.addEventListener('click', () => cancelOne(track, index, b));
        actions.appendChild(b);
      }

      row.append(title, chip, actions);
      frag.appendChild(row);
    });
    els.list.innerHTML = '';
    els.list.appendChild(frag);
    els.coverage.textContent = T('home.ai.coverage', { done, total: list.length });
    els.makeAll.disabled = queueingAll || pending === 0;
    els.makeAll.textContent = queueingAll ? T('home.ai.queueing') : T('home.ai.makeAll');
    els.retryFailed.hidden = failed === 0;
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 60);
  }

  function acceptEngineStatus(status) {
    if (typeof status?.available !== 'boolean') return false;
    installed = status.available;
    webgpuReady = !!status.webgpuEngineConnected;
    engineReadFailed = false;
    return true;
  }

  async function refreshEngine(options) {
    let status;
    try { status = await window.AiSeparation.getBundleStatus(options); } catch (_) { /* 讀不到不是沒安裝。 */ }
    if (!acceptEngineStatus(status) && installed === null) engineReadFailed = true;
    render();
  }

  async function startSeparateRequest(id) {
    const res = await PinAuth.fetchWithPin(`/api/library/${encodeURIComponent(id)}/separate`, { method: 'POST' });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) {
      // 伺服器回了可解析的明確失敗就是確定沒排入，保留原本的原因；沒有可用回覆才算未確認。
      const definite = !!body && typeof body === 'object' && (body.error || !res.ok);
      const err = new Error(definite ? (body.error || `HTTP ${res.status}`) : 'AI separation start was not confirmed');
      err.code = body?.error; // Keep the batch's existing ALREADY_PROCESSING signal.
      if (definite) err.definite = true;
      if (res.status === 404 && body?.error === '找不到這首歌的音檔') err.startIssue = 'SOURCE_MISSING';
      if (res.status === 409 && body?.error === 'AI_RUNTIME_NOT_READY') err.startIssue = 'RUNTIME_NOT_READY';
      throw err;
    }
    return body;
  }

  async function makeOne(track, index, btn) {
    if (btn && track.audioMissing === true) { render(); return; }
    if (btn) { btn.disabled = true; btn.textContent = T('aiJob.preparing'); }
    let requestStarted = false;
    try {
      if (!await window.AiSeparation.ensureReady() || (btn && track.audioMissing === true)) {
        if (btn) { btn.disabled = false; render(); }
        return;
      }
      requestStarted = true;
      await startSeparateRequest(track.id ?? trackId(track, index));
      installed = true;
      render();
    } catch (err) {
      if (err?.code === 'ALREADY_PROCESSING') { render(); return; }
      const issue = !requestStarted ? 'RUNTIME_NOT_READY' : err?.startIssue;
      if (!issue && err?.definite) {
        toast(T('home.ai.startFailed', { message: err.message }), 'error');
        if (btn) { btn.disabled = false; render(); }
        return;
      }
      if (!issue && statusOf(track, index).key === 'working') { render(); return; }
      const key = issue === 'SOURCE_MISSING' ? 'home.ai.startSourceMissing'
        : issue === 'RUNTIME_NOT_READY' ? 'home.ai.startRuntimeNotReady'
        : 'home.ai.startUnconfirmed';
      console.warn('[HomeAI] ' + (issue ? 'SEPARATION_' + issue : 'SEPARATION_START_UNCONFIRMED'));
      toast(T(key), issue ? 'error' : 'warning');
      if (btn) { btn.disabled = false; render(); }
    }
  }

  async function cancelOne(track, index, btn) {
    if (btn) { btn.disabled = true; btn.textContent = '…'; }
    const ok = await window.AiSeparation.cancel(track.id ?? trackId(track, index));
    if (!ok) {
      toast(T('home.ai.cancelFailed'), 'error');
      render();
    }
    // 成功時 server 廣播 stage:'cancelled'，subscribe 會清狀態並重畫。
  }

  async function queueAll(onlyFailed) {
    if (queueingAll) return;
    const list = Array.isArray(state.playlist) ? state.playlist : [];
    const seen = new Set();
    const targets = list.filter((track, index) => {
      if (track.audioMissing === true) return false;
      const key = statusOf(track, index).key;
      if (onlyFailed ? key !== 'failed' : (key !== 'none' && key !== 'failed')) return false;
      if (track.id == null) return true;
      // 分離工作按歌曲 ID 排隊；安可等重複歌單列共用同一份伴奏。
      const id = String(track.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!targets.length) return;
    queueingAll = true;
    render();
    try {
      try {
        if (!await window.AiSeparation.ensureReady()) return;
      } catch (_) {
        console.warn('[HomeAI] SEPARATION_BUNDLE_STATUS_UNAVAILABLE');
        toast(T('aiInstall.statusFailed'), 'error');
        return;
      }
      installed = true;
      let failures = 0;
      for (const track of targets) {
        if (track.audioMissing === true) continue;
        try {
          await startSeparateRequest(track.id);
        } catch (err) {
          if (err.code !== 'ALREADY_PROCESSING') failures += 1;
        }
        await new Promise((r) => setTimeout(r, 150)); // 逐首送、等 server 收下，別一次噴一堆
      }
      if (failures) toast(T('home.ai.queueAllPartial', { count: failures }), 'warning');
    } finally {
      queueingAll = false;
      render();
    }
  }

  // ─── 事件 ───
  window.AiSeparation.subscribe((data) => {
    if (!data || data.trackId == null) return;
    if (data.stage === 'cancelled' || data.stage === 'done') liveByTrack.delete(String(data.trackId));
    else liveByTrack.set(String(data.trackId), data);
    if (data.stage === 'done' || data.stage === 'error') refreshEngine();
    scheduleRender();
  });

  window.AiSeparation.subscribeInstall?.((status) => {
    acceptEngineStatus(status);
    if (!panel.hidden && (panel.tagName !== 'DETAILS' || panel.open)) renderEngine();
  });
  els.install.addEventListener('click', () => makeAllOrInstall());
  async function makeAllOrInstall() {
    if (els.install.disabled) return;
    els.install.disabled = true;
    try {
      if (installed === null && engineReadFailed && !window.AiSeparation.installingText?.()) {
        // 只重查狀態；確定缺元件才會顯示另一個明確的下載動作。
        await refreshEngine({ includeJobs: false });
        return;
      }
      await window.AiSeparation.openProgress();
    } catch (_) { /* modal 內處理 */ }
    finally { els.install.disabled = false; }
    refreshEngine();
  }
  els.makeAll.addEventListener('click', () => queueAll(false));
  els.retryFailed.addEventListener('click', () => queueAll(true));
  els.openGuide.addEventListener('click', () => {
    document.getElementById('btn-open-help')?.click();
    setTimeout(() => document.getElementById('help-dual-audio')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120);
  });

  // 播放清單 DOM 變動 = state.playlist 變了 → 重畫伴奏狀態表
  const listDom = document.getElementById('playlist');
  if (listDom && 'MutationObserver' in window) {
    new MutationObserver(scheduleRender).observe(listDom, { childList: true, subtree: true });
  }
  // 切到本分頁時刷新一次（hidden 由 home-prep-tabs.js 切換）
  if ('MutationObserver' in window) {
    new MutationObserver(() => { if (!panel.hidden) { refreshEngine(); scheduleRender(); } })
      .observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  }
  if (panel.tagName === 'DETAILS') {
    panel.addEventListener('toggle', () => {
      if (panel.open && !panel.hidden) scheduleRender();
    });
  }
  window.addEventListener('i18n:change', scheduleRender);

  // 直播頁「準備區」（live-prep.js）顯示單首伴奏狀態、提供「製作伴奏」：共用這裡的判斷與安裝流程
  window.HomeAiSeparation = {
    statusOf(track) {
      const index = AppShared.state.playlist.indexOf(track);
      return statusOf(track, index);
    },
    make(track, btn) {
      const index = AppShared.state.playlist.indexOf(track);
      return makeOne(track, index, btn);
    },
  };

  refreshEngine();
  render();
})();
