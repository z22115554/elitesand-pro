'use strict';
// 歌詞來源：BetterLyrics 與 Apple Music 同時問，順位不變。
const test = require('node:test');
const assert = require('node:assert/strict');
const { LyricsEngine } = require('../server/services/lyrics-engine');

const KRC = '[00:01.00]<900>第一句<0,900>\n[00:02.00]<900>第二句<0,900>\n[00:03.00]<900>第三句<0,900>\n[00:04.00]<900>第四句<0,900>';
const nextTurn = () => new Promise(setImmediate);

function stubSources(t, { better, apple, betterWait, appleWait }) {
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
  for (const [name, fn] of Object.entries(fakes)) t.mock.method(LyricsEngine, name, fn);
  LyricsEngine.resetProviderHealth();
  return calls;
}

const search = (title) => LyricsEngine._searchUncached('某歌手', title, 0, false, `某歌手 ${title}`, `prefetch-test-${title}-${Math.random()}`, -1);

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
