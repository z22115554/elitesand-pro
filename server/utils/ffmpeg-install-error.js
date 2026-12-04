'use strict';

const STAGES = new Set(['start', 'download', 'verify', 'extract', 'validate-temp', 'install', 'validate-installed', 'system-check', 'source-fallback']);

function ffmpegInstallDiagnostic(err, fallbackStage) {
  const rawStage = err?.ffmpegStage || fallbackStage;
  const stage = STAGES.has(rawStage) ? rawStage : 'unknown';
  const result = (code, reason) => ({ code, stage, reason });
  if (err?.code === 'ENOSPC') return result('FFMPEG_DISK_FULL', 'FFmpeg 安裝時磁碟空間不足。請清理磁碟後再試。');
  if (['EACCES', 'EPERM', 'EBUSY', 'EROFS'].includes(err?.code)) return result('FFMPEG_FILE_ACCESS', 'FFmpeg 安裝無法讀寫必要檔案。請確認聲嶼資料夾權限或關閉占用檔案的程式後再試。');
  if (stage === 'download') return result('FFMPEG_DOWNLOAD_INCOMPLETE', 'FFmpeg 下載未完成。請檢查網路後重試。');
  if (stage === 'verify' || stage === 'extract') return result('FFMPEG_ARCHIVE_INVALID', 'FFmpeg 下載檔驗證或解壓失敗，未安裝。請重試；若再次失敗，請回報問題。');
  if (stage === 'validate-temp' || stage === 'validate-installed' || stage === 'system-check') return result('FFMPEG_RUN_CHECK_FAILED', 'FFmpeg 無法通過執行驗證。請重新啟動聲嶼再試；若仍失敗，請回報問題。');
  if (/目前只支援 Windows 與 macOS 的自動下載/.test(err?.message || '')) return result('FFMPEG_PLATFORM_UNSUPPORTED', '這個平台不支援自動安裝 FFmpeg。請手動安裝 FFmpeg。');
  return result('FFMPEG_INSTALL_FAILED', 'FFmpeg 安裝未完成。請重試一次；若仍失敗，請回報問題。');
}

module.exports = { ffmpegInstallDiagnostic };
