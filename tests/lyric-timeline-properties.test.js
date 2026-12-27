'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = (file) => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8');
const sharedUtils = new vm.Script(source('shared-utils.js'), { filename: 'shared-utils.js' });
const karaoke = new vm.Script(source('karaoke.js') + '\nKaraokeEngine', { filename: 'karaoke.js' });
const { sanitizeParsedLyrics } = require('../server/utils/track-schema');

function fixture() {
  const templates = new Map();
  let visible = null;
  let seeks = 0;
  let frameCount = 0;
  const context = vm.createContext({
    console: { log() {}, warn: assert.fail },
    document: { body: { className: '', classList: { add() {} } } },
    LyricTemplates: {
      register(template) { templates.set(template.id, template); },
      get(id) { return templates.get(id); },
      has(id) { return templates.has(id); },
    },
  });
  context.window = context;
  sharedUtils.runInContext(context);
  const engine = karaoke.runInContext(context);
  context.LyricTemplates.register({
    id: 'probe',
    onLyricsLoaded() { visible = null; },
    onSeek() { seeks += 1; },
    onFrame(_time, ctx) {
      frameCount += 1;
      visible = ctx.getLyrics()[ctx.getLineIndex()]?.text ?? null;
    },
  });
  engine.setTraditional(false);
  engine.setTemplate('probe');
  return {
    utils: context.SharedUtils,
    engine,
    visible: () => visible,
    seeks: () => seeks,
    frameCount: () => frameCount,
  };
}

function driftCueFixture(lines) {
  let template;
  const node = () => ({
    clientWidth: 640, style: {}, children: [], setAttribute() {}, classList: { add() {} },
    appendChild(el) { this.children.push(el); el.parentNode = this; },
    removeChild(el) { this.children.splice(this.children.indexOf(el), 1); },
    querySelectorAll(sel) { return this.children.flatMap(el => [
      ...(sel === '*' || el.className?.split(' ').includes(sel.slice(1)) ? [el] : []),
      ...el.querySelectorAll(sel),
    ]); },
    getContext() { return { measureText(char) { return { width: /\s/.test(char) ? 34 : 55 }; } }; },
  });
  const apply = (target, props) => (Array.isArray(target) ? target : [target]).forEach(el => Object.assign(el.style, props));
  const sandbox = vm.createContext({
    document: { createElement: node, documentElement: node(), body: { dataset: {} } },
    window: { innerWidth: 640 },
    LyricTemplates: { register(value) { template = value; } },
    gsap: { set: apply, to: apply, killTweensOf() {} },
  });
  for (const name of ['lyric-motion-kernel.js', 'lyric-template-settings.js', 'lyric-template-drift.js']) {
    vm.runInContext(source(name), sandbox);
  }
  const root = node();
  const ctx = { getLyrics: () => lines, getLineIndex: () => 0, isFastMode: () => false };
  template.mount(root, ctx);
  template.onLineChange(-1, 0, ctx);
  const views = () => root.querySelectorAll('.drift-seg')
    .map(el => ({ text: el.children.map(char => char.textContent || '').join(''), shown: el.style.opacity === 1 }));
  return { frame(ms) { template.onFrame(ms, ctx); return views(); }, seek(ms) { template.onSeek(ms, ctx); return views(); } };
}
const driftCueText = '風停以後仍有微光　我們在這裡慢慢唱';
const driftNext = { time: 18000, text: '接下來的第二行' };

test('Drift finishes revealing an explicit SRT or WebVTT cue before the instrumental gap', () => {
  const { autoParseLyrics } = require('../server/services/lrc-parser');
  const formats = [
    '1\n00:00:05,000 --> 00:00:08,000\n' + driftCueText + '\n\n2\n00:00:18,000 --> 00:00:21,000\n接下來的第二行',
    'WEBVTT\n\n00:00:05.000 --> 00:00:08.000\n' + driftCueText + '\n\n00:00:18.000 --> 00:00:21.000\n接下來的第二行',
  ];
  for (const raw of formats) {
    const { lines } = autoParseLyrics(raw);
    assert.deepEqual(lines.map(({ time, duration }) => [time, duration]), [[5000, 3000], [18000, 3000]]);
    const { frame, seek } = driftCueFixture(lines);
    assert.deepEqual(frame(5000).map(view => view.shown), [true, false, false]);
    assert.deepEqual(frame(6700).map(view => view.shown), [true, true, true]);
    assert.deepEqual(seek(5100).map(view => view.shown), [true, false, false]);
    assert.deepEqual(seek(7999).map(view => view.shown), [true, true, true]);
  }
});

test('Drift keeps plain, malformed, overlapping, and word-timed rows on the existing reveal clock', () => {
  const line = { time: 5000, text: driftCueText };
  const cases = [
    line, { ...line, duration: 0 }, { ...line, duration: NaN }, { ...line, duration: Infinity },
    { ...line, duration: -100 }, { ...line, duration: 14000 },
    { ...line, duration: 3000, words: [{ text: driftCueText, start: 0, duration: 3000 }] },
  ];
  for (const first of cases) {
    const { seek } = driftCueFixture([first, { ...driftNext }]);
    assert.deepEqual(seek(6700).map(view => view.shown), [true, false, false]);
    assert.deepEqual(seek(7999).map(view => view.shown), [true, true, false]);
    assert.deepEqual(seek(12300).map(view => view.shown), [true, true, true]);
  }
});

test('Drift uses a valid explicit end for the final split cue and for a short split cue', () => {
  const line = { time: 5000, text: driftCueText, duration: 3000 };
  assert.deepEqual(driftCueFixture([line]).seek(6700).map(view => view.shown), [true, true, true]);
  assert.deepEqual(driftCueFixture([{ ...line, duration: 700 }, { ...driftNext }])
    .seek(5500).map(view => view.shown), [true, true, true]);
});

function seededRandom() {
  let state = 0x5e41206;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

// A direct scan over the input also defines ties: the last row at a time wins.
function expectedLine(lines, time) {
  let line = null;
  for (const candidate of lines) {
    if (candidate && Number.isFinite(candidate.time) && candidate.time <= time
        && (!line || candidate.time >= line.time)) {
      line = candidate;
    }
  }
  return line;
}

test('Karaoke follows stable timeline order for shuffled stored lyrics and mixed playback/seeks', () => {
  const { engine, visible } = fixture();
  const pick = seededRandom();
  for (let run = 0; run < 48; run += 1) {
    const count = 18 + pick(70);
    const rows = Array.from({ length: count }, (_, i) => ({
      time: (1 + pick(18)) * 1000,
      text: 'row ' + i,
    }));
    // State restoration sanitizes these rows but has historically preserved their incoming order.
    const storedRows = sanitizeParsedLyrics(rows);
    assert.deepEqual(storedRows.map((line) => line.time), rows.map((line) => line.time));
    engine.loadLyrics('', 'lrc', storedRows);
    const times = [0, 1000, 19999, 0, ...Array.from({ length: 80 }, () => pick(21) * 1000 + pick(250))];
    for (const time of times) {
      engine.update(time);
      assert.equal(visible(), expectedLine(rows, time)?.text ?? null, 'run ' + run + ', time ' + time);
    }
    assert.deepEqual(storedRows.map((line) => line.text), rows.map((line) => line.text));
  }
});

test('only finite timestamps participate, with stable ties and a last-line lookup', () => {
  const { engine, visible, utils } = fixture();
  const first = { time: 4000, text: 'first at 4000' };
  const last = { time: 4000, text: 'last at 4000' };
  const earlier = { time: 1000, text: 'earlier' };
  const rows = [first, null, { time: NaN, text: 'invalid' }, earlier, last, { time: Infinity, text: 'invalid' }];
  const ordered = utils.orderedLyricLines(rows);
  assert.deepEqual(Array.from(ordered), [earlier, first, last]);
  assert.equal(ordered[1], first);
  assert.equal(rows[0], first);
  assert.equal(utils.findLyricLineIndex(ordered, -1, 0), -1);
  assert.equal(utils.findLyricLineIndex(ordered, NaN, 2), -1);
  for (const hint of [-1, 0, 1, 2, 3, 100]) {
    assert.equal(utils.findLyricLineIndex(ordered, 4000, hint), 2);
  }

  engine.loadLyrics('', 'lrc', rows);
  engine.update(1500);
  assert.equal(visible(), 'earlier');
  engine.update(4000);
  assert.equal(visible(), 'last at 4000');
});

test('incomplete parsed lyrics still fall back to the complete original text', () => {
  const { engine, visible } = fixture();
  engine.loadLyrics('[00:01]First line\n[00:04]Second line', 'lrc', [
    { time: 1000, text: 'Partial old parse' }, null,
  ]);
  engine.update(1100);
  assert.equal(visible(), 'First line');
  engine.update(4100);
  assert.equal(visible(), 'Second line');
});

test('Karaoke filters only small, single-line clock jumps and resumes after a genuine seek', () => {
  const { engine, visible, seeks } = fixture();
  engine.loadLyrics('', 'lrc', [1000, 2000, 2100, 4000].map((time) => ({ time, text: String(time) })));
  engine.update(2120);
  assert.equal(visible(), '2100');
  const before = seeks();
  engine.update(2070);
  assert.equal(visible(), '2100');
  assert.equal(seeks(), before);

  engine.update(1950);
  assert.equal(visible(), '1000');
  assert.equal(seeks(), before + 1);
  engine.update(4100);
  engine.setFastMode(true);
  engine.update(3700);
  assert.equal(visible(), '4000');
  engine.update(3500);
  assert.equal(visible(), '2100');
  assert.equal(seeks(), before + 2);
});

test('ending a song clears registry templates and stale frames cannot redraw it', () => {
  const { engine, visible, frameCount } = fixture();
  engine.loadLyrics('', 'lrc', [{ time: 1000, text: 'old' }]);
  engine.update(1000);
  assert.equal(visible(), 'old');
  engine.clearDisplay({ hard: true });
  const count = frameCount();
  engine.update(1000);
  assert.equal(visible(), null);
  assert.equal(engine.getLyrics().length, 0);
  assert.equal(frameCount(), count);
  engine.loadLyrics('', 'lrc', [{ time: 1000, text: 'new' }]);
  engine.update(1000);
  assert.equal(visible(), 'new');
});

test('late romanization attaches by original text and timestamp after a song changes', () => {
  const { engine } = fixture();
  const pick = seededRandom();
  for (let run = 0; run < 24; run += 1) {
    const time = pick(12) * 1000;
    const oldText = 'old ' + run;
    const newText = 'new ' + run;
    engine.loadLyrics('', 'lrc', [{ time, text: oldText }]);
    engine.loadLyrics('', 'lrc', [{ time, text: newText }]);
    engine.updateRomanization([
      { time, text: oldText, phonetic: 'old reading' },
      { time: time + 1, text: newText, phonetic: 'wrong time' },
    ]);
    assert.equal(engine.getLyrics()[0].phonetic, undefined);
    engine.updateRomanization([{ time, text: newText, phonetic: 'matching reading' }]);
    assert.equal(engine.getLyrics()[0].phonetic, 'matching reading');
  }
});

test('Drift rewinds only future segments in the same line, tolerating clock jitter outside fast mode', () => {
  let drift;
  const killed = new Set();
  const node = () => ({
    style: {}, children: [], setAttribute() {},
    appendChild(el) { this.children.push(el); },
    querySelectorAll(s) { return this.children.filter(el => s === '*' || s === '.' + el.className); },
  });
  const each = (els, fn) => (Array.isArray(els) ? els : [els]).forEach(fn);
  const set = (els, pose) => each(els, el => Object.assign(el.style, pose));
  vm.runInNewContext(source('lyric-template-drift.js'), {
    document: { createElement: node }, LyricTemplateSettings: { STAGE_SAFE: [] },
    LyricTemplates: { register(t) { drift = t; } },
    LyricMotion: {
      clamp: (x, min, max) => Math.min(max, Math.max(min, x)),
      layoutViewport: () => ({ width: 640 }), measureCharOffsets: s => [0, s.length * 120],
      splitSentenceSegments: () => ['AB', 'CD'], ensureWordTimings: () => [],
    },
    gsap: { set, to: set, killTweensOf: els => each(els, el => killed.add(el)) },
  });
  const root = node();
  const ctx = { getLyrics: () => [{ text: 'ABCD', time: 1000 }, { text: 'E', time: 5000 }], isFastMode: () => false };
  drift.mount(root, ctx);
  drift.onLineChange(-1, 0, ctx);
  const stack = root.children[0].children[0];
  const [a, b] = stack.children;
  const frame = (ms, fast = false) => drift.onFrame(ms, { ...ctx, isFastMode: () => fast });
  frame(2749);
  assert.equal(b.style.opacity, 0);
  frame(2750); // second half starts at 3000, with the original 250 ms lead
  assert.equal(b.style.opacity, 1);
  frame(2251);
  assert.equal(b.style.opacity, 1);
  frame(2750);
  frame(2250);
  assert.equal(b.style.opacity, 0);
  assert.ok(killed.has(b) && b.children.every(el => killed.has(el) && el.style.opacity === 0));
  assert.ok(!killed.has(a) && a.children.every(el => !killed.has(el)));
  assert.equal(a.style.opacity, 1);
  frame(2750);
  assert.equal(b.style.duration, 0.55);
  assert.equal(b.style.opacity, 1);
  frame(2749, true);
  assert.equal(b.style.opacity, 0);
  frame(2750, true);
  assert.equal(b.style.opacity, 1);
  assert.equal(b.style.duration, 0);
  assert.equal(stack.children[0], a);
  assert.equal(stack.children[1], b);
});

function prompterFixture({ loadFont = async () => ({ family: 'LocalInternal' }) } = {}) {
  const styles = new Map();
  const stored = new Map([['es-prompter-appearance', '{"showRomaji":true}']]);
  const listeners = new Map();
  const elements = new Map();
  const makeElement = () => ({
    options: [],
    appendChild() {},
    events: new Map(),
    style: { setProperty: (key, value) => styles.set(key, value) },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, listener) { this.events.set(name, listener); },
    setAttribute() {},
  });
  const lyricView = makeElement();
  let rows = [];
  Object.defineProperty(lyricView, 'innerHTML', {
    set(html) {
      this.html = html;
      rows = Array.from(html.matchAll(/class="pt-line" data-index="\d+">\s*<div class="pt-line-text">([^<]*)/g), ([, text]) => {
        const classes = new Set();
        return {
          text, classes,
          classList: {
            add: (...names) => names.forEach((name) => classes.add(name)),
            remove: (...names) => names.forEach((name) => classes.delete(name)),
          },
          scrollIntoView() {},
        };
      });
    },
  });
  lyricView.querySelector = (selector) => rows[Number(selector.match(/\d+/)?.[0])] || null;
  lyricView.querySelectorAll = () => rows.filter(({ classes }) => classes.has('pt-line--active') || classes.has('pt-line--next'));
  elements.set('pt-lyrics', lyricView);

  const context = vm.createContext({
    console: { log() {} },
    getComputedStyle: () => ({ getPropertyValue: key => key === '--text' ? '#EDEBE4' : '' }),
    document: {
      documentElement: makeElement(),
      body: makeElement(),
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeElement());
        return elements.get(id);
      },
      createElement: makeElement,
      createDocumentFragment: makeElement,
      querySelector: () => null,
      addEventListener() {},
    },
    localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    ElitesandFontAssets: { isAssetId: Boolean, load: loadFont },
    fetch: async () => ({ json: async () => ({
      success: true, fonts: ['Local A', 'Local B'],
      assets: { 'Local A': { id: 'asset-a' }, 'Local B': { id: 'asset-b' } },
    }) }),
    performance: { now: () => 0 },
    SocketClient: {
      init() {},
      on(event, listener) { listeners.set(event, listener); },
      sendWithCallback() {},
    },
    addEventListener() {},
  });
  context.window = context;
  sharedUtils.runInContext(context);
  vm.runInContext(source('playlist-state.js'), context);
  vm.runInContext(source('prompter.js'), context);
  return {
    send: (event, data) => listeners.get(event)(data),
    active: () => rows.find(({ classes }) => classes.has('pt-line--active'))?.text ?? null,
    html: () => lyricView.html,
    cssFont: () => styles.get('--pt-font'),
    appearance: () => JSON.parse(stored.get('es-prompter-appearance')),
    async openFontSettings() {
      elements.get('pt-settings-btn').events.get('click')();
      await new Promise(setImmediate);
    },
    selectFont(value) {
      const select = elements.get('pt-set-font');
      select.value = value;
      return select.events.get('change')();
    },
    resetAppearance() { elements.get('pt-set-reset').events.get('click')(); },
  };
}

test('Prompter displays sorted playback or recovery lyrics and rejects a reading from a previous song', () => {
  const f = prompterFixture();
  const track = (id) => ({
    id, autoplay: false,
    parsedLyrics: [
      { time: 4000, text: id + '-first at 4000' },
      { time: 1000, text: id + '-early' },
      { time: 4000, text: id + '-last at 4000' },
    ],
  });
  f.send('play:track', track('old'));
  f.send('play:seek', 1.25);
  assert.equal(f.active(), 'old-early');
  f.send('play:seek', 4.25);
  assert.equal(f.active(), 'old-last at 4000');
  f.send('state:sync', { currentTrack: track('new'), currentTime: 4.25, isPlaying: false });
  assert.equal(f.active(), 'new-last at 4000');

  f.send('lyrics:romanized', { parsedLyrics: [{ time: 4000, text: 'old-last at 4000', phonetic: 'stale reading' }] });
  assert.doesNotMatch(f.html(), /stale reading/);
  f.send('lyrics:romanized', { parsedLyrics: [{ time: 4000, text: 'new-last at 4000', phonetic: 'matching reading' }] });
  assert.match(f.html(), /matching reading/);
  assert.equal(f.active(), 'new-last at 4000');

  f.send('play:seek', 0);
  assert.equal(f.active(), null);
  f.send('play:stop');
  assert.doesNotMatch(f.html(), /new-last/);
});

test('Prompter keeps the last font choice even when the first local font loads later', async () => {
  const a = Promise.withResolvers();
  const b = Promise.withResolvers();
  const f = prompterFixture({ loadFont: (id) => id === 'asset-a' ? a.promise : b.promise });
  await f.openFontSettings();
  const old = f.selectFont('local:Local A');
  const latest = f.selectFont('local:Local B');
  b.resolve({ family: 'LocalBInternal' });
  await latest;
  assert.match(f.cssFont(), /LocalBInternal/);
  a.resolve({ family: 'LocalAInternal' });
  await old;
  assert.equal(f.appearance().font, 'local:Local B');
  assert.equal(f.appearance().fontAssetId, 'asset-b');
  assert.match(f.cssFont(), /LocalBInternal/);
});

test('Prompter reset cannot be overwritten by a late local font or change existing fallback', async () => {
  const a = Promise.withResolvers();
  let attempts = 0;
  const f = prompterFixture({ loadFont: () => { attempts++; return a.promise; } });
  await f.openFontSettings();
  const old = f.selectFont('local:Local A');
  f.resetAppearance();
  a.resolve({ family: 'LocalAInternal' });
  await old;
  assert.equal(f.appearance().font, 'default');
  assert.equal(f.appearance().fontAssetId, '');
  assert.equal(f.cssFont(), 'var(--font)');
  assert.equal(attempts, 1);

  const withFallback = prompterFixture({ loadFont: async () => { throw Error('unavailable'); } });
  await withFallback.openFontSettings();
  await withFallback.selectFont('local:Local A');
  assert.equal(withFallback.appearance().font, 'local:Local A');
  assert.equal(withFallback.appearance().fontAssetId, '');
  assert.match(withFallback.cssFont(), /Local A/);
});
