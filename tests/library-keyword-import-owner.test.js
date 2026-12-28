'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const libraryCode = read('public/js/library-add.js');
const importCode = read('public/js/app-youtube-import.js');
const cut = (source, start, end) => {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
};

function element(tag, classes) {
  return {
    tag, classes, children: [], dataset: {}, attrs: {}, style: {},
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(key, value) { this.attrs[key] = value; },
    getAttribute(key) { return this.attrs[key]; },
    addEventListener(_event, listener) { this.handleClick = listener; },
    click() { if (!this.disabled) this.handleClick(); },
    querySelector(selector) {
      for (const child of this.children) {
        const match = selector.startsWith('.') ? child.classes?.split(' ').includes(selector.slice(1)) : child.tag === selector;
        if (match) return child;
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
      return null;
    },
  };
}

const firstVideo = { videoId: 'fixture-A', title: 'First fixture', url: 'https://example.invalid/A' };
const secondVideo = { videoId: 'fixture-B', title: 'Second fixture', url: 'https://example.invalid/B' };

function fixture() {
  const jobs = [], queue = [], searches = [], results = element('div'), status = element('p'), events = [];
  const input = { value: '', focus() {} };
  const scope = {
    T: (key) => key, t: (key) => key, status, results, input, AbortController,
    looksLikeUrl: text => text.startsWith('https://'), verb() {},
    el: element, i18n(node, key) { node.dataset.i18n = key; node.textContent = key; },
    byId: id => id === 'lib-refresh' ? { click() { events.push('library-refresh'); } } : null,
    sourcePicker: { reset() {}, update() {}, matches: () => true },
    window: {}, ytImportJobs: jobs, ytImportQueue: queue,
    ytImportActive: true, // Leave real queue insertion enabled and never invoke its network/worker drain.
    renderWorkCenter() {}, updateYtQueueProgress() {},
  };
  const queueYouTubeImport = new Function('scope', 'with(scope){\n'
    + cut(importCode, '  function queueYouTubeImport(', '  function updateYtQueueProgress(')
    + '\nreturn queueYouTubeImport;\n}')(scope);
  scope.AppShared = {
    queueYouTubeImport,
    requestYouTubeSearch(_request, onProgress, controller) {
      searches.push({ onProgress, controller });
      return Promise.resolve();
    },
  };
  const api = new Function('scope', 'with(scope){\n'
    + 'let searchRows=[], musicPending=false, searchActive=false, searchFinished=false;\n'
    + cut(libraryCode, '  function renderSearch(', '  const verb =')
    + cut(libraryCode, '  function say(', "  go.addEventListener('click', submit);")
    + '\nreturn { submit }; \n}')(scope);
  const pick = id => results.children.find(row => row.dataset.videoId === id)?.querySelector('button');
  return {
    results, pick, jobs, queue, searches, status, events,
    submit(query, rows) {
      input.value = query;
      api.submit();
      if (rows) searches.at(-1).onProgress({ type: 'done', results: rows });
    },
    frame(rows) { searches.at(-1).onProgress({ type: 'done', results: rows }); },
  };
}

const turn = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('a new keyword query keeps the same pending import locked, without blocking a different video', async () => {
  const f = fixture();
  f.submit('first search', [firstVideo]);
  const original = f.pick(firstVideo.videoId);
  original.click();
  assert.equal(original.disabled, true);

  f.submit('different keywords', [secondVideo, { ...firstVideo, title: 'Same identity' }]);
  const replacement = f.pick(firstVideo.videoId);
  assert.notEqual(original, replacement);
  const available = f.pick(secondVideo.videoId);
  assert.equal(replacement.disabled, true);
  assert.equal(replacement.textContent, 'youtubeSearch.queued');
  replacement.click();
  assert.equal(f.queue.length, 1);
  available.click();
  assert.deepEqual(f.queue.map(job => [job.url, job.target, job.skipPlaylistInsert]),
    [[firstVideo.url, 'library', true], [secondVideo.url, 'library', true]]);

  f.queue[0].resolve({ title: 'Saved' });
  await turn();
  assert.equal(original.disabled, true, 'original completion behavior');
  assert.equal(replacement.disabled, false, 'a fresh list can make a deliberate later attempt');
  assert.equal(replacement.textContent, 'library.add.importVerb');
  assert.equal(available.disabled, true, 'the other video is still pending');
  assert.deepEqual(f.events, ['library-refresh']);
  replacement.click();
  assert.equal(f.queue.length, 3);
});

test('an old result stream does not change the newer search; failure or cancellation releases its current row', async () => {
  for (const code of ['DOWNLOAD_FAILED', 'IMPORT_CANCELLED', 'IMPORT_SKIPPED']) {
    const f = fixture();
    f.submit('original keywords', [firstVideo]);
    f.pick(firstVideo.videoId).click();
    const original = f.searches[0];

    f.submit('latest keywords', [secondVideo, firstVideo]);
    assert.equal(original.controller.signal.aborted, true);
    original.onProgress({ type: 'done', results: [{ ...firstVideo, unavailable: true }] });
    assert.ok(f.pick(secondVideo.videoId));
    assert.equal(f.pick(firstVideo.videoId).disabled, true);
    f.queue[0].reject(Object.assign(new Error('inert fixture'), { code }));
    await turn();
    assert.equal(f.pick(firstVideo.videoId).disabled, false, code);
    f.pick(firstVideo.videoId).click();
    assert.equal(f.queue.length, 2, code);
  }

  const f = fixture();
  f.submit('first search', [firstVideo]);
  f.pick(firstVideo.videoId).click();
  f.submit('second search', [{ ...firstVideo, unavailable: true }]);
  f.queue[0].reject(new Error('inert fixture no longer available'));
  await turn();
  assert.equal(f.pick(firstVideo.videoId).disabled, true);
  assert.equal(f.pick(firstVideo.videoId).textContent, 'library.add.importVerb');
});

test('pasting a URL remains a distinct explicit request and does not cancel or release the keyword job', async () => {
  const f = fixture();
  f.submit('keyword results', [firstVideo]);
  const original = f.pick(firstVideo.videoId);
  original.click();
  f.submit(firstVideo.url);
  assert.deepEqual(f.queue.map(job => job.url), [firstVideo.url, firstVideo.url]);
  assert.equal(f.results.children.length, 0);
  assert.equal(original.disabled, true);
  f.submit('keyword results again', [firstVideo]);
  const row = f.pick(firstVideo.videoId);
  assert.equal(row.disabled, true);

  f.queue[1].resolve({ title: 'Manual attempt resolved' });
  await turn();
  assert.equal(row.disabled, true, 'the URL path does not own this keyword lock');
  f.queue[0].resolve({ title: 'Keyword attempt resolved' });
  await turn();
  assert.equal(row.disabled, false);
});

test('multiple searches drop detached replacement rows, while the current row releases on failure', async () => {
  const f = fixture();
  f.submit('first keywords', [firstVideo]);
  const original = f.pick(firstVideo.videoId);
  original.click();
  f.submit('second keywords', [firstVideo]);
  const detached = f.pick(firstVideo.videoId);
  f.submit('third keywords', [firstVideo]);
  const current = f.pick(firstVideo.videoId);
  assert.notEqual(detached, current);
  assert.equal(detached.disabled, true);
  assert.equal(current.disabled, true);

  f.queue[0].reject(new Error('inert fixture failure'));
  await turn();
  assert.equal(original.disabled, false);
  assert.equal(detached.disabled, true, 'an obsolete replacement row is no longer changed');
  assert.equal(current.disabled, false);
  current.click();
  assert.equal(f.queue.length, 2);
});
