'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChristmasCards } = require('../server/services/christmas-cards');
const { registerChristmasCards } = require('../server/routes/handlers/christmas-cards');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-signature-read-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  let now = Date.parse('2026-12-08T12:00:00Z');
  const track = { id: 'song', entryId: 'row', title: 'Synthetic' };
  const session = { startedAt: now, songs: [{ id: track.id, playlistEntryId: track.entryId }] };
  const emitted = [];
  let nextTimer;
  const service = createChristmasCards({
    directory, now: () => now, endsAt: now + 30000,
    publish: (event, state) => emitted.push({ event, state }),
    timers: { setTimeout(callback, ms) { if (ms === 6000) nextTimer = callback; }, clearTimeout() {} },
  });
  const handlers = new Map();
  registerChristmasCards({ clientType: 'controller', on: (event, handler) => handlers.set(event, handler) },
    { session, playState: { isPlaying: true, currentTrack: track }, getEffectiveLyrics: () => null }, service);
  const call = (action, data) => {
    let reply;
    handlers.get('christmas:cards:' + action)(data, (value) => { reply = value; });
    return reply;
  };
  const send = (name) => call('send', { name, trackId: track.id, entryId: track.entryId, adjustedMs: 0 });
  const pngBytes = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(pngBytes);
  pngBytes.writeUInt32BE(600, 16);
  pngBytes.writeUInt32BE(180, 20);
  const png = 'data:image/png;base64,' + pngBytes.toString('base64');
  service.setSignature(png);
  const signatureDir = path.join(directory, 'christmas-signatures');
  const signatureFile = path.join(signatureDir, fs.readdirSync(signatureDir)[0]);
  function noSignatureRead() {
    const readFile = fs.readFileSync;
    return t.mock.method(fs, 'readFileSync', (file, ...args) => {
      if (file === signatureFile) throw Object.assign(new Error('synthetic read failure'), { code: 'EIO' });
      return readFile(file, ...args);
    });
  }
  const advanceCard = () => { now += 6000; nextTimer(); };
  return { call, send, service, emitted, advanceCard, noSignatureRead, png };
}

test('optional signature failure cannot make a saved send look failed or stall the next card', (t) => {
  const { send, service, emitted, advanceCard, noSignatureRead, png } = fixture(t);
  const failure = noSignatureRead();
  const first = send('One');
  assert.equal(first.ok, true);
  assert.equal(first.state.signature, null);
  assert.equal(service.overlay('card').card.card.name, 'One');
  assert.equal(service.overlay('card').card.signature, null);
  assert.equal(send('Two').ok, true);
  assert.equal(send('Three').ok, true);
  advanceCard();
  assert.equal(service.overlay('card').card.card.name, 'Two');
  assert.equal(service.overlay('card').card.signature, null);
  failure.mock.restore();
  advanceCard();
  assert.equal(service.overlay('card').card.card.name, 'Three');
  assert.equal(service.overlay('card').card.signature, png);
  assert.deepEqual(emitted.map(({ state }) => state.card.card.name), ['One', 'Two', 'Three']);
});

test('a read failure that begins between cards cannot interrupt the timer', (t) => {
  const { send, service, advanceCard, noSignatureRead, png } = fixture(t);
  assert.equal(send('One').ok, true);
  assert.equal(send('Two').ok, true);
  assert.equal(send('Three').ok, true);
  assert.equal(service.overlay('card').card.signature, png);
  const failure = noSignatureRead();
  assert.doesNotThrow(advanceCard);
  assert.equal(service.overlay('card').card.card.name, 'Two');
  assert.equal(service.overlay('card').card.signature, null);
  failure.mock.restore();
  advanceCard();
  assert.equal(service.overlay('card').card.card.name, 'Three');
  assert.equal(service.overlay('card').card.signature, png);
});

test('wall retains its cards without an unavailable signature; explicit image read still reports failure', (t) => {
  const { send, call, service, noSignatureRead, png } = fixture(t);
  const { signatureId } = send('One').state.cards[0];
  const failure = noSignatureRead();
  const wall = call('wall', { running: true });
  assert.equal(wall.ok, true);
  assert.equal(wall.state.cards.length, 1);
  assert.equal(service.overlay('cardwall').wall.cards[0].name, 'One');
  assert.equal(service.overlay('cardwall').wall.signatures[signatureId], null);
  assert.deepEqual(call('image', { id: signatureId }), { ok: false });
  failure.mock.restore();
  assert.equal(call('wall', { running: true }).ok, true);
  assert.equal(service.overlay('cardwall').wall.signatures[signatureId], png);
  assert.deepEqual(call('image', { id: signatureId }), { ok: true, png });
});
