'use strict';

/**
 * NekoLive 授權（token）的本機儲存：data/nekolive-auth.json。
 *
 * 跟 twitch-store.js 一樣外面包一層 credential-vault：Windows 桌面版會加密成 data/nekolive-auth.sealed；
 * 其他情況照舊只用明文檔。存 null 代表解除連結：加密檔一定一起刪掉；加密保存有啟用時，
 * 明文檔的備份（裡面是解除連結前的 token）也一起刪掉。
 */

const path = require('path');
const { createJsonStore } = require('./json-store');
const { getCredentialVault } = require('./credential-vault');

const FILE_NAME = 'nekolive-auth.json';
const SEALED_FILE_NAME = 'nekolive-auth.sealed';

let shared = null;

/** 整個伺服器共用的那一個（同一個檔案只能有一個人管）。 */
function getNekoliveAuthStore() {
  if (!shared) {
    const { dataDir } = require('../utils/app-paths');
    const { createLogger } = require('../utils/logger');
    const disk = createJsonStore({
      file: path.join(dataDir, FILE_NAME),
      label: 'NekoLive 授權資料',
      defaultValue: null,
      mode: 0o600,
      serialize: (credentials) => ({ credentials }),
      deserialize: (document) => document.credentials,
      validate: (document) => !!document && (document.credentials === null || typeof document.credentials === 'object'),
      logger: createLogger('NekoLive'),
    });
    shared = getCredentialVault().wrapStore({
      purpose: 'nekolive-auth',
      store: disk,
      sealedFile: path.join(dataDir, SEALED_FILE_NAME),
      clearOnEmptySave: true,
    });
  }
  return shared;
}

module.exports = { getNekoliveAuthStore, FILE_NAME, SEALED_FILE_NAME };
