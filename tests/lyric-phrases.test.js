'use strict';

// 共用歌詞斷詞模組（public/js/lyric-phrases.js）
// 結果要穩定可測：Segmenter 的輸出跟 ICU 版本有關，所以「精確切法」的斷言一律注入假的 Segmenter
// 或走退路；用真正 Intl.Segmenter 的測試只驗證不變量（完整覆蓋、禁則、時間對得上）。
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/js/lyric-phrases.js');

const texts = (a) => a.phrases.map((p) => p.text);

// 假 Segmenter：依「|」切好的字串回傳段落（模擬瀏覽器的 word granularity 輸出）
function fakeSegmenter(spec) {
  return {
    segment(text) {
      const parts = spec.split('|');
      assert.equal(parts.join(''), text, '假 Segmenter 的切法要拼回原文');
      let index = 0;
      return parts.map((segment) => {
        const out = { segment, index, isWordLike: !/^[\s\p{P}\p{S}]+$/u.test(segment) };
        index += segment.length;
        return out;
      });
    },
  };
}

function assertCovers(a) {
  assert.equal(a.phrases.map((p) => p.text).join(''), a.text);
  let pos = 0;
  for (const p of a.phrases) {
    assert.equal(p.start, pos);
    assert.ok(p.end > p.start);
    assert.ok(p.coreStart >= p.start && p.coreEnd <= p.end && p.coreStart <= p.coreEnd);
    assert.equal(p.text, a.text.slice(p.start, p.end));
    pos = p.end;
  }
  assert.equal(pos, a.text.length);
  assert.deepEqual(a.breaks, a.phrases.slice(1).map((p) => p.start));
}

function assertKinsoku(a) {
  for (const b of a.breaks) {
    const next = Array.from(a.text.slice(b))[0];
    const prev = Array.from(a.text.slice(0, b)).pop();
    assert.ok(!P.NO_LINE_START.has(next), `「${next}」不可放行首：${a.text}`);
    assert.ok(!P.NO_LINE_END.has(prev), `「${prev}」不可放行尾：${a.text}`);
  }
}

test('語言判斷依字種：有假名是日文、有諺文是韓文、有漢字是中文', () => {
  assert.equal(P.detectLang('你說月亮會想念'), 'zh');
  assert.equal(P.detectLang('夜空にひとつ'), 'ja');
  assert.equal(P.detectLang('漢字だけ'), 'ja');
  assert.equal(P.detectLang('노래가 우리를'), 'ko');
  assert.equal(P.detectLang('starlight in my pocket'), 'latin');
  assert.equal(P.detectLang('……'), 'none');
});

test('中文：用 Segmenter 的詞界，句讀黏前、左括號黏後，短括號內容不拆', () => {
  const text = '你說月亮會想念我們的歌，「別走」好嗎？';
  const a = P.analyze(text, { segmenter: fakeSegmenter('你說|月亮|會|想念|我們|的|歌|，|「|別|走|」|好嗎|？') });
  assert.equal(a.method, 'segmenter');
  assert.deepEqual(texts(a), ['你說', '月亮', '會', '想念', '我們', '的', '歌，', '「別走」', '好嗎？']);
  assert.equal(a.phrases[6].core, '歌');
  assert.equal(a.phrases[7].core, '別走');
  assertCovers(a);
  assertKinsoku(a);
});

test('中文退路（沒有 Intl.Segmenter）：逐字切，跟舊模板一樣；英文單字整個保留', () => {
  const a = P.analyze('把今晚的星光 love you', { useSegmenter: false });
  assert.equal(a.method, 'fallback');
  assert.deepEqual(texts(a), ['把', '今', '晚', '的', '星', '光 ', 'love ', 'you']);
  assertCovers(a);
});

test('日文：助詞、助動詞與て形補助動詞黏回前一節（文節）', () => {
  const a = P.analyze('君の名前を呼んでいた', { segmenter: fakeSegmenter('君|の|名前|を|呼|んで|い|た') });
  assert.deepEqual(texts(a), ['君の', '名前を', '呼んでいた']);
  const b = P.analyze('夜空にひとつ、声が響く', { segmenter: fakeSegmenter('夜空|に|ひとつ|、|声|が|響く') });
  assert.deepEqual(texts(b), ['夜空に', 'ひとつ、', '声が', '響く']);
  assertKinsoku(b);
});

test('日文退路：漢字／片假名＋後接平假名為一節，單字助詞後面再切開', () => {
  const a = P.analyze('夜空にひとつ、声が響く', { useSegmenter: false });
  assert.deepEqual(texts(a), ['夜空に', 'ひとつ、', '声が', '響く']);
  const b = P.analyze('涙をこらえてカメラを見た', { useSegmenter: false });
  assert.deepEqual(texts(b), ['涙を', 'こらえて', 'カメラを', '見た']);
  assertCovers(b);
});

test('韓文與英文：一律以空白詞節為準（不受 Segmenter 影響）', () => {
  const ko = P.analyze('노래가 우리를 다시 잇는다', { segmenter: fakeSegmenter('노래|가| |우리|를| |다시| |잇는다') });
  assert.equal(ko.method, 'space');
  assert.deepEqual(texts(ko), ['노래가 ', '우리를 ', '다시 ', '잇는다']);
  const en = P.analyze('(Oh) I keep the starlight, in my pocket!');
  assert.deepEqual(texts(en), ['(Oh) ', 'I ', 'keep ', 'the ', 'starlight, ', 'in ', 'my ', 'pocket!']);
  assert.equal(en.phrases[4].core, 'starlight');
  assertCovers(en);
  assertKinsoku(en);
});

test('主角詞：排除虛詞、偏好較長實詞與句尾詞、重複出現加分', () => {
  const a = P.analyze('我想念你 想念你', { segmenter: fakeSegmenter('我|想念|你| |想念|你') });
  assert.equal(a.heroes[0].phrase, '想念');
  assert.ok(a.heroes[0].reasons.includes('repeat'));
  assert.ok(!a.heroes.some((h) => h.phrase === '你' || h.phrase === '我'));
  const en = P.analyze('I keep the starlight in my pocket');
  assert.deepEqual(en.heroes.slice(0, 2).map((h) => h.phrase), ['pocket', 'starlight']); // 句尾詞加分
  assert.ok(en.heroes.every((h) => !['i', 'the', 'in', 'my'].includes(h.phrase.toLowerCase())));
  const ja = P.analyze('夜空にひとつ、声が響く', { useSegmenter: false });
  assert.equal(ja.heroes[0].phrase, '響く');
  // 中文句尾語氣詞剝掉後只剩一個字，不拿句尾加分
  const zh = P.analyze('想念的歌 好嗎', { segmenter: fakeSegmenter('想念|的|歌| |好嗎') });
  assert.equal(zh.heroes[0].phrase, '想念');
});

test('主角詞：整首歌（context）重複出現的詞加分', () => {
  const ctx = ['星光落在窗邊', '星光照亮你', '海風吹過'];
  const a = P.analyze('海風帶走星光', { segmenter: fakeSegmenter('海風|帶走|星光'), context: ctx });
  const star = a.heroes.find((h) => h.phrase === '星光');
  const wind = a.heroes.find((h) => h.phrase === '海風');
  assert.ok(star.reasons.includes('song-repeat'));
  assert.ok(star.score > wind.score);
});

test('逐字時間：每個詞的起訖對得上原文的逐字時間', () => {
  const line = {
    time: 10000,
    text: '星光落在窗邊',
    words: Array.from('星光落在窗邊').map((ch, i) => ({ text: ch, start: i * 200, duration: 180 })),
  };
  const a = P.withTimings(P.analyze(line.text, { segmenter: fakeSegmenter('星光|落|在|窗邊') }), line);
  assert.deepEqual(a.phrases.map((p) => [p.text, Math.round(p.startMs), Math.round(p.endMs)]), [
    ['星光', 10000, 10380], ['落', 10400, 10580], ['在', 10600, 10780], ['窗邊', 10800, 11180],
  ]);
  // 唱得特別長的詞加分
  line.words[5].duration = 1200;
  const b = P.withTimings(P.analyze(line.text, { segmenter: fakeSegmenter('星光|落|在|窗邊') }), line);
  assert.ok(b.heroes[0].phrase === '窗邊' && b.heroes[0].reasons.includes('long-note'));
});

test('逐字時間：整句只有一個 word（退化逐字）或沒有 words 時平均分配', () => {
  const line = { time: 0, text: 'love you', words: [{ text: 'love you', start: 0, duration: 800 }] };
  const a = P.withTimings(P.analyze(line.text), line);
  assert.equal(a.phrases[0].startMs, 0);
  assert.equal(a.phrases[1].endMs, 800);
  const b = P.withTimings(P.analyze('你好'), { time: 1000, text: '你好' }, { lineEndMs: 2000 });
  assert.equal(b.phrases[b.phrases.length - 1].endMs, 2000);
});

test('charBreaks：不切英文單字與韓文詞節，禁則字元不放行首、左括號不放行尾', () => {
  const text = '「別走」好嗎？hello world 노래가';
  const breaks = P.charBreaks(text);
  for (const b of breaks) {
    assert.ok(!P.NO_LINE_START.has(text[b]));
    assert.ok(!P.NO_LINE_END.has(text[b - 1]));
    assert.ok(!(/[a-z]/i.test(text[b - 1]) && /[a-z]/i.test(text[b])));
  }
  assert.ok(breaks.includes(text.indexOf('world')));
  assert.ok(!breaks.includes(text.indexOf('ello')));
  assert.ok(!P.charBreaks('ちょっと').includes(1), '小假名不放行首');
});

test('wrap：依詞界折行，單一詞超寬才在詞內切', () => {
  const a = P.analyze('你說月亮會想念我們的歌，「別走」好嗎？', { segmenter: fakeSegmenter('你說|月亮|會|想念|我們|的|歌|，|「|別|走|」|好嗎|？') });
  const lines = P.wrap(a, (s) => Array.from(s).length, 8);
  assert.deepEqual(lines.map((l) => l.text), ['你說月亮會想念', '我們的歌，', '「別走」好嗎？']);
  const long = P.analyze('supercalifragilistic', {});
  const parts = P.wrap(long, (s) => s.length, 8);
  assert.equal(parts.map((l) => l.text).join(''), 'supercalifragilistic');
});

test('真正的 Intl.Segmenter（Node 內建 ICU）：不變量成立', { skip: !P.hasSegmenter() }, () => {
  const samples = [
    '你說月亮會想念我們的歌，「別走」好嗎？', '把今晚的星光收進口袋 love you',
    '夜空にひとつ、声が響く', '君の名前を呼んでいた（ずっと）', '노래가 우리를 다시 잇는다',
    'I keep the starlight in my pocket, oh!', '', '……', '(笑)',
  ];
  for (const text of samples) {
    const a = P.analyze(text);
    if (!text) { assert.deepEqual(a.phrases, []); continue; }
    assertCovers(a);
    assertKinsoku(a);
    const b = P.analyze(text);
    assert.deepEqual(texts(a), texts(b), '同一句兩次結果一樣');
  }
});

test('OBS 顯示頁有載入 LyricPhrases，新模板可以直接用（既有模板不呼叫它，畫面不變）', () => {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'public', 'display.html'), 'utf8');
  const at = (src) => html.indexOf(`<script src="${src}"></script>`);
  assert.ok(at('/js/lyric-phrases.js') > 0);
  assert.ok(at('/js/lyric-phrases.js') < at('/vendor/jizura/jizura-engine.js'), '在模板之前載入');
  // 這次改動當下就存在的模板：換成 LyricPhrases 前要先證明畫面逐像素不變（新模板不在此限）
  const EXISTING = ['aura', 'columnflow', 'drift', 'facet', 'jizura', 'ktv', 'lightboard', 'mirror', 'paperstrip', 'particle', 'pulse', 'spellbook', 'typewriter'];
  for (const id of EXISTING) {
    const file = path.join(root, 'public', 'js', `lyric-template-${id}.js`);
    if (!fs.existsSync(file)) continue;
    const name = path.basename(file);
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /LyricPhrases/, `${name} 改用了 LyricPhrases：請先證明畫面逐像素不變`);
  }
});
