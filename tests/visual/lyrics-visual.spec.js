'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { visualLyrics, visualFrames } = require('../fixtures/visual-lyrics.fixture');

// 單一來源：從 public/js/ 底下的 lyric-template-*.js 檔名推導模板 id 清單，
// 不再手寫第二份清單。排除 registry/settings 這類非模板檔。
const TEMPLATE_DIR = path.join(__dirname, '..', '..', 'public', 'js');
// lyric-template-jizura-original.js 是文字PV「聲嶼原創部件」的搭配政策（window.JizuraOriginal），不是模板。
const NON_TEMPLATE_FILES = new Set(['lyric-template-registry.js', 'lyric-template-settings.js', 'lyric-template-defaults.js', 'lyric-template-jizura-original.js']);

const CUSTOM_TEMPLATE_IDS = fs.readdirSync(TEMPLATE_DIR)
  .filter((name) => name.startsWith('lyric-template-') && name.endsWith('.js'))
  .filter((name) => !NON_TEMPLATE_FILES.has(name))
  .map((name) => name.slice('lyric-template-'.length, -'.js'.length))
  .sort();

async function waitForTemplateRuntime(page) {
  // 等 runtime registry 載入完成且與檔案系統推導出的清單一致。用 toEqual 比對
  // 排序後的兩份清單，而不是硬寫一份跟 runtime 分開維護、容易漂移的陣列——
  // 這樣漏掉註冊的模板檔仍會被抓到（清單不一致），但清單本身只有一個來源。
  await expect.poll(async () => page.evaluate(() => {
    if (typeof LyricTemplates === 'undefined' || typeof KaraokeEngine === 'undefined') return null;
    return LyricTemplates.list()
      .map((template) => template.id)
      .filter((id) => id !== 'classic')
      .sort();
  })).toEqual(CUSTOM_TEMPLATE_IDS);
}

async function renderVisualFrame(page, templateId, frame) {
  if (templateId === 'spellbook') {
    // Canvas measurements request glyph fonts only when drawing. Load every
    // fixture glyph before mounting so a slow runner cannot capture fallback text.
    await page.evaluate(async (text) => {
      const css = getComputedStyle(document.documentElement);
      const family = css.getPropertyValue('--display-font-family').trim();
      const weight = css.getPropertyValue('--display-font-weight').trim();
      const size = css.getPropertyValue('--display-font-size').trim();
      await document.fonts.load(`${weight} ${size} ${family}`, text);
      await document.fonts.ready;
    }, visualLyrics.map((line) => line.text).join(''));
  }
  await page.evaluate(({ id, timeMs, lyrics }) => {
    const updateAt = window.__visualUpdateAt || KaraokeEngine.update;
    const timeline = typeof gsap !== 'undefined' ? gsap.globalTimeline : null;
    if (timeline) timeline.clear().pause(0);

    KaraokeEngine.setFastMode(true);
    KaraokeEngine.setTemplate(id);
    KaraokeEngine.loadLyrics('', 'lrc', lyrics);
    updateAt(timeMs);

    // 固定 GSAP 時間軸，讓快照只反映指定歌詞時間點，而非截圖機器的當下時鐘。
    if (timeline) timeline.totalTime(2, false).pause();
  }, { id: templateId, timeMs: frame.timeMs, lyrics: visualLyrics });

  if (templateId === 'jizura') {
    // Its canvas fonts are requested only after planning the first frame.
    // document.fonts.ready before loadLyrics cannot wait for those requests.
    await page.evaluate(async () => {
      await Promise.all(window.__visualFontJobs);
      await document.fonts.ready;
    });
  }

  // A template switch can schedule its own preview frame.  Drive the fixture
  // time through two compositor frames so the snapshot cannot capture that
  // stale preview state or a half-applied transform.
  await page.evaluate((timeMs) => new Promise((resolve) => {
    requestAnimationFrame(() => {
      window.__visualUpdateAt(timeMs);
      requestAnimationFrame(() => {
        window.__visualUpdateAt(timeMs);
        resolve();
      });
    });
  }), frame.timeMs);
}





test.describe('OBS lyric template visual regression', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    // 遠端 Google Fonts 一律擋掉：display 的字型表是非阻塞載入（display-fonts.js 載完才切 media），
    // 什麼時候套上看網路，同一幀會在「後備字型」與「Noto」之間跳。像素基準固定用本機字型。
    // JIZURA 另外換成隨程式附帶、涵蓋中日韓的字型（見下方）。
    await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.route('**/socket.io/socket.io.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `window.io = () => ({
        id: 'visual-test',
        auth: {},
        on() { return this; },
        onAny() { return this; },
        emit() { return true; },
        disconnect() { return this; },
        connect() { return this; }
      });`,
    }));
    await page.addInitScript(() => {
      let seed = 0x5eed1234;
      Math.random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };
      const fixedEpochMs = 1700000000000;
      Date.now = () => fixedEpochMs;
      try {
        Object.defineProperty(performance, 'now', {
          configurable: true,
          value: () => 1000,
        });
      } catch (_) {
        // Chromium 的 performance 物件若不可覆寫，測試仍以固定輸入時間繼續。
      }
    });

    await page.goto('/display?preview=1', { waitUntil: 'domcontentloaded' });
    await waitForTemplateRuntime(page);
    await page.evaluate(async (pinJizuraFont) => {
      if (pinJizuraFont) {
        const font = new FontFace('JizuraVisualFixture', 'url(/assets/fonts/kongyuan/Kongyuan-Sans-L.otf)');
        await font.load(); document.fonts.add(font);
        const faceOf = J.faceOf;
        J.faceOf = key => Object.assign({}, faceOf(key), { family: '"JizuraVisualFixture"', weight: 400, fb: 'sans-serif', gf: null });
        J.ensureFonts = () => Promise.resolve();
        J.metrics.clear();
      }
      window.__visualFontJobs = [];
      const ensureFonts = J.ensureFonts;
      J.ensureFonts = (...args) => {
        const job = ensureFonts(...args);
        window.__visualFontJobs.push(job);
        return job;
      };
      // display.js drives KaraokeEngine from its live playback loop.  During a
      // visual fixture that loop would race the explicit fixed time below, so
      // retain a private test driver and make incidental live ticks no-ops.
      window.__visualUpdateAt = KaraokeEngine.update.bind(KaraokeEngine);
      KaraokeEngine.update = () => {};
      await document.fonts.ready;
      const style = document.createElement('style');
      style.textContent = `
        html, body, #karaoke-display {
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: #151923 !important;
        }
        #connection-banner, #intro-metronome, #obs-progress-bar {
          display: none !important;
        }
        *, *::before, *::after {
          animation: none !important;
          transition: none !important;
          caret-color: transparent !important;
        }
      `;
      document.head.appendChild(style);
    }, testInfo.title.startsWith('jizura '));
  });

  for (const templateId of CUSTOM_TEMPLATE_IDS) {
    test(`${templateId} renders every fixed lyric frame`, async ({ page }) => {
      for (const frame of visualFrames) {
        await renderVisualFrame(page, templateId, frame);
        const screenshot = await page.screenshot({
          animations: 'disabled',
          caret: 'hide',
          scale: 'css',
        });
        expect(screenshot).toMatchSnapshot(`${templateId}-${frame.name}.png`, {
          maxDiffPixelRatio: 0.001,
        });
      }
    });
  }

  test('mirror active color follows the full glyph timing, not only its bounce', async ({ page }) => {
    await renderVisualFrame(page, 'mirror', { timeMs: 240 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--lyric-color', '#ffffff');
      document.documentElement.style.setProperty('--lyric-color-active', '#ff00ff');
    });
    const primary = page.locator('.mirror-line--primary .mirror-glyph').first();
    const echo = page.locator('.mirror-line--echo .mirror-glyph').first();
    // First word lasts 520 ms, split over two glyphs. At 240 ms the first
    // bounce (260 * .72 ms) has ended but the first glyph is still singing.
    await expect(primary).toHaveClass(/is-singing/);
    await expect(primary).toHaveCSS('color', 'rgb(255, 0, 255)');
    await expect(echo).toHaveClass(/is-singing/);
    expect(await primary.evaluate(el => Number(el.style.getPropertyValue('--mirror-sung-scale')))).toBe(1);
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--lyric-color-active', '#00ff00');
      window.__visualUpdateAt(240);
    });
    await expect(primary).toHaveCSS('color', 'rgb(0, 255, 0)');
    await page.evaluate(() => window.__visualUpdateAt(280));
    await expect(primary).not.toHaveClass(/is-singing/);
    await expect(echo).not.toHaveClass(/is-singing/);
    await expect(primary).toHaveCSS('color', 'rgb(255, 255, 255)');
  });

});
