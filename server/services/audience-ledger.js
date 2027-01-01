'use strict';

// 常駐目標不經過演出佇列。一筆事件的所有目標共用一筆磁碟紀錄，
// 只有設定、手動操作與定期壓縮才會重寫快照。聊天室內容不進帳本。
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { atomicWriteRaw } = require('./atomic-store-file');
const { toTwd, TWD_RATE } = require('./donation-tiers');
const { dataDir } = require('../utils/app-paths');

const TYPES = Object.freeze([...require('../../public/js/alert-events').inputs]);
const METRICS = ['events', 'count', 'amount', 'amountTwd', 'months', 'bits', 'points', 'viewers'];
const LIMITS = Object.freeze({ goals: 16, displays: 8, inputs: 32, milestones: 32, entries: 100, undo: 100,
  leaders: 10, names: 4096, preview: 1000, value: 1e12, weight: 1e6 });
const { axes:PLACEMENT } = require('../../public/js/alert-routing');
const CHECKPOINT = 2048;
const MAX_BYTES = 32 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const STOCK = /^(studio|preset):[a-zA-Z0-9][a-zA-Z0-9:_-]{0,119}$/;
const DIGEST = /^[\w-]{43}$/;
const STATUS = { INVALID_GOAL: 400, NOT_FOUND: 404, NO_UNDO: 409, LIMIT_EXCEEDED: 413, STORE_UNAVAILABLE: 503 };

class LedgerError extends Error {
  constructor(code) { super(code); this.code = code; this.status = STATUS[code]; }
}
function check(valid, code = 'INVALID_GOAL') {
  if (!valid) throw new LedgerError(code);
}
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const stamp = n => Number.isSafeInteger(n) && n >= 0;
const round = n => Math.round(n * 1000) / 1000;
const text = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
const digest = value => createHash('sha256').update(value).digest('base64url');

function number(n, min = 0, max = LIMITS.value) {
  check(Number.isFinite(n) && n >= min && n <= max);
  return round(n);
}
function template(id = '') {
  check(typeof id === 'string' && (id === '' || UUID.test(id) || STOCK.test(id)));
  return id;
}
function placement(raw = {}, previous = {}) {
  check(object(raw));
  const out = {};
  for (const [key, [initial, min, max]] of Object.entries(PLACEMENT)) {
    const n = raw[key] === undefined ? previous[key] ?? initial : raw[key];
    check(Number.isInteger(n) && n >= min && n <= max);
    out[key] = n;
  }
  const during = raw.during ?? previous?.during;
  if (during !== undefined) {
    check(Number.isInteger(during) && during >= 0 && during <= 100);
    out.during = during;
  }
  return out;
}
function display(raw, priorPlacement) {
  check(object(raw) && (raw.visible === undefined || typeof raw.visible === 'boolean'));
  return { designId: template(raw.designId), placement: placement(raw.placement, priorPlacement),
    visible: raw.visible !== false };
}
function config(raw, types, id, priorPlacement) {
  check(object(raw) && UUID.test(id));
  for (const flag of ['enabled', 'showNames']) check(raw[flag] === undefined || typeof raw[flag] === 'boolean');
  const { inputs = [], milestones = [], displays = [], creditsSize = 12 } = raw;
  check(Number.isInteger(creditsSize) && creditsSize >= 1 && creditsSize <= LIMITS.entries);
  check(Array.isArray(inputs) && Array.isArray(milestones) && Array.isArray(displays));
  check(inputs.length <= LIMITS.inputs && milestones.length <= LIMITS.milestones &&
    displays.length <= LIMITS.displays, 'LIMIT_EXCEEDED');
  return {
    id, title: text(raw.title, 80), unit: text(raw.unit, 24), enabled: raw.enabled !== false,
    showNames: raw.showNames === true, celebrationId: template(raw.celebrationId),
    creditsId: template(raw.creditsId), creditsSize,
    ...display(raw, priorPlacement), displays: Array.from(displays, row => display(row)),
    target: number(raw.target, 0.001), base: number(raw.base ?? 0),
    inputs: inputs.map(input => {
      check(object(input) && types.has(input.type));
      const { type, metric = 'events', weight = 1 } = input;
      check(METRICS.includes(metric) && (input.key == null || typeof input.key === 'string'));
      const key = text(input.key, 120);
      // A blank or truncated keyword must never change which messages match.
      check((type !== 'chat' || key) && (input.key ?? '').trim().length <= 120);
      return { type, key, metric, weight: number(weight, 0.001, LIMITS.weight),
        ...(input.min == null ? {} : { min: number(input.min) }) };
    }),
    milestones: [...new Set(milestones.map(n => number(n, 0.001)))].sort((a, b) => a - b),
  };
}

function eventValue(input, event) {
  if (input.metric === 'events') return 1;
  if (input.metric === 'amountTwd') {
    // Notification tiers may fall back to the face value of unknown currencies.
    // A persistent goal must never treat an unsupported denomination as TWD.
    const currency = typeof event.currency === 'string' ? event.currency.trim().toUpperCase() : '';
    if (event.currency != null && !Object.hasOwn(TWD_RATE, currency)) return 0;
    if (event.amountTwd != null) return event.amountTwd;
    return currency && Number.isFinite(event.amount) ? toTwd(event.amount, currency) : 0;
  }
  if (input.metric === 'bits' && event.type === 'bits') return event.bits ?? event.count ?? event.amount;
  if (input.metric === 'points' && event.type === 'reward') return event.points ?? event.amount;
  if (input.metric === 'viewers' && event.type === 'raid') return event.viewers ?? event.count;
  return event[input.metric];
}

// One contribution per goal. A matching filter takes priority over a catch-all;
// otherwise the first applicable row in the user's list wins.
function contribution(inputs, event) {
  let fallback = 0;
  for (const row of inputs) {
    if (row.type !== event.type) continue;
    if (row.key) {
      if (row.type === 'chat' || row.type === 'firstChat') {
        if (typeof event.message !== 'string' || !event.message.toLowerCase().includes(row.key.toLowerCase())) continue;
      } else if (event.key !== row.key && !(row.type === 'reward' && event.title === row.key)) continue;
    }
    const n = eventValue(row, event);
    if (!Number.isFinite(n) || n <= 0 || n < (row.min ?? 0)) continue;
    const value = round(n * row.weight);
    if (row.key) return value;
    if (value && !fallback) fallback = value;
  }
  return fallback;
}

function empty(spec, since) {
  return { spec, since, sum: 0, offset: 0, peak: spec.base, total: 0,
    entries: [], undo: [], scores: new Map(), leaders: [], rankingLimited: false };
}
function current(g) {
  return Math.max(0, round(g.spec.base + g.sum + g.offset));
}
function rank(a, b) {
  return b.value - a.value || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}
function top(scores) {
  return Array.from(scores, ([name, value]) => ({ name, value })).sort(rank).slice(0, LIMITS.leaders);
}
function credit(g, entry) {
  const { value, name } = entry;
  g.sum = round(g.sum + value);
  g.total++;
  g.peak = Math.max(g.peak, current(g));
  const recent = g.entries;
  let i = recent.length;
  while (i && recent[i - 1].at > entry.at) i--;
  recent.splice(i, 0, entry);
  if (recent.length > LIMITS.entries) recent.shift();
  if (!name) return; // Anonymous supporters do not share a fictional identity.
  if (!g.scores.has(name) && g.scores.size >= LIMITS.names) {
    g.rankingLimited = true;
    return;
  }
  const next = round((g.scores.get(name) || 0) + value);
  g.scores.set(name, next);
  g.leaders = [...g.leaders.filter(r => r.name !== name), { name, value: next }]
    .sort(rank).slice(0, LIMITS.leaders);
}

// End credits use accumulated scores, not the recent-history window.
// With hidden names the only identifying unit is a single pool. Anonymous
// entries (and any scores beyond the bounded ranking) are always pooled.
function supporters(g) {
  const rows = [];
  let named = 0;
  if (g.spec.showNames) for (const [name,value] of g.scores) {
    rows.push({ name, value, type:'credits' });
    named = round(named + value);
  }
  const value = round(g.sum - named);
  if (value > 0) rows.push({ name:'', anonymous:true, value, type:'credits' });
  return rows;
}

function view(g, forOverlay = false) {
  const { inputs, celebrationId, creditsId, creditsSize, displays, ...settings } = g.spec;
  const value = current(g);
  const hide = forOverlay && !settings.showNames;
  return {
    ...settings, placement: { ...settings.placement }, milestones: [...settings.milestones],
    displays: displays.map(row => ({ ...row, placement: { ...row.placement } })),
    ...(!forOverlay && { inputs: inputs.map(row => ({ ...row })), celebrationId, creditsId, creditsSize, peak: g.peak, canUndo: g.undo.length > 0 }),
    current: value, reached: value >= settings.target, total: g.total,
    progress: value >= settings.target ? 100 : Math.min(99.999, round(100 * value / settings.target)),
    entries: g.entries.map(({ entryId, ...row }) => ({
      ...row, ...(!forOverlay && { entryId }), ...(hide && { name: '', anonymous: true }),
    })),
    leaders: g.leaders.map(row => hide ? { name: '', anonymous: true, value: row.value } : { ...row }),
    rankingLimited: g.rankingLimited,
  };
}

// Keep chat bursts from expelling paid order IDs. Retain an event-time
// watermark for retired IDs so old replay pages cannot be charged twice.
const HISTORY = [16384, 65536];
const bucket = type => type === 'chat' || type === 'firstChat' || type === 'follow' ? 0 : 1;
function freshState() {
  return { goals: new Map(), history: HISTORY.map(() => ({ floor: -1, ids: new Map() })) };
}
function apply(state, record) {
  const { hash, type, at, entryId, name, anonymous, adds } = record;
  const index = bucket(type), history = state.history[index];
  history.ids.set(hash, at);
  if (record.messageId) {
    for (const [id] of adds) history.ids.set(digest(record.messageId + id), at);
  }
  if (history.ids.size > HISTORY[index]) {
    const times = [...history.ids.values()].sort((a, b) => a - b);
    history.floor = times[HISTORY[index] / 8 - 1];
    for (const [id, time] of history.ids) if (time <= history.floor) history.ids.delete(id);
  }
  for (const [id, value] of adds) credit(state.goals.get(id), { entryId, at, type, name, anonymous, value });
}

function plan(state, event, at, eventId) {
  const { type } = event;
  let adds = [];
  for (const g of state.goals.values()) {
    if (!g.spec.enabled || at < g.since) continue;
    const value = contribution(g.spec.inputs, event);
    if (value) adds.push([g.spec.id, value]);
  }
  if (!adds.length) return null;
  const history = state.history[bucket(type)];
  const hash = digest(JSON.stringify([event.source ?? '', type, eventId]));
  if (at <= history.floor || history.ids.has(hash)) return null;
  // Twitch emits a viewer's first message as both firstChat and chat. Each
  // independent goal may count it, but not twice for overlapping filters.
  let messageId;
  if (type === 'chat' || type === 'firstChat') {
    const id = type === 'firstChat' ? eventId.replace(/^first:/, '') : eventId;
    messageId = digest(JSON.stringify([event.source ?? '', id]));
    adds = adds.filter(([id]) => !history.ids.has(digest(messageId + id)));
    if (!adds.length) return null;
  }
  for (const [id, value] of adds) {
    const g = state.goals.get(id);
    check(g.sum + value <= LIMITS.value && current(g) + value <= LIMITS.value, 'LIMIT_EXCEEDED');
  }
  const name = event.anonymous ? '' : text(event.name, 60);
  return { hash, type, at, entryId: randomUUID(), name, anonymous: !name, adds, messageId };
}

function line(data) {
  const json = JSON.stringify(data);
  return '["' + digest(json) + '",' + json + ']\n';
}
function decode(raw) {
  const [hash, data] = JSON.parse(raw);
  check(object(data) && digest(JSON.stringify(data)) === hash);
  return data;
}
function pack(state) {
  const goals = Array.from(state.goals.values(), ({ leaders, scores, ...g }) => ({ ...g, scores: [...scores] }));
  const history = state.history.map(({ floor, ids }) => ({ floor, ids: [...ids] }));
  return line({ version: 1, goals, history });
}

function savedEntry({ entryId, type, at, name, anonymous, value }, types) {
  check(UUID.test(entryId) && (type === 'manual' || types?.has(type)) && stamp(at));
  check(text(name, 60) === name && anonymous === !name);
  return { entryId, type, at, name, anonymous, value: number(value, 0.001) };
}
function unpack(raw, types) {
  const rows = raw.split('\n', CHECKPOINT + 3);
  check(rows.length >= 2 && rows.length <= CHECKPOINT + 2 && rows.pop() === '');
  const { version, goals, history } = decode(rows[0]);
  check(version === 1 && Array.isArray(goals) && goals.length <= LIMITS.goals);
  check(Array.isArray(history) && history.length === HISTORY.length);
  const state = freshState();
  for (const data of goals) {
    const spec = config(data.spec, types, data.spec.id);
    check(!state.goals.has(spec.id) && stamp(data.since) && stamp(data.total));
    check(Array.isArray(data.entries) && data.entries.length <= Math.min(data.total, LIMITS.entries));
    check(Array.isArray(data.undo) && data.undo.length <= LIMITS.undo);
    check(Array.isArray(data.scores) && data.scores.length <= LIMITS.names);
    const g = empty(spec, data.since);
    g.sum = number(data.sum);
    g.offset = number(data.offset, -LIMITS.value);
    g.peak = number(data.peak);
    g.total = data.total;
    // Older files contain numeric corrections only. Manual contributions
    // carry their receipt so undo still works after automatic events arrive.
    g.undo = data.undo.map(row => object(row) ? savedEntry(row) : number(row, -LIMITS.value));
    g.rankingLimited = data.rankingLimited === true;
    for (const [name, value] of data.scores) {
      check(name && text(name, 60) === name && !g.scores.has(name));
      g.scores.set(name, number(value, 0.001));
    }
    g.leaders = top(g.scores);
    check(g.peak >= current(g));
    g.entries = data.entries.map(row => savedEntry(row, types));
    state.goals.set(spec.id, g);
  }
  for (const [i, { floor, ids }] of history.entries()) {
    check((floor === -1 || stamp(floor)) && Array.isArray(ids) && ids.length <= HISTORY[i]);
    const h = state.history[i];
    h.floor = floor;
    for (const [id, at] of ids) {
      check(DIGEST.test(id) && stamp(at) && at > floor);
      h.ids.set(id, at);
    }
  }
  for (const row of rows.slice(1)) {
    const record = decode(row);
    const { hash, entryId, type, at, name, anonymous, adds } = record;
    check(DIGEST.test(hash) && UUID.test(entryId) && types.has(type) && stamp(at));
    check(record.messageId === undefined || DIGEST.test(record.messageId));
    check(anonymous === !name && text(name, 60) === name);
    check(Array.isArray(adds) && adds.length > 0 && adds.length <= state.goals.size);
    const history = state.history[bucket(type)];
    check(at > history.floor && !history.ids.has(hash));
    const seen = new Set();
    for (const [id, value] of adds) {
      const g = state.goals.get(id);
      check(g && g.spec.enabled && at >= g.since && !seen.has(id));
      check(number(value, 0.001) + g.sum <= LIMITS.value);
      seen.add(id);
    }
    apply(state, record);
  }
  return { state, pending: rows.length - 1 };
}

// All administrative edits replace the file atomically, including erasure of
// a removed entry. Ordinary contributions append only the sanitized delta.
// Never substitute an empty ledger for an unreadable file or a newer version.
function storeFile(file, types) {
  let state, fileInfo, pending = 0, lastSync = -Infinity;
  function disk(job) {
    try { return job(); }
    catch { throw new LedgerError('STORE_UNAVAILABLE'); }
  }
  function stat() {
    const info = fs.lstatSync(file, { throwIfNoEntry: false });
    check(!info || (info.isFile() && info.size <= MAX_BYTES));
    return info;
  }
  function verify(info) {
    check(info?.ino === fileInfo?.ino && info?.mtimeMs === fileInfo?.mtimeMs && info?.size === fileInfo?.size);
  }
  function load() {
    if (state) return state;
    return disk(() => {
      fileInfo = stat();
      if (!fileInfo) state = freshState();
      else ({ state, pending } = unpack(fs.readFileSync(file, 'utf8'), types));
      return state;
    });
  }
  function save(next) {
    const raw = pack(next);
    check(Buffer.byteLength(raw) <= MAX_BYTES, 'LIMIT_EXCEEDED');
    disk(() => {
      verify(stat());
      atomicWriteRaw(file, raw, { mode: 0o600 });
      fileInfo = stat();
    });
    state = next;
    pending = 0;
  }
  function append(record) {
    const bytes = Buffer.from(line(record));
    if (pending >= CHECKPOINT || fileInfo.size + bytes.length > MAX_BYTES) save(state);
    check(fileInfo.size + bytes.length <= MAX_BYTES, 'LIMIT_EXCEEDED');
    disk(() => {
      const fd = fs.openSync(file, 'r+');
      try {
        verify(fs.fstatSync(fd));
        try {
          check(fs.writeSync(fd, bytes, 0, bytes.length, fileInfo.size) === bytes.length);
          // Every delta is visible to a restarted process immediately. For a
          // chat/follow burst avoid a hardware flush for every single name;
          // support events must still be flushed before announcing them.
          if (bucket(record.type) !== 0 || performance.now() - lastSync >= 250) {
            fs.fdatasyncSync(fd);
            lastSync = performance.now();
          }
        } catch (error) {
          fs.ftruncateSync(fd, fileInfo.size);
          fileInfo = fs.fstatSync(fd);
          throw error;
        }
        fileInfo = fs.fstatSync(fd);
      } finally { fs.closeSync(fd); }
    });
    pending++;
    apply(state, record);
  }
  return { load, save, append };
}

function createAudienceLedger({ directory = dataDir, now = Date.now, types = TYPES } = {}) {
  const accepted = new Set(types);
  for (const type of accepted) check(typeof type === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(type));
  const store = storeFile(path.join(directory, 'audience-ledger.jsonl'), accepted);
  function time() {
    const at = now();
    check(stamp(at));
    return at;
  }
  function list() {
    return Array.from(store.load().goals.values(), g => view(g));
  }
  function read(id) {
    const g = store.load().goals.get(id);
    return g ? view(g) : null;
  }
  function snapshot(id) {
    const goals = store.load().goals;
    if (id === undefined) return [...goals.values()].filter(g => g.spec.enabled).map(g => view(g, true));
    const g = goals.get(id);
    return g?.spec.enabled ? view(g, true) : null;
  }
  function existing(id) {
    const g = store.load().goals.get(id);
    check(g, 'NOT_FOUND');
    return g;
  }
  function commit(id, goal) {
    const state = store.load();
    const goals = new Map(state.goals);
    if (goal) {
      const value = current(goal);
      check(value <= LIMITS.value && Math.abs(goal.offset) <= LIMITS.value, 'LIMIT_EXCEEDED');
      goal.peak = Math.max(goal.peak, value);
      goals.set(id, goal);
    } else goals.delete(id);
    store.save({ ...state, goals });
    return goal ? view(goal) : true;
  }
  function save(raw) {
    check(object(raw) && (raw.id == null || raw.id === '' || (typeof raw.id === 'string' && UUID.test(raw.id))));
    const old = raw.id ? existing(raw.id) : null;
    check(old || store.load().goals.size < LIMITS.goals, 'LIMIT_EXCEEDED');
    const spec = config({ ...old?.spec, ...raw }, accepted, old?.spec.id || randomUUID(), old?.spec.placement);
    if (!old) return commit(spec.id, empty(spec, time()));
    const changed = !old.spec.enabled || JSON.stringify(old.spec.inputs) !== JSON.stringify(spec.inputs);
    return commit(spec.id, { ...old, spec, since: changed ? time() : old.since });
  }
  function remove(id) {
    existing(id);
    return commit(id, null);
  }
  function reset(id) {
    return commit(id, empty(existing(id).spec, time()));
  }
  function adjust(id, delta, supporter) {
    const g = existing(id);
    delta = number(delta, -LIMITS.value);
    check(delta !== 0 && current(g) + delta >= 0);
    check(supporter == null || object(supporter));
    check(supporter?.anonymous == null || typeof supporter.anonymous === 'boolean');
    check(supporter?.name == null || typeof supporter.name === 'string');
    const name = supporter?.anonymous ? '' : text(supporter?.name, 60);
    if (delta > 0 && (name || supporter?.anonymous === true)) {
      check(g.sum + delta <= LIMITS.value, 'LIMIT_EXCEEDED');
      const receipt = { entryId: randomUUID(), at: time(), type: 'manual', name, anonymous: !name, value: delta };
      const next = { ...g, entries: [...g.entries], scores: new Map(g.scores),
        undo: [...g.undo, receipt].slice(-LIMITS.undo) };
      credit(next, receipt);
      return commit(id, next);
    }
    return commit(id, { ...g, offset: round(g.offset + delta), undo: [...g.undo, delta].slice(-LIMITS.undo) });
  }
  function undo(id) {
    const g = existing(id);
    check(g.undo.length, 'NO_UNDO');
    const last = g.undo.at(-1);
    if (object(last)) return debit(g, last);
    return commit(id, { ...g, offset: round(g.offset - last), undo: g.undo.slice(0, -1) });
  }
  function removeEntry(id, entryId) {
    const g = existing(id);
    const entry = g.entries.find(row => row.entryId === entryId);
    check(entry, 'NOT_FOUND');
    return debit(g, entry);
  }
  function debit(g, entry) {
    const scores = new Map(g.scores);
    if (scores.has(entry.name)) {
      const remaining = round(scores.get(entry.name) - entry.value);
      if (remaining > 0) scores.set(entry.name, remaining);
      else scores.delete(entry.name);
    }
    return commit(g.spec.id, { ...g, scores, leaders: top(scores), total: g.total - 1,
      entries: g.entries.filter(row => row.entryId !== entry.entryId), sum: round(g.sum - entry.value),
      undo: g.undo.filter(row => row.entryId !== entry.entryId) });
  }
  function ingest(event, { recovery = false } = {}) {
    const result = { changed: false, goals: [], celebrations: [] };
    if (!event || !accepted.has(event.type)) return result;
    const at = event.at ?? (recovery ? null : time());
    const id = typeof event.eventId === 'string' || Number.isSafeInteger(event.eventId) ? String(event.eventId).trim() : '';
    if (!stamp(at) || !id || id.length > 512 || (event.source != null && typeof event.source !== 'string')) return result;
    const state = store.load();
    const record = plan(state, event, at, id);
    if (!record) return result;
    // Do not publish progress or a celebration until the entire event is on disk.
    const peaks = record.adds.map(([id]) => state.goals.get(id).peak);
    store.append(record);
    result.changed = true;
    for (const [index, [id]] of record.adds.entries()) {
      const goal = view(state.goals.get(id));
      result.goals.push(goal);
      const { celebrationId, milestones, target, current } = goal;
      if (!recovery && celebrationId) {
        const crossed = [...milestones, target].filter(m => m > peaks[index] && m <= current);
        if (crossed.length) result.celebrations.push({ id, celebrationId, milestone: Math.max(...crossed), target, current });
      }
    }
    return result;
  }
  function credits(id) {
    const g = existing(id);
    check(g.spec.enabled && g.spec.creditsId);
    return { row:view(g,true), list:supporters(g), size:g.spec.creditsSize };
  }
  function preview(raw, events = [], withCredits = false) {
    check(Array.isArray(events));
    check(events.length <= LIMITS.preview, 'LIMIT_EXCEEDED');
    const spec = config(raw, accepted, randomUUID());
    const state = freshState(), g = empty(spec, 0);
    state.goals.set(spec.id, g);
    for (const [index, event] of events.entries()) {
      if (!event || !accepted.has(event.type)) continue;
      const at = event.at ?? time();
      if (!stamp(at)) continue;
      const record = plan(state, event, at, String(event.eventId || 'example-' + index));
      if (record) apply(state, record);
    }
    return { ...view(g), ...(withCredits && { supporters:supporters(g) }) };
  }
  return { read, list, save, remove, reset, adjust, undo, removeEntry, ingest, snapshot, preview, credits };
}

module.exports = { createAudienceLedger, LedgerError, TYPES, LIMITS };
