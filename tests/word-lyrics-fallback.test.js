'use strict';

// QQ 音樂（QRC）與網易雲（YRC）逐字歌詞：解密、格式轉換、拿不到時退回逐句。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { decryptQrc, decryptQrcBytes } = require('../server/services/qrc-decoder');
const engineModule = require('../server/services/lyrics-engine.js');
const L = engineModule.LyricsEngine || engineModule;

test('ESP-040/044: timed words preserve punctuation and milliseconds', () => {
  const { escapeTimedWord, msToKrcTime } = require('../server/utils/time-utils');
  const text = '[10,000] <&>';
  const parsed = L.parseKrc(`[${msToKrcTime(12345)}]<1000>${escapeTimedWord(text)}<0,1000>`);
  assert.equal(parsed[0].time, 12345); assert.equal(parsed[0].text, text);
});
test('KRC XML 與逐字文字：補充平面的數字參照與直接輸入同字同時碼', () => {
  const { krcTextToKrc } = require('../server/services/krc-decoder');
  for (const raw of [
    (s) => '[1200,900]<0,300,0>君と<300,600,0>' + s,
    (s) => '<line start="1200" duration="900"><text start="0" duration="300" content="君と"/><text start="300" duration="600" content="' + s + '"/></line>',
  ]) {
    const encoded = krcTextToKrc(raw('&#134071;野&#x1F469;&#x1f3fd;&#8205;&#127908;&amp;#x1F3B5;'));
    assert.equal(encoded, krcTextToKrc(raw('𠮷野👩🏽‍🎤🎵')));
    const [line] = L.parseKrc(encoded);
    assert.equal(line.time, 1200);
    assert.deepEqual(line.words.map(w => [w.text, w.start, w.duration]), [['君と', 0, 300], ['𠮷野👩🏽‍🎤🎵', 300, 600]]);
  }
});

test('KRC 數字參照：補充平面上下界、BMP 與超出範圍時的既有結果', () => {
  const { krcTextToKrc } = require('../server/services/krc-decoder');
  const decode = s => krcTextToKrc('[1200,900]<0,900,0>' + s);
  assert.equal(decode('&#65536;&#x10FFFF;'), decode('\u{10000}\u{10FFFF}'));
  assert.equal(decode('&#x4E00;&#65;&#x110041;&#1114112;&#xZZ;'), decode('一AA\0&#xZZ;'));
});

test('ESP-042: compressed KRC cannot inflate to an unbounded lyric document', () => {
  const compressed = require('zlib').deflateSync('[1000,2000]<0,2000,0>' + 'a'.repeat(4 * 1024 * 1024));
  const key = [0x40,0x47,0x61,0x77,0x5e,0x32,0x74,0x47,0x51,0x36,0x31,0x2d,0xce,0xd2,0x6e,0x69];
  const bytes = Buffer.from(compressed.map((b,i) => b ^ key[i % key.length]));
  assert.equal(require('../server/services/krc-decoder').krcDecode(Buffer.concat([Buffer.from('krc1'), bytes])), null);
});
test('ESP-044: TTML dur and SRT CRLF preserve time; unsupported frame units fail', () => {
  const { parseTTML } = require('../server/services/ttml-parser');
  const parsed = L.parseKrc(parseTTML('<tt><body><p begin="1.234s" dur="2s">word</p></body></tt>'));
  assert.equal(parsed[0].time, 1234); assert.equal(parsed[0].duration, 2000);
  assert.equal(parseTTML('<tt><body><p begin="75f" dur="25f">word</p></body></tt>'), null);
  const srt = require('../server/services/lrc-parser').autoParseLyrics('00:00:01,234 --> 00:00:02,500\r\nword\r\n');
  assert.equal(srt.lines[0].time, 1234); assert.equal(srt.lines[0].text, 'word');
});
test('ESP-041/045: mixed languages preserve Chinese pronunciation and emoji joiners', async () => {
  const emoji = '👨‍👩‍👧';
  assert.equal(require('../server/services/lyrics-cleaner').cleanLyrics([{ time: 0, text: emoji }])[0].text, emoji);
  const lines = await require('../server/services/romanizer').addRomanization([{ time: 0, text: '重庆', words: [{ text: '重', start: 0, duration: 100 },{ text: '庆', start: 100, duration: 100 }] },{time: 200,text:'かな'}]);
  assert.match(lines[0].words[0].phonetic, /^ch/);
});

test('QRC 解密：對真實服務回應的開頭兩個區塊解出 zlib 標頭（已知答案）', () => {
  const plain = decryptQrcBytes(Buffer.from('172519F79CD153B1F9BB8F74B1B961A7', 'hex'));
  assert.equal(plain.toString('hex'), '789c655b5baf56d7757df7af403ced23');
});

test('QRC 解密：格式不對或解不開一律回 null，不丟例外', () => {
  assert.equal(decryptQrc(''), null);
  assert.equal(decryptQrc(null), null);
  assert.equal(decryptQrc('zz'.repeat(8)), null, '不是十六進位');
  assert.equal(decryptQrc('00'.repeat(7)), null, '長度不是 8 位元組的倍數');
  assert.equal(decryptQrc('00'.repeat(16)), null, '解出來不是 zlib');
  assert.equal(decryptQrc('0'.repeat(2 * 1024 * 1024 + 16)), null, '過大的回應不處理');
});

test('QRC → KRC：絕對時間換成相對行首、標頭行略過、文字裡的括號不會被當成時間', () => {
  const xml = '<?xml version="1.0" encoding="utf-8"?>\n<QrcInfos>\n<LyricInfo LyricCount="1">\n<Lyric_1 LyricType="1" LyricContent="[ti:測試]\n[offset:0]\n'
    + '[742,2503]無(742,175)敵(917,316)の(1233,170)\n'
    + '[5000,900]Hi (5000,300)(you)(5300,600)\n'
    + '[7000,500]a&amp;b(7000,500)\n'
    + '"/>\n</LyricInfo>\n</QrcInfos>';
  const krc = L.qrcToKrc(xml).split('\n');
  assert.equal(krc[0], '[00:00.74]<2503>無<0,175>敵<175,316>の<491,170>');
  assert.equal(krc[1], '[00:05.00]<900>Hi <0,300>(you)<300,600>');
  assert.equal(krc.length, 3);
  const parsed = L.parseKrc(krc.join('\n'));
  assert.equal(parsed[0].text, '無敵の');
  assert.equal(parsed[0].words.length, 3);
  assert.equal(parsed[2].text, 'a&b', 'XML 跳脫字元交給既有的 KRC 解析還原');
  assert.equal(L.qrcToKrc(null), null);
  assert.equal(L.qrcToKrc('<QrcInfos></QrcInfos>'), null);
  assert.equal(L.qrcToKrc('<Lyric_1 LyricContent="[ti:x]\n"/>'), null, '沒有任何逐字行');
});

test('YRC → KRC：時間在字前面、JSON 製作名單行略過、KRC 語法字元換成全形', () => {
  const yrc = '{"t":0,"c":[{"tx":"作词: "},{"tx":"某人"}]}\n'
    + '[13240,5720](13240,770,0)哪(14010,500,0)里(14510,270,0)有\n'
    + '[20000,1000](20000,400,0)a<b (20400,600,0)[c]\n';
  const krc = L.yrcToKrc(yrc).split('\n');
  assert.equal(krc.length, 2);
  assert.equal(krc[0], '[00:13.24]<5720>哪<0,770>里<770,500>有<1270,270>');
  assert.equal(krc[1], '[00:20.00]<1000>a＜b <0,400>［c］<400,600>');
  assert.equal(L.yrcToKrc(''), null);
  assert.equal(L.yrcToKrc('[00:01.00]只有逐句'), null);
});

test('逐字拿不到時，QQ 與網易雲都退回原本的逐句流程；來源名稱與順位不變', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server/services/lyrics-engine.js'), 'utf8');
  const qq = source.slice(source.indexOf('static async searchQQMusic('), source.indexOf('static async searchQQMusic(') + 4000);
  assert.ok(qq.indexOf('this.fetchQqQrc(matchedSong.songid)') > 0 && qq.indexOf('this.fetchQqQrc(') < qq.indexOf('fcg_query_lyric_new.fcg'), 'QQ 先試逐字，再走逐句');
  assert.ok(qq.includes("type: 'krc', source: 'qqmusic'") && qq.includes("type: 'lrc', source: 'qqmusic'"));
  const ncm = source.slice(source.indexOf('static async searchNetease('), source.indexOf('static async searchNetease(') + 3000);
  assert.ok(ncm.indexOf('this.fetchNeteaseYrc(matchedSong.id)') > 0 && ncm.indexOf('this.fetchNeteaseYrc(') < ncm.indexOf('api/song/lyric?id='), '網易雲先試逐字，再走逐句');
  assert.ok(ncm.includes("type: 'krc', source: 'netease'") && ncm.includes("type: 'lrc', source: 'netease'"));
});

test('不合法的歌曲編號不發請求，直接回 null', async () => {
  for (const bad of ['abc', -1, 0, 1.5, null, undefined]) {
    assert.equal(await L.fetchQqQrc(bad), null);
    assert.equal(await L.fetchNeteaseYrc(bad), null);
  }
});

test('AMLL 逐字歌詞庫：排在網易雲逐字之後、逐句之前；翻譯與和聲欄位不會混進主歌詞', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../server/services/lyrics-engine.js'), 'utf8');
  const start = source.indexOf('static async searchNetease(');
  const ncm = source.slice(start, start + 3500);
  const yrcAt = ncm.indexOf('this.fetchNeteaseYrc(matchedSong.id)');
  const amllAt = ncm.indexOf('this.fetchAmllTtml(matchedSong.id)');
  const lrcAt = ncm.indexOf('api/song/lyric?id=');
  assert.ok(yrcAt > 0 && amllAt > yrcAt && lrcAt > amllAt, '順序必須是 網易雲逐字 → AMLL → 逐句');
  assert.ok(source.includes("raw.githubusercontent.com/Steve-xmh/amll-ttml-db/main'"), '只從固定的 GitHub 靜態位置讀取');
  for (const bad of ['abc', -1, 0, 1.5, null]) assert.equal(await L.fetchAmllTtml(bad), null, '不合法的歌曲編號不發請求');

  const { parseTTML } = require('../server/services/ttml-parser');
  const ttml = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xmlns:amll="http://www.example.com/ns/amll">'
    + '<head><metadata xmlns=""><ttm:agent type="person" xml:id="v1"/><amll:meta key="ncmMusicId" value="1"/></metadata></head>'
    + '<body dur="00:05.000"><div xmlns="" begin="00:01.000" end="00:05.000">'
    + '<p begin="00:01.000" end="00:03.000" ttm:agent="v1"><span begin="00:01.000" end="00:02.000">測</span><span begin="00:02.000" end="00:03.000">試</span>'
    + '<span ttm:role="x-translation" xml:lang="en">translated line</span></p>'
    + '</div></body></tt>';
  const parsed = L.parseKrc(parseTTML(ttml));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].text, '測試');
  assert.equal(parsed[0].words.length, 2);
});

test('自動抓取：LRCLIB 之前先問網易雲這一格的逐字版，逐句版仍排最後', async () => {
  const os = require('os');
  const { spawnSync } = require('child_process');
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-lyrics-order-'));
  const enginePath = path.join(__dirname, '..', 'server', 'services', 'lyrics-engine.js');
  const script = `
    const { LyricsEngine } = require(process.argv[1]);
    const order = [];
    const stub = (label, result) => async (...args) => { order.push(label + (args[3] && args[3].wordOnly ? ':word' : '')); return typeof result === 'function' ? result(args) : result; };
    LyricsEngine.searchBetterLyrics = stub('betterlyrics', null);
    LyricsEngine.searchPaxsenix = stub('paxsenix', null);
    LyricsEngine.searchKugou = stub('kugou', null);
    LyricsEngine.searchQQMusic = stub('qqmusic', null);
    LyricsEngine.searchLrclib = stub('lrclib', { lyrics: '[00:01.00]line', type: 'lrc', source: 'lrclib' });
    LyricsEngine.lookupLrcRed = stub('lrcred', null);
    const mode = process.argv[2];
    LyricsEngine.searchNetease = stub('netease', (args) => (mode === 'word' && args[3] && args[3].wordOnly
      ? { lyrics: '[00:01.00]<1000>a<0,500>b<500,500>', type: 'krc', source: 'netease' } : null));
    (async () => {
      const result = await LyricsEngine.search('order-test-' + mode, 'song', 123, false);
      process.stdout.write('__RESULT__' + JSON.stringify({ order, source: result && result.source, type: result && result.type }));
      process.exit(0);
    })();
  `;
  try {
    const run = (mode) => {
      const result = spawnSync(process.execPath, ['-e', script, enginePath, mode], { encoding: 'utf8', env: { ...process.env, ELITESAND_DATA_DIR: tempData }, timeout: 15000 });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout.split('__RESULT__')[1]);
    };
    const word = run('word');
    assert.deepEqual(word.order, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'netease:word'], '有逐字就在 LRCLIB 之前停下');
    assert.equal(word.source, 'netease');
    assert.equal(word.type, 'krc');
    const none = run('none');
    // 沒有逐字才落到 LRCLIB 的逐句；用它之前再問一次 lrc.red 有沒有逐字版（這裡沒有，照舊用 LRCLIB）
    assert.deepEqual(none.order, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'netease:word', 'lrclib', 'lrcred'], '沒有逐字才落到 LRCLIB 的逐句');
    assert.equal(none.source, 'lrclib');
  } finally {
    fs.rmSync(tempData, { recursive: true });
  }
});

test('雙語 LRC：同時間的譯文收進前一行的 translation，原文仍是要唱的那一行', () => {
  const lrc = L.mergeBilingualLrc('[00:01.00]こんにちは\n[00:03.00]さようなら\n[00:05.00]ありがとう', '[00:01.00]你好\n[00:03.00]再見');
  const parsed = L.parseLrc(lrc);
  assert.deepEqual(parsed.map((l) => [l.time, l.text, l.translation]), [
    [1000, 'こんにちは', '你好'],
    [3000, 'さようなら', '再見'],
    [5000, 'ありがとう', ''],
  ]);
  const folded = L.foldTranslationLines([{ time: 0, text: 'a', translation: '' }, { time: 0, text: 'b' }, { time: 0, text: 'c' }]);
  assert.deepEqual(folded.map((l) => l.text), ['a', 'c'], '每行只收一句譯文，第三行同時間的保留成獨立一行');
});

test('QQ 逐字補回翻譯：譯文接在 KRC 後面、依時間收進對應行；「//」佔位與空行略過', () => {
  const krc = '[00:00.74]<2503>無<0,175>敵<175,316>\n[00:03.61]<2000>知<0,196>り<196,153>';
  const withTrans = L.appendTranslationLines(krc, '[ti:x]\n[00:00.74]媒体<为>\n[00:03.61]//\n[00:05.00]');
  assert.equal(withTrans, krc + '\n[00:00.74]媒体＜为>');
  const parsed = L.parseKrc(withTrans);
  assert.equal(parsed.length, 2, '譯文行不能變成要唱的行');
  assert.equal(parsed[0].text, '無敵');
  assert.equal(parsed[0].translation, '媒体＜为>');
  assert.ok(!parsed[1].translation);
  assert.equal(L.appendTranslationLines(krc, ''), krc);
  assert.equal(L.appendTranslationLines(krc, null), krc);
  const source = fs.readFileSync(path.join(__dirname, '../server/services/lyrics-engine.js'), 'utf8');
  assert.ok(source.includes('trans: 1, trans_t: 0'), 'QQ 逐字請求要一起要翻譯');
});

test('網易雲同一次搜尋問兩次時，搜尋與逐字查詢不重打網路', () => {
  // 伺服器端用 node-fetch，要在子程序裡先把它換成假的，才不會真的連外。
  const os = require('os');
  const { spawnSync } = require('child_process');
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ncm-memo-'));
  const enginePath = path.join(__dirname, '..', 'server', 'services', 'lyrics-engine.js');
  const script = `
    const calls = [];
    const fakeFetch = async (url) => {
      url = String(url);
      calls.push(url.replace(/\\?.*/, ''));
      const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
      if (url.includes('/api/search/get/web')) return json({ result: { songs: [{ id: 42, name: 'Song', artists: [{ name: 'Artist' }], duration: 120000 }] } });
      if (url.includes('/api/song/lyric/v1')) return json({});
      if (url.includes('/api/song/lyric?')) return json({ lrc: { lyric: '[00:01.00]line' } });
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
    };
    require.cache[require.resolve('node-fetch', { paths: [require('path').dirname(process.argv[1])] })] = { exports: fakeFetch, loaded: true };
    const { LyricsEngine } = require(process.argv[1]);
    (async () => {
      const word = await LyricsEngine.searchNetease('Artist', 'Song', 120, { wordOnly: true });
      const before = calls.length;
      const full = await LyricsEngine.searchNetease('Artist', 'Song', 120);
      process.stdout.write('__RESULT__' + JSON.stringify({ word, fullType: full && full.type, first: calls.slice(0, before), second: calls.slice(before) }));
      process.exit(0);
    })();
  `;
  try {
    const result = spawnSync(process.execPath, ['-e', script, enginePath], { encoding: 'utf8', env: { ...process.env, ELITESAND_DATA_DIR: tempData }, timeout: 15000 });
    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(result.stdout.split('__RESULT__')[1]);
    assert.equal(payload.word, null);
    assert.equal(payload.fullType, 'lrc');
    assert.ok(payload.first.some((u) => u.includes('/api/search/get/web')) && payload.first.some((u) => u.includes('amll-ttml-db')), '第一次要真的搜尋、問逐字與 AMLL');
    assert.deepEqual(payload.second, ['https://music.163.com/api/song/lyric'], '第二次只該多打逐句歌詞那一個請求');
  } finally {
    fs.rmSync(tempData, { recursive: true });
  }
});

test('譯文欄位一路送到跟唱視圖：存檔清理保留 translation，跟唱視圖有開關且預設顯示', () => {
  const { sanitizeParsedLyrics } = require('../server/utils/track-schema');
  const clean = sanitizeParsedLyrics([{ time: 1000, text: 'こんにちは', translation: '你好' }, { time: 2000, text: 'x' }]);
  assert.equal(clean[0].translation, '你好');
  assert.ok(!('translation' in clean[1]), '沒有譯文的行不多帶空欄位');
  const prompter = fs.readFileSync(path.join(__dirname, '../public/js/prompter.js'), 'utf8');
  assert.ok(prompter.includes('showTranslation: true'), '預設顯示：以前譯文本來就看得到');
  assert.ok(prompter.includes('<div class="pt-line-translation">${escapeHtml(s2t(line.translation))}</div>'), '譯文要跳脫後才放進頁面');
  const html = fs.readFileSync(path.join(__dirname, '../public/prompter.html'), 'utf8');
  assert.ok(html.includes('id="pt-set-translation"') && html.includes('data-new-feature="prompter-translation"'));
  assert.ok(html.includes('<script src="/js/new-badges.js"></script>'), '跟唱視圖要載入 NEW 標記');
});

test('偏移社群回饋的歌詞來源類別：EULA 2.3.0 揭露、Worker 只收白名單、兩端白名單一致', () => {
  const eula = fs.readFileSync(path.join(__dirname, '../EULA.txt'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(eula.includes('自本版（2.3.0）起，傳送偏移時另附當時所用歌詞來源的類別代號'));
  assert.ok(eula.includes('From this version (2.3.0), each submission also includes a category code'));
  const worker = fs.readFileSync(path.join(__dirname, '../cloudflare/lyric-offset-worker/src/index.ts'), 'utf8');
  const workerSources = worker.match(/LYRICS_KEY_PATTERN = \/\^\(\?:([a-z|]+)\):/)[1].split('|').sort();
  const client = fs.readFileSync(path.join(__dirname, '../server/services/lyric-offset-sync.js'), 'utf8');
  const clientSources = JSON.parse(client.match(/LYRICS_KEY_SOURCES = new Set\((\[[^\]]+\])\)/)[1].replace(/'/g, '"')).sort();
  assert.deepEqual(workerSources, clientSources);
  const { LYRICS_SOURCE_PRIORITY } = require('../server/services/lyrics-engine');
  // lrcred（lrc.red）刻意還沒加進偏移社群回饋的來源類別：已上線的 Worker 只認這六個，App 先送新代號的話
  // 那一票會整筆被拒、查建議值也會失敗。沒有類別的票照舊算進「全部來源合計」。要分開記票時，
  // 先把 Worker 的 LYRICS_KEY_PATTERN 加上 lrcred 並部署，下一版 App 再加進 LYRICS_KEY_SOURCES。
  const OFFSET_KEY_NOT_YET = ['lrcred'];
  assert.deepEqual(clientSources, [...LYRICS_SOURCE_PRIORITY].filter((s) => !OFFSET_KEY_NOT_YET.includes(s)).sort(), '新增歌詞來源時兩端白名單也要加');
  const migration = fs.readFileSync(path.join(__dirname, '../cloudflare/lyric-offset-worker/migrations/0003_lyrics_key.sql'), 'utf8');
  assert.ok(migration.includes("ADD COLUMN lyrics_key TEXT NOT NULL DEFAULT ''"), '舊資料一律視為來源不明');
});

test('歌曲庫升級逐字：只在線上有同一首的逐字版時才換；手動歌詞、已是逐字、內容對不上都不動', () => {
  const os = require('os');
  const { spawnSync } = require('child_process');
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-word-upgrade-'));
  const root = path.join(__dirname, '..');
  const script = `
    const path = require('path');
    const root = process.argv[1];
    const libraryStore = require(path.join(root, 'server/services/library-store'));
    const { LyricsEngine } = require(path.join(root, 'server/services/lyrics-engine'));
    const register = require(path.join(root, 'server/routes/handlers/lyrics'));
    const NL = String.fromCharCode(10);
    const lrc = ['[00:01.00]first line', '[00:03.00]second line', '[00:05.00]third line'].join(NL);
    const add = (id, extra) => libraryStore.rememberImport({ id, title: 'Song ' + id, artist: 'Artist', duration: 120, lyrics: lrc, lyricsType: 'lrc', filename: id + '.m4a', ...extra });
    add('aaaaaaaaaaa'); add('bbbbbbbbbbb'); add('ccccccccccc'); add('ddddddddddd', { lyricsSource: 'manual' });
    add('eeeeeeeeeee', { lyricsType: 'krc', lyrics: '[00:01.00]<500>x<0,500>' }); add('fffffffffff');
    const word = ['[00:01.00]<1000>first <0,400>line<400,600>', '[00:03.00]<1000>second <0,400>line<400,600>', '[00:05.00]<1000>third <0,400>line<400,600>'].join(NL);
    const other = ['[00:01.00]<1000>totally <0,400>different<400,600>', '[00:03.00]<1000>other <0,400>song<400,600>'].join(NL);
    let searches = 0;
    LyricsEngine.search = async (artist, title) => {
      searches += 1;
      if (title === 'Song aaaaaaaaaaa') return { lyrics: word, type: 'krc', source: 'qqmusic', parsedLyrics: LyricsEngine.parseKrc(word) };
      if (title === 'Song bbbbbbbbbbb') return { lyrics: lrc, type: 'lrc', source: 'lrclib' };
      if (title === 'Song fffffffffff') return { lyrics: other, type: 'krc', source: 'kugou', parsedLyrics: LyricsEngine.parseKrc(other) };
      return { lyrics: word, type: 'krc', source: 'qqmusic' };
    };
    const events = new Map(); const emitted = [];
    const current = { id: 'aaaaaaaaaaa', lyrics: lrc, lyricsType: 'lrc' };
    const ctx = {
      playState: { currentTrack: current, playlist: [current], lyricSettings: {} },
      trackOffsets: new Map([['aaaaaaaaaaa', 1500]]),
      manualLyricsCache: new Map([['ccccccccccc', { lyrics: lrc, lyricsType: 'lrc', source: 'kugou' }]]),
      lyricOffsetSyncTimers: new Map(), persistState() {}, broadcastState() {},
    };
    register({ emit(event, payload) { emitted.push(event); } }, { on(event, handler) { events.set(event, handler); } }, ctx);
    libraryStore.setLyricsLockedProvider((id) => ctx.manualLyricsCache.has(id)); // 正式程式由 app-state 注入
    const call = (id) => new Promise((resolve) => events.get('library:upgrade-word-lyrics')({ id }, resolve));
    (async () => {
      const out = {};
      for (const id of ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee', 'fffffffffff']) out[id] = (await call(id)).status;
      const a = libraryStore.getEntry('aaaaaaaaaaa');
      process.stdout.write('__RESULT__' + JSON.stringify({ out, searches, aType: a.lyricsType, aSource: a.lyricsSource, liveType: current.lyricsType,
        offset: ctx.trackOffsets.get('aaaaaaaaaaa'), emitted, fType: libraryStore.getEntry('fffffffffff').lyricsType,
        summary: Object.fromEntries(libraryStore.getLibrarySummary().map((it) => [it.id, { locked: it.lyricsLocked, suspect: it.lyricsSuspect }])) }));
      process.exit(0);
    })();
  `;
  try {
    const result = spawnSync(process.execPath, ['-e', script, root], { encoding: 'utf8', env: { ...process.env, ELITESAND_DATA_DIR: tempData, ELITESAND_DOWNLOADS_DIR: path.join(tempData, 'dl'), ELITESAND_LOGS_DIR: path.join(tempData, 'logs') }, timeout: 20000 });
    assert.equal(result.status, 0, result.stderr);
    const r = JSON.parse(result.stdout.split('__RESULT__')[1]);
    assert.deepEqual(r.out, {
      aaaaaaaaaaa: 'upgraded',
      bbbbbbbbbbb: 'not-found', // 線上只有逐句
      ccccccccccc: 'manual',    // 在歌詞選擇器手動選過
      ddddddddddd: 'manual',    // 自己貼上的
      eeeeeeeeeee: 'already',
      fffffffffff: 'mismatch',  // 找到的是別首歌
    });
    assert.equal(r.searches, 3, '手動歌詞與已是逐字的歌不該連外查詢');
    assert.equal(r.aType, 'krc');
    assert.equal(r.aSource, 'qqmusic');
    assert.equal(r.liveType, 'krc', '正在播的那首記憶體物件也要換（鐵則 17）');
    assert.ok(r.emitted.includes('lyrics:updated') && r.emitted.includes('library:lyrics-updated'));
    assert.equal(r.offset, 1500, '偏移不動');
    assert.equal(r.fType, 'lrc', '內容對不上就保留原本的逐句');
    assert.equal(r.summary.fffffffffff.suspect, true, '對不上的標「歌詞待確認」讓使用者自己看');
    assert.equal(r.summary.aaaaaaaaaaa.suspect, false);
    assert.equal(r.summary.ccccccccccc.locked, true, '歌詞選擇器手動選過的要標手動（篩選與批次都會略過）');
    assert.equal(r.summary.ddddddddddd.locked, true, '自己貼上的也是手動');
    assert.equal(r.summary.bbbbbbbbbbb.locked, false);
  } finally {
    fs.rmSync(tempData, { recursive: true });
  }
});

test('搜尋結果比對：歌名歌手都對不上就不硬挑第一筆；簡繁不同也算同一個名字', () => {
  const ok = (o) => L.isPlausibleMatch({ duration: 0, songDuration: 0, ...o });
  // 實測踩過的錯配：QQ 搜「滅火器 島嶼天光」前幾筆全是歌名叫「灭火器」的別首歌
  assert.equal(ok({ artist: '滅火器', title: '島嶼天光', duration: 261, songArtist: '6a会魔法', songTitle: '灭火器', songDuration: 110 }), false);
  // 酷狗搜「Sam Lee Skip The Song」：同名但別的歌手、時長也差很多
  assert.equal(ok({ artist: 'Sam Lee', title: 'Skip The Song', duration: 281, songArtist: 'Lov', songTitle: 'Skip the Song', songDuration: 135 }), false);
  // 正確的：簡體歌手名對繁體
  assert.equal(ok({ artist: '滅火器', title: '島嶼天光', songArtist: '灭火器', songTitle: '岛屿天光' }), true);
  // 歌名寫法不同（英文標題 vs 日文目錄）但歌手與時長都對得上
  assert.equal(ok({ artist: 'YOASOBI', title: 'Idol', duration: 213, songArtist: 'YOASOBI', songTitle: 'アイドル', songDuration: 213 }), true);
  // 沒給歌手時，歌名對上就好
  assert.equal(ok({ artist: '', title: 'アイドル', songArtist: 'YOASOBI', songTitle: 'アイドル (偶像)' }), true);
});

test('酷狗的佔位文字（只有一兩行）當成沒有歌詞', () => {
  assert.equal(L.hasEnoughLyricLines(L.parseKrc('[00:00.92]<40000>酷<0,304>狗<304,252>音<556,253>乐<809,355>')), false);
  assert.equal(L.hasEnoughLyricLines([{ text: 'a' }, { text: ' ' }, { text: 'b' }]), false);
  assert.equal(L.hasEnoughLyricLines([{ text: 'a' }, { text: 'b' }, { text: 'c' }]), true);
  const source = fs.readFileSync(path.join(__dirname, '../server/services/lyrics-engine.js'), 'utf8');
  assert.ok(source.includes("if (decoded && this.hasEnoughLyricLines(this.parseKrc(decoded)))"), '酷狗逐字也要先檢查');
});

test('同一首的判斷：歌名／歌手判斷較準，但仍要兩項證據（同名不同人、時長差很多的不收）', () => {
  const ok = (title, songTitle, artist = '', songArtist = '', duration = 0, songDuration = 0) =>
    L.isPlausibleMatch({ artist, title, duration, songArtist, songTitle, songDuration });
  assert.equal(ok('或許你是對的', '或许妳是对的'), true, '4 字以上差一個字');
  assert.equal(ok('喘氣且悲傷', '喘气也悲伤 (原版伴奏)'), true);
  assert.equal(ok("不該 Shouldn't Be", '不该 (with aMEI)', '周杰倫Jay Chou X aMEI', '周杰伦、张惠妹'), true, '合唱、並列英文名');
  assert.equal(ok('愛,很簡單 I Love You', 'I Love You'), false, '只對上並列的英文名不算');
  assert.equal(ok('愛', '愛情'), false, '單一個字不拿來包含比對');
  assert.equal(ok('Skip The Song', 'Skip the Song', 'Sam Lee', 'Lov', 281, 135), false, '同名但歌手、時長都對不上');
  assert.equal(ok('Idol', 'アイドル', 'YOASOBI', 'YOASOBI', 213, 213), true, '歌名寫法不同，靠歌手＋時長');
});
