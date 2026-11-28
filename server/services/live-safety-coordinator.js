// SPDX-License-Identifier: MPL-2.0
'use strict';

const REQUEST = 'elitesand:live-safety-request';
const RESPONSE = 'elitesand:live-safety-response';
const REVISION = /^[a-f0-9-]{36}$/;

function attachLiveSafetyCoordinator(lock, parentPort = process.parentPort, recovery = null, refreshStreamStatus = null) {
  if (!lock || !parentPort) return;
  parentPort.on('message', async ({ data }) => {
    if (data?.type !== REQUEST || !REVISION.test(data.id || '')) return;
    let result;
    if (data.action === 'status') result = { ok: true, status: lock.getStatus() };
    if (data.action === 'refresh-status') {
      try { await refreshStreamStatus?.(); }
      catch (_) { /* A failed Twitch check leaves the last observed state in force. */ }
      result = { ok: true, status: lock.getStatus() };
    }
    if (data.action === 'lock') result = lock.engageManual();
    if (data.action === 'confirm' && REVISION.test(data.revision || '')) result = lock.confirmUnlock(data.revision);
    if (data.action === 'renderer-lost' && recovery) result = { ok: true, status: recovery.pauseAfterRendererLoss() };
    if (data.action === 'renderer-release' && recovery) result = { ok: true, status: recovery.releaseRendererRecovery() };
    if (!result) return;
    try { parentPort.postMessage({ type: RESPONSE, id: data.id, ...result }); }
    catch (_) { /* The parent has already closed. The saved lock remains in force. */ }
  });
}

module.exports = { REQUEST, RESPONSE, attachLiveSafetyCoordinator };
