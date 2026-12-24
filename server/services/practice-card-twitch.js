'use strict';

const path = require('path');
const { dataDir } = require('../utils/app-paths');
const { createJsonStore } = require('./json-store');
const log = require('../utils/logger').createLogger('CardTwitch');

const validId = id => typeof id === 'string' && /^[1-9]\d*$/.test(id);
const validCode = code => /^[A-HJ-NP-Z2-9]{8}$/.test(code);
const normalize = value => String(value || '').normalize('NFKC').trim().toUpperCase();
const fail = reason => ({ ok: false, reason });
const pointMode = s => s.enabled && !s.subOnly && ['both', 'points'].includes(s.trigger);
const name = value => String(value || '觀眾').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 64);
let installed;

function install(twitch, {
  shows = require('./practice-card-shows').getCardShows(),
  directory = dataDir,
} = {}) {
  const store = createJsonStore({
    file: path.join(directory, 'practice-card-reward.json'), label: '秀卡點數', logger: log,
    defaultValue: () => ({}), mode: 0o600, retainPreviousBackup: false,
    validate: d => d && typeof d === 'object' && !Array.isArray(d),
  });
  const saved = store.load();
  let reward = saved.reward || null;
  // No codes or user names on disk. Anything left queued by an interrupted
  // desktop session is refundable. A completed show keeps its FULFILLED decision.
  const pending = new Map(Object.entries(saved.pending || {}));
  const active = new Map();
  const save = () => store.save({ reward, pending: Object.fromEntries(pending) });
  let stopped = false, synced, retry, tail = Promise.resolve();
  // Redemptions may have been missed: set when the subscription drops, cleared
  // only once the unfulfilled list was read. Independent of the pause state.
  let missed = true, gone;
  function serial(fn) {
    const task = tail.then(fn);
    tail = task.catch(() => {});
    return task;
  }
  const broadcaster = () => String(twitch.auth?.userId || '');
  const owns = () => reward && validId(reward.channelId) && reward.channelId === broadcaster()
    && reward.id && reward.id !== twitch.rewardSettings?.rewardId;
  function canOpen() {
    const { settings, paused, bound } = shows.snapshot();
    return !stopped && twitch.rewardSubscriptionReady && bound && !paused &&
      shows.matchesChannel(reward.channelId) &&
      pointMode(settings) && settings.rewardTitle === reward.title;
  }
  function later() {
    if (retry || stopped) return;
    retry = setTimeout(() => { retry = null; void sync(); }, 30000);
    retry.unref?.();
  }
  async function sendDecision(id) {
    if (!pending.has(id) || active.has(id) || !owns()) return;
    const entry = pending.get(id);
    const { rewardId, status } = entry;
    twitch.seenRedemptions.set(id, Date.now());
    const result = await twitch.updateRewardRedemptionStatus({ id, rewardId }, status);
    if (!result?.confirmed)
      throw Object.assign(Error('秀卡點數尚未確認。'), { unknown: result?.status === 'UNKNOWN' });
    if (result.status !== status) log.warn('秀卡點數已在外部結案，請至 Twitch 核對。');
    pending.delete(id);
    if (!save()) {
      pending.set(id, entry);
      throw Error('秀卡點數無法儲存。');
    }
  }
  function settlement(id, rewardId, signal) {
    let decision;
    return success => {
      if (signal.aborted) return Promise.resolve(); // Already resolved by Twitch.
      if (!decision) {
        active.delete(id);
        if (stopped && !pending.has(id)) return Promise.resolve();
        pending.set(id, { rewardId, status: success ? 'FULFILLED' : 'CANCELED' });
        if (!save()) log.warn('秀卡點數無法保存，請至 Twitch 核對。');
        decision = serial(() => sendDecision(id)).catch(() => {
          log.warn('秀卡點數結算暫時失敗，將自動重試。');
          later();
        });
      }
      return decision;
    };
  }
  async function chat(event) {
    const text = normalize(event?.message?.text);
    if (!/^!秀卡(?:\s|$)/.test(text)) return false;
    const settings = shows.settings();

    // Twitch mirrors reward text in channel.chat.message. Never treat it as a
    // second free request. A shared-chat neighbour cannot redeem here either.
    const channelId = event.broadcaster_user_id;
    const userId = event.chatter_user_id;
    const code = text.slice(3).trim();
    if (stopped || event.channel_points_custom_reward_id || event.channel_points_animation_id ||
        (event.source_broadcaster_user_id && event.source_broadcaster_user_id !== channelId) ||
        !validId(channelId) ||
        broadcaster() !== channelId || !validId(userId) || !validCode(code)) return true;
    const subscriber = userId === channelId || (Array.isArray(event.badges) &&
      event.badges.some(b => b?.set_id === 'subscriber' || b?.set_id === 'founder'));
    const blocked = !settings.enabled ? 'disabled' : !['both','chat'].includes(settings.trigger)
      ? 'trigger' : settings.subOnly && !subscriber ? 'subscriber' : null;
    if (blocked) {
      shows.refusal?.({code,channelId,userId},blocked);
      return !!settings.enabled;
    }
    try {
      await shows.submit({ source: 'chat', code, userId, channelId, subscriber, displayName: name(event.chatter_user_name) });
    } catch { log.warn('聊天室秀卡暫時無法送出。'); }
    return true;
  }
  async function redeem(event) {
    // A matching title alone never authorizes touching someone else's reward.
    if (!owns() || event?.reward?.id !== reward.id || event.broadcaster_user_id !== reward.channelId) return false;
    const id = event.id;
    if (!id || String(event.status).toUpperCase() !== 'UNFULFILLED' ||
        pending.has(id) || twitch.seenRedemptions.has(id)) return true;
    twitch.seenRedemptions.set(id, Date.now());
    const request = new AbortController();
    const settle = settlement(id, reward.id, request.signal);
    const code = normalize(event.user_input).replace(/^!秀卡\s+/, '');
    const userId = event.user_id;
    // Point events have no subscriber badge. Sub-only mode accepts chat only.
    if (canOpen() && event.reward.title === reward.title && validCode(code) && validId(userId)) {
      active.set(id, request);
      pending.set(id, { rewardId: reward.id, status: 'CANCELED' });
      try {
        if (save() && (await shows.submit({
          source: 'points', code, userId, channelId: reward.channelId, subscriber: false,
          displayName: name(event.user_name), settle, signal: request.signal,
        }))?.ok) return true;
      } catch { log.warn('秀卡排隊失敗，將嘗試退點。'); }
    }
    await settle(false);
    return true;
  }

  // EventSub can deliver a moderator's refund before the add, during code
  // lookup, while queued, or after OBS has already shown the card.
  function canceled(event) {
    if (stopped || !owns() || event?.broadcaster_user_id !== reward.channelId ||
        event.reward?.id !== reward.id || typeof event.id !== 'string' || !event.id) return false;
    const id = event.id, request = active.get(id);
    twitch.seenRedemptions.set(id, Date.now());
    if (!request) return true; // Duplicate, our own settlement, or an add still in transit.
    request.abort();
    active.delete(id);
    pending.delete(id);
    if (!save()) log.warn('秀卡點數無法保存，請至 Twitch 核對。');
    shows.cancelUnshown?.(request.signal);
    return true;
  }

  const endpoint = channel => '/channel_points/custom_rewards?broadcaster_id=' + channel;
  const byId = () => endpoint(reward.channelId) + '&id=' + encodeURIComponent(reward.id);
  async function reconcile() {
    if (!owns()) { synced = undefined; return; }
    const open = !!canOpen();
    const shouldSync = synced !== open;
    const decisions = [...pending.keys()].filter(id => !active.has(id));
    const shouldLookup = () => missed && twitch.rewardSubscriptionReady && gone !== reward;
    if (!shouldSync && !shouldLookup() && !decisions.length) return;
    await twitch.requireRedemptionAuthorization();
    if (!owns()) return;
    // One unresolved redemption must not block other refunds, even when the
    // reward has since been removed or cannot be paused.
    for (const id of decisions) {
      try { await sendDecision(id); }
      catch { log.warn('秀卡點數尚未結案，稍後重試。'); later(); }
    }
    if (shouldSync) {
      const res = await twitch.helix(byId(), { method: 'PATCH', body: { is_paused: !open } });
      if (res.status === 404) { gone = reward; synced = open; log.warn('找不到專屬秀卡獎勵，請重新建立。'); return; }
      if (!res.ok) throw Error('reward');
      gone = null;
      synced = open;
      missed = true;
    }
    if (stopped || !shouldLookup() || !owns()) return;
    // Refund missed redemptions on reconnect. Do not replay old codes.
    const url = '/channel_points/custom_rewards/redemptions?' + new URLSearchParams({
      broadcaster_id: reward.channelId, reward_id: reward.id, status: 'UNFULFILLED', first: '50',
    });
    // Cleared first, so a drop while the request is in flight asks again.
    missed = false;
    let items;
    try {
      const res = await twitch.helix(url, { method: 'GET' });
      if (res.status === 404) { gone = reward; log.warn('找不到專屬秀卡獎勵，請重新建立。'); return; }
      if (!res.ok) throw Error('lookup');
      items = (await res.json()).data;
      if (!Array.isArray(items)) throw Error('lookup');
    } catch (e) { missed = true; throw e; }
    // Record every refund before sending any: one failure must not lose the rest.
    const found = [];
    for (const item of items) {
      if (!item.id || active.has(item.id) || pending.has(item.id) || twitch.seenRedemptions.has(item.id) || !owns()) continue;
      twitch.seenRedemptions.set(item.id, Date.now());
      pending.set(item.id, { rewardId: reward.id, status: 'CANCELED' });
      found.push(item.id);
    }
    if (found.length && !save()) log.warn('秀卡點數無法保存，請至 Twitch 核對。');
    for (const id of found) {
      try { await sendDecision(id); }
      catch { log.warn('秀卡點數尚未結案，稍後重試。'); later(); }
    }
  }
  // Once a reward is deleted, Twitch no longer reports its open redemptions, so
  // they can never be confirmed. List only those it says it cannot find.
  async function findOrphans() {
    const ids = [];
    for (const id of [...pending.keys()]) {
      if (active.has(id)) continue;
      try { await sendDecision(id); }
      catch (e) { if (e?.unknown) ids.push(id); }
    }
    return ids;
  }
  function sync() {
    // Note the drop when it is reported. A quick reconnect can be over before
    // a queued reconcile gets to run.
    if (!twitch.rewardSubscriptionReady) missed = true;
    if (!reward || stopped) return Promise.resolve();
    return serial(reconcile).catch(() => {
      log.warn('秀卡點數同步失敗，請確認 Twitch 管理權限。');
      later();
    });
  }
  async function create({ title, cost } = {}) {
    title = typeof title === 'string' ? title.trim() : '';
    if (!title || title.length > 45 || !Number.isInteger(cost) || cost < 1 || cost > 1000000)
      return fail('請填寫 45 字以內的獎勵名稱與有效點數。');
    if (stopped || !twitch.rewardSubscriptionReady || !validId(broadcaster()))
      return fail('請先連接 Twitch 並授權頻道點數。');
    if (shows.snapshot().bound && !shows.matchesChannel(broadcaster()))
      return fail('發卡綁定與目前的 Twitch 頻道不同，請先切換至相同帳號。');
    if (reward && !owns()) return fail('請連回原本建立秀卡獎勵的頻道。');
    if (title === twitch.rewardSettings?.title || (reward && reward.id === twitch.rewardSettings?.rewardId))
      return fail('秀卡獎勵不能和點歌獎勵相同。');
    const channelId = broadcaster();
    await twitch.requireRedemptionAuthorization();
    if (broadcaster() !== channelId) return fail('Twitch 身分已變更。');
    const body = {
      title, cost, is_user_input_required: true, should_redemptions_skip_request_queue: false,
      prompt: '貼上收藏卡冊的 8 碼秀卡碼，演唱結束後依序展示。',
    };
    let res, orphans = [];
    if (reward) res = await twitch.helix(byId(), { method: 'PATCH', body: { ...body, is_enabled: true, is_paused: true } });
    if (!res || res.status === 404) {
      if (res && broadcaster() === channelId) orphans = await findOrphans();
      if (broadcaster() !== channelId || pending.size > orphans.length) return fail('請先核對原有秀卡獎勵與未結點數。');
      // Twitch titles are unique. Never adopt a same-named manual reward.
      res = await twitch.helix(endpoint(channelId), { method: 'POST', body: { ...body, is_enabled: false } });
    }
    if (!res.ok) return fail('無法同步秀卡獎勵，請確認點數管理權限及名稱是否重複。');
    const id = (await res.json())?.data?.[0]?.id;
    if (!id || id === twitch.rewardSettings?.rewardId) return fail('無法確認秀卡專屬獎勵。');
    const kept = orphans.map(key => [key, pending.get(key)]);
    for (const key of orphans) pending.delete(key);
    reward = { id, channelId, title, cost };
    synced = undefined;
    if (!save()) { reward = null; for (const [key, entry] of kept) pending.set(key, entry); return fail('無法儲存專屬獎勵，已暫停開放。'); }
    if (!owns()) return fail('Twitch 身分已變更。');
    const enabled = await twitch.helix(byId(), { method: 'PATCH', body: { is_enabled: true, is_paused: true } });
    if (!enabled.ok) return fail('無法啟用秀卡獎勵，請稍後再試。');
    if (orphans.length) log.warn(`原秀卡獎勵已不存在，${orphans.length} 筆點數無法確認，請至 Twitch 核對。`);
    await reconcile();
    return { ok: true, ...(orphans.length ? { unconfirmed: orphans.length } : {}) };
  }
  const previous = twitch.chatInterceptor;
  twitch.setChatInterceptor(async event => await twitch.runInterceptor(previous, '聊天', event) || chat(event));
  twitch.addRedemptionInterceptor(redeem);
  twitch.onCardRedemptionCanceled = canceled;
  const unsubscribe = shows.onChange(sync);
  installed = {
    sync,
    create: input => serial(() => create(input)).catch(() => fail('無法同步秀卡獎勵，請確認 Twitch 連線與管理權限。')),
    shutdown() {
      stopped = true;
      if (twitch.onCardRedemptionCanceled === canceled) twitch.onCardRedemptionCanceled = null;
      unsubscribe();
      clearTimeout(retry);
      active.clear();
      return serial(reconcile);
    },
  };
  return installed;
}
module.exports = {
  install,
  createShowReward: input => installed ? installed.create(input) : Promise.resolve(fail('尚未連接 Twitch。')),
};
