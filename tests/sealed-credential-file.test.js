'use strict';

// 登入資料的加密檔：信封格式、讀寫、備份、刪除，以及「殼沒回話」跟「打不開」要分得清楚。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createSealedCredentialFile, FORMAT, VERSION, PROTECTION } = require('../server/services/sealed-credential-file');
const { createOsSecureStorage, NO_REPLY } = require('../server/services/os-secure-storage');
const { attachSecureStorageResponder } = require('../electron/secure-storage-bridge');

const SECRET = 'MARKER-refresh-token-0123456789';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-sealed-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** 假的 Electron safeStorage：可逆，但輸出看不出原文；key 不同就解不開（模擬別台電腦）。 */
function fakeSafeStorage({ key = 0x5a, available = true } = {}) {
  return {
    isEncryptionAvailable: () => available,
    encryptString(text) { return Buffer.from(Buffer.from(`v10${text}`, 'utf8').map((b) => b ^ key)); },
    decryptString(buffer) {
      const plain = Buffer.from(Buffer.from(buffer).map((b) => b ^ key)).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

/** 伺服器的 parentPort ↔ 殼（真的 attachSecureStorageResponder）。answering=false 時殼完全不回話。 */
function wiredStorage(safeStorage, { timeoutMs = 200, platform = 'win32' } = {}) {
  const serverPort = new EventEmitter();
  const child = new EventEmitter();
  const control = { answering: true, sent: [] };
  serverPort.postMessage = (message) => {
    control.sent.push(message);
    if (control.answering) setImmediate(() => child.emit('message', message));
  };
  child.postMessage = (message) => setImmediate(() => serverPort.emit('message', { data: message }));
  attachSecureStorageResponder(child, { safeStorage, platform });
  const storage = createOsSecureStorage({ parentPort: serverPort, enabled: true, timeoutMs });
  return { storage, control };
}

const DOCUMENT = { schemaVersion: 1, credentials: { accessToken: 'MARKER-access', refreshToken: SECRET, userLogin: 'someone' } };

test('寫入再讀回：內容一樣，檔案裡沒有任何明文', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth', now: () => 1234 });
  assert.equal(sealed.exists(), false);
  assert.deepEqual(await sealed.read(storage), { state: 'missing' });
  assert.deepEqual(await sealed.write(storage, DOCUMENT), { state: 'ok' });
  assert.equal(sealed.exists(), true);
  assert.deepEqual(await sealed.read(storage), { state: 'ok', document: DOCUMENT });

  for (const name of fs.readdirSync(dir)) {
    const raw = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const marker of ['MARKER', 'someone', 'accessToken', 'refreshToken', 'credentials']) {
      assert.equal(raw.includes(marker), false, `${name} 不該含 ${marker}`);
    }
  }
  const envelope = JSON.parse(fs.readFileSync(sealed.file, 'utf8'));
  assert.deepEqual(Object.keys(envelope).sort(), ['format', 'payload', 'protection', 'purpose', 'savedAt', 'version']);
  assert.equal(envelope.format, FORMAT);
  assert.equal(envelope.version, VERSION);
  assert.equal(envelope.protection, PROTECTION);
  assert.equal(envelope.purpose, 'twitch-auth');
  assert.equal(envelope.savedAt, 1234);
  // 舊版程式讀到這種內容不可以被當成登入資料：信封上沒有 schemaVersion、也沒有 credentials。
  assert.equal('schemaVersion' in envelope, false);
  assert.equal('credentials' in envelope, false);
  if (process.platform !== 'win32') assert.equal(fs.statSync(sealed.file).mode & 0o777, 0o600);
});

test('第二次寫入會把上一份留成備份；主檔壞了改用備份', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  const first = { schemaVersion: 1, credentials: { n: 1 } };
  const second = { schemaVersion: 1, credentials: { n: 2 } };
  await sealed.write(storage, first);
  await sealed.write(storage, second);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['a.sealed', 'a.sealed.last-good']);
  assert.deepEqual(await sealed.read(storage), { state: 'ok', document: second });
  fs.writeFileSync(sealed.file, '{ broken');
  assert.deepEqual(await sealed.read(storage), { state: 'ok', document: first, fromBackup: true });
  fs.unlinkSync(sealed.file);
  assert.deepEqual(await sealed.read(storage), { state: 'ok', document: first, fromBackup: true });
});

test('別台電腦（或別的使用者）存的檔：locked，而且檔案原封不動', async (t) => {
  const dir = tempDir(t);
  const here = wiredStorage(fakeSafeStorage({ key: 0x5a }));
  const elsewhere = wiredStorage(fakeSafeStorage({ key: 0x33 }));
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  await sealed.write(elsewhere.storage, DOCUMENT);
  const before = fs.readdirSync(dir).sort().map((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
  assert.deepEqual(await sealed.read(here.storage), { state: 'locked' });
  assert.deepEqual(fs.readdirSync(dir).sort().map((name) => fs.readFileSync(path.join(dir, name), 'utf8')), before);
});

test('作業系統的加密不能用：讀是 locked、寫是 failed，而且不會留下檔案', async (t) => {
  const dir = tempDir(t);
  const good = wiredStorage(fakeSafeStorage());
  const none = wiredStorage(fakeSafeStorage({ available: false }));
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  assert.deepEqual(await sealed.write(none.storage, DOCUMENT), { state: 'failed' });
  assert.deepEqual(fs.readdirSync(dir), []);
  await sealed.write(good.storage, DOCUMENT);
  assert.deepEqual(await sealed.read(none.storage), { state: 'locked' });
});

test('殼沒有回話：讀寫都是 retry（不是 locked），檔案不動；之後殼回話了就讀得到', async (t) => {
  const dir = tempDir(t);
  const { storage, control } = wiredStorage(fakeSafeStorage(), { timeoutMs: 40 });
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  await sealed.write(storage, DOCUMENT);
  control.answering = false;
  assert.deepEqual(await sealed.read(storage), { state: 'retry' });
  assert.deepEqual(await sealed.write(storage, { schemaVersion: 1, credentials: { n: 2 } }), { state: 'retry' });
  control.answering = true;
  assert.deepEqual(await sealed.read(storage), { state: 'ok', document: DOCUMENT });
});

test('os-secure-storage：逾時的錯誤帶 NO_REPLY，殼明確回失敗的不帶', async () => {
  const silent = wiredStorage(fakeSafeStorage(), { timeoutMs: 30 });
  silent.control.answering = false;
  await assert.rejects(silent.storage.encrypt('x'), (error) => error.code === NO_REPLY);
  await assert.rejects(silent.storage.decrypt(Buffer.from('abc')), (error) => error.code === NO_REPLY);
  assert.equal(await silent.storage.probe(), false);

  const refusing = wiredStorage(fakeSafeStorage({ available: false }));
  await assert.rejects(refusing.storage.encrypt('x'), (error) => error.code === undefined);
  await assert.rejects(refusing.storage.decrypt(Buffer.from('abc')), (error) => error.code === undefined);

  // 送不出去（通道壞了）也算沒有回話。
  const port = new EventEmitter();
  port.postMessage = () => { throw new Error('closed'); };
  const broken = createOsSecureStorage({ parentPort: port, enabled: true, timeoutMs: 30 });
  await assert.rejects(broken.encrypt('x'), (error) => error.code === NO_REPLY);

  // 殼送來的回覆不能冒充「沒有回話」。
  const spoofPort = new EventEmitter();
  spoofPort.postMessage = (message) => setImmediate(() => spoofPort.emit('message', {
    data: { type: 'elitesand:secure-storage-response', requestId: message.requestId, ok: false, noReply: true },
  }));
  const spoofed = createOsSecureStorage({ parentPort: spoofPort, enabled: true, timeoutMs: 1000 });
  await assert.rejects(spoofed.decrypt(Buffer.from('abc')), (error) => error.code === undefined);
});

test('信封被動過手腳或用途不合：一律 locked', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  const other = createSealedCredentialFile({ file: path.join(dir, 'b.sealed'), purpose: 'b' });
  await other.write(storage, DOCUMENT);
  const good = JSON.parse(fs.readFileSync(other.file, 'utf8'));

  const cases = {
    '別的用途的檔改名過來（信封寫 b）': good,
    '信封改成 a，但密文裡封的用途還是 b': { ...good, purpose: 'a' },
    '較新版本的格式': { ...good, purpose: 'a', version: VERSION + 1 },
    '版本不是整數': { ...good, purpose: 'a', version: '1' },
    '沒有 payload': { ...good, purpose: 'a', payload: '' },
    '不認識的保護方式': { ...good, purpose: 'a', protection: 'plain' },
    '不是這種檔': { schemaVersion: 1, credentials: { refreshToken: 'x' } },
    '陣列': [],
  };
  for (const [label, envelope] of Object.entries(cases)) {
    fs.writeFileSync(sealed.file, JSON.stringify(envelope));
    assert.deepEqual(await sealed.read(storage), { state: 'locked' }, label);
  }
  // 密文解得開、但裡面不是預期的形狀。
  const { storage: raw } = wiredStorage(fakeSafeStorage());
  for (const inner of ['not json', JSON.stringify({ purpose: 'a' }), JSON.stringify({ purpose: 'a', document: [] }), 'null']) {
    const payload = (await raw.encrypt(inner)).toString('base64');
    fs.writeFileSync(sealed.file, JSON.stringify({ format: FORMAT, version: VERSION, purpose: 'a', protection: PROTECTION, savedAt: 1, payload }));
    assert.deepEqual(await sealed.read(storage), { state: 'locked' }, inner);
  }
});

test('檔案暫時讀不到（被鎖住）是 retry，不是 locked', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  fs.mkdirSync(sealed.file); // 用資料夾擋住檔名，讀取會得到 EISDIR
  assert.deepEqual(await sealed.read(storage), { state: 'retry' });
});

test('寫入後讀回來不一樣（加密結果不可信）：failed', async (t) => {
  const dir = tempDir(t);
  // 加密時偷偷改內容的壞掉後端：解得開，但內容跟原本不同。
  const storage = {
    encrypt: async (text) => Buffer.from(text.replace('"n":1', '"n":9'), 'utf8'),
    decrypt: async (buffer) => Buffer.from(buffer).toString('utf8'),
  };
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  assert.deepEqual(await sealed.write(storage, { schemaVersion: 1, credentials: { n: 1 } }), { state: 'failed' });
});

test('remove：主檔、備份、暫存檔全部刪掉，不碰名字相近的別的檔', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'twitch-auth.sealed'), purpose: 'twitch-auth' });
  await sealed.write(storage, DOCUMENT);
  await sealed.write(storage, DOCUMENT);
  fs.writeFileSync(`${sealed.file}.tmp-1-abc`, 'x');
  fs.writeFileSync(path.join(dir, 'twitch-auth.json'), '{}');
  fs.writeFileSync(path.join(dir, 'twitch-auth.sealed2'), '{}');
  assert.equal(sealed.listFiles().length, 3);
  assert.equal(sealed.remove(), true);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['twitch-auth.json', 'twitch-auth.sealed2']);
  assert.equal(sealed.exists(), false);
  assert.equal(sealed.remove(), true); // 再刪一次也沒事
});

test('remove：有檔案刪不掉就回 false', async (t) => {
  const dir = tempDir(t);
  const { storage } = wiredStorage(fakeSafeStorage());
  const sealed = createSealedCredentialFile({ file: path.join(dir, 'a.sealed'), purpose: 'a' });
  await sealed.write(storage, DOCUMENT);
  const original = fs.unlinkSync;
  t.after(() => { fs.unlinkSync = original; });
  fs.unlinkSync = (target) => {
    if (String(target).endsWith('a.sealed')) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return original(target);
  };
  assert.equal(sealed.remove(), false);
  fs.unlinkSync = original;
  assert.equal(sealed.exists(), true);
});
