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

function activeService(t, fetch, options = {}) {
  currentFetch = fetch;
  const svc = new TwitchService({
    config: { twitchClientId: 'fixture' },
    ...makeMemoryStores({
      accessToken: 'expired', refreshToken: 'refresh', expiresAt: 1, userId: 'old',
      scopes: ['moderator:read:followers', 'channel:manage:redemptions'],
    }),
    ...options,
  });
  t.after(() => { svc.stop(); currentFetch = null; });
  svc.ws = { close() {} };
  svc.wsSessionId = 'session';
  svc.connectionState = 'connected';
  svc.subscriptionState = 'ready';
  svc.followSubscriptionReady = svc.rewardSubscriptionReady = true;
  return svc;
}

const response = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });
const granted = { access_token: 'granted', refresh_token: 'next', expires_in: 3600 };
const unlink = svc => svc.deauthorize({ revoke: async () => ({ revoked: true }) });

test('permanent failure on an active connection tears down both the socket and its ready indicators', async t => {
  let calls = 0, closed = 0, plays = 0;
  const svc = activeService(t, async () => {
    calls++;
    return response({ message: 'invalid_grant' }, 401);
  }, { onSupport: () => plays++ });
  const socket = svc.ws;
  socket.close = () => closed++;
  assert.equal(await svc.ensureToken(), false);
  await assert.rejects(svc.refreshToken(), { code: 'TWITCH_AUTH_INVALID' });
  const status = svc.status();
  assert.equal(status.connectionState, 'authorization_required');
  for (const key of ['authorized', 'connected', 'followAuthorized', 'followSubscriptionReady',
    'rewardAuthorized', 'rewardSubscriptionReady']) assert.equal(status[key], false, key);
  assert.equal(calls, 1);
  assert.equal(closed, 1);
  assert.equal(svc.reconnectTimer, null);
  await svc.handleWebSocketMessage(JSON.stringify({
    metadata: { message_type: 'notification', message_id: 'late' },
    payload: { subscription: { type: 'channel.chat.notification' }, event: { notice_type: 'sub' } },
  }), socket);
  assert.equal(plays, 0);
});

test('disconnect cancels a pending device-code request before it can start polling', async t => {
  let release, polls = 0;
  const svc = activeService(t, async () => {
    await new Promise(resolve => { release = resolve; });
    return response({ device_code: 'late', user_code: 'LATE', verification_uri: 'https://example.invalid' });
  });
  svc.pollDeviceAuthorization = () => polls++;
  const flight = svc.beginAuthorization();
  await unlink(svc);
  release();
  await assert.rejects(flight);
  assert.equal(svc.publicDeviceAuthorization(), null);
  assert.equal(polls, 0);
});

for (const stage of ['refresh', 'validation', 'device exchange', 'device validation']) {
  test('disconnect while waiting for ' + stage + ' cannot restore a cleared login', async t => {
    let release, waiting, reconnects = 0;
    const started = new Promise(resolve => { waiting = resolve; });
    const svc = activeService(t, async url => {
      const validating = url.endsWith('/validate');
      if (stage.endsWith('validation') === validating) {
        await new Promise(resolve => { release = resolve; waiting(); });
      }
      return response(validating ? { user_id: 'old' } : granted);
    });
    svc.connectEventSub = () => reconnects++;
    svc.deviceAuthorization = { deviceCode: 'fixture', expiresAt: Date.now() + 60000 };
    const flight = stage.startsWith('device') ? svc.pollDeviceAuthorization() : svc.ensureToken();
    await started;
    await unlink(svc);
    release();
    await flight;
    assert.equal(svc.authStore.load(), null);
    assert.equal(svc.status().authorized, false);
    assert.equal(svc.deviceAuthorization, null);
    assert.equal(reconnects, 0);
  });
}

test('an old invalid grant arriving after reauthorization cannot revoke the new login', async t => {
  let release;
  const svc = activeService(t, async url => {
    if (url.endsWith('/validate')) return response({ user_id: 'new' });
    await new Promise(resolve => { release = resolve; });
    return response({ message: 'invalid_grant' }, 400);
  });
  const flight = svc.ensureToken();
  await new Promise(resolve => setImmediate(resolve));
  await svc.saveValidatedToken(granted);
  release();
  assert.equal(await flight, false);
  assert.equal(svc.status().authorized, true);
  assert.equal(svc.authStore.load().userId, 'new');
  assert.equal(await svc.ensureToken(), true);
});
