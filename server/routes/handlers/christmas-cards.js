'use strict';

const { createLogger } = require('../../utils/logger');
const log = createLogger('ChristmasCards');

function registerChristmasCards(socket, ctx, cards) {
  if (socket.clientType !== 'controller') return;
  const { session, playState } = ctx;

  function resolveSong(song) {
    const track = song.playlistEntryId
      ? playState.playlist.find((item) => item.entryId === song.playlistEntryId)
      : playState.playlist.find((item) => item.id === song.id);
    if (!track) return null;
    return { ...track, ...ctx.getEffectiveLyrics(track.id) };
  }

  const actions = {
    get: () => ({ ok: true }),
    config: (data) => cards.configure(data),
    signature: (data) => { cards.setSignature(data?.png); return { ok: true }; },
    image: (data) => ({ ok: true, png: cards.signature(data?.id) }),
    send: (data) => {
      const track = playState.isPlaying && playState.currentTrack;
      const adjustedMs = Number.isFinite(data?.adjustedMs) ? data.adjustedMs : playState.currentTime * 1000 + playState.currentOffset;
      return cards.send(session, track && { ...track, ...ctx.getEffectiveLyrics(track.id) }, { ...data, adjustedMs });
    },
    generate: () => cards.generate(session, resolveSong),
    edit: (data) => cards.edit(data?.id, data?.line),
    wall: (data) => cards.setWall(session, data?.session, data?.running === true),
    export: (data) => cards.exportDefault(data),
  };

  for (const [action, run] of Object.entries(actions)) {
    socket.on(`christmas:cards:${action}`, (data, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const result = run(data);
        if (result.ok && (action === 'send' || action === 'generate')) {
          try { require('../../services/usage-telemetry').recordFeature('christmas_cards'); } catch (_) { /* 不影響聖誕卡 */ }
        }
        ack(result.ok && action !== 'image' && action !== 'export' ? { ...result, state: cards.snapshot(session) } : result);
      } catch (error) {
        log.warn(`聖誕卡操作失敗（${action}）：${error.code || error.message}`);
        ack({ ok: false });
      }
    });
  }
}

module.exports = { registerChristmasCards };
