'use strict';

const { test, expect } = require('@playwright/test');
const path = require('node:path');

const publicDir = path.resolve(__dirname, '../../public');

test('only visible playlist rows animate and searching updates visibility without rebuilding tracks', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setContent(
    '<main class="live-queue"><section class="playlist-card"><input id="filter">'
      + '<div class="playlist-scroll"><div id="playlist" class="playlist"></div></div></section></main>',
  );
  await page.addStyleTag({ path: path.join(publicDir, 'css/panel.css') });
  await page.addStyleTag({
    content: '.live-queue{display:block;width:320px}.playlist-scroll{height:240px;overflow:auto}'
      + '[hidden]{display:none!important}',
  });
  await page.evaluate(() => {
    const playlist = document.getElementById('playlist');
    window.SharedUtils = { formatTime: String, escapeHtml: String, safeHttpUrl: () => '', attachRowDragReorder() {} };
    window.AppShared = {
      dom: { playlist, playlistFilter: document.getElementById('filter') },
      state: {
        currentTrackIndex: -1,
        playedEntryIds: new Set(),
        playlist: Array.from({ length: 400 }, (_, i) => ({
          id: 'test-' + i, entryId: 'row-' + i,
          title: 'Long synthetic song title '.repeat(4) + 'row ' + i + ' end',
          artist: 'Test singer', duration: 180,
        })),
      },
    };
  });
  await page.addScriptTag({ path: path.join(publicDir, 'js/app-playlist.js') });
  await page.evaluate(() => {
    AppShared.renderPlaylist();
    window.originalFirstTrack = document.querySelector('#playlist > :first-child');
  });

  const rows = page.locator('#playlist .playlist-item');
  const first = rows.first().locator('.pi-title');
  const last = rows.last().locator('.pi-title');
  await expect(rows).toHaveCount(400);
  await expect(first).toHaveClass(/is-overflowing/);
  await expect(last).not.toHaveClass(/is-overflowing/);
  expect(await page.locator('#playlist').evaluate(el => el.getAnimations({ subtree: true }).length)).toBeLessThan(20);

  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveClass(/is-overflowing/);
  await expect(first).not.toHaveClass(/is-overflowing/);
  await expect(rows.last()).toBeInViewport();
  await last.hover();
  await expect(last).toHaveClass(/is-overflowing/);
  await expect(rows.last()).toHaveCSS('content-visibility', 'auto');

  for (const i of [399, 0, 117, 213]) {
    await page.locator('#filter').fill('row ' + i + ' end');
    await expect(page.locator('#playlist .playlist-item:visible')).toHaveCount(1);
    await expect(rows.nth(i)).toBeVisible();
    await expect(rows.nth(i).locator('.pi-title')).toHaveClass(/is-overflowing/);
  }
  await page.locator('#filter').fill('');
  await expect(page.locator('#playlist .playlist-item:visible')).toHaveCount(400);
  expect(await page.evaluate(() => window.originalFirstTrack === document.querySelector('#playlist > :first-child'))).toBe(true);
  await page.evaluate(() => {
    AppShared.state.playlist[399].title = 'Brief';
    AppShared.renderPlaylist();
  });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveText('Brief');
  await expect(last).not.toHaveClass(/is-overflowing/);
  await page.evaluate(() => { AppShared.state.playlist = []; AppShared.renderPlaylist(); });
  await expect(rows).toHaveCount(0);
  await expect(page.locator('#playlist .playlist-empty')).toBeVisible();
});
