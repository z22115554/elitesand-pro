'use strict';

// 露珠匯流（dewdrop）／撞拍積木（beatblocks）與共用底層 lyric-word-stage.js。
// 用假畫布記下每一次畫字：檢查「還沒唱到的不先出現、唱完整句都在、倒帶結果一致」這三件最重要的事。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SOURCES = ['public/js/lyric-word-stage.js', 'public/js/lyric-template-dewdrop.js', 'public/js/lyric-template-beatblocks.js'].map(read);
const IDS = ['dewdrop', 'beatblocks'];
const defaults = require('../public/js/lyric-template-defaults');

function stage(lyrics, { width = 1920, height = 1080, settings = {} } = {}) {
  const calls = { text: [], bad: [] };
  const context2d = () => new Proxy({ globalAlpha: 1 }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'measureText') return () => ({ width: 55 });
      if (key === 'getImageData') return () => ({ data: [255, 255, 255, 255] });
      return (...args) => {
        if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) calls.bad.push(String(key));
        if (key === 'fillText') calls.text.push({ char: args[0], alpha: target.globalAlpha });
      };
    },
    set(target, key, value) { if (typeof value === 'number' && !Number.isFinite(value)) calls.bad.push(String(key)); target[key] = value; return true; },
  });
  const element = () => { const g = context2d(); return { style: {}, dataset: {}, clientWidth: width, clientHeight: height, getContext: () => g, appendChild() {}, remove() {} }; };
  const env = {
    Intl, console, Map, Set, Promise,
    Path2D: class { moveTo() {} lineTo() {} closePath() {} quadraticCurveTo() {} },
    document: { createElement: element, querySelector: () => null, head: element() },
    getComputedStyle: () => ({ getPropertyValue: (name) => ({ '--display-font-size': `${settings.fontSize || 56}px`, '--lyric-max-width': `${settings.maxWidth || 100}%` }[name] || '') }),
    LyricPhrases: require('../public/js/lyric-phrases.js'),
    registry: {},
  };
  env.window = env; env.globalThis = env;
  env.LyricTemplates = { register(t) { env.registry[t.id] = t; } };
  vm.createContext(env);
  SOURCES.forEach((src) => vm.runInContext(src, env));
  const ctx = { getLyrics: () => lyrics };
  const at = (template, ms) => { calls.text.length = 0; template.onFrame(ms, ctx); return calls.text.map((c) => ({ ...c })); };
  return { env, ctx, calls, at, kit: env.LyricWordStage, container: element() };
}
const timed = (time, text, per = 300) => ({ time, text, words: Array.from(text).map((c, i) => ({ text: c, start: i * per, duration: per })) });
const shown = (calls) => new Set(calls.filter((c) => c.alpha > 0.05).map((c) => c.char));

test('逐字時間：每個字都留著、時間不倒退；長句拆成幾幕，空行與壞資料不會壞', () => {
  const { kit } = stage([]);
  const lyrics = [timed(1000, '整座城市牽著一條線'), { time: 5000, text: 'stay with me till the light', duration: 3000 }, { time: 9000, text: '   ' }, { time: 9500, text: '♪' },
    timed(10000, '這是一句很長很長的歌詞看看會不會超出畫面真的很長很長'), { time: 20000, text: '👩‍🎤唱歌', words: [] }, { time: 21000, text: '空逐字', words: [{ text: '', start: 0, duration: 0 }] }, null, { text: '沒有時間' }];
  const lines = kit.buildLines(lyrics);
  assert.equal(lines.flatMap((L) => L.chars.map((c) => c.c)).join(''), lyrics.filter((l) => l && typeof l.time === 'number').map((l) => l.text.replace(/\s/g, '')).join(''));
  assert.ok(lines.length > 7, '長句要拆成好幾幕');
  for (const L of lines) {
    assert.equal(L.words.reduce((n, w) => n + w.chars.length, 0), L.chars.length);
    L.chars.forEach((c, i) => { assert.ok(c.e > c.t); if (i) assert.ok(c.t >= L.chars[i - 1].t); });
  }
});


// A timing provider may split a single displayed grapheme across word records.
// The visible text must survive exactly once, with the covered timing span.
test('跨逐字時間記錄的組合字元保留完整字形與後續文字', () => {
  const { kit } = stage([]);
  const kernel = vm.runInNewContext(read('public/js/lyric-motion-kernel.js') + '\nLyricMotion;', { Intl });
  const cases = [
    { chunks: ['か', '\u3099', '終'], glyphs: ['か\u3099', '終'], times: [[0, .6], [.6, .9]] },
    { chunks: ['e', '\u0301', 'Z'], glyphs: ['e\u0301', 'Z'], times: [[0, .6], [.6, .9]] },
    { chunks: ['👩', '\u200d', '🎤', 'Z'], glyphs: ['👩\u200d🎤', 'Z'], times: [[0, .9], [.9, 1.2]] },
    { chunks: ['葛', '\u{E0100}', '星'], glyphs: ['葛\u{E0100}', '星'], times: [[0, .6], [.6, .9]] },
    { chunks: ['葛\u{E0100}', '星'], glyphs: ['葛\u{E0100}', '星'], times: [[0, .3], [.3, .6]] },
    { chunks: ['👩‍🎤', 'Z'], glyphs: ['👩‍🎤', 'Z'], times: [[0, .3], [.3, .6]] },
    { chunks: ['🇦', '🇧🇨', 'Z'], glyphs: ['🇦🇧', '🇨', 'Z'], times: [[0, .6], [.3, .6], [.6, .9]] },
    { chunks: ['が', '終'], glyphs: ['が', '終'], times: [[0, .3], [.3, .6]] },
    { chunks: ['A', ' ', 'B'], glyphs: ['A', 'B'], times: [[0, .3], [.6, .9]] },
  ];
  for (const { chunks, glyphs, times } of cases) for (const motion of [undefined, kernel]) {
    const text = chunks.join('');
    const line = { time: 0, text, words: chunks.map((text, i) => ({ text, start: i * 300, duration: 300 })) };
    const acts = kit.buildLines([line], motion);
    const chars = Array.from(acts.flatMap(act => act.chars));
    assert.deepEqual(Array.from(chars, c => c.c), glyphs, text);
    assert.deepEqual(Array.from(chars, c => [c.t, c.e]), times, text);
    assert.deepEqual(Array.from(acts.flatMap(act => act.words.flatMap(word => word.chars)), c => c.c), glyphs, text);
  }
});

for (const id of IDS) {
  test(`${id}：還沒唱到的字不先出現，唱完整句都在，倒帶與順著播的畫面相同`, () => {
    const lyrics = [timed(1000, '星光落在窗邊'), timed(4000, '你說月亮會想念')];
    const s = stage(lyrics), template = s.env.registry[id];
    template.mount(s.container, s.ctx);
    assert.equal(shown(s.at(template, 200)).size, 0, '前奏沒有字');
    const early = shown(s.at(template, 1150));
    assert.ok(early.has('星') && !early.has('窗') && !early.has('邊'), '第一個詞登場時，後面的詞還沒出現');
    const whole = shown(s.at(template, 3200));
    for (const c of '星光落在窗邊') assert.ok(whole.has(c), `唱完後整句都在：${c}`);
    const times = Array.from({ length: 90 }, (_, i) => i * 90), forward = times.map((t) => JSON.stringify(s.at(template, t)));
    times.slice().reverse().forEach((t, i) => assert.equal(JSON.stringify(s.at(template, t)), forward[times.length - 1 - i], `倒帶到 ${t}ms`));
    template.destroy();
  });

  test(`${id}：各種位置、字級與難搞的歌詞都不會算出壞座標`, () => {
    const lyrics = [timed(0, '短'), timed(300, '重疊的兩句', 400), { time: 700, text: 'stay with me till the light' }, timed(4000, '這是一句很長很長的歌詞看看會不會超出畫面'), { time: 12000, text: '👩‍🎤' }, { time: 12000, text: '同時開始' }, timed(20000, '最後一句')];
    for (const lyricPosition of ['left', 'right', 'center', 'split', undefined]) for (const [fontSize, maxWidth] of [[20, 30], [56, 100], [96, 100]]) {
      const s = stage(lyrics, { settings: { fontSize, maxWidth } }), template = s.env.registry[id];
      template.mount(s.container, s.ctx);
      template.onSettings({ lyricPosition, animationIntensity: 'chaotic' }, { ...s.ctx, getCurrentTimeMs: () => 0 });
      for (let t = -500; t < 25000; t += 170) s.at(template, t);
      assert.deepEqual(s.calls.bad, []);
      template.destroy();
    }
  });

  test(`${id}：同一個陣列換了內容再載入也要更新；清空後不留字`, () => {
    const lyrics = [timed(0, '舊的歌詞')], s = stage(lyrics), template = s.env.registry[id];
    template.mount(s.container, s.ctx); s.at(template, 1100);
    lyrics[0] = timed(0, '新來一句'); template.onLyricsLoaded(lyrics, s.ctx);
    assert.ok(shown(s.at(template, 1300)).has('新') && !shown(s.at(template, 1300)).has('舊'));
    lyrics.length = 0; template.onLyricsLoaded(lyrics, s.ctx);
    assert.equal(s.at(template, 1300).length, 0);
  });

  test(`${id}：選單、遙控器、顯示頁、預覽、統計與六種語言都接上`, () => {
    const d = defaults.templateDefaults(id), registered = stage([]).env.registry[id];
    assert.equal(d.template, id); assert.equal(d.lyricPosition, 'split');
    assert.ok(defaults.PADDING_LOCKED_TEMPLATES.includes(id));
    const display = read('public/display.html'), at = (name) => display.indexOf(`<script src="/js/${name}.js"></script>`);
    assert.ok(at('lyric-phrases') > 0 && at('lyric-phrases') < at('lyric-word-stage') && at('lyric-word-stage') < at(`lyric-template-${id}`));
    for (const page of ['public/index.html', 'public/controller.html']) assert.match(read(page), new RegExp(`data-template="${id}"`));
    assert.match(read('public/js/controller.js'), new RegExp(`return \\[[^\\]]*'${id}'[^\\]]*\\]\\.includes\\(template\\)`), '手機要有動畫強度');
    assert.ok(read('public/css/display.css').includes(`body.template-${id} #lyrics-container`));
    const item = JSON.parse(read('public/assets/template-previews/manifest.json')).items[id];
    for (const file of [item.video, item.poster]) assert.ok(fs.existsSync(path.join(root, 'public/assets/template-previews', file)));
    const { catalogs } = require('../public/js/i18n');
    assert.equal(catalogs['zh-TW'][`template.${id}`], registered.label);
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) for (const key of [`template.${id}`, `template.${id}Title`, `template.${id}Desc`]) assert.ok(catalogs[locale]?.[key], `${locale} 缺少 ${key}`);
    const ui = new RegExp(`${id}: \\{ label: '[^']+', description: '([^']+)', scope: '([^']+)'`).exec(read('public/js/lyric-extras.js')), auto = read('public/js/i18n-auto.js');
    assert.ok(auto.includes(JSON.stringify(ui[1]) + ': [') && auto.includes(JSON.stringify(ui[2]) + ': ['), '說明文字要有翻譯');
  });
}

test('word-stage：帶重音的拉丁字母依實際字寬排版，不會被當成直書漢字', () => {
  const s = stage([]), { env } = s;
  // 使用真共用分詞、度量和撞拍積木的布局入口，不需要下載字型或畫出像素。
  vm.runInContext(SOURCES[0].replace('  root.LyricWordStage = {', '  root.fixtureMeasure = measure;\n  root.LyricWordStage = {'), env);
  const kit = env.LyricWordStage;
  let spec;
  kit.define = value => { spec = value; };
  vm.runInContext(SOURCES[2].replace('  K.define({', '  K.fixtureLayout = layout;\n  K.define({'), env);
  const measured = [];
  const measure = text => {
    const lines = kit.buildLines([{ time: 1000, text, duration: 1600 }]);
    measured.length = 0;
    const S = { lines, W: 1920, H: 1080, opt: { place: 'left', size: 1, maxWidth: 1, power: 1, weight: 400, family: 'Fixture' },
      g: { save() {}, restore() {}, measureText(c) { measured.push(c); return { width: 55 }; } } };
    env.fixtureMeasure(S); spec.build(S); for (const L of lines) kit.fixtureLayout(S, L);
    return lines;
  };
  for (const text of ['Élan', 'Über', 'Łódź', 'Árbol', 'A\u0301rbol', 'Elan']) {
    const [L] = measure(text);
    assert.equal(L.words.length, 1);
    assert.equal(L.words[0].latin, true, text);
    assert.deepEqual(measured, Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), x => x.segment));
    assert.ok(L.chars.every(c => c.flow === 'h' && Math.abs(c.w - 0.58) < 1e-9), text);
    assert.equal(L.chars.map(c => c.c).join(''), text);
  }
  const normal = measure('Elan Uber Lodz Arbol'), accents = measure('Élan Über Łódź Árbol');
  const geometry = lines => JSON.stringify(lines.map(L => ({ words: L.words.length, steps: L.steps, chars: L.chars.map(c => [c.w, c.t, c.e, c.x, c.y, c.em, c.flow]) })));
  assert.equal(geometry(accents), geometry(normal), '相同測得字寬的詞應保留同一布局');
  for (const text of ['漢字', 'かな', '한글']) {
    const [L] = measure(text);
    assert.ok(L.words.every(w => !w.latin));
    assert.ok(L.chars.every(c => c.w === 1));
    assert.deepEqual(measured, []);
  }
});

function referenceContour(balls, k, cell) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    balls.forEach((b) => { const r = b.r + k * 4; x0 = Math.min(x0, b.x - r); x1 = Math.max(x1, b.x + r); y0 = Math.min(y0, b.y - r); y1 = Math.max(y1, b.y + r); });
    const w = Math.ceil((x1 - x0) / cell) + 3, h = Math.ceil((y1 - y0) / cell) + 3, F = new Float32Array(w * h); x0 -= cell; y0 -= cell;
    balls.forEach((b) => {
      const R = b.r + k * 5, ax = Math.max(0, Math.floor((b.x - R - x0) / cell)), bx = Math.min(w - 1, Math.ceil((b.x + R - x0) / cell)), ay = Math.max(0, Math.floor((b.y - R - y0) / cell)), by = Math.min(h - 1, Math.ceil((b.y + R - y0) / cell));
      for (let j = ay; j <= by; j++) for (let i = ax; i <= bx; i++) { const d = Math.hypot(x0 + i * cell - b.x, y0 + j * cell - b.y) - b.r; F[j * w + i] += Math.exp(Math.min(30, -d / k)); }
    });
    const V = F.map((v) => (v > 1e-6 ? Math.max(-6, Math.log(v)) : -6)), link = new Map(), pt = new Map();
    // 每個格子的交點用「邊」編號，接起來就是封閉輪廓
    const edge = (i, j, dir) => { const id = (j * w + i) * 2 + dir; if (!pt.has(id)) { const a = V[j * w + i], b = dir ? V[(j + 1) * w + i] : V[j * w + i + 1], q = a / (a - b); pt.set(id, dir ? [x0 + i * cell, y0 + (j + q) * cell] : [x0 + (i + q) * cell, y0 + j * cell]); } return id; };
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const c = (V[j * w + i] > 0 ? 1 : 0) | (V[j * w + i + 1] > 0 ? 2 : 0) | (V[(j + 1) * w + i + 1] > 0 ? 4 : 0) | (V[(j + 1) * w + i] > 0 ? 8 : 0);
      if (!c || c === 15) continue;
      const T = () => edge(i, j, 0), B = () => edge(i, j + 1, 0), Lf = () => edge(i, j, 1), R = () => edge(i + 1, j, 1), add = (a, b) => link.set(a, b);   // 水在行進方向的同一側
      if (c === 1) add(T(), Lf()); else if (c === 2) add(R(), T()); else if (c === 3) add(R(), Lf()); else if (c === 4) add(B(), R()); else if (c === 5) { add(T(), Lf()); add(B(), R()); }
      else if (c === 6) add(B(), T()); else if (c === 7) add(B(), Lf()); else if (c === 8) add(Lf(), B()); else if (c === 9) add(T(), B()); else if (c === 10) { add(R(), T()); add(Lf(), B()); }
      else if (c === 11) add(R(), B()); else if (c === 12) add(Lf(), R()); else if (c === 13) add(T(), R()); else if (c === 14) add(Lf(), T());
    }
    const path = new Path2D();
    while (link.size) {
      const start = link.keys().next().value, loop = []; let e = start;
      while (link.has(e)) { const n = link.get(e); link.delete(e); loop.push(pt.get(e)); e = n; }
      if (loop.length < 4) continue;
      loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (i) path.quadraticCurveTo(p[0], p[1], m[0], m[1]); else path.moveTo(m[0], m[1]); });
      const p = loop[0], q = loop[1]; path.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); path.closePath();
    }
    return path;
  }

test('Dewdrop 輪廓僅計算交界格點，完整水面路徑與舊版相同', () => {
  class Path {
    constructor() { this.ops = []; }
    moveTo(...p) { this.ops.push(['M', ...p]); }
    quadraticCurveTo(...p) { this.ops.push(['Q', ...p]); }
    closePath() { this.ops.push(['Z']); }
  }
  const source = read('public/js/lyric-template-dewdrop.js');
  const start = source.indexOf('  function contour('), end = source.indexOf('  function draw(', start);
  assert.ok(start >= 0 && end > start);
  let beforeLogs = 0, afterLogs = 0;
  const beforeMath = Object.create(Math), afterMath = Object.create(Math);
  beforeMath.log = v => { beforeLogs++; return Math.log(v); };
  afterMath.log = v => { afterLogs++; return Math.log(v); };
  const old = new Function('Path2D', 'Math', referenceContour.toString() + '\nreturn referenceContour;')(Path, beforeMath);
  const next = new Function('Path2D', 'Math', source.slice(start, end) + '\nreturn contour;')(Path, afterMath);
  const inputs = [];
  for (const n of [1, 3, 8, 16, 30]) for (let i = 0; i < 20; i++) {
    const H = [360, 720, 1080, 1440][i % 4];
    const balls = Array.from({ length: n }, (_, j) => ({ x: (.1 + ((j * 31 + i * 11) % 80) / 100) * H * 16 / 9,
      y: (.1 + ((j * 17 + i * 13) % 75) / 100) * H, r: (.004 + ((j * 13 + i * 7) % 16) / 100) * H }));
    inputs.push([balls, H * .021, Math.max(4, H / 135)]);
  }
  inputs.push([[{ x: 0, y: 0, r: 16 }], 4, 4]); // a grid vertex exactly on the radius
  for (const args of inputs) assert.deepEqual(next(...args).ops, old(...args).ops);
  console.log('dewdrop contour log calls', { cases: inputs.length, beforeLogs, afterLogs });
  assert.ok(afterLogs < beforeLogs / 4, 'avoid logs for non-crossing grid cells');
});

function referenceBalance(words, max) {
    const pw = words.map((w) => w.pw), total = pw.reduce((a, b) => a + b, 0), k = clamp(Math.ceil(total / max - 0.12), 1, words.length);
    let best = null;
    (function go(from, left, rows, worst) {
      if (best && worst >= best.worst) return;
      if (left === 1) { const v = Math.max(worst, pw.slice(from).reduce((a, b) => a + b, 0)); if (!best || v < best.worst) best = { worst: v, rows: rows.concat([words.slice(from)]) }; return; }
      for (let i = from + 1; i <= words.length - left + 1; i++) go(i, left - 1, rows.concat([words.slice(from, i)]), Math.max(worst, pw.slice(from, i).reduce((a, b) => a + b, 0)));
    }(0, k, [], 0));
    return best;
  }

test('Dewdrop 分行保留最窄最大列寬及原始同分順序，避免枚舉分割', () => {
  const source = read('public/js/lyric-template-dewdrop.js');
  const start = source.indexOf('  function balance('), end = source.indexOf('  function build(', start);
  assert.ok(start >= 0 && end > start);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const old = new Function('clamp', referenceBalance.toString() + '\nreturn referenceBalance;')(clamp);
  const next = new Function('clamp', source.slice(start, end) + '\nreturn balance;')(clamp);
  let cases = 0;
  const check = (words, max) => { assert.deepEqual(next(words, max), old(words, max)); cases++; };
  for (let n = 1; n <= 9; n++) for (let seed = 0; seed < 120; seed++) {
    const words = Array.from({ length: n }, (_, j) => ({ id: j, pw: [.3, .5, .9, 1, 1.3, 2, 3][(seed * 17 + j * 7 + Math.floor(seed / (j + 1))) % 7] }));
    for (const max of [.3, .8, 1.6, 3, 5.3, 10]) check(words, max);
  }
  for (const n of [15, 20, 24, 27]) for (let seed = 0; seed < 4; seed++) for (const max of [1.6, 3, 5.3]) {
    check(Array.from({ length: n }, (_, j) => ({ id: j, pw: .45 + ((seed * 17 + j * 13) % 14) * .035 })), max);
  }
  const tall = Array.from({ length: 27 }, (_, j) => ({ id: j, pw: .58 * (.9 + .36 * .3) * 1.04 + (j ? .26 : 0) }));
  function counted(fn) {
    const words = tall.slice(); let slices = 0;
    Object.defineProperty(words, 'slice', { value(...args) { slices++; return Array.prototype.slice.apply(this, args); } });
    return { result: fn(words, 1.59), slices };
  }
  const before = counted(old), after = counted(next);
  assert.deepEqual(after.result, before.result);
  console.log('dewdrop wrap partition proof', { cases, beforeSlices: before.slices, afterSlices: after.slices, rows: after.result.rows.length });
  assert.ok(after.slices < before.slices / 10);
});

test('dewdrop：匯入逐字記錄互相重疊時，仍依每字時間登場並保留較晚的詞', () => {
  // 以應用程式原本接受的 parsedLyrics 格式和真共用 timing kernel 驗證。
  // 前一格持續較久，下一格已開始，並不表示前一格的每個字已唱到。
  const { sanitizeParsedLyrics } = require('../server/utils/track-schema');
  for (const following of [[], [timed(3600, '另一組文字', 200)]]) {
    const lyrics = sanitizeParsedLyrics([{ time: 1000, duration: 2600, text: 'ABCDE F', words: [
      { text: 'ABCDE ', start: 0, duration: 2300 }, { text: 'F', start: 300, duration: 300 },
    ] }, ...following]);
    const s = stage(lyrics, { width: 320, height: 180 });
    vm.runInContext(read('public/js/lyric-motion-kernel.js'), s.env);
    s.ctx.kernel = vm.runInContext('LyricMotion', s.env);
    const template = s.env.registry.dewdrop;
    const first = s.kit.buildLines(lyrics, s.ctx.kernel)[0];
    const charTimes = new Map(first.chars.map(c => [c.c, c.t * 1000]));
    assert.ok(charTimes.get('E') > charTimes.get('F') + 1000, 'fixture 必須保留重疊時碼');
    template.mount(s.container, s.ctx);
    for (const t of [1150, 1400, 1600, 1900, 2250, 2550]) {
      const visible = shown(s.at(template, t));
      for (const c of visible) if (charTimes.has(c)) assert.ok(t >= charTimes.get(c), `${c} 不可在自己的時間前出現`);
    }
    assert.ok(shown(s.at(template, 1600)).has('F'), '下一詞依自己的時間出現，不用等前一詞全完');
    assert.ok(shown(s.at(template, 2550)).has('E'), '較晚的字依自己的時間出現');
    const whole = shown(s.at(template, 3300));
    for (const c of 'ABCDEF') assert.ok(whole.has(c), `整句完成後仍保留 ${c}`);
    if (!following.length) for (const c of 'ABCDEF') assert.ok(shown(s.at(template, 4100)).has(c), `較早開始的長詞尚在正常停留時間：${c}`);
    template.destroy();
  }
});

test('dewdrop：同一詞跨重疊時碼格，最後一格不一定是最後登場的字', () => {
  const lyrics = [{ time: 1000, duration: 2400, text: 'ABCDE', words: [
    { text: 'ABCD', start: 0, duration: 2400 }, { text: 'E', start: 200, duration: 300 },
  ] }];
  const s = stage(lyrics, { width: 320, height: 180 });
  vm.runInContext(read('public/js/lyric-motion-kernel.js'), s.env);
  s.ctx.kernel = vm.runInContext('LyricMotion', s.env);
  const template = s.env.registry.dewdrop;
  const first = s.kit.buildLines(lyrics, s.ctx.kernel)[0];
  assert.equal(first.words.length, 1);
  const charTimes = new Map(first.chars.map(c => [c.c, c.t * 1000]));
  assert.ok(charTimes.get('D') > charTimes.get('E') + 1000);
  template.mount(s.container, s.ctx);
  for (const t of [1400, 1600, 1900, 2200, 2550, 2850]) {
    for (const c of shown(s.at(template, t))) assert.ok(t >= charTimes.get(c), `${c} 不可提前`);
  }
  for (const c of 'ABCDE') assert.ok(shown(s.at(template, 4200)).has(c), `整詞完成後仍保留 ${c}`);
  template.destroy();
});
