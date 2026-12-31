'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { Server } = require('socket.io');
const WebSocket = require('ws');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const D = require('../public/js/alert-design');
const store = require('../server/services/alert-designs');
const requirePin = require('../server/middleware/require-pin');
const router = require('../server/routes/api/alert-designs');
const auth = require('../server/services/auth-store');
const { createOverlayShow } = require('../server/services/overlay-show');
const { joinOutputRoom, emitOverlayEvent } = require('../server/routes/handlers/overlay-show');
const dir = (...parts) => path.join(isolated.env.ELITESAND_DATA_DIR, ...parts);
const bytes = value => Buffer.byteLength(JSON.stringify(value));

function largeDesign(animated = 10) {
  const frames = Array.from({ length: 500 }, (_, i) => ({ at: i * 0.6, dx: i, caption: '界'.repeat(150) }));
  const stack = Array.from({ length: 32 }, () => ({ kind: 'glow' }));
  const tracks = { x: frames.map(({ at, dx }) => ({ at, value: dx })) };
  return {
    version: 1, event: 'sub', tier: 'sub', variant: 0, duration: 300,
    layers: Array.from({ length: 512 }, (_, i) => ({
      type: 'text', text: '{name}', ...(i < animated && { frames }), ...(i === 0 && { stack, tracks }),
    })),
    cues: Array.from({ length: 512 }, (_, i) => ({ at: i / 2 })),
    code: { enabled: true, draw: 'return []' },
  };
}

function verifyLarge(d) {
  assert.equal(d.duration, 300);
  assert.equal(d.layers.length, 512);
  assert.equal(d.layers[0].stack.length, 32);
  assert.equal(d.layers[0].frames.length, 500);
  assert.equal(d.layers[0].tracks.x[499].value, 499);
  assert.equal(d.cues.length, 512);
  assert.equal(d.code.draw, 'return []');
}

test('large template save uses its own authenticated JSON allowance and survives restart and export', async t => {
  const app = express();
  const route = '/api/alert-designs';
  app.post(route, requirePin, router.parseDesign);
  app.use(express.json({ limit: '2mb' }));
  app.use(route, router);
  app.use((err, req, res, next) => res.sendStatus(err.status || 500));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const endpoint = 'http://127.0.0.1:' + server.address().port + route;
  const headers = { 'X-Pin': '1234', 'Content-Type': 'application/json' };
  assert.equal(auth.setPin(headers['X-Pin']).ok, true);
  const post = (body, path = '', pin = headers['X-Pin']) =>
    fetch(endpoint + path, { method: 'POST', headers: { ...headers, 'X-Pin': pin }, body });
  assert.equal((await post('{', '', '')).status, 401);
  assert.equal((await (await fetch(endpoint, { headers })).json()).studio, true);
  const body = JSON.stringify({ name: '大型模板', apply: true, design: D.normalize(largeDesign()) });
  assert.ok(Buffer.byteLength(body) > 2 * 1024 * 1024 && Buffer.byteLength(body) < store.MAX_JSON);
  assert.equal((await post(body, '/activate')).status, 413);
  const oversized = await post(JSON.stringify({ name: 'X'.repeat(store.MAX_JSON + 1024) }));
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).code, 'LIMIT_EXCEEDED');
  const saved = await post(body);
  assert.equal(saved.status, 200);
  const { item } = await saved.json();
  const fresh = store.createStore(dir('alert-designs'));
  verifyLarge(fresh.resolveDesign('sub'));
  const restored = store.createStore(dir('restored')).importPackage(await fresh.exportPackage(item.id));
  verifyLarge(restored.item.design);
  assert.equal(restored.item.design.code.enabled, false);
  assert.deepEqual(restored.active, {});
});

test('trial reaches the OBS Socket.IO room and the next real alert retains its five-minute snapshot', { timeout: 15000 }, async t => {
  const db = store.createStore(dir('playback'));
  const { item } = db.save({ name: '長演出', design: largeDesign(), apply: true });
  const io = new Server({ maxHttpBufferSize: 8 * 1024 * 1024 });
  const server = require('node:http').createServer();
  io.attach(server);
  io.on('connection', socket => {
    socket.clientType = 'audience-overlay';
    joinOutputRoom(socket);
  });
  server.listen(0, '127.0.0.1');
  t.after(() => io.close());
  await once(server, 'listening');
  const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/socket.io/?EIO=4&transport=websocket');
  t.after(() => ws.terminate());
  const receive = async () => (await once(ws, 'message'))[0].toString();
  assert.match(await receive(), /^0/);
  ws.send('40');
  assert.match(await receive(), /^40/);
  const played = [], scheduled = [];
  const shows = createOverlayShow({
    designs: db,
    store: { load: () => ({ output: 'standalone', alerts: { subEnabled: true } }) },
    emit(event, data, output) {
      if (event === 'overlay-show:play') played.push(data.payload.design);
      emitOverlayEvent(io, event, data, output);
    },
    timers: { setTimeout(fn, ms) { scheduled.push({ fn, ms }); }, clearTimeout() {} },
  });
  const next = receive();
  shows.test('alert', { designId: item.id });
  const frame = await next;
  assert.match(frame, /^42/);
  const [event, message] = JSON.parse(frame.slice(2));
  assert.equal(event, 'overlay-show:play');
  assert.equal(message.durationMs, 300000);
  verifyLarge(message.payload.design);
  assert.ok(scheduled[0].ms >= message.durationMs);
  shows.handleSupport({ type: 'sub', eventId: 'queued' });
  db.remove(item.id);
  scheduled[0].fn();
  assert.equal(played.length, 2);
  assert.strictEqual(played[1], played[0]);
  assert.ok(Object.isFrozen(played[1].layers[0].frames));
});

test('item and aggregate limits include normalized defaults and never overwrite a full library', () => {
  const root = dir('quota');
  const db = store.createStore(root);
  const oversize = largeDesign(14);
  assert.ok(bytes(oversize) < store.MAX_JSON);
  assert.throws(() => db.save({ name: '超量', design: oversize }), { code: 'LIMIT_EXCEEDED' });
  const source = { name: '大', design: largeDesign() };
  const { item } = db.save({ ...source, apply: true });
  const capacity = Math.floor((store.MAX_LIBRARY - 1024) / bytes(item));
  for (let i = 1; i < capacity; ++i) db.save(source);
  assert.throws(() => db.save(source), { code: 'LIMIT_EXCEEDED' });
  const fresh = store.createStore(root);
  assert.equal(fresh.list().items.length, capacity);
  assert.equal(fresh.list().active.sub, item.id);
  assert.ok(fs.statSync(path.join(root, 'designs.json')).size <= store.MAX_LIBRARY);
  assert.equal(fresh.save({ ...source, name: '改', id: item.id }).items.length, capacity);
});

test('backup carries more than 64 distinct images and the extra audio tracks', async () => {
  const db = store.createStore(dir('media'));
  const layers = Array.from({ length: 65 }, (_, i) => {
    const gif = Buffer.from('47494638396101000100800000000000ffffff2c00000000010001000002024401003b', 'hex');
    gif[13] = i;
    return { type: 'image', asset: db.upload(gif).asset };
  });
  const wav = Buffer.from('524946462600000057415645666d74201000000001000100401f0000401f00000100080064617461020000008080', 'hex');
  const { asset } = db.upload(wav);
  const design = { version: 1, event: 'sub', tier: 'sub', variant: 0, layers, audio: [{ asset, delay: 2 }] };
  const { item } = db.save({ name: '素材', design });
  const copy = store.createStore(dir('media-copy')).importPackage(await db.exportPackage(item.id));
  assert.equal(copy.media.length, layers.length + 1);
  assert.ok(copy.media.every(file => file.used));
  assert.equal(copy.item.design.audio[0].asset, asset);
});
