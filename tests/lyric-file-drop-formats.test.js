'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const I18n = require('../public/js/i18n');
const src = fs.readFileSync(require.resolve('../public/js/app-lyrics-timeline.js'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
const accept = html.match(/id="lyrics-file-input"[^>]*accept="([^"]+)"/)?.[1];
assert.ok(accept);

function setup(hasInput = true) {
  const events = {}, uploaded = [], toasts = [];
  const zone = { classList: { add() {}, remove() {} }, addEventListener(name, fn) { events[name] = fn; } };
  const dom = { lyricsDropZone: zone, lyricsFileInput: hasInput ? { accept } : null };
  vm.runInNewContext(src.slice(src.indexOf('  // 歌詞檔案拖曳上傳'), src.indexOf('  if (dom.lyricsFileInput) {\n')), {
    dom, window: { I18n }, tr: (text) => text,
    AppShared: { showToast: (...args) => toasts.push(args) },
    uploadLyricsFile: (file) => uploaded.push(file.name),
  });
  return { uploaded, toasts, drop(...names) { events.drop({
    preventDefault() {}, stopPropagation() {}, dataTransfer: { files: names.map((name) => ({ name })) },
  }); } };
}

test('desktop drop accepts every file picker suffix, including uppercase KRC', () => {
  const ui = setup();
  for (const ext of accept.split(',')) ui.drop('test' + ext.toUpperCase());
  assert.deepEqual(ui.uploaded, accept.split(',').map((ext) => 'test' + ext.toUpperCase()));
  assert.ok(ui.uploaded.includes('test.KRC'));
  assert.deepEqual(ui.toasts, []);
});

test('drop skips unsupported files in a selection; fallback accepts KRC', () => {
  const ui = setup(false);
  ui.drop('no.exe', 'yes.KRC', 'later.lrc');
  assert.deepEqual(ui.uploaded, ['yes.KRC']);
});

test('unsupported or empty drops give a translated message without echoing the name', () => {
  const ui = setup();
  I18n.setLocale('en', { persist: false, updateQuery: false });
  ui.drop('private-name.krc.exe');
  assert.deepEqual(ui.uploaded, []);
  assert.equal(ui.toasts[0][1], 'error');
  for (const ext of accept.split(',')) assert.ok(ui.toasts[0][0].includes(ext));
  assert.doesNotMatch(ui.toasts[0][0], /private-name/);
  ui.drop();
  assert.deepEqual(ui.toasts.at(-1), ['No lyrics file selected', 'error']);
});

test('drop follows the picker suffix selection across generated mixed-case names and invalid neighbors', () => {
  let seed = 0x8d66970f;
  const formats = accept.split(',');
  const ui = setup();
  const expected = [];
  for (let round = 0; round < 45; round++) {
    const suffix = formats[round % formats.length];
    const casing = Array.from(suffix, (character) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 31 ? character.toUpperCase() : character.toLowerCase();
    }).join('');
    const allowed = '夜空.live.' + round + casing;
    const unsupported = 'looks-allowed' + casing + '.backup';
    const other = 'later' + formats[(round + 1) % formats.length];
    ui.drop(unsupported, allowed, other);
    expected.push(allowed);
    assert.deepEqual(ui.uploaded, expected);
  }
  assert.deepEqual(ui.toasts, []);
});

function parsingFixture() {
  const start = src.indexOf('  // 歌詞檔案解析');
  const fn = src.indexOf('  async function uploadLyricsFile');
  const end = src.indexOf('  // 貼上歌詞按鈕', fn);
  assert.ok(fn >= 0 && end > fn);
  const replies = [], applied = [], toasts = [];
  let target = 'song-a';
  const upload = vm.runInNewContext(src.slice(start < 0 ? fn : start, end) + '\nuploadLyricsFile;', {
    FormData: class { append() {} }, window: {}, tr: value => value,
    AppShared: { showToast: (...args) => toasts.push(args) },
    PinAuth: { fetchWithPin: () => new Promise((resolve, reject) => replies.push({ resolve, reject })) },
    prepTargetTrackId: () => target,
    applyManualLyrics: (id, lyrics) => applied.push([id, lyrics]),
  });
  const reply = (index, lyrics) => replies[index].resolve({
    json: async () => ({ success: true, lyrics, lyricsType: 'lrc', parsedLyrics: [], lineCount: 1 }),
  });
  return { upload, select: id => { target = id; }, applied, toasts, replies, reply };
}

test('overlapping file parses only apply the newest file for each song', async () => {
  const f = parsingFixture();
  const old = f.upload({});
  const latest = f.upload({});
  f.select('song-b');
  const other = f.upload({});
  f.reply(1, 'new-a'); await latest;
  f.reply(2, 'new-b'); await other;
  f.reply(0, 'old-a'); await old;
  assert.deepEqual(f.applied, [['song-a', 'new-a'], ['song-b', 'new-b']]);
  assert.equal(f.toasts.length, 2);
});

test('superseded upload errors are quiet but the current failure is shown', async () => {
  const f = parsingFixture();
  const old = f.upload({});
  const current = f.upload({});
  f.replies[0].reject(new Error('old'));
  await old;
  assert.deepEqual(f.toasts, []);
  f.replies[1].resolve({ json: async () => ({ success: false, error: 'Current failure' }) });
  await current;
  assert.deepEqual(f.toasts, [['Current failure', 'error']]);
  assert.deepEqual(f.applied, []);
});

test('desktop picker rejects a changed song before upload, not a reorder or another copy of the same song', () => {
  const handlers = {}, sent = [], alerts = [];
  const input = { addEventListener(name, fn) { handlers[name] = fn; } };
  const state = { playlist: [{ id: 'a' }, { id: 'b' }, { id: 'a' }], currentTrackIndex: 0 };
  let index = 0;
  const start = src.indexOf('  if (dom.lyricsFileInput) {');
  const end = src.indexOf('  let pasteTargetId', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(src.slice(start, end), {
    dom: { lyricsFileInput: input }, state, AppShared: { prepTargetIndex: () => index, showToast: text => alerts.push(text) },
    uploadLyricsFile: file => sent.push(file.name), T: key => key, console: { warn() {} },
  });
  const finish = (name) => { input.files = [{ name }]; input.value = name; handlers.change(); assert.equal(input.value, ''); };
  handlers.click?.();
  index = 1;
  finish('a.lrc');
  assert.deepEqual(sent, []);
  assert.deepEqual(alerts, ['validation.lyricsTargetChanged']);
  handlers.click?.();
  handlers.cancel?.();
  index = 0;
  handlers.click?.();
  index = 2;
  finish('a.lrc');
  handlers.click?.();
  state.playlist = [{ id: 'b' }, { id: 'a' }];
  index = 1;
  finish('a2.lrc');
  handlers.click?.();
  state.playlist = [{ id: 'b' }];
  index = 0;
  finish('missing.lrc');
  handlers.click?.();
  finish('b.lrc');
  assert.deepEqual(sent, ['a.lrc', 'a2.lrc', 'b.lrc']);
  assert.equal(alerts.length, 2);
});

const prepSrc = fs.readFileSync(require.resolve('../public/js/live-prep.js'), 'utf8');
const appSrc = fs.readFileSync(require.resolve('../public/js/app.js'), 'utf8');
const panelCss = fs.readFileSync(require.resolve('../public/css/panel.css'), 'utf8');
const uploadGroup = html.slice(html.indexOf('<summary>歌詞純文字 / 上傳覆蓋</summary>'), html.indexOf('</details>', html.indexOf('<summary>歌詞純文字 / 上傳覆蓋</summary>')));
const localeOptions = { persist:false, updateQuery:false };

function part(source, a, b) {
  const start = source.indexOf(a);
  const end = source.indexOf(b, start + a.length);
  assert.ok(start >= 0 && end > start, a);
  return source.slice(start, end);
}

function ownerFixture() {
  const events = new Map(), nodes = new Map(), packets = [], parses = [], toasts = [];
  const controls = { accept };
  const loaded = { id:'loaded-a', entryId:'live-a', title:'同名曲', artist:'演唱者甲', lyrics:'[00:01.00]A-only synthetic text', lyricsType:'lrc' };
  const prepared = { id:'prep-b', entryId:'queue-b', title:'同名曲', artist:'準備者乙', lyrics:'[00:01.00]B-only synthetic text', lyricsType:'lrc' };
  const state = { playlist: [loaded, prepared], currentTrackIndex: 0 };
  let pendingRender;
  function node(id) {
    if (!nodes.has(id)) {
      const handlers = new Map();
      nodes.set(id, {
        handlers, dataset: {}, textContent: '', innerHTML: '',
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener: (type, listen) => handlers.set(type, listen),
        querySelector() { return null; }, setAttribute() {},
      });
    }
    return nodes.get(id);
  }
  const dom = { lyricsFileInput: Object.assign(node('lyrics-file-input'), controls),
    lyricsDropZone: node('lyrics-drop-zone'), lyricsPreview: node('lyrics-preview') };
  dom.lyricsFileInput.click = () => dom.lyricsFileInput.handlers.get('click')();
  const AppShared = {
    state, isPlaying: () => true, showToast: (...args) => toasts.push(args), renderPlaylist() {},
  };
  function getElementById(id) {
    if (id === 'lyrics-picker-modal') return null;
    if (id === 'lyrics-upload-target' && !uploadGroup.includes('id="lyrics-upload-target"')) return null;
    return node(id);
  }
  const env = vm.createContext({
    state, playlist: state.playlist, currentTrackIndex: state.currentTrackIndex, dom, AppShared, T: I18n.t, t: I18n.t, I18n, tr: v => v, escapeHtml: v => v,
    root: node('live-prep'), getElementById, $: getElementById,
    window: { I18n, addEventListener: (type, fn) => events.set(type,fn) },
    document: { dispatchEvent() {} }, CustomEvent: class {}, console:{ warn() {} },
    drawWave() {}, markRows() {}, setTimeout(fn) { pendingRender = fn; return 1; },
    FormData: class { append() {} },
    PinAuth: { fetchWithPin: async (endpoint, options) => {
      assert.equal(endpoint, '/api/lyrics/upload');
      assert.equal(options.method, 'POST');
      parses.push(endpoint);
      return { json: async () => ({
        success:true, lyrics:'[00:01.00]New synthetic lyric', lyricsType:'lrc', parsedLyrics:[], lineCount:1,
      }) };
    }},
    SocketClient: { send(event,payload) { packets.push([event,payload.trackId,payload.lyrics]); return true; } },
  });
  vm.runInContext([
    part(prepSrc, '  const els = {', '  // ─── 波形'),
    part(prepSrc, '  let renderTimer = 0;', '  els.load?.addEventListener'),
    prepSrc.split('\n').find(line => line.includes("window.addEventListener('i18n:change', scheduleRender)")),
    part(appSrc, '  let lastLyricsPreviewText;', "  window.addEventListener('i18n:change'"),
    part(src, '  // 歌詞檔案拖曳上傳', '  // 貼上歌詞按鈕'),
    part(src, '  function applyManualLyrics(', '  // 供 window.VKState.applyManualLyrics'),
    'AppShared.renderLyricsPreview = renderLyricsPreview; render();',
  ].join('\n'), env);
  function render() {
    // The canonical app.js snapshot handler feeds the loaded current row, not LivePrep's pin.
    assert.ok(appSrc.includes('if (nowCurrent) renderLyricsPreview(nowCurrent.lyrics);'));
    env.currentTrackIndex = state.currentTrackIndex;
    AppShared.renderLyricsPreview(state.playlist[state.currentTrackIndex]?.lyrics);
    vm.runInContext('render()', env);
  }
  render();
  function clickInput() { dom.lyricsDropZone.handlers.get('click')(); }
  function changedInput(name) {
    dom.lyricsFileInput.files = [{ name }];
    dom.lyricsFileInput.handlers.get('change')();
  }
  return { state, loaded, prepared, packets, parses, toasts, clickInput, changedInput, render,
    title: () => node('live-prep-title').textContent,
    preview: () => dom.lyricsPreview.innerHTML,
    label: () => getElementById('lyrics-upload-target')?.textContent,
    rawLabelHTML: () => getElementById('lyrics-upload-target')?.innerHTML,
    select(song) { env.selected = song; vm.runInContext('select(selected.id, selected.entryId)', env); },
    language(locale) { I18n.setLocale(locale, localeOptions); events.get('i18n:change')(); pendingRender(); },
    drop() { dom.lyricsDropZone.handlers.get('drop')({
      preventDefault() {}, stopPropagation() {}, dataTransfer: { files: [{ name:'synthetic.lrc' }] },
    }); },
  };
}

const eventually = () => new Promise(setImmediate);

test('after opening the shared Live tools, loaded A preview stays A while a file dropped for prep B declares and writes B', async () => {
  I18n.setLocale('zh-TW', localeOptions);
  const ui = ownerFixture();
  ui.select(ui.prepared);
  assert.equal(ui.title(), ui.prepared.title);
  assert.match(ui.preview(), /A-only synthetic text/);
  assert.doesNotMatch(ui.preview(), /B-only/);
  ui.drop(); await eventually();
  assert.deepEqual(ui.packets, [['lyrics:manual','prep-b','[00:01.00]New synthetic lyric']]);
  assert.match(ui.preview(), /A-only synthetic text/);
  assert.match(uploadGroup, /data-i18n="livePrep\.loadedLyricsPreview"[^>]*>目前載入歌曲的歌詞預覽[^]*id="lyrics-preview"[^]*id="lyrics-drop-zone"/);
  assert.doesNotMatch(uploadGroup, /覆蓋目前歌詞/);
  assert.equal(ui.label(), '上傳會覆蓋：同名曲 · 準備者乙');
});

test('normal file chooser keeps the program-selected song, and a stale chooser still does not send', async () => {
  I18n.setLocale('en', localeOptions);
  const ui = ownerFixture();
  ui.select(ui.prepared);
  ui.clickInput(); ui.changedInput('first.lrc'); await eventually();
  assert.deepEqual(ui.packets.map(x => x[1]), ['prep-b']);
  ui.clickInput();
  ui.state.playlist = [ui.loaded];
  ui.render();
  ui.changedInput('stale.lrc'); await eventually();
  assert.equal(ui.parses.length, 1);
  assert.equal(ui.packets.length, 1);
  assert.equal(ui.label(), 'Upload replaces lyrics for: 同名曲 · 演唱者甲');
});

test('loaded and preparation owner coincide, and a missing audio track keeps its existing upload eligibility', async () => {
  I18n.setLocale('zh-TW', localeOptions);
  const ui = ownerFixture();
  const followLabel = ui.label();
  ui.prepared.audioMissing = true;
  ui.select(ui.prepared);
  const missingAudioLabel = ui.label();
  ui.drop(); await eventually();
  assert.deepEqual(ui.packets.map(x => x[1]), ['prep-b']);
  ui.state.playlist.push({ id:'untitled-song', entryId:'untitled-row', title:'', artist:'' });
  ui.state.currentTrackIndex = 2;
  ui.render();
  const advancedLabel = ui.label();
  ui.state.playlist[2] = { title:'Corrupt row without song ID' };
  ui.render();
  const invalidRowLabel = ui.label();
  ui.state.playlist = [];
  ui.state.currentTrackIndex = -1;
  ui.render();
  const noTrackLabel = ui.label();
  ui.drop(); await eventually();
  assert.equal(ui.packets.length, 1);
  assert.deepEqual([followLabel, missingAudioLabel, advancedLabel, invalidRowLabel, noTrackLabel], [
    '上傳會覆蓋：同名曲 · 演唱者甲', '上傳會覆蓋：同名曲 · 準備者乙',
    '上傳會覆蓋：' + I18n.t('home.ai.untitled'), '請先選要覆蓋歌詞的歌曲', '請先選要覆蓋歌詞的歌曲',
  ]);
});

test('visible ownership is plain and unabridged through existing language updates; no new interactive element', () => {
  I18n.setLocale('zh-TW', localeOptions);
  const ui = ownerFixture();
  ui.prepared.title = '很長的〈' + '歌名'.repeat(28) + '〉';
  ui.select(ui.prepared);
  const names = { 'zh-TW':'上傳會覆蓋：', en:'Upload replaces lyrics for: ', ja:'歌詞ファイルで上書きする曲：',
    ko:'가사를 덮어쓸 곡: ', 'zh-CN':'上传会覆盖：', es:'La carga reemplazará la letra de ' };
  const fixed = new Set();
  for (const [locale, prefix] of Object.entries(names)) {
    ui.language(locale);
    assert.equal(ui.label(), prefix + ui.prepared.title + ' · 準備者乙');
    assert.equal(ui.rawLabelHTML(), '');
    const preview = I18n.t('livePrep.loadedLyricsPreview');
    assert.notEqual(preview, 'livePrep.loadedLyricsPreview');
    fixed.add(preview);
  }
  assert.equal(fixed.size, 6);
  assert.match(uploadGroup, /<div id="lyrics-upload-target" class="sub m-0">[^<>]+<\/div>\s*<div id="lyrics-drop-zone"/);
  assert.match(uploadGroup, /aria-describedby="lyrics-upload-target"/);
  assert.match(panelCss, /#lyrics-upload-target\s*\{\s*overflow-wrap:\s*anywhere;\s*}/);
  assert.equal(ui.packets.length, 0);
});
