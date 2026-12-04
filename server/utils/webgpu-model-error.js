'use strict';

const STAGES = new Set(['storage-prepare', 'disk-space-check', 'download-model', 'verify-model', 'done']);

function webgpuModelDiagnostic(err) {
  const stage = STAGES.has(err?.stage) ? err.stage : 'unknown';
  const diagnostic = (code, reason) => ({ stage, code, reason });
  if (err?.code === 'AI_STORAGE_UNAVAILABLE' || (stage === 'storage-prepare' && ['ENOENT', 'ENOTDIR'].includes(err?.code)) || ['EACCES', 'EPERM', 'EROFS'].includes(err?.code)) {
    return diagnostic('WEBGPU_STORAGE_UNAVAILABLE', 'WebGPU 模型的存放位置無法使用。請到「設定 › 元件與更新」確認資料夾或磁碟可用。');
  }
  if (err?.code === 'WEBGPU_DISK_FULL' || err?.code === 'ENOSPC') return diagnostic('WEBGPU_DISK_FULL', 'WebGPU 模型空間不足。請在模型所在磁碟清出空間後重試。');
  if (err?.code === 'WEBGPU_MODEL_INVALID') return diagnostic('WEBGPU_MODEL_INVALID', 'WebGPU 模型驗證失敗，未啟用此模型。請重試；若再次失敗，請回報問題。');
  if (stage === 'download-model') return diagnostic('WEBGPU_DOWNLOAD_INCOMPLETE', 'WebGPU 模型下載中斷。請確認網路後重試。');
  return diagnostic('WEBGPU_INSTALL_FAILED', 'WebGPU 模型安裝未完成。請重試一次；若仍失敗，請回報問題。');
}

module.exports = { webgpuModelDiagnostic };
