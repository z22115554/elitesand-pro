'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-section-source-'));
const dataDir = process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
const downloads = process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
fs.mkdirSync(downloads, { recursive: true });

const route = require('../server/routes/api/audio-restore');
const audioRestore = require('../server/services/audio-restore');
const library = require('../server/services/library-store');
const jobs = require('../server/services/section-analysis-jobs');
const { supervisor } = require('../server/services/section-analysis');
const runtime = require('../server/services/section-runtime-provider');
const AudioProcessor = require('../server/services/audio-processor');
process.once('exit', () => fs.rmSync(root, { recursive: true, force: true }));

const before = [{ start: 1, end: 5, label: 'verse' }];
function wav(duration, hz = 330) {
  const rate = 8000, samples = rate * duration;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * hz * i / rate)), 44 + i * 2);
  return bytes;
}

function seed(id, preset = null) {
  const track = { id, entryId: `row-${id}`, title: id, artist: 'Synthetic', filename: `${id}-original.wav`,
    source: 'local', duration: 10, lyrics: '[00:01.00]測試', sectionsStatus: preset ? 'done' : 'none', sections: preset };
  fs.writeFileSync(path.join(downloads, track.filename), wav(10));
  library.rememberImport(track);
  return track;
}

async function kit(t, tracks) {
  jobs._resetForTests();
  supervisor.emitter.removeAllListeners();
  t.after(() => jobs._resetForTests());
  const requests = [], cancels = [], events = [];
  t.mock.method(runtime, 'isAvailable', () => true);
  t.mock.method(runtime, 'verifyWeights', async () => true);
  t.mock.method(supervisor, 'probe', async () => ({ cudaAvailable: true }));
  t.mock.method(supervisor, 'analyze', ({ inputPath }) => {
    const id = `worker-${requests.length + 1}`;
    requests.push({ id, inputPath });
    return id;
  });
  t.mock.method(supervisor, 'cancel', async (id) => { cancels.push(id); return { cancelled: true }; });
  // Section inference is a worker double; reattach still reads real multipart WAV metadata.
  t.mock.method(AudioProcessor, 'measureLoudnessQueued', async () => -20);
  const playState = { playlist: tracks.map((track) => ({ ...track })), currentTrack: { ...tracks[0] } };
  const io = {
    emit: (event, detail) => { if (event === 'sections:progress') events.push(detail); },
    to: () => ({ emit() {} }), sockets: { sockets: new Map() },
  };
  const deps = { playState, io, persistState() {}, broadcastState() {}, updateLibraryMeta: library.updateMeta };
  audioRestore.wireDependencies(deps);
  jobs.wireDependencies(deps);
  let port;
  const app = express();
  app.use('/api', route);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  await once(server, 'listening');
  port = server.address().port;
  return {
    requests, cancels, events, playState,
    start: (track) => jobs.startJobForTrack(track.id, { inputPath: path.join(downloads, track.filename) }),
    finish: (attempt, seconds) => supervisor.emitter.emit('result', { id: attempt, result: { sections: [{ start: 0, end: seconds, label: 'intro' }] } }),
    moveAside(track) { fs.renameSync(path.join(downloads, track.filename), path.join(root, track.filename)); },
    async reattach(track, duration, confirmed = false) {
      const form = new FormData();
      form.append('file', new Blob([wav(duration, 510)], { type: 'audio/wav' }), 'replacement.wav');
      if (confirmed) form.append('confirmDurationMismatch', '1');
      const res = await fetch(`http://127.0.0.1:${port}/api/library/${track.id}/reattach`, { method: 'POST', body: form });
      return { status: res.status, value: await res.json() };
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('after confirmed audio reattach, a late active result cannot write points from the old WAV', async (t) => {
  const track = seed('repair-active', before);
  const k = await kit(t, [track]);
  await k.start(track);
  const active = k.requests[0];
  k.moveAside(track);

  assert.equal((await k.reattach(track, 4)).value.code, 'DURATION_MISMATCH');
  assert.equal(library.peekEntry(track.id).sectionsStatus, 'processing');
  assert.equal(jobs.isGpuBusy(), true);
  assert.deepEqual(k.cancels, []);

  const { status, value } = await k.reattach(track, 4, true);
  assert.equal(status, 200);
  assert.equal(value.restore.durationMismatch, true);
  assert.notEqual(value.restore.filename, track.filename);
  await flush();
  assert.deepEqual(k.cancels, [active.id]);
  assert.equal(jobs.isGpuBusy(), true, 'wait for the old worker terminal event, even after its user-facing cancel');
  k.finish(active.id, 9);
  await flush();
  assert.equal(jobs.isGpuBusy(), false);
  assert.equal(k.events.filter((event) => event.stage === 'done').length, 0);
  assert.equal(k.playState.currentTrack.sectionsStatus, 'none');
  assert.equal(k.playState.currentTrack.sections, null);
  library.saveNow();
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'library.json'), 'utf8')).entries[track.id];
  assert.equal(saved.duration, 4);
  assert.equal(saved.sectionsStatus, 'none');
  assert.equal(saved.sections, null);

  await k.start(library.peekEntry(track.id));
  assert.ok(k.requests[1].inputPath.endsWith(value.restore.filename));
  k.finish(k.requests[1].id, 3);
  assert.deepEqual(library.peekEntry(track.id).sections, [{ start: 0, end: 3, label: 'intro' }]);
});

test('confirmed restore removes only the displaced queued input and keeps old same-duration results', async (t) => {
  const neighbor = seed('repair-queue-busy');
  const old = seed('repair-queue', before);
  const another = seed('repair-queue-after');
  const k = await kit(t, [neighbor, old, another]);
  await k.start(neighbor);
  assert.equal(await k.start(old), null);
  assert.equal(await k.start(another), null);
  k.moveAside(old);

  const restored = await k.reattach(old, 10);
  assert.equal(restored.status, 200);
  assert.equal(restored.value.restore.durationMismatch, false);
  assert.equal(restored.value.restore.sections, 'kept');
  assert.equal(library.peekEntry(old.id).sectionsStatus, 'done');
  assert.deepEqual(library.peekEntry(old.id).sections, before);
  assert.deepEqual(k.cancels, [], 'a queued job does not send a worker cancellation');
  assert.ok(jobs.getActiveJobs().every((work) => work.trackId !== old.id));

  k.finish(k.requests[0].id, 4);
  await flush();
  await flush();
  assert.equal(k.requests.length, 2);
  assert.equal(k.requests[1].inputPath, path.join(downloads, another.filename));
  k.finish(k.requests[1].id, 4);
  assert.equal(library.peekEntry(another.id).sectionsStatus, 'done');
});

test('an existing audio file is not replaced and its in-flight analysis is not cancelled', async (t) => {
  const track = seed('repair-existing');
  const k = await kit(t, [track]);
  await k.start(track);
  assert.equal((await k.reattach(track, 4, true)).value.code, 'AUDIO_NOT_MISSING');
  assert.deepEqual(k.cancels, []);
  assert.equal(jobs.getActiveJobs().length, 1);
  k.finish(k.requests[0].id, 9);
  assert.equal(library.peekEntry(track.id).filename, track.filename);
  assert.equal(library.peekEntry(track.id).sectionsStatus, 'done');
});

test('retiring the old input never cancels a queued job for a different input of the same song', async (t) => {
  const track = seed('repair-same-id');
  const k = await kit(t, [track]);
  await k.start(track);
  const next = { ...track, filename: 'already-queued-new.wav' };
  fs.writeFileSync(path.join(downloads, next.filename), wav(7, 750));
  await k.start(next);
  assert.equal(jobs.getActiveJobs().length, 2);
  assert.equal(jobs.retireReplacedInput(track.id, path.join(downloads, track.filename)), false,
    'the existing newer analysis owns the status');
  await flush();
  assert.deepEqual(k.cancels, [k.requests[0].id]);
  assert.ok(k.events.every((event) => event.stage !== 'cancelled'));
  k.finish(k.requests[0].id, 9);
  await flush();
  await flush();
  assert.equal(k.requests[1].inputPath, path.join(downloads, next.filename));
  k.finish(k.requests[1].id, 3);
  assert.deepEqual(library.peekEntry(track.id).sections, [{ start: 0, end: 3, label: 'intro' }]);
});
