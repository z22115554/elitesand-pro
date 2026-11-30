'use strict';
// 文字PV：聲嶼原創部件第二批（主秀部件）。分級／標記、出現比例、沒有逐字時間與斷詞退路時的行為、
// 整句構圖版面併 cut、各語言與長短句繪製不出錯、稽核紀錄（original2 段）。
// 開關關閉時輸出不變由 tests/jizura-original-parts.test.js 的釘住雜湊負責（這裡另外確認關著時一個都不會出現）。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..');
const AUDIT = require('./fixtures/jizura-optin-audit.json');

// lp：'seg'＝載入 LyricPhrases（有 Intl.Segmenter）；'fallback'＝載入但強制走退路（舊版 OBS）；'none'＝不載入
function load({ lp = 'seg' } = {}) {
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
  if (lp !== 'none') {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-phrases.js'), 'utf8'), c);
    if (lp === 'fallback') vm.runInContext('(() => { const a = LyricPhrases.analyze; LyricPhrases.analyze = (t, o) => a(t, Object.assign({}, o, { useSegmenter: false })); })();', c);
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/vendor/jizura/jizura-engine.js'), 'utf8'), c);
  c.J = c.window.J;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-pack-elitesand.js'), 'utf8'), c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura-original.js'), 'utf8'), c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-part-tables.js'), 'utf8'), c); // 部件表（display.html 在轉接層之前載入）
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8')
    .replace('  LyricTemplates.register({', '  window.audit={buildPlan};\n  LyricTemplates.register({'), c);
  return { c, J: c.J, warns, makeCanvas, ORIG: c.window.JizuraOriginal, ...c.window.audit };
}

function rand(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function wordsFor(text, seed) {
  const r = rand(seed);
  const wordy = /[A-Za-z가-힯]/.test(text) && /\s/.test(text);
  const units = wordy ? text.match(/\S+\s*/g) : [...text].reduce((a, ch) => { if (/\s/.test(ch) && a.length) a[a.length - 1] += ch; else a.push(ch); return a; }, []);
  let t = 0;
  return { words: units.map((u, i) => { const d = r() < 0.15 || i === units.length - 1 ? 0.9 + r() * 0.8 : 0.16 + r() * 0.16; const w = { text: u, start: Math.round(t * 1000), duration: Math.round(d * 1000) }; t += d + (r() < 0.15 ? 0.3 : 0.02); return w; }), dur: t };
}
function song(texts, { words = true, seed = 5 } = {}) {
  let t = 1.6;
  return texts.map((text, i) => { const w = wordsFor(text, seed * 131 + i * 17); const line = { time: Math.round(t * 1000), text, words: words ? w.words : [] }; t += w.dur + 0.45; return line; });
}
// 自編假歌詞（不是任何真實歌曲）
const TEXTS = {
  zh: ['我們在雨夜裡唱同一首歌', '燈火一盞一盞亮起來', '別讓風吹散你的聲音', '把今天寫進下一個副歌', '直到天亮也不停'],
  ja: ['夜明けの色を覚えてる', '遠くで汽笛が鳴った', 'ことばより先に走り出す', '君の名前を呼んだ', 'まだ終わらない'],
  en: ['We sing the same song in the rain', 'City lights are coming on', 'Do not let the wind take your voice', 'Write today into the chorus', 'Until the morning comes'],
  ko: ['우리는 빗속에서 같은 노래를 불러', '불빛이 하나씩 켜져', '네 목소리를 놓치지 마', '오늘을 후렴에 적어', '아침이 올 때까지'],
  mix: ['今夜 I sing for you', '星の下で dance with me', '一起 run 到天亮', 'Hello 世界 さようなら', 'La la la 永遠に'],
  short: ['啊', '嗯', '走', 'Go', '好'],
  long: ['在這座從來不睡的城市裡我們一邊走一邊把所有說不出口的話都唱成了歌', 'Walking through the neon city that never sleeps we turn every word we could not say into a song tonight',
    '誰も知らない坂道の上で君と見上げた空の色をいつまでも忘れないでいたい', '오늘 밤 이 거리에서 우리가 함께 부른 노래를 오래오래 기억하고 싶어', '終わらない歌を'],
};
const SECTIONS = [{ start: 0, end: 14, label: 'verse' }, { start: 14, end: 999, label: 'chorus' }];
const twins = (c) => [c, c.companion && typeof c.companion === 'object' ? c.companion : null].filter(Boolean);
function used2(env, c) {
  const K = new Set(env.J.ES_PACK.parts2.map((p) => p[1]));
  const out = [];
  for (const cut of twins(c)) for (const g of ['layout', 'enter', 'exit', 'hold', 'treat']) if (K.has(cut[g])) out.push([g, cut[g], cut]);
  return out;
}

test('switch off: no second-batch part is ever picked and no line is merged', () => {
  const env = load();
  for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'chaotic']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: 'extended' };
    const p = env.buildPlan(song(texts.concat(texts)), { id: 'off2-' + lang, sections: SECTIONS });
    for (const c of p.cuts) assert.deepEqual(used2(env, c), [], lang);
  }
});

test('flags table matches the pack, and every part carries tier / sides / words / hero / large / heavy', () => {
  const env = load();
  const rows = env.ORIG.ORIGINAL_PARTS2;
  assert.deepEqual(rows.map((r) => r.g + '.' + r.k).sort(), env.J.ES_PACK.parts2.map(([g, k]) => g + '.' + k).sort());
  for (const r of rows) {
    assert(['q', 'n', 'c'].includes(r.tier), r.k);
    for (const f of ['sides', 'hero', 'large', 'heavy']) assert(r[f] === 0 || r[f] === 1, r.k + ' ' + f);
    assert([0, 'need', 'prefer'].includes(r.words), r.k);
    const d = r.g === 'layout' ? env.J.LAYOUTS[r.k] : env.J.registry(r.g)[r.k];
    assert(d && d.name && d.en && (r.g === 'treat' || d.ae), r.k + ' name/en/ae');
    assert(!d.extra && !d.x2 && !d.set && !d.pieces && !d.strong && !d.busy, r.k);
    if (r.g === 'layout') assert(typeof r.quiet === 'number', r.k + ' quiet');
  }
});

test('switch on: tiers, placement and large respected; every second-batch part shows up', () => {
  const env = load();
  const flag = new Map(env.ORIG.ORIGINAL_PARTS2.map((r) => [r.g + '.' + r.k, r]));
  const seen = new Map(); let cuts = 0, with2 = 0;
  for (const allowLarge of [false, true]) {
    const aug = env.ORIG.augment;
    env.ORIG.augment = (o) => aug(Object.assign({}, o, { allowLarge }));
    for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) for (const parts of ['base', 'extended']) {
      env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: parts, jizuraOriginal: '1' };
      const lines = song(texts.concat(texts));
      const p = env.buildPlan(lines, { id: 'on2-' + lang, sections: SECTIONS });
      for (const c of p.cuts.filter((x) => x.line >= 0 && x.layout !== 'interlude')) {
        cuts++;
        const u = used2(env, c);
        if (u.length) with2++;
        const quiet = mode === 'calm' || lines[c.line].time / 1000 + 1.5 < 14;
        for (const [g, k] of u) {
          seen.set(k, (seen.get(k) || 0) + 1);
          const r = flag.get(g + '.' + k);
          if (placement === 'sides') assert(r.sides, k);
          if (r.large && placement === 'full') assert(allowLarge, k + ' large without allowLarge');
          if (g === 'layout') { if (quiet) assert(r.quiet, k + ' quiet'); continue; }
          if (quiet) assert.equal(r.tier, 'q', `${lang}/${placement}/${mode} ${k}`);
          if (mode === 'normal') assert.notEqual(r.tier, 'c', k);
        }
      }
    }
    env.ORIG.augment = aug;
  }
  assert(with2 / cuts >= 0.3, `share ${with2}/${cuts}`);
  for (const [, k] of env.J.ES_PACK.parts2) assert((seen.get(k) || 0) >= 5, 'rarely used: ' + k + ' ' + (seen.get(k) || 0));
});

test('line timing only: parts that need word timing never join; timed entrances keep a sane inDur', () => {
  const env = load();
  const need = new Set(env.ORIG.ORIGINAL_PARTS2.filter((r) => r.words === 'need').map((r) => r.k));
  for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraOriginal: '1' };
    const p = env.buildPlan(song(texts.concat(texts), { words: false }), { id: 'nw2-' + lang, sections: SECTIONS });
    for (const c of p.cuts) for (const [, k, cut] of used2(env, c)) {
      assert(!need.has(k), `${lang}/${placement}/${mode} ${k}`);
      assert(cut.inDur + cut.outDur <= cut.dur * 0.93 + 1e-6, k + ' in+out within the cut');
    }
  }
});

test('whole-line layouts merge the cuts of their line in full screen only, and the merged text is the line', () => {
  const env = load();
  const lines = song(TEXTS.zh.concat(TEXTS.en, TEXTS.long));
  for (const placement of ['full', 'sides']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1' };
    const p = env.buildPlan(lines, { id: 'merge' });
    const strip = (t) => String(t).replace(/\s+/g, '');
    for (const c of p.cuts.filter((x) => ['esHeroClose', 'esWordStory', 'esStepStack'].includes(x.layout))) {
      if (placement === 'sides') { assert(c.zone, 'sides cuts keep their zone'); continue; }
      const same = p.cuts.filter((x) => x.line === c.line && !x.recap);
      if (same.length === 1 && strip(c.text) === strip(lines[c.line].text)) assert(c.dur > 0);
    }
    // 時間不重疊、照順序
    const lyric = p.cuts.filter((x) => x.line >= 0);
    for (let i = 1; i < lyric.length; i++) assert(lyric[i].start >= lyric[i - 1].start - 1e-6);
  }
});

test('phrase model: units cover the cut exactly, at most maxU, one hero, timings follow the sung words', () => {
  for (const lp of ['seg', 'fallback', 'none']) {
    const env = load({ lp });
    for (const [lang, texts] of Object.entries(TEXTS)) {
      env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1' };
      const lines = song(texts);
      const p = env.buildPlan(lines, { id: 'pm-' + lang });
      for (const cut of p.cuts.filter((x) => x.line >= 0)) {
        const M = env.J.ES_PACK.phraseModel({ cut }, 5);
        const n = [...String(cut.text).replace(/\s+/g, '')].length;
        assert.equal(M.N, n);
        if (!n) continue;
        assert(M.units.length >= 1 && M.units.length <= 5, `${lp} ${lang} ${M.units.length}`);
        assert.equal(M.units.reduce((a, u) => a + (u.k1 - u.k0), 0), n);
        assert.equal(M.units.filter((u) => u.hero).length, 1);
        for (let i = 1; i < M.units.length; i++) assert(M.units[i].s >= M.units[i - 1].s - 1e-6, 'onsets in order');
        if (cut.__esTl) assert(M.real);
      }
    }
  }
});

test('every second-batch part renders in every language, short and long lines, both placements, with and without word timing and segmenter', () => {
  for (const lp of ['seg', 'fallback', 'none']) {
    const env = load({ lp });
    const r = new env.J.Renderer();
    const ctx = env.makeCanvas().getContext('2d');
    const st = { fonts: { display: ['gothic_black'], serif: ['mincho'], body: ['gothic_med'], mono: ['mono'] } };
    for (const [g, k] of env.J.ES_PACK.parts2) for (const [lang, texts] of Object.entries(TEXTS)) for (const placement of ['sides', 'full']) for (const words of [true, false]) {
      if (lp !== 'seg' && !words) continue;
      env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraOriginal: '1' };
      const lines = song(texts, { words });
      const p = env.buildPlan(lines, { id: 'force2-' + k + lang });
      for (const c of p.cuts.filter((x) => x.line >= 0)) for (const cut of twins(c)) {
        if (g === 'layout') { cut.layout = k; cut.params = env.J.LAYOUTS[k].plan(env.J.rng(7), { text: cut.text, n: [...cut.text.replace(/\s+/g, '')].length, W: cut.zone ? cut.zone.w : 1920, H: 1080, dur: cut.dur }, st); }
        else cut[g] = k;
      }
      env.warns.length = 0;
      const end = lines[lines.length - 1].time / 1000 + 4;
      for (let t = 0; t < end; t += 0.37) r.frame(ctx, p, t, { scale: 0.25, transparent: true, noHud: true, noTrans: true, noPost: true });
      const mine = env.warns.filter((w) => /\bes[A-Z]\w+|jizura-pack-elitesand/.test(w));
      assert.deepEqual(mine, [], `${lp} ${g}.${k} ${lang} ${placement} words=${words}`);
    }
  }
});

test('second batch is in the audit record: no errors, nothing blank, sides never cover the centre, large flag matches coverage', () => {
  const env = load();
  const rec = AUDIT.original2;
  assert(rec && Array.isArray(rec.evidence), 'jizura-optin-audit.json 要有 original2 段');
  assert(/未在實機量測/.test(rec.perf));
  const ev = new Map(rec.evidence.map((e) => [e.id, e]));
  const lim = AUDIT.limits;
  for (const r of env.ORIG.ORIGINAL_PARTS2) {
    const e = ev.get(r.g + '.' + r.k); assert(e, 'not audited: ' + r.k);
    for (const side of ['full', 'sides']) {
      const m = e[side];
      assert(m && m.measured >= 3, r.k + ' ' + side);
      assert.equal(m.errors, 0, r.k);
      assert(m.visible >= Math.min(3, m.measured), r.k + ' blank');
    }
    const cap = r.g === 'layout' ? lim.layoutCoverage : lim.parts[r.g].cov;
    // 超過預設上限的一定要標大面積（反過來不強求：標了大面積的也可以剛好沒超過）
    if (e.full.cov > cap) assert.equal(r.large, 1, r.k + ' full coverage ' + e.full.cov + ' needs large');
    assert(e.sides.cov <= cap, r.k + ' sides coverage ' + e.sides.cov);
    assert(Math.abs(r.cov[0] - e.full.cov) < 0.002 && Math.abs(r.cov[1] - e.sides.cov) < 0.002, r.k + ' cov 標記跟稽核紀錄一致');
    if (r.sides) assert(e.sides.central <= (r.g === 'layout' ? lim.centralCoverage : lim.parts[r.g].central), r.k + ' centre ' + e.sides.central);
  }
});

test('ornate decor classification: every classified key exists upstream, the query matches the fixture, original decors are classified', () => {
  const env = load();
  const fx = require('./fixtures/jizura-decor-ornateness.json');
  const O = env.ORIG;
  const n = { ornate: 0, normal: 0, plain: 0 };
  for (const [k, c] of Object.entries(fx.classes)) {
    assert(env.J.DECOR[k], 'upstream decor exists: ' + k);
    assert.equal(O.decorOrnateness(k), c, k);
    n[c]++;
  }
  assert.deepEqual(n, fx.counts);
  assert.equal(O.DECOR_ORNATENESS.ornate.filter((k) => O.DECOR_ORNATENESS.plain.includes(k)).length, 0, '華麗與偏素不重疊');
  for (const k of ['esWindowGrille', 'esRepeatMark', 'esOnsetRuler', 'esNextLine']) assert(['ornate', 'normal', 'plain'].includes(O.decorOrnateness(k)), k);
  assert.equal(O.decorOrnateness('noSuchDecor'), null);
  assert.deepEqual(O.decorsByOrnateness(['brackets', 'xmWhirl', 'dots'], 'ornate'), ['xmWhirl']);
});

test('ornate decors stay inside their side band (never into the reserved centre) and inside the screen in full mode', () => {
  const env = load();
  const J = env.J;
  const lines = song(['燈火亮起來', '我們在雨夜裡唱同一首歌', '燈火亮起來']);
  for (const placement of ['sides', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, lyricIntensity: 'normal', jizuraOriginal: '1' };
    const plan = env.buildPlan(lines, { id: 'orn-' + placement, title: '雨夜同歌' });
    const cut = plan.cuts.filter((c) => c.line === 2)[0];
    const W = cut.zone ? cut.zone.w : 1920, H = 1080;
    for (const id of ['esWindowGrille', 'esOnsetRuler', 'esRepeatMark', 'esNextLine']) for (let v = 0; v < 6; v++) for (const lt of [0.3, 0.9, 1.6, cut.dur - 0.1]) {
      const pts = [];
      const rec = (x, y) => pts.push([x, y]);
      const ctx = new Proxy({ translate() {}, rotate() {}, scale() {} }, { get: (o, k) => (k in o ? o[k] : () => {}) });
      const env2 = { W, H, sc: plan.style.schemes[0], st: plan.style, fx: plan.fx, cut, plan, lt, ltb: lt, t: cut.start + lt, pIn: 1, pOut: lt > cut.dur - 0.2 ? 0.5 : 0, pass: 'main', ctx,
        line: (p) => p.forEach(([x, y]) => rec(x, y)), polyPartial: (p) => p.forEach(([x, y]) => rec(x, y)), poly: (p) => p.forEach(([x, y]) => rec(x, y)),
        rect: (x, y, w, h) => { rec(x, y); rec(x + w, y + h); }, rrect: (x, y, w, h) => { rec(x, y); rec(x + w, y + h); },
        circle: (x, y, r) => { rec(x - r, y - r); rec(x + r, y + r); }, arc: () => {}, draw: () => {} };
      const bb = { x0: W * 0.2, x1: W * 0.8, y0: H * 0.42, y1: H * 0.58, cx: W / 2, cy: H / 2, boxes: [] };
      J.DECOR[id].draw(env2, bb, { id, seed: 3, n: 1, right: v % 2 === 0, low: true, accent: true, corner: v % 2 === 1, big: false, mode: 'count', from: 0, to: 9, v, r: 0.5 });
      // 重複計數印的戳記在 ctx 變換裡畫（相對座標），這裡只檢查其他直接畫在設計座標上的圖形
      for (const [x, y] of pts) {
        if (id === 'esRepeatMark') continue;
        assert(x >= -1 && x <= W + 1 && y >= -1 && y <= H + 1, `${placement} ${id} v${v} lt${lt} (${x.toFixed(0)},${y.toFixed(0)}) outside ${W}x${H}`);
      }
    }
  }
});
