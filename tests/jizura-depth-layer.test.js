'use strict';
// 文字PV 後景字（depth 部件）與兩層對時：
// - 後景頁的歌詞字只能由 depth 部件畫；前景頁那句一個指令都不變（有沒有 depth 部件都一樣）
// - 哪個 cut 用哪個 depth 部件在規劃之後另外決定：plan 不變、前後景算出來一樣、同一個部件不連用
// - 後景頁只在 depth cut 才多跑一次版面；字的位置（glyphs）對得上前景、帶逐字時間
// - 換層交疊小工具、後景濃淡只壓背景、後景頁拿節拍音量、前景時間廣播、角色區域、Spout／看得見才算在畫
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { loadJizura, fakeLayer, ROOT } = require('./helpers/jizura-vm');

const W = (text, start, end) => ({ text, start, duration: end - start });
// 自編假歌詞（含逐字時間）
const LINES = [
  { time: 1500, text: '別讓燈熄滅', words: [W('別', 0, 300), W('讓', 300, 600), W('燈', 600, 1100), W('熄滅', 1100, 2700)] },
  { time: 5600, text: '我們在霓虹熄滅以前把名字寫進風裡', words: [W('我們', 0, 500), W('在', 500, 700), W('霓虹', 700, 1300), W('熄滅', 1300, 1900), W('以前', 1900, 2500), W('把', 2500, 2700), W('名字', 2700, 3400), W('寫進', 3400, 4000), W('風裡', 4000, 5600)] },
  { time: 12300, text: '夜還很長', words: [W('夜', 0, 400), W('還', 400, 700), W('很', 700, 1000), W('長', 1000, 2200)] },
  { time: 15600, text: '霧散了以後', words: [W('霧', 0, 400), W('散了', 400, 1000), W('以後', 1000, 2400)] },
  { time: 19100, text: '別讓燈熄滅', words: [W('別', 0, 300), W('讓', 300, 600), W('燈', 600, 1100), W('熄滅', 1100, 2700)] },
  { time: 23000, text: '我們在霓虹熄滅以前把名字寫進風裡', words: [W('我們', 0, 500), W('在', 500, 700), W('霓虹', 700, 1300), W('熄滅', 1300, 1900), W('以前', 1900, 2500), W('把', 2500, 2700), W('名字', 2700, 3400), W('寫進', 3400, 4000), W('風裡', 4000, 5600)] },
];
const SECTIONS = [{ start: 0, end: 12, label: 'verse' }, { start: 12, end: 99, label: 'chorus' }];
const LYRIC = new Set([...LINES.map((l) => l.text).join('')]);
const EXPOSE = ['buildPlan', 'depthMap', 'depthOn', 'layerHandoff', 'avatarZone', 'energyAt'];
const DS = (placement, extra) => Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1', jizuraBackLayer: '1' }, extra);
const META = { id: 'depth-test', title: '', sections: SECTIONS };

function env(role, ready, opts = {}) {
  const e = loadJizura({ pack: true, track: true, expose: EXPOSE, ...opts });
  const layer = fakeLayer(role);
  layer.backReady = ready;
  e.setLayer(layer);
  return e;
}
function play(e, ds, step = 97, until = 30000) {
  let m;
  const log = e.record(() => { m = e.mount(LINES, META, ds); for (let ms = 0; ms < until; ms += step) m.at(ms); });
  return { log, m };
}

test('depth parts are registered as special decor: never in the random pool, never in cut.decor', () => {
  const e = loadJizura({ pack: true });
  const D = e.J.DECOR.esBackBigWord;
  assert(D && D.depth === true && D.special === true && D.layer === 'back' && typeof D.back === 'function');
  assert(!e.J.DECOR_ORDER.includes('esBackBigWord'), '不進 DECOR_ORDER（規劃器抽不到）');
  assert.equal(JSON.stringify(e.J.ES_PACK.depth.map((r) => r[1])), JSON.stringify(['esBackBigWord']));
});

test('the lyric plan is byte-identical with depth on or off; the assignment is the same on both pages and never on consecutive cuts', () => {
  const ser = (p) => JSON.stringify({ cuts: p.cuts, events: p.events }, (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v));
  for (const placement of ['sides', 'full']) {
    const front = env('front', true), back = env('back', false);
    front.c.document.body.dataset = DS(placement, { jizuraBackLayer: '0' });
    const off = front.t.buildPlan(LINES, META);
    const offSer = ser(off);
    assert.equal(front.t.depthOn(), false);
    front.c.document.body.dataset = DS(placement);
    back.c.document.body.dataset = DS(placement);
    assert.equal(front.t.depthOn(), true);
    const pf = front.t.buildPlan(LINES, META), pb = back.t.buildPlan(LINES, META);
    const mf = front.t.depthMap(pf), mb = back.t.depthMap(pb);
    assert.equal(ser(pf), offSer, placement + '：plan 跟後景層關著時一樣');
    assert.equal(ser(pf), ser(pb));
    const rows = (m) => [...m.values()].map((r) => [r.index, r.key, JSON.stringify(r.P)]);
    assert.deepEqual(rows(mf), rows(mb), '前景頁、後景頁的指定一樣');
    assert(mf.size > 0, placement + '：測試歌要排到 depth 部件');
    const idx = [...mf.values()].map((r) => r.index).sort((a, b) => a - b);
    for (let i = 1; i < idx.length; i++) assert(idx[i] - idx[i - 1] >= 2, '同一個部件不用在相鄰的 cut');
    for (const r of mf.values()) {
      const c = pf.cuts[r.index];
      assert(c.line >= 0 && c.layout !== 'interlude' && c.dur >= 1, '只用在一般歌詞 cut');
      assert(r.P.text && [...r.P.text].length <= 3, '主角詞 1–3 字: ' + r.P.text);
      assert(c.text.includes(r.P.text) || (c.companion && (c.text + c.companion.text).includes(r.P.text)), '主角詞來自這個 cut');
    }
    // ser(pf) 已經比過：plan 物件本身沒有多出可列舉的欄位
    assert(!Object.keys(pf).includes('__jzDepth'));
  }
});

test('feature off, or no back source drawing: the lyrics source draws exactly what it draws without depth parts', () => {
  const noDepth = (e) => { e.J.DECOR.esBackBigWord.depth = false; };
  for (const placement of ['sides', 'full']) {
    for (const ready of [false, true]) {
      const a = env('front', ready), b = env('front', ready);
      noDepth(b);
      const la = play(a, DS(placement)).log, lb = play(b, DS(placement)).log;
      assert.equal(a.hash(la), b.hash(lb), placement + (ready ? '：後景在畫時前景也不變（背後大字沒有 front()）' : '：沒有後景來源'));
    }
  }
});

test('back page: lyric glyphs appear only through depth parts, and layouts only run on depth cuts', () => {
  const e = env('back', false);
  const J = e.J;
  let depthCalls = 0;
  const D = J.DECOR.esBackBigWord, back = D.back;
  const depthCanvases = new Set();
  D.back = function (env, ...a) { depthCalls++; return back.call(this, env, ...a); };
  const laid = new Set();
  for (const k of Object.keys(J.LAYOUTS)) {
    const L = J.LAYOUTS[k]; if (!L || !L.render) continue;
    const orig = L.render;
    L.render = function (env, ...rest) { if (env.cut && env.cut.companion !== true) laid.add(env.cut.index); return orig.call(this, env, ...rest); };
  }
  const { log, m } = play(e, DS('full'));
  e.c.document.body.dataset = DS('full');
  const depthIdx = new Set([...e.t.depthMap(e.t.buildPlan(LINES, META)).values()].map((r) => r.index));
  assert(depthCalls > 0 && depthIdx.size > 0, '後景頁有畫背後大字');
  assert(laid.size > 0);
  for (const i of laid) assert(depthIdx.has(i), '版面只為 depth cut 跑（探針）: cut ' + i);
  const lyricText = log.filter((l) => /\.(fillText|strokeText)\(/.test(l) && [...l].some((ch) => LYRIC.has(ch) && /[\u3400-\u9fff]/.test(ch)));
  assert(lyricText.length > 0, '後景頁畫出歌詞字（經由背後大字）');
  for (const l of lyricText) depthCanvases.add(l.split('.')[0]);
  const visible = m.container.children[0].children[0].__id;
  assert(!depthCanvases.has(visible), '歌詞字不直接畫在後景畫布上（背後大字畫在自己的離屏畫布再疊回來）');
  assert.equal(depthCanvases.size, 1, '只有背後大字的離屏畫布收到歌詞字: ' + [...depthCanvases].join(','));
  void depthCanvases;
});

test('glyphs handed to the part match the front page and carry sung times', () => {
  const e = env('back', false);
  const seen = [];
  const D = e.J.DECOR.esBackBigWord, back = D.back;
  D.back = function (env, glyphs, bb, P) { seen.push({ t: env.t, glyphs, bb, P, avatar: env.avatar, depth: env.depth }); return back.call(this, env, glyphs, bb, P); };
  play(e, DS('full'), 211);
  assert(seen.length > 5);
  const withGlyphs = seen.filter((s) => s.glyphs.length);
  assert(withGlyphs.length > 0, '探針拿到字');
  for (const s of withGlyphs) {
    assert(s.bb && s.bb.x1 > s.bb.x0 && s.bb.y1 > s.bb.y0);
    for (const g of s.glyphs) {
      assert(typeof g.ch === 'string' && g.m.length === 6 && Number.isFinite(g.x) && Number.isFinite(g.y) && g.size > 0);
      assert(g.part === 'main' || g.part === 'twin');
      if (g.k >= 0) assert(g.s <= g.e && Number.isInteger(g.w));
    }
  }
  assert(withGlyphs.some((s) => s.glyphs.some((g) => g.k >= 0 && g.s > 0)), '有逐字時間');
  const s0 = seen[0];
  assert.deepEqual([s0.avatar.x, s0.avatar.w].map(Math.round), [Math.round(0.33 * 1920), Math.round(0.34 * 1920)], '預設角色區域');
  assert(s0.depth.rest && typeof s0.depth.handoff === 'function' && typeof s0.depth.energyAt === 'function');
});

test('layer handoff: the incoming copy starts at least 2 frames early, the outgoing one ends at least 2 frames late, cross-fading', () => {
  const { layerHandoff } = loadJizura({ expose: EXPOSE }).t;
  const f = 1 / 30, tx = 10;
  for (const from of ['back', 'front']) {
    const to = from === 'back' ? 'front' : 'back';
    assert(layerHandoff(tx - 2 * f + 1e-3, tx, from)[to] > 0, from + '→' + to + '：進來的那層早 2 幀以上出現');
    assert(layerHandoff(tx + 2 * f - 1e-3, tx, from)[from] > 0, '離開的那層晚 2 幀以上才消失');
    for (let t = tx - 0.3; t <= tx + 0.3; t += 0.005) {
      const h = layerHandoff(t, tx, from);
      assert(Math.max(h.back, h.front) >= 0.999 || (h.back > 0 && h.front > 0), '任何時刻至少一層全亮，或兩層交疊');
    }
    assert.equal(layerHandoff(tx - 1, tx, from)[to], 0);
    assert.equal(layerHandoff(tx + 1, tx, from)[from], 0);
  }
});

test('back opacity dims only the background graphics and back decorations, not the page and not the depth glyphs', () => {
  const e = env('back', false);
  const { log, m } = play(e, DS('full', { jizuraBackOpacity: '60' }), 499);
  const canvas = m.container.children[0].children[0];
  assert(!canvas.style.opacity, '不再整張 CSS 變淡');
  const id = canvas.__id;
  assert(log.some((l) => l === id + ".globalCompositeOperation=destination-in"), '後景裝飾乘上濃淡');
  assert(log.some((l) => l === id + '.fillStyle=rgba(0,0,0,0.600)'));
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("drawBackgrounds(ctx2d, p, t, opt.scale, { alpha: op });") && tpl.includes("if (depthRec) drawDepth(ctx2d, p, t, opt.scale, cut, depthRec, 'back');"));
  assert(tpl.indexOf('if (op < 0.999) dimCanvas(ctx2d, op);') < tpl.indexOf("if (depthRec) drawDepth(ctx2d, p, t, opt.scale, cut, depthRec, 'back');"), '先壓濃淡再畫後景字');
});

test('audio: the back page loads beats/energy whenever the back layer is on (lazily, once per song); the restrained front page does not', () => {
  const calls = [];
  const fetch = (url) => { calls.push(String(url)); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, bpm: 120, beats: [0.5, 1, 1.5, 2, 2.5], energyRate: 50, energy: [0, 128, 255] }) }); };
  const back = env('back', false, { globals: { fetch, AbortController: undefined } });
  play(back, DS('full'), 499, 5000);
  assert.deepEqual(calls, ['/beatmap/depth-test'], '後景頁取一次');
  calls.length = 0;
  const front = env('front', true, { globals: { fetch } });
  play(front, DS('full'), 499, 5000);
  assert.deepEqual(calls, [], '內斂的前景頁不取（plan 不掛節拍，前後景字的位置才一致）');
  const off = env('back', false, { globals: { fetch } });
  play(off, DS('full', { jizuraBackLayer: '0' }), 499, 5000);
  assert.deepEqual(calls, [], '後景層關著不取');
  const { energyAt } = back.t;
  assert.equal(energyAt({ energy: [0, 1, 0.5], energyRate: 2 }, 0.6), 1);
  assert(Math.abs(energyAt({ energy: [0, 1, 0.5, 0.5], energyRate: 2 }, 1.5, 1) - 0.75) < 1e-9, '平均視窗');
  assert.equal(energyAt(null, 1), null);
});

test('clock: the back page follows the time the front page broadcasts, and falls back to its own clock when nothing is fresh', () => {
  const bus = new Set();
  class FakeBC { constructor(name) { this.name = name; bus.add(this); } postMessage(d) { for (const o of bus) if (o !== this && o.name === this.name && o.onmessage) o.onmessage({ data: d }); } close() { bus.delete(this); } }
  let wall = 1000000;
  const FakeDate = class extends Date { static now() { return wall; } };
  const g = { BroadcastChannel: FakeBC, Date: FakeDate };
  const front = env('front', true, { globals: g }), back = env('back', false, { globals: g });
  const frames = [];
  const orig = back.J.Renderer.prototype.frame;
  back.J.Renderer.prototype.frame = function (ctx, plan, t, opt) { if (opt && opt.layer === 'back') frames.push(t); return orig.call(this, ctx, plan, t, opt); };
  let fm, bm;
  front.record(() => { fm = front.mount(LINES, META, DS('full')); });
  back.record(() => { bm = back.mount(LINES, META, DS('full')); });
  // 前景頁以正常速度播放；後景頁自己的時鐘落後 0.3 秒
  for (let k = 0; k < 10; k++) { wall += 33; fm.at(4000 + k * 33); }
  wall += 10;
  bm.at(4000 + 9 * 33 - 300);
  assert(Math.abs(frames[frames.length - 1] - (4.297 + 0.01)) < 0.02, '跟著前景頁的時間（推算到現在）: ' + frames[frames.length - 1]);
  assert.equal(back.def.debugState().clock, 'front');
  wall += 1000; // 前景頁一秒沒消息（不在同一個 BroadcastChannel、或前景來源被關掉）
  bm.at(9000);
  assert(Math.abs(frames[frames.length - 1] - 9) < 1e-9, '退回自己的時鐘');
  assert.equal(back.def.debugState().clock, 'own');
});

test('character zone: settings in per-mille, defaults, clamping, and the provider seam', () => {
  const e = loadJizura({ expose: EXPOSE });
  const z = (ds) => { e.c.document.body.dataset = ds; return e.t.avatarZone(1920, 1080); };
  const d = z({});
  assert.deepEqual([d.x, d.y, d.w, d.h].map((v) => Math.round(v)), [634, 216, 653, 864]);
  assert.equal(Math.round(d.y + d.h), 1080, '預設貼齊下緣');
  const c = z({ jizuraAvatarX: '900', jizuraAvatarY: '0', jizuraAvatarW: '400', jizuraAvatarH: '1000' });
  assert(c.x + c.w <= 1920 + 1e-6, '框不超出畫面');
  e.c.window.ElitesandAvatarZone.provide(() => ({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }));
  const p = z({});
  assert.deepEqual([p.x, p.y, p.w, p.h].map((v) => Math.round(v)), [192, 216, 576, 432], 'OBS 自動帶入的接口');
  e.c.window.ElitesandAvatarZone.provide(null);
  // 設定管線
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  for (const [k, min, def] of [['X', 0, 330], ['Y', 0, 200], ['W', 50, 340], ['H', 50, 800]]) {
    assert(tpl.includes(`{ type: 'int', key: 'jizuraAvatar${k}', target: 'data:jizuraAvatar${k}', min: ${min}, max: 1000, default: ${def} }`));
  }
  const defaults = require('../public/js/lyric-template-defaults').templateDefaults('jizura');
  assert.deepEqual([defaults.jizuraAvatarX, defaults.jizuraAvatarY, defaults.jizuraAvatarW, defaults.jizuraAvatarH], [330, 200, 340, 800]);
  const handler = fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8');
  assert(handler.includes("for (const [key, min] of [['jizuraAvatarX', 0], ['jizuraAvatarY', 0], ['jizuraAvatarW', 50], ['jizuraAvatarH', 50]])"));
});

test('display page: back ready means visible in OBS; the Spout front only pairs with the Spout back output, never with OBS', () => {
  const display = fs.readFileSync(path.join(ROOT, 'public/js/display.js'), 'utf8');
  // OBS 前景只看 OBS 後景（ready）、Spout 前景只看 Spout 後景（spoutReady）：兩對互不影響
  assert(display.includes("const readyKey = isSpoutOutput ? 'spoutReady' : 'ready';"), 'Spout 不聽 OBS 後景來源的狀態');
  assert(display.includes("layerState.setBackReady(!!(status && status[readyKey] > 0))"));
  assert(display.includes("(isSpoutBack ? 'display-spout-back' : 'display-spout')"), 'Spout 後景另外註冊');
  assert(display.includes("window.addEventListener('obsSourceVisibleChanged'") && display.includes("window.addEventListener('obsSourceActiveChanged'"));
  assert(display.includes('const value = !!state.selfReady && backVisibility.visible();'), '回報的是 掛好 且 看得見');
  assert(display.includes("if (!window.obsstudio) return true;"), '不在 OBS 裡時照舊');
  assert(display.includes('backVisibility.install();'));
});

test('debug probe and clock channel: off by default, query-only, Spout uses its own channel', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("const PROBE_ON = QS.get('jzprobe') === '1';"));
  // 面板預覽、OBS、Spout（前景＋後景兩個離屏視窗）各用各的頻道：Spout 後景跟著 Spout 前景，不會聽到 OBS 或預覽的時間
  assert(tpl.includes("const CLOCK_CHANNEL = 'elitesand-jizura-clock:' + (QS.get('preview') === '1' ? 'preview' : QS.get('output') === 'spout' ? 'spout' : 'obs');"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(!html.includes('jzprobe'), '介面上沒有入口');
  // 探針開著時兩頁都畫時間碼，後景頁的緊貼在前景頁右邊
  const e = loadJizura({ expose: EXPOSE, globals: { window: { location: { search: '?jzprobe=1' } } } });
  e.setLayer(fakeLayer('front'));
  const { log } = (() => { let m; const lg = e.record(() => { m = e.mount(LINES, META, DS('full')); m.at(1234); }); return { log: lg, m }; })();
  assert(log.some((l) => /fillStyle=#ffea00/.test(l)), '前景頁的時間碼');
});

test('layout mode: the character zone is a resizable box in the lyrics preview (Lyric PV only), saved through the panel with undo', () => {
  const frame = fs.readFileSync(path.join(ROOT, 'public/js/preview-layout-frame.js'), 'utf8');
  const panel = fs.readFileSync(path.join(ROOT, 'public/js/preview-layout-panel.js'), 'utf8');
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  const display = fs.readFileSync(path.join(ROOT, 'public/js/display.js'), 'utf8');
  assert(frame.includes("function zoneOn() { const s = hooks.getSettings() || {}; return s.template === 'jizura' && typeof hooks.applyZone === 'function'; }"), '只有文字PV 才有角色區域框');
  assert(frame.includes("for (const h of L.RECT_HANDLES) {") && frame.includes("L.resizeRect({ ...common, handle: d.handle, keepRatio: d.shiftKey, min: zoneMinPx(d.id) })"), '八向把手、同一套縮放計算');
  assert(frame.includes("hooks.post({ type: 'lyric-layout:zone', phase: 'end', zone: finished.id, ...finished.current });"));
  assert(panel.includes("else if (data.type === 'lyric-layout:zone') onZoneMessage(data);") && panel.includes("history.push({ before: d.before, after: z, scope: d.template + ZONE_SUFFIX[id] });"), '面板收、記復原');
  assert(extras.includes('window.LyricZoneBridge = Object.freeze({'));
  assert(display.includes('applyZone: (z, id) => {'));
  // 頭臉框（版位「下半」才出現）：裡面的框先抓、各自的回彈保護與復原紀錄
  assert(frame.includes("const ZONE_IDS = ['head', 'zone'];") && frame.includes("if (id === 'head') return (hooks.getSettings() || {}).jizuraPlacement === 'bottom';"));
  assert(frame.includes("if (inside('head')) { startZoneDrag(e, 'head', null); return; }"), '頭臉框在角色框裡，要先抓頭臉框');
  assert(panel.includes("const ZONE_SUFFIX = { zone: '#zone', head: '#head' };"));
  assert(extras.includes("head: { norm: normalizeJizuraHead, keys: ['jizuraHeadX', 'jizuraHeadY', 'jizuraHeadW', 'jizuraHeadH'] },"));
  // 前景／後景大小：工具列是複製的，用 data 屬性；後景大小只對置中PV 有作用，鎖住時寫出原因
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(html.includes('data-layout-size="front"') && html.includes('data-layout-size="back"') && html.includes('data-layout-size-note="back"'));
  assert(panel.includes('if (backInput) backInput.disabled = !s.backEditable;') && panel.includes("t('previewLayout.backSizeFollows'"));
  assert(!/style="/.test(frame), '沒有 inline style 屬性');
  const i18n = require('../public/js/i18n');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) for (const k of ['previewLayout.avatarZone', 'previewLayout.headZone', 'previewLayout.frontSize', 'previewLayout.backSize', 'previewLayout.backSizeFollows', 'previewLayout.backSizeOff']) assert(i18n.catalogs[locale][k], locale + ' ' + k);
});

// ─── 背後大字的構圖：1／2 個字、3 個字以上不用、兩側模式跟歌詞欄的間距 ───
const A = { x: 0.33 * 1920, y: 0.2 * 1080, w: 0.34 * 1920, h: 0.8 * 1080 };
A.cx = A.x + A.w / 2; A.cy = A.y + A.h / 2;
const info = (text, extra) => Object.assign({ W: 1920, H: 1080, avatar: A, P: { text }, rest: { glyphs: [] }, sides: false }, extra);

test('big word: two characters stand on both sides of the character zone, each overlapping it by 15% of the glyph width', () => {
  const { bigWordLayout } = loadJizura({ pack: true }).J.ES_PACK;
  const L = bigWordLayout(info('熄滅'));
  assert(L && L.items.length === 2);
  assert(L.size >= 1080 * 0.5 - 1e-6 && L.size <= 1080 * 0.65 + 1e-6, '字高 50–65% 畫面高: ' + L.size);
  const [a, b] = L.items;
  assert.equal(a.y, b.y, '同一條基線');
  assert(a.x < A.x && b.x > A.x + A.w, '角色站在兩個字中間');
  const inL = (a.x + L.size / 2) - A.x, inR = (A.x + A.w) - (b.x - L.size / 2);
  for (const v of [inL, inR]) assert(v >= L.size * 0.12 - 1e-6 && v <= L.size * 0.18 + 1e-6, '壓進角色區域 12–18% 字寬: ' + v / L.size);
  assert(a.y > A.y && a.y < A.y + A.h * 0.5, '在角色區域的中上段');
});

test('big word: one character sits behind the head as a nameplate, wider than the zone and peeking above the head', () => {
  const { bigWordLayout } = loadJizura({ pack: true }).J.ES_PACK;
  const L = bigWordLayout(info('雪'));
  assert(L && L.items.length === 1);
  assert(Math.abs(L.items[0].x - A.cx) < 1e-6, '中心對準角色');
  assert(L.size >= A.w * 1.2 && L.size <= A.w * 1.7 + 1e-6, '約角色區域寬的 1.2–1.7 倍（畫面高度夠時 1.6）: ' + L.size / A.w);
  assert(L.box.y0 < A.y, '頭頂上方露出來');
  assert(L.box.x0 < A.x && L.box.x1 > A.x + A.w, '兩側露出來');
  assert(L.box.y1 <= 1080 && L.box.y0 >= 0, '不出畫面');
  // 角色區域更窄時（畫面高度不是限制）＝1.6 倍
  const narrow = { x: 860, y: 300, w: 300, h: 780 }; narrow.cx = narrow.x + 150;
  const N = bigWordLayout(info('雪', { avatar: narrow }));
  assert(Math.abs(N.size / narrow.w - 1.6) < 1e-6);
});

test('big word: three or more characters, Latin, or a long hero are not used; never stacked vertically', () => {
  const e = loadJizura({ pack: true, globals: { LyricPhrases: { analyze: (t) => ({ method: 'segmenter', phrases: [], heroes: [{ phrase: t.includes('寫進風裡') ? '寫進風裡' : t.includes('雪') ? '雪' : /[A-Za-z]/.test(t) ? 'Hold' : '熄滅' }] }) } } });
  const { bigWordLayout, depthHero } = e.J.ES_PACK;
  assert.equal(bigWordLayout(info('熄滅了')), null, '3 個字不用');
  const cut = { text: '別讓燈熄滅', start: 0, end: 4, dur: 4 };
  const ctx = (text) => ({ text, timeline: null, off: -1, twinOff: -1 });
  assert.equal(depthHero(cut, ctx('別讓燈熄滅')).text, '熄滅');
  assert.equal(depthHero(cut, ctx('那年的雪')).text, '雪');
  assert.equal(depthHero(cut, ctx('把名字寫進風裡')), null, '主角詞 3 個字以上：這個 cut 不用（不退回別的字）');
  assert.equal(depthHero(cut, ctx('Hold on')), null, '英文不用');
  assert(!e.J.DECOR.esBackBigWord.fits({ text: '把名字寫進風裡', start: 0, end: 4, dur: 4 }, ctx('把名字寫進風裡')));
  for (const t of ['熄滅', '雪']) { const L = bigWordLayout(info(t)); assert(new Set(L.items.map((i) => Math.round(i.y))).size === 1, '不直排'); }
});

test('big word, sides mode: keeps at least 4% of W from the side lyric columns, shrinks to 34% of H at most, else not used', () => {
  const { bigWordLayout } = loadJizura({ pack: true }).J.ES_PACK;
  const col = (x0, x1) => Array.from({ length: 5 }, (_, i) => ({ x: (x0 + x1) / 2, y: 250 + i * 150, size: Math.min(140, x1 - x0) })).concat([{ x: x0 + 10, y: 250, size: 20 }, { x: x1 - 10, y: 250, size: 20 }]);
  // 欄在畫面邊上：放得下，跟兩條欄都至少隔 4%
  const far = bigWordLayout(info('熄滅', { sides: true, rest: { glyphs: col(40, 220).concat(col(1700, 1880)) } }));
  assert(far, '欄離得遠時放得下');
  assert(far.size >= 1080 * 0.34 - 1e-6);
  assert(far.box.x0 >= 220 + 1920 * 0.04 - 1e-6 && far.box.x1 <= 1700 - 1920 * 0.04 + 1e-6, '跟歌詞欄至少隔 4% 畫面寬');
  // 欄排到角色區域邊上：縮到 34% 也放不下 → 不用
  assert.equal(bigWordLayout(info('熄滅', { sides: true, rest: { glyphs: col(287, 600).concat(col(1320, 1630)) } })), null);
  // 單字比較窄：同樣的欄放得下（字高照樣 ≥34%），欄再靠近就不用
  const one = bigWordLayout(info('雪', { sides: true, rest: { glyphs: col(287, 600).concat(col(1320, 1630)) } }));
  assert(one && one.size >= 1080 * 0.34 - 1e-6 && one.box.x0 >= 600 + 1920 * 0.04 - 1e-6 && one.box.x1 <= 1320 - 1920 * 0.04 + 1e-6);
  assert.equal(bigWordLayout(info('雪', { sides: true, rest: { glyphs: col(287, 800).concat(col(1120, 1630)) } })), null);
});

test('shared rule: no depth part on a busy front layout, or when the front covers too much (measured once per cut, not per frame)', () => {
  // busy 版面：規劃時就不排
  const e = env('front', true);
  e.c.document.body.dataset = DS('full');
  const p = e.t.buildPlan(LINES, META);
  const before = [...e.t.depthMap(p).values()].map((r) => r.index);
  assert(before.length > 0);
  const lay = p.cuts[before[0]].layout;
  e.J.LAYOUTS[lay].busy = true;
  const p2 = e.t.buildPlan(LINES, META);
  for (const r of e.t.depthMap(p2).values()) assert.notEqual(p2.cuts[r.index].layout, lay, 'busy 版面上不排 depth 部件');
  // 前景蓋住畫面：量測畫布（192×108）全部不透明 → 這個 cut 不畫；量測只在第一次要畫時做一次
  const b = env('back', false);
  const make = b.c.document.createElement;
  let reads = 0;
  b.c.document.createElement = (tag) => {
    const el = make(tag);
    if (String(tag).toLowerCase() === 'canvas') {
      const get = el.getContext;
      el.getContext = (...a) => { const ctx = get(...a); return new Proxy(ctx, { get(o, k) { if (k === 'getImageData') return (x, y, w, h) => { if (w === 192) reads++; return { data: new Uint8ClampedArray(w * h * 4).fill(255) }; }; return o[k]; } }); };
    }
    return el;
  };
  let calls = 0;
  const D = b.J.DECOR.esBackBigWord, back = D.back;
  D.back = function (...a) { calls++; return back.apply(this, a); };
  play(b, DS('full'), 97);
  assert.equal(calls, 0, '前景整片蓋住時不畫');
  const depthCuts = new Set([...b.t.depthMap(b.t.buildPlan(LINES, META)).values()].map((r) => r.index)).size;
  assert(reads > 0 && reads <= depthCuts, '每個 depth cut 最多量一次: ' + reads + '/' + depthCuts);
});
