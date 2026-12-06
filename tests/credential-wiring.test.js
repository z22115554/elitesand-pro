'use strict';

// 登入資料加密保存接到 Twitch、NekoLive：
// - 不啟用時（測試環境、macOS／Linux、沒有桌面殼）兩個 store 的行為跟以前一樣，只多了「解除連結會刪加密檔」。
// - 啟用時，啟動當下殼沒空解密的話，晚到的登入會走「啟動時就有登入」那條既有的路接上服務；
//   使用者在這之間已經重新登入或解除連結，晚到的舊登入不能蓋掉。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-cred-wiring-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const { createJsonStore } = require('../server/services/json-store');
const { createCredentialVault, getCredentialVault } = require('../server/services/credential-vault');
const { createSealedCredentialFile } = require('../server/services/sealed-credential-file');
const twitchStore = require('../server/services/twitch-store');
const { getNekoliveAuthStore } = require('../server/services/nekolive-auth-store');
const { TwitchService } = require('../server/services/twitch-service');
const { createNekoliveService } = require('../server/services/nekolive-service');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, label) {
  const deadline = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`等不到：${label}`);
    await wait(5);
  }
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-cred-wiring-case-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const names = (dir) => fs.readdirSync(dir).sort();

/** 可逆的假加解密（等同桌面殼＋作業系統）；hold 時請求先卡住，release 才回。 */
function fakeStorage() {
  const control = { hold: false, held: [] };
  const xor = (buffer) => Buffer.from(Buffer.from(buffer).map((b) => b ^ 0x5a));
  const gate = async () => { if (control.hold) await new Promise((resolve) => control.held.push(resolve)); };
  return {
    usable: true,
    control,
    release() { control.hold = false; for (const resolve of control.held.splice(0)) resolve(); },
    async encrypt(text) { await gate(); return xor(Buffer.from(`v10${text}`, 'utf8')); },
    async decrypt(buffer) {
      await gate();
      const plain = xor(buffer).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

function activeVault(storage) {
  return createCredentialVault({ storage, platform: 'win32', env: {}, enabledPlatforms: ['win32'], pendingRetryMs: [10], sealRetryMs: [10] });
}

function twitchDisk(dir) {
  return createJsonStore({
    file: path.join(dir, 'twitch-auth.json'),
    defaultValue: null,
    mode: 0o600,
    migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, credentials: legacy })]]),
    serialize: (credentials) => ({ credentials }),
    deserialize: (document) => document.credentials,
    validate: (document) => document.credentials && typeof document.credentials === 'object' && !Array.isArray(document.credentials),
  });
}

function nekoDisk(dir) {
  return createJsonStore({
    file: path.join(dir, 'nekolive-auth.json'),
    defaultValue: null,
    mode: 0o600,
    serialize: (credentials) => ({ credentials }),
    deserialize: (document) => document.credentials,
    validate: (document) => !!document && (document.credentials === null || typeof document.credentials === 'object'),
  });
}

async function seedSealed(dir, base, purpose, credentials, storage) {
  await createSealedCredentialFile({ file: path.join(dir, `${base}.sealed`), purpose }).write(storage, { schemaVersion: 1, credentials });
}

const FAR_FUTURE = Date.now() + 3600e3;
const twitchLogin = (tag) => ({ accessToken: `MARKER-a-${tag}`, refreshToken: `MARKER-r-${tag}`, expiresAt: FAR_FUTURE, scopes: [], userId: '42', userLogin: `login-${tag}` });

function twitchService(authStore, statuses = []) {
  const memory = { load: () => [], save: () => true };
  const service = new TwitchService({
    config: { twitchClientId: 'fixture' },
    pendingStore: memory, historyStore: memory, refundStore: memory,
    sessionStore: { load: () => null, save: () => true },
    authStore,
    onStatusChange: (status) => statuses.push(status),
  });
  const connects = [];
  service.connectEventSub = () => connects.push(service.auth && service.auth.userLogin);
  service.scheduleReconnect = () => {};
  service.refreshLiveState = async () => {};
  service.setManagedRewardPaused = async () => {};
  return { service, connects };
}

/** 啟動當下殼沒空：只剩加密檔，解密卡住，prepare 等到時限就先開機。 */
async function bootWithBusyShell(t, { base, purpose, wrap, credentials }) {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await seedSealed(dir, base, purpose, credentials, storage);
  storage.control.hold = true;
  const vault = activeVault(storage);
  const store = wrap(vault, dir);
  assert.deepEqual(await vault.prepare({ budgetMs: 20 }), { active: true, pending: 1 });
  return { dir, storage, vault, store };
}

const wrapTwitch = (vault, dir) => vault.wrapStore({ purpose: 'twitch-auth', store: twitchDisk(dir), sealedFile: path.join(dir, 'twitch-auth.sealed') });
const wrapNeko = (vault, dir) => vault.wrapStore({ purpose: 'nekolive-auth', store: nekoDisk(dir), sealedFile: path.join(dir, 'nekolive-auth.sealed'), clearOnEmptySave: true });

// ─── 不啟用（測試環境就是這種）：跟以前一樣 ───

test('伺服器共用的 store：測試環境不啟用加密保存，Twitch 照舊寫 twitch-auth.json', () => {
  const dataDir = process.env.ELITESAND_DATA_DIR;
  assert.equal(getCredentialVault().active, false);
  assert.equal(twitchStore.STORE_FILE, path.join(dataDir, 'twitch-auth.json'));
  assert.equal(twitchStore.SEALED_FILE, path.join(dataDir, 'twitch-auth.sealed'));
  assert.equal(twitchStore.load(), null);
  assert.equal(twitchStore.save(twitchLogin('plain')), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(twitchStore.STORE_FILE, 'utf8')).credentials, twitchLogin('plain'));
  assert.deepEqual(twitchStore.load(), twitchLogin('plain'));
  assert.equal(twitchStore.notice(), null);
  // 解除連結：連一份（例如之前在 Windows 存的）加密檔也一起刪掉。
  fs.writeFileSync(twitchStore.SEALED_FILE, 'sealed');
  fs.writeFileSync(`${twitchStore.SEALED_FILE}.last-good`, 'sealed');
  assert.equal(twitchStore.clear(), true);
  assert.deepEqual(names(dataDir).filter((name) => name.startsWith('twitch-auth')), []);
});

test('伺服器共用的 store：NekoLive 只有一份；存 null（解除連結）時加密檔一起刪', () => {
  const dataDir = process.env.ELITESAND_DATA_DIR;
  const store = getNekoliveAuthStore();
  assert.equal(store, getNekoliveAuthStore());
  assert.equal(store.file, path.join(dataDir, 'nekolive-auth.json'));
  assert.equal(store.sealedFile, path.join(dataDir, 'nekolive-auth.sealed'));
  store.save({ refreshToken: 'MARKER-r' });
  fs.writeFileSync(store.sealedFile, 'sealed');
  store.save(null);
  assert.equal(fs.existsSync(store.sealedFile), false);
  assert.equal(store.load(), null);
});

// ─── Twitch：晚到的登入 ───

test('Twitch：啟動時殼沒空，服務先以「需要授權」開始；登入晚到後照「有保存的登入」那條路連上', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'twitch-auth', purpose: 'twitch-auth', wrap: wrapTwitch, credentials: twitchLogin('saved') });
  const statuses = [];
  const { service, connects } = twitchService(store, statuses);
  t.after(() => service.stop());
  assert.equal(service.auth, null);
  service.start();
  assert.equal(service.connectionState, 'authorization_required');
  storage.release();
  await until(() => connects.length === 1, '晚到的登入接上');
  assert.deepEqual(connects, ['login-saved']);
  assert.equal(service.status().authorized, true);
  assert.equal(service.status().broadcasterLogin, 'login-saved');
  assert.ok(statuses.some((status) => status.connectionState === 'connecting'));
});

test('Twitch：登入在 start() 之前就到了：只記下來，start() 時照常使用', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'twitch-auth', purpose: 'twitch-auth', wrap: wrapTwitch, credentials: twitchLogin('saved') });
  const { service, connects } = twitchService(store);
  t.after(() => service.stop());
  storage.release();
  await until(() => !!service.auth, '登入記下來');
  assert.deepEqual(connects, []);
  service.start();
  await until(() => connects.length === 1, 'start 之後連上');
});

test('Twitch：殼沒空的期間使用者重新登入：晚到的舊登入不理', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'twitch-auth', purpose: 'twitch-auth', wrap: wrapTwitch, credentials: twitchLogin('saved') });
  const { service, connects } = twitchService(store);
  t.after(() => service.stop());
  service.start();
  // 跟 saveValidatedToken 一樣：設定登入並存檔。
  service.auth = twitchLogin('fresh');
  store.save(service.auth);
  storage.release();
  await wait(40);
  assert.equal(service.auth.userLogin, 'login-fresh');
  assert.deepEqual(connects, []);
  assert.equal(store.load().userLogin, 'login-fresh');
});

test('Twitch：服務已經停止，晚到的登入不會讓它又連線', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'twitch-auth', purpose: 'twitch-auth', wrap: wrapTwitch, credentials: twitchLogin('saved') });
  const { service, connects } = twitchService(store);
  service.start();
  service.stop();
  storage.release();
  await wait(40);
  assert.equal(service.auth, null);
  assert.deepEqual(connects, []);
});

test('Twitch：保存的登入確定打不開：服務維持需要授權，並通知面板更新', async (t) => {
  const dir = tempDir(t);
  const elsewhere = fakeStorage();
  await seedSealed(dir, 'twitch-auth', 'twitch-auth', twitchLogin('saved'), elsewhere);
  // 這台電腦解不開（別台電腦或別的使用者存的）；先卡住，模擬殼晚一點才回答「解不開」。
  const here = fakeStorage();
  here.control.hold = true;
  here.decrypt = async () => {
    if (here.control.hold) await new Promise((resolve) => here.control.held.push(resolve));
    throw new Error('cannot decrypt');
  };
  const vault = activeVault(here);
  const store = wrapTwitch(vault, dir);
  await vault.prepare({ budgetMs: 20 });
  const statuses = [];
  const { service, connects } = twitchService(store, statuses);
  t.after(() => service.stop());
  service.start();
  const before = statuses.length;
  here.release();
  await until(() => store.notice() === 'unreadable', '確定打不開');
  await until(() => statuses.length > before, '通知面板');
  assert.equal(service.auth, null);
  assert.equal(service.connectionState, 'authorization_required');
  assert.deepEqual(connects, []);
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.sealed')), '打不開的檔案不刪');
});

// ─── NekoLive：晚到的登入、解除連結 ───

function nekoService(authStore, { now = () => Date.now() } = {}) {
  const calls = [];
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const fetchImpl = async (url, options = {}) => {
    const u = new URL(url);
    calls.push(u.pathname);
    if (u.pathname === '/oauth/revoke') return json(200, {});
    if (u.pathname === '/me/orders') return json(200, { data: { orders: [], pagination: { totalPages: 1 } } });
    return json(404, {});
  };
  const state = { load: () => ({ seen: [] }), save: () => true };
  const timers = { setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval: () => {} };
  const statuses = [];
  const service = createNekoliveService({
    onDonation: () => {}, fetchImpl, timers, now,
    stores: { auth: authStore, state, logger: { warn() {}, info() {} } },
    onStatus: (status) => statuses.push(status),
  });
  return { service, calls, statuses };
}

const nekoLogin = (tag) => ({ accessToken: `MARKER-na-${tag}`, refreshToken: `MARKER-nr-${tag}`, expiresAt: FAR_FUTURE, scope: 'orders:read', connectedAt: 1, account: { uuid: 'u', name: `name-${tag}` } });

test('NekoLive：啟動時殼沒空，晚到的登入走「剛完成連結」那條路開始輪詢', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'nekolive-auth', purpose: 'nekolive-auth', wrap: wrapNeko, credentials: nekoLogin('saved') });
  const { service, calls, statuses } = nekoService(store);
  t.after(() => service.stop());
  service.start();
  assert.equal(service.status().connected, false);
  storage.release();
  await until(() => service.status().connected, '晚到的登入接上');
  await until(() => calls.includes('/me/orders'), '開始輪詢');
  assert.equal(service.status().account.name, 'name-saved');
  assert.ok(statuses.some((status) => status.connected));
});

test('NekoLive：殼沒空的期間解除連結：晚到的登入不回來，檔案全部刪掉', async (t) => {
  const { dir, storage, store } = await bootWithBusyShell(t, { base: 'nekolive-auth', purpose: 'nekolive-auth', wrap: wrapNeko, credentials: nekoLogin('saved') });
  const { service } = nekoService(store);
  t.after(() => service.stop());
  service.start();
  await service.disconnect();
  storage.release();
  await wait(40);
  assert.equal(service.status().connected, false);
  assert.deepEqual(names(dir), []);
});

test('NekoLive：啟用加密保存時解除連結，磁碟上不留舊 token（明文備份也刪）', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const vault = activeVault(storage);
  const store = wrapNeko(vault, dir);
  const { service } = nekoService(store);
  t.after(() => service.stop());
  store.save(nekoLogin('a'));
  store.save(nekoLogin('b'));
  fs.writeFileSync(path.join(dir, 'nekolive-auth.json.last-good'), JSON.stringify({ schemaVersion: 1, credentials: nekoLogin('a') }));
  await service.disconnect();
  await vault.flush(2000);
  assert.deepEqual(names(dir), []);
});

test('NekoLive：服務停止後晚到的登入不會開始輪詢', async (t) => {
  const { storage, store } = await bootWithBusyShell(t, { base: 'nekolive-auth', purpose: 'nekolive-auth', wrap: wrapNeko, credentials: nekoLogin('saved') });
  const { service, calls } = nekoService(store);
  service.start();
  service.stop();
  storage.release();
  await wait(40);
  assert.equal(service.status().connected, false);
  assert.deepEqual(calls, []);
});

test('兩個服務的原始碼都透過共用的 store 存取登入檔（不各自開檔）', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.match(read('server/services/twitch-store.js'), /getCredentialVault\(\)\.wrapStore\(/);
  assert.match(read('server/services/nekolive-auth-store.js'), /getCredentialVault\(\)\.wrapStore\(/);
  assert.match(read('server/services/nekolive-service.js'), /auth: require\('\.\/nekolive-auth-store'\)\.getNekoliveAuthStore\(\)/);
  assert.doesNotMatch(read('server/services/nekolive-service.js'), /nekolive-auth\.json'\)/);
});
