'use strict';

// Run on a nested loopback URL. A root-relative dependency or a desktop call
// is an error even when the browser is able to recover with a fallback.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { join } = require('node:path');
const express = require('express');
const { chromium, expect } = require('@playwright/test');
const build = require('./build');

test('standalone editor, stage, local uploads, code and desktop round trip', async t => {
  const { dest } = build();
  const isolated = require('../../tests/helpers/isolated-data').createIsolatedDirs();
  t.after(isolated.cleanup);
  Object.assign(process.env, isolated.env);
  const desktop = require('../../server/services/alert-designs').createStore(isolated.env.ELITESAND_DATA_DIR);
  const templates = require('../../public/alert-show/official.json');
  const D = require('../../public/js/alert-design');
  const app = express();
  app.use('/demo/editor/', express.static(dest));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/demo/editor/';
  const errors = [];
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chromium' });
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    context.on('page', page => {
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    });
    context.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    context.on('request', req => {
      if (req.url().startsWith(url) && req.method() === 'GET') return;
      if (!/^(blob|data):/.test(req.url())) errors.push(req.url());
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const q = css => page.locator(css);
    const click = key => q('#alert-designer [data-action="' + key + '"]').first().click();
    const view = host => host.waitForFunction(() =>
      document.querySelector('iframe')?.contentDocument?.querySelector('#design-stage')?.style.visibility === 'visible');
    async function upload(key, file) {
      const request = page.waitForEvent('filechooser');
      await click(key);
      await (await request).setFiles(file);
    }
    const sample = templates.find(x => x.design.layers.length > 12);
    await page.goto(url + '?template=' + sample.id);
    await view(page);
    await expect(q('#ad-event option')).toHaveCount(D.events.length);
    await expect(q('#ad-preset')).toHaveValue('studio:' + sample.id);
    await q('#ad-library').selectOption('blank');
    await click('code');
    await click('editSource');
    await q('.ad-generator summary').click();
    await q('#ad-generator').fill('project.duration = 5.5; return project;');
    await click('alertDesign.studio.run');
    await expect.poll(async () => JSON.parse(await q('#ad-json').inputValue()).duration).toBe(5.5);
    await click('useSource');
    await click('style');
    await upload('addImage', join(dest, 'alert-show/assets/rocket.webp'));
    await expect(q('#ad-layers [data-custom]')).toHaveCount(1);
    await q('#ad-name').fill('Web test');
    await click('apply');
    await expect(q('#ad-export')).toBeEnabled();
    const download = page.waitForEvent('download');
    await q('#ad-export').click();
    const bytes = [];
    for await (const piece of await (await download).createReadStream()) bytes.push(piece);
    const { item } = desktop.importPackage(Buffer.concat(bytes));
    assert.equal(item.design.duration, 5.5);
    assert.equal(item.design.layers.length, 1);
    assert.ok(item.design.layers[0].asset);
    const popup = page.waitForEvent('popup');
    await q('#ad-trial').click();
    const player = await popup;
    await view(player);
    await player.close();
    await page.goto(url + '?lang=en&event=' + item.design.event);
    await expect(q('#ad-name')).toHaveValue('Web test');
    await view(page);
    await upload('import', { name: 'test.esalert', mimeType: 'application/zip', buffer: await desktop.exportPackage(item.id) });
    await expect(q('#ad-library option')).toHaveCount(4);
    // Exercise the editor through the same controls exposed in the desktop panel.
    await page.goto(url + '?lang=en&event=gift');
    await view(page);
    await q('#ad-library').selectOption('blank');
    await q('#ad-insert').selectOption('motifs');
    const palette = D.choices('gift')[0];
    await q('#ad-motif-search').fill(palette.tier + ':' + palette.index);
    const thumbnails = q('.ad-motif-option canvas');
    await expect.poll(() => thumbnails.evaluateAll(list => list.some(canvas =>
      canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i) => i%4===3 && v>16)
    )), { timeout: 20000 }).toBe(true);
    const choices = q('.ad-motif-option input[type=checkbox]');
    await choices.first().hover();
    await choices.first().check();
    await q('#ad-motif-add').click();
    await click('motion');
    await q('#ad-fx-preset').selectOption('slideThrough');
    await q('#ad-prop-curve').selectOption('bezier');
    await q('#ad-curve-presets').selectOption('spring');
    await q('#ad-curve-velocity').click();
    await expect(q('#ad-curve')).toBeVisible();
    await click('addText');
    await q('#ad-prop-text').fill('Skyline');
    await q('#ad-prop-text').blur();
    await q('#ad-author').click();
    await q('#ad-author-type').selectOption('text');
    await q('#ad-author-newField').click();
    await q('#ad-author-label').fill('Headline');
    await q('.ad-author input[type=checkbox]').first().check();
    await q('#ad-author-done').click();
    await q('#ad-author').click();
    await q('.ad-author-value input[type=text]').fill('Hello {name}');
    await q('#ad-author-done').click();
    await q('#ad-surface').focus();
    await page.keyboard.press('Control+a');
    await expect(q('.ad-layer.chosen')).toHaveCount(2);
    await q('#ad-many-scale').fill('125');
    await q('#ad-many-scale').blur();
    await q('#ad-name').fill('Studio test');
    await click('save');
    await expect(q('#ad-export')).toBeEnabled();
    const studioDownload = page.waitForEvent('download');
    await q('#ad-export').click();
    const parts = [];
    for await (const piece of await (await studioDownload).createReadStream()) parts.push(piece);
    const studio = desktop.importPackage(Buffer.concat(parts)).item.design;
    assert.equal(studio.layers.at(-1).text, 'Hello {name}');
    assert.equal(studio.author.fields[0].label, 'Headline');
    assert.deepEqual(studio.layers.map(l => l.groupScale), [125,125]);
    await q('#ad-rules').click();
    const rule = name => q('[data-rule-action="' + name + '"]');
    const field = name => q('[data-rule-field="' + name + '"]');
    await rule('add').click();
    await field('min').fill('50');
    await field('value').fill('49');
    await rule('trial').click();
    const output = q('#alert-designer dialog[open] output');
    await expect(output).not.toHaveText(/^1\./);
    await field('value').fill('50');
    await rule('trial').click();
    await expect(output).toHaveText(/^1\. /);
    await rule('alertDesign.save').click();
    await expect(q('#ad-rules-title')).toHaveCount(0);
    await page.reload();
    await view(page);
    await q('#ad-rules').click();
    await expect(field('min')).toHaveValue('50');
    // Convert through the real controls, save on the web, then reload the
    // archive with the desktop validator. No live assignment is created.
    await page.goto(url+'?event=raid');
    await view(page);
    const preset=q('#ad-preset');
    for (const rank of [1,2,3,4]) {
      await preset.selectOption('layers:r'+rank+':0');
      await view(page);
      await expect(q('#ad-layers [data-custom]').first()).toBeAttached();
    }
    await preset.selectOption('r1:0');
    await q('#ad-layers [data-layer="plate"] .ad-layer-label').click();
    await q('#ad-surface-panel > summary').click();
    await q('#ad-surface-shape').selectOption('circle');
    await q('#ad-surface-diameter').fill('132');
    await q('#ad-surface-diameter').blur();
    await q('#ad-convert').click();
    await q('#ad-convert-event').selectOption('follow');
    await q('#ad-convert-viewers-value').fill('0');
    await q('.ad-convert details:not([hidden]) summary').first().click();
    await expect(q('.ad-convert')).not.toContainText('alertDesign.');
    await q('#ad-convert-copy-unit').fill('new friends');
    await q('#ad-convert-apply').click();
    await expect(q('#ad-event')).toHaveValue('follow');
    await expect(q('#ad-library')).toHaveValue('');
    await expect(q('#ad-export')).toBeDisabled();
    await click('save');
    const convertedDownload=page.waitForEvent('download');
    await q('#ad-export').click();
    const convertedBytes=[];
    for await(const piece of await (await convertedDownload).createReadStream())convertedBytes.push(piece);
    const converted=desktop.importPackage(Buffer.concat(convertedBytes)).item.design;
    assert.equal(converted.event,'follow');
    assert.equal(converted.visualEvent,'raid');
    assert.equal(converted.pieces.plate.surface.diameter,132);
    assert.equal(converted.eventMap.viewers.value,'0');
    assert.equal(converted.eventCopy.byline,'{name}');
    assert.equal(converted.eventCopy.unit,'new friends');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
});
