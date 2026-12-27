'use strict';
// 歌詞來源可以先問順位靠後的備援，最後仍依原順位選詞。
const test = require('node:test');
const assert = require('node:assert/strict');
const { LyricsEngine } = require('../server/services/lyrics-engine');

const KRC = '[00:01.00]<900>第一句<0,900>\n[00:02.00]<900>第二句<0,900>\n[00:03.00]<900>第三句<0,900>\n[00:04.00]<900>第四句<0,900>';
const nextTurn = () => new Promise(setImmediate);

function stubSources(t, { better, apple, betterWait, appleWait }, engine = LyricsEngine) {
  const calls = [];
  const fakes = {
    searchBetterLyrics: async () => { calls.push('betterlyrics'); await betterWait; return better; },
    searchPaxsenix: async () => { calls.push('paxsenix'); await appleWait; return apple; },
    searchKugou: async () => { calls.push('kugou'); return null; },
    searchQQMusic: async () => { calls.push('qqmusic'); return null; },
    searchLrclib: async () => { calls.push('lrclib'); return null; },
    searchNetease: async () => { calls.push('netease'); return null; },
    lookupLrcRed: async () => { calls.push('lrcred'); return null; },
  };
  for (const [name, fn] of Object.entries(fakes)) t.mock.method(engine, name, fn);
  engine.resetProviderHealth();
  engine.clearCache();
  return calls;
}

const search = (title) => LyricsEngine.search('某歌手', title, 0, false);

test('BetterLyrics 沒有時，不用排隊等它：Apple Music 同時開始問', async (t) => {
  const gate = Promise.withResolvers();
  const calls = stubSources(t, {
    better: null, apple: { lyrics: KRC, type: 'krc', source: 'paxsenix' },
    betterWait: gate.promise, appleWait: gate.promise,
  });
  const pending = search('同时问');
  try {
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix'], '兩個來源在任一個回覆前都已開始');
  } finally {
    gate.resolve();
    await pending;
  }
  const result = await pending;
  assert.equal(result.source, 'paxsenix');
  assert.ok(!calls.includes('kugou'), 'Apple Music 有結果就不往下問');
});

test('BetterLyrics 有結果時照樣優先用它', async (t) => {
  const better = Promise.withResolvers();
  const apple = Promise.withResolvers();
  const calls = stubSources(t, {
    better: { lyrics: KRC.replace(/第/g, '甲'), type: 'krc', source: 'betterlyrics' },
    apple: { lyrics: KRC, type: 'krc', source: 'paxsenix' },
    betterWait: better.promise, appleWait: apple.promise,
  });
  let settled = false;
  const pending = search('优先').then((result) => { settled = true; return result; });
  try {
    apple.resolve();
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix']);
    assert.equal(settled, false, '較先回覆的 Apple Music 不得搶走優先順位');
  } finally {
    better.resolve();
    await pending;
  }
  const result = await pending;
  assert.equal(result.source, 'betterlyrics');
  assert.equal(result.parsedLyrics[0].text, '甲一句');
});

test('兩個都沒有時照原順序往下問', async (t) => {
  const calls = stubSources(t, { better: null, apple: null });
  assert.equal(await search('都没有'), null);
  assert.deepEqual(calls.filter((c, i) => calls.indexOf(c) === i).slice(0, 4), ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic']);
});

// 網易雲等來源對純音樂回「此歌曲为没有填词的纯音乐，请您欣赏」當歌詞：解析時被洗掉、OBS 不顯示，
// 但存下來面板會以為這首有歌詞（掛「逐句歌詞」）。要當成沒找到、繼續問下一個來源。
test('只回「純音樂」佔位文字的來源當成沒找到，改用下一個來源', async (t) => {
  const calls = stubSources(t, { better: null, apple: null });
  t.mock.method(LyricsEngine, 'searchKugou', async () => {
    calls.push('kugou');
    return { lyrics: '[00:00.00] 作词 : 无\n[00:01.00] 作曲 : 某人\n[00:05.00]此歌曲为没有填词的纯音乐，请您欣赏', type: 'lrc', source: 'kugou' };
  });
  t.mock.method(LyricsEngine, 'searchQQMusic', async () => { calls.push('qqmusic'); return { lyrics: KRC, type: 'krc', source: 'qqmusic' }; });
  const result = await search('纯音乐占位');
  assert.equal(result.source, 'qqmusic');
});

test('全部來源都只有佔位文字時，結果是沒有歌詞', async (t) => {
  stubSources(t, { better: null, apple: null });
  t.mock.method(LyricsEngine, 'searchNetease', async () => ({ lyrics: '[00:00.00]纯音乐，请欣赏', type: 'lrc', source: 'netease' }));
  assert.equal(await search('全是占位'), null);
});

test('佔位判斷不誤傷：有正文的歌詞、沒有佔位行的怪格式都不算', () => {
  assert.equal(LyricsEngine.isNoLyricsPlaceholder('[00:01.00]纯音乐\n[00:05.00]我愛你\n[00:08.00]你愛我', 'lrc'), false);
  assert.equal(LyricsEngine.isNoLyricsPlaceholder('hello world', 'lrc'), false);
  assert.equal(LyricsEngine.isNoLyricsPlaceholder('此歌曲為沒有填詞的純音樂', 'txt'), true);
});


const KUGOU_HIT = { lyrics: KRC.replace(/第/g, '甲'), type: 'krc', source: 'kugou' };
const QQ_HIT = { lyrics: KRC, type: 'krc', source: 'qqmusic' };

test('酷狗慢時先問同一組歌手和歌名，QQ 先回也不能搶先選定', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = stubSources(t, {});
  const kugou = Promise.withResolvers();
  const requests = [];
  t.mock.method(LyricsEngine, 'searchKugou', (...args) => {
    calls.push('kugou');
    requests.push(args);
    return kugou.promise;
  });
  t.mock.method(LyricsEngine, 'searchQQMusic', async (...args) => {
    calls.push('qqmusic');
    requests.push(args);
    return QQ_HIT;
  });
  let selected = false;
  const pending = search('慢速同組後備').then((result) => { selected = true; return result; });
  try {
    await nextTurn();
    t.mock.timers.tick(299);
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou']);
    t.mock.timers.tick(1);
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic']);
    assert.deepEqual(requests, [['某歌手', '慢速同組後備', 0], ['某歌手', '慢速同組後備', 0]]);
    assert.equal(selected, false);
    kugou.resolve(KUGOU_HIT);
    assert.equal((await pending).source, 'kugou');
    assert.equal(calls.includes('lrcred'), false);
  } finally {
    kugou.resolve(null);
    await pending;
  }
});

test('酷狗快速命中時，計時到期後也不多問 QQ 或 lrc.red', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = stubSources(t, {});
  const kugou = Promise.withResolvers();
  t.mock.method(LyricsEngine, 'searchKugou', () => { calls.push('kugou'); return kugou.promise; });
  const pending = search('快速命中後不補問');
  await nextTurn();
  t.mock.timers.tick(200);
  kugou.resolve(KUGOU_HIT);
  assert.equal((await pending).source, 'kugou');
  t.mock.timers.tick(150);
  await nextTurn();
  assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou']);
  assert.equal(LyricsEngine.getProviderHealth().find(({ name }) => name === 'qqmusic').attempts, 0);
});

test('酷狗慢回失敗後沿用已完成的 QQ，也保留來源健康狀態', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = stubSources(t, {});
  const kugou = Promise.withResolvers();
  t.mock.method(LyricsEngine, 'searchKugou', () => { calls.push('kugou'); return kugou.promise; });
  t.mock.method(LyricsEngine, 'searchQQMusic', async () => { calls.push('qqmusic'); return QQ_HIT; });
  const pending = search('慢速來源失敗');
  try {
    await nextTurn();
    t.mock.timers.tick(300);
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic']);
    kugou.reject(new Error('offline fixture'));
    assert.equal((await pending).source, 'qqmusic');
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic']);
    const health = LyricsEngine.getProviderHealth();
    assert.equal(health.find(({ name }) => name === 'kugou').failures, 1);
    assert.equal(health.find(({ name }) => name === 'qqmusic').successes, 1);
  } finally {
    kugou.resolve(null);
    await pending;
  }
});

test('前一個來源逾時但底層仍未結束時，不再啟動第三個查詢', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const apple = Promise.withResolvers();
  const kugou = Promise.withResolvers();
  const calls = stubSources(t, { appleWait: apple.promise });
  t.mock.method(LyricsEngine, 'searchKugou', () => { calls.push('kugou'); return kugou.promise; });
  const pending = search('還有前一來源未結束');
  try {
    await nextTurn();
    t.mock.timers.tick(7000);
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou']);
    t.mock.timers.tick(350);
    await nextTurn();
    assert.deepEqual(calls, ['betterlyrics', 'paxsenix', 'kugou']);
    kugou.resolve(KUGOU_HIT);
    assert.equal((await pending).source, 'kugou');
  } finally {
    apple.resolve(null);
    kugou.resolve(null);
    await pending;
  }
});

test('QQ 延遲備援仍用本來的版本比對，同名翻唱未通過就不抓歌詞', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { createRequire } = require('node:module');
  const { readFileSync } = require('node:fs');
  const { runInNewContext } = require('node:vm');
  const filename = require.resolve('../server/services/lyrics-engine');
  const realRequire = createRequire(filename);
  const module = { exports: {} };
  const requests = [];
  const log = { info() {}, warn() {}, perf() {} };
  const mocks = {
    '../utils/helpers': { async fetchWithTimeout(url) {
      requests.push(url);
      if (!url.includes('search_for_qq_cp')) throw new Error('unexpected request in offline fixture');
      return { ok: true, json: async () => ({ data: { song: { list: [{
        songname: 'Synthetic Song (Live Cover)', singer: [{ name: 'Unrelated Performer' }],
        interval: 310, songid: 999, songmid: 'synthetic-cover',
      }] } } }) };
    } },
    '../utils/logger': { createLogger: () => log },
    './json-store': { createJsonStore: () => ({ load: () => [], save() {} }) },
    './usage-telemetry': { recordLyricSource() {}, recordOutcome() {} },
    '../utils/exit-hooks': { onExit() {} },
  };
  runInNewContext(readFileSync(filename, 'utf8'), {
    module, process, Buffer, URL, URLSearchParams, setTimeout, clearTimeout,
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : realRequire(name),
  }, { filename });
  const { LyricsEngine: offlineEngine } = module.exports;
  const originalQQ = offlineEngine.searchQQMusic;
  const calls = stubSources(t, {}, offlineEngine);
  const kugou = Promise.withResolvers();
  t.mock.method(offlineEngine, 'searchKugou', () => { calls.push('kugou'); return kugou.promise; });
  t.mock.method(offlineEngine, 'searchQQMusic', (...args) => originalQQ.call(offlineEngine, ...args));
  t.mock.method(offlineEngine, 'searchLrclib', async () => ({ lyrics: '[00:01.00]Synthetic lyric', type: 'lrc', source: 'lrclib' }));
  const pending = offlineEngine.search('Synthetic Artist', 'Synthetic Song', 180, false);
  try {
    await nextTurn();
    t.mock.timers.tick(300);
    await nextTurn();
    assert.equal(requests.length, 1);
    assert.equal(offlineEngine.getProviderHealth().find(({ name }) => name === 'qqmusic').misses, 1);
    assert.equal(calls.includes('lrcred'), false);
    kugou.resolve(null);
    assert.equal((await pending).source, 'lrclib');
    assert.equal(requests.length, 1);
    assert.equal(calls.filter((name) => name === 'lrcred').length, 1);
  } finally {
    kugou.resolve(null);
    await pending;
  }
});
