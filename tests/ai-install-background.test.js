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
  const warnings = [];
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
    console: { warn: (...args) => warnings.push(args) },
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
      if (url === '/api/ai-separation/audio-tools' && server.audioTools) return response(server.audioTools);
      throw new Error(url);
    },
    PinAuth: { fetchWithPin: (url, options) => server.post(url, options) },
    AbortSignal, CustomEvent: class {},
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  return {
    api: window.AiSeparation, toasts, warnings, sockets, statusReads,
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



function deferredInstallValue() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function createBundleWithSharedWebgpu() {
  const bundleSource = fs.readFileSync(path.join(__dirname, '../server/services/ai-separation-bundle.js'), 'utf8');
  const providerSource = fs.readFileSync(path.join(__dirname, '../server/services/webgpu-runtime-provider.js'), 'utf8');
  const begin = providerSource.indexOf('async function downloadModel(');
  const end = providerSource.indexOf('  downloadInFlight = (async', begin);
  assert.ok(begin >= 0 && end > begin);
  const joined = deferredInstallValue(), independent = deferredInstallValue();
  const forbid = () => { throw new Error('unexpected real provider work'); };
  // Use the provider's actual return-the-existing-owner path. Its independent
  // operation is inert and not governed by this bundle's AbortSignal.
  const join = vm.runInNewContext(providerSource.slice(begin, end) + "\nthrow Error('expected existing owner');\n}\ndownloadModel", {
    downloadInFlight: independent.promise, fetchToFile: forbid, inspectDiskSpace: forbid,
  });
  let coreModel = false, savedWebgpu = false, bundleSignal = null, toolsReady = true;
  const followUps = [];
  const noop = () => {};
  const dependencies = {
    '../utils/primary-model-error': { describePrimaryModelError: noop },
    '../utils/webgpu-model-error': { webgpuModelDiagnostic: () => ({ reason: 'fixture backup model unavailable' }) },
    './ai-runtime-provider': {
      isAvailable: () => true, isModelAvailable: () => coreModel, cleanInterruptedRuntime: noop,
      macSupport: () => ({ supported: true }),
      async downloadPrimaryModel() { coreModel = true; },
      async installPracticePitchModel() { followUps.push('first'); },
    },
    './align-runtime-provider': { autoInstall() { followUps.push('second'); } },
    './webgpu-runtime-provider': {
      isAvailable: () => savedWebgpu,
      downloadModel(args) {
        bundleSignal = args.abortSignal;
        joined.resolve();
        return join(args);
      },
    },
    '../utils/logger': { createLogger: () => ({ warn: noop, info: noop }) },
    './disk-space': { inspectDiskSpace: () => ({ known: false }) },
    '../utils/app-paths': { aiDataDir: 'fixture', assertAiStorageWritable: noop },
    './ffmpeg-provider': { resolveFfmpegPaths: () => ({ ffmpeg: 'fixture', ffprobe: 'fixture', source: 'config' }) },
    '../utils/tool-probe': { probeTool: async () => ({ state: toolsReady ? 'ok' : 'error' }) },
    './mac-beta-diagnostics': {},
  };
  const mod = { exports: {} };
  vm.runInNewContext(bundleSource, {
    module: mod, AbortController, process: { platform: 'win32', arch: 'x64' },
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), name);
      return dependencies[name];
    },
  });
  return {
    bundle: mod.exports, joined: joined.promise, independent: independent.promise, followUps,
    bundleSignal: () => bundleSignal,
    availableWebgpu: () => savedWebgpu,
    makeCoreUnavailable() { coreModel = false; },
    setToolsReady(value) { toolsReady = value; },
    succeed() { savedWebgpu = true; independent.resolve({ ok: true }); },
    fail() { independent.reject(Object.assign(new Error('fixture shared failure'), { code: 'FIXTURE' })); },
  };
}

test('an explicitly cancelled bundle stays cancelled when shared WebGPU work succeeds or fails', async () => {
  for (const succeeds of [true, false]) {
    const f = createBundleWithSharedWebgpu();
    const outcome = f.bundle.downloadBundle().then(result => ({ result }), error => ({ error }));
    await f.joined;
    assert.equal(f.bundle.getStatus().phase, 'webgpu-model');
    assert.equal(f.bundle.cancelBundle().ok, true);
    assert.equal(f.bundleSignal().aborted, true);
    assert.equal(f.bundle.getStatus().cancelling, true);
    assert.deepEqual(f.followUps, []);
    if (succeeds) {
      f.succeed();
      assert.equal((await f.independent).ok, true);
    } else {
      f.fail();
      await assert.rejects(f.independent, { code: 'FIXTURE' });
    }
    assert.equal((await outcome).error?.code, 'CANCELLED');
    await settle();
    assert.equal(f.availableWebgpu(), succeeds);
    assert.equal(f.bundle.getStatus().available, true, 'already-installed core is retained');
    assert.equal(f.bundle.getStatus().stage, 'cancelled');
    assert.deepEqual(f.followUps, []);
    assert.equal(f.bundle.cancelBundle().reason, 'not-running');
    assert.equal((await f.bundle.downloadBundle()).alreadyAvailable, true);
    assert.equal(f.bundle.getStatus().stage, 'cancelled', 'readiness reuse does not rewrite the cancelled install history');
    assert.deepEqual(f.followUps, [], 'fresh explicit readiness reuse does not reinstall anything');
  }
});

test('shared WebGPU normal success or optional failure still ends the uncancelled bundle normally', async () => {
  for (const succeeds of [true, false]) {
    const f = createBundleWithSharedWebgpu();
    const outcome = f.bundle.downloadBundle();
    await f.joined;
    if (succeeds) f.succeed(); else f.fail();
    assert.equal((await outcome).ok, true);
    await settle();
    const status = f.bundle.getStatus();
    assert.equal(status.stage, 'done');
    assert.equal(status.webgpuUnavailable, succeeds ? null : 'fixture backup model unavailable');
    assert.deepEqual(f.followUps, ['first', 'second']);
    assert.equal(f.bundle.cancelBundle().reason, 'not-running');
    assert.equal(f.bundle.getStatus().stage, 'done');
  }
});

const bundleDownload = '/api/ai-separation/bundle/download';
const bundleCancel = '/api/ai-separation/bundle/cancel';

function bundlePostFixture(f) {
  const source = fs.readFileSync(path.join(__dirname, '../server/routes/api/separation.js'), 'utf8');
  const begin = source.indexOf("router.post('/ai-separation/bundle/download'");
  const end = source.indexOf('\n// 只讀進度', begin);
  assert.ok(begin >= 0 && end > begin);
  const handlers = new Map(), calls = [];
  let holdNext = null;
  const noop = () => {};
  const requirePin = () => { throw Error('fixture does not run middleware'); };
  vm.runInNewContext(source.slice(begin, end), {
    router: { post(path, pin, handler) { assert.equal(pin, requirePin); handlers.set('/api' + path, handler); } },
    requirePin,
    aiSeparationBundle: f.bundle,
    macBetaDiagnostics: { milestone: noop, classifySeparationInstallError: noop },
    describePrimaryModelError: () => null,
    log: { error: noop },
    process: { platform: 'win32' },
  });
  return {
    get status() { return f.bundle.getStatus(); },
    get audioTools() { return { ready: true }; },
    calls,
    holdNextDownloadReply() {
      assert.equal(holdNext, null);
      const seen = deferredInstallValue(), released = deferredInstallValue();
      holdNext = { seen, released };
      return { seen: seen.promise, release: released.resolve };
    },
    async post(url) {
      assert.ok(handlers.has(url), url);
      calls.push(url);
      const hold = url === bundleDownload ? holdNext : null;
      if (hold) holdNext = null;
      let code = 200, value;
      const res = { status(status) { code = status; return this; }, json(body) { value = body; } };
      await handlers.get(url)({}, res);
      if (hold) { hold.seen.resolve(value); await hold.released.promise; }
      return response(value, code < 400);
    },
  };
}

async function cancelledWaitingPanel() {
  const f = createBundleWithSharedWebgpu();
  const server = bundlePostFixture(f);
  const ui = panel(server);
  await settle();
  let result;
  const original = ui.api.ensureReady().then(value => { result = value; return value; });
  await settle();
  ui.confirm.onclick();
  await f.joined;
  await settle();
  await ui.poll();
  assert.equal(ui.modal.hidden, false);
  await ui.cancel.onclick();
  assert.equal(ui.cancel.textContent, 'aiInstall.cancelConfirm');
  await ui.cancel.onclick();
  assert.equal(server.calls.filter(url => url === bundleCancel).length, 1);
  f.succeed();
  await settle();
  assert.equal(f.bundle.getStatus().stage, 'cancelled');
  assert.equal(f.bundle.getStatus().available, true);
  assert.equal(result, undefined);
  assert.equal(ui.modal.hidden, false);
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  assert.equal(ui.confirm.disabled, false);
  assert.equal(ui.confirm.textContent, 'aiInstall.retry');
  return { f, server, ui, original, result: () => result };
}

test('the same cancelled modal waits for its own successful explicit Retry with already-ready core', async () => {
  const { f, server, ui, original, result } = await cancelledWaitingPanel();
  const reply = server.holdNextDownloadReply();
  ui.confirm.onclick();
  try {
    const body = await reply.seen;
    assert.equal(body.ok, true);
    assert.equal(body.alreadyAvailable, true);
    await ui.poll();
    assert.equal(result(), undefined);
    assert.equal(ui.modal.hidden, false);
    assert.equal(ui.confirm.disabled, true);
  } finally {
    reply.release();
  }
  await settle();
  assert.equal(result(), true, 'only this modal\'s own successful Retry releases its wait');
  assert.equal(await original, true);
  assert.equal(ui.modal.hidden, true);
  assert.equal(f.bundle.getStatus().stage, 'cancelled');
  assert.deepEqual(server.calls, [bundleDownload, bundleCancel, bundleDownload]);
  assert.deepEqual(f.followUps, []);
});

test('another panel’s ready check or later finished install cannot auto-resume a cancelled waiter', async () => {
  const { f, server, ui, original, result } = await cancelledWaitingPanel();
  assert.equal((await (await server.post(bundleDownload)).json()).alreadyAvailable, true);
  await ui.poll();
  assert.equal(result(), undefined);
  assert.equal(ui.modal.hidden, false);
  // Simulate another legitimate install after the core becomes unavailable.
  f.makeCoreUnavailable();
  assert.equal((await (await server.post(bundleDownload)).json()).ok, true);
  assert.equal(f.bundle.getStatus().stage, 'done');
  await ui.poll();
  assert.equal(result(), undefined);
  assert.equal(ui.modal.hidden, false);
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  await ui.cancel.onclick();
  assert.equal(await original, false);
  assert.equal(await ui.api.ensureReady(), true, 'a fresh separate action can use the currently ready core');
  assert.deepEqual(server.calls, [bundleDownload, bundleCancel, bundleDownload, bundleDownload]);
});

test('same-modal Retry failure does not resume a cancelled waiter; a later successful Retry does', async () => {
  const { f, ui, server, result } = await cancelledWaitingPanel();
  f.setToolsReady(false);
  ui.confirm.onclick();
  await settle();
  assert.equal(f.bundle.getStatus().errorCode, 'FFMPEG_CONFIG_UNAVAILABLE');
  assert.equal(ui.modal.hidden, false);
  assert.equal(ui.confirm.disabled, false);
  assert.equal(ui.confirm.textContent, 'aiInstall.retry');
  assert.equal(result(), undefined);
  f.setToolsReady(true);
  ui.confirm.onclick();
  await settle();
  assert.equal(result(), true);
  assert.equal(ui.modal.hidden, true);
  assert.equal(f.bundle.getStatus().stage, 'idle', 'normal ready retry still resets a prior audio-tool error');
  assert.deepEqual(server.calls, [bundleDownload, bundleCancel, bundleDownload, bundleDownload]);
  assert.deepEqual(f.followUps, []);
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
  assert.match(warning.textContent, /^確認關閉會停止本機服務/);
  assert.equal(element('electron-close-to-tray').hidden, false);
});

test('explicit cancel with an unconfirmed POST cannot resume the waiting action when the download finishes', async () => {
  for (const failure of ['network', 'timeout', 'rejected']) {
    let resolveDownload, finishCancel, rejectCancel;
    const calls = [];
    const server = {
      status: idle,
      post(url, options) {
        calls.push(url);
        if (url.endsWith('/cancel')) {
          if (failure === 'timeout') assert.equal(typeof options?.signal?.aborted, 'boolean');
          return new Promise((resolve, reject) => { finishCancel = resolve; rejectCancel = reject; });
        }
        if (server.status.available) return Promise.resolve(response({ ok: true, alreadyAvailable: true }));
        server.status = running;
        return new Promise(resolve => { resolveDownload = resolve; });
      },
    };
    const ui = panel(server);
    await settle();
    let result;
    const waitingFeature = ui.api.ensureReady().then(value => { result = value; });
    await settle();
    ui.confirm.onclick();
    await ui.poll();
    await ui.cancel.onclick(); // arm
    const stopping = ui.cancel.onclick(); // user explicitly confirms
    assert.equal(ui.cancel.disabled, true);
    server.status = { ...idle, available: true, stage: 'done', updatedAt: 2 };
    resolveDownload(response({ ok: true }));
    await settle();
    await ui.poll();
    assert.notEqual(ui.stage.textContent, 'aiInstall.cancelled', 'awaiting a cancellation reply is not confirmation');
    if (failure === 'network') rejectCancel(new Error('offline fixture'));
    else if (failure === 'timeout') rejectCancel(new DOMException('test deadline', 'TimeoutError'));
    else finishCancel(response({ ok: false }, false));
    await stopping; await settle();
    assert.equal(result, undefined, failure + ': do not automatically start the feature the user asked to stop');
    assert.equal(ui.modal.hidden, false);
    assert.equal(ui.confirm.disabled, false);
    assert.equal(ui.confirm.textContent, 'aiInstall.continue');
    assert.match(ui.stage.textContent, /aiInstall\.cancelCompleted/);
    assert.equal(ui.warnings.filter(args => String(args[0]).includes('AI_INSTALL_CANCEL_COMPLETED_INSTEAD')).length, 1);
    await ui.poll();
    assert.equal(result, undefined, 'a late or repeated ready snapshot cannot resume this waiter');
    ui.confirm.onclick(); // only a deliberate retry resumes the original feature
    await waitingFeature;
    assert.equal(result, true);
    assert.equal(ui.modal.hidden, true);
    assert.deepEqual(calls, ['/api/ai-separation/bundle/download', '/api/ai-separation/bundle/cancel', '/api/ai-separation/bundle/download']);
  }
});

test('an unconfirmed cancellation while install remains active permits another explicit cancellation, then uses known terminal status', async () => {
  let cancelCalls = 0;
  const server = {
    status: running,
    post(url) {
      assert.match(url, /bundle\/cancel$/);
      if (++cancelCalls === 1) return Promise.reject(new Error('offline fixture'));
      this.status = { ...idle, stage: 'cancelled', updatedAt: 3 };
      return Promise.resolve(response({ ok: true }));
    },
  };
  const ui = panel(server);
  await settle();
  const original = ui.api.openProgress();
  await settle();
  await ui.cancel.onclick();
  await ui.cancel.onclick();
  assert.ok(!ui.cancel.disabled);
  assert.match(ui.stage.textContent, /aiInstall\.cancelUnconfirmed/);
  assert.equal(ui.warnings.length, 1);
  await ui.cancel.onclick();
  await ui.cancel.onclick();
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  assert.equal(ui.confirm.disabled, false);
  await ui.cancel.onclick();
  assert.equal(await original, false);
  assert.equal(cancelCalls, 2);
});

test('status confirms a cancellation even if its response was lost; no false unconfirmed notice', async () => {
  const server = {
    status: running,
    post() {
      this.status = { ...idle, stage: 'cancelled', updatedAt: 3 };
      return Promise.reject(new Error('lost response fixture'));
    },
  };
  const ui = panel(server);
  await settle();
  const original = ui.api.openProgress();
  await settle();
  await ui.cancel.onclick();
  await ui.cancel.onclick();
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  assert.equal(ui.warnings.length, 0);
  await ui.cancel.onclick();
  assert.equal(await original, false);
});

test('AI install unconfirmed cancellation message is present in all six locale catalogs', () => {
  const i18n = require('../public/js/i18n');
  for (const key of ['aiInstall.cancelUnconfirmed', 'aiInstall.cancelAwaiting', 'aiInstall.cancelCompleted']) {
    const messages = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].map(locale => {
      const message = i18n.catalogs[locale][key];
      assert.equal(typeof message, 'string', locale);
      assert.ok(message.length > 20 && !message.includes(key), locale);
      if (key === 'aiInstall.cancelCompleted') {
        const label = i18n.catalogs[locale]['aiInstall.continue'];
        assert.ok(label && message.includes(label), locale);
        assert.notEqual(label, i18n.catalogs[locale]['aiInstall.retry'], locale);
      }
      return message;
    });
    assert.equal(new Set(messages).size, 6);
  }
});

test('accepted cancel or observed cancelling is not cleanup completion when the shared install actually completes', async () => {
  for (const reply of ['accepted', 'lost']) {
    let finish, resolveCancel, rejectCancel;
    const server = {
      status: idle, audioTools: { ready: true },
      post(url) {
        if (url.endsWith('/cancel')) return new Promise((r, j) => { resolveCancel = r; rejectCancel = j; });
        this.status = running;
        return new Promise(r => { finish = r; });
      },
    };
    const ui = panel(server); await settle();
    let result;
    const original = ui.api.ensureReady().then(v => { result = v; return v; });
    await settle();
    ui.confirm.onclick(); await ui.poll();
    await ui.cancel.onclick();
    const pending = ui.cancel.onclick();
    if (reply === 'accepted') {
      resolveCancel(response({ ok: true }));
      await pending;
      assert.match(ui.stage.textContent, /aiInstall\.cancelAwaiting/);
    } else {
      server.status = { ...running, cancelling: true, updatedAt: 2 };
      await ui.poll();
      rejectCancel(Error('lost response fixture'));
      await pending;
      assert.equal(ui.stage.textContent, 'aiInstall.cancellingStage');
    }
    server.status = { ...idle, available: true, stage: 'done', updatedAt: 27, cancelling: true };
    finish(response({ ok: true }));
    await settle(); await ui.poll();
    assert.equal(ui.stage.textContent, 'aiInstall.cancelCompleted', reply);
    assert.equal(ui.confirm.textContent, 'aiInstall.continue', reply);
    assert.equal(ui.cancel.textContent, 'common.cancel');
    assert.equal(result, undefined);
    assert.equal(ui.confirm.disabled, false);
    await ui.cancel.onclick();
    assert.equal(await original, false);
    assert.equal(await ui.api.ensureReady(), true);
  }
});

test('late unknown cancellation belongs only to the old closed modal, not a new modal or another ensureReady', async () => {
  let finish, rejectCancel;
  const server = {
    status: idle, audioTools: { ready: true },
    post(url) {
      if (url.endsWith('/cancel')) return new Promise((_, j) => { rejectCancel = j; });
      this.status = running;
      return new Promise(r => { finish = r; });
    },
  };
  const ui = panel(server); await settle();
  const original = ui.api.ensureReady(); await settle();
  ui.confirm.onclick(); await ui.poll();
  await ui.cancel.onclick();
  const pending = ui.cancel.onclick();
  assert.equal(await ui.api.ensureReady(), false);
  ui.background.onclick();
  assert.equal(await original, false);
  const reopened = ui.api.openProgress(); await settle();
  assert.equal(ui.modal.hidden, false);
  rejectCancel(new Error('offline fixture'));
  await pending;
  assert.equal(ui.warnings.length, 0);
  server.status = { ...idle, available: true, stage: 'done', updatedAt: 27 };
  finish(response({ ok: true }));
  await settle(); await ui.poll();
  assert.equal(await reopened, true);
  assert.equal(await ui.api.ensureReady(), true);
});

test('a late success from an explicit Retry cannot ignore a newer explicit cancellation', async () => {
  let finishRetry;
  let downloads = 0, cancellations = 0;
  const server = {
    status: running,
    post(url) {
      if (url.endsWith('/cancel')) {
        if (++cancellations === 1) {
          this.status = { ...idle, stage: 'cancelled', updatedAt: 3 };
          return Promise.resolve(response({ ok: true }));
        }
        return Promise.reject(Error('offline fixture'));
      }
      downloads++;
      this.status = { ...running, updatedAt: 4 };
      return new Promise(r => { finishRetry = r; });
    },
  };
  const ui = panel(server); await settle();
  let result;
  const original = ui.api.openProgress().then(v => { result = v; return v; });
  await settle();
  await ui.cancel.onclick(); await ui.cancel.onclick();
  assert.equal(ui.stage.textContent, 'aiInstall.cancelled');
  ui.confirm.onclick();
  await ui.poll();
  await ui.cancel.onclick(); await ui.cancel.onclick();
  server.status = { ...idle, stage: 'done', available: true, updatedAt: 5 };
  finishRetry(response({ ok: true }));
  await settle(); await ui.poll();
  assert.equal(ui.stage.textContent, 'aiInstall.cancelCompleted');
  assert.equal(result, undefined);
  assert.equal(ui.confirm.disabled, false);
  assert.equal(downloads, 1);
  assert.equal(cancellations, 2);
  await ui.cancel.onclick();
  assert.equal(await original, false);
});
