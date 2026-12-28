'use strict';

// 測試不可以碰到真實的 data／downloads／logs：開發機的主工作區有使用者自己的 state.json，
// 讀到它會讓「預設值」類的斷言跟著個人設定過或不過，寫到它更是動到真資料。

const fs = require('node:fs');
const { safeRemove } = require('../../server/utils/safe-remove');
const os = require('node:os');
const path = require('node:path');

const DIRS = { ELITESAND_DATA_DIR: 'data', ELITESAND_DOWNLOADS_DIR: 'downloads', ELITESAND_LOGS_DIR: 'logs' };

/** 建一組全新的空資料夾，回傳要給子程序的環境變數與清理函式。 */
function createIsolatedDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-test-'));
  // 清空桌面版可能繼承的 AI 路徑，讓 aiDataDir 跟隨該測試自己的 dataDir。
  const env = { ELITESAND_AI_DATA_DIR: '' };
  for (const [name, dir] of Object.entries(DIRS)) {
    env[name] = path.join(root, dir);
    fs.mkdirSync(env[name]);
  }
  return {
    env,
    cleanup() {
      // Windows 上檔案可能還被剛結束的子程序占著；清不掉就留在暫存區，不影響測試結果
      safeRemove(root);
    },
  };
}

/** 單獨執行某個測試檔時用；test-suite.js 已經設好隔離資料夾就沿用。要在載入 server 模組之前呼叫。 */
function isolateThisProcess() {
  if (Object.keys(DIRS).every((name) => process.env[name])) return;
  const { env, cleanup } = createIsolatedDirs();
  Object.assign(process.env, env);
  process.once('exit', cleanup);
}

module.exports = { createIsolatedDirs, isolateThisProcess };
