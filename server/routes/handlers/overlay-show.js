/**
 * OBS 互動演出（點歌明信片、揪團感謝）：只有桌面面板能讀寫設定、試播、略過。
 * 手機遙控器與 OBS 客戶端都不該能改動，也不該能觸發演出。
 */
'use strict';

const { toSupportEvent } = require('../../services/twitch-service');
const { CONTROL_ROOM } = require('../../utils/socket-broadcast');
const { createLogger } = require('../../utils/logger');
const log = createLogger('OverlayShow');

const DISPLAY_CLIENT_TYPES = new Set(['display', 'display-preview', 'display-spout']);
const AUDIENCE_CLIENT_TYPE = 'audience-overlay';
const OUTPUT_ROOMS = Object.freeze({ lyrics: 'overlay-show:lyrics', standalone: 'overlay-show:standalone' });

function outputForClient(type) {
  if (type === AUDIENCE_CLIENT_TYPE) return 'standalone';
  if (DISPLAY_CLIENT_TYPES.has(type)) return 'lyrics';
  return null;
}

function joinOutputRoom(socket) {
  const output = outputForClient(socket.clientType);
  if (output) socket.join(OUTPUT_ROOMS[output]);
}

function emitOverlayEvent(io, event, payload, output) {
  // 面板仍要接收開始、結束以控制 BGM，渲染則只送到這場演出選定的來源。
  const rooms = output ? [CONTROL_ROOM, OUTPUT_ROOMS[output]] : [CONTROL_ROOM];
  io.to(rooms).emit(event, payload);
}

/**
 * OBS 顯示端一連上就給它目前的設定：有開全畫面演出的話，先把舞台與角色圖載好，第一次演出才不會慢半拍。
 * 顯示端是唯讀連線，registerOverlayShowHandlers 不會為它註冊，所以這支由 socket-handler 在唯讀檢查之外呼叫。
 * 只送出設定內容（開關、門檻、音量、角色圖），不給它任何修改或觸發的事件。
 */
function sendSettingsToDisplay(socket, service) {
  if (!service || !outputForClient(socket.clientType)) return false;
  socket.emit('overlay-show:settings', service.getSettings());
  const boards = service.audienceSnapshot?.(outputForClient(socket.clientType));
  if (boards?.rows?.length) socket.emit('audience:boards', boards);
  return true;
}

/**
 * 模擬事件：照 Twitch EventSub 的欄位名稱組出通知內容。
 * gift 一次送多份是 community_sub_gift；一份是沒有 community_gift_id 的 sub_gift（指定送給某人）。
 */
function buildSimulatedEvent(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 60) : 'TestViewer';
  const count = Math.max(1, Math.min(100000, Math.floor(Number(src.count) || 1)));
  const base = { chatter_user_name: name, chatter_user_login: name.toLowerCase(), chatter_is_anonymous: false };
  switch (src.type) {
    case 'follow': return { follow: { user_name: name } };
    case 'sub': return { notification: { ...base, notice_type: 'sub', sub: { sub_tier: '1000', is_prime: false } } };
    case 'resub': return { notification: {
      ...base, notice_type: 'resub', resub: { cumulative_months: Math.max(1, Math.min(1200, Math.floor(Number(src.months) || 6))), sub_tier: '1000' },
      message: { text: typeof src.message === 'string' ? src.message.slice(0, 400) : '' },
    } };
    case 'gift':
    case 'gift-anon': {
      const who = src.type === 'gift-anon' ? { chatter_user_name: 'AnAnonymousGifter', chatter_user_login: 'ananonymousgifter', chatter_is_anonymous: true } : base;
      if (count === 1) return { notification: { ...who, notice_type: 'sub_gift', sub_gift: { recipient_user_name: 'Lucky', sub_tier: '1000', community_gift_id: null } } };
      return { notification: { ...who, notice_type: 'community_sub_gift', community_sub_gift: { id: 'sim', total: count, sub_tier: '1000' } } };
    }
    case 'raid': return { raid: { from_broadcaster_user_name: name, viewers: count } };
    default: return null;
  }
}

/** 面板送來的斗內欄位：只收這幾個，型別不對就丟掉（清洗與截長度在 overlay-show 裡做）。 */
function donationInput(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  const amount = Number(src.amount);
  return {
    tier: typeof src.tier === 'string' ? src.tier : '',
    variant: Number.isInteger(src.variant) ? src.variant : null, // 只有試播會指定主題
    name: typeof src.name === 'string' ? src.name.slice(0, 60) : '',
    anonymous: src.anonymous === true,
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    currency: typeof src.currency === 'string' ? src.currency.slice(0, 3) : 'TWD',
    message: typeof src.message === 'string' ? src.message.slice(0, 400) : '',
  };
}

function registerOverlayShowHandlers(io, socket, { getOverlayShow }) {
  if (socket.clientType !== 'controller') return;

  const reply = (ack, body) => { if (typeof ack === 'function') ack(body); };

  socket.on('overlay-show:settings:get', (payload, ack) => {
    const service = getOverlayShow();
    reply(ack, service ? { ok: true, settings: service.getSettings() } : { ok: false, error: '互動演出服務尚未啟動' });
  });

  socket.on('overlay-show:settings:update', (payload, ack) => {
    const service = getOverlayShow();
    if (!service) { reply(ack, { ok: false, error: '互動演出服務尚未啟動' }); return; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) { reply(ack, { ok: false, error: '設定格式無效' }); return; }
    const settings = service.updateSettings(payload, () => {
      log.warn('OVERLAY_SHOW_SETTINGS_NOT_PERSISTED');
      // Keep live settings active; only the panel that made the change needs
      // to know that the settings file could not be updated.
      socket.emit('overlay-show:settings-not-persisted');
    });
    reply(ack, { ok: true, settings });
  });

  socket.on('overlay-show:test', (payload, ack) => {
    const service = getOverlayShow();
    if (!service) { reply(ack, { ok: false, code: 'OVERLAY_TEST_UNAVAILABLE', error: '互動演出服務尚未啟動' }); return; }
    const kind = payload && payload.kind;
    if (kind !== 'postcard' && kind !== 'raid' && kind !== 'alert' && kind !== 'donation') { reply(ack, { ok: false, code: 'OVERLAY_TEST_INVALID', error: '不認得的演出類型' }); return; }
    let options = {};
    if (kind === 'alert') options = {
      tier: payload.tier, variant: payload.variant, count: payload.count, name: typeof payload.name === 'string' ? payload.name : '',
      eventType: payload.eventType, months: payload.months, message: typeof payload.message === 'string' ? payload.message.slice(0, 400) : '',
    };
    if (kind === 'donation') options = donationInput(payload);
    if (kind === 'alert' && typeof payload.designId === 'string' && payload.designId) {
      options.designId = payload.designId.slice(0, 100);
      options.live = payload.live;
      options.amountText = typeof payload.amountText === 'string' ? payload.amountText.slice(0, 24) : '';
    }
    if (service.status().hidden) { reply(ack, { ok: false, code: 'OVERLAY_TEST_HIDDEN', error: '緊急隱藏中，解除後才能試播' }); return; }
    const id = service.test(kind, options);
    if (!id) {
      reply(ack, { ok: false, code: 'OVERLAY_TEST_NOT_ACCEPTED', error: '未能排入試播，請確認演出設定或稍後再試' });
      return;
    }
    // 只回報伺服器是否排入等候順序；不能證明 OBS 已收到或畫出。
    reply(ack, kind === 'alert' ? { ok: true, queued: service.snapshot().active?.id !== id } : { ok: true });
  });

  socket.on('overlay-show:status:get', (payload, ack) => {
    const service = getOverlayShow();
    reply(ack, service ? { ok: true, status: service.status() } : { ok: false });
  });

  socket.on('overlay-show:waiting:release', (payload, ack) => {
    const service = getOverlayShow();
    if (service) service.releaseWaiting();
    reply(ack, { ok: !!service });
  });

  socket.on('overlay-show:waiting:clear', (payload, ack) => {
    const service = getOverlayShow();
    if (service) service.clearWaiting();
    reply(ack, { ok: !!service });
  });

  // 模擬 Twitch 事件：做成跟 EventSub 一樣的通知內容，走同一個轉換（toSupportEvent）與同一套規則
  // （開關、門檻、唱歌時等待、名字清洗）。跟「試播」不同：試播不管規則、一定馬上演。
  socket.on('overlay-show:simulate', (payload, ack) => {
    const service = getOverlayShow();
    if (!service) { reply(ack, { ok: false, error: '互動演出服務尚未啟動' }); return; }
    const event = buildSimulatedEvent(payload);
    if (!event) { reply(ack, { ok: false, error: '不認得的模擬事件' }); return; }
    const eventId = `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    if (event.raid) {
      reply(ack, { ...service.handleRaid({ eventId, fromName: event.raid.from_broadcaster_user_name, viewers: event.raid.viewers }), simulated: true });
      return;
    }
    const support = event.follow ? { eventId, type: 'follow', name: event.follow.user_name } : toSupportEvent(event.notification, eventId);
    if (!support) { reply(ack, { ok: false, reason: 'ignored', simulated: true }); return; }
    reply(ack, { ...service.handleSupport(support), simulated: true });
  });

  // 手動斗內：給沒有開放 API 的斗內平台用，主播或房管在面板輸入名字、金額、留言。
  // 跟試播不同，這是真的斗內：照總開關、最低金額、唱歌時等待的規則走。
  socket.on('overlay-show:donate', (payload, ack) => {
    const service = getOverlayShow();
    if (!service) { reply(ack, { ok: false, error: '互動演出服務尚未啟動' }); return; }
    const input = donationInput(payload);
    if (!(input.amount > 0)) { reply(ack, { ok: false, reason: 'no-amount' }); return; }
    const eventId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    reply(ack, service.handleDonation({ ...input, eventId, source: 'manual' }));
  });

  socket.on('overlay-show:skip', (payload, ack) => {
    const service = getOverlayShow();
    if (service) service.skip();
    reply(ack, { ok: !!service });
  });
}

module.exports = registerOverlayShowHandlers;
module.exports.sendSettingsToDisplay = sendSettingsToDisplay;
module.exports.joinOutputRoom = joinOutputRoom;
module.exports.emitOverlayEvent = emitOverlayEvent;
module.exports.emitBoards = (io,output,payload) => io.to(OUTPUT_ROOMS[output]).emit('audience:boards',payload);
module.exports.AUDIENCE_CLIENT_TYPE = AUDIENCE_CLIENT_TYPE;
module.exports.buildSimulatedEvent = buildSimulatedEvent;
