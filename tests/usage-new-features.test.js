'use strict';

/**
 * 匿名日彙總 2.6.0 新增欄位（EULA §7.9(a)(b)(d)(m)）：Live Stage、人聲混音、演唱收藏卡。
 * 每一項都從真正的觸發點走到「本機累積的計數」，不只比對原始碼字串。
 */
require('./helpers/isolated-data').isolateThisProcess();

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const fields = require('../server/services/telemetry-fields');
const telemetryModule = require('../server/services/usage-telemetry');
const { createLiveStage } = require('../electron/live-stage');
const cards = require('../server/routes/practice-cards');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const HOSTILE = 'C:\\Users\\kaito\\某首歌.mp3 https://example.test/x';
const settle = () => new Promise((resolve) => setImmediate(resolve));

function collector(eulaVersion = '2.6.0', enabled = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-260-'));
  const sent = [];
  const telemetry = telemetryModule.createUsageTelemetry({
    config: { anonymousUsageEnabled: enabled, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
    dataDir: dir, now: () => new Date('2026-12-26T12:00:00.000Z'), randomBytes: () => Buffer.alloc(32, 7),
    appVersion: eulaVersion === '2.7.0' ? '1.4.2' : '1.4.0', eulaAccepted: () => true, eulaAcceptedVersion: () => eulaVersion,
    firstSeenSeedMs: () => 0, log: { warn() {} },
    fetch: async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, status: 202 }; },
  });
  return {
    telemetry,
    async counters() {
      await settle();
      await telemetry.flushPending({ force: true });
      const last = sent.filter((body) => body.counters).at(-1);
      const { 'install.age.d0': _age, ...rest } = last ? last.counters : {};
      return rest;
    },
    cleanup() { fs.rmSync(dir, { recursive: true }); },
  };
}

test('2.7.0 新增四項只記當日有無，舊同意、停用、任意名稱及自訂舞台代號一律不收', async () => {
  const flags = ['alert_design', 'youtube_alert', 'vocal_harmony', 'custom_stage'];
  for (const [version, enabled, allowed] of [['2.6.0', true, false], ['2.7.0', false, false], ['2.7.0', true, true]]) {
    const c = collector(version, enabled);
    try {
      for (const flag of flags) {
        for (let i = 0; i < 3; ++i) assert.equal(c.telemetry.recordFeature(flag), allowed);
        assert.equal(c.telemetry.recordFeature(flag + HOSTILE), false);
      }
      assert.equal(c.telemetry.recordPanelReport({ scene: 'custom' }), false);
      assert.equal(c.telemetry.recordPanelReport({ scene: 'local-0123456789abcdef01234567' }), false);
      assert.deepEqual(await c.counters(), allowed ? Object.fromEntries(flags.map(name => ['feature.' + name, 1])) : {});
    } finally { c.cleanup(); }
  }
  const terms = read('EULA.txt').replace(/\s+/g, ' ');
  for (const s of ['自 2.7.0 起', '各自只記有無', 'Starting with version 2.7.0', 'four items is a yes/no flag']) {
    assert.ok(terms.includes(s), s);
  }
});

const newKeys = fields.ALLOWED_KEYS.filter((key) => fields.disclosedSince(key) === '2.6.0');

test('2.6.0 的欄位：同意 2.5.0 時一個都不收，同意 2.6.0 才收', async () => {
  assert.equal(newKeys.length, 7 + 7 + 15 + (2 + 5) + (2 + 10) + (2 + 8));
  for (const [version, expected] of [['2.5.0', false], ['2.6.0', true]]) {
    const c = collector(version);
    try {
      for (const feature of ['live_stage','live_stage_output','vocal_mixer','vocal_obs','card_open','card_drop','card_show'])
        c.telemetry.recordFeature(feature);
      for (const incident of fields.PANEL_REPORTED_INCIDENTS) c.telemetry.recordPanelReport({ incident });
      for (const scene of fields.STAGE_SCENES) c.telemetry.recordPanelReport({ scene });
      const counts = Object.fromEntries(newKeys.map(key => [key, 1]));
      for (const family of ['stage','mixer','carddrop']) {
        const report = (ok,code) => family === 'carddrop'
          ? c.telemetry.recordOutcome(family,ok,code) : c.telemetry.recordPanelReport({family,ok,code});
        report(true);
        for (const code of fields.ERROR_CODES[family]) report(false,code);
        counts[family + '.attempt'] = 1 + fields.ERROR_CODES[family].length;
      }
      assert.deepEqual(await c.counters(), expected ? counts : {}, version);
    } finally { c.cleanup(); }
  }
});

test('面板回報：成敗是次數，事故與舞台是當日布林；清單以外的值進不來', async () => {
  const c = collector();
  try {
    for (let i = 0; i < 2; i++) {
      c.telemetry.recordPanelReport({ family: 'stage', ok: false, code: 'timeout', title: HOSTILE });
      c.telemetry.recordPanelReport({ incident: 'mixer_dropout' });
      c.telemetry.recordPanelReport({ scene: 'studio' });
    }
    c.telemetry.recordPanelReport({ family: 'stage', ok: false, code: HOSTILE });
    for (const bad of [null, 'x', [], {}, { family: 'import', ok: true }, { family: 'carddrop', ok: true },
      { family: 'stage' }, { family: 'stage', ok: 'yes' }, { incident: 'player_error' }, { incident: HOSTILE },
      { scene: HOSTILE }, { scene: 'tour' }, { scene: ['noel'] }, { family: '__proto__', ok: true }]) {
      assert.equal(c.telemetry.recordPanelReport(bad), false, JSON.stringify(bad));
    }
    assert.deepEqual(await c.counters(), {
      'stage.attempt': 3, 'stage.fail.timeout': 2, 'stage.fail.other': 1,
      'incident.mixer_dropout': 1, 'stage.scene.studio': 1,
    });
  } finally { c.cleanup(); }
  const handler = read('server/routes/socket-handler.js');
  const gate = handler.indexOf("if (socket.clientType === 'controller') {");
  assert.ok(gate > 0 && handler.indexOf("socket.on('usage:report'") > gate, '只在桌面面板的區塊收');
});

test('舞台清單與導播台一致；文字PV 的每個版位都記得到', () => {
  const sandbox = {};
  vm.runInNewContext(`${/const places=\{[\s\S]*?\n\};/.exec(read('live-stage/engine/sets.js'))[0]}\nresult=places;`, sandbox);
  const stages = Object.keys(sandbox.result).filter((id) => id !== 'tour').sort();
  assert.deepEqual([...fields.STAGE_SCENES].sort(), stages);
  const dashboard = read('cloudflare/usage-worker/src/index.ts');
  for (const id of stages) assert.ok(dashboard.includes(`${id}: '${sandbox.result[id]}'`), `儀表板缺舞台名稱 ${id}`);
  for (const value of ['sides', 'full', 'bottom']) {
    assert.ok(read('public/js/lyric-template-defaults.js').includes(`'${value}'`));
    assert.ok(fields.pvSettingKeys({ jizuraPlacement: value }).includes(`pv.placement.${value}`), value);
  }
});

test('儀表板替每一個新欄位都準備了中文名稱', () => {
  const dashboard = read('cloudflare/usage-worker/src/index.ts');
  const names = newKeys.map((key) => key.split('.').at(-1)).filter((name) => !['attempt', 'ok'].includes(name));
  for (const name of [...names, ...fields.OUTCOME_FAMILIES]) {
    assert.match(dashboard, new RegExp(`\\b${name}: '[^']+'`), name);
  }
});

// ── Live Stage：桌面程式 ─────────────────────────────────────────────────────

function stage({ recover, start } = {}) {
  const child = Object.assign(new EventEmitter(), { connected: true, pid: 7, send() {}, kill() {} });
  const usage = [];
  const desk = createLiveStage({
    app: { isPackaged: true }, platform: 'win32', timeout: 20, recover, start: start || (() => child),
    notify: (message) => { if (message.type === 'usage') { const { type, ...rest } = message; usage.push(rest); } },
  });
  return { child, desk, usage };
}

test('Live Stage：成功、正常關閉、準備好之前自己關掉', async () => {
  const ok = stage();
  ok.desk.open();
  ok.child.emit('message', { type: 'ready' });
  ok.child.emit('message', { type: 'ready' });
  const closed = ok.desk.close();
  ok.child.emit('exit', 0);
  await closed;
  assert.deepEqual(ok.usage, [{ ok: true }]);

  const early = stage();
  early.desk.open();
  const done = early.desk.close();
  early.child.emit('exit', 0);
  await done;
  assert.deepEqual(early.usage, [], '使用者自己關掉不算失敗，也不算嘗試');

  const window = stage();
  window.desk.open();
  window.child.emit('message', { type: 'ready' });
  window.child.emit('exit', 0);
  await settle();
  assert.deepEqual(window.usage, [{ ok: true }], '直接關導播台視窗是正常結束');
});

test('Live Stage：每種開啟失敗各記一次，代碼都在封閉清單', async () => {
  const seen = [];
  const run = async (options, act) => {
    const s = stage(options);
    s.desk.open();
    await act(s);
    await settle();
    seen.push(...s.usage);
  };
  await run({ start() { throw Error(HOSTILE); } }, () => {});
  for (const code of ['busy', 'startup']) {
    await run({}, ({ child }) => { child.emit('message', { type: 'failed', code }); child.emit('exit', 1); });
  }
  await run({}, ({ child }) => child.emit('exit', 1));
  await run({}, ({ child }) => { child.pid = undefined; child.emit('error', Error(HOSTILE)); });
  await run({}, async ({ child }) => { await new Promise((r) => setTimeout(r, 60)); child.emit('exit', 1); });
  assert.deepEqual(seen, ['startup', 'busy', 'startup', 'crashed', 'startup', 'timeout'].map((code) => ({ ok: false, code })));
  for (const { code } of seen) assert.ok(fields.ERROR_CODES.stage.includes(code), code);
});

test('Live Stage：使用中當掉、顯示卡出錯、VTS 沒還原各記一次事故', async () => {
  const s = stage({ recover: async () => { throw Error('pending'); } });
  s.desk.open();
  s.child.emit('message', { type: 'ready' });
  s.child.emit('message', { type: 'stage-placement-owned' });
  for (let i = 0; i < 3; i++) s.child.emit('message', { type: 'stage-log', event: 'gpu-error', data: { reason: 'crashed' } });
  s.child.emit('message', { type: 'stage-log', event: 'renderer-gone', data: { target: 'desk', reason: 'crashed' } });
  s.child.emit('exit', 1);
  await settle();
  assert.deepEqual(s.usage, [{ ok: true }, { incident: 'stage_gpu_error' }, { incident: 'stage_crashed' }, { incident: 'stage_restore_failed' }]);
  for (const { incident } of s.usage.slice(1)) assert.ok(fields.PANEL_REPORTED_INCIDENTS.includes(incident));
});

// ── 面板 ─────────────────────────────────────────────────────────────────────

test('面板共用函式：事故與舞台同一天只送一次、沒連上不送、只送固定欄位', () => {
  const sent = [];
  let connected = false;
  const context = { window: { addEventListener() {} }, document: { getElementById: () => null },
    SocketClient: { connected: () => connected, send: (event, data) => { sent.push([event, JSON.parse(JSON.stringify(data))]); return true; } } };
  vm.runInNewContext(read('public/js/usage-telemetry-settings.js'), context);
  const usage = context.window.UsageFeatures;
  usage.scene('noel');
  usage.outcome('stage', true);
  assert.deepEqual(sent, []);
  connected = true;
  for (let i = 0; i < 2; i++) { usage.scene('noel'); usage.incident('mixer_dropout'); usage.report('live_stage'); usage.outcome('mixer', false, 'timeout'); }
  usage.scene('local-0123456789abcdef01234567');
  usage.scene('local-1123456789abcdef01234567');
  usage.scene('custom');
  usage.outcome('stage', true, 'ignored');
  assert.deepEqual(sent, [
    ['usage:report', { scene: 'noel' }], ['usage:report', { incident: 'mixer_dropout' }], ['usage:feature', { name: 'live_stage' }],
    ['usage:report', { family: 'mixer', ok: false, code: 'timeout' }], ['usage:report', { family: 'mixer', ok: false, code: 'timeout' }],
    ['usage:report', { family: 'stage', ok: true }],
  ]);
});

test('Live Stage 面板：舞台與輸出只在真的播歌時記', async () => {
  let status, playing = false;
  const log = [];
  const usage = { report: (n) => log.push(n), scene: (n) => log.push('scene:' + n), incident: (n) => log.push('incident:' + n),
    outcome: (...a) => log.push(a.filter((x) => x !== undefined).join(':')) };
  const track = { id: 'a', entryId: '1', title: 'x', duration: 60, lyrics: '', parsedLyrics: [{ time: 1000, text: 'la', words: [] }] };
  const shell = { liveStageSupported: true, liveStage: async () => null, sendStageClock() {}, onLiveStageStatus(fn) { status = fn; return () => {}; } };
  const PinAuth = { fetchWithPin: async () => ({ ok: true, json: async () => ({ ok: true, bpm: 120, beats: [1], energy: [1, 1], energyRate: 1 }) }) };
  const window = { ElitesandShell: shell, UsageFeatures: usage, addEventListener() {}, VKState: { getCurrentTrack: () => track },
    AppShared: { state: { currentOffsetMs: 0 }, isPlaying: () => playing, getPlaybackPositionMs: () => 0, getPlaybackRate: () => 1 } };
  vm.runInNewContext(read('public/js/app-live-stage.js'), { window, PinAuth, AppShared: window.AppShared, VKState: window.VKState,
    document: { hidden: false, addEventListener() {} }, console, AbortController, queueMicrotask, clearTimeout, clearInterval,
    setInterval: () => 1, setTimeout: () => 1, SharedUtils: { parseLrcLyrics: () => [] } });
  const preview = { type: 'preview', preview: { scene: 'tidal', output: true } };
  status({ type: 'usage', ok: true });
  status({ type: 'usage', ok: false, code: 'timeout' });
  status({ type: 'usage', incident: 'stage_crashed' });
  assert.deepEqual(log.splice(0), ['live_stage', 'stage:true', 'stage:false:timeout', 'incident:stage_crashed']);
  status(preview);
  status({ phase: 'waiting', active: true });
  for (let i = 0; i < 10; i++) await settle();
  status(preview);
  assert.deepEqual(log, [], '還沒播歌不記');
  playing = true;
  status(preview);
  status({ type: 'preview', preview: { scene: '', output: false } });
  assert.deepEqual(log, ['scene:tidal', 'live_stage_output']);
});

test('混音啟動：成功、真正的失敗會記；沒選麥克風、取消、操作衝突不算失敗', () => {
  const source = read('public/js/vocal-desk.js');
  const block = source.slice(source.indexOf('  const notFailures'), source.indexOf('  async function startExclusive'));
  const log = [];
  const context = { window: { UsageFeatures: { report: (n) => log.push(n), incident: (n) => log.push(n), outcome: (f, ok, code) => log.push([ok, code]) } } };
  vm.runInNewContext(`${block};launch=recordLaunch;fault=recordFault;`, context);
  context.launch();
  assert.deepEqual(log.splice(0), ['vocal_mixer', [true, undefined]]);
  for (const code of [undefined, 'cancelled', 'busy', 'bad_request', 'invalid_state', 'unsupported']) context.launch(Object.assign(Error(HOSTILE), { code }));
  assert.deepEqual(log, []);
  for (const code of ['engine_missing', 'device_error', 'device_probe_unavailable', 'engine_exited', 'timeout']) context.launch({ code });
  const codes = log.splice(0).map(([ok, code]) => { assert.equal(ok, false); return code; });
  assert.deepEqual(codes, ['engine_missing', 'device_error', 'device_scan', 'not_running', 'timeout']);
  for (const code of codes) assert.ok(fields.ERROR_CODES.mixer.includes(code), code);
  for (const reason of ['device_scan','input_open','output_open','bridge_busy','exclusive_unavailable']) {
    context.launch({ code:'device_error', deviceReason:reason, message:HOSTILE });
    assert.deepEqual(log.splice(0), [[false, reason]]);
    assert.ok(fields.ERROR_CODES.mixer.includes(reason), reason);
  }
  context.launch({ code:'device_error', deviceReason:HOSTILE });
  context.launch({ code:HOSTILE });
  assert.deepEqual(log.splice(0), [[false, 'device_error'], [false, 'other']]);
  for (const reason of ['input_device_lost', 'input_stalled', 'output_device_lost', 'output_stalled', 'xrun_burst', HOSTILE, undefined]) context.fault(reason);
  assert.deepEqual(log, ['mixer_input_lost', 'mixer_input_lost', 'mixer_output_lost', 'mixer_output_lost', 'mixer_dropout', 'mixer_stopped', 'mixer_stopped']);
});

// ── 演唱收藏卡：伺服器自己記 ─────────────────────────────────────────────────

/** 暫時把 singleton 的記錄函式換成收集器 */
function spy(t) {
  const log = [];
  for (const name of ['recordFeature', 'recordOutcome']) {
    const original = telemetryModule[name];
    telemetryModule[name] = (...args) => { log.push(args); return true; };
    t.after(() => { telemetryModule[name] = original; });
  }
  return log;
}

test('發卡：成功、各種失敗的分類；查詢與關閉不算，失敗不帶訊息', async (t) => {
  const log = spy(t);
  let handler;
  let next;
  const drops = { handle: async () => { if (next instanceof Error) throw next; return next; } };
  cards.mountPracticeCardRoutes({ get() {}, delete() {}, put() {}, use() {},
    post(route, ...fns) { if (route.includes('drop/:action')) handler = fns.at(-1); } }, () => ({}), drops);
  const call = async (action, value) => {
    next = value;
    let status = 200;
    const res = { set() {}, json: () => status, status(code) { status = code; return this; }, sendStatus: (code) => code };
    await handler({ is: () => true, params: { action }, body: {} }, res);
    return status;
  };
  await call('publish', { state: 'active' });
  await call('publish', { state: 'closed' });
  await call('lookup', { state: 'active' });
  await call('close', Object.assign(Error('x'), { status: 502 }));
  assert.deepEqual(log.splice(0), [['recordFeature', 'card_drop'], ['recordOutcome', 'carddrop', true]].map(([, ...args]) => args));
  const cases = [[{ status: 401 }, 'auth'], [{ status: 409 }, 'stopped'], [{ status: 413 }, 'too_large'], [{ status: 429 }, 'limited'],
    [{ status: 502 }, 'service'], [{ status: 400 }, 'other'], [{ name: 'TimeoutError' }, 'timeout'], [{ cause: { code: 'ENOTFOUND' } }, 'network'], [{}, 'other']];
  for (const [props, code] of cases) {
    assert.equal(await call('publish', Object.assign(Error(HOSTILE), props)), props.status || 502);
    assert.deepEqual(log.splice(0), [['carddrop', false, code]]);
    assert.ok(fields.ERROR_CODES.carddrop.includes(code), code);
  }
});

test('開卡與觀眾秀卡：真的發生才記，開卡失敗不記', (t) => {
  const log = spy(t);
  const socket = Object.assign(new EventEmitter(), { id: 's', clientType: 'controller' });
  const store = { open(id) { if (id !== 'a') throw Error('找不到'); return { id, spec: {} }; } };
  cards.registerPracticeCards({ to: () => ({ emit() {} }) }, socket, () => store);
  const replies = [];
  socket.emit('practice-card:open', { id: 'missing' }, (reply) => replies.push(reply.ok));
  assert.deepEqual(log, []);
  socket.emit('practice-card:open', { id: 'a' }, (reply) => replies.push(reply.ok));
  assert.deepEqual(replies, [false, true]);
  assert.deepEqual(log.splice(0), [['card_open']]);

  let ops;
  const io = { to: () => ({ emit() {} }) };
  cards.attachShows(io, { playState: {} }, { owner: () => null }, () => ({ summary: () => ({ settings: {} }) }),
    (options) => { ops = options; return { tick() {}, snapshot: () => ({}) }; });
  ops.present({ session: 'x', card: { spec: {} }, settings: {}, displayName: 'v', duration: 4000 }, () => {});
  assert.deepEqual(log, [], '還沒在 OBS 顯示不算');
  ops.readyToShow('x');
  assert.deepEqual(log, [['card_show']]);
});

test('EULA 2.6.0 中英文都揭露新欄位與不收的內容', () => {
  const eula = read('EULA.txt').replace(/\s+/g, ' ');
  for (const text of ['開啟 Live Stage、啟動人聲混音與 發放演唱收藏卡的嘗試', '混音是否送進 OBS，以及演唱收藏卡的開卡、發放與 觀眾秀卡',
    '麥克風中斷、輸出裝置中斷、連續斷音或引擎停止', '(m) 自本版（2.6.0）起', '麥克風等音訊裝置的名稱、混音設定',
    'opening Live Stage, starting the vocal mixer, and issuing performance collectible cards', 'whether its mix reached OBS',
    'microphone loss, output device loss, repeated audio dropouts, or engine stops', '(m) From this version (2.6.0)',
    'microphones or other audio devices, mixer settings, audio content']) assert.ok(eula.includes(text), text);
});
