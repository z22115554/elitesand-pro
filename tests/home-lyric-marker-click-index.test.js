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
    children: [], classes, dataset: {}, title: '', _text: '',
    set textContent(value) { this._text = value; this.children.length = 0; },
    get textContent() { return this._text; },
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
    addEventListener(name, callback) { this[name] = callback; },
    classList: {
      add: (name) => classes.add(name), remove: (name) => classes.delete(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
  };
}
function fixture(implementation = source, convert = (v) => v.replaceAll('气', '氣')) {
  const begin = implementation.indexOf('  let nowLineKey =');
  const end = implementation.indexOf('      renderHomeLyricNow(true);', implementation.indexOf('  // 點某個字底下的點', begin)) + '      renderHomeLyricNow(true);\n    });\n  }'.length;
  assert.ok(begin >= 0 && end > begin);
  const host = node(), counts = { rows: 0, words: 0 };
  let enabled = true, songId = 'song';
  const sought = [], state = { playlist: [], currentTrackIndex: 0 };
  const render = vm.runInNewContext(implementation.slice(begin, end) + '\nrenderNowLineWithMarks;', {
    currentTrackId: () => songId, dom: { lyricNowLine: host }, state,
    lastPlayTimeMs: 4000, currentOffsetMs: 500,
    seekLoadedTrack: (seconds) => sought.push(seconds), renderHomeLyricNow() {},
    AppShared: { lyricS2T: {
      ready: () => true, enabled: () => enabled,
      convert(value, lineText) {
        counts[lineText == null ? 'rows' : 'words']++;
        return enabled ? convert(value) : value;
      },
    } },
    document: { createElement: node, createDocumentFragment: node },
  });
  const titles = () => (host.children[0]?.children || []).flatMap(cell => {
    const dot = cell.children[1];
    return dot?.title ? [[dot.title, dot.classes.has('is-sung'), dot.classes.has('is-active')]] : [];
  });
  return { host, render, counts, titles, state, sought, enabled: (value) => { enabled = value; }, switchSong: (id) => { songId = id; } };
}

function phrase() {
  return { time: 100, text: '气球升空', words: [
    { text: '气球', start: 0 }, { text: '升', start: 400 }, { text: '空', start: 900 },
  ] };
}


const click = (f, drawnIndex) => {
  const dot = (f.host.children[0]?.children || []).map(cell => cell.children[1])
    .filter(node => node?.classes.has('is-anchor'))[drawnIndex];
  assert.ok(dot);
  f.host.click({ target: { closest: () => dot } });
};

test('含空詞與無時碼詞的真字點：首詞、次詞都跳各自的時間', () => {
  const f = fixture();
  const line = { time: 2000, text: '第一第二', words: [
    { text: ' ', start: 500 }, { text: '第一', start: 1200 },
    { text: '缺時碼' }, { text: '第二', start: 2100 },
  ] };
  const track = { id: 'song', lyricsType: 'krc', parsedLyrics: [line] };
  f.state.playlist = [track];
  f.render(track, line, 0, 4500, '');
  assert.deepEqual(f.titles().map(t => t[0]), ['跳到「第一」', '跳到「第二」']);
  click(f, 0); click(f, 1);
  assert.deepEqual(f.sought, [2.7, 3.6]);
});

test('連續詞仍保持既有跳法，且越界字點不觸發播放位置變更', () => {
  const f = fixture();
  const line = { time: 400, text: '甲乙', words: [{ text: '甲', start: 0 }, { text: '乙', start: 800 }] };
  const track = { id: 'song', lyricsType: 'krc', parsedLyrics: [line] };
  f.state.playlist = [track];
  f.render(track, line, 0, 4500, '');
  click(f, 0); click(f, 1);
  f.host.click({ target: { closest: () => ({ dataset: { wi: '5' } }) } });
  assert.deepEqual(f.sought, [0, 0.7]);
});
