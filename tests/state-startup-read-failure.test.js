'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { CURRENT_STATE_SCHEMA_VERSION } = require('../server/services/state-migrations');

const filename = require.resolve('../server/services/state-store');
const source = fs.readFileSync(filename, 'utf8');
const requireState = createRequire(filename);
const state = (savedAt, song) => JSON.stringify({
  schemaVersion: CURRENT_STATE_SCHEMA_VERSION, savedAt, playlist: [{ id: song }],
});
const newest = state(999, 'newest-only');
const previous = state(123, 'older-backup');

function fixture(t, backupContent) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-startup-verify-'));
  const primary = path.join(dir, 'state.json');
  const backup = primary + '.last-good';
  fs.writeFileSync(primary, newest);
  fs.writeFileSync(backup, backupContent);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const noop = () => {};
  function reopen(errorCode, probingAlsoBlocked = false) {
    const disk = {
      ...fs,
      existsSync(file) { return !(probingAlsoBlocked && file === primary) && fs.existsSync(file); },
      readFileSync(file, ...args) {
        if (file === primary && errorCode) {
          throw Object.assign(new Error('raw fixture path should never surface'), { code: errorCode });
        }
        return fs.readFileSync(file, ...args);
      },
    };
    const module = { exports: {} };
    vm.compileFunction(source, ['module', 'require', 'setTimeout', 'clearTimeout'], { filename })(
      module, key => {
        if (key === 'fs') return disk;
        if (key === '../utils/app-paths') return { dataDir: dir };
        if (key === '../utils/exit-hooks') return { onExit: noop };
        if (key === '../utils/logger') return { createLogger: () => ({ info: noop, warn: noop }) };
        return requireState(key);
      }, () => 1, noop,
    );
    return module.exports;
  }
  return { dir, primary, backup, reopen };
}

for (const [code, probingAlsoBlocked] of [['EIO', false], ['EACCES', true]]) {
  test(`an unreadable primary (${code}) can show an older backup without replacing either file`, t => {
    const f = fixture(t, previous);
    const store = f.reopen(code, probingAlsoBlocked);
    assert.equal(store.loadState()?.playlist[0].id, 'older-backup');
    const alert = store.consumeStartupAlert();
    assert.match(alert?.message || '', /STATE_LOAD_VERIFY_FAILED/);
    assert.doesNotMatch(alert.message, /raw fixture/);
    assert.equal(fs.readFileSync(f.primary, 'utf8'), newest);
    assert.equal(fs.readFileSync(f.backup, 'utf8'), previous);
    assert.deepEqual(fs.readdirSync(f.dir).sort(), ['state.json', 'state.json.last-good']);

    let save;
    store.scheduleSave(() => ({ savedAt: 1000, playlist: [{ id: 'edited-old' }] }), status => { save = status; });
    store.saveNow();
    assert.equal(save.ok, false);
    assert.match(save.error, /STATE_LOAD_VERIFY_FAILED/);
    assert.equal(fs.readFileSync(f.primary, 'utf8'), newest);
    assert.equal(f.reopen().loadState()?.playlist[0].id, 'newest-only');
  });
}

test('an unreadable primary and malformed backup stay untouched and prevent saving defaults over the user data', t => {
  const f = fixture(t, '{invalid backup');
  const store = f.reopen('EIO');
  assert.equal(store.loadState(), null);
  let save;
  store.scheduleSave(() => ({ savedAt: 1000, playlist: [] }), result => { save = result; });
  store.saveNow();
  assert.equal(save.ok, false);
  assert.equal(fs.readFileSync(f.primary, 'utf8'), newest);
  assert.equal(fs.readFileSync(f.backup, 'utf8'), '{invalid backup');
  assert.equal(fs.readdirSync(f.dir).length, 2);
});
