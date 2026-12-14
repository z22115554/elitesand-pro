'use strict';

/**
 * YouTube Music account for player mode (optional; everything degrades to
 * anonymous use and pasted playlist links).
 *
 * Public interface — every method resolves, none throws into the caller
 * (cookieArgsFor rethrows only the caller's own `run` error):
 *
 *   status({ verify })        -> { signedIn, browserAvailable, lastCheckedAt, code, protection, signInInProgress }
 *   signIn({ timeoutMs, signal, onEvent })
 *                             -> { ok:true, code:'signed-in', stored, protection }
 *                              | { ok:false, code: cancelled|timed-out|browser-missing|browser-failed-to-start|
 *                                                 protocol-error|in-progress|storage-insecure|internal-error, reason? }
 *   cancelSignIn()            -> { ok:true, wasRunning }
 *   signOut()                 -> { ok:true, code:'signed-out' } | { ok:false, code:'sign-out-incomplete' }
 *   cookieArgsFor(run)        -> run(['--cookies', file], { signedIn:true }) or run([], { signedIn:false, code })
 *   listMyPlaylists({ signal, timeoutMs })
 *                             -> { ok:true, playlists:[{ id, title, kind, trackCount, thumbnailUrl }], partial? }
 *                              | { ok:false, code, diagnostic?, retryAfterMs? }
 *   markSessionExpired()      -> for callers that see yt-dlp reject the session
 *
 * Nothing here emits socket events, touches playback, or logs anything but
 * result codes. Cookie values exist only in this closure, the session file
 * and the per-run cookies.txt.
 */

const fs = require('fs');
const path = require('path');
const { safeRemove } = require('../../utils/safe-remove');
const { CODES } = require('./codes');
const { findBrowser } = require('./browser-locator');
const { runSignInFlow, closeLeftoverBrowser } = require('./sign-in-flow');
const { createSessionStore } = require('./session-store');
const { withCookieFile, sweepStale } = require('./ytdlp-cookie-file');
const { fetchLibraryPlaylists } = require('./playlists');
const {
  filterCookies, mergeCookies, sameCookies, isYouTubeCookieDomain, defaultSignedInPredicate,
} = require('./cookies');

const ACCOUNT_DIR_NAME = 'youtube-account';
const PROFILE_DIR_NAME = 'browser-profile';
const BROWSER_CACHE_MS = 60 * 1000;
const FAILURE_COOLDOWN_MS = 15 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 120 * 1000;

function defaultLogger() {
  try { return require('../../utils/logger').createLogger('YouTubeAccount'); } catch (_) { return null; }
}

function createYouTubeAccount({
  dataDir = null,
  encrypt = null,
  decrypt = null,
  log = defaultLogger(),
  fetchImpl = globalThis.fetch,
  findBrowserImpl = findBrowser,
  runSignInFlowImpl = runSignInFlow,
  platform = process.platform,
  env = process.env,
  now = () => Date.now(),
  // Test hooks for driving the real flow against a local page (startUrl,
  // isSignedIn, executablePath, headless + testNoSandbox, poll
  // timings). Construction-time only: signIn() itself accepts nothing that
  // changes where the window goes or which cookies are kept, so a route
  // handler cannot forward request data into them.
  cookieDomainFilter = isYouTubeCookieDomain,
  signInDefaults = {},
} = {}) {
  const baseDir = dataDir || require('../../utils/app-paths').dataDir;
  const accountDir = path.join(baseDir, ACCOUNT_DIR_NAME);
  const profileDir = path.join(accountDir, PROFILE_DIR_NAME);
  const store = createSessionStore({ accountDir, encrypt, decrypt, cookieDomainFilter, platform, env });

  let cookies = null;
  let generation = 0;
  let code = null;
  let lastCheckedAt = null;
  let loading = null;
  let activeFlow = null;
  let saveChain = Promise.resolve();
  let browserCache = null;
  let playlistsInFlight = null;
  let cooldownUntil = 0;
  let cooldownCode = null;

  const note = (level, message) => { try { log?.[level]?.(message); } catch (_) { /* logging is optional */ } };

  function ensureLoaded() {
    loading ||= (async () => {
      try { sweepStale(accountDir); } catch (_) { /* best effort */ }
      // Close a sign-in browser leaked by a hard-killed earlier run, so its
      // debugging port does not outlive us.
      try {
        if (await closeLeftoverBrowser(profileDir) === 'closed') note('warn', 'closed a leftover sign-in browser');
      } catch (_) { /* best effort */ }
      try {
        const loaded = await store.load();
        if (loaded.state === 'signed-in') {
          cookies = loaded.cookies;
          if (loaded.needsUpgrade) queueSave();
        } else if (loaded.state === 'locked') {
          code = CODES.STORAGE_LOCKED;
        } else if (loaded.state === 'insecure') {
          code = CODES.STORAGE_INSECURE;
        }
        if (loaded.state !== 'none' && loaded.state !== 'signed-in') note('warn', `stored session not used: ${loaded.state}`);
      } catch (_) {
        code = CODES.STORAGE_FAILED;
      }
    })();
    return loading;
  }

  function queueSave() {
    const expected = generation;
    const snapshot = cookies;
    saveChain = saveChain.then(async () => {
      if (expected !== generation || !snapshot) return { ok: false, code: 'superseded' };
      const result = await store.save(snapshot);
      if (!result.ok) note('warn', `session not stored: ${result.code}`);
      return result;
    }).catch(() => ({ ok: false, code: CODES.STORAGE_FAILED }));
    return saveChain;
  }

  async function browserAvailable() {
    const at = now();
    if (browserCache && at - browserCache.at < BROWSER_CACHE_MS) return browserCache.result;
    const result = await findBrowserImpl({ platform, env });
    browserCache = { at, result };
    return result;
  }

  function expireSession() {
    generation += 1;
    cookies = null;
    code = CODES.SESSION_EXPIRED;
    lastCheckedAt = now();
    store.remove();
    note('info', 'session expired; continuing signed out');
  }

  async function status({ verify = false } = {}) {
    try {
      await ensureLoaded();
      if (verify && cookies) await listMyPlaylists();
      let browser = false;
      try { browser = (await browserAvailable()).ok === true; } catch (_) { browser = false; }
      return {
        signedIn: !!cookies,
        browserAvailable: browser,
        lastCheckedAt,
        code: cookies ? null : (code || CODES.SIGNED_OUT),
        protection: store.protection(),
        signInInProgress: !!activeFlow,
      };
    } catch (_) {
      return { signedIn: false, browserAvailable: false, lastCheckedAt: null, code: CODES.INTERNAL_ERROR, protection: 'memory-only', signInInProgress: false };
    }
  }

  async function signIn(options = {}) {
    if (activeFlow) return { ok: false, code: CODES.IN_PROGRESS };
    const controller = new AbortController();
    const external = options.signal;
    const onExternalAbort = () => controller.abort();
    const flow = { controller, promise: null };
    activeFlow = flow;
    flow.promise = (async () => {
      try {
        external?.addEventListener?.('abort', onExternalAbort, { once: true });
        if (external?.aborted) controller.abort();
        await ensureLoaded();
        const settings = {
          ...signInDefaults,
          ...(Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? { timeoutMs: Math.min(options.timeoutMs, 30 * 60 * 1000) } : {}),
          ...(typeof options.onEvent === 'function' ? { onEvent: options.onEvent } : {}),
        };
        const browser = await findBrowserImpl({ platform, env, executablePath: settings.executablePath || null });
        if (!browser.ok) { note('info', 'sign-in unavailable: browser-missing'); return { ok: false, code: CODES.BROWSER_MISSING }; }
        try { store.ensurePrivateDir(); } catch (error) {
          const failure = error?.code === 'storage-insecure' ? CODES.STORAGE_INSECURE : CODES.STORAGE_FAILED;
          note('warn', `sign-in refused: ${failure}`);
          return { ok: false, code: failure };
        }
        const result = await runSignInFlowImpl({
          executablePath: browser.path,
          profileDir,
          startUrl: settings.startUrl,
          cookieDomainFilter,
          isSignedIn: settings.isSignedIn || defaultSignedInPredicate,
          timeoutMs: settings.timeoutMs,
          pollIntervalMs: settings.pollIntervalMs,
          settleMs: settings.settleMs,
          headless: settings.headless === true,
          testNoSandbox: settings.testNoSandbox === true,
          allowNoSandboxWhenRoot: settings.allowNoSandboxWhenRoot === true,
          signal: controller.signal,
          platform,
          env,
          log,
          onEvent: settings.onEvent,
        });
        if (result.code !== CODES.SIGNED_IN) return { ok: false, code: result.code, ...(result.reason ? { reason: result.reason } : {}) };
        const clean = filterCookies(result.cookies, cookieDomainFilter);
        if (!clean.length) return { ok: false, code: CODES.PROTOCOL_ERROR, reason: 'no-cookies' };
        generation += 1;
        cookies = clean;
        code = null;
        lastCheckedAt = now();
        cooldownUntil = 0;
        const saved = await queueSave();
        return { ok: true, code: CODES.SIGNED_IN, stored: saved.ok === true && store.protection() !== 'memory-only', protection: store.protection() };
      } catch (_) {
        note('error', 'sign-in failed: internal-error');
        return { ok: false, code: CODES.INTERNAL_ERROR };
      } finally {
        external?.removeEventListener?.('abort', onExternalAbort);
        if (activeFlow === flow) activeFlow = null;
      }
    })();
    return flow.promise;
  }

  function cancelSignIn() {
    if (!activeFlow) return { ok: true, wasRunning: false };
    activeFlow.controller.abort();
    return { ok: true, wasRunning: true };
  }

  async function signOut() {
    try {
      const running = activeFlow;
      if (running) { running.controller.abort(); await running.promise; }
      await ensureLoaded();
      generation += 1;
      cookies = null;
      code = null;
      lastCheckedAt = null;
      cooldownUntil = 0;
      await saveChain.catch(() => {});
      const fileGone = store.remove();
      const profileGone = safeRemove(profileDir);
      try { sweepStale(accountDir); } catch (_) { /* in-use run files go when their run ends */ }
      try { fs.rmdirSync(accountDir); } catch (_) { /* not empty or already gone */ }
      if (!fileGone || !profileGone) {
        note('warn', 'sign-out incomplete');
        return { ok: false, code: CODES.SIGN_OUT_INCOMPLETE };
      }
      note('info', 'signed out');
      return { ok: true, code: CODES.SIGNED_OUT };
    } catch (_) {
      return { ok: false, code: CODES.SIGN_OUT_INCOMPLETE };
    }
  }

  async function cookieArgsFor(run) {
    if (typeof run !== 'function') throw new TypeError('cookieArgsFor needs a run(args) function');
    await ensureLoaded();
    if (!cookies) return run([], { signedIn: false, code: code || CODES.SIGNED_OUT });
    const expected = generation;
    return withCookieFile({
      accountDir,
      cookies,
      run,
      domainFilter: cookieDomainFilter,
      platform,
      onRefreshed: (refreshed) => {
        if (expected !== generation || !cookies) return; // signed out / re-signed in meanwhile
        const merged = mergeCookies(cookies, refreshed);
        if (sameCookies(merged, cookies)) return;
        cookies = merged;
        return queueSave();
      },
    });
  }

  async function listMyPlaylists({ signal = null, timeoutMs } = {}) {
    try {
      await ensureLoaded();
      if (!cookies) return { ok: false, code: code || CODES.SIGNED_OUT };
      const expected = generation;
      if (playlistsInFlight?.generation === expected) return playlistsInFlight.promise;
      const at = now();
      if (at < cooldownUntil) return { ok: false, code: CODES.COOLING_DOWN, lastCode: cooldownCode, retryAfterMs: cooldownUntil - at };
      const read = { generation: expected, promise: null };
      playlistsInFlight = read;
      read.promise = (async () => {
        const result = await fetchLibraryPlaylists({ cookies, fetchImpl, timeoutMs, signal });
        if (expected !== generation) return { ok: false, code: 'superseded' };
        if (result.ok) {
          lastCheckedAt = now();
          return result;
        }
        if (result.code === CODES.SESSION_EXPIRED) {
          if (cookies) expireSession();
          return { ok: false, code: CODES.SESSION_EXPIRED };
        }
        cooldownCode = result.code;
        cooldownUntil = now() + (result.code === CODES.RATE_LIMITED ? RATE_LIMIT_COOLDOWN_MS : FAILURE_COOLDOWN_MS);
        note('warn', `playlist listing failed: ${result.code}${result.diagnostic ? ` ${JSON.stringify(result.diagnostic).slice(0, 4000)}` : ''}`);
        return result;
      })().catch(() => ({ ok: false, code: CODES.INTERNAL_ERROR })).finally(() => {
        if (playlistsInFlight === read) playlistsInFlight = null;
      });
      return read.promise;
    } catch (_) {
      return { ok: false, code: CODES.INTERNAL_ERROR };
    }
  }

  async function markSessionExpired() {
    await ensureLoaded();
    if (cookies) expireSession();
    return { ok: true, code: CODES.SESSION_EXPIRED };
  }

  return Object.freeze({
    status,
    signIn,
    cancelSignIn,
    signOut,
    cookieArgsFor,
    listMyPlaylists,
    markSessionExpired,
    paths: Object.freeze({ accountDir, profileDir, sessionFile: store.file }),
  });
}

let defaultInstance = null;
/** Process-wide instance; the first call's options (e.g. encrypt/decrypt) win. */
function getYouTubeAccount(options) {
  defaultInstance ||= createYouTubeAccount(options);
  return defaultInstance;
}

module.exports = { createYouTubeAccount, getYouTubeAccount, CODES, ACCOUNT_DIR_NAME, PROFILE_DIR_NAME };
