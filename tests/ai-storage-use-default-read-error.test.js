'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const storage = require('../electron/ai-storage');
const { createAiStorageIpc } = require('../electron/ai-storage-ipc');
const { codeOf } = require('../electron/ai-storage-maintenance');
const { createCatalog } = require('../electron/ai-storage-i18n');

function fixture(t, { raw, fault, existsReportsMissing = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ai-default-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  const previous = path.join(root, 'Elitesand-Pro-AI-previous');
  const other = path.join(root, 'Elitesand-Pro-AI-other');
  const known = path.join(root, 'Elitesand-Pro-AI-known');
  const config = path.join(dataDir, storage.CONFIG);
  const folderList = path.join(dataDir, storage.FOLDER_LIST);
  const oldAIFile = path.join(previous, 'synthetic-component');
  for (const dir of [dataDir, previous, other, known]) fs.mkdirSync(dir);
  fs.writeFileSync(oldAIFile, 'previous data');
  const original = { directory: previous, backup: other, backupDigest: 'previous digest', known: [previous, other, known] };
  if (raw !== null) {
    fs.writeFileSync(config, raw ?? JSON.stringify(original, null, 2));
    storage.syncFolderList(dataDir);
  }

  const fsImpl = Object.create(fs);
  const mutations = [];
  for (const method of ['writeFileSync', 'renameSync', 'unlinkSync', 'mkdirSync']) {
    fsImpl[method] = (...args) => {
      mutations.push([method, args[0]]);
      return fs[method](...args);
    };
  }
  let readFault = fault;
  fsImpl.readFileSync = (file, ...args) => {
    if (file === config && readFault) throw Object.assign(new Error('injected config read error'), { code: readFault });
    return fs.readFileSync(file, ...args);
  };
  fsImpl.existsSync = file => file === config && readFault && existsReportsMissing ? false : fs.existsSync(file);
  return {
    dataDir, previous, other, known, config, oldAIFile, folderList, original, mutations, fsImpl,
    recover: () => { readFault = null; },
  };
}

// The IPC caller models the normal desktop panel; no Electron, ACL, download or provider runs.
function desktop(f, active = { directory: f.dataDir, mode: 'unsafe-configured', reason: 'config' }) {
  const senderFrame = { url: 'http://127.0.0.1:1234/panel' };
  const sender = { mainFrame: senderFrame };
  const caller = { window: { webContents: sender }, port: 1234, ownsServer: true, isPackaged: true, platform: 'win32' };
  let relaunches = 0;
  let picked = 0;
  const ipc = createAiStorageIpc({
    getContext: () => ({ dataDir: f.dataDir, active, caller, locale: 'zh-TW' }),
    dialog: { showOpenDialog: async () => { picked++; return { canceled: true }; } },
    getWindow: () => caller.window,
    relaunch: () => { relaunches++; },
    storageImpl: {
      readConfig: dir => storage.readConfig(dir, { fsImpl: f.fsImpl }),
      useDefaultLocation: dir => storage.useDefaultLocation(dir, { fsImpl: f.fsImpl }),
    },
    maintenance: { codeOf, status: () => ({ leftovers: [], backup: null }) },
  });
  return {
    handle: (action, event = { senderFrame, sender }) => ipc.handle(event, action),
    relaunches: () => relaunches,
    picked: () => picked,
  };
}

for (const [fault, expected, existsReportsMissing] of [
  ['EIO', 'IO', false], ['EACCES', 'ACCESS', false], ['EBUSY', 'ACCESS', false], ['EIO', 'IO', true],
]) {
  test(`Use default preserves recorded locations when reading the active configuration yields ${fault}, exists shortcut=${existsReportsMissing}`, async t => {
    const f = fixture(t, { fault, existsReportsMissing });
    const configBefore = fs.readFileSync(f.config);
    const folderListBefore = fs.readFileSync(f.folderList);
    if (!existsReportsMissing) {
      const start = await storage.resolveAiStorage(f.dataDir, { fsImpl: f.fsImpl, isPackaged: true, platform: 'win32' });
      assert.equal(start.mode, 'unsafe-configured');
      assert.equal(start.reason, 'config');
      assert.equal(start.directory, f.dataDir);
    }
    const panel = desktop(f);
    assert.deepEqual(await panel.handle('use-default'), { ok: false, error: expected });
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
      const message = createCatalog(locale).error(expected);
      assert.ok(message && message !== expected && !message.includes(f.dataDir));
    }
    assert.equal((await panel.handle('status')).restartNeeded, null);
    assert.deepEqual(f.mutations, [], 'neither configuration nor its tracking list is written');
    assert.deepEqual(fs.readFileSync(f.config), configBefore);
    assert.deepEqual(fs.readFileSync(f.folderList), folderListBefore);
    assert.equal(fs.readFileSync(f.oldAIFile, 'utf8'), 'previous data');
    assert.equal(panel.relaunches(), 0);

    f.recover();
    const result = await panel.handle('use-default');
    assert.equal(result.ok, true);
    assert.equal(result.restartNeeded, 'switched');
    const saved = JSON.parse(fs.readFileSync(f.config, 'utf8'));
    assert.equal(saved.directory, f.dataDir);
    assert.equal(saved.backup, f.other, 'the existing other copy is not replaced');
    assert.deepEqual(saved.known, f.original.known, 'the previous active and other known roots remain available');
    assert.equal(fs.readFileSync(f.oldAIFile, 'utf8'), 'previous data');
    assert.equal(panel.relaunches(), 0, 'the separate Restart action remains explicit');
  });
}

for (const [label, raw] of [['no prior configuration', null], ['readable malformed configuration', '{']]) {
  test(`Use default still works with ${label}`, async t => {
    const f = fixture(t, { raw });
    const panel = desktop(f);
    const result = await panel.handle('use-default');
    assert.equal(result.ok, true);
    assert.equal(result.restartNeeded, 'switched');
    assert.deepEqual(JSON.parse(fs.readFileSync(f.config, 'utf8')), {
      directory: f.dataDir, backup: null, backupDigest: null, known: [],
    });
    assert.equal(fs.readFileSync(f.oldAIFile, 'utf8'), 'previous data');
    assert.equal(panel.relaunches(), 0);
  });
}

test('cancelling the separate Choose action does not change any location', async t => {
  const f = fixture(t);
  const panel = desktop(f);
  const original = fs.readFileSync(f.config);
  assert.deepEqual(await panel.handle('choose'), { ok: false, cancelled: true });
  assert.equal(panel.picked(), 1);
  assert.deepEqual(f.mutations, []);
  assert.deepEqual(fs.readFileSync(f.config), original);
  assert.equal(panel.relaunches(), 0);
});
