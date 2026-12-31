'use strict';

// Electron-only control surface for the existing /display -> Spout bridge.
// Browser and OBS sessions never receive this API, so the card stays hidden.
(function () {
  const shell = window.ElitesandShell;
  const api = shell?.spout;
  const card = document.getElementById('spout-output-card');
  if (!api || !card) return;
  const syphon = shell.platform === 'darwin';

  const fields = {
    senderName: document.getElementById('spout-sender-name'),
    width: document.getElementById('spout-width'),
    height: document.getElementById('spout-height'),
    fps: document.getElementById('spout-fps'),
  };
  // 文字PV 後景的第二路輸出（跟著開始／停止一起開關；設定由殼層另外存一份）
  const backFields = {
    enabled: document.getElementById('spout-back-enabled'),
    senderName: document.getElementById('spout-back-sender-name'),
  };
  const backGrid = document.getElementById('spout-back-grid');
  const setlist = syphon && {
    enabled: document.getElementById('syphon-setlist-enabled'),
    senderName: document.getElementById('syphon-setlist-sender-name'),
    grid: document.getElementById('syphon-setlist-grid'),
    status: document.getElementById('syphon-setlist-status'),
  };
  const layerFields = Object.values(backFields);
  if (syphon) {
    layerFields.push(setlist.enabled, setlist.senderName);
    document.getElementById('syphon-setlist-row').hidden = false;
    card.querySelector('.spout-gpu-field').hidden = true;
    document.getElementById('spout-gpu-note').hidden = true;
    card.querySelector('[data-new-feature="spout-back"]')?.removeAttribute('data-new-feature');
    card.dataset.newFeature = 'syphon-output';
    document.getElementById('spout-output-title').dataset.newBadgeSlot = '';
  }
  const status = document.getElementById('spout-output-status');
  const message = document.getElementById('spout-output-message');
  const metrics = document.getElementById('spout-output-metrics');
  const playNote = document.getElementById('spout-output-play-note');
  const gpuSelect = !syphon && document.getElementById('spout-gpu');
  const gpuNote = !syphon && document.getElementById('spout-gpu-note');
  const start = document.getElementById('spout-output-start');
  const stop = document.getElementById('spout-output-stop');
  let pending = false;
  let latest = null;
  let statusPollTimer = null;
  let lastPerfSample = null;
  let gpuSaveAttempt = 0;
  let gpuSaveUnconfirmed = false;

  const t = (key, fallback, values) => {
    const translated = window.I18n?.t?.(key, values);
    return translated && translated !== key ? translated : fallback;
  };
  const renderGpuSaveWarning = () => {
    if (gpuNote) gpuNote.textContent = t('spout.gpuSaveUnconfirmed', '無法確認顯示卡偏好是否已儲存，請再選一次。');
  };
  const readOptions = () => ({
    senderName: fields.senderName.value.trim(),
    width: Number.parseInt(fields.width.value, 10),
    height: Number.parseInt(fields.height.value, 10),
    fps: Number.parseInt(fields.fps.value, 10),
    ...(backFields.enabled ? { back: { enabled: !!backFields.enabled.checked, senderName: (backFields.senderName?.value || '').trim() } } : {}),
    ...(setlist ? { setlist: { enabled: setlist.enabled.checked, senderName: setlist.senderName.value.trim() } } : {}),
  });
  const writeBackOptions = (back) => {
    if (!backFields.enabled) return;
    const options = (back && back.options) || {};
    backFields.enabled.checked = options.enabled === true;
    if (backFields.senderName && document.activeElement !== backFields.senderName) backFields.senderName.value = options.senderName || '';
    if (backGrid) backGrid.hidden = !backFields.enabled.checked;
  };
  const writeOptions = (options = {}) => {
    fields.senderName.value = options.senderName || '';
    fields.width.value = Number.isInteger(options.width) ? String(options.width) : '';
    fields.height.value = Number.isInteger(options.height) ? String(options.height) : '';
    fields.fps.value = Number.isInteger(options.fps) ? String(options.fps) : '30';
  };
  const setPending = (value) => {
    pending = value;
    [...Object.values(fields), ...layerFields, start, stop].forEach((element) => { if (element) element.disabled = value; });
    if (value && status) status.textContent = t('spout.starting', '正在更新輸出…');
  };
  const stopStatusPolling = () => {
    if (statusPollTimer !== null) window.clearTimeout(statusPollTimer);
    statusPollTimer = null;
  };
  const pollStatusUntilSettled = () => {
    stopStatusPolling();
    const poll = async () => {
      try {
        const snapshot = await api.getStatus();
        render(snapshot);
        const state = snapshot?.output?.state;
        if (state === 'starting' || state === 'running' || (setlist && hasExtraLayer(snapshot))) {
          statusPollTimer = window.setTimeout(poll, state === 'starting' ? 200 : 1000);
        }
      } catch (error) {
        renderFailure(error);
      }
    };
    void poll();
  };
  // 選單照這台電腦實際的顯示卡列出；名稱是驅動回報的型號，不翻譯。
  let gpuOptionsSignature = '';
  const renderGpuOptions = (gpu) => {
    const signature = JSON.stringify([gpu.adapters.map((x) => x.key), window.I18n && window.I18n.current && window.I18n.current()]);
    if (signature !== gpuOptionsSignature) {
      gpuOptionsSignature = signature;
      gpuSelect.textContent = '';
      for (const adapter of gpu.adapters) {
        const option = document.createElement('option');
        option.value = adapter.key;
        option.textContent = adapter.recommended ? t('spout.gpuRecommended', '{name}（建議）', { name: adapter.name }) : adapter.name;
        gpuSelect.appendChild(option);
      }
      const system = document.createElement('option');
      system.value = 'system';
      system.textContent = t('spout.gpuSystem', '跟隨 Windows 設定');
      gpuSelect.appendChild(system);
    }
    if (document.activeElement !== gpuSelect) gpuSelect.value = gpu.saved || 'system';
    gpuSelect.disabled = !!gpu.forcedByEnvironment || !gpu.adapters.length;
  };
  // 本機操作失敗時沿用的舊狀態不代表後景仍在輸出。
  const renderFailure = (error, failedAction = 'request') => {
    render({ ...(latest || {}), failedAction, output: { state: 'error', lastError: error } });
  };
  const hasExtraLayer = snapshot => [snapshot?.setlist, snapshot?.back].some(
    layer => ['starting', 'running'].includes(layer?.output?.state)
  );
  function renderSetlist(layer = {}) {
    const { options = {}, output = {} } = layer;
    setlist.enabled.checked = options.enabled === true;
    setlist.grid.hidden = !setlist.enabled.checked;
    if (document.activeElement !== setlist.senderName) setlist.senderName.value = options.senderName || '';
    const text = output.state === 'error'
      ? t('syphon.setlistError', '無法輸出歌單。{message}', { message: output.lastError?.message || '' })
      : output.state === 'running'
        ? t('syphon.setlistActive', '歌單輸出中 · {name}', { name: output.senderName || options.senderName })
        : output.state === 'starting' ? t('spout.starting', '正在更新輸出…') : '';
    if (setlist.status.textContent !== text) setlist.status.textContent = text;
    setlist.status.hidden = !text;
  }
  const render = (snapshot) => {
    if (!snapshot) return;
    latest = snapshot;
    writeOptions(snapshot.options);
    writeBackOptions(snapshot.back);
    if (setlist) renderSetlist(snapshot.setlist);
    const backOutput = (snapshot.back && snapshot.back.output) || { state: 'idle' };
    const backRunning = backOutput.state === 'running' || backOutput.state === 'starting';
    const output = snapshot.output || { state: 'idle' };
    const running = output.state === 'running';
    const active = running || output.state === 'starting';
    // 前景視窗可獨立退出；只要後景仍在，就需要保留同一顆停止按鈕。
    const extraActive = setlist && hasExtraLayer(snapshot);
    const backOnly = backRunning && !snapshot.failedAction
      && (snapshot.output?.state === 'idle' || snapshot.output?.state === 'error');
    if (status) {
      status.classList.toggle('saved', running);
      status.classList.toggle('error', output.state === 'error');
      status.textContent = output.state === 'running'
        ? t('spout.running', '輸出中')
        : output.state === 'starting'
          ? t('spout.starting', '正在更新輸出…')
        : output.state === 'error'
          ? t('spout.error', '輸出發生錯誤')
          : extraActive ? t('syphon.partial', '部分輸出中')
          : backOnly ? t('spout.backOnly', '僅後景啟用') : t('spout.idle', '尚未啟動');
    }
    if (message) {
      const native = output.native || {};
      const now = performance.now();
      const sent = Number(native.framesSent);
      let fps = '—';
      if (Number.isFinite(sent)) {
        if (lastPerfSample && now > lastPerfSample.at) {
          fps = String(Math.max(0, Math.round((sent - lastPerfSample.sent) * 1000 / (now - lastPerfSample.at))));
        }
        lastPerfSample = { sent, at: now };
      }
      const lastMs = Number.isFinite(Number(native.lastGpuSyncMs)) ? Number(native.lastGpuSyncMs).toFixed(2) : '—';
      const avgMs = Number.isFinite(Number(native.avgGpuSyncMs)) ? Number(native.avgGpuSyncMs).toFixed(2) : '—';
      const mainText = output.state === 'error'
        ? t('spout.errorDetail', '無法啟動 Spout 輸出：{message}', { message: output.lastError?.message || '' })
        : running && backRunning
          ? t('spout.runningBackHint', 'Shoost 請選「{name}」（歌詞，放在角色上面）與「{back}」（後景，放在角色下面）。GPU 同步：最近 {lastMs} ms，平均 {avgMs} ms，送出約 {fps} fps。', {
            name: output.senderName, back: backOutput.senderName, lastMs, avgMs, fps,
          })
        : running
          ? t('spout.runningPerfHint', 'Shoost 請選擇「{name}」。GPU 同步：最近 {lastMs} ms，平均 {avgMs} ms，送出約 {fps} fps。', {
            name: output.senderName, lastMs, avgMs, fps,
          })
          : t('spout.idleHint', '預設不會自動啟動；開始後在 Shoost 的 Spout 捕捉選擇 Sender 名稱。');
      // 後景出錯（例如舊版元件不支援第二路）只附在後面：前景照常輸出
      const backText = backOutput.state === 'error'
        ? ' ' + t('spout.backError', '後景輸出沒有啟動：{message}', { message: backOutput.lastError?.message || '' })
        : '';
      if (extraActive && !active && !snapshot.failedAction) {
        message.textContent = t('syphon.partialHint', '歌詞前景已停止。按「停止輸出」可關閉其餘來源。') + (output.lastError?.message || '');
      } else if (backOnly) {
        const hint = t('spout.backOnlyHint', '歌詞前景已停止，後景「{name}」仍啟用。按「停止輸出」可關閉後景。', { name: backOutput.senderName });
        message.textContent = output.lastError?.message ? hint + ' ' + output.lastError.message : hint;
      } else if (snapshot.failedAction === 'stop') {
        message.textContent = t('spout.stopUnknown', '無法確認輸出是否已停止。請在接收軟體確認。{message}', { message: output.lastError?.message || '' });
      } else {
        message.textContent = mainText + backText;
      }
    }
    if (metrics) {
      const native = output.native || {};
      const sent = Number.isFinite(Number(native.framesSent)) ? Number(native.framesSent) : 0;
      const received = Number.isFinite(Number(output.framesReceived)) ? Number(output.framesReceived) : 0;
      const dropped = Number.isFinite(Number(native.framesDropped)) ? Number(native.framesDropped) : 0;
      const timeouts = Number.isFinite(Number(native.gpuSyncTimeouts)) ? Number(native.gpuSyncTimeouts) : 0;
      metrics.hidden = !active;
      metrics.textContent = active
        ? t('spout.metrics', '畫面：送出 {sent}／收到 {received}，丟棄 {dropped}，GPU 同步逾時 {timeouts}。', {
          sent, received, dropped, timeouts,
        })
        : '';
    }
    const gpu = snapshot.gpu;
    if (gpuSelect && gpu) renderGpuOptions(gpu);
    if (gpuSaveUnconfirmed) {
      renderGpuSaveWarning();
    } else if (gpuNote && gpu) {
      // 改了要重開才生效；輸出中時寫出實際在用的那張，方便跟接收端對照。
      const current = gpu.adapters.find((x) => x.luid === String((output.native || {}).adapterLuid || ''));
      gpuNote.textContent = gpu.saved !== gpu.applied && !gpu.forcedByEnvironment
        ? t('spout.gpuRestart', '重新開啟聲嶼後才會換顯示卡。')
        : running && current
          ? t('spout.gpuInUse', '目前用「{name}」輸出；接收軟體要用同一張顯示卡才看得到畫面。', { name: current.name })
          : t('spout.gpuHint', '接收軟體（Shoost、OBS）要跟聲嶼用同一張顯示卡，否則會收到空白畫面。');
    }
    // 輸出中但沒在播放時，接收端收到的是全透明畫面，最常被當成「有來源卻沒歌詞」。輸出中每秒會重畫一次。
    if (playNote) playNote.hidden = !running || (typeof AppShared !== 'undefined' && AppShared.isPlaying && AppShared.isPlaying());
    if (!pending) {
      // Changing size or sender while frames are live would silently produce a
      // second sender. Stop first, edit, then start the selected output again.
      const inUse = !!(active || backOnly || extraActive);
      Object.values(fields).forEach((field) => { if (field) field.disabled = inUse; });
      layerFields.forEach((field) => { if (field) field.disabled = inUse; });
      if (start) start.disabled = inUse;
      if (stop) stop.disabled = !inUse;
    }
    if (!active) {
      lastPerfSample = null;
      if (!extraActive) stopStatusPolling();
    }
  };
  const save = async () => {
    setPending(true);
    try { render(await api.saveSettings(readOptions())); }
    catch (error) { renderFailure(error); }
    finally { setPending(false); render(latest); }
  };

  if (gpuSelect) {
    gpuSelect.addEventListener('change', async () => {
      const attempt = ++gpuSaveAttempt;
      try {
        const snapshot = await api.saveGpuPreference(gpuSelect.value);
        if (attempt !== gpuSaveAttempt) return;
        if (snapshot?.gpu) gpuSaveUnconfirmed = false;
        render(snapshot);
      } catch (_) {
        if (attempt !== gpuSaveAttempt) return;
        // GPU 偏好在下次啟動才生效；存檔未確認不代表目前的輸出已失效。
        gpuSaveUnconfirmed = true;
        if (latest?.gpu) gpuSelect.value = latest.gpu.saved || 'system';
        renderGpuSaveWarning();
      }
    });
  }
  card.hidden = false;
  Promise.resolve(api.getStatus()).then((snapshot) => {
    render(snapshot);
    if (snapshot?.output?.state === 'starting' || snapshot?.output?.state === 'running' || (setlist && hasExtraLayer(snapshot))) pollStatusUntilSettled();
  }).catch((error) => render({ options: readOptions(), output: { state: 'error', lastError: error } }));
  Object.values(fields).forEach((field) => field?.addEventListener('change', save));
  backFields.enabled?.addEventListener('change', () => {
    if (backGrid) backGrid.hidden = !backFields.enabled.checked;
    void save();
  });
  backFields.senderName?.addEventListener('change', save);
  if (setlist) {
    setlist.enabled.addEventListener('change', () => {
      setlist.grid.hidden = !setlist.enabled.checked;
      void save();
    });
    setlist.senderName.addEventListener('change', save);
  }
  start?.addEventListener('click', async () => {
    setPending(true);
    try {
      const snapshot = await api.start(readOptions());
      render(snapshot);
      if (snapshot?.output?.state === 'starting' || (setlist && (snapshot?.output?.state === 'running' || hasExtraLayer(snapshot)))) pollStatusUntilSettled();
    }
    catch (error) { renderFailure(error); }
    finally { setPending(false); render(latest); }
  });
  stop?.addEventListener('click', async () => {
    setPending(true);
    try {
      stopStatusPolling();
      render(await api.stop());
    }
    catch (error) { renderFailure(error, 'stop'); }
    finally { setPending(false); render(latest); }
  });
  window.addEventListener('i18n:change', () => render(latest));
  window.addEventListener('beforeunload', stopStatusPolling, { once: true });
})();
