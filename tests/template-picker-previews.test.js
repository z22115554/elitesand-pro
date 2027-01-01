'use strict';

// 歌詞模板選擇器的動態預覽：預覽檔、面板接線、i18n、NEW／更新說明、打包範圍。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PREVIEW_DIR = path.join(ROOT, 'public', 'assets', 'template-previews');
const manifest = JSON.parse(fs.readFileSync(path.join(PREVIEW_DIR, 'manifest.json'), 'utf8'));
const html = read('public/index.html');
const { TEMPLATE_IDS } = require('../public/js/lyric-template-defaults.js');
const demo = require('../tools/template-previews/demo-song.js');

const cards = Array.from(html.matchAll(/<button class="lyric-template-card[^"]*"([^>]*)>([\s\S]*?)<\/button>/g))
  .map((m) => ({ attrs: m[1], inner: m[2], id: (m[1].match(/data-template="([^"]+)"/) || [])[1] }));

test('每張模板卡片都有預覽循環與靜態首格，且列在 manifest 裡', () => {
  assert.ok(cards.length >= 10);
  for (const card of cards) {
    const item = manifest.items[card.id];
    assert.ok(item, `${card.id} 沒有預覽：請跑 node tools/template-previews/record.js`);
    assert.equal(item.video, `${card.id}.webm`);
    assert.equal(item.poster, `${card.id}.webp`);
    for (const f of [item.video, item.poster]) assert.ok(fs.statSync(path.join(PREVIEW_DIR, f)).size > 1000, `${f} 太小或不存在`);
  }
  // manifest 只收真正存在的模板
  for (const id of Object.keys(manifest.items)) assert.ok(TEMPLATE_IDS.includes(id), `manifest 多了不存在的模板 ${id}`);
});

test('預覽檔格式：WebM／WebP、每段 4–8 秒、全部加起來不超過 5MB', () => {
  let total = 0;
  for (const [id, item] of Object.entries(manifest.items)) {
    const seconds = item.frames / item.fps;
    assert.ok(seconds >= 4 && seconds <= 8, `${id} 長度 ${seconds}s`);
    const video = fs.readFileSync(path.join(PREVIEW_DIR, item.video));
    assert.equal(video.readUInt32BE(0), 0x1a45dfa3, `${id}.webm 不是 Matroska/WebM`);
    const poster = fs.readFileSync(path.join(PREVIEW_DIR, item.poster));
    assert.equal(poster.toString('ascii', 0, 4), 'RIFF');
    assert.equal(poster.toString('ascii', 8, 12), 'WEBP');
    total += video.length + poster.length;
  }
  assert.ok(total <= 5 * 1024 * 1024, `預覽總大小 ${(total / 1048576).toFixed(2)}MB 超過 5MB`);
  assert.equal(manifest.loopMs, demo.CYCLE_MS);
});

test('示範歌：自編歌詞、逐字時間、偶數句（左右分散的模板才接得回去）、一輪 4–8 秒', () => {
  assert.ok(demo.CYCLE_MS >= 4000 && demo.CYCLE_MS <= 8000);
  assert.equal(demo.CYCLE_LINES.length % 2, 0);
  const lines = demo.buildLyrics();
  assert.equal(lines.length, demo.CYCLE_LINES.length * demo.REPEAT);
  for (const line of lines) {
    assert.equal(line.words.map((w) => w.text).join(''), line.text);
    assert.equal(line.words.length, Array.from(line.text).length, '每個字都有自己的時間');
    assert.ok(line.words.every((w) => w.start + w.duration <= demo.LINE_MS));
  }
});

test('卡片結構不變：role="radio"、aria-checked、名稱 strong 與一句話特色仍在（預覽模組與其他功能都靠它們）', () => {
  for (const card of cards) {
    assert.match(card.attrs, /role="radio"/);
    assert.match(card.attrs, /aria-checked="(true|false)"/);
    assert.match(card.inner, new RegExp(`<strong data-i18n="template\\.${card.id}">`));
    assert.match(card.inner, new RegExp(`<span data-i18n="template\\.${card.id}Desc">`));
  }
  assert.match(html, /id="template-buttons" role="radiogroup" aria-labelledby="lyric-template-label"/);
});

test('面板接線：樣式表與模組都有載入，模組在 output-slim 之後、new-badges 之前', () => {
  assert.match(html, /<link rel="stylesheet" href="\/css\/template-picker\.css">/);
  const at = (src) => html.indexOf(`<script src="${src}"></script>`);
  assert.ok(at('/js/template-picker-previews.js') > at('/js/output-slim.js'));
  assert.ok(at('/js/template-picker-previews.js') < at('/js/new-badges.js'));
  assert.ok(at('/js/lyric-extras.js') < at('/js/template-picker-previews.js'), '選擇邏輯（lyric-extras）先載入');
});

test('播放規則：只在視野內＋滑鼠／焦點／選中時播、同時最多 2 段、尊重減少動態效果', () => {
  const src = read('public/js/template-picker-previews.js');
  assert.match(src, /const MAX_PLAYING = 2;/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /preload: 'none'/);
  assert.match(src, /loading: 'lazy'/);
  assert.doesNotMatch(src, /autoplay/);
  assert.match(src, /state\.hover \|\| state\.focus \|\| card\.getAttribute\('aria-checked'\) === 'true'/);
  // 不碰選擇邏輯：點選與鍵盤仍由 lyric-extras.js 處理
  assert.doesNotMatch(src, /addEventListener\('click'|\.click\(\)|LyricExtras|lyric-settings/);
  const css = read('public/css/template-picker.css');
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.tpl-video \{ display: none; \}/);
});

test('六語：預覽用到的字串都有翻譯', () => {
  const i18n = require('../public/js/i18n.js');
  const keys = ['templatePreview.chip.phonetic', 'templatePreview.chip.original', 'templatePreview.chip.vertical', 'templatePreview.chip.settings', 'templatePreview.chip.experimental', 'templatePreview.about'];
  const seen = {};
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    for (const key of keys) {
      const value = i18n.t(key, { name: 'X' });
      assert.notEqual(value, key, `${locale} 缺 ${key}`);
      (seen[key] = seen[key] || new Set()).add(value);
    }
  }
  i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
  assert.ok(seen['templatePreview.chip.settings'].size >= 4, '各語言不是同一句');
});

test('NEW 標記與更新說明（UNRELEASED）都有登記', () => {
  assert.match(read('public/js/new-badges.js'), /'template-previews': '\d{4}-\d{2}-\d{2}'/);
  const data = require('../public/js/whats-new-data.js');
  const item = [...data.UNRELEASED, ...data.RELEASES.flatMap((r) => r.items)].find((it) => it.feature === 'template-previews');
  assert.ok(item);
  assert.equal(item.title.length, 6);
  assert.equal(item.desc.length, 6);
  assert.match(read('public/js/template-picker-previews.js'), /newFeature = 'template-previews'/);
});

test('打包：預覽檔在 public/ 底下（安裝版整包複製、公開倉白名單涵蓋），沒有被 .gitignore 擋掉', () => {
  assert.match(read('tools/build-portable.ps1'), /\$DirsToCopy = @\("server", "public", "ai"\)/);
  assert.match(read('tools/publish-oss.js'), /const ALLOW_DIRS = \[[^\]]*'public'/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('**/*'));
  let ignored = '';
  try { ignored = execFileSync('git', ['-C', ROOT, 'check-ignore', 'public/assets/template-previews/classic.webm'], { encoding: 'utf8' }); } catch (_) { ignored = ''; }
  assert.equal(ignored.trim(), '', '預覽檔被 .gitignore 擋掉了');
});

test('hidden document pauses active preview videos without waiting for another animation frame', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.ELITESAND_TEST_BROWSER || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage({ reducedMotion: 'no-preference' });
    const origin = 'http://127.0.0.1:32761';
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/panel') {
        const fixture = ['classic', 'ktv'].map((id, index) =>
          `<button class="lyric-template-card" data-template="${id}" aria-checked="${index === 0}"><strong>${id}</strong></button>`).join('');
        return route.fulfill({ contentType: 'text/html', body: `<div id="template-buttons">${fixture}</div>` });
      }
      const name = url.pathname.split('/').at(-1);
      if (!/^(classic|ktv)\.(webm|webp)$/.test(name)) return route.abort();
      return route.fulfill({
        path: path.join(PREVIEW_DIR, name),
        contentType: name.endsWith('.webm') ? 'video/webm' : 'image/webp',
      });
    });
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      let hidden = false;
      const waiting = [];
      // Simulate a browser which suspends animation callbacks for hidden
      // documents. The real WebM elements still run without that scheduler.
      Object.defineProperty(document, 'hidden', { get: () => hidden });
      window.requestAnimationFrame = (callback) => hidden ? waiting.push(callback) : raf(callback);
      window.setPreviewHidden = (next) => {
        hidden = next;
        document.dispatchEvent(new Event('visibilitychange'));
        if (!hidden) waiting.splice(0).forEach((callback) => raf(callback));
      };
    });
    await page.goto(origin + '/panel', { waitUntil: 'domcontentloaded', timeout: 8000 });
    // 使用面板的預覽尺寸；沒有樣式時原尺寸影片會把第二張卡片擠出視窗，觸發離屏暫停。
    await page.addStyleTag({ path: path.join(ROOT, 'public/css/template-picker.css') });
    await page.addScriptTag({ path: path.join(ROOT, 'public/js/template-picker-previews.js') });
    await page.locator('[data-template="ktv"]').focus();
    const allPlaying = () => [...document.querySelectorAll('video')].filter((v) => !v.paused && v.currentTime > 0).length === 2;
    // Keep Playwright polling independent of the page's suspended animation scheduler.
    const waitForPlayback = () => page.waitForFunction(allPlaying, null, { timeout: 8000, polling: 40 });
    await waitForPlayback();
    const hidden = await page.evaluate(() => {
      window.setPreviewHidden(true);
      return {
        paused: [...document.querySelectorAll('video')].map((v) => v.paused),
        playingCards: [...window.TemplatePickerPreviews.playing()],
      };
    });
    assert.deepEqual(hidden, { paused: [true, true], playingCards: [] });
    await page.evaluate(() => window.setPreviewHidden(false));
    await waitForPlayback();
  } finally {
    await browser.close();
  }
});
