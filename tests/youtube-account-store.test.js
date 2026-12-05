'use strict';

// Session store, cookie filtering, the per-run cookies.txt and the browser
// locator. No browser and no network needed. Run with TMPDIR=/dev/shm.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ytacct-store-'));
for (const [name, directory] of Object.entries({
  ELITESAND_DATA_DIR: 'data', ELITESAND_LOGS_DIR: 'logs', ELITESAND_DOWNLOADS_DIR: 'downloads',
})) process.env[name] = path.join(runtime, directory);
test.after(() => { require('../server/utils/safe-remove').safeRemove(runtime); });

const { createYouTubeAccount } = require('../server/services/youtube-account');
const { createSessionStore } = require('../server/services/youtube-account/session-store');
const cookiesLib = require('../server/services/youtube-account/cookies');
const { findBrowser, parseRegDefaultValue } = require('../server/services/youtube-account/browser-locator');
const { flushExitHooks } = require('../server/utils/exit-hooks');

const secret = (label) => `${label}${crypto.randomBytes(10).toString('hex')}`;
function youtubeCookies() {
  return [
    { name: 'LOGIN_INFO', value: secret('li'), domain: '.youtube.com', path: '/', secure: true, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 },
    { name: 'SAPISID', value: secret('sa'), domain: '.youtube.com', path: '/', secure: true, expires: Math.floor(Date.now() / 1000) + 86400 },
    { name: 'VISITOR', value: secret('vi'), domain: 'music.youtube.com', path: '/', secure: true, expires: -1 },
  ];
}
const freshDir = (label) => fs.mkdtempSync(path.join(runtime, `${label}-`));

// An account whose "browser" hands back the given cookies (as the real flow
// would after filtering); everything else is the real implementation.
function accountWith(dataDir, cookies, extra = {}) {
  return createYouTubeAccount({
    dataDir,
    log: null,
    findBrowserImpl: async () => ({ ok: true, kind: 'test', path: '/bin/true' }),
    runSignInFlowImpl: async () => ({ code: 'signed-in', cookies }),
    // Windows 沒有加密器時，保存檔只准放在使用者資料夾裡（否則只放記憶體）。測試資料夾在系統暫存區，
    // CI 的暫存區不在使用者資料夾裡：明確把這次的測試根目錄當成使用者資料夾，結果才不看機器。
    env: { ...process.env, USERPROFILE: runtime },
    ...extra,
  });
}

// Test-only "OS encryptor": AES-GCM with a random key, async like an IPC bridge.
function testCrypto() {
  const key = crypto.randomBytes(32);
  return {
    encrypt: async (text) => {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]);
    },
    decrypt: async (buffer) => {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, buffer.subarray(0, 12));
      decipher.setAuthTag(buffer.subarray(12, 28));
      return Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
}

test('cookie domain filter keeps only youtube.com and its subdomains', () => {
  const make = (domain, extra = {}) => ({ name: 'A', value: 'v', domain, path: '/', ...extra });
  const kept = cookiesLib.filterCookies([
    make('youtube.com'), { ...make('.youtube.com'), name: 'B' }, { ...make('music.youtube.com'), name: 'C' },
    make('.google.com'), make('accounts.google.com'), make('notyoutube.com'), make('youtube.com.evil.example'),
    make('youtube.co'), make('.youtube.com', { partitionKey: { topLevelSite: 'https://x.example' } }),
  ]);
  assert.deepEqual(kept.map((c) => `${c.name}@${c.domain}`), ['A@youtube.com', 'B@.youtube.com', 'C@music.youtube.com']);
});

test('malformed cookies are dropped, not repaired (no line injection)', () => {
  const base = { domain: '.youtube.com', path: '/' };
  const kept = cookiesLib.filterCookies([
    { ...base, name: 'OK', value: 'a/b=c:d' },
    { ...base, name: 'TAB', value: 'a\tb' },
    { ...base, name: 'NL', value: 'a\n.youtube.com\tTRUE\t/\tFALSE\t0\tX\ty' },
    { ...base, name: 'SEMI', value: 'a;b' },
    { ...base, name: 'bad name', value: 'x' },
    { ...base, name: 'PATH', value: 'x', path: '/a b' },
    { name: 'DOM', value: 'x', domain: 'you tube.com' },
    null, 'x', 42,
  ]);
  assert.deepEqual(kept.map((c) => c.name), ['OK']);
  const text = cookiesLib.toNetscape([...kept, { ...base, name: 'NL2', value: 'x\ny' }]);
  assert.equal(text.split('\n').filter((l) => l && !l.startsWith('# ') && l !== '').length, 1);
});

test('Netscape round trip keeps flags and filters domains on read-back', () => {
  const cookies = youtubeCookies();
  const text = cookiesLib.toNetscape(cookies) + 'www.google.com\tFALSE\t/\tTRUE\t0\tNID\tzzz\n';
  const parsed = cookiesLib.parseNetscape(text);
  assert.equal(parsed.length, 3);
  const login = parsed.find((c) => c.name === 'LOGIN_INFO');
  assert.equal(login.httpOnly, true);
  assert.equal(login.secure, true);
  assert.equal(login.value, cookies[0].value);
  assert.equal(parsed.find((c) => c.name === 'VISITOR').expires, 0);
  assert.equal(parsed.some((c) => c.name === 'NID'), false);
});

test('signed-in predicate needs the markers AND a YouTube Music page', () => {
  const cookies = cookiesLib.filterCookies(youtubeCookies());
  assert.equal(cookiesLib.defaultSignedInPredicate({ cookies, pageUrls: ['https://music.youtube.com/'] }), true);
  assert.equal(cookiesLib.defaultSignedInPredicate({ cookies, pageUrls: ['https://accounts.google.com/x'] }), false);
  assert.equal(cookiesLib.defaultSignedInPredicate({ cookies: cookies.filter((c) => c.name !== 'LOGIN_INFO'), pageUrls: ['https://music.youtube.com/'] }), false);
  assert.equal(cookiesLib.defaultSignedInPredicate({ cookies, pageUrls: ['https://music.youtube.com.evil.example/'] }), false);
  const third = cookies.map((c) => (c.name === 'SAPISID' ? { ...c, name: '__Secure-3PAPISID' } : c));
  assert.equal(cookiesLib.defaultSignedInPredicate({ cookies: third, pageUrls: ['https://music.youtube.com/library'] }), true);
});

test('encrypted at rest when an encryptor is injected; locked without it', async () => {
  const dataDir = freshDir('enc');
  const cookies = youtubeCookies();
  const { encrypt, decrypt } = testCrypto();
  const account = accountWith(dataDir, cookies, { encrypt, decrypt });
  assert.deepEqual(await account.signIn(), { ok: true, code: 'signed-in', stored: true, protection: 'os-encrypted' });
  const raw = fs.readFileSync(account.paths.sessionFile, 'utf8');
  for (const c of cookies) assert.equal(raw.includes(c.value), false);
  assert.equal(JSON.parse(raw).protection, 'os-encrypted');
  // Windows 沒有 POSIX 權限位元，0600 只在 macOS／Linux 檢查
  if (process.platform !== 'win32') assert.equal(fs.statSync(account.paths.sessionFile).mode & 0o777, 0o600);

  const reopened = accountWith(dataDir, cookies, { encrypt, decrypt });
  assert.equal((await reopened.status()).signedIn, true);

  const noKey = accountWith(dataDir, cookies);
  const locked = await noKey.status();
  assert.equal(locked.signedIn, false);
  assert.equal(locked.code, 'storage-locked');
  assert.equal(fs.existsSync(account.paths.sessionFile), true, 'an unreadable file is not deleted');

  const wrongKey = accountWith(dataDir, cookies, testCrypto());
  assert.equal((await wrongKey.status()).code, 'storage-locked');
});

test('a plain file is re-encrypted once an encryptor is available', async () => {
  const dataDir = freshDir('upgrade');
  const cookies = youtubeCookies();
  const plain = accountWith(dataDir, cookies);
  assert.equal((await plain.signIn()).protection, 'user-only-file');
  assert.equal(fs.readFileSync(plain.paths.sessionFile, 'utf8').includes(cookies[0].value), true);
  const upgraded = accountWith(dataDir, cookies, testCrypto());
  assert.equal((await upgraded.status()).signedIn, true);
  for (let i = 0; i < 50 && fs.readFileSync(plain.paths.sessionFile, 'utf8').includes(cookies[0].value); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(fs.readFileSync(plain.paths.sessionFile, 'utf8').includes(cookies[0].value), false);
});

test('a session file readable by others is refused (POSIX)', { skip: process.platform === 'win32' }, async () => {
  const dataDir = freshDir('perm');
  const account = accountWith(dataDir, youtubeCookies());
  await account.signIn();
  fs.chmodSync(account.paths.sessionFile, 0o644);
  const status = await accountWith(dataDir, youtubeCookies()).status();
  assert.equal(status.signedIn, false);
  assert.equal(status.code, 'storage-insecure');
});

test('Windows without encryptor: file only inside the user profile, else memory-only', () => {
  const inside = createSessionStore({ accountDir: 'C:\\Users\\me\\AppData\\Roaming\\Elitesand Pro\\data\\youtube-account', platform: 'win32', env: { USERPROFILE: 'C:\\Users\\me' } });
  assert.equal(inside.protection(), 'user-only-file');
  const portable = createSessionStore({ accountDir: 'D:\\Elitesand\\data\\youtube-account', platform: 'win32', env: { USERPROFILE: 'C:\\Users\\me' } });
  assert.equal(portable.protection(), 'memory-only');
  const lookalike = createSessionStore({ accountDir: 'C:\\Users\\me2\\data\\youtube-account', platform: 'win32', env: { USERPROFILE: 'C:\\Users\\me' } });
  assert.equal(lookalike.protection(), 'memory-only');
  const noEnv = createSessionStore({ accountDir: 'C:\\Users\\me\\data', platform: 'win32', env: {} });
  assert.equal(noEnv.protection(), 'memory-only');
  const encrypted = createSessionStore({ accountDir: 'D:\\x', platform: 'win32', env: {}, ...testCrypto() });
  assert.equal(encrypted.protection(), 'os-encrypted');
});

test('cookieArgsFor: signed out runs anonymously; setup failure also runs anonymously', async () => {
  const dataDir = freshDir('anon');
  const account = accountWith(dataDir, youtubeCookies());
  assert.deepEqual(await account.cookieArgsFor(async (args, info) => [args, info]), [[], { signedIn: false, code: 'signed-out' }]);
  await account.signIn();
  fs.writeFileSync(path.join(account.paths.accountDir, 'run'), 'not a directory');
  assert.deepEqual(await account.cookieArgsFor(async (args, info) => [args, info]), [[], { signedIn: false, code: 'storage-failed' }]);
  fs.unlinkSync(path.join(account.paths.accountDir, 'run'));
  const [args] = await account.cookieArgsFor(async (a) => [a]);
  assert.equal(args[0], '--cookies');
});

test('cookieArgsFor: refreshed cookies after sign-out are not resurrected', async () => {
  const dataDir = freshDir('race');
  const cookies = youtubeCookies();
  const account = accountWith(dataDir, cookies);
  await account.signIn();
  const fresh = secret('new');
  await account.cookieArgsFor(async (args) => {
    await account.signOut();
    fs.writeFileSync(args[1], fs.readFileSync(args[1], 'utf8').replace(cookies[1].value, fresh));
    return null;
  });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fs.existsSync(account.paths.sessionFile), false);
  assert.equal((await account.status()).signedIn, false);
});

test('cookie files: exit hook removes in-use files; leftovers are swept on next start', async () => {
  const dataDir = freshDir('exit');
  const account = accountWith(dataDir, youtubeCookies());
  await account.signIn();
  let file;
  await account.cookieArgsFor(async (args) => {
    file = args[1];
    flushExitHooks(); // what process 'exit' runs
    assert.equal(fs.existsSync(file), false);
  });
  // Simulate a hard kill that left a run folder behind.
  const leftover = path.join(account.paths.accountDir, 'run', 'deadbeef');
  fs.mkdirSync(leftover, { recursive: true });
  fs.writeFileSync(path.join(leftover, 'cookies.txt'), 'x');
  await accountWith(dataDir, youtubeCookies()).status();
  assert.equal(fs.existsSync(leftover), false);
});

test('concurrent yt-dlp runs each get their own file, all removed', async () => {
  const account = accountWith(freshDir('concurrent'), youtubeCookies());
  await account.signIn();
  const files = await Promise.all([1, 2, 3].map(() => account.cookieArgsFor(async (args) => {
    await new Promise((r) => setTimeout(r, 20));
    return args[1];
  })));
  assert.equal(new Set(files).size, 3);
  for (const file of files) assert.equal(fs.existsSync(file), false);
});

test('markSessionExpired flips to signed-out with session-expired and keeps callers working', async () => {
  const account = accountWith(freshDir('expire'), youtubeCookies());
  await account.signIn();
  await account.markSessionExpired();
  const status = await account.status();
  assert.equal(status.signedIn, false);
  assert.equal(status.code, 'session-expired');
  assert.equal(fs.existsSync(account.paths.sessionFile), false);
  assert.deepEqual(await account.cookieArgsFor(async (args, info) => [args, info]), [[], { signedIn: false, code: 'session-expired' }]);
  assert.deepEqual(await account.listMyPlaylists(), { ok: false, code: 'session-expired' });
});

test('signOut removes the session file and the dedicated profile', async () => {
  const account = accountWith(freshDir('signout'), youtubeCookies());
  await account.signIn();
  fs.mkdirSync(path.join(account.paths.profileDir, 'Default'), { recursive: true });
  fs.writeFileSync(path.join(account.paths.profileDir, 'Default', 'Cookies'), 'x');
  assert.deepEqual(await account.signOut(), { ok: true, code: 'signed-out' });
  assert.equal(fs.existsSync(account.paths.sessionFile), false);
  assert.equal(fs.existsSync(account.paths.profileDir), false);
  assert.equal(fs.existsSync(account.paths.accountDir), false);
  assert.deepEqual(await account.signOut(), { ok: true, code: 'signed-out' });
});

test('no public result carries a cookie value', async () => {
  const cookies = youtubeCookies();
  const account = accountWith(freshDir('leak'), cookies, { fetchImpl: async () => ({ status: 500 }) });
  const results = [await account.signIn(), await account.status(), await account.listMyPlaylists(), account.cancelSignIn(), await account.markSessionExpired(), await account.signOut(), account.paths];
  const text = JSON.stringify(results);
  for (const c of cookies) assert.equal(text.includes(c.value), false);
});

test('module source: no logging of values, no sockets, no telemetry, no fs.rm*', () => {
  const dir = path.join(__dirname, '../server/services/youtube-account');
  for (const name of fs.readdirSync(dir)) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.doesNotMatch(source, /console\./, name);
    assert.doesNotMatch(source, /\.emit\(|require\(['"][^'"]*(socket|telemetry)/, name);
    assert.doesNotMatch(source, /fs\.rm(Sync)?\(|rmdirSync\([^)]*recursive/, name);
    assert.doesNotMatch(source, /--remote-debugging-address|--remote-allow-origins/, name);
  }
});

test('browser locator: Windows registry, standard paths, wrong executables refused', async () => {
  const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' };
  const files = new Set();
  const fsImpl = { statSync: (p) => { if (!files.has(p)) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return { isFile: () => true, mode: 0o755 }; } };
  const registry = {};
  const execFileImpl = (file, args, options, callback) => {
    assert.equal(file, 'C:\\Windows\\System32\\reg.exe');
    const value = registry[args[1]];
    setImmediate(() => (value ? callback(null, `\r\n${args[1]}\r\n    (預設)    REG_SZ    ${value}\r\n`) : callback(new Error('not found'), '')));
  };
  const opts = { platform: 'win32', env, fsImpl, execFileImpl };
  assert.deepEqual(await findBrowser(opts), { ok: false, code: 'browser-missing' });

  files.add('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
  assert.deepEqual(await findBrowser(opts), { ok: true, kind: 'edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' });

  files.clear();
  files.add('D:\\Apps\\Chrome\\chrome.exe');
  files.add('D:\\evil\\payload.exe');
  registry['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe'] = 'D:\\evil\\payload.exe';
  registry['HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe'] = '"D:\\Apps\\Chrome\\chrome.exe"';
  assert.deepEqual(await findBrowser(opts), { ok: true, kind: 'chrome', path: 'D:\\Apps\\Chrome\\chrome.exe' });
});

test('browser locator: registry parsing, macOS and Linux', async () => {
  assert.equal(parseRegDefaultValue('    (Default)    REG_EXPAND_SZ    %LOCALAPPDATA%\\Chromium\\chrome.exe', { LOCALAPPDATA: 'C:\\L' }), 'C:\\L\\Chromium\\chrome.exe');
  assert.equal(parseRegDefaultValue('ERROR: nothing'), '');
  const files = new Set(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium']);
  const fsImpl = { statSync: (p) => { if (!files.has(p)) throw new Error('x'); return { isFile: () => true, mode: 0o755 }; } };
  assert.deepEqual(await findBrowser({ platform: 'darwin', env: { HOME: '/Users/me' }, fsImpl }), { ok: true, kind: 'chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  assert.deepEqual(await findBrowser({ platform: 'linux', env: { PATH: '/usr/local/bin:/usr/bin' }, fsImpl }), { ok: true, kind: 'chromium', path: '/usr/bin/chromium' });
  assert.deepEqual(await findBrowser({ platform: 'linux', env: { PATH: 'relative:/nope' }, fsImpl }), { ok: false, code: 'browser-missing' });
  assert.deepEqual(await findBrowser({ platform: 'linux', executablePath: 'chromium', fsImpl }), { ok: false, code: 'browser-missing' });
});
