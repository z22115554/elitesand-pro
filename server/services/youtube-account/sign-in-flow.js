'use strict';

/**
 * Sign-in window: an installed Chromium-family browser, started as a separate
 * process with a dedicated profile inside the app's data directory, driven
 * only through browser-level DevTools-protocol commands:
 *
 *   Target.getTargets   – which URLs the window shows (no page is attached)
 *   Storage.getCookies  – cookie jar; filtered to youtube.com immediately
 *   Browser.close       – shut the browser down when done
 *
 * The user types their credentials into Google's own page; nothing here
 * types, reads page content, or runs script in the page.
 *
 * The DevTools endpoint is on a port the OS picks (read back from the
 * DevToolsActivePort file). Chromium binds it to 127.0.0.1 and we only ever
 * connect to 127.0.0.1. It exists only while the browser runs, and every exit
 * path of runSignInFlow() ends the browser process.
 */

const fs = require('fs');
const net = require('net');
const { execFile } = require('child_process');
const path = require('path');
const { createOwnedProcessManager } = require('../../utils/owned-process');
const { onExit } = require('../../utils/exit-hooks');
const { connectCdp } = require('./cdp-client');
const { filterCookies, isYouTubeCookieDomain, defaultSignedInPredicate } = require('./cookies');
const { CODES } = require('./codes');

const DEVTOOLS_PORT_FILE = 'DevToolsActivePort';
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const STARTUP_TIMEOUT_MS = 20000;
const POLL_INTERVAL_MS = 1000;
const SETTLE_MS = 1500;
const EXIT_GRACE_MS = 5000;

function buildDefaultSignInUrl() {
  const next = new URL('https://www.youtube.com/signin');
  next.searchParams.set('action_handle_signin', 'true');
  next.searchParams.set('app', 'desktop');
  next.searchParams.set('next', 'https://music.youtube.com/');
  const url = new URL('https://accounts.google.com/ServiceLogin');
  url.searchParams.set('service', 'youtube');
  url.searchParams.set('ltmpl', 'music');
  // passive=true: an already signed-in profile goes straight through, which
  // is what makes re-sign-in with the kept profile complete at once.
  url.searchParams.set('passive', 'true');
  url.searchParams.set('continue', next.toString());
  return url.toString();
}

const DEFAULT_SIGN_IN_URL = buildDefaultSignInUrl();

let sharedProcessManager = null;
function processManager() {
  sharedProcessManager ||= createOwnedProcessManager();
  return sharedProcessManager;
}

function delay(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return; }
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); }
    signal?.addEventListener('abort', done, { once: true });
  });
}

function parsePortFile(text) {
  const lines = String(text || '').split(/\r?\n/);
  const port = Number(lines[0]);
  const browserPath = String(lines[1] || '').trim();
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (!/^\/devtools\/browser\/[A-Za-z0-9-]{1,64}$/.test(browserPath)) return null;
  return { port, browserPath };
}

function portIsClosed(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(true));
  });
}

/**
 * If our dedicated profile still has a live DevTools endpoint (the server was
 * hard-killed during a sign-in), ask that browser to close. Only the exact
 * endpoint path from the profile's own port file is contacted, so a stale
 * file can never reach an unrelated program that reuses the port.
 * @returns {Promise<'none'|'stale'|'closed'|'still-running'>} never throws
 */
async function closeLeftoverBrowser(profileDir, { waitMs = EXIT_GRACE_MS } = {}) {
  const file = path.join(profileDir, DEVTOOLS_PORT_FILE);
  let endpoint = null;
  try { endpoint = parsePortFile(fs.readFileSync(file, 'utf8')); } catch (_) { return 'none'; }
  const removeFile = () => { try { fs.unlinkSync(file); } catch (_) { /* gone */ } };
  if (!endpoint) { removeFile(); return 'stale'; }
  let client;
  try {
    client = await connectCdp(`ws://127.0.0.1:${endpoint.port}${endpoint.browserPath}`, { connectTimeoutMs: 2000 });
  } catch (_) {
    removeFile();
    return 'stale';
  }
  try { await client.send('Browser.close', {}, { timeoutMs: 2000 }); } catch (_) { /* closing drops the socket */ }
  try { client.close(); } catch (_) { /* ignore */ }
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    if (await portIsClosed(endpoint.port)) { removeFile(); return 'closed'; }
    await delay(100);
  }
  return 'still-running';
}

function buildArgs({ profileDir, startUrl, headless, noSandbox }) {
  const args = [
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-background-mode',
    '--disable-extensions',
    '--window-size=520,760',
  ];
  if (noSandbox) args.push('--no-sandbox');
  if (headless) args.push('--headless=new', startUrl);
  else args.push(`--app=${startUrl}`);
  return args;
}

function sanitizeStartUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch (_) {
    return null;
  }
}

// ═══════════════ 兩段式登入（2026-12-05） ═══════════════
// 用遠端除錯模式開的瀏覽器，Google 會直接擋登入（「這個瀏覽器或應用程式可能有安全疑慮」）。
// 所以分兩段：
//   1. 開一般的瀏覽器視窗（不帶 --remote-debugging-port），使用者在 Google 自己的頁面登入，登入好關掉視窗。
//      視窗還開著＝設定檔資料夾被瀏覽器鎖住（Windows：lockfile 打不開；macOS／Linux：SingletonLock 在）。
//   2. 視窗關掉後，用同一個專屬設定檔在背景（無頭）開一次除錯模式，只讀 youtube.com 的 cookie，讀完就關。
//      Google 只在登入當下檢查，之後讀取不會觸發。
// 只碰聲嶼自己的專屬設定檔，不碰使用者平常的瀏覽器。

const READ_BACK_URL = 'https://music.youtube.com/';
const READ_BACK_TIMEOUT_MS = 8000; // 讀回只要載入一次 music.youtube.com；沒登入就關了視窗的話不要讓人等太久

/** 瀏覽器還開著這個設定檔嗎（看設定檔資料夾的鎖） */
function profileInUse(profileDir, platform = process.platform) {
  if (platform === 'win32') {
    const lock = path.join(profileDir, 'lockfile');
    if (!fs.existsSync(lock)) return false;
    try { fs.closeSync(fs.openSync(lock, 'r+')); return false; } catch (error) { return error && (error.code === 'EBUSY' || error.code === 'EPERM'); }
  }
  let target;
  try { target = fs.readlinkSync(path.join(profileDir, 'SingletonLock')); } catch (_) { return false; }
  const pid = Number(String(target).split('-').pop());
  if (!Number.isInteger(pid) || pid <= 0) return true;
  try { process.kill(pid, 0); return true; } catch (error) { return error && error.code === 'EPERM'; }
}

// ── 登入完成後自動關視窗（Windows）──
// 沒有除錯連線就看不到頁面內容，但看得到視窗標題：Google 登入成功會轉到 YouTube Music，標題變成「YouTube Music」。
// 每隔幾秒問一次這個設定檔的瀏覽器主行程的視窗標題；看到就用一般的關閉（等同按 X，不強制結束），
// 讓瀏覽器正常存好 cookie 再退出。macOS／Linux 沒有便宜的做法，照舊由使用者自己關。
const TITLE_POLL_MS = 3000;
const SIGNED_IN_TITLE_RE = /YouTube Music/i;

function runPowerShell(script, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: timeoutMs }, (error, stdout) => resolve(error ? '' : String(stdout || '')));
  });
}

/** Windows：這個設定檔的瀏覽器主行程（不含 --type= 子行程）的 pid 與視窗標題 */
async function browserWindowsForProfile(profileDir) {
  // -like 的萬用字元與引號換成 ?（只會讓比對更寬，不會比對錯設定檔：路徑本身夠獨特）
  const needle = String(profileDir).replace(/[`'"\[\]*?]/g, '?');
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    "$procs = Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' OR Name='chrome.exe' OR Name='brave.exe' OR Name='chromium.exe'\" | Where-Object { $_.CommandLine -like '*" + needle + "*' -and $_.CommandLine -notlike '*--type=*' }",
    'foreach ($p in $procs) { $g = Get-Process -Id $p.ProcessId; if ($g) { [Console]::Out.WriteLine([string]$p.ProcessId + "`t" + $g.MainWindowTitle) } }',
  ].join('\n');
  const out = await runPowerShell(script);
  return out.split(/\r?\n/).map((line) => line.split('\t')).filter((parts) => /^\d+$/.test(parts[0]))
    .map(([pid, title]) => ({ pid: Number(pid), title: title || '' }));
}

function closeWindowGracefully(pid) {
  return new Promise((resolve) => {
    execFile('taskkill.exe', ['/PID', String(pid)], { windowsHide: true, timeout: 5000 }, () => resolve());
  });
}

function buildInteractiveArgs({ profileDir, startUrl }) {
  return buildArgs({ profileDir, startUrl, headless: false, noSandbox: false })
    .filter((arg) => !arg.startsWith('--remote-debugging-port'));
}

/**
 * 第一段：一般視窗。回傳 null＝使用者把視窗關掉了，可以進第二段；否則回傳結果（失敗、逾時、取消）。
 */
async function runInteractiveWindow({ executablePath, profileDir, url, deadline, startupTimeoutMs, signal, platform, env, emit, findWindows = browserWindowsForProfile, closeWindow = closeWindowGracefully }) {
  const manager = processManager();
  let child;
  try {
    child = manager.spawn(executablePath, buildInteractiveArgs({ profileDir, startUrl: url }), { stdio: 'ignore', windowsHide: false, env });
  } catch (_) {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'spawn-failed' };
  }
  let exitInfo = null;
  child.once('exit', (code, exitSignal) => { exitInfo = { code, signal: exitSignal }; });
  child.once('error', () => { exitInfo ||= { code: -1, signal: null, spawnError: true }; });
  const stopChild = async () => { if (!exitInfo) { try { await manager.terminate(child); } catch (_) { /* best effort */ } } };

  // 等視窗開起來（設定檔被鎖住）。Windows 的啟動器會先以 0 結束、把工作交給真正的瀏覽器，那不算失敗。
  const startupDeadline = Math.min(deadline, Date.now() + startupTimeoutMs);
  while (!profileInUse(profileDir, platform)) {
    if (signal?.aborted) { await stopChild(); return { code: CODES.CANCELLED, reason: 'aborted' }; }
    if (exitInfo?.spawnError) return { code: CODES.BROWSER_FAILED_TO_START, reason: 'spawn-failed' };
    if (exitInfo && (exitInfo.code !== 0 || exitInfo.signal)) return { code: CODES.BROWSER_FAILED_TO_START, reason: 'exited-early' };
    if (Date.now() > startupDeadline) { await stopChild(); return { code: CODES.BROWSER_FAILED_TO_START, reason: 'no-window' }; }
    await delay(200, signal);
  }
  emit('browser-started');

  // 等使用者登入好、把視窗關掉（Windows 看到 YouTube Music 的標題就自己關）
  let nextTitleCheck = Date.now() + TITLE_POLL_MS;
  let closing = false;
  while (profileInUse(profileDir, platform)) {
    if (signal?.aborted) { await stopChild(); return { code: CODES.CANCELLED, reason: 'aborted' }; }
    if (Date.now() > deadline) { await stopChild(); return { code: CODES.TIMED_OUT }; }
    if (platform === 'win32' && !closing && Date.now() >= nextTitleCheck) {
      nextTitleCheck = Date.now() + TITLE_POLL_MS;
      let windows = [];
      try { windows = await findWindows(profileDir); } catch (_) { windows = []; }
      const done = windows.find((w) => SIGNED_IN_TITLE_RE.test(w.title));
      if (done) {
        closing = true;
        emit('signed-in-window-closing');
        try { await closeWindow(done.pid); } catch (_) { /* 使用者還是可以自己關 */ }
      }
    }
    await delay(500, signal);
  }
  emit('window-closed');
  return null;
}

/**
 * @returns {Promise<{code:string, reason?:string, cookies?:object[]}>}
 * Never throws. `cookies` is only present with code 'signed-in'.
 */
async function runSignInFlow(options = {}) {
  // 測試用的無頭模式：照舊用除錯模式從頭走到尾（Google 的登入頁在測試裡用假的）
  if (options.headless === true) return runDebugSession(options);
  const {
    executablePath, profileDir, startUrl = DEFAULT_SIGN_IN_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS, startupTimeoutMs = STARTUP_TIMEOUT_MS,
    signal = null, platform = process.platform, env = process.env, log = null, onEvent = null,
  } = options;
  const url = sanitizeStartUrl(startUrl);
  if (!url || !executablePath || !profileDir) return { code: CODES.INTERNAL_ERROR, reason: 'invalid-arguments' };
  if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };
  const emit = (name) => { try { onEvent?.(name); } catch (_) { /* observer only */ } };
  const deadline = Date.now() + Math.max(1000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  try {
    fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
    if (platform !== 'win32') fs.chmodSync(profileDir, 0o700);
  } catch (_) {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'profile-unavailable' };
  }
  if (await closeLeftoverBrowser(profileDir) === 'still-running') {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'profile-in-use' };
  }

  const first = await runInteractiveWindow({ executablePath, profileDir, url, deadline, startupTimeoutMs, signal, platform, env, emit, ...(options.findWindows ? { findWindows: options.findWindows } : {}), ...(options.closeWindow ? { closeWindow: options.closeWindow } : {}) });
  if (first) {
    try { log?.info?.(`sign-in flow finished: ${first.code}${first.reason ? ` (${first.reason})` : ''}`); } catch (_) { /* optional */ }
    return first;
  }

  // 第二段：背景讀回登入狀態。讀不到＝使用者沒登入就關了視窗
  const read = await runDebugSession({
    ...options, startUrl: READ_BACK_URL, headless: true, testNoSandbox: false,
    timeoutMs: READ_BACK_TIMEOUT_MS, onEvent: (name) => { if (!['browser-started', 'browser-closed', 'launcher-handed-off'].includes(name)) emit(name); },
  });
  if (read.code === CODES.TIMED_OUT) return { code: CODES.CANCELLED, reason: 'window-closed' };
  return read;
}

/**
 * 除錯模式的瀏覽器工作階段（第二段讀回，以及測試用的無頭全程）。
 * @returns {Promise<{code:string, reason?:string, cookies?:object[]}>}
 * Never throws. `cookies` is only present with code 'signed-in' and only
 * holds cookies that passed `cookieDomainFilter`.
 */
async function runDebugSession({
  executablePath,
  profileDir,
  startUrl = DEFAULT_SIGN_IN_URL,
  cookieDomainFilter = isYouTubeCookieDomain,
  isSignedIn = defaultSignedInPredicate,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  startupTimeoutMs = STARTUP_TIMEOUT_MS,
  pollIntervalMs = POLL_INTERVAL_MS,
  settleMs = SETTLE_MS,
  signal = null,
  // Test-only switches. Product code never sets these.
  headless = false,
  testNoSandbox = false,
  // Product gate: only as root on Linux (Chromium refuses to start as root
  // with its sandbox) and only when the caller opts in explicitly.
  allowNoSandboxWhenRoot = false,
  platform = process.platform,
  env = process.env,
  log = null,
  onEvent = null,
} = {}) {
  const url = sanitizeStartUrl(startUrl);
  if (!url || !executablePath || !profileDir) return { code: CODES.INTERNAL_ERROR, reason: 'invalid-arguments' };
  if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };

  const emit = (name) => { try { onEvent?.(name); } catch (_) { /* observer only */ } };
  const started = Date.now();
  const deadline = started + Math.max(1000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  const portFile = path.join(profileDir, DEVTOOLS_PORT_FILE);
  const runningAsRootOnLinux = platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0;
  const noSandbox = (headless === true && testNoSandbox === true)
    || (allowNoSandboxWhenRoot === true && runningAsRootOnLinux);

  try {
    fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
    if (platform !== 'win32') fs.chmodSync(profileDir, 0o700);
  } catch (_) {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'profile-unavailable' };
  }
  // A browser leaked by a hard-killed earlier run would hold the profile
  // (and its debugging port); close it before starting a new one.
  if (await closeLeftoverBrowser(profileDir) === 'still-running') {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'profile-in-use' };
  }

  const manager = processManager();
  let child;
  try {
    child = manager.spawn(executablePath, buildArgs({ profileDir, startUrl: url, headless: headless === true, noSandbox }), {
      // The browser prints its DevTools URL on stderr; never capture it.
      stdio: 'ignore',
      windowsHide: false,
      env,
    });
  } catch (_) {
    return { code: CODES.BROWSER_FAILED_TO_START, reason: 'spawn-failed' };
  }

  let exitInfo = null;
  // Windows 的 Edge／Chrome 常常是「啟動器」：我們開的 msedge.exe 把工作交給另一個行程後立刻以 0 結束，
  // 真正的瀏覽器照常開著（12/5 實測：21ms 就結束，但 DevToolsActivePort 隨後出現）。
  // 在拿到除錯埠之前看到乾淨結束，就當作交棒、繼續等埠；之後判斷視窗還在不在改看除錯連線，不看這個行程。
  let handedOff = false;
  const exited = new Promise((resolve) => {
    child.once('exit', (code, exitSignal) => { exitInfo = { code, signal: exitSignal }; resolve(); });
    child.once('error', () => { exitInfo ||= { code: -1, signal: null, spawnError: true }; resolve(); });
  });
  const removeExitHook = onExit(() => {
    if (exitInfo || !child.pid) return;
    try {
      if (platform === 'win32') child.kill();
      else process.kill(-child.pid, 'SIGKILL');
    } catch (_) { /* already gone */ }
  });

  let client = null;
  let outcome;
  try {
    outcome = await driveBrowser();
  } catch (error) {
    outcome = { code: error && error.code === 'protocol-error' ? CODES.PROTOCOL_ERROR : CODES.INTERNAL_ERROR, reason: error?.reason || 'unexpected' };
  } finally {
    await shutdown();
    removeExitHook();
  }
  try { log?.info?.(`sign-in flow finished: ${outcome.code}${outcome.reason ? ` (${outcome.reason})` : ''}`); } catch (_) { /* logging is optional */ }
  return outcome;

  function exitOutcome() {
    if (exitInfo?.spawnError) return { code: CODES.BROWSER_FAILED_TO_START, reason: 'spawn-failed' };
    const clean = exitInfo && exitInfo.code === 0 && !exitInfo.signal;
    return { code: CODES.CANCELLED, reason: clean ? 'window-closed' : 'browser-exited' };
  }

  async function driveBrowser() {
    // 1. Wait for the DevTools port file.
    let endpoint = null;
    const startupDeadline = Math.min(deadline, Date.now() + startupTimeoutMs);
    while (!endpoint) {
      if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };
      if (exitInfo && !handedOff) {
        if (exitInfo.spawnError) return { code: CODES.BROWSER_FAILED_TO_START, reason: 'spawn-failed' };
        if (exitInfo.code === 0 && !exitInfo.signal) {
          handedOff = true;
          emit('launcher-handed-off');
        } else {
          return { code: CODES.BROWSER_FAILED_TO_START, reason: 'exited-early' };
        }
      }
      if (Date.now() > startupDeadline) {
        return Date.now() > deadline
          ? { code: CODES.TIMED_OUT }
          : { code: CODES.BROWSER_FAILED_TO_START, reason: 'no-debug-port' };
      }
      try { endpoint = parsePortFile(fs.readFileSync(portFile, 'utf8')); } catch (_) { endpoint = null; }
      if (!endpoint) await delay(100, signal);
    }
    emit('browser-started');

    // 2. Connect, loopback only.
    client = await connectCdp(`ws://127.0.0.1:${endpoint.port}${endpoint.browserPath}`);
    emit('protocol-connected');

    // 3. Poll until signed in, cancelled, or timed out.
    let emptyPolls = 0;
    while (true) {
      if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };
      if (exitInfo && !handedOff) return exitOutcome();
      if (Date.now() > deadline) return { code: CODES.TIMED_OUT };
      if (client.closed) {
        // 交棒過的話，連線斷掉就是使用者關了瀏覽器視窗
        if (handedOff) return { code: CODES.CANCELLED, reason: 'window-closed' };
        await Promise.race([exited, delay(1000)]);
        return exitInfo ? exitOutcome() : { code: CODES.PROTOCOL_ERROR, reason: 'disconnected' };
      }

      let pageUrls;
      let cookies;
      try {
        pageUrls = await readPageUrls();
        cookies = await readCookies();
      } catch (error) {
        // A user closing the window races with our command; prefer that reading.
        await Promise.race([exited, delay(500)]);
        if (handedOff && client.closed) return { code: CODES.CANCELLED, reason: 'window-closed' };
        if (exitInfo && !handedOff) return exitOutcome();
        if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };
        throw error;
      }

      if (pageUrls.length === 0) {
        emptyPolls += 1;
        if (emptyPolls >= 2) return { code: CODES.CANCELLED, reason: 'window-closed' };
      } else {
        emptyPolls = 0;
      }

      if (checkSignedIn(cookies, pageUrls)) {
        emit('signed-in-detected');
        await delay(settleMs, signal);
        if (signal?.aborted) return { code: CODES.CANCELLED, reason: 'aborted' };
        let finalCookies = cookies;
        try {
          const again = await readCookies();
          if (checkSignedIn(again, pageUrls)) finalCookies = again;
        } catch (_) { /* keep the first reading */ }
        return { code: CODES.SIGNED_IN, cookies: finalCookies };
      }
      await delay(pollIntervalMs, signal);
    }
  }

  function checkSignedIn(cookies, pageUrls) {
    try {
      return isSignedIn({ cookies: cookies.map((c) => ({ ...c })), pageUrls: [...pageUrls] }) === true;
    } catch (_) {
      return false;
    }
  }

  async function readPageUrls() {
    const result = await client.send('Target.getTargets');
    const infos = Array.isArray(result.targetInfos) ? result.targetInfos : [];
    return infos
      .filter((info) => info && info.type === 'page' && typeof info.url === 'string')
      .map((info) => info.url);
  }

  async function readCookies() {
    const result = await client.send('Storage.getCookies');
    // Filter before anything else sees the reply; the rest is dropped here.
    return filterCookies(result.cookies, cookieDomainFilter);
  }

  async function shutdown() {
    if (client && !client.closed && (!exitInfo || handedOff)) {
      try { await client.send('Browser.close', {}, { timeoutMs: 2000 }); } catch (_) { /* fall through to kill */ }
    }
    try { client?.close(); } catch (_) { /* ignore */ }
    // 交棒過：我們開的行程早就結束了，殺它沒用；照設定檔資料夾找到真正的瀏覽器關掉
    if (handedOff) {
      try { await closeLeftoverBrowser(profileDir); } catch (_) { /* best effort */ }
    }
    if (!exitInfo) await Promise.race([exited, delay(EXIT_GRACE_MS)]);
    if (!exitInfo) {
      try { await manager.terminate(child); } catch (_) { /* best effort */ }
      await Promise.race([exited, delay(EXIT_GRACE_MS)]);
    }
    // Helpers left in the browser's own process group (POSIX only).
    if (platform !== 'win32' && child.pid) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch (_) { /* group already empty */ }
    }
    try { fs.unlinkSync(portFile); } catch (_) { /* removed by the browser */ }
    emit('browser-closed');
  }
}

module.exports = {
  DEFAULT_SIGN_IN_URL,
  DEFAULT_TIMEOUT_MS,
  DEVTOOLS_PORT_FILE,
  runSignInFlow,
  closeLeftoverBrowser,
  parsePortFile,
  buildArgs,
  buildInteractiveArgs,
  profileInUse,
  browserWindowsForProfile,
};
