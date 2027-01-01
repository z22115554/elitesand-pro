'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(relative) { return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'); }

function fixture(failAt, code, { configuredDir, legacyRuntime = false, destinationEntries = [] } = {}) {
  const currentDir = '/virtual/library/downloads';
  const sourceDir = legacyRuntime ? '/virtual/downloads' : currentDir;
  const legacyDir = '/virtual/downloads';
  const record = [];
  const copied = [];
  const written = [];
  let destinationError = failAt === 'destination' ? code : undefined;
  let sourceError = failAt === 'source' ? code : undefined;
  function point(stage) {
    record.push(stage);
    if (failAt === stage) throw Object.assign(new Error('Injected failure: /private/path'), { code });
  }
  const mod = { exports: {} };
  vm.runInNewContext(read('server/services/media-storage.js'), {
    module: mod, process: { platform: 'linux', env: {} },
    require(name) {
      if (name === 'path') return path.posix;
      if (name === '../utils/app-paths') return { projectRoot: '/app', dataDir: '/virtual/data', downloadsDir: sourceDir };
      if (name === '../utils/safe-remove') return { safeRemove() { record.push('removed'); return true; } };
      assert.equal(name, 'fs');
      return {
        mkdirSync(dir) { point(dir === '/virtual/data' ? 'config-mkdir' : 'prepare'); },
        readFileSync() {
          if (!configuredDir) throw Object.assign(new Error('missing config'), { code: 'ENOENT' });
          return JSON.stringify({ mediaDir: configuredDir });
        },
        existsSync(dir) { return dir === currentDir && sourceError !== 'ENOENT'; },
        readdirSync(dir) {
          if (dir === currentDir && sourceError) {
            throw Object.assign(new Error('Injected failure: /private/path'), { code: sourceError });
          }
          if (dir === currentDir) return ['song.mp3'];
          if (dir === legacyDir) return ['earlier.mp3'];
          if (dir === '/virtual/other/Elitesand Pro Media') {
            if (destinationError) {
              throw Object.assign(new Error('Injected failure: /private/path'), { code: destinationError });
            }
            return destinationEntries.slice();
          }
          return [];
        },
        writeFileSync(file) { written.push(file); },
        renameSync(_tmp, target) { point(target.endsWith('.ini') ? 'settings-reference' : 'settings-main'); },
        cpSync(source) { point('copy'); copied.push(source); },
      };
    },
  });
  const src = read('server/routes/handlers/library.js');
  let handler;
  const logs = [];
  vm.runInNewContext(
    src.slice(src.indexOf("  socket.on('library:storage:migrate'"), src.indexOf("  socket.on('library:get'")),
    { mediaStorage: mod.exports, isLoopbackAddress: () => true, playState: {}, log: { warn(s) { logs.push(s); } },
      socket: { clientType: 'controller', on(_name, fn) { handler = fn; } } },
  );
  return { record, logs, copied, written, status: mod.exports.status,
    recover() { sourceError = undefined; }, recoverDestination() { destinationError = undefined; },
    run(parentDir = '/virtual/other') {
    let response;
    handler({ parentDir }, out => { response = out; });
    return JSON.parse(JSON.stringify(response));
  } };
}

test('failed preparation, copying, and settings send only stage codes and safe reasons', () => {
  for (const [phase, osCode, suffix, reason] of [
    ['prepare', 'EACCES', 'PREPARE', 'permission'],
    ['copy', 'ENOSPC', 'COPY', 'disk_full'],
    ['settings-main', 'EIO', 'SETTINGS', undefined],
  ]) {
    const f = fixture(phase, osCode);
    const got = f.run();
    const diagnostic = 'MEDIA_MIGRATION_' + suffix;
    assert.deepEqual(got, { ok: false, error: 'migration_failed', diagnostic, ...(reason ? { reason } : {}) });
    assert.equal(f.logs.length, 1);
    assert.match(f.logs[0], new RegExp(diagnostic));
    assert.doesNotMatch(JSON.stringify([got, f.logs]), /private\/path/);
    assert.ok(!f.record.includes('removed'));
  }
});

test('a committed media folder is usable when its installer reference is locked, and old files remain', () => {
  const f = fixture('settings-reference', 'EROFS');
  const result = f.run();
  assert.equal(result.ok, true);
  assert.equal(result.mediaDir, '/virtual/other/Elitesand Pro Media');
  assert.equal(result.oldFilesRemoved, false);
  assert.equal(result.installerReferencePending, true);
  assert.deepEqual(f.record, ['prepare', 'copy', 'config-mkdir', 'settings-main', 'settings-reference']);
  assert.deepEqual(f.logs, ['媒體庫原檔保留 [MEDIA_MIGRATION_INSTALLER_REFERENCE_PENDING]']);
});

test('validation still explains an invalid destination and successful migration keeps its sequence', () => {
  const f = fixture();
  const result = f.run('relative');
  assert.equal(result.diagnostic, 'MEDIA_MIGRATION_VALIDATION');
  assert.match(result.validationMessage, /valid destination/);
  assert.deepEqual(f.record, []);
  assert.equal(f.run().ok, true);
  assert.deepEqual(f.record, ['prepare', 'copy', 'config-mkdir', 'settings-main', 'settings-reference', 'removed']);
});

test('the panel reports the stage in every locale and ignores legacy raw errors', () => {
  const dict = require('../public/js/i18n').catalogs;
  const src = read('public/js/media-library.js');
  const start = src.indexOf('  function mediaMigrationFailureText(');
  assert.ok(start >= 0);
  for (const lang of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const ctx = { tr: s => s, tx: key => dict[lang][key] };
    vm.runInNewContext(src.slice(start, src.indexOf('  async function migrateStorage(', start)), ctx);
    for (const stage of ['SOURCE', 'PREPARE', 'COPY', 'SETTINGS', 'FAILED']) {
      const result = ctx.mediaMigrationFailureText({ diagnostic: 'MEDIA_MIGRATION_' + stage, message: '/private/path' });
      assert.ok(result.length > ('MEDIA_MIGRATION_' + stage).length + 2, lang);
      assert.match(result, new RegExp('MEDIA_MIGRATION_' + stage));
      assert.doesNotMatch(result, /private\/path/);
    }
  }
});

test('unreadable current source cannot fall back to older media or alter storage', () => {
  for (const code of ['EIO', 'EACCES', 'ENOTDIR']) {
    const f = fixture('source', code);
    const before = f.status();
    assert.equal(before.migrationSourceReadFailed, true, code);
    assert.equal(before.mediaEntryCount, null);
    assert.equal(before.migrationSourceDir, null);
    const expected = { ok: false, error: 'migration_failed', diagnostic: 'MEDIA_MIGRATION_SOURCE' };
    if (code === 'EACCES') expected.reason = 'permission';
    assert.deepEqual(f.run(), expected);
    assert.deepEqual(f.record, []);
    assert.deepEqual(f.copied, []);
    assert.equal(f.logs.length, 1);
    assert.match(f.logs[0], /MEDIA_MIGRATION_SOURCE/);
    assert.doesNotMatch(JSON.stringify([expected, f.logs]), /private\/path/);
    f.recover();
    assert.equal(f.status().mediaEntryCount, 1);
    assert.equal(f.run().ok, true);
    assert.deepEqual(f.copied, ['/virtual/library/downloads/song.mp3']);
  }
});

test('a genuinely missing current source still allows legacy media migration', () => {
  const f = fixture('source', 'ENOENT');
  const before = f.status();
  assert.equal(before.mediaDirExists, false);
  assert.equal(before.mediaEntryCount, 0);
  assert.equal(before.migrationSourceDir, '/virtual/downloads');
  assert.equal(before.migrationSourceEntryCount, 1);
  assert.equal(f.run().ok, true);
  assert.deepEqual(f.copied, ['/virtual/downloads/earlier.mp3']);
});

test('storage card explains a failed source read without advertising legacy fallback', async () => {
  const labels = require('../public/js/i18n').catalogs;
  const src = read('public/js/media-library.js');
  const render = src.slice(src.indexOf('  function renderStorage('), src.indexOf('  async function migrateStorage('));
  const start = src.indexOf('  async function promptLegacyMigration(');
  const prompt = src.slice(start, src.indexOf('  function refreshStorage(', start));
  for (const lang of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    let prompts = 0;
    const storageStatus = {};
    const storageChoose = {};
    const ctx = {
      tr: value => value, tx: key => labels[lang][key],
      storageInfo: null, mediaMigrationState: '', legacyPromptShown: false,
      storageCard: {}, storagePath: {}, storageStatus, storageChoose,
      window: { ElitesandShell: { chooseMediaLocation() {} }, PanelConfirm: { request() { prompts++; return false; } } },
    };
    vm.createContext(ctx);
    vm.runInContext(render + prompt, ctx);
    ctx.renderStorage({ ok: true, mediaDir: '/test', legacyMigrationRequired: true, migrationSourceReadFailed: true });
    assert.equal(storageStatus.textContent, labels[lang]['library.storage.sourceFailed']);
    assert.equal(ctx.mediaMigrationFailureText({ diagnostic: 'MEDIA_MIGRATION_SOURCE', reason: 'permission' }),
      labels[lang]['library.storage.sourceFailed'] + ' [MEDIA_MIGRATION_SOURCE]');
    assert.ok(storageStatus.textContent.length > 15);
    assert.equal(storageChoose.disabled, false);
    await ctx.promptLegacyMigration();
    assert.equal(prompts, 0);
    ctx.renderStorage({ ok: true, mediaDir: '/test', legacyMigrationRequired: true, migrationSourceDir: '/old', migrationSourceEntryCount: 2 });
    await ctx.promptLegacyMigration();
    assert.equal(prompts, 1);
  }
});


test('a recorded source that returns ENOENT does not authorize migration from legacy media', () => {
  const configuredDir = '/virtual/library/downloads';
  for (const legacyRuntime of [false, true]) {
    const f = fixture('source', 'ENOENT', { configuredDir, legacyRuntime });
    const unavailable = f.status();
    assert.equal(unavailable.configured, true);
    assert.equal(unavailable.migrationSourceReadFailed, true);
    assert.equal(unavailable.migrationSourceDir, null);
    assert.deepEqual(f.run(), { ok: false, error: 'migration_failed', diagnostic: 'MEDIA_MIGRATION_SOURCE' });
    assert.deepEqual(f.record, []);
    f.recover();
    if (legacyRuntime) {
      // The desktop can play from a legacy fallback until restarted; this
      // session still cannot change the recorded media source.
      assert.equal(f.run().diagnostic, 'MEDIA_MIGRATION_SOURCE');
      assert.deepEqual(f.record, []);
    } else {
      assert.equal(f.run().ok, true);
      assert.deepEqual(f.copied, [configuredDir + '/song.mp3']);
    }
  }
  const restarted = fixture(undefined, undefined, { configuredDir });
  assert.equal(restarted.run().ok, true);
  assert.deepEqual(restarted.copied, [configuredDir + '/song.mp3']);
});

test('an unreadable migration destination is not empty and cannot be prepared or adopted', () => {
  for (const code of ['EIO', 'EACCES', 'EPERM', 'ENOTDIR']) {
    const f = fixture('destination', code, { destinationEntries: ['existing.mp3'] });
    const reason = code === 'EACCES' || code === 'EPERM' ? { reason: 'permission' } : {};
    assert.deepEqual(f.run(), { ok: false, error: 'migration_failed', diagnostic: 'MEDIA_MIGRATION_PREPARE', ...reason });
    assert.deepEqual(f.record, [], 'no mkdir, copy, settings commit or source removal');
    assert.deepEqual(f.written, [], 'no marker or other write');
    assert.deepEqual(f.copied, []);
    assert.equal(f.logs.length, 1);
    assert.match(f.logs[0], /MEDIA_MIGRATION_PREPARE/);
    assert.doesNotMatch(f.logs[0], /private\/path/);

    f.recoverDestination();
    assert.equal(f.run().diagnostic, 'MEDIA_MIGRATION_VALIDATION', 'now known nonempty must still be refused');
    assert.deepEqual(f.record, []);
    assert.deepEqual(f.written, []);
    assert.equal(f.run('/virtual/empty').ok, true, 'an explicitly chosen empty target still works');
  }
});

test('a genuinely missing destination or one containing only its media marker can still be chosen', () => {
  for (const f of [
    fixture('destination', 'ENOENT'),
    fixture(undefined, undefined, { destinationEntries: ['.elitesand-pro-media-root'] }),
  ]) {
    assert.equal(f.run().ok, true);
    assert.deepEqual(f.copied, ['/virtual/library/downloads/song.mp3']);
    assert.deepEqual(f.record, ['prepare', 'copy', 'config-mkdir', 'settings-main', 'settings-reference', 'removed']);
  }
});
