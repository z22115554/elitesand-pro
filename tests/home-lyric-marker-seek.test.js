'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { join } = require('node:path');

const source = fs.readFileSync(join(__dirname, '../public/js/app-playback.js'), 'utf8');

function node() {
  const classes = new Set();
  return {
    children: [], dataset: {}, _text: '',
    set textContent(value) { this._text = value; this.children.length = 0; },
    get textContent() { return this._text; },
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
    classList: {
      add(name) { classes.add(name); }, remove(name) { classes.delete(name); },
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
  };
}

function fixture() {
  const begin = source.indexOf('  let lastLyricNowPaint =');
  const end = source.indexOf('  // 倒數對齊：從第一句前', begin);
  assert.ok(begin >= 0 && end > begin);
  const host = node(), seek = [];
  let click, now = 1000;
  host.addEventListener = (_, fn) => { click = fn; };
  const track = { id: 'song', entryId: 'entry-1', lyricsType: 'krc', parsedLyrics: [
    { time: 1000, text: '甲乙', words: [{ text: ' ', start: 50 }, { text: '甲', start: 200 }, { text: '乙', start: 400 }] },
    { time: 2000, text: '丙丁', words: [{ text: '丙', start: 0 }, { text: '丁', start: 350 }] },
  ] };
  const state = { playlist: [track, { ...track, entryId: 'entry-2' }], currentTrackIndex: 0 };
  const context = {
    ChristmasCardLyrics: require('../public/js/christmas-card-lyrics'),
    dom: { lyricNowLine: host }, state, currentTrackId: () => state.playlist[state.currentTrackIndex]?.id,
    AppShared: { lyricS2T: { enabled: () => false, ready: () => false, convert: (s) => s } },
    document: { createDocumentFragment: node, createElement: node },
    lastPlayTimeMs: 1800, currentOffsetMs: 100, Date: { now: () => now },
    seekLoadedTrack: (seconds) => seek.push(seconds), t: (v) => v,
  };
  const render = vm.runInNewContext(source.slice(begin, end) + '\nrenderHomeLyricNow;', context);
  render();
  return { state, track, seek, render, setClock: (wall, playing) => { now = wall; context.lastPlayTimeMs = playing; },
    dot: () => host.children[0].children[0].children[1],
    click: (dot) => click({ target: { closest: () => dot } }) };
}

test('播放已跨句而畫面仍在節流時，點舊句可見的字回到該字，而非下一句', () => {
  const f = fixture();
  const dot = f.dot();
  f.setClock(1080, 2150);
  f.render();
  assert.equal(f.dot(), dot);
  f.click(dot);
  assert.deepEqual(f.seek, [1.1]);
});

test('切到同首的另一個播放項目後，忽略前一列還沒清掉的字點', () => {
  const f = fixture();
  const dot = f.dot();
  f.state.currentTrackIndex = 1;
  f.click(dot);
  assert.deepEqual(f.seek, []);
  f.render(true);
  assert.notEqual(f.dot(), dot);
  f.click(f.dot());
  assert.deepEqual(f.seek, [1.1]);
});

test('同句只更新時碼仍可跳到新位置；清空後不再接受已卸下的點', () => {
  const f = fixture();
  const dot = f.dot();
  f.track.parsedLyrics[0].words[1].start = 500;
  f.render(true);
  assert.equal(f.dot(), dot);
  f.click(dot);
  assert.deepEqual(f.seek, [1.4]);
  f.track.parsedLyrics = [];
  f.render(true);
  f.click(dot);
  assert.deepEqual(f.seek, [1.4]);
});
