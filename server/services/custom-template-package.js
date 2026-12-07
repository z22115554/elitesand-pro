/**
 * 客製歌詞模板套件（.estemplate）：讀取、驗證、驗章。
 *
 * 套件是一個 zip：
 *   manifest.json     模板資訊與設定宣告（規則見 public/js/custom-template-schema.js）
 *   template.js       模板程式（呼叫 ElitesandTemplates.define(...)）
 *   template.css      選填；選擇器一律以 [data-ct-root="<id>"] 開頭
 *   preview.png|jpg|webp  預覽圖
 *   assets/…          圖片、字型、授權說明 .txt
 *   signature.json    作者簽章（Ed25519，涵蓋上面每一個檔案的 SHA-256）
 *
 * 簽章對象：canonicalize({ format, algorithm, keyId, files }) 的 UTF-8 bytes，
 * canonicalize 與既有付費模板包／程式更新 manifest 用的是同一份實作（鍵排序後的 JSON）。
 *
 * 這支只在記憶體裡讀 zip，驗證全部通過之前不會寫任何檔案到磁碟；寫檔由
 * custom-template-store.js 依這裡回傳的「乾淨路徑 → 內容」自己寫，不經過 zip 函式庫的解壓。
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const schema = require('../../public/js/custom-template-schema');
const { canonicalize } = require('./template-package-verify');
const { validateStaticSvg, MAX_STATIC_SVG_BYTES } = require('./custom-template-svg');

const SIGNATURE_FORMAT = 'elitesand-template-signature/1';
const SIGNATURE_FILE = 'signature.json';
const PACKAGE_EXTENSION = '.estemplate';

const LIMITS = Object.freeze({
  packageBytes: 32 * 1024 * 1024,      // 上傳的 .estemplate 本身
  totalBytes: 64 * 1024 * 1024,        // 解開後全部檔案加總
  files: 128,
  pathLength: 120,
  pathDepth: 4,
  compressionRatio: 200,               // 解開後 / 壓縮後；超過視為壓縮炸彈
});

// 副檔名 → { type, max, mime }
const FONT_MAX = 32 * 1024 * 1024;
const FILE_TYPES = Object.freeze({
  '.js': { type: 'script', max: 2 * 1024 * 1024, mime: 'application/javascript; charset=utf-8' },
  '.css': { type: 'style', max: 256 * 1024, mime: 'text/css; charset=utf-8' },
  '.json': { type: 'json', max: 64 * 1024, mime: 'application/json; charset=utf-8' },
  '.png': { type: 'image', max: 8 * 1024 * 1024, mime: 'image/png' },
  '.jpg': { type: 'image', max: 8 * 1024 * 1024, mime: 'image/jpeg' },
  '.jpeg': { type: 'image', max: 8 * 1024 * 1024, mime: 'image/jpeg' },
  '.webp': { type: 'image', max: 8 * 1024 * 1024, mime: 'image/webp' },
  '.gif': { type: 'image', max: 8 * 1024 * 1024, mime: 'image/gif' },
  '.svg': { type: 'image', max: MAX_STATIC_SVG_BYTES, mime: 'image/svg+xml' },
  '.webm': { type: 'video', max: 8 * 1024 * 1024, mime: 'video/webm' },
  '.woff2': { type: 'font', max: FONT_MAX, mime: 'font/woff2' },
  '.woff': { type: 'font', max: FONT_MAX, mime: 'font/woff' },
  '.ttf': { type: 'font', max: FONT_MAX, mime: 'font/ttf' },
  '.otf': { type: 'font', max: FONT_MAX, mime: 'font/otf' },
  '.txt': { type: 'text', max: 64 * 1024, mime: 'text/plain; charset=utf-8' },
});
const PREVIEW_MAX = 2 * 1024 * 1024;
const ROOT_FILES = new Set(['manifest.json', SIGNATURE_FILE, 'template.js', 'template.css', 'preview.png', 'preview.jpg', 'preview.jpeg', 'preview.webp', 'LICENSE.txt', 'README.txt']);
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function fail(code, params) { return { ok: false, code, params: params || {} }; }
function fileTooLarge(file, bytes) {
  const limit = bytes >= 1048576 ? `${bytes / 1048576} MiB` : `${bytes / 1024} KiB`;
  return fail('FILE_TOO_LARGE', { file, limit });
}
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/** 套件內的相對路徑是否安全；回傳正規化後的路徑或 null。 */
function cleanPackagePath(name) {
  if (typeof name !== 'string' || !name || name.length > LIMITS.pathLength) return null;
  if (name.includes('\\') || name.includes('\0') || name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return null;
  const parts = name.split('/');
  if (parts.length > LIMITS.pathDepth) return null;
  if (!parts.every((p) => SEGMENT_RE.test(p) && p !== '.' && p !== '..' && !p.endsWith('.'))) return null;
  return parts.join('/');
}

/** 這個路徑是不是套件允許的檔案；回傳 FILE_TYPES 項目或 null。 */
function fileRule(cleanPath) {
  const ext = path.posix.extname(cleanPath).toLowerCase();
  const rule = FILE_TYPES[ext];
  if (!rule) return null;
  if (!cleanPath.includes('/')) {
    if (!ROOT_FILES.has(cleanPath)) return null;
    return cleanPath.startsWith('preview.') ? { ...rule, max: PREVIEW_MAX } : rule;
  }
  if (!cleanPath.startsWith('assets/')) return null;
  return ['image', 'video', 'font', 'text'].includes(rule.type) ? rule : null;
}

function mimeFor(cleanPath) {
  const rule = FILE_TYPES[path.posix.extname(cleanPath).toLowerCase()];
  return rule ? rule.mime : null;
}

// 內容要真的是副檔名說的那種檔案（擋掉把 HTML／腳本改副檔名塞進圖片位置）。
function magicMatches(cleanPath, buf) {
  const ext = path.posix.extname(cleanPath).toLowerCase();
  const head = (n) => buf.subarray(0, n);
  switch (ext) {
    case '.png': return head(8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case '.jpg': case '.jpeg': return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case '.gif': return /^GIF8[79]a$/.test(head(6).toString('latin1'));
    case '.webp': return head(4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
    case '.woff2': return head(4).toString('latin1') === 'wOF2';
    case '.woff': return head(4).toString('latin1') === 'wOFF';
    case '.ttf': return head(4).equals(Buffer.from([0, 1, 0, 0])) || head(4).toString('latin1') === 'true';
    case '.otf': return head(4).toString('latin1') === 'OTTO';
    case '.js': case '.css': case '.json': case '.txt': {
      // 文字檔：必須是合法 UTF-8、不含 NUL
      if (buf.includes(0)) return false;
      try { new TextDecoder('utf-8', { fatal: true }).decode(buf); return true; } catch (_) { return false; }
    }
    default: return false;
  }
}

function stripCssComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }

/**
 * 檢查模板 CSS 只影響自己的容器：每條規則的每個選擇器都以 [data-ct-root="<id>"] 開頭；
 * @keyframes 與 @font-face 的名稱以 <id>- 開頭；url() 只能指向套件內存在的檔案。
 */
function checkCss(cssText, id, fileSet) {
  const css = stripCssComments(cssText);
  const scope = `[data-ct-root="${id}"]`;
  if (/@import\b/i.test(css)) return fail('CSS_IMPORT_FORBIDDEN');
  if (/expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(css)) return fail('CSS_UNSAFE');
  const urlRe = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
  let m;
  while ((m = urlRe.exec(css))) {
    const ref = m[2].trim();
    const clean = cleanPackagePath(ref);
    if (!clean || !fileSet.has(clean)) return fail('CSS_URL_INVALID', { url: ref.slice(0, 80) });
  }

  function checkBlock(text, depthLabel) {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) {
        if (text.slice(i).trim()) return fail('CSS_PARSE_ERROR');
        return null;
      }
      const prelude = text.slice(i, open).trim();
      // 找到對應的 }
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      if (depth !== 0) return fail('CSS_PARSE_ERROR');
      const body = text.slice(open + 1, j - 1);
      const lower = prelude.toLowerCase();
      const statement = prelude.replace(/^[\s;]*/, '');
      if (/^@charset\b/i.test(statement)) return fail('CSS_PARSE_ERROR');
      if (lower.startsWith('@media') || lower.startsWith('@supports')) {
        const inner = checkBlock(body, 'nested');
        if (inner) return inner;
      } else if (/^@(-webkit-)?keyframes\s/.test(lower)) {
        const name = prelude.replace(/^@(-webkit-)?keyframes\s+/i, '').trim().replace(/^['"]|['"]$/g, '');
        if (!name.startsWith(`${id}-`)) return fail('CSS_KEYFRAMES_UNSCOPED', { name: name.slice(0, 60) });
      } else if (lower.startsWith('@font-face')) {
        const fam = /font-family\s*:\s*(['"]?)([^;'"]+)\1/i.exec(body);
        if (!fam || !fam[2].trim().startsWith(`${id}-`)) return fail('CSS_FONT_UNSCOPED', { name: fam ? fam[2].slice(0, 60) : '' });
      } else if (lower.startsWith('@')) {
        return fail('CSS_AT_RULE_FORBIDDEN', { rule: prelude.split(/\s/)[0].slice(0, 30) });
      } else {
        if (!statement) return fail('CSS_PARSE_ERROR');
        for (const selector of statement.split(',')) {
          const sel = selector.trim();
          if (!sel.startsWith(scope)) return fail('CSS_SELECTOR_UNSCOPED', { selector: sel.slice(0, 80) });
          const rest = sel.slice(scope.length);
          if (rest && !/^[\s>+~.:#[]/.test(rest)) return fail('CSS_SELECTOR_UNSCOPED', { selector: sel.slice(0, 80) });
        }
        if (/[{}]/.test(body)) return fail('CSS_PARSE_ERROR');
      }
      i = j;
    }
    return depthLabel ? null : null;
  }
  return checkBlock(css, '') || { ok: true };
}

/**
 * 驗證「路徑 → 內容」的檔案集合（不含 signature.json）：manifest、引用檔、型別、CSS 範圍。
 * 套件安裝與開發者模式的本機資料夾共用這一段。
 */
function validateFiles(files) {
  const manifestBuf = files.get('manifest.json');
  if (!manifestBuf) return fail('MANIFEST_MISSING');
  let manifest;
  try { manifest = JSON.parse(manifestBuf.toString('utf8')); } catch (_) { return fail('MANIFEST_NOT_JSON'); }
  const manifestError = schema.validateManifest(manifest);
  if (manifestError) return fail(manifestError.code, manifestError.params);
  if (!files.has(manifest.main)) return fail('MAIN_MISSING', { file: manifest.main });
  if (manifest.style && !files.has(manifest.style)) return fail('STYLE_MISSING', { file: manifest.style });
  if (!files.has(manifest.preview)) return fail('PREVIEW_MISSING', { file: manifest.preview });
  if (files.get(manifest.preview).length > PREVIEW_MAX) return fileTooLarge(manifest.preview, PREVIEW_MAX);
  for (const name of ['template.js', 'template.css']) {
    if (files.has(name) && name !== manifest.main && name !== manifest.style) return fail('FILE_NOT_REFERENCED', { file: name });
  }
  for (const name of files.keys()) {
    if (/^preview\./.test(name) && name !== manifest.preview) return fail('FILE_NOT_REFERENCED', { file: name });
  }
  for (const [name, buf] of files) {
    const ext = path.posix.extname(name).toLowerCase();
    if (ext === '.svg') {
      if (!validateStaticSvg(buf)) return fail('SVG_UNSUPPORTED', { file: name });
    } else if (ext === '.webm') {
      if (!require('./custom-template-webm').isSupportedTemplateWebm(buf)) return fail('WEBM_UNSUPPORTED', { file: name });
    } else if (!magicMatches(name, buf)) {
      return fail('FILE_CONTENT_MISMATCH', { file: name });
    }
  }
  if (manifest.style) {
    const cssCheck = checkCss(files.get(manifest.style).toString('utf8'), manifest.id, new Set(files.keys()));
    if (!cssCheck.ok) return cssCheck;
  }
  return { ok: true, manifest };
}

function verifySignature(sigBuf, files, keys) {
  let sig;
  try { sig = JSON.parse(sigBuf.toString('utf8')); } catch (_) { return fail('SIGNATURE_INVALID'); }
  if (!sig || typeof sig !== 'object' || sig.format !== SIGNATURE_FORMAT || sig.algorithm !== 'Ed25519'
    || typeof sig.keyId !== 'string' || !sig.files || typeof sig.files !== 'object'
    || typeof sig.signature !== 'string' || !/^[a-f0-9]{128}$/.test(sig.signature)) {
    return fail('SIGNATURE_INVALID');
  }
  const key = keys.find((k) => k.keyId === sig.keyId);
  if (!key) return fail('SIGNATURE_KEY_UNTRUSTED', { keyId: sig.keyId.slice(0, 60) });
  let valid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: Buffer.from(key.publicKeyHex, 'hex'), format: 'der', type: 'spki' });
    const message = Buffer.from(canonicalize({ format: sig.format, algorithm: sig.algorithm, keyId: sig.keyId, files: sig.files }), 'utf8');
    valid = crypto.verify(null, message, publicKey, Buffer.from(sig.signature, 'hex'));
  } catch (_) { valid = false; }
  if (!valid) return fail('SIGNATURE_INVALID');
  // 簽章涵蓋的檔案清單必須跟套件裡的檔案「完全一致」：多一個、少一個、內容改一個位元都不行。
  const signedNames = Object.keys(sig.files).sort();
  const actualNames = [...files.keys()].sort();
  if (signedNames.length !== actualNames.length || signedNames.some((n, i) => n !== actualNames[i])) return fail('PACKAGE_TAMPERED', { reason: 'file-list' });
  for (const name of actualNames) {
    if (sig.files[name] !== sha256(files.get(name))) return fail('PACKAGE_TAMPERED', { file: name });
  }
  return { ok: true, keyId: sig.keyId, testOnly: !!key.testOnly, signature: sig };
}

/**
 * 讀一個 .estemplate（Buffer）。回傳
 *   { ok: true, manifest, files: Map<path, Buffer>, signatureBuf, keyId, packageHash }
 * 或 { ok: false, code, params }。
 */
function readPackage(buffer, { trustedKeys }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return fail('PACKAGE_EMPTY');
  if (buffer.length > LIMITS.packageBytes) return fail('PACKAGE_TOO_LARGE', { maxMb: LIMITS.packageBytes / 1048576 });
  if (buffer.readUInt32LE(0) !== 0x04034b50) return fail('PACKAGE_NOT_ZIP');
  let zip;
  try { zip = new AdmZip(buffer); } catch (_) { return fail('PACKAGE_NOT_ZIP'); }
  let entries;
  try { entries = zip.getEntries(); } catch (_) { return fail('PACKAGE_NOT_ZIP'); }
  if (entries.length > LIMITS.files + 1) return fail('PACKAGE_TOO_MANY_FILES', { max: LIMITS.files });

  const files = new Map();
  const lowerNames = new Set();
  let total = 0;
  let signatureBuf = null;
  for (const entry of entries) {
    const rawName = String(entry.entryName || '');
    if (entry.isDirectory) {
      // 目錄項目只允許落在合法路徑上；內容由檔案決定
      if (!cleanPackagePath(rawName.replace(/\/$/, ''))) return fail('PATH_INVALID', { path: rawName.slice(0, 80) });
      continue;
    }
    const clean = cleanPackagePath(rawName);
    if (!clean) return fail('PATH_INVALID', { path: rawName.slice(0, 80) });
    const unixMode = ((entry.header && entry.header.attr) || 0) >>> 16;
    if ((unixMode & 0xF000) === 0xA000) return fail('PATH_SYMLINK', { path: clean });
    if (entry.header && entry.header.flags & 0x1) return fail('PACKAGE_ENCRYPTED');
    // Windows／macOS 檔案系統不分大小寫：A.png 與 a.png 寫到磁碟會互相覆蓋
    if (lowerNames.has(clean.toLowerCase())) return fail('PATH_DUPLICATE', { path: clean });
    lowerNames.add(clean.toLowerCase());
    const rule = fileRule(clean);
    if (!rule) return fail('FILE_NOT_ALLOWED', { path: clean });
    const declared = entry.header ? entry.header.size : 0;
    const compressed = entry.header ? entry.header.compressedSize : 0;
    if (declared > rule.max) return fileTooLarge(clean, rule.max);
    if (declared > 1024 * 1024 && compressed > 0 && declared / compressed > LIMITS.compressionRatio) return fail('PACKAGE_ZIP_BOMB', { file: clean });
    total += declared;
    if (total > LIMITS.totalBytes) return fail('PACKAGE_TOO_LARGE', { maxMb: LIMITS.totalBytes / 1048576 });
    let data;
    try { data = entry.getData(); } catch (_) { return fail('PACKAGE_CORRUPT', { file: clean }); }
    if (!Buffer.isBuffer(data) || data.length !== declared) return fail('PACKAGE_CORRUPT', { file: clean });
    if (clean === SIGNATURE_FILE) signatureBuf = data;
    else files.set(clean, data);
  }
  if (!signatureBuf) return fail('PACKAGE_UNSIGNED');
  const sig = verifySignature(signatureBuf, files, trustedKeys);
  if (!sig.ok) return sig;
  const checked = validateFiles(files);
  if (!checked.ok) return checked;
  return {
    ok: true,
    manifest: checked.manifest,
    files,
    signatureBuf,
    keyId: sig.keyId,
    testOnly: sig.testOnly,
    packageHash: sha256(signatureBuf),
  };
}

/**
 * 開發者模式：讀一個未簽章的本機模板資料夾，套用跟套件相同的檔案與內容規則。
 * 不跟隨符號連結、不讀資料夾外的東西。
 */
function readFolder(dir) {
  let root;
  try { root = fs.realpathSync(dir); } catch (_) { return fail('DEV_FOLDER_MISSING'); }
  if (!fs.statSync(root).isDirectory()) return fail('DEV_FOLDER_MISSING');
  const files = new Map();
  let total = 0;
  function walk(rel) {
    const abs = rel ? path.join(root, ...rel.split('/')) : root;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue; // .git、.DS_Store 之類略過
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) return fail('PATH_SYMLINK', { path: childRel });
      const clean = cleanPackagePath(childRel);
      if (!clean) return fail('PATH_INVALID', { path: childRel.slice(0, 80) });
      if (entry.isDirectory()) {
        const r = walk(clean);
        if (r) return r;
        continue;
      }
      if (!entry.isFile()) continue;
      if (clean === SIGNATURE_FILE) continue;
      const rule = fileRule(clean);
      if (!rule) return fail('FILE_NOT_ALLOWED', { path: clean });
      const stat = fs.statSync(path.join(root, ...clean.split('/')));
      if (stat.size > rule.max) return fileTooLarge(clean, rule.max);
      total += stat.size;
      if (total > LIMITS.totalBytes) return fail('PACKAGE_TOO_LARGE', { maxMb: LIMITS.totalBytes / 1048576 });
      if (files.size >= LIMITS.files) return fail('PACKAGE_TOO_MANY_FILES', { max: LIMITS.files });
      files.set(clean, fs.readFileSync(path.join(root, ...clean.split('/'))));
    }
    return null;
  }
  const walkError = walk('');
  if (walkError) return walkError;
  const checked = validateFiles(files);
  if (!checked.ok) return checked;
  return { ok: true, manifest: checked.manifest, files, root };
}

/** 打包工具用：對一組檔案產生 signature.json 內容。 */
function signFiles(files, { privateKey, keyId }) {
  const fileHashes = {};
  for (const name of [...files.keys()].sort()) fileHashes[name] = sha256(files.get(name));
  const unsigned = { format: SIGNATURE_FORMAT, algorithm: 'Ed25519', keyId, files: fileHashes };
  const signature = crypto.sign(null, Buffer.from(canonicalize(unsigned), 'utf8'), privateKey).toString('hex');
  return Buffer.from(`${JSON.stringify({ ...unsigned, signature }, null, 2)}\n`, 'utf8');
}

/** 打包工具用：把檔案與簽章寫成 zip Buffer（固定時間戳，同一份輸入輸出相同）。 */
function buildZip(files, signatureBuf) {
  const zip = new AdmZip();
  const names = [...files.keys()].sort();
  for (const name of names) zip.addFile(name, files.get(name));
  zip.addFile(SIGNATURE_FILE, signatureBuf);
  for (const entry of zip.getEntries()) entry.header.time = new Date(2026, 0, 1);
  return zip.toBuffer();
}

module.exports = {
  SIGNATURE_FORMAT,
  SIGNATURE_FILE,
  PACKAGE_EXTENSION,
  LIMITS,
  FILE_TYPES,
  cleanPackagePath,
  fileRule,
  mimeFor,
  magicMatches,
  checkCss,
  validateFiles,
  verifySignature,
  readPackage,
  readFolder,
  signFiles,
  buildZip,
  sha256,
};
