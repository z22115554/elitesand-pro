'use strict';

const { test, expect } = require('@playwright/test');

const locales = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];

async function openPanel(page) {
  await page.addInitScript(() => {
    localStorage.setItem('elite-interactive-tour-v3', JSON.stringify({ version: 6, status: 'completed' }));
    localStorage.setItem('es-pin-onboarding-seen', '1');
  });
  await page.route('**/socket.io/socket.io.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.io = () => ({id:"fixture-panel", auth:{}, connected:true, on(name, handler){if(name === "connect") queueMicrotask(handler);return this}, onAny(push){window.panelEvent=push}, emit(){}});',
  }));
  await page.route('**/api/eula', route => route.fulfill({ json: { required: false } }));
  // CI 機器沒有 FFmpeg，面板一開就會跳「補裝音訊元件」視窗擋住點擊與新手教學；這裡測的不是它，先當作已裝好
  await page.route('**/api/system-check*', route => route.fulfill({ json: { ffmpeg: { available: true } } }));
  await page.goto('/panel');
  await page.waitForFunction(() => typeof window.panelEvent === 'function' && typeof window.AppShared?.playTrack === 'function' && window.OnboardingTour);
}

async function locale(page, value) {
  await page.evaluate(lang => I18n.setLocale(lang, { persist: false, updateQuery: false }), value);
}

function translation(page, key, vars) {
  return page.evaluate(args => I18n.t(args.key, args.vars), { key, vars });
}

test('OBS top bar keeps a localized visible and accessible status through both partial connections', async ({ page }) => {
  await openPanel(page);
  const button = page.locator('.lslim-obs');
  for (const value of locales) {
    await locale(page, value);
    for (const [displays, setlists, state, text, label] of [
      [0, 0, 'off', 'liveSlim.obsStateOff', 'liveSlim.obsStateOffFull'],
      [1, 0, 'part', '1/2', 'liveSlim.obsStatePartFull'],
      [1, 1, 'ok', 'liveSlim.obsStateOn', 'liveSlim.obsStateOnFull'],
      [0, 1, 'part', '1/2', 'liveSlim.obsStatePartFull'],
      [0, 0, 'off', 'liveSlim.obsStateOff', 'liveSlim.obsStateOffFull'],
    ]) {
      await page.evaluate(counts => window.panelEvent('client:counts', counts), { displays, setlists });
      const name = await translation(page, label, { on: displays + setlists, total: 2 });
      expect(name).not.toBe(label);
      await expect(button.locator('.lslim-obs-dot')).toHaveAttribute('data-state', state);
      await expect(button.locator('.lslim-obs-state')).toHaveText(text === '1/2' ? text : await translation(page, text));
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', name);
    }
  }
});

function silentWave() {
  const samples = 60 * 8000 * 2;
  const audio = Buffer.alloc(44 + samples);
  audio.write('RIFF', 0); audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28);
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34);
  audio.write('data', 36); audio.writeUInt32LE(samples, 40);
  return audio;
}

test('playlist row and playback accessible names follow the song, action and language', async ({ page }) => {
  const audio = silentWave();
  await page.route('**/audio/fixture.wav', route => route.fulfill({ contentType: 'audio/wav', body: audio }));
  await page.route('**/api/song-keys/**', route => route.fulfill({ json: { status: 'not_analyzed' } }));
  await page.route('**/api/library/**/waveform', route => route.fulfill({ json: { peaks: [] } }));
  await openPanel(page);
  const titles = ['First "quoted" & lyric', 'Lyrics <聲嶼>', '가사 · 歌詞'];
  await page.evaluate(values => {
    AppShared.state.playlist = values.map((title, index) => ({
      id: 'accessible-' + index, entryId: 'accessible-row-' + index, artist: 'Fixture', filename: 'fixture.wav', title, duration: 60,
    }));
    AppShared.playTrack(0, false, { notifyServer: false });
    AppShared.renderPlaylist();
  }, titles);
  const controls = [page.locator('#btn-play'), page.locator('#mini-btn-play')];
  for (const value of locales) {
    await locale(page, value);
    for (const [index, title] of titles.entries()) {
      for (const [selector, key] of [['edit', 'playlist.editRow'], ['remove', 'playlist.removeRow']]) {
        const button = page.locator('#playlist [data-' + selector + '="' + index + '"]');
        await button.locator('..').hover();
        const name = await translation(page, key, { title });
        expect(name).toContain(title);
        await expect(button).toHaveAccessibleName(name);
      }
    }
    for (const [playing, key] of [[true, 'player.pauseAction'], [false, 'player.playAction']]) {
      await page.evaluate(playing => window.panelEvent('play:toggle', { playing, _originClientType: 'remote' }), playing);
      const name = await translation(page, key);
      expect(name).not.toBe(key);
      for (const control of controls) {
        await expect(control).toHaveAttribute('aria-label', name);
      }
      await expect(controls[0]).toHaveAccessibleName(name);
    }
  }
});

test('the unsung menu follows only a played occurrence and closes on stale rows', async ({ page }) => {
  await page.route('**/api/whats-new', route => route.fulfill({ json: { show: false } }));
  await openPanel(page);
  await page.evaluate(() => {
    AppShared.state.playlist = ['a', 'b'].map(entryId => ({
      id: 'repeat', entryId, title: 'Encore', artist: 'Fixture', filename: 'fixture.wav', duration: 60,
    }));
    AppShared.state.playedEntryIds = new Set(['a']);
    AppShared.state.playedEntryIdsSynced = true;
    AppShared.renderPlaylist();
    window.rowActions = [];
    const send = SocketClient.sendWithCallback;
    SocketClient.sendWithCallback = (event, data, ack, options) => {
      if (event !== 'playlist:mark-unplayed') return send(event, data, ack, options);
      window.rowActions.push([data.entryId, data.trackId]);
      ack({ ok: true });
    };
  });
  const menu = page.locator('#playlist-row-menu');
  const clickRow = entryId => page.locator('#playlist [data-play-entry-id="' + entryId + '"]').click({ button: 'right' });
  await clickRow('b');
  await expect(menu).toBeHidden();
  for (const language of locales) {
    await locale(page, language);
    await clickRow('a');
    const label = await translation(page, 'playlist.markUnplayed');
    expect(label).not.toBe('playlist.markUnplayed');
    await expect(menu.getByRole('menuitem', { name: label })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  await clickRow('a');
  await page.evaluate(() => {
    AppShared.state.playlist.reverse();
    AppShared.renderPlaylist();
  });
  await expect(menu).toBeHidden();
  await clickRow('a');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => window.rowActions)).toEqual([['a', 'repeat']]);
  expect(await page.evaluate(() => AppShared.state.currentTrackIndex)).toBe(-1);
});

test('tour copy and emergency shortcut guidance stay present across locales', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openPanel(page);
  const navigation = /分頁|top tabs|タブ|탭|选项卡|pestañas/;
  const disconnected = /灰[色的]|gr[ea]y|회색|gris/;
  for (const value of locales) {
    await locale(page, value);
    await page.evaluate(() => OnboardingTour.debugStart(0));
    const body = page.locator('#tour-body');
    await expect(body).toBeVisible();
    await expect(body).toHaveText(await translation(page, 'tour.step.navigation.body'));
    await expect(body).toContainText('Live Stage');
    await expect(body).toHaveText(navigation);
    await expect(body).toHaveText(disconnected);
    await page.evaluate(() => OnboardingTour.debugGoTo(6));
    await expect(page.locator('#tour-title')).toHaveText(await translation(page, 'tour.step.obs.title'));
    await page.locator('#tour-next').click();
    const completion = page.locator('#tour-complete-body');
    await expect(completion).toBeVisible();
    await expect(completion).toHaveText(await translation(page, 'tour.complete.body'));
    await expect(completion).toContainText('OBS');
    await page.locator('#tour-complete-use').click();
    await expect(completion).toBeHidden();
    await page.locator('[data-nav="general"]').evaluate(button => button.click());
    await page.locator('[data-sslim-cat="hotkeys"]').click();
    const help = page.locator('#hotkeys-card .sslim-help-btn');
    if (await help.getAttribute('aria-expanded') === 'false') await help.click();
    const guidance = page.locator('#hotkeys-card [data-i18n="hotkeys.emergencyTip"]');
    await expect(guidance).toBeVisible();
    await expect(guidance).toContainText(value === 'es' ? 'Ctrl+Mayús+H' : 'Ctrl+Shift+H');
    await expect(guidance).toHaveText(await translation(page, 'hotkeys.emergencyTip'));
  }
});

test('large highlighted preparation targets keep the tour card inside the spotlight', async ({ page }) => {
  await openPanel(page);
  await page.addStyleTag({ content: '#playlist, #live-prep { position: fixed !important; inset: 34px !important; width: auto !important; max-width: none !important; height: auto !important; transform: none !important; }' });
  await page.evaluate(() => OnboardingTour.debugStart(2));
  for (const [width, height] of [[840, 620], [1050, 700], [1280, 760]]) {
    await page.setViewportSize({ width, height });
    for (const [index, key] of [[2, 'tour.step.readiness.title'], [3, 'tour.step.prep.title']]) {
      await page.evaluate(index => OnboardingTour.debugGoTo(index), index);
      await expect(page.locator('#tour-title')).toHaveText(await translation(page, key));
      const card = page.locator('#tour-card');
      await expect(card).toBeVisible();
      await expect(page.locator('#tour-viewport-warning')).toBeHidden();
      await expect.poll(async () => {
        const hole = await page.locator('#tour-highlight').boundingBox();
        const box = await card.boundingBox();
        return !!hole && !!box && box.x >= hole.x && box.y >= hole.y
          && box.x + box.width <= hole.x + hole.width && box.y + box.height <= hole.y + hole.height;
      }).toBe(true);
    }
  }
});
