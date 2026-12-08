'use strict';

/**
 * upgradeJapaneseXieyinWithV2() 的逐字（KRC word）覆蓋範圍。
 *
 * 不依賴真的 haqumei runtime：直接把 getSharedG2PProvider() 拿到的共用
 * provider 的 g2pBatch 換成假實作，鎖住「整句連同 wordLengths 一起送、
 * 回應的 words 陣列依序切回每個 word.xieyin」這個索引對應關係——這是最
 * 容易因為重構而悄悄錯位、又不會讓測試直接爆炸（只會把某個字的諧音套到
 * 另一個字上）的地方。
 *
 * 2026-09 改版：逐字改成「整句一起做，伺服端依字元數切回逐字」（見
 * romanizer.js 的函式註解），不再是每個 word 各自獨立呼叫 g2pBatch——
 * 這裡的假 provider 模擬的正是 ai/haqumei_sidecar.py 的 wordLengths 協定。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { upgradeJapaneseXieyinWithV2, getSharedG2PProvider } = require('../server/services/romanizer');

function withFakeProvider(t, impl) {
  const provider = getSharedG2PProvider();
  const original = provider.g2pBatch.bind(provider);
  provider.g2pBatch = impl;
  t.after(() => { provider.g2pBatch = original; });
  return provider;
}

test('整句文字連同 wordLengths 一起送出，只呼叫一次 g2pBatch', async (t) => {
  const calls = [];
  withFakeProvider(t, async (texts, opts) => {
    calls.push({ texts, wordLengths: opts && opts.wordLengths });
    return texts.map(() => ({ phonemes: [], kana: '' }));
  });

  const results = [
    { text: 'アイウ', xieyin: 'legacy-line-1', words: [{ text: 'ア' }, { text: 'イウ' }] },
    { text: 'エオ', xieyin: 'legacy-line-2' }, // 一般 LRC 行，沒有 words
  ];
  await upgradeJapaneseXieyinWithV2(results);

  assert.equal(calls.length, 1, '整首歌只能發一次 IPC，不能逐句/逐字各發一次');
  assert.deepEqual(calls[0].texts, ['アイウ', 'エオ']);
  assert.deepEqual(calls[0].wordLengths, [[1, 2], null]);
});

test('回應的 words 陣列依序切回每個 word.xieyin，line.xieyin 也正確更新', async (t) => {
  withFakeProvider(t, async (texts) => texts.map((text) => ({
    phonemes: [`line:${text}`],
    kana: text,
    words: text === 'アイウ' ? [['w:ア'], ['w:イウ']] : undefined,
  })));

  const results = [
    { text: 'アイウ', xieyin: 'legacy-line', words: [{ text: 'ア', xieyin: 'legacy-a' }, { text: 'イウ', xieyin: 'legacy-b' }] },
  ];
  await upgradeJapaneseXieyinWithV2(results);

  assert.equal(results[0].xieyin, 'line:アイウ');
  assert.equal(results[0].words[0].xieyin, 'w:ア');
  assert.equal(results[0].words[1].xieyin, 'w:イウ');
});

test('某個 word 分到空 phoneme 陣列時（KRC 邊界切在 Haqumei 詞中間的已知取捨），保留舊版諧音、不覆蓋成空字串', async (t) => {
  withFakeProvider(t, async (texts) => texts.map(() => ({
    phonemes: ['x'],
    kana: '',
    words: [['w:ok'], []], // 第二個 word 沒分到任何 phoneme
  })));

  const results = [
    { text: 'アイ', xieyin: 'legacy-line', words: [{ text: 'ア', xieyin: 'legacy-a' }, { text: 'イ', xieyin: 'legacy-b' }] },
  ];
  await upgradeJapaneseXieyinWithV2(results);

  assert.equal(results[0].words[0].xieyin, 'w:ok');
  assert.equal(results[0].words[1].xieyin, 'legacy-b', '空結果不能把既有的羅馬字諧音蓋成空白');
});

test('G2P 失敗時，整行與逐字的舊版羅馬字諧音都完整保留', async (t) => {
  withFakeProvider(t, async () => { throw Object.assign(new Error('boom'), { code: 'ENGINE_CRASHED' }); });

  const results = [
    { text: 'アイウ', xieyin: 'legacy-line', words: [{ text: 'ア', xieyin: 'legacy-word' }] },
  ];
  await assert.doesNotReject(() => upgradeJapaneseXieyinWithV2(results));
  assert.equal(results[0].xieyin, 'legacy-line');
  assert.equal(results[0].words[0].xieyin, 'legacy-word');
});

test('沒有任何日文行時完全不呼叫 g2pBatch', async (t) => {
  let called = false;
  withFakeProvider(t, async () => { called = true; return []; });
  await upgradeJapaneseXieyinWithV2([{ text: '' }, { text: '   ' }]);
  assert.equal(called, false);
});

test('xieyinManual 標記過的行/word 不會被 v2 結果覆蓋（Phase 6 使用者手動修正）', async (t) => {
  withFakeProvider(t, async (texts) => texts.map((text) => ({
    phonemes: [`v2:${text}`],
    kana: text,
    words: text === 'アイウ' ? [['v2:ア'], ['v2:イウ']] : undefined,
  })));

  const results = [
    {
      text: 'アイウ', xieyin: '使用者改過的整行', xieyinManual: true,
      words: [
        { text: 'ア', xieyin: '使用者改過的字', xieyinManual: true },
        { text: 'イウ', xieyin: '舊版自動諧音' }, // 沒被改過，v2 仍應正常覆蓋
      ],
    },
  ];
  await upgradeJapaneseXieyinWithV2(results);

  assert.equal(results[0].xieyin, '使用者改過的整行', 'xieyinManual 的整行不可被 v2 結果覆蓋');
  assert.equal(results[0].words[0].xieyin, '使用者改過的字', 'xieyinManual 的 word 不可被 v2 結果覆蓋');
  assert.equal(results[0].words[1].xieyin, 'v2:イウ', '同一行裡沒被標記的 word 仍要正常吃到 v2 結果');
});

test('whole-line G2P uses code point lengths and applies only automatic readings at matching indices', async (t) => {
  const glyphCount = { 'カ': 1, 'が': 1, 'が': 2, '𠮷': 1, '👩🏽‍🎤': 4, 'ラーメン': 4, '🎵': 1 };
  const pieces = Object.keys(glyphCount);
  let seed = 0x6d1743da;
  const random = (upper) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * upper);
  };
  const lines = Array.from({ length: 36 }, (_, i) => {
    if (i % 9 === 0) return { text: '  ', xieyin: 'blank' };
    const words = Array.from({ length: 2 + random(5) }, (_, j) => ({
      text: pieces[random(pieces.length)], xieyin: 'legacy-' + i + '-' + j, xieyinManual: random(3) === 0,
    }));
    return { text: words.map((entry) => entry.text).join(''), xieyin: 'legacy-line-' + i,
      xieyinManual: i % 4 === 0, ...(i % 7 ? { words } : {}) };
  });
  const active = lines.filter((line) => line.text.trim());
  let calls = 0;
  withFakeProvider(t, async (texts, { wordLengths }) => {
    calls++;
    assert.deepEqual(texts, active.map((line) => line.text));
    assert.deepEqual(wordLengths, active.map((line) => line.words?.map(({ text }) => glyphCount[text]) || null));
    return texts.map((_, i) => ({
      phonemes: ['generated-line-' + i],
      words: wordLengths[i]?.map((_, j) => (i + j) % 4 ? ['generated-word-' + i + '-' + j] : []),
    }));
  });
  const before = structuredClone(active);
  await upgradeJapaneseXieyinWithV2(lines);
  assert.equal(calls, 1);
  for (const [i, line] of active.entries()) {
    assert.equal(line.xieyin, line.xieyinManual ? before[i].xieyin : 'generated-line-' + i);
    for (const [j, word] of (line.words || []).entries()) {
      assert.equal(word.xieyin, word.xieyinManual || (i + j) % 4 === 0 ? before[i].words[j].xieyin : 'generated-word-' + i + '-' + j);
    }
  }
  assert.ok(lines.filter((line) => !line.text.trim()).every((line) => line.xieyin === 'blank'));
});
