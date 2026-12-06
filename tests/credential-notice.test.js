'use strict';

// 「之前保存的登入打不開」的提示：狀態只多一個代號 savedLogin（'unreadable' 或 null），
// 面板依代號顯示五種語言的固定文字；任何地方都不帶登入內容。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-cred-notice-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const { createJsonStore } = require('../server/services/json-store');
const { createCredentialVault } = require('../server/services/credential-vault');
const { createSealedCredentialFile } = require('../server/services/sealed-credential-file');
const { TwitchService } = require('../server/services/twitch-service');
const { createNekoliveService } = require('../server/services/nekolive-service');
const i18n = require('../public/js/i18n');

const KEYS = ['twitch.runtime.savedLoginUnreadable', 'donation.nekoSavedLoginUnreadable'];

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-cred-notice-case-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function xorStorage(key) {
  const xor = (buffer) => Buffer.from(Buffer.from(buffer).map((b) => b ^ key));
  return {
    usable: true,
    async encrypt(text) { return xor(Buffer.from(`v10${text}`, 'utf8')); },
    async decrypt(buffer) {
      const plain = xor(buffer).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

const jsonStore = (file, extra = {}) => createJsonStore({
  file, defaultValue: null, mode: 0o600,
  serialize: (credentials) => ({ credentials }),
  deserialize: (document) => document.credentials,
  validate: (document) => !!document && (document.credentials === null || typeof document.credentials === 'object'),
  ...extra,
});

/** 別台電腦存的加密檔（這台解不開），包成 store。active=false 時模擬「沒有桌面殼」。 */
async function lockedStore(t, base, { active = true, clearOnEmptySave = false } = {}) {
  const dir = tempDir(t);
  await createSealedCredentialFile({ file: path.join(dir, `${base}.sealed`), purpose: base })
    .write(xorStorage(0x11), { schemaVersion: 1, credentials: { accessToken: 'MARKER-a', refreshToken: 'MARKER-r', userId: '1' } });
  const vault = active
    ? createCredentialVault({ storage: xorStorage(0x5a), platform: 'win32', env: {}, enabledPlatforms: ['win32'] })
    : createCredentialVault({ storage: null });
  const store = vault.wrapStore({ purpose: base, store: jsonStore(path.join(dir, `${base}.json`)), sealedFile: path.join(dir, `${base}.sealed`), clearOnEmptySave });
  await vault.prepare();
  return { dir, store, vault };
}

function twitchService(authStore) {
  const memory = { load: () => [], save: () => true };
  return new TwitchService({
    config: { twitchClientId: 'fixture' },
    pendingStore: memory, historyStore: memory, refundStore: memory,
    sessionStore: { load: () => null, save: () => true },
    authStore,
  });
}

function nekoService(authStore) {
  return createNekoliveService({
    onDonation: () => {},
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    stores: { auth: authStore, state: { load: () => ({ seen: [] }), save: () => true }, logger: { warn() {}, info() {} } },
    timers: { setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval: () => {} },
  });
}

// ─── 狀態 ───

for (const active of [true, false]) {
  test(`Twitch 狀態：保存的登入打不開時 savedLogin 是 'unreadable'；重新登入後變回 null（加密保存${active ? '啟用' : '不啟用'}）`, async (t) => {
    const { store } = await lockedStore(t, 'twitch-auth', { active });
    const service = twitchService(store);
    t.after(() => service.stop());
    const status = service.status();
    assert.equal(status.savedLogin, 'unreadable');
    assert.equal(status.authorized, false);
    assert.doesNotMatch(JSON.stringify(status), /MARKER/);
    service.auth = { accessToken: 'MARKER-new', refreshToken: 'MARKER-new-r', userId: '9', userLogin: 'fresh', scopes: [] };
    store.save(service.auth);
    assert.equal(service.status().savedLogin, null);
  });

  test(`NekoLive 狀態：保存的登入打不開時 savedLogin 是 'unreadable'；解除連結後變回 null（加密保存${active ? '啟用' : '不啟用'}）`, async (t) => {
    const { store, dir } = await lockedStore(t, 'nekolive-auth', { active, clearOnEmptySave: true });
    const service = nekoService(store);
    t.after(() => service.stop());
    assert.equal(service.status().savedLogin, 'unreadable');
    assert.equal(service.status().connected, false);
    assert.doesNotMatch(JSON.stringify(service.status()), /MARKER/);
    await service.disconnect(); // 使用者決定不要了：檔案刪掉，提示消失
    assert.equal(service.status().savedLogin, null);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('.sealed')), []);
  });
}

test('沒有保存的登入、或 store 沒有提示功能（測試替身、舊的呼叫端）：savedLogin 一律 null', async (t) => {
  const dir = tempDir(t);
  const vault = createCredentialVault({ storage: xorStorage(0x5a), platform: 'win32', env: {}, enabledPlatforms: ['win32'] });
  const store = vault.wrapStore({ purpose: 'twitch-auth', store: jsonStore(path.join(dir, 'twitch-auth.json')), sealedFile: path.join(dir, 'twitch-auth.sealed') });
  const twitch = twitchService(store);
  const plain = twitchService({ load: () => null, save: () => true, clear: () => true });
  const neko = nekoService({ load: () => null, save: () => true });
  t.after(() => { twitch.stop(); plain.stop(); neko.stop(); });
  assert.equal(twitch.status().savedLogin, null);
  assert.equal(plain.status().savedLogin, null);
  assert.equal(neko.status().savedLogin, null);
});

// ─── 面板 ───

const donationSource = fs.readFileSync(path.join(__dirname, '../public/js/app-donation-show.js'), 'utf8');
const twitchSource = fs.readFileSync(path.join(__dirname, '../public/js/app-twitch.js'), 'utf8');
const cut = (source, start, end) => {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, `找不到 ${start}`);
  return source.slice(a, b);
};

function nekoPanel() {
  const element = () => ({ dataset: {}, textContent: '', hidden: false, disabled: false });
  const ui = { nekoState: element(), nekoNote: element(), nekoConnect: element(), nekoDisconnect: element() };
  const context = { ui, t: (key) => `t:${key}`, donations: { enabled: true }, neko: null, nekoNotice: '', nekoBusy: false };
  vm.runInNewContext(`${cut(donationSource, '  function renderNeko()', '  function applySettings(')}\nthis.renderNeko = renderNeko;`, context);
  return {
    ui,
    show(status, notice = '') {
      vm.runInNewContext(`neko = ${JSON.stringify(status)}; nekoNotice = ${JSON.stringify(notice)}; renderNeko();`, context);
      return ui.nekoNote.textContent;
    },
  };
}

test('NekoLive 面板：沒連結且之前的登入打不開時顯示提示；其他提示優先；連上後消失', () => {
  const panel = nekoPanel();
  assert.equal(panel.show({ connected: false, savedLogin: 'unreadable' }), 't:donation.nekoSavedLoginUnreadable');
  assert.equal(panel.ui.nekoConnect.hidden, false, '連結按鈕要在');
  assert.equal(panel.show({ connected: false, savedLogin: null }), '');
  assert.equal(panel.show({ connected: false, savedLogin: 'unreadable' }, 'donation.nekoWaiting'), 't:donation.nekoWaiting');
  assert.equal(panel.show({ connected: true, account: { name: 'x' }, savedLogin: null }), '');
});

function twitchPanel() {
  const elements = {};
  const el = (id) => (elements[id] ||= { textContent: '', hidden: false, disabled: false });
  const context = { el, t: (key) => `t:${key}`, applyRewardRuntimeStatus() {}, updateMainStatus() {}, localizeRuntimeError: (value) => value, formatNumber: String, Date };
  vm.runInNewContext(`${cut(twitchSource, '  function renderRuntimeStatus(data)', '  function renderRuntimeStatusError(')}\nthis.render = renderRuntimeStatus;`, context);
  return (data) => { context.render(data); return el('twitch-status').textContent; };
}

test('Twitch 面板：沒授權且之前的登入打不開時顯示提示，否則照舊', () => {
  const render = twitchPanel();
  assert.equal(render({ configured: true, authorized: false, savedLogin: 'unreadable' }), 't:twitch.runtime.savedLoginUnreadable');
  assert.equal(render({ configured: true, authorized: false, savedLogin: null }), 't:twitch.runtime.notConnectedHint');
  assert.equal(render({ configured: true, authorized: false }), 't:twitch.runtime.notConnectedHint');
  assert.equal(render({ configured: true, authorized: false, savedLogin: 'unreadable', deviceAuthorization: { userCode: 'ABCD', verificationUri: 'https://example.invalid' } }), 't:twitch.runtime.enterCode');
});

// ─── 文字 ───

test('提示文字：五種語言都有、沒有表情符號、語氣跟播放模式的「之前的登入打不開」一致', () => {
  const tone = i18n.catalogs['zh-TW']['playerMode.account.msg.storageLocked'];
  assert.match(tone, /之前的登入在這台電腦上打不開了/);
  for (const key of KEYS) {
    for (const locale of i18n.LOCALES) {
      const text = i18n.catalogs[locale][key];
      assert.ok(typeof text === 'string' && text.trim(), `${locale}.${key}`);
      assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, `${locale}.${key} 不可有表情符號`);
    }
    assert.match(i18n.catalogs['zh-TW'][key], /之前保存的 .+在這台電腦上打不開了，請/);
    assert.match(i18n.catalogs['zh-CN'][key], /之前保存的 .+在这台电脑上打不开了，请/);
    assert.match(i18n.catalogs.en[key], /can no longer be opened on this computer/);
  }
  // 面板引用的鍵要是完整的字面字串（i18n 檢查才找得到）。
  assert.ok(twitchSource.includes("t('twitch.runtime.savedLoginUnreadable')"));
  assert.ok(donationSource.includes("t('donation.nekoSavedLoginUnreadable')"));
});
