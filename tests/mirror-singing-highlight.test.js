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

function mountedMirror() {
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
    LyricTemplates: { register(template) { view = template; } },
    LyricTemplateSettings: { STAGE_SAFE: [] },
    document: { body: element(), documentElement: element(), createElement: element },
    window: { innerHeight: 720, innerWidth: 1280, getComputedStyle: computed },
    getComputedStyle: computed,
  });
  vm.runInContext(read('public/js/lyric-motion-kernel.js') + '\n' + raw, box);
  const mount = element();
  view.mount(mount);
  const lines = [{ time: 1000, text: '第一句測試歌詞慢慢唱' }, { time: 3000, text: '第二句測試歌詞慢慢唱' }];
  const ctx = { getLyrics: () => lines };
  const panels = mount.children[0].children.slice(0, 2);
  const counts = () => panels.map((panel) => panel.children.length);
  return {
    seek: (ms) => view.onSeek(ms, ctx),
    frame: (ms) => view.onFrame(ms, ctx),
    counts,
    first: () => panels[0].children[0],
  };
}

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
