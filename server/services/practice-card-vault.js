'use strict';

// Portable, store-independent snapshot. No paths, DB files, live queues or Twitch credentials.
// The desktop encrypts it before saving. Restoration never overwrites an existing collection.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_META = 32 * 1024 * 1024;
const grace = 60 * 60 * 1000;
const extensions = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const asset = id => typeof id === 'string' && /^[a-f0-9]{64}\.(png|webp|jpg)$/.test(id);
const uuid = id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
const opaque = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const hash = b => createHash('sha256').update(b).digest('hex');
function check(ok, code = 'invalid') {
  if (!ok) throw Object.assign(new Error(code), { vaultError: code });
}
function unique(items, key) {
  check(new Set(items.map(item => item[key])).size === items.length);
}
function references({ records, profiles }) {
  const current = new Set(), history = new Set();
  function add(set, p) {
    if (!p) return;
    check(asset(p.assetId) && (!p.autographId || asset(p.autographId) && p.autographId.endsWith('.png')));
    set.add(p.assetId);
    if (p.autographId) set.add(p.autographId);
  }
  for (const profile of profiles) add(current, profile);
  for (const card of records) {
    add(history, card.portrait);
    for (const e of card.artPool?.entries || []) add(history, e.portrait);
  }
  return { current, history, all: new Set([...current, ...history]) };
}
function createVault({ dir, rules, now, putAsset, assetPath, matchesAsset, validateArtPool, defaults, snapshot, merge }) {
  const folder = path.join(dir, 'portraits');
  function guard() {
    check(fs.lstatSync(dir).isDirectory(), 'unsafe');
    if (fs.existsSync(folder)) check(fs.lstatSync(folder).isDirectory(), 'unsafe');
  }
  function inspect(clean = false) {
    guard();
    const data = snapshot();
    const { current, history, all } = references(data);
    const out = { records: data.records.length, profiles: data.profiles.length, total: 0,
      current: 0, history: 0, unused: 0, recent: 0, cleaned: 0, missing: 0 };
    for (const file of ['collection.db', 'collection.json', 'collection.db-wal']) {
      const full = path.join(dir, file);
      if (fs.existsSync(full)) out.total += fs.lstatSync(full).size;
    }
    for (const id of all) if (!assetPath(id)) out.missing++;
    for (const id of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
      if (!asset(id)) continue;
      const file = assetPath(id);
      if (!file) continue;
      const stat = fs.lstatSync(file);
      const bucket = current.has(id) ? 'current' : history.has(id) ? 'history'
        : now() - stat.mtimeMs < grace ? 'recent' : 'unused';
      if (clean && bucket === 'unused') {
        // Re-check live references on every request. No caller-supplied names.
        check(stat.isFile() && path.dirname(file) === path.resolve(folder), 'unsafe');
        fs.unlinkSync(file);
        out.cleaned += stat.size;
      } else {
        out[bucket] += stat.size;
        out.total += stat.size;
      }
    }
    return out;
  }
  function pack(includeArt) {
    guard();
    const data = snapshot();
    const { all } = references(data);
    const files = [], entries = [];
    let bytes = 4;
    if (includeArt) for (const id of all) {
      const file = assetPath(id);
      check(file, 'missing');
      const size = fs.statSync(file).size;
      check(size <= 15 * 1024 * 1024 && bytes + size <= MAX_BYTES, 'large');
      const blob = fs.readFileSync(file);
      check(blob.length === size && hash(blob) === id.split('.')[0], 'missing');
      files.push(blob);
      entries.push({ id, size });
      bytes += size;
    }
    const meta = Buffer.from(JSON.stringify({ version: 1, includeArt, ...data, entries }));
    check(meta.length <= MAX_META && bytes + meta.length <= MAX_BYTES, 'large');
    const header = Buffer.alloc(4);
    header.writeUInt32LE(meta.length);
    return Buffer.concat([header, meta, ...files]);
  }
  function unpack(buffer, apply = false) {
    guard();
    check(Buffer.isBuffer(buffer) && buffer.length >= 6 && buffer.length <= MAX_BYTES);
    const length = buffer.readUInt32LE(0);
    check(length <= MAX_META && length + 4 <= buffer.length);
    const data = JSON.parse(buffer.toString('utf8', 4, length+4));
    const { version, entries, includeArt, records, profiles, settings } = data;
    check(version === 1 && typeof includeArt === 'boolean' && Array.isArray(entries) &&
      Array.isArray(records) && Array.isArray(profiles) && settings && typeof settings === 'object');
    unique(records, 'eventId');
    unique(records, 'id');
    unique(profiles, 'id');
    unique(entries, 'id');
    for (const p of profiles) check(uuid(p.id) && typeof p.name === 'string' && p.overrides && asset(p.assetId));
    if (settings.profileId) check(profiles.some(p => p.id === settings.profileId));
    const active = settings.artPool;
    if (active) {
      check(opaque(active.id) && Array.isArray(active.removed) && Number.isSafeInteger(active.revision));
      validateArtPool(active, active, profiles);
      for (const entry of active.removed) check(uuid(entry.profileId) && Number.isInteger(entry.limit) && entry.limit >= 0 && entry.limit <= 500);
    }
    for (const c of records) {
      const s = c.spec;
      check(uuid(c.id) && s?.mintId === c.id && typeof c.eventId === 'string' && c.eventId.length > 0 &&
        typeof c.opened === 'boolean' && typeof c.song === 'string' && typeof s.singer === 'string' &&
        c.song === s.song && c.grade === s.grade && Number.isFinite(c.score) && Number.isFinite(Date.parse(c.createdAt)) &&
        Array.isArray(s.stats) && s.stats.length === 3 && s.stats.every(Number.isFinite) &&
        rules.SERIES.some(e => e.id === s.seriesId) && rules.EDITIONS.some(e => e.id === s.editionId) &&
        rules.GRADES.some(e => e.id === c.grade) && s.source === 'practice' && s.sample === false);
      if (c.artPool) {
        check(opaque(c.artPool.id) && Array.isArray(c.artPool.entries) &&
          c.artPool.entries.length >= 1 && c.artPool.entries.length <= 6);
        for (const e of c.artPool.entries) check(opaque(e.slot) && e.portrait?.overrides && asset(e.portrait.assetId));
      }
    }
    const { all } = references(data);
    check(entries.length === (includeArt ? all.size : 0));
    const additions = [];
    let at = length + 4;
    for (const { id, size } of entries) {
      check(all.has(id) && Number.isInteger(size) && size > 0 && size <= 15 * 1024 * 1024 && at + size <= buffer.length);
      const bytes = buffer.subarray(at, at + size);
      check(hash(bytes) === id.split('.')[0]);
      at += size;
      if (!matchesAsset(id, bytes)) additions.push({ id, bytes });
    }
    check(at === buffer.length);
    const here = snapshot();
    const local = references(here);
    const ids = new Set(here.records.map(c => c.id));
    const events = new Set(here.records.map(c => c.eventId));
    const prints = new Set(here.records.filter(c => c.artPool).map(c => c.spec.createdAt + '/' + c.spec.seed));
    const added = records.filter(c => !ids.has(c.id) && !events.has(c.eventId));
    for (const c of added) if (c.artPool) {
      const key = c.spec.createdAt + '/' + c.spec.seed;
      check(!prints.has(key), 'collision');
      prints.add(key);
    }
    const localProfiles = new Set(here.profiles.map(p => p.id));
    const list = here.profiles.concat(profiles.filter(p => !localProfiles.has(p.id)));
    const empty = !here.records.length && !here.profiles.length && !here.settings.artPool;
    const restored = Object.fromEntries(Object.keys(defaults).map(k => [k, settings[k] ?? defaults[k]]));
    for (const k of Object.keys(defaults)) if (k !== 'artPool') check(typeof restored[k] === typeof defaults[k]);
    const next = empty ? restored : { ...here.settings };
    if (!next.artPool && active) next.artPool = active;
    if (next.artPool && next.artPool === active) next.artPool.revision++;
    // A metadata-only copy can also be used where assets already exist.
    const missing = includeArt ? 0 : [...all].filter(id => !assetPath(id)).length;
    if (apply) {
      for (const { id, bytes } of additions) {
        check(putAsset(bytes, extensions[id.split('.')[1]]).assetId === id);
      }
      merge(next, list, added);
    }
    return { added: added.length, skipped: records.length - added.length,
      profiles: list.length - localProfiles.size, assets: additions.length, missing,
      keepPool: !!here.settings.artPool && !!active, existing: local.all.size };
  }
  return { inspect, pack, unpack };
}
module.exports = { createVault, MAX_BYTES };
