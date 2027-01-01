'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { loadState } = require('./helpers/runtime-audit-fixtures');
const { MAX_OFFSET_MS, lrcDefaultOffset } = require('../server/utils/track-schema');
const { ONE_TIME_FIX_NAMES } = require('../server/services/state-migrations');

const read = (relative) => readFileSync(require.resolve('../' + relative), 'utf8');
const playback = read('public/js/app-playback');
const noop = () => {};
const plain = (value) => JSON.parse(JSON.stringify(value));

function section(source, begin, end) {
  const a = source.indexOf(begin);
  const b = source.indexOf(end, a + begin.length);
  assert.ok(a >= 0 && b > a, begin);
  return source.slice(a, b);
}

function randomFor(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
}

const completedMigrations = Object.fromEntries(ONE_TIME_FIX_NAMES.map((name) => [name, true]));
const stateFile = (fields = {}) => ({ schemaVersion: 3, oneTimeFixes: completedMigrations, ...fields });

test('restored, queued, and manually adjusted offsets all follow the same file baseline', () => {
  const choose = randomFor(0x0d0d3acf);
  const file = read('server/routes/handlers/lyrics');
  const source = [
    section(file, '  const emitLiveTrackChange', "  socket.on('offset:adjust'"),
    section(file, "  socket.on('offset:adjust'", "  socket.on('offset:set'"),
    section(file, "  socket.on('offset:reset'", "  socket.on('lyric-settings:update'"),
  ].join('\n');
  for (let run = 0; run < 90; run += 1) {
    const id = 'song-' + run;
    const active = run % 3 !== 0;
    const baseline = choose(18000) - 9000;
    const override = run % 3 === 1 ? 0 : undefined;
    const playlist = [{ id, title: 'song', entryId: 'my-row', lrcOffset: baseline }];
    const { state, persistedSnapshot } = loadState(undefined, {
      savedState: stateFile({
        playlist,
        playback: { currentEntryId: active ? 'my-row' : undefined, playedEntryIds: [] },
        trackOffsets: override === undefined ? {} : { [id]: override },
      }),
    });
    const callbacks = new Map(), changes = [];
    runInNewContext(source, {
      ...state, MAX_OFFSET_MS, lrcDefaultOffset, ctx: state,
      socket: { on: (event, fn) => callbacks.set(event, fn) }, log: { info: noop, warn: noop },
      io: { emit(event, packet) { changes.push([event, plain(packet)]); } },
      autoSyncRunning: new Map(), autoSyncUndo: new Map(),
      emitToControlClients: require('../server/utils/socket-broadcast').emitToControlClients,
      rememberOffsetForSource: noop, lyricsSourceOf: () => 'lrc',
      scheduleLyricOffsetSync: noop, cancelLyricOffsetSync: noop,
      lyricOffsetSync: { lyricsKeyFor: noop }, tracksById: (trackId) => state.playState.playlist.filter((track) => track.id === trackId),
    });
    let expected = override ?? baseline;
    if (active) assert.equal(state.getPublicState().currentOffset, expected);
    for (let i = 0; i < 12; i += 1) {
      if (i === 6) {
        callbacks.get('offset:reset')(id);
        expected = baseline;
      } else {
        const delta = choose(800000) - 400000;
        callbacks.get('offset:adjust')({ trackId: id, delta });
        expected = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, expected + delta));
      }
      assert.deepEqual(changes.at(-1), ['offset:update', { trackId: id, offset: expected }]);
      if (active) assert.equal(state.getReadOnlyState().currentOffset, expected);
      assert.equal(persistedSnapshot().trackOffsets[id] ?? 0, expected);
    }
  }
});

function node() {
  const tags = new Set();
  return {
    children: [], dataset: {}, title: '',
    set textContent(value) { this.value = value; this.children.length = 0; },
    get textContent() { return this.value ?? ''; },
    appendChild(child) { this.children.push(child); },
    addEventListener(event, fn) { this[event] = fn; },
    setAttribute: noop,
    classList: {
      add: (name) => tags.add(name),
      remove: (name) => tags.delete(name),
      toggle: (name, on) => on ? tags.add(name) : tags.delete(name),
      contains: (name) => tags.has(name),
    },
  };
}

test('painted desktop word marks use the displayed token clocks across retiming, lyric edits and repeated tracks', () => {
  const source = section(playback, '  let lastLyricNowPaint =', '  // 倒數對齊：從第一句前');
  const choose = randomFor(0xdf6711b2);
  const vocabulary = ['甲', '氣球', 'yume', 'おはよう', '다음', 'sol', '星光', '歌'];
  for (let run = 0; run < 58; run += 1) {
    const host = node();
    const words = [];
    const picks = 1 + choose(vocabulary.length);
    for (let i = 0; i < picks; i += 1) {
      words.push({ text: ' ', start: i * 220 + 10 }, { text: vocabulary[i], start: i * 220 + 120 }, { text: '・' });
    }
    const text = words.map(({ text }) => text).join('');
    const time = 10000 + choose(15000), offset = choose(11000) - 5500;
    const line = { time, text, words };
    const track = { id: 'same-song', entryId: 'row-a', lyricsType: 'krc', parsedLyrics: [line] };
    const next = { ...track, entryId: 'row-b' };
    const state = { playlist: [track, next], currentTrackIndex: 0 };
    const seek = [];
    const scope = {
      ChristmasCardLyrics: require('../public/js/christmas-card-lyrics'),
      dom: { lyricNowLine: host }, state, currentTrackId: () => state.playlist[state.currentTrackIndex].id,
      AppShared: { lyricS2T: { enabled: () => false, ready: () => false, convert: (value) => value } },
      document: { createDocumentFragment: node, createElement: node },
      lastPlayTimeMs: time + 1000 - offset, currentOffsetMs: offset, Date: { now: () => 1000 },
      seekLoadedTrack: (position) => seek.push(position), t: (value) => value,
    };
    const render = runInNewContext(source + '\nrenderHomeLyricNow', scope);
    const anchors = () => host.children[0].children.map((cell) => cell.children[1]).filter((dot) => dot?.classList.contains('is-anchor'));
    const click = (dot) => host.click({ target: { closest: () => dot } });
    render(true);
    const originalNodes = anchors();
    assert.equal(originalNodes.length, picks);
    const target = choose(picks);
    click(originalNodes[target]);
    assert.equal(seek.at(-1), (time + words[target * 3 + 1].start - offset) / 1000);

    const retime = 1 + choose(110);
    words[target * 3 + 1].start += retime;
    render(true);
    assert.deepEqual(anchors(), originalNodes);
    click(originalNodes[target]);
    assert.equal(seek.at(-1), (time + words[target * 3 + 1].start - offset) / 1000);

    const old = words[target * 3 + 1].text;
    const changed = '海'.repeat(old.length);
    line.text = text.replace(old, changed);
    words[target * 3 + 1].text = changed;
    render(true);
    const changedNodes = anchors();
    assert.equal(changedNodes[target].title, '跳到「' + changed + '」');
    click(originalNodes[target]);
    assert.equal(seek.length, 2);
    state.currentTrackIndex = 1;
    click(changedNodes[target]);
    assert.equal(seek.length, 2, 'a surviving DOM mark cannot seek a different occurrence');
    render(true);
    click(anchors()[target]);
    assert.equal(seek.length, 3);
  }
});

test('prompter notes match the nearest unclaimed lyric through script and punctuation changes', () => {
  const choose = randomFor(0x154494ea);
  const source = read('public/js/prompter');
  const code = [
    section(source, '  let _s2tConv =', '  function s2t(str)'),
    section(source, '  const normLine =', '  function lineNoteHtml('),
  ].join('\n');
  const examples = [
    ['故事的小黄花', '故事的小黃花'], ['风来了', '風來了'], ['想你和你说话', '想你和你說話'],
  ];
  const scope = { OpenCC: require('opencc-js'), parsedLines: [], notes: { lines: [] } };
  const match = runInNewContext(code + '\nmatchLineNotes', scope);
  for (let run = 0; run < 72; run += 1) {
    const keys = [];
    const lines = Array.from({ length: 8 + choose(40) }, (_, index) => {
      const key = choose(examples.length);
      keys.push(key);
      return { time: index * 1500 + choose(700), text: '「' + examples[key][0] + '！」' };
    });
    const noteKeys = [];
    const notes = Array.from({ length: 3 + choose(35) }, (_, id) => {
      const slot = choose(lines.length);
      const key = keys[slot];
      noteKeys.push(key);
      return { time: lines[slot].time + choose(6000) - 3000, text: examples[key][1], note: String(id) };
    });
    const used = new Set(), expected = [], orphans = [];
    for (const [i, item] of notes.entries()) {
      const possible = lines
        .map((line, index) => ({ index, distance: Math.abs(line.time - item.time) }))
        .filter(({ index, distance }) => keys[index] === noteKeys[i] && distance <= 2000 && !used.has(index))
        .sort((a, b) => a.distance - b.distance || a.index - b.index);
      if (!possible.length) orphans.push(item);
      else {
        used.add(possible[0].index);
        expected.push([possible[0].index, item]);
      }
    }
    scope.notes.lines = notes;
    scope.parsedLines = lines;
    const result = match();
    assert.deepEqual(plain([...result.byIndex]), expected);
    assert.deepEqual(plain(result.orphans), orphans);
  }
});

test('Jizura salt mutations persist for every occurrence and reject invalid values with no side effects', () => {
  const source = read('server/routes/handlers/playback');
  const code = section(source, 'const JIZURA_SALT_MAX =', 'const PlaybackSequence')
    + section(source, "  socket.on('track-jizura-salt:set'", "  socket.on('speed:change'");
  const choose = randomFor(0x4b31bb93);
  for (let run = 0; run < 40; run += 1) {
    const playlist = Array.from({ length: 12 }, (_, n) => ({ id: 'song-' + (n % 4), title: 'Song', entryId: 'row-' + n }));
    const { state, persistedSnapshot } = loadState(undefined, { savedState: stateFile({ playlist }) });
    state.playState.currentTrack = { ...state.playState.playlist[run % 4] };
    let set;
    const events = [], expected = new Map();
    runInNewContext(code, {
      ...state, socket: { on: (_event, fn) => { set = fn; } },
      io: { emit(event, packet) { events.push([event, plain(packet)]); } },
    });
    for (let i = 0; i < 45; i += 1) {
      const trackId = 'song-' + choose(4);
      const salt = [null, 0, 1, 999, 1000, -1, '40', undefined, 0.9, 1 + choose(999)][choose(10)];
      const valid = salt === null || (Number.isInteger(salt) && salt >= 0 && salt <= 999);
      const before = events.length;
      let result;
      set({ trackId, salt }, (response) => { result = response; });
      assert.equal(result.ok, valid);
      if (valid) {
        if (salt) expected.set(trackId, salt); else expected.delete(trackId);
        assert.deepEqual(events.at(-1), ['track-jizura-salt:update', { trackId, salt: salt || 0 }]);
      } else assert.equal(events.length, before);
      assert.deepEqual(plain([...state.trackJizuraSalt]), [...expected]);
      for (const track of state.playState.playlist) assert.equal(track.jizuraSalt || 0, expected.get(track.id) || 0);
      assert.equal(state.playState.currentTrack.jizuraSalt || 0, expected.get(state.playState.currentTrack.id) || 0);
    }
    const restored = loadState(undefined, { savedState: plain(persistedSnapshot()) }).state;
    assert.deepEqual(plain([...restored.trackJizuraSalt]), [...expected]);
  }
});

test('the live panel refreshes all repeated offsets and hydrates only the active encore on a lyric notification', () => {
  const app = read('public/js/app');
  const playlist = [{ id: 'song', entryId: 'a' }, { id: 'other', offset: 8 }, { id: 'song', entryId: 'b', lyrics: 'old' }];
  const listeners = new Map(), previews = [], renders = [];
  const state = {};
  runInNewContext(section(app, "  SocketClient.on('offset:update'", '  // ═') +
    section(app, "  SocketClient.on('lyrics:updated'", "  SocketClient.on('audio:error'"), {
    playlist, currentTrackIndex: 2, SocketClient: { on: (event, fn) => listeners.set(event, fn) },
    AppShared: { state, renderPlaylist: () => renders.push(1), updateOffsetDisplay: noop, renderHomeLyricNow: noop },
    renderLyricsPreview: text => previews.push(text),
  });
  listeners.get('offset:update')({ trackId: 'song', offset: 4100 });
  assert.deepEqual(playlist.map(t => t.offset), [4100, 8, 4100]);
  assert.equal(state.currentOffsetMs, 4100);
  const lines = [{ time: 200, text: 'new' }];
  listeners.get('lyrics:updated')({ trackId: 'song', lyrics: 'new', lyricsType: 'lrc', parsedLyrics: lines, source: 'manual' });
  assert.equal(playlist[0].parsedLyrics, undefined);
  assert.equal(playlist[0].manualLyrics, true);
  assert.equal(playlist[1].manualLyrics, undefined);
  assert.equal(playlist[2].lyrics, 'new');
  assert.equal(playlist[2].parsedLyrics, lines);
  assert.deepEqual(previews, ['new']);
  assert.equal(renders.length, 2);
});

test('an offset the socket did not send never becomes the visible or queued adjustment', () => {
  const choose = randomFor(0xafeea527);
  const source = section(playback, '  function prepTargetIndex(', '  // Live Bar');
  const socketSource = section(read('public/js/socket-client'), '  function send(event, data)', '  /**');
  const sync = section(read('public/js/app'), "  SocketClient.on('offset:update'", '  // ═');
  let selected = 0;
  let connected = false;
  const requests = [];
  const history = [];
  const playlist = Array.from({ length: 5 }, (_, n) => ({ id: 'row-' + n, offset: -400 + n * 200 }));
  const state = { playlist, currentTrackIndex: 0 };
  const handlers = new Map();
  const buttons = {};
  const dom = Object.fromEntries(['offsetDisplay', 'offsetPlus05', 'offsetMinus05', 'offsetPlus01', 'offsetMinus01', 'offsetReset']
    .map((name) => [name, { addEventListener: (_event, fn) => { buttons[name] = fn; } }]));
  const context = {
    state, playlist, currentTrackIndex: 0, dom, currentOffsetMs: playlist[0].offset,
    get isConnected() { return connected; },
    socket: { emit: (event, payload) => requests.push([event, plain(payload)]) },
    console: { warn: noop }, emit: noop,
    AppShared: { state, prepTargetIndex: () => selected, showToast: noop, renderPlaylist: noop },
    renderHomeLyricNow: () => history.push({ row: selected, offset: dom.offsetDisplay.textContent }),
  };
  const socketSend = runInNewContext(socketSource + '\nsend', context);
  context.SocketClient = { send: socketSend, on: (event, fn) => handlers.set(event, fn) };
  runInNewContext(source, context);
  context.AppShared.updateOffsetDisplay = context.updateOffsetDisplay;
  Object.defineProperty(state, 'currentOffsetMs', { get: () => context.currentOffsetMs, set: (value) => { context.currentOffsetMs = value; } });
  runInNewContext(sync, context);
  const expected = playlist.map(({ offset }) => offset);
  const expectedFile = [...expected];
  const cases = [['offsetPlus05', 500], ['offsetMinus05', -500], ['offsetPlus01', 100], ['offsetMinus01', -100], ['offsetReset', null]];
  for (let n = 0; n < 280; n += 1) {
    selected = choose(playlist.length);
    connected = choose(3) !== 0;
    const [button, delta] = cases[choose(cases.length)];
    context.updateOffsetDisplay();
    const before = requests.length;
    const paints = history.length;
    buttons[button]();
    assert.equal(requests.length, before + (connected ? 1 : 0));
    assert.equal(history.length, paints + (connected ? 1 : 0));
    if (connected) {
      if (delta === null) {
        assert.deepEqual(requests.at(-1), ['offset:reset', playlist[selected].id]);
        expected[selected] = 0;
      } else {
        assert.deepEqual(requests.at(-1), ['offset:adjust', { trackId: playlist[selected].id, delta }]);
        expected[selected] += delta;
      }
    }
    const actual = () => [context.currentOffsetMs, ...playlist.slice(1).map(({ offset }) => offset)];
    assert.deepEqual(actual(), expected);
    if (connected && choose(2) === 0) {
      const offset = expectedFile[selected] + choose(1000) - 500;
      handlers.get('offset:update')({ trackId: playlist[selected].id, offset });
      expected[selected] = offset;
      assert.deepEqual(actual(), expected);
    }
  }
});

test('large restored playlists retain full lyrics without serializing durable word arrays again', () => {
  const choose = randomFor(0xdb41b34a);
  const { MAX_PLAYLIST_SIZE } = require('../server/utils/track-schema');
  for (const requested of [1, 18, 62, 141, MAX_PLAYLIST_SIZE, MAX_PLAYLIST_SIZE + 19]) {
    for (const durable of [true, false]) {
      const playlist = [], library = {};
      for (let i = 0; i < requested; i += 1) {
        const id = 'song-' + i;
        playlist.push({ id, entryId: 'row-' + i, title: 'Title ' + i });
        const time = 10 + choose(4000);
        library[id] = { id, lyrics: '歌詞' + i, lyricsType: 'krc',
          parsedLyrics: [{ time, text: '歌詞' + i, words: [{ text: '歌詞' + i, start: 0, duration: 600 }] }] };
      }
      const f = loadState(undefined, { savedState: stateFile({ playlist }), libraryEntries: library, durable });
      const count = Math.min(requested, MAX_PLAYLIST_SIZE);
      const before = f.libraryReads();
      const cards = f.state.getPublicPlaylist(() => true);
      assert.equal(cards.length, count);
      assert.ok(cards.every((card) => card.hasLyrics === true && !Object.hasOwn(card, 'parsedLyrics')));
      f.state.persistState();
      const saved = f.persistedSnapshot();
      assert.equal(f.libraryReads(), before);
      const picked = choose(count);
      assert.equal(saved.playlist.length, count);
      assert.equal(Object.hasOwn(saved.playlist[picked], 'parsedLyrics'), !durable);
      f.state.playState.currentTrack = f.state.playState.playlist[picked];
      const packet = f.state.getPublicState(() => true).currentTrack;
      assert.equal(packet.parsedLyrics[0].text, library[playlist[picked].id].parsedLyrics[0].text);
      assert.deepEqual(plain(packet.parsedLyrics[0].words.map(({ duration }) => duration)), [600]);
      assert.equal(f.libraryReads(), before + (durable ? 1 : 0));
      f.state.getPublicState(() => true);
      assert.equal(f.libraryReads(), before + (durable ? 1 : 0));
    }
  }
});

test('Twitch authority recovers missed offline updates without clearing history or applying obsolete checks', async () => {
  const choose = randomFor(0xc7e2e7ca);
  const handlers = section(read('server/routes/socket-handler'), '  function startTwitchSession(', '  function dispatchTwitchSongRequest(');
  const registerSetlistHandlers = require('../server/routes/handlers/setlist');
  const source = read('server/services/twitch-service/requests');
  const refresh = section(source, '  async refreshLiveState()', '  serializePendingRequest(');
  const methods = runInNewContext('({' + refresh + '})', {
    toTimestamp: (iso) => Date.parse(iso), log: { warn: assert.fail },
  });
  const epoch = 1770000000000;
  for (let trial = 0; trial < 96; trial += 1) {
    const session = { active: true, startedAt: epoch, source: ['twitch', 'obs', 'manual', null][trial % 4],
      songs: [{ id: 'recorded', offset: choose(10000) }] };
    const before = plain(session), actions = [];
    const ctx = {
      session, playState: { isPlaying: false, playedEntryIds: new Set(['recorded-row']), lastPlayedEntryId: 'recorded-row' },
      emitSetlist: () => actions.push('setlist'), broadcastState: () => actions.push('broadcast'), persistState: () => actions.push('persist'),
    };
    const offline = trial % 3 !== 0;
    const stale = trial % 5 === 0;
    const { startTwitchSession, stopTwitchSession } = runInNewContext(handlers + '\n({ startTwitchSession, stopTwitchSession })', {
      ctx, registerSetlistHandlers, log: { info: noop }, lastTwitchStreamEventId: null,
    });
    let reply, requests = 0;
    const service = {
      ...methods, auth: { userId: 'fixture-1' }, closed: false, streamEventRevision: 0, streamOnline: true,
      helix() { requests += 1; return new Promise((resolve) => { reply = resolve; }); },
      startRequestSession() { this.streamOnline = true; }, stopRequestSession() { this.streamOnline = false; },
      onStreamOnline: startTwitchSession, onStreamOffline: stopTwitchSession,
    };
    const refresh = service.refreshLiveState();
    const repeated = service.refreshLiveState();
    if (stale) {
      if (trial % 2) service.streamEventRevision += 1;
      else service.auth.userId = 'different';
    }
    reply({ ok: true, json: async () => ({ data: offline ? [] : [{ started_at: new Date(epoch + choose(59000)).toISOString() }] }) });
    assert.deepEqual(await Promise.all([refresh, repeated]), [!offline || stale, !offline || stale]);
    assert.equal(requests, 1);
    const cleared = offline && !stale && (!before.source || before.source === 'twitch');
    assert.deepEqual(session.songs, before.songs);
    assert.deepEqual([...ctx.playState.playedEntryIds], ['recorded-row']);
    assert.equal(ctx.playState.lastPlayedEntryId, 'recorded-row');
    assert.equal(session.active, !cleared);
    assert.equal(session.source, cleared ? null : before.source);
    assert.deepEqual(actions, cleared ? ['setlist', 'broadcast', 'persist'] : []);
  }
});

test('player-mode middleware rejects live row edits only for mobile and keeps shared controls operational', () => {
  const choose = randomFor(0xd6e44daf);
  const module = { exports: {} };
  runInNewContext(read('server/routes/handlers/player-mode'), {
    module, require: () => ({ createLogger: () => ({ info: noop, warn: noop }) }),
  });
  const register = module.exports.registerPlayerModeHandlers || module.exports;
  assert.equal(typeof register, 'function');
  const blocked = new Set(['playlist:remove-row', 'playlist:import', 'offset:set', 'session:reset']);
  const common = new Set(['play:next', 'pitch:change', 'play:seek']);
  const safe = ['emergency:hide', 'lyric-settings:update', 'setlist:get'];
  const testEvents = [...blocked, ...common, ...safe, 'play:toggle'];
  for (const role of ['controller', 'remote', 'prompter']) {
    const socket = { clientType: role, on: noop };
    let middleware, active = false;
    const reminders = [];
    socket.use = (next) => { middleware = next; };
    socket.emit = (...args) => reminders.push(plain(args));
    register({}, socket, { getPlayerMode: () => ({ isActive: () => active }) });
    for (let i = 0; i < 140; i += 1) {
      active = choose(2) === 1;
      const event = testEvents[choose(testEvents.length)];
      const args = event === 'play:toggle' ? [choose(2) === 1] : [{ entryId: 'row-' + choose(100) }];
      let dispatches = 0, ack;
      reminders.length = 0;
      middleware([event, ...args, (reply) => { ack = plain(reply); }], () => { dispatches += 1; });
      const stop = active && (common.has(event) || (role === 'remote' && blocked.has(event)) || (event === 'play:toggle' && args[0]));
      assert.equal(dispatches, stop ? 0 : 1);
      assert.deepEqual(ack, stop ? { ok: false, code: 'PLAYER_MODE_ACTIVE' } : undefined);
      assert.deepEqual(reminders, stop && role === 'remote' ? [['player:mode', { mode: 'player' }]] : []);
    }
  }
});

test('saved template appearances migrate legacy snapshots once and preserve newer edits in every preset layer', () => {
  const choose = randomFor(0xadab826b);
  const legacyPaint = {
    pulse: { fontWeight: 700 }, facet: { fontWeight: 700 }, aura: { fontWeight: 700 },
    drift: { fontWeight: 400 }, ktv: { fontWeight: 900 },
    lightboard: { fontWeight: 400, paddingX: 0, paddingY: 48, maxWidth: 94 },
    typewriter: { fontWeight: 600, paddingY: 48, maxWidth: 100 },
    mirror: { paddingX: 0, paddingY: 0, maxWidth: 100 },
    jizura: { paddingX: 0, paddingY: 0, maxWidth: 100 },
    columnflow: { maxWidth: 100 }, particle: { maxWidth: 100 }, classic: {},
  };
  const lockedPadding = new Set(['pulse', 'facet', 'aura', 'drift', 'mirror']);
  const verify = ({ input, restored, old }) => {
    const expected = { ...input, appearanceVersion: 1 };
    if (lockedPadding.has(input.template)) {
      expected.paddingX = input.template === 'mirror' ? 0 : 60;
      expected.paddingY = input.template === 'mirror' ? 0 : 48;
    }
    if (input.template === 'lightboard') expected.paddingX = 0;
    if (old) Object.assign(expected, legacyPaint[input.template]);
    for (const [key, value] of Object.entries(expected)) assert.equal(restored[key], value, input.template + ' ' + key);
  };
  const names = Object.keys(legacyPaint);
  for (let trial = 0; trial < 48; trial += 1) {
    const name = names[trial % names.length];
    const old = trial < names.length * 2;
    const versions = [old, !old, old];
    const layers = versions.map((isOld) => ({
      template: name, fontWeight: 100 + choose(700), maxWidth: 50 + choose(30),
      paddingX: 70 + choose(100), paddingY: 62 + choose(120),
      color: '#' + choose(0x1000000).toString(16).padStart(6, '0'),
      ...(isOld ? {} : { appearanceVersion: 1 }),
    }));
    const f = loadState(undefined, { savedState: stateFile({
      lyricSettings: { ...layers[0], lyricTemplateSettings: { [name]: layers[1] },
        lyricPresets: [{ name: 'custom', settings: layers[2] }] },
    }) });
    const settings = f.state.getPublicState().lyricSettings;
    const restored = [settings, settings.lyricTemplateSettings[name], settings.lyricPresets[0].settings];
    versions.forEach((isOld, i) => verify({ input: layers[i], restored: restored[i], old: isOld }));
    f.state.persistState();
    const again = loadState(undefined, { savedState: f.persistedSnapshot() });
    assert.deepEqual(plain(again.state.getPublicState().lyricSettings), plain(settings));
  }
});

test('supported watch, live, embed, and mobile links pass panel and server validation together', () => {
  const choose = randomFor(0xc03a9457);
  const { parseYouTubeUrl } = require('../server/utils/youtube-url');
  const panel = { SharedUtils: { escapeHtml: String }, I18n: { t: (key) => key }, URL };
  panel.window = panel;
  const validator = runInNewContext(read('public/js/error-handler') + '\nErrorHandler;', panel);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const hosts = ['www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube.com'];
  const trailing = ['', '。', '！', '）', '!?'];
  const formats = [
    (id, host) => host + '/watch?si=shared&v=' + id,
    (id, host) => host + '/live/' + id + '?si=shared',
    (id, host) => host + '/shorts/' + id + '?si=shared',
    (id, host) => host + '/embed/' + id,
    (id) => 'youtu.be/' + id + '?si=shared',
  ];
  for (let trial = 0; trial < 180; trial += 1) {
    const id = Array.from({ length: 11 }, () => alphabet[choose(alphabet.length)]).join('');
    const host = hosts[choose(hosts.length)];
    const protocol = ['', 'http://', 'https://'][choose(3)];
    const expected = protocol + formats[trial % formats.length](id, host);
    const paste = ' ' + expected + trailing[choose(trailing.length)] + ' ';
    assert.deepEqual(plain(validator.validateYouTubeUrl(paste)), { valid: true, url: expected });
    assert.equal(parseYouTubeUrl(paste)?.videoId, id);
    const incomplete = protocol + host + '/live/';
    assert.equal(validator.validateYouTubeUrl(incomplete).valid, false);
    assert.equal(parseYouTubeUrl(incomplete)?.videoId, null);
  }
});

test('half-width and extended kana participate in the same Japanese threshold in panel, OBS, prompter and server', async () => {
  const choose = randomFor(0x3f50f891);
  const OpenCC = require('opencc-js');
  const { isJapaneseSong } = require('../server/utils/japanese-song');
  const panel = { OpenCC, document: { getElementById: () => null, querySelector: () => null } };
  panel.window = panel;
  runInNewContext(read('public/js/app-shared'), panel);
  const conversion = panel.AppShared.lyricS2T;
  await conversion.ensure();
  const karaoke = { OpenCC, parsedLyrics: [] };
  runInNewContext(section(read('public/js/karaoke'), '  let s2tEnabled = true;', '  function setTraditional(')
    + '\nthis.convert = s2tLine;', karaoke);

  const source = read('public/js/prompter');
  const callbacks = new Map(), dom = { lyrics: {} };
  const prompter = {
    OpenCC, dom, parsedLines: [], activeLineIndex: -1, currentTrackId: 'fixture', lineNoteEditor: null, xieyinEditor: null,
    t: (key) => key, escapeHtml: (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    appearance: { showRomaji: true, showXieyin: true, showFurigana: true, showTranslation: true },
    matchLineNotes: () => ({ byIndex: new Map(), orphans: [] }), renderNotesPanel: noop, lineNoteHtml: () => '',
    updateLyricsHighlight: noop, SocketClient: { on: (name, listener) => callbacks.set(name, listener) },
  };
  runInNewContext([
    section(source, '  let s2tEnabled = true;', '  const dom = {'),
    section(source, '  function renderLyricsSkeleton()', '  function updateLyricsHighlight('),
    section(source, "  SocketClient.on('lyric-settings:update'", "  SocketClient.on('offset:update'"),
    '\nthis.render = renderLyricsSkeleton;',
  ].join('\n'), prompter);
  const kanaTexts = ['カタカナ', 'ｶﾀｶﾅ', 'ㇰㇱ', 'かえった'];
  const updateSettings = callbacks.get('lyric-settings:update');
  for (let trial = 0; trial < 108; trial += 1) {
    const kanaCount = 1 + choose(6);
    const hanCount = kanaCount * 2 + (trial % 3) - 1;
    const expectedJapanese = hanCount <= kanaCount * 2;
    const type = kanaTexts[trial % kanaTexts.length];
    const han = '学校';
    const chinese = '學校';
    const reading = 'がっこう';
    const lines = [
      { text: han, time: 1000, furigana: [{ text: han, reading }], phonetic: 'gakkou', xieyin: '学校讀音', translation: '学校翻译' },
      ...Array.from({ length: hanCount - 1 }, () => ({ text: '声' })),
      ...Array.from({ length: kanaCount }, () => ({ text: type })),
    ];
    for (let i = 0; i < 1 + choose(12); i += 1) lines.splice(1 + choose(lines.length), 0, { text: 'English 123' });
    assert.equal(isJapaneseSong(lines), expectedJapanese, type + ' ' + kanaCount + '/' + (kanaCount + hanCount));
    const expectedText = expectedJapanese ? han : chinese;
    assert.equal(conversion.convert(han, han, lines), expectedText);
    karaoke.parsedLyrics = lines;
    assert.equal(karaoke.convert(han, han), expectedText);
    assert.equal(karaoke.convert(type, type), type);

    prompter.parsedLines = lines;
    const first = () => dom.lyrics.innerHTML.split('<div class="pt-line" data-index="1">')[0];
    updateSettings({ convertTraditional: false });
    prompter.render();
    assert.ok(first().includes('<ruby>' + han + '<rt>' + reading + '</rt></ruby>'));
    assert.ok(first().includes('学校翻译'));
    updateSettings({ convertTraditional: true });
    assert.ok(first().includes(expectedJapanese ? '<ruby>' + han + '<rt>' + reading + '</rt></ruby>' : chinese));
    assert.equal(first().includes('<ruby>'), expectedJapanese);
    assert.ok(first().includes('gakkou') && first().includes('学校讀音') && first().includes('學校翻譯'));
  }
});

test('quitting after an overlay stop error still shuts down only an owned Electron server', async () => {
  const choose = randomFor(0x5fa7de1a);
  const source = read('electron/shell');
  const code = [
    section(source, '  let isQuitting = false;', '  const { createVocalHost'),
    section(source, '  async function shutdownOwnedServer()', '  // 見 settleSessionMarkerSync'),
    section(source, '  function logShutdownStepError(', '  function showStartupError('),
    section(source, "    app.on('before-quit'", '    try {\n      await app.whenReady()'),
    '\nthis.closeShell = shutdown;',
  ].join('\n');
  for (let run = 0; run < 112; run += 1) {
    const trace = [], warnings = [];
    const owned = run % 2 === 0;
    const spoutError = choose(2), gpuError = choose(2), force = choose(2);
    const normalQuit = run % 3 !== 0;
    const stageOn = normalQuit && run % 7 === 0;
    const synchronousQuit = normalQuit && !owned && !stageOn && run % 5 === 0;
    const beginAsyncCleanup = normalQuit && !synchronousQuit;
    const mixing = !synchronousQuit && run % 4 < 2, vocalError = mixing && run % 8 < 2;
    const shutdownTimeoutMs = 1000 + choose(9000);
    const id = 100 + choose(30000);
    const child = { pid: id,
      postMessage: (packet) => trace.push(['message', packet.type]),
      kill() { trace.push(['kill', this.pid]); this.pid = null; },
    };
    let beforeQuit, finish, beginWait, releaseWait;
    const exited = new Promise((resolve) => { finish = resolve; });
    const waiting = new Promise((resolve) => { beginWait = resolve; });
    const canFinish = new Promise((resolve) => { releaseWait = resolve; });
    let stageActive = stageOn;
    const env = {
      quitAuthorized: true,
      liveStage: stageOn ? { state: () => ({ active: stageActive }), async close() { trace.push(['stage']); stageActive = false; } } : null,
      ownsServer: owned, serverProcess: child, spoutDisplayOutput: synchronousQuit ? null : {}, spoutBackOutput: null, webgpuEngineWindow: synchronousQuit ? null : {},
      SHUTDOWN_MESSAGE: 'elitesand:shutdown', shutdownTimeoutMs, delay: noop,
      vocalHost: {
        active: () => mixing,
        async close() { trace.push(['vocal']); if (vocalError) throw new Error('vocal failure'); },
      },
      async waitForExit(pid, timeout) {
        trace.push(['wait', pid.pid, timeout]);
        if (beginAsyncCleanup) { beginWait(); await canFinish; }
        if (!force) pid.pid = null;
      },
      async stopSpoutDisplayOutput() { trace.push(['spout']); if (spoutError) throw new Error('spout failure'); },
      async stopWebgpuEngineWindow() { trace.push(['gpu']); if (gpuError) throw new Error('gpu failure'); },
      stopPowerSaveBlocker: noop, globalHotkeys: null,
      closeStartupUpdateProgressWindow: noop, startupUpdateRequester: null, manualUpdateRequester: null,
      console: { error: (_label, details) => warnings.push(details) },
      app: { on: (name, listener) => { assert.equal(name, 'before-quit'); beforeQuit = listener; },
        exit(status) { trace.push(['exit', status]); finish(); } },
    };
    runInNewContext(code, env);
    const quit = () => {
      let prevented = false;
      beforeQuit({ preventDefault() { prevented = true; } });
      return prevented;
    };
    if (normalQuit) {
      assert.equal(quit(), beginAsyncCleanup);
      assert.equal(quit(), beginAsyncCleanup, 'a second Quit must wait for pending cleanup');
      if (beginAsyncCleanup && owned) {
        await waiting;
        assert.equal(quit(), true, 'a later Quit must still wait for the owned server');
        assert.ok(!trace.some(([step]) => step === 'exit'));
        releaseWait();
      }
      if (beginAsyncCleanup) await exited;
      assert.equal(quit(), false, 'finished cleanup must not block a later native Quit');
    } else {
      await env.closeShell();
    }
    assert.deepEqual(trace, synchronousQuit ? [] : [...(stageOn ? [['stage']] : []), ...(mixing ? [['vocal']] : []), ['spout'], ['gpu'],
      ...(owned ? [['message', 'elitesand:shutdown'], ['wait', id, shutdownTimeoutMs], ...(force ? [['kill', id]] : [])] : []),
      ...(beginAsyncCleanup ? [['exit', 0]] : []),
    ]);
    assert.deepEqual(warnings, synchronousQuit ? [] : [...(vocalError ? ['vocal failure'] : []), ...(spoutError ? ['spout failure'] : []), ...(gpuError ? ['gpu failure'] : [])]);
    assert.equal(env.serverProcess, owned ? null : child);
    if (!owned) assert.equal(child.pid, id);
  }
});

test('practice cancels a pending A point only while applicable and returns localized mic guidance', () => {
  const choose = randomFor(0x8a1fb8c4);
  const source = read('public/js/app-practice');
  const code = [
    section(source, '  let loopStart = null;', '  // 下一段：歌詞句'),
    section(source, "    ui.loop.addEventListener('click', onLoopClick);", '    setInterval(() => {'),
    section(source, '  function detectorFailure(', '  async function setSource('),
    '\nthis.micFailure = detectorFailure;',
  ].join('\n');
  for (let run = 0; run < 132; run += 1) {
    const actions = [], ui = { loop: node(), loopCancel: node(), nextSection: node() };
    let active = true, now = choose(1400) / 2, looping = false, keydown;
    const input = {
      ui, snapshot: null, guideState: { status: 'ready' }, currentClock: () => ({ t: now }),
      t: (key) => key, toast: (key) => actions.push(['toast', key]),
      feedback: {
        isLooping: () => looping,
        stopLoop() { looping = false; actions.push(['stop']); },
        loopRange(a, b) { looping = true; actions.push(['set', a, b]); return true; },
      },
      document: { addEventListener: (_name, fn) => { keydown = fn; }, querySelector: () => active ? {} : null },
    };
    runInNewContext(code, input);
    const key = (name) => {
      let prevented = false;
      keydown({ key: name, preventDefault() { prevented = true; } });
      return prevented;
    };
    ui.loop.click();
    assert.equal(ui.loop.textContent, 'practice.loop.setB');
    assert.equal(ui.loopCancel.hidden, false);
    active = false;
    assert.equal(key('Escape'), false);
    assert.equal(ui.loopCancel.hidden, false);
    active = true;
    assert.equal(key('ArrowLeft'), false);
    if (run % 2) ui.loopCancel.click();
    else assert.equal(key('Escape'), true);
    assert.equal(key('Escape'), false);
    assert.equal(ui.loop.textContent, 'practice.loop.start');
    assert.equal(ui.loopCancel.hidden, true);
    assert.deepEqual(actions, []);
    ui.loop.click();
    const a = now;
    now += 0.5 + choose(100) / 5;
    ui.loop.click();
    assert.equal(ui.loopCancel.hidden, true);
    assert.equal(ui.loop.textContent, 'practice.loop.stop');
    assert.equal(key('Escape'), false);
    assert.deepEqual(actions, [['set', a, now]]);
    ui.loop.click();
    assert.deepEqual(actions.at(-1), ['stop']);

    const errors = [
      ['NotAllowedError', 'micDenied'], ['SecurityError', 'micDenied'], ['NotFoundError', 'micNotFound'],
      ['NotReadableError', 'micOpenFailed'], ['AbortError', 'micOpenFailed'], ['UnknownRawDeviceError', 'micInputFailed'],
    ];
    const [name, label] = errors[run % errors.length];
    const mode = run % 7 === 0 ? 'demo' : 'mic';
    const reason = input.micFailure({ name, message: 'Raw hardware detail ' + choose(10000) }, mode);
    assert.equal(reason.key, 'practice.' + (mode === 'demo' ? 'demoInputFailed' : label));
    assert.ok(!JSON.stringify(reason).includes('Raw hardware'));
  }
});

test('startup purges only auto-managed instrumental placeholders across generated library order', async () => {
  const choose = randomFor(0x5fa7de1a);
  const { recleanLibrary } = require('../server/services/lyrics-reclean');
  const { LyricsEngine } = require('../server/services/lyrics-engine');
  const parse = (lyrics, type) => LyricsEngine.parseByType(lyrics, type);
  const isPlaceholder = (lyrics, type) => LyricsEngine.isNoLyricsPlaceholder(lyrics, type);
  for (let trial = 0; trial < 39; trial += 1) {
    const entries = [];
    const locked = new Set(), summaryLocks = new Set(), expected = new Set();
    for (let i = 0; i < 9 + choose(15); i += 1) {
      const id = trial + 'song-' + i;
      const shape = choose(7);
      const second = String(4 + choose(55)).padStart(2, '0');
      const raw = '[00:00.00]作词：无\n[00:' + second + '.00]此歌曲为没有填词的纯音乐，请您欣赏';
      const entry = { id, lyrics: raw, lyricsType: 'lrc', parsedLyrics: [] };
      if (shape === 0) locked.add(id);
      if (shape === 1) summaryLocks.add(id);
      if (shape === 2) entry.manualLyrics = { lyrics: 'my edit' };
      if (shape === 3) entry.lyricsEdited = true;
      if (shape === 4) entry.parsedLyrics = [{ time: 2500, text: '我自己加的一句' }];
      if (shape === 5) entry.lyrics += '\n[01:18.00]河畔晚風正經過我的窗前';
      if (shape === 6) expected.add(id);
      entries.splice(choose(entries.length + 1), 0, entry);
    }
    const originals = new Map(entries.map((row) => [row.id, plain(row)]));
    const cleared = [];
    const libraryStore = {
      getLibrary: () => entries.map(({ id }) => ({ id, lyricsLocked: summaryLocks.has(id) })),
      getEntry: (id) => entries.find((row) => row.id === id),
      isLyricsLocked: (entry) => locked.has(entry.id),
      updateMeta: (id, patch) => Object.assign(entries.find((row) => row.id === id), patch),
    };
    const input = { libraryStore, parse, isPlaceholder, onCleared: (id) => cleared.push(id) };
    assert.deepEqual(new Set(await recleanLibrary(input)), expected);
    assert.deepEqual(new Set(cleared), expected);
    for (const row of entries) {
      if (expected.has(row.id)) assert.deepEqual(row, { id: row.id, lyrics: '', lyricsType: 'lrc', parsedLyrics: [] });
      else assert.deepEqual(row, originals.get(row.id));
    }
    assert.deepEqual(await recleanLibrary(input), []);
  }
});

test('the prompter handles alternate readings and offset-aware lyric seeks independently', () => {
  const choose = randomFor(0x79aa9591);
  const source = read('public/js/prompter');
  const script = [
    section(source, '  function updateLyricsDisplayOptions(', '  applyAppearance();'),
    section(source, "  dom.setRomaji.addEventListener('change'", "  dom.setReset.addEventListener"),
    section(source, '  function renderLyricsSkeleton()', '  function updateLyricsHighlight('),
    section(source, "  dom.lyrics.addEventListener('click', (e)", '  // 播放中才需要輪詢'),
  ].join('\n');
  for (let i = 0; i < 92; i += 1) {
    const time = 1000 + choose(100000), offset = choose(180000) - 30000;
    const parsedLines = [{ time, text: '下一句', phonetic: 'xià yí jù', xieyin: '夏一聚' }];
    const trackId = i % 3 ? 'song-' + i : null;
    const events = [], progress = [], saved = [], notes = [];
    const dom = { lyrics: node(), setRomaji: node(), setXieyin: node(), setFurigana: node() };
    const env = {
      dom, parsedLines, currentTrackId: trackId, currentEntryId: 'target-row', currentOffsetMs: offset, syncTimeMs: 0, lastSyncTimestamp: 0, isScrubbing: true,
      activeLineIndex: 0, appearance: {}, lineNoteEditor: null, xieyinEditor: null, performance: { now: () => 1090 },
      SocketClient: { send: (...args) => events.push(plain(args)) }, setProgressDisplay: (value) => progress.push(value),
      t: String, escapeHtml: String, isJapaneseSong: () => false, KANA_RE: /[\u3040-\u30ff]/, s2t: String,
      renderNotesPanel: noop, lineNoteHtml: () => '', matchLineNotes: () => ({ byIndex: new Map(), orphans: [] }),
      beginLineNoteEdit: (line) => notes.push(line), beginXieyinEdit: (line) => notes.push(line), updateLyricsHighlight: noop,
      saveAppearance: (appearance) => saved.push(plain(appearance)),
    };
    runInNewContext(script, env);
    const romaji = i % 2 === 0, xieyin = i % 4 < 2;
    dom.setRomaji.checked = romaji;
    dom.setXieyin.checked = xieyin;
    dom.setXieyin.change();
    dom.setRomaji.change();
    assert.equal(dom.lyrics.innerHTML.includes('xià yí jù'), romaji);
    assert.equal(dom.lyrics.innerHTML.includes('夏一聚'), xieyin);
    assert.deepEqual(saved.at(-1), { showXieyin: xieyin, showRomaji: romaji });
    const line = { dataset: { index: '0' } };
    const editing = node();
    dom.lyrics.click({ target: { closest: (selector) => selector === '.pt-line-xieyin' ? editing : line && selector === '.pt-line' ? line : null } });
    assert.deepEqual(notes, [editing]);
    assert.deepEqual(events, []);
    dom.lyrics.click({ target: { closest: (selector) => selector === '.pt-line' ? line : null } });
    const target = Math.max(0, time - offset) / 1000;
    assert.deepEqual(events, [['play:seek', trackId ? { time: target, trackId, entryId: 'target-row' } : target]]);
    assert.deepEqual(progress, [target]);
    assert.equal(env.syncTimeMs, target * 1000);
    assert.equal(env.lastSyncTimestamp, 1090);
    assert.equal(env.isScrubbing, false);
  }
});

test('mobile appearance changes preserve desktop preset additions, replacements and deliberate deletions', () => {
  const source = read('server/routes/handlers/lyrics');
  const handler = section(source, "  socket.on('lyric-settings:update'", '  // ─── 手動歌詞覆蓋');
  const presets = section(source, 'function sanitizeLyricPresets(', '/**');
  const { sanitizeJsonObject } = require('../server/utils/track-schema');
  const { sanitizeLyricPosition, TEMPLATE_IDS: LYRIC_TEMPLATES } = require('../public/js/lyric-template-defaults');
  const { isTemplateOff, resolveTemplateId } = require('../server/utils/seasonal-templates');
  const f = loadState(), updates = [];
  const write = clientType => {
    let apply;
    runInNewContext(presets + handler, {
      playState: f.state.playState, socket: { clientType, on: (_name, fn) => { apply = fn; } },
      sanitizeJsonObject, sanitizeLyricPosition, LYRIC_TEMPLATES, isTemplateOff, resolveTemplateId,
      sanitizeLyricTemplateSettings: noop, sanitizeParticleSettings: noop,
      customTemplateStore: () => ({ sanitizeLyricSettings: noop, finalizeLyricSettings: noop }),
      io: { emit: (name, value) => updates.push([name, plain(value)]) }, persistState: f.state.persistState,
    });
    return apply;
  };
  const desktop = write('controller'), mobile = write('remote');
  const a = { id: 'a', name: 'A', settings: { template: 'classic', fontSize: 56 } };
  const b = { id: 'b', name: 'B', settings: { template: 'pulse', fontSize: 65 } };
  const previous = { ...a, settings: { ...a.settings, fontSize: 46 } };
  for (const [current, stale] of [[[a, b], [a]], [[a], [previous]], [[a], [a, b]], [[], [a]], [[b], []]]) {
    desktop({ template: 'classic', lyricPresets: current });
    const saved = plain(f.persistedSnapshot().lyricSettings.lyricPresets);
    assert.deepEqual(saved.map(p => [p.id, p.settings.fontSize]), current.map(p => [p.id, p.settings.fontSize]));
    mobile({ template: 'pulse', lyricPosition: 'left', lyricPresets: stale });
    const [event, sent] = updates.at(-1);
    assert.equal(event, 'lyric-settings:update');
    assert.equal(sent.template, 'pulse');
    assert.equal(sent.lyricPosition, 'left');
    assert.deepEqual(sent.lyricPresets, saved);
    assert.deepEqual(plain(f.persistedSnapshot().lyricSettings.lyricPresets), saved);
  }
});

test('mobile selection sends the appearance without writing the preset list back', () => {
  const controller = section(read('public/js/controller'), '  const { TEMPLATE_IDS, templateDefaults, normalizeAnchor }', '  // ═══');
  const button = dataset => ({ dataset, classList: { toggle: noop }, addEventListener(event, fn) { this[event] = fn; } });
  const position = button({ position: 'left' }), template = button({ template: 'pulse' }), apply = button({});
  const selected = { value: 'a', appendChild: noop };
  const sent = [];
  const presets = [{ id: 'a', name: 'First', settings: { template: 'classic', fontSize: 73 } }];
  const env = {
    lyricSettings: { template: 'classic', lyricPresets: presets },
    LyricTemplateDefaults: require('../public/js/lyric-template-defaults'),
    dom: { lyricPreset: selected, lyricPresetApply: apply },
    document: {
      getElementById: () => null, createElement: () => ({}),
      querySelectorAll: selector => ({ '.ctrl-template-btn': [template], '.ctrl-position-btn': [position] }[selector] || []),
    },
    t: key => key, showToast: noop, SocketClient: { send: (event, packet) => sent.push([event, packet]) },
  };
  runInNewContext(controller, env);
  position.click(); template.click(); apply.click();
  assert.equal(sent.length, 3);
  assert.equal(sent[0][1].lyricPosition, 'left');
  assert.equal(sent[1][1].template, 'pulse');
  assert.equal(sent[2][1].fontSize, 73);
  for (const [event, packet] of sent) {
    assert.equal(event, 'lyric-settings:update');
    assert.equal(Object.hasOwn(packet, 'lyricPresets'), false);
    assert.ok(packet.lyricTemplateSettings);
  }
  assert.deepEqual(plain(env.lyricSettings.lyricPresets), presets);
});

test('an explicit font clear survives repeated partial settings writes and OBS wire publication', () => {
  const choose = randomFor(0x63296978);
  const { sanitizeJsonObject } = require('../server/utils/track-schema');
  const { sanitizeLyricPosition, TEMPLATE_IDS: LYRIC_TEMPLATES } = require('../public/js/lyric-template-defaults');
  const { isTemplateOff, resolveTemplateId } = require('../server/utils/seasonal-templates');
  const source = read('server/routes/handlers/lyrics');
  const handler = section(source, "  socket.on('lyric-settings:update'", '  // ─── 手動歌詞覆蓋');
  for (let trial = 0; trial < 84; trial += 1) {
    const f = loadState();
    const state = f.state.playState;
    const updates = [];
    let apply;
    runInNewContext(handler, {
      playState: state, socket: { on: (_name, fn) => { apply = fn; } },
      sanitizeJsonObject, sanitizeLyricPosition, LYRIC_TEMPLATES, isTemplateOff, resolveTemplateId,
      sanitizeLyricPresets: noop, sanitizeLyricTemplateSettings: noop, sanitizeParticleSettings: noop,
      customTemplateStore: () => ({ sanitizeLyricSettings: noop, finalizeLyricSettings: noop }),
      io: { emit: (name, packet) => updates.push([name, plain(packet)]) }, persistState: f.state.persistState,
    });
    const keys = ['fontAssetId', 'fontFamilyLatinAssetId'];
    const id = () => 'Fixture-font_' + choose(10000000).toString().padStart(7, '0');
    const expected = {};
    for (let turn = 0; turn < 18; turn += 1) {
      const key = keys[choose(2)], mode = turn % 6, value = id();
      const patch = { color: '#' + choose(0x1000000).toString(16).padStart(6, '0') };
      if (mode === 0 || mode === 1) { patch[key] = value; expected[key] = value; }
      if (mode === 2 || mode === 3) { patch[key] = mode === 2 ? null : ''; expected[key] = ''; }
      if (mode === 4) patch[key] = 'invalid font';
      apply(patch);
      assert.equal(updates.length, turn + 1);
      const [event, emitted] = updates.at(-1);
      assert.equal(event, 'lyric-settings:update');
      assert.equal(emitted.color, patch.color);
      const stored = f.persistedSnapshot().lyricSettings;
      for (const fontKey of keys) {
        assert.equal(emitted[fontKey], expected[fontKey]);
        assert.equal(stored[fontKey], expected[fontKey]);
      }
    }
  }
});

test('the AI component installer closes before WebGPU warmup and releases retries on unsuccessful runs', async () => {
  const choose = randomFor(0x795fccae);
  const source = read('public/js/ai-separation-client');
  const script = [
    section(source, '    let cancellation = null;', '    const onCancel ='),
    section(source, '  function publishInstallStatus(', '  async function watchInstallStatus('),
    'installSubscribers.add(render); this.step = refreshInstallStatus;',
  ].join('\n');
  const modes = ['ready', 'cancelled', 'incomplete', 'error', 'downloading', 'network'];
  for (let trial = 0; trial < 96; trial += 1) {
    const mode = modes[trial % modes.length];
    const id = 1 + choose(9999), percent = choose(80);
    const observed = [];
    let complete, reject, calls = 0;
    const env = {
      installStatus: { active: true, stage: 'downloading' },
      statusRequest: null, installRequest: null, installModal: {}, installSubscribers: new Set(),
      currentStatus: null, cancelArmed: false, cancelPending: false, cancelTimer: null,
      failedAttempt: false, requestError: '', renderInstallNotice: noop,
      modal: { hidden: false }, resolveModal: (value) => observed.push(['resolved', value]),
      noticeButton: null, background: {}, cancel: {}, progress: {}, liveWarning: null,
      confirm: { disabled: true }, stageEl: {}, percentEl: {}, fill: { style: { setProperty: noop } },
      clearTimeout: noop, t: (key) => key, window: {},
      installErrorText: () => 'component failure', installToast: noop,
      installPercent: (status) => status.overallPercent, installStageText: (status) => status.stage,
      sessionStorage: { getItem: () => null, setItem: noop },
      async enableWebgpuFallback() {
        await Promise.resolve();
        observed.push(['warming', env.modal.hidden]);
        return new Promise(() => {});
      },
      getBundleStatus() { calls += 1; return new Promise((yes, no) => { complete = yes; reject = no; }); },
    };
    runInNewContext(script, env);
    const initial = env.step();
    assert.equal(env.step(), initial);
    assert.equal(env.step(), initial);
    assert.equal(calls, 1);
    if (mode === 'network') reject(new Error('network'));
    else complete({
      active: mode === 'downloading',
      available: mode === 'ready',
      stage: mode === 'ready' || mode === 'incomplete' ? 'done' : mode,
      overallPercent: mode === 'ready' || mode === 'incomplete' ? 100 : percent,
      platform: 'win32', updatedAt: id, error: 'fixture',
    });
    if (mode === 'network') await assert.rejects(initial, /network/);
    else await initial;
    assert.equal(env.modal.hidden, mode === 'ready');
    assert.equal(env.statusRequest, null);
    if (mode === 'ready') {
      assert.deepEqual(observed, [['resolved', true], ['warming', true]]);
      assert.equal(env.installSubscribers.size, 0);
      assert.equal(env.installModal, null);
    } else if (['incomplete', 'error', 'cancelled'].includes(mode)) {
      assert.deepEqual(observed, []);
      assert.equal(env.confirm.disabled, false);
      assert.equal(env.confirm.textContent, 'aiInstall.retry');
      assert.equal(env.installSubscribers.size, 1);
    } else {
      assert.deepEqual(observed, []);
      assert.equal(env.confirm.disabled, true);
      const retry = env.step();
      assert.equal(calls, 2);
      complete({ active: true, stage: 'downloading', available: false, overallPercent: percent });
      await retry;
      assert.equal(env.percentEl.textContent, percent + '%');
    }
  }
});

test('跟唱：變速只影響下一段間隔，不回頭改變剛唱過的時間', () => {
  const source = read('public/js/prompter');
  const clock = section(source, '  let playlist = [];', '  function reconcileCurrentTrackIndex(');
  const event = section(source, "  SocketClient.on('speed:update'", "  SocketClient.on('playlist:update'");
  let wall = 0;
  let speed;
  const api = runInNewContext(clock + event + `
    ({
      seek(ms, playing) { syncTimeMs = ms; isPlaying = playing; lastSyncTimestamp = performance.now(); },
      scrub(ms) { scrubSeconds = ms / 1000; isScrubbing = true; },
      time: getCurrentTimeMs,
    });
  `, {
    performance: { now: () => wall },
    SocketClient: { on(name, fn) { assert.equal(name, 'speed:update'); speed = fn; } },
  });
  api.seek(850, true);
  wall += 190;
  assert.equal(api.time(), 1040);
  speed(0.5);
  assert.equal(api.time(), 1040, '切換瞬間不能退回上一句');
  wall += 120;
  assert.equal(api.time(), 1100);
  speed(1.5);
  assert.equal(api.time(), 1100, '加速時不能提前跳到下一句');
  wall += 100;
  assert.equal(api.time(), 1250);
  api.seek(1600, false);
  wall += 100;
  speed(1);
  wall += 150;
  assert.equal(api.time(), 1600, '暫停時換速度仍固定在原處');
  api.scrub(3000);
  speed(0.75);
  assert.equal(api.time(), 3000, '拖曳預覽位置由指標控制');
});

test('desktop restart only accepts the still-owned server after its health reply', async () => {
  const { EventEmitter } = require('node:events');
  const source = read('electron/shell');
  const childExitListener = section(source, "    child.on('exit', (code) => {", '\n    // 反應式 WebGPU 引擎');
  const lifecycle = [
    section(source, '  function shellText(', '  function getNativeUpdateCatalog('),
    section(source, '  async function waitForHealthyServer()', '  function mediaConfigReadHint('),
    section(source, '  async function handleUnexpectedServerExit(code)', '  function startServer()'),
    'function startServer() { const child = fakeFork(); serverProcess = child;',
    childExitListener, 'return child; }',
    'this.handleCrash = handleUnexpectedServerExit;',
  ].join('\n');
  const healthy = { state: 'healthy', payload: { status: 'ok' } };
  for (const locale of ['zh-TW', 'es-MX']) for (const kind of ['healthy', 'exited-healthy', 'unhealthy', 'declined', 'quit-healthy', 'quit-unhealthy',
    'replaced-healthy', 'replaced-unhealthy']) {
    const children = [], dialogs = [];
    let finishProbe, focused = 0, quitCalls = 0;
    const env = {
      nativeLocale: () => locale, resolveUpdateLocale: require('../electron/startup-update-i18n').resolveLocale,
      serverReady: true, isQuitting: false, serverRestartAttempted: false,
      startupExitCode: 9, serverProcess: null, serverListeningHint: null,
      performance: { now: () => 0 }, startTimeoutMs: 10, port: 1234, serverHealthKey: 'inert fixture',
      probeHealthImpl: () => new Promise((resolve) => { finishProbe = resolve; }),
      fakeFork() { const child = new EventEmitter(); children.push(child); return child; },
      dialog: { showMessageBoxSync(options) { dialogs.push(options); return kind === 'declined' ? 1 : 0; } },
      focusWindow() { focused++; }, app: { quit() { quitCalls++; } }, mediaConfigReadHint: () => null,
    };
    runInNewContext(lifecycle, env);
    const pending = env.handleCrash(9);
    const successor = kind.startsWith('replaced-') ? new EventEmitter() : null;
    if (kind === 'declined') {
      await pending;
      assert.equal(children.length, 0);
    } else {
      assert.equal(children.length, 1);
      if (kind.startsWith('quit-')) env.isQuitting = true;
      if (kind === 'exited-healthy' || kind === 'quit-healthy') children[0].emit('exit', 52);
      if (kind === 'exited-healthy') assert.equal(env.serverProcess, null);
      if (successor) Object.assign(env, { serverProcess: successor, serverReady: true, serverRestartAttempted: false });
      finishProbe(kind.endsWith('unhealthy') ? { state: 'occupied' } : healthy);
      await pending;
    }
    const succeeded = kind === 'healthy';
    const failed = kind === 'exited-healthy' || kind === 'unhealthy';
    assert.equal(env.serverReady, succeeded || !!successor, kind);
    if (successor) assert.equal(env.serverProcess, successor);
    assert.equal(focused, succeeded ? 1 : 0, kind);
    assert.equal(quitCalls, failed || kind === 'declined' ? 1 : 0, kind);
    assert.equal(dialogs.length, failed ? 2 : 1, kind);
    if (failed) assert.deepEqual(Array.from(dialogs[1].buttons), [locale === 'es-MX' ? 'Salir' : '結束']);
    if (kind === 'exited-healthy') assert.match(dialogs[1].message, /52/);
    if (succeeded) assert.equal(env.serverRestartAttempted, false);
  }
});
