'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let currentFetch = null;
const nodeFetchPath = require.resolve('node-fetch');
const origNodeFetchCache = require.cache[nodeFetchPath];
require.cache[nodeFetchPath] = {
  id: nodeFetchPath,
  filename: nodeFetchPath,
  loaded: true,
  exports: (...args) => {
    if (typeof currentFetch === 'function') return currentFetch(...args);
    return origNodeFetchCache.exports(...args);
  },
};
// Clear cached twitch-service modules so shared.js picks up our delegating node-fetch stub.
for (const key of Object.keys(require.cache)) {
  if (/twitch-service/.test(key)) delete require.cache[key];
}

const { TwitchService } = require('../server/services/twitch-service');
const { createRetiredEventCleanup } = require('../server/services/retired-event-cleanup');

test.after(() => {
  if (origNodeFetchCache) require.cache[nodeFetchPath] = origNodeFetchCache;
  else delete require.cache[nodeFetchPath];
  for (const key of Object.keys(require.cache)) {
    if (/twitch-service/.test(key)) delete require.cache[key];
  }
});

function makeMemoryStores(initialAuth) {
  let savedAuth = initialAuth ? { ...initialAuth } : null;
  return {
    authStore: {
      load: () => (savedAuth ? { ...savedAuth } : null),
      save: (next) => { savedAuth = next ? { ...next } : null; return true; },
      clear: () => { savedAuth = null; return true; },
    },
    pendingStore: { load: () => [], save: () => true },
    sessionStore: { load: () => ({ online: false, startedAt: 0, acceptedCount: 0 }), save: () => true },
    historyStore: { load: () => [], save: () => true },
    refundStore: { load: () => [], save: () => true },
  };
}

function makeFixtureDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-twitch-retry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'halloween-cauldron.json'), JSON.stringify({
    schemaVersion: 1,
    rewardIds: { candy: 'reward-001' },
  }));
  return dir;
}

test('400 Invalid refresh token stops reconnect loop immediately and enters authorization_required', async (t) => {
  let oauthCalls = 0;
  currentFetch = async (url) => {
    if (String(url).includes('/oauth2/token')) {
      oauthCalls += 1;
      return {
        ok: false,
        status: 400,
        json: async () => ({ status: 400, message: 'Invalid refresh token' }),
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  t.after(() => { currentFetch = null; });

  const statuses = [];
  const svc = new TwitchService({
    config: { twitchClientId: 'test-client-id' },
    ...makeMemoryStores({
      accessToken: 'expired-access',
      refreshToken: 'dead-refresh',
      expiresAt: Date.now() - 60_000,
      userId: '12345',
      userLogin: 'streamer',
      scopes: ['channel:manage:redemptions'],
    }),
    onStatusChange: (s) => statuses.push(s),
  });
  t.after(() => svc.stop());

  svc.start();
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(oauthCalls, 1, 'should call OAuth token endpoint only once');
  assert.equal(svc.authNeedsReauth, true);
  assert.equal(svc.connectionState, 'authorization_required');
  assert.equal(svc.reconnectTimer, null, 'must not schedule reconnect timer after permanent auth failure');
  assert.equal(svc.nextRetryAt, 0);
  assert.equal(svc.status().authorized, false);
  assert.match(svc.lastConnectionError, /Invalid refresh token/);

  // Subsequent ensureToken() and scheduleReconnect() must not send more OAuth requests or arm timers
  const ready = await svc.ensureToken();
  assert.equal(ready, false);
  assert.equal(oauthCalls, 1, 'ensureToken must short-circuit when authNeedsReauth is set');
  svc.scheduleReconnect('ignored');
  assert.equal(svc.reconnectTimer, null);
  assert.equal(svc.connectionState, 'authorization_required');

  // requireRedemptionAuthorization must throw permanent auth error without calling OAuth again
  await assert.rejects(
    () => svc.requireRedemptionAuthorization(),
    (err) => err.permanentAuthFailure === true && err.code === 'TWITCH_AUTH_INVALID'
  );
  assert.equal(oauthCalls, 1);
  assert.ok(statuses.some((s) => s.connectionState === 'authorization_required'));
});

test('transient 500 refresh error keeps reconnecting instead of locking into authorization_required', async (t) => {
  let oauthCalls = 0;
  currentFetch = async (url) => {
    if (String(url).includes('/oauth2/token')) {
      oauthCalls += 1;
      return {
        ok: false,
        status: 500,
        json: async () => ({ status: 500, message: 'Internal Server Error' }),
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  t.after(() => { currentFetch = null; });

  const svc = new TwitchService({
    config: { twitchClientId: 'test-client-id' },
    ...makeMemoryStores({
      accessToken: 'expired-access',
      refreshToken: 'good-refresh',
      expiresAt: Date.now() - 60_000,
      userId: '12345',
      userLogin: 'streamer',
      scopes: ['channel:manage:redemptions'],
    }),
  });
  t.after(() => svc.stop());

  svc.start();
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(oauthCalls, 1);
  assert.equal(svc.authNeedsReauth, false);
  assert.equal(svc.connectionState, 'reconnecting');
  assert.ok(svc.reconnectTimer, 'transient 500 must still schedule reconnect');
  assert.equal(svc.reconnectAttempt, 1);
});

test('re-authorization via saveValidatedToken clears authNeedsReauth and restores authorized state', async (t) => {
  currentFetch = async (url) => {
    if (String(url).includes('/oauth2/token')) {
      return { ok: false, status: 400, json: async () => ({ message: 'Invalid refresh token' }) };
    }
    if (String(url).includes('/oauth2/validate')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ user_id: '12345', login: 'streamer', scopes: ['channel:manage:redemptions'] }),
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  t.after(() => { currentFetch = null; });

  const svc = new TwitchService({
    config: { twitchClientId: 'test-client-id' },
    ...makeMemoryStores({
      accessToken: 'expired-access',
      refreshToken: 'dead-refresh',
      expiresAt: Date.now() - 60_000,
      userId: '12345',
      userLogin: 'streamer',
      scopes: ['channel:manage:redemptions'],
    }),
  });
  t.after(() => svc.stop());

  svc.start();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(svc.authNeedsReauth, true);

  await svc.saveValidatedToken({
    access_token: 'fresh-access',
    refresh_token: 'fresh-refresh',
    expires_in: 3600,
    scope: ['channel:manage:redemptions'],
  });
  assert.equal(svc.authNeedsReauth, false);
  assert.equal(svc.lastConnectionError, '');
  assert.equal(svc.status().authorized, true);
  assert.equal(await svc.ensureToken(), true);
});

test('retired-event-cleanup stops on disconnected or permanent auth error and backs off on transient errors', async (t) => {
  const directory = makeFixtureDir(t);
  const scheduledDelays = [];
  let nextId = 0;
  const timers = {
    setTimeout: (_fn, ms) => { scheduledDelays.push(ms); return ++nextId; },
    clearTimeout: () => {},
  };

  // 1) Disconnected Twitch: no requests and no timers
  let authChecks = 0;
  const disconnectedTwitch = {
    authNeedsReauth: false,
    status: () => ({ connected: false, authorized: false }),
    requireRedemptionAuthorization: async () => { authChecks += 1; },
  };
  const c1 = createRetiredEventCleanup({ twitch: disconnectedTwitch, directory, timers });
  c1.start();
  await c1.run();
  assert.equal(authChecks, 0);
  assert.deepEqual(scheduledDelays, []);
  c1.stop();

  // 2) Permanent auth failure: stops retrying immediately
  const permErr = new Error('Twitch 授權已失效，請重新連接 Twitch');
  permErr.permanentAuthFailure = true;
  permErr.code = 'TWITCH_AUTH_INVALID';
  const permTwitch = {
    authNeedsReauth: false,
    requireRedemptionAuthorization: async () => { throw permErr; },
  };
  const c2 = createRetiredEventCleanup({ twitch: permTwitch, directory, timers });
  await c2.run();
  assert.deepEqual(scheduledDelays, [], 'permanent auth error must not schedule retry timer');
  c2.stop();

  // 3) Transient network error: exponential backoff 20s -> 40s -> 80s -> 160s -> 300s cap
  const transientTwitch = {
    auth: { userId: '12345' },
    requireRedemptionAuthorization: async () => {},
    helix: async () => { throw new Error('network timeout'); },
  };
  const c3 = createRetiredEventCleanup({ twitch: transientTwitch, directory, timers });
  for (let i = 0; i < 6; i += 1) {
    await c3.run();
  }
  assert.deepEqual(scheduledDelays, [20000, 40000, 80000, 160000, 300000, 300000]);
  c3.stop();
});
