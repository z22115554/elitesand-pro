'use strict';

const fs = require('fs');
const path = require('path');
const { createLogger } = require('../utils/logger');
const { dataDir } = require('../utils/app-paths');
const log = createLogger('RetiredEvents');
const ID = /^[a-z0-9-]{8,80}$/i;
const RETRY_BASE_MS = 20000;
const RETRY_MAX_MS = 5 * 60 * 1000;

function isPermanentAuthError(twitch, error) {
  if (error?.permanentAuthFailure) return true;
  if (error?.code === 'TWITCH_AUTH_INVALID' || error?.code === 'TWITCH_SCOPE_MISSING') return true;
  if (twitch?.authNeedsReauth) return true;
  if (twitch?.connectionState === 'authorization_required' || twitch?.connectionState === 'disabled') return true;
  return false;
}

function isTwitchDisconnected(twitch) {
  if (typeof twitch?.status !== 'function') return false;
  const s = twitch.status();
  return !!(s && (s.connected === false || s.authorized === false));
}

function readArchive(file) {
  for (const candidate of [file, `${file}.last-good`]) {
    try {
      if (fs.statSync(candidate).size > 16 * 1024 * 1024) continue;
      const doc = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (Number(doc?.schemaVersion || 0) > 1) return null;
      return doc;
    } catch (error) {
      if (error.code !== 'ENOENT') log.warn(`活動紀錄暫時無法讀取：${path.basename(candidate)}`);
    }
  }
  return null;
}

function retiredRewardIds(directory = dataDir) {
  const cauldron = readArchive(path.join(directory, 'halloween-cauldron.json'));
  const fx = readArchive(path.join(directory, 'halloween-interactions.json'));
  return [...new Set([
    ...['candy', 'ghost', 'bat', 'pumpkin', 'witch'].map(key => cauldron?.rewardIds?.[key]),
    fx?.settings?.rewards?.treat?.rewardId, fx?.settings?.rewards?.trick?.rewardId,
    fx?.settings?.prank?.rewardId,
  ].filter(value => typeof value === 'string' && ID.test(value)))];
}

async function pauseAndRefundReward(twitch, broadcaster, rewardId, isStopped = () => false,
    refund = (id, rewardId) => twitch.updateRewardRedemptionStatus({ id, rewardId }, 'CANCELED')) {
  if (isStopped()) return;
  const query = `broadcaster_id=${broadcaster}&id=${encodeURIComponent(rewardId)}`;
  const paused = await twitch.helix(`/channel_points/custom_rewards?${query}`, {
    method: 'PATCH', body: { is_paused: true },
  });
  if (paused.status === 404) return; // It was already removed upstream.
  if (!paused.ok) throw new Error(`暫停已到期獎勵失敗（${paused.status}）`);
  let cursor = '';
  const seen = new Set();
  const pending = new Set();
  do {
    if (isStopped()) return;
    const response = await twitch.helix(`/channel_points/custom_rewards/redemptions?broadcaster_id=${broadcaster}&reward_id=${encodeURIComponent(rewardId)}&status=UNFULFILLED&first=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`);
    if (!response.ok) throw new Error(`讀取已到期兌換失敗（${response.status}）`);
    const page = await response.json();
    if (!Array.isArray(page?.data)) throw new Error('已到期兌換回應格式錯誤');
    for (const redemption of page.data) {
      if (isStopped()) return;
      if (typeof redemption.id !== 'string' || !ID.test(redemption.id)) throw new Error('無效的兌換識別碼');
      pending.add(redemption.id);
    }
    cursor = String(page.pagination?.cursor || '');
    if (cursor && (seen.has(cursor) || seen.size >= 100)) throw new Error('已到期兌換分頁異常');
    if (cursor) seen.add(cursor);
  } while (cursor);
  // Enumerate before changing status so cancellation cannot move the next
  // page underneath a cursor in the filtered UNFULFILLED result set.
  for (const id of pending) {
    if (isStopped()) return;
    const result = await refund(id, rewardId);
    if (!result?.confirmed) throw new Error('已到期兌換結算狀態尚未確認');
  }
}

function createRetiredEventCleanup({ twitch, directory = dataDir, timers = globalThis }) {
  const ids = new Set(retiredRewardIds(directory));
  const refunds = new Map();
  let inFlight = null, timer = null, stopped = false, retryAttempt = 0;
  let completedFor, waitingAuth, activeAuth, rerun = false, failures = 0;
  const user = () => twitch?.auth?.userId;
  const blocked = () => twitch?.authNeedsReauth || (waitingAuth && waitingAuth === twitch.auth);

  function clearTimer() {
    if (timer != null) timers.clearTimeout(timer);
    timer = null;
  }

  function retry() {
    if (stopped || timer != null || !ids.size || blocked() || isTwitchDisconnected(twitch)) return;
    const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** retryAttempt++));
    timer = timers.setTimeout(() => {
      timer = null;
      if (inFlight) rerun = true;
      else run();
    }, delay);
    timer?.unref?.();
  }

  function refund(owner, id, rewardId) {
    const key = JSON.stringify([owner, rewardId, id]);
    if (!refunds.has(key)) {
      const action = twitch.updateRewardRedemptionStatus({ id, rewardId }, 'CANCELED', owner);
      refunds.set(key, Promise.resolve(action).finally(() => refunds.delete(key)));
    }
    return refunds.get(key);
  }

  function failed(error, owner, auth) {
    if (stopped || owner !== user()) return;
    failures++;
    completedFor = undefined;
    if (isPermanentAuthError(twitch, error)) {
      if (auth !== twitch.auth && !twitch.authNeedsReauth && error.code !== 'TWITCH_SCOPE_MISSING') {
        retry();
        return;
      }
      waitingAuth = twitch.auth;
      clearTimer();
      retryAttempt = 0;
      log.warn('已到期活動清理暫停，等待重新連接 Twitch');
    } else {
      log.warn('已到期活動清理暫時未完成，稍後重試');
      retry();
    }
  }

  async function reconcile(owner) {
    const version = failures;
    const stale = () => stopped || owner !== user() || blocked();
    await twitch.requireRedemptionAuthorization();
    if (stale()) return;
    const broadcaster = encodeURIComponent(owner);
    for (const rewardId of ids) {
      if (stale()) return;
      await pauseAndRefundReward(twitch, broadcaster, rewardId, stale,
        (id, reward) => refund(owner, id, reward));
    }
    // A concurrent live redemption can fail after this scan took its snapshot.
    if (!stale() && failures === version) {
      retryAttempt = 0;
      completedFor = owner;
    }
  }

  function run() {
    const owner = user();
    if (stopped || !ids.size || !owner || blocked() || isTwitchDisconnected(twitch)) {
      clearTimer();
      retryAttempt = 0;
      return Promise.resolve();
    }
    if (inFlight) {
      if (activeAuth !== twitch.auth) rerun = true;
      return inFlight;
    }
    if (completedFor === owner) return Promise.resolve();
    clearTimer();
    waitingAuth = null;
    const auth = activeAuth = twitch.auth;
    inFlight = reconcile(owner).catch(error => failed(error, owner, auth)).finally(() => {
      inFlight = activeAuth = null;
      if (rerun) {
        rerun = false;
        return run();
      }
    });
    return inFlight;
  }

  async function handleRedemption(event, fallbackId) {
    const rewardId = String(event?.reward?.id || '');
    if (!ids.has(rewardId)) return false;
    const owner = user(), auth = twitch.auth;
    if (stopped || !owner || blocked() || (event.broadcaster_user_id && event.broadcaster_user_id !== owner)) return true;
    if (event.status && !/^unfulfilled$/i.test(event.status)) return true;
    const id = String(event.id || fallbackId || '');
    if (!ID.test(id)) return true;
    try {
      const result = await refund(owner, id, rewardId);
      if (!result?.confirmed) throw new Error('已到期兌換結算狀態尚未確認');
    } catch (error) {
      failed(error, owner, auth);
    }
    return true;
  }

  return {
    run, handleRedemption, start: retry,
    onTwitchStatus(status) {
      if (!status.authorized) {
        clearTimer();
        completedFor = undefined;
        return;
      }
      if (status.connected || (waitingAuth && waitingAuth !== twitch.auth)) return run();
    },
    stop() { stopped = true; clearTimer(); retryAttempt = 0; },
    hasRewards: () => ids.size > 0,
  };
}

module.exports = { retiredRewardIds, createRetiredEventCleanup, pauseAndRefundReward };
