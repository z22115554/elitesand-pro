const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function display(load, check = async () => ({ resolved: false })) {
  const source = read('display.js');
  const css = new Map(), notifications = [], reports = [], timers = new Map();
  const context = {
    window: { ElitesandFontAssets: { isAssetId: Boolean, load }, ElitesandFontProbe: { check } },
    document: { documentElement: { style: { setProperty: (name, value) => css.set(name, value) } } },
    KaraokeEngine: { notifyTemplateSettings: settings => notifications.push(settings) },
    SocketClient: { send: (...args) => reports.push(args) },
    isSpoutOutput: false, isPreviewClient: false, console: { warn() {} },
    setTimeout: fn => { const id = {}; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('  let fontAssetApplyVersion'), source.indexOf('  // 曲名／演出者給模板用')) +
    '\nglobalThis.apply = applyLocalFontAssets; globalThis.probe = scheduleDisplayFontProbe;', context);
  return { ...context, css, notifications, reports, timers };
}

test('typed lyric fonts keep their live draft until leaving the custom section or changing template', async () => {
  const src = read('lyric-extras.js');
  const field = () => ({ value: '', addEventListener(event, fn) { this[event] = fn; } });
  const input = field(), select = field(), wrap = field(), picker = field();
  wrap.contains = el => el === input || el === picker;
  select.options = [{ value: 'default' }, { value: '__custom__' }];
  const nodes = { 'ls-fontfamily-custom': input, 'ls-fontfamily': select, 'ls-font-custom-wrap': wrap };
  const document = { getElementById: id => nodes[id], activeElement: null };
  const settings = { template: 'classic', fontFamily: 'default' };
  const saved = [];
  const ctx = { window: {}, document, settings, DEFAULT_SETTINGS: { fontFamily: 'default' },
    pushSettings() { saved.push(settings.fontFamily); ctx.sync(); } };
  vm.runInNewContext(src.slice(src.indexOf('  const CUSTOM_FONT_VALUE'), src.indexOf('  function syncPosGrid')) +
    '\ninitCustomFont(); globalThis.sync = syncCustomFontUI; globalThis.catalog = adoptFontCatalog;', ctx);
  select.value = '__custom__'; select.change();
  document.activeElement = input;
  const type = async value => {
    input.value = value; input.input();
    await new Promise(resolve => setImmediate(resolve));
  };

  await type('Yu ');
  assert.equal(input.value, 'Yu ');
  await type(input.value + 'Gothic UI');
  assert.match(saved[1], /^'Yu Gothic UI', /);
  await type('');
  assert.equal(wrap.hidden, false);
  assert.equal(saved[2], 'default');
  document.activeElement = picker; wrap.focusout({ relatedTarget: picker }); ctx.sync();
  assert.equal(wrap.hidden, false);
  settings.fontFamily = "'Other Panel', serif"; ctx.sync();
  assert.equal(input.value, '');
  document.activeElement = null; wrap.focusout({ relatedTarget: null });
  assert.equal(input.value, 'Other Panel');
  assert.equal(saved.length, 3);

  document.activeElement = input;
  await type('Draft ');
  settings.template = 'pulse'; settings.fontFamily = "'Pulse Face', serif"; ctx.sync();
  assert.equal(input.value, 'Pulse Face');
  settings.template = 'classic'; settings.fontFamily = 'default'; ctx.sync();
  assert.equal(wrap.hidden, true);
  assert.equal(saved.length, 4);

  let release;
  ctx.window.ElitesandFontAssets = { isAssetId: () => true, load: () => new Promise(resolve => { release = resolve; }) };
  ctx.catalog({ fonts: [], aliases: {}, assets: { 'Lazy Font': { id: 'local_asset_audit_1' } } });
  settings.fontFamily = "'Desk One', serif"; ctx.sync();
  document.activeElement = input;
  await type('Lazy Font');
  document.activeElement = null; wrap.focusout({ relatedTarget: null }); ctx.sync();
  assert.equal(input.value, 'Lazy Font');
  document.activeElement = input;
  await type(input.value + ' Bold');
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(saved[4], /^'Lazy Font Bold', /);
  assert.equal(saved.length, 5);
});

test('delayed font notifies canvas after CSS changes and loaded binary skips OS-name warning', async () => {
  const job = defer(); let probes = 0;
  const env = display(() => job.promise, async () => { probes++; return { resolved: false }; });
  const s = { fontFamily: 'Unregistered name', fontAssetId: 'font-a' };
  const task = env.apply(s, 'serif');
  assert.equal(env.notifications.length, 0);
  job.resolve({ family: 'ElitesandLocalFont-a' });
  const applied = await task;
  assert.match(env.css.get('--display-font-family'), /ElitesandLocalFont-a/);
  assert.equal(env.notifications[0], s);
  env.probe(s, applied);
  assert.equal(env.timers.size, 0); assert.equal(probes, 0);
  env.css.set('--display-font-family', 'reset');
  const cached = env.apply(s, 'serif');
  assert.match(env.css.get('--display-font-family'), /ElitesandLocalFont-a/, 'cached stack restored synchronously');
  await cached;
});

test('切換歌詞模板或更新另一面板時同步英數字體，保留同模板輸入中的空白', async () => {
  const src = read('lyric-extras.js');
  const input = { value: '', addEventListener(event, fn) { this[event] = fn; } };
  const select = { options: [], addEventListener() {} };
  const picker = { addEventListener(event, fn) { this[event] = fn; } };
  const nodes = { 'ls-font-latin-custom': input, 'ls-fontfamily': select, 'ls-font-latin': picker };
  const document = { getElementById: id => nodes[id], activeElement: null };
  const settings = { template: 'classic', fontFamilyLatin: 'Desk One' };
  const saved = [];
  const ctx = { window: {}, document, settings, showToast() {}, pushSettings() { saved.push(settings.fontFamilyLatin); ctx.sync(); } };
  vm.runInNewContext(src.slice(src.indexOf('  const CUSTOM_FONT_VALUE'), src.indexOf('  function syncPosGrid')) +
    '\ninitCustomFont(); globalThis.sync = syncCustomFontUI; globalThis.catalog = adoptFontCatalog;', ctx);
  assert.equal(input.value, 'Desk One');
  settings.template = 'pulse'; settings.fontFamilyLatin = ''; ctx.sync();
  assert.equal(input.value, '');
  document.activeElement = input;
  settings.fontFamilyLatin = 'Peer Face'; ctx.sync();
  assert.equal(input.value, 'Peer Face');

  const type = async value => {
    input.value = value; input.input();
    await new Promise(resolve => setImmediate(resolve));
  };
  await type('Pulse ');
  assert.equal(input.value, 'Pulse ');
  settings.fontFamilyLatin = 'Other Face'; ctx.sync();
  assert.equal(input.value, 'Pulse ');
  document.activeElement = null; input.blur();
  assert.equal(input.value, 'Other Face');
  document.activeElement = input;
  await type('Pulse Face ');
  settings.template = 'classic'; settings.fontFamilyLatin = 'Desk One'; ctx.sync();
  await type(input.value + ' Bold');
  assert.deepEqual(saved, ['Pulse', 'Pulse Face', 'Desk One Bold']);
  let release;
  ctx.window.ElitesandFontAssets = { isAssetId: () => true, load: () => new Promise(resolve => { release = resolve; }) };
  ctx.catalog({ fonts: [], aliases: {}, assets: { 'Lazy Font': { id: 'local_asset_audit_1' } } });
  await type('Lazy Font');
  document.activeElement = null; input.blur(); ctx.sync();
  assert.equal(input.value, 'Lazy Font');
  document.activeElement = input;
  await type(input.value + ' Bold');
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved.at(-1), 'Lazy Font Bold');
  assert.equal(saved.length, 4);
  document.activeElement = null; input.blur();
  picker.value = 'Lazy Font'; picker.change();
  ctx.sync();
  assert.equal(input.value, 'Lazy Font');
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved.at(-1), 'Lazy Font');
});

test('old font completion cannot overwrite newer font or cleared preset', async () => {
  const job = defer(); const env = display(() => job.promise);
  const old = env.apply({ fontAssetId: 'old', fontFamily: 'Old' }, 'serif');
  await env.apply({ fontFamily: 'system-ui' }, 'system-ui');
  job.resolve({ family: 'OldInternal' });
  assert.equal(await old, undefined); assert.equal(env.notifications.length, 0);
});

test('failed Latin asset preserves successful main asset; failure can retry', async () => {
  let fail = true;
  const env = display(id => id === 'latin' && fail ? Promise.reject(new Error('offline')) : Promise.resolve({ family: id }));
  const s = { fontAssetId: 'main', fontFamilyLatinAssetId: 'latin', fontFamily: 'MainOS', fontFamilyLatin: 'LatinOS' };
  const first = await env.apply(s, 'serif');
  assert.equal(first.mainLoaded, true); assert.match(env.css.get('--display-font-family'), /'main'/);
  fail = false; await env.apply(s, 'serif');
  assert.match(env.css.get('--display-font-family'), /^'latin', 'main'/);
});

test('in-flight old diagnostic is discarded after settings change', async () => {
  const job = defer(); const env = display(() => null, () => job.promise);
  const s = { fontFamily: 'Old' }; env.probe(s, await env.apply(s, 'serif'));
  const probing = [...env.timers.values()][0]();
  await env.apply({ fontFamily: 'New' }, 'serif');
  job.resolve({ resolved: false }); await probing;
  assert.equal(env.reports.length, 0);
});

function picker(storage, fetch) {
  const context = { window: {}, localStorage: storage, fetch, console };
  vm.createContext(context); vm.runInContext(read('font-picker.js'), context);
  return context.window.ElitesandFontPicker;
}
function storage() { const values = new Map(); return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }; }
const data = { success: true, fonts: ['Font A'], aliases: { 'Font A': ['English alias'] }, assets: { 'Font A': { id: 'abcdefghijklmnop' } } };
const response = value => ({ ok: true, json: async () => value });

test('nonblocking display font CSS activates from an external CSP-compatible listener', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/display.html'), 'utf8');
  const link = html.match(/<link[^>]+id="display-google-fonts"[^>]*>/)?.[0];
  assert.ok(link && link.includes('media="print"'));
  assert.equal(/\son[a-z]+\s*=/i.test(link), false);
  assert.match(html, /<script src="\/js\/display-fonts\.js" defer><\/script>/);
  for (const cached of [false, true]) {
    const events = new Map();
    const stylesheet = { media: 'print', sheet: cached ? {} : null, addEventListener: (name, fn) => events.set(name, fn) };
    vm.runInNewContext(read('display-fonts.js'), { document: { getElementById: () => stylesheet } });
    assert.equal(stylesheet.media, cached ? 'all' : 'print');
    events.get('load')();
    assert.equal(stylesheet.media, 'all');
  }
  vm.runInNewContext(read('display-fonts.js'), { document: { getElementById: () => null } });
});

test('catalogue deduplicates requests, survives reload with aliases and IDs, and opens before refresh', async () => {
  const saved = storage(); const job = defer(); let calls = 0;
  const api = picker(saved, () => { calls++; return job.promise; });
  const a = api.get(), b = api.get(); job.resolve(response(data));
  await Promise.all([a, b]); await api.get(); assert.equal(calls, 1);
  const background = defer(); const restored = picker(saved, () => background.promise);
  const result = await restored.get();
  assert.equal(result.aliases['Font A'][0], 'English alias'); assert.equal(result.assets['Font A'].id, 'abcdefghijklmnop');
  background.resolve(response({ success: true, fonts: ['Font B'] }));
  await restored.refresh(); assert.equal((await restored.get()).fonts[0], 'Font B');
});

test('bad or blocked storage is non-fatal, failed refresh keeps saved fonts and is retryable', async () => {
  const saved = storage(); const api = picker(saved, async () => response(data)); await api.get();
  let fail = true;
  const restored = picker(saved, async () => { if (fail) throw new Error('offline'); return response({ success: true, fonts: [] }); });
  assert.equal((await restored.get()).fonts[0], 'Font A');
  await assert.rejects(restored.refresh());
  fail = false; await restored.refresh(); assert.equal((await restored.get()).fonts.length, 0);
  const blocked = picker({ getItem() { throw Error(); }, setItem() { throw Error(); } }, async () => response(data));
  assert.equal((await blocked.get()).fonts[0], 'Font A');
});


// Minimal Unicode SFNT name-table fixture: no third-party font binaries or licensing assumptions.
function nameTableFixture(records) {
  const encoded = records.map(record => Buffer.from(record[2], 'utf16le').swap16());
  const names = Buffer.alloc(6 + 12 * records.length + encoded.reduce((sum, value) => sum + value.length, 0));
  names.writeUInt16BE(records.length, 2);
  const stringStart = 6 + 12 * records.length;
  names.writeUInt16BE(stringStart, 4);
  let offset = 0;
  records.forEach(([language, nameId], i) => {
    const r = 6 + i * 12;
    names.writeUInt16BE(3, r);
    names.writeUInt16BE(1, r + 2);
    names.writeUInt16BE(language, r + 4);
    names.writeUInt16BE(nameId, r + 6);
    names.writeUInt16BE(encoded[i].length, r + 8);
    names.writeUInt16BE(offset, r + 10);
    encoded[i].copy(names, stringStart + offset);
    offset += encoded[i].length;
  });
  const header = Buffer.alloc(28);
  header.writeUInt32BE(0x00010000, 0);
  header.writeUInt16BE(1, 4);
  header.write('name', 12);
  header.writeUInt32BE(header.length, 20);
  header.writeUInt32BE(names.length, 24);
  return Buffer.concat([header, names]);
}

test('scanner retains Korean, Japanese, other Unicode locales and legacy names', async () => {
  const os = require('node:os');
  const source = fs.readFileSync(path.join(__dirname, '../server/services/font-scanner.js'), 'utf8');
  const context = { require, Buffer, module: { exports: {} } };
  vm.runInNewContext(source + '\nmodule.exports.parseFontFile = parseFontFile;', context);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-font-test-'));
  try {
    const file = path.join(dir, 'fixture.ttf');
    fs.writeFileSync(file, nameTableFixture([
      [0x0404, 1, '測試舊字體'], [0x0404, 16, '測試字體'],
      [0x0409, 1, 'Test Legacy'], [0x0409, 16, 'Test Font'],
      [0x0412, 1, '한글 옛글꼴'], [0x0412, 16, '한글 글꼴'],
      [0x0411, 16, '日本語フォント'], [0x0419, 16, 'Русский шрифт'],
    ]));
    const [face] = await context.module.exports.parseFontFile(file);
    for (const name of ['測試字體', 'Test Font', '한글 글꼴', '日本語フォント', 'Русский шрифт']) {
      assert.ok(face.displayNames.includes(name), name);
    }
    for (const name of ['測試舊字體', 'Test Legacy', '한글 옛글꼴']) assert.ok(face.aliasGroup.includes(name), name);
    fs.writeFileSync(file, nameTableFixture([[0x0412, 1, '한국어 전용']]));
    const [korean] = await context.module.exports.parseFontFile(file);
    assert.deepEqual(Array.from(korean.displayNames), ['한국어 전용']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('font search matches localized aliases and canonically equivalent Hangul', () => {
  const context = { window: {} };
  const source = read('font-picker.js').replace(
    'window.ElitesandFontPicker = { get, refresh, attach,',
    'window.ElitesandFontPicker = { matchesFontName, normalizeName, get, refresh, attach,'
  );
  vm.runInNewContext(source, context);
  const { matchesFontName, normalizeName } = context.window.ElitesandFontPicker;
  const aliases = { 'Test Font': ['한글 글꼴', '日本語フォント'] };
  assert.equal(matchesFontName('Test Font', normalizeName('한글'.normalize('NFD')), aliases), true);
  assert.equal(matchesFontName('Test Font', normalizeName('日本語'), aliases), true);
  assert.equal(matchesFontName('Test Font', normalizeName('FONT'), aliases), true);
  assert.equal(matchesFontName('Test Font', normalizeName('missing'), aliases), false);
});

test('font probe recognizes Hangul-only and explicitly selected Noto faces', async () => {
  const canvas = { width: 0, height: 0 };
  const ctx = {
    canvas,
    measureText(sample) { return { width: /한글/.test(sample) && /Korean Face|Noto Sans KR/.test(this.font) ? 110 : 100 }; },
    clearRect() {}, fillText() {},
    getImageData() { return { data: new Uint8Array(4) }; },
  };
  canvas.getContext = () => ctx;
  const context = { window: {}, document: { createElement: () => canvas }, requestAnimationFrame: fn => fn() };
  vm.runInNewContext(read('font-probe.js'), context);
  const api = context.window.ElitesandFontProbe;
  assert.equal((await api.check(['Korean Face'])).resolved, true);
  assert.equal((await api.check(['Noto Sans KR'])).resolved, true);
  assert.equal((await api.check(['Missing Face', 'Noto Sans KR'])).resolved, false);
});
