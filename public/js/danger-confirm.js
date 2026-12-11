/**
 * 直播中的破壞性操作確認。
 *
 * 不使用瀏覽器原生 confirm，讓確認留在面板內，並把每次操作的實際影響明確列出。
 * 高風險動作要求輸入動作名稱；一般確認用 PanelConfirm，維持相同的鍵盤與焦點行為。
 */
(function () {
  'use strict';
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;

  const modal = document.getElementById('danger-confirm-modal');
  const title = document.getElementById('danger-confirm-title');
  const summary = document.getElementById('danger-confirm-summary');
  const impact = document.getElementById('danger-confirm-impact');
  const phraseText = document.getElementById('danger-confirm-phrase');
  const input = document.getElementById('danger-confirm-input');
  const inputField = document.getElementById('danger-confirm-input-field');
  const cancel = document.getElementById('danger-confirm-cancel');
  const submit = document.getElementById('danger-confirm-submit');
  // 選用：第三顆按鈕與按鈕上方的提醒句（PanelConfirm.choose）。缺少時一般確認照常運作。
  const alternate = document.getElementById('danger-confirm-alternate');
  const warning = document.getElementById('danger-confirm-warning');

  let pending = null;
  let expectedPhrase = '';
  let requiresPhrase = true;
  let previousFocus = null;

  function close(accepted) {
    if (!pending) return;
    if (alternate) { alternate.hidden = true; alternate.textContent = ''; }
    if (warning) { warning.hidden = true; warning.textContent = ''; }
    const resolve = pending;
    pending = null;
    modal.hidden = true;
    input.value = '';
    submit.disabled = true;
    expectedPhrase = '';
    requiresPhrase = true;
    inputField.hidden = false;
    modal.classList.remove('is-neutral');
    const focusTarget = previousFocus;
    previousFocus = null;
    if (focusTarget && document.contains(focusTarget)) focusTarget.focus();
    resolve(accepted);
  }

  function inputMatches() {
    return !requiresPhrase || input.value.trim() === expectedPhrase;
  }

  function updateSubmitState() {
    submit.disabled = !inputMatches();
  }

  function request(options) {
    if (!modal || !title || !summary || !impact || !phraseText || !input || !inputField || !cancel || !submit) {
      // 寧可不執行，也不要在彈窗資源意外缺失時退回瀏覽器原生確認。
      return Promise.resolve(false);
    }
    if (pending) return Promise.resolve(false);

    const config = options && typeof options === 'object' ? options : {};
    const signal = config.signal;
    if (signal?.aborted) return Promise.resolve(false);
    requiresPhrase = config.requirePhrase !== false;
    expectedPhrase = requiresPhrase ? tr(String(config.phrase || '確認').trim()) : '';
    if (requiresPhrase && !expectedPhrase) return Promise.resolve(false);

    title.textContent = tr(String(config.title || '確認此操作'));
    summary.textContent = tr(String(config.summary || '這個動作會變更資料。'));
    impact.textContent = tr(String(config.impact || '請確認這正是你要做的動作。'));
    input.value = '';
    inputField.hidden = !requiresPhrase;
    modal.classList.toggle('is-neutral', config.tone === 'neutral');
    phraseText.textContent = expectedPhrase;
    input.placeholder = requiresPhrase ? t('common.enterPhrase', { phrase: expectedPhrase }) : '';
    submit.textContent = tr(String(config.confirmLabel || (requiresPhrase ? expectedPhrase : '確認')));
    submit.disabled = requiresPhrase;
    previousFocus = document.activeElement;
    modal.hidden = false;
    return new Promise((resolve) => {
      const onAbort = () => {
        if (pending === settle) close(false);
      };
      const settle = (accepted) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(accepted);
      };
      pending = settle;
      signal?.addEventListener('abort', onAbort, { once: true });
      requestAnimationFrame(() => {
        if (pending === settle) (requiresPhrase ? input : submit).focus();
      });
    });
  }

  // 三選一：resolve 'primary'（確認鍵）、'alternate'（第三顆）或 null（取消／Esc／點背景）。
  // warning 有內容時以醒目文字放在按鈕正上方，只是提醒、不會擋住操作。
  function choose(options) {
    const config = options && typeof options === 'object' ? options : {};
    if (!alternate || !warning || pending) return Promise.resolve(null);
    const result = request({ ...config, requirePhrase: false, tone: config.tone || 'neutral' });
    if (!pending) return result.then(() => null);
    alternate.textContent = tr(String(config.alternateLabel || ''));
    alternate.hidden = !config.alternateLabel;
    const text = config.warning ? tr(String(config.warning)) : '';
    warning.textContent = text;
    warning.hidden = !text;
    // 正在播放／直播中時，Enter 不該直接觸發重新啟動：焦點改放在較安全的那顆。
    if (config.focusAlternate && config.alternateLabel) requestAnimationFrame(() => requestAnimationFrame(() => alternate.focus()));
    return result.then((value) => (value === 'alternate' ? 'alternate' : value === true ? 'primary' : null));
  }

  function requestSimple(options) {
    const config = options && typeof options === 'object' ? options : {};
    return request({ ...config, requirePhrase: false, tone: config.tone || 'neutral' });
  }

  cancel.addEventListener('click', () => close(false));
  if (alternate) alternate.addEventListener('click', () => close('alternate'));
  submit.addEventListener('click', () => {
    if (inputMatches()) close(true);
  });
  input.addEventListener('input', updateSubmitState);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && inputMatches()) {
      event.preventDefault();
      close(true);
    }
  });
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close(false);
  });
  document.addEventListener('keydown', (event) => {
    if (!pending || event.key !== 'Escape') return;
    event.preventDefault();
    close(false);
  });

  window.DangerConfirm = { request };
  window.PanelConfirm = { request: requestSimple, choose };
})();
