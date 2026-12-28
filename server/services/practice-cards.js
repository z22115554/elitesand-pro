'use strict';

// Local-only issuing. The random draw, number and portrait snapshot belong to the
// sealed pack. Opening changes one flag and never runs the reward algorithm again.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { dataDir } = require('../utils/app-paths');
const { atomicWriteRaw } = require('./atomic-store-file');
const rules = require('./practice-cards-data.gen');
const { audienceSeries, displayedPortrait } = require('./practice-card-audience-series');

const SETTINGS_DEFAULT = Object.freeze({
  enabled: false, singer: '', mode: 'queue', obs: false, profileId: '', holdSeconds: 9,
  depth: 100, pool: 'all', startAt: '', endAt: '', artPool: null,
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

const families = ['all', '0', '1', '2', '3'];
const familyAt = index => String(Math.min(3, Math.floor(index / 3)));
const inWindow = (cfg, at) => (!cfg.startAt || cfg.startAt <= at) && (!cfg.endAt || at < cfg.endAt);
const slotOf = profileId => createHash('sha256').update(profileId).digest('hex').slice(0, 32);

// Old collections only recorded limits for removed portraits. Keep one last
// configuration per existing profile, never a log of edits or deleted profiles.
function restoreArtPool(pool, profiles, limits = {}) {
  if (!pool) return null;
  const active = new Set(pool.entries.map(e => e.profileId));
  const previous = new Map((pool.removed || []).map(e => [e.profileId, e]));
  const removed = [];
  for (const { id: profileId } of profiles) {
    if (active.has(profileId)) continue;
    const entry = previous.get(profileId);
    if (entry) removed.push(entry);
    else if (Object.hasOwn(limits, profileId)) {
      removed.push({ profileId, weight: 10, minGrade: 'N', series: 'all', hidden: false, limit: limits[profileId] });
    }
  }
  return { ...pool, revision: pool.revision ?? 0, paused: pool.paused === true, removed };
}

// A deleted shape normally has no local configuration left. Restoring its
// profile from a vault may reintroduce the same immutable slot, though. Recover
// only missing limits from the actual historical prints of this one campaign.
function historicalPoolRows(pool, profiles, records) {
  const rows = new Map(), dates = new Map();
  if (!pool) return rows;
  const used = new Set([...pool.entries, ...pool.removed].map(e => e.profileId));
  const candidates = new Map(profiles.filter(p => !used.has(p.id)).map(p => [p.id, slotOf(p.id)]));
  if (!candidates.size) return rows;
  for (const card of records) {
    if (card.artPool?.id !== pool.id || !Array.isArray(card.artPool.entries) ||
        card.spec?.source !== 'practice' || card.spec.sample !== false) continue;
    for (const entry of card.artPool.entries) {
      if (!entry) continue;
      const { profileId, slot, weight, minGrade, series, hidden, limit } = entry;
      if (!candidates.has(profileId) || candidates.get(profileId) !== slot) continue;
      const prior = rows.get(profileId);
      if ((rows.has(profileId) && (!prior || prior.limit !== limit)) ||
          !Number.isInteger(limit) || limit < 0 || limit > 500 ||
          !Number.isInteger(weight) || weight < 1 || weight > 1000 ||
          !rules.GRADES.some(g => g.id === minGrade) || !families.includes(series) ||
          typeof hidden !== 'boolean') {
        rows.set(profileId, null); // Conflicting history cannot establish the original cap.
        continue;
      }
      const at = Date.parse(card.spec?.createdAt) || 0;
      if (!prior || at > dates.get(profileId)) {
        rows.set(profileId, { profileId, weight, minGrade, series, hidden, limit });
        dates.set(profileId, at);
      }
    }
  }
  return rows;
}
function recoverHistoricalPool(pool, profiles, records) {
  const added = [...historicalPoolRows(pool, profiles, records).values()].filter(Boolean);
  return added.length ? { ...pool, revision: pool.revision + 1, removed: [...pool.removed, ...added] } : pool;
}

function validateArtPool(input, current, profiles) {
  if (input === null) return null;
  if (!Array.isArray(input?.entries) || input.entries.length < 1 || input.entries.length > 6) {
    fail('立繪卡池須選擇 1 至 6 套形象。');
  }
  if (input.id !== '' && (!current || input.id !== current.id)) fail('立繪卡池已變更，請重新整理。');
  const id = input.id || randomUUID().replaceAll('-', '');
  const name = text(input.name, 32);
  if (!name) fail('請填寫立繪卡池名稱。');
  const startAt = when(input.startAt ?? ''), endAt = when(input.endAt ?? '');
  if (startAt && endAt && startAt >= endAt) fail('結束時間必須晚於開始時間。');
  // Remember limits even for removed slots. Changing the odds never starts a
  // second print run for the same portrait under an existing campaign ID.
  const previous = new Map(input.id ? [...current.entries, ...current.removed].map(e => [e.profileId, e]) : []);
  const seen = new Set();
  const entries = input.entries.map(entry => {
    const { profileId, weight, minGrade, series, hidden, limit } = entry ?? {};
    if (!profiles.some(p => p.id === profileId)) fail('找不到卡池中的形象。');
    if (seen.has(profileId)) fail('卡池不可重複加入同一套形象。');
    seen.add(profileId);
    if (!Number.isInteger(weight) || weight < 1 || weight > 1000) fail('權重須為 1 至 1000 的整數。');
    if (!rules.GRADES.some(g => g.id === minGrade) || !families.includes(series) ||
        typeof hidden !== 'boolean') fail('請確認卡池的等級、系列及隱藏設定。');
    if (!Number.isInteger(limit) || limit < 0 || limit > 500) fail('觀眾限量須為 0 至 500 的整數。');
    if (previous.has(profileId) && limit !== previous.get(profileId).limit) {
      fail('同一活動的形象限量不可變更，請另建活動。');
    }
    return { profileId, weight, minGrade, series, hidden, limit };
  });
  if (!entries.some(e => e.minGrade === 'N' && e.series === 'all' && !e.hidden && !e.limit)) {
    fail('至少保留一套全系列、N 起、不隱藏且不限量的形象。');
  }
  const removed = [...previous.values()].filter(e => !seen.has(e.profileId));
  return { id, revision: (current?.revision ?? 0) + 1, name, startAt, endAt, entries, paused: input.id ? current.paused : false, removed };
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
      merge: (meta, added) => write({ ...json, meta, records: [...json.records, ...added] }),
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
      merge(meta, added) {
        db.exec('BEGIN IMMEDIATE');
        try {
          set.run(JSON.stringify(meta));
          for (const card of added) add.run(card.id, card.eventId, JSON.stringify(card));
          for (const card of added) if (card.opened) open.run(card.id);
          db.exec('COMMIT');
        } catch (err) { db.exec('ROLLBACK'); throw err; }
      },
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
  settings.artPool = recoverHistoricalPool(
    restoreArtPool(settings.artPool, profiles, loaded.meta?.artLimits), profiles, loaded.records);
  const poolPrints = new Map();
  const byId = new Map(), byEvent = new Map(), best = new Map(), stock = new Map(), bestSong = new Map();
  let pending = 0, dry = 0;

  // Most vaults are already chronological. Build a display-only index lazily
  // when an older backup is added, without changing issuance or storage order.
  let newestTime = -Infinity, displayDirty = false, chronological;
  function remember(card) {
    const { spec } = card;
    if (newestTime !== null) {
      const time = Date.parse(card.createdAt);
      if (!Number.isFinite(time) || byId.has(card.id)) {
        // An existing legacy collection has no unambiguous chronological order.
        newestTime = null; displayDirty = false; chronological = undefined;
      } else if (time < newestTime) {
        displayDirty = true; chronological = undefined;
      } else {
        newestTime = time;
        chronological?.push(card);
      }
    }
    byId.set(card.id, card);
    if (card.artPool) poolPrints.set(spec.createdAt + '/' + spec.seed, card);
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
    // Retain the old limit index for versions that don't understand removed entries.
    const pool = next.artPool;
    const artLimits = pool ? Object.fromEntries([...pool.entries, ...pool.removed].map(e => [e.profileId, e.limit])) : {};
    storage.saveMeta({ settings: next, profiles: list, artLimits });
    settings = next;
    profiles = list;
  }
  function update(patch = {}) {
    const next = { ...settings };
    if (patch.artPoolPaused !== undefined || patch.artPool !== undefined) {
      const revision = next.artPool?.revision ?? 0;
      if ((patch.artPoolRevision !== undefined && patch.artPoolRevision !== revision) ||
          (patch.artPool?.revision !== undefined && patch.artPool.revision !== revision) ||
          (patch.artPoolId !== undefined && patch.artPoolId !== (next.artPool?.id ?? '') && patch.artPoolRevision !== undefined)) {
        fail('立繪卡池已變更，請重新整理。', 'POOL_CONFLICT');
      }
    }
    if (patch.artPoolPaused !== undefined) {
      if (!next.artPool || typeof patch.artPoolPaused !== 'boolean') fail('請確認立繪卡池的暫停設定。');
      if (patch.artPoolId !== undefined && patch.artPoolId !== next.artPool.id) fail('立繪卡池已變更，請重新整理。');
      next.artPool = { ...next.artPool, revision: next.artPool.revision + 1, paused: patch.artPoolPaused };
      persist(next);
      return structuredClone(settings);
    }
    for (const k of ['enabled', 'obs']) if (typeof patch[k] === 'boolean') next[k] = patch[k];
    if (typeof patch.singer === 'string') next.singer = text(patch.singer, 32);
    if (['queue', 'manual', 'auto'].includes(patch.mode)) next.mode = patch.mode;
    if (families.includes(patch.pool)) next.pool = patch.pool;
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
    if (patch.artPool !== undefined) {
      next.artPool = validateArtPool(patch.artPool, settings.artPool, profiles);
      if (patch.artPool?.id) {
        const proposed = new Set(next.artPool.entries.map(e => e.profileId));
        const history = historicalPoolRows(settings.artPool, profiles.filter(p => proposed.has(p.id)), byId.values());
        for (const {profileId, limit} of next.artPool.entries) {
          if (history.has(profileId) && history.get(profileId)?.limit !== limit) {
            fail('同一活動的形象限量不可變更，請另建活動。');
          }
        }
      }
    }
    persist(next);
    return structuredClone(settings);
  }

  function assetPath(assetId) {
    if (typeof assetId !== 'string' || !/^[0-9a-f]{64}\.(png|webp|jpg)$/.test(assetId)) return null;
    const file = path.resolve(dir, 'portraits', assetId);
    return fs.existsSync(file) && fs.lstatSync(file).isFile() ? file : null;
  }
  // Checking the content address in the filename is not enough after local disk damage.
  // Only compare during an explicit upload/restore, never during playback or album reads.
  function matchesAsset(assetId, bytes) {
    const file = assetPath(assetId);
    if (!file) return false;
    const fd = fs.openSync(file, 'r'); // A read error isn't evidence that replacement is safe.
    try {
      if (fs.fstatSync(fd).size !== bytes.length) return false;
      const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, bytes.length));
      for (let offset = 0; offset < bytes.length;) {
        const length = Math.min(chunk.length, bytes.length - offset);
        const n = fs.readSync(fd, chunk, 0, length, offset);
        if (!n || !chunk.subarray(0, n).equals(bytes.subarray(offset, offset + n))) return false;
        offset += n;
      }
      return true;
    } finally { fs.closeSync(fd); }
  }
  function putAsset(buffer, mime, { refreshUpload = false } = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_PORTRAIT_BYTES) fail('立繪須在 15 MB 以內。');
    const ext = PORTRAIT_TYPES[mime];
    const match = (ext === 'png' && buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
      || (ext === 'jpg' && buffer.subarray(0, 3).toString('hex') === 'ffd8ff')
      || (ext === 'webp' && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP');
    if (!match) fail('請選擇 PNG、WebP 或 JPEG 立繪。');
    const assetId = createHash('sha256').update(buffer).digest('hex') + '.' + ext;
    if (!matchesAsset(assetId, buffer)) atomicWriteRaw(path.join(dir, 'portraits', assetId), buffer);
    if (refreshUpload) {
      // A new explicit upload may reuse bytes from an abandoned draft. Renew
      // the existing recent-upload grace even when no bytes needed writing.
      // Restoring a backup is not an upload and does not renew healthy files.
      const file = assetPath(assetId);
      const stat = fs.statSync(file);
      const uploaded = new Date(now());
      if (stat.mtimeMs < uploaded.getTime()) fs.utimesSync(file, stat.atime, uploaded);
    }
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
    if (settings.artPool?.entries.some(e => e.profileId === id)) fail('請先從立繪卡池移除這套形象。');
    // Historical prints reference immutable assets, never this editable profile.
    const next = { ...settings };
    if (next.profileId === id) next.profileId = '';
    if (next.artPool) next.artPool = { ...next.artPool, revision: next.artPool.revision + 1, removed: next.artPool.removed.filter(e => e.profileId !== id) };
    persist(next, profiles.filter(p => p.id !== id));
    return true;
  }

  function roll(song, score, createdAt) {
    const pool = inWindow(settings, createdAt) ? settings.pool : 'all';
    const allowed = rules.SERIES.filter((s, i) => pool === 'all' || pool === familyAt(i));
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

  // Freeze all eligible portraits for later local baking. Only the host picks
  // here. Per-campaign edition numbers are reserved for viewers at redemption.
  function drawArt(series, score, createdAt) {
    const pool = settings.artPool;
    if (!pool || pool.paused || !inWindow(pool, createdAt)) return { profile: profiles.find(p => p.id === settings.profileId) };
    const family = familyAt(rules.SERIES.indexOf(series));
    const entries = pool.entries.filter(e =>
      (e.series === 'all' || e.series === family) && rules.GRADES.some(g => g.id === e.minGrade && score >= g.min)
    ).map(e => {
      const { id, ...portrait } = profiles.find(p => p.id === e.profileId);
      return { ...e, slot: slotOf(id), portrait };
    });
    let roll = random() * entries.reduce((sum, e) => sum + e.weight, 0);
    const selected = entries.find(e => (roll -= e.weight) < 0) || entries.at(-1);
    return {
      profile: selected.portrait,
      artPool: { id: pool.id, name: pool.name, startAt: pool.startAt, endAt: pool.endAt, entries },
      variant: { pool: pool.id, slot: selected.slot, hidden: selected.hidden, limit: selected.limit, number: 0 },
    };
  }

  const validEventId = eventId => typeof eventId === 'string' && !!eventId.trim() && eventId.length <= 512;
  function issueReceipt(eventId) {
    if (!validEventId(eventId)) fail('需要有效的演唱編號。');
    // Never reissue a pack to confirm an acknowledgement that may have been
    // lost. The index is populated only after a successful durable insert.
    return { committed: byEvent.has(eventId) };
  }
  function issue(input = {}) {
    const { eventId, result } = input;
    if (input.test || !validEventId(eventId)) fail('需要有效的演唱編號。');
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
    const { profile, artPool, variant } = drawArt(series, score, createdAt);
    const portrait = profile ? {
      ...(profile.autographId ? { autographId: profile.autographId } : {}),
      assetId: profile.assetId, name: profile.name, signature: profile.signature, ...crop(profile.overrides[series.id], profile),
    } : null;
    // The top-level pose is the host's print. Freeze only differing audience
    // poses as local crop numbers; an uncustomized design uses the profile base.
    if (portrait && !artPool && Object.keys(profile.overrides).length) {
      for (const { id } of audienceSeries(series.id)) {
        if (id === series.id) continue;
        const pose = crop(profile.overrides[id], profile);
        if (pose.zoom !== portrait.zoom || pose.x !== portrait.x || pose.y !== portrait.y) {
          (portrait.overrides ??= {})[id] = pose;
        }
      }
    }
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
    let seed = Math.floor(random() * 0x100000000);
    if (artPool) {
      card.artPool = artPool;
      // The signed viewer receipt carries this pair, not the local event ID.
      while (poolPrints.has(createdAt + '/' + seed)) seed = (seed + 1) >>> 0;
    }
    card.spec = {
      ...(variant ? { variant } : {}),
      ...rules.makeSpec({
        song, singer: settings.singer || '演唱者', key: card.key, score, stats: rules.statsFromPractice(card),
        seriesId: series.id, editionId: edition.id, number, seed,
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
    return { settings: structuredClone(settings), profiles: structuredClone(profiles), pending, owned: byId.size - pending, dry };
  }
  function state() {
    if (displayDirty) {
      // Stable ascending timestamps; reversing below preserves the original
      // newest-inserted-first tie break.
      chronological = [...byId.values()].map(card => ({ card, time: Date.parse(card.createdAt) }))
        .sort((a, b) => a.time - b.time).map(item => item.card);
      displayDirty = false;
    }
    const records = Array.from(chronological || byId.values(), ({ spec, portrait, artPool, ...card }) =>
      card.opened ? { ...card, spec, portrait } : card).reverse();
    return { ...summary(), records: structuredClone(records) };
  }
  function countPerformances(from, to) {
    let n = 0;
    for (const card of byId.values()) {
      const at = Date.parse(card.createdAt);
      if (at >= from && at < to) n++;
    }
    return n;
  }
  // Match an old signed fan edition to its immutable local performance, never to
  // the current avatar. Nothing in a viewer payload selects a file or asset ID.
  function showCard({ spec, art }) {
    if (spec?.source !== 'audience' || spec.sample !== false || !Array.isArray(spec.stats)) fail('非觀眾卡。');
    if (spec.variant) {
      const card = poolPrints.get(spec.createdAt + '/' + spec.seed);
      const { pool, slot, limit, hidden, number } = spec.variant;
      const index = rules.SERIES.findIndex(s => s.id === spec.seriesId);
      const entry = card?.artPool.entries.find(e => e.slot === slot);
      if (!art || !card?.opened || card.artPool.id !== pool || !entry || card.score !== spec.score ||
          card.song !== spec.song || card.grade !== spec.grade || index < 0 ||
          familyAt(index) !== familyAt(rules.SERIES.findIndex(s => s.id === card.spec.seriesId)) ||
          limit !== entry.limit || hidden !== entry.hidden || !Number.isInteger(number) ||
          (limit ? number < 1 || number > limit : number !== 0)) fail('找不到對應的活動卡。');
      const p = entry.portrait;
      if (!assetPath(p.assetId) || (p.autographId && !assetPath(p.autographId))) fail('本機缺少原卡立繪或手簽。');
      return { spec, portrait: { assetId: p.assetId, ...crop(p.overrides[spec.seriesId], p),
        ...(p.autographId ? { autographId: p.autographId } : {}) } };
    }
    if (!art) return { spec };
    for (const card of byId.values()) {
      if (!card.artPool && card.opened && card.portrait && card.spec.createdAt === spec.createdAt &&
          card.spec.seed === spec.seed && card.score === spec.score && card.song === spec.song &&
          assetPath(card.portrait.assetId)) {
        const { assetId, zoom, x, y, autographId } = displayedPortrait(card.portrait, spec.seriesId);
        // Ordinary signed editions need their immutable autograph too. Refuse
        // this request before it can stall the whole OBS audience queue.
        if (autographId && !assetPath(autographId)) fail('本機缺少原卡手簽。');
        return { spec, portrait: { assetId, zoom, x, y, ...(autographId ? { autographId } : {}) } };
      }
    }
    fail('本機缺少原卡立繪。');
  }
  const vault = require('./practice-card-vault').createVault({
    dir, rules, now, putAsset, assetPath, matchesAsset, validateArtPool, defaults: SETTINGS_DEFAULT,
    snapshot: () => ({ settings, profiles, records: [...byId.values()] }),
    merge(next, list, added) {
      const history = function* () { yield* byId.values(); yield* added; };
      const pool = recoverHistoricalPool(next.artPool, list, history());
      if (pool !== next.artPool) next = { ...next, artPool: pool };
      const artLimits = pool ? Object.fromEntries([...pool.entries, ...pool.removed].map(e => [e.profileId, e.limit])) : {};
      storage.merge({ settings: next, profiles: list, artLimits }, added);
      settings = next;
      profiles = list;
      for (const card of added) remember(card);
    },
  });
  return { state, summary, countPerformances, update, issue, issueReceipt, open, get, showCard, saveProfile, removeProfile, putAsset, assetPath, vault, close: storage.close };
}

let shared;
function getPracticeCards() {
  return shared || (shared = createPracticeCards());
}
module.exports = { createPracticeCards, getPracticeCards, SETTINGS_DEFAULT, PORTRAIT_TYPES, MAX_PORTRAIT_BYTES };
