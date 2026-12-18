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

const processorSource = readFileSync(path.join(__dirname, '../public/js/audio-processor.js'), 'utf8');
const initSource = source.slice(source.indexOf('  function initAudioProcessorOnce()'), source.indexOf('  function applyPitchAndSpeed()'));

function graphFixture({ tone = true, unavailable = false, fail = false } = {}) {
  const gains = [];
  let sources = 0;
  const param = () => ({ value: 1, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } });
  class Context {
    createGain() {
      const node = { gain: param(), connect() {} };
      gains.push(node);
      return node;
    }
    createDynamicsCompressor() {
      if (fail) throw new Error('no compressor');
      return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} };
    }
    createMediaElementSource() { sources++; return { connect() {} }; }
  }
  const window = {};
  if (!unavailable) window.AudioContext = Context;
  const Tone = tone ? { context: new Context(), PitchShift: class { connect() {} } } : undefined;
  const audioPlayer = { volume: 0.7 };
  const sandbox = { window, Tone, audioPlayer, audioProcessorReady: false };
  vm.runInNewContext(processorSource + '\n' + initSource, sandbox);
  return {
    audioPlayer,
    attach() { sandbox.initAudioProcessorOnce(); return sandbox.audioProcessorReady; },
    enable() { window.AudioContext = Context; },
    set(v) {
      window.AudioProcessor.setVolume(v);
      if (!sandbox.audioProcessorReady) audioPlayer.volume = v;
    },
    output() { return audioPlayer.volume * (sandbox.audioProcessorReady ? gains[0].gain.value : 1); },
    sourceCount() { return sources; },
  };
}

test('fallback takes volume ownership once even when first attached at zero, with or without Tone', () => {
  for (const tone of [true, false]) {
    for (const first of [0, 0.7, 1]) {
      const f = graphFixture({ tone });
      f.set(first);
      assert.equal(f.output(), first);
      assert.equal(f.attach(), true);
      assert.equal(f.output(), first);
      for (const v of [0.7, 0, 0.7]) {
        f.set(v);
        assert.equal(f.audioPlayer.volume, 1);
        assert.equal(f.output(), v);
      }
      assert.equal(f.attach(), true);
      assert.equal(f.sourceCount(), 1);
    }
  }
});

test('unavailable or failed graph keeps direct element volume; later Web Audio takes the current value', () => {
  const failed = graphFixture({ fail: true });
  assert.equal(failed.attach(), false);
  failed.set(0.4);
  assert.equal(failed.audioPlayer.volume, 0.4);
  assert.equal(failed.sourceCount(), 0);
  const late = graphFixture({ tone: false, unavailable: true });
  assert.equal(late.attach(), false);
  late.set(0.33);
  assert.equal(late.audioPlayer.volume, 0.33);
  late.enable();
  assert.equal(late.attach(), true);
  assert.equal(late.audioPlayer.volume, 1);
  assert.equal(late.output(), 0.33);
});
