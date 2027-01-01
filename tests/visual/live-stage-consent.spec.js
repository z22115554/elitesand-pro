'use strict';

const { test, expect } = require('@playwright/test');
const { resources } = require('../../live-stage/integrations/host/assets.cjs');

// Use the shipped dialog, bindings and preload client. No GPU, external requests,
// VTS authorization or OBS connection is needed for the consent regression.
const assets = resources(false);
async function openDesk(page, recovery = false) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = assets.get(url.pathname);
    if (url.origin !== 'https://desk.invalid' || !file) return route.abort();
    if (url.pathname.endsWith('.js') &&
        !/^\/(?:stage-locale|lang-(?:desk|live|effects|stage|guide))\.js$/.test(url.pathname) &&
        !['/integrations/host/stage-controls.js', '/live-settings.js'].includes(url.pathname)) {
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    return route.fulfill({ path: file });
  });
  await page.addInitScript(canRestore => {
    const state = window.deskState = {
      consent: { vts: false },
      vts: { preset: 'auto', auto: true, canRestore },
      stability: { enabled: true, authorized: true, reused: true, naturalChat: true },
      framing: { phase: 'retry', canRetry: true },
      obs: { connected: true, output: true, outputRequested: true, currentId: 'a', scene: 'Chat', stage: 'Concert', exists: true,
        target: 'Concert', canEnter: true,
        scenes: [{ id: 'a', name: 'Chat' }] }
    };
    window.actions = [];
    window.StageHost = { active: true };
    window.PerformerSource = { getState: () => ({
      mode: 'spout', ready: true, received: 10, frameAgeMs: 10, srcW: 1280, srcH: 2560
    }) };
    window.StageGpu = { async control(key, value) {
      if (key !== 'state') window.actions.push([key, value]);
      if (key === 'allowVtsChanges') state.consent.vts = true;
      if (key === 'restore') state.vts.canRestore = false;
      if (key === 'quality') state.vts.preset = value;
      if (key === 'preferredQuality') state.vts.preferredPreset = value;
      return structuredClone(state);
    } };
  }, recovery);
  await page.goto('https://desk.invalid/index.html');
  await expect(page.locator('#vtsSignal')).toContainText('2560');
}

const actions = page => page.evaluate(() => window.actions.map(([key]) => key));

test('desk follows all six languages without changing selections or sending device commands', async ({ page }) => {
  await openDesk(page);
  await page.click('#vtsManage');
  await page.click('#liveConsentApply');
  await expect(page.locator('#vtsFit')).toBeVisible();
  const before = await actions(page);
  const quality = await page.locator('#vtsQuality').inputValue();
  await page.evaluate(() => {
    document.querySelector('#lineSelect').add(new Option('自動', 'original-lyric'));
  });
  for (const [locale, label, restore] of [
    ['en', 'Reframe', 'Restore Window'], ['es', 'Reencuadrar', 'Restaurar ventana'], ['ja', '全身を再調整', 'ウィンドウを復元'],
    ['ko', '구도 재조정', '창 복원'], ['zh-CN', '重新取景', '还原窗口'], ['zh-TW', '重新取景', '還原視窗']
  ]) {
    await page.evaluate(code => window.StageLocale.set(code), locale);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('#vtsFit')).toHaveText(label);
    await expect(page.locator('#vtsFitHint')).toContainText(restore);
    await expect(page.locator('#vtsQuality')).toHaveValue(quality);
    await expect(page.locator('#lineSelect option[value="original-lyric"]')).toHaveText('自動');
    if (locale === 'en') await expect(page.locator('#lineSelect')).toHaveAttribute('aria-label', 'Select lyrics');
    if (locale === 'es') await expect(page.locator('#lineSelect')).toHaveAttribute('aria-label', 'Elegir letra');
    const brand = { 'zh-TW': '聲嶼 Live Stage', 'zh-CN': '声屿 Live Stage' }[locale] || 'Elitesand Live Stage';
    await expect(page.locator('.brand')).toHaveText(brand);
  }
  await expect(page.locator('.brand')).toHaveCSS('font-family', /IBM Plex Sans/);
  await expect(page.locator('.stageMark')).toHaveCSS('background-image', /logo-icon\.png/);
  expect(await actions(page)).toEqual(before);
});

test('OBS frame sync reports the active clock without a Lua setup step or control commands', async ({ page }) => {
  await openDesk(page);
  await page.locator('#obsClock summary').click();
  await expect(page.locator('#obsClock')).toContainText('不需安裝腳本');
  await expect(page.locator('#obsClock a[download]')).toHaveCount(0);
  for (const [clockRate, text] of [[60000, '自動同步 · 60 FPS'], [59940, '自動同步 · 59.94 FPS'], [0, '獨立計時']]) {
    await page.evaluate(rate => Object.assign(window.deskState.obs, { clockRate: rate, receiving: !!rate }), clockRate);
    await expect(page.locator('#obsReceiving')).toHaveText(text);
  }
  await expect(page.locator('#livePanel')).toBeVisible();
  expect(await actions(page)).toEqual([]);
});

test('VTS stays receive-only until this window is explicitly allowed', async ({ page }) => {
  await openDesk(page);
  await expect(page.locator('#vtsAuto')).toBeHidden();
  await expect(page.locator('#vtsRestore')).toBeHidden();
  for (const key of ['Enter', 'Escape']) {
    await page.click('#vtsManage');
    await expect(page.locator('#liveConsentCancel')).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.locator('#liveConsent')).toBeHidden();
    await expect(page.locator('#livePanel')).toBeVisible();
  }
  await page.click('#liveDone');
  await page.click('#liveSettings');
  expect(await actions(page)).toEqual([]);
  // Choosing a size before permission only remembers it; nothing may resize VTS.
  await page.selectOption('#vtsQuality', '8192-fit');
  await expect(page.locator('#vtsQuality')).toHaveValue('8192-fit');
  await page.selectOption('#vtsQuality', 'auto');
  await expect(page.locator('#vtsQuality')).toHaveValue('auto');
  expect(await actions(page)).toEqual(['preferredQuality', 'preferredQuality']);
  await page.evaluate(() => { window.actions.length = 0; });
  await page.click('#vtsManage');
  await page.click('#liveConsentApply');
  await expect(page.locator('#vtsAuto')).toBeVisible();
  await page.selectOption('#vtsQuality', '8192-fit');
  await page.click('#liveConsentCancel');
  await expect(page.locator('#vtsQuality')).toHaveValue('auto');
  await page.click('#vtsFit');
  await page.keyboard.press('Escape');
  expect(await actions(page)).toEqual(['allowVtsChanges']);
  await page.selectOption('#vtsQuality', '8192-fit');
  await page.click('#liveConsentApply');
  await expect(page.locator('#vtsQuality')).toHaveValue('8192-fit');
  expect(await actions(page)).toEqual(['allowVtsChanges', 'quality']);
});

test('restoring a pending backup does not grant permission to resize again', async ({ page }) => {
  await openDesk(page, true);
  await expect(page.locator('#vtsManage')).toBeHidden();
  await page.click('#vtsRecover');
  await page.click('#liveConsentCancel');
  expect(await actions(page)).toEqual([]);
  await page.click('#vtsRecover');
  await page.click('#liveConsentApply');
  await expect(page.locator('#vtsManage')).toBeVisible();
  await expect(page.locator('#vtsAuto')).toBeHidden();
  expect(await actions(page)).toEqual(['restore']);
});

test('OBS refuses a stale scene confirmation and accepts only the reviewed scene', async ({ page }) => {
  await openDesk(page);
  await expect(page.locator('#obsEnter')).toBeEnabled();
  await page.click('#obsEnter');
  await expect(page.locator('#liveConsentTitle')).toContainText('Concert');
  await page.click('#liveConsentCancel');
  await page.click('#obsAdd');
  await expect(page.locator('#liveConsentTitle')).toContainText('Chat');
  await page.evaluate(() => { window.deskState.obs.scenes[0].name = 'Interview'; });
  await expect(page.locator('#obsTarget option')).toHaveText('Interview');
  await page.click('#liveConsentApply');
  await expect(page.locator('#liveError')).toBeVisible();
  expect(await actions(page)).toEqual([]);
  await page.click('#obsAdd');
  await expect(page.locator('#liveConsentTitle')).toContainText('Interview');
  await page.click('#liveConsentApply');
  expect(await page.evaluate(() => window.actions)).toEqual([['add', 'a']]);
});
