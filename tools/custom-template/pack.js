#!/usr/bin/env node
/**
 * 客製歌詞模板打包工具：把一個模板資料夾驗證 → 簽章 → 打包成要發送的 .estemplate。
 *
 * 用法（在倉庫根目錄）：
 *   node tools/custom-template/pack.js <模板資料夾> [--out <輸出檔或資料夾>] [--key <私鑰檔>] [--key-id <金鑰代號>]
 *   node tools/custom-template/pack.js <模板資料夾> --test-key     只給測試／示範用（測試金鑰，正式版不收）
 *
 * 預設私鑰：.local/template-signing/template-signing-private-key.pem（tools/template-signing/generate-keys.js
 * 產生的那把；.local/ 不進 git）。私鑰可以是 PEM（PKCS#8）或 PKCS#8 DER 的 hex。
 * 工具會先確認這把私鑰對應的公鑰在程式的信任清單裡（server/services/custom-template-trust.js），
 * 不在的話直接停下來告訴你，避免發出去才發現對方裝不起來。
 *
 * 驗證規則跟安裝時完全相同（同一份程式碼），打包成功＝對方用同版程式一定裝得起來。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pkg = require('../../server/services/custom-template-package');
const trust = require('../../server/services/custom-template-trust');
const schema = require('../../public/js/custom-template-schema');
const { format } = require('./messages');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_KEY = path.join(ROOT, '.local', 'template-signing', 'template-signing-private-key.pem');
const TEST_KEY = path.join(ROOT, 'tests', 'fixtures', 'custom-templates', 'test-signing-private.hex');

function parseArgs(argv) {
  const args = { folder: null, out: null, key: null, keyId: null, testKey: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--out') args.out = argv[++i];
    else if (a === '--key') args.key = argv[++i];
    else if (a === '--key-id') args.keyId = argv[++i];
    else if (a === '--test-key') args.testKey = true;
    else if (a === '-h' || a === '--help') args.help = true;
    else if (!args.folder) args.folder = a;
    else throw new Error(`看不懂的參數：${a}`);
  }
  return args;
}

function loadPrivateKey(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`找不到簽章私鑰：${file}\n` +
      '  正式模板：用你保管的模板簽章私鑰（預設位置 .local/template-signing/template-signing-private-key.pem），或用 --key 指定。\n' +
      '  只是測試：加 --test-key（測試金鑰簽的檔案正式版程式不會接受）。');
  }
  const raw = fs.readFileSync(file, 'utf8').trim();
  if (/^-----BEGIN/.test(raw)) return crypto.createPrivateKey(raw);
  if (/^[a-f0-9]+$/i.test(raw)) return crypto.createPrivateKey({ key: Buffer.from(raw, 'hex'), format: 'der', type: 'pkcs8' });
  throw new Error(`讀不懂私鑰檔 ${file}（要是 PEM 或 PKCS#8 DER 的 hex）`);
}

function packFolder(folder, { privateKey, keyId, trustedKeys }) {
  const read = pkg.readFolder(folder);
  if (!read.ok) {
    const e = new Error(format(read.code, read.params));
    e.code = read.code;
    throw e;
  }
  const signatureBuf = pkg.signFiles(read.files, { privateKey, keyId });
  const zip = pkg.buildZip(read.files, signatureBuf);
  // 打包完用「安裝時的同一套檢查」再讀一次，確定對方裝得起來
  const check = pkg.readPackage(zip, { trustedKeys });
  if (!check.ok) {
    const e = new Error(`打包後自我檢查失敗：${format(check.code, check.params)}`);
    e.code = check.code;
    throw e;
  }
  return { zip, manifest: read.manifest, files: read.files };
}

function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (args.help || !args.folder) {
    console.log('用法：node tools/custom-template/pack.js <模板資料夾> [--out <輸出>] [--key <私鑰>] [--key-id <代號>] [--test-key]');
    process.exit(args.help ? 0 : 2);
  }
  const folder = path.resolve(args.folder);
  try {
    const privateKey = loadPrivateKey(args.key ? path.resolve(args.key) : (args.testKey ? TEST_KEY : DEFAULT_KEY));
    const publicKeyHex = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('hex');
    let keys;
    let keyId;
    if (args.testKey) {
      keys = [{ keyId: trust.TEST_KEY_ID, publicKeyHex, testOnly: true }];
      keyId = trust.TEST_KEY_ID;
    } else {
      keys = trust.TRUSTED_KEYS.map((k) => ({ ...k }));
      const match = keys.find((k) => k.publicKeyHex === publicKeyHex);
      if (!match) {
        throw new Error('這把私鑰對應的公鑰不在程式的信任清單（server/services/custom-template-trust.js 的 TRUSTED_KEYS）裡，\n' +
          '用它簽的模板對方裝不起來。請改用信任清單裡那把金鑰的私鑰，或先把這把公鑰加進清單並發布程式更新。\n' +
          `  這把私鑰的公鑰：${publicKeyHex}`);
      }
      keyId = args.keyId || match.keyId;
      if (keyId !== match.keyId) throw new Error(`--key-id ${keyId} 跟這把金鑰在信任清單裡的代號 ${match.keyId} 不一致`);
    }
    const { zip, manifest, files } = packFolder(folder, { privateKey, keyId, trustedKeys: keys });
    let out = args.out ? path.resolve(args.out) : path.resolve(process.cwd(), `${manifest.id}-${manifest.version}${pkg.PACKAGE_EXTENSION}`);
    if (args.out && fs.existsSync(out) && fs.statSync(out).isDirectory()) out = path.join(out, `${manifest.id}-${manifest.version}${pkg.PACKAGE_EXTENSION}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, zip);
    const compat = schema.apiCompatibility(manifest.apiVersion);
    console.log(`已打包：${out}`);
    console.log(`  模板：${schema.pickLocalized(manifest.name, 'zh-TW')}（${manifest.id} ${manifest.version}，API v${manifest.apiVersion}${compat === 'ok' ? '' : `，注意：這版程式 ${compat}`}）`);
    console.log(`  檔案：${files.size} 個，${(zip.length / 1024).toFixed(1)} KB；簽章金鑰：${keyId}${args.testKey ? '（測試金鑰，正式版不收）' : ''}`);
  } catch (e) {
    console.error(`打包失敗：${e.message}`);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { packFolder, loadPrivateKey, parseArgs, TEST_KEY, DEFAULT_KEY };
