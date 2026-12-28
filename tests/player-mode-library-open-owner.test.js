'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../' + file), 'utf8');
function cut(code, from, until) {
  const start = code.indexOf(from);
  const end = code.indexOf(until, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return code.slice(start, end);
}

const player = read('public/js/player-mode.js');
const socketClient = read('public/js/socket-client.js');
const server = read('server/routes/handlers/player-mode.js');
const buttonsStart = "  screen.querySelectorAll('[data-pm-view]').forEach((button) => {\n    button.addEventListener('click'";
const sources = cut(player, buttonsStart, '  async function openAccountPlaylist(');
const send = cut(player, '  function send(event, data)', '  function fmtTime(');
const transport = cut(socketClient, '  function sendWithCallback(', '  /**\n   * 註冊事件監聽');
const readRoute = cut(server, "  on('player:library:list'", "  on('player:annotate'");

function fixture() {
  let now = 0, timerId = 0;
  const timers = new Map();
  const sent = [], paints = [], transportErrors = [], routes = new Map();
  const buttons = ['library', 'queue'].map(pmView => ({
    dataset: { pmView },
    addEventListener(type, callback) {
      assert.equal(type, 'click');
      this.click = callback;
    },
  }));
  const sandbox = {
    screen: { querySelectorAll(selector) { assert.equal(selector, '[data-pm-view]'); return buttons; } },
    isConnected: true,
    socket: { emit(name, data, reply) {
      assert.equal(name, 'player:library:list'); // Selecting a source reads only; it never plays.
      sent.push({ name, data, reply });
    } },
    emit(name, data) { transportErrors.push([name, data.event]); },
    setTimeout(callback, ms) {
      const id = ++timerId;
      timers.set(id, { callback, due: now + ms });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    searchController: null, view: { kind: 'queue' }, viewItems: [], known: new Map(),
    t: key => key, renderSources() {},
    renderList(message) { paints.push([message]); },
    renderAll() { paints.push([sandbox.view.kind, ...keys()]); },
  };
  const keys = () => Array.from(sandbox.viewItems, item => item.key);
  vm.runInNewContext(transport + '\nconst SocketClient = { sendWithCallback };\n' + send + sources, sandbox);
  vm.runInNewContext(readRoute, { on: (name, handler) => routes.set(name, handler) });

  return {
    sent, paints, transportErrors, keys,
    kind: () => sandbox.view.kind,
    known: () => [...sandbox.known.keys()],
    connected: value => { sandbox.isConnected = value; },
    library: () => buttons[0].click(),
    queue: () => buttons[1].click(),
    reply(index, ...keys) {
      const request = sent[index];
      request.reply(routes.get(request.name)({ libraryItems: () => keys.map(key => ({ key })) }));
    },
    tick(ms) {
      now += ms;
      for (const [id, timer] of timers) if (timer.due <= now && timers.has(id)) timer.callback();
    },
  };
}

test('reopened library rows survive an older socket timeout after reconnect', async () => {
  const f = fixture();
  f.library();
  f.tick(500);
  f.connected(false); // A emitted, but no ACK arrived before the connection was lost.
  f.tick(1000);
  f.connected(true);
  f.queue();
  f.library();
  f.reply(1, 'lib:new-a', 'lib:new-b');
  await Promise.resolve();
  assert.deepEqual(f.keys(), ['lib:new-a', 'lib:new-b']);
  const paints = f.paints.length;

  f.tick(6500); // The unmodified transport still fires the original 8-second timeout.
  await Promise.resolve();
  assert.deepEqual(f.keys(), ['lib:new-a', 'lib:new-b']);
  assert.equal(f.paints.length, paints);
  assert.deepEqual(f.transportErrors, [['operation:error', 'player:library:list']]);
  assert.equal(f.sent.length, 2);
});

test('older library success does not replace or paint over either pending or loaded newer rows', async () => {
  for (const olderFirst of [true, false]) {
    const f = fixture();
    f.library();
    f.library();
    if (!olderFirst) {
      f.reply(1, 'lib:new');
      await Promise.resolve();
    }
    const paints = f.paints.length;
    f.reply(0, 'lib:old');
    await Promise.resolve();
    assert.deepEqual(f.keys(), olderFirst ? [] : ['lib:new']);
    assert.equal(f.paints.length, paints);
    assert.equal(f.known().includes('lib:old'), false);
    if (olderFirst) {
      f.reply(1, 'lib:new');
      await Promise.resolve();
    }
    assert.deepEqual(f.keys(), ['lib:new']);
    assert.deepEqual(f.known(), ['lib:new']);
  }
});

test('newest empty and timeout still show the existing empty view; a manual retry can load', async () => {
  const f = fixture();
  f.library();
  f.reply(0, 'lib:previous');
  await Promise.resolve();
  assert.deepEqual(f.keys(), ['lib:previous']);
  f.library();
  f.reply(1);
  await Promise.resolve();
  assert.deepEqual(f.paints.at(-1), ['library']);
  assert.deepEqual(f.transportErrors, []);

  f.library();
  f.tick(8000);
  await Promise.resolve();
  assert.deepEqual(f.paints.at(-1), ['library']);
  assert.deepEqual(f.transportErrors, [['operation:error', 'player:library:list']]);

  f.library();
  f.reply(3, 'lib:retry');
  await Promise.resolve();
  assert.deepEqual(f.keys(), ['lib:retry']);
  assert.equal(f.sent.length, 4);
});

test('leaving the library for queue still retires an outstanding reply', async () => {
  const f = fixture();
  f.library();
  f.queue();
  f.reply(0, 'lib:detached');
  await Promise.resolve();
  assert.equal(f.kind(), 'queue');
  assert.deepEqual(f.paints.at(-1), ['queue']);
  assert.deepEqual(f.known(), []);
  assert.equal(f.sent.length, 1);
});
