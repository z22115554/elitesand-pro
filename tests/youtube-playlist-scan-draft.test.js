const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const app = readFileSync(join(__dirname, '..', 'public', 'js', 'app-youtube-import.js'), 'utf8');
const URL = 'https://example.invalid/playlist?list=fixture1';
function deferred() { let resolve, reject; const promise = new Promise((ok, bad) => { resolve = ok; reject = bad; }); return { promise, resolve, reject }; }
const response = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const song = { url: 'https://example.invalid/watch?v=fixture', title: 'Fixture video' };
const valid = entries => ({ success: true, entries, total: entries.length, needsConfirm: false });

function fixture({ confirmed = true, jobsDeferred = false } = {}) {
  const requests = [], queued = [], prompts = [], progress = [], toasts = [], logs = [];
  const field = { value: URL, addEventListener(event, cb) { this[event] = cb; } };
  const btn = { disabled: false, textContent: 'Import' };
  const ctx = {
    dom: { ytUrl: field, ytFetchBtn: btn, youtubeAutoSeparate: { checked: false } },
    t: key => key, formatNumber: value => String(value),
    setYtProgressKey: (...args) => progress.push(args), setYtProgress: (...args) => progress.push(args),
    setYtProgressPlaylistResult: (...args) => progress.push(args),
    PinAuth: { fetchWithPin(path, options) {
      assert.equal(path, '/api/youtube/playlist'); assert.equal(options.method, 'POST');
      const read = deferred(); requests.push({ ...read, input: JSON.parse(options.body).url }); return read.promise;
    } },
    queueYouTubeImport(url, options) {
      const hold = deferred();
      queued.push({ url, options, ...hold });
      return jobsDeferred ? hold.promise : Promise.resolve({});
    },
    window: { PanelConfirm: { request(args) { prompts.push(args); return Promise.resolve(confirmed); } } },
    AppShared: { showToast: (...args) => toasts.push(args) },
    console: { warn: msg => logs.push(msg) },
  };
  const start = app.includes('  let playlistScanPending =') ? app.indexOf('  let playlistScanPending =') : app.indexOf("  dom.ytUrl.addEventListener('keydown'");
  const end = app.indexOf('  const ytImportQueue', start);
  const fetchAt = app.indexOf('  function fetchYouTube()');
  const fetchEnd = app.indexOf('  let _ytProgressClearTimer', fetchAt);
  assert.ok(start >= 0 && end > start && fetchAt > end && fetchEnd > fetchAt);
  runInNewContext(app.slice(start, end) + '\n' + app.slice(fetchAt, fetchEnd), ctx);
  return { field, btn, requests, queued, prompts, progress, toasts, logs,
    edit: value => { field.value = value; field.input?.(); },
    start: () => ctx.fetchYouTube(), enter: () => field.keydown({ key: 'Enter' }),
  };
}

test('failed playlist reads keep the full draft; no false queue, success or raw server detail', async () => {
  for (const [reply, expected] of [
    [response(400, { error: 'private URL' }), 'linkInvalid'],
    [response(403, { error: 'private URL' }), 'localDenied'],
    [response(404, { error: 'private URL' }), 'noEntries'],
    [response(500, { details: 'private path' }), 'scanUnconfirmed'],
    [response(200, { success: true, entries: {} }), 'scanUnconfirmed'],
    [response(200, valid([song, {}])), 'scanUnconfirmed'],
    [response(200, valid([])), 'noEntries'],
    [new Error('private URL'), 'scanUnconfirmed'],
  ]) {
    const f = fixture(); f.edit('  ' + URL + '  ');
    const read = f.start();
    if (reply instanceof Error) f.requests[0].reject(reply);
    else f.requests[0].resolve(reply);
    await read;
    assert.equal(f.field.value, '  ' + URL + '  ');
    assert.equal(f.queued.length, 0);
    assert.equal(f.btn.disabled, false);
    assert.equal(f.toasts.at(-1)[0], 'import.playlist.' + expected);
    assert.equal(f.logs.length, 1);
    assert.doesNotMatch(JSON.stringify(f.toasts.concat(f.logs)), /private/);
  }
});

test('cancelling confirmed-list preview keeps the draft and Enter cannot start another scan', async () => {
  const f = fixture({ confirmed: false });
  const read = f.start();
  const edited = 'https://example.invalid/playlist?list=newer';
  f.edit(edited); f.enter();
  assert.equal(f.requests.length, 1);
  f.requests[0].resolve(response(200, { ...valid([song]), needsConfirm: true }));
  await read;
  assert.equal(f.prompts.length, 1);
  assert.equal(f.field.value, edited);
  assert.equal(f.queued.length, 0);
  assert.equal(f.btn.disabled, false);
  assert.equal(f.progress.at(-1)[0], 'import.playlist.cancelled');
});

test('valid scan clears only its own untouched input, never a newer edit', async () => {
  for (const edits of [[], ['https://example.invalid/playlist?list=next'], ['elsewhere', URL]]) {
    const f = fixture(); const read = f.start();
    for (const value of edits) f.edit(value);
    f.requests[0].resolve(response(200, valid([song])));
    await read;
    assert.equal(f.field.value, edits.at(-1) || '');
    assert.equal(f.queued.length, 1);
    assert.equal(f.queued[0].url, song.url);
    assert.equal(f.queued[0].options.isBatch, true);
  }
});

test('the earlier batch finishing cannot unlock the button during a newer scan', async () => {
  const f = fixture({ jobsDeferred: true });
  const first = f.start();
  f.requests[0].resolve(response(200, valid([song])));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.btn.disabled, false);
  f.edit('https://example.invalid/playlist?list=next');
  const second = f.start(); assert.equal(f.btn.disabled, true);
  f.queued[0].resolve({});
  await first;
  assert.equal(f.btn.disabled, true);
  f.requests[1].resolve(response(404, {}));
  await second;
  assert.equal(f.btn.disabled, false);
});
