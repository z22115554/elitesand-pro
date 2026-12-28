/**
 * 客製歌詞模板：本機安裝、更新、移除、載入前檢查、開發者模式。
 *
 * 存放位置：<dataDir>/custom-templates/（Electron 版的 dataDir 是使用者資料夾底下的 data/：
 * Windows %APPDATA%\Elitesand Pro\data、macOS ~/Library/Application Support/Elitesand Pro/data；
 * 免安裝版是程式資料夾旁的 data/，ELITESAND_DATA_DIR 可覆寫）。程式更新只會換掉 exe／app.asar／
 * resources/tools，從來不碰 dataDir，所以已安裝的模板不會被更新動到。
 *
 *   custom-templates/
 *     installed.json                索引：每個模板的版本、簽章金鑰、每個檔案的 SHA-256
 *     packages/<id>/<rev>/…         解開後的檔案（rev＝簽章檔雜湊前 16 碼，換版本就換資料夾）
 *     dev-mode.json                 開發者模式（預設關）
 *
 * 安全原則：
 *   - 安裝前在記憶體裡驗完簽章與格式（custom-template-package.js），才寫檔。
 *   - 每次啟動重新驗簽章；每次提供檔案前重新比對 SHA-256，對不上就不提供、標成「已損毀」。
 *   - 只有「可以載入」的模板會註冊進 LyricTemplateDefaults（＝能被選成目前模板）。
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const schema = require('../../public/js/custom-template-schema');
const LyricTemplateDefaults = require('../../public/js/lyric-template-defaults');
const pkg = require('./custom-template-package');
const { atomicWriteRaw } = require('./atomic-store-file');
const { safeRemove } = require('../utils/safe-remove');
const { compareVersions } = require('../utils/version-compare');

const INDEX_VERSION = 1;
const PENDING_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING = 4;
const MAX_INSTALLED = 64;

function createCustomTemplateStore({
  rootDir,
  trustedKeys,
  appVersion,
  defaults = LyricTemplateDefaults,
  log = null,
  now = () => Date.now(),
} = {}) {
  if (!rootDir) throw new Error('custom template store needs rootDir');
  const indexFile = path.join(rootDir, 'installed.json');
  const devFile = path.join(rootDir, 'dev-mode.json');
  const packagesDir = path.join(rootDir, 'packages');
  const getKeys = typeof trustedKeys === 'function' ? trustedKeys : () => trustedKeys || [];

  let index = { version: INDEX_VERSION, templates: {} };
  let indexReadUnavailable = false;
  const status = new Map();       // id → 'ok' | 'damaged' | 'untrusted' | 'needs-app-update' | 'needs-template-update'
  const pending = new Map();      // token → { result, expires }
  const listeners = new Set();
  let dev = { enabled: false, folder: '' };
  let devTemplate = null;         // { manifest, root, rev, error? }
  let devRevCounter = 0;

  function warn(msg, e) { try { log && log.warn && log.warn(msg + (e ? `: ${e.message || e}` : '')); } catch (_) { /* ignore */ } }
  function emit() { for (const fn of listeners) { try { fn(); } catch (_) { /* listener errors are theirs */ } } }

  function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
  }
  function readInstalledIndex() {
    indexReadUnavailable = false;
    let contents;
    try { contents = fs.readFileSync(indexFile, 'utf8'); } catch (error) {
      if (error?.code !== 'ENOENT') {
        indexReadUnavailable = true;
        pending.clear();
        warn('CUSTOM_TEMPLATE_INDEX_READ_UNAVAILABLE');
      }
      return null;
    }
    // Keep the existing malformed-JSON recovery behavior distinct from I/O.
    try { return JSON.parse(contents); } catch (_) { return null; }
  }
  function writeIndex() {
    fs.mkdirSync(rootDir, { recursive: true });
    atomicWriteRaw(indexFile, `${JSON.stringify(index, null, 2)}\n`);
  }

  function packageDir(id, rev) {
    if (!schema.isCustomTemplateId(id) || !/^[a-f0-9]{16}$/.test(rev)) return null;
    return path.join(packagesDir, id, rev);
  }

  function compatibilityOf(manifest) {
    const api = schema.apiCompatibility(manifest.apiVersion);
    if (api !== 'ok') return api;
    if (manifest.minAppVersion && compareVersions(appVersion, manifest.minAppVersion) < 0) return 'needs-app-update';
    return 'ok';
  }

  function blockIncompatibleReplacement(manifest, compatibility) {
    if (status.get(manifest.id) !== 'ok' || compatibility === 'ok') return null;
    const code = compatibility === 'needs-app-update' ? 'REPLACEMENT_NEEDS_APP_UPDATE' : 'REPLACEMENT_NEEDS_TEMPLATE_UPDATE';
    warn(`保留現有客製模板：${code}`);
    return { ok: false, code };
  }

  // 啟動時（以及信任清單可能改變後）重新驗證每個已安裝模板：簽章仍受信任、檔案雜湊都對得上。
  function verifyInstalled(entry) {
    const dir = packageDir(entry.id, entry.rev);
    if (!dir) return 'damaged';
    try {
      const sigBuf = fs.readFileSync(path.join(dir, pkg.SIGNATURE_FILE));
      const files = new Map();
      for (const name of Object.keys(entry.files || {})) {
        const clean = pkg.cleanPackagePath(name);
        if (!clean) return 'damaged';
        files.set(clean, fs.readFileSync(path.join(dir, ...clean.split('/'))));
      }
      const sig = pkg.verifySignature(sigBuf, files, getKeys());
      if (!sig.ok) return sig.code === 'SIGNATURE_KEY_UNTRUSTED' ? 'untrusted' : 'damaged';
      const checked = pkg.validateFiles(files);
      if (!checked.ok) return 'damaged';
      return compatibilityOf(checked.manifest);
    } catch (_) {
      return 'damaged';
    }
  }

  function isLoadable(id) {
    if (devTemplate && devTemplate.manifest && devTemplate.manifest.id === id && !devTemplate.error) {
      return compatibilityOf(devTemplate.manifest) === 'ok';
    }
    return !!index.templates[id] && status.get(id) === 'ok';
  }

  function activeManifest(id) {
    if (devTemplate && devTemplate.manifest && devTemplate.manifest.id === id && !devTemplate.error) return devTemplate.manifest;
    const entry = index.templates[id];
    return entry ? entry.manifest : null;
  }

  // 「可以被選成目前模板」的 id 註冊進共用的 LyricTemplateDefaults（伺服器的設定驗證白名單
  // 也是同一個陣列），其餘的拿掉。
  function syncRegistrations() {
    const wanted = new Set();
    for (const id of Object.keys(index.templates)) if (isLoadable(id)) wanted.add(id);
    if (devTemplate && devTemplate.manifest && isLoadable(devTemplate.manifest.id)) wanted.add(devTemplate.manifest.id);
    for (const id of defaults.TEMPLATE_IDS.slice()) {
      if (defaults.isCustomTemplate(id) && !wanted.has(id)) defaults.unregisterCustomTemplate(id);
    }
    for (const id of wanted) {
      const manifest = activeManifest(id);
      defaults.registerCustomTemplate(id, schema.templateOverrides(manifest), { positionable: manifest.inherits.includes('position') });
    }
  }

  function init() {
    const raw = readInstalledIndex();
    index = { version: INDEX_VERSION, templates: {} };
    if (raw && raw.version === INDEX_VERSION && raw.templates && typeof raw.templates === 'object') {
      for (const [id, entry] of Object.entries(raw.templates)) {
        if (!schema.isCustomTemplateId(id) || !entry || entry.id !== id || typeof entry.rev !== 'string') continue;
        index.templates[id] = entry;
      }
    }
    status.clear();
    for (const entry of Object.values(index.templates)) status.set(entry.id, verifyInstalled(entry));
    const savedDev = readJson(devFile, null);
    dev = savedDev && typeof savedDev === 'object'
      ? { enabled: savedDev.enabled === true, folder: typeof savedDev.folder === 'string' ? savedDev.folder : '' }
      : { enabled: false, folder: '' };
    if (dev.enabled && dev.folder) loadDevFolder();
    syncRegistrations();
    return listInstalled();
  }

  function prunePending() {
    const t = now();
    for (const [token, item] of pending) if (item.expires < t) pending.delete(token);
    while (pending.size > MAX_PENDING) pending.delete(pending.keys().next().value);
  }

  function summary(manifest) {
    return {
      id: manifest.id,
      version: manifest.version,
      apiVersion: manifest.apiVersion,
      name: manifest.name,
      description: manifest.description || null,
      author: manifest.author,
      madeFor: manifest.madeFor || null,
      inherits: manifest.inherits.slice(),
      supports: { romaji: false, xieyin: false, translation: false, wordTiming: false, ...(manifest.supports || {}) },
      options: manifest.options || [],
      defaults: manifest.defaults || {},
    };
  }

  /** 第一步：驗證上傳的檔案，先不安裝；回傳確認框要的資訊與一次性 token。 */
  function inspect(buffer) {
    const result = pkg.readPackage(buffer, { trustedKeys: getKeys() });
    if (!result.ok) return result;
    if (indexReadUnavailable) return { ok: false, code: 'INDEX_READ_UNAVAILABLE' };
    const { manifest } = result;
    if (defaults.BUILTIN_TEMPLATE_IDS.includes(manifest.id)) return { ok: false, code: 'ID_CONFLICT_BUILTIN', params: { id: manifest.id } };
    const existing = index.templates[manifest.id];
    if (!existing && Object.keys(index.templates).length >= MAX_INSTALLED) return { ok: false, code: 'TOO_MANY_INSTALLED', params: { max: MAX_INSTALLED } };
    const compatibility = compatibilityOf(manifest);
    const blocked = blockIncompatibleReplacement(manifest, compatibility);
    if (blocked) return blocked;
    prunePending();
    const token = crypto.randomBytes(16).toString('hex');
    pending.set(token, { result, installedRev: existing?.rev, expires: now() + PENDING_TTL_MS });
    prunePending();
    const preview = result.files.get(manifest.preview);
    return {
      ok: true,
      token,
      template: {
        ...summary(manifest),
        compatibility,
        testKey: result.testOnly,
        previewDataUrl: `data:${pkg.mimeFor(manifest.preview)};base64,${preview.toString('base64')}`,
        installed: existing ? { version: existing.version } : null,
        isUpdate: !!existing && compareVersions(manifest.version, existing.version) > 0,
        isDowngrade: !!existing && compareVersions(manifest.version, existing.version) < 0,
        isSame: !!existing && (existing.packageRevision || existing.rev) === result.packageHash.slice(0, 16)
          && !['damaged', 'untrusted'].includes(verifyInstalled(existing)),
      },
    };
  }

  function writeFiles(dir, files, signatureBuf) {
    fs.mkdirSync(dir, { recursive: true });
    const root = path.resolve(dir);
    for (const [name, buf] of files) {
      const target = path.resolve(root, ...name.split('/'));
      if (!target.startsWith(root + path.sep)) throw new Error('path escapes package dir');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf, { flag: 'wx' });
    }
    fs.writeFileSync(path.join(root, pkg.SIGNATURE_FILE), signatureBuf, { flag: 'wx' });
  }

  function removeOtherRevisions(id, keepRev) {
    const base = path.join(packagesDir, id);
    let names = [];
    try { names = fs.readdirSync(base); } catch (_) { return; }
    for (const name of names) {
      if (name === keepRev) continue;
      safeRemove(path.join(base, name));
    }
  }

  /** 第二步：使用者在確認框按下安裝。同 id 再安裝＝更新（使用者設定保留在歌詞設定裡，不受影響）。 */
  function install(token) {
    if (indexReadUnavailable) return { ok: false, code: 'INDEX_READ_UNAVAILABLE' };
    prunePending();
    const item = typeof token === 'string' ? pending.get(token) : null;
    if (!item) return { ok: false, code: 'INSTALL_TOKEN_EXPIRED' };
    pending.delete(token);
    const { manifest, files, signatureBuf, keyId, testOnly, packageHash } = item.result;
    // 另一個視窗可能在檢查上傳後、送出確認前安裝了可用版本。
    const blocked = blockIncompatibleReplacement(manifest, compatibilityOf(manifest));
    if (blocked) return blocked;
    const id = manifest.id;
    const packageRevision = packageHash.slice(0, 16);
    const previous = index.templates[id] || null;
    // 確認框只適用於檢查當下的安裝狀態，避免把更新變成降版或裝回已移除的模板。
    if (previous?.rev !== item.installedRev) return { ok: false, code: 'INSTALL_TARGET_CHANGED' };
    let rev = (previous?.packageRevision || previous?.rev) === packageRevision ? previous.rev : packageRevision;
    let finalDir = packageDir(id, rev);
    let createdDir = null;
    let installedStatus;
    try {
      const entry = {
        id,
        rev,
        version: manifest.version,
        keyId,
        testOnly: !!testOnly,
        installedAt: previous ? previous.installedAt : new Date(now()).toISOString(),
        updatedAt: new Date(now()).toISOString(),
        files: Object.fromEntries([...files].map(([name, buf]) => [name, pkg.sha256(buf)])),
        manifest,
      };
      if (fs.existsSync(finalDir)) {
        installedStatus = verifyInstalled(entry);
        if (installedStatus === 'damaged') {
          // 新路徑避免沿用已損毀的檔案或瀏覽器資源；索引成功後才清舊目錄。
          do {
            rev = crypto.randomBytes(8).toString('hex');
            finalDir = packageDir(id, rev);
          } while (fs.existsSync(finalDir) || rev === previous?.rev || rev === packageRevision);
          entry.rev = rev;
          installedStatus = undefined;
        }
      }
      if (rev !== packageRevision) entry.packageRevision = packageRevision;
      if (!installedStatus) {
        const staging = path.join(packagesDir, id, `.staging-${crypto.randomBytes(6).toString('hex')}`);
        try {
          writeFiles(staging, files, signatureBuf);
          fs.renameSync(staging, finalDir);
          createdDir = finalDir;
        } finally {
          safeRemove(staging);
        }
        installedStatus = verifyInstalled(entry);
        if (installedStatus === 'damaged') throw new Error('installed template failed verification');
      }
      index.templates[id] = entry;
      writeIndex();
    } catch (e) {
      warn(`安裝客製模板失敗 ${id}`, e);
      if (previous) index.templates[id] = previous; else delete index.templates[id];
      if (createdDir && previous?.rev !== rev) safeRemove(createdDir);
      return { ok: false, code: 'INSTALL_WRITE_FAILED' };
    }
    removeOtherRevisions(id, rev);
    status.set(id, installedStatus);
    syncRegistrations();
    emit();
    return { ok: true, id, version: manifest.version, updated: !!previous, previousVersion: previous ? previous.version : null };
  }

  function remove(id) {
    if (indexReadUnavailable) return { ok: false, code: 'INDEX_READ_UNAVAILABLE' };
    if (!index.templates[id]) return { ok: false, code: 'NOT_INSTALLED' };
    delete index.templates[id];
    status.delete(id);
    try { writeIndex(); } catch (e) { warn('寫入客製模板索引失敗', e); return { ok: false, code: 'INSTALL_WRITE_FAILED' }; }
    safeRemove(path.join(packagesDir, id));
    syncRegistrations();
    emit();
    return { ok: true, id };
  }

  // ─── 開發者模式（未簽章的本機資料夾，給作者即時預覽）───
  function loadDevFolder() {
    devRevCounter += 1;
    const result = pkg.readFolder(dev.folder);
    if (!result.ok) {
      devTemplate = { manifest: null, root: null, rev: null, error: { code: result.code, params: result.params } };
      return devTemplate;
    }
    if (defaults.BUILTIN_TEMPLATE_IDS.includes(result.manifest.id)) {
      devTemplate = { manifest: null, root: null, rev: null, error: { code: 'ID_CONFLICT_BUILTIN', params: { id: result.manifest.id } } };
      return devTemplate;
    }
    const rev = `dev${String(devRevCounter).padStart(4, '0')}${crypto.randomBytes(5).toString('hex')}`.slice(0, 16);
    // Serve the exact vector/clip bytes accepted at reload, even while the editor is saving a new version.
    const media = new Map([...result.files].filter(([name]) => /\.(?:svg|webm)$/i.test(name)));
    devTemplate = { manifest: result.manifest, root: result.root, rev, media, error: null };
    return devTemplate;
  }

  function getDevState() {
    return {
      enabled: dev.enabled,
      folder: dev.folder,
      template: devTemplate && devTemplate.manifest ? { id: devTemplate.manifest.id, version: devTemplate.manifest.version } : null,
      error: devTemplate && devTemplate.error ? devTemplate.error : null,
    };
  }

  function setDevMode({ enabled, folder } = {}) {
    const next = {
      enabled: enabled === true,
      folder: typeof folder === 'string' ? folder.trim().slice(0, 1000) : dev.folder,
    };
    if (next.folder && !path.isAbsolute(next.folder)) return { ok: false, code: 'DEV_FOLDER_NOT_ABSOLUTE' };
    dev = next;
    fs.mkdirSync(rootDir, { recursive: true });
    atomicWriteRaw(devFile, `${JSON.stringify(dev, null, 2)}\n`);
    devTemplate = null;
    if (dev.enabled && dev.folder) loadDevFolder();
    syncRegistrations();
    emit();
    return { ok: true, dev: getDevState() };
  }

  function reloadDev() {
    if (!dev.enabled || !dev.folder) return { ok: false, code: 'DEV_DISABLED' };
    loadDevFolder();
    syncRegistrations();
    emit();
    return { ok: true, dev: getDevState() };
  }

  // ─── 給面板與歌詞頁的資料 ───
  function listInstalled() {
    const out = [];
    for (const entry of Object.values(index.templates)) {
      const shadowedByDev = !!(devTemplate && devTemplate.manifest && devTemplate.manifest.id === entry.id && !devTemplate.error);
      out.push({
        ...summary(entry.manifest),
        rev: entry.rev,
        status: status.get(entry.id) || 'damaged',
        loadable: isLoadable(entry.id),
        dev: false,
        shadowedByDev,
        testKey: !!entry.testOnly,
        installedAt: entry.installedAt,
        updatedAt: entry.updatedAt,
        previewUrl: `/custom-templates/${entry.id}/${entry.rev}/files/${entry.manifest.preview}`,
      });
    }
    if (devTemplate && devTemplate.manifest) {
      const m = devTemplate.manifest;
      out.push({
        ...summary(m),
        rev: devTemplate.rev,
        status: compatibilityOf(m),
        loadable: isLoadable(m.id),
        dev: true,
        testKey: false,
        previewUrl: `/custom-templates/${m.id}/${devTemplate.rev}/files/${m.preview}`,
      });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }

  /** 歌詞頁（OBS／預覽）要載入的模板：只有可以載入的；開發中的同 id 版本優先。 */
  function runtimeList() {
    return listInstalled()
      .filter((t) => t.loadable && !t.shadowedByDev)
      .map((t) => {
        const m = activeManifest(t.id);
        const base = `/custom-templates/${t.id}/${t.rev}/files/`;
        return {
          id: t.id,
          rev: t.rev,
          apiVersion: m.apiVersion,
          name: m.name,
          inherits: m.inherits.slice(),
          supports: summary(m).supports,
          options: m.options || [],
          main: base + m.main,
          style: m.style ? base + m.style : null,
          assetBase: base,
          dev: !!t.dev,
        };
      });
  }

  /**
   * 提供一個模板檔案。每次都重新比對安裝時記下的 SHA-256；對不上就拒絕並標成已損毀。
   * 回傳 { buffer, mime } 或 null。
   */
  function readFile(id, rev, relPath) {
    const clean = pkg.cleanPackagePath(relPath);
    if (!clean || clean === pkg.SIGNATURE_FILE) return null;
    const mime = pkg.mimeFor(clean);
    if (!mime) return null;
    if (devTemplate && devTemplate.manifest && devTemplate.manifest.id === id && devTemplate.rev === rev && dev.enabled) {
      if (!pkg.fileRule(clean)) return null;
      if (/\.(?:svg|webm)$/i.test(clean)) {
        const buffer = devTemplate.media.get(clean);
        return buffer ? { buffer, mime } : null;
      }
      const target = path.resolve(devTemplate.root, ...clean.split('/'));
      if (!target.startsWith(path.resolve(devTemplate.root) + path.sep)) return null;
      try {
        if (fs.lstatSync(target).isSymbolicLink()) return null;
        return { buffer: fs.readFileSync(target), mime };
      } catch (_) { return null; }
    }
    const entry = index.templates[id];
    if (!entry || entry.rev !== rev || status.get(id) !== 'ok') return null;
    const expected = entry.files[clean];
    if (!expected) return null;
    const dir = packageDir(id, rev);
    try {
      const target = path.resolve(dir, ...clean.split('/'));
      if (!target.startsWith(path.resolve(dir) + path.sep)) return null;
      if (fs.lstatSync(target).isSymbolicLink()) throw new Error('symlink');
      const buffer = fs.readFileSync(target);
      if (pkg.sha256(buffer) !== expected) throw new Error('hash mismatch');
      return { buffer, mime };
    } catch (e) {
      warn(`客製模板檔案檢查失敗，已停用 ${id}/${clean}`, e);
      status.set(id, 'damaged');
      syncRegistrations();
      emit();
      return null;
    }
  }

  function previewFile(id) {
    const entry = index.templates[id];
    if (!entry) return null;
    return readFile(id, entry.rev, entry.manifest.preview);
  }

  // ─── 歌詞設定：依模板宣告驗證「模板自己的設定」───
  function sanitizeOptionsFor(id, values) {
    const manifest = isLoadable(id) ? activeManifest(id) : null;
    return manifest ? schema.sanitizeOptions(manifest.options || [], values) : undefined;
  }

  /** 在 lyric-settings:update 合併前呼叫：清理 customOptions 與各模板快照裡的 customOptions。 */
  function sanitizeLyricSettings(settings, currentTemplate) {
    if (!settings || typeof settings !== 'object') return settings;
    const tpl = typeof settings.template === 'string' ? settings.template : currentTemplate;
    if (settings.customOptions !== undefined) {
      const clean = defaults.isCustomTemplate(tpl) ? sanitizeOptionsFor(tpl, settings.customOptions) : undefined;
      if (clean) settings.customOptions = clean; else delete settings.customOptions;
    }
    const snapshots = settings.lyricTemplateSettings;
    if (snapshots && typeof snapshots === 'object') {
      for (const [id, snap] of Object.entries(snapshots)) {
        if (!snap || typeof snap !== 'object') continue;
        if (defaults.isCustomTemplate(id)) {
          const clean = sanitizeOptionsFor(id, snap.customOptions);
          if (clean) snap.customOptions = clean; else delete snap.customOptions;
        } else {
          delete snap.customOptions;
        }
      }
    }
    return settings;
  }

  /** 合併後呼叫：目前模板不是客製模板就不留 customOptions；是的話補齊預設。 */
  function finalizeLyricSettings(lyricSettings) {
    if (!lyricSettings || typeof lyricSettings !== 'object') return lyricSettings;
    if (defaults.isCustomTemplate(lyricSettings.template)) {
      lyricSettings.customOptions = sanitizeOptionsFor(lyricSettings.template, lyricSettings.customOptions) || {};
    } else {
      delete lyricSettings.customOptions;
    }
    return lyricSettings;
  }

  return {
    init,
    inspect,
    install,
    remove,
    listInstalled,
    indexReadUnavailable: () => indexReadUnavailable,
    runtimeList,
    readFile,
    previewFile,
    isLoadable,
    statusOf: (id) => status.get(id) || null,
    getDevState,
    setDevMode,
    reloadDev,
    sanitizeLyricSettings,
    finalizeLyricSettings,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    rootDir,
  };
}

// ─── 程式內共用的那一份（server/index.js 與 handlers/lyrics.js 用）───
let shared = null;
function getCustomTemplateStore() {
  if (!shared) {
    const { dataDir } = require('../utils/app-paths');
    const { trustedKeys } = require('./custom-template-trust');
    const { APP_VERSION } = require('../utils/app-version');
    const { createLogger } = require('../utils/logger');
    shared = createCustomTemplateStore({
      rootDir: path.join(dataDir, 'custom-templates'),
      trustedKeys: () => trustedKeys(),
      appVersion: APP_VERSION,
      log: createLogger('CustomTemplates'),
    });
    shared.init();
  }
  return shared;
}

module.exports = { createCustomTemplateStore, getCustomTemplateStore };
