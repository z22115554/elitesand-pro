'use strict';

// The outer policy authenticates *where* and *which* artifact is allowed;
// this module authenticates the bytes before they are ever handed to the
// updater.  It intentionally has no retry or alternate source: a failed
// cold-start attempt leaves the current app running unchanged.
const crypto = require('crypto');
const { appUserAgent } = require('../utils/app-version');
const { MAX_UPDATE_ZIP_BYTES, isExactIncrementalArtifactUrl } = require('./update-policy');

const ARTIFACT_TIMEOUT_MS = 120000;
// Leave staging/verification time inside the Electron requester's 10-minute
// accept deadline; a slow but active stream still gets longer than 120 seconds.
const ARTIFACT_TOTAL_TIMEOUT_MS = 8 * 60 * 1000;

function assertIncrementalArtifactPlan(plan) {
  if (!plan || typeof plan !== 'object' || plan.delivery !== 'incremental') {
    throw new TypeError('signed incremental update plan is required');
  }
  const artifact = plan.artifact;
  if (!artifact || typeof artifact !== 'object' || !isExactIncrementalArtifactUrl(artifact.url, plan)) {
    throw new Error('signed update artifact URL is invalid');
  }
  if (!/^[a-f0-9]{64}$/i.test(String(artifact.sha256 || ''))) throw new Error('signed update artifact SHA-256 is invalid');
  if (!Number.isSafeInteger(artifact.size) || artifact.size <= 0 || artifact.size > MAX_UPDATE_ZIP_BYTES) {
    throw new Error('signed update artifact size is invalid');
  }
  return Object.freeze({
    url: artifact.url,
    sha256: artifact.sha256.toLowerCase(),
    size: artifact.size,
  });
}

// onProgress(loadedBytes, totalBytes) 只是給 UI 用的即時進度，節流到最多每 200ms 一次，
// 避免上百 MB 的下載對每個小 chunk 都觸發一次 setProgress／IPC 廣播。呼叫失敗絕不可讓下載
// 本身中斷，所以外層包一層防呆。
function throttledProgress(onProgress, minIntervalMs = 200) {
  if (typeof onProgress !== 'function') return () => {};
  let lastCallAt = 0;
  return (loaded, total) => {
    const now = Date.now();
    if (loaded !== total && now - lastCallAt < minIntervalMs) return;
    lastCallAt = now;
    try { onProgress(loaded, total); } catch (_) { /* UI 進度回報失敗不可讓下載中斷 */ }
  };
}

/**
 * 失敗分類只供匿名統計用（telemetry-fields.js 的 UPDATE_FAILURE_CODES）：內容與簽章政策
 * 不符是 verify，其餘下載問題是 download。錯誤訊息本身不變，也從不被拿去分類。
 */
function artifactError(message, updateFailure) {
  return Object.assign(new Error(message), { updateFailure });
}

async function readExactBytes(response, expectedSize, onProgress, onChunk = () => {}) {
  const declared = response.headers?.get?.('content-length');
  if (declared != null && declared !== '') {
    const size = Number.parseInt(declared, 10);
    if (!Number.isSafeInteger(size) || size !== expectedSize) throw artifactError('update artifact Content-Length does not match signed policy', 'verify');
  }
  const body = response.body;
  if (!body || typeof body.getReader !== 'function') throw artifactError('update artifact response is not a readable stream', 'download');
  const reader = body.getReader();
  const reportProgress = throttledProgress(onProgress);
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > expectedSize) throw artifactError('update artifact exceeds signed size', 'verify');
      chunks.push(chunk);
      if (chunk.length) onChunk();
      reportProgress(total, expectedSize);
    }
  } finally {
    if (total !== expectedSize) {
      try { await reader.cancel(); } catch (_) { /* best effort */ }
    }
  }
  if (total !== expectedSize) throw artifactError('update artifact size does not match signed policy', 'verify');
  reportProgress(total, expectedSize);
  return Buffer.concat(chunks, total);
}

async function downloadSignedIncrementalArtifact(plan, {
  fetchImpl = globalThis.fetch,
  timeoutMs = ARTIFACT_TIMEOUT_MS,
  totalTimeoutMs = ARTIFACT_TOTAL_TIMEOUT_MS,
  onProgress,
  signal,
} = {}) {
  const artifact = assertIncrementalArtifactPlan(plan);
  if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 180000) throw new TypeError('invalid update artifact timeout');
  if (!Number.isInteger(totalTimeoutMs) || totalTimeoutMs < timeoutMs || totalTimeoutMs > ARTIFACT_TOTAL_TIMEOUT_MS) throw new TypeError('invalid update artifact total timeout');

  const controller = new AbortController();
  let timer;
  const resetIdle = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error('update artifact timeout')), timeoutMs);
  };
  resetIdle();
  const totalTimer = setTimeout(() => controller.abort(new Error('update artifact total timeout')), totalTimeoutMs);
  try {
    const response = await fetchImpl(artifact.url, {
      method: 'GET',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      headers: { Accept: 'application/zip', 'User-Agent': appUserAgent('signed-update-artifact') },
    });
    if (!response || response.status !== 200) throw artifactError(`update artifact HTTP ${response?.status || 'failure'}`, 'download');
    resetIdle();
    const buffer = await readExactBytes(response, artifact.size, onProgress, resetIdle);
    const actual = crypto.createHash('sha256').update(buffer).digest('hex');
    if (actual !== artifact.sha256) throw artifactError('update artifact SHA-256 does not match signed policy', 'verify');
    return Object.freeze({ buffer, sha256: actual, size: buffer.length, url: artifact.url });
  } catch (error) {
    if (controller.signal.aborted || error?.name === 'AbortError') throw artifactError('update artifact download timed out', 'download');
    if (error && !error.updateFailure) error.updateFailure = 'download';
    throw error;
  } finally {
    clearTimeout(timer);
    clearTimeout(totalTimer);
  }
}

module.exports = {
  ARTIFACT_TIMEOUT_MS,
  assertIncrementalArtifactPlan,
  downloadSignedIncrementalArtifact,
  readExactBytes,
};
