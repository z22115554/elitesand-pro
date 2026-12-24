'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

function makeButton(id) {
  const listeners = new Map();
  return {
    id,
    disabled: false,
    textContent: '',
    addEventListener(type, fn) { listeners.set(type, fn); },
    click() { return listeners.get('click')?.(); },
  };
}

function createSetlistPanelHarness({ connected = true, nowRef = { value: 1_800_000_000_000 } } = {}) {
  const source = read('public', 'js', 'app-setlist-panel.js');
  const start = source.indexOf('  const { dom } = AppShared;');
  const end = source.indexOf('  const setlistLayoutSel =');
  assert.ok(start > 0 && end > start, 'app-setlist-panel slice markers must exist');

  const sessionNewStart = makeButton('session-new-start');
  const sessionReset = makeButton('session-reset');
  const btnCopyChapters = makeButton('btn-copy-chapters');
  const statusEl = { textContent: '', classList: { toggle() {} } };
  const summaryEl = { textContent: '', classList: { toggle() {} } };
  const toasts = [];
  const confirmCalls = [];
  const socketCallbacks = [];
  const socketListeners = new Map();

  let confirmImpl = async () => true;
  let clearPlaylistImpl = async () => ({ ok: true });
  let isConnected = connected;

  const context = {
    AppShared: {
      dom: {
        sessionStatus: statusEl,
        sessionReset,
        btnCopyChapters,
      },
      showToast: (msg, type) => toasts.push({ msg, type }),
      clearPlaylist: () => clearPlaylistImpl(),
    },
    SocketClient: {
      connected: () => isConnected,
      send: () => true,
      sendWithCallback: (event, payload, cb, opts) => {
        socketCallbacks.push({ event, payload, cb, opts });
      },
      on: (event, fn) => socketListeners.set(event, fn),
    },
    PanelConfirm: {
      request: (opts) => {
        confirmCalls.push(opts);
        return confirmImpl(opts);
      },
    },
    I18n: {
      current: () => 'zh-TW',
      t: (key, vars) => (vars ? `t:${key}:${JSON.stringify(vars)}` : `t:${key}`),
      translate: (v) => v,
    },
    document: {
      getElementById(id) {
        if (id === 'session-new-start') return sessionNewStart;
        if (id === 'session-summary-status') return summaryEl;
        return null;
      },
    },
    Date: class extends Date { static now() { return nowRef.value; } },
    console,
    setTimeout,
    clearTimeout,
  };
  context.window = context;
  context.window.addEventListener = () => {};
  context.window.setTimeout = setTimeout;

  vm.createContext(context);
  const exportsObj = vm.runInContext(
    `${source.slice(start, end)}\n;({ renderSetlistPanel, updateSessionStatus, sessionLooksStale, runStartNewSession })`,
    context,
  );

  return {
    ...exportsObj,
    context,
    sessionNewStart,
    sessionReset,
    statusEl,
    summaryEl,
    toasts,
    confirmCalls,
    socketCallbacks,
    setConnected(v) { isConnected = v; },
    setConfirmImpl(fn) { confirmImpl = fn; },
    setClearPlaylistImpl(fn) { clearPlaylistImpl = fn; },
  };
}

test('session-new-start and session-reset stay clickable during live sessions, and show live warning', async () => {
  const now = 1_800_000_000_000;
  const h = createSetlistPanelHarness({ nowRef: { value: now } });

  h.renderSetlistPanel({
    active: true,
    startedAt: now - 300_000,
    source: 'obs',
    songs: [{ id: '1', title: 'Song A', offset: 10_000 }],
  });
  assert.equal(h.sessionNewStart.disabled, false, 'session-new-start must not be disabled while live');
  assert.equal(h.sessionReset.disabled, false, 'session-reset must not be disabled while live with songs');

  const run = h.sessionNewStart.click();
  assert.equal(h.sessionNewStart.disabled, true, 'button disables while confirm/request is in flight');
  assert.equal(h.confirmCalls.length, 1);
  assert.equal(h.confirmCalls[0].warning, 't:home.session.newLiveWarning', 'live session must pass warning');

  await new Promise((r) => setImmediate(r));
  assert.equal(h.socketCallbacks.length, 1);
  assert.equal(h.socketCallbacks[0].event, 'session:reset');
  h.socketCallbacks[0].cb({ ok: true, session: { active: false, songs: [] } });
  await run;

  assert.equal(h.sessionNewStart.disabled, false, 'button re-enables after completion');
  assert.deepEqual(h.toasts.at(-1), { msg: 't:home.session.newDone', type: 'success' });
});

test('runStartNewSession prevents re-entrancy and never shows fake success on failure or disconnect', async () => {
  const h = createSetlistPanelHarness();
  let resolveConfirm;
  h.setConfirmImpl(() => new Promise((r) => { resolveConfirm = r; }));

  const first = h.sessionNewStart.click();
  assert.equal(h.sessionNewStart.disabled, true);
  await h.sessionNewStart.click(); // duplicate click ignored
  assert.equal(h.confirmCalls.length, 1, 're-entrant click must not open second confirm');

  resolveConfirm(false);
  await first;
  assert.equal(h.sessionNewStart.disabled, false);
  assert.equal(h.socketCallbacks.length, 0);

  // Disconnected before click -> immediate error toast, no confirm
  h.setConnected(false);
  await h.sessionNewStart.click();
  assert.equal(h.confirmCalls.length, 1);
  assert.equal(h.toasts.at(-1).type, 'error');
  assert.equal(h.toasts.at(-1).msg, 't:home.session.newDisconnected');

  // session:reset ACK returns ok:false -> error toast, clearPlaylist not called, no fake success
  h.setConnected(true);
  h.setConfirmImpl(async () => true);
  let playlistCleared = false;
  h.setClearPlaylistImpl(async () => { playlistCleared = true; return { ok: true }; });
  const failReset = h.sessionNewStart.click();
  await new Promise((r) => setImmediate(r));
  h.socketCallbacks.at(-1).cb({ ok: false, error: '播放模式中無法重設' });
  await failReset;
  assert.equal(playlistCleared, false);
  assert.equal(h.toasts.at(-1).type, 'error');
  assert.ok(!h.toasts.some((x) => x.type === 'success'));

  // session:reset ok:true, but clearPlaylist fails -> partial error toast, no fake success
  h.setClearPlaylistImpl(async () => ({ ok: false, error: 'playlist denied' }));
  const failPlaylist = h.sessionNewStart.click();
  await new Promise((r) => setImmediate(r));
  h.socketCallbacks.at(-1).cb({ ok: true });
  await failPlaylist;
  assert.equal(h.toasts.at(-1).type, 'error');
  assert.ok(h.toasts.at(-1).msg.includes('t:home.session.newPartialFailed'));
  assert.ok(!h.toasts.some((x) => x.type === 'success'));
});

test('a reset keeps the stream clock only when the stream is confirmed live, and a failed clear says so', async () => {
  const now = 1_800_000_000_000;
  const live = (source, startedAt = now - 300_000) => ({ active: true, startedAt, source, songs: [{ id: '1', title: 'A' }] });
  for (const [data, obs, expected] of [
    [live('twitch'), undefined, true],
    [live('obs'), true, true],
    [live('obs'), false, false],
    [live('obs'), undefined, false],
    [live('twitch', now - 25 * 60 * 60 * 1000), true, false],
    [{ ...live('obs'), active: false }, true, false],
  ]) {
    const h = createSetlistPanelHarness({ nowRef: { value: now } });
    if (obs !== undefined) h.context.ObsWs = { isConnected: () => obs };
    h.renderSetlistPanel(data);
    const run = h.sessionReset.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(h.socketCallbacks[0].payload.keepLive, expected);
    h.socketCallbacks[0].cb(null, { code: 'TIMEOUT' });
    await run;
    assert.ok(h.toasts.at(-1).msg.startsWith('t:home.session.clearFailed'));
  }
});

test('sessionLooksStale handles null/0/future startedAt and 24h boundary via updateSessionStatus', () => {
  const nowRef = { value: 1_800_000_000_000 };
  const h = createSetlistPanelHarness({ nowRef });

  h.renderSetlistPanel({ active: true, startedAt: null, source: 'obs', songs: [] });
  assert.equal(h.sessionLooksStale(), true, 'missing startedAt must be treated as stale');

  h.renderSetlistPanel({ active: true, startedAt: nowRef.value + 120_000, source: 'obs', songs: [] });
  assert.equal(h.sessionLooksStale(), true, 'future startedAt (>60s) must be treated as stale');

  const startedAt = nowRef.value - (24 * 60 * 60 * 1000 - 1000);
  h.renderSetlistPanel({ active: true, startedAt, source: 'obs', songs: [{ id: '1', title: 'A' }] });
  assert.equal(h.sessionLooksStale(), false);

  // Cross 24h boundary without another setlist:update
  nowRef.value += 5000;
  h.updateSessionStatus();
  assert.equal(h.sessionLooksStale(), true);
  assert.equal(h.statusEl.textContent, 't:home.session.statusStale');
  assert.equal(h.sessionNewStart.disabled, false);
  assert.equal(h.sessionReset.disabled, false);
});

test('obs-websocket resends stream status when SocketClient connects after OBS is already connected', () => {
  const obsSrc = read('public', 'js', 'obs-websocket.js');
  assert.match(obsSrc, /SocketClient\.on\('connection-change'/, 'obs-websocket must listen to SocketClient connection-change');
  assert.match(obsSrc, /if \(connected && ObsWs\.isConnected\(\)\)\s*\{\s*ObsWs\.refreshStreamStatus\(\);/, 'must refresh stream status on socket connect when OBS is connected');
});

test('danger-confirm uses native <dialog> showModal/close/cancel with safe fallback and warning support', async () => {
  const html = read('public', 'index.html');
  assert.match(html, /<dialog id="danger-confirm-modal"/, 'index.html must use <dialog> for #danger-confirm-modal');

  const els = new Map();
  const docListeners = {};
  function makeNode(id, withDialogApi = false) {
    const handlers = {};
    const classes = new Set();
    const node = {
      id,
      hidden: true,
      open: false,
      textContent: '',
      value: '',
      placeholder: '',
      disabled: false,
      showModalCalls: 0,
      closeCalls: 0,
      classList: {
        has: (k) => classes.has(k),
        remove: (k) => classes.delete(k),
        toggle: (k, on) => (on ? classes.add(k) : classes.delete(k)),
      },
      addEventListener(type, fn) { handlers[type] = fn; },
      focus() {},
      trigger(type, ev = {}) { handlers[type]?.({ target: node, preventDefault() {}, ...ev }); },
    };
    if (withDialogApi) {
      node.showModal = () => { node.showModalCalls += 1; node.open = true; };
      node.close = () => { node.closeCalls += 1; node.open = false; };
    }
    return node;
  }

  const context = {
    document: {
      activeElement: null,
      getElementById(id) {
        if (!els.has(id)) els.set(id, makeNode(id, id === 'danger-confirm-modal'));
        return els.get(id);
      },
      addEventListener(type, fn) { docListeners[type] = fn; },
      contains: () => false,
    },
    window: { I18n: { t: (k) => k, translate: (v) => v } },
    requestAnimationFrame: (fn) => fn(),
  };
  vm.createContext(context);
  vm.runInContext(read('public', 'js', 'danger-confirm.js'), context);

  const modal = context.document.getElementById('danger-confirm-modal');
  const warning = context.document.getElementById('danger-confirm-warning');
  const p = context.window.PanelConfirm.request({
    title: '開始新場次？',
    summary: '清空清單',
    warning: '目前偵測到直播中',
    tone: 'danger',
  });
  assert.equal(modal.showModalCalls, 1, 'showModal must be called on <dialog>');
  assert.equal(modal.open, true);
  assert.equal(modal.hidden, false);
  assert.equal(warning.hidden, false, 'warning must be visible for PanelConfirm.request');
  assert.equal(warning.textContent, '目前偵測到直播中');

  // Native dialog cancel event cancels cleanly
  modal.trigger('cancel');
  assert.equal(await p, false);
  assert.equal(modal.closeCalls, 1, 'close() must be called on <dialog>');
  assert.equal(modal.open, false);
  assert.equal(modal.hidden, true);
  assert.equal(warning.hidden, true);
});

test('new home.session i18n keys have all 5 locales and contain no emoji', () => {
  const i18nSrc = read('public', 'js', 'i18n.js');
  const keys = [
    'home.session.confirmLiveWarning',
    'home.session.newLiveWarning',
    'home.session.newDisconnected',
    'home.session.newFailed',
    'home.session.newPartialFailed',
    'home.session.clearFailed',
  ];
  const emojiRe = /\p{Extended_Pictographic}/u;
  for (const key of keys) {
    const escaped = key.replace(/\./g, '\\.');
    const match = i18nSrc.match(new RegExp(`'${escaped}':\\s*(\\[[^\\n]+\\])`));
    assert.ok(match, `i18n key ${key} must exist`);
    const values = vm.runInNewContext(match[1]);
    assert.equal(values.length, 5, `${key} must provide all 5 locales`);
    for (const text of values) {
      assert.equal(typeof text, 'string');
      assert.ok(text.trim().length > 0, `${key} locale entry must be non-empty`);
      assert.ok(!emojiRe.test(text), `${key} must not contain emoji: ${text}`);
    }
  }
});
