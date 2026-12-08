'use strict';

const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.route('**/socket.io/socket.io.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.io = () => ({auth:{}, on(){ return this; }, onAny(push){ window.pushPrompter = push; }, emit(){}});',
  }));
  await context.route('**/api/fonts', (route) => route.fulfill({ json: { success: true, fonts: [] } }));
});

test('prompter appearance stays anchored and can change the visible lyric without moving its position', async ({ page }) => {
  await page.goto('/prompter');
  await page.waitForFunction(() => typeof window.pushPrompter === 'function');
  const original = '清风与远方';
  const converted = '清風與遠方';
  const settings = page.locator('#pt-settings-modal');
  const active = page.locator('.pt-line--active .pt-line-text');

  for (const [width, height, fontSize, currentTime] of [[420, 480, 22, 1], [680, 650, 31, 3], [960, 720, 38, 1], [1440, 850, 48, 3]]) {
    await page.setViewportSize({ width, height });
    const lyricLines = [1, 3, 5].map((time) => ({ time: time * 1000, text: original + time }));
    await page.evaluate(({ lyricLines, currentTime }) => window.pushPrompter('state:sync', {
      playlist: [{ id: 'fixture', entryId: 'row-0', title: 'Fixture' }],
      currentTrack: { id: 'fixture', entryId: 'row-0', title: 'Fixture', duration: 12, parsedLyrics: lyricLines },
      currentTime, isPlaying: false, lyricSettings: { convertTraditional: false },
    }), { lyricLines, currentTime });
    await expect(active).toHaveText(original + currentTime);

    const button = page.locator('#pt-settings-btn');
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(settings).toBeVisible();
    const card = await settings.boundingBox();
    const anchor = await button.boundingBox();
    expect(card.width).toBeLessThanOrEqual(Math.min(300, width - 35));
    expect(card.x + card.width).toBeLessThan(width);
    expect(card.y).toBeGreaterThanOrEqual(anchor.y + anchor.height - 2);
    expect(card.y + card.height).toBeLessThan(height);

    await page.locator('#pt-set-size').fill(String(fontSize));
    await expect(page.locator('#pt-set-size-val')).toHaveText(fontSize + 'px');
    const applied = await active.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    expect(applied).toBeCloseTo(fontSize * 1.23 * (width <= 720 ? 0.82 : 1), 1);

    await page.evaluate(() => window.pushPrompter('lyric-settings:update', { convertTraditional: true }));
    await expect(active).toHaveText(converted + currentTime);
    await expect(page.locator('#pt-time-current')).toHaveText('0:0' + currentTime);
    if (width <= 680) await page.keyboard.press('Escape');
    else await page.mouse.click(card.x / 2, card.y + 15);
    await expect(settings).toBeHidden();
  }
});

test('return to panel handles both a standalone prompter and a window opened by the panel', async ({ page, context }) => {
  const standalone = await context.newPage();
  await standalone.addInitScript(() => { window.close = () => {}; });
  await standalone.goto('/prompter');
  const panelUrl = new URL('/', standalone.url()).href;
  await standalone.locator('#pt-back-btn').click();
  await expect(standalone).toHaveURL(panelUrl);
  await expect(standalone.locator('.topnav')).toBeVisible();

  await page.goto('/panel');
  const popupPromise = page.waitForEvent('popup');
  await page.evaluate(() => { window.open('/prompter', '_blank'); });
  const popup = await popupPromise;
  await expect(popup.locator('#pt-back-btn')).toBeVisible();
  await popup.locator('#pt-back-btn').focus();
  const closed = popup.waitForEvent('close');
  await popup.keyboard.press('Enter').catch((error) => { if (!popup.isClosed()) throw error; });
  await closed;
  await expect(page).toHaveURL(/\/panel$/);
});

test('keyboard focus paints a distinct outline on the main import button in both themes', async ({ page }) => {
  await page.goto('/panel');
  const primary = page.locator('#yt-fetch-btn');
  await page.keyboard.press('Tab');
  await primary.focus();
  await expect(primary).toBeFocused();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const appearance = await primary.evaluate((button) => {
      const style = getComputedStyle(button);
      return { visible: button.matches(':focus-visible'), width: parseFloat(style.outlineWidth), style: style.outlineStyle,
        outline: style.outlineColor, background: style.backgroundColor };
    });
    expect(appearance.visible).toBe(true);
    expect(appearance.width).toBeGreaterThanOrEqual(2);
    expect(appearance.style).toBe('solid');
    expect(appearance.outline).not.toBe(appearance.background);
  }
});
