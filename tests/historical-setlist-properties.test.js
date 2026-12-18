'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { createRequire } = require('node:module');
const vm = require('node:vm');
const { loadState } = require('./helpers/runtime-audit-fixtures');
const styleSchema = require('../public/js/setlist-style-schema');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-setlist-properties-'));
process.env.ELITESAND_DATA_DIR = path.join(runtime, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(runtime, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(runtime, 'logs');
const handlerFile = path.join(__dirname, '../server/routes/handlers/setlist.js');
const requireHandler = createRequire(handlerFile);
const handler = { exports: {} };
vm.runInNewContext(fs.readFileSync(handlerFile, 'utf8'), {
  module: handler,
  require(name) {
    if (name === '../../utils/logger') return { createLogger: () => ({ info() {} }) };
    return requireHandler(name);
  },
}, { filename: handlerFile });
const registerSetlist = handler.exports;
const { SETLIST_LAYOUTS } = require('../server/state/app-state');
after(async () => {
  await require('../server/utils/logger').shutdown();
  fs.rmSync(runtime, { recursive: true, force: true });
});

function randomFrom(seed) {
  return (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % bound;
  };
}

function server() {
  const { state } = loadState();
  const events = new Map();
  const outputs = [];
  registerSetlist(
    { emit(event, value) { outputs.push({ event, value }); } },
    { on(event, handler) { events.set(event, handler); } }, state,
  );
  return {
    state, outputs,
    send(event, payload) { events.get(event)(payload); },
  };
}

const panelSource = fs.readFileSync(path.join(__dirname, '../public/js/app-setlist-panel.js'), 'utf8');
const noop = () => {};
function panelNode() {
  return {
    dataset: {}, children: [],
    appendChild(node) { this.children.push(node); },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute: noop,
  };
}

function setlistPanel(clientHeight = 180, { initialLayout, rows = {}, controls = {}, focus = {} } = {}) {
  const listeners = new Map();
  const outputs = [];
  const sent = [];
  const layoutNotice = { hidden: false };
  const appearance = { hidden: false };
  const layout = initialLayout && {
    value: initialLayout,
    addEventListener(_event, handler) { this.change = handler; },
  };
  const ids = { 'setlist-layout': layout, 'setlist-legacy-layout-notice': layoutNotice, 'setlist-appearance': appearance };
  const panel = panelNode();
  panel.clientHeight = clientHeight;
  panel.querySelector = () => panel.children.find(node => node.className?.includes('playlist-item')) ?? null;
  panel.addEventListener = noop;
  let scrollTop = 0;
  Object.defineProperties(panel, {
    scrollHeight: { get: () => panel.children.length * 28 },
    scrollTop: {
      get: () => scrollTop,
      set: (value) => { scrollTop = Math.max(0, Math.min(value, panel.scrollHeight - panel.clientHeight)); },
    },
    innerHTML: { set() { panel.children = []; scrollTop = 0; } },
  });
  let copy;
  const button = { addEventListener(_event, handler) { copy = handler; } };
  vm.runInNewContext(panelSource, {
    AppShared: { dom: { setlistPanel: panel, btnCopyChapters: button } },
    document: {
      get activeElement() { return focus.current; },
      getElementById: id => ids[id] || controls[id] || null, addEventListener: noop,
      querySelectorAll(selector) {
        return selector === '[data-sl-scope],[data-sl-layout],[data-sl-layout-not]' ? Object.values(rows) : [];
      },
      createElement: panelNode, createTextNode: (text) => ({ textContent: text }),
    },
    window: { addEventListener: noop, location: { origin: 'http://localhost' }, SetlistStyleSchema: styleSchema },
    SocketClient: {
      send: (...args) => sent.push(args),
      sendWithCallback: (...args) => sent.push(args),
      on(event, handler) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(handler);
      },
    },
    URL, setInterval: noop, setTimeout: noop,
    navigator: { clipboard: { writeText(text) { outputs.push(text); return Promise.resolve(); } } },
  }, { filename: 'app-setlist-panel.js' });
  return {
    panel, copy, outputs, sent, layoutNotice, appearance,
    choose(name) { layout.value = name; layout.change(); },
    send(event, payload) { for (const listener of listeners.get(event) ?? []) listener(payload); },
  };
}

test('setlist custom font typing keeps spaces and focus across style echoes, then reconciles on blur', () => {
  const custom = { value: '', addEventListener(event, fn) { this[event] = fn; } };
  const select = { value: '__custom__', options: [{ value: 'Manrope' }, { value: '__custom__' }], closest: noop, addEventListener: noop };
  const wrap = { hidden: false };
  const focus = { current: custom };
  const fixture = setlistPanel(180, { initialLayout: 'classic', focus, controls: {
    'sls-accent': { type: 'color', closest: noop, addEventListener: noop },
    'sls-font-body': select, 'sls-font-body-custom': custom, 'sls-font-body-custom-wrap': wrap,
  } });
  const echo = fontBody => fixture.send('setlist:style', { target: 'classic', style: { fontBody } });
  function enter(text) {
    custom.value = text;
    custom.input();
    const [event, patch] = fixture.sent.at(-1);
    assert.equal(event, 'setlist:style');
    assert.equal(patch.target, 'classic');
    assert.equal(patch.fontBody, text.trim() || 'Manrope');
  }
  enter('Yu ');
  echo('Yu');
  assert.equal(custom.value, 'Yu ');
  enter('Yu Gothic UI');
  echo('Yu G');
  assert.equal(custom.value, 'Yu Gothic UI');
  enter('');
  echo('Manrope');
  assert.equal(wrap.hidden, false);
  assert.equal(select.value, '__custom__');
  enter('New Face');
  echo('New Face');
  echo('Peer Face');
  focus.current = null;
  custom.blur();
  assert.equal(custom.value, 'Peer Face');
  echo('Manrope');
  assert.equal(select.value, 'Manrope');
  assert.equal(wrap.hidden, true);
});

function sessionSongs(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: 'song-' + index, entryId: 'history-' + index,
    playlistEntryId: 'row-' + index, title: 'Song ' + index, offset: 1000 * index,
  }));
}

test('OBS rejoin preserves active history across observation order and the 60-second boundary', () => {
  const random = randomFrom(0x58cf46f4);
  const base = 1_700_000_000_000;
  const jitters = [-59999, -1, 0, 1, 59999];
  for (let trial = 0; trial < 90; trial++) {
    const fixture = server();
    const { playState, session } = fixture.state;
    const source = ['twitch', 'manual', 'obs'][trial % 3];
    const songs = sessionSongs(1 + random(18));
    const startedAt = base + random(60 * 60 * 1000);
    const currentTrack = { id: 'current', entryId: 'queued-current', title: 'current' };
    playState.playlist = [currentTrack];
    playState.currentTrack = currentTrack;
    playState.currentTrackStarted = trial % 2 === 0;
    playState.playedEntryIds.add(songs[0].playlistEntryId);
    Object.assign(session, { active: true, startedAt, source, songs });
    const delta = jitters[trial % jitters.length];

    if (source !== 'obs') fixture.send('session:stop', { source: 'obs' });
    assert.equal(session.active, true, 'stopping a different source must not end the show');
    fixture.send('session:start', { source: 'obs', startedAt: startedAt + delta });
    assert.equal(session.source, source);
    assert.equal(session.songs, songs);
    assert.equal(session.startedAt, startedAt);

    fixture.send('session:stop', { source });
    assert.equal(session.active, false);
    fixture.send('session:start', { source: 'obs', startedAt: startedAt + delta });
    assert.equal(session.active, true);
    assert.equal(session.source, 'obs');
    assert.equal(session.songs, songs);
    assert.equal(session.startedAt, startedAt);
    assert.equal(playState.playedEntryIds.has(songs[0].playlistEntryId), true);
    assert.deepEqual(fixture.outputs.filter(({ event }) => event === 'session:new-start'), []);

    const earlier = startedAt - (60_000 + random(450_000));
    fixture.send('session:start', { source: 'obs', startedAt: earlier });
    assert.equal(session.startedAt, earlier);
    assert.deepEqual(Array.from(session.songs, ({ entryId }) => entryId), songs.map(({ entryId }) => entryId));
    assert.deepEqual(Array.from(session.songs, ({ offset }) => earlier + offset), songs.map(({ offset }) => startedAt + offset));

    fixture.send('session:start', { source: 'obs', startedAt: earlier + 60_000 });
    assert.equal(session.songs.length, 0);
    assert.deepEqual(Array.from(playState.playedEntryIds), playState.currentTrackStarted ? [currentTrack.entryId] : []);
    const starts = fixture.outputs.filter(({ event }) => event === 'session:new-start');
    assert.deepEqual(starts.map(({ value }) => [value.source, value.startedAt]), [['obs', earlier + 60_000]]);
  }
});

test('appearance writes and layout selection keep independently saved templates', () => {
  const random = randomFrom(0x94e0bedf);
  const fixture = server();
  const expected = new Map(SETLIST_LAYOUTS.map(layout => [layout, 16]));
  for (let trial = 0; trial < 240; trial++) {
    const target = SETLIST_LAYOUTS[random(SETLIST_LAYOUTS.length)];
    const input = trial % 6 === 0 ? 'invalid' : random(140) - 40;
    const effective = typeof input === 'number' ? Math.max(10, Math.min(60, input)) : expected.get(target);
    expected.set(target, effective);
    fixture.send('setlist:style', { target, sizeNow: input });
    assert.deepEqual(fixture.outputs.splice(0).map(({ event, value }) => [event, value.target, value.style.sizeNow]), [
      ['setlist:style', target, effective], ['setlist:style', 'shared', effective],
    ]);
    const selected = SETLIST_LAYOUTS[random(SETLIST_LAYOUTS.length)];
    fixture.send('setlist:layout', { layout: selected });
    assert.deepEqual(fixture.outputs.splice(0).map(({ event, value }) => [event, value.layout ?? value.target, value.style?.sizeNow]), [
      ['setlist:layout', selected, undefined],
      ['setlist:style', selected, expected.get(selected)],
      ['setlist:style', 'shared', expected.get(selected)],
    ]);
    const saved = fixture.state.setlistPayload().styles;
    for (const layout of SETLIST_LAYOUTS) assert.equal(saved[layout].sizeNow, expected.get(layout), layout);
  }
});

test('copying real setlist chapters produces a zero start and gaps of at least ten seconds', () => {
  const random = randomFrom(0x30f45bc3);
  const fixture = setlistPanel();
  for (let trial = 0; trial < 100; trial++) {
    let offset = random(25_000);
    const songs = Array.from({ length: 5 + random(28) }, (_, index) => {
      offset += [0, 100, 9_999, 10_000, 10_001, 38_000, 3_600_000][random(7)];
      return { title: 'Song-' + index, offset };
    });
    songs.push({ title: 'Negative', offset: -1 }, { title: 'Stale', offset: 0 }, { title: 'Invalid', offset: Infinity });
    // Choose the first source row at the final timestamp, since duplicate offsets are ignored.
    const firstFinal = songs.find(song => song.offset === offset && song.title.startsWith('Song-'));
    fixture.send('setlist:update', { songs });
    fixture.copy();
    const lines = fixture.outputs.pop().split('\n');
    assert.match(lines[0], /^00:00 /);
    let previous = -Infinity;
    for (const line of lines) {
      const [, stamp, title] = line.match(/^(\d+:[0-5]\d(?::[0-5]\d)?) (.+)$/);
      const seconds = stamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
      assert.ok(seconds - previous >= 10, line);
      if (title.startsWith('Song-')) {
        const song = songs.find(item => item.title === title);
        assert.ok(song);
        if (seconds === 0) assert.ok(song.offset < 10_000);
        else assert.equal(seconds, Math.floor(song.offset / 1000));
      } else {
        assert.equal(title, '開台');
      }
      previous = seconds;
    }
    assert.ok(lines.at(-1).endsWith(' ' + firstFinal.title), 'the final real song must be retained');
  }
});

test('setlist rerenders preserve the reader position unless near the bottom or adding a song', () => {
  const random = randomFrom(0xc78a34c9);
  const fixture = setlistPanel();
  for (let trial = 0; trial < 100; trial++) {
    const songs = sessionSongs(12 + random(30));
    fixture.send('setlist:update', { songs });
    const { panel } = fixture;
    const bottom = panel.scrollHeight - panel.clientHeight;
    const fromBottom = [0, 1, 23, 24, 25, 80, bottom][trial % 7];
    panel.scrollTop = bottom - fromBottom;
    const prior = panel.scrollTop;
    const grow = trial % 3 === 0;
    const next = grow ? sessionSongs(songs.length + 1) : songs;
    fixture.send('state:sync', { session: { songs: next } });
    assert.equal(panel.children.length, next.length);
    assert.equal(panel.scrollTop, grow || fromBottom <= 24 ? panel.scrollHeight - panel.clientHeight : prior);
  }
});


const overlaySource = fs.readFileSync(path.join(__dirname, '../public/js/setlist.js'), 'utf8');
function overlay({ width = 460, height = 320, OpenCC } = {}) {
  const handlers = new Map();
  const requests = [];
  function node() {
    const attrs = new Map();
    const css = new Map();
    const queried = new Map();
    const element = {
      ...panelNode(), css, textContent: '', hidden: false,
      clientWidth: 0, clientHeight: 0,
      setAttribute(name, value) { attrs.set(name, String(value)); },
      removeAttribute(name) { attrs.delete(name); },
      hasAttribute(name) { return attrs.has(name); },
      toggleAttribute(name, on) { if (on) attrs.set(name, ''); else attrs.delete(name); },
      querySelector(selector) {
        if (!queried.has(selector)) queried.set(selector, node());
        return queried.get(selector);
      },
      querySelectorAll: () => [],
      replaceChildren(...children) { this.children = children; },
      style: { setProperty: (key, value) => css.set(key, value), removeProperty: (key) => css.delete(key) },
      classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    };
    let html = '';
    Object.defineProperty(element, 'innerHTML', {
      get: () => html,
      set(value) { html = value; element.children = []; queried.clear(); },
    });
    return element;
  }
  const root = node();
  const html = node();
  const location = { origin: 'http://localhost', search: '' };
  const window = { location, innerWidth: width, innerHeight: height, addEventListener: noop, SetlistStyleSchema: styleSchema };
  vm.runInNewContext(overlaySource, {
    document: { getElementById: () => root, querySelectorAll: () => [], createElement: node, documentElement: html },
    window, location, URLSearchParams, OpenCC, SharedUtils: { escapeHtml: String },
    requestAnimationFrame: noop, setTimeout: noop, clearTimeout: noop,
    fetch: async () => ({ json: async () => ({ success: false }) }),
    SocketClient: {
      init: noop,
      on(event, handle) { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(handle); },
      sendWithCallback(event, payload, ack) { requests.push({ event, payload, ack }); },
    },
  }, { filename: 'setlist.js' });
  return {
    html, root, requests,
    setViewport(w, h) { window.innerWidth = html.clientWidth = w; window.innerHeight = html.clientHeight = h; },
    receive(event, payload) { for (const handler of handlers.get(event) ?? []) handler(structuredClone(payload)); },
    element: (selector) => root.querySelector(selector),
  };
}

test('the Now Playing board updates same-song title glyphs in place before and after marquee setup', () => {
  const converter = { Converter: () => text => text.replace(/远/g, '遠') };
  for (const wrapped of [false, true]) {
    const client = overlay({ OpenCC: converter });
    const current = { id: 'same-song', entryId: 'same-row', title: '远方', artist: '', playing: false };
    const snapshot = { layout: 'now-playing', current, currentTrackStarted: true };
    client.receive('setlist:update', snapshot);
    const slot = client.element('#np-slot');
    const card = slot.children[0];
    const title = card.children.find(node => node.className === 'np-strip').children.find(node => node.className === 'np-title');
    assert.equal(title.textContent, '遠方');

    // Wire up the real nodes for the selectors this fixture otherwise lazily stubs.
    function useNode(parent, selector, node) {
      const previous = parent.querySelector;
      parent.querySelector = query => query === selector ? node : previous.call(parent, query);
    }
    useNode(slot, '.np-card:not(.is-leaving)', card);
    useNode(card, '.np-title', title);
    let titleText = title;
    if (wrapped) {
      titleText = { className: 'sl-mq', textContent: title.textContent };
      title.textContent = '';
      title.appendChild(titleText);
    }
    useNode(title, ':scope > .sl-mq', wrapped ? titleText : null);

    client.receive('lyric-settings:update', { convertTraditional: false });
    assert.equal(titleText.textContent, '远方');
    client.receive('state:sync', { lyricSettings: { convertTraditional: true } });
    assert.equal(titleText.textContent, '遠方');
    client.receive('setlist:update', { ...snapshot, current: { ...current, ja: true } });
    assert.equal(titleText.textContent, '远方');
    assert.deepEqual(slot.children, [card], 'same row must not replay a card transition');
    if (wrapped) assert.deepEqual(title.children, [titleText], 'keep the mounted marquee wrapper');
  }
});

test('setlist restore merges shared, scene, and per-template layers with field validation and a stable save round trip', () => {
  const { ONE_TIME_FIX_NAMES } = require('../server/services/state-migrations');
  const random = randomFrom(0x850511dc);
  for (let trial = 0; trial < 75; trial++) {
    const sharedSize = random(201) - 100;
    const sceneSize = random(201) - 100;
    const templateSize = random(201) - 100;
    const validTemplate = trial % 3 !== 0;
    const saved = {
      schemaVersion: 3,
      oneTimeFixes: Object.fromEntries(ONE_TIME_FIX_NAMES.map(name => [name, true])),
      setlistLayout: ['timeline', 'diagonal', 'constellation'][trial % 3],
      setlistIdleLayout: trial % 2 ? 'classic' : 'unknown-layout',
      setlistStyle: { sizeNow: sharedSize, sceneScale: '1.6', panelX: trial % 2 ? -4000 : 4000 },
      setlistSceneStyles: {
        film: { sizeNow: String(sceneSize), sceneScale: 'invalid', panelX: null },
        classic: { sizeNow: 33 },
      },
      setlistTemplateStyles: {
        film: { sizeNow: validTemplate ? String(templateSize) : '   ', sceneScale: 3, unknown: true },
        note: { noteNowColor: '#a91264', sceneScale: false },
      },
    };
    const restore = loadState(undefined, { savedState: saved });
    const { styles, idleLayout, layout } = restore.state.setlistPayload();
    const clampSize = value => Math.min(60, Math.max(10, value));
    assert.equal(layout, saved.setlistLayout, 'paused legacy layout remains configured');
    assert.equal(idleLayout, trial % 2 ? 'classic' : null);
    for (const [name, style] of Object.entries(styles)) {
      assert.equal(style.sizeNow, name === 'film' ? clampSize(validTemplate ? templateSize : sceneSize) : clampSize(sharedSize));
      assert.equal(style.sceneScale, name === 'film' ? 2 : 1.6);
      assert.equal(style.panelX, trial % 2 ? -1920 : 1920);
      assert.equal(style.noteNowColor, name === 'note' ? '#a91264' : '#c24d3a');
      assert.equal(Object.hasOwn(style, 'unknown'), false);
    }
    restore.state.persistState();
    const written = JSON.parse(JSON.stringify(restore.persistedSnapshot()));
    const restarted = loadState(undefined, { savedState: written }).state.setlistPayload();
    assert.deepEqual(structuredClone(restarted.styles), structuredClone(styles));
    assert.equal(restarted.layout, layout);
    assert.equal(restarted.idleLayout, idleLayout);
  }
});

test('the OBS reader applies targeted styles, panel geometry, and readability as layouts switch', () => {
  const random = randomFrom(0x6d6ebafb);
  const game = server();
  const client = overlay({ width: 960, height: 540 });
  function send(event, payload) {
    game.send(event, payload);
    for (const output of game.outputs.splice(0)) client.receive(output.event, output.value);
  }
  client.receive('setlist:update', game.state.setlistPayload());
  for (let trial = 0; trial < 90; trial++) {
    const tint = () => '#' + random(0x1000000).toString(16).padStart(6, '0');
    const colors = [tint(), tint(), tint()];
    const scale = (60 + random(141)) / 100;
    const before = client.html.css.get('--sl-note-now');
    send('setlist:style', { target: 'note', noteWaitColor: colors[0], noteNowColor: colors[1], noteDoneColor: colors[2] });
    assert.equal(client.html.css.get('--sl-note-now'), before, 'classic must not apply another layout’s style');
    send('setlist:layout', { layout: 'note' });
    assert.equal(client.html.dataset.layout, 'note');
    assert.deepEqual(['wait', 'now', 'done'].map(state => client.html.css.get('--sl-note-' + state)), colors);
    send('setlist:style', { target: 'film', sceneScale: scale });
    assert.notEqual(client.html.dataset.slFit, 'scene');
    send('setlist:layout', { layout: 'film' });
    assert.equal(client.html.dataset.slFit, 'scene');
    assert.equal(client.html.css.get('--sl-scene-scale'), String(scale));
    send('setlist:layout', { layout: 'classic' });
    const width = trial % 2 ? 200 + random(500) : 1122 + random(700);
    send('setlist:style', { target: 'classic', panelW: width, panelH: 520 });
    assert.equal(client.html.hasAttribute('data-sl-panel'), true);
    assert.equal(client.root.css.get('width'), (width / 2) + 'px');
    assert.equal(client.html.hasAttribute('data-sl-narrow'), width / 2 <= 560);
    send('setlist:layout', { layout: 'note' });
    assert.equal(client.html.hasAttribute('data-sl-panel'), false);
    assert.equal(client.root.css.has('width'), false);
    send('setlist:layout', { layout: 'classic' });
    assert.equal(client.html.hasAttribute('data-sl-panel'), true);
    const light = trial % 2 === 0;
    const gray = light ? 235 + random(21) : 16 + random(27);
    const color = '#' + gray.toString(16).repeat(3);
    const opacity = (10 + random(51)) / 100;
    send('setlist:style', { target: 'classic', textColor: color, cardColor: color, cardOpacity: opacity * 100, readabilityGuard: true });
    assert.equal(client.html.css.get('--sl-readable-surface'), light ? 'rgba(11,9,7,0.78)' : 'rgba(255,255,255,0.78)');
    assert.equal(client.html.css.get('--sl-user-bg'), 'transparent');
    send('setlist:style', { target: 'classic', readabilityGuard: false });
    assert.equal(client.html.css.get('--sl-readable-surface'), 'rgba(' + [gray, gray, gray, opacity].join(',') + ')');
  }
});

test('pause retains the currently singing row and the demo round trip leaves live state untouched', () => {
  const random = randomFrom(0x44d6f990);
  const client = overlay();
  for (let trial = 0; trial < 75; trial++) {
    const game = server();
    const { playState, session } = game.state;
    const songs = sessionSongs(random(12));
    const current = { id: 'current-' + trial, entryId: 'target-' + trial, title: 'Paused Song ' + trial };
    playState.playlist = [current, { id: 'waiting', entryId: 'wait', title: 'Waiting song' }];
    playState.currentTrack = current;
    playState.currentTrackStarted = true;
    playState.isPlaying = true;
    Object.assign(session, { active: trial % 2 === 0, startedAt: 5000, songs });
    game.state.markTrackPlayed(current);
    game.state.recordSessionSong();

    const active = game.state.setlistPayload();
    const check = (playing) => {
      assert.equal(client.element('#cl-now').hidden, false);
      assert.equal(client.element('#cl-t').textContent, current.title);
      assert.equal(client.html.dataset.slPlaying, playing ? '1' : '0');
      assert.equal(client.element('#cl-done-count').textContent, songs.length > 1 ? String(songs.length - 1).padStart(2, '0') : '');
      assert.equal(client.element('#cl-up-count').textContent, '01');
    };
    client.receive('setlist:update', active);
    check(true);
    playState.isPlaying = false;
    const paused = game.state.setlistPayload();
    client.receive('setlist:update', paused);
    check(false);

    const beforeDemo = JSON.stringify(paused);
    let writes = 0;
    const demoState = {
      ...game.state,
      persistState() { writes++; },
      emitSetlist() { assert.fail('demo must not emit real state'); },
      broadcastState() { assert.fail('demo must not broadcast play state'); },
    };
    const demoHandlers = new Map();
    registerSetlist({ emit(event, payload) { client.receive(event, payload); } },
      { on(event, handler) { demoHandlers.set(event, handler); } }, demoState);
    const demo = { current: { id: 'demo-' + trial, title: 'Demo song', playing: false }, songs: [], upcoming: [] };
    demoHandlers.get('setlist:demo')(demo);
    assert.equal(client.element('#cl-t').textContent, 'Demo song');
    assert.equal(JSON.stringify(game.state.setlistPayload()), beforeDemo);
    demoHandlers.get('setlist:demo-clear')();
    assert.equal(client.requests.length, 1);
    const [{ event, payload, ack }] = client.requests.splice(0);
    assert.equal(event, 'setlist:get');
    assert.equal(payload, null);
    ack(game.state.setlistPayload());
    check(false);
    assert.equal(writes, 0);

    playState.currentTrack = null;
    playState.currentTrackStarted = false;
    client.receive('setlist:update', game.state.setlistPayload());
    assert.equal(client.element('#cl-now').hidden, true);
    assert.equal(client.element('#cl-done-count').textContent, String(songs.length).padStart(2, '0'));
    assert.equal(client.element('#cl-up-count').textContent, '01');
  }
});


test('the panel restores controls when switching among layouts with different restrictions', () => {
  const random = randomFrom(0xe6aec5fc);
  const row = (attrs) => ({ getAttribute: key => attrs[key] ?? null, hidden: false });
  const rows = {
    fade: row({ 'data-sl-layout-not': 'note now-playing' }),
    sceneSize: row({ 'data-sl-scope': 'scene' }),
    noteColors: row({ 'data-sl-layout': 'note' }),
    sharedColor: row({ 'data-sl-scope': 'classic list scene', 'data-sl-layout-not': 'note' }),
  };
  const pausedLayouts = ['timeline', 'diagonal', 'constellation'];
  const layouts = [...pausedLayouts, 'classic', 'note', 'signal', 'film', 'now-playing'];
  const fixture = setlistPanel(180, { initialLayout: 'timeline', rows });
  assert.equal(fixture.layoutNotice.hidden, false);
  assert.equal(fixture.appearance.hidden, true);
  assert.deepEqual(fixture.sent, [], 'reading a saved paused layout must not switch it');
  for (let trial = 0; trial < 120; trial++) {
    const selected = layouts[random(layouts.length)];
    fixture.choose(selected);
    assert.deepEqual(structuredClone(fixture.sent.pop()), ['setlist:layout', { layout: selected }]);
    assert.equal(fixture.appearance.hidden, pausedLayouts.includes(selected));
    assert.equal(fixture.layoutNotice.hidden, !pausedLayouts.includes(selected));
    assert.equal(rows.fade.hidden, selected === 'note' || selected === 'now-playing');
    assert.equal(rows.sceneSize.hidden, !(selected === 'film' || pausedLayouts.includes(selected)));
    assert.equal(rows.noteColors.hidden, selected !== 'note');
    assert.equal(rows.sharedColor.hidden, selected === 'note');
  }
});


test('the OBS title and history distinguish repeated songs using playlist row identities', () => {
  const random = randomFrom(0x94e0bedf);
  const client = overlay();
  for (let trial = 0; trial < 72; trial++) {
    const { state } = server();
    const { playState, session } = state;
    const songId = 'repeated-' + random(10);
    const earlier = { id: songId, entryId: 'earlier', title: 'Previous performance ' + trial };
    const current = { id: songId, entryId: 'next', title: 'Current performance ' + trial };
    const unrelated = sessionSongs(random(8));
    session.songs = unrelated.slice();
    playState.playlist = [earlier, current];
    playState.currentTrack = earlier;
    state.markTrackPlayed(earlier);
    state.recordSessionSong();

    playState.currentTrack = current;
    playState.currentTrackStarted = false;
    playState.isPlaying = false;
    const setlist = state.setlistPayload();
    client.receive('setlist:update', setlist);
    assert.equal(client.element('#cl-t').textContent, current.title);
    assert.equal(client.element('#cl-done-count').textContent, String(unrelated.length + 1).padStart(2, '0'));

    // An old sender can lack playlist row identities. Preserve its song-ID fallback.
    const oldPayload = structuredClone(setlist);
    delete oldPayload.current.entryId;
    delete oldPayload.songs.at(-1).playlistEntryId;
    client.receive('setlist:update', oldPayload);
    assert.equal(client.element('#cl-t').textContent, earlier.title);

    // A newly started or paused row that matches the last history transaction is displayed once.
    playState.currentTrackStarted = true;
    state.markTrackPlayed(current);
    state.recordSessionSong();
    client.receive('setlist:update', state.setlistPayload());
    assert.equal(client.element('#cl-t').textContent, current.title);
    assert.equal(client.element('#cl-done-count').textContent, String(unrelated.length + 1).padStart(2, '0'));
    assert.equal(client.html.dataset.slPlaying, '0');
  }
});

test('copied chapters keep every title and artist on its single timestamped line', () => {
  const random = randomFrom(0x30f45bc3);
  const view = setlistPanel();
  const newline = ['\r', '\n', '\r\n', '\n\n', '\u0085', '\u2028', '\u2029'];
  for (let trial = 0; trial < 54; trial++) {
    const time = 12_000 + 1000 * random(10);
    const title = '前半' + newline[random(newline.length)] + '後半';
    const artist = '歌手一' + newline[random(newline.length)] + '歌手二';
    view.send('setlist:update', { songs: [{ title, artist, offset: time }, { title: '下一首', offset: 24_000 + time }] });
    view.copy();
    const lines = view.outputs.pop().split(/\r\n?|[\n\u0085\u2028\u2029]/);
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^[0-5]\d:[0-5]\d 前半 後半 - 歌手一 歌手二$/);
    assert.match(lines[2], /^[0-5]\d:[0-5]\d 下一首$/);
  }
});


function loadServerModule(relative, modules, globals = {}) {
  const file = path.join(__dirname, '..', relative);
  const instance = { exports: {} };
  const load = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module: instance, require(name) { return modules[name] ?? load(name); }, ...globals,
  }, { filename: file });
  return instance.exports;
}

test('live playback publishes one final setlist per command, including first start and encore rows', () => {
  const { state, emitted, persistedSnapshot } = loadState();
  const playback = loadServerModule('server/routes/handlers/playback.js', {
    '../../utils/logger': { createLogger: () => ({ info: noop }) },
    '../../services/library-store': { audioExists: () => true, recordPlay: noop },
  });
  const handlers = {};
  playback({ emit: noop }, { on: (event, fn) => { handlers[event] = fn; } }, state);
  const first = { id: 'song', title: 'A', entryId: 'first', filename: 'song.wav' };
  const encore = { ...first, entryId: 'encore', requestedBy: { name: 'Viewer' } };
  state.playState.playlist = [first, encore];
  function step(event, value, current, playing, history, remaining) {
    emitted.length = 0;
    handlers[event](value);
    const updates = emitted.filter(row => row.event === 'setlist:update');
    assert.equal(updates.length, 1);
    const { songs, current: now, upcoming, styles } = updates[0].payload;
    assert.equal(now.entryId, current);
    assert.equal(now.playing, playing);
    assert.equal(upcoming.length, remaining);
    assert.ok(styles.classic);
    assert.deepEqual(Array.from(songs, song => song.playlistEntryId), history);
    assert.ok(songs.every(song => !Object.hasOwn(song, 'requestedBy')));
    const saved = persistedSnapshot();
    assert.equal(saved.playback.currentEntryId, current);
    assert.deepEqual(Array.from(saved.session.songs, song => song.playlistEntryId), history);
  }
  step('play:track', { ...first, autoplay: true }, 'first', true, ['first'], 1);
  step('play:track', { ...encore, autoplay: false }, 'encore', false, ['first'], 1);
  step('play:toggle', true, 'encore', true, ['first', 'encore'], 0);
  step('play:toggle', false, 'encore', false, ['first', 'encore'], 0);
  step('play:toggle', true, 'encore', true, ['first', 'encore'], 0);
  step('play:track', { ...encore, autoplay: true }, 'encore', true, ['first', 'encore'], 0);
});

function playlistHandlers({ state, library, collections, store, requestOffset } = {}) {
  const log = { createLogger: () => ({ info: noop, warn: noop, error: noop }) };
  const playlist = loadServerModule('server/routes/handlers/playlist.js', {
    '../../utils/logger': log,
    '../../services/library-store': library || {},
    '../../services/playlist-export-store': store || {},
    '../../services/lyric-offset-sync': {
      lyricsKeyFor: track => track.lyricsSource ?? null,
      getSuggestedOffset: requestOffset || (async () => null),
    },
  }, { Set: state.playState.playedEntryIds.constructor });
  const libraryHandlers = loadServerModule('server/routes/handlers/library.js', {
    '../../utils/logger': log, '../../services/library-store': library || {},
    '../../services/saved-playlists': collections || {}, './playlist': playlist,
    '../../services/bgm-playlist': {}, '../../services/media-storage': {},
  });
  const routes = new Map();
  const events = [];
  const io = {
    emit(event, payload) { events.push({ event, payload }); },
    to() { return { emit: io.emit }; },
  };
  const socket = { on: (event, handler) => routes.set(event, handler), clientType: 'controller' };
  playlist(io, socket, state);
  libraryHandlers(io, socket, state);
  return {
    events,
    send(event, payload) {
      let value;
      routes.get(event)(payload, reply => { value = structuredClone(reply); });
      return value;
    },
  };
}

test('library and queue edits each update exactly the matching song history across duplicates and reorderings', () => {
  const random = randomFrom(0xf76d61e9);
  for (let trial = 0; trial < 45; trial++) {
    const chosen = 'chosen-' + random(5);
    const playlist = Array.from({ length: 4 + random(10) }, (_, index) => ({
      id: index < 2 || random(3) === 0 ? chosen : 'other-' + index,
      title: 'Same old title', artist: 'Original artist', entryId: 'row-' + index,
    }));
    const songs = playlist.map((track, index) => ({
      id: track.id, title: track.title, artist: track.artist,
      entryId: 'history-' + index, playlistEntryId: track.entryId, offset: 12_000 * index,
    }));
    const title = 'Renamed ' + trial;
    const artist = trial % 3 ? 'Performer ' + trial : '';
    const expected = songs.map(song => song.id === chosen ? { ...song, title, artist } : song);
    for (const source of ['library', 'queue']) {
      const { state, persistedSnapshot } = loadState();
      state.playState.playlist = structuredClone(playlist);
      state.session.songs = structuredClone(songs);
      const library = {
        peekEntry: id => playlist.find(row => row.id === id),
        updateMeta: noop,
        getLibrarySummary: () => [],
      };
      const f = playlistHandlers({ state, library });
      const result = source === 'library'
        ? f.send('library:update-meta', { id: chosen, title, artist })
        : f.send('playlist:update', playlist.toReversed().map(row => row.id === chosen ? { ...row, title, artist } : row));
      assert.equal(result.ok, true);
      assert.deepEqual(structuredClone(state.setlistPayload().songs), expected, source);
      assert.deepEqual(structuredClone(persistedSnapshot().session.songs), expected, source);
    }
  }
});

test('loading a saved collection classifies every track, preserves the ready order and respects stored offsets', async () => {
  const { MAX_PLAYLIST_SIZE } = require('../server/utils/track-schema');
  const random = randomFrom(0x8646ed57);
  for (let trial = 0; trial < 42; trial++) {
    const tracks = Array.from({ length: 5 + random(10) }, (_, index) => ({
      id: 'collection-' + index, title: 'Track ' + index, filename: 'track-' + index + '.mp3',
      url: 'https://example.org/song/' + index, outcome: random(4),
      lrcOffset: index % 3 === 0 ? 130 : 0, lyricsSource: 'lrclib',
    }));
    const library = {
      getEntry(id) {
        const track = tracks.find(row => row.id === id);
        if (!track || track.outcome === 3) return null;
        return { ...track, url: track.outcome === 2 ? null : track.url };
      },
      getAudioExistsLookup: () => filename => tracks.some(row => row.filename === filename && row.outcome === 0),
    };
    const ready = tracks.filter(track => track.outcome === 0);
    const capacity = trial % 3 === 0 ? random(6) : MAX_PLAYLIST_SIZE;
    const appended = ready.slice(0, capacity);
    const { state } = loadState();
    const prior = Array.from({ length: MAX_PLAYLIST_SIZE - capacity }, (_, index) => ({
      id: 'outside-' + index, entryId: 'old-' + index, title: 'Already queued',
    }));
    state.playState.playlist = prior.slice();
    for (const track of tracks.filter((_, index) => index % 4 === 0)) state.trackOffsets.set(track.id, 20);
    const remembered = new Map(state.trackOffsets);
    const requested = [];
    const session = playlistHandlers({
      state, library, collections: { get: () => ({ trackIds: tracks.map(({ id }) => id) }) },
      requestOffset: async (id, source) => { requested.push([id, source]); return { suggestedOffsetMs: 240 }; },
    });
    const reply = session.send('savedPlaylists:load', { id: 'favorites' });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(reply, {
      ok: true, added: appended.length, overflow: ready.length - appended.length,
      needsDownload: tracks.filter(track => track.outcome === 1).map(({ id, title, url }) => ({ id, title, url })),
      missing: tracks.filter(track => track.outcome >= 2).length, total: tracks.length,
    });
    assert.deepEqual(state.playState.playlist.slice(0, prior.length), prior);
    assert.deepEqual(state.playState.playlist.slice(prior.length).map(({ id }) => id), appended.map(({ id }) => id));
    const beforeIds = new Set(prior.map(({ entryId }) => entryId));
    for (const inserted of state.playState.playlist.slice(prior.length)) {
      assert.ok(inserted.entryId);
      assert.ok(!beforeIds.has(inserted.entryId));
      const expected = remembered.get(inserted.id) ?? (inserted.lrcOffset || 240);
      assert.equal(state.trackOffsets.get(inserted.id), expected);
    }
    assert.deepEqual(requested, appended.filter(track => !remembered.has(track.id) && !track.lrcOffset)
      .map(track => [track.id, 'lrclib']));
  }
});

test('partially accepted collection additions are broadcast and survive reopening their saved file', () => {
  const random = randomFrom(0x7a9f041d);
  const filename = 'server/services/saved-playlists.js';
  const outsideIds = Array.from({ length: 2000 }, (_, index) => 'older-' + index);
  const library = { hasEntry: id => !id.startsWith('missing-') };
  for (let trial = 0; trial < 34; trial++) {
    const dir = path.join(runtime, 'collection-' + trial);
    const jobs = new Map();
    const modules = {
      '../utils/app-paths': { dataDir: dir },
      '../utils/logger': { createLogger: () => ({ info: noop, warn: noop }) },
    };
    const open = () => loadServerModule(filename, modules, {
      setTimeout(fn) { const id = Symbol(); jobs.set(id, fn); return id; },
      clearTimeout(id) { jobs.delete(id); },
    });
    const collections = open();
    const room = random(6);
    const before = outsideIds.slice(0, collections.MAX_TRACKS_PER_PLAYLIST - room);
    const created = collections.create({ name: 'Fixture', trackIds: before }).playlist;
    const candidates = Array.from({ length: 1 + random(7) }, (_, index) => 'fresh-' + index);
    const { state } = loadState();
    const f = playlistHandlers({ collections, state, library });
    const reply = f.send('savedPlaylists:addTracks', {
      id: created.id,
      trackIds: ['missing-file', before[0], ...candidates, candidates[0]],
    });
    const expected = [...before, ...candidates.slice(0, room)];
    assert.equal(reply.ok, room >= candidates.length);
    assert.equal(reply.added, Math.min(room, candidates.length));
    if (!reply.ok) assert.equal(reply.error, 'playlist_full');
    assert.deepEqual(reply.playlist.trackIds, expected);
    const notices = f.events.filter(({ event }) => event === 'savedPlaylists:list');
    assert.equal(notices.length, reply.added ? 1 : 0);
    if (reply.added) assert.deepEqual(structuredClone(notices[0].payload[0].trackIds), expected);
    const [timer, save] = jobs.entries().next().value;
    jobs.delete(timer);
    assert.equal(save(), true);
    assert.deepEqual(structuredClone(open().get(created.id).trackIds), expected);
  }
});

test('playlist export and server-side reimport restore track data with new row identities and a slim acknowledgement', () => {
  const random = randomFrom(0xe245d69e);
  const store = require('../server/services/playlist-export-store');
  for (let trial = 0; trial < 18; trial++) {
    const { state } = loadState();
    const rows = Array.from({ length: 2 + random(11) }, (_, index) => ({
      title: 'Export ' + index, id: 'song-' + index, entryId: 'old-' + index,
      lyrics: '[00:02]original fixture', lyricsType: 'lrc',
    }));
    state.playState.playlist = rows.slice();
    state.playState.currentTrack = rows.at(-1);
    state.playState.currentTrackStarted = true;
    state.playState.isPlaying = true;
    state.markTrackPlayed(rows.at(-1));
    state.trackOffsets.set(rows[0].id, 100 + random(2200));
    state.manualLyricsCache.set(rows[0].id, { lyrics: '[00:01]Manual', lyricsType: 'lrc' });
    const f = playlistHandlers({ state, store });
    const saved = f.send('playlist:export-save', 'Saved fixtures');
    assert.equal(saved.ok, true);
    const list = f.send('playlist:export-list');
    assert.ok(list.some(({ filename }) => filename === saved.filename));
    const stored = f.send('playlist:export-load', saved.filename);
    assert.equal(stored.version, '5.0');
    assert.deepEqual(stored.playlist.map(({ entryId }) => entryId), rows.map(({ entryId }) => entryId));

    state.trackOffsets.clear();
    state.manualLyricsCache.clear();
    const restored = f.send('playlist:import-saved', saved.filename);
    assert.equal(restored.currentTrackIndex, -1);
    assert.equal(restored.ok, true);
    assert.deepEqual(restored.playlist.map(({ id }) => id), rows.map(({ id }) => id));
    assert.ok(restored.playlist.every(row => !Object.hasOwn(row, 'lyrics')));
    assert.ok(restored.playlist.every(row => row.entryId && !rows.some(old => old.entryId === row.entryId)));
    assert.equal(state.playState.currentTrack, null);
    assert.equal(state.playState.isPlaying, false);
    assert.equal(state.playState.playedEntryIds.size, 0);
    assert.equal(state.trackOffsets.get(rows[0].id), stored.playlist[0].offset);
    assert.equal(state.manualLyricsCache.get(rows[0].id).lyrics, '[00:01]Manual');
  }
});


test('resetting a session clears the persisted cursor and history across old and fresh queues', () => {
  const random = randomFrom(0x9459526c);
  for (let trial = 0; trial < 40; trial++) {
    const initial = loadState();
    const { playState, session } = initial.state;
    const count = 2 + random(12);
    const rows = Array.from({ length: count }, (_, index) => ({
      id: 'track-' + random(4), entryId: 'row-' + index, title: 'Queued ' + index, filename: 'audio.mp3',
    }));
    playState.playlist = rows;
    session.songs = sessionSongs(2 + random(12));
    session.active = trial % 2 === 0;
    session.source = trial % 2 ? 'manual' : 'twitch';
    session.startedAt = 10_000;
    rows.forEach((row) => { if (random(3) === 0) initial.state.markTrackPlayed(row); });
    const handlers = new Map();
    registerSetlist({ emit: noop }, { on: (key, fn) => handlers.set(key, fn) }, initial.state);
    handlers.get('session:reset')();
    const snapshot = JSON.parse(JSON.stringify(initial.persistedSnapshot()));
    assert.deepEqual(snapshot.session, { active: false, startedAt: null, source: null, songs: [] });
    assert.deepEqual(snapshot.playback.playedEntryIds, []);
    assert.equal(snapshot.playback.lastPlayedEntryId, null);
    const restarted = loadState(undefined, { savedState: snapshot }).state;
    assert.equal(restarted.playState.playedEntryIds.size, 0);
    assert.equal(restarted.session.songs.length, 0);
    assert.deepEqual(Array.from(restarted.setlistPayload().upcoming, row => row.title), rows.map(row => row.title));
  }
});


test('real library language tagging preserves Japanese setlist titles through traditional conversion toggles', () => {
  const OpenCC = require('opencc-js');
  const convert = OpenCC.Converter({ from: 'cn', to: 'tw' });
  const random = randomFrom(0x5fa7de1a);
  const library = loadServerModule('server/services/library-store.js', {
    '../utils/logger': { createLogger: () => ({ info: noop, warn: noop, error: noop }) },
  }, { setTimeout: noop, clearTimeout: noop });
  const { createAppState } = loadServerModule('server/state/app-state.js', {
    '../services/library-store': library,
    '../services/state-store': { loadState: () => null },
    '../utils/logger': { createLogger: () => ({ info: noop, warn: noop }) },
  });
  const state = createAppState({ emit: noop });
  const view = overlay({ OpenCC });
  const names = ['学校の帰り', '千本桜', '残響散歌', '我们的爱', '从明天起', '两个人的记忆'];
  for (let trial = 0; trial < 36; trial++) {
    const variant = trial % 3;
    const title = names[variant === 0 ? 0 : (variant === 1 ? 1 + random(2) : 3 + random(3))] + ' ' + trial;
    const japanese = variant === 1;
    const row = { id: 'language-' + trial, title, entryId: 'row-' + trial, filename: 'fixture.mp3' };
    const text = japanese ? ['会いたい', '学校から帰る', '歌う'] : ['以前是个人', '朋友也走了', '多少会想起'];
    library.recordPlay({ ...row, parsedLyrics: text.map((line, i) => ({ time: 1000 * i, text: line })) });
    const previous = { ...row, entryId: 'history-' + trial, playlistEntryId: row.entryId };
    state.playState.currentTrack = { ...row, entryId: row.entryId + '-current' };
    state.playState.playlist = [row, state.playState.currentTrack];
    state.session.songs = [previous];
    const wire = state.setlistPayload();
    assert.equal(wire.current.ja === true, japanese);
    assert.equal(wire.songs[0].ja === true, japanese);
    assert.equal(wire.upcoming[0].ja === true, japanese);
    view.receive('setlist:update', wire);
    view.receive('lyric-settings:update', { convertTraditional: true });
    assert.equal(view.element('#cl-t').textContent, variant === 2 ? convert(title) : title);
    assert.equal(view.element('#cl-done-count').textContent, '01');
    view.receive('lyric-settings:update', { convertTraditional: false });
    assert.equal(view.element('#cl-t').textContent, title);
  }
});

test('playlist matching loads the dictionary once and yields equivalent simplified and traditional searches', async () => {
  const OpenCC = require('opencc-js');
  const convert = OpenCC.Converter({ from: 'cn', to: 'tw' });
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playlist.js'), 'utf8');
  const start = source.indexOf('  function normalizeFilterText(');
  const end = source.indexOf('\n  function ', source.indexOf('  function trackMatchesFilter(', start) + 1);
  let ensureCalls = 0;
  let repaints = 0;
  let ready = false;
  const fixture = {
    playlistFilterMode: 'all',
    AppShared: {
      lyricS2T: {
        ensure: async () => { ensureCalls++; ready = true; return convert; },
        ready: () => ready,
        fold: convert,
      },
      renderPlaylist: () => { repaints++; },
    },
  };
  vm.runInNewContext(source.slice(start, end), fixture);
  const matches = (track, query) => fixture.trackMatchesFilter(track, 1, -1, fixture.normalizeFilterText(query));
  assert.equal(ensureCalls, 0);
  assert.equal(matches({ title: 'ＷＩＤＥ ＭＩＸ' }, 'Wide Mix'), true);
  assert.equal(ensureCalls, 0);
  matches({ title: '我們的愛' }, '我们的爱');
  await Promise.resolve();
  const random = randomFrom(0x35f905b4);
  const titles = ['我们的爱', '从明天起', '两个人的记忆', '这就是我们的约定', '还是会想你', '后来'];
  for (let trial = 0; trial < 100; trial++) {
    const title = titles[random(titles.length)] + ' Ｍｉｘ ' + trial;
    const other = 'Unrelated ' + trial;
    const query = trial % 2 ? convert(title) : title;
    const field = ['title', 'artist', 'performer', 'originalArtist'][trial % 4];
    assert.equal(matches({ [field]: title }, query), true);
    assert.equal(matches({ [field]: convert(title) }, query), true);
    assert.equal(matches({ [field]: other }, query), false);
  }
  assert.equal(ensureCalls, 1);
  assert.equal(repaints, 1);
});


test('Twitch real session events clear old queue progress only on a genuinely new show', () => {
  const random = randomFrom(0xc7e2e7ca);
  const { state, persistedSnapshot } = loadState();
  const createSocketHandler = loadServerModule('server/routes/socket-handler.js', {
    '../state/app-state': { createAppState: () => state },
    '../services/audio-restore': { wireDependencies: noop, startPresenceWatch: noop },
    '../utils/logger': { createLogger: () => ({ info: noop, warn: noop, error: noop }) },
  }, { setTimeout: noop, clearTimeout: noop });
  const api = createSocketHandler({ on: noop, use: noop, emit: noop, to: () => ({ emit: noop }) });
  const { playState, session } = state;
  for (let trial = 0; trial < 42; trial++) {
    const rows = Array.from({ length: 3 + random(10) }, (_, index) => ({
      id: 'song-' + (index % 2), title: 'Track ' + index, entryId: 'row-' + index,
    }));
    const startedAt = 1_700_000_000_000 + trial * 7_200_000;
    const songs = sessionSongs(2 + random(8));
    const current = rows.at(-1);
    Object.assign(playState, {
      playlist: rows, currentTrack: current, currentTrackStarted: trial % 2 === 0, isPlaying: false,
    });
    playState.playedEntryIds.clear();
    state.markTrackPlayed(rows[0]);
    Object.assign(session, { active: true, startedAt, source: 'twitch', songs });
    api.startTwitchSession({ startedAt: startedAt + random(59_999), eventId: null });
    assert.equal(api.getState().session.startedAt, startedAt);
    assert.equal(session.songs, songs);
    assert.deepEqual(structuredClone(api.getState().playedEntryIds), ['row-0']);

    api.stopTwitchSession({ eventId: null });
    assert.equal(api.getState().session.active, false);
    assert.equal(session.songs, songs);
    api.startTwitchSession({ startedAt: startedAt + 59_999, eventId: null });
    assert.equal(api.getState().session.active, true);
    assert.equal(session.songs, songs);
    api.stopTwitchSession({ eventId: null });

    api.startTwitchSession({ startedAt: startedAt + 60_000 + random(3_000_000), eventId: 'new-show-' + trial });
    assert.equal(api.getState().session.active, true);
    assert.equal(session.songs.length, 0);
    const expected = playState.currentTrackStarted ? [current.entryId] : [];
    assert.deepEqual(structuredClone(api.getState().playedEntryIds), expected);
    assert.deepEqual(structuredClone(persistedSnapshot().playback.playedEntryIds), expected);
    assert.equal(playState.lastPlayedEntryId, expected[0] ?? null);
    assert.deepEqual(Array.from(api.getState().session.upcoming, row => row.title),
      rows.filter(row => !expected.includes(row.entryId)).map(row => row.title));
  }
});


// The preview uses a cached program scene for several frames. If OBS removes it, both
// formats may fail on the same tick even when the replacement scene supports JPG.
function obsPreviewFrames() {
  let next, scene, accept;
  const calls = [], backdrop = { style: {} };
  const toggle = { setAttribute: noop };
  const wrap = {
    isConnected: true, offsetParent: {}, clientWidth: 640,
    getBoundingClientRect: () => ({ width: 640, height: 360, top: 0, bottom: 360 }),
    classList: { add: noop, toggle: noop, contains: () => false },
    querySelector(sel) { return sel.endsWith('-toggle') ? toggle : sel.endsWith('-backdrop') ? backdrop : null; },
  };
  const obs = {
    on: noop, isConnected: () => true,
    async request(type, args) {
      if (type === 'GetCurrentProgramScene') return { currentProgramSceneName: scene };
      if (type !== 'GetSourceScreenshot') return {};
      calls.push([args.sourceName, args.imageFormat]);
      if (args.sourceName !== scene || !accept.includes(args.imageFormat)) throw new Error('Unavailable');
      return { imageData: scene + '.' + args.imageFormat };
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/js/obs-live-backdrop'), 'utf8'), {
    window: { ObsWs: obs, innerHeight: 720, addEventListener: noop },
    document: { visibilityState: 'visible', addEventListener: noop,
      querySelectorAll: (sel) => sel === '.setlist-preview-wrap' ? [wrap] : [] },
    localStorage: { getItem: () => null }, Date: { now: () => 100000 }, clearTimeout: noop,
    setTimeout(fn, ms) { next = { fn, ms }; return 1; },
  });
  return async (name, support = ['jpg', 'png']) => {
    scene = name;
    accept = support;
    calls.length = 0;
    const timer = next;
    next = null;
    assert.equal(timer.ms, 500);
    await timer.fn();
    return { calls: calls.slice(), image: backdrop.style.backgroundImage };
  };
}

test('an OBS scene swap that loses both screenshots does not pin the preview to PNG', async () => {
  const frame = obsPreviewFrames();
  assert.equal((await frame('A')).image, 'url("A.jpg")');
  const missing = await frame('B');
  assert.deepEqual(missing.calls, [['A', 'jpg'], ['A', 'png']]);
  assert.equal(missing.image, 'url("A.jpg")');
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(await frame('B'), { calls: [['B', 'jpg']], image: 'url("B.jpg")' });
  }
});

test('OBS keeps the working PNG fallback and bounds requests during a prolonged outage', async () => {
  const png = obsPreviewFrames();
  assert.equal((await png('A', ['png'])).image, 'url("A.png")');
  assert.deepEqual((await png('A', ['png'])).calls, [['A', 'png']]);
  const recovering = obsPreviewFrames();
  assert.equal((await recovering('A', [])).calls.length, 2);
  for (let i = 0; i < 6; i++) assert.equal((await recovering('A', [])).calls.length, 1);
  assert.equal((await recovering('A', ['png'])).image, 'url("A.png")');
  assert.equal((await recovering('A', ['png'])).image, 'url("A.png")');
  assert.deepEqual((await recovering('A', ['png'])).calls, [['A', 'png']]);
});

test('OBS reports unknown without ending the session on failed, reconnecting, or incomplete status replies', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/obs-websocket.js'), 'utf8');
  const watchStart = source.indexOf('  function parseTimecodeMs(');
  const watchEnd = source.indexOf("  ObsWs.on('status'", watchStart);
  const getStart = source.indexOf('  async function getStreamStatus(');
  const getEnd = source.indexOf('\n  return {', getStart);
  const cases = [
    { reject: true },
    { outputActive: true, outputReconnecting: true },
    { outputActive: false, outputReconnecting: true },
    { outputActive: 'true' }, {}, { outputActive: null },
  ];
  const random = randomFrom(0xc56ab5e2);
  for (let trial = 0; trial < 42; trial++) {
    const game = server();
    const { session } = game.state;
    const songs = sessionSongs(2 + random(12));
    const epoch = 1_700_000_000_000 + trial * 70_000;
    const startedAt = epoch - 5000;
    const sessionSource = trial % 2 ? 'twitch' : 'obs';
    Object.assign(session, { active: true, source: sessionSource, startedAt, songs });
    let next;
    const sent = [];
    const ctx = {
      Date: class extends Date { static now() { return epoch; } },
      request: async () => { if (next.reject) throw new Error('OBS unreachable'); return next; },
      showMsg: noop,
      SocketClient: { send(name, payload) { sent.push(name); game.send(name, payload); } },
    };
    vm.runInNewContext(source.slice(getStart, getEnd) + '\n' + source.slice(watchStart, watchEnd), ctx);
    for (let i = 0; i < cases.length; i++) {
      next = cases[(trial + i) % cases.length];
      ctx.syncSessionWithStream(await ctx.getStreamStatus());
      assert.equal(session.active, true);
      assert.equal(session.startedAt, startedAt);
      assert.equal(session.source, sessionSource);
      assert.equal(session.songs, songs);
    }
    assert.deepEqual(sent.splice(0), cases.map(() => 'session:observer-unknown'));
    next = { outputActive: false, outputReconnecting: false };
    ctx.syncSessionWithStream(await ctx.getStreamStatus());
    assert.deepEqual(sent, ['session:stop']);
    assert.equal(session.active, sessionSource === 'twitch');
    assert.equal(session.songs, songs);
  }
});

test('shared drag reorder uses rows’ current positions, and input outside a handle cannot reorder', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8');
  const attach = vm.runInNewContext(source + '\nwindow.SharedUtils.attachRowDragReorder', { window: {} });
  const random = randomFrom(0x8646ed57);
  for (let trial = 0; trial < 85; trial++) {
    const listeners = {};
    const markers = new Map();
    const rows = Array.from({ length: 4 + random(14) }, (_, index) => {
      const classes = new Set();
      markers.set(index, classes);
      return {
        id: index, getBoundingClientRect: () => ({ top: 30 * index, height: 30 }),
        classList: { add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)) },
      };
    });
    const listEl = {
      addEventListener(event, listener) { listeners[event] = listener; },
      querySelectorAll: () => rows,
    };
    const moved = [];
    const can = trial % 5 !== 0;
    const handle = trial % 4 !== 0;
    attach({ listEl, rowSelector: '.row', handleSelector: '.grip', canReorder: () => can,
      onDrop: (from, to) => moved.push([from, to]) });
    const moving = rows[random(rows.length)];
    listeners.pointerdown({ target: { closest: () => handle ? moving : null } });
    let cancelled = false;
    const dataTransfer = { setData: noop };
    listeners.dragstart({ target: { closest: () => moving }, preventDefault: () => { cancelled = true; }, dataTransfer });
    assert.equal(cancelled, !can || !handle);
    assert.equal(markers.get(moving.id).has('dragging'), !cancelled);

    const from = rows.indexOf(moving);
    if (trial % 2) rows.unshift(rows.pop());
    const target = trial % 6 ? rows[(from + 1) % rows.length] : null;
    const after = trial % 3 === 0;
    const clientY = target ? target.getBoundingClientRect().top + (after ? 23 : 5) : 0;
    const evt = { target: { closest: () => target }, clientY, preventDefault: noop, dataTransfer };
    listeners.dragover(evt);
    listeners.drop(evt);
    listeners.dragend();
    assert.deepEqual(moved, cancelled ? [] : [[rows.indexOf(moving), target ? rows.indexOf(target) + Number(after) : rows.length]]);
    assert.ok(Array.from(markers.values()).every(set => set.size === 0));
  }
});

test('playlist backup round-trip preserves only an explicit manual timeline edit flag', () => {
  const { state } = loadState();
  state.playState.playlist = [{ id: 'timed', entryId: 'first', title: 'Timed' }];
  state.manualLyricsCache.set('timed', {
    lyrics: '[00:05.53]First', lyricsType: 'lrc', source: 'manual', edited: true,
    parsedLyrics: [{ time: 5630, text: 'First' }],
  });
  let saved;
  const f = playlistHandlers({ state, store: {
    save(_name, data) { saved = JSON.stringify(data); return 'timeline.json'; },
    load() { return JSON.parse(saved); },
  } });
  assert.equal(f.send('playlist:export-save', 'Timeline').ok, true);
  state.manualLyricsCache.clear();
  assert.equal(f.send('playlist:import-saved', 'timeline.json').ok, true);
  const restored = state.manualLyricsCache.get('timed');
  assert.equal(restored.edited, true);
  assert.equal(restored.parsedLyrics[0].time, 5630);
  for (const edited of [undefined, false, 'true', 1, {}]) {
    const data = JSON.parse(saved);
    if (edited === undefined) delete data.playlist[0].manualLyrics.edited;
    else data.playlist[0].manualLyrics.edited = edited;
    assert.equal(f.send('playlist:import', data).ok, true);
    assert.equal(state.manualLyricsCache.get('timed').edited, undefined);
  }
});

test('playlist backups restore a deliberately set zero lyric offset without reinterpreting legacy zeroes', () => {
  const { state } = loadState();
  state.playState.playlist = [
    { id: 'explicit-zero', entryId: 'first', title: 'Explicit zero', lrcOffset: 1_250 },
    { id: 'keep-file-offset', entryId: 'second', title: 'Use file offset', lrcOffset: 1_250 },
    { id: 'negative-offset', entryId: 'third', title: 'Nonzero override', lrcOffset: 1_250 },
  ];
  state.trackOffsets.set('explicit-zero', 0);
  state.trackOffsets.set('negative-offset', -450);

  let saved;
  const store = {
    save(_name, data) { saved = JSON.stringify(data); return 'fixture.json'; },
    load() { return JSON.parse(saved); },
  };
  const f = playlistHandlers({ state, store });
  assert.equal(f.send('playlist:export-save', 'Fixture').ok, true);
  state.trackOffsets.clear();
  assert.equal(f.send('playlist:import-saved', 'fixture.json').ok, true);
  assert.equal(state.trackOffsets.get('explicit-zero'), 0, 'restored song must not fall back to the file offset');
  assert.equal(state.trackOffsets.has('keep-file-offset'), false, 'a song with no override retains the file offset');
  assert.equal(state.trackOffsets.get('negative-offset'), -450);
  const legacy = JSON.parse(saved);
  assert.deepEqual(legacy.zeroOffsetTrackIds, ['explicit-zero']);
  delete legacy.zeroOffsetTrackIds;
  state.trackOffsets.set('explicit-zero', 400);
  state.trackOffsets.set('keep-file-offset', 550);
  assert.equal(f.send('playlist:import', legacy).ok, true);
  assert.equal(state.trackOffsets.get('explicit-zero'), 400, 'a legacy zero is ambiguous and must not replace an existing override');
  assert.equal(state.trackOffsets.get('keep-file-offset'), 550);
});

<<<<<<< HEAD
<<<<<<< HEAD
test('a successful live playlist replacement unloads previous audio and output exactly once',()=>{
  for (const source of ['playlist:import','playlist:import-saved']) {
    for (const stage of ['playing','paused','standby','empty']) {
      for (const incoming of ['different','same','empty']) {
        const {state}=loadState();
        const old={title:'First',id:'a',entryId:'r1',duration:21};
        const next={playlist:incoming==='empty'?[]:[{...old,id:incoming==='same'?'a':'b'}]};
        Object.assign(state.playState,{playlist:[old],currentTrack:stage==='empty'?null:old,currentTrackStarted:['playing','paused'].includes(stage),isPlaying:stage==='playing',currentTime:stage==='playing'?1:0});
        const store={load:()=>next};
        const f=playlistHandlers({state,store});
        const ack=f.send(source,source==='playlist:import'?next:'fixture.json');
        assert.equal(ack.ok,true);
        const stops=f.events.filter(x=>x.event==='play:stop');
        assert.equal(stops.length,stage==='empty'?0:1);
        if (stage!=='empty') {
          assert.equal(stops[0].payload.reason,'playlist-import');
          assert.equal(stops[0].payload.lastPlayedEntryId,null);
          assert.equal(stops[0].payload.playedEntryIds.length,0);
          assert.ok(f.events.indexOf(stops[0])<f.events.findIndex(x=>x.event==='playlist:update'));
        }
        assert.equal(state.playState.currentTrack,null);
        assert.equal(state.playState.currentTrackStarted,false);
        assert.equal(state.playState.isPlaying,false);
        assert.equal(state.playState.currentTime,0);
      }
    }
  }
});
test('invalid, oversized or missing replacement never interrupts playback',()=>{
  const {state}=loadState();
  const old={title:'First',id:'a',entryId:'r1',duration:21};
  Object.assign(state.playState,{playlist:[old],currentTrack:old,currentTrackStarted:true,isPlaying:true,currentTime:10});
  const f=playlistHandlers({state,store:{load:()=>null}});
  for (const [event,arg] of [['playlist:import-saved','absent.json'],['playlist:import',null],['playlist:import',{playlist:Array(9000).fill(old)}]]) {
    const ack=f.send(event,arg);
    assert.equal(ack.ok,false);
    assert.equal(state.playState.currentTrack,old);
    assert.equal(state.playState.currentTime,10);
    assert.equal(state.playState.isPlaying,true);
    assert.ok(!f.events.some(x=>x.event==='play:stop'));
  }
});

=======
test('經典 OBS 歌單只變播放狀態時保留捲動軌道；改曲目、目前歌曲列或尺寸會重畫', () => {
  const client = overlay({ width: 600, height: 340 });
  const snapshot = {
    layout: 'classic', active: true, startedAt: 5000,
    current: { id: 'first', entryId: 'now-row', title: '正播歌曲', playing: true },
    songs: [{ id: 'past', title: '已唱歌曲', offset: 30000 }],
    upcoming: [{ id: 'next', title: '下一首' }, { id: 'third', title: '另一首' }],
  };
  const queues = () => [client.element('#cl-up').children[0], client.element('#cl-past').children[0]];
  const emit = (next) => client.receive('setlist:update', next);
  emit(snapshot);
  const [up, past] = queues();
  assert.ok(up && past);
  const paused = { ...snapshot, current: { ...snapshot.current, playing: false } };
  emit(paused);
  assert.equal(client.html.dataset.slPlaying, '0');
  assert.equal(queues()[0], up);
  assert.equal(queues()[1], past);
  emit(snapshot);
  assert.equal(client.html.dataset.slPlaying, '1');
  assert.equal(queues()[0], up);
  assert.equal(queues()[1], past);
  emit({ ...paused, upcoming: [{ id: 'next', title: '已改名' }, snapshot.upcoming[1]] });
  assert.notEqual(queues()[0], up);
  const [afterRename] = queues();
  emit({ ...snapshot, current: { ...snapshot.current, entryId: 'new-same-song-row' } });
  assert.notEqual(queues()[0], afterRename);
  emit(snapshot);
  const [beforeResize] = queues();
  client.setViewport(600, 550);
  emit(paused);
  assert.notEqual(queues()[0], beforeResize);
});
>>>>>>> a384e55e (fix: keep Classic setlist scrolling through a play-state toggle [skip ci])
=======
test('the dedicated OBS Now Playing board keeps a song in standby until its first real start', () => {
  const title = 'Standby title';
  const current = { id: 'standby-song', entryId: 'standby-row', title, playing: false };
  const base = { layout: 'now-playing', current, songs: [], upcoming: [{ title }] };
  function read(snapshot) {
    const client = overlay();
    client.receive('setlist:update', snapshot);
    return { client, cards: client.element('#np-slot').children };
  }
  for (const idleLayout of [undefined, null, 'same']) {
    const standby = read({ ...base, idleLayout, currentTrackStarted: false });
    assert.equal(standby.client.html.dataset.layout, 'now-playing');
    assert.equal(standby.cards.length, 1);
    assert.equal(standby.cards[0].className, 'np-card is-idle');
    const blank = read({
      ...base, idleLayout, currentTrackStarted: false,
      styles: { 'now-playing': { nowIdleShow: false } },
    });
    assert.equal(blank.cards.length, 0, 'do not replace an intentionally empty board with a pending title');
  }
  for (const currentTrackStarted of [true, undefined]) {
    const pausedOrLegacy = read({ ...base, currentTrackStarted });
    assert.equal(pausedOrLegacy.cards.length, 1);
    assert.equal(pausedOrLegacy.cards[0].className, 'np-card', 'a started pause and legacy snapshots keep the song');
  }
  const alternate = read({ ...base, idleLayout: 'classic', currentTrackStarted: false });
  assert.equal(alternate.client.html.dataset.layout, 'classic');
  assert.equal(alternate.client.element('#cl-now').hidden, true);
});
>>>>>>> 39652dc3 (fix: keep the live Now Playing board idle until playback starts [skip ci])
