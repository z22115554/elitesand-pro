'use strict';
// TTML 對唱歌詞的聲部代號：ttml-parser 寫成「\x01a\x01」，舊版存檔時 \x01 被當控制字元洗掉，
// 重解析存檔的歌詞就把代號當成正文（「a好啊好啊」「both無言的結局」）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { LyricsEngine } = require('../server/services/lyrics-engine');
const { sanitizeTrack, sanitizeManualLyrics } = require('../server/utils/track-schema');

test('存檔保留歌詞裡的 \\x01，其他控制字元照樣洗掉', () => {
  const lyrics = '[00:01.00]<500>\x01a\x01好<0,500>\x02\x7f';
  assert.equal(sanitizeTrack({ id: 'x', title: 't', lyrics, lyricsType: 'krc' }).lyrics, '[00:01.00]<500>\x01a\x01好<0,500>');
  assert.equal(sanitizeManualLyrics({ lyrics, lyricsType: 'krc' }).lyrics, '[00:01.00]<500>\x01a\x01好<0,500>');
  assert.equal(sanitizeTrack({ id: 'x', title: 'a\x01b', lyricsType: 'krc' }).title, 'ab', '其他欄位不受影響');
});

test('舊存檔：\\x01 已被洗掉的聲部代號照樣剝成 line.singer', () => {
  const raw = ['[00:02.56]<2096>a好啊好啊<0,2096>', '[00:04.85]<2050>both有空整理<0,2050>', '[00:06.17]<2184>a那你<0,1000>現在<1000,1184>']
    .join('\n');
  const out = LyricsEngine.parseKrc(raw);
  assert.deepEqual(out.map((l) => [l.text, l.singer]), [['好啊好啊', 'a'], ['有空整理', 'both'], ['那你現在', 'a']]);
  assert.equal(out[2].words[0].text, '那你', '逐字也不能帶著代號');
});

test('一般英文歌詞開頭的 a／about／dance 不會被誤剝', () => {
  const raw = ['[00:01.00]<900>about<0,400> love<400,500>', '[00:02.00]<900>dance<0,900>', '[00:03.00]<900>a<0,100> song<100,800>',
    '[00:04.00]<900>both<0,300> of<300,300> us<600,300>'].join('\n');
  assert.deepEqual(LyricsEngine.parseKrc(raw).map((l) => [l.text, l.singer]),
    [['about love', undefined], ['dance', undefined], ['a song', undefined], ['both of us', undefined]]);
});

test('新存檔：有 \\x01 的走原本路徑', () => {
  const raw = ['[00:01.00]<900>\x01a\x01about<0,900>', '[00:02.00]<900>\x01b\x01dance<0,900>'].join('\n');
  assert.deepEqual(LyricsEngine.parseKrc(raw).map((l) => [l.text, l.singer]), [['about', 'a'], ['dance', 'b']]);
});

test('TTML 同文對唱和合唱回應各保留自己的聲部、時碼和逐字', () => {
  const { parseTTML } = require('../server/services/ttml-parser');
  const ttml = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">'
    + '<head><metadata><ttm:agent type="person" xml:id="v1"/><ttm:agent type="person" xml:id="v2"/>'
    + '<ttm:agent type="group" xml:id="v3"/></metadata></head><body><div>'
    + [[1, 4, '嘿'], [2, 4.72, '嘿'], [2, 7, '來'], [3, 7.65, '來']].map(([part, t, word]) =>
      '<p begin="' + t + '" end="' + (t + 0.55).toFixed(2) + '" ttm:agent="v' + part + '">'
      + '<span begin="' + t + '" end="' + (t + 0.25).toFixed(2) + '">' + word + '</span>'
      + '<span begin="' + (t + 0.25).toFixed(2) + '" end="' + (t + 0.55).toFixed(2) + '">！</span></p>').join('')
    + '</div></body></tt>';
  const lines = LyricsEngine.parseKrc(parseTTML(ttml));
  assert.deepEqual(lines.map(l => [l.time, l.singer, l.text]), [
    [4000, 'a', '嘿！'], [4720, 'b', '嘿！'], [7000, 'b', '來！'], [7650, 'both', '來！'],
  ]);
  for (const l of lines) {
    assert.equal(l.duration, 550);
    assert.deepEqual(l.words.map(w => [w.text, w.start, w.duration]), [[l.text[0], 0, 250], ['！', 250, 300]]);
  }
});

test('只有明示不同聲部的獨立同文對可以跳過原有的 1.2 秒去重', () => {
  const mark = code => '\x01' + code + '\x01';
  const line = (time, part, text = '好啊') => '[00:' + time + ']<300>' + part + text + '<0,300>';
  const times = (...rows) => LyricsEngine.parseKrc(rows.join('\n')).map(l => l.time);
  const a = mark('a'), b = mark('b');
  const pair = (x, y, t = '01.72', text) => times(line('01.00', x, text), line(t, y, text));
  assert.deepEqual(pair(a, b, '01.00'), [1000, 1000]);
  assert.deepEqual(pair(b, a, '02.199'), [1000, 2199]);
  assert.deepEqual(pair(mark('both'), mark('c')), [1000, 1720]);
  assert.deepEqual(pair(mark('d'), b), [1000, 1720]);
  assert.deepEqual(pair(a, a, '02.20'), [1000, 2200]);
  for (const [x, y] of [[a, a], ['', a], [a, ''], ['', ''], ['a', 'b']]) {
    assert.deepEqual(pair(x, y), [1000]);
  }
  assert.deepEqual(pair(a, b, '01.72', '男：好啊'), [1000]);
  assert.deepEqual(pair(a, b, '01.72', '男\u200b：好啊'), [1000]);
  assert.deepEqual(times(line('01.00', a), line('01.72', b), line('02.40', '')), [1000, 2400]);
});

test('TTML timed spaces and XML numeric space entities preserve word separation and singer timings', () => {
  const { parseTTML } = require('../server/services/ttml-parser');
  const ttml = separator => '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:space="preserve">'
    + '<head><metadata><ttm:agent type="person" xml:id="v1"><ttm:name type="full">Fixture</ttm:name></ttm:agent></metadata></head>'
    + '<body><div><p begin="1.0" end="2.0" ttm:agent="v1">'
    + '<span begin="1.0" end="1.4">Sky</span>' + separator + '<span begin="1.5" end="2.0">blue</span>'
    + '</p><p begin="3.0" end="4.0" ttm:agent="v2"><span begin="3.0" end="4.0">Sure</span></p></div></body></tt>';
  for (const sep of [' ', '&#32;', '&#x20;', '\u00a0',
    '<span begin="1.4" end="1.5"> </span>', '<span begin="1.4" end="1.5">&#32;</span>']) {
    const [line] = LyricsEngine.parseKrc(parseTTML(ttml(sep)));
    assert.equal(line.text, 'Sky blue', sep);
    assert.equal(line.singer, 'a', sep);
    assert.deepEqual(line.words.map(w => [w.text, w.start, w.duration]), [['Sky ', 0, 400], ['blue', 500, 500]], sep);
  }
  const [unspaced] = LyricsEngine.parseKrc(parseTTML(ttml('')));
  assert.equal(unspaced.text, 'Skyblue');
  const [background] = LyricsEngine.parseKrc(parseTTML(ttml('<span ttm:role="x-bg"><span begin="1.4" end="1.5"> echo </span></span>')));
  assert.equal(background.text, 'Skyblue');
});

test('裸 <p> 從明確的逐字時碼取回整句，混合原有段落保留聲部和同時碼', () => {
  const { parseTTML } = require('../server/services/ttml-parser');
  const doc = lines => '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body>'
    + '<div ttm:agent="v1">' + lines + '</div></body></tt>';
  const words = '<span begin="1.5s" end="2100ms">星</span><span begin="2.1s" end="00:00:03.500">海</span>';
  const bare = '<p>' + words + '<span ttm:role="x-bg">和聲</span></p>';
  const normal = '<p begin="1.5s" end="3.5s" ttm:agent="v2"><span begin="1.5s" end="3.5s">月光</span></p>';
  const parsed = LyricsEngine.parseKrc(parseTTML(doc(bare + normal)));
  assert.deepEqual(parsed.map(l => [l.time, l.duration, l.text, l.singer]),
    [[1500, 2000, '星海', 'a'], [1500, 2000, '月光', 'b']]);
  assert.deepEqual(parsed[0].words.map(w => [w.start, w.duration]), [[0, 600], [600, 1400]]);
  assert.equal(parseTTML(doc(bare)), parseTTML(doc('<p begin="1.5s" end="3.5s">' + words + '</p>')));
  assert.equal(parseTTML(doc(bare.replace('</span>', '</span><!--注--><metadata>歌手</metadata>'))), parseTTML(doc(bare)));
  assert.equal(parseTTML(doc(bare.replace(/(begin|end)="([^"]*)"/g, "$1='$2'"))), parseTTML(doc(bare)));
  const legacy = '<p itunes:key="L1"><span begin="1s" end="2s">Paper</span><!-- <p> --><span begin="2s" end="3s">boats</span></p>';
  const hidden = '<metadata>' + bare + '</metadata><!--' + bare + '-->';
  const duet = doc(legacy + hidden + '</div><div ttm:agent="v2">' + hidden + bare);
  assert.deepEqual(LyricsEngine.parseKrc(parseTTML(duet)).map(l => [l.text, l.singer, l.time]),
    [['Paper boats', 'a', 1000], ['星海', 'b', 1500]]);
  const annotated = '<p><!--註解-->' + words + '<span ttm:role="x-translation">譯文</span></p>';
  assert.equal(LyricsEngine.parseKrc(parseTTML(doc(annotated)))[0].translation, '譯文');
  assert.equal(parseTTML(doc('<p/> <p />' + bare)), parseTTML(doc(bare)));
  for (const omitted of ['<p></p><p>無時碼</p>', '<p><span ttm:role="x-bg">' + words + '</span></p>',
    '<p>前奏' + words + '</p>', '<p>' + words + '<span>旁白</span></p>', '<p>' + words + '後記</p>',
    '<p>' + words + '<span style="s">未標時間</span></p>', '<!--' + bare + '-->', '<metadata>' + bare + '</metadata>',
    '<p><span ttm:role=\'x-bg\' begin="1s" end="2s">和聲</span></p>',
    '<p><span begin="1s">未標結尾</span></p>', '<p><span data-begin="1s" end="2s">不是時碼</span></p>',
    '<p><span title=\'begin="1s" end="2s"\'>註解</span></p>', '<prefix>' + words + '</prefix>']) {
    assert.equal(parseTTML(doc(omitted)), null, omitted);
  }
});
test('裸行與既有段落在 KRC 成為同時碼時，不讓譯文跑到另一聲部', () => {
  const { parseTTML } = require('../server/services/ttml-parser');
  const doc = (rows, head = '', offset = 0) => '<tt lyricOffset="' + offset + '"><head>' + head + '</head><body>'
    + rows + '</body></tt>';
  const head = '<translations><translation xml:lang="zh-Hant"><text for="L2">月亮</text></translation></translations>';
  const old = '<div ttm:agent="v2"><p itunes:key="L2" begin="1s" end="2s">Moon</p></div>';
  const bare = '<div ttm:agent="v1"><p><span begin="1.0004s" end="2s">Star</span></p></div>';
  const translated = bare.replace('</p>', '<span ttm:role="x-translation">星星</span></p>');
  for (const [row, metadata] of [[bare, head], [translated, ''], [translated, head]]) {
    for (const pair of [row + old, old + row]) assert.equal(parseTTML(doc(pair, metadata)), parseTTML(doc(old, metadata)));
  }
  const next = translated.replace('1.0004s', '1.001s');
  assert.deepEqual(LyricsEngine.parseKrc(parseTTML(doc(old + next, head))).map(l => [l.time, l.text, l.translation]),
    [[1000, 'Moon', '月亮'], [1001, 'Star', '星星']]);
  assert.equal(parseTTML(doc(next + old, head, -2000)), parseTTML(doc(old, head, -2000)));
  assert.deepEqual(LyricsEngine.parseKrc(parseTTML(doc(old + bare))).map(l => l.text), ['Moon', 'Star']);
});
