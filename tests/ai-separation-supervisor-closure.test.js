'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { safeRemove } = require('../server/utils/safe-remove');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const python = process.env.ELITESAND_TEST_PYTHON || process.env.ELITESAND_AI_PYTHON || 'python3';
const canRunPython = spawnSync(python, ['--version'], { timeout: 3000 }).status === 0;
const pythonSidecar = `
import json, os, shutil, sys, time

def send(req, key, value, **extra):
    print(json.dumps({"id": req["id"], key: value, **extra}), flush=True)

for line in sys.stdin:
    req = json.loads(line)
    if req["method"] == "probe":
        send(req, "result", {"cudaAvailable": False})
        continue
    if req["method"] != "separate":
        continue
    source = req["params"]["inputPath"]
    stem = os.path.basename(source)
    send(req, "event", "progress", stage="model-running", progress=30)
    if stem in ("interrupt.wav", "late.wav", "retiring.wav", "replacement.wav"):
        flag = source + ".trigger"
        deadline = time.monotonic() + 8
        while not os.path.exists(flag) and time.monotonic() < deadline:
            time.sleep(.005)
        if stem in ("interrupt.wav", "retiring.wav"):
            # A process may stop in the middle of a line, without a protocol error event.
            sys.stdout.write('{"id":')
            sys.stdout.flush()
            os._exit(23)
        if stem == "late.wav":
            update = json.loads(sys.stdin.readline())
            assert update["method"] == "cancel"
            send(update, "result", {"cancelled": True})
            # A legitimate old worker's terminal/status event can still be buffered.
            send(req, "error", {"code": "CANCELLED"})
            continue
    if stem == "normal-error.wav":
        send(req, "error", {"code": "INPUT_UNREADABLE", "message": "fixture decode error"})
        continue
    out = source + ".vocals.wav"
    shutil.copyfile(source, out)
    send(req, "result", {"vocal": out})
    if stem == "complete-and-close.wav":
        sys.exit(0)
`;

async function waitUntil(check, label) {
  for (let n = 0; n < 450; n++) {
    const value = check();
    if (value) return value;
    await delay(10);
  }
  throw new Error(label);
}

function tinyWav(file) {
  const wav = Buffer.alloc(44 + 16000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(16000, 40);
  fs.writeFileSync(file, wav);
}

test('a Python supervisor exit fails only its active accompaniment and releases two queued tracks', { skip: !canRunPython, timeout: 15000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ai-closure-'));
  const env = {
    ELITESAND_DATA_DIR: path.join(root, 'data'),
    ELITESAND_DOWNLOADS_DIR: path.join(root, 'downloads'),
    ELITESAND_AI_DIR: path.join(root, 'ai'),
    ELITESAND_LOGS_DIR: path.join(root, 'logs'),
    ELITESAND_AI_SCRIPT_DIR: path.join(root, 'sidecar'),
  };
  const originalEnv = {};
  for (const [key, value] of Object.entries(env)) {
    fs.mkdirSync(value, { recursive: true });
    originalEnv[key] = process.env[key];
    process.env[key] = value;
  }
  fs.writeFileSync(path.join(env.ELITESAND_AI_SCRIPT_DIR, 'supervisor.py'), pythonSidecar);
  // Application paths are resolved only after putting this process inside its throwaway profile.
  const express = require('express');
  const { Server } = require('socket.io');
  const { AISeparationSupervisor, supervisor } = require('../server/services/ai-separation');
  const jobs = require('../server/services/ai-separation-jobs');
  const webgpu = require('../server/services/webgpu-runtime-provider');
  const bundle = require('../server/services/ai-separation-bundle');
  const reports = require('../server/services/usage-telemetry');
  const library = require('../server/services/library-store');
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  let view;
  t.after(async () => {
    view?.close();
    if (supervisor.isRunning()) {
      // Release the fixture worker so stopping this process never leaves a synthetic child behind.
      for (const key of ['interrupt','late']) fs.closeSync(fs.openSync(path.join(env.ELITESAND_DOWNLOADS_DIR, key + '.wav.trigger'), 'a'));
      await supervisor.stop();
    }
    await io.close();
    library.saveNow();
    jobs._resetForTests();
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    safeRemove(root);
  });
  supervisor.pythonExecutable = python;
  // No installed model, provider, external telemetry or actual GPU is necessary to exercise the true process transport.
  t.mock.method(webgpu, 'isAvailable', () => false);
  t.mock.method(bundle, 'isAvailable', () => true);
  t.mock.method(bundle, 'getStatus', () => ({ available: true }));
  t.mock.method(reports, 'recordAiSeparation', () => {});
  const keys = ['interrupt', 'pending-one', 'pending', 'complete-and-close', 'normal-error', 'late', 'after-cancel'];
  const playlist = keys.map((key) => {
    const filename = key + '.wav';
    tinyWav(path.join(env.ELITESAND_DOWNLOADS_DIR, filename));
    library.rememberImport({ id: key, title: 'Fixture ' + key, filename, source: 'local', duration: 1 });
    assert.equal(library.peekEntry(key).id, key);
    return { id: key, filename, separationStatus: 'none' };
  });
  const playState = { playlist, currentTrack: { ...playlist[0] } };
  jobs.wireDependencies({ io, playState, updateLibraryMeta: library.updateMeta, persistState() {}, broadcastState() {} });
  app.use('/api', require('../server/routes/api/separation'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  view = new WebSocket(url.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
  const events = [];
  let connected = false;
  view.addEventListener('message', ({ data }) => {
    if (data.startsWith('0')) view.send('40');
    else if (data === '2') view.send('3');
    else if (data.startsWith('40')) connected = true;
    else if (data.startsWith('42')) {
      const [event, payload] = JSON.parse(data.slice(2));
      if (event === 'separation:progress') events.push(payload);
    }
  });
  await waitUntil(() => connected, 'local Socket.IO progress subscription');
  const hit = async (resource, method = 'GET') => {
    const res = await fetch(url + '/api/' + resource, { method, signal: AbortSignal.timeout(4000) });
    return { status: res.status, body: await res.json() };
  };
  const make = (key) => hit('library/' + key + '/separate', 'POST');
  const saw = (key, stage) => events.find((e) => e.trackId === key && e.stage === stage);
  const trigger = (key) => fs.writeFileSync(path.join(env.ELITESAND_DOWNLOADS_DIR, key + '.wav.trigger'), '');
  const ends = (key) => events.filter((e) => e.trackId === key && ['done', 'cancelled', 'error'].includes(e.stage));
  const statuses = () => playlist.map((item) => item.separationStatus);
  const active = async () => (await hit('ai-separation/bundle-status')).body.jobs;

  assert.equal((await make('interrupt')).status, 200);
  await waitUntil(() => saw('interrupt', 'model-running'), 'the accepted first job entered Python');
  assert.equal((await make('pending-one')).body.queued, true);
  assert.equal((await make('pending')).body.queued, true);
  assert.deepEqual((await active()).map((job) => job.trackId), keys.slice(0, 3));
  const oldChild = supervisor.proc;
  const oldDrain = once(oldChild, 'close');
  trigger('interrupt');
  assert.deepEqual(await oldDrain, [23, null]);
  // The existing exact-main leaves all three processing forever after the child is gone.
  const terminal = await waitUntil(() => saw('pending', 'done'), 'queued track never reached a terminal event')
    .catch(async () => assert.fail(JSON.stringify({ afterChildClose: await active(), statuses: statuses().slice(0, 3), terminals: events.filter((e) => ['done', 'error'].includes(e.stage)) })));
  assert.equal(terminal.stage, 'done');
  assert.deepEqual(statuses().slice(0, 3), ['failed', 'done', 'done']);
  assert.equal(playState.currentTrack.separationStatus, 'failed');
  assert.equal(library.peekEntry('interrupt').separationStatus, 'failed');
  assert.equal(library.peekEntry('pending-one').separationStatus, 'done');
  assert.equal(library.peekEntry('pending').separationStatus, 'done');
  assert.deepEqual(ends('interrupt').map((e) => [e.error, e.errorMessage]), [['ENGINE_INTERRUPTED', null]]);
  assert.deepEqual(ends('pending-one').map((e) => e.stage), ['done']);
  assert.deepEqual(await active(), []);

  // The last fully written result wins on a normal child exit.
  const completeDrain = once(supervisor.proc, 'close');
  assert.equal((await make('complete-and-close')).status, 200);
  assert.deepEqual(await completeDrain, [0, null]);
  await waitUntil(() => saw('complete-and-close', 'done'), 'last complete result is published before close');
  assert.deepEqual(ends('complete-and-close').map((e) => e.stage), ['done']);
  assert.equal(library.peekEntry('complete-and-close').separationStatus, 'done');
  assert.equal(fs.existsSync(path.join(env.ELITESAND_DOWNLOADS_DIR, 'complete-and-close.wav.vocals.wav')), true);
  assert.deepEqual(await active(), []);

  assert.equal((await make('normal-error')).status, 200);
  await waitUntil(() => saw('normal-error', 'error'), 'one normal explicit worker error');
  assert.deepEqual(ends('normal-error').map((e) => e.error), ['INPUT_UNREADABLE']);
  assert.equal((await make('late')).status, 200);
  await waitUntil(() => saw('late', 'model-running'), 'another normal worker');
  assert.equal((await make('after-cancel')).body.queued, true);
  const cancelling = hit('library/late/separate/cancel', 'POST');
  await waitUntil(() => saw('late', 'cancelled'), 'legitimate cancel won before stale worker error');
  trigger('late');
  assert.deepEqual((await cancelling).body, { ok: true, state: 'active' });
  await waitUntil(() => saw('after-cancel', 'done'), 'next accompaniment after cancellation');
  assert.deepEqual(ends('late').map((e) => e.stage), ['cancelled']);
  assert.deepEqual(ends('after-cancel').map((e) => e.stage), ['done']);
  assert.deepEqual(await active(), []);

  // Verify the asynchronous spawn-error path with a non-existent synthetic executable.
  const missing = new AISeparationSupervisor(path.join(root, 'not-a-python-executable'));
  const transportErrors = [];
  missing.emitter.on('error', (e) => transportErrors.push(e));
  const spawnErrorId = missing.separate({});
  await new Promise((resolve) => missing.proc.once('close', resolve));
  await waitUntil(() => transportErrors.length === 1, 'failed child spawn still terminates its job');
  assert.deepEqual(transportErrors, [{ id: spawnErrorId, error: { code: 'ENGINE_UNAVAILABLE' } }]);

  // An old close, including an incomplete buffered line, cannot consume requests on a new child.
  const engine = new AISeparationSupervisor(python);
  const observed = [];
  for (const kind of ['progress', 'error', 'result']) engine.emitter.on(kind, (e) => observed.push([kind, e.id]));
  const sample = (key) => {
    const file = path.join(env.ELITESAND_DOWNLOADS_DIR, key + '.wav');
    tinyWav(file);
    return { inputPath: file };
  };
  try {
    const retired = engine.separate(sample('retiring'));
    await waitUntil(() => observed.some(([kind, id]) => kind === 'progress' && id === retired), 'old child has work');
    const oldProc = engine.proc;
    const oldStopping = engine.stop();
    const replacement = engine.separate(sample('replacement'));
    const replacementProc = engine.proc;
    assert.notEqual(replacementProc, oldProc);
    await waitUntil(() => observed.some(([kind, id]) => kind === 'progress' && id === replacement), 'new child has its own work');
    trigger('retiring');
    await oldStopping;
    await waitUntil(() => observed.some(([kind, id]) => kind === 'error' && id === retired), 'old child retired');
    assert.equal(engine.proc, replacementProc);
    assert.deepEqual(observed.filter(([, id]) => id === replacement), [['progress', replacement]]);
    trigger('replacement');
    await waitUntil(() => observed.some(([kind, id]) => kind === 'result' && id === replacement), 'new request succeeds');
    assert.deepEqual(observed.filter(([, id]) => id === replacement), [['progress', replacement], ['result', replacement]]);
  } finally {
    trigger('retiring');
    trigger('replacement');
    await engine.stop();
  }
});

test('transport interruption is shown as retryable in all five application locales', () => {
  const vm = require('node:vm');
  const i18n = require('../public/js/i18n');
  const file = path.join(__dirname, '../public/js/ai-separation-client.js');
  const context = {
    window: { I18n: i18n, addEventListener() {} },
    document: { getElementById() { return null; } },
    SocketClient: { on() {} },
    fetch: async () => ({ ok: true, json: async () => ({ jobs: [] }) }),
    AbortSignal,
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
  const api = context.window.AiSeparation;
  const names = {
    'zh-TW': '伴奏製作中斷，請重試',
    en: 'Instrumental creation was interrupted. Try again.',
    ja: '伴奏の作成が中断されました。もう一度お試しください。',
    ko: '반주 제작이 중단됐습니다. 다시 시도하세요.',
    'zh-CN': '伴奏制作中断，请重试',
  };
  const initial = i18n.current();
  try {
    for (const [locale, message] of Object.entries(names)) {
      i18n.setLocale(locale, { persist: false, updateQuery: false });
      const label = (error) => api.label(api.ingest({ trackId: 'fixture', stage: 'error', error }));
      assert.equal(label('ENGINE_INTERRUPTED'), message);
      assert.equal(label('ENGINE_UNAVAILABLE'), i18n.t('aiJob.engineUnavailable'));
      assert.equal(label('INPUT_UNREADABLE'), i18n.t('aiJob.error'));
    }
  } finally { i18n.setLocale(initial, { persist: false, updateQuery: false }); }
});
