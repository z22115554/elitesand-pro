// SPDX-License-Identifier: MPL-2.0
(function () {
  'use strict';
  const desktop = window.ElitesandShell;
  const button = document.getElementById('live-safety-control');
  const fallback = Object.freeze({ locked: true, unavailable: true });
  const label = button?.querySelector('[data-i18n]');
  const t = (key) => window.I18n.t(key);

  async function read() {
    if (!desktop?.liveSafetyStatus) return { locked: false };
    try { return (await desktop.liveSafetyStatus()) || fallback; }
    catch (_) { return fallback; }
  }

  function show(status) {
    const key = status.locked ? 'liveSafety.locked' : 'liveSafety.enable';
    label.dataset.i18n = key;
    label.textContent = t(key);
    button.setAttribute('aria-pressed', String(status.locked));
  }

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
  window.AppLiveSafety = Object.freeze({ read, showRecovery });
  if (!desktop?.liveSafetyStatus || !label) return;
  button.hidden = false;
  button.dataset.newFeature = 'live-safety';
  const preflightButton = document.getElementById('live-preflight-open');
  const preflight = document.getElementById('live-preflight');
  if (preflightButton && preflight?.showModal) {
    preflightButton.hidden = false;
    preflightButton.dataset.newFeature = 'live-preflight';
    preflightButton.dataset.newPlacement = 'after';
    preflightButton.addEventListener('click', () => preflight.showModal());
  }
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { show((await desktop.manageLiveSafety()) || fallback); }
    catch (_) { show(fallback); }
    finally { button.disabled = false; }
  });

  async function refresh() {
    if (!button.disabled && !document.hidden) show(await read());
    setTimeout(refresh, 2500);
  }
  void refresh();
})();
