/* 程式內問題回報 — 面板端。
 *
 * 填表 → 預覽 → 送出。伺服器保存已組好的文字及選用圖片，送出時只讀該份預覽。
 *
 * 降級路徑是這個功能的一半價值：中繼沒設定、關閉、離線或被限流時，一律讓使用者
 * 「複製全文」貼到 Discord 或信件。任何情況下都不能讓使用者填完卻沒有出路。
 */
(function () {
  'use strict';

  const DRAFT_KEY = 'elitesand-feedback-draft-v1';
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);

  const dom = {
    card: document.getElementById('feedback-card'),
    modal: document.getElementById('feedback-modal'),
    helpModal: document.getElementById('help-modal'),
    modalClose: document.getElementById('feedback-modal-close'),
    openBtn: document.getElementById('feedback-open-btn'),
    launchBtn: document.getElementById('feedback-launch-btn'),
    type: document.getElementById('feedback-type'),
    suggestionText: document.getElementById('feedback-suggestion-text'),
    title: document.getElementById('feedback-title'),
    description: document.getElementById('feedback-description'),
    steps: document.getElementById('feedback-steps'),
    actual: document.getElementById('feedback-actual'),
    expected: document.getElementById('feedback-expected'),
    contact: document.getElementById('feedback-contact'),
    includeDiagnostics: document.getElementById('feedback-include-diagnostics'),
    previewBtn: document.getElementById('feedback-preview-btn'),
    clearBtn: document.getElementById('feedback-clear-btn'),
    formError: document.getElementById('feedback-form-error'),
    previewPanel: document.getElementById('feedback-preview-panel'),
    previewText: document.getElementById('feedback-preview-text'),
    previewSize: document.getElementById('feedback-preview-size'),
    submitBtn: document.getElementById('feedback-submit-btn'),
    copyBtn: document.getElementById('feedback-copy-btn'),
    backBtn: document.getElementById('feedback-back-btn'),
    status: document.getElementById('feedback-status'),
  };
  if (!dom.card || !dom.previewBtn) return;

  const FIELDS = ['type', 'title', 'description', 'steps', 'actual', 'expected', 'contact'];
  let canSubmit = false;
  // 冪等鍵：同一份報告重送要帶同一個值，中繼才不會開出第二張 issue。
  // 送出成功後才換新的——網路失敗時使用者按第二次仍是「同一份」。
  let previewId = null;
  let formRevision = 0;
  let submitting = false;
  let collecting = false;
  const images = window.FeedbackImages?.create({
    changed() {
      discardPreview();
      showFormError(null);
    },
    refresh: refreshButtons,
  });

  function refreshButtons() {
    dom.previewBtn.disabled = collecting || !!images?.busy();
    dom.submitBtn.disabled = submitting || (!!images && !images.approved());
  }

  function toast(message, type) {
    if (window.AppShared && window.AppShared.showToast) window.AppShared.showToast(message, type);
  }

  function readForm() {
    return {
      ...(images?.fields() || { schemaVersion: 1 }),
      type: dom.type.value,
      title: dom.title.value,
      description: dom.description.value,
      steps: dom.steps.value,
      actual: dom.actual.value,
      expected: dom.expected.value,
      contact: dom.contact.value,
      includeDiagnostics: !!dom.includeDiagnostics.checked,
      locale: window.I18n ? window.I18n.current() : 'zh-TW',
    };
  }

  async function collectClientDiagnostics() {
    let devices = null;
    try {
      if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
        devices = await navigator.mediaDevices.enumerateDevices();
      }
    } catch (_) { /* 靜默：列舉失敗不可阻擋問題回報 */ }

    let micPermission = 'unsupported';
    try {
      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        const status = await navigator.permissions.query({ name: 'microphone' });
        micPermission = status && typeof status.state === 'string' ? status.state : 'unknown';
      }
    } catch (_) {
      micPermission = 'error';
    }

    const playbackSnap = (window.AppShared && typeof window.AppShared.getAudioDiagnosticsSnapshot === 'function')
      ? window.AppShared.getAudioDiagnosticsSnapshot(devices)
      : { audio: null, dualAudio: null };
    const uiDiag = (window.AppShared && typeof window.AppShared.getDualAudioUiDiagnostics === 'function')
      ? window.AppShared.getDualAudioUiDiagnostics()
      : {};
    const playerDiag = (window.PlayerMode && typeof window.PlayerMode.getAudioDiagnostics === 'function')
      ? window.PlayerMode.getAudioDiagnostics()
      : null;

    const outputs = Array.isArray(devices) ? devices.filter((d) => d && d.kind === 'audiooutput') : null;
    const inputs = Array.isArray(devices) ? devices.filter((d) => d && d.kind === 'audioinput') : null;
    const independentOutputs = outputs
      ? outputs.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications').length
      : null;
    const emptyIdOutputs = outputs ? outputs.filter((d) => !d.deviceId).length : null;
    const unlabeledOutputs = outputs ? outputs.filter((d) => !d.label).length : null;

    const activeViewEl = document.querySelector('.view.is-active[data-view]');
    const parsedPort = Number(window.location.port) || (window.location.protocol === 'https:' ? 443 : 80);
    const recentErrors = (window.ErrorHandler && typeof window.ErrorHandler.getHistory === 'function')
      ? window.ErrorHandler.getHistory().slice(0, 15).map((entry) => ({
        timestamp: entry && entry.timestamp,
        source: entry && entry.source,
        message: entry && entry.message,
      }))
      : [];

    return {
      pagePort: parsedPort,
      activeMode: window.PlayerMode && window.PlayerMode.isActive?.() ? 'player' : 'live',
      activeView: activeViewEl?.dataset?.view || 'unknown',
      electronShell: Boolean(window.ElitesandShell),
      socketConnected: typeof SocketClient !== 'undefined' && typeof SocketClient.connected === 'function'
        ? SocketClient.connected() : null,
      visibilityState: document.visibilityState || 'unknown',
      audio: playbackSnap.audio ? { ...playbackSnap.audio, ...(playerDiag || {}) } : (playerDiag || null),
      dualAudio: {
        ...(playbackSnap.dualAudio || {}),
        totalAudioOutputs: outputs ? outputs.length : null,
        independentOutputs,
        emptyIdOutputs,
        unlabeledOutputs,
        totalAudioInputs: inputs ? inputs.length : null,
        micPermission,
        lastMicPromptError: uiDiag.lastMicPromptError || '',
      },
      recentErrors,
    };
  }

  async function attachSpoutDiagnostics(report) {
    if (!report.includeDiagnostics) return report;
    try {
      report.clientDiagnostics = await collectClientDiagnostics();
    } catch (_) {
      // Diagnostics are helpful but never allowed to block a user's report.
    }
    if (report.type === 'practice') {
      const diagnostics = window.PracticeDiagnostics && window.PracticeDiagnostics.snapshot();
      if (diagnostics) report.practiceDiagnostics = diagnostics;
      return report;
    }
    if (report.type !== 'spout') return report;
    try {
      const diagnostics = await window.ElitesandShell?.spout?.getIssueDiagnostics?.();
      if (diagnostics && typeof diagnostics === 'object') report.spoutDiagnostics = diagnostics;
    } catch (_) {
      // Diagnostics are helpful but never allowed to block a user's report.
    }
    return report;
  }

  // ─── 草稿：送出失敗時使用者填的東西絕不能不見 ───
  // 這段提示只對「功能建議」有意義；其他類型照原本的欄位名稱填就好。
  function syncSuggestionHint() {
    if (dom.suggestionText) dom.suggestionText.hidden = dom.type.value !== 'feature-request';
  }

  function saveDraft() {
    try {
      const draft = {};
      FIELDS.forEach((field) => { draft[field] = dom[field].value; });
      draft.includeDiagnostics = !!dom.includeDiagnostics.checked;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (_) { /* 無痕模式等環境可能拒絕寫入，草稿只是便利功能 */ }
  }

  function loadDraft() {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!draft) return;
      FIELDS.forEach((field) => { if (typeof draft[field] === 'string') dom[field].value = draft[field]; });
      if (typeof draft.includeDiagnostics === 'boolean') dom.includeDiagnostics.checked = draft.includeDiagnostics;
    } catch (_) { /* 草稿損毀就當作沒有 */ }
  }

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* 同上 */ }
  }

  // ─── 驗證錯誤：伺服器只回欄位與代碼，訊息在這裡挑既有翻譯組出來 ───
  const FIELD_LABEL_KEYS = {
    type: 'feedback.fieldType',
    title: 'feedback.fieldTitle',
    description: 'feedback.fieldDescription',
    steps: 'feedback.fieldSteps',
    actual: 'feedback.fieldActual',
    expected: 'feedback.fieldExpected',
    contact: 'feedback.fieldContact',
    schemaVersion: 'feedback.fieldSchema',
  };
  const ERROR_CODE_KEYS = {
    TOO_SHORT: 'feedback.errorTooShort',
    TOO_LONG: 'feedback.errorTooLong',
    TOO_MANY: 'feedback.errorTooMany',
    INVALID_TYPE: 'feedback.errorInvalidType',
    UNSUPPORTED_SCHEMA: 'feedback.errorUnsupportedSchema',
    PREVIEW_FAILED: 'feedback.previewFailed',
  };

  // 動態文字一律「存語意、不存字串」，切語言時才能重繪（見本檔結尾的 i18n:change）。
  // 直接把翻譯後的字塞進 textContent 是這個專案踩過的坑：畫面會卡在切換前的語言。
  let formErrors = null;   // 伺服器回的 [{ field, code }]
  let statusState = null;  // { key, vars, isError }
  let previewBytes = null; // 預覽大小，KB 文案本身要跟著語言走

  function showFormError(errors) {
    formErrors = errors && errors.length ? errors : null;
    renderFormError();
  }

  function renderFormError() {
    const message = (formErrors || [])
      .map((error) => {
        if (error.code === 'PREVIEW_FAILED' && error.field == null) return t('feedback.previewFailed');
        if (error.code === 'INVALID_IMAGES') return t('feedback.imageInvalid');
        if (error.code === 'IMAGE_PREVIEW_MISMATCH') return t('feedback.imagePreviewMismatch');
        const field = t(FIELD_LABEL_KEYS[error.field] || error.field);
        if (error.code === 'TOO_SHORT' && Number.isInteger(error.minLength) && error.minLength > 1) {
          return t('feedback.errorMinLength', { field, count: error.minLength });
        }
        return t(ERROR_CODE_KEYS[error.code] || 'feedback.errorGeneric', { field });
      })
      .join('\n');
    dom.formError.textContent = message;
    dom.formError.hidden = !message;
  }

  function setStatus(key, vars, isError) {
    statusState = key ? { key, vars: vars || {}, isError: !!isError } : null;
    renderStatus();
  }

  function renderStatus() {
    if (!statusState) {
      dom.status.textContent = '';
      dom.status.classList.remove('feedback-error');
      return;
    }
    // key 可以是單一 key 或多個 key（例如「送出失敗」＋「內容還在，可以複製」）
    const keys = Array.isArray(statusState.key) ? statusState.key : [statusState.key];
    dom.status.textContent = keys.map((key) => t(key, statusState.vars)).join(' ');
    dom.status.classList.toggle('feedback-error', statusState.isError);
  }

  // 收集中時顯示暫時文案；結束後交還給 I18n.apply()，由 data-i18n 還原成當下語言的標籤。
  function renderCollectingLabel() {
    if (collecting) {
      dom.previewBtn.textContent = t(dom.includeDiagnostics.checked ? 'feedback.collecting' : 'alertDesign.preparingPreview');
    } else if (window.I18n) {
      window.I18n.apply(dom.previewBtn);
    } else {
      dom.previewBtn.textContent = t('feedback.previewBtn');
    }
  }

  function renderPreviewSize() {
    dom.previewSize.textContent = previewBytes == null
      ? ''
      : t('feedback.previewSize', { size: Math.ceil(previewBytes / 1024) });
  }

  function showPreview(text, byteLength) {
    dom.previewText.textContent = text;
    previewBytes = byteLength;
    renderPreviewSize();
    dom.previewPanel.hidden = false;
    // 中繼沒啟用時不是隱藏按鈕，而是明說原因並留下複製路徑——
    // 隱藏按鈕會讓使用者以為功能壞了。
    dom.submitBtn.hidden = !canSubmit;
    setStatus(canSubmit ? null : 'feedback.relayDisabled');
    dom.previewText.focus();
  }

  // 預覽失敗（非欄位驗證問題）也走同一套 errors 結構，才能一起隨語言重繪。
  const PREVIEW_FAILED_ERROR = [{ field: null, code: 'PREVIEW_FAILED' }];

  function discardPreview() {
    dom.previewPanel.hidden = true;
    retirePreview();
  }

  // A completed or expired submission still needs its status and copy controls.
  function retirePreview() {
    formRevision++;
    previewId = null;
    dom.submitBtn.hidden = true;
    images?.resetReview();
  }

  async function requestPreview() {
    if (collecting || images?.busy()) return;
    discardPreview();
    const revision = formRevision;
    showFormError(null);
    dom.previewBtn.disabled = true;
    // 第一次預覽要實際探測 yt-dlp 與 FFmpeg，可能要兩三秒。沒有這行提示的話
    // 使用者只會看到一顆按不動的按鈕，會以為壞了。
    // 收集中的暫時文案不寫回 textContent 之外的狀態；還原時直接重跑 I18n.apply()，
    // 這樣即使使用者在請求進行中切換語言，按鈕也會回到「當下語言」的正確標籤。
    collecting = true;
    renderCollectingLabel();
    try {
      const report = await attachSpoutDiagnostics(readForm());
      const response = await PinAuth.fetchWithPin('/api/feedback/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report),
      });
      const data = await response.json().catch(() => null);
      if (revision !== formRevision) return;
      if (!response.ok || !data || !data.ok) {
        showFormError(data && data.errors ? data.errors : PREVIEW_FAILED_ERROR);
        return;
      }
      previewId = typeof data.previewId === 'string' && data.previewId ? data.previewId : null;
      canSubmit = !!data.canSubmit && !!previewId;
      if (images && !images.review(data.attachments, canSubmit)) {
        discardPreview();
        showFormError([{ field: 'attachments', code: 'IMAGE_PREVIEW_MISMATCH' }]);
        return;
      }
      showPreview(data.preview, data.byteLength);
    } catch (_) {
      if (revision === formRevision) showFormError(PREVIEW_FAILED_ERROR);
    } finally {
      collecting = false;
      refreshButtons();
      renderCollectingLabel();
    }
  }

  const SUBMIT_ERROR_KEYS = {
    RATE_LIMITED: 'feedback.errorRateLimited',
    NETWORK_ERROR: 'feedback.errorNetwork',
    PAYLOAD_TOO_LARGE: 'feedback.errorTooLarge',
    ATTACHMENTS_UNAVAILABLE: 'feedback.imagesUnavailable',
  };

  async function submitReport() {
    if (submitting || dom.previewPanel.hidden || !previewId || (images && !images.approved())) return;
    const submittedPreview = previewId;
    submitting = true;
    dom.submitBtn.disabled = true;
    setStatus('feedback.submitting');
    const pendingStatus = statusState;
    try {
      const response = await PinAuth.fetchWithPin('/api/feedback/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ previewId: submittedPreview, ...(images?.hasImages() ? { confirmImages: true } : {}) }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data && data.ok) {
        if (previewId === submittedPreview) {
          clearDraft();
          images?.clear();
          retirePreview();
          setStatus('feedback.submitted', { id: data.reportId });
        } else if (statusState === pendingStatus) {
          // The old request is done, but a replacement draft has taken over.
          setStatus(null);
        }
        toast(t('feedback.submitted', { id: data.reportId }), 'success');
        return;
      }
      if (previewId !== submittedPreview) {
        if (statusState === pendingStatus) setStatus(null);
        return;
      }
      const code = (data && data.code) || 'BACKEND_UNAVAILABLE';
      if (code === 'PREVIEW_REQUIRED' || code === 'IMAGE_CONSENT_REQUIRED') {
        retirePreview();
        setStatus(['feedback.previewRequired', 'feedback.fallbackCopy'], null, true);
        return;
      }
      if (code === 'DISABLED') {
        retirePreview();
        setStatus('feedback.relayDisabled', null, true);
        return;
      }
      setStatus([SUBMIT_ERROR_KEYS[code] || 'feedback.errorBackend', 'feedback.fallbackCopy'], null, true);
    } catch (_) {
      if (previewId === submittedPreview) setStatus(['feedback.errorNetwork', 'feedback.fallbackCopy'], null, true);
      else if (statusState === pendingStatus) setStatus(null);
    } finally {
      submitting = false;
      refreshButtons();
    }
  }

  async function copyPreview() {
    const text = dom.previewText.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      toast(t('feedback.copied'), 'success');
    } catch (_) {
      // Permission prompts can outlive the preview that was copied.
      if (dom.previewPanel.hidden || dom.previewText.textContent !== text) return;
      const range = document.createRange();
      range.selectNodeContents(dom.previewText);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘C' : 'Ctrl+C';
      toast(t('feedback.copyManual', { shortcut }), 'warning');
    }
  }

  function clearForm() {
    images?.clear();
    FIELDS.forEach((field) => {
      if (dom[field].tagName === 'SELECT') dom[field].selectedIndex = 0;
      else dom[field].value = '';
    });
    dom.includeDiagnostics.checked = true;
    showFormError(null);
    setStatus(null);
    previewBytes = null;
    discardPreview();
    clearDraft();
    syncSuggestionHint();
  }

  // select 在部分瀏覽器只發 change 不發 input，兩個都接才不會漏存問題類型。
  FIELDS.forEach((field) => {
    dom[field].addEventListener('input', () => { discardPreview(); saveDraft(); });
    dom[field].addEventListener('change', () => { discardPreview(); saveDraft(); });
  });
  dom.type.addEventListener('input', syncSuggestionHint);
  dom.type.addEventListener('change', syncSuggestionHint);
  dom.includeDiagnostics.addEventListener('change', () => { discardPreview(); saveDraft(); });
  dom.previewBtn.addEventListener('click', requestPreview);
  dom.clearBtn.addEventListener('click', clearForm);
  dom.submitBtn.addEventListener('click', submitReport);
  dom.copyBtn.addEventListener('click', copyPreview);
  dom.backBtn.addEventListener('click', () => {
    discardPreview();
    dom.title.focus();
  });

  // ─── Modal 開關：各入口共用同一份表單狀態 ───
  let helpTrigger = null;
  function openModal() {
    if (!dom.modal) return;
    dom.modal.hidden = false;
    dom.title.focus();
  }
  function closeModal() {
    if (!dom.modal) return;
    if (images?.hasImages()) discardPreview();
    images?.clear();
    dom.modal.hidden = true;
    if (helpTrigger) {
      const trigger = helpTrigger;
      helpTrigger = null;
      // 下一個任務再還原說明，避免同一次 Escape 也把說明一起關掉。
      setTimeout(() => {
        if (!dom.modal.hidden) return;
        dom.helpModal.hidden = false;
        trigger.focus();
      }, 0);
    }
  }
  // An entry can move between Help and the panel without stacking dialogs.
  const triggers = new Set([dom.openBtn, dom.launchBtn, ...document.querySelectorAll('[data-official-feedback]')]);
  for (const trigger of triggers) {
    trigger?.addEventListener('click', () => {
      if (dom.helpModal?.contains(trigger)) {
        helpTrigger = trigger;
        dom.helpModal.hidden = true;
      }
      openModal();
    });
  }
  if (dom.modalClose) dom.modalClose.addEventListener('click', closeModal);
  if (dom.modal) {
    dom.modal.addEventListener('click', (event) => { if (event.target === dom.modal) closeModal(); });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !dom.modal || dom.modal.hidden) return;
    closeModal();
  });

  // 切換語言時重繪所有動態文字。專案裡每個有動態文字的模組都做同一件事
  // （app-twitch、app-playlist、error-handler…），漏掉的話畫面會一半日文一半中文。
  window.addEventListener('i18n:change', () => {
    images?.render();
    renderFormError();
    renderStatus();
    renderPreviewSize();
    renderCollectingLabel();
  });

  loadDraft();
  syncSuggestionHint();

  // ─── 上次未正常關閉的提示 ───
  // 刻意只有「查看內容」與「不用了」，**沒有「直接傳送」**：直接傳送等於在使用者
  // 沒看過內容的情況下送出診斷，違反 EULA 第七條第 6 項寫的「送出前會顯示實際將
  // 傳送的完整內容供你確認」。要送就走跟手動回報一模一樣的預覽流程。
  const CRASH_HANDLED_KEY = 'elitesand-crash-handled-v1';

  function crashAlreadyHandled(eventKey) {
    try { return localStorage.getItem(CRASH_HANDLED_KEY) === String(eventKey); } catch (_) { return false; }
  }
  function markCrashHandled(eventKey) {
    // 記的是「哪一次當機已經處理過」而不是布林值：下次真的又當機（不同的
    // previousStartedAt）仍然會問，但同一次事件重整頁面不會一直跳。
    try { localStorage.setItem(CRASH_HANDLED_KEY, String(eventKey)); } catch (_) { /* 無痕模式 */ }
  }

  // 共用的預填開啟：當機／更新失敗都走同一條路——預填、其餘欄位留給使用者補充，
  // 一律要按預覽才送得出去，絕不因為是「自動偵測到的問題」就跳過確認。
  function openPrefilled({ type, title, actual, includeDiagnostics = true } = {}) {
    discardPreview();
    images?.clear();
    if (type) dom.type.value = type;
    syncSuggestionHint();
    if (title && !dom.title.value.trim()) dom.title.value = title;
    if (actual && !dom.actual.value.trim()) dom.actual.value = actual;
    if (includeDiagnostics) dom.includeDiagnostics.checked = true;
    saveDraft();
    if (window.I18n) window.I18n.apply(dom.modal);
    openModal();
    dom.description.focus();
  }

  // 提示條不是對話框，但跟使用條款、元件安裝、新手歡迎同時出現會讓第一次打開的人不知道先看哪個：
  // 等畫面上沒有其他對話框（導覽歡迎畫面也算）再出來，最多等兩分鐘
  function whenNoDialog(cb, startedAt = Date.now()) {
    const tour = window.OnboardingTour;
    // 這支比 onboarding-tour.js 早載入：導覽還沒出現時也要等它（最多 10 秒），不然第一輪檢查就直接放行了
    const tourPending = !tour ? Date.now() - startedAt < 10000
      : typeof tour.firstRunSettled === 'function' && !tour.firstRunSettled();
    const pinPending = document.documentElement.dataset.pinOnboarding === 'pending';
    const busy = tourPending || pinPending || Array.from(document.querySelectorAll('[aria-modal="true"]'))
      .some((el) => !el.hidden && el.getClientRects().length);
    if (busy && Date.now() - startedAt < 2 * 60 * 1000) { setTimeout(() => whenNoDialog(cb, startedAt), 1500); return; }
    cb();
  }

  function showCrashBanner(eventKey) {
    const banner = document.getElementById('crash-banner');
    if (!banner) return;
    whenNoDialog(() => revealCrashBanner(banner, eventKey));
  }

  function revealCrashBanner(banner, eventKey) {
    banner.hidden = false;
    const finish = () => { banner.hidden = true; markCrashHandled(eventKey); };
    document.getElementById('crash-review')?.addEventListener('click', () => {
      finish();
      openPrefilled({ type: 'app-error', title: t('crash.prefillTitle'), actual: t('crash.prefillActual') });
    }, { once: true });
    document.getElementById('crash-dismiss')?.addEventListener('click', finish, { once: true });
  }

  // 更新套用失敗的回報入口：呼叫端（app-restart-update-check.js）只負責在失敗時
  // 顯示 banner，實際預填/送出仍全部走這裡同一套「先預覽才送出」的流程。
  function showUpdateFailBanner({ title, actual } = {}) {
    const banner = document.getElementById('update-fail-banner');
    if (!banner) return;
    banner.hidden = false;
    const finish = () => { banner.hidden = true; };
    document.getElementById('update-fail-review')?.addEventListener('click', () => {
      finish();
      openPrefilled({ type: 'app-error', title, actual });
    }, { once: true });
    document.getElementById('update-fail-dismiss')?.addEventListener('click', finish, { once: true });
  }

  window.AppFeedback = Object.freeze({ showUpdateFailBanner,
    openPracticeReport: () => openPrefilled({ type: 'practice', title: t('feedback.practicePrefillTitle') }) });

  // 先問一次中繼狀態，讓「送出」按鈕在預覽前就決定好要不要出現。
  fetch('/api/feedback/status', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      canSubmit = !!(data && data.enabled);
      if (!data || !data.lastSessionCrashed) return;
      const eventKey = data.lastSessionStartedAt || 'unknown';
      if (!crashAlreadyHandled(eventKey)) showCrashBanner(eventKey);
    })
    .catch(() => { canSubmit = false; });
})();
