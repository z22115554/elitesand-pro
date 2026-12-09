'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<link\b[^>]*>/gi, '');

test('settings search keeps every matching accordion open and restores normal accordion behavior afterward', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.ELITESAND_TEST_BROWSER || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    for (const [view, matching] of [
      ['settings', ['readability', 'more']],
      ['setlist', ['sl.readability', 'templateOnly', 'sl.more']],
    ]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await page.route('**/*', (route) => route.abort());
        await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 8000 });
        await page.addStyleTag({ path: path.join(root, 'public/css/panel.css') });
        await page.addScriptTag({ path: path.join(root, 'public/js/output-slim.js') });
        await page.evaluate((name) => {
          document.querySelectorAll('.view').forEach((node) => node.classList.toggle('is-active', node.dataset.view === name));
          const panel = document.querySelector(`[data-view="${name}"] .oslim-panel`);
          window.searchToggles = [];
          panel.addEventListener('toggle', (event) => {
            if (event.target.matches('.oslim-intent')) window.searchToggles.push(event.target.dataset.intent);
          }, true);
        }, view);
        const panel = page.locator(`[data-view="${view}"] .oslim-panel`);
        const group = (key) => panel.locator(`details[data-intent="${key}"]`);
        const seen = (keys) => page.waitForFunction((ids) =>
          ids.every((id) => window.searchToggles.includes(id)), keys, { polling: 40, timeout: 6000 });
        const openKeys = () => panel.locator('details.oslim-intent[open]:not([hidden]):not(.oslim-search-off)').evaluateAll((nodes) =>
          nodes.map((node) => node.dataset.intent));
        const search = panel.locator('.oslim-search');

        await panel.locator('[data-tab="fine"]').click();
        await group(matching[0]).locator(':scope > summary').click();
        await seen([matching[0]]);
        await page.evaluate(() => { window.searchToggles = []; });
        await search.fill('顏色');
        await seen(matching.slice(1));
        assert.deepEqual(await openKeys(), matching, `${view}: every matching group remains open`);

        await search.press('Escape');
        assert.deepEqual(await openKeys(), [matching[0]], 'clearing search leaves only the originally open group');
        await page.evaluate(() => { window.searchToggles = []; });
        await group(matching[1]).locator(':scope > summary').click();
        await seen([matching[1], matching[0]]);
        assert.deepEqual(await openKeys(), [matching[1]], 'ordinary accordion still closes its other groups');
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});
