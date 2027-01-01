'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const express = require('express');
const { chromium } = require('playwright');
const D = require('../public/js/alert-design');

const ids = ['a', 'b', 'c', 'd'].map(ch => ch.repeat(36));

function scene(mode, legacy = false) {
  const event = 'poll';
  const { tier, index } = D.choices(event)[0];
  const line = (text, y) => ({
    type: 'text', text, x: 630, y, w: 1000, h: 100, size: 56, outline: 0, shadow: 0,
    frames: [{ at: 0, curve: 'linear' }, { at: 1, dx: 400 }],
  });
  return D.normalize({
    version: 1, event, tier, variant: index, base: { visible: legacy }, duration: 1.8,
    livePlayback: { mode, from: 0, to: legacy ? .95 : .25 },
    layers: [
      line('score {current}', 230), line('left {remaining}', 350),
      { ...line('bonus', 470), gate: { rules: [{ field: 'current', op: 'gte', value: 20 }] } },
    ],
    code: { enabled: !legacy, html: '<b>{title} {total}</b><i>{progress}</i>' },
  });
}

test('persistent OBS boards share a transparent stage, update in place and isolate native artwork', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 45000,
}, async t => {
  const app = express(), hits = [], engines=[];
  app.get('/alert-show/engine.js',(req,res,next)=>{engines.push(req.path);next();});
  const designs = [scene('hold'), scene('loop'), scene('hold', true)];
  let wake, began;
  const waiting = new Promise(resolve => { began = resolve; });
  const stalled = new Promise(resolve => { wake = resolve; });
  app.get('/', (_, res) => res.type('html').send(
    '<!doctype html><body style="margin:0;background:#386197"><main></main><script src="/js/audience-canvas.js"></script>'));
  app.get('/alert-show/scenes/:token', async (req, res) => {
    const id = ids.indexOf(req.params.token);
    hits.push(id);
    if (id === 3) { began(); await stalled; }
    if (id === -1) res.sendStatus(404);
    else res.json(designs[id] || designs[0]);
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { index: false }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { wake(); server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  page.setDefaultTimeout(10000);
  await page.goto(origin);
  await page.evaluate(ids => {
    const host = document.querySelector('main');
    const warnings = [], messages = [];
    const canvas = AudienceCanvas.create({ container: host, part: 'activities', warning: value => warnings.push(value) });
    function row(id, index, count, kind = 'activities') {
      return {
        id, kind, token: ids[index], startedAt: 0, expiresAt: 0,
        placement: { x: 960, y: 540, scale: 100, opacity: 100, z: 1 },
        payload: { eventType: 'poll', name: 'Mika', n: count,
          live: { phase: 'progress', current: count, total: count, target: 0, title: 'Votes' } },
      };
    }
    const stage = () => host.querySelector('.audience-canvas');
    const board = (id = 'a') => stage()?.contentDocument.querySelector('[data-board="' + id + '"]');
    const line = (where, prefix) => [...where?.querySelectorAll('canvas') || []].find(c => c.textContent.startsWith(prefix));
    const text = () => board()?.querySelector('iframe')?.contentDocument.querySelector('b')?.firstChild;
    const progress = () => Number(board().querySelector('iframe').contentDocument.querySelector('i').textContent);
    const seconds = id => Number(line(board(id), 'left').textContent.split(' ')[1]);
    const x = (sprite = line(board(), 'score')) => sprite && +new DOMMatrix(sprite.parentNode.style.transform).m41.toFixed(2);
    const read = () => ({
      score: line(board(), 'score')?.textContent, custom: text()?.data, x: x(),
      gate: line(board(), 'bonus')?.parentNode.style.visibility,
      synced: line(board(), 'left') != null && x() === x(line(board(), 'left')),
    });
    const send = rows => canvas.update({ serverNow: 1700000000000, rows });
    window.probe = { canvas, warnings, messages, stage, row, board, line, text, seconds, progress, x, read, send };
    return send([row('a', 0, 5), row('b', 0, 7), row('ignored', 3, 9, 'goals')]);
  }, ids);
  // Await actual paint. A held frame sits 1 ms before the selected end.
  await page.waitForFunction(() => probe.text() && probe.line(probe.board('b'), 'score') &&
    Math.abs(probe.x() - 229.6) < .01);
  const first = await page.evaluate(() => {
    const { stage, board, line, text, messages } = probe;
    probe.initial = { stage: stage(), board: board(), score: line(board(), 'score'), node: text(), bitmap: line(board(), 'score').toDataURL() };
    const child = stage().contentWindow;
    child.addEventListener('message', e => {
      if (e.data?.type === 'boards') messages.push(e.data.rows.map(r => !!r.design));
    });
    const timeAt = child.AlertLive.timeAt;
    return {
      partition: [...child.document.querySelectorAll('[data-board]')].map(el => el.dataset.board),
      second: line(board('b'), 'score').textContent, mode: new URL(child.location.href).searchParams.get('boards'),
      sample: probe.read(),
      times: ['hold','loop','pingpong'].map(mode => +timeAt(1.75, 2, { mode, from: .2, to: .7 }).toFixed(3)),
    };
  });
  assert.deepEqual(hits, [0]);
  assert.deepEqual(first, {
    partition: ['a', 'b'], second: 'score 7', mode: '1', times: [.699, .25, .65],
    sample: { score: 'score 5', custom: 'Votes 5', x: 229.6, gate: 'hidden', synced: true },
  });
  // Verify the iframe is genuinely transparent over the parent, including the
  // browser's composited document background, not just CSS declarations.
  const shot = await page.screenshot({ clip: { x: 780, y: 430, width: 2, height: 2 } });
  assert.deepEqual(await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }, [...shot]), [56, 97, 151, 255]);

  await page.evaluate(() => {
    const rows = [probe.row('a', 0, 21), probe.row('b', 0, 8)];
    for (const row of rows) Object.assign(row, { startedAt: 1699999995000, expiresAt: 1700000006400 });
    return probe.send(rows);
  });
  await page.waitForFunction(() => probe.text()?.data === 'Votes 21' && probe.read().gate === 'visible' &&
    probe.seconds() > 0 && probe.seconds() === probe.seconds('b'));
  const next = await page.evaluate(() => {
    const { initial, stage, board, line, read, text } = probe;
    return {
      ...read(), retained: stage() === initial.stage && board() === initial.board &&
        line(board(), 'score') === initial.score && text() === initial.node,
      changed: initial.score.toDataURL() !== initial.bitmap,
      seconds: probe.seconds(), progress: probe.progress(),
    };
  });
  assert.ok(next.seconds > 0 && next.seconds <= 7);
  assert.ok(next.progress > 0 && next.progress < 100);
  assert.deepEqual(next, {
    score: 'score 21', custom: 'Votes 21', x: 229.6, gate: 'visible', synced: true,
    retained: true, changed: true, seconds: next.seconds, progress: next.progress,
  });
  await page.waitForFunction(before => probe.seconds() < before.seconds && probe.seconds() === probe.seconds('b') &&
    probe.progress() > before.progress, next);

  await page.evaluate(() => {
    const row = probe.row('a', 0, 3);
    row.payload.live.remaining = 4;
    return probe.send([row]);
  });
  await page.waitForFunction(() => !probe.board('b') && probe.text()?.data === 'Votes 3' && probe.read().gate === 'hidden');
  assert.deepEqual(await page.evaluate(() => [probe.messages, probe.x(), probe.initial.node === probe.text()]),
    [[[false, false], [false]], 229.6, true]);
  assert.deepEqual(hits, [0]);

  // A supplied remaining value without an expiry is display data. It must
  // not force re-typesetting on every animation frame of an idle, held board.
  assert.equal(await page.evaluate(async () => {
    let changes = 0;
    const observer = new MutationObserver(records => { changes += records.length; });
    observer.observe(probe.line(probe.board(), 'left'), { childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 10; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    observer.disconnect();
    return changes;
  }), 0);

  // Replacing the token disposes just the old project. Observe one real wrap.
  await page.evaluate(() => probe.send([probe.row('a', 1, 26)]));
  await page.waitForFunction(() => probe.text()?.data === 'Votes 26' && probe.x() > 190, null, { polling: 'raf' });
  await page.waitForFunction(() => probe.x() < 180, null, { polling: 'raf' });
  assert.deepEqual(await page.evaluate(() => [
    probe.initial.stage === probe.stage(), !probe.initial.board.isConnected, probe.messages.at(-1),
  ]), [true, true, [true]]);

  // Text, uploaded illustrations, and advanced text scenes are independent
  // of the classic animation runtime and its eager asset downloads.
  assert.deepEqual(engines,[]);
  // Native art has its own engine globals in a muted child frame.
  await page.evaluate(() => {
    probe.child = () => probe.board()?.querySelector('iframe')?.contentDocument;
    return probe.send([probe.row('a', 2, 18)]);
  });
  await page.waitForFunction(() => {
    const doc = probe.child(), art = doc?.getElementById('c');
    if (!art || probe.line(doc, 'score')?.textContent !== 'score 18') return false;
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(art, 0, 0, 64, 36);
    return ctx.getImageData(0, 0, 64, 36).data.some((byte, i) => i % 4 === 3 && byte);
  });
  await page.evaluate(() => {
    probe.art = probe.child().getElementById('c');
    return probe.send([probe.row('a', 2, 22)]);
  });
  await page.waitForFunction(() => probe.line(probe.child(), 'score')?.textContent === 'score 22');
  assert.deepEqual(await page.evaluate(() => [probe.child().getElementById('c') === probe.art,
    probe.line(probe.child(), 'bonus').parentElement.style.visibility, probe.warnings]), [true, 'visible', []]);
  assert.deepEqual(hits, [0, 1, 2]);

  assert.equal(engines.length,1);
  // Classic effects in an authored composition share a single late load.
  // No duplicate startup if the next progress update arrives in flight.
  const cloud=scene('loop');
  cloud.layers.push(D.layer({type:'effect',effect:'clouds',w:600,h:200},cloud.duration));
  await page.evaluate(async design=>{
    const row=(id,total)=>({...probe.row(id,0,total),token:'cloud',design});
    await probe.send([row('a',7),row('b',8)]);
    await probe.send([row('a',9),row('b',10)]);
  },cloud);
  await page.waitForFunction(()=>probe.read().score==='score 9' &&
    probe.line(probe.board('b'),'score')?.textContent==='score 10');
  assert.equal(engines.length,2);
  assert.deepEqual(await page.evaluate(()=>[probe.warnings,probe.stage().contentDocument.getElementById('c').style.display]),[[],'none']);

  // Empty views and late scene responses must never bring a stopped board back.
  assert.equal(await page.evaluate(async () => {
    await probe.send([]);
    return !probe.stage();
  }), true);
  await page.evaluate(() => { probe.inFlight = probe.send([probe.row('a', 3, 42)]); });
  await waiting;
  await page.evaluate(() => probe.canvas.reset());
  wake();
  await page.evaluate(() => probe.inFlight);
  assert.equal(await page.evaluate(() => !probe.stage()), true);
  assert.deepEqual(errors, []);
});
