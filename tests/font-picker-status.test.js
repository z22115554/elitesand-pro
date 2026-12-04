'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/font-picker.js'), 'utf8');
const drain = () => new Promise(setImmediate);

function fixture({ onOpen, onRefresh, names } = {}) {
  const nodes = [], messages = {};
  let locale = 'en';
  function element(tag) {
    const el = {
      tag, value: '', dataset: {}, style: {}, children: [], listeners: {}, textContent: '', disabled: false,
      setAttribute() {}, removeAttribute() {}, focus() {},
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
      addEventListener(name, fn) { this.listeners[name] = fn; },
      after() {},
    };
    nodes.push(el);
    return el;
  }
  const document = {
    createElement: element, createDocumentFragment: () => element('fragment'),
    querySelector: () => null, getElementById: () => null, addEventListener() {},
  };
  const window = { I18n: { t: (key, vars) => locale + ':' + key + (vars?.count != null ? ':' + vars.count : '') },
    addEventListener(name, fn) { messages[name] = fn; } };
  vm.runInNewContext(src, { document, window });
  const select = element('select'); select.id = 'system-font';
  const picker = window.ElitesandFontPicker.attach(select, 'choose', onRefresh, onOpen);
  if (names) picker.setFonts(names);
  const find = (name) => nodes.find((n) => n.className?.split(' ').includes(name));
  const search = nodes.find((n) => n.type === 'search');
  return {
    picker, status: () => find('font-picker-status').textContent,
    type(value) { search.value = value; search.listeners.input(); },
    refresh() { return find('btn-sm').listeners.click(); },
    locale(to) { locale = to; messages['i18n:change'](); },
    choices: () => find('font-picker-space').children[0].children.map((n) => n.textContent),
  };
}

test('explicit refresh failure retains the previous list and its notice through search or locale changes', async () => {
  let fresh = false, h;
  const names = ['Noto Sans KR', 'Hiragino'];
  h = fixture({ names, onOpen: async () => h.picker.setFonts(names),
    onRefresh: async () => {
      if (!fresh) throw new Error('synthetic');
      h.picker.setFonts(['Noto New']);
    },
  });
  h.picker.show();
  await drain();
  await h.refresh();
  assert.equal(h.status(), 'en:fonts.refreshFailedCached');
  h.type('noto');
  assert.deepEqual(h.choices(), ['Noto Sans KR']);
  assert.equal(h.status(), 'en:fonts.refreshFailedCached');
  h.locale('ko');
  assert.equal(h.status(), 'ko:fonts.refreshFailedCached');
  fresh = true;
  await h.refresh();
  assert.equal(h.status(), 'ko:fonts.count:1');
  assert.deepEqual(h.choices(), ['Noto New']);
});

test('initial failure is not presented as a search with no matching font', async () => {
  let reject;
  const h = fixture({ onOpen: () => new Promise((_resolve, fail) => { reject = fail; }), onRefresh: async () => {} });
  h.picker.show();
  h.type('missing');
  assert.equal(h.status(), 'en:fonts.loading');
  reject(new Error('initial request failed'));
  await drain();
  assert.equal(h.status(), 'en:fonts.loadFailedNoList');
  h.type('anything else');
  assert.equal(h.status(), 'en:fonts.loadFailedNoList');
});

test('older open completion does not replace the result of an explicit refresh', async () => {
  let opened;
  const h = fixture({ names: ['Saved'], onOpen: () => new Promise((resolve) => { opened = resolve; }),
    onRefresh: async () => { throw new Error('failed'); } });
  h.picker.show();
  await h.refresh();
  opened();
  await drain();
  assert.equal(h.status(), 'en:fonts.refreshFailedCached');
});

test('the two new notices have distinct translations in all five locales', () => {
  const i18n = require('../public/js/i18n');
  for (const key of ['fonts.refreshFailedCached', 'fonts.loadFailedNoList']) {
    const values = i18n.LOCALES.map((locale) => {
      i18n.setLocale(locale, { persist: false, reload: false });
      const value = i18n.t(key);
      assert.notEqual(value, key);
      return value;
    });
    assert.equal(new Set(values).size, 5);
  }
});
