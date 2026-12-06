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
  const window = { AppShared: { queueYouTubeImport(url, options) {
    return new Promise((resolve, reject) => requests.push({ options, resolve, reject }));
  } } };
  const panel = { jobs, window, AbortController, renderStatuses: () => renders++,
    send: (event, payload) => sent.push({ event, payload }), t: key => key };
  vm.runInNewContext(src.slice(start, end), panel);
  const item = { key: 'yt:00000000001', title: '第一首', url: 'https://www.youtube.com/watch?v=00000000001' };
  return {
    requests, jobs, sent, item, renders: () => renders,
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
