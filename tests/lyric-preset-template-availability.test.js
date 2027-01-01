'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const source = read('lyric-extras.js');
const schema = require('../public/js/custom-template-schema');
const custom = 'x-fixture-layout';
const notice = 'lyricStyle.presetTemplateUnavailable';

function panel(preset, { installed = false } = {}) {
  const nodes = new Map();
  for (const id of ['save', 'load', 'delete', 'select']) {
    nodes.set('lyric-preset-' + id, { value: preset.id, addEventListener(name, cb) { this[name] = cb; } });
  }
  const defaults = vm.runInNewContext(read('lyric-template-defaults.js') + '\nLyricTemplateDefaults;', {});
  if (installed) defaults.registerCustomTemplate(custom, {});
  const start = source.indexOf('  function initLyricPresetControls()');
  const end = source.indexOf('  function initSettingsPanel()', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const base = { template: 'classic', color: '#55aa77', fontSize: 54 };
  const c = vm.createContext({
    document: { getElementById: (id) => nodes.get(id) },
    window: { CustomTemplateSchema: schema },
    settings: { ...base },
    lyricPresets: [preset],
    TEMPLATE_IDS: defaults.TEMPLATE_IDS, templateDefaults: defaults.templateDefaults,
    cleanSettingSnapshot: (item) => ({ ...item }),
    saveCurrentTemplateSnapshot: () => calls.push('snapshot'),
    refreshControls: () => calls.push('render'),
    pushSettings: () => calls.push('write'),
    showToast: (text) => calls.push(text),
    workspaceText: (key) => key,
    renderLyricPresetUI() {},
  });
  vm.runInContext(source.slice(start, end) + '\ninitLyricPresetControls();', c);
  return {
    base, calls, context: c,
    apply() { nodes.get('lyric-preset-load').click(); },
    ready() { defaults.registerCustomTemplate(custom, {}); },
  };
}

const preset = { id: 'saved', name: 'A saved style', settings: { template: custom, fontSize: 116, color: '#dd3377' } };

test('missing custom template cannot apply or overwrite the Classic snapshot', () => {
  const f = panel(preset);
  assert.deepEqual(f.calls, [], 'loading the list alone must not notify');
  f.apply();
  assert.deepEqual(f.context.settings, f.base);
  assert.deepEqual(f.calls, [notice]);
  assert.deepEqual(f.context.lyricPresets, [preset], 'the named preset remains intact');
});

test('same preset remains available when its template catalog becomes ready', () => {
  const f = panel(preset);
  f.apply();
  f.ready();
  f.apply();
  assert.equal(f.context.settings.template, custom);
  assert.equal(f.context.settings.fontSize, 116);
  assert.deepEqual(f.calls, [notice, 'snapshot', 'render', 'write', '已套用歌詞外觀預設']);
});

test('a custom preset already available continues to apply without the warning', () => {
  const f = panel(preset, { installed: true });
  f.apply();
  assert.equal(f.context.settings.template, custom);
  assert.equal(f.context.settings.color, '#dd3377');
  assert.deepEqual(f.calls, ['snapshot', 'render', 'write', '已套用歌詞外觀預設']);
});

test('Classic and old presets without a template still follow ordinary appearance settings', () => {
  for (const template of ['classic', undefined]) {
    const f = panel({ id: 'legacy', name: 'Old style', settings: { template, fontSize: 69 } });
    f.apply();
    assert.equal(f.context.settings.template, 'classic');
    assert.equal(f.context.settings.fontSize, 69);
    assert.deepEqual(f.calls, ['snapshot', 'render', 'write', '已套用歌詞外觀預設']);
  }
});

test('the unavailable message does not claim deletion in any shipped language', () => {
  const i18n = require('../public/js/i18n');
  const meaning = {
    'zh-TW': /目前無法使用.*未變更/,
    en: /currently unavailable.*not changed/,
    ja: /現在利用できません.*変更されていません/,
    ko: /현재 사용할 수 없습니다.*변경되지 않았습니다/,
    'zh-CN': /暂不可用.*未更改/,
    es: /no está disponible.*Se conserva la apariencia actual/,
  };
  assert.deepEqual(i18n.LOCALES, Object.keys(meaning));
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    assert.match(i18n.t(notice), meaning[locale], locale);
  }
});

const controller = read('controller.js');

function remotePanel(template, { installed = false, schemaLoaded = true, translate = key => key } = {}) {
  const defaults = vm.runInNewContext(read('lyric-template-defaults.js') + '\nLyricTemplateDefaults;', {});
  if (installed) defaults.registerCustomTemplate(custom, {});
  function section(from, to) {
    const start = controller.indexOf(from);
    const end = controller.indexOf(to, start + from.length);
    assert.ok(start >= 0 && end > start, from);
    return controller.slice(start, end);
  }
  const base = {
    template: 'pulse',
    fontSize: 58,
    lyricTemplateSettings: { classic: { template: 'classic', fontSize: 44 } },
    lyricPresets: [{ id: 'saved', name: 'Saved <style>', settings: { template, fontSize: 82 } }],
  };
  const posts = [], notices = [], options = [];
  const select = { value: '', appendChild: option => options.push(option) };
  Object.defineProperty(select, 'innerHTML', { set() { options.length = 0; select.value = ''; } });
  const apply = { addEventListener(event, callback) { assert.equal(event, 'click'); this.click = callback; } };
  const context = vm.createContext({
    LyricTemplateDefaults: defaults,
    window: schemaLoaded ? { CustomTemplateSchema: schema } : {},
    document: { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) },
    lyricSettings: {},
    dom: { lyricPreset: select, lyricPresetApply: apply },
    SocketClient: { send(event, value) { posts.push([event, JSON.parse(JSON.stringify(value))]); return true; } },
    t: translate,
    showToast: (text, kind) => notices.push([text, kind]),
  });
  vm.runInContext(
    section('  const { TEMPLATE_IDS, templateDefaults, normalizeAnchor }', '  document.querySelectorAll(\'.ctrl-template-btn\').forEach((btn) => {')
    + section('  if (dom.lyricPresetApply) {', '  function applyDesktopMode(mode)'),
    context
  );
  context.applyLyricSettings(base);
  assert.deepEqual(options.map(o => [o.value, o.textContent]), [['', translate('controller.savedPreset')], ['saved', 'Saved <style>']]);
  return {
    base, posts, notices, select, context,
    click() { select.value = 'saved'; apply.click(); },
  };
}

test('mobile leaves the saved custom preset and current appearance untouched when it is not in the phone registry', () => {
  for (const schemaLoaded of [true, false]) {
    const f = remotePanel(custom, { schemaLoaded });
    assert.deepEqual(f.posts, []);
    assert.deepEqual(f.notices, []);
    f.click();
    assert.deepEqual(f.posts, []);
    assert.deepEqual(f.notices, [[notice, 'warning']]);
    assert.equal(f.select.value, 'saved');
    assert.deepEqual(JSON.parse(JSON.stringify(f.context.lyricSettings)), JSON.parse(JSON.stringify(f.base)));
  }
});

test('mobile takes the existing installed custom, explicit built-in and legacy paths after opening a fresh registry', () => {
  for (const [template, installed, expected] of [[custom, true, custom], ['classic', false, 'classic'],
    ['mirror', false, 'mirror'], [undefined, false, 'classic']]) {
    const f = remotePanel(template, { installed });
    f.click();
    assert.equal(f.posts.length, 1);
    const [event, payload] = f.posts[0];
    assert.equal(event, 'lyric-settings:update');
    assert.equal(payload.template, expected);
    assert.equal(payload.lyricTemplateSettings[expected].fontSize, 82);
    if (expected !== 'classic') assert.equal(payload.lyricTemplateSettings.classic.fontSize, 44);
    assert.equal(Object.hasOwn(payload, 'lyricPresets'), false);
    assert.deepEqual(f.notices, [['controller.presetApplied', 'success']]);
  }
});

test('a blocked mobile Apply shows the same available warning in all six locales, without a success message', () => {
  const i18n = require('../public/js/i18n');
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    const f = remotePanel(custom, { translate: key => i18n.t(key) });
    f.click();
    assert.equal(f.posts.length, 0, locale);
    assert.deepEqual(f.notices, [[i18n.t(notice), 'warning']], locale);
  }
});
