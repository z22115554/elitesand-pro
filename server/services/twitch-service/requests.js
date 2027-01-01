'use strict';

// Methods keep their original receiver and shared dependency instances.
const { crypto, parseYouTubeUrl, isSingleVideoInMix, AudioProcessor, TwitchReplySettings, TwitchRequestSettings, log, REQUEST_TTL_MS, ADMIN_ACTION_TIMEOUT_MS, CHAT_REPLY_USER_COOLDOWN_MS, CHAT_REPLY_GLOBAL_COOLDOWN_MS, HISTORY_MAX_ENTRIES, HISTORY_MAX_AGE_MS, normalizeShortRequestId, safeHistoryText, safeHistoryUrl, wait, toTimestamp, formatDuration, requesterKey, normalizeRequestSessionState } = require('./shared');
const { describe, keyName } = require('../../../public/js/song-key-format');

const { beginLookup, lookupName } = require('./request-lookups');
const URL_LIKE_REQUEST = /(?:[a-z][a-z\d+.-]*:\/\/|(?:^|\s)(?:https?:|www\.|(?:[\w-]+\.)+[a-z]{2,}(?:[\s/:?#]|$)))/iu;
// 模擬與正式點歌共用範圍，不讓模擬讀取實際候選或播放紀錄。
function duplicateSources(scope) {
  if (scope === 'allow') return [];
  if (scope === 'session' || scope === 'recent') return ['pending', 'playlist', scope];
  return scope === 'playlist' ? ['pending', 'playlist'] : ['pending'];
}

function currentRequestRefusal(settings, event) {
  const rules = settings || TwitchRequestSettings.getDefaults();
  const currentCommand = TwitchRequestSettings.getCommand(rules, 'request');
  if (!rules.enabled || !currentCommand?.enabled) return 'requestDisabled';
  if (!TwitchRequestSettings.permissionAllows(event, currentCommand.permissionLevel)) return 'permissionDenied';
  return null;
}

module.exports = {
  lookupSongRequestName: lookupName,

  setReplySettings(settings) {
    this.replySettings = TwitchReplySettings.normalizeSettings(settings);
    return this.replySettings;
  },

  setRequestSettings(settings) {
    this.requestSettings = TwitchRequestSettings.normalizeSettings(settings);
    this.commandUserCooldowns.clear();
    this.commandGlobalCooldowns.clear();
    return this.requestSettings;
  },

  async persistAdminRequestSettings(settings) {
    const validation = TwitchRequestSettings.validateSettings(settings);
    if (!validation.ok) throw new Error(validation.errors[0]?.message || 'Twitch 點歌設定格式無效');
    if (!this.onRequestSettingsChange) throw new Error('目前無法保存管理員變更');
    const previous = this.requestSettings;
    this.setRequestSettings(validation.settings);
    try {
      await this.onRequestSettingsChange(validation.settings);
      this.notifyStatusChange();
      return validation.settings;
    } catch (err) {
      this.setRequestSettings(previous);
      try { await this.onRequestSettingsChange(previous); } catch (_) { /* 原設定已留在記憶體，寫回失敗只記錄原始錯誤 */ }
      throw err;
    }
  },

  notifyPendingRequestsChanged() {
    if (!this.onPendingRequestsChanged) return;
    try { this.onPendingRequestsChanged(this.getPendingRequests()); } catch (err) { log.warn(`Twitch 待確認同步失敗：${err.message}`); }
  },

  notifyHistoryChanged() {
    if (!this.onHistoryChanged) return;
    try { this.onHistoryChanged(this.getRequestHistory(80)); } catch (err) { log.warn(`Twitch 歷史同步失敗：${err.message}`); }
  },

  createShortRequestId() {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = crypto.randomBytes(4).toString('hex').slice(0, 6).toLocaleUpperCase();
      if (![...this.pendingRequests.values()].some((request) => request.shortId === candidate)) return candidate;
    }
    return crypto.randomUUID().replace(/-/g, '').slice(0, 8).toLocaleUpperCase();
  },

  orderedPendingRequests() {
    return [...this.pendingRequests.values()].sort((a, b) => {
      const aPriority = Number.isFinite(Number(a.priority)) ? Number(a.priority) : Number(a.createdAt) || 0;
      const bPriority = Number.isFinite(Number(b.priority)) ? Number(b.priority) : Number(b.createdAt) || 0;
      return aPriority - bPriority || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    });
  },

  findPendingRequest(target) {
    const query = String(target || '').trim();
    if (!query) return null;
    const shortId = normalizeShortRequestId(query);
    const byId = this.pendingRequests.get(query) || this.orderedPendingRequests()
      .find((request) => normalizeShortRequestId(request.shortId) === shortId);
    if (byId) return byId;
    const user = query.replace(/^@/u, '').toLocaleLowerCase();
    return this.orderedPendingRequests().filter((request) => [
      request.requesterId,
      request.requester,
      request.event?.chatter_user_login,
      request.event?.chatter_user_name,
    ].some((value) => String(value || '').toLocaleLowerCase() === user)).at(-1) || null;
  },

  restoreRequestSession() {
    try { return normalizeRequestSessionState(this.sessionStore.load()); } catch (err) {
      log.warn(`Twitch 點歌場次還原失敗：${err.message}`);
      return normalizeRequestSessionState(null);
    }
  },

  persistRequestSession() {
    const cutoff = Date.now() - TwitchRequestSettings.LIMITS.recentDuplicateHours * 60 * 60 * 1000;
    this.requestSession.recent = this.requestSession.recent.filter((item) => item.acceptedAt > cutoff).slice(-5000);
    this.requestSession.online = this.streamOnline;
    try { this.sessionStore.save(this.requestSession); } catch (err) { log.warn(`Twitch 點歌場次保存失敗：${err.message}`); }
  },

  normalizeHistoryEntry(value) {
    const now = Date.now();
    const createdAt = Number.isFinite(Number(value?.createdAt)) ? Number(value.createdAt) : now;
    const updatedAt = Number.isFinite(Number(value?.updatedAt)) ? Number(value.updatedAt) : createdAt;
    const source = value?.source === 'channel-points' ? 'channel-points' : 'chat';
    const result = ['pending', 'retrying', 'imported', 'rejected', 'failed', 'canceled', 'expired'].includes(value?.result)
      ? value.result : 'failed';
    const rewardStatus = ['not-applicable', 'pending', 'fulfilled', 'refunded', 'refund-failed', 'fulfillment-failed'].includes(value?.reward?.status)
      ? value.reward.status : 'not-applicable';
    return {
      id: /^[A-Za-z0-9_-]{1,80}$/.test(String(value?.id || '')) ? String(value.id) : crypto.randomUUID(),
      requestCode: normalizeShortRequestId(value?.requestCode).slice(0, 8),
      source,
      requester: {
        id: safeHistoryText(value?.requester?.id, 120),
        name: safeHistoryText(value?.requester?.name, 120) || '觀眾',
      },
      video: {
        id: safeHistoryText(value?.video?.id, 120),
        title: safeHistoryText(value?.video?.title, 300),
        artist: safeHistoryText(value?.video?.artist, 200),
        url: safeHistoryUrl(value?.video?.url),
      },
      createdAt,
      updatedAt,
      result,
      reason: safeHistoryText(value?.reason, 300),
      reward: {
        status: rewardStatus,
        cost: Math.max(0, Number(value?.reward?.cost) || 0),
      },
    };
  },

  restoreRequestHistory() {
    try {
      const cutoff = Date.now() - HISTORY_MAX_AGE_MS;
      const loaded = this.historyStore?.load?.();
      const restored = Array.isArray(loaded) ? loaded : [];
      return restored.map((entry) => this.normalizeHistoryEntry(entry))
        .filter((entry) => entry.createdAt >= cutoff)
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-HISTORY_MAX_ENTRIES);
    } catch (err) {
      log.warn(`Twitch 點歌歷史還原失敗：${err.message}`);
      return [];
    }
  },

  persistRequestHistory() {
    const cutoff = Date.now() - HISTORY_MAX_AGE_MS;
    this.requestHistory = this.requestHistory.filter((entry) => entry.createdAt >= cutoff).slice(-HISTORY_MAX_ENTRIES);
    try {
      if (this.historyStore?.save?.(this.requestHistory) === false) log.warn('Twitch 點歌歷史保存失敗：資料庫拒絕寫入');
    } catch (err) {
      log.warn(`Twitch 點歌歷史保存失敗：${err.message}`);
    }
  },

  historyContext({ event, source, url, videoId = '', metadata = null, redemption = null, requestCode = '', createdAt = Date.now() } = {}) {
    return {
      id: crypto.randomUUID(), event, source, url, videoId, metadata, redemption, requestCode, createdAt,
    };
  },

  historyEntryFromContext(context, patch = {}) {
    const metadata = context?.metadata || {};
    const redemption = context?.redemption || null;
    return this.normalizeHistoryEntry({
      id: context?.id,
      requestCode: context?.requestCode || '',
      source: context?.source,
      requester: {
        id: context?.event?.chatter_user_id || context?.event?.chatter_user_login || '',
        name: context?.event?.chatter_user_name || context?.event?.chatter_user_login || '觀眾',
      },
      video: {
        id: context?.videoId || '',
        title: metadata.title || '',
        artist: metadata.author || '',
        url: context?.videoId ? `https://youtu.be/${context.videoId}` : '',
      },
      createdAt: context?.createdAt,
      updatedAt: Date.now(),
      result: patch.result || 'pending',
      reason: patch.reason || '',
      reward: { status: patch.rewardStatus || (redemption ? 'pending' : 'not-applicable'), cost: redemption?.cost || 0 },
    });
  },

  historyEntryFromRequest(request, patch = {}) {
    return this.historyEntryFromContext({
      id: request?.historyId,
      event: request?.event,
      source: request?.source,
      url: request?.url,
      videoId: request?.videoId,
      metadata: { title: request?.title, author: request?.author },
      redemption: request?.rewardRedemption,
      requestCode: request?.shortId,
      createdAt: request?.createdAt,
    }, patch);
  },

  recordHistory(entry) {
    const normalized = this.normalizeHistoryEntry(entry);
    const index = this.requestHistory.findIndex((item) => item.id === normalized.id);
    if (index >= 0) this.requestHistory[index] = normalized;
    else this.requestHistory.push(normalized);
    this.persistRequestHistory();
    this.notifyHistoryChanged();
    return normalized;
  },

  updateRequestHistory(request, patch) {
    if (!request?.historyId) return null;
    const existing = this.requestHistory.find((entry) => entry.id === request.historyId);
    const base = existing || this.historyEntryFromRequest(request);
    return this.recordHistory({
      ...base,
      ...patch,
      video: { ...base.video, ...(patch?.video || {}) },
      requester: { ...base.requester, ...(patch?.requester || {}) },
      reward: { ...base.reward, ...(patch?.reward || {}) },
      updatedAt: Date.now(),
    });
  },

  getRequestHistory(limit = 80) {
    const max = Math.max(1, Math.min(200, Number.parseInt(limit, 10) || 80));
    return this.requestHistory.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max)
      .map((entry) => this.normalizeHistoryEntry(entry));
  },

  startRequestSession(startedAt = Date.now(), confirmedLive = true) {
    const timestamp = Number(startedAt) || Date.now();
    if (!this.requestSession.session.startedAt || Math.abs(this.requestSession.session.startedAt - timestamp) > 5000) {
      this.requestSession.session = {
        startedAt: timestamp, acceptedCount: 0, byUser: {}, lastRequesterId: '', lastRequesterName: '',
      };
    }
    this.streamOnline = true;
    if (confirmedLive) this.audienceStreamStartedAt = this.requestSession.session.startedAt;
    this.persistRequestSession();
  },

  stopRequestSession() {
    this.streamOnline = false;
    this.audienceStreamStartedAt = 0;
    this.audienceAccount?.first.clear();
    this.persistRequestSession();
  },

  ensureRequestSession() {
    // A local fairness window does not prove that the channel is live.
    if (!this.requestSession.session.startedAt) this.startRequestSession(Date.now(), false);
  },

  requestFairnessExempt(event) {
    return !!this.requestSettings?.fairnessModeratorExempt && TwitchRequestSettings.rolesForEvent(event).moderator;
  },

  /** 這筆待確認點歌屬於哪個待確認區：'player'＝播放模式那時收的；其他（含舊資料）＝直播。 */
  requestLane(request) {
    return request?.lane === 'player' ? 'player' : 'live';
  },

  pendingInLane(lane) {
    return [...this.pendingRequests.values()].filter((request) => this.requestLane(request) === lane);
  },

  /** 播放模式開著時，「正在播／下一首／清單裡有沒有」看播放模式自己的佇列，不看直播清單。 */
  playbackSnapshotFor(route = this.activeRequestRoute()) {
    if (route && typeof route.snapshot === 'function') {
      try { return route.snapshot() || {}; } catch (err) { log.warn(`播放模式佇列讀取失敗：${err.message}`); return {}; }
    }
    return this.getPlaybackSnapshot() || {};
  },

  duplicateScopeMatch(videoId, route = this.activeRequestRoute()) {
    const rules = this.requestSettings || TwitchRequestSettings.getDefaults();
    const sources = duplicateSources(rules.duplicateScope);
    if (!sources.length) return null;
    const lane = route ? 'player' : 'live';
    if (this.pendingInLane(lane).some((request) => request.videoId === videoId)) return '待確認區';
    const snapshot = this.playbackSnapshotFor(route);
    const playlist = Array.isArray(snapshot.playlist) ? snapshot.playlist : [];
    if (sources.includes('playlist') && playlist.some((track) => track?.id === videoId)) return '正式播放清單';
    const songs = Array.isArray(snapshot.session?.songs) ? snapshot.session.songs : [];
    if (sources.includes('session') && songs.some((track) => track?.id === videoId)) return '本場已唱';
    if (sources.includes('recent')) {
      const cutoff = Date.now() - rules.recentDuplicateHours * 60 * 60 * 1000;
      if (this.requestSession.recent.some((item) => item.videoId === videoId && item.acceptedAt > cutoff)) return `最近 ${rules.recentDuplicateHours} 小時`;
    }
    return null;
  },

  recordAcceptedRequest(event, videoId) {
    this.ensureRequestSession();
    const userKey = requesterKey(event);
    const consecutive = !!userKey && this.requestSession.session.lastRequesterId === userKey;
    this.requestSession.session.acceptedCount += 1;
    if (userKey) this.requestSession.session.byUser[userKey] = (this.requestSession.session.byUser[userKey] || 0) + 1;
    this.requestSession.session.lastRequesterId = userKey;
    this.requestSession.session.lastRequesterName = String(event?.chatter_user_name || event?.chatter_user_login || '觀眾');
    this.requestSession.recent.push({
      videoId,
      requesterId: userKey,
      requesterName: this.requestSession.session.lastRequesterName,
      acceptedAt: Date.now(),
      sessionStartedAt: this.requestSession.session.startedAt,
    });
    this.persistRequestSession();
    return consecutive;
  },

  async refreshLiveState() {
    if (!this.auth?.userId || this.closed) return this.streamOnline;
    if (this.liveStateRefresh) return this.liveStateRefresh;
    const userId = this.auth.userId;
    const eventRevision = this.streamEventRevision;
    this.liveStateRefresh = this.reconcileLiveState(userId, eventRevision);
    try { return await this.liveStateRefresh; }
    finally { this.liveStateRefresh = null; }
  },

  async reconcileLiveState(userId, eventRevision) {
    const response = await this.helix(`/streams?user_id=${encodeURIComponent(userId)}`);
    if (!response.ok) throw new Error(`Twitch 開台狀態確認失敗（${response.status}）`);
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error('無法讀取 Twitch 開台狀態');
    if (this.closed || this.auth?.userId !== userId || this.streamEventRevision !== eventRevision) return this.streamOnline;
    const stream = data[0];
    // 這是「權威對帳」：EventSub 期間漏收的 stream.online / stream.offline
    // （下播時 app 沒開、EventSub 斷線重連、token 過期）都要在這裡把歌單 session
    //  拉回跟 Twitch 實際狀態一致，否則「開台中」會永久卡住、把面板的
    // 「清除歌單 / 開始新場次」鎖死。startTwitchSession 對同一場是 idempotent，
    //  不會清空已唱歌單；沒有 message id 傳 eventId:null 讓它照常執行。
    if (stream) {
      const startedAt = toTimestamp(stream.started_at);
      this.startRequestSession(startedAt);
      try { this.onStreamOnline?.({ startedAt, eventId: null }); } catch (err) {
        log.warn(`refreshLiveState 同步開台狀態到歌單 session 失敗：${err.message}`);
      }
    } else {
      this.stopRequestSession();
      try { this.onStreamOffline?.({ eventId: null }); } catch (err) {
        log.warn(`refreshLiveState 同步下播狀態到歌單 session 失敗：${err.message}`);
      }
    }
    return this.streamOnline;
  },

  serializePendingRequest(request) {
    return {
      requestId: String(request.requestId || ''),
      shortId: normalizeShortRequestId(request.shortId),
      historyId: /^[A-Za-z0-9_-]{1,80}$/.test(String(request.historyId || '')) ? String(request.historyId) : '',
      url: String(request.url || ''),
      requester: String(request.requester || '觀眾'),
      requesterId: String(request.requesterId || ''),
      source: request.source === 'channel-points' ? 'channel-points' : 'chat',
      challenge: request.source !== 'channel-points' && typeof request.challenge?.targetScore === 'number'
        && Number.isFinite(request.challenge.targetScore) && request.challenge.targetScore >= 0 && request.challenge.targetScore <= 100
        ? { targetScore: request.challenge.targetScore } : null,
      rewardRedemption: request.rewardRedemption && typeof request.rewardRedemption === 'object' ? {
        id: String(request.rewardRedemption.id || ''),
        rewardId: String(request.rewardRedemption.rewardId || ''),
        cost: Number(request.rewardRedemption.cost) || 0,
      } : null,
      title: String(request.title || ''),
      author: String(request.author || ''),
      thumbnail: String(request.thumbnail || ''),
      metadataAvailable: !!request.metadataAvailable,
      videoId: String(request.videoId || ''),
      duration: Number(request.duration) || 0,
      durationWarning: !!request.durationWarning,
      assessment: request.assessment && typeof request.assessment === 'object' ? {
        warning: !!request.assessment.warning,
        warningTypes: Array.isArray(request.assessment.warningTypes) ? request.assessment.warningTypes.map(String).slice(0, 3) : [],
        warnings: Array.isArray(request.assessment.warnings) ? request.assessment.warnings.map(value => String(value).slice(0, 300)).slice(0, 3) : [],
        duration: Number(request.assessment.duration) || 0,
        title: String(request.assessment.title || '').slice(0, 300),
        author: String(request.assessment.author || '').slice(0, 200),
        channelId: String(request.assessment.channelId || '').slice(0, 120),
        thumbnail: String(request.assessment.thumbnail || '').slice(0, 500),
        categories: Array.isArray(request.assessment.categories) ? request.assessment.categories.map(value => String(value).slice(0, 100)).slice(0, 5) : [],
      } : null,
      createdAt: Number(request.createdAt) || Date.now(),
      priority: Number.isFinite(Number(request.priority)) ? Number(request.priority) : (Number(request.createdAt) || Date.now()),
      expiresAt: Number(request.expiresAt) || Date.now() + REQUEST_TTL_MS,
      event: {
        chatter_user_name: String(request.event?.chatter_user_name || ''),
        chatter_user_login: String(request.event?.chatter_user_login || ''),
        message_id: String(request.event?.message_id || ''),
      },
      retryableReplySent: !!request.retryableReplySent,
      // 播放模式收的點歌留在播放模式的待確認區；直播的待確認區（getPendingRequests）看不到它。
      ...(request.lane === 'player' ? { lane: 'player' } : {}),
      // 歌曲已匯入時先落盤：Twitch API 失敗或重開後只能重試結算，不可再下載歌曲。
      importResult: request.importResult?.success === true ? {
        success: true,
        title: String(request.importResult.title || '').slice(0, 300),
        artist: String(request.importResult.artist || '').slice(0, 200),
        position: String(request.importResult.position || '').slice(0, 80),
        queue: String(request.importResult.queue || '').slice(0, 80),
      } : null,
    };
  },

  persistPendingRequests({ notifyFailure = true } = {}) {
    let saved;
    try {
      saved = this.pendingStore.save([...this.pendingRequests.values()].map(request => this.serializePendingRequest(request)));
    } catch (_) {
      log.warn('Twitch 待確認點歌保存失敗');
      saved = false;
    }
    if (saved === true) this.pendingStorageFailureReported = false;
    if (saved !== false || !notifyFailure || this.pendingStorageFailureReported) return;
    this.pendingStorageFailureReported = true;
    try { this.onPendingStorageFailure?.(); } catch (_) { /* A notice must not interrupt the live queue. */ }
  },

  restorePendingRequests() {
    let restored = [];
    try { restored = this.pendingStore.load() || []; } catch (err) {
      log.warn(`Twitch 待確認點歌還原失敗：${err.message}`);
    }
    for (const raw of restored) {
      const request = this.serializePendingRequest(raw || {});
      if (!request.requestId || !request.videoId) continue;
      if (!request.shortId) request.shortId = this.createShortRequestId();
      if (!request.historyId) request.historyId = crypto.randomUUID();
      this.pendingRequests.set(request.requestId, request);
      if (request.rewardRedemption?.id) this.seenRedemptions.set(request.rewardRedemption.id, request.createdAt);
      this.scheduleRequestExpiry(request.requestId);
    }
    const missingHistory = [...this.pendingRequests.values()]
      .filter((request) => !this.requestHistory.some((entry) => entry.id === request.historyId))
      .map((request) => this.historyEntryFromRequest(request, {
        result: 'pending',
        rewardStatus: request.rewardRedemption ? 'pending' : 'not-applicable',
      }));
    if (missingHistory.length) {
      this.requestHistory.push(...missingHistory);
      this.persistRequestHistory();
    }
    this.persistPendingRequests({ notifyFailure: false });
    if (this.pendingRequests.size) log.info(`已還原 ${this.pendingRequests.size} 筆 Twitch 待確認點歌`);
  },

  async fetchYouTubeMetadata(url, work) {
    // Never use broadcaster cookies or account credentials for viewer input.
    const assessment = await AudioProcessor.inspectYouTube(url, {
      accountRetry: false, priority: 'request-info', signal: work?.signal,
      onStarted: () => work?.started('inspect'),
    });
    if (!assessment.title) throw new Error('影片資料不完整');
    return {
      title: String(assessment.title).slice(0, 300),
      author: String(assessment.author || '').slice(0, 200),
      channelId: String(assessment.channelId || '').slice(0, 120),
      thumbnail: assessment.thumbnail || '',
      duration: Number(assessment.duration) || 0,
      metadataAvailable: true,
      assessment,
    };
  },

  commandCooldown(commandKey, commandSettings, event) {
    const now = Date.now();
    const globalAcceptedAt = this.commandGlobalCooldowns.get(commandKey) || 0;
    const globalRemaining = Math.ceil(((commandSettings.globalCooldownSeconds * 1000) - (now - globalAcceptedAt)) / 1000);
    if (commandSettings.globalCooldownSeconds > 0 && globalRemaining > 0) return globalRemaining;
    const userKey = requesterKey(event);
    const userAcceptedAt = this.commandUserCooldowns.get(`${commandKey}:${userKey}`) || 0;
    const userRemaining = Math.ceil(((commandSettings.userCooldownSeconds * 1000) - (now - userAcceptedAt)) / 1000);
    if (userKey && commandSettings.userCooldownSeconds > 0 && userRemaining > 0) return userRemaining;
    return 0;
  },

  recordCommandCooldown(commandKey, commandSettings, event) {
    const now = Date.now();
    if (commandSettings.globalCooldownSeconds > 0) this.commandGlobalCooldowns.set(commandKey, now);
    const userKey = requesterKey(event);
    if (userKey && commandSettings.userCooldownSeconds > 0) this.commandUserCooldowns.set(`${commandKey}:${userKey}`, now);
  },

  async sendCommandReply(event, replyKey, values = {}, completedLookup = false) {
    const now = Date.now();
    const userKey = requesterKey(event);
    // Completed lookups already passed bounded admission. One viewer's
    // failure must not suppress a different viewer's result.
    if (!userKey || completedLookup) {
      return this.sendConfiguredReply(event, replyKey, values);
    }
    const lastForUser = userKey ? this.chatReplyUserCooldowns.get(userKey) || 0 : 0;
    if ((replyKey !== 'songNameSearchBusy' && now - this.lastChatReplyAt < CHAT_REPLY_GLOBAL_COOLDOWN_MS)
      || (userKey && now - lastForUser < CHAT_REPLY_USER_COOLDOWN_MS)) {
      return { sent: false, skipped: true, throttled: true };
    }
    this.lastChatReplyAt = now;
    if (userKey) this.chatReplyUserCooldowns.set(userKey, now);
    return this.sendConfiguredReply(event, replyKey, values);
  },

  playbackSummary() {
    const route = this.activeRequestRoute();
    const snapshot = this.playbackSnapshotFor(route);
    const playlist = Array.isArray(snapshot.playlist) ? snapshot.playlist.filter(Boolean) : [];
    const current = snapshot.currentTrack || null;
    // 用清單那一列的 entryId 找位置：同一首歌在清單裡出現兩次（觀眾重複點）時，用歌曲 id 只會
    // 找到第一次出現的那列，「下一首」就回錯。單曲模式唱完後目前歌曲會清空，這時面板按「下一首」
    // 是從剛唱完的那列往後（lastPlayedEntryId），不是清單第一首（那首多半早就唱過了）。
    const indexOfEntry = (entryId) => (entryId ? playlist.findIndex((track) => track?.entryId === entryId) : -1);
    let currentIndex = current ? indexOfEntry(current.entryId) : -1;
    if (currentIndex < 0 && current?.id) currentIndex = playlist.findIndex((track) => track?.id === current.id);
    const cursor = currentIndex >= 0 ? currentIndex : (current ? -1 : indexOfEntry(snapshot.lastPlayedEntryId));
    const next = route && snapshot.playerNext !== undefined
      ? snapshot.playerNext
      : (cursor >= 0 ? (playlist[cursor + 1] || null) : (playlist[0] || null));
    const queuedCount = cursor >= 0 ? Math.max(0, playlist.length - cursor - 1) : playlist.length;
    return { current, next, playlist, queuedCount };
  },

  pendingForUser(event) {
    const userKey = requesterKey(event);
    if (!userKey) return [];
    return this.orderedPendingRequests()
      .filter((request) => request.requesterId === userKey && request.expiresAt > Date.now());
  },

  requestRulesSummary() {
    const rules = this.requestSettings || TwitchRequestSettings.getDefaults();
    const requestCommand = rules.commands.request;
    const permission = TwitchRequestSettings.PERMISSION_LEVELS.find((level) => level.key === requestCommand.permissionLevel)?.label || '所有觀眾';
    const details = [
      rules.enabled ? '目前開放' : '目前暫停',
      '可輸入歌名（可加歌手）或貼 YouTube 單曲連結',
      permission,
      rules.perUserPending > 0 ? `每人最多 ${rules.perUserPending} 首待確認` : '每人待確認不限首數',
      rules.maxDurationMinutes > 0 ? `最長 ${rules.maxDurationMinutes} 分鐘` : '歌曲長度不限',
      rules.duplicateScope === 'allow'
        ? '允許重複歌曲'
        : `重複檢查：${TwitchRequestSettings.DUPLICATE_SCOPES.find((item) => item.key === rules.duplicateScope)?.label || '待確認區'}`,
      rules.liveOnly ? '只在直播中接受' : '離線時也接受',
      rules.perUserSessionLimit > 0 ? `每人每場最多 ${rules.perUserSessionLimit} 首` : '每人每場不限首數',
      rules.sessionRequestLimit > 0 ? `全場最多 ${rules.sessionRequestLimit} 首` : '全場不限首數',
    ];
    return details.join('；');
  },

  async replyWithSongKey(event, current, trackId, pitchShift) {
    if (!current) return this.sendConfiguredReply(event, 'noCurrentSong', { currentTitle: '', currentArtist: '' });
    const values = { currentTitle: current.title || '', currentArtist: current.artist || '' };
    const state = trackId && this.songKeys?.getCached(trackId);
    if (state?.status === 'not_analyzed') this.songKeys.ensure(trackId);
    if (['not_analyzed', 'queued', 'processing'].includes(state?.status)) {
      return this.sendConfiguredReply(event, 'songKeyPending', values);
    }
    const shift = Number.isFinite(pitchShift) ? Math.round(pitchShift) : 0;
    const result = state?.result;
    const { label } = describe(result, shift);
    if (state?.status !== 'ready' || !label) return this.sendConfiguredReply(event, 'songKeyUnknown', values);
    return this.sendConfiguredReply(event, shift ? 'songKeyShifted' : 'songKey', {
      ...values,
      key: label,
      originalKey: keyName(result.tonicPc, result.mode, 0),
      shift: shift > 0 ? `+${shift}` : String(shift),
    });
  },

  async handleSelfServiceCommand(commandKey, event) {
    if (commandKey === 'songKey') {
      const route = this.activeRequestRoute();
      const { currentTrack: current, pitchShift } = this.playbackSnapshotFor(route);
      // 播放模式的影片識別碼可能不是曲庫識別碼，而且播放模式不套用直播變調。
      return this.replyWithSongKey(event, current, route ? current?.libraryId : current?.id, route ? 0 : pitchShift);
    }
    const { current, next, queuedCount } = this.playbackSummary();
    if (commandKey === 'currentSong') {
      await this.sendConfiguredReply(event, current ? 'currentSong' : 'noCurrentSong', {
        currentTitle: current?.title || '', currentArtist: current?.artist || '',
      });
    } else if (commandKey === 'nextSong') {
      await this.sendConfiguredReply(event, next ? 'nextSong' : 'noNextSong', {
        nextTitle: next?.title || '', nextArtist: next?.artist || '',
      });
    } else if (commandKey === 'myRequests') {
      const requests = this.pendingForUser(event);
      await this.sendConfiguredReply(event, requests.length ? 'myRequests' : 'noMyRequests', {
        requestCount: requests.length,
        title: requests.slice(0, 3).map((request, index) => `${index + 1}. ${request.title || '未命名歌曲'}`).join('；'),
      });
    } else if (commandKey === 'position') {
      const own = this.pendingForUser(event).at(-1);
      const ordered = this.orderedPendingRequests().filter((request) => request.expiresAt > Date.now());
      await this.sendConfiguredReply(event, own ? 'requestPosition' : 'requestNotFound', {
        title: own?.title || '', position: own ? ordered.findIndex((request) => request.requestId === own.requestId) + 1 : '',
      });
    } else if (commandKey === 'cancelRequest') {
      await this.cancelLatestPendingRequest(event);
    } else if (commandKey === 'rules') {
      await this.sendConfiguredReply(event, 'requestRules', {
        command: TwitchRequestSettings.getCommand(this.requestSettings, 'request')?.command || '!點歌',
        reason: this.requestRulesSummary(),
      });
    } else if (commandKey === 'queueSummary') {
      await this.sendConfiguredReply(event, 'queueSummary', {
        currentTitle: current?.title || '無', currentArtist: current?.artist || '',
        nextTitle: next?.title || '無', nextArtist: next?.artist || '',
        queue: queuedCount,
      });
    }
  },

  async promotePendingRequest(request) {
    const first = this.orderedPendingRequests()[0];
    const firstPriority = Number.isFinite(Number(first?.priority)) ? Number(first.priority) : Number(first?.createdAt) || Date.now();
    request.priority = first && first.requestId !== request.requestId ? firstPriority - 1 : firstPriority;
    this.persistPendingRequests();
    this.notifyPendingRequestsChanged();
    return request;
  },

  async requestPanelSkip(event) {
    // 播放模式開著時「跳過」跳的是播放模式的歌；直播清單不能被動到。
    const route = this.activeRequestRoute();
    if (route) {
      let skipped = false;
      try { skipped = typeof route.skip === 'function' && route.skip() === true; } catch (err) { log.warn(`播放模式略過歌曲失敗：${err.message}`); }
      await this.sendConfiguredReply(event, skipped ? 'adminSkipped' : 'adminActionFailed', skipped ? {} : { reason: '目前沒有可略過的歌曲' });
      return;
    }
    if (!this.onPanelAction) {
      await this.sendConfiguredReply(event, 'adminPanelUnavailable');
      return;
    }
    const actionId = crypto.randomUUID();
    const targetSocketId = this.onPanelAction({ actionId, type: 'skip' });
    if (!targetSocketId) {
      await this.sendConfiguredReply(event, 'adminPanelUnavailable');
      return;
    }
    const timer = setTimeout(() => {
      this.completeAdminPanelAction({ actionId, ok: false, error: '桌面面板沒有回報操作結果' })
        .catch((err) => log.warn(`Twitch 管理員略過歌曲逾時回覆失敗：${err.message}`));
    }, ADMIN_ACTION_TIMEOUT_MS);
    if (typeof timer.unref === 'function') timer.unref();
    this.adminPanelActions.set(actionId, { event, timer, targetSocketId });
  },

  async completeAdminPanelAction({ actionId, ok, error, socketId } = {}) {
    const action = this.adminPanelActions.get(String(actionId || ''));
    if (!action) return false;
    if (action.targetSocketId && action.targetSocketId !== socketId) return false;
    this.adminPanelActions.delete(String(actionId || ''));
    if (action.timer) clearTimeout(action.timer);
    if (ok) {
      await this.sendConfiguredReply(action.event, 'adminSkipped');
    } else {
      await this.sendConfiguredReply(action.event, 'adminActionFailed', {
        reason: String(error || '桌面面板沒有完成操作').slice(0, 240),
      });
    }
    return true;
  },

  async handleAdminCommand(commandKey, event, argument) {
    const target = String(argument || '').trim();
    if (commandKey === 'adminOpen') {
      await this.persistAdminRequestSettings({ ...this.requestSettings, enabled: true });
      await this.sendConfiguredReply(event, 'adminRequestOpened');
      return;
    }
    if (commandKey === 'adminPause') {
      await this.persistAdminRequestSettings({ ...this.requestSettings, enabled: false });
      await this.sendConfiguredReply(event, 'adminRequestPaused');
      return;
    }
    if (commandKey === 'adminSkip') {
      await this.requestPanelSkip(event);
      return;
    }
    const request = this.findPendingRequest(target);
    if (!request) {
      await this.sendConfiguredReply(event, 'adminTargetNotFound', { requestId: normalizeShortRequestId(target) || '—' });
      return;
    }
    if (commandKey === 'adminPromote') {
      await this.promotePendingRequest(request);
      await this.sendConfiguredReply(event, 'adminRequestPromoted', {
        requestId: request.shortId, title: request.title, artist: request.author,
      });
      return;
    }
    // Once an import is durable, only fulfillment can be retried. A moderator's
    // reject/remove command must not fulfill it and then announce the opposite.
    if (request.importResult?.success) {
      await this.sendConfiguredReply(event, 'adminActionFailed', { reason: '歌曲已匯入，無法拒絕或移除' });
      return;
    }
    const replyKey = commandKey === 'adminReject' ? 'adminRequestRejected' : 'adminRequestRemoved';
    await this.completeSongRequest({ requestId: request.requestId, success: false, rejected: true });
    await this.sendConfiguredReply(event, replyKey, {
      requestId: request.shortId, title: request.title, artist: request.author,
    });
  },

  customCommandValues(event, command) {
    const playback = this.playbackSummary();
    return {
      user: event?.chatter_user_name || event?.chatter_user_login || '觀眾',
      currentTitle: playback.current?.title || '目前沒有歌曲',
      currentArtist: playback.current?.artist || '',
      nextTitle: playback.next?.title || '目前沒有下一首',
      queue: String(playback.queuedCount || 0),
      requestCount: String(this.getPendingRequests().length),
      command: command || '',
    };
  },

  async handleCustomCommand(match, event) {
    const replySettings = this.replySettings || TwitchReplySettings.getDefaults();
    if (!replySettings.enabled) return { sent: false, skipped: true };
    const text = TwitchReplySettings.renderTemplate(match.customCommand.template, this.customCommandValues(event, match.command));
    if (!text) return { sent: false, skipped: true };
    await this.sendChatReply(event, text, { mode: replySettings.replyMode });
    return { sent: true, skipped: false, text };
  },

  async sendCustomCommandTest(requestSettings, customCommandId) {
    const validation = TwitchRequestSettings.validateSettings(requestSettings);
    if (!validation.ok) throw new Error(validation.errors[0]?.message || '自訂指令設定格式無效');
    const command = validation.settings.customCommands.find((item) => item.id === String(customCommandId || ''));
    if (!command) throw new Error('找不到要測試的自訂指令');
    const text = TwitchReplySettings.renderTemplate(command.template, {
      ...this.customCommandValues({}, command.command),
      ...TwitchReplySettings.sampleValues(),
      command: command.command,
    });
    const message = `【自訂指令測試】${text}`;
    await this.sendChatReply({}, message, { mode: 'plain' });
    return { commandId: command.id, text: message };
  },

  simulateSongRequest(input = {}) {
    const rules = this.requestSettings || TwitchRequestSettings.getDefaults();
    const role = ['viewer', 'subscriber', 'vip', 'moderator', 'broadcaster'].includes(input.viewerRole) ? input.viewerRole : 'viewer';
    const viewerName = safeHistoryText(input.user || '測試觀眾', 40) || '測試觀眾';
    const badges = role === 'subscriber' ? [{ set_id: 'subscriber' }]
      : role === 'vip' ? [{ set_id: 'vip' }]
        : role === 'moderator' ? [{ set_id: 'moderator' }]
          : role === 'broadcaster' ? [{ set_id: 'broadcaster' }] : [];
    const event = {
      chatter_user_id: role === 'broadcaster' ? 'sim-broadcaster' : `sim-${role}`,
      chatter_user_login: viewerName.toLocaleLowerCase().replace(/\s+/g, '-'),
      chatter_user_name: viewerName,
      broadcaster_user_id: role === 'broadcaster' ? 'sim-broadcaster' : 'sim-broadcaster',
      badges,
    };
    const checks = [];
    const reject = (replyKey, reason) => ({
      accepted: false,
      replyKey,
      reason,
      checks,
    });
    const check = (label, passed, detail) => checks.push({ label, passed: !!passed, detail: safeHistoryText(detail, 180) });
    const command = rules.commands.request;
    const url = safeHistoryText(input.url, 600);
    const parsedUrl = parseYouTubeUrl(url);
    const metadata = {
      title: safeHistoryText(input.title || '模擬歌曲', 300),
      author: safeHistoryText(input.artist || '模擬歌手', 200),
      channelId: safeHistoryText(input.channelId || '', 120),
      duration: Math.max(0, Number(input.durationSeconds) || 0),
    };
    const baseValues = {
      user: viewerName,
      command: command.command,
      title: metadata.title,
      artist: metadata.author,
      url,
      limit: '',
      duration: metadata.duration ? formatDuration(metadata.duration) : '',
      reason: '',
      currentTitle: this.playbackSummary().current?.title || '',
      currentArtist: this.playbackSummary().current?.artist || '',
      nextTitle: this.playbackSummary().next?.title || '',
      queue: String(this.playbackSummary().queuedCount || 0),
      requestCount: String(Number(input.pendingCount) || 0),
    };
    const withReply = (outcome) => {
      const reply = (this.replySettings || TwitchReplySettings.getDefaults()).replies?.[outcome.replyKey];
      const repliesEnabled = !!(this.replySettings || TwitchReplySettings.getDefaults()).enabled && !!reply?.enabled;
      const text = repliesEnabled ? TwitchReplySettings.renderTemplate(reply.template, { ...baseValues, reason: outcome.reason, limit: outcome.limit || '' }) : '';
      return {
        ...outcome,
        finalReply: text || '（自動回覆目前關閉）',
        willReply: !!text,
      };
    };
    const permission = TwitchRequestSettings.permissionAllows(event, command.permissionLevel);
    check('使用者資格', permission, permission ? '符合點歌資格' : '不符合目前點歌資格');
    if (!permission) return withReply(reject('permissionDenied', '使用者資格不符'));
    check('點歌總開關', rules.enabled, rules.enabled ? '目前開放' : '目前暫停');
    if (!rules.enabled) return withReply(reject('requestDisabled', '目前暫停接受點歌'));
    // 從 YouTube 自動合輯（list=RD…）點進來的單曲網址仍是單曲，不算播放清單。
    const playlistLink = !!parsedUrl?.playlistId && !isSingleVideoInMix(parsedUrl);
    check('YouTube 單曲網址', !!parsedUrl?.videoId && !playlistLink, playlistLink ? '偵測到播放清單網址' : (parsedUrl?.videoId ? '影片 ID 有效' : '網址無效'));
    if (!parsedUrl?.videoId) return withReply(reject('invalidLink', '沒有提供有效的 YouTube 單曲連結'));
    if (playlistLink) return withReply(reject('playlistNotAllowed', '播放清單連結不屬於單曲點歌'));
    const preBlock = TwitchRequestSettings.findBlacklistMatch(rules, { event, videoId: parsedUrl.videoId, phase: 'pre' });
    check('前置黑名單', !preBlock, preBlock?.reason || (preBlock ? '命中黑名單' : '未命中'));
    if (preBlock) return withReply(reject('blockedRequest', preBlock.reason || '這位使用者或影片已被點歌規則封鎖'));
    const simulatedOnline = typeof input.streamOnline === 'boolean' ? input.streamOnline : this.streamOnline;
    check('直播狀態', !rules.liveOnly || simulatedOnline, rules.liveOnly ? (simulatedOnline ? '模擬直播中' : '模擬未開台') : '規則不限制直播狀態');
    if (rules.liveOnly && !simulatedOnline) return withReply(reject('streamOffline', '目前只在直播期間接受點歌'));
    const fairnessExempt = rules.fairnessModeratorExempt && TwitchRequestSettings.rolesForEvent(event).moderator;
    const sessionUserCount = Math.max(0, Number(input.sessionUserCount) || 0);
    const sessionCount = Math.max(0, Number(input.sessionCount) || 0);
    check('每人每場上限', fairnessExempt || rules.perUserSessionLimit === 0 || sessionUserCount < rules.perUserSessionLimit, fairnessExempt ? '管理員豁免' : (rules.perUserSessionLimit ? `${sessionUserCount}/${rules.perUserSessionLimit}` : '不限'));
    if (!fairnessExempt && rules.perUserSessionLimit > 0 && sessionUserCount >= rules.perUserSessionLimit) return withReply({ ...reject('sessionUserLimit', '本場個人點歌已達上限'), limit: String(rules.perUserSessionLimit) });
    check('全場點歌上限', fairnessExempt || rules.sessionRequestLimit === 0 || sessionCount < rules.sessionRequestLimit, fairnessExempt ? '管理員豁免' : (rules.sessionRequestLimit ? `${sessionCount}/${rules.sessionRequestLimit}` : '不限'));
    if (!fairnessExempt && rules.sessionRequestLimit > 0 && sessionCount >= rules.sessionRequestLimit) return withReply({ ...reject('sessionLimit', '本場點歌已達總上限'), limit: String(rules.sessionRequestLimit) });
    const duplicateFlags = {
      pending: !!input.pendingDuplicate,
      playlist: !!input.playlistDuplicate,
      session: !!input.sessionDuplicate,
      recent: !!input.recentDuplicate,
    };
    const sources = duplicateSources(rules.duplicateScope);
    const duplicate = !fairnessExempt && sources.some((source) => duplicateFlags[source]);
    check('重複歌曲範圍', !duplicate, !sources.length ? '規則允許重複'
      : fairnessExempt ? '管理員豁免' : (duplicate ? '模擬來源已有同一首歌' : '模擬來源沒有同一首歌'));
    if (duplicate) return withReply(reject('duplicatePending', '同一首歌已在模擬的重複檢查範圍內'));
    const pendingCount = Math.max(0, Number(input.pendingCount) || 0);
    const userPendingCount = Math.max(0, Number(input.userPendingCount) || 0);
    check('待確認總上限', pendingCount < rules.maxPending, `${pendingCount}/${rules.maxPending}`);
    if (pendingCount >= rules.maxPending) return withReply({ ...reject('queueFull', '待確認點歌已達總上限'), limit: String(rules.maxPending) });
    check('每人待確認上限', rules.perUserPending === 0 || userPendingCount < rules.perUserPending, rules.perUserPending ? `${userPendingCount}/${rules.perUserPending}` : '不限');
    if (rules.perUserPending > 0 && userPendingCount >= rules.perUserPending) return withReply({ ...reject('userLimitReached', '你目前的待確認點歌已達上限'), limit: String(rules.perUserPending) });
    const postBlock = TwitchRequestSettings.findBlacklistMatch(rules, { event, videoId: parsedUrl.videoId, metadata, phase: 'post' });
    check('影片資料黑名單', !postBlock, postBlock?.reason || (postBlock ? '命中黑名單' : '未命中'));
    if (postBlock) return withReply(reject('blockedRequest', postBlock.reason || '這個 YouTube 頻道或影片標題已被點歌規則封鎖'));
    check('歌曲長度', rules.maxDurationMinutes === 0 || metadata.duration <= rules.maxDurationMinutes * 60, rules.maxDurationMinutes ? `${formatDuration(metadata.duration)}/${rules.maxDurationMinutes}:00` : '不限');
    if (rules.maxDurationMinutes > 0 && metadata.duration > rules.maxDurationMinutes * 60) return withReply({ ...reject('durationExceeded', `歌曲超過 ${rules.maxDurationMinutes} 分鐘限制`), limit: String(rules.maxDurationMinutes) });
    return withReply({ accepted: true, replyKey: 'received', reason: '', checks });
  },

  async handleChatMessage(event, fallbackId) {
    if (await this.runInterceptor(this.chatInterceptor, '聊天', event)) return;
    const text = String(event.message && event.message.text || '').trim();
    const rules = this.requestSettings || TwitchRequestSettings.getDefaults();
    // 全形「！挑戰」同樣要認得（指令比對在 matchCommand 裡做 NFKC，這裡也一致）
    const challengeCommand = text.normalize('NFKC').match(/^!(?:挑戰|challenge)(?:\s+([\s\S]*))?$/iu);
    let input = text;
    if (challengeCommand) {
      try {
        if (this.getPracticeHistoryService().getSettings().viewerRequestsEnabled !== true) return;
      } catch (err) {
        log.warn(`Twitch 練唱挑戰設定讀取失敗：${err.message}`);
        return;
      }
      // Resolve the configured request command so enabled/permissions/cooldowns
      // and every existing request rule remain shared with ordinary song requests.
      const requestCommand = TwitchRequestSettings.getCommand(rules, 'request');
      if (!requestCommand?.enabled) return;
      input = `${requestCommand.command} ${challengeCommand[1] || ''}`.trim();
    }
    const match = TwitchRequestSettings.matchCommand(input, rules);
    if (!match || (challengeCommand && match.key !== 'request')) return;
    const command = match.command;
    const commandSettings = match.settings;
    const cooldownKey = match.kind === 'custom' ? `custom:${match.key}` : match.key;
    const fairnessExempt = match.key === 'request' && this.requestFairnessExempt(event);
    const earlyCooldown = fairnessExempt ? 0 : this.commandCooldown(cooldownKey, commandSettings, event);
    if (earlyCooldown > 0) {
      await this.sendCommandReply(event, 'cooldownActive', { command, seconds: earlyCooldown });
      return;
    }
    if (!TwitchRequestSettings.permissionAllows(event, commandSettings.permissionLevel)
      || (match.definition?.adminOnly && !TwitchRequestSettings.rolesForEvent(event).moderator)) {
      if (!fairnessExempt) this.recordCommandCooldown(cooldownKey, commandSettings, event);
      await this.sendCommandReply(event, 'permissionDenied', { command });
      return;
    }
    if (match.definition?.adminOnly) {
      const remainingSeconds = this.commandCooldown(match.key, commandSettings, event);
      if (remainingSeconds > 0) {
        await this.sendConfiguredReply(event, 'cooldownActive', { command, seconds: remainingSeconds });
        return;
      }
      try {
        await this.handleAdminCommand(match.key, event, match.argument);
        this.recordCommandCooldown(match.key, commandSettings, event);
      } catch (err) {
        log.warn(`Twitch 管理員指令失敗（${match.key}）：${err.message}`);
        await this.sendConfiguredReply(event, 'adminActionFailed', { reason: String(err.message || '未知錯誤').slice(0, 240) });
      }
      return;
    }
    if (match.kind === 'custom') {
      const remainingSeconds = this.commandCooldown(`custom:${match.key}`, commandSettings, event);
      if (remainingSeconds > 0) {
        await this.sendConfiguredReply(event, 'cooldownActive', { command, seconds: remainingSeconds });
        return;
      }
      try {
        await this.handleCustomCommand(match, event);
        this.recordCommandCooldown(`custom:${match.key}`, commandSettings, event);
      } catch (err) {
        log.warn(`Twitch 自訂指令失敗（${match.key}）：${err.message}`);
      }
      return;
    }
    if (match.key !== 'request') {
      await this.handleSelfServiceCommand(match.key, event);
      this.recordCommandCooldown(match.key, commandSettings, event);
      return;
    }
    if (!rules.enabled) {
      if (!fairnessExempt) this.recordCommandCooldown(match.key, commandSettings, event);
      await this.sendCommandReply(event, 'requestDisabled', { command });
      return;
    }
    const requestId = event.message_id || fallbackId || crypto.randomUUID();
    let url = String(match.argument || '').trim();
    let challenge = null;
    if (challengeCommand) {
      const argument = url.match(/^(\d+(?:\.\d+)?)\s+(\S+)$/u);
      const targetScore = argument ? Number(argument[1]) : NaN;
      if (!Number.isFinite(targetScore) || targetScore < 0 || targetScore > 100) {
        if (!fairnessExempt) this.recordCommandCooldown(match.key, commandSettings, event);
        await this.rejectSongRequest({ event, key: 'invalidLink', values: { command, linkOnly: true },
          reason: '挑戰格式：!挑戰 0～100 的目標分數 YouTube 單曲連結' });
        return;
      }
      url = argument[2];
      challenge = { targetScore };
    }
    // Reserve the configured cooldown before the first network await.
    if (!fairnessExempt) this.recordCommandCooldown(match.key, commandSettings, event);
    await this.handleSongRequestInput({ event, requestId, url, command, source: 'chat', challenge });
  },

  async handleSongRequestInput(input, work = null, metadata = null) {
    const { event, requestId, command, source, redemption = null, challenge = null } = input;
    let { url } = input;
    if (this.closed || (work && !work.current())) return false;
    if (!work && (this.requestLookups.has(requestId) || this.pendingRequests.has(requestId))) return false;
    const rules = this.requestSettings || TwitchRequestSettings.getDefaults();
    const history = this.historyContext({ event, source, url, redemption });
    const parsedUrl = parseYouTubeUrl(url);
    const name = String(url || '').replace(/\s+/g, ' ').trim();
    const searchByName = source === 'chat' && !redemption && !challenge && !parsedUrl
      && name.length >= 2 && name.length <= 100 && !name.startsWith('-')
      && !/[\u0000-\u001f\u007f]/u.test(name) && !URL_LIKE_REQUEST.test(name.normalize('NFKC'));
    history.videoId = parsedUrl?.videoId || '';
    if (metadata) history.metadata = metadata;
    if (work) {
      const refusal = source === 'chat' ? currentRequestRefusal(rules, event) : (!rules.enabled && 'requestDisabled');
      if (refusal) {
        work.finish(refusal);
        if (redemption) await this.rejectSongRequest({ event, key: refusal, values: { command }, redemption, reason: '點歌設定已變更', history });
        else await this.sendCommandReply(event, refusal, { command }, true);
        return false;
      }
    }
    const reject = details => {
      work?.finish(details.key);
      return this.rejectSongRequest(details);
    };
    if (!parsedUrl?.videoId && !searchByName) {
      await reject({ event, key: 'invalidLink', values: { command, linkOnly: !!challenge }, redemption,
        reason: '沒有提供有效的 YouTube 單曲連結', history });
      return false;
    }
    if (parsedUrl?.playlistId && !isSingleVideoInMix(parsedUrl)) {
      await reject({ event, key: 'playlistNotAllowed', values: { url }, redemption, reason: '播放清單連結不屬於單曲點歌', history });
      return false;
    }
    // 觀眾從 YouTube 自動合輯（list=RD…&start_radio=1）複製的單曲網址：只留影片本身，
    // 後面查資料、記錄、匯入都不帶那串合輯參數。
    if (parsedUrl?.playlistId) url = `https://www.youtube.com/watch?v=${parsedUrl.videoId}`;
    const preMetadataBlock = TwitchRequestSettings.findBlacklistMatch(rules, {
      event, videoId: parsedUrl?.videoId, phase: 'pre',
    });
    if (preMetadataBlock) {
      const reason = preMetadataBlock.reason || '這位使用者或影片已被點歌規則封鎖';
      this.notifyRouteBlocked(this.activeRequestRoute(), { videoId: parsedUrl?.videoId, event, reason });
      await reject({ event, key: 'blockedRequest', values: { url, reason }, redemption, reason, history });
      return false;
    }
    // 播放模式：先看「絕對不播」（不管誰點、不管哪種收歌方式，管理員也不例外），再看收不收點歌。
    const route = this.activeRequestRoute();
    if (route) {
      const neverPlay = parsedUrl?.videoId && this.routeBlockMatch(route, { videoId: parsedUrl.videoId });
      if (neverPlay) {
        const reason = neverPlay.reason || '這首歌在黑名單裡';
        this.notifyRouteBlocked(route, { title: '', videoId: parsedUrl.videoId, event, reason });
        await reject({ event, key: 'blockedRequest', values: { url, reason }, redemption, reason, history });
        return false;
      }
      if (route.mode !== 'review' && route.mode !== 'auto') {
        await reject({ event, key: 'requestDisabled', values: { command, url }, redemption, reason: '播放模式目前不收點歌', history });
        return false;
      }
    }
    const lane = route ? 'player' : 'live';
    const lanePending = this.pendingInLane(lane);
    const fairnessExempt = this.requestFairnessExempt(event);
    if (!fairnessExempt && rules.liveOnly && !this.streamOnline) {
      await reject({ event, key: 'streamOffline', values: { url }, redemption, reason: '目前只在直播期間接受點歌', history });
      return false;
    }
    const userKey = requesterKey(event);
    if (!fairnessExempt && rules.perUserSessionLimit > 0 && (this.requestSession.session.byUser[userKey] || 0) >= rules.perUserSessionLimit) {
      await reject({ event, key: 'sessionUserLimit', values: { url, limit: rules.perUserSessionLimit }, redemption, reason: '本場個人點歌已達上限', history });
      return false;
    }
    if (!fairnessExempt && rules.sessionRequestLimit > 0 && this.requestSession.session.acceptedCount >= rules.sessionRequestLimit) {
      await reject({ event, key: 'sessionLimit', values: { url, limit: rules.sessionRequestLimit }, redemption, reason: '本場點歌已達總上限', history });
      return false;
    }
    if (!fairnessExempt && parsedUrl?.videoId) {
      const duplicateAt = this.duplicateScopeMatch(parsedUrl.videoId, route);
      if (duplicateAt) {
        await reject({ event, key: 'duplicatePending', values: { url, reason: duplicateAt }, redemption, reason: `同一首歌已在${duplicateAt}`, history });
        return false;
      }
    }
    if (lanePending.length >= rules.maxPending) {
      await reject({ event, key: 'queueFull', values: { url, limit: rules.maxPending }, redemption, reason: '待確認點歌已達總上限', history });
      return false;
    }
    if (userKey && rules.perUserPending > 0) {
      const userPending = lanePending.filter((request) => request.requesterId === userKey).length;
      if (userPending >= rules.perUserPending) {
        await reject({ event, key: 'userLimitReached', values: { url, limit: rules.perUserPending }, redemption, reason: '你目前的待確認點歌已達上限', history });
        return false;
      }
    }
    if (!metadata) {
      const job = work || beginLookup(this, { requestId, event, source, byName: searchByName });
      if (!job) {
        if (searchByName) await this.sendCommandReply(event, 'songNameSearchBusy', { command });
        else await this.rejectSongRequest({ event, key: 'queueFull', values: { url }, redemption, reason: '點歌查詢已滿', history });
        return false;
      }
      try {
        if (searchByName) {
          let candidate;
          try {
            candidate = await this.lookupSongRequestName(name, job);
            job.signal.throwIfAborted();
          } catch (error) {
            job.finish('searchFailed');
            if (job.current()) await this.sendCommandReply(event, 'songNameSearchFailed', { command }, true);
            return false;
          }
          job.metrics.searchMs = Date.now() - job.start;
          if (!candidate) {
            job.finish('noMatch');
            if (job.current()) await this.sendCommandReply(event, 'songNameNotFound', { command }, true);
            return false;
          }
          // Run video-ID checks before inspection, even for a cached match.
          return await this.handleSongRequestInput({ ...input, url: `https://www.youtube.com/watch?v=${candidate.videoId}` }, job);
        }
        try {
          metadata = await this.fetchYouTubeMetadata(url, job);
          job.signal.throwIfAborted();
          if (!metadata?.title) throw new Error('影片資料不完整');
        } catch (error) {
          job.finish(error?.code === 'IMPORT_CANCELLED' ? 'inspectTimeout' : 'inspectFailed');
          if (!job.current()) return false;
          await this.rejectSongRequest({
            event, key: 'importFailure', redemption, history, historyResult: 'failed',
            reason: '無法讀取這個 YouTube 連結的影片資料，請稍後再試',
            values: { url, reason: '無法讀取影片資料，請稍後再試' },
          });
          return false;
        }
        job.metrics.inspectMs = Date.now() - job.start - (job.metrics.searchMs || 0);
        job.finish('resolved');
        // Re-evaluate current limits, duplicates, role, lane and blocklists
        // atomically with admission. No Helix reply holds a lookup slot.
        return this.handleSongRequestInput({ ...input, url }, job, metadata);
      } finally {
        job.finish();
      }
    }
    const postMetadataBlock = TwitchRequestSettings.findBlacklistMatch(rules, {
      event, videoId: parsedUrl.videoId, metadata, phase: 'post',
    });
    if (postMetadataBlock) {
      const reason = postMetadataBlock.reason || '這個 YouTube 頻道或影片標題已被點歌規則封鎖';
      this.notifyRouteBlocked(this.activeRequestRoute(), { title: metadata.title, videoId: parsedUrl.videoId, event, reason });
      await this.rejectSongRequest({
        event, key: 'blockedRequest', redemption, reason,
        values: { title: metadata.title, artist: metadata.author, url, reason }, history,
      });
      return false;
    }

    if (route) {
      const neverPlay = this.routeBlockMatch(route, {
        videoId: parsedUrl.videoId, title: metadata.title, channel: metadata.author, channelId: metadata.channelId,
      });
      if (neverPlay) {
        const reason = neverPlay.reason || '這首歌在黑名單裡';
        this.notifyRouteBlocked(route, { title: metadata.title, videoId: parsedUrl.videoId, event, reason });
        await this.rejectSongRequest({
          event, key: 'blockedRequest', redemption, reason,
          values: { title: metadata.title, artist: metadata.author, url, reason }, history,
        });
        return false;
      }
    }
    if (!metadata.channelId && !metadata.assessment?.channelId && rules.blacklist.some(rule => rule.enabled && rule.type === 'channel'
      && (!rule.expiresAt || rule.expiresAt > Date.now()) && !(rule.moderatorExempt && TwitchRequestSettings.rolesForEvent(event).moderator))) {
      const reason = '無法確認影片頻道，請稍後再試';
      await this.rejectSongRequest({ event, key: 'importFailure', redemption, reason, values: { reason, url }, history });
      return false;
    }
    if (rules.maxDurationMinutes > 0 && !(metadata.duration > 0)) {
      const reason = '無法確認歌曲長度，請稍後再試';
      await this.rejectSongRequest({ event, key: 'importFailure', redemption, reason, values: { reason, url }, history });
      return false;
    }
    if (rules.maxDurationMinutes > 0 && metadata.duration > rules.maxDurationMinutes * 60) {
      await this.rejectSongRequest({
        event, key: 'durationExceeded', redemption, reason: `歌曲超過 ${rules.maxDurationMinutes} 分鐘限制`,
        values: { title: metadata.title, artist: metadata.author, url, duration: formatDuration(metadata.duration), limit: rules.maxDurationMinutes }, history,
      });
      return false;
    }
    const request = {
      requestId,
      url,
      requester: event.chatter_user_name || event.chatter_user_login || '觀眾',
      requesterId: userKey,
      challenge: source === 'chat' && !redemption ? challenge : null,
      source,
      rewardRedemption: redemption,
      title: metadata.title,
      author: metadata.author,
      thumbnail: metadata.thumbnail,
      metadataAvailable: metadata.metadataAvailable,
      videoId: parsedUrl.videoId,
      duration: metadata.duration || 0,
      durationWarning: !!metadata.assessment?.warningTypes?.includes('too-long'),
      assessment: metadata.assessment || null,
    };
    const createdAt = Date.now();
    const pendingRequest = {
      ...request,
      shortId: this.createShortRequestId(),
      historyId: history.id,
      event,
      createdAt,
      priority: createdAt,
      expiresAt: createdAt + REQUEST_TTL_MS,
      ...(route ? { lane: 'player' } : {}),
    };
    // 播放模式：交給播放模式的待確認區，不送到直播面板（直播的待確認區不會出現這筆）。
    let accepted;
    if (route) {
      try { accepted = typeof route.accept === 'function' && route.accept(this.serializePendingRequest(pendingRequest)) === true; } catch (err) {
        log.warn(`播放模式接收點歌失敗：${err.message}`);
        accepted = false;
      }
    } else {
      accepted = typeof this.onSongRequest === 'function' && this.onSongRequest(this.serializePendingRequest(pendingRequest));
    }
    if (work) log.perf('twitch-request-panel', Date.now() - work.start, { trace: work.trace, accepted: !!accepted });
    if (!accepted) {
      await this.rejectSongRequest({
        event, key: 'panelUnavailable', redemption, reason: '控制面板目前無法接收點歌',
        values: { title: request.title, artist: request.author, url }, history,
      });
      return false;
    }
    const consecutiveRequester = this.recordAcceptedRequest(event, parsedUrl.videoId);
    this.pendingRequests.set(requestId, pendingRequest);
    this.scheduleRequestExpiry(requestId);
    this.persistPendingRequests();
    this.notifyPendingRequestsChanged();
    this.recordHistory(this.historyEntryFromRequest(pendingRequest, {
      result: 'pending', rewardStatus: redemption ? 'pending' : 'not-applicable',
    }));
    let pendingReply = true;
    let stillPending = null;
    if (route && route.mode === 'auto' && typeof route.autoPlace === 'function') {
      // 插歌成功由結算回覆，不重複回「收到」。若佇列已滿，這筆仍保留在待確認區。
      pendingReply = false;
      try {
        const placement = await route.autoPlace(requestId);
        if (placement?.ok === false && placement.code === 'QUEUE_FULL') {
          stillPending = () => this.pendingRequests.get(requestId) === pendingRequest
            && !pendingRequest.importResult?.success && !this.settlingRequests.has(requestId);
          pendingReply = stillPending();
        }
      } catch (err) { log.warn(`播放模式自動插歌失敗：${err.message}`); }
    }
    if (pendingReply) {
      // 確認制（含直接插歌遇到滿佇列）：不自動下載，等待主播確認。
      const replyStarted = Date.now();
      await this.sendConfiguredReply(event, source === 'channel-points' ? 'rewardReceived' : 'received', {
        title: request.title, artist: request.author, url, cost: redemption?.cost || '', requestId: pendingRequest.shortId,
      }, stillPending);
      if (work) log.perf('twitch-request-reply', Date.now() - replyStarted, { trace: work.trace, totalMs: Date.now() - work.start });
    }
    if (consecutiveRequester && rules.warnConsecutiveRequests) {
      await this.sendConfiguredReply(event, 'consecutiveRequesterWarning', {
        title: request.title, artist: request.author, url,
      });
    }
    this.pruneRequests();
    return true;
  },

  /** 播放模式的「絕對不播」比對（不看點歌人、不看管理員豁免）。出錯時當作命中：寧可不收，不能誤播。 */
  routeBlockMatch(route, metadata) {
    if (typeof route?.blocked !== 'function') return null;
    try { return route.blocked(metadata) || null; } catch (err) {
      log.warn(`播放模式黑名單比對失敗：${err.message}`);
      return { reason: '目前無法確認這首歌能不能播' };
    }
  },

  notifyRouteBlocked(route, { title = '', videoId = '', event = null, reason = '' } = {}) {
    if (typeof route?.notifyBlocked !== 'function') return;
    try {
      route.notifyBlocked({ title: title || '', requester: event?.chatter_user_name || event?.chatter_user_login || '', reason });
    } catch (err) { log.warn(`播放模式黑名單提示失敗：${err.message}`); }
  },

  async sendConfiguredReply(event, replyKey, values = {}, stillPending = null) {
    const settings = this.replySettings || TwitchReplySettings.getDefaults();
    const reply = settings.replies && settings.replies[replyKey];
    if (!settings.enabled || !reply || !reply.enabled) return { sent: false, skipped: true };
    const template = replyKey === 'invalidLink' && values.linkOnly
      && reply.template === TwitchReplySettings.INVALID_LINK_REPLY_TEMPLATE
      ? TwitchReplySettings.LINK_ONLY_REPLY_TEMPLATE
      : reply.template;
    const text = TwitchReplySettings.renderTemplate(template, {
      user: event?.chatter_user_name || event?.chatter_user_login || '觀眾',
      command: TwitchRequestSettings.getCommand(this.requestSettings, 'request')?.command || this.config.twitchRequestCommand || '!點歌',
      title: '', artist: '', reason: '', position: '', queue: '', url: '',
      seconds: '', limit: '', duration: '', cost: '',
      currentTitle: '', currentArtist: '', nextTitle: '', nextArtist: '', requestCount: '',
      ...values,
    });
    if (!text) return { sent: false, skipped: true };
    const progress = replyKey === 'requestProcessing';
    try {
      const sent = await this.sendChatReply(event, text, { mode: settings.replyMode, progress, stillPending });
      if (stillPending && sent === false) return { sent: false, skipped: true };
    } catch (error) {
      if (stillPending && !stillPending()) return { sent: false, skipped: true };
      if (progress || settings.replyMode !== 'reply' || !event?.message_id) throw error;
      const sent = await this.sendChatReply(event, text, { mode: 'mention', stillPending });
      if (stillPending && sent === false) return { sent: false, skipped: true };
    }
    return { sent: true, skipped: false };
  },

  async sendReplyTest(settings, replyKey) {
    const validation = TwitchReplySettings.validateSettings(settings);
    if (!validation.ok) throw new Error(validation.errors[0]?.message || 'Twitch 回覆設定格式無效');
    const definition = TwitchReplySettings.REPLY_DEFINITIONS.find((item) => item.key === replyKey);
    if (!definition) throw new Error('找不到要測試的 Twitch 回覆項目');
    const reply = validation.settings.replies[replyKey];
    const text = TwitchReplySettings.renderTemplate(reply.template, {
      ...TwitchReplySettings.sampleValues(),
      command: TwitchRequestSettings.getCommand(this.requestSettings, 'request')?.command || this.config.twitchRequestCommand || '!點歌',
    });
    const message = `【回覆測試】${text}`;
    await this.sendChatReply({}, message, { mode: 'plain' });
    return { replyKey, text: message };
  },

  async sendChatReply(event, text, { mode = 'mention', progress = false, stillPending = null } = {}) {
    if (stillPending && !stillPending()) return false;
    const authorized = await this.ensureToken();
    if (stillPending && !stillPending()) return false;
    if (!authorized) throw new Error('Twitch 授權已失效');
    const userName = event.chatter_user_name || event.chatter_user_login || '觀眾';
    const messageId = String(event.message_id || '');
    const useThreadReply = mode === 'reply' && !!messageId;
    const message = mode === 'plain' || useThreadReply ? text : `@${userName} ${text}`;
    const options = {
      method: 'POST',
      body: {
        broadcaster_id: this.auth.userId,
        sender_id: this.auth.userId,
        message: Array.from(message).slice(0, TwitchReplySettings.MAX_MESSAGE_LENGTH).join(''),
        ...(useThreadReply ? { reply_parent_message_id: messageId } : {}),
      },
    };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (stillPending && !stillPending()) return false;
      const response = await this.helix('/chat/messages', options);
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        const result = Array.isArray(data.data) ? data.data[0] : null;
        if (!result || result.is_sent === true) return;
        throw new Error(result.drop_reason?.message || 'Twitch 未送出聊天室回覆');
      }
      // A late progress or pending-receipt retry could arrive after the final reply.
      if (stillPending && !stillPending()) return false;
      if (progress) throw new Error('Twitch 查詢提示未送出');
      if (response.status === 401 && attempt === 0) {
        await this.refreshToken();
        continue;
      }
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === 2) throw new Error(data.message || `Twitch API ${response.status}`);
      const retryAfter = Number(response.headers?.get?.('retry-after'));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * (2 ** attempt));
    }
  },
};
