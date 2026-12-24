'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const m = require('../electron/ai-storage-maintenance');

const ok = async () => ({ state: 'ok', reason: 'verified' });
async function fixture(t) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-maintenance-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data'), install = path.join(root, 'install'), parent = path.join(root, 'other');
  for (const directory of [data, install, parent]) await fsp.mkdir(directory);
  for (const name of ['ai-runtime', 'ai-models', 'align-runtime', 'section-runtime']) {
    await fsp.mkdir(path.join(data, name));
    await fsp.writeFile(path.join(data, name, 'sample.bin'), name);
  }
  await fsp.writeFile(path.join(data, 'state.json'), 'state');
  const options = { secure: ok, disk: () => ({ known: true, low: false }) };
  const clean = () => fsp.writeFile(path.join(data, '.session-marker'), '{"clean":true}');
  return { root, data, install, parent, options, clean };
}
const config = data => JSON.parse(fs.readFileSync(path.join(data, 'ai-storage.json'), 'utf8'));

test('maintenance requires a clean shutdown and a queued operation; verified migration retains source', async t => {
  const f = await fixture(t);
  m.queue(f.data, f.data, { action: 'move', parent: f.parent });
  assert.equal(await m.executePending(f.data, f.data, f.install, f.options), null);
  assert.equal(m.pending(f.data).action, 'move');
  await f.clean();
  const steps = [];
  const result = await m.executePending(f.data, f.data, f.install, { ...f.options, onProgress: p => steps.push(p) });
  assert.equal(result.ok, true);
  assert.equal(path.dirname(result.directory), f.parent);
  assert.ok(path.basename(result.directory).startsWith('Elitesand-Pro-AI-'));
  assert.equal(m.pending(f.data), null);
  assert.equal(m.status(f.data, result.directory).backup, f.data);
  assert.ok(config(f.data).known.includes(result.directory), 'created folder is recorded as ours');
  assert.deepEqual(await m.manifest(f.data), await m.manifest(result.directory));
  assert.equal(await fsp.readFile(path.join(f.data, 'state.json'), 'utf8'), 'state');
  assert.equal(fs.existsSync(path.join(result.directory, 'state.json')), false);
  assert.deepEqual(await m.measure(result.directory), { separation: 19, align: 13, section: 15 });
  // Progress: named steps, components and a final 100%.
  assert.deepEqual([...new Set(steps.map(s => s.step))], ['scan', 'copy', 'verify', 'recheck']);
  assert.ok(steps.some(s => s.component === 'separation'));
  assert.equal(steps.at(-1).percent, 100);
  assert.ok(steps.every((s, i) => i === 0 || s.percent >= steps[i - 1].percent));
  assert.equal(m.detectLeftovers(f.data, result.directory).length, 0, 'a committed move leaves no leftover');
  m.queue(f.data, result.directory, { action: 'cleanup' });
  const clean = await m.executePending(f.data, result.directory, f.install, f.options);
  assert.equal(clean.ok, true);
  assert.equal(m.status(f.data, result.directory).backup, null);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false);
  assert.equal(await fsp.readFile(path.join(f.data, 'state.json'), 'utf8'), 'state');
  assert.equal(fs.existsSync(path.join(result.directory, 'ai-runtime', 'sample.bin')), true);
});

test('low or unknown space, unsafe folder and source mutation preserve the original and do not commit', async t => {
  const f = await fixture(t);
  const op = { action: 'move', source: f.data, parent: f.parent };
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, disk: () => ({ known: false, low: false }) }), { code: 'SPACE_UNKNOWN' });
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, disk: () => ({ known: true, low: true }) }), { code: 'DISK_FULL' });
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, secure: async () => ({ state: 'unsafe', reason: 'owner' }) }), { code: 'NOT_PRIVATE' });
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, secure: async () => ({ state: 'transient', reason: 'timeout' }) }), { code: 'CHECK_FAILED' });
  assert.deepEqual(await fsp.readdir(f.parent), [], 'an empty destination of a failed move is removed again');
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, disk: () => {
    fs.writeFileSync(path.join(f.data, 'ai-runtime', 'sample.bin'), 'changed');
    return { known: true, low: false };
  } }), { code: 'COPY_MISMATCH' });
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false, 'never half-switched');
  assert.equal(await fsp.readFile(path.join(f.data, 'ai-runtime', 'sample.bin'), 'utf8'), 'changed');
  // The partial copy of the failed move is listed as a leftover and can be purged.
  const left = m.detectLeftovers(f.data, f.data);
  assert.equal(left.length, 1);
  assert.equal(left[0].kind, 'partial');
  assert.ok(left[0].path.startsWith(f.parent));
});

test('failed result is recorded with a code (no raw English), replaced by the next queue and dismissable', async t => {
  const f = await fixture(t);
  await f.clean();
  m.queue(f.data, f.data, { action: 'move', parent: f.parent });
  const result = await m.executePending(f.data, f.data, f.install, { ...f.options, disk: () => ({ known: true, low: true }) });
  assert.deepEqual({ ok: result.ok, code: result.code, action: result.action }, { ok: false, code: 'DISK_FULL', action: 'move' });
  assert.equal(m.status(f.data, f.data).result.code, 'DISK_FULL');
  m.dismissResult(f.data);
  assert.equal(m.status(f.data, f.data).result, null);
  await m.executePending(f.data, f.data, f.install, f.options);
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  assert.equal(m.status(f.data, f.data).result, null, 'a new operation replaces the last result');
  assert.equal(m.codeOf(Object.assign(Error('x'), { code: 'ENOSPC' })), 'DISK_FULL');
  assert.equal(m.codeOf(Object.assign(Error('x'), { code: 'EPERM' })), 'ACCESS');
  assert.equal(m.codeOf(Error('weird')), 'IO');
});

test('backup mismatch prevents deletion; restore swaps roots without removing either copy', async t => {
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  await fsp.writeFile(path.join(moved.directory, 'ai-runtime', 'sample.bin'), 'new version');
  const op = { source: moved.directory, backup: f.data };
  await assert.rejects(m.apply(f.data, moved.directory, f.install, { ...op, action: 'cleanup' }, f.options), { code: 'BACKUP_DIFFERS' });
  assert.equal(await fsp.readFile(path.join(f.data, 'ai-runtime', 'sample.bin'), 'utf8'), 'ai-runtime');
  const restored = await m.apply(f.data, moved.directory, f.install, { ...op, action: 'restore' }, f.options);
  assert.equal(restored.directory, f.data);
  assert.equal(m.status(f.data, f.data).backup, moved.directory);
  assert.equal(await fsp.readFile(path.join(moved.directory, 'ai-runtime', 'sample.bin'), 'utf8'), 'new version');
});

test('two diverged copies: "keep the copy in use" deletes the other only when the kept copy is the verified one', async t => {
  // Reviewer reproduction (repro/stuck.js): after a runtime update in the new
  // place, cleanup, move and remove were all refused forever.
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  await fsp.writeFile(path.join(moved.directory, 'ai-runtime', 'sample.bin'), 'updated runtime');
  const keep = await m.fingerprint(moved.directory);
  assert.deepEqual(keep.groups, ['align', 'section', 'separation']);
  assert.deepEqual(keep.artefacts, ['ai-models/sample.bin', 'ai-runtime', 'align-runtime']);
  const op = { action: 'discard', source: moved.directory, backup: f.data, keep };
  // The kept copy changes after verification: refused, nothing deleted.
  await fsp.writeFile(path.join(moved.directory, 'ai-models', 'sample.bin'), 'tampered later');
  await assert.rejects(m.apply(f.data, moved.directory, f.install, op, f.options), { code: 'KEEP_CHANGED' });
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime', 'sample.bin')), true);
  // Verified groups must cover everything the other copy holds.
  const fresh = await m.fingerprint(moved.directory);
  await assert.rejects(m.apply(f.data, moved.directory, f.install, { ...op, keep: { ...fresh, artefacts: ['ai-runtime', 'ai-models/sample.bin'] } }, f.options), { code: 'KEEP_INCOMPLETE' });
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime', 'sample.bin')), true);
  // Generated bytecode in the kept copy does not count as a change.
  await fsp.mkdir(path.join(moved.directory, 'ai-runtime', '__pycache__'));
  await fsp.writeFile(path.join(moved.directory, 'ai-runtime', '__pycache__', 'x.pyc'), 'pyc');
  const steps = [];
  const done = await m.apply(f.data, moved.directory, f.install, { ...op, keep: fresh }, { ...f.options, onProgress: p => steps.push(p.step) });
  assert.equal(done.action, 'discard');
  for (const name of ['ai-runtime', 'ai-models', 'align-runtime', 'section-runtime']) assert.equal(fs.existsSync(path.join(f.data, name)), false);
  assert.equal(await fsp.readFile(path.join(f.data, 'state.json'), 'utf8'), 'state', 'app data is never touched');
  assert.equal(await fsp.readFile(path.join(moved.directory, 'ai-runtime', 'sample.bin'), 'utf8'), 'updated runtime');
  assert.equal(m.status(f.data, moved.directory).backup, null);
  assert.ok(steps.includes('delete'));
  // After that, move and remove are possible again.
  m.queue(f.data, moved.directory, { action: 'remove', group: 'section' });
  m.cancel(f.data);
});

test('discard after switching back deletes the external app folder entirely, never the profile folder', async t => {
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  await m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, f.options);
  const keep = await m.fingerprint(f.data);
  await m.apply(f.data, f.data, f.install, { action: 'discard', source: f.data, backup: moved.directory, keep }, f.options);
  assert.equal(fs.existsSync(moved.directory), false, 'emptied app-created folder removed');
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime', 'sample.bin')), true);
});

test('remove only selected component trees; leftovers of an interrupted removal are listed and purged', async t => {
  const f = await fixture(t);
  await assert.rejects(async () => m.queue(f.data, f.data, { action: 'remove', group: '../state.json' }), { code: 'INVALID' });
  await m.apply(f.data, f.data, f.install, { action: 'remove', source: f.data, group: 'separation' }, f.options);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-models')), false);
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime')), true);
  assert.equal(fs.existsSync(path.join(f.data, 'state.json')), true);
  assert.equal(config(f.data).directory, f.data);
  assert.deepEqual(m.detectLeftovers(f.data, f.data), []);
  // Simulate a force-quit in the middle of deleting a quarantine folder.
  const quarantine = path.join(f.data, '.ai-removal-xyz');
  await fsp.mkdir(path.join(quarantine, 'align-runtime'), { recursive: true });
  await fsp.writeFile(path.join(quarantine, 'align-runtime', 'half.bin'), '12345');
  const unrelated = path.join(f.data, '.not-ours');
  await fsp.mkdir(unrelated);
  const left = m.detectLeftovers(f.data, f.data);
  assert.deepEqual(left.map(item => item.kind), ['removal']);
  assert.equal(await m.leftoverSize(left[0]), 5);
  await f.clean();
  m.queue(f.data, f.data, { action: 'purge' });
  const purged = await m.executePending(f.data, f.data, f.install, f.options);
  assert.equal(purged.ok, true);
  assert.equal(fs.existsSync(quarantine), false);
  assert.equal(fs.existsSync(unrelated), true, 'only detected leftovers are deleted');
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime', 'sample.bin')), true);
});

test('unsafe target inside app/source, stale request, and links are rejected', async t => {
  const f = await fixture(t);
  for (const parent of [f.data, f.install]) await assert.rejects(m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent }, f.options), { code: 'LOCATION_INSIDE_APP' });
  await assert.rejects(m.apply(f.data, f.data, f.install, { action: 'move', source: f.parent, parent: f.parent }, f.options), { code: 'STALE' });
  const link = path.join(f.data, 'ai-models', 'redirect');
  try { await fsp.symlink(f.parent, link, 'junction'); }
  catch (error) { if (error.code === 'EPERM' || error.code === 'EACCES') { t.skip('Symlinks unavailable on this host'); return; } throw error; }
  await assert.rejects(m.manifest(f.data), { code: 'LINKED' });
});

test('queued operations can be cancelled without touching any component', async t => {
  const f = await fixture(t);
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  assert.throws(() => m.queue(f.data, f.data, { action: 'remove', group: 'section' }), { code: 'ALREADY_PENDING' });
  m.cancel(f.data);
  assert.equal(m.pending(f.data), null);
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime', 'sample.bin')), true);
});

test('verified cleanup allows newly generated Python bytecode and extra files, but not changed original model files', async t => {
  const f = await fixture(t);
  const cache = path.join(f.data, 'ai-runtime', '__pycache__');
  await fsp.mkdir(cache);
  await fsp.writeFile(path.join(cache, 'module.pyc'), 'old bytecode');
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  const newCache = path.join(moved.directory, 'ai-runtime', '__pycache__');
  await fsp.writeFile(path.join(newCache, 'module.pyc'), 'new bytecode');
  await fsp.writeFile(path.join(moved.directory, 'ai-models', 'sample.bin'), 'wrong weight');
  const cleanup = { action: 'cleanup', source: moved.directory, backup: f.data };
  await assert.rejects(m.apply(f.data, moved.directory, f.install, cleanup, f.options), { code: 'BACKUP_DIFFERS' });
  await fsp.writeFile(path.join(moved.directory, 'ai-models', 'sample.bin'), 'ai-models');
  await fsp.writeFile(path.join(moved.directory, 'ai-models', 'additional.bin'), 'new data');
  await m.apply(f.data, moved.directory, f.install, cleanup, f.options);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-models')), false);
  assert.equal(fs.existsSync(path.join(moved.directory, 'ai-models', 'additional.bin')), true);
});

test('restart token: valid once, only for the matching operation and only for two minutes', async t => {
  const f = await fixture(t);
  const nonce = 'a'.repeat(64);
  const op = m.queue(f.data, f.data, { action: 'remove', group: 'align' }, { restartNonce: nonce });
  const now = 1_000_000;
  m.armRestart(f.data, nonce, now);
  assert.deepEqual(m.consumeRestartToken(f.data, op, now + 5000), { valid: true, reason: 'restart' });
  assert.equal(m.consumeRestartToken(f.data, op, now + 6000).valid, false, 'reused token is gone');
  m.armRestart(f.data, nonce, now);
  assert.equal(m.consumeRestartToken(f.data, op, now + m.RESTART_WINDOW_MS + 1).reason, 'expired');
  m.armRestart(f.data, 'b'.repeat(64), now);
  assert.equal(m.consumeRestartToken(f.data, op, now + 1000).reason, 'mismatch');
  m.armRestart(f.data, nonce, now + 10_000);
  assert.equal(m.consumeRestartToken(f.data, op, now).reason, 'expired', 'a token from the future is not trusted');
  m.armRestart(f.data, nonce, now);
  assert.equal(m.consumeRestartToken(f.data, null, now).valid, false);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage-restart.json')), false, 'always deleted when read');
  m.armRestart(f.data, nonce, now);
  m.cancel(f.data);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage-restart.json')), false, 'cancel drops the token too');
});

test('configuration writes are durable and keep the record of every app-created folder', async t => {
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  await m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, f.options);
  assert.deepEqual(config(f.data).known, [moved.directory]);
  assert.deepEqual(fs.readdirSync(f.data).filter(name => name.endsWith('.tmp')), [], 'no temporary files left');
  const source = fs.readFileSync(path.join(__dirname, '..', 'electron', 'ai-storage-files.js'), 'utf8');
  assert.ok(source.includes('fsyncSync') && source.includes('flushDirectory'));
});

// ── Second review round ──────────────────────────────────────────────────
async function twoCopies(t, { keptModel = false } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-two-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data'), other = path.join(root, 'Elitesand-Pro-AI-old');
  for (const r of [data, other]) {
    await fsp.mkdir(path.join(r, 'ai-runtime', 'python'), { recursive: true });
    await fsp.writeFile(path.join(r, 'ai-runtime', '.installed.json'), JSON.stringify({ pipInstallDone: true }));
    await fsp.writeFile(path.join(r, 'ai-runtime', 'python', 'python.exe'), 'py');
  }
  await fsp.mkdir(path.join(other, 'ai-models'));
  await fsp.writeFile(path.join(other, 'ai-models', 'vocals_mel_band_roformer.ckpt'), 'MODEL-ONLY-COPY');
  if (keptModel) { await fsp.mkdir(path.join(data, 'ai-models')); await fsp.writeFile(path.join(data, 'ai-models', 'vocals_mel_band_roformer.ckpt'), 'MODEL-ONLY-COPY'); }
  await fsp.writeFile(path.join(data, 'ai-storage.json'), JSON.stringify({ directory: data, backup: other, known: [other] }));
  await fsp.writeFile(path.join(data, '.session-marker'), '{"clean":true}');
  return { root, data, other };
}

test('reviewer scenario: kept copy has only the runtime, the other also has the main model -> nothing is deleted', async t => {
  const f = await twoCopies(t);
  const fp = await m.fingerprint(f.data);
  assert.deepEqual(fp.artefacts, ['ai-runtime']);
  assert.deepEqual(m.artefactsOf(await m.manifest(f.other, undefined, { hashes: false })), ['ai-models/primary', 'ai-runtime']);
  m.queue(f.data, f.data, { action: 'discard', keep: { digest: fp.digest, artefacts: fp.artefacts } });
  const r = await m.executePending(f.data, f.data, '/nowhere', { secure: ok });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'KEEP_INCOMPLETE');
  assert.deepEqual(r.items, ['ai-models/primary']);
  assert.equal(await fsp.readFile(path.join(f.other, 'ai-models', 'vocals_mel_band_roformer.ckpt'), 'utf8'), 'MODEL-ONLY-COPY');
  // With the model in the kept copy too, the other copy can go.
  const g = await twoCopies(t, { keptModel: true });
  const fp2 = await m.fingerprint(g.data);
  m.queue(g.data, g.data, { action: 'discard', keep: { digest: fp2.digest, artefacts: fp2.artefacts } });
  assert.equal((await m.executePending(g.data, g.data, '/nowhere', { secure: ok })).ok, true);
  assert.equal(fs.existsSync(g.other), false);
});

test('artefacts: runtime, main model, WebGPU model and extra model files are separate; support and partial files are not', () => {
  const sep = path.sep;
  assert.equal(m.artefactOf(['ai-runtime', 'python', 'x.dll'].join(sep)), 'ai-runtime');
  assert.equal(m.artefactOf(['ai-models', 'vocals_mel_band_roformer.ckpt'].join(sep)), 'ai-models/primary');
  assert.equal(m.artefactOf(['ai-models', 'webgpu', 'w.onnx'].join(sep)), 'ai-models/webgpu');
  assert.equal(m.artefactOf(['ai-models', 'extra.onnx'].join(sep)), 'ai-models/extra.onnx');
  for (const name of ['vocals_mel_band_roformer.yaml', 'download_checks.json', 'vocals_mel_band_roformer.ckpt.part']) assert.equal(m.artefactOf(['ai-models', name].join(sep)), null, name);
  assert.equal(m.artefactOf('state.json'), null);
});

test('missing other copy: actions fail with MISSING, and "stop tracking" only edits the settings', async t => {
  const f = await twoCopies(t);
  const gone = path.join(f.root, 'Elitesand-Pro-AI-gone');
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: gone, known: [gone] }));
  assert.equal((await m.completeness(f.data, gone)).state, 'missing');
  assert.throws(() => m.queue(f.data, f.data, { action: 'move', parent: f.root }), { code: 'BACKUP_PENDING' });
  // Present copies cannot be forgotten this way.
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: f.other, known: [f.other] }));
  assert.throws(() => m.forgetBackup(f.data), { code: 'INVALID' });
  await fsp.writeFile(path.join(f.data, 'ai-storage.json'), JSON.stringify({ directory: f.data, backup: gone, known: [gone, f.other] }));
  assert.equal(m.forgetBackup(f.data), gone);
  const saved = config(f.data);
  assert.equal(saved.backup, null);
  assert.deepEqual(saved.known, [f.other], 'dropped from the app folder list, so it is left alone if it reappears');
  assert.ok(fs.existsSync(path.join(f.other, 'ai-models')), 'nothing deleted');
  m.queue(f.data, f.data, { action: 'move', parent: f.root });
  m.cancel(f.data);
  // If it reappears, it is not scanned for leftovers.
  await fsp.mkdir(path.join(gone, '.ai-removal-x'), { recursive: true });
  assert.deepEqual(m.detectLeftovers(f.data, f.data).filter(item => item.path.startsWith(gone)), []);
});

test('switch back refuses an incomplete other copy: interrupted delete, snapshot mismatch, broken markers', async t => {
  const opts = { secure: ok, disk: () => ({ known: true, low: false }) };
  // a) interrupted deletion (tombstone)
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, opts);
  assert.ok(m.snapshotOf(f.data, f.data) && m.snapshotOf(f.data, moved.directory), 'snapshots of both copies taken at move');
  await fsp.writeFile(path.join(f.data, m.TOMBSTONE), 'x');
  await assert.rejects(m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, opts), { code: 'OTHER_INCOMPLETE' });
  // "刪除另一份" finishes the interrupted deletion.
  const keep = await m.fingerprint(moved.directory);
  await m.apply(f.data, moved.directory, f.install, { action: 'discard', source: moved.directory, backup: f.data, keep }, opts);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false);
  assert.equal(fs.existsSync(path.join(f.data, m.TOMBSTONE)), false);
  // b) files missing compared with the snapshot
  const g = await fixture(t);
  const moved2 = await m.apply(g.data, g.data, g.install, { action: 'move', source: g.data, parent: g.parent }, opts);
  // Song section analysis was retired: losing its files does not make a copy incomplete.
  await fsp.rm(path.join(g.data, 'section-runtime'), { recursive: true });
  assert.equal((await m.completeness(g.data, g.data)).state, 'ok');
  await fsp.rm(path.join(g.data, 'align-runtime'), { recursive: true });
  const state = await m.completeness(g.data, g.data);
  assert.deepEqual([state.state, state.items], ['incomplete', ['align-runtime']]);
  await assert.rejects(m.apply(g.data, moved2.directory, g.install, { action: 'restore', source: moved2.directory, backup: g.data }, opts), { code: 'OTHER_INCOMPLETE' });
  assert.equal(config(g.data).directory, moved2.directory, 'not switched');
  // c) no snapshot: the components' own markers are required
  const h = await twoCopies(t);
  const noMarker = await m.completeness(h.data, h.other);
  assert.deepEqual([noMarker.state, noMarker.items], ['incomplete', ['ai-models/primary']], 'model smaller than the real model size');
  await fsp.rm(path.join(h.other, 'ai-models'), { recursive: true });
  assert.equal((await m.completeness(h.data, h.other)).state, 'ok');
  await fsp.rm(path.join(h.other, 'ai-runtime', '.installed.json'));
  assert.deepEqual((await m.completeness(h.data, h.other)).items, ['ai-runtime']);
});

test('copy in use: files missing since its snapshot (e.g. quarantined) are reported unless the install marker changed', async t => {
  const f = await fixture(t);
  const opts = { secure: ok, disk: () => ({ known: true, low: false }) };
  await fsp.writeFile(path.join(f.data, 'ai-runtime', '.installed.json'), '{"v":1}');
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, opts);
  await fsp.rm(path.join(moved.directory, 'ai-runtime', 'sample.bin'));
  let entries = (await m.fingerprint(moved.directory)).entries;
  assert.deepEqual(m.missingSinceSnapshot(f.data, moved.directory, entries), ['ai-runtime']);
  await fsp.writeFile(path.join(moved.directory, 'ai-runtime', '.installed.json'), '{"v":2}'); // reinstalled since
  entries = (await m.fingerprint(moved.directory)).entries;
  assert.deepEqual(m.missingSinceSnapshot(f.data, moved.directory, entries), []);
});

test('round 3: stop during the listing before a delete does not delete; remove stops before its renames', async t => {
  const f = await twoCopies(t, { keptModel: true });
  const fp = await m.fingerprint(f.data);
  m.queue(f.data, f.data, { action: 'discard', keep: { digest: fp.digest, artefacts: fp.artefacts } });
  const controller = new AbortController();
  // Abort exactly when the delete step would start (after the listing).
  const r = await m.executePending(f.data, f.data, '/nowhere', { secure: ok, signal: controller.signal,
    onProgress: (p) => { if (p.step === 'check-current') controller.abort(); } });
  assert.equal(r.code, 'STOPPED');
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(fs.existsSync(path.join(f.other, 'ai-models', 'vocals_mel_band_roformer.ckpt')), 'other copy untouched, matching the message');
  const g = await fixture(t);
  await fsp.writeFile(path.join(g.data, '.session-marker'), '{"clean":true}');
  m.queue(g.data, g.data, { action: 'remove', group: 'align' });
  const c2 = new AbortController();
  c2.abort();
  const r2 = await m.executePending(g.data, g.data, '/nowhere', { secure: ok, signal: c2.signal });
  assert.equal(r2.code, 'STOPPED');
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(fs.existsSync(path.join(g.data, 'align-runtime', 'sample.bin')));
  assert.deepEqual(m.detectLeftovers(g.data, g.data), [], 'no quarantine folder created');
});

test('round 3: the practice pitch add-on is its own piece', () => {
  const sep = path.sep;
  assert.equal(m.artefactOf(['ai-runtime', 'python', 'Lib', 'site-packages', 'torchcrepe', 'assets', 'tiny.pth'].join(sep)), 'ai-runtime/practice-pitch');
  assert.equal(m.artefactOf(['ai-runtime', 'python', 'Lib', 'site-packages', 'torchcrepe-0.0.24.dist-info', 'RECORD'].join(sep)), 'ai-runtime/practice-pitch');
  assert.equal(m.artefactOf(['ai-runtime', 'python', 'Lib', 'site-packages', 'torch', 'x.dll'].join(sep)), 'ai-runtime');
});

// ── Faster move (files a few at a time, hashes taken while copying) ─────────
async function manyFiles(f, count) {
  for (let i = 0; i < count; i += 1) {
    const dir = path.join(f.data, i % 2 ? 'section-runtime' : 'ai-runtime', `pkg${i % 7}`, `sub${i % 3}`);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, `f${i}.py`), `content ${i} `.repeat(1 + (i % 50)));
  }
}

test('faster move: the recorded digest equals the one the hashed listing gives, so later cleanup still accepts it', async t => {
  const f = await fixture(t);
  await manyFiles(f, 300);
  // A real installed file may be much older than the copy operation. Use a
  // fractional second so accidental copy-time stamps cannot pass this check.
  const old = new Date('2024-08-10T12:00:00.789Z');
  await fsp.utimes(path.join(f.data, 'ai-runtime', 'sample.bin'), old, old);
  const expected = require('node:crypto').createHash('sha256').update(JSON.stringify(await m.manifest(f.data))).digest('hex');
  const r = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  assert.equal(config(f.data).backupDigest, expected, 'same digest as hashing the source with manifest()');
  assert.deepEqual(await m.manifest(r.directory), await m.manifest(f.data), 'every file copied byte for byte');
  // Timestamps are kept: fingerprint() recognises a verified copy by size and mtime.
  const a = await m.manifest(f.data, undefined, { hashes: false, times: true });
  const b = await m.manifest(r.directory, undefined, { hashes: false, times: true });
  assert.deepEqual(b, a, 'size and modification time kept for every file');
  // The new location can be cleaned up afterwards (the digest is accepted).
  m.queue(f.data, r.directory, { action: 'cleanup' });
  await fsp.writeFile(path.join(f.data, '.session-marker'), '{"clean":true}');
  const clean = await m.executePending(f.data, r.directory, f.install, f.options);
  assert.equal(clean.ok, true, 'cleanup of the old copy is accepted');
});

test('when the destination cannot preserve times, the verified copy remains usable and restore still rechecks it', {
  skip: process.platform === 'win32',
}, async t => {
  const f = await fixture(t);
  const old = new Date('2024-08-10T12:00:00.789Z');
  const copyTime = new Date('2025-08-10T12:00:00.789Z');
  await fsp.utimes(path.join(f.data, 'ai-runtime', 'sample.bin'), old, old);
  const copyFile = fsp.copyFile.bind(fsp);
  const setTimes = fsp.utimes.bind(fsp);
  t.mock.method(fsp, 'copyFile', async (from, to, mode) => {
    await copyFile(from, to, mode);
    await setTimes(to, copyTime, copyTime);
  });
  t.mock.method(fsp, 'lutimes', async () => { throw Object.assign(new Error('timestamp not supported'), { code: 'ENOTSUP' }); });

  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  assert.deepEqual(await m.manifest(moved.directory), await m.manifest(f.data));
  assert.notEqual(m.snapshotOf(f.data, moved.directory).fingerprint, (await m.fingerprint(moved.directory)).digest);
  const restored = await m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, f.options);
  assert.equal(restored.quick, undefined, 'an unmatched timestamp cannot skip full verification');
  assert.equal(config(f.data).directory, f.data);
});

test('faster move: a same-size change to a source file after the scan is caught and nothing is switched', async t => {
  const f = await fixture(t);
  await manyFiles(f, 40);
  const target = path.join(f.data, 'ai-runtime', 'sample.bin');
  const op = { action: 'move', source: f.data, parent: f.parent };
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, disk: () => {
    fs.writeFileSync(target, 'AI-RUNTIME'); // same length as "ai-runtime"
    return { known: true, low: false };
  } }), { code: 'COPY_MISMATCH' });
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false, 'never half-switched');
});

test('faster move: stopping during the copy stops cleanly, keeps the original and leaves no write running', async t => {
  const f = await fixture(t);
  await manyFiles(f, 300);
  const controller = new AbortController();
  const op = { action: 'move', source: f.data, parent: f.parent };
  // The first copy event comes before any file; stop once files are being copied.
  let copyEvents = 0;
  await assert.rejects(m.apply(f.data, f.data, f.install, op, { ...f.options, signal: controller.signal,
    onProgress: (p) => { if (p.step === 'copy' && ++copyEvents === 2) controller.abort(); } }), { code: 'STOPPED' });
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false, 'configuration untouched');
  const [partial] = await fsp.readdir(f.parent);
  const count = async () => (await m.manifest(path.join(f.parent, partial), undefined, { hashes: false })).length;
  const atStop = await count();
  await new Promise((res) => setTimeout(res, 100));
  assert.equal(await count(), atStop, 'no copy still writing after the stop was reported');
  assert.equal(m.detectLeftovers(f.data, f.data)[0].kind, 'partial', 'the partial copy is listed for cleanup');
});

test('faster move: the first failing file stops new work and the error surfaces after running ones finish', async () => {
  const started = [];
  let running = 0, peak = 0;
  await assert.rejects(m.inParallel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], async (n) => {
    started.push(n); running += 1; peak = Math.max(peak, running);
    await new Promise((res) => setTimeout(res, n === 2 ? 5 : 20));
    running -= 1;
    if (n === 2) throw new Error('boom');
  }), /boom/);
  assert.equal(running, 0, 'nothing still running when the error is thrown');
  assert.ok(peak <= 4, 'at most four at a time');
  assert.ok(started.length < 10, 'no new item starts after the failure');
});

test('keep the copy in use with the practice pitch add-on: the queued keep list holds it and the deletion runs', async t => {
  const f = await fixture(t);
  const addon = path.join(f.data, 'ai-runtime', 'python', 'Lib', 'site-packages', 'torchcrepe');
  await fsp.mkdir(addon, { recursive: true });
  await fsp.writeFile(path.join(addon, 'tiny.pth'), 'pitch');
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  const fp = await m.fingerprint(moved.directory);
  assert.ok(fp.artefacts.includes('ai-runtime/practice-pitch'));
  const queued = m.queue(f.data, moved.directory, { action: 'discard', keep: { digest: fp.digest, artefacts: fp.artefacts } });
  assert.ok(queued.keep.artefacts.includes('ai-runtime/practice-pitch'), 'not dropped when queued');
  await fsp.writeFile(path.join(f.data, '.session-marker'), '{"clean":true}');
  const r = await m.executePending(f.data, moved.directory, f.install, f.options);
  assert.equal(r.ok, true, `deletion ran (got ${r.code || 'ok'})`);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false, 'the other copy was deleted');
  assert.ok(fs.existsSync(path.join(moved.directory, 'ai-runtime', 'python', 'Lib', 'site-packages', 'torchcrepe', 'tiny.pth')));
});

test('switch back right after a move: quick (nothing re-read) while both copies are unchanged; full when one changed', async t => {
  const f = await fixture(t);
  await manyFiles(f, 60);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  const digestAtMove = config(f.data).backupDigest;
  // Switch back: quick, roles swapped, same content digest.
  const back = await m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, f.options);
  assert.equal(back.quick, true);
  assert.equal(config(f.data).directory, f.data);
  assert.equal(config(f.data).backup, moved.directory);
  assert.equal(config(f.data).backupDigest, digestAtMove, 'identical content, same digest');
  const hashed = require('node:crypto').createHash('sha256').update(JSON.stringify(await m.manifest(moved.directory))).digest('hex');
  assert.equal(config(f.data).backupDigest, hashed, 'the digest really describes the other copy');
  // And forth again: still quick.
  const forth = await m.apply(f.data, f.data, f.install, { action: 'restore', source: f.data, backup: moved.directory }, f.options);
  assert.equal(forth.quick, true);
  assert.equal(config(f.data).directory, moved.directory);
  // A file of the other copy touched since: the full check runs instead.
  const file = path.join(f.data, 'ai-runtime', 'sample.bin');
  const later = new Date(Date.now() + 60 * 1000);
  fs.utimesSync(file, later, later);
  const full = await m.apply(f.data, moved.directory, f.install, { action: 'restore', source: moved.directory, backup: f.data }, f.options);
  assert.equal(full.quick, undefined, 'full verification');
  assert.equal(config(f.data).directory, f.data);
});

test('deleteOtherNow: same checks and deletion as a queued discard, result recorded, no pending needed', async t => {
  const f = await fixture(t);
  const moved = await m.apply(f.data, f.data, f.install, { action: 'move', source: f.data, parent: f.parent }, f.options);
  const fp = await m.fingerprint(moved.directory);
  const r = await m.deleteOtherNow(f.data, moved.directory, f.install, { digest: fp.digest, artefacts: fp.artefacts }, f.options);
  assert.equal(r.ok, true);
  assert.equal(m.status(f.data, moved.directory).backup, null);
  assert.equal(m.status(f.data, moved.directory).result.action, 'discard');
  assert.equal(fs.existsSync(path.join(f.data, 'ai-runtime')), false);
  // A stale fingerprint (the copy in use changed) refuses before deleting anything.
  const g = await fixture(t);
  const moved2 = await m.apply(g.data, g.data, g.install, { action: 'move', source: g.data, parent: g.parent }, g.options);
  const fp2 = await m.fingerprint(moved2.directory);
  await fsp.writeFile(path.join(moved2.directory, 'ai-runtime', 'sample.bin'), 'changed!');
  const r2 = await m.deleteOtherNow(g.data, moved2.directory, g.install, { digest: fp2.digest, artefacts: fp2.artefacts }, g.options);
  assert.equal(r2.ok, false);
  assert.equal(r2.code, 'KEEP_CHANGED');
  assert.ok(fs.existsSync(path.join(g.data, 'ai-runtime', 'sample.bin')), 'nothing deleted');
});
