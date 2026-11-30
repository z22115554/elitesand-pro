/**
 * 文字PV「換一組演出」（面板端）
 *
 * 同一首歌的規劃 seed 固定，所以每次都是同一組版面、動作與配色。這裡讓使用者替「目前這首歌」
 * 換一個變化號（1 ~ 999，0＝原本那一組）：伺服器記在 trackJizuraSalt（跟每首記憶的音量／模板同一套，
 * 寫進 state.json、回寫播放清單），再廣播 track-jizura-salt:update 給 OBS 前景頁、後景頁與面板預覽，
 * 三邊拿同一個號碼重新規劃（lyric-template-jizura.js 的 buildPlan 把它混進 seed）。
 */
(function () {
  'use strict';
  const MAX_SALT = 999;
  const t = (key, vars) => (window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key, vars) : key);
  const field = document.getElementById('jizura-variation-field');
  const current = document.getElementById('jizura-variation-current');
  const nextButton = document.getElementById('jizura-variation-next');
  const resetButton = document.getElementById('jizura-variation-reset');
  if (!field || !current || !nextButton || !resetButton) return;

  let trackId = null;
  let salt = 0;
  let pending = false;

  function sharedPlaylist() {
    const state = window.AppShared && window.AppShared.state;
    return state && Array.isArray(state.playlist) ? state.playlist : [];
  }

  function render() {
    current.textContent = !trackId ? t('jizura.variationNoTrack')
      : salt ? t('jizura.variationNth', { n: salt + 1 }) : t('jizura.variationOriginal');
    nextButton.disabled = !trackId || pending;
    resetButton.hidden = !salt;
    resetButton.disabled = !trackId || pending;
  }

  function apply(id, value) {
    const v = Number.isInteger(value) && value > 0 ? value : 0;
    sharedPlaylist().forEach((entry) => { if (entry && entry.id === id) entry.jizuraSalt = v; });
    if (id === trackId) salt = v;
    render();
  }

  function send(value) {
    if (!trackId || pending || typeof SocketClient === 'undefined') return;
    const id = trackId;
    pending = true;
    render();
    SocketClient.sendWithCallback('track-jizura-salt:set', { trackId: id, salt: value }, (result) => {
      pending = false;
      if (result && result.ok) apply(result.trackId, result.salt);
      else render();
    });
  }

  nextButton.addEventListener('click', () => send(salt >= MAX_SALT ? 1 : salt + 1));
  resetButton.addEventListener('click', () => send(null));

  window.addEventListener('track:loaded', (event) => {
    const track = event.detail && event.detail.track;
    trackId = track && track.id ? String(track.id) : null;
    salt = track && Number.isInteger(track.jizuraSalt) && track.jizuraSalt > 0 ? track.jizuraSalt : 0;
    render();
  });
  if (typeof SocketClient !== 'undefined') {
    SocketClient.on('track-jizura-salt:update', (data) => {
      if (!data || typeof data.trackId !== 'string') return;
      apply(data.trackId, data.salt);
    });
  }
  window.addEventListener('i18n:change', render);
  render();
}());
