'use strict';
// 換歌詞選擇器「邊查邊交」：各來源同時問、誰先回來先交。全部離線：來源換成假的，lrc.red 用假網路＋假時鐘。
// 也鎖住自動抓取（匯入／播放清單／批次）的順序與次數完全沒變。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

process.env.ELITESAND_DATA_DIR = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'elitesand-picker-progressive-'));
process.on('exit', () => { try { fs.rmSync(process.env.ELITESAND_DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ } });

const unhandled = [];
process.on('unhandledRejection', (reason) => unhandled.push(reason));

const FIXTURES = path.join(__dirname, 'fixtures', 'lrcred');
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

const clock = { now: 5_000_000 };
const slept = [];
const calls = [];
let route = () => { throw new Error('unexpected network call'); };
const helpersPath = require.resolve('../server/utils/helpers');
require.cache[helpersPath] = {
  id: helpersPath, filename: helpersPath, loaded: true,
  exports: {
    delay: async () => {},
    fetchWithTimeout: async (url, options = {}, timeout) => {
      calls.push({ url, at: clock.now, timeout });
      return route(url, options);
    },
  },
};
const lrcredModule = require('../server/services/lrcred-client');
const realCreate = lrcredModule.createLrcRedClient;
lrcredModule.createLrcRedClient = (deps) => realCreate({
  ...deps,
  now: () => clock.now,
  sleep: async (ms) => { slept.push(ms); const target = clock.now + ms; await Promise.resolve(); clock.now = Math.max(clock.now, target); },
});
const { LyricsEngine, lrcredClient } = require('../server/services/lyrics-engine');

function response(status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: () => null },
    json: async () => JSON.parse(text), text: async () => text,
  };
}
function lrcredServer({ searches = {}, ttml = {} } = {}) {
  return (url) => {
    const u = new URL(url);
    assert.equal(u.hostname, 'lrc.red', `只應該問 lrc.red：${url}`);
    if (u.pathname === '/search.json') {
      const q = u.searchParams.get('q');
      return response(200, searches[q] ? fixture(searches[q]) : fixture('search-empty.json'));
    }
    const m = u.pathname.match(/^\/s\/([A-Z0-9]+)\.ttml$/);
    if (m && ttml[m[1]]) return response(200, fixture(ttml[m[1]]));
    return response(404, 'not found');
  };
}

const METHODS = { betterlyrics: 'searchBetterLyrics', paxsenix: 'searchPaxsenix', kugou: 'searchKugou', qqmusic: 'searchQQMusic', lrclib: 'searchLrclib', netease: 'searchNetease' };
const originals = Object.fromEntries(Object.values(METHODS).map((m) => [m, LyricsEngine[m]]));
test.after(() => { for (const [m, fn] of Object.entries(originals)) LyricsEngine[m] = fn; });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const KRC = '[00:01.00]<900>甲<0,900>\n[00:02.00]<900>乙<0,900>\n[00:03.00]<900>丙<0,900>';
const LRC = '[00:01.00]甲\n[00:02.00]乙\n[00:03.00]丙\n[00:04.00]丁';

/**
 * 每個來源的行為：{ delay, result, error }。order 記下被呼叫的順序（含查詢的歌名與 wordOnly 之類的選項）。
 */
function stubSources(plan) {
  const order = [];
  const finished = new Set();
  for (const [source, method] of Object.entries(METHODS)) {
    LyricsEngine[method] = async (artist, title, duration, options) => {
      order.push(`${source}${options && options.wordOnly ? ':word' : ''}@${title}`);
      const step = plan[source] || {};
      if (step.delay) await wait(step.delay);
      finished.add(source);
      if (step.error) throw new Error(step.error);
      return step.result ? { ...step.result, source } : null;
    };
  }
  return { order, finished };
}

function reset() {
  LyricsEngine.clearCache();
  LyricsEngine.resetProviderHealth();
  lrcredClient.reset();
  calls.length = 0;
  slept.length = 0;
  clock.now += 60 * 60 * 1000;
  route = lrcredServer({});
}

const SONG = { artist: 'Fixture Band', title: 'Paper Boats / 紙船', duration: 4 };
const names = (pending) => (pending || []).map((p) => p.name);

test('快的來源先交、出錯的不擋別人、慢的晚點也會交，最後回傳跟一次交出時完全相同', async () => {
  reset();
  const plan = {
    betterlyrics: { result: { lyrics: KRC, type: 'krc' } },
    kugou: { delay: 150, result: { lyrics: LRC, type: 'lrc' } },
    qqmusic: { delay: 20, error: 'fixture boom' },
  };
  const { finished } = stubSources(plan);
  const updates = [];
  const result = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration, {
    onUpdate: (u) => updates.push({ ...u, kugouDone: finished.has('kugou') }),
  });

  assert.equal(updates[0].status, 'start');
  assert.deepEqual(names(updates[0].pending), ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'lrclib', 'netease', 'lrcred']);

  const firstHit = updates.findIndex((u) => u.candidates.length);
  assert.ok(firstHit > 0);
  assert.equal(updates[firstHit].candidates[0].source, 'betterlyrics');
  assert.equal(updates[firstHit].kugouDone, false, '快的命中在慢的來源回來之前就交出');
  assert.ok(names(updates[firstHit].pending).includes('kugou'), '還在等的來源列在 pending');

  const failures = updates.filter((u) => u.source === 'qqmusic');
  assert.equal(failures.length, 2, '兩個查詢組合各回報一次');
  assert.ok(failures.every((u) => u.status === 'failure' && u.candidates.length === 0));
  const failIndex = updates.indexOf(failures[0]);
  const kugouHit = updates.findIndex((u) => u.source === 'kugou' && u.candidates.length);
  assert.ok(failIndex < kugouHit, '出錯的來源不用等慢的來源');
  assert.equal(updates[kugouHit].candidates[0].type, 'lrc', '慢的來源的命中晚點還是會交');
  assert.equal(updates.filter((u) => u.source === 'kugou' && u.candidates.length).length, 1, '兩個組合同一份歌詞只交一次');

  const last = updates[updates.length - 1];
  assert.deepEqual(last.pending, [], '最後一次更新時已經沒有在等的來源');
  assert.equal(updates.filter((u) => u.status !== 'start').length, 13, '6 個來源 × 2 個組合 ＋ lrc.red 一次');

  reset();
  stubSources(plan);
  const legacy = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration);
  assert.deepEqual(result, legacy, '全部回來後的結果（含排序與 id）跟一次交出時相同');
  assert.deepEqual(result.map((c) => c.source), ['betterlyrics', 'kugou']);
});

test('冷卻中的來源回報 skipped，也不擋別人；lrc.red 冷卻時一開始就標出來', async () => {
  reset();
  stubSources({ lrclib: { result: { lyrics: LRC, type: 'lrc' } } });
  for (let i = 0; i < 3; i += 1) {
    await LyricsEngine.searchAllSources('x', `cool ${i}`, 0, { onUpdate() {} }).catch(() => {});
  }
  // 讓 netease 連續失敗三次進入冷卻
  LyricsEngine.resetProviderHealth();
  LyricsEngine[METHODS.netease] = async () => { throw new Error('down'); };
  for (let i = 0; i < 3; i += 1) await LyricsEngine.searchAllSources('x', `down ${i}`, 0);
  await LyricsEngine.lookupLrcRed([{ artist: 'x', title: 'y' }], 1).catch(() => {});
  route = () => response(503, 'oops');
  await LyricsEngine.lookupLrcRed([{ artist: 'x', title: 'z' }], 1).catch(() => {});
  assert.ok(lrcredClient.coolingDown());
  route = lrcredServer({});
  const updates = [];
  const out = await LyricsEngine.searchAllSources('Fixture Band', 'Cooling', 0, { onUpdate: (u) => updates.push(u) });
  assert.deepEqual(updates[0].skipped, ['lrcred']);
  assert.ok(!names(updates[0].pending).includes('lrcred'));
  assert.equal(updates.find((u) => u.source === 'netease').status, 'skipped');
  assert.deepEqual(out.map((c) => c.source), ['lrclib']);
});

test('中止後不再交任何結果、馬上回來，慢的來源晚到也不會造成未處理的錯誤', async () => {
  reset();
  stubSources({
    betterlyrics: { result: { lyrics: KRC, type: 'krc' } },
    kugou: { delay: 120, result: { lyrics: LRC, type: 'lrc' } },
    netease: { delay: 140, error: 'late failure' },
  });
  const controller = new AbortController();
  const updates = [];
  const started = Date.now();
  const pending = LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration, {
    signal: controller.signal,
    onUpdate: (u) => { updates.push(u); if (u.candidates.length) controller.abort(); },
  });
  const result = await pending;
  assert.ok(Date.now() - started < 100, '中止後不等慢的來源');
  assert.deepEqual(result, []);
  const count = updates.length;
  assert.ok(updates.some((u) => u.source === 'betterlyrics' && u.candidates.length));
  await wait(220);
  assert.equal(updates.length, count, '中止之後晚到的來源一筆都不交');
  assert.deepEqual(unhandled, []);
});

test('兩分鐘內同樣的搜尋：一次全部交出（不送部分結果、不再問來源），排序跟原本一樣', async () => {
  reset();
  const { order } = stubSources({
    lrclib: { result: { lyrics: LRC, type: 'lrc' } },
    betterlyrics: { delay: 30, result: { lyrics: KRC, type: 'krc' } },
  });
  const first = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration, { onUpdate() {} });
  const asked = order.length;
  const updates = [];
  const again = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration, { onUpdate: (u) => updates.push(u) });
  assert.deepEqual(updates, [], '不送部分結果');
  assert.equal(order.length, asked, '沒有再問任何來源');
  assert.deepEqual(again, first);
  assert.deepEqual(again.map((c) => c.source), ['betterlyrics', 'lrclib'], '照來源順位排序');
  again[0].preview[0].text = 'changed';
  const third = await LyricsEngine.searchAllSources(SONG.artist, SONG.title, SONG.duration, { onUpdate() {} });
  assert.notEqual(third[0].preview[0].text, 'changed', '拿到的是複本');

  // 有來源出錯的那次不記：下次照常重問
  reset();
  const second = stubSources({ qqmusic: { error: 'flaky' } });
  await LyricsEngine.searchAllSources('Fixture Band', 'Flaky', 0, { onUpdate() {} });
  const before = second.order.length;
  await LyricsEngine.searchAllSources('Fixture Band', 'Flaky', 0, { onUpdate() {} });
  assert.equal(second.order.length, before * 2);
});

test('lrc.red 在邊查邊交時：一次查詢仍最多 3 次搜尋＋2 次抓檔、間隔 1 秒，跟一次交出時一模一樣', async () => {
  const lrcUrls = () => calls.filter((c) => c.url.includes('lrc.red')).map((c) => c.url);
  const searches = { 'Fixture Band Paper Boats': 'search-wrong-version-first.json' };
  const ttml = { ZZX012600002: 'line-only.ttml' };

  reset();
  stubSources({});
  route = lrcredServer({ searches, ttml });
  await LyricsEngine.searchAllSources('Fixture Band', 'Paper Boats / 紙船', 201);
  const legacyUrls = lrcUrls();
  const legacySlept = slept.slice();

  reset();
  stubSources({});
  route = lrcredServer({ searches, ttml });
  const updates = [];
  await LyricsEngine.searchAllSources('Fixture Band', 'Paper Boats / 紙船', 201, { onUpdate: (u) => updates.push(u) });
  assert.deepEqual(lrcUrls(), legacyUrls);
  assert.deepEqual(slept, legacySlept);
  assert.ok(lrcUrls().filter((u) => u.includes('/search.json')).length <= 3);
  assert.ok(lrcUrls().filter((u) => u.includes('.ttml')).length <= 2);
  assert.equal(updates.filter((u) => u.source === 'lrcred').length, 1, 'lrc.red 整個查詢只回報一次');
  const stamps = calls.filter((c) => c.url.includes('lrc.red')).map((c) => c.at);
  for (let i = 1; i < stamps.length; i += 1) assert.ok(stamps[i] - stamps[i - 1] >= 1000, '請求間隔至少 1 秒');

  // 全部組合都沒結果：最多 3 次搜尋
  reset();
  stubSources({});
  route = lrcredServer({});
  await LyricsEngine.searchAllSources('Fixture Band', 'Paper Boats / 紙船 / Other', 201, { onUpdate() {} });
  assert.ok(lrcUrls().length <= 3);
});

// 自動抓取的瀑布順序：這幾份清單是用改動前的程式、同樣的假來源實際跑出來的。順序或次數有任何變化，這個測試就會失敗。
const AUTO_ORDER_ALL_MISS = [
  'betterlyrics@Paper Boats / 紙船',
  'paxsenix@Paper Boats / 紙船',
  'kugou@Paper Boats / 紙船',
  'qqmusic@Paper Boats / 紙船',
  'netease:word@Paper Boats / 紙船',
  'lrclib@Paper Boats / 紙船',
  'netease@Paper Boats / 紙船',
  'betterlyrics@紙船',
  'paxsenix@紙船',
  'kugou@紙船',
  'qqmusic@紙船',
  'netease:word@紙船',
  'lrclib@紙船',
  'netease@紙船',
];
const AUTO_ORDER_LINE_ONLY = [
  'betterlyrics@Paper Boats / 紙船',
  'paxsenix@Paper Boats / 紙船',
  'kugou@Paper Boats / 紙船',
  'qqmusic@Paper Boats / 紙船',
  'netease:word@Paper Boats / 紙船',
  'lrclib@Paper Boats / 紙船',
];
const PICKER_ORDER = [
  'betterlyrics@Paper Boats / 紙船',
  'paxsenix@Paper Boats / 紙船',
  'kugou@Paper Boats / 紙船',
  'qqmusic@Paper Boats / 紙船',
  'lrclib@Paper Boats / 紙船',
  'netease@Paper Boats / 紙船',
  'betterlyrics@紙船',
  'paxsenix@紙船',
  'kugou@紙船',
  'qqmusic@紙船',
  'lrclib@紙船',
  'netease@紙船',
];

test('自動抓取（匯入／播放清單／批次）：來源的呼叫順序、次數、結果都跟以前一樣', async () => {
  reset();
  const miss = stubSources({});
  const none = await LyricsEngine.search(SONG.artist, SONG.title, 201, false);
  assert.equal(none, null);
  assert.deepEqual(miss.order, AUTO_ORDER_ALL_MISS);
  assert.equal(calls.filter((c) => c.url.includes('lrc.red')).length, 3, '都沒有時 lrc.red 照舊最多 3 次搜尋');

  reset();
  const line = stubSources({ lrclib: { result: { lyrics: LRC, type: 'lrc' } } });
  const found = await LyricsEngine.search(SONG.artist, SONG.title, 201, false);
  assert.equal(found.source, 'lrclib');
  assert.equal(found.type, 'lrc');
  assert.deepEqual(line.order, AUTO_ORDER_LINE_ONLY);
  assert.equal(calls.filter((c) => c.url.includes('lrc.red')).length, 3, '只有逐句時照舊問 lrc.red（最多 3 次搜尋）');

  reset();
  const word = stubSources({ betterlyrics: { result: { lyrics: KRC, type: 'krc' } } });
  const best = await LyricsEngine.search(SONG.artist, SONG.title, 201, false);
  assert.equal(best.source, 'betterlyrics');
  assert.equal(calls.length, 0, '前面已有逐字：不問 lrc.red');
  assert.deepEqual(word.order.slice(0, 1), ['betterlyrics@Paper Boats / 紙船']);
});

test('一次交出的選擇器查詢（自動對時也用它）：來源呼叫順序與次數不變', async () => {
  reset();
  const { order } = stubSources({});
  await LyricsEngine.searchAllSources(SONG.artist, SONG.title, 201);
  assert.deepEqual(order, PICKER_ORDER);
  assert.ok(calls.filter((c) => c.url.includes('lrc.red')).length <= 3);
  reset();
  const live = stubSources({});
  await LyricsEngine.searchAllSources(SONG.artist, SONG.title, 201, { onUpdate() {} });
  assert.deepEqual(live.order, PICKER_ORDER, '邊查邊交也是同一組請求，同時開始');
});

// ─── 路由：跟 YouTube 搜尋同一種 NDJSON 串流，PIN 驗證照舊 ───
test('POST /api/lyrics/candidates：stream:true 一行一行送、最後 done；不帶 stream 仍是一次交出的 JSON', async (t) => {
  reset();
  stubSources({
    betterlyrics: { result: { lyrics: KRC, type: 'krc' } },
    kugou: { delay: 120, result: { lyrics: LRC, type: 'lrc' } },
  });
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api', require('../server/routes/api'));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = (extra) => JSON.stringify({ artist: 'Fixture Band', title: 'Route Song', duration: 4, ...extra });

  const res = await fetch(`${base}/api/lyrics/candidates`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body({ stream: true }) });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/x-ndjson/);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const lines = [];
  let firstHitAt = null;
  const started = Date.now();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (firstHitAt === null && line.candidates && line.candidates.length) firstHitAt = Date.now() - started;
      lines.push(line);
    }
  }
  assert.ok(firstHitAt < 100, `第一個命中立刻送出（${firstHitAt}ms）`);
  const done = lines[lines.length - 1];
  assert.equal(done.type, 'done');
  assert.ok(lines.slice(0, -1).every((l) => l.type === 'update' && l.success === true));
  assert.deepEqual(done.candidates.map((c) => c.source), ['betterlyrics', 'kugou']);
  assert.ok(Array.isArray(done.providerHealth));

  const legacy = await (await fetch(`${base}/api/lyrics/candidates`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body({ title: 'Route Song 2' }) })).json();
  assert.equal(legacy.success, true);
  assert.deepEqual(legacy.candidates.map((c) => c.source), ['betterlyrics', 'kugou']);
  assert.ok(Array.isArray(legacy.providerHealth));
});
