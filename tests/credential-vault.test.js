'use strict';

// 登入資料的加密保存（credential-vault）：讀的規則、先明文後加密、清理順序、
// 殼沒回話時的重試與晚到的登入、解除連結要刪乾淨，以及任何地方都不可以漏出明文。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createJsonStore } = require('../server/services/json-store');
const { createCredentialVault, KILL_SWITCH_ENV, getCredentialVault } = require('../server/services/credential-vault');
const { createSealedCredentialFile } = require('../server/services/sealed-credential-file');
const { createOsSecureStorage } = require('../server/services/os-secure-storage');
const { attachSecureStorageResponder } = require('../electron/secure-storage-bridge');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, { timeoutMs = 2000, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (check()) return;
    if (Date.now() > deadline) throw new Error(`等不到：${label}`);
    await wait(5);
  }
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-vault-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const login = (tag) => ({ accessToken: `MARKER-access-${tag}`, refreshToken: `MARKER-refresh-${tag}`, userId: '42', userLogin: `MARKER-login-${tag}` });

/** Twitch 那種 store：v0 是沒有外層的舊格式，沒登入就是沒有檔案。 */
function twitchLikeStore(dir, extra = {}) {
  return createJsonStore({
    file: path.join(dir, 'twitch-auth.json'),
    defaultValue: null,
    mode: 0o600,
    migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, credentials: legacy })]]),
    serialize: (credentials) => ({ credentials }),
    deserialize: (document) => document.credentials,
    validate: (document) => document.credentials && typeof document.credentials === 'object' && !Array.isArray(document.credentials),
    ...extra,
  });
}

/** NekoLive 那種 store：解除連結是「存一份 credentials: null」。 */
function nekoLikeStore(dir) {
  return createJsonStore({
    file: path.join(dir, 'nekolive-auth.json'),
    defaultValue: null,
    mode: 0o600,
    serialize: (credentials) => ({ credentials }),
    deserialize: (document) => document.credentials,
    validate: (document) => !!document && (document.credentials === null || typeof document.credentials === 'object'),
  });
}

/** 假的加解密後端（等同桌面殼＋作業系統）：可逆、輸出看不出原文；可以叫它不回話、回失敗、或先卡住。 */
function fakeStorage({ key = 0x5a } = {}) {
  // hold：每一個請求都先卡住；holdOps：只卡住指定的動作（例如只卡「讀回確認」的 decrypt）。
  const control = { answering: true, failing: false, hold: false, holdOps: new Set(), held: [], calls: [], noReplyMs: 15 };
  const xor = (buffer) => Buffer.from(Buffer.from(buffer).map((b) => b ^ key));
  async function gate(op) {
    control.calls.push(op);
    if (control.hold || control.holdOps.has(op)) await new Promise((resolve) => control.held.push(resolve));
    if (!control.answering) {
      await wait(control.noReplyMs);
      throw Object.assign(new Error('no reply'), { code: 'NO_REPLY' });
    }
    if (control.failing) throw new Error('failed');
  }
  return {
    usable: true,
    control,
    release() { control.hold = false; for (const resolve of control.held.splice(0)) resolve(); },
    async encrypt(text) { await gate('encrypt'); return xor(Buffer.from(`v10${text}`, 'utf8')); },
    async decrypt(buffer) {
      await gate('decrypt');
      const plain = xor(buffer).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

function activeVault(storage, extra = {}) {
  const lines = [];
  const logger = { info: (...args) => lines.push(args.join(' ')), warn: (...args) => lines.push(args.join(' ')) };
  const vault = createCredentialVault({
    storage, platform: 'win32', env: {}, enabledPlatforms: ['win32'], logger,
    pendingRetryMs: [10], sealRetryMs: [10, 10, 10], ...extra,
  });
  return { vault, lines };
}

function wrapTwitch(vault, dir, extra) {
  return vault.wrapStore({ purpose: 'twitch-auth', store: twitchLikeStore(dir, extra), sealedFile: path.join(dir, 'twitch-auth.sealed') });
}
function wrapNeko(vault, dir) {
  return vault.wrapStore({ purpose: 'nekolive-auth', store: nekoLikeStore(dir), sealedFile: path.join(dir, 'nekolive-auth.sealed'), clearOnEmptySave: true });
}

const names = (dir) => fs.readdirSync(dir).sort();
const plainNames = (dir) => names(dir).filter((name) => name.includes('.json'));
const sealedNames = (dir) => names(dir).filter((name) => name.includes('.sealed'));
function assertNoPlaintext(dir, extraTexts = []) {
  const texts = [...extraTexts];
  for (const name of names(dir)) texts.push(fs.readFileSync(path.join(dir, name), 'utf8'));
  for (const text of texts) {
    for (const marker of ['MARKER', 'accessToken', 'refreshToken']) assert.equal(String(text).includes(marker), false, `不該出現 ${marker}`);
  }
}
/** 直接解開磁碟上的加密檔，看裡面是哪一份登入。 */
async function sealedValue(dir, storage, base = 'twitch-auth', purpose = 'twitch-auth') {
  const result = await createSealedCredentialFile({ file: path.join(dir, `${base}.sealed`), purpose }).read(storage);
  return result.state === 'ok' ? result.document.credentials : result.state;
}

// ─── 不啟用：跟沒有這個模組時一模一樣 ───

/** 把檔名裡的時間戳拿掉，兩個資料夾才比得起來。 */
function snapshot(dir, { skip = [] } = {}) {
  return names(dir).filter((name) => !skip.some((prefix) => name.startsWith(prefix))).map((name) => [
    name.replace(/\d{4}-\d{2}-\d{2}T[\d-]+Z(-\d+)?/, '<time>'),
    fs.readFileSync(path.join(dir, name), 'utf8'),
  ]);
}

const INACTIVE_REASONS = {
  '不是桌面殼啟動（沒有通道）': () => ({ storage: { ...fakeStorage(), usable: false }, platform: 'win32', env: {}, enabledPlatforms: ['win32'] }),
  '沒有給加解密後端': () => ({ storage: null, platform: 'win32', env: {}, enabledPlatforms: ['win32'] }),
  '平台不在名單內（macOS）': () => ({ storage: fakeStorage(), platform: 'darwin', env: {}, enabledPlatforms: ['win32'] }),
  '平台不在名單內（Linux）': () => ({ storage: fakeStorage(), platform: 'linux', env: {}, enabledPlatforms: ['win32'] }),
  '關閉開關': () => ({ storage: fakeStorage(), platform: 'win32', env: { [KILL_SWITCH_ENV]: '0' }, enabledPlatforms: ['win32'] }),
};

for (const [reason, options] of Object.entries(INACTIVE_REASONS)) {
  test(`不啟用（${reason}）：行為與磁碟內容跟原本的明文 store 完全一樣，既有的加密檔不讀不改`, async (t) => {
    const plainDir = tempDir(t);
    const vaultDir = tempDir(t);
    const sealedBytes = '{"format":"elitesand-sealed-credential","version":1,"purpose":"twitch-auth","protection":"os-encrypted","savedAt":1,"payload":"AAAA"}';
    fs.writeFileSync(path.join(vaultDir, 'twitch-auth.sealed'), sealedBytes);
    fs.writeFileSync(path.join(vaultDir, 'twitch-auth.sealed.last-good'), sealedBytes);
    for (const dir of [plainDir, vaultDir]) fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify(login('legacy')));

    const vaultOptions = options();
    const vault = createCredentialVault(vaultOptions);
    assert.equal(vault.active, false);
    const raw = twitchLikeStore(plainDir);
    const wrapped = wrapTwitch(vault, vaultDir);
    assert.deepEqual(await vault.prepare(), { active: false, pending: 0 });

    const steps = [
      (store) => store.load(),
      (store) => store.save(login('a')),
      (store) => store.save(login('b')),
      (store) => store.load(),
      (store) => store.save(null),
      (store) => store.load(),
    ];
    for (const step of steps) {
      assert.deepEqual(step(wrapped), step(raw));
      assert.deepEqual(snapshot(vaultDir, { skip: ['twitch-auth.sealed'] }), snapshot(plainDir));
      assert.equal(fs.readFileSync(path.join(vaultDir, 'twitch-auth.sealed'), 'utf8'), sealedBytes);
      assert.equal(fs.readFileSync(path.join(vaultDir, 'twitch-auth.sealed.last-good'), 'utf8'), sealedBytes);
    }
    await vault.flush();
    assert.deepEqual(vaultOptions.storage?.control?.calls || [], [], '不啟用時不可以去問加解密');
    assert.equal(wrapped.notice(), null);

    // 唯一的例外：使用者明確解除連結，加密檔也要一起刪。明文那邊照舊（只刪主檔和備份）。
    assert.equal(wrapped.clear(), raw.remove());
    assert.deepEqual(snapshot(vaultDir), snapshot(plainDir));
    assert.deepEqual(sealedNames(vaultDir), []);
  });
}

test('不啟用：沒有明文、只有加密檔時，提示「之前的登入打不開」，檔案不動；重新登入後提示消失', async (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'twitch-auth.sealed'), 'whatever');
  const vault = createCredentialVault({ storage: fakeStorage(), platform: 'darwin', env: {}, enabledPlatforms: ['win32'] });
  const wrapped = wrapTwitch(vault, dir);
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.notice(), 'unreadable');
  assert.equal(fs.readFileSync(path.join(dir, 'twitch-auth.sealed'), 'utf8'), 'whatever');
  assert.equal(wrapped.save(login('new')), true);
  assert.equal(wrapped.notice(), null);
  assert.equal(fs.readFileSync(path.join(dir, 'twitch-auth.sealed'), 'utf8'), 'whatever');
  assert.deepEqual(wrapped.load(), login('new'));
});

test('不啟用：NekoLive 那種「存 null 就是解除連結」也會把加密檔刪掉，明文照舊', async (t) => {
  const plainDir = tempDir(t);
  const vaultDir = tempDir(t);
  fs.writeFileSync(path.join(vaultDir, 'nekolive-auth.sealed'), 'whatever');
  const vault = createCredentialVault({ storage: null });
  const raw = nekoLikeStore(plainDir);
  const wrapped = wrapNeko(vault, vaultDir);
  for (const step of [(s) => s.load(), (s) => s.save(login('a')), (s) => s.load()]) assert.deepEqual(step(wrapped), step(raw));
  assert.equal(fs.existsSync(path.join(vaultDir, 'nekolive-auth.sealed')), true);
  assert.equal(wrapped.save(null), raw.save(null));
  assert.deepEqual(snapshot(vaultDir), snapshot(plainDir));
  assert.deepEqual(sealedNames(vaultDir), []);
});

test('預設的共用實例：測試環境（不是桌面殼）一定不啟用', () => {
  assert.equal(getCredentialVault().active, false);
  assert.equal(getCredentialVault(), getCredentialVault());
});

// ─── 啟用：搬家、讀的規則 ───

test('舊的明文登入：一啟動就讀得到（不用等加密），背景加密完才刪明文，之後只剩加密檔', async (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify(login('legacy'))); // v0 舊格式
  const storage = fakeStorage();
  storage.control.hold = true; // 加密先卡住
  const { vault, lines } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  assert.deepEqual(wrapped.load(), login('legacy'));
  await wait(20);
  assert.ok(plainNames(dir).includes('twitch-auth.json'), '加密完成前明文必須還在');
  assert.deepEqual(sealedNames(dir), []);
  storage.release();
  await vault.flush(2000);
  assert.deepEqual(names(dir), ['twitch-auth.sealed', 'twitch-auth.sealed.last-good']);
  assert.deepEqual(await sealedValue(dir, storage), login('legacy'));
  assertNoPlaintext(dir, lines);
  assert.deepEqual(wrapped.load(), login('legacy'));

  // 下次啟動：只剩加密檔，prepare 之後 load 就拿得到。
  const next = activeVault(storage);
  const again = wrapTwitch(next.vault, dir);
  assert.deepEqual(await next.vault.prepare(), { active: true, pending: 0 });
  assert.deepEqual(again.load(), login('legacy'));
  assert.equal(again.notice(), null);
  await next.vault.flush();
  assert.deepEqual(names(dir), ['twitch-auth.sealed', 'twitch-auth.sealed.last-good']);
});

test('讀的規則：明文主檔 → 明文備份 → 加密檔 → 加密檔的備份', async (t) => {
  const storage = fakeStorage();
  async function seed(dir, { sealed, sealedBackup, main, backup }) {
    const file = createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' });
    if (sealedBackup) await file.write(storage, { schemaVersion: 1, credentials: sealedBackup });
    if (sealed) await file.write(storage, { schemaVersion: 1, credentials: sealed });
    if (sealed === 'broken') fs.writeFileSync(file.file, '{ broken');
    if (main) fs.writeFileSync(path.join(dir, 'twitch-auth.json'), main === 'broken' ? '{ broken' : JSON.stringify({ schemaVersion: 1, credentials: main }));
    if (backup) fs.writeFileSync(path.join(dir, 'twitch-auth.json.last-good'), JSON.stringify({ schemaVersion: 1, credentials: backup }));
  }
  const cases = [
    { label: '明文主檔贏過一切', disk: { main: login('main'), backup: login('backup'), sealed: login('sealed') }, expect: login('main') },
    { label: '主檔壞了用明文備份，不用加密檔', disk: { main: 'broken', backup: login('backup'), sealed: login('sealed') }, expect: login('backup') },
    { label: '主檔不在用明文備份', disk: { backup: login('backup'), sealed: login('sealed') }, expect: login('backup') },
    { label: '沒有明文用加密檔', disk: { sealed: login('sealed'), sealedBackup: login('older') }, expect: login('sealed') },
    { label: '明文壞光了用加密檔', disk: { main: 'broken', sealed: login('sealed') }, expect: login('sealed') },
    { label: '加密主檔壞了用加密備份', disk: { sealed: 'broken', sealedBackup: login('older') }, expect: login('older') },
    { label: '什麼都沒有', disk: {}, expect: null },
  ];
  for (const { label, disk, expect } of cases) {
    const dir = tempDir(t);
    await seed(dir, disk);
    const { vault } = activeVault(storage);
    const wrapped = wrapTwitch(vault, dir);
    await vault.prepare();
    assert.deepEqual(wrapped.load(), expect, label);
    assert.equal(wrapped.notice(), null, label);
    await vault.flush(2000);
    if (expect) {
      // 不管從哪裡讀到的，最後都收斂成「只剩加密檔，內容是剛剛用的那一份」。
      assert.deepEqual(plainNames(dir), [], label);
      assert.deepEqual(await sealedValue(dir, storage), expect, label);
    } else {
      assert.deepEqual(names(dir), [], label);
    }
  }
});

test('較新版本寫的明文檔：整個交回原本的 store（拒寫保護），不加密、不刪、加密檔也不碰', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const future = JSON.stringify({ schemaVersion: 9, credentials: login('future') });
  fs.writeFileSync(path.join(dir, 'twitch-auth.json'), future);
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' }).write(storage, { schemaVersion: 1, credentials: login('sealed') });
  const before = snapshot(dir);
  storage.control.calls.length = 0;
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  await vault.prepare();
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.save(login('new')), false);
  assert.equal(wrapped.clear(), false);
  assert.equal(wrapped.getStatus().writeBlocked, true);
  await vault.flush();
  assert.equal(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8'), future);
  assert.deepEqual(snapshot(dir).filter(([name]) => name.includes('.json')), before.filter(([name]) => name.includes('.json')));
  assert.deepEqual(vault.describe().items, [{ purpose: 'twitch-auth', state: 'delegated', notice: null }]);
});

// ─── 啟用：存檔 ───

test('存檔：save() 回來時明文已經在磁碟上（跟以前一樣同步），之後才換成加密檔', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault, lines } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  assert.equal(wrapped.load(), null);
  storage.control.hold = true;
  assert.equal(wrapped.save(login('a')), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8')).credentials, login('a'));
  assert.deepEqual(wrapped.load(), login('a'));
  storage.release();
  await vault.flush(2000);
  assert.deepEqual(names(dir), ['twitch-auth.sealed', 'twitch-auth.sealed.last-good']);
  assertNoPlaintext(dir, lines);

  // token 更新：再存一次，同樣先明文、後加密。
  assert.equal(wrapped.save(login('b')), true);
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.json')));
  await vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, storage), login('b'));
  assert.deepEqual(wrapped.load(), login('b'));
  assertNoPlaintext(dir, lines);
});

test('存檔：load() 給的是副本，改它不會影響保存的內容', async (t) => {
  const dir = tempDir(t);
  const { vault } = activeVault(fakeStorage());
  const wrapped = wrapTwitch(vault, dir);
  const mine = login('a');
  wrapped.save(mine);
  mine.accessToken = 'changed-after-save';
  const loaded = wrapped.load();
  loaded.refreshToken = 'changed-after-load';
  assert.deepEqual(wrapped.load(), login('a'));
  await vault.flush(2000);
});

test('存檔撞上還在進行的加密：舊的那一輪作廢，不可以刪掉新的明文，最後加密檔是最新的', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  storage.control.hold = true;
  wrapped.save(login('a'));
  await until(() => storage.control.held.length === 1, { label: 'a 的加密開始' });
  wrapped.save(login('b')); // a 還卡在加密
  // 只放 a 的加密回來；b 那一輪接著開始加密時會再被卡住，這時 a 那一輪一定已經結束。
  storage.control.held.splice(0).forEach((resolve) => resolve());
  await until(() => storage.control.held.length === 1, { label: 'b 的加密開始' });
  // a 那一輪回來了：它不可以寫加密檔，也不可以刪明文。
  assert.deepEqual(sealedNames(dir), [], '作廢的那一輪不可以寫加密檔');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8')).credentials, login('b'));
  storage.release();
  await vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, storage), login('b'));
});

test('存檔撞上「已寫完加密檔、正在讀回確認」：一樣不刪新的明文', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  storage.control.holdOps.add('decrypt'); // 只卡住「讀回確認」
  wrapped.save(login('a'));
  await until(() => storage.control.held.length === 1, { label: 'a 的讀回確認開始' });
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.sealed')));
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.json')));
  wrapped.save(login('b'));
  // 放 a 的讀回確認回來；等到 b 那一輪也卡在讀回確認時，a 那一輪一定已經結束。
  storage.control.held.splice(0).forEach((resolve) => resolve());
  await until(() => storage.control.held.length === 1, { label: 'b 的讀回確認開始' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8')).credentials, login('b'));
  storage.control.holdOps.clear();
  storage.release();
  await vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, storage), login('b'));
});

test('明文寫不進去（磁碟滿之類）：save 回 false，原本保存的登入不變', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  wrapped.save(login('a'));
  await vault.flush(2000);
  const original = fs.writeFileSync;
  t.after(() => { fs.writeFileSync = original; });
  fs.writeFileSync = () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); };
  assert.equal(wrapped.save(login('b')), false);
  fs.writeFileSync = original;
  await vault.flush(2000);
  assert.deepEqual(wrapped.load(), login('a'));
  assert.deepEqual(await sealedValue(dir, storage), login('a'));
});

// ─── 啟用：加密失敗、清理失敗、在任何一步被中斷 ───

test('加密一直失敗：登入不受影響，明文留著；下次啟動再試成功', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  storage.control.failing = true;
  const { vault, lines } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  assert.equal(wrapped.save(login('a')), true);
  await until(() => lines.some((line) => line.includes('seal-failed')), { label: '放棄重試' });
  assert.deepEqual(wrapped.load(), login('a'));
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.json')));
  assert.deepEqual(sealedNames(dir), []);
  assert.equal(storage.control.calls.filter((op) => op === 'encrypt').length, 4); // 第一次＋重試三次
  for (const line of lines) assert.equal(line.includes('MARKER'), false);

  storage.control.failing = false;
  const next = activeVault(storage);
  const again = wrapTwitch(next.vault, dir);
  assert.deepEqual(again.load(), login('a'));
  await next.vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, storage), login('a'));
});

test('加密時殼沒回話：明文留著，稍後自動重試成功', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  storage.control.answering = false;
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  wrapped.save(login('a'));
  await wait(30);
  assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.json')));
  storage.control.answering = true;
  await until(() => plainNames(dir).length === 0, { label: '重試後清掉明文' });
  assert.deepEqual(await sealedValue(dir, storage), login('a'));
});

test('清理明文在任何一步失敗：主檔一定還在（讀到的仍是最新登入），重新啟動後接著完成', async (t) => {
  const storage = fakeStorage();
  const original = fs.unlinkSync;
  t.after(() => { fs.unlinkSync = original; });
  // 明文檔有：主檔、備份、遷移前副本、壞檔、暫存檔；依序讓第 k 次刪除失敗。
  for (let failAt = 1; failAt <= 5; failAt += 1) {
    const dir = tempDir(t);
    fs.writeFileSync(path.join(dir, 'twitch-auth.json.last-good'), JSON.stringify({ schemaVersion: 1, credentials: login('older') }));
    fs.writeFileSync(path.join(dir, 'twitch-auth.json.pre-migration-v0-x'), JSON.stringify(login('ancient')));
    fs.writeFileSync(path.join(dir, 'twitch-auth.json.corrupt-x'), '{ MARKER broken');
    fs.writeFileSync(path.join(dir, 'twitch-auth.json.tmp-1-x'), 'MARKER partial');
    fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify({ schemaVersion: 1, credentials: login('newest') }));

    let plainDeletes = 0;
    fs.unlinkSync = (target) => {
      if (path.basename(String(target)).startsWith('twitch-auth.json') && !String(target).includes('.sealed')) {
        plainDeletes += 1;
        if (plainDeletes === failAt) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      }
      return original(target);
    };
    const first = activeVault(storage, { sealRetryMs: [] }); // 這一輪不重試，模擬「程式在這裡被關掉」
    const wrapped = wrapTwitch(first.vault, dir);
    assert.deepEqual(wrapped.load(), login('newest'));
    await first.vault.flush(2000);
    fs.unlinkSync = original;

    assert.ok(fs.existsSync(path.join(dir, 'twitch-auth.json')), `第 ${failAt} 次刪除失敗後主檔必須還在`);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8')).credentials, login('newest'));

    // 重新啟動。
    const second = activeVault(storage);
    const again = wrapTwitch(second.vault, dir);
    await second.vault.prepare();
    assert.deepEqual(again.load(), login('newest'), `第 ${failAt} 次刪除失敗後重啟`);
    await second.vault.flush(2000);
    assert.deepEqual(plainNames(dir), []);
    assert.deepEqual(await sealedValue(dir, storage), login('newest'));
    assertNoPlaintext(dir);
  }
});

test('寫加密檔在任何一步失敗：明文不動，重新啟動後讀到最新登入並完成加密', async (t) => {
  const storage = fakeStorage();
  const original = fs.renameSync;
  t.after(() => { fs.renameSync = original; });
  for (let failAt = 1; failAt <= 2; failAt += 1) {
    const dir = tempDir(t);
    // 先有一份已加密的舊登入，再存新的。
    const setup = activeVault(storage);
    const before = wrapTwitch(setup.vault, dir);
    before.save(login('older'));
    await setup.vault.flush(2000);

    const first = activeVault(storage, { sealRetryMs: [] });
    const wrapped = wrapTwitch(first.vault, dir);
    await first.vault.prepare();
    assert.deepEqual(wrapped.load(), login('older'));
    let sealedRenames = 0;
    fs.renameSync = (from, to) => {
      if (String(to).includes('.sealed')) {
        sealedRenames += 1;
        if (sealedRenames === failAt) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      }
      return original(from, to);
    };
    assert.equal(wrapped.save(login('newest')), true);
    await first.vault.flush(2000);
    fs.renameSync = original;
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twitch-auth.json'), 'utf8')).credentials, login('newest'));

    const second = activeVault(storage);
    const again = wrapTwitch(second.vault, dir);
    await second.vault.prepare();
    assert.deepEqual(again.load(), login('newest'), `第 ${failAt} 次改名失敗後重啟`);
    await second.vault.flush(2000);
    assert.deepEqual(plainNames(dir), []);
    assert.deepEqual(await sealedValue(dir, storage), login('newest'));
  }
});

test('中斷在「加密檔已是新的、明文還沒刪」與「明文剛寫好、加密檔還是舊的」：重啟都讀到最新', async (t) => {
  const storage = fakeStorage();
  for (const sealedIs of ['older', 'newest']) {
    const dir = tempDir(t);
    await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
      .write(storage, { schemaVersion: 1, credentials: login(sealedIs) });
    fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify({ schemaVersion: 1, credentials: login('newest') }));
    const { vault } = activeVault(storage);
    const wrapped = wrapTwitch(vault, dir);
    await vault.prepare();
    assert.deepEqual(wrapped.load(), login('newest'));
    await vault.flush(2000);
    assert.deepEqual(plainNames(dir), []);
    assert.deepEqual(await sealedValue(dir, storage), login('newest'));
  }
});

// ─── 啟用：打不開、殼沒回話、晚到的登入 ───

test('別台電腦存的加密檔：locked，提示重新登入，檔案原封不動；重新登入後換成新的', async (t) => {
  const dir = tempDir(t);
  const elsewhere = fakeStorage({ key: 0x11 });
  const here = fakeStorage({ key: 0x5a });
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(elsewhere, { schemaVersion: 1, credentials: login('elsewhere') });
  const before = snapshot(dir);
  const { vault, lines } = activeVault(here);
  const wrapped = wrapTwitch(vault, dir);
  const events = [];
  wrapped.onChange((event) => events.push(event));
  assert.deepEqual(await vault.prepare(), { active: true, pending: 0 });
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.notice(), 'unreadable');
  assert.deepEqual(events, [{ value: null, notice: 'unreadable' }]);
  assert.deepEqual(snapshot(dir), before);
  assert.ok(lines.some((line) => line.includes('locked')));
  await wait(40);
  assert.deepEqual(snapshot(dir), before, 'locked 之後不會再去試、也不會動檔案');

  assert.equal(wrapped.save(login('new')), true);
  assert.equal(wrapped.notice(), null);
  await vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, here), login('new'));
});

test('加密檔裡是較新版本的資料格式：locked，檔案不動', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(storage, { schemaVersion: 7, credentials: login('future') });
  const before = snapshot(dir);
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  await vault.prepare();
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.notice(), 'unreadable');
  assert.deepEqual(snapshot(dir), before);
});

test('啟動時殼沒回話：不算打不開。先開機（不提示），背景繼續問；問到後把登入交給已經在跑的服務', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(storage, { schemaVersion: 1, credentials: login('saved') });
  const before = snapshot(dir);
  storage.control.answering = false;
  storage.control.noReplyMs = 40;
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  const started = Date.now();
  assert.deepEqual(await vault.prepare({ budgetMs: 20 }), { active: true, pending: 1 });
  assert.ok(Date.now() - started < 1000, 'prepare 不可以卡住開機');
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.notice(), null, '還在問，不可以說成打不開');
  const events = [];
  wrapped.onChange((event) => events.push(event));
  await wait(80);
  assert.deepEqual(events, []);
  assert.deepEqual(snapshot(dir), before);

  storage.control.answering = true; // 殼忙完了
  await until(() => events.length === 1, { label: '晚到的登入' });
  assert.deepEqual(events, [{ value: login('saved'), notice: null }]);
  assert.deepEqual(wrapped.load(), login('saved'));
  assert.deepEqual(vault.describe().items[0].state, 'sealed');
  await wait(40);
  assert.equal(events.length, 1, '只通知一次');
});

test('殼沒回話的期間使用者已經重新登入：晚到的舊登入不可以蓋掉新的', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(storage, { schemaVersion: 1, credentials: login('saved') });
  storage.control.hold = true; // 解密卡在殼那邊
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  assert.deepEqual(await vault.prepare({ budgetMs: 20 }), { active: true, pending: 1 });
  const events = [];
  wrapped.onChange((event) => events.push(event));
  assert.equal(wrapped.save(login('fresh')), true);
  storage.release();
  await vault.flush(2000);
  await wait(30);
  assert.deepEqual(events, []);
  assert.deepEqual(wrapped.load(), login('fresh'));
  assert.deepEqual(plainNames(dir), []);
  assert.deepEqual(await sealedValue(dir, storage), login('fresh'));
});

test('殼沒回話的期間使用者解除連結：晚到的登入不可以回來，檔案全部刪掉', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(storage, { schemaVersion: 1, credentials: login('saved') });
  storage.control.hold = true;
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  await vault.prepare({ budgetMs: 20 });
  const events = [];
  wrapped.onChange((event) => events.push(event));
  assert.equal(wrapped.clear(), true);
  storage.release();
  await wait(40);
  assert.deepEqual(events, []);
  assert.equal(wrapped.load(), null);
  assert.deepEqual(names(dir), []);
});

test('onChange 可以取消訂閱；監聽的人丟錯不影響其他人', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' })
    .write(storage, { schemaVersion: 1, credentials: login('saved') });
  storage.control.hold = true;
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  await vault.prepare({ budgetMs: 10 });
  const seen = [];
  const off = wrapped.onChange(() => seen.push('removed'));
  wrapped.onChange(() => { throw new Error('listener failed'); });
  wrapped.onChange((event) => seen.push(event.value.userId));
  off();
  storage.release();
  await until(() => seen.length === 1, { label: '通知' });
  assert.deepEqual(seen, ['42']);
});

// ─── 啟用：解除連結 ───

test('解除連結：加密檔、它的備份、所有明文副本全部刪掉；之後重啟也不會回來', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  wrapped.save(login('a'));
  await vault.flush(2000);
  wrapped.save(login('b'));
  await vault.flush(2000);
  storage.control.hold = true;
  wrapped.save(login('c')); // 明文 c 在、加密檔還是 b、備份是 a
  fs.writeFileSync(path.join(dir, 'twitch-auth.json.pre-migration-v0-x'), JSON.stringify(login('ancient')));
  fs.writeFileSync(path.join(dir, 'twitch-auth.json.corrupt-x'), 'MARKER broken');
  fs.writeFileSync(path.join(dir, 'twitch-auth.sealed.tmp-1-x'), 'partial');
  fs.writeFileSync(path.join(dir, 'unrelated.json'), '{}');
  assert.equal(wrapped.clear(), true);
  assert.deepEqual(names(dir), ['unrelated.json']);
  storage.release(); // 卡住的那一輪加密回來了：不可以把登入寫回去
  await vault.flush(2000);
  await wait(20);
  assert.deepEqual(names(dir), ['unrelated.json']);
  assert.equal(wrapped.load(), null);

  const next = activeVault(storage);
  const again = wrapTwitch(next.vault, dir);
  await next.vault.prepare();
  assert.equal(again.load(), null);
  assert.equal(again.notice(), null);
});

test('解除連結時有檔案刪不掉：回 false（呼叫端會告訴使用者），再試一次成功', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  wrapped.save(login('a'));
  await vault.flush(2000);
  const original = fs.unlinkSync;
  t.after(() => { fs.unlinkSync = original; });
  fs.unlinkSync = (target) => {
    if (String(target).endsWith('twitch-auth.sealed')) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return original(target);
  };
  assert.equal(wrapped.clear(), false);
  fs.unlinkSync = original;
  assert.equal(wrapped.clear(), true);
  assert.deepEqual(names(dir), []);
});

test('NekoLive 型：存 null 就是解除連結，磁碟上什麼都不留', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const wrapped = wrapNeko(vault, dir);
  assert.equal(wrapped.load(), null);
  wrapped.save(login('a'));
  wrapped.save(login('b')); // token 輪替
  await vault.flush(2000);
  assert.deepEqual(names(dir), ['nekolive-auth.sealed', 'nekolive-auth.sealed.last-good']);
  assert.deepEqual(await sealedValue(dir, storage, 'nekolive-auth', 'nekolive-auth'), login('b'));
  assert.equal(wrapped.save(null), true);
  assert.deepEqual(names(dir), []);
  assert.equal(wrapped.load(), null);
});

test('NekoLive 型：明文主檔寫著「沒有登入」（舊版解除連結留下的）時以它為準，舊的加密檔與明文備份都清掉', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  await createSealedCredentialFile({ file: path.join(dir, 'nekolive-auth.sealed'), purpose: 'nekolive-auth' })
    .write(storage, { schemaVersion: 1, credentials: login('stale') });
  fs.writeFileSync(path.join(dir, 'nekolive-auth.json'), JSON.stringify({ credentials: null, schemaVersion: 1 }));
  fs.writeFileSync(path.join(dir, 'nekolive-auth.json.last-good'), JSON.stringify({ credentials: login('before-disconnect'), schemaVersion: 1 }));
  const { vault } = activeVault(storage);
  const wrapped = wrapNeko(vault, dir);
  await vault.prepare();
  assert.equal(wrapped.load(), null);
  assert.equal(wrapped.notice(), null);
  await vault.flush();
  assert.deepEqual(names(dir), []);
});

test('兩個服務各管各的：用途不同的加密檔不會互相讀到', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault } = activeVault(storage);
  const twitch = wrapTwitch(vault, dir);
  const neko = wrapNeko(vault, dir);
  twitch.save(login('twitch'));
  neko.save(login('neko'));
  await vault.flush(2000);
  // 把 NekoLive 的加密檔改名成 Twitch 的。
  fs.copyFileSync(path.join(dir, 'nekolive-auth.sealed'), path.join(dir, 'twitch-auth.sealed'));
  fs.copyFileSync(path.join(dir, 'nekolive-auth.sealed'), path.join(dir, 'twitch-auth.sealed.last-good'));
  const next = activeVault(storage);
  const twitchAgain = wrapTwitch(next.vault, dir);
  const nekoAgain = wrapNeko(next.vault, dir);
  await next.vault.prepare();
  assert.equal(twitchAgain.load(), null);
  assert.equal(twitchAgain.notice(), 'unreadable');
  assert.deepEqual(nekoAgain.load(), login('neko'));
});

// ─── 接上真的通道（os-secure-storage ↔ 桌面殼的 responder） ───

function fakeSafeStorage(key = 0x5a) {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(Buffer.from(`v10${text}`, 'utf8').map((b) => b ^ key)),
    decryptString(buffer) {
      const plain = Buffer.from(Buffer.from(buffer).map((b) => b ^ key)).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

test('整條通道：殼停著不回話（像卡在對話框）時先開機，殼回來後登入自動補上；全程沒有明文外流', async (t) => {
  const dir = tempDir(t);
  const serverPort = new EventEmitter();
  const child = new EventEmitter();
  const queue = [];
  const wire = { blocked: false, messages: [] };
  serverPort.postMessage = (message) => {
    wire.messages.push(JSON.stringify(message));
    if (wire.blocked) queue.push(message); else setImmediate(() => child.emit('message', message));
  };
  child.postMessage = (message) => { wire.messages.push(JSON.stringify(message)); setImmediate(() => serverPort.emit('message', { data: message })); };
  attachSecureStorageResponder(child, { safeStorage: fakeSafeStorage(), platform: 'win32' });
  const makeVault = (timeoutMs) => activeVault(createOsSecureStorage({ parentPort: serverPort, enabled: true, timeoutMs, unrefTimers: false }));

  // 第一次執行：登入、加密完成。
  const first = makeVault(500);
  const wrapped = wrapTwitch(first.vault, dir);
  assert.equal(wrapped.load(), null);
  wrapped.save(login('a'));
  await first.vault.flush(2000);
  assert.deepEqual(names(dir), ['twitch-auth.sealed', 'twitch-auth.sealed.last-good']);

  // 第二次執行：殼正忙，訊息排著沒人理。
  wire.blocked = true;
  const second = makeVault(60);
  const again = wrapTwitch(second.vault, dir);
  assert.deepEqual(await second.vault.prepare({ budgetMs: 20 }), { active: true, pending: 1 });
  assert.equal(again.load(), null);
  assert.equal(again.notice(), null);
  const events = [];
  again.onChange((event) => events.push(event));
  await wait(100); // 至少逾時一次
  assert.deepEqual(events, []);
  // 殼忙完：先把排著的訊息處理掉（逾時的那幾則回覆沒人等，會被丟掉），之後的正常回。
  wire.blocked = false;
  for (const message of queue.splice(0)) child.emit('message', message);
  await until(() => events.length === 1, { label: '晚到的登入' });
  assert.deepEqual(events[0], { value: login('a'), notice: null });

  // 通道上只有密文與 base64；明文只在加密請求裡出現（那是要交給作業系統加密的內容本身）。
  assertNoPlaintext(dir, [...first.lines, ...second.lines, JSON.stringify(first.vault.describe()), JSON.stringify(second.vault.describe())]);
  for (const raw of wire.messages) assert.equal(raw.includes('MARKER'), false, '通道訊息是 base64，不該直接看得到明文字串');
});

test('明文不外流：日誌、狀態、磁碟上的每一個檔案都掃過', async (t) => {
  const dir = tempDir(t);
  const storage = fakeStorage();
  const { vault, lines } = activeVault(storage);
  const twitch = wrapTwitch(vault, dir);
  const neko = wrapNeko(vault, dir);
  fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify(login('legacy')));
  twitch.load();
  neko.load();
  neko.save(login('n1'));
  await vault.flush(2000);
  twitch.save(login('t2'));
  neko.save(login('n2'));
  await vault.flush(2000);
  storage.control.failing = true;
  twitch.save(login('t3'));
  await until(() => lines.some((line) => line.includes('seal-failed')), { label: '加密失敗的日誌' });
  storage.control.failing = false;
  neko.save(null);
  twitch.clear();
  twitch.save(login('t4'));
  await vault.flush(2000);

  assert.ok(lines.length >= 5);
  const allowed = /^登入資料保存（(twitch-auth|nekolive-auth)）：(plain|sealed|opened|locked|seal-failed)$/;
  for (const line of lines) assert.match(line, allowed);
  assertNoPlaintext(dir, [...lines, JSON.stringify(vault.describe()), String(twitch.notice()), String(neko.notice())]);
  assert.deepEqual(Object.keys(vault.describe()), ['active', 'items']);
  for (const item of vault.describe().items) assert.deepEqual(Object.keys(item), ['purpose', 'state', 'notice']);
});

// ─── 啟動時先問殼：加密能不能用 ───

test('啟動時殼說「這台電腦的加密不能用」：整個不啟用，跟原本的明文 store 一樣，加密檔不動', async (t) => {
  const plainDir = tempDir(t);
  const vaultDir = tempDir(t);
  fs.writeFileSync(path.join(vaultDir, 'nekolive-auth.sealed'), 'sealed-before');
  for (const dir of [plainDir, vaultDir]) fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify(login('legacy')));
  const storage = fakeStorage();
  storage.availability = async () => 'no';
  const { vault } = activeVault(storage);
  const twitch = wrapTwitch(vault, vaultDir);
  const neko = wrapNeko(vault, vaultDir);
  assert.equal(vault.active, true);
  assert.deepEqual(await vault.prepare(), { active: false, pending: 0 });
  assert.equal(vault.active, false);
  const raw = twitchLikeStore(plainDir);
  for (const step of [(s) => s.load(), (s) => s.save(login('a')), (s) => s.load()]) {
    assert.deepEqual(step(twitch), step(raw));
    assert.deepEqual(snapshot(vaultDir, { skip: ['nekolive-auth'] }), snapshot(plainDir));
  }
  assert.equal(neko.load(), null);
  assert.equal(neko.notice(), 'unreadable', '有加密檔但這次打不開：照實提示');
  await vault.flush();
  assert.deepEqual(storage.control.calls, [], '不能用就不去加解密');
  assert.equal(fs.readFileSync(path.join(vaultDir, 'nekolive-auth.sealed'), 'utf8'), 'sealed-before');
  assert.deepEqual(vault.describe().items.map((item) => item.state), ['inactive', 'inactive']);
});

test('啟動時問殼沒有回話：照常啟用（不當成不能用），明文登入照樣讀得到並在背景加密', async (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'twitch-auth.json'), JSON.stringify(login('legacy')));
  const storage = fakeStorage();
  let answer = null;
  storage.availability = () => new Promise((resolve) => { answer = resolve; });
  const { vault } = activeVault(storage);
  const wrapped = wrapTwitch(vault, dir);
  const started = Date.now();
  assert.deepEqual(await vault.prepare({ budgetMs: 20 }), { active: true, pending: 0 });
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(wrapped.load(), login('legacy'));
  await vault.flush(2000);
  assert.deepEqual(plainNames(dir), []);
  answer('no'); // 很晚才回「不能用」：這一輪已經開始了，不再改變
  assert.equal(vault.active, true);
});

test('啟動時殼說可以用：啟用；後端不會回答這個問題時也照常啟用', async (t) => {
  for (const availability of [async () => 'yes', undefined]) {
    const dir = tempDir(t);
    const storage = fakeStorage();
    if (availability) storage.availability = availability;
    const { vault } = activeVault(storage);
    wrapTwitch(vault, dir);
    assert.deepEqual(await vault.prepare(), { active: true, pending: 0 });
  }
});

test('真的通道：殼回報作業系統的加密不能用（例如 Linux 沒有鑰匙圈）時不啟用', async (t) => {
  const dir = tempDir(t);
  const serverPort = new EventEmitter();
  const child = new EventEmitter();
  serverPort.postMessage = (message) => setImmediate(() => child.emit('message', message));
  child.postMessage = (message) => setImmediate(() => serverPort.emit('message', { data: message }));
  attachSecureStorageResponder(child, { safeStorage: { isEncryptionAvailable: () => false }, platform: 'win32' });
  const storage = createOsSecureStorage({ parentPort: serverPort, enabled: true, timeoutMs: 500 });
  const { vault } = activeVault(storage);
  wrapTwitch(vault, dir);
  assert.deepEqual(await vault.prepare(), { active: false, pending: 0 });
});

test('os-secure-storage 的 availability：殼沒回話是 unknown（不是 no），而且不會被記住', async () => {
  const port = new EventEmitter();
  let replying = false;
  port.postMessage = (message) => {
    if (!replying) return;
    setImmediate(() => port.emit('message', { data: { type: 'elitesand:secure-storage-response', requestId: message.requestId, ok: true, available: true } }));
  };
  const storage = createOsSecureStorage({ parentPort: port, enabled: true, timeoutMs: 20 });
  assert.equal(await storage.availability(), 'unknown');
  replying = true;
  assert.equal(await storage.availability(), 'yes');
});

test('平台名單：只有 Windows 啟用；macOS／Linux 照舊；關閉開關的名字固定', () => {
  const { ENABLED_PLATFORMS } = require('../server/services/credential-vault');
  assert.deepEqual([...ENABLED_PLATFORMS], ['win32']);
  assert.ok(Object.isFrozen(ENABLED_PLATFORMS));
  assert.equal(KILL_SWITCH_ENV, 'ELITESAND_CREDENTIAL_VAULT');
  assert.equal(createCredentialVault({ storage: fakeStorage(), platform: 'win32', env: {} }).active, true);
  for (const platform of ['darwin', 'linux']) {
    assert.equal(createCredentialVault({ storage: fakeStorage(), platform, env: {} }).active, false);
  }
  assert.equal(createCredentialVault({ storage: fakeStorage(), platform: 'win32', env: { [KILL_SWITCH_ENV]: '0' } }).active, false);
  assert.equal(createCredentialVault({ storage: { ...fakeStorage(), usable: false }, platform: 'win32', env: {} }).active, false);
});
