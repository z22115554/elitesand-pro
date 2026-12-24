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

  test(`${id}：選單、遙控器、顯示頁、預覽、統計與五種語言都接上`, () => {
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
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) for (const key of [`template.${id}`, `template.${id}Title`, `template.${id}Desc`]) assert.ok(catalogs[locale]?.[key], `${locale} 缺少 ${key}`);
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
