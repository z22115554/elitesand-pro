const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'quick-templates.js'), 'utf8');

function fixture(slots = ['classic', 'pulse', 'classic', '']) {
  let current = 'classic';
  let locale = 'en';
  let available = ['classic', 'pulse'];
  const events = new Map();
  const created = { button: 0 };
  function element(tag) {
    if (tag === 'button') created.button++;
    let text = '';
    const classes = new Set();
    const node = {
      tag, title: '', dataset: {}, children: [], attributes: {}, parent: null,
      get lastElementChild() { return this.children.at(-1); },
      get textContent() { return text; },
      set textContent(value) {
        text = value;
        for (const child of [...this.children]) child.remove();
      },
      classList: {
        add(name) { classes.add(name); },
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
        contains(name) { return classes.has(name); },
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      getAttribute(name) { return this.attributes[name] ?? null; },
      removeAttribute(name) { if (name === 'title') this.title = ''; delete this.attributes[name]; },
      addEventListener() {},
      appendChild(child) { this.children.push(child); child.parent = this; },
      append(...nodes) { nodes.forEach(child => this.appendChild(child)); },
      remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; },
    };
    return node;
  }
  const live = element('div');
  const currentLabel = element('span');
  const cards = ['classic', 'pulse'].map(id => ({
    dataset: { template: id },
    querySelector() { return { textContent: locale + ':' + id }; },
  }));
  const window = {
    I18n: { t: key => locale + ':' + key },
    LyricTemplates: { current: () => current, available: () => available.slice() },
    addEventListener(name, callback) {
      if (!events.has(name)) events.set(name, []);
      events.get(name).push(callback);
    },
    dispatchEvent(event) { events.get(event.type)?.forEach(fn => fn(event)); },
  };
  const document = {
    getElementById(id) { return ({ 'quick-template-list': live, 'quick-template-current': currentLabel })[id] || null; },
    querySelectorAll() { return cards; }, createElement: element,
  };
  vm.runInNewContext(source, {
    document, window, localStorage: { getItem: key => key.includes('quickTemplates') ? JSON.stringify({ version: 1, slots }) : '', setItem() {} },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
  });
  return {
    live, created, currentLabel, api: window.QuickTemplates,
    change(to) { current = to; window.dispatchEvent({ type: 'lyric-template:change', detail: { template: to } }); },
    locale(to) { locale = to; window.dispatchEvent({ type: 'i18n:change' }); },
    available(to) { available = to; window.dispatchEvent({ type: 'lyric-templates:ready' }); },
  };
}

test('switching the current template updates all matching slots without replacing the focused control', () => {
  const f = fixture();
  const original = [...f.live.children];
  assert.deepEqual(original.map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'true', 'false']);
  f.change('pulse');
  assert.equal(f.live.children.length, original.length);
  assert.ok(f.live.children.every((node, index) => node === original[index]));
  assert.deepEqual(f.live.children.map(button => button.getAttribute('aria-pressed')), ['false', 'true', 'false', 'false']);
  assert.equal(f.currentLabel.textContent, 'en:pulse');
});

test('locale, availability and slot changes refresh labels and states without stale tooltips', () => {
  const f = fixture();
  f.available(['classic']);
  assert.equal(f.live.children[1].classList.contains('is-unavailable'), true);
  f.locale('ja');
  assert.equal(f.live.children[1].title, 'ja:quickTemplates.unavailableTitle');
  assert.equal(f.live.children[0].lastElementChild.textContent, 'ja:classic');
  f.available(['classic', 'pulse']);
  assert.equal(f.live.children[1].title, '');
  assert.equal(f.live.children[1].classList.contains('is-unavailable'), false);
  f.api.setSlot(1, '');
  assert.equal(f.live.children[1].classList.contains('is-empty'), true);
  assert.equal(f.live.children[1].lastElementChild.textContent, 'ja:quickTemplates.empty');
  assert.equal(f.api.addSlot(), true);
  assert.equal(f.live.children.length, 5);
  assert.equal(f.api.removeSlot(0), true);
  assert.deepEqual(f.live.children.map(button => button.dataset.slot), ['0', '1', '2', '3']);
  assert.equal(f.live.children[1].lastElementChild.textContent, 'ja:classic');
});

test('forty template changes with twenty slots allocate no replacement buttons', () => {
  const f = fixture(Array.from({ length: 20 }, (_, i) => i % 2 ? 'classic' : 'pulse'));
  assert.equal(f.created.button, 20);
  for (let i = 0; i < 40; i++) f.change(i % 2 ? 'classic' : 'pulse');
  assert.equal(f.created.button, 20);
});

function memoryFixture() {
  const events = new Map(), actions = new Map(), socketEvents = new Map(), sends = [];
  const memory = { enabled: true, base: '' }, song = {};
  const track = { id: 'song', lyricTemplate: 'classic' };
  const other = { id: 'other', lyricTemplate: 'pulse' };
  const window = {
    AppShared: { state: { playlist: [track, other] } },
    addEventListener(name, cb) { events.set(name, cb); },
  };
  vm.runInNewContext(source, {
    document: {
      getElementById: id => id === 'template-memory-song' ? song : id === 'template-memory-clear' ? { addEventListener: (event, cb) => actions.set(event, cb) } : null,
    },
    window,
    localStorage: {
      getItem: key => key.includes('templateMemory') ? JSON.stringify(memory) : null,
      setItem(key, value) { if (key.includes('templateMemory')) Object.assign(memory, JSON.parse(value)); },
    },
    SocketClient: {
      on(event, cb) { socketEvents.set(event, cb); },
      sendWithCallback(event, data, cb) { assert.equal(event, 'track-template:set'); sends.push({ ...data, cb }); },
    },
  });
  const load = (track) => events.get('track:loaded')({ detail: { track } });
  load(track);
  return {
    track, other, load, memory, song, state: window.AppShared.state,
    notify: (name, data) => (events.get(name) || socketEvents.get(name))?.(data),
    calls: () => sends.map(({ trackId, template }) => [trackId, template]),
    select: template => events.get('lyric-template:selected')({ detail: { template } }),
    reply(index, ok = true) {
      const { trackId, template, cb } = sends[index];
      cb({ ok, trackId, template });
    },
    clear: () => actions.get('click')(),
    push: (trackId, template) => socketEvents.get('track-template:update')({ trackId, template }),
  };
}

test('returning to the saved template while a newer choice is pending is not skipped', () => {
  const f = memoryFixture();
  f.select('pulse');
  f.select('classic');
  f.select('classic');
  assert.deepEqual(f.calls(), [['song', 'pulse'], ['song', 'classic']], 'send the newer choice once');
  f.reply(1);
  f.reply(0);
  assert.equal(f.track.lyricTemplate, 'classic', 'the old response must not roll back the final choice');
  f.push('song', 'facet');
  assert.equal(f.track.lyricTemplate, 'facet', 'confirmed changes from another panel still sync');
});

test('a failed save can be retried without mixing choices between songs', () => {
  const f = memoryFixture();
  f.select('pulse');
  f.reply(0, false);
  f.select('pulse');
  f.load(f.other);
  f.select('facet');
  f.reply(2);
  f.reply(1);
  assert.deepEqual(f.calls(), [['song', 'pulse'], ['song', 'pulse'], ['other', 'facet']]);
  assert.equal(f.track.lyricTemplate, 'pulse');
  assert.equal(f.other.lyricTemplate, 'facet');
});

test('clearing and immediately selecting a template ignores an older confirmation of the clear', () => {
  const f = memoryFixture();
  f.clear();
  f.select('classic');
  assert.deepEqual(f.calls(), [['song', null], ['song', 'classic']]);
  f.reply(1);
  f.reply(0);
  assert.equal(f.track.lyricTemplate, 'classic');
});

test('播畢卸載後改的是裝置預設，不回寫上一首；先前確認仍屬於原曲', () => {
  const f = memoryFixture();
  f.select('pulse');
  f.state.currentTrackIndex = -1;
  f.notify('track:unloaded');
  f.notify('track:unloaded');
  f.reply(0);
  assert.equal(f.track.lyricTemplate, 'pulse');
  assert.equal(f.song.hidden, true);
  f.select('facet');
  f.clear();
  assert.equal(f.memory.base, 'facet');
  assert.deepEqual(f.calls(), [['song', 'pulse']]);
});

test('清空時解除綁定，延後的清單更新或卸載通知不清掉新曲', () => {
  const f = memoryFixture();
  f.state.currentTrackIndex = -1;
  f.state.playlist = [];
  f.notify('playlist:update', []);
  f.select('drift');
  assert.deepEqual(f.calls(), []);
  assert.equal(f.memory.base, 'drift');

  f.state.playlist = [f.other];
  f.state.currentTrackIndex = 0;
  f.load(f.other);
  f.notify('playlist:update', []);
  f.notify('state:sync', { playlist: [], currentTrack: null });
  f.notify('track:unloaded');
  f.select('facet');
  assert.equal(f.song.hidden, false);
  assert.deepEqual(f.calls(), [['other', 'facet']]);
});

test('重連時只有確定同步為空清單才解除綁定，略過省略或矛盾的資料', () => {
  const f = memoryFixture();
  f.state.currentTrackIndex = -1;
  f.notify('state:sync', { playlist: [], currentTrack: null });
  assert.equal(f.song.hidden, false);
  f.state.playlist = [];
  f.notify('state:sync', {});
  f.notify('state:sync', { playlist: [] });
  f.notify('state:sync', { playlist: [], currentTrack: f.other });
  assert.equal(f.song.hidden, false);
  f.notify('state:sync', { playlist: [], currentTrack: null });
  assert.equal(f.song.hidden, true);
});

function reconnectMemoryFixture() {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  function slice(file, start, end) {
    const body = read(file);
    const from = body.indexOf(start);
    const to = body.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, file + ': ' + start);
    return body.slice(from, to);
  }
  const serverRow = { id: 'one', entryId: 'one#1', title: 'one', lyricTemplate: 'classic' };
  const other = { id: 'two', entryId: 'two#2', title: 'two', lyricTemplate: 'facet' };
  const sent = [], errors = [], reloads = [], fallback = [], socketEvents = new Map(), windowEvents = new Map(), timers = new Map();
  const song = { hidden: true }, songName = { textContent: '' };
  let clickClear, receive, timer = 0, persists = 0;
  const serverHandlers = new Map();
  vm.runInNewContext(slice('server/routes/handlers/playback.js', "  socket.on('track-template:set'", '  // 文字PV'), {
    socket: { on(name, handler) { serverHandlers.set(name, handler); } },
    trackTemplate: new Map([['one', 'classic'], ['two', 'facet']]),
    playState: { playlist: [serverRow, other], currentTrack: serverRow },
    io: {}, emitToControlClients: (_io, name, data) => receive(name, data),
    persistState() { persists++; }, LYRIC_TEMPLATES: ['classic', 'pulse', 'facet'],
  });
  const window = {
    addEventListener(name, handler) { windowEvents.set(name, handler); },
    LyricTemplates: { available: () => ['classic', 'pulse', 'facet'], current: () => 'classic',
      select(id, options) { fallback.push([id, options.user]); return 'ok'; } },
  };
  const context = vm.createContext({
    window, sent, errors, reloads, console: { log() {}, warn() {}, error(message, error) { throw error || new Error(message); } },
    document: { querySelectorAll: () => [],
      getElementById: (id) => ({
        'template-memory-song': song,
        'template-memory-song-name': songName,
        'template-memory-clear': { addEventListener(_name, fn) { clickClear = fn; } },
      }[id] || null) },
    localStorage: { getItem: (key) => key.includes('templateMemory') ? JSON.stringify({ enabled: true, base: 'pulse' }) : null },
    requestAnimationFrame: () => 1,
    setTimeout(fn) { timers.set(++timer, fn); return timer; },
    clearTimeout(id) { timers.delete(id); },
    io: () => ({
      on(name, handler) { socketEvents.set(name, handler); }, onAny(handler) { receive = handler; },
      emit(name, ...args) { if (name === 'track-template:set') sent.push(args); },
    }),
  });
  vm.runInContext([
    read('public/js/playlist-state.js'), 'const PlaylistState = window.PlaylistState;',
    read('public/js/socket-client.js'),
    slice('public/js/app.js', '  let playlist = [];', '  // 對外暴露當前歌曲'),
    `let loadedTrackEntryId = 'one#1', isPlaying = true, lastRecoverySignature = null;
     function playTrack(index) { reloads.push(index); }
     function seekLoadedTrack() {}
     function renderLyricsPreview() {}
     const dom = {};`,
    slice('public/js/app-playback.js', '  function restorePlaybackState(', '  function updatePlayButton('),
    `const AppShared = window.AppShared = { state: {}, restorePlaybackState, applyPitchAndSpeed() {} };
     const state = AppShared.state;
     Object.defineProperties(state, { playlist: { get: () => playlist }, currentTrackIndex: { get: () => currentTrackIndex } });`,
    slice('public/js/app.js', "  SocketClient.on('state:sync'", "  SocketClient.on('playlist:update'"),
    source,
    "SocketClient.on('operation:error', (data) => errors.push(data)); SocketClient.init('controller');",
  ].join('\n'), context);
  const connect = () => socketEvents.get('connect')();
  const sync = () => receive('state:sync', {
    playlist: [{ ...serverRow }, { ...other }], currentTrack: { ...serverRow }, currentTime: 8, currentTrackStarted: true,
  });
  const load = (row) => windowEvents.get('track:loaded')({ detail: { track: { ...row } } });
  connect();
  sync();
  load(serverRow);
  fallback.length = 0;
  return {
    song, songName, errors, fallback, reloads, serverRow, other, sent, get persists() { return persists; },
    get local() { return window.AppShared.state.playlist[0].lyricTemplate; },
    clear() { if (!song.hidden) clickClear(); },
    offline: () => socketEvents.get('disconnect')('fixture'),
    reconnect() { connect(); sync(); },
    loadOther: () => load(other),
    save: (index) => serverHandlers.get('track-template:set')(...sent[index]),
    reply: (index, result) => sent[index][1](result),
    push: (trackId, template) => receive('track-template:update', { trackId, template }),
    timeout() { [...timers.values()].forEach((fn) => fn()); },
  };
}

test('a definitely unsent clear keeps the only retry control through an ordinary same-entry reconnect', () => {
  const f = reconnectMemoryFixture();
  f.offline();
  f.clear();
  assert.deepEqual(f.fallback, [['pulse', false]], 'the immediate visible fallback is unchanged');
  assert.equal(f.sent.length, 0);
  assert.equal(f.persists, 0);
  assert.equal(f.serverRow.lyricTemplate, 'classic');
  assert.equal(f.errors.length, 1);
  assert.equal(f.errors[0].event, 'track-template:set');
  f.reconnect();
  assert.deepEqual(f.reloads, [], 'the ordinary current-entry state restore does not load again');
  assert.equal(f.local, 'classic');
  assert.equal(f.song.hidden, false, 'the same song can still reach its clear action');
  f.clear();
  f.clear();
  assert.equal(f.sent.length, 1, 'a second click does not duplicate the same pending clear');
  assert.equal(f.song.hidden, false);
  f.save(0);
  assert.equal(f.persists, 1);
  assert.equal(f.local, null);
  assert.equal(f.serverRow.lyricTemplate, null);
  assert.equal(f.song.hidden, true);
});

test('a rejection or unanswered clear leaves authority and the action intact; a later push may confirm it', () => {
  const f = reconnectMemoryFixture();
  f.clear();
  f.reply(0, { ok: false, error: 'REJECTED' });
  assert.equal(f.local, 'classic');
  assert.equal(f.song.hidden, false);
  f.clear();
  f.timeout();
  assert.equal(f.sent.length, 2);
  assert.equal(f.errors.length, 1);
  assert.equal(f.local, 'classic');
  assert.equal(f.song.hidden, false);
  f.push('one', null);
  assert.equal(f.local, null);
  assert.equal(f.song.hidden, true);
  f.reply(1, { ok: true, trackId: 'one', template: null });
  assert.equal(f.sent.length, 2, 'neither a timeout nor a push automatically retries');
});

test('the confirmed clear of the previous song does not hide the next song’s remembered template', () => {
  const f = reconnectMemoryFixture();
  f.clear();
  f.loadOther();
  f.save(0);
  assert.equal(f.serverRow.lyricTemplate, null);
  assert.equal(f.other.lyricTemplate, 'facet');
  assert.equal(f.song.hidden, false);
  assert.equal(f.songName.textContent, 'facet');
  assert.deepEqual(f.fallback, [['pulse', false], ['facet', false]]);
});
