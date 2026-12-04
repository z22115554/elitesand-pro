'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const root = path.join(__dirname, '..');
const base = process.env.ELITESAND_OBS_DRAG_BASE ? 'main' : '';
const raw = (file) => fs.readFileSync(path.join(root, base, file), 'utf8');
const openChannel = 'elitesand:obs-launcher-drag';
const failChannel = 'elitesand:obs-launcher-drag-failed';

function fixture({ desktop = true, exists = true, throwDrag = false, destroyed = false } = {}) {
  const logs = [], ipcMessages = [], started = [], toasts = [], requests = [], events = {};
  const ipc = new EventEmitter();
  let startDragHandler, shell;
  const sender = {
    isDestroyed: () => destroyed,
    send(channel, value) { ipcMessages.push([channel, value]); ipc.emit(channel, { private: 'event' }, value); },
    startDrag(value) {
      if (throwDrag) throw new Error('Fixture private path');
      started.push(value);
    },
  };
  const sh = raw('electron/shell.js');
  const start = sh.indexOf("      ipcMain.on('elitesand:obs-launcher-drag',");
  const end = sh.indexOf("      ipcMain.on('elitesand:close-decision',", start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(sh.slice(start, end), {
    ipcMain: { on(channel, cb) { assert.equal(channel, openChannel); startDragHandler = cb; } },
    window: { webContents: sender },
    OBS_BACK_LAUNCHER_FILES: { ja: 'Fixture-back-ja.html' },
    path, fsImpl: { existsSync: () => exists },
    getRuntimePaths: () => ({ dataDir: '/fixture-private/data' }),
    app: { getPath: () => '/fixture-private' },
    projectRoot: '/fixture-root',
    nativeImage: { createFromPath: () => 'fixture-icon' },
    console: { warn: (...parts) => logs.push(parts.join(' ')) },
  });
  if (desktop) {
    ipc.send = (channel, ...args) => {
      requests.push(channel);
      assert.equal(channel, openChannel);
      startDragHandler({ sender }, ...args);
    };
    vm.runInNewContext(raw('electron/preload.js'), { require: () => ({
      contextBridge: { exposeInMainWorld(key, value) { assert.equal(key, 'ElitesandShell'); shell = value; } },
      ipcRenderer: ipc,
    }) });
  }
  const listeners = {};
  const chip = { dataset: { launcher: 'lyrics-back' }, classList: { add() {}, remove() {} },
    addEventListener(name, cb) { listeners[name] = cb; } };
  const element = {
    querySelectorAll: selector => selector === '.obs-launcher-chip' ? [chip] : [],
  };
  vm.runInNewContext(raw('public/js/app-obs-launcher.js'), {
    window: { ElitesandShell: shell, location: { origin: 'http://127.0.0.1:3000' },
      I18n: { current: () => 'ja', t: key => key },
      addEventListener(event, callback) { (events[event] ??= []).push(callback); },
    },
    document: { getElementById: id => id === 'obs-launcher' ? element : null, addEventListener() {} },
    fetch: async () => ({ ok: false }), ErrorHandler: { showToast: (...args) => toasts.push(args) },
    URL, setTimeout() {}, setInterval() {}, clearInterval() {},
  });
  function drag() {
    const writes = [];
    let canceled = false;
    listeners.dragstart({ preventDefault() { canceled = true; }, dataTransfer: { setData: (...args) => writes.push(args) } });
    return { writes, canceled };
  }
  return { ipc, sender, startDragHandler, requests, started, toasts, ipcMessages, logs, events, drag };
}

test('OBS 來源檔遺失不啟動原生拖曳，固定碼到面板，提供來源網址的替代方式', () => {
  const f = fixture({ exists: false });
  assert.deepEqual(f.drag(), { writes: [], canceled: true });
  assert.deepEqual(f.requests, [openChannel]);
  assert.deepEqual(f.started, []);
  assert.deepEqual(f.ipcMessages, [[failChannel, 'OBS_LAUNCHER_FILE_UNAVAILABLE']]);
  assert.deepEqual(f.toasts, [['system.obsLauncherFileUnavailable', 'warning']]);
  assert.match(f.logs[0], /OBS_LAUNCHER_FILE_UNAVAILABLE$/);
});

test('原生拖曳啟動失敗用不同固定碼；不傳路徑或 IPC 事件，卸載移除監聽', () => {
  const f = fixture({ throwDrag: true });
  f.drag();
  assert.deepEqual(f.ipcMessages, [[failChannel, 'OBS_LAUNCHER_DRAG_FAILED']]);
  assert.deepEqual(f.toasts, [['system.obsLauncherDragFailed', 'warning']]);
  assert.doesNotMatch(f.logs.join(' '), /Fixture private path/);
  f.ipc.emit(failChannel, {}, '/arbitrary/raw/string');
  assert.equal(f.toasts.length, 1);
  f.events.beforeunload.forEach(callback => callback());
  assert.equal(f.ipc.listenerCount(failChannel), 0);
  assert.doesNotThrow(() => fixture({ exists: false, destroyed: true }).drag());
});

test('成功拖曳維持原生檔案，無接受保證；一般瀏覽器仍可拖網址', () => {
  const f = fixture();
  f.startDragHandler({ sender: {} }, 'lyrics');
  f.startDragHandler({ sender: f.sender }, 'unknown');
  assert.equal(f.started.length, 0);
  const file = f.drag();
  assert.equal(file.canceled, true);
  // 主程式用 path.join 組路徑：Windows 上是反斜線，期望值跟著用 path.join，不寫死斜線。
  assert.equal(f.started[0].file, path.join('/fixture-private/data', 'obs-sources', 'Fixture-back-ja.html'));
  assert.equal(f.toasts.length, 0);
  const web = fixture({ desktop: false });
  const state = web.drag();
  assert.equal(state.canceled, false);
  assert.equal(state.writes[0][0], 'text/uri-list');
  assert.match(state.writes[0][1], /\/display\?layer=back&layer-name=/);
  assert.equal(web.requests.length, 0);
});

test('兩項桌面錯誤有五語且可依文案改用 OBS 瀏覽器來源', () => {
  const i18n = raw('public/js/i18n.js');
  for (const key of ['obsLauncherFileUnavailable', 'obsLauncherDragFailed']) {
    const prefix = "'system." + key + "': ";
    const line = i18n.split('\n').find(l => l.trim().startsWith(prefix));
    assert.ok(line);
    const messages = JSON.parse(JSON.stringify(vm.runInNewContext(line.trim().slice(prefix.length, -1))));
    assert.equal(messages.length, 5);
    assert.ok(messages.every(message => message.includes('OBS')));
    assert.match(messages[0], /來源網址/);
  }
});
