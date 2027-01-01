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
    // The demo uses the shipped dictionaries, including regional Spanish.
    const { catalogs, LOCALES } = require('../../public/js/i18n');
    const sample = templates.find(x => x.design.layers.length > 12);
    for (const locale of LOCALES) {
      const query = locale === 'es' ? 'es-MX' : locale;
      await page.goto(url + '?template=' + sample.id + '&lang=' + query);
      await view(page);
      await expect(q('html')).toHaveAttribute('lang', locale);
      await expect(q('#demo-language option')).toHaveCount(LOCALES.length);
      await expect(q('#demo-language')).toHaveValue(locale);
      const saveHint = await page.evaluate(() => window.I18n.t('alertDesign.needsSave'));
      assert.equal(saveHint, catalogs[locale]['alertDesign.demoNeedsSave']);
      assert.doesNotMatch(saveHint, /OBS/);
      await expect(q('#ad-name')).toHaveValue(catalogs[locale]['alertDesign.example.name.' + sample.id]);
      const ambiguous = await page.evaluate(() => {
        const collisions = [];
        for (const kit of window.AlertMotifData) {
          const labels = kit.slots.map(slot => window.AlertMotifControls.label(slot, kit));
          if (new Set(labels).size !== labels.length || labels.some(label => label.includes('alertDesign.'))) {
            collisions.push(kit.id);
          }
        }
        return collisions;
      });
      assert.deepEqual(ambiguous, [], locale);
      assert.notEqual(catalogs[locale]['alertDesign.smooth'], catalogs[locale]['alertDesign.edit.inOut']);
      await page.setViewportSize({ width: 1024, height: 720 });
      await page.evaluate(() => document.fonts.ready);
      const clipped = await q('#ad-tabs button').evaluateAll(nodes =>
        nodes.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
      assert.deepEqual(clipped, [], locale);
      await page.setViewportSize({ width: 1366, height: 768 });
    }
    // Local fonts are opt-in. The toolbar must have a label before access is granted.
    await page.goto(url + '?event=custom&blank=1&lang=es');
    await view(page);
    await click('addText');
    await q('.ad-font-picker .font-picker-trigger').first().click();
    await expect(q('.ad-font-picker .font-picker-toolbar button').first()).toHaveText('Ver fuentes locales');
    await page.keyboard.press('Escape');
    await click('motion');
    await expect(q('#ad-prop-enter option[value="leftIn"]')).toHaveText(catalogs.es['alertDesign.leftIn']);
    await expect(q('#ad-prop-exit option[value="leftIn"]')).toHaveText(catalogs.es['alertDesign.leftOut']);
    await click('sample');
    await expect(q('label[for="ad-prop-count"]')).toContainText(catalogs.es['alertDesign.live.count']);
    await page.goto(url + '?template=' + sample.id);
    await view(page);
    await expect(q('#ad-event option')).toHaveCount(D.events.length);
    await expect(q('#ad-preset')).toHaveValue('studio:' + sample.id);
    await expect(q('#ad-library')).toBeHidden();
    await q('#ad-project-controls').click();
    await expect(q('#ad-library')).toBeVisible();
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
    await page.goto(url + '?lang=es&event=' + item.design.event);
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

    // Use only visible controls on a new document. The exported project is
    // opened by the desktop validator, including independent property tracks.
    await q('#ad-new-tab').click();
    await expect(q('.ad-blank-start')).toBeVisible();
    await q('#ad-layout').selectOption('quick');
    await expect(q('#ad-tracks')).toBeHidden();
    await q('.ad-blank-start [data-action=addText]').click();
    await q('#ad-layout').selectOption('professional');
    await expect(q('#ad-tracks')).toBeVisible();
    await q('#ad-time-zoomIn').click();
    await expect(q('#ad-time-fit')).toHaveText('2×');
    await q('#ad-time-marker').click();
    await q('#ad-marker-label').fill('Arrival');
    await q('#ad-marker-label').press('Enter');
    await expect(q('.ad-marker')).toHaveText('Arrival');
    await q('.ad-expand').first().click();
    const scale=q('.ad-subtrack[data-path=groupScale]');
    await scale.locator('button').first().click();
    await expect(q('#ad-track-field')).toHaveValue('groupScale');
    for(const at of [0.5,1]){
      await q('#ad-key-at').fill(String(at));
      await q('#ad-key-at').press('Tab');
      await q('#ad-props [data-action=addFrame]').click();
    }
    const keys=scale.locator('.ad-key');
    await keys.first().click();
    await keys.last().click({modifiers:['Shift']});
    await expect(q('.ad-key-picked')).toHaveCount(2);
    await q('#ad-time-retime').click();
    await q('#ad-key-scale').fill('150');
    await q('.ad-time-menu [data-action="common.confirm"]').click();
    await expect(keys.last()).toHaveAttribute('title',/1\.25 s/);
    await q('#ad-batch').selectOption('folder');
    await q('#ad-layer-new-name').fill('Titles');
    await q('#ad-layer-new-name').press('Enter');
    await expect(q('.ad-folder')).toContainText('Titles');
    await expect(q('#alert-designer dialog[open]')).toHaveCount(0);
    await q('#ad-view').focus();
    await page.keyboard.press('Control+k');
    await expect(q('#ad-command-palette input')).toBeFocused();
    await page.keyboard.press('Escape');
    await q('#ad-creation-open').click();
    await expect(q('#ac-tab-follow')).toBeVisible();
    await page.keyboard.press('Escape');
    await q('#ad-name').fill('Motion tools');
    await click('save');
    await q('#ad-project-controls').click();
    const motionDownload=page.waitForEvent('download');
    await q('#ad-export').click();
    const motionBytes=[];
    for await(const piece of await (await motionDownload).createReadStream())motionBytes.push(piece);
    const motion=desktop.importPackage(Buffer.concat(motionBytes)).item.design;
    assert.equal(motion.markers[0].label,'Arrival');
    assert.equal(motion.layers[0].folder,'Titles');
    assert.deepEqual(motion.layers[0].tracks.groupScale.map(k=>k.at),[.5,1.25]);
    // A blank draft is different from hiding the built-in alert. Cancelling
    // a destructive prompt must keep both the open draft and its live default.
    await page.goto(url + '?lang=en&event=raid&blank=1');
    await view(page);
    if (!(await q('#ad-library').isVisible())) await q('#ad-project-controls').click();
    const layers = q('#ad-layers [data-custom]');
    const prompt = q('#alert-designer > dialog.ad-confirm[open]').last();
    const confirm = () => prompt.locator('[data-action="common.confirm"]').click();
    const cancel = () => prompt.locator('[data-action="common.close"]').click();
    const activeRaid = () => page.evaluate(async () => (await window.AlertDemoStore.request('')).active.raid);
    await expect(preset).toHaveValue('blank');
    await preset.selectOption('r1:0');
    await click('addText');
    await preset.selectOption('hideBase');
    await expect(preset).toHaveValue('custom');
    await expect(layers).toHaveCount(1);
    await q('#ad-name').fill('Stream default');
    await click('apply');
    await expect(q('#ad-export')).toBeEnabled();
    const original = await activeRaid();
    assert.ok(original);
    await click('addText');
    await q('#ad-restore').click();
    await cancel();
    await expect(layers).toHaveCount(2);
    await q('#ad-restore').click();
    await confirm();
    await expect(layers).toHaveCount(1);
    await expect(q('#ad-export')).toBeEnabled();
    await click('addText');
    await preset.selectOption('blank');
    await cancel();
    await expect(preset).toHaveValue('custom');
    await expect(layers).toHaveCount(2);
    await preset.selectOption('blank');
    await confirm();
    await expect(layers).toHaveCount(0);
    await expect(q('#ad-library')).toHaveValue('');
    assert.equal(await activeRaid(), original);
    await q('#ad-unbind').click();
    await expect(prompt).toContainText('Stream default');
    await cancel();
    assert.equal(await activeRaid(), original);
    await q('#ad-unbind').click();
    await confirm();
    await expect(q('#ad-unbind')).toBeHidden();
    assert.equal(await activeRaid(), undefined);
    await q('#ad-library').selectOption(original);
    await q('#ad-delete').click();
    await expect(prompt).toContainText('Stream default');
    await cancel();
    await expect(q('#ad-library')).toHaveValue(original);
    await q('#ad-delete').click();
    await confirm();
    await expect(q('#ad-library option[value="' + original + '"]')).toHaveCount(0);
    // Replacing a clip through the shared library must not overwrite track 1.
    await q('#ad-library').selectOption('blank');
    await click('audio');
    await q('#ad-prop-source').selectOption('sub:0');
    await click('alertDesign.studio.addSound');
    await expect(q('#ad-clip')).toHaveValue('1');
    await click('media');
    const wav = Buffer.alloc(44 + 1600); // 100 ms of silent 8 kHz mono PCM
    wav.write('RIFF');
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    await upload('upload', { name: 'silence.wav', mimeType: 'audio/wav', buffer: wav });
    const useAudio = q('.ad-file [data-action="audio"]');
    await expect(useAudio).toHaveText(catalogs.en['alertDesign.useOnTrack'].replace('{n}', '2'));
    await useAudio.click();
    await expect(q('#ad-prop-source')).toHaveValue('uploaded');
    await q('#ad-clip').selectOption('0');
    await expect(q('#ad-prop-source')).toHaveValue('sub:0');
    await click('code');
    await click('editSource');
    const tracks = JSON.parse(await q('#ad-json').inputValue());
    assert.equal(tracks.sound.asset, '');
    assert.match(tracks.audio[0].asset, /\.wav$/);
    await page.keyboard.press('Escape');

    // Read from a second window. Opening Versions in the editing window
    // would force a flush and mask a missing checkpoint during typing.
    const reader=await context.newPage();
    await reader.goto(url+'?event=follow&blank=1&lang=en');
    await view(reader);
    await page.bringToFront();
    await page.evaluate(async()=>{
      const name=document.getElementById('ad-name');
      for(let i=1;i<=16;i++){
        name.value='Continuous draft '+i;
        name.dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(resolve=>setTimeout(resolve,45));
      }
    });
    await reader.locator('#ad-history').click();
    const recent=reader.locator('.ad-version-list .ad-row').filter({hasText:'Continuous draft '});
    await expect(recent).toHaveCount(1);
    const checkpoint=await recent.locator('strong').textContent();
    assert.ok(Number(checkpoint.split(' ').at(-1))>=5);
    await recent.locator('button').click();
    await expect(reader.locator('#ad-name')).toHaveValue(checkpoint+' (2)');
    await expect(reader.locator('#ad-library')).toHaveValue('');
    await expect(reader.locator('#ad-trial')).toBeDisabled();
    await reader.locator('#ad-tabs [data-action="code"]').click();
    await reader.locator('[data-action="editSource"]').click();
    const restored=JSON.parse(await reader.locator('#ad-json').inputValue());
    const savedDraft=D.normalize(tracks);
    assert.deepEqual(restored.audio,savedDraft.audio);
    assert.deepEqual(restored.layers,savedDraft.layers);
    assert.equal(restored.code.enabled,false);

    await reader.keyboard.press('Escape');
    await reader.locator('#ad-name').fill('Last edit before closing');
    reader.on('dialog',d=>d.accept());
    const closed=reader.waitForEvent('close');
    await reader.close({runBeforeUnload:true});
    await closed;
    const reopened=await context.newPage();
    await reopened.goto(url+'?event=follow&blank=1&lang=en');
    await view(reopened);
    await reopened.locator('#ad-history').click();
    await expect(reopened.locator('.ad-version-name strong').first()).toHaveText('Last edit before closing');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
});
