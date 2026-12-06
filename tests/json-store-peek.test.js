'use strict';

// json-store 的「只看不動」讀法（peek）與文件轉換（toDocument／fromDocument）。
// 重點：這三個方法不可以在磁碟上留下任何痕跡，也不可以改變 load()／save() 原本的行為。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJsonStore } = require('../server/services/json-store');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-json-peek-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// 跟 Twitch 登入資料同一種 store 形狀：v0 是沒有外層的舊格式。
function credentialStore(dir) {
  return createJsonStore({
    file: path.join(dir, 'login.json'),
    defaultValue: null,
    mode: 0o600,
    migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, credentials: legacy })]]),
    serialize: (credentials) => ({ credentials }),
    deserialize: (document) => document.credentials,
    validate: (document) => document.credentials && typeof document.credentials === 'object' && !Array.isArray(document.credentials),
  });
}

function snapshot(dir) {
  return fs.readdirSync(dir).sort().map((name) => `${name}\n${fs.readFileSync(path.join(dir, name), 'utf8')}`);
}

test('peek：沒有檔案時回 missing，而且不建立任何檔案', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  assert.deepEqual(store.peek(), { state: 'missing' });
  assert.deepEqual(store.peek('last-good'), { state: 'missing' });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('peek：讀得出目前格式，磁碟內容一個位元組都不變', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  assert.equal(store.save({ token: 'a' }), true);
  assert.equal(store.save({ token: 'b' }), true);
  const before = snapshot(dir);
  assert.deepEqual(store.peek(), { state: 'ok', value: { token: 'b' }, migrated: false });
  assert.deepEqual(store.peek('last-good'), { state: 'ok', value: { token: 'a' }, migrated: false });
  assert.deepEqual(snapshot(dir), before);
});

test('peek：舊格式在記憶體裡轉成新格式，但不改檔、不留遷移前副本', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  fs.writeFileSync(store.file, JSON.stringify({ token: 'legacy' }));
  const before = snapshot(dir);
  assert.deepEqual(store.peek(), { state: 'ok', value: { token: 'legacy' }, migrated: true });
  assert.deepEqual(snapshot(dir), before);
  // 之後照常 load()：仍然會做原本的遷移與保全。
  assert.deepEqual(store.load(), { token: 'legacy' });
  assert.ok(fs.readdirSync(dir).some((name) => name.startsWith('login.json.pre-migration-v0-')));
  assert.equal(JSON.parse(fs.readFileSync(store.file, 'utf8')).schemaVersion, 1);
});

test('peek：壞掉的檔回 invalid，不改名成 corrupt', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  fs.writeFileSync(store.file, '{ not json');
  fs.writeFileSync(store.lastGoodFile, JSON.stringify({ schemaVersion: 1, credentials: [] }));
  const before = snapshot(dir);
  assert.deepEqual(store.peek(), { state: 'invalid' });
  assert.deepEqual(store.peek('last-good'), { state: 'invalid' });
  assert.deepEqual(snapshot(dir), before);
});

test('peek：較新版本寫的檔回 future，而且不會讓 store 進入拒寫', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  fs.writeFileSync(store.file, JSON.stringify({ schemaVersion: 9, credentials: { token: 'x' } }));
  assert.deepEqual(store.peek(), { state: 'future' });
  assert.equal(store.getStatus().writeBlocked, false);
  // load() 才是決定拒寫的地方，行為跟以前一樣。
  assert.equal(store.load(), null);
  assert.equal(store.getStatus().writeBlocked, true);
  assert.deepEqual(store.peek(), { state: 'future' });
  assert.equal(store.getStatus().writeBlocked, true);
});

test('peek：檔案在但讀不到時回 io-error', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  fs.mkdirSync(store.file); // 用資料夾擋住檔名，readFileSync 會得到 EISDIR
  assert.deepEqual(store.peek(), { state: 'io-error' });
});

test('toDocument／fromDocument：跟 save()／load() 用的是同一套格式與檢查', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  const document = store.toDocument({ token: 'a' });
  assert.deepEqual(document, { credentials: { token: 'a' }, schemaVersion: 1 });
  assert.equal(store.save({ token: 'a' }), true);
  assert.equal(fs.readFileSync(store.file, 'utf8'), JSON.stringify(document));
  assert.deepEqual(store.fromDocument(document), { state: 'ok', value: { token: 'a' }, migrated: false });
  assert.deepEqual(store.fromDocument({ token: 'legacy' }), { state: 'ok', value: { token: 'legacy' }, migrated: true });
  assert.deepEqual(store.fromDocument({ schemaVersion: 2, credentials: {} }), { state: 'future' });
  assert.deepEqual(store.fromDocument({ schemaVersion: 1, credentials: null }), { state: 'invalid' });
  assert.deepEqual(store.fromDocument(null), { state: 'invalid' });
  assert.throws(() => store.toDocument(null), /驗證失敗/);
  assert.throws(() => store.toDocument([]), /驗證失敗/);
  // 這兩個方法都不碰磁碟。
  assert.deepEqual(fs.readdirSync(dir).sort(), ['login.json', 'login.json.last-good']);
});

test('save()：資料不合格時仍然回 false、不寫檔（改用 toDocument 後行為不變）', (t) => {
  const dir = tempDir(t);
  const store = credentialStore(dir);
  assert.equal(store.save(null), false);
  assert.equal(store.save([]), false);
  assert.deepEqual(fs.readdirSync(dir), []);
});
