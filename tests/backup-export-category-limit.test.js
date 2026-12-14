'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-export-category-limit-'));
process.env.ELITESAND_DATA_DIR = root;
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
const express = require('express');
const { createBackupRouter } = require('../server/routes/api/backup');
const { createBackupBuffer, inspectBackupBuffer } = require('../server/services/backup-archive');
const { stageRestore, applyPendingRestoreIfNeeded } = require('../server/services/backup-restore-apply');
const limit = 64 * 1024 * 1024;

function write(root, relative, body = 'test asset') {
  const filename = path.join(root, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, body);
  return filename;
}

function putTemplates(root) {
  const rev = '0123456789abcdef';
  const ids = ['x-one', 'x-two'];
  const templates = Object.fromEntries(ids.map(id => [id, { id, rev, version: '1.0.0' }]));
  write(root, 'custom-templates/installed.json', JSON.stringify({ version: 1, templates }));
  return ids.map(id => 'custom-templates/packages/' + id + '/' + rev + '/manifest.json');
}

test('a normal backup still exports, previews, and restores backgrounds and both template packages', () => {
  const dataDir = path.join(root, 'normal');
  const dest = path.join(root, 'restored');
  const files = ['backgrounds/test.png', ...putTemplates(dataDir)];
  for (const name of files) write(dataDir, name, name);
  const exported = createBackupBuffer({ dataDir, appVersion: '1.3.4' });
  const inspected = inspectBackupBuffer(exported.buffer, { currentAppVersion: '1.3.4' });
  assert.equal(inspected.ok, true);
  assert.equal(inspected.counts.customTemplates, 2);
  assert.equal(inspected.counts.assetFiles, 1);
  assert.equal(stageRestore({ dataDir: dest, buffer: exported.buffer, currentAppVersion: '1.3.4' }).ok, true);
  assert.equal(applyPendingRestoreIfNeeded({ dataDir: dest, appVersion: '1.3.4' }).ok, true);
  for (const name of files) assert.equal(fs.readFileSync(path.join(dest, name), 'utf8'), name);
});

test('an over-budget template is not silently dropped from an otherwise successful backup', () => {
  const dataDir = path.join(root, 'template-limit');
  const files = putTemplates(dataDir);
  for (const name of files) write(dataDir, name, name);
  const large = write(dataDir, files[1].replace('manifest.json', 'assets/large.png'));
  fs.truncateSync(large, limit + 1);
  assert.throws(() => createBackupBuffer({ dataDir, appVersion: '1.3.4' }),
    (err) => err.code === 'BACKUP_EXPORT_CATEGORY_LIMIT' && /客製模板/.test(err.message));
  assert.equal(fs.statSync(large).size, limit + 1);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(dataDir, 'custom-templates/installed.json'), 'utf8')).templates).length, 2);
});

test('the HTTP export reports over-budget backgrounds without a download and can retry', async () => {
  const dataDir = path.join(root, 'background-limit');
  const existing = write(dataDir, 'backgrounds/keep.png');
  const large = write(dataDir, 'backgrounds/over-limit.png');
  fs.truncateSync(large, limit + 1);
  const app = express();
  app.use(express.json());
  app.use('/api', createBackupRouter({ dataDir, appVersion: '1.3.4', requirePin: (_req, _res, next) => next() }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const send = () => fetch('http://127.0.0.1:' + server.address().port + '/api/backup/export', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    const blocked = await send();
    assert.equal(blocked.status, 422);
    assert.equal(blocked.headers.get('content-disposition'), null);
    const info = await blocked.json();
    assert.equal(info.code, 'BACKUP_EXPORT_CATEGORY_LIMIT');
    assert.match(info.error, /自訂背景圖/);
    assert.doesNotMatch(info.error, /over-limit\.png/);
    assert.equal(fs.statSync(large).size, limit + 1);
    assert.equal(fs.readFileSync(existing, 'utf8'), 'test asset');
    fs.truncateSync(large, 4);
    const retried = await send();
    assert.equal(retried.status, 200);
    const inspected = inspectBackupBuffer(Buffer.from(await retried.arrayBuffer()), { currentAppVersion: '1.3.4' });
    assert.equal(inspected.ok, true);
    assert.equal(inspected.counts.assetFiles, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// Only lower the limits inside this isolated module so the boundary tests use
// small, ordinary ZIPs written by the actual adm-zip dependency.
function archiveWithLimits(limits) {
  const filename = require.resolve('../server/services/backup-archive');
  let source = fs.readFileSync(filename, 'utf8');
  for (const [name, value] of Object.entries(limits)) {
    const declaration = new RegExp(`const ${name} = [^;]+;`);
    assert.match(source, declaration);
    source = source.replace(declaration, `const ${name} = ${value};`);
  }
  const mod = { exports: {} };
  const load = require('node:vm').compileFunction(source, ['require', 'module'], { filename });
  load(require('node:module').createRequire(filename), mod);
  return mod.exports;
}

function forLimits(name) {
  const dataDir = path.join(root, name);
  const asset = write(dataDir, 'backgrounds/test.png', 'fixture');
  return { dataDir, asset, appVersion: '1.3.4', createdAt: new Date('2026-12-13T12:00:00Z') };
}

const isArchiveLimit = (reason) => (err) =>
  err.code === 'BACKUP_EXPORT_ARCHIVE_LIMIT' && err.message.includes(reason);

test('export file count includes the manifest and rejects over budget before reading media', () => {
  const options = forLimits('archive-count');
  const at = archiveWithLimits({ MAX_ZIP_ENTRIES: 2 });
  assert.equal(at.inspectBackupBuffer(at.createBackupBuffer(options).buffer, { currentAppVersion: '1.3.4' }).ok, true);
  const over = archiveWithLimits({ MAX_ZIP_ENTRIES: 1 });
  const fsImpl = { ...fs, readFileSync(filename, ...args) {
    assert.notEqual(filename, options.asset, 'the predictable overflow should not read the media');
    return fs.readFileSync(filename, ...args);
  } };
  assert.throws(() => over.createBackupBuffer({ ...options, fsImpl }), isArchiveLimit('檔案數量'));
});

test('export checks expanded bytes including manifest, and catches a file growing after collection', () => {
  const options = forLimits('archive-expanded');
  const real = createBackupBuffer(options);
  const raw = new (require('adm-zip'))(real.buffer).getEntries();
  const actual = raw.reduce((total, item) => total + item.header.size, 0);
  const at = archiveWithLimits({ MAX_UNCOMPRESSED_BYTES: actual });
  assert.equal(at.inspectBackupBuffer(at.createBackupBuffer(options).buffer, { currentAppVersion: '1.3.4' }).ok, true);
  for (const cap of [6, actual - 1]) {
    assert.throws(() => archiveWithLimits({ MAX_UNCOMPRESSED_BYTES: cap }).createBackupBuffer(options), isArchiveLimit('解壓後總大小'));
  }
  const fsImpl = { ...fs, readFileSync(filename, ...args) {
    return filename === options.asset ? Buffer.from('a little larger now') : fs.readFileSync(filename, ...args);
  } };
  assert.throws(() => archiveWithLimits({ MAX_UNCOMPRESSED_BYTES: 8 }).createBackupBuffer({ ...options, fsImpl }),
    isArchiveLimit('解壓後總大小'));
});

test('a compressed ZIP and manifest honor the same exact boundary as inspection', () => {
  const options = forLimits('archive-serialized');
  const real = createBackupBuffer(options);
  const manifestSize = new (require('adm-zip'))(real.buffer).getEntry('manifest.json').header.size;
  const at = archiveWithLimits({ MAX_ZIP_BYTES: real.buffer.length, MAX_MANIFEST_BYTES: manifestSize });
  assert.equal(at.inspectBackupBuffer(at.createBackupBuffer(options).buffer, { currentAppVersion: '1.3.4' }).ok, true);
  for (const [limits, reason] of [
    [{ MAX_ZIP_BYTES: real.buffer.length - 1 }, '壓縮檔總大小'],
    [{ MAX_MANIFEST_BYTES: manifestSize - 1 }, '備份清單大小'],
  ]) {
    assert.throws(() => archiveWithLimits(limits).createBackupBuffer(options), isArchiveLimit(reason));
  }
});

test('HTTP export surfaces a total-limit error instead of offering an unusable ZIP', async () => {
  const { dataDir } = forLimits('archive-http');
  const archive = archiveWithLimits({ MAX_ZIP_ENTRIES: 1 });
  const routeFilename = require.resolve('../server/routes/api/backup');
  const routeRequire = require('node:module').createRequire(routeFilename);
  const mod = { exports: {} };
  const load = require('node:vm').compileFunction(fs.readFileSync(routeFilename, 'utf8'),
    ['require', 'module'], { filename: routeFilename });
  load((name) => name === '../../services/backup-archive' ? archive : routeRequire(name), mod);
  const app = express();
  app.use(express.json());
  app.use('/api', mod.exports.createBackupRouter({ dataDir, appVersion: '1.3.4', requirePin: (_req, _res, next) => next() }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/backup/export', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(response.status, 422);
    assert.equal(response.headers.get('content-disposition'), null);
    const info = await response.json();
    assert.equal(info.code, 'BACKUP_EXPORT_ARCHIVE_LIMIT');
    assert.match(info.error, /檔案數量/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test.after(() => fs.rmSync(root, { recursive: true, force: true }));
