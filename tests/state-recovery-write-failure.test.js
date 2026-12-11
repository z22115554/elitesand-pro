'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { CURRENT_STATE_SCHEMA_VERSION } = require('../server/services/state-migrations');

function fixture(t, { primary, backup, failRestore = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-state-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const primaryPath = path.join(dir, 'state.json');
  const backupPath = path.join(dir, 'state.json.last-good');
  if (primary !== undefined) fs.writeFileSync(primaryPath, primary);
  fs.writeFileSync(backupPath, backup);
  const base = path.join(__dirname, '..', 'server', 'services');
  function load(filename, stubs) {
    const file = path.join(base, filename);
    const nodeRequire = createRequire(file);
    const module = { exports: {} };
    vm.compileFunction(fs.readFileSync(file, 'utf8'), ['require', 'module', 'setTimeout', 'clearTimeout'], { filename: file })(
      name => Object.hasOwn(stubs, name) ? stubs[name] : nodeRequire(name), module, () => 1, () => {},
    );
    return module.exports;
  }
  function reopen(inject = false) {
    const disk = inject ? {
      ...fs,
      renameSync(from, to) {
        if (to === primaryPath && from.startsWith(primaryPath + '.tmp-')) {
          throw Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' });
        }
        return fs.renameSync(from, to);
      },
    } : fs;
    const noop = () => {};
    return load('state-store.js', {
      fs: disk,
      './atomic-store-file': load('atomic-store-file.js', { fs: disk }),
      '../utils/logger': { createLogger: () => ({ info: noop, warn: noop }) },
      '../utils/app-paths': { dataDir: dir },
      '../utils/exit-hooks': { onExit: noop },
    });
  }
  return { dir, primaryPath, backupPath, reopen, store: reopen(failRestore) };
}
const valid = JSON.stringify({ schemaVersion: CURRENT_STATE_SCHEMA_VERSION, savedAt: 123, playlist: [{ id: 'backup-only' }] });

for (const [label, primary] of [['missing', undefined], ['confirmed corrupt', '{invalid']]) {
  test(`recover a valid backup when the ${label} primary cannot be rewritten, without replacing it`, t => {
    const f = fixture(t, { primary, backup: valid, failRestore: true });
    const data = f.store.loadState();
    assert.equal(data?.playlist[0].id, 'backup-only');
    assert.equal(fs.readFileSync(f.backupPath, 'utf8'), valid);
    assert.equal(fs.existsSync(f.primaryPath), false);
    assert.equal(fs.readdirSync(f.dir).some(name => name.startsWith('state.json.last-good.corrupt-')), false);
    assert.match(f.store.consumeStartupAlert()?.message || '', /STATE_RECOVERY_WRITE_FAILED/);

    let reply;
    f.store.scheduleSave(() => ({ savedAt: 456, playlist: [] }), status => { reply = status; });
    f.store.saveNow();
    assert.equal(reply.ok, false);
    assert.equal(fs.existsSync(f.primaryPath), false);
    assert.equal(fs.readFileSync(f.backupPath, 'utf8'), valid);

    const restarted = f.reopen();
    assert.equal(restarted.loadState().playlist[0].id, 'backup-only');
    assert.equal(JSON.parse(fs.readFileSync(f.primaryPath, 'utf8')).savedAt, 123);
    if (primary) {
      const name = fs.readdirSync(f.dir).find(n => n.startsWith('state.json.corrupt-'));
      assert.equal(fs.readFileSync(path.join(f.dir, name), 'utf8'), primary);
    }
  });
}

test('an unrecognized future backup is not treated as a recoverable current state', t => {
  const future = JSON.stringify({ schemaVersion: CURRENT_STATE_SCHEMA_VERSION + 1, playlist: [] });
  const f = fixture(t, { primary: undefined, backup: future });
  assert.equal(f.store.loadState(), null);
  assert.equal(fs.readFileSync(f.backupPath, 'utf8'), future);
  assert.equal(fs.existsSync(f.primaryPath), false);
});

test('a confirmed corrupt backup is still preserved separately instead of loaded', t => {
  const f = fixture(t, { primary: undefined, backup: '{invalid backup' });
  assert.equal(f.store.loadState(), null);
  const name = fs.readdirSync(f.dir).find(x => x.startsWith('state.json.last-good.corrupt-'));
  assert.equal(fs.readFileSync(path.join(f.dir, name), 'utf8'), '{invalid backup');
});
