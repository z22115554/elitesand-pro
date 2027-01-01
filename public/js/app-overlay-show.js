/**
 * 面板「觀眾演出」設定：點歌明信片與揪團感謝的開關、秒數、位置與試播。
 * 設定以伺服器為準（overlay-show-settings.json），這裡不存 localStorage（鐵則 4）。
 */
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const card = el('overlay-show-card');
  if (!card || typeof SocketClient === 'undefined') return;
  const outputSelect = el('overlay-show-output');
  const sourceUrl = el('overlay-show-source-url');
  let savedOutput = 'lyrics';
  let confirmedRaidEnabled = null;

  const fields = {
    raidEnabled: el('overlay-show-raid-enabled'),
    raidMin: el('overlay-show-raid-min'),
    raidSeconds: el('overlay-show-raid-seconds'),
    raidStyle: el('overlay-show-raid-style'),
    raidMode: el('overlay-show-raid-mode'),
    postcardSeconds: el('overlay-show-postcard-seconds'),
    postcardStyle: el('overlay-show-postcard-style'),
    raidAnchor: el('overlay-show-raid-anchor'),
    postcardAnchor: el('overlay-show-postcard-anchor'),
  };

  function toast(message, type) {
    if (window.AppShared && typeof window.AppShared.showToast === 'function') window.AppShared.showToast(message, type);
  }

  function render(settings) {
    if (!settings) return;
    savedOutput = settings.output === 'standalone' ? 'standalone' : 'lyrics';
    if (outputSelect) outputSelect.value = savedOutput;
    if (fields.raidEnabled) {
      const enabled = settings.raid?.enabled;
      confirmedRaidEnabled = typeof enabled === 'boolean' ? enabled : null;
      fields.raidEnabled.checked = !!enabled;
    }
    if (fields.raidMin && document.activeElement !== fields.raidMin) fields.raidMin.value = settings.raid?.minViewers ?? 1;
    if (fields.raidSeconds && document.activeElement !== fields.raidSeconds) fields.raidSeconds.value = settings.raid?.durationSec ?? 7;
    if (fields.postcardSeconds && document.activeElement !== fields.postcardSeconds) fields.postcardSeconds.value = settings.postcard?.durationSec ?? 10;
    if (fields.postcardStyle) fields.postcardStyle.value = settings.postcard?.style || 'paper';
    if (fields.raidStyle) fields.raidStyle.value = settings.raid?.style || 'gold';
    if (fields.raidAnchor) fields.raidAnchor.value = settings.raid?.anchor || 'top-right';
    if (fields.raidMode) fields.raidMode.value = settings.raid?.mode === 'show' ? 'show' : 'card';
    syncRaidMode();
    if (fields.postcardAnchor) fields.postcardAnchor.value = settings.postcard?.anchor || 'top-right';
  }

  /** 全畫面演出不吃小卡的外觀、位置、秒數：選了就把那三欄收起來，免得以為調了有用。 */
  function syncRaidMode() {
    const show = fields.raidMode && fields.raidMode.value === 'show';
    document.querySelectorAll('[data-raid-card-only]').forEach((node) => { node.hidden = !!show; });
    renderRaidSummary();
  }

  /** 卡片上只留開關、試播、「揪團設定」，現在的設定用一行字帶過（設定本身在「演出與門檻」的揪團分頁）。 */
  function renderRaidSummary() {
    const out = el('overlay-show-raid-summary');
    if (!out || !fields.raidMode) return;
    const pick = (select) => (select && select.selectedOptions[0] ? select.selectedOptions[0].textContent.trim() : '');
    const vars = { mode: pick(fields.raidMode), style: pick(fields.raidStyle), anchor: pick(fields.raidAnchor), sec: fields.raidSeconds?.value || '', min: fields.raidMin?.value || 1 };
    out.textContent = t(fields.raidMode.value === 'show' ? 'overlayShow.raidSummaryShow' : 'overlayShow.raidSummaryCard', vars);
  }

  function save(patch) {
    const disablingConfirmedRaid = patch.raid?.enabled === false && confirmedRaidEnabled === true;
    let sending = true;
    SocketClient.sendWithCallback('overlay-show:settings:update', patch, (result, transport) => {
      if (!result?.ok) {
        // Only the local, synchronous not-sent reply can restore the confirmed switch.
        if (sending && transport?.code === 'DISCONNECTED' && disablingConfirmedRaid
            && confirmedRaidEnabled === true && fields.raidEnabled?.checked === false) {
          fields.raidEnabled.checked = true;
        }
        if (outputSelect && patch.output) outputSelect.value = savedOutput;
        toast(t('overlayShow.saveFailed'), 'error');
        return;
      }
      render(result.settings); // 伺服器夾過範圍後的值才是真值
    });
    sending = false;
  }

  function load() {
    SocketClient.sendWithCallback('overlay-show:settings:get', {}, (result) => {
      if (result?.ok) render(result.settings);
    });
  }

  // Send only the edited field. A focused input can still contain a local draft
  // while another panel has already saved a different setting on the server.
  const fieldBindings = [
    ['raidEnabled', 'raid', 'enabled', (field) => field.checked],
    ['raidMin', 'raid', 'minViewers', (field) => Number(field.value)],
    ['raidSeconds', 'raid', 'durationSec', (field) => Number(field.value)],
    ['raidStyle', 'raid', 'style'],
    ['raidMode', 'raid', 'mode'],
    ['raidAnchor', 'raid', 'anchor'],
    ['postcardSeconds', 'postcard', 'durationSec', (field) => Number(field.value)],
    ['postcardStyle', 'postcard', 'style'],
    ['postcardAnchor', 'postcard', 'anchor'],
  ];
  fieldBindings.forEach(([id, group, key, getValue = (field) => field.value]) => {
    const field = fields[id];
    field?.addEventListener('change', () => save({ [group]: { [key]: getValue(field) } }));
  });
  outputSelect?.addEventListener('change', () => save({ output: outputSelect.value }));
  fields.raidMode?.addEventListener('change', syncRaidMode);

  function refreshSourceUrl() {
    if (sourceUrl) sourceUrl.value = AccessAuth.sourceUrl('/audience-overlay');
  }
  el('overlay-show-copy-source')?.addEventListener('click', async () => {
    const url = sourceUrl.value;
    try {
      await navigator.clipboard.writeText(url);
    } catch (_) {
      sourceUrl.select();
      if (!document.execCommand('copy')) {
        toast(t('overlayShow.copyFailed'), 'warning');
        return;
      }
    }
    toast(t('common.copied'), 'success');
  });
  window.addEventListener('access:source-token', refreshSourceUrl);
  refreshSourceUrl();

  async function test(kind) {
    const title = t(kind === 'postcard' ? 'overlayShow.postcardTitle' : 'overlayShow.raidTitle');
    if (!await window.AppShared.confirmBroadcast(title)) return;
    SocketClient.sendWithCallback('overlay-show:test', { kind }, (result) => {
      if (result?.ok) toast(t(result.queued === true ? 'alertShow.obsTestQueued' : 'alertShow.obsTestSent'), 'info');
      else toast(t(result?.code === 'OVERLAY_TEST_HIDDEN' ? 'overlayShow.testHidden' : 'overlayShow.testFailed'), 'error');
    });
  }
  el('overlay-show-test-postcard')?.addEventListener('click', () => test('postcard'));
  el('overlay-show-test-raid')?.addEventListener('click', () => test('raid'));
  el('overlay-show-skip')?.addEventListener('click', () => SocketClient.sendWithCallback('overlay-show:skip', {}, () => {}));

  SocketClient.on('overlay-show:settings', render);
  SocketClient.on('overlay-show:settings-not-persisted', () => {
    toast(t('overlayShow.settingsNotPersisted'), 'warning');
  });
  window.addEventListener('i18n:change', renderRaidSummary);
  SocketClient.on('connection-change', (connected) => { if (connected) load(); });
  if (SocketClient.connected()) load();
})();
