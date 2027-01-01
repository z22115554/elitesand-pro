/**
 * 斗內演出（面板）：卡片上的開關、「演出與門檻」的斗內分頁（分級門檻、試播、手動斗內、NekoLive 連結）。
 * 設定以伺服器為準（overlay-show 設定的 donations 區塊），這裡只送部分更新、收到廣播再重畫。
 * NekoLive 的 token 永遠留在伺服器，面板只看得到「有沒有連結、帳號名稱、最近一次錯誤」。
 */
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const pane = el('alert-show-donation');
  if (!pane || typeof SocketClient === 'undefined') return;

  const STEPS = ['d2', 'd3', 'd4'];
  const ui = {
    cardEnabled: el('donation-show-enabled'),
    enabled: el('donation-show-enabled-modal'),
    showMessage: el('donation-show-message'),
    hold: el('donation-show-hold'),
    min: el('donation-show-min'),
    steps: Object.fromEntries(STEPS.map((id) => [id, el(`donation-show-${id}`)])),
    nekoState: el('donation-neko-state'),
    nekoConnect: el('donation-neko-connect'),
    nekoDisconnect: el('donation-neko-disconnect'),
    nekoNote: el('donation-neko-note'),
    name: el('donation-manual-name'),
    amount: el('donation-manual-amount'),
    currency: el('donation-manual-currency'),
    message: el('donation-manual-message'),
    anonymous: el('donation-manual-anonymous'),
    send: el('donation-manual-send'),
    result: el('donation-manual-result'),
  };

  let donations = null;
  let neko = null;
  let nekoBusy = false;
  let nekoNotice = '';
  let nekoStatusRevision = 0;
  let nekoReadFailed = false;

  function tierName(tierId) {
    const n = Number(String(tierId || '').replace('d', '')) || 1;
    return t('donation.tierName', { n });
  }

  function render() {
    if (donations) {
      [ui.cardEnabled, ui.enabled].forEach((box) => { if (box) box.checked = !!donations.enabled; });
      if (ui.showMessage) ui.showMessage.checked = donations.showMessage !== false;
      // 正在輸入的欄位不要被廣播蓋掉
      if (ui.hold && document.activeElement !== ui.hold) ui.hold.value = donations.holdExtraSec ?? 0;
      if (ui.min && document.activeElement !== ui.min) ui.min.value = donations.minTwd;
      STEPS.forEach((id) => {
        const input = ui.steps[id];
        if (input && document.activeElement !== input) input.value = donations.steps?.[id] ?? '';
      });
      renderThemes();
    }
    renderNeko();
  }

  function renderNeko() {
    if (!ui.nekoState) return;
    const s = neko || { connected: false };
    let text = t('donation.nekoNotConnected');
    if (s.connected && s.needsReauth) text = t('donation.nekoNeedsReauth');
    else if (s.connected) text = s.account?.name ? t('donation.nekoConnected', { name: s.account.name }) : t('donation.nekoConnectedNoName');
    ui.nekoState.textContent = text;
    ui.nekoState.dataset.state = s.connected ? (s.needsReauth ? 'warn' : 'on') : 'off';
    ui.nekoConnect.hidden = !!s.connected && !s.needsReauth;
    ui.nekoDisconnect.hidden = !s.connected;
    ui.nekoConnect.disabled = nekoBusy;
    ui.nekoDisconnect.disabled = nekoBusy;
    if (nekoNotice) ui.nekoNote.textContent = t(nekoNotice);
    else if (s.connected && !s.needsReauth && !s.polling && donations && !donations.enabled) ui.nekoNote.textContent = t('donation.nekoPausedOff');
    else if (s.lastError) ui.nekoNote.textContent = t('donation.nekoError', { error: s.lastError });
    else if (!s.connected && s.savedLogin === 'unreadable') ui.nekoNote.textContent = t('donation.nekoSavedLoginUnreadable');
    else if (!nekoBusy) ui.nekoNote.textContent = '';
    globalThis.dispatchEvent?.(new Event('audience-source-change'));
  }

  function applySettings(settings) {
    if (!settings || !settings.donations) return;
    donations = settings.donations;
    render();
  }

  function send(partial, onSaved) {
    SocketClient.sendWithCallback('overlay-show:settings:update', { donations: partial }, (result, transportError) => {
      if (result?.ok && result.settings) {
        applySettings(result.settings);
        onSaved?.();
      } else {
        render();
        if (!transportError) window.AppShared?.showToast?.(t('overlayShow.saveFailed'), 'error');
      }
    });
  }

  function readSteps() {
    const steps = {};
    STEPS.forEach((id) => { steps[id] = Number(ui.steps[id]?.value) || 0; });
    return steps;
  }

  function resultText(result) {
    if (result?.credited && !result.ok) return t('audience.credited');
    if (result?.ok) return result.waiting ? t('donation.resultWaiting', { tier: tierName(result.tier) }) : t('donation.resultPlayed', { tier: tierName(result.tier) });
    switch (result?.reason) {
      case 'disabled': return t('donation.resultDisabled');
      case 'below-min': return t('donation.resultBelowMin');
      case 'no-amount': return t('donation.resultNoAmount');
      case 'queue-full': return t('alertShow.simQueueFull');
      default: return t('donation.resultFailed');
    }
  }

  // ─── 設定 ───
  [ui.cardEnabled, ui.enabled].forEach((box) => box?.addEventListener('change', () => send({ enabled: box.checked })));
  ui.showMessage?.addEventListener('change', () => send({ showMessage: ui.showMessage.checked }));
  ui.hold?.addEventListener('change', () => {
    const value = ui.hold.value;
    send({ holdExtraSec: Number(value) }, () => {
      if (ui.hold.value === value) ui.hold.value = donations.holdExtraSec;
    });
  });
  ui.min?.addEventListener('change', () => send({ minTwd: Number(ui.min.value) || 1, steps: readSteps() }));
  STEPS.forEach((id) => ui.steps[id]?.addEventListener('change', () => send({ steps: readSteps() })));

  // ─── 主題：照 /alert-show/catalog.json 的 donation 區塊長出來，新主題加進 catalog 就自動出現 ───
  // 伺服器記的是「取消勾選的主題」（themesOff），所以新主題預設是勾選的。勾一個＝固定，勾幾個＝隨機；至少留一個。
  const themeList = el('donation-show-themes');
  // 可以自訂標題的主題（伺服器 donation-tiers.js 的 TITLE_THEMES）；留空＝預設標題，也會用在借用這些主題的訂閱／贈訂／揪團演出
  const TITLE_THEMES = ['8', '9', '10'];
  const TITLE_MAX = 16;
  let themes = null; // [{ index, tier（試播用：有這主題畫面的最高一級）, name（catalog 的演出名，翻譯表沒有時備用） }]

  function loadThemes() {
    return fetch('/alert-show/catalog.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((catalog) => {
        const byIndex = new Map();
        const tiers = Array.isArray(catalog?.donation) ? catalog.donation : [];
        // 由低到高掃，同一主題留最高一級（試播演最華麗的那支）
        ['d1', 'd2', 'd3', 'd4'].forEach((tierId) => {
          const tier = tiers.find((item) => item && item.id === tierId);
          (tier?.variants || []).forEach((variant) => {
            if (Number.isInteger(variant.index)) byIndex.set(variant.index, { index: variant.index, tier: tierId, name: String(variant.name || '') });
          });
        });
        themes = byIndex.size
          ? [...byIndex.values()].sort((a, b) => a.index - b.index)
          : [0, 1, 2].map((index) => ({ index, tier: 'd4', name: '' })); // 還沒有斗內畫面（只有資料流分支）
        renderThemes();
      });
  }

  function label(key, fallback) {
    const text = t(key);
    return text && text !== key ? text : fallback;
  }

  let renderedThemes = null;
  let renderedThemeLocale;
  function renderThemes() {
    if (!themeList || !themes) return;
    const off = new Set(Array.isArray(donations?.themesOff) ? donations.themesOff : []);
    const active = document.activeElement;
    const locale = window.I18n?.current?.();
    // 同一份選項的設定推播只更新欄位。換掉正在輸入的 DOM 會使輸入法結束組字並觸發 change。
    if (renderedThemes === themes && renderedThemeLocale === locale) {
      themeList.querySelectorAll('input[data-donation-theme]').forEach((box) => {
        const checked = !off.has(Number(box.dataset.donationTheme));
        if (box.checked !== checked) box.checked = checked;
      });
      themeList.querySelectorAll('input[data-donation-title]').forEach((input) => {
        if (input === active) return;
        const title = String(donations?.themeTitles?.[input.dataset.donationTitle] || '');
        if (input.value !== title) input.value = title;
      });
      return;
    }
    const focused = active?.dataset?.focusKey || '';
    // 正在打字的標題欄不要被廣播蓋掉：保留打到一半的字與游標位置
    const typing = active?.dataset?.donationTitle != null && themeList.contains(active)
      ? { key: active.dataset.donationTitle, value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
    themeList.replaceChildren(...themes.map((theme) => {
      const item = document.createElement('li');
      item.className = 'alert-variant';
      const check = document.createElement('label');
      check.className = 'alert-variant-check';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.dataset.donationTheme = String(theme.index);
      box.dataset.focusKey = `theme-${theme.index}`;
      box.checked = !off.has(theme.index);
      const name = document.createElement('span');
      name.className = 'alert-variant-name';
      name.textContent = label(`donation.theme${theme.index}`, theme.name || t('donation.themeN', { n: theme.index + 1 }));
      check.append(box, name);
      const show = document.createElement('span');
      show.className = 'alert-variant-dur';
      show.textContent = label(`donation.v.${theme.tier}.${theme.index}`, theme.name);
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'btn btn-sm btn-ghost';
      preview.textContent = t('donation.test');
      preview.dataset.donationTest = theme.tier;
      preview.dataset.donationVariant = String(theme.index);
      preview.dataset.focusKey = `theme-test-${theme.index}`;
      preview.setAttribute('aria-label', `${t('donation.test')}：${name.textContent}`);
      item.append(check, show, preview);
      const key = String(theme.index);
      if (TITLE_THEMES.includes(key)) {
        item.classList.add('has-title');
        const row = document.createElement('div');
        row.className = 'donation-theme-title';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'input';
        input.id = `donation-theme-title-${key}`;
        input.maxLength = TITLE_MAX * 2;   // emoji 在輸入框算兩格；真正的上限（16 個字）由伺服器照字數算
        input.autocomplete = 'off';
        input.dataset.donationTitle = key;
        input.dataset.focusKey = `theme-title-${key}`;
        input.placeholder = label(`donation.defaultTitle.${key}`, '');
        input.value = typing && typing.key === key ? typing.value : String(donations?.themeTitles?.[key] || '');
        input.setAttribute('aria-describedby', 'donation-show-title-hint');
        const caption = document.createElement('label');
        caption.htmlFor = input.id;
        caption.textContent = t('donation.themeTitle');
        input.setAttribute('aria-label', `${t('donation.themeTitle')}：${name.textContent}`);
        row.append(caption, input);
        item.append(row);
      }
      return item;
    }));
    renderedThemes = themes;
    renderedThemeLocale = locale;
    if (focused) {
      const target = themeList.querySelector(`[data-focus-key="${focused}"]`);
      target?.focus();
      if (typing && target && typeof target.setSelectionRange === 'function') { try { target.setSelectionRange(typing.start, typing.end); } catch (_) { /* 不支援就算了 */ } }
    }
  }

  // 自訂標題：跟「最後一幕延長」一樣在 change（離開欄位或按 Enter）時存；存完以伺服器清過的值為準
  themeList?.addEventListener('change', (event) => {
    const input = event.target.closest('input[data-donation-title]');
    if (!input) return;
    const key = input.dataset.donationTitle;
    const value = input.value;
    send({ themeTitles: { [key]: value } }, () => {
      if (input.isConnected && input.value === value) input.value = donations?.themeTitles?.[key] || '';
      const fresh = themeList.querySelector(`input[data-donation-title="${key}"]`);
      if (fresh && fresh !== input && document.activeElement !== fresh) fresh.value = donations?.themeTitles?.[key] || '';
    });
  });
  themeList?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.repeat) return;
    if (event.target.closest('input[data-donation-title]')) event.target.blur();
  });
  themeList?.addEventListener('change', (event) => {
    const box = event.target.closest('input[data-donation-theme]');
    if (!box || !themes) return;
    const boxes = [...themeList.querySelectorAll('input[data-donation-theme]')];
    if (!boxes.some((item) => item.checked)) {
      box.checked = true;
      ui.result.textContent = t('donation.keepOneTheme');
      window.AppShared?.showToast?.(ui.result.textContent, 'warning');
      return;
    }
    send({ themesOff: boxes.filter((item) => !item.checked).map((item) => Number(item.dataset.donationTheme)) });
  });
  window.addEventListener('i18n:change', renderThemes);
  loadThemes();

  // ─── 試播：不看開關，馬上演；金額用該級門檻 ───
  pane.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-donation-test]');
    if (!button) return;
    const variant = button.dataset.donationVariant;
    const title = variant == null ? tierName(button.dataset.donationTest)
      : button.closest('.alert-variant').querySelector('.alert-variant-name').textContent;
    if (!await window.AppShared.confirmBroadcast(t('donation.tab') + ' · ' + title)) return;
    SocketClient.sendWithCallback('overlay-show:test', {
      kind: 'donation',
      tier: button.dataset.donationTest,
      ...(variant == null ? {} : { variant: Number(variant) }), // 主題列的試播指定主題；分級的試播照勾選隨機
      name: t('alertShow.sampleName'),
      message: t('donation.sampleMessage'),
    }, (result) => {
      ui.result.textContent = result?.ok
        ? t(result.queued === true ? 'alertShow.obsTestQueued' : 'alertShow.obsTestSent')
        : t(result?.code === 'OVERLAY_TEST_HIDDEN' ? 'overlayShow.testHidden' : 'overlayShow.testFailed');
      window.AppShared?.showToast?.(ui.result.textContent, result?.ok ? 'info' : 'error');
    });
  });

  // ─── 手動斗內 ───
  ui.send?.addEventListener('click', () => {
    const amount = Number(ui.amount.value);
    if (!(amount > 0)) { ui.result.textContent = t('donation.resultNoAmount'); ui.amount.focus(); return; }
    ui.send.disabled = true;
    SocketClient.sendWithCallback('overlay-show:donate', {
      name: ui.name.value.trim(),
      amount,
      currency: ui.currency.value,
      message: ui.message.value.trim(),
      anonymous: ui.anonymous.checked,
    }, (result) => {
      ui.send.disabled = false;
      ui.result.textContent = resultText(result);
      if (result?.ok || result?.credited) { ui.amount.value = ''; ui.message.value = ''; }
    });
  });

  // ─── NekoLive ───
  async function api(path, method = 'GET') {
    const response = await PinAuth.fetchWithPin(path, { method, headers: { 'Content-Type': 'application/json' } });
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok) throw Object.assign(new Error('NekoLive action not confirmed'), { status: response.status, code: data?.code });
    return data;
  }

  function adoptNekoStatus(status) {
    if (typeof status?.connected !== 'boolean') return false;
    neko = status;
    nekoReadFailed = false;
    nekoStatusRevision++;
    if ((nekoNotice === 'donation.nekoWaiting' || nekoNotice === 'donation.nekoConnectUnconfirmed')
      && status.connected && !status.needsReauth) nekoNotice = '';
    if (nekoNotice === 'donation.nekoDisconnectUnconfirmed' && !status.connected) nekoNotice = '';
    return true;
  }

  async function loadNeko() {
    const revision = nekoStatusRevision;
    try {
      const status = await api('/api/nekolive/status');
      if (!nekoBusy && revision === nekoStatusRevision) adoptNekoStatus(status);
    } catch (_) { if (!nekoBusy && revision === nekoStatusRevision) nekoReadFailed = true; }
    renderNeko();
  }

  function nekoErrorIsDenied(error) { return error?.status === 401 || error?.status === 403; }

  ui.nekoConnect?.addEventListener('click', async () => {
    if (nekoBusy) return;
    nekoBusy = true;
    const revision = ++nekoStatusRevision;
    nekoNotice = '';
    renderNeko();
    try {
      const result = await api('/api/nekolive/authorize', 'POST');
      if (typeof result?.url !== 'string' || !result.url.trim()) throw new Error();
      // 桌面版會交給系統瀏覽器開（electron/shell.js 只放行 NekoLive 授權頁）；瀏覽器版開新分頁
      if (revision !== nekoStatusRevision && neko?.connected && !neko.needsReauth) return;
      window.open(result.url, '_blank', 'noopener');
      nekoNotice = 'donation.nekoWaiting';
    } catch (error) {
      nekoNotice = nekoErrorIsDenied(error) ? 'donation.nekoActionDenied'
        : error?.code === 'port_not_registered' ? 'donation.nekoPortNotRegistered' : 'donation.nekoConnectUnconfirmed';
      if (nekoNotice === 'donation.nekoConnectUnconfirmed') console.warn('[NekoLive] NEKOLIVE_CONNECT_UNCONFIRMED');
    } finally {
      nekoBusy = false;
      renderNeko();
    }
  });

  ui.nekoDisconnect?.addEventListener('click', async () => {
    if (nekoBusy) return;
    nekoBusy = true;
    nekoStatusRevision++;
    const revision = nekoStatusRevision;
    nekoNotice = '';
    renderNeko();
    try {
      const status = await api('/api/nekolive/disconnect', 'POST');
      if (status?.connected !== false) throw new Error();
      if (revision === nekoStatusRevision) adoptNekoStatus(status);
    } catch (error) {
      // A newer push can already confirm the disconnect even if its HTTP reply was lost.
      if (revision === nekoStatusRevision || neko?.connected !== false) {
        nekoNotice = nekoErrorIsDenied(error) ? 'donation.nekoActionDenied' : 'donation.nekoDisconnectUnconfirmed';
        if (nekoNotice === 'donation.nekoDisconnectUnconfirmed') console.warn('[NekoLive] NEKOLIVE_DISCONNECT_UNCONFIRMED');
      }
    } finally {
      nekoBusy = false;
      renderNeko();
    }
  });

  SocketClient.on('nekolive:status', (status) => {
    if (adoptNekoStatus(status)) renderNeko();
  });
  SocketClient.on('overlay-show:settings', applySettings);
  SocketClient.on('connection-change', (connected) => { if (connected) { loadSettings(); loadNeko(); } });
  window.addEventListener('i18n:change', () => {
    ui.result.textContent = '';
    render();
  });

  function loadSettings() {
    SocketClient.sendWithCallback('overlay-show:settings:get', {}, (result) => { if (result?.ok) applySettings(result.settings); });
  }

  window.DonationShowPanel = {
    render: () => { render(); loadNeko(); },
    source: {
      status: () => ({
        loaded: !!neko, readFailed: nekoReadFailed, busy: nekoBusy,
        connected: !!neko?.connected, name: neko?.account?.name || '',
        needsReauth: !!neko?.needsReauth, polling: !!neko?.polling,
        lastPollAt: neko?.lastPollAt, hasError: !!neko?.lastError,
        waiting: nekoNotice === 'donation.nekoWaiting', note: ui.nekoNote?.textContent || '',
      }),
      connect: () => ui.nekoConnect?.click(),
      disconnect: () => ui.nekoDisconnect?.click(),
      refresh: loadNeko,
    },
  };
  if (SocketClient.connected()) loadSettings();
  loadNeko();
})();
