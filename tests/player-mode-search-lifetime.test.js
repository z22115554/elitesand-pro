'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
function section(from, until) {
  const start = code.indexOf(from);
  const end = code.indexOf(until, start);
  assert.ok(start >= 0 && end > start);
  return code.slice(start, end);
}

function fixture() {
  const pending = [], rendered = [], status = [], annotations = [], fullRenders = [];
  const context = {
    AbortController, searchGeneration: 0, searchController: null,
    view: { kind: 'queue' }, viewItems: [], known: new Map(), t: (key) => key,
    renderSources() {},
    renderList(message) {
      if (message) status.push({ kind: context.view.kind, message });
      else rendered.push([context.view.kind, ...context.viewItems.map(item => item.title)]);
    },
    renderAll() {
      fullRenders.push(context.view.kind);
      context.renderList();
    },
    send: (type, payload) => {
      if (type === 'player:annotate') return new Promise(resolve => annotations.push({ payload, resolve }));
      if (type === 'player:library:list') return { ok: true, items: [{ key: 'L', title: 'Library song' }] };
      if (type === 'player:playlist:get') return { ok: true, playlist: { items: [{ key: 'P', title: 'Saved song' }] } };
      throw Error(type);
    },
    PinAuth: { fetchWithPin: async () => ({ json: async () => ({ success: true, playlist: { title: 'Account', items: [] } }) }) },
    window: { AppShared: { requestYouTubeSearch: (_body, update, controller) => new Promise((resolve, reject) => {
      pending.push({ update, controller, resolve, reject });
    }) } },
  };
  const first = code.includes('  function setListView(') ? '  function setListView(' : '  function openQueue(';
  vm.runInNewContext(section(first, '  // ═══════════════════════ 登入 YouTube Music') +
    section('  async function runSearch(', '  // ═══════════════════════ 中間：'), context);
  return { ...context, pending, rendered, status, annotations, fullRenders, current: () => context.view.kind,
    controller: () => context.searchController };
}

test('leaving player search aborts it and a stale rejection cannot remove the queue rows', async () => {
  const f = fixture();
  const search = f.runSearch('old keyword');
  const first = f.pending[0];
  f.openQueue();
  first.reject(Error('old timeout'));
  await search;
  assert.equal(first.controller.signal.aborted, true);
  assert.deepEqual(f.rendered, [['queue']]);
  assert.equal(f.status.some(({ kind }) => kind === 'queue'), false);
});

test('every other source retires search, including handlers that ignore abort and deliver a batch', async () => {
  for (const open of ['openLibrary', 'openPlaylist', 'openAccountPlaylist']) {
    const f = fixture();
    const search = f.runSearch('old keyword');
    const first = f.pending[0];
    await f[open]('selected');
    first.update({ results: [{ videoId: 'stale', title: 'Do not paint' }] });
    first.resolve();
    await search;
    assert.equal(first.controller.signal.aborted, true);
    assert.equal(f.annotations.length, 0);
    assert.notEqual(f.current(), 'search');
  }
});

test('new/current search still uses valid results and shows a genuine failure only in its own view', async () => {
  const f = fixture();
  const old = f.runSearch('old keyword');
  const next = f.runSearch('new keyword');
  assert.equal(f.pending[0].controller.signal.aborted, true);
  f.pending[0].reject(Error('old timeout'));
  f.pending[1].update({ results: [{ videoId: 'new', title: 'Current result' }] });
  f.annotations[0].resolve({ ok: true, items: [{ key: 'yt:new', title: 'Current result' }] });
  f.pending[1].resolve();
  await Promise.all([old, next]);
  assert.equal(f.rendered.at(-1)?.[1], 'Current result');

  const same = f.runSearch('actually fails');
  f.pending[2].reject(Error('current timeout'));
  await same;
  assert.equal(f.status.at(-1)?.message, 'playerMode.empty.searchFailed');
});

test('an annotation that was already outstanding is ignored after changing sources', async () => {
  const f = fixture();
  const search = f.runSearch('first keyword');
  f.pending[0].update({ results: [{ videoId: 'first', title: 'first result' }] });
  f.pending[0].resolve();
  await search;
  f.openQueue();
  f.annotations[0].resolve({ ok: true, items: [{ key: 'yt:first', title: 'first result' }] });
  await Promise.resolve();
  assert.deepEqual(f.rendered, [['queue']]);
});

test('progressive search paints only result rows while richer titles arrive or annotation fails', async () => {
  const f = fixture();
  const search = f.runSearch('current keyword');
  const batch = async (title, ok = true) => {
    f.pending[0].update({ results: [{ videoId: 'one', title }] });
    const { payload, resolve } = f.annotations.at(-1);
    resolve(ok ? { ok, items: payload.items } : { ok });
    await Promise.resolve();
  };
  await batch('First title');
  await batch('Updated title');
  await batch('Unavailable', false);
  f.pending[0].resolve();
  await search;
  assert.deepEqual(f.rendered, [['search', 'First title'], ['search', 'Updated title'], ['search']]);
  assert.deepEqual(f.fullRenders, []);
});


function queueFilterFixture() {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<input id="pm-queue-filter-input"[^>]+\btype="search"/);
  const inputEvents = new Map();
  const clearEvents = new Map();
  let focused = false;
  let renders = 0;
  const rows = [];
  const input = {
    value: '',
    addEventListener: (event, listener) => inputEvents.set(event, listener),
    focus: () => { focused = true; },
    blur: () => { focused = false; },
  };
  const context = {
    queueFilter: '', view: { kind: 'queue' }, viewItems: [], window: {},
    state: { playlists: [], queue: { currentKey: 'city', items: [
      { key: 'sea', title: '海面' }, { key: 'city', title: '城市' },
    ] } },
    els: {
      queueFilter: {}, queueFilterInput: input,
      queueFilterClear: { addEventListener: (event, listener) => clearEvents.set(event, listener) },
      viewTitle: {}, viewSub: {},
      list: { replaceChildren() { renders++; rows.length = 0; }, append(row) { rows.push(row); } },
    },
    renderRow: (item, index, current) => [item.key, index, current],
    t: (key) => key,
    accountPlaylistTitle: () => '',
  };
  vm.runInNewContext(
    section("  els.queueFilterInput?.addEventListener('input'", "  els.autoplay?.addEventListener('click'") +
    section('  function currentListItems()', '  function renderIndexCell(') +
    '\nrenderList();', context,
  );
  const snapshot = () => ({ value: input.value, rows: rows.slice(), focused, renders });
  return {
    snapshot,
    type(value) { input.focus(); input.value = value; inputEvents.get('input')(); },
    press(fields = {}) {
      const event = { key: 'Escape', keyCode: 27, isComposing: false,
        defaultPrevented: false, stopped: false, ...fields,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.stopped = true; },
      };
      inputEvents.get('keydown')(event);
      return { prevented: event.defaultPrevented, bubbles: !event.stopped };
    },
    clear() { clearEvents.get('click')(); },
  };
}

for (const [kind, composing] of [
  ['composing', { isComposing: true }],
  ['legacy IME', { keyCode: 229 }],
]) {
  test('player queue search ' + kind + ' Escape leaves the existing filter and focus for IME', () => {
    const f = queueFilterFixture();
    f.type('海');
    const before = f.snapshot();
    assert.deepEqual(before.rows, [['sea', 0, false]]);
    const effect = f.press(composing);
    assert.deepEqual(f.snapshot(), before);
    // Do not steal the IME's default action or run a document Escape handler.
    assert.deepEqual(effect, { prevented: false, bubbles: false });
    assert.deepEqual(f.press(), { prevented: true, bubbles: false });
    assert.deepEqual(f.snapshot().rows, [['sea', 0, false], ['city', 1, true]]);
  });

  test('player queue search ' + kind + ' Escape does not blur an empty filter', () => {
    const f = queueFilterFixture();
    f.type('');
    const before = f.snapshot();
    assert.equal(before.focused, true);
    const effect = f.press(composing);
    assert.deepEqual(f.snapshot(), before);
    assert.deepEqual(effect, { prevented: false, bubbles: false });
  });
}

test('player queue search ordinary keys and clear retain their established behavior', () => {
  const f = queueFilterFixture();
  f.type('海');
  const before = f.snapshot();
  assert.deepEqual(f.press({ key: 'ArrowLeft', keyCode: 37 }), { prevented: false, bubbles: true });
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual(f.press(), { prevented: true, bubbles: false });
  assert.deepEqual(f.snapshot(), { value: '', rows: [['sea', 0, false], ['city', 1, true]], focused: true, renders: before.renders + 1 });
  assert.deepEqual(f.press(), { prevented: true, bubbles: false });
  assert.equal(f.snapshot().focused, false);
  f.type('海');
  f.clear();
  assert.equal(f.snapshot().value, '');
  assert.equal(f.snapshot().focused, true);
});
