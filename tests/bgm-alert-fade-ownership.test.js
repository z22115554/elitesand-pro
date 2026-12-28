'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-bgm.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  let now = 0, nextTimer = 0;
  const timers = new Map(), events = new Map(), clicks = new Map(), reported = [];
  const track = { id: 'fixture', title: 'Synthetic', filename: 'fixture.ogg' };
  const button = { addEventListener(event, fn) { clicks.set(event, fn); } };
  const audio = {
    style: {}, src: '', paused: true, currentTime: 20, plays: 0, pauses: 0,
    addEventListener() {},
    play() { this.paused = false; this.plays++; return Promise.resolve(); },
    pause() { this.paused = true; this.pauses++; },
  };
  // A held but unpaused element advances its media clock, even if its gain is zero.
  function tick(ms) {
    const until = now + ms;
    const advance = (next) => {
      if (!audio.paused) audio.currentTime += (next - now) / 1000;
      now = next;
    };
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      advance(due[1].at);
      timers.delete(due[0]);
      due[1].fn();
    }
    advance(until);
  }
  const window = {
    addEventListener() {},
    AudioContext: class {
      get currentTime() { return now / 1000; }
      createMediaElementSource() { return { connect() {} }; }
      createGain() {
        return { connect() {}, gain: { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } };
      }
    },
  };
  vm.runInNewContext(source, {
    window, AppShared: {}, SharedUtils: { escapeHtml: String },
    document: {
      createElement: () => audio, body: { appendChild() {} }, readyState: 'complete',
      getElementById: id => id === 'bgm-transport-play' ? button : null,
      addEventListener() {},
    },
    SocketClient: {
      on: (event, fn) => events.set(event, fn),
      send: (event, data) => { if (event === 'bgm:status') reported.push(data.playing); },
      sendWithCallback(event, _data, reply) {
        assert.equal(event, 'bgm:list');
        reply({ tracks: [track], trackIds: [track.id] });
      },
    },
    setTimeout(fn, delay) { timers.set(++nextTimer, { at: now + delay, fn }); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const emit = (event, data) => events.get(event)(data);
  emit('bgm:settings:update', { enabled: true, volume: 70 });
  emit('overlay-show:settings', { alerts: { timing: { bgm: 'pause', bgmDuck: 25 } } });
  return {
    audio, tick, reported, window, setEnabled: enabled => emit('bgm:settings:update', { enabled }),
    click() { assert.equal(button.disabled, false); clicks.get('click')(); },
    alertStart: () => emit('overlay-show:play', { kind: 'alert', id: 'synthetic', durationMs: 4000 }),
    alertEnd: () => emit('overlay-show:clear', { kind: 'alert', id: 'synthetic' }),
    cursor: () => Number(audio.currentTime.toFixed(2)),
  };
}

for (const clickWhileHeld of [true, false]) {
  test(clickWhileHeld ? 'BGM Play during an alert hold keeps the pending physical pause' :
    'an ordinary alert still pauses and resumes the same BGM', async () => {
    const f = fixture();
    f.click();
    await settle();
    assert.deepEqual(f.reported, [true]);
    f.alertStart();
    f.tick(100);
    assert.deepEqual(f.reported, [true, false]);
    assert.equal(f.audio.paused, false, 'the previous track is still fading');
    if (clickWhileHeld) f.click();
    f.tick(3900);
    assert.equal(f.audio.plays, 1, 'the held click does not play during the alert');
    assert.equal(f.audio.paused, true, 'the fade must still end in a media pause');
    assert.equal(f.audio.pauses, 1);
    assert.equal(f.cursor(), 20.28, 'the muted clock stops instead of skipping part of the song');

    f.alertEnd();
    f.tick(699);
    assert.equal(f.audio.plays, 1);
    f.tick(1);
    await settle();
    assert.equal(f.audio.plays, 2);
    assert.equal(f.audio.paused, false);
    assert.equal(f.cursor(), 20.28);
    assert.deepEqual(f.reported, [true, false, true]);
  });
}

test('a permitted quick manual resume still cancels the older scheduled pause', async () => {
  const f = fixture();
  f.click();
  await settle();
  f.click();
  f.tick(100);
  f.click();
  await settle();
  f.tick(240);
  assert.equal(f.audio.plays, 2);
  assert.equal(f.audio.pauses, 0);
  assert.equal(f.audio.paused, false);
  assert.deepEqual(f.reported, [true, false, true]);
});

test('Player Mode keeps the live song and its BGM hold after a live outro pause', async () => {
  const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8').replace(/\r\n/g, '\n');
  const playback = read('app-playback.js'), panel = read('player-mode.js');
  const fn = (script, name) => {
    const a = script.indexOf('  function ' + name + '('), b = script.indexOf('\n  }\n', a);
    assert.ok(a >= 0 && b > a, name);
    return script.slice(a, b + 4);
  };
  for (const kind of ['local', 'server', 'back', 'new-pause', 'no-bgm', 'ordinary']) {
    const f = fixture(), w = f.window, timers = new Map(), armed = [], stops = [], views = [], marked = [];
    if (kind === 'no-bgm') f.setEnabled(false);
    const row = { id: 'song', entryId: 'entry', title: 'A', parsedLyrics: [{ time: 280000, duration: 5000, text: 'end' }] };
    const state = { currentTrackIndex: 0, playlist: [row] };
    let next = 0;
    const ui = { renderPlaylist() {}, showToast() {}, desktopMissingAudioOwner: { clear() {} } };
    const c = vm.createContext({
      window: w, AppShared: ui, state, mode: 'live', isPlaying: true, PlaybackSequence: require('../public/js/playback-sequence'),
      loadedTrackEntryId: row.entryId, stLoadToken: 1, lastPlayTimeMs: 298000, currentOffsetMs: 0, outroPauseFinishSec: 8, outroPauseTimer: null,
      desktopRouting: false, dualAudioModeEnabled: false, useSoundTouch: false, separationActive: false, christmasVolume: null,
      stActive: () => false, audioPlayer: { duration: 300, pause() {} }, updatePlayButton() {}, setAudioErrorSkipIntent() {},
      currentLoadedTrack: () => row, markLocalTrackPlayed: () => marked.push(row.entryId),
      stopPlayback() {}, practiceTakesOverEnd: () => false, t: key => key,
      setTimeout(cb, ms) { assert.equal(ms, 8000); timers.set(++next, cb); armed.push(cb); return next; }, clearTimeout: id => timers.delete(id),
      SocketClient: { send(type, p) { if (type === 'play:stop') stops.push(p.reason); } }, CustomEvent: class { constructor(type) { this.type = type; } },
      document: { getElementById: () => ({ click: () => c.requestPlayback(false) }), body: { classList: { toggle() {} } } },
      renderSwitch() {}, transition: { go() {} }, renderAll() {}, reconcile() {}, setFull() {}, cancelJobs() {}, stopAudio() {},
      localStorage: { setItem() {} }, MODE_KEY: 'test',
    });
    w.dispatchEvent = e => views.push(e.type);
    w.AppShared = ui; ui.isPlaying = () => c.isPlaying;
    w.PlayerModeSwitch = require('../public/js/player-mode-switch');
    w.PlayerMode = { isActive: () => c.mode === 'player' };
    const a = playback.indexOf('  AppShared.requestPlayback = requestPlayback;'), b = playback.indexOf('  AppShared.adjustVolume = adjustVolume;', a);
    assert.ok(a >= 0 && b > a);
    vm.runInContext(['requestPlayback', 'cancelOutroPauseFinish', 'loadedDurationMs', 'pausedPastLyrics',
      'scheduleOutroPauseFinish', 'finishCurrentTrack'].map(n => fn(playback, n)).join('\n') +
      '\n' + playback.slice(a, b) + fn(panel, 'applyMode'), c);
    w.AppBgm.syncWithPlayback(true);
    if (kind === 'ordinary' || kind === 'server') c.requestPlayback(false);
    if (kind !== 'ordinary') {
      // Server pauses before its mode broadcast; a local switch pauses first and receives the echo later.
      c.applyMode('player', { cause: kind === 'server' ? 'server' : 'user' });
      c.requestPlayback(false);
      assert.equal(c.isPlaying, false);
      const retired = armed.slice();
      if (kind === 'back' || kind === 'new-pause') {
        c.applyMode('live', { cause: 'user' });
        if (kind === 'new-pause') {
          c.isPlaying = true; w.AppBgm.syncWithPlayback(true);
          c.requestPlayback(false);
        }
      }
      for (const cb of retired) cb(); // stale timer delivery cannot take over
    }
    for (const cb of [...timers.values()]) cb();
    f.tick(5000); await settle();
    const finished = kind === 'ordinary' || kind === 'new-pause';
    assert.equal(state.currentTrackIndex, finished ? -1 : 0, kind);
    assert.deepEqual(marked, finished ? ['entry'] : [], kind);
    assert.deepEqual(views, finished ? ['track:unloaded'] : [], kind);
    assert.deepEqual(stops, finished ? ['outro-paused'] : [], kind);
    assert.equal(f.audio.plays, finished || kind === 'back' ? 1 : 0, kind);
  }
});
