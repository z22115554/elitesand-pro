'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');

const BUSY = 'MEDIA_MIGRATION_LOCAL_AUDIO_UPLOAD';
const RESTART = 'MEDIA_MIGRATION_RESTART_REQUIRED';

function makeWav() {
  const size = 8000 * 2 * 2;
  const bytes = Buffer.alloc(44 + size);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(size, 40);
  for (let i = 44; i < bytes.length; i += 2) bytes.writeInt16LE(i % 40 < 20 ? 3000 : -3000, i);
  return bytes;
}

function sendUpload(port, name, bytes, split = 0, reattachId = '') {
  const boundary = 'fixture-local-audio-upload';
  const field = reattachId ? 'file' : 'files';
  const route = reattachId ? '/api/library/' + reattachId + '/reattach' : '/api/upload';
  const begin = Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + field + '"; filename="' +
    name + '"\r\nContent-Type: audio/wav\r\n\r\n');
  const end = Buffer.from('\r\n--' + boundary + '--\r\n');
  let req;
  const result = new Promise((resolve, reject) => {
    req = http.request({ host: '127.0.0.1', port, method: 'POST', path: route,
      headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary,
        'Content-Length': begin.length + bytes.length + end.length } }, res => {
      const chunks = [];
      res.on('data', data => chunks.push(data));
      res.on('end', () => {
        if (res.statusCode >= 400 && !res.headers['content-type']?.startsWith('application/json')) {
          resolve({ status: res.statusCode });
        } else {
          try { resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks)) }); } catch (error) { reject(error); }
        }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
  });
  // An intentional transport close is handled by the caller after its gate.
  result.catch(() => {});
  req.write(begin);
  if (split) req.write(bytes.subarray(0, split));
  const finish = () => req.end(Buffer.concat([bytes.subarray(split), end]));
  if (!split) finish();
  return { req, result, finish };
}

async function waitFor(check) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const value = check();
    if (value) return value;
    await delay(10);
  }
  throw new Error('Timed out waiting for fixture state');
}

test('local WAV uploads and a deliberate media move never copy partial audio or write to the old folder after success',
  { timeout: 20000 }, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'local-audio-media-move-'));
    const dataDir = path.join(root, 'data');
    const downloads = path.join(root, 'previous', 'Elitesand Pro Media');
    process.env.ELITESAND_DATA_DIR = dataDir;
    process.env.ELITESAND_DOWNLOADS_DIR = downloads;
    process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
    delete process.env.ELITESAND_INSTALL_ROOT;
    const requests = [];
    let finishLookup = null, finishReattach = null, finishDiscard = null, client, io, server;
    t.after(async () => {
      finishLookup?.(null);
      finishReattach?.(-17);
      finishDiscard?.();
      for (const pending of requests) pending.req.destroy();
      client?.disconnect();
      server?.closeAllConnections();
      if (io) await new Promise(done => io.close(done));
      await fs.promises.rm(root, { recursive: true, force: true });
    });

    // No external providers. Pause the first actual route at the existing
    // async lyrics lookup, after metadata and before the library commit.
    const { LyricsEngine } = require('../server/services/lyrics-engine');
    LyricsEngine.search = async (_artist, title) => title === 'held'
      ? new Promise(resolve => { finishLookup = resolve; }) : null;
    const Audio = require('../server/services/audio-processor');
    Audio.measureLoudnessQueued = async file => file.endsWith('-restore-held.wav')
      ? new Promise(resolve => { finishReattach = resolve; }) : -17;
    const express = require('express');
    const { Server } = require('socket.io');
    const { io: connect } = require(path.join(path.dirname(require.resolve('socket.io')), '..', 'client-dist', 'socket.io.js'));
    const library = require('../server/services/library-store');
    const realUnlink = fs.promises.unlink;
    t.mock.method(fs.promises, 'unlink', async file => {
      if (file.endsWith('-restore-mismatch.wav')) await new Promise(resolve => { finishDiscard = resolve; });
      return realUnlink(file);
    });
    const storage = require('../server/services/media-storage');
    const app = express();
    app.use('/api', require('../server/routes/api'));
    server = http.createServer(app);
    io = new Server(server, { serveClient: false, transports: ['websocket'] });
    const ctx = require('../server/state/app-state').createAppState(io);
    // This fixture asserts the actual library store, not unrelated session snapshots.
    ctx.persistState = () => {};
    io.on('connection', socket => {
      socket.clientType = 'controller'; // Normal authenticated local desktop role.
      require('../server/routes/handlers/library')(io, socket, ctx);
      require('../server/routes/handlers/playlist')(io, socket, ctx);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    client = connect('http://127.0.0.1:' + port, { transports:['websocket'], autoConnect:false, reconnection:false });
    const connected = once(client, 'connect');
    client.connect();
    await connected;
    const send = (event, args) => client.timeout(2000).emitWithAck(event, args);
    const move = parentDir => send('library:storage:migrate', { parentDir });
    const next = path.join(root,'next');
    const moved = storage.resolveDestinationMediaDir(next);
    const wav = makeWav();
    fs.mkdirSync(downloads, { recursive: true });
    fs.writeFileSync(path.join(downloads, 'original.wav'), wav);
    const upload = (name, split) => {
      const request = sendUpload(port, name, wav, split);
      requests.push(request);
      return request;
    };
    const file = name => fs.readdirSync(downloads).map(f => path.join(downloads, f))
      .find(f => f.endsWith('-' + name) && fs.statSync(f).size > 0);

    // Real incomplete HTTP body and another upload simultaneously holding the
    // metadata-finalization part of the same API.
    const partial = upload('partial.wav', 8192);
    const partialFile = await waitFor(() => file('partial.wav'));
    assert.equal(fs.statSync(partialFile).size, 8192);
    assert.equal((await move(next)).diagnostic, BUSY);
    assert.equal(fs.existsSync(moved), false);
    assert.equal(storage.readConfig(), null);
    assert.match((await move(path.dirname(downloads))).validationMessage, /already the current media folder/);

    const held = upload('held.wav');
    await waitFor(() => finishLookup);
    partial.req.destroy();
    await assert.rejects(partial.result);
    await waitFor(() => !fs.existsSync(partialFile));
    assert.equal((await move(next)).diagnostic, BUSY, 'aborting one upload must not release the other');

    // That same request may close without stopping import finalization.
    held.req.destroy();
    await assert.rejects(held.result);
    assert.equal((await move(next)).diagnostic, BUSY);
    const liveRow = { id: 'ordinary', filename: 'original.wav', title:'Original' };
    assert.equal((await send('playlist:update', [liveRow])).ok, true);
    ctx.playState.isPlaying = true;
    assert.equal((await move(next)).error, 'stop_playback_first');
    assert.equal((await send('playlist:update', [])).ok, true, 'an explicit live clear is not a media move');
    assert.equal(ctx.playState.playlist.length, 0);
    ctx.playState.isPlaying = false;
    finishLookup(null);
    await waitFor(() => library.getLibrarySummary().some(row => row.title === 'held'));

    // Manual reattach uses the same destination as an ordinary local upload.
    const reattachId = 'restore-existing';
    const mismatchId = 'restore-other-length';
    const local = (id, duration) => ({ id, title: id, duration, filename: id + '-missing.wav', source: 'local' });
    library.rememberImport(local(reattachId, 2));
    library.rememberImport(local(mismatchId, 9));
    const reattach = (name, { id = reattachId, split = 0 } = {}) => {
      const pending = sendUpload(port, name, wav, split, id);
      requests.push(pending);
      return pending;
    };

    const partialRestore = reattach('restore-abort.wav', { split: 8192 });
    const partialRestoreFile = await waitFor(() => file('restore-abort.wav'));
    assert.equal(fs.statSync(partialRestoreFile).size, 8192);
    assert.equal((await move(next)).diagnostic, BUSY);
    assert.equal(fs.existsSync(moved), false);

    const pendingMismatch = reattach('restore-mismatch.wav', { id: mismatchId });
    await waitFor(() => finishDiscard);
    partialRestore.req.destroy();
    await assert.rejects(partialRestore.result);
    await waitFor(() => !fs.existsSync(partialRestoreFile));
    assert.equal((await move(next)).diagnostic, BUSY, 'a failed confirmation still owns its file until cleanup');
    finishDiscard();
    const mismatch = await pendingMismatch.result;
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.body.code, 'DURATION_MISMATCH');
    assert.equal(file('restore-mismatch.wav'), undefined);
    assert.equal(library.peekEntry(mismatchId).filename, mismatchId + '-missing.wav');

    const heldRestore = reattach('restore-held.wav');
    await waitFor(() => finishReattach);
    assert.equal(fs.statSync(file('restore-held.wav')).size, wav.length);
    assert.equal((await move(next)).diagnostic, BUSY);
    heldRestore.req.destroy();
    await assert.rejects(heldRestore.result);
    assert.equal((await move(next)).diagnostic, BUSY, 'closing the reply must not release the reattach still committing');
    finishReattach(-17);
    await waitFor(() => library.peekEntry(reattachId).filename.endsWith('-restore-held.wav'));
    assert.deepEqual(fs.readFileSync(file('restore-held.wav')), wav);

    // A move that copies successfully but cannot write config must not leave
    // the restart guard wedged. All files here are disposable synthetic data.
    const impossibleConfig = path.join(dataDir, 'media-storage.json.tmp');
    fs.mkdirSync(impossibleConfig, { recursive: true });
    const failed = await move(path.join(root, 'failed-move'));
    assert.equal(failed.diagnostic, 'MEDIA_MIGRATION_SETTINGS');
    assert.equal(storage.readConfig(), null);
    fs.rmdirSync(impossibleConfig);
    const imported = await upload('complete.wav').result;
    assert.equal(imported.status, 200);
    assert.equal(imported.body.tracks[0].loudnessLufs, -17);
    const names = fs.readdirSync(downloads).filter(name => name.endsWith('.wav')).sort();
    assert.equal(names.length, 4);
    assert.equal(names.some(name => name.endsWith('-partial.wav')), false);

    // The storage commit must gate old-folder uploads even if the desktop does
    // not get an ACK and therefore has not yet initiated its existing restart.
    client.emit('library:storage:migrate', {parentDir: next});
    await waitFor(() => storage.readConfig()?.mediaDir === moved);
    client.disconnect();
    assert.equal((await upload('too-late.wav').result).body.code, RESTART);
    const lateReattach = await reattach('restore-too-late.wav', { id: mismatchId }).result;
    assert.equal(lateReattach.status, 409);
    assert.equal(lateReattach.body.code, RESTART);
    assert.equal(library.peekEntry(mismatchId).filename, mismatchId + '-missing.wav');
    assert.equal(fs.readdirSync(downloads).length, 0);
    assert.deepEqual(fs.readdirSync(moved).filter(name => name.endsWith('.wav')).sort(), names);
    for (const name of names) assert.deepEqual(fs.readFileSync(path.join(moved, name)), wav);
    library.saveNow();
    const entries = JSON.parse(fs.readFileSync(path.join(dataDir,'library.json'))).entries;
    assert.equal(Object.keys(entries).length, 4);
    assert.ok(entries[reattachId].filename.endsWith('-restore-held.wav'));
  });
