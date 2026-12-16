'use strict';

// Official cards are minted locally. OBS receives a resolved snapshot only for the
// current presentation, never the pending queue or a replay on reconnection.
const express = require('express');
const requirePin = require('../middleware/require-pin');
const { requireSourceAccess } = require('../middleware/require-source-access');
const { CONTROL_ROOM } = require('../utils/socket-broadcast');
const { ROOM, EVENT } = require('../services/practice-overlay');
const { getPracticeCards, PORTRAIT_TYPES, MAX_PORTRAIT_BYTES } = require('../services/practice-cards');

const assetPattern = /^[0-9a-f]{64}\.(?:jpg|webp|png)$/;
const active = new WeakMap();
const publisher = require('../services/practice-card-drops').createPublisher();
const movements = new Set(['move', 'release', 'finish', 'stop', 'flip', 'tilt', 'layout']);
const numeric = ['p', 'grip', 'velocity', 'bend', 'x', 'y', 't', 'scale'];

function layoutOf(settings, override) {
  const clamp = (v, min, max, fallback) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback);
  const src = override || settings || {};
  return {
    x: Math.round(clamp(src.x ?? settings?.obsX, -50, 50, 0) * 10) / 10,
    y: Math.round(clamp(src.y ?? settings?.obsY, -50, 50, 0) * 10) / 10,
    scale: Math.round(clamp(src.scale ?? settings?.obsScale, 40, 140, 100)),
  };
}

function mountPracticeCardRoutes(app, store = getPracticeCards, drops = publisher) {
  app.post('/api/practice-cards/drop/:action', requirePin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!req.is('application/json')) return res.sendStatus(415);
    try {
      return res.json(await drops.handle(req.params.action, req.body || {}, store()));
    } catch (err) {
      return res.status(err.status || 502).json({ error: err.status ? err.message : '觀眾發卡服務無法連線。' });
    }
  });
  function sendPortrait(req, res) {
    const { assetId } = req.params;
    const path = assetPattern.test(assetId) && store().assetPath(assetId);
    if (!path) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.sendFile(path, { dotfiles: 'allow' });
  }
  app.get('/practice-cards/portrait/:assetId', requireSourceAccess, sendPortrait);
  app.get('/api/practice-cards/portrait/:assetId', requirePin, sendPortrait);
  app.post('/api/practice-cards/portrait', requirePin,
    express.raw({ type: Object.keys(PORTRAIT_TYPES), limit: MAX_PORTRAIT_BYTES }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body)) return res.status(415).json({ error: '請選擇 PNG、WebP 或 JPEG 立繪。' });
      try {
        const mime = req.get('Content-Type').split(';')[0].trim().toLowerCase();
        return res.json(store().putAsset(req.body, mime));
      } catch (e) { return res.status(400).json({ error: e.code && !e.status ? '立繪儲存失敗' : e.message }); }
    });
}

function emitShow(io, message) {
  io.to(ROOM).emit(EVENT, { type: 'card-show', message });
}
function stopCurrent(io) {
  const last = active.get(io);
  if (!last) return;
  active.delete(io);
  emitShow(io, { kind: 'stop', session: last.session });
}

function startShow(io, socket, store, msg) {
  const { settings } = store.summary();
  if (!settings.obs) return;
  let card;
  if (typeof msg.id === 'string' && msg.id) {
    card = store.get(msg.id);
    if (!card) return;
  } else {
    const sample = msg.card;
    if (!sample || sample.spec?.sample !== true || !Array.isArray(sample.spec.stats) ||
        sample.spec.stats.length !== 3 || !Number.isFinite(sample.spec.score) ||
        JSON.stringify(sample.spec).length > 10000) return;
    const portrait = sample.portrait;
    card = { spec: sample.spec, portrait: null };
    if (portrait && assetPattern.test(portrait.assetId) && store.assetPath(portrait.assetId)) {
      const { assetId, zoom, x, y } = portrait;
      card.portrait = { assetId, zoom, x, y };
    }
  }
  stopCurrent(io);
  active.set(io, { owner: socket.id, session: msg.session });
  const payload = {
    kind: 'start', session: msg.session, card,
    depth: Number.isFinite(msg.depth) ? Math.min(150, Math.max(0, msg.depth)) : settings.depth,
    auto: msg.auto === true, holdSeconds: settings.holdSeconds,
    t: Number.isFinite(msg.t) ? msg.t : 0,
  };
  if (msg.play === false) payload.play = false;
  if (Number.isFinite(settings.obsX) || Number.isFinite(settings.obsY) || Number.isFinite(settings.obsScale) || msg.layout) {
    payload.layout = layoutOf(settings, msg.layout);
  }
  emitShow(io, payload);
}

function registerPracticeCards(io, socket, store = getPracticeCards) {
  if (socket.readOnly || socket.clientType !== 'controller') return;
  function add(action, fn, mutates = false) {
    socket.on('practice-card:' + action, (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const data = fn(store(), payload || {});
        if (mutates && !data?.reused) io.to(CONTROL_ROOM).emit('practice-card:changed', { action });
        ack({ ok: true, data });
      } catch (e) {
        ack({ ok: false, error: e.code && !e.status ? '演唱收藏操作失敗' : e.message });
      }
    });
  }
  add('summary', s => s.summary());
  add('state', s => publisher.status().configured ? { ...s.state(), canPublish: true } : s.state());
  add('update', (s, patch) => {
    const settings = s.update(patch);
    if (!settings.obs) stopCurrent(io);
    else if (active.get(io) && (patch.obsX !== undefined || patch.obsY !== undefined || patch.obsScale !== undefined)) {
      emitShow(io, { kind: 'layout', session: active.get(io).session, layout: layoutOf(settings) });
    }
    return settings;
  }, true);
  add('issue', (s, data) => {
    const { card, reused } = s.issue(data);
    return { card: { id: card.id }, reused };
  }, true);
  add('prepare', (s, { id }) => s.get(id));
  add('open', (s, { id }) => s.open(id), true);
  add('save-profile', (s, profile) => s.saveProfile(profile), true);
  add('remove-profile', (s, { id }) => s.removeProfile(id), true);

  socket.on('practice-card:relay', msg => {
    if (typeof msg?.session !== 'string' || !msg.session || msg.session.length > 128) return;
    if (msg.kind === 'start') {
      try { startShow(io, socket, store(), msg); } catch (_) { /* A missing record cannot start a show. */ }
      return;
    }
    const current = active.get(io);
    if (!current || current.owner !== socket.id || current.session !== msg.session || !movements.has(msg.kind)) return;
    if (msg.kind === 'stop') return stopCurrent(io);
    const message = { kind: msg.kind, session: current.session };
    for (const key of numeric) if (Number.isFinite(msg[key])) message[key] = msg[key];
    if (typeof msg.back === 'boolean') message.back = msg.back;
    emitShow(io, message);
  });
  socket.on('disconnect', () => {
    if (active.get(io)?.owner === socket.id) stopCurrent(io);
  });
}
module.exports = { mountPracticeCardRoutes, registerPracticeCards };
