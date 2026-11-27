/**
 * 客製歌詞模板：信任的簽章公鑰（設定點）。
 *
 * 只有這裡列出的公鑰簽過的模板套件才能安裝與載入。公鑰不是秘密；對應的私鑰
 * 只在作者自己的電腦（.local/，不進 git、不隨程式發布）。
 *
 * 預設信任的是倉庫既有的「模板簽章金鑰」（server/services/template-public-key.js，
 * 由 tools/template-signing/generate-keys.js 產生，私鑰在作者電腦的
 * .local/template-signing/template-signing-private-key.pem）。客製模板跟付費模板包
 * 是同一個用途（作者簽發的模板），所以沿用同一把；程式更新用的是另一把金鑰
 * （update-signing-public-key.js），兩者刻意分開，模板金鑰外洩不會波及程式更新。
 *
 * 要輪替或加一把新金鑰：在 TRUSTED_KEYS 加一筆 { keyId, publicKeyHex }，隨程式更新發出；
 * 舊金鑰簽的模板在舊金鑰還在清單裡時繼續可用。拿掉某把金鑰＝它簽過的模板在下次啟動時停用。
 *
 * 測試金鑰：tests/fixtures/custom-templates/ 底下有一把只給自動測試與開發示範用的金鑰。
 * 只有同時符合以下三點才會被信任——正式建置一定不符合：
 *   1. 環境變數 ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST=1
 *   2. 不是安裝版（ELITESAND_PACKAGED 不是 '1'）
 *   3. 原始碼目錄裡真的有 tests/fixtures/…/test-signing-public.hex（打包時 tests/ 不會被帶進去）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { projectRoot } = require('../utils/app-paths');
const { TEMPLATE_PUBLIC_KEY_HEX } = require('./template-public-key');

const TRUSTED_KEYS = Object.freeze([
  Object.freeze({ keyId: 'template-ed25519-2026-08-07', publicKeyHex: TEMPLATE_PUBLIC_KEY_HEX }),
]);

const TEST_KEY_ID = 'test-only-do-not-ship';
const TEST_PUBLIC_KEY_FILE = path.join(projectRoot, 'tests', 'fixtures', 'custom-templates', 'test-signing-public.hex');

function testKeyAllowed(env = process.env) {
  return env.ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST === '1' && env.ELITESAND_PACKAGED !== '1';
}

function readTestKey() {
  try {
    const hex = fs.readFileSync(TEST_PUBLIC_KEY_FILE, 'utf8').trim();
    return /^[a-f0-9]{88}$/.test(hex) ? hex : null;
  } catch (_) { return null; }
}

/** 目前信任的公鑰清單：[{ keyId, publicKeyHex, testOnly }] */
function trustedKeys({ env = process.env } = {}) {
  const keys = TRUSTED_KEYS.map((k) => ({ ...k, testOnly: false }));
  if (testKeyAllowed(env)) {
    const hex = readTestKey();
    if (hex) keys.push({ keyId: TEST_KEY_ID, publicKeyHex: hex, testOnly: true });
  }
  return keys;
}

module.exports = { TRUSTED_KEYS, TEST_KEY_ID, TEST_PUBLIC_KEY_FILE, trustedKeys, testKeyAllowed };
