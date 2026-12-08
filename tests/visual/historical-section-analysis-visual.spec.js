'use strict';

const { test, expect } = require('@playwright/test');

const ids = {
  track: '#section-analysis-current-track', run: '#section-analysis-run-btn', stage: '#section-analysis-stage',
  progress: '#section-analysis-progress', cancel: '#section-analysis-cancel-btn', result: '#section-analysis-result',
  percent: '#section-analysis-percent',
};
const translate = (page, key, vars) => page.evaluate(({ key, vars }) => window.I18n.t(key, vars), { key, vars });

async function openPanel(page) {
  // The feature remains behind its current hidden navigation entry.
  await page.route('**/socket.io/socket.io.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.io = () => ({auth:{}, on(){return this;}, onAny(push){window.pushSectionState = push;}, emit(){}});',
  }));
  await page.route('**/api/song-keys/*', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/library/*/waveform', (route) => route.fulfill({ json: {} }));
  await page.goto('/panel?lang=en', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.pushSectionState === 'function' && !!window.VKState);
  await page.locator('[data-nav="sections"]').evaluate((button) => { button.hidden = false; button.click(); });
  await expect(page.locator('[data-view="sections"]')).toHaveClass(/is-active/);
  await expect(page.locator(ids.run)).toBeDisabled();
}

async function pushTrack(page, row) {
  await page.evaluate((track) => window.pushSectionState('state:sync', {
    playlist: [track], currentTrack: track, currentTime: 0, isPlaying: false,
  }), row);
  await expect(page.locator(ids.track)).toContainText(row.title);
}

const pushStep = (page, payload) => page.evaluate((packet) => window.pushSectionState('sections:progress', packet), payload);

test('actual panel preserves per-track segment result and progress through socket and HTTP delivery orders', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/section-analysis/runtime-status', (route) => route.fulfill({ json: { active: false } }));
  let resolveStart;
  const cancellations = [];
  await page.route('**/api/library/*/analyze-sections', (route) => new Promise((resolve) => {
    resolveStart = async () => { await route.fulfill({ json: { ok: true } }); resolve(); };
  }));
  await page.route('**/api/library/*/analyze-sections/cancel', (route) => {
    cancellations.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { ok: true } });
  });
  await openPanel(page);
  let seed = 0x7e71fea9;
  const choose = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 0x100000000 * n); };
  for (let run = 0; run < 9; run += 1) {
    const count = 2 + choose(12);
    const row = { id: 'sections-' + run, entryId: 'row-' + run, title: 'Stage ' + choose(90000), duration: 120 };
    const other = { id: 'earlier', entryId: 'earlier-row', title: 'Other song', duration: 120 };
    await pushTrack(page, row);
    resolveStart = null;
    await page.locator(ids.run).evaluate((button) => button.click());
    await expect.poll(() => !!resolveStart).toBeTruthy();
    if (run % 2 === 0) await resolveStart();
    await pushStep(page, { trackId: row.id, stage: 'load', progress: 0 });
    await expect(page.locator(ids.stage)).toHaveText(await translate(page, 'sections.stage.load'));
    await expect(page.locator(ids.progress)).toBeVisible();
    await pushStep(page, { trackId: other.id, stage: 'error', error: 'other job error' });
    await expect(page.locator(ids.stage)).toHaveText(await translate(page, 'sections.stage.load'));
    await pushStep(page, { trackId: row.id, stage: 'inference', progress: 0 });
    await expect(page.locator(ids.stage)).toHaveText(await translate(page, 'sections.stage.inference'));
    const expected = run % 3 === 0
      ? await translate(page, 'sections.doneCount', { count })
      : await translate(page, run % 3 === 1 ? 'sections.failedOom' : 'sections.cancelled');
    if (run % 3 === 2) {
      await page.locator(ids.cancel).evaluate((button) => button.click());
      await expect.poll(() => cancellations.at(-1)).toBe('/api/library/' + row.id + '/analyze-sections/cancel');
    }
    await pushStep(page, {
      trackId: row.id, stage: ['done', 'error', 'cancelled'][run % 3], sectionCount: count, error: 'GPU_OOM',
    });
    if (run % 2) await resolveStart();
    await expect(page.locator(ids.result)).toHaveText(expected);
    await expect(page.locator(ids.progress)).toBeHidden();
    await pushTrack(page, other);
    await expect(page.locator(ids.result)).toHaveText('');
    await pushTrack(page, row);
    await expect(page.locator(ids.result)).toHaveText(expected);
    await expect(page.locator(ids.run)).toBeEnabled();
  }
  const sectionErrors = errors.filter((message) => /sections?|undefined.*(hidden|textContent)/i.test(message));
  expect(sectionErrors).toEqual([]);
});

test('an old runtime poll cannot redraw installation after the analysis has completed', async ({ page }) => {
  const held = [];
  let installing = false;
  let finishInstall;
  let starts = 0;
  await page.route('**/api/ai-storage/preflight?component=section', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/library/*/analyze-sections', (route) => {
    starts += 1;
    return route.fulfill(starts === 1
      ? { status: 409, json: { ok: false, error: 'RUNTIME_NOT_READY' } }
      : { json: { ok: true } });
  });
  await page.route('**/api/section-analysis/runtime/download', (route) => new Promise((resolve) => {
    finishInstall = async () => { await route.fulfill({ json: { ok: true } }); resolve(); };
  }));
  await page.route('**/api/section-analysis/runtime-status', (route) => {
    if (!installing) return route.fulfill({ json: { active: false } });
    return new Promise((resolve) => held.push(async (packet) => { await route.fulfill({ json: packet }); resolve(); }));
  });
  await openPanel(page);
  const row = { id: 'repair', entryId: 'repair-row', title: 'Runtime repair', duration: 120 };
  await pushTrack(page, row);
  installing = true;
  await page.locator(ids.run).evaluate((button) => button.click());
  await expect.poll(() => held.length).toBeGreaterThanOrEqual(1);
  await held[0]({ active: true, stage: 'repair-packages', overallPercent: 47 });
  await expect(page.locator(ids.percent)).toHaveText('47%');
  await expect(page.locator(ids.stage)).toHaveText(await translate(page, 'sections.install.repairPackages', { elapsed: '0:00' }));
  await expect(page.locator(ids.result)).toHaveText(await translate(page, 'sections.install.repairNote'));
  await expect.poll(() => held.length).toBeGreaterThanOrEqual(2);
  await expect.poll(() => typeof finishInstall).toBe('function');
  await finishInstall();
  await expect.poll(() => starts).toBe(2);
  await pushStep(page, { trackId: row.id, stage: 'done', sectionCount: 6 });
  const done = await translate(page, 'sections.doneCount', { count: 6 });
  await expect(page.locator(ids.result)).toHaveText(done);
  await expect(page.locator(ids.progress)).toBeHidden();
  await held[1]({ active: true, stage: 'verify-packages', overallPercent: 98 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator(ids.result)).toHaveText(done, { timeout: 2000 });
  await expect(page.locator(ids.progress)).toBeHidden();
});
