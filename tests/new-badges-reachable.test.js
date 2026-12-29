'use strict';

// NEW 標記的「門」只該為「打開門就看得到」的功能亮起（2026-12-07 使用者回報：頂部「畫面」一直亮 NEW，
// 進去卻找不到任何 NEW——因為門沒檢查功能元素是不是被條件隱藏，例如依模板 hidden 的文字PV 欄位）。
// 用真的 Chromium 跑真的 public/js/new-badges.js；沒有瀏覽器時可設 ELITESAND_SKIP_BROWSER_TESTS=1。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SKIP = process.env.ELITESAND_SKIP_BROWSER_TESTS === '1';
const SCRIPT = path.join(__dirname, '..', 'public', 'js', 'new-badges.js');

async function launchBrowser(chromium) {
  const args = ['--no-sandbox', '--disable-dev-shm-usage'];
  if (process.env.ELITESAND_TEST_BROWSER) return chromium.launch({ executablePath: process.env.ELITESAND_TEST_BROWSER, args });
  try {
    return await chromium.launch({ args });
  } catch (error) {
    const dir = process.env.PLAYWRIGHT_BROWSERS_PATH;
    const found = dir && fs.existsSync(dir) ? fs.readdirSync(dir)
      .filter((n) => /^chromium_headless_shell-\d+$/.test(n)).sort().reverse()
      .map((n) => path.join(dir, n, 'chrome-headless-shell-linux64', 'chrome-headless-shell'))
      .find((p) => fs.existsSync(p)) : null;
    if (!found) throw error;
    return chromium.launch({ executablePath: found, args });
  }
}

// 頂部分頁 + 三個頁面 + 各種條件隱藏。功能代號借用 new-badges.js 已登記的（日期固定在 2026-12-07，不會過期）。
const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>.view{display:none}.view.is-active{display:block}
.oslim-panel .oslim-tab-off{display:none!important}</style></head><body>
<nav>
  <button class="nav-item" data-nav="live" type="button">直播</button>
  <button class="nav-item" data-nav="screen" type="button">畫面</button>
  <button class="nav-item" data-nav="sys" type="button">設定</button>
  <button class="nav-item" data-nav="gone" type="button">已移除</button>
</nav>
<div class="view is-active" data-view="live"><p>直播頁沒有新功能</p></div>
<div class="view" data-view="screen">
  <div id="cond-box" hidden><label id="cond-el" data-new-feature="jizura-flair">華麗度</label></div>
  <section class="oslim-panel">
    <div role="tablist"><button class="oslim-tab is-active" data-tab="quick" type="button">快速</button><button class="oslim-tab" data-tab="fine" type="button">細部</button></div>
    <section class="oslim-section" data-oslim-tab="quick" role="tabpanel"><p>快速</p></section>
    <section class="oslim-section oslim-tab-off" data-oslim-tab="fine" role="tabpanel"><button id="tab-el" data-new-feature="audio-viz" data-new-placement="after" type="button">音波背景</button></section>
  </section>
</div>
<div class="view" data-view="sys">
  <details id="det"><summary>進階</summary><label id="det-el" data-new-feature="spout-gpu">顯示卡</label></details>
  <div id="platform-card" hidden><label id="platform-el" data-new-feature="ai-storage">AI 存放位置</label></div>
</div>
<div class="view" data-view="gone" hidden><label id="gone-el" data-new-feature="precise-sync">已移除的功能</label></div>
</body></html>`;

test('NEW 門：只為「打開門就看得到」的功能亮，被條件隱藏的功能不亮', { skip: SKIP, timeout: 120000 }, async () => {
  const { chromium } = require('playwright');
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { const fixed = Date.parse('2026-12-07T00:00:00'); Date.now = () => fixed; });
    await page.setContent(HTML);
    await page.addScriptTag({ path: SCRIPT });
    const doors = () => page.evaluate(() => {
      window.NewBadges.refreshDoors();
      const out = {};
      document.querySelectorAll('.new-badge--door').forEach((d) => {
        const host = d.parentElement;
        out[host.dataset.nav || host.dataset.tab || host.tagName.toLowerCase()] = true;
      });
      return out;
    });

    // 1. 條件隱藏的欄位（hidden 屬性）在非使用中的頁面裡：不算可達，「畫面」不能因它亮
    // 2. 非使用中的分頁面板裡的功能（沒有 id／aria-controls，靠 data-oslim-tab 對應）：分頁亮、頁面也亮
    // 3. 收合的 <details> 裡的功能：摘要與頁面都亮
    // 4. 平台條件隱藏的卡片、被移除（hidden）的頁面：都不亮
    let d = await doors();
    assert.equal(d.screen, true, '畫面：分頁裡有 audio-viz');
    assert.equal(d.fine, true, '細部分頁要亮');
    assert.equal(d.quick, undefined, '快速分頁裡沒東西');
    assert.equal(d.sys, true, '設定：收合區裡有 spout-gpu');
    assert.equal(d.summary, true, '收合區摘要要亮');
    assert.equal(d.gone, undefined, 'hidden 的頁面（已移除功能）不亮');
    assert.equal(d.live, undefined);

    // 條件隱藏的 jizura-flair 單獨存在時，「畫面」不該亮：先把能到達的 audio-viz 標成看過
    await page.evaluate(() => window.NewBadges.markSeen('audio-viz'));
    d = await doors();
    assert.equal(d.screen, undefined, '只剩條件隱藏的功能時，畫面不亮');
    assert.equal(d.fine, undefined);
    assert.equal(d.sys, true);

    // 已展開的收合區：摘要不再掛（既有行為）
    await page.evaluate(() => { document.getElementById('det').open = true; });
    d = await doors();
    assert.equal(d.summary, undefined);
    assert.equal(d.sys, true, '展開後 spout-gpu 的標記自己在頁面裡，頁面還是亮');

    // 6. 條件改變（例如換成文字PV 模板）：隱藏的欄位被顯示出來，不用等任何點擊，門自己重新計算
    await page.evaluate(() => { document.getElementById('cond-box').hidden = false; });
    await page.waitForFunction(() => !!document.querySelector('.nav-item[data-nav="screen"] .new-badge--door'), null, { timeout: 3000 });
    // 7. 條件再度改變：藏回去，門又熄掉
    await page.evaluate(() => { document.getElementById('cond-box').hidden = true; });
    await page.waitForFunction(() => !document.querySelector('.nav-item[data-nav="screen"] .new-badge--door'), null, { timeout: 3000 });

    // 看過就熄：被隱藏平台卡片裡的 ai-storage 始終沒有任何門
    assert.equal(await page.evaluate(() => window.NewBadges.reachable(document.getElementById('platform-el'))), false);
    assert.equal(await page.evaluate(() => window.NewBadges.reachable(document.getElementById('det-el'))), true);
    assert.equal(await page.evaluate(() => window.NewBadges.reachable(document.getElementById('tab-el'))), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('「清除所有 NEW」：所有功能記成看過、畫面上的 NEW 與門全部收掉、按鈕變成不能按', { skip: SKIP, timeout: 120000 }, async () => {
  const { chromium } = require('playwright');
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { const fixed = Date.parse('2026-12-07T00:00:00'); Date.now = () => fixed; });
    // 要讀得到 localStorage，頁面得有正常的網址：用假網址回傳測試頁
    await page.route('http://new-badges.test/', (route) => route.fulfill({ contentType: 'text/html', body: HTML.replace('<nav>', '<button id="help-clear-new" type="button">清除所有 NEW</button><nav>') }));
    await page.goto('http://new-badges.test/');
    await page.addScriptTag({ path: SCRIPT });
    await page.evaluate(() => window.NewBadges.refreshDoors());
    assert.ok(await page.evaluate(() => document.querySelectorAll('.new-badge').length > 0), '清除前有 NEW');
    assert.equal(await page.evaluate(() => document.getElementById('help-clear-new').disabled), false);
    await page.click('#help-clear-new');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.new-badge').length), 0, '清除後一個 NEW 都不剩');
    assert.equal(await page.evaluate(() => document.getElementById('help-clear-new').disabled), true, '沒有 NEW 時按鈕不能按');
    const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('elitesand.newFeaturesSeen') || '{}'));
    for (const id of ['audio-viz', 'jizura-flair', 'spout-gpu', 'ai-storage', 'player-mode']) assert.ok(seen[id], `${id} 記成看過`);
    // 條件改變後也不會再冒出來
    await page.evaluate(() => { document.getElementById('cond-box').hidden = false; window.NewBadges.scan(); window.NewBadges.refreshDoors(); });
    assert.equal(await page.evaluate(() => document.querySelectorAll('.new-badge').length), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('NEW 圓點：放進元素裡、不帶文字；停用中的按鈕放後面；文字被整段改寫後自己補回去', { skip: SKIP, timeout: 120000 }, async () => {
  const { chromium } = require('playwright');
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { const fixed = Date.parse('2026-12-07T00:00:00'); Date.now = () => fixed; });
    await page.setContent(`<!doctype html><html><body>
      <button id="wide" type="button" data-new-feature="lyrics-word-timing" data-new-placement="after">歌詞時間軸編輯…</button>
      <button id="off" type="button" data-new-feature="practice-loop" disabled>A–B 循環</button>
      <label><span id="lbl" data-new-feature="per-song-volume">記住每首歌的音量</span></label>
    </body></html>`);
    await page.addScriptTag({ path: SCRIPT });
    const state = () => page.evaluate(() => {
      const one = (id) => { const el = document.getElementById(id); const inside = el.querySelector('.new-badge'); const after = el.nextElementSibling?.classList.contains('new-badge') ? el.nextElementSibling : null; return { inside: !!inside, after: !!after, text: (inside || after)?.textContent || '' }; };
      return { wide: one('wide'), off: one('off'), lbl: one('lbl') };
    });
    let s = await state();
    // 舊的 data-new-placement="after" 也放進按鈕裡（疊在右上角，不另外佔一行）
    assert.deepEqual(s.wide, { inside: true, after: false, text: '' });
    // 停用中的按鈕點不到裡面的圓點：放在按鈕後面
    assert.deepEqual(s.off, { inside: false, after: true, text: '' });
    assert.deepEqual(s.lbl, { inside: true, after: false, text: '' });
    // 換語言或程式改字會把整段文字（連同圓點）換掉：要自己補回去
    await page.evaluate(() => { document.getElementById('wide').textContent = 'Lyrics timeline editor…'; });
    await page.waitForFunction(() => !!document.querySelector('#wide .new-badge'), null, { timeout: 3000 });
    // 看過之後拿掉就不再補
    await page.click('#wide');
    await page.evaluate(() => { document.getElementById('wide').textContent = '歌詞時間軸編輯…'; });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => !!document.querySelector('#wide .new-badge')), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('點 NEW 圓點只清提示，不開始自動對時或切換設定', { skip: SKIP, timeout: 120000 }, async () => {
  const { chromium } = require('playwright');
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html><body>
      <button id="offset-auto" type="button" data-new-feature="auto-sync" data-new-placement="after">自動對時</button>
      <button id="offset-auto-undo" type="button" hidden>還原</button>
      <label id="option" for="remember"><span data-new-feature="per-song-volume">記住每首歌的音量</span></label>
      <input id="remember" type="checkbox">
      <span id="other-auto" data-new-feature="auto-sync">自動對時</span>
    </body></html>`);
    await page.addStyleTag({ path: path.join(__dirname, '..', 'public', 'css', 'panel.css') });
    await page.evaluate(() => {
      Date.now = () => Date.parse('2026-12-07T00:00:00');
      window.requests = [];
      window.AppShared = { state: { currentTrackIndex: 0, playlist: [{ id: 'track-1' }] } };
      window.SocketClient = {
        on() {},
        sendWithCallback(command, payload, callback) {
          window.requests.push({ command, payload });
          callback({ ok: true, reason: 'NO_TIMESTAMPS' });
        },
      };
    });
    await page.addScriptTag({ path: path.join(__dirname, '..', 'public', 'js', 'auto-sync.js') });
    await page.addScriptTag({ path: SCRIPT });

    await page.locator('#offset-auto .new-badge').click();
    assert.deepEqual(await page.evaluate(() => window.requests), []);
    assert.equal(await page.locator('.new-badge[data-feature="auto-sync"]').count(), 0);

    await page.locator('#option .new-badge').click();
    assert.equal(await page.locator('#remember').isChecked(), false);
    assert.equal(await page.locator('#option .new-badge').count(), 0);

    await page.locator('#offset-auto').click();
    assert.deepEqual(await page.evaluate(() => window.requests), [
      { command: 'offset:auto', payload: { trackId: 'track-1', explicit: true } },
    ]);
    await page.locator('#option').click();
    assert.equal(await page.locator('#remember').isChecked(), true);
  } finally {
    await browser.close();
  }
});

test('更新導覽保留所有說明，進度按可前往的不同入口計算，播放模式不切換舞台', { skip: SKIP, timeout: 120000 }, async () => {
  const browser = await launchBrowser(require('playwright').chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<div id="stage-intro" hidden><div class="stage-feature"><button></button></div></div>' +
      '<button class="nav-item" data-nav="live-stage" data-new-feature="live-stage"></button>' +
      '<button data-new-feature="vocal-desk"></button>'
    );
    await page.addScriptTag({ path: path.join(path.dirname(SCRIPT), 'whats-new-data.js') });
    await page.evaluate(() => {
      const items = ['live-stage', 'live-stage', 'vocal-desk', 'vocal-desk', null, 'missing']
        .map((feature, i) => ({ feature, title: 'Note ' + i, desc: 'Description ' + i }));
      window.WhatsNewData = {
        ...window.WhatsNewData,
        RELEASES: [{ version: '1.4.1', items }], releasesToShow: () => [],
      };
      window.fetch = async () => ({ ok: true, json: async () => ({ appVersion: '1.4.1' }) });
      window.I18n = { t: (key, values) => key === 'whatsNew.resume' ? values.done + '/' + values.total : key };
    });
    await page.addScriptTag({ path: path.join(path.dirname(SCRIPT), 'whats-new.js') });
    await page.evaluate(() => window.WhatsNew.open());
    const modal = page.locator('#whats-new-modal');
    const titles = () => modal.locator('.whats-new-item strong').allTextContents();
    const expected = Array.from({ length: 6 }, (_, i) => 'Note ' + i);
    assert.deepEqual(await titles(), expected);
    assert.equal(await modal.locator('.whats-new-go').count(), 1);
    await modal.locator('.stage-feature button').click();
    const resume = page.locator('.whats-new-chip-back');
    assert.equal(await resume.textContent(), '1/2');
    await resume.click();
    await modal.locator('.whats-new-go').click();
    assert.equal(await resume.textContent(), '2/2');
    await page.evaluate(() => document.body.classList.add('is-player-mode'));
    await resume.click();
    assert.deepEqual(await titles(), expected);
    assert.equal(await modal.locator('.stage-feature button').count(), 0);
    assert.equal(await modal.locator('.whats-new-go').count(), 1);
    await modal.locator('.whats-new-go').click();
    assert.equal(await resume.textContent(), '1/1');
  } finally {
    await browser.close();
  }
});

test('Live Stage 導覽只依面板版本置頂，1.4.x 無舞台條目也顯示，升到 1.5.0 不沿用舊版置頂', { skip: SKIP, timeout: 30000 }, async () => {
  const browser = await launchBrowser(require('playwright').chromium);
  try {
    for (const [version, expected] of [['1.3.4', 0], ['1.4.0', 1], ['1.4.12', 1], ['1.5.0', 0], ['1.10.0', 0]]) {
      const page = await browser.newPage();
      await page.setContent('<div id="stage-intro" hidden><div class="stage-feature"><button></button></div></div>');
      await page.addScriptTag({ path: path.join(path.dirname(SCRIPT), 'whats-new-data.js') });
      await page.evaluate(appVersion => {
        // 1.4.12 沒有舞台新項目，1.5.0 以後手動重看舊版說明仍不該置頂。
        if (appVersion === '1.4.12') {
          window.WhatsNewData.RELEASES.unshift({ version: appVersion, items: [{ title: 'Note', desc: 'Text' }] });
        }
        window.fetch = async () => ({ ok: true, json: async () => ({ appVersion, lastSeenVersion: appVersion }) });
      }, version);
      await page.addScriptTag({ path: path.join(path.dirname(SCRIPT), 'whats-new.js') });
      await page.evaluate(() => window.WhatsNew.open());
      const modal = page.locator('#whats-new-modal');
      assert.ok(await modal.locator('.whats-new-item').count(), version);
      assert.equal(await modal.locator('.stage-feature').count(), expected, version);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
