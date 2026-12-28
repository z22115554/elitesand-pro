'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/ai-separation-client.js'), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));
const idle = { active: false, available: false, stage: 'idle', platform: 'darwin' };
const running = { ...idle, active: true, stage: 'python:pip-download', phase: 'python', overallPercent: 46, updatedAt: 1 };
const response = (value, ok = true) => ({ ok, json: async () => value });

function panel(server, storage = new Map()) {
  const timers = new Map();
  let nextTimer = 0;
  const elements = new Map();
  const sockets = new Map();
  const statusReads = [];
  const toasts = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, disabled: false, textContent: '', focus() {}, after() {}, setAttribute() {}, removeAttribute() {},
      querySelector: (name) => name === '.ai-install-progress-track span' ? element('fill') : null,
      querySelectorAll: () => [], style: { setProperty() {} },
    });
    return elements.get(id);
  }
  const window = { I18n: { t: (key, vars) => vars?.percent == null ? key : `${key} ${vars.percent}%` }, addEventListener() {}, dispatchEvent() {} };
  vm.runInNewContext(source, {
    window, document: { getElementById: element, createElement: () => element('storage') },
    sessionStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    localStorage: { getItem: () => null, removeItem() {} },
    ErrorHandler: { showToast: (...args) => toasts.push(args) },
    SocketClient: { on: (event, handler) => sockets.set(event, handler) },
    fetch: async (url) => {
      if (url === '/api/ai-separation/cuda-status') return server.probe();
      if (url.startsWith('/api/ai-separation/bundle-status')) {
        statusReads.push(url);
        const snapshot = { ...server.status };
        if (url.endsWith('?includeJobs=0')) delete snapshot.jobs;
        return response(snapshot);
      }
      if (url.startsWith('/api/ai-storage/preflight')) return response({});
      throw new Error(url);
    },
    PinAuth: { fetchWithPin: (url) => server.post(url) },
    AbortSignal, CustomEvent: class {},
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  return {
    api: window.AiSeparation, toasts, sockets, statusReads,
    notice: element('ai-install-notice'), noticeButton: element('ai-install-notice-button'),
    warning: element('ai-install-notice-warning'),
    modal: element('ai-separation-install-modal'), background: element('ai-separation-install-background'),
    confirm: element('ai-separation-install-confirm'), cancel: element('ai-separation-install-cancel'),
    liveWarning: element('ai-separation-install-live'), stage: element('ai-separation-install-stage'),
    async poll() {
      const pending = [...timers].find(([, timer]) => timer.delay === 750 || timer.delay === 4000);
      assert.ok(pending, '已排定下一次伺服器狀態查詢');
      const [id, timer] = pending;
      timers.delete(id);
      await timer.fn();
    },
  };
}

test('匯入預熱僅在已安裝時探測一次，不開始安裝，不以失敗結果鎖死本次使用', async () => {
  let probes = 0, installs = 0;
  const server = { status: idle, post() { installs++; }, probe() {
    probes++;
    if (probes === 1) throw Error('temporary disconnection');
    return response({ cudaAvailable: true });
  }};
  const p = panel(server);
  await p.api.warmUpForImport();
  server.status = { ...running, available: true };
  await p.api.warmUpForImport();
  assert.equal(probes, 0);
  server.status = { ...idle, available: true, platform: 'win32' };
  await p.api.warmUpForImport();
  assert.equal(probes, 1);
  await Promise.all([p.api.warmUpForImport(), p.api.warmUpForImport()]);
  await p.api.warmUpForImport();
  assert.equal(probes, 2);
  assert.equal(installs, 0);
  assert.equal(p.toasts.length, 0);
});

test('背景安裝讀精簡狀態，初次載入或主動查詢仍重建伴奏工作佇列', async () => {
  const job = { trackId: 'test-track', jobId: 'job-1', stage: 'queued', progress: 0, queuePosition: 1 };
  const ui = panel({ status: { ...idle, jobs: [job] } });
  await settle();
  await ui.poll();
  const full = '/api/ai-separation/bundle-status';
  assert.deepEqual(ui.statusReads, [full, full + '?includeJobs=0', full + '?includeJobs=0']);
  assert.equal(ui.api.get(job.trackId)?.jobId, job.jobId);
  const status = await ui.api.getBundleStatus();
  assert.equal(ui.statusReads.at(-1), full);
  assert.equal(status.jobs[0].trackId, job.trackId);
});

test('安裝狀態端點只在指定精簡時略過伴奏工作快照', (t) => {
  const jobs = require('../server/services/ai-separation-jobs');
  const bundle = require('../server/services/ai-separation-bundle');
  const router = require('../server/routes/api/separation');
  const { handle } = router.stack.find((layer) => layer.route?.path === '/ai-separation/bundle-status').route.stack[0];
  const jobSnapshot = [{ trackId: 'test-track' }];
  const snapshot = { ...running, diskLow: false, components: { ffmpeg: true } };
  const readJobs = t.mock.method(jobs, 'getActiveJobs', () => jobSnapshot);
  t.mock.method(bundle, 'getStatus', () => snapshot);
  const send = (query) => {
    let body, header;
    const res = { set(...args) { header = args; }, json(value) { body = value; } };
    handle({ query }, res);
    assert.deepEqual(header, ['Cache-Control', 'no-store']);
    return body;
  };
  const before = send({});
  assert.deepEqual(before.jobs, jobSnapshot);
  assert.equal(readJobs.mock.callCount(), 1);
  const status = send({ includeJobs: '0' });
  assert.equal(Object.hasOwn(status, 'jobs'), false);
  assert.deepEqual(status, Object.fromEntries(Object.entries(before).filter(([key]) => key !== 'jobs')));
  assert.equal(readJobs.mock.callCount(), 1);
  assert.deepEqual(send({ includeJobs: '1' }).jobs, jobSnapshot);
  assert.equal(readJobs.mock.callCount(), 2);
});

test('收起安裝視窗後安裝繼續，重整可讀取進度並點開，完成只通知一次', async () => {
  const calls = [];
  let finish;
  const server = {
    status: idle,
    post(url) {
      calls.push(url);
      assert.match(url, /bundle\/download$/);
      server.status = running;
      return new Promise((resolve) => { finish = resolve; });
    },
  };
  const storage = new Map();
  const first = panel(server, storage);
  await settle();
  const waitingFeature = first.api.ensureReady();
  await settle();
  first.confirm.onclick();
  assert.equal(first.background.hidden, false);
  first.background.onclick();
  assert.equal(await waitingFeature, false);
  await first.poll();
  assert.equal(first.modal.hidden, true);
  assert.deepEqual(calls, ['/api/ai-separation/bundle/download']);
  assert.equal(first.notice.hidden, false);
  assert.equal(first.noticeButton.textContent, 'aiInstall.installingPercent 46%');
  assert.equal(first.warning.hidden, false);
  const refreshed = panel(server, storage);
  await settle();
  assert.equal(refreshed.notice.hidden, false);
  assert.equal(await refreshed.api.ensureReady(), false);
  assert.equal(refreshed.modal.hidden, true);
  assert.equal(refreshed.toasts[0][0], 'aiInstall.installingPercent 46%');
  refreshed.noticeButton.onclick();
  await settle();
  assert.equal(refreshed.modal.hidden, false);
  refreshed.modal.onkeydown({ key: 'Escape' });
  assert.equal(refreshed.modal.hidden, true);
  assert.equal(calls.length, 1);
  server.status = { ...idle, available: true, stage: 'done', updatedAt: 2 };
  finish(response({ ok: true }));
  await refreshed.poll();
  assert.equal(refreshed.notice.hidden, true);
  assert.equal(refreshed.toasts.filter((args) => args[1] === 'success').length, 1);
  await refreshed.poll();
  assert.equal(refreshed.toasts.filter((args) => args[1] === 'success').length, 1);
});

test('失敗通知一鍵開啟重試；取消安裝仍需按兩次', async () => {
  let cancellations = 0;
  const server = {
    status: running,
    post(url) {
      assert.match(url, /bundle\/cancel$/);
      cancellations++;
      this.status = { ...idle, stage: 'cancelled', updatedAt: 3 };
      return Promise.resolve(response({ ok: true }));
    },
  };
  const ui = panel(server);
  await settle();
  ui.noticeButton.onclick();
  await settle();
  await ui.cancel.onclick();
  assert.equal(ui.cancel.textContent, 'aiInstall.cancelConfirm');
  assert.equal(cancellations, 0);
  await ui.cancel.onclick();
  assert.equal(cancellations, 1);
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  ui.cancel.onclick();
  server.status = { ...idle, stage: 'done', updatedAt: 4 };
  await ui.poll();
  const incomplete = ui.toasts.at(-1);
  assert.equal(incomplete[0], 'aiInstall.incomplete');
  incomplete[3].run();
  await settle();
  assert.equal(ui.modal.hidden, false);
  assert.equal(ui.confirm.disabled, false);
  assert.equal(ui.confirm.textContent, 'aiInstall.retry');
  server.status = { ...idle, stage: 'error', error: '測試錯誤', updatedAt: 5 };
  await ui.poll();
  assert.equal(ui.toasts.at(-1)[0], 'aiInstall.failed');
  assert.equal(ui.stage.textContent, '測試錯誤');
});

test('已知正在直播才顯示加強警語，斷線或手動場次維持一般提醒', async () => {
  const server = { status: idle };
  const ui = panel(server);
  ui.api.openProgress();
  await settle();
  assert.equal(ui.liveWarning.hidden, true);
  for (const source of ['twitch', 'obs']) {
    ui.sockets.get('state:sync')({ session: { active: true, source } });
    assert.equal(ui.liveWarning.hidden, false);
    assert.equal(ui.confirm.disabled, false);
    ui.sockets.get('setlist:update')({ active: false, source });
    assert.equal(ui.liveWarning.hidden, true);
  }
  ui.sockets.get('setlist:update')({ active: true, source: 'manual' });
  assert.equal(ui.liveWarning.hidden, true);
  ui.sockets.get('setlist:update')({ active: true, source: 'obs' });
  ui.sockets.get('connection-change')(false);
  assert.equal(ui.liveWarning.hidden, true);
});

test('伺服器在同一輪完成 FFmpeg 與 Python，FFmpeg 下載中可獨立回報進度', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-install-background-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  process.env.ELITESAND_DATA_DIR = root;
  process.env.ELITESAND_AI_DATA_DIR = root;
  process.env.ELITESAND_LOGS_DIR = root;
  const bundle = require('../server/services/ai-separation-bundle');
  const ffmpeg = require('../server/services/ffmpeg-provider');
  const toolProbe = require('../server/utils/tool-probe');
  const runtime = require('../server/services/ai-runtime-provider');
  const webgpu = require('../server/services/webgpu-runtime-provider');
  const steps = [];
  let finishFfmpeg;
  let ready = false;
  let pythonReady = false;
  let availableBlocks = 4_000_000;
  t.mock.method(fs, 'statfsSync', () => ({ bavail: availableBlocks, bsize: 4096 }));
  t.mock.method(ffmpeg, 'resolveFfmpegPaths', () => ready ? { ffmpeg: 'stub', ffprobe: 'stub' } : null);
  t.mock.method(toolProbe, 'probeTool', async () => ({ state: ready ? 'ok' : 'missing' }));
  t.mock.method(ffmpeg, 'isAvailable', () => ready);
  t.mock.method(ffmpeg, 'getDownloadStatus', () => ({ active: !ready, percent: 31 }));
  t.mock.method(ffmpeg, 'downloadFfmpeg', () => {
    steps.push('ffmpeg');
    return new Promise((resolve) => { finishFfmpeg = () => { ready = true; resolve(); }; });
  });
  t.mock.method(runtime, 'isAvailable', () => pythonReady);
  t.mock.method(runtime, 'isModelAvailable', () => true);
  t.mock.method(runtime, 'downloadRuntime', async ({ onProgress }) => {
    steps.push('python');
    pythonReady = true;
    onProgress({ stage: 'done' });
    assert.equal(bundle.getStatus().active, true, '單一元件完成時整體安裝仍在進行');
  });
  t.mock.method(runtime, 'installPracticePitchModel', async () => {});
  t.mock.method(require('../server/services/align-runtime-provider'), 'autoInstall', () => {});
  t.mock.method(webgpu, 'isAvailable', () => true);

  fs.mkdirSync(path.join(runtime.RUNTIME_DIR, 'python.download'), { recursive: true });
  fs.writeFileSync(path.join(runtime.RUNTIME_DIR, 'python.download', 'partial'), 'stub');
  fs.mkdirSync(runtime.PYTHON_DIR, { recursive: true });
  fs.writeFileSync(path.join(runtime.PYTHON_DIR, 'partial'), 'stub');
  bundle.getStoragePreflight();
  assert.equal(fs.existsSync(runtime.PYTHON_DIR), false);
  assert.equal(fs.existsSync(path.join(runtime.RUNTIME_DIR, 'python.download')), false);
  const install = bundle.downloadBundle({ installFfmpeg: true });
  const duplicate = bundle.downloadBundle({ installFfmpeg: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(bundle.getStatus().phase, 'ffmpeg');
  assert.equal(bundle.getStatus().overallPercent, 31);
  assert.equal(bundle.isInstalling(), true);
  assert.deepEqual(steps, ['ffmpeg']);
  finishFfmpeg();
  assert.equal((await install).ok, true);
  assert.equal((await duplicate).ok, true);
  assert.deepEqual(steps, ['ffmpeg', 'python']);
  assert.equal(bundle.getStatus().active, false);
  assert.equal(bundle.getStatus().stage, 'done');

  availableBlocks = 500_000;
  ready = false;
  pythonReady = false;
  await assert.rejects(bundle.downloadBundle({ installFfmpeg: true }), { code: 'DISK_FULL' });
  assert.deepEqual(steps, ['ffmpeg', 'python'], '空間不足時連前置下載都不啟動');
});


for (const allowQuit of [true, false]) {
  test(allowQuit ? 'Electron 安裝中選仍要關閉才退出' : 'Electron 閒置時直接結束', async () => {
    const { EventEmitter } = require('node:events');
    const { createElectronShell } = require('../electron/shell');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-ai-install-'));
    const windowEvents = [];
    const handlers = new Map();
    const app = new EventEmitter();
    let window;
    let tray;
    let active = true;
    let exited = 0;
    let quitEvent;
    Object.assign(app, {
      getPath: () => root,
      whenReady: async () => {},
      requestSingleInstanceLock: () => true,
      quit() {
        quitEvent = { prevented: false, preventDefault() { this.prevented = true; } };
        app.emit('before-quit', quitEvent);
        if (!quitEvent.prevented) exited++;
      },
    });
    class Window extends EventEmitter {
      constructor() {
        super();
        window = this;
        this.webContents = {
          on() {},
          setWindowOpenHandler() {},
          send: (...args) => windowEvents.push(args),
        };
      }
      async loadURL() {}
      show() {}
      focus() {}
      hide() {}
    }
    class Tray extends EventEmitter {
      constructor() { super(); tray = this; }
      setContextMenu(menu) { this.menu = menu; }
    }
    const shell = createElectronShell({
      app, BrowserWindow: Window, Tray, Menu: { buildFromTemplate: (menu) => menu },
      utilityProcess: { fork: () => assert.fail('本機服務已在執行') }, shell: {}, clipboard: {},
      ipcMain: { on: (channel, handler) => handlers.set(channel, handler) },
      nativeImage: { createFromPath: () => ({}) },
      processObject: { env: {}, platform: 'darwin' },
      dialog: { showMessageBoxSync: () => assert.fail('不可使用原生關閉對話框') },
      powerSaveBlocker: { start: () => 1, stop() {} },
      probeHealthImpl: async () => ({ state: 'healthy', payload: { status: 'ok' } }),
      checkAiInstallActiveImpl: async () => active,
    });
    try {
      await shell.start();
      const decide = (action) => handlers.get('elitesand:close-decision')({ sender: window.webContents }, action);
      const request = ['elitesand:close-requested', true];
      const close = { prevented: false, preventDefault() { this.prevented = true; } };
      window.emit('close', close);
      await settle();
      assert.equal(close.prevented, true);
      assert.deepEqual(windowEvents.pop(), request);
      decide('cancel');
      assert.equal(exited, 0);

      tray.menu.at(-1).click();
      await settle();
      assert.equal(quitEvent.prevented, true);
      assert.deepEqual(windowEvents.pop(), request);
      decide('cancel');
      assert.equal(exited, 0);

      app.quit();
      await settle();
      assert.deepEqual(windowEvents.pop(), request);
      assert.equal(exited, 0);
      if (allowQuit) {
        decide('quit');
      } else {
        active = false;
        decide('cancel');
        app.quit();
        await settle();
      }
      assert.equal(exited, 1);
      assert.deepEqual(windowEvents, [], '沒有安裝時不顯示 AI 提醒');
    } finally {
      await shell.shutdown();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}

test('面板關閉確認顯示安裝警語，並把兩個選擇送回 Electron', () => {
  const windowEvents = new Map();
  const elements = new Map();
  const decisions = [];
  let incomingRequest;
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, open: false, textContent: id, focus() {},
      showModal() { this.open = true; },
      close() { this.open = false; },
      addEventListener(type, listener) { this[type] = listener; },
    });
    return elements.get(id);
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/electron-shell-chrome.js'), 'utf8'), {
    URLSearchParams,
    document: { getElementById: element },
    Event,
    window: {
      dispatchEvent: (event) => { decisions.push(event.type); },
      location: { search: '' },
      I18n: { t: (key) => key },
      addEventListener: (name, listener) => windowEvents.set(name, listener),
      ElitesandShell: {
        onCloseRequested: (callback) => { incomingRequest = callback; },
        decideClose: (decision) => decisions.push(decision),
      },
    },
  });
  windowEvents.get('DOMContentLoaded')();
  const modal = element('electron-close-modal');
  const warning = element('electron-close-description');
  const cancel = element('electron-close-cancel');
  const quit = element('electron-close-quit');

  incomingRequest(true);
  assert.equal(modal.open, true);
  assert.equal(warning.textContent, 'aiInstall.quitWarning');
  assert.equal(cancel.textContent, 'aiInstall.keepInstalling');
  assert.equal(quit.textContent, 'aiInstall.quitAnyway');
  assert.equal(element('electron-close-to-tray').hidden, true);
  cancel.click();
  assert.equal(modal.open, false);
  incomingRequest('unknown');
  assert.equal(warning.textContent, 'aiInstall.quitUnknown');
  quit.click();
  assert.deepEqual(decisions, ['cancel', 'elitesand:quitting', 'quit']);
  incomingRequest(false);
  assert.equal(warning.textContent, 'electron-close-description');
  assert.equal(element('electron-close-to-tray').hidden, false);
});
