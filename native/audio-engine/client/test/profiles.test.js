// SPDX-License-Identifier: MPL-2.0
'use strict';

// 設定檔系統（不需要引擎）：格式驗證、舊版轉換、儲存、歷史、匯入匯出、壞檔處理、套用失敗的回退、臨時變化。
// 執行：node --test native/audio-engine/client/test/

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const {
  ProfileStore, ProfileManager, parseProfileText, normalizeProfile, ProfileError, serializeProfile, toEnginePreset,
} = require('../profiles');

const FACTORY_DIR = path.join(__dirname, '..', '..', 'dsp', 'presets');

function tmpStore(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-profiles-'));
  let t = Date.parse('2026-11-27T10:00:00Z');
  const store = new ProfileStore({ dir, factoryDir: FACTORY_DIR, now: () => new Date((t += 1000)), ...opts });
  return { dir, store };
}

test('格式：出廠預設組可讀、超出範圍夾限並警告、錯誤一律拒絕', () => {
  const text = fs.readFileSync(path.join(FACTORY_DIR, 'singing.json'), 'utf8');
  const r = parseProfileText(text);
  assert.equal(r.migratedFrom, 1, '預設組檔是第 1 版，轉成第 2 版');
  assert.equal(r.profile.version, 2);
  assert.equal(r.profile.chain[0].type, 'highpass');
  assert.deepEqual(r.warnings, []);

  const base = { format: 'elitesand-vocal-profile', version: 2, name: '測試', chain: [{ type: 'reverb', mix: 3, decaySec: 1 }] };
  const c = normalizeProfile(base);
  assert.equal(c.profile.chain[0].mix, 1);
  assert.match(c.warnings[0], /mix = 3 超出範圍/);

  const bad = [
    ['', 'bad_json'],
    ['{"format":"x","version":2,"name":"a","chain":[]}', 'bad_format'],
    ['{"format":"elitesand-vocal-profile","version":3,"name":"a","chain":[{"type":"gate"}]}', 'too_new'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","chain":[]}', 'bad_length'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","chain":[{"type":"flanger"}]}', 'unknown_effect'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","chain":[{"type":"gate","tresholdDb":-40}]}', 'unknown_field'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","chain":[{"type":"gate","thresholdDb":"-40"}]}', 'bad_type'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","chain":[{"type":"gate","enabled":1}]}', 'bad_type'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"","chain":[{"type":"gate"}]}', 'bad_value'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","evil":1,"chain":[{"type":"gate"}]}', 'unknown_field'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","monitorMix":{"dry":"x"},"chain":[{"type":"gate"}]}', 'bad_type'],
    ['{"format":"elitesand-vocal-profile","version":2,"name":"a","inputGainDb":1e999,"chain":[{"type":"gate"}]}', 'bad_type'],
    ['[1,2]', 'bad_type'],
    [`{"format":"elitesand-vocal-profile","version":2,"name":"a","description":"${'x'.repeat(300 * 1024)}","chain":[{"type":"gate"}]}`, 'too_large'],
  ];
  for (const [t, code] of bad) {
    assert.throws(() => parseProfileText(t), (e) => e instanceof ProfileError && e.code === code, `${code}: ${t.slice(0, 80)}`);
  }
  // 13 個效果
  const many = { ...base, chain: Array.from({ length: 13 }, () => ({ type: 'gate' })) };
  assert.throws(() => normalizeProfile(many), (e) => e.code === 'bad_length');
  // 深度很深的 JSON：JSON.parse 本身會丟例外或被大小限制擋下，不會讓程序當掉
  assert.throws(() => parseProfileText('['.repeat(200000)), ProfileError);
});

test('儲存：出廠不可改、新增／複製／改名／修改（留歷史）／刪除（可還原）', () => {
  const { dir, store } = tmpStore({ historyLimit: 3 });
  const ids = store.list().map((p) => p.id);
  assert.deepEqual(ids.slice(0, 3), ['factory-speech', 'factory-singing', 'factory-singing-heavy-reverb']);
  for (const fn of [() => store.rename('factory-singing', 'x'), () => store.update('factory-singing', { inputGainDb: 3 }), () => store.remove('factory-singing')]) {
    assert.throws(fn, (e) => e.code === 'builtin_readonly');
  }
  const a = store.duplicate('factory-singing');
  assert.equal(a.readOnly, false);
  assert.match(a.name, /複本/);
  assert.ok(fs.existsSync(path.join(dir, 'profiles', `${a.id}.json`)));
  assert.throws(() => store.create({ name: a.name, from: 'factory-speech' }), (e) => e.code === 'name_taken');
  store.rename(a.id, '我的唱歌');
  for (let i = 0; i < 5; i += 1) store.update(a.id, { inputGainDb: i });
  assert.equal(store.get(a.id).inputGainDb, 4);
  const h = store.history(a.id);
  assert.equal(h.length, 3, '歷史只保留 historyLimit 份');
  const restored = store.restore(a.id, h[0].version);
  assert.equal(restored.inputGainDb, 3);
  store.remove(a.id);
  assert.throws(() => store.get(a.id), (e) => e.code === 'not_found');
  const del = store.deleted();
  assert.equal(del.length, 1);
  const back = store.restore(a.id, del[0].versions[0].version);
  assert.equal(back.name, '我的唱歌');
  // 沒有殘留的暫存檔
  const leftovers = fs.readdirSync(path.join(dir, 'profiles')).filter((f) => f.includes('.tmp-'));
  assert.deepEqual(leftovers, []);
});

test('匯出成單一檔案、匯入完整驗證；壞檔不會弄壞既有資料', () => {
  const { dir, store } = tmpStore();
  const a = store.duplicate('factory-singing-heavy-reverb', '抒情');
  store.update(a.id, { monitorMix: { dry: 0, processed: 0.5, wet: 0.3 }, inputGainDb: 2 });
  const file = path.join(dir, 'export.json');
  store.exportToFile(a.id, file);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /"format": "elitesand-vocal-profile"/);
  const imp = store.importText(text);
  assert.notEqual(imp.profile.id, a.id, '匯入永遠建立新的 Profile');
  assert.match(imp.profile.name, /抒情（2）/);
  assert.deepEqual(imp.profile.chain, store.get(a.id).chain);
  assert.deepEqual(imp.profile.monitorMix, { dry: 0, processed: 0.5, wet: 0.3 });
  // 舊版（L2 預設組檔）也能匯入
  const old = store.importText(fs.readFileSync(path.join(FACTORY_DIR, 'speech.json'), 'utf8'), { name: '舊檔匯入' });
  assert.equal(old.migratedFrom, 1);
  // 壞檔：各種錯誤都只丟 ProfileError，清單不變
  const before = store.list().length;
  for (const t of ['{', '{"format":"elitesand-vocal-profile","version":2,"name":"x","chain":[{"type":"reverb","mix":"a"}]}', 'null', '"x"']) {
    assert.throws(() => store.importText(t), ProfileError);
  }
  assert.equal(store.list().length, before);
});

test('磁碟上的 Profile 檔壞掉：隔離保留、從歷史還原，不丟例外', () => {
  const { dir, store } = tmpStore();
  const a = store.duplicate('factory-singing', '會壞的');
  store.update(a.id, { inputGainDb: 5 });
  fs.writeFileSync(path.join(dir, 'profiles', `${a.id}.json`), '{"format": "elitesand-vocal-profile", "ver');
  const list = store.list();
  assert.ok(list.some((p) => p.id === a.id), '從歷史還原後仍在清單裡');
  assert.equal(store.get(a.id).inputGainDb, 0, '還原成修改前的版本');
  assert.ok(store.problems.some((p) => p.movedTo && p.movedTo.includes('.corrupt-')));
  assert.ok(fs.readdirSync(path.join(dir, 'profiles')).some((f) => f.includes('.corrupt-')));
  // state.json 壞掉也一樣
  fs.writeFileSync(path.join(dir, 'state.json'), 'garbage');
  assert.equal(store.readState().active, 'factory-speech');
  // 還原出廠設定
  const r = store.resetFactory({ deleteUserProfiles: true });
  assert.deepEqual(r.removed, [a.id]);
  assert.equal(store.list().filter((p) => !p.readOnly).length, 0);
  assert.ok(store.deleted().some((d) => d.id === a.id), '刪除的仍可從歷史還原');
});

// ---- 套用與回退（引擎替身） ----
class FakeClient extends EventEmitter {
  constructor() {
    super();
    this.calls = [];
    this.preset = null;
    this.effects = [];
    this.state = 'running';
    this.faults = 0;
    this.rejectPreset = null;  // 名稱符合時拒絕
    this.faultOnPreset = null; // 套用後進入故障
  }
  async request(cmd, args) {
    this.calls.push({ cmd, args });
    if (cmd === 'apply_preset') {
      if (this.rejectPreset && args.preset.name === this.rejectPreset) {
        const e = new Error('chain[0].x：不認得的欄位');
        e.code = 'bad_request';
        throw e;
      }
      this.preset = args.presetId;
      this.effects = args.preset.chain.map((e, i) => ({ index: i, type: e.type, enabled: e.enabled !== false, params: { ...e } }));
      if (this.faultOnPreset && args.preset.name === this.faultOnPreset) { this.state = 'fault'; this.faults += 1; } else { this.state = 'running'; }
      return { preset: this.preset, effects: this.effects };
    }
    if (cmd === 'status') return { state: this.state, lastFault: this.state === 'fault' ? { reason: 'sim' } : undefined };
    if (cmd === 'health') return { faults: this.faults };
    if (cmd === 'get_fx') return { preset: this.preset, effects: this.effects };
    if (cmd === 'set_effect') { Object.assign(this.effects[args.index].params, args.params); return {}; }
    if (cmd === 'set_effect_enabled') { this.effects[args.index].enabled = args.enabled; return {}; }
    return {};
  }
}

const immediate = { setTimeout: (fn) => setImmediate(fn), clearTimeout: () => {} };

test('套用：成功留最後良好；引擎拒絕或套用後故障 → 自動回到上一個並回報', async () => {
  const { store } = tmpStore();
  const client = new FakeClient();
  const mgr = new ProfileManager({ store, client, settleMs: 0, timers: immediate });
  const events = [];
  for (const n of ['applied', 'rollback', 'recovered', 'rollback_failed']) mgr.on(n, (e) => events.push([n, e]));
  await mgr.apply('factory-singing');
  assert.equal(client.preset, 'factory-singing');
  assert.equal(store.readState().active, 'factory-singing');
  assert.equal(store.lastGood().id, 'factory-singing');

  const bad = store.duplicate('factory-speech', '會被拒絕');
  client.rejectPreset = '會被拒絕';
  await assert.rejects(mgr.apply(bad.id), (e) => e.code === 'apply_failed' && e.rollback.to === 'factory-singing');
  assert.equal(client.preset, 'factory-singing', '引擎回到上一個');
  assert.equal(mgr.active.id, 'factory-singing');

  const crash = store.duplicate('factory-speech', '套用後故障');
  client.faultOnPreset = '套用後故障';
  await assert.rejects(mgr.apply(crash.id), (e) => e.rollback && e.rollback.reason === 'health_fault');
  assert.equal(client.preset, 'factory-singing');
  assert.equal(store.readState().lastGood, 'factory-singing', '失敗的不會變成最後良好');
  assert.deepEqual(events.filter(([n]) => n === 'rollback').length, 2);
});

test('套用：上一個也失敗 → 用最後良好；都失敗回報 rollback_failed', async () => {
  const { store } = tmpStore();
  const client = new FakeClient();
  const mgr = new ProfileManager({ store, client, settleMs: 0, timers: immediate });
  await mgr.apply('factory-singing-heavy-reverb');
  // 模擬：記憶體中的「上一個」被改壞（例如外部修改）→ 回退時改用最後良好檔
  mgr.active = { ...mgr.active, name: '壞掉的上一個' };
  client.rejectPreset = '壞掉的上一個';
  const x = store.duplicate('factory-speech', '新的也壞');
  const origReject = client.rejectPreset;
  client.request = (async function wrap(orig, cmd, args) {
    if (cmd === 'apply_preset' && (args.preset.name === '新的也壞' || args.preset.name === origReject)) {
      const e = new Error('rejected');
      e.code = 'bad_request';
      throw e;
    }
    return orig.call(client, cmd, args);
  }).bind(null, FakeClient.prototype.request);
  const got = [];
  mgr.on('recovered', (e) => got.push(e.id));
  await assert.rejects(mgr.apply(x.id));
  assert.deepEqual(got, ['factory-singing-heavy-reverb']);
  assert.equal(client.preset, 'factory-singing-heavy-reverb');
  // 全部都拒絕
  client.request = async (cmd) => { if (cmd === 'apply_preset') throw new Error('nope'); return {}; };
  let failed = false;
  mgr.on('rollback_failed', () => { failed = true; });
  await assert.rejects(mgr.apply('factory-speech'));
  assert.ok(failed);
});

test('臨時變化：分段平滑加上去，再平滑回到 Profile 的值', async () => {
  const { store } = tmpStore();
  const client = new FakeClient();
  const mgr = new ProfileManager({ store, client, settleMs: 0, timers: immediate, rampStepMs: 40 });
  await mgr.apply('factory-singing');
  const ri = client.effects.findIndex((e) => e.type === 'reverb');
  const base = client.effects[ri].params.mix;
  client.calls = [];
  await mgr.setOverride('chorus', [{ type: 'reverb', add: { mix: 0.1 } }], { rampMs: 400 });
  const mixes = client.calls.filter((c) => c.cmd === 'set_effect' && c.args.index === ri).map((c) => c.args.params.mix);
  assert.equal(mixes.length, 10, '400 ms ÷ 40 ms = 10 段');
  for (let i = 1; i < mixes.length; i += 1) assert.ok(mixes[i] > mixes[i - 1], '單調上升');
  assert.ok(Math.abs(mixes[mixes.length - 1] - (base + 0.1)) < 1e-9);
  // 開關型：idle gate
  const gi = client.effects.findIndex((e) => e.type === 'gate');
  await mgr.setOverride('idle', [{ type: 'gate', enabled: true, set: { thresholdDb: -50 } }], { rampMs: 80 });
  assert.equal(client.effects[gi].enabled, true);
  client.calls = [];
  await mgr.clearOverride('chorus', { rampMs: 200 });
  await mgr.clearOverride('idle', { rampMs: 40 });
  assert.ok(Math.abs(client.effects[ri].params.mix - base) < 1e-9, '回到 Profile 的值');
  assert.equal(client.effects[gi].enabled, false, '噪音門回到 Profile 的關閉狀態');
  assert.deepEqual(mgr.activeOverrides(), []);
});

test('序列化：輸出是人看得懂的 JSON，且可原樣讀回', () => {
  const { store } = tmpStore();
  const p = store.get('factory-singing');
  delete p.readOnly;
  const text = serializeProfile(p);
  assert.ok(text.split('\n').length > 20, '有縮排');
  const back = parseProfileText(text).profile;
  assert.deepEqual(back.chain, p.chain);
  assert.equal(toEnginePreset(back).format, 'elitesand-vocal-chain');
});
