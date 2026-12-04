'use strict';

function primaryModelFailureKind(error) {
  if (error?.code === 'MODEL_HASH_MISMATCH') return 'integrity';
  if (error?.code === 'ENOSPC') return 'space';
  if (['EACCES', 'EPERM', 'EROFS'].includes(error?.code)) return 'storage';
  return 'source';
}

function describePrimaryModelError(error) {
  if (error?.code !== 'ALL_SOURCES_FAILED') return null;
  switch (error.modelFailureKind) {
    case 'integrity': return { code: 'AI_PRIMARY_MODEL_INTEGRITY', reason: '主分離模型無法通過檔案驗證，未安裝。請重新下載；若再次失敗，請回報問題。' };
    case 'space': return { code: 'AI_PRIMARY_MODEL_DISK_FULL', reason: '下載主分離模型時磁碟空間不足。請清出空間後重試。' };
    case 'storage': return { code: 'AI_PRIMARY_MODEL_STORAGE', reason: '無法寫入主分離模型。請到「設定 › 元件與更新」確認存放位置後重試。' };
    default: return { code: 'AI_PRIMARY_MODEL_DOWNLOAD', reason: '主分離模型未能下載完成。請重試；若仍失敗，請回報問題。' };
  }
}

module.exports = { primaryModelFailureKind, describePrimaryModelError };
