'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { safeRemove } = require('../server/utils/safe-remove');

// Read real production modules, but isolate their data directory and wall
// clock. No application startup, network, audio, or real user data.
function fixture(t, { now = '2026-01-01T00:00:00.000Z', failRename = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-preserved-generation-'));
  t.after(() => safeRemove(dir));
  const logs = [];
  let clock = Date.parse(now);
  class FixtureDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const disk = Object.create(fs);
  disk.renameSync = (from, to) => {
    if (failRename && to === path.join(dir, failRename) && String(from).includes('.tmp-')) {
      throw Object.assign(new Error('injected primary rename failure'), { code: 'EIO' });
    }
    return fs.renameSync(from, to);
  };
  const modules = new Map();
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const filename = path.join(__dirname, '../server/services', name + '.js');
    const realRequire = createRequire(filename);
    const module = { exports: {} };
    const requireLocal = dep => {
      if (dep === 'fs') return disk;
      if (dep === '../utils/app-paths') return { dataDir: dir, downloadsDir: path.join(dir, 'unused-downloads') };
      if (dep === '../utils/logger') return { createLogger: () => ({ info: row => logs.push(row), warn: row => logs.push(row) }) };
      if (dep === '../utils/exit-hooks') return { onExit() {} };
      if (['./json-store', './atomic-store-file'].includes(dep)) return load(dep.slice(2));
      return realRequire(dep);
    };
    vm.compileFunction(fs.readFileSync(filename, 'utf8'),
      ['require', 'module', 'exports', 'Date', 'process', 'setTimeout', 'clearTimeout'], { filename })(
      requireLocal, module, module.exports, FixtureDate,
      { pid: process.pid, env: { ELITESAND_TAKEOVER_QUIET_MS: '15000' } }, () => 1, () => {});
    modules.set(name, module.exports);
    return module.exports;
  }
  const file = name => path.join(dir, name);
  const write = (name, raw) => fs.writeFileSync(file(name), raw);
  const read = name => fs.readFileSync(file(name), 'utf8');
  function older(prefix, count = 5) {
    const names = Array.from({ length: count }, (_, i) =>
      prefix + '-2026-12-' + String(20 + i).padStart(2, '0') + 'T00-00-00-000Z');
    names.forEach((name, i) => write(name, 'previous generation ' + i));
    return names;
  }
  return { dir, logs, load, write, read, older, exists: name => fs.existsSync(file(name)),
    names: prefix => fs.readdirSync(dir).filter(name => name.startsWith(prefix)).sort(),
    advance: ms => { clock += ms; } };
}

const firstStamp = '2026-01-01T00-00-00-000Z';
const legacyLibrary = JSON.stringify({ schemaVersion: 1, entries: {
  sample: { id: 'sample', title: 'Legacy selection', source: 'local', lyrics: 'Synthetic placeholder' },
} }, null, 2);
const legacyState = JSON.stringify({ lyricSettings: { template: 'monet' }, savedAt: 1,
  playlist: [{ id: 'sample', title: 'Legacy selection' }] }, null, 2);

function assertReserved(f, prefix, destination, raw, older) {
  // The store explicitly reports this exact preservation path. Its bytes,
  // not just some similarly named older backup, must still be recoverable.
  assert.ok(f.logs.some(message => message.includes(destination)), 'confirmed preservation path');
  assert.equal(f.exists(destination), true, 'newly preserved original must not be pruned');
  assert.equal(f.read(destination), raw);
  assert.deepEqual(f.names(prefix), [destination, ...older.slice(1)].sort());
  older.slice(1).forEach((name, i) => assert.equal(f.read(name), 'previous generation ' + (i + 1)));
}

test('library v1 startup preserves the actual new pre-migration original even after clock rollback', t => {
  const f = fixture(t);
  const prefix = 'library.json.pre-migration-v1';
  const older = f.older(prefix);
  f.write('library.json', legacyLibrary);
  f.write('library.json.corrupt-unrelated', 'separate kind');
  const library = f.load('library-store');
  assert.equal(library.getEntry('sample').title, 'Legacy selection');
  assert.equal(library.getEntry('sample').lyrics, 'Synthetic placeholder');
  assert.equal(JSON.parse(f.read('library.json')).schemaVersion, 2);
  assertReserved(f, prefix, prefix + '-' + firstStamp, legacyLibrary, older);
  assert.equal(f.read('library.json.corrupt-unrelated'), 'separate kind');
});

test('library corrupt primary recovery retains the bytes it promises even when the clock moved backwards', t => {
  const f = fixture(t), prefix = 'library.json.corrupt';
  const older = f.older(prefix);
  const corrupt = '{"entries":{"unsaved-repair-fragment":';
  const backup = JSON.stringify({ schemaVersion: 2, entries: {
    backup: { id: 'backup', title: 'Last good', source: 'local' },
  } });
  f.write('library.json', corrupt);
  f.write('library.json.last-good', backup);
  assert.equal(f.load('library-store').peekEntry('backup').title, 'Last good');
  assert.equal(f.read('library.json.last-good'), backup);
  assert.equal(JSON.parse(f.read('library.json')).entries.backup.title, 'Last good');
  assertReserved(f, prefix, prefix + '-' + firstStamp, corrupt, older);
});

test('state v0 startup retains the concrete old format while migrating its data normally', t => {
  const f = fixture(t), prefix = 'state.json.pre-migration-v0';
  const older = f.older(prefix);
  f.write('state.json', legacyState);
  const state = f.load('state-store').loadState();
  assert.equal(state.schemaVersion, 3);
  assert.equal(state.lyricSettings.template, 'classic');
  assert.equal(state.playlist[0].title, 'Legacy selection');
  assertReserved(f, prefix, prefix + '-' + firstStamp, legacyState, older);
});

test('state corrupt primary recovery does not prune the unique raw original it reports', t => {
  const f = fixture(t), prefix = 'state.json.corrupt';
  const older = f.older(prefix);
  const corrupt = '{"playlist":[{"id":"unsaved-repair-fragment"';
  const backup = JSON.stringify({ schemaVersion: 3, savedAt: 1, playlist: [{ id: 'backup', title: 'Last good' }] });
  f.write('state.json', corrupt);
  f.write('state.json.last-good', backup);
  const store = f.load('state-store');
  assert.equal(store.loadState().playlist[0].title, 'Last good');
  assert.match(store.consumeStartupAlert().message, /原檔已保留為/);
  assert.equal(f.read('state.json.last-good'), backup);
  assertReserved(f, prefix, prefix + '-' + firstStamp, corrupt, older);
});

test('quiet conflict takeover keeps the other server snapshot even after another save rotates last-good', t => {
  const f = fixture(t), prefix = 'state.json.conflict';
  const older = f.older(prefix);
  const base = JSON.stringify({ schemaVersion: 3, savedAt: 1, playlist: [{ id: 'base', title: 'Base' }] });
  const other = JSON.stringify({ schemaVersion: 3, savedAt: 2, playlist: [{ id: 'other', title: 'Other' }] }, null, 2);
  f.write('state.json', base);
  const store = f.load('state-store');
  assert.equal(store.loadState().playlist[0].title, 'Base');
  f.write('state.json', other);
  function save(savedAt) {
    let ack;
    store.scheduleSave(() => ({ savedAt, playlist: [{ id: 'mine', title: 'Mine' }] }), result => { ack = result; });
    store.saveNow();
    return ack;
  }
  assert.equal(save(3).ok, false);
  assert.equal(f.read('state.json'), other);
  f.advance(16000);
  assert.equal(save(3).ok, true);
  assert.equal(save(4).ok, true);
  assert.equal(JSON.parse(f.read('state.json')).savedAt, 4);
  assert.equal(JSON.parse(f.read('state.json.last-good')).savedAt, 3);
  assertReserved(f, prefix, prefix + '-2026-01-01T00-00-16-000Z', other, older);
});

test('a restored v0 library does not lose its new original behind five v1-named backups', t => {
  const f = fixture(t, { now: '2027-01-01T00:00:00.000Z' });
  const prefix = 'library.json.pre-migration';
  const older = f.older(prefix + '-v1');
  const raw = JSON.stringify({ sample: { id: 'sample', title: 'Old schema', source: 'local' } }, null, 2);
  f.write('library.json', raw);
  assert.equal(f.load('library-store').peekEntry('sample').title, 'Old schema');
  assert.equal(JSON.parse(f.read('library.json')).schemaVersion, 2);
  assertReserved(f, prefix, prefix + '-v0-2027-01-01T00-00-00-000Z', raw, older);
});

test('ordinary ordering keeps the same five latest generations and distinct preservation kinds', t => {
  const f = fixture(t, { now: '2027-01-01T00:00:00.000Z' });
  const prefix = 'state.json.pre-migration-v0', older = f.older(prefix);
  f.write('state.json', legacyState);
  f.write('state.json.corrupt-existing', 'other kind');
  assert.equal(f.load('state-store').loadState().schemaVersion, 3);
  assertReserved(f, prefix, prefix + '-2027-01-01T00-00-00-000Z', legacyState, older);
  assert.equal(f.read('state.json.corrupt-existing'), 'other kind');
});

test('same-name collision preserves both originals below the retention limit', t => {
  const f = fixture(t);
  const prefix = 'library.json.pre-migration-v1', oldName = prefix + '-' + firstStamp;
  f.write(oldName, 'prior copy at identical timestamp');
  f.write('library.json', legacyLibrary);
  assert.equal(f.load('library-store').peekEntry('sample').title, 'Legacy selection');
  assert.deepEqual(f.names(prefix), [oldName, oldName + '-1']);
  assert.equal(f.read(oldName), 'prior copy at identical timestamp');
  assert.equal(f.read(oldName + '-1'), legacyLibrary);
});

test('migration rename failure protects the still-original primary and the new preservation copy', t => {
  const f = fixture(t, { failRename: 'state.json' });
  const prefix = 'state.json.pre-migration-v0';
  f.older(prefix);
  f.write('state.json', legacyState);
  const store = f.load('state-store');
  assert.equal(store.loadState(), null);
  assert.match(store.consumeStartupAlert().message, /已停止狀態寫入/);
  assert.equal(f.read('state.json'), legacyState);
  assert.equal(f.read(prefix + '-' + firstStamp), legacyState);
  assert.equal(f.names(prefix).length, 5);
});
