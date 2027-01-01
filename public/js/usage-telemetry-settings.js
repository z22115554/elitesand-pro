(function () {
  'use strict';

  // 只有面板自己知道有沒有發生的功能（雙路音訊、練唱、快捷模板）：
  // 用到時告訴伺服器一個名字，收不收、記不記由伺服器的白名單與統計開關決定。
  // 同一天同一個名字只送一次；沒連上就不送（不跳「操作沒有送出」的提示）。
  const reportedFeatures = new Set();
  function send(data) {
    try {
      if (typeof SocketClient === 'undefined') return false;
      if (typeof SocketClient.connected === 'function' && !SocketClient.connected()) return false;
      return SocketClient.send('usage:report', data);
    } catch (_) { return false; }
  }
  // 事故與舞台只記「當天有沒有」，同一天同一項只送一次
  function once(kind, name) {
    const key = new Date().toISOString().slice(0, 10) + ':' + kind + ':' + name;
    if (!reportedFeatures.has(key) && send({ [kind]: name })) reportedFeatures.add(key);
  }
  window.UsageFeatures = Object.freeze({
    // 開啟 Live Stage、啟動混音的成敗；code 是固定代碼，不可帶錯誤訊息
    outcome(family, ok, code) { send(ok ? { family, ok: true } : { family, ok: false, code: String(code || 'other') }); },
    incident(name) { once('incident', name); },
    // Only built-in venue IDs are part of desktop reporting.
    scene(id) {
      if (typeof id === 'string' && id !== 'custom' && !id.startsWith('local-')) once('scene', id);
    },
    report(name) {
      try {
        const key = new Date().toISOString().slice(0, 10) + ':' + name;
        if (reportedFeatures.has(key) || typeof SocketClient === 'undefined') return;
        if (typeof SocketClient.connected === 'function' && !SocketClient.connected()) return;
        if (SocketClient.send('usage:feature', { name })) reportedFeatures.add(key);
      } catch (_) { /* 統計不影響面板操作 */ }
    },
  });

  const card = document.getElementById('usage-telemetry-card');
  const toggle = document.getElementById('usage-telemetry-enabled');
  const status = document.getElementById('usage-telemetry-status');
  if (!card || !toggle || !status) return;

  const t = (key) => (window.I18n ? window.I18n.t(key) : key);
  let state = null;

  function render(key) {
    status.textContent = t(key || (toggle.checked ? 'system.usageEnabled' : 'system.usageDisabled'));
  }

  async function load() {
    toggle.disabled = true;
    try {
      const response = await fetch('/api/usage/settings', { cache: 'no-store' });
      const data = await response.json();
      state = data;
      toggle.checked = !!data.enabled;
      toggle.disabled = !data.available;
      render(data.available ? null : 'system.usageUnavailable');
    } catch (_) {
      toggle.disabled = true;
      render('system.usageUnavailable');
    }
  }

  toggle.addEventListener('change', async () => {
    const previous = state ? !!state.enabled : !toggle.checked;
    toggle.disabled = true;
    render('system.usageSaving');
    try {
      const response = await PinAuth.fetchWithPin('/api/usage/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: toggle.checked }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || !data.ok) throw new Error('save failed');
      state = data.settings;
      toggle.checked = !!state.enabled;
      render();
    } catch (_) {
      toggle.checked = previous;
      render('system.usageSaveFailed');
    } finally {
      toggle.disabled = !(state && state.available);
    }
  });

  window.addEventListener('i18n:change', () => {
    if (toggle.disabled && (!state || !state.available)) render('system.usageUnavailable');
    else render();
  });

  load();
})();
