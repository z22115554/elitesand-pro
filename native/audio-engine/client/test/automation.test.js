// SPDX-License-Identifier: MPL-2.0
'use strict';

// 自動切換規則引擎：用模擬時鐘與模擬事件序列驗證（不需要引擎）。
// 執行：node --test native/audio-engine/client/test/

const test = require('node:test');
const assert = require('node:assert/strict');
const { AutomationEngine, SimClock, normalizeConfig } = require('../profiles');

function rig(config) {
  const clock = new SimClock();
  const calls = [];
  const sink = {
    apply: async (id, o) => { calls.push({ t: clock.now(), op: 'apply', id, reason: o.reason }); },
    setOverride: async (key, changes, o) => { calls.push({ t: clock.now(), op: 'set', key, changes, rampMs: o.rampMs }); },
    clearOverride: async (key, o) => { calls.push({ t: clock.now(), op: 'clear', key, rampMs: o.rampMs }); },
  };
  const eng = new AutomationEngine({ sink, clock, config });
  return { clock, calls, eng };
}

test('一首歌的完整流程：歌曲 Profile → 副歌加殘響 → 句尾尾巴 → 不唱收緊噪音門 → 結束等尾巴再切回講話', async () => {
  const { clock, calls, eng } = rig({ songProfiles: { 'song-42': 'p-ballad' } });
  eng.handle({ type: 'song_start', songId: 'song-42' });
  await clock.advance(0);
  assert.deepEqual(calls.map((c) => [c.op, c.id || c.key]), [['apply', 'p-ballad']]);

  eng.handle({ type: 'singing', active: true });
  eng.handle({ type: 'section', name: 'verse' });
  await clock.advance(5000);
  eng.handle({ type: 'section', name: 'chorus' });
  await clock.advance(299);
  assert.equal(calls.filter((c) => c.op === 'set').length, 0, '去抖動期間還沒動作');
  await clock.advance(1);
  const set = calls.find((c) => c.op === 'set' && c.key === 'chorus-reverb');
  assert.ok(set, '副歌開始加殘響');
  assert.deepEqual(set.changes, [{ type: 'reverb', add: { mix: 0.06, decaySec: 0.4 } }]);
  assert.equal(set.rampMs, 800);

  // 句子唱完：殘響尾巴加長 1.2 秒後收回；不唱 1.5 秒後收緊噪音門
  eng.handle({ type: 'singing', active: false });
  await clock.advance(0);
  assert.ok(calls.some((c) => c.op === 'set' && c.key === 'phrase-tail'));
  await clock.advance(1200);
  assert.ok(calls.some((c) => c.op === 'clear' && c.key === 'phrase-tail'));
  await clock.advance(300);
  const gate = calls.find((c) => c.op === 'set' && c.key === 'idle-gate');
  assert.ok(gate);
  assert.equal(gate.t, 1500 + 5300, '不唱滿 1.5 秒才收緊');
  // 一開口立刻放開（30 ms）
  eng.handle({ type: 'singing', active: true });
  await clock.advance(0);
  const rel = calls.find((c) => c.op === 'clear' && c.key === 'idle-gate');
  assert.equal(rel.rampMs, 30);

  eng.handle({ type: 'section', name: 'outro' });
  await clock.advance(300);
  assert.ok(calls.some((c) => c.op === 'clear' && c.key === 'chorus-reverb'));
  const before = calls.length;
  eng.handle({ type: 'song_end' });
  await clock.advance(2499);
  assert.equal(calls.filter((c, i) => i >= before && c.op === 'apply').length, 0, '殘響收尾前不切');
  await clock.advance(1);
  const last = calls[calls.length - 1];
  assert.deepEqual([last.op, last.id], ['apply', 'factory-speech']);
});

test('去抖動：段落事件在 300 ms 內連發只取最後一個；singing 抖動不會觸發噪音門', async () => {
  const { clock, calls, eng } = rig();
  eng.handle({ type: 'song_start', songId: 'x' });
  for (const n of ['chorus', 'verse', 'chorus', 'verse', 'chorus']) {
    eng.handle({ type: 'section', name: n });
    await clock.advance(50);
  }
  await clock.advance(300);
  assert.equal(calls.filter((c) => c.key === 'chorus-reverb').length, 1);
  eng.handle({ type: 'singing', active: true });
  for (let i = 0; i < 20; i += 1) {
    eng.handle({ type: 'singing', active: i % 2 === 0 ? false : true });
    await clock.advance(200);
  }
  assert.equal(calls.filter((c) => c.op === 'set' && c.key === 'idle-gate').length, 0, '換氣的短停頓不會收緊噪音門');
});

test('切換頻率限制：太密的 Profile 請求合併成最後一個', async () => {
  const { clock, calls, eng } = rig({ minSwitchMs: 1500 });
  eng.handle({ type: 'song_start', songId: 'a', profileId: 'p-a' });
  await clock.advance(100);
  eng.handle({ type: 'song_end' });
  eng.handle({ type: 'song_start', songId: 'b', profileId: 'p-b' });
  await clock.advance(100);
  eng.handle({ type: 'song_start', songId: 'c', profileId: 'p-c' });
  await clock.advance(2000);
  const applies = calls.filter((c) => c.op === 'apply').map((c) => [c.id, c.t]);
  assert.deepEqual(applies, [['p-a', 0], ['p-c', 1500]]);
});

test('手動指定：暫停自動化、收回臨時變化；回到自動後依目前歌曲重新決定', async () => {
  const { clock, calls, eng } = rig({ minSwitchMs: 0, songProfiles: { s1: 'p-s1' } });
  eng.handle({ type: 'song_start', songId: 's1' });
  eng.handle({ type: 'section', name: 'chorus' });
  await clock.advance(400);
  eng.handle({ type: 'manual', profileId: 'p-my' });
  await clock.advance(0);
  assert.ok(calls.some((c) => c.op === 'clear' && c.key === 'chorus-reverb'));
  assert.equal(calls.filter((c) => c.op === 'apply').pop().id, 'p-my');
  const n = calls.length;
  eng.handle({ type: 'section', name: 'verse' });
  eng.handle({ type: 'singing', active: false });
  eng.handle({ type: 'song_end' });
  eng.handle({ type: 'song_start', songId: 's1' });
  await clock.advance(5000);
  assert.equal(calls.length, n, '手動期間自動化完全不動作');
  eng.handle({ type: 'manual', profileId: null });
  await clock.advance(0);
  assert.equal(calls[calls.length - 1].id, 'p-s1');
});

test('規則可開關；設定驗證會丟掉壞值；壞事件被忽略不丟例外', async () => {
  const { clock, calls, eng } = rig({ rules: { 'chorus-reverb': { enabled: false }, 'song-end-talk': { tailMs: 99999 } } });
  assert.equal(eng.config.rules['song-end-talk'].tailMs, 10000, '超出範圍被夾限');
  eng.handle({ type: 'song_start', songId: 'z' });
  eng.handle({ type: 'section', name: 'chorus' });
  await clock.advance(1000);
  assert.equal(calls.filter((c) => c.key === 'chorus-reverb').length, 0);
  for (const bad of [null, 1, {}, { type: 5 }, { type: 'warp' }, { type: 'manual', profileId: '../../etc' }]) eng.handle(bad);
  const c = normalizeConfig({ songProfiles: { ok: 'p-1', 'bad id with space': 'p-2', x: 'BAD' }, debounceMs: 'x' });
  assert.deepEqual(c.songProfiles, { ok: 'p-1' });
  assert.equal(c.debounceMs, 300);
  assert.deepEqual(eng.setSongProfile('song-9', 'p-9'), { 'song-9': 'p-9' });
  assert.deepEqual(eng.setSongProfile('song-9', null), {});
  assert.ok(eng.snapshot().log.some((e) => e.kind === 'ignored'));
});

test('整合：規則引擎驅動 ProfileManager（引擎替身），副歌的殘響平滑上升再回到原值', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { ProfileStore, ProfileManager } = require('../profiles');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-auto-'));
  const store = new ProfileStore({ dir, factoryDir: path.join(__dirname, '..', '..', 'dsp', 'presets') });
  const sent = [];
  let effects = [];
  let preset = null;
  const client = {
    on() {},
    async request(cmd, args) {
      if (cmd === 'apply_preset') {
        preset = args.presetId;
        effects = args.preset.chain.map((e, i) => ({ index: i, type: e.type, params: { ...e } }));
        return { preset, effects };
      }
      if (cmd === 'get_fx') return { preset, effects };
      if (cmd === 'status') return { state: 'running' };
      if (cmd === 'health') return { faults: 0 };
      if (cmd === 'set_effect') { sent.push(args.params.mix); Object.assign(effects[args.index].params, args.params); }
      return {};
    },
  };
  const clock = new SimClock();
  const mgr = new ProfileManager({ store, client, settleMs: 0, timers: clock, rampStepMs: 40 });
  const eng = new AutomationEngine({ sink: mgr, clock, config: { minSwitchMs: 0 } });
  eng.handle({ type: 'song_start', songId: 'q' });
  await clock.advance(10);
  await mgr.busy;
  assert.equal(preset, 'factory-singing');
  const ri = effects.findIndex((e) => e.type === 'reverb');
  const base = effects[ri].params.mix;
  eng.handle({ type: 'section', name: 'chorus' });
  await clock.advance(2000);
  await mgr.busy;
  assert.ok(Math.abs(effects[ri].params.mix - (base + 0.06)) < 1e-9);
  assert.equal(sent.length, 20, '800 ms ÷ 40 ms');
  eng.handle({ type: 'section', name: 'verse' });
  await clock.advance(2000);
  await mgr.busy;
  assert.ok(Math.abs(effects[ri].params.mix - base) < 1e-9);
});
