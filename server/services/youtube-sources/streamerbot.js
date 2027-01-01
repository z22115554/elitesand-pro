'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { reconnectDelay, websocketCtor } = require('../../utils/ws-reconnect');
const { parseYouTubeMessage } = require('../audience-youtube');

// https://docs.streamer.bot/api/websocket/events/youtube
// MembershipGift is the purchase. GiftMembershipReceived is a receipt.
const TOPICS = ['SuperChat','SuperSticker','NewSponsor','MemberMileStone','MembershipGift'];
const digest = text => createHash('sha256').update(text, 'utf8').digest('base64');
const bounded = (s, n) => typeof s === 'string' && s.length > 0 && s.length <= n;
const whole = n => typeof n === 'string' && /^[1-9]\d{0,6}$/.test(n) ? Number(n) : n;

function micros(data) {
  if (data.microAmount != null) return data.microAmount;
  const raw = data.decimalAmount;
  // 'amount' is formatted display text and may contain locale separators.
  if (!['string','number'].includes(typeof raw) || !/^\d{1,10}(?:\.\d{1,6})?$/.test(raw)) return null;
  const [units, fraction=''] = String(raw).split('.');
  return units + fraction.padEnd(6,'0');
}

function activity(frame, now) {
  const {event, data:d} = frame;
  if (event?.source !== 'YouTube' || !TOPICS.includes(event.type) ||
      !d || typeof d !== 'object' || Array.isArray(d)) return;
  const test = !!(d.isTest || event.isTest || frame.isTest);
  let publishedAt = d.publishedAt ?? frame.timeStamp ?? frame.timestamp;
  if (test && !(typeof publishedAt === 'string' && Date.parse(publishedAt) > 0)) publishedAt = new Date(now()).toISOString();
  const snippet = {publishedAt};
  switch (event.type) {
    case 'NewSponsor':
      if (d.isGift || d.gifted || d.giftedBy) return;
      snippet.type = 'newSponsorEvent';
      snippet.newSponsorDetails = {memberLevelName:d.levelName};
      break;
    case 'MemberMileStone':
      snippet.type = 'memberMilestoneChatEvent';
      snippet.memberMilestoneChatDetails = {
        memberLevelName:d.levelName, memberMonth:whole(d.months), userComment:d.message,
      };
      break;
    case 'MembershipGift':
      snippet.type = 'membershipGiftingEvent';
      snippet.membershipGiftingDetails = {giftMembershipsCount:whole(d.count), giftMembershipsLevelName:d.tier};
      break;
    case 'SuperChat':
      snippet.type = 'superChatEvent';
      snippet.superChatDetails = {
        amountMicros:micros(d), currency:d.currencyCode, userComment:d.message, amountDisplayString:d.amount,
      };
      break;
    case 'SuperSticker':
      snippet.type = 'superStickerEvent';
      snippet.superStickerDetails = {
        amountMicros:micros(d), currency:d.currencyCode,
        superStickerMetadata:{altText:d.sticker?.alternativeText ?? d.sticker?.altText},
      };
      break;
  }
  const displayName = d.user?.name || d.user?.login;
  const id = d.eventId;
  // Some versions omit eventId. Prefer the original publication time over
  // the delivery time so a retry cannot turn a purchase into two purchases.
  const fallback = id == null || id === '' || (typeof id === 'string' && id.startsWith('sim-'));
  const parsed = parseYouTubeMessage({id:fallback ? 'sb' : id, authorDetails:{displayName}, snippet});
  if (!parsed) return;
  if (fallback) {
    const broadcast = bounded(d.broadcast?.id,512) ? d.broadcast.id : '';
    const sender = bounded(d.user?.id,512) ? d.user.id : '';
    parsed.eventId = 'sb-' + digest(JSON.stringify([broadcast, sender, publishedAt, parsed]));
  }
  return {event:parsed, test};
}

// https://docs.streamer.bot/api/websocket/guide/authentication
// The service is read-only. Never issue a command or receive history.
function createStreamerBot({WebSocket, now=Date.now, timers=globalThis, random=Math.random, onStatus, onEvent}={}) {
  let active, timer, settings, attempts = 0;
  const seen = new Set();

  function report(state, code='', nextAt=0) {
    onStatus?.({state, code, nextAt});
  }
  function disconnect() {
    timers.clearTimeout(timer);
    timer = null;
    const previous = active;
    active = null;
    try { previous?.close(); } catch {}
  }
  function fail(code) {
    disconnect();
    settings = null;
    report('error', code);
  }
  function retry(code='network') {
    disconnect();
    const delay = reconnectDelay(++attempts, random);
    timer = timers.setTimeout(connect, delay);
    timer?.unref?.();
    report('retrying', code, now()+delay);
  }
  function connect() {
    if (!settings) return;
    let socket;
    const Client = WebSocket || websocketCtor();
    try {
      socket = new Client('ws://127.0.0.1:' + settings.port + '/');
    } catch { return retry(); }
    active = socket;
    let step = 'Hello', id;
    const listen = (name, fn) => {
      if (socket.addEventListener) socket.addEventListener(name, fn);
      else if (socket.on) socket.on(name, fn);
      else socket['on'+name] = fn;
    };
    function send(request, payload) {
      step = request;
      id = randomUUID();
      try { socket.send(JSON.stringify({request, id, ...payload})); }
      catch { retry(); }
    }
    function subscribe() {
      send('Subscribe', {events:{YouTube:TOPICS}});
    }
    function receive(raw) {
      if (socket !== active) return;
      if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
      if (typeof raw !== 'string' || raw.length > 256 * 1024) return;
      let frame;
      try { frame = JSON.parse(raw); } catch { return; }
      if (!frame || typeof frame !== 'object') return;
      if (step === 'Hello') {
        if (frame.request !== 'Hello' || (frame.info?.source && frame.info.source !== 'websocketServer')) {
          return fail('unsupported');
        }
        const auth = frame.authentication;
        if (auth != null && (!bounded(auth.salt,1024) || !bounded(auth.challenge,1024))) return fail('unsupported');
        // Unless Enforce is enabled, subscriptions work without a password.
        // Enforce is not advertised in Hello. Enforced servers close with 4009.
        if (!auth || !settings.password) return subscribe();
        const authentication = digest(digest(settings.password + auth.salt) + auth.challenge);
        return send('Authenticate', {authentication});
      }
      if (step !== 'live') {
        if (frame.id !== id) return;
        if (frame.status !== 'ok') {
          const authError = step === 'Authenticate' ||
            (typeof frame.error === 'string' && /auth|password/i.test(frame.error));
          return fail(authError ? 'auth' : 'unsupported');
        }
        if (step === 'Authenticate') return subscribe();
        const topics = frame.events?.YouTube;
        if (frame.events != null && (!Array.isArray(topics) || !TOPICS.every(key => topics.includes(key)))) {
          return fail('unsupported');
        }
        step = 'live';
        timers.clearTimeout(timer);
        timer = null;
        attempts = 0;
        return report('live');
      }
      const item = activity(frame, now);
      if (!item) return;
      const {event, test} = item;
      const key = JSON.stringify([test, event.eventId]);
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > 10000) seen.delete(seen.values().next().value);
      onEvent?.(event, {test});
    }
    listen('message', e => receive(e?.data ?? e));
    listen('error', () => { if (socket === active) retry(); });
    listen('close', e => {
      if (socket !== active) return;
      const code = e?.code ?? e;
      if (code === 4009) return fail('auth');
      retry(step === 'live' ? 'disconnected' : 'network');
    });
    timer = timers.setTimeout(() => {
      if (socket === active && step !== 'live') retry();
    }, 10000);
    timer?.unref?.();
    report('connecting');
  }

  function start({port=8080, password=''}={}) {
    disconnect();
    if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof password !== 'string' ||
        password.length > 4096 || /[\x00-\x1f]/.test(password)) return fail('invalid');
    settings = {port, password};
    attempts = 0;
    connect();
  }
  function stop() {
    disconnect();
    settings = null;
    report('waiting', 'disconnected');
  }
  return {start, stop};
}

module.exports = { createStreamerBot };
