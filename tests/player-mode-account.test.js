'use strict';

// 播放模式的「登入 YouTube Music」（Phase 2 A）：作業系統加密的橋、沒有加密時的退路、
// 帳號只在需要時使用、路由只給本機、任何對外的輸出都沒有 cookie 值。不連網、不開真的瀏覽器：
// 登入流程與帳號歌單在登入模組的注入點換成假的（真的流程由 tests/youtube-account-signin.test.js 驗）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-account-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

const { createOsSecureStorage, REQUEST_TYPE } = require('../server/services/os-secure-storage');
const { handleSecureStorageRequest, attachSecureStorageResponder, encryptionAvailable } = require('../electron/secure-storage-bridge');
const { createYouTubeAccount } = require('../server/services/youtube-account');
const { createPlayerAccount } = require('../server/services/player-account');
const sources = require('../server/services/player-mode-sources');

test.after(() => {
  sources.setAccountProvider(null);
  fs.rmSync(ROOT, { recursive: true, force: true });
});

let dirCounter = 0;
const freshDir = (name) => { const dir = path.join(ROOT, `${name}-${++dirCounter}`); fs.mkdirSync(dir, { recursive: true }); return dir; };

// 一看就認得出來的假 cookie 值：任何輸出裡出現就是外洩。
const SECRET = 'SECRETxCOOKIExVALUEx0123456789';
const COOKIES = [
  { name: 'SAPISID', value: `${SECRET}a`, domain: '.youtube.com', path: '/', secure: true, httpOnly: false, expires: 1999999999 },
  { name: '__Secure-3PAPISID', value: `${SECRET}b`, domain: '.youtube.com', path: '/', secure: true, httpOnly: true, expires: 1999999999 },
  { name: 'LOGIN_INFO', value: `${SECRET}c`, domain: '.youtube.com', path: '/', secure: true, httpOnly: true, expires: 1999999999 },
  { name: 'SID', value: 'google-only', domain: '.google.com', path: '/', secure: true, httpOnly: true, expires: 1999999999 },
];

/** 假的 Electron safeStorage：可逆、但輸出看不出原文（足以確認檔案裡沒有明文）。 */
function fakeSafeStorage({ available = true, backend = 'gnome_libsecret' } = {}) {
  const key = 0x5a;
  return {
    calls: 0,
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString(text) { this.calls += 1; return Buffer.from(Buffer.from(`v10${text}`, 'utf8').map((b) => b ^ key)); },
    decryptString(buffer) {
      this.calls += 1;
      const plain = Buffer.from(Buffer.from(buffer).map((b) => b ^ key)).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

/** 伺服器的 parentPort ↔ 殼的 utility process 子行程，接在一起（殼那頭用真的 attachSecureStorageResponder）。 */
function wiredPorts(safeStorage, platform = 'win32') {
  const serverPort = new EventEmitter();
  const child = new EventEmitter();
  const sent = [];
  serverPort.postMessage = (message) => { sent.push(message); setImmediate(() => child.emit('message', message)); };
  child.postMessage = (message) => setImmediate(() => serverPort.emit('message', { data: message }));
  attachSecureStorageResponder(child, { safeStorage, platform });
  return { serverPort, sent };
}

function account({ dataDir, secureStorage, listPlaylists = null, now = undefined }) {
  const emitted = [];
  const created = [];
  const service = createPlayerAccount({
    dataDir,
    secureStorage,
    emit: (status) => emitted.push(structuredClone(status)),
    createAccount: (options) => {
      created.push(Object.keys(options).sort());
      return createYouTubeAccount({
        ...options,
        log: null,
        findBrowserImpl: async () => ({ ok: true, kind: 'test', path: '/bin/true' }),
        runSignInFlowImpl: async () => ({ code: 'signed-in', cookies: COOKIES.map((c) => ({ ...c })) }),
        fetchImpl: listPlaylists || (async () => { throw new Error('offline'); }),
        // 測試資料夾當成使用者資料夾（Windows 沒有加密器時保存檔只准放在使用者資料夾裡；CI 的暫存區不在裡面）
        env: { ...process.env, USERPROFILE: ROOT },
        ...(now ? { now } : {}),
      });
    },
  });
  return { service, emitted, created };
}

function filesUnder(dir) {
  const out = [];
  const walk = (d) => { for (const name of fs.readdirSync(d)) { const p = path.join(d, name); if (fs.statSync(p).isDirectory()) walk(p); else out.push(p); } };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}

// ════════════════════════ 作業系統加密的橋 ════════════════════════

test('橋：殼這頭用 safeStorage 加解密；Linux 退回 basic_text（其實沒加密）當作不可用；不是這個通道的訊息不理', () => {
  const storage = fakeSafeStorage();
  const probe = handleSecureStorageRequest({ type: REQUEST_TYPE, requestId: 'a', op: 'probe' }, { safeStorage: storage, platform: 'win32' });
  assert.equal(probe.available, true);
  const sealed = handleSecureStorageRequest({ type: REQUEST_TYPE, requestId: 'b', op: 'encrypt', data: Buffer.from('hello').toString('base64') }, { safeStorage: storage, platform: 'win32' });
  assert.equal(sealed.ok, true);
  assert.ok(!Buffer.from(sealed.data, 'base64').toString('utf8').includes('hello'));
  const opened = handleSecureStorageRequest({ type: REQUEST_TYPE, requestId: 'c', op: 'decrypt', data: sealed.data }, { safeStorage: storage, platform: 'win32' });
  assert.equal(Buffer.from(opened.data, 'base64').toString('utf8'), 'hello');
  assert.equal(encryptionAvailable(fakeSafeStorage({ backend: 'basic_text' }), 'linux'), false);
  assert.equal(encryptionAvailable(fakeSafeStorage({ backend: 'basic_text' }), 'darwin'), true, 'macOS 用鑰匙圈，不看 Linux 後端');
  assert.equal(encryptionAvailable(fakeSafeStorage({ available: false }), 'win32'), false);
  assert.equal(encryptionAvailable(null, 'win32'), false);
  assert.equal(handleSecureStorageRequest({ type: 'other' }, { safeStorage: storage }), null);
  const refused = handleSecureStorageRequest({ type: REQUEST_TYPE, requestId: 'd', op: 'encrypt', data: 'aGk=' }, { safeStorage: fakeSafeStorage({ available: false }), platform: 'win32' });
  assert.deepEqual([refused.ok, refused.data], [false, undefined]);
});

test('橋：伺服器這頭沒有殼（一般 npm start）時不可用、不等、不送訊息；殼回不來時逾時回「不可用」', async () => {
  assert.equal(await createOsSecureStorage({ parentPort: null, enabled: true }).probe(), false);
  const port = new EventEmitter();
  port.postMessage = () => {};
  assert.equal(await createOsSecureStorage({ parentPort: port, enabled: false }).probe(), false);
  assert.equal(await createOsSecureStorage({ parentPort: port, enabled: true, timeoutMs: 20 }).probe(), false);
});

// ════════════════════════ 有加密：保存檔是密文 ════════════════════════

test('有作業系統加密：登入後保存檔是密文（檔案裡找不到 cookie 值）、狀態說「已加密」；重開讀得回來；只留 youtube.com 的 cookie', async () => {
  const dataDir = freshDir('enc');
  const safeStorage = fakeSafeStorage();
  const { serverPort, sent } = wiredPorts(safeStorage);
  const secureStorage = createOsSecureStorage({ parentPort: serverPort, enabled: true });
  const { service, emitted, created } = account({ dataDir, secureStorage });
  await service.refreshStatus();
  assert.deepEqual(created[0], ['dataDir', 'decrypt', 'encrypt'], '有加密時把加解密交給登入模組');
  const started = await service.signIn();
  assert.deepEqual(started, { ok: true, started: true });
  const status = await service._waitForSignIn().then(() => service.publicStatus());
  assert.equal(status.signedIn, true);
  assert.equal(status.protection, 'os-encrypted');
  assert.equal(status.osEncryption, true);
  assert.ok(safeStorage.calls > 0, '真的經過殼的 safeStorage');
  const files = filesUnder(path.join(dataDir, 'youtube-account'));
  assert.ok(files.length >= 1);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes(SECRET), `${path.basename(file)} 不能有明文 cookie`);
    assert.ok(!text.includes('google-only'));
  }
  const envelope = JSON.parse(fs.readFileSync(files.find((f) => f.endsWith('session.dat')), 'utf8'));
  assert.equal(envelope.protection, 'os-encrypted');
  // 送過橋的訊息只有 base64 資料；沒有任何 log／狀態帶 cookie
  assert.ok(sent.every((m) => m.type === REQUEST_TYPE));
  assert.ok(!JSON.stringify(emitted).includes(SECRET));
  assert.ok(!JSON.stringify(status).includes(SECRET));

  // 重開程式：同一個資料夾、同一個殼 → 讀得回來
  const again = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: wiredPorts(safeStorage).serverPort, enabled: true }) });
  const reloaded = await again.service.refreshStatus();
  assert.equal(reloaded.signedIn, true);

  // 換成沒有加密的環境開同一份密文 → 不能用（要重新登入），也不會把密文當明文
  const locked = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }) });
  const lockedStatus = await locked.service.refreshStatus();
  assert.equal(lockedStatus.signedIn, false);
  assert.equal(lockedStatus.code, 'storage-locked');
});

// ════════════════════════ 沒有加密：退路 ════════════════════════

test('沒有作業系統加密：登入照樣能用，保存在只有目前使用者能讀的檔案，狀態說「比較不安全」（osEncryption=false）', async () => {
  const dataDir = freshDir('plain');
  const { service, created } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }) });
  await service.refreshStatus();
  assert.deepEqual(created[0], ['dataDir'], '沒有加密時不給加解密');
  await service.signIn();
  await service._waitForSignIn();
  const status = service.publicStatus();
  assert.equal(status.signedIn, true);
  assert.equal(status.osEncryption, false);
  assert.equal(status.protection, process.platform === 'win32' ? status.protection : 'user-only-file');
  if (process.platform !== 'win32') {
    const file = path.join(dataDir, 'youtube-account', 'session.dat');
    assert.equal(fs.statSync(file).mode & 0o077, 0, '只有目前使用者能讀');
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o077, 0);
  }
  assert.ok(!JSON.stringify(status).includes(SECRET));
});

test('殼說作業系統加密不能用（safeStorage 回報不可用）：同樣走退路，不會半加密', async () => {
  const dataDir = freshDir('unavailable');
  const { serverPort } = wiredPorts(fakeSafeStorage({ available: false }));
  const { service, created } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: serverPort, enabled: true }) });
  await service.refreshStatus();
  assert.deepEqual(created[0], ['dataDir']);
  await service.signIn();
  await service._waitForSignIn();
  assert.equal(service.publicStatus().osEncryption, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'youtube-account', 'session.dat'), 'utf8')).protection, 'user-only-file');
});

// ════════════════════════ 什麼時候用帳號 ════════════════════════

test('用帳號的時機：先匿名；匿名因為「需要登入」失敗才帶 cookies 檔重試一次；跑完檔案就刪；其他錯誤不重試；沒登入不重試', async () => {
  const dataDir = freshDir('use');
  const { service } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }) });
  await service.refreshStatus();
  sources.setAccountProvider(service.provider);
  const needsAccount = (error) => error.code === 'AUTH';

  // 沒登入：匿名失敗就失敗
  const calls = [];
  await assert.rejects(sources.anonymousFirst(async (args) => { calls.push(args); const e = new Error('x'); e.code = 'AUTH'; throw e; }, { needsAccount }));
  assert.deepEqual(calls, [[]]);

  await service.signIn();
  await service._waitForSignIn();
  // 匿名成功：不碰帳號
  calls.length = 0;
  assert.equal(await sources.anonymousFirst(async (args) => { calls.push(args); return 'ok'; }, { needsAccount }), 'ok');
  assert.deepEqual(calls, [[]]);
  // 匿名「需要登入」：用帳號重試一次，cookies 檔在跑的時候存在、裡面只有 youtube.com，跑完刪掉
  calls.length = 0;
  let seenFile = null;
  const result = await sources.anonymousFirst(async (args) => {
    calls.push(args);
    if (!args.length) { const e = new Error('Sign in to confirm your age'); e.code = 'AUTH'; throw e; }
    assert.equal(args[0], '--cookies');
    seenFile = args[1];
    const text = fs.readFileSync(seenFile, 'utf8');
    assert.ok(text.includes('.youtube.com'));
    assert.ok(!text.includes('google.com'));
    return 'with-session';
  }, { needsAccount });
  assert.equal(result, 'with-session');
  assert.equal(calls.length, 2);
  assert.equal(fs.existsSync(seenFile), false, 'cookies 檔跑完就刪');
  // 其他錯誤（例如網路）：不拿帳號重試
  calls.length = 0;
  await assert.rejects(sources.anonymousFirst(async (args) => { calls.push(args); throw new Error('network'); }, { needsAccount }));
  assert.deepEqual(calls, [[]]);
});

test('帳號被拒：重試仍要求登入 → 背後確認；確認是過期就標成過期、清掉帳號歌單；錯誤照常往上（這首失敗、播放照走）', async () => {
  const dataDir = freshDir('expired');
  let rejectSession = false;
  let clock = 1_000_000;
  // 登入後第一次讀歌單：服務暫時不可用（有冷卻）；之後時間往前、工作階段被拒（401）。
  const listPlaylists = async () => (rejectSession
    ? { ok: false, status: 401, json: async () => ({}), text: async () => '' }
    : { ok: false, status: 503, json: async () => ({}), text: async () => '' });
  const { service, emitted } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }), listPlaylists, now: () => clock });
  await service.refreshStatus();
  sources.setAccountProvider(service.provider);
  await service.signIn();
  await service._waitForSignIn();
  assert.equal(service.publicStatus().signedIn, true);
  assert.equal(service.publicStatus().playlistsCode, 'service-unavailable');
  rejectSession = true;
  clock += 60_000;
  const needsAccount = () => true;
  await assert.rejects(sources.anonymousFirst(async () => { throw new Error('Sign in required'); }, { needsAccount }), /Sign in required/);
  for (let i = 0; i < 50 && service.publicStatus().signedIn; i += 1) await new Promise((r) => setTimeout(r, 10));
  const status = service.publicStatus();
  assert.equal(status.signedIn, false);
  assert.equal(status.code, 'session-expired');
  assert.equal(status.outcome, 'session-expired');
  assert.deepEqual(status.playlists, []);
  assert.ok(!JSON.stringify(emitted).includes(SECRET));
});

test('登出：刪掉保存檔與登入用的瀏覽器設定檔；狀態回到未登入', async () => {
  const dataDir = freshDir('signout');
  const { service } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }) });
  await service.refreshStatus();
  await service.signIn();
  await service._waitForSignIn();
  fs.mkdirSync(path.join(dataDir, 'youtube-account', 'browser-profile'), { recursive: true });
  const result = await service.signOut();
  assert.equal(result.ok, true);
  assert.equal(service.publicStatus().signedIn, false);
  assert.equal(fs.existsSync(path.join(dataDir, 'youtube-account', 'session.dat')), false);
  assert.equal(fs.existsSync(path.join(dataDir, 'youtube-account', 'browser-profile')), false);
});

test('登入中再按一次：回「登入中」，不會開第二個視窗；取消會結束', async () => {
  const dataDir = freshDir('busy');
  let release;
  const service = createPlayerAccount({
    dataDir,
    secureStorage: createOsSecureStorage({ parentPort: null }),
    createAccount: (options) => createYouTubeAccount({
      ...options, log: null,
      findBrowserImpl: async () => ({ ok: true, kind: 'test', path: '/bin/true' }),
      runSignInFlowImpl: ({ signal }) => new Promise((resolve) => {
        release = () => resolve({ code: 'signed-in', cookies: COOKIES });
        signal.addEventListener('abort', () => resolve({ code: 'cancelled' }), { once: true });
      }),
    }),
  });
  await service.refreshStatus();
  assert.equal((await service.signIn()).ok, true);
  assert.equal(service.publicStatus().signingIn, true);
  assert.deepEqual(await service.signIn(), { ok: false, code: 'in-progress' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await service.cancelSignIn()).wasRunning, true);
  await service._waitForSignIn();
  assert.equal(service.publicStatus().outcome, 'cancelled');
  assert.equal(service.publicStatus().signedIn, false);
  assert.equal(typeof release, 'function');
});

// ════════════════════════ 路由：只給本機、不帶 cookie ════════════════════════

function routeHandlers(router, method, routePath) {
  const layer = router.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  return layer.route.stack.map((s) => s.handle);
}

async function callRoute(handlers, { address = '127.0.0.1', params = {}, body = {}, query = {} } = {}) {
  const req = { socket: { remoteAddress: address }, headers: {}, query, params, body, ip: address };
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      set(k, v) { this.headers[k] = v; return this; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, payload }); return this; },
    };
    let i = 0;
    const next = () => { const handler = handlers[i++]; if (handler) Promise.resolve(handler(req, res, next)).catch((e) => resolve({ status: 500, payload: { error: e.message } })); };
    next();
  });
}

test('路由：登入相關一律 requirePin＋只給本機（非本機 403、不呼叫服務）；回應只有狀態，不含 cookie 值', async () => {
  const router = require('../server/routes/api/player-mode');
  const requirePin = require('../server/middleware/require-pin');
  const accountModule = require('../server/services/player-account');
  const dataDir = freshDir('routes');
  const { service } = account({ dataDir, secureStorage: createOsSecureStorage({ parentPort: null }) });
  accountModule.setActive(service);
  const paths = [
    ['get', '/player/account'], ['post', '/player/account/sign-in'], ['post', '/player/account/cancel'],
    ['post', '/player/account/sign-out'], ['post', '/player/account/playlists/refresh'], ['post', '/player/account/playlists/:id/open'],
  ];
  for (const [method, routePath] of paths) {
    const handlers = routeHandlers(router, method, routePath);
    assert.equal(handlers[0], requirePin, `${routePath} 先過 requirePin（控制權限＋PIN）`);
    const remote = await callRoute(handlers.slice(1), { address: '192.168.1.20', params: { id: 'LM' } });
    assert.equal(remote.status, 403, `${routePath} 非本機一律 403`);
    assert.equal(remote.payload.code, 'ACCOUNT_LOCAL_ONLY');
  }
  const signIn = await callRoute(routeHandlers(router, 'post', '/player/account/sign-in').slice(1));
  assert.equal(signIn.status, 202);
  await service._waitForSignIn();
  const read = routeHandlers(router, 'get', '/player/account').slice(1);
  let refreshes = 0;
  const ensure = service.ensurePlaylistsOnce;
  service.ensurePlaylistsOnce = () => { refreshes++; return ensure(); };
  const check = await callRoute(read, { query: { statusOnly: '1' } });
  assert.equal(check.payload.account.signedIn, true);
  assert.equal(check.payload.account.playlists, undefined);
  assert.equal(refreshes, 0);
  const status = await callRoute(read);
  assert.equal(refreshes, 1);
  assert.equal(status.payload.account.signedIn, true);
  assert.ok(!JSON.stringify(status.payload).includes(SECRET));
  assert.ok(!JSON.stringify(signIn.payload).includes(SECRET));
  const out = await callRoute(routeHandlers(router, 'post', '/player/account/sign-out').slice(1));
  assert.equal(out.payload.account.signedIn, false);
  accountModule.setActive(null);
});

test('原始碼守衛：播放模式這一層沒有任何地方把 cookie 內容送出去或寫進日誌', () => {
  const files = ['server/services/player-account.js', 'server/services/player-mode-sources.js', 'server/routes/api/player-mode.js', 'server/services/os-secure-storage.js', 'electron/secure-storage-bridge.js'];
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.ok(!/log\.[a-z]+\([^)]*(?:cookie|args|data)\b[^)]*\)/i.test(source.replace(/\/\/.*$/gm, '')), `${file}：日誌不能帶 cookie／參數／資料`);
    assert.ok(!/console\.(log|warn|error)/.test(source), `${file}：不用 console`);
  }
});

// ════════════════════════ 播放模式裡的使用 ════════════════════════

function playerWith({ audio, provider }) {
  const { createPlayerMode } = require('../server/services/player-mode');
  const TwitchRequestSettings = require('../public/js/twitch-request-settings');
  sources.setAccountProvider(provider);
  const io = { emit() {}, to() { return { emit() {} }; } };
  const ctx = { playState: { isPlaying: false, playlist: [], twitchRequestSettings: TwitchRequestSettings.getDefaults() }, trackOffsets: new Map(), manualLyricsCache: new Map(), persistState() {}, broadcastState() {}, emitSetlist() {} };
  return createPlayerMode({
    io, ctx, dataDir: freshDir('pm'), downloadsDir: process.env.ELITESAND_DOWNLOADS_DIR,
    libraryStore: { getEntry: () => null, getLibrary: () => [], audioExists: () => false, deriveYouTubeVideoId: () => '' },
    getAudioProcessor: () => audio,
    getLyricsEngine: () => ({ parseByType: () => [] }),
    getRomanizer: () => ({ needsRomanization: () => false }),
    saveDebounceMs: 1,
  });
}

test('播放模式：下載先匿名，「需要登入」才用帳號重試一次；喜歡的音樂一定用帳號；貼上的公開清單不碰帳號', async () => {
  const sessionRuns = [];
  const provider = {
    available: () => true,
    listPlaylists: async () => [{ id: 'LM', title: null, kind: 'liked', count: null }, { id: 'PLmine0001', title: '我的清單', kind: 'playlist', count: 2 }],
    withSession: async (run) => { sessionRuns.push(true); return run(['--cookies', '/tmp/run/cookies.txt']); },
    checkSession: () => {},
  };
  const fetches = [];
  const listings = [];
  const audio = {
    isYouTubeAuthRequiredError: (e) => e.code === 'YOUTUBE_AUTH_REQUIRED',
    async fetchForPlayer(url, options) {
      fetches.push(options.cookieArgs || []);
      if (!options.cookieArgs) { const e = new Error('Sign in to confirm your age'); e.code = 'YOUTUBE_AUTH_REQUIRED'; throw e; }
      const id = new URL(url).searchParams.get('v');
      fs.mkdirSync(options.cacheDir, { recursive: true });
      fs.writeFileSync(path.join(options.cacheDir, `${id}.mp3`), Buffer.alloc(1024, 1));
      return { id, filename: `${id}.mp3`, title: '限制級的虛構歌', artist: '某人', duration: 100, source: 'youtube', videoId: id };
    },
    async getPlaylistDetails(url, _limit, cookieArgs) {
      listings.push({ url, cookieArgs });
      const list = new URL(url).searchParams.get('list');
      if (list === 'LM' && !cookieArgs.length) throw new Error('should not read LM anonymously');
      if (list === 'PLmine0001' && !cookieArgs.length) return { title: '', entries: [] }; // 私人清單匿名看是空的
      return { title: 'x', entries: [{ id: 'vidAAAAAAA1', title: 'A - B', channel: 'C' }] };
    },
  };
  const player = playerWith({ audio, provider });
  player.playItems([{ key: 'yt:vidAAAAAAA1', title: 'x' }], 'yt:vidAAAAAAA1');
  const fetched = await player.fetchToCache('yt:vidAAAAAAA1');
  assert.equal(fetched.ok, true);
  assert.deepEqual(fetches, [[], ['--cookies', '/tmp/run/cookies.txt']], '匿名一次、帳號一次');

  await player.openAccountPlaylist('LM');
  assert.deepEqual(listings.map((l) => l.cookieArgs.length > 0), [true], '喜歡的音樂直接用帳號');
  listings.length = 0;
  await player.openAccountPlaylist('PLmine0001');
  assert.deepEqual(listings.map((l) => l.cookieArgs.length > 0), [false, true], '其他帳號清單：先匿名，匿名看不到才用帳號');
  listings.length = 0;
  sessionRuns.length = 0;
  const added = await player.addPlaylist('https://www.youtube.com/playlist?list=PLpublic0001');
  assert.equal(added.ok, true);
  assert.deepEqual(listings.map((l) => l.cookieArgs.length > 0), [false]);
  assert.equal(sessionRuns.length, 0, '公開清單沒用到帳號');
  sources.setAccountProvider(null);
});

test('播放模式：沒登入時跟 Phase 1 一樣（貼上的清單、匿名下載）；帳號重試失敗只讓這首失敗', async () => {
  const fetches = [];
  const audio = {
    isYouTubeAuthRequiredError: () => true,
    async fetchForPlayer(url, options) { fetches.push(options.cookieArgs || []); const e = new Error('Sign in'); e.code = 'YOUTUBE_AUTH_REQUIRED'; throw e; },
    async getPlaylistDetails() { return { title: '公開', entries: [{ id: 'vidBBBBBBB2', title: 'x', channel: 'y' }] }; },
  };
  const player = playerWith({ audio, provider: null });
  assert.equal((await player.addPlaylist('https://www.youtube.com/playlist?list=PLpublic0002')).ok, true);
  player.playItems([{ key: 'yt:vidBBBBBBB2', title: 'x' }], 'yt:vidBBBBBBB2');
  await assert.rejects(player.fetchToCache('yt:vidBBBBBBB2'));
  assert.deepEqual(fetches, [[]], '沒登入：不重試');
  assert.equal(player.panelState().account.available, false);
});


function fixtureResponse(id) {
  const tile = { musicTwoRowItemRenderer: { title: { runs: [{ text: id }] }, navigationEndpoint: { browseEndpoint: { browseId: 'VL' + id } } } };
  const shelf = { sectionListRenderer: { contents: [{ gridRenderer: { items: [tile] } }] } };
  return new Response(JSON.stringify({ contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: shelf } }] } } }), { status: 200 });
}

test('YouTube account in-flight playlist reads and cooldown are scoped to the session that started them', async () => {
  const dataDir = freshDir('inflight-session');
  const pending = [];
  let identity = 0;
  const module = createYouTubeAccount({
    dataDir, log: null, env: { ...process.env, USERPROFILE: ROOT },
    findBrowserImpl: async () => ({ ok: true, kind: 'test', path: '/bin/true' }),
    runSignInFlowImpl: async () => ({
      code: 'signed-in', cookies: COOKIES.map((c) => ({ ...c, value: c.value + '-fixture-' + identity })),
    }),
    fetchImpl: async () => new Promise((resolve) => pending.push(resolve)),
  });
  const waitForCalls = async (count) => {
    for (let i = 0; i < 50 && pending.length < count; i++) await new Promise(setImmediate);
    assert.equal(pending.length, count);
  };
  let first, second, joined, refreshed;
  try {
    assert.ok((await module.signIn()).ok);
    first = module.listMyPlaylists();
    await waitForCalls(1);
    assert.ok((await module.signOut()).ok);
    identity++;
    assert.ok((await module.signIn()).ok);
    second = module.listMyPlaylists();
    await waitForCalls(2);
    // The old request must not pass its response through, cool down the new
    // session, or remove the newer in-flight marker when it finishes.
    pending[0](new Response(null, { status: 429 }));
    assert.deepEqual(await first, { ok: false, code: 'superseded' });
    joined = module.listMyPlaylists();
    await waitForCalls(2);
    pending[1](fixtureResponse('PLcurrent'));
    assert.ok((await second).playlists.some((p) => p.id === 'PLcurrent'));
    assert.deepEqual(await second, await joined);
    refreshed = module.listMyPlaylists();
    await waitForCalls(3);
    pending[2](fixtureResponse('PLfresh'));
    assert.ok((await refreshed).playlists.some((p) => p.id === 'PLfresh'));
  } finally {
    pending.forEach((resolve) => resolve(fixtureResponse('PLfinally')));
    await Promise.allSettled([first, second, joined, refreshed]);
    await module.signOut();
  }
});

test('switching accounts through the panel only publishes the second session’s playlist', async () => {
  const dataDir = freshDir('panel-account-switch');
  const pending = [];
  const { service, emitted } = account({
    dataDir,
    secureStorage: { probe: async () => false },
    listPlaylists: () => new Promise((resolve) => pending.push(resolve)),
  });
  const waitFor = async (condition) => {
    for (let i = 0; i < 90 && !condition(); i++) await new Promise(setImmediate);
    assert.ok(condition());
  };
  try {
    assert.ok((await service.signIn()).started);
    await waitFor(() => pending.length === 1);
    assert.ok((await service.signOut()).ok);
    assert.ok((await service.signIn()).started);
    await waitFor(() => pending.length === 2);
    pending[0](fixtureResponse('PLformer'));
    await new Promise(setImmediate);
    assert.equal(service.publicStatus().playlistsLoading, true);
    assert.ok(!emitted.some((state) => state.playlists.some((p) => p.id === 'PLformer')));
    pending[1](fixtureResponse('PLcurrent'));
    await waitFor(() => service.publicStatus().playlists.some((p) => p.id === 'PLcurrent'));
    assert.equal(service.publicStatus().playlistsLoading, false);
    assert.ok(!emitted.some((state) => state.playlists.some((p) => p.id === 'PLformer')));
  } finally {
    pending.forEach((resolve) => resolve(fixtureResponse('PLfinally')));
    await service._waitForSignIn();
    await service.signOut();
  }
});
