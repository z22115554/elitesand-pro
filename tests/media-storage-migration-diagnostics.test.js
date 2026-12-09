'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(relative) { return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'); }

function fixture(failAt, code) {
  const sourceDir = '/virtual/library/downloads';
  const record = [];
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
        existsSync() { return false; },
        readdirSync(dir) { return dir === sourceDir ? ['song.mp3'] : []; },
        writeFileSync() {},
        renameSync(_tmp, target) { point(target.endsWith('.ini') ? 'settings-reference' : 'settings-main'); },
        cpSync() { point('copy'); },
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
  return { record, logs, run(parentDir = '/virtual/other') {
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
  for (const lang of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    const ctx = { tr: s => s, tx: key => dict[lang][key] };
    vm.runInNewContext(src.slice(start, src.indexOf('  async function migrateStorage(', start)), ctx);
    for (const stage of ['PREPARE', 'COPY', 'SETTINGS', 'FAILED']) {
      const result = ctx.mediaMigrationFailureText({ diagnostic: 'MEDIA_MIGRATION_' + stage, message: '/private/path' });
      assert.ok(result.length > ('MEDIA_MIGRATION_' + stage).length + 2, lang);
      assert.match(result, new RegExp('MEDIA_MIGRATION_' + stage));
      assert.doesNotMatch(result, /private\/path/);
    }
  }
});
