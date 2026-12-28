'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const socketSource = fs.readFileSync(path.join(__dirname, '../public/js/socket-client.js'), 'utf8');
const mediaSource = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');
const i18n = require('../public/js/i18n');
const flush = () => new Promise(setImmediate);

function fixture(initiallyConnected = true) {
  const pending = new Map(), sends = [], toasts = [], restarts = [], diagnostics = [];
  let now = 0, next = 0;
  const socketEvents = new EventEmitter();
  const storageChoose = {};
  const ctx = {
    isConnected: initiallyConnected,
    socket: {
      on: socketEvents.on.bind(socketEvents), off: socketEvents.off.bind(socketEvents),
      emit(event, data, ack) { sends.push({ event, data, ack }); },
    },
    emit: (...args) => diagnostics.push(args),
    console: { warn() {} },
    setTimeout(fn, delay) { pending.set(++next, { fn, at: now + delay }); return next; },
    clearTimeout(id) { pending.delete(id); },
    toast: (...args) => toasts.push(args),
    tr: text => text, tx: key => i18n.catalogs.en[key],
    storageCard: {}, storageStatus: {}, storagePath: {}, storageChoose,
    window: { ElitesandShell: {
      chooseMediaLocation: async () => '/virtual/destination',
      restartAfterMediaMigration: async () => { restarts.push(true); return true; },
    } },
  };
  const a = mediaSource.indexOf('  let storageInfo =');
  const b = mediaSource.indexOf('  async function promptLegacyMigration(');
  vm.runInNewContext(socketSource.slice(socketSource.indexOf('  function sendWithCallback('), socketSource.indexOf('  /**\n   * 註冊事件監聽'))
    + '\nconst SocketClient = { sendWithCallback };\n' + mediaSource.slice(a, b)
    + '\nfunction requestSocket(event, data) { return new Promise(r => sendWithCallback(event, data, r)); }', ctx);
  return { ctx, sends, toasts, restarts, diagnostics, socketEvents, storageChoose,
    advance(ms) {
      now += ms;
      for (const [id, item] of pending) if (item.at <= now) {
        pending.delete(id);
        item.fn();
      }
    },
    start: () => ctx.migrateStorage({ prompted: true }),
    setDisconnected() { ctx.isConnected = false; socketEvents.emit('disconnect'); },
  };
}

test('an accepted migration can finish after eight seconds and restart exactly once', async () => {
  const f = fixture();
  const result = f.start();
  await flush();
  assert.equal(f.sends.length, 1);
  f.advance(9000);
  await flush();
  assert.equal(f.storageChoose.disabled, true);
  assert.deepEqual(f.toasts, []);
  f.ctx.renderStorage({ ok: true, mediaDir: '/virtual/old' });
  assert.equal(f.storageChoose.disabled, true);
  await f.start();
  assert.equal(f.sends.length, 1);
  f.sends[0].ack({ ok: true, oldFilesRemoved: true });
  f.sends[0].ack({ ok: true, oldFilesRemoved: true });
  await result;
  f.advance(500);
  assert.deepEqual(f.restarts, [true]);
  assert.equal(f.socketEvents.listenerCount('disconnect'), 0);
});

test('disconnect after sending is uncertain and never retries or restarts; not sent stays retryable', async () => {
  const f = fixture();
  const result = f.start();
  await flush();
  f.setDisconnected();
  f.advance(8000);
  await result;
  assert.match(f.toasts.at(-1)[0], /MEDIA_MIGRATION_UNCONFIRMED/);
  assert.equal(f.storageChoose.disabled, true);
  f.ctx.renderStorage({ ok: true, mediaDir: '/virtual/old' });
  assert.equal(f.storageChoose.disabled, true);
  f.sends[0].ack({ ok: true });
  f.advance(500);
  await f.start();
  assert.equal(f.sends.length, 1);
  assert.deepEqual(f.restarts, []);
  assert.equal(f.socketEvents.listenerCount('disconnect'), 0);
  const offline = fixture(false);
  await offline.start();
  assert.deepEqual(offline.sends, []);
  assert.equal(offline.storageChoose.disabled, false);
  assert.match(offline.toasts.at(-1)[0], /was not sent/);
});

test('uncertain long timeout is not a confirmed failure, and unrelated requests retain the eight-second deadline', async () => {
  const f = fixture();
  const result = f.start();
  await flush();
  let defaultResult;
  f.ctx.sendWithCallback('other', {}, (payload, error) => { defaultResult = [payload, error.code]; });
  f.advance(8000);
  assert.deepEqual(defaultResult, [null, 'TIMEOUT']);
  assert.deepEqual(f.toasts, []);
  f.advance(30 * 60 * 1000);
  await result;
  assert.match(f.toasts.at(-1)[0], /MEDIA_MIGRATION_UNCONFIRMED/);
  assert.deepEqual(f.restarts, []);
  assert.equal(f.storageChoose.disabled, true);
});

test('explicit rejection unlocks controls without restarting', async () => {
  const f = fixture();
  const result = f.start();
  await flush();
  f.sends[0].ack({ ok: false, error: 'stop_playback_first' });
  await result;
  assert.equal(f.storageChoose.disabled, false);
  assert.deepEqual(f.restarts, []);
});

test('an in-progress local upload explains when to retry, without starting a restart', async () => {
  const f = fixture();
  const result = f.start();
  await flush();
  f.sends[0].ack({ ok: false, error: 'migration_failed', diagnostic: 'MEDIA_MIGRATION_LOCAL_AUDIO_UPLOAD' });
  await result;
  f.advance(500);
  assert.equal(f.storageChoose.disabled, false);
  assert.deepEqual(f.restarts, []);
  assert.match(f.toasts[0][0], /Wait for it to finish/);
  for (const catalog of Object.values(i18n.catalogs)) {
    assert.ok(catalog['library.storage.localAudioUploadInProgress']);
    assert.ok(catalog['library.storage.finishRestart']);
  }
});
