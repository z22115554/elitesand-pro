'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', name), 'utf8');
const slice = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
};
const markup = read('index.html');
const hotkeys = read('js/hotkeys.js');
const appHotkeys = slice(read('js/app-hotkeys.js'), '  const H = window.Hotkeys;', '  // ─── 全域');
const playback = slice(read('js/app-playback.js'), '  function requestPlayback(shouldPlay', '  // 遙控器/Stream Deck 送來的播放/暫停');
const playlist = slice(read('js/app-playlist.js'), '  function performClearPlaylist()', '  // 播放清單匯出匯入');

function fixture({ playing = false, visible = true, enabled = true, live = true, inert = false,
  hidden = false, modal = false, inApp = null } = {}) {
  const calls = { audio: [], packets: [], confirms: [], stop: 0, toast: [], next: 0 };
  const node = (tagName, options) => {
    const events = new Map();
    return {
      tagName, type: tagName === 'BUTTON' ? 'button' : 'text', disabled: false,
      classList: { contains: () => false }, closest: () => null, matches: () => false,
      addEventListener: (name, handler) => events.set(name, handler),
      click() { if (!this.disabled) return events.get('click')?.({ isTrusted: true, target: this }); },
      ...options,
    };
  };
  const clear = node('BUTTON', {
    id: 'btn-playlist-clear', disabled: !enabled,
    getClientRects: () => visible ? [{ width: 60, height: 20 }] : [],
    matches: selector => selector === 'button:enabled' && enabled,
    closest(selector) {
      if (selector === '.view.is-active[data-view="karaoke"]') return live ? {} : null;
      if (selector === '[hidden], [inert]') return hidden || inert ? {} : null;
      return null;
    },
  });
  const play = node('BUTTON');
  const next = { click: () => calls.next++ };
  const handlers = new Map();
  const document = {
    activeElement: null,
    getElementById: id => id === clear.id ? clear : null,
    querySelectorAll: () => modal ? [{ hidden: false, getClientRects: () => [{}] }] : [],
    addEventListener: (type, handler) => handlers.set(type, handler),
  };
  let decide;
  const window = { PanelConfirm: { request(payload) {
    calls.confirms.push(payload);
    return new Promise(resolve => { decide = resolve; });
  } } };
  const shared = { dom: { btnPlaylistClear: clear, btnPlay: play, btnNext: next },
    stopPlayback: () => calls.stop++, showToast: (...args) => calls.toast.push(args) };
  window.AppShared = shared;
  new Function('window', hotkeys)(window);
  const state = { playlist: [{ id: 'fixture-track', entryId: 'fixture-entry' }], currentTrackIndex: 0 };
  const context = {
    window, document, AppShared: shared, dom: shared.dom, state, globalThis: {}, isPlaying: playing,
    desktopRouting: false, outputFault: false, dualAudioModeEnabled: false, useSoundTouch: false,
    christmasVolume: null, setAudioErrorSkipIntent() {}, cancelOutroPauseFinish() {},
    currentLoadedTrack: () => state.playlist[state.currentTrackIndex], markLocalTrackPlayed() {},
    separationActive: false, vocalsSTEngine: null, updatePlayButton() {}, scheduleOutroPauseFinish() {},
    currentEntryUsesSingleOutput: () => false, initAudioProcessorOnce() {}, audioProcessorReady: false,
    audioPlayer: {
      play() { calls.audio.push('play'); return Promise.resolve(); },
      pause() { calls.audio.push('pause'); },
    },
    renderPlaylist() {},
    SocketClient: {
      send: (event, payload) => calls.packets.push([event, payload]),
      sendWithCallback: (event, payload, callback) => { calls.packets.push([event, payload]); callback({ ok: true }); },
    },
  };
  new Function(...Object.keys(context), playback + playlist)(...Object.values(context));
  new Function('window', 'document', 'inApp',
    appHotkeys + '\nif (inApp) config = H.normalize({ inApp });')(window, document, inApp);
  function press(target = clear, code = 'Space', fields = {}, focus = true) {
    document.activeElement = focus ? target : node('BODY');
    const ev = {
      target, code, key: code === 'Space' ? ' ' : code, defaultPrevented: false, repeat: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
      ...fields,
    };
    handlers.get('keydown')(ev);
    return ev;
  }
  return { clear, calls, state, press, decide: value => decide(value), body: node('BODY'), other: node('BUTTON'), text: node('INPUT') };
}

for (const playing of [false, true]) {
  test('focused ordinary Live Clear leaves bare Space to the button, without ' + (playing ? 'pausing' : 'starting'), async () => {
    assert.match(markup, /<button id="btn-playlist-clear"[^>]*type="button"/);
    const f = fixture({ playing });
    const space = f.press();
    assert.deepEqual({
      audio: f.calls.audio, packets: f.calls.packets, defaultPrevented: space.defaultPrevented,
      stopped: space.stopped, confirms: f.calls.confirms.length,
    }, { audio: [], packets: [], defaultPrevented: false, stopped: undefined, confirms: 0 },
    'capture must leave the native default alone, without simulating Clear or dispatching playback');
    const activation = f.clear.click(); // Existing click path only; native keyboard dispatch is not modeled.
    assert.equal(f.calls.confirms.length, 1);
    assert.equal(f.calls.confirms[0].tone, 'danger');
    f.decide(false);
    await activation;
    assert.equal(f.state.playlist.length, 1);
    assert.equal(f.calls.stop, 0);
    assert.deepEqual(f.calls.packets, []);
  });
}

test('explicit confirmation still clears once, and not before accepted', async () => {
  const f = fixture();
  const pending = f.clear.click();
  assert.equal(f.calls.confirms.length, 1);
  assert.deepEqual(f.calls.packets, []);
  assert.equal(f.state.playlist.length, 1);
  f.decide(true);
  await pending;
  assert.deepEqual(f.calls.packets, [['playlist:update', []]]);
  assert.equal(f.state.playlist.length, 0);
  assert.equal(f.calls.stop, 1);
});

test('only a visible, active Live, enabled and genuinely focused Clear gains the exception', () => {
  for (const options of [{ visible: false }, { enabled: false }, { live: false }, { inert: true }, { hidden: true }, { notFocused: true }]) {
    const f = fixture(options);
    assert.equal(f.press(f.clear, 'Space', {}, !options.notFocused).defaultPrevented, true);
    assert.deepEqual(f.calls.audio, ['play']); // Synthetic out-of-scope target: retain existing shortcut policy.
    assert.equal(f.calls.confirms.length, 0);
  }
  for (const target of ['body', 'other']) {
    const f = fixture();
    assert.equal(f.press(f[target]).defaultPrevented, true);
    assert.deepEqual(f.calls.audio, ['play']);
  }
});

test('Enter, IME, modifiers, repeat, typing and a modal keep existing key handling', () => {
  const f = fixture();
  assert.equal(f.press(f.clear, 'Enter').defaultPrevented, false);
  assert.equal(f.press(f.clear, 'Space', { isComposing: true }).defaultPrevented, false);
  for (const mod of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey']) {
    assert.equal(f.press(f.clear, 'Space', { [mod]: true }).defaultPrevented, false);
  }
  assert.equal(f.press(f.text).defaultPrevented, false);
  assert.equal(f.press(f.clear, 'Space', { repeat: true }).defaultPrevented, true);
  assert.deepEqual(f.calls.audio, []);
  assert.equal(f.calls.confirms.length, 0);

  const modal = fixture({ modal: true });
  assert.equal(modal.press().defaultPrevented, false);
  assert.deepEqual(modal.calls.audio, []);
});

test('intentional remaps still dispatch their original actions', () => {
  const f = fixture({ inApp: { 'play-toggle': 'Ctrl+Space', next: 'Space' } });
  assert.equal(f.press().defaultPrevented, true);
  assert.equal(f.calls.next, 1);
  assert.deepEqual(f.calls.audio, []);
  assert.equal(f.press(f.clear, 'Space', { ctrlKey: true }).defaultPrevented, true);
  assert.deepEqual(f.calls.audio, ['play']);
  assert.equal(f.calls.confirms.length, 0);
});
