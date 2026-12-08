'use strict';

// 客製歌詞模板「相容性測試」：模板 API v1 的固定樣本（tools/custom-template/examples 的兩個範例）
// 必須能被打包、安裝到真的伺服器、在真的 Chromium 歌詞頁裡載入並跑完整個生命週期。
// 之後任何人改壞了轉接層（custom-template-host.js）、karaoke.js 的模板掛載、或伺服器的提供檔案路由，
// 這支會失敗。也涵蓋：安裝後已開著的歌詞頁就地載入、更新版本就地換新、出錯自動退回經典疊層、
// API 版本不符不載入、內建模板行為不變。
//
// 需要 Playwright 的 Chromium（倉庫已用於 test:visual）。沒有瀏覽器時測試會失敗而不是略過，
// 確定環境真的沒有瀏覽器時可設 ELITESAND_SKIP_BROWSER_TESTS=1。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const H = require('./custom-template-helpers');

const SKIP = process.env.ELITESAND_SKIP_BROWSER_TESTS === '1';

// 自編的測試歌詞（不是任何真實歌曲）
const LINES = [
  { time: 1000, text: '晚風把星星吹成一條路', phonetic: 'wan feng ba xing xing chui cheng yi tiao lu', xieyin: '', translation: 'The night wind blows the stars into a road', words: [] },
  { time: 4000, text: '我踩著節拍慢慢走', phonetic: 'wo cai zhe jie pai man man zou', xieyin: '', translation: 'I walk slowly on the beat', words: [
    { text: '我', start: 0, duration: 300 }, { text: '踩著', start: 300, duration: 500 }, { text: '節拍', start: 800, duration: 600 },
    { text: '慢慢', start: 1400, duration: 700 }, { text: '走', start: 2100, duration: 600 },
  ] },
  { time: 7000, text: '一起唱吧', phonetic: 'yi qi chang ba', xieyin: '', translation: "Let's sing together", words: [] },
  { time: 10000, text: '今晚只唱給你聽', phonetic: 'jin wan zhi chang gei ni ting', xieyin: '', translation: '', words: [] },
];

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function startServer(dataDir, port) {
  fs.mkdirSync(path.join(dataDir, 'dl'), { recursive: true });
  const eula = (fs.readFileSync(path.join(H.ROOT, 'EULA.txt'), 'utf8').match(/^Version:\s*(\S+)/m) || [])[1];
  fs.writeFileSync(path.join(dataDir, 'eula-acceptance.json'), JSON.stringify({ version: eula, acceptedAt: new Date().toISOString() }));
  fs.writeFileSync(path.join(dataDir, 'usage-telemetry.json'), JSON.stringify({ schemaVersion: 1, enabled: false, localSecret: null, coreUseAttemptDay: null, pending: {} }));
  const child = spawn(process.execPath, [path.join(H.ROOT, 'server', 'index.js')], {
    cwd: H.ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      ELITESAND_DATA_DIR: dataDir,
      ELITESAND_DOWNLOADS_DIR: path.join(dataDir, 'dl'),
      ELITESAND_LOGS_DIR: path.join(dataDir, 'logs'),
      ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST: '1',
      ELITESAND_DISABLE_ANNOUNCEMENTS: '1',
      ELITESAND_PACKAGED: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return { child, log: () => log }; } catch (_) { /* not yet */ }
    await wait(250);
  }
  child.kill();
  throw new Error(`server did not start:\n${log}`);
}

// 倉庫鎖定的 Playwright 版本對應的瀏覽器沒下載時，退而使用 PLAYWRIGHT_BROWSERS_PATH 裡現有的
// headless shell（例如機器上裝的是另一個 Playwright 版本的瀏覽器）。ELITESAND_TEST_BROWSER 可直接指定。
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

async function installPackage(base, buffer, name = 'pkg.estemplate') {
  const fd = new FormData();
  fd.append('package', new Blob([buffer]), name);
  const inspected = await (await fetch(`${base}/api/custom-templates/inspect`, { method: 'POST', body: fd })).json();
  assert.ok(inspected.ok, `inspect: ${inspected.code}`);
  const done = await (await fetch(`${base}/api/custom-templates/install`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: inspected.token }),
  })).json();
  assert.ok(done.ok, `install: ${done.code}`);
  return { inspected, done };
}

test('客製模板相容性：範例模板在真的歌詞頁跑完整生命週期，出錯自動退回經典疊層', { skip: SKIP, timeout: 180000 }, async (t) => {
  const { chromium } = require('playwright');
  const dataDir = H.tmpDir('ct-compat-');
  const port = 41000 + Math.floor(Math.random() * 2000);
  const base = `http://127.0.0.1:${port}`;
  const browser = await launchBrowser(chromium);
  let server = null;
  try {
    server = await startServer(dataDir, port);
    // 1. 打包並安裝兩個固定樣本＋一個需要更新程式的模板
    await installPackage(base, H.sign(H.exampleFiles('simple-line')));
    await installPackage(base, H.sign(H.exampleFiles('mascot-stage')));
    await installPackage(base, H.sign(H.brokenFiles({ id: 'x-elitesand-future', apiVersion: 2, crashIn: 'none' })));
    const list = await (await fetch(`${base}/api/custom-templates`)).json();
    assert.deepEqual(list.templates.map((t) => [t.id, t.status]).sort(), [
      ['x-elitesand-future', 'needs-app-update'], ['x-elitesand-mascot-stage', 'ok'], ['x-elitesand-simple-line', 'ok'],
    ]);

    // 新版若要求更高程式版本，HTTP 匯入先拒絕，真歌詞頁仍能用同 ID 的舊版。
    const working = list.templates.find((t) => t.id === 'x-elitesand-simple-line');
    const futureSameId = H.sign(H.withManifest(H.exampleFiles('simple-line'), (m) => {
      m.version = '99.0.0';
      m.minAppVersion = '99.0.0';
    }));
    const replacement = new FormData();
    replacement.append('package', new Blob([futureSameId]), 'future.estemplate');
    const rejected = await fetch(`${base}/api/custom-templates/inspect`, { method: 'POST', body: replacement });
    assert.equal(rejected.status, 400);
    const blocked = await rejected.json();
    assert.equal(blocked.code, 'REPLACEMENT_NEEDS_APP_UPDATE');
    assert.equal(blocked.token, undefined);
    const workingResponse = await fetch(`${base}/custom-templates/${working.id}/${working.rev}/files/template.js`);
    assert.equal(workingResponse.status, 200, '可用舊版仍能由後端提供給歌詞頁');

    // 檔案路由：正確 Content-Type、nosniff、拒絕路徑穿越與簽章檔
    const sample = list.templates.find((t) => t.id === 'x-elitesand-mascot-stage');
    const asset = await fetch(`${base}/custom-templates/${sample.id}/${sample.rev}/files/assets/sandumpling.png`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('content-type'), 'image/png');
    assert.equal(asset.headers.get('x-content-type-options'), 'nosniff');
    const js = await fetch(`${base}/custom-templates/${sample.id}/${sample.rev}/files/template.js`);
    assert.match(js.headers.get('content-type'), /^application\/javascript/);
    for (const bad of ['signature.json', '..%2Finstalled.json', 'assets%2F..%2F..%2Finstalled.json', '%2e%2e/%2e%2e/installed.json']) {
      assert.equal((await fetch(`${base}/custom-templates/${sample.id}/${sample.rev}/files/${bad}`)).status, 404, bad);
    }

    // 2. 歌詞頁（面板預覽同一頁）：載入並跑生命週期
    // 歌詞頁放進同源父頁的 iframe（跟面板預覽一樣），設定走面板同一條 postMessage 路徑
    const top = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    top.on('pageerror', (e) => errors.push(e.message));
    top.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await top.goto(`${base}/api/health`);
    await top.evaluate(() => {
      const f = document.createElement('iframe');
      f.style.cssText = 'width:1280px;height:720px;border:0';
      f.src = '/display?preview=1&lang=zh-TW';
      document.body.appendChild(f);
      window.__apply = (settings) => f.contentWindow.postMessage({ type: 'lyric-settings:preview', settings }, window.location.origin);
    });
    await top.waitForFunction(() => document.querySelector('iframe').contentWindow.document.readyState === 'complete');
    const page = top.frames().find((f) => /\/display/.test(f.url()));
    await page.waitForFunction(() => window.ElitesandCustomTemplateHost
      && window.ElitesandCustomTemplateHost.status().filter((s) => s.state === 'ready').length === 2, null, { timeout: 15000 });
    assert.deepEqual(await page.evaluate(() => window.ElitesandCustomTemplateHost.status().map((s) => s.id).sort()),
      ['x-elitesand-mascot-stage', 'x-elitesand-simple-line'], 'API 版本不支援的模板不會被載入');
    await page.evaluate(() => {
      window.__faults = [];
      window.addEventListener('custom-template:fault', (e) => window.__faults.push(e.detail));
    });
    // 歌詞頁連上伺服器後會收到一次 state:sync（裡面的歌詞設定是經典疊層），要等它到了再開始，
    // 不然它晚到會把測試用 postMessage 套上的模板蓋回經典疊層。
    await page.evaluate(() => new Promise((resolve) => {
      const done = () => setTimeout(resolve, 300);
      if (window.__stateSynced) return done();
      SocketClient.on('state:sync', done);
      setTimeout(resolve, 5000);
    }));
    await page.evaluate((lines) => KaraokeEngine.loadLyrics('', 'lrc', lines), LINES);

    // 範例一：單句上色
    await top.evaluate(() => __apply({ template: 'x-elitesand-simple-line', fontSize: 50, fontWeight: 700, color: '#ffffff', activeColor: '#ff0000', textAlign: 'center', shadow: 'none', verticalPosition: 'flex-end', horizontalAlign: 'center', offsetX: 0, offsetY: 0 }));
    await page.waitForSelector('[data-ct-root="x-elitesand-simple-line"]', { state: 'attached' });
    assert.match(await page.evaluate(() => document.body.className), /template-x-elitesand-simple-line/);
    await page.evaluate(() => KaraokeEngine.update(5200));
    // 字色有 120ms 的 transition，等它跑完再量
    await page.waitForFunction(() => { const on = document.querySelector('[data-ct-root] .ch.on'); return on && getComputedStyle(on).color === 'rgb(255, 0, 0)'; }, null, { timeout: 3000 }).catch(() => {});
    const s1 = await page.evaluate(() => {
      const root = document.querySelector('[data-ct-root="x-elitesand-simple-line"]');
      const on = root.querySelectorAll('.ch.on');
      return {
        text: root.querySelector('.line').textContent,
        on: on.length,
        all: root.querySelectorAll('.ch').length,
        color: getComputedStyle(on[0]).color,
        cssColor: root.style.getPropertyValue('--ct-color'),
        fontSize: getComputedStyle(root).fontSize,
        classicHidden: document.getElementById('lyrics-active').hidden,
      };
    });
    assert.equal(s1.text, '我踩著節拍慢慢走');
    assert.ok(s1.on > 0 && s1.on < s1.all, `逐字上色進行中：${s1.on}/${s1.all}`);
    assert.equal(s1.color, 'rgb(255, 0, 0)', '沿用「正在唱」顏色');
    assert.equal(s1.cssColor, '#ffffff');
    assert.equal(s1.fontSize, '50px', '沿用字級');
    assert.equal(s1.classicHidden, true);
    // 倒帶（onSeek）：畫面回到第一句
    await page.evaluate(() => KaraokeEngine.update(1200));
    assert.equal(await page.evaluate(() => document.querySelector('[data-ct-root] .line').textContent), '晚風把星星吹成一條路');
    // 設定即時生效（onSettings／CSS 變數）
    await top.evaluate(() => __apply({ template: 'x-elitesand-simple-line', fontSize: 64, color: '#00ff00', activeColor: '#ff0000' }));
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-ct-root]')).fontSize === '64px');

    // 範例二：吉祥物、名稱牌、自己的設定、拼音與翻譯
    await page.evaluate(() => KaraokeEngine.setRomanizationMode('full'));
    await top.evaluate(() => __apply({ template: 'x-elitesand-mascot-stage', fontSize: 46, color: '#fff7ea', activeColor: '#ff9f6b', customOptions: { mascotSize: 150, nameplateText: '測試名牌', showNameplate: true, mascotSide: 'right', showTranslation: true, plateColor: '#3366ff' } }));
    await page.waitForSelector('[data-ct-root="x-elitesand-mascot-stage"] .mascot', { state: 'attached' });
    assert.equal(await page.locator('[data-ct-root="x-elitesand-simple-line"]').count(), 0, '切換模板時前一個模板被 destroy');
    await page.evaluate(() => KaraokeEngine.update(4600));
    await page.waitForFunction(() => { const img = document.querySelector('[data-ct-root] .mascot'); return img && img.complete && img.naturalWidth > 0; }, null, { timeout: 5000 });
    const s2 = await page.evaluate(() => {
      const root = document.querySelector('[data-ct-root="x-elitesand-mascot-stage"]');
      return {
        plate: root.querySelector('.plate').textContent,
        plateHidden: root.querySelector('.plate').hidden,
        plateBg: getComputedStyle(root.querySelector('.plate')).backgroundColor,
        mascotWidth: getComputedStyle(root.querySelector('.mascot')).width,
        right: root.querySelector('.stage').classList.contains('side-right'),
        text: root.querySelector('.text').textContent,
        romaji: root.querySelector('.romaji').textContent,
        translation: root.querySelector('.translation').textContent,
      };
    });
    assert.deepEqual(s2, {
      plate: '測試名牌', plateHidden: false, plateBg: 'rgb(51, 102, 255)', mascotWidth: '150px', right: true,
      text: '我踩著節拍慢慢走', romaji: 'wo cai zhe jie pai man man zou', translation: 'I walk slowly on the beat',
    });
    // 句尾跳一下：第二句結束（下一句 7000ms）前，吉祥物往上
    const restY = await page.evaluate(() => { KaraokeEngine.update(5500); return new DOMMatrix(getComputedStyle(document.querySelector('[data-ct-root] .mascot')).transform).m42; });
    const hopY = await page.evaluate(() => { KaraokeEngine.update(6940); return new DOMMatrix(getComputedStyle(document.querySelector('[data-ct-root] .mascot')).transform).m42; });
    assert.ok(hopY < restY - 20, `句尾跳起來：${restY} → ${hopY}`);
    // 自己的設定關掉名稱牌、翻譯
    await top.evaluate(() => __apply({ template: 'x-elitesand-mascot-stage', customOptions: { showNameplate: false, showTranslation: false } }));
    await page.waitForFunction(() => document.querySelector('[data-ct-root] .plate').hidden === true);
    assert.equal(await page.evaluate(() => document.querySelector('[data-ct-root] .translation').hidden), true);

    // 3. 已開著的歌詞頁：安裝新版本後就地換新（不重新整理頁面）
    const v2 = H.withManifest(H.exampleFiles('simple-line'), (m) => { m.version = '1.1.0'; });
    v2.set('template.js', Buffer.from(v2.get('template.js').toString().replace("lineEl.className = 'line';", "lineEl.className = 'line'; root.dataset.sampleVersion = '1.1.0';")));
    await page.evaluate(() => { window.__notReloaded = true; });
    await top.evaluate(() => __apply({ template: 'x-elitesand-simple-line' }));
    await page.waitForSelector('[data-ct-root="x-elitesand-simple-line"]', { state: 'attached' });
    await installPackage(base, H.sign(v2));
    await page.waitForSelector('[data-ct-root="x-elitesand-simple-line"][data-sample-version="1.1.0"]', { state: 'attached', timeout: 10000 });
    assert.equal(await page.evaluate(() => window.__notReloaded), true, '沒有重新整理頁面');

    // 4. 內建模板行為不變：切到對話氣泡與經典疊層
    await top.evaluate(() => __apply({ template: 'typewriter' }));
    await page.waitForSelector('#typewriter-root', { state: 'attached' });
    assert.equal(await page.locator('.ct-root').count(), 0);
    await top.evaluate(() => __apply({ template: 'classic' }));
    await page.waitForFunction(() => !document.getElementById('lyrics-active').hidden && !/template-/.test(document.body.className));

    // 5. 出錯退回：安裝後才出現的壞模板（onFrame 連續丟例外）→ 退回經典疊層、回報
    await installPackage(base, H.sign(H.brokenFiles({ id: 'x-elitesand-broken-demo', crashIn: 'onFrame' })));
    await page.waitForFunction(() => window.ElitesandCustomTemplateHost.status().some((s) => s.id === 'x-elitesand-broken-demo' && s.state === 'ready'));
    await top.evaluate(() => __apply({ template: 'x-elitesand-broken-demo' }));
    await page.waitForSelector('[data-ct-root="x-elitesand-broken-demo"]', { state: 'attached' });
    await page.evaluate(() => { for (let t = 2000; t < 2400; t += 100) KaraokeEngine.update(t); });
    await page.waitForFunction(() => !/template-x-elitesand-broken-demo/.test(document.body.className) && !document.getElementById('lyrics-active').hidden);
    const fault = await page.evaluate(() => ({ faults: window.__faults, status: window.ElitesandCustomTemplateHost.status().find((s) => s.id === 'x-elitesand-broken-demo').state, text: document.getElementById('lyrics-active').textContent }));
    assert.equal(fault.status, 'faulted');
    assert.equal(fault.faults[0].id, 'x-elitesand-broken-demo');
    assert.equal(fault.faults[0].phase, 'lifecycle');
    assert.match(fault.text, /晚風把星星吹成一條路/, '經典疊層接手顯示歌詞');
    // 設定再送一次同一個模板：仍維持經典疊層（不會反覆重掛壞模板）
    await top.evaluate(() => __apply({ template: 'x-elitesand-broken-demo', fontSize: 50 }));
    await wait(100);
    assert.doesNotMatch(await page.evaluate(() => document.body.className), /template-x-elitesand-broken-demo/);

    // mount 就丟例外、define 宣告的 API 版本跟 manifest 不符：一樣退回
    await installPackage(base, H.sign(H.brokenFiles({ id: 'x-elitesand-mount-crash', crashIn: 'mount' })));
    await installPackage(base, H.sign(H.brokenFiles({ id: 'x-elitesand-api-mismatch', defineApi: 7, crashIn: 'none' })));
    await page.waitForFunction(() => window.ElitesandCustomTemplateHost.status().length >= 5);
    await top.evaluate(() => __apply({ template: 'x-elitesand-mount-crash' }));
    await page.waitForFunction(() => window.__faults.some((f) => f.id === 'x-elitesand-mount-crash' && f.phase === 'mount'));
    await page.waitForFunction(() => !/template-x-/.test(document.body.className));
    await page.waitForFunction(() => window.__faults.some((f) => f.id === 'x-elitesand-api-mismatch' && f.phase === 'api-version'));

    // 6. 移除正在使用的模板：歌詞頁卸載、伺服器把設定退回經典疊層
    await top.evaluate(() => __apply({ template: 'x-elitesand-mascot-stage' }));
    await page.waitForSelector('[data-ct-root="x-elitesand-mascot-stage"]', { state: 'attached' });
    const del = await (await fetch(`${base}/api/custom-templates/x-elitesand-mascot-stage`, { method: 'DELETE' })).json();
    assert.ok(del.ok);
    await page.waitForFunction(() => !document.querySelector('[data-ct-root="x-elitesand-mascot-stage"]'));
    assert.deepEqual(errors, [], `歌詞頁不應有未處理的例外：${errors.join('\n')}`);

    // 7. 面板：卡片、需要更新程式的卡片停用
    const panel = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await panel.goto(`${base}/panel?lang=zh-TW`);
    await panel.waitForSelector('[data-ct-card][data-template="x-elitesand-simple-line"]', { state: 'attached' });
    assert.equal(await panel.locator('[data-ct-card][data-template="x-elitesand-future"]').isDisabled(), true);
    assert.match(await panel.locator('[data-ct-card][data-template="x-elitesand-future"] .ct-sub').textContent(), /需要更新程式/);
    assert.equal(await panel.locator('[data-ct-card][data-template="x-elitesand-mascot-stage"]').count(), 0, '移除後卡片消失');

    await t.test('簽章模板在歌詞預覽顯示 SVG、載入中文字型並播放可分段讀取的 WebM', async () => {
      const id = 'x-elitesand-press';
      const files = H.withManifest(H.exampleFiles('simple-line'), (manifest) => { manifest.id = id; });
      const clip = fs.readFileSync(path.join(H.ROOT, 'public/assets/template-previews/lightboard.webm'));
      const font = fs.readFileSync(path.join(H.ROOT, 'public/assets/fonts/kongyuan/Kongyuan-Sans-L.otf'));
      files.set('assets/clip.webm', clip);
      files.set('assets/kongyuan.otf', font);
      files.set('assets/stamp.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#e02030"/></svg>'));
      files.set('template.css', Buffer.from(`
        @font-face { font-family: ${id}-font; src: url(assets/kongyuan.otf) format('opentype'); }
        [data-ct-root="${id}"] .headline { font-family: ${id}-font; }
      `));
      files.set('template.js', Buffer.from(`ElitesandTemplates.define({
        id: '${id}', apiVersion: 1,
        mount(root, ctx) {
          const headline = document.createElement('div');
          headline.className = 'headline';
          headline.textContent = ctx.getLines()[0].text;
          const stamp = document.createElement('img');
          stamp.src = ctx.asset('assets/stamp.svg');
          const clip = document.createElement('video');
          clip.muted = true;
          clip.playsInline = true;
          clip.src = ctx.asset('assets/clip.webm');
          root.append(headline, stamp, clip);
        }
      });`));

      const { done } = await installPackage(base, H.sign(files));
      const rev = done.templates.find((template) => template.id === id).rev;
      const range = await fetch(`${base}/custom-templates/${id}/${rev}/files/assets/clip.webm`, {
        headers: { Range: 'bytes=4-11' },
      });
      assert.equal(range.status, 206);
      assert.equal(range.headers.get('content-type'), 'video/webm');
      assert.equal(range.headers.get('content-range'), `bytes 4-11/${clip.length}`);
      assert.deepEqual(Buffer.from(await range.arrayBuffer()), clip.subarray(4, 12));

      await page.waitForFunction((id) => window.ElitesandCustomTemplateHost.status().some((entry) => entry.id === id && entry.state === 'ready'), id);
      await top.evaluate((id) => __apply({ template: id }), id);
      const root = page.locator(`[data-ct-root="${id}"]`);
      assert.equal(await root.locator('.headline').textContent(), LINES[0].text);
      const rendered = await root.evaluate(async (element) => {
        const image = element.querySelector('img');
        await image.decode();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const headline = element.querySelector('.headline');
        const loadedFonts = await document.fonts.load(`32px ${getComputedStyle(headline).fontFamily}`, headline.textContent);
        const video = element.querySelector('video');
        await video.play();
        return {
          pixel: Array.from(ctx.getImageData(4, 4, 1, 1).data),
          fonts: loadedFonts.map((face) => [face.family, face.status]),
          width: video.videoWidth,
          height: video.videoHeight,
        };
      });
      assert.deepEqual(rendered, { pixel: [224, 32, 48, 255], fonts: [[`${id}-font`, 'loaded']], width: 640, height: 360 });
      await page.waitForFunction((id) => document.querySelector(`[data-ct-root="${id}"] video`)?.currentTime > 0.1, id);
    });
  } finally {
    await browser.close();
    if (server) server.child.kill();
    await wait(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
