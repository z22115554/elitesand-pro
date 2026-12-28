'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createPlayerQueue } = require('../server/services/player-mode-queue');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const panel = read('public/js/player-mode.js');
const service = read('server/services/player-mode.js');
const handlers = read('server/routes/handlers/player-mode.js');

function cut(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

function fixture(count = 180) {
  const queue = createPlayerQueue();
  const A = { key: 'lib:alpha', title: 'First song' };
  const B = { key: 'lib:beta', title: 'Second song' };
  const C = { key: 'lib:gamma', title: 'Third song' };
  queue.setItems([A, B], A.key);
  const socket = new Map(), commands = new Map(), windowEvents = new Map(), audioEvents = new Map();
  const metrics = { listed: [], lyricReplace: 0, fillReplace: 0, created: 0, reconcile: 0, saves: 0, emitted: [] };
  const playback = { isPlaying: true, wantPlay: true, started: true, currentTime: 4.1 };
  let outputSocketId = 'first-panel';
  let mode = 'player';
  const els = {};
  const audio = { currentTime: 4.1, addEventListener: (event, fn) => audioEvents.set(event, fn) };

  function element(_tag, cls = '', textContent = '') {
    metrics.created++;
    const classes = new Set(cls.split(' ').filter(Boolean));
    let children = [];
    const node = {
      textContent, style: { setProperty(k, v) { this[k] = v; } },
      classList: {
        add: value => classes.add(value), remove: value => classes.delete(value),
        contains: value => classes.has(value),
        toggle(value, on) { if (on) classes.add(value); else classes.delete(value); },
      },
      append(...nodes) { children.push(...nodes); },
      replaceChildren(...nodes) {
        if (node === els.lines) metrics.lyricReplace++;
        else if (nodes[0]?.classList.contains('pm-w')) metrics.fillReplace++;
        children = nodes;
      },
      get children() { return children; },
      get firstChild() { return children[0]; },
      offsetHeight: 24, offsetTop: 100, offsetWidth: 300, parentElement: { clientHeight: 280 },
    };
    return node;
  }
  for (const key of ['lines', 'linesEmpty', 'lyricsStatus', 'swap', 'offsetValue', 'offsetReset']) els[key] = element('div');

  // Exercise real socket registrations, full lyric DOM builders and invalidation.
  // Fake DOM counts nodes and records identity; the other regions only record delivery.
  const renderer = new Function('scope', 'with(scope){\n'
    + 'let view={kind:"queue",id:null,query:""}; let state=null, now=null, loadedKey="lib:alpha"; const known=new Map();\n'
    + cut(panel, '  function absorbState(', "  SocketClient.on('player:halt'")
    + cut(panel, '  function timedLines()', '  // 右欄寬度變了')
    + cut(panel, "  ['play', 'seeked'].forEach", '  function canAlignCurrentLine(')
    + cut(panel, '  function renderOutput(', "  screen.querySelectorAll('[data-pm-offset]').forEach((button) => {\n    button.addEventListener")
    + cut(panel, '  function renderAll(', '  renderAll();\n  // 上次')
    + '\nreturn { queueKeys: () => state?.queue.items.map(item => item.key), renderPreview };\n}')({
    els, audio, el: element, t: key => key,
    SocketClient: { on: (event, fn) => socket.set(event, fn) },
    window: { addEventListener: (event, fn) => windowEvents.set(event, fn) },
    screen: { querySelectorAll: () => [] },
    switcher: { fromServer() {} }, renderNow() {}, renderSources() {}, renderRequests() {}, renderTiles() {},
    renderList: () => metrics.listed.push(renderer.queueKeys()),
    reconcile: () => { metrics.reconcile++; },
    renderAlignAvailability() {}, renderOutSub() {}, isLocalAudioUnavailable: () => false,
    getComputedStyle: () => ({ fontSize: '23px' }), requestAnimationFrame: fn => { fn(); return 1; },
  });

  const routeLines = [
    "  on('player:enqueue',",
    "  on('player:queue:remove',",
  ].map(marker => {
    const line = handlers.split('\n').find(value => value.startsWith(marker));
    assert.ok(line, marker);
    return line;
  }).join('\n');
  // Real enqueue/remove handler routing and service mutation/emit; inert save,
  // unchanged metadata projection and local fake room. No provider or media.
  const server = new Function('scope', 'with(scope){ let playGen=0;\n'
    + cut(service, '  function enqueue(', '  function next(')
    + cut(service, '  function panelState()', '  /** 登入狀態')
    + cut(service, '  function emitState()', '  ctx.onPlayerAccountChange')
    + routeLines + '\nreturn { enqueue, removeFromQueue, emitState };\n}')({
    queue, playback, get outputSocketId() { return outputSocketId; }, get mode() { return mode; },
    normalizeItem: item => item, withSavedEntry: item => item, publicItem: item => item,
    scheduleSave() { metrics.saves++; }, syncRecommendations() {},
    playlists: [], playlistCover: () => null, libraryStore: { getLibraryCount: () => 0 },
    cache: { usage: () => ({}) }, accountPanelStatus: () => null, requestMode: 'off', autoplay: false,
    recommendationsPanel: () => [],
    toControl(event, value) { metrics.emitted.push(event); socket.get(event)(value); },
    on: (event, fn) => commands.set(event, fn), obj: value => value || {},
  });

  const lines = Array.from({ length: count }, (_, i) => ({
    text: 'Local fixture ' + i, time: 3000 * i,
    words: [{ text: 'Local', start: 0, duration: 400 }, { text: ' fixture ' + i, start: 400, duration: 1800 }],
  }));
  const now = { key: A.key, ready: true, lyricLevel: 'word', parsedLyrics: lines, offsetMs: 0 };
  server.emitState();
  socket.get('player:now')(now);
  Object.assign(metrics, { listed: [], lyricReplace: 0, fillReplace: 0, created: 0, reconcile: 0, saves: 0, emitted: [] });
  return {
    queue, A, B, C, audio, els, metrics, playback, now, renderer, socket, windowEvents, audioEvents,
    setOwner(id) { outputSocketId = id; }, setMode(value) { mode = value; },
    add(item) { return commands.get('player:enqueue')(server, { item }); },
    remove(item) { return commands.get('player:queue:remove')(server, { key: item.key }); },
    sync: server.emitState,
  };
}

test('non-current queue additions and removals retain all lyric nodes and the active fill', () => {
  for (const count of [60, 180, 350]) {
    const f = fixture(count);
    const oldRows = f.els.lines.children;
    const activeWord = oldRows[1].firstChild.firstChild;
    assert.ok(activeWord.classList.contains('pm-w'));
    assert.deepEqual(f.add(f.C), { ok: true, key: f.C.key });
    assert.deepEqual(f.remove(f.B), { ok: true });
    assert.equal(f.queue.current().key, f.A.key);
    assert.deepEqual(f.metrics.listed, [[f.A.key, f.B.key, f.C.key], [f.A.key, f.C.key]]);
    assert.deepEqual(f.metrics.emitted, ['player:state', 'player:state']);
    assert.equal(f.metrics.saves, 2);
    assert.equal(f.metrics.reconcile, 2);
    assert.equal(f.metrics.lyricReplace, 0);
    assert.equal(f.metrics.fillReplace, 0);
    assert.equal(f.metrics.created, 0);
    assert.equal(f.els.lines.children, oldRows);
    assert.equal(f.els.lines.children[1].firstChild.firstChild, activeWord);
    f.audio.currentTime = 7;
    f.renderer.renderPreview();
    assert.equal(f.els.lines.children, oldRows);
    assert.ok(f.els.lines.children[2].classList.contains('is-cur'));
  }
});

test('changing playback mode, active key, or playback lifecycle still invalidates the preview', () => {
  const transitions = [
    f => { f.playback.started = false; },
    f => { f.playback.wantPlay = false; },
    f => { f.playback.isPlaying = false; },
    f => f.setOwner('second-panel'),
    f => f.setMode('live'),
    f => f.queue.jumpTo(f.B.key),
  ];
  for (const transition of transitions) {
    const f = fixture();
    transition(f);
    assert.deepEqual(f.add(f.C), { ok: true, key: f.C.key });
    assert.equal(f.metrics.lyricReplace, 1);
  }
  const f = fixture();
  f.queue.setItems([], null);
  f.sync();
  f.socket.get('player:now')(null);
  assert.equal(f.els.lines.children.length, 0);
  assert.equal(f.els.linesEmpty.hidden, false);
});

test('same-key new lyric data, locale, seek and offset still repaint in their existing paths', () => {
  const f = fixture();
  const updated = f.now.parsedLyrics.map((line, i) => i === 1
    ? { ...line, text: 'New middle line', words: [{ text: 'New', start: 0 }, { text: ' middle line', start: 700, duration: 1800 }] }
    : line);
  assert.deepEqual(f.add(f.C), { ok: true, key: f.C.key });
  const beforeNow = f.metrics.lyricReplace;
  f.socket.get('player:now')({ ...f.now, parsedLyrics: updated });
  assert.equal(f.els.lines.children[1].firstChild.firstChild.textContent, 'New');
  assert.equal(f.metrics.lyricReplace, beforeNow + 1);

  const row = f.els.lines.children[1];
  const word = row.firstChild.firstChild;
  f.audioEvents.get('seeked')();
  assert.equal(f.els.lines.children[1], row);
  assert.notEqual(row.firstChild.firstChild, word);
  f.socket.get('player:offset')({ key: f.A.key, offsetMs: 2000 });
  assert.ok(f.els.lines.children[2].classList.contains('is-cur'));
  assert.equal(f.metrics.lyricReplace, beforeNow + 2);
  f.windowEvents.get('i18n:change')();
  assert.ok(f.metrics.lyricReplace > beforeNow + 2);
  assert.equal(f.els.lines.children.length, updated.length);
});

test('legacy order and repeat updates still preserve the currently animated lyric', () => {
  const f = fixture();
  const word = f.els.lines.children[1].firstChild.firstChild;
  f.queue.setShuffle(true);
  f.sync();
  f.queue.setRepeat('all');
  f.sync();
  assert.equal(f.metrics.lyricReplace, 0);
  assert.equal(f.metrics.fillReplace, 0);
  assert.equal(f.els.lines.children[1].firstChild.firstChild, word);
});
