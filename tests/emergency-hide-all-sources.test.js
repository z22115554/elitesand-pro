'use strict';
// 緊急隱藏要涵蓋聲嶼所有 OBS 畫面，不只歌詞：歌單、練唱、節慶、斗內／訂閱演出。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createOverlayShow } = require('../server/services/overlay-show');
const { setEmergencyHide } = require('../server/routes/emergency-hide');
const { createDeckCommands } = require('../server/routes/deck-commands');
const registerOverlayShowHandlers = require('../server/routes/handlers/overlay-show');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function show() {
  const events = [], timers = [];
  const service = createOverlayShow({
    emit: (event, payload) => events.push([event, payload]),
    store: { load: () => null, save() {} }, random: () => 0,
    timers: { setTimeout: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; }, clearTimeout: (timer) => { if (timer) timer.off = true; } },
  });
  service.updateSettings({ donations: { enabled: true }, raid: { enabled: true }, alerts: { subEnabled: true } });
  const donate = (name) => service.handleDonation({ eventId: name, name, amount: 100, currency: 'TWD' });
  const names = (type) => events.filter(([event]) => event === `overlay-show:${type}`).map(([, payload]) => payload.payload?.name ?? payload.kind);
  const finish = () => { const timer = timers.findLast((item) => !item.off); timer.off = true; timer.fn(); };
  return { service, donate, plays: () => names('play'), clears: () => names('clear'), finish };
}

test('隱藏時收掉正在演的那一個且不補演，其他的解除後照順序演', () => {
  const h = show();
  h.donate('一'); h.donate('二');
  assert.deepEqual(h.plays(), ['一']);
  h.service.setHidden(true);
  assert.deepEqual(h.clears(), ['donation'], '收場要走原本的 clear，BGM 才會恢復音量');
  h.donate('三');
  assert.deepEqual(h.plays(), ['一'], '隱藏中不可以開演');
  assert.equal(h.service.status().waiting, 2);
  assert.equal(h.service.status().hidden, true);
  h.service.setHidden(false);
  assert.deepEqual(h.plays(), ['一', '二']);
  h.finish();
  assert.deepEqual(h.plays(), ['一', '二', '三']);
});

test('隱藏很久也不會悄悄丟掉第七筆以後的斗內；「馬上播」在隱藏中不生效', () => {
  const h = show();
  h.service.setHidden(true);
  for (let i = 0; i < 12; i += 1) assert.equal(h.donate(`觀眾${i}`).waiting, true);
  assert.equal(h.service.releaseWaiting(), false);
  assert.equal(h.service.status().waiting, 12);
  assert.deepEqual(h.plays(), []);
});

test('唱歌中解除隱藏，演出仍等歌停下來', () => {
  const h = show();
  h.service.setSongState(true);
  h.donate('一');
  h.service.setHidden(true);
  h.service.setHidden(false);
  assert.deepEqual(h.plays(), []);
  h.service.setSongState(false, 'pause');
  h.finish();
  assert.deepEqual(h.plays(), ['一']);
});

test('隱藏中歌曲停下、倒數走完也不開演，解除後才演', () => {
  const h = show();
  h.service.setSongState(true);
  h.donate('一');
  h.service.setHidden(true);
  h.service.setSongState(false, 'end');
  h.finish();
  assert.deepEqual(h.plays(), []);
  h.service.setHidden(false);
  assert.deepEqual(h.plays(), ['一']);
});

test('試播：隱藏中說明原因，排隊中的試播不會在解除時突然冒出來', () => {
  const h = show();
  h.service.test('raid'); h.service.test('donation', { tier: 'd1' });
  h.service.setHidden(true);
  const handlers = {};
  registerOverlayShowHandlers({}, { clientType: 'controller', on: (event, fn) => { handlers[event] = fn; } }, { getOverlayShow: () => h.service });
  let reply;
  handlers['overlay-show:test']({ kind: 'raid' }, (result) => { reply = result; });
  assert.equal(reply.code, 'OVERLAY_TEST_HIDDEN');
  h.service.setHidden(false);
  assert.equal(h.plays().length, 1);
});

test('面板與 Stream Deck 共用同一個入口；沒有演出服務時也不出錯', () => {
  const sent = [], calls = [];
  const io = { emit: (event) => sent.push(event) };
  const ctx = { playState: { emergencyHide: false }, trackOffsets: new Map(), persistState() {}, broadcastState() {}, getPublicState: () => ({}),
    onCardEmergencyHide: () => calls.push('cards'), overlayShow: { setHidden: (on) => calls.push(on) } };
  const run = createDeckCommands(io, ctx);
  assert.equal(run('hide-toggle').message, 'hidden');
  assert.equal(run('hide-toggle').message, 'visible');
  assert.deepEqual(sent, ['emergency:hide', 'emergency:show']);
  assert.deepEqual(calls, [true, 'cards', false]);
  const bare = { playState: {} };
  setEmergencyHide(bare, io, true);
  assert.equal(bare.playState.emergencyHide, true);
});

function page(search = '') {
  const style = new Map(), events = {};
  vm.runInNewContext(read('public/js/emergency-hide.js'), {
    location: { search }, URLSearchParams,
    document: { body: { style: { setProperty: (name, value, priority) => style.set(name, `${value} ${priority}`), removeProperty: (name) => style.delete(name) } } },
    SocketClient: { on: (event, fn) => { events[event] = fn; } },
  });
  return { style, send: (event, data) => events[event]?.(data) };
}

test('來源頁：隱藏、解除，以及換歌時只靠 state:sync 解除', () => {
  const p = page();
  p.send('emergency:hide');
  assert.equal(p.style.get('opacity'), '0 important');
  assert.equal(p.style.get('transition'), 'none important');
  p.send('state:sync', {});
  assert.equal(p.style.has('opacity'), true, '沒帶旗標的狀態不可以當成解除');
  p.send('state:sync', { emergencyHide: false });
  assert.equal(p.style.size, 0);
  p.send('state:sync', { emergencyHide: true });
  assert.equal(p.style.has('opacity'), true);
  p.send('emergency:show');
  assert.equal(p.style.size, 0);
});

test('面板裡的預覽與示範不隱藏', () => {
  for (const search of ['?preview=1', '?demo=1', '?demo=celebrate']) {
    const p = page(search);
    p.send('emergency:hide');
    assert.equal(p.style.size, 0, search);
  }
});

test('每一個 OBS 來源頁都有接緊急隱藏，順序在連線程式之後', () => {
  for (const name of ['setlist', 'practice-overlay', 'christmas', 'halloween', 'moon']) {
    const html = read(`public/${name}.html`);
    assert.ok(html.indexOf('/js/emergency-hide.js') > html.indexOf('/js/socket-client.js'), name);
  }
  // 歌詞頁與觀眾演出頁的演出層：收到隱藏當下就收掉，不跑退場動畫。
  assert.match(read('public/js/overlay-show.js'), /on\('emergency:hide', dropNow\)/);
});
