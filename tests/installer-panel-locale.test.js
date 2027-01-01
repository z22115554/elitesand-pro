'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('electron/shell.js');
const i18nSource = read('public/js/i18n.js');
const origin = 'http://127.0.0.1:3123';
const panel = origin + '/panel?electronShell=1';
const key = 'elitesand-ui-locale';

function boot(href, storage, { denyStorage = false } = {}) {
  const location = { href, origin };
  const root = {
    location, navigator: { language: 'en-US' },
    localStorage: {
      getItem: (k) => storage.get(k),
      setItem(k, value) {
        if (denyStorage) throw Error('storage unavailable');
        storage.set(k, value);
      },
    },
  };
  const document = {
    readyState: 'complete', documentElement: { setAttribute() {} },
    querySelectorAll: () => [],
  };
  root.history = { replaceState(_state, _title, next) { location.href = next; } };
  vm.runInNewContext(i18nSource, { window: root, document, URL, history: root.history });
  return root;
}

async function desktopLaunch(locale, storage) {
  const start = source.indexOf("    const installerLocale = consumeInstallerLocale(app.getPath('userData'));");
  const end = source.indexOf('    return window;', start);
  assert.ok(start >= 0 && end > start);
  let state, recovery;
  const window = {
    async loadURL(url) { state = boot(url, storage); },
    webContents: { on() {} }, once() {},
  };
  const context = {
    window, app: { getPath: () => '/fixture' }, consumeInstallerLocale: () => locale,
    port: 3123, ownsServer: true, isSpoutExperiment: false,
    require(name) {
      assert.equal(name, './panel-renderer-recovery');
      return { createPanelRendererRecovery(options) { recovery = options; return { stop() {} }; } };
    },
  };
  await vm.runInNewContext('(async () => {' + source.slice(start, end) + '})()', context);
  return { get state() { return state; }, reload: recovery.reloadPanel };
}

test('SpanishInternational installer supplies all custom strings and seeds the first panel once', async () => {
  assert.ok(JSON.parse(read('package.json')).build.nsis.installerLanguages.includes('es_ES'));
  const nsh = read('electron/installer.nsh');
  const fields = (id) => Array.from(nsh.matchAll(new RegExp('^LangString (\\w+) ' + id + ' "[^"]+"$', 'gm')), m => m[1]).sort();
  assert.ok(fields(1033).length > 10);
  assert.deepEqual(fields(3082), fields(1033));
  assert.match(nsh, /\$LANGUAGE == 3082\s+StrCpy \$0 "es"/);
  let marker = 'es\n';
  const consume = () => require('../electron/shell').consumeInstallerLocale('/fixture', {
    readFileSync: () => marker, unlinkSync() { marker = ''; },
  });
  const storage = new Map();
  const first = await desktopLaunch(consume(), storage);
  assert.equal(first.state.I18n.current(), 'es');
  assert.equal(storage.get(key), 'es');
  assert.equal(first.state.location.href, panel);
  assert.equal(consume(), null);
  assert.equal((await desktopLaunch(null, storage)).state.I18n.current(), 'es');
});

test('Japanese chosen at installation seeds the same panel origin on the next launch', async () => {
  const storage = new Map();
  const first = await desktopLaunch('ja', storage);
  assert.equal(first.state.I18n.current(), 'ja');
  assert.equal(storage.get(key), 'ja');
  assert.equal(first.state.location.href, panel);
  assert.equal((await desktopLaunch(null, storage)).state.I18n.current(), 'ja');
});

test('an existing Korean choice beats an English installer repair', async () => {
  const storage = new Map([[key, 'ko']]);
  const first = await desktopLaunch('en', storage);
  assert.equal(first.state.I18n.current(), 'ko');
  assert.equal(storage.get(key), 'ko');
});

test('a manual change survives a desktop renderer recovery in the first process', async () => {
  const first = await desktopLaunch('ja', new Map());
  first.state.I18n.setLocale('ko');
  await first.reload();
  assert.equal(first.state.I18n.current(), 'ko');
  assert.equal(first.state.location.href, panel);
});

test('OBS explicit language remains temporary and overrides the shared stored choice', () => {
  const storage = new Map([[key, 'ko']]);
  const view = boot(origin + '/display?lang=ja&installerLocale=en&electronShell=1', storage);
  assert.equal(view.I18n.current(), 'ja');
  assert.equal(storage.get(key), 'ko');
  assert.equal(boot(origin + '/display?installerLocale=ja&electronShell=1', new Map()).I18n.current(), 'en');
});

test('normal web panel, absent marker, and invalid desktop marker keep normal fallback', () => {
  const storage = new Map();
  assert.equal(boot(origin + '/panel?installerLocale=ja', storage).I18n.current(), 'en');
  assert.equal(boot(panel, storage).I18n.current(), 'en');
  assert.equal(boot(panel + '&installerLocale=bad', storage).I18n.current(), 'en');
  assert.equal(storage.size, 0);
});

test('blocked storage still shows the installer selection on first launch', () => {
  const storage = new Map();
  const booted = boot(panel + '&installerLocale=ko#settings', storage, { denyStorage: true });
  assert.equal(booted.I18n.current(), 'ko');
  assert.equal(booted.location.href, panel + '#settings');
  assert.equal(storage.size, 0);
});

test('explicit panel URL pin wins without becoming the saved preference', () => {
  const storage = new Map();
  const config = boot(panel + '&installerLocale=ko&lang=ja', storage);
  assert.equal(config.I18n.current(), 'ja');
  assert.equal(config.location.href, panel + '&lang=ja');
  assert.equal(storage.size, 0);
});


const closeFields = ['title', 'description', 'cancel', 'to-tray', 'quit'];
const closeDefaults = Object.fromEntries(closeFields.map((field) => {
  const markup = read('public/index.html').match(new RegExp('id="electron-close-' + field + '"[^>]*>([^<]+)<'));
  assert.ok(markup, 'close panel text source must be in the installed markup: ' + field);
  return [field, markup[1]];
}));
const chromeSource = read('public/js/electron-shell-chrome.js');
const autoSource = read('public/js/i18n-auto.js');

function closePanel(initial, { useI18n = true } = {}) {
  const events = () => {
    const handlers = {};
    return {
      addEventListener(type, handler) { (handlers[type] || (handlers[type] = [])).push(handler); },
      fire(type, event = {}) { for (const handler of handlers[type] || []) handler(event); },
    };
  };
  const commands = [];
  const mutations = [];
  const document = { ...events(), readyState: 'loading' };
  let observe, onCloseRequested, installing = false;
  class Element {
    constructor(id, value = '') {
      Object.assign(this, events(), { id, dataset: {}, attributes: new Map(), hidden: false, open: false });
      this.classList = { add() {}, toggle() {} };
      this.textNode = { nodeType: 3, parentElement: this, nodeValue: value };
    }
    get textContent() { return this.textNode.nodeValue; }
    set textContent(value) {
      this.textNode = { nodeType: 3, parentElement: this, nodeValue: String(value) };
      mutations.push({ type: 'childList', addedNodes: [this.textNode] });
    }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    hasAttribute(key) { return this.attributes.has(key); }
    matches(selector) { return this === document.body && selector === '[data-i18n-auto]'; }
    closest(selector) { return selector === '[data-i18n-auto]' ? document.body : null; }
    querySelectorAll(selector) { return selector === '*' ? Object.values(elements) : []; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() { document.activeElement = this; }
  }
  const elements = Object.fromEntries(closeFields.map((field) => {
    const id = 'electron-close-' + field;
    return [id, new Element(id, closeDefaults[field])];
  }));
  for (const id of ['electron-close-modal', 'electron-window-close', 'electron-window-minimize', 'electron-window-maximize']) {
    elements[id] = new Element(id);
  }
  const modal = elements['electron-close-modal'];
  modal.hidden = true;
  const selector = new Element('language-selection');
  const storage = new Map([[key, initial]]);
  Object.assign(document, {
    body: new Element('body'),
    documentElement: new Element('html'),
    getElementById: (id) => elements[id] ?? null,
    querySelectorAll(query) {
      if (query === '[data-i18n-auto]') return [this.body];
      if (query === '[data-i18n-locale]') return [selector];
      return [];
    },
    createTreeWalker() {
      const nodes = Object.values(elements).map((el) => el.textNode).filter((node) => node.nodeValue);
      let i = 0;
      return { nextNode: () => nodes[i++] };
    },
  });
  const window = {
    ...events(),
    location: { href: panel, search: '?electronShell=1' },
    navigator: { language: initial },
    localStorage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    dispatchEvent(event) { this.fire(event.type, event); },
    ElitesandShell: {
      windowControl(action) { commands.push('window:' + action); if (action === 'close') onCloseRequested(installing); },
      onCloseRequested(handler) { onCloseRequested = handler; },
      decideClose(action) { commands.push('decide:' + action); },
    },
  };
  const context = vm.createContext({
    window, document, URL, URLSearchParams, Event, NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { constructor(handler) { observe = handler; } observe() {} },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
  });
  vm.runInContext(chromeSource, context);
  if (useI18n) {
    vm.runInContext(autoSource, context);
    vm.runInContext(i18nSource, context);
  }
  // The HTML loads chrome in <head>. DOMContentLoaded first reaches the
  // document's i18n handler, then the window's chrome handler.
  document.fire('DOMContentLoaded');
  window.fire('DOMContentLoaded');
  const flush = () => {
    while (mutations.length) {
      const records = mutations.splice(0);
      observe?.(records);
    }
  };
  function press(field) { elements['electron-close-' + field].fire('click'); flush(); }
  return {
    window, document, modal, commands, press,
    text: () => Object.fromEntries(closeFields.map((field) => [field, elements['electron-close-' + field].textContent])),
    translatedDefaults: () => Object.fromEntries(closeFields.map((field) => [field, window.I18n.translate(closeDefaults[field])])),
    changeLocale(next) { selector.value = next; selector.fire('change'); flush(); },
    closeRequest(status = false) { installing = status; elements['electron-window-close'].fire('click'); flush(); },
    trayHidden: () => elements['electron-close-to-tray'].hidden,
    escape() {
      let prevented = false;
      modal.fire('keydown', { key: 'Escape', preventDefault() { prevented = true; } });
      assert.equal(prevented, true);
      flush();
    },
  };
}

for (const [initial, chosen] of [
  ['en', 'es'], ['es', 'en'], ['en', 'ja'], ['en', 'ko'], ['en', 'zh-CN'], ['en', 'zh-TW'],
  ['ja', 'en'], ['ko', 'en'], ['zh-CN', 'en'], ['zh-TW', 'en'], ['en', 'en'],
]) {
  test('closing prompt uses the current locale: ' + initial + ' → ' + chosen, () => {
    const h = closePanel(initial);
    h.changeLocale(chosen);
    assert.equal(h.window.I18n.current(), chosen);
    const expected = h.translatedDefaults();
    assert.deepEqual(h.text(), expected, 'closed dialog already follows the interface locale');
    h.closeRequest();
    assert.equal(h.modal.open, true);
    assert.equal(h.modal.hidden, false);
    assert.equal(h.document.activeElement.id, 'electron-close-cancel');
    assert.equal(h.trayHidden(), false);
    assert.deepEqual(h.text(), expected, 'opening must not restore the language from launch');
    h.escape();
    assert.equal(h.modal.open, false);
    assert.equal(h.modal.hidden, true);
    h.closeRequest();
    assert.deepEqual(h.text(), expected, 'reopening uses the same deliberate locale');
    h.press('cancel');
    assert.deepEqual(h.commands, ['window:close', 'decide:cancel', 'window:close', 'decide:cancel']);
  });
}

test('installer warnings retain their confirmed/unknown text and normal close again uses the active locale', () => {
  const h = closePanel('en');
  h.changeLocale('ja');
  const t = h.window.I18n.t;
  for (const [mode, warning] of [[true, 'aiInstall.quitWarning'], ['unknown', 'aiInstall.quitUnknown']]) {
    h.closeRequest(mode);
    assert.equal(h.trayHidden(), mode);
    assert.equal(h.text().description, t(warning));
    assert.equal(h.text().cancel, t('aiInstall.keepInstalling'));
    assert.equal(h.text().quit, t('aiInstall.quitAnyway'));
    assert.equal(h.document.activeElement.id, 'electron-close-cancel');
    h.press('cancel');
    assert.equal(h.modal.hidden, true);
  }
  h.closeRequest(false);
  assert.equal(h.trayHidden(), false);
  assert.deepEqual(h.text(), h.translatedDefaults());
  h.press('to-tray');
  h.closeRequest(false);
  h.press('quit');
  assert.deepEqual(h.commands, [
    'window:close', 'decide:cancel', 'window:close', 'decide:cancel',
    'window:close', 'decide:tray', 'window:close', 'decide:quit',
  ]);
  assert.equal(h.modal.hidden, true);
});

test('without the translation helper the normal dialog retains the installed fallback text', () => {
  const h = closePanel('zh-TW', { useI18n: false });
  h.closeRequest();
  assert.deepEqual(h.text(), closeDefaults);
  h.press('cancel');
  assert.deepEqual(h.commands, ['window:close', 'decide:cancel']);
});
