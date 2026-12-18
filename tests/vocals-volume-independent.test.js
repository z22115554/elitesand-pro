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
