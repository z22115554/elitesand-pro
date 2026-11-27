'use strict';

// 客製模板測試共用：用測試金鑰把資料夾打包成 .estemplate、在記憶體裡竄改 zip。
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const pkg = require('../server/services/custom-template-package');
const { loadPrivateKey, TEST_KEY } = require('../tools/custom-template/pack');

const ROOT = path.join(__dirname, '..');
const EXAMPLES = path.join(ROOT, 'tools', 'custom-template', 'examples');
const TEST_KEY_ID = 'test-only-do-not-ship';

function testKeys() {
  const privateKey = loadPrivateKey(TEST_KEY);
  const publicKeyHex = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('hex');
  return { privateKey, trusted: [{ keyId: TEST_KEY_ID, publicKeyHex, testOnly: true }] };
}

/** 讀資料夾成 Map（不做驗證），方便測試改內容後再簽。 */
function readTree(dir) {
  const files = new Map();
  (function walk(rel) {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(r); else files.set(r, fs.readFileSync(path.join(dir, r)));
    }
  })('');
  return files;
}

function sign(files, { privateKey, keyId = TEST_KEY_ID } = {}) {
  const key = privateKey || testKeys().privateKey;
  return pkg.buildZip(files, pkg.signFiles(files, { privateKey: key, keyId }));
}

function exampleFiles(name) { return readTree(path.join(EXAMPLES, name)); }

/** 改一下 manifest（JSON）再回傳新的 Map */
function withManifest(files, mutate) {
  const next = new Map(files);
  const manifest = JSON.parse(next.get('manifest.json').toString('utf8'));
  mutate(manifest);
  next.set('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  return next;
}

/** 直接改 zip 內某個檔案（不重簽）＝模擬傳送途中被竄改 */
function tamperZip(buffer, name, content) {
  const zip = new AdmZip(buffer);
  zip.updateFile(name, Buffer.from(content));
  return zip.toBuffer();
}

// 自己寫 zip（只用 stored、不壓縮）：adm-zip 加檔時會把 ../ 之類的名稱清掉，
// 測不到真正惡意的檔名，所以惡意樣本用這支逐 byte 組出來。
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function rawZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content, attr] of entries) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8); local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x031e, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(0, 10); central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(attr === undefined ? (0o100644 << 16) >>> 0 : attr, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function tmpDir(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }

/** 可以拿來測「出錯退回」的壞模板：onFrame 一直丟例外 */
function brokenFiles({ id = 'x-elitesand-broken-demo', apiVersion = 1, defineApi = apiVersion, crashIn = 'onFrame' } = {}) {
  const base = exampleFiles('simple-line');
  const files = withManifest(base, (m) => {
    m.id = id;
    m.apiVersion = apiVersion;
    m.name = { 'zh-TW': '故意出錯的模板', en: 'Broken on purpose' };
    delete m.style;
  });
  files.delete('template.css');
  files.set('template.js', Buffer.from(`ElitesandTemplates.define({
  id: ${JSON.stringify(id)}, apiVersion: ${defineApi},
  mount(root) { root.textContent = 'broken template'; ${crashIn === 'mount' ? "throw new Error('mount boom');" : ''} },
  onFrame() { ${crashIn === 'onFrame' ? "throw new Error('frame boom');" : ''} },
});\n`));
  return files;
}

module.exports = { ROOT, EXAMPLES, TEST_KEY_ID, testKeys, readTree, sign, exampleFiles, withManifest, tamperZip, rawZip, tmpDir, brokenFiles };
