'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-follow-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(() => require('../server/utils/safe-remove').safeRemove(root));

const { createOverlayShow } = require('../server/services/overlay-show');
const shared = require('../server/services/twitch-service/shared');
const { REQUIRED_SCOPES, FOLLOW_SCOPE } = shared;
const deviceForms = [];
const originalOAuth = shared.fetchOAuth;
shared.fetchOAuth = async (url, { body }) => {
  deviceForms.push(Object.fromEntries(body));
  const failure = /^failure-([45]\d\d)$/.exec(body.get('refresh_token'));
  if (failure) return { ok:false, status:Number(failure[1]), json:async () => ({
    message:failure[1] === '500' ? 'Internal Server Error' : 'Invalid refresh token',
  }) };
  if (url === shared.OAUTH_DEVICE) return { ok: true, json: async () => ({
    device_code: 'fixture', user_code: 'example', verification_uri: 'https://example.invalid/', expires_in: 600,
  }) };
  return { ok: true, json: async () => ({ access_token: 'fixture' }) };
};
const { TwitchService } = require('../server/services/twitch-service');
shared.fetchOAuth = originalOAuth;
const registerHandlers = require('../server/routes/handlers/overlay-show');
const store = { load: () => [], save: () => true };
const timers = { setTimeout: () => 1, clearTimeout() {} };
function fixture(t, { granted = true, rejected = false } = {}) {
  let at = 1;
  const plays = [], subscriptions = [];
  const show = createOverlayShow({
    getLocale: () => 'ja', timers, now: () => at, store,
    emit(event, value) { if (event === 'overlay-show:play') plays.push(value); },
  });
  const service = new TwitchService({
    config: { twitchClientId: 'fixture' }, pendingStore: store, sessionStore: store, historyStore: store, refundStore: store,
    authStore: { load: () => ({ userId: '42', accessToken: 'fixture', scopes: granted ? [...REQUIRED_SCOPES, FOLLOW_SCOPE] : [...REQUIRED_SCOPES] }) },
    timers, isFollowEnabled: () => show.getSettings().alerts.followEnabled, onSupport: event => show.handleSupport(event),
  });
  t.after(() => service.stop());
  service.helix = async (url, { body }) => {
    assert.equal(url, '/eventsub/subscriptions');
    subscriptions.push(body);
    return { ok: !rejected || body.type !== 'channel.follow', status: 403, json: async () => ({}) };
  };
  service.setManagedRewardPaused = service.reconcileRewardRedemptions = service.refreshLiveState = async () => {};
  const send = (type, payload, id) => service.handleWebSocketMessage(JSON.stringify({ metadata: { message_type: type, message_id: id }, payload }));
  return {
    service, subscriptions, show, plays, send,
    advance: ms => { at += ms; },
    welcome: () => send('session_welcome', { session: { id: 'session' } }),
    follow: (id, user, channel = '42') => send('notification', {
      subscription: { type: 'channel.follow' },
      event: { broadcaster_user_id: channel, user_id: user, user_name: 'Viewer ' + user },
    }, id),
  };
}

test('追隨權限只在開啟後申請，裝置碼與輪詢使用同一組權限', async t => {
  for (const enabled of [false, true]) {
    const { service, show } = fixture(t, { granted: false });
    show.updateSettings({ alerts: { followEnabled: enabled } });
    service.pollDeviceAuthorization = () => {};
    service.saveValidatedToken = service.disconnectEventSub = service.connectEventSub = () => {};
    deviceForms.length = 0;
    await service.beginAuthorization();
    show.updateSettings({ alerts: { followEnabled: !enabled } });
    await TwitchService.prototype.pollDeviceAuthorization.call(service);
    assert.deepEqual(deviceForms[0].scopes.split(' '), enabled ? [...REQUIRED_SCOPES, FOLLOW_SCOPE] : [...REQUIRED_SCOPES]);
    assert.equal(deviceForms[0].scopes, deviceForms[1].scope);
  }
});

test('舊授權或追隨訂閱失敗都保留聊天室、點歌及忠誠點數', async t => {
  for (const granted of [false, true]) {
    const f = fixture(t, { granted, rejected: true });
    f.show.updateSettings({ alerts: { followEnabled: true } });
    await f.welcome();
    const status = f.service.status();
    assert.deepEqual(status.missingScopes, []);
    assert.equal(status.followAuthorized, granted);
    assert.equal(status.followSubscriptionReady, false);
    assert.equal(status.rewardSubscriptionReady, true);
    assert.equal(status.subscriptionState, 'ready');
    assert.equal(f.subscriptions.some(x => x.type === 'channel.follow'), granted);
    assert.ok(f.subscriptions.some(x => x.type === 'channel.chat.notification'));
  }
});

test('追隨與活動設定不另啟授權，永久失效立即停止，暫時故障只保留一次 EventSub 重連', async t => {
  const { createRetiredEventCleanup } = require('../server/services/retired-event-cleanup');
  const directory = fs.mkdtempSync(path.join(root, 'expired-'));
  fs.writeFileSync(path.join(directory, 'halloween-cauldron.json'), JSON.stringify({ rewardIds: { candy: 'fixture-reward' } }));
  for (const granted of [false, true]) for (const code of [400, 401, 500]) {
    const { service, show, subscriptions } = fixture(t, { granted });
    deviceForms.length = 0;
    service.auth.expiresAt = 1;
    service.auth.refreshToken = 'failure-' + code;
    let devices = 0, cleanupRetries = 0;
    service.beginAuthorization = async () => { devices += 1; };
    const cleanup = createRetiredEventCleanup({ twitch: service, directory, timers: {
      setTimeout() { cleanupRetries += 1; return 1; }, clearTimeout() {},
    } });
    service.start();
    await new Promise(resolve => setImmediate(resolve));
    const temporary = code === 500;
    assert.equal(service.status().connectionState, temporary ? 'reconnecting' : 'authorization_required');
    assert.equal(service.authNeedsReauth, !temporary);
    const reconnect = service.reconnectTimer;
    assert.equal(!!reconnect, temporary);
    for (let i = 0; i < 3; i += 1) {
      show.updateSettings({ alerts: { followEnabled: true } });
      for (let j = 0; j < 5; j += 1) assert.equal(service.status().followSubscriptionReady, false);
      await service.syncAudienceSubscriptions('hype');
      await cleanup.run();
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(deviceForms.map(f => f.grant_type), ['refresh_token']);
      assert.equal(cleanupRetries, 0);
      assert.equal(service.reconnectTimer, reconnect);
      assert.equal(devices, 0);
      assert.deepEqual(subscriptions, []);
      show.updateSettings({ alerts: { followEnabled: false } });
    }
    cleanup.stop();
    service.stop();
  }
});

test('channel.follow v2 用主播身分，遵守開關、去重、等待、隱藏與短時間防重複', async t => {
  const f = fixture(t);
  await f.welcome();
  assert.deepEqual(f.subscriptions.find(x => x.type === 'channel.follow'), {
    type: 'channel.follow', version: '2', condition: { broadcaster_user_id: '42', moderator_user_id: '42' },
    transport: { method: 'websocket', session_id: 'session' },
  });
  assert.ok(f.service.status().followSubscriptionReady);
  assert.equal(f.show.getSettings().alerts.followEnabled, false);
  await f.follow('off', 'one');
  f.show.updateSettings({ alerts: { followEnabled: true } });
  await f.follow('elsewhere', 'one', '99');
  assert.equal(f.plays.length, 0);
  f.show.setSongState(true);
  await f.follow('first', 'one');
  await f.follow('first', 'two');
  await f.follow('second', 'one');
  assert.equal(f.show.status().waiting, 1);
  f.show.setHidden(true);
  f.show.releaseWaiting();
  assert.equal(f.plays.length, 0);
  f.show.setSongState(false);
  f.show.setHidden(false);
  f.show.releaseWaiting();
  const p = f.plays[0].payload;
  assert.equal(p.eventType, 'follow');
  assert.equal(p.tier, 'sub');
  assert.equal(p.variant, 0);
  assert.equal(p.n, 0);
  assert.equal(p.name, 'Viewer one');
  assert.equal(p.titleOverride, 'フォローありがとう！');
  assert.equal(p.userId, undefined);
  f.show.setSongState(true);
  await f.follow('third', 'two');
  await f.follow('fourth', 'three');
  await f.follow('fifth', 'four');
  assert.equal(f.show.status().waiting, 2);
  f.advance(15001);
  await f.follow('sixth', 'five');
  await f.follow('seventh', 'six');
  assert.equal(f.show.status().waiting, 3);
  f.show.updateSettings({ alerts: { subEnabled: true } });
  f.show.handleSupport({ type: 'sub', name: 'Another viewer' });
  f.show.updateSettings({ alerts: { followEnabled: false } });
  assert.equal(f.show.status().waiting, 1);
  await f.send('revocation', { subscription: { type: 'channel.follow', status: 'version_removed' } });
  assert.equal(f.service.status().followSubscriptionReady, false);
  assert.ok(f.service.status().connected && f.service.status().rewardSubscriptionReady);
});

test('續訂月份與分享留言抵達舞台，匿名贈訂不透出使用者或訊息', async t => {
  const f = fixture(t);
  f.show.updateSettings({ alerts: { subEnabled: true, giftEnabled: true } });
  const notify = (id, event) => f.send('notification', { subscription: { type: 'channel.chat.notification' }, event }, id);
  await notify('notice', { notice_type: 'resub', chatter_user_name: 'A', resub: { cumulative_months: 11 }, message: { text: ' hi\nthere ' } });
  const p = f.plays[0].payload;
  assert.deepEqual([p.eventType, p.months, p.message], ['resub', 11, 'hi there']);
  f.show.clearAll();
  await notify('anonymous', { notice_type: 'sub_gift', chatter_is_anonymous: true, chatter_user_name: 'hidden', message: { text: 'secret' } });
  const gift = f.plays[1].payload;
  assert.deepEqual([gift.eventType, gift.name, gift.message], ['gift', '', undefined]);
  f.show.clearAll();
  await notify('new', { notice_type: 'sub', chatter_user_name: 'B' });
  assert.equal(f.plays[2].payload.eventType, 'sub');
  for (const mode of ['show', 'card']) {
    f.show.clearAll();
    f.show.updateSettings({ raid: { enabled: true, mode } });
    assert.ok(f.show.handleRaid({ fromName: 'C', viewers: 31 }).ok);
    assert.equal(f.plays.at(-1).payload.eventType, 'raid');
  }
});

test('追隨試播固定用滑入卡片，模擬事件遵守開關，兩者均僅供面板觸發', t => {
  const f = fixture(t);
  const handlers = {};
  const register = clientType => registerHandlers({}, { clientType, on: (id, cb) => { handlers[id] = cb; } }, { getOverlayShow: () => f.show });
  register('audience-overlay');
  assert.deepEqual(handlers, {});
  register('controller');
  const send = (key, payload) => {
    let result;
    handlers['overlay-show:' + key](payload, value => { result = value; });
    return result;
  };
  assert.equal(send('simulate', { type: 'follow' }).reason, 'disabled');
  assert.ok(send('test', { kind: 'alert', tier: 'sub', variant: 5, eventType: 'follow', name: 'Demo' }).ok);
  assert.equal(f.plays[0].payload.variant, 0);
  assert.equal(f.plays[0].payload.eventType, 'follow');
  f.show.clearAll();
  f.show.updateSettings({ alerts: { followEnabled: true } });
  assert.equal(send('simulate', { type: 'follow', name: 'Test' }).eventType, 'follow');
  assert.equal(f.plays[1].payload.name, 'Test');
  f.show.clearAll();
  f.show.updateSettings({ alerts: { subEnabled: true } });
  assert.ok(send('simulate', { type: 'resub', name: 'Returning', months: 17, message: ' Back! ' }).ok);
  assert.deepEqual([f.plays[2].payload.months, f.plays[2].payload.message], [17, 'Back!']);
  f.show.setHidden(true);
  assert.equal(send('test', { kind: 'alert', tier: 'sub', eventType: 'follow' }).code, 'OVERLAY_TEST_HIDDEN');
});
