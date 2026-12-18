'use strict';

/**
 * 播放模式的觀眾點歌（接 Twitch 點歌，不另做一套）。
 *
 * ── 怎麼接的 ─────────────────────────────────────────────────────────────────
 * Twitch 點歌的規則、上限、冷卻、重複檢查、聊天室回覆、忠誠點數結算與退款全部還是
 * server/services/twitch-service/* 那一套。這裡只提供一個「分流」（twitch.setRequestRouter）：
 *   - 播放模式關著 → 回 null，點歌照舊送到直播面板的待確認區。
 *   - 播放模式開著 → 點歌標成 lane='player'，留在播放模式自己的待確認區；直播的待確認區、
 *     直播清單都不會出現它。直播待確認區裡原本就在等的點歌不動。
 * 主播在播放模式按「下一首播／排到最後」＝把歌放進播放模式的佇列，接著用跟直播按下
 * 「加到下一首／加到最後」完全一樣的結算（completeSongRequest success）：聊天室回「已加入」、
 * 忠誠點數兌換標成完成。按「不放」＝直播的「略過」那條路（completeSongRequest rejected：回覆＋退款）。
 * 直播模式裡點歌也是在「放進清單」那一刻結算，不是開始唱的時候；播放模式照同一個時間點。
 * ────────────────────────────────────────────────────────────────────────────
 */

const { createLogger } = require('../utils/logger');

const log = createLogger('PlayerRequests');
const PLACEMENTS = Object.freeze(['next', 'end', 'auto']);
// 目前這首不佔新的順位。沿用結算會保存的 queue 字串，重試時不重新猜測目前播放狀態。
const NO_NEW_SLOT = '未重複加入';

function createPlayerRequests({ getPlayerMode, getTwitchService, emitToControl = () => {} } = {}) {
  const player = () => (typeof getPlayerMode === 'function' ? getPlayerMode() : null);
  const twitch = () => (typeof getTwitchService === 'function' ? getTwitchService() : null);
  const placing = new Set();

  function twitchStatus() {
    const service = twitch();
    let status = null;
    try { status = service && typeof service.status === 'function' ? service.status() : null; } catch (_) { status = null; }
    return { connected: !!(status && status.authorized && status.connected), authorized: !!status?.authorized };
  }

  function list() {
    const service = twitch();
    if (!service || typeof service.getPlayerPendingRequests !== 'function') return [];
    return service.getPlayerPendingRequests().map((request) => ({
      requestId: request.requestId,
      shortId: request.shortId || '',
      requester: request.requester || '',
      source: request.source === 'channel-points' ? 'channel-points' : 'chat',
      title: request.title || '',
      author: request.author || '',
      videoId: request.videoId || '',
      duration: Number(request.duration) || 0,
      cost: request.rewardRedemption?.cost || 0,
      createdAt: request.createdAt || 0,
      placed: request.importResult?.success === true,
      busy: placing.has(request.requestId),
    }));
  }

  function snapshot() {
    const service = player();
    return {
      requestMode: service ? service.requestMode() : 'off',
      twitch: twitchStatus(),
      items: list(),
    };
  }

  function broadcast() { emitToControl('player:requests', snapshot()); }

  /**
   * 放進播放模式的佇列並結算（跟直播「加到下一首／最後」同一套回覆與點數處理）。
   * 已經放過（上次結算失敗）就只重試結算，不重複插歌。
   */
  async function place(requestId, placement = 'end', { auto = false } = {}) {
    const service = twitch();
    const pm = player();
    const id = String(requestId || '');
    if (!service || !pm) return { ok: false, code: 'UNAVAILABLE' };
    if (!PLACEMENTS.includes(placement)) return { ok: false, code: 'INVALID_PLACEMENT' };
    const request = service.pendingRequests?.get(id);
    if (!request || service.requestLane?.(request) !== 'player') return { ok: false, code: 'NOT_FOUND' };
    if (placing.has(id)) return { ok: false, code: 'BUSY' };
    placing.add(id);
    broadcast();
    try {
      let position = request.importResult?.position || '';
      let queuePosition = request.importResult?.queue || '';
      let title = request.importResult?.title || request.title;
      let artist = request.importResult?.artist || request.author;
      if (!request.importResult?.success) {
        // 「絕對不播」：主播按「下一首播」也不能放進去（點歌之後才加進黑名單的也一樣）。
        const block = pm.requestBlockMatch({ videoId: request.videoId, title: request.title, channel: request.author, channelId: request.assessment?.channelId });
        if (block) {
          await service.completeSongRequest({ requestId: id, success: false, rejected: true });
          emitToControl('player:request:notice', { kind: 'blocked', title: request.title, requester: request.requester, reason: block.reason || '' });
          return { ok: false, code: 'PLAYER_BLOCKED', reason: block.reason || '' };
        }
        const placed = pm.insertRequest(request, placement);
        if (!placed.ok) {
          if (placed.code === 'PLAYER_BLOCKED') {
            await service.completeSongRequest({ requestId: id, success: false, rejected: true });
            emitToControl('player:request:notice', { kind: 'blocked', title: request.title, requester: request.requester, reason: placed.reason || '' });
          }
          return placed;
        }
        const state = pm.panelState();
        const row = state.queue.items.find((item) => item.key === placed.key);
        title = row?.title || request.title;
        artist = row?.artist || request.author;
        if (placed.position === 0) {
          position = (state.playback?.isPlaying ? '確認時正在播放' : '確認時是目前這首') + '，已記下點歌人，' + NO_NEW_SLOT;
          queuePosition = NO_NEW_SLOT;
        } else {
          position = placement === 'end' ? '歌單尾端' : '下一首';
          queuePosition = Math.max(1, placed.position || 1);
        }
      }
      try {
        const settlement = await service.completeSongRequest({ requestId: id, success: true, title, artist, position, queue: queuePosition });
        const result = { synced: settlement?.synced !== false };
        if (queuePosition === NO_NEW_SLOT) result.currentOnly = true;
        emitToControl('player:request:notice', { kind: auto ? 'auto' : 'placed', placement, title, requester: request.requester, ...result });
        return { ok: true, ...result };
      } catch (err) {
        // 歌已經在佇列裡；Twitch 那邊之後再試（待確認區那筆會留著，按一次就只重試結算）。
        log.warn(`播放模式點歌結算失敗：${err.message}`);
        return { ok: false, code: 'SETTLEMENT_FAILED' };
      }
    } finally {
      placing.delete(id);
      broadcast();
    }
  }

  /** 「不放」：直播「略過」同一條路（聊天室回覆；忠誠點數退款）。 */
  async function reject(requestId) {
    const service = twitch();
    const id = String(requestId || '');
    const request = service?.pendingRequests?.get(id);
    if (!request || service.requestLane?.(request) !== 'player') return { ok: false, code: 'NOT_FOUND' };
    if (request.importResult?.success) return { ok: false, code: 'ALREADY_PLACED' };
    if (placing.has(id)) return { ok: false, code: 'BUSY' };
    placing.add(id);
    try {
      const settlement = await service.completeSongRequest({ requestId: id, success: false, rejected: true });
      return { ok: true, synced: settlement?.synced !== false };
    } catch (err) {
      log.warn(`播放模式拒絕點歌失敗：${err.message}`);
      return { ok: false, code: 'SETTLEMENT_FAILED' };
    } finally {
      placing.delete(id);
      broadcast();
    }
  }

  /** 「不再播放」：加進黑名單（影片規則）並拒絕／退款，同時清掉待確認區裡同影片的其他點歌。 */
  async function block(requestId) {
    const service = twitch();
    const pm = player();
    const id = String(requestId || '');
    if (!service || !pm) return { ok: false, code: 'UNAVAILABLE' };
    const request = service.pendingRequests?.get(id);
    if (!request || service.requestLane?.(request) !== 'player') return { ok: false, code: 'NOT_FOUND' };
    if (request.importResult?.success) return { ok: false, code: 'ALREADY_PLACED' };
    if (placing.has(id)) return { ok: false, code: 'BUSY' };
    const videoId = String(request.videoId || '').trim();
    if (!videoId) return { ok: false, code: 'NO_VIDEO_ID' };
    placing.add(id);
    broadcast();
    try {
      const added = await pm.addToBlacklist(`yt:${videoId}`, { title: request.title || '' });
      if (!added?.ok) return added || { ok: false, code: 'FAILED' };
      let outcome;
      try {
        const settlement = await service.completeSongRequest({ requestId: id, success: false, rejected: true });
        emitToControl('player:request:notice', { kind: 'blocked', title: request.title || '', requester: request.requester || '', reason: request.title || '' });
        outcome = { ok: true, synced: settlement?.synced !== false, exists: !!added.exists };
      } catch (err) {
        log.warn(`播放模式黑名單拒絕點歌失敗：${err.message}`);
        outcome = { ok: false, code: 'SETTLEMENT_FAILED', blacklisted: true };
      }
      await rejectBlockedPending();
      return outcome;
    } finally {
      placing.delete(id);
      broadcast();
    }
  }

  /** 黑名單有變：播放模式待確認區裡命中的點歌自動拒絕（同一條回覆／退款路）。 */
  let rejectBlockedChain = Promise.resolve();
  async function runRejectBlockedPending() {
    const service = twitch();
    const pm = player();
    if (!service || !pm || typeof service.getPlayerPendingRequests !== 'function') return;
    for (const request of service.getPlayerPendingRequests()) {
      if (request.importResult?.success || placing.has(request.requestId)) continue;
      const matched = pm.requestBlockMatch({ videoId: request.videoId, title: request.title, channel: request.author, channelId: request.assessment?.channelId });
      if (!matched) continue;
      try {
        const res = await reject(request.requestId);
        if (res.ok) emitToControl('player:request:notice', { kind: 'blocked', title: request.title, requester: request.requester, reason: matched.reason || '' });
      } catch (err) { log.warn(`黑名單自動拒絕點歌失敗：${err.message}`); }
    }
  }

  function rejectBlockedPending() {
    rejectBlockedChain = rejectBlockedChain.then(runRejectBlockedPending, runRejectBlockedPending);
    return rejectBlockedChain;
  }

  /** 給 twitch.setRequestRouter：播放模式關著回 null（直播照舊）。不會丟錯。 */
  function route() {
    const pm = player();
    if (!pm || !pm.isActive()) return null;
    const mode = pm.requestMode();
    return {
      lane: 'player',
      mode,
      blocked: (meta) => pm.requestBlockMatch(meta),
      snapshot: () => pm.requestSnapshot(),
      accept: (request) => {
        if (mode === 'review') {
          emitToControl('player:request:notice', { kind: 'new', title: request?.title || '', requester: request?.requester || '', source: request?.source === 'channel-points' ? 'channel-points' : 'chat' });
        }
        return true;
      },
      autoPlace: (requestId) => place(requestId, 'auto', { auto: true }),
      notifyBlocked: (info) => emitToControl('player:request:notice', { kind: 'blocked', title: info?.title || '', requester: info?.requester || '', reason: info?.reason || '' }),
      skip: () => (pm.isActive() && pm.panelState().queue.currentKey ? pm.next({ auto: false }).ok === true : false),
    };
  }

  function safeRoute() {
    try { return route(); } catch (err) {
      log.warn(`點歌分流判斷失敗：${err.message}`);
      // 播放模式開著卻判斷失敗：不能退回直播待確認區，當成「不收點歌」。
      try { if (player()?.isActive()) return { lane: 'player', mode: 'off' }; } catch (_) { /* 下面回 null */ }
      return null;
    }
  }

  function setMode(value) {
    const pm = player();
    if (!pm) return { ok: false, code: 'UNAVAILABLE' };
    const result = pm.setRequestMode(String(value || ''));
    if (result.ok) broadcast();
    return result;
  }

  return { route: safeRoute, list, snapshot, broadcast, place, reject, block, setMode, rejectBlockedPending, PLACEMENTS };
}

module.exports = { createPlayerRequests, PLACEMENTS };
