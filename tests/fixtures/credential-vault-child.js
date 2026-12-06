'use strict';

// tests/credential-vault-e2e.test.js 用的子行程：模擬「Windows 桌面殼啟動的伺服器」。
// 用真的 shell-entry 開機流程、真的 os-secure-storage 與殼那一頭的 responder，只有作業系統的加密
// 換成可逆的假實作（真的 DPAPI 只在 Windows 上有）。每個階段印一行 JSON 給測試看。

const cfg = JSON.parse(process.argv[2]);
Object.defineProperty(process, 'platform', { value: 'win32' });
process.env.ELITESAND_SHELL = '1';
process.env.ELITESAND_DATA_DIR = cfg.dataDir;
process.env.ELITESAND_LOGS_DIR = cfg.logsDir;
process.env.ELITESAND_DOWNLOADS_DIR = cfg.downloadsDir;
if (cfg.killSwitch) process.env.ELITESAND_CREDENTIAL_VAULT = '0';
else delete process.env.ELITESAND_CREDENTIAL_VAULT;

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const root = path.join(__dirname, '..', '..');
const { attachSecureStorageResponder } = require(path.join(root, 'electron', 'secure-storage-bridge'));

function fakeSafeStorage() {
  const xor = (buffer) => Buffer.from(Buffer.from(buffer).map((b) => b ^ 0x5a));
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => xor(Buffer.from(`v10${text}`, 'utf8')),
    decryptString(buffer) {
      const plain = xor(buffer).toString('utf8');
      if (!plain.startsWith('v10')) throw new Error('bad');
      return plain.slice(3);
    },
  };
}

// 伺服器這一頭的 parentPort 與殼那一頭的 child，中間可以「卡住」（殼停在對話框上）。
const port = new EventEmitter();
const shell = new EventEmitter();
let busy = cfg.mode === 'busy';
const queued = [];
const wire = [];
port.postMessage = (message) => { wire.push(JSON.stringify(message)); if (busy) queued.push(message); else setImmediate(() => shell.emit('message', message)); };
shell.postMessage = (message) => { wire.push(JSON.stringify(message)); setImmediate(() => port.emit('message', { data: message })); };
attachSecureStorageResponder(shell, {
  safeStorage: cfg.mode === 'unavailable' ? { isEncryptionAvailable: () => false } : fakeSafeStorage(),
  platform: 'win32',
});
process.parentPort = port;

// 日誌也會印到 stdout，測試結果加上固定前綴才分得出來。
const out = (record) => process.stdout.write(`@@vault-e2e@@${JSON.stringify(record)}\n`);
const { startShellEntry } = require(path.join(root, 'server', 'utils', 'shell-boot'));
const started = Date.now();
let twitch = null;
let neko = null;
let late = null;
let lateNeko = null;
const delivered = [];

const { done } = startShellEntry({
  boot: () => {
    // 跟 index.js 一樣：服務建立時同步讀登入、掛上自己的 parentPort 監聽。
    twitch = require(path.join(root, 'server', 'services', 'twitch-store'));
    neko = require(path.join(root, 'server', 'services', 'nekolive-auth-store')).getNekoliveAuthStore();
    port.on('message', (event) => { if (event?.data?.type === 'elitesand:test') delivered.push(event.data.n); });
    out({
      phase: 'booted',
      ms: Date.now() - started,
      active: require(path.join(root, 'server', 'services', 'credential-vault')).getCredentialVault().active,
      twitch: twitch.load(),
      neko: neko.load(),
      twitchNotice: twitch.notice(),
      nekoNotice: neko.notice(),
    });
    late = new Promise((resolve) => { twitch.onChange((event) => resolve(event)); });
    lateNeko = new Promise((resolve) => { neko.onChange((event) => resolve(event)); });
  },
});
// 開機前殼送來的訊息：開機後要原樣收到。
port.emit('message', { data: { type: 'elitesand:test', n: 1 } });

(async () => {
  await done;
  const { getCredentialVault } = require(path.join(root, 'server', 'services', 'credential-vault'));
  if (busy) {
    setTimeout(() => { busy = false; for (const message of queued.splice(0)) shell.emit('message', message); }, 100);
    const limit = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('timeout'), 5000))]);
    const [event, nekoEvent] = await Promise.all([limit(late), limit(lateNeko)]);
    out({ phase: 'late', event, nekoEvent, twitch: twitch.load(), neko: neko.load() });
  }
  if (cfg.saveTwitch) twitch.save(cfg.saveTwitch);
  if (cfg.disconnect) { twitch.clear(); neko.save(null); }
  await getCredentialVault().flush(3000);
  await require(path.join(root, 'server', 'utils', 'logger')).shutdown();
  out({
    phase: 'final',
    delivered,
    files: fs.readdirSync(cfg.dataDir).sort(),
    describe: getCredentialVault().describe(),
    wire,
  });
  process.exit(0);
})().catch((error) => { out({ phase: 'error', message: String(error && error.stack) }); process.exit(1); });
