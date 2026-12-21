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
  };
  assert.deepEqual(i18n.LOCALES, Object.keys(meaning));
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    assert.match(i18n.t(notice), meaning[locale], locale);
  }
});
