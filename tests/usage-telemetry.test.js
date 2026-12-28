'use strict';

const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const Module = require('module');
const originalLoad = Module._load;
Module._load = function mockProjectDependencies(request, parent, isMain) {
  if (request === 'node-fetch') return async () => ({ ok: true, status: 202 });
  if (request === '../utils/load-config') return {};
  if (request === '../utils/app-paths') return { dataDir: os.tmpdir() };
  if (request === '../utils/app-version') return { APP_VERSION: 'test', appUserAgent: () => 'test' };
  if (request === './eula-store') return { getStatus: () => ({ required: false }), isAccepted: () => true };
  if (request === '../utils/logger') return { createLogger: () => ({ warn() {} }) };
  return originalLoad(request, parent, isMain);
};
const { createUsageTelemetry, deriveId, utcPeriods } = require('../server/services/usage-telemetry');
Module._load = originalLoad;

function verifyOptInSaveAuthority() {
  const dir = path.join(os.tmpdir(), 'inert-usage-opt-in');
  const file = path.join(dir, 'usage-telemetry.json');

  function fixture(enabled) {
    let fault, beforeWrite;
    let fetchCalls = 0;
    const original = JSON.stringify({
      schemaVersion: 1, enabled, localSecret: enabled ? '07'.repeat(32) : null,
      coreUseAttemptDay: '2026-08-09', firstSeenDay: '2026-08-01', pending: {},
    });
    const files = new Map([[file, original]]);
    const fs = {
      mkdirSync() {},
      readFileSync(name) { return files.get(name); },
      existsSync(name) { return files.has(name); },
      unlinkSync(name) { files.delete(name); },
      writeFileSync(name, value) {
        if (fault === 'write') throw Object.assign(new Error('fixture'), { code: 'ENOSPC' });
        files.set(name, value);
      },
      renameSync(from, to) {
        beforeWrite?.();
        if (fault === 'rename') throw Object.assign(new Error('fixture'), { code: 'EACCES' });
        files.set(to, files.get(from));
        files.delete(from);
      },
    };
    function create() {
      return createUsageTelemetry({
        fs, dataDir: dir, config: { anonymousUsageEnabled: false, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
        randomBytes: () => Buffer.alloc(32, 8), eulaAccepted: () => true,
        fetch: async () => { fetchCalls++; throw new Error('this test must not send telemetry'); },
      });
    }
    return {
      create, original, file: () => files.get(file), onlyPrimary: () => files.size === 1,
      fetchCalls: () => fetchCalls,
      setFault: next => { fault = next; },
      observeBeforeCommit: fn => { beforeWrite = fn; },
    };
  }

  for (const fault of ['write', 'rename']) {
    const f = fixture(false);
    const t = f.create();
    f.setFault(fault);
    assert.throws(() => t.setEnabled(true), { code: fault === 'write' ? 'ENOSPC' : 'EACCES' });
    assert.strictEqual(t.getSettings().enabled, false, 'failed opt-in must leave the running process off');
    assert.strictEqual(f.file(), f.original, 'failed opt-in preserves the previous file');
    assert.strictEqual(f.create().getSettings().enabled, false, 'reopening matches the current authority');
    assert.ok(f.onlyPrimary(), 'the original atomic cleanup contract still applies');

    f.setFault();
    assert.strictEqual(t.setEnabled(false).enabled, false, 'a later explicit off choice is not replaced by the failed opt-in');
    f.observeBeforeCommit(() => assert.strictEqual(t.getSettings().enabled, false, 'opt-in is not visible before rename'));
    assert.strictEqual(t.setEnabled(true).enabled, true, 'manual opt-in retry can succeed');
    f.observeBeforeCommit(null);
    assert.strictEqual(f.create().getSettings().enabled, true);
    const state = JSON.parse(f.file());
    assert.strictEqual(state.firstSeenDay, '2026-08-01');
    assert.strictEqual(state.coreUseAttemptDay, null);
    assert.deepStrictEqual(state.pending, {});
    assert.strictEqual(f.fetchCalls(), 0);
  }

  const keptOff = fixture(false);
  const alreadyOff = keptOff.create();
  assert.strictEqual(alreadyOff.setEnabled(false).enabled, false);
  assert.strictEqual(keptOff.create().getSettings().enabled, false);

  const f = fixture(true);
  const t = f.create();
  assert.strictEqual(t.setEnabled(true).enabled, true, 'an already-on setting keeps the existing same-value behavior');
  const before = f.file();
  f.setFault('rename');
  assert.throws(() => t.setEnabled(false), { code: 'EACCES' });
  assert.strictEqual(t.getSettings().enabled, false, 'opt-out still takes effect in RAM when saving fails');
  assert.strictEqual(f.file(), before);
  assert.strictEqual(f.create().getSettings().enabled, true, 'unsaved opt-out does not pretend to survive restart');
  f.setFault();
  assert.strictEqual(t.setEnabled(false).enabled, false);
  assert.strictEqual(f.create().getSettings().enabled, false);
  assert.strictEqual(f.fetchCalls(), 0);
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-usage-test-'));
  const requests = [];
  const fixedNow = new Date('2026-08-10T12:00:00.000Z');
  const telemetry = createUsageTelemetry({
    config: { anonymousUsageEnabled: true, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
    dataDir: dir,
    now: () => fixedNow,
    randomBytes: () => Buffer.alloc(32, 7),
    appVersion: '0.9.9.1',
    eulaAccepted: () => true,
    log: { warn() {} },
    fetch: async (url, options) => {
      requests.push({ url, payload: JSON.parse(options.body) });
      return { ok: true, status: 202 };
    },
  });

  assert.deepStrictEqual(utcPeriods(fixedNow), { day: '2026-08-10', week: '2026-W32', month: '2026-08' });
  assert.strictEqual(deriveId('07'.repeat(32), 'day', '2026-08-10').length, 43);
  await telemetry.start();
  await telemetry.start();
  await telemetry.markCoreUsed();
  await telemetry.markCoreUsed();
  assert.strictEqual(requests.length, 2, 'startup is once per process and core use is once per UTC day');
  assert.deepStrictEqual(requests.map((entry) => entry.payload.event), ['startup', 'core_use']);
  assert.ok(!JSON.stringify(requests).includes('installId'));

  telemetry.setEnabled(false);
  const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'usage-telemetry.json'), 'utf8'));
  assert.strictEqual(persisted.localSecret, null, 'disabling erases the local correlation secret');
  await telemetry.markCoreUsed();
  assert.strictEqual(requests.length, 2, 'disabled telemetry sends nothing');

  const disabledReload = createUsageTelemetry({
    config: { anonymousUsageEnabled: true, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
    dataDir: dir,
    randomBytes: () => { throw new Error('disabled reload must not create a secret'); },
  });
  assert.strictEqual(disabledReload.getSettings().enabled, false);
  verifyOptInSaveAuthority();

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('usage-telemetry tests passed');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
