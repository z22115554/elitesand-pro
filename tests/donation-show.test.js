'use strict';
// 斗內演出：金額換算與分級、佇列規則（開關、去重、最低金額、留言開關）、手動斗內與試播的 socket 入口。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const tiers = require('../server/services/donation-tiers');
const { createOverlayShow } = require('../server/services/overlay-show');
const registerOverlayShowHandlers = require('../server/routes/handlers/overlay-show');

// 預設假裝還沒有任何斗內畫面，秒數走備用表；測畫面清單的地方自己帶 donationCatalog
function makeService({ donationCatalog = [], random, saved = null } = {}) {
  const sent = [];
  const service = createOverlayShow({
    emit: (event, payload) => sent.push({ event, payload }),
    store: { load: () => saved, save: (value) => { saved = value; } },
    timers: { setTimeout: () => 0, clearTimeout: () => {} },
    donationCatalog,
    ...(random ? { random } : {}),
  });
  const plays = () => sent.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload);
  return { service, plays };
}

test('斗內主題標題：輸入法選字或連按 Enter 不模擬離開欄位，正式 Enter 照常儲存', () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '../public/js/app-donation-show.js'), 'utf8');
  const start = src.indexOf("themeList?.addEventListener('keydown',");
  const end = src.indexOf("\n  themeList?.addEventListener('change',", start);
  assert.ok(start >= 0 && end > start, 'actual delegated title keyboard handler exists');
  let handler;
  vm.runInNewContext(src.slice(start, end), {
    themeList: { addEventListener(type, listener) { assert.equal(type, 'keydown'); handler = listener; } },
  });

  let commits = 0;
  const title = {
    closest(selector) { return selector === 'input[data-donation-title]' ? this : null; },
    blur() { commits++; },
  };
  const dispatch = (patch) => handler({ target: title, key: 'Enter', keyCode: 13, ...patch });
  dispatch({ isComposing: true });
  dispatch({ keyCode: 229 });
  dispatch({ repeat: true });
  dispatch({ key: 'Escape' });
  assert.equal(commits, 0);
  dispatch({ target: { closest: () => null, blur: () => assert.fail('not the title input') } });
  dispatch({ isComposing: false });
  assert.equal(commits, 1, 'non-composing Enter on the title retains its existing blur/save');
});

const D4_ONLY = [{ id: 'd4', variants: [{ index: 0, name: '全場起立', dur: 13 }, { index: 1, name: '夜市大獎', dur: 13 }, { index: 2, name: '激熱斗內', dur: 12.5 }] }];

test('主題與畫面：還沒畫面的級數暫用最近有畫面的級數，秒數讀畫面清單，主題照勾選', () => {
  const { service, plays } = makeService({ donationCatalog: D4_ONLY, random: () => 0.99 });
  service.updateSettings({ donations: { enabled: true, themesOff: [0, 1] } });
  const r = service.handleDonation({ eventId: 'a', source: 'manual', name: 'A', amount: 50 });
  assert.equal(r.ok, true);
  assert.equal(r.tier, 'd1', '回報給面板的是金額實際的級數');
  const show = plays()[0];
  assert.deepEqual({ tier: show.payload.tier, level: show.payload.level, variant: show.payload.variant }, { tier: 'd4', level: 'd1', variant: 2 });
  assert.equal(show.durationMs, 12500);

  // 勾兩個：輪流不連續重複
  service.skip();
  service.updateSettings({ donations: { themesOff: [2] } });
  const picks = [];
  for (let i = 0; i < 4; i += 1) {
    service.handleDonation({ eventId: `b${i}`, source: 'manual', name: 'B', amount: 9000 });
    picks.push(plays().at(-1).payload.variant);
    service.skip();
  }
  assert.ok(picks.every((v) => v === 0 || v === 1), `只演勾選的主題：${picks}`);
  for (let i = 1; i < picks.length; i += 1) assert.notEqual(picks[i], picks[i - 1], '同一級不連續重複');

  // 試播可以指定沒勾的主題
  assert.ok(service.test('donation', { tier: 'd4', variant: 2 }));
  assert.equal(plays().at(-1).payload.variant, 2);

  // 全部取消：演第一個主題，不會什麼都不演
  service.skip();
  service.updateSettings({ donations: { themesOff: [0, 1, 2] } });
  service.handleDonation({ eventId: 'c', source: 'manual', name: 'C', amount: 9000 });
  assert.equal(plays().at(-1).payload.variant, 0);
});

test('新主題只做了 d4：只勾新主題時小額斗內演新主題的 d4，舊主題照樣演自己的級數', () => {
  const catalog = [
    { id: 'd1', variants: [{ index: 0, name: 'a', dur: 5 }, { index: 1, name: 'b', dur: 5 }, { index: 2, name: 'c', dur: 5 }] },
    { id: 'd4', variants: [0, 1, 2, 3, 4].map((index) => ({ index, name: `v${index}`, dur: 13 })) },
  ];
  const { service, plays } = makeService({ donationCatalog: catalog });
  service.updateSettings({ donations: { enabled: true, themesOff: [0, 1, 2, 4] } });
  service.handleDonation({ eventId: 'n', source: 'manual', name: 'N', amount: 10 });
  assert.deepEqual(
    { tier: plays().at(-1).payload.tier, level: plays().at(-1).payload.level, variant: plays().at(-1).payload.variant, ms: plays().at(-1).durationMs },
    { tier: 'd4', level: 'd1', variant: 3, ms: 13000 },
  );
  service.skip();
  service.updateSettings({ donations: { themesOff: [1, 2, 3, 4] } });
  service.handleDonation({ eventId: 'o', source: 'manual', name: 'O', amount: 10 });
  assert.deepEqual({ tier: plays().at(-1).payload.tier, variant: plays().at(-1).payload.variant, ms: plays().at(-1).durationMs }, { tier: 'd1', variant: 0, ms: 5000 });
});

test('主題設定：記取消勾選的主題，新主題預設會加入；只收合理的編號', () => {
  assert.deepEqual(tiers.normalizeDonationSettings({ themesOff: [2, 2, '1', -1, 1.5, 99] }).themesOff, [1, 2]);
  assert.deepEqual(tiers.normalizeDonationSettings(undefined, { enabled: true }).themesOff, []);
  assert.deepEqual(tiers.normalizeDonationSettings({ minTwd: 5 }, { themesOff: [3] }).themesOff, [3], '沒帶就沿用');
});

test('最後一幕延長：預設 0 秒、限制為 0～20 的整數、部分更新沿用原值', () => {
  assert.equal(tiers.normalizeDonationSettings().holdExtraSec, 0);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: -5 }).holdExtraSec, 0);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: 20 }).holdExtraSec, 20);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: 25 }).holdExtraSec, 20);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: 30 }).holdExtraSec, 20);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: 31 }).holdExtraSec, 20);
  const { service } = makeService({ saved: { donations: { holdExtraSec: 30 } } });
  assert.equal(service.getSettings().donations.holdExtraSec, 20);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: '無效' }, { holdExtraSec: 7 }).holdExtraSec, 0);
  assert.equal(tiers.normalizeDonationSettings({ holdExtraSec: 4.6 }).holdExtraSec, 5);
  assert.equal(tiers.normalizeDonationSettings({ showMessage: false }, { holdExtraSec: 7 }).holdExtraSec, 7);
});

test('只有支援延長的主題會增加排程時間與 holdSec，實際斗內與試播都適用', () => {
  const donationCatalog = [{ id: 'd4', variants: [{ index: 0, dur: 12.5, hold: true }, { index: 1, dur: 13 }] }];
  const { service, plays } = makeService({ donationCatalog });
  service.updateSettings({ donations: { enabled: true, holdExtraSec: 7, themesOff: [1] } });
  assert.ok(service.handleDonation({ amount: 5000 }).ok);
  assert.equal(plays().at(-1).durationMs, 19500);
  assert.equal(plays().at(-1).payload.holdSec, 7);

  service.skip();
  assert.ok(service.test('donation', { tier: 'd4', variant: 0 }));
  assert.equal(plays().at(-1).durationMs, 19500);
  assert.equal(plays().at(-1).payload.holdSec, 7);

  service.skip();
  assert.ok(service.test('donation', { tier: 'd4', variant: 1 }));
  assert.equal(plays().at(-1).durationMs, 13000);
  assert.equal(plays().at(-1).payload.holdSec, 0);
});

const HOLD_CATALOG = [{ id: 'd4', variants: [{ index: 0, dur: 12.5, hold: true }] }];

test('取出斗內準備開演時才看後面有沒有通知，最後一場仍可延長', () => {
  const { service, plays } = makeService({ donationCatalog: HOLD_CATALOG });
  service.updateSettings({ donations: { enabled: true, holdExtraSec: 7 } });
  assert.ok(service.test('alert', { tier: 'sub' }));
  const first = service.handleDonation({ amount: 5000 });
  const last = service.handleDonation({ amount: 5000 });
  assert.ok(first.ok && last.ok);
  assert.equal(plays().length, 1);

  service.skip();
  assert.equal(plays().at(-1).id, first.id);
  assert.equal(plays().at(-1).durationMs, 12500);
  assert.equal(plays().at(-1).payload.holdSec, 0);

  service.skip();
  assert.equal(plays().at(-1).id, last.id);
  assert.equal(plays().at(-1).durationMs, 19500);
  assert.equal(plays().at(-1).payload.holdSec, 7);
});

test('唱歌時等待中的通知也會讓面板斗內試播略過延長', () => {
  const { service, plays } = makeService({ donationCatalog: HOLD_CATALOG });
  service.updateSettings({ donations: { holdExtraSec: 7 }, raid: { enabled: true } });
  service.setSongState(true);
  const raid = service.handleRaid({ fromName: 'Raider', viewers: 10 });
  assert.ok(raid.ok && raid.waiting);
  assert.equal(plays().length, 0);
  assert.ok(service.test('donation', { tier: 'd4', variant: 0 }));
  assert.equal(plays().length, 1);
  assert.equal(plays()[0].kind, 'donation');
  assert.equal(plays()[0].durationMs, 12500);
  assert.equal(plays()[0].payload.holdSec, 0);
});

test('唱歌時暫緩：自動播下一首要先暫緩排隊中的斗內，再收掉上一首的明信片', (t) => {
  const library = require('../server/services/library-store');
  t.mock.method(library, 'audioExists', () => true);
  t.mock.method(library, 'recordPlay', () => {});
  const registerPlayback = require('../server/routes/handlers/playback');
  for (const [singing, autoplay, wait] of [['wait', true, true], ['wait', false, false], ['now', true, false]]) {
    const { service, plays } = makeService();
    service.updateSettings({ donations: { enabled: true }, alerts: { timing: { singing } } });
    const handlers = {};
    registerPlayback({ emit() {} }, { on: (event, fn) => { handlers[event] = fn; } }, {
      playState: {}, overlayShow: service,
      trackOffsets: new Map(), trackPitch: new Map(), trackSpeed: new Map(), manualLyricsCache: new Map(),
      getEffectiveLyrics: () => null, persistState() {}, emitSetlist() {}, recordSessionSong() {}, broadcastState() {},
    });
    service.armPostcard('row-a', { message: 'hello' });
    handlers['play:track']({ id: 'a', entryId: 'row-a', title: 'A', filename: 'a.wav', autoplay: true });
    handlers['play:toggle'](false);
    const donation = service.handleDonation({ amount: 100 });
    assert.ok(donation.ok && !donation.waiting);
    assert.equal(service.snapshot().queued, 1);
    handlers['play:track']({ id: 'b', entryId: 'row-b', title: 'B', filename: 'b.wav', autoplay });
    assert.equal(service.snapshot().waiting, wait ? 1 : 0);
    assert.deepEqual(plays().map(p => p.kind), wait ? ['postcard'] : ['postcard', 'donation']);
    service.releaseWaiting();
    assert.deepEqual(plays().map(p => p.kind), ['postcard', 'donation']);
    assert.equal(plays()[1].id, donation.id);
  }
});

test('金額換算：外幣換成約當新台幣分級，金額文字照幣別排', () => {
  assert.equal(tiers.toTwd(100, 'TWD'), 100);
  assert.equal(tiers.toTwd(10, 'usd'), 320);
  assert.equal(tiers.toTwd(50, 'XYZ'), 50, '不認得的幣別當新台幣');
  assert.equal(tiers.toTwd(-5, 'TWD'), 0);
  assert.equal(tiers.formatAmount(1000, 'TWD'), 'NT$1,000');
  assert.equal(tiers.formatAmount(4.5, 'USD'), 'US$4.5');
  assert.equal(tiers.formatAmount(500, 'JPY'), '¥500');
  assert.equal(tiers.formatAmount(7, 'CHF'), '7 CHF');
});

test('門檻：後一級不能比前一級低，最低金額會把門檻往上推', () => {
  const s = tiers.normalizeDonationSettings({ minTwd: 200, steps: { d2: 50, d3: 40, d4: 3000 } });
  assert.deepEqual(s.steps, { d2: 200, d3: 200, d4: 3000 });
  assert.equal(tiers.tierForTwd(199, s.steps), 'd1');
  assert.equal(tiers.tierForTwd(200, s.steps), 'd3', '同時達到用大的那一級');
  assert.equal(tiers.tierForTwd(5000, s.steps), 'd4');
  const old = tiers.normalizeDonationSettings(undefined, undefined);
  assert.equal(old.enabled, false, '舊存檔沒有斗內設定：預設關閉');
});

test('新設定預設為四級，門檻從新台幣 1、100、500、2000 元起', () => {
  const { minTwd, steps } = tiers.normalizeDonationSettings();
  assert.equal(minTwd, 1);
  assert.deepEqual(steps, { d2: 100, d3: 500, d4: 2000 });
  assert.deepEqual([1, 99, 100, 499, 500, 1999, 2000].map((amount) => tiers.tierForTwd(amount, steps)),
    ['d1', 'd1', 'd2', 'd2', 'd3', 'd3', 'd4']);
  assert.equal(tiers.TIER_DURATION_MS.d4, 13000);
});

test('讀取舊斗內存檔時沿用最高級的門檻與其他設定', () => {
  const savedDonations = {
    enabled: true, showMessage: false, holdExtraSec: 10, minTwd: 5, themesOff: [1, 7],
    steps: { d2: 120, d3: 600, d4: 3000, d5: 4500 },
  };
  const { service } = makeService({ saved: { donations: savedDonations } });
  // 舊存檔沒有自訂標題：補上三個聖誕主題的空字串（＝用預設標題）
  const expected = { ...savedDonations, steps: { d2: 120, d3: 600, d4: 4500 }, themeTitles: { 8: '', 9: '', 10: '' } };
  assert.deepEqual(service.getSettings().donations, expected);
  assert.deepEqual(tiers.normalizeDonationSettings({}, savedDonations), expected);
  assert.equal(service.updateSettings({ donations: { steps: { d4: 4200 } } }).donations.steps.d4, 4200);
  assert.equal(savedDonations.steps.d4, 3000, '不覆寫原存檔物件');
});

test('斗內佇列：關閉時不演、去重、低於最低金額不演、留言開關', () => {
  const { service, plays } = makeService();
  assert.equal(service.handleDonation({ eventId: '1', source: 'nekolive', name: 'A', amount: 100 }).reason, 'disabled');
  service.updateSettings({ donations: { enabled: true, minTwd: 30 } });
  assert.equal(service.handleDonation({ eventId: '2', source: 'nekolive', name: 'B', amount: 20 }).reason, 'below-min');
  const ok = service.handleDonation({ eventId: '3', source: 'nekolive', name: 'C\n\u0007', amount: 600, message: '晚安\n<b>x</b>' });
  assert.equal(ok.ok, true);
  assert.equal(ok.tier, 'd3');
  assert.equal(service.handleDonation({ eventId: '3', source: 'nekolive', name: 'C', amount: 600 }).reason, 'duplicate');
  assert.equal(service.handleDonation({ eventId: '3', source: 'manual', name: 'C', amount: 600 }).ok, true, '不同來源的同編號不算重複');
  const first = plays()[0];
  assert.equal(first.kind, 'donation');
  assert.equal(first.durationMs, tiers.TIER_DURATION_MS.d3);
  assert.deepEqual(
    { name: first.payload.name, message: first.payload.message, amountText: first.payload.amountText, source: first.payload.source },
    { name: 'C', message: '晚安 <b>x</b>', amountText: 'NT$600', source: 'nekolive' },
  );
  service.updateSettings({ donations: { showMessage: false } });
  service.skip();
  service.handleDonation({ eventId: '4', source: 'manual', name: 'D', amount: 100, message: '不該出現' });
  service.skip();
  assert.equal(plays().at(-1).payload.message, '');
});

test('匿名斗內不帶名字；試播不看開關、馬上演', () => {
  const { service, plays } = makeService();
  service.updateSettings({ donations: { enabled: true } });
  service.handleDonation({ eventId: 'a', source: 'nekolive', name: 'Secret', anonymous: true, amount: 100 });
  assert.equal(plays()[0].payload.name, '');
  assert.equal(plays()[0].payload.anonymous, true);
  const { service: s2, plays: p2 } = makeService();
  assert.ok(s2.test('donation', { tier: 'd4' }));
  assert.equal(p2()[0].payload.tier, 'd4');
  assert.equal(p2()[0].payload.amount, 2000, '沒填金額就用該級門檻');
});

test('手動斗內與試播的 socket 入口：只給桌面面板，欄位清洗', () => {
  const handlers = {};
  const calls = [];
  const fakeService = {
    status: () => ({ hidden: false }),
    handleDonation: (input) => { calls.push(['donate', input]); return { ok: true, tier: 'd1' }; },
    test: (kind, options) => { calls.push(['test', kind, options]); return 'id'; },
  };
  const socket = { clientType: 'controller', on: (event, fn) => { handlers[event] = fn; } };
  registerOverlayShowHandlers({}, socket, { getOverlayShow: () => fakeService });
  let reply = null;
  handlers['overlay-show:donate']({ name: 'X', amount: '150', currency: 'twd', message: 'm', anonymous: 'yes', extra: 1 }, (r) => { reply = r; });
  assert.equal(reply.ok, true);
  const [, input] = calls[0];
  assert.equal(input.source, 'manual');
  assert.equal(input.amount, 150);
  assert.equal(input.anonymous, false, '只有真的 true 才算匿名');
  assert.ok(input.eventId);
  handlers['overlay-show:donate']({ amount: 0 }, (r) => { reply = r; });
  assert.equal(reply.reason, 'no-amount');
  handlers['overlay-show:test']({ kind: 'donation', tier: 'd2', amount: 99 }, (r) => { reply = r; });
  assert.equal(reply.ok, true);
  assert.equal(calls.at(-1)[1], 'donation');

  const remoteHandlers = {};
  registerOverlayShowHandlers({}, { clientType: 'remote', on: (event, fn) => { remoteHandlers[event] = fn; } }, { getOverlayShow: () => fakeService });
  assert.equal(remoteHandlers['overlay-show:donate'], undefined, '手機遙控不能觸發斗內');
});

test('NekoLive 路由：開始授權與解除連結要 PIN，回呼不用（靠 state）；Electron 只放行 NekoLive 授權頁', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server/routes/nekolive-auth.js'), 'utf8');
  assert.match(src, /router\.get\('\/api\/nekolive\/status', requirePin/);
  assert.match(src, /router\.post\('\/api\/nekolive\/authorize', requirePin/);
  assert.match(src, /router\.post\('\/api\/nekolive\/disconnect', requirePin/);
  assert.match(src, /router\.get\(CALLBACK_PATH, async/);
  const index = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  assert.match(index, /require\('\.\/routes\/nekolive-auth'\)\(nekolive/);
  assert.match(index, /emitToControlClients\(io, 'nekolive:status'/, '連結狀態只推給控制端');
  const shell = fs.readFileSync(path.join(__dirname, '../electron/shell.js'), 'utf8');
  assert.match(shell, /isNekoliveAuthorizeUrl\(url\)/);
});

test('斗內演出跟訂閱演出一樣：BGM 讓路、多留舞台載入時間', () => {
  const bgm = fs.readFileSync(path.join(__dirname, '../public/js/app-bgm.js'), 'utf8');
  assert.match(bgm, /message\.kind !== 'donation'/, 'BGM 讓路要包含斗內演出');
  const service = fs.readFileSync(path.join(__dirname, '../server/services/overlay-show.js'), 'utf8');
  assert.match(service, /active\.kind === KIND_ALERT \|\| active\.kind === KIND_DONATION\) \? ALERT_START_SLACK_MS/);
});

test('觀眾演出選獨立來源時，斗內演出與收場都送到獨立來源', () => {
  const sent = [];
  const service = createOverlayShow({
    emit: (event, payload, output) => sent.push({ event, payload, output }),
    store: { load: () => null, save() {} },
    timers: { setTimeout: () => 0, clearTimeout: () => {} },
    donationCatalog: [],
  });
  service.updateSettings({ output: 'standalone', donations: { enabled: true } });
  assert.equal(service.handleDonation({ eventId: 'x', source: 'manual', name: 'A', amount: 500 }).ok, true);
  const play = sent.find((item) => item.event === 'overlay-show:play');
  assert.equal(play.payload.kind, 'donation');
  assert.equal(play.output, 'standalone');
  service.skip();
  assert.equal(sent.find((item) => item.event === 'overlay-show:clear').output, 'standalone');
});

// 2026-12-10：斗內演出上線，入口打開（之前用 data-held-feature 藏著）。
test("斗內演出上線：斗內分頁與觀眾演出卡片的開關都看得到，更新說明列出斗內演出", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const tab = html.match(/<button[^>]*data-group="donation"[^>]*>/);
  assert.ok(tab && !tab[0].includes("data-held-feature"), "斗內分頁要看得到");
  const cardSwitch = html.match(/<div class="switch-row"[^>]*>[^\n]*id="donation-show-enabled"[^>]*>/);
  assert.ok(cardSwitch && !cardSwitch[0].includes("data-held-feature"), "觀眾演出卡片的斗內開關要看得到");
  const WhatsNew = require("../public/js/whats-new-data");
  const allItems = [...WhatsNew.UNRELEASED, ...WhatsNew.RELEASES.flatMap((r) => r.items)];
  assert.ok(allItems.some((item) => item.feature === "donation-show"), "更新說明要列斗內演出");
});

test('同一份斗內主題設定推播保留正在編輯的輸入節點，仍更新其他欄位與語言', () => {
  const vm = require('node:vm');
  const code = fs.readFileSync(path.join(__dirname, '../public/js/app-donation-show.js'), 'utf8');
  const first = code.indexOf('  function label(key, fallback)');
  const end = code.indexOf('  // 自訂標題：', first);
  assert.ok(first >= 0 && end > first);
  let locale = 'zh-TW';
  const doc = { activeElement: null };
  const tree = (tag) => ({
    tag, children: [], dataset: {}, attrs: {},
    classList: { add() {} },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this.attrs[name] = value; },
    focus() { doc.activeElement = this; },
    setSelectionRange() {},
    findAll() { return [this, ...this.children.flatMap(child => child.findAll())]; },
  });
  doc.createElement = tree;
  const list = tree('ul');
  list.contains = (target) => list.findAll().includes(target);
  list.replaceChildren = (...next) => { list.children = next; };
  list.querySelectorAll = (selector) => list.findAll().filter(n => n.tag === 'input' &&
    (selector.includes('donation-title') ? Object.hasOwn(n.dataset, 'donationTitle') : Object.hasOwn(n.dataset, 'donationTheme')));
  list.querySelector = (selector) => list.findAll().find(n => selector === `[data-focus-key="${n.dataset.focusKey}"]`);
  const scope = {
    document: doc, window: { I18n: { current: () => locale } },
    themeList: list, themes: [{ index: 8, tier: 'd4', name: 'A' }, { index: 9, tier: 'd4', name: 'B' }],
    donations: { themeTitles: { '8': '原有標題', '9': '另一筆' } }, TITLE_MAX: 16, TITLE_THEMES: ['8', '9', '10'],
    t: key => locale + ':' + key,
  };
  vm.runInNewContext(code.slice(first, end), scope);
  scope.renderThemes();
  const [current, peer] = list.querySelectorAll('input[data-donation-title]');
  current.focus(); current.value = '草稿ㄕㄥ';
  scope.donations = { themeTitles: { '8': '伺服器內容', '9': '更新的另一筆' }, themesOff: [9] };
  scope.renderThemes();
  const [stillCurrent, stillPeer] = list.querySelectorAll('input[data-donation-title]');
  assert.equal(stillCurrent, current, 'replacing a focused native IME input ends composition');
  assert.equal(doc.activeElement, current);
  assert.equal(current.value, '草稿ㄕㄥ');
  assert.equal(stillPeer, peer);
  assert.equal(peer.value, '更新的另一筆');
  assert.equal(list.querySelectorAll('input[data-donation-theme]')[1].checked, false);
  doc.activeElement = null;
  scope.renderThemes();
  assert.equal(current.value, '伺服器內容');
  locale = 'en';
  scope.renderThemes();
  assert.match(list.querySelectorAll('input[data-donation-title]')[0].attrs['aria-label'], /^en:/);
});
