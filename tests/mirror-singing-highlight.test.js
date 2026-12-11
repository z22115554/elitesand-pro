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
