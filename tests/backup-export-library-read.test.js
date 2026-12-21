'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const AdmZip = require('adm-zip');
const archive = require('../server/services/backup-archive');
const i18n = require('../public/js/i18n');
const read = relative => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
const panel = read('public/js/app-settings-backup.js');
const api = read('server/routes/api/backup.js');
const CODE = 'BACKUP_EXPORT_LIBRARY_READ_FAILED';
const KEY = 'backup.libraryReadFailed';

function excerpt(source, first, next) {
  const start = source.indexOf(first), end = source.indexOf(next, start + first.length);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
}

function fixture(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-backup-library-read-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const file = path.join(dataDir, 'library.json');
  const bytes = JSON.stringify({ schemaVersion: 2, entries: {
    a: { id: 'a', title: 'Song A', source: 'local' },
    b: { id: 'b', title: 'Song B', source: 'local' },
  } });
  fs.writeFileSync(file, bytes);
  fs.writeFileSync(path.join(dataDir, 'playlists.json'), JSON.stringify({
    playlists: [{ id: 'group', name: 'Collection', trackIds: ['a', 'b'] }],
  }));
  let fault;
  const fsImpl = { ...fs, readFileSync(filename, ...args) {
    if (fault && filename === file) throw Object.assign(new Error('fixture detail ' + file), { code: fault });
    return fs.readFileSync(filename, ...args);
  } };
  return { file, bytes, dataDir, fsImpl, fail: code => { fault = code; } };
}

test('export rejects a verified library file that cannot be read and leaves both source and summary policy unchanged', (t) => {
  const f = fixture(t);
  assert.equal(archive.inspectCurrentData({ dataDir: f.dataDir }).counts.songs, 2);
  for (const code of ['EIO', 'EACCES', 'ENOENT']) {
    f.fail(code);
    assert.equal(archive.inspectCurrentData(f).counts.songs, 0, 'summary remains best-effort');
    assert.throws(() => archive.createBackupBuffer(f), error =>
      error.code === CODE && !error.message.includes('fixture detail') && !error.message.includes(f.file));
    assert.equal(fs.readFileSync(f.file, 'utf8'), f.bytes);
  }
  f.fail(null);
  const backup = archive.createBackupBuffer(f);
  assert.equal(backup.manifest.counts.songs, 2);
  assert.equal(new AdmZip(backup.buffer).getEntry('data/library.json') != null, true);
});

test('a library not yet created and a readable empty library still export, with prior JSON parsing unchanged', (t) => {
  const f = fixture(t);
  fs.rmSync(f.file);
  f.fail('EIO'); // A missing file is not read.
  const empty = archive.createBackupBuffer(f);
  assert.equal(empty.manifest.counts.songs, 0);
  assert.ok(new AdmZip(empty.buffer).getEntry('data/playlists.json'));
  f.fail(null);
  fs.writeFileSync(f.file, '{"schemaVersion":2,"entries":{}}');
  assert.ok(new AdmZip(archive.createBackupBuffer(f).buffer).getEntry('data/library.json'));
  for (const stat of [
    () => ({ isFile: () => false, isSymbolicLink: () => false }),
    () => ({ isFile: () => true, isSymbolicLink: () => true }),
    () => { throw Object.assign(new Error('unverified file'), { code: 'EIO' }); },
  ]) {
    const fsImpl = { ...fs, lstatSync(filename, ...args) {
      return filename === f.file ? stat() : fs.lstatSync(filename, ...args);
    }, readFileSync(filename, ...args) {
      assert.notEqual(filename, f.file, 'non-file, symlink or failed stat never reaches read');
      return fs.readFileSync(filename, ...args);
    } };
    assert.equal(archive.createBackupBuffer({ ...f, fsImpl }).manifest.counts.songs, 0);
  }
  fs.writeFileSync(f.file, '{');
  assert.equal(archive.createBackupBuffer(f).manifest.counts.songs, 0, 'not a new parsing rule');
});

function exportButton(f) {
  let serve, response, objectUrls = 0, anchors = 0;
  const downloads = [], toasts = [], logs = [];
  vm.runInNewContext(excerpt(api, "  router.post('/backup/export'", '  // ───'), {
    router: { post(url, _middleware, handler) { assert.equal(url, '/backup/export'); serve = handler; } },
    requirePin: assert.fail, flushStores: null, dataDir: f.dataDir, appVersion: '1.3.4',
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

test('export button reports the verified read error without downloading in each locale, then can retry normally', async (t) => {
  const f = fixture(t);
  f.fail('EIO');
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale][KEY])).size, 5);
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    const ui = exportButton(f);
    await ui.click();
    const { status, headers, body } = ui.response();
    assert.equal(status, 503);
    assert.equal(headers.has('content-disposition'), false);
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(body.code, CODE);
    assert.doesNotMatch(body.error, /fixture detail|library\.json/);
    assert.deepEqual(ui.logs, [CODE]);
    const message = i18n.t(KEY);
    assert.notEqual(message, KEY);
    assert.ok(Object.hasOwn(i18n.catalogs[locale], KEY));
    assert.equal(message, i18n.catalogs[locale][KEY]);
    assert.equal(ui.statusEl.textContent, message);
    assert.equal(ui.statusEl.error, true);
    assert.deepEqual(ui.toasts, [[message, 'error']]);
    assert.deepEqual(ui.downloads, []);
    assert.deepEqual(ui.allocations(), [0, 0]);
    assert.equal(ui.exportBtn.disabled, false);
  }
  f.fail(null);
  const ui = exportButton(f);
  await ui.click();
  assert.equal(ui.response().status, 200);
  assert.equal(ui.downloads.length, 1);
  assert.deepEqual(ui.allocations(), [1, 1]);
  assert.equal(ui.statusEl.error, false);
  assert.equal(archive.inspectBackupBuffer(ui.response().body, { currentAppVersion: '1.3.4' }).counts.songs, 2);
});
