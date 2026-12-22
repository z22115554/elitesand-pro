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
    children: [], dataset: {}, _text: '',
    set textContent(value) { this._text = value; this.children.length = 0; },
    get textContent() { return this._text; },
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
    classList: {
      add(name) { classes.add(name); }, remove(name) { classes.delete(name); },
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
  };
}

function fixture() {
  const begin = source.indexOf('  let lastLyricNowPaint =');
  const end = source.indexOf('  // 倒數對齊：從第一句前', begin);
  assert.ok(begin >= 0 && end > begin);
  const host = node(), seek = [];
  let click, now = 1000;
  host.addEventListener = (_, fn) => { click = fn; };
  const track = { id: 'song', entryId: 'entry-1', lyricsType: 'krc', parsedLyrics: [
    { time: 1000, text: '甲乙', words: [{ text: ' ', start: 50 }, { text: '甲', start: 200 }, { text: '乙', start: 400 }] },
    { time: 2000, text: '丙丁', words: [{ text: '丙', start: 0 }, { text: '丁', start: 350 }] },
  ] };
  const state = { playlist: [track, { ...track, entryId: 'entry-2' }], currentTrackIndex: 0 };
  const context = {
    ChristmasCardLyrics: require('../public/js/christmas-card-lyrics'),
    dom: { lyricNowLine: host }, state, currentTrackId: () => state.playlist[state.currentTrackIndex]?.id,
    AppShared: { lyricS2T: { enabled: () => false, ready: () => false, convert: (s) => s } },
    document: { createDocumentFragment: node, createElement: node },
    lastPlayTimeMs: 1800, currentOffsetMs: 100, Date: { now: () => now },
    seekLoadedTrack: (seconds) => seek.push(seconds), t: (v) => v,
  };
  const render = vm.runInNewContext(source.slice(begin, end) + '\nrenderHomeLyricNow;', context);
  render();
  return { state, track, seek, render, setClock: (wall, playing) => { now = wall; context.lastPlayTimeMs = playing; },
    dot: () => host.children[0].children[0].children[1],
    click: (dot) => click({ target: { closest: () => dot } }) };
}

test('播放已跨句而畫面仍在節流時，點舊句可見的字回到該字，而非下一句', () => {
  const f = fixture();
  const dot = f.dot();
  f.setClock(1080, 2150);
  f.render();
  assert.equal(f.dot(), dot);
  f.click(dot);
  assert.deepEqual(f.seek, [1.1]);
});

test('切到同首的另一個播放項目後，忽略前一列還沒清掉的字點', () => {
  const f = fixture();
  const dot = f.dot();
  f.state.currentTrackIndex = 1;
  f.click(dot);
  assert.deepEqual(f.seek, []);
  f.render(true);
  assert.notEqual(f.dot(), dot);
  f.click(f.dot());
  assert.deepEqual(f.seek, [1.1]);
});

test('同句只更新時碼仍可跳到新位置；清空後不再接受已卸下的點', () => {
  const f = fixture();
  const dot = f.dot();
  f.track.parsedLyrics[0].words[1].start = 500;
  f.render(true);
  assert.equal(f.dot(), dot);
  f.click(dot);
  assert.deepEqual(f.seek, [1.4]);
  f.track.parsedLyrics = [];
  f.render(true);
  f.click(dot);
  assert.deepEqual(f.seek, [1.4]);
});

test('採用簡轉繁設定時，只有實際切換才補畫待命歌詞，原文與搜尋規則不變', async () => {
  const read = file => fs.readFileSync(join(__dirname, '../public/js', file), 'utf8');
  const context = {
    window: {}, document: { getElementById() {}, querySelector() {} },
    OpenCC: { Converter: () => s => s.replace(/爱/g, '愛') },
    globalDisplaySettings: {}, serverSettingsApplied: false, setSaveStatus() {}, TEMPLATE_IDS: ['classic'],
    TEMPLATE_SETTING_KEY: 'lyricTemplateSettings', PRESET_KEY: 'lyricPresets',
    cleanSettingSnapshot: s => s, normalizeTemplateSettings: () => ({}), normalizePresets: () => [],
    templateDefaults: () => ({}), normalizeAnchor: s => s, offsetHold: null, zoneHolds: {},
    saveSettings() {}, refreshControls() {}, renderLyricPresetUI() {}, previewToIframe() {},
  };
  vm.runInNewContext(read('app-shared.js'), context);
  const shared = context.window.AppShared;
  const s2t = shared.lyricS2T;
  await s2t.ensure();
  const src = read('lyric-extras.js');
  // The excerpt below starts after the real preset limit declaration.
  vm.runInNewContext(src.match(/const MAX_LYRIC_PRESETS\s*=\s*\d+;/)[0], context);
  const { apply, adopt } = vm.runInNewContext(src.slice(src.indexOf('  function applyServerSettings('),
    src.indexOf('  function previewToIframe(')) +
    '\n({ apply: applyServerSettings, adopt: adoptServerSettings });', context);
  const paints = [], timeline = [];
  shared.refreshTimelineText = () => timeline.push(s2t.convert('爱'));
  shared.renderHomeLyricNow = force => paints.push([force, s2t.convert('爱')]);
  assert.equal(s2t.convert('爱'), '愛');
  const reconnect = lyricSettings => {
    context.serverSettingsApplied = false;
    adopt({ lyricSettings });
  };
  reconnect({ convertTraditional: false });
  assert.equal(s2t.convert('爱'), '爱');
  assert.equal(s2t.fold('爱'), '愛');
  reconnect({ template: 'classic' });
  reconnect({ convertTraditional: 'true' });
  reconnect({ convertTraditional: false });
  adopt({ lyricSettings: { convertTraditional: true } }); // 同一連線重複同步
  assert.deepEqual(paints, [[true, '爱']]);
  apply({ convertTraditional: true });
  assert.deepEqual(paints, [[true, '爱'], [true, '愛']]);
  assert.deepEqual(timeline, ['爱']); // 廣播本來就有自己的文字重繪
  assert.equal(s2t.convert('爱', '爱かな'), '爱');
  assert.equal(s2t.convert('爱', null, [{ text: '爱' }, { text: 'かな' }]), '爱');
});

test('對時中的簡繁刷新只換文字，不重建逐字按鈕或遺失當前格；敲擊中沿用現有草稿', () => {
  const src = fs.readFileSync(join(__dirname, '../public/js/app-lyrics-timeline.js'), 'utf8');
  const labels = [{}, {}], selected = {}, title = {};
  const area = {
    querySelectorAll: css => css === '.lt-chip-t' ? labels : [],
    querySelector: css => css === '.lt-wsel b' ? selected : css === '.lt-chip.is-sel .lt-chip-t' ? labels[1] : null,
  };
  const rows = {
    querySelectorAll: () => [{ dataset: { idx: 3 }, querySelector: () => title }],
    querySelector: css => css === '.lt-words[data-words-for="3"]' ? area : null,
  };
  const context = {
    AppShared: {}, dom: { ltRows: rows, ltModal: { hidden: false } }, ltRowsData: [], ltOpenId: 3, ltTap: null,
    lineOf: () => ({ text: '写声' }), draftFor: () => ({ units: [{ text: '写' }, { text: '声 ' }] }),
    s2tText: text => text.replace('写声', '寫聲'), s2tWord: text => text.replace('写', '寫').replace('声', '聲'),
    renderWordArea() { assert.fail('不應重建逐字控制'); },
  };
  const refresh = vm.runInNewContext(src.slice(src.indexOf('  function updateTimelineText('),
    src.indexOf('  function updateTimelineTime(')) + '\nupdateTimelineText', context);
  refresh();
  assert.equal(title.textContent, '寫聲');
  assert.deepEqual(labels.map(x => x.textContent), ['寫', '聲 ']);
  assert.equal(selected.textContent, '聲');
  context.ltTap = { state: { draft: { units: [{ text: '声' }, { text: '写' }] } } };
  refresh();
  assert.deepEqual(labels.map(x => x.textContent), ['聲', '寫']);
});
