'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const express = require('express');
const { createBackupRouter } = require('../server/routes/api/backup');
const { createBackupBuffer } = require('../server/services/backup-archive');
const { applyPendingRestoreIfNeeded, stageRestore } = require('../server/services/backup-restore-apply');

test('the lightweight backup status reads the same pending prefs and result without touching lyric sidecars', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elite-backup-summary-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const src = path.join(root, 'old'), dataDir = path.join(root, 'new');
  fs.mkdirSync(src); fs.mkdirSync(dataDir);
  const sidecars = path.join(src, 'library-lyrics');
  fs.mkdirSync(sidecars);
  fs.writeFileSync(path.join(sidecars, 'one.json'), '{"id":"test","lyrics":"song"}');
  const bundle = createBackupBuffer({ dataDir: src, appVersion: '1.3.4', clientPrefs: { 'vk-volume': '0.37' } });
  assert.equal(stageRestore({ dataDir, buffer: bundle.buffer, currentAppVersion: '1.3.4' }).ok, true);
  assert.equal(applyPendingRestoreIfNeeded({ dataDir, appVersion: '1.3.4' }).ok, true);

  const originalStat = fs.lstatSync;
  let sidecarStats = 0;
  t.mock.method(fs, 'lstatSync', (filename, ...args) => {
    if (typeof filename === 'string' && path.dirname(filename) === path.join(dataDir, 'library-lyrics')) sidecarStats++;
    return originalStat(filename, ...args);
  });
  const app = express();
  let authorized = 0;
  app.use('/api', createBackupRouter({ dataDir, appVersion: '1.3.4', requirePin: (_req, _res, next) => { authorized++; next(); } }));
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const location = `http://127.0.0.1:${server.address().port}/api/backup/status`;
  const read = async (query = '') => {
    const response = await fetch(location + query);
    assert.equal(response.ok, true);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  };
  const lightweight = await read('?summary=0');
  assert.equal(lightweight.summary, null);
  assert.equal(sidecarStats, 0);
  assert.equal(lightweight.isLoopback, true);
  assert.equal(lightweight.pendingClientPrefs.prefs['vk-volume'], '0.37');
  assert.equal(lightweight.lastRestoreResult.ok, true);
  const full = await read();
  assert.equal(full.summary.lyricCount, 1);
  assert.equal(sidecarStats, 1);
  assert.deepEqual({ ...full, summary: null }, lightweight);
  assert.equal((await read('?summary=unexpected')).summary.lyricCount, 1);
  assert.equal(authorized, 3);
});

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-settings-backup.js'), 'utf8');
function backupPanel() {
  let shown = false, sizeChange, auth, summaryCount = 2, pending = true;
  const paths = [], nodes = new Map(), prefs = new Map(), fullReplies = [];
  const result = (json) => ({ ok: true, json: async () => json });
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      textContent: '', hidden: true,
      getClientRects: () => shown ? [{}] : [],
      classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {},
    });
    return nodes.get(id);
  };
  vm.runInNewContext(source, {
    window: {},
    document: { readyState: 'complete', getElementById: node, documentElement: { setAttribute() {} } },
    ResizeObserver: class { constructor(fn) { sizeChange = fn; } observe() {} },
    SocketClient: { on(event, fn) { assert.equal(event, 'auth:ok'); auth = fn; } },
    localStorage: { getItem: key => prefs.get(key), setItem: (key, value) => prefs.set(key, value) },
    fetch: async url => {
      paths.push(url);
      if (url.endsWith('ack-client-prefs')) { pending = false; return result({ ok: true }); }
      if (!url.includes('summary=0') && fullReplies.length) return fullReplies.shift()();
      return result({
        ok: true, isLoopback: true,
        summary: url.includes('summary=0') ? null : { songCount: summaryCount, lyricCount: 1, estimatedBytes: 60 },
        pendingClientPrefs: pending ? { prefs: { 'vk-volume': '0.37' } } : null,
        lastRestoreResult: { ok: true, appliedAt: '2026-01-01T00:00:00Z', counts: { songs: 2 } },
      });
    },
  });
  return {
    show(visible) { shown = visible; sizeChange(); },
    setSongCount(n) { summaryCount = n; },
    queueFullReply(fn) { fullReplies.push(fn); },
    node, prefs, paths, auth,
  };
}
const turn = () => new Promise(resolve => setImmediate(resolve));

test('startup and hidden re-auth preserve restore handoff, visible edges refresh once, and re-opening reads fresh counts', async () => {
  const panel = backupPanel();
  await turn();
  assert.deepEqual(panel.paths, ['/api/backup/status?summary=0', '/api/backup/ack-client-prefs']);
  assert.equal(panel.prefs.get('vk-volume'), '0.37');
  assert.equal(panel.node('backup-last-result-box').hidden, false);
  assert.equal(panel.node('backup-current-summary').textContent, '');
  panel.show(true);
  assert.equal(panel.node('backup-current-summary').textContent, '讀取中…');
  await turn();
  assert.match(panel.node('backup-current-summary').textContent, /歌曲 2 首/);
  panel.show(true);
  panel.show(true);
  await turn();
  assert.equal(panel.paths.filter(p => p === '/api/backup/status').length, 1);
  panel.show(false);
  panel.setSongCount(4);
  await panel.auth();
  assert.equal(panel.paths.at(-1), '/api/backup/status?summary=0');
  panel.show(true);
  assert.equal(panel.node('backup-current-summary').textContent, '讀取中…');
  await turn();
  assert.match(panel.node('backup-current-summary').textContent, /歌曲 4 首/);
  panel.setSongCount(5);
  await panel.auth();
  assert.equal(panel.paths.at(-1), '/api/backup/status');
  assert.match(panel.node('backup-current-summary').textContent, /歌曲 5 首/);
});


test('the visible summary exits loading after failures and can recover on re-open or auth', async () => {
  const panel = backupPanel();
  await turn();
  const summary = panel.node('backup-current-summary');
  const failures = [
    () => ({ ok: false }),
    () => ({ ok: true, json: async () => ({ ok: false }) }),
    () => ({ ok: true, json: async () => { throw new SyntaxError('invalid response'); } }),
    () => { throw new Error('timed out'); },
    () => ({ ok: true, json: async () => ({ ok: true, summary: null }) }),
  ];
  for (const failure of failures) {
    panel.queueFullReply(failure);
    panel.show(true);
    assert.equal(summary.textContent, '讀取中…');
    await turn();
    assert.equal(summary.textContent, '無法讀取備份摘要。請重新開啟此區塊重試。');
    panel.show(false);
  }
  panel.show(true);
  await turn();
  assert.match(summary.textContent, /歌曲 2 首/);
  panel.queueFullReply(() => ({ ok: false }));
  await panel.auth();
  assert.match(summary.textContent, /無法讀取備份摘要/);
  await panel.auth();
  assert.match(summary.textContent, /歌曲 2 首/);
});

test('a late backup-summary failure cannot replace a newer successful summary', async () => {
  const panel = backupPanel();
  await turn();
  let reply;
  panel.queueFullReply(() => new Promise(resolve => { reply = resolve; }));
  panel.show(true);
  panel.setSongCount(3);
  await panel.auth();
  reply({ ok: false });
  await turn();
  assert.match(panel.node('backup-current-summary').textContent, /歌曲 3 首/);
});

test('a delayed local panel cannot acknowledge the next restore, even for identical ZIP contents and time', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elite-prefs-owner-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const src = path.join(dir, 'src'), dataDir = path.join(dir, 'target');
  fs.mkdirSync(src); fs.mkdirSync(dataDir);
  const now = new Date('2026-12-28T12:00:00Z');
  const backup = createBackupBuffer({ dataDir: src, appVersion: '1.3.4', clientPrefs: { 'vk-volume': '0.36' } });
  const apply = () => {
    assert.equal(stageRestore({ dataDir, buffer: backup.buffer, currentAppVersion: '1.3.4', now }).ok, true);
    assert.equal(applyPendingRestoreIfNeeded({ dataDir, appVersion: '1.3.4', now }).ok, true);
  };
  const app = express();
  app.use(express.json());
  app.use('/api', createBackupRouter({ dataDir, appVersion: '1.3.4', requirePin: (_q, _s, next) => next() }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  const status = async () => (await fetch(url + '/api/backup/status?summary=0')).json();
  const post = body => fetch(url + '/api/backup/ack-client-prefs', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });

  apply();
  const first = await status();
  // Run the production panel startup. Hold the POST as if a panel were suspended after applying A.
  let capture;
  const pendingPost = new Promise(resolve => { capture = resolve; });
  const initialStorage = new Map();
  vm.runInNewContext(source, {
    window: {}, document: { readyState: 'complete', getElementById: () => null },
    localStorage: { getItem: k => initialStorage.get(k), setItem: (k,v) => initialStorage.set(k,v) },
    fetch: (route, opts) => {
      if (route.endsWith('ack-client-prefs')) {
        capture(JSON.parse(opts.body));
        return Promise.resolve({ ok: true });
      }
      return fetch(url + route, opts);
    },
  });
  const fromPanelA = await pendingPost;
  assert.equal(initialStorage.get('vk-volume'), '0.36');

  apply();
  const second = await status();
  assert.equal(second.pendingClientPrefs.appliedAt, first.pendingClientPrefs.appliedAt);
  assert.deepEqual(second.pendingClientPrefs.prefs, first.pendingClientPrefs.prefs);
  assert.equal((await post(fromPanelA)).status, 409, 'an old POST must not clear a newer batch');
  assert.ok((await status()).pendingClientPrefs);
  assert.match(second.pendingClientPrefsReceipt, /^[a-f0-9]{64}$/);
  assert.notEqual(second.pendingClientPrefsReceipt, first.pendingClientPrefsReceipt);
  assert.equal(fromPanelA.receipt, first.pendingClientPrefsReceipt);
  assert.equal((await post({})).status, 409, 'older unscoped clients may not delete the pending handoff');
  assert.equal((await post({ dismissLastResult: true })).status, 200);
  const afterDismiss = await status();
  assert.equal(afterDismiss.lastRestoreResult, null);
  assert.equal(afterDismiss.pendingClientPrefsReceipt, second.pendingClientPrefsReceipt);

  // Fresh process can observe the same batch; no in-memory client/session identity is required.
  const child = require('node:child_process').spawnSync(process.execPath, ['-e',
    "const r=require(process.argv[1]).getPendingRestoreStatus({dataDir:process.argv[2],includePrefsReceipt:true});process.stdout.write(r.pendingClientPrefsReceipt);",
    require.resolve('../server/services/backup-restore-apply'), dataDir], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, second.pendingClientPrefsReceipt);
  assert.equal((await post({ receipt: child.stdout })).status, 200);
  assert.equal((await status()).pendingClientPrefs, null);
  assert.equal((await post({ receipt: child.stdout })).status, 200, 'duplicate ACK after removal is a no-op');
});

test('existing pending file from before restore identities can be acknowledged on reload without losing it to a blind ACK', (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elite-prefs-legacy-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const file = path.join(dataDir, 'pending-client-prefs.json');
  const payload = { appliedAt: 'old', prefs: { 'vk-volume': '0.75' } };
  fs.writeFileSync(file, JSON.stringify(payload));
  const { ackPendingClientPrefs, getPendingRestoreStatus } = require('../server/services/backup-restore-apply');
  const read = () => getPendingRestoreStatus({ dataDir, includePrefsReceipt: true });
  assert.deepEqual(read().pendingClientPrefs, payload);
  assert.equal(ackPendingClientPrefs({ dataDir, receipt: null }).ok, false);
  const receipt = read().pendingClientPrefsReceipt;
  assert.ok(receipt);
  const busy = Object.create(fs);
  busy.unlinkSync = (p) => { if (p === file) throw Object.assign(new Error('fixture in use'), { code: 'EBUSY' }); return fs.unlinkSync(p); };
  busy.rmSync = (p, ...args) => { if (p === file) throw Object.assign(new Error('fixture in use'), { code: 'EBUSY' }); return fs.rmSync(p, ...args); };
  assert.equal(ackPendingClientPrefs({ dataDir, receipt, fsImpl: busy }).ok, false);
  assert.deepEqual(read().pendingClientPrefs, payload);
  assert.equal(ackPendingClientPrefs({ dataDir, receipt }).ok, true);
  assert.equal(read().pendingClientPrefs, null);
});
