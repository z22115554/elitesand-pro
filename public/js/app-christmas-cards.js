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
  let pointer = null;
  let dirty = false;
  let signatureVersion = 0;
  let signatureInput;
  let previewToken = 0;
  let previewTimer = 0;
  let lyricPollTimer = 0;
  let lastPreviewKey = '';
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
    const line = customLine || liveLyric || t('previewSampleLine');
    const number = hasPlayingSong ? Math.max(1, activeCards().length + 1) : null;
    const useSig = !!el('use-signature')?.checked;
    const sigKey = useSig ? (dirty ? `dirty:${signatureVersion}` : (signatureInput || '')) : '';
    const date = previewDate();
    return {
      card: { name, title, line, date, style, number },
      useSig,
      hasPlayingSong,
      customLine,
      key: `${name}\0${title}\0${line}\0${date}\0${style}\0${number ?? ''}\0${sigKey}\0${I18n.current()}`,
    };
  }

  async function renderPreview({ force = false } = {}) {
    const stage = el('preview-stage');
    if (!stage || typeof ChristmasCardArt?.picture !== 'function') return;
    if (!force && !isPreviewVisible()) return;
    const data = resolvePreviewData();
    if (!force && data.key === lastPreviewKey) return;
    lastPreviewKey = data.key;
    const token = ++previewToken;
    const sig = data.useSig ? (dirty ? canvas.toDataURL('image/png') : (signatureInput || '')) : '';
    try {
      const img = await ChristmasCardArt.picture(data.card, { signature: sig, t });
      if (token !== previewToken) return;
      stage.replaceChildren(img);
    } catch (_) {
      lastPreviewKey = '';
    }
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
      }, 350);
    } else if (!shouldPoll && lyricPollTimer) {
      clearInterval(lyricPollTimer);
      lyricPollTimer = 0;
    }
  }

  function schedulePreview(options) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      renderPreview(options);
      syncLivePreviewTimer();
    }, 80);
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

  function renderList() {
    const cards = activeCards();
    if (!cards.length) {
      const empty = document.createElement('li');
      empty.className = 'bgm-track-empty';
      empty.textContent = t('emptyList');
      el('list').replaceChildren(empty);
      return;
    }
    const rows = cards.map((card) => {
      const row = document.createElement('li');
      row.className = 'christmas-card-entry';
      const label = document.createElement('label');
      label.htmlFor = `xmas-line-${card.id}`;
      label.textContent = [card.name, card.title, card.number ? t('number', { n: card.number }) : ''].filter(Boolean).join(' · ');
      label.dataset.i18nSkip = '';
      const textarea = document.createElement('textarea');
      textarea.className = 'input';
      textarea.id = label.htmlFor;
      textarea.maxLength = 1000;
      textarea.rows = 2;
      textarea.value = card.line;
      const actions = document.createElement('div');
      actions.className = 'christmas-card-entry-actions';
      const save = button('saveLine', () => change('edit', { id: card.id, line: textarea.value }));
      save.disabled = true;
      textarea.addEventListener('input', () => { save.disabled = !textarea.value.trim() || textarea.value === card.line; });
      actions.append(save, button('delete', () => change('edit', { id: card.id, line: null }), true));
      row.append(label, textarea, actions);
      return row;
    });
    el('list').replaceChildren(...rows);
  }

  function updateSignature(value) {
    if (value === signatureInput) return;
    signatureInput = value;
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

  function apply(next) {
    state = next;
    el('style').value = state.style;
    el('seconds').value = state.seconds;
    el('use-signature').checked = state.useSignature;
    updateSignature(state.signature);
    document.querySelector('.nav-item[data-nav="christmas"]').hidden = false;
    clearTimeout(cutoffTimer);
    if (state.active) cutoffTimer = setTimeout(refresh, Math.min(2147483647, Math.max(0, state.remainingMs) + 100));
    render();
  }

  async function refresh() {
    const result = await request('get');
    if (result?.ok) apply(result.state);
  }

  async function change(action, data, resultMessage = 'saved') {
    const result = await request(action, data);
    if (!result?.ok) {
      if (result?.reason === 'ended') refresh();
      message(result?.reason === 'playing' ? 'playing' : result?.reason === 'recipient' ? 'recipientMissing' : result?.reason === 'ended' ? 'ended' : 'failed');
      return false;
    }
    if (result.state) apply(result.state);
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
      if (ok && lineInput && customLine) lineInput.value = '';
    } finally {
      sending = false;
      updateActions();
    }
  });
  recipient.addEventListener('input', updateSend);
  lineInput?.addEventListener('input', updateSend);
  for (const id of ['style', 'seconds', 'use-signature']) el(id).addEventListener('change', () => { config(); renderPreview(); });
  session.addEventListener('change', () => { selected = session.value; render(); });
  el('generate').addEventListener('click', () => change('generate', null, 'generated'));
  el('wall').addEventListener('click', () => change('wall', { session: selected, running: !state.wall }, state.wall ? 'wallStopped' : 'wallStarted'));

  function resetPad() {
    signatureVersion += 1;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pointer = null;
    dirty = false;
    el('sign').disabled = true;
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
    el('sign').disabled = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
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
  el('sign').addEventListener('click', () => { if (dirty) change('signature', { png: canvas.toDataURL('image/png') }); });
  el('clear').addEventListener('click', async () => { if (await change('signature', { png: null })) { resetPad(); renderPreview({ force: true }); } });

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
          if (!result?.ok || !result.png) throw new Error();
          signatures.set(card.signatureId, result.png);
        }
        const png = await ChristmasCardArt.png(card, {
          signature: signatures.get(card.signatureId),
          t: (key, vars) => key === 'for' ? heading : key === 'number' ? numbers[index] : t(key, vars),
        });
        const data = { id: card.id, date: card.date, png, custom };
        const result = desktop ? await desktop('write', data) : await request('export', data);
        if (!result?.ok) throw new Error();
        count += 1;
        if (desktop) el('open').hidden = false;
        message('exportProgress', { n: count, total: cards.length });
      }
      message(desktop ? 'exported' : 'exportedLocal', { n: count, date: cards[0].date });
    } catch (_) {
      message('exportFailed', { n: count, total: cards.length });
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
