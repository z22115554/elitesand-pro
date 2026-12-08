'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { catalogs, LOCALES } = require('../public/js/i18n');
const ChristmasVolume = require('../public/js/christmas-volume');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('聖誕活動的面板與疊加層文字具備五語，八張透明美術均在 200 KB 內', () => {
  const panel = read('public/index.html');
  const sources = [panel, read('public/christmas.html')];
  for (const html of sources) {
    for (const [, key] of html.matchAll(/data-i18n(?:-[a-z-]+)?="((?:christmas\.|nav\.christmas)[^"]+)"/g)) {
      for (const locale of LOCALES) assert.ok(catalogs[locale][key], `${locale}: ${key}`);
    }
  }
  for (const slot of ['tree', 'bauble', 'stocking', 'gingerbread', 'gift', 'snowflake', 'star', 'celebration']) {
    const file = fs.readFileSync(path.join(root, `public/assets/christmas/${slot}.webp`));
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.ok(file[20] & 0x10, `${slot} 需要透明色版`);
    assert.ok(file.length < 200000, `${slot} 超過 200 KB`);
  }
});

test('疊加主題依樹枝順序點亮，達標才亮星，蠟燭顯示兌換者並在收場後隱藏', () => {
  function element() {
    const classes = new Set();
    return {
      children: [], hidden: false, style: {}, dataset: {}, isConnected: true,
      classList: {
        toggle(name, value) { if (value) classes.add(name); else classes.delete(name); },
        contains: (name) => classes.has(name),
      },
      append(...nodes) { this.children.push(...nodes); },
    };
  }
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const handlers = {};
  const timers = new Map();
  const context = {
    document: { getElementById: el, createElement: element },
    location: { search: '?part=candle' }, URLSearchParams, ChristmasVolume,
    window: { addEventListener() {} },
    I18n: { t: (key) => catalogs['zh-TW'][key] },
    SocketClient: { on: (event, handler) => { handlers[event] = handler; } },
    SeasonalOverlay: { start: (theme) => { context.theme = theme; } },
    fetch: async () => ({ ok: true, json: async () => ({ slots: [] }) }),
    setTimeout: (fn) => { const key = Symbol(); timers.set(key, fn); return key; },
    clearTimeout: (key) => timers.delete(key),
  };
  vm.runInNewContext(read('public/js/christmas.js'), context);
  assert.equal(context.theme.prefix, 'christmas');
  assert.ok(context.theme.parts.includes('candle'));
  const lights = el('christmas-lights').children;
  context.theme.setProgress(0.5);
  assert.ok(lights.slice(0, 13).every((i) => i.classList.contains('is-lit')));
  assert.ok(lights.slice(13).every((i) => !i.classList.contains('is-lit')));
  assert.equal(el('christmas-star').classList.contains('is-lit'), false);
  context.theme.setProgress(1);
  assert.ok(lights.every((i) => i.classList.contains('is-lit')));
  assert.equal(el('christmas-star').classList.contains('is-lit'), true);
  assert.equal(el('christmas-candle').hidden, true);
  handlers['christmas:candle']({ name: '小鹿', holdUntil: 15000, serverTime: 1000 });
  assert.equal(el('christmas-candle-name').textContent, '小鹿');
  assert.equal(el('christmas-candle').hidden, false);
  [...timers.values()][0]();
  assert.equal(el('christmas-candle').hidden, true);
});
