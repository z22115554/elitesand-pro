'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { CHRISTMAS_END } = require('./christmas-event');
const { dataDir } = require('../utils/app-paths');
const { createLogger } = require('../utils/logger');
const { safeRemove } = require('../utils/safe-remove');
const { atomicWrite, childDirectory, pngBytes, defaultExportDirectory, exportCard } = require('../utils/christmas-card-files');
const { currentLine, backupLine } = require('../../public/js/christmas-card-lyrics');

const log = createLogger('ChristmasCards');
const STYLES = ['classic', 'snow', 'kraft'];
const clean = (value, max) => typeof value === 'string' ? [...value.trim()].slice(0, max).join('') : '';
const recipientKey = (name) => name.normalize('NFKC').toLowerCase();
const requester = (track) => clean(track?.requestedBy?.name, 120);
const day = (value) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(value);

function createChristmasCards({ directory = dataDir, now = Date.now, endsAt = Date.parse(CHRISTMAS_END), timers = globalThis, publish = () => {} } = {}) {
  const file = path.join(directory, 'christmas-cards.json');
  let state = { cards: [], gifted: {}, suppressed: {}, signature: null, style: 'classic', seconds: 6, useSignature: true };
  let readError = null;
  try { state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  catch (error) {
    if (error.code !== 'ENOENT') {
      readError = error;
      log.warn('聖誕卡存檔讀取失敗，保留原始檔案。');
    }
  }

  let wall = null;
  let showing = null;
  let timer;
  let cutoff;
  const queue = [];
  const active = () => now() < endsAt;
  const sessionKey = (session) => String(session.startedAt ?? day(now()));

  function save(next) {
    if (readError) throw readError;
    fs.mkdirSync(directory, { recursive: true });
    atomicWrite(file, JSON.stringify(next));
    state = next;
  }

  function signature(id) {
    if (!/^[a-f0-9]{64}$/.test(id || '')) return null;
    try {
      return 'data:image/png;base64,' + fs.readFileSync(path.join(directory, 'christmas-signatures', id + '.png')).toString('base64');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  // Automatic display and control snapshots can still show the card without its
  // optional image. Explicit image requests continue to report read errors.
  function displaySignature(id) {
    try { return signature(id); }
    catch (error) {
      log.warn(`聖誕卡簽名暫時無法讀取，略過顯示（${error.code || 'READ_FAILED'}）。`);
      return null;
    }
  }

  function setSignature(png) {
    let id = null;
    if (png) {
      const bytes = pngBytes(png, 256 * 1024, 600, 180);
      id = createHash('sha256').update(bytes).digest('hex');
      fs.mkdirSync(directory, { recursive: true });
      const dir = childDirectory(fs.realpathSync(directory), 'christmas-signatures');
      atomicWrite(path.join(dir, id + '.png'), bytes);
    }
    const previous = state.signature;
    save({ ...state, signature: id });
    if (previous && previous !== id && !state.cards.some((card) => card.signatureId === previous)) {
      safeRemove(path.join(directory, 'christmas-signatures', previous + '.png'));
    }
  }

  function selectCards(session, selected) {
    const key = selected || sessionKey(session);
    return state.cards.filter((card) => card.session === key);
  }

  function snapshot(session) {
    if (readError) throw readError;
    const current = sessionKey(session);
    const sessions = new Map([[current, day(session.startedAt ?? now())]]);
    for (const card of state.cards.slice().reverse()) sessions.set(card.session, card.date);
    return {
      active: active(), remainingMs: Math.max(0, endsAt - now()), current, sessions: [...sessions].map(([id, date]) => ({ id, date })),
      cards: state.cards, signature: displaySignature(state.signature),
      style: state.style, seconds: state.seconds, useSignature: state.useSignature,
      wall: wall?.session || null,
    };
  }

  function configure(data) {
    const { style, seconds, useSignature } = data || {};
    if (![...STYLES, 'random'].includes(style) || !Number.isInteger(seconds) || seconds < 1 || seconds > 30) return { ok: false };
    save({ ...state, style, seconds, useSignature: useSignature === true });
    return { ok: true };
  }

  function makeCard(session, song, index, name, line, automatic) {
    const id = randomUUID();
    return {
      id, session: sessionKey(session), date: day(session.startedAt ?? now()),
      number: Number.isInteger(index) && index >= 0 ? index + 1 : null,
      name, title: clean(song?.title, 500), line: clean(line, 1000),
      style: state.style === 'random' ? STYLES[parseInt(id.slice(0, 2), 16) % STYLES.length] : state.style,
      signatureId: state.useSignature ? state.signature : null, automatic,
    };
  }

  function clearOverlay() {
    timers.clearTimeout(timer);
    timers.clearTimeout(cutoff);
    timer = cutoff = null;
    queue.length = 0;
    showing = wall = null;
  }

  function scheduleCutoff() {
    if (cutoff || !active()) return;
    cutoff = timers.setTimeout(() => {
      cutoff = null;
      if (active()) { scheduleCutoff(); return; }
      clearOverlay();
      publish('christmas:cards:ended');
    }, Math.min(endsAt - now(), 2147483647));
    cutoff?.unref?.();
  }

  function overlay(part) {
    if (!active()) return { active: false };
    return {
      active: true, endsAt, serverTime: now(),
      card: part !== 'cardwall' && showing && showing.until > now() ? showing : null,
      wall: part !== 'card' ? wall : null,
    };
  }

  function nextCard() {
    showing = null;
    if (active() && queue.length) {
      const { card, seconds } = queue.shift();
      showing = { card, signature: displaySignature(card.signatureId), until: Math.min(now() + seconds * 1000, endsAt) };
      timer = timers.setTimeout(nextCard, showing.until - now());
      timer?.unref?.();
    }
    publish('christmas:cards:single', overlay('card'));
  }

  function send(session, track, data) {
    if (!active()) return { ok: false, reason: 'ended' };
    const customLine = clean(data?.line, 1000);
    const matchesTrack = !!(track && data?.trackId === track.id && (data.entryId || null) === (track.entryId || null));
    const index = session.songs.length - 1;
    const song = session.songs[index];
    const matchesSession = matchesTrack && song?.id === track.id && (song.playlistEntryId || null) === (track.entryId || null);
    if (!customLine && !matchesSession) return { ok: false, reason: 'playing' };
    const name = clean(data?.name ?? (matchesTrack ? requester(track) : ''), 120);
    if (!name) return { ok: false, reason: 'recipient' };
    const card = makeCard(
      session,
      matchesSession ? track : null,
      matchesSession ? index : null,
      name,
      customLine || currentLine(track, data.adjustedMs),
      false,
    );
    const gifted = { ...state.gifted, [card.session]: [...new Set([...(state.gifted[card.session] || []), recipientKey(name)])] };
    save({ ...state, gifted, cards: [...state.cards, card] });
    queue.push({ card, seconds: state.seconds });
    scheduleCutoff();
    if (!showing) nextCard();
    return { ok: true };
  }

  function generate(session, resolveSong) {
    const key = sessionKey(session);
    const seen = new Set([...(state.gifted[key] || []), ...(state.suppressed[key] || []), ...selectCards(session).map((card) => recipientKey(card.name))]);
    const cards = [];
    session.songs.forEach((song, index) => {
      const track = resolveSong(song);
      const name = clean(song.requestedBy?.name, 120) || requester(track);
      if (!name || seen.has(recipientKey(name))) return;
      seen.add(recipientKey(name));
      cards.push(makeCard(session, song, index, name, song.christmasLine || backupLine(track || song), true));
    });
    if (cards.length) save({ ...state, cards: [...state.cards, ...cards] });
    return { ok: true, count: cards.length };
  }

  function edit(id, line) {
    const card = state.cards.find((item) => item.id === id);
    const value = clean(line, 1000);
    if (!card || (line !== null && !value)) return { ok: false };
    const cards = line === null ? state.cards.filter((item) => item !== card)
      : state.cards.map((item) => item === card ? { ...item, line: value } : item);
    const suppressed = line === null && card.automatic
      ? { ...state.suppressed, [card.session]: [...(state.suppressed[card.session] || []), recipientKey(card.name)] }
      : state.suppressed;
    save({ ...state, cards, suppressed });
    return { ok: true };
  }

  function setWall(session, selected, running) {
    if (!active()) return { ok: false, reason: 'ended' };
    const cards = selectCards(session, selected);
    if (running && !cards.length) return { ok: false };
    wall = running ? {
      session: selected || sessionKey(session), cards,
      signatures: Object.fromEntries([...new Set(cards.map((card) => card.signatureId).filter(Boolean))].map((id) => [id, displaySignature(id)])),
    } : null;
    scheduleCutoff();
    publish('christmas:cards:wall', overlay('cardwall'));
    return { ok: true };
  }

  function exportDefault(data) {
    const card = state.cards.find((item) => item.id === data?.id);
    if (!card) return { ok: false };
    exportCard(defaultExportDirectory(directory, card.date), { ...card, png: data.png });
    return { ok: true };
  }

  return { active, snapshot, overlay, configure, send, generate, edit, setSignature, signature, setWall, exportDefault, clearOverlay };
}

module.exports = { createChristmasCards, requester, backupLine };
