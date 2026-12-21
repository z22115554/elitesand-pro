'use strict';
// 已分離歌曲：「音量」拉桿只管伴奏、人聲只看「人聲」拉桿（使用者 2026-11-23 確認），
// 唯一例外是靜音：按靜音時人聲一起關。拉桿手動拉到 0 是「關伴奏、留人聲」，不是靜音。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');

test('調整預設音量仍會儲存，但只在未靜音且本首沒有記憶音量時影響當前輸出', () => {
  const start = src.indexOf("  if (defaultVolumeSlider) {\n    defaultVolumeSlider.addEventListener('input',");
  const end = src.indexOf('\n  }', start);
  assert.ok(start >= 0 && end > start, '要有預設音量 input 處理器');

  const defaultVolume = track => {
    const events = [];
    let input, muted = true;
    const slider = { value: '93', addEventListener(name, fn) { assert.equal(name, 'input'); input = fn; } };
    require('node:vm').runInNewContext(src.slice(start, end + 4), {
      defaultVolumeSlider: slider, endChristmasVolume() {},
      AudioProcessor: { setDefaultVolume: value => events.push(['save', value]) },
      currentLoadedTrack: () => track, isVolumeMuted: () => muted,
      setVolumeTransient: value => events.push(['apply', value]), renderTrackVolumeMemory() {},
    });
    input();
    assert.deepEqual(events.splice(0), [['save', .93]], '靜音中只儲存');
    muted = false;
    slider.value = '0';
    input(); // 伴奏 0% 本身不是整體靜音，仍是有效的預設設定。
    const expected = [['save', 0]];
    if (track?.volume == null) expected.push(['apply', 0]);
    assert.deepEqual(events, expected);
  };
  for (const track of [null, {}, { volume: 0 }, { volume: 42 }]) defaultVolume(track);
});

test('人聲總增益不跟伴奏音量走，只跟靜音狀態', () => {
  assert.doesNotMatch(src, /vocalsMasterGain\.gain\.value\s*=\s*vol\b/, '不可把伴奏音量套到人聲');
  assert.doesNotMatch(src, /vocalsMasterGain\.gain\.value\s*=\s*stGain/, '建立人聲鏈時也不可沿用伴奏音量');
  const assignments = src.match(/vocalsMasterGain\.gain\.value\s*=\s*[^;]+;/g) || [];
  assert.ok(assignments.length >= 2, '建立人聲鏈與調音量時都要設定');
  for (const a of assignments) assert.match(a, /isVolumeMuted\(\) \? 0 : 1/, a);
});


function playbackVolumeFixture({ desktop = true, native = false, store = new Map(), defaultGain = 0.7 } = {}) {
  const slice = (from, to) => {
    const start = src.indexOf(from);
    const end = src.indexOf(to, start);
    assert.ok(start >= 0 && end > start);
    return src.slice(start, end);
  };
  const volumeCode = slice('  function updateRangeFill', '  if (dom.normalizationToggle)');
  const memoryControls = slice("  SocketClient.on('track-volume:update'", '  if (defaultVolumeSlider) {\n    defaultVolumeSlider.addEventListener');
  const nodes = new Map();
  const timers = new Map();
  let nextTimer = 0;
  function el(id) {
    if (!nodes.has(id)) {
      const listeners = new Map();
      nodes.set(id, {
        value: '0', style: { setProperty() {} }, classList: { toggle() {} }, dataset: {}, setAttribute() {},
        addEventListener: (name, cb) => listeners.set(name, cb),
        dispatchEvent: (event) => listeners.get(event.type)?.(event),
      });
    }
    return nodes.get(id);
  }
  const slider = el('volume-slider');
  const setting = el('per-song-volume-toggle');
  const state = { playlist: [{ id: 'A', entryId: 'r1', volume: 35 }], currentTrackIndex: 0 };
  let globalDefault = Number(store.get('vk-volume') ?? defaultGain);
  const audioPlayer = { volume: globalDefault };
  const stGain = { gain: { value: globalDefault } };
  const vocalsMasterGain = { gain: { value: 1 } };
  const outputs = [], remoteWrites = [];
  const vm = require('node:vm');
  const context = vm.createContext({
    window: {}, document: { getElementById: el }, dom: { volumeSlider: slider }, state,
    loadedTrackEntryId: 'r1', desktopRouting: desktop, audioPlayer, stGain, vocalsMasterGain, Event,
    audioProcessorReady: !native,
    AudioProcessor: {
      getVolume: () => globalDefault,
      getDefaultVolume: () => globalDefault,
      setVolume(value, options) {
        outputs.push([value, options.remember]);
        if (options.remember !== false) { globalDefault = value; store.set('vk-volume', String(value)); }
      },
    },
    localStorage: {
      getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
    SocketClient: {
      on() {}, send() {},
      sendWithCallback(name, data) { remoteWrites.push([name, data]); },
    },
    setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
    clearTimeout: (id) => timers.delete(id),
  });
  const hooks = vm.runInContext(volumeCode + '\n' + memoryControls
    + '\n;({ toggleMute, isVolumeMuted, applyTrackVolume });', context);
  return {
    store, outputs, remoteWrites,
    setMode(checked) { setting.checked = checked; setting.dispatchEvent(new Event('change')); },
    setSlider(value) { slider.value = String(value); slider.dispatchEvent(new Event('input')); },
    select(id, entryId, remembered) {
      context.loadedTrackEntryId = entryId;
      state.playlist = [{ id, entryId, volume: remembered }];
      hooks.applyTrackVolume(state.playlist[0]);
    },
    muted: () => hooks.isVolumeMuted(),
    toggleMute: () => hooks.toggleMute(),
    gain: () => ({ slider: Number(slider.value), native: audioPlayer.volume, worklet: stGain.gain.value, vocals: vocalsMasterGain.gain.value }),
  };
}

for (const native of [true, false]) {
  test(`switching off per-song memory preserves explicit mute (${native ? 'native fallback' : 'Web Audio'})`, () => {
    const f = playbackVolumeFixture({ native });
    f.select('A', 'r1', 35);
    f.toggleMute();
    const oldOutputs = f.outputs.length;
    assert.equal(f.muted(), true);
    f.setMode(false);
    assert.equal(f.muted(), true);
    assert.equal(f.outputs.length, oldOutputs, 'the settings switch must not write to audio while muted');
    assert.equal(f.gain().slider, 0);
    if (native) assert.equal(f.gain().native, 0);
    assert.equal(f.gain().worklet, 0);
    assert.equal(f.gain().vocals, 0);
    assert.equal(f.store.get('vk-per-song-volume'), '0');
    assert.equal(f.toggleMute(), 35, 'unmuting the same song restores the pre-mute value');
    assert.equal(f.gain().vocals, 1);
    f.toggleMute();
    f.select('B', 'r2', 55);
    assert.equal(f.muted(), true, 'loading another track while the preference is off cannot unmute');
    assert.equal(f.toggleMute(), 35, 'the explicit unmute on this play restores the pre-mute value');
    assert.equal(f.gain().vocals, 1);
    assert.equal(f.remoteWrites.length, 0, 'the preference switch must not create a per-track volume or overwrite its memory');
    assert.equal(f.store.has('vk-volume'), false, 'the mute/restore does not change the saved global level');
    f.setSlider(64);
    f.select('C', 'r3', 85);
    assert.equal(f.gain().slider, 64, 'the next track follows the explicit global level while per-song mode is off');
    f.setMode(true);
    assert.equal(f.gain().slider, 85, 're-enabling the preference still restores the remembered level');
  });
}

test('turning memory on while muted and normal unmuted toggles retain their existing targets', () => {
  const f = playbackVolumeFixture({ native: true });
  f.select('A', 'r1', 35);
  f.setMode(false);
  assert.equal(f.gain().slider, 70);
  f.toggleMute();
  f.setMode(true);
  assert.equal(f.muted(), true);
  assert.equal(f.gain().native, 0);
  assert.equal(f.gain().vocals, 0);
  assert.equal(f.toggleMute(), 35, 'enabling memory still uses the chosen current track');
  f.select('B', 'r2', 55);
  assert.equal(f.gain().slider, 55);
  f.select('C', 'r3', null);
  assert.equal(f.gain().slider, 70, 'an unremembered next track still uses the global default');
  f.setMode(false);
  f.setSlider(0);
  assert.equal(f.muted(), false);
  assert.equal(f.gain().vocals, 1, 'the manual zero slider is not whole-output mute');
  f.setMode(true);
  assert.equal(f.muted(), false);
  assert.equal(f.gain().slider, 0, 'the manual global zero remains the default for the unremembered track');
  assert.equal(f.gain().vocals, 1);
  const manualZero = playbackVolumeFixture({ native: true });
  manualZero.select('A', 'r1', 35);
  manualZero.setSlider(0);
  assert.equal(manualZero.muted(), false);
  assert.equal(manualZero.gain().vocals, 1);
  manualZero.setMode(false);
  assert.equal(manualZero.gain().slider, 70, 'a preexisting manual zero does not block the normal unmuted mode switch');
  assert.equal(manualZero.gain().vocals, 1);
});

test('the desktop restart keeps the already stored mute intent and its original resume value', () => {
  const store = new Map();
  const f = playbackVolumeFixture({ store });
  f.select('A', 'r1', 35);
  f.toggleMute();
  f.setMode(false);
  assert.equal(f.muted(), true);
  const restarted = playbackVolumeFixture({ store });
  assert.equal(restarted.muted(), true);
  assert.equal(restarted.gain().worklet, 0);
  assert.equal(restarted.gain().vocals, 0);
  assert.equal(restarted.toggleMute(), 35);
});

test('靜音的判斷：按過靜音且拉桿在 0；手動拖拉桿就解除', () => {
  const fn = src.match(/function isVolumeMuted\(\) \{[\s\S]*?\n  \}/);
  assert.ok(fn, '要有 isVolumeMuted()');
  assert.match(fn[0], /volumeBeforeMute !== null/);
  assert.match(fn[0], /=== 0/);
  // 靜音先記住音量再歸零，input 事件裡 isVolumeMuted() 才會是 true
  const toggle = src.match(/function toggleMute\(\) \{[\s\S]*?\n  \}/)[0];
  assert.ok(toggle.indexOf('volumeBeforeMute = current') < toggle.indexOf('setVolumeTransient(0)'));
  // 手動拖拉桿（非 setVolumeTransient）會清掉靜音狀態
  assert.match(src, /if \(!transientVolumeChange\) volumeBeforeMute = null;/);
});


function muteFixture(initialVolume = 70, stored = null) {
  const vm = require('node:vm');
  const source = name => {
    const start = src.indexOf('function ' + name + '() {');
    assert.ok(start >= 0, name);
    return src.slice(start, src.indexOf('\n  }', start) + 4);
  };
  const initStart = src.indexOf('  const INTENTIONAL_MUTE_KEY =');
  const initEnd = src.indexOf('  // 靜音＝', initStart);
  assert.ok(initStart >= 0 && initEnd > initStart);
  return vm.runInNewContext(`
    const desktopRouting = true;
    const dom = { volumeSlider: { value: String(initialVolume) } };
    let persisted = stored, vocal = 1;
    const localStorage = {
      getItem() { return persisted; },
      setItem(_key, value) { persisted = value; },
      removeItem() { persisted = null; },
    };
    function setVolumeTransient(value) {
      dom.volumeSlider.value = String(value);
      vocal = isVolumeMuted() ? 0 : 1;
      return value;
    }
    ${src.slice(initStart, initEnd)}
    ${source('isVolumeMuted')}
    ${source('toggleMute')}
    ({ read: () => ({ volume: Number(dom.volumeSlider.value), vocal, persisted, muted: isVolumeMuted() }),
      toggle: toggleMute, selectMutedVolume: value => { volumeBeforeMute = value; },
    });
  `, { initialVolume, stored });
}

test('切到記憶 0% 的歌，在兩次靜音循環中都只恢復人聲', () => {
  const f = muteFixture();
  assert.equal(f.toggle(), 0);
  f.selectMutedVolume(0);
  for (let i = 0; i < 2; i++) {
    assert.equal(f.read().vocal, 0);
    assert.equal(f.toggle(), 0);
    assert.equal(f.read().vocal, 1);
    assert.equal(f.read().muted, false);
    assert.equal(f.read().persisted, null);
    assert.equal(f.toggle(), 0);
    assert.equal(f.read().muted, true);
    assert.equal(f.read().persisted, '0');
  }
});

test('非零音量仍原值恢復，重開只認儲存的有效靜音值，包括明確的 0', () => {
  const normal = muteFixture(47);
  assert.equal(normal.toggle(), 0);
  assert.equal(normal.read().persisted, '47');
  assert.equal(normal.toggle(), 47);
  assert.equal(normal.read().vocal, 1);
  const zero = muteFixture(0);
  assert.equal(zero.read().muted, false);
  assert.equal(zero.toggle(), 0);
  assert.equal(zero.read().vocal, 0);
  assert.equal(zero.read().persisted, '0');
  for (const [stored, previous] of [['0', 0], ['47', 47]]) {
    const restarted = muteFixture(70, stored);
    assert.equal(restarted.read().muted, true);
    assert.equal(restarted.read().volume, 0);
    assert.equal(restarted.read().vocal, 0);
    assert.equal(restarted.toggle(), previous);
    assert.equal(restarted.read().vocal, 1);
  }
  for (const stored of [null, '', ' ', 'invalid', 'Infinity', '-1', '101']) {
    const restarted = muteFixture(70, stored);
    assert.equal(restarted.read().muted, false);
    assert.equal(restarted.read().volume, 70);
    assert.equal(restarted.read().vocal, 1);
  }
});

test('clearing this song’s volume memory never unmutes current playback', () => {
  const vm = require('node:vm');
  const start = src.indexOf("  if (trackVolumeReset) {\n    trackVolumeReset.addEventListener('click'");
  const end = src.indexOf('  if (perSongVolumeToggle)', start);
  assert.ok(start >= 0 && end > start);
  const handler = src.slice(start, end);
  for (const muted of [false, true]) for (const defaultVolume of [0, 70]) {
    let onClick;
    const events = [];
    vm.runInNewContext(handler, {
      trackVolumeReset: { addEventListener: (type, fn) => { assert.equal(type, 'click'); onClick = fn; } },
      currentLoadedTrack: () => ({ id: 'song' }),
      cancelTrackVolumeSave: (id) => events.push(['cancel', id]),
      setTrackVolumeMemory: (id, volume) => events.push(['memory', id, volume]),
      SocketClient: { sendWithCallback: (type, data) => events.push([type, data.trackId, data.volume]) },
      isVolumeMuted: () => muted,
      defaultVolumePercent: () => defaultVolume,
      setVolumeTransient: (percent) => events.push(['output', percent]),
      renderTrackVolumeMemory() {},
    });
    onClick();
    assert.deepEqual(events, [
      ['cancel', 'song'], ['memory', 'song', null], ['track-volume:set', 'song', null],
      ...(muted ? [] : [['output', defaultVolume]]),
    ], JSON.stringify({ muted, defaultVolume }));
  }
});
