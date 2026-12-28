'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
function excerpt(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

const markup = read('public/controller.html');
const controller = read('public/js/controller.js');
const toggleUi = excerpt(controller, '  // Phase 7: 前奏倒數提示開關', '  // BGM 待機音樂開關');
const sync = excerpt(controller, "    if (typeof state.metronomeEnabled === 'boolean')", '  });');
const update = excerpt(controller, "  SocketClient.on('metronome:update'", '  // Phase 5: 音訊錯誤通知');
const send = excerpt(read('public/js/socket-client.js'), '  function send(event, data) {', '  /**\n   * 發送事件（帶 callback');
const serverRoute = excerpt(read('server/routes/handlers/playback.js'), "  socket.on('metronome:toggle'", '\n}\n');

function fixture(initial, { authoritative = true } = {}) {
  const track = { metronomeEnabled: initial };
  const callbacks = new Map();
  const calls = { sent: [], update: [], persisted: [], dropped: [] };
  let holdDelivery = false;
  let beforeFailure;
  let change;
  const toggle = { checked: false, addEventListener: (type, cb) => { assert.equal(type, 'change'); change = cb; } };
  const doc = new Function('socket', 'console', 'emit', 'dom',
    'let isConnected = true;\n' + send +
    'const handlers = new Map(); const SocketClient = { send, on: (event, cb) => handlers.set(event, cb) };\n' +
    toggleUi + "SocketClient.on('state:sync', (state) => {\n" + sync + '\n});\n' + update +
    '\nreturn { setLink: value => { isConnected = value; }, receive: (event, data) => handlers.get(event)(data) };'
  )({ emit(event, value) {
    calls.sent.push([event, value]);
    if (!holdDelivery) callbacks.get(event)(value);
  } }, { warn() {} }, (event, data) => {
    calls.dropped.push([event, data.event]);
    beforeFailure?.();
  }, { metronomeToggle: toggle });
  new Function('socket', 'io', 'playState', 'log', 'persistState', serverRoute)(
    { on: (event, fn) => callbacks.set(event, fn) },
    { emit(event, value) { calls.update.push([event, value]); doc.receive(event, value); } },
    track, { info() {} }, () => calls.persisted.push(track.metronomeEnabled)
  );
  if (authoritative) doc.receive('state:sync', { metronomeEnabled: initial });
  return {
    toggle, track, calls, setLink: doc.setLink, receive: doc.receive,
    hold: value => { holdDelivery = value; },
    failHook: fn => { beforeFailure = fn; },
    click() { toggle.checked = !toggle.checked; change({ target: toggle }); },
  };
}

for (const initial of [true, false]) {
  test('definitely unsent countdown switch restores confirmed ' + (initial ? 'ON' : 'OFF'), () => {
    assert.match(markup, /<span data-i18n="controller\.introCountdown">[^<]+<\/span>\s*<label class="switch"><input id="ctrl-metronome-toggle" type="checkbox">/);
    const f = fixture(initial);
    f.setLink(false);
    f.click();
    assert.deepEqual({
      checked: f.toggle.checked, server: f.track.metronomeEnabled, ...f.calls,
    }, {
      checked: initial, server: initial, sent: [], update: [], persisted: [],
      dropped: [['operation:error', 'metronome:toggle']],
    });
  });
}

test('an authoritative update owns the checkbox and reconnect does not automatically resend', () => {
  const f = fixture(true);
  f.track.metronomeEnabled = false;
  f.receive('metronome:update', false);
  assert.equal(f.toggle.checked, false);
  f.setLink(false);
  f.click();
  assert.equal(f.toggle.checked, false);
  f.setLink(true);
  f.track.metronomeEnabled = true;
  f.receive('state:sync', { metronomeEnabled: true });
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.calls.sent, []);
  f.click();
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', false]]);
  assert.deepEqual(f.calls.update, [['metronome:update', false]]);
  assert.deepEqual(f.calls.persisted, [false]);
});

test('sent changes remain uncertain until authoritative input, then a new offline attempt can restore', () => {
  const f = fixture(true);
  f.hold(true);
  f.click();
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', false]]);
  assert.deepEqual(f.calls.persisted, []);
  f.setLink(false);
  f.click(); // The most recent actual change was sent, so don't assume the old ON still rules.
  f.click();
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', false]]);
  f.receive('state:sync', { metronomeEnabled: false });
  f.click();
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', false]]);
});

test('a genuine new authority during local transport failure is not overwritten', () => {
  const f = fixture(true);
  f.setLink(false);
  f.failHook(() => f.receive('metronome:update', false));
  f.click();
  assert.equal(f.toggle.checked, false);
  assert.deepEqual(f.calls.sent, []);
});

test('a visibly newer local checkbox value is not overwritten by the old failed change', () => {
  const f = fixture(false);
  f.toggle.checked = true;
  f.setLink(false);
  f.failHook(() => { f.toggle.checked = true; });
  f.click();
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.calls.sent, []);
});

test('initial unknown or a malformed event does not invent confirmed authority', () => {
  const f = fixture(true, { authoritative: false });
  f.receive('state:sync', {});
  f.setLink(false);
  f.click();
  assert.equal(f.toggle.checked, true);
  const g = fixture(true);
  g.receive('metronome:update', null);
  assert.equal(g.toggle.checked, false, 'retain the existing malformed-event display behavior');
  g.toggle.checked = true;
  g.setLink(false);
  g.click();
  assert.equal(g.toggle.checked, false, 'do not restore the earlier confirmed true');
  assert.deepEqual(g.calls.sent, []);
});

test('the existing route can publish a new authority immediately and a missing snapshot field leaves it intact', () => {
  const f = fixture(false);
  f.click();
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', true]]);
  assert.deepEqual(f.calls.persisted, [true]);
  f.receive('state:sync', {});
  f.setLink(false);
  f.click();
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.calls.sent, [['metronome:toggle', true]]);
});
