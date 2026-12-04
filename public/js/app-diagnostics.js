/* User-requested support bundle. The server creates the ZIP in memory and
   applies its own redaction; this client only starts the local download. */
(function () {
  'use strict';

  const dom = window.AppShared?.dom;
  const button = dom?.diagnosticExportBtn;
  const reliabilitySummary = dom?.reliabilityEvidenceSummary;
  const reliabilityResetBtn = dom?.reliabilityResetBtn;
  const R12_MINIMUM_OBSERVED_MS = 4 * 60 * 60 * 1000;
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;
  let lastEvidence = null;
  if (!button) return;

  function filenameFromDisposition(value) {
    const match = /filename="?([^";]+)"?/i.exec(value || '');
    return match ? match[1] : 'elitesand-pro-diagnostic.zip';
  }

  function formatDuration(ms) {
    const totalMinutes = Math.max(0, Math.floor(Number(ms || 0) / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) return t('diagnostics.hoursMinutes', { hours, minutes });
    if (totalMinutes > 0) return t('diagnostics.minutes', { minutes: totalMinutes });
    return t('diagnostics.underMinute');
  }

  function renderReliabilityEvidence(evidence) {
    if (!reliabilitySummary || !evidence || typeof evidence !== 'object') return;
    lastEvidence = evidence;
    const obs = evidence.obs || {};
    const twitch = evidence.twitch || {};
    const observedMs = Math.max(0, Number(evidence.observedMs) || 0);
    const parts = [t('diagnostics.recorded', { duration: formatDuration(observedMs) })];
    parts.push(observedMs >= R12_MINIMUM_OBSERVED_MS
      ? t('diagnostics.thresholdMet')
      : t('diagnostics.thresholdRemaining', { duration: formatDuration(R12_MINIMUM_OBSERVED_MS - observedMs) }));
    if (obs.bothSourcesSeen) {
      parts.push(t('diagnostics.obsBoth', { duration: formatDuration(obs.bothSourcesConnectedMs) }));
      parts.push(obs.interruptions ? t('diagnostics.interruptions', { count: obs.interruptions }) : t('diagnostics.noInterruptions'));
    } else if (obs.displaySeen || obs.setlistSeen) {
      parts.push(t('diagnostics.obsNotTogether'));
    } else {
      parts.push(t('diagnostics.noObs'));
    }
    if (twitch.configured) {
      parts.push(twitch.connected ? t('diagnostics.twitchConnected') : t('diagnostics.twitchState', { state: twitch.connectionState || tr('未連線') }));
    } else {
      parts.push(t('diagnostics.twitchDisabled'));
    }
    reliabilitySummary.textContent = parts.join(' · ');
  }

  async function resetReliabilityEvidence() {
    if (!reliabilityResetBtn) return;
    const original = reliabilityResetBtn.textContent;
    reliabilityResetBtn.disabled = true;
    reliabilityResetBtn.textContent = '正在開始記錄…';
    try {
      const response = await (typeof PinAuth !== 'undefined'
        ? PinAuth.fetchWithPin('/api/diagnostics/reliability/reset', { method: 'POST' })
        : fetch('/api/diagnostics/reliability/reset', { method: 'POST' }));
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || '無法開始新的穩定性記錄，請稍後再試。');
      renderReliabilityEvidence(data.evidence);
      AppShared.showToast('已開始新一場直播穩定性記錄；不會變更歌曲、歌詞或設定。', 'success');
    } catch (error) {
      AppShared.showToast(error.message || '無法開始新的穩定性記錄，請稍後再試。', 'error');
    } finally {
      reliabilityResetBtn.disabled = false;
      reliabilityResetBtn.textContent = original;
    }
  }

  // 完整的翻譯鍵，不要拼字串，鍵掃描才找得到。
  const EXPORT_FAILURE_KEYS = {
    Connection: 'diagnostics.exportConnection',
    Access: 'diagnostics.exportAccess',
    Server: 'diagnostics.exportServer',
    Incomplete: 'diagnostics.exportIncomplete',
    Download: 'diagnostics.exportDownload',
  };

  async function exportDiagnosticBundle() {
    if (button.disabled) return;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = t('diagnostics.exportWorking');
    let phase = 'Connection';
    let url = null;
    let link = null;
    let requested = false;
    try {
      const response = await (typeof PinAuth !== 'undefined'
        ? PinAuth.fetchWithPin('/api/diagnostics/export', { cache: 'no-store' })
        : fetch('/api/diagnostics/export', { cache: 'no-store' }));
      if (!response.ok) {
        phase = response.status === 401 || response.status === 403 ? 'Access' : 'Server';
        throw new Error('diagnostic export rejected');
      }
      phase = 'Incomplete';
      const blob = await response.blob();
      const declaredSize = response.headers.get('content-length');
      const encoding = (response.headers.get('content-encoding') || '').toLowerCase();
      if (blob.size < 22 || (declaredSize && /^\d+$/.test(declaredSize)
          && (!encoding || encoding === 'identity') && Number(declaredSize) !== blob.size)) {
        throw new Error('incomplete diagnostic export');
      }
      // 只確認原本有內容的 ZIP 檔頭，不在前端解壓或檢查日誌內容。
      const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
      if (head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) {
        throw new Error('unexpected diagnostic export format');
      }

      phase = 'Download';
      url = URL.createObjectURL(blob);
      link = document.createElement('a');
      link.href = url;
      link.download = filenameFromDisposition(response.headers.get('content-disposition'));
      document.body.appendChild(link);
      link.click();
      requested = true;
      AppShared.showToast(t('diagnostics.exportRequested'), 'success');
    } catch (_) {
      // 只記階段，不顯示代理頁面、回覆內容、例外或任何本機路徑。
      console.warn('[Diagnostics] DIAGNOSTIC_EXPORT_' + phase.toUpperCase());
      AppShared.showToast(t(EXPORT_FAILURE_KEYS[phase]), 'warning');
    } finally {
      link?.remove();
      if (url && requested) setTimeout(() => URL.revokeObjectURL(url), 1000);
      else if (url) URL.revokeObjectURL(url);
      button.disabled = false;
      button.textContent = original;
    }
  }

  button.addEventListener('click', exportDiagnosticBundle);
  reliabilityResetBtn?.addEventListener('click', resetReliabilityEvidence);
  if (typeof SocketClient !== 'undefined') {
    SocketClient.on('client:counts', (counts = {}) => renderReliabilityEvidence(counts.runtimeEvidence));
  }
  window.addEventListener('i18n:change', () => {
    if (lastEvidence) renderReliabilityEvidence(lastEvidence);
  });
})();
