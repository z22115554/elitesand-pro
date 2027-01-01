'use strict';

// 每組個人模板只保存設定，素材以內容定址共用。OBS 事件只讀記憶體中已套用的副本。
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const AdmZip = require('adm-zip');
const { dataDir } = require('../utils/app-paths');
const { atomicWriteRaw } = require('./atomic-store-file');
const { MAX_FILE, mediaId, mediaType, sniffFormat } = require('./alert-media');
const schema = require('../../public/js/alert-design');
const rules = require('../../public/js/alert-rules');

const publication = require('../../public/js/alert-publication');
const EVENTS = schema.events;
const MiB = 1024 * 1024;
const MAX_JSON = 4 * MiB;
const MAX_LIBRARY = 16 * MiB; // 列表和儲存回應都含整庫，不能讓 64 份大型模板全留在記憶體
const MAX_MEDIA = 48 * MiB;
const MAX_ARCHIVE = MAX_MEDIA + MAX_JSON + MiB; // 含清單與壓縮標頭
const MAX_ITEMS = 64;
const MAX_ASSETS = 1024;
const MAX_DISK = 512 * MiB;

class DesignError extends Error {
  constructor(code) { super(code); this.code = code; }
}
function check(condition, code = 'INVALID_DESIGN') {
  if (!condition) throw new DesignError(code);
}

function checkedJson(value, limit) {
  const json = JSON.stringify(value);
  check(Buffer.byteLength(json) <= limit, 'LIMIT_EXCEEDED');
  return json;
}

// An empty rule set must not grow an existing version-1 library, including
// one that was already saved right at the size limit.
function libraryJson(state) {
  const { rules, ...original } = state;
  return checkedJson(rules.length ? state : original, MAX_LIBRARY);
}

function cleanItem({ id, name, design, revision } = {}) {
  const label = typeof name === 'string' ? name.replace(/[\0-\x1f\x7f]/g, '').trim() : '';
  check(label && label.length <= 80 && EVENTS.includes(design?.event));
  let normalized;
  try { normalized = schema.normalize(design); } catch (_) { throw new DesignError('INVALID_DESIGN'); }
  const item = { id, name: label, design: normalized };
  if (revision != null) {
    check(typeof revision === 'string' && /^[a-f0-9-]{36}$/.test(revision));
    item.revision = revision;
  }
  checkedJson(item, MAX_JSON);
  return item;
}

function assetList(design) {
  const refs = [...new Set(schema.assets(design))];
  check(refs.length <= MAX_ASSETS, 'LIMIT_EXCEEDED');
  check(refs.every(mediaType), 'BAD_ASSET');
  return refs;
}

function identify(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length <= MAX_FILE, 'LIMIT_EXCEEDED');
  const ext = sniffFormat(bytes);
  check(ext, 'BAD_ASSET');
  return mediaId(bytes, ext);
}

function describe(asset, bytes) {
  return { asset, kind: mediaType(asset).split('/')[0], bytes };
}

// 不直接解壓至磁碟。只讀 design.json 和它明列、內容也相符的素材。
function unpack(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length <= MAX_ARCHIVE, 'LIMIT_EXCEEDED');
  try {
    const zip = new AdmZip(bytes);
    const count = zip.getEntryCount();
    check(count > 0 && count <= MAX_ASSETS + 1, 'BAD_PACKAGE');
    let total = 0;
    const files = new Map();
    for (const entry of zip.getEntries()) {
      const name = entry.entryName;
      const manifest = name === 'design.json';
      const h = entry.header;
      check((manifest || mediaType(name)) && !files.has(name) && !entry.isDirectory
        && !(h.flags & 1) && ((h.attr >>> 16) & 0xf000) !== 0xa000, 'BAD_PACKAGE');
      if (!manifest) total += h.size;
      check(h.size > 0 && h.size <= (manifest ? MAX_JSON : MAX_FILE) && total <= MAX_MEDIA, 'LIMIT_EXCEEDED');
      const data = entry.getData();
      check(data.length === h.size && (manifest || identify(data) === name), 'BAD_PACKAGE');
      files.set(name, data);
    }
    const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files.get('design.json')));
    files.delete('design.json');
    check(doc.version === 1, 'BAD_PACKAGE');
    const item = cleanItem({ name: doc.name, design: doc.design });
    const refs = assetList(item.design);
    check(refs.length === files.size && refs.every(ref => files.has(ref)), 'BAD_PACKAGE');
    // 匯入永遠是副本，不帶來源電腦的指派，也不自動執行程式碼。
    if (item.design.code) item.design.code.enabled = false;
    return { item, files };
  } catch (error) {
    if (error instanceof DesignError && error.code === 'LIMIT_EXCEEDED') throw error;
    throw new DesignError('BAD_PACKAGE');
  }
}

function createStore(root) {
  const indexFile = path.join(root, 'designs.json');
  const mediaDir = path.join(root, 'media');
  let library;
  let pendingDesigns = () => [];
  let linkedDesigns = () => [];
  let onLibraryChange = () => {};
  function bindAudience({ linked, changed }) { linkedDesigns = linked; onLibraryChange = changed; }

  // 等待中的演出持有舊版模板快照。刪稿後仍要保留它正在用的素材。
  function setPendingDesigns(getter) { pendingDesigns = getter; }

  function load() {
    if (library) return library;
    let raw;
    try {
      check(fs.statSync(indexFile).size <= MAX_LIBRARY, 'STORE_UNAVAILABLE');
      raw = fs.readFileSync(indexFile, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return (library = { version: 1, items: [], active: {}, rules: [] });
    }
    // 讀取失敗不可拿空索引覆蓋使用者的模板；直播則沿用內建演出。
    try {
      const { version, items, active, published, rules: stored = [] } = JSON.parse(raw);
      check(version === 1 && Array.isArray(items) && items.length <= MAX_ITEMS);
      const records = items.map(cleanItem);
      check(records.every(({ id }) => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)));
      check(new Set(records.map(item => item.id)).size === records.length);
      for (const [event, id] of Object.entries(active)) {
        check(records.some(item => item.id === id && item.design.event === event));
      }
      const restored = { version, items: records, active, rules: rules.normalize(stored, records) };
      publication.validate(restored,published,d => schema.normalize(d),check);
      libraryJson(restored);
      return (library = restored);
    } catch (_) { throw new DesignError('STORE_UNAVAILABLE'); }
  }

  function inventory() {
    let names;
    try { names = fs.readdirSync(mediaDir, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    return names.filter(entry => entry.isFile() && mediaType(entry.name))
      .map(({ name }) => describe(name, fs.statSync(path.join(mediaDir, name)).size));
  }

  function summary() {
    const { items, active, published } = load();
    return { items:items.map(({id, name, design, revision}) => ({ id, name, event:design.event, revision })), active,
      staged:(published || []).map(record => record.id), linked:[...publication.linked(load(),linkedDesigns())] };
  }

  function list() {
    const { items, active } = load();
    const refs = new Set(items.flatMap(item => assetList(item.design)));
    for (const design of new Set([...pendingDesigns(),...(library.published || []).map(row => row.design)])) {
      for (const asset of assetList(design)) refs.add(asset);
    }
    const media = inventory().map(file => ({ ...file, used: refs.has(file.asset) }));
    return { items, active, media, ...publication.status(library,linkedDesigns()), ...(library.rules.length ? { rules: library.rules } : {}) };
  }

  function commit(items, active, files = new Map(), nextRules, live = load().published) {
    // 在匯入的素材寫入磁碟前，先確認包含預設值和指派的完整索引也能重新載入。
    const next = items && { version: 1, items, active, rules: nextRules || rules.prune(load().rules, items) };
    if (next && live?.length) {
      const keep = live.filter(record => items.some(item => item.id === record.id));
      if (keep.length) next.published = keep;
    }
    const json = next && libraryJson(next);
    const created = [];
    try {
      if (files.size) {
        const existing = inventory();
        const sizes = new Map(existing.map(entry => [entry.asset, entry.bytes]));
        for (const [asset, data] of files) sizes.set(asset, data.length);
        check(sizes.size <= MAX_ASSETS && [...sizes.values()].reduce((n, bytes) => n + bytes, 0) <= MAX_DISK, 'LIMIT_EXCEEDED');
        for (const [asset, data] of files) {
          const filename = path.join(mediaDir, asset);
          if (fs.existsSync(filename)) {
            check(verifiedMedia(asset), 'BAD_ASSET');
            continue;
          }
          atomicWriteRaw(filename, data);
          created.push(filename);
        }
      }
      if (next) {
        atomicWriteRaw(indexFile, json);
        library = next;
        try { onLibraryChange(); } catch { /* the committed file is authoritative */ }
      }
    } catch (error) {
      for (const file of created) {
        try { fs.unlinkSync(file); } catch (_) { /* 仍可由素材管理清除 */ }
      }
      throw error;
    }
  }

  function upload(bytes) {
    const asset = identify(bytes);
    commit(null, null, new Map([[asset, bytes]]));
    return describe(asset, bytes.length);
  }

  // 只可讀本機產生的識別碼；不跟隨連結。檔案內容異動時重新驗證。
  const verified = new Map();
  function verifiedMedia(asset) {
    if (!mediaType(asset)) return null;
    const file = path.join(mediaDir, asset);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size || stat.size > MAX_FILE) return null;
    const stamp = [stat.ino, stat.ctimeMs, stat.mtimeMs, stat.size].join('/');
    if (verified.get(asset) !== stamp) {
      const data = fs.readFileSync(file);
      const ext = asset.slice(65);
      if (mediaId(data, ext) !== asset || sniffFormat(data) !== ext) return null;
      verified.set(asset, stamp);
    }
    return { file, size: stat.size, type: mediaType(asset) };
  }

  function ensureMedia(design) {
    let total = 0;
    for (const asset of assetList(design)) {
      const media = verifiedMedia(asset);
      check(media, 'MISSING_ASSET');
      total += media.size;
    }
    check(total <= MAX_MEDIA, 'LIMIT_EXCEEDED');
  }

  function save(body, files) {
    const { items, active } = load();
    const id = body?.id || randomUUID();
    const index = items.findIndex(item => item.id === id);
    if (body?.id) check(index >= 0, 'NOT_FOUND');
    if (index < 0) check(items.length < MAX_ITEMS, 'LIMIT_EXCEEDED');
    const item = cleanItem({ id, name: body?.name, design: body?.design, revision: randomUUID() });
    const live = publication.update(load(),item,body,publication.linked(load(),linkedDesigns()).has(id),check);
    if (!files) ensureMedia(item.design);
    const next = items.slice();
    next[index < 0 ? items.length : index] = item;
    const bindings = { ...active };
    const old = items[index]?.design.event;
    if (old && old !== item.design.event && bindings[old] === id) delete bindings[old];
    if (body.apply === true && !body.publishOnly) bindings[item.design.event] = id;
    commit(next, bindings, files, undefined, live);
    return { item, ...list() };
  }

  function activate({ event, id } = {}) {
    const { items, active } = load();
    check(EVENTS.includes(event) && typeof id === 'string');
    const bindings = { ...active };
    if (id === '') delete bindings[event];
    else {
      const item = items.find(record => record.id === id);
      check(item, 'NOT_FOUND');
      check(item.design.event === event);
      ensureMedia(item.design);
      bindings[event] = id;
    }
    commit(items, bindings, undefined, undefined, (load().published || []).filter(row => row.id !== id));
    return list();
  }

  function remove(id) {
    const { items, active } = load();
    check(!linkedDesigns().includes(id), 'DESIGN_IN_USE');
    const rest = items.filter(item => item.id !== id);
    check(rest.length < items.length, 'NOT_FOUND');
    commit(rest, Object.fromEntries(Object.entries(active).filter(([, value]) => value !== id)));
    return list();
  }

  function updateRules(body) {
    const state = load();
    let next;
    try { next = rules.replace(state.rules, body?.event, body?.rules, state.items); }
    catch (_) { throw new DesignError('INVALID_RULE'); }
    const refs = new Set(next.filter(r => r.enabled && r.event === body.event).flatMap(r => r.targets));
    for (const item of state.items) if (refs.has(item.id)) ensureMedia(item.design);
    commit(state.items, state.active, undefined, next);
    return { rules: next, ...list() };
  }

  function rulesFor(event) {
    try { return load().rules.filter(r => r.event === event); }
    catch (_) { return []; }
  }

  function removeAsset(asset) {
    const info = list().media.find(entry => entry.asset === asset);
    check(info, 'NOT_FOUND');
    check(!info.used, 'ASSET_IN_USE');
    fs.unlinkSync(path.join(mediaDir, asset));
    verified.delete(asset);
    return list();
  }

  // 同一版本的排隊事件共用唯讀快照，更新模板會產生新物件，不改動已排隊的版本。
  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  }

  function playbackDesign({ event, id, draft = false }) {
    if (!id && !EVENTS.includes(event)) return null;
    try {
      const { items, active } = load();
      const key = id || active[event];
      const item = (!draft && library.published?.find(record => record.id === key)) || items.find(record => record.id === key);
      return item ? freeze(item.design) : null;
    } catch (_) { return null; }
  }

  function getDesign(id) { return structuredClone(playbackDesign({ id, draft:true })); }
  function resolveDesign(event) { return structuredClone(playbackDesign({ event })); }

  function importPackage(bytes) {
    const { item, files } = unpack(bytes);
    return save(item, files);
  }

  async function exportPackage(id) {
    const item = load().items.find(record => record.id === id);
    check(item, 'NOT_FOUND');
    ensureMedia(item.design);
    const zip = new AdmZip();
    zip.addFile('design.json', Buffer.from(JSON.stringify({ version: 1, name: item.name, design: item.design })));
    for (const asset of assetList(item.design)) zip.addFile(asset, fs.readFileSync(path.join(mediaDir, asset)));
    return zip.toBufferPromise();
  }

  return { list, summary, bindAudience, getDesign, resolveDesign, playbackDesign, setPendingDesigns, save, activate, remove, updateRules, rulesFor,
    upload, removeAsset, verifiedMedia, importPackage, exportPackage };
}

const store = createStore(path.join(dataDir, 'alert-designs'));
module.exports = { ...store, createStore, DesignError, MAX_ARCHIVE, MAX_FILE, MAX_JSON, MAX_LIBRARY };
