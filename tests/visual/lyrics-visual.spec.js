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
        onAny(fn) { window.__visualSocket = fn; return this; },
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
      // Word Stage measures and paints each glyph on canvas. Use the same
      // bundled CJK face on machines with different system fallback fonts.
      if (templateId === 'beatblocks' || templateId === 'dewdrop') {
        await page.evaluate(async () => {
          const face = new FontFace('WordStageVisualFixture', 'url(/assets/fonts/kongyuan/Kongyuan-Sans-L.otf)');
          await face.load();
          document.fonts.add(face);
          document.documentElement.style.setProperty('--display-font-family', '"WordStageVisualFixture"', 'important');
          await document.fonts.ready;
        });
      }
      for (const frame of visualFrames) {
        await renderVisualFrame(page, templateId, frame);
        const screenshot = await page.screenshot({
          animations: 'disabled',
          caret: 'hide',
          scale: 'css',
        });
        // Keep the job red, but attach the other changed frames in this template too.
        expect.soft(screenshot).toMatchSnapshot(`${templateId}-${frame.name}.png`, {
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


  test('template appearance follows generated typography, shadow and position settings at the rendered lyric', async ({ page }) => {
    const templates = [
      { id: 'classic', glyph: '.lyrics-active-line', spacing: true, shadow: true },
      { id: 'aura', glyph: '.aura-line' },
      { id: 'pulse', glyph: '.pulse-line .gw-word', shadow: true },
      { id: 'facet', glyph: '.facet-chunk', shadow: true },
      { id: 'drift', glyph: '.drift-char', shadow: true },
      { id: 'ktv', glyph: '.ktv-base' },
      { id: 'columnflow', glyph: '.cf-col', constrained: true },
      { id: 'mirror', glyph: '.mirror-line--primary', spacing: true, constrained: true },
      { id: 'paperstrip', glyph: '.ps-text', spacing: true },
      { id: 'typewriter', glyph: '.tw-bubble', spacing: true },
      { id: 'lightboard', glyph: '.lb-inner' },
    ];
    const at = 1800;
    for (const [index, fixture] of templates.entries()) {
      const { id, glyph, spacing, shadow, constrained } = fixture;
      const variation = [
        { fontSize: 32 + (index * 7) % 13, fontWeight: 400 + (index % 2) * 100, paddingX: 12, paddingY: 30, maxWidth: 84, offsetX: 0, offsetY: 0, letterSpacing: 1, shadow: 'none' },
        { fontSize: 58 + (index * 7) % 13, fontWeight: 700 + (index % 2) * 100, paddingX: 34, paddingY: 81, maxWidth: 36 + index, offsetX: 27 + index, offsetY: 19 - index, letterSpacing: 4 + index % 3, shadow: '0px 0px 11px rgb(43, 98, 191)' },
      ];
      const render = (settings, timeMs) => page.evaluate(({ id, settings, timeMs }) => {
        window.__visualSocket('lyric-settings:update', {
          template: id, lyricPosition: 'center', verticalPosition: 'center', activeScale: 1,
          fontFamily: 'sans-serif', color: '#ffffff', activeColor: '#ee18cc', historyOpacity: 0.35,
          glow: 'none', textBg: 'transparent', animationIntensity: 'calm', twStickerEnabled: false, ...settings,
        });
        window.__visualUpdateAt(timeMs);
        gsap.globalTimeline.totalTime(2, false).pause();
      }, { id, settings, timeMs });
      await render(variation[0], at);
      await renderVisualFrame(page, id, { timeMs: at });
      const node = page.locator(glyph).first();
      await expect(node, id + ' renders lyric text').toHaveText(/\S/);
      const read = () => node.evaluate((el, id) => {
        const css = getComputedStyle(el);
        const root = id === 'classic' ? document.getElementById('lyrics-container') : document.getElementById(id + '-root');
        const box = root.getBoundingClientRect();
        return {
          weight: Number(css.fontWeight), size: parseFloat(css.fontSize), spacing: parseFloat(css.letterSpacing), shadow: css.textShadow,
          width: box.width, left: box.left, top: box.top,
        };
      }, id);
      const base = await read();
      const { fontSize, fontWeight, letterSpacing, shadow: textShadow } = variation[1];
      await render({ ...variation[0], fontSize, fontWeight, letterSpacing, shadow: textShadow }, at);
      const changed = await read();
      expect(base.weight, id + ' original font weight').toBe(variation[0].fontWeight);
      expect(changed.weight, id + ' new font weight').toBe(variation[1].fontWeight);
      expect(changed.size, id + ' computed font size').toBeGreaterThan(base.size);
      if (spacing) expect(changed.spacing, id + ' letter spacing').toBe(variation[1].letterSpacing);
      if (shadow) expect(changed.shadow, id + ' painted shadow').toContain('rgb(43, 98, 191)');
      if (constrained || ['mirror', 'paperstrip', 'typewriter', 'lightboard'].includes(id)) await render(variation[1], at);
      const positioned = await read();
      if (constrained) expect(positioned.width, id + ' frame width').toBeLessThan(base.width - 60);
      if (['mirror', 'paperstrip', 'typewriter', 'lightboard'].includes(id)) {
        await render({ ...variation[1], offsetX: variation[1].offsetX + 22, offsetY: variation[1].offsetY - 16 }, at);
        const moved = await read();
        expect(moved.left - positioned.left, id + ' x offset').toBeCloseTo(22, 1);
        expect(moved.top - positioned.top, id + ' y offset').toBeCloseTo(-16, 1);
      }
    }
  });

  test('jizura typography override, paperstrip direction and classic history restyle without a new song', async ({ page }) => {
    await page.evaluate(() => { window.__originalJizuraFace = J.faceOf; });
    const jizura = page.locator('.jizura-canvas');
    const view = async (settings, font) => page.evaluate(({ settings, font }) => {
      window.__visualSocket('lyric-settings:update', {
        template: 'jizura', jizuraTypography: false, jizuraPlacement: 'full', lyricPosition: 'center',
        fontSize: 56, fontWeight: 400, fontFamily: 'sans-serif', paddingX: 0, paddingY: 0, maxWidth: 100,
        color: '#ffffff', activeColor: '#ee18cc', ...settings,
      });
      window.__visualUpdateAt(1800);
      return J.faceOf(font).family;
    }, { settings, font });
    const nativeFace = await view({}, 'base');
    await renderVisualFrame(page, 'jizura', { timeMs: 1800 });
    const broad = await jizura.boundingBox();
    for (const [index, maxWidth] of [64, 54, 46, 39].entries()) {
      const fontFamily = index % 2 ? 'monospace' : 'serif';
      expect(await view({ maxWidth, paddingY: index * 8, fontFamily, fontSize: 44 + index * 7, fontWeight: 600 + index * 100, jizuraTypography: true }, 'base')).toBe(fontFamily);
      const box = await jizura.boundingBox();
      expect(box.width).toBeLessThan(broad.width);
      expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
      expect(await page.evaluate(() => J.faceOf('base').weight)).toBe(600 + index * 100);
    }
    expect(await view({}, 'base')).toBe(nativeFace);
    await page.evaluate(() => window.__visualSocket('lyric-settings:update', { template: 'paperstrip', paperstripOrient: 'horizontal' }));
    expect(await page.evaluate(() => J.faceOf === window.__originalJizuraFace)).toBe(true);
    await renderVisualFrame(page, 'paperstrip', { timeMs: 1800 });
    const strip = page.locator('#paperstrip-root .ps-text').first();
    for (const paperstripOrient of ['vertical', 'horizontal', 'vertical', 'horizontal']) {
      await page.evaluate((paperstripOrient) => window.__visualSocket('lyric-settings:update', { template: 'paperstrip', paperstripOrient }), paperstripOrient);
      await expect(strip).toHaveCSS('writing-mode', paperstripOrient === 'vertical' ? 'vertical-rl' : 'horizontal-tb');
    }
    await page.evaluate(() => window.__visualSocket('lyric-settings:update', { template: 'classic', historyLines: 2, historyOpacity: 0.35, activeScale: 1, fontSize: 42 }));
    await renderVisualFrame(page, 'classic', { timeMs: 1800 });
    await page.evaluate(() => window.__visualUpdateAt(4700));
    const history = page.locator('.lyrics-history-line').first();
    await expect(history).toHaveText(/\S/);
    for (const [index, historyOpacity] of [0.19, 0.47, 0.71, 0.85].entries()) {
      const historyFontSize = 24 + index * 9;
      await page.evaluate((settings) => window.__visualSocket('lyric-settings:update', settings),
        { template: 'classic', historyOpacity, historyFontSize, historyLines: 2 });
      await expect(history).toHaveCSS('opacity', String(historyOpacity));
      await expect(history).toHaveCSS('font-size', historyFontSize + 'px');
    }
  });

  test('canvas templates paint parameterized width, spacing and position changes on the same lyric', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const at = 1800;
    const footprint = (template) => page.locator({ particle: '#particle-root', spellbook: '.sb-canvas' }[template] || '.word-stage-canvas')
      .evaluate((canvas) => {
        const { width, height } = canvas;
        const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
        let left = width, right = 0, top = height, bottom = 0, count = 0;
        let sumX = 0, sumY = 0;
        for (let y = 0; y < height; y += 2) {
          for (let x = 0; x < width; x += 2) {
            const i = (y * width + x) * 4;
            if (data[i + 3] < 235 || Math.max(data[i], data[i + 1], data[i + 2]) < 150) continue;
            count++;
            sumX += x; sumY += y;
            left = Math.min(left, x); right = Math.max(right, x);
            top = Math.min(top, y); bottom = Math.max(bottom, y);
          }
        }
        return { width: right - left, height: bottom - top, x: sumX / count, y: sumY / count, count };
      });
    const apply = (template, settings) => page.evaluate(async ({ template, settings, at }) => {
      window.__visualSocket('lyric-settings:update', {
        template, lyricPosition: 'center', verticalPosition: 'center', fontFamily: 'sans-serif', fontWeight: 600,
        fontSize: 56, color: '#ffffff', activeColor: '#ffffff', animationIntensity: 'calm',
        paddingX: 4, paddingY: 4, maxWidth: 100, offsetX: 0, offsetY: 0, letterSpacing: 0,
        particleOrient: 'horizontal', particleEntrance: 'quaddrift', spellbookEffect: 'rune', spellbookPosition: 'middle', ...settings,
      });
      await new Promise((resolve) => requestAnimationFrame(() => { window.__visualUpdateAt(at); resolve(); }));
    }, { template, settings, at });
    for (const template of ['particle', 'spellbook']) {
      await apply(template, {});
      await renderVisualFrame(page, template, { timeMs: at });
      const first = await footprint(template);
      expect(first.count, template + ' initial ink').toBeGreaterThan(250);
      for (const [i, x] of [26, -34, 42, -48].entries()) {
        const y = 17 + i * 6;
        await apply(template, { offsetX: x, offsetY: y });
        const moved = await footprint(template);
        expect(moved.count, template + ' moving ink').toBeGreaterThan(250);
        expect(Math.abs(moved.x - first.x - x), template + ' visible x shift').toBeLessThan(4);
        expect(Math.abs(moved.y - first.y - y), template + ' visible y shift').toBeLessThan(4);
      }
      await apply(template, template === 'particle' ? { maxWidth: 28 } : { letterSpacing: 12 });
      const layout = await footprint(template);
      if (template === 'particle') expect(layout.width).toBeLessThan(first.width * 0.84);
      else expect(layout.width).toBeGreaterThan(first.width + 24);
    }
  });

  test('word-stage templates follow position, size and offset settings on the same lyric', async ({ page }) => {
    const at = 1800;
    const apply = (template, settings) => page.evaluate(({ template, settings, at }) => {
      window.__visualSocket('lyric-settings:update', {
        template, lyricPosition: 'center', verticalPosition: 'center', fontFamily: 'sans-serif', fontWeight: 600, fontSize: 56,
        color: '#ffffff', activeColor: '#ee18cc', animationIntensity: 'calm', maxWidth: 100, offsetX: 0, offsetY: 0, ...settings,
      });
      window.__visualUpdateAt(at);
    }, { template, settings, at });
    const ink = () => page.locator('.word-stage-canvas').evaluate((canvas) => {
      const { width, height } = canvas, { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
      let count = 0, sumX = 0;
      for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3) if (data[(y * width + x) * 4 + 3] > 200) { count++; sumX += x; }
      return { count, x: sumX / count / width };
    });
    for (const template of ['dewdrop', 'beatblocks']) {
      await apply(template, {});
      await renderVisualFrame(page, template, { timeMs: at });
      const center = await ink();
      expect(center.count, template + ' ink').toBeGreaterThan(400);
      expect(Math.abs(center.x - 0.5), template + ' centered').toBeLessThan(0.08);
      await apply(template, { lyricPosition: 'left' });
      expect((await ink()).x, template + ' left').toBeLessThan(0.36);
      await apply(template, { lyricPosition: 'right' });
      const right = await ink();
      expect(right.x, template + ' right').toBeGreaterThan(0.64);
      await apply(template, { lyricPosition: 'right', fontSize: 34 });
      expect((await ink()).count, template + ' smaller type').toBeLessThan(right.count * 0.8);
      const left = await page.locator('.word-stage-canvas').evaluate((el) => el.getBoundingClientRect().left);
      await apply(template, { lyricPosition: 'right', fontSize: 34, offsetX: 40 });
      expect(await page.locator('.word-stage-canvas').evaluate((el) => el.getBoundingClientRect().left), template + ' x offset').toBe(left + 40);
    }
  });

  test('mirror and typewriter active accents track generated color settings and stop painting the finished glyph', async ({ page }) => {
    for (const template of ['mirror', 'typewriter']) {
      await renderVisualFrame(page, template, { timeMs: 240 });
      const active = page.locator(template === 'mirror' ? '.mirror-line--primary .mirror-glyph.is-singing' : '.tw-bubble:not(.tw-done) .tw-current');
      for (let i = 0; i < 6; i++) {
        const channels = [42 + i * 29, 220 - i * 23, 65 + i * 28];
        const color = 'rgb(' + channels.join(', ') + ')';
        await page.evaluate(({ template, color }) => {
          window.__visualSocket('lyric-settings:update', { template, color: '#fbf7f0', activeColor: color, twStickerEnabled: false });
          window.__visualUpdateAt(240);
        }, { template, color });
        await expect(active.first()).toHaveCSS('color', color);
      }
      await page.evaluate((t) => window.__visualUpdateAt(t), 3000);
      await expect(active).toHaveCount(0);
    }
  });

  test('panel offers only supported appearance controls through repeated template switches', async ({ page }) => {
    await page.route('**/socket.io/socket.io.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `window.__visualSent = [];
        window.io = () => ({
          id: 'appearance-controls',
          auth: {},
          on(event, callback) { if (event === 'connect') queueMicrotask(callback); return this; },
          onAny(handler) { this.receiver = handler; return this; },
          emit(event, payload, ack) {
            if (event !== 'lyric-settings:update') return;
            window.__visualSent.push(payload);
            queueMicrotask(() => { this.receiver(event, payload); ack?.({ ok: true, savedAt: Date.now() }); });
          },
        });`,
    }));
    await page.goto('/panel', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.LyricSettingsBridge?.select === 'function' && SocketClient.connected());
    const hidden = () => page.evaluate(() => {
      const attr = (id) => document.getElementById(id)?.hidden;
      return {
        family: attr('font-family-fields'), size: attr('particle-fontsize-field'), weight: attr('particle-fontweight-field'),
        spacing: attr('letter-spacing-field'), shadow: attr('shared-lyric-shadow-field'), override: attr('jizura-typography-field'),
      };
    });
    const letters = new Set(['classic', 'mirror', 'paperstrip', 'typewriter', 'particle', 'spellbook']);
    const shadows = new Set(['classic', 'drift', 'columnflow', 'particle']);
    const all = ['classic', ...CUSTOM_TEMPLATE_IDS];
    for (const round of [all, all.slice().reverse()]) {
      for (const template of round) {
        await page.evaluate((template) => window.LyricSettingsBridge.select(template), template);
        const visibility = await hidden();
        expect(visibility.spacing, template + ' letter spacing field').toBe(!letters.has(template));
        expect(visibility.shadow, template + ' shadow field').toBe(!shadows.has(template));
        expect(visibility.override, template + ' typography override').toBe(template !== 'jizura');
        expect(visibility.family, template + ' general font family').toBe(template === 'lightboard' || template === 'jizura');
        expect(visibility.size, template + ' font size').toBe(template === 'jizura');
        expect(visibility.weight, template + ' font weight').toBe(template === 'jizura');
      }
    }
    await page.evaluate(() => window.LyricSettingsBridge.select('jizura'));
    for (const checked of [true, false, true, false]) {
      await page.locator('#ls-jizura-typography').evaluate((el, checked) => {
        el.checked = checked;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, checked);
      await expect.poll(() => page.evaluate(() => window.__visualSent.at(-1)?.jizuraTypography)).toBe(checked);
      await expect.poll(hidden).toMatchObject({ family: !checked, size: !checked, weight: !checked });
    }
    await expect(page.locator('#st-scale')).toHaveCount(0);
  });
});
