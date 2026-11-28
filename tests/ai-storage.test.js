'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path').win32;
const storage = require('../electron/ai-storage');
const { resolveAiStorage, COMPONENTS } = storage;
const { inspectDiskSpace } = require('../server/services/disk-space');

const dataDir = 'C:\\Users\\creator\\AppData\\Roaming\\Elitesand Pro\\data';
const exe = 'D:\\Apps\\Elitesand Pro\\Elitesand Pro.exe';
const config = path.join(dataDir, 'ai-storage.json');
const auto = path.join(dataDir, 'ai-storage-auto.json');

// In-memory Windows-like filesystem: enough for resolveAiStorage and the
// durable JSON writer (open/fsync/rename/link).
function memfs({ existing = [], failCreate = false } = {}) {
  const files = new Map(existing.map(name => [path.join(dataDir, name), '']));
  const dirs = new Set();
  const parents = new Set(failCreate ? [] : ['D:\\Apps', 'F:\\', 'E:\\']);
  let counter = 0;
  const key = p => p.toLowerCase();
  const enoent = () => Object.assign(Error('ENOENT'), { code: 'ENOENT' });
  const eexist = () => Object.assign(Error('EEXIST'), { code: 'EEXIST' });
  const has = p => [...files.keys()].some(k => key(k) === key(p)) || [...dirs, ...parents].some(d => key(d) === key(p));
  const fsImpl = {
    existsSync: has,
    readFileSync(p) { for (const [k, v] of files) if (key(k) === key(p)) return v; throw enoent(); },
    writeFileSync(p, value, options = {}) { if (options.flag === 'wx' && has(p)) throw eexist(); files.set(p, String(value)); },
    linkSync(from, to) { if (has(to)) throw eexist(); files.set(to, fsImpl.readFileSync(from)); },
    renameSync(from, to) { const v = fsImpl.readFileSync(from); files.delete(from); files.set(to, v); },
    unlinkSync(p) { if (!files.delete(p)) throw enoent(); },
    openSync() { return 3; }, fsyncSync() {}, closeSync() {},
    mkdirSync(p) { counter++; dirs.add(p); },
    rmdirSync(p) {
      if (![...files.keys()].every(k => !k.toLowerCase().startsWith(key(p) + '\\'))) throw Object.assign(Error('ENOTEMPTY'), { code: 'ENOTEMPTY' });
      if (!dirs.delete(p)) throw enoent();
    },
  };
  return { fsImpl, files, dirs, created: () => counter };
}
function fixture(options) {
  const m = memfs(options);
  const checks = [];
  const resolve = (extra = {}) => resolveAiStorage(dataDir, {
    platform: 'win32', isPackaged: true, executablePath: exe, fsImpl: m.fsImpl, pathImpl: path,
    checkRoot: async (dir, opts = {}) => { checks.push([dir, !!opts.create]); if (opts.create) m.fsImpl.mkdirSync(dir); return { state: 'ok', reason: 'verified' }; }, ...extra,
  });
  return { ...m, resolve, checks };
}

test('fresh non-system-drive installation creates one private folder, marks it and persists it', async () => {
  const f = fixture();
  const first = await f.resolve();
  assert.equal(first.mode, 'install-drive');
  assert.match(first.directory, /^D:\\Apps\\Elitesand-Pro-AI-[0-9a-f]{12}$/);
  assert.deepEqual(f.checks, [[first.directory, true]]);
  assert.equal(JSON.parse(f.files.get(config)).directory, first.directory);
  assert.ok(f.files.has(path.join(first.directory, '.elitesand-ai-root.json')));
  const after = await f.resolve({ executablePath: 'E:\\New\\Elitesand Pro.exe' });
  assert.equal(after.directory, first.directory);
  assert.equal(after.mode, 'configured');
  assert.equal(f.created(), 1);
});

for (const component of COMPONENTS) {
  test('existing or partial legacy ' + component + ' stays in AppData, no folder, no check', async () => {
    const f = fixture({ existing: [component] });
    assert.deepEqual(await f.resolve(), { directory: dataDir, mode: 'app-data' });
    assert.equal(f.created(), 0);
    assert.equal(f.checks.length, 0);
  });
}

test('same drive, portable/dev, macOS: previous default without any check or prompt', async () => {
  for (const extra of [{ executablePath: 'C:\\Program Files\\Elitesand Pro.exe' }, { isPackaged: false }, { platform: 'darwin' }, { executablePath: '' }, { executablePath: '\\\\server\\share\\app\\Elitesand Pro.exe' }]) {
    const f = fixture();
    assert.deepEqual(await f.resolve(extra), { directory: dataDir, mode: 'app-data' });
    assert.equal(f.created(), 0);
    assert.equal(f.checks.length, 0);
    assert.equal(f.files.has(auto), false);
  }
});

test('failed automatic selection deletes the folder it just created, remembers the failure and never retries', async () => {
  // Reviewer reproduction (repro/leak.js): three starts used to leave three empty folders.
  const f = fixture();
  // The real check creates the folder (with its private ACL) before judging it.
  const unsafe = async (dir, o = {}) => { if (o.create) f.fsImpl.mkdirSync(dir); return { state: 'unsafe', reason: 'owner' }; };
  for (let i = 0; i < 3; i++) {
    const result = await f.resolve({ checkRoot: unsafe });
    assert.equal(result.mode, 'install-drive-unavailable');
    assert.equal(result.directory, dataDir);
  }
  assert.equal(f.created(), 1, 'only the first start attempts a folder');
  assert.equal(f.dirs.size, 0, 'no empty folder is left behind');
  assert.equal(JSON.parse(f.files.get(auto)).failed, true);
  assert.equal(f.files.has(config), false);
});

test('a folder that is not empty after securing is not deleted (only our own empty folder is)', async () => {
  const f = fixture();
  const result = await f.resolve({ checkRoot: async (dir) => { f.fsImpl.mkdirSync(dir); f.files.set(dir + '\\planted.dll', 'x'); return { state: 'unsafe', reason: 'not-empty' }; } });
  assert.equal(result.mode, 'install-drive-unavailable');
  assert.equal(f.dirs.size, 1, 'rmdir is not recursive: a non-empty folder stays');
});

test('a folder that already exists is refused and never deleted or adopted', async () => {
  const f = fixture();
  const result = await f.resolve({ checkRoot: async (dir) => { f.dirs.add(dir); return { state: 'unsafe', reason: 'exists' }; } });
  assert.equal(result.mode, 'install-drive-unavailable');
  assert.equal(f.dirs.size, 1, 'the pre-existing folder is left alone');
  assert.equal(JSON.parse(f.files.get(auto)).failed, true);
});

test('an undecided check (timeout) is retried on later starts, then stops with its own state; success clears it', async () => {
  const f = fixture();
  const timeout = async () => ({ state: 'transient', reason: 'timeout' });
  const modes = [];
  for (let i = 0; i < 5; i++) modes.push((await f.resolve({ checkRoot: timeout })).mode);
  assert.deepEqual(modes, ['install-drive-unavailable', 'install-drive-unavailable', 'install-drive-unchecked', 'install-drive-unchecked', 'install-drive-unchecked']);
  assert.equal(JSON.parse(f.files.get(auto)).transient, storage.MAX_TRANSIENT_ATTEMPTS);
  assert.equal(JSON.parse(f.files.get(auto)).failed, undefined, 'never recorded as a final verdict');
  assert.equal(f.files.has(config), false);
  // 重新檢查: tries again now; success creates the folder and clears the record.
  const retry = await storage.retryAutoSelection(dataDir, { executablePath: exe, fsImpl: f.fsImpl, pathImpl: path,
    checkRoot: async (dir, o = {}) => { if (o.create) f.fsImpl.mkdirSync(dir); return { state: 'ok', reason: 'verified' }; } });
  assert.equal(retry.ok, true);
  assert.equal(retry.mode, 'install-drive');
  assert.equal(f.files.has(auto), false);
  assert.match(JSON.parse(f.files.get(config)).directory, /Elitesand-Pro-AI-/);
});

test('an undecided check followed by a working one on the next start selects normally', async () => {
  const f = fixture();
  assert.equal((await f.resolve({ checkRoot: async () => ({ state: 'transient', reason: 'spawn' }) })).mode, 'install-drive-unavailable');
  assert.equal((await f.resolve()).mode, 'install-drive');
  assert.equal(f.files.has(auto), false);
});

test('retry never moves users whose default location already has components', async () => {
  const f = fixture({ existing: ['ai-runtime'] });
  f.files.set(auto, JSON.stringify({ transient: 3 }));
  const retry = await storage.retryAutoSelection(dataDir, { executablePath: exe, fsImpl: f.fsImpl, pathImpl: path, checkRoot: async () => assert.fail('no check') });
  assert.equal(retry.mode, 'app-data');
  assert.equal(f.files.has(auto), false);
});

test('a missing install drive parent is not created', async () => {
  const f = fixture({ failCreate: true });
  assert.equal((await f.resolve()).mode, 'install-drive-unavailable');
  assert.equal(JSON.parse(f.files.get(auto)).failed, true);
  assert.equal(f.created(), 0);
});

test('a configured folder that fails its check is not used, but its record is kept', async () => {
  for (const verdict of [{ state: 'missing', reason: 'folder' }, { state: 'unsafe', reason: 'owner' }, { state: 'transient', reason: 'timeout' }]) {
    const f = fixture();
    f.files.set(config, JSON.stringify({ directory: 'E:\\External\\Elitesand-Pro-AI-x' }));
    const result = await f.resolve({ checkRoot: async () => verdict });
    assert.equal(result.mode, 'unsafe-configured');
    assert.equal(result.directory, dataDir, 'the server only ever gets a verified folder');
    assert.equal(result.issue, verdict.state);
    assert.equal(result.configured, 'E:\\External\\Elitesand-Pro-AI-x');
    assert.equal(JSON.parse(f.files.get(config)).directory, 'E:\\External\\Elitesand-Pro-AI-x');
    assert.equal(f.created(), 0);
  }
});

test('recovery: recheck, switch to the default and switch back never delete and keep the other location', async () => {
  const f = fixture();
  const external = 'E:\\External\\Elitesand-Pro-AI-x';
  f.files.set(config, JSON.stringify({ directory: external, backup: null, known: [external] }));
  const opts = { fsImpl: f.fsImpl, pathImpl: path };
  assert.deepEqual(await storage.recheckConfigured(dataDir, { ...opts, checkRoot: async () => ({ state: 'transient', reason: 'timeout' }) }), { state: 'transient', reason: 'timeout' });
  assert.equal((await storage.recheckConfigured(dataDir, { ...opts, checkRoot: async () => ({ state: 'ok', reason: 'verified' }) })).state, 'ok');
  const switched = storage.useDefaultLocation(dataDir, opts);
  assert.equal(switched.directory, dataDir);
  assert.equal(switched.backup, external, 'the left location stays recorded as the other copy');
  assert.ok(switched.known.includes(external));
  // Switching back to the recorded one swaps them.
  const back = await storage.chooseLocation(dataDir, external, { ...opts, checkRoot: async () => ({ state: 'ok', reason: 'verified' }) });
  assert.equal(back.ok, true);
  assert.equal(back.reused, true);
  assert.equal(back.config.directory, external);
  assert.equal(back.config.backup, dataDir);
  assert.equal(f.created(), 0, 'reusing our own folder creates nothing');
});

test('recovery: another location creates a new private folder; app folders and unverified folders are refused', async () => {
  const f = fixture();
  f.files.set(config, JSON.stringify({ directory: 'E:\\Gone\\Elitesand-Pro-AI-x' }));
  const opts = { fsImpl: f.fsImpl, pathImpl: path, installRoot: 'D:\\Apps\\Elitesand Pro' };
  assert.equal((await storage.chooseLocation(dataDir, 'D:\\Apps\\Elitesand Pro\\sub', { ...opts, checkRoot: async () => ({ state: 'ok' }) })).code, 'LOCATION_INSIDE_APP');
  assert.equal((await storage.chooseLocation(dataDir, path.join(dataDir, 'x'), { ...opts, checkRoot: async () => ({ state: 'ok' }) })).code, 'LOCATION_INSIDE_APP');
  const refused = await storage.chooseLocation(dataDir, 'F:\\', { ...opts, checkRoot: async (dir, o = {}) => { if (o.create) f.fsImpl.mkdirSync(dir); return { state: 'unsafe', reason: 'drive-type' }; } });
  assert.equal(refused.code, 'LOCATION_NOT_PRIVATE');
  assert.equal(f.dirs.size, 0);
  const created = await storage.chooseLocation(dataDir, 'F:\\', { ...opts, checkRoot: async (dir, o = {}) => { if (o.create) f.fsImpl.mkdirSync(dir); return { state: 'ok', reason: 'verified' }; } });
  assert.equal(created.ok, true);
  assert.match(created.directory, /^F:\\Elitesand-Pro-AI-[0-9a-f]{12}$/);
  assert.equal(created.config.backup, 'E:\\Gone\\Elitesand-Pro-AI-x');
});

test('a corrupt configuration is reported, not guessed', async () => {
  const f = fixture();
  f.files.set(config, '{');
  const result = await f.resolve();
  assert.equal(result.mode, 'unsafe-configured');
  assert.equal(result.reason, 'config');
  assert.equal(result.directory, dataDir);
});

test('downloads are blocked while the configured folder is unusable or vanished', () => {
  const { assertAiStorageWritable } = require('../server/utils/app-paths');
  assert.doesNotThrow(() => assertAiStorageWritable({ env: {}, current: 'C:\\d', profile: 'C:\\d' }));
  assert.doesNotThrow(() => assertAiStorageWritable({ env: { ELITESAND_AI_STORAGE_MODE: 'app-data' }, current: 'C:\\d', profile: 'C:\\d' }));
  assert.doesNotThrow(() => assertAiStorageWritable({ env: { ELITESAND_AI_STORAGE_MODE: 'configured' }, current: 'E:\\ai', profile: 'C:\\d', exists: () => true }));
  for (const args of [{ env: { ELITESAND_AI_STORAGE_MODE: 'unsafe-configured' }, current: 'C:\\d', profile: 'C:\\d' },
    { env: { ELITESAND_AI_STORAGE_MODE: 'configured' }, current: 'E:\\ai', profile: 'C:\\d', exists: () => false }]) {
    assert.throws(() => assertAiStorageWritable(args), (error) => error.code === 'AI_STORAGE_UNAVAILABLE' && !/[A-Za-z]{6,}/.test(error.message));
  }
});

test('a completely full disk is known and low', () => {
  const disk = inspectDiskSpace(process.cwd(), {
    thresholdBytes: 1024, existsSync: () => true, statfsSync: () => ({ bavail: 0n, bsize: 4096n }),
  });
  assert.equal(disk.known, true);
  assert.equal(disk.freeBytes, 0);
  assert.equal(disk.low, true);
});
