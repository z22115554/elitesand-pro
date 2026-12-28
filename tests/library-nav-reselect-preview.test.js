'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

const navSource = readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8');
const librarySource = readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');
const VIEW_LISTENER = "  document.addEventListener('view:change', (e) => {\n    if (e.detail && e.detail.view === 'library')";
const PUSH_LISTENER = "  SocketClient.on('library:list'";
const READS = ['library:get', 'library:storage:get', 'savedPlaylists:get', 'bgm:list'];

function cut(source, first, last) {
  const a = source.indexOf(first), b = source.indexOf(last, a + first.length);
  assert.ok(a >= 0 && b > a, first);
  return source.slice(a, b);
}

function fixture(initialView = 'library', { canRead = true } = {}) {
  let active = initialView, preview, paints = 0, pauses = 0, removals = 0;
  const reads = [], viewEvents = [], pushes = [], frames = [];
  const handlers = {}, sockets = {};
  const document = {
    querySelector() { return { dataset: { view: active }, classList: { contains: () => active === 'library' } }; },
    addEventListener(type, fn) { handlers[type] = fn; },
    dispatchEvent(event) { viewEvents.push({ ...event.detail }); handlers[event.type]?.(event); },
  };
  const makeTab = view => ({
    dataset: { nav: view }, closest: () => null,
    addEventListener(_event, listener) { this.click = listener; },
  });
  const tabs = Object.fromEntries(['library', 'karaoke', 'general'].map(view => [view, makeTab(view)]));
  const btnRefresh = makeTab('explicit-refresh');
  const views = Object.keys(tabs).map(view => ({
    dataset: { view }, classList: { toggle(_name, value) { if (value) active = view; } },
  }));
  const listEl = {
    closest() { return { classList: { contains: () => active === 'library' } }; },
    querySelectorAll(selector) {
      if (!preview) return [];
      return selector.endsWith(' audio') ? preview.tracks : [preview];
    },
    replaceChildren() { paints++; preview = null; },
  };
  function mount() {
    const panel = {
      tracks: [{ pause() { pauses++; } }, { pause() { pauses++; } }],
      remove() { removals++; preview = null; },
    };
    preview = panel;
    return panel;
  }
  const sandbox = {
    document, window: { addEventListener() {} }, listEl, views, navItems: Object.values(tabs), btnRefresh,
    content: { scrollTop: 280 }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    SocketClient: {
      connected: () => canRead,
      sendWithCallback(name, _data, fn) { reads.push({ name, fn }); },
      on(event, fn) { sockets[event] = fn; },
    },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    setActive() {}, groupOf: name => name, navFor: name => tabs[name],
    render: list => pushes.push(list), renderPlaylistChips() {}, renderMissingBatch() {},
  };
  const virtualFixture = [
    'let virtualStart = 0, virtualEnd = 0, virtualScrollRaf = 0, virtualForceRender = false;',
    'const contentWidth = 800, gridCols = 1, viewMode = "list", VIRTUAL_OVERSCAN_ROWS = 10;',
    'const viewCache = [{ id: "synthetic-song" }];',
    'const getVirtualRange = () => ({ start: 0, end: 1, firstVisible: 0, lastVisible: 1 });',
    'const currentLayoutMetrics = () => ({ cols: 1, step: 1, gap: 0 }), layoutMetrics = currentLayoutMetrics, virtualSpacer = () => null, scrollParent = () => null;',
    'const renderLibraryRow = x => x;',
    'const lastInGroup = new Map(), scrollOf = new Map(), FUTURE_VIEWS = {};',
    'let exactNext = false;',
  ].join('\n');
  runInNewContext([
    virtualFixture,
    cut(navSource, '  function showView(nav', "  setActive(document.querySelector('.view.is-active"),
    cut(librarySource, '  function pausePreviewPanels()', '  function virtualSpacer'),
    cut(librarySource, '  function renderVirtualWindow(', '  function scrollParent'),
    cut(librarySource, '  function scheduleVirtualRender(', '  function hasBacking'),
    cut(librarySource, '  function refresh()', '  const storageCard'),
    cut(librarySource, '  function refreshStorage()', '  // ─── 工具列'),
    cut(librarySource, '  function refreshSavedPlaylists(', '  // BGM 清單成員'),
    cut(librarySource, '  function refreshBgmMembership()', '  function showNewForm'),
    "  " + librarySource.split('\n').find(line => line.includes("if (btnRefresh) btnRefresh.addEventListener('click', refresh);")).trim(),
    cut(librarySource, VIEW_LISTENER, '})();'),
  ].join('\n'), sandbox);

  return {
    mount, viewEvents, pushes,
    click(view, isTrusted = true) {
      tabs[view].click({ isTrusted });
      while (frames.length) frames.shift()();
    },
    explicitRefresh() { btnRefresh.click({ isTrusted: true }); },
    reconnect() { sockets['connection-change'](true); },
    push(data) { sockets['library:list'](data); },
    readNames: () => reads.map(r => r.name),
    get preview() { return preview; },
    get pauses() { return pauses; },
    get paints() { return paints; },
    get removals() { return removals; },
    get active() { return active; },
  };
}

for (const canRead of [true, false]) {
  test('same active library tab retains its two-track preview (' + (canRead ? 'connected' : 'disconnected') + ')', () => {
    const f = fixture('library', { canRead });
    const panel = f.mount();
    f.click('library');
    assert.equal(f.preview, panel);
    assert.equal(f.pauses, 0);
    assert.equal(f.paints, 0);
    assert.deepEqual(f.readNames(), []);
    assert.equal(f.viewEvents.length, 1, 'other listeners still get the original navigation event');
    assert.equal(f.viewEvents[0].view, 'library');
  });
}

test('actual reentry, programmatic same-page opening and return to live keep their previous behavior', () => {
  const f = fixture('general');
  f.click('library');
  assert.deepEqual(f.readNames(), READS);
  assert.equal(f.paints, 1);
  f.mount();
  f.click('library', false);
  assert.deepEqual(f.readNames(), [...READS, ...READS]);
  assert.equal(f.paints, 2);
  assert.equal(f.pauses, 2);
  f.mount();
  f.click('karaoke');
  assert.equal(f.active, 'karaoke');
  assert.equal(f.pauses, 4);
  assert.equal(f.removals, 1);
  assert.equal(f.viewEvents.length, 3);
});

test('the explicit refresh, reconnect, and actual library update are unaffected', () => {
  const f = fixture();
  f.explicitRefresh();
  assert.deepEqual(f.readNames(), ['library:get']);
  f.reconnect();
  assert.deepEqual(f.readNames(), ['library:get', ...READS]);
  const data = [{ id: 'genuine-update' }];
  f.push(data);
  assert.deepEqual(f.pushes, [data]);
});
