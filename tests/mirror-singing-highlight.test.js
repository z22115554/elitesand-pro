'use strict';
// 虛實鏡（mirror）唱中色：亮色跟著該字的歌詞時間走，但時間為 0（或被句尾切到 0）的字
// 至少要亮一個跳動長度，否則這種字永遠不會變色。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const raw = read('public/js/lyric-template-mirror.js');
const anchor = '  LyricTemplates.register({';
assert.ok(raw.includes(anchor));
const template = raw.replace(anchor, '  window.f = { glyphSingingPulsePlan, applyAssemblyFrame };\n' + anchor);

function load() {
  const box = vm.createContext({
    console: { log() {}, warn() {} },
    LyricTemplates: { register() {}, get() {}, has: () => false },
    LyricTemplateSettings: { STAGE_SAFE: [] },
    document: { body: {}, documentElement: {}, createElement: () => ({}) },
    window: { innerHeight: 720, innerWidth: 1280 },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout() {},
  });
  vm.runInContext([read('public/js/lyric-motion-kernel.js'), template].join('\n'), box);
  return box.window.f;
}

function glyph() {
  const classes = new Set();
  return {
    style: { setProperty() {} },
    classList: {
      remove: (c) => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
  };
}

// 只有唱中色這一層要看；入場與待機動畫給固定值即可。
function singingAt(f, plan, timeMs) {
  const el = glyph();
  const motion = {
    startOffset: 0, duration: 300, fromX: 0, fromY: 0, fromRotation: 0, fromScale: 1,
    idle: { periodMs: 2000, phase: 0, swayAmplitude: 0, bobAmplitude: 0, rotationAmplitude: 0, scaleAmplitude: 0 },
    singingPulse: f.glyphSingingPulsePlan(plan, 'primary', 0, '天'),
  };
  f.applyAssemblyFrame({ lineStartMs: plan.startMs, assembly: [{ glyph: el, motion }] }, timeMs);
  return el.classList.contains('is-singing');
}

test('時間為 0 的字仍至少亮一個跳動長度', () => {
  const f = load();
  const plan = { startMs: 1000, endMs: 3000, glyphTimings: [{ startMs: 1000, endMs: 1000 }] };
  const pulse = f.glyphSingingPulsePlan(plan, 'primary', 0, '天');
  assert.ok(pulse.duration >= 110, `跳動長度 ${pulse.duration}`);
  assert.equal(pulse.highlightDuration, pulse.duration);
  assert.equal(singingAt(f, plan, 1000), true);
  assert.equal(singingAt(f, plan, 1000 + pulse.duration - 1), true);
  assert.equal(singingAt(f, plan, 1000 + pulse.duration), false);
});

test('被句尾切成 0 的字也一樣至少亮一個跳動長度', () => {
  const f = load();
  const plan = { startMs: 1000, endMs: 1000, glyphTimings: [{ startMs: 1000, endMs: 1500 }] };
  const pulse = f.glyphSingingPulsePlan(plan, 'echo', 0, '天');
  assert.equal(pulse.highlightDuration, pulse.duration);
  assert.equal(singingAt(f, plan, 1050), true);
});

test('長音仍照整段歌詞時間亮，不會在跳動結束就熄掉', () => {
  const f = load();
  const plan = { startMs: 1000, endMs: 3000, glyphTimings: [{ startMs: 1000, endMs: 1800 }] };
  const pulse = f.glyphSingingPulsePlan(plan, 'primary', 0, '天');
  assert.ok(pulse.duration < 800);
  assert.equal(pulse.highlightDuration, 800);
  assert.equal(singingAt(f, plan, 1000 + pulse.duration + 50), true);
  assert.equal(singingAt(f, plan, 1799), true);
  assert.equal(singingAt(f, plan, 1800), false);
});

function mountedMirror(customLines, segmenter = true) {
  const computed = () => ({ getPropertyValue: () => '', paddingLeft: '0', paddingRight: '0' });
  function element() {
    const node = glyph();
    const properties = new Map();
    node.style = { setProperty: (key, value) => properties.set(key, value), getPropertyValue: (key) => properties.get(key) || '' };
    node.classList.add = (key) => node.classList.toggle(key, true);
    node.dataset = {};
    node.children = [];
    node.appendChild = (child) => { node.children.push(child); child.parentNode = node; return child; };
    node.replaceChildren = () => { node.children.length = 0; };
    node.getBoundingClientRect = () => String(node.className).includes('mirror-panel')
      ? { left: 0, right: 500, top: 0, bottom: 720, width: 500, height: 720 }
      : { left: 40, right: 90, top: 40, bottom: 70, width: 50, height: 30 };
    return node;
  }
  let view;
  const box = vm.createContext({
    ...(segmenter ? {} : { Intl: {} }),
    LyricTemplates: { register(template) { view = template; } },
    LyricTemplateSettings: { STAGE_SAFE: [] },
    document: { body: element(), documentElement: element(), createElement: element },
    window: { innerHeight: 720, innerWidth: 1280, getComputedStyle: computed },
    getComputedStyle: computed,
  });
  vm.runInContext(read('public/js/lyric-motion-kernel.js') + '\n' + raw, box);
  const mount = element();
  view.mount(mount);
  const lines = customLines || [{ time: 1000, text: '第一句測試歌詞慢慢唱' }, { time: 3000, text: '第二句測試歌詞慢慢唱' }];
  let timeMs = 0;
  const ctx = { getLyrics: () => lines, getCurrentTimeMs: () => timeMs };
  const panels = mount.children[0].children.slice(0, 2);
  const counts = () => panels.map((panel) => panel.children.length);
  return {
    seek: (ms) => { timeMs = ms; view.onSeek(ms, ctx); },
    frame: (ms) => { timeMs = ms; view.onFrame(ms, ctx); },
    setIntensity: (intensity) => {
      box.document.body.dataset.lyricIntensity = intensity;
      view.onSettings({ animationIntensity: intensity }, ctx);
    },
    counts,
    first: () => panels[0].children[0],
    cells: () => panels.map((p) => p.children[0].children[0].children),
  };
}

test('mirror combines source graphemes before converting echoes; later lyrics keep the original windows', () => {
  const words = (texts) => texts.map((text, i) => ({ text, start: [0, 1500, 3500][i], duration: 600 }));
  for (const [first, echo] of [['か\u3099', 'ガ'], ['が', 'ガ'], ['e\u0301', 'é'], ['한', '한'], ['👩‍🎤', '👩‍🎤'], ['𠮷', '𠮷']]) {
    const lyrics = [{ text: first + '光森', time: 1000, duration: 5200, words: words([first, '光', '森']) }];
    const view = mountedMirror(lyrics);
    const lit = () => view.cells().map((side) => side.filter((g) => g.classList.contains('is-singing')).map((g) => g.textContent));
    view.frame(1000);
    assert.deepEqual(view.cells().map((side) => side.map((g) => g.textContent)), [[first, '光', '森'], [echo, '光', '森']]);
    assert.deepEqual(lit(), [[first], [echo]]);
    view.frame(1700); assert.deepEqual(lit(), [[], []], 'no invented light in a source gap');
    view.frame(2600); assert.deepEqual(lit(), [['光'], ['光']]);
    view.frame(4550); assert.deepEqual(lit(), [['森'], ['森']]);
    view.seek(2600); assert.deepEqual(lit(), [['光'], ['光']]);
  }
});

test('separately timed marks and old renderers still do not shift the next lyric', () => {
  const native = ['か', '\u3099', '光'].map((text, i) => ({ text, start: [0, 1100, 3400][i], duration: 300 }));
  for (const segmenter of [true, false]) {
    const v = mountedMirror([{ time: 1000, duration: 4500, text: 'か\u3099光', words: native }], segmenter);
    const lit = () => v.cells().map((side) => side.filter((g) => g.classList.contains('is-singing')).map((g) => g.textContent));
    v.frame(1040); assert.deepEqual(lit(), [['か'], ['カ']]);
    v.frame(1600); assert.deepEqual(lit(), [[], []]);
    v.frame(2200); assert.deepEqual(lit(), [['\u3099'], ['\u3099']]);
    v.frame(4450); assert.deepEqual(lit(), [['光'], ['光']]);
  }
});

test('同頁倒回只留下已開始的歌詞，回到句首前清掉兩側字形', () => {
  const view = mountedMirror();
  view.seek(3500);
  assert.deepEqual(view.counts(), [2, 2]);
  view.seek(1500);
  assert.deepEqual(view.counts(), [1, 1]);
  view.seek(850);
  assert.deepEqual(view.counts(), [0, 0]);
  view.frame(1000);
  assert.deepEqual(view.counts(), [1, 1]);
  view.frame(3000);
  assert.deepEqual(view.counts(), [2, 2]);
});

test('播放時鐘往回修正也不殘留稍後的字，正常前進不用重建本句', () => {
  const view = mountedMirror();
  view.frame(3500);
  assert.deepEqual(view.counts(), [2, 2]);
  view.frame(1500);
  assert.deepEqual(view.counts(), [1, 1]);
  const first = view.first();
  view.frame(1750);
  view.seek(1900);
  assert.equal(view.first(), first);
  assert.deepEqual(view.counts(), [1, 1]);
});


test('paused animation intensity restores the current two-sided lyrics and exact singing highlight', () => {
  const lyrics = [{ text: 'か\u3099光森', time: 1000, duration: 5200, words: [
    { text: 'か\u3099', start: 0, duration: 600 },
    { text: '光', start: 1500, duration: 600 },
    { text: '森', start: 3500, duration: 600 },
  ] }];
  const view = mountedMirror(lyrics);
  const text = () => view.cells().map((side) => side.map((g) => g.textContent));
  const lit = () => view.cells().map((side) => side.filter((g) => g.classList.contains('is-singing')).map((g) => g.textContent));
  view.seek(2600);
  const visible = text();
  assert.deepEqual(lit(), [['光'], ['光']]);
  for (const intensity of ['calm', 'chaotic', 'normal']) {
    view.setIntensity(intensity);
    assert.deepEqual(view.counts(), [1, 1], 'the user must not need to resume playback to see the lyric');
    assert.deepEqual(text(), visible);
    assert.deepEqual(lit(), [['光'], ['光']]);
  }
  const first = view.first();
  view.setIntensity('normal');
  assert.equal(view.first(), first, 'unchanged intensity must not remount the lyric');
});

test('an intensity choice respects the running cue boundary, rewind, and empty/prelude output', () => {
  const view = mountedMirror();
  view.frame(2999);
  view.setIntensity('chaotic');
  assert.deepEqual(view.counts(), [1, 1], 'do not mount the unstarted second line');
  const first = view.first();
  view.frame(3000);
  view.frame(3010);
  assert.equal(view.first(), first, 'the following frames must not remount the established line');
  assert.deepEqual(view.counts(), [2, 2]);
  view.seek(1500);
  view.setIntensity('calm');
  assert.deepEqual(view.counts(), [1, 1], 'a paused backward seek must not bring its future line back');
  view.seek(850);
  view.setIntensity('normal');
  assert.deepEqual(view.counts(), [0, 0]);
  const empty = mountedMirror([]);
  empty.frame(4500);
  empty.setIntensity('chaotic');
  assert.deepEqual(empty.counts(), [0, 0]);
});
