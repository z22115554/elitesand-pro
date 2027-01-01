'use strict';
// 文字PV 後景層（jizuraBackLayer）：
// - 設定關、或設定開了但沒有後景來源連上時，前景頁的繪製指令跟加這個功能之前一模一樣（釘住舊版轉接層的雜湊）
// - 兩層時：前景不畫後景裝飾與背景圖形；後景頁的歌詞字只能由 depth 部件，或稽核過的短清單（背景 bigChar、tzBgGlyphField；
//   後景裝飾 watermarkKanji；轉接層 BACK_TEXT_ALLOW，2026-11-28 業主核准）畫。這裡這首歌沒排到清單裡的部件、也沒有 depth 部件＝一個歌詞字都沒有；
//   有 depth 部件的情形在 tests/jizura-depth-layer.test.js，清單部件在 tests/jizura-hero-bg.test.js；防呆：後景來源連上才切、斷線就退回，plan 不重排
// - 背景候選照稽核結果與開關（恐怖背景只在恐怖風開著時、濃厚以恐怖為主、安靜段只用安靜的、不收的永遠抽不到）
// - 拖放 kind 白名單、OBS 來源名稱、伺服器的後景連線狀態、設定管線與六語
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { loadJizura, fakeLayer, ROOT } = require('./helpers/jizura-vm');
require('./helpers/isolated-data').isolateThisProcess();

const AUDIT = require('./fixtures/jizura-backlayer-audit.json');
const EXPOSE = ['BACK_BG', 'planBackgrounds', 'backgroundsAt', 'buildPlan', 'OPTIN_HORROR', 'OPTIN_HEAVY', 'OPTIN_LARGE'];

// 中日英混合、第 5 句後有 9 秒空檔（自編假歌詞）
const LINES = ['走廊盡頭的燈又熄了一次', '廊下の灯りがまた消えた', 'The hallway light went out again', '別回頭 它就在你身後', '振り向かないで',
  'Do not turn around', '門縫底下有影子在等', '鏡の中のわたしが遅れてる'].map((text, i) => ({ time: 1500 + i * 3600 + (i >= 4 ? 9000 : 0), text }));
const SECTIONS = [{ start: 0, end: 12, label: 'verse' }, { start: 12, end: 30, label: 'chorus' }, { start: 30, end: 99, label: 'verse' }];
const LYRIC_CHARS = new Set([...LINES.map((l) => l.text).join('')].filter((ch) => /[\u3040-\u30ff\u3400-\u9fffA-Za-z]/.test(ch)));

// 加這個功能之前的轉接層（b57ed71）用同一個 drawLog() 算出來的值：12 種設定組合、每組掛載後畫 55 幀＋一次跳轉，
// 把假 canvas 收到的每一個 2D 指令（含參數）串起來的雜湊。
// 2026-11-28 業主核准放出被擋的上游部件（擴充池、自選開關後面；tests/fixtures/jizura-release-audit.json），擴充＋開關這組的畫面刻意改變，重新釘住；
// 預設（部件範圍＝標準、自選開關全關）另外用 PINNED_BASE 釘住，值是放出之前的轉接層（9c28498）算的——預設畫面一位元都沒變。
const PINNED_BEFORE = '4aa58f6bd7af4cb73e66085cb36f9cf3b83bebf6076e3daebafe8b5190c1751e';
const PINNED_BASE = '3e5c0a499c80c50274aa987824f59bb4822b14005d192eb4bc67183bdc28923a';
function drawLog(extra, layer, parts = 'extended', horrors = [0, 1]) {
  const crypto = require('node:crypto');
  const out = [];
  for (const placement of ['sides', 'full']) for (const mode of ['normal', 'chaotic']) for (const horror of horrors) {
    const env = loadJizura();
    if (layer) env.setLayer(layer());
    const ds = Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: parts },
      horror ? { jizuraHorror: '1', jizuraHorrorLevel: 'dense', jizuraLarge: '1' } : {}, extra);
    const log = env.record(() => { const m = env.mount(LINES, { id: 'pin-' + placement, title: 'Fake', sections: SECTIONS }, ds); for (let ms = 0; ms < 40000; ms += 733) m.at(ms); m.seek(5000); });
    out.push(env.hash(log) + ':' + log.length);
  }
  return crypto.createHash('sha256').update(out.join('|')).digest('hex');
}

test('setting off, or on with no back source connected: the lyrics source draws exactly what it drew before', () => {
  assert.equal(drawLog({}), PINNED_BEFORE, '沒設定');
  assert.equal(drawLog({ jizuraBackLayer: '0', jizuraBackOpacity: '100' }), PINNED_BEFORE, '明確關');
  // 開了但沒有後景來源（伺服器回報 0 個）：防呆退回單層，指令完全一樣
  assert.equal(drawLog({ jizuraBackLayer: '1' }, () => fakeLayer('front')), PINNED_BEFORE, '開了、沒有後景來源');
  // 預設部件範圍（標準）、沒開恐怖風：跟放出上游部件之前一模一樣
  assert.equal(drawLog({}, null, 'base', [0]), PINNED_BASE, '標準部件');
  assert.equal(drawLog({ jizuraBackLayer: '1' }, () => fakeLayer('front'), 'base', [0]), PINNED_BASE, '標準部件、開了、沒有後景來源');
});

test('the lyric plan is the same with the setting on or off (backgrounds are planned separately, only on the back page)', () => {
  const env = loadJizura({ expose: EXPOSE });
  const ser = (p) => JSON.stringify({ cuts: p.cuts, events: p.events, style: p.style, fx: p.fx }, (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v));
  for (const placement of ['sides', 'full']) for (const horror of [{}, { jizuraHorror: '1', jizuraHorrorLevel: 'dense' }]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal' }, horror);
    const off = ser(env.t.buildPlan(LINES, { id: 'plan-eq', sections: SECTIONS }));
    env.c.document.body.dataset.jizuraBackLayer = '1';
    const on = env.t.buildPlan(LINES, { id: 'plan-eq', sections: SECTIONS });
    assert.equal(ser(on), off, placement);
    assert(on.cuts.every((c) => c.bg === 'none'), '歌詞 cut 不帶背景（背景不在前景畫）');
  }
});

// 在 VM 裡把引擎的每個裝飾／版面／背景包一層，記下誰被畫了
function instrument(env) {
  const { J } = env;
  const calls = { back: 0, front: 0, layout: 0, bg: 0, bgKeys: new Set() };
  for (const k of J.DECOR_ORDER) {
    const D = J.DECOR[k]; if (!D || !D.draw) continue;
    const orig = D.draw;
    D.draw = function (...a) { calls[D.layer === 'back' ? 'back' : 'front']++; return orig.apply(this, a); };
  }
  for (const k of Object.keys(J.LAYOUTS)) {
    const L = J.LAYOUTS[k]; if (!L || !L.render) continue;
    const orig = L.render;
    L.render = function (...a) { calls.layout++; return orig.apply(this, a); };
  }
  for (const k of J.BG_ORDER) {
    const B = J.BG[k]; if (!B || !B.draw || k === 'none') continue;
    const orig = B.draw;
    B.draw = function (...a) { calls.bg++; calls.bgKeys.add(k); return orig.apply(this, a); };
  }
  return calls;
}

function playThrough(role, ready, ds) {
  const env = loadJizura();
  const layer = fakeLayer(role);
  layer.backReady = ready;
  env.setLayer(layer);
  const calls = instrument(env);
  // 歌的 id 決定亂數：2026-11-28 擴充池多了放出的上游部件後，原本的 'two-layers' 剛好一個後景裝飾都沒排到，改用有排到的 id
  const log = env.record(() => { const m = env.mount(LINES, { id: 'two-layers-2', title: 'Fake', sections: SECTIONS }, ds); for (let ms = 0; ms < 44000; ms += 211) m.at(ms); });
  return { env, layer, calls, log };
}

test('two layers: the lyrics source drops the back decorations; without depth parts the back source draws no lyrics', () => {
  const ds = { jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'chaotic', jizuraParts: 'extended', jizuraBackLayer: '1', jizuraLarge: '1' };
  const single = playThrough('front', false, ds);
  assert(single.calls.back > 0, '測試歌要排到後景裝飾（單層時畫在前景）');
  assert.equal(single.calls.bg, 0, '單層時不畫背景圖形（透明模式本來就不畫）');
  const front = playThrough('front', true, ds);
  assert.equal(front.calls.back, 0, '兩層時前景不畫後景裝飾');
  assert.equal(front.calls.bg, 0, '前景永遠不畫背景圖形');
  assert(front.calls.layout > 0 && front.calls.front > 0, '前景照樣畫歌詞與前景裝飾');
  const back = playThrough('back', false, ds);
  assert.equal(back.calls.layout, 0, '沒有 depth 部件時後景不排歌詞版面（後景頁只為 depth cut 跑版面）');
  assert.equal(back.calls.front, 0, '後景不畫前景裝飾');
  assert(back.calls.back > 0, '後景畫後景裝飾');
  assert(back.calls.bg > 0, '後景畫背景圖形');
  const cjk = (ch) => /[\u3040-\u30ff\u3400-\u9fff]/.test(ch) && LYRIC_CHARS.has(ch);
  const lyricText = back.log.filter((l) => /\.(fillText|strokeText)\(/.test(l) && [...l].some(cjk));
  assert(single.log.some((l) => /\.(fillText|strokeText)\(/.test(l) && [...l].some(cjk)), '對照：前景會畫出歌詞的字');
  assert.deepEqual(lyricText, [], '後景頁的歌詞字只能由 depth 部件或稽核清單畫：這首歌兩者都沒有就一個都沒有');
  assert.deepEqual(back.layer.reported, [true], '後景頁掛好就回報在畫了');
  for (const k of back.calls.bgKeys) assert(AUDIT.parts[k] && AUDIT.parts[k].verdict === 'ok', '只用稽核通過的背景: ' + k);
});

test('fallback: the lyrics source switches to front-only when a back source is drawing, and back when it leaves — without replanning', () => {
  const env = loadJizura();
  const layer = fakeLayer('front');
  env.setLayer(layer);
  const frames = [];
  const orig = env.J.Renderer.prototype.frame;
  env.J.Renderer.prototype.frame = function (ctx, plan, t, opt) { if (!opt.fast) frames.push({ plan, layer: opt.layer || null }); return orig.call(this, ctx, plan, t, opt); };
  const m = env.mount(LINES, { id: 'fallback', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'sides', jizuraBackLayer: '1' });
  m.at(4000);
  const plan0 = frames[frames.length - 1].plan;
  assert.equal(frames[frames.length - 1].layer, null, '還沒有後景來源：單層');
  const n = frames.length;
  layer.setBackReady(true); // 暫停中也要立刻重畫
  assert.equal(frames.length, n + 1, '狀態一變就重畫一次');
  assert.equal(frames[frames.length - 1].layer, 'front');
  m.at(4100);
  assert.equal(frames[frames.length - 1].layer, 'front');
  layer.setBackReady(false);
  assert.equal(frames[frames.length - 1].layer, null, '後景來源斷線：退回單層');
  assert(frames.every((f) => f.plan === plan0), '切換過程 plan 不重排');
  // 設定關：就算有後景來源也照單層
  env.c.document.body.dataset.jizuraBackLayer = '0';
  env.c.def.onSettings({}, m.tctx);
  layer.setBackReady(true);
  assert.equal(frames[frames.length - 1].layer, null);
});

test('back mode "center": the back page draws a whole centered lyric PV over the background; the lyrics source stays single-layer', () => {
  const ds = { jizuraPlacement: 'sides', jizuraFlair: 'restrained', lyricIntensity: 'chaotic', jizuraParts: 'extended', jizuraBackLayer: '1', jizuraLarge: '1', jizuraBackMode: 'center' };
  // 前景：就算後景頁在畫也不交出後景裝飾、不畫背後大字——指令跟單層一模一樣（使用者選的版位照舊）
  const single = playThrough('front', false, ds);
  const front = playThrough('front', true, ds);
  assert.equal(single.env.hash(front.log), single.env.hash(single.log), '前景跟單層一模一樣');
  assert(front.calls.back > 0, '後景裝飾照樣畫在前景');
  assert.equal(front.calls.bg, 0, '前景永遠不畫背景圖形');
  assert.equal(front.env.c.def.debugLayouts().placement, 'sides', '前景照使用者選的版位');
  // 後景：原構圖置中的整份文字PV（版面、歌詞、前景＋後景裝飾）＋背景圖形
  const back = playThrough('back', false, ds);
  assert.equal(back.env.c.def.debugLayouts().placement, 'full', '後景用原構圖置中');
  assert(back.calls.layout > 0, '後景排歌詞版面');
  assert(back.calls.front > 0 && back.calls.back > 0, '前景與後景裝飾都畫');
  assert(back.calls.bg > 0, '後景畫背景圖形');
  const cjk = (ch) => /[\u3040-\u30ff\u3400-\u9fff]/.test(ch) && LYRIC_CHARS.has(ch);
  assert(back.log.some((l) => /\.(fillText|strokeText)\(/.test(l) && [...l].some(cjk)), '後景畫出歌詞的字');
  assert.deepEqual(back.layer.reported, [true], '後景頁掛好就回報在畫了');
  assert.equal(back.env.c.def.debugDepth?.() ? back.env.c.def.debugDepth().on : false, false, '文字PV 置中不畫背後大字');
  for (const k of back.calls.bgKeys) assert(AUDIT.parts[k] && AUDIT.parts[k].verdict === 'ok', '只用稽核通過的背景: ' + k);
  // 預設（depth）照舊：不設定 jizuraBackMode 跟明確選 depth 一樣
  const depthDs = Object.assign({}, ds, { jizuraBackMode: 'depth' });
  const defDs = Object.assign({}, ds); delete defDs.jizuraBackMode;
  assert.equal(single.env.hash(playThrough('front', true, depthDs).log), single.env.hash(playThrough('front', true, defDs).log), '沒設定＝depth（前景）');
  assert.equal(single.env.hash(playThrough('back', false, depthDs).log), single.env.hash(playThrough('back', false, defDs).log), '沒設定＝depth（後景）');
});

// ─── 下半、頭臉框、前景／後景大小（整層的矩形）───
// VM 的頁面是 1280×720：原本的畫布矩形＝整個頁面
const canvasOf = (m) => m.container.children[0].children[0];
const px = (v) => Math.round(parseFloat(v) * 10) / 10;
const rectOf = (cv) => [cv.style.left, cv.style.top, cv.style.width, cv.style.height].map(px);

test('placement bottom: the whole lyrics layer sits below the face box (edges inside the frame fade out); size scales the layer', () => {
  const env = loadJizura();
  env.setLayer(fakeLayer('front'));
  // 頭臉框 y=200‰ h=260‰ → 下緣 46%，再留 2% → 上緣 0.48×720＝345.6；16:9 → 寬 665.6，水平置中
  const m = env.mount(LINES, { id: 'bottom', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'bottom', jizuraHeadX: '400', jizuraHeadY: '200', jizuraHeadW: '200', jizuraHeadH: '260' });
  m.at(4000);
  const cv = canvasOf(m);
  assert.deepEqual(rectOf(cv), [307.2, 345.6, 665.6, 374.4]);
  assert(/linear-gradient/.test(cv.style.webkitMaskImage) && cv.style.webkitMaskComposite === 'source-in', '落在畫面中間的邊淡出');
  assert.equal(env.c.def.debugLayouts().placement, 'bottom');
  assert.equal(env.c.def.debugLayouts().flair, 'restrained', '下半的華麗度自動＝內斂');
  // 頭臉框往下拉：歌詞跟著往下
  env.c.document.body.dataset.jizuraHeadY = '300';
  env.c.def.onSettings({}, m.tctx);
  assert.equal(rectOf(cv)[1], 417.6);
  // 前景大小 120%：貼著底邊放大
  env.c.document.body.dataset.jizuraHeadY = '200';
  env.c.document.body.dataset.jizuraFrontScale = '120';
  env.c.def.onSettings({}, m.tctx);
  const r = rectOf(cv);
  assert.equal(Math.round(r[1] + r[3]), 720, '貼底');
  assert.equal(Math.round(r[3]), Math.round(374.4 * 1.2));
  // 兩側、大小 100：畫布跟以前一樣鋪滿、沒有遮罩
  const e2 = loadJizura(); e2.setLayer(fakeLayer('front'));
  const m2 = e2.mount(LINES, { id: 'bottom', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'sides' });
  m2.at(4000);
  assert.deepEqual(rectOf(canvasOf(m2)), [0, 0, 1280, 720]);
  assert.equal(canvasOf(m2).style.webkitMaskImage, undefined, '鋪滿時不碰遮罩');
  // 兩側＋前景大小 80%：以中心縮小，四邊淡出
  e2.c.document.body.dataset.jizuraFrontScale = '80';
  e2.c.def.onSettings({}, m2.tctx);
  assert.deepEqual(rectOf(canvasOf(m2)), [128, 72, 1024, 576]);
  assert(/linear-gradient/.test(canvasOf(m2).style.webkitMaskImage));
});

test('back page follows the front rectangle in 背後大字 mode, and uses its own size in 置中PV mode (background stays full screen)', () => {
  const fitDraws = (log) => log.filter((l) => /\.drawImage\(canvas\d+,0,0,1280,720,/.test(l));
  // 背後大字：前景是下半 → 後景裝飾與背後大字整張搬進同一個矩形
  const env = loadJizura(); env.setLayer(fakeLayer('back'));
  const log = env.record(() => { const m = env.mount(LINES, { id: 'two-layers-2', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'bottom', jizuraBackLayer: '1', jizuraParts: 'extended', lyricIntensity: 'chaotic' }); m.at(4000); });
  assert(fitDraws(log).some((l) => l.endsWith(',307.2,345.6,665.6,374.4)')), '搬進前景的矩形');
  // 置中PV＋後景大小 80%：以中心縮小；前景是下半也不影響後景的 PV
  const e2 = loadJizura(); e2.setLayer(fakeLayer('back'));
  const log2 = e2.record(() => { const m = e2.mount(LINES, { id: 'two-layers-2', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'bottom', jizuraBackLayer: '1', jizuraBackMode: 'center', jizuraBackScale: '80' }); m.at(4000); });
  assert(fitDraws(log2).some((l) => l.endsWith(',128,72,1024,576)')));
  // 大小 100、兩側：不搬（跟以前一樣）
  const e3 = loadJizura(); e3.setLayer(fakeLayer('back'));
  const log3 = e3.record(() => { const m = e3.mount(LINES, { id: 'two-layers-2', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'sides', jizuraBackLayer: '1', jizuraBackMode: 'center' }); m.at(4000); });
  assert.deepEqual(fitDraws(log3), []);
});

test('back seed: 置中PV with the same seed plans exactly like a centred front; a different seed gives another plan', () => {
  const env = loadJizura({ expose: EXPOSE });
  const ser = (p) => JSON.stringify({ cuts: p.cuts, events: p.events, style: p.styleKey }, (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v));
  const meta = { id: 'seed-song', sections: SECTIONS };
  env.setLayer(fakeLayer('front'));
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained' };
  const frontFull = ser(env.t.buildPlan(LINES, meta));
  env.setLayer(fakeLayer('back'));
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', jizuraBackLayer: '1', jizuraBackMode: 'center' };
  assert.equal(ser(env.t.buildPlan(LINES, meta)), frontFull, '沒設定＝跟前景同一組');
  env.c.document.body.dataset.jizuraBackSeed = 'same';
  assert.equal(ser(env.t.buildPlan(LINES, meta)), frontFull);
  env.c.document.body.dataset.jizuraBackSeed = 'different';
  assert.notEqual(ser(env.t.buildPlan(LINES, meta)), frontFull, '另一組');
  // 前景頁不受後景種子影響
  env.setLayer(fakeLayer('front'));
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', jizuraBackSeed: 'different', jizuraBackLayer: '1', jizuraBackMode: 'center' };
  assert.equal(ser(env.t.buildPlan(LINES, meta)), frontFull);
});

test('back interlude: 置中PV follows the front by default and can pick its own interlude screen; the front never reads it', () => {
  const env = loadJizura({ expose: EXPOSE });
  const meta = { id: 'interlude-song', sections: SECTIONS };
  const layouts = (p) => p.cuts.filter((c) => c.layout === 'interlude' || c.layout === 'esBeatGrid').map((c) => c.layout + ':' + ((c.params && c.params.variant) || '')).join(',');
  const back = { jizuraPlacement: 'full', jizuraFlair: 'restrained', jizuraBackLayer: '1', jizuraBackMode: 'center' };
  env.setLayer(fakeLayer('back'));
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'beats' }, back);
  const follow = layouts(env.t.buildPlan(LINES, meta));
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'beats', jizuraBackInterlude: 'follow' }, back);
  assert.equal(layouts(env.t.buildPlan(LINES, meta)), follow, 'follow＝沒設定');
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'auto', jizuraBackInterlude: 'beats' }, back);
  assert.equal(layouts(env.t.buildPlan(LINES, meta)), follow, '後景自己選數拍格＝前景選數拍格時的樣子');
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'beats', jizuraBackInterlude: 'off' }, back);
  assert.notEqual(layouts(env.t.buildPlan(LINES, meta)), follow, '後景另外選不顯示');
  // 前景頁不看後景的間奏設定
  env.setLayer(fakeLayer('front'));
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'beats', jizuraBackInterlude: 'off' }, back);
  const front = layouts(env.t.buildPlan(LINES, meta));
  env.c.document.body.dataset = Object.assign({ jizuraInterlude: 'beats' }, back);
  assert.equal(layouts(env.t.buildPlan(LINES, meta)), front);
  // 設定管線
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'enum', key: 'jizuraBackInterlude', target: 'data:jizuraBackInterlude', values: ['follow', 'auto', 'rings', 'off', 'beats'], default: 'follow' }"));
  assert.equal(require('../public/js/lyric-template-defaults').templateDefaults('jizura').jizuraBackInterlude, 'follow');
  assert(fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8').includes("!['follow', 'auto', 'rings', 'off', 'beats'].includes(out[id].jizuraBackInterlude)"));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8').includes("out[id].jizuraBackInterlude = 'follow'"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(html.includes('id="jizura-backinterlude-buttons"') && html.includes('data-new-feature="jizura-back-interlude"'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8').includes("'jizura-back-interlude':"));
  const i18n = require('../public/js/i18n');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) for (const k of ['jizura.backInterludeLabel', 'jizura.backInterludeFollow', 'jizura.backInterludeFollowTitle']) assert(i18n.catalogs[locale][k], locale + ' ' + k);
});

test('back mode switch while paused: the lyrics source returns to single-layer immediately, the back page replans as centered', () => {
  const env = loadJizura();
  const layer = fakeLayer('front');
  layer.backReady = true;
  env.setLayer(layer);
  const frames = [];
  const orig = env.J.Renderer.prototype.frame;
  env.J.Renderer.prototype.frame = function (ctx, plan, t, opt) { if (!opt.fast) frames.push({ plan, layer: opt.layer || null }); return orig.call(this, ctx, plan, t, opt); };
  const m = env.mount(LINES, { id: 'mode-switch', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'sides', jizuraBackLayer: '1' });
  m.at(4000);
  assert.equal(frames[frames.length - 1].layer, 'front', 'depth：後景在畫就只畫前景');
  const plan0 = frames[frames.length - 1].plan;
  env.c.document.body.dataset.jizuraBackMode = 'center';
  env.c.def.onSettings({}, m.tctx);
  assert.equal(frames[frames.length - 1].layer, null, 'center：前景退回單層');
  assert.equal(frames[frames.length - 1].plan.cuts.length, plan0.cuts.length);
  // 後景頁：換成 center 要重排（版位變原構圖置中）
  const b = loadJizura();
  b.setLayer(fakeLayer('back'));
  const bm = b.mount(LINES, { id: 'mode-switch', title: 'Fake', sections: SECTIONS }, { jizuraPlacement: 'sides', jizuraBackLayer: '1' });
  bm.at(4000);
  assert.equal(b.c.def.debugLayouts().placement, 'sides');
  b.c.document.body.dataset.jizuraBackMode = 'center';
  b.c.def.onSettings({}, bm.tctx);
  assert.equal(b.c.def.debugLayouts().placement, 'full');
  // 華麗度「自動」看使用者自己的版位（兩側＝內斂），跟面板顯示的一樣；不因後景強制置中就偷偷升成華麗
  assert.equal(b.c.def.debugLayouts().flair, 'restrained');
  b.c.document.body.dataset.jizuraPlacement = 'full';
  b.c.def.onSettings({}, bm.tctx);
  assert.equal(b.c.def.debugLayouts().flair, 'ornate', '使用者自己選置中時照舊是華麗');
});

test('back source with the setting off stays fully transparent and does not even plan', () => {
  const env = loadJizura();
  const layer = fakeLayer('back');
  env.setLayer(layer);
  const calls = instrument(env);
  let m;
  const log = env.record(() => { m = env.mount(LINES, { id: 'off', sections: SECTIONS }, { jizuraPlacement: 'full', jizuraFlair: 'restrained' }); for (let ms = 0; ms < 20000; ms += 500) m.at(ms); });
  assert.equal(calls.back + calls.front + calls.layout + calls.bg, 0);
  const visible = m.container.children[0].children[0].__id; // #jizura-root 裡的畫布
  const mine = log.filter((l) => l.startsWith(visible + '.'));
  assert(mine.length > 0 && mine.every((l) => /\.clearRect\(|\.(width|height)=/.test(l)), '只有清空畫布: ' + mine.filter((l) => !/\.clearRect\(|\.(width|height)=/.test(l)).slice(0, 3).join(' '));
  assert.equal(env.def.debugState().plan, 0, '沒有規劃');
});

// ─── 背景候選 ───
function blocksFor(env, ds, seeds, lines = LINES) {
  const out = [];
  for (const id of seeds) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraBackLayer: '1' }, ds);
    const p = env.t.buildPlan(lines, { id, sections: SECTIONS });
    for (const b of env.t.planBackgrounds(p)) out.push(Object.assign({ id }, b));
  }
  return out;
}
const SEEDS = Array.from({ length: 60 }, (_, i) => 'song-' + i);
const LONG = Array.from({ length: 30 }, (_, i) => ({ time: 1000 + i * 3000, text: LINES[i % LINES.length].text }));
const LONG_SECTIONS = [{ start: 0, end: 30, label: 'verse' }, { start: 30, end: 60, label: 'chorus' }, { start: 60, end: 999, label: 'outro' }];

test('BACK_BG is exactly the accepted rows of the audit fixture; rejected backgrounds can never be drawn', () => {
  const env = loadJizura({ expose: EXPOSE });
  const accepted = Object.entries(AUDIT.parts).filter(([, r]) => r.verdict === 'ok').map(([k, r]) => [k, r.needs, r.quiet ? 1 : 0]);
  assert.equal(JSON.stringify(env.t.BACK_BG.map(([k, n, q]) => [k, n, q ? 1 : 0])), JSON.stringify(accepted));
  assert.equal(Object.keys(AUDIT.parts).length, env.J.BG_ORDER.length - 1, '稽核涵蓋引擎全部背景');
  const rejected = new Set(Object.entries(AUDIT.parts).filter(([, r]) => r.verdict !== 'ok').map(([k]) => k));
  const all = blocksFor(env, { jizuraHorror: '1', jizuraHeavy: '1', jizuraLarge: '1', lyricIntensity: 'chaotic' }, SEEDS)
    .concat(blocksFor(env, { jizuraHorror: '1', jizuraHorrorLevel: 'dense', jizuraHeavy: '1' }, SEEDS));
  assert(all.some((b) => b.key !== 'none'));
  for (const b of all) assert(!rejected.has(b.key), '抽到不收的背景: ' + b.key);
});

test('horror backgrounds only with horror parts on; dense is mostly horror; quiet sections only use quiet ones; switches gate heavy and large', () => {
  const env = loadJizura({ expose: EXPOSE });
  const { OPTIN_HORROR, OPTIN_HEAVY, OPTIN_LARGE } = env.t;
  const need = Object.fromEntries(env.t.BACK_BG.map(([k, n, q]) => [k, { n, q }]));
  const isHorror = (k) => !!(need[k] && need[k].n & OPTIN_HORROR);
  const plain = blocksFor(env, {}, SEEDS, LONG);
  assert(plain.filter((b) => b.key !== 'none').length > 20);
  assert(!plain.some((b) => isHorror(b.key)), '恐怖風關著不出現恐怖背景');
  assert(!plain.some((b) => b.key !== 'none' && (need[b.key].n & (OPTIN_HEAVY | OPTIN_LARGE))), '沒開高耗能／大面積就不用需要它們的背景');
  const accent = blocksFor(env, { jizuraHorror: '1' }, SEEDS, LONG);
  assert(accent.some((b) => isHorror(b.key)), '點綴：恐怖背景會出現');
  const dense = blocksFor(env, { jizuraHorror: '1', jizuraHorrorLevel: 'dense' }, SEEDS, LONG).filter((b) => b.key !== 'none');
  const share = dense.filter((b) => isHorror(b.key)).length / dense.length;
  assert(share >= 0.7, '濃厚：恐怖背景為主 ' + share.toFixed(2));
  // 安靜段（主歌／前奏／尾奏，或沉穩強度整首）只用 quiet 的背景
  for (const ds of [{}, { jizuraHorror: '1' }, { jizuraHorror: '1', jizuraHorrorLevel: 'dense' }]) {
    const calm = blocksFor(env, Object.assign({ lyricIntensity: 'calm' }, ds), SEEDS, LONG).filter((b) => b.key !== 'none');
    assert(calm.length > 10);
    for (const b of calm) assert(need[b.key].q, '沉穩只用安靜背景: ' + b.key);
  }
  // 背景段：段落交界一定換段、每段不超過 6 句、首尾相接
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraBackLayer: '1' };
  const p = env.t.buildPlan(LONG, { id: 'blocks', sections: LONG_SECTIONS });
  const blocks = env.t.planBackgrounds(p);
  for (let i = 0; i < blocks.length; i++) {
    assert(blocks[i].lines[1] - blocks[i].lines[0] + 1 <= 6);
    if (i) assert.equal(blocks[i].t0, blocks[i - 1].t1);
  }
  // 淡入淡出：段落交界前後兩個背景交叉，頭尾淡入淡出，跨過句間空檔不斷
  const withBg = blocks.findIndex((b, i) => i > 0 && b.key !== 'none' && blocks[i - 1].key !== 'none');
  if (withBg > 0) {
    const at = env.t.backgroundsAt(blocks, blocks[withBg].t0 + 0.4);
    assert.equal(at.length, 2);
    assert(Math.abs(at[0].alpha + at[1].alpha - 1) < 1e-6);
  }
});

test('drag into OBS: fixed kinds only, the back source names say "below the avatar" in six languages with OS-safe file names', () => {
  const launcher = require('../server/services/obs-launcher');
  const shell = fs.readFileSync(path.join(ROOT, 'electron/shell.js'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'electron/preload.js'), 'utf8');
  const ui = fs.readFileSync(path.join(ROOT, 'public/js/app-obs-launcher.js'), 'utf8');
  // 既有兩個來源的檔名不變
  assert.equal(launcher.LAUNCHERS.lyrics.file, 'Elitesand-Pro-Lyrics.html');
  assert.equal(launcher.LAUNCHERS.setlist.file, 'Elitesand-Pro-Setlist.html');
  const marker = { 'zh-TW': '角色下方', en: 'below avatar', ja: 'キャラクターの下', ko: '캐릭터 아래', 'zh-CN': '角色下方', es: 'debajo del avatar' };
  assert.deepEqual(Object.keys(launcher.BACK_LAUNCHERS), ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']);
  const i18n = require('../public/js/i18n');
  for (const [locale, spec] of Object.entries(launcher.BACK_LAUNCHERS)) {
    const file = launcher.backFileName(locale);
    assert(spec.name.includes(marker[locale]), locale + ' 名稱要寫放在角色下面');
    assert(!/[\\/:*?"<>|\u0000-\u001f]/.test(file) && !/[ .]$/.test(file.replace(/\.html$/, '')), locale + ' 檔名要三個作業系統都合法: ' + file);
    assert(Buffer.byteLength(file) < 200);
    // 主程序的對照表跟伺服器一致
    assert(shell.includes(`'${locale}': '${file}'`) || shell.includes(`${locale}: '${file}'`), 'shell.js 要有 ' + file);
    // 拖 URL 用的名稱（layer-name）同一套字樣
    assert.equal(i18n.catalogs[locale]['system.obsLauncherBackSourceName'], spec.name);
  }
  // 後景啟動頁：導到 /display?layer=back，保留 OBS 端加的查詢字串
  const html = launcher.buildLauncherHtml({ kind: 'lyrics-back', port: 3456, locale: 'en' });
  assert(html.includes('"/display"') && html.includes('var QUERY = "layer=back";') && html.includes("search = search ? search + '&' + QUERY : '?' + QUERY;"));
  assert(html.includes('background:transparent!important') && !/<(div|p|h1|span|img)\b/i.test(html));
  assert(!launcher.buildLauncherHtml({ kind: 'lyrics', port: 3456 }).includes('QUERY'), '既有歌詞啟動頁內容不變');
  assert.throws(() => launcher.backFileName('fr'));
  // 白名單：preload 與主程序只認固定 kind／語言，路徑由主程序決定
  assert(preload.includes("else if (kind === 'lyrics-back' && ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].includes(locale)) ipcRenderer.send('elitesand:obs-launcher-drag', kind, locale);"));
  assert(preload.includes("if (kind === 'lyrics' || kind === 'setlist') ipcRenderer.send('elitesand:obs-launcher-drag', kind);"));
  const handler = shell.slice(shell.indexOf("ipcMain.on('elitesand:obs-launcher-drag'"));
  assert(handler.includes("kind === 'lyrics-back' && Object.prototype.hasOwnProperty.call(OBS_BACK_LAUNCHER_FILES, locale) ? OBS_BACK_LAUNCHER_FILES[locale] : null"));
  assert(handler.includes('if (event?.sender !== window.webContents) return;'));
  // 瀏覽器拖 URL：OBS 用 layer-name 當來源名稱
  assert(ui.includes("url.searchParams.set('layer-name', backSourceName())") && ui.includes("url.searchParams.set('layer', 'back')"));
  const index = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(index.includes('data-launcher="lyrics-back"') && index.includes('data-launcher-copy="lyrics-back"') && index.includes('id="lyrics-back-url-general"'));
  const written = launcher.writeLaunchers({ port: 3456, fsImpl: { mkdirSync() {}, readFileSync() { throw new Error('ENOENT'); }, writeFileSync() {}, renameSync() {} } });
  assert.equal(Object.keys(written.files).length, 2, '既有兩個不變');
  assert.equal(Object.keys(written.backFiles).length, 6);
});

test('server: back sources are counted separately, only they can report ready, and leaving drops the count', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-back-layer-'));
  try {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'jizura-back-layer-socket-child.js'), ROOT, dataDir], { cwd: ROOT, encoding: 'utf8', timeout: 40000, windowsHide: true });
    const at = r.stdout.lastIndexOf('__BACK_LAYER__');
    assert(at >= 0, r.stdout + r.stderr);
    const res = JSON.parse(r.stdout.slice(at + '__BACK_LAYER__'.length).trim().split(/\r?\n/, 1)[0]);
    assert(res.ok, res.error);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('settings pipeline: declared, validated, persisted with defaults, panel controls, NEW badge, release notes and six languages', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'bool01', key: 'jizuraBackLayer', target: 'data:jizuraBackLayer', default: false }"));
  assert(tpl.includes("{ type: 'int', key: 'jizuraBackOpacity', target: 'data:jizuraBackOpacity', min: 20, max: 100, default: 100 }"));
  const defaults = require('../public/js/lyric-template-defaults').templateDefaults('jizura');
  assert.equal(defaults.jizuraBackLayer, false); assert.equal(defaults.jizuraBackOpacity, 100);
  const server = require('../server/state/app-state.js').createAppState({ emit() {} }).playState.lyricSettings.lyricTemplateSettings.jizura;
  assert.equal(server.jizuraBackLayer, false); assert.equal(server.jizuraBackOpacity, 100);
  const handler = fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8');
  assert(handler.includes("'jizuraHorrorPalette', 'jizuraBackLayer']") && handler.includes('out[id].jizuraBackOpacity < 20 || out[id].jizuraBackOpacity > 100'));
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert(extras.includes("{ id: 'ls-jizura-back-layer', key: 'jizuraBackLayer' }") && extras.includes("key: 'jizuraBackOpacity'"));
  assert(extras.includes("out[id].jizuraBackLayer = out[id].jizuraBackLayer === true"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(html.includes('id="jizura-backlayer-field"') && html.includes('id="ls-jizura-back-layer"') && html.includes('id="ls-jizura-back-opacity"') && html.includes('id="jizura-backlayer-status"'));
  assert(html.includes('<script src="/js/jizura-back-preview.js"></script>'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/output-slim.js'), 'utf8').includes("'jizura-backlayer-field'"));
  const badges = fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8');
  assert(html.includes('data-new-feature="jizura-back-layer"') && badges.includes("'jizura-back-layer':"));
  assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === 'jizura-back-layer'));
  // 後景方案（jizuraBackMode）：預設 depth，伺服器只收 depth／center，面板按鈕、NEW、更新說明
  assert(tpl.includes("{ type: 'enum', key: 'jizuraBackMode', target: 'data:jizuraBackMode', values: ['depth', 'center'], default: 'depth' }"));
  assert.equal(defaults.jizuraBackMode, 'depth');
  assert.equal(server.jizuraBackMode, 'depth');
  assert.equal((fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-defaults.js'), 'utf8').match(/jizuraBackMode: 'depth'/g) || []).length, 2, 'DEFAULT_SETTINGS 與文字PV 的模板預設');
  assert(handler.includes("out[id].jizuraBackMode !== undefined && !['depth', 'center'].includes(out[id].jizuraBackMode)"));
  assert(extras.includes("const JIZURA_BACK_MODES = ['depth', 'center'];") && extras.includes("out[id].jizuraBackMode = 'depth'") && extras.includes('settings.jizuraBackMode = mode;'));
  assert(html.includes('id="jizura-backmode-buttons"') && html.includes('data-jizura-back-mode="depth"') && html.includes('data-jizura-back-mode="center"'));
  assert(html.includes('data-new-feature="jizura-back-mode"') && badges.includes("'jizura-back-mode':"));
  assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === 'jizura-back-mode'));
  assert(!fs.readFileSync(path.join(ROOT, 'server/services/telemetry-fields.js'), 'utf8').includes('jizuraBackMode'), '新設定不進匿名統計（要改 EULA 才能加）');
  // 版位：兩側／置中／下半（偏左／偏右拿掉，舊值退回兩側）；後景種子、前後景大小、頭臉框
  assert(tpl.includes("{ type: 'enum', key: 'jizuraPlacement', target: 'data:jizuraPlacement', values: ['sides', 'full', 'bottom'], default: 'sides' }"));
  assert(tpl.includes("{ type: 'enum', key: 'jizuraBackSeed', target: 'data:jizuraBackSeed', values: ['same', 'different'], default: 'same' }"));
  for (const [k, def] of [['jizuraFrontScale', 100], ['jizuraBackScale', 100], ['jizuraHeadX', 400], ['jizuraHeadY', 200], ['jizuraHeadW', 200], ['jizuraHeadH', 260]]) {
    assert.equal(defaults[k], def, k); // 伺服器新存檔用同一份 templateDefaults（舊存檔沒有這些欄位時，轉接層照預設）
  }
  assert.equal(defaults.jizuraBackSeed, 'same');
  assert(handler.includes("!['sides', 'full', 'bottom'].includes(out[id].jizuraPlacement)") && handler.includes("['jizuraHeadX', 0], ['jizuraHeadY', 0], ['jizuraHeadW', 30], ['jizuraHeadH', 30]") && handler.includes("for (const key of ['jizuraFrontScale', 'jizuraBackScale'])"));
  assert(extras.includes("const JIZURA_PLACEMENTS = ['sides', 'full', 'bottom'];") && extras.includes("out[id].jizuraBackSeed = 'same'") && extras.includes('normalizeJizuraHead(out[id])'));
  assert(!html.includes('data-jizura-placement="left"') && !html.includes('data-jizura-placement="right"') && html.includes('data-jizura-placement="bottom"'));
  assert(html.includes('id="jizura-backseed-buttons"') && html.includes('data-new-feature="jizura-back-seed"') && html.includes('data-new-feature="jizura-placement-bottom"') && html.includes('data-new-feature="jizura-layer-size"'));
  for (const f of ['jizura-back-seed', 'jizura-placement-bottom', 'jizura-layer-size']) {
    assert(badges.includes("'" + f + "':"), f);
    assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === f), f);
  }
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) for (const k of ['jizura.placementBottom', 'jizura.placementBottomTitle', 'jizura.backSeedLabel', 'jizura.backSeedSame', 'jizura.backSeedDifferent', 'jizura.backSeedSameTitle', 'jizura.backSeedDifferentTitle']) assert(require('../public/js/i18n').catalogs[locale][k], locale + ' ' + k);
  // 一次性修正：存成偏左／偏右的設定改成兩側（新的一項，不改已發行的 jizuraSidesDefault）
  const { applyOneTimeFixes } = require('../server/services/state-migrations');
  const st = { lyricSettings: { jizuraPlacement: 'left', lyricTemplateSettings: { jizura: { jizuraPlacement: 'right' } }, lyricPresets: [{ settings: { jizuraPlacement: 'full' } }] }, oneTimeFixes: { jizuraSidesDefault: true, debugIndicatorsOff: true } };
  assert.deepEqual(applyOneTimeFixes(st), ['jizuraNoLeftRight']);
  assert.equal(st.lyricSettings.jizuraPlacement, 'sides'); assert.equal(st.lyricSettings.lyricTemplateSettings.jizura.jizuraPlacement, 'sides');
  assert.equal(st.lyricSettings.lyricPresets[0].settings.jizuraPlacement, 'full', '置中不動');
  // 只用 Spout 後景（OBS 沒有後景來源）時，面板狀態列不可說「尚未連線」
  const backPreview = fs.readFileSync(path.join(ROOT, 'public/js/jizura-back-preview.js'), 'utf8');
  assert(backPreview.includes("const spoutOnly = status.connected === 0 && status.spoutReady > 0;") && backPreview.includes("'jizura.backLayerStatusSpout'"));
  const i18n = require('../public/js/i18n');
  const keys = ['jizura.backLayerTitle', 'jizura.backModeLabel', 'jizura.backModeDepth', 'jizura.backModeCenter', 'jizura.backModeDepthTitle', 'jizura.backModeCenterTitle', 'jizura.backModeHint', 'jizura.backLayerStatusSpout', 'jizura.backLayerLabel', 'jizura.backLayerHint', 'jizura.backLayerStatusNone', 'jizura.backLayerStatusConnected',
    'jizura.backLayerStatusReady', 'jizura.backLayerOrder', 'jizura.backOpacityLabel', 'jizura.backOpacityHint',
    'system.lyricsBackDisplay', 'system.obsLauncherLyricsBack', 'system.obsLauncherCopyLyricsBack', 'system.obsLauncherBackHint', 'system.obsLauncherBackSourceName'];
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) for (const k of keys) assert(i18n.catalogs?.[locale]?.[k], locale + ' ' + k);
  // 說明要講清楚擺放順序：後景在角色下面、歌詞在角色上面
  const order = { 'zh-TW': ['下面', '上面'], en: ['below', 'above'], ja: ['下', '上'], ko: ['아래', '위'], 'zh-CN': ['下面', '上面'], es: ['debajo', 'encima'] };
  for (const [locale, [below, above]] of Object.entries(order)) {
    for (const k of ['jizura.backLayerOrder', 'system.obsLauncherBackHint']) {
      const s = i18n.catalogs[locale][k];
      assert(s.includes(below) && s.includes(above), locale + ' ' + k);
    }
  }
});

test('display page: back role only runs Lyric PV, registers as display-back, and hides the per-source extras', () => {
  const display = fs.readFileSync(path.join(ROOT, 'public/js/display.js'), 'utf8');
  assert(display.includes("const isBackLayer = displayQuery.get('layer') === 'back' && !isSpoutOutput;"));
  assert(display.includes("(isBackLayer ? 'display-back' : 'display')"));
  // Spout 的後景輸出（/display?output=spout&layer=back）也是後景角色，但另外註冊成 display-spout-back
  assert(display.includes("const isSpoutBack = isSpoutOutput && displayQuery.get('layer') === 'back';"));
  assert(display.includes("createDisplayLayer(isBackLayer || isSpoutBack ? 'back' : 'front')"));
  assert(display.includes('if (isBackLayer || isSpoutBack) {'));
  assert(display.includes("KaraokeEngine.setTemplate = (id) => setTemplate(id === 'jizura' ? 'jizura' : '__back-blank');"));
  const css = fs.readFileSync(path.join(ROOT, 'public/css/display.css'), 'utf8');
  assert(/body\.display-layer-back #obs-progress-bar \{ display: none !important; \}/.test(css));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/overlay-show.js'), 'utf8').includes("get('layer') === 'back') return;"), '互動演出只在歌詞來源演一次');
  const sock = fs.readFileSync(path.join(ROOT, 'server/routes/socket-handler.js'), 'utf8');
  assert(sock.includes("'back-layer:ready',") && sock.includes("const PIN_EXEMPT_CLIENT_TYPES = new Set(['display', 'display-spout', 'display-back', 'display-spout-back',"));
});
