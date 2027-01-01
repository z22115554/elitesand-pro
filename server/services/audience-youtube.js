'use strict';

// Public live broadcasts only. Do not share browser sessions, cookies, OAuth
// tokens or download settings with the YouTube Data API client.
// https://developers.google.com/youtube/v3/live/docs/liveChatMessages/list
const API = 'https://youtube.googleapis.com/youtube/v3/';
const VIDEO_FIELDS = 'items(id,status/privacyStatus,liveStreamingDetails(activeLiveChatId,actualStartTime,actualEndTime))';
const CHAT_FIELDS = 'nextPageToken,pollingIntervalMillis,offlineAt,items(id,authorDetails/displayName,' +
  'snippet(type,publishedAt,newSponsorDetails,memberMilestoneChatDetails,membershipGiftingDetails,superChatDetails,superStickerDetails))';
const MIN_INTERVAL = 5000;
const MAX_WAIT = 60 * 60 * 1000;
const TIMEOUT = 15000;
const MAX_RETRIES = 4;
const SEEN = 10000;
const clean = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const token = s => typeof s === 'string' && s.length > 0 && s.length <= 4096 && !/[\s\u0000-\u001f]/.test(s);
const positive = n => Number.isSafeInteger(n) && n > 0;

function parseYouTubeMessage(item, { allowUnknownMonths = false } = {}) {
  const s = item?.snippet;
  if (!token(item?.id) || item.id.length > 512 || typeof s?.publishedAt !== 'string') return null;
  const at = Date.parse(s.publishedAt);
  if (!Number.isFinite(at) || at <= 0) return null;
  const name = clean(item.authorDetails?.displayName, 60);
  const common = { source: 'youtube', eventId: item.id, key: s.type, at, name, anonymous: !name,
    title: '', message: '', count: 1, amount: 0, currency: '', months: 0 };
  switch (s.type) {
    case 'newSponsorEvent':
      return { ...common, type: 'membership', title: clean(s.newSponsorDetails?.memberLevelName, 120) };
    case 'memberMilestoneChatEvent': {
      const d = s.memberMilestoneChatDetails;
      // Some event sources identify a milestone but only supply a localized
      // label. Never invent a month count or silently turn it into a new join.
      const unknown = allowUnknownMonths && d?.memberMonth === null;
      if (!unknown && (!positive(d?.memberMonth) || d.memberMonth > 9999)) return null;
      return { ...common, type: 'membership', months: unknown ? 0 : d.memberMonth,
        title: clean(d.memberLevelName, 120), message: clean(d.userComment, 400) };
    }
    case 'membershipGiftingEvent': {
      const d = s.membershipGiftingDetails;
      if (!positive(d?.giftMembershipsCount) || d.giftMembershipsCount > 9999999) return null;
      return { ...common, type: 'gift', count: d.giftMembershipsCount, title: clean(d.giftMembershipsLevelName, 120) };
    }
    case 'superChatEvent':
    case 'superStickerEvent': {
      const sticker = s.type === 'superStickerEvent';
      const d = sticker ? s.superStickerDetails : s.superChatDetails;
      if (!['string', 'number'].includes(typeof d?.amountMicros) ||
        !/^\d{1,16}$/.test(d.amountMicros) || !positive(Number(d.amountMicros)) ||
        typeof d.currency !== 'string' || !/^[a-z]{3}$/i.test(d.currency)) return null;
      return { ...common, type: 'superchat', amount: Number(d.amountMicros) / 1e6,
        currency: d.currency.toUpperCase(), title: clean(sticker ? d.superStickerMetadata?.altText : d.amountDisplayString, 120),
        message: sticker ? '' : clean(d.userComment, 400) };
    }
    // A giftMembershipReceivedEvent is a receipt for an already counted
    // purchase. Ignore it, tombstones, moderation activity and ordinary chat.
    default: return null;
  }
}

function errorCode(status, error) {
  const reasons = [error?.status, ...(Array.isArray(error?.errors) ? error.errors.map(e => e?.reason) : []),
    ...(Array.isArray(error?.details) ? error.details.map(e => e?.reason) : [])];
  const has = (...names) => names.some(key => reasons.includes(key));
  if (has('liveChatEnded')) return 'offline';
  if (has('liveChatDisabled')) return 'disabled';
  if (has('dailyLimitExceeded', 'quotaExceeded', 'dailyLimitExceededUnreg')) return 'quota';
  if (has('invalidPageToken')) return 'cursor';
  if (has('rateLimitExceeded', 'userRateLimitExceeded', 'RESOURCE_EXHAUSTED') || status === 429) return 'limited';
  if (has('liveChatNotFound', 'videoNotFound') || status === 404) return 'notFound';
  if (has('keyInvalid', 'API_KEY_INVALID', 'API_KEY_SERVICE_BLOCKED', 'accessNotConfigured') ||
      status === 401 || status === 403) return 'auth';
  return status >= 500 || status === 408 ? 'network' : 'invalid';
}
function retryAfter(response, now) {
  const value = response.headers?.get?.('retry-after');
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  return Math.max(0, (Date.parse(value) || 0) - now);
}
function notify(callback, data) {
  // A failing consumer must not cause an entire paid page to be replayed.
  try { Promise.resolve(callback?.(data)).catch(() => {}); } catch (_) { /* isolated subscriber */ }
}

function createYouTubeAudience({ onEvent, onStatus, fetch = globalThis.fetch, now = Date.now, timers = globalThis } = {}) {
  let active = null;
  let current = { state: 'idle', videoId: '', code: '', nextAt: 0 };
  const status = () => ({ ...current });
  function publish(state, videoId, code = '', nextAt = 0) {
    current = { state, videoId, code, nextAt };
    notify(onStatus, status());
    return status();
  }
  function cancel() {
    const run = active;
    if (!run) return;
    active = null;
    run.apiKey = '';
    if (run.timer != null) timers.clearTimeout(run.timer);
    run.abort?.();
    run.seen.clear();
  }
  function finish(run, code) {
    if (active !== run) return;
    cancel();
    publish(code === 'offline' ? 'ended' : 'error', run.videoId, code);
  }
  function later(run, delay, code = '') {
    if (active !== run) return;
    run.timer = timers.setTimeout(() => {
      run.timer = null;
      if (active === run) poll(run);
    }, delay);
    run.timer?.unref?.();
    publish(code ? 'retrying' : 'live', run.videoId, code, now() + delay);
  }

  async function request(run, endpoint, params) {
    const url = API + endpoint + '?' + new URLSearchParams(params);
    const controller = new AbortController();
    const cancelled = new Promise((_, reject) => {
      run.abort = () => {
        controller.abort();
        reject(new Error('cancelled'));
      };
    });
    const timeout = timers.setTimeout(run.abort, TIMEOUT);
    timeout?.unref?.();
    // Only fixed Google endpoints, never follow a redirect with a credential.
    // Keep the key out of URLs, returned errors and status notifications.
    const read = async () => {
      const response = await fetch(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: controller.signal,
        headers: { Accept: 'application/json', 'X-Goog-Api-Key': run.apiKey } });
      if (active !== run) return null;
      if (Number(response.headers?.get?.('content-length')) > 8 * 1024 * 1024) {
        controller.abort();
        return { code: 'invalid' };
      }
      let data;
      try { data = await response.json(); } catch {
        // A dropped body must not invalidate a good continuation token.
        if (response.ok && response.status < 400) return { code: 'network' };
      }
      if (response.ok === false || response.status >= 400 || data?.error) {
        return { code: errorCode(response.status, data?.error), wait: retryAfter(response, now()) };
      }
      return data && typeof data === 'object' ? { data } : { code: 'invalid' };
    };
    try { return await Promise.race([cancelled, read()]); }
    catch { return { code: 'network' }; }
    finally {
      timers.clearTimeout(timeout);
      run.abort = null;
    }
  }

  function fail(run, { code, wait = 0 }) {
    if (code === 'cursor' && run.page && !run.cursorReset) {
      // Resume from the head at most once. Retain message IDs and the time
      // boundary of this broadcast even if a continuation token expires.
      run.page = '';
      run.cursorReset = true;
      code = 'network';
    }
    if (code === 'cursor') code = 'invalid';
    if (!['network', 'limited'].includes(code) || run.failures >= MAX_RETRIES || wait > MAX_WAIT) {
      return finish(run, code);
    }
    const backoff = MIN_INTERVAL * 2 ** run.failures++;
    later(run, Math.max(backoff, run.interval, wait), code);
  }

  async function poll(run) {
    if (!run.chatId) {
      const result = await request(run, 'videos', { part: 'liveStreamingDetails,status', id: run.videoId, fields: VIDEO_FIELDS });
      if (active !== run) return;
      if (result.code) return fail(run, result);
      const video = result.data.items?.[0];
      if (!video) return finish(run, 'notFound');
      if (video.id !== run.videoId || video.status?.privacyStatus !== 'public') return finish(run, 'auth');
      const live = video.liveStreamingDetails;
      if (!live || live.actualEndTime) return finish(run, 'offline');
      if (!token(live.activeLiveChatId)) return finish(run, live.actualStartTime ? 'disabled' : 'offline');
      run.chatId = live.activeLiveChatId;
      run.failures = 0;
    }
    const result = await request(run, 'liveChat/messages', { part: 'id,snippet,authorDetails',
      liveChatId: run.chatId, maxResults: 500, fields: CHAT_FIELDS, ...(run.page && { pageToken: run.page }) });
    if (active !== run) return;
    if (result.code) return fail(run, result);
    const { items = [], offlineAt, nextPageToken, pollingIntervalMillis } = result.data;
    if (!Array.isArray(items) || items.length > 500) return finish(run, 'invalid');
    // A final page can contain the last purchase and a chat-ended marker
    // without any next cursor or interval. Finish only after the purchase.
    const ended = offlineAt || items.some(item => item?.snippet?.type === 'chatEndedEvent');
    if (!ended && (!token(nextPageToken) || !positive(pollingIntervalMillis) || pollingIntervalMillis > MAX_WAIT)) {
      return finish(run, 'invalid');
    }
    // The first page is recent history, not a live event stream. Remember the
    // IDs without dispatching, then use the API's cursor and minimum interval.
    for (const item of items) {
      if (active !== run) return;
      if (item?.snippet?.type === 'chatEndedEvent') break;
      const event = parseYouTubeMessage(item);
      if (!event || run.seen.has(event.eventId)) continue;
      run.seen.add(event.eventId);
      if (run.seen.size > SEEN) run.seen.delete(run.seen.values().next().value);
      if (run.ready && event.at > run.since) notify(onEvent, event);
    }
    if (ended) return finish(run, 'offline');
    if (run.page) run.cursorReset = false;
    run.ready = true;
    run.failures = 0;
    run.page = nextPageToken;
    run.interval = Math.max(MIN_INTERVAL, pollingIntervalMillis);
    later(run, run.interval);
  }

  function start(options) {
    const { videoId, apiKey } = options || {};
    if (typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId) ||
        typeof apiKey !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(apiKey)) {
      throw Object.assign(new Error('INVALID_YOUTUBE'), { code: 'INVALID_YOUTUBE', status: 400 });
    }
    if (active?.videoId === videoId && active.apiKey === apiKey) return status();
    cancel();
    const run = { videoId, apiKey, since: now(), chatId: '', page: '', ready: false,
      seen: new Set(), failures: 0, interval: MIN_INTERVAL, cursorReset: false, timer: null, abort: null };
    active = run;
    publish('connecting', videoId);
    if (active === run) poll(run);
    return status();
  }
  function stop() {
    cancel();
    return publish('idle', '');
  }
  return { start, stop, status };
}

module.exports = { createYouTubeAudience, parseYouTubeMessage };
