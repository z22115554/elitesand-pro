'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { classifyImportError, makeRestoreTargetChangedError, toImportTelemetryCode } = require('../server/utils/import-error');
const Core = require('../public/js/missing-audio-core');

const VID = 'abcdefghijk';
const OTHER = 'jklmnopqrs1';
const ID = 'synthetic-library-repair';
const URL = 'https://www.youtube.com/watch?v=' + VID;
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const libraryCode = read('server/services/library-store.js');
const apiCode = read('server/routes/api.js');
const repairCode = read('server/routes/api/audio-restore.js');
const audioCode = read('server/services/audio-processor.js');

function take(source, from, to) {
  const a = source.indexOf(from);
  const b = source.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, from);
  return source.slice(a, b);
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

const original = { id: ID, title: 'Synthetic Library title', artist: 'Synthetic Artist',
  lyrics: '[00:01.00] Synthetic preserved lyric', lyricsType: 'lrc',
  url: URL, videoId: VID, source: 'youtube', filename: 'original-missing.mp3' };

function makeLibrary() {
  const initial = { [ID]: { ...original }, unrelated: { id: 'unrelated' } };
  const writes = [];
  const code = `
    let library = Object.assign(Object.create(null), initial);
    let _entryCount = Object.keys(initial).length, _beforeRemovalListener;
    const _audioRepairOwners = new Map();
    const _dirtyEntryIds = new Set(), _hydrated = new Set(), _lyricsCheck = new Set();
    const _japaneseMemo = new Map(), _lyricLevels = new Map(), _pendingLyricDeletes = new Set();
    const LYRIC_FIELDS = ['lyrics', 'parsedLyrics'];
    const sanitizeTrack = (track) => ({ ...track });
    const hydrate = () => {}, markLyricsTouched = () => {}, markDirty = () => {};
    const scheduleSave = () => writes.push(Object.keys(library).sort()), noteAudioSnapshot = () => {};
    ${take(libraryCode, 'function forgetLyricsState(id)', 'const libraryDiskStore =')}
    ${take(libraryCode, 'function rememberImport(track)', '/**\n * 這首是不是日文歌')}
    ${libraryCode.includes('function captureAudioRepairTarget(')
      ? take(libraryCode, 'function captureAudioRepairTarget(', '/**\n * 只取中繼資料') : ''}
    ${take(libraryCode, 'function remove(id)', '/**\n * 清理已下載音檔')}
    libraryStore = {
      clear, remove, rememberImport, updateMeta,
      captureAudioRepairTarget: typeof captureAudioRepairTarget === 'function' ? captureAudioRepairTarget : undefined,
      countOwners: () => _audioRepairOwners.size,
      getEntry: (id) => library[id] || null, peekEntry: (id) => library[id] || null,
      recoveryUrlFor: (entry) => entry.url,
      audioExists: (name) => name === 'existing.mp3',
      findByIdentity: () => null, keys: () => Object.keys(library).sort(),
      setBeforeRemoval: (fn) => { _beforeRemovalListener = fn; },
    };
  `;
  // Prefer the real removal and entry ownership code, with only durable IO hooked.
  const context = { initial, writes, libraryStore: {} };
  vm.runInNewContext(code, context);
  return { libraryStore: context.libraryStore, writes };
}

const extractVideoId = (url) => {
  const match = String(url).match(/watch\?v=([\w-]{11})/);
  return match?.[1] || null;
};
function makeFixture({ waitBeforeStart = false, joined = false } = {}) {
  const { libraryStore, writes } = makeLibrary();
  const downloadHasBegun = deferred(), completedDownload = deferred(), start = deferred();
  const routeResultHeld = deferred(), signal = { aborted: false };
  if (joined === 'cache') libraryStore.rememberImport({ id: VID, title: 'Cached fixture', filename: 'existing.mp3' });
  const auth = { checks: 0 };
  const calls = { download: 0, rename: 0, finalizeLease: 0, verifyAudio: 0, delete: 0, restore: [], features: 0, outcomes: [] };
  const audioRestore = {
    snapshotEntry(id) { const entry = libraryStore.peekEntry(id); return entry ? { ...entry } : null; },
    applyRestoredAudio(id, data) {
      assert.ok(libraryStore.peekEntry(id));
      calls.restore.push(id);
      libraryStore.updateMeta(id, { filename: data.filename });
      return { trackId: id };
    },
  };
  const importing = {
    require(name) {
      if (name === './audio-restore') return audioRestore;
      if (name === './library-store') return libraryStore;
      if (name === '../utils/import-error') return { makeRestoreTargetChangedError };
      throw new Error('Unexpected module: ' + name);
    },
    path, extractVideoId, downloadsDir: '/synthetic',
    log: { info() {}, warn() {}, perf() {} },
    isYouTubeUrl: (value) => !!extractVideoId(value),
    parseYouTubeUrl: (url) => ({ url }),
    liveImportScope: () => 'synthetic-anonymous',
    registerRequestController: () => ({ signal }),
    clearRequestController() {},
    importCacheKey: (id) => id,
    duplicateImports: new Map(),
    activeImports: joined === 'merge'
      ? new Map([[VID, { scope: 'synthetic-anonymous', promise: start.promise.then(() => ({ id: VID, filename: 'existing.mp3', title: 'Shared fixture' })) }]])
      : new Map(),
    async runLiveYouTube(_options, _scope, callback) {
      if (waitBeforeStart) await start.promise;
      return callback([]);
    },
    throwIfCancelled(signal) { if (signal?.aborted) throw Object.assign(new Error('cancelled'), { code: 'IMPORT_CANCELLED' }); },
    takePrefetchedInfo: () => null, DURATION_TOLERANCE: 5,
    LyricsEngine: { search: async () => null, resolveOriginalArtist: async () => null },
    fs: {
      lstatSync(file) {
        if (file !== path.join('/synthetic', 'existing.mp3')) throw new Error('Missing fixture audio');
        return { isFile: () => true, size: 42 };
      },
      unlinkSync() { calls.delete++; throw new Error('Cannot remove an uncertain file'); },
    },
    Audio: null,
  };
  // Exercise the real cache check, with only its filesystem access replaced.
  vm.runInNewContext(take(audioCode, 'function usableAudioStat(', 'class ImportCancelledError') +
    'Audio = class {\n' + take(audioCode, '  static async processYouTube(', '  /**\n   * 播放模式：抓一首歌到播放暫存') +
    take(audioCode, '  static async _processYouTube(', '  // 翻唱偵測') + '\n};', importing);
  Object.assign(importing.Audio, {
    downloadWithMetadata() {
      calls.download++;
      downloadHasBegun.resolve();
      return {
        metadata: Promise.resolve({ id: VID, title: 'Synthetic provider title', duration: 180 }),
        completed: completedDownload.promise,
        completeTempImport: () => { calls.finalizeLease++; },
      };
    },
    resolveTrackIdentity: () => ({ artist: 'Synthetic provider artist', title: 'Synthetic provider title', confidence: 0.95 }),
    detectCover: () => false,
    shouldResolveAppleMetadata: () => false,
    measureLoudnessQueued: async () => -14,
    renameToReadableFilename() { calls.rename++; return 'new-output.mp3'; },
    requireDownloadedAudio() { calls.verifyAudio++; },
  });

  const repairApi = { libraryStore, extractVideoId, audioRestore };
  vm.runInNewContext(take(repairCode, 'function validateRestoreTarget(', 'function discard(file)'), repairApi);
  let route;
  const Admission = deferred();
  vm.runInNewContext(take(apiCode, "router.post('/youtube',", "router.post('/youtube/cancel',"), {
    router: { post(endpoint, _pin, action) { assert.equal(endpoint, '/youtube'); route = action; } },
    requirePin() {},
    liveYouTubeAuth() { auth.checks++; return {}; },
    isYouTubeUrl: (value) => !!extractVideoId(value),
    require(name) { assert.equal(name, './api/audio-restore'); return repairApi; },
    usageTelemetry: { recordFeature() { calls.features++; }, recordOutcome(...args) { calls.outcomes.push(args); } },
    libraryStore, log: { warn() {}, info() {}, perf() {}, error() {} },
    AudioProcessor: { async processYouTube(url, options) {
      Admission.resolve(options);
      const result = await importing.Audio.processYouTube(url, options);
      if (joined === 'cache') {
        assert.equal(result.cacheHit, true);
        routeResultHeld.resolve();
        await start.promise;
      }
      return result;
    } },
    sanitizeTrack: value => ({ ...value }), canUseLiveAuth: () => false,
    classifyImportError, toImportTelemetryCode, makeRestoreTargetChangedError,
  });

  async function submit({ restore = true, id = ID } = {}) {
    let status = 200, body;
    await route({ body: { url: URL, ...(restore ? { restoreTrackId: id } : {}) } }, {
      status(value) { status = value; return this; },
      json(value) { body = value; return this; },
    });
    return { status, body };
  }
  return { libraryStore, writes, calls, auth, submit, Admission, start, downloadHasBegun, routeResultHeld,
    cancel: () => { signal.aborted = true; },
    fail: completedDownload.reject,
    finish: () => completedDownload.resolve({ filePath: '/synthetic/' + VID + '.mp3', outputDir: '/synthetic' }),
  };
}

test('actual admitted repair does not become an ordinary import when the target was cleared before the worker starts', async () => {
  const f = makeFixture({ waitBeforeStart: true });
  const pending = f.submit();
  await f.Admission.promise;
  assert.equal(f.libraryStore.clear(), true);
  f.finish(); // also lets the exact old implementation settle
  f.start.resolve();
  const response = await pending;
  assert.equal(response.status, 409);
  assert.equal(response.body.code, 'RESTORE_TARGET_CHANGED');
  assert.deepEqual([...f.libraryStore.keys()], []);
  assert.equal(f.calls.download, 0);
  assert.equal(f.calls.finalizeLease, 0);
  assert.equal(f.auth.checks, 1);
});

test('clearing Library during download stays cleared: no rename, new record or re-link; known lease ends once', async () => {
  const f = makeFixture();
  const pending = f.submit();
  await f.downloadHasBegun.promise;
  assert.equal(f.libraryStore.clear(), true);
  f.finish();
  const response = await pending;
  assert.equal(response.status, 409);
  assert.equal(response.body.code, 'RESTORE_TARGET_CHANGED');
  assert.deepEqual([...f.libraryStore.keys()], []);
  assert.equal(f.calls.rename, 0);
  assert.equal(f.calls.verifyAudio, 0);
  assert.equal(f.calls.delete, 0);
  assert.equal(f.calls.finalizeLease, 1);
  assert.deepEqual(f.calls.restore, []);
  assert.deepEqual(f.calls.outcomes, []);
});

test('same ID recreated and same entry with changed source both reject the old repair', async () => {
  for (const mode of ['same ID recreation', 'changed source']) {
    const f = makeFixture();
    const pending = f.submit();
    await f.downloadHasBegun.promise;
    if (mode === 'same ID recreation') {
      assert.equal(f.libraryStore.remove(ID), true);
      f.libraryStore.rememberImport({ ...original });
    } else {
      f.libraryStore.updateMeta(ID, { url: URL.replace(VID, OTHER), videoId: OTHER });
    }
    const latest = f.libraryStore.peekEntry(ID);
    f.finish();
    assert.equal((await pending).body.code, 'RESTORE_TARGET_CHANGED', mode);
    assert.equal(f.libraryStore.peekEntry(ID), latest);
    assert.equal(f.calls.rename, 0);
    assert.equal(f.calls.finalizeLease, 1);
  }
});

test('unchanged lifetime, normal metadata edits, and failed clear still allow the confirmed repair', async () => {
  const f = makeFixture();
  const pending = f.submit();
  await f.downloadHasBegun.promise;
  f.libraryStore.setBeforeRemoval(() => false);
  assert.equal(f.libraryStore.clear(), false);
  f.libraryStore.updateMeta(ID, { title: 'User corrected title' });
  f.finish();
  const response = await pending;
  assert.equal(response.body.success, true);
  assert.equal(response.body.track.title, 'User corrected title');
  assert.equal(response.body.track.lyrics, original.lyrics);
  assert.deepEqual(f.calls.restore, [ID]);
  assert.equal(f.calls.rename, 1);
  assert.equal(f.calls.finalizeLease, 1);
  assert.equal(f.libraryStore.countOwners(), 0);
});

test('real shared and cache result paths only re-link a still-owned entry', { timeout: 5000 }, async () => {
  for (const [joined, stale] of [['merge', true], ['merge', false], ['cache', true], ['cache', false]]) {
    const f = makeFixture({ joined });
    const pending = f.submit();
    // A failed cache check can return an error or try a download before the
    // fixture releases the route. Report either outcome instead of deadlocking.
    const ready = joined === 'cache' ? f.routeResultHeld.promise : f.Admission.promise;
    const stage = await Promise.race([
      ready.then(() => 'ready'),
      pending.then(({ status }) => 'early HTTP ' + status),
      f.downloadHasBegun.promise.then(() => 'unexpected download'),
    ]);
    assert.equal(stage, 'ready');
    if (stale) {
      f.libraryStore.clear();
      f.libraryStore.rememberImport({ ...original, filename: 'existing.mp3' });
    } else {
      f.libraryStore.updateMeta(ID, { filename: 'existing.mp3' });
    }
    f.start.resolve();
    const response = await pending;
    if (stale) {
      assert.equal(response.status, 409);
      assert.equal(response.body.code, 'RESTORE_TARGET_CHANGED');
      assert.deepEqual(f.calls.restore, []);
    } else {
      assert.equal(response.body.success, true);
      assert.deepEqual(f.calls.restore, [ID]);
    }
    assert.equal(f.calls.download, 0);
    assert.equal(f.calls.finalizeLease, 0);
    assert.equal(f.libraryStore.countOwners(), 0);
  }
});

test('only in-flight repairs hold a lifetime reference; releasing an old one cannot detach its replacement', () => {
  const { libraryStore: store } = makeLibrary();
  const first = store.captureAudioRepairTarget(ID), second = store.captureAudioRepairTarget(ID);
  assert.equal(store.countOwners(), 1);
  first.release();
  assert.equal(first.isCurrent(), false);
  assert.equal(second.isCurrent(), true);
  assert.equal(store.remove(ID), true);
  assert.equal(second.isCurrent(), false);
  store.rememberImport({ ...original });
  const next = store.captureAudioRepairTarget(ID);
  second.release();
  second.release();
  assert.equal(next.isCurrent(), true);
  assert.equal(store.countOwners(), 1);
  next.release();
  assert.equal(store.countOwners(), 0);
});

test('ordinary import may add a song after clear; genuine download failure keeps its existing error', async () => {
  const f = makeFixture();
  const pending = f.submit({ restore: false });
  await f.downloadHasBegun.promise;
  f.libraryStore.clear();
  f.finish();
  const response = await pending;
  assert.equal(response.body.success, true);
  assert.deepEqual([...f.libraryStore.keys()], [VID]);
  assert.deepEqual(f.calls.restore, []);
  const disk = makeFixture();
  const failed = disk.submit();
  await disk.downloadHasBegun.promise;
  disk.fail(Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' }));
  const rejected = await failed;
  assert.equal(rejected.body.code, 'DISK_FULL');
  assert.equal(rejected.status, 507);
  assert.equal(disk.libraryStore.peekEntry(ID).filename, original.filename);
  assert.equal(disk.libraryStore.countOwners(), 0);
  const cancelled = makeFixture({ waitBeforeStart: true });
  const cancelling = cancelled.submit();
  await cancelled.Admission.promise;
  cancelled.cancel();
  cancelled.finish();
  cancelled.start.resolve();
  assert.equal((await cancelling).body.code, 'IMPORT_CANCELLED');
  assert.equal(cancelled.calls.download, 0);
  assert.deepEqual(cancelled.calls.restore, []);
  assert.equal(cancelled.libraryStore.countOwners(), 0);
});

test('repair target changed status is specific, local-only, and has a translated notice', () => {
  const details = classifyImportError(makeRestoreTargetChangedError(), {});
  assert.equal(details.status, 409);
  assert.equal(details.code, 'RESTORE_TARGET_CHANGED');
  assert.equal(details.technical, '');
  assert.equal(toImportTelemetryCode(details.code), null);
  assert.equal(Core.classifyFailure({ code: details.code }), 'target-changed');
  const row = read('public/js/i18n-auto.js').split('\n').find((line) => line.includes(JSON.stringify(details.message)));
  assert.ok(row);
  const translations = JSON.parse(row.slice(row.indexOf('['), row.lastIndexOf(']') + 1));
  assert.equal(new Set(translations).size, 5);
});

test('a real ordinary joiner of an obsolete repair gets a truthful manual-retry result; no second download happens automatically', async () => {
  const f = makeFixture();
  const repair = f.submit();
  await f.downloadHasBegun.promise;
  const ordinary = f.submit({ restore: false });
  assert.equal(f.libraryStore.clear(), true);
  f.finish();
  const [old, joined] = await Promise.all([repair, ordinary]);
  assert.equal(old.body.code, 'RESTORE_TARGET_CHANGED');
  assert.equal(joined.status, 409);
  assert.equal(joined.body.code, 'SHARED_AUDIO_REPAIR_ENDED');
  assert.equal(joined.body.retryable, true);
  assert.match(joined.body.error, /共用/);
  assert.doesNotMatch(joined.body.error, /已清空|已移除|更換/);
  assert.equal(f.calls.download, 1);
  assert.deepEqual([...f.libraryStore.keys()], []);
  assert.deepEqual(f.calls.outcomes, []);
  const explicitRetry = await f.submit({ restore: false });
  assert.equal(explicitRetry.body.success, true);
  assert.equal(f.calls.download, 2);
  assert.deepEqual([...f.libraryStore.keys()], [VID]);
});

test('a different still-valid repair sharing the video can explicitly retry; own retired targets keep the original reason', async () => {
  const otherId = 'second-valid-repair';
  for (const alsoRetired of [false, true]) {
    const f = makeFixture();
    f.libraryStore.rememberImport({ ...original, id: otherId, title: 'Independent second song record' });
    const repair = f.submit();
    await f.downloadHasBegun.promise;
    const joined = f.submit({ id: otherId });
    assert.equal(f.libraryStore.remove(ID), true);
    if (alsoRetired) assert.equal(f.libraryStore.remove(otherId), true);
    f.finish();
    const [a, b] = await Promise.all([repair, joined]);
    assert.equal(a.body.code, 'RESTORE_TARGET_CHANGED');
    assert.equal(b.body.code, alsoRetired ? 'RESTORE_TARGET_CHANGED' : 'SHARED_AUDIO_REPAIR_ENDED');
    assert.equal(f.calls.download, 1);
    assert.deepEqual(f.calls.restore, []);
    if (!alsoRetired) {
      assert.equal(f.libraryStore.peekEntry(otherId).filename, original.filename);
      const manual = await f.submit({ id: otherId });
      assert.equal(manual.body.success, true);
      assert.equal(manual.body.restore.trackId, otherId);
      assert.equal(f.calls.download, 2);
      assert.deepEqual(f.calls.restore, [otherId]);
    }
    assert.equal(f.libraryStore.countOwners(), 0);
  }
});

test('healthy ordinary/same-target repair joins remain successful and other producer errors retain original codes', async () => {
  for (const failing of [false, true]) {
    const f = makeFixture();
    const repair = f.submit();
    await f.downloadHasBegun.promise;
    const ordinary = f.submit({ restore: false });
    const same = f.submit();
    if (failing) f.fail(Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' }));
    else f.finish();
    const responses = await Promise.all([repair, ordinary, same]);
    assert.equal(f.calls.download, 1);
    for (const response of responses) {
      if (failing) {
        assert.equal(response.status, 507);
        assert.equal(response.body.code, 'DISK_FULL');
      } else assert.equal(response.body.success, true);
    }
    assert.deepEqual(f.calls.restore, failing ? [] : [ID]);
    assert.equal(f.libraryStore.countOwners(), 0);
  }
});

test('shared dependency error is local-only and translated without saying the joiner target was removed', () => {
  const details = classifyImportError(Object.assign(new Error('synthetic shared failure'), { code: 'SHARED_AUDIO_REPAIR_ENDED' }), {});
  assert.equal(details.status, 409);
  assert.equal(details.code, 'SHARED_AUDIO_REPAIR_ENDED');
  assert.equal(details.retryable, true);
  assert.equal(details.technical, '');
  assert.equal(toImportTelemetryCode(details.code), null);
  assert.equal(Core.classifyFailure({ code: details.code }), 'shared-repair-ended');
  const row = read('public/js/i18n-auto.js').split('\n').find((line) => line.includes(JSON.stringify(details.message)));
  assert.ok(row);
  const translations = JSON.parse(row.slice(row.indexOf('['), row.lastIndexOf(']') + 1));
  assert.equal(new Set(translations).size, 5);
});
