'use strict';

// 核心回歸測試（訂閱／贈訂／揪團演出）。由 tests/run-tests.js 依序載入，不要單獨執行。
const {
  fs,
  path,
  test,
  eq,
  ok,
} = require('./core-harness');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const overlay = require('../server/services/overlay-show');
const { toSupportEvent } = require('../server/services/twitch-service');

function makeHarness({ initial = null, random = () => 0 } = {}) {
  const events = [];
  const pending = [];
  let saved = null;
  const timers = {
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; pending.push(timer); return timer; },
    clearTimeout: (timer) => { if (timer) timer.cleared = true; },
  };
  const service = overlay.createOverlayShow({
    emit: (event, payload, output) => events.push({ event, payload, output }),
    store: { load: () => initial, save: (value) => { saved = value; } },
    timers,
    random,
  });
  const fire = () => { const timer = pending.find((item) => !item.cleared); if (timer) { timer.cleared = true; timer.fn(); } };
  const plays = () => events.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload);
  return { service, events, pending, fire, plays, getSaved: () => saved };
}

test('訂閱演出：預設全部關閉，舊版存檔（沒有 alerts）讀進來也有完整預設值', () => {
  const fresh = makeHarness().service.getSettings();
  eq(fresh.alerts.subEnabled, false);
  eq(fresh.alerts.giftEnabled, false);
  eq(fresh.raid.mode, 'card', '揪團預設維持原本的角落小卡');
  eq(JSON.stringify(fresh.alerts.giftMin), JSON.stringify({ g5: 5, g10: 10, g25: 25, g50: 50, g100: 100 }));
  eq(JSON.stringify(fresh.alerts.raidMin), JSON.stringify({ r2: 10, r3: 50, r4: 200 }));
  const legacy = makeHarness({ initial: { raid: { enabled: true, minViewers: 3, style: 'neon' }, postcard: { durationSec: 12 } } }).service.getSettings();
  eq(legacy.raid.enabled, true);
  eq(legacy.raid.style, 'neon');
  eq(legacy.raid.mode, 'card');
  eq(legacy.alerts.volume, 70);
  eq(legacy.alerts.off.length, 0);
});

test('訂閱演出：門檻填反會往上推（可以相同），局部更新不影響其他欄位', () => {
  const h = makeHarness();
  const next = h.service.updateSettings({ alerts: { giftMin: { g5: 3, g10: 2 }, raidMin: { r2: 500 } } });
  eq(next.alerts.giftMin.g5, 3);
  eq(next.alerts.giftMin.g10, 3, '後一級不可低於前一級，但可以一樣');
  eq(next.alerts.giftMin.g25, 25);
  eq(next.alerts.raidMin.r2, 500);
  eq(next.alerts.raidMin.r3, 500);
  eq(next.alerts.raidMin.r4, 500);
  const after = h.service.updateSettings({ alerts: { volume: 250 } });
  eq(after.alerts.volume, 100, '音量夾在 0～100');
  eq(after.alerts.giftMin.g5, 3, '只改音量時門檻不變');
  eq(h.service.updateSettings({ raid: { durationSec: 9 } }).alerts.volume, 100, '只改揪團設定時 alerts 不變');
  ok(h.getSaved() && h.getSaved().alerts, '設定要存檔');
});

test('訂閱演出：整級開關——關掉的等級改演下一個比較小的，全部更小的都關了就不演（預設全開）', () => {
  const h = makeHarness();
  eq(JSON.stringify(h.service.getSettings().alerts.tierOff), '[]', '預設全開');
  h.service.updateSettings({ alerts: { giftEnabled: true, tierOff: ['g25', 'g1', 'sub', 'nope', 'g25'] }, raid: { enabled: true, mode: 'show', minViewers: 1 } });
  eq(JSON.stringify(h.service.getSettings().alerts.tierOff), JSON.stringify(['g25', 'g1']), '只收贈訂／揪團的等級、去重');
  eq(h.service.handleSupport({ eventId: 'o1', type: 'gift', name: 'a', count: 30 }).tier, 'g10', '特大關掉：30 份改演大量');
  eq(h.service.handleSupport({ eventId: 'o2', type: 'gift', name: 'a', count: 60 }).tier, 'g50', '超大照常');
  eq(h.service.handleSupport({ eventId: 'o3', type: 'gift', name: 'a', count: 1 }).reason, 'tier-off', '最小一級關掉：1 份不演');
  eq(h.service.handleSupport({ eventId: 'o4', type: 'gift', name: 'a', count: 5 }).tier, 'g5', '少量照常');
  h.service.updateSettings({ alerts: { tierOff: ['r1', 'r2'] } });
  eq(h.service.handleRaid({ eventId: 'or1', fromName: 'A', viewers: 20 }).reason, 'tier-off', '揪團小與中都關：20 人不演');
  eq(h.service.handleRaid({ eventId: 'or2', fromName: 'B', viewers: 60 }).tier, 'r3', '大照常');
  h.service.updateSettings({ raid: { mode: 'card' } });
  ok(h.service.handleRaid({ eventId: 'or3', fromName: 'C', viewers: 20 }).ok, '角落小卡模式不受等級開關影響');
});

test('訂閱演出：門檻全自訂——全部設成 1 時，1 份贈訂、1 人揪團就演最大的那一級', () => {
  const h = makeHarness();
  const next = h.service.updateSettings({ alerts: { giftEnabled: true, giftMin: { g5: 1, g10: 1, g25: 1, g50: 1, g100: 1 }, raidMin: { r2: 1, r3: 1, r4: 1 } }, raid: { enabled: true, mode: 'show', minViewers: 1 } });
  eq(JSON.stringify(next.alerts.giftMin), JSON.stringify({ g5: 1, g10: 1, g25: 1, g50: 1, g100: 1 }), '最低可以到 1、可以全部一樣');
  eq(h.service.handleSupport({ eventId: 'one', type: 'gift', name: 'a', count: 1 }).tier, 'g100', '送 1 份就演最大的');
  eq(h.service.handleRaid({ eventId: 'r-one', fromName: 'Tiny', viewers: 1 }).tier, 'r4', '1 人揪團就演最大的');
  eq(h.service.updateSettings({ alerts: { giftMin: { g5: 0, g10: -3 } } }).alerts.giftMin.g5, 1, '小於 1 夾回 1');
});

test('訂閱演出：停用清單只收目錄裡有的演出，而且每一級至少留一種', () => {
  const h = makeHarness();
  const next = h.service.updateSettings({ alerts: { off: ['g10:0', 'g10:0', 'nope:1', 'g5:99', 'sub:0', 'sub:1', 'sub:2', 'sub:3', 'sub:4', 42] } });
  ok(next.alerts.off.includes('g10:0'));
  ok(!next.alerts.off.some((item) => item.startsWith('nope') || item === 'g5:99'));
  eq(next.alerts.off.filter((item) => item.startsWith('sub:')).length, 4, '整級都停用時自動留下一種');
});

test('訂閱演出：贈訂依份數落到對應等級，沒開就不演，同一事件不演兩次', () => {
  const h = makeHarness();
  eq(h.service.handleSupport({ eventId: 'a', type: 'gift', name: 'x', count: 10 }).reason, 'disabled');
  h.service.updateSettings({ alerts: { giftEnabled: true } });
  const cases = [[1, 'g1'], [4, 'g1'], [5, 'g5'], [9, 'g5'], [10, 'g10'], [24, 'g10'], [25, 'g25'], [50, 'g50'], [99, 'g50'], [100, 'g100'], [5000, 'g100']];
  cases.forEach(([count, tier], index) => {
    const result = h.service.handleSupport({ eventId: `g${index}`, type: 'gift', name: 'Friend', count });
    if (result.ok) eq(result.tier, tier, `${count} 份應該是 ${tier}`);
    else eq(result.reason, 'queue-full');
    h.service.clearAll();
  });
  h.service.handleSupport({ eventId: 'dup', type: 'gift', name: 'Friend', count: 3 });
  eq(h.service.handleSupport({ eventId: 'dup', type: 'gift', name: 'Friend', count: 3 }).reason, 'duplicate');
  eq(h.service.handleSupport({ eventId: 'z', type: 'cheer', name: 'x' }).reason, 'unknown-type');
});

test('訂閱演出：自訂門檻後（小型頻道）10 份就能是特大', () => {
  const h = makeHarness();
  h.service.updateSettings({ alerts: { giftEnabled: true, giftMin: { g5: 3, g10: 5, g25: 10, g50: 20, g100: 50 } } });
  eq(h.service.handleSupport({ eventId: '1', type: 'gift', name: 'a', count: 10 }).tier, 'g25');
  h.service.clearAll();
  eq(h.service.handleSupport({ eventId: '2', type: 'gift', name: 'a', count: 50 }).tier, 'g100');
});

test('訂閱演出：送給顯示端的內容——等級、第幾種、份數、清洗過的名字、音量，秒數來自目錄', () => {
  const h = makeHarness();
  h.service.updateSettings({ alerts: { giftEnabled: true, subEnabled: true, volume: 40 } });
  h.service.handleSupport({ eventId: 'a', type: 'gift', name: '  Evil\u0000‮Name\n ', count: 12 });
  const play = h.plays()[0];
  eq(play.kind, 'alert');
  eq(play.payload.tier, 'g10');
  eq(play.payload.n, 12);
  eq(play.payload.name, 'Evil Name', '控制字元與方向覆寫字元要清掉');
  eq(play.payload.volume, 40);
  const tier = overlay.CATALOG.tiers.find((item) => item.id === 'g10');
  eq(play.durationMs, Math.round(tier.variants[play.payload.variant].dur * 1000));
  const timer = h.pending.find((item) => !item.cleared);
  ok(timer.ms > play.durationMs + 1000, '全畫面演出要多留舞台載入的時間才接下一個');
  h.fire();
  ok(h.events.some((item) => item.event === 'overlay-show:clear' && item.payload.kind === 'alert'));
  h.service.handleSupport({ eventId: 'b', type: 'sub', name: '' });
  const sub = h.plays()[1];
  eq(sub.payload.tier, 'sub');
  eq(sub.payload.n, 0, '一般訂閱沒有份數');
  eq(sub.payload.name, '', '匿名留空，畫面上顯示各語言的「觀眾」');
  h.service.clearAll();
  ok(h.service.handleSupport({ eventId: 'c', type: 'resub', name: 'Regular' }).ok, '續訂跟新訂閱用同一個開關');
});

test('訂閱演出：同一級不連續重複，停用的演出不會被挑到', () => {
  const sequence = [0, 0, 0, 0.99, 0.5, 0, 0.99, 0.2, 0.7, 0.1];
  let cursor = 0;
  const h = makeHarness({ random: () => sequence[cursor++ % sequence.length] });
  h.service.updateSettings({ alerts: { giftEnabled: true, off: ['g5:0', 'g5:3'] } });
  const picked = [];
  for (let i = 0; i < 10; i += 1) {
    h.service.handleSupport({ eventId: `p${i}`, type: 'gift', name: 'a', count: 5 });
    picked.push(h.plays().pop().payload.variant);
    h.service.clearAll();
  }
  ok(picked.every((index) => index !== 0 && index !== 3), `停用的不該出現：${picked.join(',')}`);
  ok(picked.every((index, i) => i === 0 || index !== picked[i - 1]), `不可連續重複：${picked.join(',')}`);
  h.service.updateSettings({ alerts: { off: ['g5:0', 'g5:1', 'g5:2', 'g5:3'] } });
  h.service.handleSupport({ eventId: 'only', type: 'gift', name: 'a', count: 5 });
  eq(h.plays().pop().payload.variant, 4, '只剩一種時就一直用那一種');
});

test('訂閱演出：揪團設成全畫面演出時走舞台並依人數分級；設成小卡時維持原本行為', () => {
  const h = makeHarness();
  h.service.updateSettings({ raid: { enabled: true, minViewers: 3, mode: 'show' } });
  eq(h.service.handleRaid({ eventId: 'a', fromName: 'Tiny', viewers: 2 }).reason, 'below-min', '最低人數照舊');
  const mid = h.service.handleRaid({ eventId: 'b', fromName: 'Friend', viewers: 60 });
  eq(mid.tier, 'r3');
  const play = h.plays()[0];
  eq(play.kind, 'alert');
  eq(play.payload.n, 60);
  eq(play.payload.name, 'Friend');
  h.service.clearAll();
  eq(h.service.handleRaid({ eventId: 'c', fromName: 'Big', viewers: 900 }).tier, 'r4');
  h.service.clearAll();
  h.service.updateSettings({ raid: { mode: 'card' } });
  h.service.handleRaid({ eventId: 'd', fromName: 'Friend', viewers: 60 });
  eq(h.plays().pop().kind, 'raid');
});

test('訂閱演出：試播只接受目錄裡的等級；沒指定第幾種就自己挑；揪團試播跟著演出方式走', () => {
  const h = makeHarness();
  eq(h.service.test('alert', { tier: 'nope' }), null);
  eq(h.service.test('alert', { tier: '__proto__' }), null);
  ok(h.service.test('alert', { tier: 'g50', variant: 2, count: 77, name: '小螢' }));
  let play = h.plays().pop();
  eq(play.payload.variant, 2);
  eq(play.payload.n, 77);
  eq(play.payload.name, '小螢');
  h.service.clearAll();
  ok(h.service.test('alert', { tier: 'g25', variant: 99 }));
  play = h.plays().pop();
  ok(play.payload.variant >= 0 && play.payload.variant < 5, '超出範圍的編號改用自動挑選');
  eq(play.payload.n, 25, '沒給份數就用那一級的門檻');
  h.service.clearAll();
  h.service.updateSettings({ raid: { mode: 'show' } });
  ok(h.service.test('raid'));
  eq(h.plays().pop().kind, 'alert');
});

test('訂閱演出：Twitch 聊天室通知的對應——一次送多份只算一次、聯合聊天室別台的不算', () => {
  eq(JSON.stringify(toSupportEvent({ notice_type: 'sub', chatter_user_name: 'A' }, 'm1')), JSON.stringify({ eventId: 'm1', type: 'sub', name: 'A', count: 1 }));
  eq(toSupportEvent({ notice_type: 'resub', chatter_user_login: 'b' }, 'm2').name, 'b');
  eq(toSupportEvent({ notice_type: 'community_sub_gift', chatter_user_name: 'A', community_sub_gift: { total: 10 } }, 'm3').count, 10);
  eq(toSupportEvent({ notice_type: 'sub_gift', chatter_user_name: 'A', sub_gift: { community_gift_id: 'bundle' } }, 'm4'), null, '十連贈訂的逐筆通知要略過');
  const single = toSupportEvent({ notice_type: 'sub_gift', chatter_user_name: 'A', sub_gift: { recipient_user_name: 'B' } }, 'm5');
  eq(single.type, 'gift');
  eq(single.count, 1);
  eq(toSupportEvent({ notice_type: 'sub_gift', chatter_is_anonymous: true, chatter_user_name: 'AnAnonymousGifter', sub_gift: {} }, 'm6').name, '', '匿名贈訂不顯示帳號名');
  for (const type of ['shared_chat_sub', 'shared_chat_community_sub_gift', 'raid', 'announcement', 'bits_badge_tier', undefined]) {
    eq(toSupportEvent({ notice_type: type, chatter_user_name: 'X' }, 'm7'), null, `${type} 不演`);
  }
  eq(toSupportEvent(null, 'm8'), null);
});

test('訂閱演出：Twitch 用聊天室通知（不需要新的授權範圍），訂閱失敗不影響點歌', () => {
  const source = require('./helpers/twitch-service-source')();
  ok(source.includes("createSubscription('channel.chat.notification', { broadcaster_user_id: this.auth.userId, user_id: this.auth.userId })"));
  ok(/channel\.chat\.notification[\s\S]{0,200}catch \(err\)[\s\S]{0,120}訂閱通知未啟用/.test(source), '訂閱通知建立失敗要被吞掉並記錄');
  ok(source.includes("const REQUIRED_SCOPES = Object.freeze(['user:read:chat', 'user:write:chat', 'channel:manage:redemptions']);"), '不可為了訂閱演出多要授權範圍（舊使用者會被要求重新連接）');
  ok(/subscription\.type === 'channel\.chat\.notification'[\s\S]{0,300}this\.onSupport\?\.\(/.test(source));
  ok(read('server/index.js').includes('onSupport: (event) => overlayShow.handleSupport(event)'));
});

test('訂閱演出：只有桌面面板能改設定與試播；顯示端只收到設定內容', () => {
  const handler = read('server/routes/handlers/overlay-show.js');
  const displayBlock = handler.slice(handler.indexOf('function sendSettingsToDisplay'), handler.indexOf('function registerOverlayShowHandlers'));
  ok(displayBlock.includes("socket.emit('overlay-show:settings'"), '顯示端連上就收到設定');
  ok(!displayBlock.includes('socket.on('), '顯示端不可註冊修改或觸發的事件');
  const socketHandler = read('server/routes/socket-handler.js');
  const call = socketHandler.indexOf('registerOverlayShowHandlers.sendSettingsToDisplay(socket, overlayShow)');
  ok(call > 0 && call < socketHandler.indexOf('registerPlaybackHandlers(io, socket, ctx);'), '顯示端是唯讀連線：送設定要在唯讀檢查之外，不然永遠送不到');
  ok(!/if \(!socket\.readOnly\) \{[^}]*sendSettingsToDisplay/.test(socketHandler), '不可放進 !socket.readOnly 區塊');
  const { sendSettingsToDisplay } = require('../server/routes/handlers/overlay-show');
  const sent = [];
  const fake = (clientType) => ({ clientType, emit: (event, payload) => sent.push([clientType, event, !!payload]) });
  const service = makeHarness().service;
  ['display', 'display-preview', 'display-spout', 'audience-overlay', 'setlist', 'remote', 'controller'].forEach((type) => sendSettingsToDisplay(fake(type), service));
  eq(sent.map((item) => item[0]).join(','), 'display,display-preview,display-spout,audience-overlay', '只送給能顯示觀眾演出的來源');
  ok(handler.indexOf("if (socket.clientType !== 'controller') return;") < handler.indexOf("socket.on('overlay-show:test'"));
  ok(handler.includes("kind !== 'postcard' && kind !== 'raid' && kind !== 'alert'"));
});

test('觀眾演出：舊設定沿用歌詞來源，切換後由下一場使用獨立來源', () => {
  const h = makeHarness({ initial: { raid: { enabled: true } } });
  eq(h.service.getSettings().output, 'lyrics');
  h.service.test('postcard');
  h.service.updateSettings({ output: 'standalone' });
  h.service.updateSettings({ output: 'invalid' });
  eq(makeHarness({ initial: h.getSaved() }).service.getSettings().output, 'standalone');
  h.service.test('raid');
  eq(h.plays().length, 1);
  h.service.skip();
  const events = h.events.filter(({ event }) => event === 'overlay-show:play' || event === 'overlay-show:clear');
  eq(events.map(({ event, output }) => `${event}:${output}`).join(','), 'overlay-show:play:lyrics,overlay-show:clear:lyrics,overlay-show:play:standalone');
  eq(events[0].payload.id, events[1].payload.id);
});

test('觀眾演出：獨立來源和歌詞分房，控制面板仍收演出開始與結束', () => {
  const { joinOutputRoom, emitOverlayEvent } = require('../server/routes/handlers/overlay-show');
  const joined = [];
  for (const clientType of ['display', 'display-spout', 'display-preview', 'audience-overlay', 'setlist']) {
    joinOutputRoom({ clientType, join: room => joined.push(`${clientType}:${room}`) });
  }
  eq(joined.join(','), 'display:overlay-show:lyrics,display-spout:overlay-show:lyrics,display-preview:overlay-show:lyrics,audience-overlay:overlay-show:standalone');
  const routed = [];
  const io = { to: rooms => ({ emit: event => routed.push([event, ...rooms]) }) };
  emitOverlayEvent(io, 'overlay-show:play', {}, 'standalone');
  emitOverlayEvent(io, 'overlay-show:clear', {}, 'lyrics');
  emitOverlayEvent(io, 'overlay-show:status', {});
  eq(JSON.stringify(routed), JSON.stringify([
    ['overlay-show:play', 'access:control', 'overlay-show:standalone'],
    ['overlay-show:clear', 'access:control', 'overlay-show:lyrics'],
    ['overlay-show:status', 'access:control'],
  ]));
});

test('訂閱演出：舞台與外層頁面之間只收同源、而且只收彼此的訊息；演完一定清空畫布', () => {
  const stage = read('public/alert-show/stage.js');
  ok(stage.includes('event.origin !== location.origin || event.source !== window.parent'), '舞台只收直接外層、同源的指令');
  ok(stage.includes("message.target !== 'alert-show-stage'"));
  ok(/t >= duration[\s\S]{0,120}clearCanvas\(\)/.test(stage), '演完要清空畫布，不可在直播畫面留下殘影（鐵則 11）');
  ok(/function stop\([\s\S]{0,260}clearCanvas\(\)/.test(stage), '被收掉時也要清空');
  const display = read('public/js/overlay-show.js');
  ok(display.includes('event.origin !== window.location.origin || event.source !== stage.frame.contentWindow'));
  ok(display.includes("if (kind === 'alert' || kind === 'donation') { playAlert(message, payload); return; }"));
  ok(display.includes("SocketClient.on('overlay-show:settings', prepareStage)"), '有開演出才預先載入舞台');
  ok(/connection-change[\s\S]{0,160}stopAlert\(''\)/.test(display), '斷線時收掉演出');
  const css = read('public/css/overlay-show.css');
  ok(/#overlay-show-stage \{[^}]*pointer-events: none;[^}]*\}/.test(css) && /#overlay-show-stage \{[^}]*background: transparent;/.test(css), '舞台透明、不吃滑鼠事件');
  ok(read('public/alert-show/stage.css').includes('background: transparent'));
  const boot = read('public/alert-show/stage-boot.js');
  ok(boot.includes("out.set('dither', '0')"), '即時播放不做抖色（會掉格）');
  ok(boot.includes("out.set('bg', '0')"), '不畫模擬直播背景');
  ok(/\^\\\/alert-show\\\//.test(boot), '自訂角色圖只收同源的 /alert-show/ 路徑');
  ok(boot.includes("link.media = 'print'"), '線上字型不可擋住舞台載入');
});

test('訂閱演出：public/alert-show 的引擎與目錄是從 tools/alert-show/src 建出來的最新版', () => {
  const { buildEngine, readCatalog } = require('../tools/alert-show/build');
  const engine = buildEngine();
  eq(read('public/alert-show/engine.js') === engine, true, '請執行 node tools/alert-show/build.js');
  eq(read('public/alert-show/catalog.json'), `${JSON.stringify(readCatalog(engine), null, 2)}\n`, '請執行 node tools/alert-show/build.js');
});

test('訂閱演出：每一種演出都有音效檔，引擎用到的道具圖都在，字型子集涵蓋畫面上的字', () => {
  const dir = path.join(ROOT, 'public/alert-show');
  const catalog = overlay.CATALOG;
  eq(catalog.tiers.map((tier) => tier.id).join(','), 'sub,g1,g5,g10,g25,g50,g100,r1,r2,r3,r4');
  let count = 0;
  for (const tier of catalog.tiers) for (const variant of tier.variants) {
    count += 1;
    ok(fs.existsSync(path.join(dir, 'sfx', `${tier.id}_${variant.index}.ogg`)), `缺音效 ${tier.id}_${variant.index}.ogg`);
    ok(variant.dur >= 2 && variant.dur <= 15, `${tier.id}:${variant.index} 的秒數不合理`);
  }
  eq(count, 43);
  const engine = read('public/alert-show/engine.js');
  const images = new Set(['girl', 'mascot']);
  for (const match of engine.matchAll(/'(?:\.\.\/assets\/)?([a-z_0-9]+)\.png'/g)) images.add(match[1]);
  ok(images.size >= 28, `應找得到引擎用到的道具圖（找到 ${images.size} 張）`);
  for (const name of images) ok(fs.existsSync(path.join(dir, 'assets', `${name}.webp`)), `缺道具圖 ${name}.webp`);

  const text = JSON.parse(engine.match(/^window\.__V2_TEXT = (".*");/m)[1]);
  const css = read('public/alert-show/fonts.css');
  const covered = new Set();
  const faces = [...css.matchAll(/url\('fonts\/([^']+)'\)[^;]*; unicode-range: ([^;]+);/g)];
  eq(faces.length, 9);
  for (const [, file, range] of faces) {
    ok(fs.existsSync(path.join(dir, 'fonts', file)), `缺字型檔 ${file}`);
    for (const part of range.split(',')) {
      const [a, b] = part.trim().slice(2).split('-');
      for (let cp = parseInt(a, 16); cp <= parseInt(b || a, 16); cp += 1) covered.add(cp);
    }
  }
  // 這兩個是引擎裡正規表示式的範圍端點（぀、힯），不是畫面上的字。
  const missing = [...text].filter((ch) => !covered.has(ch.codePointAt(0)) && ch !== '぀' && ch !== '힯');
  eq(missing.join(''), '', '引擎加了新的畫面文字：請重跑 tools/alert-show/build-fonts.py');
  ok(fs.existsSync(path.join(dir, 'fonts', 'OFL.txt')), '字型授權文字要一起放');
  const stageHtml = read('public/alert-show/stage.html');
  ok(stageHtml.includes('href="fonts.css"') && !stageHtml.includes('fonts.googleapis.com'), '舞台用本機字型，線上字型只由 stage-boot.js 非阻塞補字');
  ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(stageHtml), '舞台頁不可有行內 script（CSP）');
});

test('訂閱演出：面板入口標 NEW、設定不存 localStorage、每一種演出與等級都有五語名稱', () => {
  const panel = read('public/index.html');
  ok(/id="alert-show-group"[^>]*data-new-feature="alert-show"/.test(panel));
  ok(/class="label alert-show-label">[^\n]{0,120}data-new-badge-slot/.test(panel), 'NEW 放在這一組的標題旁');
  ok(/data-nav="public-request"[^>]*data-new-feature="alert-show-nav"/.test(panel), '入口導覽項目也要標 NEW');
  ok(panel.includes('<script src="/js/app-alert-show.js"></script>'));
  ok(panel.includes('id="overlay-show-raid-mode"') && panel.includes('data-raid-card-only'));
  const badges = read('public/js/new-badges.js');
  ok(badges.includes("'alert-show':") && badges.includes("'alert-show-nav':"));
  const script = read('public/js/app-alert-show.js');
  ok(!script.includes('localStorage'), '設定以伺服器為準（鐵則 4）');
  ok(script.includes('event.origin !== window.location.origin || event.source !== ui.frame.contentWindow'));
  const i18n = read('public/js/i18n.js');
  const has = (key) => new RegExp(`'${key.replace(/\./g, '\\.')}': \\[('(?:[^'\\\\]|\\\\.)*', ){4}'(?:[^'\\\\]|\\\\.)*'\\],`).test(i18n);
  for (const tier of overlay.CATALOG.tiers) {
    ok(has(`alertShow.tier.${tier.id}`), `缺等級名稱 alertShow.tier.${tier.id}`);
    for (const variant of tier.variants) ok(has(`alertShow.v.${tier.id}.${variant.index}`), `缺演出名稱 alertShow.v.${tier.id}.${variant.index}`);
  }
  for (const match of script.matchAll(/t\('(alertShow\.[A-Za-z.]+)'/g)) ok(has(match[1]), `缺翻譯 ${match[1]}`);
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  ok(!emoji.test(script) && !emoji.test(panel.slice(panel.indexOf('id="alert-show-modal"'), panel.indexOf('id="electron-close-modal"'))), '介面文字不加 emoji');
});

test('角色圖：上傳與刪除都掛 requirePin，讀圖路由只收 girl／mascot、不吃網址裡的檔名', () => {
  const routes = read('server/routes/api/alert-show-assets.js');
  ok(routes.includes("router.post('/alert-show/character/:kind', requirePin,"), '上傳要掛 requirePin（鐵則 15）');
  ok(routes.includes("router.delete('/alert-show/character/:kind', requirePin,"), '刪除要掛 requirePin（鐵則 15）');
  ok(read('server/routes/api.js').includes("router.use(require('./api/alert-show-assets'));"));
  const index = read('server/index.js');
  ok(index.includes("app.get('/alert-show/custom/:kind'"), 'OBS 讀圖是唯讀路由（同 /background 先例不掛 PIN）');
  const { findCharacterFile, CHARACTER_KINDS } = require('../server/routes/api/alert-show-assets');
  eq(CHARACTER_KINDS.join(','), 'girl,mascot');
  for (const bad of ['../state', '..\state', 'state.json', 'girl/../../x', '', '__proto__']) eq(findCharacterFile(bad), null, `不可讀到 ${bad}`);
  const panel = read('public/js/app-alert-show.js');
  ok(panel.includes("PinAuth.fetchWithPin(`/api/alert-show/character/${kind}`, { method: 'POST', body: form })"), '面板上傳要用 fetchWithPin（鐵則 16）');
  ok(panel.includes("PinAuth.fetchWithPin('/api/alert-show/character/girl', { method: 'DELETE' })"));
});

test('角色圖：用檔頭認格式與長寬，副檔名騙不過；只收 PNG／WebP', () => {
  const { sniffImage } = require('../server/routes/api/alert-show-assets');
  const png = Buffer.alloc(40);
  png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(0x0d0a1a0a, 4); png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(933, 16); png.writeUInt32BE(1400, 20);
  eq(JSON.stringify(sniffImage(png)), JSON.stringify({ ext: '.png', width: 933, height: 1400 }));
  const vp8x = Buffer.alloc(40);
  vp8x.write('RIFF', 0, 'ascii'); vp8x.write('WEBP', 8, 'ascii'); vp8x.write('VP8X', 12, 'ascii');
  vp8x.writeUIntLE(1599, 24, 3); vp8x.writeUIntLE(2399, 27, 3);
  eq(JSON.stringify(sniffImage(vp8x)), JSON.stringify({ ext: '.webp', width: 1600, height: 2400 }));
  const real = fs.readFileSync(path.join(ROOT, 'public/alert-show/assets/girl.webp'));
  const info = sniffImage(real);
  ok(info && info.ext === '.webp' && info.width === 933 && info.height === 1400, `內建角色圖應讀得出 933x1400（實際 ${JSON.stringify(info)}）`);
  eq(sniffImage(Buffer.from('GIF89a' + 'x'.repeat(40))), null, 'GIF 不收（可能沒有透明背景、也可能是動圖）');
  eq(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'.padEnd(64))), null, 'SVG 不收');
  eq(sniffImage(Buffer.alloc(8)), null);
  eq(sniffImage('not a buffer'), null);
});

test('角色圖：設定裡的角色欄位夾範圍；舊存檔沒有 character 時用內建', () => {
  const h = makeHarness({ initial: { alerts: { giftEnabled: true } } });
  const c = h.service.getSettings().alerts.character;
  eq(JSON.stringify(c), JSON.stringify({ girl: 'default', mascot: 'default', face: { x: 0.49, y: 0.15, s: 0.12 }, rev: 0 }));
  const next = h.service.updateSettings({ alerts: { character: { girl: 'http://evil', mascot: 'none', face: { x: 9, y: -3, s: 1 }, rev: -5 } } }).alerts.character;
  eq(next.girl, 'default', '只收 default／custom');
  eq(next.mascot, 'none');
  eq(JSON.stringify(next.face), JSON.stringify({ x: 1, y: 0, s: 0.35 }));
  eq(next.rev, 0);
  const keep = h.service.updateSettings({ alerts: { character: { face: { x: 0.4 } } } }).alerts.character;
  eq(keep.mascot, 'none', '只改臉的位置時其他欄位不變');
  eq(keep.face.y, 0);
  eq(h.service.updateSettings({ alerts: { volume: 50 } }).alerts.character.face.x, 0.4, '改別的設定不影響角色');
});

test('角色圖：舞台與顯示端——自訂圖讀不到就退回內建、開演前等換圖完成、只收同源路徑', () => {
  const stage = read('public/alert-show/stage.js');
  ok(stage.includes("return img || (girl === 'custom' ? loadImage(DEFAULT_GIRL) : null);"), '自訂角色圖不見了要退回內建，畫面不能少一個人');
  ok(stage.includes("window.ready.then(function () { return characterJob; })"), '開演前要等換圖完成');
  ok(stage.includes("'/alert-show/custom/' + kind + '?rev=' + rev"), '圖的網址由舞台自己組，不吃外層傳來的網址');
  ok(stage.includes("if (key !== characterKey) return;"), '連續換兩次圖時以最後一次為準');
  const display = read('public/js/overlay-show.js');
  ok(/data\.type === 'ready'[\s\S]{0,120}type: 'character'/.test(display), '舞台每次載好都要再給一次角色設定');
  const panel = read('public/js/app-alert-show.js');
  ok(panel.includes("if (!trimmed.transparent) throw new Error(t('alertShow.charNoAlpha'));"), '沒有透明背景的圖要擋下（直播畫面會出現方框）');
  ok(/accept="image\/png,image\/webp"/.test(read('public/index.html')));
});

function makeClockHarness() {
  const events = [];
  const pending = [];
  let clock = 1000;
  const timers = {
    setTimeout: (fn, ms) => { const timer = { fn, at: clock + ms, cleared: false }; pending.push(timer); return timer; },
    clearTimeout: (timer) => { if (timer) timer.cleared = true; },
  };
  const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save() {} }, timers, now: () => clock, random: () => 0 });
  const advance = (ms) => {
    clock += ms;
    pending.filter((t) => !t.cleared && t.at <= clock).sort((a, b) => a.at - b.at).forEach((t) => { t.cleared = true; t.fn(); });
  };
  const plays = () => events.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload);
  return { service, events, advance, plays };
}

test('演出時機：預設「等歌停下來」，暫停 3 秒、唱完 5 秒；BGM 預設壓到 25%', () => {
  const t = makeClockHarness().service.getSettings().alerts.timing;
  eq(JSON.stringify(t), JSON.stringify({ singing: 'wait', pauseDelaySec: 3, endDelaySec: 5, bgm: 'duck', bgmDuck: 25 }));
  const h = makeClockHarness();
  const next = h.service.updateSettings({ alerts: { timing: { singing: 'later', pauseDelaySec: 99, endDelaySec: -4, bgm: 'mute', bgmDuck: 300 } } }).alerts.timing;
  eq(next.singing, 'wait'); eq(next.pauseDelaySec, 30); eq(next.endDelaySec, 0); eq(next.bgm, 'duck'); eq(next.bgmDuck, 90);
});

test('演出時機：唱歌中進來的演出先等，暫停／唱完後照秒數依序演；暫停太短又繼續唱就繼續等', () => {
  const h = makeClockHarness();
  h.service.updateSettings({ alerts: { giftEnabled: true, subEnabled: true }, raid: { enabled: true } });
  h.service.setSongState(true);
  ok(h.service.handleSupport({ eventId: 'a', type: 'gift', name: 'A', count: 10 }).waiting);
  ok(h.service.handleRaid({ eventId: 'b', fromName: 'R', viewers: 5 }).waiting, '揪團小卡也等');
  eq(h.plays().length, 0, '唱歌中不演');
  eq(h.service.status().waiting, 2);
  h.service.setSongState(false, 'pause');
  eq(h.service.status().releaseAt, 1000 + 3000, '暫停後 3 秒');
  h.advance(2000);
  h.service.setSongState(true);
  h.advance(5000);
  eq(h.plays().length, 0, '暫停 2 秒就繼續唱：繼續等');
  h.service.setSongState(false, 'end');
  h.advance(4999);
  eq(h.plays().length, 0, '唱完 4.999 秒還沒演');
  h.advance(1);
  eq(h.plays().map((p) => p.kind).join(','), 'alert', '唱完 5 秒開始演第一個');
  eq(h.service.status().waiting, 0);
  ok(h.events.some((e) => e.event === 'overlay-show:status'), '狀態要通知面板');
});

test('演出時機：開始唱的那一刻，佇列裡還沒開演的退回等待；正在演的讓它演完', () => {
  const h = makeClockHarness();
  h.service.updateSettings({ alerts: { subEnabled: true } });
  h.service.handleSupport({ eventId: '1', type: 'sub', name: 'A' });
  h.service.handleSupport({ eventId: '2', type: 'sub', name: 'B' });
  eq(h.plays().length, 1, '第一個開演、第二個在佇列');
  h.service.setSongState(true);
  eq(h.service.status().waiting, 1, '第二個退回等待');
  eq(h.service.snapshot().active.kind, 'alert', '正在演的那一個不被打斷');
});

test('演出時機：明信片、試播不等；改成「馬上演」會放出等待中的；現在演、清掉', () => {
  const h = makeClockHarness();
  h.service.updateSettings({ alerts: { subEnabled: true } });
  h.service.setSongState(true);
  ok(h.service.test('alert', { tier: 'g5', variant: 1 }));
  eq(h.plays().length, 1, '試播馬上演');
  h.service.clearAll();
  h.service.armPostcard('e1', { title: 'S', name: 'N', message: 'hi' });
  h.service.setSongState(true);
  h.service.onTrackPlaying({ entryId: 'e1', title: 'S' });
  eq(h.plays().pop().kind, 'postcard', '明信片跟著歌，不等');
  h.service.clearAll();
  h.service.setSongState(true);
  h.service.handleSupport({ eventId: 'x', type: 'sub', name: 'A' });
  h.service.releaseWaiting();
  eq(h.plays().pop().kind, 'alert', '現在演');
  h.service.clearAll();
  h.service.setSongState(true);
  h.service.handleSupport({ eventId: 'y', type: 'sub', name: 'A' });
  h.service.clearWaiting();
  eq(h.service.status().waiting, 0, '清掉');
  h.service.handleSupport({ eventId: 'z', type: 'sub', name: 'A' });
  const before = h.plays().length;
  h.service.updateSettings({ alerts: { timing: { singing: 'now' } } });
  eq(h.plays().length, before + 1, '改成馬上演：等待中的立刻演');
  ok(!h.service.handleSupport({ eventId: 'w', type: 'sub', name: 'A' }).waiting, '馬上演模式下不再等');
});

test('演出時機：等待上限 30 個，超過的不收（不會無限累積）', () => {
  const h = makeClockHarness();
  h.service.updateSettings({ alerts: { subEnabled: true } });
  h.service.setSongState(true);
  let accepted = 0;
  for (let i = 0; i < 40; i += 1) if (h.service.handleSupport({ eventId: `m${i}`, type: 'sub', name: 'A' }).ok) accepted += 1;
  eq(accepted, overlay.MAX_WAITING);
});

test('演出時機：播放 handler 會回報歌曲狀態（開始唱、暫停、唱完）', () => {
  const playback = read('server/routes/handlers/playback.js');
  ok(playback.includes("ctx.overlayShow?.setSongState?.(autoplay, 'end');"), '換歌：自動播＝開始唱，待命＝唱完');
  ok(playback.includes("ctx.overlayShow?.setSongState?.(playState.isPlaying && !!playState.currentTrack, 'pause');"), '暫停／繼續');
  ok(/播放清單播畢，清空目前歌曲[\s\S]{0,120}setSongState\?\.\(false, 'end'\)/.test(playback), '播完、停止＝唱完');
});

test('模擬 Twitch 事件：照 EventSub 欄位組出通知，走真實的轉換與規則', () => {
  const { buildSimulatedEvent } = require('../server/routes/handlers/overlay-show');
  const convert = (payload) => { const e = buildSimulatedEvent(payload); return e.raid ? e.raid : toSupportEvent(e.notification, 'sim'); };
  eq(convert({ type: 'sub', name: 'A' }).type, 'sub');
  eq(convert({ type: 'resub', name: 'A' }).type, 'resub');
  const many = convert({ type: 'gift', count: 25, name: 'A' });
  eq(many.type + many.count, 'gift25', '多份＝community_sub_gift');
  eq(convert({ type: 'gift', count: 1, name: 'A' }).count, 1, '一份＝sub_gift（沒有 community_gift_id）');
  eq(convert({ type: 'gift-anon', count: 5 }).name, '', '匿名贈送不顯示名字');
  eq(convert({ type: 'raid', count: 80, name: 'R' }).viewers, 80);
  eq(buildSimulatedEvent({ type: 'cheer' }), null);
  eq(convert({ type: 'gift', count: 1e9, name: 'A' }).count, 100000, '份數夾上限');
  const handler = read('server/routes/handlers/overlay-show.js');
  ok(handler.indexOf("socket.on('overlay-show:simulate'") > handler.indexOf("if (socket.clientType !== 'controller') return;"), '只有桌面面板能送模擬事件');
  ok(/overlay-show:simulate[\s\S]{0,900}service\.handleSupport\(support\)/.test(handler) && /overlay-show:simulate[\s\S]{0,700}service\.handleRaid\(/.test(handler), '模擬走真實的處理函式，不是試播');
});

test('演出時機：演出時 BGM 讓路（壓低／暫停／不變），斷線或收不到收場時也會恢復', () => {
  const bgm = read('public/js/app-bgm.js');
  ok(bgm.includes("SocketClient.on('overlay-show:play', onAlertStart);") && bgm.includes("SocketClient.on('overlay-show:clear', onAlertEnd);"));
  ok(bgm.includes("message.kind !== 'alert' && message.kind !== 'raid'"), '只有全畫面演出與揪團讓路，明信片不用');
  ok(bgm.includes('alertSafetyTimer = setTimeout(() => onAlertEnd('), '保底計時：收不到收場也要恢復');
  ok(bgm.includes('else if (alertActive) onAlertEnd({ id: alertActive });'), '斷線時恢復');
  ok(bgm.includes("if (alertActive && alertTiming.bgm === 'pause') { pausedForAlert = true; return; }"), '暫停模式下演出中不讓 BGM 自己接回來');
  ok(bgm.indexOf('let alertActive') < bgm.indexOf('function startPlayback'), '狀態變數要在使用前宣告');
  ok(bgm.includes('fadeGainNode.connect(duckGainNode);'), '壓低用獨立的音量節點，不跟淡入淡出互相蓋掉');
});

// ───────── 斗內演出（d5：演唱會／夜市／柏青哥）─────────
test('斗內演出：目錄另外放一份 donation（不混進訂閱／贈訂／揪團），每個主題都有音效檔與合理秒數', () => {
  const catalog = overlay.CATALOG;
  ok(Array.isArray(catalog.donation), 'catalog.json 要有 donation');
  eq(catalog.tiers.some((tier) => /^d\d$/.test(tier.id)), false, '斗內不可混進 tiers（設定畫面與停用清單會看到它）');
  const d5 = catalog.donation.find((tier) => tier.id === 'd5');
  ok(d5, '要有 d5');
  eq(d5.variants.map((v) => v.name).join('、'), '全場起立、夜市大獎、激熱斗內、緊急快報、蠟筆塗鴉、必殺一擊、天燈花火、傳說寶箱、聖誕雪橇、聖誕樹點燈、雪花水晶球');
  eq(d5.variants.slice(8).map(({ index, dur }) => `${index}:${dur}`).join(','), '8:13,9:13,10:13');
  const maxDur = (tier) => Math.max(...tier.variants.map((v) => v.dur));
  for (const tier of catalog.donation) {
    ok(/^d[1-5]$/.test(tier.id), `斗內級數名稱不對：${tier.id}`);
    for (const v of tier.variants) {
      ok(fs.existsSync(path.join(ROOT, 'public/alert-show/sfx', `${tier.id}_${v.index}.ogg`)), `缺音效 ${tier.id}_${v.index}.ogg`);
      ok(v.dur >= 4 && v.dur <= 15, `${tier.id}:${v.index} 的秒數不合理`);
    }
  }
  for (let i = 1; i < catalog.donation.length; i++) ok(maxDur(catalog.donation[i - 1]) <= maxDur(catalog.donation[i]), '金額越小的級數演出不可比較大的長');
});

test('斗內演出：引擎清洗留言（控制字元、換行、最多 140 字），匿名依語言顯示，標題與金額照資料', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const a = run(`setTier('d5', 0); setLang('zh-TW'); setDonation({ name: '', anonymous: true, amountText: 'NT$100', message: 'a' + String.fromCharCode(7) + 'b' + String.fromCharCode(10) + 'c' + 'x'.repeat(300) }); JSON.stringify({ name: P.name, msg: P.msg, title: CFG.title, sub2: CFG.sub2, dur: DUR })`);
  eq(a.name, '匿名');
  eq(Array.from(a.msg).length, 140, '留言最多 140 字');
  eq(a.msg.slice(0, 5), 'a b c', '控制字元與換行要變成空白');
  eq(a.title, '全場起立!!');
  eq(a.sub2, 'NT$100');
  eq(a.dur, 13);
  const b = run(`setLang('en'); JSON.stringify({ name: P.name, title: CFG.title })`);
  eq(b.name, 'Anonymous');
  eq(b.title, 'STANDING OVATION!!');
  const c = run(`setLang('zh-TW'); setTier('d5', 1); setDonation({ name: '星見', anonymous: false, amountText: '¥500', message: '<b>hi</b>' }); JSON.stringify({ name: P.name, msg: P.msg, title: CFG.title })`);
  eq(c.name, '星見');
  eq(c.msg, '<b>hi</b>', '留言原樣保留，畫面只用 canvas 畫字');
  eq(c.title, '夜市大獎!!');
  for (const lang of ['zh-TW', 'zh-CN', 'ja', 'ko', 'en']) {
    const d = run(`setLang('${lang}'); setTier('d5', 2); JSON.stringify({ title: CFG.title, stamp: LX('mkPrize'), anon: LX('anon'), thanks: LX('thanks'), extra: [LX('nwShow'), LX('nwFlash'), LX('nwMsg'), LX('nwExtra'), LX('nwIndex'), LX('cyStamp'), LX('mgSfx1'), LX('mgSfx2'), LX('mgSfx3'), LX('mgCrit'), LX('mgAtk', 'x'), LX('pxFound', 'x'), LX('pxGot', 'x', 'y'), LX('pxRare'), LX('pxItem')] })`);
    ok(d.extra.every((v) => typeof v === 'string' && v.length > 0), `${lang} 缺新主題用字`);
    for (let v = 0; v < 8; v++) ok(run(`setLang('${lang}'); setTier('d5', ${v}); JSON.stringify(CFG.title)`), `${lang} d5:${v} 沒有標題`);
    ok(d.title && d.stamp && d.anon && d.thanks, `${lang} 缺斗內用字`);
  }
});

test('斗內演出：最後一幕延長（holdSec）只對登記 hold 的主題（8～10）有效，夾在 0～20 秒，目錄的秒數仍是原長度', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const don = (v, hold) => run(`setLang('zh-TW'); setTier('d5', ${v}); setDonation({ name: 'a', amountText: 'NT$100', message: 'hi', holdSec: ${hold} }); JSON.stringify({ dur: DUR, cfg: CFG.dur, hold: CFG.holdSec })`);
  for (const v of [8, 9, 10]) {
    eq(don(v, 10).dur, 23, `d5:${v} 延長 10 秒要演 23 秒`);
    eq(don(v, 10).cfg, 23, `d5:${v} 的退場要跟著往後推`);
    eq(don(v, 0).dur, 13);
  }
  for (const v of [0, 4, 7]) eq(don(v, 10).dur, 13, `d5:${v} 不支援延長，holdSec 要被忽略`);
  eq(don(8, 999).dur, 33, '超過 20 秒夾到 20');
  eq(don(8, 20).dur, 33, '20 秒是上限');
  eq(don(8, 25).dur, 33, '25 秒也夾到 20');
  eq(don(8, -5).dur, 13, '負數夾到 0');
  for (const bad of ["'abc'", 'NaN', 'null', 'undefined', 'true', '[]', '{}']) eq(don(8, bad).dur, 13, `亂值 ${bad} 當 0`);
  eq(don(8, "'7.5'").dur, 20.5, '數字字串照數字');
  eq(run(`setTier('d5', 8); setDonation({ name: 'a', amountText: 'NT$1', message: '' }); JSON.stringify(DUR)`), 13, '沒帶 holdSec 就是不延長（不沿用上一筆）');
  eq(run(`setDonation({ name: 'a', amountText: 'NT$1', message: '', holdSec: 10 }); setTier('d5', 9); setLang('en'); JSON.stringify(DUR)`), 23, '換主題、換語言後延長仍有效');
  const d5 = overlay.CATALOG.donation.find((tier) => tier.id === 'd5');
  eq(d5.variants.filter((v) => v.hold).map((v) => v.index).join(','), '8,9,10', '目錄只有 8～10 標 hold');
  ok(d5.variants.filter((v) => !v.hold).every((v) => !('hold' in v)), '不支援的主題不輸出 hold 欄位');
  eq(d5.variants.slice(8).map((v) => v.dur).join(','), '13,13,13', '目錄的秒數是不延長的原長度');
});

test('斗內演出：延長時的配樂——有循環版音檔、三段排程（主檔→循環→主檔）、holdSec=0 照舊 new Audio、循環版載不到就退回', () => {
  const vm = require('vm');
  for (const v of [8, 9, 10]) ok(fs.existsSync(path.join(ROOT, 'public/alert-show/sfx', `d5_${v}_loop.ogg`)), `缺 d5_${v}_loop.ogg`);
  // 引擎登記的切點要跟合成腳本一致（換曲子時兩邊一起改）
  const synth = read('tools/alert-show/synthesize-xmas.py');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const eng = loadEngine(buildEngine());
  for (const v of [8, 9, 10]) {
    const meta = JSON.parse(vm.runInContext(`JSON.stringify(VARS.d5[${v}].holdAudio)`, eng));
    const m = synth.match(new RegExp(`${v}: \\{'cut': ([\\d.]+), 'beat': ([\\d.]+), 'loopAt': ([\\d.]+)\\}`));
    ok(m, `合成腳本缺主題 ${v} 的切點`);
    eq([meta.cut, meta.beat, meta.loopAt].join(','), [Number(m[1]), Number(m[2]), Number(m[3])].join(','), `主題 ${v} 的切點要跟合成腳本一樣`);
  }
  ok(!vm.runInContext('VARS.d5[0].holdAudio', eng), '不支援延長的主題沒有 holdAudio');

  // 假的 Web Audio：記下每個節點的 start／stop／淡入淡出
  const calls = [];
  let nid = 0, audios = [];
  function FakeCtx() { this.currentTime = 100; this.state = 'running'; this.destination = {}; FakeCtx.made += 1; }
  FakeCtx.made = 0;
  FakeCtx.prototype.createBufferSource = function () {
    const id = `s${nid++}`, node = { id, loop: false, connect() {}, disconnect() { node.off = true; } };
    node.start = (when, offset) => calls.push({ id, op: 'start', loop: node.loop, when, offset, loopEnd: node.loopEnd });
    node.stop = (when) => calls.push({ id, op: 'stop', when });
    return node;
  };
  FakeCtx.prototype.createGain = function () {
    const id = `g${nid++}`;
    return { id, connect() {}, disconnect() {}, gain: { value: 1, setValueCurveAtTime: (curve, at, dur) => calls.push({ id, op: curve[0] < 0.5 ? 'fadeIn' : 'fadeOut', at, dur }) } };
  };
  function FakeAudio(src) { this.src = src; audios.push(this); }
  FakeAudio.prototype.play = function () { return Promise.resolve(); };
  FakeAudio.prototype.pause = function () {};
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: () => noop, set: () => true });
  const win = { document: { getElementById: () => ({ width: 1920, height: 1080, getContext: () => ctx2d }), fonts: { load: () => Promise.resolve() } },
    location: { origin: 'http://x', search: '' }, addEventListener: noop, ready: new Promise(noop), P: {}, AudioContext: FakeCtx, Audio: FakeAudio,
    setTimeout: noop, Promise, Math, Number, String, Float32Array, Array, Object, URLSearchParams, performance: { now: () => 0 }, requestAnimationFrame: noop, cancelAnimationFrame: noop };
  win.window = win; win.parent = win;
  vm.createContext(win);
  vm.runInContext(read('public/alert-show/stage.js'), win);
  const S = win.__alertStage;
  const entry = { name: 'x', dur: 13, hold: true, holdAudio: { cut: 7.68, beat: 0.378, loopAt: 7.56 } };
  const plan = S.holdPlan(entry, 23);
  eq(JSON.stringify(plan), JSON.stringify({ cut: 7.68, beat: 0.378, loopAt: 7.56, hold: 10 }));
  eq(S.holdPlan(entry, 13), null, 'holdSec=0 不走三段');
  eq(S.holdPlan({ name: 'x', dur: 13 }, 23), null, '沒登記延長的主題不走三段');

  // 三段：主檔 0 秒開始、循環版在切點前半個交叉淡化開始且 loop=true、主檔第二段在 holdSec 秒後從切點附近接回
  const main = { duration: 13 }, loop = { duration: 12.096 };
  S.scheduleHold(new FakeCtx(), {}, main, loop, { when: 100, cut: 7.68, beat: 0.378, loopAt: 7.56, hold: 10 });
  const starts = calls.filter((c) => c.op === 'start');
  eq(starts.length, 3);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  ok(near(starts[0].when, 100) && near(starts[0].offset, 0) && !starts[0].loop, '主檔從頭播');
  ok(starts[1].loop && near(starts[1].when, 107.43) && near(starts[1].offset, 7.31) && near(starts[1].loopEnd, 12.096), '循環版：切點前 0.25 秒開始、從同一拍接、整個檔循環');
  ok(!starts[2].loop && near(starts[2].when, 117.43) && Math.abs(starts[2].offset - 7.43) <= 0.378 / 2 + 1e-6, '主檔第二段：延長 10 秒後從切點接回（最多挪半拍對齊）');
  ok(calls.some((c) => c.op === 'stop' && near(c.when, 117.43 + 0.55)), '循環版淡出後停掉');
  eq(calls.filter((c) => c.op === 'fadeIn').length, 2); eq(calls.filter((c) => c.op === 'fadeOut').length, 2);
  ok(calls.filter((c) => c.op.startsWith('fade')).every((c) => near(c.dur, 0.5)), '兩個接點都交叉淡化 0.5 秒');

  // 循環版載不到：只排主檔兩段，延長期間安靜，結尾照樣對上
  calls.length = 0;
  S.scheduleHold(new FakeCtx(), {}, main, null, { when: 100, cut: 7.68, beat: 0.378, loopAt: 7.56, hold: 10 });
  const s2 = calls.filter((c) => c.op === 'start');
  eq(s2.length, 2); ok(s2.every((c) => !c.loop));
  ok(near(s2[1].when, 117.43) && near(s2[1].offset, 7.43), '沒有循環版時主檔照切點接回');

  // startSound：有延長＋解碼好 → Web Audio（不開 new Audio）；holdSec=0 或解碼失敗 → 原本的 new Audio
  calls.length = 0; audios = [];
  eq(S.startSound('d5', 8, 0.5, plan, [main, loop]), 'hold'); eq(audios.length, 0);
  eq(S.startSound('d5', 8, 0.5, plan, [main, null]), 'hold', '循環版載不到仍用主檔排兩段');
  eq(S.startSound('d5', 8, 0.5, null, null), 'audio'); eq(audios[0].src, 'sfx/d5_8.ogg', 'holdSec=0 照舊 new Audio 播主檔');
  eq(S.startSound('d5', 8, 0.5, plan, null), 'audio', '解碼逾時或失敗就退回 new Audio');
  eq(FakeCtx.made, 1 + 2, 'AudioContext 只開一個、重用（另外兩個是測試自己建的）');
  S.stop();
  ok(calls.filter((c) => c.op === 'stop').length >= 2, '停止演出時三段都要停');
  const stage = read('public/alert-show/stage.js');
  ok(/var plan = sound \? holdPlan\(list\[variant\], duration\) : null;/.test(stage), '只有要出聲、主題支援延長時才排三段');
  ok(/function stop\(reason\)[\s\S]{0,200}stopHoldAudio\(\);/.test(stage), '收掉演出時停掉 Web Audio');
});

test('斗內演出：/display 把 kind donation 交給舞台、舞台只用 canvas 畫留言，第一場之前先預熱', () => {
  const display = read('public/js/overlay-show.js');
  ok(display.includes("if (kind === 'alert' || kind === 'donation') { playAlert(message, payload); return; }"));
  ok(/message\.kind === 'alert' \|\| message\.kind === 'donation'\)\) \{ stopAlert/.test(display), '收場也要收斗內');
  ok(/kind === 'donation'\) \{[^}]*command\.amountText[^}]*command\.message[^}]*command\.anonymous/.test(display));
  ok(display.includes('settings.donations && settings.donations.enabled'), '有開斗內演出就先載入舞台');
  const stage = read('public/alert-show/stage.js');
  ok(stage.includes('window.DON_TIERS && window.DON_TIERS[tier]') && stage.includes('window.setDonation(don)'));
  ok(/waitFonts\(name \+ \(don \? don\.message/.test(stage), '留言的字也要等字型');
  const engine = read('public/alert-show/engine.js');
  ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(engine), '演出引擎不可把文字當 HTML');
  const src = read('tools/alert-show/src/95_donation_warm.js');
  ok(src.includes('window.warmDonation = function') && src.includes('g.clearRect(0, 0, W, H)') && !src.includes('window.ready ='), '預熱畫完要清空，而且不可掛在 window.ready 上（會拖慢載入後馬上要演的第一場）');
  ok(stage.includes("setTimeout(function () { if (!current && typeof window.warmDonation === 'function') window.warmDonation(function () { return !!current; }); }, 1000);"), '舞台載好一秒後、沒在演才預熱，開演就停');
  ok(src.includes('if (isBusy()) return;') && src.includes('setTimeout(step, 30)'), '預熱要一支一支做、中間讓出主執行緒');
  for (const file of fs.readdirSync(path.join(ROOT, 'tools/alert-show/src')).filter((name) => /^(5\d|95)_.*\.js$/.test(name))) {
    const text = read(`tools/alert-show/src/${file}`);
    ok(![...text].some((ch) => ch.codePointAt(0) >= 0x1F300), `${file} 不可有 emoji`);
  }
});
