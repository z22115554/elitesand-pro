'use strict';
// 歌詞時間軸編輯器套用後的資料：改過的字與逐字時間要原樣存下、重開還在，自動流程（啟動重洗、逐字升級、
// 羅馬化）不可把它蓋回舊的；歌詞檔自帶的 [offset:] 與使用者手改的諧音也不能因為套用一次就不見。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-editor-survival-'));
process.env.ELITESAND_DATA_DIR = path.join(runtime, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(runtime, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(runtime, 'logs');
test.after(() => fs.rmSync(runtime, { recursive: true, force: true }));

const W = require('../public/js/lyric-word-timing.js');
const { LyricsEngine } = require('../server/services/lyrics-engine');
const { planReclean, recleanLibrary } = require('../server/services/lyrics-reclean');
const { sanitizeParsedLyrics } = require('../server/utils/track-schema');

const krcLines = () => [
  { time: 1000, duration: 2400, text: '我把名字寫在沙上', phonetic: '', words: ['我', '把', '名', '字', '寫', '在'].map((t, i) => ({ text: t, start: i * 400, duration: 380, phonetic: '' })).concat([{ text: '沙上', start: 2400, duration: 0, phonetic: '' }]) },
  { time: 4600, duration: 1600, text: 'Hold on, 等風來', translation: '等著風來', phonetic: '', words: [{ text: 'Hold ', start: 0, duration: 400, phonetic: '' }, { text: 'on, ', start: 400, duration: 400, phonetic: '' }, { text: '等', start: 800, duration: 300, phonetic: '' }, { text: '風', start: 1100, duration: 300, phonetic: '' }, { text: '來', start: 1400, duration: 200, phonetic: '' }] },
  { time: 7000, duration: 800, text: '一起唱', singer: 'b', phonetic: '', words: [{ text: '一', start: 0, duration: 300, phonetic: '' }, { text: '起', start: 300, duration: 200, phonetic: '' }, { text: '唱', start: 500, duration: 300, phonetic: '' }] },
];
const shape = (lines) => lines.map((l) => ({ time: l.time, text: l.text, translation: l.translation || '', singer: l.singer || null, words: (l.words || []).map((w) => [w.text, w.start, w.duration]) }));

function editedDocument() {
  const lines = krcLines();
  const edit = W.applyTextEdit(lines[0], '我把名字刻在沙上');
  lines[0] = edit.line;
  return W.prepareLinesForApply(lines);
}

test('原始文字重建：KRC（逐字、譯文、聲部代號）重新解析後跟編輯結果一模一樣', () => {
  const lines = editedDocument();
  const raw = W.buildRawLyrics(lines, { originalRaw: '[ti:潮聲]\n[00:01.000]<2400>我<0,380>', originalType: 'krc' });
  assert.equal(raw.lyricsType, 'krc');
  assert.ok(raw.lyrics.startsWith('[ti:潮聲]\n'), '保留原本的標頭');
  const reparsed = LyricsEngine.parseByType(raw.lyrics, raw.lyricsType);
  assert.deepEqual(shape(reparsed), shape(lines.map((l) => ({ ...l, words: l.words.filter((w) => w.text.trim()) }))));
  assert.equal(reparsed[0].text, '我把名字刻在沙上', '改過的字在原始文字裡');
});

test('原始文字重建：LRC 保留 [offset:]、譯文與結尾空白標記，重新解析得到同樣的行', () => {
  const lines = [
    { time: 1000, text: '第一句', duration: 1500, translation: 'first' },
    { time: 5000, text: '男：第二句', phonetic: '' },
  ];
  const raw = W.buildRawLyrics(lines, { originalRaw: '[ar:歌手]\n[offset:300]\n[00:01.00]舊的第一句', originalType: 'lrc' });
  assert.equal(raw.lyricsType, 'lrc');
  assert.match(raw.lyrics, /^\[ar:歌手\]\n\[offset:300\]\n/);
  const reparsed = LyricsEngine.parseByType(raw.lyrics, 'lrc');
  assert.equal(reparsed._lrcOffset, 300);
  assert.deepEqual(reparsed.map((l) => [l.time, l.text, l.translation || '', l.duration || 0]), [[1000, '第一句', 'first', 1500], [5000, '男：第二句', '', 0]]);
});

test('原始文字重建：原本逐句、每一行都敲好逐字之後改存成 KRC', () => {
  const lines = [{ time: 0, text: '甲乙', words: [{ text: '甲', start: 0, duration: 300 }, { text: '乙', start: 300, duration: 300 }] }];
  assert.equal(W.buildRawLyrics(lines, { originalType: 'lrc' }).lyricsType, 'krc');
  assert.equal(W.buildRawLyrics([...lines, { time: 900, text: '丙' }], { originalType: 'lrc' }).lyricsType, 'lrc', '還有逐句的行就維持 LRC，逐字留在 parsedLyrics');
});

test('啟動重洗：編輯過的歌（快取 edited／歌曲庫 lyricsEdited）整首不碰；就算沒有標記，重建的原始文字也不會被判成要改', async () => {
  const lines = editedDocument();
  const raw = W.buildRawLyrics(lines, { originalType: 'krc' });
  const parse = (text, type) => LyricsEngine.parseByType(text, type);
  assert.equal(planReclean(lines, raw.lyrics, 'krc', parse), null, '重建的文字跟 parsedLyrics 一致：沒有要改的');
  // 原始文字還是舊的（沒有重建）時，重解析會拿到舊字：靠標記擋住
  const stale = '[00:01.000]<2400>我<0,380>把<400,380>名<800,380>字<1200,380>寫<1600,380>在<2000,380>沙上<2400,0>\n[00:04.600]<1600>Hold <0,400>on, <400,400>';
  const entries = { e: { id: 'e', title: 'E', lyricsType: 'krc', lyrics: stale, parsedLyrics: lines, lyricsEdited: true } };
  const writes = [];
  const libraryStore = { getLibrary: () => Object.values(entries), getEntry: (id) => entries[id], updateMeta: (id) => writes.push(id) };
  const manualWrites = [];
  const manual = { list: () => [{ id: 'e', lyrics: stale, lyricsType: 'krc', parsedLyrics: lines, source: 'kugou', edited: true }], replace: (id) => { manualWrites.push(id); return true; } };
  const changed = await recleanLibrary({ libraryStore, parse, manual });
  assert.deepEqual(changed, []);
  assert.deepEqual(writes, []);
  assert.deepEqual(manualWrites, []);
});

test('伺服器 sanitize 保留手改諧音標記（行與字），其他未知欄位照舊不收', () => {
  const out = sanitizeParsedLyrics([{ time: 0, text: 'あ', xieyin: '啊', xieyinManual: true, junk: 1, words: [{ text: 'あ', start: 0, duration: 100, xieyinManual: true, junk: 2 }] }]);
  assert.equal(out[0].xieyinManual, true);
  assert.equal(out[0].words[0].xieyinManual, true);
  assert.equal(out[0].junk, undefined);
  assert.equal(out[0].words[0].junk, undefined);
  assert.equal(sanitizeParsedLyrics([{ time: 0, text: 'a', xieyinManual: 'yes' }])[0].xieyinManual, undefined);
});

function lyricsHarness({ track, offsets = new Map(), romanize = null, stubs = {} }) {
  const romanizerPath = require.resolve('../server/services/romanizer');
  const handlerPath = require.resolve('../server/routes/handlers/lyrics');
  const realRomanizer = require(romanizerPath);
  const savedHandler = require.cache[handlerPath];
  if (romanize) require.cache[romanizerPath].exports = { ...realRomanizer, ...romanize };
  const realStubbed = [];
  for (const [rel, patch] of Object.entries(stubs)) {
    const modPath = require.resolve(rel);
    const real = require(modPath);
    realStubbed.push([modPath, real]);
    require.cache[modPath].exports = typeof real === 'function' ? Object.assign(Object.create(real), patch) : { ...real, ...patch };
  }
  delete require.cache[handlerPath];
  const libraryStore = require('../server/services/library-store');
  const realUpdateMeta = libraryStore.updateMeta;
  const libraryWrites = [];
  libraryStore.updateMeta = (id, patch) => libraryWrites.push([id, patch]);
  const register = require(handlerPath);
  const emitted = [];
  const io = { emit: (event, payload) => emitted.push([event, payload]), to: () => io };
  const events = new Map();
  const socket = { id: 's1', clientType: 'controller', on: (event, handler) => events.set(event, handler), emit() {} };
  const manualLyricsCache = new Map();
  const ctx = {
    playState: { currentTrack: track, playlist: [track] }, trackOffsets: offsets, manualLyricsCache,
    lyricOffsetSyncTimers: new Map(), trackSyncConfirmed: new Set(), persistState() {}, broadcastState() {},
  };
  register(io, socket, ctx);
  const restore = () => {
    libraryStore.updateMeta = realUpdateMeta;
    require.cache[romanizerPath].exports = realRomanizer;
    for (const [modPath, real] of realStubbed) require.cache[modPath].exports = real;
    if (savedHandler) require.cache[handlerPath] = savedHandler; else delete require.cache[handlerPath];
  };
  return { events, emitted, manualLyricsCache, libraryWrites, ctx, restore };
}

test('已對時的目前歌曲，完全相同的時間軸套用不取消準備標記或重寫手改資料', () => {
  const lyrics = '[offset:-130]\n[00:01.000]<1200>等　<0,600> 風？<600,600>';
  const parsedLyrics = [{ time: 1000, duration: 1200, text: '等　  風？', xieyin: '手調　？', xieyinManual: true,
    words: [{ start: 0, duration: 600, text: '等　', xieyin: '字', xieyinManual: true }, { start: 600, duration: 600, text: ' 風？' }] }];
  const base = { trackId: 'verified', lyrics, lyricsType: 'krc', parsedLyrics, source: 'qqmusic', keepOffset: true };
  const variants = [
    { label: '相同', patch: {}, same: true },
    { label: '標點', patch: { lyrics: lyrics.replace('風？', '風！') } },
    { label: '空格', patch: { parsedLyrics: [{ ...parsedLyrics[0], text: '等　 風？' }] } },
    { label: '逐字長度', patch: { parsedLyrics: [{ ...parsedLyrics[0], words: [
      { ...parsedLyrics[0].words[0], duration: 550 }, parsedLyrics[0].words[1],
    ] }] } },
    { label: '行首時間', patch: { parsedLyrics: [{ ...parsedLyrics[0], time: 1100 }] } },
    { label: '手改諧音', patch: { parsedLyrics: [{ ...parsedLyrics[0], xieyin: '' }] } },
    { label: '原檔 offset', patch: { lyrics: lyrics.replace('-130', '130') } },
    { label: '不同來源', patch: { source: 'kugou' } },
    { label: '無法比對', patch: { parsedLyrics: null } },
    { label: '確認時只送了部分合法行', patch: { parsedLyrics: [parsedLyrics[0], null] } },
    { label: '明確改過', patch: { edited: true } },
    { label: '手動換詞', patch: { keepOffset: false } },
  ];
  for (const { label, patch, same } of variants) {
    const track = { id: base.trackId, lyrics, lyricsType: 'krc', parsedLyrics, lyricsSource: 'qqmusic', lrcOffset: -130 };
    const h = lyricsHarness({ track, offsets: new Map([[track.id, -220]]), romanize: { needsRomanization: () => false } });
    try {
      const previous = { lyrics, lyricsType: 'krc', parsedLyrics, source: 'qqmusic', edited: true };
      h.manualLyricsCache.set(track.id, previous);
      h.ctx.trackSyncConfirmed.add(track.id);
      h.events.get('lyrics:manual')({ ...base, ...patch });
      assert.equal(h.ctx.trackSyncConfirmed.has(track.id), !!same, label);
      if (same) {
        assert.equal(h.manualLyricsCache.get(track.id), previous, '保留原手改旗標與內容');
        assert.equal(h.libraryWrites.length, 0);
        assert.equal(h.emitted.some(([event]) => event === 'lyrics:updated'), false);
        assert.equal(h.ctx.trackOffsets.get(track.id), -220);
        assert.equal(track.lrcOffset, -130);
      } else {
        assert.ok(h.libraryWrites.length > 0, label);
      }
    } finally { h.restore(); }
  }
});

test('套用時間軸編輯：伺服器存下改過的字、逐字時間與「編輯過」標記，並廣播給 OBS', () => {
  const lines = editedDocument();
  const raw = W.buildRawLyrics(lines, { originalType: 'krc' });
  const track = { id: 'song', title: '歌', lyrics: 'old', lyricsType: 'krc', parsedLyrics: krcLines(), lyricsSource: 'kugou' };
  const h = lyricsHarness({ track, romanize: { needsRomanization: () => false } });
  try {
    h.events.get('lyrics:manual')({ trackId: 'song', lyrics: raw.lyrics, lyricsType: raw.lyricsType, parsedLyrics: lines, source: 'kugou', keepOffset: true, edited: true });
    const entry = h.manualLyricsCache.get('song');
    assert.equal(entry.edited, true);
    assert.equal(entry.lyrics, raw.lyrics);
    assert.deepEqual(shape(entry.parsedLyrics), shape(lines));
    const updated = h.emitted.find(([event]) => event === 'lyrics:updated')[1];
    assert.deepEqual(shape(updated.parsedLyrics), shape(lines));
    assert.equal(h.libraryWrites.find(([, patch]) => 'lyricsEdited' in patch)[1].lyricsEdited, true);
    // 同一份文字再套一次（例如自動對時只挪時間）：標記沿用；換成別份歌詞：標記拿掉
    h.events.get('lyrics:manual')({ trackId: 'song', lyrics: raw.lyrics, lyricsType: 'krc', parsedLyrics: lines, source: 'kugou' });
    assert.equal(h.manualLyricsCache.get('song').edited, true);
    h.events.get('lyrics:manual')({ trackId: 'song', lyrics: '[00:01.00]別首', lyricsType: 'lrc', parsedLyrics: null, source: 'lrclib' });
    assert.equal(h.manualLyricsCache.get('song').edited, undefined);
  } finally { h.restore(); }
});

test('套用時間軸編輯不動歌詞檔自帶的 [offset:]（以前會被當成舊歌詞的偏移清成 0）', () => {
  const track = { id: 'lrc-song', title: '歌', lyrics: '[offset:300]\n[00:01.00]一', lyricsType: 'lrc', lrcOffset: 300, parsedLyrics: [{ time: 1000, text: '一' }], lyricsSource: 'lrclib' };
  const offsets = new Map([['lrc-song', 300]]);
  const h = lyricsHarness({ track, offsets, romanize: { needsRomanization: () => false } });
  try {
    h.events.get('lyrics:manual')({ trackId: 'lrc-song', lyrics: track.lyrics, lyricsType: 'lrc', parsedLyrics: [{ time: 1200, text: '一' }], lrcOffset: 0, source: 'lrclib', keepOffset: true });
    assert.equal(offsets.get('lrc-song'), 300);
    assert.equal(track.lrcOffset, 300);
  } finally { h.restore(); }
});

test('套用後重新羅馬化：改過的行拿到新拼音，沒改的行保留使用者手改的諧音', async () => {
  const lines = [
    { time: 0, text: '夜空にひとつ', phonetic: 'old', xieyin: '我改的', xieyinManual: true },
    { time: 3000, text: '波の音が', phonetic: 'nami no oto ga', xieyin: '自動' },
  ];
  const edit = W.applyTextEdit(lines[1], '風の音が');
  const sent = [lines[0], edit.line];
  const track = { id: 'ja', title: '歌', lyrics: 'x', lyricsType: 'lrc', parsedLyrics: lines, lyricsSource: 'lrclib' };
  const h = lyricsHarness({ track });
  try {
    h.events.get('lyrics:manual')({ trackId: 'ja', lyrics: W.buildRawLyrics(sent, { originalType: 'lrc' }).lyrics, lyricsType: 'lrc', parsedLyrics: sent, source: 'lrclib', keepOffset: true, edited: true });
    for (let i = 0; i < 200 && !h.emitted.some(([e]) => e === 'lyrics:romanized'); i++) await new Promise((r) => setTimeout(r, 50));
    const romanized = h.manualLyricsCache.get('ja').parsedLyrics;
    assert.equal(romanized[0].xieyin, '我改的', '沒改字的行：手改諧音不可被蓋掉');
    assert.equal(romanized[0].xieyinManual, true);
    assert.match(romanized[1].phonetic, /kaze/, '改過字的行：拼音照新字重算');
  } finally { h.restore(); }
});

test('歌曲庫逐字升級：編輯過的歌（在手動快取裡）不會被線上歌詞換掉', async () => {
  const track = { id: 'up', title: '歌', lyrics: 'x', lyricsType: 'lrc', parsedLyrics: [{ time: 0, text: 'a' }] };
  const h = lyricsHarness({ track, romanize: { needsRomanization: () => false } });
  try {
    h.manualLyricsCache.set('up', { lyrics: 'x', lyricsType: 'lrc', parsedLyrics: track.parsedLyrics, source: 'lrclib', edited: true });
    const reply = await new Promise((resolve) => h.events.get('library:upgrade-word-lyrics')({ id: 'up' }, resolve));
    assert.equal(reply.status, 'manual');
  } finally { h.restore(); }
});

test('重開程式：狀態檔存下的手動歌詞（含逐字、改過的字與標記）原樣讀回', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-editor-restart-'));
  try {
    const lines = editedDocument();
    const entry = { lyrics: W.buildRawLyrics(lines, { originalType: 'krc' }).lyrics, lyricsType: 'krc', parsedLyrics: lines, source: 'kugou', timestamp: 1, edited: true };
    const script = [
      "const store=require(process.argv[1]); const entry=JSON.parse(process.argv[2]);",
      "store.scheduleSave(()=>({savedAt:Date.now(),playlist:[],manualLyrics:{song:entry}})); store.saveNow();",
      "process.stdout.write('__R__'+JSON.stringify(store.loadState().manualLyrics.song));",
    ].join('\n');
    const result = spawnSync(process.execPath, ['-e', script, require.resolve('../server/services/state-store'), JSON.stringify(entry)], {
      env: { ...process.env, ELITESAND_DATA_DIR: dataDir }, encoding: 'utf8', timeout: 20000,
    });
    assert.equal(result.status, 0, result.stderr);
    const loaded = JSON.parse(result.stdout.slice(result.stdout.lastIndexOf('__R__') + 5));
    assert.deepEqual(loaded, entry);
    assert.deepEqual(shape(LyricsEngine.parseByType(loaded.lyrics, loaded.lyricsType)), shape(lines.map((l) => ({ ...l, words: l.words.filter((w) => w.text.trim()) }))));
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});

// ─── 自動對時：手動對時的歌 ───
function autoSyncHarness({ accepted, handEdited = true, pause, step = false }) {
  let enter;
  let release;
  const paused = new Promise((resolve) => { enter = resolve; });
  const gate = new Promise((resolve) => { release = resolve; });
  async function wait(stage) {
    if (pause === stage) { enter(); await gate; }
  }
  const vocals = 'hand-timed-vocals.wav';
  fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, vocals), 'x');
  const lines = [{ time: 1000, text: '我把名字寫在沙上', words: [{ text: '我', start: 0, duration: 300 }] }, { time: 4000, text: '浪把昨天帶走' }];
  const track = { id: 'hand', title: '歌', artist: '人', lyrics: 'x', lyricsType: 'krc', parsedLyrics: lines, vocalsFile: vocals, lyricsSource: 'kugou' };
  const calls = { search: 0, align: 0, global: 0 };
  const h = lyricsHarness({
    track,
    romanize: { needsRomanization: () => false },
    stubs: {
      '../server/services/auto-sync': {
        decodeMono: async () => { await wait("decode"); return new Float32Array(16); },
        isWordLevel: () => false,
        estimateOffset: (_samples, rows) => {
          if (!accepted || (pause === 'sources' && rows === lines)) return { accepted: false, reason: 'LOW_CONFIDENCE' };
          const base = { accepted: true, offsetMs: 640, peakZ: 9, peakRatio: 2, method: 'test' };
          if (!step) return base;
          return { ...base, method: 'piecewise', lines: [lines[0], { ...lines[1], time: 16000 }],
            moved: 1, lineBaseOffsets: [640, -11360] };
        },
        vocalOnsetFinder: () => () => null,
      },
      '../server/services/audio-processor': { runFfmpegQueued: (fn) => fn() },
      '../server/services/align-runtime-provider': { isAvailable: () => true, autoInstall: () => false },
      '../server/services/precise-sync': { isChineseLyrics: () => true, toWorkerLines: rows => rows },
      '../server/services/align-model-jobs': {
        hasSenseVoice: () => false,
        alignLines: async (...args) => {
          if (step) { calls.bases = args[5]; return null; }
          calls.align += 1;
          await wait("alignment");
          return { onsets: { 1: 9000 }, conf: { 1: 1 } };
        },
        analyzeGlobal: async () => { calls.global += 1; return {}; },
      },
    },
  });
  const realSearch = LyricsEngine.searchAllSources;
  LyricsEngine.searchAllSources = async () => {
    calls.search += 1;
    await wait('sources');
    return pause === 'sources' ? [{ lyrics: '[00:02.00]代替歌詞', type: 'lrc', source: 'lrclib' }] : [];
  };
  h.manualLyricsCache.set('hand', { lyrics: 'x', lyricsType: 'krc', parsedLyrics: lines, source: 'kugou', edited: handEdited });
  const run = (data) => new Promise((resolve) => h.events.get('offset:auto')({ trackId: 'hand', ...data }, resolve));
  const restore = () => { LyricsEngine.searchAllSources = realSearch; h.restore(); };
  return { h, run, calls, lines, restore, paused, release };
}

test('自動對時（匯入後、練唱建音軌、歌曲庫批次）：手動對時的歌整首不碰', async () => {
  const a = autoSyncHarness({ accepted: true });
  try {
    for (const data of [{}, { skipConfirmed: true }]) {
      const reply = await a.run(data);
      assert.deepEqual(reply, { ok: true, applied: false, reason: 'HAND_EDITED' });
    }
    assert.equal(a.h.ctx.trackOffsets.has('hand'), false, '偏移不動');
    assert.equal(a.h.manualLyricsCache.get('hand').parsedLyrics, a.lines, '歌詞不動');
    assert.deepEqual(a.calls, { search: 0, align: 0, global: 0 });
  } finally { a.restore(); }
});

test('自己按自動對時（手動對時的歌）：對上了只改整首偏移，不逐句校正', async () => {
  const a = autoSyncHarness({ accepted: true });
  try {
    const reply = await a.run({ explicit: true });
    assert.equal(reply.applied, true);
    assert.equal(reply.offsetMs, 640);
    assert.equal(reply.retimedLines, 0);
    assert.equal(reply.handEdited, true);
    assert.equal(a.calls.align, 0, '不跑逐句校正');
    assert.equal(a.h.manualLyricsCache.get('hand').parsedLyrics, a.lines);
  } finally { a.restore(); }
});

test('自己按自動對時（手動對時的歌）：對不上就停，不搜其他來源、不換歌詞', async () => {
  const a = autoSyncHarness({ accepted: false });
  try {
    const reply = await a.run({ explicit: true });
    assert.equal(reply.applied, false);
    assert.equal(reply.handEdited, true);
    assert.deepEqual(a.calls, { search: 0, align: 0, global: 0 });
    assert.equal(a.h.manualLyricsCache.get('hand').parsedLyrics, a.lines);
  } finally { a.restore(); }
});

test('歌曲庫逐字升級：歌曲庫記成手動編輯過的歌（不在手動快取裡）也略過', async () => {
  const track = { id: 'lib-edited', title: '歌', lyrics: 'x', lyricsType: 'lrc', parsedLyrics: [{ time: 0, text: 'a' }] };
  const libraryStore = require('../server/services/library-store');
  const realGet = libraryStore.getEntry;
  libraryStore.getEntry = (id) => (id === 'lib-edited' ? { id, title: '歌', artist: '人', lyrics: 'x', lyricsType: 'lrc', parsedLyrics: track.parsedLyrics, lyricsEdited: true } : realGet(id));
  const realSearch = LyricsEngine.search;
  let searched = 0;
  LyricsEngine.search = async () => { searched += 1; return null; };
  const h = lyricsHarness({ track, romanize: { needsRomanization: () => false } });
  try {
    const reply = await new Promise((resolve) => h.events.get('library:upgrade-word-lyrics')({ id: 'lib-edited' }, resolve));
    assert.equal(reply.status, 'manual');
    assert.equal(searched, 0);
  } finally { h.restore(); libraryStore.getEntry = realGet; LyricsEngine.search = realSearch; }
});

test('待命重載同一版手編歌詞：歷史快取汰舊後，批次仍依曲庫旗標略過自動對時', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = require('../server/services/library-store');
  const id = 'replay-edited';
  const track = { id, title: '重播', lyrics: '[00:01.000]原文', lyricsType: 'lrc', lyricsSource: 'manual',
    parsedLyrics: sanitizeParsedLyrics([{ time: 1100, endTime: 3500, duration: 2400, text: '原文' }]) };
  store.rememberImport(track);
  store.updateMeta(id, { lyricsEdited: true });
  t.mock.timers.tick(2100);
  store.recordPlay({ ...track, parsedLyrics: [{ ...track.parsedLyrics[0], phonetic: 'new' }] });
  t.mock.timers.tick(2100);
  const h = lyricsHarness({ track });
  try {
    assert.equal(h.manualLyricsCache.size, 0);
    const reply = await new Promise(resolve => h.events.get('offset:auto')({ trackId: id, skipConfirmed: true }, resolve));
    assert.equal(reply.reason, 'HAND_EDITED');
    assert.equal(store.getEntry(id).playCount, 1);
    assert.equal(store.getEntry(id).parsedLyrics[0].time, 1100);
    const disk = JSON.parse(fs.readFileSync(path.join(process.env.ELITESAND_DATA_DIR, 'library.json'), 'utf8'));
    assert.equal(disk.entries[id].lyricsEdited, true);
  } finally { h.restore(); }
});

test('重播不把舊標記轉給不同來源、原文或同文不同時碼，也不相信傳入的旗標', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = require('../server/services/library-store');
  const id = 'replay-word-timing', parsedLyrics = sanitizeParsedLyrics(krcLines());
  const track = { id, title: '逐字', lyrics: '[00:01.000]原文', lyricsType: 'krc', lyricsSource: 'kugou', parsedLyrics };
  store.rememberImport(track);
  store.recordPlay({ ...track, lyricsEdited: true });
  assert.notEqual(store.getEntry(id).lyricsEdited, true);
  store.updateMeta(id, { lyricsEdited: true });
  store.recordPlay(track);
  assert.equal(store.getEntry(id).lyricsEdited, true);
  store.recordPlay({ id, title: '只帶摘要' });
  assert.equal(store.getEntry(id).lyricsEdited, true);
  for (const mutate of [
    next => { next.lyricsSource = 'manual'; }, next => { next.lyricsType = 'lrc'; }, next => { next.lyrics += '!'; },
    next => { next.parsedLyrics.pop(); }, next => { next.parsedLyrics[0].text += '!'; },
    next => { next.parsedLyrics[0].time++; }, next => { next.parsedLyrics[0].duration++; },
    next => { next.parsedLyrics[0].endTime++; }, next => { next.parsedLyrics[0].words.pop(); },
    next => { next.parsedLyrics[0].words[0].text += '!'; }, next => { next.parsedLyrics[0].words[0].start++; },
    next => { next.parsedLyrics[0].words[0].duration++; },
  ]) {
    store.updateMeta(id, { ...track, lyricsEdited: true });
    const next = structuredClone(track);
    mutate(next);
    store.recordPlay(next);
    assert.notEqual(store.getEntry(id).lyricsEdited, true, String(mutate));
  }
  t.mock.timers.tick(2100);
});

// ─── 整行新增／刪除後套用：存下、重開、重新解析都是同一份 ───
function roundTripThroughStore(entry) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-editor-rows-'));
  try {
    const script = [
      "const store=require(process.argv[1]); const entry=JSON.parse(process.argv[2]);",
      "store.scheduleSave(()=>({savedAt:Date.now(),playlist:[],manualLyrics:{song:entry}})); store.saveNow();",
      "process.stdout.write('__R__'+JSON.stringify(store.loadState().manualLyrics.song));",
    ].join('\n');
    const result = spawnSync(process.execPath, ['-e', script, require.resolve('../server/services/state-store'), JSON.stringify(entry)], {
      env: { ...process.env, ELITESAND_DATA_DIR: dataDir }, encoding: 'utf8', timeout: 20000,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout.slice(result.stdout.lastIndexOf('__R__') + 5));
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
}
const trimmedWords = (lines) => lines.map((l) => (l.words ? { ...l, words: l.words.filter((w) => w.text.trim()) } : l));

for (const [label, type, makeLines] of [
  ['逐字歌', 'krc', krcLines],
  ['逐句歌', 'lrc', () => [{ time: 1000, text: '第一句', translation: 'one' }, { time: 4000, text: '第二句', translation: 'two' }, { time: 8000, text: '第三句', duration: 2000 }]],
]) {
  test(`加一行、刪一行後套用（${label}）：伺服器存下、重開讀回、原始文字重新解析都一樣；刪掉那行的譯文不留在原始文字`, () => {
    let rows = W.createRows(makeLines());
    const inserted = W.insertRow(rows, 0, 'below', 99);
    rows = inserted.rows;
    inserted.row.line = W.applyTextEdit(inserted.row.line, '新加的一句').line;
    rows = W.deleteRow(rows, 1);
    const out = W.rowsForApply(rows);
    assert.equal(out.ok, true);
    const lines = out.lines;
    assert.equal(lines.length, 3);
    assert.equal(lines[1].text, '新加的一句');
    assert.equal(lines[1].words, undefined, '新的一行是逐句');
    if (type === 'krc') assert.deepEqual(lines[0].words, krcLines()[0].words, '鄰居的逐字時間不變');
    assert.equal(W.rowsNeedRawRebuild(rows), true);
    const raw = W.buildRawLyrics(lines, { originalType: type, originalRaw: '' });
    assert.ok(!raw.lyrics.includes(type === 'krc' ? '等著風來' : 'two'), '刪掉那行的譯文不留');
    const track = { id: 'rows', title: '歌', lyrics: 'old', lyricsType: type, parsedLyrics: makeLines(), lyricsSource: 'lrclib' };
    const h = lyricsHarness({ track, romanize: { needsRomanization: () => false } });
    try {
      h.events.get('lyrics:manual')({ trackId: 'rows', lyrics: raw.lyrics, lyricsType: raw.lyricsType, parsedLyrics: lines, source: 'lrclib', keepOffset: true, edited: true });
      const stored = h.manualLyricsCache.get('rows');
      assert.deepEqual(shape(stored.parsedLyrics), shape(lines));
      const reloaded = roundTripThroughStore(stored);
      assert.deepEqual(shape(reloaded.parsedLyrics), shape(lines));
      assert.equal(reloaded.edited, true);
      const reparsed = LyricsEngine.parseByType(reloaded.lyrics, reloaded.lyricsType);
      // KRC 寫不出逐句的行：新的一行在原始文字裡是「整句一個字」（parsedLyrics 仍是逐句，伺服器與面板都用 parsedLyrics）
      const wholeLine = (l) => [[l.text, 0, reparsed.find((r) => r.time === l.time).words[0].duration]];
      const expected = shape(trimmedWords(lines)).map((l) => (type === 'krc' && !l.words.length ? { ...l, words: wholeLine(l) } : l));
      assert.deepEqual(shape(reparsed), expected);
    } finally { h.restore(); }
  });
}

// ─── 英文逐字的詞間空白（酷狗把空白做成自成一格，解析後接到前一個詞尾）───
test('英文逐字（詞間空白接在詞尾）：切字對得上每個詞；沒改、改一個字、把黏在一起的舊結果補上空白，重建後重新解析都一樣', () => {
  const kugou = "[00:30.000]<5510>I'll<0,490> <490,0>wish<490,460> <950,0>to<950,450> <2940,0>the<2940,260> <3200,210>times<3410,620>";
  const [line] = LyricsEngine.parseKrc(kugou);
  const timing = (l) => l.words.map((w) => [w.text, w.start, w.duration]);
  assert.equal(line.text, "I'll wish to the times");
  // 編輯器的「字」就是每個詞（含詞尾空白），逐字草稿一個詞一格
  assert.deepEqual(W.splitUnits(line.text), line.words.map((w) => w.text));
  assert.deepEqual(W.makeDraft(line).units.map((u) => u.text), line.words.map((w) => w.text));
  const reparse = (lines) => {
    const raw = W.buildRawLyrics(W.prepareLinesForApply(lines), { originalRaw: kugou, originalType: 'krc' });
    assert.equal(raw.lyricsType, 'krc');
    return LyricsEngine.parseByType(raw.lyrics, 'krc');
  };
  // 沒改：原樣回來（空白還在、時間不變）
  const [same] = reparse([line]);
  assert.equal(same.text, line.text);
  assert.deepEqual(timing(same), timing(line));
  // 改最後一個詞：其他詞連空白與時間都不動
  const edit = W.applyTextEdit(line, "I'll wish to the time");
  assert.equal(edit.rewritten, false);
  assert.deepEqual(timing(edit.line), [["I'll ", 0, 490], ['wish ', 490, 460], ['to ', 950, 450], ['the ', 2940, 260], ['time', 3410, 620]]);
  const [edited] = reparse([edit.line]);
  assert.equal(edited.text, "I'll wish to the time");
  assert.deepEqual(timing(edited), timing(edit.line));
  // 修好以前存下的黏字結果：使用者自己補空白，得到跟新解析一樣的形狀，時間照舊
  const glued = { time: 30000, text: "I'llwishto", words: [{ text: "I'll", start: 0, duration: 490 }, { text: 'wish', start: 490, duration: 460 }, { text: 'to', start: 950, duration: 450 }] };
  const spaced = W.applyTextEdit(glued, "I'll wish to");
  assert.deepEqual(timing(spaced.line), [["I'll ", 0, 490], ['wish ', 490, 460], ['to', 950, 450]]);
  const [fixed] = reparse([spaced.line]);
  assert.equal(fixed.text, "I'll wish to");
  assert.deepEqual(timing(fixed), timing(spaced.line));
});

// ─── 拆開／跟下一個合併後套用：跟改字一樣存下、重開讀回、重新解析都是同一份 ───
test('拆開、合併逐字後套用：算「結構改過」要重建原始文字，伺服器存下、重開讀回、重新解析一樣；沒動的字拼音不變', () => {
  const original = krcLines();
  let rows = W.createRows(original);
  // 第一句「沙上」是來源給的一格：拆成沙、上；第三句「一」「起」併成「一起」
  const line0 = rows[0].line;
  const split = W.splitDraftUnit(W.makeDraft(line0), line0.words.length - 1, { line: line0, nextLineTime: 4600 });
  assert.equal(split.ok, true);
  rows[0].line = W.commitDraft(line0, split.draft, 4600);
  const line2 = rows[2].line;
  rows[2].line = W.commitDraft(line2, W.mergeDraftUnits(W.makeDraft(line2), 0).draft, 20000);
  assert.equal(W.rowsChanged(rows), true);
  assert.equal(W.rowsNeedRawRebuild(rows), true, '跟改字一樣要重建原始文字');
  const lines = W.rowsForApply(rows).lines;
  assert.deepEqual(lines[0].words.slice(-2).map((w) => w.text), ['沙', '上']);
  assert.deepEqual(lines[0].words.slice(-2).map((w) => w.phonetic), ['', '']);
  assert.deepEqual(lines[0].words.slice(0, 6), original[0].words.slice(0, 6), '沒拆的字：開頭、長度、拼音都不動');
  assert.deepEqual(lines[2].words.map((w) => [w.text, w.start]), [['一起', 0], ['唱', 500]]);
  assert.equal(lines.map((l) => l.text).join('|'), original.map((l) => l.text).join('|'), '歌詞文字不變');
  const raw = W.buildRawLyrics(lines, { originalType: 'krc', originalRaw: '' });
  const track = { id: 'sm', title: '歌', lyrics: 'old', lyricsType: 'krc', parsedLyrics: krcLines(), lyricsSource: 'kugou' };
  const h = lyricsHarness({ track, romanize: { needsRomanization: () => false } });
  try {
    h.events.get('lyrics:manual')({ trackId: 'sm', lyrics: raw.lyrics, lyricsType: raw.lyricsType, parsedLyrics: lines, source: 'kugou', keepOffset: true, edited: true });
    const stored = h.manualLyricsCache.get('sm');
    assert.equal(stored.edited, true);
    assert.deepEqual(shape(stored.parsedLyrics), shape(lines));
    const reloaded = roundTripThroughStore(stored);
    assert.deepEqual(shape(reloaded.parsedLyrics), shape(lines));
    assert.equal(reloaded.edited, true);
    const reparsed = LyricsEngine.parseByType(reloaded.lyrics, reloaded.lyricsType);
    assert.deepEqual(shape(reparsed), shape(trimmedWords(lines)));
    // 啟動重洗不碰編輯過的歌；重建的原始文字跟 parsedLyrics 一致，沒有要改的
    assert.equal(planReclean(lines, raw.lyrics, 'krc', (t, ty) => LyricsEngine.parseByType(t, ty)), null);
  } finally { h.restore(); }
});

test('manual lyric and offset writes during any async auto-sync stage take priority', async () => {
  for (let scenario = 0; scenario < 24; scenario++) {
    const phase = ['decode', 'alignment', 'sources'][scenario % 3];
    const edit = scenario % 6 < 3 ? 'offset' : 'lyrics';
    const offsetMs = -1800 + scenario * 53;
    const a = autoSyncHarness({ accepted: true, handEdited: phase === 'decode', pause: phase });
    try {
      const result = a.run({ explicit: phase === 'decode' });
      await a.paused;
      assert.deepEqual(await a.run({ explicit: true }), { ok: false, code: 'BUSY' });
      if (edit === 'offset') {
        a.h.events.get('offset:set')({ trackId: 'hand', offset: offsetMs });
        assert.equal(a.h.ctx.trackOffsets.get('hand'), offsetMs);
      } else {
        const text = '新版歌詞 ' + scenario;
        a.h.events.get('lyrics:manual')({
          trackId: 'hand', lyrics: '[00:01.00]' + text, lyricsType: 'lrc',
          parsedLyrics: [{ time: 1000, text }], edited: true, keepOffset: true,
        });
        assert.equal(a.h.manualLyricsCache.get('hand').parsedLyrics[0].text, text);
      }
      const current = a.h.manualLyricsCache.get('hand');
      const currentOffset = a.h.ctx.trackOffsets.get('hand');
      const before = a.h.emitted.length;
      a.release();
      assert.deepEqual(await result, { ok: true, applied: false, reason: 'CHANGED' }, phase + ' / ' + edit);
      assert.equal(a.h.manualLyricsCache.get('hand'), current);
      assert.equal(a.h.ctx.trackOffsets.get('hand'), currentOffset);
      assert.equal(a.h.emitted.length, before);
    } finally {
      a.release();
      a.restore();
    }
  }
});

test('undo restores a file offset when automatic alignment started without an explicit map entry', async () => {
  for (let trial = 0; trial < 12; trial++) {
    const f = autoSyncHarness({ accepted: true });
    try {
      const original = (140 + trial * 21) * (trial % 2 ? -1 : 1);
      f.h.ctx.playState.currentTrack.lrcOffset = original;
      f.h.ctx.playState.currentOffset = original;
      assert.equal(f.h.ctx.trackOffsets.has('hand'), false);
      assert.equal((await f.run({ explicit: true })).offsetMs, 640);
      const response = await new Promise((resolve) => f.h.events.get('offset:auto-undo')({ trackId: 'hand' }, resolve));
      assert.equal(response.ok, true);
      assert.equal(f.h.ctx.trackOffsets.has('hand'), false);
      assert.equal(f.h.ctx.playState.currentOffset, original);
      assert.deepEqual(f.h.emitted.filter(([ev]) => ev === 'offset:update').at(-1)[1], { trackId: 'hand', offset: original });
      assert.equal(f.h.ctx.playState.currentTrack.lyricsOffsetsBySource.kugou, original);
    } finally { f.restore(); }
  }
});

test('自動對時逐句校正後，偏移一樣也不能用還原蓋掉後來的手動歌詞', async () => {
  const f = autoSyncHarness({ accepted: true, handEdited: false });
  try {
    const applied = await f.run({ explicit: true });
    assert.equal(applied.applied, true);
    assert.ok(applied.retimedLines > 0, '有逐句校正，還原才會碰到歌詞內容');
    const text = '最後手動修正的那一句';
    f.h.events.get('lyrics:manual')({
      trackId: 'hand', lyrics: '[00:02.00]' + text, lyricsType: 'lrc', source: 'kugou',
      parsedLyrics: [{ time: 2000, text }], edited: true, keepOffset: true,
    });
    const latest = f.h.manualLyricsCache.get('hand');
    const offsetBeforeUndo = f.h.ctx.trackOffsets.get('hand');
    assert.equal(latest.parsedLyrics[0].text, text);
    assert.equal(offsetBeforeUndo, applied.offsetMs);
    const before = f.h.emitted.length;
    const result = await new Promise(resolve => f.h.events.get('offset:auto-undo')({ trackId: 'hand' }, resolve));
    assert.deepEqual(result, { ok: false, code: 'CHANGED' });
    assert.equal(f.h.manualLyricsCache.get('hand'), latest);
    assert.equal(f.h.ctx.trackOffsets.get('hand'), offsetBeforeUndo);
    assert.equal(f.h.emitted.length, before, '不推播回滾的歌詞或偏移');
  } finally { f.restore(); }
});

test('沒再修改歌詞時仍可還原自動對時校正的歌詞及偏移', async () => {
  const f = autoSyncHarness({ accepted: true, handEdited: false });
  try {
    f.h.ctx.trackOffsets.set('hand', 130);
    const applied = await f.run({ explicit: true });
    assert.ok(applied.retimedLines > 0);
    const result = await new Promise(resolve => f.h.events.get('offset:auto-undo')({ trackId: 'hand' }, resolve));
    assert.deepEqual(result, { ok: true, restoredLyrics: true });
    assert.deepEqual(shape(f.h.manualLyricsCache.get('hand').parsedLyrics), shape(f.lines));
    assert.equal(f.h.ctx.trackOffsets.get('hand'), 130);
  } finally { f.restore(); }
});

test('piecewise survives unavailable worker, undo restores lines and absent offset, manual edits protected', async () => {
  for (const handEdited of [true, false]) {
    const a = autoSyncHarness({ accepted: true, handEdited, step: true });
    try {
      const r = await a.run({ explicit: true });
      assert.equal(r.applied, !handEdited);
      if (!handEdited) {
        assert.deepEqual(a.calls.bases, [640, -11360]);
        assert.equal(a.h.manualLyricsCache.get('hand').parsedLyrics[1].time, 16000);
        const undo = await new Promise(resolve => a.h.events.get('offset:auto-undo')({ trackId: 'hand' }, resolve));
        assert.equal(undo.restoredLyrics, true);
        assert.equal(a.h.ctx.trackOffsets.has('hand'), false);
      }
      assert.deepEqual(a.h.manualLyricsCache.get('hand').parsedLyrics, a.lines);
    } finally { a.restore(); }
  }
});
