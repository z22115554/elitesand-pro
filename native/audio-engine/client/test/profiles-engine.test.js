// SPDX-License-Identifier: MPL-2.0
'use strict';

// 設定檔系統 × 真的引擎（模擬裝置後端）：套用、結構交換、引擎拒絕時回退、臨時變化真的改到引擎參數、
// 引擎重啟後重新套用。執行：ES_VOCAL_ENGINE=<elitesand-vocal-engine> node --test native/audio-engine/client/test/
// 沒有設定或找不到執行檔時整組略過。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { VocalEngineClient } = require('../vocal-engine-client');
const { ProfileStore, ProfileManager } = require('../profiles');

const enginePath = process.env.ES_VOCAL_ENGINE;
const haveEngine = !!enginePath && fs.existsSync(enginePath);
const simArgs = ['--backend', 'sim', '--sim-source', 'voice', '--settings', 'none'];

test('設定檔套用到真的引擎：結構交換、引擎拒絕時回退、臨時變化、輸出不中斷', { skip: !haveEngine && '沒有 ES_VOCAL_ENGINE' }, async () => {
  const client = new VocalEngineClient({ enginePath, args: simArgs, heartbeatMs: 200, responseTimeoutMs: 2000 });
  await client.start();
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-profiles-eng-'));
    const store = new ProfileStore({ dir });
    const mgr = new ProfileManager({ store, client, settleMs: 250, rampStepMs: 30 });
    const devs = await client.listDevices();
    await client.selectDevices({ input: devs.inputs[0].id, output: devs.outputs[0].id });
    await client.startAudio();

    await mgr.apply('factory-singing');
    let fx = await client.getFx();
    assert.equal(fx.preset, 'factory-singing');

    // 使用者 Profile：打開飽和（有延遲的效果 → 結構交換）＋加倍
    const mine = store.duplicate('factory-singing', '飽和加倍');
    const chain = mine.chain.map((e) => ({ ...e }));
    chain.splice(5, 0, { type: 'saturation', enabled: true, driveDb: 10, mix: 0.4 });
    const dbl = chain.find((e) => e.type === 'doubler');
    dbl.enabled = true;
    store.update(mine.id, { chain, inputGainDb: 3, monitorMix: { dry: 0, processed: 0.2, wet: 0.1 } });
    const r = await mgr.apply(mine.id);
    assert.equal(r.ok, true);
    fx = await client.getFx();
    assert.equal(fx.preset, mine.id);
    assert.ok(fx.effects.some((e) => e.type === 'saturation' && e.enabled));
    assert.ok(fx.programLatency.chainFrames >= 32, `飽和的延遲進入 program 路徑（${fx.programLatency.chainFrames}）`);
    assert.equal(store.lastGood().id, mine.id);

    // 引擎拒絕：繞過 JS 驗證直接交一個壞內容 → 回到上一個
    const broken = { ...store.get(mine.id), id: 'p-broken', name: '壞內容', chain: [{ type: 'gate', thresholdDb: 'loud' }] };
    await assert.rejects(mgr.apply(broken), (e) => e.code === 'apply_failed' && e.rollback.to === mine.id);
    fx = await client.getFx();
    assert.equal(fx.preset, mine.id, '引擎仍是上一個 Profile');

    // 臨時變化：殘響 mix 加 0.1 → 引擎參數真的改變；收回後回到原值
    const ri = fx.effects.find((e) => e.type === 'reverb').index;
    const base = fx.effects[ri].params.mix;
    await mgr.setOverride('test', [{ type: 'reverb', add: { mix: 0.1 } }], { rampMs: 150 });
    fx = await client.getFx();
    assert.ok(Math.abs(fx.effects[ri].params.mix - (base + 0.1)) < 1e-4, `${fx.effects[ri].params.mix}`);
    await mgr.clearOverride('test', { rampMs: 150 });
    fx = await client.getFx();
    assert.ok(Math.abs(fx.effects[ri].params.mix - base) < 1e-4);

    // 整個過程沒有斷音、沒有故障
    const h = await client.health();
    assert.equal(h.faults, 0);
    assert.equal(h.xruns.underruns, 0, `underruns ${h.xruns.underruns}`);
    const st = await client.status();
    assert.equal(st.state, 'running');
  } finally {
    await client.close(2000);
  }
});
