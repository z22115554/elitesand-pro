'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const audioPath = require.resolve('../server/services/audio-processor');
const originalAudioModule = require.cache[audioPath];
require.cache[audioPath] = { id: audioPath, filename: audioPath, loaded: true, exports: {} };
const { TwitchService } = require('../server/services/twitch-service');
if (originalAudioModule) require.cache[audioPath] = originalAudioModule;
else delete require.cache[audioPath];

function fixture(t, rules) {
  const releases = [], offered = [], rejected = [];
  const service = new TwitchService({
    config: {}, onSongRequest: req => { offered.push(req); return true; },
    pendingStore: { load: () => [], save() {} }, sessionStore: { load: () => null, save() {} },
    historyStore: { load: () => [], save() {} }, authStore: { load: () => null },
    timers: { setTimeout: () => ({ unref() {} }), clearTimeout() {} },
  });
  t.after(() => service.stop());
  service.setRequestSettings({ ...service.requestSettings, ...rules });
  service.sendConfiguredReply = async () => {};
  service.rejectSongRequest = async args => rejected.push(args);
  service.fetchYouTubeMetadata = () => new Promise(resolve => releases.push(() => resolve({
    title: 'Song', author: 'Artist', duration: 100, metadataAvailable: true, assessment: { warningTypes: [] },
  })));
  const submit = (i, user, redemption = null) => service.handleSongRequestInput({
    event: { chatter_user_id: user }, requestId: 'request-' + i,
    url: 'https://youtu.be/' + (i === 1 ? 'aqz-KE-bpKQ' : '9bZkp7q19f0'),
    source: redemption ? 'channel-points' : 'chat', command: '!點歌', redemption,
  });
  return { service, releases, offered, rejected, submit };
}

test('local request simulation checks every duplicate source that the real scope includes', t => {
  const { service, releases, offered, rejected } = fixture(t, {});
  const url = 'https://youtu.be/aqz-KE-bpKQ';
  const scopes = {
    allow: [],
    pending: ['pending'],
    playlist: ['pending', 'playlist'],
    session: ['pending', 'playlist', 'session'],
    recent: ['pending', 'playlist', 'recent'],
  };
  for (const [duplicateScope, included] of Object.entries(scopes)) {
    service.setRequestSettings({ ...service.requestSettings, duplicateScope });
    for (const source of ['pending', 'playlist', 'session', 'recent']) {
      const result = service.simulateSongRequest({ url, streamOnline: true, [source + 'Duplicate']: true });
      assert.equal(result.replyKey, included.includes(source) ? 'duplicatePending' : 'received',
        duplicateScope + ' / ' + source);
    }
  }
  assert.equal(service.pendingRequests.size, 0);
  assert.deepEqual([releases, offered, rejected], [[], [], []]);
});

test('simulated duplicate exemptions require an eligible role and do not bypass queue capacity', t => {
  const { service } = fixture(t, { duplicateScope: 'session', maxPending: 2 });
  const input = { url: 'https://youtu.be/aqz-KE-bpKQ', streamOnline: true, sessionDuplicate: true };
  for (const viewerRole of ['moderator', 'broadcaster', 'subscriber', 'vip', 'viewer', 'unknown']) {
    for (const fairnessModeratorExempt of [true, false]) {
      service.setRequestSettings({ ...service.requestSettings, fairnessModeratorExempt });
      const result = service.simulateSongRequest({ ...input, viewerRole });
      const exempt = fairnessModeratorExempt && ['moderator', 'broadcaster'].includes(viewerRole);
      assert.equal(result.replyKey, exempt ? 'received' : 'duplicatePending', viewerRole);
      if (exempt) {
        assert.equal(result.checks.find(c => c.label === '重複歌曲範圍').detail, '管理員豁免');
        assert.equal(service.simulateSongRequest({ ...input, viewerRole, pendingCount: 2 }).replyKey, 'queueFull');
      }
    }
  }
});

test('waiting on metadata cannot oversubscribe the global pending queue', async t => {
  const f = fixture(t, { maxPending: 1, perUserPending: 0, duplicateScope: 'allow' });
  const reward = { id: 'reward-redemption', rewardId: 'reward-id', cost: 500 };
  const a = f.submit(1, 'one'), b = f.submit(2, 'two', reward);
  assert.equal(f.releases.length, 2, 'both requests initially see free capacity');
  f.releases[0](); f.releases[1]();
  assert.deepEqual(await Promise.all([a,b]), [true,false]);
  assert.equal(f.service.pendingRequests.size, 1);
  assert.equal(f.offered.length, 1);
  assert.equal(f.rejected[0].key, 'queueFull');
  assert.equal(f.rejected[0].redemption, reward, 'existing refund/settlement path receives the redemption');
});

test('waiting on metadata cannot oversubscribe one viewer’s pending limit', async t => {
  const f = fixture(t, { maxPending: 10, perUserPending: 1, duplicateScope: 'allow' });
  const a = f.submit(1, 'same'), b = f.submit(2, 'same');
  assert.equal(f.releases.length, 2);
  f.releases[0](); f.releases[1]();
  assert.deepEqual(await Promise.all([a,b]), [true,false]);
  assert.equal(f.service.pendingRequests.size, 1);
  assert.equal(f.rejected[0].key, 'userLimitReached');
});
