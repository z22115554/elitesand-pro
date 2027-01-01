#!/usr/bin/env node
/**
 * 重建 public/vendor/jizura/jizura-engine.js（文字PV 模板用的 JIZURA 引擎）。
 *
 *   node tools/vendor-jizura.js <JIZURA 上游 checkout 路徑>
 *
 * 做的事：
 *   1. 依檔名順序串接上游 src/*.js，排除 11_export.js（MP4/PNG 匯出，需要 mp4-muxer）
 *      與 12_ui.js（上游編輯器 UI）——跟過去手動 vendor 的規則相同。
 *   2. 套上 Elitesand Pro 自己的效能與可選規劃修補（下面的 PATCHES，全部標記「Elitesand Pro:」）。
 *      每個修補的原文必須在上游剛好出現一次；上游改寫了那一段就直接失敗，要人工重看，
 *      不會默默產出一份少了修補的引擎。
 *   3. 複製上游 LICENSE（MIT 要求跟著散布）。
 *
 * 升級引擎之後還要：重跑覆蓋率／掉幀稽核（tools/audit-jizura-layouts.js），
 * 必要時更新 lyric-template-jizura.js 的版面清單。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const EXCLUDE = new Set(['11_export.js', '12_ui.js']);
const OUT_DIR = path.join(__dirname, '..', 'public', 'vendor', 'jizura');

// ─── Elitesand Pro 的效能與可選規劃修補 ───
// 字級吸附：canvas 每遇到沒見過的 px 字級就要重新解析整組字型（fallback 鏈、字形快取），
// 動畫中逐幀變化的字級每次 fillText 要 3–8ms（實測），重複字級只要 ~0.005ms。
// 畫字時把字級吸附到 1/24 八度的階梯（誤差 ≤1.5%），剩下的差距用縮放補回來。
const FONT_PX_DEF = `/* Elitesand Pro: canvas re-resolves the whole font (fallback chain, glyph strike) for every px size it has not seen,
   so a size animated frame by frame costs 3-8 ms per fillText (measured) against ~0.005 ms for a repeated size.
   Draw calls snap the font to a 1/24-octave ladder (at most 1.5% off) and make up the rest with a scale transform. */
J.fontPx = px => (px > 0 ? Math.pow(2, Math.round(Math.log2(px) * 24) / 24) : px);
`;

// Cache only immutable input runs, not the returned layout/glyph objects: animations may edit those.
// Exact font metrics are retained; changing size, tracking or alignment still uses the original arithmetic.
const TEXT_RUNS_DEF = `/* Elitesand Pro: reuse script classification and advance widths across frames. Returned layouts remain fresh.
   Bound both entry and glyph counts; font/language changes invalidate through J.metrics.clear(). */
const textRuns = new Map();
let textRunGlyphs = 0;
J.clearTextLayouts = () => { textRuns.clear(); textRunGlyphs = 0; };
function textRunsOf(text, font, vertical) {
  const key = JSON.stringify([text, font, !!J.TYPESET, vertical]);
  const hit = textRuns.get(key);
  if (hit) return hit;
  const runs = text.split('\\n').map(line => {
    const arr = [...line], ts = J.typesetLine(arr);
    arr.forEach((ch, i) => { ts[i].em = vertical && !/[A-Za-z0-9]/.test(ch) ? 1 : J.metrics.adv(font, ch); });
    return { arr, ts };
  });
  const count = runs.reduce((n, r) => n + r.arr.length, 0);
  if (count <= 512) {
    while (textRuns.size >= 256 || textRunGlyphs + count > 8192) {
      const oldest = textRuns.keys().next().value, removed = textRuns.get(oldest);
      textRunGlyphs -= removed.reduce((n, r) => n + r.arr.length, 0);
      textRuns.delete(oldest);
    }
    textRuns.set(key, runs); textRunGlyphs += count;
  }
  return runs;
}
`;

const EVENT_WINDOW_DEF = `/* Elitesand Pro: plans are immutable while rendering. Index sorted events once, retaining long overlapping
   effects and original draw order; rebuild for a replaced/resized event array or a changed frame rate. */
const eventWindows = new WeakMap();
function activeEvents(plan, t) {
  const events = plan.events, fps = plan.fps;
  let index = eventWindows.get(events);
  if (!index || index.fps !== fps || index.ends.length !== events.length) {
    const ends = new Float64Array(events.length);
    let last = -Infinity, maxEnd = -Infinity, sorted = true;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!Number.isFinite(ev.t) || !Number.isFinite(ev.dur) || ev.t < last) sorted = false;
      last = ev.t; maxEnd = Math.max(maxEnd, ev.t + Math.max(ev.dur, 1 / fps)); ends[i] = maxEnd;
    }
    index = { fps, ends, sorted }; eventWindows.set(events, index);
  }
  if (!index.sorted) return events.filter(ev => t >= ev.t && t < ev.t + Math.max(ev.dur, 1 / fps));
  let lo = 0, hi = events.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (index.ends[m] <= t) lo = m + 1; else hi = m; }
  const out = [];
  for (let i = lo; i < events.length && events[i].t <= t; i++) {
    const ev = events[i]; if (t < ev.t + Math.max(ev.dur, 1 / fps)) out.push(ev);
  }
  return out;
}
`;

// Opt-in planner options; projects without them keep the upstream RNG sequence and behaviour.
const UNIFY_OPTIONS_DEF = `  // Elitesand Pro: optional palette rotation; real section starts still own kime accents.
  const options = C.options && typeof C.options === 'object' ? C.options : {};
  const rule = (g, size, reuse) => {
    const r = options[g] || {};
    return { size: Number.isFinite(r.size) ? J.clamp(Math.round(r.size), 1, 12) : size,
      reuse: Number.isFinite(r.reuse) ? J.clamp(r.reuse) : reuse };
  };
  const span = Number.isFinite(options.paletteSpan) ? J.clamp(Math.floor(options.paletteSpan), 2, 32) : 0;
  let part = -1, start = 0;
  const paletteSections = span ? sec.map((s, i) => {
    if (s !== part) { part = s; start = i; }
    return s + ':' + Math.floor((i - start) / span);
  }) : sec;
  const previousPick = new Map();
`;
const STICKY_BEFORE = `  const sticky = (i, g, v, max, rng, fits = () => true, reuse = 0.85) => {
    const P = pal(i)[g];
    if (P.length >= max && rng.chance(reuse)) { const pool = P.filter(k => ok(g, k) && fits(k)); if (pool.length) return rng.pick(pool); }
    if (!P.includes(v) && P.length < max) P.push(v);
    return v;
  };`;
const STICKY_AFTER = `  const sticky = (i, g, v, max, rng, fits = () => true, reuse = 0.85) => {
    const P = pal(i)[g], r = rule(g, max, reuse);
    if (P.length >= r.size && rng.chance(r.reuse)) {
      const pool = P.filter(k => ok(g, k) && fits(k));
      if (pool.length) {
        const pick = rng.pick(pool);
        if (!options.avoidAdjacent) return pick; // Elitesand Pro: preserve the legacy early return/RNG
        v = pick;
      }
    }
    if (options.avoidAdjacent && (g === 'layout' || g === 'enter')) {
      const key = sec[i] + ':' + g, prev = previousPick.get(key);
      if (v === prev) {
        const pool = J.order(g).filter(k => k !== prev && ok(g, k) && fits(k));
        if (pool.length) v = rng.pick(pool);
      }
      previousPick.set(key, v);
    }
    if (!P.includes(v)) {
      if (options.avoidAdjacent && P.length >= r.size) P.shift();
      if (P.length < r.size) P.push(v);
    }
    return v;
  };`;

// v0.12 起部件清單變成 1,715 個，pickLayout／pickEnter／pickExit 每抽一次都要掃完整個順序表再跳過沒開的；
// 用 WeakMap 依 enabled 物件快取「有開的 key（保持原順序）」，抽選結果與亂數順序完全不變。
const ENABLED_ORDER_DEF = `/* Elitesand Pro: the pickers walk the whole order list (364 layouts / 251 entrances / 221 exits since v0.12) and
   skip disabled keys on every pick. Cache the enabled keys per enabled-map object, in the same order, so the
   candidates, weights and RNG draws are identical. */
const enabledOrders = new WeakMap();
function enabledOrder(map, order) {
  let hit = map && enabledOrders.get(map);
  if (!hit || hit.n !== order.length) { hit = { n: order.length, keys: order.filter(k => map && map[k]) }; if (map) enabledOrders.set(map, hit); }
  return hit.keys;
}
`;

const WORD_SPLIT_BEFORE = String.raw`const splitWords = (text, maxPer) => {
  const ws = text.trim().split(/\s+/), n = ws.length;
  const total = ws.reduce((a, w) => a + [...w].length, 0) + n - 1;
  const nLines = Math.min(n, Math.ceil(total / maxPer));
  if (nLines <= 1) return ws.join(' ');
  // balanced split: minimise the squared difference to the ideal line length
  const len = (a, b) => ws.slice(a, b).reduce((s, w) => s + [...w].length, 0) + (b - a - 1);
  const ideal = total / nLines, memo = new Map();
  const best = (i, l) => {
    if (l === 1) { const d = len(i, n) - ideal; return { c: d * d, cuts: [] }; }
    const key = i + "," + l; if (memo.has(key)) return memo.get(key);
    let r = { c: Infinity, cuts: [] };
    for (let j = i + 1; j <= n - l + 1; j++) { const d = len(i, j) - ideal, sub = best(j, l - 1), c = d * d + sub.c; if (c < r.c) r = { c, cuts: [j, ...sub.cuts] }; }
    memo.set(key, r); return r;
  };
  const cuts = [0, ...best(0, nLines).cuts, n], out = [];
  for (let k = 0; k < cuts.length - 1; k++) out.push(ws.slice(cuts[k], cuts[k + 1]).join(' '));
  return out.join('\n');
};`;

const WORD_SPLIT_AFTER = String.raw`/* Elitesand Pro: prefix lengths keep ordinary balanced splits exact. Restrict the recursive optimiser
   to 64 words (at most 64 stack frames); larger inputs use one forward pass and never split or discard a word. */
const splitWordsUncached = (text, maxPer) => {
  const ws = text.trim().split(/\s+/), n = ws.length, prefix = [0];
  for (const w of ws) prefix.push(prefix[prefix.length - 1] + [...w].length + 1);
  const total = prefix[n] - 1, nLines = Math.min(n, Math.ceil(total / maxPer));
  if (nLines <= 1) return ws.join(' ');
  if (nLines === n) return ws.join('\n');
  const len = (a, b) => prefix[b] - prefix[a] - 1;
  const ideal = total / nLines;
  let cuts;
  if (n <= 64) {
    const memo = new Map();
    const best = (i, l) => {
      if (l === 1) { const d = len(i, n) - ideal; return { c: d * d, cuts: [] }; }
      const key = i + "," + l; if (memo.has(key)) return memo.get(key);
      let r = { c: Infinity, cuts: [] };
      for (let j = i + 1; j <= n - l + 1; j++) { const d = len(i, j) - ideal, sub = best(j, l - 1), c = d * d + sub.c; if (c < r.c) r = { c, cuts: [j, ...sub.cuts] }; }
      memo.set(key, r); return r;
    };
    cuts = [0, ...best(0, nLines).cuts, n];
  } else {
    cuts = [0]; let start = 0;
    for (let l = 1; l < nLines; l++) {
      const limit = n - (nLines - l);
      let end = start + 1;
      while (end < limit && Math.abs(len(start, end + 1) - ideal) < Math.abs(len(start, end) - ideal)) end++;
      cuts.push(end); start = end;
    }
    cuts.push(n);
  }
  const out = [];
  for (let k = 0; k < cuts.length - 1; k++) out.push(ws.slice(cuts[k], cuts[k + 1]).join(' '));
  return out.join('\n');
};
/* Elitesand Pro: layouts ask again every frame. Cache immutable strings only, bounded by entries,
   input length and total UTF-16 code units of keys plus results; huge lyrics are never retained. */
const wordSplits = new Map();
let wordSplitChars = 0;
const splitWords = (text, maxPer) => {
  const key = text.length <= 2048 ? maxPer + '\0' + text : null;
  if (key !== null && wordSplits.has(key)) {
    const hit = wordSplits.get(key); wordSplits.delete(key); wordSplits.set(key, hit); return hit;
  }
  const value = splitWordsUncached(text, maxPer);
  if (key !== null) {
    const cost = key.length + value.length;
    while (wordSplits.size && (wordSplits.size >= 128 || wordSplitChars + cost > 32768)) {
      const oldest = wordSplits.keys().next().value;
      wordSplitChars -= oldest.length + wordSplits.get(oldest).length; wordSplits.delete(oldest);
    }
    wordSplits.set(key, value); wordSplitChars += cost;
  }
  return value;
};`;

const PATCHES = [
  { file: '06_layouts.js', find: WORD_SPLIT_BEFORE, replace: WORD_SPLIT_AFTER },
  { file: '06_layouts.js', find: 'J.splitLines = (text, maxPer) => {\n  const arr = [...text];',
    replace: 'J.splitLines = (text, maxPer) => {\n'
      + '  if (!Number.isFinite(maxPer) || maxPer <= 0) return text; // Elitesand Pro: invalid widths must not loop forever\n'
      + '  maxPer = Math.max(1, maxPer);\n  const arr = [...text];' },
  {
    file: '08_planner.js',
    find: 'lang: plan.lang, seed: project.seed }) : null;',
    replace: 'lang: plan.lang, seed: project.seed, options: project.unifyOptions }) : null; // Elitesand Pro: opt-in composition policy',
  },
  { file: '08_planner.js', find: '  const pals = new Map(), last = new Map();', replace: UNIFY_OPTIONS_DEF + '  const pals = new Map(), last = new Map();' },
  { file: '08_planner.js', find: 'const s2 = sec[i]; if (!pals.has(s2))', replace: 'const s2 = paletteSections[i]; if (!pals.has(s2))' },
  { file: '08_planner.js', find: STICKY_BEFORE, replace: STICKY_AFTER },
  {
    file: '08_planner.js',
    find: "      if (P.length >= 2 && o.rng.chance(0.8)) { const id = o.rng.pick(P); return J.DECOR[id] ? [decorParams(o.rng, id)] : list; }\n      for (const d of list) if (!P.includes(d.id) && P.length < 2) P.push(d.id);",
    replace: "      const r = rule('decor', 2, 0.8); // Elitesand Pro: rotate decoration motifs with the palette\n      if (P.length >= r.size && o.rng.chance(r.reuse)) { const id = o.rng.pick(P); return J.DECOR[id] ? [decorParams(o.rng, id)] : list; }\n      for (const d of list) if (!P.includes(d.id) && P.length < r.size) P.push(d.id);",
  },
  {
    file: '08_planner.js',
    find: '        ({ layout, enter, exit, hold, params, decor, treat, treatP, cam, camP, weightGrow } = again);',
    replace: '        // Elitesand Pro: repeats may keep their visual motif while receiving fresh motion.\n'
      + '        if (project.unifyOptions && project.unifyOptions.repeatMotion === false) ({ layout, params } = again);\n'
      + '        else ({ layout, enter, exit, hold, params, decor, treat, treatP, cam, camP, weightGrow } = again);',
  },
  {
    file: '04_styles.js',
    find: "  if (ov.enabled) st.schemes[0] = Object.assign({}, st.schemes[0], pickDefined(ov, ['bg', 'fg', 'sub']));",
    replace: "  if (ov.enabled) st.schemes[0] = Object.assign({}, st.schemes[0], pickDefined(ov, ['bg', 'fg', 'sub']));\n"
      + '  if (ov.enabled && ov.lockSchemes === true) st.schemes = [st.schemes[0]]; // Elitesand Pro: opt-in fixed overlay colours',
  },
  // 02_fonts：J.fontPx 定義，接在 J.fontCSS 之後
  { file: '02_fonts.js', insertAfterBlock: 'J.fontCSS = (key, px) => {', text: FONT_PX_DEF },
  // Live Stage 在背景建立遮罩。碎片編號會影響隨機種子，留到繪製實際使用時才分配。
  ...[
    ['function decompose(fontKey, ch, res) {',
      '/* Elitesand Pro: the desktop stage can prepare the same masks off thread.\n'
      + '   Keep piece IDs on the drawing thread in first-use order for seeded shatter. */\n'
      + 'J.glyphs.raster = rasterGlyph;\nJ.glyphs.buildMasks = glyphMasks;\nfunction rasterGlyph(fontKey, ch, res) {'],
    ['  const img = x.getImageData(0, 0, S, S).data;',
      '  return x.getImageData(0, 0, S, S);\n}\n\n'
      + 'function glyphMasks({ data: img }, res, createCanvas) {\n  const S = Math.ceil(res * 1.45), half = S / 2;'],
    ["    const pc = document.createElement('canvas'); pc.width = w; pc.height = h;",
      '    const pc = createCanvas?.();\n    if (pc) { pc.width = w; pc.height = h; }'],
    ["    const px = pc.getContext('2d'); const id = px.createImageData(w, h); const d = id.data;",
      "    const px = pc?.getContext('2d'); const id = px ? px.createImageData(w, h) : new ImageData(w, h); const d = id.data;"],
    ['    px.putImageData(id, 0, 0);\n    pieces.push({\n      id: ++_pid, cv: pc, res,',
      '    px?.putImageData(id, 0, 0);\n    pieces.push({\n      id: 0, cv: pc || id, res,'],
    ['  pieces.sort((a, b) => b.area - a.area);',
      '  return pieces;\n}\n\nfunction decompose(fontKey, ch, res) {\n'
      + '  const pieces = J.glyphs.takeMasks?.(fontKey, ch, res) ||\n'
      + "    glyphMasks(rasterGlyph(fontKey, ch, res), res, () => document.createElement('canvas'));\n"
      + '  for (const piece of pieces) piece.id = ++_pid;\n'
      + '  pieces.sort((a, b) => b.area - a.area);'],
  ].map(([find, replace]) => ({ file: '02_fonts.js', find, replace })),
  {
    file: '02_fonts.js',
    find: '  clear() { this.m.clear(); },',
    replace: '  clear() { this.m.clear(); if (J.clearTextLayouts) J.clearTextLayouts(); }, // Elitesand Pro: invalidate text runs too',
  },

  { file: '03_text.js', find: 'J.layoutText = (it) => {', replace: TEXT_RUNS_DEF + 'J.layoutText = (it) => {' },
  ...[false, true].map((vertical) => ({
    file: '03_text.js',
    find: (vertical ? '  } else {\n' : '  if (!vertical) {\n')
      + "    const sets = lines.map(line => { const arr = [...line]; return { arr, ts: J.typesetLine(arr) }; });",
    replace: (vertical ? '  } else {\n' : '  if (!vertical) {\n')
      + `    const sets = textRunsOf(text, it.font, ${vertical});`,
  })),
  ...[
    ['J.metrics.adv(it.font, ch) * ts[i].adv', 'ts[i].em * ts[i].adv'],
    ['J.metrics.adv(it.font, ch) * size * t.adv', 't.em * size * t.adv'],
    ['vAdv(it.font, ch, size) * ts[i].adv', 'ts[i].em * size * ts[i].adv'],
    ['vAdv(it.font, ch, size) * t.adv', 't.em * size * t.adv'],
    ["function vAdv(font, ch, size) { return /[A-Za-z0-9]/.test(ch) ? J.metrics.adv(font, ch) * size : size; }\n", ''],
  ].map(([find, replace]) => ({ file: '03_text.js', find, replace })),

  { file: '09_render.js', find: 'class Renderer {', replace: EVENT_WINDOW_DEF + '\nclass Renderer {' },
  {
    file: '08_planner.js',
    find: 'function pickLayout(rng, st, en, n, dur, history, emph, recap, portrait) {\n  const cands = [];\n  for (const k of J.LAYOUT_ORDER) {',
    replace: ENABLED_ORDER_DEF + 'function pickLayout(rng, st, en, n, dur, history, emph, recap, portrait) {\n  const cands = [];\n'
      + '  for (const k of enabledOrder(en.layout, J.LAYOUT_ORDER)) {   // Elitesand Pro: enabled keys only, same order',
  },
  { file: '08_planner.js', find: '  for (const k of J.ENTER_ORDER) {\n    if (!en.enter[k]) continue;',
    replace: '  for (const k of enabledOrder(en.enter, J.ENTER_ORDER)) {   // Elitesand Pro: enabled keys only, same order\n    if (!en.enter[k]) continue;' },
  { file: '08_planner.js', find: '  for (const k of J.EXIT_ORDER) {\n    if (!en.exit[k]) continue;',
    replace: '  for (const k of enabledOrder(en.exit, J.EXIT_ORDER)) {   // Elitesand Pro: enabled keys only, same order\n    if (!en.exit[k]) continue;' },
  {
    file: '09_render.js',
    find: '    for (let i = 0; i < events.length; i++) {\n      const ev = events[i]; if (ev.t > t) break; const dt = (t - ev.t) * 24;',
    replace: '    // Elitesand Pro: expired camera impulses cannot contribute; seek directly into the time window.\n'
      + '    let eventLo = 0, eventHi = events.length;\n'
      + '    while (eventLo < eventHi) { const m = (eventLo + eventHi) >>> 1; if ((t - events[m].t) * 24 > 14) eventLo = m + 1; else eventHi = m; }\n'
      + '    for (let i = eventLo; i < events.length; i++) {\n      const ev = events[i]; if (ev.t > t) break; const dt = (t - ev.t) * 24;',
  },

  // 03_text：主繪字函式（drawItem）
  {
    file: '03_text.js',
    find: '  ctx.font = wg ? J.varFontCSS(it.font, size, wg) : J.fontCSS(it.font, size);',
    replace: '  const fq = J.fontPx(size), fk = size / fq;      // Elitesand Pro: snapped font size, fk = remaining scale\n'
      + '  ctx.font = wg ? J.varFontCSS(it.font, fq, wg) : J.fontCSS(it.font, fq);',
  },
  {
    file: '03_text.js',
    find: '    grad = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);',
    replace: '    grad = ctx.createLinearGradient(0, -size * 0.5 / fk, 0, size * 0.5 / fk);',
  },
  // モーフ（變形）記錄每個字的最終矩陣與字型：矩陣要含補償縮放、px 記吸附後的字級，重畫時大小才一致
  {
    file: '03_text.js',
    find: '      ctx.save(); ctx.translate(gx, gy); if (crot) ctx.rotate(crot * J.DEG); if (csx !== 1 || csy !== 1) ctx.scale(csx, csy);',
    replace: '      ctx.save(); ctx.translate(gx, gy); if (crot) ctx.rotate(crot * J.DEG); if (csx * fk !== 1 || csy * fk !== 1) ctx.scale(csx * fk, csy * fk);   // Elitesand Pro: fk',
  },
  {
    file: '03_text.js',
    find: "env.glyphLog.push({ ch, m: [T.a, T.b, T.c, T.d, T.e, T.f], font: ctx.font, px: size,",
    replace: "env.glyphLog.push({ ch, m: [T.a, T.b, T.c, T.d, T.e, T.f], font: ctx.font, px: fq,",
  },
  {
    file: '03_text.js',
    find: '    if (csx !== 1 || csy !== 1) ctx.scale(csx, csy);\n    if (c && (c.clipY || c.clipX)) {',
    replace: '    if (csx * fk !== 1 || csy * fk !== 1) ctx.scale(csx * fk, csy * fk);   // Elitesand Pro: fk\n    if (c && (c.clipY || c.clipX)) {',
  },
  {
    file: '03_text.js',
    find: '      ctx.beginPath(); ctx.rect(cx[0] * g.w, cy[0] * g.h, (cx[1] - cx[0]) * g.w, (cy[1] - cy[0]) * g.h); ctx.clip();',
    replace: '      ctx.beginPath(); ctx.rect(cx[0] * g.w / fk, cy[0] * g.h / fk, (cx[1] - cx[0]) * g.w / fk, (cy[1] - cy[0]) * g.h / fk); ctx.clip();',
  },
  {
    file: '03_text.js',
    find: 'ctx.fillText(ch, ext.dx * k / ext.n / csx, ext.dy * k / ext.n / csy);',
    replace: 'ctx.fillText(ch, ext.dx * k / ext.n / (csx * fk), ext.dy * k / ext.n / (csy * fk));',
  },
  {
    file: '03_text.js',
    find: '      ctx.lineWidth = (it.stroke > 0 ? it.stroke : Math.max(1, size * 0.02)) / Math.sqrt(Math.abs(csx * csy));',
    replace: '      ctx.lineWidth = (it.stroke > 0 ? it.stroke : Math.max(1, size * 0.02)) / (Math.sqrt(Math.abs(csx * csy)) * fk);',
  },
  {
    file: '03_text.js',
    find: '      if (dash != null) { const L = size * 3.2; ctx.setLineDash([Math.max(0.01, L * dash), L]); ctx.lineDashOffset = 0; }\n      else if (it.strokeDash) ctx.setLineDash(it.strokeDash);',
    replace: '      if (dash != null) { const L = size * 3.2 / fk; ctx.setLineDash([Math.max(0.01, L * dash), L]); ctx.lineDashOffset = 0; }\n'
      + '      else if (it.strokeDash) ctx.setLineDash(fk === 1 ? it.strokeDash : it.strokeDash.map(v => v / fk));',
  },

  // Live Stage 只暫存重複的裝飾字。一般歌詞逐字照原樣繪製。
  ...[
    ["  const pxScale = size * Math.max(sx, sy) * (env.scale || 1);",
      "  const pxScale = size * Math.max(sx, sy) * (env.scale || 1);\n"
      + "  // Elitesand Pro: only the hosted stage can supply stamps for redundant decorative copies.\n"
      + "  const copies = !ghostPass && !wg && J.glyphs.repeated?.(env, it, fq);"],
    ["      for (let k = ext.n; k >= 1; k--) { ctx.globalAlpha = a * ea * (ext.fade ? 1 - (k - 1) / ext.n * 0.85 : 1); ctx.fillText(ch, ext.dx * k / ext.n / (csx * fk), ext.dy * k / ext.n / (csy * fk)); }",
      "      const wall = copies && copies(ch, 'wall');\n"
      + "      for (let k = ext.n; k >= 1; k--) {\n"
      + "        ctx.globalAlpha = a * ea * (ext.fade ? 1 - (k - 1) / ext.n * 0.85 : 1);\n"
      + "        const dx = ext.dx * k / ext.n / (csx * fk), dy = ext.dy * k / ext.n / (csy * fk);\n"
      + "        if (wall) wall(dx, dy); else ctx.fillText(ch, dx, dy);\n"
      + "      }"],
    ["    if (fill && !outlineOnly && fillA > 0.002 && dash == null) { ctx.globalAlpha = a * fillA; ctx.fillStyle = grad || gcol; ctx.fillText(ch, 0, 0); ctx.globalAlpha = a; }",
      "    if (fill && !outlineOnly && fillA > 0.002 && dash == null) {\n"
      + "      ctx.globalAlpha = a * fillA; ctx.fillStyle = grad || gcol;\n"
      + "      const face = copies && copies(ch, 'fill');\n"
      + "      if (face) face(0, 0); else ctx.fillText(ch, 0, 0);\n"
      + "      ctx.globalAlpha = a;\n"
      + "    }"],
    ["      ctx.strokeText(ch, 0, 0);\n      ctx.setLineDash([]);",
      "      const edge = copies && copies(ch, 'stroke');\n"
      + "      if (edge) edge(0, 0); else ctx.strokeText(ch, 0, 0);\n"
      + "      ctx.setLineDash([]);"],
  ].map(([find, replace]) => ({ file: '03_text.js', find, replace })),

  // 後景字（depth 部件）：後景頁要知道「這一刻每個歌詞字在哪裡」但不畫出來（跟モーフ同一套 glyphLog／hideText）。
  // 字的記錄多帶它屬於哪個 cut（兩側模式的左右兩半各自對逐字時間）；layer:'glyphs' 只排版面、不畫裝飾。
  {
    file: '03_text.js',
    find: "        stroke: it.stroke > 0 ? it.stroke : 0, strokeColor: typeof sCol === 'string' ? sCol : null, fill: fill && !(c && c.outline) });",
    replace: "        stroke: it.stroke > 0 ? it.stroke : 0, strokeColor: typeof sCol === 'string' ? sCol : null, fill: fill && !(c && c.outline), cut: env.cut || null });   // Elitesand Pro: cut",
  },
  {
    file: '09_render.js',
    find: "        hideText: morphOn, glyphLog: P.pass === 'main' ? opt.glyphLog || null : null,",
    replace: "        hideText: morphOn || !!opt.hideText, glyphLog: P.pass === 'main' ? opt.glyphLog || null : null,   // Elitesand Pro: opt.hideText",
  },
  {
    file: '09_render.js',
    find: "    if (env.layer !== 'front') for (const d of decor) {",
    replace: "    if (env.layer === 'glyphs') { try { return L.render(env); } catch (e) { return null; } }   // Elitesand Pro: layout only (glyph positions for the back page)\n"
      + "    if (env.layer !== 'front') for (const d of decor) {",
  },

  // 09_render：透明模式下 chroma／shake 在 frame() 裡畫，這裡的後製不用處理它們——
  // 否則透明模式的 alpha 保護會為一個什麼都不畫的效果複製、重新遮罩整張畫布（3 次全畫面合成）
  {
    file: '09_render.js',
    find: '    const active = plan.events.filter(ev => t >= ev.t && t < ev.t + Math.max(ev.dur, 1 / plan.fps));',
    replace: '    // Elitesand Pro: chroma / shake are rendered in frame(), not here - skip them, otherwise the transparent-mode\n'
      + '    // alpha guard below copies and re-masks the whole frame (3 full-canvas composites) for an effect that draws nothing\n'
      + "    const POST_BUILTIN = ['slice', 'block', 'invert', 'flash', 'zoom', 'mosaic'];\n"
      + '    const active = activeEvents(plan, t).filter(ev => t >= ev.t && t < ev.t + Math.max(ev.dur, 1 / plan.fps)\n'
      + '      && (POST_BUILTIN.includes(ev.type) || (J.FXE[ev.type] && J.FXE[ev.type].draw)));',
  },
  {
    file: '09_render.js',
    find: '    const guard = opt.transparent ? this.alphaGuard(ctx, S, sc) : null;',
    replace: '    const guard = opt.transparent && active.length ? this.alphaGuard(ctx, S, sc) : null; // Elitesand Pro: no masks for an empty effect window',
  },

  // 11p_layoutsA／C：兩個版面各自的小型畫字函式
  ...['11p_layoutsA.js', '11p_layoutsC.js'].map((file) => ({
    file,
    find: "  ctx.font = J.fontCSS(font, size); ctx.letterSpacing = sp.toFixed(2) + 'px';\n",
    replace: '  const fq = J.fontPx(size), fk = size / fq;      // Elitesand Pro: snapped font size (see J.fontPx)\n'
      + "  ctx.font = J.fontCSS(font, fq); ctx.letterSpacing = (sp / fk).toFixed(2) + 'px';\n",
    // 同一個函式裡緊接著的 fillText
    then: {
      find: '  ctx.fillText(text, x, y);',
      replace: '  if (fk !== 1) { ctx.translate(x, y); ctx.scale(fk, fk); ctx.fillText(text, 0, 0); } else ctx.fillText(text, x, y);',
    },
  })),
];

function countOf(hay, needle) {
  let n = 0; let i = hay.indexOf(needle);
  while (i >= 0) { n++; i = hay.indexOf(needle, i + needle.length); }
  return n;
}

function applyPatches(sources) {
  for (const p of PATCHES) {
    const src = sources.get(p.file);
    if (src == null) throw new Error(`修補目標 ${p.file} 不存在於上游 src/`);
    let out;
    if (p.insertAfterBlock) {
      const at = src.indexOf(p.insertAfterBlock);
      if (at < 0 || countOf(src, p.insertAfterBlock) !== 1) throw new Error(`${p.file}：找不到唯一的「${p.insertAfterBlock}」`);
      const close = src.indexOf('\n};\n', at);
      if (close < 0) throw new Error(`${p.file}：「${p.insertAfterBlock}」後面找不到區塊結尾`);
      out = src.slice(0, close + 4) + p.text + src.slice(close + 4);
    } else {
      const n = countOf(src, p.find);
      if (n !== 1) throw new Error(`${p.file}：修補原文出現 ${n} 次（預期 1 次）——上游改寫了這一段，請人工重看：\n${p.find}`);
      const at = src.indexOf(p.find);
      out = src.slice(0, at) + p.replace + src.slice(at + p.find.length);
      if (p.then) {
        const from = at + p.replace.length;
        const j = out.indexOf(p.then.find, from);
        if (j < 0 || j - from > 400) throw new Error(`${p.file}：畫字函式後面找不到緊接的「${p.then.find}」`);
        out = out.slice(0, j) + p.then.replace + out.slice(j + p.then.find.length);
      }
    }
    sources.set(p.file, out);
  }
}

function main() {
  const upstream = process.argv[2];
  if (!upstream || !fs.existsSync(path.join(upstream, 'src'))) {
    console.error('用法：node tools/vendor-jizura.js <JIZURA 上游 checkout 路徑>');
    process.exit(2);
  }
  const git = (args) => execFileSync('git', args, { cwd: upstream, encoding: 'utf8' }).trim();
  const commit = git(['rev-parse', '--short', 'HEAD']);
  const date = git(['log', '-1', '--format=%cs']);
  const dirty = git(['status', '--porcelain', '--', 'src', 'LICENSE']);
  if (dirty) throw new Error(`上游 checkout 的 src/ 有未提交的改動，請用乾淨的上游版本：\n${dirty}`);

  const names = fs.readdirSync(path.join(upstream, 'src')).filter((n) => n.endsWith('.js') && !EXCLUDE.has(n)).sort();
  const sources = new Map(names.map((n) => [n, fs.readFileSync(path.join(upstream, 'src', n), 'utf8').replace(/\r\n/g, '\n')]));
  applyPatches(sources);

  const header = `/*!
 * JIZURA 字面 — lyric motion engine (planner + renderer only)
 * https://github.com/852wa/JIZURA  (commit ${commit}, ${date})
 *
 * MIT License — Copyright (c) 2026 hakoniwa
 * Full license text: public/vendor/jizura/LICENSE (must ship with this file).
 *
 * Vendored for Elitesand Pro's 文字PV lyric template by tools/vendor-jizura.js. This file is the plain
 * concatenation of upstream src/*.js in filename order, EXCLUDING 11_export.js
 * (MP4/PNG export, needs mp4-muxer) and 12_ui.js (the upstream editor UI).
 * Upstream code is unmodified except for performance changes and opt-in planner hooks marked
 * "Elitesand Pro:"; the composition policy lives in
 * public/js/lyric-template-jizura.js.
 */
`;
  const body = names.map((n) => `/* ---- src/${n} ---- */\n${sources.get(n).replace(/\n*$/, '\n')}`).join('\n');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'jizura-engine.js'), header + body, 'utf8');
  fs.copyFileSync(path.join(upstream, 'LICENSE'), path.join(OUT_DIR, 'LICENSE'));
  const patched = (header + body).split('Elitesand Pro:').length - 1;
  console.log(`已重建 jizura-engine.js：上游 ${commit}（${date}），${names.length} 個檔案，${PATCHES.length} 個修補（${patched} 處標記）`);
}

main();
