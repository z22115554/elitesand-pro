/**
 * 設定 → 元件與更新 → AI 元件存放位置。
 *
 * 只在 Windows 桌面版出現（主程序橋接 ElitesandShell.aiStorage 回報可用才顯示）；
 * Mac、瀏覽器、手機遙控器維持隱藏，行為不變。
 * 版面原則：平常只看到位置、空間與一顆按鈕；一次只顯示一則狀態說明與它的按鈕；
 * 搬移與移除收在「變更位置與移除元件」裡。所有搬移／刪除都在重新啟動後、伺服器啟動前執行。
 */
(function () {
  'use strict';
  const card = document.getElementById('ai-storage-card');
  const ipc = window.ElitesandShell?.aiStorage;
  if (!card || typeof ipc !== 'function') return;
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const locale = () => (window.I18n?.current?.() || 'zh-TW');
  const byId = (id) => document.getElementById(id);
  const pathEl = byId('ai-storage-path');
  const spaceEl = byId('ai-storage-space');
  const labelEl = card.querySelector('[data-i18n="aiStorage.location"], [data-ai-storage-label]');
  const openBtn = byId('ai-storage-open');
  const statusEl = byId('ai-storage-status');
  const detailEl = byId('ai-storage-status-detail');
  const actionsEl = byId('ai-storage-actions');
  const moreEl = byId('ai-storage-more');
  const GROUPS = ['separation', 'align', 'section'];
  const COMPONENT_KEYS = { separation: 'aiInstall.featureName', align: 'alignModel.featureName', section: 'aiStorage.section' };
  let current = null;
  let disk = null;
  let busy = false;
  let pollTimer = null;
  let measured = false;

  function fmt(bytes) {
    if (!Number.isFinite(bytes)) return t('aiStorage.unknown');
    return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
  }
  const aboutSize = (bytes) => (Number.isFinite(bytes) && bytes > 0 ? t('aiStorage.aboutSize', { size: fmt(bytes) }) : '');
  const errorText = (code) => {
    const key = `aiStorage.error.${code}`;
    const text = t(key);
    return text && text !== key ? text : t('aiStorage.error.IO');
  };
  const toast = (text, type = 'error') => window.AppShared?.showToast?.(text, type);
  const artefactLabel = (key) => { const k = `aiStorage.artefact.${key}`; const v = t(k); return v && v !== k ? v : t('aiStorage.artefact.other'); };
  const itemsText = (items) => (Array.isArray(items) && items.length ? [...new Set(items.map(artefactLabel))].join(locale().startsWith('zh') || locale() === 'ja' ? '、' : ', ') : '');
  const withItems = (text, items) => (itemsText(items) ? `${text} ${t('aiStorage.itemsLine', { items: itemsText(items) })}` : text);
  const component = (group) => t(COMPONENT_KEYS[group] || 'aiStorage.section');
  // 用面板已有的狀態判斷「正在播放或直播中」，不另外偵測。
  // 播放以 AppShared.isPlaying() 為準：變調主鏈（SoundTouch）不經過 <audio> 元素，
  // 只看 audio-player 會把正在播的歌當成沒在播。<audio> 只在拿不到前者時備用。
  function playingOrLive() {
    const session = byId('session-status');
    if (session?.classList.contains('is-active')) return true;
    if (typeof window.AppShared?.isPlaying === 'function') return window.AppShared.isPlaying() === true;
    const audio = byId('audio-player');
    return !!(audio && !audio.paused && !audio.ended);
  }

  function button(label, { tone = '', onClick }) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `btn btn-sm${tone ? ` ${tone}` : ''}`;
    node.textContent = label;
    node.disabled = busy;
    node.addEventListener('click', onClick);
    return node;
  }

  // 一次只呈現一則狀態（最需要處理的那則）。
  function notice() {
    const c = current;
    if (c.working) return { text: t('aiStorage.deleting', { percent: Math.max(0, Math.min(100, Math.round(c.working.percent || 0))) }), actions: [] };
    if (busy) return { text: t('aiStorage.working'), actions: [] };
    if (c.mode === 'unsafe-configured' && !c.restartNeeded) {
      const issue = c.reason === 'config' ? 'config' : (['missing', 'unsafe', 'transient'].includes(c.issue) ? c.issue : 'unsafe');
      const reasonKey = `aiStorage.reason.${c.reason}`;
      const reason = t(reasonKey);
      return {
        text: t(`aiStorage.state.${issue}`), tone: issue === 'unsafe' || issue === 'config' ? 'danger' : '',
        detail: reason && reason !== reasonKey ? t('aiStorage.reasonLine', { text: reason }) : '',
        actions: [
          ...(issue === 'config' ? [] : [[t('aiStorage.recheck'), 'btn-primary', () => run('recheck')]]),
          [t('aiStorage.useDefault'), '', confirmUseDefault],
          [t('aiStorage.choose'), '', () => run('choose', {}, { quiet: true })],
        ],
      };
    }
    if (c.restartNeeded) {
      return { text: t(`aiStorage.restartNeeded.${c.restartNeeded}`), actions: [[t('aiStorage.restart'), 'btn-primary', () => run('restart')]] };
    }
    if (c.pending) {
      const vars = { component: c.pending.group ? component(c.pending.group) : '' };
      return { text: t(`aiStorage.pending.${c.pending.action}`, vars), actions: [[t('aiStorage.cancelPending'), 'btn-ghost', () => run('cancel')]] };
    }
    if (c.result) {
      const r = c.result;
      const text = r.ok
        ? t(`aiStorage.result.${r.action}`, { size: fmt(r.bytes), component: r.group ? component(r.group) : '' })
        : t('aiStorage.resultFailed', { verb: t(`aiStorage.verb.${r.action}`), error: withItems(errorText(r.code), r.items) });
      return { text, tone: r.ok ? '' : 'danger', detail: !r.ok && r.detail ? r.detail : '', actions: [[t('aiStorage.gotIt'), 'btn-ghost', () => run('dismiss')]] };
    }
    if (c.backup && c.other?.state === 'missing') {
      return {
        text: t('aiStorage.otherMissing', { path: c.backup }),
        actions: [
          [t('aiStorage.recheck'), '', () => run('refresh')],
          [t('aiStorage.forget'), 'btn-ghost', () => confirmForget(c.backup)],
        ],
      };
    }
    if (c.backup && c.other?.state === 'incomplete') {
      return {
        text: t('aiStorage.otherIncomplete', { path: c.backup }), tone: 'danger',
        actions: [[t('aiStorage.discard'), 'btn-ghost btn-danger', () => confirmDeleteOther(c.backup, aboutSize(c.backupBytes))]],
      };
    }
    if (c.backup && c.other?.onlyThere?.length) {
      return {
        text: t('aiStorage.onlyThere', { path: c.backup, items: itemsText(c.other.onlyThere) }),
        actions: [[t('aiStorage.switchBack'), '', () => queueWithChoice('restore', { path: c.backup })]],
      };
    }
    if (c.backup) {
      return {
        text: t('aiStorage.twoCopies', { path: c.backup, size: aboutSize(c.backupBytes) }),
        actions: [
          [t('aiStorage.discard'), 'btn-ghost btn-danger', () => confirmDeleteOther(c.backup, aboutSize(c.backupBytes))],
          [t('aiStorage.switchBack'), '', () => queueWithChoice('restore', { path: c.backup })],
        ],
      };
    }
    if (c.leftovers?.length) {
      const total = c.leftovers.reduce((sum, item) => sum + (Number(item.bytes) || 0), 0);
      return {
        text: t('aiStorage.leftovers', { size: aboutSize(total) }),
        detail: c.leftovers.map((item) => item.path).join('\n'),
        actions: [[t('aiStorage.purge'), 'btn-ghost btn-danger', () => queueWithChoice('purge', { size: aboutSize(total) })]],
      };
    }
    if (c.mode === 'install-drive-unchecked') return { text: t('aiStorage.fallbackUnchecked'), actions: [[t('aiStorage.recheck'), 'btn-primary', () => run('retry-auto')]] };
    if (c.mode === 'install-drive-unavailable') return { text: t(c.issue === 'transient' ? 'aiStorage.fallbackTransient' : 'aiStorage.fallback'), actions: [] };
    return null;
  }

  function render() {
    if (!current) { card.hidden = true; return; }
    card.hidden = false;
    const unusable = current.mode === 'unsafe-configured';
    const shown = unusable && current.configured ? current.configured : current.directory;
    pathEl.textContent = shown || '—';
    pathEl.title = shown || '';
    if (labelEl) labelEl.textContent = t(unusable && current.configured ? 'aiStorage.locationPaused' : current.isDefault ? 'aiStorage.locationDefault' : 'aiStorage.location');
    const total = current.sizes ? Object.values(current.sizes).reduce((sum, value) => sum + (Number(value) || 0), 0) : null;
    const free = disk?.known ? fmt(disk.freeBytes) : null;
    spaceEl.textContent = unusable || !free ? '' : (total ? t('aiStorage.spaceTotal', { free, size: fmt(total) }) : t('aiStorage.space', { free }));
    spaceEl.hidden = !spaceEl.textContent;
    openBtn.hidden = unusable;
    openBtn.disabled = busy;
    const n = notice();
    statusEl.hidden = !n;
    statusEl.textContent = n ? n.text : '';
    statusEl.classList.toggle('val--danger', !!n && n.tone === 'danger');
    detailEl.hidden = !(n && n.detail);
    detailEl.textContent = n?.detail || '';
    actionsEl.replaceChildren(...(n ? n.actions.map(([label, tone, onClick]) => button(label, { tone, onClick })) : []));
    actionsEl.hidden = !n || !n.actions.length;
    // 搬移與移除：位置無法使用、已有排定、或還有另一份副本時不提供（後端也會拒絕）。
    moreEl.hidden = unusable;
    const blocked = busy || !!current.working || !!current.pending || !!current.backup || !!current.restartNeeded;
    for (const node of moreEl.querySelectorAll('[data-ai-storage]')) node.disabled = blocked;
    // 鎖住時把原因寫在「搬到其他硬碟」下面，不然按鈕看起來像壞掉。
    const moveSub = byId('ai-storage-move-sub');
    if (moveSub) {
      const lockKey = current.working || busy ? 'aiStorage.locked.busy'
        : current.backup ? 'aiStorage.locked.backup'
          : current.pending ? 'aiStorage.locked.pending'
            : current.restartNeeded ? 'aiStorage.locked.restart' : 'aiStorage.moveSub';
      moveSub.textContent = t(lockKey);
    }
    for (const group of GROUPS) {
      const size = current.sizes?.[group];
      const sub = byId(`ai-storage-size-${group}`);
      if (sub) sub.textContent = current.sizes ? (size ? fmt(size) : t('aiStorage.notInstalled')) : '—';
      const remove = moreEl.querySelector(`[data-ai-storage="remove"][data-ai-group="${group}"]`);
      if (remove) remove.hidden = !!current.sizes && !size;
      // 段落分析已經收掉：只有電腦裡還留著它的檔案時才列出來，讓人刪掉。
      const row = group === 'section' && moreEl.querySelector('[data-ai-group-row="section"]');
      if (row) row.hidden = !size;
    }
  }

  async function refresh() {
    let value = null;
    try { value = await ipc('status', { locale: locale() }); } catch (_) { value = null; }
    current = value && value.ok ? value : null;
    if (current && current.mode !== 'unsafe-configured') {
      try {
        const res = await fetch('/api/ai-storage/preflight?component=separation', { cache: 'no-store' });
        disk = res.ok ? await res.json() : null;
      } catch (_) { disk = null; }
      // 使用量只算一次（只走訪檔案清單，不讀內容）。
      if (!measured && !current.sizes) {
        measured = true;
        ipc('measure', { locale: locale() }).then((r) => { if (r?.ok) { current = r; render(); } }).catch(() => {});
      }
    }
    render();
    // 背景刪除另一份時，每秒更新一次進度，做完就停。
    clearTimeout(pollTimer);
    if (current?.working) pollTimer = setTimeout(refresh, 1000);
  }

  // 刪除沒在用的那一份：不用重新啟動，確認後直接在背景刪，卡片顯示進度。
  async function confirmDeleteOther(pathText, size) {
    const ok = await window.PanelConfirm?.request({
      title: t('aiStorage.confirm.title.discard', { path: pathText, size }),
      summary: t('aiStorage.confirm.summary.discard', { path: pathText, size }),
      impact: t('aiStorage.confirm.deleteNow'),
      confirmLabel: t('aiStorage.deleteNow'),
      requirePhrase: false,
    });
    if (ok) await run('delete-other');
  }

  async function run(action, options = {}, { quiet = false } = {}) {
    if (busy) return null;
    busy = true;
    render();
    let result = null;
    try {
      result = await ipc(action, { locale: locale(), ...options });
      if (result?.ok && result.mode) current = result;
      else if (result && !result.ok && !result.cancelled) toast(withItems(errorText(result.error), result.items));
      if (action === 'recheck' && result?.ok && result.recheck?.state !== 'ok') toast(t('aiStorage.recheckFailed'), 'warning');
    } catch (_) {
      toast(errorText('IO'));
    } finally {
      busy = false;
      if (!result?.restarting) { if (!quiet || result?.ok) await refresh(); else render(); }
    }
    return result;
  }

  async function confirmForget(pathText) {
    const ok = await window.PanelConfirm?.request({
      title: t('aiStorage.confirm.forget.title'),
      summary: t('aiStorage.confirm.forget.summary', { path: pathText }),
      impact: t('aiStorage.confirm.forget.impact'),
      confirmLabel: t('aiStorage.forget'),
    });
    if (ok) await run('forget-backup');
  }

  async function confirmUseDefault() {
    const ok = await window.PanelConfirm?.request({
      title: t('aiStorage.confirm.useDefault.title'),
      summary: t('aiStorage.confirm.useDefault.summary'),
      impact: t('aiStorage.confirm.keepFiles'),
      confirmLabel: t('aiStorage.useDefault'),
    });
    if (ok) await run('use-default');
  }

  // 三選一：立即重新啟動並執行／下次開啟時再執行／取消。
  async function queueWithChoice(action, vars = {}, extra = {}) {
    const live = playingOrLive();
    const choice = await window.PanelConfirm?.choose({
      title: t(`aiStorage.confirm.title.${action}`, vars),
      summary: t(`aiStorage.confirm.summary.${action}`, vars),
      impact: t(`aiStorage.confirm.body.${action}`),
      // 確認文字本來就寫了「需要重新啟動、這段時間無法播放」，播放中不再另加警告；
      // 只把預設焦點放在比較安全的「下次開啟時再搬」，順手按 Enter 不會馬上重開。
      focusAlternate: live,
      confirmLabel: t(`aiStorage.confirm.now.${action}`),
      alternateLabel: t(`aiStorage.confirm.later.${action}`),
    });
    if (!choice) return null;
    return run(action, { ...extra, when: choice === 'primary' ? 'restart' : 'later' });
  }

  async function startMove() {
    const picked = await run('pick', {}, { quiet: true });
    if (!picked?.ok || !picked.choice) return;
    const total = current?.sizes ? Object.values(current.sizes).reduce((sum, value) => sum + (Number(value) || 0), 0) : null;
    await queueWithChoice('move', { path: picked.parent, size: aboutSize(total) }, { choice: picked.choice });
  }

  openBtn.addEventListener('click', () => run('open', {}, { quiet: true }));
  for (const node of card.querySelectorAll('[data-ai-storage]')) {
    node.addEventListener('click', () => {
      if (node.dataset.aiStorage === 'move') startMove();
      else if (node.dataset.aiStorage === 'remove') {
        const group = node.dataset.aiGroup;
        queueWithChoice('remove', { component: component(group), size: aboutSize(current?.sizes?.[group]) }, { group });
      }
    });
  }

  // 第一次下載 AI 元件前改位置（AI 伴奏製作／精準對時的首次下載視窗都會掛這顆鈕）。
  // 只改設定、不搬檔案，所以後端只在一個元件都還沒有時接受；伺服器啟動時才決定下載位置，
  // 改完要重新啟動才生效。已經有元件的人請用設定頁的「變更位置」整份搬過去。
  // 改好位置後「重新啟動並下載」：重開前留一張一次性的便條，面板開起來看到就接著下載。
  const DOWNLOAD_AFTER_RESTART = 'vk-ai-download-after-restart';
  function attachFirstLocation(anchor, { onChanged } = {}) {
    if (!anchor) return;
    // 改好位置後要「重新啟動並下載」：重開前留便條，面板開起來看到就接著下載。
    const restartAndDownload = async () => {
      const note = JSON.stringify({ component: 'separation', at: Date.now(), attempt: Math.random() });
      try { localStorage.setItem(DOWNLOAD_AFTER_RESTART, note); } catch (_) { /* 沒有便條就是重開後自己再按一次下載 */ }
      let result = null;
      try { result = await ipc('restart', { locale: locale() }); } catch (_) { /* 當作重新啟動未確認 */ }
      if (result?.ok && result.restarting === true) return true;
      // 重啟沒成功，不能在之後另一次啟動時偷偷接著下載；只撤掉這次留下的便條。
      try {
        if (localStorage.getItem(DOWNLOAD_AFTER_RESTART) === note) localStorage.removeItem(DOWNLOAD_AFTER_RESTART);
      } catch (_) { /* 本機儲存無法使用 */ }
      toast(errorText(result?.error || 'IO'));
      return false;
    };
    const state = anchor._aiFirstLocation;
    if (state) {
      // 視窗關掉又打開（還沒重開）：主按鈕要繼續是「重新啟動並下載」，不能變回會下載到舊位置的鈕。
      if (state.changed) { try { onChanged?.({ restartAndDownload, directory: state.directory }); } catch (_) { /* 視窗自己的事 */ } }
      return;
    }
    anchor._aiFirstLocation = { changed: false };
    const row = document.createElement('div');
    row.className = 'ai-storage-first-location';
    const note = document.createElement('span');
    note.className = 'sub';
    // 這顆永遠是「變更位置」（選錯可以再選）；真正的下一步由視窗右下角的主按鈕接手。
    const action = button(t('aiStorage.change'), { tone: 'btn-ghost', onClick: async () => {
      const before = note.textContent;
      action.disabled = true;
      note.textContent = t('aiStorage.working');
      let result = null;
      try { result = await ipc('choose-first', { locale: locale() }); } catch (_) { result = null; }
      action.disabled = false;
      if (result?.ok) {
        anchor._aiFirstLocation.changed = true;
        anchor._aiFirstLocation.directory = result.chosen || null;
        note.textContent = t('aiStorage.firstLocation.changed');
        try { onChanged?.({ restartAndDownload, directory: result.chosen || null }); } catch (_) { /* 視窗自己的事 */ }
      } else note.textContent = result?.cancelled ? before : errorText(result?.error || 'IO');
    } });
    action.disabled = false;
    row.append(action, note);
    anchor.after(row);
  }
  window.AiStorageFirstLocation = { attach: attachFirstLocation };

  window.addEventListener('i18n:change', render);
  document.addEventListener('view:change', (event) => { if (event.detail?.view === 'general') refresh(); });
  refresh();
})();
