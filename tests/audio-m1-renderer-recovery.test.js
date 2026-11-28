// SPDX-License-Identifier: MPL-2.0
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPanelRendererRecovery, RETRY_DELAYS } = require('../electron/panel-renderer-recovery');
const { createDeckCommands } = require('../server/routes/deck-commands');

function simulatedRecovery(overrides = {}) {
  const callbacks = new Map();
  const delays = [];
  const failures = [];
  let serial = 0;
  let paused = 0;
  let reloaded = 0;
  const recovery = createPanelRendererRecovery({
    canRun: () => true,
    pauseServer: async () => { paused++; return true; },
    reloadPanel: async () => { reloaded++; },
    reportFailure: (code) => failures.push(code),
    schedule: (callback, ms) => {
      callbacks.set(++serial, callback);
      delays.push(ms);
      return serial;
    },
    cancel: (id) => callbacks.delete(id),
    ...overrides,
  });
  return {
    recovery, delays, failures,
    counts: () => ({ paused, reloaded }),
    async tick() {
      const [id, callback] = callbacks.entries().next().value;
      callbacks.delete(id);
      await callback();
    },
  };
}

test('renderer loss pauses first, reloads after backoff and ignores intentional close', async () => {
  const simulated = simulatedRecovery();
  await simulated.recovery.gone('clean-exit');
  assert.deepEqual(simulated.counts(), { paused: 0, reloaded: 0 });
  await simulated.recovery.gone('crashed');
  assert.deepEqual(simulated.counts(), { paused: 1, reloaded: 0 });
  assert.deepEqual(simulated.delays, [RETRY_DELAYS[0]]);
  await simulated.tick();
  assert.deepEqual(simulated.counts(), { paused: 1, reloaded: 1 });
  simulated.recovery.stop();
});

test('a lost server refuses automatic reload; repeated load failures are bounded', async () => {
  const blocked = simulatedRecovery({ pauseServer: async () => false });
  await blocked.recovery.gone('crashed');
  assert.deepEqual(blocked.delays, []);
  assert.deepEqual(blocked.failures, ['pause-unavailable']);

  const broken = simulatedRecovery({ reloadPanel: async () => { throw Error('cannot load'); } });
  await broken.recovery.gone('crashed');
  for (const _ of RETRY_DELAYS) await broken.tick();
  assert.deepEqual(broken.delays, RETRY_DELAYS);
  assert.deepEqual(broken.failures, ['retries']);
  await broken.recovery.gone('crashed');
  assert.deepEqual(broken.delays, RETRY_DELAYS);
});

test('Deck cannot start playback before the operator releases recovery', () => {
  const calls = [];
  const playState = { rendererRecoveryPending: true, isPlaying: false, currentTime: 12.34 };
  const execute = createDeckCommands({ emit: (...args) => calls.push(args) }, { playState });
  for (const action of ['play-toggle', 'next', 'prev']) assert.equal(execute(action).ok, false);
  assert.equal(playState.currentTime, 12.34);
  assert.equal(playState.isPlaying, false);
  assert.deepEqual(calls, []);
});
