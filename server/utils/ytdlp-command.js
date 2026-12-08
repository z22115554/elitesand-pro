'use strict';

const path = require('path');

/**
 * Electron Installer 會把真正可更新的 yt-dlp 工作副本放在 userData，並用
 * ELITESAND_YTDLP_PATH 把絕對路徑交給 server。可攜版啟動器也會指定隨附工具的路徑。
 * 直接啟動 Node 或開發版時，未指定絕對路徑會沿用 PATH 上的 `yt-dlp`。
 *
 * 只接受絕對路徑：避免外部環境不小心塞入相對路徑，讓 cwd 影響實際執行檔。
 */
function getYtdlpCommand(env = process.env) {
  const configured = String(env?.ELITESAND_YTDLP_PATH || '').trim();
  return configured && path.isAbsolute(configured) ? path.normalize(configured) : 'yt-dlp';
}

module.exports = { getYtdlpCommand };
