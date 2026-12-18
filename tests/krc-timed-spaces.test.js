'use strict';
// 回報 #33：酷狗的英文逐字把詞間空白做成自成一格的 `" <490,0>"`，以前解析時整格丟掉，
// 歌詞在 OBS 上黏成「I'llwishto…」。修法：夾在兩個詞中間的空白接到前一個詞尾（跟 QQ／網易雲同一種形狀），
// 已存進歌曲庫的舊結果由啟動重洗補回，快取只淘汰含這種空白格的 KRC，燈牌只裝空白的字格不再縮成 0 寬。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { LyricsEngine, restoreCachedLyricsEntries } = require('../server/services/lyrics-engine');
const { planReclean } = require('../server/services/lyrics-reclean');

// 回報那首歌（MJ Apanay - Time Machine）酷狗來源的實際格式：文字在前、時間在後
const KUGOU = [
  "[00:30.000]<5510>I'll<0,490> <490,0>wish<490,460> <950,0>to<950,450> <2940,0>the<2940,260> <3200,210>times<3410,620>",
  '[00:36.440]<5020>Why<0,370> <370,0>do<370,640> <1010,0>the<1010,320> <1330,0>stars<1330,550>',
  '[00:41.930]<5700>If<0,470> <470,0>most<470,600> <1070,0>of<1070,420>',
].join('\n');

test('酷狗自成一格的詞間空白接到前一個詞尾，時間不變', () => {
  const [first, second] = LyricsEngine.parseKrc(KUGOU);
  assert.equal(first.text, "I'll wish to the times");
  assert.deepEqual(first.words.map((w) => w.text), ["I'll ", 'wish ', 'to ', 'the ', 'times']);
  // 空白格自己的時間不另外變成一個詞，前一個詞的起訖照舊
  assert.deepEqual(first.words.map((w) => [w.start, w.duration]), [[0, 490], [490, 460], [950, 450], [2940, 260], [3410, 620]]);
  assert.equal(second.text, 'Why do the stars');
});

test('行首行尾的空白格照舊丟掉；詞尾已有空白不重複；中文不受影響', () => {
  const [line] = LyricsEngine.parseKrc('[00:01.000]<1000> <0,10>a<10,100>  <110,0>b <120,50> <170,0>c<220,30> <250,0>');
  assert.equal(line.text, 'a b c');
  assert.deepEqual(line.words.map((w) => w.text), ['a ', 'b ', 'c']);
  const [cjk] = LyricsEngine.parseKrc('[00:01.000]<1000>你<0,100>好<100,100>');
  assert.deepEqual(cjk.words.map((w) => w.text), ['你', '好']);
  // QQ 音樂的形狀（詞尾自帶空白）原封不動
  const [qq] = LyricsEngine.parseKrc("[00:30.44]<5400>I'll <0,200>wish <200,352>to<552,424>");
  assert.deepEqual(qq.words.map((w) => w.text), ["I'll ", 'wish ', 'to']);
});

test('合唱聲部和正文共用一個詞時，只去掉前綴，保留逐字時間與詞間空白', () => {
  const text = [
    '[00:01.00]<00:01.00>男：我<00:01.84>聽<00:02.43>見<00:03.70>',
    '[00:01.00]<00:01.00>女<00:01.10>: Hello, <00:01.85>world!<00:02.56>',
    '[00:04.00]<00:04.00>合：<00:04.21>下<00:04.77>雨<00:05.51>',
    '[00:07.00]<00:07.00>男女<00:07.90>合唱<00:08.50>',
  ].join('\r\n');
  const lines = LyricsEngine.parseKrc(LyricsEngine.enhancedLrcToKrc(text));
  assert.deepEqual(lines.map((l) => [l.time, l.text, l.singer, l.words.map((w) => [w.text, w.start, w.duration])]), [
    [1000, '我聽見', 'a', [['我', 0, 840], ['聽', 840, 590], ['見', 1430, 1270]]],
    [1000, 'Hello, world!', 'b', [['Hello, ', 100, 750], ['world!', 850, 710]]],
    [4000, '下雨', 'both', [['下', 210, 560], ['雨', 770, 740]]],
    [7000, '男女合唱', 'both', [['男女', 0, 900], ['合唱', 900, 600]]],
  ]);
});

test('共用詞無法完整對上原文不猜時間，也不改來源詞', () => {
  const { annotateSingerParts, stripPrefixWords } = require('../server/services/singer-parts');
  const first = Object.freeze({ text: '女：飛', start: 110, duration: 480, phonetic: 'keep' });
  const words = [first, { text: '行', start: 590, duration: 410 }];
  const lines = ['女：飛行', '女：飛去', '女：走行', '男：早安'].map((text) => ({ text, words }));
  const out = annotateSingerParts(lines);
  assert.deepEqual(out[0].words, [{ ...first, text: '飛' }, words[1]]);
  assert.deepEqual(out.slice(1).map((l) => l.words), [[], [], []]);
  assert.equal(first.text, '女：飛');
  assert.equal(stripPrefixWords(words, '女：'), null);
});

test('只容許前綴旁的分隔空白被清洗，保留英文詞尾空白與完整字形', () => {
  for (const lead of ['女: ', '女：　', '女　：  ']) {
    const raw = [
      '[00:01.00]<1500>' + lead + '👩🏽‍🎤 <11,300>Hello, <340,650>world!<1030,412>',
      '[00:04.00]<1400>男：飛<0,500>行<580,820>',
      '[00:06.00]<1400>合：回家<35,745>',
      '[00:08.00]<1300>女：Hi,  <0,560>dear!<638,639>',
      '[00:10.00]<1300>男：Hi, <0,560>dear! <638,639>',
    ].join('\n');
    const lines = LyricsEngine.parseKrc(raw);
    assert.deepEqual(lines[0].words.map((w) => [w.text, w.start, w.duration]), [
      ['👩🏽‍🎤 ', 11, 300], ['Hello, ', 340, 650], ['world!', 1030, 412],
    ]);
    assert.deepEqual(lines.slice(-2).map((line) => line.words), [[], []]);
  }
});

test('舊快取只淘汰含空白格的 KRC，其他 v10 結果換成新鍵沿用', () => {
  const keep = ['v10-translations:a - b:0:true', { result: { type: 'krc', lyrics: "[00:01.00]<100>I'll <0,50>go<50,50>" } }];
  const drop = ['v10-translations:c - d:0:true', { result: { type: 'krc', lyrics: KUGOU } }];
  const lrc = ['v10-translations:e - f:0:true', { result: { type: 'lrc', lyrics: '[00:01.00] a b' } }];
  const neg = ['v10-translations:g - h:0:true', { result: null, negative: true }];
  const out = restoreCachedLyricsEntries({ cacheVersion: 'v10-translations', entries: [keep, drop, lrc, neg] });
  assert.deepEqual(out.map(([key]) => key), ['v11-krc-spaces:a - b:0:true', 'v11-krc-spaces:e - f:0:true', 'v11-krc-spaces:g - h:0:true']);
  assert.deepEqual(restoreCachedLyricsEntries({ cacheVersion: 'v9-old', entries: [keep] }), []);
  const current = [['v11-krc-spaces:x', {}]];
  assert.equal(restoreCachedLyricsEntries({ cacheVersion: 'v11-krc-spaces', entries: current }), current);
});

test('歌曲庫裡黏在一起的舊結果，重洗時補回空白、保留其他欄位', () => {
  const fresh = LyricsEngine.parseKrc(KUGOU);
  // 舊版存下來的樣子：每個詞沒有空白、整句黏在一起，帶著羅馬化之類的欄位
  const stored = fresh.map((line) => ({
    ...line,
    text: line.text.replace(/\s+/g, ''),
    phonetic: 'kept',
    words: line.words.map((w) => ({ ...w, text: w.text.trimEnd(), phonetic: 'p' })),
  }));
  const lines = planReclean(stored, KUGOU, 'krc', LyricsEngine.parseKrc.bind(LyricsEngine));
  assert.ok(lines, '應該要補');
  assert.equal(lines[0].text, "I'll wish to the times");
  assert.deepEqual(lines[0].words.map((w) => w.text), ["I'll ", 'wish ', 'to ', 'the ', 'times']);
  assert.equal(lines[0].phonetic, 'kept');
  assert.ok(lines[0].words.every((w) => w.phonetic === 'p'));

  // 詞的時間對不上（使用者可能手動改過）就整首不碰
  const edited = stored.map((line) => ({ ...line, words: line.words.map((w) => ({ ...w, start: w.start + 1 })) }));
  assert.equal(planReclean(edited, KUGOU, 'krc', LyricsEngine.parseKrc.bind(LyricsEngine)), null);
  // 已經是新結果就不用動
  assert.equal(planReclean(fresh, KUGOU, 'krc', LyricsEngine.parseKrc.bind(LyricsEngine)), null);
});

test('燈牌：只裝一個空白的字格保留寬度', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'display.css'), 'utf8');
  const rule = css.match(/\.lb-ch\s*\{[^}]*\}/);
  assert.ok(rule && /white-space:\s*pre\b/.test(rule[0]), '.lb-ch 要有 white-space: pre');
});

test('顯示端備援解析跟伺服器同一套', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'karaoke.js'), 'utf8');
  const body = src.slice(src.indexOf('function parseKrcLyrics'), src.indexOf('parsed.sort', src.indexOf('function parseKrcLyrics')));
  assert.match(body, /pendingSpace/);
});
