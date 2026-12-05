'use strict';

/**
 * Cookie handling for the YouTube account session.
 *
 * These cookies can act as the user's Google account on YouTube. Every
 * function here returns new plain objects and never logs or stringifies
 * values. Anything that does not look like an ordinary cookie is dropped
 * instead of being "fixed": a tab or newline in a value would otherwise let
 * one cookie inject extra lines into the Netscape file yt-dlp reads.
 */

const MAX_COOKIES = 200;
const MAX_VALUE_LENGTH = 4096;
const NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,256}$/;
// Printable ASCII without whitespace or ';' (the Cookie header separator).
const VALUE_PATTERN = /^[\x21-\x3A\x3C-\x7E]*$/;
const PATH_PATTERN = /^\/[\x21-\x7E]{0,1023}$/;
const DOMAIN_PATTERN = /^\.?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

const SIGNED_IN_API_COOKIES = Object.freeze(['SAPISID', '__Secure-3PAPISID']);
const SIGNED_IN_LOGIN_COOKIE = 'LOGIN_INFO';
const MUSIC_HOST = 'music.youtube.com';

function bareDomain(domain) {
  return String(domain || '').trim().toLowerCase().replace(/^\./, '');
}

// youtube.com itself or any subdomain of it. "notyoutube.com" and
// "youtube.com.evil.example" are rejected.
function isYouTubeCookieDomain(domain) {
  const bare = bareDomain(domain);
  return bare === 'youtube.com' || bare.endsWith('.youtube.com');
}

function normalizeCookie(raw, domainFilter) {
  if (!raw || typeof raw !== 'object') return null;
  const { name, value } = raw;
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) return null;
  if (typeof value !== 'string' || value.length > MAX_VALUE_LENGTH || !VALUE_PATTERN.test(value)) return null;
  const domain = String(raw.domain || '').trim().toLowerCase();
  if (!DOMAIN_PATTERN.test(domain)) return null;
  let allowed = false;
  try { allowed = domainFilter(domain) === true; } catch (_) { allowed = false; }
  if (!allowed) return null;
  // Partitioned (CHIPS) cookies belong to a different top-level site.
  if (raw.partitionKey) return null;
  const cookiePath = raw.path == null || raw.path === '' ? '/' : String(raw.path);
  if (!PATH_PATTERN.test(cookiePath)) return null;
  const expiresNumber = Number(raw.expires);
  const expires = Number.isFinite(expiresNumber) && expiresNumber > 0 ? Math.floor(expiresNumber) : 0;
  return {
    name,
    value,
    domain,
    path: cookiePath,
    secure: raw.secure === true,
    httpOnly: raw.httpOnly === true,
    expires, // seconds since epoch, 0 = session cookie
  };
}

/** Keep only well-formed cookies that pass the domain filter. */
function filterCookies(list, domainFilter = isYouTubeCookieDomain) {
  if (!Array.isArray(list)) return [];
  const byKey = new Map();
  for (const raw of list) {
    const cookie = normalizeCookie(raw, domainFilter);
    if (!cookie) continue;
    byKey.set(cookieKey(cookie), cookie);
    if (byKey.size >= MAX_COOKIES) break;
  }
  return [...byKey.values()];
}

function cookieKey(cookie) {
  return `${cookie.name}\u0000${bareDomain(cookie.domain)}\u0000${cookie.path}`;
}

function isExpired(cookie, nowMs = Date.now()) {
  return cookie.expires > 0 && cookie.expires * 1000 <= nowMs;
}

function liveCookies(cookies, nowMs = Date.now()) {
  return (Array.isArray(cookies) ? cookies : []).filter((cookie) => !isExpired(cookie, nowMs));
}

function hasSignedInMarkers(cookies, nowMs = Date.now()) {
  const names = new Set(liveCookies(cookies, nowMs).filter((c) => isYouTubeCookieDomain(c.domain)).map((c) => c.name));
  return names.has(SIGNED_IN_LOGIN_COOKIE) && SIGNED_IN_API_COOKIES.some((name) => names.has(name));
}

function urlHost(value) {
  try { return new URL(String(value)).hostname.toLowerCase(); } catch (_) { return ''; }
}

/**
 * Default "signed in" predicate for the sign-in window: the youtube.com
 * cookies carry the signed-in markers AND a window has reached YouTube Music.
 */
function defaultSignedInPredicate({ cookies, pageUrls }) {
  const onMusic = (Array.isArray(pageUrls) ? pageUrls : []).some((url) => urlHost(url) === MUSIC_HOST);
  return onMusic && hasSignedInMarkers(cookies);
}

/**
 * Refresh an existing set with cookies read back (e.g. from yt-dlp). Values
 * are updated and new cookies added, but nothing is ever removed here: a
 * half-written or truncated file must not be able to wipe a session.
 */
function mergeCookies(existing, refreshed) {
  const byKey = new Map((existing || []).map((cookie) => [cookieKey(cookie), cookie]));
  for (const cookie of refreshed || []) {
    if (byKey.size >= MAX_COOKIES && !byKey.has(cookieKey(cookie))) continue;
    byKey.set(cookieKey(cookie), cookie);
  }
  return [...byKey.values()];
}

function sameCookies(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const map = new Map(a.map((cookie) => [cookieKey(cookie), cookie]));
  return b.every((cookie) => {
    const other = map.get(cookieKey(cookie));
    return other && other.value === cookie.value && other.expires === cookie.expires
      && other.secure === cookie.secure && other.httpOnly === cookie.httpOnly;
  });
}

// ─── Netscape cookies.txt (the format yt-dlp's --cookies reads and rewrites) ───

const NETSCAPE_HEADER = '# Netscape HTTP Cookie File';
const HTTP_ONLY_PREFIX = '#HttpOnly_';

function toNetscape(cookies) {
  const lines = [NETSCAPE_HEADER, '# Generated for a single yt-dlp run; deleted afterwards.', ''];
  for (const cookie of cookies || []) {
    // Re-validate: this function writes a file another program parses.
    const safe = normalizeCookie(cookie, () => true);
    if (!safe) continue;
    const includeSubdomains = safe.domain.startsWith('.');
    lines.push([
      (safe.httpOnly ? HTTP_ONLY_PREFIX : '') + safe.domain,
      includeSubdomains ? 'TRUE' : 'FALSE',
      safe.path,
      safe.secure ? 'TRUE' : 'FALSE',
      String(safe.expires),
      safe.name,
      safe.value,
    ].join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

function parseNetscape(text, domainFilter = isYouTubeCookieDomain) {
  const result = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    let line = rawLine;
    let httpOnly = false;
    if (line.startsWith(HTTP_ONLY_PREFIX)) { httpOnly = true; line = line.slice(HTTP_ONLY_PREFIX.length); }
    if (!line.trim() || line.startsWith('#')) continue;
    const fields = line.split('\t');
    if (fields.length !== 7) continue;
    const [domain, , cookiePath, secure, expires, name, value] = fields;
    result.push({ domain, path: cookiePath, secure: secure === 'TRUE', httpOnly, expires: Number(expires), name, value });
    if (result.length > MAX_COOKIES * 4) break;
  }
  return filterCookies(result, domainFilter);
}

// ─── Cookie header for a request to one host ───

function domainMatches(cookieDomain, host) {
  const bare = bareDomain(cookieDomain);
  if (!bare) return false;
  if (cookieDomain.startsWith('.')) return host === bare || host.endsWith(`.${bare}`);
  return host === bare;
}

function cookieHeaderFor(cookies, host, nowMs = Date.now()) {
  const target = String(host || '').toLowerCase();
  return liveCookies(cookies, nowMs)
    .filter((cookie) => domainMatches(cookie.domain, target) && cookie.path === '/')
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
}

function cookieValue(cookies, name, host, nowMs = Date.now()) {
  const match = liveCookies(cookies, nowMs).find((cookie) => cookie.name === name && domainMatches(cookie.domain, host));
  return match ? match.value : '';
}

module.exports = {
  MAX_COOKIES,
  MUSIC_HOST,
  isYouTubeCookieDomain,
  filterCookies,
  mergeCookies,
  sameCookies,
  liveCookies,
  hasSignedInMarkers,
  defaultSignedInPredicate,
  toNetscape,
  parseNetscape,
  cookieHeaderFor,
  cookieValue,
};
