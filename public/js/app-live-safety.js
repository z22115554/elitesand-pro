// SPDX-License-Identifier: MPL-2.0
// 控制面板當掉後的復原提示：伴奏已暫停，等使用者按下確認才放行播放。
// （直播安全鎖與直播預檢已移除；這支檔案只剩這件事，檔名沿用。）
(function () {
  'use strict';
  const desktop = window.ElitesandShell;
  const t = (key) => window.I18n.t(key);

  const recoveryButton = document.getElementById('renderer-recovery-confirm');
  function showRecovery(pending) {
    if (!recoveryButton || !desktop?.confirmRendererRecovery) return;
    recoveryButton.hidden = !pending;
    recoveryButton.dataset.i18n = 'liveSafety.recover';
    recoveryButton.textContent = t('liveSafety.recover');
  }
  if (desktop?.confirmRendererRecovery && recoveryButton) {
    recoveryButton.addEventListener('click', async () => {
      recoveryButton.disabled = true;
      let released = false;
      try { released = await desktop.confirmRendererRecovery(); }
      catch (_) { /* Leave the recovery notice visible. */ }
      finally { recoveryButton.disabled = false; }
      const message = t(released ? 'liveSafety.recovered' : 'liveSafety.recoveryFailed');
      window.AppShared?.showToast(message, released ? 'info' : 'warning');
    });
  }
  window.AppLiveSafety = Object.freeze({ showRecovery });
})();
