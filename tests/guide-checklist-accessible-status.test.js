'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const I18n = require('../public/js/i18n');

const source = fs.readFileSync(require.resolve('../public/js/nav.js'), 'utf8');
const ids = ['environment', 'song', 'obs', 'websocket', 'twitch'];
const displayIds = [...ids.map((id) => 'guide-task-' + id), 'guide-checklist-progress'];

function setup() {
  const elements = new Map(displayIds.map((id) => {
    const attrs = new Map();
    const classes = new Set();
    const mark = {};
    return [id, {
      mark, classes, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
      querySelector: () => mark, getAttribute: (key) => attrs.get(key) ?? null,
      setAttribute: (key, value) => attrs.set(key, value), removeAttribute: (key) => attrs.delete(key),
    }];
  }));
  const readiness = { control: true, ffmpeg: true, ytdlp: true, obsWebSocket: true };
  const checklist = { song: true, obs: true, twitch: true };
  const completeBtn = {};
  const context = { checklist, readiness, completeBtn, window: { I18n }, document: { getElementById: (id) => elements.get(id) } };
  const update = vm.runInNewContext(
    source.slice(source.indexOf('    function updateChecklist() {'), source.indexOf('    function setReadiness(')) + '\nupdateChecklist;',
    context,
  );
  return { readiness, checklist, update, completeBtn, elements, task: (id) => elements.get('guide-task-' + id) };
}

test('regressing a previously complete task restores its visible name for assistive technology', () => {
  I18n.setLocale('zh-TW', { persist: false, updateQuery: false });
  const ui = setup();
  ui.update();
  assert.ok(ui.task('obs').getAttribute('aria-label'));
  ui.checklist.obs = false;
  ui.readiness.ffmpeg = false;
  ui.readiness.obsWebSocket = false;
  ui.update();
  for (const id of ['obs', 'environment', 'websocket']) {
    assert.equal(ui.task(id).getAttribute('aria-label'), null);
    assert.equal(ui.task(id).classes.has('done'), false);
  }
  assert.equal(ui.task('obs').mark.textContent, '3');
  assert.equal(ui.completeBtn.disabled, true);
  assert.equal(ui.elements.get('guide-checklist-progress').textContent, '1 / 3');
});

test('completion labels use the real locale catalog and change without reconnecting', () => {
  const ui = setup();
  const expected = ["已加入第一首歌","The first song has been added","最初の曲が追加されました","첫 번째 노래가 추가되었습니다.","已加入第一首歌","Se ha añadido la primera canción"];
  for (const [index, locale] of I18n.LOCALES.entries()) {
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    ui.update();
    assert.equal(ui.task('song').getAttribute('aria-label'), expected[index]);
    assert.equal(ui.task('song').mark.textContent, '✓');
    assert.equal(ui.completeBtn.disabled, false);
  }
});

test('optional marks follow the UI language without overwriting a completed check', () => {
  const ui = setup();
  ui.checklist.twitch = false;
  for (const [locale, mark] of [['es-MX', 'Opc'], ['zh-TW', '選'], ['es', 'Opc']]) {
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    ui.update();
    assert.equal(ui.task('twitch').mark.textContent, mark);
    assert.equal(ui.task('websocket').mark.textContent, '✓');
    assert.equal(ui.task('twitch').getAttribute('aria-label'), null);
  }
});

test('optional tasks can go offline and reconnect without changing required progress', () => {
  const ui = setup();
  ui.update();
  ui.checklist.twitch = false;
  ui.update();
  assert.equal(ui.task('twitch').getAttribute('aria-label'), null);
  assert.equal(ui.completeBtn.disabled, false);
  ui.checklist.twitch = true;
  ui.update();
  assert.ok(ui.task('twitch').getAttribute('aria-label'));
  assert.equal(ui.elements.get('guide-checklist-progress').textContent, '3 / 3');
});

test('a late guide reuses the controller registration snapshot without requesting full recovery too', () => {
  const handlers = new Map();
  const sent = [];
  const ui = setup();
  ui.checklist.song = ui.checklist.obs = false;
  const SocketClient = {
    connected: () => true,
    on(event, callback) { handlers.set(event, callback); },
    send(...args) { sent.push(args); },
  };
  const hooks = source.slice(source.indexOf("    SocketClient.on('state:sync'"), source.indexOf("    const refreshBtn = document.getElementById('guide-check-refresh')"));
  const late = source.indexOf('    if (SocketClient.connected()) {');
  const register = source.slice(late, source.indexOf('\n    }', late) + 6);
  vm.runInNewContext(hooks + register, { SocketClient, checklist: ui.checklist, updateChecklist: ui.update });
  assert.deepEqual(sent, [['client:type', 'controller']]);
  handlers.get('state:sync')({ playlist: [{ id: 'a' }] });
  handlers.get('client:counts')({ displays: 1 });
  assert.equal(ui.task('song').classes.has('done'), true);
  assert.equal(ui.task('obs').classes.has('done'), true);
  handlers.get('state:recovery')({ playlist: [] });
  assert.equal(ui.task('song').classes.has('done'), false);
  handlers.get('playlist:update')([{ id: 'b' }]);
  assert.equal(ui.task('song').classes.has('done'), true);
  assert.equal(sent.length, 1);
});

// Exercise the actual checklist listeners and settings workspace with attributes
// from the shipping markup. The DOM double only models visibility and focus.

function openChecklist() {
  const page = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
  const settings = fs.readFileSync(require.resolve('../public/js/settings-slim.js'), 'utf8');
  const css = fs.readFileSync(require.resolve('../public/css/panel.css'), 'utf8');
  assert.match(css, /\.sslim-cards > \.sslim-off\s*\{\s*display:\s*none\s*!important/);
  const frames = [];
  let focused;
  let lastScroll;
  class Node extends EventTarget {
    constructor(tag = 'div', attrs = {}) {
      super();
      this.tagName = tag.toUpperCase();
      this.attrs = { ...attrs };
      this.dataset = Object.fromEntries(Object.entries(attrs)
        .filter(([name]) => name.startsWith('data-'))
        .map(([name, value]) => [name.slice(5).replace(/-([a-z])/g, (_m, c) => c.toUpperCase()), value]));
      this.children = [];
      this.open = Object.hasOwn(attrs, 'open');
      this.hidden = Object.hasOwn(attrs, 'hidden');
      this.textContent = '';
      this.value = '';
      let classes = new Set(String(attrs.class || '').split(/\s+/));
      Object.defineProperty(this, 'className', { set(value) { classes = new Set(value.split(/\s+/)); } });
      this.classList = {
        contains: (cls) => classes.has(cls), add: (cls) => classes.add(cls), remove: (cls) => classes.delete(cls),
        toggle(cls, on = !classes.has(cls)) { if (on) classes.add(cls); else classes.delete(cls); return on; },
      };
    }
    contains(other) { return this === other || this.children.some((node) => node.contains(other)); }
    get firstChild() { return this.children[0] || null; }
    get firstElementChild() { return this.firstChild; }
    get nextElementSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
    insertBefore(node, before) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
      this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, node);
      node.parent = this;
    }
    appendChild(node) { this.insertBefore(node, null); }
    append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
    prepend(node) { this.insertBefore(node, this.firstChild); }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    closest(query) { return ((query === '[hidden]' && this.hidden) || (query.startsWith('#') && this.attrs.id === query.slice(1))) ? this : this.parent?.closest(query); }
    querySelector(selector) { return selector === '.onboard-task-mark' ? (this.mark ||= {}) : null; }
    querySelectorAll() { return []; }
    click() { this.dispatchEvent(new Event('click')); }
    visible() { return !this.hidden && !this.classList.contains('sslim-off')
      && (!this.dataset.view || this.classList.contains('is-active')) && (!this.parent || this.parent.visible()); }
    scrollIntoView() { if (this.visible()) lastScroll = this; }
    focus() { if (this.visible() && this.getAttribute('tabindex') === '-1') focused = this; }
  }
  const fromTag = (tag) => {
    assert.ok(tag, 'shipping markup no longer includes this control');
    return new Node(tag.match(/^<(\w+)/)[1], Object.fromEntries([...tag.matchAll(/([\w-]+)(?:="([^"]*)")?(?=\s|>)/g)].slice(1)
      .map(([, name, value]) => [name, value ?? ''])));
  };
  const el = (id) => fromTag(page.match(new RegExp('<[a-z]+\\b[^>]*\\bid="' + id + '"[^>]*>', 'i'))?.[0]);
  const get = (attr, value) => fromTag(page.match(new RegExp('<[a-z]+\\b[^>]*\\b' + attr + '="' + value + '"[^>]*>', 'i'))?.[0]);
  const navs = ['karaoke', 'general'].map((id) => get('data-nav', id));
  const views = ['karaoke', 'general'].map((id) => get('data-view', id));
  const elements = new Map(['help-modal', 'btn-open-help', ...ids.map((id) => 'guide-task-' + id)].map((id) => [id, el(id)]));
  const tasks = ids.map((id) => elements.get('guide-task-' + id));
  const columns = new Node();
  views[1].querySelector = (selector) => selector === '.general-settings-columns' ? columns : null;
  views[1].appendChild(columns);
  for (const { dataset } of tasks) {
    const target = el(dataset.guideTarget);
    elements.set(dataset.guideTarget, target);
    (dataset.guideNav === 'general' ? columns : views[0]).appendChild(target);
  }
  const document = Object.assign(new EventTarget(), {
    createElement: (tag) => new Node(tag),
    getElementById: (id) => elements.get(id),
    querySelector(selector) {
      const nav = selector.match(/^\.(?:nav-item)\[data-nav="([^"]+)"\]$/)?.[1];
      if (nav) return navs.find((node) => node.dataset.nav === nav);
      if (selector === '.view[data-view="general"]') return views[1];
      if (selector === '.view.is-active[data-view]') return views.find((node) => node.classList.contains('is-active'));
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.nav-item[data-nav]') return navs;
      if (selector === '.view[data-view]') return views;
      if (selector === '.onboard-task[data-guide-nav][data-guide-target]') return tasks;
      return [];
    },
  });
  const fetch = async () => ({ json: async () => ({ ytdlp: { available: true }, ffmpeg: { available: true } }) });
  const window = Object.assign(new EventTarget(), { I18n, setTimeout: () => 1, clearTimeout() {} });
  const context = vm.createContext({
    document, window, fetch, Event, CustomEvent,
    PinAuth: { fetchWithPin: fetch }, SocketClient: { connected: () => false, on() {} },
    localStorage: { getItem: () => '1', setItem() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: (fn) => frames.push(fn), clearTimeout() {},
  });
  vm.runInContext(source, context);
  vm.runInContext(settings, context);
  function find(node, match) {
    if (match(node)) return node;
    for (const child of node.children) {
      const result = find(child, match);
      if (result) return result;
    }
  }
  const search = find(views[1], (node) => node.classList.contains('sslim-search'));
  return {
    elements, tasks, views, navs, search,
    category: (key) => find(views[1], (node) => node.dataset.sslimCat === key && node.tagName === 'BUTTON'),
    focus: () => focused, scroll: () => lastScroll,
    open: () => elements.get('btn-open-help').click(),
    follow(id) {
      tasks[ids.indexOf(id)].click();
      while (frames.length) frames.shift()();
    },
  };
}

test('Help checklist reveals and focuses the exact Settings card, not the overview or old filter', () => {
  const ui = openChecklist();
  const get = (id) => ui.elements.get(id);
  assert.equal(ui.category('overview').getAttribute('aria-current'), 'true');
  assert.equal(get('ytdlp-card').classList.contains('sslim-off'), true);
  ui.open();
  ui.follow('environment');
  assert.equal(get('help-modal').hidden, true);
  assert.equal(ui.category('components').getAttribute('aria-current'), 'true');
  assert.equal(ui.focus(), get('ytdlp-card'));
  assert.equal(ui.scroll(), get('ytdlp-card'));
  assert.equal(get('ytdlp-card').open, true);

  ui.open();
  ui.follow('obs');
  assert.equal(ui.category('connect').getAttribute('aria-current'), 'true');
  assert.equal(ui.focus(), get('obs-url-card'));
  assert.equal(ui.scroll(), get('obs-url-card'));

  ui.search.value = 'synthetic unmatched settings search';
  ui.search.dispatchEvent(new Event('input'));
  ui.open();
  ui.follow('websocket');
  assert.equal(ui.search.value, '');
  assert.equal(ui.focus(), get('obs-ws-card'));

  ui.open();
  ui.follow('twitch');
  assert.equal(ui.focus(), get('twitch-card'));
});

test('Help checklist jumps to Add Music without changing the prior Settings category or search', () => {
  const ui = openChecklist();
  ui.category('components').click();
  ui.search.value = 'preserve my other view search';
  ui.search.dispatchEvent(new Event('input'));
  ui.open();
  ui.follow('song');
  assert.equal(ui.focus(), ui.elements.get('music-source-card'));
  assert.equal(ui.scroll(), ui.elements.get('music-source-card'));
  assert.equal(ui.search.value, 'preserve my other view search');
  assert.equal(ui.views[0].classList.contains('is-active'), true);
});
