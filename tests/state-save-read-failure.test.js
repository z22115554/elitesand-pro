'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { CURRENT_STATE_SCHEMA_VERSION } = require('../server/services/state-migrations');

const stateFile = require.resolve('../server/services/state-store');
const source = fs.readFileSync(stateFile, 'utf8');
const realRequire = createRequire(stateFile);
const snapshot = (savedAt, id) => JSON.stringify({ schemaVersion: CURRENT_STATE_SCHEMA_VERSION, savedAt, playlist: [{ id }] });

function fixture(t, initial = snapshot(100, 'old')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-save-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const primary = path.join(dir, 'state.json');
  const backup = primary + '.last-good';
  if (initial !== null) fs.writeFileSync(primary, initial);
  let failure;
  let hideFromProbe = false;
  let conflictCopyFails = false;
  let time = 1000;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [time])); }
    static now() { return time; }
  }
  const disk = {
    ...fs,
    copyFileSync(from, to, ...args) {
      if (conflictCopyFails && from === primary && to.startsWith(primary + '.conflict-')) {
        throw Object.assign(new Error('fixture-disk-error'), { code: 'ENOSPC' });
      }
      return fs.copyFileSync(from, to, ...args);
    },
    existsSync(filename) { return !(hideFromProbe && filename === primary) && fs.existsSync(filename); },
    readFileSync(filename, ...args) {
      if (failure && filename === primary) {
        throw Object.assign(new Error('fixture-disk-error with paths omitted from user response'), { code: failure });
      }
      return fs.readFileSync(filename, ...args);
    },
  };
  const reports = [];
  const mod = { exports: {} };
  vm.compileFunction(source, ['module', 'require', 'setTimeout', 'clearTimeout', 'Date', 'process'], { filename: stateFile })(
    mod, (name) => {
      if (name === 'fs') return disk;
      if (name === '../utils/logger') return { createLogger: () => ({ info() {}, warn() {} }) };
      if (name === '../utils/app-paths') return { dataDir: dir };
      if (name === '../utils/exit-hooks') return { onExit() {} };
      return realRequire(name);
    }, () => 1, () => {}, Clock, { env: { ELITESAND_TAKEOVER_QUIET_MS: '50' } },
  );
  const store = mod.exports;
  store.setErrorReporter(report => reports.push(report));
  return {
    dir, primary, backup, reports, store,
    advance(ms) { time += ms; },
    breakConflictCopy(value) { conflictCopyFails = value; },
    breakRead(code, existsDenied = false) { failure = code; hideFromProbe = existsDenied; },
    save(savedAt, id) {
      let reply;
      store.scheduleSave(() => ({ savedAt, playlist: [{ id }] }), result => { reply = result; });
      store.saveNow();
      return reply;
    },
  };
}

for (const [code, existsDenied] of [['EIO', false], ['EACCES', true]]) {
  test(`saving preserves a newer valid playlist when the primary read reports ${code}`, t => {
    const f = fixture(t);
    assert.equal(f.store.loadState().savedAt, 100);
    const latest = snapshot(200, 'newer');
    fs.writeFileSync(f.primary, latest);
    const previousBackup = fs.readFileSync(f.backup, 'utf8');
    f.breakRead(code, existsDenied);
    const refused = f.save(300, 'stale-memory');
    assert.equal(refused.ok, false);
    assert.match(refused.error, /STATE_SAVE_VERIFY_FAILED/);
    assert.doesNotMatch(refused.error, /fixture-disk-error/);
    assert.match(f.reports.at(-1).message, /STATE_SAVE_VERIFY_FAILED/);
    assert.equal(fs.readFileSync(f.primary, 'utf8'), latest);
    assert.equal(fs.readFileSync(f.backup, 'utf8'), previousBackup);
    assert.deepEqual(fs.readdirSync(f.dir).sort(), ['state.json', 'state.json.last-good']);

    f.breakRead(null);
    assert.match(f.save(300, 'still-stale').error, /另一個伺服器/);
    assert.equal(fs.readFileSync(f.primary, 'utf8'), latest);
    assert.equal(f.store.loadState().savedAt, 200);
    assert.equal(f.save(350, 'after-reload').ok, true);
    assert.equal(JSON.parse(fs.readFileSync(f.primary, 'utf8')).playlist[0].id, 'after-reload');
  });
}

test('first save without a primary persists normally and proven malformed JSON can still be preserved', t => {
  const f = fixture(t, null);
  assert.equal(f.save(100, 'created').ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.primary, 'utf8')), JSON.parse(snapshot(100, 'created')));
  const invalid = '[]';
  fs.writeFileSync(f.primary, invalid);
  assert.equal(f.save(200, 'repaired').ok, true);
  const evidence = fs.readdirSync(f.dir).find(name => name.startsWith('state.json.corrupt-'));
  assert.equal(fs.readFileSync(path.join(f.dir, evidence), 'utf8'), invalid);
  assert.equal(JSON.parse(fs.readFileSync(f.primary, 'utf8')).savedAt, 200);
});

test('after a quiet conflict, failure to preserve a newer playlist still refuses overwrite and can retry', t => {
  const f = fixture(t);
  f.store.loadState();
  const latest = snapshot(200, 'newer');
  fs.writeFileSync(f.primary, latest);
  assert.match(f.save(300, 'ours').error, /另一個伺服器/);

  f.advance(60);
  f.breakConflictCopy(true);
  const refused = f.save(300, 'ours');
  assert.equal(refused.ok, false);
  assert.match(refused.error, /STATE_SAVE_CONFLICT_BACKUP_FAILED/);
  assert.doesNotMatch(refused.error, /fixture-disk-error/);
  assert.equal(fs.readFileSync(f.primary, 'utf8'), latest);
  assert.equal(fs.readdirSync(f.dir).some(name => name.includes('.corrupt-')), false);

  f.breakConflictCopy(false);
  assert.equal(f.save(300, 'ours').ok, true);
  const savedConflict = fs.readdirSync(f.dir).find(name => name.startsWith('state.json.conflict-'));
  assert.equal(fs.readFileSync(path.join(f.dir, savedConflict), 'utf8'), latest);
  assert.equal(JSON.parse(fs.readFileSync(f.primary, 'utf8')).savedAt, 300);
});
