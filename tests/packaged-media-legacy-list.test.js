'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  preparePackagedMediaStorage,
  getPreferredSiblingMediaDir,
  getVulnerableInstallMediaDir,
  MEDIA_MARKER_NAME, RECOVERY_REFERENCE_NAME,
} = require('../electron/packaged-media-storage');

function fixture(t, { source = 'file' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-legacy-media-list-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const userDataPath = path.join(root, 'profile');
  const executablePath = path.join(root, 'apps', 'fixture', 'app.exe');
  const legacy = getVulnerableInstallMediaDir(executablePath);
  const preferred = getPreferredSiblingMediaDir(executablePath);
  const config = path.join(userDataPath, 'data', 'media-storage.json');
  const installerRef = path.join(userDataPath, 'media-storage.ini');
  const originalBytes = JSON.stringify({ version: 1, mediaDir: legacy });
  const iniBytes = '[media]\npath=' + legacy + '\n';
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, originalBytes);
  fs.writeFileSync(installerRef, iniBytes);
  fs.mkdirSync(path.dirname(executablePath), { recursive: true });
  if (source !== 'missing') {
    fs.mkdirSync(legacy, { recursive: true });
    fs.writeFileSync(path.join(legacy, MEDIA_MARKER_NAME), 'marker\n');
    if (source === 'file') fs.writeFileSync(path.join(legacy, 'fixture-song.wav'), 'synthetic media');
  }

  let fault, copies = 0;
  const operations = [], counts = [];
  const names = ['mkdirSync', 'writeFileSync', 'renameSync', 'cpSync', 'rmSync', 'unlinkSync'];
  const mutations = Object.fromEntries(names.map((name) => [name, (...args) => {
    operations.push(name);
    if (name === 'cpSync') copies++;
    return fs[name](...args);
  }]));
  const fsImpl = {
    ...fs, ...mutations,
    readdirSync(dir, ...args) {
      if (dir === legacy && fault) throw Object.assign(new Error('injected read failure at ' + legacy), { code: fault });
      return fs.readdirSync(dir, ...args);
    },
  };
  return {
    root, legacy, preferred, config, installerRef, userDataPath,
    originalBytes, iniBytes, counts, operations,
    copies: () => copies,
    fault: (value) => { fault = value; },
    boot({ lateFailure, beforeCopy = true } = {}) {
      return preparePackagedMediaStorage({
        userDataPath, executablePath, fsImpl, platform: 'win32',
        ...(beforeCopy ? { onBeforeCopy(info) {
          counts.push(info.entries);
          if (lateFailure) fault = lateFailure;
        } } : {}),
      });
    },
  };
}

function assertNoMigration(f, result) {
  assert.equal(result.mediaDir, f.legacy);
  assert.equal(result.action, 'vulnerable-copy-failed');
  assert.equal(result.code, 'MEDIA_STORAGE_LEGACY_SOURCE_READ_FAILED');
  assert.ok(!result.reason.includes(f.root), 'no private path in the existing startup warning');
  assert.equal(fs.readFileSync(f.config, 'utf8'), f.originalBytes);
  assert.equal(fs.readFileSync(f.installerRef, 'utf8'), f.iniBytes);
  assert.equal(fs.readFileSync(path.join(f.legacy, 'fixture-song.wav'), 'utf8'), 'synthetic media');
  assert.equal(fs.existsSync(f.preferred), false);
  assert.deepEqual(f.operations, []);
}

for (const errno of ['EIO', 'EACCES', 'EBUSY']) {
  test('a legacy source listing error must not publish an empty sibling: ' + errno, (t) => {
    const f = fixture(t);
    f.fault(errno);
    const result = f.boot();
    assertNoMigration(f, result);
    assert.deepEqual(f.counts, []);
  });
}

test('a source error after the count dialog must not publish an empty sibling', (t) => {
  const f = fixture(t);
  const result = f.boot({ lateFailure: 'EIO' });
  assertNoMigration(f, result);
  assert.deepEqual(f.counts, [1]);
});

test('a source error before a headless copy still preserves the configured library; a later healthy launch can copy it', (t) => {
  const f = fixture(t);
  f.fault('EACCES');
  assertNoMigration(f, f.boot({ beforeCopy: false }));
  f.fault(null);
  const next = f.boot({ beforeCopy: false });
  assert.equal(next.action, 'copied-from-install-dir');
  assert.equal(next.copiedEntries, 1);
  assert.equal(f.copies(), 1);
  assert.equal(fs.readFileSync(path.join(f.preferred, 'fixture-song.wav'), 'utf8'), 'synthetic media');
  assert.equal(fs.readFileSync(path.join(f.legacy, 'fixture-song.wav'), 'utf8'), 'synthetic media');
  assert.equal(JSON.parse(fs.readFileSync(f.config, 'utf8')).mediaDir, f.preferred);
  assert.match(fs.readFileSync(f.installerRef, 'utf8'), /\[media\]\npath=/);
  assert.deepEqual(f.counts, []);
});

test('a verified empty old source still initializes the sibling and both references', (t) => {
  const f = fixture(t, { source: 'empty' });
  const result = f.boot();
  assert.equal(result.action, 'copied-from-install-dir');
  assert.equal(result.copiedEntries, 0);
  assert.equal(f.copies(), 0);
  assert.equal(result.mediaDir, f.preferred);
  assert.deepEqual(f.counts, [0]);
  assert.equal(JSON.parse(fs.readFileSync(f.config, 'utf8')).mediaDir, f.preferred);
  assert.equal(fs.readFileSync(f.installerRef, 'utf8'), '[media]\npath=' + f.preferred + '\n');
});

test('a genuinely absent old source still uses the marked installer recovery', (t) => {
  const f = fixture(t, { source: 'missing' });
  fs.mkdirSync(f.preferred, { recursive: true });
  fs.writeFileSync(path.join(f.preferred, MEDIA_MARKER_NAME), 'marker\n');
  fs.writeFileSync(path.join(f.preferred, 'preserved.wav'), 'synthetic preserved media');
  fs.writeFileSync(path.join(f.userDataPath, RECOVERY_REFERENCE_NAME), '[media]\npath=' + f.preferred + '\n');
  const result = f.boot();
  assert.equal(result.action, 'recovered-installer-backup');
  assert.equal(result.mediaDir, f.preferred);
  assert.equal(fs.readFileSync(path.join(f.preferred, 'preserved.wav'), 'utf8'), 'synthetic preserved media');
  assert.equal(JSON.parse(fs.readFileSync(f.config, 'utf8')).mediaDir, f.preferred);
  assert.deepEqual(f.counts, []);
});
