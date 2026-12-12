'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { CURRENT_STATE_SCHEMA_VERSION } = require('../server/services/state-migrations');

function fixture(t, { primary, backup, failure, hideBackup = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-state-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const primaryPath = path.join(dir, 'state.json');
  const backupPath = path.join(dir, 'state.json.last-good');
  if (primary !== undefined) fs.writeFileSync(primaryPath, primary);
  if (backup !== undefined) fs.writeFileSync(backupPath, backup);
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
  function reopen(inject) {
    const disk = inject ? {
      ...fs,
      existsSync(file) {
        if (file === backupPath && hideBackup) return false;
        return fs.existsSync(file);
      },
      readFileSync(file, ...args) {
        if (file === backupPath) throw Object.assign(new Error('synthetic backup read failure'), { code: inject });
        return fs.readFileSync(file, ...args);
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
  return { dir, primaryPath, backupPath, reopen, store: reopen(failure) };
}
const valid = JSON.stringify({ schemaVersion: CURRENT_STATE_SCHEMA_VERSION, savedAt: 123, playlist: [{ id: 'backup-only' }] });

for (const [label, primary] of [['missing', undefined], ['confirmed corrupt', '{invalid']]) {
  for (const failure of ['EIO', 'EACCES']) {
    test(`keep the unreadable backup and block saves when the primary is ${label} (${failure})`, t => {
      const f = fixture(t, { primary, backup: valid, failure, hideBackup: failure === 'EACCES' });
      assert.equal(f.store.loadState(), null);
      assert.equal(fs.readFileSync(f.backupPath, 'utf8'), valid);
      assert.equal(fs.existsSync(f.primaryPath), false);
      assert.equal(fs.readdirSync(f.dir).some(name => name.startsWith('state.json.last-good.corrupt-')), false);
      const alert = f.store.consumeStartupAlert();
      assert.equal(alert.type, 'error');
      assert.match(alert.message, /STATE_BACKUP_VERIFY_FAILED.*資料夾權限.*重新啟動/);

      let reply;
      f.store.scheduleSave(() => ({ playlist: [] }), status => { reply = status; });
      f.store.saveNow();
      assert.equal(reply.ok, false);
      assert.match(reply.error, /STATE_BACKUP_VERIFY_FAILED/);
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
}

test('genuinely missing primary and backup still allow first save', t => {
  const f = fixture(t, {});
  assert.equal(f.store.loadState(), null);
  let reply;
  f.store.scheduleSave(() => ({ playlist: [{ id: 'first' }] }), status => { reply = status; });
  f.store.saveNow();
  assert.equal(reply.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(f.primaryPath, 'utf8')).playlist[0].id, 'first');
});

test('malformed backup is still preserved separately rather than considered unreadable', t => {
  const f = fixture(t, { primary: '{invalid', backup: '{invalid backup' });
  assert.equal(f.store.loadState(), null);
  const name = fs.readdirSync(f.dir).find(x => x.startsWith('state.json.last-good.corrupt-'));
  assert.equal(fs.readFileSync(path.join(f.dir, name), 'utf8'), '{invalid backup');
  assert.doesNotMatch(f.store.consumeStartupAlert().message, /STATE_BACKUP_VERIFY_FAILED/);
});
