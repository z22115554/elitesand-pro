'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
const start = source.indexOf('  const PER_SONG_VOLUME_KEY =');
const end = source.indexOf("  SocketClient.on('pitch:update'", start);
assert.ok(start >= 0 && end > start);

function element() {
  const events = new Map();
  return {
    value: '',
    addEventListener: (event, fn) => events.set(event, fn),
    dispatchEvent: ({ type }) => events.get(type)?.(),
    setAttribute() {},
    classList: { toggle() {} },
  };
}

function fixture() {
  const sends = [];
  const timers = new Map();
  let nextTimer = 0;
  const slider = element();
  const reset = element();
  const state = {
    currentTrackIndex: 0,
    playlist: [{ id: 'one', entryId: 'one-a' }, { id: 'two', entryId: 'two-a' },
      { id: 'one', entryId: 'one-b' }],
  };
  const sandbox = {
    window: {},
    state, loadedTrackEntryId: state.playlist[0].entryId, dom: { volumeSlider: slider },
    document: { getElementById: id => id === 'track-volume-reset' ? reset : null },
    localStorage: { getItem: () => null },
    audioPlayer: {}, audioProcessorReady: false, stGain: null, vocalsMasterGain: null,
    desktopRouting: false, updateRangeFill() {}, updateVolumeIconLevel() {},
    Event: class { constructor(type) { this.type = type; } },
    setTimeout: (fn, ms) => { assert.equal(ms, 400); timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id),
    SocketClient: { on() {}, sendWithCallback: (type, payload) => sends.push([type, { ...payload }]) },
  };
  vm.runInNewContext(source.slice(start, end), sandbox);
  return {
    sends, state,
    choose(index) {
      state.currentTrackIndex = index;
      sandbox.loadedTrackEntryId = state.playlist[index].entryId;
    },
    adjust(value) { slider.value = String(value); slider.dispatchEvent({ type: 'input' }); },
    reset() { reset.dispatchEvent({ type: 'click' }); },
    flush() { for (const [id, fn] of timers) { timers.delete(id); fn(); } },
  };
}

const save = (trackId, volume) => ['track-volume:set', { trackId, volume }];

test('changing the next track before debounce expires keeps both volume preferences', () => {
  const f = fixture();
  f.adjust(60);
  f.adjust(62);
  f.choose(1);
  f.adjust(39);
  assert.deepEqual(f.sends, []);
  f.flush();
  assert.deepEqual(f.sends, [save('one', 62), save('two', 39)]);
});

test('reset cancels only the current track and leaves pending changes for another track', () => {
  const f = fixture();
  f.adjust(60);
  f.choose(1);
  f.adjust(39);
  f.reset();
  assert.deepEqual(f.sends, [save('two', null)]);
  f.flush();
  assert.deepEqual(f.sends, [save('two', null), save('one', 60)]);
  assert.equal(f.state.playlist[1].volume, null);
});

test('encore entries share one pending save, and resetting either removes it', () => {
  const f = fixture();
  f.adjust(60);
  f.choose(2);
  f.adjust(66);
  f.flush();
  assert.deepEqual(f.sends, [save('one', 66)]);
  assert.deepEqual([f.state.playlist[0].volume, f.state.playlist[2].volume], [66, 66]);
  f.choose(0);
  f.adjust(72);
  f.choose(2);
  f.reset();
  f.flush();
  assert.deepEqual(f.sends, [save('one', 66), save('one', null)]);
  assert.deepEqual([f.state.playlist[0].volume, f.state.playlist[2].volume], [null, null]);
});
