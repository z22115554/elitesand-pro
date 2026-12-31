'use strict';

// node tools/alert-parity/author-remix.js [destination]
// First Snow is an independent follow alert. Build it once from the controls
// and again through the one-shot ES5 generator, on separate blank canvases.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const Zip = require('adm-zip');
const { chromium, expect } = require('@playwright/test');
const catalog = require('../../public/js/alert-motif-data');
const { controls } = require('./author-ui');
const build = require('../alert-demo/build');

const title = '初雪來信';
const kit = sound => catalog.find(k => k.sound === sound);
const scratch = path.resolve(__dirname, '../../.local/parity-author');

function script() {
  return [
    '// First Snow. Choose Follow and start with a blank canvas.',
    'if (project.event !== "follow" || project.base.visible || project.layers.length) throw "Start with a blank follow alert";',
    'project.duration = 3.4;',
    'project.sound.enabled = true;',
    'project.sound.source = "sub:2";',
    'function parts(pattern, slots) {',
    '  var layer;',
    '  for (var i = 0; i < slots.length; i++) {',
    '    layer = { type: "effect", effect: "paint",',
    '      brush: { kind: "motif", params: { pattern: pattern, slot: slots[i] } } };',
    '    project.layers.push(layer);',
    '  }',
    '  return layer;',
    '}',
    '',
    'var snow = parts("' + kit('d2:10').id + '", ["snow", "flakes"]);',
    'snow.label = "六角初雪";',
    'snow.brush.params.shift = 2.5;',
    'var plane = parts("' + kit('g1:3').id + '", ["vehicle"]);',
    'plane.label = "飛來的紙飛機";',
    'plane.y = 335;',
    'var portrait = parts("' + kit('sub:2').id + '", ["figure"]);',
    'portrait.label = "歌手人像";',
    'portrait.brush.params.ink = "images";',
    'var rim = parts("' + kit('sub:2').id + '", ["figure"]);',
    'rim.label = "冰藍外框";',
    'rim.brush.params.ink = "strokes";',
    'rim.brush.params.tint = true;',
    'rim.brush.params.color = "#9ae6ff";',
    'var title = parts("' + kit('sub:2').id + '", ["bubble", "confetti", "effect", "accent", "plate", "rim", "heading"]);',
    'title.label = "初雪標題";',
    'var lettering = title.brush.params;',
    'lettering.text = "初雪來信";',
    'lettering.family = title.font = "LXGW WenKai TC";',
    'lettering.color = "#135c9d";',
    'lettering.size = 68;',
    'lettering.outline = 2;',
    'lettering.stroke = "#ffffff";',
    'var stamp = parts("' + kit('g1:0').id + '", ["gift"]);',
    'stamp.label = "禮物郵票";',
    'stamp.x = 1063;',
    'stamp.y = 439;',
    'stamp.angle = 12;',
    'stamp.groupScale = 82;',
    'stamp.delay = 1.35;',
    'stamp.enter = "fade";',
    'project.layers.push({',
    '  type: "text", label: "歡迎詞與暱稱", text: "歡迎 {name}", x: 845, y: 754, w: 420, h: 74,',
    '  color: "#265275", accent: "#db4662", stroke: "#ffffff", outline: 2, shadow: 0,',
    '  lock: false, autoFit: true, size: 50, delay: 1.05, enter: "bounce", exit: "fade"',
    '});',
    'project.whole.enter = "fade";',
    'project.whole.exit = "fade";',
    'return project;',
    '',
  ].join('\n');
}

async function compose(page, ui, capture, log) {
  const field = id => page.locator('#ad-' + id);
  const button = id => page.locator('button[data-action="' + id + '"]').click();
  async function fill(id, value) {
    log('fill', id, value);
    await field(id).fill(String(value));
  }
  async function select(id, value) {
    log('select', id, value);
    await field(id).selectOption(value);
  }
  async function reveal(id) {
    const group = page.locator('#ad-props details').filter({ has: field(id) });
    if (!await field(id).isVisible()) await group.locator('summary').first().click();
    await expect(field(id)).toBeVisible();
  }
  const parts = (sound, slots) => ui.motifs(kit(sound), null, slots);

  await ui.timing(3.4, 'sub:2');
  await parts('d2:10', ['snow', 'flakes']);
  await fill('prop-label', '六角初雪');
  await fill('br-shift', 2.5);
  await parts('g1:3', ['vehicle']);
  await fill('prop-label', '飛來的紙飛機');
  await fill('prop-y', 335);
  await parts('sub:2', ['figure']);
  await fill('prop-label', '歌手人像');
  await reveal('br-ink');
  await select('br-ink', 'images');
  await capture('images');
  await parts('sub:2', ['figure']);
  await fill('prop-label', '冰藍外框');
  await reveal('br-ink');
  await select('br-ink', 'strokes');
  await field('br-tint').check();
  await fill('br-color', '#9ae6ff');
  await parts('sub:2', ['bubble', 'confetti', 'effect', 'accent', 'plate', 'rim', 'heading']);
  await fill('prop-label', '初雪標題');
  await fill('br-text', '初雪來信');
  await fill('br-color', '#135c9d');
  await reveal('br-size');
  log('font', 'LXGW WenKai TC');
  await page.locator('#ad-props .font-picker-trigger').click();
  await page.locator('#ad-props .font-picker-toolbar input').fill('LXGW WenKai TC');
  await page.locator('#ad-props .font-picker-list').getByText('LXGW WenKai TC', { exact: true }).click();
  await reveal('br-size');
  await fill('br-size', 68);
  await fill('br-outline', 2);
  await fill('br-stroke', '#ffffff');
  await capture('title');
  await parts('g1:0', ['gift']);
  await fill('prop-label', '禮物郵票');
  await fill('prop-x', 1063);
  await fill('prop-y', 439);
  await fill('prop-angle', 12);
  await fill('prop-groupScale', 82);
  await fill('prop-delay', 1.35);
  await button('motion');
  await select('prop-enter', 'fade');
  await select('insert', 'text');
  await fill('prop-label', '歡迎詞與暱稱');
  await fill('prop-text', '歡迎 {name}');
  await field('check-lock').uncheck();
  await field('check-autoFit').check();
  for (const [key, value] of [
    ['x', 845], ['y', 754], ['w', 420], ['h', 74], ['size', 50], ['delay', 1.05],
    ['color', '#265275'], ['accent', '#db4662'], ['stroke', '#ffffff'], ['outline', 2], ['shadow', 0],
  ]) await fill('prop-' + key, value);
  await button('motion');
  await button('whole');
  await select('prop-enter', 'fade');
  await select('prop-exit', 'fade');
  await button('style');
}

async function author(browser, url, mode, proof, source) {
  const ctx = await browser.newContext({ locale: 'zh-TW', viewport: { width: 1520, height: 960 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  const steps = [], errors = [];
  const log = (...step) => steps.push(step);
  const ui = controls(page, log);
  const file = path.join(proof, 'first-snow-' + mode);
  const capture = suffix => page.screenshot({ path: file + '-' + suffix + '.png' });
  page.on('pageerror', error => errors.push(error.message));
  try {
    await ui.blank(url, 'follow');
    if (mode === 'GUI') await compose(page, ui, capture, log);
    else await ui.generate(source, 14);
    const download = await ui.saveAndDownload(title);
    await download.saveAs(file + '.esalert');
    await page.locator('#ad-layers [data-layer="base"] .ad-layer-label').click();
    await page.locator('#ad-tabs [data-action="sample"]').click();
    for (const time of [.85, 2.8, 1.95]) {
      await page.locator('#ad-seek').fill(String(time));
      await expect(page.frameLocator('#ad-frame').locator('#design-stage')).toBeVisible();
      let last;
      await expect.poll(async () => {
        const shot = await page.locator('#ad-frame').screenshot();
        const stable = last?.equals(shot);
        last = shot;
        return stable;
      }, { intervals: [180, 300, 500] }).toBe(true);
      fs.writeFileSync(file + '-' + time + '.png', last);
    }
    await page.locator('#ad-layers').getByText('歡迎詞與暱稱', { exact: true }).scrollIntoViewIfNeeded();
    if (mode === 'Code') await page.locator('#ad-tabs [data-action="code"]').click();
    await page.screenshot({ path: file + '.png' });
    assert.deepEqual(errors, []);
    return JSON.parse(new Zip(file + '.esalert').readAsText('design.json'));
  } catch (error) {
    await capture('error').catch(() => {});
    console.error(mode, steps.slice(-4), errors);
    throw error;
  } finally {
    fs.writeFileSync(file + '.json', JSON.stringify(steps, null, 2));
    await ctx.close();
  }
}

async function run(dest = path.resolve(__dirname, '../../../alerts-39-all/remix')) {
  fs.mkdirSync(scratch, { recursive: true });
  const proof = fs.mkdtempSync(path.join(scratch, 'remix-'));
  console.log('Evidence', proof);
  const app = express();
  app.use('/editor/', express.static(build().dest));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/editor/';
    browser = await chromium.launch({ headless: true, downloadsPath: proof });
    const source = script();
    const gui = await author(browser, url, 'GUI', proof, source);
    const code = await author(browser, url, 'Code', proof, source);
    assert.deepEqual(gui, code);
    assert.equal(gui.design.base.visible, false);
    assert.equal(gui.design.code.enabled, false);
    assert.equal(gui.design.event, 'follow');
    assert.equal(gui.design.layers.length, 14);
    assert.equal(new Set(gui.design.layers.map(l => l.brush?.params.pattern).filter(Boolean)).size, 4);
    for (const time of [.85, 2.8, 1.95]) {
      const shot = mode => fs.readFileSync(path.join(proof, 'first-snow-' + mode + '-' + time + '.png'));
      assert(shot('GUI').equals(shot('Code')), 'Preview mismatch at ' + time);
    }
    fs.mkdirSync(dest, { recursive: true });
    for (const mode of ['GUI', 'Code']) for (const ext of ['png', 'esalert']) {
      const file = 'first-snow-' + mode + '.' + ext;
      fs.copyFileSync(path.join(proof, file), path.join(dest, file));
    }
    fs.writeFileSync(path.join(dest, 'first-snow.es5.js'), source);
    fs.copyFileSync(path.join(proof, 'first-snow-GUI-1.95.png'), path.join(dest, 'first-snow-preview.png'));
    fs.copyFileSync(path.join(proof, 'first-snow-GUI-0.85.png'), path.join(dest, 'first-snow-intro.png'));
    console.log('Saved', dest);
  } finally {
    await browser?.close();
    server.close();
  }
}

if (require.main === module) run(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
module.exports = run;
