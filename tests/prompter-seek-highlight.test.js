'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const sharedSrc = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync(path.join(__dirname, '../public/js/prompter.js'), 'utf8').replace(/\r\n/g, '\n');

function fixture() {
  let now = 0;
  let scroll = [];
  const rows = Array.from({ length: 8 }, (_, index) => {
    const classes = new Set(['pt-line']);
    return {
      classes,
      classList: { add: (...keys) => keys.forEach(key => classes.add(key)), remove: (...keys) => keys.forEach(key => classes.delete(key)) },
      scrollIntoView: () => scroll.push(index),
    };
  });
  const sharedCtx = { window: {}, document: {} };
  vm.runInNewContext(sharedSrc, sharedCtx);
  const ctx = {
    window: { SharedUtils: sharedCtx.window.SharedUtils },
    parsedLines: rows.map((_, index) => ({ time: (index + 1) * 1000 })),
    activeLineIndex: -1, currentOffsetMs: 0, getCurrentTimeMs: () => now,
    dom: { lyrics: {
      children: rows,
      querySelector: value => rows[Number(value.match(/"(\d+)"/)[1])] || null,
      querySelectorAll: () => rows.filter(x => x.classes.has('pt-line--active') || x.classes.has('pt-line--next')),
    } },
  };
  vm.runInNewContext(src.slice(src.indexOf('  function updateLyricsHighlight('), src.indexOf('  // 點歌詞跳到')), ctx);
  return {
    seek(seconds) { now = seconds * 1000; ctx.updateLyricsHighlight(); },
    get(bit) { return rows.flatMap(({ classes }, i) => classes.has('pt-line--' + bit) ? [i] : []); },
    scroll: () => scroll.slice(),
  };
}

test('rewinding several prompter lyrics clears finished styling on all upcoming lines', () => {
  const f = fixture();
  for (const t of [1, 2, 3, 4, 5, 6]) f.seek(t);
  assert.deepEqual(f.get('past'), [0, 1, 2, 3, 4]);
  f.seek(3);
  assert.deepEqual(f.get('active'), [2]);
  assert.deepEqual(f.get('next'), [3]);
  assert.deepEqual(f.get('past'), [0, 1]);
  f.seek(4);
  assert.deepEqual(f.get('active'), [3]);
  assert.deepEqual(f.get('next'), [4]);
  assert.deepEqual(f.get('past'), [0, 1, 2]);
  assert.deepEqual(f.scroll().slice(-2), [2, 3]);
});

test('jumping before the first lyric leaves no dimmed future lines or extra active row', () => {
  const f = fixture();
  for (const t of [1, 2, 6, 8]) f.seek(t);
  f.seek(0);
  assert.deepEqual(f.get('active'), []);
  assert.deepEqual(f.get('next'), [0]);
  assert.deepEqual(f.get('past'), []);
  const end = f.scroll();
  f.seek(0.2);
  assert.deepEqual(f.scroll(), end);
  f.seek(8);
  assert.deepEqual(f.get('active'), [7]);
  assert.deepEqual(f.get('next'), []);
});
