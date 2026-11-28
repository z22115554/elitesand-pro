'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const runner = require('../server/services/app-updater-runner-v2');
const { safeRemove } = require('../server/utils/safe-remove');
const { inspectUpdateLock, cleanupIdleUpdateWorkspaces } = require('../electron/update-in-progress-lock');
const updater = require('../server/services/app-updater-v2');
const GENERATION = '134089000000000000-1234';
const NEW_GENERATION = '134090000000000000-1234';

const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
function fixture(t, { durable = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '更新復原-'));
  t.after(() => safeRemove(root));
  const targetRoot = path.join(root, 'installed');
  const workRoot = durable ? path.join(root, 'updates-v2', 'update-fixture') : path.join(root, 'work');
  const stagingRoot = path.join(workRoot, 'staging');
  const old = new Map([
    ['Elitesand Pro.exe', Buffer.from('#!/bin/sh\nexit 0\n')],
    ['resources/app.asar', Buffer.from('old-asar')],
  ]);
  const next = new Map([
    ['Elitesand Pro.exe', Buffer.from('#!/bin/sh\n# new\nexit 0\n')],
    ['resources/app.asar', Buffer.from('new-asar')],
    ['resources/tools/new.exe', Buffer.from('new-tool')],
  ]);
  for (const [rel, bytes] of old) {
    const file = path.join(targetRoot, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes, { mode: 0o700 });
  }
  fs.writeFileSync(path.join(targetRoot, runner.INSTALL_GENERATION_NAME), GENERATION);
  const baseline = Buffer.from('protected-runtime');
  const runtime = path.join(targetRoot, runner.PROTECTED_UPDATER_RUNTIME);
  fs.mkdirSync(path.dirname(runtime), { recursive: true });
  fs.writeFileSync(runtime, baseline);
  for (const [rel, bytes] of next) {
    const file = path.join(stagingRoot, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
  const baselineImmutableFiles = [{ path: runner.PROTECTED_UPDATER_RUNTIME, size: baseline.length, sha256: digest(baseline) }];
  const plan = {
    schemaVersion: 2, mode: runner.UPDATE_MODE, parentPid: 99999999,
    targetRoot, workRoot, stagingRoot, installGeneration: GENERATION, backupRoot: path.join(workRoot, 'backup'),
    readyFile: path.join(workRoot, 'updater.ready'),
    logFile: path.join(root, 'update.log'), rollbackErrorLog: path.join(root, 'rollback.log'),
    files: [...next].map(([rel, bytes]) => ({ path: rel, size: bytes.length, sha256: digest(bytes) })),
    baselineImmutableFiles, baselineRuntimeFingerprint: runner.canonicalBaselineFingerprint(baselineImmutableFiles),
    restart: { type: 'electron-app', command: path.join(targetRoot, 'Elitesand Pro.exe') },
  };
  const runnerPath = path.join(workRoot, 'app-updater-runner-v2.js');
  fs.copyFileSync(require.resolve('../server/services/app-updater-runner-v2'), runnerPath);
  const planPath = path.join(workRoot, 'update-plan.json');
  runner.writeDurable(planPath, JSON.stringify(plan));
  return { root, plan, runnerPath, planPath, old, next, journal: path.join(workRoot, runner.JOURNAL_NAME) };
}

function child(f, code) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['-e', `const fs=require('fs');const r=require(${JSON.stringify(f.runnerPath)});const p=JSON.parse(fs.readFileSync(${JSON.stringify(f.planPath)},'utf8'));${code}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    proc.stdout.on('data', (bytes) => { output += bytes; });
    proc.stderr.on('data', (bytes) => { output += bytes; });
    proc.once('error', reject);
    proc.once('exit', (code, signal) => resolve({ code, signal, output }));
  });
}
function assertOld(f) {
  for (const [rel, bytes] of f.old) assert.deepEqual(fs.readFileSync(path.join(f.plan.targetRoot, rel)), bytes);
  assert.equal(fs.existsSync(path.join(f.plan.targetRoot, 'resources/tools/new.exe')), false);
}

for (const point of ['journal', 'first-rename', 'last-rename']) {
  test(`fresh standalone process recovers after SIGKILL at ${point}`, async (t) => {
    const f = fixture(t);
    const hook = point === 'journal' ? 'afterJournal:()=>process.kill(process.pid,"SIGKILL")'
      : `afterInstallFile:(_,n)=>{if(n===${point === 'first-rename' ? 1 : 3})process.kill(process.pid,"SIGKILL")}`;
    const killed = await child(f, `r.applyStagedUpdate(p,{skipRestart:true,${hook}}).catch(e=>{console.error(e);process.exitCode=1});`);
    assert.equal(killed.code === null || killed.code !== 0, true, killed.output);
    assert.equal(runner.readJournal(f.journal).phase, 'applying');
    // Recovery needs only the protected runtime + copied runner + journal and
    // backups. The old/new ASAR and staging source need not be runnable/present.
    safeRemove(f.plan.stagingRoot);
    const recovered = await child(f, `r.recoverTransaction(${JSON.stringify(f.journal)},{skipRestart:true}).catch(e=>{console.error(e);process.exitCode=1});`);
    assert.equal(recovered.code, 0, recovered.output);
    assertOld(f);
    assert.equal(runner.readJournal(f.journal).phase, 'rolled-back');
    await runner.recoverTransaction(f.journal, { skipRestart: true });
    assertOld(f);
  });
}

test('recovery can itself be killed during an atomic restore and retried', async (t) => {
  const f = fixture(t);
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===3)process.kill(process.pid,"SIGKILL")}});');
  const killed = await child(f, `const rename=fs.renameSync;fs.renameSync=(a,b)=>{const v=rename(a,b);if(a.includes('.update-new-'))process.kill(process.pid,'SIGKILL');return v};r.recoverTransaction(${JSON.stringify(f.journal)},{skipRestart:true});`);
  assert.notEqual(killed.code, 0);
  assert.equal(runner.readJournal(f.journal).phase, 'rolling-back');
  await runner.recoverTransaction(f.journal, { skipRestart: true });
  assertOld(f);
});

test('corrupt backup is rejected before restoring any destination', async (t) => {
  const f = fixture(t);
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,"SIGKILL")}});');
  const before = fs.readFileSync(path.join(f.plan.targetRoot, 'resources/app.asar'));
  fs.writeFileSync(path.join(f.plan.backupRoot, 'Elitesand Pro.exe'), 'corrupt');
  await assert.rejects(runner.recoverTransaction(f.journal, { skipRestart: true }), /backup failed integrity/);
  assert.deepEqual(fs.readFileSync(path.join(f.plan.targetRoot, 'resources/app.asar')), before);
  assert.equal(fs.existsSync(f.plan.backupRoot), true);
});

test('recovery refuses outside edits, links and malformed paths', async (t) => {
  const f = fixture(t);
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,"SIGKILL")}});');
  fs.writeFileSync(path.join(f.plan.targetRoot, 'resources/app.asar'), 'user-edit');
  await assert.rejects(runner.recoverTransaction(f.journal, { skipRestart: true }), /changed outside/);
  const journal = JSON.parse(fs.readFileSync(f.journal));
  journal.records[0].rel = '../outside';
  fs.writeFileSync(f.journal, JSON.stringify(journal));
  assert.throws(() => runner.readJournal(f.journal), /record path/);
  if (process.platform !== 'win32') {
    fs.unlinkSync(path.join(f.plan.targetRoot, 'resources/app.asar'));
    fs.symlinkSync(f.plan.backupRoot, path.join(f.plan.targetRoot, 'resources/app.asar'));
    assert.throws(() => runner.validatePlan(f.plan), /contains a link/);
  }
});

test('durable commit survives source cleanup and recovery never rolls it back', async (t) => {
  const f = fixture(t);
  assert.equal((await runner.applyStagedUpdate(f.plan, { skipRestart: true })).ok, true);
  assert.equal(fs.existsSync(f.plan.backupRoot), false);
  const result = await runner.recoverTransaction(f.journal, { ownerExited: true, skipRestart: true });
  assert.equal(result.phase, 'committed');
  for (const [rel, bytes] of f.next) assert.deepEqual(fs.readFileSync(path.join(f.plan.targetRoot, rel)), bytes);
});

test('a failed rollback does not restart a mixed application', async (t) => {
  const f = fixture(t);
  let restarts = 0;
  const result = await runner.applyStagedUpdate(f.plan, {
    spawnRestartImpl: async () => { restarts++; },
    afterInstallFile() {
      fs.writeFileSync(path.join(f.plan.backupRoot, 'Elitesand Pro.exe'), 'bad-backup');
      throw new Error('force failure');
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.consistent, false);
  assert.equal(restarts, 0);
  assert.equal(runner.readJournal(f.journal).phase, 'rolling-back');
});

test('restart failure and subsequent tool updates cannot undo a committed transaction', async (t) => {
  const f = fixture(t);
  const result = await runner.applyStagedUpdate(f.plan, { spawnRestartImpl: async () => { throw new Error('restart failed'); } });
  assert.equal(result.ok, true);
  const tool = path.join(f.plan.targetRoot, 'resources/tools/new.exe');
  fs.writeFileSync(tool, 'subsequent-legitimate-tool-update');
  await runner.recoverTransaction(f.journal, { ownerExited: true, spawnRestartImpl: async () => { throw new Error('must not restart twice'); } });
  assert.equal(fs.readFileSync(tool, 'utf8'), 'subsequent-legitimate-tool-update');
});

test('logon retry registers a quoted per-user command and removes only its own value', (t) => {
  const f = fixture(t);
  const calls = [];
  const registration = runner.recoveryRegistration(f.plan, f.runnerPath, { platform: 'win32', regExe: 'reg-fixture', execFileSyncImpl: (...args) => calls.push(args) });
  registration.register();
  registration.unregister();
  assert.equal(calls[0][1][0], 'add');
  assert.equal(calls[0][1][1], 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run');
  assert.match(registration.command, /^".+updater-node\.exe" ".+runner-v2\.js" --recover$/);
  assert.equal(calls[0][1][3], calls[1][1][3]);
  assert.equal(calls[1][1][0], 'delete');
  assert.throws(() => runner.recoveryRegistration(f.plan, 'x'.repeat(300), { platform: 'win32' }), /too long/);
});

test('registration failure aborts before changing a payload', async (t) => {
  const f = fixture(t);
  const result = await runner.runFromPlanFile(f.planPath, {
    skipRestart: true,
    guardOptions: { platform: 'win32', execFileSyncImpl() { throw new Error('policy denied registration'); } },
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /policy denied/);
  assertOld(f);
  assert.equal(fs.existsSync(f.journal), false);
});

test('detached guard automatically recovers when its updater owner is killed', { skip: process.platform === 'win32' ? 'POSIX executable fixture; Windows needs native packaged smoke test' : false }, async (t) => {
  const f = fixture(t);
  const killed = await child(f, `(async()=>{await r.launchRecoveryGuard(p,${JSON.stringify(f.runnerPath)},{runtime:process.execPath});await r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,'SIGKILL')}})})().catch(e=>{console.error(e);process.exitCode=1});`);
  assert.notEqual(killed.code, 0, killed.output);
  const started = Date.now();
  while (runner.readJournal(f.journal).phase !== 'rolled-back') {
    if (Date.now() - started > 10000) throw new Error('Independent guard did not recover.');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assertOld(f);
  // Wait until the helper has also passed verification / claimed the restart.
  while (!fs.existsSync(path.join(f.plan.workRoot, 'recovery-restart.claim'))) {
    if (Date.now() - started > 10000) throw new Error('Independent guard did not complete.');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
});

test('detached recovery runs on Windows too with registry and app restart isolated', async (t) => {
  const f = fixture(t);
  const wrapper = path.join(f.root, 'watch-isolated.js');
  const complete = path.join(f.root, 'watch-completed');
  fs.writeFileSync(wrapper, `
    const fs = require('fs');
    const runner = require(process.argv[2]);
    runner.runRecoveryGuard(${JSON.stringify(f.planPath)}, Number(process.argv[3]), { platform: 'linux', skipRestart: true })
      .then(() => fs.writeFileSync(${JSON.stringify(complete)}, 'consistent'))
      .catch(error => { console.error(error); process.exitCode = 1; });
  `);
  const killed = await child(f, `
    const spawn = require('child_process').spawn;
    (async () => {
      await r.launchRecoveryGuard(p, ${JSON.stringify(f.runnerPath)}, {
        runtime: process.execPath, platform: 'linux',
        spawnImpl(runtime, args, options) { return spawn(runtime, [${JSON.stringify(wrapper)}, args[0], args[2]], options); },
      });
      await r.applyStagedUpdate(p, { skipRestart: true, afterInstallFile: (_, n) => { if (n === 1) process.kill(process.pid, 'SIGKILL'); } });
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `);
  assert.notEqual(killed.code, 0, killed.output);
  const started = Date.now();
  while (!fs.existsSync(complete)) {
    if (Date.now() - started > 10000) throw new Error('Independent isolated guard did not complete.');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assertOld(f);
  assert.equal(runner.readJournal(f.journal).phase, 'rolled-back');
});

test('a completed full Installer preserves the new payload even when its bytes match the interrupted update', async (t) => {
  const f = fixture(t, { durable: true });
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===3)process.kill(process.pid,"SIGKILL")}});');
  fs.writeFileSync(path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME), NEW_GENERATION);
  const calls = [];
  const result = await runner.runRecoveryGuard(f.planPath, 0, {
    skipRestart: true, platform: 'win32', regExe: 'reg-fixture', execFileSyncImpl: (_reg, args) => calls.push(args),
  });
  assert.equal(result.phase, 'superseded');
  assert.deepEqual(calls.map(([action]) => action), ['delete']);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
  assert.equal(fs.existsSync(f.plan.logFile), true);
  for (const [relative, bytes] of f.next) assert.deepEqual(fs.readFileSync(path.join(f.plan.targetRoot, relative)), bytes);
});

test('a readable Run key with an already-removed value allows recovery cleanup', async (t) => {
  const f = fixture(t, { durable: true });
  const installed = await child(f, 'r.applyStagedUpdate(p,{skipRestart:true}).then(res=>{process.exitCode=res.ok ? 0 : 1});');
  assert.equal(installed.code, 0, installed.output);
  const result = await runner.runRecoveryGuard(f.planPath, 0, {
    platform: 'win32', regExe: 'reg-fixture', skipRestart: true,
    execFileSyncImpl(_reg, [action]) {
      if (action === 'delete') throw new Error('value no longer exists');
      return '    AnotherApplication    REG_SZ    unrelated.exe';
    },
  });
  assert.equal(result.phase, 'committed');
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

test('an unrecoverable backup is kept for diagnosis without retrying every login', async (t) => {
  const f = fixture(t, { durable: true });
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,"SIGKILL")}});');
  fs.writeFileSync(path.join(f.plan.backupRoot, 'Elitesand Pro.exe'), 'corrupt');
  const calls = [];
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, {
    skipRestart: true, platform: 'win32', regExe: 'reg-fixture', execFileSyncImpl: (_reg, args) => calls.push(args),
  }), /backup failed integrity/);
  assert.deepEqual(calls.map(([action]) => action), ['delete']);
  assert.equal(fs.existsSync(path.join(f.plan.workRoot, 'recovery-repair-required')), true);
  assert.equal(fs.existsSync(f.plan.backupRoot), true);
});

function registryFixture() {
  const actions = [];
  return { actions, options: {
    platform: 'win32', regExe: 'reg-fixture', skipRestart: true,
    execFileSyncImpl: (_reg, [action]) => actions.push(action),
  } };
}

function currentLock(f, options = {}) {
  return inspectUpdateLock(f.plan.restart.command, { dataDir: f.root, isUpdaterAlive: () => false, ...options });
}

function assertRepair(f, registry) {
  assert.deepEqual(registry.actions, ['delete']);
  assert.equal(fs.existsSync(path.join(f.plan.workRoot, runner.REPAIR_MARKER_NAME)), true);
  assert.equal(currentLock(f).repairRequired, true);
}

test('a truncated journal retires the Run entry and shows Installer repair', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(f.journal, '{"phase":');
  assert.equal(currentLock(f).repairRequired, true, 'a truncated journal should not suggest signing in again');
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, registry.options), { code: 'UPDATE_RECOVERY_REPAIR_REQUIRED' });
  assertRepair(f, registry);
});

test('a new full install retires a corrupt transaction and its Run entry without rollback', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(f.journal, '{bad');
  const appAsar = path.join(f.plan.targetRoot, 'resources', 'app.asar');
  fs.writeFileSync(appAsar, 'reinstalled');
  fs.writeFileSync(path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME), NEW_GENERATION);
  const result = await runner.runRecoveryGuard(f.planPath, 0, registry.options);
  assert.equal(result.phase, 'superseded');
  assert.deepEqual(registry.actions, ['delete']);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
  assert.equal(fs.readFileSync(appAsar, 'utf8'), 'reinstalled');
});

test('a missing plan retires the Run entry and marks its existing workspace for repair', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(path.join(f.plan.workRoot, runner.RECOVERY_CONTEXT_NAME), JSON.stringify({
    targetRoot: f.plan.targetRoot, installGeneration: f.plan.installGeneration,
  }));
  fs.unlinkSync(f.planPath);
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, registry.options), { code: 'UPDATE_RECOVERY_REPAIR_REQUIRED' });
  assertRepair(f, registry);
});

test('a removed workspace still unregisters without recreating a directory', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  safeRemove(f.plan.workRoot);
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, registry.options), { code: 'UPDATE_RECOVERY_REPAIR_REQUIRED' });
  assert.deepEqual(registry.actions, ['delete']);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

for (const marker of ['missing', 'malformed']) {
  test(`an ${marker} full Installer generation never rolls back and prompts repair`, async (t) => {
    const f = fixture(t, { durable: true });
    const registry = registryFixture();
    await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,"SIGKILL")}});');
    const appAsar = path.join(f.plan.targetRoot, 'resources', 'app.asar');
    const before = fs.readFileSync(appAsar);
    const generationPath = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
    if (marker === 'missing') fs.unlinkSync(generationPath);
    else fs.writeFileSync(generationPath, 'not-a-generation');
    assert.equal(runner.readInstallGeneration(f.plan.targetRoot), null);
    assert.equal(currentLock(f).repairRequired, true);
    await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, registry.options), { code: 'UPDATE_RECOVERY_REPAIR_REQUIRED' });
    assertRepair(f, registry);
    assert.deepEqual(fs.readFileSync(appAsar), before);
  });
}

test('a watchdog wait timeout retires the Run entry and retains repair evidence', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 123, {
    ...registry.options, isUpdaterAlive: () => true,
    waitForExitImpl: async () => { throw new Error('Timed out waiting for the process'); },
  }), /Timed out/);
  assertRepair(f, registry);
  assert.equal(fs.existsSync(f.plan.stagingRoot), true);
});

test('temporary locks retry only up to the durable retry limit', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(f.journal, '{}');
  const original = fs.readFileSync;
  const lockRead = t.mock.method(fs, 'readFileSync', (file, options) => {
    if (file === f.journal) throw Object.assign(new Error('file is locked'), { code: 'EBUSY' });
    return original(file, options);
  });
  for (let attempt = 0; attempt < runner.MAX_RECOVERY_RETRIES; attempt++) {
    const result = await runner.runRecoveryGuard(f.planPath, 0, registry.options);
    assert.equal(result.retryPending, true);
    assert.deepEqual(registry.actions, []);
    assert.equal(fs.existsSync(path.join(f.plan.workRoot, runner.REPAIR_MARKER_NAME)), false);
  }
  await assert.rejects(runner.runRecoveryGuard(f.planPath, 0, registry.options), { code: 'UPDATE_RECOVERY_REPAIR_REQUIRED' });
  lockRead.mock.restore();
  assertRepair(f, registry);
});

for (const failure of ['registration', 'long path', 'watchdog startup', 'host wait']) {
  test(`a ${failure} failure cleans the unstarted workspace`, async (t) => {
    const f = fixture(t, { durable: true });
    let guardOptions = { platform: 'win32', execFileSyncImpl() {} };
    let waitForExitImpl = async () => {};
    if (failure === 'registration') guardOptions.execFileSyncImpl = () => { throw new Error('registration denied'); };
    if (failure === 'long path') {
      const parent = path.dirname(f.plan.workRoot);
      const next = path.join(parent, `update-${'x'.repeat(175)}`);
      fs.renameSync(f.plan.workRoot, next);
      for (const key of ['stagingRoot', 'backupRoot', 'readyFile']) f.plan[key] = path.join(next, path.basename(f.plan[key]));
      f.plan.workRoot = next;
      f.planPath = path.join(next, 'update-plan.json');
      runner.writeDurable(f.planPath, JSON.stringify(f.plan));
    }
    if (failure === 'watchdog startup') guardOptions.spawnImpl = () => { throw new Error('watchdog startup failed'); };
    if (failure === 'host wait') waitForExitImpl = async () => { throw new Error('Timed out waiting for host'); };
    const result = await runner.runFromPlanFile(f.planPath, { skipRestart: true, guardOptions, waitForExitImpl });
    assert.equal(result.ok, false);
    assertOld(f);
    assert.equal(fs.existsSync(f.plan.workRoot), false);
  });
}

test('live safety abort cleans staging after the updater exits', async (t) => {
  const f = fixture(t, { durable: true });
  const controller = new AbortController();
  const runnerProcess = new EventEmitter();
  runnerProcess.pid = 123;
  runnerProcess.kill = () => { runnerProcess.emit('exit', null, 'SIGTERM'); return true; };
  const result = await updater.launchUpdater({
    prepared: true, workRoot: f.plan.workRoot, plan: f.plan, readyFile: f.plan.readyFile,
    runnerPath: f.runnerPath, planPath: f.planPath, updaterRuntime: 'fixture', latestVersion: '1.3.2',
  }, {
    liveSafetyGuard: { isCurrent: () => !controller.signal.aborted, signal: controller.signal },
    spawnImpl() { fs.writeFileSync(f.plan.readyFile, '123'); return runnerProcess; },
  });
  assert.equal(result.launched, true);
  controller.abort();
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

test('the startup cleanup preserves incomplete journals and removes cancelled staging only after exit', (t) => {
  const f = fixture(t, { durable: true });
  const marker = path.join(f.plan.workRoot, runner.CANCELLED_MARKER_NAME);
  fs.writeFileSync(marker, '');
  fs.writeFileSync(f.plan.readyFile, '123');
  fs.writeFileSync(f.journal, JSON.stringify({ schemaVersion: 1, phase: 'rolling-back', plan: f.plan, ownerPid: 123 }));
  assert.equal(currentLock(f).active, true);
  assert.equal(fs.existsSync(f.journal), true);
  assert.equal(runner.cleanupCompletedWorkspace(f.plan, { onlyUnstarted: true }), false);
  fs.unlinkSync(f.journal);
  assert.equal(currentLock(f, { isUpdaterAlive: (pid) => pid === 123 }).active, true);
  assert.equal(fs.existsSync(marker), true);
  const state = currentLock(f);
  assert.equal(state.active, false);
  assert.equal(state.cleanupNeeded, true);
  assert.equal(fs.existsSync(f.plan.workRoot), true, 'the Electron startup scan never cleans synchronously');
  cleanupIdleUpdateWorkspaces(f.plan.restart.command, { dataDir: f.root, isUpdaterAlive: () => false, platform: 'linux' });
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

test('startup retires a previously quarantined workspace after a completed full install', (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(f.journal, '{}');
  fs.writeFileSync(path.join(f.plan.workRoot, runner.REPAIR_MARKER_NAME), 'repair');
  fs.writeFileSync(path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME), NEW_GENERATION);
  const state = currentLock(f, registry.options);
  assert.equal(state.active, false);
  assert.equal(state.cleanupNeeded, true);
  assert.deepEqual(registry.actions, []);
  cleanupIdleUpdateWorkspaces(f.plan.restart.command, { ...registry.options, dataDir: f.root, isUpdaterAlive: () => false });
  assert.deepEqual(registry.actions, ['delete']);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

test('NSIS writes the installation generation format the runner actually reads', (t) => {
  const f = fixture(t);
  const nsi = fs.readFileSync(path.join(__dirname, '../electron/installer.nsh'), 'utf8');
  const section = nsi.match(/Function EsWriteInstallGeneration([\s\S]+?)FunctionEnd/)[1];
  const markerTemplate = section.match(/FileWrite \$3 "([^"]+)"/)[1];
  const producers = [
    [section.match(/GetSystemTimeAsFileTime\(\*l \.r(\d+)\)/)[1], '134089000000000000'],
    [section.match(/GetCurrentProcessId\(\) i \.r(\d+)/)[1], '1234'],
  ];
  const produced = producers.reduce((text, [register, value]) => text.replace(`$${register}`, value), markerTemplate);
  assert.equal(produced, GENERATION);
  assert.match(section, /MoveFileExW[^\n]+\.full-install-generation"/);
  fs.writeFileSync(path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME), produced);
  assert.equal(runner.readInstallGeneration(f.plan.targetRoot), GENERATION);
  fs.writeFileSync(path.join(f.plan.targetRoot, `${runner.INSTALL_GENERATION_NAME}.invalid`), '');
  assert.equal(runner.readInstallGeneration(f.plan.targetRoot), null);
});

test('invalid generation selects the full Installer without a sticky failure', async (t) => {
  const f = fixture(t);
  const marker = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
  const zipBuffer = Buffer.from('not a ZIP fixture');
  const options = {
    targetRoot: f.plan.targetRoot, dataDir: f.root, authorizedColdStart: true, zipBuffer, expectedHash: digest(zipBuffer),
    latestVersion: '1.3.2', outerPlanId: 'signed-fixture',
  };
  updater._resetForTests();
  t.after(updater._resetForTests);
  fs.writeFileSync(marker, 'malformed');
  const invalid = await updater.prepareUpdate(options);
  assert.equal(invalid.code, updater.FULL_INSTALLER_REQUIRED);
  assert.equal(invalid.needsFull, true);
  fs.writeFileSync(marker, NEW_GENERATION);
  assert.match((await updater.prepareUpdate(options)).reason, /不是有效的 ZIP/);
});

test('a watchdog startup failure retains only the small recovery runner when Run removal is denied', async (t) => {
  const f = fixture(t, { durable: true });
  const result = await runner.runFromPlanFile(f.planPath, {
    skipRestart: true, waitForExitImpl: async () => {},
    guardOptions: {
      platform: 'win32', regExe: 'reg-fixture',
      execFileSyncImpl(_reg, [action]) {
        if (action === 'delete') throw new Error('access denied');
        if (action === 'query') {
          const expectedName = `ElitesandUpdate-${digest(f.plan.workRoot).slice(0, 16)}`;
          return `    ${expectedName}    REG_SZ    runner.exe`;
        }
      },
      spawnImpl() { throw new Error('watcher failed'); },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(fs.existsSync(f.runnerPath), true);
  assert.equal(fs.existsSync(f.plan.stagingRoot), false);
});

test('the uninstaller selects only updater values and a bounded workspace, skipping upgrades', () => {
  const nsi = fs.readFileSync(path.join(__dirname, '../electron/installer.nsh'), 'utf8');
  const block = nsi.match(/!macro customUnInstall\b([\s\S]+?)!macroend/)[1];
  assert.match(block, /\$\{IfNot\} \$\{isUpdated\}/);
  assert.match(block, /EnumRegValue[^\n]+HKCU[^\n]+CurrentVersion\\Run/);
  assert.match(block, /StrCpy \$2 "\$1" 16[\s\S]+StrCmp \$2 "ElitesandUpdate-"/);
  assert.match(block, /Push "\$APPDATA\\Elitesand Pro\\data\\updates-v2"/);
  assert.match(nsi, /IntOp \$3 \$3 & 0x400[\s\S]+?StrCmp \$3 0 0 EsRemoveUpdateDirectory/);
  assert.doesNotMatch(nsi.match(/Function un\.EsRemoveUpdateWorkspace([\s\S]+?)FunctionEnd/)[1], /RMDir\s+\/r/i);
});

for (const blocker of ['invalid sentinel', 'unfinished transaction', 'unreadable or damaged journal']) {
  test(`legacy migration preserves a missing marker when there is an ${blocker}`, async (t) => {
    const f = fixture(t, { durable: true });
    const marker = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
    fs.unlinkSync(marker);
    if (blocker === 'invalid sentinel') {
      fs.writeFileSync(path.join(f.plan.targetRoot, runner.INVALID_INSTALL_GENERATION_NAME), '');
    } else if (blocker === 'unfinished transaction') {
      fs.writeFileSync(f.journal, JSON.stringify({ schemaVersion: 1, phase: 'applying', plan: f.plan, ownerPid: 123, records: [] }));
    } else fs.writeFileSync(f.journal, '{bad');
    const zipBuffer = Buffer.from('will not download or use');
    updater._resetForTests();
    t.after(updater._resetForTests);
    const options = {
      targetRoot: f.plan.targetRoot, dataDir: f.root, authorizedColdStart: true,
      zipBuffer, expectedHash: digest(zipBuffer), latestVersion: '1.3.2', outerPlanId: 'signed-fixture',
    };
    assert.equal(updater.needsInstallerGeneration(options), true);
    assert.equal((await updater.prepareUpdate(options)).code, updater.FULL_INSTALLER_REQUIRED);
    assert.equal(fs.existsSync(marker), false);
  });
}

test('the preflight handles a read-only installation and retries the next update', async (t) => {
  const f = fixture(t);
  const marker = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
  fs.unlinkSync(marker);
  const original = fs.linkSync;
  const failure = t.mock.method(fs, 'linkSync', (from, to) => {
    if (to === marker) throw Object.assign(new Error('installation directory is read-only'), { code: 'EACCES' });
    return original(from, to);
  });
  const options = { targetRoot: f.plan.targetRoot, dataDir: f.root };
  assert.equal(updater.needsInstallerGeneration(options), true);
  assert.equal(fs.existsSync(marker), false);
  failure.mock.restore();
  assert.equal(updater.needsInstallerGeneration(options), false);
  assert.equal(runner.readInstallGeneration(f.plan.targetRoot), '0-0');
});

test('a concurrently installed generation wins over bootstrap', (t) => {
  const f = fixture(t);
  const marker = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
  fs.unlinkSync(marker);
  const original = fs.linkSync;
  t.mock.method(fs, 'linkSync', (from, to) => {
    if (to === marker) fs.writeFileSync(marker, NEW_GENERATION);
    return original(from, to);
  });
  assert.equal(updater.needsInstallerGeneration({ targetRoot: f.plan.targetRoot, dataDir: f.root }), false);
  assert.equal(runner.readInstallGeneration(f.plan.targetRoot), NEW_GENERATION);
});

test('a newer full install prevents rollback of a pending transaction from a bootstrapped legacy installation', async (t) => {
  const f = fixture(t, { durable: true });
  const marker = path.join(f.plan.targetRoot, runner.INSTALL_GENERATION_NAME);
  fs.unlinkSync(marker);
  assert.equal(updater.needsInstallerGeneration({ targetRoot: f.plan.targetRoot, dataDir: f.root }), false);
  f.plan.installGeneration = runner.readInstallGeneration(f.plan.targetRoot);
  assert.equal(f.plan.installGeneration, '0-0');
  runner.writeDurable(f.planPath, JSON.stringify(f.plan));
  await child(f, 'r.applyStagedUpdate(p,{skipRestart:true,afterInstallFile:(_,n)=>{if(n===1)process.kill(process.pid,"SIGKILL")}});');
  assert.equal(runner.readJournal(f.journal).phase, 'applying');
  fs.writeFileSync(marker, NEW_GENERATION);
  const payload = path.join(f.plan.targetRoot, 'resources', 'app.asar');
  fs.writeFileSync(payload, 'replacement install');
  const registry = registryFixture();
  assert.equal((await runner.runRecoveryGuard(f.planPath, 0, registry.options)).phase, 'superseded');
  assert.equal(fs.readFileSync(payload, 'utf8'), 'replacement install');
  assert.deepEqual(registry.actions, ['delete']);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
});

test('background cleanup sweeps abandoned workspaces without a journal, process or Run entry', (t) => {
  const f = fixture(t, { durable: true });
  const root = path.dirname(f.plan.workRoot);
  const live = path.join(root, 'update-busy');
  const registered = path.join(root, 'update-registered');
  const incomplete = path.join(root, 'update-incomplete');
  for (const other of [live, registered, incomplete]) fs.mkdirSync(other);
  fs.writeFileSync(path.join(live, 'updater.ready'), '123');
  fs.writeFileSync(path.join(incomplete, runner.JOURNAL_NAME), '{bad');
  const state = { dataDir: f.root, now: () => Date.now() + 48 * 60 * 60 * 1000, platform: 'win32',
    isUpdaterAlive: (pid) => pid === 123,
    execFileSyncImpl: () => `ElitesandUpdate-${digest(registered).slice(0, 16)}  REG_SZ runner.exe`,
  };
  assert.equal(currentLock(f, { ...state, now: Date.now }).cleanupNeeded, false);
  assert.equal(currentLock(f, state).cleanupNeeded, true);
  assert.equal(fs.existsSync(f.plan.workRoot), true);
  cleanupIdleUpdateWorkspaces(f.plan.restart.command, state);
  assert.equal(fs.existsSync(f.plan.workRoot), false);
  for (const other of [live, registered, incomplete]) assert.equal(fs.existsSync(other), true);
});

test('an initial watchdog lock failure keeps all sign-in retries available', async (t) => {
  const f = fixture(t, { durable: true });
  const registry = registryFixture();
  fs.writeFileSync(f.journal, '{}');
  const original = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, options) => {
    if (file === f.journal) throw Object.assign(new Error('temporary lock'), { code: 'EBUSY' });
    return original(file, options);
  });
  const result = await runner.runRecoveryGuard(f.planPath, 123, { ...registry.options, isUpdaterAlive: () => false });
  assert.equal(result.retryPending, true);
  assert.deepEqual(registry.actions, []);
  assert.equal(fs.existsSync(path.join(f.plan.workRoot, 'recovery-retries')), false);
});

test('the installer clears the NSIS error flag before opening the invalid marker', () => {
  const nsi = fs.readFileSync(path.join(__dirname, '../electron/installer.nsh'), 'utf8');
  assert.match(nsi, /ClearErrors\s+FileOpen \$3 "\$INSTDIR\\.full-install-generation\.invalid" w\s+IfErrors EsInstallGenerationInvalidateOld\s+FileClose \$3/);
});
