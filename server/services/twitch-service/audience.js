'use strict';

const { log, REDEMPTION_SCOPE } = require('./shared');
const { sources, topics, CHAT, REDEMPTION, activity, oneShot, snapshots } = require('./audience-events');

const firstChatLimit = 50000;
const optionalError = () => log.warn('Twitch 觀眾演出事件處理失敗，其他功能繼續運作');

function authorized(service, spec) {
  return service.hasScope(spec.scope) || !!spec.alternative && service.hasScope(spec.alternative);
}

function current(service, session) {
  return !service.closed && !service.authNeedsReauth && service.audienceSession === session &&
    !!service.wsSessionId && service.auth?.userId === session.userId;
}

function send(service, event) {
  // Do not stall the chat or redemption handler on an overlay callback.
  try { Promise.resolve(service.onAudienceEvent(event)).catch(optionalError); }
  catch (_) { optionalError(); }
}

function remember(map, key, entry, limit) {
  map.set(key, entry);
  if (map.size > limit) map.delete(map.keys().next().value);
}

function account(service) {
  const userId = service.auth.userId;
  if (service.audienceAccount?.userId !== userId) {
    service.audienceAccount = {
      userId, active: new Map(), ended: new Map(), recent: new Map(),
      first: new Set(), startedAt: 0,
    };
  }
  return service.audienceAccount;
}

function deliverActivity(service, event) {
  if (!event) return;
  const { active, ended } = account(service);
  const key = event.type + ':' + event.activityId;
  const previous = active.get(key);
  if (ended.has(key) || (previous && !event.recovery &&
    ((!previous.recovery && event.at < previous.at) || event.phase === 'begin' ||
      previous.phase === 'lock' && event.phase !== 'end'))) return;
  if (event.phase === 'end') {
    // Hype Train End has the final level/total but no progress or goal.
    if (previous && event.type === 'hype' && !event.target) {
      event.current = previous.current;
      event.target = previous.target;
    }
    active.delete(key);
    remember(ended, key, true, 128);
  } else {
    // Keep a private snapshot so a consumer cannot mutate future reconciliation.
    remember(active, key, structuredClone(event), 64);
  }
  send(service, event);
}

function observeChat(service, event, metadata, chat, first) {
  const item = oneShot('chat', CHAT, event, metadata);
  if (!item || !service.acceptAudienceEventId('chat', item.eventId)) return;
  const view = account(service);
  // EventSub's chat.message has no IRC first-msg flag. Count the first
  // viewer message this process sees per live stream, not lifetime firsts.
  const startedAt = service.audienceStreamStartedAt;
  if (first && service.streamOnline && startedAt) {
    if (view.startedAt !== startedAt) {
      view.first.clear();
      view.startedAt = startedAt;
    }
    const id = String(event.chatter_user_id).slice(0, 64);
    // Once full, skip new firsts rather than welcoming an evicted user again.
    if (view.first.size < firstChatLimit && !view.first.has(id)) {
      view.first.add(id);
      send(service, { ...item, type: 'firstChat', eventId: 'first:' + item.eventId, startedAt });
    }
  }
  if (chat) send(service, item);
}

function subscribe(service, session, spec, topic) {
  const old = session.topics.get(topic);
  if (old && old.state !== 'error') return old.job;
  const entry = { state: 'connecting' };
  session.topics.set(topic, entry);
  entry.job = (async () => {
    try {
      await service.createSubscription(topic, { broadcaster_user_id: session.userId }, spec.version || '1');
      if (entry.state !== 'revoked') entry.state = 'ready';
    } catch (_) {
      if (entry.state !== 'revoked') entry.state = 'error';
      log.warn('Twitch 選用事件訂閱未啟用：' + topic);
    }
  })();
  return entry.job;
}

// Subscribe first. Ignore an older REST result if a live update arrived
// while the snapshot was in flight. Multiple creator goals coexist by ID.
async function recover(service, type, spec, session, run) {
  const valid = () => current(service, session) && session.runs.get(type) === run &&
    service.audienceEnabled(type) && authorized(service, spec) &&
    !spec.topics.some(topic => session.topics.get(topic)?.state === 'revoked');
  if (!valid()) return;
  const first = type === 'poll' || type === 'prediction' ? '&first=1' : '';
  const response = await service.helix('/' + spec.path + '?broadcaster_id=' + encodeURIComponent(session.userId) + first);
  if (!response.ok) throw new Error('SNAPSHOT_FAILED');
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('INVALID_SNAPSHOT');
  if (!valid()) return;
  const known = new Set(), { active } = account(service);
  // A live singleton takes precedence over a stale REST row. An end or
  // delayed notification for an already-closed poll covers only that ID.
  const hasLive = type !== 'twitchGoal' && [...run.live].some(id => active.has(type + ':' + id));
  const updated = id => hasLive || run.live.has(id);
  for (const row of snapshots(type, data)) {
    const owner = row.broadcaster_user_id || row.broadcaster_id;
    if (owner && String(owner) !== session.userId) continue;
    const item = activity(type, row.status === 'LOCKED' ? 'lock' : 'progress', row, {}, true);
    if (!item) continue;
    known.add(item.activityId);
    if (!updated(item.activityId)) deliverActivity(service, item);
  }
  // Never replay an old win or a finished Hype Train. An explicit silent
  // end clears only an activity that this process had previously observed.
  for (const old of active.values()) {
    if (old.type !== type || known.has(old.activityId) || updated(old.activityId)) continue;
    const at = Date.now();
    deliverActivity(service, { ...old, phase: 'end', recovery: true, at, expiresAt: at,
      eventId: 'sync:' + type + ':' + old.activityId + ':end:' + at });
  }
}

module.exports = {
  // A fresh delivery envelope need not identify a new underlying action.
  // Keep provider identities across WebSocket reconnects, never across users.
  acceptAudienceEventId(type, id) {
    if (!id || !this.auth?.userId) return true;
    const { recent } = account(this);
    const key = type + ':' + String(id).slice(0, 200);
    if (recent.has(key)) return false;
    remember(recent, key, true, 4000);
    return true;
  },

  audienceEnabled(type) {
    if (!this.onAudienceEvent || !Object.hasOwn(sources, type)) return false;
    // An observer alone can listen to existing grants. Only an explicit
    // feature switch can expand the scopes requested at the next sign-in.
    if (typeof this.isAudienceEnabled !== 'function') return authorized(this, sources[type]);
    try { return !!this.isAudienceEnabled(type); }
    catch (_) { return false; }
  },

  audienceScopes() {
    if (typeof this.isAudienceEnabled !== 'function') return [];
    return Object.entries(sources).filter(([type, spec]) => !spec.shared && this.audienceEnabled(type))
      .map(([,spec]) => spec.scope);
  },

  audienceStatus() {
    const out = {};
    for (const [type, spec] of Object.entries(sources)) {
      const enabled = this.audienceEnabled(type), granted = authorized(this, spec);
      const statuses = (spec.topics || []).map(topic => this.audienceSession?.topics.get(topic)?.state);
      let state;
      if (!enabled) state = 'off';
      else if (!granted || this.authNeedsReauth) state = 'authorization_required';
      else if (!this.wsSessionId || this.closed) state = 'disconnected';
      else if (statuses.includes('revoked')) state = 'revoked';
      else if (this.subscriptionState !== 'ready') state = 'connecting';
      else if (type === 'reward' && this.hasScope(REDEMPTION_SCOPE)) state = this.rewardSubscriptionReady ? 'ready' : 'error';
      else if (type === 'chat' || type === 'firstChat') state = 'ready';
      else if (statuses.includes('error')) state = 'error';
      else state = statuses.every(s => s === 'ready') ? 'ready' : 'connecting';
      const scope = granted && !this.hasScope(spec.scope) ? spec.alternative : spec.scope;
      out[type] = { enabled, authorized: granted && !this.authNeedsReauth, ready: state === 'ready', state, scope };
    }
    return out;
  },

  // Transferred WebSockets keep this object. Only a new session resubscribes.
  resetAudienceSubscriptions() {
    if (this.audienceSession && this.audienceSession.userId !== this.auth?.userId) {
      this.audienceStreamStartedAt = 0;
      this.audienceAccount = null;
    }
    this.audienceSession = { userId: this.auth?.userId, topics: new Map(), runs: new Map() };
  },

  async syncAudienceSubscriptions(refreshType) {
    if (this.closed || !this.onAudienceEvent) return;
    if (!this.audienceSession || this.audienceSession.userId !== this.auth?.userId) this.resetAudienceSubscriptions();
    const session = this.audienceSession, jobs = [];
    if (current(this, session) && this.subscriptionState === 'ready') {
      for (const [type, spec] of Object.entries(sources)) {
        // Chat and managed redemptions are already subscribed by the core.
        if (spec.shared && (type !== 'reward' || this.hasScope(REDEMPTION_SCOPE))) continue;
        if (!this.audienceEnabled(type) || !authorized(this, spec)) {
          session.runs.delete(type);
          continue;
        }
        let run = session.runs.get(type);
        // A changed activity filter clears its former display. Refresh only
        // that snapshot while retaining the existing topic subscriptions.
        if (!run || (type === refreshType && spec.path)) {
          run = { live: new Set() };
          session.runs.set(type, run);
          run.job = Promise.all(spec.topics.map(topic => subscribe(this, session, spec, topic)))
            .then(() => spec.path && recover(this, type, spec, session, run))
            .catch(() => log.warn('Twitch 觀眾活動狀態暫時無法同步：' + type))
            .finally(() => { run.live = null; });
        }
        jobs.push(run.job);
      }
    }
    this.notifyStatusChange();
    await Promise.all(jobs);
    if (jobs.length && current(this, session)) this.notifyStatusChange();
  },

  revokeAudienceSubscription(topic) {
    if (!topics.has(topic) || topic === CHAT) return false;
    // Only a read-only observer owns an optional redemption subscription.
    // Managed redemptions still belong to the core request/settlement flow.
    if (topic === REDEMPTION && (this.hasScope(REDEMPTION_SCOPE) || !this.audienceSession?.topics.has(topic))) return false;
    if (!this.audienceSession) this.resetAudienceSubscriptions();
    const entry = this.audienceSession.topics.get(topic) || {};
    entry.state = 'revoked';
    this.audienceSession.topics.set(topic, entry);
    if (topic === REDEMPTION) this.rewardSubscriptionReady = false;
    this.notifyStatusChange();
    return true;
  },

  observeAudienceNotification(topic, event, metadata) {
    const type = topics.get(topic);
    if (!type || !this.onAudienceEvent || this.authNeedsReauth ||
      !this.auth?.userId || event.broadcaster_user_id !== this.auth.userId) return;
    const spec = sources[type];
    if (!authorized(this, spec) || this.audienceSession?.topics.get(topic)?.state === 'revoked') return;
    const enabled = this.audienceEnabled(type);
    const first = topic === CHAT && this.audienceEnabled('firstChat');
    if (!enabled && !first) return;
    try {
      if (topic === CHAT) return observeChat(this, event, metadata, enabled, first);
      if (spec.path) {
        const item = activity(type, topic.split('.').pop(), event, metadata);
        if (!item) return;
        this.audienceSession?.runs.get(type)?.live?.add(item.activityId);
        return deliverActivity(this, item);
      }
      const item = oneShot(type, topic, event, metadata);
      if (!item) return;
      if (topic === REDEMPTION && !this.acceptAudienceEventId('reward', item.eventId)) return;
      send(this, item);
    } catch (_) { optionalError(); }
  },
};
