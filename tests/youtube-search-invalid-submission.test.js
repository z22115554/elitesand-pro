const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const src = readFileSync(join(__dirname, '..', 'public', 'js', 'app-youtube-import.js'), 'utf8');
function cut(from, to) {
  const start = src.indexOf(from), end = src.indexOf(to, start+from.length);
  assert.ok(start >= 0 && end > start, from); return src.slice(start, end);
}
function fixture() {
  const query = { value: '', focus() {} };
  const calls = [], cancels = [], rendered = [];
  const ctx = {
    dom: { youtubeSearchQuery: query, youtubeSearchSubmit: {} }, AbortController,
    youtubeSourcePicker: { reset() {} }, formatNumber: String, t: key => key,
    rendered, renderYouTubeSearch: () => {},
    requestYouTubeSearch(body, push, controller) {
      let resolve, reject;
      const done = new Promise((ok, no) => { resolve = ok; reject = no; });
      calls.push({ body, push, signal: controller.signal, resolve, reject }); return done;
    },
    PinAuth: { fetchWithPin(path, options) { cancels.push([path, JSON.parse(options.body).requestId]); return Promise.resolve({ ok: true }); } },
  };
  const f = runInNewContext([
    cut('  let youtubeSearchGeneration', '  // Explicit source selection'),
    cut('  function cancelActiveYouTubeSearch', '  function youtubeSearchErrorMessage'),
    cut('  function applyYouTubeSearchUpdate', "  dom.youtubeModeLink?.addEventListener"),
    '({ searchYouTube, loadMoreYouTubeSearch, clearYouTubeSearchResults, state: () => ({ ...youtubeSearchUi, activeSearchRequestId, loadingMoreYouTube, lastYouTubeSearchQuery }) })',
  ].join('\n'), ctx);
  return { ...f, calls, cancels, start: value => { query.value = value; return f.searchYouTube(); } };
}
const page = (id, more = false) => ({ type: 'done', results: [{ videoId: id }], hasMore: more });

test('streamed snapshots leave unchanged rows alone, including across source switches', () => {
  const rows = ['music', 'other'].map(videoId => ({ dataset: { videoId } }));
  const changed = [];
  const ui = { results: [
    { videoId: 'music', title: 'M', metadataPending: true },
    { videoId: 'other', title: 'Y', viewCount: 0 },
  ] };
  let source = 'music';
  const render = runInNewContext(
    cut('  const renderedSearchRows', '  function updateSearchResultRow(') + '\nrenderYouTubeSearch',
    { youtubeSearchUi: ui, dom: { youtubeSearchStatus: {}, youtubeSearchResults: { children: rows } },
      youtubeSourcePicker: { update() {}, matches: result => result.videoId === source },
      updateSearchResultRow: row => changed.push(row.dataset.videoId) });
  render();
  assert.deepEqual(changed.splice(0), ['music', 'other']);
  ui.results = ui.results.map(row => ({ ...row }));
  source = 'other';
  render();
  assert.deepEqual(changed.splice(0), []);
  assert.deepEqual(rows.map(row => row.hidden), [true, false]);
  ui.complete = true;
  render();
  assert.deepEqual(changed.splice(0), ['music']);
  for (const update of [{ channel: 'channel' }, { viewCount: 1 }, { title: 'updated' },
    { isShort: true }, { thumbnail: 'img' }, { unavailable: true }, { liveStatus: 'is_live' }]) {
    ui.results[1] = { ...ui.results[1], ...update };
    render();
    assert.deepEqual(changed.splice(0), ['other']);
  }
  render(true);
  assert.deepEqual(changed, ['music', 'other'], 'language changes refresh all labels');
});

test('too-short and too-long submissions invalidate old search, including a late error or result', async () => {
  for (const input of ['x', 'x'.repeat(101)]) {
    const f = fixture();
    const previous = f.start('old query');
    const active = f.calls[0];
    await f.start(input);
    assert.equal(active.signal.aborted, true);
    assert.deepEqual(f.cancels, [['/api/youtube/cancel', active.body.requestId]]);
    active.push(page('old'));
    active.reject(new Error('late read'));
    await previous;
    const s = f.state();
    assert.equal(s.key, 'youtubeSearch.failed');
    assert.equal(s.vars.message, 'validation.searchLength');
    assert.equal(s.results.length, 0);
    assert.equal(s.activeSearchRequestId, '');
    assert.equal(s.lastYouTubeSearchQuery, '');
    assert.equal(f.calls.length, 1);
  }
});

test('invalid submission cancels only old pagination, with no interference in a next search', async () => {
  const f = fixture();
  const first = f.start('initial query');
  f.calls[0].push(page('first', true)); f.calls[0].resolve(); await first;
  const more = f.loadMoreYouTubeSearch();
  const pageCall = f.calls[1];
  assert.equal(pageCall.body.more, true);
  await f.start(' ');
  assert.equal(pageCall.signal.aborted, true);
  assert.deepEqual(f.cancels, [['/api/youtube/cancel', pageCall.body.requestId]]);
  assert.equal(f.state().loadingMoreYouTube, false);
  const later = f.start('new query');
  const current = f.calls[2];
  pageCall.push(page('old-page', true)); pageCall.resolve(); await more;
  assert.equal(f.state().activeSearchRequestId, current.body.requestId);
  assert.equal(f.state().key, 'youtubeSearch.searching');
  current.push(page('new')); current.resolve(); await later;
  assert.deepEqual(Array.from(f.state().results, row => row.videoId), ['new']);
});

test('invalid input with no active search sends nothing, and Clear still cancels the active one', async () => {
  const f = fixture();
  await f.start('');
  assert.equal(f.calls.length, 0);
  assert.equal(f.cancels.length, 0);
  const read = f.start('a valid query'); const call = f.calls[0];
  f.clearYouTubeSearchResults();
  assert.equal(call.signal.aborted, true);
  call.push(page('expired')); call.resolve(); await read;
  assert.deepEqual(f.cancels, [['/api/youtube/cancel', call.body.requestId]]);
  assert.equal(f.state().key, '');
  assert.equal(f.state().results.length, 0);
});

function searchKeyboardEntry(source, start, end, inputBinding, actionBinding) {
  const input = new EventTarget();
  let submissions = 0;
  const context = { ...inputBinding(input), [actionBinding]: () => { submissions++; } };
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  runInNewContext(source.slice(from, to), context);
  const press = (fields) => input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), fields));
  return { press, count: () => submissions };
}

const libraryEntry = readFileSync(join(__dirname, '..', 'public', 'js', 'library-add.js'), 'utf8');
const liveSlim = readFileSync(join(__dirname, '..', 'public', 'js', 'live-slim.js'), 'utf8');
for (const [name, source, start, end, inputBinding, action] of [
  ['combined live field search routing', liveSlim, "    url.addEventListener('keydown'", '    // 本機檔案：',
    (input) => ({ url: input }), 'routeToSearch'],
  ['combined live field import', src, "  dom.ytUrl.addEventListener('keydown'", '  function postPlaylist',
    (input) => ({ dom: { ytUrl: input } }), 'fetchYouTube'],
  ['live YouTube search', src, "  dom.youtubeSearchQuery?.addEventListener('keydown'", '  dom.ytFetchBtn.addEventListener',
    (input) => ({ dom: { youtubeSearchQuery: input } }), 'searchYouTube'],
  ['song library search', libraryEntry, "  input.addEventListener('keydown'", '  // 本機檔案：',
    (input) => ({ input }), 'submit'],
]) {
  test(name + ' lets Enter commit IME composition without submitting, then submits committed text', () => {
    const entry = searchKeyboardEntry(source, start, end, inputBinding, action);
    assert.equal(entry.press({ key: 'Enter', isComposing: true, keyCode: 13 }), true);
    assert.equal(entry.press({ key: 'Enter', isComposing: false, keyCode: 229 }), true);
    assert.equal(entry.press({ key: 'Space', isComposing: false, keyCode: 32 }), true);
    assert.equal(entry.count(), 0);
    entry.press({ key: 'Enter', isComposing: false, keyCode: 13 });
    assert.equal(entry.count(), 1);
  });
}
