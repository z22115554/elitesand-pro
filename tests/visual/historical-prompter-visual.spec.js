'use strict';

const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.route('**/socket.io/socket.io.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.io = () => ({auth:{}, on(){ return this; }, onAny(push){ window.pushPrompter = push; }, emit(){}});',
  }));
  await context.route('**/api/fonts', (route) => route.fulfill({ json: { success: true, fonts: [] } }));
});

test('a recovered prompter drops the previous drag and duration even when the same song is requested twice', async ({ page }) => {
  await page.goto('/prompter');
  await page.waitForFunction(() => typeof window.pushPrompter === 'function');
  const track = page.locator('#pt-progress-track');
  const sync = (entryId, duration, currentTime) => page.evaluate(({ entryId, duration, currentTime }) => {
    window.pushPrompter('state:sync', {
      currentTrack: { id: 'repeat', title: 'Encore', entryId, duration }, isPlaying: false, currentTime,
    });
  }, { entryId, duration, currentTime });
  await sync('first', 180, 10);
  await expect(track).toHaveAttribute('aria-valuemax', '180');
  const box = await track.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(track).toHaveClass(/is-scrubbing/);
  await track.dispatchEvent('pointermove', { pointerId: 73, clientX: box.x, pointerType: 'touch' });
  await track.dispatchEvent('pointercancel', { pointerId: 73, pointerType: 'touch' });
  await expect(track).toHaveClass(/is-scrubbing/);
  await expect(track).toHaveAttribute('aria-valuenow', '90');
  await sync('encore', 0, 0);
  await page.mouse.up();
  await expect(track).toHaveAttribute('aria-valuemax', '0');
  await expect(track).toHaveAttribute('aria-valuenow', '0');
  await expect(track).not.toHaveClass(/is-scrubbing/);
  await sync('encore', 44, 3);
  await sync('encore', 0, 4);
  await expect(track).toHaveAttribute('aria-valuemax', '44');
  await expect(track).toHaveAttribute('aria-valuenow', '4');
});

test('prompter default follows theme changes, including old saved defaults, while a chosen color persists', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('es-prompter-appearance')) return;
    localStorage.setItem('vk-theme', 'light');
    localStorage.setItem('es-prompter-appearance', JSON.stringify({ size: 32, color: '#f2f3f5' }));
  });
  const showLine = async () => {
    await page.goto('/prompter');
    await page.waitForFunction(() => typeof window.pushPrompter === 'function');
    await page.evaluate(() => window.pushPrompter('state:sync', {
      currentTrack: { id: 'sample', duration: 30, parsedLyrics: [{ time: 1000, text: 'Sample' }] },
      currentTime: 2, isPlaying: false,
    }));
  };
  const active = page.locator('.pt-line--active .pt-line-text');
  const color = page.locator('#pt-set-color');
  const expectThemeText = async () => {
    await expect(active).toHaveCSS('color', await page.locator('body').evaluate(el => getComputedStyle(el).color));
    await page.locator('#pt-settings-btn').click();
    await expect(color).toHaveValue(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text').trim().toLowerCase()));
  };
  await showLine();
  await expectThemeText();
  await expect(page.locator('#pt-set-size')).toHaveValue('32');
  await page.locator('#pt-theme-toggle').click();
  await expectThemeText();
  await color.fill('#cc8822');
  await page.locator('#pt-theme-toggle').click();
  await expect(active).toHaveCSS('color', 'rgb(204, 136, 34)');
  await showLine();
  await expect(active).toHaveCSS('color', 'rgb(204, 136, 34)');
  await page.locator('#pt-settings-btn').click();
  await page.locator('#pt-set-reset').click();
  await expectThemeText();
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
  // The two navigations and the popup do not depend on external font servers.
  await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.fulfill({ contentType: 'text/css', body: '' }));
  const standalone = await context.newPage();
  await standalone.addInitScript(() => { window.close = () => {}; });
  await standalone.goto('/prompter', { waitUntil: 'domcontentloaded' });
  const panelUrl = new URL('/', standalone.url()).href;
  await standalone.locator('#pt-back-btn').click();
  await expect(standalone).toHaveURL(panelUrl);
  await expect(standalone.locator('.topnav')).toBeVisible();
  await standalone.close();

  await page.goto('/panel', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.topnav')).toBeVisible();
  const popupPromise = page.waitForEvent('popup');
  await page.evaluate(() => { window.open('/prompter', '_blank'); });
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await expect(popup.locator('#pt-back-btn')).toBeVisible();
  await popup.locator('#pt-back-btn').focus();
  const closed = popup.waitForEvent('close');
  // Enter closes the popup on keydown. Chromium can drop the keyup reply
  // when its target disappears, so the actual close event is authoritative.
  const pressed = popup.keyboard.press('Enter').catch((error) => { if (!popup.isClosed()) throw error; });
  await Promise.race([pressed, closed]);
  await closed;
  expect(popup.isClosed()).toBe(true);
  expect(page.isClosed()).toBe(false);
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.locator('.topnav')).toBeVisible();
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
