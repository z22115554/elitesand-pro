'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
const start = src.indexOf('  function ensureDownload(item)');
const end = src.indexOf('  // ═', start);
assert.ok(start >= 0 && end > start);
const flush = () => new Promise(setImmediate);

function fixture() {
  const jobs = new Map(), requests = [], sent = [];
  let renders = 0;
  const refreshes = [];
  const window = { AppShared: { queueYouTubeImport(url, options) {
    return new Promise((resolve, reject) => requests.push({ options, resolve, reject }));
  } } };
  const panel = { jobs, window, AbortController, mode: 'player',
    renderStatuses(key) { renders++; if (key) refreshes.push(key); },
    send: (event, payload) => sent.push({ event, payload }), t: key => key };
  vm.runInNewContext(src.slice(start, end), panel);
  const item = { key: 'yt:00000000001', title: '第一首', url: 'https://www.youtube.com/watch?v=00000000001' };
  return {
    requests, jobs, sent, item, refreshes, panel, renders: () => renders,
    download: () => panel.ensureDownload(item),
    leave: () => panel.cancelJobs(new Set()),
  };
}

for (const outcome of ['resolve', 'reject']) {
  test('same song after a rapid switch keeps its new job when the old request ' + outcome + 's', async () => {
    const f = fixture();
    f.download();
    const old = f.requests[0];
    f.leave();
    assert.equal(old.options.signal.aborted, true);
    f.download();
    const current = f.requests[1];
    const renders = f.renders();
    old.options.onUpdate({ status: 'active', percent: 20 });
    old[outcome](new Error('不該回報給新下載'));
    await flush();
    f.download();
    assert.equal(f.requests.length, 2, '舊操作不能解除新操作的去重');
    assert.equal(f.renders(), renders, '舊進度不能重繪');
    assert.equal(f.jobs.get(f.item.key).controller.signal, current.options.signal);
    assert.deepEqual(f.sent, []);
    current.options.onUpdate({ status: 'active', percent: 55.2 });
    assert.equal(f.jobs.get(f.item.key).percent, 55);
    current.resolve();
    await flush();
    assert.equal(f.jobs.has(f.item.key), false);
  });
}

test('failure of the current job still releases protection and reports once', async () => {
  const f = fixture();
  f.download();
  f.requests[0].reject(new Error('目前下載失敗'));
  await flush();
  assert.equal(f.jobs.size, 0);
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].event, 'player:failed');
  assert.equal(f.sent[0].payload.reason, '目前下載失敗');
  f.download();
  f.requests[1].reject(Object.assign(new Error('伺服器已處理'), { playerServerHandled: true }));
  await flush();
  assert.equal(f.sent.length, 1);
});

test('retired prefetch clears only its own progress after confirmed cancellation', async () => {
  const f = fixture();
  f.download();
  const old = f.requests[0];
  old.options.onUpdate({ status: 'active', percent: 42 });
  f.leave();
  assert.deepEqual(f.refreshes, [], 'asking to cancel is not confirmation');
  old.reject(Object.assign(new Error('cancelled'), { code: 'IMPORT_CANCELLED' }));
  await flush();
  assert.deepEqual(f.refreshes, [f.item.key]);
  assert.deepEqual(f.sent, []);
});

test('a late cancellation does not disturb a retry, hidden player or unconfirmed transfer', async () => {
  for (const scenario of ['retry', 'live', 'failed']) {
    const f = fixture();
    f.download();
    const old = f.requests[0];
    f.leave();
    if (scenario === 'retry') f.download();
    if (scenario === 'live') f.panel.mode = 'live';
    const count = f.renders();
    old.reject(Object.assign(new Error(scenario), {
      code: scenario === 'failed' ? 'IMPORT_FAILED' : 'IMPORT_CANCELLED',
    }));
    await flush();
    assert.equal(f.renders(), count, scenario);
    assert.deepEqual(f.sent, []);
  }
});

test('retired requests for one song wait for both original outcomes in either order', async () => {
  for (const first of [0, 1]) {
    for (const outcome of ['cancelled', 'ready', 'failed']) {
      const f = fixture();
      f.download();
      f.leave();
      f.download();
      f.leave();
      const cancel = req => req.reject(Object.assign(new Error('cancelled'), { code: 'IMPORT_CANCELLED' }));
      const finish = (i) => {
        const req = f.requests[i];
        if (i === 0 || outcome === 'cancelled') cancel(req);
        else if (outcome === 'ready') req.resolve();
        else req.reject(new Error('not confirmed'));
      };
      finish(first);
      await flush();
      assert.deepEqual(f.refreshes, [], 'the other transfer may still be running');
      finish(1 - first);
      await flush();
      assert.deepEqual(f.refreshes, outcome === 'failed' ? [] : [f.item.key], outcome);
      assert.deepEqual(f.sent, []);
      f.download();
      f.leave();
      f.requests[2].resolve();
      await flush();
      assert.equal(f.refreshes.length, outcome === 'failed' ? 1 : 2, 'a fresh attempt starts clean');
    }
  }
});
