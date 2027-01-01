'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createYouTubeAudience, parseYouTubeMessage } = require('../server/services/audience-youtube');

const startTime = Date.parse('2026-12-09T10:15:00Z');
const credentials = { videoId: 'dEmO_123-45', apiKey: 'fake_youtube_key_1234' };
const message = (id, type, detail, offset = 1000) => ({
  id, authorDetails: { displayName: ' Mi\nka ', channelId: 'private-id', profileImageUrl: 'private-image' },
  snippet: { type, publishedAt: new Date(startTime + offset).toISOString(), ...detail },
});
const superChat = (id, offset) => message(id, 'superChatEvent',
  { superChatDetails: { amountMicros: '1250000', currency: 'USD', amountDisplayString: '$1.25', userComment: 'Hi' } }, offset);
const video = (id = credentials.videoId, privacyStatus = 'public') => ({
  items: [{ id, status: { privacyStatus }, liveStreamingDetails: { activeLiveChatId: 'chat+a=' } }],
});
const page = (nextPageToken, items = [], pollingIntervalMillis = 5000) => ({ items, nextPageToken, pollingIntervalMillis });
const reply = (body, status = 200, headers = {}) => ({
  ok: status >= 200 && status < 300, status, headers: { get: name => headers[name.toLowerCase()] },
  json: async () => body,
});
const failure = (status, reason, wait) => reply({ error: { message: credentials.apiKey, errors: [{ reason }] } },
  status, { 'retry-after': wait });
const flush = () => new Promise(resolve => setImmediate(resolve));

function client(queue) {
  const requests = [], events = [], changes = [], jobs = new Map();
  let time = startTime, sequence = 0;
  const timers = {
    setTimeout(fn, delay) { jobs.set(++sequence, { at: time + delay, fn }); return sequence; },
    clearTimeout(id) { jobs.delete(id); },
  };
  const yt = createYouTubeAudience({
    timers, now: () => time,
    fetch(url, options) {
      requests.push({ url: new URL(url), options });
      const next = queue.shift();
      return typeof next === 'function' ? next() : next;
    },
    onEvent: e => events.push(e), onStatus: s => changes.push(s),
  });
  async function tick(ms) {
    const until = time + ms;
    await flush();
    for (;;) {
      const next = [...jobs].sort(([, a], [, b]) => a.at - b.at)[0];
      if (!next || next[1].at > until) break;
      jobs.delete(next[0]);
      time = next[1].at;
      next[1].fn();
      await flush();
    }
    time = until;
  }
  return { yt, tick, requests, events, changes, jobs };
}

test('YouTube support is projected once per purchase without profile or channel identifiers', () => {
  const chat = parseYouTubeMessage(superChat('super'));
  assert.deepEqual(chat, { type: 'superchat', source: 'youtube', eventId: 'super', key: 'superChatEvent',
    title: '$1.25', amount: 1.25, currency: 'USD', count: 1, months: 0, name: 'Mi ka', anonymous: false,
    message: 'Hi', at: startTime + 1000 });
  const sticker = parseYouTubeMessage(message('sticker', 'superStickerEvent', {
    superStickerDetails: { amountMicros: '125000000', currency: 'JPY', superStickerMetadata: { altText: 'Bravo' } },
  }));
  assert.equal(sticker.type, 'superchat');
  assert.equal(sticker.title, 'Bravo');
  assert.equal(sticker.amount, 125);
  const join = parseYouTubeMessage(message('new', 'newSponsorEvent',
    { newSponsorDetails: { memberLevelName: 'Star', isUpgrade: true } }));
  assert.equal(join.type, 'membership');
  assert.equal(join.title, 'Star');
  const milestone = parseYouTubeMessage(message('six', 'memberMilestoneChatEvent',
    { memberMilestoneChatDetails: { memberMonth: 6, memberLevelName: 'Level 2', userComment: 'Here!' } }));
  assert.equal(milestone.type, 'membership');
  assert.equal(milestone.months, 6);
  assert.equal(milestone.message, 'Here!');
  const gift = parseYouTubeMessage(message('batch', 'membershipGiftingEvent', {
    membershipGiftingDetails: { giftMembershipsCount: 5, giftMembershipsLevelName: 'Star' },
  }));
  assert.equal(gift.type, 'gift');
  assert.equal(gift.count, 5);
  assert.equal(gift.title, 'Star');
  for (const type of ['giftMembershipReceivedEvent', 'textMessageEvent', 'tombstone', 'messageDeletedEvent']) {
    assert.equal(parseYouTubeMessage(message('skip', type)), null);
  }
  const missing = parseYouTubeMessage({ ...superChat('anonymous'), authorDetails: undefined });
  assert.equal(missing.name, '');
  assert.equal(missing.anonymous, true);
  for (const item of [null, {}, { ...superChat('a'), id: '' },
    message('a', 'memberMilestoneChatEvent', { memberMilestoneChatDetails: { memberMonth: -1 } }),
    message('b', 'membershipGiftingEvent', { membershipGiftingDetails: { giftMembershipsCount: '20' } }),
    ...[0, '1000.2', '10e3', '-1', '9007199254740992', [1000]].map(amountMicros =>
      message('c', 'superChatEvent', { superChatDetails: { amountMicros, currency: 'USD' } }))]) {
    assert.equal(parseYouTubeMessage(item), null);
  }
});

test('a public stream primes history, follows cursors and waits for the requested interval', async () => {
  const old = superChat('old', 10), fresh = superChat('fresh', 500);
  const { yt, requests, changes, events, tick, jobs } = client([
    reply(video()), reply(page('cursor+1=', [old], 12000)),
    reply(page('cursor+2=', [old, fresh, fresh, superChat('prior', -1)])),
    reply({ offlineAt: new Date(startTime + 17000).toISOString(), items: [fresh] }),
  ]);
  assert.equal(yt.start(credentials).state, 'connecting');
  await flush();
  assert.deepEqual(yt.status(), { state: 'live', videoId: credentials.videoId, nextAt: startTime + 12000, code: '' });
  yt.start(credentials);
  await tick(11999);
  assert.equal(requests.length, 2);
  assert.deepEqual(events, []);
  await tick(1);
  assert.deepEqual(events.map(e => e.eventId), ['fresh']);
  await tick(5000);
  assert.equal(yt.status().state, 'ended');
  assert.equal(jobs.size, 0);
  assert.equal(requests[0].url.searchParams.get('id'), credentials.videoId);
  assert.equal(requests[0].url.pathname, '/youtube/v3/videos');
  assert.equal(requests[1].url.pathname, '/youtube/v3/liveChat/messages');
  assert.equal(requests[1].url.searchParams.get('liveChatId'), 'chat+a=');
  assert.equal(requests[1].url.searchParams.has('pageToken'), false);
  assert.equal(requests[2].url.searchParams.get('pageToken'), 'cursor+1=');
  assert.equal(requests[3].url.searchParams.get('pageToken'), 'cursor+2=');
  for (const { url, options } of requests) {
    assert.equal(url.origin, 'https://youtube.googleapis.com');
    assert(!url.href.includes(credentials.apiKey));
    assert.equal(options.headers['X-Goog-Api-Key'], credentials.apiKey);
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
  }
  assert(!JSON.stringify({ changes, events, status: yt.status() }).includes(credentials.apiKey));
  assert.equal(yt.stop().videoId, '');
});

test('bad input, private streams, authentication, quota and chat settings fail closed without retry', async () => {
  const invalid = client([]);
  for (const value of [null, {}, { ...credentials, videoId: 'http://example.test' },
    { ...credentials, videoId: '1' }, { ...credentials, apiKey: 'fake\r\ninjection' }]) {
    assert.throws(() => invalid.yt.start(value), { code: 'INVALID_YOUTUBE', status: 400 });
  }
  assert.equal(invalid.requests.length, 0);
  const noChat = video();
  noChat.items[0].liveStreamingDetails = { actualStartTime: new Date(startTime).toISOString() };
  for (const [responses, code] of [
    [[reply({ items: [] })], 'notFound'],
    [[reply(video(credentials.videoId, 'private'))], 'auth'],
    [[reply(video(credentials.videoId, 'unlisted'))], 'auth'],
    [[reply(noChat)], 'disabled'],
    [[failure(401, 'authError')], 'auth'],
    [[failure(400, 'keyInvalid')], 'auth'],
    [[failure(403, 'quotaExceeded')], 'quota'],
    [[reply(video()), failure(403, 'liveChatEnded')], 'offline'],
    [[reply(video()), failure(403, 'liveChatDisabled')], 'disabled'],
    [[reply(video()), failure(404, 'liveChatNotFound')], 'notFound'],
    [[reply(video()), reply({ items: [] })], 'invalid'],
  ]) {
    const expected = responses.length;
    const { yt, tick, changes, requests, jobs } = client(responses);
    yt.start(credentials);
    await tick(600000);
    assert.equal(requests.length, expected);
    assert.equal(yt.status().code, code);
    assert.equal(jobs.size, 0);
    assert(!JSON.stringify(changes).includes(credentials.apiKey));
  }
});

test('transient failures honor Retry-After, maintain one cursor and do not dispatch a second copy', async () => {
  const item = superChat('only-once');
  const { yt, requests, events, tick } = client([reply(video()), reply(page('a')),
    reply(page('b', [item], 7000)), failure(429, 'rateLimitExceeded', '17'), failure(503, 'serviceUnavailable'),
    reply(page('c', [item, superChat('later', 2000)]))]);
  yt.start(credentials);
  await tick(12000);
  assert.equal(yt.status().state, 'retrying');
  assert.equal(yt.status().code, 'limited');
  assert.equal(yt.status().nextAt, startTime + 29000);
  await tick(16999);
  assert.equal(requests.length, 4);
  await tick(1);
  assert.equal(yt.status().code, 'network');
  assert.equal(yt.status().nextAt, startTime + 39000);
  await tick(10000);
  assert.equal(yt.status().state, 'live');
  for (const r of requests.slice(3)) assert.equal(r.url.searchParams.get('pageToken'), 'b');
  assert.deepEqual(events.map(e => e.eventId), ['only-once', 'later']);
  yt.stop();
});

test('expired cursors can reconnect once without replaying pre-start history or duplicate IDs', async () => {
  const item = superChat('unique');
  const { yt, requests, events, tick } = client([reply(video()), reply(page('a')), reply(page('b', [item])),
    failure(400, 'invalidPageToken'), reply(page('fresh', [item, superChat('old', -999), superChat('new', 8000)])),
    failure(400, 'invalidPageToken')]);
  yt.start(credentials);
  await tick(15000);
  assert.equal(requests[4].url.searchParams.has('pageToken'), false);
  assert.deepEqual(events.map(e => e.eventId), ['unique', 'new']);
  await tick(30000);
  assert.equal(requests.length, 6);
  assert.equal(yt.status().state, 'error');
  assert.equal(yt.status().code, 'invalid');
});

test('stopping and replacing a pending connection aborts the request and ignores late results', async () => {
  let finishOld, finishNew;
  const next = { ...credentials, videoId: '_X123456789' };
  const { yt, requests, events, changes, tick, jobs } = client([
    () => new Promise(resolve => { finishOld = resolve; }),
    reply(video(next.videoId)), reply(page('first')),
    () => new Promise(resolve => { finishNew = resolve; }),
  ]);
  yt.start(credentials);
  yt.start(next);
  assert(requests[0].options.signal.aborted);
  finishOld(reply(video()));
  await tick(5000);
  assert.equal(yt.status().videoId, next.videoId);
  assert.equal(requests.length, 4);
  assert.equal(yt.stop().state, 'idle');
  assert(requests[3].options.signal.aborted);
  finishNew(reply(page('late', [superChat('late')])));
  await tick(60000);
  assert.equal(requests.length, 4);
  assert.deepEqual(events, []);
  assert.equal(changes.at(-1).state, 'idle');
  assert.equal(jobs.size, 0);
});

test('a stalled response times out and repeated network or rate errors eventually stop', async () => {
  for (const [attempt, code] of [
    [() => { throw new Error(credentials.apiKey); }, 'network'],
    [() => failure(403, 'rateLimitExceeded'), 'limited'],
  ]) {
    const { yt, requests, changes, tick, jobs } = client([() => new Promise(() => {}), ...Array(12).fill(attempt)]);
    yt.start(credentials);
    await tick(15000);
    assert(requests[0].options.signal.aborted);
    assert.equal(yt.status().state, 'retrying');
    await tick(600000);
    assert.equal(requests.length, 5);
    assert.equal(jobs.size, 0);
    assert.equal(yt.status().code, code);
    assert.equal(yt.status().state, 'error');
    assert(!JSON.stringify(changes).includes(credentials.apiKey));
  }
});

test('empty pages advance the cursor and the last paid message precedes an end marker without a cursor', async () => {
  const last = { ...superChat('last', 12000), authorDetails: null };
  const { yt, events, requests, tick, jobs } = client([
    reply(video()), reply({ nextPageToken: 'blank', pollingIntervalMillis: 7000 }),
    reply(page('more')), reply({ items: [last, last, message('end', 'chatEndedEvent')] }),
  ]);
  yt.start(credentials);
  await tick(12000);
  assert.deepEqual(requests.slice(2).map(r => r.url.searchParams.get('pageToken')), ['blank', 'more']);
  assert.deepEqual(events.map(e => [e.eventId, e.anonymous, e.name]), [['last', true, '']]);
  assert.equal(yt.status().state, 'ended');
  assert.equal(jobs.size, 0);
});

test('an incomplete response retries the same page and a source switch cancels a scheduled retry', async () => {
  const next = { ...credentials, videoId: 'replacement' };
  const { yt, events, requests, tick, jobs } = client([
    reply(video()), reply(page('first', [superChat('history')])),
    { ...reply(null), async json() { throw new Error('connection closed'); } },
    reply(page('second', [superChat('history'), superChat('new', 7000)])),
    failure(429, 'rateLimitExceeded', '120'),
    reply(video(next.videoId)), reply(page('start', [superChat('paused', 14999)])),
    reply({ offlineAt: new Date(startTime + 20000).toISOString(),
      items: [superChat('paused', 14999), superChat('late-old', 14000), superChat('current', 17000)] }),
  ]);
  yt.start(credentials);
  await tick(5000);
  assert.equal(yt.status().code, 'network');
  await tick(10000);
  assert.equal(yt.status().code, 'limited');
  assert.deepEqual(requests.slice(2, 4).map(r => r.url.searchParams.get('pageToken')), ['first', 'first']);
  yt.start(next);
  await tick(180000);
  assert.deepEqual(events.map(e => e.eventId), ['new', 'current']);
  assert.equal(requests.length, 8);
  assert.equal(yt.status().videoId, next.videoId);
  assert.equal(yt.status().state, 'ended');
  assert.equal(jobs.size, 0);
});

test('micros and anonymous stickers retain the original currency and reject malformed units', () => {
  const sticker = (amountMicros, currency) => ({ ...message('id', 'superStickerEvent', {
    superStickerDetails: { amountMicros, currency, superStickerMetadata: { altText: 'Sticker' } },
  }), authorDetails: { displayName: ' ', channelId: 'never returned' } });
  const e = parseYouTubeMessage(sticker('123450000', 'inr'));
  assert.equal(e.currency, 'INR');
  assert.equal(e.amount, 123.45);
  assert.equal(e.anonymous, true);
  assert(!JSON.stringify(e).includes('never returned'));
  for (const currency of ['', 'USD ', '$12', ['TWD']]) assert.equal(parseYouTubeMessage(sticker(1, currency)), null);
  assert.equal(parseYouTubeMessage(sticker('0x10', 'USD')), null);
});
