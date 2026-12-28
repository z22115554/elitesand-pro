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
  const operations = [], confirmed = [];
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
    notifyPracticePlayback: () => confirmed.push([stCtx.sinkId,dualStreamAudioEl.sinkId]),
    navigator: { mediaDevices: { enumerateDevices: async () => available.map((deviceId) => ({ kind: 'audiooutput', deviceId })) } },
  });
  return { run, operations, confirmed };
}

test('verified independent sinks are opened before playback', async () => {
  const { run, operations, confirmed } = fixture();
  assert.equal((await run()).ready, true);
  assert.deepEqual(operations, ['monitor', 'program', 'play']);
  assert.deepEqual(confirmed,[['headset','broadcast']]);
});

test('failure keeps dual stopped and distinguishes missing, shared, and refused outputs', async () => {
  for (const [options, code, role] of [
    [{ available: ['broadcast'] }, 'missing', 'monitor'],
    [{ available: ['headset'] }, 'missing', 'program'],
    [{ monitor: 'broadcast' }, 'same', 'monitor'],
    [{ fail: true }, 'connect', 'program'],
  ]) {
    const { run, operations, confirmed } = fixture(options);
    const result = await run();
    assert.equal(result.ready, false);
    assert.equal(result.failure.code, code);
    assert.equal(result.failure.role, role);
    assert.equal(operations.includes('play'), false);
    assert.deepEqual(confirmed,[]);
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


function initialDualToggleFixture(initial, { controlled = false } = {}) {
  const nav = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const start = nav.indexOf('(function wireDualAudioRouting()');
  const end = nav.indexOf('})();', start);
  assert.ok(start >= 0 && end > start);
  const nodes = new Map();
  const outputs = [];
  const recordedModes = [];
  const microphoneReplies = [], labels = [], toasts = [];
  let microphoneStops = 0;
  let resolvePermission;
  const permission = controlled ? new Promise(resolve => { resolvePermission = resolve; }) : null;
  let queried = 0;
  let deviceWrites = 0;
  let microphoneRequests = 0;
  let mode = initial && { enabled: initial.enabled, headphoneDeviceId: 'monitor', streamDeviceId: 'program', syncOffsetMs: 0 };
  const el = id => {
    if (!nodes.has(id)) {
      const attributes = html.match(new RegExp('<(?:input|button|select)\\b[^>]*id="' + id + '"[^>]*>'))?.[0] || '';
      nodes.set(id, {
        value: '', checked: /\bchecked(?=[\s>])/.test(attributes),
        disabled: /\bdisabled(?=[\s>])/.test(attributes),
        events: {}, dataset: {}, options: [],
        addEventListener(name, fn) { (this.events[name] ||= []).push(fn); },
        replaceChildren() { this.options = []; },
        appendChild(option) { this.options.push(option); },
      });
    }
    return nodes.get(id);
  };
  vm.runInNewContext(nav.slice(start, end + 5), {
    document: { getElementById: el, addEventListener() {}, createElement: () => ({}) },
    window: { I18n: { t: key => key }, addEventListener() {} },
    navigator: { ...(controlled ? { permissions: { query: () => permission } } : {}), mediaDevices: {
      async getUserMedia() {
        microphoneRequests++;
        if (controlled) await new Promise((resolve, reject) => microphoneReplies.push({ resolve, reject }));
        return { getTracks: () => [{ stop() { microphoneStops++; } }] };
      },
      enumerateDevices() {
        queried++;
        return new Promise((resolve, reject) => outputs.push({ resolve, reject }));
      },
    } },
    AppShared: {
      getDualAudioState: () => mode ? { ...mode } : null,
      async setDualAudioMode(enabled) {
        recordedModes.push(enabled);
        mode = { ...mode, enabled }; // the existing playback setter changes the flag synchronously
      },
      setDualAudioDevices() { deviceWrites++; },
      rememberAudioOutputLabels(list) { labels.push(Array.from(list, d => d.deviceId)); },
      showToast(text, tone) { toasts.push([text, tone]); },
    },
  });
  const toggle = el('dual-audio-mode-toggle');
  const refresh = el('dual-audio-refresh-devices');
  return {
    toggle, refresh, outputs, recordedModes, microphoneReplies, labels, toasts,
    monitor: el('dual-audio-headphone-device'), program: el('dual-audio-stream-device'),
    grant() { resolvePermission({ state: 'granted' }); },
    micStops: () => microphoneStops,
    counts: () => [queried, deviceWrites, microphoneRequests],
    state() { return mode; },
    supply(enabled) {
      mode = { enabled, headphoneDeviceId: 'monitor', streamDeviceId: 'program', syncOffsetMs: 0 };
    },
    async clickToggle() {
      if (toggle.disabled) return;
      toggle.checked = !toggle.checked;
      for (const fn of toggle.events.change) await fn();
    },
    startRefresh() { return Promise.all(refresh.events.click.map(fn => fn())); },
  };
}

const outputRefreshTick = () => new Promise(resolve => setImmediate(resolve));
const fakeOutputs = (...ids) => ids.map(deviceId => ({ kind: 'audiooutput', deviceId, label: deviceId }));

test('manual output Refresh owns the UI while the startup permission query is still pending', async () => {
  const f = initialDualToggleFixture({ enabled: false }, { controlled: true });
  const manual = f.startRefresh();
  assert.equal(f.refresh.disabled, true);
  f.grant();
  await outputRefreshTick();
  assert.deepEqual(f.counts(), [0, 0, 1], 'startup must not begin a second enumeration');
  f.microphoneReplies[0].resolve();
  await outputRefreshTick();
  f.outputs[0].resolve(fakeOutputs('monitor', 'program'));
  await manual;
  assert.deepEqual(f.counts(), [1, 0, 1]);
  assert.equal(f.micStops(), 1);
  assert.equal(f.monitor.value, 'monitor');
  assert.equal(f.program.value, 'program');
  assert.equal(f.toggle.disabled, false);
  assert.equal(f.refresh.disabled, false);
  assert.deepEqual(f.labels, [['monitor', 'program']]);
  assert.deepEqual(f.toasts.map(([, tone]) => tone), ['success']);
  assert.deepEqual(f.recordedModes, []);
});

for (const silentFirst of [true, false]) {
  test('already in-flight silent output results never own a manual refresh; silent settles ' + (silentFirst ? 'first' : 'last'), async () => {
    const f = initialDualToggleFixture({ enabled: false }, { controlled: true });
    f.grant();
    await outputRefreshTick();
    assert.deepEqual(f.counts(), [1, 0, 0]);
    // Invoke the bound handler to cover an already delivered manual action even
    // if the fake DOM has painted the silent pass's temporarily disabled button.
    const manual = f.startRefresh();
    f.microphoneReplies[0].resolve();
    await outputRefreshTick();
    assert.deepEqual(f.counts(), [2, 0, 1]);
    if (silentFirst) {
      f.outputs[0].resolve(fakeOutputs('program'));
      await outputRefreshTick();
      assert.equal(f.refresh.disabled, true, 'obsolete finally cannot clear pending manual busy');
      assert.deepEqual(f.labels, [], 'no old labels or device options are applied');
    }
    f.outputs[1].resolve(fakeOutputs('monitor', 'program'));
    await manual;
    if (!silentFirst) {
      f.outputs[0].resolve(fakeOutputs('program'));
      await outputRefreshTick();
    }
    assert.equal(f.refresh.disabled, false);
    assert.equal(f.toggle.disabled, false);
    assert.equal(f.monitor.value, 'monitor');
    assert.deepEqual(f.monitor.options.map(o => o.value), ['', 'monitor', 'program']);
    assert.deepEqual(f.labels, [['monitor', 'program']]);
    assert.deepEqual(f.toasts.map(([, tone]) => tone), ['success']);
    assert.deepEqual(f.recordedModes, []);
    assert.equal(f.micStops(), 1);
  });
}

test('granted startup with no manual action still silently lists outputs without a microphone request', async () => {
  const f = initialDualToggleFixture({ enabled: false }, { controlled: true });
  f.grant();
  await outputRefreshTick();
  assert.deepEqual(f.counts(), [1, 0, 0]);
  f.outputs[0].resolve(fakeOutputs('monitor', 'program'));
  await outputRefreshTick();
  assert.equal(f.monitor.value, 'monitor');
  assert.equal(f.program.value, 'program');
  assert.equal(f.toggle.disabled, false);
  assert.equal(f.refresh.disabled, false);
  assert.deepEqual(f.labels, [['monitor', 'program']]);
  assert.deepEqual(f.toasts, []);
});

test('manual audio-output read failure remains retryable, and an already-enabled route can turn Off', async () => {
  const f = initialDualToggleFixture({ enabled: true }, { controlled: true });
  f.grant();
  await outputRefreshTick();
  const failed = f.startRefresh();
  f.microphoneReplies[0].reject({ name: 'NotAllowedError' });
  await outputRefreshTick();
  f.outputs[1].reject(Error('fixture census error'));
  await failed;
  f.outputs[0].resolve(fakeOutputs('program'));
  await outputRefreshTick();
  assert.equal(f.refresh.disabled, false);
  assert.equal(f.toggle.disabled, false, 'turning Off never depends on outputs');
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.labels, []);
  assert.deepEqual(f.toasts.map(([, tone]) => tone), ['error']);
  await f.clickToggle();
  assert.deepEqual(f.recordedModes, [false]);
  const retry = f.startRefresh();
  f.microphoneReplies[1].resolve();
  await outputRefreshTick();
  f.outputs[2].resolve(fakeOutputs('monitor', 'program'));
  await retry;
  assert.equal(f.monitor.value, 'monitor');
  assert.equal(f.toggle.checked, false);
  assert.equal(f.toggle.disabled, false);
  assert.deepEqual(f.toasts.map(([, tone]) => tone), ['error', 'success']);
  assert.deepEqual(f.counts(), [3, 0, 2]);
  assert.equal(f.micStops(), 1);
  assert.deepEqual(f.recordedModes, [false], 'enumeration never turns the route back on');
});

test('saved dual audio mode can be turned off before an output list is read', async (t) => {
  const f = initialDualToggleFixture({ enabled: true });
  assert.equal(f.toggle.checked, true);
  assert.deepEqual(f.counts(), [0, 0, 0]);
  t.diagnostic('persisted ON, before any device query: toggle disabled=' + f.toggle.disabled);
  assert.equal(f.toggle.disabled, false);
  await f.clickToggle();
  assert.equal(f.state().enabled, false);
  assert.equal(f.toggle.checked, false);
  assert.equal(f.toggle.disabled, true, 'still cannot turn ON without a list');
  await f.clickToggle();
  assert.deepEqual(f.recordedModes, [false]);
  assert.deepEqual(f.counts(), [0, 0, 0]);
});

test('saved dual audio mode stays switchable off after an unsuccessful manual device refresh', async () => {
  const f = initialDualToggleFixture({ enabled: true });
  const refreshing = f.startRefresh();
  await new Promise(setImmediate);
  assert.deepEqual(f.counts(), [1, 0, 1]);
  f.outputs[0].reject(new Error('Synthetic output enumeration failure'));
  await refreshing;
  assert.equal(f.refresh.disabled, false);
  assert.equal(f.toggle.checked, true);
  assert.equal(f.toggle.disabled, false);
  await f.clickToggle();
  assert.deepEqual(f.recordedModes, [false]);
  assert.equal(f.toggle.checked, false);
  assert.equal(f.toggle.disabled, true);
  assert.deepEqual(f.counts(), [1, 0, 1]);
});

test('unconfirmed or already-off dual audio mode cannot turn ON until normal output eligibility is known', async () => {
  for (const state of [null, { enabled: false }]) {
    const f = initialDualToggleFixture(state);
    assert.equal(f.toggle.checked, false);
    assert.equal(f.toggle.disabled, true);
    await f.clickToggle();
    assert.deepEqual(f.recordedModes, []);
    f.supply(false);
    const refreshing = f.startRefresh();
    await new Promise(setImmediate);
    f.outputs[0].resolve([
      { kind: 'audiooutput', deviceId: 'default' },
      { kind: 'audiooutput', deviceId: 'monitor' },
      { kind: 'audiooutput', deviceId: 'program' },
    ]);
    await refreshing;
    assert.equal(f.toggle.checked, false);
    assert.equal(f.toggle.disabled, false);
    assert.deepEqual(f.recordedModes, []);
    await f.clickToggle();
    assert.deepEqual(f.recordedModes, [true]);
    assert.equal(f.toggle.checked, true);
    assert.deepEqual(f.counts(), [1, 0, 1]);
  }
});

test('late dual audio device list only updates eligibility after the saved route was turned off', async () => {
  for (const ids of [['monitor'], ['monitor', 'program']]) {
    const f = initialDualToggleFixture({ enabled: true });
    const refreshing = f.startRefresh();
    await new Promise(setImmediate);
    assert.equal(f.refresh.disabled, true);
    await f.clickToggle();
    assert.equal(f.toggle.checked, false);
    f.outputs[0].resolve(ids.map(deviceId => ({ kind: 'audiooutput', deviceId })));
    await refreshing;
    assert.equal(f.toggle.checked, false);
    assert.equal(f.state().enabled, false);
    assert.equal(f.toggle.disabled, ids.length < 2);
    assert.deepEqual(f.recordedModes, [false]);
    assert.deepEqual(f.counts(), [1, 0, 1]);
  }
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
