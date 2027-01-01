'use strict';

// Standalone OneComme plugin. The installer substitutes only the public key.
// https://onecomme.com/docs/developer/plugin/
// https://onecomme.com/sdk/interfaces/types_platform_YouTube.YouTube.CommentResponse.html
const crypto = require('crypto');
const PUBLIC_KEY = '__ELITESAND_PUBLIC_KEY__';
const UID = 'com.elitesand.pro.youtube';
const TTL = 30000;
const FORMAT = 1;
const MAX_EVENTS = 100;
let key, client, expires;
const used = new Set();

function clean(text, limit) {
  if (typeof text !== 'string') return '';
  return text.slice(0, 4096).replace(/<[^>]*>/g, '').replace(/&(?:amp|quot|lt|gt|#39|nbsp);/g,
    s => ({ '&amp;': '&', '&quot;': '"', '&lt;': '<', '&gt;': '>', '&#39;': "'", '&nbsp;': ' ' })[s])
    .replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit);
}

function monthsOf(membership) {
  const text = clean(membership?.primary, 160).normalize('NFKC');
  const years = /(\d+)\s*(?:年|년|years?\b|años?\b)/i.exec(text);
  const months = /(\d+)\s*(?:[ヶかカ個个箇]?月|개월|months?\b|mes(?:es)?\b)/i.exec(text);
  return Number(years?.[1] || 0) * 12 + Number(months?.[1] || 0);
}

function currencyOf(data) {
  const symbols = { '¥': 'JPY', '￥': 'JPY', 'NT$': 'TWD', 'HK$': 'HKD', '₩': 'KRW', '€': 'EUR',
    '£': 'GBP', '₹': 'INR', 'A$': 'AUD', 'CA$': 'CAD', 'S$': 'SGD', 'R$': 'BRL', 'US$': 'USD',
    '₱': 'PHP', '฿': 'THB', '₫': 'VND', '$': 'USD' };
  const units = [data.currency, data.unit].map(s => clean(s, 12).toUpperCase());
  return units.find(s => /^[A-Z]{3}$/.test(s)) || units.map(s => symbols[s]).find(Boolean);
}

function snippetOf(data) {
  const message = data.meta?.anonymity || data.commentVisible === false ? '' : clean(data.comment, 400);
  const level = clean(data.giftMembershipLevelName, 120) || clean(data.membership?.sub, 120);
  switch (data.giftType) {
    case 'subscribe':
    case 'milestonechat': {
      const months = data.giftType === 'milestonechat' && monthsOf(data.membership);
      // Older versions also used milestonechat for new joins without a
      // membership label. The tester supplies a label with a placeholder.
      const milestone = data.giftType === 'milestonechat' && clean(data.membership?.primary, 160);
      return milestone ? { type: 'memberMilestoneChatEvent',
        memberMilestoneChatDetails: { memberMonth: months || null, memberLevelName: level, userComment: message } }
        : { type: 'newSponsorEvent', newSponsorDetails: { memberLevelName: level } };
    }
    case 'sponsorgift': {
      const count = data.giftCount ?? data.giftReceivers?.length;
      if (!Number.isSafeInteger(count) || count < 1 || count > 9999999) return;
      return { type: 'membershipGiftingEvent',
        membershipGiftingDetails: { giftMembershipsCount: count, giftMembershipsLevelName: level } };
    }
    case 'superchat':
    case 'supersticker': {
      const amountMicros = Math.round(data.price * 1e6), currency = currencyOf(data);
      if (!Number.isSafeInteger(amountMicros) || amountMicros <= 0 || !currency) return;
      const paid = { amountMicros, currency };
      return data.giftType === 'supersticker'
        ? { type: 'superStickerEvent', superStickerDetails: paid }
        : { type: 'superChatEvent', superChatDetails: { ...paid, amountDisplayString: clean(data.paidText, 120), userComment: message } };
    }
  }
}

function liveId(comment) {
  const id = comment.data.liveId;
  if (comment.isTest || comment.data.isTest || /^(?:test|tester|sample)$/i.test(comment.id)) return '';
  if (typeof id === 'string' && /^[\w-]{11}$/.test(id)) return id;
  if (!comment.url) return '';
  try {
    const url = new URL(comment.url);
    const video = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
      /^(?:[\w-]+\.)?youtube\.com$/.test(url.hostname) ? url.searchParams.get('v') || /^\/live\/([\w-]+)/.exec(url.pathname)?.[1] : '';
    return video && /^[\w-]{11}$/.test(video) ? video : '';
  } catch { return ''; }
}

function accept(comment, now) {
  const d = comment?.data;
  if (comment?.service !== 'youtube' || !d || d.hasGift === false || d.isSponsorshipGiftReceiver || d.giftType === 'giftreceived' ||
      comment.meta?.isUpdate || (d.autoModerated && !d.approvedAfterAutoModeration) ||
      typeof d.id !== 'string' || !d.id || d.id.length > 1024) return;
  const snippet = snippetOf(d);
  if (!snippet) return;
  const live = liveId(comment);
  const at = /^\d{13}$/.test(d.timestamp) ? Number(d.timestamp) : Date.parse(d.timestamp);
  if (!Number.isFinite(at) || at < Math.max(client.since - 1000, now - TTL) || at > now + 5000) return;
  if (live && client.live && live !== client.live) { client.limited = true; return; }
  if (live) client.live = live;
  const id = 'oc-' + crypto.createHash('sha256').update(live + '\0' + d.id).digest('hex');
  if (client.seen.has(id)) return;
  client.seen.add(id);
  if (client.seen.size > 5000) client.seen.delete(client.seen.values().next().value);
  const displayName = d.meta?.anonymity ? '' : clean(d.displayName, 60) || clean(d.name, 60);
  snippet.publishedAt = new Date(at).toISOString();
  client.queue.push({ n: ++client.seq, test: !live, item: { id, authorDetails: { displayName }, snippet } });
  if (client.queue.length > MAX_EVENTS) { client.queue.shift(); client.limited = true; }
}

function authorize(body, now) {
  if (!key || !body || typeof body.signature !== 'string' || body.signature.length !== 88 ||
      !/^[a-f0-9]{32}$/.test(body.session) || !/^[a-f0-9]{32}$/.test(body.nonce) ||
      !Number.isSafeInteger(body.at) || Math.abs(body.at - now) > 10000 ||
      !Number.isSafeInteger(body.after) || body.after < 0 || used.has(body.nonce)) return false;
  const data = JSON.stringify([UID, FORMAT, body.session, body.nonce, body.at, body.after]);
  if (!crypto.verify(null, Buffer.from(data), key, Buffer.from(body.signature, 'base64'))) return false;
  used.add(body.nonce);
  if (used.size > 256) used.delete(used.values().next().value);
  return true;
}

function destroy() {
  clearTimeout(expires);
  client = key = null;
  used.clear();
}

module.exports = {
  name: 'Elitesand Pro', uid: UID, author: 'Elitesand Pro', version: '1.0.1',
  permissions: ['comments'],
  init() {
    destroy();
    key = crypto.createPublicKey({ key: Buffer.from(PUBLIC_KEY, 'base64'), type: 'spki', format: 'der' });
  },
  destroy,
  subscribe(type, data) {
    const now = Date.now();
    if (type !== 'comments' || !client || now - client.last >= TTL) return;
    const comments = Array.isArray(data) ? data : Array.isArray(data?.comments) ? data.comments : [data];
    for (const comment of comments) {
      try { accept(comment, now); } catch { /* ignore malformed entries */ }
    }
  },
  async request({ method, body } = {}) {
    const now = Date.now();
    if (method !== 'POST') return { code: 405, response: {} };
    if (!authorize(body, now)) return { code: 403, response: {} };
    if (!client || client.id !== body.session || now - client.last >= TTL) {
      const seen = client && now - client.last < TTL ? client.seen : new Set();
      client = { id: body.session, since: now, seq: body.after, live: '', seen, queue: [], limited: false };
    }
    client.last = now;
    clearTimeout(expires);
    expires = setTimeout(() => { client = null; }, TTL);
    expires.unref?.();
    client.queue = client.queue.filter(e => e.n > body.after && now - Date.parse(e.item.snippet.publishedAt) <= TTL);
    const response = { format: FORMAT, nonce: body.nonce, events: client.queue.slice(0, 32), limited: client.limited };
    return { code: 200, response };
  },
};
