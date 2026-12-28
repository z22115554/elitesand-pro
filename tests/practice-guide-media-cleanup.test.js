'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { promisify } = require('node:util');

function latch() {
  let release;
  const ready = new Promise((resolve) => { release = resolve; });
  return { ready, release };
}

async function exercise(profile) {
  const media = path.join(profile, 'media');
  fs.mkdirSync(media);
  const express = require('express');
  const { Server } = require('socket.io');
  const { io: connect } = require(path.resolve(path.dirname(require.resolve('socket.io')), '../client-dist/socket.io.js'));
  const library = require('../server/services/library-store');
  const { createPracticeGuideService } = require('../server/services/practice-guide-service');
  const { createPracticeRouter } = require('../server/routes/practice');
  const registerLibraryHandlers = require('../server/routes/handlers/library');

  const main = (id) => id + '.mp3';
  const vocal = (id) => id + '-vocal.wav';
  const backing = (id) => id + '-backing.wav';
  const stillThere = (name) => fs.existsSync(path.join(media, name));
  // The cancellation below happens before decoding; the exact guide service
  // checks these ordinary local files during preflight, but spawns no process.
  function record(id, stems = false) {
    const source = { id, title: id, filename: main(id), url: 'https://www.youtube.com/watch?v=Fixture001a' };
    if (stems) Object.assign(source, { vocalsFile: vocal(id), instrumentalFile: backing(id), separationStatus: 'done' });
    for (const filename of [source.filename, source.vocalsFile, source.instrumentalFile].filter(Boolean)) {
      fs.writeFileSync(path.join(media, filename), Buffer.from('synthetic fingerprint input'));
    }
    library.rememberImport(source);
  }
  record('active', true); record('queued', true); record('unrelated');

  let activeReads = 0;
  const arrived = latch(), resume = latch();
  const service = createPracticeGuideService({
    getLyrics: async (id) => {
      if (id === 'active' && ++activeReads === 2) {
        arrived.release(); await resume.ready;
      }
      return { lines: [], offsetMs: 0 };
    },
    spawn() { assert.fail('the fixture cancels before any decoder starts'); },
  });
  const app = express();
  app.use(express.json());
  app.use('/api/practice', createPracticeRouter({ service }));
  const server = http.createServer(app);
  const io = new Server(server);
  io.on('connection', (socket) => {
    socket.clientType = 'controller';
    registerLibraryHandlers(io, socket, { playState: { playlist: [], currentTrack: null }, persistState() {} },
      { getPracticeCleanupClaims: service.getCleanupClaims });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const socket = connect(base, { transports: ['websocket'], reconnection: false, forceNew: true });
  const ack = (event, data = null) => socket.timeout(3000).emitWithAck(event, data);
  async function request(id, action = '') {
    const response = await fetch(base + '/api/practice/guides/' + id + action, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ algorithm: 'yin' }),
    });
    const payload = await response.json();
    assert.equal(payload.ok, true, JSON.stringify(payload));
    return payload;
  }
  try {
    await once(socket, 'connect');
    const preview = await ack('library:cleanupAudioPreview');
    assert.equal(preview.deleted, 7);
    const active = await request('active');
    assert.equal(active.status, 'processing');
    await arrived.ready;
    assert.equal((await request('queued')).status, 'queued');
    assert.equal(Object.hasOwn(active.job, 'vocalsFileForCleanup'), false);
    assert.equal(Object.hasOwn(active.job, 'vocalsFile'), false);

    const result = await ack('library:cleanupAudio', { previewId: preview.previewId });
    assert.equal(result.deleted, 3);
    assert.ok(['active', 'queued'].every((id) => stillThere(vocal(id)) && stillThere(backing(id)) && !stillThere(main(id))));
    assert.equal(stillThere(main('unrelated')), false);

    assert.equal((await request('queued', '/cancel')).cancelled, true);
    assert.equal((await request('active', '/cancel')).cancelled, true);
    assert.equal((await ack('library:cleanupAudioPreview')).deleted, 2, 'the queued cancellation does not protect unused files');

    const activeCancelled = new Promise((resolve) => {
      service.events.on('progress', (job) => { if (job.trackId === 'active' && job.status === 'cancelled') resolve(); });
    });
    resume.release();
    await activeCancelled;
    assert.equal((await ack('library:cleanupAudioPreview')).deleted, 4, 'both pairs are eligible after the workers finish');
  } finally {
    resume.release();
    service.dispose();
    socket.disconnect();
    await new Promise((resolve) => io.close(resolve));
  }
}

if (process.argv[2] === '--isolated-fixture') {
  exercise(process.argv[3]).catch((error) => { console.error(error); process.exitCode = 1; });
} else {
  test('media cleanup rechecks real practice work before using a confirmed preview', async (t) => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-media-cleanup-'));
    t.after(() => fs.rmSync(profile, { recursive: true, force: true }));
    await promisify(execFile)(process.execPath, [__filename, '--isolated-fixture', profile], {
      env: { ...process.env, ELITESAND_DATA_DIR: path.join(profile, 'data'), ELITESAND_DOWNLOADS_DIR: path.join(profile, 'media'),
        ELITESAND_LOGS_DIR: path.join(profile, 'logs'), ELITESAND_AI_DATA_DIR: path.join(profile, 'ai') },
      timeout: 16000, windowsHide: true,
    });
  });
}
