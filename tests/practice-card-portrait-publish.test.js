'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPublisher, editions } = require('../server/services/practice-card-drops');
const rules = require('../server/services/practice-cards-data.gen');

function frame(w, h, size = 30) {
  const b = Buffer.alloc(size);
  b.write('RIFF');
  b.writeUInt32LE(size - 8, 4);
  b.write('WEBPVP8 ', 8);
  b.writeUInt32LE(size - 20, 16);
  b.set([157, 1, 42], 23);
  b.writeUInt16LE(w, 26);
  b.writeUInt16LE(h, 28);
  return b.toString('base64');
}

async function fixture(count = 2) {
  const entries = Array.from({ length: count }, (_, i) => ({
    slot: String(i).repeat(32), weight: i ? 5 : 95, hidden: i > 0, limit: i ? 8 : 0, profileId: 'private-profile',
    portrait: { assetId: 'private.png', name: 'private-name', signature: 'signature-' + i,
      overrides: { private: 'private-crop' }, ...(i ? { autographId: 'private-ink.png' } : {}) },
  }));
  const card = {
    id: randomUUID(), opened: true, portrait: entries[0].portrait,
    artPool: { id: 'a'.repeat(32), name: 'private-pool', entries, endAt: '' },
    spec: rules.makeSpec({
      source: 'practice', sample: false, song: '夜行頻率', score: 98.2, singer: '聲嶼', stats: [95, 97, 99],
      createdAt: '2026-12-01T01:23:45Z', seriesId: rules.SERIES[2].id, editionId: 'ST', number: 4,
    }),
  };
  const materials = {};
  for (const entry of entries) {
    for (const { seriesId } of editions(card)) {
      materials[entry.slot + ':' + seriesId] = {
        print: frame(950, 1330), depth: frame(144, 208), original: 'private-original',
        stamp: entry.portrait.autographId ? frame(400, 120) : 'private-unused',
      };
    }
  }
  let ms = Date.parse(card.spec.createdAt);
  const endpoint = 'https://cards.example';
  const posted = [];
  const reply = { state: 'new', artPools: true };
  const pub = createPublisher({ endpoint, clientId: 'test', now: () => ms, request: async (url, init) => {
    if (!url.startsWith(endpoint + '/')) {
      return Response.json({
        device: { device_code: 'private-code', user_code: 'code', expires_in: 300 },
        token: { access_token: 'private-token' },
        validate: { client_id: 'test', user_id: '12', login: 'test', expires_in: 300 },
      }[url.split('/').pop()]);
    }
    if (url.endsWith('/v1/show/redeem')) return Response.json({ issuer: 'twitch:12', spec: { variant: { slot: entries[1].slot } } });
    if (init.method === 'POST') posted.push(init.body);
    return Response.json(reply);
  } });
  await pub.handle('bind');
  ms += 6000;
  assert.equal((await pub.handle('bind')).bound, true);
  const call = action => pub.handle(action, {
    id: card.id, minutes: 15, claimLimit: 12, materials, artPool: { entries: [] }, signature: 'private-override',
  }, { get: () => card });
  return { pub, call, card, entries, posted, materials, reply };
}

test('one publish contains independent groups of three signed designs, never local profile data', async () => {
  const { call, pub, card, entries, posted, reply } = await fixture();
  const plan = await call('lookup');
  assert.deepEqual(plan.artPool, card.artPool);
  assert.equal(plan.variants.length, 3);
  Object.assign(reply, { state: 'active', expires: 2000000000000, id: 'a'.repeat(40) });
  const result = await call('publish');
  assert.equal(result.artPool, undefined);
  assert.equal(posted.length, 1);
  assert.doesNotMatch(posted[0], /private|assetId|autographId|profileId|overrides|portrait/);
  const { cards, minutes, claimLimit } = JSON.parse(posted[0]);
  assert.equal(minutes, 15);
  assert.equal(claimLimit, 12);
  assert.equal(cards.length, 6);
  cards.forEach(({ spec, art, variant }, index) => {
    const entry = entries[Math.floor(index / 3)];
    const { slot, weight, hidden, limit } = entry;
    assert.deepEqual(variant, { pool: card.artPool.id, slot, weight, hidden, limit });
    assert.equal(spec.seriesId, plan.variants[index % 3].seriesId);
    assert.equal(spec.signature, entry.portrait.signature);
    assert.equal(spec.score, card.spec.score);
    assert.equal(!!art.stamp, !!entry.portrait.autographId);
  });
  const show = await pub.redeem('ABCD2345');
  assert.equal(show.spec.variant.slot, entries[1].slot);
});

test('missing art, missing autograph, wrong size and transparent WebP are rejected before upload', async () => {
  const { call, posted, materials } = await fixture();
  const key = Object.keys(materials).at(-1);
  const original = materials[key];
  const alpha = Buffer.from(frame(950, 1330), 'base64');
  alpha.write('VP8L', 12);
  for (const invalid of [undefined, { ...original, stamp: undefined }, { ...original, print: frame(400, 120) },
    { ...original, print: alpha.toString('base64') }, { ...original, depth: 'UklGRaaa' }]) {
    materials[key] = invalid;
    await assert.rejects(call('publish'), { status: 400 });
  }
  assert.equal(posted.length, 0);
});

test('pool expiry blocks new publications without losing previously issued links', async () => {
  const { call, card, posted, reply } = await fixture();
  card.artPool.endAt = card.spec.createdAt;
  await assert.rejects(call('publish'), { status: 410 });
  await assert.rejects(call('lookup'), { status: 410 });
  assert.equal(posted.length, 0);
  Object.assign(reply, { state: 'active', expires: 2000000000000, id: 'a'.repeat(40) });
  assert.equal((await call('lookup')).state, 'active');
});

test('six portraits can share one bounded publish above the single-portrait limit', async () => {
  const { call, posted, materials, reply } = await fixture(6);
  Object.assign(reply, { state: 'closed', expires: 2000000000000, id: 'a'.repeat(40) });
  const print = frame(950, 1330, 140000);
  for (const art of Object.values(materials)) art.print = print;
  await call('publish');
  assert.equal(posted.length, 1);
  assert.ok(Buffer.byteLength(posted[0]) > 2 * 1024 * 1024);
  assert.ok(Buffer.byteLength(posted[0]) <= 12 * 1024 * 1024);
  assert.equal(JSON.parse(posted[0]).cards.length, 18);
});
