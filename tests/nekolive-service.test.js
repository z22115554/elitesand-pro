'use strict';
// NekoLive 斗內來源：授權（PKCE、state）、token 刷新、輪詢去重與「只演開程式之後付款的單」。
const test = require('node:test');
const assert = require('node:assert/strict');
const { createNekoliveService, orderToDonation, CLIENT_ID, RELAY_REDIRECT_URI } = require('../server/services/nekolive-service');

function memoryStore(initial = null) {
  let value = initial;
  return { load: () => (value == null ? value : JSON.parse(JSON.stringify(value))), save: (next) => { value = next == null ? null : JSON.parse(JSON.stringify(next)); }, peek: () => value };
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/** 假的 NekoLive：記錄每個請求，訂單清單可以隨時換。 */
function fakeNekolive({ orders = [], tokenStatus = 200, tokenBody = null } = {}) {
  const calls = [];
  let tokenSeq = 0;
  const api = {
    orders,
    tokenStatus,
    tokenBody,
    calls,
    fetch: async (url, options = {}) => {
      const u = new URL(url);
      calls.push({ path: u.pathname, search: u.search, method: options.method || 'GET', body: options.body || '', auth: options.headers?.Authorization || '' });
      if (u.pathname === '/oauth/token') {
        if (api.tokenStatus !== 200) return jsonResponse(api.tokenStatus, api.tokenBody || { error: 'invalid_grant' });
        tokenSeq += 1;
        return jsonResponse(200, { access_token: `nka_${tokenSeq}`, refresh_token: `nkr_${tokenSeq}`, expires_in: 3600, token_type: 'Bearer', scope: 'orders:read' });
      }
      if (u.pathname === '/oauth/revoke') return jsonResponse(200, {});
      if (u.pathname === '/me/account') return jsonResponse(200, { success: true, data: { uuid: 'u-1', display_name: '測試主播' } });
      if (u.pathname === '/me/orders') return jsonResponse(200, { success: true, data: { orders: api.orders, pagination: { page: 1, limit: 100, total: api.orders.length, totalPages: 1 } } });
      return jsonResponse(404, { error: 'not found' });
    },
  };
  return api;
}

function setup({ now = () => Date.parse('2026-11-25T12:00:00Z'), credentials = null, orders = [] } = {}) {
  const api = fakeNekolive({ orders });
  const auth = memoryStore(credentials);
  const state = memoryStore({ seen: [] });
  const donations = [];
  const timers = { setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => ({ unref() {} }), clearInterval: () => {} };
  const service = createNekoliveService({
    onDonation: (event) => donations.push(event),
    fetchImpl: api.fetch,
    stores: { auth, state, logger: { warn() {}, info() {} } },
    timers,
    now,
  });
  return { service, api, auth, state, donations };
}

const at = (iso) => new Date(iso).toISOString();

test('授權網址：回呼填固定的 https 中繼，state 開頭帶 port，帶 PKCE（S256）', () => {
  const { service } = setup();
  assert.throws(() => service.beginAuthorization(80), /80/);
  assert.throws(() => service.beginAuthorization('abc'), /abc/);
  const { url } = service.beginAuthorization(3291);
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://streamer.nekolive.net/oauth/authorize');
  assert.equal(u.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(u.searchParams.get('redirect_uri'), RELAY_REDIRECT_URI);
  assert.match(RELAY_REDIRECT_URI, /^https:\/\/[^/]+\.workers\.dev\/nekolive\/callback$/);
  assert.equal(u.searchParams.get('scope'), 'orders:read');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(u.searchParams.get('code_challenge').length >= 43);
  assert.match(u.searchParams.get('state'), /^3291\.[A-Za-z0-9_-]{32}$/, 'state 開頭是 port，中繼靠它轉回本機');
});

test('回呼：state 不對就拒絕；對的話用 code＋verifier 換 token（不帶 client_secret）、記帳號，token 不出現在狀態裡', async () => {
  const { service, api, auth } = setup();
  await assert.rejects(service.completeAuthorization({ code: 'nkc_x', state: 'forged' }), /逾時或來源不明/);
  const state = new URL(service.beginAuthorization(3000).url).searchParams.get('state');
  const status = await service.completeAuthorization({ code: 'nkc_ok', state });
  const tokenCall = api.calls.find((c) => c.path === '/oauth/token');
  const body = new URLSearchParams(tokenCall.body);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'nkc_ok');
  assert.equal(body.get('redirect_uri'), RELAY_REDIRECT_URI, '換 token 時 redirect_uri 要跟授權時一樣');
  assert.ok(body.get('code_verifier'));
  assert.equal(body.get('client_secret'), null);
  assert.equal(status.connected, true);
  assert.equal(status.account.name, '測試主播');
  assert.ok(!JSON.stringify(status).includes('nka_') && !JSON.stringify(status).includes('nkr_'), '狀態不可帶 token');
  assert.equal(auth.peek().refreshToken, 'nkr_1');
  // state 只能用一次
  await assert.rejects(service.completeAuthorization({ code: 'nkc_again', state }), /逾時或來源不明/);
});

test('token 快過期：同時兩個請求只換一次，新 token 先存檔', async () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const { service, api, auth } = setup({
    now: () => now,
    credentials: { accessToken: 'nka_old', refreshToken: 'nkr_old', expiresAt: now + 30 * 1000, connectedAt: now - 1000 },
  });
  await Promise.all([service.poll(), service.poll({ slow: true })]);
  const tokenCalls = api.calls.filter((c) => c.path === '/oauth/token');
  assert.equal(tokenCalls.length, 1);
  assert.equal(new URLSearchParams(tokenCalls[0].body).get('refresh_token'), 'nkr_old');
  assert.equal(auth.peek().refreshToken, 'nkr_1');
  assert.ok(api.calls.filter((c) => c.path === '/me/orders').every((c) => c.auth === 'Bearer nka_1'));
});

test('refresh token 失效：標成要重新連結，不再輪詢', async () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const { service, api } = setup({ now: () => now, credentials: { accessToken: '', refreshToken: 'nkr_dead', expiresAt: 0, connectedAt: now } });
  api.tokenStatus = 400;
  const result = await service.poll();
  assert.equal(result.ok, false);
  assert.equal(service.status().needsReauth, true);
  assert.deepEqual(await service.poll(), { ok: false, reason: 'idle' });
});

test('輪詢：只演開程式之後付款的單，補登單（is_test）也演，重複不演，舊的先演；晚付款的超商單照樣演', async () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const orders = [
    { order_id: 'o-new2', type: 'donate', amount: 500, currency: 'TWD', nickname: '小明', is_anonymous: false, message: '加油', paid_at: at('2026-11-25T11:59:50Z'), created_at: at('2026-11-25T11:59:40Z') },
    { order_id: 'o-new1', type: 'tip', amount: 100, currency: 'TWD', nickname: '匿名', is_anonymous: true, message: '', paid_at: at('2026-11-25T11:59:30Z'), created_at: at('2026-11-25T11:59:20Z') },
    { order_id: 'o-cvs', type: 'donate', amount: 300, currency: 'TWD', nickname: '超商', is_anonymous: false, message: '', paid_at: at('2026-11-25T11:59:00Z'), created_at: at('2026-11-23T08:00:00Z') },
    { order_id: 'o-test', type: 'donate', amount: 50, currency: 'TWD', nickname: '測試', is_test: true, paid_at: at('2026-11-25T11:59:55Z'), created_at: at('2026-11-25T11:59:55Z') },
    { order_id: 'o-old', type: 'donate', amount: 999, currency: 'TWD', nickname: '昨天', paid_at: at('2026-11-24T20:00:00Z'), created_at: at('2026-11-24T20:00:00Z') },
  ];
  const { service, donations, state } = setup({
    now: () => now,
    credentials: { accessToken: 'nka_ok', refreshToken: 'nkr_ok', expiresAt: now + 3600 * 1000, connectedAt: Date.parse('2026-11-20T00:00:00Z') },
    orders,
  });
  const first = await service.poll({ slow: true });
  assert.equal(first.ok, true);
  assert.deepEqual(donations.map((d) => d.eventId), ['o-cvs', 'o-new1', 'o-new2', 'o-test']);
  assert.equal(donations[1].anonymous, true);
  assert.equal(donations[1].name, '');
  assert.equal(donations[2].message, '加油');
  await service.poll();
  assert.equal(donations.length, 4, '看過的單不再演');
  const seenIds = state.peek().seen.map((item) => item.id);
  for (const id of ['o-new1', 'o-new2', 'o-cvs', 'o-test', 'o-old']) assert.ok(seenIds.includes(id), `${id} 要記成看過`);
});

test('重開程式：存檔裡看過的單不重演', async () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const order = { order_id: 'o-1', amount: 100, currency: 'TWD', nickname: 'A', paid_at: at('2026-11-25T11:59:30Z'), created_at: at('2026-11-25T11:59:30Z') };
  const api = fakeNekolive({ orders: [order] });
  const donations = [];
  const service = createNekoliveService({
    onDonation: (event) => donations.push(event),
    fetchImpl: api.fetch,
    stores: { auth: memoryStore({ accessToken: 'nka', refreshToken: 'nkr', expiresAt: now + 3600e3, connectedAt: now - 3600e3 }), state: memoryStore({ seen: [{ id: 'o-1', at: now - 1000 }] }), logger: { warn() {} } },
    timers: { setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => ({ unref() {} }), clearInterval: () => {} },
    now: () => now,
  });
  await service.poll();
  assert.equal(donations.length, 0);
});

test('解除連結：撤銷 refresh token、清掉本機授權', async () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const { service, api, auth } = setup({ now: () => now, credentials: { accessToken: 'nka', refreshToken: 'nkr_x', expiresAt: now + 3600e3, connectedAt: now } });
  const status = await service.disconnect();
  assert.equal(status.connected, false);
  assert.equal(auth.peek(), null);
  const revoke = api.calls.find((c) => c.path === '/oauth/revoke');
  assert.equal(new URLSearchParams(revoke.body).get('token'), 'nkr_x');
});

// 2026-11-25 用使用者帳號在 NekoLive 後台建的訂單，API 實際回傳的欄位（補登訂單 paid_at 是 null、is_test 是 true）。
const REAL_ORDER_20261125 = {
  order_id: 'NEKOLIVE-85308775-IOOMDQUDC', gateway_trade_no: null, type: 'donate', tip: null, amount: 120, currency: 'TWD',
  fee: null, net_amount: 120, platform_fee: null, nickname: '聲嶼測試', is_anonymous: false, message: '測試斗內串接',
  has_secret_message: false, user_id: 'anonymous', user_name: null, avatar: null, viewer: null, platform: 'Platform',
  payment_method: null, progress_number: '1', progress: { key: 'k', title: 't' }, media: null, live_song: null, wish: null,
  earned_points: null, bot_earned_points: null, leaderboard: { hidden: false, name: 'n' }, invoice_no: null, remark: null,
  is_test: true, paid_at: null, created_at: '2026-11-25T15:09:24.000Z',
};

test('真實訂單格式：補登的單（is_test、沒有付款時間）和一般付款的單都從輪詢一路排進演出，分級與文字正確', async () => {
  const now = Date.parse('2026-11-25T15:09:40Z');
  const { createOverlayShow } = require('../server/services/overlay-show');
  const sent = [];
  const show = createOverlayShow({ emit: (event, payload) => sent.push({ event, payload }), store: { load: () => null, save() {} }, timers: { setTimeout: () => 0, clearTimeout: () => {} } });
  show.updateSettings({ donations: { enabled: true } });
  const api = fakeNekolive({ orders: [REAL_ORDER_20261125, { ...REAL_ORDER_20261125, order_id: 'NEKOLIVE-PAID', is_test: false, paid_at: '2026-11-25T15:09:30.000Z' }] });
  const service = createNekoliveService({
    onDonation: (event) => show.handleDonation(event),
    fetchImpl: api.fetch,
    stores: { auth: memoryStore({ accessToken: 'nka', refreshToken: 'nkr', expiresAt: now + 3600e3, connectedAt: now - 60e3 }), state: memoryStore({ seen: [] }), logger: { warn() {} } },
    timers: { setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => ({ unref() {} }), clearInterval: () => {} },
    now: () => now,
  });
  const result = await service.poll();
  assert.equal(result.shown, 2, '補登的與一般付款的都演');
  // 佇列一次演一個：第一個（較早的補登單）已送到 OBS，第二個排隊中
  const plays = sent.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload);
  assert.equal(plays.length, 1);
  assert.equal(plays[0].kind, 'donation');
  // level 是金額的級數；tier 是實際演的畫面那一級（該主題這級還沒畫面時會暫用別級，看 catalog 而定）
  assert.deepEqual(
    { level: plays[0].payload.level, name: plays[0].payload.name, amountText: plays[0].payload.amountText, message: plays[0].payload.message, source: plays[0].payload.source },
    { level: 'd2', name: '聲嶼測試', amountText: 'NT$120', message: '測試斗內串接', source: 'nekolive' },
  );
  assert.match(plays[0].payload.tier, /^d[1-4]$/);
  assert.ok(Number.isInteger(plays[0].payload.variant));
});

test('訂單轉斗內事件：匿名不帶名字，金額與幣別照原樣', () => {
  assert.deepEqual(orderToDonation({ order_id: 'x', amount: 12.5, currency: 'USD', nickname: 'Bob', is_anonymous: false, message: 'hi' }),
    { eventId: 'x', source: 'nekolive', name: 'Bob', anonymous: false, amount: 12.5, currency: 'USD', message: 'hi' });
  assert.equal(orderToDonation({ order_id: 'y', amount: 1, nickname: 'Secret', is_anonymous: true }).name, '');
  assert.equal(orderToDonation(null), null);
});

test('回呼中繼 Worker：只轉回 localhost、照 state 的 port、只帶授權參數；其他格式一律不轉', async () => {
  const { relayTarget } = await import('../cloudflare/oauth-relay-worker/src/index.mjs');
  const base = 'https://relay.example/nekolive/callback';
  assert.equal(relayTarget(`${base}?code=abc&state=3291.AAAAAAAAAAAAAAAAAAAAAAAA&evil=1`),
    'http://localhost:3291/auth/nekolive/callback?code=abc&state=3291.AAAAAAAAAAAAAAAAAAAAAAAA');
  assert.equal(relayTarget(`${base}?error=access_denied&state=3000.AAAAAAAAAAAAAAAAAAAAAAAA`),
    'http://localhost:3000/auth/nekolive/callback?state=3000.AAAAAAAAAAAAAAAAAAAAAAAA&error=access_denied');
  for (const bad of ['?code=a', '?state=evil.com', '?state=80.AAAAAAAAAAAAAAAAAAAAAAAA', '?state=99999.AAAAAAAAAAAAAAAAAAAAAAAA',
    '?state=3000.short', '?state=3000.AAAAAAAAAAAAAAAA@evil.com']) {
    assert.equal(relayTarget(base + bad), null, bad);
  }
  assert.equal(relayTarget('https://relay.example/google/callback?state=3000.AAAAAAAAAAAAAAAAAAAAAAAA'), null, '只接受登記過的服務');
  // 跟聲嶼產生的 state 格式對得上
  const { service } = setup();
  const state = new URL(service.beginAuthorization(3005).url).searchParams.get('state');
  assert.match(relayTarget(`${base}?code=x&state=${state}`), /^http:\/\/localhost:3005\/auth\/nekolive\/callback\?/);
});

function pendingOrdersFixture() {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const paid = { order_id: 'fixture-order', amount: 300, paid_at: at(now) };
  const auth = memoryStore({ accessToken: 'fixture-access', refreshToken: 'fixture-refresh', expiresAt: now + 3600000, connectedAt: now - 1000 });
  const state = memoryStore({ seen: [] });
  const shows = [], campaign = [], requestedPages = [];
  let releaseOrders, releaseRevoke, ordersRequested;
  const ordersStarted = new Promise((resolve) => { ordersRequested = resolve; });
  const pendingOrders = new Promise((resolve) => { releaseOrders = resolve; });
  const pendingRevoke = new Promise((resolve) => { releaseRevoke = resolve; });
  const fallback = fakeNekolive();
  const results = (orders, totalPages = 1) => jsonResponse(200, { data: { orders, pagination: { totalPages } } });
  const service = createNekoliveService({
    now: () => now,
    onDonation: (order) => shows.push(order.eventId),
    onCampaignDonation: (order) => campaign.push(order.eventId),
    stores: { auth, state, logger: { warn() {}, info() {} } },
    timers: { setTimeout: () => 0, clearTimeout() {}, setInterval: () => ({ unref() {} }), clearInterval() {} },
    async fetchImpl(url, options) {
      const u = new URL(url);
      if (u.pathname === '/oauth/revoke') return pendingRevoke;
      if (u.pathname !== '/me/orders') return fallback.fetch(url, options);
      requestedPages.push(u.searchParams.get('page'));
      if (requestedPages.length === 1) { ordersRequested(); return pendingOrders; }
      return results([paid]);
    },
  });
  return {
    service, auth, state, shows, campaign, requestedPages, ordersStarted,
    finishOrders(fullPage = false) {
      const orders = fullPage ? Array.from({ length: 100 }, (_, i) => ({ ...paid, order_id: 'fixture-old-' + i })) : [paid];
      releaseOrders(results(orders, fullPage ? 2 : 1));
    },
    failOrders() { releaseOrders(jsonResponse(503, {})); },
    finishRevoke() { releaseRevoke(jsonResponse(200, {})); },
  };
}

test('解除連結等待撤銷時，晚到的舊訂單不再演出、記活動或標成已讀', async () => {
  const f = pendingOrdersFixture();
  const poll = f.service.poll({ slow: true });
  await f.ordersStarted;
  const unlink = f.service.disconnect();
  f.finishOrders(true);
  const result = await poll;
  const whileUnlinking = await f.service.poll();
  f.finishRevoke();
  await unlink;
  assert.equal(result.ok, false);
  assert.deepEqual(whileUnlinking, { ok: false, reason: 'idle' });
  assert.deepEqual(f.requestedPages, ['1']);
  assert.deepEqual(f.shows, []);
  assert.deepEqual(f.campaign, []);
  assert.deepEqual(f.state.peek().seen, []);
  assert.equal(f.service.status().lastPollAt, 0);
  assert.equal(f.auth.peek(), null);
});

test('換到新授權後不消化上一輪訂單，新連線仍能接收訂單', async () => {
  const f = pendingOrdersFixture();
  const poll = f.service.poll();
  await f.ordersStarted;
  const state = new URL(f.service.beginAuthorization(3291).url).searchParams.get('state');
  await f.service.completeAuthorization({ state, code: 'fixture-code' });
  f.finishOrders();
  const stale = await poll;
  assert.equal(stale.ok, false);
  assert.deepEqual(f.state.peek().seen, []);
  assert.deepEqual(f.shows, []);
  assert.deepEqual(f.campaign, []);
  const current = await f.service.poll();
  assert.equal(current.ok, true);
  assert.deepEqual(f.shows, ['fixture-order']);
  assert.deepEqual(f.campaign, ['fixture-order']);
  assert.equal(f.state.peek().seen[0].id, 'fixture-order');
  f.service.stop();
});


test('解除成功後，舊輪詢失敗不覆蓋目前的連線狀態', async () => {
  const f = pendingOrdersFixture();
  const poll = f.service.poll();
  await f.ordersStarted;
  const unlink = f.service.disconnect();
  f.finishRevoke();
  await unlink;
  f.failOrders();
  assert.deepEqual(await poll, { ok: false, reason: 'idle' });
  assert.equal(f.service.status().connected, false);
  assert.equal(f.service.status().lastError, '');
  assert.deepEqual(f.state.peek().seen, []);
});

test('服務停止時不再採用已送出而晚回來的訂單', async () => {
  const f = pendingOrdersFixture();
  const poll = f.service.poll();
  await f.ordersStarted;
  f.service.stop();
  f.finishOrders();
  assert.deepEqual(await poll, { ok: false, reason: 'idle' });
  assert.deepEqual(f.shows, []);
  assert.deepEqual(f.campaign, []);
  assert.deepEqual(f.state.peek().seen, []);
});
