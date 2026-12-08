'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChristmasCandle } = require('../server/services/christmas-candle');
const { createVolumeEffect, FADE_MS } = require('../public/js/christmas-volume');
const { createChristmasReward } = require('../server/services/christmas-reward');

function clock() {
  let time = 1000;
  let id = 0;
  const callbacks = new Map();
  function schedule(fn, delay, interval) {
    callbacks.set(++id, { fn, at: time + delay, interval });
    return id;
  }
  return {
    now: () => time,
    timers: {
      setTimeout: (fn, delay) => schedule(fn, delay, 0),
      setInterval: (fn, delay) => schedule(fn, delay, delay),
      clearTimeout: (key) => callbacks.delete(key),
      clearInterval: (key) => callbacks.delete(key),
    },
    advance(ms) {
      const end = time + ms;
      while (true) {
        const first = [...callbacks].sort((a, b) => a[1].at - b[1].at)[0];
        if (!first || first[1].at > end) break;
        const [key, next] = first;
        time = next.at;
        if (next.interval) next.at += next.interval;
        else callbacks.delete(key);
        next.fn();
      }
      time = end;
    },
  };
}

test('平安夜淡出、延長、再淡回觸發時的音量，冷卻只在效果結束後開始', () => {
  const timing = clock();
  const savedVolume = 0.76;
  let audible = savedVolume;
  const client = createVolumeEffect({ ...timing, read: () => savedVolume, apply: (volume) => { audible = volume; } });
  const states = [];
  const candle = createChristmasCandle({
    ...timing, isActive: () => true, isPlaying: () => true,
    settings: () => ({ volume: 15, duration: 15, cooldown: 30 }),
    publish: (state) => { states.push(state); client.sync(state); },
  });
  assert.equal(candle.trigger('小鹿').ok, true);
  timing.advance(FADE_MS / 2);
  assert.ok(Math.abs(audible - (savedVolume + 0.15) / 2) < 1e-9);
  timing.advance(FADE_MS / 2);
  assert.equal(audible, 0.15);
  assert.equal(candle.trigger('雪人').ok, true);
  assert.equal(audible, 0.15);
  assert.equal(states[1].name, '雪人');
  assert.equal(states[1].holdUntil - states[0].holdUntil, 15000);
  timing.advance(30000 + FADE_MS / 2);
  assert.ok(Math.abs(audible - (savedVolume + 0.15) / 2) < 1e-9);
  timing.advance(FADE_MS / 2);
  assert.equal(audible, savedVolume);
  assert.equal(states.at(-1), null);
  assert.equal(candle.trigger().reason, 'cooldown');
  timing.advance(30000);
  assert.equal(candle.trigger().ok, true);
});

test('手動調音量、換歌、暫停或停止時撤掉暫時效果，延遲的淡回不覆蓋新音量', () => {
  const timing = clock();
  let savedVolume = 0.72;
  let songVolume = savedVolume;
  let audible = songVolume;
  const client = createVolumeEffect({ ...timing, read: () => songVolume, apply: (volume) => { audible = volume; } });
  let isPlaying = true;
  const candle = createChristmasCandle({
    ...timing, isActive: () => true, isPlaying: () => isPlaying,
    settings: () => ({ volume: 15, duration: 15, cooldown: 0 }),
    publish: client.sync,
  });
  candle.trigger();
  timing.advance(1500);
  assert.equal(audible, 0.15);
  assert.equal(savedVolume, 0.72);
  assert.equal(client.cancel({ restore: false }), true);
  savedVolume = songVolume = audible = 0.40;
  candle.cancel();
  timing.advance(20000);
  assert.equal(audible, 0.40);
  candle.trigger();
  timing.advance(1500);
  client.cancel();
  candle.cancel();
  assert.equal(audible, 0.40);
  songVolume = audible = 0.10;
  candle.trigger();
  timing.advance(1500);
  assert.equal(audible, 0.10, '低於設定值時不可把音量拉大');
  isPlaying = false;
  candle.cancel();
  assert.equal(candle.trigger().reason, 'idle');
  timing.advance(20000);
  assert.equal(audible, 0.10);
  assert.equal(savedVolume, 0.40);
  // 播放器重新建立時只讀平常音量，沒有仍在執行的淡回計時器。
  const restarted = createVolumeEffect({ ...timing, read: () => savedVolume, apply: (volume) => { audible = volume; } });
  assert.equal(restarted.cancel(), false);
});

test('主播開啟後才建立點數獎勵，成功結算、失敗退款、關閉和到期後清理', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'christmas-candle-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const calls = [];
  const rewardId = 'reward-001';
  const redemptions = new Map();
  const response = (data) => ({ ok: true, json: async () => ({ data }) });
  const twitch = {
    auth: { userId: 'channel' },
    requireRedemptionAuthorization: async () => {},
    helix: async (url, options) => {
      calls.push({ url, options });
      if (options) return response([{ id: rewardId }]);
      const query = new URLSearchParams(url.split('?')[1]);
      const id = query.get('id');
      if (id) return response([{ id, status: redemptions.get(id) }]);
      return response([...redemptions].filter(([, status]) => status === 'UNFULFILLED').map(([id]) => ({ id })));
    },
    updateRewardRedemptionStatus: async ({ id }, status) => {
      redemptions.set(id, status);
      return { confirmed: true };
    },
  };
  let accepted = true;
  let triggered = 0;
  const trigger = () => { triggered++; return { ok: accepted }; };
  const reward = createChristmasReward({ twitch, directory, isActive: () => true, trigger });
  await reward.sync();
  assert.deepEqual(calls, []);
  await reward.configure({ enabled: true });
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.body.should_redemptions_skip_request_queue, false);
  assert.equal(calls[0].options.body.is_paused, true);
  assert.equal(calls[1].options.method, 'PATCH');
  assert.equal(calls[1].options.body.is_paused, false);
  async function redeem(id) {
    redemptions.set(id, 'UNFULFILLED');
    return reward.handleRedemption({ id, user_name: '支持者', reward: { id: rewardId }, status: 'unfulfilled' });
  }
  assert.equal(await redeem('points-001'), true);
  assert.equal(redemptions.get('points-001'), 'FULFILLED');
  await reward.handleRedemption({ id: 'points-001', reward: { id: rewardId } });
  assert.equal(triggered, 1);
  accepted = false;
  await redeem('points-002');
  assert.equal(redemptions.get('points-002'), 'CANCELED');
  redemptions.set('points-003', 'UNFULFILLED');
  await reward.configure({ enabled: false });
  assert.equal(reward.snapshot().status, 'paused');
  assert.equal(redemptions.get('points-003'), 'CANCELED');
  assert.equal(calls.filter(({ options }) => options?.method === 'PATCH' && options.body.is_paused === true).length, 1);
  await reward.configure({ enabled: true });
  reward.stop();
  redemptions.set('points-004', 'UNFULFILLED');
  const expired = createChristmasReward({ twitch, directory, isActive: () => false, trigger });
  t.after(() => expired.stop());
  await expired.sync();
  assert.equal(expired.snapshot().status, 'paused');
  assert.equal(redemptions.get('points-004'), 'CANCELED');
  assert.equal(calls.filter(({ options }) => options?.method === 'POST').length, 1);
});

test('播放器 Socket 換歌與停止會取消平安夜並恢復當前歌曲的正常音量', (t) => {
  const libraryStore = require('../server/services/library-store');
  t.mock.method(libraryStore, 'audioExists', () => true);
  t.mock.method(libraryStore, 'recordPlay', () => {});
  const registerPlayback = require('../server/routes/handlers/playback');
  const timing = clock();
  let audible = 0.68;
  const client = createVolumeEffect({ ...timing, read: () => 0.68, apply: (volume) => { audible = volume; } });
  const playState = { currentTrack: { id: 'one' }, isPlaying: true };
  const candle = createChristmasCandle({
    ...timing, isActive: () => true, isPlaying: () => playState.isPlaying,
    settings: () => ({ volume: 15, duration: 15, cooldown: 0 }),
    publish: client.sync,
  });
  const handlers = {};
  registerPlayback({ emit() {} }, { on: (event, handler) => { handlers[event] = handler; } }, {
    playState, onChristmasPlaybackChange: candle.cancel,
    trackOffsets: new Map(), trackPitch: new Map(), trackSpeed: new Map(), manualLyricsCache: new Map(),
    getEffectiveLyrics: () => null, persistState() {}, emitSetlist() {}, recordSessionSong() {}, broadcastState() {},
  });
  candle.trigger();
  timing.advance(1500);
  assert.equal(audible, 0.15);
  handlers['play:track']({ id: 'two', title: '下一首', filename: 'two.wav', autoplay: true });
  assert.equal(playState.currentTrack.id, 'two');
  assert.equal(audible, 0.68);
  assert.equal(candle.snapshot(), null);
  candle.trigger();
  timing.advance(1500);
  assert.equal(audible, 0.15);
  handlers['play:stop']();
  assert.equal(audible, 0.68);
  assert.equal(candle.snapshot(), null);
});
