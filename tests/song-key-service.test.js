const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createSongKeyService, ALGORITHM_VERSION } = require('../server/services/song-key-service');
const { SAMPLE_RATE, MAX_SECONDS } = require('../server/services/beat-analysis');

const result = {
  tonicPc: 0, mode: 'major', confidence: 'high',
  alternatives: [{ tonicPc: 0, mode: 'major', score: 0.8 }, { tonicPc: 7, mode: 'major', score: 0.6 },
    { tonicPc: 9, mode: 'minor', score: 0.5 }],
  relativeAmbiguous: false, modulation: false, tuningCents: 0, analyzedSeconds: 5,
};

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function waitFor(predicate) {
  for (let i = 0; i < 1000; i++) {
    const value = predicate();
    if (value) return value;
    await delay(5);
  }
  assert.fail('等待分析工作逾時');
}

function fixture(t, options = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-keys-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const downloadsDir = path.join(dataDir, 'media');
  fs.mkdirSync(downloadsDir);
  const audio = path.join(downloadsDir, 'original.wav');
  fs.writeFileSync(audio, '原曲內容');
  const tracks = new Map([
    ['track', { filename: 'original.wav', instrumentalFile: 'instrumental.wav', vocalsFile: 'vocals.wav' }],
    ['alias', { filename: 'original.wav' }],
  ]);
  const cacheDir = path.join(dataDir, 'song-keys');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(audio)).digest('hex');
  const cacheFile = path.join(cacheDir, `${sha}-v${ALGORITHM_VERSION}.json`);
  const updates = [];
  let decodes = 0;
  let queued = 0;
  const config = {
    dataDir, downloadsDir,
    getTrack: (id) => tracks.get(id),
    getFfmpegPath: () => 'stub',
    runQueued: (job) => { queued++; return job(); },
    decode: () => new Float32Array(2),
    analyze: () => result,
    onUpdate: (update) => updates.push(update),
    ...options,
  };
  const create = () => createSongKeyService({
    ...config,
    decode: (filename, ...args) => { decodes++; return config.decode(filename, ...args); },
  });
  return { service: create(), create, audio, tracks, cacheDir, cacheFile, updates,
    decodes: () => decodes, queued: () => queued };
}

test('同檔去重、依序處理不同檔案、通知使用同檔的曲目', async (t) => {
  const gate = deferred();
  const started = [];
  const f = fixture(t, {
    decode: (filename) => {
      started.push(path.basename(filename));
      return new Float32Array(2);
    },
    analyze: () => gate.promise,
  });
  const other = path.join(path.dirname(f.audio), 'other.wav');
  fs.writeFileSync(other, '第二首');
  f.tracks.set('other', { filename: 'other.wav' });

  assert.deepEqual(f.service.getCached('track'), { status: 'not_analyzed' });
  assert.deepEqual(f.service.ensure('track'), { status: 'queued' });
  assert.deepEqual(f.service.ensure('alias'), { status: 'queued' });
  assert.deepEqual(f.service.ensure('other'), { status: 'queued' });
  try {
    await waitFor(() => started.length);
    assert.deepEqual(started, ['original.wav']);
    assert.deepEqual(f.service.getCached('alias'), { status: 'processing' });
    assert.deepEqual(f.service.getCached('other'), { status: 'queued' });
  } finally {
    gate.resolve(result);
  }
  await waitFor(() => f.updates.length === 3);
  assert.deepEqual(started, ['original.wav', 'other.wav']);
  assert.equal(f.queued(), 2);
  assert.deepEqual(f.updates.map(({ trackId }) => trackId), ['track', 'alias', 'other']);
  assert.deepEqual(f.service.ensure('track'), { status: 'ready', result });
  assert.deepEqual(f.create().getCached('track'), { status: 'ready', result });
  assert.equal(JSON.parse(fs.readFileSync(f.cacheFile, 'utf8')).size, fs.statSync(f.audio).size);
});

test('路徑與 mtime 不同但內容相同的原曲共用快取', async (t) => {
  const f = fixture(t);
  const copy = path.join(path.dirname(f.audio), 'copy.wav');
  fs.copyFileSync(f.audio, copy);
  fs.utimesSync(copy, new Date(0), new Date(0));
  f.tracks.set('copy', { filename: 'copy.wav' });
  f.service.ensure('track');
  f.service.ensure('copy');
  await waitFor(() => f.updates.length === 2);
  assert.equal(f.decodes(), 1);
  assert.deepEqual(f.create().getCached('copy'), { status: 'ready', result });
});

test('壞 JSON、無效結果、舊格式與舊演算法的快取都會重算', async (t) => {
  const f = fixture(t);
  f.service.ensure('track');
  await waitFor(() => f.updates.length === 1);
  const record = JSON.parse(fs.readFileSync(f.cacheFile, 'utf8'));
  const broken = ['{', JSON.stringify({ ...record, result: { ...record.result, tonicPc: 12 } }),
    JSON.stringify({ ...record, schemaVersion: 0 }),
    JSON.stringify({ ...record, algorithmVersion: ALGORITHM_VERSION - 1 })];
  for (const [index, contents] of broken.entries()) {
    fs.writeFileSync(f.cacheFile, contents);
    const service = f.create();
    assert.deepEqual(service.getCached('track'), { status: 'not_analyzed' });
    assert.deepEqual(service.ensure('track'), { status: 'queued' });
    await waitFor(() => f.updates.length === index + 2);
    assert.deepEqual(service.getCached('track'), { status: 'ready', result });
  }
  assert.equal(f.decodes(), 5);
});

test('分析中替換原曲會丟棄結果，下一次可用新內容重算', async (t) => {
  const entered = deferred();
  const gate = deferred();
  const f = fixture(t, { analyze: async () => { entered.resolve(); return gate.promise; } });
  f.service.ensure('track');
  await entered.promise;
  fs.writeFileSync(f.audio + '.replacement', '替換後的來源檔案');
  fs.renameSync(f.audio + '.replacement', f.audio);
  gate.resolve(result);
  await waitFor(() => f.updates.length === 1);
  assert.deepEqual(f.updates[0], { trackId: 'track', status: 'failed', result: null });
  assert.equal(fs.existsSync(f.cacheFile), false);
  assert.deepEqual(f.service.getCached('track'), { status: 'not_analyzed' });
  f.service.ensure('track');
  await waitFor(() => f.updates.length === 2);
  assert.deepEqual(f.service.getCached('track'), { status: 'ready', result });
});

test('FFmpeg 無法啟動時回傳 FFMPEG_MISSING，恢復後可重試', async (t) => {
  let installed = false;
  const f = fixture(t, {
    decode: () => {
      if (!installed) throw Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' });
      return new Float32Array(2);
    },
  });
  f.service.ensure('track');
  await waitFor(() => f.updates.length === 1);
  assert.deepEqual(f.service.getCached('track'), { status: 'failed', code: 'FFMPEG_MISSING' });
  assert.deepEqual(f.updates[0], { trackId: 'track', status: 'failed', result: null, code: 'FFMPEG_MISSING' });
  installed = true;
  assert.deepEqual(f.service.ensure('track'), { status: 'queued' });
  await waitFor(() => f.updates.length === 2);
  assert.deepEqual(f.service.getCached('track'), { status: 'ready', result });
});

test('拒絕無效識別碼、跨目錄路徑與指向媒體目錄外的符號連結', (t) => {
  const f = fixture(t);
  f.tracks.set('traversal', { filename: '../other.wav' });
  const outside = path.join(path.dirname(f.cacheDir), 'other.wav');
  fs.writeFileSync(outside, '外部檔案');
  assert.deepEqual(f.service.ensure('../track'), { status: 'failed', code: 'INVALID_TRACK_ID' });
  assert.deepEqual(f.service.ensure('traversal'), { status: 'failed', code: 'INVALID_AUDIO_PATH' });
  try {
    fs.symlinkSync(outside, path.join(path.dirname(f.audio), 'link.wav'));
  } catch (err) {
    if (err.code === 'EPERM' && process.platform === 'win32') return;
    throw err;
  }
  f.tracks.set('link', { filename: 'link.wav' });
  assert.deepEqual(f.service.ensure('link'), { status: 'failed', code: 'INVALID_AUDIO_PATH' });
  assert.equal(f.queued(), 0);
});

test('解碼超過 20 分鐘即停止，背景播放的失敗只記錄並可查詢', async (t) => {
  const warnings = [];
  let analyses = 0;
  const f = fixture(t, {
    decode: () => ({ length: MAX_SECONDS * SAMPLE_RATE + 1 }),
    analyze: () => { analyses++; return result; },
    log: { warn: (message) => warnings.push(message) },
  });
  f.service.ensure('track', { notifyFailure: false });
  await waitFor(() => warnings.length);
  assert.equal(analyses, 0);
  assert.deepEqual(f.updates, []);
  assert.deepEqual(f.service.getCached('track'), { status: 'failed', code: 'ANALYSIS_FAILED' });
});

function writeProgression(filename, tonic) {
  const chordSamples = SAMPLE_RATE * 2;
  const samples = chordSamples * 4;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  const chords = [[0, 4, 7], [5, 9, 12], [7, 11, 14, 17], [0, 4, 7]];
  chords.forEach((chord, index) => {
    const notes = [36 + (tonic + chord[0]) % 12, ...chord.map((note) => 60 + tonic + note)];
    const phases = notes.map((note) => 2 * Math.PI * 440 * 2 ** ((note - 69) / 12) / SAMPLE_RATE);
    for (let i = 0; i < chordSamples; i++) {
      const sample = phases.reduce((mix, phase, voice) => mix + Math.sin(i * phase) * (voice ? 0.1 : 0.2), 0);
      wav.writeInt16LE(Math.round(sample * 32767), 44 + (index * chordSamples + i) * 2);
    }
  });
  fs.writeFileSync(filename, wav);
}

test('實際 FFmpeg 將合成 WAV 解碼，服務分析出原曲調性', async (t) => {
  const { spawnSync } = require('node:child_process');
  if (spawnSync('ffmpeg', ['-version'], { timeout: 3000 }).status !== 0) return t.skip('需要 PATH 上的 FFmpeg');
  const f = fixture(t, { getFfmpegPath: () => 'ffmpeg', decode: require('../server/services/beat-analysis').decodeMono,
    analyze: require('../server/services/song-key-analysis').analyzeKeyCooperatively });
  writeProgression(f.audio, 0);
  f.service.ensure('track');
  const update = await waitFor(() => f.updates[0]);
  assert.equal(update.status, 'ready');
  assert.deepEqual([update.result.tonicPc, update.result.mode], [0, 'major']);
});

test('HTTP 與 Socket 整合：手動排程、直播載入即分析、播放模式', {
  timeout: 30000,
}, async (t) => {
  const { spawn, spawnSync } = require('node:child_process');
  if (spawnSync('ffmpeg', ['-version'], { timeout: 3000 }).status !== 0) return t.skip('需要 PATH 上的 FFmpeg');
  const { once } = require('node:events');
  const WebSocket = require('ws');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'song-key-server-'));
  const media = path.join(root, 'media');
  fs.mkdirSync(media);
  const tracks = ['manual', 'live', 'player'].map((id, i) => {
    const filename = `${id}.wav`;
    writeProgression(path.join(media, filename), i);
    return { id, filename, title: id };
  });

  const child = spawn(process.execPath, ['-e', `
    const library = require('./server/services/library-store');
    for (const track of JSON.parse(process.env.SONG_KEY_TEST_TRACKS)) library.rememberImport(track);
    const { server } = require('./server/index');
    server.once('listening', () => process.send(server.address().port));
  `], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: '0', ELITESAND_DATA_DIR: path.join(root, 'data'),
      ELITESAND_DOWNLOADS_DIR: media, ELITESAND_LOGS_DIR: path.join(root, 'logs'),
      SONG_KEY_TEST_TRACKS: JSON.stringify(tracks) },
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  const exited = once(child, 'exit');
  let socket;
  t.after(async () => {
    socket?.terminate();
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
    fs.rmSync(root, { recursive: true, force: true });
  });

  const port = await Promise.race([
    once(child, 'message', { signal: t.signal }).then(([value]) => value),
    exited.then(([code]) => { throw new Error(`測試伺服器提前結束 (${code})`); }),
  ]);
  const updates = new Map();
  const setlists = [];
  const acks = new Map();
  let connected = false;
  let packetId = 0;
  socket = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  socket.on('message', (data) => {
    const packet = String(data);
    if (packet === '2') socket.send('3');
    else if (packet.startsWith('0')) socket.send('40{"clientType":"controller"}');
    else if (packet.startsWith('40')) {
      socket.send('42["client:type","controller"]');
      connected = true;
    } else if (packet.startsWith('42')) {
      const [event, payload] = JSON.parse(packet.slice(2));
      if (event === 'song-key:update') updates.set(payload.trackId, payload);
      if (event === 'setlist:update') setlists.push(payload);
    } else if (packet.startsWith('43')) {
      const ack = /^43(\d+)(\[.*)$/.exec(packet);
      if (ack) acks.set(Number(ack[1]), JSON.parse(ack[2])[0]);
    }
  });
  const send = (event, payload, id = '') => socket.send(`42${id}${JSON.stringify([event, payload])}`);
  async function command(event, payload) {
    const id = ++packetId;
    send(event, payload, id);
    const ack = await waitFor(() => acks.get(id));
    assert.equal(ack.ok, true, JSON.stringify(ack));
  }
  const request = (route, method = 'GET') => fetch(`http://127.0.0.1:${port}/api/song-keys/${route}`, {
    method, signal: t.signal,
  });
  const get = async (id) => (await request(id)).json();
  async function expectReady(id, tonic) {
    const update = await waitFor(() => updates.get(id));
    assert.equal(update.status, 'ready');
    assert.deepEqual([update.result.tonicPc, update.result.mode], [tonic, 'major']);
    assert.deepEqual(await get(id), { status: 'ready', result: update.result });
  }

  await waitFor(() => connected);
  assert.equal((await request('%2F')).status, 400);
  assert.deepEqual(await get('manual'), { status: 'not_analyzed' });
  const queued = await request('manual/analyze', 'POST');
  assert.equal(queued.status, 202);
  assert.deepEqual(await queued.json(), { status: 'queued' });
  await expectReady('manual', 0);
  assert.equal((await request('manual/analyze', 'POST')).status, 200);

  // 載入（還沒按播放）就要開始分析：主播開唱前就看得到調。
  send('play:track', { ...tracks[1], autoplay: false });
  await expectReady('live', 1);
  assert.ok(setlists.some(({ current }) => current?.id === 'live' && !Object.hasOwn(current, 'songKey')));
  const originalSetlist = await waitFor(() => setlists.find(({ current }) => current?.id === 'live' && current.songKey?.label === 'Db'));
  assert.deepEqual(originalSetlist.current.songKey, { label: 'Db', original: 'Db', shift: 0, ambiguous: false });
  send('pitch:change', 2);
  const shiftedSetlist = await waitFor(() => setlists.find(({ current }) => current?.id === 'live' && current.songKey?.label === 'Eb'));
  assert.deepEqual(shiftedSetlist.current.songKey, { label: 'Eb', original: 'Db', shift: 2, ambiguous: false });
  send('play:toggle', true);
  await command('player:get', {});
  assert.deepEqual(await get('live'), { status: 'ready', result: updates.get('live').result });

  await command('player:mode:set', { mode: 'player' });
  await command('player:play-now', { item: { key: 'lib:player', title: 'player' } });
  await command('player:start', { key: 'lib:player' });
  await expectReady('player', 2);
});

function queuedSources(t, ids) {
  const order = [];
  const gates = new Map(ids.map(id => [id, deferred()]));
  const f = fixture(t, {
    decode: async filename => {
      const id = path.basename(filename, '.wav');
      order.push(id);
      await gates.get(id).promise;
      return new Float32Array(2);
    },
  });
  for (const id of ids) {
    const filename = id + '.wav';
    fs.writeFileSync(path.join(path.dirname(f.audio), filename), id + ':fixture audio');
    f.tracks.set(id, { filename });
  }
  const expectOrder = async expected => {
    await waitFor(() => order.length >= expected.length);
    assert.deepEqual(order, expected);
  };
  return { ...f, order, finish: id => gates.get(id).resolve(), expectOrder };
}

test('an unstarted live selection can pass automatic work once before yielding to the oldest', async t => {
  const f = queuedSources(t, ['running', 'old-one', 'old-two', 'live-one', 'live-two']);
  let focused = 'live-one';
  const automatic = id => f.service.ensure(id, { notifyFailure: false });
  const live = id => f.service.ensure(id, { notifyFailure: false, stillCurrent: () => focused === id });
  automatic('running');
  await f.expectOrder(['running']);
  automatic('old-one');
  automatic('old-two');
  assert.equal(live('live-one').status, 'queued');
  // A second library record referring to the exact same file joins the existing job.
  f.tracks.set('same-file', f.tracks.get('live-one'));
  assert.equal(automatic('same-file').status, 'queued');
  assert.equal(f.decodes(), 1, 'never start a second analysis before the ongoing one finishes');

  f.finish('running');
  await f.expectOrder(['running', 'live-one']);
  assert.equal(f.service.getCached('old-one').status, 'queued');

  focused = 'live-two';
  live('live-two');
  f.finish('live-one');
  await f.expectOrder(['running', 'live-one', 'old-one']);
  f.finish('old-one');
  await f.expectOrder(['running', 'live-one', 'old-one', 'live-two']);
  f.finish('live-two');
  await f.expectOrder(['running', 'live-one', 'old-one', 'live-two', 'old-two']);
  f.finish('old-two');

  await waitFor(() => f.updates.length === 6);
  assert.equal(f.decodes(), 5);
  assert.deepEqual(f.updates.map(update => update.trackId), [
    'running', 'live-one', 'same-file', 'old-one', 'live-two', 'old-two',
  ]);
  assert.ok(f.updates.every(update => update.status === 'ready' && update.result.tonicPc === result.tonicPc));
});

test('older explicit analysis and departed live selections retain normal FIFO order', async t => {
  for (const scenario of ['explicit', 'departed']) {
    await t.test(scenario, async t => {
      const f = queuedSources(t, ['running', 'background-one', 'barrier', 'live-focus']);
      let focused = true;
      const automatic = id => f.service.ensure(id, { notifyFailure: false });
      automatic('running');
      await f.expectOrder(['running']);
      automatic('background-one');
      automatic('barrier');
      if (scenario === 'explicit') {
        f.tracks.set('different-record', f.tracks.get('barrier'));
        // A higher-importance observer joins an already queued automatic
        // source. The live request must not jump its position in the queue.
        assert.equal(f.service.ensure('different-record').status, 'queued');
      }
      f.service.ensure('live-focus', { notifyFailure: false, stillCurrent: () => focused });
      if (scenario === 'departed') focused = false;
      f.finish('running');
      await f.expectOrder(['running', 'background-one']);
      f.finish('background-one');
      await f.expectOrder(['running', 'background-one', 'barrier']);
      f.finish('barrier');
      await f.expectOrder(['running', 'background-one', 'barrier', 'live-focus']);
      f.finish('live-focus');
      await waitFor(() => f.updates.length === (scenario === 'explicit' ? 5 : 4));
      assert.ok(f.updates.every(update => update.status === 'ready'));
    });
  }
});
