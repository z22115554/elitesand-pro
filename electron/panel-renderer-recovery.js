// SPDX-License-Identifier: MPL-2.0
'use strict';

const RETRY_DELAYS = [350, 1200, 3000];
const STABLE_MS = 60_000;

function createPanelRendererRecovery({
  canRun, pauseServer, reloadPanel, reportFailure, schedule = setTimeout, cancel = clearTimeout,
}) {
  let timer;
  let stableTimer;
  let attempts = 0;
  let running = false;
  let interrupted = false;
  let stopped = false;

  function stop() {
    stopped = true;
    cancel(timer);
    cancel(stableTimer);
  }

  function scheduleReload() {
    if (stopped || !canRun()) { running = false; return; }
    if (attempts >= RETRY_DELAYS.length) {
      running = false;
      stopped = true;
      reportFailure('retries');
      return;
    }
    timer = schedule(async () => {
      if (stopped || !canRun()) { running = false; return; }
      interrupted = false;
      try {
        await reloadPanel();
        if (interrupted) { scheduleReload(); return; }
        running = false;
        stableTimer = schedule(() => { attempts = 0; }, STABLE_MS);
        stableTimer?.unref?.();
      } catch (_) { scheduleReload(); }
    }, RETRY_DELAYS[attempts++]);
    timer?.unref?.();
  }

  async function gone(reason) {
    if (reason === 'clean-exit' || stopped || !canRun()) return;
    cancel(stableTimer);
    if (running) {
      interrupted = true;
      if (reason === 'integrity-failure') {
        reportFailure(reason);
        stop();
      }
      return;
    }
    running = true;
    try {
      if (!await pauseServer() || reason === 'integrity-failure') {
        if (!stopped && canRun()) reportFailure(reason === 'integrity-failure' ? reason : 'pause-unavailable');
        stop();
        return;
      }
      scheduleReload();
    } catch (_) {
      if (!stopped && canRun()) reportFailure('pause-unavailable');
      stop();
    }
  }

  return { gone, stop };
}

module.exports = { createPanelRendererRecovery, RETRY_DELAYS, STABLE_MS };
