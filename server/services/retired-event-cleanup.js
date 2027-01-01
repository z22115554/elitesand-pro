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
  return /授權已失效|沒有可更新的 Twitch 授權|授權忠誠點數管理權限|Invalid refresh token/i.test(String(error?.message || ''));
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

async function pauseAndRefundReward(twitch, broadcaster, rewardId, isStopped = () => false) {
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
    const result = await twitch.updateRewardRedemptionStatus({ id, rewardId }, 'CANCELED');
    if (!result?.confirmed) throw new Error('已到期兌換結算狀態尚未確認');
  }
}

function createRetiredEventCleanup({ twitch, directory = dataDir, timers = globalThis }) {
  const ids = new Set(retiredRewardIds(directory));
  let inFlight = null, timer = null, complete = false, stopped = false, retryAttempt = 0;

  function clearTimer() {
    if (timer) timers.clearTimeout(timer);
    timer = null;
  }

  function retry() {
    if (stopped || timer || !ids.size || twitch?.authNeedsReauth || isTwitchDisconnected(twitch)) return;
    const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** retryAttempt));
    retryAttempt += 1;
    timer = timers.setTimeout(() => { timer = null; run(); }, delay);
    timer?.unref?.();
  }

  async function reconcile() {
    await twitch.requireRedemptionAuthorization();
    const broadcaster = encodeURIComponent(twitch.auth.userId);
    for (const rewardId of ids) {
      await pauseAndRefundReward(twitch, broadcaster, rewardId, () => stopped);
    }
    retryAttempt = 0;
    complete = !stopped;
  }

  function run() {
    if (stopped || complete || !ids.size) return Promise.resolve();
    if (twitch?.authNeedsReauth || isTwitchDisconnected(twitch)) {
      clearTimer();
      retryAttempt = 0;
      return Promise.resolve();
    }
    if (inFlight) return inFlight;
    clearTimer();
    inFlight = reconcile().catch(error => {
      if (isPermanentAuthError(twitch, error)) {
        retryAttempt = 0;
        log.warn(`已到期活動清理暫停，等待重新連接 Twitch：${error.message}`);
        return;
      }
      log.warn(`已到期活動清理稍後重試：${error.message}`);
      retry();
    }).finally(() => { inFlight = null; });
    return inFlight;
  }

  async function handleRedemption(event, fallbackId) {
    const rewardId = String(event?.reward?.id || '');
    if (!ids.has(rewardId)) return false;
    if (event.status && !/^unfulfilled$/i.test(event.status)) return true;
    const id = String(event.id || fallbackId || '');
    if (!ID.test(id)) return true;
    try {
      const result = await twitch.updateRewardRedemptionStatus({ id, rewardId }, 'CANCELED');
      if (!result?.confirmed) throw new Error('已到期兌換結算狀態尚未確認');
    }
    catch (error) {
      complete = false;
      if (isPermanentAuthError(twitch, error)) {
        retryAttempt = 0;
        log.warn(`已到期兌換退款暫停，等待重新連接 Twitch：${error.message}`);
      } else {
        log.warn(`已到期兌換退款稍後重試：${error.message}`);
        retry();
      }
    }
    return true;
  }

  return {
    run, handleRedemption, start: retry,
    stop() { stopped = true; clearTimer(); retryAttempt = 0; },
    hasRewards: () => ids.size > 0,
  };
}

module.exports = { retiredRewardIds, createRetiredEventCleanup, pauseAndRefundReward };
