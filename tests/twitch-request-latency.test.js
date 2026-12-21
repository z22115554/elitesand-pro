'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const path = require('node:path');
const os = require('node:os');
const { setImmediate: turn } = require('node:timers/promises');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'twitch-request-latency-'));
for (const name of ['DATA', 'DOWNLOADS', 'LOGS']) process.env['ELITESAND_' + name + '_DIR'] = path.join(root, name);
const Audio = require('../server/services/audio-processor');
const { TwitchService } = require('../server/services/twitch-service');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

function gate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}
function stalled(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}
const id = n => 'v' + String(n).padStart(10, '0');
const url = n => 'https://youtu.be/' + id(n);
const song = n => ({ id: id(n), title: 'Song ' + n, channel: 'Singer', channel_id: 'UC_example',
  categories: ['Music'], duration: 180 });

function setup(t) {
  const store = { load: () => null, save: () => true };
  const panel = [], replies = [];
  const service = new TwitchService({
    config: {}, pendingStore: store, historyStore: store, sessionStore: store, refundStore: store,
    authStore: { load: () => ({ userId: 'broadcaster' }) },
    onSongRequest: row => { panel.push(row); return true; },
  });
  service.sendConfiguredReply = async (event, key) => { replies.push([event.chatter_user_id, key]); };
  t.after(() => service.stop());
  Audio._clearYouTubeSearchCacheForTest();
  let sequence = 0;
  function chat(n, input = 'Song ' + n) {
    const message_id = 'msg-' + (++sequence);
    return service.handleWebSocketMessage(JSON.stringify({
      metadata: { message_type: 'notification', message_id },
      payload: { subscription: { type: 'channel.chat.message' },
        event: { message_id, chatter_user_id: String(n), message: { text: '!點歌 ' + input } } },
    }));
  }
  return { service, panel, replies, chat };
}

test('broadcaster downloads use both slots first and all 12 queued viewer requests still complete cleanly', { timeout: 5000 }, async t => {
  const f = setup(t), gate1 = gate(), receiving = gate();
  // Real loopback HTTP and file writes, with a deterministic pause halfway.
  // No live chat credentials, external network or yt-dlp installation needed.
  const chunk = Buffer.alloc(512 * 1024, 42);
  const server = http.createServer(async (_req, res) => {
    res.write(chunk);
    await gate1.promise;
    res.end(chunk);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  f.service.subscriptionState = 'ready';
  f.service.notifyStatusChange();
  let active = 0, peak = 0, downloads = 0;
  const count = () => { peak = Math.max(peak, ++active); };
  t.mock.method(Audio, '_processYouTube', async () => {
    count();
    const dest = path.join(root, 'download-' + (++downloads));
    const response = await new Promise((resolve, reject) => {
      http.get('http://127.0.0.1:' + server.address().port, resolve).on('error', reject);
    });
    response.once('data', () => { if (downloads >= 2) receiving.release(); });
    await pipeline(response, fs.createWriteStream(dest));
    active--;
    return fs.statSync(dest).size;
  });
  t.mock.method(Audio, '_runYoutubeSearchStream', async (query, _limit, _signal, emit) => {
    count(); await turn(); active--;
    const row = song(Number(query.split(' ')[1]));
    emit(row); return [row];
  });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  t.mock.method(Audio, 'getVideoInfo', async (link, _signal, options) => {
    assert.equal(options.allowNightly, false);
    assert.equal(options.sessionCookieArgs, undefined);
    count(); await turn(); active--;
    return song(Number(Audio.extractVideoId(link).slice(1)));
  });
  const imports = [800, 801, 802].map(n => Audio.processYouTube(url(n), { isBatch: true, priority: 'batch' }));
  let viewers;
  try {
    await receiving.promise;
    assert.equal(downloads, 2, 'broadcaster downloads use both slots even while Twitch requests are enabled');
    viewers = Promise.all(Array.from({ length: 12 }, (_, i) => i % 2 ? f.chat(i) : f.chat(i, url(i))));
    await turn();
    assert.equal(f.panel.length, 0, 'viewer lookups wait behind active broadcaster downloads');
  } finally {
    gate1.release();
    assert.deepEqual(await Promise.all(imports), [1048576, 1048576, 1048576]);
  }
  await viewers;
  assert.equal(downloads, 3);
  assert.equal(peak, 2);
  assert.equal(f.panel.length, 12);
  assert.equal(new Set(f.panel.map(r => r.videoId)).size, 12);
  assert.equal(f.replies.filter(([, key]) => key === 'received').length, 12);
  assert.equal(f.service.requestLookups.size, 0);
});

test('already running downloads finish intact and queued broadcaster imports run before viewer requests', async t => {
  const f = setup(t), first = gate(), second = gate(), order = [];
  const tasks = [first, second].map(g => Audio._runQueuedForTest(() => g.promise));
  tasks.push(Audio._runQueuedForTest(() => order.push('batch'), 'batch'));
  t.mock.method(Audio, 'getVideoInfo', async () => { order.push('request'); return song(20); });
  const sent = f.chat(20, url(20));
  await turn();
  assert.deepEqual(order, []);
  first.release();
  try { await sent; }
  finally { second.release(); await Promise.all(tasks); }
  assert.deepEqual(order, ['batch', 'request']);
});

test('a batch of 14 viewers gets 12 bounded lookups and two distinct busy replies, then all errors are delivered', async t => {
  const f = setup(t), block = gate();
  t.mock.method(f.service, 'lookupSongRequestName', async () => { await block.promise; return null; });
  const sends = Array.from({ length: 14 }, (_, i) => f.chat(i));
  await turn();
  assert.equal(f.service.requestLookups.size, 12);
  assert.deepEqual(f.replies, [['12', 'songNameSearchBusy'], ['13', 'songNameSearchBusy']]);
  block.release(); await Promise.all(sends);
  assert.equal(f.replies.filter(([, k]) => k === 'songNameNotFound').length, 12);
  assert.equal(new Set(f.replies.map(([user]) => user)).size, 14);
  assert.equal(f.service.requestLookups.size, 0);
});

test('Music placeholder first, general result second, stalled enrichment still resolves once', { timeout: 2000 }, async t => {
  const f = setup(t), ready = gate();
  let stopped, inspected = 0;
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, emit) => {
    emit([{ id: id(30), title: 'Song 30' }]); return [id(30)];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, signal) => {
    stopped = signal; ready.release(); return stalled(signal);
  });
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, emit) => {
    await ready.promise; emit(song(30)); return [];
  });
  t.mock.method(Audio, 'getVideoInfo', async () => { inspected++; return song(30); });
  await f.chat(30);
  assert.equal(stopped.aborted, true);
  assert.equal(inspected, 1, 'flat data still requires inspection');
  assert.equal(f.panel[0].videoId, id(30));
});

test('exact general title stops stalled Music after grace, skips unsuitable rows and cancels the child', { timeout: 2000 }, async t => {
  const f = setup(t);
  let other;
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, signal) => { other = signal; return stalled(signal); });
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, emit) => {
    emit({ ...song(31), id: id(32), live_status: 'is_live' });
    emit(song(31)); return [];
  });
  t.mock.method(Audio, 'getVideoInfo', async () => song(31));
  await f.chat(31);
  assert.equal(other.aborted, true);
  assert.equal(f.panel[0].videoId, id(31));
});

test('complete Music metadata avoids repeat extraction but still enforces duration and channel rules', async t => {
  const f = setup(t);
  t.mock.method(Audio, '_runYoutubeSearchStream', (_q, _n, signal) => stalled(signal));
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [id(40)]);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _s, emit) => { emit(song(40)); return []; });
  const inspect = t.mock.method(Audio, 'getVideoInfo', async () => assert.fail('unnecessary extraction'));
  f.service.setRequestSettings({ ...f.service.requestSettings, maxDurationMinutes: 1 });
  await f.chat(40);
  f.service.setRequestSettings({ ...f.service.requestSettings, maxDurationMinutes: 0,
    blacklist: [{ id: 'block', moderatorExempt: false, type: 'channel', enabled: true, value: 'UC_example' }] });
  await f.chat(41, url(40));
  assert.deepEqual(f.replies, [['40', 'durationExceeded'], ['41', 'blockedRequest']]);
  assert.equal(inspect.mock.callCount(), 0);
  assert.equal(f.panel.length, 0);
});

test('progress at 300 ms never blocks admission or a second lookup, even with slow chat delivery', async t => {
  const f = setup(t), hold = gate(), chat = gate();
  f.service.setReplySettings({ replies: { requestProcessing: { enabled: true } } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(f.service, 'lookupSongRequestName', async name => ({ videoId: id(Number(name.split(' ')[1])) }));
  t.mock.method(f.service, 'fetchYouTubeMetadata', async () => { await hold.promise; return song(50); });
  const replies = [];
  f.service.sendConfiguredReply = async (_event, key) => { replies.push(key); await chat.promise; };
  const task = f.chat(50);
  await turn(); t.mock.timers.tick(299); assert.deepEqual(replies, []);
  t.mock.timers.tick(1); assert.deepEqual(replies, ['requestProcessing']);
  hold.release(); await turn();
  assert.equal(f.service.requestLookups.size, 0);
  const second = f.chat(51);
  await turn();
  assert.equal(f.panel.length, 2);
  t.mock.timers.tick(500);
  assert.deepEqual(replies, ['requestProcessing', 'received', 'received']);
  chat.release(); await Promise.all([task, second]);
});

test('parallel requests recheck duplicate and per-session limits at admission', async t => {
  const f = setup(t), hold = gate();
  t.mock.method(f.service, 'fetchYouTubeMetadata', async () => { await hold.promise; return song(60); });
  const tasks = [f.chat(60, url(60)), f.chat(61, url(60))];
  await turn(); hold.release(); await Promise.all(tasks);
  assert.equal(f.panel.length, 1);
  assert.equal(f.replies.at(-1)[1], 'duplicatePending');
  f.service.setRequestSettings({ ...f.service.requestSettings, sessionRequestLimit: 2 });
  await Promise.all([f.chat(62, url(62)), f.chat(63, url(63))]);
  assert.equal(f.panel.length, 2);
  assert.equal(f.replies.at(-1)[1], 'sessionLimit');
});

test('abort queued viewer work at the total deadline without starting a stale process', async t => {
  const f = setup(t), hold = gate();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tasks = [1, 2].map(() => Audio._runQueuedForTest(() => hold.promise));
  const search = t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  const pending = f.chat(70);
  await turn(); t.mock.timers.tick(25000);
  await pending; hold.release(); await Promise.all(tasks); await turn();
  assert.equal(search.mock.callCount(), 0);
  assert.equal(f.replies.at(-1)[1], 'songNameSearchFailed');
  assert.equal(f.service.requestLookups.size, 0);
});

test('stopping the service aborts active lookups and prevents late admission and progress', async t => {
  const f = setup(t);
  let running;
  t.mock.method(Audio, 'getVideoInfo', async (_url, signal) => { running = signal; return stalled(signal); });
  const pending = f.chat(71, url(71));
  await turn(); f.service.stop(); await pending;
  assert.equal(running.aborted, true);
  assert.deepEqual(f.replies, []);
  assert.equal(f.panel.length, 0);
});

test('a timed-out points lookup refunds once without accepting the request or starting an account retry', async t => {
  const f = setup(t), refunds = [];
  f.service.rewardSettings = { enabled: true, paused: false, rewardId: 'reward', cost: 500 };
  f.service.updateRewardRedemptionStatus = async (redemption, status) => refunds.push([redemption.id, status]);
  const expiry = new AbortController();
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 6000);
    return expiry.signal;
  });
  const get = t.mock.method(Audio, 'getVideoInfo', async (_url, signal) => stalled(signal));
  const reward = { id: 'redeem', user_id: 'viewer', user_input: url(72), reward: { id: 'reward' } };
  const task = f.service.handleRewardRedemption(reward);
  await turn(); expiry.abort(); await task;
  await f.service.handleRewardRedemption(reward);
  assert.deepEqual(refunds, [['redeem', 'CANCELED']]);
  assert.equal(get.mock.callCount(), 1);
  assert.deepEqual(f.replies, [['viewer', 'rewardRefunded']]);
  assert.equal(f.panel.length, 0);
});

test('waiting behind an existing download does not spend the 8s active search deadline', async t => {
  const f = setup(t), hold = gate();
  f.service.setReplySettings({ replies: { requestProcessing: { enabled: true } } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tasks = [1, 2].map(() => Audio._runQueuedForTest(() => hold.promise));
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [song(73)]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  t.mock.method(Audio, 'getVideoInfo', async () => song(73));
  const pending = f.chat(73);
  await turn(); t.mock.timers.tick(9000); await turn();
  assert.deepEqual(f.replies, [['73', 'requestProcessing']]);
  hold.release(); await Promise.all([...tasks, pending]);
  assert.equal(f.panel.length, 1);
  assert.equal(f.replies.at(-1)[1], 'received');
});

test('a progress reply delayed by token refresh is dropped after the final result', async t => {
  const f = setup(t), token = gate(), info = gate(), messages = [];
  f.service.setReplySettings({ replies: { requestProcessing: { enabled: true } } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  delete f.service.sendConfiguredReply;
  let attempts = 0;
  f.service.ensureToken = async () => { if (!attempts++) await token.promise; return true; };
  f.service.helix = async (_path, { body }) => {
    messages.push(body.message);
    return { ok: true, json: async () => ({ data: [{ is_sent: true }] }) };
  };
  t.mock.method(Audio, 'getVideoInfo', async () => { await info.promise; return song(74); });
  const task = f.chat(74, url(74));
  await turn(); t.mock.timers.tick(300); await turn();
  assert.equal(attempts, 1);
  info.release(); await task;
  token.release(); await turn();
  assert.equal(messages.length, 1);
  assert.match(messages[0], /已收到你的點歌/);
});

test('four simultaneous title requests complete even if every Helix reply is stalled', async t => {
  const f = setup(t), hold = gate(), panelReady = gate();
  const sends = [];
  f.service.sendConfiguredReply = async (event, key) => {
    if (key !== 'received') return;
    sends.push(event.chatter_user_id);
    if (sends.length === 4) panelReady.release();
    await hold.promise;
  };
  t.mock.method(Audio, '_runYoutubeSearchStream', async query => [song(Number(query.split(' ')[1]))]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  t.mock.method(Audio, 'getVideoInfo', async link => song(Number(Audio.extractVideoId(link).slice(1))));
  const tasks = [81, 82, 83, 84].map(n => f.chat(n));
  const deadline = setTimeout(() => panelReady.release(), 2000);
  try {
    await panelReady.promise;
    assert.deepEqual(sends.sort(), ['81', '82', '83', '84']);
    assert.equal(f.panel.length, 4);
    assert.equal(f.service.requestLookups.size, 0);
  } finally { clearTimeout(deadline); hold.release(); await Promise.all(tasks); }
});

test('when required metadata is missing, neither duration limits nor channel blocks can be bypassed', async t => {
  const f = setup(t);
  t.mock.method(Audio, 'getVideoInfo', async () => ({ title: 'oEmbed title', duration: 0 }));
  f.service.setRequestSettings({ ...f.service.requestSettings, maxDurationMinutes: 5 });
  await f.chat(90, url(90));
  f.service.setRequestSettings({ ...f.service.requestSettings, maxDurationMinutes: 0,
    blacklist: [{ id: 'block', enabled: true, moderatorExempt: false, type: 'channel', value: 'UC_unverified' }] });
  await f.chat(91, url(91));
  assert.deepEqual(f.replies, [['90', 'importFailure'], ['91', 'importFailure']]);
  assert.equal(f.panel.length, 0);
});

test('progress reply is disabled by default and only sent when enabled on slow lookups', async t => {
  const f = setup(t), info = gate();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(Audio, 'getVideoInfo', async () => { await info.promise; return song(92); });
  const task = f.chat(92, url(92));
  await turn(); t.mock.timers.tick(500);
  assert.deepEqual(f.replies, []);
  info.release(); await task;
  f.service.setReplySettings({ enabled: true, replies: { requestProcessing: { enabled: true } } });
  await f.chat(93, url(93));
  t.mock.timers.tick(1000);
  assert.deepEqual(f.replies, [['92', 'received'], ['93', 'received']]);
});
