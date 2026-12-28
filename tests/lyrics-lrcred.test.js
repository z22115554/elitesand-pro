'use strict';
// lrc.red 歌詞來源：全部離線、用自己寫的假資料（tests/fixtures/lrcred，歌詞是編的），不連真的服務。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.ELITESAND_DATA_DIR = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'elitesand-lrcred-'));
process.on('exit', () => { try { fs.rmSync(process.env.ELITESAND_DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ } });

const FIXTURES = path.join(__dirname, 'fixtures', 'lrcred');
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

// ─── 網路與時間都換成假的：所有對外請求經過 route()，等待只推進假時鐘 ───
const clock = { now: 1_000_000 };
const slept = [];
const calls = [];
let route = () => { throw new Error('unexpected network call'); };
const helpersPath = require.resolve('../server/utils/helpers');
require.cache[helpersPath] = {
  id: helpersPath, filename: helpersPath, loaded: true,
  exports: {
    delay: async () => {},
    fetchWithTimeout: async (url, options = {}, timeout) => {
      calls.push({ url, headers: { ...(options.headers || {}) }, timeout, at: clock.now });
      return route(url, options);
    },
  },
};
const lrcredModule = require('../server/services/lrcred-client');
const realCreate = lrcredModule.createLrcRedClient;
lrcredModule.createLrcRedClient = (deps) => realCreate({
  ...deps,
  now: () => clock.now,
  // 假的等待：排在後面的請求各自等到自己的時間點（時鐘只往前走）
  sleep: async (ms) => { slept.push(ms); const target = clock.now + ms; await Promise.resolve(); clock.now = Math.max(clock.now, target); },
});
const { LyricsEngine, lrcredClient, LYRICS_SOURCE_PRIORITY } = require('../server/services/lyrics-engine');
const realSearchKugou = LyricsEngine.searchKugou;
const { appUserAgent } = require('../server/utils/app-version');
const { APP_VERSION } = require('../server/utils/app-version');

function response(status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

/** lrc.red 的假伺服器：搜尋字串 → 搜尋結果檔、ISRC → TTML 檔。 */
function lrcredServer({ searches = {}, ttml = {}, status = null } = {}) {
  return (url) => {
    const u = new URL(url);
    assert.equal(u.hostname, 'lrc.red', `只應該問 lrc.red：${url}`);
    if (status) return response(status, status === 429 ? 'slow down' : 'oops', status === 429 ? { 'retry-after': '1800' } : {});
    if (u.pathname === '/search.json') {
      const q = u.searchParams.get('q');
      return response(200, searches[q] ? fixture(searches[q]) : fixture('search-empty.json'));
    }
    const m = u.pathname.match(/^\/s\/([A-Z0-9]+)\.ttml$/);
    if (m && ttml[m[1]]) return response(200, fixture(ttml[m[1]]));
    return response(404, 'not found');
  };
}

function reset() {
  LyricsEngine.clearCache();
  LyricsEngine.resetProviderHealth();
  lrcredClient.reset();
  calls.length = 0;
  slept.length = 0;
  clock.now += 60 * 60 * 1000;
  route = () => { throw new Error('unexpected network call'); };
}

const SONG = { artist: 'Fixture Band', title: 'Paper Boats', duration: 201 };
const variantsOf = (artist, title) => require('../server/services/lyric-query-variants').lyricQueryVariants(artist, title);

test('搜尋第一筆是現場版：剔除別的版本、別的歌手、時長差太多，挑第二筆那首', () => {
  const hits = JSON.parse(fixture('search-wrong-version-first.json')).hits;
  const ranked = LyricsEngine.rankLrcRedHits(hits, SONG.artist, SONG.title, SONG.duration);
  assert.deepEqual(ranked.map((entry) => entry.hit.isrc), ['ZZX012600002']);
  assert.equal(ranked[0].durationVerified, true);
});

test('時長：比這首長太多（延長版）不收；短一些（MV 片頭片尾）可以，但時長吻合的排前面', () => {
  const hit = (isrc, duration, title = 'Paper Boats') => ({ isrc, title, artist: 'Fixture Band', duration });
  assert.deepEqual(LyricsEngine.rankLrcRedHits([hit('ZZX012600011', 215)], SONG.artist, SONG.title, 200), [], '長 15 秒：別的版本');
  assert.deepEqual(LyricsEngine.rankLrcRedHits([hit('ZZX012600012', 90)], SONG.artist, SONG.title, 200), [], '短一半以上：別的版本');
  const ranked = LyricsEngine.rankLrcRedHits([hit('ZZX012600013', 170), hit('ZZX012600014', 199)], SONG.artist, SONG.title, 200);
  assert.deepEqual(ranked.map((entry) => entry.hit.isrc), ['ZZX012600014', 'ZZX012600013']);
  assert.equal(ranked[1].durationVerified, false);
  // 不知道音檔時長時不剔除，歌名完全一樣的排前面
  const noDuration = LyricsEngine.rankLrcRedHits([hit('ZZX012600015', 230, 'Paper Boats - Acoustic Session'), hit('ZZX012600016', 230)], SONG.artist, SONG.title, 0);
  assert.deepEqual(noDuration.map((entry) => entry.hit.isrc), ['ZZX012600016', 'ZZX012600015']);
});

test('要找的就是現場版／翻唱時不剔除', () => {
  const hits = JSON.parse(fixture('search-wrong-version-first.json')).hits;
  const ranked = LyricsEngine.rankLrcRedHits(hits, 'Fixture Band', 'Paper Boats (Live at the Fixture Hall)', 231);
  assert.equal(ranked[0].hit.isrc, 'ZZX012600001');
});

test('TTML 逐字：演唱者、和聲（不併進主行）、<head> 的翻譯；spatial 音訊的位移不套用', () => {
  const { lrcredTtmlToLyrics } = lrcredModule;
  const out = lrcredTtmlToLyrics(fixture('word-duet.ttml'), { parseKrc: (t) => LyricsEngine.parseKrc(t) });
  assert.equal(out.timing, 'word');
  assert.equal(out.type, 'krc');
  const lines = LyricsEngine.parseKrc(out.lyrics);
  assert.deepEqual(lines.map((l) => l.text), ['Paper boats drift downtown', 'Neon puddles hum', 'Counting tiny lanterns', 'Goodnight']);
  assert.deepEqual(lines.map((l) => l.singer), ['a', 'b', 'a', 'b'], '兩位演唱者：對唱上色');
  assert.equal(lines[0].time, 1000, 'lyricOffset 是給空間音訊的，不可加到時間上');
  assert.deepEqual(lines[0].words.map((w) => [w.text, w.start, w.duration]), [['Paper ', 0, 400], ['boats ', 400, 500], ['drift ', 900, 500], ['downtown', 1400, 600]]);
  assert.ok(!lines[1].text.includes('echo'), '和聲照另一個 TTML 來源的做法剝掉，不混進主行');
  assert.equal(lines[0].translation, '紙船漂過小鎮', '翻譯用 lrc:key 對上');
});

test('TTML 逐句 → 一般 LRC（不假裝成逐字），翻譯收進 translation；沒有時間軸 → 沒有結果', () => {
  const { lrcredTtmlToLyrics } = lrcredModule;
  const line = lrcredTtmlToLyrics(fixture('line-only.ttml'), { parseKrc: (t) => LyricsEngine.parseKrc(t) });
  assert.equal(line.timing, 'line');
  assert.equal(line.type, 'lrc');
  const parsed = LyricsEngine.parseLrc(line.lyrics);
  assert.deepEqual(parsed.map((l) => [l.time, l.text]), [[2000, 'ひだまりの窓辺'], [4500, 'やかんがうたう'], [7000, 'しろいねこがあくび'], [9500, 'あしたもはれ']]);
  assert.equal(parsed[1].translation, 'The kettle sings');
  assert.deepEqual(parsed.map((line) => line.duration), [2000, 2000, 2000, 2500]);
  assert.equal(parsed.length, 4, '合規的空終點標記不可成為一句歌詞');
  assert.ok(parsed.every((l) => !l.words || l.words.length === 0));
  const none = lrcredTtmlToLyrics(fixture('untimed.ttml'), { parseKrc: (t) => LyricsEngine.parseKrc(t) });
  assert.equal(none.lyrics, null);
  assert.equal(none.timing, 'none');
});

test('User-Agent：送給 lrc.red 的是條款要求的自我介紹，其他來源的 UA 不變', async () => {
  reset();
  const expected = `ElitesandPro/${APP_VERSION} (+https://github.com/z22115554/elitesand-pro; elitesand.pro@gmail.com)`;
  assert.equal(lrcredModule.lrcredUserAgent(), expected);
  route = (url) => (url.startsWith('https://lrc.red/')
    ? lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'word-duet.ttml' } })(url)
    : response(404, '[]'));
  const result = await LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration);
  assert.equal(result.source, 'lrcred');
  await LyricsEngine.searchLrclib('Fixture Band', 'Paper Boats', 201);
  const toLrcRed = calls.filter((c) => new URL(c.url).hostname === 'lrc.red');
  const others = calls.filter((c) => new URL(c.url).hostname !== 'lrc.red');
  assert.ok(toLrcRed.length >= 2 && others.length >= 1);
  assert.ok(toLrcRed.every((c) => c.headers['User-Agent'] === expected));
  assert.ok(others.every((c) => c.headers['User-Agent'] === appUserAgent('lyrics')), '別的服務照舊用原本的 UA');
  assert.ok(others.every((c) => !String(c.headers['User-Agent']).includes('elitesand.pro@gmail.com')), '信箱只給 lrc.red');
  assert.ok(toLrcRed.every((c) => c.timeout >= 8000 && c.timeout <= 10000), '每個請求 8～10 秒逾時');
});

test('查詢：挑對的版本抓 TTML，結果帶來源、ISRC 與歌曲頁網址；同樣的查詢兩分鐘內不重打', async () => {
  reset();
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'word-duet.ttml' } });
  const result = await LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration);
  assert.equal(result.type, 'krc');
  assert.equal(result.sourceRef, 'ZZX012600002');
  assert.equal(result.sourceUrl, 'https://lrc.red/s/ZZX012600002');
  assert.equal(result.durationVerified, true);
  assert.deepEqual(calls.map((c) => new URL(c.url).pathname), ['/search.json', '/s/ZZX012600002.ttml']);
  assert.ok(!calls.some((c) => c.url.includes('ZZX012600001')), '不碰第一筆的現場版');
  assert.deepEqual(slept, [1000], '兩個請求之間至少間隔 1 秒');
  await LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration);
  assert.equal(calls.length, 2, '短期記憶：同樣的查詢不重打');
});

test('繁體查不到時多試一次簡體寫法；日文假名不轉', async () => {
  reset();
  route = lrcredServer({ searches: { '晴空樂團 紙船' : 'search-empty.json', '晴空乐团 纸船': 'search-empty.json' } });
  await LyricsEngine.lookupLrcRed(variantsOf('晴空樂團', '紙船'), 200);
  const queries = calls.map((c) => new URL(c.url).searchParams.get('q'));
  assert.deepEqual(queries.slice(0, 2), ['晴空樂團 紙船', '晴空乐团 纸船']);
  reset();
  route = lrcredServer({});
  await LyricsEngine.lookupLrcRed(variantsOf('フィクスチャ', 'ひだまりの窓辺'), 200);
  assert.ok(calls.every((c) => !/[乐团]/.test(new URL(c.url).searchParams.get('q') || '')));
});

test('請求額度：一次查詢最多 3 次搜尋、2 次抓檔，不在迴圈裡重試', async () => {
  reset();
  // 每個查詢都有「看起來對」的候選，但 TTML 都沒有時間軸：會一直想換下一首
  const manyHits = (prefix) => JSON.stringify({ hits: Array.from({ length: 5 }, (_, i) => ({ isrc: `ZZY0126000${prefix}${i}`, title: 'Paper Boats', artist: 'Fixture Band', duration: 200 })), next: null });
  let searchCount = 0;
  route = (url) => {
    const u = new URL(url);
    if (u.pathname === '/search.json') { searchCount += 1; return response(200, manyHits(searchCount)); }
    return response(200, fixture('untimed.ttml'));
  };
  const variants = [{ artist: 'Fixture Band', title: 'Paper Boats' }, { artist: 'Fixture Band', title: 'Paper Boats 紙船' }, { artist: '晴空樂團', title: '紙船' }];
  const result = await LyricsEngine.lookupLrcRed(variants, 200);
  assert.equal(result, null, '沒有時間軸的不算結果');
  const searches = calls.filter((c) => c.url.includes('/search.json')).length;
  const files = calls.filter((c) => c.url.endsWith('.ttml')).length;
  assert.ok(searches <= 3, `搜尋 ${searches} 次`);
  assert.equal(files, 2, `抓檔 ${files} 次`);
});

test('回 429／5xx：冷卻好幾分鐘不再問（429 照 Retry-After）；連續逾時也一樣', async () => {
  for (const status of [429, 503]) {
    reset();
    route = lrcredServer({ status });
    assert.equal(await LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration), null);
    assert.equal(calls.length, 1, '同一次查詢不再往下問');
    assert.ok(lrcredClient.coolingDown());
    clock.now += 9 * 60 * 1000;
    assert.ok(lrcredClient.coolingDown(), `${status}：9 分鐘後仍在冷卻`);
    assert.equal(await LyricsEngine.lookupLrcRed(variantsOf('Fixture Band', 'Another Song'), 100), null);
    assert.equal(calls.length, 1, '冷卻中一個請求都不送');
    clock.now += 2 * 60 * 1000;
    assert.equal(lrcredClient.coolingDown(), status === 429, status === 429 ? 'Retry-After 1800 秒比 10 分鐘長' : '10 分鐘後恢復');
  }
  reset();
  route = () => { throw new Error('network timeout at: https://lrc.red/search.json'); };
  await assert.rejects(LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration));
  assert.ok(!lrcredClient.coolingDown(), '一次逾時還不冷卻');
  await assert.rejects(LyricsEngine.lookupLrcRed(variantsOf('Fixture Band', 'Second Song'), 100));
  assert.ok(lrcredClient.coolingDown(), '連續兩次逾時：冷卻');
  assert.equal(calls.length, 2);
});

test('同時好幾首在查（匯入整份清單）：對 lrc.red 的請求一個一個排、間隔 1 秒；排太久就這次先不問', async () => {
  reset();
  const budget = () => lrcredClient.createBudget();
  route = lrcredServer({});
  const results = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((q) => lrcredClient.search(`Fixture ${q}`, budget()).catch((e) => e)));
  // 第一個馬上送，後面依序排在 1、2、3、4 秒後；要等超過 4 秒的這次先不問（不算失敗、不重試）
  assert.deepEqual(slept, [1000, 2000, 3000, 4000]);
  assert.equal(calls.length, 5);
  assert.deepEqual(results.slice(5).map((r) => r && r.reason), ['busy', 'busy']);
});

test('選擇器：lrc.red 一個候選，標成 lrc.red、逐字／逐句、時長差，附歌曲頁連結', async () => {
  reset();
  for (const name of ['searchBetterLyrics', 'searchPaxsenix', 'searchKugou', 'searchQQMusic', 'searchLrclib', 'searchNetease']) {
    const original = LyricsEngine[name];
    LyricsEngine[name] = async () => null;
    test.after?.(() => { LyricsEngine[name] = original; });
  }
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'word-duet.ttml' } });
  const candidates = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration);
  assert.equal(candidates.length, 1);
  const [c] = candidates;
  assert.equal(c.source, 'lrcred');
  assert.equal(c.sourceLabel, 'lrc.red');
  assert.equal(c.type, 'krc');
  assert.equal(c.isWordByWord, true);
  assert.equal(c.sourceUrl, 'https://lrc.red/s/ZZX012600002');
  assert.equal(c.lineCount, 4);
  assert.equal(c.lyricDuration, 8);
  assert.equal(c.durationDiff, SONG.duration - 8, '時長差跟其他候選同一種算法（末句時間對音檔長度）');
  assert.equal(c.durationMatch, false);
  assert.equal(c.sourcePriority, LYRICS_SOURCE_PRIORITY.indexOf('lrcred'));
  assert.equal(c.preview[0].text, 'Paper boats drift downtown');
  assert.equal(calls.filter((x) => x.url.includes('/search.json')).length, 1, '不跟著每個查詢組合各問一次');
});

function stubWaterfall(results) {
  const order = [];
  const names = { betterlyrics: 'searchBetterLyrics', paxsenix: 'searchPaxsenix', kugou: 'searchKugou', qqmusic: 'searchQQMusic', lrclib: 'searchLrclib', netease: 'searchNetease' };
  for (const [source, method] of Object.entries(names)) {
    LyricsEngine[method] = async (artist, title, duration, options) => {
      const label = source + (options && options.wordOnly ? ':word' : '');
      order.push(label);
      return results[label] || null;
    };
  }
  return order;
}
const KRC = (source) => ({ lyrics: '[00:01.00]<900>甲<0,900>\n[00:02.00]<900>乙<0,900>\n[00:03.00]<900>丙<0,900>', type: 'krc', source });
const LRC = (source) => ({ lyrics: '[00:01.00]甲\n[00:02.00]乙\n[00:03.00]丙', type: 'lrc', source });

test('自動抓取：前面的來源有逐字歌詞時，結果與順序完全不變，也不問 lrc.red', async () => {
  for (const [label, source] of [['betterlyrics', 'betterlyrics'], ['kugou', 'kugou'], ['netease:word', 'netease']]) {
    reset();
    const order = stubWaterfall({ [label]: KRC(source) });
    const result = await LyricsEngine.search('Fixture Band', `Word Song ${label}`, 200, false);
    assert.equal(result.source, source);
    assert.equal(calls.length, 0, '沒有任何 lrc.red 請求');
    assert.ok(!order.includes('lrcred'));
  }
});

test('自動抓取：前面只有逐句時問 lrc.red；它有逐字就取代，沒有或只有逐句就照舊', async () => {
  reset();
  stubWaterfall({ lrclib: LRC('lrclib') });
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'word-duet.ttml' } });
  const upgraded = await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  assert.equal(upgraded.source, 'lrcred');
  assert.equal(upgraded.type, 'krc');
  assert.equal(upgraded.parsedLyrics.length, 4);

  reset();
  stubWaterfall({ kugou: LRC('kugou') });
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'line-only.ttml' } });
  const kept = await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  assert.equal(kept.source, 'kugou', 'lrc.red 只有逐句時，用前面原本的逐句');

  reset();
  stubWaterfall({});
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'line-only.ttml' } });
  const onlyLine = await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  assert.equal(onlyLine.source, 'lrcred', '其他都沒有時，lrc.red 的逐句也比沒有好');
  assert.equal(onlyLine.type, 'lrc');

  reset();
  const order = stubWaterfall({ lrclib: LRC('lrclib') });
  route = lrcredServer({ status: 503 });
  await LyricsEngine.lookupLrcRed(variantsOf('x', 'y'), 1);
  calls.length = 0;
  const cooled = await LyricsEngine.search(SONG.artist, 'Cooling Song', SONG.duration, false);
  assert.equal(cooled.source, 'lrclib', 'lrc.red 冷卻中：照舊用逐句，不等它');
  assert.equal(calls.length, 0);
  assert.ok(order.includes('lrclib'));
});

function versionTimingFixture({ wordDuration, lineDuration, wordTimes, lineTimes = [12, 81, 157, 225], lineOffset = 0 }) {
  const title = 'Paper Boats';
  const artist = 'Fixture Band';
  const phrases = ['Paper boats', 'Neon puddles', 'Tiny lanterns', 'Evening echoes'];
  const stamp = (seconds) => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  const lrc = (lineOffset ? `[offset:${lineOffset}]\n` : '')
    + lineTimes.map((t, i) => `[${stamp(t)}.00]${phrases[i]}`).join('\n');
  const ttml = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:lrc="http://lrc.red/lyric-ttml-internal" lrc:timing="Word"><body><div>'
    + wordTimes.map((t, i) => {
      const [first, second] = phrases[i].split(' ');
      return `<p begin="${t}.0s" end="${t + 2}.0s"><span begin="${t}.0s" end="${t + 1}.0s">${first}</span> <span begin="${t + 1}.0s" end="${t + 2}.0s">${second}</span></p>`;
    }).join('') + '</div></body></tt>';
  const isrc = 'ZZX012600010';
  route = (url) => {
    const u = new URL(url);
    if (u.hostname === 'mobileservice.kugou.com') return response(200, { data: { info: [] } });
    if (u.hostname === 'lyrics.kugou.com' && u.pathname === '/search') {
      return response(200, { candidates: lineDuration === null ? [] : [{ id: 'fixture', accesskey: 'fixture', singer: artist, song: title, duration: lineDuration * 1000 }] });
    }
    if (u.hostname === 'lyrics.kugou.com' && u.pathname === '/download') {
      return response(200, { content: 'AA==', lrccontent: Buffer.from(lrc).toString('base64') });
    }
    if (u.hostname === 'lrc.red' && u.pathname === '/search.json') return response(200, { hits: [{ isrc, title, artist, ...(wordDuration === null ? {} : { duration: wordDuration }) }] });
    if (u.hostname === 'lrc.red' && u.pathname === `/s/${isrc}.ttml`) return response(200, ttml);
    throw new Error('unexpected fixture route');
  };
}

test('自動抓取保留時長吻合的逐句版，較短剪輯的逐字版仍可手動預覽', async (t) => {
  reset();
  stubWaterfall({});
  t.mock.method(LyricsEngine, 'searchKugou', realSearchKugou);
  versionTimingFixture({ wordDuration: 192, lineDuration: 240, wordTimes: [12, 75, 134, 177] });
  const { artist, title } = SONG;
  const selected = await LyricsEngine.search(artist, title, 240, false);
  assert.deepEqual([selected.source, selected.type, selected.durationVerified], ['kugou', 'lrc', true]);
  assert.deepEqual(selected.parsedLyrics.map(line => line.time), [12000, 81000, 157000, 225000]);

  const requestCount = calls.length;
  assert.equal((await LyricsEngine.search(artist, title, 240, false)).source, 'kugou');
  assert.equal(calls.length, requestCount, '快取應保存自動選到的版本');

  const candidates = await LyricsEngine.searchAllSources(artist, title, 240);
  assert.equal(candidates.find(x => x.source === 'kugou').preview[1].time, 81000);
  const word = candidates.find(x => x.source === 'lrcred');
  assert.equal(word.preview[1].time, 75000);
  assert.equal(word.type, 'krc');
  assert.equal(word.sourceUrl, 'https://lrc.red/s/ZZX012600010');
});

test('時長吻合、未知、沒有可靠逐句版時仍可自動升級；同錄音加長尾且句首吻合時仍用逐字版', async (t) => {
  const { artist, title } = SONG;
  const sungTimes = [12, 81, 137, 179];
  for (const [wordDuration, lineDuration, want, durationVerified] of [
    [235, 240, 'lrcred', true],    // 仍在 ±5 秒內
    [null, 240, 'lrcred', undefined], // 未知不是不吻合
    [192, null, 'lrcred', false], // 沒有逐句備援
    [192, 230, 'lrcred', false],  // 逐句版也沒有吻合時長
    [192, 240, 'lrcred', false],  // 同一個演唱，影片加了 48 秒片尾
  ]) {
    reset();
    stubWaterfall({});
    const mock = t.mock.method(LyricsEngine, 'searchKugou', realSearchKugou);
    versionTimingFixture({ wordDuration, lineDuration, wordTimes: sungTimes, lineTimes: sungTimes });
    try {
      const selected = await LyricsEngine.search(artist, title, 240, false);
      assert.deepEqual([selected.source, selected.durationVerified], [want, durationVerified], `${wordDuration}/${lineDuration}`);
      assert.deepEqual(selected.parsedLyrics.map(line => line.time), sungTimes.map(x => x * 1000));
    } finally {
      mock.mock.restore();
    }
  }
});

test('同錄音的逐句偏移按播放端語意比較；偏移沒有套用時不會誤判一致', async (t) => {
  reset();
  stubWaterfall({});
  t.mock.method(LyricsEngine, 'searchKugou', realSearchKugou);
  const wordTimes = [12, 81, 137, 179];
  versionTimingFixture({ wordDuration: 192, lineDuration: 240, wordTimes, lineTimes: wordTimes.map(x => x + 2), lineOffset: 2000 });
  const result = await LyricsEngine.search(SONG.artist, SONG.title, 240, false);
  assert.equal(result.source, 'lrcred');
  assert.deepEqual(result.parsedLyrics.map(x => x.time), wordTimes.map(x => x * 1000));
});

test('只標示時長吻合但沒有可用時間軸的逐句版不會擋掉逐字備援', async () => {
  reset();
  stubWaterfall({ lrclib: { lyrics: '[ar:Fixture Band]\n[timestamp missing] Paper boats', source: 'lrclib', type: 'lrc', durationVerified: true } });
  versionTimingFixture({ wordDuration: 192, lineDuration: null, wordTimes: [12, 81, 137, 179] });
  const result = await LyricsEngine.search(SONG.artist, SONG.title, 240, false);
  assert.equal(result.source, 'lrcred');
  assert.equal(result.parsedLyrics.length, 4);
});

test('lrc.red 冷卻時存下的逐句結果，冷卻結束後會重新查一次；問過的就照常快取', async () => {
  reset();
  stubWaterfall({ lrclib: LRC('lrclib') });
  route = lrcredServer({ status: 503 });
  await LyricsEngine.lookupLrcRed(variantsOf('x', 'y'), 1);
  await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  clock.now += 11 * 60 * 1000;
  calls.length = 0;
  route = lrcredServer({ searches: { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' }, ttml: { ZZX012600002: 'word-duet.ttml' } });
  const again = await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  assert.equal(again.source, 'lrcred');
  calls.length = 0;
  const cached = await LyricsEngine.search(SONG.artist, SONG.title, SONG.duration, false);
  assert.equal(cached, again);
  assert.equal(calls.length, 0);
});

test('Electron 殼只放行 lrc.red 首頁與歌曲頁交給系統瀏覽器', () => {
  const { isLrcRedCreditUrl } = require('../electron/shell');
  assert.ok(isLrcRedCreditUrl('https://lrc.red/'));
  assert.ok(isLrcRedCreditUrl('https://lrc.red'));
  assert.ok(isLrcRedCreditUrl('https://lrc.red/s/ZZX012600002'));
  for (const bad of ['http://lrc.red/', 'https://lrc.red.evil.example/', 'https://lrc.red/s/ZZX012600002.ttml', 'https://lrc.red/search.json?q=a', 'https://user@lrc.red/', 'https://lrc.red/s/../x', 'javascript:alert(1)']) {
    assert.ok(!isLrcRedCreditUrl(bad), bad);
  }
});

test('面板：選擇器的來源名稱是連結、準備區有出處那一行、OBS 頁面沒有', () => {
  const extras = fs.readFileSync(path.join(__dirname, '../public/js/lyric-extras.js'), 'utf8');
  assert.ok(extras.includes('candidate-source-link') && extras.includes("candidate.source !== 'lrcred'"));
  assert.ok(extras.includes("event.stopPropagation()"), '點連結不能順便套用歌詞');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<p id="live-prep-lyrics-credit"[^>]*hidden><span data-i18n="lyrics.creditLabel">歌詞來源：<\/span><a [^>]*href="https:\/\/lrc\.red"[^>]*target="_blank" rel="noopener noreferrer"/);
  const prep = fs.readFileSync(path.join(__dirname, '../public/js/live-prep.js'), 'utf8');
  assert.ok(prep.includes("track.lyricsSource === 'lrcred'"));
  for (const page of ['display.html', 'setlist.html']) {
    assert.ok(!fs.readFileSync(path.join(__dirname, '../public', page), 'utf8').includes('lrc.red'), `${page} 不顯示出處（本次不動 OBS 畫面）`);
  }
  const i18n = require('../public/js/i18n');
  for (const locale of i18n.LOCALES) {
    assert.ok(i18n.catalogs[locale]['lyrics.creditLabel'] && i18n.catalogs[locale]['lyrics.creditOpen'].includes('lrc.red'));
  }
});

test('清單摘要只對需要註明出處的來源帶 lyricsSource', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server/state/app-state.js'), 'utf8');
  assert.ok(source.includes("const CREDITED_LYRIC_SOURCES = new Set(['lrcred']);"));
  assert.ok(source.includes('...(CREDITED_LYRIC_SOURCES.has(track.lyricsSource) ? { lyricsSource: track.lyricsSource } : {}),'));
});

test('lrc.red rejects wrong recordings and respects independent search and TTML budgets across candidate permutations', async () => {
  const ids = ['ZZZ062600001', 'ZZZ062600002', 'ZZZ062600003', 'ZZZ062600004'];
  const artist = 'Fixture Band';
  const title = 'Paper Boats';
  for (let i = 0; i < 12; i++) {
    reset();
    const duration = 166 + i * 11;
    const suitable = { artist, title, duration };
    const hits = [
      { isrc: ids[0], ...suitable },
      { isrc: ids[1], ...suitable, title: title + ' (Live)' },
      { isrc: ids[2], ...suitable, artist: 'Different Band', duration: duration + 28 },
      { isrc: ids[3], ...suitable, duration: duration + 18 },
      { isrc: 'invalid', ...suitable },
    ];
    let firstAttempt = true;
    route = (input) => {
      const url = new URL(input);
      if (url.pathname === '/search.json') {
        const rotation = i % hits.length;
        if (i % 3 === 0 && firstAttempt) { firstAttempt = false; return response(200, { hits: [] }); }
        return response(200, { hits: [...hits.slice(rotation), ...hits.slice(0, rotation)] });
      }
      assert.equal(url.pathname, '/s/' + ids[0] + '.ttml');
      return response(200, fixture(i % 2 ? 'word-duet.ttml' : 'line-only.ttml'));
    };
    const variants = [{ artist, title }, ...Array.from({ length: 6 }, (_, n) => ({ artist, title: title + ' alias ' + n }))];
    const picked = await LyricsEngine.lookupLrcRed(variants, duration);
    assert.equal(picked.source, 'lrcred');
    assert.equal(picked.sourceRef, ids[0]);
    assert.equal(picked.sourceUrl, 'https://lrc.red/s/' + ids[0]);
    assert.equal(picked.type, i % 2 ? 'krc' : 'lrc');
    assert.equal(calls.filter(({ url }) => new URL(url).pathname === '/search.json').length, i % 3 === 0 ? 2 : 1);
    assert.equal(calls.filter(({ url }) => url.includes('.ttml')).length, 1);

    reset();
    let q = 0;
    route = (input) => {
      const url = new URL(input);
      if (url.pathname === '/search.json') {
        const pass = q++;
        return response(200, { hits: Array.from({ length: i % 2 ? i % 4 + 2 : 0 }, (_, n) => ({
          ...suitable, isrc: 'ZZZ0626' + String(10000 + pass * 100 + n),
        })) });
      }
      return response(200, fixture('untimed.ttml'));
    };
    assert.equal(await LyricsEngine.lookupLrcRed(variants, duration), null);
    if (i % 2) assert.ok(q >= 1 && q <= 3);
    else assert.equal(q, 3);
    assert.equal(calls.filter(({ url }) => url.includes('.ttml')).length, i % 2 ? 2 : 0);
    assert.ok(calls.slice(1).every(({ at }, k) => at - calls[k].at >= 1000));
  }
});

test('candidate credit links stay on the lrc.red song page or homepage and can be opened without applying lyrics', () => {
  const vm = require('node:vm');
  const { isLrcRedCreditUrl } = require('../electron/shell');
  const source = fs.readFileSync(path.join(__dirname, '../public/js/lyric-extras.js'), 'utf8');
  const start = source.indexOf('  function buildCandidateEl(');
  const end = source.indexOf('  function applyCandidate(', start);
  assert.ok(start >= 0 && end > start);
  const applied = [];
  function card() {
    const click = new Map();
    const model = {
      classList: { add() {} },
      addEventListener: (name, handler) => click.set(name, handler),
      querySelector: () => model.innerHTML.includes('candidate-source-link') ? {
        addEventListener: (name, handler) => click.set('link:' + name, handler),
      } : null,
      click,
    };
    return model;
  }
  const build = vm.runInNewContext(source.slice(start, end) + '\nbuildCandidateEl', {
    document: { createElement: card }, window: {}, applyCandidate: (candidate) => applied.push(candidate),
    escapeHtml: (text) => String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
  });
  const body = { querySelectorAll: () => [] };
  for (let i = 0; i < 24; i++) {
    const ref = 'ZZZ0626' + String(20000 + i);
    const canonical = 'https://lrc.red/s/' + ref;
    const sourceUrl = [canonical, canonical + '?x=1', 'https://example.test/s/' + ref, '', canonical + '.ttml'][i % 5];
    const c = { source: i % 4 ? 'lrcred' : 'qqmusic', sourceLabel: i % 4 ? 'lrc.red' : 'QQ', sourceUrl, lineCount: 4, preview: [] };
    const view = build(body, c);
    if (c.source === 'lrcred') {
      const href = view.innerHTML.match(/href="([^"]+)"/)?.[1];
      assert.equal(href, sourceUrl === canonical ? canonical : 'https://lrc.red');
      assert.equal(isLrcRedCreditUrl(href), true);
      assert.match(view.innerHTML, /target="_blank" rel="noopener noreferrer"/);
      let stopped = false;
      const before = applied.length;
      view.click.get('link:click')({ stopPropagation() { stopped = true; } });
      assert.equal(stopped, true);
      assert.equal(applied.length, before);
    } else {
      assert.doesNotMatch(view.innerHTML, /<a\b/);
    }
    view.click.get('click')();
    assert.equal(applied.at(-1), c);
  }
});

test('逐字 TTML 的 begin＋dur：搜尋結果與同起迄的 end 寫法一致，不遺失長音', async () => {
  reset();
  const make = (one, two) => '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:lrc="urn:fixture" lrc:timing="Word"><body><div>'
    + '<p begin="0s" end="4s"><span begin="0.1s" ' + one + '>藍</span><span begin="1.5s" ' + two + '>海</span></p>'
    + '<p begin="5s" end="7s"><span begin="5s" end="6s">朝</span><span begin="6s" end="7s">光</span></p>'
    + '<p begin="8s" end="12s"><span begin="8s" end="10s">流</span><span begin="10s" end="12s">星</span></p></div></body></tt>';
  const source = make('dur="800ms"', 'dur="1.75s"');
  route = (url) => new URL(url).pathname === '/search.json'
    ? response(200, fixture('search-wrong-version-first.json')) : response(200, source);
  const result = await LyricsEngine.lookupLrcRed(variantsOf(SONG.artist, SONG.title), SONG.duration);
  assert.equal(result?.type, 'krc');
  const parse = xml => LyricsEngine.parseKrc(lrcredModule.lrcredTtmlToLyrics(xml).lyrics);
  const resultLines = LyricsEngine.parseKrc(result.lyrics);
  assert.deepEqual(resultLines, parse(make('end="0.9s"', 'end="3.25s"')));
  assert.deepEqual(resultLines[0].words.map(w => [w.start, w.duration]), [[100, 800], [1500, 1750]]);
  assert.deepEqual(parse(make('data-dur="4s"', 'title=\'dur="1s"\'')).at(0).words.map(w => w.duration), [0, 0]);
  assert.deepEqual(parse(make('dur="3s" end="0.6s"', 'dur="8s"')).at(0).words.map(w => w.duration), [500, 2500]);
  assert.deepEqual(parse(make('', 'dur="0ms"'))[0].words.map(w => w.duration), [0, 0]);
  assert.equal(lrcredModule.lrcredTtmlToLyrics(make('dur="oops"', 'dur="1s"')), null);
  const shifted = (attrs) => make(...attrs).replace('begin="0s" end="4s"', 'begin="1s" end="5s"')
    .replace('begin="0.1s"', 'begin="1.1s"').replace('begin="1.5s"', 'begin="2.5s"');
  assert.deepEqual(parse(shifted(['dur="800ms"', 'dur="1.75s"'])),
    parse(shifted(['end="1.9s"', 'end="4.25s"'])));
});

test('line conversion does not invent an end or emit an ambiguous marker for overlapping or same-time cues', () => {
  const source = fixture('line-only.ttml')
    .replace('begin="2.000" end="4.000"', 'begin="2.000"')
    .replace('begin="4.500" end="6.500"', 'begin="4.500" end="8.000"')
    .replace('begin="7.000" end="9.000"', 'begin="4.500" end="9.000"');
  const out = lrcredModule.lrcredTtmlToLyrics(source, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  assert.equal(out.type, 'lrc');
  assert.deepEqual(out.lyrics.split('\n').filter(line => /^\[[^[]+\]$/.test(line)), ['[00:12.00]']);
  const annotation = fixture('line-only.ttml').replace('begin="2.000" end="4.000"', 'begin="2.000" data-end="4.000"');
  const annotationOut = lrcredModule.lrcredTtmlToLyrics(annotation, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  assert.equal(LyricsEngine.parseLrc(annotationOut.lyrics)[0].duration, undefined);
  const longOverlap = fixture('line-only.ttml').replace('begin="2.000" end="4.000"', 'begin="2.000" end="10.000"');
  const overlapOut = lrcredModule.lrcredTtmlToLyrics(longOverlap, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  assert.ok(!overlapOut.lyrics.split('\n').some(line => /^\[[^[]+\]$/.test(line)),
    '一個早開始的長 cue 若跨過數個後續 cue，不應用空標記截斷它們');
  const touching = fixture('line-only.ttml').replace('begin="2.000" end="4.000"', 'begin="2.000" end="4.500"');
  const touchingOut = lrcredModule.lrcredTtmlToLyrics(touching, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  assert.equal(LyricsEngine.parseLrc(touchingOut.lyrics)[0].duration, undefined);
  assert.equal(LyricsEngine.parseLrc(touchingOut.lyrics)[1].duration, 2000);
  const nonOverlapping = fixture('line-only.ttml')
    .replace('begin="2.000" end="4.000"', 'begin="2.000" dur="2.000s"')
    .replace('begin="4.500" end="6.500"', 'begin="34.500" end="36.500"')
    .replace('begin="7.000" end="9.000"', 'begin="37.000" end="39.000"')
    .replace('begin="9.500" end="12.000"', 'begin="39.500" end="42.000"');
  const gap = lrcredModule.lrcredTtmlToLyrics(nonOverlapping, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  assert.equal(LyricsEngine.parseLrc(gap.lyrics)[0].duration, 2000);
  assert(gap.lyrics.includes('[00:04.00]\n[00:34.50]'));
});

test('editing line-only lyrics preserves an explicit interlude boundary without adding rows or removing translation', () => {
  const WordTiming = require('../public/js/lyric-word-timing');
  const sr = fixture('line-only.ttml');
  const lyric = lrcredModule.lrcredTtmlToLyrics(sr, { parseKrc: (text) => LyricsEngine.parseKrc(text) });
  const rows = WordTiming.createRows(LyricsEngine.parseLrc(lyric.lyrics));
  rows[0].line = WordTiming.applyTextEdit(rows[0].line, 'ひだまりの窓辺！').line;
  const edit = WordTiming.buildRawLyrics(WordTiming.rowsForApply(rows).lines,
    { originalRaw: lyric.lyrics, originalType: lyric.type });
  const reparsed = LyricsEngine.parseLrc(edit.lyrics);
  assert.equal(edit.lyricsType, 'lrc');
  assert.equal(reparsed[0].duration, 2000);
  assert.equal(reparsed[0].text, 'ひだまりの窓辺！');
  assert.equal(reparsed[1].translation, 'The kettle sings');
  assert.equal(reparsed.length, 4);
});

test('a missing or malformed first TTML end cannot invalidate later explicit LRC end markers', () => {
  const stock = fixture('line-only.ttml');
  const convert = text => lrcredModule.lrcredTtmlToLyrics(text, { parseKrc: LyricsEngine.parseKrc });
  const missing = stock.replace('begin="2.000" end="4.000"', 'begin="2.000" end=""');
  assert.deepEqual(LyricsEngine.parseLrc(convert(missing).lyrics).map(line => line.duration),
    [undefined, 2000, 2000, 2500]);
  for (const malformed of [`end="4.000'bad"`, `dur="2.000s'bad"`]) {
    // These are well-formed XML attributes, but the legacy time preflight can
    // see only the valid prefix before the apostrophe. The main KRC parse
    // does not recover that first line; the later valid end times must survive.
    const source = stock.replace('begin="2.000" end="4.000"', 'begin="2.000" ' + malformed);
    const result = convert(source);
    assert.equal(result.type, 'lrc');
    assert(!result.lyrics.includes('[00:04.00]'));
    assert.deepEqual(LyricsEngine.parseLrc(result.lyrics).map(line => [line.time, line.duration]),
      [[4500, 2000], [7000, 2000], [9500, 2500]]);
  }
  assert.equal(convert(stock.replace('end="4.000"', 'end="not-a-time"')), null,
    'keep the established validation failure for an entirely unreadable timing value');
});
