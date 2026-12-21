// SPDX-License-Identifier: MPL-2.0
'use strict';
// Lab 設定檔與自動切換的端對端測試：真的啟動 Lab 伺服器＋引擎（模擬後端），用 Playwright 操作網頁。
//   ES_VOCAL_ENGINE=<引擎執行檔> LAB_E2E_OUT=<截圖資料夾> node --test native/audio-engine/lab/test/lab-profiles-e2e.test.js
// Playwright 不在這個倉庫的相依套件裡：找不到時跳過。

const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let playwright = null;
try { playwright = require('playwright'); } catch (_) { /* 跳過 */ }

const ENGINE = process.env.ES_VOCAL_ENGINE || '';
const OUT = process.env.LAB_E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'lab-prof-e2e-'));
const PORT = 3980 + Math.floor(Math.random() * 15);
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

test('Lab：設定檔管理（複製、改名、存目前調整、匯出匯入、歷史還原、刪除、壞檔回退、出廠）與模擬事件自動切換',
  { skip: !playwright || !ENGINE ? 'playwright or ES_VOCAL_ENGINE missing' : false, timeout: 300000 }, async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const profDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-profiles-'));
    const server = spawn(process.execPath, [SERVER, '--engine', ENGINE, '--sim', '--settings', 'none', '--profiles', profDir, '--port', String(PORT)],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    let serverOut = '';
    server.stdout.on('data', (d) => { serverOut += d; });
    server.stderr.on('data', (d) => { serverOut += d; });
    const browser = await playwright.chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1400, height: 1100 }, acceptDownloads: true });
    const page = await context.newPage();
    page.on('dialog', (d) => d.accept());
    const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: true });
    const profFile = (id) => JSON.parse(fs.readFileSync(path.join(profDir, 'profiles', `${id}.json`), 'utf8'));
    const selectedId = () => page.getAttribute('#profileList .profile.selected', 'data-profile');
    try {
      await waitFor(() => serverOut.includes('介面 / UI'));
      await page.goto(`http://127.0.0.1:${PORT}/`);
      await page.waitForSelector('#enginePill[data-state="ready"]', { timeout: 15000 });
      // 第一次啟動：套用出廠講話（透過設定檔系統）
      await page.waitForSelector('#profileList .profile.active[data-profile="factory-speech"]', { timeout: 15000 });
      await page.selectOption('#selInput', 'sim:capture');
      await page.selectOption('#selOutput', 'sim:playback');
      await page.click('#btnStart');
      await page.waitForSelector('#gate[data-gate="safety"]');
      await page.click('#btnConfirm');
      await page.click('#btnConfirm');
      await page.waitForSelector('#gate[data-gate="live"]');
      await page.locator('#panelProfiles').scrollIntoViewIfNeeded();
      await shot('p01-profiles.png');

      // 出廠不可改：選出廠時修改類按鈕停用
      await page.click('[data-profile="factory-singing"]');
      assert.ok(await page.isDisabled('#btnProfRename'));
      assert.ok(await page.isDisabled('#btnProfDelete'));

      // 複製出廠唱歌 → 新的設定檔 → 套用
      await page.fill('#profName', '我的唱歌');
      await page.click('#btnProfDup');
      await page.waitForSelector('#profileList .profile.selected:has-text("我的唱歌")');
      const mine = await selectedId();
      assert.match(mine, /^p-/);
      await page.click('#btnProfApply');
      await page.waitForSelector(`#profileList .profile.active[data-profile="${mine}"]`);

      // 在效果面板調殘響濕度 → 存進這個設定檔 → 檔案內容改變，舊版留在歷史
      const before = profFile(mine).chain.find((e) => e.type === 'reverb').mix;
      const mix = page.locator('[data-fx="reverb"] input[type="range"]').first();
      await mix.fill('0.4');
      await mix.dispatchEvent('change');
      await page.waitForTimeout(500);
      await page.click('#btnProfSave');
      await waitFor(() => Math.abs(profFile(mine).chain.find((e) => e.type === 'reverb').mix - 0.4) < 1e-6);
      await waitFor(async () => (await page.locator('#selProfHistory option').count()) >= 1 && (await page.inputValue('#selProfHistory')) !== '');
      await shot('p02-saved-with-history.png');

      // 改名
      await page.fill('#profName', '我的唱歌（濕）');
      await page.click('#btnProfRename');
      await page.waitForSelector('#profileList .profile:has-text("我的唱歌（濕）")');

      // 匯出 → 匯入（成為新的設定檔）
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnProfExport')]);
      const exported = path.join(OUT, 'exported-profile.json');
      await dl.saveAs(exported);
      const ex = JSON.parse(fs.readFileSync(exported, 'utf8'));
      assert.equal(ex.format, 'elitesand-vocal-profile');
      await page.setInputFiles('#profImportFile', exported);
      await page.waitForSelector('#profileList .profile:has-text("我的唱歌（濕）（2）")');
      // 壞檔匯入：被拒絕、清單不變
      const badFile = path.join(OUT, 'bad-profile.json');
      fs.writeFileSync(badFile, '{"format":"elitesand-vocal-profile","version":2,"name":"壞","chain":[{"type":"reverb","mix":"很濕"}]}');
      const count = await page.locator('#profileList .profile').count();
      await page.setInputFiles('#profImportFile', badFile);
      await page.waitForSelector('#toast.err');
      assert.match(await page.textContent('#toast'), /必須是有限的數字/);
      assert.equal(await page.locator('#profileList .profile').count(), count);

      // 歷史還原：回到改濕度之前
      await page.click(`[data-profile="${mine}"]`);
      await waitFor(async () => (await page.inputValue('#selProfHistory')) !== '');
      const opts = await page.locator('#selProfHistory option').allTextContents();
      await page.selectOption('#selProfHistory', { index: opts.length - 1 });
      await page.click('#btnProfRestore');
      await waitFor(() => Math.abs(profFile(mine).chain.find((e) => e.type === 'reverb').mix - before) < 1e-6);

      // 套用失敗 → 自動回到上一個（模擬後端的示範按鈕：引擎拒絕壞內容）
      await page.click('#btnProfBroken');
      await waitFor(async () => /已自動回到上一個/.test(await page.textContent('#toast')));
      await waitFor(async () => /上一次套用失敗，已自動回到/.test(await page.textContent('#profStatus')));
      await page.waitForSelector(`#profileList .profile.active[data-profile="${mine}"]`);
      await shot('p03-rollback.png');

      // 自動切換：這首歌指定設定檔 → 歌曲開始 → 副歌 → 結束
      await page.locator('#panelAutomation').scrollIntoViewIfNeeded();
      await page.click('[data-profile="factory-speech"]');
      await page.click('#btnProfApply');
      await page.waitForSelector('#profileList .profile.active[data-profile="factory-speech"]');
      await page.fill('#autoSong', 'e2e-song');
      await page.selectOption('#autoSongProfile', mine);
      await waitFor(() => {
        try { return JSON.parse(fs.readFileSync(path.join(profDir, 'automation.json'), 'utf8')).songProfiles['e2e-song'] === mine; } catch (_) { return false; }
      });
      await page.click('[data-ev="song_start"]');
      await page.waitForSelector(`#profileList .profile.active[data-profile="${mine}"]`, { timeout: 10000 });
      await page.click('[data-ev="singing"][data-active="true"]');
      await page.click('[data-ev="section"][data-name="chorus"]');
      await waitFor(async () => /開始 chorus-reverb/.test(await page.textContent('#autoLog')));
      await waitFor(async () => /臨時變化 chorus-reverb/.test(await page.textContent('#autoState')));
      await page.click('[data-ev="singing"][data-active="false"]');
      await waitFor(async () => /開始 idle-gate/.test(await page.textContent('#autoLog')), 8000);
      await shot('p04-automation.png');
      await page.click('[data-ev="song_end"]');
      await waitFor(async () => /等 2500 ms/.test(await page.textContent('#autoLog')));
      await page.waitForSelector('#profileList .profile.active[data-profile="factory-speech"]', { timeout: 10000 });

      // 手動指定會暫停自動化
      await page.selectOption('#autoManual', 'factory-singing-heavy-reverb');
      await page.waitForSelector('#profileList .profile.active[data-profile="factory-singing-heavy-reverb"]');
      await page.click('[data-ev="song_start"]');
      await page.waitForTimeout(1500);
      assert.ok(await page.isVisible('#profileList .profile.active[data-profile="factory-singing-heavy-reverb"]'), '手動期間不自動切換');
      await page.click('[data-ev="manual-off"]');
      await page.waitForSelector(`#profileList .profile.active[data-profile="${mine}"]`, { timeout: 10000 });

      // 刪除 → 出廠還原
      await page.click(`[data-profile="${mine}"]`);
      await page.click('#btnProfDelete');
      await waitFor(async () => !(await page.isVisible(`[data-profile="${mine}"]`)));
      assert.ok(fs.readdirSync(path.join(profDir, 'history', mine)).some((f) => f.includes('deleted')), '刪除的留在歷史');
      await page.click('#btnProfFactory');
      await page.waitForSelector('#profileList .profile.active[data-profile="factory-speech"]');
      await shot('p05-after-factory-reset.png');

      // 整個過程：引擎沒有故障、輸出一直有聲音
      const token = await page.getAttribute('meta[name="lab-token"]', 'content');
      const health = await page.evaluate(async (t) => (await (await fetch('/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': t }, body: JSON.stringify({ cmd: 'health' }) })).json()).result, token);
      assert.equal(health.faults, 0);
      assert.equal(await page.getAttribute('#gate', 'data-gate'), 'live');
    } finally {
      await context.close();
      await browser.close();
      server.kill('SIGTERM');
      await new Promise((r) => server.once('exit', r));
    }
  });
