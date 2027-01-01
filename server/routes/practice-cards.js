'use strict';

// Official cards are minted locally. OBS receives a resolved snapshot only for the
// current presentation, never the pending queue or a replay on reconnection.
const express = require('express');
const requirePin = require('../middleware/require-pin');
const { requireSourceAccess } = require('../middleware/require-source-access');
const { CONTROL_ROOM } = require('../utils/socket-broadcast');
const { ROOM, EVENT } = require('../services/practice-overlay');
const { getPracticeCards, PORTRAIT_TYPES, MAX_PORTRAIT_BYTES } = require('../services/practice-cards');

const { displayedPortrait } = require('../services/practice-card-audience-series');

const assetPattern = /^[0-9a-f]{64}\.(?:jpg|webp|png)$/;
const active = new WeakMap();
const { installCardShows, getCardShows } = require('../services/practice-card-shows');
const publisher = require('../services/practice-card-drops').createPublisher();
const movements = new Set(['move', 'release', 'finish', 'stop', 'flip', 'tilt', 'layout']);
const numeric = ['p', 'grip', 'velocity', 'bend', 'x', 'y', 't', 'scale'];

function layoutOf(settings, override) {
  const clamp = (v, min, max, fallback) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback);
  const src = override || {};
  return {
    x: Math.round(clamp(src.x ?? settings?.obsX, -50, 50, 0) * 10) / 10,
    y: Math.round(clamp(src.y ?? settings?.obsY, -50, 50, 0) * 10) / 10,
    scale: Math.round(clamp(src.scale ?? settings?.obsScale, 40, 140, 100)),
  };
}

// 發放失敗 → 匿名統計的封閉分類（EULA §7.9(a)）。只看狀態碼與錯誤類型，不看訊息，
// 也不帶卡片內容、曲名或 Twitch 帳號。
const dropFailures = { 401: 'auth', 409: 'stopped', 413: 'too_large', 429: 'limited', 502: 'service', 503: 'service' };
function dropFailure(err) {
  if (err?.status) return dropFailures[err.status] || 'other';
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'timeout';
  return err?.cause?.code ? 'network' : 'other';
}
function usage(method, ...args) {
  try { require('../services/usage-telemetry')[method](...args); } catch (_) { /* 統計不影響收藏卡 */ }
}

function mountPracticeCardRoutes(app, store = getPracticeCards, drops = publisher) {
  require('./practice-card-vault').mountVault(app, store);
  app.post('/api/practice-cards/drop/:action', requirePin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!req.is('application/json')) return res.sendStatus(415);
    try {
      const reportBinding = req.params.action === 'report' ? drops.captureBinding() : null;
      const data = await drops.handle(req.params.action, req.body || {}, store());
      if (req.params.action === 'publish' && data.state === 'active') {
        usage('recordFeature', 'card_drop');
        usage('recordOutcome', 'carddrop', true);
      }
      const shows = getCardShows();
      if (req.params.action === 'history') data.streamStart = shows?.sessionStart?.();
      if (req.params.action === 'report') {
        // Do not label a completed report with a newly bound channel.
        if (!reportBinding()) return res.status(409).json({ error: '發卡帳號已變更。' });
        const { from, to } = req.body;
        data.shows = shows?.countShows?.(from,to) ?? 0;
        data.performances = store().countPerformances(from, to);
        // The local report calculation may outlast the binding's expiry.
        if (!reportBinding()) return res.status(409).json({ error: '發卡帳號已變更。' });
        data.reportId = shows?.cacheReport?.(data);
      }
      return res.json(data);
    } catch (err) {
      if (req.params.action === 'publish') usage('recordOutcome', 'carddrop', false, dropFailure(err));
      return res.status(err.status || 502).json({ error: err.status ? err.message : '觀眾發卡服務無法連線。' });
    } finally { getCardShows()?.tick(); }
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
        return res.json(store().putAsset(req.body, mime, { refreshUpload: true }));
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
  clearTimeout(last.inspectTimer);
  if (last.preview) {
    clearTimeout(last.preview.timer);
    last.preview.socket.emit('practice-card:layout-ended', last.session);
  } else last.socket.emit('practice-card:relay-ended', last.session);
  last.shows?.host('obs:' + last.owner, false);
  emitShow(io, { kind: 'stop', session: last.session });
}

function expireInspect(io, current, ms) {
  clearTimeout(current.inspectTimer);
  const timer = setTimeout(() => {
    if (active.get(io) === current && current.inspectTimer === timer) stopCurrent(io);
  }, ms);
  timer.unref();
  current.inspectTimer = timer;
}

// Only the PIN-protected publisher lookup needs the other candidate portraits.
function displayCard(card) {
  if (!card?.artPool) return card;
  const { artPool, ...shown } = card;
  return shown;
}

function startShow(io, socket, store, msg, shows, preview = false) {
  const { settings } = store.summary();
  if (!settings.obs && !preview) return;
  const recipients = shows?.hostRecipients?.();
  if (recipients && !recipients.size) return; // Newcomers never get a replay.
  let card;
  if (typeof msg.id === 'string' && msg.id) {
    card = displayCard(store.get(msg.id));
    if (!card) return;
    if (card.portrait?.overrides) card = { ...card, portrait: displayedPortrait(card.portrait, card.spec.seriesId) };
  } else {
    const sample = msg.card;
    if (!sample || sample.spec?.sample !== true || !Array.isArray(sample.spec.stats) ||
        sample.spec.stats.length !== 3 || !Number.isFinite(sample.spec.score) ||
        JSON.stringify(sample.spec).length > 10000) return;
    const portrait = sample.portrait;
    card = { spec: sample.spec, portrait: null };
    if (portrait && assetPattern.test(portrait.assetId) && store.assetPath(portrait.assetId)) {
      const { assetId, zoom, x, y, autographId } = portrait;
      card.portrait = { assetId, zoom, x, y };
      if (typeof autographId === 'string' && assetPattern.test(autographId) && store.assetPath(autographId)) {
        card.portrait.autographId = autographId;
      }
    }
  }
  stopCurrent(io);
  shows?.host('obs:' + socket.id, true);
  const current = { owner: socket.id, socket, session: msg.session, shows };
  active.set(io, current);
  if (recipients) current.recipients = recipients;
  if (preview) {
    // Match the overlay's safety timeout and release the audience queue too.
    const timer = setTimeout(() => {
      if (active.get(io) === current) stopCurrent(io);
    }, 120000);
    timer.unref();
    current.preview = { socket, timer };
  }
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
  if (msg.play === false && !preview) {
    // The practice source already expires these inspect presentations after
    // two minutes. Keep its server-owned hold aligned with that safety limit.
    current.inspectHoldMs = settings.holdSeconds * 1000;
    expireInspect(io, current, 120000);
  }
  return true;
}

function attachShows(io, ctx, drops = publisher, store = getPracticeCards, install = installCardShows) {
  const sources = new Set();
  let rendering;
  // Control-room feedback only. Keep the queue journal and audience protocol unchanged.
  const controlState = state => state.active && rendering && !rendering.visible
    ? { ...state, active: { ...state.active, awaitingObs: true } } : state;
  const announce = state => {
    if (state.bound) {
      const { enabled, trigger, chatCommand } = state.settings;
      drops.syncShowCommand?.(enabled && trigger !== 'points' ? chatCommand : null);
    }
    const display = controlState(state);
    if (display.active?.awaitingObs) rendering.announcedLoading = true;
    io.to?.(CONTROL_ROOM).emit('practice-card:shows', display);
  };
  const shows = install({
    requestSettings: () => ctx.playState?.twitchRequestSettings,
    panelLocale: () => ctx.playState?.panelLocale,
    owner: () => drops.owner(),
    redeem: async (code, grade) => store().showCard(await drops.redeem(code, grade)),
    feedback: (...args) => drops.feedback?.(...args),
    playing: () => {
      const p = ctx.playState;
      // Pause retains currentTrackStarted. A new loaded-but-unstarted song is a gap.
      return !!(p.rendererRecoveryPending || p.emergencyHide || p.isPlaying ||
        (p.currentTrack && p.currentTrackStarted) || ctx.playerMode?.isActive?.());
    },
    online: () => sources.size > 0,
    stream: () => ctx.session?.active ? ctx.session.startedAt : null,
    changed: announce,
    present({ session, card, settings: s, displayName, duration }, ready) {
      const message = { kind: 'start', session, card: displayCard(card), play: false, holdSeconds: duration/1000,
        // Resolve when dequeued so even requests held through a song use the latest OBS layout.
        layout: layoutOf(store().summary().settings), audience: { displayName, mode: s.mode, sound: s.sound, duration } };
      rendering = { session, recipients: new Set(sources), loaded: new Set(), visible: false };
      for (const source of rendering.recipients) {
        source.timeout(20000).emit(EVENT, { type: 'card-show', message }, (error, ok) => {
          if (error || ok !== true || rendering?.session !== session || !rendering.recipients.has(source)) return;
          rendering.loaded.add(source);
          if (!rendering.visible) ready();
          else source.emit(EVENT, { type: 'card-show', message: { kind: 'present', session } });
        });
      }
    },
    readyToShow(session) {
      rendering.visible = true;
      usage('recordFeature', 'card_show');
      for (const source of rendering.loaded) source.emit(EVENT, { type: 'card-show', message: { kind: 'present', session } });
      if (rendering.announcedLoading) announce(shows.snapshot());
    },
    stop(session) {
      rendering = null;
      emitShow(io, { kind: 'stop', session });
    },
  });
  // The OBS message comes from a recent authenticated report, never from
  // client-supplied artwork, paths or arbitrary controller HTML.
  const reports = new Map();
  shows.cacheReport = data => {
    const id = require('node:crypto').randomUUID();
    const { from, to, claimed, events, hidden, limited, partial, performances, shows: count } = data;
    // Only project titles tied for the most claims. A zero-claim drop has no winner.
    const highest = data.songs.reduce((n, row) => Math.max(n, row.claimed), 0);
    const songs = claimed && highest > 0 ? data.songs
      .filter(row => row.claimed === highest)
      .map(row => ({song:String(row.song || '').slice(0,120), claimed:highest})) : [];
    const summary = { from, to, claimed, events, hidden, limited, partial, performances, shows:count,
      grades:{LR:data.grades.LR || 0}, songs };
    reports.set(id,{ summary, owner:drops.owner(), at: Date.now() });
    if (reports.size > 8) reports.delete(reports.keys().next().value);
    return id;
  };
  shows.projectReport = id => {
    const report = reports.get(id);
    if (!report || !report.owner || report.owner !== drops.owner() || Date.now()-report.at > 600000)
      throw Error('請重新產生戰報。');
    if (!sources.size) throw Error('請先連接 OBS 練唱來源。');
    const p = ctx.playState;
    if (p.rendererRecoveryPending || p.isPlaying || (p.currentTrack && p.currentTrackStarted)
        || ctx.playerMode?.isActive?.() || rendering || active.get(io))
      throw Error('請在演唱與秀卡結束後再播放戰報。');
    if (p.emergencyHide) throw Error('目前為緊急隱藏。若要投影戰報，請先解除隱藏，再按一次投影。');
    for (const socket of sources) socket.emit(EVENT,{type:'card-report',report:report.summary});
    return true;
  };
  // Host relay is independent of audience queue admission. Drop the active
  // host session (including a layout test) rather than reviving it on show.
  shows.emergencyHidden = () => !!ctx.playState.emergencyHide;
  ctx.onCardEmergencyHide = () => {
    stopCurrent(io);
    shows.tick(); // A paid audience entry keeps the existing requeue policy.
  };
  // A validated practice overlay reset clears the preview in every source.
  // Release that same preview's owner and timer instead of holding the queue
  // until the two-minute safety timeout.
  shows.stopLayoutPreview = () => {
    if (active.get(io)?.preview) stopCurrent(io);
  };
  shows.controlState = controlState;
  shows.syncLayout = layout => {
    if (rendering) emitShow(io, { kind: 'layout', session: rendering.session, layout });
  };
  shows.layoutAvailability = () => !sources.size ? 'offline'
    : rendering || active.has(io) || ctx.playState.emergencyHide ? 'busy' : 'ready';
  shows.hostRecipients = () => new Set(sources);
  shows.connect = socket => { sources.add(socket); shows.tick(); };
  shows.disconnect = socket => {
    if (!sources.delete(socket)) return;
    // A connected newcomer never got this host start. Only the actual recipients
    // can keep its OBS-only lock; the independent local-theatre hold stays intact.
    const host = active.get(io);
    if (host?.recipients?.delete(socket) && !host.recipients.size) stopCurrent(io);
    const wasRecipient = rendering?.recipients.delete(socket);
    if (wasRecipient && !rendering.visible && !rendering.recipients.size) {
      // A newcomer never received this start. Honor a due timeout or other gate
      // before requeueing the still-pending session for the remaining sources.
      const session = rendering.session;
      shows.tick();
      if (rendering?.session === session) shows.offline(session);
    } else if (rendering?.loaded.delete(socket) && !rendering.loaded.size) shows.offline(rendering.session);
    else shows.tick();
  };
  return shows;
}

function registerPracticeCards(io, socket, store = getPracticeCards, shows) {
  if (socket.readOnly || socket.clientType !== 'controller') return;
  function add(action, fn, mutates = false) {
    socket.on('practice-card:' + action, (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const data = fn(store(), payload || {});
        if (mutates && !data?.reused) {
          const change = { action };
          if (action === 'update') {
            const keys = Object.keys(payload || {});
            if (keys.length && keys.every(k => ['obsX','obsY','obsScale'].includes(k)) &&
                [data.obsX,data.obsY,data.obsScale].every(Number.isFinite)) change.layoutV1 = layoutOf(data);
          }
          io.to(CONTROL_ROOM).emit('practice-card:changed', change);
        }
        ack({ ok: true, data });
      } catch (e) {
        ack({ ok: false, error: e.code && !e.status ? '演唱收藏操作失敗' : e.message });
      }
    });
  }
  if (shows) {
    // Only a controller can explicitly request this one-shot sample. Never
    // accept a record ID or portrait, or change automatic OBS forwarding.
    add('layout-test', (s, {session, spec, layout}) => {
      const status = shows.layoutAvailability();
      if (status !== 'ready') return status;
      if (typeof session !== 'string' || !session || session.length > 128) return 'invalid';
      return startShow(io, socket, s, { session, card: { spec }, layout, play: false }, shows, true)
        ? 'sent' : 'invalid';
    });
    add('project-report', (_, {id}) => shows.projectReport(id));
    const controlState = shows.controlState || (state => state);
    add('show-state', () => controlState(shows.snapshot()));
    add('show-update', (_, patch) => controlState(shows.update(patch)));
    add('show-action', (_, action) => controlState(shows.action(action)));
    socket.on('practice-card:host-busy', value => {
      if (typeof value === 'boolean') shows.host(socket.id, value);
    });
    socket.on('practice-card:show-reward', async (input, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const result = await require('../services/practice-card-twitch').createShowReward(input || {});
        if (result.ok) shows.update({ rewardTitle: input.title, rewardCost: input.cost });
        ack(result.ok ? { ok: true, data: result } : { ok: false, error: result.reason });
      } catch { ack({ ok: false, error: '無法建立秀卡獎勵。' }); }
    });
  }
  add('summary', s => s.summary());
  add('state', s => publisher.status().configured ? { ...s.state(), canPublish: true } : s.state());
  add('update', (s, patch) => {
    const settings = s.update(patch);
    if (!settings.obs && (patch.obs === false || !active.get(io)?.preview)) stopCurrent(io);
    if (patch.obsX !== undefined || patch.obsY !== undefined || patch.obsScale !== undefined) {
      const layout = layoutOf(settings);
      const current = active.get(io);
      if (current) emitShow(io, { kind: 'layout', session: current.session, layout });
      shows?.syncLayout(layout);
    }
    return settings;
  }, true);
  add('issue', (s, data) => {
    const { card, reused } = s.issue(data);
    return { card: { id: card.id }, reused };
  }, true);
  add('issue-receipt', (s, { eventId }) => s.issueReceipt(eventId));
  add('prepare', (s, { id }) => displayCard(s.get(id)));
  add('open', (s, { id }) => {
    const card = displayCard(s.open(id));
    usage('recordFeature', 'card_open');
    return card;
  }, true);
  add('save-profile', (s, profile) => s.saveProfile(profile), true);
  add('remove-profile', (s, { id }) => s.removeProfile(id), true);

  socket.on('practice-card:relay', msg => {
    if (typeof msg?.session !== 'string' || !msg.session || msg.session.length > 128) return;
    if (msg.kind === 'start') {
      try {
        if (!shows?.emergencyHidden?.() && startShow(io, socket, store(), msg, shows)) return;
      } catch (_) { /* A missing record cannot start a show. */ }
      socket.emit('practice-card:relay-ended', msg.session);
      return;
    }
    if (msg.kind !== 'stop' && shows?.emergencyHidden?.()) return;
    const current = active.get(io);
    if (!current || current.owner !== socket.id || current.session !== msg.session || !movements.has(msg.kind)) return;
    if (msg.kind === 'stop') return stopCurrent(io);
    const message = { kind: msg.kind, session: current.session };
    for (const key of numeric) if (Number.isFinite(msg[key])) message[key] = msg[key];
    if (typeof msg.back === 'boolean') message.back = msg.back;
    emitShow(io, message);
    if (current.inspectHoldMs !== undefined) {
      if (msg.kind === 'move') expireInspect(io, current, 120000);
      if (msg.kind === 'finish') expireInspect(io, current, current.inspectHoldMs);
    }
  });
  socket.on('disconnect', () => {
    shows?.host(socket.id, false);
    if (active.get(io)?.owner === socket.id) stopCurrent(io);
  });
}
module.exports = { mountPracticeCardRoutes, registerPracticeCards, attachShows, dropFailure };
