'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/lyric-extras.js'), 'utf8');
const page = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '../server/routes/handlers/lyrics.js'), 'utf8');
const i18n = require('../public/js/i18n');

function cut(first, last) {
  const a = source.indexOf(first);
  const b = source.indexOf(last, a + first.length);
  assert.ok(a >= 0 && b > a, first);
  return source.slice(a, b);
}

function entries(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'Saved ' + i, settings: { template: 'classic', fontSize: 60 + i },
  }));
}

function fixture(initial = 24, authoritative = true) {
  const ids = ['modal', 'input', 'confirm', 'cancel', 'error'];
  const controls = new Map();
  function node() {
    const handlers = new Map();
    return {
      hidden: true, value: '', textContent: '', focused: 0, classList: { toggle() {} },
      addEventListener(k, fn) { if (!handlers.has(k)) handlers.set(k, new Set()); handlers.get(k).add(fn); },
      removeEventListener(k, fn) { handlers.get(k)?.delete(fn); },
      fire(k, e = { target: this }) { [...(handlers.get(k) || [])].forEach(fn => fn(e)); },
      focus() { this.focused++; }, select() {},
    };
  }
  for (const id of ids) controls.set('lyric-preset-name-' + id, node());
  const field = id => controls.get('lyric-preset-name-' + id);
  const registered = new Map();
  let connected = true;
  const scope = vm.createContext({
    window: {},
    document: { getElementById: id => controls.get(id) },
    SocketClient: { connected: () => connected, on: (k, h) => registered.set(k, h) },
    seed: entries(initial), setTimeout: fn => fn(),
    workspaceText: (_key, fallback) => fallback,
    cleanSettingSnapshot: obj => ({ ...obj }), normalizeTemplateSettings: () => ({}),
    normalizeAnchor: obj => obj, templateDefaults: () => ({}),
    saveSettings() {}, refreshControls() {}, renderLyricPresetUI() {}, previewToIframe() {},
  });
  const constants = source.match(/^  const MAX_LYRIC_PRESETS[^;]+;/m)?.[0] || '';
  const authority = source.match(/^  let serverPresetsAtCapacity[^;]+;/m)?.[0] || '';
  const disconnect = source.match(/    SocketClient\.on\('connection-change', \(connected\) => \{[\s\S]+?\n    \}\);/)?.[0];
  assert.ok(disconnect);
  const api = vm.runInContext(`
    const PRESET_KEY='lyricPresets', TEMPLATE_SETTING_KEY='lyricTemplateSettings', TEMPLATE_IDS=['classic'];
    const globalDisplaySettings={}, zoneHolds={};
    let settings={}, templateSettings={}, lyricPresets=seed, offsetHold=null, serverSettingsApplied=false;
  ` + constants + '\n' + authority + '\n'
    + cut('  function normalizePresets(', '  function saveCurrentTemplateSnapshot(')
    + cut('  function applyServerSettings(', '  // 採用伺服器')
    + (source.includes('  function validateLyricPresetCapacity(')
      ? cut('  function validateLyricPresetCapacity(', '  function askLyricPresetName(') : '')
    + cut('  function askLyricPresetName(', '  function initLyricPresetControls(')
    + disconnect + '\n({askLyricPresetName, applyServerSettings, normalizePresets, validateCapacity: typeof validateLyricPresetCapacity === "function" ? validateLyricPresetCapacity : undefined})', scope);
  if (authoritative) api.applyServerSettings({ template: 'classic', lyricPresets: entries(initial) });
  return {
    field, ask: (name) => api.askLyricPresetName(name, api.validateCapacity), normalize: api.normalizePresets,
    change: n => api.applyServerSettings({ template: 'classic', lyricPresets: entries(n) }),
    disconnect() { connected = false; registered.get('connection-change')?.(false); },
  };
}

test('the existing server and desktop limits still normalize to 24', () => {
  const f = fixture();
  const a = server.indexOf('function sanitizeLyricPresets('), b = server.indexOf('\n/**', a);
  assert.ok(a >= 0 && b > a);
  const sanitize = vm.runInNewContext(server.slice(a, b) + '\nsanitizeLyricPresets', { sanitizeLyricPosition: obj => obj });
  assert.equal(sanitize(entries(28)).length, 24);
  assert.equal(f.normalize(entries(28)).length, 24);
});

test('at 23, a unique name is still accepted normally', async () => {
  const f = fixture(23);
  const pending = f.ask('  New style  ');
  f.field('confirm').fire('click');
  assert.equal(await pending, 'New style');
  assert.equal(f.field('modal').hidden, true);
});

test('at confirmed capacity, keep a unique name editable, and still accept an existing trimmed name', async () => {
  const f = fixture();
  const pending = f.ask('  ');
  f.field('confirm').fire('click');
  assert.equal(f.field('modal').hidden, false, 'blank stays on existing validation');
  assert.equal(f.field('error').textContent, '請輸入預設名稱');
  f.field('input').value = 'New style';
  f.field('input').fire('keydown', { key: 'Enter' });
  assert.equal(f.field('modal').hidden, false, 'unique over-limit name stays visible');
  assert.equal(f.field('input').value, 'New style');
  assert.match(f.field('error').textContent, /24/);
  assert.ok(f.field('input').focused > 1);
  f.field('input').value = '  Saved 0  ';
  f.field('confirm').fire('click');
  assert.equal(await pending, 'Saved 0');
  assert.equal(f.field('modal').hidden, true);
});

test('a newer server push governs the already open naming dialog in both directions', async () => {
  const f = fixture(23);
  const pending = f.ask(' Retry me ');
  f.change(24);
  f.field('confirm').fire('click');
  assert.equal(f.field('modal').hidden, false);
  assert.match(f.field('error').textContent, /24/);
  f.change(23);
  assert.equal(f.field('input').value, ' Retry me ');
  f.field('confirm').fire('click');
  assert.equal(await pending, 'Retry me');
  assert.equal(f.field('modal').hidden, true);
});

test('a blocked name may be cancelled, and reopening does not keep the cap warning', async () => {
  const f = fixture();
  const pending = f.ask('New style');
  f.field('confirm').fire('click');
  assert.match(f.field('error').textContent, /24/);
  f.field('cancel').fire('click');
  assert.equal(await pending, '');
  assert.equal(f.field('modal').hidden, true);
  const reopened = f.ask('Different style');
  assert.equal(f.field('error').textContent, '');
  assert.equal(f.field('input').value, 'Different style');
  f.field('modal').fire('click');
  assert.equal(await reopened, '');
});

test('a local cache without current authority does not introduce a new block', async () => {
  for (const f of [fixture(24, false), fixture()]) {
    const pending = f.ask(' New while unsynchronized ');
    f.disconnect();
    f.field('confirm').fire('click');
    assert.equal(await pending, 'New while unsynchronized');
  }
  const onlineWithoutServerSnapshot = fixture(24, false);
  const pending = onlineWithoutServerSnapshot.ask(' New before initial state ');
  onlineWithoutServerSnapshot.field('confirm').fire('click');
  assert.equal(await pending, 'New before initial state');
});

test('the in-dialog actionable warning resolves in all six locales and is associated with the input', () => {
  assert.ok(/id="lyric-preset-name-input"[^>]+aria-describedby="lyric-preset-name-error"/.test(page));
  assert.ok(/id="lyric-preset-name-error"[^>]+role="alert"/.test(page));
  const labels = new Set();
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    const msg = i18n.t('lyricStyle.presetLimit', { max: 24 });
    assert.match(msg, /24/, locale);
    labels.add(msg);
  }
  assert.equal(labels.size, 6);
  i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
});
