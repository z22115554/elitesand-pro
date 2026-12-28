'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { EventEmitter } = require('node:events');
const { createWebgpuEngineWindow } = require('../electron/webgpu-engine-window');
const root = path.resolve(__dirname, '..');
const flush = () => new Promise(setImmediate);

function loadModule(relative, overrides, globals = {}) {
  const filename = path.join(root, relative);
  const realRequire = createRequire(filename);
  const customRequire = (id) => Object.hasOwn(overrides, id) ? overrides[id] : realRequire(id);
  customRequire.resolve = realRequire.resolve;
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: customRequire, module, exports: module.exports, __dirname: path.dirname(filename),
    __filename: filename, process, console, Buffer, URL, setTimeout, clearTimeout, setInterval, clearInterval,
    ...globals,
  }, { filename });
  return module.exports;
}

function shellHarness({ realEngine = false } = {}) {
  const requests = [];
  const timers = new Set();
  const windows = [];
  const engineWindows = [];
  const handlers = new Map();
  let clock = 10_000;
  class TestDate extends Date { static now() { return clock; } }
  let engineStarts = 0;
  let finishEngine;
  const engine = {
    start: () => { engineStarts++; return new Promise((resolve) => { finishEngine = resolve; }); },
    stop: async () => {},
  };
  class FakeEngineWindow extends EventEmitter {
    constructor() {
      super();
      this.webContents = new EventEmitter();
      this.destroyed = false;
      engineWindows.push(this);
    }
    async loadURL() {}
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const http = { get: (options, callback) => {
    const request = new EventEmitter();
    request.destroy = () => request.emit('error', new Error('timeout'));
    requests.push({ options, answer(payload) {
      const response = new EventEmitter(); callback(response);
      response.emit('data', Buffer.from(JSON.stringify(payload))); response.emit('end');
    }, request });
    return request;
  } };
  const { createElectronShell } = loadModule('electron/shell.js', {
    http,
    './webgpu-engine-window': {
      createWebgpuEngineWindow: options => realEngine ? createWebgpuEngineWindow({
        ...options, BrowserWindow: FakeEngineWindow, logger: { info() {}, warn() {}, error() {} },
      }) : engine,
    },
  }, {
    setInterval: (run) => { const timer = { run, unref() {} }; timers.add(timer); return timer; },
    clearInterval: (timer) => timers.delete(timer),
    ...(realEngine ? { Date: TestDate, console: { ...console, warn() {} } } : {}),
  });
  const app = Object.assign(new EventEmitter(), {
    requestSingleInstanceLock: () => true, whenReady: async () => {},
    getPath: () => path.join(root, '.local', 'startup-audit'), quit() {}, exit() {},
  });
  class FakeWindow extends EventEmitter {
    constructor() { super(); windows.push(this); this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {} }); }
    async loadURL(url) { this.url = url; this.emit('ready-to-show'); }
    show() {} hide() {} focus() {} isMinimized() { return false; }
  }
  class FakeTray extends EventEmitter { setToolTip() {} setContextMenu() {} }
  const desktop = createElectronShell({
    app, BrowserWindow: FakeWindow, utilityProcess: { fork() { throw Error('unexpected fork'); } },
    dialog: { showErrorBox() {}, showMessageBoxSync() { return 0; } }, shell: { openExternal() {} },
    Tray: FakeTray, Menu: { buildFromTemplate: () => ({}) }, nativeImage: { createFromPath: () => ({}) },
    clipboard: { writeText() {} }, powerSaveBlocker: { start: () => 1, stop() {} },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
    processObject: { env: {}, platform: 'win32' }, fsImpl: { mkdirSync() {} },
    probeHealthImpl: async () => ({ state: 'healthy', payload: { status: 'ok' } }),
  });
  return { desktop, app, requests, windows, engineWindows, timers, handlers, setClock: value => { clock = value; },
    engineStarts: () => engineStarts, finishEngine: () => finishEngine?.() };
}

test('panel becomes usable while optional engine settings and load are pending', async () => {
  const h = shellHarness();
  const start = h.desktop.start();
  await flush();
  assert.equal(h.windows.length, 1);
  assert.match(h.windows[0].url, /\/panel\?/);
  assert.equal((await start).started, true);
  assert.equal(h.requests.length, 1);
  h.requests[0].answer({ enabled: true }); await flush();
  assert.equal(h.engineStarts(), 1);
  assert.equal(h.timers.size, 0);
  h.finishEngine(); await flush();
  assert.equal(h.timers.size, 1);
  await h.desktop.shutdown();
  assert.equal(h.timers.size, 0);
});

test('late startup settings cannot resurrect the engine after quit', async () => {
  const h = shellHarness(); await h.desktop.start();
  h.app.emit('before-quit', { preventDefault() {} });
  h.requests[0].answer({ enabled: true }); await flush();
  assert.equal(h.engineStarts(), 0);
  assert.equal(h.timers.size, 0);
});

test('late engine load cannot start a health timer after shutdown', async () => {
  const h = shellHarness(); await h.desktop.start();
  h.requests[0].answer({ enabled: true }); await flush();
  await h.desktop.shutdown(); h.finishEngine(); await flush();
  assert.equal(h.timers.size, 0);
});

test('explicit toggle supersedes a pending startup settings response', async () => {
  const h = shellHarness(); await h.desktop.start();
  const toggle = h.handlers.get('elitesand:webgpu-engine-toggle');
  await toggle({ sender: h.windows[0].webContents }, false);
  h.requests[0].answer({ enabled: true }); await flush();
  assert.equal(h.engineStarts(), 0);
  assert.equal(h.timers.size, 0);
});

test('optional settings failure does not reject successful panel startup', async () => {
  const h = shellHarness(); assert.equal((await h.desktop.start()).started, true);
  h.requests[0].request.emit('error', new Error('offline')); await flush();
  assert.equal(h.engineStarts(), 0);
});

function romanizerHarness() {
  let builds = 0;
  let complete;
  const tokenizer = { tokenize: (text) => [{ surface_form: text, reading: 'ネコ', pos: '名詞' }] };
  const romanizer = loadModule('server/services/romanizer.js', {
    kuromoji: { builder: () => ({ build: (callback) => { builds++; complete = callback; } }) },
    '../utils/logger': { createLogger: () => ({ warn() {}, info() {} }) },
  });
  return { romanizer, builds: () => builds, complete: (err) => complete(err, tokenizer), tokenizer };
}

test('loading romanizer and non-Japanese text do not decompress the dictionary', async () => {
  const h = romanizerHarness(); assert.equal(h.builds(), 0);
  assert.equal((await h.romanizer.japaneseReadingAnalysis('neko')).phonetic, 'neko');
  assert.equal(h.builds(), 0);
});

// 純假名句子也要走分詞（助詞は／へ、っ 跨詞），所以第一句假名才載入字典，且只載一次
test('first kana reading lazily builds the dictionary once', async () => {
  const h = romanizerHarness(); assert.equal(h.builds(), 0);
  const reading = h.romanizer.japaneseReadingAnalysis('ねこ');
  assert.equal(h.builds(), 1); h.complete(null);
  assert.equal((await reading).phonetic, 'neko');
  assert.equal((await h.romanizer.japaneseReadingAnalysis('ねこ')).phonetic, 'neko');
  assert.equal(h.builds(), 1);
});

test('concurrent first kanji readings share initialization and preserve readings', async () => {
  const h = romanizerHarness();
  const first = h.romanizer.japaneseReadingAnalysis('猫');
  const second = h.romanizer.japaneseReadingAnalysis('猫');
  assert.equal(h.builds(), 1); h.complete(null);
  assert.equal((await first).phonetic, 'neko');
  assert.equal((await second).phonetic, 'neko');
  assert.equal(await h.romanizer.getKuromojiTokenizer(), h.tokenizer);
  assert.equal(h.builds(), 1);
});

test('dictionary initialization retries after failure', async () => {
  const h = romanizerHarness();
  const first = h.romanizer.getKuromojiTokenizer();
  h.complete(new Error('temporary read failure'));
  await assert.rejects(first, /temporary read failure/);
  const second = h.romanizer.getKuromojiTokenizer();
  assert.equal(h.builds(), 2); h.complete(null);
  assert.equal(await second, h.tokenizer);
});

async function engineHealthHarness() {
  const h = shellHarness({ realEngine: true });
  assert.equal((await h.desktop.start()).started, true);
  h.requests[0].answer({ enabled: false });
  await flush();
  const toggle = value => h.handlers.get('elitesand:webgpu-engine-toggle')({ sender: h.windows[0].webContents }, value);
  assert.equal(await toggle(true), true);
  const beginCheck = () => {
    assert.equal(h.timers.size, 1);
    const count = h.requests.length;
    h.timers.values().next().value.run();
    assert.equal(h.requests.length, count + 1);
    const pending = h.requests.at(-1);
    assert.equal(pending.options.path, '/api/webgpu-separation/runtime-status');
    return pending;
  };
  return { ...h, toggle, beginCheck };
}

const offline = { engineConnected: false, jobActive: false };
const idle = { engineConnected: true, jobActive: false };
const withRestart = stamp => ({ ...offline, engineRestartRequestedAt: stamp });

test('a health response started for A cannot restart a replacement engine B or consume the restart marker', async t => {
  const h = await engineHealthHarness();
  t.after(() => h.desktop.shutdown());
  const old = h.beginCheck();
  assert.equal(await h.toggle(false), false);
  assert.equal(await h.toggle(true), true);
  assert.equal(h.engineWindows.length, 2);
  const [a, b] = h.engineWindows;
  old.answer(withRestart(8000));
  await flush();
  assert.equal(a.isDestroyed(), true);
  assert.equal(b.isDestroyed(), false);
  assert.equal(h.engineWindows.length, 2);
  // A rejected response also must not advance the handled-marker fence. When
  // B's own poll confirms an outstanding request, the shell may now act on it.
  h.beginCheck().answer(withRestart(8000));
  await flush();
  assert.equal(b.isDestroyed(), true);
  assert.equal(h.engineWindows.length, 3);
  h.beginCheck().answer(withRestart(8000));
  await flush();
  assert.equal(h.engineWindows.length, 3);
  h.beginCheck().answer(withRestart(9000));
  await flush();
  assert.equal(h.engineWindows.length, 4);
});

test('a late offline sample for A does not count toward the recovery threshold for B', async t => {
  const h = await engineHealthHarness();
  t.after(() => h.desktop.shutdown());
  const old = h.beginCheck();
  await h.toggle(false);
  await h.toggle(true);
  old.answer(offline);
  await flush();
  for (let i = 0; i < 2; i++) {
    h.beginCheck().answer(offline);
    await flush();
    assert.equal(h.engineWindows.length, 2);
  }
  h.beginCheck().answer(offline);
  await flush();
  assert.equal(h.engineWindows[1].isDestroyed(), true);
  assert.equal(h.engineWindows.length, 3);
});

test('off remains off when a previously started health request finally answers', async t => {
  const h = await engineHealthHarness();
  t.after(() => h.desktop.shutdown());
  const old = h.beginCheck();
  assert.equal(await h.toggle(false), false);
  old.answer(withRestart(8000));
  await flush();
  assert.equal(h.engineWindows.length, 1);
  assert.equal(h.engineWindows[0].isDestroyed(), true);
  assert.equal(h.timers.size, 0);
});

test('same-owner WebGPU health retains timeout, transport error, watchdog and ordinary idle handling', async t => {
  const h = await engineHealthHarness();
  t.after(() => h.desktop.shutdown());
  h.beginCheck().request.emit('timeout');
  await flush();
  h.beginCheck().request.emit('error', new Error('inert connection failure'));
  await flush();
  assert.equal(h.engineWindows.length, 1);
  h.beginCheck().answer(withRestart(8000));
  await flush();
  assert.equal(h.engineWindows[0].isDestroyed(), true);
  assert.equal(h.engineWindows.length, 2);
  const b = h.engineWindows[1];
  h.setClock(610000);
  h.beginCheck().answer({ ...idle, jobActive: true });
  await flush();
  assert.equal(b.isDestroyed(), false);
  h.setClock(1209999);
  h.beginCheck().answer(idle);
  await flush();
  assert.equal(b.isDestroyed(), false);
  h.setClock(1210000);
  h.beginCheck().answer(idle);
  await flush();
  assert.equal(b.isDestroyed(), true);
  assert.equal(h.engineWindows.length, 2);
  assert.equal(h.timers.size, 0);
});
