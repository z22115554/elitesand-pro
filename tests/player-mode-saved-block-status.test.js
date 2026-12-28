'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../public/js/player-mode.js'), 'utf8');
function cut(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
const body = cut('  function fmtTime(', '  // ═══════════════════════ 模式')
  + cut('  function addSourceCover(', '  async function openLibrary(')
  + cut('  function absorbState(', "  SocketClient.on('player:mode'")
  + cut('  function statusFor(', '  function currentListItems(')
  + cut('  function renderIndexCell(', '  /** 只更新狀態欄')
  + cut('  async function playFromView(', '  function renderNowState(');
const copy = (v) => JSON.parse(JSON.stringify(v));

class Node {
  constructor() {
    this.dataset = {};
    this.children = [];
    this.attrs = {};
    this.className = '';
    this.textContent = '';
    this.style = { setProperty() {} };
    this.handlers = new Map();
    this.classList = {
      toggle: (k, value) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        if (value) classes.add(k);
        else classes.delete(k);
        this.className = [...classes].join(' ');
      },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; }
  get childElementCount() { return this.children.length; }
  addEventListener(k, fn) { this.handlers.set(k, fn); }
  click() { this.handlers.get('click')?.({ stopPropagation() {} }); }
  flatten() { return [this, ...this.children.flatMap((n) => n.flatten())]; }
}

const A = 'yt:fixtureAAAA';
const B = 'yt:fixtureBBBB';
const row = (key, status, other = {}) => ({
  key, title: 'Synthetic ' + key, source: 'youtube', canBlacklist: true, duration: 180,
  ...(status === undefined ? {} : { status }), ...other,
});
const statusLabel = (code) => `playerMode.status.${code}`;
const actions = { enqueue: 'playerMode.action.enqueue', block: 'playerMode.action.blacklist' };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function fixture() {
  const handlers = new Map(), requests = [], alarms = [], replies = [];
  const els = Object.fromEntries(['queueCount', 'libraryCount', 'playlists', 'playlistsEmpty', 'cacheUsage']
    .map((id) => [id, new Node()]));
  let visible = [];
  const state = (items = []) => ({
    mode: 'player', queue: { items }, playlists: [
      { id: 'saved', title: 'Saved fixture', count: 3 },
      { id: 'other', title: 'Other fixture', count: 1 },
    ],
  });
  const context = vm.createContext({
    document: { createElement: () => new Node() }, screen: { querySelectorAll: () => [] }, els,
    SocketClient: { on: (name, apply) => handlers.set(name, apply) },
    switcher: { fromServer() {} }, known: new Map(), jobs: new Map(),
    mode: 'player', state: state(), now: null, searchController: null, view: { kind: 'queue' }, viewItems: [],
    renderList() {}, renderAccount() {}, renderNow() {}, renderOutput() {}, renderPreview() {}, reconcile() {},
    renderAll() {
      context.renderSources();
      const rows = context.view.kind === 'queue' ? context.state.queue.items : context.viewItems;
      visible = rows.map((item, index) => context.renderRow(item, index, false));
    },
    t: (key) => key,
    toast: (...args) => alarms.push(args),
    send(name, payload) {
      requests.push([name, copy(payload)]);
      if (name === 'player:playlist:get' || name === 'player:annotate') {
        return new Promise((resolve) => replies.push({ name, resolve }));
      }
      if (name === 'player:enqueue' || name === 'player:blacklist:add') return Promise.resolve({ ok: true });
      assert.fail(`unexpected command: ${name}`);
    },
  });
  vm.runInContext(body, context);
  context.renderAll();

  function action(index, key) {
    return visible[index]?.flatten().find((node) => node.attrs['aria-label'] === actions[key]);
  }
  return {
    requests, alarms, replies, context,
    clickList(index = 0) { els.playlists.children[index].children[0].click(); },
    async respond(index, items) {
      replies[index].resolve({ ok: true, playlist: { items: copy(items) } });
      await flush();
    },
    async open(items, index = 0) {
      this.clickList(index);
      await this.respond(replies.length - 1, items);
    },
    paint(index) {
      const el = visible[index];
      const cell = el.flatten().find((node) => node.className.startsWith('pm-row-s '));
      return { status: cell.children[0]?.textContent || '', tooltip: cell.title || '',
        blocked: el.className.split(' ').includes('is-blocked'), enqueue: Boolean(action(index, 'enqueue')),
        block: Boolean(action(index, 'block')) };
    },
    async click(index, key) {
      const button = action(index, key);
      if (!button) return false;
      button.click();
      await flush();
      return true;
    },
    pushQueue(items) { handlers.get('player:state')(state(copy(items))); },
    pushNow(item) { handlers.get('player:now')(copy(item)); context.renderAll(); },
  };
}

test('returns to a saved list with an explicitly unblocked track and can explicitly enqueue it', async () => {
  const f = fixture();
  await f.open([row(A, 'ready'), row(B, 'blocked', { reason: 'old fixture rule' })]);
  const old = f.context.known.get(B);
  assert.equal(f.paint(1).enqueue, false);
  await f.open([row(A, 'ready')], 1);
  await f.open([row(A, 'ready'), row(B, 'ready')]);

  assert.deepEqual(f.paint(1), { status: statusLabel('ready'), tooltip: '', blocked: false, enqueue: true, block: true });
  assert.equal(f.context.known.get(B), old, 'do not rewrite the shared cache');
  assert.deepEqual(f.requests.map(([name]) => name), Array(3).fill('player:playlist:get'));
  assert.deepEqual(f.alarms, []);
  assert.equal(await f.click(1, 'enqueue'), true);
  assert.equal(f.requests.at(-1)[1].item.key, B);
  assert.deepEqual(f.requests.map(([name]) => name), [...Array(3).fill('player:playlist:get'), 'player:enqueue']);
});

test('the fresh saved list displays confirmed blocked state on each occurrence of the same song', async () => {
  const f = fixture();
  await f.open([row(B, 'ready'), row(A, 'ready')]);
  await f.open([row(B, 'blocked', { reason: 'fixture rule A' }), row(A, 'ready'),
    row(B, 'blocked', { reason: 'fixture rule B' })]);
  assert.deepEqual(f.paint(0), { status: statusLabel('blocked'), tooltip: 'fixture rule A', blocked: true, enqueue: false, block: false });
  assert.deepEqual(f.paint(2), { status: statusLabel('blocked'), tooltip: 'fixture rule B', blocked: true, enqueue: false, block: false });
  assert.equal(f.paint(1).enqueue, true);
  assert.equal(f.context.known.get(B).status, 'ready');
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.alarms, []);
});

test('missing or unfamiliar status cannot release a previously blocked row', async () => {
  const f = fixture();
  await f.open([row(B, 'blocked', { reason: 'fixture rule' })]);
  for (const status of [undefined, null, 'pending', 'BLOCKED']) {
    await f.open([row(B, status)]);
    assert.equal(f.paint(0).status, statusLabel('blocked'));
    assert.equal(f.paint(0).enqueue, false);
  }
  assert.equal(f.requests.length, 5);
  assert.deepEqual(f.alarms, []);
});

test('a newer queue snapshot during a saved-list GET wins without changing the shared data', async () => {
  const f = fixture();
  await f.open([row(B, 'ready')]);
  f.clickList();
  f.pushQueue([row(B, 'blocked', { reason: 'new queue fact' })]);
  const queueRow = f.context.known.get(B);
  await f.respond(1, [row(B, 'ready')]);
  assert.equal(f.paint(0).status, statusLabel('blocked'));
  assert.equal(f.paint(0).tooltip, 'new queue fact');
  assert.equal(f.context.known.get(B), queueRow);
  assert.equal(f.requests.length, 2);
});

test('a later current-song update and clear during the GET cannot be undone by its old row record', async () => {
  const f = fixture();
  await f.open([row(B, 'ready')]);
  f.clickList();
  f.pushNow(row(B, 'blocked', { reason: 'newer row push' }));
  f.pushNow(null);
  await f.respond(1, [row(B, 'ready')]);
  assert.equal(f.paint(0).tooltip, 'newer row push');
  assert.equal(f.paint(0).enqueue, false);
  assert.equal(f.requests.length, 2);
});

test('a subsequently received row push replaces view-only status; queue keeps shared authority', async () => {
  const f = fixture();
  await f.open([row(B, 'blocked')]);
  await f.open([row(B, 'ready')]);
  assert.equal(f.paint(0).enqueue, true);
  f.pushNow(row(B, 'blocked', { reason: 'now push' }));
  assert.equal(f.paint(0).tooltip, 'now push');
  assert.equal(f.paint(0).enqueue, false);
  f.pushQueue([row(B, 'ready')]);
  assert.equal(f.paint(0).enqueue, true);
  f.context.openQueue();
  assert.equal(f.paint(0).status, statusLabel('ready'));
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.alarms, []);
});

test('an older open of the same list cannot replace a newer visit or clear its accepted status', async () => {
  const f = fixture();
  await f.open([row(B, 'blocked')]);
  f.clickList();
  await f.open([row(A, 'ready')], 1);
  await f.open([row(B, 'ready')]);
  assert.equal(f.paint(0).status, statusLabel('ready'));
  await f.respond(1, [row(B, 'blocked', { reason: 'old visit' })]);
  assert.equal(f.paint(0).status, statusLabel('ready'));
  assert.equal(f.context.known.get(B).status, 'blocked', 'the newer visit owns only its display');
  assert.equal(f.requests.length, 4);
});

test('another saved playlist only uses its own accepted status, and the known unchanged refresh stays ordinary', async () => {
  const f = fixture();
  await f.open([row(B, 'blocked')]);
  await f.open([row(B, 'ready')]);
  assert.equal(f.paint(0).enqueue, true);
  await f.open([row(B, 'blocked')], 1);
  assert.equal(f.paint(0).enqueue, false);
  await f.open([row(A, 'ready')]);
  assert.equal(f.paint(0).enqueue, true);
  assert.equal(f.requests.length, 4);
  assert.deepEqual(f.alarms, []);
});

test('an explicit single-row block annotation still repaints its own active saved row', async () => {
  const f = fixture();
  await f.open([row(B, 'blocked')]);
  await f.open([row(B, 'ready')]);
  assert.equal(await f.click(0, 'block'), true);
  assert.deepEqual(f.requests.map(([name]) => name), [
    'player:playlist:get', 'player:playlist:get', 'player:blacklist:add', 'player:annotate',
  ]);
  f.replies[2].resolve({ ok: true, items: [row(B, 'blocked', { reason: 'accepted single row' })] });
  await flush();
  assert.equal(f.paint(0).tooltip, 'accepted single row');
  assert.equal(f.paint(0).enqueue, false);
  assert.deepEqual(f.alarms, [['playerMode.toast.blacklisted', 'success']]);
});
