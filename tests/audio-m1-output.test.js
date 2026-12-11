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
