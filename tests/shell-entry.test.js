'use strict';

// 桌面殼專用的伺服器入口（server/shell-entry.js → server/utils/shell-boot.js）：
// 開機前先把保存的登入讀好，但不管準備得怎樣一定開機；等的期間殼送來的訊息不會漏掉。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { startShellEntry, HARD_CAP_MS, PREPARE_BUDGET_MS } = require('../server/utils/shell-boot');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SHUTDOWN = { type: 'elitesand:shutdown' };
const VAULT_REPLY = { type: 'elitesand:secure-storage-response', requestId: 'x', ok: true, data: '' };

/** 假的 parentPort：Electron 的 parentPort 收到的是 { data } 形式的事件。 */
function fakePort() {
  const port = new EventEmitter();
  port.postMessage = () => {};
  port.send = (message) => port.emit('message', { data: message });
  return port;
}

/** 模擬 index.js：載入時才掛自己的監聽，並記下收到的訊息。 */
function fakeIndex(port, seen, counter) {
  return () => {
    counter.booted += 1;
    port.on('message', (event) => seen.push(event.data));
  };
}

test('上限與準備時間：準備時間比硬上限短，硬上限遠小於殼等伺服器的 15 秒', () => {
  assert.ok(PREPARE_BUDGET_MS < HARD_CAP_MS);
  assert.ok(HARD_CAP_MS <= 3000);
});

test('準備完成就開機；等的期間殼送來的訊息在 index.js 掛好監聽後原樣再送一次', async () => {
  const port = fakePort();
  const seen = [];
  const counter = { booted: 0 };
  let finish;
  const { done } = startShellEntry({ parentPort: port, prepare: () => new Promise((resolve) => { finish = resolve; }), boot: fakeIndex(port, seen, counter) });
  port.send(SHUTDOWN);
  port.send(VAULT_REPLY); // 加解密的回覆由 os-secure-storage 自己處理，不轉交
  port.send({ type: 'elitesand:other', n: 1 });
  await wait(10);
  assert.equal(counter.booted, 0, '準備好之前不開機');
  finish();
  await done;
  assert.equal(counter.booted, 1);
  assert.deepEqual(seen, [SHUTDOWN, { type: 'elitesand:other', n: 1 }]);
  // 開機之後的訊息直接到 index.js，不再經過暫存（也不會重複）。
  port.send({ type: 'elitesand:after' });
  assert.deepEqual(seen.slice(-1), [{ type: 'elitesand:after' }]);
  assert.equal(seen.length, 3);
  assert.equal(port.listenerCount('message'), 1, '暫存用的監聽要拿掉');
});

test('準備卡住（殼一直不回話）：到硬上限就開機，之後準備才結束也不會再開一次', async () => {
  const port = fakePort();
  const seen = [];
  const counter = { booted: 0 };
  let finish;
  const started = Date.now();
  const { done } = startShellEntry({ parentPort: port, prepare: () => new Promise((resolve) => { finish = resolve; }), boot: fakeIndex(port, seen, counter), hardCapMs: 30 });
  port.send(SHUTDOWN);
  await done;
  assert.ok(Date.now() - started < 1000);
  assert.equal(counter.booted, 1);
  assert.deepEqual(seen, [SHUTDOWN]);
  finish();
  await wait(20);
  assert.equal(counter.booted, 1);
});

test('準備失敗（同步丟錯、或 promise 失敗）：照常開機', async () => {
  for (const prepare of [() => { throw new Error('boom'); }, () => Promise.reject(new Error('boom'))]) {
    const port = fakePort();
    const seen = [];
    const counter = { booted: 0 };
    const { done } = startShellEntry({ parentPort: port, prepare, boot: fakeIndex(port, seen, counter), hardCapMs: 5000 });
    port.send(SHUTDOWN);
    await done;
    assert.equal(counter.booted, 1);
    assert.deepEqual(seen, [SHUTDOWN]);
  }
});

test('沒有 parentPort（不是 utility process）：照常開機', async () => {
  let booted = 0;
  const { done } = startShellEntry({ parentPort: undefined, prepare: async () => {}, boot: () => { booted += 1; } });
  await done;
  assert.equal(booted, 1);
});

test('真正的準備工作：不是桌面殼的通道時不啟用，立刻完成', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-shell-entry-'));
  try {
    const script = [
      `process.env.ELITESAND_DATA_DIR = ${JSON.stringify(path.join(root, 'data'))};`,
      `process.env.ELITESAND_LOGS_DIR = ${JSON.stringify(path.join(root, 'logs'))};`,
      `const { prepareCredentials } = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'utils', 'shell-boot'))});`,
      'const started = Date.now();',
      'prepareCredentials().then((result) => { process.stdout.write(JSON.stringify({ result, ms: Date.now() - started })); });',
    ].join('\n');
    const { execFileSync } = require('child_process');
    const output = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', env: { ...process.env, ELITESAND_SHELL: '' } }));
    assert.deepEqual(output.result, { active: false, pending: 0 });
    assert.ok(output.ms < 1000);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shell-entry.js 只呼叫 shell-boot；index.js 不受影響（node server/index.js 照舊）', () => {
  const entry = fs.readFileSync(path.join(__dirname, '..', 'server', 'shell-entry.js'), 'utf8');
  assert.match(entry, /require\('\.\/utils\/shell-boot'\)\.startShellEntry\(\);\s*$/);
  const index = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
  assert.doesNotMatch(index, /shell-boot|shell-entry/);
  // 關閉時給背景加密一點時間收尾，而且在硬退計時之前就做完（不會拖到 8 秒保底）。
  const flush = index.indexOf("getCredentialVault().flush(");
  assert.ok(flush > index.indexOf('async function gracefulShutdown'));
  assert.ok(flush < index.indexOf('const hardExitTimer'));
});

// ─── 桌面殼：fork 哪個入口 ───

function shellHarness(fsImpl) {
  const forks = [];
  const windows = [];
  const handlers = new Map();
  const child = new EventEmitter();
  child.pid = 4321;
  child.postMessage = () => {};
  child.kill = () => {};
  const app = new EventEmitter();
  Object.assign(app, {
    setName() {}, setAppUserModelId() {}, requestSingleInstanceLock: () => true, whenReady: async () => {},
    getPath: () => path.join(os.tmpdir(), 'elitesand-shell-entry-unit'), quit() {}, exit() {},
  });
  class FakeWindow extends EventEmitter {
    constructor() {
      super();
      windows.push(this);
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = (handler) => { this.open = handler; };
    }
    removeMenu() { this.menuRemoved = true; }
    setAlwaysOnTop(value) { this.pinned = value; }
    isAlwaysOnTop() { return this.pinned; }
    async loadURL(url) { this.loadedUrl = url; this.emit('ready-to-show'); }
    show() {} hide() {} focus() {} isMinimized() { return false; }
  }
  class FakeTray extends EventEmitter { setToolTip() {} setContextMenu() {} }
  let started = false;
  const { createElectronShell } = require('../electron/shell');
  const desktop = createElectronShell({
    app,
    BrowserWindow: FakeWindow,
    utilityProcess: { fork: (entry) => { forks.push(entry); return child; } },
    dialog: { showErrorBox: () => {}, showMessageBoxSync: () => 0 },
    shell: { openExternal: () => {} },
    Tray: FakeTray,
    Menu: { buildFromTemplate: () => ({}) },
    nativeImage: { createFromPath: () => ({}) },
    clipboard: { writeText: () => {} },
    powerSaveBlocker: { start: () => 1, stop: () => {} },
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler), on: () => {} },
    processObject: { env: {}, platform: 'win32' },
    fsImpl: { mkdirSync: () => {}, ...fsImpl },
    probeHealthImpl: async () => { if (!started) { started = true; return { state: 'free' }; } return { state: 'healthy', payload: { status: 'ok' } }; },
    delay: async () => {},
  });
  return { desktop, forks, windows, handlers, FakeWindow };
}

test('桌面殼：server/shell-entry.js 在就 fork 它，不在（或查不到）就照舊 fork index.js', async () => {
  const cases = [
    [{ existsSync: (file) => file.endsWith(path.join('server', 'shell-entry.js')) }, 'shell-entry.js'],
    [{ existsSync: () => false }, 'index.js'],
    [{ existsSync: () => { throw new Error('denied'); } }, 'index.js'],
    [{}, 'index.js'],
  ];
  for (const [fsImpl, expected] of cases) {
    const { desktop, forks } = shellHarness(fsImpl);
    await desktop.start();
    assert.equal(forks.length, 1);
    assert.equal(path.basename(forks[0]), expected);
    assert.equal(path.basename(path.dirname(forks[0])), 'server');
  }
});

test('desktop prompter uses a framed sandbox and only a live prompter child can change its persisted pin', async () => {
  let preference;
  const { desktop, windows, handlers, FakeWindow } = shellHarness({
    readFileSync: (file) => path.basename(file) === 'prompter-window.json' && preference !== undefined
      ? preference
      : fs.readFileSync(file, 'utf8'),
    writeFileSync: (file, contents) => {
      assert.equal(path.basename(file), 'prompter-window.json');
      preference = contents;
    },
  });
  await desktop.start();
  const main = windows[0];
  const livePort = new URL(main.loadedUrl).port;
  const getPin = handlers.get('elitesand:prompter-pin-get');
  const setPin = handlers.get('elitesand:prompter-pin-set');
  assert.equal(getPin({ sender: main.webContents }), null);
  assert.equal(setPin({ sender: main.webContents }, true), null);
  assert.equal(preference, undefined);
  for (const host of ['127.0.0.1', 'localhost']) {
    const origin = 'http://' + host + ':' + livePort;
    for (const suffix of ['', '?lang=ja', '#current']) {
      const url = origin + '/prompter' + suffix;
      const outcome = main.open({ url });
      assert.equal(outcome.action, 'allow');
      const options = outcome.overrideBrowserWindowOptions;
      assert.equal(options.frame, true);
      assert.equal(options.webPreferences.contextIsolation, true);
      assert.equal(options.webPreferences.nodeIntegration, false);
      assert.equal(options.webPreferences.sandbox, true);
      assert.equal(path.basename(options.webPreferences.preload), 'prompter-preload.js');

      const child = new FakeWindow();
      main.webContents.emit('did-create-window', child, { url });
      assert.equal(child.menuRemoved, true);
      const event = { sender: child.webContents };
      assert.deepEqual(getPin(event), { pinned: false });
      assert.deepEqual(setPin(event, true), { pinned: true });
      const replacement = new FakeWindow();
      main.webContents.emit('did-create-window', replacement, { url });
      assert.deepEqual(getPin({ sender: replacement.webContents }), { pinned: true });
      assert.deepEqual(setPin({ sender: replacement.webContents }, false), { pinned: false });
      child.emit('closed');
      replacement.emit('closed');
      assert.equal(getPin(event), null);
      assert.equal(setPin(event, true), null);
      assert.deepEqual(JSON.parse(preference), { alwaysOnTop: false });
      assert.deepEqual(child.open({ url }), { action: 'deny' });
      for (const [target, prevented] of [[origin + '/panel', false], ['https://example.test/prompter', true]]) {
        let blocked = false;
        child.webContents.emit('will-navigate', { preventDefault() { blocked = true; } }, target);
        assert.equal(blocked, prevented);
      }
    }
    for (const url of [origin + '/panel', origin + '/prompter/extra', origin + '/prompter/', 'https://example.test/prompter', 'http://' + host + ':' + (Number(livePort) + 1) + '/prompter']) {
      assert.deepEqual(main.open({ url }), { action: 'deny' }, url);
    }
  }
});

test('studio opens only the local editor in a framed sandbox without prompter privileges', async () => {
  const {desktop,windows,handlers,FakeWindow}=shellHarness({});
  await desktop.start();
  const main=windows[0], origin=new URL(main.loadedUrl).origin;
  const url=origin+'/alert-editor?event=hype';
  const result=main.open({url});
  assert.equal(result.action,'allow');
  const settings=result.overrideBrowserWindowOptions;
  assert.equal(settings.frame,true);
  assert.equal(settings.fullscreenable,true);
  assert.equal(settings.webPreferences.contextIsolation,true);
  assert.equal(settings.webPreferences.nodeIntegration,false);
  assert.equal(settings.webPreferences.sandbox,true);
  assert.equal(settings.webPreferences.preload,undefined);
  const child=new FakeWindow();
  main.webContents.emit('did-create-window',child,{url});
  assert.equal(child.menuRemoved,true);
  assert.equal(child.open({url}).action,'deny');
  assert.equal(handlers.get('elitesand:prompter-pin-get')({sender:child.webContents}),null);
  for(const target of [origin+'/panel',origin+'/alert-editor.html','https://example.test/alert-editor',
      origin.replace('://','://someone@')+'/alert-editor']) {
    assert.equal(main.open({url:target}).action,'deny');
    let blocked=false;
    child.webContents.emit('will-navigate',{preventDefault(){blocked=true;}},target);
    assert.equal(blocked,true);
  }
});
