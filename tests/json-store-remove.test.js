'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJsonStore } = require('../server/services/json-store');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-json-remove-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'sample.json');
  const backup = `${file}.last-good`;
  const current = JSON.stringify({ schemaVersion: 1, label: 'current' });
  const previous = JSON.stringify({ schemaVersion: 1, label: 'previous' });
  fs.writeFileSync(file, current);
  fs.writeFileSync(backup, previous);
  const reports = [];
  const reopen = () => createJsonStore({ file, onError: report => reports.push(report) });
  return { file, backup, current, previous, reports, reopen, store: reopen() };
}

test('a backup that cannot be removed must not turn the active file into a restored older copy', t => {
  const f = fixture(t);
  const unlink = fs.unlinkSync;
  const calls = [];
  const spy = t.mock.method(fs, 'unlinkSync', candidate => {
    calls.push(candidate);
    if (candidate === f.backup) throw Object.assign(new Error('injected sharing denial'), { code: 'EBUSY' });
    return unlink(candidate);
  });
  try {
    assert.equal(f.store.remove(), false);
    assert.deepEqual(calls, [f.backup]);
    assert.equal(f.reports.at(-1).type, 'error');
  } finally { spy.mock.restore(); }
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.current);
  assert.equal(fs.readFileSync(f.backup, 'utf8'), f.previous);
  assert.equal(f.reopen().load().label, 'current');
  assert.equal(f.store.remove(), true);
  assert.equal(f.reopen().load(), null);
});

test('an access error hidden by a false existence probe cannot report successful deletion', t => {
  const f = fixture(t);
  const { existsSync, unlinkSync } = fs;
  const probe = t.mock.method(fs, 'existsSync', candidate => candidate === f.backup ? false : existsSync(candidate));
  const denial = t.mock.method(fs, 'unlinkSync', candidate => {
    if (candidate === f.backup) throw Object.assign(new Error('injected access denial'), { code: 'EACCES' });
    return unlinkSync(candidate);
  });
  try { assert.equal(f.store.remove(), false); }
  finally { probe.mock.restore(); denial.mock.restore(); }
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.current);
  assert.equal(fs.readFileSync(f.backup, 'utf8'), f.previous);
});

test('a primary unlink error reports failure and leaves the active file available for retry', t => {
  const f = fixture(t);
  const unlink = fs.unlinkSync;
  const spy = t.mock.method(fs, 'unlinkSync', candidate => {
    if (candidate === f.file) throw Object.assign(new Error('injected access denial'), { code: 'EACCES' });
    return unlink(candidate);
  });
  try { assert.equal(f.store.remove(), false); }
  finally { spy.mock.restore(); }
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.current);
  assert.equal(f.store.remove(), true);
  assert.equal(f.reopen().load(), null);
});

test('genuinely absent files do not block a complete and repeatable clear', t => {
  const f = fixture(t);
  fs.unlinkSync(f.backup);
  assert.equal(f.store.remove(), true);
  assert.equal(f.store.remove(), true);
  assert.equal(fs.existsSync(f.file), false);
  assert.equal(fs.existsSync(f.backup), false);
  assert.equal(f.reopen().load(), null);
});
