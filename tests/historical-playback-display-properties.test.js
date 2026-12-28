'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = (name) => readFileSync(join(__dirname, '../public/js', name), 'utf8');
const shared = new vm.Script(read('shared-utils.js'), { filename: 'shared-utils.js' });
const karaoke = new vm.Script(read('karaoke.js') + '\nKaraokeEngine;', { filename: 'karaoke.js' });
const display = new vm.Script(read('display.js'), { filename: 'display.js' });
const noop = () => {};

function randomFor(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
}

function fakeNode() {
  const properties = new Map();
  const classes = new Set();
  return {
    dataset: {}, children: [], textContent: '', className: '', hidden: false,
    style: {
      setProperty: (key, val) => properties.set(key, val),
      getPropertyValue: (key) => properties.get(key) || '',
      removeProperty: (key) => properties.delete(key),
    },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
    },
    set innerHTML(_value) { this.children.length = 0; },
    getBoundingClientRect: () => ({ top: 0, width: 1280, height: 720 }),
    addEventListener: noop, setAttribute: noop,
    querySelectorAll: () => [], querySelector: () => null,
    appendChild(child) { this.children.push(child); child.parentElement = this; child.parentNode = this; },
    remove() { this.parentNode?.removeChild(this); this.parentNode = null; },
    removeChild(child) { this.children = this.children.filter((other) => other !== child); },
  };
}

function displayFixture(search = '', fontProbe = null, { width = 1280, height = 720, typewriter = false, historyMotion = false } = {}) {
  let now = 1;
  let id = 0;
  let renderedTemplate = '';
  const visible = new Map(), mounted = [], hooks = [], frames = [], fastModes = [], audioHide = [], reports = [];
  const byId = new Map(), sockets = new Map(), windowEvents = new Map(), templates = new Map();
  const animationFrames = new Map(), timeoutJobs = new Map(), historyTweens = new Map(), killedHistoryTweens = [];
  const element = (name) => {
    if (!byId.has(name)) byId.set(name, fakeNode());
    return byId.get(name);
  };
  const sandbox = vm.createContext({
    innerWidth: width, innerHeight: height, performance: { now: () => now },
    getComputedStyle: () => ({ fontSize: '60px' }),
    document: { body: fakeNode(), documentElement: fakeNode(), getElementById: element, createElement: fakeNode,
      querySelector: () => null, querySelectorAll: () => [], addEventListener: noop },
    URLSearchParams, location: { search }, console: { log: noop, warn: assert.fail },
    SocketClient: {
      init: noop, connected: () => false, send: (event, data) => reports.push([event, data]),
      on(event, fn) {
        if (!sockets.has(event)) sockets.set(event, []);
        sockets.get(event).push(fn);
      },
    },
    ElitesandFontProbe: fontProbe,
    StylePresets: { init: noop, setStyle: noop, setOverrides: noop, getParams: () => ({ animation: { lineRemove: {} } }) },
    gsap: { set: noop, from: noop, fromTo: noop,
      to(el, motion) { if (historyMotion && motion?.onComplete) historyTweens.set(el, motion.onComplete); },
      killTweensOf(el) { if (historyMotion) { historyTweens.delete(el); killedHistoryTweens.push(el); } },
    },
    LyricTemplates: { register: (template) => templates.set(template.id, template),
      has: (id) => templates.has(id), get: (id) => templates.get(id) },
    DisplayAudioViz: { attach: noop, setTrack: noop, applySettings: noop, setHidden: (hidden) => audioHide.push(hidden) },
    LyricTemplateSettings: { apply: (settings) => hooks.push(settings) },
    addEventListener: (event, fn) => windowEvents.set(event, fn),
    requestAnimationFrame(fn) { animationFrames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => animationFrames.delete(key),
    setTimeout(fn, delay) { timeoutJobs.set(++id, { fn, deadline: now + delay }); return id; },
    clearTimeout: (key) => timeoutJobs.delete(key),
  });
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  shared.runInContext(sandbox);
  const engine = karaoke.runInContext(sandbox);
  for (const name of ['base', 'verse', 'chorus', 'columnflow', 'mirror', '__back-blank']) {
    templates.set(name, {
      id: name,
      mount() { renderedTemplate = name; mounted.push(name); },
      onLyricsLoaded() { visible.set(name, ''); },
      onFrame(_time, ctx) { visible.set(name, ctx.getLyrics()[ctx.getLineIndex()]?.text ?? ''); },
      destroy() { visible.delete(name); },
    });
  }
  const update = engine.update, setFastMode = engine.setFastMode;
  engine.update = (time, source) => { frames.push(time); update(time, source); };
  engine.setFastMode = (on) => { fastModes.push(on); setFastMode(on); };
  if (typewriter) vm.runInContext(read('lyric-template-typewriter.js'), sandbox);
  display.runInContext(sandbox);
  const tick = (ms, raf = true) => {
    const target = now + ms;
    for (;;) {
      const job = [...timeoutJobs.entries()].sort((a, b) => a[1].deadline - b[1].deadline)[0];
      if (!job || job[1].deadline > target) break;
      timeoutJobs.delete(job[0]); now = job[1].deadline; job[1].fn();
    }
    now = target;
    if (raf) {
      const ready = [...animationFrames.values()];
      animationFrames.clear();
      ready.forEach((fn) => fn());
    }
  };
  const text = (node) => node.textContent + node.children.map(text).join('');
  return {
    send: (event, packet) => sockets.get(event).forEach((fn) => fn(packet)),
    tick, element, mounted, hooks, frames, fastModes, audioHide, reports, engine, body: sandbox.document.body, root: sandbox.document.documentElement,
    killedHistoryTweens,
    finishHistoryTweens() { for (const [el, finish] of [...historyTweens]) if (historyTweens.delete(el)) finish(); },
    visible: () => engine.getRequestedTemplate() === 'classic' ? text(element('lyrics-active'))
      : visible.get(renderedTemplate) || '',
  };
}

test('OBS clears prior lyrics under repeated blank-song and playback-end transitions across renderers', () => {
  const choose = randomFor(0x8e945975);
  for (const template of ['classic', 'columnflow', 'mirror']) {
    const f = displayFixture();
    f.send('lyric-settings:update', { template });
    f.engine.setFastMode(true);
    for (let i = 0; i < 24; i += 1) {
      const lyric = 'line ' + i;
      const start = 1000 + choose(5000);
      f.send('play:track', { id: 'sung-' + i, autoplay: true, parsedLyrics: [{ time: start, text: lyric }] });
      f.send('play:seek', (start + 20) / 1000);
      f.tick(20);
      assert.equal(f.visible().replaceAll('\u00a0', ' '), lyric);
      if (i % 2) f.send('play:track', { id: 'no-lyrics-' + i, autoplay: true });
      else f.send('play:stop', { reason: 'ended' });
      f.send('lyrics:romanized', { parsedLyrics: [{ time: start, text: lyric, phonetic: 'late reading' }] });
      f.tick(20);
      assert.equal(f.visible(), '');
      assert.equal(f.engine.getLyrics().length, 0);
    }
  }
});

test('standby resets the template clock even when the next frame waits for a gesture', () => {
  for (const keepTemplate of [true, false]) {
    const f = displayFixture('', null, { typewriter: true });
    const style = { template: 'typewriter' };
    const count = () => f.element('lyrics-container').children.find(n => n.id === 'typewriter-root').children.length;
    const song = id => ({ id, autoplay: false, parsedLyrics: [{ time: 4000, text: id }, { time: 9200, text: id + '2' }] });
    f.engine.setFastMode(true);
    if (keepTemplate) f.send('lyric-settings:update', style);
    f.send('play:track', song('A'));
    f.send('play:seek', 10.7);
    if (keepTemplate) assert.equal(count(), 2);
    f.send('play:track', song('B'));
    f.send('state:sync', { currentTime: 0, isPlaying: false, lyricSettings: style });
    assert.equal(count(), 0, 'B is still in its intro');
    f.send('play:seek', 5);
    assert.equal(count(), 1);
    f.send('lyrics:updated', { lyrics: '[00:04.00]revised' });
    f.send('lyric-settings:update', style);
    assert.equal(count(), 1, 'replacing the current lyrics is not a new playback');
    f.send('play:track', { ...song('B'), offset: 4500 });
    f.send('lyric-settings:update', style);
    assert.equal(count(), 1, 'replay starts at zero plus its saved offset');
    f.send('play:track', song('B'));
    f.send('lyric-settings:update', style);
    assert.equal(count(), 0, 'even a replay is a new playback');
  }
});

test('the OBS text renderer retains whole Unicode code points and draws an in-range progress scale', () => {
  const f = displayFixture();
  f.engine.setFastMode(true);
  const choose = randomFor(0x33e45024);
  const unicode = ['A', '歌', '𠮷', '🎤', '𝄞', '👩', '𣎴'];
  for (let run = 0; run < 80; run += 1) {
    const text = Array.from({ length: 3 + choose(16) }, () => unicode[choose(unicode.length)]).join('');
    const duration = 2 + choose(5000) / 10;
    const sample = (choose(Math.ceil(duration * 20)) - duration * 3) / 10;
    f.send('play:track', { id: 'song-' + run, autoplay: true, lyrics: text, lyricsType: 'txt', duration });
    f.send('lyrics:sync', { currentTime: sample, duration, seeking: true });
    f.tick(0);
    const progress = Number(f.element('obs-progress-fill').style.transform.match(/scaleX\(([^)]+)\)/)?.[1]);
    assert.ok(Math.abs(progress - Math.max(0, Math.min(1, sample / duration))) < 1e-8);
    f.send('lyrics:sync', { currentTime: 0, duration, seeking: true });
    f.send('play:seek', 0);
    assert.equal(f.visible(), text);
    const [line] = f.element('lyrics-active').children;
    assert.deepEqual(line.children[0].children.map((child) => child.textContent), Array.from(text));
    assert.equal(f.element('obs-progress-fill').style.transform, 'scaleX(0)');
  }
});

test('classic active text and readings keep each grapheme together without rewriting source timing', () => {
  const f = displayFixture();
  f.engine.setFastMode(true);
  f.engine.setRomanizationMode('full');
  const parts = ['か\u3099', '한'.normalize('NFD'), ' ', 'e\u0301', '👩🏽‍💻', '🇹🇼', '！'];
  const text = parts.join('');
  // A supplied word boundary is not necessarily a glyph boundary.
  const words = [
    { start: 0, duration: 40, text: 'か' },
    { start: 40, duration: 760, text: text.slice(1) },
  ];
  const line = { time: 1000, text, words, phonetic: 'ga\u0304', xieyin: 'か\u3099' };
  f.send('play:track', { id: 'mixed', lyricsType: 'krc', parsedLyrics: [line] });
  f.send('play:seek', 1.35);
  const [active] = f.element('lyrics-active').children;
  const [original, romaji, reading] = active.children;
  const cells = (node) => node.children.map((c) => c.textContent);
  assert.deepEqual(cells(original), parts.map((s) => s === ' ' ? '\u00a0' : s));
  assert.deepEqual(cells(romaji), ['g', 'a\u0304']);
  assert.deepEqual(cells(reading), ['か\u3099']);
  active.querySelector = (selector) => selector === '.xieyin-line' ? reading : romaji;
  f.send('lyrics:romanized', { parsedLyrics: [{ time: 1000, text, phonetic: 'o\u0308!', xieyin: 'き\u3099' }] });
  assert.deepEqual(cells(romaji), ['o\u0308', '!']);
  assert.deepEqual(cells(reading), ['き\u3099']);
  const [source] = f.engine.getLyrics();
  assert.equal(source.time, 1000);
  assert.equal(source.text, text);
  assert.deepEqual(JSON.parse(JSON.stringify(source.words)), words);
});

test('emergency hide stays scoped to the emitted OBS layers through arbitrary settings, snapshots and frames', () => {
  const choose = randomFor(0x6edff348);
  const f = displayFixture();
  f.engine.setFastMode(true);
  const track = { id: 'song', title: 'Song', autoplay: true,
    lyrics: '[00:40.000]intro ended', lyricsType: 'lrc' };
  f.send('play:track', track);
  f.send('metronome:update', true);
  let hidden = false;
  let backdrop = '1';
  for (let step = 0; step < 144; step += 1) {
    switch (choose(4)) {
      case 0: hidden = true; f.send('emergency:hide'); break;
      case 1: hidden = false; f.send('emergency:show'); break;
      case 2:
        backdrop = String(choose(101) / 100);
        f.send('lyric-settings:update', { displayBgOpacity: Number(backdrop), showProgressBar: true });
        break;
      default:
        hidden = choose(2) === 0;
        f.send('state:sync', { currentTime: 38, currentTrack: track, emergencyHide: hidden, isPlaying: true });
    }
    f.send('play:seek', 38);
    f.tick(35);
    assert.equal(f.element('display-background').style.opacity, hidden ? '0' : backdrop);
    assert.equal(f.element('lyrics-container').style.opacity, hidden ? '0' : '1');
    assert.equal(f.element('obs-progress-fill').style.opacity, hidden ? '0' : '');
    assert.equal(f.element('intro-metronome').classList.contains('metronome-visible'), !hidden);
    assert.equal(f.body.style.background, undefined);
    assert.equal(f.audioHide.at(-1) ?? false, hidden);
  }
});

test('a cold paused OBS source restores the current line once without revealing a standby or back layer', () => {
  const track = { id: 'A', lyrics: 'raw', parsedLyrics: [{ time: 0, text: 'First' }, { time: 8000, text: 'Second' }] };
  for (const template of ['classic', 'columnflow']) {
    for (const event of ['state:recovery', 'state:sync']) {
      const f = displayFixture();
      const state = { currentTrack: track, currentTime: 12, isPlaying: false, lyricSettings: { template } };
      f.send(event, state);
      assert.equal(f.visible(), 'Second', template + ' ' + event);
      const line = f.element('lyrics-active').children[0];
      f.send('state:sync', state);
      f.tick(250);
      assert.equal(f.element('lyrics-active').children[0], line, 'ordinary sync does not restart entrance');
      const standby = displayFixture();
      standby.send(event, { ...state, currentTime: 0 });
      assert.equal(standby.visible(), '');
    }
  }
  const parsed = displayFixture();
  parsed.send('state:recovery', { currentTrack: { ...track, hasLyrics: true, lyrics: null }, currentTime: 12, isPlaying: false });
  assert.equal(parsed.visible(), 'Second');
  const back = displayFixture('?layer=back');
  back.send('state:recovery', { currentTrack: track, currentTime: 12, isPlaying: false });
  assert.equal(back.visible(), '');
});

test('paused OBS follows explicit offset corrections on either side of a line boundary, including a 200 ms rewind', () => {
  for (const template of ['classic', 'columnflow']) {
    const f = displayFixture();
    f.engine.setFastMode(true);
    f.send('lyric-settings:update', { template });
    f.send('play:track', { id: 'one', autoplay: false, lyrics: 'raw',
      parsedLyrics: [{ time: 0, text: 'Before' }, { time: 16000, text: 'After' }] });
    f.send('offset:update', { trackId: 'one', offset: 100 });
    assert.equal(f.visible(), '', 'standby must stay empty');
    f.send('play:seek', 12);
    assert.equal(f.visible(), 'Before');
    f.send('offset:update', { trackId: 'one', offset: 4100 });
    assert.equal(f.visible(), 'After', template);
    f.send('offset:update', { trackId: 'other', offset: 3900 });
    assert.equal(f.visible(), 'After');
    f.send('offset:update', { trackId: 'one', offset: 3900 });
    assert.equal(f.visible(), 'Before', template);
  }
});

test('OBS recovery accepts parsed-only songs and clears only confirmed missing lyrics', () => {
  const f = displayFixture();
  f.engine.setFastMode(true);
  const load = currentTrack => f.send('state:recovery', { currentTrack, currentTime: 0, isPlaying: false });
  const empty = { id: 'B', hasLyrics: false, lyrics: null, parsedLyrics: [] };
  f.send('play:track', { id: 'A', autoplay: false, lyrics: 'one', lyricsType: 'txt' });
  f.send('lyrics:updated', { lyrics: 'manual', lyricsType: 'txt' });
  const parsed = { id: 'B', lyrics: null, hasLyrics: true, parsedLyrics: [{ time: 500, text: 'parsed' }] };
  for (const partial of [{ id: 'A', hasLyrics: false }, { ...empty, id: undefined },
    { ...parsed, id: 'A', lyrics: undefined }, { ...parsed, id: 'A', hasLyrics: undefined },
    { ...parsed, parsedLyrics: [{}] },
    { ...empty, parsedLyrics: undefined }, { ...empty, lyrics: undefined }, { ...empty, hasLyrics: true }]) {
    load(partial);
    assert.equal(f.engine.getLyrics()[0].text, 'manual');
  }
  load(parsed);
  f.send('play:seek', 1);
  assert.equal(f.visible(), 'parsed');
  load({ ...empty, id: 'C' });
  f.send('play:seek', 1);
  assert.equal(f.visible(), '');
  assert.equal(f.engine.getLyrics().length, 0);
  f.send('lyrics:updated', { lyrics: 'later', lyricsType: 'txt' });
  f.send('play:seek', 1);
  assert.equal(f.visible(), 'later');
});

test('only a complete stopped snapshot removes the visible song when play:stop was missed', () => {
  for (const event of ['state:sync', 'state:recovery']) {
    const f = displayFixture();
    f.engine.setFastMode(true);
    let hardClears = 0;
    const clear = f.engine.clearDisplay;
    f.engine.clearDisplay = opts => { if (opts?.hard) hardClears++; clear(opts); };
    const stopped = { currentTrack: null, currentTrackStarted: false, currentTime: 0, isPlaying: false };
    f.send('play:track', { id: 'A', title: 'A', autoplay: false, lyrics: 'manual', lyricsType: 'txt' });
    f.send('play:seek', 1);
    for (const update of [{ currentTrack: null }, { ...stopped, currentTrack: undefined },
      { ...stopped, currentTrackStarted: true }, { ...stopped, currentTrackStarted: undefined },
      { ...stopped, isPlaying: true }, { ...stopped, currentTime: 3 },
      { ...stopped, currentTrack: { id: 'A', title: 'A' } }]) {
      f.send(event, update);
      assert.equal(f.visible(), 'manual');
    }
    assert.equal(f.body.dataset.lbTitle, 'A');
    f.send(event, stopped);
    f.send(event, stopped);
    assert.equal(hardClears, 1);
    assert.equal(f.body.dataset.lbTitle, undefined);
    f.send('play:seek', 1);
    assert.equal(f.visible(), '');
    assert.equal(f.engine.getLyrics().length, 0);
    f.send('play:track', { id: 'B', autoplay: false, lyrics: 'new', lyricsType: 'txt' });
    f.send('play:seek', 1);
    assert.equal(f.visible(), 'new');
    f.send('play:stop', { reason: 'ended' });
    f.send(event, stopped);
    assert.equal(hardClears, 2, 'the usual play:stop already cleared the lyrics');
  }
});

test('normal lyrics sync lets rAF drive rendering, scrubbing takes over briefly, and dormant frames catch up', () => {
  const choose = randomFor(0xb6061ccb);
  const f = displayFixture();
  f.send('lyric-settings:update', { template: 'columnflow' });
  f.send('play:track', { id: 'song', autoplay: true, lyrics: 'lyrics', lyricsType: 'txt' });
  for (let step = 0; step < 64; step += 1) {
    f.tick(1 + choose(30));
    const before = f.frames.length;
    const currentTime = (1000 + choose(3600)) / 1000;
    f.send('lyrics:sync', { currentTime });
    assert.equal(f.frames.length, before, 'normal packets do not force rendering while rAF is healthy');
    f.tick(17);
    assert.equal(f.frames.length, before + 1);
    if (step % 4 === 0) {
      f.send('lyrics:sync', { currentTime, seeking: true });
      assert.equal(f.fastModes.at(-1), true);
      const frameCount = f.frames.length;
      f.tick(0);
      assert.equal(f.frames.length, frameCount, 'rAF does not double-render an in-progress seek');
      f.send('lyrics:sync', { currentTime });
      assert.equal(f.fastModes.at(-1), false);
    }
    if (step % 6 === 0) {
      f.tick(440, false);
      const beforeDormantSync = f.frames.length;
      f.send('lyrics:sync', { currentTime });
      assert.equal(f.frames.length, beforeDormantSync + 1, 'normal sync catches up while OBS throttles frames');
    }
  }
});


test('paused Classic honors a confirmed large seek across one nearby lyric boundary', () => {
  for (const offset of [0, 230, -260]) {
    const f = displayFixture();
    const t = seconds => seconds - offset / 1000;
    const title = 'Synthetic';
    const lyrics = '[00:03.00]Alpha\n[00:08.30]Beta\n[00:22.00]Gamma';
    f.send('play:track', { id: 'song', entryId: 'row-one', title, autoplay: false, offset, lyrics, lyricsType: 'lrc' });
    f.send('play:seek', t(12));
    assert.equal(f.visible(), 'Beta');
    const target = t(8.2);
    // The desktop progress control sends the validated seek before its sync sample.
    f.send('play:seek', target);
    assert.equal(f.visible(), 'Alpha');
    f.send('lyrics:sync', { currentTime: target, seeking: true });
    f.send('play:seek', target);
    f.send('lyrics:sync', { currentTime: target, seeking: false });
    f.tick(1000);
    assert.equal(f.visible(), 'Alpha', 'a frozen cursor and the old drag tail must not restore Beta');
    f.send('play:seek', t(12));
    assert.equal(f.visible(), 'Beta');
    f.send('play:track', { id: 'song', entryId: 'row-two', title, autoplay: false, offset, lyrics, lyricsType: 'lrc' });
    f.send('play:seek', t(8.2));
    assert.equal(f.visible(), 'Alpha', 'replaying another row must not retain the old lyric cursor');
  }

  const f = displayFixture();
  f.send('play:track', { id: 'zero', title: 'Zero', autoplay: false, lyrics: '[00:00.20]First', lyricsType: 'lrc' });
  f.send('play:seek', 2);
  assert.equal(f.visible(), 'First');
  f.send('play:seek', 0);
  assert.equal(f.visible(), '', 'a deliberate reset to zero may be shortly before the first lyric');
});

test('paused Classic does not reinterpret an already observed sync or a small seek as a discontinuity', () => {
  function at(second, template = 'classic', autoplay = false) {
    const f = displayFixture();
    if (template !== 'classic') f.send('lyric-settings:update', { template });
    f.send('play:track', { id: 'song', title: 'Synthetic', autoplay,
      lyrics: '[00:03.00]Alpha\n[00:08.30]Beta', lyricsType: 'lrc' });
    f.send('play:seek', second);
    assert.equal(f.visible(), 'Beta');
    return f;
  }

  // Native remote seek ignores echoes under 400ms. A numeric broadcast alone
  // does not prove such a small movement was applied by the media owner.
  const small = at(8.45);
  small.send('play:seek', 8.2);
  assert.equal(small.visible(), 'Beta');

  const priorSync = at(12);
  priorSync.tick(430, false);
  priorSync.send('lyrics:sync', { currentTime: 8.2 });
  assert.equal(priorSync.visible(), 'Beta', 'passive sync remains subject to existing jitter policy');
  priorSync.send('play:seek', 8.2);
  assert.equal(priorSync.visible(), 'Beta', 'no independently observed backward timestamp delta');

  const otherTemplate = at(12, 'columnflow');
  otherTemplate.send('play:seek', 8.2);
  assert.equal(otherTemplate.visible(), 'Beta', 'registry template cursor policy remains unchanged');

  const playing = at(12, 'classic', true);
  playing.send('play:seek', 8.2);
  assert.equal(playing.visible(), 'Beta', 'this only fixes paused Classic, not the running display clock');
});

const idle = () => new Promise(setImmediate);

test('OBS recovers an emergency show missed offline without reopening a newly hidden source', () => {
  const f = displayFixture();
  const reconnect = () => { f.send('connection-change', false); f.send('connection-change', true); };
  const recover = state => f.send('state:recovery', state);
  const opacity = () => f.element('lyrics-container').style.opacity;
  f.send('lyric-settings:update', { displayBgOpacity: 0.65 });
  f.send('emergency:hide');
  recover({ emergencyHide: false });
  assert.equal(opacity(), '0', 'same-connection recovery does not trump the latest hide');
  reconnect();
  for (const state of [{}, { emergencyHide: null }, { emergencyHide: 0 }, { emergencyHide: 'false' }]) {
    recover(state);
    assert.equal(opacity(), '0', 'ambiguous state must not reveal the overlay');
  }
  recover({ emergencyHide: false });
  assert.equal(opacity(), '1');
  assert.equal(f.element('display-background').style.opacity, '0.65');
  assert.equal(f.audioHide.at(-1), false);
  for (const confirm of [() => f.send('emergency:hide'), () => recover({ emergencyHide: true })]) {
    f.send('emergency:hide'); reconnect(); confirm(); recover({ emergencyHide: false });
    assert.equal(opacity(), '0', 'a hide on the new connection still wins');
    f.send('emergency:show'); assert.equal(opacity(), '1');
  }
  const preview = displayFixture('?preview=1');
  preview.send('emergency:hide'); preview.send('connection-change', false); preview.send('connection-change', true);
  preview.send('state:recovery', { emergencyHide: false });
  assert.notEqual(preview.element('lyrics-container').style.opacity, '0');
  assert.equal(preview.body.classList.contains('emergency-active'), true);
});

test('font diagnostics discard superseded probes and only foreground OBS forwards a warning', async () => {
  const choose = randomFor(0xffcbb143);
  const path = require.resolve('../server/routes/socket-handler');
  const sources = readFileSync(path, 'utf8');
  const begin = sources.indexOf("    socket.on('font-probe:report'");
  const end = sources.indexOf('    // ─── 客製歌詞模板', begin);
  assert.ok(begin >= 0 && end > begin);
  for (let trial = 0; trial < 32; trial += 1) {
    const [query, role] = [['', 'display'], ['?layer=back', 'display-back'],
      ['?preview=1', 'display-preview'], ['?output=spout', 'display-spout']][trial % 4];
    const pending = [];
    const f = displayFixture(query, { check: (names) => new Promise((resolve) => pending.push({ names, resolve })) });
    const legacy = 'stale-' + choose(8000), latest = 'current-' + choose(8000);
    f.send('lyric-settings:update', { fontFamily: legacy });
    await idle();
    f.tick(500);
    f.send('lyric-settings:update', { fontFamily: latest });
    await idle();
    f.tick(500);
    if (role === 'display' || role === 'display-back') {
      assert.equal(pending.length, 2);
      assert.equal(pending[0].names[0], legacy);
      assert.equal(pending[1].names[0], latest);
      for (const index of trial % 3 ? [0, 1] : [1, 0]) {
        pending[index].resolve({ resolved: false });
        await idle();
      }
      assert.deepEqual(f.reports.map(([event, { name }]) => [event, name]), [['font-probe:report', latest]]);
    } else {
      assert.deepEqual(pending, []);
      assert.deepEqual(f.reports, []);
    }

    let accept;
    const forwarded = [];
    vm.runInNewContext(sources.slice(begin, end), {
      socket: { clientType: role, on: (_event, fn) => { accept = fn; } },
      Date: { now: () => 15000 }, FONT_PROBE_REPORT_MIN_INTERVAL_MS: 5000,
      io: {}, emitToControlClients: (_io, event, payload) => forwarded.push([event, payload.name]),
    });
    for (const [, report] of f.reports) accept(report);
    assert.deepEqual(forwarded, role === 'display' ? [['font-probe:warning', latest]] : []);
  }
});

test('onboarding acknowledges a prepared lyric only after its marked nonempty text is drawn', async () => {
  const source = read('onboarding-tour.js');
  const start = source.indexOf('  function waitForPrepSample(');
  const end = source.indexOf('  function next()', start);
  assert.ok(start >= 0 && end > start);
  const choose = randomFor(0xbb375c82);
  for (let trial = 0; trial < 60; trial += 1) {
    const listeners = new Map(), timers = new Map();
    let node = null;
    const env = {
      root: { setTimeout: (fn, _) => { timers.set(1, fn); return 1; }, clearTimeout: (key) => timers.delete(key) },
      document: {
        getElementById: () => node,
        addEventListener: (event, fn) => listeners.set(event, fn),
        removeEventListener: (event, fn) => { if (listeners.get(event) === fn) listeners.delete(event); },
      },
    };
    const wait = vm.runInNewContext(source.slice(start, end) + '\nwaitForPrepSample', env);
    const result = wait(2000);
    const sample = choose(2) === 0;
    const hasText = choose(2) === 0;
    const expired = choose(3) === 0;
    if (expired) timers.get(1)();
    else {
      node = { dataset: { sample: sample ? '1' : '' }, textContent: hasText ? '  ' + trial + ' Test lyric' : '    ' };
      listeners.get('sample-lyrics:shown')();
    }
    assert.equal(await result, !expired && sample && hasText);
    assert.equal(timers.size, 0);
    assert.equal(listeners.size, 0);
  }
});

function motionTemplate(name, extras = {}, inspect = '', stubKtvMetrics = true) {
  let template;
  const context = vm.createContext({
    innerWidth: 1280, innerHeight: 720,
    document: { body: fakeNode(), documentElement: fakeNode(), createElement: fakeNode },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    LyricTemplates: { register: (item) => { template = item; } },
    LyricTemplateSettings: { STAGE_SAFE: [] },
    gsap: { set: noop, killTweensOf: noop, to: noop }, console: { log: noop, warn: assert.fail },
    ...extras,
  });
  context.window = context;
  vm.runInContext(read('lyric-motion-kernel.js'), context);
  if (name === 'ktv' && stubKtvMetrics) vm.runInContext('LyricMotion.measureCharOffsets = text => Array.from({length: Array.from(text).length + 1}, (_, i) => i * 10)', context);
  const source = read('lyric-template-' + name + '.js');
  vm.runInContext(inspect ? source.replace('  LyricTemplates.register({', inspect + '\n  LyricTemplates.register({') : source, context);
  assert.ok(template);
  return { template, context };
}

test('paperstrip refits the paused page on resize without replacing its glyphs or keeping a stale listener', () => {
  for (const orient of ['horizontal', 'vertical']) {
    const listeners = new Set();
    const { template, context } = motionTemplate('paperstrip', {
      addEventListener(type, fn) { if (type === 'resize') listeners.add(fn); },
      removeEventListener(type, fn) { if (type === 'resize') listeners.delete(fn); },
    });
    context.document.body.dataset.paperstripOrient = orient;
    context.document.createElement = () => ({
      ...fakeNode(), clientWidth: 900, clientHeight: 900,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 15, height: 15 }),
    });
    const holder = fakeNode();
    template.mount(holder);
    template.onSeek(2500, { getLyrics: () => [{ time: 0, duration: 4000, text: '同一行歌詞' }] });
    const group = holder.children[0].children.find(el => el.className === 'ps-group');
    const row = group.children[0], plate = row.children[0], glyph = plate.children[0].children[0];
    const scale = () => Number(row.style.getPropertyValue('--ps-font-scale'));
    const start = scale();
    const vertical = orient === 'vertical';
    Object.defineProperty(plate, vertical ? 'scrollHeight' : 'scrollWidth', { get: () => 640 * scale() });
    const resize = size => {
      group[vertical ? 'clientHeight' : 'clientWidth'] = size;
      listeners.forEach(fn => fn());
    };
    resize(240);
    assert.ok(scale() < start && 640 * scale() <= 240);
    resize(900);
    assert.equal(scale(), start);
    assert.equal(group.children[0].children[0].children[0].children[0], glyph);
    template.destroy();
    assert.equal(listeners.size, 0);
  }
});

test('Facet discards cached word shapes and clocks when same-length lyrics are replaced at the same timestamp', () => {
  const choose = randomFor(0x73b5280f);
  const rendered = [];
  const { template } = motionTemplate('facet', {
    LyricWordEngine: {
      startBreathing: noop, animateLineEnter: noop, destroyWords: noop, snapWordStates: noop,
      createWord(word) { rendered.push([word.text, word.startMs, word.endMs]); return { el: fakeNode(), tweens: [] }; },
    },
  });
  let current = [];
  const ctx = { getLyrics: () => current, isFastMode: () => true, getLineIndex: () => 0, getCurrentTimeMs: () => current[0].time + 500 };
  template.mount(fakeNode(), ctx);
  for (let run = 0; run < 70; run += 1) {
    const time = 1000 + choose(100000);
    for (const source of ['甲', '乙', '丙']) {
      const start = choose(2000);
      const duration = 30 + choose(650);
      const text = choose(2) ? source : source + '歌';
      current = [{ time, text, duration: 3500, words: [{ text, start, duration }] }];
      template.onLyricsLoaded(current, ctx);
      rendered.length = 0;
      template.onSeek(time + start, ctx);
      assert.equal(rendered.map(([word]) => word).join(''), text);
      assert.equal(rendered[0][1], time + start);
      assert.equal(rendered.at(-1)[2], time + start + duration);
    }
  }
});

test('Aura repositions a frozen lyric on same-line rewind without showing future words', () => {
  let wall = 0;
  const { template, context } = motionTemplate('aura', { performance: { now: () => wall } });
  vm.runInContext('LyricMotion.measureCharOffsets = text => Array.from({length: Array.from(text).length + 1}, (_, i) => i * 12)', context);
  const container = fakeNode();
  const text = '放開一片兩片三片光芒';
  const lines = [{ text, time: 4000, duration: 11000,
    words: Array.from(text, (text, i) => ({ text, start: 1100 * i, duration: 1100 })) },
  { text: '下一句', time: 17000, duration: 2500 }];
  const ctx = { getLyrics: () => lines, isFastMode: () => false, getLineIndex: () => 0 };
  template.mount(container, ctx);
  template.onLineChange(-1, 0, ctx);
  const root = container.children[0];
  const line = root.children.find(n => n.className === 'aura-line');
  const visible = () => line.children.filter(n => n.className === 'ms-word' && n.style.visibility !== 'hidden')
    .map(n => n.children[0].textContent).join('');
  const frame = t => { wall += 16; template.onFrame(t, ctx); };
  frame(4400);
  const fresh = visible();
  assert.ok(fresh && text.startsWith(fresh) && fresh !== text);
  for (let t = 4416; t <= 11900; t += 16) frame(t);
  assert.ok(visible().length > fresh.length);
  frame(4400);
  assert.equal(visible(), fresh);
  assert.ok(root.children.includes(line));
  for (let t = 4416; t <= 8200; t += 16) frame(t);
  assert.ok(visible().length > fresh.length);
});

function ktvFixture() {
  const { template } = motionTemplate('ktv');
  const container = fakeNode();
  container.clientWidth = 1280;
  let current = [];
  const ctx = { getLyrics: () => current, isFastMode: () => false };
  template.mount(container, ctx);
  return {
    load(lines) { current = lines; template.onLyricsLoaded(lines, ctx); },
    frame: (time) => template.onFrame(time, ctx),
    seek: (time) => template.onSeek(time, ctx),
    slot(index) {
      const node = container.children[0].children[index];
      const base = node.children[0];
      const transform = node.children[1].style.transform;
      const fill = Number(transform.match(/scaleX\(([^)]+)\)/)?.[1]);
      return { text: base.textContent, fill };
    },
  };
}

test('KTV keeps syllables intact across rows without moving a timed part into the next word', () => {
  const document = {
    body: fakeNode(), documentElement: fakeNode(),
    createElement: (tag) => tag === 'canvas' ? { getContext: () => ({ measureText: () => ({ width: 10 }) }) } : fakeNode(),
  };
  const { context } = motionTemplate('ktv', { document }, 'window.plan = buildAllUnits; window.sweep = fillPixels;');
  const plan = (parts, width) => {
    const words = parts.map((text, i) => ({ text, start: i * 280, duration: 180 }));
    const lines = [{ time: 100, text: parts.join(''), words }];
    const units = Array.from(context.plan(lines, 42, width));
    assert.deepEqual(lines[0].words, parts.map((text, i) => ({ text, start: i * 280, duration: 180 })));
    return units;
  };
  for (const letter of ['밤', '밤'.normalize('NFD'), 'e\u0301', '👏🏾', '👩‍🎤']) {
    const units = plan(['春', letter, '夏'], 21);
    assert.deepEqual(units.map((u) => u.text), ['春' + letter, '夏']);
    assert.deepEqual(Array.from(units[0].scanTimes), [100, 380, 560]);
    assert.equal(context.sweep(units[0], 470), 15);
    assert.equal(units[1].startMs, 660);
  }
  for (const parts of [['e', '\u0301'], ['ᄇ', 'ᅡ', 'ᆷ'], ['👩', '\u200d', '🎤'], ['👏', '🏾']]) {
    const [row] = plan([...parts, 'B'], 21);
    assert.equal(row.text, parts.join('') + 'B');
    assert.deepEqual(Array.from(row.scanTimes), [...parts.map((_, i) => 100 + i * 280), 100 + parts.length * 280, 280 + parts.length * 280]);
    for (let i = parts.length; i >= 0; i -= 1) {
      assert.equal(context.sweep(row, 100 + i * 280), i * 10 / parts.length);
    }
    assert.deepEqual(plan([...parts, 'B'], 11).map((u) => u.text), [parts.join(''), 'B']);
  }
});

test('KTV wrapping does not make a later singer follow the lead before its own onset', () => {
  const document = {
    body: fakeNode(), documentElement: fakeNode(),
    createElement: (tag) => tag === 'canvas' ? { getContext: () => ({ measureText: () => ({ width: 10 }) }) } : fakeNode(),
  };
  const { template } = motionTemplate('ktv', { document });
  const container = fakeNode();
  const line = (singer, time, syllables, step) => ({
    singer, time, duration: step * syllables.length, text: syllables.join(''),
    words: syllables.map((text, i) => ({ text, start: i * step, duration: step })),
  });
  const lines = [
    line('male', 0, Array.from('밤빛꿈길', (s) => s.normalize('NFD')), 220),
    line('female', 950, Array.from('春夏秋冬'), 95),
  ];
  const ctx = { getLyrics: () => lines, isFastMode: () => false };
  template.mount(container, ctx);
  template.onLyricsLoaded(lines, ctx);
  const row = container.children[0].children[1];
  for (const ms of [440, 949, 950, 1045, 1140, 440]) {
    template.onSeek(ms, ctx);
    assert.equal(row.children[0].textContent, '春夏秋冬');
    assert.equal(row.children[1].style.transform, 'scaleX(' + Math.max(0, (ms - 950) / 380) + ')');
  }
  // 原本 A 橫跨兩排；若排版合併時順帶改了對唱配對，B 在 440 ms 就已開始掃色。
  container.children[0].clientWidth = 180;
  lines[0] = line('male', 0, Array(7).fill('밤'.normalize('NFD')), 600);
  lines[1] = line('female', 4620, Array.from('春夏秋冬'), 95);
  template.onLyricsLoaded(lines, ctx);
  for (const ms of [440, 4800, 440]) {
    template.onSeek(ms, ctx);
    const singing = container.children[0].children.some((slot) =>
      slot.children[0].textContent === '春夏秋冬' && slot.children[1].style.transform !== 'scaleX(0)');
    assert.equal(singing, ms === 4800);
  }
});

test('KTV advances each glyph at its source start and sweeps continuously across generated word gaps', () => {
  const choose = randomFor(0x3aa6e87b);
  const f = ktvFixture();
  for (let run = 0; run < 60; run += 1) {
    let start = 0;
    const text = '甲乙丙丁戊己庚辛壬癸'.slice(0, 3 + choose(7));
    const words = Array.from(text, (word) => {
      const duration = 70 + choose(110);
      const pos = start;
      start += duration + 50 + choose(170);
      return { text: word, start: pos, duration };
    });
    f.load([{ time: 0, text, words }]);
    f.frame(0);
    assert.equal(f.slot(0).text, text);
    for (let i = 0; i + 1 < words.length; i += 1) {
      const start = words[i].start, next = words[i + 1].start;
      f.seek(start);
      const atStart = f.slot(0).fill;
      f.frame((start + next) / 2);
      const midpoint = f.slot(0).fill;
      f.frame(next);
      const atNext = f.slot(0).fill;
      assert.ok(Math.abs(atStart - i / words.length) < 1e-8);
      assert.ok(Math.abs(atNext - (i + 1) / words.length) < 1e-8);
      assert.ok(midpoint > atStart && midpoint < atNext);
    }
  }
});

test('KTV completes the interlude text hold, moves to countdown, and leaves the preview in place for singing', () => {
  const choose = randomFor(0x91c14d9d);
  const f = ktvFixture();
  for (let trial = 0; trial < 58; trial += 1) {
    const next = 14000 + choose(35000);
    const first = { time: 0, text: '甲', words: [{ text: '甲', start: 0, duration: 100 + choose(700) }] };
    const expected = '乙' + ['丙', '丁', '戊'][choose(3)];
    f.load([first, { time: next, text: expected, words: [{ text: expected, start: 0, duration: 1100 }] }]);
    f.seek(next - 6999);
    assert.match(f.slot(0).text, /^《.+》$/);
    assert.equal(f.slot(0).fill, 1);
    f.frame(next - 5001);
    assert.equal(f.slot(0).fill, 1);
    const countdown = next - 5000;
    f.frame(countdown);
    assert.match(f.slot(0).text, /^[★●](?: [★●]){4}$/);
    assert.equal(f.slot(0).fill, 0);
    assert.deepEqual(f.slot(1), { text: expected, fill: 0 });
    const step = 500 + choose(3500);
    f.frame(countdown + step);
    assert.ok(Math.abs(f.slot(0).fill - step / 5000) < 1e-8);
    f.frame(countdown + step - 20);
    assert.ok(Math.abs(f.slot(0).fill - step / 5000) < 1e-8);
    f.seek(countdown + step - 20);
    assert.ok(Math.abs(f.slot(0).fill - (step - 20) / 5000) < 1e-8);
    f.frame(next);
    assert.equal(f.slot(0).text, '');
    assert.deepEqual(f.slot(1), { text: expected, fill: 0 });
  }
});

test('Lightboard rewinding into the intro clears the old line or interlude once, but keeps the song plate and clock', () => {
  const parts = {};
  const node = () => Object.assign(fakeNode(), {
    clientWidth: 640, getBoundingClientRect: () => ({ left: 0, width: 100 }),
    querySelector: (key) => parts[key] ??= node(),
  });
  const body = node();
  body.dataset.lbTitle = 'Song';
  const { template } = motionTemplate('lightboard', { document: { body, documentElement: node(), createElement: node } });
  const lines = [{ time: 7000, duration: 1000, text: 'AB' }, { time: 22000, duration: 1000, text: 'CD' }];
  const ctx = { getLyrics: () => lines };
  template.mount(node(), ctx);
  const text = parts['.lb-text'], idle = parts['.lb-idle'];
  let clears = 0;
  Object.defineProperty(text, 'textContent', { set() { clears++; this.children.length = 0; } });
  const readLine = () => text.children.map((span) => span.textContent).join('');
  template.onLyricsLoaded(lines, ctx);
  template.onFrame(0, ctx);
  assert.equal(readLine(), '');
  for (const gap of [false, true]) {
    template.onFrame(7000, ctx);
    assert.equal(readLine(), 'AB');
    if (gap) template.onSeek(13000, ctx);
    assert.equal(idle.hidden, !gap);
    const previous = clears;
    if (gap) template.onSeek(500, ctx);
    else template.onFrame(500, ctx);
    assert.equal(readLine(), '');
    assert.equal(idle.hidden, true);
    assert.equal(parts['.lb-slide'].style.visibility, '');
    template.onFrame(1000, ctx);
    assert.equal(clears, previous + 1);
    assert.equal(parts['.lb-seg'].textContent, '0:01');
    assert.equal(parts['.lb-plate .t'].textContent, 'Song');
  }
  template.onSeek(22000, ctx);
  assert.equal(readLine(), 'CD');
  lines[0].time = 0;
  template.onLyricsLoaded(lines, ctx);
  template.onSeek(0, ctx);
  assert.equal(readLine(), 'AB');
});

test('Mirror highlights simultaneous and clipped or zero-duration glyphs at their lyric timestamps', () => {
  const choose = randomFor(0x98ea7aae);
  const { context } = motionTemplate('mirror', {},
    '  globalThis.inspect = { glyphSingingPulsePlan, applyAssemblyFrame };');
  const { glyphSingingPulsePlan, applyAssemblyFrame } = context.inspect;
  for (let run = 0; run < 90; run += 1) {
    const start = 1000 + choose(20000);
    const left = 1 + choose(400);
    const requested = [0, 1 + choose(900), 700 + choose(700)][run % 3];
    const cutoff = run % 4 === 0 ? start + left : start + 3000;
    const plan = { startMs: start, endMs: cutoff, glyphTimings: [{ startMs: start + left, endMs: start + left + requested }] };
    for (const side of ['primary', 'echo']) {
      const glyph = fakeNode();
      const classes = glyph.classList;
      classes.toggle = (key, shouldHave) => shouldHave ? classes.add(key) : classes.remove(key);
      const pulse = glyphSingingPulsePlan(plan, side, 0, '天');
      const motion = {
        startOffset: 0, duration: 300, fromX: 0, fromY: 0, fromRotation: 0, fromScale: 1,
        idle: { periodMs: 2000, phase: 0, swayAmplitude: 0, bobAmplitude: 0, rotationAmplitude: 0, scaleAmplitude: 0 },
        singingPulse: pulse,
      };
      const frame = (time) => {
        applyAssemblyFrame({ lineStartMs: start, assembly: [{ glyph, motion }] }, time);
        return classes.contains('is-singing');
      };
      assert.equal(pulse.startOffset, left);
      const activeDuration = Math.max(pulse.duration, Math.min(requested, cutoff - start - left));
      assert.equal(frame(start + left - 1), false);
      assert.equal(frame(start + left), true);
      assert.equal(frame(start + left + activeDuration - 1), true);
      assert.equal(frame(start + left + activeDuration), false);
    }
  }
});

test('OBS preview offsets axes with no spare background size and clears them after transforms change', async () => {
  const backdrop = fakeNode(), wrap = fakeNode(), toggle = fakeNode();
  Object.assign(wrap, {
    isConnected: true, offsetParent: {}, clientWidth: 640,
    getBoundingClientRect: () => ({ width: 640, height: 360, top: 0, bottom: 360 }),
    querySelector: (sel) => sel === '.obs-live-backdrop' ? backdrop : sel === '.obs-live-toggle' ? toggle : null,
  });
  let transform, next, now = 0;
  const obs = {
    on: noop, isConnected: () => true, DISPLAY_SOURCE: 'lyrics',
    async request(type) {
      if (type === 'GetCurrentProgramScene') return { currentProgramSceneName: 'Studio' };
      if (type === 'GetVideoSettings') return { baseWidth: 1920, baseHeight: 1080 };
      if (type === 'GetSceneItemList') return { sceneItems: [{ sourceName: 'lyrics', inputKind: 'browser_source' }] };
      if (type === 'GetSceneItemTransform') return { sceneItemTransform: transform };
      if (type === 'GetSourceScreenshot') return { imageData: 'frame' };
      return {};
    },
  };
  vm.runInNewContext(read('obs-live-backdrop.js'), {
    window: { ObsWs: obs, innerHeight: 720, addEventListener: noop },
    document: { visibilityState: 'visible', addEventListener: noop,
      querySelectorAll: (sel) => sel === '.obs-preview-wrap' ? [wrap] : [] },
    localStorage: { getItem: () => null }, Date: { now: () => now },
    setTimeout(fn) { next = fn; return 1; }, clearTimeout: noop,
  });
  const place = async (positionX, positionY, width, height, rotation = 0) => {
    transform = { alignment: 5, positionX, positionY, width, height, rotation, sourceWidth: 960, sourceHeight: 540 };
    now += 4000;
    await next();
    const { backgroundSize, backgroundPosition, transform: shift } = backdrop.style;
    return [backgroundSize, backgroundPosition, shift];
  };
  assert.deepEqual(await place(480, -270, 1920, 1080), ['100% 100%', '0% 0%', 'translate(-25%, 25%)']);
  assert.deepEqual(await place(-240, 270, 1920, 540), ['100% 200%', '0% 50%', 'translate(12.5%, 0%)']);
  assert.deepEqual(await place(240, 270, 960, 1080), ['200% 100%', '25% 0%', 'translate(0%, -25%)']);
  assert.deepEqual(await place(480, 270, 960, 540), ['200% 200%', '50% 50%', '']);
  await place(-240, 270, 1920, 1080);
  assert.deepEqual(await place(0, 0, 1920, 1080), ['100% 100%', '0% 0%', '']);
  await place(480, -270, 1920, 1080);
  assert.deepEqual(await place(480, -270, 1920, 1080, 30), ['100% 100%', '0 0', '']);
});

test('OBS passes signed offsets and bubble appearance through unchanged at different source sizes', () => {
  const choose = randomFor(0xa31ce043);
  const { sanitizeLyricPosition, templateDefaults } = require('../public/js/lyric-template-defaults');
  const names = ['typewriter', 'classic', 'mirror', 'columnflow', 'lightboard', 'particle', 'ktv'];
  for (const [width, height] of [[300, 169], [640, 480], [1365, 768], [3840, 2160]]) {
    const f = displayFixture('', null, { width, height });
    for (let trial = 0; trial < 84; trial += 1) {
      const template = names[trial % names.length];
      const offsetX = choose(4200) - 2100;
      const offsetY = choose(4200) - 2100;
      const s = { ...templateDefaults(template), offsetX, offsetY, paddingY: 100 + choose(180),
        fontWeight: 100 + choose(9) * 100, maxWidth: 45 + choose(55), activeColor: '#ffe3aa' };
      sanitizeLyricPosition(s, template);
      f.send('lyric-settings:update', s);
      const style = f.root.style;
      const clipped = (value) => Math.max(-1080, Math.min(1080, value));
      assert.equal(style.getPropertyValue('--lyric-offset-x'), clipped(offsetX) + 'px');
      assert.equal(style.getPropertyValue('--lyric-offset-y'), clipped(offsetY) + 'px');
      assert.equal(style.getPropertyValue('--lyric-max-width'), s.maxWidth + '%');
      if (template === 'typewriter') {
        assert.equal(style.getPropertyValue('--lyric-padding-y'), s.paddingY + 'px');
        assert.equal(style.getPropertyValue('--tw-bubble-left'), s.twBubbleLeft);
        assert.equal(style.getPropertyValue('--tw-bubble-right'), s.twBubbleRight);
      }
    }
  }
});

test('the registered template settings clear old data while preserving freshly shared fields', () => {
  const choose = randomFor(0xb439e101);
  const registered = new Map(), body = fakeNode();
  const context = vm.createContext({
    LyricTemplates: { register: (template) => registered.set(template.id, template),
      list: () => [...registered.values()], get: (id) => registered.get(id) },
  });
  vm.runInContext(read('lyric-motion-kernel.js'), context);
  vm.runInContext(read('lyric-template-settings.js'), context);
  const names = ['columnflow', 'paperstrip', 'mirror', 'lightboard', 'ktv', 'typewriter'];
  for (const name of names) vm.runInContext(read('lyric-template-' + name + '.js'), context);
  const groups = [...names, 'classic'];
  for (let run = 0; run < 315; run += 1) {
    const template = groups[choose(groups.length)];
    const stage = template === 'mirror' || template === 'paperstrip';
    const margin = choose(80) - 25;
    const safeGuide = choose(2) === 1;
    const reading = 'Count in ' + choose(100);
    const column = choose(12) - 1;
    const gap = choose(35000);
    const style = {
      template, stageSafeMargin: margin, stageShowSafeZoneOnObs: safeGuide,
      paperstripOrient: ['vertical', 'unsupported', 'horizontal'][choose(3)],
      ktvInterludeText: choose(3) ? '  ' + reading + '  ' : '  ',
      columnflowVariant: choose(2) ? 'sen' : 'fuda', columnflowEntrance: choose(2) ? 'native' : 'drift',
      columnflowMaxLines: column, columnflowShowSafeZoneOnObs: safeGuide, twStickerEnabled: !safeGuide,
      twStickerGapMs: gap, lightboardPan: safeGuide,
    };
    context.LyricTemplateSettings.apply(style, { body });
    const d = body.dataset;
    const expectedStage = stage ? String(Math.min(25, Math.max(2, margin))) : undefined;
    assert.equal(d.stageSafeMargin, expectedStage);
    assert.equal(body.style.getPropertyValue('--stage-safe-margin'), expectedStage ?? '');
    assert.equal(body.classList.contains('stage-show-safe-zone'), stage && safeGuide);
    assert.equal(d.paperstripOrient, template === 'paperstrip' ? (style.paperstripOrient === 'vertical' ? 'vertical' : 'horizontal') : undefined);
    assert.equal(d.ktvInterludeText, template === 'ktv' && style.ktvInterludeText.trim() ? reading : undefined);
    assert.equal(d.columnflowVariant, template === 'columnflow' ? style.columnflowVariant : undefined);
    assert.equal(d.columnflowEntrance, template === 'columnflow' ? style.columnflowEntrance : undefined);
    assert.equal(d.columnflowMaxLines, template === 'columnflow' ? String(Math.min(6, Math.max(1, column))) : undefined);
    assert.equal(body.classList.contains('cf-show-safe-zone'), template === 'columnflow' && safeGuide);
    assert.equal(d.twStickerEnabled, template === 'typewriter' ? (safeGuide ? '0' : '1') : undefined);
    assert.equal(d.twStickerGapMs, template === 'typewriter' ? String(Math.min(20000, Math.max(3000, gap))) : undefined);
    assert.equal(d.lightboardPan, template === 'lightboard' ? (safeGuide ? '1' : '0') : undefined);
  }
});

test('forward dialogue jumps only build the retained solo bubbles and keep the live entrance', () => {
  const { template, context } = motionTemplate('typewriter', { requestAnimationFrame: (fn) => fn() });
  const holder = fakeNode();
  const lines = Array.from({ length: 160 }, (_, i) => ({ time: i * 2000, text: '歌詞' + i }));
  const ctx = { getLyrics: () => lines, kernel: context.LyricMotion };
  template.mount(holder, ctx);
  template.onLyricsLoaded();
  const root = holder.children[0];
  const append = root.appendChild;
  let added = 0;
  root.appendChild = function (node) { added++; append.call(this, node); };
  const labels = () => root.children.map((bubble) => bubble.children[0].children.map((c) => c.textContent).join(''));

  template.onFrame(0, ctx);
  added = 0;
  template.onFrame(lines[145].time + 10, ctx);
  assert.equal(added, 16);
  assert.deepEqual(labels(), lines.slice(130, 146).map((line) => line.text));
  assert.doesNotMatch(root.children.at(-1).className, /tw-in/);
  const sides = root.children.map((node) => node.className.split(' ')[1]);
  template.onSeek(lines[145].time + 10, ctx);
  assert.deepEqual(root.children.map((node) => node.className.split(' ')[1]), sides);
  template.onFrame(lines[2].time, ctx);
  assert.deepEqual(labels(), lines.slice(0, 3).map((line) => line.text));
  added = 0;
  template.onFrame(lines[3].time, ctx);
  assert.equal(added, 1);
  assert.deepEqual(labels(), lines.slice(0, 4).map((line) => line.text));
});

test('KTV and dialogue bubbles preserve overlapping voices after forward play and backwards seeking', () => {
  const choose = randomFor(0x2a679788);
  const ktv = ktvFixture();
  const { template } = motionTemplate('typewriter', { requestAnimationFrame: (fn) => fn() });
  const holder = fakeNode();
  let lines = [];
  const ctx = { getLyrics: () => lines };
  template.mount(holder, ctx);
  const bubbles = () => holder.children[0].children;
  const count = (bubble) => bubble.children[0].children.filter((glyph) => glyph.classList.contains('on')).length;
  for (let trial = 0; trial < 80; trial += 1) {
    const start = 1000 + choose(20000), delta = 850 + choose(500);
    const a = '甲'.repeat(8 + choose(5)), b = '乙'.repeat(8 + choose(5));
    const second = start + delta;
    const latest = second + 100 + choose(160);
    lines = [
      { time: start, text: a, singer: 'a' },
      { time: second, text: b, singer: trial % 2 === 0 ? 'b' : 'a' },
      { time: second + 3000, text: '丙丁戊', singer: 'a' },
    ];
    template.onLyricsLoaded();
    template.onFrame(start + 20, ctx);
    assert.equal(bubbles().length, 1);
    template.onFrame(latest, ctx);
    assert.equal(bubbles().length, 2);
    assert.equal(count(bubbles()[0]) === a.length, trial % 2 === 1);
    assert.ok(count(bubbles()[1]) > 0 && count(bubbles()[1]) < b.length);
    template.onSeek(latest + 25, ctx);
    assert.equal(bubbles().length, 2);
    assert.equal(count(bubbles()[0]) === a.length, trial % 2 === 1);
    template.onSeek(start - 1, ctx);
    assert.equal(bubbles().length, 0);

    ktv.load(lines);
    ktv.seek(latest);
    const slots = [ktv.slot(0), ktv.slot(1)];
    if (trial % 2 === 0) {
      assert.deepEqual(slots.map((slot) => slot.text).sort(), [a, b].sort());
      assert.ok(slots.find((slot) => slot.text === b).fill > 0);
    } else {
      assert.ok(slots.some((slot) => slot.text === b));
      assert.ok(slots.some((slot) => slot.text === '丙丁戊'));
    }
  }
});

test('dialogue bubbles reveal the entire written syllable at its first point without shifting later words', () => {
  for (const first of ['カ\u3099', 'ก\u0e49', 'a\u0302\u0301', 'e\u0301', '가', '👩🏽‍🎤', '🌊', '花']) {
    const { template, context } = motionTemplate('typewriter', { requestAnimationFrame: (fn) => fn() });
    const holder = fakeNode();
    const lines = [
      { time: 1000, text: first + '水光', words: [
        { text: first, start: 0, duration: 700 },
        { text: '水', start: 700, duration: 360 },
        { text: '光', start: 1200, duration: 600 },
      ] },
      { time: 3500, text: '次' },
    ];
    const ctx = { getLyrics: () => lines, kernel: vm.runInContext('LyricMotion', context) };
    template.mount(holder, ctx);
    template.onLyricsLoaded();
    const visible = () => holder.children[0].children[0].children[0].children
      .filter((n) => n.classList.contains('on')).map((n) => n.textContent);
    for (const [ms, expected] of [[1000, [first]], [1699, [first]], [1700, [first, '水']], [2199, [first, '水']], [2200, [first, '水', '光']]]) {
      template.onFrame(ms, ctx);
      assert.deepEqual(visible(), expected);
    }
    template.onSeek(1110, ctx);
    assert.deepEqual(visible(), [first]);
    template.onSeek(1900, ctx);
    assert.deepEqual(visible(), [first, '水']);
  }
});

test('dialogue bubbles keep grouped timing when a second voice enters after the first', () => {
  const { template, context } = motionTemplate('typewriter', { requestAnimationFrame: (fn) => fn() });
  const holder = fakeNode();
  const lines = [
    { time: 1000, singer: 'a', text: 'カ\u3099ラ', words: [
      { text: 'カ', start: 0, duration: 120 },
      { text: '\u3099', start: 120, duration: 300 },
      { text: 'ラ', start: 810, duration: 430 },
    ] },
    { time: 1250, singer: 'b', text: 'a\u0302\u0301!', words: [
      { text: 'a\u0302\u0301', start: 0, duration: 850 }, { text: '!', start: 850, duration: 100 },
    ] },
    { time: 3400, text: '次' },
  ];
  const ctx = { getLyrics: () => lines, kernel: vm.runInContext('LyricMotion', context) };
  const visible = () => holder.children[0].children.map((b) => b.children[0].children
    .filter((n) => n.classList.contains('on')).map((n) => n.textContent).join(''));
  template.mount(holder, ctx);
  template.onLyricsLoaded();
  template.onFrame(1010, ctx);
  assert.deepEqual(visible(), ['カ\u3099']);
  template.onFrame(1320, ctx);
  assert.deepEqual(visible(), ['カ\u3099', 'a\u0302\u0301']);
  template.onFrame(1810, ctx);
  assert.deepEqual(visible(), ['カ\u3099ラ', 'a\u0302\u0301']);
  template.onSeek(1500, ctx);
  assert.deepEqual(visible(), ['カ\u3099', 'a\u0302\u0301']);
});

test('dialogue bubbles do not advance an overlapping next word past a grouped point', () => {
  const { template, context } = motionTemplate('typewriter', { requestAnimationFrame: (fn) => fn() });
  const holder = fakeNode();
  const lines = [
    { time: 1000, text: 'e\u0301B！', words: [
      { text: 'e\u0301', start: 0, duration: 1000 },
      { text: 'B', start: 300, duration: 900 },
      { text: '！', start: 320, duration: 30 },
    ] },
    { time: 2800, text: '次' },
  ];
  const ctx = { getLyrics: () => lines, kernel: vm.runInContext('LyricMotion', context) };
  const visible = () => holder.children[0].children[0].children[0].children
    .filter((n) => n.classList.contains('on')).map((n) => n.textContent);
  template.mount(holder, ctx);
  template.onLyricsLoaded();
  template.onFrame(1300, ctx);
  assert.deepEqual(visible(), ['e\u0301']);
  template.onFrame(1500, ctx);
  assert.deepEqual(visible(), ['e\u0301', 'B', '！']);
  template.onSeek(1499, ctx);
  assert.deepEqual(visible(), ['e\u0301']);
});

test('classic style effects all observe the one selected snapshot during rapid changes', () => {
  const choose = randomFor(0x6d4535a7);
  const source = read('karaoke.js');
  const start = source.indexOf('  function runFrameEffects('), end = source.indexOf('\n  }', source.indexOf('  function resolveEffects(')) + 4;
  assert.ok(start >= 0 && end > start);
  const effects = new Map(), events = [];
  let reads = 0, style, deferred;
  for (const name of ['stagger', 'float', 'ripple', 'fade']) {
    effects.set(name, { name, onFrame(node, time, selected) {
      events.push({ name, node, time, selected });
      if (name === 'stagger') style = deferred;
    } });
  }
  const node = fakeNode();
  const env = {
    effectRegistry: effects, previousLineEl: node, fastMode: false, isWordMode: () => false,
    StylePresets: { getParams() { reads += 1; return style; } },
  };
  vm.runInNewContext(source.slice(start, end), env);
  const names = [...effects.keys()].slice(1);
  for (let frame = 0; frame < 240; frame += 1) {
    const selected = { effects: names.filter(() => choose(2)), frame };
    if (frame % 4 === 0) selected.effects.push('retired-effect');
    deferred = { effects: ['fade'], frame: -1 };
    style = selected;
    env.fastMode = frame % 7 === 0;
    env.previousLineEl = frame % 11 === 0 ? null : node;
    const active = !env.fastMode && env.previousLineEl;
    const before = reads, time = choose(120000);
    events.length = 0;
    env.runFrameEffects(time);
    assert.equal(reads - before, active ? 1 : 0);
    assert.deepEqual(events.map((event) => event.name), active ? ['stagger', ...selected.effects.filter((name) => effects.has(name))] : []);
    assert.ok(events.every((event) => event.node === node && event.time === time && event.selected === selected));
  }
});

test('columnflow placement has the same geometry and early fades as the pre-optimization planner', () => {
  const { createHash } = require('node:crypto');
  const choose = randomFor(0x5e7e45fc);
  const digest = createHash('sha256');
  const sizes = [[720, 480], [1080, 1920], [1920, 1080], [1920, 480]];
  let plansTested = 0, earlyFades = 0;
  for (const placement of ['left', 'right', 'split']) {
    for (const variant of ['sen', 'fuda']) {
      for (const [width, height] of sizes) {
        const { template, context } = motionTemplate('columnflow', {
          innerWidth: width, innerHeight: height,
          document: { body: fakeNode(), documentElement: fakeNode(), createElement: () =>
            Object.assign(fakeNode(), { clientWidth: width, clientHeight: height }) },
        }, '  window.planColumns = buildPlans;');
        Object.assign(context.document.body.dataset, { columnflowPlacement: placement, columnflowVariant: variant });
        template.mount(fakeNode());
        for (const keep of [2, 4, 6]) {
          for (const font of [22, 36]) {
            const lines = Array.from({ length: 9 + choose(7) }, (_, i) => ({
              time: 1000 + i * 4500 + choose(250), duration: 1100 + choose(2600),
              text: '風吹把河谷點亮'.repeat(1 + choose(7)) + (i % 3 ? '' : ' Paper Lantern 24'),
            }));
            const plans = context.planColumns(lines, font, keep);
            assert.equal(plans.length, lines.length);
            for (const plan of plans) {
              plansTested += 1;
              const { ord, box, scale, hideAt } = plan;
              const { left, top, width, height } = box;
              assert.ok([left, top, width, height, scale].every(Number.isFinite));
              assert.ok(hideAt === Infinity || (hideAt > ord && hideAt - ord < keep));
              if (hideAt !== Infinity) earlyFades += 1;
              digest.update(JSON.stringify([ord, plan.side, left, top, width, height, scale, hideAt]));
            }
          }
        }
      }
    }
  }
  assert.ok(plansTested > 1400);
  assert.ok(earlyFades > 0);
  const hash = digest.digest('hex');
  // Captured with 5e7e45fc's parent using the same fixture and seed.
  assert.equal(hash, '1902c4c2b9f4d9a136f4d472b6f09b7e9b1736cac9922160523c9ff8d6ccd51e');
});

test('Aura keeps the same word nodes and animation phase when the mounted stage shrinks', () => {
  function stage(width, height) {
    let observer;
    let now = 0;
    const { template, context } = motionTemplate('aura', {
      performance: { now: () => now },
      ResizeObserver: class {
        constructor(cb) { observer = this; this.cb = cb; }
        observe(target) { this.target = target; }
        disconnect() { this.disconnected = true; }
      },
    });
    let measured = 0;
    vm.runInContext('LyricMotion', context).measureCharOffsets = (text, font) => {
      measured++;
      const px = parseFloat(font.split(' ')[1]);
      return Array.from({ length: Array.from(text).length + 1 }, (_, i) => i * px);
    };
    const text = '遠處的星光映在安靜的湖面';
    const lines = [{ text, time: 1000, duration: 8400,
      words: Array.from(text, (text, i) => ({ text, start: i * 700, duration: 700 })) }];
    const ctx = { getLyrics: () => lines, isFastMode: () => false };
    const container = fakeNode();
    template.mount(container, ctx);
    const root = container.children[0];
    Object.assign(root, { clientWidth: width, clientHeight: height, isConnected: true });
    template.onLineChange(-1, 0, ctx);
    const line = root.children.find(el => el.className === 'aura-line');
    const words = () => line.children.filter(el => el.className === 'ms-word');
    return {
      frame(t) { now += 16; template.onFrame(t, ctx); },
      measured: () => measured,
      resize(w, h) {
        root.clientWidth = w;
        root.clientHeight = h;
        observer?.cb([{ target: root }]);
      },
      snapshot() {
        return [line.style.fontSize, line.style.opacity, line.style.transform, ...words().map(el => [
          el.children[0].textContent, el.style.visibility, el.style.transform, el.children[0].style.opacity,
          el.children[0].style.color, ...el.children[1].children.map(span => span.style.textShadow),
        ])];
      },
      nodes() { return [root.children.find(el => el.className === 'aura-line'), ...words()]; },
      close() {
        assert.equal(observer.target, root);
        template.destroy();
        assert.equal(observer.disconnected, true);
      },
    };
  }
  const resized = stage(1044, 504);
  const fixed = stage(468, 252);
  const nodes = resized.nodes();
  for (let t = 1000; t <= 5450; t += 16) { resized.frame(t); fixed.frame(t); }
  const before = resized.snapshot();
  assert.notDeepEqual(before, fixed.snapshot());
  const initial = resized.measured();
  resized.resize(0, 0);
  assert.equal(resized.measured(), initial);
  assert.deepEqual(resized.snapshot(), before);
  resized.resize(468, 252);
  assert.deepEqual(resized.snapshot(), fixed.snapshot()); // no new frame while paused
  resized.nodes().forEach((node, i) => assert.equal(node, nodes[i]));
  const after = resized.measured();
  assert.ok(after > initial);
  resized.resize(468, 252);
  assert.equal(resized.measured(), after);
  resized.frame(5460);
  fixed.frame(5460);
  assert.deepEqual(resized.snapshot(), fixed.snapshot());
  resized.close();
  resized.resize(920, 550);
  assert.deepEqual(resized.snapshot(), fixed.snapshot());
  fixed.close();
});

test('particle callbacks skip detached glyphs and columnflow fits the measured line inside its planned box', () => {
  const choose = randomFor(0x33e45024);
  const source = read('karaoke.js');
  const start = source.indexOf('  // ─── particle:');
  const end = source.indexOf('  // ─── glitch:', start);
  assert.ok(start >= 0 && end > start);
  let effect, jobs = [], completions = [];
  const container = fakeNode();
  container.querySelectorAll = () => container.children;
  container.getBoundingClientRect = () => ({ left: 10, top: 20 });
  const gsap = {
    fromTo: noop,
    delayedCall: (_delay, fn) => jobs.push(fn),
    timeline: () => ({ fromTo: () => ({ to: (_el, options) => completions.push(options.onComplete) }) }),
  };
  vm.runInNewContext(source.slice(start, end), {
    registerEffect: (item) => { effect = item; }, gsap, activeColor: (v) => v,
    containerEl: container, document: { createElement: fakeNode }, parsedLyrics: [], currentLineIndex: 0,
  });
  const { context } = motionTemplate('columnflow', {}, '  window.placeRenderedColumn = placeColumn;');
  for (let run = 0; run < 136; run += 1) {
    const chars = Array.from({ length: 2 + choose(24) }, () => ({
      isConnected: true,
      getBoundingClientRect() {
        assert.equal(this.isConnected, true);
        return { left: 50, top: 70, width: 18, height: 20 };
      },
    }));
    const selectedNode = { querySelectorAll: (selector) => selector === '.phonetic-line' ? [] : chars };
    jobs = [];
    completions = [];
    const parameters = { animation: { lineEnter: { duration: 0.2 }, wordActive: {} } };
    effect.onLineEnter(selectedNode, { time: 0 }, parameters);
    assert.equal(jobs.length, chars.length);
    for (const char of chars) char.isConnected = choose(3) !== 0;
    jobs.forEach((fn) => fn());
    assert.equal(container.children.length, chars.filter((char) => char.isConnected).length * 3);
    for (const particle of container.children) {
      assert.equal(particle.style.left, '49px');
      assert.equal(particle.style.top, '60px');
    }
    completions.forEach((complete) => complete());
    assert.equal(container.children.length, 0);

    const box = { left: choose(900), top: choose(500), width: 50 + choose(200), height: 50 + choose(300) };
    const base = 12 + choose(100);
    const el = { offsetWidth: 1 + choose(600), offsetHeight: 1 + choose(600), style: { fontSize: base + 'px' } };
    context.placeRenderedColumn(el, { box });
    assert.equal(el.style.left, box.left + 'px');
    assert.equal(el.style.top, box.top + 'px');
    const font = parseFloat(el.style.fontSize);
    assert.ok(font >= 8 && font <= base);
    if (font > 8) {
      assert.ok(el.offsetWidth * font / base <= box.width + 0.50001);
      assert.ok(el.offsetHeight * font / base <= box.height + 0.50001);
    }
  }
});

test('dialogue sticker reattachment ignores an in-flight catalogue from its previous mount', async () => {
  const requests = [];
  const events = new Map();
  const { template, context } = motionTemplate('typewriter', {
    requestAnimationFrame: (fn) => fn(),
    SocketClient: {
      on(event, fn) { assert.equal(events.has(event), false); events.set(event, fn); },
      off(event, fn) { assert.equal(events.get(event), fn); events.delete(event); },
    },
    fetch: () => new Promise((resolve) => requests.push((json) => resolve({ ok: true, json: async () => json }))),
  });
  const holder = fakeNode();
  const lines = [{ time: 1000, text: '合成前句' }, { time: 18000, text: '合成後句' }];
  const ctx = { getLyrics: () => lines };
  template.mount(holder, ctx);
  events.get('connection-change')(true);
  assert.equal(requests.length, 2, 'a disconnected output rediscovers the current gallery');
  template.destroy();
  assert.equal(events.size, 0, 'an unmounted template does not receive gallery events');
  template.mount(holder, ctx);
  assert.equal(requests.length, 3);
  requests[2]({ custom: [{ url: '/fresh' }] });
  await new Promise((resolve) => setImmediate(resolve));
  requests[1]({ custom: [{ url: '/stale-previous-mount' }] });
  await new Promise((resolve) => setImmediate(resolve));
  Object.assign(context.document.body.dataset, { twStickerEnabled: '1', twStickerGapMs: '6000' });
  template.onLyricsLoaded();
  template.onSeek(4500, ctx);
  const rendered = holder.children[0].children.filter((bubble) => bubble.className.split(' ').includes('tw-sticker')).map((bubble) => bubble.children[0].src);
  assert.deepEqual(rendered, ['/fresh']);
  template.destroy();
  assert.equal(events.size, 0);
});

test('dialogue stickers respect interlude size, source order, and the enabled setting through real template frames', async () => {
  const choose = randomFor(0xf46951f0);
  const requests = [];
  const events = new Map();
  const { template, context } = motionTemplate('typewriter', {
    requestAnimationFrame: (fn) => fn(),
    SocketClient: {
      on(event, fn) { assert.equal(events.has(event), false); events.set(event, fn); },
      off(event, fn) { assert.equal(events.get(event), fn); events.delete(event); },
    },
    fetch: (url, options) => {
      assert.equal(url, '/api/typewriter-stickers');
      assert.equal(options.cache, 'no-store');
      return new Promise((resolve) => requests.push((json) => resolve({ ok: true, json: async () => json })));
    },
  });
  const holder = fakeNode();
  let lines = [];
  const ctx = { getLyrics: () => lines };
  const stickers = () => holder.children[0].children
    .filter((bubble) => bubble.className.split(' ').includes('tw-sticker'))
    .map((bubble) => bubble.children[0].src);
  template.mount(holder, ctx);
  for (let i = 0; i < 12; i++) template.onSettings({ fontSize: 30 + i }, ctx);
  assert.equal(requests.length, 1, 'plain visual edits never reread the gallery');
  events.get('connection-change')(false);
  assert.equal(requests.length, 1);
  events.get('typewriter-stickers:changed')();
  assert.equal(requests.length, 2);
  requests[1]({ builtin: [{ id: 'new', url: '/new-1' }], custom: [{ url: '/new-2' }, { url: '/new-3' }] });
  await new Promise((resolve) => setImmediate(resolve));
  requests[0]({ builtin: ['/replaced'] });
  await new Promise((resolve) => setImmediate(resolve));

  for (let trial = 0; trial < 72; trial += 1) {
    const mode = trial % 4;
    const enabled = mode !== 3;
    const threshold = 6000 + choose(1500);
    const gap = mode === 0 ? threshold - 100
      : mode === 1 ? threshold + 1000
      : 16000 + choose(2500);
    Object.assign(context.document.body.dataset, { twStickerEnabled: enabled ? '1' : '0', twStickerGapMs: String(threshold) });
    const start = 1000 + choose(20000);
    const lyric = '字'.repeat(2 + choose(11));
    const end = start + lyric.length * 280, nextAt = end + gap;
    lines = [{ time: start, text: lyric }, { time: nextAt, text: '下一首句' }];
    template.onLyricsLoaded();
    template.onFrame(end + 1199, ctx);
    assert.deepEqual(stickers(), []);
    const shouldDraw = enabled && mode !== 0;
    const first = end + 1200;
    template.onFrame(first, ctx);
    assert.equal(stickers().length, shouldDraw ? 1 : 0);
    const second = first + Math.min(gap * 0.42, 7000);
    template.onFrame(second, ctx);
    const expected = mode === 2 ? 2 : shouldDraw ? 1 : 0;
    assert.equal(stickers().length, expected);
    const images = stickers();
    assert.ok(images.every((url) => ['/new-1', '/new-2', '/new-3'].includes(url)));
    assert.equal(new Set(images).size, images.length);
    template.onFrame(second + 100, ctx);
    assert.deepEqual(stickers(), images);
    template.onSeek(start, ctx);
    assert.deepEqual(stickers(), []);
    template.onSeek(second, ctx);
    assert.deepEqual(stickers(), images);
    template.onSeek(nextAt - 100, ctx);
    assert.deepEqual(stickers(), []);
  }
});

async function dialogueStickerFixture(raw, { duet = false, enabled = true } = {}) {
  const { template, context } = motionTemplate('typewriter', {
    requestAnimationFrame: (fn) => fn(),
    fetch: async (url) => {
      assert.equal(url, '/api/typewriter-stickers');
      return { ok: true, json: async () => ({ builtin: ['/test-sticker-1', '/test-sticker-2'] }) };
    },
  });
  shared.runInContext(context);
  const lines = context.SharedUtils.parseLrcLyrics(raw);
  assert.ok(lines.every((line) => line.duration === undefined && line.words.length === 0));
  if (duet) { lines[0].singer = 'a'; lines[1].singer = 'b'; }
  context.document.body.dataset.twStickerEnabled = enabled ? '1' : '0';
  const holder = fakeNode();
  const ctx = { getLyrics: () => lines, kernel: vm.runInContext('LyricMotion', context) };
  template.mount(holder, ctx);
  await new Promise((resolve) => setImmediate(resolve));
  template.onLyricsLoaded(lines, ctx);
  const bubbles = () => holder.children[0].children;
  const isSticker = (node) => node.className.split(' ').includes('tw-sticker');
  return {
    frame: (time) => template.onFrame(time, ctx),
    seek: (time) => template.onSeek(time, ctx),
    lyrics: () => bubbles().filter((node) => !isSticker(node)),
    stickers: () => bubbles().filter(isSticker).map((node) => node.children[0].src),
  };
}

const dialogueVisible = (bubble) => bubble.children[0].children
  .filter((glyph) => glyph.classList.contains('on')).map((glyph) => glyph.textContent).join('');
const dialoguePlain = '[00:01.00]春風吹過河邊小路\n[00:21.00]新的章節';

test('dialogue stickers do not freeze plain LRC between frames or reorder the lyrics', async () => {
  const on = await dialogueStickerFixture(dialoguePlain);
  const off = await dialogueStickerFixture(dialoguePlain, { enabled: false });
  for (const [time, expected, stickerCount] of [
    [4439, ['春風'], 0], [4440, ['春風'], 1],
    [11439, ['春風吹過河'], 1], [11440, ['春風吹過河'], 2],
    [13000, ['春風吹過河'], 2], [18750, ['春風吹過河邊小路'], 2],
    [21000, ['春風吹過河邊小路', '新'], 2],
  ]) {
    on.frame(time);
    off.frame(time);
    assert.equal(on.stickers().length, stickerCount, 'sticker threshold at ' + time);
    assert.deepEqual(off.stickers(), []);
    assert.deepEqual(off.lyrics().map(dialogueVisible), expected, 'no-sticker control at ' + time);
    assert.deepEqual(on.lyrics().map(dialogueVisible), expected, 'lyrics at ' + time);
  }
  assert.deepEqual(on.stickers(), ['/test-sticker-1', '/test-sticker-2']);
});

test('dialogue stickers do not intercept sealing a skipped-ahead plain LRC bubble or a rewind', async () => {
  const f = await dialogueStickerFixture(dialoguePlain);
  f.frame(4440);
  const [old] = f.lyrics();
  assert.equal(dialogueVisible(old), '春風');
  assert.equal(f.stickers().length, 1);
  f.frame(21000);
  assert.equal(f.lyrics()[0], old);
  assert.deepEqual(f.lyrics().map(dialogueVisible), ['春風吹過河邊小路', '新']);
  assert.equal(old.classList.contains('tw-done'), true);
  assert.equal(old.children[0].children.some((glyph) => glyph.classList.contains('tw-current')), false);
  f.seek(3500);
  assert.notEqual(f.lyrics()[0], old);
  assert.deepEqual(f.lyrics().map(dialogueVisible), ['春風']);
  assert.deepEqual(f.stickers(), []);
  f.frame(4440);
  f.frame(13000);
  assert.deepEqual(f.lyrics().map(dialogueVisible), ['春風吹過河']);
  f.seek(21000);
  assert.deepEqual(f.lyrics().map(dialogueVisible), ['春風吹過河邊小路', '新']);
  assert.equal(dialogueVisible(old), '春風吹過河邊小路');
});

test('dialogue stickers preserve both singer sides and finish the duet in source order', async () => {
  const raw = '[00:01.00]春風吹過河邊小路\n[00:01.10]秋雨落在屋頂邊緣\n[00:21.00]新的章節';
  const f = await dialogueStickerFixture(raw, { duet: true });
  f.frame(1000);
  f.frame(1100);
  const [a, b] = f.lyrics();
  assert.match(a.className, /tw-right/);
  assert.match(b.className, /tw-left/);
  f.frame(4539);
  assert.equal(f.stickers().length, 0);
  f.frame(4540);
  assert.equal(f.stickers().length, 1);
  assert.equal(dialogueVisible(b), '秋雨');
  f.frame(13000);
  assert.deepEqual(f.stickers(), ['/test-sticker-1', '/test-sticker-2']);
  assert.equal(dialogueVisible(b), '秋雨落在屋');
  f.frame(21000);
  assert.equal(f.lyrics()[0], a);
  assert.equal(f.lyrics()[1], b);
  assert.deepEqual(f.lyrics().map(dialogueVisible), ['春風吹過河邊小路', '秋雨落在屋頂邊緣', '新']);
  assert.equal(a.classList.contains('tw-done'), true);
  assert.equal(b.classList.contains('tw-done'), true);
});

function historySettingsFixture() {
  const f = displayFixture('', null, { historyMotion: true });
  const history = f.element('lyrics-history');
  history.querySelectorAll = (selector) => selector === '.lyrics-history-line'
    ? history.children.filter(node => node.className === 'lyrics-history-line') : [];
  const setting = count => f.send('lyric-settings:update', { template: 'classic', historyLines: count });
  const advance = index => f.engine.update(index * 1000 + 100);
  setting(4);
  f.send('play:track', { id: 'synthetic-history', autoplay: false,
    parsedLyrics: Array.from({ length: 12 }, (_, i) => ({ time: i * 1000, text: 'Synthetic row ' + i })) });
  f.engine.setFastMode(true);
  for (let i = 0; i <= 4; i++) advance(i);
  assert.equal(history.children.length, 4);
  return { f, history, setting, advance };
}

test('Classic history limit decreases immediately on a paused OBS source without replacing active or surviving lines', () => {
  const { f, history, setting, advance } = historySettingsFixture();
  const prior = history.children.slice();
  const active = f.element('lyrics-active').children[0];
  const frames = f.frames.length;
  setting(3);
  assert.equal(history.children.length, 3);
  history.children.forEach((row, i) => assert.equal(row, prior[i + 1]));
  assert.equal(f.element('lyrics-active').children[0], active);
  assert.equal(f.frames.length, frames, 'no transport frame or lyric animation is replayed');
  assert.ok(f.killedHistoryTweens.includes(prior[0]), 'retired line animation is cancelled');
  setting(3);
  assert.equal(history.children.length, 3);
  history.children.forEach((row, i) => assert.equal(row, prior[i + 1], 'unchanged setting leaves live nodes alone'));
  for (let i = 5; i <= 8; i++) {
    advance(i);
    f.finishHistoryTweens();
    assert.equal(history.children.length, 3);
  }
  // Increasing a count permits new history naturally; it does not fabricate missing rows.
  setting(4);
  advance(9);
  f.finishHistoryTweens();
  assert.equal(history.children.length, 4);
});

test('Classic history zero immediately hides old lyrics and never paints a previous line at a later cue', () => {
  const { f, history, setting, advance } = historySettingsFixture();
  // One extra row can still be present while its exit animation is finishing.
  advance(5);
  assert.equal(history.children.length, 5);
  setting(0);
  assert.equal(history.children.length, 0);
  const active = f.element('lyrics-active').children[0];
  f.finishHistoryTweens();
  assert.equal(history.children.length, 0, 'cancelled exit cannot affect the current row');
  assert.equal(f.element('lyrics-active').children[0], active);
  for (let i = 6; i <= 9; i++) {
    advance(i);
    assert.equal(history.children.length, 0, 'zero must not briefly show a previous lyric');
  }
  setting(1);
  advance(10);
  f.finishHistoryTweens();
  assert.equal(history.children.length, 1);
});

test('Pulse clears already exiting rows on rewind or lyric replacement, not on a natural transition', () => {
  const makeElement = (tag) => {
    const el = fakeNode();
    el.querySelectorAll = (selector) => el.children.flatMap(child => {
      const include = selector === '*' || selector === '.' + child.className;
      return (include ? [child] : []).concat(child.querySelectorAll(selector));
    });
    if (tag === 'canvas') el.getContext = () => ({ measureText: text => ({ width: text.length * 10 }) });
    return el;
  };
  const fades = new Set(), killed = new Set();
  const { template } = motionTemplate('pulse', {
    document: { body: makeElement(), documentElement: makeElement(), createElement: makeElement },
    LyricWordEngine: {
      startBreathing: () => ({ kill:noop }), animateLineEnter:noop, snapWordStates:noop,
      createWord({text}) { const el=makeElement(); el.className='gw-word'; el.textContent=text; return {el,tweens:[]}; },
      destroyWords(states) { states.forEach(({el})=>el.remove()); },
      animateLineExit(line) { fades.add(line); },
    },
    gsap: {
      set:noop, fromTo:noop,
      killTweensOf(target) {
        if (Array.isArray(target)) target.forEach(el=>killed.add(el));
        else { killed.add(target); fades.delete(target); }
      },
    },
  });
  const host = makeElement();
  let lyrics = [1000,4500,8400].map((time,i)=>({time,text:['甲','乙','丙'][i]}));
  let line = 0;
  const ctx = { getLyrics:()=>lyrics, getLineIndex:()=>line, isFastMode:()=>false };
  template.mount(host, ctx);
  const root = host.children[0];
  const shown = () => root.querySelectorAll('.pulse-line');
  const guide = root.querySelectorAll('.stage-safe-zone-guide')[0];
  template.onLineChange(-1,0,ctx);
  template.onLineChange(0,1,ctx);
  const [outgoing, current] = shown();
  assert.equal(fades.has(outgoing),true);
  assert.ok(current);
  assert.equal(shown().length,2);
  // Both outgoing animations are still live if playback rapidly crosses another line.
  template.onLineChange(1,2,ctx);
  assert.equal(fades.size,2);
  const oldRail=outgoing.querySelectorAll('.pulse-sand-rail')[0];
  template.onSeek(2200,ctx);
  assert.deepEqual(shown().map(row=>row.querySelectorAll('.gw-word').map(word=>word.textContent).join('')),['甲']);
  assert.equal(fades.size,0);
  assert.ok(killed.has(outgoing) && killed.has(current) && killed.has(oldRail));
  assert.equal(root.querySelectorAll('.stage-safe-zone-guide')[0],guide);

  template.onLineChange(0,1,ctx);
  assert.equal(fades.size,1);
  lyrics=[{time:500,text:'新'}];
  template.onLyricsLoaded(lyrics,ctx);
  assert.deepEqual(shown(),[]);
  assert.equal(fades.size,0);
  template.onSeek(600,ctx);
  assert.deepEqual(shown().map(row=>row.querySelectorAll('.gw-word').map(word=>word.textContent).join('')),['新']);
  template.onLyricsLoaded([],ctx);
  assert.deepEqual(shown(),[]);
  assert.equal(root.querySelectorAll('.stage-safe-zone-guide')[0],guide);
  template.destroy();
  assert.equal(host.children.length,0);
});

test('KTV rewraps on relevant late font load without disturbing other measurements', () => {
  const input = 'I will sing in the quiet light';
  const lines = [{ time: 1000, text: input, duration: 12000 }];
  const ctx = { getLyrics: () => lines, getCurrentTimeMs: () => 1400 };
  const family = '"Synthetic Web, One", serif';
  const events = new Map();
  let width = 20, measurements = 0;
  const { template, context } = motionTemplate('ktv', {
    document: {
      body: fakeNode(), documentElement: fakeNode(),
      createElement(tag) {
        if (tag !== 'canvas') return fakeNode();
        return { getContext: () => ({ measureText: () => { measurements++; return { width }; } }) };
      },
      fonts: { addEventListener: (name, fn) => events.set(name, fn) },
    },
    getComputedStyle: () => ({ getPropertyValue: (name) => name === '--display-font-family' ? family : '' }),
  }, '', false);
  const emit = (finished) => events.get('loadingdone')?.({ fontfaces: [{ family: finished }] });
  const measureOther = vm.runInContext('LyricMotion.measureCharOffsets', context);
  const other = measureOther(input, '900 66.56px ' + family);
  const root = fakeNode();
  function mount() {
    template.mount(root, ctx);
    template.onLyricsLoaded(lines, ctx);
    template.onSeek(1400, ctx);
  }
  const currentText = () => root.children[0].children[0].children[0].textContent;
  mount();
  assert.equal(currentText(), input);
  width = 48;
  const before = measurements;
  emit('Some Other Family');
  assert.equal(measurements, before, 'unrelated fonts do not remeasure the visible lyrics');
  assert.equal(currentText(), input);
  emit('Synthetic Web, One');
  assert.ok(measurements > before);
  const wrapped = currentText();
  assert.ok(input.startsWith(wrapped + ' '), 'the newly wider font wraps the current line');
  assert.strictEqual(measureOther(input, '900 66.56px ' + family), other, 'other layouts keep their cache scope');

  template.destroy();
  width = 20;
  emit('Synthetic Web, One');
  mount();
  assert.equal(currentText(), input, 'switching back uses the face that loaded while KTV was unmounted');
  template.destroy();
});

test('dialogue stickers wait for explicit sung timing without dropping the end of a bubble', async () => {
  const { template, context } = motionTemplate('typewriter', {
    requestAnimationFrame: (fn) => fn(),
    fetch: async () => ({ ok: true, json: async () => ({ builtin: [{ id: 'one', url: '/one' }] }) }),
  });
  const holder = fakeNode();
  let lines = [];
  const kernel = vm.runInContext('LyricMotion', context);
  const ctx = { getLyrics: () => lines, kernel };
  const bubbles = () => holder.children[0].children;
  const stickers = () => bubbles().filter((bubble) => bubble.className.includes('tw-sticker')).length;
  const firstVisible = () => bubbles()[0].children[0].children
    .filter((glyph) => glyph.classList.contains('on')).map((glyph) => glyph.textContent).join('');
  template.mount(holder, ctx);
  await new Promise((resolve) => setImmediate(resolve));

  const text = '春風慢慢唱';
  const words = [...text].map((glyph, i) => ({ text: glyph, start: [0, 1800, 3400, 4800, 5900][i], duration: 900 }));
  for (const [line, nextMs, firstStickerAt] of [
    [{ text, duration: 6800, words }, 12000, null], // 短於 6 秒
    [{ text, duration: 6800, words }, 13800, 9000], // 剛好第 6 秒
    [{ text, words }, 15500, 9000], // 只有逐字知道真正唱多久
    [{ text, duration: 6800 }, 15500, 9000], // SRT/VTT 式有行結束、無逐字
    [{ text, duration: 3000, words }, 15500, 9000], // 不採信比最後字更早的行尾
  ]) {
    lines = [{ time: 1000, ...line }, { time: nextMs, duration: 1500, text: '新章' }];
    template.onLyricsLoaded();
    template.onFrame(1000, ctx);
    template.onFrame(4299, ctx);
    assert.equal(stickers(), 0, '並非真間奏，不可提前跳出');
    template.onFrame(7300, ctx);
    assert.equal(firstVisible(), text);
    template.onFrame(8999, ctx);
    assert.equal(stickers(), 0);
    template.onFrame(9000, ctx);
    assert.equal(stickers(), firstStickerAt == null ? 0 : 1);
    template.onSeek(5300, ctx);
    assert.equal(stickers(), 0);
    template.onSeek(9160, ctx);
    assert.equal(stickers(), firstStickerAt == null ? 0 : 1);
  }

  // 兩聲部都只有句首：不得拿另一聲部的字數估算覆蓋原本較晚一句的貼圖時間。
  lines = [
    { time: 1000, text: '甲'.repeat(16), singer: 'a' },
    { time: 1150, text: '乙', singer: 'b' },
    { time: 10200, text: '結尾' },
  ];
  template.onLyricsLoaded();
  template.onFrame(1250, ctx);
  template.onFrame(2629, ctx);
  assert.equal(stickers(), 0);
  template.onFrame(2630, ctx);
  assert.equal(stickers(), 1);

  // 同時起唱：較早開始的甲仍唱到 9 秒，不可只看較短的乙。
  for (const [nextMs, expected] of [[14000, 0], [16000, 1]]) {
    lines = [
      { time: 1000, text: '甲仍在唱', singer: 'a', duration: 8000 },
      { time: 1200, text: '乙已唱完', singer: 'b', duration: 1000 },
      { time: nextMs, text: '結尾' },
    ];
    template.onLyricsLoaded();
    template.onFrame(1230, ctx);
    template.onFrame(9999, ctx);
    assert.equal(stickers(), 0);
    template.onFrame(10200, ctx);
    assert.equal(stickers(), expected);
  }
});
