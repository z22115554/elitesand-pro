// SPDX-License-Identifier: MPL-2.0
'use strict';

// 人聲設定檔的儲存：使用者資料夾底下的專屬目錄（位置可設定）。
//
//   <dir>/profiles/<id>.json            每個使用者 Profile 一個檔（人看得懂的 JSON）
//   <dir>/history/<id>/<時間>.json       每次修改前的版本（每個 Profile 最多保留 historyLimit 份；刪除時也留一份）
//   <dir>/last-good.json                 最後一次「套用成功並通過健康檢查」的 Profile 完整內容
//   <dir>/state.json                     目前使用中的 Profile 與最後良好的 id
//   <dir>/automation.json                自動切換的設定（每首歌的 Profile、規則開關；由 automation.js 使用）
// 出廠 Profile（講話、唱歌、唱歌重殘響）來自 dsp/presets/*.json，只讀：不能修改、改名、刪除，
// 但可以複製成使用者 Profile 後修改。「還原出廠設定」= 目前使用中改回出廠的講話，並可選擇刪除使用者 Profile
// （刪除的仍留在 history，可以還原）。
// 寫檔一律原子化：寫到同目錄的暫存檔 → fsync → rename 蓋過去（Windows 與 POSIX 都是原子取代）。
// 讀到壞檔時不會丟例外讓呼叫端當掉：該檔改名成 .corrupt-<時間> 保留，並回報；能從歷史版本還原就還原。

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const {
  ProfileError, normalizeProfile, parseProfileText, serializeProfile, validateName, ID_RE,
} = require('./profile-schema');

const FACTORY = [
  { id: 'factory-speech', file: 'speech.json' },
  { id: 'factory-singing', file: 'singing.json' },
  { id: 'factory-singing-heavy-reverb', file: 'singing_heavy_reverb.json' },
];

function defaultProfileDir() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Elitesand Pro', 'vocal-profiles');
  }
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Elitesand Pro', 'vocal-profiles');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'elitesand-pro', 'vocal-profiles');
}

function atomicWriteFileSync(file, text) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
    throw err;
  }
  if (process.platform !== 'win32') {
    try {
      const dfd = fs.openSync(dir, 'r');
      try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); }
    } catch (_) { /* 有些檔案系統不支援目錄 fsync */ }
  }
}

function stamp(d = new Date()) {
  return d.toISOString().replace(/[:.]/g, '-');
}

function newId() {
  return `p-${crypto.randomBytes(6).toString('hex')}`;
}

class ProfileStore {
  /**
   * @param {object} [opts]
   * @param {string} [opts.dir] 儲存目錄（預設在使用者資料夾底下，見 defaultProfileDir）
   * @param {string} [opts.factoryDir] 出廠預設組目錄（預設 native/audio-engine/dsp/presets）
   * @param {number} [opts.historyLimit=20]
   * @param {() => Date} [opts.now]
   */
  constructor(opts = {}) {
    this.dir = path.resolve(opts.dir || defaultProfileDir());
    this.factoryDir = opts.factoryDir || path.join(__dirname, '..', '..', 'dsp', 'presets');
    this.historyLimit = Math.max(1, opts.historyLimit || 20);
    this.now = opts.now || (() => new Date());
    this.problems = [];  // 讀檔時發現的問題（壞檔、被隔離的檔案）
    this.factory = new Map();
    for (const f of FACTORY) {
      const text = fs.readFileSync(path.join(this.factoryDir, f.file), 'utf8');
      const { profile } = parseProfileText(text);
      profile.id = f.id;
      profile.createdAt = profile.updatedAt = '2026-11-27T00:00:00.000Z';
      this.factory.set(f.id, Object.freeze({ ...profile, readOnly: true }));
    }
    fs.mkdirSync(path.join(this.dir, 'profiles'), { recursive: true });
    fs.mkdirSync(path.join(this.dir, 'history'), { recursive: true });
  }

  // ---------- 讀 ----------
  profilePath(id) { return path.join(this.dir, 'profiles', `${id}.json`); }
  historyDir(id) { return path.join(this.dir, 'history', id); }

  isFactory(id) { return this.factory.has(id); }

  _quarantine(file, reason) {
    const dest = `${file}.corrupt-${stamp(this.now())}`;
    try { fs.renameSync(file, dest); } catch (_) { /* ignore */ }
    this.problems.push({ file, movedTo: dest, reason });
    return dest;
  }

  _readUser(id) {
    const file = this.profilePath(id);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
    try {
      const { profile } = parseProfileText(text, { requireId: true });
      if (profile.id !== id) throw new ProfileError('bad_value', `檔名 ${id} 與內容的 id ${profile.id} 不符`);
      return profile;
    } catch (err) {
      this._quarantine(file, err.message);
      // 嘗試從最新的歷史版本還原
      const h = this.history(id);
      for (const entry of h) {
        try {
          const p = this.readHistory(id, entry.version);
          atomicWriteFileSync(file, serializeProfile(p));
          this.problems.push({ file, restoredFrom: entry.version });
          return p;
        } catch (_) { /* 繼續試下一份 */ }
      }
      return null;
    }
  }

  /** 所有 Profile（出廠在前）：[{ id, name, description, readOnly, updatedAt }] */
  list() {
    const out = [];
    for (const p of this.factory.values()) out.push({ id: p.id, name: p.name, description: p.description, readOnly: true, updatedAt: p.updatedAt });
    let files = [];
    try { files = fs.readdirSync(path.join(this.dir, 'profiles')); } catch (_) { files = []; }
    const users = [];
    for (const f of files) {
      if (!f.endsWith('.json') || f.startsWith('.')) continue;
      const id = f.slice(0, -5);
      if (!ID_RE.test(id) || this.factory.has(id)) continue;
      const p = this._readUser(id);
      if (p) users.push({ id: p.id, name: p.name, description: p.description, readOnly: false, updatedAt: p.updatedAt });
    }
    users.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    return out.concat(users);
  }

  /** 取得完整 Profile（複本）。找不到時丟 not_found。 */
  get(id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new ProfileError('not_found', `沒有這個設定檔：${id}`);
    const f = this.factory.get(id);
    if (f) return JSON.parse(JSON.stringify({ ...f, readOnly: true }));
    const p = this._readUser(id);
    if (!p) throw new ProfileError('not_found', `沒有這個設定檔：${id}`);
    return { ...p, readOnly: false };
  }

  // ---------- 寫 ----------
  _nameTaken(name, exceptId) {
    return this.list().some((p) => p.name === name && p.id !== exceptId);
  }

  _uniqueName(base) {
    let name = base;
    for (let i = 2; this._nameTaken(name); i += 1) name = `${base}（${i}）`;
    return name;
  }

  _writeUser(profile, { keepHistory = true } = {}) {
    const file = this.profilePath(profile.id);
    if (keepHistory && fs.existsSync(file)) {
      const hd = this.historyDir(profile.id);
      fs.mkdirSync(hd, { recursive: true });
      try {
        const old = fs.readFileSync(file, 'utf8');
        atomicWriteFileSync(path.join(hd, `${stamp(this.now())}-${crypto.randomBytes(2).toString('hex')}.json`), old);
      } catch (_) { /* 舊檔讀不到就不留歷史 */ }
      this._trimHistory(profile.id);
    }
    atomicWriteFileSync(file, serializeProfile(profile));
  }

  _trimHistory(id) {
    const h = this.history(id);
    for (const e of h.slice(this.historyLimit)) {
      try { fs.unlinkSync(path.join(this.historyDir(id), e.version)); } catch (_) { /* ignore */ }
    }
  }

  _requireWritable(id) {
    if (this.factory.has(id)) throw new ProfileError('builtin_readonly', '出廠設定檔不能修改、改名或刪除；請先複製一份');
  }

  /** 新增（內容來自 template：一個 Profile 或出廠 id）。回傳新 Profile。 */
  create({ name, from = 'factory-speech', description } = {}) {
    let base;
    if (typeof from === 'string') {
      base = this.get(from);
    } else {
      const f = { ...from };
      delete f.readOnly;
      base = normalizeProfile(f).profile;
    }
    const t = this.now().toISOString();
    const n = name ? validateName(name) : this._uniqueName(`${base.name} 的複本`);
    if (this._nameTaken(n)) throw new ProfileError('name_taken', `已經有叫「${n}」的設定檔`);
    const src = { ...base, id: newId(), name: n, description: description !== undefined ? description : base.description, createdAt: t, updatedAt: t };
    delete src.readOnly;
    delete src.exportedAt;
    const profile = normalizeProfile(src).profile;
    this._writeUser(profile, { keepHistory: false });
    return { ...profile, readOnly: false };
  }

  duplicate(id, name) {
    const src = this.get(id);
    return this.create({ name: name || this._uniqueName(`${src.name} 的複本`), from: src });
  }

  rename(id, name) {
    this._requireWritable(id);
    const p = this.get(id);
    const n = validateName(name);
    if (this._nameTaken(n, id)) throw new ProfileError('name_taken', `已經有叫「${n}」的設定檔`);
    p.name = n;
    p.updatedAt = this.now().toISOString();
    delete p.readOnly;
    this._writeUser(p);
    return { ...p, readOnly: false };
  }

  /** 以新內容取代（保留 id、name 可一起改）；舊版存進歷史。回傳 { profile, warnings }。 */
  update(id, content) {
    this._requireWritable(id);
    const old = this.get(id);
    const merged = { ...old, ...content, id, createdAt: old.createdAt, updatedAt: this.now().toISOString() };
    delete merged.readOnly;
    const { profile, warnings } = normalizeProfile(merged, { requireId: true });
    if (this._nameTaken(profile.name, id)) throw new ProfileError('name_taken', `已經有叫「${profile.name}」的設定檔`);
    this._writeUser(profile);
    return { profile: { ...profile, readOnly: false }, warnings };
  }

  remove(id) {
    this._requireWritable(id);
    const p = this.get(id);  // 確認存在
    const file = this.profilePath(id);
    const hd = this.historyDir(id);
    fs.mkdirSync(hd, { recursive: true });
    atomicWriteFileSync(path.join(hd, `${stamp(this.now())}-deleted.json`), serializeProfile(p));
    fs.unlinkSync(file);
    const st = this.readState();
    if (st.active === id) this.writeState({ ...st, active: 'factory-speech' });
    return { id, keptInHistory: true };
  }

  // ---------- 歷史 ----------
  /** 新的在前：[{ version, savedAt, deleted }] */
  history(id) {
    let files = [];
    try { files = fs.readdirSync(this.historyDir(id)); } catch (_) { return []; }
    return files.filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort().reverse()
      .map((f) => ({ version: f, savedAt: f.slice(0, 24), deleted: f.includes('-deleted') }));
  }

  readHistory(id, version) {
    if (typeof version !== 'string' || !/^[0-9TZ-]+(-[0-9a-f]{4}|-deleted)?\.json$/.test(version)) {
      throw new ProfileError('not_found', '沒有這個歷史版本');
    }
    const text = fs.readFileSync(path.join(this.historyDir(id), version), 'utf8');
    return parseProfileText(text, { requireId: true }).profile;
  }

  /** 還原到某個歷史版本（被刪除的 Profile 也可以還原）。 */
  restore(id, version) {
    if (this.factory.has(id)) throw new ProfileError('builtin_readonly', '出廠設定檔沒有歷史版本');
    const p = this.readHistory(id, version);
    p.updatedAt = this.now().toISOString();
    if (this._nameTaken(p.name, id)) p.name = this._uniqueName(p.name);
    this._writeUser(p, { keepHistory: fs.existsSync(this.profilePath(id)) });
    return { ...p, readOnly: false };
  }

  /** 已刪除、還能還原的 Profile */
  deleted() {
    let ids = [];
    try { ids = fs.readdirSync(path.join(this.dir, 'history')); } catch (_) { return []; }
    return ids.filter((id) => ID_RE.test(id) && !fs.existsSync(this.profilePath(id)))
      .map((id) => ({ id, versions: this.history(id) })).filter((x) => x.versions.length > 0);
  }

  // ---------- 匯出／匯入 ----------
  exportText(id) {
    const p = this.get(id);
    delete p.readOnly;
    return serializeProfile({ ...p, exportedAt: this.now().toISOString() });
  }

  exportToFile(id, file) {
    atomicWriteFileSync(path.resolve(file), this.exportText(id));
    return path.resolve(file);
  }

  /** 匯入：完整驗證；永遠建立新的使用者 Profile（不覆蓋任何既有的，包括出廠）。 */
  importText(text, { name } = {}) {
    const { profile, warnings, migratedFrom } = parseProfileText(text);
    const t = this.now().toISOString();
    const n = name ? validateName(name) : this._uniqueName(profile.name);
    if (this._nameTaken(n)) throw new ProfileError('name_taken', `已經有叫「${n}」的設定檔`);
    const p = { ...profile, id: newId(), name: n, createdAt: profile.createdAt || t, updatedAt: t };
    delete p.exportedAt;
    this._writeUser(p, { keepHistory: false });
    return { profile: { ...p, readOnly: false }, warnings, migratedFrom };
  }

  importFromFile(file, opts) {
    const st = fs.statSync(file);
    if (st.size > 256 * 1024) throw new ProfileError('too_large', '檔案超過 256 KiB');
    return this.importText(fs.readFileSync(file, 'utf8'), opts);
  }

  // ---------- 狀態、最後良好 ----------
  readState() {
    const file = path.join(this.dir, 'state.json');
    try {
      const s = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (s && typeof s === 'object' && !Array.isArray(s)) {
        return {
          active: typeof s.active === 'string' && ID_RE.test(s.active) ? s.active : 'factory-speech',
          lastGood: typeof s.lastGood === 'string' && ID_RE.test(s.lastGood) ? s.lastGood : null,
          lastGoodAt: typeof s.lastGoodAt === 'string' ? s.lastGoodAt : null,
        };
      }
    } catch (err) {
      if (err.code !== 'ENOENT') this._quarantine(file, err.message);
    }
    return { active: 'factory-speech', lastGood: null, lastGoodAt: null };
  }

  writeState(s) {
    atomicWriteFileSync(path.join(this.dir, 'state.json'), `${JSON.stringify(s, null, 2)}\n`);
  }

  /** 套用成功、健康檢查也通過後呼叫：留一份「最後良好」的完整內容。 */
  markGood(profile) {
    const p = { ...profile };
    delete p.readOnly;
    const t = this.now().toISOString();
    atomicWriteFileSync(path.join(this.dir, 'last-good.json'), serializeProfile(p));
    this.writeState({ active: p.id, lastGood: p.id, lastGoodAt: t });
  }

  /** 最後良好的完整內容（不依賴那個 Profile 檔還在不在）；沒有或壞掉時回傳 null。 */
  lastGood() {
    const file = path.join(this.dir, 'last-good.json');
    try {
      return parseProfileText(fs.readFileSync(file, 'utf8'), { requireId: true }).profile;
    } catch (err) {
      if (err.code !== 'ENOENT') this._quarantine(file, err.message);
      return null;
    }
  }

  /** 還原出廠設定：目前使用中改回出廠講話；deleteUserProfiles = true 時刪除所有使用者 Profile（仍留在歷史）。 */
  resetFactory({ deleteUserProfiles = false } = {}) {
    const removed = [];
    if (deleteUserProfiles) {
      for (const p of this.list()) {
        if (!p.readOnly) {
          this.remove(p.id);
          removed.push(p.id);
        }
      }
    }
    this.writeState({ ...this.readState(), active: 'factory-speech' });
    return { active: 'factory-speech', removed };
  }

  // 自動切換設定（內容由 automation.js 驗證）
  readAutomation() {
    const file = path.join(this.dir, 'automation.json');
    try {
      const text = fs.readFileSync(file, 'utf8');
      if (text.length > 256 * 1024) throw new Error('automation.json 太大');
      return JSON.parse(text);
    } catch (err) {
      if (err.code !== 'ENOENT') this._quarantine(file, err.message);
      return null;
    }
  }

  writeAutomation(cfg) {
    atomicWriteFileSync(path.join(this.dir, 'automation.json'), `${JSON.stringify(cfg, null, 2)}\n`);
  }
}

module.exports = { ProfileStore, defaultProfileDir, atomicWriteFileSync, FACTORY };
