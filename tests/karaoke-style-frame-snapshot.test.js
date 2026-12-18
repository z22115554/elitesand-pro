'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = file => readFileSync(join(__dirname, '../public/js', file), 'utf8');
const src = read('karaoke.js');

test('風息成字：墨跡退完後只畫散開的粒子，倒帶仍能重畫墨跡', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    ...(process.env.ELITESAND_TEST_BROWSER ? { executablePath: process.env.ELITESAND_TEST_BROWSER } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: 'no-preference' });
  await page.route('**/*', route => route.abort());
  await page.setContent('<style>html,body,#stage,#particle-root{margin:0;width:100%;height:100%}</style><div id="stage"></div>');
  for (const file of ['lyric-motion-kernel.js', 'lyric-template-settings.js', 'lyric-template-registry.js', 'lyric-template-particle.js']) {
    await page.addScriptTag({ content: read(file) });
  }
  const frames = await page.evaluate(async () => {
    const lines = [{ time: 0, duration: 3000, text: 'Return' }], ctx = { getLyrics: () => lines };
    const template = LyricTemplates.get('particle');
    template.mount(document.querySelector('#stage'), ctx);
    template.onLyricsLoaded(lines, ctx);
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const canvas = document.querySelector('#particle-root');
    const proto = CanvasRenderingContext2D.prototype, put = proto.putImageData;
    let maskWrites = 0;
    proto.putImageData = function (...args) { maskWrites++; return put.apply(this, args); };
    try {
      return [3250, 3550, 3250].map(ms => {
        maskWrites = 0;
        template.onFrame(ms, ctx);
        return { maskWrites, particles: Number(canvas.dataset.particleCount) };
      });
    } finally { proto.putImageData = put; template.destroy(); }
  });
  assert.ok(frames[0].maskWrites > 0 && frames[0].particles > 0);
  assert.equal(frames[1].maskWrites, 0);
  assert.ok(frames[1].particles > 0, '只有墨跡退完，粒子仍在散開');
  assert.deepEqual(frames[2], frames[0]);
});

function fixture(wordMode = true) {
  let reads = 0;
  const events = [], chars = [0, 1].map(wordIndex => {
    const active = new Set();
    return { dataset: { wordIndex }, active, classList: { add(key) { active.add(key); } } };
  });
  const ctx = {
    document: { body: { className: '', classList: { add() {} }, style: { setProperty() {} } } },
    isWordMode: () => wordMode, fastMode: false, previousLineEl: {}, currentLineIndex: 0,
    parsedLyrics: [{ time: 100, words: [{ start: 0 }, { start: 500 }] }],
    activeEl: { querySelectorAll: () => chars.filter(c => !c.active.has('active')) },
    romanizationMode: 'original', effectRegistry: new Map(),
  };
  for (const name of ['ktv-fill', 'stagger', 'first', 'second']) ctx.effectRegistry.set(name, {
    name,
    onFrame(_el, time, style) { events.push([name, time, style]); },
    onWordActive(_el, style) { events.push([name, 'word', style]); },
  });
  const start = src.indexOf('  function updateWords('), end = src.indexOf('\n  }', src.indexOf('  function resolveEffects(')) + 4;
  assert.ok(start >= 0 && end > start);
  runInNewContext(read('styles.js') + '\nglobalThis.styleApi = StylePresets;\n' + src.slice(start, end), ctx);
  const get = ctx.styleApi.getParams;
  ctx.styleApi.getParams = () => { reads++; return get(); };
  return { ctx, chars, events, reads: () => reads };
}

test('one style snapshot per frame drives both effect selection and timing callbacks', () => {
  const f = fixture();
  f.ctx.styleApi.setOverrides({ krcEffects: ['first', 'second'] });
  for (let i = 0; i < 80; i++) f.ctx.runFrameEffects(i * 16);
  assert.equal(f.reads(), 80);
  assert.equal(f.events.length, 240);
  assert.deepEqual(f.events.slice(0, 3).map(x => x[0]), ['ktv-fill', 'first', 'second']);
  assert.equal(f.events[0][2], f.events[1][2]);
  assert.equal(f.events[1][2], f.events[2][2]);
});

test('the next frame sees changes immediately, keeps the line-mode fallback and skips fast preview', () => {
  const f = fixture(false);
  f.ctx.styleApi.setOverrides({ effects: ['first'], krcEffects: ['second'] });
  f.ctx.runFrameEffects(0);
  f.ctx.styleApi.setStyle('rock');
  f.ctx.styleApi.setOverrides({ effects: ['second'] });
  f.ctx.runFrameEffects(1);
  f.ctx.fastMode = true;
  f.ctx.runFrameEffects(2);
  assert.deepEqual(f.events.map(([name, time, style]) => [name, time, style.name]), [
    ['stagger', 0, '可愛彈跳'], ['first', 0, '可愛彈跳'],
    ['stagger', 1, '搖滾炸裂'], ['second', 1, '搖滾炸裂'],
  ]);
});

test('word activation only reads style when needed, and still catches skipped timestamps', () => {
  const f = fixture();
  f.ctx.styleApi.setOverrides({ krcEffects: ['first'] });
  f.ctx.updateWords(90);
  assert.equal(f.reads(), 0);
  f.ctx.updateWords(800);
  assert.equal(f.reads(), 1);
  assert.ok(f.chars.every(c => c.active.has('active')));
  assert.deepEqual(f.events.map(x => x[0]), ['ktv-fill', 'first', 'ktv-fill', 'first']);
  f.ctx.updateWords(900);
  assert.equal(f.reads(), 1);
});

const convert = require('../public/vendor/opencc-cn2t.js').Converter({ from: 'cn', to: 'tw' });
function templateConversion(words, text = words.join(''), opts = {}) {
  const line = { text, time: 123, phonetic: 'romaji', _kWords: ['old'], words:
    words.map((s, i) => ({ text: s, start: 240 * i, duration: 220, phonetic: 'p' + i, xieyin: 'x' + i })) };
  const ctx = { OpenCC: { Converter: () => convert }, parsedLyrics: [line, ...(opts.extra || [])] };
  runInNewContext(src.slice(src.indexOf('  let s2tEnabled ='), src.indexOf('  function setTraditional('))
    + src.slice(src.indexOf('  let convertedLyricsCache ='), src.indexOf('  /**\n   * 提供給模板')), ctx);
  if (opts.converter) ctx.s2t = opts.converter;
  if (opts.noIntl) ctx.Intl = {};
  const result = ctx.getTemplateLyrics();
  assert.equal(ctx.getTemplateLyrics(), result);
  assert.deepEqual(line.words.map(w => w.text), words);
  assert.deepEqual(result[0].words.map(({ text, ...w }) => ({ ...w })), line.words.map(({ text, ...w }) => w));
  assert.equal(result[0].phonetic, 'romaji');
  runInNewContext('s2tEnabled = false', ctx);
  assert.equal(ctx.getTemplateLyrics(), ctx.parsedLyrics);
  return result[0];
}

test('word-timed lyrics use line-wide Chinese conversion without moving the original timing boundaries', () => {
  const words = ['头', '发乱了', '，', '干', '杯！', ' Cafe\u0301 👩🏽‍💻 ', '团', '𪢮', '皇', '后'];
  const line = templateConversion(words);
  const expected = ['頭', '髮亂了', '，', '乾', '杯！', ' Cafe\u0301 👩🏽‍💻 ', '團', '圞', '皇', '后'];
  assert.deepEqual(line.words.map(w => w.text), expected);
  assert.equal(line.text, expected.join(''));
  assert.equal('_kWords' in line, false);
  assert.equal(templateConversion(['皇', '后']).words[1].text, '后');
});

test('mismatched, ambiguous or Japanese lyrics retain their existing per-word or original spellings', () => {
  for (const parts of [['头', '发', ''], ['头', '发', 'e', '\u0301'], ['头', '发', '👩🏽‍', '💻']]) {
    assert.equal(templateConversion(parts).words[1].text, '發');
  }
  assert.equal(templateConversion(['头', '发'], '头发!').words[1].text, '發');
  for (const output of ['頭', '頭髮了', '頭X']) {
    const conv = s => s === '头发' ? output : s === '头' ? '頭' : '發';
    assert.equal(templateConversion(['头', '发'], undefined, { converter: conv }).words[1].text, '發');
  }
  assert.equal(templateConversion(['头', '发', '👩🏽‍💻'], undefined, { noIntl: true }).words[1].text, '發');
  assert.equal(templateConversion(['髪と', '头', '发']).text, '髪と头发');
  assert.equal(templateConversion(['头', '发'], undefined, { extra: [{ text: 'かな' }] }).text, '头发');
});

function phoneticsFixture(s2tEnabled) {
  const host = read('custom-template-host.js');
  const part = (code, start, end) => {
    const a = code.indexOf(start), b = code.indexOf(end, a);
    assert.ok(a >= 0 && b > a);
    return code.slice(a, b);
  };
  const ctx = {
    parsedLyrics: [{ time: 1000, duration: 1800, text: '汉字', words: [{ text: '汉', start: 0, duration: 400 }] }],
    s2tEnabled, KANA_RE: /[\u3040-\u30FF]/, currentLineIndex: -1,
    s2t: text => text.replace(/汉/g, '漢'), isJapaneseSong: () => false,
  };
  runInNewContext([
    part(src, '  function updateRomanization(', '\n  /**\n   * Phase 5: 設定時間偏移'),
    part(src, '  let convertedLyricsCache = null;', '\n  /**\n   * 提供給模板'),
    part(host, '  let lineCacheSource = null;', '\n  // 逐字（逐 grapheme）時間'),
    'function snapshot() { return apiLines({ getLyrics: getTemplateLyrics }); }',
  ].join('\n'), ctx);
  return ctx;
}

test('custom templates receive updated phonetics on the next read, with or without conversion', () => {
  for (const enabled of [false, true]) {
    const f = phoneticsFixture(enabled);
    const initial = f.snapshot();
    assert.equal(initial[0].phonetic, '');
    f.updateRomanization([{ time: 1000, text: '汉 字', phonetic: 'han zi', xieyin: '漢字',
      words: [{ phonetic: 'han', xieyin: '漢' }] }]);
    const updated = f.snapshot();
    assert.notEqual(updated, initial);
    assert.deepEqual([updated[0].text, updated[0].phonetic, updated[0].xieyin],
      [enabled ? '漢字' : '汉字', 'han zi', '漢字']);
    assert.equal(initial[0].phonetic, '', 'an old frozen snapshot stays unchanged');
    assert.equal(updated[0].time, 1000);
    assert.equal(updated[0].endTime, 2800);
    assert.equal(f.getTemplateLyrics()[0].words[0].phonetic, 'han');
    assert.equal(f.getTemplateLyrics()[0].words[0].xieyin, '漢');
  }
});

test('unmatched or duplicate phonetics do not replace the current template snapshot', () => {
  const f = phoneticsFixture(true);
  const lines = [{ time: 1000, text: '汉字', phonetic: 'han zi', xieyin: '漢字' }];
  f.updateRomanization(lines);
  const updated = f.snapshot();
  f.updateRomanization(lines);
  assert.equal(f.snapshot(), updated);
  f.updateRomanization([{ time: 1000, text: '另一首歌', phonetic: 'other' }]);
  f.updateRomanization([{ time: 1100, text: '汉字', xieyin: 'wrong time' }]);
  assert.equal(f.snapshot(), updated);
  assert.deepEqual([f.snapshot()[0].phonetic, f.snapshot()[0].xieyin], ['han zi', '漢字']);
});

test('retired template downloads cannot unregister a newer revision; active load failures still report', () => {
  for (const late of ['load', 'error', 'pending']) {
    const scripts = [], timers = new Set(), faults = [], registry = new Map();
    const id = 'x-local-marker';
    const document = {
      createElement: () => ({ dataset: {} }),
      body: {
        appendChild(script) { script.parentNode = this; scripts.push(script); },
        removeChild(script) { script.parentNode = null; },
      },
    };
    const window = { CustomTemplateSchema: require('../public/js/custom-template-schema'), location: { search: '' }, addEventListener() {} };
    runInNewContext(read('custom-template-host.js'), {
      window, document, KaraokeEngine: {},
      LyricTemplates: { has: key => registry.has(key), register: t => registry.set(t.id, t), unregister: key => registry.delete(key) },
      SocketClient: { on() {}, send(name, data) { faults.push([name, data.phase]); } },
      setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    });
    const apply = rev => window.ElitesandCustomTemplateHost.applyRuntime([{ id, rev, name: 'local', apiVersion: 1, main: rev + '.js' }]);
    const flush = () => { for (const fn of timers) fn(); timers.clear(); };
    apply('old');
    if (late === 'pending') scripts[0].onload();
    apply('current');
    if (late === 'load') scripts[0].onload?.();
    document.currentScript = scripts[1];
    assert.equal(window.ElitesandTemplates.define({ id, apiVersion: 1 }), true);
    scripts[1].onload();
    if (late === 'error') scripts[0].onerror?.();
    flush();
    assert.equal(registry.has(id), true, late);
    assert.deepEqual(faults, []);
    apply('broken');
    if (late === 'error') scripts[2].onerror();
    else scripts[2].onload();
    flush();
    assert.equal(registry.has(id), false);
    assert.deepEqual(faults, [['custom-template:fault', 'load']]);
  }
});
