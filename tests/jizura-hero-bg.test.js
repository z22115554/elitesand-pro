'use strict';
// 文字PV 後景層 2026-11-28（業主核准）：
// - 上游的巨大字部件（背景 bigChar、後景裝飾 watermarkKanji）改用主角詞（LyricPhrases 的第一個主角詞，1–2 個中日文字）；
//   沒有主角詞（英文、斷詞模組不在）時照上游原本的選法
// - 後景頁的歌詞字只能經由 depth 部件，或稽核過的短清單（bigChar、tzBgGlyphField、watermarkKanji；BACK_TEXT_ALLOW）
// - 讀歌詞的背景跟著正在唱的這一句
// - 巨大字一家（背後大字、watermarkKanji、bigChar）不同時、不前後相連
// - 換景「每一句」：一句一段、短句併進上一段、最近用過的不再抽、交叉淡化較短；「跟著段落」照舊
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { loadJizura, fakeLayer, ROOT } = require('./helpers/jizura-vm');

const CJK = /[぀-ヿ㐀-鿿]/;
// 假的斷詞：主角詞＝最後兩個中日文字（跟上游 bigChar 取「第一個字」分得開）；英文給 Latin 主角詞（不用）
const heroOf = (t) => { const ch = [...String(t)].filter((c) => CJK.test(c)); return ch.length ? ch.slice(-2).join('') : 'Hold'; };
const PHRASES = { LyricPhrases: { analyze: (t) => ({ method: 'segmenter', phrases: [], heroes: [{ phrase: heroOf(t) }] }) } };
// 自編假歌詞
const TEXTS = ['走廊盡頭的燈又熄了', '別回頭它就在身後', '門縫底下有影子', '鏡子裡的我慢了半拍', '雨停在半空', '把名字寫進風裡', '那年冬天的雪', '我們都沒有說話'];
const LINES = Array.from({ length: 24 }, (_, i) => ({ time: 1000 + i * 2600, text: TEXTS[i % TEXTS.length] }));
const SECTIONS = [{ start: 0, end: 20, label: 'verse' }, { start: 20, end: 45, label: 'chorus' }, { start: 45, end: 999, label: 'verse' }];
const LYRIC = new Set([...TEXTS.join('')]);
const EXPOSE = ['BIGCHAR_LOOKS', 'AUDIO_BG', 'audioGain', 'BACK_TEXT_ALLOW', 'BACK_BG', 'BG_GAIN', 'TEXT_BG', 'BG_LINE_MIN', 'BG_LINE_RECENT', 'BG_FADE_LINE', 'planBackgrounds', 'backgroundsAt', 'ensureBackgrounds', 'buildPlan', 'depthMap', 'heroCut'];
const DS = (extra) => Object.assign({ jizuraPlacement: 'full', jizuraFlair: 'ornate', lyricIntensity: 'normal', jizuraParts: 'extended', jizuraBackLayer: '1', jizuraOriginal: '1' }, extra);

function backEnv(opts = {}) {
  const env = loadJizura({ pack: true, expose: EXPOSE, globals: PHRASES, ...opts });
  env.setLayer(fakeLayer('back'));
  return env;
}

// 把後景頁會畫的每個裝飾／背景／depth 部件包一層，記下它在指令記錄裡佔的範圍
function windows(env) {
  const { J } = env;
  const spans = [];
  const wrap = (obj, fn, key, info) => {
    const orig = obj[fn];
    obj[fn] = function (...a) {
      const s = { key, from: env.log.length, to: 0, cut: info ? info(a) : null };
      try { return orig.apply(this, a); } finally { s.to = env.log.length; spans.push(s); }
    };
  };
  for (const k of Object.keys(J.DECOR)) {
    const D = J.DECOR[k];
    if (D && D.draw) wrap(D, 'draw', 'decor:' + k, (a) => a[0] && a[0].cut);
    if (D && D.depth && D.back) wrap(D, 'back', 'depth:' + k);
  }
  for (const k of J.BG_ORDER) if (J.BG[k] && J.BG[k].draw && k !== 'none') wrap(J.BG[k], 'draw', 'bg:' + k, (a) => a[0] && a[0].cut);
  return spans;
}
// 看得到的字：畫在可見畫布上，或畫在最後會 drawImage 進可見畫布的畫布上（量位置用的探針畫布不算）
function textCalls(log, visible) {
  const into = new Map();
  for (const l of log) { const m = l.match(/^(\w+)\.drawImage\((\w+)/); if (m) { if (!into.has(m[2])) into.set(m[2], new Set()); into.get(m[2]).add(m[1]); } }
  const reach = new Set([visible]);
  for (let grew = true; grew;) { grew = false; for (const [src, dst] of into) if (!reach.has(src) && [...dst].some((d) => reach.has(d))) { reach.add(src); grew = true; } }
  return log.map((l, i) => [l, i]).filter(([l]) => /\.(fillText|strokeText)\(/.test(l) && reach.has(l.split('.')[0]) && [...l].some((ch) => LYRIC.has(ch) && CJK.test(ch)));
}

function playBack(id, ds, step = 240) {
  const env = backEnv();
  const spans = windows(env);
  let m;
  const log = env.record(() => { m = env.mount(LINES, { id, sections: SECTIONS }, ds); for (let ms = 0; ms < 66000; ms += step) m.at(ms); });
  return { env, spans, log, m };
}

test('the back page draws lyric glyphs only through depth parts or the audited allow-list; bigChar and watermarkKanji draw the hero word', () => {
  const env0 = backEnv();
  assert.deepEqual(JSON.parse(JSON.stringify(env0.t.BACK_TEXT_ALLOW)), { bg: ['bigChar', 'tzBgGlyphField'], decor: ['watermarkKanji'] }, '清單只有這三個');
  const AUDIT = require('./fixtures/jizura-backlayer-audit.json');
  for (const k of env0.t.BACK_TEXT_ALLOW.bg) assert.equal(AUDIT.parts[k].verdict, 'ok', '清單裡的背景都稽核過: ' + k);
  const allowed = new Set([...env0.t.BACK_TEXT_ALLOW.bg.map((k) => 'bg:' + k), ...env0.t.BACK_TEXT_ALLOW.decor.map((k) => 'decor:' + k)]);
  const seen = new Set();
  for (const [id, ds] of [['hero-4', DS({ jizuraBgSwitch: 'line' })], ['hero-5', DS({ jizuraBgSwitch: 'line' })], ['hero-8', DS({ jizuraBgSwitch: 'line', jizuraFlair: 'full' })], ['two-layers-2', DS({})]]) {
    const { spans, log, m } = playBack(id, ds);
    for (const [l, i] of textCalls(log, m.container.children[0].children[0].__id)) {
      // 最內層的那個部件負責這個字
      const own = spans.filter((s) => s.from <= i && i < s.to).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
      assert(own && (own.key.startsWith('depth:') || allowed.has(own.key)), id + '：後景頁的歌詞字不是 depth 部件或清單畫的: ' + (own ? own.key : '?') + ' ' + l.slice(0, 80));
      seen.add(own.key);
      if (own.key === 'bg:bigChar' || own.key === 'decor:watermarkKanji') {
        const cut = own.cut;
        const src = cut && (cut.__jzHeroOf || cut);
        const st = env0.J.ES_PACK.heroStrong(heroOf(String(src.text || '') + String((src.companion && src.companion.text) || '')));
        if (!st || [...st.text].length > 2) { assert.equal(cut, src, own.key + ' 沒有可用主角詞：照上游'); continue; }
        assert(cut.__jzHeroOf, own.key + ' 拿到的是主角詞替身');
        const hero = st.text;
        assert.equal(cut.text, [...hero][0], '單字部件用主角詞的第一個字');
        for (const ch of l.match(/\((.*)\)/)[1]) if (LYRIC.has(ch) && CJK.test(ch)) assert(hero.includes(ch), own.key + ' 畫了主角詞以外的字 ' + ch + ' / ' + hero);
      }
    }
  }
  assert(seen.has('bg:bigChar'), '測試歌要畫到 bigChar');
});

test('hero adapters: no hero (Latin, phrase module missing, long hero) falls back to the upstream choice', () => {
  const env = backEnv();
  env.c.document.body.dataset = DS({});
  const p = env.t.buildPlan(LINES, { id: 'hero-4', sections: SECTIONS });
  const cut = p.cuts.find((c) => c.line >= 0 && c.layout !== 'interlude');
  const hc = env.t.heroCut(p, cut, 'bigChar');
  assert.notEqual(hc, cut);
  assert.equal(hc.text, [...env.J.ES_PACK.heroStrong(heroOf(cut.text)).text][0], '單字部件用主角詞的第一個字');
  assert.equal(hc.__jzHeroOf, cut);
  assert.equal(hc.start, cut.start, '其他欄位照原 cut');
  assert.equal(env.t.heroCut(p, cut, 'bigChar'), hc, '每個 cut 只建一次替身');
  for (const globals of [{ LyricPhrases: { analyze: () => ({ method: 'segmenter', phrases: [], heroes: [{ phrase: 'Hold' }] }) } },
    {}, { LyricPhrases: { analyze: () => ({ method: 'segmenter', phrases: [], heroes: [{ phrase: '寫進風裡' }] }) } }]) {
    const e = loadJizura({ pack: true, expose: EXPOSE, globals });
    e.setLayer(fakeLayer('back'));
    e.c.document.body.dataset = DS({});
    const q = e.t.buildPlan(LINES, { id: 'hero-4', sections: SECTIONS });
    const c = q.cuts.find((x) => x.line >= 0 && x.layout !== 'interlude');
    assert.equal(e.t.heroCut(q, c, 'bigChar'), c, '沒有可用的主角詞：照上游（cut 原封不動）');
  }
});

test('text backgrounds follow the line being sung; gain is applied in the colour-to-alpha pass', () => {
  const env = backEnv();
  let m;
  env.record(() => { m = env.mount(LINES, { id: 'hero-4', sections: SECTIONS }, DS({})); m.at(2000); });
  const got = [];
  const orig = env.J.BG.bigChar.draw;
  env.J.BG.bigChar.draw = function (e, ...a) { got.push(e.cut); return orig.call(this, e, ...a); };
  const fake = { canvas: { width: 640, height: 360 } };
  const ctx = new Proxy(fake, { get: (o, k) => (k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
  const p = env.t.buildPlan(LINES, { id: 'hero-4', sections: SECTIONS });
  const lyricCuts = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude' && c.end - c.start > 0.6).slice(0, 6);
  for (const c of lyricCuts) env.def.debugDrawBackground(ctx, 'bigChar', (c.start + c.end) / 2, { plan: p, plainAlpha: true });
  assert.equal(got.length, lyricCuts.length);
  got.forEach((g, i) => assert.equal(g.__jzHeroOf || g, env.J.cutAt(p, (lyricCuts[i].start + lyricCuts[i].end) / 2), '第 ' + i + ' 個：讀的是正在唱的 cut'));
  // 去底色的增益：shader 有 u_gain，五個放出的背景有增益值
  const src = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(/uniform float u_gain/.test(src) && /a=min\(clamp\(a\*u_gain,0\.0,1\.0\),u_cap\)/.test(src));
  // bigChar 的樣子：選定 C（×3、強調色、最濃 0.6），A／B 留著、換一行就切
  assert(/const BIGCHAR_LOOK = 'C';/.test(src));
  assert.deepEqual(JSON.parse(JSON.stringify(env.t.BIGCHAR_LOOKS)), { A: { gain: 5 }, B: { gain: 3 }, C: { gain: 3, tint: true, cap: 0.6 } });
  assert.deepEqual(Object.keys(env.t.BG_GAIN).sort(), ['bigChar', 'tzBgBigDigits', 'tzBgGlyphField', 'tzBgNumField', 'wzBgTatewaku']);
  for (const v of Object.values(env.t.BG_GAIN)) assert(v > 1 && v <= 6);
  assert.deepEqual([...env.t.TEXT_BG].sort(), ['bigChar', 'tzBgBigDigits', 'tzBgGlyphField']);
});

test('the big-glyph family (back big word, watermarkKanji, bigChar) never overlaps or runs back to back', () => {
  let bigSeen = 0, wmSeen = 0, depthSeen = 0;
  for (const mode of ['section', 'line']) for (let s = 0; s < 72; s++) {
    const env = backEnv();
    env.c.document.body.dataset = DS({ jizuraBgSwitch: mode, jizuraFlair: ['restrained', 'ornate', 'full'][s % 3] });
    const p = env.t.buildPlan(LINES, { id: 'family-' + s, sections: SECTIONS });
    const wm = p.cuts.map((c) => (c.decor || []).some((d) => d.id === 'watermarkKanji'));
    for (let i = 1; i < wm.length; i++) assert(!(wm[i] && wm[i - 1]), 'watermarkKanji 連著兩個 cut');
    const wmLines = new Set(p.cuts.filter((c, i) => wm[i]).map((c) => c.line));
    wmSeen += wmLines.size;
    const blocks = env.t.ensureBackgrounds(p);
    const bigLines = new Set();
    blocks.forEach((b, i) => {
      if (b.key !== 'bigChar') return;
      bigSeen++;
      assert(!(blocks[i - 1] && blocks[i - 1].key === 'bigChar'), 'bigChar 背景段前後相連');
      for (let l = b.lines[0]; l <= b.lines[1]; l++) { bigLines.add(l); for (const d of [-1, 0, 1]) assert(!wmLines.has(l + d), 'bigChar 跟 watermarkKanji 太近（第 ' + l + ' 句）'); }
    });
    for (const r of env.t.depthMap(p).values()) {
      depthSeen++;
      const l = p.cuts[r.index].line;
      for (const d of [-1, 0, 1]) assert(!wmLines.has(l + d) && !bigLines.has(l + d), '背後大字跟另外兩個太近（第 ' + l + ' 句）');
    }
  }
  // watermarkKanji 在上游權重就低（約百分之一的裝飾），有排到就好
  assert(bigSeen > 3 && wmSeen > 0 && depthSeen > 3, '三種都有排到 ' + [bigSeen, wmSeen, depthSeen]);
});

test('scene change per line: one block per line, short lines join the previous one, no recent repeats, short cross-fade; per section unchanged', () => {
  const env = backEnv();
  const { BG_LINE_MIN, BG_LINE_RECENT, BG_FADE_LINE } = env.t;
  assert(BG_LINE_MIN >= 1 && BG_LINE_MIN <= 1.5 && BG_FADE_LINE < 0.6);
  // 有幾句很短（0.6 秒）
  const lines = LINES.map((l, i) => ({ time: l.time - (i % 5 === 3 ? 2000 : 0), text: l.text }));
  let blocksN = 0;
  for (let s = 0; s < 16; s++) {
    env.c.document.body.dataset = DS({ jizuraBgSwitch: 'line', jizuraFlair: s % 2 ? 'ornate' : 'full' });
    const p = env.t.buildPlan(lines, { id: 'perline-' + s, sections: SECTIONS });
    const blocks = env.t.planBackgrounds(p);
    const info = p.__jzLines;
    blocksN += blocks.length;
    let next = 0;
    blocks.forEach((b, i) => {
      assert.equal(b.lines[0], next, '句子連續覆蓋'); next = b.lines[1] + 1;
      if (i > 0) assert.equal(b.t0, info.usable[b.lines[0]].time / 1000, '段從句子開始');
      if (i > 0 && i < blocks.length - 1) assert(b.t1 - b.t0 >= BG_LINE_MIN - 1e-9, '每段至少 ' + BG_LINE_MIN + ' 秒');
      assert.equal(b.fade, BG_FADE_LINE);
      assert.notEqual(b.key, 'none', '每一句換景不會整片空白');
      if (b.key !== 'none') for (const q of blocks.slice(Math.max(0, i - BG_LINE_RECENT), i)) assert.notEqual(q.key, b.key, '最近用過的又抽到: ' + b.key);
    });
    assert.equal(next, info.usable.length);
    assert(blocks.length >= info.usable.length * 0.6, '大多一句一段');
    // 交叉淡化：換段後 BG_FADE_LINE 秒內兩個疊著、之後只剩一個
    const k = blocks.findIndex((b, i) => i > 0 && b.key !== 'none' && blocks[i - 1].key !== 'none');
    if (k > 0) {
      const mid = env.t.backgroundsAt(blocks, blocks[k].t0 + BG_FADE_LINE / 2);
      assert.equal(mid.length, 2);
      assert(Math.abs(mid[0].alpha + mid[1].alpha - 1) < 1e-6);
      assert.equal(env.t.backgroundsAt(blocks, blocks[k].t0 + BG_FADE_LINE + 0.01).length, 1);
    }
  }
  assert(blocksN > 200);
  // 跟著段落（預設）：沒設定與明確 section 一樣，段落交界一定換段
  env.c.document.body.dataset = DS({});
  const p0 = env.t.buildPlan(LINES, { id: 'perline-0', sections: SECTIONS });
  const a = JSON.stringify(env.t.planBackgrounds(p0).map((b) => [b.key, b.t0, b.lines]));
  env.c.document.body.dataset = DS({ jizuraBgSwitch: 'section' });
  assert.equal(JSON.stringify(env.t.planBackgrounds(p0).map((b) => [b.key, b.t0, b.lines])), a);
  assert(env.t.planBackgrounds(p0).every((b) => b.lines[1] - b.lines[0] + 1 <= 6));
});

test('scene change setting: defaults, server validation, panel buttons, extras wiring and five languages', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const defaults = read('public/js/lyric-template-defaults.js');
  assert.equal((defaults.match(/jizuraBgSwitch: 'section'/g) || []).length, 2, 'DEFAULT_SETTINGS 與文字PV 的模板預設');
  const glue = read('public/js/lyric-template-jizura.js');
  assert(/key: 'jizuraBgSwitch', target: 'data:jizuraBgSwitch', values: \['section', 'line'\], default: 'section'/.test(glue));
  const server = read('server/routes/handlers/lyrics.js');
  assert(/jizuraBgSwitch[\s\S]{0,200}\['section', 'line'\]/.test(server), '伺服器只收 section／line');
  const extras = read('public/js/lyric-extras.js');
  assert(/JIZURA_BG_SWITCHES = \['section', 'line'\]/.test(extras) && /settings\.jizuraBgSwitch/.test(extras));
  const html = read('public/index.html');
  const sub = html.slice(html.indexOf('jizura-backlayer-sub'));
  assert(/id="jizura-bgswitch-buttons"/.test(sub), '換景在後景層的子區塊裡');
  for (const v of ['section', 'line']) assert(html.includes('data-jizura-bg-switch="' + v + '"'));
  assert(!/id="jizura-bgswitch-buttons"[^>]*style=/.test(html), '不用 inline style');
  const i18n = read('public/js/i18n.js');
  for (const k of ['bgSwitchLabel', 'bgSwitchSection', 'bgSwitchLine', 'bgSwitchSectionTitle', 'bgSwitchLineTitle', 'bgSwitchHint']) {
    const m = i18n.match(new RegExp("'jizura\\." + k + "': \\[(.*)\\],"));
    assert(m, k);
    const v = JSON.parse('[' + m[1] + ']');
    assert(v.length === 5 && v.every((x) => typeof x === 'string' && x.trim()), k + ' 五語');
  }
});

// 標準部件＋內斂（換景預設「跟著段落」）的背景段，跟放出之前的轉接層（9c28498）用同一段程式算的雜湊一樣：
// 2 種擺法 × 4 種開關 × 12 首歌，每段的背景、起訖時間、句子範圍與參數
const PINNED_BASE_BG = '9260a158fe40405cbe6c55f8683990904d26308b91c58c1ccf0642bd48be4fd1';
test('standard parts + restrained: the back-page background plan is exactly what it was before the release; released backgrounds only from extended or ornate', () => {
  const crypto = require('node:crypto');
  const env = loadJizura({ expose: ['planBackgrounds', 'buildPlan'] });
  const out = [];
  for (const pl of ['full', 'sides']) for (const extra of [{}, { jizuraHorror: '1' }, { jizuraHorror: '1', jizuraHorrorLevel: 'dense' }, { jizuraHeavy: '1', jizuraLarge: '1' }]) for (let s = 0; s < 12; s++) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: pl, jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraBackLayer: '1' }, extra);
    const p = env.t.buildPlan(LINES, { id: 'bgbase-' + s, sections: SECTIONS });
    out.push(JSON.stringify(env.t.planBackgrounds(p).map((b) => [b.key, +b.t0.toFixed(3), +b.t1.toFixed(3), b.lines, b.P])));
  }
  assert.equal(crypto.createHash('sha256').update(out.join('\n')).digest('hex'), PINNED_BASE_BG);
  const REL = ['bigChar', 'tzBgNumField', 'tzBgBigDigits', 'tzBgGlyphField', 'wzBgTatewaku'];
  assert(!out.some((l) => REL.some((k) => l.includes('"' + k + '"'))), '標準＋內斂抽不到放出的背景');
  const seen = new Set();
  for (const ds of [{ jizuraParts: 'extended' }, { jizuraFlair: 'ornate' }]) for (let s = 0; s < 30; s++) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraBackLayer: '1' }, ds);
    for (const b of env.t.planBackgrounds(env.t.buildPlan(LINES, { id: 'bgrel-' + s, sections: SECTIONS }))) if (REL.includes(b.key)) seen.add(b.key);
  }
  assert.deepEqual([...seen].sort(), [...REL].sort(), '擴充或華麗：五個都會出現');
});

test('the six audio-reactive backgrounds: colour-to-alpha gain follows loudness and beats, only from extended or ornate', () => {
  const env = backEnv();
  const { AUDIO_BG, audioGain } = env.t;
  assert.deepEqual(Object.keys(AUDIO_BG).sort(), ['concentric', 'eqBars', 'noiseField', 'paperCut', 'ripples', 'vignettePulse']);
  for (const k of Object.keys(AUDIO_BG)) {
    const quiet = audioGain(k, { energy: 0.1, beat: { since: 0.4 } });
    const loud = audioGain(k, { energy: 0.9, beat: { since: 0.4 } });
    const onBeat = audioGain(k, { energy: 0.9, beat: { since: 0 } });
    assert(loud > quiet * 2, k + ' 大聲比小聲濃兩倍以上');
    assert(onBeat > loud * 1.4, k + ' 拍點上再亮一截');
    assert(audioGain(k, { energy: null, beat: null }) > 1, k + ' 沒有節拍資料：固定增益');
  }
  assert.equal(audioGain('xpFlowLines', { energy: 1, beat: { since: 0 } }), 1, '其他背景不動');
  const src = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(/const lively = \(p\.__jzLines && p\.__jzLines\.flair && p\.__jzLines\.flair !== 'restrained'\) \|\| partsMode\(\) === 'extended';/.test(src)
    && /BG_GAIN\[block\.key\] \|\| \(lively \? audioGain\(block\.key, env\) : 1\)/.test(src), '標準＋內斂不套');
});

// 2026-11-28 第四輪：主角詞改挑實字（虛字表 WEAK_ZH、「的」後面的句尾名詞加分），背後大字／bigChar／watermarkKanji 共用
test('hero word rule: content words over function words, head noun after 的 at line end, kanji only for Japanese', () => {
  const LP = require('../public/js/lyric-phrases.js');
  const e = loadJizura({ pack: true, globals: { LyricPhrases: LP } });
  const { depthHero, heroStrong, WEAK_ZH } = e.J.ES_PACK;
  const hero = (t) => { const r = depthHero({ text: t }, { text: t, timeline: null, off: -1, twinOff: -1, heroOnly: true }); return r && r.text; };
  const CASES = [
    ['我們在霓虹', ['霓虹']], ['熄滅以前把', ['熄滅']], ['名字寫進風裡', ['風']], ['你說海的另一邊有一盞不會睡的燈', ['燈']],
    ['那年冬天的雪落在沒有人走過的月台', ['雪', '冬天']], ['我把沒寄出的信摺成一艘', ['信']], ['清晨的街道還沒醒來', ['街道']],
    ['心裡的那首歌', ['歌']], ['聽見了嗎', ['聽見']], ['跳到天亮', ['天亮']], ['把音樂開大', ['音樂']],
    ['君の声が聞こえる', ['聞', '声']], ['直到天亮以前我都不會放開你的手', ['手']], ['星星一顆一顆熄滅在你的窗外', ['窗', '熄滅']],
  ];
  for (const [line, ok] of CASES) assert(ok.includes(hero(line)), line + ' → ' + hero(line) + '（預期 ' + ok.join('／') + '）');
  const ja = hero('夜空に花が咲く');
  assert(ja && [...ja].every((c) => /[㐀-鿿]/.test(c)) && '夜空に花が咲く'.includes(ja), '日文只取漢字: ' + ja);
  // 實字
  assert.deepEqual(JSON.parse(JSON.stringify(heroStrong('那首歌'))), { text: '歌', all: false });
  assert.deepEqual(JSON.parse(JSON.stringify(heroStrong('霓虹'))), { text: '霓虹', all: true });
  assert.equal(heroStrong('另一邊'), null, '全是虛字');
  assert.equal(heroStrong('寫進風裡'), null, '實字不連在一起（寫…風）不收');
  assert.equal(heroStrong('きらきら'), null, '全假名不收');
  assert.deepEqual(JSON.parse(JSON.stringify(heroStrong('声が'))), { text: '声', all: true });
  assert.deepEqual(JSON.parse(JSON.stringify(heroStrong('聞こえる'))), { text: '聞', all: false });
  for (const ch of '的了在把以前後裡一個這那不沒還過到進來') assert(WEAK_ZH.has(ch), ch);
  for (const ch of '燈雪信歌風夢光愛') assert(!WEAK_ZH.has(ch), ch);
  // 單字部件：bigChar 與 watermarkKanji 用同一個字（主角詞第一個字）
  const env = loadJizura({ pack: true, expose: ['heroCut', 'buildPlan'], globals: { LyricPhrases: LP } });
  env.setLayer(fakeLayer('back'));
  env.c.document.body.dataset = DS({});
  const lines = [{ time: 1000, text: '名字寫進風裡' }, { time: 5000, text: '熄滅以前把' }];
  const p = env.t.buildPlan(lines, { id: 'hero-rule', sections: [] });
  const c = p.cuts.find((x) => x.line === 0 && x.layout !== 'interlude');
  assert.equal(env.t.heroCut(p, c, 'bigChar').text, '風');
  assert.equal(env.t.heroCut(p, c, 'watermarkKanji').text, '風');
});

// 2026-11-28 第四輪：放出的後景裝飾裡太淡的幾個，在後景頁走去底色＋增益（最濃到 45–60%，數字在 shots3/INDEX.txt）；rainRipples 加了仍看不到，不放
test('faint released back decor: boosted only on the back page; rainRipples is not released', () => {
  const env = backEnv({ expose: ['FAINT_DECOR_GAIN'] });
  const G = env.t.FAINT_DECOR_GAIN;
  assert.deepEqual(Object.keys(G).sort(), ['asanoha', 'bokeh', 'grid', 'halftonePatch', 'ruledLines', 'rainStreaks', 'seigaiha', 'smoke', 'starField'].sort());
  for (const [k, g] of Object.entries(G)) { assert(g > 1 && g <= 8, k); assert(env.J.DECOR[k].__jzFaint && env.J.DECOR[k].layer === 'back', k); }
  const PT = require('../public/js/jizura-part-tables.js');
  const released = new Set(PT.RELEASE.ext.decor.map((r) => r[0]));
  for (const k of Object.keys(G)) assert(released.has(k), '只動擴充池放出的: ' + k);
  assert(!released.has('rainRipples'));
  const AUD = require('./fixtures/jizura-release-audit.json');
  assert(AUD.omitted.some((o) => o.id === 'decor.rainRipples' && o.reason));
  const src = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(/if \(!ctx \|\| !ctx\.canvas \|\| layerRole\(\) !== 'back' \|\| c2a === false \|\| !env\.sc\) return draw\.call\(this, env, bb, P\);/.test(src), '前景頁照原樣畫');
});
