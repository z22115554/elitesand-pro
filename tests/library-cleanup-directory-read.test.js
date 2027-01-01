'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const i18n = require('../public/js/i18n');
const CODE = 'directory_read_failed';
const KEY = 'library.cleanup.directoryReadFailed';

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function excerpt(src, from, to) {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return src.slice(start, end);
}

function fixture() {
  const records = {
    eligible: { id: 'eligible', filename: 'eligible.wav', url: 'online' },
    live: { id: 'live', filename: 'live.wav', url: 'online' },
    new: { id: 'new', filename: 'new.wav', url: 'online' },
  };
  let directoryFault, unlinkFault, previewSeq = 0;
  const stat = (ino, size) => ({ dev: 1, ino, size, mtimeMs: 1, ctimeMs: 1, isFile: () => true });
  const files = new Map([['eligible.wav', stat(2, 100)], ['live.wav', stat(3, 200)]]);
  const calls = { reads: 0, attempts: [], removed: [], broadcasts: [], summaries: 0, notifications: 0, warnings: [] };
  const logger = { warn: (...a) => calls.warnings.push(...a), info() {} };
  const fail = code => Object.assign(new Error('injected hidden source path'), { code });
  const fsImpl = {
    existsSync: () => directoryFault !== 'ENOENT',
    readdirSync() {
      calls.reads++;
      if (directoryFault) throw fail(directoryFault);
      return [...files.keys()];
    },
    lstatSync(file) { return files.get(path.basename(file)); },
    unlinkSync(file) {
      const name = path.basename(file);
      calls.attempts.push(name);
      if (unlinkFault) throw fail(unlinkFault);
      files.delete(name);
      calls.removed.push(name);
    },
  };
  const source = read('server/services/library-store.js');
  const storeDeps = {
    '../utils/youtube-url': { isYouTubeUrl: url => url === 'online' },
    './bgm-playlist': { list: () => [] },
    './saved-playlists': { list: () => [] },
    './import-temp-registry': { getEntries: () => ({}) },
  };
  const store = vm.runInNewContext(
    excerpt(source, 'function collectMediaFilenames(', '/** 分離中') +
    excerpt(source, 'function cleanupFileVersion(', "require('../utils/exit-hooks').onExit(") +
    '({ cleanupAudio, collectMediaFilenames });',
    {
      fs: fsImpl, path, library: records, log: logger, DOWNLOADS_DIR: '/synthetic-downloads',
      require(id) { assert.ok(Object.hasOwn(storeDeps, id)); return storeDeps[id]; },
      noteAudioSnapshot() {}, markDirty: assert.fail, scheduleSave: assert.fail,
    },
  );
  const handlers = new Map();
  vm.runInNewContext(excerpt(read('server/routes/handlers/library.js'),
    '  let cleanupPreview = null;', "  socket.on('savedPlaylists:get'"), {
    socket: { on(name, fn) { handlers.set(name, fn); } }, randomUUID: () => 'local-' + ++previewSeq,
    getPracticeCleanupClaims: () => [], log: logger, ctx: {}, playState: { playlist: [records.live], currentTrack: records.live }, io: {},
    libraryStore: { ...store, getProcessingMediaFilenames: () => new Set(),
      getLibrarySummary() { calls.summaries++; return []; } },
    emitToControlClients(_io, event) { calls.broadcasts.push(event); },
    onLibraryChanged() { calls.notifications++; },
  });
  return {
    calls,
    fault(code) { directoryFault = code; },
    failUnlink(code) { unlinkFault = code; },
    addUnpreviewed() { files.set('new.wav', stat(4, 300)); },
    request(name, payload) {
      let result;
      handlers.get(name)(payload, value => { result = value; });
      return JSON.parse(JSON.stringify(result));
    },
  };
}
const preview = f => f.request('library:cleanupAudioPreview', null);
const apply = (f, previewId) => f.request('library:cleanupAudio', { previewId });
const expected = { ok: false, error: CODE };

test('whole directory read failure issues no preview, retires the previous confirmation, and leaves media untouched', () => {
  for (const code of ['EIO', 'EACCES', 'EBUSY']) {
    const f = fixture();
    const previous = preview(f);
    assert.equal(previous.deleted, 1);
    f.fault(code);
    assert.deepEqual(preview(f), expected);
    assert.deepEqual(apply(f, previous.previewId), { ok: false, error: 'preview_required' });
    assert.deepEqual(f.calls.attempts, []);
    assert.deepEqual(f.calls.broadcasts, []);
    assert.equal(f.calls.summaries, 0);
    assert.ok(!f.calls.warnings.some(s => s.includes('hidden source path')));
  }
});

test('confirmed cleanup with inaccessible directory reports failure, consumes its preview, and retries only after a fresh preview', () => {
  const f = fixture();
  const ready = preview(f);
  f.fault('EACCES');
  assert.deepEqual(apply(f, ready.previewId), expected);
  assert.deepEqual(f.calls.attempts, []);
  assert.deepEqual(f.calls.broadcasts, []);
  assert.equal(f.calls.summaries, 0);
  assert.equal(f.calls.notifications, 0);
  f.fault(null);
  assert.deepEqual(apply(f, ready.previewId), { ok: false, error: 'preview_required' });
  const fresh = preview(f);
  f.addUnpreviewed();
  const retry = apply(f, fresh.previewId);
  assert.equal(retry.ok, true);
  assert.equal(retry.deleted, 1);
  assert.equal(retry.freedBytes, 100);
  assert.deepEqual(f.calls.removed, ['eligible.wav']);
  assert.deepEqual(f.calls.broadcasts, ['library:list']);
  assert.equal(f.calls.notifications, 1);
});

test('genuinely absent directory is a legitimate zero; individual unlink failure remains an unaffected per-file condition', () => {
  const f = fixture();
  f.fault('ENOENT');
  const empty = preview(f);
  assert.equal(empty.ok, true);
  assert.equal(empty.deleted, 0);
  assert.equal(apply(f, empty.previewId).ok, true);
  assert.deepEqual(f.calls.attempts, []);
  f.fault(null);
  const ready = preview(f);
  f.failUnlink('EBUSY');
  assert.equal(apply(f, ready.previewId).ok, true);
  assert.deepEqual(f.calls.attempts, ['eligible.wav']);
  assert.deepEqual(f.calls.removed, []);
});

function panel(f, beforeApply) {
  const source = read('public/js/media-library.js');
  const key = source.includes('  function reportCleanupDirectoryFailure(')
    ? '  function reportCleanupDirectoryFailure(' : "  if (btnCleanup) btnCleanup.addEventListener(";
  const toasts = [], requests = [];
  let click, confirms = 0;
  vm.runInNewContext(excerpt(source, key, '  if (btnClear)'), {
    btnCleanup: { addEventListener(event, fn) { assert.equal(event, 'click'); click = fn; } },
    SocketClient: { sendWithCallback(name, payload, cb) { requests.push(name); cb(f.request(name, payload)); } },
    window: { DangerConfirm: { async request() { confirms++; beforeApply?.(); return true; } } },
    toast: (...args) => toasts.push(args), tx: i18n.t, tr: String,
  });
  return { click, toasts, requests, confirms: () => confirms };
}

test('preview and apply both show an actionable localized error, with no confirmation after a failed preview', async t => {
  const old = i18n.current();
  t.after(() => i18n.setLocale(old, { persist: false }));
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    const failedPreview = fixture();
    failedPreview.fault('EIO');
    const p = panel(failedPreview);
    await p.click();
    assert.equal(p.confirms(), 0);
    assert.deepEqual(p.requests, ['library:cleanupAudioPreview']);
    const localized = i18n.catalogs[locale][KEY];
    assert.ok(localized);
    assert.deepEqual(p.toasts, [[localized, 'error']]);

    const failedApply = fixture();
    const q = panel(failedApply, () => failedApply.fault('EBUSY'));
    await q.click();
    assert.equal(q.confirms(), 1);
    assert.deepEqual(q.requests, ['library:cleanupAudioPreview', 'library:cleanupAudio']);
    assert.deepEqual(q.toasts, [[localized, 'error']]);
    assert.deepEqual(failedApply.calls.removed, []);
  }
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale][KEY])).size, 6);
});
