'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const TOOL_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const TOOL_TIMEOUT_MS = 5000;

/**
 * 檢查失敗的原因分類。只讀 execFile 錯誤的
 * 結構化欄位：spawn 回 ENOENT＝找不到執行檔；被 timeout 砍掉（killed／ETIMEDOUT）＝逾時；
 * 其餘（權限、程式自己結束碼非 0、輸出過大…）都是 error。從不看錯誤訊息。
 */
function classifyToolFailure(error) {
  if (error && error.code === 'ENOENT') return 'missing';
  // execFile 逾時：killed=true、有 signal、code 是 null。輸出過大也會被砍（killed=true），
  // 但那時 code 是 ERR_CHILD_PROCESS_STDIO_MAXBUFFER，不能算成逾時。
  if (error && (error.code === 'ETIMEDOUT' || (error.killed === true && error.signal && error.code == null))) return 'timeout';
  return 'error';
}

async function probeTool(command, args, options = {}) {
  const run = options.execFileImpl || execFileAsync;
  try {
    const { stdout, stderr } = await run(command, args, {
      timeout: options.timeoutMs || TOOL_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 256 * 1024,
      env: TOOL_ENV,
    });
    const firstLine = String(stdout || stderr || '').split(/\r?\n/).find(Boolean) || '';
    return { result: { available: true, version: firstLine.slice(0, 160) }, state: 'ok' };
  } catch (error) {
    return { result: { available: false, version: null }, state: classifyToolFailure(error) };
  }
}

module.exports = { classifyToolFailure, probeTool, TOOL_TIMEOUT_MS };
