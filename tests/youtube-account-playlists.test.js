'use strict';

// "My playlists" parsing and request policy against SYNTHETIC responses
// shaped like the publicly documented browse response for the YouTube Music
// library page. Not verified against the live service. No network needed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ytacct-pl-'));
for (const [name, directory] of Object.entries({
  ELITESAND_DATA_DIR: 'data', ELITESAND_LOGS_DIR: 'logs', ELITESAND_DOWNLOADS_DIR: 'downloads',
})) process.env[name] = path.join(runtime, directory);
test.after(() => { require('../server/utils/safe-remove').safeRemove(runtime); });

const { createYouTubeAccount } = require('../server/services/youtube-account');
const playlists = require('../server/services/youtube-account/playlists');

const SAPISID = `sa${crypto.randomBytes(8).toString('hex')}`;
const LOGIN = `li${crypto.randomBytes(8).toString('hex')}`;
const COOKIES = [
  { name: 'SAPISID', value: SAPISID, domain: '.youtube.com', path: '/', secure: true, expires: 0 },
  { name: '__Secure-3PAPISID', value: SAPISID, domain: '.youtube.com', path: '/', secure: true, expires: 0 },
  { name: 'LOGIN_INFO', value: LOGIN, domain: '.youtube.com', path: '/', secure: true, httpOnly: true, expires: 0 },
  { name: 'WWW_ONLY', value: 'w1', domain: 'www.youtube.com', path: '/', expires: 0 },
];

const thumbs = (size) => ({ musicThumbnailRenderer: { thumbnail: { thumbnails: [
  { url: `https://lh3.googleusercontent.com/small=w60-h60`, width: 60, height: 60 },
  { url: `https://lh3.googleusercontent.com/big=w${size}-h${size}`, width: size, height: size },
] } } });
const tile = (browseId, title, subtitle, thumbnailRenderer = thumbs(226)) => ({ musicTwoRowItemRenderer: {
  thumbnailRenderer,
  title: { runs: [{ text: title, navigationEndpoint: { browseEndpoint: { browseId } } }] },
  subtitle: { runs: subtitle.split(/( • )/).map((text) => ({ text })) },
  navigationEndpoint: { browseEndpoint: { browseId, browseEndpointContextSupportedConfigs: {} } },
} });
const createTile = { musicTwoRowItemRenderer: { title: { runs: [{ text: 'New playlist' }] }, navigationEndpoint: { createPlaylistEndpoint: {} } } };
const loggedIn = (value = '1') => ({ serviceTrackingParams: [{ service: 'GFEEDBACK', params: [{ key: 'logged_in', value }] }] });
const library = (items, gridExtra = {}) => ({
  responseContext: loggedIn(),
  contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
    { gridRenderer: { items, ...gridExtra } },
  ] } } } }] } },
});

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const next = responses.shift();
    if (typeof next === 'function') return next(init);
    if (next instanceof Error) throw next;
    if (next instanceof Response) return next;
    return new Response(JSON.stringify(next), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return { impl, calls };
}

async function signedInAccount(fetchImpl) {
  const account = createYouTubeAccount({
    dataDir: fs.mkdtempSync(path.join(runtime, 'acct-')),
    log: null,
    fetchImpl,
    findBrowserImpl: async () => ({ ok: true, kind: 'test', path: '/bin/true' }),
    runSignInFlowImpl: async () => ({ code: 'signed-in', cookies: COOKIES }),
  });
  assert.equal((await account.signIn()).ok, true);
  return account;
}

test('library page + legacy continuation → playlists incl. liked music', async () => {
  const first = library([
    createTile,
    tile('VLLM', 'Liked music', 'Auto playlist'),
    tile('VLPLabcdefghijklmnop1234567890', 'Road trip', 'Playlist • 42 songs'),
    tile('VLRDCLAK5uy_mix', 'Big list', 'Playlist • 1,234 songs', { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://evil.example/x.jpg', width: 999 }] } } }),
    tile('VLSE', 'Episodes for later', 'Auto playlist'),
    tile('MPREb_album', 'An album', 'Album • Artist'),
  ], { continuations: [{ nextContinuationData: { continuation: 'CTOKEN1' } }] });
  const second = { responseContext: loggedIn(), continuationContents: { gridContinuation: { items: [tile('VLPLsecondpage', 'Second page', 'Playlist • 3 songs')] } } };
  const { impl, calls } = fakeFetch([first, second]);
  const account = await signedInAccount(impl);
  const result = await account.listMyPlaylists();
  assert.equal(result.ok, true);
  assert.deepEqual(result.playlists, [
    { id: 'LM', title: 'Liked music', kind: 'liked', trackCount: null, thumbnailUrl: 'https://lh3.googleusercontent.com/big=w226-h226' },
    { id: 'PLabcdefghijklmnop1234567890', title: 'Road trip', kind: 'playlist', trackCount: 42, thumbnailUrl: 'https://lh3.googleusercontent.com/big=w226-h226' },
    { id: 'RDCLAK5uy_mix', title: 'Big list', kind: 'playlist', trackCount: 1234, thumbnailUrl: null },
    { id: 'PLsecondpage', title: 'Second page', kind: 'playlist', trackCount: 3, thumbnailUrl: 'https://lh3.googleusercontent.com/big=w226-h226' },
  ]);

  // The request: only music.youtube.com, no redirects, SAPISID hash, host cookies only.
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.ok(call.url.startsWith('https://music.youtube.com/youtubei/v1/browse?'));
    assert.equal(call.init.method, 'POST');
    assert.equal(call.init.redirect, 'manual');
    assert.equal(call.init.headers.Origin, 'https://music.youtube.com');
    const match = call.init.headers.Authorization.match(/^SAPISIDHASH (\d+)_([0-9a-f]{40}) SAPISID3PHASH \1_([0-9a-f]{40})$/);
    assert.ok(match, 'authorization format');
    const expected = crypto.createHash('sha1').update(`${match[1]} ${SAPISID} https://music.youtube.com`).digest('hex');
    assert.equal(match[2], expected);
    assert.match(call.init.headers.Cookie, new RegExp(`SAPISID=${SAPISID}`));
    assert.match(call.init.headers.Cookie, new RegExp(`LOGIN_INFO=${LOGIN}`));
    assert.doesNotMatch(call.init.headers.Cookie, /WWW_ONLY/);
    assert.equal(call.body.context.client.clientName, 'WEB_REMIX');
    assert.match(call.body.context.client.clientVersion, /^1\.\d{8}\.01\.00$/);
  }
  assert.equal(calls[0].body.browseId, 'FEmusic_liked_playlists');
  assert.match(calls[1].url, /ctoken=CTOKEN1&continuation=CTOKEN1&type=next/);
  assert.equal(typeof (await account.status()).lastCheckedAt, 'number');
});

test('newer continuation shape (continuationItemRenderer) is followed', async () => {
  const first = library([tile('VLPLone', 'One', 'Playlist • 1 song'), { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'NEXT2' } } } }]);
  const second = { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [tile('VLPLtwo', 'Two', 'Playlist • 2 songs')] } }] };
  const { impl, calls } = fakeFetch([first, second]);
  const result = await (await signedInAccount(impl)).listMyPlaylists();
  assert.deepEqual(result.playlists.map((p) => p.id), ['LM', 'PLone', 'PLtwo']);
  assert.equal(result.playlists[0].title, null, 'liked music is always listed, title left to the UI');
  assert.equal(result.playlists[1].trackCount, 1);
  assert.equal(calls[1].body.continuation, 'NEXT2');
});

test('page limit: stops after the cap and says partial', () => {
  const loop = library([tile('VLPLx', 'x', 'Playlist')], { continuations: [{ nextContinuationData: { continuation: 'AGAIN' } }] });
  const again = { continuationContents: { gridContinuation: { items: [], continuations: [{ nextContinuationData: { continuation: 'AGAIN' } }] } } };
  const { impl, calls } = fakeFetch([loop, ...Array(20).fill(null).map(() => again)]);
  return playlists.fetchLibraryPlaylists({ cookies: COOKIES, fetchImpl: impl, maxPages: 4 }).then((result) => {
    assert.equal(result.ok, true);
    assert.equal(result.partial, true);
    assert.equal(calls.length, 4);
  });
});

test('logged_in=0, 401 and 403 flip the status to session-expired', async () => {
  for (const response of [{ ...library([]), responseContext: loggedIn('0') }, new Response('', { status: 401 }), new Response('', { status: 403 })]) {
    const { impl } = fakeFetch([response]);
    const account = await signedInAccount(impl);
    assert.deepEqual(await account.listMyPlaylists(), { ok: false, code: 'session-expired' });
    const status = await account.status();
    assert.equal(status.signedIn, false);
    assert.equal(status.code, 'session-expired');
    assert.deepEqual(await account.cookieArgsFor(async (args, info) => info), { signedIn: false, code: 'session-expired' });
  }
});

test('error mapping and no tight retries', async () => {
  const cases = [
    [new Response('', { status: 429 }), 'rate-limited'],
    [new Response('', { status: 503 }), 'service-unavailable'],
    [new Response(null, { status: 302, headers: { Location: 'https://accounts.google.com/' } }), 'unexpected-response'],
    [new Response('<html>not json</html>', { status: 200 }), 'unexpected-response'],
    [new TypeError('fetch failed'), 'network-error'],
  ];
  for (const [response, code] of cases) {
    const { impl, calls } = fakeFetch([response, library([tile('VLPLok', 'ok', 'Playlist')])]);
    const account = await signedInAccount(impl);
    const result = await account.listMyPlaylists();
    assert.equal(result.code, code);
    // An immediate second call is refused locally instead of hitting the service again.
    const again = await account.listMyPlaylists();
    assert.equal(again.code, 'cooling-down');
    assert.equal(again.lastCode, code);
    assert.ok(again.retryAfterMs > 0);
    assert.equal(calls.length, 1);
    assert.equal((await account.status()).signedIn, true, `${code} does not sign the user out`);
  }
});

test('hard timeout and response size cap', async () => {
  const hang = (init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const { impl } = fakeFetch([hang]);
  const started = Date.now();
  const result = await playlists.fetchLibraryPlaylists({ cookies: COOKIES, fetchImpl: impl, timeoutMs: 1000 });
  assert.equal(result.code, 'timed-out');
  assert.ok(Date.now() - started < 3000);

  const big = new Response('x'.repeat(9 * 1024 * 1024), { status: 200 });
  const { impl: bigImpl } = fakeFetch([big]);
  const tooBig = await playlists.fetchLibraryPlaylists({ cookies: COOKIES, fetchImpl: bigImpl });
  assert.deepEqual(tooBig, { ok: false, code: 'unexpected-response', diagnostic: { body: 'too-large' } });
});

test('unknown shapes: stable code + structure-only diagnostic (no titles, ids, cookies)', async () => {
  const secretTitle = 'My Private Playlist Name';
  const odd = {
    responseContext: loggedIn(),
    contents: { brandNewLayoutRenderer: { items: [{ title: secretTitle, playlistId: 'PLsecretid123', PLsecretKey: { v: SAPISID }, Secret: 1 }] } },
  };
  const { impl } = fakeFetch([odd]);
  const result = await (await signedInAccount(impl)).listMyPlaylists();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'unexpected-response');
  assert.equal(result.diagnostic.stage, 'library');
  const text = JSON.stringify(result.diagnostic);
  for (const leak of [secretTitle, 'PLsecretid123', 'PLsecretKey', SAPISID, 'Secret']) assert.equal(text.includes(leak), false, leak);
  assert.match(text, /brandNewLayoutRenderer/);
  assert.match(text, /"title":"string"/);

  // Grid found but the item shape changed: also reported, with the item's shape.
  const moved = library([{ musicTwoRowItemRenderer: { title: { runs: [{ text: secretTitle }] }, navigation: { browse: 'VLPLsecretid123' } } }]);
  const { impl: impl2 } = fakeFetch([moved]);
  const itemResult = await playlists.fetchLibraryPlaylists({ cookies: COOKIES, fetchImpl: impl2 });
  assert.equal(itemResult.code, 'unexpected-response');
  assert.equal(itemResult.diagnostic.stage, 'item');
  assert.equal(JSON.stringify(itemResult).includes(secretTitle), false);
  assert.equal(JSON.stringify(itemResult).includes('PLsecretid123'), false);

  // A library with only the "New playlist" tile is legitimately empty.
  const { impl: impl3 } = fakeFetch([library([createTile])]);
  const empty = await playlists.fetchLibraryPlaylists({ cookies: COOKIES, fetchImpl: impl3 });
  assert.deepEqual(empty, { ok: true, playlists: [{ id: 'LM', title: null, kind: 'liked', trackCount: null, thumbnailUrl: null }] });
});

test('parser tolerates junk values without throwing', () => {
  for (const junk of [null, 1, 'x', [], {}, { contents: null }, { contents: { singleColumnBrowseResultsRenderer: { tabs: 'x' } } },
    { contents: { singleColumnBrowseResultsRenderer: { tabs: [null, { tabRenderer: { content: { sectionListRenderer: { contents: [null, 5, { gridRenderer: { items: [null, 'x', { musicTwoRowItemRenderer: null }] } }] } } } }] } } }]) {
    assert.doesNotThrow(() => playlists.extractLibraryPage(junk));
    assert.doesNotThrow(() => playlists.extractContinuationPage(junk));
    assert.doesNotThrow(() => playlists.describeShape(junk));
    assert.doesNotThrow(() => playlists.parseItem(junk));
  }
  assert.equal(playlists.parseItem(tile('VLPL<script>', 'x', '')), null, 'odd ids are refused');
  assert.equal(playlists.parseItem(tile('VLPLok', '', '')), null, 'untitled non-liked lists are refused');
});

test('signed out or no SAPISID: no request is made', async () => {
  let called = 0;
  const account = createYouTubeAccount({ dataDir: fs.mkdtempSync(path.join(runtime, 'out-')), log: null, fetchImpl: async () => { called += 1; } });
  assert.deepEqual(await account.listMyPlaylists(), { ok: false, code: 'signed-out' });
  const noKey = await playlists.fetchLibraryPlaylists({ cookies: COOKIES.filter((c) => !/APISID/.test(c.name)), fetchImpl: async () => { called += 1; } });
  assert.equal(noKey.code, 'session-expired');
  assert.equal(called, 0);
});

test('concurrent calls share one request', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { impl, calls } = fakeFetch([async () => { await gate; return new Response(JSON.stringify(library([tile('VLPLa', 'a', 'Playlist')])), { status: 200 }); }]);
  const account = await signedInAccount(impl);
  const both = Promise.all([account.listMyPlaylists(), account.listMyPlaylists()]);
  await new Promise((r) => setTimeout(r, 20));
  release();
  const [a, b] = await both;
  assert.deepEqual(a, b);
  assert.equal(calls.length, 1);
});
