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

const STATE_READ_CODE = 'BACKUP_EXPORT_STATE_READ_FAILED';
const STATE_READ_KEY = 'backup.stateReadFailed';

function stateReadFixture(t) {
  const f = fixture(t);
  const stateFile = path.join(f.dataDir, 'state.json');
  const stateBytes = JSON.stringify({
    schemaVersion: 4,
    playlist: [{ id: 'a', entryId: 'entry-a', title: 'Synthetic A' }],
    setlistLayout: 'terminal',
    isPlaying: true,
  });
  fs.writeFileSync(stateFile, stateBytes);
  let stateFault;
  const fsImpl = { ...f.fsImpl, readFileSync(filename, ...args) {
    if (stateFault && filename === stateFile) throw Object.assign(new Error('fixture detail ' + stateFile), { code: stateFault });
    return f.fsImpl.readFileSync(filename, ...args);
  } };
  return { ...f, stateFile, stateBytes, fsImpl, failState: code => { stateFault = code; } };
}

test('export refuses to omit a verified state file that cannot be read; status remains best effort', (t) => {
  const f = stateReadFixture(t);
  for (const code of ['EIO', 'EACCES', 'ENOENT']) {
    f.failState(code);
    const summary = archive.inspectCurrentData(f);
    assert.equal(summary.counts.songs, 2);
    assert.equal(summary.counts.savedPlaylists, 1);
    assert.throws(() => archive.createBackupBuffer(f), error =>
      error.code === STATE_READ_CODE && !error.message.includes('fixture detail') && !error.message.includes(f.stateFile));
    assert.equal(fs.readFileSync(f.stateFile, 'utf8'), f.stateBytes);
  }
  f.failState(null);
  const zip = new AdmZip(archive.createBackupBuffer(f).buffer);
  const saved = JSON.parse(zip.readAsText('data/state.json'));
  assert.deepEqual(saved.playlist.map(track => track.entryId), ['entry-a']);
  assert.equal(saved.setlistLayout, 'terminal');
  assert.equal(Object.hasOwn(saved, 'isPlaying'), false);
  assert.ok(zip.getEntry('data/library.json'));
  assert.ok(zip.getEntry('data/playlists.json'));
});

test('missing, non-regular, symlink and malformed state retain prior export behavior', (t) => {
  const f = stateReadFixture(t);
  const assertExcluded = options => {
    const zip = new AdmZip(archive.createBackupBuffer(options).buffer);
    assert.equal(zip.getEntry('data/state.json'), null);
    assert.ok(zip.getEntry('data/playlists.json'));
    assert.ok(zip.getEntry('data/library.json'));
  };
  fs.rmSync(f.stateFile);
  f.failState('EIO');
  assertExcluded(f);
  f.failState(null);
  fs.writeFileSync(f.stateFile, '{');
  assertExcluded(f);
  fs.writeFileSync(f.stateFile, f.stateBytes);
  for (const stat of [
    () => ({ isFile: () => false, isSymbolicLink: () => false }),
    () => ({ isFile: () => true, isSymbolicLink: () => true }),
    () => { throw Object.assign(new Error('unverified file'), { code: 'EIO' }); },
  ]) {
    const fsImpl = { ...f.fsImpl, lstatSync(filename, ...args) {
      return filename === f.stateFile ? stat() : f.fsImpl.lstatSync(filename, ...args);
    }, readFileSync(filename, ...args) {
      assert.notEqual(filename, f.stateFile, 'unverified and excluded paths still cannot reach read');
      return f.fsImpl.readFileSync(filename, ...args);
    } };
    assertExcluded({ ...f, fsImpl });
  }
});

test('state read failure returns no ZIP or download in all five languages and a retry succeeds', async (t) => {
  const f = stateReadFixture(t);
  f.failState('EIO');
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale][STATE_READ_KEY])).size, 5);
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    const ui = exportButton(f);
    await ui.click();
    const { status, headers, body } = ui.response();
    assert.equal(status, 503);
    assert.equal(headers.has('content-disposition'), false);
    assert.equal(headers.get('content-type'), 'application/json');
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(body.code, STATE_READ_CODE);
    assert.doesNotMatch(body.error, /fixture detail|state\.json/);
    assert.deepEqual(ui.logs, [STATE_READ_CODE]);
    const message = i18n.t(STATE_READ_KEY);
    assert.notEqual(message, STATE_READ_KEY);
    assert.equal(ui.statusEl.textContent, message);
    assert.equal(ui.statusEl.error, true);
    assert.deepEqual(ui.toasts, [[message, 'error']]);
    assert.deepEqual(ui.downloads, []);
    assert.deepEqual(ui.allocations(), [0, 0]);
    assert.equal(ui.exportBtn.disabled, false);
  }
  f.failState(null);
  const ui = exportButton(f);
  await ui.click();
  assert.equal(ui.response().status, 200);
  assert.equal(ui.downloads.length, 1);
  assert.deepEqual(ui.allocations(), [1, 1]);
  assert.ok(new AdmZip(ui.response().body).getEntry('data/state.json'));
});

const PLAYER_MODE_READ_CODE = 'BACKUP_EXPORT_PLAYER_MODE_READ_FAILED';
const PLAYER_MODE_READ_KEY = 'backup.playerModeReadFailed';
const PLAYER_MODE_ENTRY = 'data/player-mode.json';

function playerModeReadFixture(t) {
  const f = fixture(t);
  const playerFile = path.join(f.dataDir, 'player-mode.json');
  const saved = {
    schemaVersion: 1, mode: 'player', requestMode: 'review', autoplay: false,
    playlists: [{ id: 'collection', title: 'Synthetic saved source', entries: [{ key: 'yt:synthetic' }] }],
    memory: { synthetic: { offsetMs: 250 } },
  };
  const bytes = JSON.stringify({ ...saved, queue: { items: [{ key: 'transient' }] } });
  fs.writeFileSync(playerFile, bytes);
  let fault;
  const fsImpl = { ...f.fsImpl, readFileSync(filename, ...args) {
    if (fault && filename === playerFile) throw Object.assign(new Error('fixture detail ' + playerFile), { code: fault });
    return f.fsImpl.readFileSync(filename, ...args);
  } };
  return { ...f, playerFile, saved, bytes, fsImpl, failPlayer: code => { fault = code; } };
}

test('a verified Player Mode file read failure aborts export but not the summary, and retry preserves the saved data', t => {
  const f = playerModeReadFixture(t);
  const summary = archive.inspectCurrentData(f);
  for (const code of ['EIO', 'EACCES', 'EBUSY', 'ENOENT']) {
    f.failPlayer(code);
    assert.equal(archive.inspectCurrentData(f).counts.savedPlaylists, summary.counts.savedPlaylists);
    assert.throws(() => archive.createBackupBuffer(f), e =>
      e.code === PLAYER_MODE_READ_CODE && !e.message.includes(f.playerFile) && !e.message.includes('fixture detail'));
    assert.equal(fs.readFileSync(f.playerFile, 'utf8'), f.bytes);
  }
  f.failPlayer(null);
  const good = archive.createBackupBuffer(f);
  const zip = new AdmZip(good.buffer);
  assert.deepEqual(JSON.parse(zip.readAsText(PLAYER_MODE_ENTRY)), f.saved);
  assert.ok(zip.getEntry('data/library.json'));
  assert.ok(zip.getEntry('data/playlists.json'));
});

test('a not-yet-created, malformed, or non-regular Player Mode file keeps the existing export behavior', t => {
  const f = playerModeReadFixture(t);
  const assertExcluded = options => {
    const zip = new AdmZip(archive.createBackupBuffer(options).buffer);
    assert.equal(zip.getEntry(PLAYER_MODE_ENTRY), null);
    assert.ok(zip.getEntry('data/playlists.json'));
  };
  fs.rmSync(f.playerFile);
  f.failPlayer('EIO');
  assertExcluded(f);
  f.failPlayer(null);
  fs.writeFileSync(f.playerFile, '{');
  assertExcluded(f);
  fs.rmSync(f.playerFile);
  fs.mkdirSync(f.playerFile);
  assertExcluded(f);
});

test('Player Mode read failure has no ZIP or download in all five locales, and Export can be retried', async t => {
  const f = playerModeReadFixture(t);
  f.failPlayer('EIO');
  const oldLocale = i18n.current();
  t.after(() => i18n.setLocale(oldLocale, { persist: false }));
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    const ui = exportButton(f);
    await ui.click();
    const { status, headers, body } = ui.response();
    assert.equal(status, 503);
    assert.equal(headers.has('content-disposition'), false);
    assert.equal(headers.get('content-type'), 'application/json');
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(body.code, PLAYER_MODE_READ_CODE);
    assert.doesNotMatch(body.error, /fixture detail|player-mode\.json/);
    assert.deepEqual(ui.logs, [PLAYER_MODE_READ_CODE]);
    const message = i18n.catalogs[locale][PLAYER_MODE_READ_KEY];
    assert.equal(ui.statusEl.textContent, message);
    assert.equal(ui.statusEl.error, true);
    assert.deepEqual(ui.toasts, [[message, 'error']]);
    assert.deepEqual(ui.downloads, []);
    assert.deepEqual(ui.allocations(), [0, 0]);
    assert.equal(ui.exportBtn.disabled, false);
  }
  const translations = i18n.LOCALES.map(locale => i18n.catalogs[locale][PLAYER_MODE_READ_KEY]);
  assert.equal(new Set(translations).size, 5);
  f.failPlayer(null);
  const ui = exportButton(f);
  await ui.click();
  assert.equal(ui.response().status, 200);
  assert.equal(ui.downloads.length, 1);
  assert.ok(new AdmZip(ui.response().body).getEntry(PLAYER_MODE_ENTRY));
});
