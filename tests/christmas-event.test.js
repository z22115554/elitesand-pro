'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChristmasEvent, CHRISTMAS_END } = require('../server/services/christmas-event');
const { createNekoliveService } = require('../server/services/nekolive-service');
const { createSeasonalEventHandlers } = require('../server/routes/handlers/seasonal-event');

const END = Date.parse('2026-12-31T16:00:00Z');
const TODAY = Date.parse('2026-12-08T12:00:00Z');

function directoryFor(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'christmas-event-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function panel(event) {
  const handlers = {};
  const emitted = [];
  const register = createSeasonalEventHandlers({ prefix: 'christmas', service: event });
  register({ emit: (name) => emitted.push(name) }, { clientType: 'controller', on: (name, handler) => { handlers[name] = handler; } });
  return {
    emitted,
    send(name, data) {
      let reply;
      handlers[`christmas:${name}`](data, (value) => { reply = value; });
      return reply;
    },
  };
}

test('聖誕活動截止時間以啟動當下判斷，跨過午夜照常使用，重啟後停止收件', (t) => {
  const directory = directoryFor(t);
  let time = END - 1;
  const event = createChristmasEvent({ directory, now: () => time });
  assert.equal(CHRISTMAS_END, '2026-12-31T16:00:00Z');
  assert.equal(event.isActiveAt(END - 1), true);
  assert.equal(event.isActiveAt(END), false);
  time = END;
  assert.equal(event.isActive(), true);
  assert.equal(panel(event).send('donate', { name: '支持者', amount: 1 }).ok, true);
  event.saveNow();
  const restarted = createChristmasEvent({ directory, now: () => time });
  assert.deepEqual(panel(restarted).send('get'), { ok: false, inactive: true });
  assert.equal(panel(restarted).send('donate', { name: '支持者', amount: 1 }).ok, false);
  assert.equal(restarted.addOrder({ source: 'nekolive', eventId: 'new', name: '支持者', amount: 100 }).ok, false);
  assert.equal(restarted.snapshot().donations.length, 1);
});

test('面板仍可手動輸入，五種吊飾各用最高達到的門檻', (t) => {
  const event = createChristmasEvent({ directory: directoryFor(t), now: () => TODAY });
  const controller = panel(event);
  const expected = [[1, 'bauble'], [100, 'stocking'], [300, 'gingerbread'], [500, 'gift'], [1000, 'snowflake']];
  assert.equal(controller.send('donate', { name: '', amount: 70 }).ok, false);
  for (const [amount, style] of expected) {
    const reply = controller.send('donate', { name: '支持者', amount, style: 'snowflake', source: 'nekolive', eventId: 'fake' });
    assert.equal(reply.ok, true);
    assert.equal(reply.state.donations.at(-1).source, 'manual');
    assert.equal(reply.state.donations.at(-1).style, style);
  }
  assert.equal(event.snapshot().total, 1901);
  event.setConfig({ tiers: { gift: 200 } });
  assert.equal(event.snapshot().donations[2].style, 'gingerbread');
  assert.equal(event.snapshot().donations[3].style, 'gingerbread');
  event.saveNow();
});

test('NekoLive 輪詢自動加入聖誕活動，反覆輪詢與重啟皆依訂單識別碼去重', async (t) => {
  const directory = directoryFor(t);
  const orders = [
    { order_id: 'paid-001', paid_at: new Date(TODAY).toISOString(), nickname: '支持者', amount: 300 },
    { order_id: 'paid-002', paid_at: new Date(TODAY).toISOString(), is_anonymous: true, amount: 120 },
  ];
  const fakeSource = (event) => createNekoliveService({
    onCampaignDonation: event.addOrder,
    onDonation: () => {},
    now: () => TODAY,
    stores: {
      auth: { load: () => ({ accessToken: 'token', refreshToken: 'refresh', expiresAt: TODAY + 3600000, connectedAt: TODAY - 1000 }) },
      state: { load: () => ({ seen: [] }), save: () => true },
    },
    fetchImpl: async () => ({ ok: true, json: async () => ({ success: true, data: { orders } }) }),
  });
  let event = createChristmasEvent({ directory, now: () => TODAY });
  const source = fakeSource(event);
  assert.equal((await source.poll()).ok, true);
  assert.equal((await source.poll({ slow: true })).ok, true);
  assert.equal(event.snapshot().total, 420);
  assert.deepEqual(event.snapshot().donations.map(({ source, style, anonymous }) => ({ source, style, anonymous })), [
    { source: 'nekolive', style: 'gingerbread', anonymous: undefined },
    { source: 'nekolive', style: 'stocking', anonymous: true },
  ]);
  event = createChristmasEvent({ directory, now: () => TODAY });
  assert.equal((await fakeSource(event).poll()).ok, true);
  assert.equal(event.snapshot().total, 420);
  event.removeDonation(event.snapshot().donations[0].id);
  event.saveNow();
  event = createChristmasEvent({ directory, now: () => TODAY });
  assert.equal((await fakeSource(event).poll()).ok, true);
  assert.equal(event.snapshot().total, 120, '手動移除後，輪詢仍不應重新加回同一張訂單');
});

test('支援幣別保留原金額，拿約當台幣累加並決定門檻', (t) => {
  const event = createChristmasEvent({ directory: directoryFor(t), now: () => TODAY });
  const donation = { source: 'nekolive', name: '海外支持者', amount: 5, currency: 'USD', eventId: 'foreign-001' };
  const result = event.addOrder(donation);
  assert.equal(result.ok, true);
  assert.equal(result.state.total, 160);
  assert.equal(result.state.donations[0].style, 'stocking');
  assert.equal(result.state.donations[0].originalAmount, 'US$5');
  assert.equal(event.addOrder({ ...donation, eventId: 'foreign-002', currency: 'XXX' }).ok, false);
  assert.equal(event.snapshot().total, 160);
});

test('活動記帳暫時失敗不影響原本斗內演出，下次輪詢會重試記帳', async (t) => {
  const event = createChristmasEvent({ directory: directoryFor(t), now: () => TODAY });
  let failOnce = true;
  const played = [];
  let pollState = { seen: [] };
  const service = createNekoliveService({
    onDonation: (donation) => played.push(donation.eventId),
    onCampaignDonation: (donation) => {
      if (failOnce) {
        failOnce = false;
        throw new Error('測試寫入暫時失敗');
      }
      event.addOrder(donation);
    },
    now: () => TODAY,
    stores: {
      auth: { load: () => ({ accessToken: 'token', refreshToken: 'refresh', expiresAt: TODAY + 3600000, connectedAt: TODAY - 1000 }) },
      state: { load: () => pollState, save: (value) => { pollState = value; return true; } },
    },
    fetchImpl: async () => ({
      ok: true, json: async () => ({ success: true, data: {
        orders: [{ order_id: 'retry-001', paid_at: new Date(TODAY).toISOString(), nickname: '支持者', amount: 200 }],
      } }),
    }),
  });
  assert.equal((await service.poll()).ok, false);
  assert.deepEqual(played, ['retry-001']);
  assert.equal(event.snapshot().total, 0);
  assert.equal((await service.poll()).ok, true);
  assert.deepEqual(played, ['retry-001']);
  assert.equal(event.snapshot().total, 200);
});
