'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-feedback-diag-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(() => { fs.rmSync(root, { recursive: true, force: true }); });

const feedbackReport = require('../server/services/feedback-report');
const { createRuntimeEvidence } = require('../server/services/runtime-evidence');

function baseInput(extra = {}) {
  return {
    schemaVersion: 1,
    type: 'import-playback',
    title: '雙路音訊選不到錄音介面',
    description: '開啟雙路音訊後，下拉選單選不到錄音介面且無法播放。',
    steps: ['打開設定', '點重新整理裝置清單', '嘗試播歌'],
    actual: '跳出無法連接輸出裝置',
    expected: '正常分流播放',
    contact: '',
    includeDiagnostics: true,
    locale: 'zh-TW',
    ...extra,
  };
}

test('LOG_NOISE filters polling endpoints and keeps up to 120 recent events & 80 warnings within char cap', () => {
  const logDir = path.join(root, 'logs-noise');
  fs.mkdirSync(logDir, { recursive: true });
  const lines = [];
  for (let i = 0; i < 65; i++) {
    lines.push(`[2026-12-12 14:00:${String(i % 60).padStart(2, '0')}.000] [WARN] [Audio] warn-${i}`);
  }
  for (let i = 0; i < 70; i++) {
    lines.push(`[2026-12-12 14:10:00.000] [INFO] [Socket] meaningful-event-${i}`);
    lines.push('[2026-12-12 14:10:01.000] [INFO] [API] GET /api/ai-separation/bundle-status -> 200 (2ms)');
    lines.push('[2026-12-12 14:10:02.000] [INFO] [API] GET /api/health -> 200 (1ms)');
    lines.push('[2026-12-12 14:10:03.000] [INFO] [API] GET /api/align-model/runtime-status -> 200 (2ms)');
    lines.push('[2026-12-12 14:10:04.000] [INFO] [API] GET /api/ai-storage/preflight?component=separation -> 200 (1ms)');
    lines.push('[2026-12-12 14:10:05.000] [INFO] [API] GET /api/obs-launcher -> 200 (1ms)');
    lines.push('[2026-12-12 14:10:06.000] [INFO] [API] GET /api/player/state -> 200 (1ms)');
  }
  fs.writeFileSync(path.join(logDir, 'server-2026-12-12.log'), lines.join('\n') + '\n', 'utf8');

  const built = feedbackReport.buildReport(baseInput(), { logDir, serverPort: 3001 });
  assert.equal(built.ok, true);
  assert.match(built.report.issueBody, /本機服務連接埠：3001（非預設）/);
  assert.match(built.report.issueBody, /warn-0/);
  assert.match(built.report.issueBody, /warn-64/);
  assert.match(built.report.issueBody, /meaningful-event-0/);
  assert.match(built.report.issueBody, /meaningful-event-69/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/ai-separation\/bundle-status/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/health -> 200/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/align-model\/runtime-status/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/ai-storage\/preflight/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/obs-launcher/);
  assert.doesNotMatch(built.report.issueBody, /\/api\/player\/state/);
  assert.ok(built.report.issueBody.length < 60000, 'report body must stay safely below relay 60k limit');
});

test('very long log lines are capped by LIMITS.logMaxChars so issueBody never exceeds relay limit', () => {
  const logDir = path.join(root, 'logs-huge');
  fs.mkdirSync(logDir, { recursive: true });
  const bigLine = 'x'.repeat(900);
  const lines = [];
  for (let i = 0; i < 120; i++) {
    lines.push(`[2026-12-12 14:00:00.000] [ERROR] [Test] err-${i}-${bigLine}`);
  }
  fs.writeFileSync(path.join(logDir, 'server-2026-12-12.log'), lines.join('\n') + '\n', 'utf8');

  const built = feedbackReport.buildReport(baseInput(), { logDir });
  assert.equal(built.ok, true);
  assert.match(built.report.issueBody, /err-119-/);
  assert.ok(built.report.issueBody.length < 40000, `expected bounded body, got ${built.report.issueBody.length}`);
});

test('runtime summary includes per-source OBS connections and client diagnostics strictly strips sensitive data', () => {
  const evidence = createRuntimeEvidence({ now: () => 5000 });
  evidence.recordSocketConnected({ socketId: 'd1', clientType: 'display' });
  evidence.recordSocketConnected({ socketId: 'b1', clientType: 'display-back' });

  const built = feedbackReport.buildReport(baseInput({
    clientDiagnostics: {
      pagePort: 3001,
      activeMode: 'live',
      activeView: 'general',
      electronShell: true,
      socketConnected: true,
      visibilityState: 'visible',
      secretDeviceName: 'Focusrite Scarlett 2i2 Personal Studio',
      audio: {
        masterVolumePct: 80,
        muted: false,
        stCtxState: 'running',
        stCtxSampleRate: 48000,
      },
      dualAudio: {
        enabled: true,
        active: false,
        singleOutputFallback: false,
        hasHeadphoneId: true,
        hasStreamId: true,
        sameDeviceId: false,
        headphoneSavedMatchesList: true,
        streamSavedMatchesList: false,
        headphoneDeviceId: 'RAW_HARDWARE_ID_MUST_NOT_LEAK',
        deviceLabel: 'Yamaha AG06 USB Audio',
        totalAudioOutputs: 2,
        independentOutputs: 1,
        emptyIdOutputs: 1,
        unlabeledOutputs: 1,
        totalAudioInputs: 0,
        micPermission: 'denied',
        lastMicPromptError: 'NotAllowedError',
        setSinkIdSupported: true,
        monitorSinkState: 'matched',
        programSinkState: 'empty',
        programOutputState: 'paused',
        headphoneVolumePct: 100,
        streamVolumePct: 100,
        syncOffsetMs: -35,
        outputFault: { code: 'connect', role: 'program' },
        lastSinkError: { role: 'program', stage: 'setSinkId', errorName: 'NotFoundError' },
      },
      recentErrors: [
        {
          timestamp: '2026-12-12T14:52:00.000Z',
          source: 'Promise',
          message: 'Bearer ghp_SECRET_TOKEN in C:\\Users\\alice\\AppData failed',
        },
      ],
    },
  }), { runtimeEvidence: evidence.getSnapshot(), serverPort: 3000 });

  assert.equal(built.ok, true);
  const body = built.report.issueBody;
  assert.match(body, /本機服務連接埠：3000（預設）/);
  assert.match(body, /OBS 各來源目前連線：歌詞 1（本場 1 次）；歌單 0（本場 0 次）；後景 1（本場 1 次）/);
  assert.match(body, /## 面板與音訊狀態/);
  assert.match(body, /面板連線埠：3001（非預設）；模式：直播模式；目前分頁：general/);
  assert.match(body, /AudioContext：running（48000Hz）/);
  assert.match(body, /獨立輸出 1（總輸出 2、空 ID 1、無名稱 1）；輸入裝置 0；麥克風權限：denied（重新整理授權錯誤：NotAllowedError）/);
  assert.match(body, /最後輸出故障：connect（program）/);
  assert.match(body, /最後 Sink 連線錯誤：program \/ setSinkId \/ NotFoundError/);
  assert.match(body, /最近 1 筆前端錯誤與警告/);
  assert.doesNotMatch(body, /Focusrite Scarlett/);
  assert.doesNotMatch(body, /RAW_HARDWARE_ID_MUST_NOT_LEAK/);
  assert.doesNotMatch(body, /Yamaha AG06/);
  assert.doesNotMatch(body, /ghp_SECRET_TOKEN/);
  assert.doesNotMatch(body, /alice/);

  const optOut = feedbackReport.buildReport(baseInput({
    includeDiagnostics: false,
    clientDiagnostics: { pagePort: 3000, activeMode: 'live' },
  }));
  assert.equal(optOut.ok, true);
  assert.doesNotMatch(optOut.report.issueBody, /## 面板與音訊狀態/);
});

test('applyDualDeviceSinksNow records failure stage and errorName without breaking existing sandbox', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const applySource = source.slice(source.indexOf('  async function applyDualDeviceSinksNow('), source.indexOf('\n  /**\n   * 將裝置切換'));
  const stCtx = { state: 'running', async setSinkId(id) { this.sinkId = id; } };
  const dualStreamAudioEl = {
    pause() {},
    async setSinkId() {
      const err = new Error('device busy');
      err.name = 'NotAllowedError';
      throw err;
    },
    async play() {},
  };
  let recorded = null;
  const run = vm.runInNewContext(`
    let routeFailure = null, dualSinkAppliedKey = '';
    const dualSinkGeneration = 1, dualAudioModeEnabled = true, desktopRouting = true;
    const rememberAudioOutputLabels = () => {};
    ${applySource}
    async () => ({ ready: await applyDualDeviceSinksNow(1, 'routes'), failure: routeFailure })
  `, {
    stCtx, dualStreamAudioEl, dualHeadphoneDeviceId: 'hp-1', dualStreamDeviceId: 'prog-1',
    recordDualSinkError: (role, stage, errorName) => { recorded = { role, stage, errorName }; },
    navigator: { mediaDevices: { enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'hp-1' }, { kind: 'audiooutput', deviceId: 'prog-1' }] } },
  });
  const result = await run();
  assert.equal(result.ready, false);
  assert.deepEqual({ ...result.failure }, { code: 'connect', role: 'program' });
  assert.deepEqual(recorded, { role: 'program', stage: 'setSinkId', errorName: 'NotAllowedError' });
});

test('EULA 2.5.0 and later disclose expanded problem-report diagnostics in both Chinese and English', () => {
  const eula = fs.readFileSync(path.join(__dirname, '..', 'EULA.txt'), 'utf8').replace(/\r\n/g, '\n');
  const [major, minor] = eula.match(/^Version: (\d+)\.(\d+)\.\d+$/m).slice(1).map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 5));
  assert.ok(eula.includes('自本版（2.5.0）起'));
  assert.ok(eula.includes('音訊裝置名稱、硬體識別碼或任何錄音'));
  assert.ok(eula.includes('NekoLive'));
  assert.ok(eula.includes('From this version (2.5.0)'));
  assert.ok(/never[\s\S]{0,80}audio device names,\s*hardware IDs,\s*or\s*recordings/.test(eula));
});

test('EULA discloses what a card drop uploads, in both Chinese and English', () => {
  const eula = fs.readFileSync(path.join(__dirname, '..', 'EULA.txt'), 'utf8').replace(/\r\n/g, '\n');
  for (const text of ['自本版（2.6.0）起', '含你放入卡片的立繪', '無法收回',
    'From this version (2.6.0)', 'including the portrait you placed on the card', 'cannot be\nrecalled',
    '於上傳約 4 天', '不會立即刪除', '不會自動刪除',
    'about 4 days after upload', 'does not immediately delete', 'not deleted automatically']) {
    assert.ok(eula.includes(text), text);
  }
});

test('panel feedback collector queries .view.is-active[data-view] instead of stale .view.active', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-feedback.js'), 'utf8');
  assert.match(source, /document\.querySelector\(['"]\.view\.is-active\[data-view\]['"]\)/);
  assert.doesNotMatch(source, /document\.querySelector\(['"]\.view\.active\[data-view\]['"]\)/);
});

test('expanded LOG_NOISE filters nekolive/backup polling and christmas assets while keeping real errors', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'feedback-noise-250-'));
  try {
    const logLines = [
      '[2026-12-14 10:00:00.000] [INFO] [API] GET /api/nekolive/status -> 200',
      '[2026-12-14 10:00:01.000] [INFO] [API] GET /api/backup/status -> 200',
      '[2026-12-14 10:00:02.000] [INFO] [API] GET /christmas?part=card -> 200',
      '[2026-12-14 10:00:03.000] [INFO] [API] GET /assets/christmas/manifest.json -> 304',
      '[2026-12-14 10:00:04.000] [ERROR] [NekoLive] 輪詢逾時',
    ];
    fs.writeFileSync(path.join(tmpDir, 'server-2026-12-14.log'), `${logLines.join('\n')}\n`, 'utf8');
    const diagnostics = feedbackReport.collectDiagnostics({ logDir: tmpDir });
    assert.equal(diagnostics.logs.available, true);
    assert.ok(diagnostics.logs.recent.every((line) => !line.includes('/api/nekolive/status')));
    assert.ok(diagnostics.logs.recent.every((line) => !line.includes('/api/backup/status')));
    assert.ok(diagnostics.logs.recent.every((line) => !line.includes('/christmas?part=card')));
    assert.ok(diagnostics.logs.recent.every((line) => !line.includes('/assets/christmas/manifest.json')));
    assert.ok(diagnostics.logs.warnings.some((line) => line.includes('[NekoLive] 輪詢逾時')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('appSummary emits 3 zero-PII diagnostic lines and strips custom template IDs and account secrets', () => {
  const builtCustom = feedbackReport.buildReport(baseInput(), {
    appSummary: {
      lyricTemplate: 'my-secret-custom-template-vtuber-name',
      setlistLayout: 'classic',
      setlistDisplayMode: 'single',
      nekoliveState: 'needs_reauth',
      youtubeAccountBackup: 'active',
      nekoliveAccountName: 'SECRET_NEKOLIVE_USER',
      youtubeEmail: 'secret@example.com',
    },
  });
  assert.equal(builtCustom.ok, true);
  const body = builtCustom.report.issueBody;
  assert.match(body, /- 歌詞／歌單設定：歌詞模板 客製模板；歌單版型 classic（單曲模式）/);
  assert.match(body, /- NekoLive 連線：需重新授權/);
  assert.match(body, /- YouTube 帳號備援工作階段：已登入（待命）/);
  assert.doesNotMatch(body, /my-secret-custom-template-vtuber-name/);
  assert.doesNotMatch(body, /SECRET_NEKOLIVE_USER/);
  assert.doesNotMatch(body, /secret@example\.com/);

  const builtBuiltin = feedbackReport.buildReport(baseInput(), {
    appSummary: {
      lyricTemplate: 'jizura',
      setlistLayout: 'now-playing',
      setlistDisplayMode: 'full',
      nekoliveState: 'connected',
      youtubeAccountBackup: 'inactive',
    },
  });
  assert.equal(builtBuiltin.ok, true);
  assert.match(builtBuiltin.report.issueBody, /- 歌詞／歌單設定：歌詞模板 jizura；歌單版型 now-playing（完整清單）/);
  assert.match(builtBuiltin.report.issueBody, /- NekoLive 連線：已連線/);
  assert.match(builtBuiltin.report.issueBody, /- YouTube 帳號備援工作階段：未登入/);
});
