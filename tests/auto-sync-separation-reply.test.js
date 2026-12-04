'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/auto-sync.js'), 'utf8');

function fixture(post, { locale = 'zh-TW', ensure = true } = {}) {
  const subscribers = new Set(), requests = [], toasts = [], logs = [];
  let unsubscribes = 0, stops = 0, posts = 0;
  const track = { id: 'song', title: 'Fixture' };
  const nodes = { 'offset-auto': { addEventListener() {} }, 'offset-auto-undo': { addEventListener() {} } };
  const i18n = require('../public/js/i18n');
  i18n.setLocale(locale, { persist: false, updateQuery: false });
  const AppShared = { state: { playlist: [track], currentTrackIndex: 0 }, showToast: (text, type) => toasts.push([text, type]) };
  const window = {
    AppShared, I18n: i18n, addEventListener() {},
    AiSeparation: {
      ensureReady: async () => ensure,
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
    SocketClient: { on() {},
      sendWithCallback(event, data, callback) {
        requests.push([event, data.trackId]);
        callback(requests.length % 2 ? { ok: false, code: 'NEEDS_SEPARATION' } : { ok: true, applied: true, offsetMs: 100 });
      },
    },
  });
  return { start: window.AutoSync.syncTrack, subscribers, logs, requests, toasts, button: nodes['offset-auto'],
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
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    const f = fixture(() => Promise.reject(new Error('no reply')), { locale });
    await f.start('song');
    assert.match(f.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
    texts.add(f.toasts[0][0]);
  }
  assert.equal(texts.size, 5);
  const missing = fixture(() => reply(409, { ok: false, error: 'AI_RUNTIME_NOT_READY' }));
  await missing.start('song');
  assert.doesNotMatch(missing.toasts[0][0], /SEPARATION_START_UNCONFIRMED/);
  assert.equal(missing.unsubscribes(), 1);
});
