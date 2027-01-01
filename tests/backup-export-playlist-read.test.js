'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const i18n = require('../public/js/i18n');

const COLLECTIONS = 'playlists.json';
const BGM = 'bgm-playlist.json';
const LIBRARY = 'library.json';
const ERROR_CODE = 'BACKUP_EXPORT_PLAYLIST_READ_FAILED';
const source = name => readFileSync(path.join(__dirname, '..', name), 'utf8');

// The routes and archiver run normally; paths, reads and responses are in-memory fixtures.
function backend({ faults = {}, absent = [], malformed = [] } = {}) {
  const dataDir = path.join('fixture', 'backup');
  const records = new Map([
    [COLLECTIONS, JSON.stringify({ schemaVersion: 1, playlists: [{ id: 'test', name: 'Saved list', trackIds: ['song-a'] }] })],
    [BGM, JSON.stringify({ schemaVersion: 1, trackIds: ['song-a'] })],
    [LIBRARY, JSON.stringify({ schemaVersion: 1, entries: {} })],
    ['song-keys.json', JSON.stringify({ version: 1 })],
  ]);
  for (const file of absent) records.delete(file);
  for (const file of malformed) records.set(file, '{parse incomplete');
  const readFaults = new Map(Object.entries(faults));
  const readFs = {
    existsSync(file) { return records.has(path.basename(file)); },
    lstatSync(file) {
      return { isFile: () => records.has(path.basename(file)), isSymbolicLink: () => false };
    },
    readFileSync(file) {
      const name = path.basename(file);
      if (readFaults.has(name)) {
        throw Object.assign(new Error('injected read error with a sentinel path'), { code: readFaults.get(name) });
      }
      return records.get(name);
    },
    readdirSync() { throw Object.assign(new Error('no fixture directory'), { code: 'ENOENT' }); },
  };

  const archive = { exports: {} };
  new Function('module', 'require', source('server/services/backup-archive.js'))(archive, name => {
    if (name === 'fs') return readFs;
    if (name === 'path') return path;
    if (name === 'adm-zip') return AdmZip;
    if (name.endsWith('/track-schema')) return { KNOWN_LYRIC_SOURCES: [], sanitizeOffsetsBySource: x => x };
    if (name.endsWith('/state-migrations')) return { CURRENT_STATE_SCHEMA_VERSION: 1 };
    if (name.endsWith('/version-compare')) return {};
    throw new Error('unexpected archive dependency: ' + name);
  });
  const routes = new Map();
  const router = {
    get() {},
    post(name, ...handlers) { routes.set(name, handlers.at(-1)); },
  };
  const log = { info() {}, warn() {}, error() {} };
  const mount = { exports: {} };
  new Function('module', 'require', source('server/routes/api/backup.js'))(mount, name => {
    if (name === 'express') return { Router: () => router, raw: () => undefined };
    if (name.endsWith('/app-paths')) return { dataDir };
    if (name.endsWith('/app-version')) return { APP_VERSION: '1.0.0' };
    if (name.endsWith('/logger')) return { createLogger: () => log };
    if (name.endsWith('/backup-archive')) return archive.exports;
    if (name.endsWith('/usage-telemetry')) return { recordFeature() {} };
    if (name.endsWith('/backup-restore-apply') || name.endsWith('/pin-setup-policy') || name.endsWith('/require-pin')) return {};
    throw new Error('unexpected route dependency: ' + name);
  });
  mount.exports.createBackupRouter({ dataDir, flushStores() {} });

  return {
    records,
    repair() { readFaults.clear(); },
    preview() { return archive.exports.inspectCurrentData({ dataDir }); },
    export() {
      const output = { status: 200, downloads: 0 };
      const res = {
        set() {},
        type(type) { output.type = type; },
        attachment() { output.downloads++; },
        send(buffer) { output.buffer = buffer; },
        status(code) { output.status = code; return this; },
        json(data) { output.json = data; },
      };
      routes.get('/backup/export')({ body: {} }, res);
      if (output.buffer) {
        const zip = new AdmZip(output.buffer);
        output.files = zip.getEntries().map(entry => entry.entryName);
        output.counts = JSON.parse(zip.getEntry('manifest.json').getData().toString('utf8')).counts;
      }
      return output;
    },
  };
}

for (const faults of [
  { [COLLECTIONS]: 'EIO' },
  { [BGM]: 'EACCES' },
  { [COLLECTIONS]: 'EIO', [BGM]: 'EACCES' },
]) {
  test('an existing playlist read failure aborts export: ' + Object.keys(faults).join(', '), () => {
    const f = backend({ faults });
    const bytes = [...f.records];
    const bad = f.export();
    assert.equal(bad.status, 503);
    assert.equal(bad.downloads, 0);
    assert.equal(bad.buffer, undefined);
    assert.equal(bad.json.code, ERROR_CODE);
    assert.ok(!bad.json.error.includes('sentinel'));
    assert.deepEqual([...f.records], bytes);
    f.repair();
    const retry = f.export();
    assert.equal(retry.status, 200);
    assert.deepEqual([retry.counts.savedPlaylists, retry.counts.bgmTracks], [1, 1]);
    assert.ok(retry.files.includes('data/' + COLLECTIONS));
    assert.ok(retry.files.includes('data/' + BGM));
  });
}

test('new installation without either playlist file can export, as can healthy old files', () => {
  const fresh = backend({ absent: [COLLECTIONS, BGM] }).export();
  assert.equal(fresh.status, 200);
  assert.equal(fresh.downloads, 1);
  assert.deepEqual([fresh.counts.savedPlaylists, fresh.counts.bgmTracks], [0, 0]);
  assert.ok(!fresh.files.includes('data/' + COLLECTIONS));
  const ready = backend().export();
  assert.equal(ready.type, 'application/zip');
  assert.deepEqual([ready.counts.savedPlaylists, ready.counts.bgmTracks], [1, 1]);
});

test('preview, readable malformed JSON and another best-effort JSON retain their old behavior', () => {
  const preview = backend({ faults: { [COLLECTIONS]: 'EIO' } }).preview();
  assert.equal(preview.counts.savedPlaylists, 0);
  const existingBehavior = backend({ malformed: [COLLECTIONS], faults: { 'song-keys.json': 'EIO' } }).export();
  assert.equal(existingBehavior.status, 200);
  assert.ok(!existingBehavior.files.includes('data/' + COLLECTIONS));
  assert.ok(!existingBehavior.files.includes('data/song-keys.json'));
  assert.ok(existingBehavior.files.includes('data/' + BGM));
});

test('library read still has its own error code and precedence', () => {
  const r = backend({ faults: { [LIBRARY]: 'EIO', [COLLECTIONS]: 'EIO' } }).export();
  assert.equal(r.status, 503);
  assert.equal(r.downloads, 0);
  assert.equal(r.json.code, 'BACKUP_EXPORT_LIBRARY_READ_FAILED');
});

function rendererError(code, locale) {
  const src = source('public/js/app-settings-backup.js');
  const cut = src.slice(src.indexOf('  async function handleExport('), src.indexOf('  async function handleFileSelected('));
  const exportBtn = { disabled: false, textContent: 'Export' };
  const toasts = [], statuses = [];
  let calls = 0;
  const variables = {
    exportBtn, window: { I18n: { t: k => i18n.catalogs[locale][k] || k } },
    collectWhitelistedClientPrefs: () => ({}),
    fetchApi: async () => {
      calls++;
      return { ok: false, json: async () => ({ code, error: 'Generic server fallback' }) };
    },
    setStatus: (...args) => statuses.push(args), showToast: (...args) => toasts.push(args),
  };
  const fn = new Function(...Object.keys(variables), cut + '\nreturn handleExport;')(...Object.values(variables));
  return fn().then(() => ({ exportBtn, calls, statuses, toasts }));
}

test('playlist errors show the exact five locale messages and leave the download action retryable', async () => {
  const values = new Set();
  for (const locale of i18n.LOCALES) {
    const msg = i18n.catalogs[locale]['backup.playlistReadFailed'];
    assert.ok(typeof msg === 'string' && msg.length > 20);
    values.add(msg);
    const r = await rendererError(ERROR_CODE, locale);
    assert.equal(r.calls, 1);
    assert.equal(r.exportBtn.disabled, false);
    assert.equal(r.exportBtn.textContent, 'Export');
    assert.deepEqual(r.toasts, [[msg, 'error']]);
    assert.deepEqual(r.statuses.at(-1), [msg, true]);
  }
  assert.equal(values.size, 6);
});

test('library and lyric errors still pick their own translations', async () => {
  for (const [code, key] of [
    ['BACKUP_EXPORT_LIBRARY_READ_FAILED', 'backup.libraryReadFailed'],
    ['BACKUP_EXPORT_LYRICS_READ_FAILED', 'backup.libraryLyricsReadFailed'],
  ]) {
    const r = await rendererError(code, 'en');
    assert.deepEqual(r.toasts, [[i18n.catalogs.en[key] || key, 'error']]);
  }
});
