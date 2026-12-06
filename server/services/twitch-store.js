/**
 * Twitch OAuth 憑證的本機儲存。
 *
 * 只存 data/（已 gitignore）且不會透過 socket/API 回傳 access token 或 refresh token。
 * 原子寫入避免直播時斷電或強制重啟留下半份 JSON。
 *
 * 外面再包一層 credential-vault：Windows 桌面版會把它加密成 data/twitch-auth.sealed（見該檔說明）；
 * 其他情況（沒有桌面殼、macOS／Linux、關閉開關）照舊只用 twitch-auth.json，行為跟以前一樣。
 */
const path = require('path');
const { createLogger } = require('../utils/logger');
const { createJsonStore } = require('./json-store');
const { getCredentialVault } = require('./credential-vault');

const log = createLogger('TwitchStore');
const { dataDir: DATA_DIR } = require('../utils/app-paths');
const STORE_FILE = path.join(DATA_DIR, 'twitch-auth.json');
const SEALED_FILE = path.join(DATA_DIR, 'twitch-auth.sealed');

const twitchDiskStore = createJsonStore({
  file: STORE_FILE,
  label: 'Twitch 授權資料',
  defaultValue: null,
  mode: 0o600,
  migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, credentials: legacy })]]),
  serialize: (credentials) => ({ credentials }),
  deserialize: (document) => document.credentials,
  validate: (document) => document.credentials && typeof document.credentials === 'object' && !Array.isArray(document.credentials),
  logger: log,
});

const authStore = getCredentialVault().wrapStore({
  purpose: 'twitch-auth',
  store: twitchDiskStore,
  sealedFile: SEALED_FILE,
});

function load() {
  return authStore.load();
}

function save(value) {
  return authStore.save(value);
}

/** 解除連結：明文檔、加密檔（含備份）都刪掉。 */
function clear() {
  return authStore.clear();
}

/** 之前保存的登入這次打不開時回 'unreadable'，否則 null（給面板提示用，不含任何內容）。 */
function notice() {
  return authStore.notice();
}

/** 保存的登入晚一點才讀到（啟動時桌面殼還沒空回話）或確定打不開時通知；回傳取消訂閱的函式。 */
function onChange(listener) {
  return authStore.onChange(listener);
}

module.exports = { load, save, clear, notice, onChange, STORE_FILE, SEALED_FILE };
