'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = file => readFileSync(join(__dirname, '../public/js', file), 'utf8');
const src = read('karaoke.js');

function fixture(wordMode = true) {
  let reads = 0;
  const events = [], chars = [0, 1].map(wordIndex => {
    const active = new Set();
    return { dataset: { wordIndex }, active, classList: { add(key) { active.add(key); } } };
  });
  const ctx = {
    document: { body: { className: '', classList: { add() {} }, style: { setProperty() {} } } },
    isWordMode: () => wordMode, fastMode: false, previousLineEl: {}, currentLineIndex: 0,
    parsedLyrics: [{ time: 100, words: [{ start: 0 }, { start: 500 }] }],
    activeEl: { querySelectorAll: () => chars.filter(c => !c.active.has('active')) },
    romanizationMode: 'original', effectRegistry: new Map(),
  };
  for (const name of ['ktv-fill', 'stagger', 'first', 'second']) ctx.effectRegistry.set(name, {
    name,
    onFrame(_el, time, style) { events.push([name, time, style]); },
    onWordActive(_el, style) { events.push([name, 'word', style]); },
  });
  const start = src.indexOf('  function updateWords('), end = src.indexOf('\n  }', src.indexOf('  function resolveEffects(')) + 4;
  assert.ok(start >= 0 && end > start);
  runInNewContext(read('styles.js') + '\nglobalThis.styleApi = StylePresets;\n' + src.slice(start, end), ctx);
  const get = ctx.styleApi.getParams;
  ctx.styleApi.getParams = () => { reads++; return get(); };
  return { ctx, chars, events, reads: () => reads };
}

test('one style snapshot per frame drives both effect selection and timing callbacks', () => {
  const f = fixture();
  f.ctx.styleApi.setOverrides({ krcEffects: ['first', 'second'] });
  for (let i = 0; i < 80; i++) f.ctx.runFrameEffects(i * 16);
  assert.equal(f.reads(), 80);
  assert.equal(f.events.length, 240);
  assert.deepEqual(f.events.slice(0, 3).map(x => x[0]), ['ktv-fill', 'first', 'second']);
  assert.equal(f.events[0][2], f.events[1][2]);
  assert.equal(f.events[1][2], f.events[2][2]);
});

test('the next frame sees changes immediately, keeps the line-mode fallback and skips fast preview', () => {
  const f = fixture(false);
  f.ctx.styleApi.setOverrides({ effects: ['first'], krcEffects: ['second'] });
  f.ctx.runFrameEffects(0);
  f.ctx.styleApi.setStyle('rock');
  f.ctx.styleApi.setOverrides({ effects: ['second'] });
  f.ctx.runFrameEffects(1);
  f.ctx.fastMode = true;
  f.ctx.runFrameEffects(2);
  assert.deepEqual(f.events.map(([name, time, style]) => [name, time, style.name]), [
    ['stagger', 0, '可愛彈跳'], ['first', 0, '可愛彈跳'],
    ['stagger', 1, '搖滾炸裂'], ['second', 1, '搖滾炸裂'],
  ]);
});

test('word activation only reads style when needed, and still catches skipped timestamps', () => {
  const f = fixture();
  f.ctx.styleApi.setOverrides({ krcEffects: ['first'] });
  f.ctx.updateWords(90);
  assert.equal(f.reads(), 0);
  f.ctx.updateWords(800);
  assert.equal(f.reads(), 1);
  assert.ok(f.chars.every(c => c.active.has('active')));
  assert.deepEqual(f.events.map(x => x[0]), ['ktv-fill', 'first', 'ktv-fill', 'first']);
  f.ctx.updateWords(900);
  assert.equal(f.reads(), 1);
});
