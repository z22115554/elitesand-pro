'use strict';

// Issue #21: Twitch reward redemption may be externally completed, canceled or deleted.
// Exercise the real TwitchService with isolated storage and fake Helix responses.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-twitch-redemption-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');

const audioPath = require.resolve('../server/services/audio-processor');
const oldAudio = require.cache[audioPath];
const stubAudioProcessor = {};
require.cache[audioPath] = { id: audioPath, filename: audioPath, loaded: true, exports: stubAudioProcessor };
const { TwitchService } = require('../server/services/twitch-service');
if (oldAudio) require.cache[audioPath] = oldAudio;
else delete require.cache[audioPath];

const services = [];
test.after(() => {
  for (const service of services) service.stop();
  fs.rmSync(root, { recursive: true, force: true });
});

function response(status, body = {}) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

function fixture() {
  let saved = [];
  let refunds = [];
  const calls = [], replies = [], closed = [];
  const pendingStore = {
    load: () => structuredClone(saved),
    save: value => { saved = structuredClone(value); return true; },
  };
  const options = {
    config: {},
    pendingStore,
    refundStore: { load: () => structuredClone(refunds), save: value => { refunds = structuredClone(value); return true; } },
    sessionStore: { load: () => null, save: () => true },
    historyStore: { load: () => [], save: () => true },
    authStore: { load: () => ({ userId: 'broadcaster', accessToken: 'fake-token' }) },
    onPendingRequestsChanged: () => {},
    onHistoryChanged: () => {},
    onSongRequestClosedExternally: (payload) => closed.push(payload),
  };
  function make() {
    const service = new TwitchService(options);
    services.push(service);
    service.requireRedemptionAuthorization = async () => {};
    service.sendConfiguredReply = async (_event, key) => {
      replies.push(key);
      return { sent: true };
    };
    return service;
  }
  const service = make();
  const id = 'reward:test-redemption';
  service.pendingRequests.set(id, {
    requestId: id, shortId: 'abc123', historyId: 'history-1',
    url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ',
    title: 'Test Song', author: 'Test Artist', requester: 'viewer', requesterId: 'viewer',
    source: 'channel-points',
    rewardRedemption: { id: 'test-redemption', rewardId: 'test-reward', cost: 500 },
    event: { chatter_user_name: 'viewer', chatter_user_login: 'viewer' },
    createdAt: Date.now(), expiresAt: Date.now() + 600000,
  });
  service.persistPendingRequests();
  service.scheduleRequestExpiry(id);
  return { service, make, id, calls, replies, closed, saved: () => structuredClone(saved) };
}

test('ESP-012: failed chat delivery cannot leave an imported chat request pending', async () => {
  const f = fixture(), request = f.service.pendingRequests.get(f.id);
  request.source = 'chat'; request.rewardRedemption = null;
  f.service.sendConfiguredReply = async () => { throw new Error('chat outage'); };
  await f.service.completeSongRequest({ requestId: f.id, success: true, title: 'Saved Song' });
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(f.service.getRequestHistory(1)[0].result, 'imported');
});

test('ESP-013: rule-rejected refunds survive restart and retry without a pending request', async () => {
  const f = fixture(); f.service.pendingRequests.clear();
  f.service.updateRewardRedemptionStatus = async () => { throw new Error('temporary outage'); };
  await assert.rejects(f.service.rejectSongRequest({ event: {}, key: 'blockedRequest',
    redemption: { id: 'retry-redemption', rewardId: 'test-reward' } }), /temporary outage/);
  assert.equal(f.service.refundRetries.size, 1);
  assert.ok(f.service.refundRetryTimer);
  const restarted = f.make();
  assert.equal(restarted.refundRetries.size, 1);
  restarted.updateRewardRedemptionStatus = async () => ({ status: 'CANCELED', confirmed: true });
  await restarted.retryRejectedRefunds();
  assert.equal(restarted.refundRetries.size, 0);
});

test('ESP-022: simultaneous expired-token checks share one refresh', async () => {
  const f = fixture(); let calls = 0;
  f.service.config.twitchClientId = 'fixture-client';
  f.service.auth.expiresAt = 0;
  f.service.refreshToken = async () => { calls++; await new Promise(resolve => setImmediate(resolve)); };
  await Promise.all(Array.from({ length: 8 }, () => f.service.ensureToken()));
  assert.equal(calls, 1);
});

test('ESP-023: EventSub replay delivers a support event once', async () => {
  const f = fixture(); let count = 0;
  f.service.onSupport = () => { count++; };
  const message = JSON.stringify({ metadata: { message_type: 'notification', message_id: 'unique-event' },
    payload: { subscription: { type: 'channel.chat.notification' }, event: { notice_type: 'sub', chatter_user_name: 'Viewer' } } });
  await f.service.handleWebSocketMessage(message);
  await f.service.handleWebSocketMessage(message);
  assert.equal(count, 1);
});

test('ESP-014: reconciliation paginates unfulfilled redemptions and skips local requests', async () => {
  const f = fixture(), seen = [];
  f.service.auth.scopes = ['channel:manage:redemptions'];
  f.service.rewardSettings = { enabled: true, rewardId: 'test-reward' };
  f.service.handleRewardRedemption = async event => seen.push(event.id);
  let page = 0;
  f.service.helix = async endpoint => {
    assert.match(endpoint, /status=UNFULFILLED/);
    if (page++ === 0) return response(200, { data: [{ id: 'test-redemption' }, { id: 'offline-1', redeemed_at: new Date().toISOString() }], pagination: { cursor: 'next' } });
    assert.match(endpoint, /after=next/);
    return response(200, { data: [{ id: 'offline-2', redeemed_at: new Date().toISOString() }], pagination: {} });
  };
  await f.service.reconcileRewardRedemptions();
  assert.deepEqual(seen, ['offline-1', 'offline-2']);
  assert.equal(page, 2);
});

test('404 PATCH + GET CANCELED settles rejected request without refund retry', async () => {
  const f = fixture();
  f.service.helix = async (_endpoint, options) => {
    f.calls.push(options.method);
    return options.method === 'PATCH' ? response(404, { message: 'not UNFULFILLED' })
      : response(200, { data: [{ id: 'test-redemption', status: 'CANCELED' }] });
  };
  await f.service.completeSongRequest({ requestId: f.id, rejected: true });
  assert.deepEqual(f.calls, ['PATCH', 'GET']);
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(f.service.getRequestHistory(1)[0].reward.status, 'refunded');
  assert.deepEqual(f.replies, ['rewardRefunded']);
});

test('already FULFILLED must never be reported as refunded', async () => {
  const f = fixture();
  f.service.helix = async (_endpoint, options) => options.method === 'PATCH'
    ? response(404) : response(200, { data: [{ id: 'test-redemption', status: 'FULFILLED' }] });
  await f.service.completeSongRequest({ requestId: f.id, rejected: true });
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(f.service.getRequestHistory(1)[0].reward.status, 'fulfilled');
  assert.equal(f.replies.includes('rewardRefunded'), false);
});

test('deleted/unknown redemption closes local orphan without a false refund claim', async () => {
  const f = fixture();
  f.service.helix = async () => response(404);
  await f.service.completeSongRequest({ requestId: f.id, rejected: true });
  const last = f.service.getRequestHistory(1)[0];
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(last.reward.status, 'refund-failed');
  assert.match(last.reason, /核對點數/);
  assert.equal(f.replies.includes('rewardRefunded'), false);
});

test('temporary Helix failures preserve pending request; explicit dismissal is local only', async () => {
  const f = fixture();
  f.service.helix = async () => { f.calls.push('PATCH'); return response(429, { message: 'rate limited' }); };
  await assert.rejects(() => f.service.completeSongRequest({ requestId: f.id, rejected: true }), /rate limited/);
  assert.equal(f.service.pendingRequests.size, 1);
  assert.deepEqual(f.service.dismissSongRequestLocally(f.id), { ok: true });
  assert.equal(f.service.pendingRequests.size, 0);
  assert.deepEqual(f.calls, ['PATCH'], 'dismissal must not issue any Twitch API calls');
  assert.equal(f.service.getRequestHistory(1)[0].reward.status, 'refund-failed');
});

test('successful import is durable across restart and expiry retries FULFILLED, never CANCELED', async () => {
  const f = fixture();
  f.service.helix = async () => response(503, { message: 'temporary outage' });
  await assert.rejects(() => f.service.completeSongRequest({
    requestId: f.id, success: true, title: 'Imported Song', position: '下一首', queue: 1,
  }), /temporary outage/);
  assert.equal(f.saved()[0].importResult.success, true);
  assert.equal(f.saved()[0].importResult.title, 'Imported Song');
  const restarted = f.make();
  assert.equal(restarted.getPendingRequests()[0].importResult.success, true);
  restarted.helix = async (_endpoint, opts) => {
    f.calls.push(opts.body?.status);
    return response(200);
  };
  const request = restarted.pendingRequests.get(f.id);
  await restarted.expireRequest(f.id, request);
  assert.deepEqual(f.calls, ['FULFILLED']);
  assert.equal(restarted.pendingRequests.size, 0);
  assert.equal(restarted.getRequestHistory(1)[0].reward.status, 'fulfilled');
});

test('imported redemption cannot be changed to rejection by stale UI payload', async () => {
  const f = fixture();
  const request = f.service.pendingRequests.get(f.id);
  request.importResult = { success: true, title: 'Saved Song', position: '歌單', queue: '2' };
  f.service.persistPendingRequests();
  f.service.helix = async (_endpoint, opts) => {
    assert.equal(opts.body.status, 'FULFILLED');
    return response(200);
  };
  await f.service.completeSongRequest({ requestId: f.id, rejected: true, success: false });
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(f.service.getRequestHistory(1)[0].result, 'imported');
});

test('viewer cancellation cannot refund a request whose import already completed', async () => {
  const f = fixture();
  const request = f.service.pendingRequests.get(f.id);
  request.importResult = { success: true, title: 'Already Imported' };
  f.service.pendingForUser = () => [request];
  f.service.helix = async () => { f.calls.push('unexpected'); return response(200); };
  await f.service.cancelLatestPendingRequest({ chatter_user_name: 'viewer' });
  assert.equal(f.service.pendingRequests.has(f.id), true);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.replies, ['requestCancelFailed']);
});

for (const [key, command, okReply] of [
  ['adminReject', '!拒絕點歌', 'adminRequestRejected'],
  ['adminRemove', '!移除點歌', 'adminRequestRemoved'],
]) {
  async function moderate(f) {
    const rules = f.service.requestSettings;
    f.service.setRequestSettings({ ...rules, commands: {
      ...rules.commands, [key]: { ...rules.commands[key], enabled: true },
    } });
    await f.service.handleChatMessage({
      message_id: 'mod-action', chatter_user_id: 'mod', chatter_user_login: 'mod',
      badges: [{ set_id: 'moderator' }], message: { text: command + ' abc123' },
    });
  }

  test(key + ' does not report rejection or touch an already imported reward awaiting settlement', async () => {
    const f = fixture();
    f.service.helix = async () => response(503, { message: 'temporary outage' });
    await assert.rejects(f.service.completeSongRequest({ requestId: f.id, success: true, title: 'Imported' }));
    const pending = f.service.pendingRequests.get(f.id);
    const timer = f.service.requestExpiryTimers.get(f.id);
    assert.equal(pending.importResult.success, true);
    assert.ok(timer);
    f.service.helix = async (_url, options) => { f.calls.push(options.body.status); return response(200); };

    await moderate(f);
    assert.deepEqual(f.replies, ['adminActionFailed']);
    assert.deepEqual(f.calls, [], 'a rejection must not trigger a fulfillment or refund');
    assert.equal(f.service.pendingRequests.get(f.id), pending);
    assert.equal(f.service.requestExpiryTimers.get(f.id), timer);
    assert.equal(f.saved()[0].importResult.success, true);

    await f.service.completeSongRequest({ requestId: f.id, success: true });
    assert.deepEqual(f.calls, ['FULFILLED']);
    assert.deepEqual(f.replies, ['adminActionFailed', 'rewardFulfilled']);
    assert.equal(f.service.pendingRequests.size, 0);
  });

  test(key + ' rejects cancellation during an imported ordinary chat reply without implying a points settlement', async () => {
    const f = fixture(), pending = f.service.pendingRequests.get(f.id);
    pending.source = 'chat';
    pending.rewardRedemption = null;
    let signal, release;
    const entered = new Promise(resolve => { signal = resolve; });
    const held = new Promise(resolve => { release = resolve; });
    const observed = [];
    f.service.sendConfiguredReply = async (_event, replyKey, values) => {
      observed.push({ key: replyKey, reason: values?.reason || '' });
      if (replyKey === 'importSuccess') { signal(); await held; }
      return { sent: true };
    };
    f.service.helix = async () => { f.calls.push('unexpected'); throw new Error('unexpected Helix call'); };
    const accepting = f.service.completeSongRequest({ requestId: f.id, success: true });
    await entered;
    try {
      await moderate(f);
      assert.deepEqual(observed.map(reply => reply.key), ['importSuccess', 'adminActionFailed']);
      assert.match(observed[1].reason, /已匯入/);
      assert.doesNotMatch(observed[1].reason, /點數|退款|Twitch|結算/);
      assert.deepEqual(f.calls, []);
      assert.equal(f.service.pendingRequests.get(f.id), pending);
    } finally { release(); await accepting; }
    assert.equal(f.service.pendingRequests.has(f.id), false);
  });

  test(key + ' still refunds a pending, unimported reward', async () => {
    const f = fixture();
    f.service.helix = async (_url, options) => { f.calls.push(options.body.status); return response(200); };
    await moderate(f);
    assert.deepEqual(f.calls, ['CANCELED']);
    assert.deepEqual(f.replies, ['rewardRefunded', okReply]);
    assert.equal(f.service.pendingRequests.size, 0);
  });
}

test('duplicate simultaneous settlements are blocked per request', async () => {
  const f = fixture();
  let resume;
  f.service.helix = () => new Promise(resolve => { resume = () => resolve(response(200)); });
  const first = f.service.completeSongRequest({ requestId: f.id, rejected: true });
  await assert.rejects(() => f.service.completeSongRequest({ requestId: f.id, rejected: true }), /正在同步/);
  // Wait for async permission check to reach the mocked PATCH.
  for (let i = 0; i < 8 && !resume; i++) await Promise.resolve();
  assert.equal(typeof resume, 'function');
  resume();
  await first;
  assert.equal(f.service.pendingRequests.size, 0);
});

test('expiry colliding with a settlement keeps automatic retry after that settlement fails', async () => {
  const f = fixture();
  let resume;
  f.service.helix = () => new Promise(resolve => { resume = () => resolve(response(503, { message: 'temporary outage' })); });
  const settling = f.service.completeSongRequest({ requestId: f.id, rejected: true });
  for (let i = 0; i < 8 && !resume; i++) await Promise.resolve();
  f.service.clearRequestExpiry(f.id); // 模擬計時器已觸發
  await f.service.expireRequest(f.id);
  resume();
  await assert.rejects(() => settling, /temporary outage/);
  assert.equal(f.service.pendingRequests.has(f.id), true);
  assert.equal(f.service.requestExpiryTimers.has(f.id), true);
  const retryIn = f.service.pendingRequests.get(f.id).expiresAt - Date.now();
  assert.ok(retryIn > 0 && retryIn <= 60000);
});

function redemptionUpdate(status, id = 'test-redemption') {
  return JSON.stringify({
    metadata: { message_type: 'notification', message_id: `update-${status}` },
    payload: {
      subscription: { type: 'channel.channel_points_custom_reward_redemption.update' },
      event: { id, status, reward: { id: 'test-reward' } },
    },
  });
}

test('mod refund on Twitch closes the pending request immediately without calling Helix', async () => {
  const f = fixture();
  f.service.helix = async () => { f.calls.push('unexpected'); return response(200); };
  await f.service.handleWebSocketMessage(redemptionUpdate('canceled'));
  assert.equal(f.service.pendingRequests.size, 0);
  assert.equal(f.saved().length, 0);
  assert.equal(f.service.requestExpiryTimers.has(f.id), false);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.replies, ['rewardRefunded']);
  assert.deepEqual(f.closed, [{ requestId: f.id, status: 'CANCELED', title: 'Test Song' }]);
  const last = f.service.getRequestHistory(1)[0];
  assert.equal(last.result, 'canceled');
  assert.equal(last.reward.status, 'refunded');
});

test('fulfilled on Twitch closes the request without telling the viewer about a refund', async () => {
  const f = fixture();
  await f.service.handleWebSocketMessage(redemptionUpdate('fulfilled'));
  assert.equal(f.service.pendingRequests.size, 0);
  assert.deepEqual(f.replies, []);
  assert.equal(f.closed[0].status, 'FULFILLED');
  assert.equal(f.service.getRequestHistory(1)[0].reward.status, 'fulfilled');
});

test('refund on Twitch after import keeps the imported result in history', async () => {
  const f = fixture();
  f.service.pendingRequests.get(f.id).importResult = { success: true, title: 'Imported' };
  await f.service.handleWebSocketMessage(redemptionUpdate('canceled'));
  assert.equal(f.service.pendingRequests.size, 0);
  const last = f.service.getRequestHistory(1)[0];
  assert.equal(last.result, 'imported');
  assert.equal(last.reward.status, 'refunded');
});

test('update events from our own settlement and unrelated redemptions change nothing', async () => {
  const f = fixture();
  await f.service.handleWebSocketMessage(redemptionUpdate('canceled', 'someone-else'));
  await f.service.handleWebSocketMessage(redemptionUpdate('unfulfilled'));
  assert.equal(f.service.pendingRequests.size, 1);
  let resume;
  f.service.helix = () => new Promise(resolve => { resume = () => resolve(response(200)); });
  const settling = f.service.completeSongRequest({ requestId: f.id, rejected: true });
  for (let i = 0; i < 8 && !resume; i++) await Promise.resolve();
  await f.service.handleWebSocketMessage(redemptionUpdate('canceled'));
  assert.deepEqual(f.closed, [], 'settlement in progress owns the outcome');
  resume();
  await settling;
  await f.service.handleWebSocketMessage(redemptionUpdate('canceled'));
  assert.deepEqual(f.closed, []);
  assert.deepEqual(f.replies, ['rewardRefunded'], 'viewer is told once');
});

test('recovery strings are translated in every language', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-twitch.js'), 'utf8');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
  const keys = ['syncRetry', 'retrySettlement', 'settlementDone', 'settlementFailed', 'settledMismatch', 'refundUnconfirmed',
    'dismissLocal', 'dismissTitle', 'dismissSummary', 'dismissImpact', 'dismissConfirm', 'dismissFailed', 'dismissed',
    'closedRefunded', 'closedFulfilled', 'importedAfterClosed'];
  for (const key of keys) {
    assert.ok(ui.includes(`'twitch.request.${key}'`), key);
    const row = i18n.match(new RegExp(`'twitch\\.request\\.${key}': \\[(.*)\\],`));
    assert.ok(row, key);
    assert.equal(row[1].split(/', '/).length, 6, key);
  }
  assert.doesNotMatch(ui, /本機移除|點數結算|未確認退款/);
});

test('control panel preserves import outcome when Twitch acknowledgement fails', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-twitch.js'), 'utf8');
  const socket = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'handlers', 'twitch.js'), 'utf8');
  assert.match(ui, /req\.importResult\?\.success/);
  assert.match(ui, /if \(!reportPayload\)/);
  assert.match(ui, /if \(!imported\)/);
  assert.match(ui, /twitch:song-request:dismiss/);
  assert.match(socket, /dismissSongRequestLocally/);
});

function songNameFixture() {
  const f = fixture();
  const accepted = [], searched = [], metadata = [], reasons = [];
  f.service.onSongRequest = request => { accepted.push(request); return true; };
  f.service.sendCommandReply = async (_event, key, values) => { reasons.push([key, values?.reason]); };
  f.service.fetchYouTubeMetadata = async url => {
    metadata.push(url);
    return { title: '周杰倫 稻香', author: '周杰倫', duration: 223, metadataAvailable: true };
  };
  f.service.lookupSongRequestName = async name => {
    searched.push(name); return { videoId: '9bZkp7q19f0' };
  };
  let id = 0;
  const send = (text, user = 'two', badges = []) => f.service.handleChatMessage({
    message_id: `typed-song-${++id}`, chatter_user_id: user, chatter_user_login: user,
    chatter_user_name: user, badges, message: { text },
  });
  return { ...f, accepted, searched, metadata, reasons, send };
}

for (const status of ['CANCELED', 'FULFILLED']) {
  test(`new chat requests respect the scheduled ${status} retry after the original TTL`, async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
    const f = songNameFixture();
    const request = f.service.pendingRequests.get(f.id);
    request.createdAt -= 30 * 60 * 1000;
    if (status === 'FULFILLED') request.importResult = { success: true, title: request.title };
    f.service.helix = async (_endpoint, options) => {
      f.calls.push(options.body.status);
      return f.calls.length === 1 ? response(429, { message: 'rate limited' }) : response(200);
    };
    await assert.rejects(f.service.expireRequest(f.id), /rate limited/);
    t.mock.timers.tick(1000);
    await f.send('!點歌 稻香');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.accepted.length, 1);
    assert.deepEqual(f.calls, [status]);
    assert.equal(f.service.pendingRequests.has(f.id), true);

    t.mock.timers.tick(59000);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.calls, [status, status]);
    assert.equal(f.service.pendingRequests.has(f.id), false);
    assert.equal(f.service.pendingRequests.has(f.accepted[0].requestId), true);
  });
}

test('chat accepts a Unicode song name as the same cancellable pending request as a URL', async () => {
  const f = songNameFixture();
  await f.send('！點歌  稻香');
  assert.deepEqual(f.searched, ['稻香']);
  assert.deepEqual(f.metadata, ['https://www.youtube.com/watch?v=9bZkp7q19f0']);
  assert.equal(f.accepted.length, 1);
  assert.equal(f.accepted[0].title, '周杰倫 稻香');
  const id = f.accepted[0].requestId;
  assert.equal(f.service.pendingRequests.get(id).source, 'chat');
  assert.ok(f.replies.includes('received'));
  await f.send('!取消點歌');
  assert.equal(f.service.pendingRequests.has(id), false);
});

test('direct links, playlists, invalid external links and rewards never become name searches', async () => {
  const f = songNameFixture();
  await f.send('!點歌 https://youtu.be/aqz-KE-bpKQ');
  await f.send('!點歌 https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=PL12345');
  await f.send('!點歌 https://example.org/watch');
  await f.send('!點歌 youtu.be');
  f.service.getPracticeHistoryService = () => ({ getSettings: () => ({ viewerRequestsEnabled: true }) });
  await f.send('!挑戰 90 稻香');
  await f.service.handleSongRequestInput({ event: {}, requestId: 'reward-no-keyword',
    url: '稻香', command: '!點歌', source: 'channel-points' });
  assert.deepEqual(f.searched, []);
  assert.deepEqual(f.metadata, ['https://youtu.be/aqz-KE-bpKQ']);
  assert.equal(f.accepted.length, 1);
  assert.ok(f.replies.includes('playlistNotAllowed'));
  assert.ok(f.replies.includes('invalidLink'));
});

test('paused requests and full queues cannot start a keyword lookup', async () => {
  const f = songNameFixture();
  const rules = f.service.requestSettings;
  f.service.setRequestSettings({ ...rules, enabled: false });
  await f.send('!點歌 稻香');
  assert.deepEqual(f.searched, []);
  f.service.setRequestSettings({ ...rules, enabled: true, maxPending: 1 });
  await f.send('!點歌 稻香');
  assert.deepEqual(f.searched, []);
  assert.ok(f.replies.includes('queueFull'));
});

test('busy, not found and failed name lookups use configurable replies and release the slot', async () => {
  const f = songNameFixture();
  const messages = [];
  delete f.service.sendConfiguredReply;
  delete f.service.sendCommandReply;
  f.service.sendChatReply = async (_event, message) => { messages.push(message); };

  function resetReplyCooldown() {
    f.service.chatReplyUserCooldowns.clear();
    f.service.lastChatReplyAt = 0;
  }

  async function exercise() {
    // Use the real reply path and start each attempt outside its flood limits.
    let finish;
    f.service.lookupSongRequestName = () => new Promise(resolve => { finish = resolve; });
    const running = f.send('!點歌 稻香', 'three');
    await new Promise(setImmediate);
    let failSecond;
    f.service.lookupSongRequestName = () => new Promise((_, reject) => { failSecond = reject; });
    const queued = f.send('!點歌 晴天', 'three');
    await new Promise(setImmediate);
    assert.equal(f.service.requestLookups.size, 2);
    await f.send('!點歌 七里香', 'three');
    resetReplyCooldown();
    finish(null);
    await running;
    resetReplyCooldown();
    failSecond(new Error('offline'));
    await queued;
    resetReplyCooldown();
    assert.equal(f.accepted.length, 0);
    assert.equal(f.service.requestLookups.size, 0);
  }

  await exercise();
  assert.equal(messages.length, 3);
  assert.match(messages[0], /正在搜尋/);
  assert.match(messages[1], /找不到/);
  assert.match(messages[2], /目前無法搜尋/);

  const keys = ['songNameSearchBusy', 'songNameNotFound', 'songNameSearchFailed'];
  f.service.setReplySettings({ replies: Object.fromEntries(keys.map(key => [key, { enabled: false }])) });
  messages.length = 0;
  await exercise();
  assert.deepEqual(messages, []);

  f.service.setReplySettings({ replies: Object.fromEntries(keys.map(key => [key, { template: key }])) });
  await exercise();
  assert.deepEqual(messages, keys);
});

test('late matches cannot bypass current rules or duplicate video checks', async () => {
  const f = songNameFixture();
  const rules = f.service.requestSettings;
  f.service.lookupSongRequestName = async () => {
    f.service.setRequestSettings({ ...rules, enabled: false });
    return { videoId: '9bZkp7q19f0' };
  };
  await f.send('!點歌 稻香');
  assert.equal(f.metadata.length, 0);
  assert.equal(f.reasons.at(-1)[0], 'requestDisabled');
  f.service.setRequestSettings({ ...rules, enabled: true, duplicateScope: 'pending' });
  f.service.lookupSongRequestName = async () => ({ videoId: 'dQw4w9WgXcQ' });
  await f.send('!點歌 稻香');
  assert.equal(f.metadata.length, 0);
  assert.ok(f.replies.includes('duplicatePending'));
});

test('song-name lookup reuses a bounded search with Music preference and skips unsuitable videos', async () => {
  const f = fixture();
  let options;
  const music = { videoId: '123456789ab', title: 'Daoxiang', source: 'youtube-music' };
  const fallback = [
    { videoId: 'abcdefghijk', title: '稻香 直播', source: 'youtube-music', unavailable: true },
    { videoId: 'lmnopqrstuv', title: '稻香 Shorts', source: 'youtube-music', isShort: true },
    { videoId: 'wxyz0123456', title: '稻香合輯', source: 'youtube-music', isCompilation: true },
    { videoId: '0123456789a', title: '另一首歌' },
    { videoId: '9bZkp7q19f0', title: '周杰倫 稻香' },
    { videoId: '23456789abc', title: '稻香', source: 'youtube-music', metadataPending: true },
  ];
  stubAudioProcessor.searchYouTube = async (_query, opts) => {
    options = opts;
    return { results: [...fallback, music] };
  };
  try {
    const choice = await f.service.lookupSongRequestName('稻香');
    assert.equal(choice.videoId, music.videoId);
    stubAudioProcessor.searchYouTube = async () => ({ results: fallback });
    assert.equal((await f.service.lookupSongRequestName('稻香')).videoId, '9bZkp7q19f0');
    assert.equal(options.limit, 5);
    assert.equal(options.includeMusic, true);
    assert.equal(options.timeoutMs, 8000);
    assert.equal(typeof options.onUpdate, 'function');
  } finally { delete stubAudioProcessor.searchYouTube; }
});

test('the streamer can reject a searched match, and direct links still work during a lookup', async () => {
  const f = songNameFixture();
  let settle;
  f.service.lookupSongRequestName = () => new Promise(resolve => { settle = resolve; });
  const waiting = f.send('!點歌 稻香');
  await new Promise(setImmediate);
  await f.send('!點歌 https://youtu.be/aqz-KE-bpKQ', 'another-viewer');
  assert.equal(f.accepted.length, 1);
  settle({ videoId: '9bZkp7q19f0' });
  await waiting;
  assert.equal(f.accepted.length, 2);
  const { requestId } = f.accepted[1];
  await f.service.completeSongRequest({ requestId, success: false, rejected: true });
  assert.equal(f.service.pendingRequests.has(requestId), false);
  assert.equal(f.service.getRequestHistory(10).find(row => row.video.id === '9bZkp7q19f0')?.result, 'rejected');
});

test('while a title match loads its video details, pausing chat requests stops admission', async () => {
  const f = songNameFixture();
  let settle;
  f.service.fetchYouTubeMetadata = () => new Promise(resolve => { settle = resolve; });
  const task = f.send('!點歌 稻香');
  await new Promise(setImmediate);
  assert.equal(typeof settle, 'function');
  f.service.setRequestSettings({ ...f.service.requestSettings, enabled: false });
  settle({ title: '稻香', author: '周杰倫', duration: 223, metadataAvailable: true });
  await task;
  assert.equal(f.accepted.length, 0);
  assert.equal(f.reasons.at(-1)?.[0], 'requestDisabled');
  assert.equal(f.service.requestLookups.size, 0);
});

test('while a title match loads its video details, restricting chat requests stops admission', async () => {
  const f = songNameFixture();
  let settle;
  f.service.fetchYouTubeMetadata = () => new Promise(resolve => { settle = resolve; });
  const task = f.send('!點歌 稻香');
  await new Promise(setImmediate);
  assert.equal(typeof settle, 'function');
  const current = f.service.requestSettings;
  f.service.setRequestSettings({ ...current, commands: { ...current.commands,
    request: { ...current.commands.request, permissionLevel: 'moderator' } } });
  settle({ title: '稻香', author: '周杰倫', duration: 223, metadataAvailable: true });
  await task;
  assert.equal(f.accepted.length, 0);
  assert.equal(f.reasons.at(-1)?.[0], 'permissionDenied');
});

test('a name request cannot arrive after stream end with live-only requests enabled', async () => {
  const f = songNameFixture();
  f.service.setRequestSettings({ ...f.service.requestSettings, liveOnly: true });
  f.service.startRequestSession();
  let settle;
  f.service.fetchYouTubeMetadata = () => new Promise((resolve) => { settle = resolve; });
  const task = f.send('!點歌 稻香');
  await new Promise(setImmediate);
  assert.equal(typeof settle, 'function');
  f.service.stopRequestSession();
  settle({ title: '稻香', author: '周杰倫', duration: 223, metadataAvailable: true });
  await task;
  assert.equal(f.accepted.length, 0);
  assert.equal(f.service.pendingRequests.size, 1, '原本存在的兌換不變');
  assert.equal(f.service.requestSession.session.acceptedCount, 0);
  assert.equal(f.replies.at(-1), 'streamOffline');
  assert.equal(f.service.getRequestHistory(1)[0].result, 'rejected');
  assert.equal(f.service.requestLookups.size, 0);
});

test('after stream end a name request still follows the current live-only and moderator settings', async () => {
  for (const { liveOnly, moderator, exempt, accepted } of [
    { liveOnly: false, moderator: false, exempt: false, accepted: true },
    { liveOnly: true, moderator: true, exempt: true, accepted: true },
    { liveOnly: true, moderator: true, exempt: false, accepted: false },
  ]) {
    const f = songNameFixture();
    f.service.setRequestSettings({ ...f.service.requestSettings, liveOnly: true, fairnessModeratorExempt: true });
    f.service.startRequestSession();
    let settle;
    f.service.fetchYouTubeMetadata = () => new Promise((resolve) => { settle = resolve; });
    const task = f.send('!點歌 稻香', 'viewer-test', moderator ? [{ set_id: 'moderator' }] : []);
    await new Promise(setImmediate);
    assert.equal(typeof settle, 'function');
    f.service.stopRequestSession();
    f.service.setRequestSettings({ ...f.service.requestSettings, liveOnly, fairnessModeratorExempt: exempt });
    settle({ title: '稻香', author: '周杰倫', duration: 223, metadataAvailable: true });
    await task;
    assert.equal(f.accepted.length, Number(accepted));
    assert.equal(f.replies.at(-1), accepted ? 'received' : 'streamOffline');
  }
});

test('song names reach the player review lane and leave the live lane alone', async () => {
  const f = songNameFixture(), playerRequests = [];
  f.service.setRequestRouter(() => ({
    lane: 'player', mode: 'review',
    accept: request => { playerRequests.push(request); return true; },
  }));
  await f.send('!點歌 稻香');
  assert.deepEqual(f.searched, ['稻香']);
  assert.equal(playerRequests.length, 1);
  assert.equal(playerRequests[0].lane, 'player');
  assert.equal(f.service.pendingInLane('player')[0].requestId, playerRequests[0].requestId);
  assert.equal(f.service.pendingInLane('live').length, 1);
  assert.equal(f.accepted.length, 0);
  assert.ok(f.replies.includes('received'));
});

test('player mode with requests off blocks song names before searching', async () => {
  const f = songNameFixture();
  f.service.setRequestRouter(() => ({ lane: 'player', mode: 'off' }));
  await f.send('!點歌 稻香');
  assert.deepEqual(f.searched, []);
  assert.deepEqual(f.metadata, []);
  assert.equal(f.service.pendingInLane('player').length, 0);
  assert.ok(f.replies.includes('requestDisabled'));
});

test('a real redemption with song-name text refunds without searching', async () => {
  const f = songNameFixture(), updates = [];
  f.service.rewardSettings = { enabled: true, rewardId: 'test-reward', cost: 500 };
  f.service.updateRewardRedemptionStatus = async (redemption, status) => { updates.push([redemption.id, status]); };
  await f.service.handleRewardRedemption({
    id: 'text-redemption', user_id: 'two', user_input: '稻香', reward: { id: 'test-reward' },
  });
  assert.deepEqual(updates, [['text-redemption', 'CANCELED']]);
  assert.deepEqual(f.searched, []);
  assert.deepEqual(f.metadata, []);
  assert.ok(f.replies.includes('rewardRefunded'));
});

test('saved replies still holding the old link-only hint move to the song-name hint; custom text stays', () => {
  const TwitchReplySettings = require('../public/js/twitch-reply-settings.js');
  const oldDefault = TwitchReplySettings.normalizeSettings({ enabled: true, replyMode: 'reply', replies: {
    invalidLink: { enabled: true, template: TwitchReplySettings.LINK_ONLY_REPLY_TEMPLATE },
  } });
  assert.equal(oldDefault.replies.invalidLink.template, TwitchReplySettings.INVALID_LINK_REPLY_TEMPLATE);
  const custom = TwitchReplySettings.normalizeSettings({ enabled: true, replyMode: 'reply', replies: {
    invalidLink: { enabled: false, template: '請貼連結喔 {command}' },
  } });
  assert.equal(custom.replies.invalidLink.template, '請貼連結喔 {command}');
  assert.equal(custom.replies.invalidLink.enabled, false);
  // 新增的三個回覆，舊存檔沒有也會補上預設
  for (const key of ['songNameNotFound', 'songNameSearchBusy', 'songNameSearchFailed']) {
    assert.equal(custom.replies[key].enabled, true);
    assert.ok(custom.replies[key].template.length > 0);
  }
});
