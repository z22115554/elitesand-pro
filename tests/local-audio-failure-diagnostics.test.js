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
  return { handler, files, response, dir, logs, data };
}

test('mixed local upload exposes ordered safe per-file stages without affecting successful tracks or cleanup', async (t) => {
  const f = uploadFixture(t, ['read-bad', 'ok', 'cover-bad', 'library-bad', 'registered']);
  await f.handler({ files: f.files }, f.response);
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
  await f.handler({ files: f.files }, f.response);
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
