'use strict';

// 排版模式（畫面頁預覽直接拖歌詞）：純計算的單元測試＋「OBS 來源不受影響」的原始碼／沙箱斷言。

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const L = require('../public/js/preview-layout');
const defaults = require('../public/js/lyric-template-defaults');
const I18n = require('../public/js/i18n');
const WhatsNew = require('../public/js/whats-new-data');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const FRAME = { width: 1920, height: 1080 };
// 一個 400×100、中心在 (700, 900) 的歌詞方框，位移從 0 開始。
const BOX = { left: 500, top: 850, width: 400, height: 100 };

test('位移上限跟歌詞設定一致，拖動不會超出伺服器會夾回去的範圍', () => {
  assert.equal(L.MAX_OFFSET, defaults.MAX_OFFSET);
});

test('縮放換算：預覽縮小時，螢幕像素換成較多的輸出像素；比例異常時退回 1:1', () => {
  assert.equal(L.screenToOutput(50, 0.25), 200);
  assert.equal(L.outputToScreen(200, 0.25), 50);
  assert.equal(L.screenToOutput(50, 0), 50);
  assert.equal(L.screenToOutput(50, NaN), 50);
  assert.equal(L.snapThreshold(0.5), 16);
  assert.ok(L.snapThreshold(1000) >= 1, '吸附距離至少 1 個輸出像素');
});

test('吸附：中心靠近畫面中線時對齊並回傳參考線；超出距離不吸', () => {
  // 中心 x = 700 + dx；要拖到 958 → 吸到 960
  const near = L.resolveDrag({ start: { x: 0, y: 0 }, box: BOX, delta: { x: 258, y: -363 }, frame: FRAME, threshold: 8 });
  assert.equal(near.x, 260);
  assert.equal(near.y, -360); // 中心 y = 900 - 363 = 537 → 540
  assert.deepEqual(near.guides.map((g) => `${g.axis}:${g.kind}:${g.at}`).sort(), ['x:center:960', 'y:center:540']);

  const far = L.resolveDrag({ start: { x: 0, y: 0 }, box: BOX, delta: { x: 240, y: 0 }, frame: FRAME, threshold: 8 });
  assert.equal(far.x, 240);
  assert.equal(far.guides.length, 0);
});

test('吸附：三分線也會吸，中線與三分線一樣近時優先中線', () => {
  const third = L.resolveDrag({ start: { x: 0, y: 0 }, box: BOX, delta: { x: -63, y: 0 }, frame: FRAME, threshold: 8 });
  assert.equal(third.x, -60); // 中心 640 = 1920 / 3
  assert.deepEqual(third.guides, [{ axis: 'x', at: 640, kind: 'third' }]);
  const lines = L.guideLines(FRAME);
  assert.equal(lines.x[0].kind, 'center');
  assert.deepEqual(lines.y.map((l) => l.at), [540, 360, 720]);
});

test('按住 Alt（snap:false）時完全不吸附', () => {
  const r = L.resolveDrag({ start: { x: 0, y: 0 }, box: BOX, delta: { x: 258, y: 0 }, frame: FRAME, threshold: 8, snap: false });
  assert.equal(r.x, 258);
  assert.equal(r.guides.length, 0);
});

test('安全邊界：區塊不能被拖到完全看不見，至少留 80px（或整個小區塊）在畫面內', () => {
  const right = L.resolveDrag({ start: { x: 0, y: 0 }, box: BOX, delta: { x: 5000, y: 0 }, frame: FRAME, snap: false });
  // 左緣最多到 1920 - 80 = 1840 → 位移 1340，但又受 ±1080 限制
  assert.equal(right.x, 1080);
  const left = L.keepVisible({ x: -2000, y: 0 }, { start: { x: 0, y: 0 }, box: BOX, frame: FRAME });
  assert.equal(left.x, -820); // 右緣 = 900 - 820 = 80
  const down = L.keepVisible({ x: 0, y: 900 }, { start: { x: 0, y: 0 }, box: BOX, frame: FRAME });
  assert.equal(down.y, 150); // 留 80px 在畫面內 → 上緣最低到 1000 → 位移 150
  const tiny = L.keepVisible({ x: 0, y: -2000 }, { start: { x: 0, y: 0 }, box: { left: 900, top: 500, width: 40, height: 30 }, frame: FRAME });
  assert.equal(tiny.y, -500); // 小於 80 的區塊整個留在畫面內：下緣 = 530 - 500 = 30
  // 從非 0 的位移開始拖，計算以「開始時的方框」為基準
  const moved = L.keepVisible({ x: 2000, y: 0 }, { start: { x: 300, y: 0 }, box: { ...BOX, left: 800 }, frame: FRAME });
  assert.equal(moved.x, 1080);
  const movedLeft = L.keepVisible({ x: -2000, y: 0 }, { start: { x: 300, y: 0 }, box: { ...BOX, left: 800 }, frame: FRAME });
  assert.equal(movedLeft.x, -820);
});

test('被安全邊界推回來的那一軸，不顯示已經不準的參考線；量不到方框時只夾 ±1080', () => {
  const r = L.resolveDrag({ start: { x: 0, y: 0 }, box: { left: 1880, top: 490, width: 2000, height: 100 }, delta: { x: 0, y: 0 }, frame: FRAME, threshold: 8 });
  assert.ok(!r.guides.some((g) => g.axis === 'x' && r.x !== 0));
  const noBox = L.resolveDrag({ start: { x: 0, y: 0 }, box: null, delta: { x: 5000, y: -5000 }, frame: FRAME });
  assert.deepEqual([noBox.x, noBox.y, noBox.guides.length], [1080, -1080, 0]);
  const rounded = L.resolveDrag({ start: { x: 0, y: 0 }, box: null, delta: { x: 10.6, y: -3.4 }, frame: FRAME });
  assert.deepEqual([rounded.x, rounded.y], [11, -3]);
});

test('方向鍵微調：1px、Shift 10px，非方向鍵回傳 null，且不超過 ±1080', () => {
  assert.deepEqual(L.nudge({ x: 0, y: 0 }, 'ArrowRight', false), { x: 1, y: 0 });
  assert.deepEqual(L.nudge({ x: 0, y: 0 }, 'ArrowUp', true), { x: 0, y: -10 });
  assert.deepEqual(L.nudge({ x: 1075, y: 0 }, 'ArrowRight', true), { x: 1080, y: 0 });
  assert.equal(L.nudge({ x: 0, y: 0 }, 'Enter', false), null);
});

test('復原／重做按鍵：Windows 用 Ctrl、Mac 用 Cmd，Shift 是重做，其他組合不攔', () => {
  const ev = (o) => ({ code: 'KeyZ', key: 'z', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });
  assert.equal(L.historyAction(ev({ ctrlKey: true }), false), 'undo');
  assert.equal(L.historyAction(ev({ ctrlKey: true, shiftKey: true, key: 'Z' }), false), 'redo');
  assert.equal(L.historyAction(ev({ metaKey: true }), true), 'undo');
  assert.equal(L.historyAction(ev({ ctrlKey: true }), true), null, 'Mac 上的 Ctrl+Z 不攔');
  assert.equal(L.historyAction(ev({ metaKey: true }), false), null);
  assert.equal(L.historyAction(ev({ ctrlKey: true, altKey: true }), false), null);
  assert.equal(L.historyAction(ev({ ctrlKey: true, code: 'KeyY', key: 'y' }), false), null);
});

test('復原堆疊：一次拖動一步，復原回到拖動前、重做回到拖動後，新動作會清掉重做', () => {
  const h = L.createHistory(50);
  assert.equal(h.push({ before: { x: 0, y: 0 }, after: { x: 0, y: 0 }, scope: 'classic' }), false, '沒動不記');
  h.push({ before: { x: 0, y: 0 }, after: { x: 100, y: 20 }, scope: 'classic' });
  h.push({ before: { x: 100, y: 20 }, after: { x: 260, y: -360 }, scope: 'classic' });
  assert.deepEqual(h.undo(), { scope: 'classic', value: { x: 100, y: 20 } });
  assert.deepEqual(h.undo(), { scope: 'classic', value: { x: 0, y: 0 } });
  assert.equal(h.undo(), null);
  assert.deepEqual(h.redo(), { scope: 'classic', value: { x: 100, y: 20 } });
  assert.ok(h.canRedo());
  h.push({ before: { x: 100, y: 20 }, after: { x: 0, y: 0 }, scope: 'classic' }); // 重設位置也是一步
  assert.equal(h.canRedo(), false);
  assert.deepEqual(h.undo().value, { x: 100, y: 20 });
});

test('復原堆疊：連按方向鍵在時間窗內合併成一步，超過時間或重做後不合併；有步數上限', () => {
  const h = L.createHistory(3);
  h.push({ before: { x: 0, y: 0 }, after: { x: 1, y: 0 }, scope: 'classic' }, { mergeKey: 'nudge', now: 1000 });
  h.push({ before: { x: 1, y: 0 }, after: { x: 2, y: 0 }, scope: 'classic' }, { mergeKey: 'nudge', now: 1300 });
  h.push({ before: { x: 2, y: 0 }, after: { x: 3, y: 0 }, scope: 'classic' }, { mergeKey: 'nudge', now: 1600 });
  assert.deepEqual(h.size(), { undo: 1, redo: 0 });
  h.push({ before: { x: 3, y: 0 }, after: { x: 4, y: 0 }, scope: 'classic' }, { mergeKey: 'nudge', now: 5000 });
  assert.deepEqual(h.size(), { undo: 2, redo: 0 });
  assert.deepEqual(h.undo().value, { x: 3, y: 0 });
  assert.deepEqual(h.undo().value, { x: 0, y: 0 });
  h.redo();
  h.push({ before: { x: 3, y: 0 }, after: { x: 5, y: 0 }, scope: 'classic' }, { mergeKey: 'nudge', now: 5100 });
  assert.deepEqual(h.size().undo, 2, '重做後的新微調是新的一步');
  // 不同對象（換了模板）不合併
  h.push({ before: { x: 5, y: 0 }, after: { x: 6, y: 0 }, scope: 'pulse' }, { mergeKey: 'nudge', now: 5200 });
  assert.equal(h.size().undo, 3);
  h.push({ before: { x: 6, y: 0 }, after: { x: 9, y: 0 }, scope: 'pulse' });
  assert.equal(h.size().undo, 3, '超過上限丟掉最舊的');
  h.clear();
  assert.deepEqual(h.size(), { undo: 0, redo: 0 });
});

function runDisplay({ preview, framed }) {
  const source = read('public/js/display.js');
  const origin = 'http://127.0.0.1:3000';
  const listeners = new Map();
  const socketEvents = new Map();
  const created = [];
  const css = new Map();
  const location = { origin, search: preview ? '?preview=1' : '' };
  const window = { location, postMessage() {}, addEventListener: (...args) => listeners.set(...args) };
  window.parent = framed ? { postMessage() {} } : window;
  vm.runInNewContext(source, {
    window, location, URLSearchParams, performance, Promise, requestAnimationFrame() {}, setTimeout() {}, clearTimeout() {},
    document: {
      getElementById: () => null,
      createElement: (tag) => { const el = { tag }; created.push(el); return el; },
      head: { appendChild() {} },
      body: { className: '', classList: { add() {} } },
      documentElement: { dataset: {}, style: { setProperty: (...args) => css.set(...args), getPropertyValue: (key) => css.get(key) } },
    },
    SocketClient: { init() {}, on: (...args) => socketEvents.set(...args) },
    KaraokeEngine: { init() {}, loadLyrics() {}, update() {} },
  });
  const dispatch = (data, sender = window.parent, eventOrigin = origin) => listeners.get('message')?.({ origin: eventOrigin, source: sender, data });
  return { dispatch, created, socketEvents, css };
}

test('正式 OBS 來源（沒有 preview=1）收到排版訊息也不載入任何排版腳本', () => {
  for (const env of [{ preview: false, framed: false }, { preview: false, framed: true }, { preview: true, framed: false }]) {
    const d = runDisplay(env);
    d.dispatch({ type: 'lyric-layout:set', on: true, scale: 0.5 });
    assert.equal(d.created.length, 0, JSON.stringify(env));
    // 設定照常套用，跟以前一樣
    d.socketEvents.get('lyric-settings:update')({ offsetX: 12, offsetY: -4 });
    assert.equal(d.css.get('--lyric-offset-x'), '12px');
  }
});

test('面板預覽只接受同源父視窗的排版要求，通過才動態載入排版腳本', () => {
  const d = runDisplay({ preview: true, framed: true });
  d.dispatch({ type: 'lyric-layout:set', on: true }, {});
  d.dispatch({ type: 'lyric-layout:set', on: true }, undefined, 'https://evil.example');
  assert.equal(d.created.length, 0);
  d.dispatch({ type: 'lyric-layout:set', on: true, scale: 0.5 });
  assert.deepEqual(d.created.map((el) => el.src), ['/js/preview-layout.js']);
});

test('原始碼：display.html 不直接載入排版腳本；面板與預覽之間的訊息都檢查來源與 origin', () => {
  const displayHtml = read('public/display.html');
  assert.ok(!displayHtml.includes('preview-layout'), 'OBS 頁不可直接載入排版腳本');
  const panel = read('public/js/preview-layout-panel.js');
  assert.ok(panel.includes('event.origin !== window.location.origin || !host || !host.frame || event.source !== host.frame.contentWindow'));
  assert.ok(panel.includes('host.frame.contentWindow.postMessage(data, window.location.origin)'));
  const frame = read('public/js/preview-layout-frame.js');
  assert.ok(!frame.includes("addEventListener('message'"), '預覽頁的訊息入口只有 display.js 那一個（已檢查父視窗與同源）');
  assert.ok(frame.includes('setPointerCapture'), '拖動要鎖住指標');
  assert.ok(frame.includes('user-select: none'), '拖動中不可選到文字');
  const display = read('public/js/display.js');
  assert.ok(display.includes("if (!isPreview) return;\n    if (!msg.on && !layoutController && !layoutQueue) return;"));
  const html = read('public/index.html');
  assert.ok(html.includes('<script src="/js/preview-layout.js"></script>\n  <script src="/js/preview-layout-panel.js"></script>'));
  assert.ok(/id="btn-preview-layout"[^>]*aria-pressed="false"/.test(html), '開關要有 aria-pressed 狀態');
  assert.ok(html.includes('data-layout-target="lyrics"'));
});

test('面板的方向鍵只在排版模式且焦點在預覽時攔，並早於 app-hotkeys 的 Shift+方向鍵快轉', () => {
  const panel = read('public/js/preview-layout-panel.js');
  const block = panel.slice(panel.indexOf("window.addEventListener('keydown'"));
  assert.ok(block.startsWith("window.addEventListener('keydown', (event) => {\n    if (!active || event.isComposing || event.defaultPrevented) return;"));
  assert.ok(block.includes('if (!inPreview && !inTools) return;'));
  assert.ok(block.includes('}, true);'), '要掛在 window 捕獲階段');
  assert.ok(read('public/js/app-hotkeys.js').includes('if (recording || event.defaultPrevented || event.isComposing) return;'), 'app-hotkeys 會略過已處理的按鍵');
});

test('文案五語齊全，更新說明與 NEW 標記有登記', () => {
  const keys = ['toggle', 'on', 'off', 'hint', 'toolsLabel', 'undo', 'redo', 'reset', 'undoTitle', 'redoTitle', 'resetTitle', 'dragHint', 'approxHint', 'previewLabel'];
  const source = read('public/js/i18n.js');
  for (const key of keys) {
    const match = new RegExp(`'previewLayout\\.${key}': \\[([^\\n]+)\\],\\n`).exec(source);
    assert.ok(match, `缺少 previewLayout.${key}`);
    const langs = vm.runInNewContext(`[${match[1]}]`);
    assert.equal(langs.length, 5, `previewLayout.${key} 要有五語`);
    assert.ok(langs.every((v) => typeof v === 'string' && v.trim()), `previewLayout.${key} 不可有空字串`);
  }
  assert.ok(I18n, 'i18n.js 可以在 Node 載入');
  const item = [...WhatsNew.UNRELEASED, ...WhatsNew.RELEASES.flatMap((r) => r.items)].find((i) => i.feature === 'preview-layout-drag');
  assert.ok(item, '更新說明要有排版模式');
  assert.equal(item.title.length, 5);
  assert.equal(item.desc.length, 5);
  assert.ok(/'preview-layout-drag': '\d{4}-\d{2}-\d{2}'/.test(read('public/js/new-badges.js')));
  assert.ok(read('public/index.html').includes('data-new-feature="preview-layout-drag"'));
});

test('歌詞外框＝整行排完的範圍：還沒出現（透明）的字也算進水平寬度，垂直以行容器為準不跟著彈跳', () => {
  // 一行 4 個字，第 3、4 個字還在進場（往上彈 20px），行容器高 70、字高 80
  const chars = [
    { left: 100, top: 205, width: 50, height: 80 },
    { left: 150, top: 205, width: 50, height: 80 },
    { left: 200, top: 185, width: 50, height: 80 },
    { left: 250, top: 185, width: 50, height: 80 },
  ];
  const box = L.unionLineBoxes([{ line: { left: 100, top: 210, width: 200, height: 70 }, chars }]);
  assert.equal(box.left + box.width / 2, 200, '水平中心＝整行（含還沒出現的字）的中心，兩側對稱留餘量');
  assert.ok(box.width >= 200 + 80 * 0.1, '左右各多留一點，蓋過最後一個字進場放大的過衝');
  const mid = 210 + 35;
  assert.equal(box.top + box.height / 2, mid, '垂直中心＝行容器中線，不受彈跳影響');
  assert.ok(box.height >= 80, '高度至少一個字高，字不會凸出框外');
  // 字彈得更高時外框不變
  const bounced = L.unionLineBoxes([{ line: { left: 100, top: 210, width: 200, height: 70 }, chars: chars.map((r, i) => (i === 3 ? { ...r, top: 120 } : r)) }]);
  assert.deepEqual(bounced, box);
});

test('歌詞外框：多行（主行＋翻譯／拼音）取聯集；行容器是整塊大畫布時改用字的範圍；沒有字回傳 null', () => {
  const box = L.unionLineBoxes([
    { line: { left: 0, top: 500, width: 1920, height: 60 }, chars: [{ left: 700, top: 495, width: 500, height: 60 }] },
    { line: { left: 0, top: 570, width: 1920, height: 30 }, chars: [{ left: 760, top: 568, width: 400, height: 30 }] },
  ]);
  assert.ok(box.left < 700 && box.left + box.width > 1200);
  assert.equal(box.left + box.width / 2, 950);
  assert.ok(box.top <= 500 && box.top + box.height >= 600);
  const canvasLike = L.unionLineBoxes([{ line: { left: 0, top: 0, width: 1920, height: 1080 }, chars: [{ left: 800, top: 900, width: 300, height: 50 }] }]);
  assert.deepEqual([canvasLike.top, canvasLike.height, canvasLike.left + canvasLike.width / 2], [900, 50, 950]);
  assert.equal(L.unionLineBoxes([{ line: null, chars: [] }]), null);
  assert.equal(L.unionLineBoxes([]), null);
});

test('同一時間只有一個預覽在排版模式：後開的會先關掉前一個；release 只註銷自己', () => {
  const ex = L.createExclusive();
  const closed = [];
  ex.claim('lyrics', () => closed.push('lyrics'));
  ex.claim('lyrics', () => closed.push('lyrics-again'));
  assert.deepEqual(closed, [], '同一個 id 重複登記不會關掉自己');
  ex.claim('setlist', () => closed.push('setlist'));
  assert.deepEqual(closed, ['lyrics-again']);
  assert.equal(ex.current(), 'setlist');
  ex.release('lyrics');
  assert.equal(ex.current(), 'setlist', '別人的 release 不影響目前的');
  ex.release('setlist');
  assert.equal(ex.current(), null);
  assert.equal(typeof L.exclusive.claim, 'function', '面板共用一份');
});

test('其他預覽：開關與工具列從主預覽複製（同一份狀態與復原紀錄）；直播頁只放捷徑並有直播提醒', () => {
  const html = read('public/index.html');
  assert.ok(html.includes('<div class="preview-layout-slot" data-layout-clone="lyrics"></div>'));
  assert.ok(html.includes('<div class="preview-layout-slot" data-layout-clone="setlist"></div>'));
  assert.ok(html.includes('data-layout-goto="lyrics"'));
  assert.equal((html.match(/data-i18n="previewLayout.liveWarning"/g) || []).length, 2, '歌詞與歌單的工具列都有直播提醒');
  const panel = read('public/js/preview-layout-panel.js');
  assert.ok(panel.includes("L.exclusive.claim('lyrics', turnOff);"));
  assert.ok(read('public/js/preview-layout-setlist-panel.js').includes("L.exclusive.claim('setlist', turnOff);"));
  const src = read('public/js/i18n.js');
  for (const key of ['liveWarning', 'goto']) {
    const m = new RegExp(`'previewLayout\\.${key}': \\[([^\\n]+)\\],\\n`).exec(src);
    assert.ok(m, key);
    assert.equal(vm.runInNewContext(`[${m[1]}]`).length, 5);
  }
});
