'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const services = path.join(__dirname, '../server/services');
const { installStagedRelease } = require('../server/services/ytdlp-verified-release');
const version = '2026.11.01.123456';
const missing = () => Object.assign(new Error('spawn failed'), { code: 'ENOENT' });

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-dlp 測試 空間-'));
  t.after(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  const command = path.join(dir, 'yt-dlp.exe');
  const seed = path.join(dir, 'seed.exe');
  const state = path.join(dir, 'runtime-state.json');
  fs.writeFileSync(seed, 'approved seed');
  const env = {
    ELITESAND_PACKAGED: '1', ELITESAND_YTDLP_MUTABLE: '1',
    ELITESAND_YTDLP_PATH: command, ELITESAND_YTDLP_STATE_PATH: state,
    ELITESAND_YTDLP_SEED_PATH: seed,
    ELITESAND_YTDLP_SEED_HASH: crypto.createHash('sha256').update('approved seed').digest('hex'),
  };
  let calls = 0;
  const execFileImpl = async (exe) => {
    if (exe !== command) return { stdout: 'other tool' };
    calls++;
    if (!fs.existsSync(exe)) throw missing();
    return { stdout: version };
  };

  function load(name, overrides) {
    const filename = path.join(services, name + '.js');
    const mod = { exports: {} };
    const localRequire = require('node:module').createRequire(filename);
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
      module: mod,
      process: { env, platform: process.platform },
      require: id => Object.hasOwn(overrides, id) ? overrides[id] : localRequire(id),
    }, { filename });
    return mod.exports;
  }

  let finishDownload;
  const download = new Promise(resolve => { finishDownload = resolve; });
  const release = {
    latestRelease: async () => ({ version }),
    stageVerifiedRelease: async (target) => {
      await download;
      const stage = target + '.staging';
      fs.writeFileSync(stage, 'verified nightly');
      return stage;
    },
    installStagedRelease,
  };
  const telemetry = [];
  const commandModule = require('../server/utils/ytdlp-command');
  const common = {
    '../utils/ytdlp-command': { ...commandModule, getYtdlpCommand: () => command },
    '../utils/logger': { createLogger: () => ({ warn() {}, info() {} }) },
    './mac-beta-diagnostics': {},
  };
  const updater = load('ytdlp-updater', {
    ...common,
    child_process: { execFile: (exe, args, opts, cb) => {
      execFileImpl(exe).then(result => cb(null, result), cb);
    } },
    './ytdlp-verified-release': release,
  });
  const system = load('system-check', {
    ...common,
    './ytdlp-updater': updater,
    './ytdlp-compatibility': { getStatus: () => ({}) },
    './ffmpeg-provider': { resolveFfmpegPaths: () => null, getDownloadInfo: () => ({}) },
    './usage-telemetry': { recordDependency: (...args) => telemetry.push(args) },
  });
  const probe = options => system.getSystemCheck({ execFileImpl, ...options });
  return { updater, probe, command, seed, state, telemetry, finishDownload, release, calls: () => calls };
}

test('遺失工作副本可修復，下載中不送 missing，完成後立即刷新快取', async (t) => {
  const f = fixture(t);
  const initial = (await f.probe()).ytdlp;
  assert.equal(initial.failureReason, 'missing');
  assert.equal(initial.repairable, true);
  f.telemetry.length = 0;
  const repair = f.updater.runUpdate();
  assert.strictEqual(f.updater.runUpdate(), repair);
  try {
    const callsBefore = f.calls();
    assert.equal((await f.probe()).ytdlp.failureReason, 'updating');
    assert.equal((await f.updater.checkUpdate(true)).failureReason, 'updating');
    assert.equal(f.calls(), callsBefore);
    assert.equal(f.telemetry.some(([tool]) => tool === 'ytdlp'), false);
  } finally {
    f.finishDownload();
  }
  assert.equal((await repair).ok, true);
  assert.equal((await f.probe()).ytdlp.available, true);
  assert.equal(JSON.parse(fs.readFileSync(f.state, 'utf8')).provenance, 'official-update');
  assert.equal(fs.readFileSync(f.seed, 'utf8'), 'approved seed');
  fs.unlinkSync(f.command);
  assert.equal((await f.probe()).ytdlp.failureReason, 'missing');
});

test('驗證失敗後仍可重試，統計使用現有的 error', async (t) => {
  const f = fixture(t);
  f.release.stageVerifiedRelease = async () => { throw new Error('invalid signature'); };
  assert.equal((await f.updater.runUpdate()).ok, false);
  const status = (await f.probe()).ytdlp;
  assert.equal(status.failureReason, 'error');
  assert.equal(status.repairable, true);
  assert.deepEqual(f.telemetry.find(([tool]) => tool === 'ytdlp'), ['ytdlp', 'error']);
  assert.equal(fs.existsSync(f.command), false);
  assert.equal(fs.existsSync(f.state), false);
});

test('既有檔案回 ENOENT 時應判成無法執行', async (t) => {
  const f = fixture(t);
  fs.writeFileSync(f.command, 'executable with missing interpreter');
  const status = (await f.probe({ execFileImpl: async () => { throw missing(); } })).ytdlp;
  assert.equal(status.failureReason, 'error');
  assert.deepEqual(f.telemetry.find(([tool]) => tool === 'ytdlp'), ['ytdlp', 'error']);
});

test('缺檔修復寫入信任資料失敗時移除新檔並清理暫存', (t) => {
  const f = fixture(t);
  const stage = f.command + '.staging';
  fs.writeFileSync(stage, 'verified nightly');
  assert.throws(() => installStagedRelease(f.command, stage, () => {
    throw new Error('trust write failed');
  }, { repairMissing: true }), /trust write failed/);
  assert.equal(fs.existsSync(f.command), false);
  assert.equal(fs.existsSync(stage), false);
});

test('可攜版啟動器選用隨附工具的完整路徑', () => {
  const launcher = fs.readFileSync(path.join(__dirname, '../tools/build-portable.ps1'), 'utf8');
  assert.ok(launcher.includes('set "ELITESAND_YTDLP_PATH=%~dp0tools\\yt-dlp.exe"'));
});

test('探測先開始而更新先完成時，舊的 ENOENT 不會污染快取或統計', async (t) => {
  const f = fixture(t);
  let finishProbe;
  const blocked = new Promise(resolve => { finishProbe = resolve; });
  const checking = f.probe({ execFileImpl: async exe => {
    if (exe !== f.command) return { stdout: 'other tool' };
    await blocked;
    throw missing();
  } });
  try {
    const repair = f.updater.runUpdate();
    f.finishDownload();
    assert.equal((await repair).ok, true);
  } finally {
    finishProbe();
  }
  assert.equal((await checking).ytdlp.failureReason, 'updating');
  assert.equal(f.telemetry.some(([tool]) => tool === 'ytdlp'), false);
  assert.equal((await f.probe()).ytdlp.available, true);
});

test('受保護的原始檔被改動時，拒絕下載和修復', async (t) => {
  const f = fixture(t);
  fs.writeFileSync(f.seed, 'tampered seed');
  let contacted = false;
  f.release.latestRelease = async () => { contacted = true; return { version }; };
  assert.equal((await f.updater.runUpdate()).ok, false);
  assert.equal(contacted, false);
  assert.equal(fs.existsSync(f.command), false);
});

test('其他程序先補回工作副本時，修復不得覆寫該檔', (t) => {
  const f = fixture(t);
  const stage = f.command + '.staging';
  fs.writeFileSync(f.command, 'restored by another process');
  fs.writeFileSync(stage, 'verified nightly');
  assert.throws(() => installStagedRelease(f.command, stage, () => {
    assert.fail('目標已存在，不得寫入信任紀錄');
  }, { repairMissing: true }), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(f.command, 'utf8'), 'restored by another process');
  assert.equal(fs.existsSync(stage), false);
});

test('實際執行含中文與空格的路徑，並區分缺少直譯器與檔案真的消失', {
  skip: process.platform === 'win32',
}, async (t) => {
  const f = fixture(t);
  const updater = require('../server/services/ytdlp-updater');
  fs.writeFileSync(f.command, `#!/bin/sh\nprintf '%s\\n' '${version}'\n`, { mode: 0o755 });
  assert.deepEqual(await updater.probeDependency(f.command), { available: true, version });
  fs.writeFileSync(f.command, '#!/nonexistent-ytdlp-test-interpreter\n');
  assert.equal((await updater.probeDependency(f.command)).failureReason, 'error');
  fs.unlinkSync(f.command);
  assert.equal((await updater.probeDependency(f.command)).failureReason, 'missing');
});

test('設定頁區分準備中、逾時、缺檔與可修復的失敗，五種語言均有提示', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-style-sync.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('    let repairMode =');
  const end = source.indexOf('    const checkVersion', start);
  assert.ok(start >= 0 && end > start);
  const { catalogs, LOCALES } = require('../public/js/i18n');
  for (const locale of LOCALES) {
    const dom = { ytdlpVersion: {}, ytdlpUpdateRow: {}, ytdlpUpdateBtn: {}, ytdlpUpdateLabel: {}, ytdlpLatest: {} };
    let message;
    const catalog = catalogs[locale];
    const t = (key, vars) => catalog[key].replace('{tool}', vars?.tool || '');
    const ctx = { dom, t, window: { I18n: { translate: value => value } }, showMsg: text => { message = text; } };
    vm.runInNewContext(source.slice(start, end) + '\nglobalThis.render = applyCheck;', ctx);
    ctx.render({ available: false, failureReason: 'updating' });
    assert.equal(dom.ytdlpVersion.textContent, t('system.ytdlpUpdating'));
    assert.equal(dom.ytdlpUpdateRow.hidden, true);
    ctx.render({ available: false, failureReason: 'timeout' });
    assert.equal(dom.ytdlpVersion.textContent, t('guide.toolProbeTimeout', { tool: 'yt-dlp' }));
    ctx.render({ available: false, failureReason: 'missing' });
    assert.equal(message, t('system.ytdlpMissingHint'));
    ctx.render({ available: false, failureReason: 'missing', repairable: true });
    assert.equal(dom.ytdlpUpdateRow.hidden, false);
    assert.equal(dom.ytdlpUpdateBtn.textContent, t('system.ytdlpRepair'));
    assert.equal(dom.ytdlpLatest.textContent, t('system.ytdlpRepairHint'));
    ctx.render({ available: false, failureReason: 'error', repairable: true });
    assert.equal(dom.ytdlpLatest.textContent, t('system.ytdlpRepairFailed'));
  }
});

test('更新驗證失敗且回復舊檔失敗時，保留可修復的 error 狀態', async (t) => {
  const f = fixture(t);
  fs.writeFileSync(f.command, 'trusted runtime before update');
  f.updater.writeApprovedRuntimeTrust(version);
  f.release.latestRelease = async () => ({ version: '2026.11.02.123456' });
  f.release.installStagedRelease = (target, stage) => {
    fs.unlinkSync(stage);
    fs.unlinkSync(target);
    throw new Error('trust write and rollback failed');
  };
  f.finishDownload();
  assert.equal((await f.updater.runUpdate()).ok, false);
  const status = (await f.probe()).ytdlp;
  assert.equal(status.failureReason, 'error');
  assert.equal(status.repairable, true);
  assert.deepEqual(f.telemetry.find(([tool]) => tool === 'ytdlp'), ['ytdlp', 'error']);
});

function settingsFixture() {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-style-sync.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('    let repairMode =');
  const end = source.lastIndexOf('\n  }\n})();');
  assert.ok(start >= 0 && end > start);
  const requests = [], timers = [], toasts = [];
  const handlers = {};
  const button = () => ({
    disabled: false,
    addEventListener(_name, handler) { this.handle = handler; },
    click() { if (!this.disabled) return this.handle(); },
  });
  const dom = {
    ytdlpVersion: {}, ytdlpUpdateRow: { hidden: true }, ytdlpCheckBtn: button(),
    ytdlpUpdateBtn: button(), ytdlpLatest: {},
  };
  let locale = 'zh-TW', message = '';
  const ctx = {
    dom, t: key => locale + ':' + key,
    window: { addEventListener: (key, handler) => { handlers[key] = handler; } },
    showMsg: value => { message = value; },
    fetch(url, options) {
      return new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }));
    },
    clearTimeout() {}, setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; },
    AppShared: { showToast: (...args) => toasts.push(args) }, refreshCompatibility() {},
  };
  vm.runInNewContext(source.slice(start, end), ctx);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function answer(i, body) {
    requests[i].resolve({ ok: true, json: async () => body });
    await flush();
  }
  return { dom, requests, toasts, timers, answer, flush, message: () => message,
    translate: () => { locale = 'en'; handlers['i18n:change'](); } };
}

const missingStatus = { available: false, failureReason: 'missing', repairable: true };
test('late version checks cannot overwrite or unlock a running repair', async () => {
  for (const lateDuring of [true, false]) {
    const f = settingsFixture();
    f.dom.ytdlpCheckBtn.click();
    await f.answer(0, missingStatus);
    f.dom.ytdlpCheckBtn.click();
    f.dom.ytdlpUpdateBtn.click();
    f.translate();
    assert.equal(f.dom.ytdlpVersion.textContent, 'en:system.ytdlpUpdating');
    assert.equal(f.message(), 'en:system.ytdlpUpdating');
    if (lateDuring) {
      f.requests[1].reject(new Error('old failure')); await f.flush();
      assert.equal(f.dom.ytdlpCheckBtn.disabled, true);
      assert.equal(f.dom.ytdlpUpdateBtn.disabled, true);
      assert.equal(f.dom.ytdlpVersion.textContent, 'en:system.ytdlpUpdating');
    }
    await f.answer(2, { ok: true, currentVersion: version, downloadVerified: false });
    if (!lateDuring) await f.answer(1, missingStatus);
    assert.equal(f.dom.ytdlpVersion.textContent, version);
    assert.equal(f.dom.ytdlpUpdateRow.hidden, true);
    assert.equal(f.dom.ytdlpCheckBtn.disabled, false);
    assert.equal(f.toasts.at(-1)[1], 'warning', 'audio verification still reported separately');
    f.dom.ytdlpCheckBtn.click();
    assert.equal(f.requests.length, 4);
    await f.answer(3, { available: true, currentVersion: version, latestVersion: version });
  }
});

test('a real repair failure retains its localized retry even if an old check reports updating', async () => {
  const f = settingsFixture();
  f.dom.ytdlpCheckBtn.click(); await f.answer(0, missingStatus);
  f.dom.ytdlpCheckBtn.click(); f.dom.ytdlpUpdateBtn.click();
  await f.answer(2, { ok: false });
  await f.answer(1, { available: false, failureReason: 'updating' });
  f.translate();
  assert.equal(f.dom.ytdlpLatest.textContent, 'en:system.ytdlpRepairFailed');
  assert.equal(f.dom.ytdlpUpdateRow.hidden, false);
  assert.equal(f.dom.ytdlpUpdateBtn.disabled, false);
  assert.equal(f.timers.length, 0, 'stale pending work does not start polling');
  f.dom.ytdlpUpdateBtn.click();
  assert.equal(f.requests[3].options.method, 'POST');
  await f.answer(3, { ok: false });
});
