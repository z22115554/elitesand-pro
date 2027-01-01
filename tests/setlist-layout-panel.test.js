'use strict';

// 歌單排版模式（歌單面板框）：schema 正規化與舊資料相容、框與來源尺寸換算、
// 縮放把手幾何、OBS 來源沒有排版參數時不啟用。

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const schema = require('../public/js/setlist-style-schema');
const L = require('../public/js/preview-layout');
const WhatsNew = require('../public/js/whats-new-data');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const FRAME = { width: 1920, height: 1080 };

function previewSizeFixture() {
  const source = read('public/js/app-setlist-panel.js');
  const sizing = source.slice(source.indexOf('  const SETLIST_PREVIEW_SIZES = {'), source.indexOf('  function refreshSetlistUrl()'));
  const keyboardStart = source.indexOf('  setlistPreviewButtons.forEach((button, index)');
  const keyboard = source.slice(keyboardStart, source.indexOf('\n  });', keyboardStart) + 6);
  const attrs = new WeakMap();
  function element(key) {
    const el = {
      dataset: { setlistPreviewSize: key }, disabled: false, handlers: {},
      classList: { toggle() {} },
      setAttribute(k, v) { attrs.get(this)[k] = v; },
      addEventListener(k, fn) { this.handlers[k] = fn; },
      focus() { focused = key; },
      remove() { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); },
    };
    attrs.set(el, {});
    return el;
  }
  let focused;
  const keys = ['16x9', 'portrait', 'strip', 'small'];
  const groups = keys.slice(0, 2).map(() => ({
    children: keys.map(element),
    prepend(button) { button.parentElement = this; this.children.unshift(button); },
    querySelector() { return this.children.find((b) => b.dataset.setlistPreviewSize === 'obs'); },
  }));
  for (const group of groups) for (const button of group.children) button.parentElement = group;
  const properties = new Map();
  const frame = { contentWindow: { dispatchEvent() {} } };
  const nodesBySelector = {
    '[data-setlist-preview-size]': groups.flatMap((g) => g.children),
    '.setlist-preview-wrap': [{ style: { setProperty: (k, v) => properties.set(k, v), getPropertyValue: (k) => properties.get(k) } }],
    '.setlist-preview': [frame],
    '.setlist-preview[src]': [frame],
    '.setlist-preview-tag': [{ textContent: '' }],
  };
  const global = {
    window: {}, Event, workspaceText: (_key, fallback) => fallback,
    document: {
      querySelectorAll: (s) => nodesBySelector[s] || [],
      createElement: () => element(),
    },
  };
  const api = vm.runInNewContext(sizing + keyboard + '\n({ setSetlistPreviewEditing, setObsPreviewSize })', global);
  const edit = api.setSetlistPreviewEditing;
  const size = () => ['--preview-w', '--preview-h'].map((k) => properties.get(k)).join('×');
  const radio = (key, host = 0) => groups[host].children.find((b) => b.dataset.setlistPreviewSize === key);
  const arrow = (key) => radio('16x9').handlers.keydown({ key, preventDefault() {} });
  return {
    size, edit, arrow, setObs: api.setObsPreviewSize, radio, focused: () => focused,
    click: (key) => radio(key).handlers.click(),
    selected: (key, host = 0) => attrs.get(radio(key, host))['aria-checked'] === 'true',
  };
}

test('排版期間方向鍵不能切走固定畫布，退出後仍保留使用者原本的小框尺寸', () => {
  const ui = previewSizeFixture();
  ui.click('small');
  assert.equal(ui.size(), '640px×480px');
  ui.edit(true);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) ui.arrow(key);
  assert.equal(ui.focused(), undefined);
  assert.equal(ui.size(), '1920px×1080px');
  assert.equal(ui.selected('16x9'), true);
  assert.equal(ui.radio('portrait').disabled, true);
  ui.edit(false);
  assert.equal(ui.size(), '640px×480px');
  assert.equal(ui.selected('small'), true);
  assert.equal(ui.radio('portrait').disabled, false);
  ui.arrow('ArrowRight');
  assert.equal(ui.size(), '600px×1080px', '退出後尺寸切換鍵照常');
});

test('排版期間晚到的 OBS 尺寸只更新資料，兩個預覽都在退出後才可套用', () => {
  const ui = previewSizeFixture();
  ui.edit(true);
  ui.setObs({ w: 600, h: 1080 });
  for (let host = 0; host < 2; host++) {
    assert.equal(ui.radio('obs', host).disabled, true);
    assert.equal(ui.selected('obs', host), false);
  }
  ui.click('obs'); // Push through the handler as well as checking the native disabled control.
  assert.equal(ui.size(), '1920px×1080px');
  ui.setObs(null);
  assert.equal(ui.radio('obs'), undefined);
  ui.setObs({ w: 1280, h: 720 });
  ui.edit(false);
  assert.equal(ui.size(), '1280px×720px');
  assert.equal(ui.radio('obs', 0).disabled, false);
  assert.equal(ui.selected('obs', 1), true);

  ui.click('strip');
  ui.edit(true);
  ui.setObs({ w: 800, h: 600 });
  assert.equal(ui.size(), '1920px×1080px');
  ui.edit(false);
  assert.equal(ui.size(), '1920px×320px', '已有明確選擇時，照原規則不讓 OBS 猜測覆蓋');
});

test('明確選擇 OBS 實際尺寸，場景暫無歌單來源後恢復跟隨', () => {
  const ui = previewSizeFixture();
  ui.setObs({ w: 600, h: 960 });
  ui.click('portrait');
  ui.click('obs');
  assert.equal(ui.size(), '600px×960px');
  ui.setObs(null);
  assert.equal(ui.size(), '1920px×1080px');
  for (let host = 0; host < 2; host++) {
    assert.equal(ui.radio('obs', host), undefined);
    assert.equal(ui.selected('16x9', host), true);
    assert.equal(ui.radio('16x9', host).tabIndex, 0);
  }
  ui.setObs({ w: 800, h: 1200 });
  assert.equal(ui.size(), '800px×1200px');
  for (let host = 0; host < 2; host++) {
    assert.equal(ui.selected('obs', host), true);
    assert.equal(ui.radio('obs', host).tabIndex, 0);
  }
});

test('暫無 OBS 歌單來源時新選的固定尺寸優先', () => {
  const ui = previewSizeFixture();
  ui.setObs({ w: 600, h: 960 });
  ui.click('obs');
  ui.setObs(null);
  ui.click('small');
  ui.setObs({ w: 800, h: 1200 });
  assert.equal(ui.size(), '640px×480px');
  assert.equal(ui.selected('small', 0), true);
  assert.equal(ui.selected('small', 1), true);
});

test('排版期間仍用固定畫布，退出才恢復明確選擇的 OBS 尺寸', () => {
  const ui = previewSizeFixture();
  ui.setObs({ w: 600, h: 960 });
  ui.click('obs');
  ui.edit(true);
  ui.setObs(null);
  ui.setObs({ w: 800, h: 1200 });
  assert.equal(ui.size(), '1920px×1080px');
  assert.equal(ui.selected('16x9'), true);
  assert.equal(ui.radio('obs').disabled, true);
  ui.edit(false);
  assert.equal(ui.size(), '800px×1200px');
  assert.equal(ui.selected('obs'), true);
});

test('schema：面板框四個欄位預設 0＝填滿來源，伺服器驗證會夾在合法範圍、壞值忽略', () => {
  const d = schema.getDefaultStyle();
  assert.deepEqual([d.panelX, d.panelY, d.panelW, d.panelH], [0, 0, 0, 0]);
  const target = schema.getDefaultStyle();
  schema.validateAndApply({ panelX: 99999, panelY: '-5000', panelW: -3, panelH: 'abc' }, target);
  assert.equal(target.panelX, 1920);
  assert.equal(target.panelY, -1080);
  assert.equal(target.panelW, 0);
  assert.equal(target.panelH, 0, '不是數字的值不寫入');
  for (const key of ['panelX', 'panelY', 'panelW', 'panelH']) {
    assert.equal(schema.FIELD_BY_KEY[key].domId, null, `${key} 沒有面板控制項，只由排版模式寫入`);
  }
});

test('舊資料相容：沒有面板框欄位的舊設定照常運作，等於填滿來源', () => {
  const target = schema.getDefaultStyle();
  schema.validateAndApply({ scale: 1.2, accent: '#ff0000' }, target);
  assert.equal(schema.resolvePanel(target, 1920, 1080), null);
  assert.equal(schema.resolvePanel({}, 600, 1080), null);
  assert.equal(schema.resolvePanel(null, 600, 1080), null);
  assert.equal(schema.resolvePanel({ panelW: 800, panelH: 0 }, 1920, 1080), null, '寬高只要有一個是 0 就是沒設定');
});

test('框與來源尺寸換算：1920×1080 來源 1:1；其他尺寸各軸依比例；過小的框夾到最小尺寸', () => {
  const style = { panelX: 1180, panelY: 120, panelW: 640, panelH: 560 };
  assert.deepEqual(schema.resolvePanel(style, 1920, 1080), { left: 1180, top: 120, width: 640, height: 560 });
  assert.deepEqual(schema.resolvePanel(style, 960, 540), { left: 590, top: 60, width: 320, height: 280 });
  assert.deepEqual(schema.resolvePanel(style, 600, 1080), { left: 368.75, top: 120, width: 200, height: 560 });
  const tiny = schema.resolvePanel({ panelX: 0, panelY: 0, panelW: 10, panelH: 10 }, 1920, 1080);
  assert.deepEqual([tiny.width, tiny.height], [schema.PANEL.MIN_W, schema.PANEL.MIN_H]);
});

test('把手幾何：拉右下角固定左上角；拉左上角固定右下角；最小尺寸擋住', () => {
  const start = { x: 100, y: 100, w: 800, h: 450 };
  assert.deepEqual(L.resizeRect({ start, handle: 'se', delta: { x: 100, y: 50 }, snap: false }).rect, { x: 100, y: 100, w: 900, h: 500 });
  assert.deepEqual(L.resizeRect({ start, handle: 'nw', delta: { x: 100, y: 50 }, snap: false }).rect, { x: 200, y: 150, w: 700, h: 400 });
  assert.deepEqual(L.resizeRect({ start, handle: 'e', delta: { x: -40, y: 999 }, snap: false }).rect, { x: 100, y: 100, w: 760, h: 450 }, '拉右邊不動高度');
  const tiny = L.resizeRect({ start, handle: 'nw', delta: { x: 5000, y: 5000 }, min: { w: 160, h: 90 }, snap: false }).rect;
  assert.deepEqual(tiny, { x: 740, y: 460, w: 160, h: 90 }, '縮到最小時右下角仍固定');
  const huge = L.resizeRect({ start, handle: 'se', delta: { x: 9000, y: 9000 }, frame: FRAME, snap: false }).rect;
  assert.deepEqual([huge.w, huge.h], [1920, 1080], '不超過畫面大小');
});

test('把手幾何：按住 Shift 等比例（角以變化大的一軸為準，邊以中心對稱），也受最小尺寸限制', () => {
  const start = { x: 100, y: 100, w: 800, h: 400 };
  const corner = L.resizeRect({ start, handle: 'se', delta: { x: 200, y: 10 }, keepRatio: true }).rect;
  assert.deepEqual(corner, { x: 100, y: 100, w: 1000, h: 500 });
  const edge = L.resizeRect({ start, handle: 'e', delta: { x: -400, y: 0 }, keepRatio: true }).rect;
  assert.deepEqual(edge, { x: 100, y: 200, w: 400, h: 200 }, '拉右邊等比：高度以中心對稱縮');
  const min = L.resizeRect({ start, handle: 'nw', delta: { x: 790, y: 0 }, keepRatio: true, min: { w: 160, h: 90 } }).rect;
  assert.deepEqual(min, { x: 720, y: 410, w: 180, h: 90 }, '等比縮到最小高度為止，右下角固定');
});

test('框的吸附與邊界：邊或中心靠近參考線時對齊；Alt 不吸；框不能被拖到看不見', () => {
  const start = { x: 100, y: 100, w: 400, h: 300 };
  const center = L.moveRect({ start, delta: { x: 657, y: 0 }, frame: FRAME, threshold: 8 });
  assert.equal(center.rect.x, 760, '中心 960');
  assert.deepEqual(center.guides, [{ axis: 'x', at: 960, kind: 'center' }]);
  const edge = L.moveRect({ start, delta: { x: -95, y: 0 }, frame: FRAME, threshold: 8 });
  assert.equal(edge.rect.x, 0, '左邊貼齊畫面邊');
  assert.equal(L.moveRect({ start, delta: { x: 657, y: 0 }, frame: FRAME, snap: false }).rect.x, 757);
  const far = L.moveRect({ start, delta: { x: 9000, y: -9000 }, frame: FRAME, snap: false }).rect;
  assert.deepEqual([far.x, far.y], [1840, -220], '至少留 80px 在畫面內');
  const snapResize = L.resizeRect({ start, handle: 'e', delta: { x: 455, y: 0 }, frame: FRAME, threshold: 8 });
  assert.equal(snapResize.rect.w, 860, '右邊吸到中線 960');
  assert.deepEqual(L.resizeRect({ start, handle: 'e', delta: { x: 455, y: 0 }, frame: FRAME, keepRatio: true }).guides, [], '等比時不吸');
});

test('框的方向鍵：移動 1／10px，Alt 調整大小且不小於最小尺寸；復原紀錄可存框', () => {
  const r = { x: 100, y: 100, w: 400, h: 300 };
  assert.deepEqual(L.nudgeRect(r, 'ArrowRight', false, false), { x: 101, y: 100, w: 400, h: 300 });
  assert.deepEqual(L.nudgeRect(r, 'ArrowUp', true, false), { x: 100, y: 90, w: 400, h: 300 });
  assert.deepEqual(L.nudgeRect(r, 'ArrowRight', true, true), { x: 100, y: 100, w: 410, h: 300 });
  assert.deepEqual(L.nudgeRect({ x: 0, y: 0, w: 160, h: 90 }, 'ArrowLeft', true, true, { w: 160, h: 90 }), { x: 0, y: 0, w: 160, h: 90 });
  assert.equal(L.nudgeRect(r, 'KeyA', false, false), null);
  const h = L.createHistory();
  h.push({ before: { x: 0, y: 0, w: 0, h: 0 }, after: r, scope: 'classic' });
  assert.equal(h.push({ before: r, after: { ...r }, scope: 'classic' }), false, '框沒變不記');
  assert.deepEqual(h.undo().value, { x: 0, y: 0, w: 0, h: 0 });
  assert.deepEqual(h.redo().value, r);
});

function runSetlist({ preview, framed }) {
  const source = read('public/js/setlist.js');
  const origin = 'http://127.0.0.1:3000';
  const listeners = new Map();
  const created = [];
  const location = { origin, search: preview ? '?preview=1' : '' };
  // 只為了讓 setlist.js 在沙箱裡跑完初始化的假元素：常用屬性給值，其他方法一律什麼都不做。
  const fakeEl = () => new Proxy({
    innerHTML: '', textContent: '', hidden: false, clientWidth: 1920, clientHeight: 1080, scrollHeight: 0, offsetHeight: 0, children: [],
    style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector: () => fakeEl(), querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }),
  }, { get: (t, k) => (k in t ? t[k] : () => undefined), set: (t, k, v) => { t[k] = v; return true; } });
  const rootEl = fakeEl();
  const html = { dataset: {}, style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }, setAttribute() {}, removeAttribute() {}, hasAttribute: () => false, toggleAttribute() {} };
  const window = { location, innerWidth: 1920, innerHeight: 1080, addEventListener: (type, fn) => listeners.set(type, fn) };
  window.parent = framed ? { postMessage() {} } : window;
  window.SetlistStyleSchema = schema;
  const LAYOUT_STUB = { mount() {}, render() {} };
  vm.runInNewContext(source, {
    window, location, URLSearchParams, performance, Promise, requestAnimationFrame() {}, setTimeout() {}, clearTimeout() {},
    fetch: () => Promise.reject(new Error('offline')),
    SharedUtils: { escapeHtml: (s) => String(s) },
    document: {
      getElementById: (id) => (id === 'setlist-root' ? rootEl : fakeEl()),
      // 只記腳本：版型初始化也會建一般元素（不算「載入排版腳本」）
      createElement: (tag) => { const el = fakeEl(); el.tag = tag; if (tag === 'script') created.push(el); return el; },
      head: { appendChild() {} },
      documentElement: html,
      querySelectorAll: () => [],
      fonts: { ready: Promise.resolve() },
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    SocketClient: { init() {}, on() {}, send() {}, sendWithCallback() {} },
    LAYOUT_STUB,
  });
  const dispatch = (data, sender = window.parent, eventOrigin = origin) => listeners.get('message')?.({ origin: eventOrigin, source: sender, data });
  return { dispatch, created, hasMessageListener: listeners.has('message') };
}

test('正式 OBS 歌單來源（沒有 preview=1）完全不掛排版的訊息監聽，也不載入排版腳本', () => {
  const obs = runSetlist({ preview: false, framed: true });
  assert.equal(obs.hasMessageListener, false);
  obs.dispatch({ type: 'setlist-layout:set', on: true });
  assert.equal(obs.created.length, 0);
});

test('面板的歌單預覽只接受同源父視窗的排版要求，通過才動態載入排版腳本', () => {
  const d = runSetlist({ preview: true, framed: true });
  d.dispatch({ type: 'setlist-layout:set', on: true }, {});
  d.dispatch({ type: 'setlist-layout:set', on: true }, undefined, 'https://evil.example');
  assert.equal(d.created.length, 0);
  d.dispatch({ type: 'setlist-layout:set', on: true, scale: 0.5 });
  assert.deepEqual(d.created.map((el) => el.src), ['/js/preview-layout.js']);
  const notFramed = runSetlist({ preview: true, framed: false });
  notFramed.dispatch({ type: 'setlist-layout:set', on: true });
  assert.equal(notFramed.created.length, 0);
});

test('原始碼：setlist.html 不直接載入排版腳本；沒設框時不碰 #setlist-root 的 inline style；面板訊息檢查來源', () => {
  assert.ok(!read('public/setlist.html').includes('preview-layout'));
  const setlist = read('public/js/setlist.js');
  assert.ok(setlist.includes("if (!rect) {\n      html.removeAttribute('data-sl-panel');"));
  const css = read('public/css/setlist.css');
  assert.ok(!/calc\(100vw/.test(css) && !/\b92vw/.test(css), '以視窗寬度限制的寬度要改成框寬（沒框時仍是 100vw）');
  assert.ok(css.includes('html[data-sl-panel] #setlist-root { overflow: hidden; }'));
  const panel = read('public/js/preview-layout-setlist-panel.js');
  assert.ok(panel.includes('event.origin !== window.location.origin || !host || !host.frame || event.source !== host.frame.contentWindow'));
  const html = read('public/index.html');
  assert.ok(html.includes('<script src="/js/preview-layout-setlist-panel.js"></script>'));
  assert.ok(html.includes('data-new-feature="setlist-layout-panel"'));
  assert.ok(/'setlist-layout-panel': '\d{4}-\d{2}-\d{2}'/.test(read('public/js/new-badges.js')));
});

test('歌單排版文案六語齊全，更新說明有登記', () => {
  const source = read('public/js/i18n.js');
  for (const key of ['hint', 'obsHint', 'reset', 'resetTitle', 'readoutFill', 'previewLabel', 'blocksHint', 'blocksLabel', 'blockNow', 'blockList', 'link', 'resetNow', 'resetList']) {
    const match = new RegExp(`'setlistLayout\\.${key}': \\[([^\\n]+)\\],\\n`).exec(source);
    assert.ok(match, `缺少 setlistLayout.${key}`);
    const langs = vm.runInNewContext(`[${match[1]}]`);
    assert.equal(langs.length, 6);
    assert.ok(langs.every((v) => typeof v === 'string' && v.trim()));
  }
  const item = [...WhatsNew.UNRELEASED, ...WhatsNew.RELEASES.flatMap((r) => r.items)].find((i) => i.feature === 'setlist-layout-panel');
  assert.ok(item && item.title.length === 6 && item.desc.length === 6);
});

test('面板框裡的版型修正：signal 窄版看框寬、note 置中縮放、film 有提示；沒有框時規則不變', () => {
  const css = read('public/css/setlist.css');
  // 原本的 @media 窄版規則只在沒有框時生效，而且用 :where() 包住，特異度不變
  assert.ok(css.includes(':where(html:not([data-sl-panel])) .signal-strip { grid-template-columns: 1fr;'));
  assert.ok(css.includes('html[data-sl-fit="fill"][data-layout="signal"]:where(:not([data-sl-panel])) .signal-strip {'));
  // 有框且框窄時用同一組規則
  assert.ok(css.includes(':where(html[data-sl-narrow]) .signal-strip { grid-template-columns: 1fr;'));
  assert.ok(css.includes('html[data-sl-fit="fill"][data-layout="signal"]:where([data-sl-narrow]) .signal-strip {'));
  assert.ok(css.includes('html[data-sl-panel][data-layout="note"] .note-stage { justify-content: center; }'));
  const js = read('public/js/setlist.js');
  assert.ok(js.includes("html.toggleAttribute('data-sl-narrow', !!rect && rect.width <= NARROW_PANEL_W);"));
  assert.ok(js.includes("if (!document.documentElement.hasAttribute('data-sl-panel')) return;"), 'note 的縮放只在有框時做');
  const html = read('public/index.html');
  assert.ok(html.includes('id="setlist-layout-film-hint"') && html.includes('data-i18n="setlistLayout.filmHint"'));
  const match = /'setlistLayout\.filmHint': \[([^\n]+)\],\n/.exec(read('public/js/i18n.js'));
  assert.equal(vm.runInNewContext(`[${match[1]}]`).length, 6);
});

test('區塊位移 schema：預設 0／auto，壞值忽略，舊設定（沒有這些欄位）照常；連動預設依版型', () => {
  const d = schema.getDefaultStyle();
  assert.deepEqual([d.blockNowX, d.blockNowY, d.blockListX, d.blockListY, d.blockLink], [0, 0, 0, 0, 'auto']);
  const t = schema.getDefaultStyle();
  schema.validateAndApply({ blockNowX: 99999, blockListY: 'x', blockLink: 'maybe' }, t);
  assert.equal(t.blockNowX, 1920);
  assert.equal(t.blockListY, 0);
  assert.equal(t.blockLink, 'auto', '不合法的連動值不寫入');
  const old = schema.resolveBlocks({ scale: 1 }, 'classic');
  assert.deepEqual([old.now, old.list, old.link], [{ x: 0, y: 0 }, { x: 0, y: 0 }, true]);
  assert.equal(schema.resolveBlocks({}, 'label').link, false, '原本就分開的版型預設不連動');
  assert.equal(schema.resolveBlocks({ blockLink: 'linked' }, 'label').link, true);
  assert.equal(schema.resolveBlocks({ blockLink: 'free' }, 'classic').link, false);
  for (const closed of ['simple', 'timeline', 'diagonal', 'constellation', 'terminal', 'billboard', 'cards', 'index', 'note', 'film', 'now-playing', 'minimal-board']) {
    assert.equal(schema.resolveBlocks({ blockNowX: 50 }, closed), null, `${closed} 不開放區塊拖動`);
  }
});

test('區塊的 CSS 選擇器跟 schema 的 BLOCK_LAYOUTS 一致，且只在有位移時（data-sl-blocks）生效、用 translate 疊加', () => {
  const css = read('public/css/setlist.css');
  for (const [layout, def] of Object.entries(schema.BLOCK_LAYOUTS)) {
    assert.ok(css.includes(`html[data-sl-blocks][data-layout="${layout}"] ${def.now} { translate: var(--sl-bnx, 0px) var(--sl-bny, 0px); }`), `${layout} now`);
    assert.ok(css.includes(`html[data-sl-blocks][data-layout="${layout}"] ${def.list} { translate: var(--sl-blx, 0px) var(--sl-bly, 0px); }`), `${layout} list`);
  }
  const js = read('public/js/setlist.js');
  assert.ok(js.includes("const moved = !!b && (b.now.x || b.now.y || b.list.x || b.list.y);\n    html.toggleAttribute('data-sl-blocks', moved);"));
});

test('連動：拖其中一塊時連動就兩塊一起加同樣的位移，不連動只改被拖的那塊', () => {
  const offs = { now: { x: 10, y: 0 }, list: { x: -5, y: 20 } };
  assert.deepEqual(L.applyBlockDelta(offs, 'now', { x: 30, y: -4 }, true), { now: { x: 40, y: -4 }, list: { x: 25, y: 16 } });
  assert.deepEqual(L.applyBlockDelta(offs, 'list', { x: 30, y: -4 }, false), { now: { x: 10, y: 0 }, list: { x: 25, y: 16 } });
  assert.deepEqual(L.applyBlockDelta(offs, 'now', { x: 1.6, y: 0 }, false).now, { x: 12, y: 0 }, '四捨五入成整數像素');
});

test('區塊吸附對象：另一塊的邊與中心、面板框的邊與中心；區塊不能被拖到完全離開面板框', () => {
  const container = { x: 200, y: 100, w: 1000, h: 600 };
  const start = { x: 300, y: 200, w: 300, h: 100 };
  const other = { x: 750, y: 450, w: 200, h: 100 };
  // 左邊（746）靠近另一塊的左邊（750）
  const a = L.moveBlock({ start, delta: { x: 446, y: 0 }, container, others: [other], threshold: 8 });
  assert.equal(a.rect.x, 750);
  assert.equal(a.guides[0].kind, 'block-edge');
  // 中心靠近面板框中心（700）
  const b = L.moveBlock({ start, delta: { x: 247, y: 0 }, container, others: [], threshold: 8 });
  assert.equal(b.rect.x + b.rect.w / 2, 700);
  assert.equal(b.guides[0].kind, 'panel-center');
  // Alt：不吸
  assert.equal(L.moveBlock({ start, delta: { x: 247, y: 0 }, container, snap: false }).rect.x, 547);
  // 邊界：至少 40px 留在框內
  const far = L.moveBlock({ start, delta: { x: -5000, y: 5000 }, container, snap: false }).rect;
  assert.deepEqual([far.x, far.y], [200 + 40 - 300, 100 + 600 - 40]);
});

test('連動拖動時兩塊都要留在面板框內：用另一塊再夾一次位移，限制取交集', () => {
  const container = { x: 0, y: 0, w: 1000, h: 600 };
  const other = { x: 800, y: 100, w: 150, h: 80 };
  // 被拖的那塊往右 500 沒問題，但另一塊最多只能再往右 1000 - 40 - 800 = 160
  assert.deepEqual(L.clampDeltaInside(other, { x: 500, y: 0 }, container, 40), { x: 160, y: 0 });
  assert.deepEqual(L.clampDeltaInside(other, { x: -100, y: -500 }, container, 40), { x: -100, y: -140 });
  const frame = read('public/js/preview-layout-setlist.js');
  assert.ok(frame.includes('if (d.linked && d.otherRect) delta = L.clampDeltaInside(d.otherRect, delta, d.container, 40);'));
  // 面板框上平常不放文字標籤（會蓋到版型內容），只在拖框時顯示座標
  assert.ok(frame.includes("chipEl.textContent = drag && !drag.block ? `X ${r.x} · Y ${r.y} · ${r.w}×${r.h}` : '';"));
});
