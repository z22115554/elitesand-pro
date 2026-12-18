// SPDX-License-Identifier: MPL-2.0
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
const applySource = source.slice(source.indexOf('  async function applyDualDeviceSinksNow('), source.indexOf('\n  /**\n   * 將裝置切換'));

function fixture({ monitor = 'headset', program = 'broadcast', available = ['headset', 'broadcast'], fail } = {}) {
  const operations = [];
  const stCtx = { state: 'running', async setSinkId(id) { this.sinkId = id; operations.push('monitor'); } };
  const dualStreamAudioEl = {
    pause() {},
    async setSinkId(id) {
      operations.push('program');
      if (fail) throw Error('cannot open output');
      this.sinkId = id;
    },
    async play() { operations.push('play'); },
  };
  const run = vm.runInNewContext(`
    let routeFailure = null, dualSinkAppliedKey = '';
    const dualSinkGeneration = 1, dualAudioModeEnabled = true, desktopRouting = true;
    const rememberAudioOutputLabels = () => {};
    ${applySource}
    async () => ({ ready: await applyDualDeviceSinksNow(1, 'routes'), failure: routeFailure })
  `, {
    stCtx, dualStreamAudioEl, dualHeadphoneDeviceId: monitor, dualStreamDeviceId: program,
    navigator: { mediaDevices: { enumerateDevices: async () => available.map((deviceId) => ({ kind: 'audiooutput', deviceId })) } },
  });
  return { run, operations };
}

test('verified independent sinks are opened before playback', async () => {
  const { run, operations } = fixture();
  assert.equal((await run()).ready, true);
  assert.deepEqual(operations, ['monitor', 'program', 'play']);
});

test('failure keeps dual stopped and distinguishes missing, shared, and refused outputs', async () => {
  for (const [options, code, role] of [
    [{ available: ['broadcast'] }, 'missing', 'monitor'],
    [{ available: ['headset'] }, 'missing', 'program'],
    [{ monitor: 'broadcast' }, 'same', 'monitor'],
    [{ fail: true }, 'connect', 'program'],
  ]) {
    const { run, operations } = fixture(options);
    const result = await run();
    assert.equal(result.ready, false);
    assert.equal(result.failure.code, code);
    assert.equal(result.failure.role, role);
    assert.equal(operations.includes('play'), false);
  }
});

test('single-route playback keeps playing across device changes and fallback excludes the separate guide', () => {
  const listener = source.slice(source.indexOf("addEventListener?.('devicechange'"), source.indexOf('  function ensureDualAudioRouting'));
  const single = listener.slice(0, listener.indexOf('const appliedKey'));
  assert.match(single, /issueSingleNotice/);
  assert.doesNotMatch(single, /reportOutputFault|\.pause\(/);
  assert.match(source, /const wantSeparation = hasStems && !playSingle/);
  assert.match(source, /const masterFilename = hasStems \? track\.instrumentalFile : track\.filename/);
  assert.match(source, /if \(useSoundTouch && !playSingle\)/);
  assert.doesNotMatch(source, /readLiveSafety\(|liveSafetyStatus/);
});

test('one available output keeps the dual route visible and lets the user turn it off', async () => {
  const nav = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8');
  const start = nav.indexOf('(function wireDualAudioRouting()');
  assert.ok(start >= 0);
  const end = nav.indexOf('})();', start);
  assert.ok(end > start);
  const nodes = new Map();
  const element = (id) => {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', disabled: false, checked: false, events: {}, dataset: {},
      addEventListener(name, callback) { (this.events[name] ||= []).push(callback); },
      replaceChildren() {}, appendChild() {},
    });
    return nodes.get(id);
  };
  const output = (deviceId) => ({ kind: 'audiooutput', deviceId });
  let devices = [output('monitor')];
  let running = false;
  const listeners = {};
  const mode = { enabled: true, headphoneDeviceId: 'monitor', streamDeviceId: 'program', syncOffsetMs: 0 };
  const changes = [];
  vm.runInNewContext(nav.slice(start, end + 5), {
    document: { getElementById: element, addEventListener() {}, createElement: () => ({}) },
    window: { I18n: { t: (key) => key }, addEventListener(name, fn) { listeners[name] = fn; } },
    navigator: { mediaDevices: { enumerateDevices: async () => devices } },
    AppShared: {
      getDualAudioState: () => ({ ...mode }),
      isDualAudioClickTestRunning: () => running,
      startDualAudioClickTest() { running = true; return true; },
      stopDualAudioClickTest() { running = false; },
      setDualAudioMode: async (enabled) => { changes.push(enabled); mode.enabled = enabled; },
      showToast() {},
    },
  });
  const toggle = element('dual-audio-mode-toggle');
  const clickTest = element('dual-audio-click-test');
  const refresh = async () => {
    // A granted microphone isn't required for the list to be read.
    await Promise.all(element('dual-audio-refresh-devices').events.click.map((callback) => callback()));
  };
  await refresh();
  assert.equal(mode.enabled, true);
  assert.equal(toggle.checked, true);
  assert.equal(toggle.disabled, false);
  assert.equal(clickTest.disabled, true);
  assert.equal(element('dual-audio-stream-device').disabled, true);
  assert.deepEqual(changes, []);

  // Losing a device must not force us to turn off the entire route to stop the metronome.
  devices = [output('monitor'), output('program')];
  await refresh();
  assert.equal(clickTest.disabled, false);
  clickTest.events.click[0]();
  assert.equal(running, true);
  devices = [output('monitor')];
  await refresh();
  assert.equal(clickTest.disabled, false, 'stop remains available');
  assert.equal(clickTest.dataset.i18n, 'dualAudio.clickTestStop', 'switching language must not advertise start');
  clickTest.events.click[0]();
  assert.equal(running, false);
  assert.equal(clickTest.disabled, true);
  assert.equal(clickTest.dataset.i18n, 'dualAudio.clickTestStart');
  assert.equal(toggle.checked, true);
  assert.deepEqual(changes, []);

  // Playback can stop the clicks without a button press. Re-translate the actual action, not the old one.
  devices = [output('monitor'), output('program')];
  await refresh();
  clickTest.events.click[0]();
  assert.equal(running, true);
  devices = [];
  await refresh();
  assert.equal(clickTest.disabled, false);
  running = false;
  listeners['dual-audio:click-test-stopped']();
  assert.equal(clickTest.disabled, true);
  assert.equal(clickTest.dataset.i18n, 'dualAudio.clickTestStart');
  devices = [output('monitor')];
  await refresh();

  toggle.checked = false;
  await Promise.all(toggle.events.change.map((callback) => callback()));
  assert.deepEqual(changes, [false]);
  assert.equal(toggle.disabled, true, 'cannot enable when only one output is listed');
  devices = [output('monitor'), output('program')];
  await refresh();
  assert.equal(toggle.checked, false);
  assert.equal(toggle.disabled, false);
  assert.deepEqual(changes, [false], 'reconnecting does not enable the route automatically');
});

function hotplugFixture() {
  const start = source.indexOf("  navigator.mediaDevices?.addEventListener?.('devicechange'");
  const end = source.indexOf('\n\n  /**', start);
  assert.ok(start >= 0 && end > start);
  const waiting = [], faults = [];
  let onChange;
  const inputs = {
    navigator: { mediaDevices: {
      addEventListener(_type, listener) { onChange = listener; },
      enumerateDevices() { return new Promise(resolve => waiting.push(resolve)); },
    } },
    reportOutputFault: issue => faults.push([issue.code, issue.role]),
    rememberAudioOutputLabels() {},
    isPlaying: true,
    dualAudioModeEnabled: true,
    dualSinkAppliedKey: 'applied',
    dualSinkGeneration: 1,
    dualHeadphoneDeviceId: 'headset',
    dualStreamDeviceId: 'broadcast',
    currentEntryUsesSingleOutput: () => false,
    desktopRouting: true,
  };
  vm.runInNewContext('let outputDeviceProbeId = 0;\n' + source.slice(start, end), inputs);
  return {
    inputs, faults,
    change: () => onChange(),
    reply: (index, devices) => waiting[index](devices.map(deviceId => ({ kind: 'audiooutput', deviceId }))),
  };
}

test('a slower device list cannot stop audio after the latest device change finds both outputs', async () => {
  const h = hotplugFixture();
  const older = h.change(), latest = h.change();
  h.reply(1, ['headset', 'broadcast']);
  await latest;
  h.reply(0, ['headset']);
  await older;
  assert.deepEqual(h.faults, []);
});

test('an obsolete probe cannot stop a newer routing generation with the same IDs', async () => {
  const h = hotplugFixture();
  const older = h.change();
  h.inputs.dualSinkGeneration++;
  h.reply(0, ['broadcast']);
  await older;
  assert.deepEqual(h.faults, []);
});

test('the latest device list still stops dual-route output when the monitor or program is missing', async () => {
  for (const [devices, role] of [[['headset'], 'program'], [['broadcast'], 'monitor']]) {
    const h = hotplugFixture();
    const older = h.change(), latest = h.change();
    h.reply(1, devices);
    await latest;
    h.reply(0, ['headset', 'broadcast']);
    await older;
    assert.deepEqual(h.faults, [['removed', role]]);
  }
});
