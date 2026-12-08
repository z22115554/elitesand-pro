const path = require('path');
const { dataDir } = require('../utils/app-paths');
const { createJsonStore } = require('./json-store');
const { pauseAndRefundReward } = require('./retired-event-cleanup');
const { createLogger } = require('../utils/logger');
const { catalogs, DEFAULT_LOCALE } = require('../../public/js/i18n');

const defaults = { volume: 15, duration: 15, cooldown: 30, enabled: false, cost: 100, rewardId: '', broadcasterId: '' };
const log = createLogger('ChristmasReward');

function cleanSettings(raw, base) {
  const number = (key, min, max) => Number.isFinite(raw?.[key])
    ? Math.min(max, Math.max(min, Math.round(raw[key]))) : base[key];
  return {
    ...base,
    volume: number('volume', 0, 100),
    duration: number('duration', 1, 120),
    cooldown: number('cooldown', 0, 3600),
    cost: number('cost', 1, 1000000),
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : base.enabled,
  };
}

function createChristmasReward({ twitch, isActive, trigger, getLocale = () => DEFAULT_LOCALE, canReceiveRedemptions = () => true, publish = () => {}, directory = dataDir, timers = globalThis }) {
  const store = createJsonStore({
    file: path.join(directory, 'christmas-candle.json'), label: '平安夜設定',
    defaultValue: () => ({}), validate: (doc) => doc && typeof doc === 'object', logger: log,
  });
  const saved = store.load();
  let settings = cleanSettings(saved, {
    ...defaults, rewardId: String(saved.rewardId || ''), broadcasterId: String(saved.broadcasterId || ''),
  });
  const pending = new Map(Object.entries(saved.pending || {}));
  let status = 'idle';
  let queue = Promise.resolve();
  let retryTimer = null;
  let stopped = false;
  let readyReward = '';
  let closing = false;

  const save = () => store.save({ ...settings, pending: Object.fromEntries(pending) });
  const snapshot = () => {
    const { volume, duration, cooldown, enabled, cost } = settings;
    return { volume, duration, cooldown, enabled, cost, status };
  };

  function serialized(work) {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  }

  function retry() {
    if (stopped || retryTimer) return;
    retryTimer = timers.setTimeout(() => { retryTimer = null; void sync(); }, 20000);
    retryTimer?.unref?.();
  }

  async function settle(id, decision) {
    const result = await twitch.updateRewardRedemptionStatus({ id, rewardId: decision.rewardId }, decision.status);
    if (!result?.confirmed) throw new Error('尚未確認兌換結算');
    pending.delete(id);
    if (!save()) {
      pending.set(id, decision);
      throw new Error('無法儲存兌換結算');
    }
  }

  function setStatus(next) {
    status = next;
    publish(snapshot());
  }

  async function openReward(broadcaster, broadcasterId) {
    const title = (catalogs[getLocale()] || catalogs[DEFAULT_LOCALE])['christmas.candle'];
    const body = { title, cost: settings.cost, is_enabled: true, is_paused: false, should_redemptions_skip_request_queue: false };
    const endpoint = `/channel_points/custom_rewards?broadcaster_id=${broadcaster}`;
    const rewardUrl = () => `${endpoint}&id=${encodeURIComponent(settings.rewardId)}`;
    let response;
    if (settings.rewardId) {
      response = await twitch.helix(rewardUrl(), { method: 'PATCH', body });
    }
    if (!response || response.status === 404) {
      // 先建立暫停的獎勵，識別碼成功落盤後才開放兌換。
      response = await twitch.helix(endpoint, { method: 'POST', body: { ...body, is_paused: true } });
      if (!response.ok) throw new Error(`建立平安夜兌換項目失敗（${response.status}）`);
      const id = (await response.json()).data?.[0]?.id;
      if (!id) throw new Error('找不到平安夜兌換項目識別碼');
      settings = { ...settings, rewardId: id, broadcasterId };
      if (!save()) throw new Error('無法儲存平安夜兌換項目識別碼');
      response = await twitch.helix(rewardUrl(), { method: 'PATCH', body });
    }
    if (!response.ok || !save()) throw new Error('無法同步平安夜兌換項目');
    readyReward = settings.rewardId;
  }

  async function reconcile({ force = false } = {}) {
    if (stopped) return false;
    const enabled = !closing && isActive() && settings.enabled;
    const canOpen = enabled && canReceiveRedemptions();
    const nextStatus = enabled ? (canOpen ? 'ready' : 'waiting') : settings.rewardId ? 'paused' : 'idle';
    if (!force && !pending.size && status === nextStatus) return true;
    try {
      if (enabled || settings.rewardId || pending.size) {
        await twitch.requireRedemptionAuthorization();
        const broadcasterId = String(twitch.auth.userId);
        if (settings.broadcasterId && settings.broadcasterId !== broadcasterId) throw new Error('請連回建立平安夜兌換項目的頻道');
        const broadcaster = encodeURIComponent(broadcasterId);
        for (const [id, decision] of pending) await settle(id, decision);
        if (settings.rewardId && !['paused', 'waiting'].includes(status) && (!readyReward || !canOpen)) {
          await pauseAndRefundReward(twitch, broadcaster, settings.rewardId, () => stopped);
        }
        if (canOpen && !closing && canReceiveRedemptions()) {
          if (!readyReward || force) await openReward(broadcaster, broadcasterId);
        } else {
          readyReward = '';
          if (enabled) retry();
        }
      }
      setStatus(nextStatus === 'ready' && !readyReward ? 'waiting' : nextStatus);
      return true;
    } catch (error) {
      readyReward = '';
      setStatus('error');
      log.warn(`平安夜兌換同步稍後重試：${error.message}`);
      retry();
      return false;
    }
  }

  let syncInFlight = null;
  function sync() {
    if (!syncInFlight) syncInFlight = serialized(reconcile).finally(() => { syncInFlight = null; });
    return syncInFlight;
  }

  function configure(input) {
    return serialized(async () => {
      const previous = settings;
      settings = cleanSettings(input, settings);
      if (!save()) {
        settings = previous;
        return { ok: false };
      }
      if (settings.enabled !== previous.enabled || settings.cost !== previous.cost || status === 'error') {
        await reconcile({ force: true });
      }
      return { ok: true, settings: snapshot() };
    });
  }

  async function handleRedemption(event, fallbackId) {
    const rewardId = String(event?.reward?.id || '');
    if (!rewardId || rewardId !== settings.rewardId) return false;
    const id = String(event.id || fallbackId || '');
    if (!id || (event.status && !/^unfulfilled$/i.test(event.status))) return true;
    await serialized(async () => {
      let decision = pending.get(id);
      if (!decision) {
        // 重送的通知可能在前一個結算後才抵達，先確認仍待處理。
        const query = new URLSearchParams({ broadcaster_id: twitch.auth.userId, reward_id: rewardId, id });
        let accepted = false;
        try {
          const check = await twitch.helix(`/channel_points/custom_rewards/redemptions?${query}`);
          if (!check.ok) throw new Error('無法確認兌換');
          const redemption = (await check.json()).data?.find((entry) => entry.id === id);
          if (!/^unfulfilled$/i.test(redemption?.status || '')) return;
          accepted = !closing && settings.enabled && readyReward === rewardId && isActive() && canReceiveRedemptions()
            && trigger(event.user_name || event.user_login || '').ok;
        } catch (error) { log.warn(`平安夜兌換處理失敗：${error.message}`); }
        decision = { rewardId, status: accepted ? 'FULFILLED' : 'CANCELED' };
        pending.set(id, decision);
        save();
      }
      try { await settle(id, decision); }
      catch (error) { log.warn(`平安夜兌換結算稍後重試：${error.message}`); retry(); }
    });
    return true;
  }

  return {
    snapshot, configure, handleRedemption, sync,
    async shutdown() {
      closing = true;
      try { await serialized(() => reconcile({ force: true })); }
      finally { stopped = true; timers.clearTimeout(retryTimer); }
    },
    stop() { stopped = true; timers.clearTimeout(retryTimer); },
  };
}

module.exports = { createChristmasReward };
