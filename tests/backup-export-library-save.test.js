'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function section(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

function fixture() {
  const primary = '/inert/library.json';
  const track = (id, title = id) => ({ id, title, source: 'local', filename: id + '.wav' });
  const disk = new Map([[primary, JSON.stringify({ schemaVersion: 2, entries: { A: track('A') } })]]);
  let fail = false, failNotes = false, next = 0, writes = 0, archive = 0, onWrite;
  const enoent = () => Object.assign(new Error('inert missing file'), { code: 'ENOENT' });
  const modeledFs = {
    existsSync: file => disk.has(file),
    statSync(file, options) {
      if (disk.has(file)) return { isFile: () => true };
      if (options?.throwIfNoEntry === false) return undefined;
      throw enoent();
    },
    readFileSync(file) { if (!disk.has(file)) throw enoent(); return disk.get(file); },
    mkdirSync() {}, openSync: () => ++next, fsyncSync() {}, closeSync() {},
    writeFileSync(file, raw) {
      writes++;
      const beforeWrite = onWrite;
      onWrite = null;
      beforeWrite?.();
      if (fail) throw Object.assign(new Error('inert data drive read-only'), { code: 'EIO' });
      disk.set(file, raw);
    },
    renameSync(a, b) { if (!disk.has(a)) throw enoent(); disk.set(b, disk.get(a)); disk.delete(a); },
    unlinkSync(file) { if (!disk.delete(file)) throw enoent(); },
  };
  const log = { info() {}, warn() {}, error() {} };
  const tables = {
    fs: modeledFs, path: path.posix,
    crypto: require('node:crypto'),
    '../utils/logger': { createLogger: () => log },
    '../utils/app-paths': { dataDir: '/inert', downloadsDir: '/inert-downloads' },
    '../utils/track-schema': { sanitizeTrack: x => x },
    '../utils/japanese-song': { isJapaneseSong: () => false },
    '../utils/exit-hooks': { onExit() {} },
  };
  function evaluate(file) {
    const module = { exports: {} };
    vm.runInNewContext(read(file), {
      module, process: { pid: 1 }, setTimeout: () => ++next, clearTimeout() {},
      require(id) { assert.ok(Object.hasOwn(tables, id), id); return tables[id]; },
    });
    return module.exports;
  }
  tables['./atomic-store-file'] = evaluate('server/services/atomic-store-file.js');
  tables['./json-store'] = evaluate('server/services/json-store.js');
  const library = evaluate('server/services/library-store.js');
  let serve;
  const moduleNames = [];
  const api = read('server/routes/api/backup.js');
  vm.runInNewContext(
    section(api, 'function defaultFlushStores()', 'function createBackupRouter(')
    + 'const flushStores = defaultFlushStores;'
    + section(api, "  router.post('/backup/export'", '  // ─── 檢驗並預覽'), {
      router: { post(_url, _guard, fn) { serve = fn; } },
      requirePin: () => {}, dataDir: '/inert', appVersion: 'fixture', log,
      require(id) {
        moduleNames.push(id.split('/').at(-1));
        if (id.endsWith('/library-store')) return library;
        if (id.endsWith('/song-notes')) return { flushForBackup: () => !failNotes };
        if (id.endsWith('/player-mode')) return { getActive: () => null };
        if (id.endsWith('/usage-telemetry')) return { recordFeature() {} };
        return { saveNow() {} };
      },
      createBackupBuffer() {
        archive++;
        const saved = JSON.parse(disk.get(primary));
        return { filename: 'no-real-file', buffer: saved.entries,
          manifest: { counts: { songs: Object.keys(saved.entries).length, lyrics: 0 } } };
      },
    },
  );
  return { library, track, writes: () => writes, setFail(v) { fail = v; }, setNotesFail(v) { failNotes = v; },
    reenterOnWrite(fn) { onWrite = fn; }, moduleNames, raw: () => disk.get(primary), archives: () => archive,
    export() {
      let output;
      const r = { code: 200, headers: {}, status(v) { this.code = v; return this; },
        set(k, v) { this.headers[k] = v; }, type() {}, attachment() {},
        json(v) { output = JSON.parse(JSON.stringify(v)); }, send(v) { output = v; } };
      serve({ body: {} }, r);
      return { status: r.code, output, headers: r.headers };
    },
  };
}

test('an unsuccessful Library write cannot return an apparently complete backup of a new import', () => {
  const h = fixture(), old = h.raw();
  h.library.rememberImport(h.track('B'));
  assert.equal(h.library.isEntryDurable('B'), false);
  h.setFail(true);
  const refused = h.export();
  assert.equal(refused.status, 503);
  assert.equal(refused.output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
  assert.equal(refused.headers['Cache-Control'], 'no-store');
  assert.equal(h.raw(), old);
  assert.equal(h.archives(), 0);
  assert.equal(h.library.isEntryDurable('B'), false);
  assert.deepEqual(h.moduleNames, ['state-store', 'library-store', 'saved-playlists', 'bgm-playlist', 'song-notes', 'player-mode']);
  h.setFail(false);
  const fresh = h.export();
  assert.equal(fresh.status, 200);
  assert.deepEqual(Object.keys(fresh.output), ['A', 'B']);
  assert.equal(h.library.isEntryDurable('B'), true);
  h.setFail(true);
  assert.equal(h.export().status, 200);
});

test('failed Library flush after confirmed remove or clear cannot back up the deleted row as current', () => {
  for (const change of [s => s.remove('A'), s => s.clear()]) {
    const h = fixture(), old = h.raw();
    assert.equal(change(h.library), true);
    h.setFail(true);
    assert.equal(h.export().output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
    assert.equal(h.raw(), old);
    assert.equal(h.archives(), 0);
    h.setFail(false);
    assert.equal(h.export().status, 200);
    assert.deepEqual(Object.keys(JSON.parse(h.raw()).entries), []);
  }
  const h = fixture();
  assert.equal(h.library.remove('A'), true);
  h.library.rememberImport(h.track('A', 'New version'));
  h.setFail(true);
  assert.equal(h.export().output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
  h.setFail(false);
  assert.equal(h.export().output.A.title, 'New version');
});

test('clean readable Library and a refused deletion still back up if that drive cannot be written', () => {
  const h = fixture(), old = h.raw();
  h.library.setBeforeRemovalListener(() => false);
  assert.equal(h.library.remove('A'), false);
  assert.equal(h.library.clear(), false);
  const writes = h.writes();
  h.setFail(true);
  assert.equal(h.export().status, 200);
  assert.deepEqual(Object.keys(h.export().output), ['A']);
  assert.equal(h.writes(), writes, 'a clean backup does not rotate the primary');
  assert.equal(h.raw(), old);
});

test('a Library edit received during a failed write stays pending for the next export', () => {
  const h = fixture();
  h.library.rememberImport(h.track('B'));
  h.setFail(true);
  h.reenterOnWrite(() => h.library.updateMeta('A', { title: 'Updated in model' }));
  assert.equal(h.export().output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
  assert.equal(h.library.isEntryDurable('A'), false);
  h.setFail(false);
  assert.equal(h.export().output.A.title, 'Updated in model');
  assert.equal(h.library.isEntryDurable('A'), true);
});

test('a failed write and throwing error reporter cannot silently export the previous Library', () => {
  const h = fixture(), old = h.raw();
  h.library.rememberImport(h.track('B'));
  h.library.setErrorReporter(() => { throw new Error('private fixture detail'); });
  h.setFail(true);
  const { status, output, headers } = h.export();
  assert.equal(status, 503);
  assert.equal(output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
  assert.doesNotMatch(output.error, /private fixture detail/);
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(h.archives(), 0);
  assert.equal(h.raw(), old);
  assert.equal(h.library.isEntryDurable('B'), false);
  h.setFail(false);
  assert.deepEqual(Object.keys(h.export().output), ['A', 'B']);
});

test('only an explicit successful Library flush permits ZIP creation', () => {
  for (const flush of [() => false, () => undefined, () => { throw new Error('fixture'); }]) {
    const h = fixture();
    h.library.flushForBackup = flush;
    const refused = h.export();
    assert.equal(refused.status, 503);
    assert.equal(refused.output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
    assert.equal(h.archives(), 0);
  }
});

test('edits during a successful write remain pending, even for the same entry', () => {
  for (const id of ['A', 'B']) {
    const h = fixture();
    h.library.rememberImport(h.track('B'));
    h.reenterOnWrite(() => h.library.updateMeta(id, { title: 'Updated after snapshot' }));
    const refused = h.export();
    assert.equal(refused.status, 503);
    assert.equal(refused.output.code, 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED');
    assert.equal(h.archives(), 0);
    assert.equal(h.library.isEntryDurable(id), false);
    assert.equal(h.export().output[id].title, 'Updated after snapshot');
    assert.equal(h.library.isEntryDurable(id), true);
  }
});

test('removing or clearing tracks during a successful write cannot resurrect them in the ZIP', () => {
  for (const change of [s => s.remove('A'), s => s.clear()]) {
    const h = fixture();
    h.library.rememberImport(h.track('B'));
    h.reenterOnWrite(() => change(h.library));
    assert.equal(h.export().status, 503);
    assert.equal(h.archives(), 0);
    const fresh = h.export();
    assert.equal(fresh.status, 200);
    assert.equal(Object.hasOwn(fresh.output, 'A'), false);
  }
});

test('a nested save cannot mark newer data durable before the outer write commits', () => {
  const h = fixture();
  let nested;
  h.library.rememberImport(h.track('B'));
  h.reenterOnWrite(() => {
    h.library.updateMeta('B', { title: 'Newer title' });
    nested = h.library.saveNow();
  });
  assert.equal(h.export().status, 503);
  assert.equal(nested, false);
  assert.equal(h.archives(), 0);
  assert.equal(h.library.isEntryDurable('B'), false);
  assert.equal(h.export().output.B.title, 'Newer title');
});

test('an existing song notes flush refusal keeps its established response', () => {
  const h = fixture();
  h.library.rememberImport(h.track('B'));
  h.setFail(true);
  h.setNotesFail(true);
  const result = h.export();
  assert.equal(result.status, 503);
  assert.equal(result.output.code, 'BACKUP_EXPORT_NOTES_SAVE_FAILED');
  assert.equal(h.archives(), 0);
});

test('the scoped export error is rendered in each existing UI language without creating a download', async () => {
  const panel = read('public/js/app-settings-backup.js');
  const i18n = require('../public/js/i18n.js');
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale]['backup.librarySaveFailed'])).size, 5);
  for (const locale of i18n.LOCALES) {
    const progress = [], notices = [];
    const expected = i18n.catalogs[locale]['backup.librarySaveFailed'];
    assert.equal(typeof expected, 'string');
    const button = { disabled: false, textContent: 'Export' };
    const handle = vm.runInNewContext(section(panel, '  async function handleExport()', '  async function handleFileSelected(')
      + '\nhandleExport;', {
      exportBtn: button, collectWhitelistedClientPrefs: () => ({}), setStatus: (message, error) => progress.push([message, error]),
      fetchApi: async () => ({ ok: false, json: async () => ({ code: 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED', error: 'server fallback' }),
        blob() { assert.fail('not a backup download'); } }),
      window: { I18n: { t: k => i18n.catalogs[locale][k] } }, showToast: (message, type) => notices.push([message, type]),
    });
    await handle();
    assert.deepEqual(progress.at(-1), [expected, true]);
    assert.deepEqual(notices, [[expected, 'error']]);
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, 'Export');
  }
});
