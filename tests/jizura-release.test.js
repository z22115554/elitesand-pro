'use strict';
// 文字PV：2026-11-28 業主核准放出被擋的上游部件（tests/fixtures/jizura-release-audit.json，沙盒稽核）
// - 部件表（public/js/jizura-part-tables.js）跟稽核證據一一對得上；目視不收的不在表裡
// - 預設（標準部件、內斂、開關全關）不變：釘在 flair／back-layer／horror／original-parts 的 PINNED_BASE
// - 閃爍類位元只在華麗以上算；全畫面特效／轉場只在全開的全畫面；大板版面在華麗不連著兩句
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadJizura } = require('./helpers/jizura-vm');
const T = require('../public/js/jizura-part-tables.js');
const AUDIT = require('./fixtures/jizura-release-audit.json');

const EXPOSE = ['buildPlan', 'EXTENDED_POOLS', 'COMPONENT_POOLS', 'OPTIN_PARTS', 'OPTIN_LAYOUTS', 'EXT_SAFE_LAYOUTS', 'EXT_CENTER_FREE_LAYOUTS', 'FLAIR_FULL_PARTS'];

function releaseRows() {
  const R = T.RELEASE, out = new Map();
  const add = (id, where) => { assert(!out.has(id), '重複放出: ' + id); out.set(id, where); };
  for (const [g, rows] of Object.entries(R.ext)) for (const [k] of rows) add(g + '.' + k, 'ext');
  for (const [k] of R.extLayouts) add('layout.' + k, 'extLayout');
  for (const [g, keys] of Object.entries(R.fullOnly)) for (const k of keys) add(g + '.' + k, 'full');
  for (const [g, rows] of Object.entries(R.optin)) for (const [k] of rows) add(g + '.' + k, 'optin');
  for (const [k] of R.optinLayouts) add('layout.' + k, 'optinLayout');
  for (const [k] of R.fx) add('fx.' + k, 'fx');
  for (const [k] of R.trans) add('trans.' + k, 'trans');
  for (const [k] of R.bg) add('bg.' + k, 'bg');
  return out;
}

test('every released part has sandbox evidence, and the evidence matches the table it went into', () => {
  const rows = releaseRows();
  const ev = new Map(AUDIT.evidence.map((e) => [e.id, e]));
  assert.equal(AUDIT.source, 'sandbox-software-2026-11-28');
  for (const e of AUDIT.evidence) assert.equal(e.source, 'sandbox-software-2026-11-28', '每一列都標明是沙盒數字: ' + e.id);
  assert.deepEqual([...rows.keys()].sort(), [...ev.keys()].sort(), '表與證據一一對應');
  for (const o of AUDIT.omitted) assert(!rows.has(o.id) && o.reason, '目視不收的: ' + o.id);
  for (const [id, where] of rows) {
    const e = ev.get(id);
    if (where === 'ext' || where === 'extLayout') assert(e.needs === 0 && e.sidesOk && !e.flags.pieces, '擴充池只收不用開關、兩側可用、不拆筆畫的: ' + id);
    if (where === 'full') assert(e.flags.pieces, '只給全開的是拆筆畫的: ' + id);
    if (where === 'optin' || where === 'optinLayout') assert(e.needs > 0, '開關後面的要有 needs: ' + id);
  }
  // 開關位元跟證據一致
  for (const [g, list] of Object.entries(T.RELEASE.optin)) for (const [k, needs] of list) assert.equal(needs, ev.get(g + '.' + k).needs, g + '.' + k);
  for (const [k, needs] of T.RELEASE.optinLayouts) assert.equal(needs, ev.get('layout.' + k).needs || 2, k);
  for (const [k, needs] of T.RELEASE.fx) assert.equal(needs, ev.get('fx.' + k).needs, k);
});

const LINES = Array.from({ length: 24 }, (_, i) => ({ time: 1500 + i * 3200, text: ['霓虹熄滅以前', '把名字寫進風裡', '別讓燈熄滅', '夜還很長', '霧散了以後', '我們在雨夜裡唱同一首歌'][i % 6] }));
const SECTIONS = [{ start: 0, end: 25, label: 'verse' }, { start: 25, end: 50, label: 'chorus' }, { start: 50, end: 999, label: 'verse' }];
function plan(env, ds, id = 'rel') { env.c.document.body.dataset = ds; return env.t.buildPlan(LINES, { id, sections: SECTIONS }); }

test('flashing-only parts need 閃爍類 and Ornate or above; full-screen effects and transitions from the release only at Full in Center', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const flashKeys = new Set(Object.entries(T.RELEASE.optin).flatMap(([g, rows]) => rows.filter(([, n]) => n & T.OPTIN_FLASHY).map(([k]) => g + ':' + k)));
  assert(flashKeys.size >= 9);
  const used = (p) => new Set(p.cuts.flatMap((c) => [c, c.companion].filter((x) => x && typeof x === 'object').flatMap((x) => ['enter', 'exit', 'hold'].map((g) => g + ':' + x[g]))));
  for (let s = 0; s < 6; s++) {
    // 內斂＋閃爍類開著：表裡的閃爍類動作一個都不出現
    const r = used(plan(env, { jizuraPlacement: 'full', jizuraFlair: 'restrained', jizuraFlashy: '1', jizuraHeavy: '1', lyricIntensity: 'chaotic', jizuraParts: 'extended' }, 'f' + s));
    for (const k of r) assert(!flashKeys.has(k), '內斂不放閃爍類: ' + k);
  }
  const fxRel = new Set(T.RELEASE.fx.map(([k]) => k)), trRel = new Set(T.RELEASE.trans.map(([k]) => k));
  let fullFx = 0;
  for (let s = 0; s < 8; s++) {
    for (const [placement, flair] of [['full', 'ornate'], ['sides', 'full'], ['full', 'restrained']]) {
      const p = plan(env, { jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: 'chaotic', jizuraHorror: '1', jizuraHeavy: '1' }, 'x' + s);
      for (const e of p.events) assert(!fxRel.has(e.type), `${placement}/${flair}: ${e.type}`);
      for (const c of p.cuts) assert(!trRel.has(c.trans), `${placement}/${flair}: ${c.trans}`);
    }
    const p = plan(env, { jizuraPlacement: 'full', jizuraFlair: 'full', lyricIntensity: 'chaotic' }, 'x' + s);
    fullFx += p.events.filter((e) => fxRel.has(e.type)).length;
  }
  assert(fullFx > 0, '全開的全畫面真的會用到放出的特效');
});

test('big covering plates at Ornate in Center: never on two consecutive lines, and shifted toward the chorus compared with Full', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const cover = new Set(T.COVER_LAYOUTS);
  assert(cover.size >= 30 && cover.has('magazine') && cover.has('newspaper') && cover.has('billboard') && cover.has('cassette'));
  const chorusLines = LINES.filter((l) => l.time / 1000 >= 25 && l.time / 1000 < 50).length;
  const rate = (flair) => {
    let ch = 0, el = 0;
    for (let s = 0; s < 16; s++) {
      const p = plan(env, { jizuraPlacement: 'full', jizuraFlair: flair, lyricIntensity: 'normal', jizuraHeavy: '1' }, 'c' + s);
      const lines = new Set(p.cuts.filter((c) => c.line >= 0 && cover.has(c.layout)).map((c) => c.line));
      if (flair === 'ornate') for (const l of lines) assert(!lines.has(l - 1), `seed ${s}: 第 ${l - 1}、${l} 句連著大板`);
      for (const l of lines) { const t = LINES[l].time / 1000; if (t >= 25 && t < 50) ch++; else el++; }
    }
    return { ch: ch / (16 * chorusLines), el: el / (16 * (LINES.length - chorusLines)) };
  };
  const o = rate('ornate'), f = rate('full');
  assert(o.ch + o.el > 0, '華麗＋高耗能的全畫面會用到大板');
  // 全開不限；華麗的「非副歌：副歌」比例要明顯低於全開（權重 ×0.5＋不連著兩句）
  assert(o.el / Math.max(1e-6, o.ch) < 0.6 * (f.el / Math.max(1e-6, f.ch)), JSON.stringify({ o, f }));
});
