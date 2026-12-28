'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'server', 'services', name), 'utf8');
const supervisorSource = source('ai-separation.js');
const jobSource = source('ai-separation-jobs.js');
const noop = () => {};

async function flushWire() {
  for (let turn = 0; turn < 12; turn += 1) await Promise.resolve();
}

function fixture({ cudaAvailable = false, busyRetryable = true, platform = 'linux' } = {}) {
  const tracks = new Map(['a', 'b', 'c'].map(id => [id, { id, filename: id + '.wav', duration: 90 }]));
  const packets = [], delivered = [], started = [], progress = [], telemetry = [], timers = new Map();
  let pythonWorker = null;
  let timerSeq = 0;
  let busyRequests = 0;

  // The production JS sends NDJSON through this pipe. Model only the production
  // Python supervisor's single admission slot, where cancel ACK precedes drain.
  const proc = {
    exitCode: null, killed: false,
    stdin: {
      write(line) {
        const message = JSON.parse(line);
        packets.push(message);
        Promise.resolve().then(() => {
          switch (message.method) {
            case 'prepare':
              reply({ id: message.id, result: { prepared: !message.params.release } });
              break;
            case 'probe':
              reply({ id: message.id, result: { cudaAvailable } });
              break;
            case 'cancel':
              reply({ id: message.id, result: { cancelled: pythonWorker?.id === message.params.jobId } });
              break;
            case 'separate':
              if (pythonWorker) {
                busyRequests += 1;
                reply({ id: message.id, error: { code: 'BUSY', retryable: busyRetryable } });
              } else {
                pythonWorker = message;
                started.push(message);
              }
              break;
            default:
              throw new Error('Unexpected supervisor command: ' + message.method);
          }
        });
      },
    },
  };
  const channel = { proc, stdoutBuffer: '' };
  function reply(packet) {
    delivered.push(packet);
    supervisor._onStdoutData(channel, JSON.stringify(packet) + '\n');
  }
  const dep = {
    child_process: { spawn: () => { throw new Error('fixture must not start an OS process'); } },
    fs: {}, path, events: { EventEmitter },
    '../utils/logger': { createLogger: () => ({ info: noop, warn: noop, error: noop }) },
    '../utils/app-paths': { projectRoot: '/fixture' },
    './ffmpeg-provider': { withFfmpegOnPath: env => env },
    './ai-runtime-provider': { PYTHON_EXE: 'fixture-python' },
    './webgpu-separation-jobs': { events: new EventEmitter() },
    './webgpu-runtime-provider': { isAvailable: () => false },
    './library-store': {
      getLibrary: () => [...tracks.values()],
      getLibrarySummary: () => [...tracks.values()],
      peekEntry: id => tracks.get(id),
    },
    './usage-telemetry': { recordAiSeparation: payload => telemetry.push(payload) },
    './webgpu-audio-admission': { inspectWebgpuAudio: async () => ({ ok: false }), readAudioSeconds: async () => 90 },
    '../utils/socket-broadcast': { emitToControlClients: noop },
    './mac-beta-diagnostics': { milestone: noop, collecting: () => false },
    './separation-timing': { formatSeparationTiming: () => null },
  };
  function load(text) {
    const module = { exports: {} };
    const setTimeout = (fn, ms) => {
      const timer = { id: ++timerSeq, fn, ms, unref: noop };
      timers.set(timer.id, timer);
      return timer;
    };
    const clearTimeout = timer => timers.delete(timer?.id);
    new Function('module', 'require', 'process', 'setTimeout', 'clearTimeout', text)(
      module, name => {
        assert.ok(Object.hasOwn(dep, name), name);
        return dep[name];
      }, { env: {}, platform }, setTimeout, clearTimeout);
    return module.exports;
  }
  const { supervisor } = load(supervisorSource);
  supervisor.proc = proc;
  dep['./ai-separation'] = { supervisor };
  const jobs = load(jobSource);
  jobs.wireDependencies({
    io: { emit(event, payload) { if (event === 'separation:progress') progress.push(payload); } },
    playState: { playlist: [...tracks.values()] },
    persistState: noop, broadcastState: noop,
    updateLibraryMeta: (id, patch) => Object.assign(tracks.get(id), patch),
  });

  return {
    tracks, jobs, packets, delivered, started, progress, telemetry,
    busyCount: () => busyRequests,
    deliverAgain: reply,
    pendingDelays: () => [...timers.values()].map(timer => timer.ms),
    async start(id) {
      const result = await jobs.startJobForTrack(id, { inputPath: '/fixture/' + id + '.wav', sourceFilename: id + '.wav' });
      await flushWire();
      return result;
    },
    async finish(error) {
      const worker = pythonWorker;
      assert.ok(worker, 'one worker must be admitted');
      pythonWorker = null; // Real supervisor frees the slot before forwarding terminal messages.
      if (error) reply({ id: worker.id, error });
      else reply({ id: worker.id, result: { vocal: worker.params.sourceFilename + '.vocals.wav' } });
      await flushWire();
    },
    async tick(delay = 500) {
      const timer = [...timers.values()].find(timer => timer.ms === delay);
      assert.ok(timer, 'expected admission retry timer ' + delay);
      timers.delete(timer.id);
      timer.fn();
      await flushWire();
    },
    errors: id => progress.filter(row => row.trackId === id && row.stage === 'error').map(row => row.error),
  };
}

test('CPU queue survives a retryable supervisor admission refusal after cancelling the previous song', async () => {
  const f = fixture();
  await f.start('a');
  await f.start('b');
  await f.start('c');
  const bId = f.jobs.getActiveJobs().find(row => row.trackId === 'b').jobId;
  const cancelled = f.jobs.cancelJobForTrack('a');
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state, 'active');
  await flushWire();
  assert.equal(f.busyCount(), 1);
  assert.equal(f.tracks.get('a').separationStatus, 'none');
  assert.equal(f.tracks.get('b').separationStatus, 'processing');
  assert.deepEqual(f.errors('b'), []);
  assert.deepEqual(f.started.map(p => p.params.sourceFilename), ['a.wav']);
  assert.equal(f.jobs.getActiveJobs()[0].jobId, bId);
  assert.equal(f.telemetry.length, 0);
  const refused = f.delivered.find(packet => packet.error?.code === 'BUSY');
  f.deliverAgain(refused); // Duplicate old attempt packet cannot schedule a second retry.
  await flushWire();
  assert.deepEqual(f.pendingDelays(), [500]);
  await f.finish({ code: 'CANCELLED', retryable: false }); // The prior attempt drains later.
  await f.tick();
  assert.deepEqual(f.started.map(p => p.params.sourceFilename), ['a.wav', 'b.wav']);
  await f.finish();
  assert.equal(f.tracks.get('b').separationStatus, 'done');
  assert.ok(f.progress.some(row => row.jobId === bId && row.stage === 'done'));
  assert.deepEqual(f.started.map(p => p.params.sourceFilename), ['a.wav', 'b.wav', 'c.wav']);
  assert.deepEqual(f.telemetry.map(row => row.ok), [true]);
  f.deliverAgain(refused);
  assert.equal(f.jobs.getActiveJobs()[0].trackId, 'c');
  assert.deepEqual(f.pendingDelays(), []);
  await f.finish();
});

test('persistent CPU BUSY exhausts the original ten delayed retries, only then fails', async () => {
  const f = fixture();
  await f.start('a');
  await f.start('b');
  f.jobs.cancelJobForTrack('a');
  await flushWire();
  for (let retry = 0; retry < 10; retry += 1) {
    assert.equal(f.tracks.get('b').separationStatus, 'processing');
    assert.deepEqual(f.pendingDelays(), [500]);
    await f.tick();
  }
  assert.equal(f.busyCount(), 11); // first refusal + ten retryable admissions, no additional retry
  assert.equal(f.tracks.get('b').separationStatus, 'failed');
  assert.equal(f.started.length, 1);
  assert.deepEqual(f.errors('b'), ['BUSY']);
  assert.deepEqual(f.pendingDelays(), []);
  assert.deepEqual(f.telemetry.map(row => row.ok), [false]);
  await f.finish({ code: 'CANCELLED' });
});

test('cancel during CPU admission wait clears that retry without cancelling a refused worker', async () => {
  const f = fixture();
  await f.start('a');
  await f.start('b');
  f.jobs.cancelJobForTrack('a');
  await flushWire();
  const cancelled = f.jobs.cancelJobForTrack('b');
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state, 'active');
  assert.deepEqual(f.pendingDelays(), []);
  assert.deepEqual(f.packets.filter(p => p.method === 'cancel').map(p => p.params.jobId), [f.started[0].id]);
  await f.finish({ code: 'CANCELLED', retryable: false });
  await f.start('c');
  assert.deepEqual(f.started.map(p => p.params.sourceFilename), ['a.wav', 'c.wav']);
  assert.equal(f.tracks.get('b').separationStatus, 'none');
  assert.deepEqual(f.errors('b'), []);
  await f.finish();
});

test('nonretryable BUSY, real worker errors, and CUDA retry cadence are unchanged', async () => {
  const nonretryable = fixture({ busyRetryable: false });
  await nonretryable.start('a');
  await nonretryable.start('b');
  nonretryable.jobs.cancelJobForTrack('a');
  await flushWire();
  assert.deepEqual(nonretryable.errors('b'), ['BUSY']);
  assert.deepEqual(nonretryable.pendingDelays(), []);
  await nonretryable.finish({ code: 'CANCELLED' });

  const unreadable = fixture();
  await unreadable.start('a');
  await unreadable.finish({ code: 'INPUT_UNREADABLE', retryable: true });
  assert.deepEqual(unreadable.errors('a'), ['INPUT_UNREADABLE']);
  assert.deepEqual(unreadable.pendingDelays(), []);
  assert.equal(unreadable.started.length, 1);

  const cuda = fixture({ cudaAvailable: true });
  await cuda.start('a');
  await cuda.start('b');
  cuda.jobs.cancelJobForTrack('a');
  await flushWire();
  assert.deepEqual(cuda.pendingDelays(), [5000]);
  await cuda.finish({ code: 'CANCELLED' });
  await cuda.tick(5000);
  assert.deepEqual(cuda.started.map(p => p.params.forceCpu), [false, false]);
  await cuda.finish();
});

test('only a pending Windows GPU job can request one import near completion and release it on dequeue', async () => {
  for (const platform of ['win32', 'linux', 'darwin']) {
    for (const cudaAvailable of [true, false]) {
      const f = fixture({ platform, cudaAvailable });
      await f.start('a');
      const { id } = f.started[0];
      const notify = (progress, stage = 'inference') => f.deliverAgain({ id, event: 'progress', stage, progress });
      const hints = () => f.packets.filter(q => q.method === 'prepare').map(q => q.params);
      notify(0);
      notify(0.5);
      await f.start('b');
      await f.start('c');
      notify(0.8, 'load');
      notify(0.1);
      assert.deepEqual(hints(), []);
      notify(0.9);
      notify(1);
      await flushWire();
      const expected = platform === 'win32' && cudaAvailable ? [{ afterJob: id, release: false }] : [];
      assert.deepEqual(hints(), expected);
      assert.equal(f.jobs.cancelJobForTrack('b').state, 'queued');
      assert.deepEqual(hints(), expected);
      assert.equal(f.jobs.cancelJobForTrack('c').state, 'queued');
      await flushWire();
      if (expected.length) expected.push({ afterJob: id, release: true });
      assert.deepEqual(hints(), expected);
      await f.finish();
      assert.equal(f.started.length, 1);
      assert.equal(f.jobs.getActiveJobs().length, 0);
    }
  }
});
