'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSongKeyShiftHandler } = require('../server/routes/song-key-shift');
const { PracticeGuideError } = require('../server/services/practice-guide-service');

function fixture() {
  let separated = true;
  let guide = { status: 'missing' };
  let personal = { needMore: { songs: 2, seconds: 63 } };
  let songKey = { status: 'ready', result: { tonicPc: 11, mode: 'minor', confidence: 'high' } };
  let starts = 0;
  let reads = 0;
  let rangeReads = 0;
  const handler = createSongKeyShiftHandler({
    guides: {
      async get() {
        reads++;
        if (guide instanceof Error) throw guide;
        return guide;
      },
      async start() {
        starts++;
        guide = { status: 'queued' };
        return guide;
      },
    },
    songKeys: { getCached: () => songKey },
    getTrack: (id) => id === 'track' ? { separationStatus: separated ? 'done' : null, vocalsFile: separated ? 'vocals.wav' : null } : null,
    getPersonalRange: () => { rangeReads++; return personal; },
    log: { error: (message, error) => assert.fail(message + ': ' + error) },
  });
  async function request(method, mode, trackId = 'track', only) {
    const result = { status: 200 };
    await handler({ method, body: { mode }, params: { trackId }, query: { only } }, {
      set: (_name, value) => { result.cache = value; },
      status(value) { result.status = value; return this; },
      json(value) { result.body = value; },
    });
    return result;
  }
  return {
    request,
    get reads() { return reads; },
    get rangeReads() { return rangeReads; },
    get starts() { return starts; },
    set separated(value) { separated = value; },
    set guide(value) { guide = value; },
    set personal(value) { personal = value; },
    set songKey(value) { songKey = value; },
  };
}

test('未分離、或原分離音檔消失時，回報需要分離且不啟動分析', async () => {
  const f = fixture();
  f.separated = false;
  let response = await f.request('POST', 'male');
  assert.equal(response.status, 200);
  assert.equal(response.body.male.status, 'needs_separation');
  assert.equal(response.body.female.status, 'needs_separation');
  assert.deepEqual(response.body.mine.needMore, { songs: 2, seconds: 63 });
  assert.equal(f.reads, 0);
  f.separated = true;
  f.guide = new PracticeGuideError('VOCALS_MISSING', '來源已移除', 409);
  response = await f.request('POST', 'female');
  assert.equal(response.body.female.status, 'needs_separation');
  assert.equal(f.starts, 0);
});

test('查詢不啟動分析；只有符合條件的明確請求才使用現有流程', async () => {
  const f = fixture();
  const initial = await f.request('GET');
  assert.equal(initial.cache, 'private, no-store');
  assert.equal(initial.body.male.status, 'needs_analysis');
  const notEnough = await f.request('POST', 'mine');
  assert.equal(notEnough.body.mine.status, 'need_more');
  assert.equal(f.starts, 0);
  const started = await f.request('POST', 'female');
  assert.equal(started.status, 202);
  assert.equal(started.body.female.status, 'analyzing');
  const repeated = await f.request('POST', 'male');
  assert.equal(repeated.status, 202);
  assert.equal(f.starts, 1);
  assert.equal((await f.request('GET')).body.female.status, 'analyzing');
});

test('已分析時提供絕對位移和新調名，回應只帶個人建議', async () => {
  const f = fixture();
  f.guide = { status: 'ready', guide: { notes: [{ start: 0, end: 2, midi: 63 }] } };
  f.personal = { range: { low: 65, high: 67, ceiling: 71 } };
  const { body } = await f.request('GET');
  assert.deepEqual(body.male, { status: 'ready', shift: 0, keyLabel: 'Bm' });
  assert.deepEqual(body.mine, { status: 'ready', shift: 2, keyLabel: 'C#m' });
  assert.equal(f.starts, 0);
  f.songKey = { status: 'not_analyzed' };
  assert.deepEqual((await f.request('POST', 'mine')).body.mine, { status: 'ready', shift: 2, keyLabel: null });
});

test('缺少歌曲或傳來無效選項時不查詢練唱資料', async () => {
  const f = fixture();
  assert.equal((await f.request('GET', null, 'other')).status, 404);
  assert.equal((await f.request('GET', null, '../other')).status, 400);
  assert.equal((await f.request('POST', 'unknown')).status, 400);
  assert.equal(f.reads, 0);
});

test('限定男調或女調不會載入個人紀錄；未指定仍保有完整回覆', async () => {
  const f = fixture();
  const queued = await f.request('POST', 'female', 'track', 'female');
  assert.equal(queued.status, 202);
  assert.deepEqual(queued.body, { female: { status: 'analyzing' } });
  assert.equal(f.starts, 1);
  const polling = await f.request('GET', null, 'track', 'female');
  assert.deepEqual(polling.body, queued.body);
  assert.equal(f.starts, 1);
  f.guide = { status: 'ready', guide: { notes: [{ start: 0, end: 3, midi: 60 }] } };
  const ready = await f.request('GET', null, 'track', 'male');
  assert.deepEqual(ready.body, { male: { status: 'ready', shift: 0, keyLabel: 'Bm' } });
  assert.equal(f.rangeReads, 0);
  const personal = await f.request('GET', null, 'track', 'mine');
  assert.deepEqual(personal.body, { mine: { status: 'need_more', needMore: { songs: 2, seconds: 63 } } });
  const legacy = await f.request('GET', null);
  assert.deepEqual(legacy.body.male, ready.body.male);
  assert.deepEqual(legacy.body.mine, personal.body.mine);
  assert.equal(f.rangeReads, 2);
});

test('限定選項未知或不符 POST 選項不啟動分析', async () => {
  const f = fixture();
  for (const [method, mode, only] of [['GET', null, 'unknown'], ['GET', null, ['male', 'female']], ['POST', 'male', 'female']]) {
    const response = await f.request(method, mode, 'track', only);
    assert.equal(response.status, 400);
    assert.equal(response.body.code, 'INVALID_SHIFT_MODE');
  }
  assert.equal(f.starts, 0);
  assert.equal(f.rangeReads, 0);
});
