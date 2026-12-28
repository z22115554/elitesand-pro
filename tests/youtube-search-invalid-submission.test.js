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
    cut('  let youtubeSearchGeneration', '  function createYouTubeSourcePicker'),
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
    { youtubeSearchUi: ui, dom: { youtubeSearchStatus: {}, youtubeSearchResults: { children: rows, appendChild() {} } },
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

test('more is available after the first Music title, and enrichment cannot rewind the cursor', async () => {
  const f = fixture();
  const first = f.start('page one');
  const rows = Array.from({ length: 10 }, (_, i) => ({ videoId: 'v' + i, source: 'youtube' }));
  const song = { videoId: 'v10', source: 'youtube-music', metadataPending: true };
  const update = { type: 'update', musicPending: false, hasMore: true, results: [song, ...rows], nextOffset: 10 };
  f.calls[0].push({ ...update, nextOffset: 9, results: [song, ...rows.slice(0, 9)] });
  await f.loadMoreYouTubeSearch();
  assert.equal(f.calls.length, 1);
  f.calls[0].push(update);
  const second = f.loadMoreYouTubeSearch();
  assert.equal(f.calls[1].body.offset, 10);
  await f.loadMoreYouTubeSearch();
  assert.equal(f.calls.length, 2);
  f.calls[1].push({ ...page('v10', true), nextOffset: 20 });
  f.calls[1].resolve();
  await second;
  assert.equal(f.state().results[0].metadataPending, true);
  assert.equal(f.state().complete, false);
  const music = { videoId: 'v10', source: 'youtube-music', title: 'Enriched' };
  f.calls[0].push({ ...update, type: 'done', musicPending: false, results: [music, ...rows] });
  f.calls[0].resolve();
  await first;
  assert.equal(f.state().nextOffset, 20);
  assert.equal(f.state().complete, true);
  assert.equal(f.state().results[0].title, 'Enriched');
  assert.equal(f.state().results.length, 11);
});

test('Clear cancels both active searches and prevents late updates to the new query', async () => {
  const f = fixture();
  const first = f.start('two streams');
  f.calls[0].push({ ...page('a', true), type: 'update', nextOffset: 10 });
  const second = f.loadMoreYouTubeSearch();
  f.clearYouTubeSearchResults();
  assert.ok(f.calls.every(call => call.signal.aborted));
  assert.deepEqual(f.cancels.map(item => item[1]), f.calls.map(call => call.body.requestId));
  const fresh = f.start('new search');
  for (const stale of f.calls.slice(0, 2)) {
    stale.push(page('stale'));
    stale.resolve();
  }
  await Promise.all([first, second]);
  assert.equal(f.state().results.length, 0);
  f.calls[2].push(page('fresh'));
  f.calls[2].resolve();
  await fresh;
  assert.equal(f.state().results[0].videoId, 'fresh');
});

test('page failure retains the first stream and permits a retry from the same position', async () => {
  const f = fixture();
  const first = f.start('page retry');
  f.calls[0].push({ ...page('a', true), type: 'update', nextOffset: 10 });
  const second = f.loadMoreYouTubeSearch();
  f.calls[1].reject(new Error('interrupted'));
  await second;
  const retry = f.loadMoreYouTubeSearch();
  assert.equal(f.calls[2].body.offset, 10);
  f.calls[0].push({ ...page('a', true), nextOffset: 10 });
  f.calls[0].resolve();
  await first;
  assert.ok(f.state().loadingMoreYouTube);
  f.calls[2].push({ ...page('b'), nextOffset: 11 });
  f.calls[2].resolve();
  await retry;
  assert.deepEqual(Array.from(f.state().results, row => row.videoId), ['a', 'b']);
  assert.equal(f.state().hasMore, false);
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

test('holding Enter in the live field keeps streaming results and never falls through to import', () => {
  const f = fixture();
  const url = Object.assign(new EventTarget(), { value: 'fixture query', focus() {} });
  const searchQuery = new EventTarget();
  const submit = () => f.start(searchQuery.value);
  let imports = 0;
  const start = liveSlim.indexOf('    const routeToSearch = ');
  const end = liveSlim.indexOf('    // 本機檔案：', start);
  assert.ok(start >= 0 && end > start);
  const ctx = {
    url, searchQuery, searchSubmit: { click: submit }, modeSearch: null, modeLink: null,
    fetchBtn: new EventTarget(), looksLikeUrl: (text) => text.startsWith('https://'),
    dom: { ytUrl: url, youtubeSearchQuery: searchQuery },
    searchYouTube: submit, fetchYouTube: () => { imports++; },
  };
  // Register capture first in the fixture so the same Enter can reach the import listener.
  runInNewContext(liveSlim.slice(start, end), ctx);
  runInNewContext(cut("  dom.ytUrl.addEventListener('keydown'", '  function postPlaylist'), ctx);
  runInNewContext(cut("  dom.youtubeSearchQuery?.addEventListener('keydown'", '  dom.ytFetchBtn.addEventListener'), ctx);
  const enter = (field, repeat = false) => field.dispatchEvent(Object.assign(
    new Event('keydown', { cancelable: true }), { key: 'Enter', repeat, keyCode: 13 },
  ));
  enter(url);
  f.calls[0].push({ ...page('first'), type: 'results' });
  for (let i = 0; i < 12; i++) enter(url, true);
  assert.equal(f.calls.length, 1);
  assert.equal(f.cancels.length, 0);
  assert.equal(f.calls[0].signal.aborted, false);
  assert.equal(f.state().results[0].videoId, 'first');
  assert.equal(imports, 0);

  enter(url);
  assert.equal(f.calls.length, 2);
  assert.equal(f.cancels.length, 1);
  enter(searchQuery);
  enter(searchQuery, true);
  assert.equal(f.calls.length, 3);
  url.value = 'https://example.invalid/fixture';
  enter(url);
  enter(url, true);
  assert.equal(imports, 1);
  f.calls.forEach((call) => call.resolve());
});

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

const fixtureVideo = (videoId, source, fields = {}) => ({
  videoId, source, title: 'Fixture ' + videoId, duration: 165,
  url: 'https://www.youtube.com/watch?v=' + videoId, ...fields,
});

async function desktopSearchFixture(t) {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1200, height: 720 } });
  await tab.route('**/*', route => route.abort());
  await tab.setContent('<input id="query"><button id="submit">Search</button><button id="clear">Clear</button>'
    + '<p id="status"></p><div id="results" class="youtube-search-results"></div><button id="more">More</button>');
  await tab.addStyleTag({ path: join(__dirname, '..', 'public/css/panel.css') });
  const { catalogs } = require('../public/js/i18n');
  const localized = Object.fromEntries(Object.entries(catalogs).map(([locale, entries]) => [
    locale, Object.fromEntries(Object.entries(entries).filter(([key]) => key.startsWith('youtubeSearch.'))),
  ]));
  await tab.evaluate((messages) => {
    window.catalogs = messages;
    window.locale = 'zh-TW';
    window.t = (key, vars = {}) => (catalogs[locale][key] || key)
      .replace(/\{(\w+)\}/g, (_, field) => vars[field] ?? '');
    window.formatNumber = String;
    window.formatDuration = String;
    window.AppShared = {};
    window.dom = Object.fromEntries([
      ['youtubeSearchQuery', 'query'], ['youtubeSearchStatus', 'status'], ['youtubeSearchResults', 'results'],
      ['youtubeSearchSubmit', 'submit'], ['youtubeSearchClear', 'clear'], ['youtubeSearchMore', 'more'],
    ].map(([key, id]) => [key, document.getElementById(id)]));
    window.calls = [];
    window.cancels = [];
    window.queued = [];
    window.PinAuth = { async fetchWithPin(path, options) {
      const body = JSON.parse(options.body);
      if (path === '/api/youtube/cancel') {
        cancels.push(body.requestId);
        return;
      }
      const signal = options.signal;
      const stream = new ReadableStream({ start(out) {
        const push = data => out.enqueue(new TextEncoder().encode(JSON.stringify({ success: true, ...data }) + '\n'));
        calls.push({ body, signal, push, resolve: () => out.close() });
      } });
      return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } });
    } };
    window.queueYouTubeImport = (url, options) => {
      queued.push({ url, options });
      return Promise.resolve();
    };
  }, localized);
  await tab.addScriptTag({ content: [
    cut('  let youtubeSearchGeneration', '  dom.ytFetchBtn.addEventListener'),
    'window.setFixtureLocale = value => { window.locale = value; renderYouTubeSearch(true); };',
  ].join('\n') });
  return {
    tab, localized,
    async start(query) {
      await tab.locator('#query').fill(query);
      await tab.locator('#submit').click();
    },
    async push(index, results, { pending = true, done = false, partial = false } = {}) {
      await tab.evaluate(({ index, results, pending, done, partial }) => {
        calls[index].push({ results, musicPending: pending, partial, type: done ? 'done' : 'update' });
        if (done) calls[index].resolve();
      }, { index, results, pending, done, partial });
    },
    select: source => tab.locator('.youtube-search-sources [data-source="' + source + '"]').click(),
    visible: () => tab.locator('#results article:visible').evaluateAll(articles => articles.map(row => row.dataset.videoId)),
    available: () => tab.locator('#results article:visible button:enabled').count(),
    source: () => tab.locator('.youtube-search-sources [aria-pressed="true"]').getAttribute('data-source'),
  };
}

test('only a selectable Music title unlocks other versions, and a manual choice stays put', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async (t) => {
  const f = await desktopSearchFixture(t);
  const general = fixtureVideo('general-one', 'youtube');
  const generalTwo = fixtureVideo('general-two', 'youtube');
  const music = fixtureVideo('music-only', 'youtube-music', { metadataPending: true });
  await f.start('test song');
  await f.push(0, [general, generalTwo]);
  assert.equal(await f.available(), 0);
  assert.equal(await f.tab.locator('#results article').count(), 0, 'early videos do not enter the DOM');
  assert.equal(await f.tab.locator('.youtube-search-sources').isVisible(), false);
  assert.equal(await f.tab.locator('[data-source="youtube"]').isDisabled(), true);
  assert.equal(await f.tab.locator('#more').isVisible(), false);
  assert.equal(await f.tab.locator('#status').textContent(), f.localized['zh-TW']['youtubeSearch.searching']);
  await f.push(0, [{ ...music, metadataPending: true, duration: 0 }, general, generalTwo], { pending: false });
  assert.equal(await f.source(), 'youtube-music');
  assert.deepEqual(await f.visible(), ['music-only']);
  assert.equal(await f.available(), 1, 'do not wait for the per-video extractor');
  const meta = f.tab.locator('[data-video-id="music-only"] .youtube-search-meta');
  assert.equal(await meta.textContent(), f.localized['zh-TW']['youtubeSearch.metadataPending']);
  await f.push(0, [{ ...music, channel: 'Artist A', duration: 206 }, general, generalTwo], { pending: false });
  assert.equal(await meta.textContent(), 'Artist A · 206');
  assert.equal(await f.available(), 1, 'a full duration does not require moving the button');
  await f.select('youtube');
  assert.equal(await f.source(), 'youtube');
  assert.equal(await f.available(), 2);
  assert.deepEqual(await f.visible(), ['general-one', 'general-two']);

  const button = f.tab.locator('[data-video-id="general-one"] > button');
  const hit = await button.boundingBox();
  await button.focus();
  await f.tab.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await f.push(0, [music, { ...general, source: 'youtube-music' }, generalTwo], { pending: false, done: true });
  assert.equal(await f.source(), 'youtube');
  assert.deepEqual(await f.visible(), ['general-one', 'general-two']);
  assert.deepEqual(await button.boundingBox(), hit);
  assert.equal(await button.evaluate(node => document.activeElement === node), true, 'keyboard focus stays on the same choice');
  const tip = f.tab.locator('.youtube-search-sources [data-source="youtube-music"]');
  assert.equal(await tip.getAttribute('aria-pressed'), 'false');
  assert.equal(await button.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === node;
  }), true, 'pointer coordinates still hit the same choice');

  await f.tab.mouse.click(hit.x + hit.width / 2, hit.y + hit.height / 2);
  assert.deepEqual(await f.tab.evaluate(() => queued.map(item => item.url)), [general.url]);
  assert.equal(await button.isDisabled(), true);
  await f.select('youtube-music');
  assert.deepEqual(await f.visible(), ['music-only', 'general-one']);
  assert.equal(await button.isDisabled(), true, 'the same video is queued even when reached through Music');
});

test('Music keeps priority when ready, and manual selection and cancellation belong to the current search', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async (t) => {
  const f = await desktopSearchFixture(t);
  const earlyMusic = fixtureVideo('early-music', 'youtube-music');
  const lateMusic = fixtureVideo('late-music', 'youtube-music');
  const ordinary = fixtureVideo('ordinary', 'youtube');
  const disabled = fixtureVideo('disabled', 'youtube', { unavailable: true, liveStatus: 'is_live' });
  await f.start('music first');
  await f.push(0, [disabled]);
  assert.equal(await f.source(), 'youtube-music');
  assert.equal(await f.available(), 0);
  await f.push(0, [earlyMusic, ordinary, disabled], { pending: false, done: true });
  assert.equal(await f.source(), 'youtube-music');
  assert.deepEqual(await f.visible(), ['early-music']);

  await f.start('manual choice');
  await f.push(1, [ordinary]);
  assert.equal(await f.source(), 'youtube-music');
  assert.equal(await f.available(), 0);
  await f.push(1, [lateMusic, ordinary], { pending: false });
  assert.deepEqual(await f.visible(), ['late-music']);
  await f.select('youtube');
  assert.deepEqual(await f.visible(), ['ordinary']);

  await f.tab.locator('#clear').click();
  assert.deepEqual(await f.tab.evaluate(() => [calls[1].signal.aborted, cancels[0] === calls[1].body.requestId]), [true, true]);
  await f.start('new search');
  await f.push(1, [lateMusic, ordinary], { pending: false, done: true });
  assert.deepEqual(await f.visible(), []);
  assert.equal(await f.source(), 'youtube-music');
  await f.push(2, [earlyMusic, ordinary], { pending: false, done: true });
  assert.deepEqual(await f.visible(), ['early-music']);
  assert.deepEqual(await f.tab.evaluate(({ ordinary, earlyMusic }) => {
    const libraryResults = document.createElement('div');
    document.body.appendChild(libraryResults);
    const picker = AppShared.createYouTubeSourcePicker(libraryResults, () => {});
    picker.update([ordinary], true, true);
    const during = picker.source;
    picker.update([earlyMusic, ordinary], false, true);
    return [during, picker.source];
  }, { ordinary, earlyMusic }), ['youtube-music', 'youtube-music'],
  'the song library keeps the existing default behavior');
});

test('general results stay buffered on a partial cache hit or an unavailable Music row', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async (t) => {
  const f = await desktopSearchFixture(t);
  const general = fixtureVideo('general', 'youtube');
  const music = fixtureVideo('music', 'youtube-music');
  await f.start('retry a partial search');
  await f.push(0, [general], { pending: false, partial: true });
  await f.tab.evaluate(() => {
    document.dispatchEvent(new Event('scroll'));
    document.querySelector('[data-source="youtube"]').click();
  });
  assert.deepEqual(await f.visible(), []);
  await f.push(0, [{ ...music, unavailable: true }, general], { pending: false });
  assert.equal(await f.available(), 0);
  await f.push(0, [music, general], { pending: false, done: true });
  assert.deepEqual(await f.visible(), ['music']);
});

test('no Music, interrupted streams and Clear keep distinct fallback behaviour', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async (t) => {
  const f = await desktopSearchFixture(t);
  const general = fixtureVideo('general', 'youtube');
  await f.start('no Music');
  await f.push(0, [general]);
  assert.deepEqual(await f.visible(), []);
  await f.push(0, [general], { pending: false, done: true });
  assert.deepEqual(await f.visible(), ['general']);
  await f.start('interruption');
  await f.push(1, [general]);
  await f.tab.evaluate(() => calls[1].resolve());
  assert.deepEqual(await f.visible(), ['general']);
  await f.start('cancel pending');
  await f.push(2, [general]);
  await f.tab.locator('#clear').click();
  await f.tab.evaluate(() => calls[2].resolve());
  assert.deepEqual(await f.visible(), []);
  await f.start('only disabled Music');
  await f.push(3, [fixtureVideo('live', 'youtube-music', { unavailable: true }), general],
    { pending: false, done: true });
  assert.deepEqual(await f.visible(), ['general']);
});

test('early results and source labels keep all five locales without changing selection', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async (t) => {
  const f = await desktopSearchFixture(t);
  await f.start('translated search');
  const ordinary = fixtureVideo('ordinary', 'youtube');
  const music = fixtureVideo('music', 'youtube-music');
  await f.push(0, [ordinary]);
  for (const [locale, messages] of Object.entries(f.localized)) {
    await f.tab.evaluate(value => setFixtureLocale(value), locale);
    assert.equal(await f.tab.locator('#status').textContent(), messages['youtubeSearch.searching']);
    assert.match(messages['youtubeSearch.searching'], /YouTube Music/);
    assert.deepEqual(await f.visible(), []);
  }
  await f.push(0, [music, ordinary], { pending: false });
  await f.select('youtube');
  for (const [locale, messages] of Object.entries(f.localized)) {
    await f.tab.evaluate(value => setFixtureLocale(value), locale);
    assert.equal(await f.source(), 'youtube');
    assert.equal(await f.tab.locator('.youtube-search-sources').getAttribute('aria-label'), messages['youtubeSearch.sources']);
    assert.equal(await f.tab.locator('.youtube-search-sources [data-source="youtube"]').textContent(),
      messages['youtubeSearch.otherSource'].replace('{count}', '1'));
    assert.equal(await f.tab.locator('#results article:visible > button').textContent(), messages['youtubeSearch.choose']);
  }
  await f.push(0, [music, ordinary], { pending: false, done: true });
});

test('song library does not restart search on held Enter; a new keypress still submits', () => {
  const entry = searchKeyboardEntry(libraryEntry, "  input.addEventListener('keydown'",
    '  // 本機檔案：', (input) => ({ input }), 'submit');
  const press = (fields) => entry.press({ key: 'Enter', keyCode: 13, ...fields });
  press({ repeat: false });
  for (let i = 0; i < 12; i++) press({ repeat: true });
  assert.equal(entry.count(), 1);
  press({ repeat: false });
  assert.equal(entry.count(), 2);
});
