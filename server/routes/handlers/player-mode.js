'use strict';

/**
 * 播放模式的 socket 事件（只給桌面控制面板）。
 *
 * 這裡只是把面板的操作轉給 server/services/player-mode.js；那邊只動播放模式自己的佇列，
 * 不碰直播的播放清單／已唱歌單／session。下載、檔案處理走 HTTP（server/routes/api/player-mode.js）。
 */

const { createLogger } = require('../../utils/logger');

const log = createLogger('PlayerMode');

// 播放模式開著時，控制端送來的這些「直播播放」事件一律不處理：直播的目前歌曲、已唱、
// 播放時間都不能被播放模式期間的操作（手機遙控、快捷鍵、Stream Deck…）改到。
// play:toggle 的「暫停」例外：停下來永遠安全。
const LIVE_EVENTS_BLOCKED_IN_PLAYER_MODE = new Set([
  'play:track', 'play:toggle', 'play:prev', 'play:next', 'play:seek', 'play:stop',
  'playlist:mark-unplayed',
  'lyrics:sync', 'pitch:change', 'speed:change',
]);

// 手機遙控（clientType=remote）在播放模式期間連直播的資料都不能改：換清單、改清單、載入存好的歌單、
// 調直播那首的偏移／歌詞／音量／模板、開收台。遙控頁會收到 player:mode，自己顯示「桌面在播放模式」。
// 緊急隱藏、歌詞外觀（兩個模式共用的設定）不在這裡，照常可以用。
const REMOTE_EVENTS_BLOCKED_IN_PLAYER_MODE = new Set([
  ...LIVE_EVENTS_BLOCKED_IN_PLAYER_MODE,
  'playlist:update', 'playlist:add', 'playlist:insert-next', 'playlist:remove', 'playlist:remove-row', 'playlist:rename-row', 'playlist:import',
  'playlist:import-saved', 'playlist:export-load', 'savedPlaylists:load',
  'offset:adjust', 'offset:set', 'offset:reset', 'offset:auto', 'offset:auto-undo', 'sync:confirm',
  'lyrics:manual', 'track-volume:set', 'track-template:set', 'track-jizura-salt:set', 'xieyin:override',
  'session:start', 'session:stop', 'session:reset', 'session:remove-song',
]);

function blocksLiveEventInPlayerMode(event, args, clientType) {
  const blocked = clientType === 'remote' ? REMOTE_EVENTS_BLOCKED_IN_PLAYER_MODE : LIVE_EVENTS_BLOCKED_IN_PLAYER_MODE;
  if (!blocked.has(event)) return false;
  if (event === 'play:toggle' && (args || [])[0] === false) return false;
  return true;
}

function registerPlayerModeHandlers(io, socket, { getPlayerMode, getPlayerRequests = () => null }) {
  const player = () => getPlayerMode();
  const reply = (ack, value) => { if (typeof ack === 'function') ack(value); };
  const obj = (data) => (data && typeof data === 'object' && !Array.isArray(data) ? data : {});

  // 播放模式期間擋掉直播播放事件（所有控制端：面板、手機遙控、跟唱視圖）。
  if (typeof socket.use === 'function') {
    socket.use((packet, next) => {
      const [event, ...args] = packet;
      const service = player();
      if (!service || !service.isActive() || !blocksLiveEventInPlayerMode(event, args, socket.clientType)) return next();
      log.info(`播放模式中，略過直播事件 ${event}（${socket.clientType}）`);
      const ack = args[args.length - 1];
      if (typeof ack === 'function') ack({ ok: false, code: 'PLAYER_MODE_ACTIVE' });
      // 手機遙控：再提醒一次桌面在播放模式（它可能錯過了切換的廣播），讓它顯示提示。
      if (socket.clientType === 'remote' && typeof socket.emit === 'function') socket.emit('player:mode', { mode: 'player' });
    });
  }

  if (socket.clientType !== 'controller') return;

  const on = (event, handler) => socket.on(event, (...args) => {
    const service = player();
    const ack = typeof args[args.length - 1] === 'function' ? args.pop() : null;
    if (!service) return reply(ack, { ok: false, code: 'PLAYER_MODE_UNAVAILABLE' });
    try {
      const result = handler(service, ...args);
      if (result && typeof result.then === 'function') {
        result.then((value) => reply(ack, value), (error) => {
          log.warn(`${event} 失敗：${error.message}`);
          reply(ack, { ok: false, code: 'FAILED', error: error.message });
        });
      } else reply(ack, result);
    } catch (error) {
      log.warn(`${event} 失敗：${error.message}`);
      reply(ack, { ok: false, code: 'FAILED', error: error.message });
    }
  });

  // 面板一連上（含重開程式後還在播放模式）就排推薦歌曲的抓取；直播模式不會抓。
  on('player:get', (service) => { service.syncRecommendations?.(); return { ok: true, state: service.panelState(), now: service.nowPayload() }; });
  on('player:mode:set', (service, data) => service.setMode(obj(data).mode));
  on('player:play', (service, data) => service.playKey(String(obj(data).key || '')));
  on('player:play-items', (service, data) => service.playItems(obj(data).items, obj(data).startKey));
  on('player:play-now', (service, data) => service.playNow(obj(data).item));
  on('player:enqueue', (service, data) => service.enqueue(obj(data).item));
  on('player:queue:remove', (service, data) => service.removeFromQueue(String(obj(data).key || '')));
  on('player:next', (service) => service.next({ auto: false }));
  on('player:prev', (service) => service.prev());
  on('player:ended', (service, data) => service.canReportOutput(socket.id) ? service.ended(String(obj(data).key || '')) : { ok: false, code: 'NOT_OUTPUT_PANEL' });
  on('player:failed', (service, data) => {
    const { key, reason, mediaOutput } = obj(data);
    const trackKey = String(key || '');
    const message = String(reason || '').slice(0, 300);
    return mediaOutput === true ? service.failed(trackKey, message, socket.id) : service.failed(trackKey, message);
  });
  on('player:start', (service, data) => {
    const result = service.start(String(obj(data).key || ''), socket.id);
    if (result && result.ok) {
      try { require('../../services/usage-telemetry').recordFeature('player_mode'); } catch (_) { /* 不影響播放 */ }
    }
    return result;
  });
  socket.on('disconnect', () => player()?.releaseOutput(socket.id));
  on('player:toggle', (service, data) => service.toggle(obj(data).playing === true, true));
  on('player:seek', (service, data) => { if (!service.canReportOutput(socket.id)) return { ok: false, code: 'NOT_OUTPUT_PANEL' }; service.seek(String(obj(data).key || ''), Number(obj(data).time)); return { ok: true }; });
  on('player:sync', (service, data) => { if (!service.canReportOutput(socket.id)) return; service.sync(String(obj(data).key || ''), obj(data)); return undefined; });
  on('player:shuffle', (service, data) => service.setShuffle(obj(data).value === true));
  on('player:repeat', (service, data) => service.setRepeat(String(obj(data).value || 'off')));
  // 佇列播完自動接推薦的歌（開關存在伺服器）
  on('player:autoplay', (service, data) => service.setAutoplay(obj(data).value === true));
  on('player:offset', (service, data) => {
    const { key, op, value } = obj(data);
    // 'set' is the align action calculated against the renderer's audio clock.
    if (op === 'set' && !service.canReportOutput(socket.id)) return { ok: false, code: 'NOT_OUTPUT_PANEL' };
    return service.setOffset(String(key || ''), String(op || ''), Number(value));
  });
  on('player:lyrics:set', (service, data) => service.setLyrics(String(obj(data).key || ''), obj(data)));
  on('player:open-url', (service, data) => {
    const kind = service.classifyUrl(obj(data).url);
    if (kind.kind === 'video') return { ...service.playNow({ key: `yt:${kind.videoId}`, title: kind.videoId }), kind: 'video' };
    return { ok: kind.kind !== 'none', ...kind };
  });
  on('player:playlist:get', (service, data) => {
    const playlist = service.getPlaylist(String(obj(data).id || ''));
    return playlist ? { ok: true, playlist } : { ok: false, code: 'NOT_FOUND' };
  });
  on('player:playlist:remove', (service, data) => service.removePlaylist(String(obj(data).id || '')));
  on('player:library:list', (service) => ({ ok: true, items: service.libraryItems() }));
  on('player:annotate', (service, data) => ({ ok: true, items: service.annotate(obj(data).items) }));
  on('player:blacklist:add', (service, data) => service.addToBlacklist(String(obj(data).key || '')));

  // 觀眾點歌（Twitch 點歌分流到播放模式的那一頭；規則、回覆、退款都是 Twitch 那一套）。
  const requests = () => getPlayerRequests();
  on('player:requests:get', () => (requests() ? { ok: true, ...requests().snapshot() } : { ok: false, code: 'UNAVAILABLE' }));
  on('player:requests:mode', (_service, data) => (requests() ? requests().setMode(String(obj(data).mode || '')) : { ok: false, code: 'UNAVAILABLE' }));
  on('player:request:place', (_service, data) => {
    const placement = obj(data).placement === 'next' ? 'next' : 'end';
    return requests() ? requests().place(String(obj(data).requestId || ''), placement) : { ok: false, code: 'UNAVAILABLE' };
  });
  on('player:request:reject', (_service, data) => (requests() ? requests().reject(String(obj(data).requestId || '')) : { ok: false, code: 'UNAVAILABLE' }));
  on('player:request:block', (_service, data) => (requests() ? requests().block(String(obj(data).requestId || '')) : { ok: false, code: 'UNAVAILABLE' }));
}

module.exports = registerPlayerModeHandlers;
module.exports.blocksLiveEventInPlayerMode = blocksLiveEventInPlayerMode;
module.exports.LIVE_EVENTS_BLOCKED_IN_PLAYER_MODE = LIVE_EVENTS_BLOCKED_IN_PLAYER_MODE;
module.exports.REMOTE_EVENTS_BLOCKED_IN_PLAYER_MODE = REMOTE_EVENTS_BLOCKED_IN_PLAYER_MODE;
