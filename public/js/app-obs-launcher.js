/**
 * OBS 啟動頁（🔬 原型）：「拖到 OBS 直接建立來源」＋來源不綁 port。
 *
 * 兩種拖法，依執行環境自動選：
 * - 桌面版（ElitesandShell 存在）：dragstart 先 preventDefault，再請主程序用 startDrag 拖出
 *   data/obs-sources/*.html 實體檔。OBS 收到 .html 檔會建「本機檔案」瀏覽器來源，那個檔
 *   自己會去找主程式在哪個 port（server/services/obs-launcher.js）。
 * - 一般瀏覽器開面板：拖不了檔案，退回拖 URL（text/uri-list），OBS 會建 URL 瀏覽器來源，
 *   port 綁死在網址裡——跟現在複製網址的做法等價，只是少貼一次。
 *
 * 檔案路徑由 /api/obs-launcher 提供，只拿來顯示與複製；拖曳時 renderer 不指定路徑，
 * 主程序只認 lyrics / setlist / lyrics-back 三個 kind。
 *
 * 文字PV 後景（lyrics-back，/display?layer=back）：OBS 建來源時的名稱就是提醒「放在角色下面」。
 * - 拖檔：OBS 用檔名（含 .html）當來源名稱 → 伺服器依語言各產一個檔名就是提醒文字的檔案，主程序依面板語言挑。
 * - 拖 URL：OBS 用網址的 layer-name 參數當來源名稱（沒有就用主機名稱 127.0.0.1），建好後會把這個參數從網址拿掉。
 */
(function () {
  'use strict';
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const root = document.getElementById('obs-launcher');
  if (!root) return;

  const shell = window.ElitesandShell;
  const canDragFile = !!(shell && typeof shell.startObsLauncherDrag === 'function');
  const hint = document.getElementById('obs-launcher-mode-hint');
  let paths = null;

  function toast(message, type) {
    if (typeof ErrorHandler !== 'undefined' && ErrorHandler.showToast) ErrorHandler.showToast(message, type || 'info');
  }

  if (canDragFile && typeof shell.onObsLauncherDragFailed === 'function') {
    const stop = shell.onObsLauncherDragFailed((code) => {
      const key = code === 'OBS_LAUNCHER_FILE_UNAVAILABLE' ? 'system.obsLauncherFileUnavailable'
        : code === 'OBS_LAUNCHER_DRAG_FAILED' ? 'system.obsLauncherDragFailed' : '';
      if (key) toast(t(key), 'warning');
    });
    window.addEventListener('beforeunload', () => stop?.(), { once: true });
  }

  const BACK_LOCALES = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];
  function panelLocale() {
    const current = window.I18n && typeof window.I18n.current === 'function' ? window.I18n.current() : 'zh-TW';
    return BACK_LOCALES.includes(current) ? current : 'zh-TW';
  }
  // 拖 URL 時 OBS 用來命名來源的文字（跟檔名同一套，伺服器回的 backNames）
  function backSourceName() {
    const names = paths && paths.backNames;
    return (names && (names[panelLocale()] || names['zh-TW'])) || t('system.obsLauncherBackSourceName');
  }

  function targetUrl(kind, { forDrag = false } = {}) {
    // 跟 app-style-sync.js 的 buildObsUrl 同一條規則：非 loopback 才需要 Source Token。
    const url = new URL(kind === 'setlist' ? '/setlist' : '/display', window.location.origin);
    if (kind === 'lyrics-back') url.searchParams.set('layer', 'back');
    if (typeof AccessAuth !== 'undefined' && AccessAuth.sourceToken()) url.searchParams.set('source', AccessAuth.sourceToken());
    if (kind === 'lyrics-back' && forDrag) url.searchParams.set('layer-name', backSourceName());
    return url.toString();
  }
  window.ObsLauncherUrls = {
    backUrl: () => targetUrl('lyrics-back'), backSourceName,
    localFile: (kind) => (kind === 'lyrics' || kind === 'setlist') ? paths?.files?.[kind] : undefined,
  };

  // 「OBS 來源網址」清單裡的歌詞後景網址（不在拖放區塊裡，區網裝置開面板也看得到）
  const backUrlEl = document.getElementById('lyrics-back-url-general');
  const backUrlCopy = document.getElementById('copy-lyrics-back-url-general');
  function renderBackUrl() { if (backUrlEl) backUrlEl.textContent = targetUrl('lyrics-back'); }
  if (backUrlCopy) backUrlCopy.addEventListener('click', () => copyText(targetUrl('lyrics-back'), t('common.copied'), backUrlEl));

  async function copyText(text, message, displayed) {
    try {
      if (typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        toast(message, 'success');
        return;
      }
    } catch (_) { /* Non-secure LAN pages and denied clipboard permissions can use the fallback. */ }
    let temporary;
    let copied = false;
    try {
      temporary = document.createElement('textarea');
      temporary.value = text;
      temporary.readOnly = true;
      document.body.appendChild(temporary);
      temporary.select();
      copied = document.execCommand?.('copy') === true;
    } catch (_) { /* A blocked fallback is not a successful copy. */ }
    finally { temporary?.remove(); }
    if (copied) { toast(message, 'success'); return; }
    if (displayed?.textContent === text) {
      try {
        const selection = window.getSelection?.();
        if (selection) {
          const range = document.createRange();
          range.selectNodeContents(displayed);
          selection.removeAllRanges();
          selection.addRange(range);
          toast(t('system.obsLauncherCopySelected'), 'warning');
          return;
        }
      } catch (_) { /* The user can still select the displayed value manually. */ }
    }
    toast(t('system.obsLauncherCopyFailed'), 'warning');
  }

  function render() {
    renderBackUrl();
    root.hidden = !paths;
    if (!paths) return;
    const lyrics = document.getElementById('obs-launcher-path-lyrics');
    const setlist = document.getElementById('obs-launcher-path-setlist');
    const back = document.getElementById('obs-launcher-path-lyrics-back');
    if (lyrics) lyrics.textContent = paths.files?.lyrics || '';
    if (setlist) setlist.textContent = paths.files?.setlist || '';
    if (back) back.textContent = paths.backFiles?.[panelLocale()] || '';
    if (hint) {
      hint.textContent = t(canDragFile ? 'system.obsLauncherHintFile' : 'system.obsLauncherHintUrl');
      hint.dataset.i18n = canDragFile ? 'system.obsLauncherHintFile' : 'system.obsLauncherHintUrl';
    }
  }

  function refresh() {
    const request = typeof PinAuth !== 'undefined' ? PinAuth.fetchWithPin('/api/obs-launcher', { cache: 'no-store' }) : fetch('/api/obs-launcher', { cache: 'no-store' });
    return request.then((res) => (res.ok ? res.json() : null)).then((data) => {
      paths = data && data.files ? data : null;
      render();
    }).catch(() => { paths = null; render(); });
  }

  root.querySelectorAll('.obs-launcher-chip').forEach((chip) => {
    const kind = chip.dataset.launcher;
    chip.addEventListener('dragstart', (event) => {
      chip.classList.add('dragging');
      if (canDragFile) {
        // Electron：交給主程序做 OS 層級的檔案拖曳；這裡的 HTML5 drag 必須取消，否則兩個拖曳互搶。
        event.preventDefault();
        if (kind === 'lyrics-back') shell.startObsLauncherDrag(kind, panelLocale());
        else shell.startObsLauncherDrag(kind);
        setTimeout(() => chip.classList.remove('dragging'), 300);
        return;
      }
      const url = targetUrl(kind, { forDrag: true });
      try {
        event.dataTransfer.effectAllowed = 'copyLink';
        event.dataTransfer.setData('text/uri-list', url);
        event.dataTransfer.setData('text/plain', url);
      } catch (_) { /* 少數環境不允許自訂 dataTransfer，交給預設行為 */ }
    });
    chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
  });

  root.querySelectorAll('[data-launcher-copy]').forEach((button) => {
    button.addEventListener('click', () => {
      const which = button.dataset.launcherCopy;
      const file = which === 'lyrics-back' ? paths?.backFiles?.[panelLocale()] : paths?.files?.[which];
      if (!file) return;
      copyText(file, t('system.obsLauncherCopied'), document.getElementById(`obs-launcher-path-${which}`));
    });
  });

  // 桌面殼因預設 port 被占而改用備援：持續顯示一個不會自動消失的橫幅（docs/
  // ELECTRON-SHELL-SPEC.md I1 修訂），不是只在剛開面板時彈一次 toast——toast 會被錯過，
  // 而且「提示消失了」不代表「port 恢復正常了」，只代表使用者沒看到而已。用拖放建的
  // OBS 來源不受影響（自己找 port）；貼網址建的要改網址或改用拖放。
  const portFallbackBanner = document.getElementById('port-fallback-banner');
  const portFallbackBannerText = document.getElementById('port-fallback-banner-text');
  let portFallbackPollTimer = null;

  function checkPortFallback() {
    fetch('/api/health', { cache: 'no-store' }).then((res) => (res.ok ? res.json() : null)).then((health) => {
      const active = !!(health && health.portFallbackFrom && health.port);
      if (portFallbackBanner) portFallbackBanner.hidden = !active;
      if (active && portFallbackBannerText) {
        portFallbackBannerText.textContent = t('system.portFallbackNotice', { from: health.portFallbackFrom, to: health.port });
      }
    }).catch(() => { /* 探測失敗維持上一次已知狀態，不因單次網路波動就把橫幅收掉 */ });
  }

  document.addEventListener('view:change', (event) => {
    if (event.detail && event.detail.view === 'general') { refresh(); checkPortFallback(); }
  });
  window.addEventListener('i18n:change', () => { render(); checkPortFallback(); });
  refresh();
  checkPortFallback();
  // 面板可能開著跨整場直播；定期重查，備援狀態消失（例如重開機後 3000 空出來了）
  // 橫幅才會跟著收掉，不會一直顯示過期資訊。
  portFallbackPollTimer = setInterval(checkPortFallback, 60000);
  window.addEventListener('beforeunload', () => { if (portFallbackPollTimer) clearInterval(portFallbackPollTimer); });
})();
