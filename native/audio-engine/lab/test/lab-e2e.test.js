// SPDX-License-Identifier: MPL-2.0
'use strict';
// Lab 試用介面的端對端測試：真的啟動 Lab 伺服器＋引擎（模擬後端），用 Playwright 操作網頁。
//   ES_VOCAL_ENGINE=<引擎執行檔> LAB_E2E_OUT=<截圖與影片資料夾> node --test native/audio-engine/lab/test/lab-e2e.test.js
// Playwright 不在這個倉庫的相依套件裡：找不到時跳過。

const test = require('node:test');
const assert = require('node:assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let playwright = null;
try { playwright = require('playwright'); } catch (_) { /* 跳過 */ }

const ENGINE = process.env.ES_VOCAL_ENGINE || '';
const OUT = process.env.LAB_E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'lab-e2e-'));
const PORT = 3900 + Math.floor(Math.random() * 80);
const SERVER = path.join(__dirname, '..', 'server.js');

function waitFor(fn, timeoutMs = 15000, stepMs = 100) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const v = await fn();
        if (v) return resolve(v);
      } catch (_) { /* retry */ }
      if (Date.now() - t0 > timeoutMs) return reject(new Error('timeout waiting'));
      setTimeout(tick, stepMs);
    };
    tick();
  });
}

test('Lab UI end-to-end with the simulated backend', { skip: !playwright || !ENGINE ? 'playwright or ES_VOCAL_ENGINE missing' : false, timeout: 240000 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const settings = path.join(OUT, `lab-e2e-settings-${PORT}.json`);
  try { fs.unlinkSync(settings); } catch (_) { /* none */ }
  const profDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-e2e-profiles-'));
  const server = spawn(process.execPath, [SERVER, '--engine', ENGINE, '--sim', '--settings', settings, '--profiles', profDir, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let serverOut = '';
  server.stdout.on('data', (d) => { serverOut += d; });
  server.stderr.on('data', (d) => { serverOut += d; });
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, recordVideo: { dir: OUT, size: { width: 1400, height: 1000 } }, acceptDownloads: true });
  const page = await context.newPage();
  const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: true });
  try {
    await waitFor(() => serverOut.includes('介面 / UI'));
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector('#enginePill[data-state="ready"]', { timeout: 15000 });
    await waitFor(async () => (await page.textContent('#gateTitle')).includes('已停止'));
    await page.waitForSelector('[data-preset="speech"].on');  // 第一次啟動自動套用「講話」
    assert.ok(await page.isHidden('#engineDown'), 'no engine warning while the engine is healthy');
    await shot('01-stopped.png');

    // 設備情境：USB 麥克風有耳機孔
    await page.click('[data-scenario="usb_mic_jack"]');
    await page.waitForSelector('#scenarioAdvice:not([hidden])');
    assert.match(await page.textContent('#scenarioAdvice'), /同一個 USB 裝置/);

    // 選裝置、啟動 → 安全靜音
    await page.selectOption('#selInput', 'sim:capture');
    await page.selectOption('#selOutput', 'sim:playback');
    await page.click('#btnStart');
    await page.waitForSelector('#gate[data-gate="safety"]');
    assert.match(await page.textContent('#gateTitle'), /安全靜音/);
    await page.waitForTimeout(800);
    assert.equal((await page.textContent('#vOut')).trim(), '-inf', 'program output must be silent before confirm');
    await shot('02-safety-muted.png');

    // 確認解除靜音：要按兩次
    await page.click('#btnConfirm');
    await page.waitForSelector('#btnConfirm.armed');
    assert.equal(await page.getAttribute('#gate', 'data-gate'), 'safety');
    await page.click('#btnConfirm');
    await page.waitForSelector('#gate[data-gate="live"]');
    await waitFor(async () => (await page.textContent('#vOut')).trim() !== '-inf');

    // 預設組、整鏈旁通、壓縮參數
    await page.click('[data-preset="singing"]');
    await page.waitForSelector('[data-preset="singing"].on');
    await page.check('#chainBypass');
    await waitFor(async () => (await page.textContent('#gateSub')).includes('整鏈旁通'));
    await page.uncheck('#chainBypass');
    const thr = page.locator('[data-fx="compressor"] input[type="range"]').first();
    await thr.fill('-45');
    await page.waitForTimeout(600);
    await shot('03-live-singing.png');

    // 監聽：選耳機、開始、只送殘響；再開處理後人聲 → 硬體直通的梳狀濾波警告
    await page.selectOption('#selMonitor', 'sim:headphones');
    await page.waitForSelector('#btnMonStart:not([disabled])');
    await page.click('#btnMonStart');
    await waitFor(async () => (await page.textContent('#monState')).includes('執行中'));
    await page.locator('#mixWet').fill('80');
    await page.waitForTimeout(500);
    await waitFor(async () => (await page.textContent('#monLatency')).includes('估計延遲'));
    await waitFor(async () => (await page.textContent('#vMon')).trim() !== '-inf');
    await page.locator('#mixProc').fill('50');
    await waitFor(async () => (await page.textContent('#monWarn')).includes('梳狀濾波'));
    await shot('04-monitor-wet-only-warning.png');
    await page.locator('#mixProc').fill('0');

    // 使用者靜音 → 解除
    await page.click('#btnMute');
    await page.waitForSelector('#gate[data-gate="muted"]');
    await page.click('#btnUnmuteUser');
    await page.waitForSelector('#gate[data-gate="live"]');

    // 引擎當掉 → 介面明顯提示 → 自動重啟後維持靜音
    const pids = execFileSync('pgrep', ['-f', `lab-e2e-settings-${PORT}`]).toString().trim().split(/\s+/).map(Number)
      .filter((p) => p !== server.pid);
    assert.ok(pids.length >= 1, 'engine pid');
    for (const p of pids) process.kill(p, 'SIGKILL');
    await page.waitForSelector('#engineDown:not([hidden])', { timeout: 10000 });
    await shot('05-engine-crashed.png');
    await page.waitForSelector('#enginePill[data-state="ready"]', { timeout: 20000 });
    await page.waitForSelector('#gate[data-gate="safety"]', { timeout: 20000 });
    assert.match(await page.textContent('#gateTitle'), /安全靜音/);
    await shot('06-restarted-still-muted.png');

    // Program 端點消失（例如螢幕睡眠）→ 淡出、故障提示；重新啟動仍從靜音開始
    await page.click('#btnConfirm');
    await page.click('#btnConfirm');
    await page.waitForSelector('#gate[data-gate="live"]');
    const token = await page.getAttribute('meta[name="lab-token"]', 'content');
    await page.evaluate(async (t) => {
      await fetch('/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': t }, body: JSON.stringify({ cmd: 'sim_fault', args: { kind: 'output_lost' } }) });
    }, token);
    await page.waitForSelector('#gate[data-gate="fault"]', { timeout: 10000 });
    assert.match(await page.textContent('#gateTitle'), /Program 輸出端點消失/);
    await shot('07-program-endpoint-lost.png');

    // 匯出報告
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnReport')]);
    const reportPath = path.join(OUT, 'lab-e2e-report.txt');
    await dl.saveAs(reportPath);
    const report = fs.readFileSync(reportPath, 'utf8');
    assert.match(report, /試用報告/);
    assert.match(report, /output_device_lost/);
    assert.match(report, /usb_mic_jack/);
    assert.doesNotMatch(report, /timed out|subscribe_failed/);

    // 安全：沒有通行碼的請求被拒絕
    const denied = await page.evaluate(async () => (await fetch('/api/snapshot')).status);
    assert.equal(denied, 403);
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) {
      const vp = await video.path();
      try { fs.renameSync(vp, path.join(OUT, 'lab-e2e-walkthrough.webm')); } catch (_) { /* keep */ }
    }
    server.kill('SIGTERM');
    await new Promise((r) => server.once('exit', r));
    try { fs.unlinkSync(settings); } catch (_) { /* none */ }
  }
});
