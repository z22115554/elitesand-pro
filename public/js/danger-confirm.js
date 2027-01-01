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

  const MAX_QUEUE = 20;
  const queue = [];
  let pending = null;
  let expectedPhrase = '';
  let requiresPhrase = true;
  let previousFocus = null;

  function hasCoreDom() {
    return Boolean(modal && title && summary && impact && phraseText && input && inputField && cancel && submit);
  }

  function resetFields() {
    if (alternate) { alternate.hidden = true; alternate.textContent = ''; }
    if (warning) { warning.hidden = true; warning.textContent = ''; }
    input.value = '';
    submit.disabled = true;
    expectedPhrase = '';
    requiresPhrase = true;
    inputField.hidden = false;
    modal.classList.remove('is-neutral');
  }

  function showModalDialog() {
    modal.hidden = false;
    if (typeof modal.showModal === 'function' && !modal.open) {
      try { modal.showModal(); } catch (_) { /* 測試替身或已開啟時沿用 hidden = false */ }
    }
  }

  function closeModalDialog() {
    if (typeof modal.close === 'function' && modal.open) {
      try { modal.close(); } catch (_) { /* 靜默 */ }
    }
    modal.hidden = true;
  }

  function openEntry(entry) {
    pending = entry;
    requiresPhrase = entry.requirePhrase;
    expectedPhrase = entry.expectedPhrase;
    title.textContent = tr(String(entry.title || '確認此操作'));
    summary.textContent = tr(String(entry.summary || '這個動作會變更資料。'));
    impact.textContent = tr(String(entry.impact || '請確認這正是你要做的動作。'));
    input.value = '';
    inputField.hidden = !requiresPhrase;
    modal.classList.toggle('is-neutral', entry.tone === 'neutral');
    phraseText.textContent = expectedPhrase;
    input.placeholder = requiresPhrase ? t('common.enterPhrase', { phrase: expectedPhrase }) : '';
    submit.textContent = tr(String(entry.confirmLabel || (requiresPhrase ? expectedPhrase : '確認')));
    submit.disabled = requiresPhrase;
    if (entry.isChoose && alternate) {
      alternate.textContent = tr(String(entry.alternateLabel || ''));
      alternate.hidden = !entry.alternateLabel;
    }
    if (warning) {
      const text = entry.warning ? tr(String(entry.warning)) : '';
      warning.textContent = text;
      warning.hidden = !text;
    }
    showModalDialog();
    requestAnimationFrame(() => {
      if (pending !== entry) return;
      if (entry.isChoose && entry.focusAlternate && entry.alternateLabel) {
        alternate.focus();
        return;
      }
      (requiresPhrase ? input : entry.focusCancel ? cancel : submit).focus();
    });
  }

  function close(accepted) {
    if (!pending) return;
    const current = pending;
    pending = null;
    resetFields();

    let next = null;
    while (queue.length > 0) {
      const candidate = queue.shift();
      if (candidate.signal?.aborted) {
        candidate.settle(false);
        continue;
      }
      next = candidate;
      break;
    }

    if (next) {
      openEntry(next);
    } else {
      closeModalDialog();
      const focusTarget = previousFocus;
      previousFocus = null;
      if (focusTarget && document.contains(focusTarget)) focusTarget.focus();
    }

    current.settle(accepted);
  }

  // 確認詞在組字中可能已吻合；選字或取消組字後仍須另按一次。
  function isPhraseCompositionOrRepeat(event) {
    return requiresPhrase && event.target === input && (event.isComposing || event.keyCode === 229 || event.repeat);
  }

  function inputMatches() {
    return !requiresPhrase || input.value.trim() === expectedPhrase;
  }

  function updateSubmitState() {
    submit.disabled = !inputMatches();
  }

  function enqueueConfirm(options, isChoose) {
    const cancelledValue = isChoose ? null : false;
    if (!hasCoreDom() || (isChoose && (!alternate || !warning))) {
      // 寧可不執行，也不要在彈窗資源意外缺失時退回瀏覽器原生確認。
      return Promise.resolve(cancelledValue);
    }

    const config = options && typeof options === 'object' ? options : {};
    const signal = config.signal;
    if (signal?.aborted) return Promise.resolve(cancelledValue);

    const reqPhrase = isChoose ? false : config.requirePhrase !== false;
    const phrase = reqPhrase ? tr(String(config.phrase || '確認').trim()) : '';
    if (reqPhrase && !phrase) return Promise.resolve(false);

    if (pending && queue.length >= MAX_QUEUE) return Promise.resolve(cancelledValue);

    return new Promise((resolve) => {
      let settled = false;
      const entry = {
        isChoose,
        requirePhrase: reqPhrase,
        expectedPhrase: phrase,
        title: config.title,
        summary: config.summary,
        impact: config.impact,
        confirmLabel: config.confirmLabel,
        tone: isChoose ? (config.tone || 'neutral') : config.tone,
        alternateLabel: config.alternateLabel,
        warning: config.warning,
        focusAlternate: Boolean(config.focusAlternate),
        focusCancel: Boolean(config.focusCancel),
        signal,
        onAbort: null,
        settle(rawValue) {
          if (settled) return;
          settled = true;
          if (signal && entry.onAbort) signal.removeEventListener('abort', entry.onAbort);
          if (isChoose) {
            resolve(rawValue === 'alternate' ? 'alternate' : rawValue === true ? 'primary' : null);
          } else {
            resolve(rawValue);
          }
        },
      };

      if (signal) {
        entry.onAbort = () => {
          if (pending === entry) {
            close(false);
            return;
          }
          const index = queue.indexOf(entry);
          if (index !== -1) {
            queue.splice(index, 1);
            entry.settle(false);
          }
        };
        signal.addEventListener('abort', entry.onAbort, { once: true });
      }

      if (pending) {
        queue.push(entry);
      } else {
        previousFocus = document.activeElement;
        openEntry(entry);
      }
    });
  }

  function request(options) {
    return enqueueConfirm(options, false);
  }

  // 三選一：resolve 'primary'（確認鍵）、'alternate'（第三顆）或 null（取消／Esc／點背景）。
  // warning 有內容時以醒目文字放在按鈕正上方，只是提醒、不會擋住操作。
  function choose(options) {
    return enqueueConfirm(options, true);
  }

  function requestSimple(options) {
    const config = options && typeof options === 'object' ? options : {};
    return enqueueConfirm({ ...config, requirePhrase: false, tone: config.tone || 'neutral' }, false);
  }

  if (cancel) cancel.addEventListener('click', () => close(false));
  if (alternate) alternate.addEventListener('click', () => { if (pending?.isChoose) close('alternate'); });
  if (submit) submit.addEventListener('click', () => {
    if (inputMatches()) close(true);
  });
  if (input) input.addEventListener('input', updateSubmitState);
  if (input) input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !isPhraseCompositionOrRepeat(event) && inputMatches()) {
      event.preventDefault();
      close(true);
    }
  });
  if (modal) modal.addEventListener('click', (event) => {
    if (event.target === modal) close(false);
  });
  if (modal) modal.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!pending || isPhraseCompositionOrRepeat(event)) return;
    close(false);
  });
  document.addEventListener('keydown', (event) => {
    if (!pending || event.key !== 'Escape' || isPhraseCompositionOrRepeat(event)) return;
    event.preventDefault();
    close(false);
  });

  window.DangerConfirm = { request };
  window.PanelConfirm = { request: requestSimple, choose };
})();
