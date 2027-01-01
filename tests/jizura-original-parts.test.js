'use strict';
// 文字PV：聲嶼原創部件（jizura-pack-elitesand.js＋lyric-template-jizura-original.js）與間奏「數拍格」。
// 開關關閉時規劃輸出跟加這批部件之前一模一樣（釘住改動前轉接層算出的雜湊）；打開時依分級加入、出現比例夠、
// 各語言與長短句繪製不出錯、沒有逐字時間時退回一般部件、兩側模式不蓋中央、覆蓋率在稽核紀錄的門檻內。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { test } = require('node:test');
require('./helpers/isolated-data').isolateThisProcess();

const ROOT = path.join(__dirname, '..');
const AUDIT = require('./fixtures/jizura-optin-audit.json');

function load({ pack = true } = {}) {
  const warns = [];
  const makeCanvas = () => {
    const canvas = { width: 2, height: 2 };
    const ctx = new Proxy({ canvas, measureText: (s) => ({ width: 50 * [...String(s)].length }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    canvas.getContext = () => ctx; return canvas;
  };
  const c = { window: {}, console: { ...console, warn: (...a) => warns.push(a.map(String).join(' ')) }, Intl,
    document: { createElement: makeCanvas, body: { dataset: {} }, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }), LyricTemplates: { register(def) { c.def = def; } } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/vendor/jizura/jizura-engine.js'), 'utf8'), c);
  c.J = c.window.J;
  if (pack) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-pack-elitesand.js'), 'utf8'), c);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura-original.js'), 'utf8'), c);
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-part-tables.js'), 'utf8'), c); // 部件表（display.html 在轉接層之前載入）
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8')
    .replace('  LyricTemplates.register({', '  window.audit={buildPlan,COMPONENT_POOLS,EXTENDED_POOLS};\n  LyricTemplates.register({'), c);
  return { c, J: c.J, warns, makeCanvas, ORIG: c.window.JizuraOriginal, ...c.window.audit };
}

const ser = (p) => JSON.stringify({ cuts: p.cuts, events: p.events, style: p.style, fx: p.fx, styleKey: p.styleKey },
  (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v));

// 跟 tests/jizura-horror-mode.test.js 同一組（中日英混合、第 5 句後有 9 秒空檔）
const PIN_LINES = ['走廊盡頭的燈又熄了一次', '廊下の灯りがまた消えた', 'The hallway light went out again', '別回頭 它就在你身後', '振り向かないで',
  'Do not turn around', '門縫底下有影子在等', '鏡の中のわたしが遅れてる', 'My reflection moves a beat too late']
  .map((text, i) => ({ time: 1500 + i * 3600 + (i >= 4 ? 9000 : 0), text }));
const PIN_SECTIONS = [{ start: 0, end: 12, label: 'verse' }, { start: 12, end: 30, label: 'chorus' }, { start: 30, end: 99, label: 'verse' }];
function defaultHash(env, extra, parts = 'extended', flagsList = [{}, { jizuraHorror: '1' }, { jizuraHorror: '1', jizuraLarge: '1' }, { jizuraHeavy: '1', jizuraLarge: '1', jizuraHorror: '1' }]) {
  const h = crypto.createHash('sha256');
  for (const flags of flagsList) {
    for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) {
      env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: parts }, flags, extra);
      h.update(ser(env.buildPlan(PIN_LINES, { id: 'pin-song', title: 'Fake', sections: PIN_SECTIONS })));
    }
  }
  return h.digest('hex');
}
// 加這批部件之前的 lyric-template-jizura.js（origin/jizura-horror-mode b57ed71）以同一個 defaultHash() 算出來的值
// 2026-11-28 業主核准放出被擋的上游部件（擴充池、自選開關後面；tests/fixtures/jizura-release-audit.json），擴充＋開關這組的畫面刻意改變，重新釘住；
// 預設（部件範圍＝標準、自選開關全關）另外用 PINNED_BASE 釘住，值是放出之前的轉接層（9c28498）算的——預設畫面一位元都沒變。
const PINNED_BEFORE = '724b2d2ec8e748ea7be7e5a6b54f8fd0fc48249014e505b69ed83c8ff30ef30f';
const PINNED_BASE = '3dfb85a3bfcff64560687fc3d02079e41524956d943997c7c0b7632e8dc05525';

// ─── 自編假歌詞（不是任何真實歌曲）＋合成的逐字時間（有長音、有空拍） ───
function rand(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function wordsFor(text, seed) {
  const r = rand(seed);
  const wordy = /[A-Za-z가-힯]/.test(text) && /\s/.test(text);
  const units = wordy ? text.match(/\S+\s*/g) : [...text].reduce((a, ch) => { if (/\s/.test(ch) && a.length) a[a.length - 1] += ch; else a.push(ch); return a; }, []);
  let t = 0;
  return { words: units.map((u, i) => { const d = r() < 0.15 || i === units.length - 1 ? 0.9 + r() * 0.8 : 0.16 + r() * 0.16; const w = { text: u, start: Math.round(t * 1000), duration: Math.round(d * 1000) }; t += d + (r() < 0.15 ? 0.3 : 0.02); return w; }), dur: t };
}
function song(texts, { words = true, gapAfter = {}, seed = 3 } = {}) {
  let t = 1.6;
  return texts.map((text, i) => { const w = wordsFor(text, seed * 131 + i * 17); const line = { time: Math.round(t * 1000), text, words: words ? w.words : [] }; t += w.dur + 0.45 + (gapAfter[i] || 0); return line; });
}
const TEXTS = {
  zh: ['我們在雨夜裡唱同一首歌', '燈火一盞一盞亮起來', '別讓風吹散你的聲音', '把今天寫進下一個副歌', '我們在雨夜裡唱同一首歌', '直到天亮也不停'],
  ja: ['夜明けの色を覚えてる', '遠くで汽笛が鳴った', 'ことばより先に走り出す', '君の名前を呼んだ', '夜明けの色を覚えてる', 'まだ終わらない'],
  en: ['We sing the same song in the rain', 'City lights are coming on', 'Do not let the wind take your voice', 'Write today into the chorus', 'We sing the same song in the rain', 'Until the morning comes'],
  ko: ['우리는 빗속에서 같은 노래를 불러', '불빛이 하나씩 켜져', '네 목소리를 놓치지 마', '오늘을 후렴에 적어', '우리는 빗속에서 같은 노래를 불러', '아침이 올 때까지'],
  mix: ['今夜 I sing for you', '星の下で dance with me', '一起 run 到天亮', 'Hello 世界 さようなら', '今夜 I sing for you', 'La la la 永遠に'],
  short: ['啊', '嗯', '走', 'Go', '好', '光'],
  long: ['在這座從來不睡的城市裡我們一邊走一邊把所有說不出口的話都唱成了歌', 'Walking through the neon city that never sleeps we turn every word we could not say into a song tonight',
    '誰も知らない坂道の上で君と見上げた空の色をいつまでも忘れないでいたい', '오늘 밤 이 거리에서 우리가 함께 부른 노래를 오래오래 기억하고 싶어', '終わらない歌を'],
  vert: ['縦書きの夜に', '直書的光', '一字一句'],
};
const SECTIONS = [{ start: 0, end: 14, label: 'verse' }, { start: 14, end: 999, label: 'chorus' }];

const usedES = (env, c) => {
  const ES = new Set(env.J.ES_PACK.parts.map((p) => p[1]));
  const out = [];
  for (const cut of [c, c.companion && typeof c.companion === 'object' ? c.companion : null].filter(Boolean)) {
    for (const g of ['layout', 'enter', 'exit', 'hold', 'treat', 'cam']) if (ES.has(cut[g])) out.push([g, cut[g]]);
    for (const d of cut.decor || []) if (ES.has(d.id)) out.push(['decor', d.id]);
  }
  return out;
};

test('switch off (or no pack loaded) gives exactly the plans from before the original parts existed', () => {
  const env = load();
  assert.equal(defaultHash(env, {}), PINNED_BEFORE);
  assert.equal(defaultHash(env, {}, 'base', [{}]), PINNED_BASE, '預設（標準部件、開關全關）跟放出之前一樣');
  assert.equal(defaultHash(env, { jizuraOriginal: '0' }), PINNED_BEFORE);
  assert.equal(defaultHash(load({ pack: false }), {}), PINNED_BEFORE);
  // 引擎的部件順序表多了 es*，但關著時 enabled 一律 false，抽選不受影響
  for (const [g, k] of env.J.ES_PACK.parts) {
    if (k === 'esBeatGrid') { assert(!env.J.order('layout').includes(k), 'special 不進順序表'); continue; }
    assert(env.J.order(g).includes(k), g + '.' + k);
    const d = g === 'layout' ? env.J.LAYOUTS[k] : env.J.registry(g)[k];
    assert(!d.extra && !d.x2 && !d.set, '後載入的 pack 不帶上游部件組旗標：' + k);
  }
  // 關著時任何一首歌都不會用到原創部件（間奏數拍格例外，那是間奏畫面設定）
  for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'chaotic', jizuraParts: 'extended' };
    const p = env.buildPlan(song(texts), { id: 'off-' + lang, sections: SECTIONS });
    for (const c of p.cuts) assert.deepEqual(usedES(env, c), [], lang + ' ' + placement);
    assert(!p.cuts.some((c) => c.__esTl), '關著時不掛逐字時間資料');
  }
});

test('switch on: parts join by tier and placement, layouts by where/quiet, and every part shows up often enough', () => {
  const env = load();
  const { ORIG } = env;
  const tierOf = new Map(ORIG.ORIGINAL_PARTS.map(([g, k, tier, sidesOk, needs]) => [g + '.' + k, { tier, sidesOk, needs }]));
  const layoutOf = new Map(ORIG.ORIGINAL_LAYOUTS.map(([k, where, quiet]) => [k, { where, quiet }]));
  const seen = new Map();
  let cuts = 0, withES = 0;
  for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) for (const parts of ['base', 'extended']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: parts, jizuraOriginal: '1' };
    const lines = song(texts.concat(texts));
    const p = env.buildPlan(lines, { id: 'on-' + lang, sections: SECTIONS });
    for (const c of p.cuts.filter((x) => x.line >= 0 && x.layout !== 'interlude')) {
      cuts++;
      const used = usedES(env, c);
      if (used.length) withES++;
      const probe = lines[c.line].time / 1000 + 1.5;
      const quiet = mode === 'calm' || probe < 14;
      for (const [g, k] of used) {
        seen.set(k, (seen.get(k) || 0) + 1);
        if (g === 'layout') {
          const L = layoutOf.get(k); assert(L, 'layout ' + k);
          assert(L.where & (placement === 'sides' ? 2 : 1), k + ' where');
          continue;
        }
        if (k === 'esRepeatMark') continue;   // 由 annotate 指定，不看分級
        const row = tierOf.get(g + '.' + k); assert(row, g + '.' + k);
        if (placement === 'sides') assert(row.sidesOk, k + ' sidesOk');
        if (mode === 'calm' || quiet) assert.equal(row.tier, 'q', `${lang}/${placement}/${mode} quiet tier ${k}`);
        if (mode === 'normal') assert.notEqual(row.tier, 'c', k);
      }
      // 每句最多一個裝飾
      for (const cut of [c, c.companion].filter((x) => x && typeof x === 'object')) assert((cut.decor || []).length <= 1, 'one decor');
    }
  }
  // 出現比例：至少四成的 cut 用到原創部件；每個隨機部件都要出現（間奏數拍格另測）
  assert(withES / cuts >= 0.4, `share ${withES}/${cuts}`);
  for (const [, k] of env.J.ES_PACK.parts) if (k !== 'esBeatGrid') assert((seen.get(k) || 0) >= 5, 'rarely used: ' + k + ' ' + (seen.get(k) || 0));
});

test('songs with line timing only: sing-along parts never join; lines without word timing fall back per cut', () => {
  const env = load();
  const WORD = new Set(['esSungFill', 'esSungLand', 'esSustainTail', 'esOnsetRuler']);
  for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraOriginal: '1' };
    const p = env.buildPlan(song(texts.concat(texts), { words: false }), { id: 'nw-' + lang, sections: SECTIONS });
    for (const c of p.cuts) for (const [, k] of usedES(env, c)) assert(!WORD.has(k), `${lang}/${placement}/${mode} ${k}`);
    // 混合：一半的句子有逐字時間
    const mixed = song(texts.concat(texts)).map((l, i) => (i % 2 ? Object.assign({}, l, { words: [] }) : l));
    const q = env.buildPlan(mixed, { id: 'half-' + lang, sections: SECTIONS });
    for (const c of q.cuts.filter((x) => x.line >= 0 && x.layout !== 'interlude')) {
      for (const cut of [c, c.companion].filter((x) => x && typeof x === 'object')) {
        if (cut.__esTl) continue;
        for (const [, k] of usedES(env, cut)) if (cut === c || !c.companion) assert(!WORD.has(k), `${lang} line ${c.line} without words uses ${k}`);
      }
    }
  }
});

test('every original part renders in every language, short and long lines, vertical text, both placements, without warnings', () => {
  const env = load();
  const r = new env.J.Renderer();
  const ctx = env.makeCanvas().getContext('2d');
  const forced = [['layout', 'esEdgeFall'], ['layout', 'esCornerL'], ['layout', 'esChunlian'], ['layout', 'esEyeChart'],
    ['enter', 'esSungLand'], ['hold', 'esSustainTail'], ['treat', 'esSungFill'], ['decor', 'esOnsetRuler'], ['decor', 'esNextLine'], ['decor', 'esWindowGrille'], ['decor', 'esRepeatMark']];
  const st = { fonts: { display: ['gothic_black'], serif: ['mincho'], body: ['gothic_med'], mono: ['mono'] } };
  for (const [g, k] of forced) for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const words of [true, false]) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1', jizuraInterlude: 'beats' };
    const lines = song(texts.concat(texts.slice(0, 2)), { words, gapAfter: { 1: 5 } });
    const p = env.buildPlan(lines, { id: 'force-' + k + lang, title: '雨夜同歌', sections: SECTIONS });
    for (const c of p.cuts.filter((x) => x.line >= 0 && x.layout !== 'esBeatGrid')) for (const cut of [c, c.companion].filter((x) => x && typeof x === 'object')) {
      if (g === 'layout') { cut.layout = k; cut.params = env.J.LAYOUTS[k].plan(env.J.rng(7), { text: cut.text, n: [...cut.text.replace(/\s+/g, '')].length, W: cut.zone ? cut.zone.w : 1920, H: 1080, dur: cut.dur }, st); }
      else if (g === 'decor') cut.decor = [{ id: k, seed: 5, n: 1, right: true, low: true, accent: true, corner: true, big: false, mode: 'count', from: 0, to: 9, v: (c.index | 0) % 6, r: 0.4 }];
      else cut[g] = k;
    }
    env.warns.length = 0;
    const end = lines[lines.length - 1].time / 1000 + 4;
    for (let t = 0; t < end; t += 0.43) {
      r.frame(ctx, p, t, { scale: 0.25, transparent: true, noHud: true, noTrans: true, noPost: true });
      if (words) r.frame(ctx, p, t, { scale: 1, transparent: true, noHud: true, noTrans: true, noPost: true, noGhost: true });
    }
    // stub canvas 沒有漸層物件，上游少數版面會因此警告；這裡只看原創部件
    const mine = env.warns.filter((w) => /\bes[A-Z]\w+|jizura-pack-elitesand/.test(w));
    assert.deepEqual(mine, [], `${g}.${k} ${lang} ${placement} words=${words}`);
  }
});

test('interlude "beats": countdown cards become the beat grid, lyric cuts are unchanged, and the grid stays out of the centre in sides mode', () => {
  const env = load();
  const lines = song(TEXTS.zh.slice(0, 4), { gapAfter: { 1: 7 } });
  for (const original of ['0', '1']) for (const placement of ['sides', 'full']) {
    const planFor = (mode) => { env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraInterlude: mode, jizuraOriginal: original }; return env.buildPlan(lines, { id: 'il', title: 'Fake Song' }); };
    const auto = planFor('auto'), beats = planFor('beats');
    const il = (p, k) => p.cuts.filter((c) => c.layout === k);
    assert(il(auto, 'interlude').length >= 1, '測試歌要有間奏卡');
    assert.equal(il(beats, 'interlude').length, 0);
    assert.equal(JSON.stringify(il(beats, 'esBeatGrid').map((c) => [c.start, c.end])), JSON.stringify(il(auto, 'interlude').map((c) => [c.start, c.end])));
    for (const c of il(beats, 'esBeatGrid')) assert.equal(c.decor.length, 0, '數拍格不帶隨機裝飾');
    const lyric = (p) => JSON.stringify(p.cuts.filter((c) => c.layout !== 'interlude' && c.layout !== 'esBeatGrid').map((c) => [c.text, c.layout, c.enter, c.start, c.end]));
    assert.equal(lyric(beats), lyric(auto));
    // 畫出來的每個圖形都不在中央保留區（畫面寬 36%–64%）；全畫面時在下緣
    const cut = il(beats, 'esBeatGrid')[0];
    const shapes = [];
    const rec = (x0, x1, y) => shapes.push([x0, x1, y]);
    for (const lt of [0.1, cut.dur * 0.3, cut.dur * 0.6, cut.dur - 0.2]) {
      const env2 = { W: 1920, H: 1080, sc: beats.style.schemes[0], st: beats.style, fx: beats.fx, cut, plan: beats, lt, ltb: lt, t: cut.start + lt, pIn: 1, pOut: 0, pass: 'main', ctx: env.makeCanvas().getContext('2d'),
        rect: (x, y, w) => rec(x, x + w, y), rrect: (x, y, w) => rec(x, x + w, y), line: (pts) => pts.forEach(([x, y]) => rec(x, x, y)), circle() {}, draw() {}, poly() {} };
      env.J.LAYOUTS.esBeatGrid.render(env2);
    }
    assert(shapes.length > 4, 'drew cells');
    for (const [x0, x1, y] of shapes) {
      assert(y > 1080 * 0.75, 'bottom edge ' + y);
      if (placement === 'sides') assert(x1 <= 1920 * 0.36 + 1 || x0 >= 1920 * 0.64 - 1, `centre ${x0}-${x1}`);
    }
  }
});

test('repeat stamp: only the second and later appearance of a line carries ×N, once per line, and never in the random pool', () => {
  const env = load();
  const A = '我們在雨夜裡唱同一首歌', B = '燈火一盞一盞亮起來';
  for (const placement of ['sides', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1' };
    const lines = song([A, B, A, B, A, 'Something else']);
    const p = env.buildPlan(lines, { id: 'rep' });
    const stamped = new Set(p.cuts.filter((c) => (c.decor || []).some((d) => d.id === 'esRepeatMark')).map((c) => c.line));
    assert.deepEqual([...stamped].sort(), [2, 3, 4]);
    for (const li of stamped) assert.equal(p.cuts.filter((c) => c.line === li && c.decor.some((d) => d.id === 'esRepeatMark')).length, 1, 'once per line');
  }
  assert(!env.ORIG.ORIGINAL_PARTS.some(([, k]) => k === 'esRepeatMark'));
});

test('original parts are in the audit record: coverage within the limits, sides never cover the centre, no errors, nothing blank', () => {
  const env = load();
  const { ORIG } = env;
  const rec = AUDIT.original;
  assert(rec && Array.isArray(rec.evidence), 'jizura-optin-audit.json 要有 original 段');
  assert(/未在實機量測/.test(rec.perf), '效能要照實標註未在實機量測');
  const ev = new Map(rec.evidence.map((e) => [e.id, e]));
  const lim = AUDIT.limits;
  const all = ORIG.ORIGINAL_PARTS.map(([g, k, , sidesOk]) => [g, k, !!sidesOk])
    .concat(ORIG.ORIGINAL_LAYOUTS.map(([k, where]) => ['layout', k, !!(where & 2)]))
    .concat([['decor', 'esRepeatMark', true], ['layout', 'esBeatGrid', true]]);
  assert.equal(all.length, 12, '12 個部件');
  for (const [g, k, sidesOk] of all) {
    const e = ev.get(g + '.' + k);
    assert(e, 'not audited: ' + g + '.' + k);
    for (const side of ['full', 'sides']) {
      const m = e[side];
      assert(m && m.measured >= 3, `${k} ${side} measured`);
      assert.equal(m.errors, 0, k + ' errors');
      assert(m.visible >= Math.min(3, m.measured), k + ' blank');
      const cap = g === 'layout' ? lim.layoutCoverage : lim.parts[g].cov;
      assert(m.cov <= cap, `${k} ${side} coverage ${m.cov} > ${cap}`);
    }
    if (sidesOk) assert(e.sides.central <= (g === 'layout' ? lim.centralCoverage : lim.parts[g].central), k + ' centre ' + e.sides.central);
    const d = g === 'layout' ? env.J.LAYOUTS[k] : env.J.registry(g)[k];
    assert(!d.pieces && !d.strong && !d.busy, k + ' no pieces / strong / busy');
  }
});

test('original-parts switch is declared, validated, persisted with defaults, labelled in five languages and announced', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'bool01', key: 'jizuraOriginal', target: 'data:jizuraOriginal', default: false }"));
  const defaults = require('../public/js/lyric-template-defaults').templateDefaults('jizura');
  assert.equal(defaults.jizuraOriginal, false);
  assert.equal(require('../server/state/app-state.js').createAppState({ emit() {} }).playState.lyricSettings.lyricTemplateSettings.jizura.jizuraOriginal, false);
  const handler = fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8');
  assert(handler.includes("out[id].jizuraOriginal !== undefined && typeof out[id].jizuraOriginal !== 'boolean'"));
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert(extras.includes("out[id].jizuraOriginal = out[id].jizuraOriginal === true;") && extras.includes("{ id: 'ls-jizura-original', key: 'jizuraOriginal' }"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(/id="jizura-original-field" hidden>[\s\S]{0,200}data-new-feature="jizura-original"/.test(html));
  assert(html.includes('<input id="ls-jizura-original" data-ls-control="jizuraOriginal" type="checkbox">'), '預設不勾');
  assert(html.includes('data-jizura-interlude="beats"'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8').includes("'jizura-original':"));
  assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === 'jizura-original'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/output-slim.js'), 'utf8').includes("'jizura-original-field'"));
  const display = fs.readFileSync(path.join(ROOT, 'public/display.html'), 'utf8');
  const at = (s) => display.indexOf(s);
  assert(at('/vendor/jizura/jizura-engine.js') < at('/js/jizura-pack-elitesand.js') && at('/js/jizura-pack-elitesand.js') < at('/js/lyric-template-jizura-original.js')
    && at('/js/lyric-template-jizura-original.js') < at('/js/lyric-template-jizura.js'), '載入順序：引擎 → 部件包 → 搭配政策 → 轉接層');
  const i18n = require('../public/js/i18n');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    for (const k of ['originalSection', 'originalLabel', 'originalHint', 'interludeBeats', 'interludeBeatsTitle', 'interludeHint']) assert(i18n.catalogs?.[locale]?.['jizura.' + k], locale + ' jizura.' + k);
  }
});
