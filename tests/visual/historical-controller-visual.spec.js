'use strict';

const { test, expect } = require('@playwright/test');

test.use({ isMobile: true, hasTouch: true });

test('mobile controller keeps the next distinct playlist row and usable touch controls across locales and widths', async ({ page }) => {
  await page.route('**/socket.io/socket.io.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: "window.io = () => ({auth:{}, connected:true, on(name, callback){ if (name === 'connect') window.signalControllerConnect = callback; return this; }, onAny(push){ window.pushController = push; }, emit(){}});",
  }));
  await page.route('**/api/song-keys/**', (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto('/controller');
  await page.waitForFunction(() => typeof window.pushController === 'function');
  await page.evaluate(() => window.signalControllerConnect());
  await expect(page.locator('#connection-status')).toHaveClass(/connected/);
  const rows = [
    { id: 'dup', entryId: 'row-0', title: 'First recorded performance' },
    { id: 'other', entryId: 'row-1', title: 'An entirely different title' },
    { id: 'dup', entryId: 'row-2', title: 'Second recorded performance' },
    { id: 'final', entryId: 'row-3', title: 'Closing song' },
  ];
  const next = page.locator('#track-next');
  for (const width of [320, 375, 440]) {
    await page.setViewportSize({ width, height: 780 });
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
      await page.locator('.locale-select').selectOption(locale);
      await page.evaluate((playlist) => window.pushController('state:sync', { playlist, currentTrack: playlist[2], isPlaying: false }), rows);
      await expect(page.locator('#track-title')).toHaveText(rows[2].title);
      await expect(next).toContainText(rows[3].title);
      expect(await page.locator('.conn').evaluate((element) => getComputedStyle(element).whiteSpace)).toBe('nowrap');
      for (const selector of ['.theme-toggle', '#btn-lyrics-paste', '#btn-lyrics-drop', '#playlist-toggle']) {
        const box = await page.locator(selector).boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      await page.evaluate((playlist) => window.pushController('state:sync', { playlist, currentTrack: playlist.at(-1), isPlaying: false }), rows);
      await expect(next).toBeHidden();
    }
  }
});
