'use strict';

// 直播安全鎖已停用（見 server/services/live-safety-lock.js 的說明）。
// 以前 AI 元件的啟動維護會讀鎖定紀錄，決定確認視窗要不要用「你可能還在直播」
// 的加強語氣。鎖停用後不再有這份紀錄，所以一律回一般語氣；就算磁碟上還留著
// 舊版寫的檔案也不讀，免得舊紀錄讓加強語氣永遠留著。
const RECORD_NAME = 'live-safety-lock.json';

function readLiveSafetyHint() {
  return { level: 'normal', record: 'none' };
}

module.exports = { readLiveSafetyHint, RECORD_NAME };
