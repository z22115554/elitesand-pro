'use strict';

/**
 * 匿名日彙總 2.4.0 新增欄位（EULA §7.9(b)(e)(i)～(l)）的測試。
 *
 * 守的是三件事：
 * 1. 每個新的記錄點只會產生白名單裡的 key，而且白名單與接收端逐字一致；
 * 2. 錯誤分類只看結構化代碼，任何訊息原文、路徑、網址都只會變成 other；
 * 3. 統計關閉、或使用者同意的 EULA 還不到 2.4.0 時，新欄位一個都不收。
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const fields = require('../server/services/telemetry-fields');
const { createUsageTelemetry, parseGpuClass } = require('../server/services/usage-telemetry');

const HOSTILE = 'C:\\Users\\kaito\\Music\\某首歌.mp3 https://youtu.be/abc ENOENT spawn yt-dlp';

function tick() {
  return new Promise((resolve) => setImmediate(resolve));
}

/** 用假 fetch 收集送出的日彙總；回傳 telemetry 與「目前本機累積的計數」讀取器 */
function harness({ eulaVersion = '2.4.0', enabled = true, now = '2026-11-29T12:00:00.000Z', firstSeenSeedMs } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-'));
  const requests = [];
  const clock = { value: new Date(now) };
  const telemetry = createUsageTelemetry({
    config: { anonymousUsageEnabled: enabled, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
    dataDir: dir,
    now: () => clock.value,
    randomBytes: () => Buffer.alloc(32, 7),
    appVersion: '1.4.0',
    eulaAccepted: () => true,
    eulaAcceptedVersion: () => eulaVersion,
    firstSeenSeedMs: firstSeenSeedMs || (() => 0),
    log: { warn() {} },
    fetch: async (url, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: true, status: 202 };
    },
  });
  if (!enabled) telemetry.setEnabled(false);
  return {
    dir,
    clock,
    telemetry,
    requests,
    async counters() {
      await tick();
      await telemetry.flushPending({ force: true });
      await tick();
      const daily = requests.filter((body) => body && body.counters);
      return daily.length ? daily[daily.length - 1].counters : {};
    },
    pendingOnDisk() {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, 'usage-telemetry.json'), 'utf8')).pending;
      } catch (_) { return {}; }
    },
    cleanup() { fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

function assertAllWhitelisted(counters) {
  for (const key of Object.keys(counters)) assert.ok(fields.isAllowedKey(key), `不在白名單的 key：${key}`);
}

// ── 白名單本身 ────────────────────────────────────────────────────────────

test('新欄位都在白名單裡，且與接收端 validation.ts 逐字一致', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'cloudflare', 'usage-worker', 'src', 'validation.ts'), 'utf8');
  const match = source.match(/ALLOWED_COUNTER_KEYS[^=]*=\s*new Set\(\s*(\[[\s\S]*?\])\s*\)/);
  assert.ok(match, '在 worker 找不到 ALLOWED_COUNTER_KEYS');
  const workerKeys = JSON.parse(match[1]);
  assert.deepStrictEqual(workerKeys.slice().sort(), fields.ALLOWED_KEYS.slice().sort());

  const expected = [
    ...fields.UPDATE_FAILURE_CODES.map((code) => `update.fail.${code}`),
    'update.recovered', 'update.recovery_failed', 'update.full_installer_required',
    'startup.clean', 'startup.unclean',
    'dep.ytdlp_ok', 'dep.ytdlp_missing', 'dep.ytdlp_timeout', 'dep.ytdlp_error',
    'dep.ffmpeg_ok', 'dep.ffmpeg_missing', 'dep.ffmpeg_timeout', 'dep.ffmpeg_error',
  ];
  for (const key of expected) assert.ok(workerKeys.includes(key), `接收端缺少 ${key}`);
  // 直播安全鎖與直播預檢已停用：相關欄位不可再出現在白名單
  for (const key of ['update.blocked_by_live_lock', 'lock.auto_release', 'lock.manual_release', 'feature.live_preflight']) {
    assert.ok(!fields.ALLOWED_KEYS.includes(key) && !workerKeys.includes(key), `已停用的欄位不可留在白名單：${key}`);
  }
  for (const key of fields.ALLOWED_KEYS) assert.ok(/^[a-z0-9_.+-]+$/.test(key), `欄位名稱含不允許的字元：${key}`);
});

test('2.4.0 新欄位各自登記揭露版本，舊欄位不受影響', () => {
  for (const key of ['update.fail.download', 'update.recovered', 'startup.clean', 'startup.unclean',
    'dep.ytdlp_timeout', 'dep.ffmpeg_error']) {
    assert.strictEqual(fields.disclosedSince(key), '2.4.0', key);
    assert.strictEqual(fields.isDailyBooleanKey(key), true, `${key} 是當日布林`);
  }
  for (const key of ['update.ok', 'update.failed', 'dep.ytdlp_ok', 'dep.ytdlp_missing', 'feature.pitch_shift']) {
    assert.strictEqual(fields.disclosedSince(key), null, `${key} 是 1.6.0 就有的欄位`);
  }
});

// ── 更新與啟動健康度 ────────────────────────────────────────────────────────

test('更新失敗分類只認封閉代碼，訊息原文、路徑、網址一律變成 other', async () => {
  assert.strictEqual(fields.updateFailureCode('verify'), 'verify');
  assert.strictEqual(fields.updateFailureCode('VERIFY'), 'other', '不做大小寫猜測');
  assert.strictEqual(fields.updateFailureCode(HOSTILE), 'other');
  assert.strictEqual(fields.updateFailureCode({ code: 'verify' }), 'other');

  const h = harness();
  try {
    h.telemetry.recordUpdateFailure(HOSTILE);
    h.telemetry.recordUpdateMarker({ ok: false, code: HOSTILE, recovery: HOSTILE, appliedAt: '2026-11-28T00:00:00Z' });
    const counters = await h.counters();
    assert.deepStrictEqual(counters, { 'update.fail.other': 1, 'install.age.d0': 1 });
    const serialised = JSON.stringify(h.requests);
    for (const leak of ['Users', 'youtu', '.mp3', 'ENOENT', 'appliedAt', '2026-11-28']) {
      assert.ok(!serialised.includes(leak), `不得送出 ${leak}`);
    }
  } finally { h.cleanup(); }
});

test('更新結果標記：失敗分類、自動還原、需要修復各自記成當日布林', async () => {
  const h = harness();
  try {
    h.telemetry.recordUpdateMarker({ ok: false, code: 'disk_full' });
    h.telemetry.recordUpdateMarker({ ok: false, recovery: 'recovered' });
    h.telemetry.recordUpdateMarker({ ok: false, recovery: 'repair' });
    h.telemetry.recordUpdateMarker({ ok: true, code: 'apply' }); // 成功時的 code 不算失敗
    h.telemetry.recordUpdateEvent('full_installer_required');
    h.telemetry.recordUpdateEvent('blocked_by_live_lock'); // 已停用的分類不收
    h.telemetry.recordUpdateEvent('../../evil');
    const counters = await h.counters();
    assertAllWhitelisted(counters);
    assert.strictEqual(counters['update.fail.disk_full'], 1);
    assert.strictEqual(counters['update.recovered'], 1);
    assert.strictEqual(counters['update.recovery_failed'], 1);
    assert.strictEqual(counters['update.full_installer_required'], 1);
    assert.ok(!('update.blocked_by_live_lock' in counters), '直播安全鎖已停用，不記暫緩');
    assert.ok(!('update.fail.apply' in counters), '成功的更新不得記失敗分類');
  } finally { h.cleanup(); }
});

test('consumeUpdateResultMarker 把標記檔的封閉欄位交給記錄端，其他欄位不帶', () => {
  const updater = require('../server/services/app-updater-v2');
  const runner = require('../server/services/app-updater-runner-v2');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-marker-'));
  try {
    fs.writeFileSync(path.join(root, runner.UPDATE_RESULT_MARKER_NAME), JSON.stringify({
      ok: false, code: 'verify', recovery: 'recovered', appliedAt: '2026-01-01T00:00:00.000Z', extra: HOSTILE,
    }));
    const markers = [];
    updater.consumeUpdateResultMarker({
      targetRoot: root,
      usageTelemetry: { recordUpdateResult() {}, recordUpdateMarker: (marker) => markers.push(marker) },
    });
    assert.deepStrictEqual(markers, [{ ok: false, code: 'verify', recovery: 'recovered' }]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('runner 寫的標記檔只帶封閉分類，夾帶的任意字串一律丟掉', () => {
  const runner = require('../server/services/app-updater-runner-v2');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-runner-'));
  try {
    const read = () => JSON.parse(fs.readFileSync(path.join(root, runner.UPDATE_RESULT_MARKER_NAME), 'utf8'));
    runner.writeUpdateResultMarker(root, false, { code: HOSTILE, recovery: HOSTILE });
    assert.deepStrictEqual(Object.keys(read()).sort(), ['appliedAt', 'ok']);
    runner.writeUpdateResultMarker(root, false, { code: 'disk_full', recovery: 'repair' });
    assert.strictEqual(read().code, 'disk_full');
    assert.strictEqual(read().recovery, 'repair');
    runner.writeUpdateResultMarker(root, true, { code: 'apply' });
    assert.ok(!('code' in read()), '成功時不寫失敗分類');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }

  // 還原保護與 runner 都在 app 外面跑：不能多出任何網路呼叫或新的 require
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'app-updater-runner-v2.js'), 'utf8');
  const requires = [...new Set([...source.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]))].sort();
  assert.deepStrictEqual(requires, ['child_process', 'crypto', 'fs', 'path']);
  assert.ok(!/fetch\(|https?\.request|net\.connect/.test(source), 'runner 不得連網');
});

test('runner 的每個失敗出口都寫對應的封閉分類（磁碟滿只看 error.code）', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'app-updater-runner-v2.js'), 'utf8');
  assert.ok(source.includes("return error && error.code === 'ENOSPC' ? 'disk_full' : fallback;"), '磁碟滿只看 error.code');
  assert.ok(source.includes("writeUpdateResultMarker(plan.targetRoot, false, { code: failureCodeFor(error, 'apply') })"));
  assert.ok(source.includes("writeUpdateResultMarker(plan.targetRoot, journal.phase === 'committed', { recovery: 'recovered' })"));
  assert.ok(source.includes("writeUpdateResultMarker(plan.targetRoot, false, { recovery: 'repair' })"));
});

test('接受更新的每個失敗點都對應到一個封閉分類（假的下載與更新程式）', async () => {
  const crypto = require('crypto');
  const { createStartupIncrementalUpdateExecutor } = require('../server/services/startup-incremental-update');
  const plan = Object.freeze({
    planId: 'stable-1.4.0-1.4.1-p1',
    delivery: 'incremental',
    targetVersion: '1.4.1',
    artifact: { sha256: crypto.createHash('sha256').update('zip').digest('hex'), size: 3 },
  });
  const goodArtifact = async () => ({ buffer: Buffer.from('zip'), sha256: plan.artifact.sha256, size: 3 });
  async function outcome(overrides) {
    const calls = [];
    const telemetry = {
      recordUpdateFailure: (code) => calls.push(`fail:${code}`),
      recordUpdateEvent: (name) => calls.push(name),
    };
    const executor = createStartupIncrementalUpdateExecutor({
      verifyPlan: () => ({ ok: true, plan }),
      downloadArtifact: goodArtifact,
      updater: { prepareAndLaunchUpdate: async () => ({ launched: true }) },
      telemetry,
      ...overrides,
    });
    const result = await executor.accept(plan);
    return { calls, result };
  }

  assert.deepStrictEqual((await outcome({})).calls, [], '成功不記失敗');
  assert.deepStrictEqual((await outcome({ verifyPlan: () => ({ ok: false }) })).calls, ['fail:verify']);
  assert.deepStrictEqual((await outcome({
    downloadArtifact: async () => { throw Object.assign(new Error(HOSTILE), { updateFailure: 'download' }); },
  })).calls, ['fail:download']);
  assert.deepStrictEqual((await outcome({
    downloadArtifact: async () => { throw new Error(HOSTILE); },
  })).calls, ['fail:other'], '沒有結構化分類的錯誤是 other，不看訊息');
  assert.deepStrictEqual((await outcome({
    downloadArtifact: async () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); },
  })).calls, ['fail:disk_full']);
  assert.deepStrictEqual((await outcome({
    downloadArtifact: async () => ({ buffer: Buffer.from('zip'), sha256: '0'.repeat(64), size: 3 }),
  })).calls, ['fail:verify']);
  assert.deepStrictEqual((await outcome({
    updater: { prepareAndLaunchUpdate: async () => ({ launched: false, failure: 'launch', reason: HOSTILE }) },
  })).calls, ['fail:launch']);
  assert.deepStrictEqual((await outcome({
    updater: { prepareAndLaunchUpdate: async () => ({ prepared: false, needsFull: true, reason: HOSTILE }) },
  })).calls, ['full_installer_required']);
  assert.deepStrictEqual((await outcome({
    updater: { needsInstallerGeneration: () => true, prepareAndLaunchUpdate: async () => ({ launched: true }) },
  })).calls, ['full_installer_required']);
  assert.deepStrictEqual((await outcome({
    updater: { prepareAndLaunchUpdate: async () => ({ prepared: false, busy: true }) },
  })).calls, [], '已有更新在跑不算失敗');
  // 記錄端壞掉也不能影響回傳值
  const broken = await outcome({
    verifyPlan: () => ({ ok: false }),
    telemetry: { recordUpdateFailure() { throw new Error('boom'); }, recordUpdateEvent() { throw new Error('boom'); } },
  });
  assert.strictEqual(broken.result.ok, false);
});

test('下載與準備階段的錯誤帶結構化分類，訊息照舊', async () => {
  const { downloadSignedIncrementalArtifact } = require('../server/services/signed-update-artifact');
  const { UPDATE_ARTIFACT_ORIGIN } = require('../server/services/update-policy');
  const crypto = require('crypto');
  const plan = {
    channel: 'stable', fromVersion: '0.9.9.7', targetVersion: '0.9.9.8', delivery: 'incremental',
    artifact: {
      url: `${UPDATE_ARTIFACT_ORIGIN}/artifacts/stable/0.9.9.7/0.9.9.8/update.zip`,
      sha256: crypto.createHash('sha256').update('abc').digest('hex'),
      size: 3,
    },
  };
  const stream = (text) => ({
    status: 200,
    headers: { get: () => null },
    body: new ReadableStream({ start(controller) { controller.enqueue(Buffer.from(text)); controller.close(); } }),
  });
  await assert.rejects(
    downloadSignedIncrementalArtifact(plan, { fetchImpl: async () => stream('xyz') }),
    (error) => error.updateFailure === 'verify' && /SHA-256/.test(error.message),
  );
  await assert.rejects(
    downloadSignedIncrementalArtifact(plan, { fetchImpl: async () => ({ status: 503 }) }),
    (error) => error.updateFailure === 'download',
  );
  await assert.rejects(
    downloadSignedIncrementalArtifact(plan, { fetchImpl: async () => { throw new Error('socket hang up'); } }),
    (error) => error.updateFailure === 'download',
  );
});

test('上次關閉狀態：正常／異常各記一個布林；第一次執行或偵測停用時不記', async () => {
  const h = harness();
  try {
    assert.strictEqual(h.telemetry.recordStartup({ firstRun: true, wasClean: true }), false);
    assert.strictEqual(h.telemetry.recordStartup({ disabled: true, wasClean: true }), false);
    assert.strictEqual(h.telemetry.recordStartup({ unavailable: true, wasClean: true }), false);
    assert.strictEqual(h.telemetry.recordStartup({ wasClean: true, previousCleanlyClosed: true }), true);
    assert.strictEqual(h.telemetry.recordStartup({ wasClean: false }), true);
    const counters = await h.counters();
    assert.strictEqual(counters['startup.clean'], 1);
    assert.strictEqual(counters['startup.unclean'], 1);
    assertAllWhitelisted(counters);
  } finally { h.cleanup(); }
});

// ── 統計關閉／尚未同意 2.4.0 ─────────────────────────────────────────────────

function recordEverythingNew(telemetry) {
  telemetry.recordUpdateFailure('download');
  telemetry.recordUpdateMarker({ ok: false, code: 'apply', recovery: 'repair' });
  telemetry.recordUpdateEvent('recovered');
  telemetry.recordStartup({ wasClean: false });
  telemetry.recordDependency('ytdlp', 'timeout');
  telemetry.recordDependency('ffmpeg', 'error');
}

test('統計關閉時，新的記錄點一個都不記、也不在本機累積', async () => {
  const h = harness({ enabled: false });
  try {
    recordEverythingNew(h.telemetry);
    await tick();
    await h.telemetry.flushPending({ force: true });
    assert.strictEqual(h.requests.length, 0);
    assert.deepStrictEqual(h.pendingOnDisk(), {});
  } finally { h.cleanup(); }
});

test('同意的 EULA 還不到 2.4.0：新欄位不收，舊欄位照常', async () => {
  const h = harness({ eulaVersion: '2.3.0' });
  try {
    recordEverythingNew(h.telemetry);
    h.telemetry.recordFeature('pitch_shift');
    h.telemetry.recordDependency('ytdlp', 'missing');
    const counters = await h.counters();
    assert.deepStrictEqual(counters, { 'feature.pitch_shift': 1, 'dep.ytdlp_missing': 1 });
  } finally { h.cleanup(); }
});

test('parseGpuClass 只接受白名單裡的兩段值，型號字串一律當成不知道', () => {
  assert.deepStrictEqual(parseGpuClass('nvidia:ge8g', 'win32', 'x64'), { vendor: 'nvidia', vram: 'ge8g' });
  assert.deepStrictEqual(parseGpuClass('NVIDIA GeForce RTX 3060:12GB', 'win32', 'x64'), { vendor: 'unknown', vram: 'unknown' });
  assert.deepStrictEqual(parseGpuClass('nvidia:12113', 'win32', 'x64'), { vendor: 'unknown', vram: 'unknown' });
  assert.deepStrictEqual(parseGpuClass(undefined, 'darwin', 'arm64'), { vendor: 'apple', vram: 'unknown' });
  assert.deepStrictEqual(parseGpuClass(undefined, 'win32', 'x64'), { vendor: 'unknown', vram: 'unknown' });
});

// ── 依賴檢查細分 ───────────────────────────────────────────────────────────

test('依賴檢查分類：找不到、逾時、其他，只看 spawn 錯誤的結構化欄位', () => {
  const { classifyToolFailure, combinedState } = require('../server/services/system-check');
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' })), 'missing');
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('x'), { killed: true, signal: 'SIGTERM', code: null })), 'timeout');
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('x'), { code: 'ETIMEDOUT' })), 'timeout');
  // 輸出過大也會被砍，但不是逾時
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('x'), { killed: true, signal: 'SIGTERM', code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' })), 'error');
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('x'), { code: 'EACCES' })), 'error');
  assert.strictEqual(classifyToolFailure(Object.assign(new Error('x'), { code: 1 })), 'error', '程式自己結束碼非 0');
  // 訊息裡寫「not found」也不算找不到：只看 code
  assert.strictEqual(classifyToolFailure(new Error('yt-dlp: command not found ENOENT timed out')), 'error');
  assert.strictEqual(classifyToolFailure(undefined), 'error');
  assert.strictEqual(combinedState('ok', 'ok'), 'ok');
  assert.strictEqual(combinedState('timeout', 'missing'), 'missing');
  assert.strictEqual(combinedState('error', 'timeout'), 'timeout');
  assert.strictEqual(combinedState('ok', 'error'), 'error');
});

test('system-check 用假的執行結果記細分狀態，畫面拿到的內容不變', () => {
  // 子行程隔離：system-check 與 usage-telemetry 是單例，跟其他測試共用會互相干擾
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-syscheck-'));
  const systemCheckPath = path.join(__dirname, '..', 'server', 'services', 'system-check.js');
  const script = `
    const path = require('path');
    const systemCheck = require(process.argv[1]);
    const usageTelemetry = require(path.join(path.dirname(process.argv[1]), 'usage-telemetry'));
    const runs = [];
    const scenarios = {
      missing: () => Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }),
      timeout: () => Object.assign(new Error('timed out'), { killed: true, signal: 'SIGTERM', code: null }),
      error: () => Object.assign(new Error('exit 1'), { code: 1 }),
    };
    (async () => {
      for (const [name, makeError] of Object.entries(scenarios)) {
        const deps = [];
        usageTelemetry.recordDependency = (tool, status) => { deps.push([tool, status]); return true; };
        systemCheck._resetForTests();
        const payload = await systemCheck.getSystemCheck({
          force: true,
          compatibility: { getStatus: () => ({ state: 'ok' }) },
          execFileImpl: async (command) => {
            if (/ffprobe/.test(command)) return { stdout: 'ffprobe 7\\n', stderr: '' };
            throw makeError();
          },
          now: () => 5000,
        });
        runs.push({ name, deps, ytdlp: payload.ytdlp, ffmpegAvailable: payload.ffmpeg.available });
      }
      process.stdout.write('__RESULT__' + JSON.stringify(runs));
      process.exit(0);
    })();
  `;
  try {
    const result = require('child_process').spawnSync(process.execPath, ['-e', script, systemCheckPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        ELITESAND_DATA_DIR: tempData,
        ELITESAND_YTDLP_PATH: path.join(tempData, 'missing-yt-dlp.exe'),
      },
      timeout: 15000,
    });
    assert.strictEqual(result.status, 0, result.stderr);
    const runs = JSON.parse(result.stdout.split('__RESULT__')[1]);
    for (const run of runs) {
      assert.deepStrictEqual(run.deps.sort(), [['ffmpeg', run.name], ['ytdlp', run.name]], run.name);
      assert.deepStrictEqual(run.ytdlp, { available: false, version: null, failureReason: run.name }, '畫面拿到可用與否，沒通過時多一個原因');
      assert.strictEqual(run.ffmpegAvailable, false);
    }
  } finally { fs.rmSync(tempData, { recursive: true, force: true }); }
});

test('依賴狀態記錄：missing 只代表找不到；舊的布林 false 不再算成 missing', async () => {
  const h = harness();
  try {
    h.telemetry.recordDependency('ytdlp', 'timeout');
    h.telemetry.recordDependency('ffmpeg', false);
    h.telemetry.recordDependency('ffmpeg', 'missing');
    h.telemetry.recordDependency('ytdlp', HOSTILE);
    h.telemetry.recordDependency('python', 'ok');
    const counters = await h.counters();
    assertAllWhitelisted(counters);
    assert.strictEqual(counters['dep.ytdlp_timeout'], 1);
    assert.strictEqual(counters['dep.ytdlp_error'], 1, '認不得的狀態是 error');
    assert.strictEqual(counters['dep.ffmpeg_error'], 1);
    assert.strictEqual(counters['dep.ffmpeg_missing'], 1);
    assert.ok(!Object.keys(counters).some((key) => key.includes('python')));
  } finally { h.cleanup(); }
});

// ── 歌詞模板與文字PV 設定 ────────────────────────────────────────────────────

test('模板清單與 lyric-template-defaults.js 的內建模板逐字一致', () => {
  const defaults = require('../public/js/lyric-template-defaults');
  assert.deepStrictEqual(fields.LYRIC_TEMPLATES.slice().sort(), defaults.BUILTIN_TEMPLATE_IDS.slice().sort());
  assert.strictEqual(fields.lyricTemplateKey('jizura'), 'jizura');
  assert.strictEqual(fields.lyricTemplateKey('x-my-template'), 'custom', '客製模板不送 ID');
  assert.strictEqual(fields.lyricTemplateKey(HOSTILE), 'custom');
});

test('文字PV 設定值清單涵蓋預設值，認不得的值不記', () => {
  const defaults = require('../public/js/lyric-template-defaults');
  const jizura = defaults.templateDefaults('jizura');
  const keys = fields.pvSettingKeys(jizura);
  assert.deepStrictEqual(keys.sort(), [
    'pv.back_layer.off', 'pv.flair.auto', 'pv.horror.off', 'pv.motion.smooth',
    'pv.original.off', 'pv.parts.base', 'pv.placement.sides',
  ]);
  const full = fields.pvSettingKeys({
    jizuraPlacement: 'full', jizuraFlair: 'ornate', jizuraParts: 'extended', jizuraBackLayer: true,
    jizuraHorror: true, jizuraHorrorLevel: 'dense', jizuraMotion: 'koma', jizuraOriginal: true,
    jizuraHeavy: true, jizuraLarge: true, jizuraFlashy: true,
  });
  assert.deepStrictEqual(full.sort(), [
    'pv.back_layer.on', 'pv.flair.ornate', 'pv.horror.dense', 'pv.motion.koma', 'pv.optin.flashy',
    'pv.optin.heavy', 'pv.optin.large', 'pv.original.on', 'pv.parts.extended', 'pv.placement.full',
  ]);
  for (const key of full) assert.ok(fields.isAllowedKey(key), key);
  const odd = fields.pvSettingKeys({ jizuraPlacement: HOSTILE, jizuraFlair: 'max', jizuraMotion: 12, jizuraHorror: true, jizuraHorrorLevel: HOSTILE });
  assert.deepStrictEqual(odd.sort(), ['pv.back_layer.off', 'pv.horror.accent', 'pv.original.off']);
});

test('播放中顯示歌詞：記模板；只有文字PV 才多記它的設定', async () => {
  const h = harness();
  try {
    h.telemetry.recordLyricTemplateShown({ template: 'ktv', jizuraPlacement: 'full' });
    h.telemetry.recordLyricTemplateShown({ template: 'x-imported-one' });
    h.telemetry.recordLyricTemplateShown({ template: 'jizura', jizuraPlacement: 'left', jizuraFlair: 'restrained', jizuraHeavy: true });
    h.telemetry.recordLyricTemplateShown(null);
    const counters = await h.counters();
    assertAllWhitelisted(counters);
    assert.strictEqual(counters['template.ktv'], 1);
    assert.strictEqual(counters['template.custom'], 1);
    assert.strictEqual(counters['template.jizura'], 1);
    assert.strictEqual(counters['template.classic'], 1, '沒有模板設定時是經典疊層');
    assert.strictEqual(counters['pv.placement.left'], 1);
    assert.strictEqual(counters['pv.flair.restrained'], 1);
    assert.strictEqual(counters['pv.optin.heavy'], 1);
    assert.ok(!('pv.placement.full' in counters), '別的模板帶著的文字PV 欄位不算');
    assert.ok(!JSON.stringify(h.requests).includes('imported'), '不送客製模板 ID');
  } finally { h.cleanup(); }
});

test('模板統計掛在播放流程之外：用計時器延後、只在正式歌詞輸出連上時記', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'socket-handler.js'), 'utf8');
  assert.ok(source.includes("const LYRIC_OUTPUT_CLIENT_TYPES = new Set(['display', 'display-spout']);"), '面板預覽不算');
  assert.ok(/templateShownTimer = setTimeout\(/.test(source), '延後做，不在播放事件的處理路徑上');
  assert.ok(source.includes('if (!playState.isPlaying || !hasLyrics || !lyricOutputConnected()) return;'));
  assert.ok(source.includes('usageTelemetry.recordLyricTemplateShown?.(playState.lyricSettings);'));
});

// ── 電腦等級、平台與介面語言 ──────────────────────────────────────────────────

test('作業系統分桶：Windows 11 看組建號 22000，其他平台歸 mac／other', () => {
  assert.strictEqual(fields.osBucket('win32', '10.0.19045'), 'win10');
  assert.strictEqual(fields.osBucket('win32', '10.0.21999'), 'win10');
  assert.strictEqual(fields.osBucket('win32', '10.0.22000'), 'win11');
  assert.strictEqual(fields.osBucket('win32', '10.0.26100'), 'win11');
  assert.strictEqual(fields.osBucket('win32', '6.3.9600'), 'other', 'Windows 8.1');
  assert.strictEqual(fields.osBucket('win32', ''), 'other');
  assert.strictEqual(fields.osBucket('darwin', '24.1.0'), 'mac');
  assert.strictEqual(fields.osBucket('linux', '6.8.0'), 'other');
  assert.strictEqual(fields.archBucket('x64'), 'x64');
  assert.strictEqual(fields.archBucket('arm64'), 'arm64');
  assert.strictEqual(fields.archBucket('ia32'), null);
});

test('記憶體分桶以標示容量為準，邊界在 7／14／28 GiB', () => {
  const GiB = 1073741824;
  assert.strictEqual(fields.ramBucket(4 * GiB), 'lt8g');
  assert.strictEqual(fields.ramBucket(7 * GiB - 1), 'lt8g');
  assert.strictEqual(fields.ramBucket(7 * GiB), '8-16g');
  assert.strictEqual(fields.ramBucket(7.7 * GiB), '8-16g', '標示 8GB、回報 7.7GB 的筆電算 8GB');
  assert.strictEqual(fields.ramBucket(14 * GiB - 1), '8-16g');
  assert.strictEqual(fields.ramBucket(14 * GiB), '16-32g');
  assert.strictEqual(fields.ramBucket(15.8 * GiB), '16-32g');
  assert.strictEqual(fields.ramBucket(28 * GiB - 1), '16-32g');
  assert.strictEqual(fields.ramBucket(28 * GiB), 'ge32g');
  assert.strictEqual(fields.ramBucket(31.9 * GiB), 'ge32g');
  assert.strictEqual(fields.ramBucket(0), null);
  assert.strictEqual(fields.ramBucket('x'), null);
});

test('邏輯核心分桶的邊界', () => {
  assert.strictEqual(fields.coreBucket(1), 'le4');
  assert.strictEqual(fields.coreBucket(4), 'le4');
  assert.strictEqual(fields.coreBucket(5), '5-8');
  assert.strictEqual(fields.coreBucket(8), '5-8');
  assert.strictEqual(fields.coreBucket(9), '9-16');
  assert.strictEqual(fields.coreBucket(16), '9-16');
  assert.strictEqual(fields.coreBucket(17), 'gt16');
  assert.strictEqual(fields.coreBucket(0), null);
});

test('顯示卡分類只用啟動時列舉到的清單，輸出只有「廠牌:記憶體區間」', () => {
  const { usageClass } = require('../electron/gpu-preference');
  const RTX = { name: 'NVIDIA GeForce RTX 3060', vendorId: 0x10de, deviceId: 9476, subSysId: 1, dedicatedMemoryMb: 12113 };
  const IGPU = { name: 'Intel(R) UHD Graphics 770', vendorId: 0x8086, deviceId: 18048, subSysId: 2, dedicatedMemoryMb: 128 };
  const RADEON = { name: 'AMD Radeon RX 6600', vendorId: 0x1002, deviceId: 29695, subSysId: 3, dedicatedMemoryMb: 8176 };
  assert.strictEqual(usageClass([IGPU, RTX]), 'nvidia:ge8g', '沒指定時取顯示記憶體最大的那張');
  assert.strictEqual(usageClass([IGPU, RTX], `${IGPU.vendorId}-${IGPU.deviceId}-${IGPU.subSysId}-0`), 'intel:lt4g', '有指定就取套用的那張');
  assert.strictEqual(usageClass([RADEON]), 'amd:6-8g', '8176MB 在 8GB 之下');
  assert.strictEqual(usageClass([{ ...RTX, vendorId: 0x1414, dedicatedMemoryMb: 0 }]), 'unknown:unknown');
  assert.strictEqual(usageClass(null), 'unknown:unknown');
  for (const value of [usageClass([IGPU, RTX]), usageClass([RADEON])]) {
    assert.ok(!/RTX|Radeon|UHD|\d{3,}/.test(value), `不得帶型號或精確容量：${value}`);
    assert.ok(parseGpuClass(value, 'win32', 'x64').vendor !== 'unknown', '伺服器端認得殼送來的格式');
  }
});

test('啟動時記一次電腦等級；跨過午夜後新的一格也會帶上', async () => {
  const GiB = 1073741824;
  const h = harness({ now: '2026-11-29T23:59:00.000Z' });
  try {
    h.telemetry.recordEnvironment({ platform: 'win32', release: '10.0.22631', arch: 'x64', totalmem: 15.8 * GiB, cores: 12, gpuClass: 'nvidia:ge8g' });
    h.telemetry.recordLanguage('zh-TW');
    let counters = await h.counters();
    const expected = {
      'env.os.win11': 1, 'env.arch.x64': 1, 'env.gpu.nvidia': 1, 'env.vram.ge8g': 1,
      'env.ram.16-32g': 1, 'env.cores.9-16': 1, 'env.lang.zh-tw': 1, 'install.age.d0': 1,
    };
    assert.deepStrictEqual(counters, expected);

    // 程式一直開著過了午夜：第二天第一個事件開新的一格時，背景欄位自動補上
    h.clock.value = new Date('2026-11-30T00:10:00.000Z');
    h.telemetry.recordFeature('media_library');
    counters = await h.counters();
    const nextDay = { ...expected, 'install.age.d1-6': 1, 'feature.media_library': 1 };
    delete nextDay['install.age.d0'];
    assert.deepStrictEqual(counters, nextDay, '第二天那格也有電腦等級、語言與（更新過的）安裝天數');
    const serialised = JSON.stringify(h.requests);
    for (const leak of ['22631', '15.8', '"12"', 'zh-TW']) assert.ok(!serialised.includes(leak), `不得送出 ${leak}`);
  } finally { h.cleanup(); }
});

test('電腦等級的預設值只讀 Node 現成的資訊，不啟動外部程式', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'usage-telemetry.js'), 'utf8');
  const block = source.slice(source.indexOf('function recordEnvironment('), source.indexOf('function recordLanguage('));
  assert.ok(block.includes('os.release()') && block.includes('os.totalmem()'));
  assert.ok(!/child_process|execFile|spawn\(|getGPUInfo/.test(block), '不得在啟動時另外偵測');
  const index = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
  assert.ok(/setImmediate\(\(\) => \{\s*usageTelemetry\.recordStartup\(startupSession\);\s*usageTelemetry\.recordEnvironment\(\);/.test(index),
    '啟動統計排到下一輪事件迴圈，不擋啟動');
});

test('介面語言：只收五種介面語言，key 一律小寫', async () => {
  assert.deepStrictEqual(['zh-TW', 'en', 'ja', 'ko', 'zh-CN'].map(fields.uiLanguage), ['zh-tw', 'en', 'ja', 'ko', 'zh-cn']);
  assert.strictEqual(fields.uiLanguage('fr'), null);
  assert.strictEqual(fields.uiLanguage(HOSTILE), null);
  const { LOCALES } = require('../server/utils/obs-locale');
  assert.deepStrictEqual(LOCALES.map(fields.uiLanguage).sort(), fields.UI_LANGUAGES.slice().sort(), '跟伺服器認得的語言清單一致');
  const h = harness();
  try {
    assert.strictEqual(h.telemetry.recordLanguage('fr'), false);
    h.telemetry.recordLanguage('ja');
    const counters = await h.counters();
    assert.strictEqual(counters['env.lang.ja'], 1);
    assertAllWhitelisted(counters);
  } finally { h.cleanup(); }
});

// ── 功能涵蓋與安裝天數 ───────────────────────────────────────────────────────

test('新功能旗標：都在白名單、都是當日布林、都標 2.4.0；面板回報的只是其中幾個', () => {
  const added = ['song_request_page', 'audience_overlay', 'alert_show', 'donation_show', 'custom_template_import',
    'dual_audio', 'practice', 'section_analysis', 'auto_sync', 'precise_sync', 'prompter',
    'spout_output', 'quick_templates', 'bgm'];
  for (const name of added) {
    assert.ok(fields.FEATURES.includes(name), name);
    assert.strictEqual(fields.disclosedSince(`feature.${name}`), '2.4.0', name);
    assert.strictEqual(fields.isDailyBooleanKey(`feature.${name}`), true, name);
  }
  const added250 = ['player_mode', 'christmas_event', 'christmas_cards', 'setlist_single_mode',
    'song_key_preset', 'machine_backup', 'youtube_account_backup'];
  for (const name of added250) {
    assert.ok(fields.FEATURES.includes(name), name);
    assert.strictEqual(fields.disclosedSince(`feature.${name}`), '2.5.0', name);
    assert.strictEqual(fields.isDailyBooleanKey(`feature.${name}`), true, name);
  }
  const added260 = ['live_stage', 'live_stage_output', 'vocal_mixer', 'vocal_obs', 'card_open', 'card_drop', 'card_show'];
  for (const name of added260) assert.strictEqual(fields.disclosedSince(`feature.${name}`), '2.6.0', name);
  assert.strictEqual(fields.FEATURES.length, 9 + added.length + added250.length + added260.length);
  for (const name of fields.PANEL_REPORTED_FEATURES) assert.ok([...added, ...added260].includes(name), name);
});

test('面板回報的功能名稱只在桌面面板的區塊收、只收白名單', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'socket-handler.js'), 'utf8');
  const gate = source.indexOf("if (socket.clientType === 'controller') {");
  const handler = source.indexOf("socket.on('usage:feature'");
  assert.ok(gate > 0 && handler > gate && handler - gate < 2500, 'usage:feature 只能在桌面面板的區塊內註冊');
  assert.ok(source.includes('if (!telemetryFields.PANEL_REPORTED_FEATURES.includes(name)) return;'));
  const panel = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'usage-telemetry-settings.js'), 'utf8');
  assert.ok(panel.includes("SocketClient.send('usage:feature', { name })"), '面板只送名字');
  assert.ok(panel.includes('!SocketClient.connected()'), '沒連上就不送，不跳「操作沒有送出」');
});

test('互動演出：真的事件排進演出才算，試播與模擬事件不算', () => {
  const { createOverlayShow } = require('../server/services/overlay-show');
  const shows = [];
  const service = createOverlayShow({
    emit() {},
    store: { load: () => null, save() {} },
    timers: { setTimeout: () => 0, clearTimeout: () => {} },
    donationCatalog: [],
    onRealShow: (kind) => shows.push(kind),
  });
  service.updateSettings({ donations: { enabled: true, minTwd: 1 }, alerts: { subEnabled: true }, raid: { enabled: true, minViewers: 1 } });
  service.test('alert', { tier: 'sub' });
  service.test('donation', { tier: 'd1' });
  service.handleSupport({ eventId: 'sim-abc', type: 'sub', name: 'x' });
  assert.deepStrictEqual(shows, [], '試播與模擬不算');
  service.handleSupport({ eventId: 'evt-1', type: 'sub', name: 'x' });
  service.handleDonation({ eventId: 'don-1', name: 'y', amount: 100, currency: 'TWD' });
  service.handleRaid({ eventId: 'raid-1', fromName: 'z', viewers: 5 });
  service.handleSupport({ eventId: 'evt-1', type: 'sub', name: 'x' }); // 重複事件不排進演出
  assert.deepStrictEqual(shows, ['alert', 'donation', 'alert']);
});

test('伺服器端的功能記錄點都只送固定名字、都包在不會往外丟錯的 try 裡', () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  const checks = [
    ['server/routes/api/custom-templates.js', "recordFeature('custom_template_import')"],
    ['server/routes/api/separation.js', "recordFeature('section_analysis')"],
    ['server/routes/handlers/lyrics.js', "recordFeature('auto_sync')"],
    ['server/services/align-model-jobs.js', "recordFeature('precise_sync')"],
    ['server/routes/handlers/bgm.js', "recordFeature('bgm')"],
  ];
  for (const [file, call] of checks) {
    const source = read(file);
    const at = source.indexOf(call);
    assert.ok(at > 0, `${file} 缺少 ${call}`);
    assert.ok(source.slice(Math.max(0, at - 80), at).includes('try {'), `${file} 的記錄要包在 try 裡`);
  }
  const socket = read('server/routes/socket-handler.js');
  assert.ok(socket.includes("prompter: 'prompter'") && socket.includes("'display-spout': 'spout_output'") && socket.includes("'audience-overlay': 'audience_overlay'"));
  assert.ok(socket.includes("usageTelemetry.recordFeature('song_request_page');"));
  assert.ok(read('server/index.js').includes("onRealShow: (kind) => usageTelemetry.recordFeature(kind === 'donation' ? 'donation_show' : 'alert_show')"));
  assert.ok(read('public/js/app-practice.js').includes("window.UsageFeatures?.report('practice')"));
  assert.ok(read('public/js/app-playback.js').includes("if (wantDualAudio && autoplay) window.UsageFeatures?.report('dual_audio');"));
  assert.ok(read('public/js/quick-templates.js').includes("window.UsageFeatures?.report('quick_templates')"));
});

test('安裝天數分桶的邊界', () => {
  assert.strictEqual(fields.installAgeBucket('2026-11-29', '2026-11-29'), 'd0');
  assert.strictEqual(fields.installAgeBucket('2026-11-28', '2026-11-29'), 'd1-6');
  assert.strictEqual(fields.installAgeBucket('2026-11-23', '2026-11-29'), 'd1-6');
  assert.strictEqual(fields.installAgeBucket('2026-11-22', '2026-11-29'), 'd7-29');
  assert.strictEqual(fields.installAgeBucket('2026-10-31', '2026-11-29'), 'd7-29');
  assert.strictEqual(fields.installAgeBucket('2026-10-30', '2026-11-29'), 'd30-89');
  assert.strictEqual(fields.installAgeBucket('2026-09-01', '2026-11-29'), 'd30-89');
  assert.strictEqual(fields.installAgeBucket('2026-08-31', '2026-11-29'), 'ge90');
  assert.strictEqual(fields.installAgeBucket('2026-12-05', '2026-11-29'), 'd0', '時鐘倒退不會變成負數');
  assert.strictEqual(fields.installAgeBucket('garbage', '2026-11-29'), null);
});

test('首次使用日：沒有記錄時用資料夾建立時間當起點，只存在本機、從不送出', async () => {
  const h = harness({ firstSeenSeedMs: () => Date.parse('2026-08-01T10:00:00.000Z') });
  try {
    h.telemetry.recordFeature('media_library');
    const counters = await h.counters();
    assert.strictEqual(counters['install.age.ge90'], 1);
    const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'usage-telemetry.json'), 'utf8'));
    assert.strictEqual(saved.firstSeenDay, '2026-08-01');
    assert.ok(!JSON.stringify(h.requests).includes('2026-08-01'), '首次使用日本身不得送出');
  } finally { h.cleanup(); }

  // 資料夾建立時間不合理（例如檔案系統不支援、回 0）就從今天算
  const fresh = harness({ firstSeenSeedMs: () => 0 });
  try {
    fresh.telemetry.recordFeature('media_library');
    assert.strictEqual((await fresh.counters())['install.age.d0'], 1);
  } finally { fresh.cleanup(); }
});

test('統計關閉時：新功能、電腦等級、語言、安裝天數都不記，也不建立首次使用日', async () => {
  const h = harness({ enabled: false });
  try {
    for (const name of fields.FEATURES) h.telemetry.recordFeature(name);
    h.telemetry.recordEnvironment({ platform: 'win32', release: '10.0.22631', arch: 'x64', totalmem: 8e9, cores: 8, gpuClass: 'amd:4-6g' });
    h.telemetry.recordLanguage('en');
    h.telemetry.recordLyricTemplateShown({ template: 'jizura', jizuraHeavy: true });
    recordEverythingNew(h.telemetry);
    await tick();
    await h.telemetry.flushPending({ force: true });
    assert.strictEqual(h.requests.length, 0);
    const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'usage-telemetry.json'), 'utf8'));
    assert.deepStrictEqual(saved.pending, {});
    assert.strictEqual(saved.firstSeenDay, null);
  } finally { h.cleanup(); }
});

test('同意的 EULA 還不到 2.4.0：新功能、模板、電腦等級與安裝天數都不收', async () => {
  const h = harness({ eulaVersion: '2.3.0' });
  try {
    h.telemetry.recordFeature('practice');
    h.telemetry.recordFeature('remote_control');
    h.telemetry.recordEnvironment({ platform: 'darwin', release: '24.0.0', arch: 'arm64', totalmem: 16e9, cores: 10 });
    h.telemetry.recordLanguage('ko');
    h.telemetry.recordLyricTemplateShown({ template: 'aura' });
    const counters = await h.counters();
    assert.deepStrictEqual(counters, { 'feature.remote_control': 1 });
  } finally { h.cleanup(); }
});

test('記錄端內部出錯時新 API 不往外丟例外', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-throw-'));
  try {
    const telemetry = createUsageTelemetry({
      config: { anonymousUsageEnabled: true, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
      dataDir: dir,
      fs: { ...fs, writeFileSync() { throw Object.assign(new Error('disk'), { code: 'ENOSPC' }); }, readFileSync() { throw new Error('gone'); } },
      eulaAccepted: () => true,
      eulaAcceptedVersion: () => '2.4.0',
      log: { warn() {} },
      fetch: async () => ({ ok: true, status: 202 }),
    });
    for (const call of [
      () => telemetry.recordUpdateFailure('verify'), () => telemetry.recordUpdateMarker({ ok: false, code: 'apply' }),
      () => telemetry.recordUpdateEvent('recovered'), () => telemetry.recordStartup({ wasClean: true }),
      () => telemetry.recordDependency('ytdlp', 'ok'),
      () => telemetry.recordLyricTemplateShown({ template: 'ktv' }), () => telemetry.recordEnvironment(),
      () => telemetry.recordLanguage('en'),
    ]) assert.doesNotThrow(call);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 揭露 ─────────────────────────────────────────────────────────────────────

test('EULA 中英文都揭露 2.4.0 的新欄位，且版本不低於每個欄位的揭露版本', () => {
  const { versionAtLeast } = require('../server/services/usage-telemetry');
  const eula = fs.readFileSync(path.join(__dirname, '..', 'EULA.txt'), 'utf8').replace(/\r\n/g, '\n');
  const version = (eula.match(/^Version:\s*([0-9.]+)\s*$/m) || [])[1];
  for (const key of fields.ALLOWED_KEYS) {
    const since = fields.disclosedSince(key);
    if (since) assert.ok(versionAtLeast(version, since), `EULA ${version} 低於 ${key} 的揭露版本 ${since}`);
  }
  for (const item of ['(i)', '(j)', '(k)', '(l)']) {
    assert.ok(eula.includes(`${item} 自本版（2.4.0）起`), `中文缺 ${item}`);
    assert.ok(eula.includes(`${item} From this version (2.4.0)`), `英文缺 ${item}`);
  }
  assert.ok(eula.includes('另區分為「找不到程式」「檢查逾時」或「其他') && eula.includes('"program not found," "check timed'));
  assert.ok(eula.includes('首次使用的日期只儲存於本機，不會傳送') && eula.includes('is stored only on\n    this computer and is never sent'));
  assert.ok(eula.includes('不含電腦名稱、顯示卡型號、作業系統') && eula.includes('never\n    includes the computer name, the GPU model'));
  assert.ok(eula.includes('更新程式與還原程序本身不連網') && eula.includes('never connect to the network'));
  assert.ok(eula.includes('一律只記為「客製模板」') && eula.includes('recorded only as "custom template,"'));
});

test('統計開關旁的說明跟著更新，不再宣稱完全不送硬體資訊', () => {
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.ok(!i18n.includes('電腦或硬體資訊、歌名'), '舊說法「不傳送電腦或硬體資訊」已不成立');
  assert.ok(html.includes('data-i18n="system.usageDailyHint"'));
  const row = i18n.split('\n').find((l) => l.startsWith("    'system.usageDailyHint':"));
  assert.ok(row && (row.match(/', '/g) || []).length === 4, '五種語言都要有');
  const whatsNew = require('../public/js/whats-new-data');
  const entry = [...whatsNew.UNRELEASED, ...whatsNew.RELEASES.flatMap((r) => r.items)].find((item) => item.title[0] === '匿名使用統計多記幾項');
  assert.ok(entry, '尚未發布的更新內容要有這一項');
  assert.strictEqual(entry.title.length, 5);
  assert.strictEqual(entry.desc.length, 5);
  assert.ok(entry.desc[0].includes('匿名') && entry.desc[0].includes('關閉'), '要講還是匿名、可以關閉');
});

test('EULA 改版後第一次啟動：同意前讀到的啟動結果先留著，這次同意後才補記', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-consent-'));
  const requests = [];
  const consent = { accepted: false };
  try {
    const telemetry = createUsageTelemetry({
      config: { anonymousUsageEnabled: true, usageEndpoint: 'https://usage.example.test/api/v1/usage' },
      dataDir: dir,
      now: () => new Date('2026-11-29T12:00:00.000Z'),
      randomBytes: () => Buffer.alloc(32, 7),
      appVersion: '1.4.0',
      eulaAccepted: () => consent.accepted,
      eulaAcceptedVersion: () => (consent.accepted ? '2.4.0' : '2.3.0'),
      firstSeenSeedMs: () => 0,
      log: { warn() {} },
      fetch: async (url, options) => { requests.push(JSON.parse(options.body)); return { ok: true, status: 202 }; },
    });
    telemetry.recordStartup({ wasClean: false });
    telemetry.recordUpdateResult(true);
    telemetry.recordUpdateMarker({ ok: true });
    telemetry.recordEnvironment({ platform: 'win32', release: '10.0.19045', arch: 'x64', totalmem: 8e9, cores: 4, gpuClass: 'intel:lt4g' });
    await telemetry.flushPending({ force: true });
    assert.strictEqual(requests.length, 0, '同意前什麼都不送');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'usage-telemetry.json'), 'utf8')).pending, {}, '也不寫進磁碟');

    consent.accepted = true;
    await telemetry.start();
    await tick();
    await telemetry.flushPending({ force: true });
    const counters = requests.filter((body) => body.counters).at(-1).counters;
    assert.strictEqual(counters['startup.unclean'], 1);
    assert.strictEqual(counters['update.ok'], 1);
    assert.strictEqual(counters['env.os.win10'], 1, '電腦等級在開新的一格時補上');
    assert.strictEqual(counters['env.cores.le4'], 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('system-check：yt-dlp 冷啟動慢，等它的時間要比其他工具長，但不能超過面板等這支 API 的時間', async () => {
  const systemCheckPath = path.join(__dirname, '..', 'server', 'services', 'system-check.js');
  const script = `
    const systemCheck = require(process.argv[1]);
    const seen = [];
    (async () => {
      systemCheck._resetForTests();
      await systemCheck.getSystemCheck({
        force: true,
        compatibility: { getStatus: () => ({ state: 'ok' }) },
        execFileImpl: async (command, args, opts) => { seen.push({ args: args.join(' '), timeout: opts.timeout }); return { stdout: 'v1\\n', stderr: '' }; },
        now: () => 5000,
      });
      process.stdout.write('__RESULT__' + JSON.stringify({ seen, ytdlp: systemCheck.YTDLP_TIMEOUT_MS, tool: systemCheck.TOOL_TIMEOUT_MS }));
      process.exit(0);
    })();
  `;
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-v2-timeout-'));
  const out = require('node:child_process').execFileSync(process.execPath, ['-e', script, systemCheckPath], {
    env: { ...process.env, ELITESAND_DATA_DIR: tempData, DATA_DIR: tempData }, encoding: 'utf8',
  });
  fs.rmSync(tempData, { recursive: true, force: true });
  const result = JSON.parse(out.slice(out.indexOf('__RESULT__') + '__RESULT__'.length));
  const ytdlp = result.seen.find((call) => call.args === '--version');
  const others = result.seen.filter((call) => call.args === '-version');
  assert.equal(ytdlp.timeout, result.ytdlp);
  assert.equal(others.length, 2);
  for (const call of others) assert.equal(call.timeout, result.tool);
  assert.ok(result.ytdlp >= 6000, 'yt-dlp 冷啟動加防毒掃描常要 3～4 秒，上限要留足');
  assert.ok(result.ytdlp > result.tool);
  // 面板的 audio-component-setup.js 最多等 10 秒，伺服器要先回覆
  const panel = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'audio-component-setup.js'), 'utf8');
  const panelWait = Number(/AbortSignal\.timeout\((\d+)\)/.exec(panel)[1]);
  assert.ok(result.ytdlp < panelWait && result.tool < panelWait);
});

test('2.5.0 新增 7 項功能旗標：EULA 2.4.0 阻擋、2.5.0 記成當日布林且在白名單內', async () => {
  const newFeatures = [
    'player_mode',
    'christmas_event',
    'christmas_cards',
    'setlist_single_mode',
    'song_key_preset',
    'machine_backup',
    'youtube_account_backup',
  ];
  for (const name of newFeatures) {
    const key = `feature.${name}`;
    assert.strictEqual(fields.isAllowedKey(key), true, `${key} 必須在白名單內`);
    assert.strictEqual(fields.disclosedSince(key), '2.5.0', `${key} 揭露版本應為 2.5.0`);
    assert.strictEqual(fields.isDailyBooleanKey(key), true, `${key} 必須是當日布林`);
  }

  const gated = harness({ eulaVersion: '2.4.0' });
  try {
    for (const name of newFeatures) gated.telemetry.recordFeature(name);
    const counters = await gated.counters();
    for (const name of newFeatures) {
      assert.ok(!(`feature.${name}` in counters), `EULA 2.4.0 不得記錄 feature.${name}`);
    }
  } finally { gated.cleanup(); }

  const allowed = harness({ eulaVersion: '2.5.0' });
  try {
    for (const name of newFeatures) {
      allowed.telemetry.recordFeature(name);
      allowed.telemetry.recordFeature(name);
    }
    const counters = await allowed.counters();
    assertAllWhitelisted(counters);
    for (const name of newFeatures) {
      assert.strictEqual(counters[`feature.${name}`], 1, `feature.${name} 多次呼叫仍只記成當日布林 1`);
    }
  } finally { allowed.cleanup(); }
});
