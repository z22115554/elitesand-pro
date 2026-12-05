/**
 * 音波背景：面板這一側（「歌詞後景」來源畫的頻譜圖形；所有歌詞模板都能用）。
 *
 * - 設定是歌詞設定裡的 audioViz 欄位，走既有的 lyric-settings:update（伺服器接受部分更新，只發專屬事件，鐵則 5）。
 *   它是通用設定：不在各模板的快照與外觀預設裡，切模板不會動到；伺服器是唯一真實來源（鐵則 4），這裡不另外存在瀏覽器裡。
 * - 拖滑桿時先用 postMessage 送給面板的預覽（audio-viz:preview），伺服器那邊隔一小段時間送一次。
 * - 開著時請 jizura-back-preview.js 把後景預覽疊在歌詞預覽下面（沒選文字PV 也要疊，音波才看得到）。
 */
(function () {
  'use strict';
  const Settings = window.AudioVizSettings;
  const field = document.getElementById('audio-viz-field');
  const toggle = document.getElementById('audio-viz-on');
  if (!Settings || !field || !toggle) return;

  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const body = document.getElementById('audio-viz-body');
  const customColors = document.getElementById('audio-viz-custom-colors');
  const ringPosition = document.getElementById('audio-viz-ring-position');
  const statusEl = document.getElementById('audio-viz-status');
  const sliders = [
    { id: 'audio-viz-size', key: 'size' },
    { id: 'audio-viz-opacity', key: 'opacity' },
    { id: 'audio-viz-ring-x', key: 'ringX' },
    { id: 'audio-viz-ring-y', key: 'ringY' },
  ].map((item) => ({ ...item, el: document.getElementById(item.id), val: document.getElementById(item.id + '-val') }));
  const colorInputs = [
    { key: 'color1', el: document.getElementById('audio-viz-color1') },
    { key: 'color2', el: document.getElementById('audio-viz-color2') },
  ];
  let current = Settings.sanitize(null);
  let holdUntil = 0;    // 自己剛改過：伺服器回彈的舊值先不套，滑桿才不會往回跳
  let sendTimer = 0;
  let backStatus = { connected: 0, spoutConnected: 0 };

  function render() {
    toggle.checked = current.on;
    if (body) body.hidden = !current.on;
    field.querySelectorAll('[data-audio-viz-style]').forEach((b) => b.classList.toggle('active', b.dataset.audioVizStyle === current.style));
    field.querySelectorAll('[data-audio-viz-color-mode]').forEach((b) => b.classList.toggle('active', b.dataset.audioVizColorMode === current.colorMode));
    if (customColors) customColors.hidden = current.colorMode !== 'custom';
    if (ringPosition) ringPosition.hidden = current.style !== 'ring';
    sliders.forEach(({ el, val, key }) => {
      if (el && document.activeElement !== el) el.value = String(current[key]);
      if (val) val.textContent = current[key] + '%';
    });
    colorInputs.forEach(({ el, key }) => { if (el && document.activeElement !== el) el.value = current[key]; });
    renderStatus();
    if (window.JizuraBackPreview && window.JizuraBackPreview.setVizEnabled) window.JizuraBackPreview.setVizEnabled(current.on);
  }

  function renderStatus() {
    if (!statusEl) return;
    const connected = backStatus.connected > 0 || backStatus.spoutConnected > 0;
    const key = connected ? 'audioViz.statusConnected' : 'audioViz.statusNone';
    statusEl.dataset.state = connected ? 'ready' : 'none';
    statusEl.dataset.i18n = key;
    statusEl.textContent = t(key);
  }

  function preview() {
    document.querySelectorAll('iframe.obs-preview-back').forEach((frame) => {
      try {
        if (frame.contentWindow && frame.getAttribute('src')) frame.contentWindow.postMessage({ type: 'audio-viz:preview', audioViz: current }, window.location.origin);
      } catch (_) { /* 預覽失敗不影響 OBS */ }
    });
  }

  function send() {
    sendTimer = 0;
    if (typeof SocketClient === 'undefined' || !SocketClient.sendWithCallback) return;
    SocketClient.sendWithCallback('lyric-settings:update', { audioViz: current }, () => { /* 跟其他細節設定一樣靜默 */ });
  }

  function change(patch, { immediate = false } = {}) {
    current = Settings.sanitize({ ...current, ...patch });
    holdUntil = Date.now() + 800;
    render();
    preview();
    if (immediate) { clearTimeout(sendTimer); send(); } else if (!sendTimer) sendTimer = setTimeout(send, 120);
  }

  toggle.addEventListener('change', () => change({ on: toggle.checked }, { immediate: true }));
  field.querySelectorAll('[data-audio-viz-style]').forEach((b) => b.addEventListener('click', () => change({ style: b.dataset.audioVizStyle }, { immediate: true })));
  field.querySelectorAll('[data-audio-viz-color-mode]').forEach((b) => b.addEventListener('click', () => change({ colorMode: b.dataset.audioVizColorMode }, { immediate: true })));
  sliders.forEach(({ el, key }) => { if (el) el.addEventListener('input', () => change({ [key]: Number(el.value) })); });
  colorInputs.forEach(({ el, key }) => { if (el) el.addEventListener('input', () => change({ [key]: el.value })); });

  function applyFromServer(settings) {
    if (!settings || typeof settings !== 'object' || Date.now() < holdUntil) return;
    current = Settings.sanitize(settings.audioViz);
    render();
  }

  if (typeof SocketClient !== 'undefined') {
    // 即時變更走 lyric-settings:update；連線當下的初始值在 state:sync 裡（兩個都要接，同 app-section-design.js）
    SocketClient.on('lyric-settings:update', applyFromServer);
    SocketClient.on('state:sync', (state) => applyFromServer(state && state.lyricSettings));
    SocketClient.on('back-layer:status', (s) => {
      const n = (k) => Math.max(0, Number(s && s[k]) || 0);
      backStatus = { connected: n('connected'), spoutConnected: n('spoutConnected') };
      renderStatus();
    });
  }
  // 後景預覽剛載入時補送一次目前的設定（它自己也會從伺服器拿到，這裡只是讓剛改的值不必等往返）
  document.querySelectorAll('iframe.obs-preview-back').forEach((frame) => frame.addEventListener('load', preview));
  window.addEventListener('i18n:change', renderStatus);

  render();
  window.AudioVizPanel = { get: () => ({ ...current }) };
})();
