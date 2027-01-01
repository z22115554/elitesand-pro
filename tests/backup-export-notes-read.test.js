'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const AdmZip = require('adm-zip');
const archive = require('../server/services/backup-archive');
const i18n = require('../public/js/i18n');

const CODE = 'BACKUP_EXPORT_NOTES_READ_FAILED';
const KEY = 'backup.songNotesReadFailed';
const root = path.resolve('/synthetic-backup-notes');
const file = path.join(root, 'song-notes.json');
const data = { schemaVersion: 1, notes: { syntheticSong: {
  songNote: 'synthetic whole-song note',
  lines: [{ time: 1234, text: 'synthetic line', note: 'synthetic line note' }],
  updatedAt: 1234,
} } };
const bytes = JSON.stringify(data);
const read = relative => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

function excerpt(source, first, next) {
  const start = source.indexOf(first), end = source.indexOf(next, start + first.length);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
}

function fixture() {
  const files = new Map([[file, bytes], [file + '.last-good', bytes],
    [path.join(root, 'playlists.json'), '{"schemaVersion":1,"playlists":[{"id":"other","name":"Other","trackIds":["syntheticSong"]}]}']]);
  let fault = null, reads = 0;
  const error = code => Object.assign(new Error('synthetic disk detail ' + file), { code });
  const stat = name => {
    if (!files.has(name) && name !== root) throw error('ENOENT');
    return { isFile: () => files.has(name), isDirectory: () => name === root,
      isSymbolicLink: () => false, size: Buffer.byteLength(files.get(name) || '') };
  };
  const fsImpl = {
    existsSync(name) { return files.has(name) || name === root; },
    lstatSync: stat,
    statSync(name, options) { try { return stat(name); } catch (error) {
      if (options?.throwIfNoEntry === false && error.code === 'ENOENT') return undefined;
      throw error;
    } },
    readdirSync(name) {
      if (name !== root) throw error('ENOENT');
      return [...files.keys()].map(name => path.basename(name));
    },
    readFileSync(name, encoding) {
      if (name === file) {
        reads++;
        if (fault) throw error(fault);
      }
      if (!files.has(name)) throw error('ENOENT');
      return encoding ? files.get(name) : Buffer.from(files.get(name));
    },
  };
  // Actual note and shared store code. All writes are forbidden in this clean
  // fixture; the existing last-good prevents a startup bootstrap write.
  const load = (relative, deps) => {
    const module = { exports: {} };
    vm.compileFunction(read(relative), ['require', 'module', 'exports'], { filename: relative })(
      name => { assert.ok(Object.hasOwn(deps, name), name); return deps[name]; }, module, module.exports);
    return module.exports;
  };
  const jsonStore = load('server/services/json-store.js', {
    fs: fsImpl, path,
    './atomic-store-file': { atomicWriteRaw: assert.fail, saveWithBackup: assert.fail },
  });
  const notes = load('server/services/song-notes.js', {
    path, '../utils/logger': { createLogger: () => ({ info() {}, warn() {}, error() {} }) },
    '../utils/app-paths': { dataDir: root }, './json-store': jsonStore,
  });
  assert.equal(notes.get('syntheticSong').songNote, data.notes.syntheticSong.songNote);
  return { dataDir: root, fsImpl, files, notes, setFault: code => { fault = code; }, reads: () => reads };
}

test('successful note flush does not authorize a later verified read failure to omit saved notes from the ZIP', () => {
  for (const code of ['EIO', 'EBUSY', 'EACCES', 'ENOENT']) {
    const f = fixture();
    assert.equal(f.reads(), 1);
    assert.equal(f.notes.flushForBackup(), true);
    assert.equal(f.reads(), 2, 'flush really read the primary');
    f.setFault(code);
    assert.throws(() => archive.createBackupBuffer(f),
      error => error.code === CODE && !error.message.includes('synthetic disk detail') && !error.message.includes(file));
    assert.equal(f.reads(), 3, 'the independently verified archive read failed');
    assert.equal(f.files.get(file), bytes);
    assert.equal(f.files.get(file + '.last-good'), bytes);
    assert.equal(archive.inspectCurrentData(f).counts.songNotes, 0, 'summary remains best effort');
    f.setFault(null);
    const backup = archive.createBackupBuffer(f);
    assert.equal(backup.manifest.counts.songNotes, 1);
    assert.deepEqual(JSON.parse(new AdmZip(backup.buffer).getEntry('data/song-notes.json').getData()), data);
    assert.ok(new AdmZip(backup.buffer).getEntry('data/playlists.json'));
    assert.equal(archive.inspectBackupBuffer(backup.buffer, { currentAppVersion: '1.3.4' }).ok, true);
  }
});

test('genuinely absent or explicitly empty song notes and the existing readable JSON parsing policy remain valid', () => {
  const f = fixture();
  f.files.delete(file);
  f.setFault('EIO');
  const absent = archive.createBackupBuffer(f);
  assert.equal(absent.manifest.counts.songNotes, 0);
  assert.equal(new AdmZip(absent.buffer).getEntry('data/song-notes.json'), null);
  assert.ok(new AdmZip(absent.buffer).getEntry('data/playlists.json'));
  f.setFault(null);
  f.files.set(file, '{"schemaVersion":1,"notes":{}}');
  const empty = archive.createBackupBuffer(f);
  assert.equal(empty.manifest.counts.songNotes, 0);
  assert.ok(new AdmZip(empty.buffer).getEntry('data/song-notes.json'));
  f.files.set(file, '{');
  assert.equal(archive.createBackupBuffer(f).manifest.counts.songNotes, 0);
});

function exportButton(f, fault, saveFailure = false) {
  const panel = read('public/js/app-settings-backup.js'), api = read('server/routes/api/backup.js');
  let serve, response, objectUrls = 0, anchors = 0;
  const downloads = [], toasts = [], logs = [];
  vm.runInNewContext(excerpt(api, "  router.post('/backup/export'", '  // ───'), {
    router: { post(url, _middleware, handler) { assert.equal(url, '/backup/export'); serve = handler; } },
    requirePin: assert.fail, dataDir: f.dataDir, appVersion: '1.3.4',
    flushStores: () => {
      if (saveFailure) throw Object.assign(new Error('synthetic save failure'), { code: 'BACKUP_EXPORT_NOTES_SAVE_FAILED' });
      assert.equal(f.notes.flushForBackup(), true);
      f.setFault(fault);
    },
    createBackupBuffer: options => archive.createBackupBuffer({ ...options, fsImpl: f.fsImpl }),
    log: { warn: (...parts) => logs.push(...parts), info() {}, error: (...parts) => logs.push(...parts) },
    require(name) { assert.equal(name, '../../services/usage-telemetry'); return { recordFeature() {} }; },
  });
  const exportBtn = { disabled: false, textContent: 'Export',
    addEventListener(event, handler) { assert.equal(event, 'click'); exportBtn.click = handler; } };
  const statusEl = { classList: { toggle(_key, error) { statusEl.error = error; } } };
  vm.runInNewContext(
    excerpt(panel, '  function fetchApi(', '  async function applyPendingClientPrefsIfAny(') +
    excerpt(panel, '  async function handleExport(', '  async function handleFileSelected(') +
    excerpt(panel, "  exportBtn?.addEventListener('click', handleExport);", '  restorePickBtn?.addEventListener('),
    {
      window: { I18n: i18n, AppShared: { showToast: (message, tone) => toasts.push([message, tone]) } },
      exportBtn, statusEl, CLIENT_PREFS_WHITELIST: [], URL: { createObjectURL: () => { objectUrls++; return 'blob:fixture'; }, revokeObjectURL() {} },
      document: { body: { appendChild() {} }, createElement(type) {
        assert.equal(type, 'a'); anchors++;
        return { click() { downloads.push(this.download); }, remove() {} };
      } }, setTimeout: () => 0,
      fetch(url, options) {
        assert.equal(url, '/api/backup/export');
        assert.equal(options.method, 'POST');
        const headers = new Map(); let status = 200, body;
        const res = {
          set(k, v) { headers.set(k.toLowerCase(), v); return this; }, type(v) { return this.set('content-type', v); },
          attachment(filename) { return this.set('content-disposition', 'attachment; filename="' + filename + '"'); },
          send(v) { body = v; return this; }, json(v) { body = v; return this.type('application/json'); },
          status(code) { status = code; return this; },
        };
        serve({ body: JSON.parse(options.body) }, res);
        response = { headers, status, body };
        return Promise.resolve({ ok: status >= 200 && status < 300, headers, json: async () => body,
          blob: async () => new Blob([body]) });
      },
    },
  );
  return { click: () => exportBtn.click(), toasts, downloads, logs, statusEl, exportBtn,
    allocations: () => [objectUrls, anchors], response: () => response };
}

test('the actual export route and button reject read failures with five localized messages and no download; retry succeeds', async () => {
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    for (const code of ['EIO', 'EBUSY', 'EACCES']) {
      const f = fixture(), ui = exportButton(f, code);
      await ui.click();
      const { status, headers, body } = ui.response();
      assert.equal(status, 503);
      assert.equal(headers.has('content-disposition'), false);
      assert.equal(headers.get('cache-control'), 'no-store');
      assert.equal(body.code, CODE);
      assert.doesNotMatch(body.error, /synthetic disk detail|song-notes\.json/);
      assert.deepEqual(ui.logs, [CODE]);
      assert.equal(ui.statusEl.textContent, i18n.t(KEY));
      assert.equal(ui.statusEl.error, true);
      assert.deepEqual(ui.toasts, [[i18n.t(KEY), 'error']]);
      assert.deepEqual(ui.allocations(), [0, 0]);
      assert.deepEqual(ui.downloads, []);
      assert.equal(ui.exportBtn.disabled, false);
      assert.equal(f.files.get(file), bytes);
      f.setFault(null);
      const retry = exportButton(f, null);
      await retry.click();
      assert.equal(retry.response().status, 200);
      assert.equal(retry.downloads.length, 1);
      assert.deepEqual(retry.allocations(), [1, 1]);
      assert.equal(archive.inspectBackupBuffer(retry.response().body, { currentAppVersion: '1.3.4' }).counts.songNotes, 1);
    }
  }
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale][KEY])).size, 6);
  const save = exportButton(fixture(), null, true);
  await save.click();
  assert.equal(save.response().status, 503);
  assert.equal(save.response().body.code, 'BACKUP_EXPORT_NOTES_SAVE_FAILED');
  assert.deepEqual(save.downloads, []);
});
