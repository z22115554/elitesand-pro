'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const ui = read('public/js/app-overlay-show.js');
const page = read('public/index.html');
const socketSource = read('public/js/socket-client.js');

function fixture({ raid = { enabled: true }, failInitialRead = false } = {}) {
  const ids = ['overlay-show-card', 'overlay-show-raid-enabled', 'overlay-show-output', 'overlay-show-raid-min'];
  const nodes = new Map(ids.map((id) => {
    assert.ok(page.includes('id="' + id + '"'), id + ' must be in the live settings view');
    return [id, { checked: false, value: '', events: new Map(),
      addEventListener(event, handler) { this.events.set(event, handler); } }];
  }));
  const dom = { getElementById: id => nodes.get(id) || null, querySelectorAll: () => [] };
  const listeners = new Map(), awaiting = [], timers = new Map();
  const packets = [], toasts = [], errors = [];
  let counter = 0, hold = false, duringTransportError = null;
  let authority = { output: 'lyrics', raid, postcard: {} };
  const clone = o => JSON.parse(JSON.stringify(o));
  const socket = {
    emit(event, payload, ack) {
      packets.push([event, clone(payload)]);
      if (event === 'overlay-show:settings:get') {
        ack(failInitialRead ? { ok: false } : { ok: true, settings: clone(authority) });
        return;
      }
      assert.equal(event, 'overlay-show:settings:update');
      if (hold) { awaiting.push(ack); return; }
      if (payload.raid) authority.raid = { ...authority.raid, ...payload.raid };
      if (payload.output) authority.output = payload.output;
      ack({ ok: true, settings: clone(authority) });
    },
  };
  // Use the released callback implementation; replace only its socket/timer/event dependencies.
  const start = socketSource.indexOf('  function sendWithCallback(');
  const end = socketSource.indexOf('  /**', start);
  assert.ok(start >= 0 && end > start);
  const transport = vm.runInNewContext('let isConnected = true;\n' + socketSource.slice(start, end)
    + '\n({ sendWithCallback, connection(value) { isConnected = value; } });', {
    socket, console: { warn() {} },
    setTimeout(fn, ms) { timers.set(++counter, { fn, ms }); return counter; },
    clearTimeout(id) { timers.delete(id); },
    emit(event, info) {
      assert.equal(event, 'operation:error');
      errors.push(info.message);
      duringTransportError?.();
    },
  });
  const window = { addEventListener() {}, I18n: { t: key => key },
    AppShared: { showToast: (message, type) => toasts.push([message, type]) } };
  vm.runInNewContext(ui, {
    window, document: dom,
    SocketClient: { connected: () => true, sendWithCallback: transport.sendWithCallback, on: (key, fn) => listeners.set(key, fn) },
  });
  const toggle = nodes.get('overlay-show-raid-enabled');
  const output = nodes.get('overlay-show-output');
  const min = nodes.get('overlay-show-raid-min');
  const update = (node, key, value) => { node[key] = value; node.events.get('change')(); };
  return {
    toggle, output, min, packets, toasts, errors,
    authority: () => clone(authority),
    connection(connected) { transport.connection(connected); listeners.get('connection-change')(connected); },
    raid(value) { update(toggle, 'checked', value); },
    source(value) { update(output, 'value', value); },
    minimum(value) { update(min, 'value', value); },
    push(settings) { authority = clone(settings); listeners.get('overlay-show:settings')(clone(settings)); },
    onTransportError(fn) { duringTransportError = fn; },
    holdReply() { hold = true; },
    reply(...values) { awaiting.shift()(...values); },
    timeout() {
      assert.equal(timers.size, 1);
      const [[id, timer]] = timers;
      assert.equal(timer.ms, 8000);
      timers.delete(id);
      timer.fn();
    },
  };
}

const get = ['overlay-show:settings:get', {}];
const disable = ['overlay-show:settings:update', { raid: { enabled: false } }];
const failed = ['overlayShow.saveFailed', 'error'];

test('a known unsent manual raid disable restores confirmed On and never retries by itself', () => {
  const f = fixture();
  assert.equal(f.toggle.checked, true);
  f.connection(false);
  f.raid(false);
  assert.deepEqual(f.packets, [get]);
  assert.deepEqual(f.toasts, [failed]);
  assert.deepEqual(f.errors, ['伺服器未連線，操作沒有送出']);
  assert.equal(f.authority().raid.enabled, true);
  assert.equal(f.toggle.checked, true);
  f.connection(true);
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.packets, [get, get]);
  f.raid(false);
  assert.deepEqual(f.packets, [get, get, disable]);
  assert.equal(f.authority().raid.enabled, false);
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.toasts, [failed]);
});

test('a newer authoritative Off during a local notification is not overwritten', () => {
  const f = fixture();
  f.connection(false);
  f.onTransportError(() => f.push({ raid: { enabled: false }, output: 'standalone', postcard: {} }));
  f.raid(false);
  assert.equal(f.toggle.checked, false);
  assert.equal(f.output.value, 'standalone');
  assert.deepEqual(f.packets, [get]);
  assert.deepEqual(f.toasts, [failed]);
});

test('no rollback is guessed for unknown initial values, confirmed Off or a manual enable', () => {
  for (const options of [{ failInitialRead: true }, { raid: {} }, { raid: { enabled: false } }]) {
    const f = fixture(options);
    f.connection(false);
    f.raid(false);
    assert.equal(f.toggle.checked, false);
    f.raid(true);
    assert.equal(f.toggle.checked, true);
    f.raid(false);
    assert.equal(f.toggle.checked, false);
    assert.deepEqual(f.packets, [get]);
    assert.deepEqual(f.toasts, [failed, failed, failed]);
  }
  const f = fixture();
  f.connection(false);
  f.raid(true);
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.packets, [get]);
  assert.deepEqual(f.toasts, [failed]);
});

test('a sent timeout or any other late callback never runs the definite-unsent restore', () => {
  for (const settle of [
    f => f.timeout(),
    f => f.reply({ ok: false }),
    f => f.reply(null, { code: 'DISCONNECTED' }), // deliberately late, after actual send
  ]) {
    const f = fixture();
    f.holdReply();
    f.raid(false);
    assert.deepEqual(f.packets, [get, disable]);
    assert.equal(f.toggle.checked, false);
    settle(f);
    assert.deepEqual(f.toasts, [failed]);
    assert.equal(f.toggle.checked, false);
  }
});

test('an unconfirmed prior disable does not prevent a later authoritative update from painting normally', () => {
  const f = fixture();
  f.holdReply();
  f.raid(false);
  f.push({ raid: { enabled: true, minViewers: 17 }, output: 'standalone', postcard: {} });
  f.reply(null, { code: 'DISCONNECTED' }); // callback came after an emitted request and a newer push
  assert.equal(f.toggle.checked, true);
  assert.equal(f.output.value, 'standalone');
  assert.equal(f.min.value, 17);
  assert.deepEqual(f.packets, [get, disable]);
  assert.deepEqual(f.toasts, [failed]);
});

test('other setting controls retain their original failure and output rollback behavior', () => {
  const f = fixture();
  f.connection(false);
  f.source('standalone');
  assert.equal(f.output.value, 'lyrics');
  f.minimum('20');
  assert.equal(f.min.value, '20');
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.packets, [get]);
  assert.deepEqual(f.toasts, [failed, failed]);
});
