'use strict';

// End to end against the REAL mechanism: a real Chromium process, the real
// DevTools protocol, a tiny local HTTP "sign-in" page that sets cookies.
// Only the start URL, the cookie-domain filter and the signed-in predicate
// are injected. Headless + --no-sandbox are test-only switches.
// Run with TMPDIR=/dev/shm; no network is needed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ytacct-e2e-'));
for (const [name, directory] of Object.entries({
  ELITESAND_DATA_DIR: 'data', ELITESAND_LOGS_DIR: 'logs', ELITESAND_DOWNLOADS_DIR: 'downloads',
})) process.env[name] = path.join(runtime, directory);
test.after(() => { require('../server/utils/safe-remove').safeRemove(runtime); });
const DATA_DIR = process.env.ELITESAND_DATA_DIR;
const LOGS_DIR = process.env.ELITESAND_LOGS_DIR;

const { createYouTubeAccount } = require('../server/services/youtube-account');
const { findRecentLogs, createDiagnosticBundle } = require('../server/services/diagnostic-bundle');
const { buildReport } = require('../server/services/feedback-report');
const AdmZip = require('adm-zip');

const CHROMIUM = ['/opt/pw-browsers/chromium', process.env.ELITESAND_TEST_CHROMIUM].find((p) => p && fs.existsSync(p));
const skip = CHROMIUM ? false : 'Chromium for tests is not installed';

const secret = (label) => `${label}${crypto.randomBytes(12).toString('hex')}`;
const VALUES = {
  LOGIN_INFO: secret('li'), SAPISID: secret('sa'), PREF: secret('pf'), HID: secret('hd'), FOREIGN: secret('fx'),
};
const ALL_SECRETS = () => Object.values(VALUES);

let server; let port;
test.before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const html = (body) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<!doctype html><title>t</title>${body}`); };
    // Host "localhost": a different cookie domain that must be filtered out.
    if (url.pathname === '/start') {
      res.writeHead(302, { 'Set-Cookie': `FOREIGN=${VALUES.FOREIGN}; Path=/`, Location: `http://127.0.0.1:${port}/signin` });
      return res.end();
    }
    if (url.pathname === '/signin') {
      res.setHeader('Set-Cookie', `PREF=${VALUES.PREF}; Path=/`);
      return html('<p>sign in</p><script>setTimeout(() => { location.href = "/complete"; }, 700);</script>');
    }
    if (url.pathname === '/complete') {
      res.writeHead(302, {
        'Set-Cookie': [`LOGIN_INFO=${VALUES.LOGIN_INFO}; Path=/; HttpOnly`, `SAPISID=${VALUES.SAPISID}; Path=/; Max-Age=86400`, `HID=${VALUES.HID}; Path=/; HttpOnly`],
        Location: '/music',
      });
      return res.end();
    }
    if (url.pathname === '/music') return html('<p>music</p>');
    if (url.pathname === '/leftover') return html('<script>onload = () => fetch("/leftover-ready")</script>');
    if (url.pathname === '/leftover-ready') { res.writeHead(204); return res.end(); }
    if (url.pathname === '/never') return html('<p>waiting forever</p>');
    res.writeHead(404); res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
test.after(() => new Promise((resolve) => server.close(resolve)));

const onlyLoopbackHost = (domain) => domain === '127.0.0.1';
const signedInHere = ({ cookies, pageUrls }) => {
  const names = new Set(cookies.map((c) => c.name));
  return names.has('LOGIN_INFO') && names.has('SAPISID') && pageUrls.some((u) => new URL(u).pathname === '/music');
};

// Test-only settings are construction-time (signIn() does not accept them).
function makeAccount(dataDir = DATA_DIR, signInOverrides = {}) {
  return createYouTubeAccount({
    dataDir,
    // The synthetic profile is rooted in the test sandbox, never in the user's home.
    env: process.platform === 'win32' ? { ...process.env, USERPROFILE: runtime } : process.env,
    cookieDomainFilter: onlyLoopbackHost,
    signInDefaults: {
      executablePath: CHROMIUM, headless: true, testNoSandbox: true,
      isSignedIn: signedInHere, pollIntervalMs: 250, settleMs: 200,
      startUrl: `http://127.0.0.1:${port}/never`,
      ...signInOverrides,
    },
  });
}

function browserPids(profileDir, mainOnly = false) {
  if (process.platform === 'win32') {
    assert.ok(profileDir.startsWith(runtime + path.sep));
    // /proc is Linux-only. Only return IDs for this Chromium executable and this unique test profile.
    const query = [
      "$ErrorActionPreference = 'Stop'",
      "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='chrome-headless-shell.exe' OR Name='msedge.exe'\" |",
      "Where-Object { $_.ExecutablePath -eq $env:TEST_BROWSER_FILE -and $_.CommandLine -and",
      "$_.CommandLine.Replace('\"','').Contains('--user-data-dir=' + $env:TEST_BROWSER_PROFILE) -and",
      "($env:TEST_MAIN_ONLY -ne '1' -or ($_.ParentProcessId -eq [int]$env:TEST_PARENT_PID -and $_.CommandLine -notmatch '--type=')) } |",
      "Select-Object -ExpandProperty ProcessId",
    ].join('\n');
    const output = require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query], {
      encoding: 'utf8', windowsHide: true, timeout: 10000,
      env: { ...process.env, TEST_BROWSER_FILE: CHROMIUM, TEST_BROWSER_PROFILE: profileDir, TEST_PARENT_PID: String(process.pid), TEST_MAIN_ONLY: mainOnly ? '1' : '0' },
    });
    return output.trim().split(/\s+/).filter(Boolean).map(Number);
  }
  const pids = [];
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const cmd = fs.readFileSync(`/proc/${name}/cmdline`, 'utf8');
      if (cmd.includes(profileDir) && (!mainOnly || !cmd.includes('--type='))) pids.push(Number(name));
    } catch (_) { /* exited */ }
  }
  return pids;
}

async function waitFor(predicate, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await predicate()) return true; await new Promise((r) => setTimeout(r, 50)); }
  return predicate();
}

function portFile(profileDir) {
  const [p, browserPath] = fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split(/\r?\n/);
  return { port: Number(p), browserPath };
}

// Listening sockets for a port from /proc/net/tcp{,6}: local addresses in hex.
function listeners(portNumber) {
  if (process.platform === 'win32') {
    const tcp = require('node:child_process').execFileSync('netstat.exe', ['-ano'], { encoding: 'utf8', windowsHide: true });
    return tcp.split(/\r?\n/).map(line => line.trim().split(/\s+/))
      .filter(([proto, local, remote]) => proto === 'TCP' && local.endsWith(':' + portNumber) && remote.endsWith(':0'))
      .map(([, local]) => local.slice(0, local.lastIndexOf(':')));
  }
  const hexPort = portNumber.toString(16).toUpperCase().padStart(4, '0');
  const found = [];
  for (const file of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { continue; }
    for (const line of text.split('\n').slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const [addr, p] = parts[1].split(':');
      if (p === hexPort && parts[3] === '0A') found.push(addr);
    }
  }
  return found;
}

function connectRefused(portNumber) {
  return new Promise((resolve) => {
    const socket = net.connect(portNumber, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(true));
  });
}

function fileContainsAny(file, values) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return false; }
  return values.some((v) => text.includes(v));
}

function allFiles(dir) {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...allFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test('end to end: launch → detect → collect → filter → close → store → cookies.txt → cleanup', { skip, timeout: 60000 }, async () => {
  const account = makeAccount(DATA_DIR, { startUrl: `http://localhost:${port}/start` });
  const { profileDir, accountDir, sessionFile } = account.paths;
  let debugPort = null;
  let boundTo = [];
  const result = await account.signIn({
    onEvent: (name) => {
      if (name === 'protocol-connected') {
        debugPort = portFile(profileDir).port;
        boundTo = listeners(debugPort);
      }
    },
  });
  assert.deepEqual(result, { ok: true, code: 'signed-in', stored: true, protection: 'user-only-file' });

  // The DevTools endpoint was loopback-only while it existed, and is gone now.
  assert.ok(debugPort > 0);
  assert.deepEqual(boundTo, [process.platform === 'win32' ? '127.0.0.1' : '0100007F']);
  assert.equal(await connectRefused(debugPort), true);
  assert.equal(fs.existsSync(path.join(profileDir, 'DevToolsActivePort')), false);
  assert.ok(await waitFor(() => browserPids(profileDir).length === 0), 'browser processes exited');

  // Stored: one file, user-only, no foreign cookie.
  function checkPrivateFile(file) {
    if (process.platform === 'win32') {
      // Windows has no POSIX owner bits. Enforce the store's profile boundary and exclude links.
      assert.ok(fs.realpathSync(file).startsWith(fs.realpathSync(runtime) + path.sep));
      assert.ok(fs.lstatSync(file).isFile());
    } else {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    }
  }
  checkPrivateFile(sessionFile);
  assert.equal(fileContainsAny(sessionFile, [VALUES.FOREIGN]), false);
  assert.equal(fileContainsAny(sessionFile, [VALUES.LOGIN_INFO]), true);

  const status = await account.status();
  assert.equal(status.signedIn, true);
  assert.equal(status.code, null);
  assert.equal(typeof status.lastCheckedAt, 'number');
  assert.equal(JSON.stringify(status).includes(VALUES.SAPISID), false);

  // cookies.txt for one yt-dlp run; yt-dlp may rewrite it.
  const REFRESHED = secret('rf');
  let seenFile;
  const output = await account.cookieArgsFor(async (args, info) => {
    assert.equal(info.signedIn, true);
    assert.equal(args[0], '--cookies');
    seenFile = args[1];
    assert.ok(seenFile.startsWith(path.join(accountDir, 'run') + path.sep));
    checkPrivateFile(seenFile);
    const text = fs.readFileSync(seenFile, 'utf8');
    assert.match(text, /^# Netscape HTTP Cookie File/);
    assert.match(text, new RegExp(`^#HttpOnly_127\\.0\\.0\\.1\\tFALSE\\t/\\tFALSE\\t0\\tLOGIN_INFO\\t${VALUES.LOGIN_INFO}$`, 'm'));
    assert.equal(text.includes(VALUES.FOREIGN), false);
    // Simulate yt-dlp saving its jar: a rotated value plus a foreign cookie.
    fs.writeFileSync(seenFile, text.replace(VALUES.SAPISID, REFRESHED) + `localhost\tFALSE\t/\tFALSE\t0\tFOREIGN\t${VALUES.FOREIGN}\n`);
    return 'ran';
  });
  assert.equal(output, 'ran');
  assert.equal(fs.existsSync(seenFile), false);
  assert.equal(fs.existsSync(path.dirname(seenFile)), false);
  await waitFor(() => fileContainsAny(sessionFile, [REFRESHED]));
  assert.equal(fileContainsAny(sessionFile, [REFRESHED]), true, 'refreshed cookie kept');
  assert.equal(fileContainsAny(sessionFile, [VALUES.FOREIGN]), false, 'foreign cookie from yt-dlp dropped');
  VALUES.REFRESHED = REFRESHED;

  // The run's own error reaches the caller, and the file is still removed.
  let failedFile;
  await assert.rejects(account.cookieArgsFor(async (args) => { failedFile = args[1]; throw new Error('yt-dlp failed'); }), /yt-dlp failed/);
  assert.equal(fs.existsSync(failedFile), false);

  // A fresh instance (app restart) loads the session; re-sign-in reuses the
  // profile and completes at once because the profile is still "signed in".
  const restarted = makeAccount(DATA_DIR, { startUrl: `http://127.0.0.1:${port}/music` });
  assert.equal((await restarted.status()).signedIn, true);
  const started = Date.now();
  const again = await restarted.signIn();
  assert.equal(again.code, 'signed-in');
  assert.ok(Date.now() - started < 10000);

  // Nothing secret reached the logs, the diagnostic bundle or the feedback report.
  await new Promise((r) => setTimeout(r, 200));
  for (const file of allFiles(LOGS_DIR)) assert.equal(fileContainsAny(file, ALL_SECRETS()), false, file);
  for (const logDir of [LOGS_DIR, DATA_DIR, accountDir, profileDir, path.join(accountDir, 'run')]) {
    for (const entry of findRecentLogs(logDir)) {
      assert.ok(!entry.filePath.startsWith(accountDir + path.sep), `diagnostics would pick ${entry.filePath}`);
    }
    const bundle = createDiagnosticBundle({ logDir, systemCheck: {}, runtimeEvidence: {} });
    for (const zipEntry of new AdmZip(bundle.buffer).getEntries()) {
      const text = zipEntry.getData().toString('utf8');
      for (const value of ALL_SECRETS()) assert.equal(text.includes(value), false, `${zipEntry.entryName} from ${logDir}`);
    }
    const report = buildReport({
      schemaVersion: 1, type: 'import-playback', title: 'Playback test', description: 'Ten or more characters here.',
      steps: ['open'], actual: 'x', includeDiagnostics: true,
    }, { logDir, systemCheck: {}, runtimeEvidence: {} });
    assert.equal(report.ok, true);
    for (const value of ALL_SECRETS()) assert.equal(report.plainText.includes(value), false);
  }

  // Sign-out removes the session file and the dedicated profile.
  const out = await restarted.signOut();
  assert.deepEqual(out, { ok: true, code: 'signed-out' });
  assert.equal(fs.existsSync(sessionFile), false);
  assert.equal(fs.existsSync(profileDir), false);
  assert.equal((await restarted.status()).signedIn, false);
  const anonymous = await restarted.cookieArgsFor(async (args, info) => ({ args, info }));
  assert.deepEqual(anonymous, { args: [], info: { signedIn: false, code: 'signed-out' } });
});

test('cancel from our side ends the browser and closes the port', { skip, timeout: 30000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(runtime, 'cancel-'));
  const account = makeAccount(dataDir);
  let debugPort = null;
  const pending = account.signIn({
    onEvent: (name) => {
      if (name !== 'protocol-connected') return;
      debugPort = portFile(account.paths.profileDir).port;
      setTimeout(() => account.cancelSignIn(), 300);
    },
  });
  // A second start while one runs is refused, not queued.
  assert.deepEqual(await account.signIn(), { ok: false, code: 'in-progress' });
  const result = await pending;
  assert.deepEqual(result, { ok: false, code: 'cancelled', reason: 'aborted' });
  assert.equal(await connectRefused(debugPort), true);
  assert.ok(await waitFor(() => browserPids(account.paths.profileDir).length === 0));
  assert.equal(fs.existsSync(account.paths.sessionFile), false);
  assert.equal((await account.status()).signInInProgress, false);
});

test('an external AbortSignal cancels too', { skip, timeout: 30000 }, async () => {
  const account = makeAccount(fs.mkdtempSync(path.join(runtime, 'abort-')));
  const controller = new AbortController();
  const pending = account.signIn({ signal: controller.signal, onEvent: (n) => { if (n === 'protocol-connected') controller.abort(); } });
  assert.equal((await pending).code, 'cancelled');
  assert.ok(await waitFor(() => browserPids(account.paths.profileDir).length === 0));
});

test('timeout ends the flow with timed-out and cleans up', { skip, timeout: 30000 }, async () => {
  const account = makeAccount(fs.mkdtempSync(path.join(runtime, 'timeout-')));
  let debugPort = null;
  const result = await account.signIn({
    timeoutMs: 2500,
    onEvent: (name) => { if (name === 'protocol-connected') debugPort = portFile(account.paths.profileDir).port; },
  });
  assert.deepEqual(result, { ok: false, code: 'timed-out' });
  assert.equal(await connectRefused(debugPort), true);
  assert.ok(await waitFor(() => browserPids(account.paths.profileDir).length === 0));
});

test('user closing the window reads as cancelled (window-closed)', { skip, timeout: 30000 }, async () => {
  const WebSocket = require('ws');
  // Chromium can accept connections before its first page exists. Simulate
  // closing the window once the test page is visible, not on process startup.
  const fixture = `http://127.0.0.1:${port}/never`;
  let closing = false;
  const account = makeAccount(fs.mkdtempSync(path.join(runtime, 'closed-')), {
    startUrl: fixture,
    isSignedIn: ({ pageUrls }) => {
      if (closing || !pageUrls.includes(fixture)) return false;
      closing = true;
      // Act as the user: close every page through a second protocol client.
      const { port: p, browserPath } = portFile(account.paths.profileDir);
      const ws = new WebSocket(`ws://127.0.0.1:${p}${browserPath}`);
      ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'Target.getTargets' })));
      ws.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.id !== 1) return;
        msg.result.targetInfos.filter((t) => t.type === 'page')
          .forEach((t, i) => ws.send(JSON.stringify({ id: 10 + i, method: 'Target.closeTarget', params: { targetId: t.targetId } })));
      });
      ws.on('error', () => {});
      return false;
    },
  });
  const result = await account.signIn({ timeoutMs: 15000 });
  assert.equal(closing, true, 'the local fixture was displayed');
  assert.deepEqual(result, { ok: false, code: 'cancelled', reason: 'window-closed' });
  assert.ok(await waitFor(() => browserPids(account.paths.profileDir).length === 0));
});

test('browser killed mid-flow: clear code, no leftovers', { skip, timeout: 30000 }, async () => {
  const account = makeAccount(fs.mkdtempSync(path.join(runtime, 'killed-')));
  const profileDir = account.paths.profileDir;
  let debugPort = null;
  const result = await account.signIn({
    onEvent: (name) => {
      if (name !== 'protocol-connected') return;
      debugPort = portFile(profileDir).port;
      setTimeout(() => {
        const [main] = browserPids(profileDir, true);
        assert.ok(Number.isSafeInteger(main) && main > 0);
        process.kill(main, 'SIGKILL');
      }, 200);
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'cancelled');
  assert.equal(result.reason, 'browser-exited');
  assert.equal(await connectRefused(debugPort), true);
  assert.ok(await waitFor(() => browserPids(profileDir).length === 0));
  assert.equal(fs.existsSync(path.join(profileDir, 'DevToolsActivePort')), false);
});

test('no browser: browser-missing, nothing launched, status says unavailable', async () => {
  const account = createYouTubeAccount({
    dataDir: fs.mkdtempSync(path.join(runtime, 'missing-')),
    env: { PATH: '' }, platform: 'linux',
    signInDefaults: { executablePath: null },
  });
  assert.deepEqual(await account.signIn(), { ok: false, code: 'browser-missing' });
  const status = await account.status();
  assert.equal(status.browserAvailable, false);
  assert.equal(status.signedIn, false);
  assert.equal(status.code, 'signed-out');
  const custom = makeAccount(fs.mkdtempSync(path.join(runtime, 'missing2-')), { executablePath: '/nonexistent/chrome' });
  assert.deepEqual(await custom.signIn(), { ok: false, code: 'browser-missing' });
});

test('a browser that will not start: browser-failed-to-start', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(runtime, 'nostart-'));
  // 一啟動就自己結束的「瀏覽器」：Windows 跑不了 sh 腳本，改用 node 本身（不認得瀏覽器參數，馬上報錯結束）
  let fake = path.join(dir, 'fake-browser');
  if (process.platform === 'win32') fake = process.execPath;
  else fs.writeFileSync(fake, '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  const account = makeAccount(path.join(dir, 'data'), { executablePath: fake });
  const result = await account.signIn();
  assert.deepEqual(result, { ok: false, code: 'browser-failed-to-start', reason: 'exited-early' });
});

// 12/5：Windows 的 Edge 是「啟動器」，我們開的行程以 0 立刻結束、真正的瀏覽器另外開著。
// 乾淨結束不能直接當失敗，要繼續等除錯埠；等不到才算 no-debug-port。
test('a launcher that exits cleanly is a hand-off: keep waiting for the debug port', { timeout: 30000, skip: process.platform === 'win32' && 'sh 腳本在 Windows 跑不了；交棒本身已用真的 Edge 驗證' }, async () => {
  const { runSignInFlow } = require('../server/services/youtube-account/sign-in-flow');
  const dir = fs.mkdtempSync(path.join(runtime, 'handoff-'));
  const fake = path.join(dir, 'fake-launcher');
  fs.writeFileSync(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const events = [];
  const started = Date.now();
  // 這裡測的是除錯模式那段（兩段式的讀回、測試用的無頭全程）：用 headless 直接走那段
  const result = await runSignInFlow({ executablePath: fake, profileDir: path.join(dir, 'profile'), headless: true, testNoSandbox: true, startupTimeoutMs: 1500, timeoutMs: 20000, onEvent: (e) => events.push(e) });
  assert.deepEqual(result, { code: 'browser-failed-to-start', reason: 'no-debug-port' });
  assert.ok(events.includes('launcher-handed-off'));
  assert.ok(Date.now() - started >= 1400, 'waited for the port instead of giving up at once');
});

// 12/5：Google 會擋「用遠端除錯模式開的瀏覽器」登入，所以登入那一段改開一般視窗。
test('two-step sign-in: the window the user signs in with never has remote debugging', () => {
  const { buildInteractiveArgs } = require('../server/services/youtube-account/sign-in-flow');
  const args = buildInteractiveArgs({ profileDir: '/p', startUrl: 'https://example.invalid/' });
  assert.equal(args.some((a) => a.startsWith('--remote-debugging')), false);
  assert.ok(args.includes('--user-data-dir=/p'));
  assert.ok(args.includes('--app=https://example.invalid/'));
});

test('two-step sign-in: waits for the window to close, then reads back with a separate debug session', { timeout: 30000, skip: process.platform === 'win32' && 'sh 腳本在 Windows 跑不了；Windows 已用真的 Edge 驗證兩段式流程' }, async () => {
  const { runSignInFlow } = require('../server/services/youtube-account/sign-in-flow');
  const dir = fs.mkdtempSync(path.join(runtime, 'twostep-'));
  const profile = path.join(dir, 'profile');
  const argsLog = path.join(dir, 'args.log');
  // 假瀏覽器：像 Chromium 一樣在設定檔資料夾放 SingletonLock（指到自己的 pid），撐 1 秒後「關掉視窗」
  const fake = path.join(dir, 'fake-browser');
  fs.writeFileSync(fake, `#!/bin/sh\necho "$@" >> "${argsLog}"\nln -sf "host-$$" "${profile}/SingletonLock"\nsleep 1\nrm -f "${profile}/SingletonLock"\nexit 0\n`, { mode: 0o755 });
  const events = [];
  const result = await runSignInFlow({ executablePath: fake, profileDir: profile, startupTimeoutMs: 1500, timeoutMs: 20000, onEvent: (e) => events.push(e) });
  assert.ok(events.includes('browser-started') && events.includes('window-closed'), events.join(','));
  const calls = fs.readFileSync(argsLog, 'utf8').trim().split('\n');
  assert.equal(calls.length, 2, '一次一般視窗、一次讀回');
  assert.equal(calls[0].includes('--remote-debugging'), false, '登入的那個視窗不能帶遠端除錯');
  assert.ok(calls[1].includes('--remote-debugging-port=0') && calls[1].includes('--headless'), '讀回那次在背景用除錯模式');
  // 假瀏覽器第二次不會開除錯埠：讀回失敗，不會被當成登入成功
  assert.equal(result.code, 'browser-failed-to-start');
});

test('as root without the explicit opt-in, --no-sandbox is never added', () => {
  const { buildArgs } = require('../server/services/youtube-account/sign-in-flow');
  const args = buildArgs({ profileDir: '/p', startUrl: 'https://example.invalid/', headless: false, noSandbox: false });
  assert.equal(args.includes('--no-sandbox'), false);
  assert.ok(args.includes('--remote-debugging-port=0'));
  assert.ok(args.includes('--app=https://example.invalid/'));
  assert.ok(args.includes('--user-data-dir=/p'));
  assert.equal(args.some((a) => a.startsWith('--remote-debugging-address')), false);
  assert.equal(args.some((a) => a.startsWith('--headless')), false);
});

test('a browser leaked by a hard-killed server is closed on next start', { skip, timeout: 30000 }, async t => {
  const { spawn } = require('node:child_process');
  const dataDir = fs.mkdtempSync(path.join(runtime, 'leak-'));
  const account = makeAccount(dataDir, { startUrl: `http://127.0.0.1:${port}/music` });
  const { profileDir } = account.paths;
  fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  // Model a previously running window. The port file alone can appear while
  // Chromium is still starting up and before it has opened the fixture page.
  let loaded = false;
  const onRequest = req => { if (req.url === '/leftover-ready') loaded = true; };
  server.on('request', onRequest);
  t.after(() => server.off('request', onRequest));
  const { buildArgs } = require('../server/services/youtube-account/sign-in-flow');
  const args = buildArgs({ profileDir, startUrl: `http://127.0.0.1:${port}/leftover`, headless: true, noSandbox: true });
  const leaked = spawn(CHROMIUM, args, { stdio: 'ignore', detached: true });
  leaked.unref();
  // The recovery assertion itself can fail. Do not leave the detached
  // fixture running in that case. Only own the child we spawned here.
  t.after(() => {
    if (leaked.exitCode === null && leaked.signalCode === null) leaked.kill();
  });
  assert.ok(await waitFor(() => loaded, 10000), 'the leftover browser loaded the local test page');
  const leakedPort = portFile(profileDir).port;
  assert.equal(await connectRefused(leakedPort), false);

  await account.status(); // first use after "restart"
  assert.equal(await connectRefused(leakedPort), true);
  assert.ok(await waitFor(() => browserPids(profileDir).length === 0));
  const result = await account.signIn({ timeoutMs: 3000 });
  assert.equal(result.code, 'timed-out'); // launched fine; this profile has no cookies
  assert.ok(await waitFor(() => browserPids(profileDir).length === 0));
});

test('signIn() ignores per-call attempts to change the window or cookie rules', async () => {
  let seen = null;
  const account = createYouTubeAccount({
    dataDir: fs.mkdtempSync(path.join(runtime, 'opts-')),
    log: null,
    findBrowserImpl: async (o) => { assert.equal(o.executablePath, null); return { ok: true, kind: 'test', path: '/bin/true' }; },
    runSignInFlowImpl: async (o) => { seen = o; return { code: 'cancelled', reason: 'aborted' }; },
  });
  await account.signIn({ startUrl: 'https://evil.example/', isSignedIn: () => true, executablePath: '/bin/sh', headless: true, testNoSandbox: true, allowNoSandboxWhenRoot: true, timeoutMs: 1234 });
  assert.equal(seen.startUrl, undefined); // falls back to the built-in Google sign-in URL
  assert.equal(seen.headless, false);
  assert.equal(seen.testNoSandbox, false);
  assert.equal(seen.allowNoSandboxWhenRoot, false);
  assert.equal(seen.timeoutMs, 1234);
  assert.equal(seen.cookieDomainFilter('evil.example'), false);
  assert.equal(seen.cookieDomainFilter('.youtube.com'), true);
});
