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

function fixture({ confirmed = true, jobsDeferred = false, accountChoice = '' } = {}) {
  const accountPrompts = [];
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
      const read = deferred(), body = JSON.parse(options.body);
      requests.push({ ...read, input: body.url, body });
      return read.promise;
    } },
    async requestBrowserCookieRetry(signal, playlist) {
      accountPrompts.push({ signal, playlist });
      return accountChoice;
    },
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
  return { field, btn, requests, queued, prompts, progress, toasts, logs, accountPrompts,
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

const privateList = { code: 'PLAYLIST_NEEDS_ACCOUNT', accountFallback: true };

test('a private playlist retry authorizes only the list read and leaves queued songs anonymous', async () => {
  const f = fixture({ accountChoice: {useAccount:true,accountGeneration:7} });
  const read = f.start();
  assert.deepEqual(f.requests[0].body, { url: URL });
  assert.equal(f.accountPrompts.length, 0);
  f.requests[0].resolve(response(422, privateList));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.accountPrompts.length, 1);
  assert.equal(f.accountPrompts[0].playlist, true);
  assert.deepEqual(f.requests[1].body, { url: URL, useAccount: true, accountGeneration:7 });
  assert.equal(f.queued.length, 0);
  const edited = 'https://example.invalid/playlist?list=later';
  f.edit(edited); f.enter();
  assert.equal(f.requests.length, 2);
  f.requests[1].resolve(response(200, valid([song, { ...song, url: song.url + '2' }])));
  await read;
  assert.equal(f.field.value, edited);
  assert.equal(f.queued.length, 2);
  for (const { options } of f.queued) {
    assert.equal(options.isBatch, true);
    assert.ok(!options.useAccount && !options.cookieBrowser);
  }
});

test('a cancelled, disallowed or failed account retry keeps the playlist draft and never loops', async () => {
  for (const scenario of ['declined', 'unavailable', 'failed']) {
    const f = fixture({ accountChoice: scenario === 'declined' ? '' : {useAccount:true,accountGeneration:7} });
    const read = f.start();
    f.requests[0].resolve(response(422, { ...privateList, accountFallback: scenario !== 'unavailable' }));
    await new Promise(resolve => setImmediate(resolve));
    if (scenario === 'failed') {
      assert.equal(f.requests[1].body.useAccount, true);
      f.requests[1].resolve(response(422, privateList));
    }
    await read;
    assert.equal(f.requests.length, scenario === 'failed' ? 2 : 1);
    assert.equal(f.accountPrompts.length, scenario === 'unavailable' ? 0 : 1);
    assert.equal(f.queued.length, 0);
    assert.equal(f.field.value, URL);
    assert.equal(f.btn.disabled, false);
  }
});

test('playlist scan shows known server diagnostics without reusing technical text or starting downloads', async () => {
  const { classifyImportError, toUnreachableErrorIfAll } = require('../server/utils/import-error');
  const fixtureMessage = 'private path fixture';
  const transport = Object.assign(new Error('connection reset ' + fixtureMessage), { code: 'ECONNRESET' });
  for (const [error, expectedCode, expectedKey] of [
    [Object.assign(new Error(fixtureMessage), { code: 'YTDLP_MISSING' }), 'YTDLP_MISSING', 'system.ytdlpMissingHint'],
    [Object.assign(new Error(fixtureMessage), { code: 'YTDLP_UNUSABLE' }), 'YTDLP_UNUSABLE', 'import.playlist.ytdlpUnusable'],
    [Object.assign(new Error(fixtureMessage), { code: 'NETWORK_OFFLINE' }), 'NETWORK_OFFLINE', 'missingAudio.failure.offline'],
    [toUnreachableErrorIfAll([transport], transport), 'YOUTUBE_UNREACHABLE', 'import.playlist.youtubeUnreachable'],
    [new Error('YouTube timed out ' + fixtureMessage), 'IMPORT_TIMEOUT', 'import.playlist.scanTimedOut'],
  ]) {
    const f = fixture();
    const diagnostic = classifyImportError(error);
    assert.equal(diagnostic.code, expectedCode);
    const scan = f.start();
    f.requests[0].resolve(response(diagnostic.status, { code: diagnostic.code, recovery: fixtureMessage, error: fixtureMessage }));
    await scan;
    assert.equal(f.field.value, URL);
    assert.equal(f.btn.disabled, false);
    assert.equal(f.queued.length, 0);
    assert.equal(f.accountPrompts.length, 0);
    assert.equal(f.progress.at(-1)[0], expectedKey);
    assert.deepEqual(f.toasts.at(-1), [expectedKey, 'warning']);
    assert.deepEqual(f.logs, ['[YouTube] ' + expectedCode]);
    assert.doesNotMatch(JSON.stringify(f.toasts.concat(f.logs)), /private path fixture/);
    const retry = f.start();
    f.requests[1].resolve(response(200, valid([song])));
    await retry;
    assert.equal(f.queued.length, 1);
  }
});

test('unknown scan errors fall back to the generic copy, including other 503 or 504 failures', async () => {
  for (const status of [422, 503, 504]) {
    const f = fixture();
    const scan = f.start();
    f.requests[0].resolve(response(status, { code: '__proto__', error: 'private probe' }));
    await scan;
    assert.equal(f.queued.length, 0);
    assert.equal(f.toasts.at(-1)[0], 'import.playlist.scanUnconfirmed');
    assert.deepEqual(f.logs, ['[YouTube] YOUTUBE_PLAYLIST_SCAN_UNCONFIRMED']);
  }
});
