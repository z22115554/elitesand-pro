const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');
const start = src.indexOf('  const collectionsCard = ');
const end = src.indexOf('  // ═══', start);
assert.ok(start >= 0 && end > start);

function setup() {
  const listeners = new Map();
  const timers = new Map();
  const requests = [], toasts = [];
  const card = { hidden: true };
  let buttons = [];
  let click;
  let rewrites = 0;
  const el = {
    set innerHTML(value) { assert.equal(value, ''); buttons = []; rewrites++; },
    appendChild(btn) { buttons.push(btn); },
    addEventListener(_event, fn) { click = fn; },
  };
  vm.runInNewContext(src.slice(start, end), {
    document: {
      getElementById: (id) => id === 'ctrl-collections-card' ? card : el,
      createElement: () => ({ dataset: {} }),
    },
    t: (key, values) => values?.name || key,
    showToast(...args) { toasts.push(args); },
    setTimeout(fn, ms) {
      assert.equal(ms, 4000);
      const id = Symbol();
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    SocketClient: {
      on: (event, fn) => listeners.set(event, fn),
      sendWithCallback: (event, data, ack) => requests.push({ event, data, ack }),
    },
  });

  return {
    requests, timers, card, toasts,
    connect: (connected = true) => listeners.get('connection-change')(connected),
    push: (list) => listeners.get('savedPlaylists:list')(list),
    get buttons() { return buttons; },
    get rewrites() { return rewrites; },
    tap: (btn) => click({ target: { closest: () => btn } }),
    expire() {
      const [id, fn] = timers.entries().next().value;
      timers.delete(id);
      fn();
    },
  };
}

const playlist = { id: 'live', name: 'Live set', trackIds: ['1'] };

test('reconnect request timeout preserves the pushed list and armed tap', () => {
  const ui = setup();
  ui.push([playlist]);
  ui.tap(ui.buttons[0]);
  const [armed] = ui.buttons;
  assert.match(armed.className, / armed$/);
  const before = ui.rewrites;
  ui.connect(false);
  assert.equal(ui.requests.length, 0);
  ui.connect();
  const req = ui.requests.shift();
  assert.equal(req.event, 'savedPlaylists:get');
  req.ack(null, { code: 'TIMEOUT' });
  assert.equal(ui.card.hidden, false);
  assert.equal(ui.rewrites, before);
  assert.equal(ui.buttons[0], armed);
  ui.tap(armed);
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.requests[0].event, 'savedPlaylists:load');
  assert.equal(ui.requests[0].data.id, 'live');
  assert.equal(ui.timers.size, 0);
});

test('malformed pushes or replies do not replace the last valid list or reset tap expiry', () => {
  const ui = setup();
  ui.push([playlist]);
  ui.tap(ui.buttons[0]);
  const before = ui.rewrites;
  ui.push({ error: 'unavailable' });
  ui.push([playlist, null]);
  ui.connect();
  ui.requests.shift().ack([{ id: 'invalid', name: 'Invalid' }]);
  assert.equal(ui.rewrites, before);
  assert.match(ui.buttons[0].className, / armed$/);
  assert.equal(ui.timers.size, 1);
  ui.expire();
  assert.doesNotMatch(ui.buttons[0].className, / armed$/);
  assert.equal(ui.requests.length, 0);
});

test('valid empty ACK and genuine push deletion clear the selection and timer', () => {
  const ui = setup();
  ui.connect();
  ui.requests.shift().ack([playlist]);
  ui.tap(ui.buttons[0]);
  ui.connect();
  ui.requests.shift().ack([]);
  assert.equal(ui.card.hidden, true);
  assert.equal(ui.timers.size, 0);
  ui.push([playlist]);
  assert.doesNotMatch(ui.buttons[0].className, / armed$/);
  ui.tap(ui.buttons[0]);
  ui.push([{ id: 'other', name: 'Other', trackIds: [] }]);
  assert.equal(ui.buttons[0].textContent, 'Other · 0');
  assert.equal(ui.timers.size, 0);
  ui.push([playlist]);
  ui.tap(ui.buttons[0]);
  assert.equal(ui.requests.length, 0);
});


test('bad reconnect replies in any delivery order cannot erase a recently pushed collection or armed tap', () => {
  for (let trial = 0; trial < 60; trial++) {
    const ui = setup();
    const pushed = { id: 'active-' + trial, name: 'Active ' + trial, trackIds: ['new-song'] };
    ui.connect();
    ui.connect(false);
    ui.connect();
    ui.connect();
    const pending = ui.requests.splice(0);
    const invalid = [null, { code: 'UNAVAILABLE' }, [pushed, {}]];
    if (trial % 2) pending.reverse();
    ui.push([pushed]);
    ui.tap(ui.buttons[0]);
    const [armed] = ui.buttons;
    for (let index = 0; index < pending.length; index++) {
      pending[index].ack(invalid[(index + trial) % invalid.length]);
      assert.equal(ui.buttons[0], armed);
      assert.match(armed.className, / armed$/);
    }
    ui.tap(armed);
    assert.equal(ui.requests.length, 1);
    assert.equal(ui.requests[0].event, 'savedPlaylists:load');
    assert.equal(ui.requests[0].data.id, pushed.id);
  }
});

test('a changed collection needs a fresh pair of taps after a push or reconnect', () => {
  const original = { ...playlist, trackIds: ['a', 'b', 'c'] };
  for (const update of [
    { name: 'New name' },
    { trackIds: ['a', 'b', 'c', 'd'] },
    { trackIds: ['b', 'c'] },
    { trackIds: ['c', 'a', 'b'] },
    { trackIds: ['a', 'b', 'd'] },
  ]) for (const reconnect of [false, true]) {
    const ui = setup();
    ui.push([original]);
    ui.tap(ui.buttons[0]);
    const changed = { ...original, ...update };
    if (reconnect) {
      ui.connect();
      ui.requests.shift().ack([changed]);
    } else ui.push([changed]);

    assert.equal(ui.timers.size, 0);
    assert.equal(ui.buttons[0].textContent, changed.name + ' · ' + changed.trackIds.length);
    assert.deepEqual(ui.toasts, [['controller.collectionChanged', 'warning']]);
    ui.tap(ui.buttons[0]);
    assert.equal(ui.requests.length, 0);
    assert.match(ui.buttons[0].className, / armed$/);
    ui.tap(ui.buttons[0]);
    assert.equal(ui.requests.length, 1);
    assert.equal(ui.requests[0].event, 'savedPlaylists:load');
    assert.equal(ui.requests[0].data.id, original.id);
    assert.equal(ui.timers.size, 0);
  }
});

test('unrelated changes and equivalent snapshots preserve the original confirmation deadline', () => {
  const ui = setup();
  ui.push([playlist]);
  ui.tap(ui.buttons[0]);
  const [timer] = ui.timers.keys();
  const same = { ...playlist, updatedAt: 42, trackIds: [...playlist.trackIds] };
  ui.push([{ ...playlist, id: 'other' }, same]);
  ui.connect();
  ui.requests.shift().ack([same]);
  assert.deepEqual([...ui.timers.keys()], [timer]);
  assert.deepEqual(ui.toasts, []);
  ui.tap(ui.buttons[0]);
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.requests[0].event, 'savedPlaylists:load');
  assert.equal(ui.requests[0].data.id, playlist.id);
});

test('the changed collection warning is translated in all five locales', () => {
  const { LOCALES, catalogs } = require('../public/js/i18n.js');
  const messages = LOCALES.map((locale) => catalogs[locale]['controller.collectionChanged']);
  assert.ok(messages.every((message) => message?.trim()));
  assert.equal(new Set(messages).size, 5);
});
