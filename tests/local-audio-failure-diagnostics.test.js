'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { mapConcurrent } = require('../server/utils/map-concurrent');
const { sanitizeTrack } = require('../server/utils/track-schema');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const codes = ['LOCAL_AUDIO_READ_FAILED', 'LOCAL_AUDIO_PROCESS_FAILED', 'LOCAL_AUDIO_LIBRARY_ADD_FAILED'];
const hidden = '/never-return/synthetic-internal-details';

function uploadFixture(t, names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-audio-failure-code-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = names.map((name) => {
    const filename = path.join(dir, name + '.wav');
    fs.writeFileSync(filename, 'synthetic audio');
    return { path: filename, originalname: name + '.wav' };
  });
  const data = new Map();
  const logs = [];
  const source = read('server/routes/api.js');
  const start = source.indexOf("router.post('/upload',");
  const end = source.indexOf('\n// ─── YouTube 連結處理', start);
  const route = source.slice(start, end).match(/async \(req, res\) => ([\s\S]*)\);\s*$/);
  assert.ok(route);
  const log = new Proxy({}, { get: () => (...args) => logs.push(args.map(String).join(' ')) });
  const ctx = {
    Buffer, path, mapConcurrent, sanitizeTrack, log, downloadsDir: dir,
    fs: { promises: fs.promises, writeFileSync(filename, bytes) {
      fs.writeFileSync(filename, bytes);
      if (path.basename(filename).startsWith('cover-')) throw new Error(hidden);
    } },
    parseMusicFile: async (filename) => {
      if (path.basename(filename).startsWith('read-')) throw new Error(hidden);
      return { common: { picture: [{ format: 'image/png', data: Buffer.from('fake picture') }] }, format: {} };
    },
    AudioProcessor: { parseVideoTitle: (title) => ({ title }), measureLoudnessQueued: async () => null },
    LyricsEngine: { search: async () => null },
    libraryStore: {
      rememberImport(track) {
        if (track.id === 'library-bad') throw new Error(hidden);
        data.set(track.id, track);
        if (track.id === 'registered') throw new Error(hidden);
      },
      peekEntry: (id) => data.get(id),
    },
    macBetaDiagnostics: { milestone() {} },
  };
  const handler = vm.runInNewContext('(async (req, res) => ' + route[1] + ')', ctx);
  const response = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  async function run() {
    let releases = 0;
    await handler({ files, releaseLocalAudioUpload() { releases++; } }, response);
    assert.equal(releases, 1);
  }
  return { run, files, response, dir, logs, data };
}

test('mixed local upload exposes ordered safe per-file stages without affecting successful tracks or cleanup', async (t) => {
  const f = uploadFixture(t, ['read-bad', 'ok', 'cover-bad', 'library-bad', 'registered']);
  await f.run();
  const body = f.response.body;
  assert.equal(f.response.code, 200);
  assert.equal(body.success, true);
  assert.deepEqual(Array.from(body.tracks, ({ id }) => id), ['ok', 'registered']);
  assert.deepEqual(Array.from(body.failedFiles), ['read-bad.wav', 'cover-bad.wav', 'library-bad.wav']);
  assert.deepEqual(Array.from(body.fileFailures, ({ name, code }) => [name, code]),
    Array.from(body.failedFiles, (name, i) => [name, codes[i]]));
  assert.deepEqual(fs.readdirSync(f.dir).sort(), ['ok-cover.png', 'ok.wav', 'registered-cover.png', 'registered.wav']);
  for (const code of [...codes, 'LOCAL_AUDIO_LIBRARY_ADDED_FINALIZE_FAILED']) {
    assert.ok(f.logs.some((line) => line.startsWith(code)));
  }
  // 伺服器日誌保留檔名與實際錯誤（logger 會遮蔽本機路徑），回覆內容不可帶出。
  assert.ok(f.logs.some((line) => line.startsWith('LOCAL_AUDIO_READ_FAILED (read-bad.wav)') && line.includes(hidden)));
  assert.ok(!JSON.stringify(body).includes(hidden));
});

test('all-failed local upload retains HTTP status and legacy file names with safe diagnostic codes', async (t) => {
  const f = uploadFixture(t, ['read-bad']);
  await f.run();
  assert.equal(f.response.code, 500);
  assert.deepEqual(Array.from(f.response.body.failedFiles), ['read-bad.wav']);
  assert.equal(f.response.body.fileFailures[0].code, codes[0]);
  assert.deepEqual(fs.readdirSync(f.dir), []);
  assert.ok(!JSON.stringify(f.response.body).includes(hidden));
});

function browser() {
  const I18n = require('../public/js/i18n');
  const window = { I18n };
  vm.runInNewContext(read('public/js/app-shared.js'), { window, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] } });
  return { I18n, format: window.AppShared.getAudioUploadFailure };
}

test('shared UI renders the three stages in all five locales and groups repeated reasons', () => {
  const { I18n, format } = browser();
  const failedFiles = ['one.wav', 'two.wav', 'three.wav', 'four.wav'];
  const fileFailures = failedFiles.map((name, i) => ({ name, code: codes[i % 3] }));
  const results = new Set();
  for (const locale of I18n.LOCALES) {
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    const value = format({ failedFiles, fileFailures });
    assert.match(value, /one\.wav, four\.wav/);
    for (const code of codes) assert.equal(value.split(code).length, 2);
    assert.doesNotMatch(value, /import\.audioFailure|\{files\}/);
    results.add(value);
  }
  assert.equal(results.size, 5);
});

test('legacy, unknown, and mismatched responses keep generic messages without relaying arbitrary code', () => {
  const { I18n, format } = browser();
  I18n.setLocale('en', { persist: false, updateQuery: false });
  const failedFiles = ['a.wav'];
  const fallback = format({ failedFiles });
  assert.match(fallback, /a\.wav/);
  assert.equal(format({ failedFiles, fileFailures: [{ name: 'a.wav', code: hidden }] }), fallback);
  assert.equal(format({ failedFiles, fileFailures: [{ name: 'other.wav', code: codes[0] }] }), fallback);
  assert.equal(format({ failedFiles: [] }), '');
});

function localTitleParser() {
  const source = read('server/services/audio-processor.js');
  const start = source.indexOf('  static parseVideoTitle(');
  const end = source.indexOf('  static parseFilename(', start);
  const known = source.split('\n').find((line) => line.includes('  static isKnownArtistName('));
  assert.ok(start >= 0 && end > start && known);
  return vm.runInNewContext('(class AudioProcessor {\n' + known + '\n' + source.slice(start, end) + '})',
    { ...require('../server/services/video-title-rules') });
}

function fixtureWithTags(cases) {
  const AudioProcessor = localTitleParser();
  const embedded = new Map(cases);
  const dir = path.resolve(os.tmpdir(), 'synthetic-local-tag-fields');
  const files = [...embedded.keys()].map((name) => ({
    path: path.join(dir, name + '.wav'),
    originalname: Buffer.from(name + '.wav').toString('latin1'),
  }));
  const searches = [], data = new Map(), deleted = [];
  const source = read('server/routes/api.js');
  const start = source.indexOf("router.post('/upload',");
  const end = source.indexOf('\n// ─── YouTube 連結處理', start);
  const route = source.slice(start, end).match(/async \(req, res\) => ([\s\S]*)\);\s*$/);
  assert.ok(route);
  const ctx = {
    Buffer, path, mapConcurrent, sanitizeTrack, downloadsDir: dir,
    log: new Proxy({}, { get: () => () => {} }),
    fs: { promises: { async unlink(file) { deleted.push(file); } } },
    parseMusicFile: async (file) => ({ common: embedded.get(path.basename(file, '.wav')), format: { duration: 0.25 } }),
    AudioProcessor: { parseVideoTitle: AudioProcessor.parseVideoTitle, isKnownArtistName: AudioProcessor.isKnownArtistName,
      measureLoudnessQueued: async () => null },
    LyricsEngine: { search: async (artist, title) => { searches.push([artist, title]); return null; } },
    libraryStore: { rememberImport(track) { data.set(track.id, track); }, peekEntry: (id) => data.get(id) },
    macBetaDiagnostics: { milestone() {} },
  };
  const handler = vm.runInNewContext('(async (req, res) => ' + route[1] + ')', ctx);
  const response = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  const run = () => handler({ files, releaseLocalAudioUpload() {} }, response);
  return { run, response, data, searches, deleted };
}

test('a single embedded tag stays in its own field when the other field falls back to the filename', async () => {
  const f = fixtureWithTags([
    ['濁岸合唱團 - 檔案名稱', { title: '王菲' }],
    ['王菲', { title: '', artist: '合成錄音小組' }],
  ]);
  await f.run();
  const expected = [['濁岸合唱團', '王菲'], ['合成錄音小組', '王菲']];
  assert.equal(f.response.code, 200);
  assert.deepEqual(Array.from(f.response.body.tracks, ({ artist, title }) => [artist, title]), expected);
  assert.deepEqual(Array.from(f.data.values(), ({ artist, title }) => [artist, title]), expected);
  assert.deepEqual(f.searches, expected);
});

test('paired embedded metadata retains the existing reversal and tagless filename parsing', async () => {
  const f = fixtureWithTags([
    ['兩欄對調', { title: '王菲', artist: '測試曲目' }],
    ['兩欄正確', { title: '正常曲名', artist: '王菲' }],
    ['Synthetic Ensemble - Live Take', {}],
  ]);
  await f.run();
  assert.equal(f.response.code, 200);
  assert.deepEqual(Array.from(f.response.body.tracks, ({ artist, title }) => [artist, title]), [
    ['王菲', '測試曲目'],
    ['王菲', '正常曲名'],
    ['Synthetic Ensemble', 'Live Take'],
  ]);
});

test('blank or non-string metadata cannot be used as evidence for reversing the embedded pair', async () => {
  const f = fixtureWithTags([
    ['空白藝人 - 草稿曲名', { title: '王菲', artist: '  ' }],
    ['不合格式藝人 - 草稿曲名', { title: '王菲', artist: 123 }],
    ['空白曲名 - 草稿曲名', { title: '  ', artist: '王菲' }],
  ]);
  await f.run();
  assert.equal(f.response.code, 200);
  assert.deepEqual(Array.from(f.response.body.tracks, ({ artist, title }) => [artist, title]), [
    ['  ', '王菲'],
    ['123', '王菲'],
  ]);
  assert.deepEqual(Array.from(f.response.body.failedFiles), ['空白曲名 - 草稿曲名.wav']);
  assert.equal(f.response.body.fileFailures[0].code, 'LOCAL_AUDIO_PROCESS_FAILED');
  assert.deepEqual(f.deleted.map((file) => path.basename(file)), ['空白曲名 - 草稿曲名.wav']);
});
