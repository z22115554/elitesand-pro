'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/prompter.js'), 'utf8');
const slice = (first, last) => {
  const a = source.indexOf(first);
  const b = source.indexOf(last, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
};
const script = slice('  const normLine =', '  function sendNotes(')
  + slice('  function renderLyricsSkeleton()', '  function updateLyricsHighlight()')
  + '\nrenderLyricsSkeleton();';
const cue = (time, note, text = '晚風') => ({ time, text, note });

function rendered(times, saved = [cue(10000, 'breathe'), cue(11600, 'hold')]) {
  const parsedLines = times.map(x => typeof x === 'number' ? { time: x, text: '晚風' } : x);
  const lyrics = {};
  const notesDom = { orphans: {}, orphanList: {}, dot: {} };
  const before = JSON.stringify(saved);
  const getS2T = () => value => value.replaceAll('风', '風');
  vm.runInNewContext(script, {
    notes: { lines: saved }, parsedLines, currentTrackId: 'fixture', dom: { lyrics },
    notesDom, appearance: {}, getS2T, isJapaneseSong: () => false,
    escapeHtml: String, t: String, s2t: String, KANA_RE: /x^/,
  });
  assert.equal(JSON.stringify(saved), before, 'display does not move saved note anchors');
  const placed = [...lyrics.innerHTML.matchAll(/<div class="pt-line-note" data-note-index="(\d+)" title="[^"]*">([^<]+)/g)]
    .map(match => [Number(match[1]), match[2]]);
  const pending = [...notesDom.orphanList.innerHTML.matchAll(/pt-notes-orphan-note">([^<]+)/g)].map(match => match[1]);
  assert.equal(notesDom.orphans.hidden, pending.length === 0);
  return { placed, pending };
}

const both = { placed: [[0, 'breathe'], [1, 'hold']], pending: [] };
test('untouched repeated lyrics preserve both separately saved cues', () => {
  assert.deepEqual(rendered([10000, 11600]), both);
  assert.deepEqual(rendered([10000, 11000, 11600]), { placed: [[0, 'breathe'], [2, 'hold']], pending: [] });
});
test('earlier and later retimed repeats display both cues on the original lyric order', () => {
  assert.deepEqual(rendered([9000, 10600]), both);
  assert.deepEqual(rendered([11000, 12600]), both);
});
test('missing or ambiguous repeats keep competing cues in the review list', () => {
  const review = { placed: [], pending: ['breathe', 'hold'] };
  assert.deepEqual(rendered([10600]), review);
  assert.deepEqual(rendered([9000, 10100, 10600]), review);
  assert.deepEqual(rendered([10200, 10200]), review);
});
test('unrelated repeats are not swallowed by an ambiguous chorus and the two-second boundary is unchanged', () => {
  const saved = [cue(10000, 'breathe'), cue(11600, 'hold'), cue(30000, 'later')];
  assert.deepEqual(rendered([10600, 30000], saved), { placed: [[1, 'later']], pending: ['breathe', 'hold'] });
  assert.deepEqual(rendered([12000], [cue(10000, 'single')]), { placed: [[0, 'single']], pending: [] });
  assert.deepEqual(rendered([12001], [cue(10000, 'single')]), { placed: [], pending: ['single'] });
});
test('comparison still allows converted lyrics and leaves other normalized text independent', () => {
  assert.deepEqual(rendered([{ time: 9000, text: '晚风' }, { time: 9800, text: '下一句' }, { time: 10600, text: '晚风' }],
    [cue(10000, 'breathe'), cue(10100, 'different', '下一句'), cue(11600, 'hold')]),
  { placed: [[0, 'breathe'], [1, 'different'], [2, 'hold']], pending: [] });
});
