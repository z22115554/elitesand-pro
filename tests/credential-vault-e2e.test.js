'use strict';

// 登入資料加密保存的整段流程（模擬 Windows 桌面殼啟動的伺服器，見 tests/fixtures/credential-vault-child.js）：
// 舊的明文登入搬成加密檔 → 下次啟動只靠加密檔 → 殼一時沒空 → 加密不能用／關閉開關 →
// 退回舊版再升級 → 解除連結。每一步都掃過磁碟、日誌、狀態，不能出現登入內容。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createJsonStore } = require('../server/services/json-store');

const CHILD = path.join(__dirname, 'fixtures', 'credential-vault-child.js');
const MARKERS = ['MARKER', 'accessToken', 'refreshToken'];

function machine(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-vault-e2e-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = { dataDir: path.join(root, 'data'), logsDir: path.join(root, 'logs'), downloadsDir: path.join(root, 'downloads') };
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
  return dirs;
}

const extraOutput = [];
function run(dirs, options = {}) {
  const env = { ...process.env };
  delete env.ELITESAND_CREDENTIAL_VAULT;
  const output = execFileSync(process.execPath, [CHILD, JSON.stringify({ ...dirs, ...options })], { encoding: 'utf8', env, timeout: 30000 });
  const prefix = '@@vault-e2e@@';
  const records = output.split('\n').filter((line) => line.startsWith(prefix)).map((line) => JSON.parse(line.slice(prefix.length)));
  // 子行程印到 stdout 的日誌也一起掃。
  extraOutput.push(output.split('\n').filter((line) => !line.startsWith(prefix)).join('\n'));
  const byPhase = Object.fromEntries(records.map((record) => [record.phase, record]));
  assert.equal(byPhase.error, undefined, byPhase.error && byPhase.error.message);
  assert.deepEqual(byPhase.final.delivered, [1], '開機前殼送來的訊息要原樣收到');
  return byPhase;
}

/** 磁碟上（資料夾、日誌）與狀態、通道訊息裡都不可以有登入內容。 */
function assertNothingLeaks(dirs, ...extra) {
  const texts = [...extraOutput, ...extra.map((value) => JSON.stringify(value))];
  for (const dir of [dirs.dataDir, dirs.logsDir]) {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isFile()) texts.push(fs.readFileSync(file, 'utf8'));
    }
  }
  for (const text of texts) for (const marker of MARKERS) assert.equal(text.includes(marker), false, `不該出現 ${marker}`);
}

const twitchLogin = (tag) => ({ accessToken: `MARKER-ta-${tag}`, refreshToken: `MARKER-tr-${tag}`, userId: '42', userLogin: `login-${tag}`, scopes: [] });
const nekoLogin = (tag) => ({ accessToken: `MARKER-na-${tag}`, refreshToken: `MARKER-nr-${tag}`, scope: 'orders:read' });
const SEALED_ONLY = ['nekolive-auth.sealed', 'nekolive-auth.sealed.last-good', 'twitch-auth.sealed', 'twitch-auth.sealed.last-good'];
const credentialFiles = (files) => files.filter((name) => name.startsWith('twitch-auth') || name.startsWith('nekolive-auth'));

/** 舊版程式的 Twitch store（沒有加密保存）：退回舊版時就是它在讀寫。 */
const oldTwitchStore = (dataDir) => createJsonStore({
  file: path.join(dataDir, 'twitch-auth.json'), defaultValue: null, mode: 0o600,
  migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, credentials: legacy })]]),
  serialize: (credentials) => ({ credentials }),
  deserialize: (document) => document.credentials,
  validate: (document) => document.credentials && typeof document.credentials === 'object' && !Array.isArray(document.credentials),
});

test('整段流程：搬家、只靠加密檔開機、殼沒空、不能用、關閉開關、退回舊版、解除連結', async (t) => {
  const dirs = machine(t);
  // 升級前：舊版留下的明文登入（Twitch 是最舊的 v0 格式），還有幾份舊副本。
  fs.writeFileSync(path.join(dirs.dataDir, 'twitch-auth.json'), JSON.stringify(twitchLogin('legacy')));
  fs.writeFileSync(path.join(dirs.dataDir, 'twitch-auth.json.corrupt-2026-01-01T00-00-00-000Z'), '{ MARKER broken');
  fs.writeFileSync(path.join(dirs.dataDir, 'nekolive-auth.json'), JSON.stringify({ schemaVersion: 1, credentials: nekoLogin('legacy') }));
  fs.writeFileSync(path.join(dirs.dataDir, 'nekolive-auth.json.last-good'), JSON.stringify({ schemaVersion: 1, credentials: nekoLogin('older') }));

  // 1. 第一次用新版開：登入馬上讀得到（明文），背景加密後只剩加密檔。
  const first = run(dirs);
  assert.equal(first.booted.active, true);
  assert.deepEqual(first.booted.twitch, twitchLogin('legacy'));
  assert.deepEqual(first.booted.neko, nekoLogin('legacy'));
  assert.deepEqual(credentialFiles(first.final.files), SEALED_ONLY);
  assertNothingLeaks(dirs, first.final.describe, first.final.wire);

  // 2. 再開一次：只有加密檔，開機前就讀好。
  const second = run(dirs);
  assert.deepEqual(second.booted.twitch, twitchLogin('legacy'));
  assert.deepEqual(second.booted.neko, nekoLogin('legacy'));
  assert.equal(second.booted.twitchNotice, null);
  assert.ok(second.booted.ms < 3500, '開機不能被卡住');

  // 3. 殼一時沒空（停在對話框上）：先開機、不提示；殼回來後登入補上，檔案不動。
  const busy = run(dirs, { mode: 'busy' });
  assert.ok(busy.booted.ms >= 2000 && busy.booted.ms < 3500, `等到時限就開機（${busy.booted.ms}ms）`);
  assert.equal(busy.booted.twitch, null);
  assert.equal(busy.booted.twitchNotice, null, '沒回話不是打不開');
  assert.deepEqual(busy.late.event, { value: twitchLogin('legacy'), notice: null });
  assert.deepEqual(busy.late.nekoEvent, { value: nekoLogin('legacy'), notice: null });
  assert.deepEqual(busy.late.neko, nekoLogin('legacy'));
  assert.deepEqual(credentialFiles(busy.final.files), SEALED_ONLY);

  // 4. 殼說這台電腦的加密不能用、或設了關閉開關：照舊走明文（沒有明文＝沒登入），提示打不開，加密檔不動。
  const before = Object.fromEntries(SEALED_ONLY.map((name) => [name, fs.readFileSync(path.join(dirs.dataDir, name), 'utf8')]));
  for (const options of [{ mode: 'unavailable' }, { killSwitch: true }]) {
    const off = run(dirs, options);
    assert.equal(off.booted.active, false);
    assert.equal(off.booted.twitch, null);
    assert.equal(off.booted.twitchNotice, 'unreadable');
    assert.equal(off.booted.nekoNotice, 'unreadable');
    for (const [name, text] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(dirs.dataDir, name), 'utf8'), text, name);
    assert.deepEqual(credentialFiles(off.final.files), SEALED_ONLY);
  }

  // 5. 退回舊版：舊版看不懂 .sealed，當作沒登入；使用者在舊版重新登入（寫明文），再升級回來。
  const old = oldTwitchStore(dirs.dataDir);
  assert.equal(old.load(), null);
  assert.equal(old.save(twitchLogin('downgraded')), true);
  const upgraded = run(dirs);
  assert.deepEqual(upgraded.booted.twitch, twitchLogin('downgraded'), '明文比加密檔新，以明文為準');
  assert.deepEqual(credentialFiles(upgraded.final.files), SEALED_ONLY);
  const again = run(dirs);
  assert.deepEqual(again.booted.twitch, twitchLogin('downgraded'));

  // 6. 解除連結：兩個登入的所有檔案都刪掉，之後也不會回來。
  const off = run(dirs, { disconnect: true });
  assert.deepEqual(credentialFiles(off.final.files), []);
  const after = run(dirs);
  assert.equal(after.booted.twitch, null);
  assert.equal(after.booted.neko, null);
  assert.equal(after.booted.twitchNotice, null);
  assertNothingLeaks(dirs, after.final.describe, after.final.wire, upgraded.final.wire, busy.final.wire);
});

test('新登入（token 更新）：存檔後也收斂成只剩加密檔，內容是新的', async (t) => {
  const dirs = machine(t);
  const first = run(dirs, { saveTwitch: twitchLogin('fresh') });
  assert.equal(first.booted.twitch, null);
  assert.deepEqual(credentialFiles(first.final.files), ['twitch-auth.sealed', 'twitch-auth.sealed.last-good']);
  const second = run(dirs);
  assert.deepEqual(second.booted.twitch, twitchLogin('fresh'));
  assertNothingLeaks(dirs, second.final.describe, first.final.wire);
});
