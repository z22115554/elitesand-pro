(function () {
  'use strict';

  const el = (id) => document.getElementById(`christmas-card-${id}`);
  const t = (key, vars) => I18n.t(`christmas.cards.${key}`, vars);
  const desktop = window.ElitesandShell?.christmasCards;
  const canvas = el('signature');
  const pen = canvas.getContext('2d');
  const recipient = el('recipient');
  const lineInput = el('line');
  const session = el('session');
  let state;
  let selected = '';
  let sessionStartedAt;
  let busy = false;
  let sending = false;
  let greetingRevision = 0;
  let pointer = null;
  let dirty = false;
  let signatureVersion = 0;
  let pendingSignatureVersion = null;
  let signatureInput;
  let plateToken = 0;
  let lastPlateKey = '';
  let lastTextKey = '';
  let lyricPollTimer = 0;
  let previewNodes = null;
  let measureCtx = null;
  let trackKey;
  let cutoffTimer;

  function message(key, vars) { el('status').textContent = key ? t(key, vars) : ''; }

  function request(action, data) {
    return new Promise((resolve) => SocketClient.sendWithCallback(`christmas:cards:${action}`, data, resolve, { reportTransportError: false }));
  }

  function previewDate() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  }

  function isPreviewVisible() {
    const stage = el('preview-stage');
    return !!(stage && stage.offsetParent !== null && !document.hidden);
  }

  const CARD_FONT = 'Georgia, "Noto Serif CJK TC", "Yu Mincho", Batang, serif';
  function measureTextWidth(value, size) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    if (!measureCtx) return value.length * size;
    measureCtx.font = `${size}px ${CARD_FONT}`;
    return measureCtx.measureText(value).width * 1.06;
  }

  function ensurePreviewNodes(stage) {
    if (previewNodes && previewNodes.card.isConnected) return previewNodes;
    const card = document.createElement('div');
    card.className = 'christmas-card-preview-card';
    const plateSlot = document.createElement('div');
    plateSlot.className = 'christmas-card-preview-plate';
    const layer = document.createElement('div');
    layer.className = 'christmas-card-preview-layer';
    const nameEl = document.createElement('div');
    nameEl.className = 'christmas-card-preview-slot christmas-card-preview-name';
    const lineEl = document.createElement('div');
    lineEl.className = 'christmas-card-preview-slot christmas-card-preview-line';
    const metaEl = document.createElement('div');
    metaEl.className = 'christmas-card-preview-slot christmas-card-preview-meta';
    const titleEl = document.createElement('div');
    titleEl.className = 'christmas-card-preview-title';
    const dateEl = document.createElement('div');
    dateEl.className = 'christmas-card-preview-date';
    metaEl.append(titleEl, dateEl);
    layer.append(nameEl, lineEl, metaEl);
    card.append(plateSlot, layer);
    stage.replaceChildren(card);
    previewNodes = { card, plateSlot, nameEl, lineEl, titleEl, dateEl };
    return previewNodes;
  }

  function applyFittedText(node, value, options) {
    if (!value) {
      node.textContent = '';
      node.hidden = true;
      return;
    }
    node.hidden = false;
    const fitted = typeof ChristmasCardArt?.fitText === 'function'
      ? ChristmasCardArt.fitText(value, { ...options, measure: measureTextWidth })
      : { size: options.minSize, lines: [value] };
    node.style.fontSize = `${(fitted.size / 12).toFixed(3)}cqi`;
    node.textContent = fitted.lines.join('\n');
  }

  function resolvePreviewData() {
    const playback = AppShared.christmasCardPlayback?.() || {};
    const track = playback.track;
    const rawStyle = el('style')?.value || 'classic';
    const style = rawStyle === 'random' ? 'classic' : rawStyle;
    const customLine = lineInput?.value.trim() || '';
    const hasPlayingSong = !!(playback.playing && track);
    const name = recipient.value.trim() || (hasPlayingSong ? track?.requestedBy?.name : '') || t('previewSampleName');
    const title = hasPlayingSong ? (track.title || '') : '';
    const liveLyric = hasPlayingSong && typeof ChristmasCardLyrics?.currentLine === 'function'
      ? ChristmasCardLyrics.currentLine(track, playback.adjustedMs) : '';
    const isPlaceholder = !customLine && !liveLyric;
    const line = customLine || liveLyric || t('previewSampleLine');
    const number = hasPlayingSong ? Math.max(1, activeCards().length + 1) : null;
    const useSig = !!el('use-signature')?.checked;
    const sigKey = useSig ? (dirty ? `dirty:${signatureVersion}` : (signatureInput || '')) : '';
    const date = previewDate();
    const locale = I18n.current();
    return {
      style,
      useSig,
      name,
      title,
      line,
      isPlaceholder,
      dateText: number ? `${date}   ·   ${t('number', { n: number })}` : date,
      plateKey: `${style}\0${sigKey}\0${locale}`,
      textKey: `${style}\0${name}\0${title}\0${line}\0${isPlaceholder ? '1' : '0'}\0${date}\0${number ?? ''}\0${locale}`,
    };
  }

  async function renderPreviewPlate(nodes, data, { force = false } = {}) {
    if (!force && data.plateKey === lastPlateKey) return;
    lastPlateKey = data.plateKey;
    const token = ++plateToken;
    const sig = data.useSig ? (dirty ? canvas.toDataURL('image/png') : (signatureInput || '')) : '';
    try {
      const img = await ChristmasCardArt.picture(
        { name: '', title: '', line: '', date: '', style: data.style, number: null },
        { signature: sig, t },
      );
      if (token !== plateToken) return;
      img.className = 'christmas-card-preview-plate';
      nodes.plateSlot.replaceChildren(img);
    } catch (_) {
      lastPlateKey = '';
    }
  }

  function renderPreview({ force = false } = {}) {
    const stage = el('preview-stage');
    if (!stage || typeof ChristmasCardArt?.picture !== 'function') return;
    if (!force && !isPreviewVisible()) return;
    const nodes = ensurePreviewNodes(stage);
    const data = resolvePreviewData();
    nodes.card.dataset.cardStyle = data.style;
    renderPreviewPlate(nodes, data, { force });
    if (!force && data.textKey === lastTextKey) return;
    lastTextKey = data.textKey;
    applyFittedText(nodes.nameEl, data.name, { width: 910, maxLines: 2, maxSize: 94, minSize: 32 });
    applyFittedText(nodes.lineEl, data.line, { width: 903, maxLines: 8, height: 360, maxSize: 79, minSize: 26 });
    nodes.lineEl.classList.toggle('is-placeholder', data.isPlaceholder);
    applyFittedText(nodes.titleEl, data.title, { width: 860, maxLines: 2, maxSize: 45, minSize: 24 });
    applyFittedText(nodes.dateEl, data.dateText, { width: 740, maxLines: 1, maxSize: 30, minSize: 20 });
  }

  function syncLivePreviewTimer() {
    const playback = AppShared.christmasCardPlayback?.() || {};
    const customLine = lineInput?.value.trim() || '';
    const shouldPoll = isPreviewVisible() && !!(playback.playing && playback.track) && !customLine
      && typeof ChristmasCardLyrics?.currentLine === 'function';
    if (shouldPoll && !lyricPollTimer) {
      lyricPollTimer = setInterval(() => {
        if (!isPreviewVisible()) { syncLivePreviewTimer(); return; }
        renderPreview();
      }, 250);
    } else if (!shouldPoll && lyricPollTimer) {
      clearInterval(lyricPollTimer);
      lyricPollTimer = 0;
    }
  }

  function schedulePreview(options) {
    renderPreview(options);
    syncLivePreviewTimer();
  }

  function updateSend() {
    const playback = AppShared.christmasCardPlayback();
    const track = playback.track;
    const key = track?.entryId || track?.id;
    if (key !== trackKey) { recipient.value = ''; trackKey = key; }
    const fallback = track?.requestedBy?.name || '';
    recipient.placeholder = fallback || t('recipientPlaceholder');
    const customLine = lineInput?.value.trim() || '';
    const hasPlayingSong = !!(playback.playing && track);
    const hasName = !!(recipient.value.trim() || (hasPlayingSong && fallback));
    const reason = !customLine && !hasPlayingSong ? 'playingOrCustom' : !hasName ? 'recipientMissing' : '';
    const sendBtn = el('send');
    sendBtn.disabled = !state?.active || sending || busy || !!reason;
    sendBtn.textContent = t(customLine ? 'sendCustom' : 'send');
    delete sendBtn.dataset.i18n;
    el('send-hint').textContent = reason ? t(reason) : '';
    const names = new Set((AppShared.state.playlist || []).map((item) => item.requestedBy?.name).filter(Boolean));
    for (const card of state?.cards || []) if (card.session === state.current) names.add(card.name);
    el('names').replaceChildren(...[...names].map((name) => new Option(name, name)));
    schedulePreview();
  }

  function activeCards() {
    return state?.cards.filter((card) => card.session === (selected || state.current)) || [];
  }

  function updateActions() {
    const hasCards = activeCards().length > 0;
    el('live').hidden = state?.active === false;
    if (el('urls')) el('urls').hidden = state?.active === false;
    el('ended').hidden = state?.active !== false;
    el('wall').hidden = state?.active === false;
    el('wall').disabled = !state?.active || busy || (!state.wall && !hasCards);
    el('wall').textContent = t(state?.wall ? 'stopWall' : 'startWall');
    delete el('wall').dataset.i18n;
    el('export').disabled = !state || busy || !hasCards;
    el('generate').disabled = !state || busy || !!(selected && selected !== state.current);
    updateSend();
  }

  function button(key, onClick, danger = false) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `btn btn-sm${danger ? ' btn-danger' : ''}`;
    node.textContent = t(key);
    node.addEventListener('click', onClick);
    return node;
  }

  const cardRows = new Map();

  function makeCardRow(id) {
    const row = document.createElement('li');
    row.className = 'christmas-card-entry';
    const label = document.createElement('label');
    label.htmlFor = `xmas-line-${id}`;
    label.dataset.i18nSkip = '';
    const textarea = document.createElement('textarea');
    textarea.className = 'input';
    textarea.id = label.htmlFor;
    textarea.maxLength = 1000;
    textarea.rows = 2;
    const actions = document.createElement('div');
    actions.className = 'christmas-card-entry-actions';
    const save = button('saveLine', () => change('edit', { id, line: textarea.value.trim() }));
    const remove = button('delete', () => change('edit', { id, line: null }), true);
    const entry = { row, label, textarea, save, remove, savedLine: '' };
    textarea.addEventListener('input', () => updateCardSave(entry));
    actions.append(save, remove);
    row.append(label, textarea, actions);
    return entry;
  }

  function updateCardSave({ save, textarea, savedLine }) {
    const line = textarea.value.trim();
    save.disabled = !line || line === savedLine;
  }

  function renderList() {
    const list = el('list');
    const cards = activeCards();
    const ids = new Set(cards.map((card) => card.id));
    for (const [id, entry] of cardRows) {
      if (!ids.has(id)) {
        entry.row.remove();
        cardRows.delete(id);
      }
    }
    if (!cards.length) {
      const empty = document.createElement('li');
      empty.className = 'bgm-track-empty';
      empty.textContent = t('emptyList');
      list.replaceChildren(empty);
      return;
    }
    if (list.firstElementChild?.className === 'bgm-track-empty') list.firstElementChild.remove();
    let next = list.firstElementChild;
    for (const { id, name, title, number, line } of cards) {
      const entry = cardRows.get(id) || makeCardRow(id);
      cardRows.set(id, entry);
      const label = [name, title, number ? t('number', { n: number }) : ''].filter(Boolean).join(' · ');
      if (entry.label.textContent !== label) entry.label.textContent = label;
      const saveLabel = t('saveLine'), removeLabel = t('delete');
      if (entry.save.textContent !== saveLabel) entry.save.textContent = saveLabel;
      if (entry.remove.textContent !== removeLabel) entry.remove.textContent = removeLabel;
      // Keep the editor itself (focus, selection and IME), and only replace text
      // when it still matches the last server value. Saving a draft remains explicit.
      if (entry.textarea.value.trim() === entry.savedLine && entry.savedLine !== line) entry.textarea.value = line;
      entry.savedLine = line;
      updateCardSave(entry);
      if (entry.row !== next) list.insertBefore(entry.row, next);
      next = entry.row.nextElementSibling;
    }
  }

  function updateSignature(value, commitDraft) {
    if (value === signatureInput && !commitDraft) return;
    signatureInput = value;
    // 只收最新的已存圖，不清除另一筆回覆之後新增的筆跡。
    if (dirty && !commitDraft) return;
    resetPad();
    if (!value) return;
    const token = signatureVersion;
    const img = new Image();
    img.onload = () => {
      if (token === signatureVersion) {
        pen.drawImage(img, 0, 0, canvas.width, canvas.height);
        renderPreview();
      }
    };
    img.src = value;
  }

  function render() {
    if (!state) { updateActions(); return; }
    session.replaceChildren(...state.sessions.map(({ id, date }) => {
      const time = /^\d{13}$/.test(id) ? new Date(Number(id)).toLocaleTimeString(I18n.current(), {
        timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit',
      }) : '';
      const label = [date, time, id === state.current ? t('current') : ''].filter(Boolean).join(' · ');
      return new Option(label, id === state.current ? '' : id);
    }));
    session.value = selected;
    if (session.selectedIndex < 0) session.value = selected = '';
    updateActions();
    renderList();
  }

  function apply(next, signatureCommitVersion) {
    state = next;
    el('style').value = state.style;
    el('seconds').value = state.seconds;
    el('use-signature').checked = state.useSignature;
    updateSignature(state.signature, signatureCommitVersion === signatureVersion);
    document.querySelector('.nav-item[data-nav="christmas"]').hidden = false;
    clearTimeout(cutoffTimer);
    if (state.active) cutoffTimer = setTimeout(refresh, Math.min(2147483647, Math.max(0, state.remainingMs) + 100));
    render();
  }

  async function refresh() {
    const result = await request('get');
    if (result?.ok) apply(result.state);
  }

  async function change(action, data, resultMessage = 'saved', signatureCommitVersion) {
    const result = await request(action, data);
    if (!result?.ok) {
      if (result?.reason === 'ended') refresh();
      message(result?.reason === 'playing' ? 'playing' : result?.reason === 'recipient' ? 'recipientMissing' : result?.reason === 'ended' ? 'ended' : 'failed');
      return false;
    }
    if (result.state) apply(result.state, signatureCommitVersion);
    message(resultMessage, { n: result.count });
    return true;
  }

  function config() {
    const seconds = el('seconds');
    if (!seconds.validity.valid || !seconds.value) { message('invalidSeconds'); return; }
    return change('config', { seconds: Number(seconds.value), style: el('style').value, useSignature: el('use-signature').checked });
  }

  el('send').addEventListener('click', async () => {
    const { track, adjustedMs, playing } = AppShared.christmasCardPlayback();
    const customLine = lineInput?.value.trim() || '';
    const hasPlayingSong = !!(track && playing);
    if ((!hasPlayingSong && !customLine) || sending) return;
    const name = recipient.value.trim() || (hasPlayingSong ? track.requestedBy?.name : '');
    if (!name) { updateSend(); return; }
    const revision = greetingRevision;
    sending = true;
    updateActions();
    try {
      const ok = await change('send', {
        trackId: hasPlayingSong ? track.id : null,
        entryId: hasPlayingSong ? track.entryId : null,
        name,
        adjustedMs,
        ...(customLine ? { line: customLine } : {}),
      }, 'sent');
      if (ok && lineInput && customLine && revision === greetingRevision) lineInput.value = '';
    } finally {
      sending = false;
      updateActions();
    }
  });
  recipient.addEventListener('input', updateSend);
  lineInput?.addEventListener('compositionstart', () => { greetingRevision += 1; });
  lineInput?.addEventListener('input', () => {
    greetingRevision += 1;
    updateSend();
  });
  for (const id of ['style', 'seconds', 'use-signature']) el(id).addEventListener('change', () => { config(); renderPreview(); });
  session.addEventListener('change', () => { selected = session.value; render(); });
  el('generate').addEventListener('click', () => change('generate', null, 'generated'));
  el('wall').addEventListener('click', () => change('wall', { session: selected, running: !state.wall }, state.wall ? 'wallStopped' : 'wallStarted'));

  function updateSignatureButtons() {
    el('sign').disabled = pendingSignatureVersion !== null || !dirty;
    el('clear').disabled = pendingSignatureVersion !== null;
  }

  function resetPad() {
    signatureVersion += 1;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pointer = null;
    dirty = false;
    updateSignatureButtons();
  }

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height];
  }
  function stroke(from, to) {
    pen.lineWidth = 4;
    pen.lineCap = 'round';
    pen.strokeStyle = '#30231e';
    pen.beginPath();
    pen.moveTo(...from);
    pen.lineTo(...to);
    pen.stroke();
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (pointer || event.button !== 0) return;
    signatureVersion += 1;
    const at = point(event);
    pointer = { id: event.pointerId, at };
    canvas.setPointerCapture(event.pointerId);
    stroke(at, [at[0] + 0.1, at[1]]);
    dirty = true;
    updateSignatureButtons();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    if (signatureVersion === pendingSignatureVersion) signatureVersion += 1;
    const at = point(event);
    stroke(pointer.at, at);
    pointer.at = at;
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (pointer?.id === event.pointerId) {
      pointer = null;
      renderPreview({ force: true });
    }
  });
  el('redraw').addEventListener('click', () => { resetPad(); renderPreview({ force: true }); });
  async function changeSignature(png) {
    if (pendingSignatureVersion !== null) return;
    const revision = signatureVersion;
    pendingSignatureVersion = revision;
    updateSignatureButtons();
    try {
      if (await change('signature', { png }, 'saved', revision)) renderPreview({ force: true });
    } finally {
      pendingSignatureVersion = null;
      updateSignatureButtons();
    }
  }
  el('sign').addEventListener('click', () => {
    if (dirty && pendingSignatureVersion === null) changeSignature(canvas.toDataURL('image/png'));
  });
  el('clear').addEventListener('click', () => changeSignature(null));

  el('custom').hidden = !desktop;
  el('open').addEventListener('click', async () => {
    try { if ((await desktop('open'))?.ok) return; } catch (_) { /* 顯示操作失敗 */ }
    message('failed');
  });
  el('export').addEventListener('click', async () => {
    const cards = activeCards();
    if (!cards.length || busy) return;
    busy = true;
    updateActions();
    const custom = !!desktop && el('choose').checked;
    let count = 0;
    let skipped = 0;
    try {
      if (custom) {
        const pick = await desktop('choose');
        if (pick?.canceled) return;
        if (!pick?.ok) throw new Error();
      }
      const signatures = new Map();
      const heading = t('for');
      const numbers = cards.map((card) => (card.number ? t('number', { n: card.number }) : ''));
      for (const [index, card] of cards.entries()) {
        if (card.signatureId && !signatures.has(card.signatureId)) {
          const result = await request('image', { id: card.signatureId });
          const missing = result?.ok === true && result.png === null;
          if (!missing && (!result?.ok || !result.png)) throw new Error();
          signatures.set(card.signatureId, result.png);
        }
        const signature = signatures.get(card.signatureId);
        // A confirmed missing original must never produce an unsigned replacement.
        if (signature === null) { skipped += 1; continue; }
        const png = await ChristmasCardArt.png(card, {
          signature,
          t: (key, vars) => key === 'for' ? heading : key === 'number' ? numbers[index] : t(key, vars),
        });
        const data = { id: card.id, date: card.date, png, custom };
        const result = desktop ? await desktop('write', data) : await request('export', data);
        if (!result?.ok) throw new Error();
        count += 1;
        if (desktop) el('open').hidden = false;
        message('exportProgress', { n: count, total: cards.length });
      }
      if (skipped) message('exportSkippedMissingSignature', { n: count, total: cards.length, skipped });
      else message(desktop ? 'exported' : 'exportedLocal', { n: count, date: cards[0].date });
    } catch (_) {
      if (skipped) message('exportInterruptedMissingSignature', { n: count, total: cards.length, skipped });
      else message('exportFailed', { n: count, total: cards.length });
    } finally {
      busy = false;
      updateActions();
    }
  });

  SocketClient.on('connection-change', (connected) => {
    if (connected) refresh();
    else { state = null; clearTimeout(cutoffTimer); updateActions(); }
  });
  for (const event of ['state:sync', 'state:recovery', 'play:track', 'play:toggle', 'play:stop', 'playlist:update', 'player:mode']) {
    SocketClient.on(event, () => queueMicrotask(updateSend));
  }
  SocketClient.on('setlist:update', (setlist) => {
    if (sessionStartedAt === setlist.startedAt) return;
    sessionStartedAt = setlist.startedAt;
    refresh();
  });
  window.addEventListener('i18n:change', () => { render(); renderPreview({ force: true }); });
  document.addEventListener('view:change', () => { renderPreview(); syncLivePreviewTimer(); });
  document.addEventListener('ui:reveal', () => queueMicrotask(() => { renderPreview(); syncLivePreviewTimer(); }));
  document.addEventListener('visibilitychange', () => { renderPreview(); syncLivePreviewTimer(); });
  document.querySelector('.view[data-view="christmas"]')?.addEventListener('click', (event) => {
    if (event.target.closest('button[data-tab]')) queueMicrotask(() => { renderPreview(); syncLivePreviewTimer(); });
  });
  updateActions();
})();
