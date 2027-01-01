'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/auto-sync.js'), 'utf8');

function fixture(post, { locale = 'zh-TW', ensure = true } = {}) {
  const subscribers = new Set(), requests = [], toasts = [], logs = [];
  const connectionListeners = new Set();
  let unsubscribes = 0, stops = 0, posts = 0, connected = true;
  const track = { id: 'song', title: 'Fixture' };
  const nodes = { 'offset-auto': { addEventListener() {} }, 'offset-auto-undo': { addEventListener() {} } };
  const i18n = require('../public/js/i18n');
  i18n.setLocale(locale, { persist: false, updateQuery: false });
  const AppShared = { state: { playlist: [track], currentTrackIndex: 0 }, showToast: (text, type) => toasts.push([text, type]) };
  const window = {
    AppShared, I18n: i18n, addEventListener() {},
    AiSeparation: {
      ensureReady: async () => typeof ensure === 'function' ? ensure() : ensure,
      subscribe(fn, options) {
        assert.equal(options.replay, false);
        subscribers.add(fn);
        return () => { unsubscribes++; subscribers.delete(fn); };
      },
      cancel() { stops++; },
    },
  };
  vm.runInNewContext(src, {
    window, AppShared, document: { getElementById: id => nodes[id], addEventListener() {} },
    console: { warn: text => logs.push(text) },
    PinAuth: { fetchWithPin(url, options) {
      assert.equal(url, '/api/library/song/separate');
      assert.equal(options.method, 'POST');
      return post(++posts);
    } },
    SocketClient: {
      connected: () => connected,
      on(type, callback) { if (type === 'connection-change') connectionListeners.add(callback); },
      off(type, callback) { if (type === 'connection-change') connectionListeners.delete(callback); },
      sendWithCallback(event, data, callback) {
        requests.push([event, data.trackId]);
        callback(requests.length % 2 ? { ok: false, code: 'NEEDS_SEPARATION' } : { ok: true, applied: true, offsetMs: 100 });
      },
    },
  });
  return { start: window.AutoSync.syncTrack, subscribers, logs, requests, toasts, button: nodes['offset-auto'],
    connectionListeners, connect: value => { connected = value; [...connectionListeners].forEach(fn => fn(value)); },
    unsubscribes: () => unsubscribes, posts: () => posts, stops: () => stops,
    emit: (stage, id = 'song') => [...subscribers].forEach(fn => fn({ stage, trackId: id, percent: 42 })),
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a missing, unparseable or incomplete HTTP reply removes its listener and never shows raw text or starts another job', async () => {
  const cases = [
    () => Promise.reject(new Error('raw fixture with /private/path')),
    () => ({ ok: true, json: () => Promise.reject(new Error('raw fixture')) }),
    () => reply(200, {}),
  ];
  for (const post of cases) {
    const f = fixture(post);
    await f.start('song');
    const label = f.button.textContent;
    f.emit('processing');
    assert.equal(f.subscribers.size, 0);
    assert.equal(f.unsubscribes(), 1);
    assert.equal(f.posts(), 1);
    assert.equal(f.stops(), 0);
    assert.equal(f.requests.length, 1);
    assert.equal(f.button.disabled, false);
    assert.equal(f.button.textContent, label);
    assert.match(f.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
    assert.doesNotMatch(f.toasts[0][0], /raw fixture|private/);
    assert.deepEqual(f.logs, ['[AutoSync] SEPARATION_START_UNCONFIRMED']);
  }
});

test('a definite server rejection keeps its specific code and is not called unconfirmed', async () => {
  const cases = [
    [reply(404, { ok: false, error: 'TRACK_NOT_FOUND' }), 'TRACK_NOT_FOUND'],
    [reply(500, { ok: false, error: 'START_FAILED' }), 'START_FAILED'],
    [reply(401, { ok: false, error: 'PIN_REQUIRED' }), 'PIN_REQUIRED'],
    [reply(500, {}), 'HTTP 500'],
  ];
  for (const [response, code] of cases) {
    const f = fixture(() => response);
    await f.start('song');
    assert.equal(f.toasts.length, 1);
    assert.equal(f.toasts[0][1], 'error');
    assert.ok(f.toasts[0][0].includes(code), f.toasts[0][0]);
    assert.doesNotMatch(f.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
    assert.equal(f.subscribers.size, 0);
    assert.equal(f.unsubscribes(), 1);
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.logs, []);
  }
});

test('queued and already-processing responses both await only the current song and continue on done', async () => {
  for (const accepted of [reply(200, { ok: true, jobId: null, queued: true }), reply(409, { ok: false, error: 'ALREADY_PROCESSING' })]) {
    const f = fixture(() => accepted);
    const work = f.start('song');
    await tick();
    f.emit('done', 'other-song');
    assert.equal(f.requests.length, 1);
    assert.equal(f.subscribers.size, 1);
    f.emit('done');
    const result = await work;
    assert.equal(result.applied, true);
    assert.equal(f.subscribers.size, 0);
    assert.equal(f.unsubscribes(), 1);
    assert.equal(f.requests.length, 2);
    assert.equal(f.posts(), 1);
    assert.equal(f.logs.length, 0);
  }
});

test('a terminal event before the HTTP error is authoritative and cleans up only once', async () => {
  for (const stage of ['done', 'cancelled']) {
    let reject;
    const pending = new Promise((_resolve, fail) => { reject = fail; });
    const f = fixture(() => pending);
    const work = f.start('song');
    await tick();
    f.emit(stage);
    reject(new Error('late transport failure'));
    const result = await work;
    assert.equal(f.unsubscribes(), 1);
    assert.equal(f.subscribers.size, 0);
    assert.equal(f.logs.length, 0);
    assert.equal(f.requests.length, stage === 'done' ? 2 : 1);
    assert.equal(result.applied === true, stage === 'done');
  }
});

test('the unconfirmed request explanation is localized, and a known missing component still has its original hint', async () => {
  const texts = new Set();
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const f = fixture(() => Promise.reject(new Error('no reply')), { locale });
    await f.start('song');
    assert.match(f.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
    texts.add(f.toasts[0][0]);
  }
  assert.equal(texts.size, 6);
  const missing = fixture(() => reply(409, { ok: false, error: 'AI_RUNTIME_NOT_READY' }));
  await missing.start('song');
  assert.doesNotMatch(missing.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
  assert.equal(missing.unsubscribes(), 1);
});

test('once separation was accepted, losing the socket stops waiting without canceling or resending the job', async () => {
  for (const accepted of [reply(200, { ok: true, jobId: 'j1' }), reply(409, { ok: false, error: 'ALREADY_PROCESSING' })]) {
    const f = fixture(() => accepted);
    let settled = false;
    const operation = f.start('song').then(result => { settled = true; return result; });
    await tick();
    assert.equal(f.button.disabled, true);
    f.connect(false);
    await tick();
    assert.equal(settled, true, 'a completion lost during disconnect must not leave the button disabled forever');
    await operation;
    assert.equal(f.button.disabled, false);
    assert.equal(f.subscribers.size, 0);
    assert.equal(f.connectionListeners.size, 0);
    assert.equal(f.unsubscribes(), 1);
    assert.equal(f.posts(), 1);
    assert.equal(f.stops(), 0);
    assert.match(f.toasts[0][0], /SEPARATION_STATUS_DISCONNECTED/);
    f.connect(true);
    f.emit('done');
    assert.equal(f.requests.length, 1, 'no old analysis restarted after reconnect');
  }
});

test('if separation completion arrived first, a later disconnect does not rewrite it', async () => {
  const f = fixture(() => reply(200, { ok: true, jobId: 'j1' }));
  const operation = f.start('song');
  await tick();
  f.emit('done');
  f.connect(false);
  assert.equal((await operation).applied, true);
  assert.equal(f.connectionListeners.size, 0);
  assert.equal(f.unsubscribes(), 1);
  assert.equal(f.requests.length, 2);
});

test('lost separation status says the job was not canceled in all six locales', async () => {
  const i18n = require('../public/js/i18n');
  const messages = new Set();
  for (const locale of i18n.LOCALES) {
    const f = fixture(() => reply(200, { ok: true, jobId: 'j1' }), { locale });
    const work = f.start('song');
    await tick();
    f.connect(false);
    await work;
    const expected = i18n.catalogs[locale]['autoSync.separationDisconnected'];
    assert.ok(expected && expected !== i18n.catalogs[locale]['autoSync.separationStartUnconfirmed']);
    assert.deepEqual(f.toasts, [['Fixture：' + expected + ' [SEPARATION_STATUS_DISCONNECTED]', 'info']]);
    messages.add(expected);
  }
  assert.equal(messages.size, 6);
});

test('an already-disconnected socket is detected after an accepted HTTP job', async () => {
  let enable;
  const ready = new Promise(resolve => { enable = resolve; });
  const f = fixture(() => reply(200, { ok: true, jobId: 'j1' }), { ensure: () => ready });
  let settled = false;
  const operation = f.start('song').then(result => { settled = true; return result; });
  await tick();
  assert.equal(f.connectionListeners.size, 0);
  f.connect(false);
  enable(true);
  await tick();
  assert.equal(settled, true);
  await operation;
  assert.equal(f.posts(), 1);
  assert.equal(f.stops(), 0);
  assert.equal(f.button.disabled, false);
  assert.equal(f.connectionListeners.size, 0);
});
