'use strict';

// node tools/alert-parity/author.js --out <comparison folder> --id sub-sub-0,gift-g50-0 --proof
// Only the public motion catalog and case metadata are authoring inputs.
// Each pass starts with an empty browser profile, including retries.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const express = require('express');
const Zip = require('adm-zip');
const { chromium } = require('@playwright/test');
const { controls, generator } = require('./author-ui');

const scratch = path.resolve(__dirname, '../../.local/parity-author');
const modes = ['GUI', 'Code'];
const digest = value => createHash('sha256').update(value).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const csv = strings => new Set((strings || []).flatMap(raw => raw.split(',')).map(v => v.trim()));

function options(args) {
  const string = { type: 'string' }, flag = { type: 'boolean' };
  const { values: o } = parseArgs({ args, options: {
    out: string, cases: string, site: string, id: { ...string, multiple: true }, event: { ...string, multiple: true },
    mode: string, workers: string, shard: string, limit: string, retries: string, timeout: string,
    force: flag, proof: flag, list: flag, help: flag,
  } });
  if (o.help) return o;
  o.out = path.resolve(o.out || path.join(__dirname, '../../../alerts-39-all'));
  o.cases = path.resolve(o.cases || path.join(o.out, 'baseline', 'cases.json'));
  const mode = (o.mode || 'both').toLowerCase();
  o.modes = modes.filter(k => mode === 'both' || mode === k.toLowerCase());
  assert(o.modes.length, 'Use --mode GUI, Code or both');
  for (const [key, def, min, max] of [
    ['workers', 1, 1, 4], ['limit', 10000, 1, 10000], ['retries', 1, 0, 4], ['timeout', 45, 5, 600],
  ]) {
    const value = Number(o[key] ?? def);
    assert(Number.isInteger(value) && value >= min && value <= max, 'Invalid --' + key);
    o[key] = value;
  }
  return o;
}

function selectCases(o) {
  const ids = csv(o.id), events = csv(o.event);
  const scenes = read(o.cases).filter(c => !c.officialId && c.id !== 'raid-r4-0');
  for (const id of ids) assert(scenes.some(c => c.id === id), 'Unknown or separately authored case ' + id);
  for (const event of events) assert(scenes.some(c => c.event === event), 'Unknown event ' + event);
  const selected = scenes.filter(c => (!ids.size || ids.has(c.id)) && (!events.size || events.has(c.event)));
  assert(selected.length && new Set(selected.map(c => c.id)).size === selected.length, 'No cases or duplicate ids');
  for (const c of selected) {
    assert(/^[a-z0-9-]+$/.test(c.id) && c.id === [c.event, c.tier, c.variant].join('-'), 'Invalid case id');
    assert(Number.isFinite(c.duration) && c.duration > 0 && typeof c.name === 'string', c.id);
  }
  assert(/^[1-9]\d*\/[1-9]\d*$/.test(o.shard || '1/1'), 'Use --shard 1/3, 2/3 or 3/3');
  const [part, total] = (o.shard || '1/1').split('/').map(Number);
  assert(part <= total && total <= selected.length, 'Invalid shard');
  return selected.filter((_, i) => i % total === part - 1).slice(0, o.limit);
}

function storyboard(scenes) {
  const catalog = require('../../public/js/alert-motif-data');
  const bySound = new Map(catalog.map(kit => [kit.sound, kit]));
  assert.equal(bySound.size, catalog.length, 'Ambiguous sound in the motion catalog');
  return scenes.map(({ id, event, name, tier, variant, duration }) => {
    const kit = bySound.get(tier + ':' + variant);
    assert(kit && kit.id && Array.isArray(kit.slots) && kit.slots.length, 'Missing motion parts for ' + id);
    assert.equal(kit.duration, duration, 'Check duration for ' + id);
    assert.equal(new Set(kit.slots).size, kit.slots.length, 'Duplicate motion part for ' + id);
    return { id, event, name, duration, kit: { id: kit.id, slots: kit.slots, sound: kit.sound } };
  });
}

// Inspect the *download*, after the editor has saved it. No editor state or
// project JSON is read during authoring or passed between the two routes.
function verify(file, plan) {
  const zip = new Zip(file);
  assert.deepEqual(zip.getEntries().map(e => e.entryName), ['design.json']);
  const { version, name, design } = JSON.parse(zip.readAsText('design.json'));
  assert.equal(version, 1);
  assert.equal(name, plan.name);
  assert.equal(design.event, plan.event);
  assert.equal(design.duration, plan.duration);
  assert.equal(design.base.visible, false);
  assert.equal(design.sound.enabled, true);
  assert.equal(design.sound.source, plan.kit.sound);
  assert(!design.sound.asset);
  assert(!design.code.enabled && !design.code.js && !design.code.draw);
  const parts = design.layers.map(layer => {
    assert.equal(layer.type, 'effect');
    assert.equal(layer.effect, 'paint');
    assert.equal(layer.brush.kind, 'motif');
    assert.equal(layer.brush.params.pattern, plan.kit.id);
    return layer.brush.params.slot;
  });
  assert.deepEqual(parts, plan.kit.slots);
}

function jobs(plans, o) {
  const tasks = [];
  const receipts = path.join(scratch, 'receipts', digest(o.out).slice(0, 16));
  fs.mkdirSync(receipts, { recursive: true });
  for (const mode of o.modes) fs.mkdirSync(path.join(o.out, mode), { recursive: true });
  if (o.modes.includes('Code')) fs.mkdirSync(path.join(o.out, 'ES5'), { recursive: true });
  for (const plan of plans) for (const mode of o.modes) {
    const key = mode + '-' + plan.id;
    const dest = path.join(o.out, mode, plan.id + '.esalert');
    const script = mode === 'Code' ? path.join(o.out, 'ES5', plan.id + '.js') : null;
    const source = script ? generator(plan) : '';
    const receipt = path.join(receipts, key + '.json');
    const spec = digest(JSON.stringify([plan, mode, source]));
    if (!o.force && (fs.existsSync(dest) || script && fs.existsSync(script))) {
      const previous = fs.existsSync(receipt) && read(receipt);
      assert(previous.spec === spec && fs.existsSync(dest) && previous.sha256 === digest(fs.readFileSync(dest))
        && (!script || fs.existsSync(script) && fs.readFileSync(script, 'utf8') === source),
      key + ' differs from the last successful export. Check the files before rerunning with --force.');
      continue;
    }
    tasks.push({ plan, mode, key, dest, script, source, receipt, spec });
  }
  return tasks;
}

async function author(browser, url, task, folder, attempt, o) {
  const { plan, mode, key, dest, script, source, receipt, spec } = task;
  const base = path.join(folder, key + '-' + attempt);
  const started = Date.now(), steps = [], problems = [];
  const elapsed = () => Date.now() - started;
  const log = (...action) => steps.push([elapsed(), ...action]);
  const ctx = await browser.newContext({ locale: 'zh-TW', viewport: { width: 1500, height: 950 } });
  let page;
  const capture = suffix => page.screenshot({ path: base + '-' + suffix + '.png', timeout: 4000 });
  const timeout = setTimeout(() => ctx.close({ reason: 'Case timeout' }).catch(() => {}), o.timeout * 1000);
  try {
    page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => problems.push(error.message));
    page.on('response', r => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); });
    page.on('request', r => {
      if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) problems.push(r.url());
    });
    const ui = controls(page, log);
    await ui.blank(url, plan.event);
    if (o.proof) await capture('blank');
    if (mode === 'GUI') {
      await ui.timing(plan.duration, plan.kit.sound);
      await ui.motifs(plan.kit, o.proof && capture);
    } else {
      await ui.generate(source, plan.kit.slots.length);
    }
    const download = await ui.saveAndDownload(plan.name);
    if (o.proof) await capture('saved');
    const file = await download.path();
    verify(file, plan);
    assert.deepEqual(problems, []);
    const sha256 = digest(fs.readFileSync(file));
    fs.copyFileSync(file, dest, o.force ? 0 : fs.constants.COPYFILE_EXCL);
    if (script) fs.writeFileSync(script, source, { flag: o.force ? 'w' : 'wx' });
    write(receipt, { spec, sha256, ms: elapsed(), attempt, parts: plan.kit.slots.length, log: base + '.json' });
    return elapsed();
  } catch (error) {
    log('failure', error.message);
    if (page) await capture('error').catch(() => {});
    throw error;
  } finally {
    clearTimeout(timeout);
    write(base + '.json', { id: plan.id, mode, steps, problems });
    await ctx.close();
  }
}

async function run(args) {
  const o = options(args);
  if (o.help) {
    console.log('node tools/alert-parity/author.js --out DIR [--cases FILE] [--site BUILT_DEMO_DIRECTORY]',
      '\n  [--mode both|GUI|Code] [--event gift,follow] [--id sub-sub-0] [--list] [--limit 2]',
      '\n  [--shard 1/2] [--workers 1] [--retries 1] [--timeout 45] [--proof] [--force]');
    return;
  }
  const cases = selectCases(o);
  if (o.list) return console.log(cases.map(c => c.id).join('\n'));
  const tasks = jobs(storyboard(cases), o);
  console.log(tasks.length, 'passes to author,', cases.length * o.modes.length - tasks.length, 'already verified');
  if (!tasks.length) return;
  const folder = fs.mkdtempSync(path.join(scratch, 'run-'));
  const site = o.site ? path.resolve(o.site) : require('../alert-demo/build')().dest;
  assert(fs.existsSync(path.join(site, 'js', 'demo.js')), 'Expected a built static editor');
  const app = express();
  app.use('/editor/', express.static(site));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/editor/';
  let browser, next = 0, completed = 0;
  const failed = [];
  const started = Date.now();
  console.log('Evidence', folder);
  try {
    browser = await chromium.launch({ headless: true, downloadsPath: folder });
    async function worker() {
      while (next < tasks.length && failed.length < 3) {
        const task = tasks[next++];
        for (let attempt = 1; attempt <= o.retries + 1; attempt++) {
          try {
            const ms = await author(browser, url, task, folder, attempt, o);
            console.log(++completed + '/' + tasks.length, task.key, task.plan.kit.slots.length, 'parts', ms, 'ms');
            break;
          } catch (error) {
            console.error(task.key, 'attempt', attempt, error.message);
            if (attempt > o.retries) failed.push(task.key);
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(tasks.length, o.workers) }, worker));
    const report = { completed, failed, remaining: tasks.slice(next).map(task => task.key), ms: Date.now() - started };
    write(path.join(folder, 'result.json'), report);
    console.log(report);
    if (failed.length) throw new Error('Review failed authoring passes before resuming');
  } finally {
    await browser?.close();
    server.close();
  }
}

if (require.main === module) run(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { run, selectCases, storyboard, verify };
