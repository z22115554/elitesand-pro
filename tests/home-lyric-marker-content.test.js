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
    classList: {
      add: (name) => classes.add(name), remove: (name) => classes.delete(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
  };
}
function fixture(implementation = source, convert = (v) => v.replaceAll('气', '氣')) {
  const begin = implementation.indexOf('  let nowLineKey =');
  const end = implementation.indexOf('  // 點某個字底下的點', begin);
  assert.ok(begin >= 0 && end > begin);
  const host = node(), counts = { rows: 0, words: 0 };
  let enabled = true, songId = 'song';
  const render = vm.runInNewContext(implementation.slice(begin, end) + '\nrenderNowLineWithMarks;', {
    currentTrackId: () => songId, dom: { lyricNowLine: host },
    LyricWordTiming: require('../public/js/lyric-word-timing'),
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
  return { host, render, counts, titles, enabled: (value) => { enabled = value; }, switchSong: (id) => { songId = id; } };
}

function phrase() {
  return { time: 100, text: '气球升空', words: [
    { text: '气球', start: 0 }, { text: '升', start: 400 }, { text: '空', start: 900 },
  ] };
}


const app = fs.readFileSync(join(__dirname, '../public/js/app.js'), 'utf8');
function updateLyrics(track, workspace, phrase) {
  const start = app.indexOf("  SocketClient.on('lyrics:updated'");
  const end = app.indexOf("  // Phase 5: 音訊錯誤通知", start);
  assert.ok(start >= 0 && end > start);
  let receive;
  vm.runInNewContext(app.slice(start, end), {
    playlist: [track], currentTrackIndex: 0, renderLyricsPreview() {},
    SocketClient: { on(_event, callback) { receive = callback; } },
    AppShared: { renderPlaylist() {}, renderHomeLyricNow() {
      workspace.render(track, track.parsedLyrics[0], 0, 700, '');
    } },
  });
  receive({ trackId: track.id, lyrics: '帶時碼', lyricsType: 'krc', parsedLyrics: [phrase] });
}

test('同首同一句換成相同長度的歌詞，正式更新事件會換掉桌面字和字點提示', () => {
  const f = fixture(), first = phrase(), track = { id: 'song', lyricsType: 'krc', parsedLyrics: [first] };
  f.render(track, first, 0, 700, '');
  const before = f.host.children[0];
  updateLyrics(track, f, { time: 100, text: '海浪翻騰', words: [
    { text: '海浪', start: 0 }, { text: '翻', start: 400 }, { text: '騰', start: 900 },
  ] });
  assert.notEqual(f.host.children[0], before);
  assert.equal(f.host.children[0].children.map(cell => cell.children[0].textContent).join(''), '海浪翻騰');
  assert.deepEqual(f.titles(), [['跳到「海浪」', true, false], ['跳到「翻」', false, true], ['跳到「騰」', false, false]]);
});

test('同樣的字和詞數、不同斷詞會移動對時點；只改起點仍保留字點', () => {
  const f = fixture();
  const first = { time: 100, text: '夜空星光', words: [{ text: '夜空', start: 0 }, { text: '星光', start: 400 }] };
  const track = { id: 'song', lyricsType: 'krc', parsedLyrics: [first] };
  f.render(track, first, 0, 700, '');
  const firstMarks = f.host.children[0];
  first.words[0].text = '夜';
  first.words[1].text = '空星光';
  f.render(track, first, 0, 700, '');
  const secondMarks = f.host.children[0];
  assert.notEqual(secondMarks, firstMarks);
  assert.equal(secondMarks.children[1].children[1].title, '跳到「空星光」');
  assert.equal(secondMarks.children[2].children[1].title, '');
  first.words[1].start = 1300;
  f.render(track, first, 0, 700, '');
  assert.equal(f.host.children[0], secondMarks);
  assert.equal(f.titles()[0][2], true);
});

test('同內容的資料換成新陣列不會重建；反覆切回逐字時仍使用最新內容', () => {
  const f = fixture(), first = phrase();
  let track = { lyricsType: 'krc', parsedLyrics: [first] };
  f.render(track, first, 0, 700, '');
  const initial = f.host.children[0];
  const copy = JSON.parse(JSON.stringify(first));
  track = { lyricsType: 'krc', parsedLyrics: [copy] };
  f.render(track, copy, 0, 800, '');
  assert.equal(f.host.children[0], initial);
  f.render({ ...track, lyricsType: 'lrc' }, copy, 0, 800, '');
  f.render(track, copy, 0, 800, '');
  assert.notEqual(f.host.children[0], initial);
  assert.equal(f.titles()[0][0], '跳到「氣球」');
});

test('逐字字點不拆開罕見漢字、表情符號和組合重音', () => {
  const f = fixture();
  const glyphs = ['𠮷', '👩🏽‍🎤', 'e\u0301', '歌'];
  const line = { time: 100, text: glyphs.join(''), words: glyphs.map((text, i) => ({ text, start: i * 400 })) };
  const track = { id: 'song', lyricsType: 'krc', parsedLyrics: [line] };
  f.render(track, line, 0, 700, '');
  const cells = f.host.children[0].children;
  assert.deepEqual(cells.map(c => c.children[0].textContent), glyphs);
  assert.deepEqual(f.titles().map(x => x[0]), glyphs.map(x => `跳到「${x}」`));
  assert.equal(f.titles()[1][2], true);
});

test('來源在字素內另外標時時，保留兩個時間點', () => {
  const f = fixture();
  const line = { time: 100, text: 'e\u0301', words: [{ text: 'e', start: 0 }, { text: '\u0301', start: 400 }] };
  const track = { id: 'song', lyricsType: 'krc', parsedLyrics: [line] };
  f.render(track, line, 0, 700, '');
  assert.deepEqual(f.host.children[0].children.map(c => c.children[0].textContent), ['e', '\u0301']);
  assert.equal(f.titles().length, 2);
});

test('面板在直播歌詞初始化前載入字素切分器，第一句也不用降級切字', () => {
  const html = fs.readFileSync(join(__dirname, '../public/index.html'), 'utf8');
  const timing = html.indexOf('<script src="/js/lyric-word-timing.js"></script>');
  const playback = html.indexOf('<script src="/js/app-playback.js"></script>');
  assert.ok(timing >= 0 && playback > timing);
});
