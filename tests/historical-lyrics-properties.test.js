'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-lyric-history-'));
process.env.ELITESAND_DATA_DIR = path.join(temp, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(temp, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(temp, 'logs');
test.after(async () => {
  await require('../server/utils/logger').shutdown();
  fs.rmSync(temp, { recursive: true, force: true });
});

const timing = require('../public/js/lyric-word-timing');
const { LyricsEngine } = require('../server/services/lyrics-engine');
const { autoParseLyrics, parseLrc } = require('../server/services/lrc-parser');
const { parseTTML, cleanQuery } = require('../server/services/ttml-parser');
const { cleanLyrics } = require('../server/services/lyrics-cleaner');
const { annotateSingerParts } = require('../server/services/singer-parts');
const { recleanLibrary } = require('../server/services/lyrics-reclean');
const registerLyricsHandlers = require('../server/routes/handlers/lyrics');
const { lyricsOverlapRatio } = registerLyricsHandlers;
const libraryStore = require('../server/services/library-store');
const { sanitizeTrack } = require('../server/utils/track-schema');
const { krcTextToKrc } = require('../server/services/krc-decoder');
const variants = require('../server/services/lyric-query-variants');
const { japaneseToRomaji, addRomanization, addRomanizationSync, getSharedG2PProvider } = require('../server/services/romanizer');

function generated(seed, check, count = 40) {
  for (let i = 0; i < count; i++) {
    const initial = seed;
    const number = (min, max) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return min + Math.floor(seed / 4294967296 * (max - min + 1));
    };
    const pick = (choices) => choices[number(0, choices.length - 1)];
    try {
      check({ number, pick, i });
    } catch (error) {
      error.message += ' (case ' + i + ', seed ' + initial.toString(16) + ')';
      throw error;
    }
  }
}

function deferred() {
  let resolve;
  const promise = new Promise((complete) => { resolve = complete; });
  return { promise, resolve };
}

const pad = (value, width = 2) => String(value).padStart(width, '0');
const stamp = (ms, separator = '.', fractions = 3) =>
  pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60)
    + (fractions ? separator + pad(ms % 1000, 3).slice(0, fractions) : '');
const cue = (ms, sep = '.') => pad(Math.floor(ms / 3600000)) + ':' + stamp(ms % 3600000, sep);
const lrc = (ms, text, sep, fractions) => '[' + stamp(ms, sep, fractions) + ']' + text;

test('LRC timestamp spellings and karaoke text markers keep the same line starts and text', () => {
  generated(0xc03a9457, ({ number, pick }) => {
    const start = number(3, 240) * 1000;
    const later = start + number(1, 12) * 1000;
    const offset = number(-1800, 1800);
    const format = (ms, phrase) => lrc(ms, phrase, pick(['.', ':']), pick([0, 1, 2, 3]));
    const first = 'Words keep singing';
    const enhanced = '<' + stamp(start) + '>Words <' + stamp(start + 250) + '>keep singing';
    const raw = ['[offset:' + offset + ']', format(later, 'Next line'), format(start, enhanced)].join(pick(['\r\n', '\n']));
    assert.deepEqual(parseLrc(raw).lines.map(({ time, text }) => [time, text]), [[start, first], [later, 'Next line']]);
    assert.equal(parseLrc(raw).offset, offset);
  });
});

test('SRT and WebVTT stay timed after cue formatting and entity cleanup', () => {
  generated(0x187006d1, ({ number, pick, i }) => {
    const start = number(500, 8400000);
    const end = start + number(200, 4500);
    const prefix = 'Sing ' + i;
    const text = prefix + ' & stay';
    const eol = pick(['\r\n', '\n']);
    const srt = [
      ...(i % 2 ? [String(i + 1)] : []),
      cue(start, pick(['.', ','])) + ' --> ' + cue(end, pick(['.', ','])),
      pick(['{\\an8}', '{\\i1}', '']) + '<i>' + prefix + '</i>',
      '&amp; stay',
    ].join(eol);
    const vtt = ['WEBVTT', '', 'NOTE rehearsal', 'skip this', '', 'cue-' + i,
      cue(start) + ' --> ' + cue(end) + ' position:25%', '<v Singer>' + prefix + ' &amp; stay</v>'].join(eol);
    for (const [raw, type] of [[srt, 'srt'], [vtt, 'vtt']]) {
      assert.equal(autoParseLyrics(raw).type, type);
      assert.deepEqual(LyricsEngine.parseByType(raw, type).map(({ time, duration, text: sung }) => [time, duration, sung]),
        [[start, end - start, text]]);
    }
  });
});

test('plain-text section markers cannot consume lyric lines or leave synthetic time gaps', () => {
  generated(0xbdc5d32c, ({ number, pick, i }) => {
    const lines = ['Carry me ' + i, 'Wait by the river', 'Come home again', 'End with [Chorus] inside'];
    const markup = lines.flatMap((line) => [
      ...Array.from({ length: number(0, 3) }, () => pick(['[Verse 2]', '[Chorus: voices]', '[副歌]', '[Outro]'])),
      line,
    ]).join(pick(['\n', '\r\n']));
    const actual = autoParseLyrics(markup);
    assert.equal(actual.type, 'txt');
    assert.deepEqual(actual.lines.map(({ time, text }) => [time, text]), lines.map((text, index) => [index * 5000, text]));
  });
});

test('KRC timed separators preserve text and leave every sung word clock untouched', () => {
  generated(0x5a6ea48c, ({ number, pick }) => {
    const count = number(3, 8);
    const plain = ['Hold', 'me', 'when', 'day', 'turns', 'to', 'soft', 'light'].slice(0, count);
    const start = number(2, 90) * 1000;
    let cursor = 30;
    let encoded = ' <0,12>';
    const wordClocks = plain.map((word, index) => {
      const relative = cursor;
      const length = number(120, 390);
      const after = index < count - 1;
      const explicit = after && Boolean(number(0, 1));
      encoded += word + (explicit ? ' ' : '') + '<' + relative + ',' + length + '>';
      if (after) encoded += pick([' ', '  ', '\t']) + '<' + (relative + length) + ',' + number(0, 15) + '>';
      cursor += length + number(50, 180);
      return [word + (after ? ' ' : ''), relative, length];
    });
    const [actual] = LyricsEngine.parseKrc(lrc(start, '<' + (cursor + 200) + '>' + encoded + ' <' + cursor + ',4>'));
    assert.equal(actual.text, plain.join(' '));
    assert.deepEqual(actual.words.map(({ text, start: time, duration }) => [text, time, duration]), wordClocks);
  });
});

test('bilingual LRC keeps the sung text with duplicate lyrics and romanization on the same beat', () => {
  generated(0x163e682f, ({ number, pick, i }) => {
    const time = number(1, 20) * 1000;
    const originals = ['夜が来る', '明日も会おう', 'きみのこと'];
    const translations = ['夜幕來了', '明天再見', '我想著你'];
    const fixtures = originals.map((original, index) => {
      const start = time + index * 1500;
      const lines = [lrc(start, original)];
      if (number(0, 1)) lines.push(lrc(start, original + '！'));
      if (number(0, 1)) lines.push(lrc(start, 'romaji line ' + i));
      lines.push(lrc(start, translations[index]));
      return { lines, expected: [start, original, translations[index]] };
    });
    const raw = fixtures.flatMap(({ lines }) => lines).join(pick(['\r\n', '\n']));
    assert.deepEqual(LyricsEngine.parseLrc(raw).map(({ time: start, text, translation }) => [start, text, translation]),
      fixtures.map(({ expected }) => expected));
  });
});

test('provider translation timestamps accept another precision, skip placeholders, and choose the nearest eligible KRC clock', () => {
  generated(0xaf93c26c, ({ number, pick }) => {
    const times = Array.from({ length: 4 }, (_, i) => 3000 * (i + 1) + number(11, 45) * 10);
    const src = times.map((time, i) => lrc(time, '歌唱第' + i + '句', '.', 2)).join('\n');
    const options = ['甲句的翻譯', '//', '丙句的翻譯', '丁句的翻譯'];
    assert.deepEqual(LyricsEngine.parseLrc(LyricsEngine.mergeBilingualLrc(src, times.map((time, i) => lrc(time, options[i])).join('\r\n')))
      .map(({ translation }) => translation || ''), [options[0], '', options[2], options[3]]);
    const krc = times.map((time, i) => lrc(time, '<350>歌唱第' + i + '句<0,350>')).join('\n');
    const translated = times.flatMap((time, i) => [
      lrc(time + pick([-1, 1]) * number(301, 700), options[i]),
      ...(i === 1 ? [] : [lrc(time + number(701, 900), '超出容許的句子')]),
    ]).join('\r\n');
    const reparsed = LyricsEngine.parseKrc(LyricsEngine.appendTranslationLines(krc, translated));
    assert.deepEqual(reparsed.map(({ translation }) => translation || ''), [options[0], '', options[2], options[3]]);
  });
});

test('enhanced LRC speaker tokens are removed in word timing and plain fallback without touching inline words', () => {
  generated(0x42c20330, ({ number, pick }) => {
    const time = number(2, 70) * 1000;
    const voice = pick(['v1', 'v2', 'V24', 'v131']) + ': ';
    const startTag = '<' + stamp(time) + '>';
    const text = 'Hold v1: close';
    const fallback = lrc(time, voice + startTag + text);
    assert.equal(LyricsEngine.enhancedLrcToKrc(fallback), null);
    assert.equal(LyricsEngine.parseLrc(LyricsEngine.stripElrcVoiceTags(fallback))[0].text, text);
    const first = number(20, 50) * 10;
    const second = number(51, 90) * 10;
    const enhanced = lrc(time, voice + startTag + 'Hold ' + '<' + stamp(time + first) + '>close<' + stamp(time + second) + '>');
    const [line] = LyricsEngine.parseKrc(LyricsEngine.enhancedLrcToKrc(enhanced));
    assert.deepEqual(line.words.map(({ text: term, start, duration }) => [term, start, duration]),
      [['Hold ', 0, first], ['close', first, second - first]]);
  });
});

test('TTML speaker data and both translation encodings survive persisted track sanitation', () => {
  generated(0x8536f7c3, ({ number, pick, i }) => {
    const agents = ['v1', 'v2'];
    const firstAgent = pick(agents);
    const speaker = agents.find((agent) => agent !== firstAgent);
    const time = number(5, 50) * 1000;
    const duration = number(20, 75) * 10;
    const expected = '唱出今天的歌';
    const translation = 'Translation ' + i + ' & words';
    const encoded = translation.replace('&', '&amp;');
    const start = String(time / 1000);
    const end = String((time + duration) / 1000);
    const inline = i % 2 === 0;
    const head = '<head><metadata><ttm:agent xml:id="v1" type="person"/><ttm:agent xml:id="v2" type="person"/>'
      + (inline ? '' : '<iTunesMetadata><translations><translation type="subtitle" xml:lang="zh-Hant"><text for="L1">'
        + encoded + '</text></translation></translations></iTunesMetadata>') + '</metadata></head>';
    const raw = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"'
      + ' xmlns:itunes="http://music.apple.com/lyric-ttml-internal">' + head + '<body><div>'
      + '<p ttm:agent="' + firstAgent + '" begin="1.0" end="2.0"><span begin="1.0" end="2.0">先唱</span></p><p itunes:key="L1"'
      + ' ttm:agent="' + speaker + '" begin="' + start + '" end="' + end + '">'
      + '<span begin="' + start + '" end="' + end + '">' + expected + '</span>'
      + (inline ? '<span ttm:role="x-translation" xml:lang="zh-TW">' + encoded + '</span>' : '')
      + '</p></div></body></tt>';
    const lyrics = parseTTML(raw);
    const restored = sanitizeTrack({ id: 'history-ttml-' + i, title: 'Test song', lyrics, lyricsType: 'krc' });
    const [first, line] = LyricsEngine.parseKrc(restored.lyrics);
    assert.equal(first.singer, 'a');
    assert.deepEqual([line.time, line.duration, line.text, line.singer, line.translation],
      [time, duration, expected, 'b', translation]);
  });
});

test('recognized source placeholders stay absent while real text survives the same credit and leading notices', () => {
  generated(0xc78a34c9, ({ number, pick }) => {
    const start = number(2, 12) * 1000;
    const prefix = [lrc(start, '作詞：無'), lrc(start + 600, '作曲：某人'),
      lrc(start + 1200, pick(['此歌曲为没有填词的纯音乐，请您欣赏', '純音樂，請欣賞', '此歌曲為沒有填詞的純音樂']))];
    const eol = pick(['\n', '\r\n']);
    assert.equal(LyricsEngine.isNoLyricsPlaceholder(prefix.join(eol), 'lrc'), true);
    assert.equal(LyricsEngine.isNoLyricsPlaceholder(prefix.concat(lrc(start + 2000, '還要唱很多首歌')).join(eol), 'lrc'), false);
  });
});

test('search keeps native spelling, rejects advertised English aliases, and preserves feat-like artist names', () => {
  generated(0xd80141c8, ({ pick }) => {
    const native = pick(['夜に駆ける', '晴天？', '與浪之間', '밤편지']);
    const alias = pick(['Blue Moon', 'Nobody Knows', 'Wave After Wave']);
    const separator = pick([' - ', '／', ' ']);
    const title = native + separator + alias;
    const mixed = pick(['Love你', 'You和我', 'Baby不要走']);
    const gluedArtist = pick(['Official髭男dism', 'Blue音樂Band']);
    assert.deepEqual(variants.lyricQueryVariants(gluedArtist, mixed), [{ artist: gluedArtist, title: mixed }]);
    const artist = pick(['FTISLAND', 'Featherweight', 'Fit Ftwood', 'Feather River']);
    const candidates = variants.lyricQueryVariants(artist, title);
    assert.deepEqual(candidates[0], { artist, title });
    assert.ok(candidates.some((candidate) => candidate.title === native));
    assert.ok(candidates.every((candidate) => candidate.title !== alias && candidate.artist === artist));
    assert.ok(variants.titleMatches(title, native));
    assert.equal(variants.titleMatches(title, alias), false);
    assert.ok(variants.artistMatches(artist + ' feat. Another Artist', artist));
  });
});

test('Japanese phonetic rules keep the historical sokuon, apostrophe, and small-kana readings', () => {
  const known = [
    ['まって', 'matte'], ['いって', 'itte'], ['きって', 'kitte'],
    ['こんや', "kon'ya"], ['しんよう', "shin'you"], ['ぴゃ', 'pya'],
  ];
  generated(0x39d50929, ({ pick, number }) => {
    const sequence = Array.from({ length: number(2, 7) }, () => pick(known));
    const input = sequence.map(([kana]) => kana).join(' ');
    const result = sequence.map(([, romaji]) => romaji).join('');
    assert.equal(japaneseToRomaji(input).replace(/\s+/g, ''), result);
  });
});

test('whole-song romanization counts a strict kana majority and leaves Chinese lines without Japanese readings', async (t) => {
  t.mock.method(getSharedG2PProvider(), 'g2pBatch', async (texts) => texts.map(() => null));
  const cases = [];
  generated(0x720c7606, ({ number, pick, i }) => {
    cases.push({
      korean: [{ text: '안녕' }],
      kana: Array.from({ length: number(3, 5) }, () => ({ text: pick(['明日を', 'きみの声', '待ってる']) })),
      latin: Array.from({ length: number(1, 15) }, () => ({ text: 'English chorus' })),
      strictMajority: Boolean(i % 2),
    });
  }, 12);
  const target = { text: '晴天' };
  const chinese = addRomanizationSync([target])[0].phonetic;
  for (const { kana, latin, korean, strictMajority } of cases) {
    const han = Array.from({ length: kana.length - (strictMajority ? 3 : 1) }, () => target);
    const [line, hangul, japanese] = await addRomanization([target, ...korean, ...kana, ...han, ...latin]);
    assert.equal(line.phonetic === chinese, !strictMajority);
    if (!strictMajority) assert.ok(!line.xieyin);
    assert.ok(hangul.xieyin);
    assert.ok(japanese.xieyin);
  }
});

test('timeline edits keep intentional word gaps, and splitting and merging restore clock boundaries', () => {
  generated(0x24b73538, ({ number, pick }) => {
    const start = number(3, 80) * 1000;
    const middle = pick(['風和雨', '星與月', 'くもの', 'sun shine again']);
    const beforeLength = number(130, 340);
    const beforeGap = number(180, 530);
    const middleLength = number(190, 590);
    const middleGap = number(220, 530);
    const middleStart = beforeLength + beforeGap;
    const endStart = middleStart + middleLength + middleGap;
    const words = [{ text: '歌', start: 0, duration: beforeLength },
      { text: middle, start: middleStart, duration: middleLength }, { text: '唱', start: endStart, duration: 300 }];
    const line = { time: start, text: '歌' + middle + '唱', words };
    const draft = timing.makeDraft(line);
    const ctx = { line, nextLineTime: start + endStart + 1000 };
    const moved = timing.nudgeWord(draft, 2, number(20, 80));
    assert.ok(moved.clamped || moved.value !== start + endStart);
    const shape = ({ text, start: pos, duration }) => [text, pos, duration];
    assert.deepEqual(timing.commitDraft(line, moved.draft, ctx.nextLineTime).words.slice(0, 2).map(shape), words.slice(0, 2).map(shape));
    const split = timing.splitDraftUnit(draft, 1, ctx);
    assert.ok(split.ok && split.count > 1);
    const after = timing.commitDraft(line, split.draft, ctx.nextLineTime);
    assert.equal(after.words.slice(1, -1).map(({ text }) => text).join(''), middle);
    assert.equal(after.words[1].start, middleStart);
    const last = after.words.at(-2);
    assert.equal(last.start + last.duration, middleStart + middleLength);
    let merged = split.draft;
    for (let k = 1; k < split.count; k++) merged = timing.mergeDraftUnits(merged, 1).draft;
    assert.deepEqual(timing.commitDraft(line, merged, ctx.nextLineTime).words.map(shape), words.map(shape));
  });
});


test('non-song search candidates cannot win through ordering or duration alone', () => {
  generated(0xb53f071d, ({ number, pick, i }) => {
    const title = pick(['Lemon Sky', 'Window Light', 'Golden River']);
    const artist = pick(['Candles A', 'Snow Owl', 'Midsummer Choir']);
    const duration = number(185, 285);
    const original = { id: 'original', name: title, ar: [{ name: artist }], dt: (duration + 2) * 1000 };
    const results = [
      { id: 'different', name: 'Across the Ocean', ar: [{ name: artist }], dt: duration * 1000 },
      { id: 'cover', name: title, ar: [{ name: 'A different artist' }], dt: duration * 1000 },
      { id: 'dj', name: title + ' (DJ Mix)', ar: [{ name: artist }], dt: duration * 1000 },
    ];
    const apple = (songs) => ({
      results: { songs: { data: songs.map(({ id }) => ({ id })) } },
      resources: { songs: Object.fromEntries(songs.map((song) => [song.id, { attributes: {
        name: song.name, artistName: song.ar[0].name, durationInMillis: song.dt,
      } }])) },
    });
    const unrelated = results.slice(0, 2).map((song) => ({ ...song, dt: duration * 1000 - 29000 }));
    assert.equal(LyricsEngine.findBestMatch(unrelated, artist, title, duration), null);
    assert.equal(LyricsEngine.findAppleMusicMatch(apple(unrelated), artist, title, duration), null);
    const reordered = i % 2 ? [...results, original] : [original, ...results.reverse()];
    assert.equal(LyricsEngine.findBestMatch(reordered, artist, title, duration), original);
    assert.equal(LyricsEngine.findAppleMusicMatch(apple(reordered), artist, title, duration).id, 'original');
  });
});

test('query cleanup strips nested credits and keeps semantically meaningful title text', () => {
  generated(0xf714b031, ({ number, pick }) => {
    const native = pick(['Stay With Me', 'Defeat', 'Left Behind', 'f(x)', '(G)I-DLE']);
    let notes = 'Guest';
    for (let depth = number(1, 5); depth; depth--) {
      const [open, close] = pick([['(', ')'], ['（', '）'], ['[', ']'], ['【', '】']]);
      notes = open + 'feat. ' + notes + close;
    }
    assert.equal(cleanQuery(native + ' ' + notes), native);
    const [artist, expected] = pick([['[Alexandros]', 'Alexandros'], ['「夜に駆ける」', '夜に駆ける'], ['『ドラえもん』', 'ドラえもん']]);
    assert.equal(cleanQuery(artist), expected);
    assert.ok(!LyricsEngine.detectCover('Own Artist', pick(['Recover', 'Discovery', 'Cover Me', 'Undercover'])));
    assert.ok(LyricsEngine.detectCover('Own Artist', native + ' (Cover)'));
  });
});

test('credit cleanup preserves word-like lyric prefixes and ordinary dialogue', () => {
  generated(0x575371f7, ({ number, pick }) => {
    const start = number(14, 24) * 1000;
    const phrases = ['我說：今晚不想走', '你說：要看完那片海', 'Mixtape: we can play again', 'The sound of our cello'];
    const extras = ['大提琴', '口琴', '藝術指導', 'Mixed in Dolby Atmos by', 'Original Publishers', 'Digital Edited by'];
    const credits = extras.map((role, i) => ({ time: i * 100, text: role + pick(['：', ': ']) + 'Studio Test' }));
    const sung = phrases.map((phrase, i) => ({ time: start + i * 2500, duration: 1800, text: phrase }));
    const out = annotateSingerParts(cleanLyrics([...credits, ...sung]));
    assert.deepEqual(out.map(({ time, text, singer }) => [time, text, singer]),
      sung.map(({ time, text }) => [time, text, undefined]));
  });
});

test('traditional and simplified lyric copies match without crediting unrelated lines', () => {
  const source = ['風帶著我們的夢', '這條長路很遠', '聽見妳說過的話', '聲音總會告訴我'];
  const target = ['风带着我们的梦', '这条长路很远', '听见妳说过的话', '声音总会告诉我'];
  generated(0x8d4f9c2b, ({ number, pick }) => {
    const count = number(1, source.length);
    const old = source.slice(0, count).map((text, index) => index % 2 ? { text } : { text: 'Raw lyric', translation: text });
    const novel = number(1, 4);
    const next = target.slice(0, count).map((text) => ({ text: pick(['！', '  ', '，']) + text + '♪' }));
    next.unshift(...Array.from({ length: novel }, (_, i) => ({ text: '不相干的另外一首 ' + i })));
    assert.equal(lyricsOverlapRatio(old, next), count / (count + novel));
  });
});

test('startup reclean respects manual and live locks across generated song orders', async () => {
  const groups = [];
  generated(0xc4aa1460, ({ number, i }) => {
    groups.push(Array.from({ length: number(12, 20) }, (_, index) => {
      const kind = number(0, 5);
      const id = String(i) + '-' + index;
      const placeholder = kind !== 5;
      const entry = { id, title: id, lyricsType: 'lrc',
        lyrics: placeholder ? lrc(1000, '此歌曲为没有填词的纯音乐，请您欣赏') : lrc(1000, '有正文的一首歌'),
        parsedLyrics: placeholder ? [] : [{ time: 1000, text: '有正文的一首歌' }] };
      if (kind === 2) entry.manualLyrics = { lyrics: '自己的歌詞' };
      if (kind === 3) entry.lyricsEdited = true;
      return { entry, kind };
    }));
  }, 12);
  for (const fixtures of groups) {
    const live = new Map(fixtures.map(({ entry }) => [entry.id, structuredClone(entry)]));
    const locked = new Set(fixtures.filter(({ kind }) => kind === 4).map(({ entry }) => entry.id));
    const onCleared = [];
    const libraryStore = {
      getLibrary: () => fixtures.map(({ entry, kind }) => ({ id: entry.id, lyricsLocked: kind === 1 })),
      getEntry: (id) => live.get(id),
      isLyricsLocked: ({ id }) => locked.has(id),
      updateMeta: (id, patch) => live.set(id, { ...live.get(id), ...patch }),
    };
    const opts = { libraryStore, parse: LyricsEngine.parseByType.bind(LyricsEngine),
      isPlaceholder: LyricsEngine.isNoLyricsPlaceholder.bind(LyricsEngine),
      onCleared: (id) => onCleared.push(id) };
    const wanted = fixtures.filter(({ kind }) => kind === 0).map(({ entry }) => entry.id);
    assert.deepEqual(await recleanLibrary(opts), wanted);
    assert.deepEqual(onCleared, wanted);
    for (const { entry, kind } of fixtures) {
      assert.deepEqual(live.get(entry.id), kind === 0 ? { ...entry, lyrics: '', parsedLyrics: [] } : entry);
    }
    assert.deepEqual(await recleanLibrary(opts), []);
  }
});

test('generated traditional Chinese words retain their context-sensitive pronunciation and clocks', async () => {
  const contexts = [
    ['睡覺', ['shuì', 'jiào']], ['聽音樂', ['tīng', 'yīn', 'yuè']],
    ['長大', ['zhǎng', 'dà']], ['幹嘛', ['gàn', 'má']],
    ['慢慢地', ['màn', 'màn', 'de']], ['有空', ['yǒu', 'kòng']],
  ];
  const rows = [];
  generated(0x5e7779f6, ({ number, pick, i }) => {
    const [text, reading] = pick(contexts);
    const words = Array.from(text, (letter, index) => ({
      text: letter, start: index * 400, duration: number(100, 390),
    }));
    rows.push({ line: { text, words, time: 2000 * i }, reading });
  });
  const result = await addRomanization(rows.map(({ line }) => line));
  for (let i = 0; i < rows.length; i++) {
    const { line, reading } = rows[i];
    assert.deepEqual(result[i].words.map(({ phonetic }) => phonetic), reading);
    assert.deepEqual(result[i].words.map(({ text, start, duration }) => ({ text, start, duration })), line.words);
  }
});


test('same-time duet markers retain sung lines; simultaneous paired lyrics stay combined', () => {
  generated(0xd144658b, ({ number, pick }) => {
    const start = number(4, 24) * 1000;
    const [first, second] = pick([['男', '女'], ['女', '男']]);
    const labels = { 男: 'a', 女: 'b' };
    const raw = [
      lrc(start, first + '：'),
      lrc(start, '同一首歌'),
      lrc(start + 2000, second + '：'),
      lrc(start + 2000, '你也聽見'),
      lrc(start + 4000, first + '：晚風輕吹'),
      lrc(start + 4000, second + '：月色隨行'),
      lrc(start + 6000, '合：再次相見'),
    ].join('\n');
    const lines = LyricsEngine.parseLrc(raw);
    assert.deepEqual(lines.slice(0, 2).map(({ time, text, singer }) => [time, text, singer]), [
      [start, '同一首歌', labels[first]],
      [start + 2000, '你也聽見', labels[second]],
    ]);
    assert.equal(lines.filter(({ time }) => time === start + 4000).length, 1);
    assert.equal(lines[2].text, '晚風輕吹');
    assert.ok(lines[2].translation.includes('月色隨行'));
  });
});

function socketLyricsFixture(song, effectiveOffset) {
  const events = new Map();
  const updates = [];
  const active = { ...song };
  const playState = { playlist: [song], currentTrack: active, currentOffset: effectiveOffset };
  const trackOffsets = new Map([[song.id, effectiveOffset]]);
  const manualLyricsCache = new Map();
  registerLyricsHandlers({ emit(event, payload) { updates.push([event, payload]); }, to() { return { emit() {} }; } },
    { on(event, handler) { events.set(event, handler); }, emit() {}, id: 'history' },
    { playState, trackOffsets, manualLyricsCache, lyricOffsetSyncTimers: new Map(),
      persistState() {}, broadcastState() {}, trackSyncConfirmed: new Set(), autoSyncUndo: new Map() });
  return { events, updates, active, playState, trackOffsets, manualLyricsCache };
}

test('manual lyric replacement clears a stale file offset but preserves an independent user adjustment', (t) => {
  const writes = [];
  t.mock.method(libraryStore, 'updateMeta', (_id, patch) => writes.push(patch));
  generated(0xc357cd25, ({ number, pick, i }) => {
    const fileOffset = number(30, 900) * pick([-1, 1]);
    const manual = i % 2 === 0;
    const effective = fileOffset + (manual ? number(1, 135) : 0);
    const song = { id: 'offset-' + i, title: 'History test', lrcOffset: fileOffset, lyricsSource: 'manual' };
    const f = socketLyricsFixture(song, effective);
    const swap = f.events.get('lyrics:manual');
    const data = { trackId: song.id, lyrics: lrc(1000, 'sing again'), lyricsType: 'lrc', source: 'manual' };
    swap({ ...data, keepOffset: true, edited: true });
    assert.equal(f.playState.currentOffset, effective);
    assert.equal(song.lrcOffset, fileOffset);
    swap(data);
    assert.equal(f.playState.currentOffset, manual ? effective : 0);
    assert.equal(f.trackOffsets.get(song.id), manual ? effective : 0);
    assert.equal(song.lrcOffset, undefined);
    assert.equal(f.active.lrcOffset, undefined);
    assert.equal(writes.at(-1).lrcOffset, 0);
    f.events.get('offset:reset')(song.id);
    assert.equal(f.playState.currentOffset, 0);
    assert.equal(f.updates.filter(([name]) => name === 'offset:update').at(-1)[1].offset, 0);
  }, 12);
});

test('word-level upgrades remove legacy file offsets across active, queued, and library data', async (t) => {
  const cases = [];
  generated(0xb1c0036e, ({ number, pick, i }) => {
    const fileOffset = number(30, 900) * pick([-1, 1]);
    cases.push({ fileOffset, adjusted: i % 2 === 0, id: 'word-' + i });
  }, 12);
  const lives = new Map();
  const newLyrics = '[00:01.000]<360>sing<0,360>';
  t.mock.method(libraryStore, 'getEntry', (id) => lives.get(id));
  t.mock.method(libraryStore, 'updateMeta', (id, patch) => Object.assign(lives.get(id), patch));
  t.mock.method(LyricsEngine, 'search', async () => ({ lyrics: newLyrics, type: 'krc', source: 'qqmusic' }));
  for (const { fileOffset, adjusted, id } of cases) {
    const metadata = { id, title: 'History test', lyricsType: 'lrc', lyrics: lrc(1000, 'sing'),
      lrcOffset: fileOffset, parsedLyrics: [{ time: 1000, text: 'sing' }] };
    lives.set(id, { ...metadata });
    const effectiveOffset = adjusted ? fileOffset + 13 : fileOffset;
    const f = socketLyricsFixture(metadata, effectiveOffset);
    const outcome = await new Promise((resolve) => f.events.get('library:upgrade-word-lyrics')({ id }, resolve));
    assert.equal(outcome.status, 'upgraded');
    assert.equal(lives.get(id).lrcOffset, 0);
    assert.equal(metadata.lrcOffset, undefined);
    assert.equal(f.active.lrcOffset, undefined);
    assert.equal(f.playState.currentOffset, adjusted ? effectiveOffset : 0);
    assert.equal(f.active.lyrics, newLyrics);
  }
});

test('progressive source candidates arrive in completion order and finish in priority order', async (t) => {
  const plan = [];
  generated(0x3be12ac8, ({ i, number }) => {
    const order = ['betterlyrics', 'kugou', 'qqmusic'];
    for (let at = order.length - 1; at > 0; at--) {
      const index = number(0, at);
      [order[at], order[index]] = [order[index], order[at]];
    }
    plan.push({ i, order });
  }, 12);
  t.mock.method(LyricsEngine, 'searchPaxsenix', async () => null);
  t.mock.method(LyricsEngine, 'searchLrclib', async () => null);
  t.mock.method(LyricsEngine, 'searchNetease', async () => null);
  t.mock.method(LyricsEngine, 'lookupLrcRed', async () => null);
  const methods = { betterlyrics: 'searchBetterLyrics', kugou: 'searchKugou', qqmusic: 'searchQQMusic' };
  const gates = new Map();
  for (const [name, method] of Object.entries(methods)) t.mock.method(LyricsEngine, method, () => gates.get(name).promise);
  for (const { i, order } of plan) {
    for (const name of Object.keys(methods)) {
      let resolve;
      const promise = new Promise((result) => { resolve = result; });
      gates.set(name, { promise, resolve });
    }
    const updates = [];
    const completion = LyricsEngine.searchAllSources('Artist', 'History song ' + i, 180,
      { onUpdate: (update) => updates.push(update) });
    for (const name of order) {
      gates.get(name).resolve({ lyrics: lrc(1000, name + ' candidate'), type: 'lrc', source: name });
      await new Promise(setImmediate);
      assert.ok(updates.some(({ source, candidates }) => source === name && candidates.length === 1));
    }
    assert.deepEqual(updates.filter(({ candidates }) => candidates.length).map(({ source }) => source), order);
    assert.deepEqual((await completion).map(({ source }) => source), Object.keys(methods));
  }
});


test('Kugou translation metadata maps by timed line, including gaps and romanization distractors', () => {
  generated(0xe855cfd7, ({ number, pick, i }) => {
    const count = number(3, 10);
    const translations = Array.from({ length: count }, (_, index) => {
      if (number(0, 3) === 0) return ['//'];
      return ['翻譯 ', String(i), '：', String(index)];
    });
    const metadata = Buffer.from(JSON.stringify({ version: 1, content: [
      { language: 0, type: 0, lyricContent: Array(count).fill(['romaji']) },
      { language: 0, type: 1, lyricContent: translations },
    ] })).toString('base64');
    const start = number(2, 8) * 1000;
    const lyrics = Array.from({ length: count }, (_, index) =>
      '[' + (start + 3000 * index) + ',600]<0,290,0>唱<290,310,0>出 ' + index);
    const raw = ['[ti:test]', '[language:' + metadata + ']', ...lyrics].join(pick(['\n', '\r\n']));
    assert.deepEqual(LyricsEngine.parseKrc(krcTextToKrc(raw)).map(({ translation }) => translation || ''),
      translations.map((parts) => parts[0] === '//' ? '' : parts.join('')));
  });
});

test('timeline row identities survive edited, blank, deleted and restored rows in mixed operation sequences', () => {
  generated(0x6b02df0b, ({ number, pick }) => {
    const model = new Map();
    const original = Array.from({ length: number(4, 10) }, (_, id) => ({
      time: 4400 + id * 3100, text: 'Old ' + id, duration: 1500,
    }));
    let rows = timing.createRows(original);
    original.forEach((line, id) => model.set(id, { text: line.text, time: line.time, live: true }));
    let nextId = original.length;
    for (let step = 0; step <= 24; step++) {
      const id = pick(rows.map((row) => row.id));
      if (step % 3 === 0) {
        const where = pick(['above', 'below']);
        const position = rows.findIndex((row) => row.id === id) + (where === 'below' ? 1 : 0);
        const prev = rows.slice(0, position).reverse().find((row) => model.get(row.id)?.live)?.line;
        const next = rows.slice(position).find((row) => model.get(row.id)?.live)?.line;
        const expectedTime = prev && next ? Math.round((prev.time + next.time) / 2)
          : next ? Math.max(0, next.time - 2000) : prev ? prev.time + (prev.duration || 3000) : 0;
        const inserted = timing.insertRow(rows, id, where, nextId);
        rows = inserted.rows;
        assert.equal(inserted.row.line.time, expectedTime);
        if (number(0, 2) === 0) {
          rows = timing.deleteRow(rows, nextId);
          assert.ok(!rows.some((row) => row.id === nextId));
        } else {
          const text = 'New ' + nextId;
          inserted.row.line = timing.applyTextEdit(inserted.row.line, text).line;
          model.set(nextId, { text, time: expectedTime, live: true });
        }
        nextId++;
      } else if (step % 3 === 1) {
        rows = timing.deleteRow(rows, id);
        model.get(id).live = false;
      } else {
        rows = timing.restoreRow(rows, id);
        model.get(id).live = true;
      }
      const sorted = rows.map((row) => model.get(row.id)).filter((row) => row.live)
        .sort((a, b) => a.time - b.time).map(({ time, text }) => [time, text]);
      const applied = timing.rowsForApply(rows);
      if (!sorted.length) assert.equal(applied.reason, 'all-deleted');
      else assert.deepEqual(applied.lines.map(({ time, text }) => [time, text]), sorted);
    }
    assert.ok(timing.rowsNeedRawRebuild(rows));
  });
});

test('lyrics waterfall keeps source priority when Apple responds early and prefers timed lyrics over plain text', async (t) => {
  const plans = [];
  generated(0xf29b9b5f, ({ i }) => {
    const primary = ['krc', 'txt', 'miss'][i % 3];
    const backup = ['lrc', 'txt', 'miss'][Math.floor(i / 3) % 3];
    plans.push({ i, primary, backup, later: i % 2 ? 'lrc' : 'miss' });
  }, 18);
  let primaryGate;
  let secondaryGate;
  let calls;
  let fallback;
  const result = (type, source) => type === 'miss' ? null : ({
    source, type, lyrics: type === 'krc' ? lrc(1000, '<600>Keep going<0,600>')
      : type === 'lrc' ? lrc(1000, 'Keep going') : 'Keep going\nStay here',
  });
  t.mock.method(LyricsEngine, 'searchBetterLyrics', () => { calls.push('betterlyrics'); return primaryGate.promise; });
  t.mock.method(LyricsEngine, 'searchPaxsenix', () => { calls.push('paxsenix'); return secondaryGate.promise; });
  t.mock.method(LyricsEngine, 'searchKugou', async () => { calls.push('kugou'); return null; });
  t.mock.method(LyricsEngine, 'searchQQMusic', async () => null);
  t.mock.method(LyricsEngine, 'searchNetease', async () => null);
  t.mock.method(LyricsEngine, 'searchLrclib', async () => result(fallback, 'lrclib'));
  t.mock.method(LyricsEngine, 'lookupLrcRed', async () => null);
  for (const { i, primary, backup, later } of plans) {
    calls = [];
    fallback = later;
    primaryGate = deferred();
    secondaryGate = deferred();
    const search = LyricsEngine.search('Unknown Artist', 'Historical waterfall song ' + i, 0, false);
    await new Promise(setImmediate);
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix']);
    secondaryGate.resolve(result(backup, 'paxsenix'));
    await new Promise(setImmediate);
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix'], 'Apple cannot jump the pending higher-priority source');
    primaryGate.resolve(result(primary, 'betterlyrics'));
    const real = await search;
    const expected = primary === 'krc' ? 'betterlyrics' : backup === 'lrc' ? 'paxsenix' : later === 'lrc' ? 'lrclib'
      : primary === 'txt' ? 'betterlyrics' : backup === 'txt' ? 'paxsenix' : undefined;
    assert.equal(real?.source, expected);
    if (real) assert.ok(real.parsedLyrics.length > 0);
  }
});

test('many late romanizations leave only the latest live source and its manual reading', async (t) => {
  const schedules = [];
  generated(0x168264f1, ({ number, pick, i }) => {
    const order = Array.from({ length: number(3, 5) }, (_, index) => index);
    for (let at = order.length - 1; at > 0; at--) {
      const index = number(0, at);
      [order[at], order[index]] = [order[index], order[at]];
    }
    schedules.push({ i, order, edited: pick([0, 1]), manual: pick(['手改', '重填', '']) });
  }, 10);
  const queued = new Map();
  const running = [];
  t.mock.method(getSharedG2PProvider(), 'g2pBatch', (texts) => {
    const gate = deferred();
    running.push(() => gate.resolve(texts.map(() => null)));
    queued.get(texts[0]).resolve(running.at(-1));
    return gate.promise;
  });
  t.after(() => running.forEach((resolve) => resolve()));
  const saved = new Map();
  t.mock.method(libraryStore, 'updateMeta', (id, patch) => saved.set(id, { ...saved.get(id), ...patch }));
  t.mock.method(libraryStore, 'getEntry', (id) => saved.get(id));
  for (const { i, order, edited, manual } of schedules) {
    const song = { id: 'live-race-' + i, title: 'Historical live race', lyricsSource: 'manual' };
    const f = socketLyricsFixture(song, 0);
    const runs = new Map();
    const newest = order.length - 1;
    for (let index = 0; index <= newest; index++) {
      const labels = ['きみ ' + i + ' ' + index, 'うた ' + i + ' ' + index];
      const started = deferred();
      queued.set(labels[0], started);
      const rows = labels.map((text, line) => ({ time: 1000 + line * 1700, text, words: [{ text, start: 0, duration: 401 }] }));
      const lyrics = rows.map(({ time, text }) => lrc(time, text)).join('\n');
      f.events.get('lyrics:manual')({ trackId: song.id, lyrics, lyricsType: 'lrc', source: 'manual', parsedLyrics: rows });
      runs.set(index, { finish: await started.promise, rows, lyrics });
    }
    const expected = runs.get(newest);
    f.events.get('xieyin:override')({ trackId: song.id, lineTime: expected.rows[edited].time, xieyin: manual });
    for (const index of order) {
      runs.get(index).finish();
      await new Promise(setImmediate);
      assert.equal(saved.get(song.id).lyrics, expected.lyrics);
      assert.deepEqual(f.active.parsedLyrics.map(({ text }) => text), expected.rows.map(({ text }) => text));
      assert.equal(f.manualLyricsCache.get(song.id).parsedLyrics[edited].xieyin, manual);
      assert.equal(saved.get(song.id).parsedLyrics[edited].xieyin, manual);
    }
    const emitted = f.updates.filter(([name]) => name === 'lyrics:romanized');
    assert.equal(emitted.length, 1);
    assert.deepEqual(emitted[0][1].parsedLyrics.map(({ text }) => text), expected.rows.map(({ text }) => text));
    assert.equal(emitted[0][1].parsedLyrics[edited].xieyin, manual);

    const fileOffset = i % 2 ? -120 + i : 180 + i;
    song.lrcOffset = fileOffset;
    f.active.lrcOffset = fileOffset;
    f.playState.currentOffset = fileOffset;
    f.trackOffsets.set(song.id, fileOffset);
    const advanced = f.active.parsedLyrics.map((line) => ({ ...line, time: line.time + 180 }));
    const built = timing.buildRawLyrics(advanced, { originalRaw: '[offset:' + fileOffset + ']\n' + expected.lyrics, originalType: 'lrc' });
    const rerun = deferred();
    queued.set(advanced[0].text, rerun);
    f.events.get('lyrics:manual')({
      trackId: song.id, lyrics: built.lyrics, lyricsType: built.lyricsType, parsedLyrics: advanced,
      source: 'manual', keepOffset: true, edited: true,
    });
    const finishEdit = await rerun.promise;
    finishEdit();
    await new Promise(setImmediate);
    assert.equal(f.trackOffsets.get(song.id), fileOffset);
    assert.equal(f.playState.currentOffset, fileOffset);
    assert.equal(saved.get(song.id).lyricsEdited, true);
    assert.equal(f.manualLyricsCache.get(song.id).edited, true);
    assert.equal(saved.get(song.id).parsedLyrics[edited].time, advanced[edited].time);
    assert.equal(saved.get(song.id).parsedLyrics[edited].xieyin, manual);
    assert.equal(saved.get(song.id).parsedLyrics[edited].xieyinManual, true);
  }
});

test('multilingual text replacements preserve unaffected word clocks and proportionally distribute expanded units', () => {
  generated(0x5c032dae, ({ number, pick }) => {
    const [before, after, units] = pick([
      ['青', '白雲', ['白', '雲']],
      ['空', '다시', ['다', '시']],
      ['日', 'きゃっと', ['きゃっ', 'と']],
      ['now', 'nowww', ['nowww']],
      ["let's", "let's-go", ["let's-go"]],
      ['rock-', 'rock-n-roll', ['rock-n-roll']],
      ["'tis", "well-'tis", ["well-'tis"]],
      ['go', 'go‐now', ['go‐now']],
    ]);
    const first = number(250, 500);
    const duration = number(301, 999);
    const last = number(250, 500);
    const text = '一起' + before + '唱歌';
    const lines = [
      { text: '一起', start: 0, duration: first, phonetic: 'yì qǐ' },
      { text: before, start: first, duration, phonetic: 'old', xieyin: '舊', xieyinManual: true },
      { text: '唱歌', start: first + duration, duration: last, phonetic: 'chàng gē', xieyin: '哥', xieyinManual: true },
    ];
    const line = { time: 1000, text, words: lines, singer: 'a', translation: 'Keep singing' };
    const out = timing.applyTextEdit(line, '一起' + after + '唱歌');
    assert.equal(out.ok, true);
    assert.equal(out.line.text, '一起' + after + '唱歌');
    assert.equal(out.line.translation, line.translation);
    assert.equal(out.line.singer, line.singer);
    assert.deepEqual(out.line.words[0], lines[0]);
    assert.deepEqual(out.line.words.at(-1), lines.at(-1));
    const boundaries = Array.from({ length: units.length + 1 }, (_, i) => first + Math.round(i * duration / units.length));
    assert.deepEqual(out.line.words.slice(1, -1).map((word) => [word.text, word.start, word.duration, word.phonetic]),
      units.map((word, i) => [word, boundaries[i], boundaries[i + 1] - boundaries[i], '']));
    assert.equal(line.words[1].xieyin, '舊');
    assert.deepEqual(timing.validateLine(out.line), []);
  });
});

test('even word timing respects a bounded interval and leaves the prior draft untouched', () => {
  generated(0xe3ad5fc4, ({ number, i }) => {
    const units = Array.from({ length: number(2, 10) }, () => '唱');
    const start = number(1000, 8000);
    const span = i % 2 ? number(units.length * 100, units.length * 1500) : number(units.length * 5100, units.length * 10000);
    const line = { time: start, text: units.join('') };
    const original = timing.makeDraft(line);
    const draft = timing.distributeEvenly(original, start, start + span);
    const total = Math.min(span, units.length * 5000);
    assert.equal(draft.end, start + total);
    const out = timing.commitDraft(line, draft, draft.end + 100);
    assert.deepEqual(out.words.map((word, i) => [word.text, word.start, word.start + word.duration]),
      units.map((unit, i) => [unit, Math.round(i * total / units.length), Math.round((i + 1) * total / units.length)]));
    assert.deepEqual(timing.validateLine(out), []);
    assert.ok(original.units.every((unit) => unit.start === null));
  });
});

test('reclean of saved picker entries keeps newer user selections and skips the completed version on restart', async (t) => {
  const stateStore = require('../server/services/state-store');
  const { RECLEAN_VERSION } = require('../server/services/lyrics-reclean');
  const initSocket = require('../server/routes/socket-handler');
  const markerFile = path.join(temp, 'reclean-history.json');
  const cases = [];
  generated(0x1bc58813, ({ number, pick, i }) => {
    const id = 'picker-audit-' + i;
    const start = 1000 + number(1, 100);
    const text = pick(['海浪吹向山丘', '窗外有風', '紙船看見遠方']);
    const raw = lrc(start, '作曲：測試名字') + '\n' + [0, 1, 2, 3].map((j) => lrc(start + (j + 1) * 800, text + j)).join('\n');
    const parsedLyrics = [{ time: start, text: '作曲：測試名字' }, ...[0, 1, 2, 3].map((j) => ({
      time: start + (j + 1) * 800, text: text + j, phonetic: 'original-' + j,
    }))];
    cases.push({ id, raw, parsedLyrics, edited: i % 5 === 0, newText: 'Latest lyric ' + i });
  }, 26);
  const playlist = cases.map(({ id, raw, parsedLyrics }) => ({ id, title: id, lyrics: raw, lyricsType: 'lrc', parsedLyrics }));
  const saved = {
    playlist,
    manualLyrics: Object.fromEntries(cases.map(({ id, raw, parsedLyrics, edited }) =>
      [id, { lyrics: raw, parsedLyrics, lyricsType: 'lrc', source: 'qqmusic', edited }])),
  };
  t.mock.method(stateStore, 'loadState', () => saved);
  t.mock.method(stateStore, 'scheduleSave', () => {});
  t.mock.method(libraryStore, 'getLibrary', () => []);
  t.mock.method(libraryStore, 'getEntry', () => undefined);
  t.mock.method(libraryStore, 'updateMeta', () => {});
  const listeners = new Map();
  const handlers = new Map();
  const io = { on(name, fn) { listeners.set(name, fn); }, use() {}, emit() {}, to() { return io; } };
  const audioRestore = require('../server/services/audio-restore');
  t.mock.method(audioRestore, 'startPresenceWatch', () => {});
  const api = initSocket(io);
  listeners.get('connection')({ handshake: { address: '127.0.0.1', auth: {} }, id: 'history-picker', clientType: 'controller',
    on(name, fn) { handlers.set(name, fn); }, emit() {}, use() {}, join() {} });
  const changedDuringYield = cases.filter((row, i) => i >= 9 && i % 3 === 0);
  let parseCalls = 0;
  const opts = {
    libraryStore, markerFile,
    parse(raw, type) { parseCalls++; return LyricsEngine.parseByType(raw, type); },
    manual: { list: () => api.listManualLyrics(), replace: (...args) => api.replaceManualParsedLyrics(...args) },
    onUpdated: (...args) => api.replaceTrackParsedLyrics(...args),
  };
  setImmediate(() => {
    for (const { id, newText } of changedDuringYield) {
      handlers.get('lyrics:manual')({
        trackId: id, lyricsType: 'lrc', lyrics: lrc(5000, newText), source: 'lrclib', edited: true,
      });
    }
  });
  const changed = await recleanLibrary(opts);
  const cleanable = cases.filter((row) => !row.edited && !changedDuringYield.includes(row));
  assert.deepEqual(changed, cleanable.map(({ id }) => id));
  const byId = new Map(api.listManualLyrics().map((entry) => [entry.id, entry]));
  for (const { id, parsedLyrics, newText } of cases) {
    if (changedDuringYield.some((row) => row.id === id)) {
      assert.equal(byId.get(id).lyrics, lrc(5000, newText));
      assert.deepEqual(byId.get(id).parsedLyrics.map((line) => line.text), [newText]);
    } else if (changed.includes(id)) {
      assert.deepEqual(byId.get(id).parsedLyrics, parsedLyrics.slice(1));
    } else {
      assert.deepEqual(byId.get(id).parsedLyrics, parsedLyrics);
    }
  }
  const marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
  assert.equal(marker.version, RECLEAN_VERSION);
  assert.equal(marker.changed, cleanable.length);
  const checkpoint = parseCalls;
  assert.deepEqual(await recleanLibrary(opts), []);
  assert.equal(parseCalls, checkpoint);
});

test('Japanese readings preserve compounds, sentence particles and cross-word gemination across generated placements', async (t) => {
  const { japaneseReadingAnalysis } = require('../server/services/romanizer');
  const { romajiToXieyin } = require('../server/services/xieyin');
  t.mock.method(getSharedG2PProvider(), 'g2pBatch', async () => []);
  const combinations = [];
  generated(0x738d201a, ({ number, pick, i }) => {
    const [text, reading] = pick([
      ['君へ届け', /kimie todoke/], ['ぼくは行く', /bokuwa iku/],
      ['こんにちは', /konnichiwa/], ['それでは', /soredewa/], ['こんばんは', /konbanwa/],
      ['ひゅるひゅるりーらら', /hyuru hyuru|hyuruhyuru/],
      ['二人の未来', /futarino mirai/], ['一人で歌う', /hitoride utau/],
      ['十二人が来た', /juu ni ninga kita/], ['二十歳になった', /hatachini natta/],
      ['はなびが見える', /hanabiga mieru/], ['ありがとう', /arigatou/],
    ]);
    const prefix = pick(['', 'ああ、', 'ねえ、']);
    const suffix = pick(['', '。', '、またね']);
    const [stem, tail, expectedPhonetic] = pick([
      ['待っ', 'て', ['mat', 'te']], ['行っ', 'て', ['it', 'te']], ['降っ', 'て', ['fut', 'te']],
      ['言っ', 'た', ['it', 'ta']], ['ホッ', 'と', ['hot', 'to']],
    ]);
    const first = number(100, 750);
    const second = number(150, 950);
    combinations.push({ text: prefix + text + suffix, reading, expectedPhonetic,
      timed: { time: 4000 + i * 1000, text: stem + tail, words: [
        { text: stem, start: 0, duration: first }, { text: tail, start: first, duration: second },
      ] } });
  });
  const readings = await Promise.all(combinations.map(({ text }) => japaneseReadingAnalysis(text)));
  const timed = await addRomanization(combinations.map((item) => item.timed));
  for (const [i, item] of combinations.entries()) {
    assert.match(readings[i].phonetic, item.reading, item.text);
    assert.deepEqual(timed[i].words.map((word) => word.phonetic), item.expectedPhonetic, item.timed.text);
    assert.deepEqual(timed[i].words.map((word) => [word.start, word.duration]), item.timed.words.map((word) => [word.start, word.duration]));
  }
  for (const [before, after] of [['bo', 'bocchi'], ['ko', 'kocchi'], ['a', 'acchi'], ['so', 'socchi']]) {
    assert.equal(romajiToXieyin(after), romajiToXieyin(before + 'chi'));
    assert.notEqual(romajiToXieyin(after), after);
  }
});

test('original singer votes merge simplified and traditional spellings across provider completion orders', async () => {
  const pairs = [['周杰倫', '周杰伦'], ['張惠妹', '张惠妹'], ['陳奕迅', '陈奕迅'], ['鄧紫棋', '邓紫棋']];
  for (let i = 0; i < 20; i++) {
    const [traditional, simplified] = pairs[i % pairs.length];
    const values = [traditional, simplified, i % 2 ? '另一個人' : simplified];
    const gates = values.map(() => deferred());
    const found = LyricsEngine.resolveOriginalArtist('紙船 ' + i, 180, gates.map(({ promise }) => () => promise));
    for (let k = 0; k < gates.length; k++) {
      const index = (k + Math.floor(i / 2)) % gates.length;
      gates[index].resolve(values[index]);
      await Promise.resolve();
    }
    const result = await found;
    assert.equal(result.artist, traditional);
    assert.equal(result.confidence, i % 2 ? 0.82 : 0.95);
    assert.deepEqual(result.candidates, i % 2 ? [traditional, '另一個人'] : [traditional]);
  }
});

test('TTML duration spellings and word whitespace produce identical clocks, while unsupported timing rejects a whole document', () => {
  generated(0xa34e52fb, ({ number, pick, i }) => {
    const begin = number(11, 190) * 1000;
    const width = number(3, 9) * 1000;
    const first = number(4, 20) * 100;
    const enc = pick([String(width) + 'ms', width / 1000 + 's', String(width / 1000), stamp(width), cue(width)]);
    const space = pick([' ', ' &#32;', '&nbsp;']);
    const incompatible = pick(['10f', '200t', '00:00:01:10', '00:00:01:10.2', '-10ms', 'a second']);
    const document = (dur) => '<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="' + begin + 'ms" dur="' + dur
      + '"><span begin="' + begin + 'ms" end="' + (begin + first) + 'ms">Hold' + space + '</span><span begin="'
      + (begin + first) + 'ms" end="' + (begin + width) + 'ms">on &amp; sing</span></p></div></body></tt>';
    const [line] = LyricsEngine.parseKrc(parseTTML(document(enc)));
    assert.equal(line.time, begin);
    assert.equal(line.duration, width);
    assert.equal(line.text.replace(/\s+/g, ' '), 'Hold on & sing');
    assert.deepEqual(line.words.map((word) => [word.start, word.duration]), [[0, first], [first, width - first]]);
    assert.equal(parseTTML(document(incompatible)), null, 'unsupported timing ' + i);
  });
});

test('stored TTML singer codes need adequate independent singer signal and preserve adjacent regular words', () => {
  generated(0xd689c349, ({ number, pick, i }) => {
    const total = Math.max(3, number(5, 31));
    const hasThreshold = i % 2 === 1;
    const coded = Math.ceil(total * 0.9) - (hasThreshold ? 0 : 1);
    const rows = Array.from({ length: total }, (_, j) => {
      const time = 35000 + j * 2400;
      const singer = j < coded ? (j % 2 ? 'both' : 'a') : '';
      const word = pick(['晚風吹過堤岸', '新月照耀小路', '走過石橋上方', '夜潮帶走回憶']);
      return { time, singer, word };
    });
    const raw = rows.map(({ time, singer, word }) => lrc(time, '<1500>' + singer + word + '<0,1500>')).join('\n');
    const parsed = LyricsEngine.parseKrc(raw);
    assert.equal(parsed.length, total);
    assert.deepEqual(parsed.map(({ text, singer }) => [text, singer || '']), rows.map((row) => hasThreshold
      ? [row.word, row.singer] : [row.singer + row.word, '']));
  });
});

test('manual selection offsets reach controller and OBS, and source preferences survive generated switchbacks', (t) => {
  const { createAppState } = require('../server/state/app-state');
  const { READ_ONLY_ROOM, CONTROL_ROOM } = require('../server/utils/socket-broadcast');
  const snapshots = [];
  const updates = [];
  const io = {
    emit: (event, data) => updates.push([event, data]),
    to: (room) => ({ emit: (event, data) => snapshots.push([room, event, structuredClone(data)]) }),
  };
  const written = new Map();
  t.mock.method(require('../server/services/state-store'), 'loadState', () => null);
  t.mock.method(require('../server/services/state-store'), 'scheduleSave', () => {});
  t.mock.method(libraryStore, 'updateMeta', (id, patch) => written.set(id, { ...written.get(id), ...patch }));
  const ctx = createAppState(io);
  const handlers = new Map();
  registerLyricsHandlers(io, { on(event, fn) { handlers.set(event, fn); } }, ctx);
  generated(0x76a5ba0e, ({ number, pick, i }) => {
    const id = 'source-offset-' + i;
    const other = { id: id + '-queued', title: 'Another song', lyrics: '[00:01.00]Other line', lyricsType: 'lrc' };
    const track = { id, title: 'Sample song ' + i, filename: 'private-recording.m4a', url: 'https://example.test/private', lyricsSource: 'kugou' };
    ctx.playState.playlist = [track, other];
    ctx.playState.currentTrack = { ...track };
    ctx.playState.currentOffset = 0;
    const baseline = number(100, 850) * pick([1, -1]);
    const helper = (source, text, prefix = '') => handlers.get('lyrics:manual')({
      trackId: id, source, lyrics: prefix + lrc(2500, text), lyricsType: 'lrc',
    });
    const validateSnapshot = (offset, text) => {
      assert.equal(ctx.playState.currentOffset, offset);
      assert.equal(ctx.trackOffsets.get(id), offset);
      assert.equal(ctx.getReadOnlyState().currentOffset, offset);
      const panel = snapshots.filter(([room, event]) => room === CONTROL_ROOM && event === 'state:sync').at(-1)?.[2];
      const obs = snapshots.filter(([room, event]) => room === READ_ONLY_ROOM && event === 'state:sync').at(-1)?.[2];
      assert.equal(panel.currentTrack.parsedLyrics[0].text, text);
      assert.equal(obs.currentTrack.parsedLyrics[0].text, text);
      assert.deepEqual(obs.playlist, []);
      assert.equal(obs.currentTrack.filename, undefined);
      assert.equal(obs.currentTrack.url, undefined);
      assert.equal(panel.playlist.length, 2);
      assert.equal(panel.playlist[0].hasLyrics, true);
      assert.equal(written.get(id).parsedLyrics[0].text, text);
      assert.equal(updates.filter(([event, body]) => event === 'offset:update' && body.trackId === id).at(-1)?.[1].offset, offset);
    };
    helper('kugou', 'Kugou line', '[offset:' + baseline + ']\n');
    assert.equal(written.get(id).lrcOffset, baseline);
    validateSnapshot(baseline, 'Kugou line');

    const custom = i % 3 === 0 ? 0 : (i % 3 === 1 ? baseline + 33 : baseline - 54);
    handlers.get('offset:set')({ trackId: id, offset: custom });
    helper('qqmusic', 'QQ line');
    validateSnapshot(0, 'QQ line');

    const qq = number(52, 400) * pick([-1, 1]);
    handlers.get('offset:set')({ trackId: id, offset: qq });
    helper('kugou', 'Kugou line again');
    validateSnapshot(custom, 'Kugou line again');
    helper('qqmusic', 'QQ line again');
    validateSnapshot(qq, 'QQ line again');
    const before = [snapshots.length, updates.length];
    for (const malformed of [null, true, 'queued', 34, [{ trackId: id, delta: 100 }], { trackId: id, offset: Infinity }, { trackId: id, delta: '53' }]) {
      handlers.get('offset:set')(malformed);
      handlers.get('offset:adjust')(malformed);
    }
    assert.deepEqual([snapshots.length, updates.length], before);
    assert.equal(ctx.playState.currentOffset, qq);
    assert.equal(other.lyrics, '[00:01.00]Other line');
  }, 14);
});

test('library summaries preserve lazy lyric files and update only the targeted picker selection', (t) => {
  const ids = [];
  generated(0x7321fb05, ({ i }) => {
    const id = 'library-picker-' + i;
    const hasLyrics = i % 3 !== 0;
    const lyricsType = hasLyrics ? (i % 2 ? 'lrc' : 'krc') : null;
    const lyrics = hasLyrics ? lyricsType === 'krc' ? '[00:01.000]<800>Hold <0,300>on<300,500>' : lrc(1100, 'Sing softly') : null;
    ids.push({ id, lyricsType, hasLyrics });
    libraryStore.rememberImport({ id, title: 'Fixture ' + i, artist: 'Fixture singer', duration: 140 + i,
      lyrics, lyricsType, parsedLyrics: lyrics ? LyricsEngine.parseByType(lyrics, lyricsType) : null, filename: id + '.m4a' });
  }, 18);
  const data = require('../server/utils/app-paths').dataDir;
  assert.equal(libraryStore.saveNow(), true);
  const persisted = JSON.parse(fs.readFileSync(path.join(data, 'library.json'), 'utf8'));
  for (const { id } of ids) assert.equal(libraryStore.peekEntry(id).lyrics ?? undefined, undefined, 'split lyrics must remain lazy');
  assert.ok(!JSON.stringify(persisted).includes('Sing softly'), 'split lyrics are absent from the index');

  const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
  const start = byId(libraryStore.getLibrarySummary());
  for (const { id, hasLyrics, lyricsType } of ids) {
    assert.equal(start.get(id).hasLyrics, hasLyrics);
    assert.equal(start.get(id).lyricsType, lyricsType);
    assert.equal(start.get(id).lyrics, undefined);
  }

  const chosen = ids.filter((_, i) => i % 4 === 0);
  const unrelated = { id: 'playing', title: 'Playing', lyrics: lrc(1000, 'Keep current') };
  const fixture = socketLyricsFixture(unrelated, 0);
  libraryStore.setLyricsLockedProvider((id) => fixture.manualLyricsCache.has(id));
  t.after(() => libraryStore.setLyricsLockedProvider(null));
  for (const [i, { id }] of chosen.entries()) {
    const text = 'Fresh selection ' + i;
    fixture.events.get('lyrics:manual')({ trackId: id, lyrics: lrc(5000, text), lyricsType: 'lrc', source: 'lrclib' });
    const updated = fixture.updates.filter(([event]) => event === 'library:lyrics-updated').at(-1)[1];
    assert.deepEqual(updated, { trackId: id, hasLyrics: true, lyricsType: 'lrc', lyricsLocked: true, lyricsSuspect: false });
    assert.equal(libraryStore.getEntry(id).parsedLyrics[0].text, text);
  }
  assert.equal(fixture.active.lyrics, unrelated.lyrics);
  assert.deepEqual(fixture.updates.filter(([event]) => event === 'lyrics:updated'), []);
  assert.equal(libraryStore.saveNow(), true);
  const after = byId(libraryStore.getLibrarySummary());
  for (const { id } of ids) {
    if (chosen.some((item) => item.id === id)) assert.deepEqual(
      [after.get(id).hasLyrics, after.get(id).lyricsType, after.get(id).lyricsLocked], [true, 'lrc', true]);
    else assert.deepEqual(after.get(id), start.get(id));
  }
});

test('pairs of different named singers preserve individual word clocks and share a duet slot across separators', () => {
  generated(0x5fa7de1a, ({ number, pick, i }) => {
    const [one, two] = pick([['李秉成', '卢昶宇'], ['SHE2', 'BY2'], ['Rin', 'Ren'], ['小禾', '小華']]);
    const joint = one + ['+', '＋', '&', '＆', '、'][i % 5] + two;
    const names = [one, two, joint, pick(['素人合', '全员合唱', '合唱'])];
    const start = 1200 + number(4, 490);
    const lines = names.map((tag, at) => {
      const prefix = tag + (i % 2 ? ': ' : '：');
      const text = '第' + at + '句唱給你';
      return { time: start + at * 1200, text: prefix + text,
        words: [{ text: prefix, start: 0, duration: 180 }, { text, start: 180, duration: 700 }] };
    });
    const parsed = annotateSingerParts(lines);
    assert.equal(parsed.length, 4);
    assert.notEqual(parsed[0].singer, parsed[1].singer);
    assert.deepEqual(parsed.slice(2).map(({ singer }) => singer), ['both', 'both']);
    for (const [index, line] of parsed.entries()) {
      assert.equal(line.singerLabel, names[index]);
      assert.equal(line.time, lines[index].time);
      assert.equal(line.text, lines[index].words[1].text);
      assert.deepEqual(line.words, lines[index].words.slice(1));
    }
  });
});
