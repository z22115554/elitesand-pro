'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const panelSource = source('public/js/player-mode.js');
const socketSource = source('public/js/socket-client.js');
const routeSource = source('server/routes/handlers/player-mode.js');
const requestSource = source('server/services/player-mode-requests.js');
const serviceSource = source('server/services/player-mode.js');
const modes = ['off', 'review', 'auto'];

function cut(sourceText, start, end) {
  const a = sourceText.indexOf(start);
  const b = sourceText.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, 'production section: ' + start);
  return sourceText.slice(a, b);
}

function load(sourceText, dependencies) {
  const mod = { exports: {} };
  new Function('module', 'require', sourceText)(mod, (name) => {
    assert.ok(Object.hasOwn(dependencies, name), 'inert dependency: ' + name);
    return dependencies[name];
  });
  return mod.exports;
}

// Actual slice of the settings panel, real SocketClient timers and server handler.
// No socket connection, Twitch account, persistence, playback or external provider.
function harness() {
  const logger = { createLogger: () => ({ info() {}, warn() {}, error() {} }) };
  const pm = new Function(
    cut(serviceSource, 'const REQUEST_MODES', '\n') +
    "\nlet requestMode = 'off'; const saveNow = () => true; const emitState = () => {};\n" +
    cut(serviceSource, '  function setRequestMode(value) {', '  /** 點歌的重複檢查') +
    'return { requestMode: () => requestMode, setRequestMode };',
  )();
  const register = load(routeSource, { '../../utils/logger': logger });
  const { createPlayerRequests } = load(requestSource, { '../utils/logger': logger });
  const inbound = new Map();
  const transport = new Map();
  const queue = [];
  const timers = new Set();
  const sent = [];
  const toasts = [];
  const transportErrors = [];
  let deferredAck;
  let available = true;
  let relay;
  const request = createPlayerRequests({
    getPlayerMode: () => pm,
    getTwitchService: () => ({ status: () => ({ authorized: true, connected: true }), getPlayerPendingRequests: () => [] }),
    emitToControl: (...args) => relay(...args),
  });
  for (const receiver of ['panel', 'peer']) {
    const target = receiver === 'panel' ? inbound : new Map();
    register({}, { clientType: 'controller', on: (event, fn) => target.set(event, fn) },
      { getPlayerMode: () => pm, getPlayerRequests: () => available ? request : null });
    if (receiver === 'peer') inbound.set('peer:mode', target.get('player:requests:mode'));
  }
  const connection = {
    on: (event, fn) => transport.set(event, fn),
    onAny: (fn) => { relay = fn; },
    emit(event, payload, ack) {
      if (event === 'client:type') return;
      assert.ok(['player:requests:mode', 'player:requests:get'].includes(event), event);
      sent.push([event, payload?.mode]);
      const behavior = event === 'player:requests:mode' ? queue.shift() : null;
      if (behavior === 'unreceived') return;
      if (behavior === 'lostAck') inbound.get(event)(payload, () => {});
      else if (behavior === 'deferAck') inbound.get(event)(payload, (result) => { deferredAck = () => ack(result); });
      else inbound.get(event)(payload, ack);
    },
  };
  const SocketClient = new Function('io', 'console', 'setTimeout', 'clearTimeout',
    socketSource + '\nreturn SocketClient;',
  )(() => connection, { log() {}, warn() {}, error() {} },
    (fn, ms) => { const timer = { fn, ms }; timers.add(timer); return timer; },
    (timer) => timers.delete(timer));
  SocketClient.on('operation:error', (error) => transportErrors.push(error.event));

  const listeners = new Map();
  const buttons = modes.map((mode) => ({
    dataset: { pmReqMode: mode }, attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    closest() { return this; },
    focus() { fakeDocument.activeElement = this; },
    click() { return listeners.get('click')({ target: this }); },
  }));
  const fakeDocument = { activeElement: null };
  const els = {
    reqMode: {
      querySelectorAll: () => buttons,
      addEventListener: (name, fn) => listeners.set(name, fn),
    },
    reqSettings: {}, reqOffline: {},
    reqList: { replaceChildren() {}, append() {} },
  };
  new Function('els', 'SocketClient', 'document', 't', 'toast', 'el',
    cut(panelSource, '  function send(event, data)', '  function fmtTime(') +
    cut(panelSource, '  let requests = ', '  function renderRequestRow(') +
    cut(panelSource, "  els.reqMode?.addEventListener('click'", "  SocketClient.on('player:request:notice'"),
  )(els, SocketClient, fakeDocument, (key) => key, (key, kind) => toasts.push([key, kind]), () => ({}));
  const connect = () => transport.get('connect')();
  const disconnect = () => transport.get('disconnect')('synthetic transport closed');
  SocketClient.init('controller');
  connectWithSnapshot();
  function connectWithSnapshot() {
    connect();
    // The same request used by player-mode.js when the connection comes back.
    SocketClient.sendWithCallback('player:requests:get', {}, (result) => relay('player:requests', result));
  }
  function assertMode(mode) {
    assert.equal(pm.requestMode(), mode, 'authoritative mode');
    assert.deepEqual(buttons.map((button) => button.attributes['aria-checked']), modes.map((name) => String(name === mode)));
    assert.deepEqual(buttons.map((button) => button.tabIndex), modes.map((name) => name === mode ? 0 : -1));
  }
  return {
    sent, toasts, transportErrors, queue, assertMode, disconnect, connectWithSnapshot,
    click: (mode) => buttons[modes.indexOf(mode)].click(),
    keyboard: async (from, key) => {
      const start = modes.indexOf(from);
      buttons[start].focus();
      let consumed = false;
      listeners.get('keydown')({ key, preventDefault() { consumed = true; } });
      await Promise.resolve();
      assert.ok(consumed);
      return fakeDocument.activeElement.dataset.pmReqMode;
    },
    peer: (mode) => inbound.get('peer:mode')({ mode }, (ack) => assert.equal(ack.ok, true)),
    setAvailable: (value) => { available = value; },
    completePriorAck: () => deferredAck(),
    badSnapshot: () => relay('player:requests', { requestMode: null, twitch: { connected: true } }),
    timeout(index = 0) {
      const timer = [...timers][index];
      assert.equal(timer?.ms, 8000);
      timer.fn();
    },
  };
}

test('lost Review ACK after a reconnect cannot overwrite the newer confirmed Auto mode', async () => {
  const h = harness();
  h.assertMode('off');
  h.queue.push('lostAck');
  const a = h.click('review');
  h.assertMode('review');
  h.disconnect();
  h.connectWithSnapshot();
  await h.click('auto');
  h.assertMode('auto');
  h.timeout();
  await a;
  h.assertMode('auto');
  assert.deepEqual(h.transportErrors, ['player:requests:mode']);
  assert.deepEqual(h.toasts, [['playerMode.toast.failed', 'error']]);
  await h.click('off');
  h.assertMode('off');
  assert.deepEqual(h.sent.filter(([event]) => event === 'player:requests:mode').map(([, mode]) => mode), ['review', 'auto', 'off']);
});

test('a later authoritative peer snapshot survives an older local timeout with no second local click', async () => {
  const h = harness();
  h.queue.push('unreceived');
  const first = h.click('review');
  h.peer('auto');
  h.timeout();
  await first;
  h.assertMode('auto');
});

test('latest unconfirmed attempt falls back to confirmed mode, not another optimistic choice', async () => {
  const h = harness();
  h.queue.push('unreceived', 'unreceived');
  const a = h.click('review');
  const b = h.click('auto');
  h.timeout(1);
  await b;
  h.assertMode('off');
  h.timeout();
  await a;
  h.assertMode('off');
  await h.click('review');
  h.assertMode('review');
});

test('latest explicit rejection restores the confirmed Review mode; retry and earlier timeout stay scoped', async () => {
  const h = harness();
  h.queue.push('lostAck');
  const a = h.click('review');
  h.assertMode('review');
  h.setAvailable(false);
  await h.click('auto');
  h.assertMode('review');
  h.setAvailable(true);
  await h.click('auto');
  h.timeout();
  await a;
  h.assertMode('auto');
  assert.equal(h.toasts.length, 2);
});

test('older success does not repaint a newer explicit Off selection', async () => {
  const h = harness();
  h.queue.push('deferAck');
  const a = h.click('review');
  h.assertMode('review');
  await h.click('off');
  h.completePriorAck();
  await a;
  h.assertMode('off');
  assert.equal(h.toasts.length, 0);
});

test('missing mode is not a confirmation; an actually unsent selection can be retried after reconnect', async () => {
  const h = harness();
  h.queue.push('unreceived');
  const a = h.click('auto');
  h.badSnapshot();
  h.timeout();
  await a;
  h.assertMode('off');
  h.disconnect();
  await h.click('review');
  h.assertMode('off');
  h.connectWithSnapshot();
  await h.click('review');
  h.assertMode('review');
  assert.equal(h.transportErrors.length, 2);
});

test('normal successful radio selection and repeated same selection preserve keyboard and do not duplicate sends', async () => {
  const h = harness();
  assert.equal(await h.keyboard('off', 'ArrowRight'), 'review');
  h.assertMode('review');
  await h.click('review');
  assert.equal(await h.keyboard('review', 'ArrowRight'), 'auto');
  h.assertMode('auto');
  assert.equal(await h.keyboard('auto', 'ArrowRight'), 'off');
  h.assertMode('off');
  assert.deepEqual(h.sent.filter(([event]) => event === 'player:requests:mode').map(([, mode]) => mode), ['review', 'auto', 'off']);
  assert.equal(h.toasts.length, 0);
});
