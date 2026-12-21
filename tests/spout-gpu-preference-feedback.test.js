'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const i18n = require('../public/js/i18n');
const gpu = require('../electron/gpu-preference');
const source = fs.readFileSync(require.resolve('../public/js/app-spout-output.js'), 'utf8');
const warningKey = 'spout.gpuSaveUnconfirmed';
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, front = 'idle', back = 'idle', { initialReadFails = false } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-spout-gpu-save-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const prefFile = path.join(folder, gpu.FILE);
  gpu.save(folder, { mode: 'system' });
  const original = fs.readFileSync(prefFile, 'utf8');

  const nodes = new Map(), events = new Map(), timers = new Map(), requests = [];
  const document = { activeElement: null, createElement: () => ({}), getElementById(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', checked: false, classList: { toggle() {} }, addEventListener(type, fn) { this[type] = fn; }, appendChild() {},
    });
    return nodes.get(id);
  } };
  let clock = 0, reads = 0, stopCalls = 0, writeAttempts = 0, failWrite = true, failStop = false;
  let deferredSaves = null;
  const state = { front, back };
  const adapter = { vendorId: 1, deviceId: 2, name: 'Synthetic adapter' };
  const snapshot = () => ({
    available: true, options: { senderName: 'Fixture front', width: 1920, height: 1080, fps: 30 },
    gpu: { adapters: [{ key: 'other', name: adapter.name, luid: 'fixture' }],
      saved: gpu.load(folder).mode === 'system' ? 'system' : 'other', applied: 'system' },
    output: { state: state.front, senderName: 'Fixture front' },
    back: { options: { enabled: true }, output: { state: state.back, senderName: 'Fixture back' } },
  });
  const spout = {
    async getStatus() { reads++; if (initialReadFails) throw new Error('fixture: could not read'); return snapshot(); },
    async saveGpuPreference(value) {
      requests.push(value);
      if (deferredSaves) return new Promise((resolve, reject) => deferredSaves.push({ resolve, reject }));
      const writer = Object.create(fs);
      writer.writeFileSync = (filename, ...args) => {
        writeAttempts++;
        assert.ok(filename.startsWith(prefFile + '.') && filename.endsWith('.tmp'));
        if (failWrite) throw Object.assign(new Error('synthetic file path: should not be shown'), { code: 'EIO' });
        return fs.writeFileSync(filename, ...args);
      };
      gpu.save(folder, value === 'system' ? { mode: 'system' } : { mode: 'adapter', adapter }, writer);
      return snapshot();
    },
    async stop() { stopCalls++; if (failStop) throw new Error('fixture: stop failed'); state.front = state.back = 'idle'; return snapshot(); },
  };
  const window = {
    ElitesandShell: { spout }, I18n: i18n, addEventListener: (name, fn) => events.set(name, fn),
    setTimeout: fn => { const id = ++clock; timers.set(id, fn); return id; },
    clearTimeout: id => timers.delete(id),
  };
  vm.runInNewContext(source, { document, performance: { now: () => 0 }, window });
  await tick();
  const select = nodes.get('spout-gpu'), stop = nodes.get('spout-output-stop');
  return {
    state, select, stop, timers, requests, snapshot,
    status: () => nodes.get('spout-output-status').textContent,
    note: () => nodes.get('spout-gpu-note').textContent,
    message: () => nodes.get('spout-output-message').textContent,
    reads: () => reads, stops: () => stopCalls, writes: () => writeAttempts,
    original, diskBytes: () => fs.readFileSync(prefFile, 'utf8'), saved: () => gpu.load(folder).mode,
    allowWrite: () => { failWrite = false; }, rejectStop: () => { failStop = true; },
    defer: () => { deferredSaves = []; return deferredSaves; },
    choose(value = 'other') { document.activeElement = select; select.value = value; return select.change(); },
    async stopAsUser() { if (!stop.disabled) await stop.click(); },
    async pollOnce() { for (const [id, fn] of [...timers]) { timers.delete(id); await fn(); } },
    language(locale) { i18n.setLocale(locale, { persist: false, updateQuery: false }); events.get('i18n:change')(); },
  };
}

test('unconfirmed GPU preference save leaves front/back/both output stoppable with its existing poll', async t => {
  for (const [front, back] of [['running','idle'], ['idle','running'], ['running','running']]) {
    const f = await fixture(t, front, back);
    const before = { text: f.status(), polls: f.timers.size, reads: f.reads() };
    assert.equal(f.stop.disabled, false);
    await f.choose();
    assert.equal(f.writes(), 1);
    assert.equal(f.diskBytes(), f.original);
    assert.deepEqual(f.state, { front, back });
    assert.equal(f.stop.disabled, false, front + '/' + back);
    assert.equal(f.status(), before.text);
    assert.equal(f.timers.size, before.polls);
    assert.equal(f.reads(), before.reads);
    assert.equal(f.note(), i18n.t(warningKey));
    assert.equal(f.select.value, 'system');
    assert.doesNotMatch(f.message(), /synthetic file path/);
    await f.pollOnce();
    assert.equal(f.reads(), before.reads + before.polls);
    assert.equal(f.note(), i18n.t(warningKey));
    await f.stopAsUser();
    assert.equal(f.stops(), 1);
    assert.equal(f.stop.disabled, true);
    assert.equal(f.status(), i18n.t('spout.idle'));
  }
});

test('GPU preference notice stays separate from idle, unknown or a real Stop failure, and acknowledged retry clears it', async t => {
  for (const initialReadFails of [false, true]) {
    const f = await fixture(t, 'idle', 'idle', { initialReadFails });
    const status = f.status();
    await f.choose();
    assert.equal(f.status(), status);
    assert.equal(f.stop.disabled, true);
    assert.equal(f.reads(), 1);
    assert.equal(f.note(), i18n.t(warningKey));
  }
  const f = await fixture(t, 'idle', 'running');
  await f.choose();
  const locale = i18n.current();
  try {
    for (const value of i18n.LOCALES) {
      f.language(value);
      assert.notEqual(i18n.t(warningKey), warningKey);
      assert.equal(f.note(), i18n.t(warningKey));
    }
  } finally { f.language(locale); }
  f.allowWrite();
  await f.choose();
  assert.equal(f.saved(), 'adapter');
  assert.equal(f.note(), i18n.t('spout.gpuRestart'));
  f.rejectStop();
  await f.stopAsUser();
  assert.equal(f.stops(), 1);
  assert.equal(f.stop.disabled, true);
  assert.equal(f.message(), i18n.t('spout.stopUnknown', { message: 'fixture: stop failed' }));
});

test('a late GPU preference reply cannot replace newer feedback or disable an active Stop control', async t => {
  const f = await fixture(t, 'idle', 'running');
  const pending = f.defer();
  const first = f.choose('other'), second = f.choose('system');
  pending[1].resolve(f.snapshot());
  await second;
  pending[0].reject(new Error('older rejected'));
  await first;
  assert.equal(f.stop.disabled, false, 'an older rejection is not an output fault');
  assert.notEqual(f.note(), i18n.t(warningKey));
  const third = f.choose('system'), fourth = f.choose('other');
  pending[3].reject(new Error('newer rejected'));
  await fourth;
  pending[2].resolve(f.snapshot());
  await third;
  assert.equal(f.note(), i18n.t(warningKey));
  assert.equal(f.stop.disabled, false);
  assert.deepEqual(f.requests, ['other', 'system', 'system', 'other']);
});
