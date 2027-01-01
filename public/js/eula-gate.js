/**
 * EULA 首次同意閘門（僅桌面控制面板載入）
 *
 * - 伺服器 /api/eula 回報 required=true 才顯示（首次啟動或條款版本變更）
 * - 必須捲動到條款最底部才能勾選同意，勾選後才能按「同意並開始使用」
 * - 同意紀錄由伺服器寫入 data 目錄（伺服器為真實來源，不用 localStorage）
 * - /display、/setlist、/controller 不載入本檔，OBS 來源完全不受影響
 */
(() => {
  'use strict';
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);

  // 首次啟動的順序：條款必須先被處理完，其他歡迎類 UI 才能出場（新手導覽會等這個）。
  // 在此同步建立，載入順序在本檔之後的腳本一定讀得到；查詢失敗或不需同意都算「已解決」
  // （閘門本身在那些情況也不擋面板，不能讓導覽因此永遠等下去）。
  let markCleared;
  const whenCleared = new Promise((resolve) => { markCleared = resolve; });
  const gateApi = {
    whenCleared,
    cleared: false,
    clear() { if (!gateApi.cleared) { gateApi.cleared = true; markCleared(); } },
  };
  window.EulaGate = gateApi;

  const STYLE = `
    .eula-gate {
      /* 必須壓過畫面上所有東西，含新手導覽（onboarding-tour.css 最高 20006）。
         原本 12000 反而在導覽之下：首次啟動時導覽蓋在條款上、按鈕還按得下去，
         等於同意閘門形同虛設（使用者回報，實測命中測試確認）。 */
      position: fixed; inset: 0; z-index: 30000;
      display: flex; align-items: center; justify-content: center;
      padding: 24px;
      background: rgba(0, 0, 0, 0.62);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
    }
    .eula-gate__card {
      display: flex; flex-direction: column;
      width: min(720px, 100%); height: min(82vh, 760px);
      background: var(--bg-base, #121317);
      border: 1px solid var(--border-strong, rgba(255,255,255,0.18));
      border-radius: var(--r-lg, 14px);
      box-shadow: var(--shadow-lg, 0 24px 70px rgba(0,0,0,0.45));
      overflow: hidden;
    }
    .eula-gate__head { padding: 20px 24px 14px; border-bottom: 1px solid var(--border, rgba(255,255,255,0.12)); }
    .eula-gate__title { margin: 0; font-size: 16px; font-weight: 700; color: var(--text, #f2f3f5); }
    .eula-gate__sub { margin: 6px 0 0; font-size: 12.5px; color: var(--text-dim, rgba(255,255,255,0.62)); }
    .eula-gate__text {
      flex: 1; min-height: 0; overflow-y: auto;
      margin: 0; padding: 18px 24px;
      font-family: var(--font-sans, sans-serif);
      font-size: 12.5px; line-height: 1.75;
      white-space: pre-wrap; word-break: break-word;
      color: var(--text-dim, rgba(255,255,255,0.62));
      background: var(--bg-surface, rgba(255,255,255,0.05));
    }
    .eula-gate__foot { padding: 14px 24px 18px; border-top: 1px solid var(--border, rgba(255,255,255,0.12)); }
    .eula-gate__check {
      display: flex; align-items: flex-start; gap: 9px;
      font-size: 13px; color: var(--text, #f2f3f5); cursor: pointer;
    }
    .eula-gate__check input { margin-top: 2px; accent-color: var(--accent, #7c6cff); }
    .eula-gate__check input:disabled { cursor: not-allowed; }
    .eula-gate--locked .eula-gate__check { color: var(--text-faint, rgba(255,255,255,0.38)); cursor: not-allowed; }
    .eula-gate__hint { margin: 8px 0 0; font-size: 12px; color: var(--text-faint, rgba(255,255,255,0.38)); }
    .eula-gate__hint--error { color: var(--danger, #fb7185); }
    .eula-gate__actions { display: flex; justify-content: flex-end; margin-top: 12px; }
    .eula-gate__accept {
      padding: 8px 20px; border: none; border-radius: var(--r-sm, 6px);
      font: inherit; font-size: 13px; font-weight: 700;
      background: var(--accent, #7c6cff); color: var(--accent-text, #fff);
      cursor: pointer; transition: background 0.15s ease, opacity 0.15s ease;
    }
    .eula-gate__accept:hover:not(:disabled) { background: var(--accent-hover, #9d8bff); }
    .eula-gate__accept:disabled {
      background: var(--bg-raised, #2c2c28);
      color: var(--text-dim, #737068);
      border: 1px solid var(--border-strong, #c8c4b8);
      opacity: 0.85;
      cursor: not-allowed;
    }
  `;

  function show(status) {
    const previousFocus = document.activeElement;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.className = 'eula-gate eula-gate--locked';
    overlay.innerHTML = `
      <div class="eula-gate__card" role="dialog" aria-modal="true" aria-labelledby="eulaGateTitle" tabindex="-1">
        <div class="eula-gate__head">
          <h2 class="eula-gate__title" id="eulaGateTitle"></h2>
          <p class="eula-gate__sub"></p>
        </div>
        <pre class="eula-gate__text" tabindex="0"></pre>
        <div class="eula-gate__foot">
          <label class="eula-gate__check">
            <input type="checkbox" disabled>
            <span></span>
          </label>
          <p class="eula-gate__hint"></p>
          <div class="eula-gate__actions">
            <button type="button" class="eula-gate__accept" disabled></button>
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('.eula-gate__text').textContent = status.text;
    document.body.appendChild(overlay);

    const textBox = overlay.querySelector('.eula-gate__text');
    const checkbox = overlay.querySelector('input[type="checkbox"]');
    const hint = overlay.querySelector('.eula-gate__hint');
    const acceptBtn = overlay.querySelector('.eula-gate__accept');
    const focusable = () => [...overlay.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.closest('[hidden]') && element.getClientRects().length);
    const trapFocus = (event) => {
      if (event.key !== 'Tab') return;
      // EULA 是阻擋式閘門；不要讓背景 modal 的共用焦點管理接到這次 Tab。
      event.stopImmediatePropagation();
      const targets = focusable();
      if (!targets.length) {
        event.preventDefault();
        textBox.focus();
        return;
      }
      const first = targets[0];
      const last = targets[targets.length - 1];
      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', trapFocus, true);
    requestAnimationFrame(() => textBox.focus());
    let hasScrolled = false;
    const renderLocale = () => {
      overlay.querySelector('.eula-gate__title').textContent = t('eula.title');
      overlay.querySelector('.eula-gate__sub').textContent = t('eula.subtitle', { version: status.version });
      overlay.querySelector('.eula-gate__check span').textContent = t('eula.agree');
      hint.textContent = t(hasScrolled ? 'eula.scrolledHint' : 'eula.scrollHint');
      acceptBtn.textContent = t('eula.accept');
    };
    renderLocale();
    window.addEventListener('i18n:change', renderLocale);

    const atBottom = () => textBox.scrollTop + textBox.clientHeight >= textBox.scrollHeight - 16;
    const unlockIfScrolled = () => {
      if (checkbox.disabled && atBottom()) {
        hasScrolled = true;
        checkbox.disabled = false;
        overlay.classList.remove('eula-gate--locked');
        hint.textContent = t('eula.scrolledHint');
      }
    };
    textBox.addEventListener('scroll', unlockIfScrolled, { passive: true });
    window.addEventListener('resize', unlockIfScrolled);
    unlockIfScrolled(); // 極端情況：視窗夠高、內容不需捲動

    checkbox.addEventListener('change', () => { acceptBtn.disabled = !checkbox.checked; });

    acceptBtn.addEventListener('click', async () => {
      acceptBtn.disabled = true;
      try {
        // /api/eula/accept 掛了 requireControlAccess（擋掉未配對的區網裝置代替使用者同意）。
        // 本機面板是 loopback、一定放行；但條款改版後，已配對的手機／平板也要能同意，
        // 那條路徑需要 AccessAuth 的 X-Elitesand-Controller —— 鐵則 16，一律走 fetchWithPin。
        const request = typeof PinAuth !== 'undefined'
          ? PinAuth.fetchWithPin('/api/eula/accept', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: status.version }),
          })
          : fetch('/api/eula/accept', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: status.version }),
          });
        const res = await request;
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error((body && body.error) || `HTTP ${res.status}`);
        }
        window.removeEventListener('resize', unlockIfScrolled);
        window.removeEventListener('i18n:change', renderLocale);
        document.removeEventListener('keydown', trapFocus, true);
        overlay.remove();
        style.remove();
        gateApi.clear();
        if (previousFocus && document.contains(previousFocus)) requestAnimationFrame(() => previousFocus.focus());
      } catch (err) {
        acceptBtn.disabled = false;
        hint.textContent = t('eula.saveFailed', { message: err.message });
        hint.classList.add('eula-gate__hint--error');
      }
    });
  }

  async function init() {
    let status;
    try {
      const res = await fetch('/api/eula');
      if (!res.ok) { gateApi.clear(); return; }
      status = await res.json();
    } catch {
      gateApi.clear();
      return; // 查詢失敗不鎖面板；下次載入會再檢查
    }
    if (!status || !status.required || !status.text || !status.version) { gateApi.clear(); return; }
    show(status);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
