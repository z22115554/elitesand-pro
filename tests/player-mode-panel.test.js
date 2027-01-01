'use strict';

// 播放模式（面板）的守衛測試：受保護路由、六語字串、簡中用語、打包清單、NEW 與更新說明。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('不變量 d：新的下載／處理路由都有 requirePin，面板呼叫受保護路由用 PinAuth.fetchWithPin', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../server/routes/api/player-mode.js'), 'utf8');
  for (const match of routes.matchAll(/router\.post\('([^']+)',\s*([^,]+),/g)) {
    assert.equal(match[2].trim(), 'requirePin', `${match[1]} 必須 requirePin`);
  }
  const panel = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
  assert.equal(/[^.\w]fetch\(\s*['"`]\/api\//.test(panel), false, '面板不得用裸 fetch 打 /api');
  assert.ok(panel.includes('PinAuth.fetchWithPin'));
  const index = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  assert.ok(index.includes("'/api/player/audio'"), '播放模式音檔走跟 /audio 一樣的媒體存取規則');
});

test('面板用到的播放模式字串六語都有，簡中不混台灣用語', () => {
  const i18n = require('../public/js/i18n.js');
  const sources = [read('public/js/player-mode.js'), read('public/index.html'), read('public/js/app-youtube-import.js')].join('\n');
  const keys = [...new Set(sources.match(/playerMode\.[A-Za-z.]+[A-Za-z]/g))];
  assert.ok(keys.length > 60);
  for (const locale of i18n.LOCALES) {
    for (const key of keys) assert.ok(i18n.catalogs[locale][key], `${locale} 缺少 ${key}`);
  }
  const taiwanOnly = /目前|載入|储存|儲存|連線|连线|搜寻|贴上|快取|音档|伫列|資料|「|」/;
  const offenders = Object.keys(i18n.catalogs['zh-CN']).filter((key) => key.startsWith('playerMode.') && taiwanOnly.test(i18n.catalogs['zh-CN'][key]));
  assert.deepEqual(offenders, []);
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  assert.deepEqual(Object.keys(i18n.catalogs['zh-TW']).filter((key) => key.startsWith('playerMode.') && i18n.LOCALES.some((l) => emoji.test(i18n.catalogs[l][key]))), []);
});

test('播放模式畫面沒有 inline style、不用原生 alert/confirm/prompt，新檔有列進面板', () => {
  const html = read('public/index.html');
  const start = html.indexOf('id="player-mode-screen"');
  const end = html.indexOf('<!-- /player-mode-screen -->', start);
  assert.ok(start > 0 && end > start);
  assert.equal(/\sstyle="/.test(html.slice(start, end)), false);
  assert.ok(html.includes('<link rel="stylesheet" href="/css/player-mode.css">'));
  assert.ok(html.includes('<script src="/js/player-mode.js"></script>\n  <script src="/js/new-badges.js"></script>'), '在 new-badges.js 之前載入');
  assert.ok(html.indexOf('/js/player-mode.js') > html.indexOf('/js/lyric-extras.js'), '要在歌詞選擇器之後');
  assert.ok(html.indexOf('/js/player-mode.js') > html.indexOf('/js/app-youtube-import.js'), '要在匯入佇列之後');
  assert.ok(html.includes('<script src="/js/player-mode-switch.js"></script>\n  <script src="/js/player-mode-motion.js"></script>\n  <script src="/js/player-mode.js"></script>'), '切換狀態與動態模組在面板之前載入');
  for (const file of ['public/js/player-mode-switch.js', 'public/js/player-mode-motion.js']) {
    assert.equal(/\b(alert|confirm|prompt)\(/.test(read(file).replace(/\/\/.*$/gm, '')), false, file);
  }
  const panel = read('public/js/player-mode.js');
  assert.equal(/\b(alert|confirm|prompt)\(/.test(panel.replace(/\/\/.*$/gm, '')), false);
});

test('NEW 標記與更新說明：player-mode 有登記日期與六語說明', () => {
  assert.match(read('public/js/new-badges.js'), /'player-mode': '2026-12-04'/);
  assert.ok(read('public/index.html').includes('data-new-feature="player-mode"'));
  const data = require('../public/js/whats-new-data.js');
  // 發版後說明會從 UNRELEASED 搬進 RELEASES，兩邊都找
  const item = [...data.UNRELEASED, ...data.RELEASES.flatMap((release) => release.items)].find((entry) => entry.feature === 'player-mode');
  assert.ok(item);
  assert.equal(item.title.length, 6);
  assert.equal(item.desc.length, 6);
});

test('播放模式選模板不觸發「記住每首歌的模板」（那會寫直播清單）', () => {
  const panel = read('public/js/player-mode.js');
  assert.ok(panel.includes("LyricTemplates?.select?.(id, { user: false })"));
  const sent = [...panel.matchAll(/send\(\s*'([^']+)'/g), ...panel.matchAll(/SocketClient\.send\(\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(sent.length > 10);
  assert.deepEqual(sent.filter((event) => !event.startsWith('player:')), [], '播放模式面板只送 player:* 事件，不送直播事件');
});

function sideWidthFixture({ viewport = 1920, saved = null } = {}) {
  const panel = read('public/js/player-mode.js');
  const start = panel.indexOf('  const SIDE_KEY = ');
  const finish = panel.indexOf("  window.addEventListener('lyric-templates:ready'", start);
  assert.ok(start >= 0 && finish > start);
  const screen = { style: { setProperty(key, value) { if (key === '--pm-side-w') widths.push(Number.parseInt(value, 10)); } } };
  const widths = [], writes = [], windowEvents = new Map(), pointerEvents = new Map(), attrs = new Map();
  const rendered = () => widths.at(-1) ?? 400;
  let measurements = 0;
  const window = { innerWidth: viewport, addEventListener: (name, on) => windowEvents.set(name, on) };
  const sheetResize = {
    parentElement: { getBoundingClientRect() {
      measurements++;
      return { right: window.innerWidth - 22, width: rendered() };
    } },
    classList: { add() {}, remove() {} }, setPointerCapture() {},
    addEventListener: (event, handler) => pointerEvents.set(event, handler),
    removeEventListener: (event) => pointerEvents.delete(event),
    setAttribute: (key, value) => attrs.set(key, value),
  };
  vm.runInNewContext(panel.slice(start, finish), { window, screen, els: { sheetResize },
    localStorage: { getItem: () => saved, setItem: (key, value) => writes.push([key, value]) },
  });
  return { widths, writes, rendered, measurements: () => measurements, ariaWidth: () => Number(attrs.get('aria-valuenow')),
    resize(value) { window.innerWidth = value; windowEvents.get('resize')?.(); },
    drag(px) {
      const clientX = window.innerWidth - 22 - px;
      pointerEvents.get('pointerdown')({ button: 0, pointerId: 1, preventDefault() {} });
      pointerEvents.get('pointermove')({ clientX });
      pointerEvents.get('pointerup')({ clientX });
    },
    step(key) { pointerEvents.get('keydown')({ key, preventDefault() {} }); } };
}

test('right lyrics width follows the viewport without replacing a saved wide preference', () => {
  const app = sideWidthFixture({ saved: '720' });
  assert.equal(app.rendered(), 720);
  app.resize(1120);
  assert.equal(app.rendered(), 560, 'a shrunk three-column layout cannot keep the old 720px width');
  assert.equal(app.ariaWidth(), 560);
  const updates = app.widths.length;
  app.resize(1120);
  assert.equal(app.widths.length, updates);
  app.resize(1020); // CSS uses the existing stacked layout below 1100px; the inline preference is not written back.
  app.resize(1920);
  assert.equal(app.rendered(), 720);
  assert.deepEqual(app.writes, []);
  assert.equal(app.measurements(), 0, 'resizing needs no element geometry measurement');
  const reopened = sideWidthFixture({ viewport: 1120, saved: '720' });
  assert.equal(reopened.rendered(), 560);
  reopened.resize(1920);
  assert.equal(reopened.rendered(), 720, 'opening at a small width does not overwrite the preferred width');
  assert.deepEqual(reopened.writes, []);
});

test('right lyrics width retains the default and saves only explicit drags or arrow steps', () => {
  const app = sideWidthFixture();
  app.resize(1120);
  app.resize(1920);
  assert.equal(app.rendered(), 400);
  assert.deepEqual(app.widths, [], 'no preference leaves the CSS default in charge');
  assert.deepEqual(app.writes, []);
  app.drag(630);
  assert.equal(app.rendered(), 630);
  app.resize(1120);
  assert.equal(app.rendered(), 560);
  app.resize(1920);
  assert.equal(app.rendered(), 630);
  app.step('ArrowLeft');
  assert.equal(app.rendered(), 654);
  assert.deepEqual(app.writes.map((entry) => entry[1]), ['630', '654']);
});

test('連點切換（面板）：畫面立刻照最後一下走；中間的回覆與伺服器廣播不會讓畫面來回跳；最後用伺服器的結果收尾', async () => {
  const { createModeSwitch } = require('../public/js/player-mode-switch.js');
  const pending = [];
  let server = 'live';
  const applied = [];
  const sw = createModeSwitch({
    initial: 'live',
    send: (mode) => new Promise((resolve) => pending.push(() => { server = mode; resolve({ ok: true, mode: server }); })),
    apply: (mode, info) => applied.push(`${info.from}>${mode}:${info.cause}`),
  });
  const clicks = ['player', 'live', 'player', 'live', 'player'].map((mode) => sw.request(mode));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(pending.length, 5);
  assert.equal(sw.current(), 'player');
  assert.equal(applied.length, 5, '每一下都立刻換畫面（使用者看到的是自己按的）');
  // 伺服器依序回覆；途中也廣播前幾下的結果
  pending.shift()(); sw.fromServer('player');
  pending.shift()(); sw.fromServer('live');
  await Promise.resolve(); await Promise.resolve();
  assert.equal(sw.current(), 'player', '中途的廣播不理');
  while (pending.length) pending.shift()();
  await Promise.all(clicks);
  assert.equal(sw.current(), 'player');
  assert.equal(sw.pending(), false);
  assert.equal(applied.length, 5, '收尾跟畫面一致，不多跳一次');

  // 最後一下失敗：退回伺服器的模式
  const failing = createModeSwitch({ initial: 'live', send: async (mode) => (mode === 'live' ? { ok: false, code: 'X' } : { ok: true, mode }), apply: () => {} });
  await failing.request('player');
  await failing.request('live');
  assert.equal(failing.current(), 'player');

  // 開 App 時伺服器第一次說的模式：cause=initial（不播轉場）
  const causes = [];
  const boot = createModeSwitch({ initial: 'live', send: async () => ({ ok: true }), apply: (m, info) => causes.push(info.cause) });
  boot.fromServer('player');
  boot.fromServer('live');
  assert.deepEqual(causes, ['initial', 'server']);
});

test('背景顏色：同一首永遠同一組；不論原本多暗多豔，調過的顏色都在晨／夜各自的亮度範圍（字的對比不受影響）', () => {
  const motion = require('../public/js/player-mode-motion.js');
  assert.deepEqual(motion.huesFromId('yt:aaaaaaaaaaa'), motion.huesFromId('yt:aaaaaaaaaaa'));
  assert.notDeepEqual(motion.huesFromId('yt:aaaaaaaaaaa'), motion.huesFromId('yt:bbbbbbbbbbb'));
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  // 背景色是以 60%（晨）／34%（夜）疊在底色上（player-mode.css 的 --pm-wash），這裡照實際疊出來的顏色算
  const over = (bg, fg, alpha) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(bg.slice(i, i + 2), 16) * (1 - alpha) + parseInt(fg.slice(i, i + 2), 16) * alpha).toString(16).padStart(2, '0')).join('');
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const extremes = [[0, 0, 0], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 0, 255], [20, 10, 40]];
  for (const [r, g, b] of extremes) {
    const base = motion.rgbToHsl(r, g, b);
    const day = over('#f2f6f3', motion.pastel(base, 'day'), 0.6);
    const night = over('#0e1a19', motion.pastel(base, 'night'), 0.34);
    assert.ok(ratio('#56665f', day) >= 4.5, `晨的淡灰字在 ${day} 上要看得清楚`);
    assert.ok(ratio('#93a7a1', night) >= 4.5, `夜的淡灰字在 ${night} 上要看得清楚`);
  }
});

test('播放模式的樣式全部限定在播放模式底下：直播畫面一個像素都不受影響', () => {
  const css = read('public/css/player-mode.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const allowed = /^(\.pm-|#pm-|#player-mode-screen|:root|body\[data-pm-phase|body\.pm-|html\.electron-shell \.pm-|from|to|\d+%)/;
  const selectors = [];
  const strip = (text) => text.replace(/@(media|supports)[^{]+\{/g, '');
  for (const match of strip(css).matchAll(/([^{}]+)\{/g)) {
    const head = match[1].trim();
    if (!head || head.startsWith('@')) continue;
    for (const sel of head.split(',')) selectors.push(sel.trim());
  }
  assert.ok(selectors.length > 100);
  const offenders = selectors.filter((sel) => sel && !allowed.test(sel));
  assert.deepEqual(offenders, []);
  // :root 只放 --pm-* 變數
  for (const block of css.matchAll(/:root[^{]*\{([^}]*)\}/g)) {
    for (const decl of block[1].split(';').map((d) => d.trim()).filter(Boolean)) assert.match(decl, /^--pm-/);
  }
  // 直播時（沒有 data-pm-phase）切換鈕只多一個透明的滑塊
  assert.match(css, /\.pm-mode-thumb \{[^}]*opacity: 0;/);
});

test('Phase 2：播放模式頂部的小選單到得了介面語言與說明（直播的頂部列在播放模式看不到）', () => {
  const html = read('public/index.html');
  const start = html.indexOf('id="player-mode-screen"');
  const screen = html.slice(start, html.indexOf('<!-- /player-mode-screen'));
  assert.ok(screen.includes('id="pm-top-menu-btn"') && screen.includes('aria-haspopup="menu"'));
  assert.ok(screen.includes('id="pm-top-menu-help"'));
  const panel = read('public/js/player-mode.js');
  assert.ok(panel.includes("window.I18n?.setLocale?.(value)"), '語言用同一個 I18n.setLocale');
  assert.ok(panel.includes("new Event('onboarding:open-full-guide')"), '說明用 nav.js 已經在聽的事件打開同一個視窗');
  assert.ok(read('public/js/nav.js').includes("document.addEventListener('onboarding:open-full-guide', openHelp)"));
  // 六種語言都列得出來（名稱用各自的語言寫，不翻譯）
  for (const name of ['繁體中文', 'English', '日本語', '한국어', '简体中文']) assert.ok(panel.includes(`'${name}'`));
});

test('Phase 2：觀眾點歌、登入的面板字串；播放模式頁裡不放 NEW', () => {
  const html = read('public/index.html');
  // 12/5 擁有者：播放模式整頁都是新的，頁裡不再個別標 NEW；只留「直播｜播放」切換鈕上那個當入口
  const screen = html.slice(html.indexOf('id="player-mode-screen"'));
  assert.ok(screen.length > 0 && !screen.slice(0, screen.indexOf('</section>')).includes('data-new-feature'), '播放模式頁裡不放 NEW');
  assert.ok(html.includes('data-new-feature="player-mode"'));
  const badges = read('public/js/new-badges.js');
  assert.ok(!badges.includes("'player-requests'") && !badges.includes("'player-account'"));
  // 加入歌單連結：關閉鈕＋Esc
  assert.ok(html.includes('id="pm-add-link-close"'));
  assert.match(read('public/js/player-mode.js'), /event\.key !== 'Escape'[\s\S]{0,120}closeAddLink\(\)/);
  // 登入結果的每個代碼都有翻好的說明
  const panel = read('public/js/player-mode.js');
  for (const code of ['browser-missing', 'browser-failed-to-start', 'timed-out', 'cancelled', 'protocol-error', 'session-expired', 'storage-locked', 'internal-error']) {
    assert.ok(panel.includes(`'${code}'`), `登入結果 ${code} 要有說明`);
  }
  assert.ok(panel.includes("'playerMode.account.list.unexpected'"), '帳號歌單讀不到時說「貼上的連結照常可以用」');
});

// 12/5：右側歌詞輸出跟直播的歌詞預覽、OBS 一樣套用簡轉繁（AppShared.lyricS2T，日文歌不轉），只轉顯示不動原文
test('播放模式右側歌詞輸出套用簡轉繁', () => {
  const js = read('public/js/player-mode.js');
  assert.match(js, /AppShared\?\.lyricS2T/);
  assert.match(js, /li\.append\(el\('span', '', showLine\(line, lines\)\)\)/);
  assert.match(js, /text: showWord\(word\.text, line, lines\)/);
  assert.match(js, /\|\$\{s2tTag\(\)\}`/);
});

test('播放模式右側歌詞：目前這句放不下就換行（不截成「…」），句高不一樣時照實際位置置中', () => {
  const css = read('public/css/player-mode.css');
  const cur = css.match(/\.pm-lines-list li\.is-cur > span \{([^}]*)\}/);
  assert.ok(cur, '找不到目前這句的樣式');
  assert.match(cur[1], /white-space:\s*normal/);
  assert.match(cur[1], /text-overflow:\s*clip/);
  assert.match(css, /\.pm-lines-list li \{[^}]*min-height:\s*(?:var\(--pm-ly-row,\s*)?\d+px/, '句子高度不能寫死，換行時才不會疊在一起');
  const js = read('public/js/player-mode.js');
  assert.match(js, /function fitCurrentLine\(span\)/);
  assert.match(js, /function centerLine\(index\)/);
  assert.doesNotMatch(js, /--pm-lines-y', `\$\{LINE_H - /, '不能再用固定句高算捲動位置');
});

test('播放模式像播放器：底部播放列、右欄正在播放＋大字歌詞、可收合的歌詞輸出設定、全螢幕正在播放', () => {
  const html = read('public/index.html');
  for (const id of ['pm-bar-art', 'pm-bar-title', 'pm-bar-artist', 'pm-full', 'pm-full-art', 'pm-full-lyrics', 'pm-full-open', 'pm-full-toggle', 'pm-full-close', 'pm-out', 'pm-out-sub', 'pm-sheet-resize']) {
    assert.match(html, new RegExp('id="' + id + '"'), '少了 #' + id);
  }
  assert.match(html, /<footer class="pm-bar/);
  assert.match(html, /<details id="pm-out"/);
  assert.match(html, /<section id="pm-full" class="pm-full"[^>]*\shidden>/);
  const bar = html.slice(html.indexOf('<footer class="pm-bar'), html.indexOf('</footer>', html.indexOf('<footer class="pm-bar')));
  assert.match(bar, /pm-ctl/, '播放鍵要在底部播放列');
  assert.match(bar, /pm-prog/, '進度條要在底部播放列');
  const out = html.slice(html.indexOf('<details id="pm-out"'), html.indexOf('</details>', html.indexOf('<details id="pm-out"')));
  assert.match(out, /pm-tiles/, '樣式選擇收在歌詞輸出設定裡');
  const js = read('public/js/player-mode.js');
  assert.match(js, /function setFull\(on\)/);
  assert.match(js, /elitesand-pm-output-open/);
  assert.match(js, /elitesand-pm-side-width/);
  assert.match(js, /'player:queue:remove'/);
  const css = read('public/css/player-mode.css');
  assert.match(css, /\.pm-screen\.is-full \.pm-body\s*\{[^}]*visibility:\s*hidden/);
  const handlers = fs.readFileSync(path.join(__dirname, '../server/routes/handlers/player-mode.js'), 'utf8');
  assert.match(handlers, /on\('player:queue:remove'/);
  const i18n = require('../public/js/i18n.js');
  const keys = ['playerMode.now.label', 'playerMode.bar.label', 'playerMode.full.open', 'playerMode.full.close', 'playerMode.output.title', 'playerMode.sheet.resize', 'playerMode.action.removeFromQueue', 'playerMode.toast.removeCurrent'];
  for (const locale of i18n.LOCALES) for (const key of keys) assert.ok(i18n.catalogs[locale][key], locale + ' 缺少 ' + key);
});

test('重連後，上一條連線逾時不阻擋另一面板切換模式', async () => {
  const { createModeSwitch } = require('../public/js/player-mode-switch.js');
  const held = [];
  const applied = [];
  const errors = [];
  const sw = createModeSwitch({
    initial: 'live',
    send: (mode) => new Promise((resolve) => held.push({ mode, resolve })),
    apply: (mode, info) => applied.push([mode, info.cause]),
    onError: (result) => errors.push(result.code),
  });

  const beforeDisconnect = sw.request('player');
  await Promise.resolve();
  const afterReconnect = sw.request('live');
  await Promise.resolve();
  held[1].resolve({ ok: true, mode: 'live' });
  await afterReconnect;
  const pendingAfterAck = sw.pending();

  // 另一面板進入播放模式；舊連線的 ack 此時仍在等逾時。
  sw.fromServer('player');
  held[0].resolve({ ok: false, code: 'TIMEOUT' });
  await beforeDisconnect;

  assert.equal(sw.current(), 'player');
  assert.equal(sw.serverMode(), 'player');
  assert.equal(pendingAfterAck, false);
  assert.deepEqual(applied, [['player', 'user'], ['live', 'user'], ['player', 'server']]);
  assert.deepEqual(errors, []);
});

test('過時成功回覆不覆蓋現行模式；當前請求仍可正確回退', async () => {
  const { createModeSwitch } = require('../public/js/player-mode-switch.js');
  const held = [];
  const errors = [];
  const sw = createModeSwitch({
    initial: 'live',
    send: (mode) => new Promise((resolve) => held.push({ mode, resolve })),
    apply() {},
    onError: (result) => errors.push(result.code),
  });
  const older = sw.request('player');
  const latest = sw.request('live');
  await Promise.resolve();
  held[1].resolve({ ok: true, mode: 'live' });
  await latest;
  held[0].resolve({ ok: true, mode: 'player' });
  await older;

  const retry = sw.request('player');
  await Promise.resolve();
  held[2].resolve({ ok: false, code: 'TIMEOUT' });
  await retry;
  assert.equal(sw.current(), 'live');
  assert.equal(sw.serverMode(), 'live');
  assert.equal(sw.pending(), false);
  assert.deepEqual(errors, ['TIMEOUT']);
});

function blacklistRefreshFixture() {
  const source = read('public/js/player-mode.js');
  const start = source.indexOf('  async function addToBlacklist(');
  const end = source.indexOf('  function renderNowState(', start);
  assert.ok(start >= 0 && end > start);
  const items = Array.from({ length: 260 }, (_, n) => ({ key: 'yt:' + n, title: 'Song ' + n, status: 'ready' }));
  const calls = [], pending = [], notices = [];
  let renders = 0;
  const context = {
    view: { kind: 'playlist', id: 'A' }, viewItems: items,
    known: new Map([[items[259].key, { ...items[259], lyricLevel: 'word' }]]),
    renderAll() { renders++; },
    send(event, data) {
      calls.push({ event, data });
      if (event === 'player:blacklist:add') return Promise.resolve({ ok: true });
      return new Promise(resolve => pending.push(() => resolve({
        ok: true, items: data.items.slice(0, 200).map(row => ({ ...row, status: 'blocked', reason: 'test-rule' })),
      })));
    },
    toast: (...args) => notices.push(args),
    t: (key) => key,
  };
  vm.runInNewContext(source.slice(start, end), context);
  return { context, items, calls, pending, notices, renders: () => renders };
}

test('blacklisting a row in a long playlist refreshes only its status, preserving all rows and their order', async () => {
  const f = blacklistRefreshFixture();
  const task = f.context.addToBlacklist(f.items[259]);
  await new Promise(setImmediate);
  f.pending[0]();
  await task;
  assert.equal(f.context.viewItems.length, 260);
  assert.equal(f.calls[1].data.items.length, 1);
  assert.equal(f.context.viewItems[0], f.items[0]);
  assert.equal(f.context.viewItems[259].key, f.items[259].key);
  assert.equal(f.context.viewItems[259].status, 'blocked');
  assert.equal(f.context.known.get(f.items[259].key).reason, 'test-rule');
  assert.equal(f.context.known.get(f.items[259].key).lyricLevel, 'word');
});

test('an earlier blacklist status response cannot replace a newly opened list', async () => {
  const f = blacklistRefreshFixture();
  const task = f.context.addToBlacklist(f.items[259]);
  await new Promise(setImmediate);
  const newList = [{ key: 'lib:new', title: 'New library selection' }];
  f.context.view = { kind: 'library' };
  f.context.viewItems = newList;
  f.pending[0]();
  await task;
  assert.equal(f.context.viewItems, newList);
  assert.equal(f.renders(), 0);
  assert.equal(f.notices[0][0], 'playerMode.toast.blacklisted');
});

test('two completed blacklist actions update their own rows without overwriting one another', async () => {
  const f = blacklistRefreshFixture();
  const a = f.context.addToBlacklist(f.items[5]);
  const b = f.context.addToBlacklist(f.items[259]);
  await new Promise(setImmediate);
  f.pending[1]();
  f.pending[0]();
  await Promise.all([a, b]);
  assert.equal(f.context.viewItems[5].status, 'blocked');
  assert.equal(f.context.viewItems[259].status, 'blocked');
  assert.equal(f.context.viewItems[7], f.items[7]);
});

test('播放模式觀眾點歌 UI：未連 Twitch 可直接跳往設定頁、已連可開點歌規則、待決定列有「不再播放」並走 player:request:block', () => {
  const html = read('public/index.html');
  const reqStart = html.indexOf('id="pm-requests"');
  const reqEnd = html.indexOf('</section>', reqStart);
  assert.ok(reqStart > 0 && reqEnd > reqStart);
  const reqHtml = html.slice(reqStart, reqEnd);
  assert.ok(reqHtml.includes('id="pm-req-open-twitch"'), '未連 Twitch 區塊應有跳轉按鈕');
  assert.ok(reqHtml.includes('id="pm-req-settings"'), '已連 Twitch 標頭應有點歌規則按鈕');

  const js = read('public/js/player-mode.js');
  assert.ok(js.includes("document.querySelector('.nav-item[data-nav=\"twitch\"]')?.click()"), '跳轉按鈕應導向 Twitch 分頁');
  assert.ok(js.includes("switcher.request('live')"), '跳轉按鈕應切回直播模式');
  assert.ok(js.includes("els.reqOpenTwitch?.addEventListener('click', openTwitchSettings)"));
  assert.ok(js.includes("els.reqSettings?.addEventListener('click', openTwitchSettings)"));
  assert.ok(js.includes("'playerMode.requests.action.block'"), '待決定列應有「不再播放」按鈕');
  assert.ok(js.includes("send('player:request:block'"), '「不再播放」應送 player:request:block');

  const handlers = read('server/routes/handlers/player-mode.js');
  assert.match(handlers, /on\('player:request:block'/);
});

test('player now keeps timed lyrics only for the active view, not the row status cache', () => {
  const script = read('public/js/player-mode.js');
  const start = script.indexOf("  SocketClient.on('player:now',");
  const end = script.indexOf("  SocketClient.on('player:mode',", start);
  assert.ok(start >= 0 && end > start);
  const events = new Map();
  const context = {
    now: null,
    view: {},
    known: new Map([['yt:first', { key: 'yt:first', reason: 'previous-label', lyricsPending: true }]]),
    SocketClient: { on: (event, fn) => events.set(event, fn) },
    renderNow() {},
    renderOutput() {},
    renderPreview() {},
    reconcile() {},
  };
  vm.runInNewContext(script.slice(start, end), context);
  const receive = events.get('player:now');
  const firstLyrics = [{ time: 100, text: '春天', words: [{ start: 0, duration: 200, text: '春' }] }];
  receive({ key: 'yt:first', title: 'First', status: 'ready', lyricLevel: 'word', lyricsPending: false, parsedLyrics: firstLyrics });
  assert.equal(context.now.parsedLyrics, firstLyrics, 'current lyrics stay available to the viewer and editing tools');
  const status = context.known.get('yt:first');
  assert.equal(status.status, 'ready');
  assert.equal(status.lyricLevel, 'word');
  assert.equal(status.lyricsPending, false);
  assert.equal(status.reason, 'previous-label', 'unmentioned row metadata keeps the normal merge behavior');
  const nextLyrics = [{ time: 200, text: '第二首' }];
  receive({ key: 'yt:next', status: 'ready', lyricLevel: 'line', parsedLyrics: nextLyrics });
  assert.equal(context.now.parsedLyrics, nextLyrics);
  assert.equal(context.known.get('yt:first'), status, 'replaced list can keep its existing status');
  assert.equal(Object.hasOwn(status, 'parsedLyrics'), false, 'retired word timings are not pinned by the row cache');
  receive(null);
  assert.equal(context.now, null);
  assert.equal(Object.hasOwn(context.known.get('yt:next'), 'parsedLyrics'), false);
});

function refreshDurabilityFixture({ fault = '', deferred = false, translate = key => key } = {}) {
  const configDir = '/synthetic-data';
  const stateFile = configDir + '/player-mode.json';
  const playlistId = 'test-list';
  const url = 'https://example.invalid/playlist';
  const initial = JSON.stringify({
    schemaVersion: 1, mode: 'player', autoplay: false,
    playlists: [{ id: playlistId, url, playlistId: 'fixture-list', title: 'Original', updatedAt: 100,
      entries: [{ videoId: 'oldSong01', title: 'Original song' }] }],
  });
  const disk = new Map([[stateFile, initial], [stateFile + '.last-good', initial]]);
  const timers = new Map();
  const pending = [];
  const toasts = [];
  const opens = [];
  const emissions = [];
  const writes = [];
  let response = { title: 'Refresh', entries: [{ id: 'newSong01', title: 'New song' }] };
  let nonce = 0;
  const faultError = code => Object.assign(new Error(code), { code });
  const posix = {
    join: (...parts) => parts.join('/'),
    basename: file => file.split('/').at(-1),
    dirname: file => file.slice(0, file.lastIndexOf('/')),
  };
  const noOp = () => {};
  const vfs = {
    mkdirSync: noOp, openSync: file => file, fsyncSync: noOp, closeSync: noOp,
    existsSync: file => disk.has(file),
    statSync(file, options) {
      if (disk.has(file)) return { size: disk.get(file).length };
      if (options?.throwIfNoEntry === false) return undefined;
      throw faultError('ENOENT');
    },
    readFileSync(file) {
      if (!disk.has(file)) throw faultError('ENOENT');
      return disk.get(file);
    },
    writeFileSync(file, raw) {
      writes.push(file);
      if (fault === 'ENOSPC' && file.startsWith(stateFile + '.tmp-')) throw faultError(fault);
      disk.set(file, raw);
    },
    renameSync(from, to) {
      if (fault === 'EIO' && from.startsWith(stateFile + '.tmp-') && to === stateFile) throw faultError(fault);
      if (!disk.has(from)) throw faultError('ENOENT');
      disk.set(to, disk.get(from));
      disk.delete(from);
    },
    unlinkSync(file) {
      if (!disk.delete(file)) throw faultError('ENOENT');
    },
  };
  const logger = { info: noOp, warn: noOp, error: noOp };
  const deps = {
    fs: vfs, path: posix, crypto: { randomUUID: () => ++nonce },
    './lrc-parser': {}, './player-mode-blacklist': { findNeverPlayMatch: () => null },
    'node:util': require('node:util'),
    './player-mode-sources': { accountStatus: () => ({ available: false }), anonymousFirst: run => run([]) },
    '../utils/logger': { createLogger: () => logger }, '../utils/socket-broadcast': { CONTROL_ROOM: 'control' },
    '../utils/track-schema': {}, '../utils/youtube-url': {
      parseYouTubeUrl: value => value === url ? { url, playlistId: 'fixture-list' } : null,
    },
    '../utils/japanese-song': {},
    './player-mode-cache': { createPlayerCache: () => ({ load: noOp, usage: () => ({}), has: () => false, get: () => undefined }), lyricLevelOf: () => 'none' },
  };
  function compile(file) {
    const module = { exports: {} };
    vm.runInNewContext(read(file), {
      module, process: { pid: 1 },
      require(name) { if (!Object.hasOwn(deps, name)) throw new Error('Unexpected dependency ' + name); return deps[name]; },
      setTimeout(fn, delay) { const handle = {}; timers.set(handle, { fn, delay }); return handle; },
      clearTimeout(handle) { timers.delete(handle); },
    });
    return module.exports;
  }
  deps['./atomic-store-file'] = compile('server/services/atomic-store-file.js');
  deps['./json-store'] = compile('server/services/json-store.js');
  deps['./player-mode-queue'] = compile('server/services/player-mode-queue.js');
  const { createPlayerMode } = compile('server/services/player-mode.js');
  const make = () => createPlayerMode({
    io: { to: () => ({ emit: name => emissions.push(name) }) }, ctx: { playState: {} },
    dataDir: configDir, downloadsDir: '/unused', libraryStore: { getLibrary: () => [] }, now: () => 200,
    getAudioProcessor: () => ({ getPlaylistDetails() {
      if (deferred) return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      if (response instanceof Error) return Promise.reject(response);
      return Promise.resolve(response);
    } }),
  });
  const player = make();
  const api = read('server/routes/api/player-mode.js');
  const start = api.indexOf("router.post('/player/playlists/:id/refresh'");
  const end = api.indexOf("router.post('/player/library-add'", start);
  let handler;
  vm.runInNewContext(api.slice(start, end), {
    router: { post: (_route, _middleware, fn) => { handler = fn; } },
    requirePin: noOp, service: () => player, log: logger,
  });
  const replies = [];
  const view = { kind: 'playlist', id: playlistId };
  const src = read('public/js/player-mode.js');
  const refresh = vm.runInNewContext(src.slice(src.indexOf('  async function refreshPlaylist('),
    src.indexOf('  async function removePlaylist(')) + '\nrefreshPlaylist;', {
    PinAuth: { async fetchWithPin() {
      const reply = { status: 200, body: null };
      await handler({ params: { id: playlistId } }, {
        status(value) { reply.status = value; return this; }, json(value) { reply.body = value; },
      });
      replies.push(JSON.parse(JSON.stringify(reply)));
      return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
    } },
    t: translate, toast: (text, kind) => toasts.push([text, kind]), openPlaylist: id => opens.push(id), view,
  });
  return {
    player, refresh: () => refresh({ id: playlistId }), pending, replies, toasts, opens, view, emissions, writes, timers,
    stored: () => JSON.parse(disk.get(stateFile)),
    lastGood: () => JSON.parse(disk.get(stateFile + '.last-good')),
    current: () => player.getPlaylist(playlistId)?.title,
    reopened: () => make().getPlaylist(playlistId)?.title,
    resetFault() { fault = ''; },
    respondWith(value) { response = value; },
    flush() { for (const [token, { fn }] of [...timers]) { timers.delete(token); fn(); } },
  };
}

test('saved-playlist reload reports an uncommitted storage update without consuming an unrelated pending save', async () => {
  const f = refreshDurabilityFixture({ fault: 'ENOSPC' });
  f.player.setRepeat('one');
  const token = [...f.timers.keys()][0];
  const sent = f.emissions.length;
  await f.refresh();
  assert.deepEqual(f.replies.at(-1), { status: 500, body: { success: false, code: 'PLAYLIST_REFRESH_SAVE_FAILED' } });
  assert.deepEqual(f.toasts, [['playerMode.playlist.refreshSaveFailed', 'error']]);
  assert.deepEqual(f.opens, []);
  assert.equal(f.emissions.length, sent);
  assert.equal(f.current(), 'Original');
  assert.equal(f.stored().playlists[0].title, 'Original');
  assert.equal(f.lastGood().playlists[0].title, 'Original');
  assert.equal(f.timers.has(token), true);
  f.resetFault();
  f.flush();
  assert.equal(f.stored().queue.repeat, 'one');
  assert.equal(f.reopened(), 'Original');
  await f.refresh();
  assert.equal(f.replies.at(-1).status, 200);
  assert.equal(f.current(), 'Refresh');
  assert.equal(f.reopened(), 'Refresh');
  assert.equal(f.lastGood().playlists[0].title, 'Original');
  assert.deepEqual(f.opens, ['test-list']);

  f.player.setRepeat('all');
  const covered = [...f.timers.keys()][0];
  f.respondWith({ title: 'Second refresh', entries: [{ id: 'newSong02', title: 'Newer song' }] });
  await f.refresh();
  assert.equal(f.timers.has(covered), false, 'a durable refresh already included the pending queue change');
  assert.equal(f.stored().queue.repeat, 'all');
  assert.equal(f.reopened(), 'Second refresh');
});

test('saved-playlist reload keeps the prior backup recoverable after an interrupted atomic rotation', async () => {
  const f = refreshDurabilityFixture({ fault: 'EIO' });
  await f.refresh();
  assert.equal(f.replies.at(-1).status, 500);
  assert.equal(f.current(), 'Original');
  assert.equal(f.lastGood().playlists[0].title, 'Original');
  assert.equal(f.reopened(), 'Original');
});

test('a newer saved-playlist reload supersedes an older one, even when the newer read cannot be saved', async () => {
  for (const fault of ['', 'ENOSPC']) {
    const f = refreshDurabilityFixture({ fault, deferred: true });
    const older = f.refresh();
    const newer = f.refresh();
    f.pending[1].resolve({ title: 'Newer', entries: [{ id: 'newSong01', title: 'Newer song' }] });
    await newer;
    const before = f.writes.length;
    f.resetFault();
    f.pending[0].resolve({ title: 'Older', entries: [{ id: 'oldSong02', title: 'Older song' }] });
    await older;
    assert.equal(f.replies.at(-1).body.code, 'PLAYLIST_REFRESH_SUPERSEDED');
    assert.equal(f.writes.length, before);
    assert.equal(f.current(), fault ? 'Original' : 'Newer');
    assert.equal(f.reopened(), fault ? 'Original' : 'Newer');
    assert.equal(f.toasts.length, 1);
  }
});

test('empty or failed reads and a removed playlist leave the saved-playlist reload contract unchanged', async () => {
  const f = refreshDurabilityFixture();
  f.respondWith({ entries: [] });
  await f.refresh();
  assert.equal(f.replies.at(-1).body.code, 'EMPTY_PLAYLIST');
  f.respondWith(new Error('fixture provider failure'));
  await f.refresh();
  assert.equal(f.replies.at(-1).body.code, 'PLAYLIST_READ_FAILED');
  assert.equal(f.writes.length, 0);
  assert.equal(f.current(), 'Original');

  const g = refreshDurabilityFixture({ deferred: true });
  const pending = g.refresh();
  assert.equal(g.player.removePlaylist('test-list').ok, true);
  g.pending[0].resolve({ title: 'Removed list', entries: [{ id: 'newSong01', title: 'New song' }] });
  await pending;
  assert.equal(g.replies.at(-1).body.code, 'PLAYLIST_REFRESH_SUPERSEDED');
  assert.equal(g.current(), undefined);
  assert.equal(g.reopened(), undefined);
  assert.deepEqual(g.toasts, []);
});

test('saved-playlist reload storage failure uses the five localized non-success messages', async () => {
  const { catalogs } = require('../public/js/i18n.js');
  const semantics = {
    'zh-TW': /無法儲存.*保留原清單.*重新讀取/,
    en: /Could not save.*previous list was kept.*Reload/i,
    ja: /保存できなかった.*元のリスト.*再読み込み/,
    ko: /저장하지 못해.*이전 목록.*다시 불러오기/,
    'zh-CN': /无法保存.*保留原列表.*重新读取/,
  };
  for (const [locale, meaning] of Object.entries(semantics)) {
    const dictionary = catalogs[locale];
    const f = refreshDurabilityFixture({ fault: 'ENOSPC', translate: key => dictionary[key] || key });
    f.view.id = 'another-open-playlist';
    await f.refresh();
    assert.match(f.toasts[0]?.[0] || '', meaning, locale);
    assert.equal(f.toasts[0]?.[1], 'error');
    assert.deepEqual(f.opens, []);
  }
});
