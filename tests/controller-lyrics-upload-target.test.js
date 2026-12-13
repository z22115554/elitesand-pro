'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const source = readFileSync(require.resolve('../public/js/controller.js'), 'utf8');
const begin = source.indexOf('  // Phase 5: 手動歌詞補救');
const end = source.indexOf('  if (dom.btnLyricsPaste)', begin);
assert.ok(begin >= 0 && end > begin);

function setup() {
  const songs = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }];
  const ui = { playlist: songs, currentTrackIndex: 0 };
  const writes = [], parses = [], toasts = [];
  let opened = 0;
  function node() {
    const listeners = new Map();
    return {
      value: '', files: [],
      addEventListener(event, fn) { listeners.set(event, fn); },
      dispatch(event) { listeners.get(event)?.(); },
    };
  }
  const button = node();
  const input = Object.assign(node(), { click() { opened++; } });
  const file = {};
  const output = { success: true, lyrics: 'line', lyricsType: 'txt', parsedLyrics: [], lineCount: 1 };
  const ctx = {
    dom: { btnLyricsDrop: button, lyricsFileInput: input },
    window: {}, get playlist() { return ui.playlist; }, get currentTrackIndex() { return ui.currentTrackIndex; },
    t: key => key, showToast: (...args) => toasts.push(args), renderPlaylist() {},
    FormData: class { append() {} },
    PinAuth: { async fetchWithPin(url) { parses.push(url); return { json: async () => output }; } },
    SocketClient: { send(event, data) { writes.push([event, data.trackId]); return true; } },
  };
  runInNewContext(source.slice(begin, end), ctx);
  return {
    songs, parses, writes, toasts, get opened() { return opened; },
    pick: () => button.dispatch('click'),
    switchTo(index) { ui.currentTrackIndex = index; },
    cancel: () => input.dispatch('cancel'),
    async reply() {
      input.files = [file];
      input.dispatch('change');
      await new Promise(resolve => setImmediate(resolve));
    },
  };
}

test('the mobile file chooser keeps the song selected when it opened', async () => {
  const f = setup();
  f.pick();
  f.switchTo(1);
  await f.reply();
  assert.deepEqual(f.writes, [['lyrics:manual', 'a']]);
  assert.equal(f.songs[0].lyrics, 'line');
  assert.equal(f.songs[1].lyrics, undefined);
});

test('a cancelled picker does not carry its destination into the next upload', async () => {
  const f = setup();
  f.pick();
  f.cancel();
  assert.deepEqual(f.parses, []);
  f.switchTo(1);
  f.pick();
  f.switchTo(0);
  await f.reply();
  assert.deepEqual(f.writes, [['lyrics:manual', 'b']]);
});

test('the mobile picker needs a song at the start of the user gesture', async () => {
  const f = setup();
  f.switchTo(-1);
  f.pick();
  assert.equal(f.opened, 0);
  assert.deepEqual(f.toasts, [['controller.chooseTrack', 'error']]);
  f.switchTo(0);
  await f.reply();
  assert.deepEqual(f.parses, []);
});
