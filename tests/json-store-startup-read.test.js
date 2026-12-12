'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJsonStore } = require('../server/services/json-store');

function fixture(t, { primary, backup } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-json-startup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'settings.json');
  const lastGoodFile = `${file}.last-good`;
  if (primary !== undefined) fs.writeFileSync(file, primary);
  if (backup !== undefined) fs.writeFileSync(lastGoodFile, backup);
  const reports = [];
  const reopen = () => createJsonStore({ file, defaultValue: { label: 'default' }, onError: entry => reports.push(entry),
    migrations: new Map([[0, prev => ({ ...prev, schemaVersion: 1 })]]) });
  return { dir, file, lastGoodFile, reports, store: reopen(), reopen };
}
const current = JSON.stringify({ schemaVersion: 1, label: 'current' });
const saved = JSON.stringify({ schemaVersion: 1, label: 'backup' });
function maskAccess(t, file, { read = true } = {}) {
  const { existsSync, readFileSync, statSync } = fs;
  const denied = () => Object.assign(new Error(`injected permission error at ${file}`), { code: 'EACCES' });
  const spies = [
    t.mock.method(fs, 'existsSync', candidate => candidate === file ? false : existsSync(candidate)),
    t.mock.method(fs, 'statSync', (candidate, ...args) => { if (candidate === file) throw denied(); return statSync(candidate, ...args); }),
  ];
  if (read) spies.push(t.mock.method(fs, 'readFileSync', (candidate, ...args) => {
    if (candidate === file) throw denied();
    return readFileSync(candidate, ...args);
  }));
  return () => spies.forEach(spy => spy.mock.restore());
}

test('an inaccessible primary is not treated as absent or replaced with an older backup', t => {
  const f = fixture(t, { primary: current, backup: saved });
  const unlock = maskAccess(t, f.file);
  try {
    assert.equal(f.store.load().label, 'default');
    assert.equal(f.store.getStatus().writeBlocked, true);
    assert.match(f.reports.at(-1).message, /主檔暫時無法讀取.*EACCES.*重新啟動/);
    assert.ok(!f.reports.at(-1).message.includes(f.dir));
    assert.equal(f.store.save({ label: 'replacement' }), false);
    assert.equal(f.store.remove(), false);
  } finally { unlock(); }
  assert.equal(fs.readFileSync(f.file, 'utf8'), current);
  assert.equal(fs.readFileSync(f.lastGoodFile, 'utf8'), saved);
  assert.equal(f.reopen().load().label, 'current');
});

for (const primary of [undefined, '{invalid']) {
  test(`an inaccessible backup protects the last good data with a ${primary === undefined ? 'missing' : 'broken'} primary`, t => {
    const f = fixture(t, { primary, backup: saved });
    const unlock = maskAccess(t, f.lastGoodFile);
    try {
      assert.equal(f.store.load().label, 'default');
      assert.equal(f.store.getStatus().writeBlocked, true);
      assert.match(f.reports.at(-1).message, /備份暫時無法讀取.*EACCES.*重新啟動/);
      assert.ok(!f.reports.at(-1).message.includes(f.dir));
      assert.equal(f.store.save({ label: 'replacement' }), false);
      assert.equal(f.store.remove(), false);
    } finally { unlock(); }
    assert.equal(fs.existsSync(f.file), false);
    assert.equal(fs.readFileSync(f.lastGoodFile, 'utf8'), saved);
    assert.equal(fs.readdirSync(f.dir).some(name => name.startsWith('settings.json.last-good.corrupt-')), false);
    assert.equal(f.reopen().load().label, 'backup');
    if (primary !== undefined) assert.ok(fs.readdirSync(f.dir).some(name => name.startsWith('settings.json.corrupt-')));
  });
}

test('a valid primary does not overwrite a backup whose metadata cannot be checked', t => {
  const f = fixture(t, { primary: current, backup: saved });
  const unlock = maskAccess(t, f.lastGoodFile);
  try {
    assert.equal(f.store.load().label, 'current');
    assert.match(f.reports.at(-1)?.message || '', /備份暫時無法寫入.*EACCES/);
    assert.ok(!f.reports.at(-1).message.includes(f.dir));
  } finally { unlock(); }
  assert.equal(fs.readFileSync(f.lastGoodFile, 'utf8'), saved);
});

test('a successful read of legacy data does not authorize migration without a preserved original', t => {
  const legacy = '{"label":"legacy"}';
  const f = fixture(t, { primary: legacy });
  const unlock = maskAccess(t, f.file, { read: false });
  const copy = fs.copyFileSync;
  const failure = t.mock.method(fs, 'copyFileSync', (source, ...args) => {
    if (source === f.file) throw Object.assign(new Error('injected migration copy failure'), { code: 'EACCES' });
    return copy(source, ...args);
  });
  try {
    assert.equal(f.store.load().label, 'default');
    assert.equal(f.store.getStatus().writeBlocked, true);
  } finally { failure.mock.restore(); unlock(); }
  assert.equal(fs.readFileSync(f.file, 'utf8'), legacy);
  assert.equal(f.reopen().load().label, 'legacy');
  assert.ok(fs.readdirSync(f.dir).some(name => name.startsWith('settings.json.pre-migration-v0-')));
});

test('genuinely absent primary and backup allow first use, and an absent backup is bootstrapped', t => {
  const f = fixture(t);
  assert.equal(f.store.load().label, 'default');
  assert.equal(f.store.getStatus().writeBlocked, false);
  assert.equal(f.store.save({ label: 'first' }), true);
  fs.unlinkSync(f.lastGoodFile);
  assert.equal(f.reopen().load().label, 'first');
  assert.equal(JSON.parse(fs.readFileSync(f.lastGoodFile)).label, 'first');
});
