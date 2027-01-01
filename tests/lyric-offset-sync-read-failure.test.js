'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = file => fs.readFileSync(path.join(root, file), 'utf8');
const serviceSource = source('server/services/lyric-offset-sync.js');
const apiSource = source('server/routes/api/system.js');
const settingsSource = source('public/js/lyric-offset-sync-settings.js');
const dictionary = source('public/js/i18n.js');
const endpoint = '/lyric-offset-sync/settings';
const videoId = 'SYNTH000001';
const suggestion = { suggestedOffsetMs: 50, sampleCount: 3 };
// The service itself is loaded without making any real connection or reading user data.
const config = { lyricOffsetEndpoint: 'https://offset.example.invalid/v1' };

function fixture(t, { initial = 'off', fault = null, eulaAccepted = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-offset-read-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filename = path.join(dir, 'lyric-offset-sync.json');
  const original = initial === 'malformed' ? '{'
    : JSON.stringify({
      schemaVersion: 1, enabled: initial === 'on',
      localSecret: initial === 'on' ? '7'.repeat(64) : null, backfillDone: true,
    });
  if (initial !== 'missing') fs.writeFileSync(filename, original);
  const requests = [], warnings = [];
  let attemptedReads = 0, attemptedWrites = 0, attemptedRenames = 0;
  const checkedFs = {
    ...fs,
    readFileSync(name, ...args) {
      assert.equal(name, filename);
      attemptedReads++;
      if (fault) throw Object.assign(new Error('synthetic path marker, not safe for logs'), { code: fault });
      return fs.readFileSync(name, ...args);
    },
    writeFileSync(...args) { attemptedWrites++; return fs.writeFileSync(...args); },
    renameSync(...args) { attemptedRenames++; return fs.renameSync(...args); },
  };
  const stubs = {
    crypto: require('node:crypto'), fs: checkedFs, path, 'node-fetch': () => assert.fail('unexpected external fetch'),
    '../utils/load-config': config, '../utils/app-paths': { dataDir: dir },
    '../utils/app-version': { APP_VERSION: '0', appUserAgent: () => 'inert-test' },
    './eula-store': { isAccepted: () => false }, '../utils/logger': { createLogger: () => ({}) },
  };
  const module = { exports: {} };
  vm.runInNewContext(serviceSource, {
    module, require(name) { assert.ok(Object.hasOwn(stubs, name), name); return stubs[name]; },
    process: { pid: process.pid }, Buffer, AbortController, setTimeout, clearTimeout, setImmediate,
  });
  const makeService = () => module.exports.createLyricOffsetSync({
    dataDir: dir, fs: checkedFs, config, eulaAccepted: () => eulaAccepted, randomBytes: () => Buffer.alloc(32, 5),
    log: { info() {}, warn(...args) { warnings.push(args.join(' ')); } },
    fetch: async (_url, options) => {
      requests.push(options.method);
      return { ok: true, status: 200, json: async () => suggestion };
    },
  });
  return {
    sync: makeService(), makeService, requests, warnings, original,
    reads: () => attemptedReads, writes: () => attemptedWrites, renames: () => attemptedRenames,
    contents: () => fs.readFileSync(filename, 'utf8'), entries: () => fs.readdirSync(dir),
    recover() { fault = null; },
  };
}

function settingsRoutes(lyricOffsetSync) {
  const first = apiSource.indexOf("router.get('" + endpoint + "'");
  const last = apiSource.indexOf('\n});', apiSource.indexOf("router.post('" + endpoint + "'")) + '\n});'.length;
  assert.ok(first >= 0 && last > first);
  const routes = new Map(), warnings = [];
  const requirePin = () => assert.fail('test invokes only the existing validated handler');
  vm.runInNewContext(apiSource.slice(first, last), {
    lyricOffsetSync, requirePin, log: { warn(message) { warnings.push(message); } },
    router: {
      get(url, fn) { routes.set('GET ' + url, fn); },
      post(url, guard, fn) { assert.equal(guard, requirePin); routes.set('POST ' + url, fn); },
    },
  });
  return {
    warnings,
    request(method, body) {
      let status = 200, data;
      const res = { status(code) { status = code; return res; }, json(value) { data = structuredClone(value); } };
      routes.get(method + ' ' + endpoint)({ body }, res);
      return { status, data };
    },
  };
}

async function assertNoWork(f) {
  assert.strictEqual(await f.sync.getSuggestedOffset(videoId, 'netease:lrc'), null);
  assert.deepEqual(structuredClone(await f.sync.submitOffset({ videoId, offsetMs: 65 })), { skipped: true });
  assert.deepEqual(structuredClone(await f.sync.backfillFromExistingOffsets({ [videoId]: 65 })), { skipped: true });
  assert.deepEqual(f.requests, []);
  assert.equal(f.writes(), 0);
  assert.equal(f.renames(), 0);
  assert.equal(f.contents(), f.original);
  assert.deepEqual(f.entries(), ['lyric-offset-sync.json']);
}

for (const fault of ['EIO', 'EACCES', 'EBUSY']) {
  test(fault + ' reading durable Off preserves bytes, makes no requests, and only explicit settings read can recover', async t => {
    const f = fixture(t, { fault });
    const routes = settingsRoutes(f.sync);
    assert.deepEqual(routes.request('GET'), {
      status: 200, data: { enabled: false, available: false, eulaAccepted: true, settingsReadFailed: true },
    });
    assert.deepEqual(routes.request('POST', { enabled: true }), { status: 500, data: { ok: false, code: 'SAVE_FAILED' } });
    assert.deepEqual(routes.request('POST', { enabled: false }), { status: 500, data: { ok: false, code: 'SAVE_FAILED' } });
    assert.deepEqual(routes.request('POST', {}), { status: 400, data: { ok: false, code: 'INVALID_REQUEST' } });
    await assertNoWork(f);
    assert.equal(f.reads(), 1, 'background work and rejected setting changes do not reread the failed file');
    assert.equal(f.warnings.length, 1);
    assert.ok([...routes.warnings, ...f.warnings].every(line => !line.includes('synthetic path marker')));
    assert.equal(routes.request('GET').data.settingsReadFailed, true, 'a second explicit read may still fail');
    assert.equal(f.reads(), 2);
    assert.equal(f.warnings.length, 1, 'repeated reads do not flood warnings');

    f.recover();
    await assertNoWork(f);
    assert.equal(f.reads(), 2, 'background work does not auto-retry after the fault goes away');
    assert.deepEqual(routes.request('GET'), {
      status: 200, data: { enabled: false, available: true, eulaAccepted: true },
    });
    await assertNoWork(f);
    assert.equal(f.reads(), 3);
    assert.equal(f.makeService().getSettings().enabled, false, 'fresh process authority is still Off');
  });
}

test('read fault first discovered by sharing skips it; verified previous On returns only after fresh settings read', async t => {
  const f = fixture(t, { initial: 'on', fault: 'EIO' });
  await assertNoWork(f);
  assert.equal(f.reads(), 1);
  f.recover();
  await assertNoWork(f);
  assert.deepEqual(settingsRoutes(f.sync).request('GET').data, { enabled: true, available: true, eulaAccepted: true });
  assert.deepEqual(structuredClone(await f.sync.getSuggestedOffset(videoId)), suggestion);
  assert.equal((await f.sync.submitOffset({ videoId, offsetMs: 65 })).ok, true);
  assert.deepEqual(f.requests, ['GET', 'POST'], 'old skipped work is not replayed');
  assert.equal(f.renames(), 0);
  assert.equal(f.contents(), f.original);
});

test('genuine missing or malformed settings and healthy controls keep the existing default, EULA, and explicit toggle contracts', async t => {
  for (const initial of ['missing', 'malformed']) {
    const f = fixture(t, { initial, eulaAccepted: false });
    assert.deepEqual(settingsRoutes(f.sync).request('GET').data, { enabled: true, available: true, eulaAccepted: false });
    assert.equal(f.renames(), 1, 'existing default file initialization remains unchanged');
    assert.equal(JSON.parse(f.contents()).enabled, true);
    assert.strictEqual(await f.sync.getSuggestedOffset(videoId), null);
    assert.equal((await f.sync.submitOffset({ videoId, offsetMs: 65 })).skipped, true);
    assert.deepEqual(f.requests, []);
  }
  const f = fixture(t);
  const routes = settingsRoutes(f.sync);
  assert.equal(routes.request('GET').data.enabled, false);
  assert.equal(routes.request('POST', { enabled: true }).data.settings.enabled, true);
  assert.equal(JSON.parse(f.contents()).enabled, true);
  assert.equal(routes.request('POST', { enabled: false }).data.settings.enabled, false);
  assert.equal(JSON.parse(f.contents()).enabled, false);
  assert.deepEqual(f.requests, []);
});

test('settings UI distinguishes unconfigured service from unreadable settings in all six languages', async () => {
  const keys = [
    'system.lyricOffsetSyncSettingsReadFailed',
    'system.lyricOffsetSyncUnavailable',
    'system.lyricOffsetSyncEnabled',
    'system.lyricOffsetSyncDisabled',
  ];
  const lines = dictionary.split('\n').filter(line => keys.some(key => line.includes("'" + key + "':")));
  assert.equal(lines.length, keys.length);
  const localized = vm.runInNewContext('({' + lines.join('\n') + '})');
  for (const key of keys) {
    assert.equal(localized[key].length, 6);
    assert.equal(new Set(localized[key]).size, 6);
  }
  for (const data of [
    { enabled: false, available: false, eulaAccepted: true, settingsReadFailed: true },
    { enabled: false, available: false, eulaAccepted: true },
    { enabled: true, available: true, eulaAccepted: true },
  ]) {
    const toggle = { checked: true, addEventListener() {} }, status = {}, handlers = {};
    let lang = 0, fetchCalls = 0;
    const elements = {
      'lyric-offset-sync-card': {}, 'lyric-offset-sync-enabled': toggle, 'lyric-offset-sync-status': status,
    };
    vm.runInNewContext(settingsSource, {
      document: { getElementById: id => elements[id] },
      window: { I18n: { t: key => localized[key][lang] }, addEventListener: (name, run) => { handlers[name] = run; } },
      fetch: async url => {
        assert.equal(url, '/api' + endpoint);
        fetchCalls++;
        return { json: async () => data };
      },
      PinAuth: { fetchWithPin: () => assert.fail('settings UI must not POST automatically') },
    });
    await new Promise(setImmediate);
    assert.equal(toggle.disabled, !data.available);
    assert.equal(toggle.checked, data.enabled);
    const key = keys[data.settingsReadFailed ? 0 : data.available ? 2 : 1];
    assert.equal(status.textContent, localized[key][0]);
    for (lang = 1; lang < localized[key].length; lang++) {
      handlers['i18n:change']();
      assert.equal(status.textContent, localized[key][lang]);
      if (data.settingsReadFailed) assert.notEqual(status.textContent, localized[keys[1]][lang]);
    }
    assert.equal(fetchCalls, 1);
  }
});
