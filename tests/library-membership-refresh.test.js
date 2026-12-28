'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');
function fixture(active) {
  const replies = new Map();
  let paints = 0, chips = 0;
  const c = {
    activePlaylistId: active, savedPlaylists: [{ id: 'favorites' }], BGM_PLAYLIST_ID: 'bgm', bgmTrackIds: ['t1'],
    SocketClient: { connected: () => true, sendWithCallback: (event, _data, fn) => replies.set(event, fn) },
    renderPlaylistChips() { chips++; }, applyView() { paints++; },
  };
  vm.runInNewContext(source.slice(source.indexOf('  function applySavedPlaylists('), source.indexOf('  function showNewForm(')), c);
  return { c, paints: () => paints, chips: () => chips,
    refresh: (event, reply) => {
      if (event === 'bgm:list') c.refreshBgmMembership();
      else c.refreshSavedPlaylists();
      replies.get(event)(reply, reply === null ? { code: 'TIMEOUT' } : undefined);
    } };
}
test('saved playlists are retained on timeout; an authoritative empty reply clears them', () => {
  const f = fixture('favorites');
  f.refresh('savedPlaylists:get', null);
  assert.equal(f.c.activePlaylistId, 'favorites');
  assert.equal(f.c.savedPlaylists.length, 1);
  assert.equal(f.paints(), 0);
  assert.equal(f.chips(), 0);
  f.refresh('savedPlaylists:get', []);
  assert.equal(f.c.activePlaylistId, null);
  assert.equal(f.c.savedPlaylists.length, 0);
  assert.equal(f.paints(), 1);
});
test('BGM membership retains known tracks on bad replies but honors an empty trackIds array', () => {
  const f = fixture('bgm');
  f.refresh('bgm:list', null);
  f.refresh('bgm:list', { ok: false, trackIds: [] });
  f.refresh('bgm:list', { tracks: [] });
  assert.deepEqual(f.c.bgmTrackIds, ['t1']);
  assert.equal(f.paints(), 0);
  f.refresh('bgm:list', { ok: true, trackIds: [] });
  assert.deepEqual(f.c.bgmTrackIds, []);
  assert.equal(f.c.activePlaylistId, 'bgm');
  assert.equal(f.chips(), 1);
  assert.equal(f.paints(), 1);
});


test('interleaved failed refreshes never replace confirmed membership across saved and BGM views', () => {
  for (let trial = 0; trial < 48; trial++) {
    const active = trial % 2 ? 'favorites' : 'bgm';
    const f = fixture(active);
    const known = [{ id: 'favorites' }, { id: 'new-' + trial }];
    const knownBgm = ['track-' + trial];
    f.refresh('savedPlaylists:get', known);
    f.refresh('bgm:list', { ok: true, trackIds: knownBgm });
    const before = [f.paints(), f.chips()];
    const bad = [null, 'unavailable', { error: 'unavailable' }];
    for (let i = 0; i < bad.length; i++) {
      f.refresh('savedPlaylists:get', bad[(trial + i) % bad.length]);
      f.refresh('bgm:list', [null, { ok: false, trackIds: [] }, {}][(trial + i) % 3]);
    }
    assert.deepEqual([f.paints(), f.chips()], before);
    assert.equal(f.c.activePlaylistId, active);
    assert.deepEqual(f.c.savedPlaylists, known);
    assert.deepEqual(f.c.bgmTrackIds, knownBgm);
    f.refresh('bgm:list', { ok: true, trackIds: [] });
    f.refresh('savedPlaylists:get', []);
    assert.equal(f.c.activePlaylistId, active === 'bgm' ? active : null);
    assert.deepEqual(f.c.savedPlaylists, []);
    assert.deepEqual(f.c.bgmTrackIds, []);
  }
});

test('dragging a virtualized collection moves the visible song, not its window-relative counterpart', () => {
  const util = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8');
  const SharedUtils = vm.runInNewContext(util + '\nwindow.SharedUtils', { window: {} });
  const start = source.indexOf('  function canReorderCollection(');
  const end = source.indexOf('  function reorderActivePlaylist(', start);
  assert.ok(start >= 0 && end > start);
  const ids = Array.from({ length: 160 }, (_, i) => String(i + 1));
  for (const [offset, from, target, lower, expected] of [
    [71, 92, 98, true, 98], [54, 95, 85, false, 85], [54, 86, null, false, 160],
    [0, 2, 6, true, 6], [71, 92, 93, false, 92],
  ]) {
    const handlers = {}, sent = [];
    const rows = ids.slice(offset, offset + 55).map(id => ({
      id, classList: { add() {} }, getBoundingClientRect: () => ({ top: 0, height: 40 }),
    }));
    const listEl = { querySelectorAll: () => rows, addEventListener: (type, cb) => { handlers[type] = cb; } };
    vm.runInNewContext(source.slice(start, end), {
      SharedUtils, listEl, activePlaylistId: 'saved', searchQuery: '', filterMode: 'all',
      virtualStart: offset, viewCache: ids.map(id => ({ id })), closePlaylistPopover() {},
      reorderActivePlaylist: next => sent.push(Array.from(next)),
    });
    const event = n => ({ target: { closest: () => rows.find(r => r.id === String(n)) },
      dataTransfer: { setData() {} }, preventDefault() {}, clientY: lower ? 35 : 5 });
    handlers.pointerdown(event(from));
    handlers.dragstart(event(from));
    handlers.drop(event(target));
    const result = ids.slice();
    result.splice(expected - 1, 0, result.splice(from - 1, 1)[0]);
    assert.deepEqual(sent, from === expected ? [] : [result]);
  }
});

function deletionFixture() {
  const drawings = [];
  const sent = [];
  const notices = [];
  let confirm;
  const f = {
    activePlaylistId: 'a',
    savedPlaylists: [{ id: 'a', name: '歌單 A' }, { id: 'b', name: '歌單 B' }],
    BGM_PLAYLIST_ID: '__bgm__',
    getActivePlaylist() {
      return f.activePlaylistId === '__bgm__' ? { id: '__bgm__', isBgm: true }
        : f.savedPlaylists.find((entry) => entry.id === f.activePlaylistId);
    },
    window: { PanelConfirm: { request: (options) => new Promise((resolve) => { confirm = { options, resolve }; }) } },
    tx: (key, values) => values?.name || key,
    toast: (...args) => notices.push(args),
    playlistError: () => 'failure',
    closePlaylistPopover: () => drawings.push('close'),
    renderPlaylistChips: () => drawings.push('chips'),
    applyView: () => drawings.push('rows'),
    SocketClient: { sendWithCallback: (event, id, callback) => sent.push({ event, id, callback }) },
  };
  const use = (a, b) => vm.runInNewContext(source.slice(source.indexOf(a), source.indexOf(b)), f);
  use('  function setActivePlaylist(', '  function refreshSavedPlaylists(');
  use('  async function deletePlaylist(', '  async function loadActivePlaylist(');
  return { f, sent, drawings, notices, async remove(accept = true) {
    const pending = f.deletePlaylist();
    assert.equal(confirm.options.title, '歌單 A');
    confirm.resolve(accept);
    await pending;
    if (accept) {
      assert.deepEqual(sent.map(({ event, id }) => [event, id]), [['savedPlaylists:delete', 'a']]);
      return sent[0].callback;
    }
  } };
}

test('deletion ACK after visiting a different saved or BGM collection only removes the original chip', async () => {
  for (const next of ['b', '__bgm__', null]) {
    const { f, drawings, remove } = deletionFixture();
    const ack = await remove();
    f.setActivePlaylist(next);
    const before = drawings.length;
    ack({ ok: true });
    assert.equal(f.activePlaylistId, next);
    assert.equal(f.savedPlaylists.length, 1);
    assert.equal(f.savedPlaylists[0].id, 'b');
    assert.deepEqual(drawings.slice(before), ['chips']);
  }
});

test('broadcast deletion followed by an ACK does not reset a newer selection or repaint twice', async () => {
  const { f, drawings, remove } = deletionFixture();
  const ack = await remove();
  f.applySavedPlaylists([{ id: 'b', name: '歌單 B' }]);
  assert.equal(f.activePlaylistId, null);
  f.setActivePlaylist('b');
  const before = drawings.length;
  ack({ ok: true });
  assert.equal(f.activePlaylistId, 'b');
  assert.equal(drawings.length, before);
});

test('deletion still returns to All if the removed collection remains selected before its ACK', async () => {
  const { f, drawings, remove } = deletionFixture();
  const ack = await remove();
  ack({ ok: true });
  assert.equal(f.activePlaylistId, null);
  assert.equal(f.savedPlaylists.length, 1);
  assert.deepEqual(drawings, ['close', 'chips', 'rows']);
});

test('cancel or rejection keeps both collections and never clears the current selection', async () => {
  const f = deletionFixture();
  await f.remove(false);
  assert.equal(f.sent.length, 0);
  const ack = await f.remove();
  f.f.setActivePlaylist('b');
  ack({ ok: false });
  assert.equal(f.f.activePlaylistId, 'b');
  assert.equal(f.f.savedPlaylists.length, 2);
  assert.deepEqual(f.notices, [['failure', 'error']]);
});

test('playlist picker stays open for its own captured scrolls, but still dismisses on outside interaction', () => {
  const closeStart = source.indexOf('  function closePlaylistPopover()');
  const openStart = source.indexOf('  function openPlaylistPopover(', closeStart);
  const eventsStart = source.indexOf("  document.addEventListener('pointerdown'", openStart);
  const eventsEnd = source.indexOf('  if (chipsEl)', eventsStart);
  assert.ok(closeStart >= 0 && openStart > closeStart && eventsStart > openStart && eventsEnd > eventsStart);
  const body = source.slice(closeStart, openStart) + source.slice(eventsStart, eventsEnd);
  const cases = [
    ['picker scroll', 'scroll', 'picker', true],
    ['descendant scroll', 'scroll', 'child', true],
    ['library scroll', 'scroll', 'library', false],
    ['document scroll', 'scroll', 'document', false],
    ['non-Node/window scroll', 'scroll', 'window', false],
    ['null scroll target', 'scroll', 'null', false],
    ['Escape', 'keydown', 'document', false],
    ['outside pointer', 'pointerdown', 'library', false],
    ['inside pointer', 'pointerdown', 'child', true],
    ['anchor pointer', 'pointerdown', 'anchor', true],
    ['other key', 'keydown', 'document', true],
    ['no picker', 'scroll', 'library', false],
    ['no picker/window', 'scroll', 'window', false],
  ];
  const actual = [];
  for (const [name, type, targetName, keep] of cases) {
    class FixtureNode {
      constructor(id, parent = null) { this.id = id; this.parent = parent; }
      contains(target) {
        if (!(target instanceof FixtureNode)) throw new TypeError('expected a Node');
        for (let node = target; node; node = node.parent) if (node === this) return true;
        return false;
      }
      closest(selector) { return this.id === 'anchor' && selector === '.lib-playlist-add' ? this : null; }
    }
    const document = new FixtureNode('document');
    const picker = new FixtureNode('picker', document);
    const targets = {
      document, picker, child: new FixtureNode('child', picker),
      library: new FixtureNode('library', document),
      anchor: new FixtureNode('anchor', document), window: {}, null: null,
    };
    const events = new Map();
    document.addEventListener = (type, handler, capture) => events.set(type, { handler, capture });
    let removed = 0;
    picker.remove = () => { removed++; };
    const initial = name.startsWith('no picker') ? null : picker;
    const ctx = { document, Node: FixtureNode, playlistPopover: initial };
    vm.runInNewContext(body, ctx);
    assert.equal(events.get('scroll').capture, true);
    events.get(type).handler({ target: targets[targetName], key: name === 'other key' ? 'Enter' : 'Escape' });
    actual.push([name, ctx.playlistPopover === picker, removed]);
  }
  assert.deepEqual(actual, cases.map(([name, , , keep]) => [name, keep, !keep && !name.startsWith('no picker') ? 1 : 0]));
});

test('playlist picker fits its measured content within viewport edges, flipping up when needed', () => {
  const start = source.indexOf('  function openPlaylistPopover(');
  const pos = source.indexOf('    const rect = anchor.getBoundingClientRect();', start);
  const end = source.indexOf('    playlistPopover = pop;', pos);
  assert.ok(start >= 0 && pos > start && end > pos);
  const cssRule = fs.readFileSync(path.join(__dirname, '../public/css/panel.css'), 'utf8')
    .match(/^\.lib-playlist-popover\s*\{([^}]+)\}/m)?.[1];
  const baseCss = fs.readFileSync(path.join(__dirname, '../public/css/base.css'), 'utf8');
  assert.ok(cssRule && /position:\s*fixed/.test(cssRule));
  // CSS dimensions include padding and border in this panel; do not assume content-box sizing.
  assert.ok(/\*\s*\{\s*box-sizing:\s*border-box;\s*\}/.test(baseCss));
  assert.ok(!/box-sizing:\s*content-box/.test(cssRule));
  const cssWidth = Number(cssRule.match(/(?:^|;)\s*width:\s*(\d+)px/)?.[1]);
  const cssMaxHeight = Number(cssRule.match(/(?:^|;)\s*max-height:\s*(\d+)px/)?.[1]);
  assert.ok(cssWidth > 0 && cssMaxHeight > 0 && /overflow-y:\s*auto/.test(cssRule));
  const cases = [
    // name, viewport w/h, anchor top/bottom/right, natural picker height, expected x/y
    ['ordinary', 1280, 720, 250, 280, 900, 110, 680, 286],
    ['short picker at bottom edge', 1280, 720, 680, 709, 1000, 82, 780, 592],
    ['long picker at bottom edge', 1280, 720, 675, 705, 1200, 650, 980, 389],
    ['right edge', 800, 600, 140, 174, 818, 80, 572, 180],
    ['left edge', 800, 600, 140, 174, 35, 50, 8, 180],
    ['neither side fits', 800, 380, 173, 208, 700, 650, 480, 8],
    ['short synthetic viewport', 800, 180, 72, 102, 700, 650, 480, 8],
    ['narrow synthetic viewport', 200, 500, 100, 132, 190, 94, 8, 138],
    ['fractional anchor', 1024, 768, 137.4, 169.2, 710.4, 80, 490, 175],
  ];
  const observed = [];
  for (const [name, vw, vh, top, bottom, right, naturalHeight] of cases) {
    let mounted = false;
    const style = {};
    const pop = {
      style,
      getBoundingClientRect() {
        assert.ok(mounted, 'measure the mounted picker');
        return {
          width: Math.min(cssWidth, parseFloat(style.maxWidth) || Infinity),
          height: Math.min(cssMaxHeight, parseFloat(style.maxHeight) || Infinity, naturalHeight),
        };
      },
    };
    const anchor = { getBoundingClientRect: () => ({ top, bottom, right }) };
    const document = {
      documentElement: { clientWidth: vw, clientHeight: vh },
      body: { appendChild(el) { assert.equal(el, pop); mounted = true; } },
    };
    vm.runInNewContext(source.slice(pos, end), { pop, anchor, document });
    const { width, height } = pop.getBoundingClientRect();
    const x = parseFloat(style.left), y = parseFloat(style.top);
    observed.push([name, x, y, x >= 0 && y >= 0 && x + width <= vw && y + height <= vh]);
  }
  assert.deepEqual(observed, cases.map(([name, , , , , , , x, y]) => [name, x, y, true]));
});

test('resizing dismisses a picker before forcing a virtual window refresh and still refreshes with no picker', () => {
  const close = source.indexOf('  function closePlaylistPopover()');
  const open = source.indexOf('  function openPlaylistPopover(', close);
  const start = source.indexOf("  window.addEventListener('resize',", 0);
  const end = source.indexOf('  function openEditDialog(', start);
  assert.ok(close >= 0 && open > close && start >= 0 && end > start);
  let resize;
  const calls = [];
  const c = {
    window: { addEventListener(name, handler) { if (name === 'resize') resize = handler; } },
    playlistPopover: { remove() { calls.push('close'); } },
    scheduleVirtualRender(force) { calls.push(['render', force, c.playlistPopover === null]); },
  };
  vm.runInNewContext(source.slice(close, open) + source.slice(start, end), c);
  resize();
  resize();
  assert.deepEqual(calls, ['close', ['render', true, true], ['render', true, true]]);
});
