'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const m = require('../electron/ai-storage-maintenance');
const storage = require('../electron/ai-storage');
const { createAiStorageIpc, isTrustedCaller, isPanelUrl } = require('../electron/ai-storage-ipc');
const { createPreflightHandler } = require('../server/routes/api/ai-storage-preflight');

const PORT = 3000;
function desktop() {
  const mainFrame = { url: `http://127.0.0.1:${PORT}/panel?electronShell=1&locale=zh-TW` };
  const window = { webContents: { mainFrame } };
  return { window, event: { sender: window.webContents, senderFrame: mainFrame } };
}

test('IPC caller check: only the main frame of our own panel, packaged Windows, owning the server', () => {
  const { window, event } = desktop();
  const caller = { window, port: PORT, ownsServer: true, isPackaged: true, platform: 'win32', isSpoutExperiment: false, headless: false };
  assert.equal(isTrustedCaller(event, caller), true);
  const other = { webContents: { mainFrame: {} } };
  assert.equal(isTrustedCaller({ ...event, sender: other.webContents }, caller), false, 'another window');
  assert.equal(isTrustedCaller({ ...event, senderFrame: { url: event.senderFrame.url } }, caller), false, 'a sub-frame with the same URL');
  for (const flag of [{ ownsServer: false }, { isPackaged: false }, { platform: 'darwin' }, { isSpoutExperiment: true }, { headless: true }]) {
    assert.equal(isTrustedCaller(event, { ...caller, ...flag }), false, JSON.stringify(flag));
  }
  assert.equal(isTrustedCaller(null, caller), false);
  for (const url of [`http://127.0.0.1:${PORT}/panel`, `http://127.0.0.1:${PORT}/panel?x=1#ai`]) assert.equal(isPanelUrl(url, PORT), true, url);
  for (const url of [`http://127.0.0.1:${PORT}/panelx`, `http://127.0.0.1:${PORT}/remote`, `http://127.0.0.1:${PORT + 1}/panel`, `https://127.0.0.1:${PORT}/panel`,
    `http://127.0.0.2:${PORT}/panel`, `http://localhost:${PORT}/panel`, `http://u:p@127.0.0.1:${PORT}/panel`, `http://127.0.0.1:${PORT}.evil.test/panel`, 'not a url', '']) {
    assert.equal(isPanelUrl(url, PORT), false, url);
  }
});

async function fixture(t, { mode = 'configured', verify = async () => ({ 'ai-runtime': true, 'align-runtime': true }), maintenance } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-ipc-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  for (const name of ['ai-runtime', 'align-runtime']) {
    await fsp.mkdir(path.join(data, name), { recursive: true });
    await fsp.writeFile(path.join(data, name, 'x.bin'), name);
  }
  const dest = path.join(root, 'dest');
  await fsp.mkdir(dest);
  const { window, event } = desktop();
  const calls = { relaunch: 0, picker: [], recheck: 0, useDefault: 0 };
  let active = { directory: data, mode };
  let picked = dest;
  const ipc = createAiStorageIpc({
    getContext: () => ({ dataDir: data, active, installRoot: path.join(root, 'install'), locale: 'zh-TW',
      caller: { window, port: PORT, ownsServer: true, isPackaged: true, platform: 'win32', isSpoutExperiment: false, headless: false } }),
    dialog: { showOpenDialog: async (_w, options) => { calls.picker.push(options.title); return picked ? { canceled: false, filePaths: [picked] } : { canceled: true, filePaths: [] }; } },
    shell: { openPath: async () => '' },
    getWindow: () => window,
    relaunch: () => { calls.relaunch++; },
    requestVerification: verify,
    ...(maintenance ? { maintenance } : {}),
    maintenanceOptions: { secure: async () => ({ state: 'ok', reason: 'verified' }) },
    storageImpl: { ...storage,
      recheckConfigured: async () => { calls.recheck++; return { state: 'ok', reason: 'verified' }; },
      useDefaultLocation: () => { calls.useDefault++; return {}; } },
  });
  return { root, data, dest, ipc, event, calls, setActive: v => { active = v; }, setPicked: v => { picked = v; } };
}

test('untrusted callers get nothing, not even status', async t => {
  const f = await fixture(t);
  const other = { sender: {}, senderFrame: {} };
  for (const action of ['status', 'move', 'cancel', 'restart', 'discard']) assert.deepEqual(await f.ipc.handle(other, action), { ok: false, error: 'LOCAL_DESKTOP_REQUIRED' });
  assert.equal(f.calls.relaunch, 0);
});

test('move: folder from the native picker (localized title), queued for later or restart-now with a one-shot token', async t => {
  const f = await fixture(t);
  assert.equal((await f.ipc.handle(f.event, 'move', { choice: 'forged', when: 'later' })).error, 'STALE', 'renderer cannot supply a path or id');
  const pick = await f.ipc.handle(f.event, 'pick', { locale: 'ja' });
  assert.equal(pick.parent, f.dest);
  assert.equal(f.calls.picker[0], 'AI コンポーネントの保存場所を選択');
  const later = await f.ipc.handle(f.event, 'move', { choice: pick.choice, when: 'later' });
  assert.equal(later.ok, true);
  assert.equal(later.pending.action, 'move');
  assert.equal(later.pending.parent, f.dest);
  assert.equal(later.pending.restartNonce, undefined);
  assert.equal(f.calls.relaunch, 0);
  assert.equal((await f.ipc.handle(f.event, 'move', { choice: pick.choice, when: 'later' })).error, 'STALE', 'a choice is used once');
  await f.ipc.handle(f.event, 'cancel');
  assert.equal(m.pending(f.data), null);
  const again = await f.ipc.handle(f.event, 'pick', {});
  const now = await f.ipc.handle(f.event, 'move', { choice: again.choice, when: 'restart' });
  assert.deepEqual(now, { ok: true, restarting: true });
  assert.equal(f.calls.relaunch, 1);
  const op = m.pending(f.data);
  assert.equal(op.restartNonce.length, 64);
  assert.equal(m.consumeRestartToken(f.data, op).valid, true);
  f.setPicked(null);
  assert.deepEqual(await f.ipc.handle(f.event, 'pick', {}), { ok: false, cancelled: true });
});

test('remove/cleanup/purge are queued only, errors come back as codes', async t => {
  const f = await fixture(t);
  const r = await f.ipc.handle(f.event, 'remove', { group: 'align', when: 'later' });
  assert.equal(r.pending.group, 'align');
  assert.equal((await f.ipc.handle(f.event, 'remove', { group: 'section' })).error, 'ALREADY_PENDING');
  await f.ipc.handle(f.event, 'cancel');
  assert.equal((await f.ipc.handle(f.event, 'remove', { group: '../x' })).error, 'INVALID');
  assert.equal((await f.ipc.handle(f.event, 'cleanup')).error, 'INVALID_BACKUP');
  assert.equal((await f.ipc.handle(f.event, 'purge')).error, 'INVALID');
  assert.equal((await f.ipc.handle(f.event, 'format-disk')).error, 'INVALID');
  assert.ok(fs.existsSync(path.join(f.data, 'align-runtime', 'x.bin')));
});

// A file of the copy in use touched after the move: the quick path (verified
// at the move, unchanged since) no longer applies, so full verification is due.
function touchedSinceMove(directory) {
  const file = path.join(directory, 'ai-runtime', 'x.bin');
  const later = new Date(Date.now() + 60 * 1000);
  fs.utimesSync(file, later, later);
}

test('keep-in-use (discard) requires the components\' own verification of a copy changed since the move', async t => {
  for (const [verify, expected] of [
    [async () => ({ 'ai-runtime': false, 'align-runtime': true }), 'VERIFY_FAILED'],
    [async () => ({ 'align-runtime': true }), 'VERIFY_FAILED'],
    [async () => null, 'VERIFY_UNAVAILABLE'],
    [async () => { throw Error('timeout'); }, 'VERIFY_UNAVAILABLE'],
  ]) {
    const f = await fixture(t, { verify });
    const moved = await m.apply(f.data, f.data, '/nowhere', { action: 'move', source: f.data, parent: f.dest }, { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) });
    f.setActive({ directory: moved.directory, mode: 'configured' });
    touchedSinceMove(moved.directory);
    assert.equal((await f.ipc.handle(f.event, 'discard', { when: 'later' })).error, expected);
    assert.equal(m.pending(f.data), null);
  }
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, '/nowhere', { action: 'move', source: f.data, parent: f.dest }, { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) });
  f.setActive({ directory: moved.directory, mode: 'configured' });
  touchedSinceMove(moved.directory);
  const queued = await f.ipc.handle(f.event, 'discard', { when: 'later' });
  assert.equal(queued.pending.action, 'discard');
  assert.equal(queued.pending.backup, f.data);
  assert.deepEqual(queued.pending.keep.artefacts, ['ai-runtime', 'align-runtime']);
  assert.equal(queued.backup, f.data);
});

test('unusable configured folder: only recovery actions; they change settings only and ask for a restart', async t => {
  const f = await fixture(t, { mode: 'unsafe-configured' });
  f.setActive({ directory: f.data, mode: 'unsafe-configured', issue: 'transient', reason: 'timeout', configured: 'E:\\AI' });
  const s = await f.ipc.handle(f.event, 'status');
  assert.deepEqual([s.mode, s.issue, s.reason, s.configured], ['unsafe-configured', 'transient', 'timeout', 'E:\\AI']);
  for (const action of ['move', 'pick', 'remove', 'discard', 'open', 'measure', 'purge']) assert.equal((await f.ipc.handle(f.event, action, { group: 'align' })).error, 'INVALID', action);
  const r = await f.ipc.handle(f.event, 'recheck');
  assert.equal(r.recheck.state, 'ok');
  assert.equal(r.restartNeeded, 'recheck-ok');
  await f.ipc.handle(f.event, 'use-default');
  assert.equal(f.calls.useDefault, 1);
  assert.equal(f.calls.relaunch, 0, 'never restarts by itself');
  assert.deepEqual(await f.ipc.handle(f.event, 'restart'), { ok: true, restarting: true });
  assert.equal(f.calls.relaunch, 1);
  assert.ok(fs.existsSync(path.join(f.data, 'ai-runtime', 'x.bin')));
});

test('preflight HTTP: paths only for direct loopback peers, never trusting forwarding headers', () => {
  const handler = createPreflightHandler({
    aiDataDir: 'D:\\Elitesand-Pro-AI-x', inspect: () => ({ known: true, freeBytes: 1, thresholdBytes: 2, low: true }),
    separationPreflight: () => ({ known: true, freeBytes: 5, thresholdBytes: 9, low: true }),
    thresholds: { align: () => 1, section: () => 2 }, env: { ELITESAND_AI_STORAGE_MODE: 'install-drive' },
  });
  const call = (remoteAddress, query = {}, headers = {}) => {
    const res = { code: 200, body: null, headers: {}, set(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    handler({ socket: { remoteAddress }, query, headers }, res);
    return res;
  };
  for (const peer of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    const res = call(peer, { component: 'section' });
    assert.equal(res.code, 200);
    assert.equal(res.body.directory, 'D:\\Elitesand-Pro-AI-x');
    assert.equal(res.headers['Cache-Control'], 'no-store');
  }
  for (const peer of ['192.168.1.20', '10.0.0.2', undefined]) {
    const res = call(peer, {}, { 'x-forwarded-for': '127.0.0.1', host: '127.0.0.1' });
    assert.equal(res.code, 403);
    assert.deepEqual(res.body, { code: 'LOCAL_DESKTOP_REQUIRED' });
  }
  assert.equal(call('127.0.0.1', { component: '../etc' }).code, 400);
  assert.equal(call('127.0.0.1').body.thresholdBytes, 9);
});

test('server verification channel answers only well-formed private requests', async () => {
  const { attachAiStorageVerifyCoordinator, verifyInstalledComponents, REQUEST_TYPE, RESPONSE_TYPE } = require('../server/services/ai-storage-verify');
  const { EventEmitter } = require('node:events');
  const port = new EventEmitter();
  const sent = [];
  port.postMessage = (msg) => sent.push(msg);
  attachAiStorageVerifyCoordinator({ parentPort: port, verify: async () => ({ 'ai-runtime': true }) });
  port.emit('message', { data: { type: REQUEST_TYPE, requestId: 'nope' } });
  port.emit('message', { data: { type: 'other', requestId: 'a'.repeat(32) } });
  port.emit('message', { data: { type: REQUEST_TYPE, requestId: 'a'.repeat(32) } });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(sent, [{ type: RESPONSE_TYPE, requestId: 'a'.repeat(32), ok: true, artefacts: { 'ai-runtime': true } }]);
  // The checks are the providers' own; a missing component is not "verified".
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ai-verify-'));
  try {
    fs.mkdirSync(path.join(root, 'section-runtime'));
    fs.mkdirSync(path.join(root, 'ai-runtime'));
    const providers = {
      ai: { isAvailable: () => true, isModelAvailable: () => false }, webgpu: { isAvailable: () => false },
      align: { isAvailable: () => true }, section: { isAvailable: () => true, verifyWeights: async () => false },
    };
    fs.mkdirSync(path.join(root, 'ai-models'));
    fs.writeFileSync(path.join(root, 'ai-models', 'vocals_mel_band_roformer.ckpt'), 'small');
    // Per artefact: a present-but-failing model is false, absent ones are not listed.
    assert.deepEqual(await verifyInstalledComponents({ root, providers }), { 'ai-runtime': true, 'ai-models/primary': false, 'section-runtime': false });
    // Section analysis from before a package revision bump: intact, only not
    // the newest package set. It counts as verified when its weights pass.
    const outdated = (weights) => ({ ...providers, section: { isAvailable: () => false, needsPackageRepair: () => true, verifyWeights: async () => weights } });
    assert.equal((await verifyInstalledComponents({ root, providers: outdated(true) }))['section-runtime'], true, 'older package set, weights intact');
    assert.equal((await verifyInstalledComponents({ root, providers: outdated(false) }))['section-runtime'], false, 'older package set, damaged weights');
    const broken = { ...providers, section: { isAvailable: () => false, needsPackageRepair: () => false, verifyWeights: async () => true } };
    assert.equal((await verifyInstalledComponents({ root, providers: broken }))['section-runtime'], false, 'neither installed nor repairable: not verified');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('reviewer scenario at the card: the main model only in the other copy is refused before anything is queued', async t => {
  const f = await fixture(t, { verify: async () => ({ 'ai-runtime': true }) });
  const other = path.join(f.root, 'Elitesand-Pro-AI-old');
  await fsp.mkdir(path.join(other, 'ai-runtime'), { recursive: true });
  await fsp.writeFile(path.join(other, 'ai-runtime', 'x.bin'), 'ai-runtime');
  await fsp.mkdir(path.join(other, 'ai-models'));
  await fsp.writeFile(path.join(other, 'ai-models', 'vocals_mel_band_roformer.ckpt'), 'model');
  await fsp.rm(path.join(f.data, 'align-runtime'), { recursive: true });
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: other, known: [other] }));
  const s = await f.ipc.handle(f.event, 'status');
  assert.deepEqual(s.other.onlyThere, ['ai-models/primary'], 'the card already knows what is only in the other copy');
  const r = await f.ipc.handle(f.event, 'discard', { when: 'later' });
  assert.deepEqual([r.error, r.items], ['KEEP_INCOMPLETE', ['ai-models/primary']]);
  assert.equal(m.pending(f.data), null);
});

test('missing other copy: status says so, stop-tracking edits settings only, restore is refused up front', async t => {
  const f = await fixture(t);
  const gone = path.join(f.root, 'Elitesand-Pro-AI-gone');
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: gone, known: [gone] }));
  const s = await f.ipc.handle(f.event, 'status');
  assert.equal(s.other.state, 'missing');
  assert.equal((await f.ipc.handle(f.event, 'restore', { when: 'later' })).error, 'BACKUP_MISSING');
  assert.equal((await f.ipc.handle(f.event, 'discard', { when: 'later' })).error, 'BACKUP_MISSING');
  const after = await f.ipc.handle(f.event, 'forget-backup');
  assert.equal(after.ok, true);
  assert.equal(after.backup, null);
  assert.ok(fs.existsSync(path.join(f.data, 'ai-runtime', 'x.bin')));
});

test('restore refuses an incomplete other copy before queueing', async t => {
  const f = await fixture(t);
  const other = path.join(f.root, 'Elitesand-Pro-AI-half');
  await fsp.mkdir(path.join(other, 'ai-runtime'), { recursive: true });
  await fsp.writeFile(path.join(other, '.elitesand-deleting'), 'x');
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: other, known: [other] }));
  assert.equal((await f.ipc.handle(f.event, 'status')).other.state, 'incomplete');
  assert.equal((await f.ipc.handle(f.event, 'restore', { when: 'later' })).error, 'OTHER_INCOMPLETE');
  assert.equal(m.pending(f.data), null);
});

test('light actions (got it, open folder, measure) do not recount the copies; a refresh does', async t => {
  let walks = 0;
  const counting = { ...m,
    status: (dataDir, directory) => ({ ...m.status(dataDir, directory), backup: path.join(path.dirname(dataDir), 'old') }),
    completeness: async () => { walks += 1; return { state: 'ok', items: [], artefacts: [] }; },
    fingerprint: async () => { walks += 1; return { artefacts: [] }; },
    measure: async () => { walks += 1; return { separation: 1 }; },
  };
  const f = await fixture(t, { maintenance: counting });
  assert.equal((await f.ipc.handle(f.event, 'status')).ok, true);
  const first = walks;
  assert.equal(first, 3, 'first status counts the old copy, the copy in use and the old copy size once each');
  for (const action of ['dismiss', 'open']) assert.equal((await f.ipc.handle(f.event, action)).ok, true);
  await f.ipc.handle(f.event, 'status');
  assert.equal(walks, first, 'no recount after got-it, open folder or a plain status');
  await f.ipc.handle(f.event, 'measure');
  assert.equal(walks, first + 1, 'measure walks only the copy in use');
  await f.ipc.handle(f.event, 'refresh');
  assert.equal(walks, first + 1 + 3, 'refresh recounts everything');
});

test('delete the old copy right after a move: no second full verification while nothing has changed', async t => {
  let verifications = 0;
  const f = await fixture(t, { verify: async () => { verifications += 1; return { 'ai-runtime': true, 'align-runtime': true }; } });
  const moved = await m.apply(f.data, f.data, '/nowhere', { action: 'move', source: f.data, parent: f.dest }, { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) });
  assert.equal(m.snapshotOf(f.data, moved.directory).fingerprint, (await m.fingerprint(moved.directory)).digest, 'recorded quick fingerprint equals the real one');
  f.setActive({ directory: moved.directory, mode: 'configured' });
  const queued = await f.ipc.handle(f.event, 'discard', { when: 'later' });
  assert.equal(queued.pending.action, 'discard');
  assert.equal(verifications, 0, 'components not re-verified: the copy was verified file by file at the move');
  assert.equal(queued.pending.keep.digest, (await m.fingerprint(moved.directory)).digest, 'the deletion still re-checks this digest');
  await f.ipc.handle(f.event, 'cancel');
  touchedSinceMove(moved.directory);
  const again = await f.ipc.handle(f.event, 'discard', { when: 'later' });
  assert.equal(again.pending.action, 'discard');
  assert.equal(verifications, 1, 'a file touched since the move brings back the full verification');
});

test('diagnostic trail: each request is logged with its name, duration and result code only', async t => {
  const lines = [];
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-ipc-log-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  await fsp.mkdir(path.join(data, 'ai-runtime'), { recursive: true });
  const { window, event } = desktop();
  let clock = 1000;
  const ipc = createAiStorageIpc({
    getContext: () => ({ dataDir: data, active: { directory: data, mode: 'configured' }, installRoot: path.join(root, 'install'), locale: 'zh-TW',
      caller: { window, port: PORT, ownsServer: true, isPackaged: true, platform: 'win32', isSpoutExperiment: false, headless: false } }),
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }, shell: { openPath: async () => '' },
    getWindow: () => window, relaunch: () => {}, requestVerification: async () => ({}),
    debugLog: (line) => lines.push(line), now: () => (clock += 250),
  });
  await ipc.handle(event, 'status');
  await ipc.handle(event, 'pick');
  await ipc.handle(event, 'purge');
  await ipc.handle({ sender: {}, senderFrame: {} }, 'status');
  assert.deepEqual(lines, ['status 250ms ok', 'pick 250ms cancelled', 'purge 250ms error=INVALID', 'status 250ms error=LOCAL_DESKTOP_REQUIRED']);
  assert.ok(lines.every(line => !line.includes(root) && !line.includes(path.sep)), 'no paths in the trail');
});

test('delete the other copy without a restart: runs in the background, other actions wait, result recorded', async t => {
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, '/nowhere', { action: 'move', source: f.data, parent: f.dest }, { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) });
  f.setActive({ directory: moved.directory, mode: 'configured' });
  const started = await f.ipc.handle(f.event, 'delete-other');
  assert.equal(started.ok, true);
  assert.ok(started.working, 'reported as running');
  assert.equal(f.calls.relaunch, 0, 'no restart');
  assert.equal((await f.ipc.handle(f.event, 'move', { choice: 'x' })).error, 'BUSY', 'other actions wait');
  for (let i = 0; i < 200 && (await f.ipc.handle(f.event, 'status')).working; i += 1) await new Promise(r => setTimeout(r, 10));
  const done = await f.ipc.handle(f.event, 'status');
  assert.equal(done.working, null);
  assert.equal(done.result.code, undefined, JSON.stringify(done.result));
  assert.equal(done.backup, null, 'no other copy any more');
  assert.equal(done.result.ok, true);
  assert.equal(done.result.action, 'discard');
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false, 'the other copy was deleted');
  assert.ok(fs.existsSync(path.join(moved.directory, 'ai-runtime', 'x.bin')), 'the copy in use is untouched');
});

test('delete the other copy now: a copy in use that changed since verification is not trusted', async t => {
  const f = await fixture(t, { verify: async () => ({ 'ai-runtime': false, 'align-runtime': true }) });
  const moved = await m.apply(f.data, f.data, '/nowhere', { action: 'move', source: f.data, parent: f.dest }, { secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }) });
  f.setActive({ directory: moved.directory, mode: 'configured' });
  touchedSinceMove(moved.directory);
  const r = await f.ipc.handle(f.event, 'delete-other');
  assert.equal(r.error, 'VERIFY_FAILED');
  assert.ok(fs.existsSync(path.join(f.data, 'ai-runtime', 'x.bin')), 'nothing deleted');
});

test('choose the location before the first download: only while no component exists; takes effect after a restart', async t => {
  // Components present: refused before any picker opens.
  const f = await fixture(t);
  assert.equal((await f.ipc.handle(f.event, 'choose-first')).error, 'HAS_COMPONENTS');
  assert.equal(f.calls.picker.length, 0, 'no folder picker');
  // Nothing installed yet: picker, the setting switches, a restart is asked for.
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-first-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  await fsp.mkdir(data, { recursive: true });
  const target = path.join(root, 'D-drive');
  await fsp.mkdir(target);
  const { window, event } = desktop();
  const chosen = [];
  let picked = target;
  const ipc = createAiStorageIpc({
    getContext: () => ({ dataDir: data, active: { directory: data, mode: 'app-data' }, installRoot: path.join(root, 'install'), locale: 'zh-TW',
      caller: { window, port: PORT, ownsServer: true, isPackaged: true, platform: 'win32', isSpoutExperiment: false, headless: false } }),
    dialog: { showOpenDialog: async () => (picked ? { canceled: false, filePaths: [picked] } : { canceled: true, filePaths: [] }) },
    shell: { openPath: async () => '' }, getWindow: () => window, relaunch: () => {}, requestVerification: async () => ({}),
    storageImpl: { ...storage, chooseLocation: async (dataDir, folder) => { chosen.push(folder); return { ok: true, directory: path.join(folder, 'Elitesand-Pro-AI-test') }; } },
  });
  picked = null;
  assert.deepEqual(await ipc.handle(event, 'choose-first'), { ok: false, cancelled: true }, 'cancelled picker changes nothing');
  assert.deepEqual(chosen, []);
  picked = target;
  const r = await ipc.handle(event, 'choose-first');
  assert.equal(r.ok, true);
  assert.deepEqual(chosen, [target]);
  assert.equal(r.restartNeeded, 'switched');
});
