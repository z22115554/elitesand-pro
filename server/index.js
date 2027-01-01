/**
 * Elitesand Pro 後端伺服器
 * Node.js + Express + Socket.io
 *
 * 路由：
 * /            → 桌面瀏覽器＝控制面板；手機（UA 判斷）自動導向 /controller
 * /panel       → 桌面控制面板（固定入口，書籤/教學文件用）
 * /controller  → 手機遙控器（大按鈕優化）
 * /display     → OBS 歌詞疊加（透明底）
 * /setlist     → OBS 直播歌單疊加（透明底）
 */
const { consumeShellHealthKey, createShellHealthProof, SHELL_SERVER_LISTENING } = require('./utils/shell-health-proof');
const shellHealthKey = consumeShellHealthKey();
const express = require('express');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { projectRoot, dataDir, downloadsDir } = require('./utils/app-paths');
const { createLogger, shutdown: shutdownLogger } = require('./utils/logger');
const { attachParentShutdown } = require('./utils/parent-shutdown');
const { attachStartupUpdateCoordinator } = require('./services/startup-update-coordinator');
const { attachManualUpdateCheckCoordinator } = require('./services/manual-update-check-coordinator');
const { createCloudflareUpdateProvider } = require('./services/cloudflare-update-provider');
const log = createLogger('Server');
// 換機備份還原：必須在 customTemplates／stateStore／libraryStore 等任何資料模組載入前執行，
// 避免記憶體中的舊狀態與還原檔衝突或被退場 flush 覆寫。
try {
  const { APP_VERSION } = require('./utils/app-version');
  const backupRestoreOutcome = require('./services/backup-restore-apply').applyPendingRestoreIfNeeded({
    dataDir,
    appVersion: APP_VERSION,
  });
  if (backupRestoreOutcome?.code === 'BACKUP_RESTORE_COMPLETION_UNVERIFIED') {
    log.warn('BACKUP_RESTORE_COMPLETION_UNVERIFIED：本次啟動未套用換機還原');
  }
  if (backupRestoreOutcome?.applied) {
    if (backupRestoreOutcome.ok) log.info('已於啟動前套用排程的換機備份還原');
    else log.warn(`啟動前換機備份還原失敗${backupRestoreOutcome.rolledBack === true ? '（已回復原狀）' : ''}：${backupRestoreOutcome.error || 'unknown'}`);
  }
} catch (err) {
  log.warn(`啟動前換機備份檢查失敗：${err.message}`);
}
const config = require('./utils/load-config');
const { isAllowedSocketRequest, isAllowedCorsOrigin } = require('./utils/socket-origin');
const { hostGuard } = require('./middleware/host-guard');
const { requireSourceAccess } = require('./middleware/require-source-access');
const deviceAccess = require('./services/device-access-store');
const { renderDisplayRuntimePage } = require('./services/display-runtime-build');
const templateDelivery = require('./services/template-delivery');
// 客製歌詞模板：要在 socketHandler 建立（讀回 state）之前初始化，已安裝模板的 id
// 才會先註冊進歌詞設定的白名單。
const customTemplates = require('./services/custom-template-store').getCustomTemplateStore();
const { moonEvent, halloweenEvent } = require('./services/retired-seasonal-events');
const { createChristmasEvent, CHRISTMAS_END, CHRISTMAS_HELD } = require('./services/christmas-event');
// 聖誕活動暫緩時給一個永遠沒開始的替身：OBS 頁空白、不收 NekoLive 活動斗內，socket 那邊整組不註冊
const christmasEvent = CHRISTMAS_HELD
  ? Object.freeze({ isActive: () => false, snapshot: () => ({ endsAt: CHRISTMAS_END, donations: [] }) })
  : createChristmasEvent();
const ytdlpCompatibility = require('./services/ytdlp-compatibility');
const PORT = process.env.PORT || config.port || 3000;
deviceAccess.initialize();

// ─── Process 級安全網 ───
// 放在伺服器進入點（而非藏在 logger 模組裡），之後的人才找得到。
// 直播工具的原則：能繼續跑就繼續跑，但要留下完整紀錄。
//
// 2026-08-04 實測踩過：stdout/stderr 管道斷掉（父行程/終端機已關閉，這個 node 子行程
// 卻沒被一起結束——孤兒行程）時，log.error() 內部的 console.error 會丟出 EPIPE；
// 這個丟出又被這裡的 handler 接到、再呼叫 log.error() 想記錄它、又再丟一次 EPIPE，
// 無限迴圈全速跑了 5 小時，寫出 80GB 的 log 檔把整顆 C 槽灌滿。
// logger.js 的 console 寫入本身已經補上 try/catch（見該檔案），這裡的旗標是第二層
// 防線：就算未來出現其他「記錄錯誤本身又拋錯」的狀況，也不能再無限重入同一個 handler。
let handlingFatalError = false;
function logFatalSafely(prefix, err) {
  if (handlingFatalError) return; // 已經在處理上一個致命錯誤，絕不重入
  handlingFatalError = true;
  try {
    log.error(prefix, err);
  } catch (_) {
    // 連記錄這件事本身都失敗——放棄記錄，但絕不能讓這個 throw 再次觸發這個 handler。
  } finally {
    handlingFatalError = false;
  }
}
// Mac 內測版：只回報錯誤代碼與模組主檔名（不含訊息、堆疊、路徑）。其他平台 reportError 直接回 false。
function reportFatalToMacBetaDiag(kind, error) {
  try { require('./services/mac-beta-diagnostics').reportError(kind, error); } catch (_) { /* 絕不能在這裡再丟例外 */ }
}
process.on('uncaughtException', (err) => {
  logFatalSafely('Uncaught exception（伺服器繼續運行，請檢查日誌）', err);
  reportFatalToMacBetaDiag('uncaught', err);
});
process.on('unhandledRejection', (reason) => {
  logFatalSafely('Unhandled promise rejection', reason);
  reportFatalToMacBetaDiag('unhandled_rejection', reason);
});

// 非正常結束偵測：寫下本輪啟動標記，同時把「上一輪是否乾淨關閉」定案在記憶體。
// 必須在這裡（安全網之後、服務啟動之前）——才能涵蓋啟動過程本身就崩潰的情況。
const startupSession = require('./services/session-marker').markStarted({ version: require('./utils/app-version').APP_VERSION });

const app = express();
app.locals.shellHealthProof = (challenge, port) => createShellHealthProof(shellHealthKey, challenge, port);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin(origin, callback) {
      callback(isAllowedCorsOrigin(origin) ? null : new Error('ORIGIN_NOT_ALLOWED'), !!isAllowedCorsOrigin(origin));
    },
    methods: ['GET', 'POST'],
  },
  allowRequest(req, callback) {
    callback(null, isAllowedSocketRequest(req));
  },
  // 8MB：面板拖曳排序/改歌名會把整份播放清單（含歌詞＋parsedLyrics）走 socket 送回，
  // 一場 20-30 首的歌單就可能超過 1MB；超過上限 Socket.io 會直接斷線、操作靜默丟失。
  maxHttpBufferSize: 8 * 1024 * 1024,
  pingTimeout: 30000,
  pingInterval: 10000,
});
require('./services/audio-processor').setProgressEmitter((data) => io.emit('youtube:progress', data));
// Only files recorded by an interrupted Elitesand Pro import are eligible here.
// An untracked .webm in downloads/ may be a user file and is left untouched.
const staleImportCleanup = require('./services/import-temp-registry').cleanupOrphans(downloadsDir);
if (staleImportCleanup.removedFiles.length) {
  log.info(`已清除 ${staleImportCleanup.removedFiles.length} 個上次未完成下載的暫存檔`);
}
if (staleImportCleanup.skippedActive) {
  log.info(`保留 ${staleImportCleanup.skippedActive} 個其他執行中匯入的暫存檔`);
}
const reportStorageError = (data) => io.emit('server:alert', { type: 'error', ...data });
require('./services/state-store').setErrorReporter(reportStorageError);
require('./services/library-store').setErrorReporter(reportStorageError);
require('./services/saved-playlists').setErrorReporter(reportStorageError);
require('./services/bgm-playlist').setErrorReporter(reportStorageError);

// ─── Middleware ───
app.disable('x-powered-by');
// 必須在靜態檔、body parser 與 API 之前驗證 Host，避免 DNS rebinding 透過惡意網域
// 讀取或控制同一台機器上的服務。Socket.io upgrade 則由 allowRequest 做相同檢查。
app.use(hostGuard);
app.use((req, res, next) => {
  const isPanel = ['/', '/panel', '/index.html'].includes(req.path.toLowerCase().replace(/\/+$/, '') || '/');
  // The panel's AudioWorklet compiles the local pitch DSP. Keep the WASM
  // permission on the panel only, with the same policy for JavaScript.
  const scriptSources = isPanel ? "'self' 'wasm-unsafe-eval'" : "'self'";
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    // Only the control panel may request a microphone, after a user gesture.
    // OBS and remote/read-only pages retain the explicit microphone denial.
    'Permissions-Policy': isPanel
      ? 'camera=(), microphone=(self), geolocation=()'
      : 'camera=(), microphone=(), geolocation=()',
    // style/font 放行 Google Fonts：display.html / setlist.html 從 fonts.googleapis.com 載入
    // Noto Sans / Fraunces 等網頁字體，不放行的話 OBS 歌詞/歌單畫面會掉回系統字體。
    'Content-Security-Policy': `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src ${scriptSources}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; media-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' ws: wss:; worker-src 'self' blob:; frame-src 'self'`,
  });
  next();
});

// 防跨站網站偷偷控制 localhost/LAN：瀏覽器跨站請求一律拒絕；OBS/CLI/Stream Deck
// 沒有 Sec-Fetch-Site/Origin，仍維持相容。
//
// 「非 GET 才保護」不夠：有一批 GET 路由其實有真實副作用，任何網頁一行
// fetch(..., {mode:'no-cors'}) 就能在直播機上重複觸發。最嚴重的是
// /api/system-check?force=1——force 直接繞過 60 秒快取，每次都真的 spawn
// yt-dlp 與 ffmpeg 兩個 child process（見 services/system-check.js）。攻擊者讀不到
// opaque 回應，所以這不是資料外洩，但在直播中連續 spawn 進程會影響 OBS 疊加層。
//
// 這份清單是「GET 但有副作用」的白名單，不是全部 GET：/api/cover、/audio、
// /api/health 這些會被 <img>／<audio>／Electron health probe 直接載入的唯讀路由
// 必須維持開放，納進來會直接弄壞畫面與桌面殼啟動。新增 GET 路由時，只要它會
// spawn 行程、寫檔、外連或改變本機狀態，就要加進這裡。
const SIDE_EFFECT_GET_PREFIXES = [
  '/api/deck/',            // Stream Deck 指令，GET 也是寫入操作
  '/api/system-check',     // ?force=1 繞過快取 → spawn yt-dlp/ffmpeg
  '/api/ffmpeg/status',    // 查找／驗證本機執行檔
  '/api/ai-separation/cuda-status', // 首次檢查可能啟動 Python supervisor
  '/api/fonts',            // ?refresh=1 重掃並解析全系統字體檔
  '/api/diagnostics/export', // 讀 log、redact、產 ZIP
  '/api/twitch/',          // status/authorize：authorize 會啟動 Device Code flow
  '/api/ytdlp/check',      // ?force=1 強制外連 GitHub
  '/api/announcements',    // ?force=1 強制抓遠端公告
  '/api/update-check',     // ?force=1 強制外連
  '/api/backup/',          // 換機備份狀態與操作（跨站不可讀寫）
  '/api/audience',         // 常駐畫面、事件規則與貢獻紀錄
  '/api/alert-designs',    // 私人通知模板、素材清單與備份匯出
];
const EXPENSIVE_GET_COOLDOWN_MS = 5000;
const EXPENSIVE_GET_MAX_KEYS = 512;
const expensiveGetLastSeen = new Map();

function isForcedExpensiveGet(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const requestPath = req.path.toLowerCase();
  const force = req.query?.force === '1' || req.query?.force === 'true';
  const refresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
  return (force && [
    '/api/system-check', '/api/ytdlp/check', '/api/announcements', '/api/update-check',
  ].some((prefix) => requestPath.startsWith(prefix)))
    || (refresh && requestPath.startsWith('/api/fonts'));
}

app.use((req, res, next) => {
  // Express routes are case-insensitive by default, so their security policy
  // must recognize exactly the same spellings (including /API/... aliases).
  const requestPath = req.path.toLowerCase();
  const privateShiftSuggestions = /^\/api\/song-keys\/[^/]+\/shift-suggestions\/?$/.test(requestPath);
  const protectedRequest = requestPath.startsWith('/api/')
    && (req.method !== 'GET' || privateShiftSuggestions || SIDE_EFFECT_GET_PREFIXES.some((prefix) => requestPath.startsWith(prefix)));
  if (!protectedRequest) return next();
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site' || fetchSite === 'same-site') return res.status(403).json({ error: '已拒絕跨網站操作', code: 'CROSS_SITE_REQUEST' });
  const origin = req.headers.origin;
  if (origin) {
    try {
      const expected = `${req.protocol}://${req.get('host')}`;
      if (new URL(origin).origin !== expected) return res.status(403).json({ error: '操作來源不符', code: 'INVALID_ORIGIN' });
    } catch (_) { return res.status(403).json({ error: '操作來源無效', code: 'INVALID_ORIGIN' }); }
  }
  next();
});

// Validate the browser's origin before reading or parsing any request body.
// Multipart uploads have their own limits and authorization at the route.
// Up to six portraits x three baked designs. Authenticate before parsing this
// larger envelope. The drop handler still checks the PIN and individual images.
const requirePin = require('./middleware/require-pin');
app.post('/api/practice-cards/drop/publish', requirePin, express.json({ limit: '12mb', inflate: false }));
app.post('/api/alert-designs', requirePin, require('./routes/api/alert-designs').parseDesign);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb', parameterLimit: 200 }));

// 上面的 Origin/Sec-Fetch-Site 防線只約束瀏覽器；同 LAN 的 raw HTTP client 可以不帶
// 這些 header。對真的會 spawn、外連或掃描全系統字體的強制刷新再加 per-client cooldown，
// 避免一台裝置在直播期間反覆製造昂貴工作。正常讀 cache 的 GET 不受影響。
app.use((req, res, next) => {
  if (!isForcedExpensiveGet(req)) return next();
  const now = Date.now();
  const client = String(req.ip || req.socket?.remoteAddress || 'unknown');
  const key = `${client}:${req.path.toLowerCase().replace(/\/+$/, '')}`;
  const last = expensiveGetLastSeen.get(key) || 0;
  if (now - last < EXPENSIVE_GET_COOLDOWN_MS) {
    const retryAfter = Math.max(1, Math.ceil((EXPENSIVE_GET_COOLDOWN_MS - (now - last)) / 1000));
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({ error: '操作過於頻繁，請稍後再試', code: 'RATE_LIMITED' });
  }
  expensiveGetLastSeen.delete(key);
  expensiveGetLastSeen.set(key, now);
  if (expensiveGetLastSeen.size > EXPENSIVE_GET_MAX_KEYS) {
    const oldestKey = expensiveGetLastSeen.keys().next().value;
    if (oldestKey) expensiveGetLastSeen.delete(oldestKey);
  }
  return next();
});

// ─── Request Logging Middleware ───
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const safeUrl = req.originalUrl.replace(/([?&](?:pin|source|pair|token)=)[^&]*/gi, '$1[REDACTED]');
    log.request(req.method, safeUrl, res.statusCode, duration);
  });
  next();
});

// ─── Static Files ───
// index:false → 不讓 static 自動把 public/index.html 當成 "/" 的目錄首頁，
// 交由下方 app.get('/') 依裝置決定回面板或導向遙控器。
//
// no-cache：OBS 的瀏覽器來源（CEF）會非常頑強地快取 JS/CSS，導致改了程式碼後
// OBS 仍跑舊版（典型症狀：字級/陰影/動畫改了卻「沒變」、要手動刷新來源才生效）。
// 對自家的 js/css/html 一律回 no-cache，讓 OBS 每次載入都拿到最新碼。
// 第三方 vendor（Tone.js 等）與字體仍可長快取以維持效能。
app.use((req, res, next) => {
  if (/\.(?:js|css|html)$/i.test(req.path) && !req.path.startsWith('/vendor/')) {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
  next();
});

// WebGPU 人聲分離（實驗性，§13 musetric 路線）的隱藏視窗工作頁需要
// cross-origin-isolation 才能用 SharedArrayBuffer（onnxruntime-web 的 WebGPU EP 依賴這個，
// W0 探針階段就踩過這個坑）。只對這一個路由加，不動全域 middleware——其餘既有路由
// （/display、/setlist 等）都不需要、也不該多這兩個標頭。
//
// 全域 CSP（上面那段 app.use）的 script-src 只有 'self'，onnxruntime-web 的 WASM 後備
// 路徑（webgpu EP 初始化過程中一定會先摸一次 wasm backend）需要編譯 WebAssembly，
// 沒有 'wasm-unsafe-eval' 會被 CSP 擋下、實測直接讓 canary 探測失敗。這裡只針對這兩個
// 檔案覆寫 CSP，不放寬其餘任何頁面（那些頁面不需要，也不該有這個權限）。
const WEBGPU_WORKER_CSP = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:; frame-src 'self'";
app.get('/webgpu-separation-worker.html', (req, res, next) => {
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Embedder-Policy', 'require-corp');
  res.set('Content-Security-Policy', WEBGPU_WORKER_CSP);
  next();
});
app.use('/js/webgpu-separation-worker.mjs', (req, res, next) => {
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Embedder-Policy', 'require-corp');
  res.set('Content-Security-Policy', WEBGPU_WORKER_CSP);
  next();
});

// onnxruntime-web 的 WebGPU EP（同一份 dev build，pin 版本理由見
// package.json／docs/AI-SEPARATION-PLAN.md §13-2：storageBufferCacheMode 顯存修正
// 尚未進穩定版）。只給 webgpu-separation-worker 頁面用，不是給整個 app 用的通用 vendor。
//
// COEP require-corp 的頁面底下，用 `new Worker(...)` 開的多執行緒 wasm 背景執行緒
// 各自的腳本回應也要帶 Cross-Origin-Resource-Policy，光是同源還不夠——實測沒加這行
// 會讓 ort-wasm-simd-threaded.asyncify.mjs 直接被瀏覽器擋下（ERR_BLOCKED_BY_RESPONSE），
// canary 探測因此連 wasm 後備路徑都起不來。
//
// Worker 的 CSP 不是繼承自開它的文件，是看這個 worker 腳本自己回應的 CSP header——
// 沒有這行，pthread worker 內部再編譯一次 wasm 時吃到的還是全域那份沒有
// 'wasm-unsafe-eval' 的 CSP，canary 探測會在 worker 內部又炸一次一模一樣的
// CompileError，跟只覆寫 .html/.mjs 那兩個路由是兩回事。
app.use('/vendor/onnxruntime-web', (req, res, next) => {
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Content-Security-Policy', WEBGPU_WORKER_CSP);
  next();
}, express.static(path.join(projectRoot, 'node_modules', 'onnxruntime-web', 'dist')));

// WebGPU 分離模型檔案（下載到 dataDir，不在 repo 裡）。跟 /audio 同一套路徑穿越防護。
app.get('/webgpu-separation/model/:filename', (req, res) => {
  const webgpuRuntimeProvider = require('./services/webgpu-runtime-provider');
  const safeName = path.basename(req.params.filename);
  const resolvedModelDir = path.resolve(webgpuRuntimeProvider.MODEL_DIR);
  const modelPath = path.resolve(resolvedModelDir, safeName);
  if (!modelPath.startsWith(resolvedModelDir + path.sep)) {
    return res.status(400).json({ error: '無效的檔案名稱' });
  }
  res.sendFile(modelPath, (err) => {
    if (err) {
      if (!res.headersSent) res.status(404).json({ error: '模型檔案不存在' });
    }
  });
});

// 萬聖節美術素材清單：前端（halloween-art.js）只載入真的放了檔案的插槽。
// 不先問清單就逐一探測的話，缺圖的插槽每開一次 OBS 來源就各打一次 404、各寫一行 WARN。
for (const theme of ['halloween', 'christmas']) app.get(`/assets/${theme}/manifest.json`, (req, res) => {
  fs.readdir(path.join(projectRoot, 'public', 'assets', theme), (err, names) => {
    const slots = err ? [] : names.filter((n) => /^[a-z0-9-]+\.webp$/.test(n)).map((n) => n.slice(0, -5)).sort();
    res.set('Cache-Control', 'no-cache').json({ slots });
  });
});

// Mirror P0 本機 A/B 測試用：不把 Kongyuan Sans 字體提交進專案，
// 只在工作區旁邊存在測試 clone 時提供固定唯讀路由；正式環境找不到就直接 404。
// Match static's one-time URL decoding and path normalization as well as the
// canonical aliases, so encoded filenames cannot bypass the page guard.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  let pathname;
  try {
    pathname = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, '/'))
      .toLowerCase().replace(/\/+$/, '');
  } catch (_) { return next(); }
  if (pathname === '/christmas.html') return res.redirect(307, `/christmas${req.url.slice(req.path.length)}`);
  const sourcePage = new Map([
    ['/practice-overlay', 'practice-overlay.html'], ['/practice-overlay.html', 'practice-overlay.html'],
    ['/display', 'display.html'], ['/display.html', 'display.html'],
    ['/setlist', 'setlist.html'], ['/setlist.html', 'setlist.html'],
    ['/audience-overlay', 'audience-overlay.html'], ['/audience-overlay.html', 'audience-overlay.html'],
  ]).get(pathname);
  if (!sourcePage) return next();
  return requireSourceAccess(req, res, () => {
    if (sourcePage === 'display.html') return sendDisplayRuntime(res);
    return sendNoCache(res, sourcePage);
  });
});
app.use(express.static(path.join(projectRoot, 'public'), { index: false }));

// ─── Routes ───
// PIN 登入/管理端點：刻意在這裡掛（而非套用保護 middleware），因為這本身就是
// 「輸入 PIN 換取存取權」的流程。見 server/routes/auth.js。
app.use('/api/auth', require('./routes/auth'));
app.use('/api/access', require('./routes/device-access'));

const { createPracticeGuideService } = require('./services/practice-guide-service');
const { createPracticeRouter } = require('./routes/practice');
// 歌詞在真的開始分析時才取（socketApi 在下面建立；分析不會在啟動期間發生）。
const practiceGuideService = createPracticeGuideService({ getLyrics: (trackId) => socketApi.getPracticeLyrics(trackId) });
app.use('/api/practice', createPracticeRouter({ service: practiceGuideService }));
require('./routes/practice-cards').mountPracticeCardRoutes(app);

const apiRoutes = require('./routes/api');
app.use(['/audio', '/beatmap', '/spectrum', '/api/player/audio', '/api/player/cover', '/api/player/playlist-cover', '/background', '/typewriter-sticker', '/alert-show/custom', '/api/cover', '/custom-templates'],
  require('./middleware/require-media-access').requireMediaAccess);
{
  // 客製歌詞模板（匯入／移除／開發者模式）。socketApi 在下面才建立，回呼只在請求進來時才用到它。
  const { createCustomTemplatesRouter } = require('./routes/api/custom-templates');
  // 安裝、更新、移除、開發者模式重新載入、或載入前檢查發現檔案被改過：通知所有面板與歌詞頁。
  // 歌詞頁收到後就地載入新模板（不重新整理頁面、不影響播放）。
  let changeTimer = null;
  customTemplates.onChange(() => {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => io.emit('custom-templates:changed', {
      runtime: customTemplates.runtimeList(),
      templates: customTemplates.listInstalled(),
    }), 30);
  });
  app.use('/api/custom-templates', createCustomTemplatesRouter({
    store: customTemplates,
    onInstalled: (id) => socketApi.refreshCustomTemplateSettings(id),
    onRemoved: (id) => socketApi.dropCustomTemplate(id),
  }));
}
app.use('/api', apiRoutes);

// ─── Page Routes ───

// 頁面路由的 HTML 也禁快取（這些路徑沒有 .html 副檔名，靜態中介層抓不到）
function sendNoCache(res, file) {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(projectRoot, 'public', file));
}

// OBS 歌詞頁的各種網址都從上方的來源守門進入這裡。
function sendDisplayRuntime(res) {
  // 除了 no-cache 標頭，也把本機 display 資產加上內容指紋。這對容易固執快取的 OBS CEF
  // 是實際強制刷新，而非只要求它「請不要快取」。指紋同時由 display.js 回報給面板診斷。
  const page = renderDisplayRuntimePage(path.join(projectRoot, 'public'));
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.type('html').send(page.html);
}

// 預設路由：桌面瀏覽器直接進控制面板；手機導向遙控器。
// UA 判斷只影響 "/" 這一條，/panel 與 /controller 永遠是固定入口，
// 判斷錯誤（平板、特殊瀏覽器）時使用者仍可自行輸入固定路徑。
const MOBILE_UA = /Mobi|Android|iPhone|iPod/i;
app.get('/', (req, res) => {
  if (MOBILE_UA.test(req.headers['user-agent'] || '')) {
    return res.redirect('/controller');
  }
  sendNoCache(res, 'index.html');
});

// 手機遙控器（大按鈕優化）
app.get('/controller', (req, res) => {
  sendNoCache(res, 'controller.html');
});

// 桌面控制面板（固定入口）
app.get('/panel', (req, res) => {
  sendNoCache(res, 'index.html');
});

// 歌詞模板遞送（批次 C-1）：模板不再是安裝目錄裡具名可讀的 .js 檔，改由這條路由
// 決定要不要送、送什麼。跟其他 /js/*.js 靜態檔一樣不掛 PIN——express.static 本來就
// 對所有本機資產開放，這裡只是把「讀哪個檔案」的決定權從檔案系統換成這支 service。
app.get('/js/t/:id', (req, res) => {
  const { id } = req.params;
  if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).end();
  let code;
  try {
    code = templateDelivery.getTemplateSource(id);
  } catch (err) {
    log.error('模板遞送失敗', err);
    return res.status(500).type('text/plain').send('// template delivery error');
  }
  if (code == null) return res.status(404).end();
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.type('application/javascript').send(code);
});

// Setlist 疊加頁（透明背景 + 直播歌單）
app.get('/setlist', requireSourceAccess, (req, res) => {
  sendNoCache(res, 'setlist.html');
});

// 限時節慶活動疊加頁：/moon（月亮進度條＋燈籠名牌）、/halloween（南瓜燈＋萬聖節名牌）。
// 活動已結束（啟動時判斷）：OBS 來源若還留著，給一張完全透明的空白頁。
const seasonalRoutes = [['moon', moonEvent], ['halloween', halloweenEvent]];
seasonalRoutes.push(['christmas', christmasEvent]);
for (const [route, seasonal] of seasonalRoutes) {
  app.get(`/${route}`, requireSourceAccess, (req, res) => {
    if (!seasonal.isActive()) {
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.type('html').send('<!DOCTYPE html><html><head><meta charset="UTF-8"><style>html,body{margin:0;background:transparent}</style></head><body></body></html>');
    }
    sendNoCache(res, `${route}.html`);
  });
}

// 跟唱視圖：給主播自己看的整句歌詞（不逐字），不是 OBS 疊加層，PIN 保護同控制面板/遙控器
app.get('/alert-editor', (req, res) => {
  sendNoCache(res, 'alert-editor.html');
});

app.get('/prompter', (req, res) => {
  sendNoCache(res, 'prompter.html');
});

// ─── Audio Streaming ───
app.get('/audio/:filename', (req, res) => {
  // 安全修正：防止路徑穿越（例如 ..%2F..%2F 讀取 downloads 以外的檔案）
  const safeName = path.basename(req.params.filename);
  const resolvedDownloadsDir = path.resolve(downloadsDir);
  const audioPath = path.resolve(resolvedDownloadsDir, safeName);
  if (!audioPath.startsWith(resolvedDownloadsDir + path.sep)) {
    return res.status(400).json({ error: '無效的檔案名稱' });
  }
  res.sendFile(audioPath, (err) => {
    if (err) {
      log.error('音訊檔案傳送失敗: ' + safeName, err);
      if (!res.headersSent) res.status(404).json({ error: '音訊檔案不存在' });
    }
  });
});

// ─── 文字PV 華麗度：歌曲的節拍與音量（server/services/beat-analysis.js）───
// 歌詞頁（OBS 來源與面板預覽）用；跟 /audio 同一套存取規則（本機或帶來源權杖，見上面的 requireMediaAccess）。
// 第一次會跑 ffmpeg 解碼並寫快取（約一兩秒），之後直接讀快取。前景頁與後景頁拿到同一份結果。
app.get('/beatmap/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const entry = require('./services/library-store').getEntry(String(req.params.id || ''));
  if (!entry || !entry.filename) return res.status(404).json({ ok: false, error: 'NO_AUDIO' });
  try {
    const data = await require('./services/beat-analysis').getBeatmap(path.join(downloadsDir, path.basename(entry.filename)), {
      cacheDir: path.join(dataDir, 'beatmaps'),
      runQueued: require('./services/audio-processor').runFfmpegQueued,
      log,
    });
    if (!data) return res.status(422).json({ ok: false, error: 'BEATMAP_FAILED' });
    res.json({ ok: true, bpm: data.bpm, beats: data.beats, energyRate: data.energyRate, energy: data.energy });
  } catch (err) {
    log.warn(`節拍讀取失敗 track=${req.params.id}: ${err.message}`);
    res.status(500).json({ ok: false, error: 'BEATMAP_FAILED' });
  }
});

// ─── 音波背景：歌曲的頻譜（server/services/spectrum-analysis.js）───
// 歌詞後景頁（OBS 來源、Spout 後景與面板預覽）用；存取規則同 /beatmap。有分離好的伴奏檔就分析伴奏，沒有就分析原檔。
// 第一次會跑 ffmpeg 解碼並寫快取，之後直接讀快取。回應是二進位（格式見 spectrum-analysis.js 開頭）。
app.get('/spectrum/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const entry = require('./services/library-store').getEntry(String(req.params.id || ''));
  if (!entry || !entry.filename) return res.status(404).json({ ok: false, error: 'NO_AUDIO' });
  try {
    const inDownloads = (name) => path.join(downloadsDir, path.basename(name));
    const source = entry.instrumentalFile && fs.existsSync(inDownloads(entry.instrumentalFile))
      ? inDownloads(entry.instrumentalFile) : inDownloads(entry.filename);
    const data = await require('./services/spectrum-analysis').getSpectrum(source, {
      cacheDir: path.join(dataDir, 'spectrums'),
      runQueued: require('./services/audio-processor').runFfmpegQueued,
      log,
    });
    if (!data) return res.status(422).json({ ok: false, error: 'SPECTRUM_FAILED' });
    res.type('application/octet-stream').send(data);
  } catch (err) {
    log.warn(`頻譜讀取失敗 track=${req.params.id}: ${err.message}`);
    res.status(500).json({ ok: false, error: 'SPECTRUM_FAILED' });
  }
});

// ─── 歌曲調性：原曲分析（唯讀查詢沿用頻譜的媒體授權）───
const { createSongKeyService, validTrackId: validSongKeyTrackId } = require('./services/song-key-service');
const { requireMediaAccess } = require('./middleware/require-media-access');
const songKeys = createSongKeyService({
  dataDir,
  downloadsDir,
  runQueued: (job) => require('./services/audio-processor').runFfmpegQueued(job),
  onUpdate: (update) => {
    io.emit('song-key:update', update);
    socketApi.onSongKeyUpdate(update);
  },
  log,
});

function sendSongKey(req, res, analyze) {
  res.set('Cache-Control', 'no-store');
  const trackId = req.params.trackId;
  if (!validSongKeyTrackId(trackId)) return res.status(400).json({ status: 'failed', code: 'INVALID_TRACK_ID' });
  const state = analyze ? songKeys.ensure(trackId) : songKeys.getCached(trackId);
  if (['TRACK_NOT_FOUND', 'AUDIO_MISSING'].includes(state.code)) return res.status(404).json(state);
  if (state.code === 'INVALID_AUDIO_PATH') return res.status(422).json(state);
  const pending = state.status === 'queued' || state.status === 'processing';
  return res.status(analyze && pending ? 202 : 200).json(state);
}

app.get('/api/song-keys/:trackId', requireMediaAccess, (req, res) => sendSongKey(req, res, false));
app.post('/api/song-keys/:trackId/analyze', requirePin, (req, res) => sendSongKey(req, res, true));

// 建議值來自已分離的人聲與本機練唱紀錄，查詢與啟動分析都限控制端。
const { createSongKeyShiftHandler } = require('./routes/song-key-shift');
const sendSongKeyShift = createSongKeyShiftHandler({ guides: practiceGuideService, songKeys, log });
app.get('/api/song-keys/:trackId/shift-suggestions', requirePin, sendSongKeyShift);
app.post('/api/song-keys/:trackId/shift-suggestions', requirePin, sendSongKeyShift);

// ─── OBS 顯示端自訂背景圖（唯讀，不掛 PIN：<img>/CSS background 帶不了自訂 header，
// 與 /audio、/api/cover 同一先例）───
app.get('/background/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const backgroundsDir = path.join(dataDir, 'backgrounds');
  const bgPath = path.resolve(backgroundsDir, safeName);
  if (!bgPath.startsWith(backgroundsDir + path.sep)) {
    return res.status(400).json({ error: '無效的檔案名稱' });
  }
  res.sendFile(bgPath, (err) => {
    if (err) {
      if (!res.headersSent) res.status(404).json({ error: '背景圖不存在' });
    }
  });
});

// ─── 客製歌詞模板：已安裝模板的檔案與兩支動態清單 script（唯讀，同 /background 先例，
// 區網裝置要有 Source Token 或已配對；本機不擋）。檔案路徑由 store 依安裝索引自己組，
// 每次提供前都重新比對 SHA-256，對不上就 404 並停用該模板。───
{
  const { registryScript, runtimeScript } = require('./routes/api/custom-templates');
  const sendScript = (res, code) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.type('application/javascript; charset=utf-8').send(code);
  };
  app.get('/custom-templates/registry.js', (req, res) => sendScript(res, registryScript(customTemplates)));
  app.get('/custom-templates/runtime.js', (req, res) => sendScript(res, runtimeScript(customTemplates)));
  app.get(/^\/custom-templates\/(x-[a-z0-9-]{1,46})\/([a-z0-9]{16})\/files\/(.+)$/, (req, res) => {
    const [id, rev, rel] = [req.params[0], req.params[1], req.params[2]];
    let relPath;
    try { relPath = decodeURIComponent(rel); } catch (_) { return res.status(400).end(); }
    const file = customTemplates.readFile(id, rev, relPath);
    if (!file) return res.status(404).type('text/plain').send('not found');
    res.set('Cache-Control', 'no-cache');
    res.set('Cross-Origin-Resource-Policy', 'same-origin');
    res.set('Content-Type', file.mime);
    if (file.mime === 'image/svg+xml') {
      // Preserve inline presentation attributes if the image is opened as a document.
      res.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    }
    if (file.mime === 'video/webm') {
      const size = file.buffer.length;
      res.set('Accept-Ranges', 'bytes');
      // Only return ranges of the buffer that the store has already verified.
      if (req.method === 'GET' && !req.headers['if-range'] && /^bytes=/i.test(req.headers.range || '')) {
        const ranges = req.range(size, { combine: true });
        if (ranges === -1) return res.status(416).set('Content-Range', `bytes */${size}`).end();
        if (Array.isArray(ranges) && ranges.length === 1) {
          const { start, end } = ranges[0];
          res.set('Content-Range', `bytes ${start}-${end}/${size}`);
          res.set('Content-Length', String(end - start + 1));
          return res.status(206).end(file.buffer.subarray(start, end + 1));
        }
      }
    }
    return res.send(file.buffer);
  });
}

// 通知模板素材與演出角色圖共用 OBS 來源憑證，唯讀，不掛 PIN。
app.get('/alert-show/media/:asset', requireMediaAccess, require('./routes/api/alert-designs').sendMedia);
// 角色種類只收 girl／mascot，檔案路徑由伺服器自己組，不吃網址裡的檔名。
app.get('/alert-show/custom/:kind', (req, res) => {
  const { findCharacterFile } = require('./routes/api/alert-show-assets');
  const file = findCharacterFile(String(req.params.kind || ''));
  if (!file) return res.status(404).json({ error: '沒有自訂角色圖' });
  res.set('Cache-Control', 'no-cache'); // 換圖時網址會帶新的 rev；同一張圖仍可用 ETag 省流量
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: '沒有自訂角色圖' });
  });
});

// ─── 對話氣泡模板：使用者自訂間奏貼圖（唯讀，不掛 PIN，同 /background 先例）───
app.get('/typewriter-sticker/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const stickersDir = path.join(dataDir, 'typewriter-stickers');
  const stickerPath = path.resolve(stickersDir, safeName);
  if (!stickerPath.startsWith(stickersDir + path.sep)) {
    return res.status(400).json({ error: '無效的檔案名稱' });
  }
  res.sendFile(stickerPath, (err) => {
    if (err) {
      if (!res.headersSent) res.status(404).json({ error: '貼圖不存在' });
    }
  });
});

// ─── Socket.io 即時通訊 ───
const socketHandler = require('./routes/socket-handler');
const usageTelemetry = require('./services/usage-telemetry');
// Mac 內測版的自動診斷回報：非 Mac 內測版時 attach 直接回 false，什麼都不包。
const macBetaDiagnostics = require('./services/mac-beta-diagnostics');
macBetaDiagnostics.attachToUsageTelemetry(usageTelemetry);
const { consumeUpdateResultMarker, getProgress: getUpdateProgress } = require('./services/app-updater-v2');
const { createLiveLock } = require('./services/live-safety-lock');
const { attachLiveSafetyCoordinator } = require('./services/live-safety-coordinator');
const desktopLiveSafety = process.env.ELITESAND_SHELL === '1' && !!process.parentPort;
const socketApi = socketHandler(io, {
  christmasEvent: CHRISTMAS_HELD ? null : christmasEvent,
  songKeys,
  getPracticeCleanupClaims: practiceGuideService.getCleanupClaims,
  onTrackPlayback: (trackId, stillCurrent) => {
    // 先完成播放事件，下一輪才查曲庫與快取。
    setImmediate(() => {
      try {
        const state = songKeys.ensure(trackId, { notifyFailure: false, stillCurrent });
        if (state.status === 'failed') log.warn(`播放時無法排入歌曲調性分析 (${state.code})`);
      } catch (err) {
        log.warn(`播放時無法排入歌曲調性分析: ${err.message}`);
      }
    });
  },
  createLiveSafety: desktopLiveSafety ? (previousSessionWasActive) => createLiveLock({
    profileDirectory: dataDir,
    previousSessionWasActive,
    previousShutdownWasUnclean: startupSession.wasClean !== true || startupSession.unavailable === true,
    previousShutdownWasClean: startupSession.previousCleanlyClosed === true,
  }) : null,
});
const { setLiveSafetyLock, finishProtectedShutdown } = require('./services/live-safety-runtime');
setLiveSafetyLock(socketApi.liveSafety);
app.locals.cardVaultChanged = () => require('./utils/socket-broadcast').emitToControlClients(io, 'practice-card:changed', { action: 'restore' });
app.locals.isPlaybackActive = () => socketApi.isPlaybackActive();
app.locals.notifyTypewriterStickersChanged = () => {
  require('./utils/socket-broadcast').emitToAccessRooms(io, 'typewriter-stickers:changed', null, null);
};

// ─── Twitch：本機 Device Code Flow + EventSub WebSocket ───
// 未填 twitchClientId 時 service 保持閒置，零外連；設定後才會在登入成功後建立 EventSub。
const { TwitchService } = require('./services/twitch-service');
// OBS 觀眾演出：共用一條佇列，畫面在歌詞來源或獨立的觀眾演出來源呈現。
// 斗內來源（nekolive，下方建立）：斗內演出開關一改就重新決定要不要輪詢。
const { emitOverlayEvent, emitBoards } = require('./routes/handlers/overlay-show');
let audience;
let nekolive = null;
const overlayShow = require('./services/overlay-show').createOverlayShow({
  designs: require('./services/alert-designs'),
  getLocale: socketApi.getPanelLocale,
  emit: (event, payload, output) => emitOverlayEvent(io, event, payload, output),
  // 匿名統計（EULA §7.9(b)，2.4.0 起）：真的有訂閱／揪團／斗內排進演出；試播不算
  onRealShow: (kind) => usageTelemetry.recordFeature(kind === 'donation' ? 'donation_show' : 'alert_show'),
  onSettingsChange: (settings) => {
    io.emit('overlay-show:settings', settings);
    audience?.refresh();
    nekolive?.syncPolling();
  },
});
socketApi.setOverlayShow(overlayShow);
audience = require('./services/audience').createAudience({
  show:overlayShow, designs:require('./services/alert-designs'), getLocale:socketApi.getPanelLocale,
  emit:(output, view) => emitBoards(io,output,view),
  changed:(event={}) => require('./utils/socket-broadcast').emitToControlClients(io,'audience:changed',event),
  sync:refreshType => {
    nekolive?.syncPolling();
    twitch.syncAudienceSubscriptions(refreshType).catch(error => audience.fault(error));
  },
});
app.get('/alert-show/scenes/:token',requireMediaAccess,(req,res) => {
  res.set('Cache-Control','no-store');
  const scene = audience.scene(req.params.token);
  return scene ? res.json(scene) : res.sendStatus(404);
});
require('./utils/exit-hooks').onExit(() => audience.close());
let retiredEventCleanup = null;
let christmasReward = null;
let cardTwitch;
const twitch = new TwitchService({
  config,
  onStreamOnline: (event) => socketApi.startTwitchSession(event),
  onStreamOffline: (event) => socketApi.stopTwitchSession(event),
  onRaid: (event) => overlayShow.handleRaid(event),
  onSupport: (event) => overlayShow.handleSupport(event),
  isFollowEnabled: () => overlayShow.getSettings().alerts.followEnabled || audience.needs('follow'),
  isAudienceEnabled: type => audience.needs(type),
  onAudienceEvent: event => audience.ingest(event),
  onSongRequest: (request) => socketApi.dispatchTwitchSongRequest(request),
  onSongRequestExpired: (requestId) => socketApi.expireTwitchSongRequest(requestId),
  onSongRequestCanceled: (requestId) => socketApi.cancelTwitchSongRequest(requestId),
  onSongRequestClosedExternally: (payload) => socketApi.closeTwitchSongRequestExternally(payload),
  onRequestSettingsChange: (settings) => socketApi.persistTwitchRequestSettingsFromService(settings),
  onPanelAction: (action) => socketApi.dispatchTwitchAdminAction(action),
  onPendingRequestsChanged: () => socketApi.broadcastTwitchRequests(),
  onPendingStorageFailure: () => require('./utils/socket-broadcast').emitToControlClients(io, 'server:alert', {
    type: 'warning', code: 'TWITCH_PENDING_SAVE_FAILED',
  }),
  onHistoryChanged: (entries) => socketApi.broadcastTwitchHistory(entries),
  onStatusChange: (status) => {
    socketApi.recordTwitchStatus(status);
    audience.twitchChanged(status);
    cardTwitch?.sync();
    if (status.authorized && status.connected) retiredEventCleanup?.run();
    if (status.authorized) christmasReward?.sync();
  },
  getPlaybackSnapshot: () => socketApi.getState(),
  songKeys,
});
socketApi.setTwitchService(twitch);
attachLiveSafetyCoordinator(socketApi.liveSafety, process.parentPort, socketApi, () => twitch.refreshLiveState());

// Campaign modules stay archived. Only pause/refund rewards that this app
// previously created; never recreate a missing expired reward or touch records.
retiredEventCleanup = require('./services/retired-event-cleanup').createRetiredEventCleanup({ twitch });
// 平安夜（蠟燭頻道點數兌換）已關閉：isActive 恆回 false，不會在 Twitch 建立或開放兌換項目；
// 若過去曾建過，仍會沿用既有機制在連上 Twitch 時自動暫停並退費。
christmasReward = require('./services/christmas-reward').createChristmasReward({
  twitch,
  isActive: () => false,
  trigger: socketApi.triggerChristmasCandle,
  getLocale: socketApi.getPanelLocale,
  canReceiveRedemptions: () => twitch.rewardSubscriptionReady,
  publish: (settings) => require('./utils/socket-broadcast').emitToControlClients(io, 'christmas:candle:settings', settings),
});
socketApi.setChristmasReward(christmasReward);
twitch.setRedemptionInterceptor(retiredEventCleanup.handleRedemption);
twitch.addRedemptionInterceptor(christmasReward.handleRedemption);
cardTwitch = require('./services/practice-card-twitch').install(twitch);
app.use('/api/audience',require('./routes/api/audience').createRouter({audience, show:overlayShow, twitch, campaigns:seasonalRoutes}));
app.use(require('./routes/twitch-auth')(twitch));
twitch.start();

// ─── 斗內來源：NekoLive（只讀斗內紀錄，不碰金流；token 只存 data/nekolive-auth.json，Windows 桌面版加密成 .sealed）───
nekolive = require('./services/nekolive-service').createNekoliveService({
  onDonation: (event) => overlayShow.handleDonation(event),
  onCampaignDonation: christmasEvent.isActive() ? socketApi.addChristmasDonation : null,
  onRecoverDonation: event => audience.recoverDonation(event),
  isEnabled: () => christmasEvent.isActive() || !!overlayShow.getSettings().donations?.enabled || audience.needs('donation'),
  onStatus: (status) => require('./utils/socket-broadcast').emitToControlClients(io, 'nekolive:status', status),
});
app.use(require('./routes/nekolive-auth')(nekolive, { getPort: () => server.address()?.port || Number(PORT) }));
nekolive.start();
require('./utils/exit-hooks').onExit(() => nekolive.stop());
app.locals.getFeedbackAppSummary = () => {
  const display = socketApi.getFeedbackDisplaySummary?.() || {};
  const neko = nekolive?.status?.();
  const nekoliveState = neko?.connected ? (neko.needsReauth ? 'needs_reauth' : 'connected') : 'disconnected';
  const yt = require('./services/player-account').getActive()?.publicStatus?.();
  return {
    lyricTemplate: display.lyricTemplate || '',
    setlistLayout: display.setlistLayout || '',
    setlistDisplayMode: display.setlistDisplayMode || 'full',
    nekoliveState,
    youtubeAccountBackup: yt?.signedIn ? 'active' : 'inactive',
  };
};
// 活動已結束：僅於 Twitch 完成授權並連線時（上方 onStatusChange）執行舊獎勵暫停與退款，避免未連線或授權失效時背景輪詢。
require('./utils/exit-hooks').onExit(() => { retiredEventCleanup.stop(); christmasReward.stop(); twitch.stop(); });

// ─── 公開點歌頁：向外連到 Cloudflare 中繼（docs/PUBLIC-SONG-REQUEST-PLAN.md）───
// 未在面板啟用，或 songRequestRelayUrl 空白／非 HTTPS 時保持閒置，零外連。
const { SongRequestRelayService } = require('./services/song-request-relay-service');
const { buildTrackFromEntry } = require('./routes/handlers/library');
const songRequestRelay = new SongRequestRelayService({
  config,
  buildTrackFromEntry,
  onSongRequest: (request) => socketApi.dispatchPublicSongRequest(request),
  onPendingRequestsChanged: () => socketApi.broadcastPublicRequests(),
  onStatusChange: (status) => socketApi.recordPublicRequestStatus(status),
  // code review 2026-09-15：待處理清單滿了會無聲丟棄觀眾的請求（觀眾端已經看到
  // 「已送出」），至少讓主播在面板上看到一次警告，知道要去清一下待處理清單。
  onQueueFull: () => reportStorageError({ area: '公開點歌', message: '待處理清單已滿，新的點歌請求已被忽略，請先處理現有請求' }),
  onPendingStorageFailure: () => require('./utils/socket-broadcast').emitToControlClients(io, 'server:alert', {
    type: 'warning', code: 'PUBLIC_REQUEST_PENDING_SAVE_FAILED',
    area: '公開點歌', message: '待處理清單變更未儲存，請檢查磁碟空間與資料夾寫入權限',
  }),
});
socketApi.setSongRequestRelayService(songRequestRelay);
songRequestRelay.start();
require('./utils/exit-hooks').onExit(() => songRequestRelay.stop());

// 公告抓取延後到伺服器啟動後背景執行；離線、逾時或格式錯誤都只記錄並沿用快取。
require('./services/announcement-service').startBackgroundRefresh();

// ─── 統一優雅關閉（安全更新與 Ctrl+C 共用）───
let shutdownPromise = null;
async function gracefulShutdown({ reason = 'signal', exitCode = 0 } = {}) {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    log.info(`開始優雅關閉：${reason}`);
    // 必須是第一件事：下面有 8 秒硬退保底，放後面的話「優雅關閉自己卡住」會被
    // 下次啟動誤判成當機。標記只寫一個小檔案，不會拖慢關閉。
    try { require('./services/session-marker').markClean(reason); } catch (err) { log.warn(`關閉標記失敗：${err.message}`); }
    require('./services/ai-separation-bundle').cancelBundle();
    require('./services/ai-runtime-provider').stopInstallSteps();
    if (process.platform === 'win32') {
      try { require('./services/align-model-jobs').beginShutdown(); } catch (_) { log.warn('精準對時關閉失敗'); }
    }
    try { await require('./services/audio-processor').shutdownImports(); } catch (err) { log.warn(`匯入關閉失敗：${err.message}`); }
    try { require('./services/state-store').saveNow(); } catch (err) { log.warn(`狀態 flush 失敗：${err.message}`); }
    try { require('./services/library-store').saveNow(); } catch (err) { log.warn(`媒體庫 flush 失敗：${err.message}`); }
    try { require('./services/saved-playlists').saveNow(); } catch (err) { log.warn(`歌單 flush 失敗：${err.message}`); }
    try { require('./services/bgm-playlist').saveNow(); } catch (err) { log.warn(`BGM 清單 flush 失敗：${err.message}`); }
    try { require('./services/song-notes').saveNow(); } catch (err) { log.warn(`歌曲筆記 flush 失敗：${err.message}`); }
    // library 落盤後 durable entry 會讓 state 從 crash-safe full fallback 收斂成 compact reference；
    // 關閉流程不可等 800ms debounce，這裡立即做第二次 state flush。
    try { require('./services/state-store').saveNow(); } catch (err) { log.warn(`狀態二次 flush 失敗：${err.message}`); }
    // 登入剛換過、背景加密還沒做完的話給它一點時間收尾；沒做完也沒關係，明文檔還在，下次啟動接著做。
    try { await require('./services/credential-vault').getCredentialVault().flush(1500); } catch (err) { log.warn(`登入資料保存收尾失敗：${err.message}`); }
    try { songRequestRelay.stop({ retryUnsavedPending: true }); } catch (err) { log.warn(`公開點歌頁中繼關閉失敗：${err.message}`); }
    try { practiceGuideService.dispose(); } catch (err) { log.warn(`練唱分析關閉失敗：${err.message}`); }

    const forceTimer = setTimeout(() => {
      log.warn('優雅關閉逾時，強制關閉剩餘連線');
      // io.close() 的 callback 在殘留 socket 卡住時可能永不回呼；先強制中斷所有
      // socket，再關 HTTP 連線，讓下面兩個 await 都能解開。
      try { io.disconnectSockets?.(true); } catch (_) { /* best effort */ }
      try { server.closeAllConnections?.(); } catch (_) { /* best effort */ }
    }, 5000);
    forceTimer.unref?.();

    // 絕對保底：即使 io.close/server.close 的 callback 永遠不回呼，也必須讓行程退出。
    // 否則桌面殼 kill 子行程失敗時會留下仍在 listening 的孤兒 server——下次啟動被
    // 當成健康實例重用（ownsServer=false），使用者就再也關不掉程式。狀態在上面已同步
    // flush，這裡硬退不會遺失資料。
    const hardExitTimer = setTimeout(() => {
      try { log.warn('優雅關閉未於時限內完成，強制結束行程'); } catch (_) { /* logger 可能已關 */ }
      process.exit(exitCode);
    }, 8000);
    hardExitTimer.unref?.();

    try { await christmasReward.shutdown(); } catch (err) { log.warn(`平安夜兌換關閉失敗：${err.message}`); }
    try {
      await require('./services/practice-card-shows').getCardShows()?.dispose();
      await cardTwitch.shutdown();
    } catch { log.warn('秀卡點數暫停失敗'); }
    try { await twitch.shutdown(); } catch (err) { log.warn(`Twitch 關閉失敗：${err.message}`); }
    await new Promise((resolve) => {
      try { io.close(() => resolve()); } catch (_) { resolve(); }
    });
    if (server.listening) {
      await new Promise((resolve) => {
        try { server.close(() => resolve()); } catch (_) { resolve(); }
      });
    }
    // Connected prompters can submit notes after the first flush. Persist only
    // the outstanding batch now that both transports have closed.
    try {
      if (require('./services/song-notes').saveNow({ pendingOnly: true }) === false) throw new Error('SONG_NOTES_SHUTDOWN_SAVE_FAILED');
    } catch (_) { log.warn('[SONG_NOTES_SHUTDOWN_SAVE_FAILED] 歌曲筆記最後變更未存檔'); }
    clearTimeout(forceTimer);
    clearTimeout(hardExitTimer);
    // Both transports have closed. Flush the current Player Mode snapshot once
    // if its normal debounce has not fired, without rewriting a clean store.
    try {
      if (socketApi.playerMode.flushPendingSave() === false) throw new Error('PLAYER_MODE_SHUTDOWN_SAVE_FAILED');
    } catch (_) {
      log.warn('[PLAYER_MODE_SHUTDOWN_SAVE_FAILED] 播放模式最後變更未存檔');
    }
    await shutdownLogger();
    try { finishProtectedShutdown({ reason }); }
    catch (err) { log.warn(`直播安全鎖關閉記錄失敗：${err.message}`); }
    process.exit(exitCode);
  })();
  return shutdownPromise;
}

app.set('gracefulShutdown', gracefulShutdown);
process.on('SIGINT', () => { gracefulShutdown({ reason: 'SIGINT', exitCode: 0 }); });
process.on('SIGTERM', () => { gracefulShutdown({ reason: 'SIGTERM', exitCode: 0 }); });
// Windows 直接關掉命令列視窗（npm start）時 Node 收到的是 SIGHUP、Ctrl+Break 是 SIGBREAK；
// 不接的話行程被直接結束，下次啟動會誤報「上次未正常關閉」。
process.on('SIGHUP', () => { gracefulShutdown({ reason: 'SIGHUP', exitCode: 0 }); });
if (process.platform === 'win32') process.on('SIGBREAK', () => { gracefulShutdown({ reason: 'SIGBREAK', exitCode: 0 }); });
attachParentShutdown({
  onShutdown: () => gracefulShutdown({ reason: 'parent-message', exitCode: 0 }),
  onError: (err) => log.error(`Parent shutdown failed: ${err.message}`, err),
});
// Electron's update gate talks to this server only through the utility-process
// parentPort. This has no HTTP/Socket.io surface and the P4 provider is an
// offline fake until the later, separately-gated Cloudflare wiring phase.
const sharedUpdateProvider = createCloudflareUpdateProvider();
attachStartupUpdateCoordinator({
  provider: sharedUpdateProvider,
  // Read-only: lets the Electron host poll a cold-start progress window while
  // 'accept-incremental' blocks on the download. Same snapshot the running
  // panel's manual update modal already reads.
  getProgress: () => { try { return getUpdateProgress(); } catch (_) { return null; } },
  onError: (err) => log.error(`Startup update coordinator failed: ${err.message}`, err),
});
// AI storage: the desktop asks for the components' own checks before the user
// may delete a second copy (private parentPort channel, no HTTP surface).
require('./services/ai-storage-verify').attachAiStorageVerifyCoordinator({
  onError: (err) => log.error(`AI storage verification failed: ${err.message}`, err),
});
// Independent channel for the running panel's manual "check for update"
// button: safe to call repeatedly post-boot, and never touches the startup
// defer-cooldown store (see manual-update-check-coordinator.js header).
attachManualUpdateCheckCoordinator({
  provider: sharedUpdateProvider,
  onError: (err) => log.error(`Manual update check coordinator failed: ${err.message}`, err),
});

// ─── Stream Deck / 全域快捷鍵 HTTP API ───
// 支援 GET 與 POST，方便 Stream Deck「開啟網址」動作與 curl 腳本直接呼叫
// 範例：
//   http://localhost:3000/api/deck/play-toggle   播放/暫停
//   http://localhost:3000/api/deck/next          下一首
//   http://localhost:3000/api/deck/prev          上一首
//   http://localhost:3000/api/deck/hide-toggle   緊急隱藏歌詞（切換）
//   http://localhost:3000/api/deck/offset-plus?ms=100   歌詞提前 0.1s
//   http://localhost:3000/api/deck/offset-minus?ms=500  歌詞延後 0.5s
//   http://localhost:3000/api/deck/offset-reset  重置偏移
//   http://localhost:3000/api/deck/metronome-toggle     前奏倒數開關
//   http://localhost:3000/api/deck/style?name=rock      切換風格
//   http://localhost:3000/api/deck/state          查詢目前狀態（JSON）
//
// 設定 PIN 後，Deck 指令也需要驗證（同網段誰都能打這些網址，等於繞過面板的 PIN 保護）。
// Stream Deck 的「開啟網址」動作通常無法自訂 Header，所以除了 X-Pin header，
// 也接受 URL 上直接帶 ?pin=1234（見 require-pin.js）。
//
// 注意：requirePin 內層先過 requireControlAccess，所以「?pin= 就能用」只對
// **跟本程式同一台機器**的 Stream Deck 成立。跑在另一台電腦上的 Stream Deck
// 現在還需要 X-Elitesand-Controller（裝置配對取得），而「開啟網址」動作帶不了
// 這個標頭——區網 Stream Deck 已不是支援情境，別再照這段註解假設它能用。
const handleDeckCommand = (req, res) => {
  const action = req.params.action;
  const params = { ...req.query, ...(req.body || {}) };
  if (params.ms !== undefined) params.ms = Number(params.ms);
  try {
    const result = socketApi.command(action, params);
    if (result.ok) usageTelemetry.markCoreUsed().catch((error) => log.warn(`匿名使用統計標記失敗：${error.message}`));
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    log.error(`Deck 指令錯誤: ${action}`, err);
    res.status(500).json({ ok: false, message: err.message });
  }
};
app.get('/api/deck/:action', requirePin, handleDeckCommand);
app.post('/api/deck/:action', requirePin, handleDeckCommand);

// ─── 更新檢查（GitHub Releases）───
// 未在 server/config.js 設定 updateCheckRepo 時，永遠回傳 enabled:false，零網路請求
const { checkForUpdate } = require('./services/update-checker');
app.get('/api/update-check', async (req, res) => {
  try {
    const result = await checkForUpdate({ force: req.query.force === '1' });
    res.json(result);
  } catch (err) {
    // 理論上 checkForUpdate 內部已處理所有錯誤，這裡是最後防線
    log.warn(`更新檢查路由錯誤: ${err.message}`);
    res.json({ enabled: false, hasUpdate: false, error: err.message });
  }
});

// ─── Error Handling Middleware ───
app.use((err, req, res, next) => {
  const safeUrl = req.originalUrl.replace(/([?&](?:pin|source|pair|token)=)[^&]*/gi, '$1[REDACTED]');
  log.error(`未處理的錯誤: ${req.method} ${safeUrl}`, err);
  if (err && (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT')) {
    return res.status(413).json({ error: '請求內容超過允許大小' });
  }
  // multer fileFilter 拒絕不支援的副檔名時會標 err.status = 400；訊息只回顯副檔名
  // 字串（無 HTML/腳本注入面），可安全直接回傳給前端顯示。
  if (err && err.status === 400) {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: '伺服器內部錯誤' });
});

// ─── Start Server ───
server.listen(PORT, '0.0.0.0', () => {
  if (shellHealthKey) {
    try { process.parentPort?.postMessage({ type: SHELL_SERVER_LISTENING }); }
    catch (_) { /* The shell also polls if the startup hint cannot be delivered. */ }
  }
  log.info(`Elitesand Pro 伺服器已啟動 (port: ${PORT})`);
  log.info('╔══════════════════════════════════════════╗');
  log.info('║            🎤 Elitesand Pro              ║');
  log.info('╠══════════════════════════════════════════╣');
  log.info(`║  控制面板: http://localhost:${PORT}            ║`);
  log.info(`║  手機遙控: http://localhost:${PORT}/controller ║`);
  log.info(`║  OBS 歌詞: http://localhost:${PORT}/display    ║`);
  log.info(`║  OBS 歌單: http://localhost:${PORT}/setlist    ║`);
  // Installer 啟動後將過舊 yt-dlp 安全更新至 Nightly，完成後才啟動相容性探測。
  require('./services/ytdlp-updater').ensureNightlyChannel()
    .catch((error) => log.warn(`yt-dlp nightly 切換失敗：${error.message}`))
    .finally(() => ytdlpCompatibility.scheduleProbe());
  // OBS 啟動頁：把「目前實際聽的 port」寫進 data/obs-sources/*.html，OBS 端從此不綁 port。
  try {
    const launchers = require('./services/obs-launcher').writeLaunchers({ port: server.address()?.port || PORT });
    log.info(`OBS 啟動頁已就緒: ${launchers.dir}`);
  } catch (error) { log.warn(`OBS 啟動頁產檔失敗：${error.message}`); }
  // 上一輪更新（若有）留在安裝目錄的結果標記檔，讀到就當場消費掉：可攜版／
  // 開發環境沒有 ELITESAND_INSTALL_ROOT 會直接跳過，不影響一般啟動。
  try { consumeUpdateResultMarker(); } catch (error) { log.warn(`更新結果標記讀取失敗：${error.message}`); }
  // 匿名日彙總（EULA §7.9(i)(k)(l)）：上次是否正常關閉、電腦等級與安裝天數。排到下一輪事件
  // 迴圈才做，不擋啟動；兩個函式本身都不會丟例外。
  setImmediate(() => {
    usageTelemetry.recordStartup(startupSession);
    usageTelemetry.recordEnvironment();
  });
  usageTelemetry.start().catch((error) => log.warn(`匿名使用統計啟動失敗：${error.message}`));
  macBetaDiagnostics.start().catch(() => { /* 診斷回報失敗不影響啟動 */ });
  log.info('╚══════════════════════════════════════════╝');

  // 清洗規則改進後，背景把歌曲庫已存的歌詞照新規則重洗一次（做過就有標記檔，不會重跑）。
  setTimeout(() => {
    const { LyricsEngine } = require('./services/lyrics-engine');
    require('./services/lyrics-reclean').recleanLibrary({
      libraryStore: require('./services/library-store'),
      parse: (raw, type) => LyricsEngine.parseByType(raw, type),
      onUpdated: (id, lines, previous) => socketApi.replaceTrackParsedLyrics(id, lines, previous),
      isPlaceholder: (raw, type) => LyricsEngine.isNoLyricsPlaceholder(raw, type),
      onCleared: (id) => io.emit('library:lyrics-updated', { trackId: id, hasLyrics: false, lyricsType: null, lyricsSuspect: false }),
      manual: {
        list: () => socketApi.listManualLyrics(),
        replace: (id, lines, expected) => socketApi.replaceManualParsedLyrics(id, lines, expected),
      },
      log,
      markerFile: path.join(dataDir, 'lyrics-reclean.json'),
    }).then((changed) => {
      if (changed.length) log.info(`歌詞重洗完成：${changed.length} 首`);
    }).catch((error) => log.warn(`歌詞重洗失敗：${error.message}`));
  }, 5000).unref?.();

  // 可攜版啟動器會設 OPEN_BROWSER=1：伺服器就緒後自動以預設瀏覽器開啟控制面板。
  // 由 Node 端開啟（而非啟動器用 PowerShell 輪詢）有兩個好處：
  //   1. 時機精準——此處保證伺服器已在聽，瀏覽器一開就連得上，不會出現「無法連線」。
  //   2. 啟動器維持「純 cmd、不含 PowerShell/網路請求」→ 不會被防毒誤判刪除（實測會）。
  // 僅在明確設了 OPEN_BROWSER 時才開，正常 npm start / 開發模式不受影響。
  if (process.env.OPEN_BROWSER === '1') {
    const url = `http://localhost:${PORT}/panel`;
    require('child_process').exec(`start "" "${url}"`, (err) => {
      if (err) log.warn(`自動開啟瀏覽器失敗，請手動開啟 ${url}（${err.message}）`);
    });
  }
});

module.exports = { app, server, io, gracefulShutdown };
