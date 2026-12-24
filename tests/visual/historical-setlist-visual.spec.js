'use strict';

const { test, expect } = require('@playwright/test');
const styleSchema = require('../../public/js/setlist-style-schema');

const past = { id: 'old', entryId: 'history-1', playlistEntryId: 'old-row', title: 'Previous song', artist: 'Singer', offset: 2000 };
const current = { id: 'current', entryId: 'current-row', title: 'Current song', artist: 'Singer', playing: false };
const upcoming = [{ title: 'Next song', artist: 'Singer' }];
const styles = (extra) => ({ ...styleSchema.getDefaultStyle(), ...extra });

test.beforeEach(async ({ page }) => {
  await page.route('**/socket.io/socket.io.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: "window.io = () => {\n  const events = new Map();\n  window.setlistRequests = [];\n  window.signalSocket = name => [...(events.get(name) || [])].forEach(fn => fn());\n  return { auth: {}, on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); return this; },\n    off(name, fn) { events.set(name, (events.get(name) || []).filter(item => item !== fn)); return this; },\n    onAny(push) { window.pushSetlist = push; return this; },\n    emit(name) { window.setlistRequests.push(name); } };\n};",
  }));
  await page.goto('/setlist', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.pushSetlist === 'function');
  await page.evaluate(() => document.fonts.ready);
});

async function update(page, layout, fields = {}, data = {}) {
  await page.evaluate(({ payload }) => window.pushSetlist('setlist:update', payload), {
    payload: {
      layout, songs: [past], current, currentTrackStarted: true, upcoming,
      styles: { [layout]: styles(fields) }, ...data,
    },
  });
  await expect(page.locator('html')).toHaveAttribute('data-layout', layout);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test('OBS setlist geometry follows the canvas and scoped frame at several source dimensions', async ({ page }) => {
  await page.addStyleTag({ content: '* { transition: none !important; animation: none !important; }' });
  for (const [width, height] of [[1920, 1080], [720, 560], [600, 1080], [1200, 400]]) {
    await page.setViewportSize({ width, height });
    // Visit each style as a fresh layout so the explicit style snapshot is applied.
    await update(page, 'classic');
    const canvas = await page.locator('#setlist-root').boundingBox();
    expect(canvas.width).toBeCloseTo(width, 1);
    expect(canvas.height).toBeCloseTo(height, 1);
    const classicSize = await page.locator('#cl-t').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(classicSize).toBeGreaterThan(0);
    const frameWidth = 420;
    await update(page, 'signal', { panelW: frameWidth, panelH: 410 });
    await expect(page.locator('html')).toHaveAttribute('data-sl-narrow', '');
    expect((await page.locator('#setlist-root').boundingBox()).width).toBeCloseTo(frameWidth * width / 1920, 1);
    const signalColumns = await page.locator('.signal-strip').evaluate(el => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
    expect(signalColumns).toBe(1);
    await update(page, 'note', { panelW: frameWidth, panelH: 450 });
    const note = await page.locator('.note-sheet').boundingBox();
    const panel = await page.locator('#setlist-root').boundingBox();
    expect(note.width).toBeLessThanOrEqual(panel.width + 2);
    expect(Math.abs(note.x + note.width / 2 - (panel.x + panel.width / 2))).toBeLessThan(3);
    await update(page, 'film', { sceneScale: 0.65 });
    for (const scale of [0.65, 1.00, 1.45]) {
      await page.evaluate(style => window.pushSetlist('setlist:style', { target: 'film', style }), styles({ sceneScale: scale }));
      const gate = await page.locator('.film-gate').boundingBox();
      const frame = await page.locator('.film-frame--now').boundingBox();
      expect(gate.height).toBeCloseTo(frame.height, 1);
      expect(Math.abs(gate.y - frame.y)).toBeLessThan(1.5);
    }
  }
});

test('single-song neon and subtitle keep long title tails inside the marquee viewport', async ({ page }) => {
  await page.addStyleTag({ content: 'html { background: white !important; } .np-card { animation: none !important; }' });
  await page.setViewportSize({ width: 768, height: 460 });
  for (const [skin, repeat] of [['neon', 10], ['bar', 15], ['neon', 17], ['bar', 21]]) {
    await update(page, 'classic');
    const title = 'A long title '.repeat(repeat) + 'Visible tail';
    await update(page, 'now-playing', { nowSkin: skin, readabilityGuard: true }, { current: { ...current, title } });
    await expect(page.locator('.np-title')).toHaveText(title);
    await expect(page.locator('.np-title')).toHaveClass(/sl-marquee/);
    const metrics = await page.locator('.np-title').evaluate(el => {
      const span = el.querySelector('.sl-mq');
      const animation = span.getAnimations().find(item => item.animationName === 'sl-mq');
      if (!animation) throw new Error('Marquee animation did not mount');
      animation.pause();
      const duration = animation.effect.getTiming().duration;
      animation.currentTime = duration * 0.95;
      const container = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(span);
      const text = range.getBoundingClientRect();
      const shift = new DOMMatrixReadOnly(getComputedStyle(span).transform).m41;
      return {
        containerRight: container.right, textRight: text.right,
        turnSeconds: duration / 1000, overflow: span.scrollWidth - el.clientWidth,
        shift: Number(shift), speed: Number(el.dataset.mqSpeed), shadow: getComputedStyle(el).textShadow,
        inlinePadding: parseFloat(getComputedStyle(el).paddingRight),
      };
    });
    expect(metrics.inlinePadding).toBe(0);
    expect(metrics.turnSeconds).toBe(Math.max(6, Math.round(metrics.overflow / metrics.speed)));
    expect(metrics.shift).toBe(-metrics.overflow);
    expect(metrics.textRight).toBeLessThan(metrics.containerRight + 2);
    expect(metrics.textRight).toBeGreaterThan(metrics.containerRight - 2);
    if (skin === 'neon') expect(metrics.shadow).toContain('rgba(0, 0, 0, 0.86)');
  }
});


test('note stamps and flap marquee adapt to actual rendered text lengths and widths', async ({ page }) => {
  for (const width of [640, 1120, 1920]) {
    await page.setViewportSize({ width, height: 720 });
    await update(page, 'note', { labelDone: '已唱' });
    const short = page.locator('.note-stamp').first();
    await expect(short).toHaveText('已唱');
    await expect(short).not.toHaveClass(/note-stamp--wide/);
    await expect.poll(async () => {
      const round = await short.boundingBox();
      return !!round && Math.abs(round.width - round.height) < 1;
    }).toBe(true);
    for (const label of ['Performed', 'Already sung']) {
      await page.evaluate(style => window.pushSetlist('setlist:style', { target: 'note', style }), styles({ labelDone: label }));
      await expect(short).toHaveText(label);
      await expect(short).toHaveClass(/note-stamp--wide/);
      await expect.poll(async () => {
        const oval = await short.boundingBox();
        return !!oval && oval.width > oval.height;
      }).toBe(true);
    }
    const title = 'Flap display '.repeat(width === 640 ? 9 : 18) + 'endword';
    await update(page, 'flap', { flapStops: 7 }, { current: { ...current, title } });
    const marquee = page.locator('.flap-stop--here .flap-lb');
    await expect(marquee).toHaveClass(/sl-marquee/);
    await expect(marquee).toHaveText(title);
    const measured = await marquee.evaluate(el => ({
      overflow: el.firstElementChild.scrollWidth - el.clientWidth,
      shift: el.style.getPropertyValue('--sl-mq-dist'),
    }));
    expect(measured.overflow).toBeGreaterThan(4);
    expect(measured.shift).toBe(-measured.overflow + 'px');
  }
});

test('the panel requests the full setlist after connecting and keeps working controls for selected templates', async ({ page }) => {
  await page.goto('/panel', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.pushSetlist === 'function');
  const requestCount = () => page.evaluate(() => window.setlistRequests.filter(name => name === 'setlist:get').length);
  const available = control => page.locator('#' + control).evaluate(el =>
    !el.closest('.sl-field-unsupported') && !el.closest('[data-sl-scope][hidden], [data-sl-layout][hidden], [data-sl-layout-not][hidden]'));
  const matrix = [
    ['signal', ['sls-shadow-enabled', 'sls-shadow-opacity', 'sls-shadow-blur'], []],
    ['film', ['sls-text-primary', 'sls-scene-scale'], ['sls-accent']],
    ['minimal-board', ['sls-bg-color'], []],
    ['glow', [], ['sls-bg-color']],
  ];
  for (const [layout, on, off] of matrix) {
    const before = await requestCount();
    await page.evaluate(() => {
      window.signalSocket('disconnect');
      window.signalSocket('connect');
    });
    expect(await requestCount()).toBe(before + 1);
    const size = 16 + before;
    await page.evaluate(({ layout, style }) => {
      window.pushSetlist('state:sync', { session: { layout, songs: [] } });
      window.pushSetlist('setlist:update', { layout, songs: [], styles: { [layout]: style } });
    }, { layout, style: styles({ sizeNow: size }) });
    await expect(page.locator('#setlist-layout')).toHaveValue(layout);
    await expect(page.locator('#sls-size-now')).toHaveValue(String(size));
    for (const control of on) expect(await available(control), layout + ' ' + control).toBe(true);
    for (const control of off) expect(await available(control), layout + ' ' + control).toBe(false);
    const hint = page.locator('#setlist-layout-film-hint');
    await page.locator('#btn-setlist-layout').evaluate(node => node.click());
    expect(await hint.evaluate(node => node.hidden)).toBe(layout !== 'film');
    await page.locator('#btn-setlist-layout').evaluate(node => node.click());
  }
});


test('the live display clears the last song and never redraws it on a later frame', async ({ page }) => {
  await page.goto('/display', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.pushSetlist === 'function' && typeof KaraokeEngine !== 'undefined');
  for (const template of ['classic', 'typewriter', 'mirror', 'paperstrip']) {
    const text = 'Last line ' + template;
    await page.evaluate(({ template, text }) => {
      KaraokeEngine.setFastMode(true);
      KaraokeEngine.setTemplate(template);
      window.pushSetlist('play:track', {
        id: template, title: 'Last song', autoplay: false,
        lyricsType: 'lrc', parsedLyrics: [{ time: 1000, text }, { time: 6000, text: 'Ending' }],
      });
      window.pushSetlist('play:seek', 2.1);
    }, { template, text });
    await expect(page.locator('#karaoke-display')).toContainText(text);
    await page.evaluate(() => {
      window.pushSetlist('play:stop', { reason: 'ended' });
      KaraokeEngine.update(2200);
    });
    await expect(page.locator('#karaoke-display')).not.toContainText(text);
  }
});


test('the per-song volume marker keeps its slider geometry in all supported locales', async ({ page }) => {
  const audio = Buffer.alloc(44 + 1600);
  audio.write('RIFF', 0); audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28);
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34);
  audio.write('data', 36); audio.writeUInt32LE(audio.length - 44, 40);
  await page.route('**/audio/fixture.wav', route => route.fulfill({ contentType: 'audio/wav', body: audio }));
  await page.route(/\/api\/song-keys\/volume-fixture(?:\/analyze)?$/, route => route.fulfill({ json: { status: 'not_analyzed' } }));
  await page.route('**/api/library/volume-fixture/waveform', route => route.fulfill({ json: { peaks: [] } }));
  await page.goto('/panel', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.AppShared?.playTrack === 'function' && typeof window.pushSetlist === 'function');
  await page.evaluate(() => {
    const track = { id: 'volume-fixture', entryId: 'volume-fixture-row', title: 'Volume fixture', filename: 'fixture.wav' };
    AppShared.state.playlist = [track];
    AppShared.playTrack(0, false, { notifyServer: false });
  });
  const slider = page.locator('#volume-slider');
  const marker = page.locator('#track-volume-reset');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    await page.evaluate(locale => I18n.setLocale(locale, { persist: false, updateQuery: false }), locale);
    for (const width of [840, 1200, 1920]) {
      await page.setViewportSize({ width, height: 1080 });
      await page.evaluate(() => window.pushSetlist('track-volume:update', { trackId: 'volume-fixture', volume: null }));
      await expect(marker).toHaveAttribute('aria-hidden', 'true');
      await expect(marker).toHaveAttribute('tabindex', '-1');
      const hidden = await slider.boundingBox();
      expect(hidden.width).toBeGreaterThan(0);
      await slider.evaluate(el => el.dispatchEvent(new Event('input', { bubbles: true })));
      await expect(marker).toHaveAttribute('aria-hidden', 'false');
      await expect(marker).toHaveAttribute('tabindex', '0');
      const shown = await slider.boundingBox();
      expect(shown.x).toBeCloseTo(hidden.x, 1);
      expect(shown.width).toBeCloseTo(hidden.width, 1);
    }
  }
});

test('pairing, progress and sample lyrics update across five real locale changes', async ({ page }) => {
  await page.route('**/api/access/pairing/start', route => route.fulfill({
    json: {
      qrDataUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
      controllerUrl: 'http://localhost/controller', expiresAt: Date.now() + 245_000,
    },
  }));
  await page.goto('/panel', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.AppShared?.playTrack === 'function' && typeof window.pushSetlist === 'function');
  await page.locator('#start-controller-pairing').evaluate(node => node.click());
  await expect(page.locator('#controller-pairing-status')).toContainText('5');
  await page.evaluate(() => {
    const preview = document.createElement('iframe');
    preview.id = 'historical-preview';
    preview.width = '960';
    preview.height = '540';
    preview.src = '/display?preview=1';
    document.body.appendChild(preview);
  });
  const panelTexts = new Set();
  const samples = new Set();
  const iframe = page.frameLocator('#historical-preview');
  const lyric = iframe.locator('#karaoke-display');
  await iframe.locator('body.preview-mode').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const view = document.getElementById('historical-preview').contentWindow;
    // Isolate the locale choice from the separate optional traditional conversion setting.
    view.pushSetlist('lyric-settings:update', { convertTraditional: false });
    view.postMessage({ type: 'lyrics-preview:sample' }, window.location.origin);
  });
  await expect(lyric).toContainText('This is an example lyric.');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    const expected = await page.evaluate((locale) => {
      I18n.setLocale(locale, { persist: false, updateQuery: false });
      const view = document.getElementById('historical-preview').contentWindow;
      view.I18n.setLocale(locale, { persist: false, updateQuery: false });
      return {
        pairing: I18n.t('system.pairingCreated', { minutes: 5 }),
        progress: I18n.t('settings.lyrics.progressBar'),
        hint: I18n.t('settings.lyrics.progressBarHint'),
        placeholder: I18n.t('controller.pastePlaceholder'),
        sample: view.I18n.t('preview.sampleLine1'),
      };
    }, locale);
    await expect(page.locator('#controller-pairing-status')).toHaveText(expected.pairing);
    await expect(page.locator('[data-i18n="settings.lyrics.progressBar"]')).toHaveText(expected.progress);
    await expect(page.locator('[data-i18n="settings.lyrics.progressBarHint"]')).toHaveText(expected.hint);
    await expect(page.locator('#lyrics-paste-textarea')).toHaveAttribute('placeholder', expected.placeholder);
    await expect(lyric).toContainText(expected.sample);
    expect(expected.sample).toContain('This is an example lyric.');
    if (locale === 'en') {
      expect(Object.values(expected).join(' ')).not.toMatch(/\p{Script=Han}/u);
      expect(expected.pairing).toMatch(/Scan it within 5 minutes/);
      expect(expected.progress).toBe('Bottom progress bar');
    }
    panelTexts.add(expected.progress);
    samples.add(expected.sample);
  }
  expect(panelTexts.size).toBe(5);
  expect(samples.size).toBe(5);
});
