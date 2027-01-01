'use strict';

const { randomUUID, createHash } = require('node:crypto');
const path = require('node:path');
const { createJsonStore } = require('./json-store');
const { dataDir } = require('../utils/app-paths');
const { createLogger } = require('../utils/logger');
const { DEFAULT_COMMAND, normalizeCommand, commandTaken, commandError, localizedDefaults } = require('./practice-card-command');
const log = createLogger('CardShows');
const grades = ['N', 'R', 'SR', 'SSR', 'UR', 'LR'];
const defaults = Object.freeze({
  enabled: false, trigger: 'chat', chatCommand: '', rewardTitle: '', rewardCost: 100, subOnly: false,
  confirm: true, personalSeconds: 300, globalSeconds: 15, maxQueue: 5, once: true,
  mode: 'normal', sound: false, minGrade: 'N',
});
const lengths = { light: 4000, normal: 7000, grand: 12000 };
function sanitize(base, patch) {
  const s = { ...base };
  for (const k of ['enabled','subOnly','confirm','once','sound']) {
    if (typeof patch[k] === 'boolean') s[k] = patch[k];
  }
  for (const [k, values] of Object.entries({ trigger: ['chat','points','both'], mode: Object.keys(lengths), minGrade: grades })) {
    if (values.includes(patch[k])) s[k] = patch[k];
  }
  for (const [k, min, max] of [['rewardCost',1,1000000], ['personalSeconds',0,3600],['globalSeconds',0,600],['maxQueue',1,20]]) {
    if (Number.isFinite(patch[k])) s[k] = Math.round(Math.min(max, Math.max(min, patch[k])));
  }
  if (typeof patch.rewardTitle === 'string') s.rewardTitle = patch.rewardTitle.trim().slice(0,45) || defaults.rewardTitle;
  if (s.trigger !== 'chat' && patch.trigger === s.trigger) s.subOnly = false;
  if (s.subOnly) s.trigger = 'chat';
  return s;
}
const view = ({ id, displayName, song, grade, approved }) => ({ id, displayName, song, grade, approved });
const reject = reason => ({ ok: false, reason });
const duration = (s) => lengths[s.mode];
const recoveryWindow = 15 * 60 * 1000;
const viewerKey = ({channelId, userId}) => createHash('sha256').update(channelId + '/' + userId).digest('hex');

// The controller only decides admission. All scheduling, preemption and timekeeping
// belong here. An OBS acknowledgement means the card has actually finished loading.
function createCardShows({ initial = {}, save = () => {}, now = Date.now, schedule = setTimeout, cancel = clearTimeout,
  requestSettings = () => undefined, panelLocale = () => undefined,
  feedback = () => {}, history, journal, reload = ({spec}) => ({spec}),
  owner, redeem, playing, present, stop, online, stream = () => null, readyToShow = () => {}, changed = () => {} }) {
  // Only completed presentations count. Retain a bounded local ledger,
  // without audience identifiers, codes, titles, or artwork.
  const completed = (history?.load()?.entries || []).filter(e => e?.at >= now()-30*86400000);
  function outcome(item, state, position = 0, seconds = 0) {
    if (disposed || !item?.code) return;
    try { Promise.resolve(feedback(item.code,state,position,seconds,item.channel)).catch(() => {}); } catch {}
  }
  let settings = sanitize(defaults, initial);
  // Store only overrides. Saving another field must not turn a translated
  // suggestion into a permanent command, or rename an existing Twitch reward.
  let suggested = localizedDefaults(panelLocale(), requestSettings());
  const savedCommand = normalizeCommand(initial.chatCommand);
  if (savedCommand && !commandTaken(savedCommand, requestSettings())) settings.chatCommand = savedCommand;
  function effectiveSettings() {
    return {
      ...settings,
      chatCommand: settings.chatCommand || suggested.chatCommand,
      rewardTitle: settings.rewardTitle || suggested.rewardTitle,
    };
  }
  function refreshDefaults() {
    if (disposed) return;
    suggested = localizedDefaults(panelLocale(), requestSettings());
    notify();
  }
  let paused = false, active = null, wake, revision = 0, lastOwner = owner();
  let loadTimeoutId = ''; // Transient diagnostic only; the queued request and scheduling rules stay unchanged.
  let after = 0, cooldown = 0, lastBlocked = false;
  const hosts = new Set(), queue = [], listeners = new Set(), pending = new Set(), codes = new Set();
  const users = new Map(), seen = new Set();
  const checks = [], attempts = new Map();
  let previous = '', live = stream();
  let saved = journal?.load(), lastWrite = 0, recovered = false, disposed = false;
  let hasFile = !!saved;
  function forget() {
    saved = null;
    if (hasFile && journal.remove()) hasFile = false;
  }
  // Never persist a redemption, code, OAuth token, local asset path or raw viewer ID.
  // Interrupted point rewards already have a durable CANCELED decision in the Twitch bridge.
  function checkpoint(force) {
    if (!journal || saved || disposed || (!force && now() - lastWrite < 60000)) return;
    lastWrite = now();
    if (!settings.enabled || !lastOwner) return forget();
    const items = (active ? [active.item, ...queue] : queue)
      .filter(item => item.source === 'chat')
      .map(({displayName, approved, viewer, card}) => ({
        displayName, approved, viewer, spec: card.spec, art: !!card.portrait,
      }));
    const viewers = [...users].filter(([,until]) => until > now());
    if (!items.length && !viewers.length && !seen.size && cooldown <= now()) return forget();
    hasFile = true;
    if (!journal.save({ owner: lastOwner, live, at: lastWrite, items, viewers, seen: [...seen], cooldown })) {
      // A stale checkpoint could replay an item the streamer has since removed.
      forget();
    }
  }
  function recover() {
    if (!saved) return;
    if (!settings.enabled || !Number.isSafeInteger(saved.at) || saved.at > now() || now() - saved.at >= recoveryWindow) return forget();
    if (!lastOwner) return;
    if (lastOwner !== saved.owner || live !== saved.live || !Array.isArray(saved.items) ||
        !Array.isArray(saved.viewers) || !Array.isArray(saved.seen)) return forget();
    for (const mint of saved.seen) if (/^[a-f0-9]{32}$/.test(mint)) seen.add(mint);
    for (const entry of saved.viewers) {
      if (!Array.isArray(entry)) continue;
      const [key, until] = entry;
      if (/^[a-f0-9]{64}$/.test(key) && Number.isSafeInteger(until) && until > now() && until <= now() + 3600000) users.set(key, until);
    }
    if (Number.isSafeInteger(saved.cooldown) && saved.cooldown > now() && saved.cooldown <= now() + 600000) cooldown = saved.cooldown;
    for (const item of saved.items.slice(0,20)) {
      const s = item?.spec;
      if (s?.source !== 'audience' || s.sample !== false || !/^[a-f0-9]{32}$/.test(s.mintId) ||
          !grades.includes(s.grade) || typeof s.song !== 'string' || typeof item.displayName !== 'string' ||
          !/^[a-f0-9]{64}$/.test(item.viewer) || typeof item.art !== 'boolean') continue;
      try {
        const card = reload({spec: s, art: item.art});
        queue.push({ id: randomUUID(), mint: s.mintId, source: 'chat', viewer: item.viewer, card,
          displayName: item.displayName.slice(0,40), song: s.song, grade: s.grade, approved: item.approved === true });
      } catch { log.warn('原卡或立繪已不存在，略過這張秀卡。'); }
    }
    saved = null;
    if (queue.length) recovered = paused = true;
  }
  function reason() {
    if (!settings.enabled) return 'disabled';
    if (paused) return 'paused';
    if (playing()) return 'singing';
    if (hosts.size) return 'host';
    if (now() < after) return 'settling';
    if (!owner()) return 'unbound';
    if (!online()) return 'offline';
    if (active) return 'playing';
    if (now() < cooldown) return 'cooldown';
    return 'ready';
  }
  function snapshot() {
    return { settings: effectiveSettings(), defaultChatCommand: suggested.chatCommand,
      customChatCommand: !!settings.chatCommand, paused, recovered, reason: reason(), bound: !!owner(),
      ...(paused && loadTimeoutId && queue.some(item => item.id === loadTimeoutId) ? { loadTimedOut: true } : {}),
      queue: queue.map(view), active: active && view(active.item) };
  }
  function notify() {
    const state = snapshot(), key = JSON.stringify(state);
    checkpoint(key !== previous);
    if (key === previous) return;
    previous = key;
    changed(state);
    for (const fn of listeners) {
      try { Promise.resolve(fn(state)).catch(() => log.warn('秀卡狀態同步失敗')); }
      catch { log.warn('秀卡狀態同步失敗'); }
    }
  }
  const settling = new Set();
  function settle(item, success) {
    outcome(item, success ? 'shown' : 'removed');
    if (success) {
      const at = now();
      completed.push({ at, channel: lastOwner });
      while (completed.length > 50000 || completed[0]?.at < at-30*86400000) completed.shift();
      try { history?.save({ entries:completed }); } catch { log.warn('無法更新秀卡次數'); }
    }
    if (!item.settle) return;
    const task = Promise.resolve().then(() => item.settle(success))
      .catch(() => log.warn('秀卡點數需人工確認')).finally(() => settling.delete(task));
    settling.add(task);
  }
  function finish(requeue, success = false) {
    if (!active) return;
    const { session, item } = active;
    active = null;
    stop(session);
    if (requeue && !item.signal?.aborted) queue.unshift(item);
    else {
      if (success) {
        seen.add(item.mint);
        cooldown = now() + settings.globalSeconds * 1000;
      }
      settle(item, success);
    }
  }
  function clear() {
    loadTimeoutId = '';
    if (recovered) recovered = paused = false;
    revision++;
    finish(false);
    for (const item of queue.splice(0)) settle(item, false);
  }
  function ready(session) {
    if (active?.session !== session || active.visible) return;
    if (reason() !== 'playing' || owner() !== lastOwner) return tick();
    active.visible = true;
    active.until = now() + active.duration;
    readyToShow(session);
    outcome(active.item, 'playing');
    tick();
  }
  function tick() {
    if (disposed) return;
    cancel(wake);
    const start = stream();
    if (start !== live) {
      // Twitch may correct the start time back to an earlier timestamp while live.
      if (recovered || !live || !start || start > live + 60000) {
        clear();
        if (!saved) forget();
        users.clear();
        seen.clear();
        cooldown = 0;
      }
      live = start;
    }
    const currentOwner = owner();
    if (lastOwner !== currentOwner) {
      clear();
      if (!saved) forget();
      lastOwner = currentOwner;
      users.clear();
      seen.clear();
      cooldown = 0;
    }
    recover();
    const blocked = playing() || hosts.size > 0;
    if (!blocked && lastBlocked) after = Math.max(after, now() + 2000);
    lastBlocked = blocked;
    if (active) {
      if (reason() !== 'playing') finish(true);
      else if (now() >= active.until) {
        if (active.visible) finish(false, true);
        else {
          // No renderer could load this card. Stop instead of repeatedly
          // consuming points or cycling a broken source forever.
          loadTimeoutId = active.item.id;
          finish(true);
          paused = true;
          log.warn('OBS 練唱來源在 20 秒內未確認秀卡載入，已暫停佇列。');
        }
      }
    }
    if (reason() === 'ready') {
      const i = queue.findIndex(item => item.approved);
      if (i >= 0) {
        const item = queue.splice(i,1)[0];
        const session = randomUUID();
        active = { session, item, visible: false, duration: duration(settings), until: now() + 20000 };
        present({ session, card: item.card, displayName: item.displayName, duration: duration(settings), settings: effectiveSettings() }, () => ready(session));
      }
    }
    notify();
    if (saved || active || queue.length || after > now() || cooldown > now() || (settings.enabled && owner())) {
      const next = Math.min(...[active?.until, after, cooldown].filter(n => n > now()));
      wake = schedule(tick, Math.min(active ? 150 : queue.length ? 500 : 5000, next - now()));
      wake?.unref?.();
    }
  }
  function update(patch) {
    const next = sanitize(settings, patch);
    if (Object.hasOwn(patch, 'chatCommand')) {
      const command = normalizeCommand(patch.chatCommand);
      if (!command && patch.chatCommand !== '') throw Error(commandError('commandInvalid', panelLocale()));
      if (command && command !== DEFAULT_COMMAND && commandTaken(command, requestSettings()))
        throw Error(commandError('commandConflict', panelLocale()));
      next.chatCommand = command;
    }
    if (save(next) === false) throw Error('秀卡設定無法儲存。');
    if (patch.confirm === true && !settings.confirm) {
      // An audience prepare has not been presented until the source ACK is
      // accepted and readyToShow runs. Apply the new approval requirement to
      // that unshown item too, without consuming or refunding its request.
      if (active && !active.visible) {
        active.item.approved = false;
        // A due load timeout must still take its normal pause path in tick().
        if (now() < active.until) finish(true);
      }
      for (const item of queue) item.approved = false;
      if (Array.isArray(saved?.items)) {
        for (const item of saved.items) if (item && typeof item === 'object') item.approved = false;
        if (!journal.save(saved)) forget();
      }
    }
    settings = next;
    // Presentation settings and command spelling never change admission.
    // Don't discard a one-use code already redeemed during such an edit.
    const keys = Object.keys(patch);
    if (!keys.length || keys.some(k => !['mode', 'sound', 'chatCommand'].includes(k))) revision++;
    if (!settings.enabled) { clear(); paused = false; }
    tick();
    return snapshot();
  }
  function action({ action, id }) {
    if (action === 'clear') {
      loadTimeoutId = '';
      if (saved) forget();
      revision++;
      for (const item of queue.splice(0)) settle(item, false);
    }
    else if (action === 'pause') { loadTimeoutId = ''; paused = true; }
    else if (action === 'resume') { loadTimeoutId = ''; recovered = paused = false; }
    else if (action === 'stop') {
      if (active && active.item.id === id) finish(false);
    }
    else {
      const i = queue.findIndex(x => x.id === id);
      if (i < 0) throw Error('這筆秀卡已結束。');
      if (action === 'approve') queue[i].approved = true;
      else if (action === 'remove') settle(queue.splice(i,1)[0], false);
      else throw Error('未知操作。');
    }
    if (recovered && !queue.length) recovered = false;
    tick();
    return snapshot();
  }
  function gate(input) {
    if (disposed || !settings.enabled || paused) return 'disabled';
    if (!owner() || !/^\d+$/.test(input.channelId) || owner() !== 'twitch:' + input.channelId) return 'channel';
    if (!/^\d{1,25}$/.test(input.userId) || !['chat','points'].includes(input.source)) return 'identity';
    if (settings.trigger !== 'both' && settings.trigger !== input.source) return 'trigger';
    if (settings.subOnly && input.subscriber !== true) return 'subscriber';
    const viewer = viewerKey(input);
    if (now() < cooldown || (users.get(viewer) || 0) > now()) return 'cooldown';
    if (active?.item.viewer === viewer || queue.some(x => x.viewer === viewer)) return 'duplicate';
    return null;
  }
  function refusal(input, why) {
    if (owner() && owner() === 'twitch:' + input.channelId && !codes.has(input.code)) {
      const seconds = why === 'cooldown' ? Math.min(3600,Math.max(0,Math.ceil((Math.max(cooldown, users.get(viewerKey(input)) || 0)-now())/1000))) : 0;
      outcome({code:input.code,channel:owner()}, why, 0, seconds);
    }
    return reject(why);
  }
  async function submit(input) {
    const { userId, code } = input;
    if (typeof code !== 'string' || !/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return reject('code');
    if (typeof userId !== 'string' || typeof input.channelId !== 'string') return reject('identity');
    tick();
    const denial = gate(input);
    if (denial) return refusal(input,denial);
    if (queue.length + Number(!!active) + pending.size >= settings.maxQueue) return refusal(input,'full');
    if (pending.has(userId) || codes.has(code)) return reject('duplicate');
    // Budget invalid attempts too. Do not turn chat spam into Worker requests.
    const t = now();
    while (checks.length && checks[0] <= t - 60000) checks.shift();
    if (checks.length >= 6 || (attempts.get(userId) || 0) > t) return reject('rate');
    for (const map of [attempts, users]) for (const [k, end] of map) if (end <= t) map.delete(k);
    checks.push(t);
    attempts.set(userId, t + 5000);
    pending.add(userId);
    codes.add(code);
    const version = revision;
    const ref = {code,channel:owner()};
    const fail = why => { outcome(ref, why === 'shown' ? 'repeated' : why); return reject(why); };
    try {
      const card = await redeem(code, settings.minGrade);
      if (input.signal?.aborted) return fail('removed');
      if (revision !== version || gate(input)) return fail('changed');
      const s = card?.spec;
      if (s?.source !== 'audience' || s.sample !== false || !/^[a-f0-9]{32}$/.test(s.mintId)
          || grades.indexOf(s.grade) < grades.indexOf(settings.minGrade)) return fail('card');
      if (settings.once && (seen.has(s.mintId) || active?.item.mint === s.mintId || queue.some(x => x.mint === s.mintId))) return fail('shown');
      // Once admitted the proof has already been consumed. Long songs do not expire tickets.
      const viewer = viewerKey(input);
      users.set(viewer, now() + settings.personalSeconds * 1000);
      queue.push({ ...ref, id: randomUUID(), mint: s.mintId, card, viewer, source: input.source, settle: input.settle, signal: input.signal,
        displayName: String(input.displayName || '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0,40),
        song: s.song, grade: s.grade, approved: !settings.confirm });
      outcome(ref, settings.confirm ? 'approval' : playing() ? 'singing' : !online() ? 'offline' : 'queued', queue.length);
      tick();
      return { ok: true };
    } catch (e) { return fail(e.status === 422 ? 'card' : 'invalid'); }
    finally { pending.delete(userId); codes.delete(code); }
  }
  if (saved) tick();
  return {
    refusal,
    countShows: (from,to) => completed.filter(e => e.channel === owner() && e.at >= from && e.at < to).length,
    sessionStart: () => stream() || null,
    matchesChannel: id => owner() === 'twitch:' + id,
    settings: effectiveSettings, refreshDefaults, snapshot, update, action, submit, tick,
    cancelUnshown(signal) {
      if (!signal?.aborted) return;
      if (active?.item.signal === signal) {
        if (active.visible) return; // Don't interrupt an already visible performance or rewrite its history.
        finish(false);
      } else {
        const i = queue.findIndex(item => item.signal === signal);
        if (i < 0) return;
        settle(queue.splice(i,1)[0], false);
      }
      tick();
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    host(id, busy) { if (busy) hosts.add(id); else hosts.delete(id); tick(); },
    result() { after = Math.max(after, now() + 4000); tick(); },
    practiceFramePlaying() {
      if (disposed || !settings.enabled || !online()) return;
      // Real main playback already owns this gate. Only catch a still-active
      // presentation now; do not keep refreshing timers during a normal song.
      if (playing()) { if (active) tick(); return; }
      const t = now();
      const quiet = after <= t;
      // The broadcast has already removed any audience card at the source,
      // even if its clock was out of sync with the authoritative main player. Reuse
      // the existing settling/requeue rule instead of fulfilling an unseen
      // remainder. A continuing frame stream extends the quiet window; it
      // must not trigger repeated loads or reschedule a timer for every frame.
      after = Math.max(after, t + 2000);
      if (active || quiet) tick();
    },
    offline(session) { if (active?.session === session) finish(true); tick(); },
    async dispose() {
      cancel(wake);
      if (owner() === lastOwner && live === stream()) checkpoint(true);
      else forget();
      disposed = true;
      clear();
      paused = true;
      listeners.clear();
      await Promise.allSettled([...settling]);
    },
  };
}

let installed;
function getCardShows() { return installed; }
function installCardShows(deps) {
  const store = createJsonStore({ file: path.join(dataDir, 'practice-card-shows.json'), label: '觀眾秀卡', logger: log,
    defaultValue: () => ({ ...defaults }), serialize: s => s, deserialize: s => s,
    validate: s => s && typeof s.enabled === 'boolean' });
  const journal = createJsonStore({ file: path.join(dataDir, 'practice-card-queue.json'), label: '秀卡佇列', logger: log,
    mode: 0o600, retainPreviousBackup: false });
  const history = createJsonStore({file:path.join(dataDir,'practice-show-totals.json'),label:'秀卡計數',logger:log,
    defaultValue:()=>({entries:[]}),validate:x=>Array.isArray(x?.entries)});
  installed = createCardShows({ ...deps, history, initial: store.load(), save: s => store.save(s), journal,
    reload: data => require('./practice-cards').getPracticeCards().showCard(data) });
  return installed;
}
module.exports = { createCardShows, getCardShows, installCardShows };
