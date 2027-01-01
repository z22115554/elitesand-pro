'use strict';

// 核心回歸測試（訂閱／贈訂／揪團演出）。由 tests/run-tests.js 依序載入，不要單獨執行。
const {
  fs,
  path,
  test,
  testAsync,
  eq,
  ok,
} = require('./core-harness');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const SHOW_LOCALES = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];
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
  const subAll = overlay.CATALOG.tiers.find((tier) => tier.id === 'sub').variants.map((v) => `sub:${v.index}`);
  eq(subAll.length, 8, 'sub 有 5 種原本的演出＋3 種聖誕主題');
  const next = h.service.updateSettings({ alerts: { off: ['g10:0', 'g10:0', 'nope:1', 'g5:99', ...subAll, 42] } });
  ok(next.alerts.off.includes('g10:0'));
  ok(!next.alerts.off.some((item) => item.startsWith('nope') || item === 'g5:99'));
  eq(next.alerts.off.filter((item) => item.startsWith('sub:')).length, subAll.length - 1, '整級都停用時自動留下一種');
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
  ok(/function dropNow\(\) \{[^}]*stopAlert\(''\);/.test(display) && /connection-change[^\n]*!connected\) dropNow\(\)/.test(display), '斷線時收掉演出');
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
    const sfx = variant.sfx || `${tier.id}_${variant.index}`;   // 借用斗內主題的演出帶 sfx（例如 d2_8），舞台播那個檔
    ok(fs.existsSync(path.join(dir, 'sfx', `${sfx}.ogg`)), `缺音效 ${sfx}.ogg（${tier.id}:${variant.index}）`);
    ok(variant.dur >= 2 && variant.dur <= 15, `${tier.id}:${variant.index} 的秒數不合理`);
  }
  eq(count, 43 + 33, '原本 43 種＋三個聖誕主題登記在 11 個等級');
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

test('訂閱演出：面板入口標 NEW、設定不存 localStorage、每一種演出與等級都有六語名稱', () => {
  const panel = read('public/index.html');
  ok(panel.includes('id="alert-show-group"'));
  ok(/class="label alert-show-label">[^\n]{0,120}data-new-badge-slot/.test(panel), '標題旁保留 badge 插槽');
  ok(/data-nav="overlay-show"[^>]*data-new-feature="alert-show-nav"/.test(panel), '總入口導覽項目標 NEW（頁內子項不重複掛圓點）');
  ok(panel.includes('<script src="/js/app-alert-show.js"></script>'));
  ok(panel.includes('id="overlay-show-raid-mode"') && panel.includes('data-raid-card-only'));
  const badges = read('public/js/new-badges.js');
  ok(badges.includes("'alert-show':") && badges.includes("'alert-show-nav':"));
  const script = read('public/js/app-alert-show.js');
  ok(!script.includes('localStorage'), '設定以伺服器為準（鐵則 4）');
  ok(script.includes('event.origin !== window.location.origin || event.source !== ui.frame.contentWindow'));
  const { catalogs } = require('../public/js/i18n');
  const has = (key) => SHOW_LOCALES.every((lang) => catalogs[lang]?.[key]?.trim());
  for (const tier of overlay.CATALOG.donation) {
    for (const { index } of tier.variants) {
      ok(has(`donation.theme${index}`), `缺斗內主題 donation.theme${index}`);
      ok(has(`donation.v.${tier.id}.${index}`), `缺斗內演出名稱 donation.v.${tier.id}.${index}`);
    }
  }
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

for (const [reason, delay] of [['pause', 3000], ['end', 5000]]) {
  test(`演出時機：等待倒數期間新演出不插隊（${reason}）`, () => {
    const h = makeClockHarness();
    h.service.updateSettings({ alerts: { subEnabled: true }, raid: { enabled: true }, donations: { enabled: true } });
    h.service.setSongState(true);
    const first = h.service.handleSupport({ eventId: 'first', type: 'sub', name: 'First' });
    ok(first.waiting, '唱歌時先等待');
    h.service.setSongState(false, reason);
    const deadline = h.service.status().releaseAt;
    h.advance(delay - 1);
    const second = h.service.handleRaid({ eventId: 'second', fromName: 'Second', viewers: 10 });
    const third = h.service.handleDonation({ eventId: 'third', name: 'Third', amount: 100, currency: 'TWD' });
    ok(second.waiting && third.waiting, '倒數中的新通知也排在已等待的演出後面');
    eq(h.plays().length, 0, '不能在倒數結束前演出');
    eq(h.service.status().releaseAt, deadline, '新通知不能延長倒數');
    h.advance(1);
    eq(h.plays()[0]?.id, first.id);
    h.service.skip();
    eq(h.plays()[1]?.id, second.id);
    h.service.skip();
    eq(h.plays()[2]?.id, third.id);
    eq(h.service.status().waiting, 0);
  });
}

test('演出時機：倒數不擋試播或明信片，清除後也不留下倒數限制', () => {
  const h = makeClockHarness();
  h.service.updateSettings({ alerts: { subEnabled: true } });
  h.service.setSongState(true);
  h.service.handleSupport({ eventId: 'held', type: 'sub', name: 'Held' });
  h.service.setSongState(false, 'pause');
  const preview = h.service.test('alert', { tier: 'sub' });
  eq(h.plays()[0]?.id, preview, '試播不受倒數限制');
  h.service.skip();
  h.service.armPostcard('song-1', { message: 'hello' });
  const postcard = h.service.onTrackPlaying({ entryId: 'song-1', title: 'Song' });
  eq(h.plays()[1]?.id, postcard, '明信片仍跟歌曲走');
  h.service.skip();
  h.service.clearWaiting();
  const immediate = h.service.handleSupport({ eventId: 'after-clear', type: 'sub', name: 'Immediate' });
  eq(h.plays()[2]?.id, immediate.id);
  eq(h.service.status().releaseAt, null);
  h.advance(3000);
  eq(h.plays().length, 3, '過期的倒數不得再放出已清除項目');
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

// ───────── 斗內演出（d4：演唱會／夜市／柏青哥）─────────
test('斗內演出：目錄另外放一份 donation（不混進訂閱／贈訂／揪團），每個主題都有音效檔與合理秒數', () => {
  const catalog = overlay.CATALOG;
  ok(Array.isArray(catalog.donation), 'catalog.json 要有 donation');
  eq(catalog.tiers.some((tier) => /^d\d$/.test(tier.id)), false, '斗內不可混進 tiers（設定畫面與停用清單會看到它）');
  eq(catalog.donation.map((tier) => tier.id).join(','), 'd1,d2,d3,d4');
  for (const tier of catalog.donation) eq(tier.variants.map((v) => v.index).join(','), '8,9,10', `${tier.id} 目錄只有聖誕三主題（0～7 暫時隱藏）`);
  // 隱藏的舊主題還在引擎裡：把 DON_HELD_THEMES 清空（正式上線要拿回來時的做法）就會回到目錄，內容照舊
  const { buildEngine, readCatalog } = require('../tools/alert-show/build');
  const full = readCatalog(`${buildEngine()}\n;DON_HELD_THEMES.length = 0;`);
  for (const tier of full.donation.slice(0, 3)) {
    eq(tier.variants.map((v) => v.index).join(','), '0,8,9,10', `${tier.id} 只有演唱會與聖誕主題`);
  }
  ok(!full.donation.some((tier) => tier.variants.some((v) => v.name === '安可舞台')), '目錄已移除安可舞台');
  eq(JSON.stringify(full.tiers), JSON.stringify(catalog.tiers), '隱藏斗內主題不影響訂閱／贈訂／揪團目錄');
  for (const tier of catalog.donation) {
    eq(JSON.stringify(tier.variants), JSON.stringify(full.donation.find((t) => t.id === tier.id).variants.filter((v) => v.index >= 8)), `${tier.id} 聖誕主題的登記不受隱藏影響`);
  }
  const d4 = full.donation.find((tier) => tier.id === 'd4');
  ok(d4, '要有 d4');
  eq(d4.variants.find((v) => v.index === 0).name, '全場起立');
  ok(d4.variants.every((v) => v.dur === 13), '最高級各主題維持 13 秒');
  eq(d4.variants.map((v) => v.name).join('、'), '全場起立、夜市大獎、激熱斗內、緊急快報、蠟筆塗鴉、必殺一擊、天燈花火、傳說寶箱、聖誕雪橇、聖誕樹點燈、雪花水晶球');
  eq(d4.variants.slice(8).map(({ index, dur }) => `${index}:${dur}`).join(','), '8:13,9:13,10:13');
  for (const tier of [...catalog.donation, ...full.donation]) ok(tier.variants.every((v, i) => v && Number.isInteger(v.index) && (i === 0 || v.index > tier.variants[i - 1].index)), `${tier.id} 的主題要是有登記的、照 index 排、沒有 null`);
  const maxDur = (tier) => Math.max(...tier.variants.map((v) => v.dur));
  for (const tier of full.donation) {
    ok(/^d[1-4]$/.test(tier.id), `斗內級數名稱不對：${tier.id}`);
    for (const v of tier.variants) {
      ok(fs.existsSync(path.join(ROOT, 'public/alert-show/sfx', `${tier.id}_${v.index}.ogg`)), `缺音效 ${tier.id}_${v.index}.ogg`);
      ok(v.dur >= 4 && v.dur <= 15, `${tier.id}:${v.index} 的秒數不合理`);
    }
  }
  for (const list of [catalog.donation, full.donation]) for (let i = 1; i < list.length; i++) ok(maxDur(list[i - 1]) <= maxDur(list[i]), '金額越小的級數演出不可比較大的長');
});

test('斗內演出：暫時隱藏的舊主題（0～7）不進目錄，伺服器挑不到、面板看不到；引擎裡照樣能演', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const held = run('JSON.stringify(DON_HELD_THEMES)');
  eq(held.join(','), '0,1,2,3,4,5,6,7');
  const catalog = overlay.CATALOG;
  for (const tier of catalog.donation) ok(!tier.variants.some((v) => held.includes(v.index)), `${tier.id} 目錄裡有隱藏的主題`);
  ok(!JSON.stringify(catalog.donation).includes('全場起立'), '目錄不可出現隱藏主題的名字');
  // 引擎仍保留舊主題：setTier 照樣能演、秒數與標題照舊
  for (const v of held) {
    const d = run(`setLang('zh-TW'); setTier('d4', ${v}); setDonation({ name: 'a', amountText: 'NT$100', message: 'hi' }); JSON.stringify({ dur: DUR, title: CFG.title, fn: typeof VARS.d4[${v}].fn })`);
    eq(d.dur, 13, `d4:${v} 秒數`); ok(d.title, `d4:${v} 沒有標題`); eq(d.fn, 'function');
  }
  eq(run(`setTier('d1', 0); JSON.stringify(DUR)`), 5, 'd1 演唱會也還在');
  ok(read('tools/alert-show/src/95_donation_warm.js').includes('!DON_HELD_THEMES.includes(v)'), '預熱只做看得到的主題');
  // 伺服器：使用者把三個聖誕主題都關掉時，仍退回一個聖誕主題，不會挑到隱藏的
  for (const amount of [50, 300, 900, 9000]) {
    const events = [];
    const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save: () => {} },
      timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog: catalog.donation, random: () => 0.99 });
    service.updateSettings({ donations: { enabled: true, themesOff: [8, 9, 10] } });
    ok(service.handleDonation({ eventId: `off-${amount}`, source: 'manual', name: 'A', amount }).ok, '全關也要能演');
    const play = events.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload.payload).at(-1);
    ok([8, 9, 10].includes(play.variant), `全關時退回聖誕主題，實際 ${play.tier}:${play.variant}`);
  }
  // 面板的主題清單只從目錄收主題
  const panel = read('public/js/app-donation-show.js');
  ok(/\(tier\?\.variants \|\| \[\]\)\.forEach\(\(variant\) => \{\s*if \(Number\.isInteger\(variant\.index\)\)/.test(panel), '面板主題清單來自目錄');
});

test('斗內演出：斗內等級可以有空號（目錄只列有登記的主題、保留 index），小額斗內選到只有 d4 的主題改演 d4；訂閱等級仍不可缺號', () => {
  const { buildEngine, readCatalog } = require('../tools/alert-show/build');
  const engine = buildEngine();
  // 假裝 d2 只做了主題 0 與 4（中間空號、也有明確的 null），d4 照舊
  const gapped = readCatalog(`${engine}\n;DON_HELD_THEMES.length = 0; VARS.d2 = []; VARS.d2[0] = VARS.d4[0]; VARS.d2[3] = null; VARS.d2[4] = VARS.d4[4];`);
  const d2 = gapped.donation.find((tier) => tier.id === 'd2');
  eq(d2.variants.map((v) => v.index).join(','), '0,4', '只列有登記的主題，不重新編號');
  ok(gapped.donation.every((tier) => tier.variants.every(Boolean)), '目錄不可有 null');
  let threw = '';
  try { readCatalog(`${engine}\n;VARS.g5[VARS.g5.length + 1] = VARS.g5[0];`); } catch (err) { threw = err.message; }
  ok(/g5/.test(threw), '訂閱／贈訂／揪團的等級缺號仍要擋下');

  // 這一段測「只有 d4 的主題」：用把隱藏主題放回來的目錄（DON_HELD_THEMES 清空）
  const donationCatalog = readCatalog(`${engine}\n;DON_HELD_THEMES.length = 0;`).donation;
  const run = (themesOff, amount) => {
    const events = [];
    const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save: () => {} },
      timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog, random: () => 0 });
    service.updateSettings({ donations: { enabled: true, themesOff } });
    ok(service.handleDonation({ eventId: `e${amount}-${themesOff.length}`, source: 'manual', name: 'A', amount }).ok, '斗內要能演');
    return events.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload.payload).at(-1);
  };
  const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const xmas = run(all.filter((i) => i !== 9), 50);
  eq(`${xmas.tier}:${xmas.variant}:${xmas.level}`, 'd1:9:d1', '小額斗內選到聖誕主題：演 d1 的聖誕畫面');
  for (const theme of [1, 2, 3, 4, 5, 6, 7]) {
    const only4 = run(all.filter((i) => i !== theme), 50);
    eq(`${only4.tier}:${only4.variant}:${only4.level}`, `d4:${theme}:d1`, '小額斗內選到只有 d4 的主題時向上找畫面');
  }
  const big = run(all.filter((i) => i !== 9), 9000);
  eq(`${big.tier}:${big.variant}`, 'd4:9');
  const svc = overlay.createOverlayShow({ emit: () => {}, store: { load: () => null, save: () => {} }, timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog });
  ok(svc.test('donation', { tier: 'd1', variant: 6 }), '試播只有 d4 的主題也能演');
  // 面板的主題清單：同一主題留最高一級，空號不影響
  const panel = read('public/js/app-donation-show.js');
  ok(/\(tier\?\.variants \|\| \[\]\)\.forEach\(\(variant\) => \{\s*if \(Number\.isInteger\(variant\.index\)\)/.test(panel), '面板照 variant.index 收主題（不是照陣列位置）');
});

test('演出依實際人數與贈訂數使用單複數', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  for (const [locale, one, many] of [['en', 'with 1 viewer', 'with 2 viewers'], ['es', 'con 1 espectador', 'con 2 espectadores']]) {
    for (const count of [1, 2]) {
      const run = code => vm.runInContext(code, win);
      run(`setLang('${locale}'); P.n = ${count}; setTier('r1', 0)`);
      eq(run('CFG.sub2'), count === 1 ? one : many);
      eq(run("LX('lblRaid')"), (locale === 'en' ? ['RAIDER!', 'RAIDERS!'] : ['PERSONA', 'PERSONAS'])[count - 1]);
      run("setTier('g1', 0)");
      eq(run('CFG.sub2'), count === 1 ? '1 sub' : '2 subs');
      eq(run("LX('lblGift0')"), count === 1 ? 'SUB' : 'SUBS');
    }
  }
});

test('斗內演出：引擎清洗留言（控制字元、換行、最多 140 字），匿名依語言顯示，標題與金額照資料', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const a = run(`setTier('d4', 0); setLang('zh-TW'); setDonation({ name: '', anonymous: true, amountText: 'NT$100', message: 'a' + String.fromCharCode(7) + 'b' + String.fromCharCode(10) + 'c' + 'x'.repeat(300) }); JSON.stringify({ name: P.name, msg: P.msg, title: CFG.title, sub2: CFG.sub2, dur: DUR })`);
  eq(a.name, '匿名');
  eq(Array.from(a.msg).length, 140, '留言最多 140 字');
  eq(a.msg.slice(0, 5), 'a b c', '控制字元與換行要變成空白');
  eq(a.title, '全場起立!!');
  eq(a.sub2, 'NT$100');
  eq(a.dur, 13);
  const b = run(`setLang('en'); JSON.stringify({ name: P.name, title: CFG.title })`);
  eq(b.name, 'Anonymous');
  eq(run(`setLang('ja'); JSON.stringify(CFG.sub1.replace(/\\s/g, ''))`), '匿名さんから');
  eq(b.title, 'STANDING OVATION!!');
  const c = run(`setLang('zh-TW'); setTier('d4', 1); setDonation({ name: '星見', anonymous: false, amountText: '¥500', message: '<b>hi</b>' }); JSON.stringify({ name: P.name, msg: P.msg, title: CFG.title })`);
  eq(c.name, '星見');
  eq(c.msg, '<b>hi</b>', '留言原樣保留，畫面只用 canvas 畫字');
  eq(c.title, '夜市大獎!!');
  const es = run(`setLang('es-ES'); setTier('d4', 3); setDonation({ name: 'Lucía', anonymous: true, amountText: '€12', message: '¡Gracias, 星見!' });
    JSON.stringify({ lang: curLang(), title: CFG.title, head: nwHead(), name: P.name, msg: P.msg, amount: P.amountText,
      keys: Object.keys(L10N.en).filter(key => !Object.hasOwn(L10N.es, key)),
      titles: Object.keys(L10N.en.title).filter(key => !L10N.es.title[key]),
      tiers: Object.entries(L10N.en.donTitle).filter(([tier, titles]) => titles.some((text, i) => text && !L10N.es.donTitle[tier][i])) })`);
  eq(es.lang, 'es'); eq(es.title, '¡ÚLTIMA HORA!'); eq(es.head, '¡Anónimo donó!');
  eq(es.name, 'Anónimo'); eq(es.msg, '¡Gracias, 星見!'); eq(es.amount, '€12');
  eq(es.keys.length + es.titles.length + es.tiers.length, 0, '西班牙文文案要有自己的譯文');
  eq(run(`setLang('unknown'); JSON.stringify(curLang())`), 'zh-TW');
  for (const lang of SHOW_LOCALES) {
    const d = run(`setLang('${lang}'); setTier('d4', 2); JSON.stringify({ title: CFG.title, stamp: LX('mkPrize'), anon: LX('anon'), thanks: LX('thanks'), extra: [LX('nwShow'), LX('nwFlash'), LX('nwMsg'), LX('nwExtra'), LX('nwIndex'), LX('cyStamp'), LX('mgSfx1'), LX('mgSfx2'), LX('mgSfx3'), LX('mgCrit'), LX('mgAtk', 'x'), LX('pxFound', 'x'), LX('pxGot', 'x', 'y'), LX('pxRare'), LX('pxItem')] })`);
    ok(d.extra.every((v) => typeof v === 'string' && v.length > 0), `${lang} 缺新主題用字`);
    for (let v = 0; v < 8; v++) ok(run(`setLang('${lang}'); setTier('d4', ${v}); JSON.stringify(CFG.title)`), `${lang} d4:${v} 沒有標題`);
    ok(d.title && d.stamp && d.anon && d.thanks, `${lang} 缺斗內用字`);
  }
});

test('斗內演出：最後一幕延長（holdSec）只對登記 hold 的主題（8～10）有效，夾在 0～20 秒、取整到樂句，目錄的秒數仍是原長度', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const don = (v, hold) => run(`setLang('zh-TW'); setTier('d4', ${v}); setDonation({ name: 'a', amountText: 'NT$100', message: 'hi', holdSec: ${hold} }); JSON.stringify({ dur: DUR, cfg: CFG.dur, hold: CFG.holdSec })`);
  // 一個樂句：8 是 4/4 四小節（16 拍 × 0.378）、9 是含弱起的一句（13 拍 × 0.397）、10 是 3/4 四小節（12 拍 × 0.435）
  const STEP = { 8: 6.048, 9: 5.161, 10: 5.22 };
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  for (const v of [8, 9, 10]) {
    const d = don(v, 10);
    ok(near(d.dur, 13 + 2 * STEP[v]) && near(d.hold, 2 * STEP[v]), `d4:${v} 延長 10 秒取整到兩個樂句，實際 ${d.hold}`);
    eq(d.cfg, d.dur, `d4:${v} 的退場要跟著往後推`);
    eq(don(v, 0).dur, 13);
  }
  for (const v of [0, 4, 7]) eq(don(v, 10).dur, 13, `d4:${v} 不支援延長，holdSec 要被忽略`);
  // 邊界：1 秒至少延長一個樂句；19、20 秒取最接近的整句，超過 20 秒就少一句
  const edge = (v, sec) => Math.round(don(v, sec).hold * 1000) / 1000;
  eq(edge(8, 1), 6.048); eq(edge(8, 19), 18.144); eq(edge(8, 20), 18.144);
  eq(edge(9, 1), 5.161); eq(edge(9, 19), 15.483, '9：19 秒最接近 4 句（20.644）但超過 20，取 3 句'); eq(edge(9, 20), 15.483);
  eq(edge(10, 1), 5.22); eq(edge(10, 19), 15.66); eq(edge(10, 20), 15.66);
  eq(edge(8, 0.2), 6.048, '大於 0 就至少一句'); eq(edge(8, 9), 6.048, '9 秒是 1.49 句，四捨五入成 1 句'); eq(edge(8, 9.1), 12.096, '9.1 秒是 1.5 句以上，取 2 句');
  ok(near(don(8, 999).dur, 13 + 18.144), '超過 20 秒先夾到 20 再取整');
  ok(near(don(8, 25).dur, 13 + 18.144), '25 秒也夾到 20');
  eq(don(8, -5).dur, 13, '負數夾到 0');
  for (const bad of ["'abc'", 'NaN', 'null', 'undefined', 'true', '[]', '{}']) eq(don(8, bad).dur, 13, `亂值 ${bad} 當 0`);
  ok(near(don(8, "'7.5'").dur, 13 + 6.048), '數字字串照數字');
  eq(run(`setTier('d4', 8); setDonation({ name: 'a', amountText: 'NT$1', message: '' }); JSON.stringify(DUR)`), 13, '沒帶 holdSec 就是不延長（不沿用上一筆）');
  ok(near(run(`setDonation({ name: 'a', amountText: 'NT$1', message: '', holdSec: 10 }); setTier('d4', 9); setLang('en'); JSON.stringify(DUR)`), 13 + 2 * STEP[9]), '換主題、換語言後延長仍有效（照新主題的樂句取整）');
  for (const v of [8, 9, 10]) for (let k = 1; k * STEP[v] <= 20; k++) eq(edge(v, k * STEP[v]), Math.round(k * STEP[v] * 1000) / 1000, `已取整的秒數再送一次不變（d4:${v} × ${k}）`);
  const d4 = overlay.CATALOG.donation.find((tier) => tier.id === 'd4');
  eq(d4.variants.filter((v) => v && v.hold).map((v) => v.index).join(','), '8,9,10', '目錄只有 8～10 標 hold');
  ok(d4.variants.filter((v) => v && !v.hold).every((v) => !('hold' in v) && !('holdStep' in v)), '不支援的主題不輸出 hold 欄位');
  const holdVariants = [8, 9, 10].map((index) => d4.variants.find((v) => v.index === index));
  eq(holdVariants.map((v) => v.dur).join(','), '13,13,13', '目錄的秒數是不延長的原長度');
  eq(holdVariants.map((v) => v.holdStep).join(','), '6.048,5.161,5.22', '目錄帶每個樂句的秒數，伺服器用它取整');
});

test('斗內演出：伺服器的延長秒數跟引擎同一套取整（排程時間、送給舞台的 holdSec 都用取整後的值）', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const engineSnap = (sec, step) => JSON.parse(vm.runInContext(`JSON.stringify(donSnapHold(${sec}, ${step}))`, win));
  for (const step of [6.048, 5.161, 5.22, 1.512, 0.5]) {
    for (let sec = 0; sec <= 20; sec += 0.25) eq(overlay.snapHoldSec(sec, step), engineSnap(sec, step), `取整 ${sec} 秒（每句 ${step}）兩邊不一致`);
  }
  eq(overlay.snapHoldSec(7, undefined), 7, '沒有 holdStep 的主題照設定秒數');
  eq(overlay.snapHoldSec(0, 6.048), 0);
  eq(overlay.snapHoldSec(-3, 6.048), 0);
  const d4 = overlay.CATALOG.donation.find((tier) => tier.id === 'd4');
  const expect = { 8: { 1: 6.048, 19: 18.144, 20: 18.144 }, 9: { 1: 5.161, 19: 15.483, 20: 15.483 }, 10: { 1: 5.22, 19: 15.66, 20: 15.66 } };
  // 只拿目錄的 d4（其他級數的畫面還在陸續加，這裡只測延長）
  const makeHarness = () => {
    const events = [];
    const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save: () => {} },
      timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog: [d4] });
    return { service, plays: () => events.filter((item) => item.event === 'overlay-show:play').map((item) => item.payload) };
  };
  for (const v of [8, 9, 10]) {
    for (const sec of [1, 19, 20]) {
      const { service, plays } = makeHarness();
      service.updateSettings({ donations: { enabled: true, holdExtraSec: sec } });
      ok(service.test('donation', { tier: 'd4', variant: v }), `d4:${v} 試播失敗`);
      const play = plays().at(-1);
      eq(play.payload.variant, v);
      eq(play.payload.holdSec, expect[v][sec], `d4:${v} 設 ${sec} 秒`);
      eq(play.durationMs, Math.round(d4.variants.find((item) => item.index === v).dur * 1000) + Math.round(expect[v][sec] * 1000), `d4:${v} 設 ${sec} 秒的排程時間`);
      eq(engineSnap(play.payload.holdSec, d4.variants.find((item) => item.index === v).holdStep), play.payload.holdSec, '舞台拿到的值引擎不會再改');
    }
  }
  // 不支援延長的主題：用把隱藏主題放回來的目錄（0 號目前隱藏）
  const { readCatalog } = require('../tools/alert-show/build');
  const fullD4 = readCatalog(`${buildEngine()}\n;DON_HELD_THEMES.length = 0;`).donation.find((tier) => tier.id === 'd4');
  const events = [];
  const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save: () => {} },
    timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog: [fullD4] });
  service.updateSettings({ donations: { enabled: true, holdExtraSec: 10 } });
  ok(service.test('donation', { tier: 'd4', variant: 0 }));
  const last = events.filter((item) => item.event === 'overlay-show:play').at(-1).payload;
  eq(last.payload.variant, 0);
  eq(last.payload.holdSec, 0, '不支援延長的主題仍是 0');
});

test('斗內演出：延長時的配樂——有循環版音檔、三段排程（主檔→循環→主檔）、holdSec=0 照舊 new Audio、循環版載不到就退回', () => {
  const vm = require('vm');
  for (const v of [8, 9, 10]) ok(fs.existsSync(path.join(ROOT, 'public/alert-show/sfx', `d4_${v}_loop.ogg`)), `缺 d4_${v}_loop.ogg`);
  // 引擎登記的切點要跟合成腳本一致（換曲子時兩邊一起改）
  const synth = read('tools/alert-show/synthesize-xmas.py');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const eng = loadEngine(buildEngine());
  for (const v of [8, 9, 10]) {
    const meta = JSON.parse(vm.runInContext(`JSON.stringify(VARS.d4[${v}].holdAudio)`, eng));
    const m = synth.match(new RegExp(`${v}: \\{'cut': ([\\d.]+), 'beat': ([\\d.]+), 'loopAt': ([\\d.]+), 'unit': (\\d+)\\}`));
    ok(m, `合成腳本缺主題 ${v} 的切點`);
    eq([meta.cut, meta.beat, meta.loopAt, meta.unit].join(','), [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])].join(','), `主題 ${v} 的切點要跟合成腳本一樣`);
    // 循環版至少 20 秒（延長到上限也聽不到重複），而且是整數個樂句（繞回開頭時樂句不會錯開）
    const ogg = fs.readFileSync(path.join(ROOT, 'public/alert-show/sfx', `d4_${v}_loop.ogg`));
    const last = ogg.lastIndexOf(Buffer.from('OggS'));
    const seconds = Number(ogg.readBigUInt64LE(last + 6)) / 48000;
    const phrases = seconds / (meta.unit * meta.beat);
    ok(seconds >= 20, `d4_${v}_loop.ogg 只有 ${seconds} 秒`);
    ok(Math.abs(phrases - Math.round(phrases)) < 0.001, `d4_${v}_loop.ogg 不是整數個樂句（${phrases}）`);
  }
  ok(!vm.runInContext('VARS.d4[0].holdAudio', eng), '不支援延長的主題沒有 holdAudio');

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
  eq(S.startSound('d4', 8, 0.5, plan, [main, loop]), 'hold'); eq(audios.length, 0);
  eq(S.startSound('d4', 8, 0.5, plan, [main, null]), 'hold', '循環版載不到仍用主檔排兩段');
  eq(S.startSound('d4', 8, 0.5, null, null), 'audio'); eq(audios[0].src, 'sfx/d4_8.ogg', 'holdSec=0 照舊 new Audio 播主檔');
  eq(S.startSound('d4', 8, 0.5, plan, null), 'audio', '解碼逾時或失敗就退回 new Audio');
  eq(FakeCtx.made, 1 + 2, 'AudioContext 只開一個、重用（另外兩個是測試自己建的）');
  S.stop();
  ok(calls.filter((c) => c.op === 'stop').length >= 2, '停止演出時三段都要停');
  const stage = read('public/alert-show/stage.js');
  ok(/var plan = sound \? holdPlan\(list\[variant\], duration\) : null;/.test(stage), '只有要出聲、主題支援延長時才排三段');
  ok(/function stop\(reason\)[\s\S]{0,200}stopHoldAudio\(\);/.test(stage), '收掉演出時停掉 Web Audio');
});

testAsync('斗內演出：舞台閒置時先解碼延長用的配樂（一次一個檔），有演出就讓出、演完再繼續', async () => {
  const vm = require('vm');
  const timers = [], fetched = [];
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  function FakeCtx() { this.currentTime = 0; this.state = 'suspended'; this.destination = {}; FakeCtx.made += 1; }
  FakeCtx.made = 0;
  FakeCtx.prototype.decodeAudioData = function (data, done) { done({ length: 48000, numberOfChannels: 2, duration: 1 }); };
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: () => noop, set: () => true });
  let ready;
  const win = { document: { getElementById: () => ({ width: 1920, height: 1080, getContext: () => ctx2d }), fonts: { load: () => Promise.resolve() } },
    location: { origin: 'http://x', search: '' }, addEventListener: noop, ready: new Promise((resolve) => { ready = resolve; }), P: {}, AudioContext: FakeCtx,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, Promise, Math, Number, String, Float32Array, Array, Object, URLSearchParams,
    performance: { now: () => 0 }, requestAnimationFrame: noop, cancelAnimationFrame: noop,
    fetch: (url) => { fetched.push(url); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); },
    DON_TIERS: { d4: 1, d3: 1 }, VARS: { d4: [{ dur: 13 }, { dur: 13, hold: true, holdAudio: { cut: 7, beat: 0.4, loopAt: 7, unit: 12 } }, null, { dur: 13, hold: true, holdAudio: { cut: 7, beat: 0.4, loopAt: 7, unit: 12 } }], d3: [{ dur: 8 }], sub: [{ dur: 5, hold: true, holdAudio: {} }] } };
  win.window = win; win.parent = win;
  vm.createContext(win);
  vm.runInContext(read('public/alert-show/stage.js'), win);
  ready(); await flush();
  const prefetchTimer = timers.find((t) => t.ms === 1500 && /prefetchHoldAudio/.test(String(t.fn)));
  ok(prefetchTimer, '舞台載好後排了閒置預先解碼');
  eq(fetched.length, 0, '載好當下不搶第一場的時間');

  const S = win.__alertStage;
  let busy = true;
  eq(S.prefetchHoldAudio(() => busy), 4, '只抓支援延長的斗內主題：主檔與循環版各一');
  eq(fetched.length, 0, '有演出時不抓');
  const retry = timers.at(-1);
  ok(retry.ms >= 1000, '有演出就晚一點再看');
  busy = false;
  retry.fn(); await flush(); await flush();
  eq(fetched.join(','), 'sfx/d4_1.ogg', '一次只抓一個檔');
  eq(S.holdAudioBytes(), 48000 * 2 * 4, '解碼好的配樂留在記憶體（float32）');
  busy = true;
  timers.at(-1).fn(); await flush();
  eq(fetched.length, 1, '下一個檔開始前發現有演出，就先讓出');
  busy = false;
  timers.at(-1).fn(); await flush(); await flush();
  for (let i = 0; i < 6 && fetched.length < 4; i++) { timers.at(-1).fn(); await flush(); await flush(); }
  eq(fetched.join(','), 'sfx/d4_1.ogg,sfx/d4_1_loop.ogg,sfx/d4_3.ogg,sfx/d4_3_loop.ogg');
  eq(FakeCtx.made, 1, '只開一個 AudioContext，演出時重用同一個（已解碼的直接用）');
  eq(S.holdAudioBytes(), 4 * 48000 * 2 * 4);

  const silentTimers = [];
  let silentVisualWarmups = 0;
  const silent = {
    ...win, P: {}, location: { origin: 'http://x', search: '?mute=1' },
    ready: Promise.resolve(),
    setTimeout: (fn, ms) => { silentTimers.push({ fn, ms }); },
    warmDonation: () => { silentVisualWarmups += 1; },
  };
  silent.window = silent; silent.parent = silent;
  vm.runInNewContext(read('public/alert-show/stage.js'), silent);
  await flush();
  eq(silentTimers.length, 1, '靜音輸出不排音訊預熱，只保留視覺預熱');
  eq(silentTimers[0].ms, 1000);
  silentTimers[0].fn();
  eq(silentVisualWarmups, 1);
  eq(silent.__alertStage.holdAudioBytes(), 0);
  eq(FakeCtx.made, 1, '純畫面舞台不為閒置快取另外開 AudioContext');
  eq(fetched.length, 4, '純畫面舞台不抓配樂');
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

test('通用橋接：聖誕三主題也登記在訂閱／贈訂／揪團——原本的演出不變、對應秒數與音效、文字與標題照類型、不互相殘留', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const catalog = overlay.CATALOG;
  // 原本的 43 種演出：index、名稱、秒數都不變
  const ORIGINAL = {
    sub: '0:滑入卡片:3.2|1:和紙便條:3.4|2:泡泡:3.4|3:郵票蓋章:3.3|4:對話框:3.6',
    g1: '0:卡片禮物:3.6|1:禮盒開箱:3.8|2:扭蛋機:4|3:紙飛機:4|4:霓虹招牌:3.6',
    g5: '0:斜橫帶:4|1:抽卡翻牌:4.8|2:小彈珠台:4.8|3:衝線拍照:4.6|4:單發煙火:4.6',
    g10: '0:PUSH 按鈕:5.3|1:幸運大轉盤:6.1|2:鎖定掃描:5.4|3:VS 對決:5.6|4:號外:5.8',
    g25: '0:金扉:5.6|1:寶箱:6.6|2:火箭:7|3:舞台大幕:6.4|4:十連抽:7.4',
    g50: '0:拉霸 777:9.25|1:保留變化＋機關合體:7.6|2:擲骰ゾロ目:7.6|3:流星墜落:7.2|4:演唱會轉播:7.4',
    g100: '0:神降臨:11.2|1:時間逆轉:8.6|2:宇宙創世:9|3:巨大化:8.2|4:全回轉:9.4',
    r1: '0:小船靠港:4.4|1:登船證蓋章:4.2', r2: '0:船隊進港:5.6|1:吉祥物遊行:5.6', r3: '0:警報・雷達・大浪:7.2|1:擠爆滿員:7.4', r4: '0:大艦隊來襲:9.6|1:傳送門艦隊:9.4',
  };
  const FROM = { sub: 'd1', g1: 'd1', g5: 'd1', g10: 'd2', g25: 'd3', g50: 'd4', g100: 'd4', r1: 'd1', r2: 'd2', r3: 'd3', r4: 'd4' };
  const DON_DUR = { d1: 5, d2: 6.5, d3: 8, d4: 13 };
  for (const tier of catalog.tiers) {
    const n = ORIGINAL[tier.id].split('|').length;
    eq(tier.variants.slice(0, n).map((v) => `${v.index}:${v.name}:${v.dur}`).join('|'), ORIGINAL[tier.id], `${tier.id} 原本的演出被改了`);
    ok(tier.variants.slice(0, n).every((v) => !('sfx' in v)), `${tier.id} 原本的演出照舊用自己的音效`);
    const added = tier.variants.slice(n);
    eq(added.map((v) => `${v.index}:${v.name}:${v.dur}:${v.sfx}`).join('|'),
      ['聖誕雪橇', '聖誕樹點燈', '雪花水晶球'].map((name, i) => `${n + i}:${name}:${DON_DUR[FROM[tier.id]]}:${FROM[tier.id]}_${8 + i}`).join('|'), `${tier.id} 要接著登記三個聖誕主題`);
    ok(added.every((v) => !v.hold && !('holdStep' in v)), `${tier.id} 的聖誕主題不延長`);
  }

  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  // 畫一格時演出看到的文字（大字＝P.amountText、小字＝P.msg），畫完要還原
  vm.runInContext('var __seen = []; var __spy = genWrap(() => __seen.push({ big: P.amountText, small: P.msg, title: CFG.title, name: P.name }));', win);
  const show = (tier, v, lang, n = 10) => run(`setLang('${lang}'); P.n = ${n}; setTier('${tier}', ${v}); setName('星見'); __seen.length = 0; __spy(g, 1);
    JSON.stringify({ seen: __seen[0], after: { big: P.amountText, msg: P.msg }, title: CFG.title, dur: DUR, hold: CFG.holdSec, pal: CFG.pal, kind: CFG.gen && CFG.gen.kind, sfx: VARS['${tier}'][${v}].sfx, wrapped: VARS['${tier}'][${v}].fn.toString() === __spy.toString() })`);
  run(`setTier('d2', 8); setDonation({ name: '甲', amountText: 'NT$300', message: '斗內留言', holdSec: 10 }); JSON.stringify(1)`);
  // 贈訂：大字 ×N、小字「<名字> 送出了 N 份訂閱」
  let s = show('g10', 5, 'zh-TW', 10);
  eq(JSON.stringify(s.seen), JSON.stringify({ big: '×10', small: '星見 送出了 10 份訂閱', title: '禮物雨!!', name: '星見' }));
  eq(JSON.stringify(s.after), JSON.stringify({ big: 'NT$300', msg: '斗內留言' }), '畫完把斗內的金額與留言還原');
  eq(s.dur, 6.5); eq(s.hold, 0, '借用的演出不延長（即使斗內設了 holdSec）'); eq(s.pal, run(`JSON.stringify(DON_PAL.d2[8])`), '用 d2 雪橇的配色'); eq(s.kind, 'gift'); eq(s.sfx, 'd2_8'); ok(s.wrapped, '登記的畫面函式經過橋接（畫的時候換文字）');
  eq(run(`JSON.stringify(VARS.g10[5].fn !== VARS.d2[8].fn && VARS.d2[8].fn === v2Xs8tD2)`), true, '斗內自己的畫面函式不被改動');
  eq(show('g10', 5, 'en').seen.small, run(`setLang('en'); JSON.stringify(LX('nameGift', '星見', 10))`), '英文用既有的 nameGift');
  eq(show('g10', 5, 'en').seen.small, '星見 gifted 10 subs');
  eq(show('g10', 5, 'en').title, 'GIFT DROP!!');
  eq(show('g1', 6, 'ja', 1).title, 'ツリーにギフト!!'); eq(show('g1', 6, 'ja', 1).seen.big, '×1');
  eq(show('g100', 7, 'ko', 100).title, '선물이 가득!!'); eq(show('g100', 7, 'ko', 100).dur, 13);
  eq(show('g1', 5, 'es-MX', 1).seen.small, '星見 regaló 1 sub');
  eq(show('g10', 5, 'es', 10).seen.small, '星見 regaló 10 subs');
  eq(show('r1', 2, 'es-419', 1).seen.small, '星見 llega con 1 espectador');
  eq(show('r2', 3, 'es_ES', 20).seen.big, '20 ESPECTADORES');
  eq(show('g25', 5, 'zh-CN', 25).title, '礼物雨!!');
  // 揪團：大字「N 人」（依語言）、小字「<名字> 帶著 N 位夥伴來了」
  s = show('r4', 3, 'zh-TW', 500);
  eq(JSON.stringify(s.seen), JSON.stringify({ big: '500 人', small: '星見 帶著 500 位夥伴來了', title: '大家來點燈!!', name: '星見' }));
  eq(s.dur, 13); eq(s.kind, 'raid'); eq(s.sfx, 'd4_9');
  eq(show('r4', 3, 'ko', 500).seen.big, '500명'); eq(show('r4', 3, 'en', 500).seen.big, '500 RAIDERS'); eq(show('r4', 3, 'ja', 500).seen.big, '500 人');
  eq(show('r1', 2, 'en', 3).title, 'CHRISTMAS RAID!!'); eq(show('r2', 4, 'zh-CN', 20).title, '水晶球派对!!'); eq(show('r3', 2, 'ja', 80).title, 'クリスマス大レイド!!');
  // 訂閱：大字是名字、小字是感謝句
  s = show('sub', 7, 'zh-TW', 0);
  eq(JSON.stringify(s.seen), JSON.stringify({ big: '星見', small: '謝謝你的訂閱！聖誕快樂！', title: '歡迎來到雪花小鎮!!', name: '星見' }));
  eq(s.dur, 5); eq(s.kind, 'sub'); eq(s.sfx, 'd1_10');
  const THANKS = { 'zh-CN': '谢谢你的订阅！圣诞快乐！', ja: 'サブスクありがとう！メリークリスマス！', ko: '구독 감사합니다! 메리 크리스마스!', en: 'Thanks for subscribing! Merry Christmas!', es: '¡Gracias por suscribirte! ¡Feliz Navidad!' };
  for (const [lang, text] of Object.entries(THANKS)) eq(show('sub', 5, lang, 0).seen.small, text, `${lang} 訂閱感謝句`);
  eq(show('sub', 5, 'en', 0).title, 'ALL ABOARD!!'); eq(show('sub', 6, 'ko', 0).title, '새 별이 빛나요!!');
  // 每個等級、每種語言、每個主題都有標題，而且跟類型對得上
  for (const tier of catalog.tiers) for (const v of tier.variants.filter((x) => x.sfx)) for (const lang of SHOW_LOCALES) {
    const r = show(tier.id, v.index, lang, 5);
    ok(r.title && r.seen.big && r.seen.small, `${tier.id}:${v.index} ${lang} 缺文字`);
    eq(r.dur, v.dur, `${tier.id}:${v.index} 秒數要跟目錄一樣`);
  }
  // 換類型不殘留：借用的演出 → 原本的演出 → 斗內，各自的標題與文字
  run(`setLang('zh-TW'); P.n = 10; setTier('g10', 5); JSON.stringify(1)`);
  const plain = run(`setTier('g10', 0); JSON.stringify({ gen: CFG.gen, title: CFG.title, kind: CFG.kind })`);
  eq(plain.gen, null, '原本的演出沒有橋接設定'); ok(plain.title !== '禮物雨!!', '原本的演出用自己的標題');
  const back = run(`setTier('d2', 8); setDonation({ name: '甲', amountText: 'NT$300', message: '斗內留言' }); JSON.stringify({ gen: CFG.gen, title: CFG.title, big: P.amountText, msg: P.msg, name: P.name })`);
  eq(JSON.stringify(back), JSON.stringify({ gen: null, title: run(`JSON.stringify(L10N['zh-TW'].donTitle.d2[8])`), big: 'NT$300', msg: '斗內留言', name: '甲' }), '回到斗內：沒有橋接設定、標題與文字是斗內自己的');
  const giftThenRaid = run(`P.n = 10; setTier('g10', 5); setName('乙'); P.n = 30; setTier('r2', 2); __seen.length = 0; __spy(g, 1); JSON.stringify(__seen[0])`);
  eq(giftThenRaid.small, '乙 帶著 30 位夥伴來了', '贈訂換成揪團後用揪團的文字'); eq(giftThenRaid.title, '聖誕大揪團!!');
  // 舞台：有 sfx 就播那個檔，沒有就照舊；不合法的名字不用
  const stageWin = { VARS: { g10: [{}, { sfx: 'd2_8' }, { sfx: '../x' }] } };
  const sfxBase = new Function('window', `${read('public/alert-show/stage.js').match(/function sfxBase\(tier, variant\) \{[\s\S]*?\n  \}/)[0]}; return sfxBase;`)(stageWin);
  eq(sfxBase('g10', 1), 'sfx/d2_8'); eq(sfxBase('g10', 0), 'sfx/g10_0'); eq(sfxBase('g10', 2), 'sfx/g10_2', '不合法的 sfx 退回原本的檔名'); eq(sfxBase('r9', 0), 'sfx/r9_0');
  const stage = read('public/alert-show/stage.js');
  ok(/audio = new Audio\(sfxBase\(tier, variant\) \+ '\.ogg'\);/.test(stage) && /var base = sfxBase\(tier, variant\);/.test(stage), '舞台播音效都經過 sfxBase');
  // 共用層不寫死聖誕：橋接在自己的檔，聖誕主題只是呼叫 genRegister
  const bridge = read('tools/alert-show/src/66_generic_bridge.js');
  ok(!/xs8|xt9|xg10|聖誕/.test(bridge.replace(/^\/\/.*$/gm, '')), '橋接層不可寫死任何主題');
  eq((read('tools/alert-show/src/67_xmas_everywhere.js').match(/genRegister\((\d+),/g) || []).join(','), 'genRegister(8,,genRegister(9,,genRegister(10,');
});

test('自訂標題：設定正規化——只收聖誕三主題、去控制字元與換行、最多 16 個字（emoji 也算字）、舊設定補空字串、局部更新保留其他主題', () => {
  const donationTiers = require('../server/services/donation-tiers');
  const norm = (input, current) => donationTiers.normalizeDonationSettings(input, current).themeTitles;
  eq(JSON.stringify(donationTiers.TITLE_THEMES), '["8","9","10"]');
  eq(JSON.stringify(norm({}, { enabled: true, steps: { d2: 100, d3: 500, d4: 2000 } })), '{"8":"","9":"","10":""}', '舊設定沒有這欄就補空字串');
  eq(JSON.stringify(norm(undefined, undefined)), '{"8":"","9":"","10":""}');
  eq(JSON.stringify(donationTiers.DEFAULT_DONATIONS.themeTitles), '{"8":"","9":"","10":""}');
  const a = norm({ themeTitles: { 8: '  歡迎\n來到\r\n星見\t小屋!!  ', 9: 'a' + String.fromCharCode(0) + 'b' + String.fromCharCode(0x7f) + 'c' + ' d‮e', 10: '🎄'.repeat(20), 0: '舊主題', 11: 'x', 99: 'y', nope: 'z' } });
  eq(a['8'], '歡迎來到星見小屋!!', '換行、tab 去掉，頭尾去空白');
  eq(a['9'], 'abcde', '控制字元、行分隔、方向控制字元去掉');
  eq(Array.from(a['10']).length, 16, 'emoji 照字數算，最多 16 個');
  eq(a['10'], '🎄'.repeat(16), '不會切到半個 emoji');
  eq(Object.keys(a).join(','), '8,9,10', '未知的 key 丟掉');
  eq(norm({ themeTitles: { 8: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' } })['8'], 'ABCDEFGHIJKLMNOP');
  eq(norm({ themeTitles: { 8: '  ' + 'x'.repeat(15) + '   y' } })['8'], 'x'.repeat(15), '截到 16 個字後尾巴的空白也去掉');
  const cur = { themeTitles: { 8: '舊的', 9: '留著', 10: '' } };
  eq(JSON.stringify(norm({ themeTitles: { 8: '新的' } }, cur)), '{"8":"新的","9":"留著","10":""}', '只改有帶到的主題');
  eq(JSON.stringify(norm({ themeTitles: { 9: '' } }, cur)), '{"8":"舊的","9":"","10":""}', '送空字串＝改回預設');
  eq(JSON.stringify(norm({ themeTitles: 'abc' }, cur)), JSON.stringify(cur.themeTitles), '不是物件就沿用');
  eq(JSON.stringify(norm({ themeTitles: [1, 2] }, cur)), JSON.stringify(cur.themeTitles));
  eq(norm({ themeTitles: { 8: 12345 } })['8'], '12345');
  eq(norm({ themeTitles: { 8: null } })['8'], '');
  // 伺服器端：存進設定的也是清過的值
  const h = makeHarness();
  const next = h.service.updateSettings({ donations: { themeTitles: { 10: ' 歡迎來到星見小屋!! ', 3: 'x' } } });
  eq(JSON.stringify(next.donations.themeTitles), '{"8":"","9":"","10":"歡迎來到星見小屋!!"}');
  eq(donationTiers.cleanThemeTitle('a\nb'), 'ab');
});

test('自訂標題：伺服器送演出時帶 titleOverride——斗內與借用聖誕主題的訂閱／贈訂／揪團都帶，其他演出與沒填的主題不帶', () => {
  // 目錄帶得出借用的是哪個主題
  for (const tier of overlay.CATALOG.tiers) {
    const xmas = tier.variants.filter((v) => v.sfx);
    eq(xmas.map((v) => v.theme).join(','), '8,9,10', `${tier.id} 借用的演出要標 theme`);
    ok(tier.variants.filter((v) => !v.sfx).every((v) => !('theme' in v)), `${tier.id} 原本的演出不標 theme`);
  }
  ok(overlay.CATALOG.donation.every((tier) => tier.variants.every((v) => !('theme' in v))), '斗內本身的主題就是 index，不另外標');
  const events = [];
  const service = overlay.createOverlayShow({ emit: (event, payload) => events.push({ event, payload }), store: { load: () => null, save: () => {} },
    timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog: overlay.CATALOG.donation, random: () => 0 });
  service.updateSettings({ donations: { enabled: true, themeTitles: { 10: '歡迎來到星見小屋!!', 8: 'Merry Xmas 🎄' } } });
  const last = () => events.filter((item) => item.event === 'overlay-show:play').at(-1).payload.payload;
  const origTest = service.test;
  service.test = (...args) => { service.clearAll(); return origTest(...args); };   // 每次試播都馬上演（前一場收掉），才看得到這一場的 payload
  const variantOf = (tierId, theme) => overlay.CATALOG.tiers.find((tier) => tier.id === tierId).variants.find((v) => v.theme === theme).index;
  // 斗內
  ok(service.test('donation', { tier: 'd1', variant: 10 }));
  eq(`${last().variant}:${last().titleOverride}`, '10:歡迎來到星見小屋!!');
  ok(service.test('donation', { tier: 'd4', variant: 8 }));
  eq(last().titleOverride, 'Merry Xmas 🎄');
  ok(service.test('donation', { tier: 'd3', variant: 9 }));
  ok(!('titleOverride' in last()), '沒填的主題不帶');
  service.clearAll(); ok(service.handleDonation({ eventId: 'tt-1', source: 'manual', name: 'A', amount: 5000 }).ok);
  ok(last().variant !== 10 || last().titleOverride === '歡迎來到星見小屋!!');
  // 借用聖誕主題的訂閱／贈訂／揪團
  ok(service.test('alert', { tier: 'sub', variant: variantOf('sub', 10) }));
  eq(`${last().tier}:${last().variant}:${last().titleOverride}`, `sub:${variantOf('sub', 10)}:歡迎來到星見小屋!!`);
  ok(service.test('alert', { tier: 'g10', variant: variantOf('g10', 8), count: 10 }));
  eq(last().titleOverride, 'Merry Xmas 🎄');
  ok(service.test('alert', { tier: 'r4', variant: variantOf('r4', 10), count: 500 }));
  eq(last().titleOverride, '歡迎來到星見小屋!!');
  ok(service.test('alert', { tier: 'r2', variant: variantOf('r2', 9), count: 30 }));
  ok(!('titleOverride' in last()), '借用沒填標題的主題不帶');
  // 非聖誕演出不帶
  for (const [tier, variant] of [['sub', 0], ['g10', 4], ['g100', 0], ['r1', 1], ['r4', 0]]) {
    ok(service.test('alert', { tier, variant, count: 10 }));
    ok(!('titleOverride' in last()), `${tier}:${variant} 不是聖誕演出，不帶自訂標題`);
  }
  // 清掉之後就不帶
  service.updateSettings({ donations: { themeTitles: { 10: '' } } });
  ok(service.test('alert', { tier: 'sub', variant: variantOf('sub', 10) }));
  ok(!('titleOverride' in last()), '改回空白就不帶');
  // 延長最後一幕時 payload 重新組過，titleOverride 仍要在
  const ev2 = [];
  const svc2 = overlay.createOverlayShow({ emit: (event, payload) => ev2.push({ event, payload }), store: { load: () => null, save: () => {} },
    timers: { setTimeout: () => 0, clearTimeout: () => {} }, donationCatalog: overlay.CATALOG.donation });
  svc2.updateSettings({ donations: { enabled: true, holdExtraSec: 10, themeTitles: { 9: '點亮星見!!' } } });
  ok(svc2.test('donation', { tier: 'd4', variant: 9 }));
  const p2 = ev2.filter((item) => item.event === 'overlay-show:play').at(-1).payload.payload;
  ok(p2.holdSec > 0 && p2.titleOverride === '點亮星見!!', '延長時也帶自訂標題');
  // 顯示端把 titleOverride 交給舞台、舞台交給引擎；設定裡的整組標題交給舞台預熱
  const display = read('public/js/overlay-show.js');
  ok(/if \(payload\.titleOverride\) command\.titleOverride = String\(payload\.titleOverride\);/.test(display), '/display 轉交 titleOverride（kind alert 與 donation 都走這裡）');
  ok(/postToStage\(\{ type: 'titles', titles: stageTitles \}\)/.test(display), '/display 把每個主題的標題交給舞台預熱');
  const panel = read('public/js/app-alert-show.js');
  ok(/const titleOverride = themeTitle\(tierId, index\);\s*if \(titleOverride\) command\.titleOverride = titleOverride;/.test(panel), '面板的預覽也用自訂標題');
});

test('自訂標題：引擎套用到該場演出（不分類型、語言），每場重設、演完清掉不殘留；舞台每一場都重設；字型堆疊有退回字型', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  const title = (tier, v, lang = 'zh-TW', n = 10) => run(`setLang('${lang}'); P.n = ${n}; setTier('${tier}', ${v}); setName('星見'); JSON.stringify(CFG.title)`);
  const defaults = { sub7: title('sub', 7), g10: title('g10', 5), d1: run(`setTier('d1', 10); setDonation({ name: 'a', amountText: 'NT$1', message: '' }); JSON.stringify(CFG.title)`), plain: title('g10', 0) };
  eq(defaults.sub7, '歡迎來到雪花小鎮!!');
  run(`setTitleOverride('歡迎來到星見小屋!!'); JSON.stringify(1)`);
  for (const lang of SHOW_LOCALES) {
    eq(title('sub', 7, lang), '歡迎來到星見小屋!!', `${lang} 訂閱用自訂標題`);
    eq(title('r4', 4, lang, 500), '歡迎來到星見小屋!!', `${lang} 揪團用自訂標題`);
  }
  eq(run(`setLang('en'); setTier('d4', 10); setDonation({ name: 'a', amountText: 'NT$1', message: 'hi' }); JSON.stringify(CFG.title)`), '歡迎來到星見小屋!!', '斗內也用自訂標題，不分語言');
  // 清掉：回到各自的預設標題
  run(`setTitleOverride(''); JSON.stringify(1)`);
  eq(title('sub', 7), defaults.sub7); eq(title('g10', 5), defaults.g10); eq(title('g10', 0), defaults.plain);
  eq(run(`setTier('d1', 10); setDonation({ name: 'a', amountText: 'NT$1', message: '' }); JSON.stringify(CFG.title)`), defaults.d1);
  // 引擎也會清一次：控制字元、16 個字
  eq(run(`setTitleOverride('a' + String.fromCharCode(10) + 'b' + String.fromCharCode(0x202e) + 'c'); JSON.stringify(P.titleOverride)`), 'abc');
  eq(run(`setTitleOverride('🎄'.repeat(30)); JSON.stringify(Array.from(CFG.title).length)`), 16, '設定後馬上套用到目前的演出，最多 16 個字');
  run(`setTitleOverride(''); JSON.stringify(1)`);
  // 預熱：每個主題用自己的自訂標題畫，畫完放回去
  vm.runInContext(`var __warmTitles = []; var __draw0 = draw; draw = function (t) { __warmTitles.push(CFG.id + ':' + CFG.v + ':' + CFG.title); }; var __st = setTimeout; setTimeout = (fn) => fn();
    setThemeTitles({ 8: '雪橇自訂', 10: '水晶球自訂', 9: '', x: 'bad', 99: 'y' }); warmDonation(() => false); draw = __draw0; setTimeout = __st;`, win);
  const warmed = run('JSON.stringify([...new Set(__warmTitles)])');
  ok(warmed.includes('d4:8:雪橇自訂') && warmed.includes('d1:10:水晶球自訂'), '預熱用自訂標題');
  ok(warmed.some((x) => x.startsWith('d2:9:') && !x.endsWith('自訂')), '沒填的主題用預設標題預熱');
  eq(run('JSON.stringify(P.titleOverride)'), '', '預熱完不殘留');
  // 舞台：每一場在 setTier 之前設定（沒帶就清掉），演完、停止都清掉
  const stage = read('public/alert-show/stage.js');
  ok(/setTitle\(titleOverride\);\s*window\.setTier\(tier, variant\);/.test(stage), '開演時先設定自訂標題再 setTier');
  ok(/var titleOverride = String\(message\.titleOverride == null \? '' : message\.titleOverride\)/.test(stage), '沒帶就是空字串（清掉上一場的）');
  ok(/stopHoldAudio\(\);\s*setTitle\(''\);/.test(stage), '演完清掉');
  ok(/function stop\(reason\) \{\s*token \+= 1;\s*setTitle\(''\);/.test(stage), '停止／被下一場取代時清掉');
  ok(/message\.type === 'titles' && typeof window\.setThemeTitles === 'function'/.test(stage), '舞台收整組標題給預熱用');
  // 字型堆疊：每個 canvas 字型最後都有通用字型，子集沒有的字（含 emoji）不會變缺字方塊
  for (const lang of SHOW_LOCALES) {
    for (const f of ["200px 'Dela Gothic One', 'Noto Sans TC'", "900 54px 'Noto Sans TC'", "200px 'Black Han Sans', 'Noto Sans KR'", "700 40px 'LXGW WenKai TC'", 'bold 30px monospace']) {
      const out = run(`setLang('${lang}'); JSON.stringify(canvasFontStack(${JSON.stringify(f)}))`);
      ok(/, sans-serif$/.test(out), `${lang} ${f} → ${out} 要以通用字型結尾`);
      eq((out.match(/sans-serif/g) || []).length, 1, '只補一次');
    }
  }
  eq(run(`setLang('zh-TW'); JSON.stringify(canvasFontStack("900 54px 'Noto Sans TC'"))`), "900 54px 'Noto Sans TC', 'Noto Sans JP', 'Noto Sans KR', 'Noto Sans SC', sans-serif");
});

test('自訂標題：超長標題等比縮小，不超出緞帶／牌子與畫面（中、英、日、韓、emoji，斗內 d1～d4 與借用演出）', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  // 假的 2D context：記住變形矩陣，measureText 依字型大小估寬（CJK／emoji 一個字一個字高，其他 0.6），記下每次畫的字在螢幕上的範圍
  const drawn = [];
  let made = 0;
  const makeCtx = () => {
    const id = made++;   // 0 是舞台的主畫布（引擎第一個 getContext）；其他是快取用的離屏畫布，座標不是螢幕座標
    const I = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
    let m = I(); const stack = [];
    const props = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, globalCompositeOperation: 'source-over', filter: 'none', letterSpacing: '0px' };
    const mul = (n) => { m = { a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f }; };
    const width = (txt) => { const px = Number((/(\d+(?:\.\d+)?)px/.exec(props.font) || [0, 10])[1]); let w = 0; for (const ch of Array.from(String(txt))) w += ch.codePointAt(0) > 0x2e7f ? px : px * 0.6; return w; };
    const grad = { addColorStop() {} };
    const record = (txt, x, y) => {
      if (id !== 0) return;
      const w = width(txt), al = props.textAlign, left = al === 'center' ? x - w / 2 : (al === 'right' || al === 'end') ? x - w : x;
      const xs = [left, left + w].map((px) => m.a * px + m.c * y + m.e);
      drawn.push({ txt: String(txt), x0: Math.min(...xs), x1: Math.max(...xs), alpha: props.globalAlpha });
    };
    const own = {
      save() { stack.push([m, { ...props }]); }, restore() { const s = stack.pop(); if (s) { m = s[0]; Object.assign(props, s[1]); } },
      translate(x, y) { mul({ a: 1, b: 0, c: 0, d: 1, e: x, f: y }); }, scale(x, y = x) { mul({ a: x, b: 0, c: 0, d: y, e: 0, f: 0 }); },
      rotate(r) { const c = Math.cos(r), s = Math.sin(r); mul({ a: c, b: s, c: -s, d: c, e: 0, f: 0 }); },
      transform(a, b, c, d, e, f) { mul({ a, b, c, d, e, f }); },
      setTransform(a, b, c, d, e, f) { m = a && typeof a === 'object' ? { a: a.a, b: a.b, c: a.c, d: a.d, e: a.e, f: a.f } : (a === undefined ? I() : { a, b, c, d, e, f }); },
      resetTransform() { m = I(); }, getTransform() { return { ...m }; },
      measureText(txt) { return { width: width(txt), actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width(txt) }; },
      fillText: record, strokeText: record,
      createLinearGradient: () => grad, createRadialGradient: () => grad, createConicGradient: () => grad, createPattern: () => grad,
      getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }), createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
      canvas: { width: 1920, height: 1080 },
    };
    return new Proxy(own, { get: (target, key) => (key in target ? target[key] : key in props ? props[key] : (typeof key === 'string' ? () => undefined : undefined)), set: (target, key, value) => { props[key] = value; return true; } });
  };
  const win = loadEngine(buildEngine(), 'window.Path2D = function Path2D() { return new Proxy({}, { get: () => () => {} }); };', { makeCtx });
  const run = (code) => JSON.parse(vm.runInContext(code, win));
  // d3、d4 的大標題（heroTitle）版面寬度：60～65 傳給 heroTitle 的 maxW
  const HERO_MAX = { d4: { 8: 1060, 9: 820, 10: 900 }, d3: { 8: 1020, 9: 900, 10: run('JSON.stringify(XG10T_TITLE3.maxW)') } };
  const TITLES = {
    'zh-TW': '歡迎來到星見小屋大家一起過聖誕節', en: 'WELCOME TO HOSHIMI HOUSE!!', ja: 'ほしみハウスへようこそみんなでメリクリ',
    es: '¡BIENVENIDOS A LA CASA DE LAS ESTRELLAS!', ko: '별빛 하우스에 오신 것을 환영합니다', 'zh-CN': 'Merry聖誕Xmas星見小屋!!🎄', emoji: '🎄🎁⛄✨🎄🎁⛄✨🎄🎁⛄✨🎄🎁⛄✨',
  };
  const frame = (tier, v, t) => run(`JSON.stringify(__dbgFrame(${t}).filter((b) => b.name === 'title'))`);
  let checked = 0;
  for (const [key, text] of Object.entries(TITLES)) {
    const lang = key === 'emoji' ? 'en' : key;
    for (const [tier, v, n] of [['d1', 8], ['d2', 8], ['d3', 8], ['d4', 8], ['d1', 9], ['d2', 9], ['d3', 9], ['d4', 9], ['d1', 10], ['d2', 10], ['d3', 10], ['d4', 10], ['g10', 5, 10], ['r4', 3, 500], ['sub', 7, 0]]) {
      const dur = run(`setLang('${lang}'); setTitleOverride(${JSON.stringify(text)}); P.n = ${n ?? 1}; setTier('${tier}', ${v}); ${tier[0] === 'd' ? "setDonation({ name: '星見', amountText: 'NT$5,000', message: 'hi' })" : "setName('星見')"}; JSON.stringify(DUR)`);
      const want = run('JSON.stringify(CFG.title)');
      eq(want, Array.from(text).slice(0, 16).join('').trim(), '標題就是自訂的字（最多 16 個）');
      let boxes = [], at = 0;
      for (const f of [0.85, 0.75, 0.9]) { drawn.length = 0; at = dur * f; boxes = frame(tier, v, at); if (boxes.length) break; }
      ok(boxes.length > 0, `${tier}:${v} ${key} 畫面上找不到標題`);
      const theme = tier[0] === 'd' ? v : run(`JSON.stringify(VARS['${tier}'][${v}].gen.theme)`);
      const level = tier[0] === 'd' ? tier : run(`JSON.stringify(VARS['${tier}'][${v}].gen.from)`), hero = !!HERO_MAX[level];
      // 大標題的外框是旋轉後的範圍，鏡頭也會慢慢推近，所以上限取「版面寬」與「預設標題同一格的寬」較大者
      let heroCap = 0;
      if (hero) {
        const saved = run('JSON.stringify(P.titleOverride)');
        run(`P.titleOverride = ''; setTier('${tier}', ${v}); JSON.stringify(1)`);
        const def = frame(tier, v, at)[0];
        run(`P.titleOverride = ${JSON.stringify(saved)}; setTier('${tier}', ${v}); JSON.stringify(1)`);
        heroCap = Math.max(HERO_MAX[level][theme], def ? def.x1 - def.x0 : 0) * 1.01;
      }
      for (const b of boxes) {
        ok(b.x0 >= -1 && b.x1 <= 1921 && b.y0 >= -1 && b.y1 <= 1081, `${tier}:${v} ${key} 標題超出畫面 ${JSON.stringify(b)}`);
        if (hero) ok(b.x1 - b.x0 <= heroCap, `${tier}:${v} ${key} 大標題寬 ${Math.round(b.x1 - b.x0)} 超過版面 ${Math.round(heroCap)}`);
      }
      if (!hero) {
        // 小標題（d1～d3）：畫出來的字要在緞帶／牌子裡
        const band = boxes[0];
        const texts = drawn.filter((d) => d.txt === want && d.alpha >= 0.5);
        ok(texts.length > 0, `${tier}:${v} ${key} 沒畫出標題字`);
        for (const d of texts) ok(d.x0 >= band.x0 - 1 && d.x1 <= band.x1 + 1, `${tier}:${v} ${key} 標題字 ${Math.round(d.x0)}～${Math.round(d.x1)} 超出緞帶 ${Math.round(band.x0)}～${Math.round(band.x1)}`);
      }
      checked += 1;
    }
  }
  eq(checked, Object.keys(TITLES).length * 15);
  // 縮小是等比的：長標題的緞帶不會比放得下時更寬（以 16 個全形字和 64 個字的情況比，寬度一樣＝已經到上限、字被縮小）
  const bandW = (txt) => { run(`setLang('zh-TW'); setTitleOverride(''); P.titleOverride = ${JSON.stringify(txt)}; setTier('d2', 10); setDonation({ name: 'a', amountText: 'NT$1', message: 'hi' }); JSON.stringify(1)`); const b = frame('d2', 10, run('JSON.stringify(DUR)') * 0.85)[0]; return b.x1 - b.x0; };
  const w16 = bandW('歡'.repeat(16)), w64 = bandW('歡'.repeat(64)), w3 = bandW('歡迎!');
  ok(w3 < w16, '短標題的緞帶比較窄');
  ok(Math.abs(w16 - w64) < 1, `長標題到上限後緞帶不再變寬（${w16} vs ${w64}）`);
  run(`setTitleOverride(''); JSON.stringify(1)`);
});

test('自訂標題：面板斗內分頁的聖誕主題列有「自訂標題」欄，placeholder 是該主題斗內的預設標題，六語提示，存法跟延長秒數一樣', () => {
  const vm = require('vm');
  const { buildEngine, loadEngine } = require('../tools/alert-show/build');
  const win = loadEngine(buildEngine());
  const { catalogs } = require('../public/js/i18n');
  const row = (key) => SHOW_LOCALES.map((lang) => catalogs[lang]?.[key]);
  for (const key of ['donation.themeTitle', 'donation.themeTitleHint', 'donation.defaultTitle.8', 'donation.defaultTitle.9', 'donation.defaultTitle.10']) ok(row(key).every((v) => v?.trim()), `缺六語 ${key}`);
  eq(row('donation.themeTitleHint')[0], '留空就用預設標題。這個標題也會用在訂閱、贈訂、揪團的聖誕演出。字型沒有的字會用一般字型顯示。');
  for (const theme of [8, 9, 10]) {
    const engine = JSON.parse(vm.runInContext(`JSON.stringify(${JSON.stringify(SHOW_LOCALES)}.map((l) => L10N[l].donTitle.d4[${theme}]))`, win));
    eq(JSON.stringify(row(`donation.defaultTitle.${theme}`)), JSON.stringify(engine), `主題 ${theme} 的 placeholder 要跟引擎斗內的預設標題一樣`);
  }
  const panel = read('public/js/app-donation-show.js');
  ok(panel.includes("const TITLE_THEMES = ['8', '9', '10'];"));
  ok(/input\.placeholder = label\(`donation\.defaultTitle\.\$\{key\}`, ''\);/.test(panel), 'placeholder 用目前介面語言的預設標題');
  ok(/send\(\{ themeTitles: \{ \[key\]: value \} \}/.test(panel), '在 change 時送出（跟 holdExtraSec 一樣），伺服器清過的值為準');
  ok(!/\b(alert|confirm|prompt)\(/.test(panel) && !/\.style\./.test(panel), '不用原生對話框、不寫 inline style');
  const html = read('public/index.html');
  ok(/<p id="donation-show-title-hint" class="field-hint" data-i18n="donation\.themeTitleHint">/.test(html));
  ok(!/donation-show-title-hint[^>]*style=/.test(html));
  ok(read('public/css/panel.css').includes('.donation-theme-title .input'), '沿用 .input 樣式，排版寫在 panel.css');
});
