'use strict';

// node tools/alert-parity/studio-run.cjs [all|starlight|post|ocean|fleet-panels] [both|GUI|Code] [output]
// Each pass starts in a fresh browser profile. The authoring drivers use only
// the controls on the page. No reference project is opened or imported.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const Zip = require('adm-zip');
const { chromium, expect } = require('@playwright/test');
const build = require('../alert-demo/build');
const studio = require('./studio-ui.cjs');

const scenes = {
  starlight: { event: 'follow', seconds: 4.6, layers: 15, sample: 2.24, name: '星光票券' },
  post: { event: 'follow', seconds: 6.4, layers: 20, sample: 2.7, name: '午夜郵局' },
  ocean: { event: 'raid', seconds: 9.6, layers: 50, sample: 6.37, name: '遠洋號 II' },
  'fleet-panels': { event: 'raid', seconds: 9.6, layers: 79, sample: 6.5, name: '大艦隊' },
};

async function make(browser, url, id, mode, output, proof) {
  const scene = scenes[id], base = mode + '-' + id;
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 980 }, locale: 'zh-TW' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('request', req => {
    if (!req.url().startsWith(url) && !/^(blob|data):/.test(req.url())) problems.push(req.url());
  });
  page.on('response', r => { if (r.status() >= 400) problems.push(r.url()); });
  page.setDefaultTimeout(7000);
  const ui = studio(page, scene, mode);
  const trace = path.join(proof, base + '.json');
  try {
    await page.goto(url + '?event=' + scene.event);
    await expect(page.locator('#ad-event')).toHaveValue(scene.event);
    await ui.blank();
    await page.screenshot({ path: path.join(proof, base + '-blank.png') });
    if (mode === 'GUI') {
      await require('./studio-' + id + '.cjs')(ui);
      assert.equal(ui.total(), scene.layers);
    } else {
      await ui.generate(fs.readFileSync(path.join(__dirname, 'studio-' + id + '.es5.js'), 'utf8'));
    }
    await ui.preview(scene.sample);
    await page.screenshot({ path: path.join(proof, base + '-editor.png') });
    const download = await ui.exportFile(scene.name + ' · ' + mode);
    const temp = await download.path();
    const archive = new Zip(temp);
    const { design } = JSON.parse(archive.readAsText('design.json'));
    assert.equal(design.event, scene.event);
    assert.equal(design.layers.length, scene.layers);
    assert.equal(design.duration, scene.seconds);
    assert.equal(design.base.visible, false);
    assert.equal(design.code.enabled, false);
    assert.deepEqual(problems, []);
    const folder = path.join(output, mode);
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, 'official-' + id + '.esalert');
    await download.saveAs(file);
    if(mode==='Code'){
      const dest=path.join(output,'ES5');
      fs.mkdirSync(dest,{recursive:true});
      const script=path.join(__dirname,'studio-'+id+'.es5.js');
      fs.copyFileSync(script,path.join(dest,'official-'+id+'.js'));
      if(id==='fleet-panels')fs.copyFileSync(script,path.join(dest,'raid-r4-0.js'));
    }
    // Compare the independently assembled fleet with both the editable
    // example and its original stage performance, using the same download.
    if (id === 'fleet-panels') await download.saveAs(path.join(folder, 'raid-r4-0.esalert'));
    console.log('Exported', file, ui.operations.length, 'operations');
  } catch (e) {
    await page.screenshot({ path: path.join(proof, base + '-error.png') }).catch(() => {});
    console.error(base, ui.operations.slice(-6), problems, await page.locator('#ad-props').innerText({ timeout: 900 }).catch(() => ''));
    throw e;
  } finally {
    fs.writeFileSync(trace, JSON.stringify(ui.operations, null, 2));
    await ctx.close();
  }
}

async function run(id = 'all', mode = 'both', folder) {
  const ids = id === 'all' ? Object.keys(scenes) : [id];
  assert(ids.every(k => Object.hasOwn(scenes, k)), 'unknown scene');
  assert(['GUI', 'Code', 'both'].includes(mode), 'mode must be both, GUI or Code');
  const proof = path.resolve(__dirname, '../../.local/parity-studio');
  const output = folder ? path.resolve(folder) : path.join(proof, 'exports');
  fs.mkdirSync(proof, { recursive: true });
  const app = express();
  app.use('/studio/', express.static(build().dest));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/studio/';
    browser = await chromium.launch({ headless: true });
    for (const name of ids) {
      for (const pass of mode === 'both' ? ['GUI', 'Code'] : [mode]) {
        await make(browser, url, name, pass, output, proof);
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
}
if (require.main === module) run(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
module.exports = run;
