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
