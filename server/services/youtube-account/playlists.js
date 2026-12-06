'use strict';

/**
 * "My playlists" from the signed-in session.
 *
 * Calls the YouTube Music web client's own browse endpoint for the library
 * playlist page (browseId FEmusic_liked_playlists) with the SAPISID-hash
 * Authorization header the web client sends. The request goes only to
 * https://music.youtube.com (no redirects followed), carries only cookies that
 * match that host, and has one hard deadline for all pages together.
 *
 * UNVERIFIED against the live service: the response paths below follow the
 * publicly documented shape of this endpoint. Anything else yields
 * code 'unexpected-response' plus a structure-only diagnostic (key names and
 * value types; never titles, ids, URLs or cookies).
 */

const crypto = require('crypto');
const { cookieHeaderFor, cookieValue, MUSIC_HOST } = require('./cookies');
const { CODES } = require('./codes');

const ORIGIN = `https://${MUSIC_HOST}`;
const BROWSE_URL = `${ORIGIN}/youtubei/v1/browse?prettyPrint=false`;
const LIBRARY_BROWSE_ID = 'FEmusic_liked_playlists';
const LIKED_MUSIC_ID = 'LM';
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_PAGES = 10;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_PLAYLISTS = 1000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const THUMBNAIL_HOSTS = [/^lh\d\.googleusercontent\.com$/, /^yt\d\.ggpht\.com$/, /^i\d?\.ytimg\.com$/, /^[a-z0-9-]+\.googleusercontent\.com$/];
const ID_PATTERN = /^[A-Za-z0-9_-]{2,80}$/;
// Library entries that are not music playlists (podcast "Episodes for later").
const SKIPPED_IDS = new Set(['SE']);

function clientVersion(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `1.${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}.01.00`;
}

function sapisidHash(value, timestampSeconds, origin = ORIGIN) {
  return crypto.createHash('sha1').update(`${timestampSeconds} ${value} ${origin}`).digest('hex');
}

/** Authorization header value, or '' when the session has no SAPISID. */
function buildAuthorization(cookies, nowMs = Date.now()) {
  const ts = Math.floor(nowMs / 1000);
  const sapisid = cookieValue(cookies, 'SAPISID', MUSIC_HOST, nowMs) || cookieValue(cookies, '__Secure-3PAPISID', MUSIC_HOST, nowMs);
  if (!sapisid) return '';
  const parts = [`SAPISIDHASH ${ts}_${sapisidHash(sapisid, ts)}`];
  const p1 = cookieValue(cookies, '__Secure-1PAPISID', MUSIC_HOST, nowMs);
  if (p1) parts.push(`SAPISID1PHASH ${ts}_${sapisidHash(p1, ts)}`);
  const p3 = cookieValue(cookies, '__Secure-3PAPISID', MUSIC_HOST, nowMs);
  if (p3) parts.push(`SAPISID3PHASH ${ts}_${sapisidHash(p3, ts)}`);
  return parts.join(' ');
}

// ─── Structure-only diagnostic ───

// Response field names are lowerCamelCase without digits; anything else
// (which could be an id or a title used as a key) is masked.
const SAFE_KEY = /^[a-z][a-zA-Z]{0,39}$/;

function describeShape(value, depth = 0) {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    if (depth >= 6) return `array(${value.length})`;
    return { type: 'array', length: value.length, first: value.length ? describeShape(value[0], depth + 1) : null };
  }
  if (typeof value === 'object') {
    if (depth >= 6) return 'object';
    const out = {};
    const keys = Object.keys(value);
    for (const key of keys.slice(0, 25)) {
      // Field names only; anything that could be an id used as a key is masked.
      const safe = SAFE_KEY.test(key) ? key : '<key>';
      out[safe] = describeShape(value[key], depth + 1);
    }
    if (keys.length > 25) out['<more>'] = keys.length - 25;
    return out;
  }
  return typeof value;
}

// ─── Parsing ───

const asArray = (value) => (Array.isArray(value) ? value : []);
const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : null);

function runsText(textObject) {
  const object = asObject(textObject);
  if (!object) return '';
  if (typeof object.simpleText === 'string') return object.simpleText;
  return asArray(object.runs).map((run) => (asObject(run) && typeof run.text === 'string' ? run.text : '')).join('');
}

function parseTrackCount(subtitle) {
  const match = String(subtitle || '').match(/(\d[\d,.]*)\s*(?:songs?|tracks?)\b/i);
  if (!match) return null;
  const number = Number(match[1].replace(/[,.]/g, ''));
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function pickThumbnail(list) {
  let best = null;
  for (const entry of asArray(list)) {
    const object = asObject(entry);
    if (!object || typeof object.url !== 'string') continue;
    let url = object.url.startsWith('//') ? `https:${object.url}` : object.url;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) continue;
      if (!THUMBNAIL_HOSTS.some((pattern) => pattern.test(parsed.hostname))) continue;
      url = parsed.toString();
    } catch (_) { continue; }
    const width = Number(object.width) || 0;
    if (!best || width > best.width) best = { url, width };
  }
  return best ? best.url : null;
}

function playlistIdFrom(browseId) {
  if (typeof browseId !== 'string' || !browseId.startsWith('VL')) return null;
  const id = browseId.slice(2);
  return ID_PATTERN.test(id) && !SKIPPED_IDS.has(id) ? id : null;
}

function parseItem(raw) {
  const item = asObject(raw);
  if (!item) return null;
  let browseId; let title; let subtitle; let thumbnails;
  const two = asObject(item.musicTwoRowItemRenderer);
  const row = asObject(item.musicResponsiveListItemRenderer);
  if (two) {
    browseId = two.navigationEndpoint?.browseEndpoint?.browseId;
    title = runsText(two.title);
    subtitle = runsText(two.subtitle);
    thumbnails = two.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails;
  } else if (row) {
    const columns = asArray(row.flexColumns).map((column) => asObject(column)?.musicResponsiveListItemFlexColumnRenderer?.text);
    browseId = row.navigationEndpoint?.browseEndpoint?.browseId
      ?? asArray(asObject(columns[0])?.runs)[0]?.navigationEndpoint?.browseEndpoint?.browseId;
    title = runsText(columns[0]);
    subtitle = columns.slice(1).map(runsText).join(' • ');
    thumbnails = row.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails;
  } else {
    return null;
  }
  const id = playlistIdFrom(browseId);
  if (!id) return null;
  const cleanTitle = String(title || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200);
  if (!cleanTitle && id !== LIKED_MUSIC_ID) return null;
  return {
    id,
    title: cleanTitle || null,
    kind: id === LIKED_MUSIC_ID ? 'liked' : 'playlist',
    trackCount: parseTrackCount(subtitle),
    thumbnailUrl: pickThumbnail(thumbnails),
  };
}

function continuationFrom(holder) {
  const first = asObject(asArray(asObject(holder)?.continuations)[0]);
  const token = first?.nextContinuationData?.continuation;
  return typeof token === 'string' && token.length <= 4096 ? { kind: 'legacy', token } : null;
}

function splitItems(list) {
  const items = [];
  let continuation = null;
  for (const entry of asArray(list)) {
    const token = asObject(entry)?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
    if (typeof token === 'string' && token.length <= 4096) continuation = { kind: 'command', token };
    else items.push(entry);
  }
  return { items, continuation };
}

/** First page. @returns {{items:any[], continuation:object|null} | null} null = unknown shape */
function extractLibraryPage(json) {
  const root = asObject(json);
  const contents = asObject(root?.contents);
  const browse = asObject(contents?.singleColumnBrowseResultsRenderer) || asObject(contents?.twoColumnBrowseResultsRenderer);
  if (!browse) return null;
  const sectionLists = [];
  for (const tab of asArray(browse.tabs)) {
    const list = asObject(tab)?.tabRenderer?.content?.sectionListRenderer;
    if (asObject(list)) sectionLists.push(list);
  }
  const secondary = asObject(browse.secondaryContents)?.sectionListRenderer;
  if (asObject(secondary)) sectionLists.push(secondary);

  let found = false;
  const items = [];
  let continuation = null;
  const takeGrid = (grid) => {
    if (!asObject(grid) || !Array.isArray(grid.items)) return;
    found = true;
    const split = splitItems(grid.items);
    items.push(...split.items);
    continuation ||= split.continuation || continuationFrom(grid);
  };
  const takeShelf = (shelf) => {
    if (!asObject(shelf) || !Array.isArray(shelf.contents)) return;
    found = true;
    const split = splitItems(shelf.contents);
    items.push(...split.items);
    continuation ||= split.continuation || continuationFrom(shelf);
  };
  for (const list of sectionLists) {
    for (const section of asArray(list.contents)) {
      const object = asObject(section);
      if (!object) continue;
      takeGrid(object.gridRenderer);
      takeShelf(object.musicShelfRenderer);
      for (const inner of asArray(object.itemSectionRenderer?.contents)) {
        takeGrid(asObject(inner)?.gridRenderer);
        takeShelf(asObject(inner)?.musicShelfRenderer);
      }
    }
  }
  return found ? { items, continuation } : null;
}

/** Follow-up page. @returns {{items:any[], continuation:object|null} | null} */
function extractContinuationPage(json) {
  const root = asObject(json);
  const legacy = asObject(root?.continuationContents);
  const holder = asObject(legacy?.gridContinuation) || asObject(legacy?.musicShelfContinuation);
  if (holder) {
    const split = splitItems(holder.items || holder.contents);
    return { items: split.items, continuation: split.continuation || continuationFrom(holder) };
  }
  for (const action of asArray(root?.onResponseReceivedActions)) {
    const list = asObject(action)?.appendContinuationItemsAction?.continuationItems;
    if (Array.isArray(list)) return splitItems(list);
  }
  return null;
}

/** true / false / null (= the response does not say). */
function loggedInFlag(json) {
  for (const service of asArray(asObject(json)?.responseContext?.serviceTrackingParams)) {
    for (const param of asArray(asObject(service)?.params)) {
      if (asObject(param)?.key === 'logged_in') return param.value === '1';
    }
  }
  return null;
}

/** Parse all collected raw items into the public list. LM is always present. */
function toPlaylists(rawItems) {
  const byId = new Map();
  for (const raw of rawItems) {
    const parsed = parseItem(raw);
    if (parsed && !byId.has(parsed.id)) byId.set(parsed.id, parsed);
    if (byId.size >= MAX_PLAYLISTS) break;
  }
  const playlists = [...byId.values()];
  if (!byId.has(LIKED_MUSIC_ID)) {
    playlists.unshift({ id: LIKED_MUSIC_ID, title: null, kind: 'liked', trackCount: null, thumbnailUrl: null });
  }
  return playlists;
}

// ─── Network ───

async function readCapped(response) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) throw Object.assign(new Error('response too large'), { code: 'too-large' });
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      try { await reader.cancel(); } catch (_) { /* ignore */ }
      throw Object.assign(new Error('response too large'), { code: 'too-large' });
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function postBrowse({ cookies, body, query = '', fetchImpl, signal, nowMs }) {
  const authorization = buildAuthorization(cookies, nowMs);
  const cookieHeader = cookieHeaderFor(cookies, MUSIC_HOST, nowMs);
  if (!authorization || !cookieHeader) return { ok: false, code: CODES.SESSION_EXPIRED };
  let response;
  try {
    response = await fetchImpl(`${BROWSE_URL}${query}`, {
      method: 'POST',
      redirect: 'manual',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: ORIGIN,
        'X-Origin': ORIGIN,
        Referer: `${ORIGIN}/`,
        'X-Goog-AuthUser': '0',
        'User-Agent': USER_AGENT,
        Authorization: authorization,
        Cookie: cookieHeader,
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    return { ok: false, code: signal?.aborted ? CODES.TIMED_OUT : CODES.NETWORK_ERROR };
  }
  const status = Number(response.status) || 0;
  if (status === 401 || status === 403) return { ok: false, code: CODES.SESSION_EXPIRED };
  if (status === 429) return { ok: false, code: CODES.RATE_LIMITED };
  if (status >= 500) return { ok: false, code: CODES.SERVICE_UNAVAILABLE };
  if (status < 200 || status >= 300) return { ok: false, code: CODES.UNEXPECTED_RESPONSE, diagnostic: { httpStatus: status } };
  let text;
  try { text = await readCapped(response); } catch (error) {
    if (signal?.aborted) return { ok: false, code: CODES.TIMED_OUT };
    return { ok: false, code: error?.code === 'too-large' ? CODES.UNEXPECTED_RESPONSE : CODES.NETWORK_ERROR, diagnostic: error?.code === 'too-large' ? { body: 'too-large' } : undefined };
  }
  try {
    return { ok: true, json: JSON.parse(text) };
  } catch (_) {
    return { ok: false, code: CODES.UNEXPECTED_RESPONSE, diagnostic: { body: 'not-json', bytes: Buffer.byteLength(text) } };
  }
}

/**
 * @returns {Promise<{ok:true, playlists:object[], partial?:boolean} | {ok:false, code:string, diagnostic?:object}>}
 * Never throws. One request per page, sequential, no retries.
 */
async function fetchLibraryPlaylists({
  cookies,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal = null,
  maxPages = MAX_PAGES,
  now = () => Date.now(),
} = {}) {
  if (typeof fetchImpl !== 'function') return { ok: false, code: CODES.NETWORK_ERROR };
  // A plain (ref'd) timer, unlike AbortSignal.timeout(), always fires.
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), Math.max(1000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
  const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  const context = { client: { clientName: 'WEB_REMIX', clientVersion: clientVersion(new Date(now())), hl: 'en' } };
  try {
    const first = await postBrowse({ cookies, body: { context, browseId: LIBRARY_BROWSE_ID }, fetchImpl, signal: combined, nowMs: now() });
    if (!first.ok) return first;
    if (loggedInFlag(first.json) === false) return { ok: false, code: CODES.SESSION_EXPIRED };
    const page = extractLibraryPage(first.json);
    if (!page) return { ok: false, code: CODES.UNEXPECTED_RESPONSE, diagnostic: { stage: 'library', shape: describeShape(first.json) } };
    const rawItems = [...page.items];
    let continuation = page.continuation;
    let partial = false;
    for (let pages = 1; continuation && pages < maxPages; pages += 1) {
      const request = continuation.kind === 'legacy'
        ? { body: { context }, query: `&ctoken=${encodeURIComponent(continuation.token)}&continuation=${encodeURIComponent(continuation.token)}&type=next` }
        : { body: { context, continuation: continuation.token }, query: '' };
      const next = await postBrowse({ cookies, ...request, fetchImpl, signal: combined, nowMs: now() });
      if (!next.ok) {
        if (next.code === CODES.SESSION_EXPIRED) return next;
        partial = true; break; // keep what we have; no retry
      }
      const more = extractContinuationPage(next.json);
      if (!more) { partial = true; break; }
      rawItems.push(...more.items);
      continuation = more.continuation;
    }
    if (continuation) partial = true;
    const playlists = toPlaylists(rawItems);
    const realItems = rawItems.filter((raw) => asObject(raw) && (raw.musicTwoRowItemRenderer || raw.musicResponsiveListItemRenderer));
    // Items were present but none parsed: the item shape changed.
    if (realItems.length > 0 && !realItems.some((raw) => parseItem(raw))) {
      // Legitimately empty only when every tile is positively the "new playlist" button.
      const onlyCreateTiles = realItems.every((raw) => {
        const endpoint = (raw.musicTwoRowItemRenderer || raw.musicResponsiveListItemRenderer)?.navigationEndpoint;
        return endpoint?.createPlaylistEndpoint || SKIPPED_IDS.has(String(endpoint?.browseEndpoint?.browseId || '').slice(2));
      });
      if (!onlyCreateTiles) return { ok: false, code: CODES.UNEXPECTED_RESPONSE, diagnostic: { stage: 'item', shape: describeShape(realItems[0]) } };
    }
    return partial ? { ok: true, playlists, partial: true } : { ok: true, playlists };
  } catch (_) {
    return { ok: false, code: combined.aborted ? CODES.TIMED_OUT : CODES.INTERNAL_ERROR };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  BROWSE_URL,
  THUMBNAIL_HOSTS,
  LIBRARY_BROWSE_ID,
  LIKED_MUSIC_ID,
  fetchLibraryPlaylists,
  buildAuthorization,
  sapisidHash,
  clientVersion,
  describeShape,
  extractLibraryPage,
  extractContinuationPage,
  parseItem,
  toPlaylists,
  loggedInFlag,
};
