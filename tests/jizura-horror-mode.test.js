'use strict';
// 文字PV：間奏畫面設定（倒數與圓環／只有圓環／不顯示）與恐怖濃度「濃厚」。
// 預設值的輸出跟加這兩個設定之前一模一樣（釘住改動前轉接層算出的雜湊）；濃厚只在恐怖風開著時生效，
// 以恐怖部件為主、仍不含全畫面 fx／bg／trans，兩側模式不蓋中央。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('./helpers/isolated-data').isolateThisProcess();
const crypto = require('node:crypto');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..');
const OPTIN_AUDIT = require('./fixtures/jizura-optin-audit.json');

function load() {
  const makeCanvas = () => {
    const canvas = { width: 2, height: 2 };
    const ctx = new Proxy({ canvas, measureText: (s) => ({ width: 50 * [...String(s)].length }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    canvas.getContext = () => ctx; return canvas;
  };
  const c = { window: {}, console: { ...console, warn() {} }, Intl,
    document: { createElement: makeCanvas, body: { dataset: {} }, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }), LyricTemplates: { register(def) { c.def = def; } } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/vendor/jizura/jizura-engine.js'), 'utf8'), c);
  c.J = c.window.J;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-part-tables.js'), 'utf8'), c); // 部件表（display.html 在轉接層之前載入）
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8')
    .replace('  LyricTemplates.register({', '  window.audit={buildPlan,OPTIN_PARTS,OPTIN_LAYOUTS,COMPONENT_POOLS,EXTENDED_POOLS,CENTER_FREE_LAYOUTS,'
      + 'DENSE_HEAVY_EXTRA,DENSE_STYLES,DENSE_FLASH_EXCLUDE_FULL};\n  LyricTemplates.register({'), c);
  return { c, J: c.J, ...c.window.audit };
}

const ser = (p) => JSON.stringify({ cuts: p.cuts, events: p.events, style: p.style, fx: p.fx, styleKey: p.styleKey },
  (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v));

// 中日英混合、第 5 句後有 9 秒空檔（會自動插入間奏卡）
const LINES = ['走廊盡頭的燈又熄了一次', '廊下の灯りがまた消えた', 'The hallway light went out again', '別回頭 它就在你身後', '振り向かないで',
  'Do not turn around', '門縫底下有影子在等', '鏡の中のわたしが遅れてる', 'My reflection moves a beat too late']
  .map((text, i) => ({ time: 1500 + i * 3600 + (i >= 4 ? 9000 : 0), text }));
const SECTIONS = [{ start: 0, end: 12, label: 'verse' }, { start: 12, end: 30, label: 'chorus' }, { start: 30, end: 99, label: 'verse' }];

function defaultHash(env, extra, parts = 'extended', flagsList = [{}, { jizuraHorror: '1' }, { jizuraHorror: '1', jizuraLarge: '1' }, { jizuraHeavy: '1', jizuraLarge: '1', jizuraHorror: '1' }]) {
  const h = crypto.createHash('sha256');
  for (const flags of flagsList) {
    for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) {
      env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraParts: parts }, flags, extra);
      h.update(ser(env.buildPlan(LINES, { id: 'pin-song', title: 'Fake', sections: SECTIONS })));
    }
  }
  return h.digest('hex');
}
// 用加這兩個設定之前的 lyric-template-jizura.js（origin/main 5fa7de1）以同一個 defaultHash() 算出來的值
// 2026-11-28 業主核准放出被擋的上游部件（擴充池、自選開關後面；tests/fixtures/jizura-release-audit.json），擴充＋開關這組的畫面刻意改變，重新釘住；
// 預設（部件範圍＝標準、自選開關全關）另外用 PINNED_BASE 釘住，值是放出之前的轉接層（9c28498）算的——預設畫面一位元都沒變。
const PINNED_BEFORE = '724b2d2ec8e748ea7be7e5a6b54f8fd0fc48249014e505b69ed83c8ff30ef30f';
const PINNED_BASE = '3dfb85a3bfcff64560687fc3d02079e41524956d943997c7c0b7632e8dc05525';

test('defaults (unset or explicit) produce exactly the plans from before these settings existed', () => {
  const env = load();
  assert.equal(defaultHash(env, {}), PINNED_BEFORE);
  assert.equal(defaultHash(env, {}, 'base', [{}]), PINNED_BASE, '預設（標準部件、開關全關）跟放出之前一樣');
  assert.equal(defaultHash(env, { jizuraInterlude: 'auto', jizuraHorrorLevel: 'accent', jizuraHorrorPalette: '1' }), PINNED_BEFORE);
  // 濃厚／恐怖配色在恐怖風關著時沒有作用（第一組 flags 是全關）
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraHorrorLevel: 'dense', jizuraHorrorPalette: '0', jizuraLarge: '1' };
  const a = ser(env.buildPlan(LINES, { id: 'pin-song' }));
  env.c.document.body.dataset = { jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal', jizuraLarge: '1' };
  assert.equal(a, ser(env.buildPlan(LINES, { id: 'pin-song' })));
});

test('interlude screen: rings drops only the countdown, off removes the interlude cards but keeps the title card', () => {
  const env = load();
  const planFor = (mode) => {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: 'full', jizuraFlair: 'restrained', lyricIntensity: 'normal' }, mode ? { jizuraInterlude: mode } : {});
    return env.buildPlan(LINES, { id: 'interlude-d', title: 'Fake Song' });
  };
  const auto = planFor(null), rings = planFor('rings'), off = planFor('off');
  const il = (p) => Array.from(p.cuts).filter((c) => c.layout === 'interlude');
  assert.deepEqual(il(auto).map((c) => c.params.variant), ['counter'], '測試歌要有一張倒數間奏卡');
  assert.deepEqual(il(rings).map((c) => c.params.variant), ['rings']);
  assert.equal(il(off).length, 0);
  for (const p of [auto, rings, off]) assert.equal(p.cuts.filter((c) => c.layout === 'title').length, 1, '片頭歌名卡不受影響');
  const lyricCuts = (p) => JSON.stringify(p.cuts.filter((c) => c.layout !== 'interlude').map((c) => [c.text, c.layout, c.enter, c.start, c.end]));
  assert.equal(lyricCuts(rings), lyricCuts(auto));
  assert.equal(lyricCuts(off), lyricCuts(auto));
  assert.deepEqual(il(rings).map((c) => [c.start, c.end]), il(auto).map((c) => [c.start, c.end]));
  // 不顯示：空檔時間點沒有 cut（畫面全空）
  const gap = il(auto)[0];
  assert.equal(env.J.cutAt(off, (gap.start + gap.end) / 2), null);
  // 繪製不出錯
  const r = new env.J.Renderer();
  const ctx = env.c.document.createElement('canvas').getContext('2d');
  for (const p of [rings, off]) for (let t = gap.start - 1; t < gap.end + 1; t += 0.4) r.frame(ctx, p, t, { scale: 0.25, transparent: true, noHud: true, noTrans: true, noPost: true });
});

// 自編假歌詞（中／日／英各一首，不是任何真實歌曲）
const SONGS = {
  zh: ['走廊盡頭的燈又熄了一次', '我數著腳步聲越來越近', '門縫底下有影子在等', '別回頭 它就在你身後', '鏡子裡的我慢了一拍', '我們在雨夜裡唱同一首歌',
    '窗上的手印還沒乾', '誰在樓梯間輕輕敲門', '閉上眼睛 數到十', '那封信上的名字是我的', '別回頭 它就在你身後', '燈亮的時候它已經不在'],
  ja: ['廊下の灯りがまた消えた', '足音が少しずつ近づく', '扉の下で影が待ってる', '振り向かないで すぐ後ろにいる', '鏡の中のわたしが遅れてる', '雨の夜に同じ歌をうたう',
    '窓の手形はまだ乾かない', '誰かが階段でノックする', '目を閉じて 十まで数えて', 'その手紙の名前はわたしのもの', '振り向かないで すぐ後ろにいる', '灯りがつくともういない'],
  en: ['The hallway light went out again', 'I count the footsteps coming close', 'A shadow waits beneath the door', 'Do not turn around it is right behind you',
    'My reflection moves a beat too late', 'We sing the same song in the rain', 'The handprint on the glass is still wet', 'Someone knocks upon the stairs',
    'Close your eyes and count to ten', 'The name on the letter is mine', 'Do not turn around it is right behind you', 'When the lights come back it is gone'],
};
const songLines = (texts) => texts.map((text, i) => ({ time: 1500 + i * 3600 + (i >= 5 ? 16000 : 0), text }));
const SONG_SECTIONS = [{ start: 0, end: 16, label: 'verse' }, { start: 16, end: 30, label: 'pre_chorus' }, { start: 30, end: 48, label: 'chorus' }, { start: 48, end: 999, label: 'verse' }];

function densePlans(env, flags) {
  const out = [];
  for (const [lang, texts] of Object.entries(SONGS)) for (const placement of ['sides', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) for (const secs of [0, 1]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: mode, jizuraHorror: '1', jizuraHorrorLevel: 'dense' }, flags);
    out.push({ key: [lang, placement, mode, secs].join('/'), placement, mode, secs, p: env.buildPlan(songLines(texts), { id: 'dense-' + lang, sections: secs ? SONG_SECTIONS : undefined }) });
  }
  return out;
}

test('dense: at least 70% of lyric cuts use a horror layout or entrance in every song, without repeating the same pair back to back', () => {
  const env = load();
  const { J } = env;
  const isH = (g, k) => ((g === 'layout' ? J.LAYOUTS[k] : J.registry(g)[k]) || {}).set === 'horror';
  const per = {};
  let accentHorror = 0, accentCuts = 0;
  for (const { key, p } of densePlans(env, {})) {
    const cuts = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude');
    const lang = key.split('/')[0];
    per[lang] = per[lang] || [0, 0];
    per[lang][1] += cuts.length;
    per[lang][0] += cuts.filter((c) => isH('layout', c.layout) || isH('enter', c.enter)).length;
    let same = 0;
    for (let i = 1; i < cuts.length; i++) if (cuts[i].layout === cuts[i - 1].layout && cuts[i].enter === cuts[i - 1].enter) same++;
    assert(same <= Math.ceil(cuts.length * 0.05), key + ' repeats ' + same);
    assert(new Set(cuts.map((c) => c.layout)).size >= 3, key + ' layout variety');
  }
  for (const [lang, [h, n]] of Object.entries(per)) assert(h / n >= 0.7, `${lang}: ${h}/${n}`);
  // 對照：點綴遠低於這個比例（證明濃厚真的有差）
  for (const { p } of densePlans(env, { jizuraHorrorLevel: 'accent' })) {
    const cuts = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude');
    accentCuts += cuts.length; accentHorror += cuts.filter((c) => isH('layout', c.layout) || isH('enter', c.enter)).length;
  }
  assert(accentHorror / accentCuts < 0.4, 'accent ' + accentHorror / accentCuts);
});

test('dense: parts respect their switches and tiers, never add full-screen fx/bg/trans, and sides keeps the centre clear', () => {
  const env = load();
  const { J, OPTIN_PARTS, OPTIN_LAYOUTS, EXTENDED_POOLS, DENSE_FLASH_EXCLUDE_FULL } = env;
  const rows = new Map();
  for (const [g, list] of Object.entries(OPTIN_PARTS)) for (const [k, needs, tier, sidesOk] of list) rows.set(g + '.' + k, { needs, tier, sidesOk });
  const layoutRows = new Map(OPTIN_LAYOUTS.map(([k, needs, where]) => [k, { needs, where }]));
  const evidence = new Map(OPTIN_AUDIT.evidence.map((e) => [e.id, e]));
  for (const [flags, bits] of [[{}, 4 | 2], [{ jizuraHeavy: '1' }, 7]]) {
    let heavyUsed = 0;
    for (const { key, placement, mode, secs, p } of densePlans(env, flags)) {
      assert(env.DENSE_STYLES.includes(p.__jzHorrorStyle), key + ' style ' + p.__jzHorrorStyle);
      assert.equal(p.style.schemes.length, 1);
      assert(J.lum(p.style.schemes[0].bg) < 0.3, key + ' dark scheme');
      const sides = placement === 'sides';
      for (const c of p.cuts.filter((x) => x.line >= 0 && x.layout !== 'interlude')) {
        // 轉接層用「句首＋1.5 秒」判斷段落（見 buildPlan 的 lineProfile）
        const probe = songLines(SONGS.zh)[c.line].time / 1000 + 1.5;
        const quiet = mode === 'calm' || (secs && (probe < 16 || probe >= 48));
        const L = layoutRows.get(c.layout);
        if (L) {
          assert.equal(L.needs & bits, L.needs, key + ' layout ' + c.layout);
          if (L.needs & 1) heavyUsed++;
          assert(L.where & (sides ? 2 : 1), key + ' where ' + c.layout);
          if (!sides) assert(!DENSE_FLASH_EXCLUDE_FULL.includes(c.layout), key + ' flashing layout ' + c.layout);
          if (sides) assert((evidence.get('layout.' + c.layout).sides.central || 0) <= 0.02, key + ' centre ' + c.layout);
          if (quiet && J.LAYOUTS[c.layout].set === 'horror') assert(!(J.LAYOUTS[c.layout].tags || []).includes('glitch'), key + ' quiet glitch layout ' + c.layout);
        }
        for (const cut of [c, c.companion].filter(Boolean)) {
          assert.equal(cut.bg || 'none', 'none'); assert(!cut.trans, key + ' trans ' + cut.trans);
          const used = ['enter', 'exit', 'hold', 'cam', 'treat'].map((g) => [g, cut[g]]).concat(cut.decor.map((d) => ['decor', d.id]));
          for (const [g, k] of used) {
            const row = rows.get(g + '.' + k);
            if (!row) { assert(EXTENDED_POOLS.chaotic[g].includes(k) || k === 'none', key + ' unknown ' + g + '.' + k); continue; }
            assert.equal(row.needs & bits, row.needs, `${key} ${g}.${k} needs ${row.needs}`);
            if (row.needs & 1) heavyUsed++;
            if (sides) assert(row.sidesOk, key + ' sidesOk ' + k);
            if (mode === 'calm') assert.equal(row.tier, 'q', key + ' calm tier ' + g + '.' + k);
            if (mode === 'normal') assert.notEqual(row.tier, 'c', key + ' normal tier ' + g + '.' + k);
          }
        }
      }
      for (const e of p.events) {
        assert(EXTENDED_POOLS.chaotic.fx.includes(e.type), key + ' fx ' + e.type);
        assert.notEqual((J.FXE[e.type] || {}).set, 'horror');
      }
      assert.equal(p.events.filter((e) => e.type === 'flash').length, 0, key + ' full-screen flash');
    }
    if (bits === 6) assert.equal(heavyUsed, 0, 'heavy parts need the heavy switch');
    else assert(heavyUsed > 0, 'heavy switch adds heavy horror parts');
  }
  // 數字從部件表算（2026-11-28 放出部件後是 15：多了 treat.hrInkBleed），面板提示文字也從同一張表代入，不再寫死
  const tables = require('../public/js/jizura-part-tables.js');
  assert.equal(env.DENSE_HEAVY_EXTRA, tables.heavyHorrorCount().total);
  assert.deepEqual(JSON.parse(JSON.stringify(Array.from(env.DENSE_FLASH_EXCLUDE_FULL))), tables.DENSE_FLASH_EXCLUDE_FULL);
});

test('dense: horror palette lifts the style colours to stay readable on dark areas; switching it off keeps the panel colours', () => {
  const env = load();
  const { J } = env;
  const styles = new Set();
  for (let i = 0; i < 24; i++) {
    env.c.document.body.dataset = { jizuraPlacement: 'sides', lyricIntensity: 'normal', jizuraHorror: '1', jizuraHorrorLevel: 'dense' };
    const p = env.buildPlan(songLines(SONGS.zh), { id: 'palette-' + i });
    styles.add(p.__jzHorrorStyle);
    const sc = p.style.schemes[0];
    assert(J.contrast(sc.fg, '#101014') >= 7, sc.fg);
    assert(J.contrast(sc.accent, '#101014') >= 4.5, sc.accent);
    assert.notEqual(sc.fg.toLowerCase(), '#ffffff');
    // 非日文歌詞不用點陣字
    assert(!Object.values(p.style.fonts).flat().includes('dot'), JSON.stringify(p.style.fonts));
    env.c.document.body.dataset.jizuraHorrorPalette = '0';
    const q = env.buildPlan(songLines(SONGS.zh), { id: 'palette-' + i });
    assert.equal(q.style.schemes[0].fg, '#ffffff', '面板文字色（測試環境的預設白）');
    assert.equal(q.__jzHorrorStyle, p.__jzHorrorStyle, '關掉配色仍用同一套恐怖 style 的書體');
  }
  assert.deepEqual([...styles].sort(), ['hrCurse', 'hrNightRec', 'hrRuin'], '三套恐怖 style 都會依 seed 被選到');
});

test('dense plans render every frame in both placements without throwing', () => {
  const env = load();
  const r = new env.J.Renderer();
  const ctx = env.c.document.createElement('canvas').getContext('2d');
  for (const placement of ['sides', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: 'restrained', lyricIntensity: 'chaotic', jizuraHorror: '1', jizuraHorrorLevel: 'dense', jizuraHeavy: '1' };
    const p = env.buildPlan(songLines(SONGS.ja).slice(0, 8), { id: 'render-dense', sections: SONG_SECTIONS });
    for (let t = 0; t < 46; t += 0.29) r.frame(ctx, p, t, { scale: 0.25, transparent: true, noHud: true, noTrans: true, noPost: true });
  }
});

test('new settings are declared, validated, persisted with defaults and labelled in five languages', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'enum', key: 'jizuraHorrorLevel', target: 'data:jizuraHorrorLevel', values: ['accent', 'dense'], default: 'accent' }"));
  assert(tpl.includes("{ type: 'bool01', key: 'jizuraHorrorPalette', target: 'data:jizuraHorrorPalette', default: true }"));
  assert(tpl.includes("{ type: 'enum', key: 'jizuraInterlude', target: 'data:jizuraInterlude', values: ['auto', 'rings', 'off', 'beats'], default: 'auto' }"));
  const defaults = require('../public/js/lyric-template-defaults').templateDefaults('jizura');
  assert.equal(defaults.jizuraHorrorLevel, 'accent'); assert.equal(defaults.jizuraHorrorPalette, true); assert.equal(defaults.jizuraInterlude, 'auto');
  const server = require('../server/state/app-state.js').createAppState({ emit() {} }).playState.lyricSettings.lyricTemplateSettings.jizura;
  assert.equal(server.jizuraHorrorLevel, 'accent'); assert.equal(server.jizuraHorrorPalette, true); assert.equal(server.jizuraInterlude, 'auto');
  const handler = fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8');
  assert(handler.includes("['accent', 'dense'].includes(out[id].jizuraHorrorLevel)") && handler.includes("['auto', 'rings', 'off', 'beats'].includes(out[id].jizuraInterlude)"));
  assert(handler.includes("'jizuraHorrorPalette', 'jizuraBackLayer']"));
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert(extras.includes("const JIZURA_HORROR_LEVELS = ['accent', 'dense'];") && extras.includes("const JIZURA_INTERLUDES = ['auto', 'rings', 'off', 'beats'];"));
  assert(extras.includes("{ id: 'ls-jizura-horror-palette', key: 'jizuraHorrorPalette' }"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(html.includes('class="style-thumb active" data-jizura-horror-level="accent"') && html.includes('data-jizura-horror-level="dense"'));
  assert(html.includes('class="style-thumb active" data-jizura-interlude="auto"') && html.includes('data-jizura-interlude="rings"') && html.includes('data-jizura-interlude="off"'));
  assert(html.includes('id="ls-jizura-horror-palette"') && html.includes('id="jizura-interlude-field"'));
  const badges = fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8');
  for (const id of ['jizura-horror-level', 'jizura-interlude']) {
    assert(html.includes(`data-new-feature="${id}"`) && badges.includes(`'${id}':`), id);
    assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === id), 'whats-new ' + id);
  }
  const i18n = require('../public/js/i18n');
  const tables = require('../public/js/jizura-part-tables.js');
  const vars = tables.hintVars();
  assert.deepEqual(vars, { jzHeavyHorror: Math.max(vars.jzHeavyHorrorSides, vars.jzHeavyHorrorOther), jzHeavyHorrorSides: tables.heavyHorrorCount(tables.DENSE_FLASH_EXCLUDE_FULL).sides, jzHeavyHorrorOther: tables.heavyHorrorCount(tables.DENSE_FLASH_EXCLUDE_FULL).other });
  assert(html.includes('<script src="/js/i18n.js"></script>\n  <script src="/js/jizura-part-tables.js"></script>'), '面板在 i18n 之後載入部件表');
  const keys = ['horrorLevelLabel', 'horrorLevelAccent', 'horrorLevelDense', 'horrorLevelAccentTitle', 'horrorLevelDenseTitle', 'horrorLevelHint',
    'horrorPaletteLabel', 'horrorPaletteHint', 'horrorWarningDense', 'interludeLabel', 'interludeAuto', 'interludeRings', 'interludeOff',
    'interludeAutoTitle', 'interludeRingsTitle', 'interludeOffTitle', 'interludeHint'];
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    for (const k of keys) assert(i18n.catalogs?.[locale]?.['jizura.' + k], locale + ' jizura.' + k);
    // 「再開高耗能會多出 N 個」：數字是佔位符，面板載入部件表（jizura-part-tables.js）後代入從表算出來的值
    const hint = i18n.catalogs[locale]['jizura.horrorLevelHint'];
    for (const v of ['{jzHeavyHorror}', '{jzHeavyHorrorSides}', '{jzHeavyHorrorOther}']) assert(hint.includes(v), locale + ' ' + v);
    assert(!/\d/.test(hint), locale + ' no hard-coded count');
  }
});
