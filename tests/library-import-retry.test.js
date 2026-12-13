'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../public/js/library-add.js'), 'utf8');
const slice = (first, last) => {
  const start = source.indexOf(first);
  const end = source.indexOf(last, start + first.length);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
};
const wait = () => new Promise(setImmediate);

function setup() {
  const result = { videoId: 'song-1', title: 'First title', url: 'https://example.test/song' };
  let requests = [];
  const status = [];
  let refreshes = 0;
  const context = {
    searchRows: [result],
    say: (key, vars, tone) => status.push([key, vars, tone]),
    refreshLibrary: () => refreshes++,
    AppShared: { queueYouTubeImport(url, opts) {
      return new Promise((resolve, reject) => requests.push({ url, opts, resolve, reject }));
    } },
    el: (tag) => ({
      tag, dataset: {}, style: {}, children: [],
      append(...nodes) { this.children.push(...nodes); },
      addEventListener(_name, handler) { this.click = () => { if (!this.disabled) handler(); }; },
    }),
    i18n: (node, key) => { node.textContent = key; },
  };
  const make = vm.runInNewContext(slice('  function importUrl(', '  let searchSeq') +
    slice('  function resultRow(', '  function submit(') + '\nresultRow', context);
  const pick = make(result).children.find(child => child.tag === 'button');
  return { pick, requests, status, refreshes: () => refreshes, publish: patch => {
    context.searchRows = [{ ...result, ...patch }];
  } };
}

for (const code of ['IMPORT_CANCELLED', 'IMPORT_SKIPPED']) {
  test(code + ' restores the same search result for a retry', async () => {
    const { pick, requests, status, refreshes } = setup();
    pick.click();
    assert.equal(pick.disabled, true);
    requests[0].reject(Object.assign(new Error(code), { code }));
    await wait();
    assert.equal(pick.disabled, false);
    assert.equal(pick.dataset.queued, undefined);
    assert.equal(pick.textContent, 'library.add.importVerb');
    assert.equal(status.at(-1)[0], '');
    assert.equal(refreshes(), 0);

    pick.click();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].opts.skipPlaylistInsert, true);
    requests[1].resolve({ title: 'Saved title' });
    await wait();
    assert.equal(status.at(-1)[0], 'library.add.done');
    assert.equal(pick.disabled, true);
    assert.equal(refreshes(), 1);
  });
}

test('real failure restores an available result; an unavailable result stays disabled', async () => {
  const { pick, requests, status, refreshes, publish } = setup();
  pick.click();
  requests[0].reject(new Error('download failed'));
  await wait();
  assert.equal(pick.disabled, false);
  assert.equal(status.at(-1)[0], 'library.add.failed');

  pick.click();
  publish({ unavailable: true });
  requests[1].reject(new Error('no longer available'));
  await wait();
  assert.equal(pick.disabled, true);
  assert.equal(pick.dataset.queued, undefined);
  assert.equal(pick.textContent, 'library.add.importVerb');
  assert.equal(refreshes(), 0);
});
