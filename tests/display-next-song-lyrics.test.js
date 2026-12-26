'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = (file) => readFileSync(join(__dirname, '../public/js', file), 'utf8');
const display = read('display.js');
function grab(from, to) {
  const a = display.indexOf(from);
  const b = display.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, from);
  return display.slice(a, b);
}

function node() {
  return {
    children: [], dataset: {}, style: {}, textContent: '',
    classList: { add() {}, remove() {} },
    appendChild(child) { this.children.push(child); child.parentElement = this; },
    removeChild(child) { this.children = this.children.filter(x => x !== child); },
    set innerHTML(_) { this.children = []; },
    get innerHTML() { return ''; },
    getBoundingClientRect: () => ({ top: 0, width: 10, height: 10 }),
    querySelectorAll: () => [],
  };
}

function setup() {
  const active = node(), history = node(), container = node();
  const handlers = new Map();
  const obsProgressFill = node();
  const context = vm.createContext({
    console: { log() {}, warn() {} }, window: {},
    document: { createElement: node },
    performance: { now: () => 1000 }, getComputedStyle: () => ({ fontSize: '42px' }),
    StylePresets: { init() {}, getParams: () => ({ animation: { lineRemove: {} } }) },
    gsap: { set() {}, killTweensOf() {}, fromTo() {}, to() {} },
    SocketClient: { on: (event, handler) => handlers.set(event, handler) },
    currentTrackData: null, obsProgressFill,
    previewSampleActive: false, isControllerPlaying: false, audioDuration: 0,
    currentOffsetMs: 0, syncTimeMs: 0, lastSyncTimestamp: 0, currentPlaybackRate: 1,
    displayPositionKnown: false, savedMetadata: null,
    syncTrackMetaDataset(meta) { context.savedMetadata=meta; }, hideMetronome() {},
  });
  context.window = context;
  vm.runInContext(read('shared-utils.js'), context);
  const k = vm.runInContext(read('karaoke.js') + '\nKaraokeEngine;', context);
  k.init({ active, history, container });
  k.setFastMode(true);
  vm.runInContext([
    grab('  function getPlayerTimeMs()', '  /**\n   * 平滑顯示時鐘'),
    grab("  function updateProgressBar", "  // ─── Socket 事件處理"),
    grab("  SocketClient.on('play:track'", '  // 歌詞時間同步'),
    grab("  SocketClient.on('lyrics:romanized'", "  // Phase 7: 變速更新"),
  ].join('\n'), context);
  const visible = (el = active) => el.textContent + el.children.map(visible).join('');
  return {
    send: (event, data) => handlers.get(event)(data),
    frame: (ms) => k.update(ms),
    metadata: () => context.savedMetadata,
    playing: () => context.isControllerPlaying,
    length: () => k.getLyrics().length,
    visible,
    progress: () => obsProgressFill.style.transform,
  };
}

const first = {
  id: 'song-a', title: '上一首', lyrics: '前一首的第一句\n前一首的第二句', lyricsType: 'txt',
};
test('autoplaying a song without lyrics cannot redraw the previous song after clearing', () => {
  const f = setup();
  f.send('play:track', first);
  f.frame(2000);
  assert.equal(f.visible(), '前一首的第一句');
  f.send('play:track', { id: 'song-b', title: '無歌詞', autoplay: true });
  f.frame(2200);
  assert.equal(f.playing(), true);
  assert.equal(f.length(), 0);
  assert.equal(f.visible(), '');
  f.send('lyrics:romanized', { parsedLyrics: [{ time: 0, text: '前一首的第一句', phonetic: 'old' }] });
  f.frame(3200);
  assert.equal(f.visible(), '');
});

test('parsed-only lyrics render rather than treating the new song as empty', () => {
  const f = setup();
  f.send('play:track', first);
  f.frame(1500);
  f.send('play:track', {
    id: 'song-b', title: '解析內容',
    parsedLyrics: [{ time: 1200, text: '新曲只有解析歌詞' }],
  });
  f.frame(1800);
  assert.equal(f.visible(), '新曲只有解析歌詞');
});

test('the current song can receive lyrics later and same-song backward seeking still works', () => {
  const f = setup();
  f.send('play:track', first);
  f.frame(6900);
  assert.equal(f.visible(), '前一首的第二句');
  f.send('play:seek', 1);
  assert.equal(f.visible(), '前一首的第一句');
  f.send('play:track', { id: 'song-b', title: '待補歌詞', autoplay: false });
  assert.equal(f.playing(), false);
  f.send('lyrics:updated', { trackId: 'song-b', lyrics: '新補上的字', lyricsType: 'txt' });
  f.send('play:toggle', { playing: true });
  f.frame(1100);
  assert.equal(f.visible(), '新補上的字');
});


test('paused OBS progress follows the seek and clears when selecting or stopping a song', () => {
  const f = setup();
  f.send('play:track', { ...first, duration: 100, autoplay: false });
  f.send('play:seek', 80);
  assert.equal(f.progress(), 'scaleX(0.8)');
  assert.equal(f.playing(), false);
  f.send('play:track', { id: 'song-b', duration: 40, autoplay: false });
  assert.equal(f.progress(), 'scaleX(0)');
  f.send('play:seek', 10);
  assert.equal(f.progress(), 'scaleX(0.25)');
  f.send('play:stop');
  assert.equal(f.progress(), 'scaleX(0)');
});

const trio = {
  id:'A', title:'A song', artist:'A performer', autoplay:false,
  parsedLyrics: [{time:0,text:'opening'},{time:2500,text:'first'},{time:5000,text:'second'},{time:7500,text:'third'}],
};
test('an explicit stop retires metadata before closing the current template',()=>{
  const f=setup();
  f.send('play:track',trio);
  assert.equal(f.metadata().id,'A');
  f.send('play:stop');
  assert.equal(f.metadata(),null);
  f.send('play:track',{...trio,id:'B'});
  assert.equal(f.metadata().id,'B');
});
