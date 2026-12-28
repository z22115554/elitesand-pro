'use strict';

/**
 * 把一次人聲分離各階段花的時間排成一行日誌。只給本機日誌用（診斷包／問題回報會帶到），
 * 不送匿名統計。
 *
 * timing 來自 ai/worker.py（單位秒）：importS 載入 Python 套件、initS 準備引擎、loadModelS 載入模型、
 * readAudioS 讀音檔、inferenceS 推論、writeS 寫檔等待（提前編碼時只計未重疊的部分）、separateS 整個 separate()、totalS 這個 worker 全程。
 * queuedMs：按下去到這一次嘗試開始之前（等 GPU、探測顯卡、前面失敗的嘗試與重試等待）。
 * attemptMs：這一次嘗試從開始到回報結果（含 Python 啟動）。
 */
function seconds(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatSeparationTiming({ timing, queuedMs, attemptMs } = {}) {
  const t = timing && typeof timing === 'object' ? timing : {};
  const queued = seconds(queuedMs / 1000);
  const attempt = seconds(attemptMs / 1000);
  const parts = [];
  const add = (label, value) => { const s = seconds(value); if (s !== null) parts.push(`${label} ${s.toFixed(1)}s`); };
  add('開始前等待', queued);
  add('載入程式', t.importS);
  add('準備引擎', t.initS);
  add('載入模型', t.loadModelS);
  add('讀音檔', t.readAudioS);
  add('推論', t.inferenceS);
  add(t.verifiedOverlap === true ? '寫出檔案（並行後剩餘）' : '寫出檔案', t.writeS);
  // 沒被上面任何一項算到的時間：Python 啟動、行程間傳遞、套件內其他處理
  const known = ['importS', 'initS', 'loadModelS', 'readAudioS', 'inferenceS', 'writeS']
    .map((key) => seconds(t[key])).filter((s) => s !== null).reduce((sum, s) => sum + s, 0);
  const hasStages = parts.length > (queued !== null ? 1 : 0);
  if (attempt !== null) add(hasStages ? '其他' : '這一次嘗試', hasStages ? Math.max(0, attempt - known) : attempt);
  const total = (queued || 0) + (attempt !== null ? attempt : (seconds(t.totalS) || 0));
  if (!parts.length) return '';
  if (Number.isInteger(t.cpuLinearThreads) && t.cpuLinearThreads >= 1 && t.cpuLinearThreads <= 4) {
    parts.push(`CPU 線性層 ${t.cpuLinearThreads} 執行緒`);
  }
  if (Number.isFinite(t.cudaAllocatedMiB) && Number.isFinite(t.cudaReservedMiB)) {
    parts.push(`PyTorch 顯存峰值 使用 ${Math.round(t.cudaAllocatedMiB)} MiB、保留 ${Math.round(t.cudaReservedMiB)} MiB`);
  }
  if (Number.isFinite(t.stagedWeightsMiB) && Number.isFinite(t.stagingBufferMiB)) {
    parts.push(`分批載入 權重 ${Math.round(t.stagedWeightsMiB)} MiB、顯存緩衝 ${Math.round(t.stagingBufferMiB)} MiB`);
  }
  return `總計 ${total.toFixed(1)}s｜${parts.join('｜')}`;
}

module.exports = { formatSeparationTiming };
