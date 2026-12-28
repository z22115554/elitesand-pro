'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVtt, autoParseLyrics } = require('../server/services/lrc-parser.js');

test('basic 3-cue WebVTT file with hours parses times, durations and text', () => {
  const vtt = [
    'WEBVTT',
    '',
    '01:00:00.000 --> 01:00:02.500',
    'First line',
    '',
    '01:00:03.000 --> 01:00:05.000',
    'Second line',
    '',
    '01:00:05.500 --> 01:00:08.000',
    'Third line',
    '',
  ].join('\n');
  const { lines, offset } = parseVtt(vtt);
  assert.equal(offset, 0);
  assert.deepEqual(lines, [
    { time: 3600000, duration: 2500, text: 'First line', phonetic: '', words: [] },
    { time: 3603000, duration: 2000, text: 'Second line', phonetic: '', words: [] },
    { time: 3605500, duration: 2500, text: 'Third line', phonetic: '', words: [] },
  ]);
});

test('MM:SS.mmm timing without hours, identifier lines and cue settings are handled', () => {
  const vtt = [
    'WEBVTT',
    '',
    'cue-a',
    '00:01.000 --> 00:03.000 align:start position:10%',
    'Hello world',
    '',
    '2',
    '00:04.000 --> 00:06.000 line:90%',
    'Bye',
    '',
  ].join('\n');
  const { lines } = parseVtt(vtt);
  assert.deepEqual(lines.map(l => [l.time, l.duration, l.text]), [
    [1000, 2000, 'Hello world'],
    [4000, 2000, 'Bye'],
  ]);
});

test('NOTE, STYLE and REGION blocks are skipped', () => {
  const vtt = [
    'WEBVTT',
    '',
    'NOTE this is a comment --> with an arrow',
    'still a note',
    '',
    'STYLE',
    '::cue { color: yellow }',
    '',
    'REGION',
    'id:fred',
    '',
    '00:00:01.000 --> 00:00:02.000',
    'Real cue',
    '',
  ].join('\n');
  const { lines } = parseVtt(vtt);
  assert.deepEqual(lines.map(l => l.text), ['Real cue']);
});

test('voice and class tags are stripped and entities decoded', () => {
  const vtt = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:02.000',
    '<v Singer><c.yellow>Hello</c> &amp; <c>bye</c></v>',
    '',
    '00:00:03.000 --> 00:00:04.000',
    '<00:00:03.200>a &lt;b&gt; &nbsp;c &amp;lt;',
    '',
  ].join('\n');
  const { lines } = parseVtt(vtt);
  assert.deepEqual(lines.map(l => l.text), ['Hello & bye', 'a <b>  c &lt;']);
});

test('BOM before WEBVTT header is handled', () => {
  const vtt = '﻿WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nWith BOM\n';
  const { lines } = parseVtt(vtt);
  assert.deepEqual(lines.map(l => l.text), ['With BOM']);

  const auto = autoParseLyrics(vtt);
  assert.equal(auto.type, 'vtt');
  assert.deepEqual(auto.lines.map(l => l.text), ['With BOM']);
});

test('autoParseLyrics returns type vtt for WebVTT input', () => {
  const vtt = 'WEBVTT Kind: captions\n\n00:00:01.000 --> 00:00:02.000\nLine one\n\n00:00:02.500 --> 00:00:04.000\nLine two\n';
  const result = autoParseLyrics(vtt);
  assert.equal(result.type, 'vtt');
  assert.equal(result.offset, 0);
  assert.deepEqual(result.lines.map(l => l.text), ['Line one', 'Line two']);
});

test('an existing SRT sample still returns type srt', () => {
  const srt = [
    '1',
    '00:00:01,000 --> 00:00:02,500',
    'Sample first',
    '',
    '2',
    '00:00:03,000 --> 00:00:04,000',
    'Sample second',
    '',
  ].join('\n');
  const result = autoParseLyrics(srt);
  assert.equal(result.type, 'srt');
  assert.deepEqual(result.lines.map(l => l.text), ['Sample first', 'Sample second']);
});

test('VTT ruby: sing the base once, including multiple pairs and an optional final rt end tag', () => {
  const vtt = [
    'WEBVTT', '',
    'line-A', '00:01.250 --> 00:04.500 align:center',
    '<v Aya>今は<ruby>東<rt>とう</rt>京<rt>きょう</rt></ruby>で会える</v>', '',
    '00:04.500 --> 00:07.500',
    '<c.x><ruby.y><i>海</i><rt><c.a>うみ</c></rt></ruby> &amp; <ruby>空<rt>そら</ruby>へ</c>',
  ].join('\r\n');
  const parsed = autoParseLyrics(vtt);
  assert.equal(parsed.type, 'vtt');
  assert.deepEqual(parsed.lines.map(l => [l.time, l.duration, l.text, l.words]), [
    [1250, 3250, '今は東京で会える', []],
    [4500, 3000, '海 & 空へ', []],
  ]);
});

test('VTT ruby: preserve literal text, timestamps and ambiguous or broken annotations', () => {
  const text = cue => parseVtt('WEBVTT\n\n00:01.000 --> 00:03.000\n' + cue).lines[0].text;
  assert.equal(text('&lt;rt&gt;字&lt;/rt&gt; <ruby>花<rt>はな</ruby><00:02.000>が咲く'), '<rt>字</rt> 花が咲く');
  for (const cue of [
    '外の<rt>声</rt>', '<ruby>夢<rt>ゆめ</rt>のつづき', '<ruby><rt>残す</rt></ruby>',
    '<ruby>歌<rt>うた<rt>声</rt></ruby>', '<ruby>冬<rt>ふゆ</rt>空</ruby>',
    '<ruby>春<rt>はる<ruby>風<rt>かぜ</rt></ruby></rt></ruby>',
    '<ruby>秋<rt><i>あき</rt></i></ruby>', '<ruby>朝<rt meaning="x">あさ</rt></ruby>',
  ]) {
    assert.equal(text(cue), cue.replace(/<[^>]+>/g, ''), cue);
  }
});

function repeatedSubtitle(type, spans) {
  const timestamp = (ms) => '00:00:' + (ms / 1000).toFixed(3).padStart(6, '0').replace('.', type === 'srt' ? ',' : '.');
  const cues = spans.map(([start, end], i) =>
    (type === 'srt' ? (i + 1) + '\r\n' : '') + timestamp(start) + ' --> ' + timestamp(end) + '\n合成試唱'
  ).join('\n\n');
  return (type === 'vtt' ? 'WEBVTT\n\n' : '') + cues + '\n';
}

test('separate, valid repeated SRT and WebVTT cues keep their explicit start and end times', () => {
  const { LyricsEngine } = require('../server/services/lyrics-engine');
  for (const type of ['srt', 'vtt']) {
    const raw = repeatedSubtitle(type, [[1000, 1450], [1950, 2450], [2451, 2700]]);
    const parsed = autoParseLyrics(raw);
    assert.equal(parsed.type, type);
    const timings = lines => lines.map(({time, duration}) => [time, time + duration]);
    assert.deepEqual(timings(parsed.lines), [[1000, 1450], [1950, 2450], [2451, 2700]]);
    assert.deepEqual(timings(LyricsEngine.parseByType(raw, type)), timings(parsed.lines));
  }
});

test('same-start, overlapping, touching or nonpositive-duration repeats keep existing subtitle dedupe', () => {
  for (const type of ['srt', 'vtt']) {
    for (const spans of [
      [[1000, 1450], [1000, 1800]],
      [[1000, 1800], [1600, 2050]],
      [[1000, 1450], [1450, 2000]],
      [[1000, 950], [1550, 2050]],
      [[1000, 1450], [1550, 1550]],
      [[1000, 1450], [1550, 1500]],
    ]) {
      const times = autoParseLyrics(repeatedSubtitle(type, spans)).lines.map(line => line.time);
      assert.deepEqual(times, [1000], `${type} ${JSON.stringify(spans)}`);
    }
  }
});

test('timed subtitle dedupe opt-in does not change LRC or KRC', () => {
  const { LyricsEngine } = require('../server/services/lyrics-engine');
  const lrc = '[00:01.000]合成試唱\n[00:01.950]合成試唱';
  const krc = '[00:01.000]<450>合成試唱<0,450>\n[00:01.950]<500>合成試唱<0,500>';
  for (const [type, raw] of [['lrc', lrc], ['krc', krc]]) {
    assert.deepEqual(LyricsEngine.parseByType(raw, type).map(l => l.time), [1000]);
  }
});

test('leaving a gap in a mixed run cannot suppress a later SRT or WebVTT cue', () => {
  for (const type of ['srt', 'vtt']) {
    for (const tailStart of [2300, 2500]) {
      const spans = [[1000, 1400], [1900, 2500], [tailStart, 2700]];
      const timings = autoParseLyrics(repeatedSubtitle(type, spans)).lines.map(({time, duration}) =>
        [time, time + duration]);
      assert.deepEqual(timings, [spans[0], spans[2]]);
    }
  }
});
