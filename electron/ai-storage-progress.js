'use strict';

// Progress window for AI storage operations at startup. Hashing several GB
// happens before the panel (and the local server) exists, so this is a
// self-contained page loaded from a data: URL (a file:// page renders blank
// under the packaged app's fuses, and the server is not running yet). Same
// look as the startup update progress window (public/startup-update-progress.html).
// It cannot be closed while files are being copied or deleted.

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

const STOP_TITLE = 'ELITESAND_AI_STOP';
// No progress for this long (and not in a delete step) reveals the stop button.
const STALL_MS = 2 * 60 * 1000;

function buildProgressHtml(catalog, operation) {
  const steps = {};
  for (const key of ['scan', 'copy', 'verify', 'recheck', 'check-old', 'check-current', 'delete']) steps[key] = catalog.t(`step.${key}`);
  const components = {};
  for (const key of ['separation', 'align', 'section']) components[key] = catalog.t(`component.${key}`);
  const strings = { steps, components, stepOf: catalog.t('stepOf'), stopping: catalog.t('stopping') };
  const lang = catalog.locale;
  return `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8"><title>${escapeHtml(catalog.t(`title.${operation.action}`))}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
:root{color-scheme:dark}*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#12131a;color:#f2f3f5;font-family:"Segoe UI","Microsoft JhengHei","Yu Gothic UI","Malgun Gothic","Microsoft YaHei","PingFang TC","Noto Sans TC","Noto Sans CJK TC",system-ui,sans-serif;-webkit-user-select:none;user-select:none;overflow:hidden}
.wrap{height:100%;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:26px 30px}
.app-name{font-size:13px;font-weight:800;letter-spacing:.3px;color:rgba(255,255,255,.55)}
.stage{font-size:17px;font-weight:800}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:12px;color:rgba(255,255,255,.55)}
.row span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{position:relative;height:8px;flex:0 0 8px;border-radius:99px;background:rgba(255,255,255,.10);overflow:hidden}
.fill{position:absolute;top:0;bottom:0;left:0;width:0%;border-radius:99px;background:linear-gradient(90deg,#7c6cff,#9d8bff);transition:width .3s ease}
.pct{font-variant-numeric:tabular-nums;font-weight:700;color:rgba(255,255,255,.8)}
.sub{font-size:12.5px;line-height:1.55;color:rgba(255,255,255,.6)}
.stall{display:none;align-items:center;justify-content:space-between;gap:12px;font-size:12.5px;line-height:1.5;color:#ffcf8a}
.stall.on{display:flex}
.stall button{flex:0 0 auto;font:inherit;font-weight:700;padding:6px 12px;border-radius:6px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#f2f3f5;cursor:pointer}
.stall button:disabled{opacity:.55;cursor:default}
@media (prefers-reduced-motion:reduce){.fill{transition:none}}
</style></head><body>
<div class="wrap">
<div class="app-name">ELITESAND PRO</div>
<div class="stage">${escapeHtml(catalog.t(`progress.${operation.action}`))}</div>
<div class="row"><span id="step"></span><span id="count"></span></div>
<div class="bar"><div class="fill" id="fill"></div></div>
<div class="row"><span id="component"></span><span class="pct" id="pct">0%</span></div>
<div class="sub">${escapeHtml(catalog.t('reassure'))}</div>
<div class="stall" id="stall"><span>${escapeHtml(catalog.t('stalled'))}</span><button type="button" id="stop">${escapeHtml(catalog.t('stop'))}</button></div>
</div>
<script>
const S = ${JSON.stringify(strings).replace(/</g, '\\u003c')};
// The page has no bridge to the app: pressing stop changes the title, which
// the main process watches (page-title-updated) and turns into a safe stop.
window.__showStop = function (on) { document.getElementById('stall').classList.toggle('on', !!on); };
document.getElementById('stop').addEventListener('click', function () {
  this.disabled = true; this.textContent = S.stopping; document.title = '${STOP_TITLE}';
});
window.__setProgress = function (p) {
  if (!p || typeof p !== 'object') return;
  const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
  document.getElementById('fill').style.width = pct + '%';
  document.getElementById('pct').textContent = pct + '%';
  document.getElementById('step').textContent = S.steps[p.step] || '';
  document.getElementById('count').textContent = p.stepCount > 1 ? S.stepOf.replace('{n}', p.stepIndex).replace('{total}', p.stepCount) : '';
  document.getElementById('component').textContent = S.components[p.component] || '';
};
</script></body></html>`;
}

function openProgressWindow({ BrowserWindow, catalog, operation, onStop = () => {}, now = Date.now, stallMs = STALL_MS, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  let window = null;
  let running = true;
  let latest = null;
  let lastMove = now();
  let lastPercent = -1;
  let currentStep = null;
  let stopShown = false;
  let stopRequested = false;
  const canStop = () => currentStep !== 'delete';
  function evaluateStall() {
    const show = running && !stopRequested && canStop() && now() - lastMove >= stallMs;
    if (show !== stopShown) {
      stopShown = show;
      window?.webContents?.executeJavaScript?.(`window.__showStop && window.__showStop(${show})`).catch?.(() => {});
    }
    return show;
  }
  const timer = setIntervalImpl(evaluateStall, 5000);
  try {
    window = new BrowserWindow({
      width: 480, height: 300, resizable: false, minimizable: true, maximizable: false, fullscreenable: false,
      closable: false, show: false, title: catalog.t(`title.${operation.action}`), backgroundColor: '#12131a',
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: true, backgroundThrottling: false },
    });
    window.removeMenu?.();
    // Alt+F4 or the taskbar's close must not stop a copy or delete halfway.
    window.on?.('close', (event) => { if (running) event.preventDefault(); });
    window.once?.('ready-to-show', () => { if (window && !window.isDestroyed?.()) window.show(); });
    window.webContents?.on?.('did-finish-load', () => { if (latest) push(latest); });
    window.webContents?.setWindowOpenHandler?.(() => ({ action: 'deny' }));
    window.webContents?.on?.('will-navigate', (event) => event.preventDefault());
    window.on?.('page-title-updated', (event, title) => {
      event?.preventDefault?.();
      // Honoured only while the button is actually offered.
      if (title === STOP_TITLE && stopShown && canStop() && !stopRequested) { stopRequested = true; onStop(); }
    });
    window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildProgressHtml(catalog, operation))}`);
  } catch (error) {
    console.error('[AI storage] progress window failed to open (non-fatal):', error?.message || error);
    window = null;
  }
  function push(progress) {
    if (!window || window.isDestroyed?.()) return;
    window.webContents?.executeJavaScript?.(`window.__setProgress && window.__setProgress(${JSON.stringify(progress)})`).catch?.(() => {});
  }
  return {
    update(progress) {
      latest = progress;
      if (progress?.step) currentStep = progress.step;
      // Every update means bytes moved (updates are only sent while reading,
      // copying or deleting); a hung drive sends none.
      if (progress) { lastPercent = progress.percent; lastMove = now(); }
      evaluateStall();
      push(progress);
    },
    step(name) { currentStep = name; lastMove = now(); evaluateStall(); },
    // For tests: what the window would do now.
    _state: () => ({ stopShown, stopRequested, currentStep }),
    _title: (title) => window?.emit?.('page-title-updated', { preventDefault() {} }, title),
    close() {
      running = false;
      clearIntervalImpl(timer);
      if (window && !window.isDestroyed?.()) window.destroy();
      window = null;
    },
  };
}

module.exports = { buildProgressHtml, openProgressWindow, STALL_MS, STOP_TITLE };
