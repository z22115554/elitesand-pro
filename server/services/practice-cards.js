'use strict';

// Local-only issuing. The random draw, number and portrait snapshot belong to the
// sealed pack. Opening changes one flag and never runs the reward algorithm again.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { dataDir } = require('../utils/app-paths');
const { atomicWriteRaw } = require('./atomic-store-file');
const rules = require('./practice-cards-data.gen');

const SETTINGS_DEFAULT = Object.freeze({
  enabled: false, singer: '', mode: 'queue', obs: false, profileId: '', holdSeconds: 9,
  depth: 100, pool: 'all', startAt: '', endAt: '',
  obsX: 0, obsY: 0, obsScale: 100,
});
const MAX_PORTRAIT_BYTES = 15 * 1024 * 1024;
const PORTRAIT_TYPES = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' });
const fail = (message, code = 'INVALID') => { throw Object.assign(new Error(message), { code, status: 400 }); };
const text = (s, limit) => typeof s === 'string'
  ? Array.from(s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, limit).join('') : '';
const bounded = (v, min, max, fallback) => Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const count = v => Math.floor(bounded(v, 0, 100000, 0));
const counts = (value, keys) => Object.fromEntries(keys.map(k => [k, count(value?.[k])]));
const crop = (value, base = {}) => ({
  zoom: bounded(value?.zoom, .35, 3, base.zoom ?? 1),
  x: bounded(value?.x, -150, 150, base.x ?? 0),
  y: bounded(value?.y, -250, 250, base.y ?? 0),
});

function when(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail('請確認限定期間的日期。');
  return new Date(value).toISOString();
}

// Node 20 has no built-in SQLite. Keep using a fallback library if it already
// exists; never create a second, empty library on a runtime downgrade or I/O error.
function openStorage(dir, sqlite) {
  const dbFile = path.join(dir, 'collection.db');
  const file = path.join(dir, 'collection.json');
  const hasDB = fs.existsSync(dbFile);
  if (hasDB && !sqlite) fail('開啟這份卡冊需要支援 SQLite 的聲嶼版本。', 'SQLITE_REQUIRED');
  fs.mkdirSync(dir, { recursive: true });
  if (!sqlite || (!hasDB && fs.existsSync(file))) {
    const json = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { v: 1, records: [] };
    if (json.v !== 1 || !Array.isArray(json.records)) fail('卡冊格式不相容。');
    const write = next => {
      atomicWriteRaw(file, JSON.stringify(next));
      Object.assign(json, next);
    };
    return {
      load: () => json,
      saveMeta: meta => write({ ...json, meta }),
      insert: card => write({ ...json, records: [...json.records, card] }),
      reveal: id => write({ ...json, records: json.records.map(c => c.id === id ? { ...c, opened: true } : c) }),
      close() {},
    };
  }
  const db = new sqlite.DatabaseSync(dbFile);
  try {
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS packs (
        id TEXT PRIMARY KEY, eventId TEXT NOT NULL UNIQUE,
        opened INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL
      );`);
    const set = db.prepare('INSERT OR REPLACE INTO settings(id,data) VALUES(1,?)');
    const add = db.prepare('INSERT INTO packs(id,eventId,data) VALUES(?,?,?)');
    const open = db.prepare('UPDATE packs SET opened=1 WHERE id=?');
    return {
      load: () => ({
        meta: JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get()?.data || '{}'),
        records: db.prepare('SELECT data, opened FROM packs ORDER BY rowid').all()
          .map(row => ({ ...JSON.parse(row.data), opened: !!row.opened })),
      }),
      saveMeta: meta => set.run(JSON.stringify(meta)),
      insert: card => add.run(card.id, card.eventId, JSON.stringify(card)),
      reveal: id => open.run(id),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

function createPracticeCards({
  dir = path.join(dataDir, 'practice-cards'), random = Math.random, now = Date.now,
  sqlite = process.getBuiltinModule?.('node:sqlite'),
} = {}) {
  const storage = openStorage(dir, sqlite);
  let loaded;
  try { loaded = storage.load(); } catch (error) { storage.close(); throw error; }
  let settings = { ...SETTINGS_DEFAULT, ...loaded.meta?.settings };
  let profiles = loaded.meta?.profiles || [];
  const byId = new Map(), byEvent = new Map(), best = new Map(), stock = new Map(), bestSong = new Map();
  let pending = 0, dry = 0;

  function remember(card) {
    const { spec } = card;
    byId.set(card.id, card);
    byEvent.set(card.eventId, card.id);
    if (!card.opened) pending++;
    const { status } = rules.collectOutcome(best, spec.seriesId, card.grade);
    if (status !== 'dup') best.set(spec.seriesId, card.grade);
    dry = status === 'new' ? 0 : dry + 1;
    const key = rules.poolKey(card.song, spec.seriesId, spec.editionId);
    stock.set(key, (stock.get(key) || 0) + 1);
    const songKey = rules.normalizeSong(card.song);
    bestSong.set(songKey, Math.max(card.score, bestSong.get(songKey) ?? 0));
  }
  for (const card of loaded.records) remember(card);
  loaded = null;

  // Publish changes to callers only after a successful, atomic durable write.
  function persist(next, list = profiles) {
    storage.saveMeta({ settings: next, profiles: list });
    settings = next;
    profiles = list;
  }
  function update(patch = {}) {
    const next = { ...settings };
    for (const k of ['enabled', 'obs']) if (typeof patch[k] === 'boolean') next[k] = patch[k];
    if (typeof patch.singer === 'string') next.singer = text(patch.singer, 32);
    if (['queue', 'manual', 'auto'].includes(patch.mode)) next.mode = patch.mode;
    if (['all', '0', '1', '2', '3'].includes(patch.pool)) next.pool = patch.pool;
    for (const k of ['startAt', 'endAt']) if (patch[k] !== undefined) next[k] = when(patch[k]);
    if (next.startAt && next.endAt && next.startAt >= next.endAt) fail('結束時間必須晚於開始時間。');
    if (patch.profileId !== undefined) {
      if (patch.profileId !== '' && !profiles.some(p => p.id === patch.profileId)) fail('找不到這套形象。');
      next.profileId = patch.profileId;
    }
    next.holdSeconds = bounded(patch.holdSeconds, 2, 60, next.holdSeconds);
    next.depth = bounded(patch.depth, 0, 150, next.depth);
    next.obsX = Math.round(bounded(patch.obsX, -50, 50, next.obsX) * 10) / 10;
    next.obsY = Math.round(bounded(patch.obsY, -50, 50, next.obsY) * 10) / 10;
    next.obsScale = Math.round(bounded(patch.obsScale, 40, 140, next.obsScale));
    persist(next);
    return { ...settings };
  }

  function assetPath(assetId) {
    if (typeof assetId !== 'string' || !/^[0-9a-f]{64}\.(png|webp|jpg)$/.test(assetId)) return null;
    const file = path.resolve(dir, 'portraits', assetId);
    return fs.existsSync(file) && fs.lstatSync(file).isFile() ? file : null;
  }
  function putAsset(buffer, mime) {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_PORTRAIT_BYTES) fail('立繪須在 15 MB 以內。');
    const ext = PORTRAIT_TYPES[mime];
    const match = (ext === 'png' && buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
      || (ext === 'jpg' && buffer.subarray(0, 3).toString('hex') === 'ffd8ff')
      || (ext === 'webp' && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP');
    if (!match) fail('請選擇 PNG、WebP 或 JPEG 立繪。');
    const assetId = createHash('sha256').update(buffer).digest('hex') + '.' + ext;
    if (!assetPath(assetId)) atomicWriteRaw(path.join(dir, 'portraits', assetId), buffer);
    return { assetId };
  }
  function saveProfile(input = {}) {
    const prev = profiles.find(p => p.id === input.id);
    if (input.id && !prev) fail('找不到這套形象。');
    const name = text(input.name ?? prev?.name, 32);
    const assetId = input.assetId ?? prev?.assetId;
    if (!name || !assetPath(assetId)) fail('請填寫形象名稱及上傳立繪。');
    const autographId = input.autographId === undefined ? prev?.autographId : input.autographId;
    if (autographId != null && autographId !== '') {
      const file = assetPath(autographId);
      if (!file || !autographId.endsWith('.png') || fs.statSync(file).size > 512 * 1024) fail('手寫簽名格式不符。');
      const bytes = fs.readFileSync(file);
      if (bytes.length < 33 || bytes.toString('ascii',12,16) !== 'IHDR' ||
          bytes.readUInt32BE(16) !== 600 || bytes.readUInt32BE(20) !== 180) fail('手寫簽名尺寸不符。');
    }
    const profile = {
      ...(autographId ? { autographId } : {}),
      id: prev?.id || randomUUID(), name, assetId, signature: text(input.signature ?? prev?.signature, 24),
      ...crop(input, prev), overrides: {},
    };
    const overrides = input.overrides ?? prev?.overrides;
    for (const { id } of rules.SERIES) if (overrides?.[id]) profile.overrides[id] = crop(overrides[id], profile);
    persist(settings, prev ? profiles.map(p => p === prev ? profile : p) : [...profiles, profile]);
    return structuredClone(profile);
  }
  function removeProfile(id) {
    if (!profiles.some(p => p.id === id)) fail('找不到這套形象。');
    // Historical prints reference immutable assets, never this editable profile.
    persist(settings.profileId === id ? { ...settings, profileId: '' } : settings, profiles.filter(p => p.id !== id));
    return true;
  }

  function roll(song, score, createdAt) {
    const pool = (!settings.startAt || settings.startAt <= createdAt) && (!settings.endAt || createdAt < settings.endAt)
      ? settings.pool : 'all';
    const allowed = rules.SERIES.filter((s, i) => pool === 'all' || +pool === Math.min(3, Math.floor(i / 3)));
    const counts = new Map();
    let hasStock = false;
    for (const series of rules.SERIES) {
      for (const edition of rules.EDITIONS) {
        const key = rules.poolKey(song, series.id, edition.id);
        const used = allowed.includes(series) ? stock.get(key) || 0 : edition.cap;
        counts.set(key, used);
        if (used < edition.cap && score >= edition.min) hasStock = true;
      }
    }
    if (hasStock) return rules.chooseReward(score, song, counts, random, { owned: best, pity: dry >= rules.PITY_DUPLICATES });
    // Closed print runs never recycle numbers. An exhausted base becomes an unnumbered artist proof.
    return { series: allowed[Math.floor(random() * allowed.length)], edition: rules.EDITIONS[0], number: 0 };
  }

  function issue(input = {}) {
    const { eventId, result } = input;
    if (input.test || typeof eventId !== 'string' || !eventId.trim() || eventId.length > 512) fail('需要有效的演唱編號。');
    if (result?.source !== 'mic' || result.scope?.type !== 'full' || !Number.isFinite(result.score)
        || result.score < 0 || result.score > 100) fail('完整演唱並取得分數後才能領取卡包。');
    if (byEvent.has(eventId)) return { card: get(byEvent.get(eventId)), reused: true };
    if (!settings.enabled) fail('演唱收藏尚未開啟。', 'DISABLED');

    const song = text(input.song, 120) || '未命名歌曲';
    const key = bounded(result.key, -24, 24, 0);
    const score = Number(result.score.toFixed(1)); // Match the displayed practice result at grade boundaries.
    const createdAt = new Date(now()).toISOString();
    const { series, edition, number } = roll(song, score, createdAt);
    const grade = rules.gradeFor(score).id;
    const profile = profiles.find(p => p.id === settings.profileId);
    const portrait = profile ? {
      ...(profile.autographId ? { autographId: profile.autographId } : {}),
      assetId: profile.assetId, name: profile.name, signature: profile.signature, ...crop(profile.overrides[series.id], profile),
    } : null;
    const { status, prev } = rules.collectOutcome(best, series.id, grade);
    const achievements = [];
    if (status === 'new') achievements.push('首次入藏「' + series.name + '」');
    if (status === 'upgrade') achievements.push('「' + series.name + '」升級 ' + prev + ' → ' + grade);
    const previous = bestSong.get(rules.normalizeSong(song));
    if (previous == null) achievements.push('首次演唱此曲');
    else if (score > previous) achievements.push('此曲個人最佳（+' + (score - previous).toFixed(1) + '）');
    if (score === 100) achievements.push('滿分演唱');
    const card = {
      id: randomUUID(), eventId, opened: false, song, score, grade, createdAt, portrait,
      key: key > 0 ? '+' + key : String(key), trackId: text(String(input.trackId ?? ''), 300),
      scoreMode: result.scoreMode === 'strict' ? 'strict' : 'relaxed',
      tech: counts(result.tech, ['VIBRATO', 'LONG TONE', 'SLIDE']), maxCombo: count(result.maxCombo),
      lines: count(result.lines), tiers: counts(result.tiers, ['PERFECT', 'GREAT', 'GOOD', 'MISS']),
      seconds: bounded(result.seconds, 0, 86400, 0), mixedContext: result.mixedContext === true,
    };
    card.spec = {
      ...rules.makeSpec({
        song, singer: settings.singer || '演唱者', key: card.key, score, stats: rules.statsFromPractice(card),
        seriesId: series.id, editionId: edition.id, number, seed: Math.floor(random() * 0x100000000),
        mintId: card.id, achievements, createdAt, sample: false, badges: rules.badgesFromPractice(card),
        detailLabels: rules.PRACTICE_DETAIL_LABELS, detailShort: rules.PRACTICE_DETAIL_SHORT, source: 'practice',
      }),
      scoreMode: card.scoreMode, tech: card.tech, maxCombo: card.maxCombo, rendererVersion: 1,
    };
    storage.insert(card);
    remember(card);
    return { card: structuredClone(card), reused: false };
  }

  function get(id) {
    const card = byId.get(id);
    if (!card) fail('找不到這張卡片。', 'NOT_FOUND');
    return structuredClone(card);
  }
  function open(id) {
    const card = byId.get(id);
    if (!card) fail('找不到這個卡包。', 'NOT_FOUND');
    if (!card.opened) {
      storage.reveal(id);
      card.opened = true;
      pending--;
    }
    return structuredClone(card);
  }
  function summary() {
    return { settings: { ...settings }, profiles: structuredClone(profiles), pending, owned: byId.size - pending, dry };
  }
  function state() {
    const records = Array.from(byId.values(), ({ spec, portrait, ...card }) =>
      card.opened ? { ...card, spec, portrait } : card).reverse();
    return { ...summary(), records: structuredClone(records) };
  }
  // Match an old signed fan edition to its immutable local performance, never to
  // the current avatar. Nothing in a viewer payload selects a file or asset ID.
  function showCard({ spec, art }) {
    if (spec?.source !== 'audience' || spec.sample !== false || !Array.isArray(spec.stats)) fail('非觀眾卡。');
    if (!art) return { spec };
    for (const card of byId.values()) {
      if (card.opened && card.portrait && card.spec.createdAt === spec.createdAt &&
          card.spec.seed === spec.seed && card.score === spec.score && card.song === spec.song &&
          assetPath(card.portrait.assetId)) {
        const { assetId, zoom, x, y, overrides, autographId } = card.portrait;
        return { spec, portrait: { assetId, zoom, x, y, overrides, ...(autographId ? { autographId } : {}) } };
      }
    }
    fail('本機缺少原卡立繪。');
  }
  return { state, summary, update, issue, open, get, showCard, saveProfile, removeProfile, putAsset, assetPath, close: storage.close };
}

let shared;
function getPracticeCards() {
  return shared || (shared = createPracticeCards());
}
module.exports = { createPracticeCards, getPracticeCards, SETTINGS_DEFAULT, PORTRAIT_TYPES, MAX_PORTRAIT_BYTES };
