/**
 * 文字PV 後景層：面板這一側的兩件事。
 *
 * 1. 預覽疊層：每個歌詞預覽框（iframe.obs-preview）後面墊一個後景預覽
 *    （/display?preview=1&layer=back），開了「使用後景層」才載入。後景預覽畫好時會通知這裡，
 *    再轉告同一框的歌詞預覽「後景在了，只畫前景」——跟 OBS 裡兩個來源的防呆是同一套規則。
 *    後景 iframe 也帶 obs-preview class，面板送給預覽的設定與示範歌詞會自動一起送到；
 *    它沒有 data-preview-src，所以 preview-scale.js 不管它，載入／卸載跟著同框的歌詞預覽走。
 * 2. 連線狀態：伺服器的 back-layer:status（OBS 裡有幾個後景來源、幾個已經在畫）顯示在設定與拖放區。
 */
(function () {
  'use strict';
  const BACK_SRC = '/display?preview=1&layer=back';
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const pairs = [];
  let enabled = false;     // 文字PV 的後景層開著
  let vizEnabled = false;  // 音波背景開著（任何模板；app-audio-viz.js 設定）

  function post(frame, data) {
    try { if (frame.contentWindow && frame.getAttribute('src')) frame.contentWindow.postMessage(data, window.location.origin); } catch (_) { /* 預覽失敗不影響 OBS */ }
  }

  function sync(pair) {
    const want = (enabled || vizEnabled) && !!pair.front.getAttribute('src');
    if (want && pair.back.getAttribute('src') !== BACK_SRC) {
      pair.ready = false;
      pair.back.setAttribute('src', BACK_SRC);
    } else if (!want && pair.back.hasAttribute('src')) {
      pair.back.removeAttribute('src');
      pair.ready = false;
      post(pair.front, { type: 'lyrics-preview:back-layer', ready: false });
    }
  }

  document.querySelectorAll('iframe.obs-preview:not(.obs-preview-back)').forEach((front) => {
    const back = document.createElement('iframe');
    back.className = 'obs-preview obs-preview-back';
    back.setAttribute('scrolling', 'no');
    back.setAttribute('tabindex', '-1');
    back.setAttribute('aria-hidden', 'true');
    back.title = 'back layer';
    // 放在歌詞預覽「後面」：其他程式用 querySelector('iframe.obs-preview') 找到的仍是歌詞預覽
    front.insertAdjacentElement('afterend', back);
    const pair = { front, back, ready: false };
    pairs.push(pair);
    new MutationObserver(() => sync(pair)).observe(front, { attributes: true, attributeFilter: ['src'] });
    // 歌詞預覽重新載入後，告訴它後景目前在不在
    front.addEventListener('load', () => post(front, { type: 'lyrics-preview:back-layer', ready: pair.ready }));
  });

  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || !e.data || e.data.type !== 'lyrics-preview:back-ready') return;
    const pair = pairs.find((p) => p.back.contentWindow === e.source);
    if (!pair) return;
    pair.ready = !!e.data.ready && pair.back.hasAttribute('src');
    post(pair.front, { type: 'lyrics-preview:back-layer', ready: pair.ready });
  });

  function setEnabled(next) {
    enabled = !!next;
    pairs.forEach(sync);
  }

  function setVizEnabled(next) {
    vizEnabled = !!next;
    pairs.forEach(sync);
  }

  // lyric-extras.js 在設定變動時呼叫 setEnabled；它比這支晚載入，所以一開始先看控制項的狀態
  const field = document.getElementById('jizura-backlayer-field');
  const box = document.getElementById('ls-jizura-back-layer');
  if (box) box.addEventListener('change', () => setEnabled(box.checked && !(field && field.hidden)));

  // ─── 後景來源連線狀態（OBS 裡的正式來源，不含面板預覽）───
  // OBS 沒有後景來源、但桌面版的 Spout 後景輸出在畫時（只用 Shoost 的人），另外顯示 Spout 那一路在畫，不說「尚未連線」
  let status = { connected: 0, ready: 0, spoutConnected: 0, spoutReady: 0 };
  function renderStatus() {
    const spoutOnly = status.connected === 0 && status.spoutReady > 0;
    const state = status.ready > 0 || spoutOnly ? 'ready' : (status.connected > 0 ? 'connected' : 'none');
    const key = spoutOnly ? 'jizura.backLayerStatusSpout'
      : (state === 'ready' ? 'jizura.backLayerStatusReady' : (state === 'connected' ? 'jizura.backLayerStatusConnected' : 'jizura.backLayerStatusNone'));
    const text = t(key, { count: status.ready || status.connected });
    document.querySelectorAll('#jizura-backlayer-status, #obs-launcher-back-status').forEach((el) => {
      el.dataset.state = state;
      el.dataset.i18n = key;
      el.textContent = text;
    });
  }
  if (typeof SocketClient !== 'undefined') {
    SocketClient.on('back-layer:status', (s) => {
      const n = (k) => Math.max(0, Number(s && s[k]) || 0);
      status = { connected: n('connected'), ready: n('ready'), spoutConnected: n('spoutConnected'), spoutReady: n('spoutReady') };
      renderStatus();
    });
  }
  window.addEventListener('i18n:change', renderStatus);

  window.JizuraBackPreview = { setEnabled, setVizEnabled, status: () => ({ ...status }), pairs: () => pairs.map((p) => ({ loaded: p.back.hasAttribute('src'), ready: p.ready })) };
})();
