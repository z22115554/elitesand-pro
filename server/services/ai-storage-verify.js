'use strict';

// Before the user may delete the "other" copy of the AI components, the copy
// in use must pass the components' own checks, the same ones every feature
// relies on before running: install markers that pin the runtime and package
// versions (pip installed them with --require-hashes from the locks in
// python-package-trust.js), the primary model's size and format check, the
// WebGPU model marker, and section analysis' MD5 check of its weights.
// Electron asks for this over the private utility-process channel only; there
// is no HTTP or Socket.io surface.
const fs = require('fs');
const path = require('path');
const { aiDataDir } = require('../utils/app-paths');

const REQUEST_TYPE = 'elitesand:ai-storage-verify-request';
const RESPONSE_TYPE = 'elitesand:ai-storage-verify-response';

// Result per separately downloaded artefact (same keys as
// electron/ai-storage-maintenance.js artefactOf): true = present and passes
// the component's own check, false = present but fails, absent = not there.
async function verifyInstalledComponents({ root = aiDataDir, providers = null } = {}) {
  const p = providers || {
    ai: require('./ai-runtime-provider'),
    webgpu: require('./webgpu-runtime-provider'),
    align: require('./align-runtime-provider'),
    section: require('./section-runtime-provider'),
  };
  const has = (...parts) => fs.existsSync(path.join(root, ...parts));
  const artefacts = {};
  if (has('ai-runtime')) artefacts['ai-runtime'] = p.ai.isAvailable() === true;
  // Practice pitch add-on (torchcrepe in the runtime's site-packages).
  try {
    const model = p.ai.practicePitchModelFile?.();
    if (model && fs.existsSync(path.dirname(path.dirname(model)))) artefacts['ai-runtime/practice-pitch'] = p.ai.isPracticePitchModelAvailable?.() === true;
  } catch (_) { /* provider without the add-on */ }
  if (has('ai-models', 'vocals_mel_band_roformer.ckpt')) artefacts['ai-models/primary'] = p.ai.isModelAvailable() === true;
  if (has('ai-models', 'webgpu')) artefacts['ai-models/webgpu'] = p.webgpu.isAvailable() === true;
  if (has('align-runtime')) artefacts['align-runtime'] = p.align.isAvailable() === true;
  // This answers "is the copy intact", not "is it the newest package set": an
  // install from before a package revision bump (needsPackageRepair) is the
  // same in both copies, so deleting the other one loses nothing. Its
  // weights must still pass their MD5 check.
  if (has('section-runtime')) {
    const installed = p.section.isAvailable() === true || p.section.needsPackageRepair?.() === true;
    artefacts['section-runtime'] = installed && (await p.section.verifyWeights()) === true;
  }
  return artefacts;
}

function attachAiStorageVerifyCoordinator({ parentPort = process.parentPort, verify = verifyInstalledComponents, onError = () => {} } = {}) {
  if (!parentPort || typeof parentPort.on !== 'function' || typeof parentPort.postMessage !== 'function') return { attached: false };
  let busy = null;
  parentPort.on('message', async (event) => {
    const message = event?.data || event;
    if (!message || message.type !== REQUEST_TYPE || typeof message.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(message.requestId)) return;
    try {
      busy = busy || verify();
      const artefacts = await busy;
      parentPort.postMessage({ type: RESPONSE_TYPE, requestId: message.requestId, ok: true, artefacts });
    } catch (error) {
      onError(error);
      parentPort.postMessage({ type: RESPONSE_TYPE, requestId: message.requestId, ok: false });
    } finally { busy = null; }
  });
  return { attached: true };
}

module.exports = { verifyInstalledComponents, attachAiStorageVerifyCoordinator, REQUEST_TYPE, RESPONSE_TYPE };
