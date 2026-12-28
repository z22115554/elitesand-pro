'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupBuffer } = require('../server/services/backup-archive');
const {
  ROLLBACK_PREFIX,
  stageRestore,
  getPendingRestoreStatus,
  applyPendingRestoreIfNeeded,
} = require('../server/services/backup-restore-apply');

const appVersion = '2.0.0';
const olderName = ROLLBACK_PREFIX + '20261203-120000-000';
const newerName = ROLLBACK_PREFIX + '20261204-120000-000';
const rolledBackName = ROLLBACK_PREFIX + '20261201-120000-000';

function setup(t, first = olderName) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-restore-retention-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const target = path.join(root, 'target');
  fs.mkdirSync(source);
  fs.mkdirSync(target);
  const original = {
    'state.json': '{"schemaVersion":3,"style":"old-style","playlist":[]}\n',
    'library.json': '{"schemaVersion":2,"entries":{}}\n',
    'state.json.last-good': '{"schemaVersion":3,"style":"old-last-good"}\n',
  };
  for (const [file, bytes] of Object.entries(original)) {
    fs.writeFileSync(path.join(target, file), bytes, 'utf8');
  }
  fs.writeFileSync(path.join(target, 'unrelated.txt'), 'keep unrelated data');
  fs.writeFileSync(path.join(source, 'state.json'), '{"schemaVersion":3,"style":"new-style","playlist":[]}');
  for (const name of [first, newerName]) {
    fs.mkdirSync(path.join(target, name));
    fs.writeFileSync(path.join(target, name, 'state.json'), '{"style":"previous-rollback"}');
  }
  const { buffer } = createBackupBuffer({ dataDir: source, appVersion });
  assert.equal(stageRestore({ dataDir: target, buffer, currentAppVersion: appVersion }).ok, true);
  assert.equal(getPendingRestoreStatus({ dataDir: target }).pending, true);
  return { target, original };
}

function run(t, { day = 1, first, fail = false } = {}) {
  const { target, original } = setup(t, first);
  let attempted = 0;
  const result = applyPendingRestoreIfNeeded({
    dataDir: target,
    appVersion,
    now: new Date(2026, 11, day, 12),
    _beforeWriteHook(rel) {
      if (rel === 'state.json') {
        attempted++;
        if (fail) throw new Error('synthetic failure after clearing old data');
      }
    },
  });
  assert.equal(attempted, 1, 'the existing restore flow reaches its first replacement write');
  assert.equal(result.applied, true);
  assert.equal(result.ok, !fail);
  assert.equal(getPendingRestoreStatus({ dataDir: target }).pending, false);
  assert.equal(fs.readFileSync(path.join(target, 'unrelated.txt'), 'utf8'), 'keep unrelated data');
  const retained = fs.readdirSync(target).filter(name => name.startsWith(ROLLBACK_PREFIX));
  if (fail) {
    const actual = Object.fromEntries(Object.keys(original).map(file => {
      const at = path.join(target, file);
      return [file, fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : null];
    }));
    assert.deepEqual(actual, original, 'the actual rollback must restore every original byte, not only report it');
    assert.equal(result.rolledBack, true);
  } else {
    const installed = JSON.parse(fs.readFileSync(path.join(target, 'state.json'), 'utf8'));
    assert.equal(installed.style, 'new-style');
  }
  assert.deepEqual(retained.sort(), [newerName, result.rollbackDir].sort(), 'keep only this rollback and the newest prior one');
  for (const [file, bytes] of Object.entries(original)) {
    assert.equal(fs.readFileSync(path.join(target, result.rollbackDir, file), 'utf8'), bytes);
  }
  return result.rollbackDir;
}

test('an incomplete recovery keeps all earlier copies as well as this rollback', t => {
  const { target, original } = setup(t);
  const result = applyPendingRestoreIfNeeded({
    dataDir: target, appVersion, now: new Date(2026, 11, 1, 12),
    _beforeWriteHook() { throw new Error('synthetic apply failure'); },
    fsImpl: {
      ...fs,
      copyFileSync(src, dst, flags) {
        if (dst === path.join(target, 'state.json')) throw new Error('synthetic recovery failure');
        return fs.copyFileSync(src, dst, flags);
      },
    },
  });
  assert.equal(result.error, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.rolledBack, false);
  for (const prior of [olderName, newerName]) {
    assert.equal(fs.readFileSync(path.join(target, prior, 'state.json'), 'utf8'), '{"style":"previous-rollback"}');
  }
  assert.equal(fs.readFileSync(path.join(target, result.rollbackDir, 'state.json'), 'utf8'), original['state.json']);
});

test('restoring after the clock moves backward can roll back an apply failure', t => {
  assert.equal(run(t, { fail: true }), rolledBackName);
});

test('successful restore after the clock moves backward keeps its own recovery copy', t => {
  assert.equal(run(t), rolledBackName);
});

test('normal chronological retention continues to keep only two rollback folders', t => {
  assert.equal(run(t, { day: 5, fail: true }), ROLLBACK_PREFIX + '20261205-120000-000');
});

test('a timestamp collision leaves the newly suffixed rollback and the correct prior copy', t => {
  assert.equal(run(t, { first: rolledBackName, fail: true }), rolledBackName + '-1');
});
