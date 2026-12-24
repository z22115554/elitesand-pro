/**
 * 後端工具函數
 * （已移除全專案未使用的 sanitizeFilename 與 fetchWithRetry）
 */

const fetch = require('node-fetch');

/**
 * 延遲函數
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 帶 timeout 的 fetch（node-fetch v2 不支援 timeout 選項，使用 AbortController）
 * @param {string} url - 請求 URL
 * @param {Object} options - fetch 選項；keepTimeoutThroughJson 只供立即讀成功 JSON 的呼叫端
 * @param {number} timeout - 超時時間（毫秒），預設 10000
 * @returns {Promise<Response>}
 */
async function fetchWithTimeout(url, options = {}, timeout = 10000) {
  const controller = new AbortController();
  const timedOut = () => Object.assign(new Error(`network timeout at: ${url}`), { code: 'ETIMEDOUT' });
  const externalSignal = options.signal;
  const forwardAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) forwardAbort();
  else externalSignal?.addEventListener('abort', forwardAbort, { once: true });
  let jsonOwnsDeadline = false;
  const cleanup = () => {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  };
  const timer = setTimeout(() => {
    controller.abort();
    if (jsonOwnsDeadline) cleanup();
  }, timeout);

  try {
    // 移除 node-fetch v2 不支援的 timeout 選項，改用 AbortController
    const { timeout: _ignored, signal: _externalSignal, keepTimeoutThroughJson, ...fetchOptions } = options;
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
    if (keepTimeoutThroughJson === true && response.ok) {
      // One deadline covers headers and the sole JSON read; legacy callers
      // still stop observing the deadline as soon as headers arrive.
      const readJson = response.json.bind(response);
      response.json = async (...args) => {
        try {
          return await readJson(...args);
        } catch (err) {
          // 內容讀到一半才到期限，跟等不到標頭一樣是逾時，不是對方回了壞內容
          if (controller.signal.aborted && !externalSignal?.aborted) throw timedOut();
          throw err;
        } finally {
          cleanup();
        }
      };
      jsonOwnsDeadline = true;
    }
    return response;
  } catch (err) {
    if (err.name === 'AbortError') {
      if (externalSignal?.aborted) throw err;
      throw timedOut();
    }
    throw err;
  } finally {
    if (!jsonOwnsDeadline) cleanup();
  }
}

module.exports = {
  delay,
  fetchWithTimeout,
};
