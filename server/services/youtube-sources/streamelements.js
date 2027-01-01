'use strict';

const { randomUUID } = require('node:crypto');
const { reconnectDelay, websocketCtor } = require('../../utils/ws-reconnect');
const { parseYouTubeMessage } = require('../audience-youtube');

const ENDPOINT = 'wss://astro.streamelements.com/';
const TOPIC = 'channel.activities';
const validId = s => typeof s === 'string' && /^[^\s\x00-\x1f]{1,420}$/.test(s);
const whole = n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ||
  typeof n === 'string' && /^[1-9]\d{0,6}$/.test(n);

// Keep currency units explicit. A subscription duration, gift count or tier
// must never be interpreted as the value of a purchase.
function micros(d) {
  if (d.amountMicros != null) return d.amountMicros;
  const raw = d.amount;
  if (!['string','number'].includes(typeof raw) || !/^\d{1,10}(?:\.\d{1,6})?$/.test(String(raw))) return null;
  const [units, frac=''] = String(raw).split('.');
  return units + frac.padEnd(6,'0');
}

function activity(frame, room) {
  const a = frame?.data;
  if (frame?.type !== 'message' || frame.topic !== TOPIC || a?.provider !== 'youtube' ||
      !validId(room) || (frame.room && frame.room !== room) || (a.channel && a.channel !== room) ||
      !(frame.room || a.channel)) return;
  const d = a.data;
  const id = a.activityId || a._id || frame.id;
  if (!validId(id) || !d || typeof d !== 'object') return;
  const snippet = {publishedAt:a.createdAt || frame.ts};
  const memberLevelName = d.levelName || d.memberLevelName || d.tier;
  let name = d.displayName || d.username;
  if (['superchat','supersticker'].includes(a.type)) {
    const sticker = a.type === 'supersticker' || !!(d.sticker || d.superStickerMetadata || d.isSuperSticker);
    const detail = {amountMicros:micros(d), currency:d.currency || d.currencyCode};
    if (sticker) {
      snippet.type = 'superStickerEvent';
      snippet.superStickerDetails = {...detail,superStickerMetadata:d.superStickerMetadata || d.sticker};
    } else {
      snippet.type = 'superChatEvent';
      snippet.superChatDetails = {...detail,userComment:d.message,amountDisplayString:d.amountDisplayString};
    }
  } else if (a.type === 'communityGiftPurchase' || a.type === 'membershipgift' ||
             a.type === 'sponsor' && d.giftMembershipsCount != null) {
    const count = d.giftMembershipsCount ?? d.count ?? d.amount;
    if (!whole(count)) return;
    name = d.sender || name;
    snippet.type = 'membershipGiftingEvent';
    snippet.membershipGiftingDetails = {giftMembershipsCount:Number(count),giftMembershipsLevelName:memberLevelName};
  } else if (a.type === 'sponsor' || a.type === 'membermilestone') {
    // Do not count a gift recipient as a new paying member.
    if (d.gifted || d.isGift || d.sender || d.giftedBy) return;
    const months = d.months ?? d.memberMonth ?? (d.isResub ? d.amount : undefined);
    if (whole(months)) {
      snippet.type = 'memberMilestoneChatEvent';
      snippet.memberMilestoneChatDetails = {memberMonth:Number(months),memberLevelName,userComment:d.message};
    } else if (a.type === 'sponsor') {
      snippet.type = 'newSponsorEvent';
      snippet.newSponsorDetails = {memberLevelName};
    } else return;
  } else return;
  const event = parseYouTubeMessage({id:'se-'+id,authorDetails:{displayName:name},snippet});
  const test = [frame,a,d].some(x=>x.isTest || x.test || x.isMock || x.isEmulated || x.emulated || x.isReplay);
  if (event) return {event,test};
}

// https://docs.streamelements.com/websockets
function createStreamElements({WebSocket=websocketCtor(), onEvent, onStatus, timers=globalThis, now=Date.now}={}) {
  let options, current, retry, watchdog, attempts = 0;
  function drop() {
    const old = current;
    current = null;
    timers.clearTimeout(watchdog);
    timers.clearTimeout(retry);
    try { old?.close(); } catch {}
  }
  function stop() {
    options = null;
    drop();
  }
  function fail(code, terminal=false) {
    drop();
    if (terminal) {
      options = null;
      onStatus({state:'error',code});
      return;
    }
    const delay = Math.max(code === 'limited' ? 30000 : 1000,reconnectDelay(++attempts));
    retry = timers.setTimeout(connect,delay);
    retry?.unref?.();
    onStatus({state:'retrying',code,nextAt:now()+delay});
  }
  function connect() {
    if (!options) return;
    onStatus({state:'connecting'});
    const nonce = randomUUID();
    let socket, sent=false, room;
    try { socket = current = new WebSocket(ENDPOINT); }
    catch { return fail('network'); }
    watchdog = timers.setTimeout(()=>{if (current===socket) fail('network');},15000);
    watchdog?.unref?.();
    socket.onerror = socket.onclose = () => { if (current===socket) fail('network'); };
    socket.onmessage = ({data}) => {
      if (current!==socket || typeof data!=='string' || data.length>1024*1024) return;
      let frame;
      try { frame=JSON.parse(data); } catch { return; }
      if (frame?.type === 'welcome' && !sent) {
        sent = true;
        try {
          socket.send(JSON.stringify({type:'subscribe',nonce,data:{
            topic:TOPIC,token:options.token,token_type:options.tokenType,
          }}));
        } catch { fail('network'); }
      } else if (frame?.type === 'response' && sent && !room && frame.nonce===nonce) {
        if (frame.error === 'err_unauthorized') return fail('auth',true);
        if (frame.error === 'rate_limit_exceeded') return fail('limited');
        if (['err_internal_error','err_deadline_exceeded'].includes(frame.error)) return fail('network');
        if (frame.error || frame.data?.topic !== TOPIC || !validId(frame.data.room)) return fail('invalid',true);
        room=frame.data.room;
        attempts=0;
        timers.clearTimeout(watchdog);
        onStatus({state:'live'});
      } else if (frame?.type==='reconnect') {
        // Always reauthorize against the fixed endpoint. Do not put a
        // session token in the URL or follow a server-supplied address.
        fail('network');
      } else if (room) {
        const item = activity(frame,room);
        if (item) onEvent(item.event,{test:item.test});
      }
    };
  }
  function start(config) {
    stop();
    attempts=0;
    options=config;
    connect();
  }
  return {start,stop};
}

module.exports = { createStreamElements, activity };
