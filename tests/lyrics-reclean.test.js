'use strict';
// 歌曲庫歌詞重洗：舊歌照新清洗規則重解析，只接受「純刪名單行」，保住羅馬化與手動修改。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { planReclean, recleanLibrary, RECLEAN_VERSION } = require('../server/services/lyrics-reclean');

const line = (time, text, extra = {}) => ({ time, text, ...extra });
// 假解析器：把原始文字一行一行轉成 { time, text }，去掉「作曲：」開頭的行
const parse = (raw) => raw.split('\n').map((s, i) => line(i * 1000, s)).filter((l) => !l.text.startsWith('作曲：'));
const raw = (...rows) => rows.join('\n');

test('只刪名單行：留下的行沿用原本物件（拼音不丟）', () => {
  const stored = [line(0, '作曲：某人', { phonetic: 'zuo qu' }), line(1000, '第一句', { phonetic: 'di yi ju' }),
    line(2000, '第二句', { phonetic: 'di er ju' }), line(3000, '第三句', { phonetic: 'di san ju' })];
  const lines = planReclean(stored, raw('作曲：某人', '第一句', '第二句', '第三句'), 'krc', parse);
  assert.deepEqual(lines.map((l) => l.text), ['第一句', '第二句', '第三句']);
  assert.equal(lines[0], stored[1]);
});

test('結果相同、手動諧音、格式不支援、異常大砍、變多、對不上：一律不動', () => {
  const same = [line(0, 'a'), line(1000, 'b'), line(2000, 'c')];
  assert.equal(planReclean(same, raw('a', 'b', 'c'), 'lrc', parse), null);
  const manual = [line(0, '作曲：x'), line(1000, 'a', { xieyinManual: true }), line(2000, 'b'), line(3000, 'c')];
  assert.equal(planReclean(manual, raw('作曲：x', 'a', 'b', 'c'), 'krc', parse), null);
  assert.equal(planReclean([line(0, '作曲：x'), line(1000, 'a')], raw('作曲：x', 'a'), 'txt', parse), null);
  const many = Array.from({ length: 20 }, (_, i) => line(i * 1000, `l${i}`));
  assert.equal(planReclean(many, raw('only', 'one'), 'krc', parse), null, '砍掉超過七成視為異常');
  assert.equal(planReclean(same.slice(0, 2), raw('a', 'b', 'c'), 'krc', parse), null, '新結果比原本多就不套用');
  // 重解析跟原本對不上（實例：TTML 聲部代號 a 黏在句首）：整首不碰
  const drift = [line(0, '作曲：x'), line(1000, '好啊'), line(2000, 'b'), line(3000, 'c')];
  assert.equal(planReclean(drift, raw('作曲：x', 'a好啊', 'b', 'c'), 'krc', parse), null);
});

test('聲部以新解析為準：舊的「Piano」聲部從正文拿掉', () => {
  const stored = [line(0, '作曲：x'), line(1000, '还痛吗', { singer: 'Piano', singerLabel: 'Piano', phonetic: 'hai tong ma' }),
    line(2000, 'b'), line(3000, 'c')];
  const lines = planReclean(stored, raw('作曲：x', '还痛吗', 'b', 'c'), 'krc', parse);
  assert.equal(lines[0].singerLabel, undefined);
  assert.equal(lines[0].phonetic, 'hai tong ma');
});

test('整個歌曲庫跑一次：只改純刪行的歌、同步播放清單、寫標記後不再跑', async () => {
  const entries = {
    a: { id: 'a', title: 'A', lyricsType: 'krc', lyrics: raw('作曲：x', '第一句', '第二句', '第三句'),
      parsedLyrics: [line(0, '作曲：x', { phonetic: 'p' }), line(1000, '第一句', { phonetic: 'p1' }), line(2000, '第二句', { phonetic: 'p2' }), line(3000, '第三句', { phonetic: 'p3' })] },
    b: { id: 'b', title: 'B', lyricsType: 'krc', lyrics: raw('x', 'y', 'z'), parsedLyrics: [line(0, 'x'), line(1000, 'y'), line(2000, 'z')] },
    m: { id: 'm', title: 'M', lyricsType: 'krc', lyrics: raw('作曲：x', '1', '2', '3'), manualLyrics: { lyrics: 'k' },
      parsedLyrics: [line(0, '作曲：x'), line(1000, '1'), line(2000, '2'), line(3000, '3')] },
    n: { id: 'n', title: 'N', lyricsType: 'krc', lyrics: raw('作曲：x', '新句', '第二句', '第三句'),
      parsedLyrics: [line(0, '作曲：x'), line(1000, '舊句'), line(2000, '第二句'), line(3000, '第三句')] },
  };
  const writes = [];
  const libraryStore = {
    getLibrary: () => Object.values(entries),
    getEntry: (id) => entries[id],
    updateMeta: (id, partial) => { writes.push(id); entries[id] = { ...entries[id], ...partial }; },
  };
  const synced = [];
  const markerFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reclean-')), 'lyrics-reclean.json');
  const opts = { libraryStore, parse, onUpdated: (id) => synced.push(id), markerFile };

  assert.deepEqual(await recleanLibrary(opts), ['a']);
  assert.deepEqual(writes, ['a']);
  assert.deepEqual(synced, ['a']);
  assert.deepEqual(entries.a.parsedLyrics.map((l) => l.phonetic), ['p1', 'p2', 'p3']);
  assert.equal(entries.m.parsedLyrics.length, 4, '手動指定歌詞的歌不碰');
  assert.equal(entries.n.parsedLyrics.length, 4, '有一行對不上就整首不碰');
  assert.equal(JSON.parse(fs.readFileSync(markerFile, 'utf8')).version, RECLEAN_VERSION);

  writes.length = 0;
  assert.deepEqual(await recleanLibrary(opts), []);
  assert.equal(writes.length, 0, '有標記就不再跑');
});

test('媒體庫來源是手動貼或上傳時，即使近期快取早已移除，也不重洗使用者的歌詞', async () => {
  const text = raw('作曲：合成開場詞', '第一句', '第二句', '第三句');
  const stored = text.split('\n').map((word, i) => line(i * 1000, word));
  const record = (id, lyricsSource, extra = {}) => ({ id, lyricsSource, lyricsType: 'lrc', lyrics: text,
    parsedLyrics: stored.map(value => ({ ...value })), ...extra });
  const entries = new Map([
    ['old-pasted', record('old-pasted', 'manual')],
    ['still-cached', record('still-cached', 'manual')],
    ['provider', record('provider', 'qqmusic')],
    ['provider-picked', record('provider-picked', 'kugou')],
    ['edited', record('edited', 'lrclib', { lyricsEdited: true })],
  ]);
  const cached = { id: 'still-cached', source: 'manual', lyrics: text, lyricsType: 'lrc', parsedLyrics: stored };
  const picked = { id: 'provider-picked', source: 'kugou', lyrics: text, lyricsType: 'lrc', parsedLyrics: stored };
  const updates = [], rewrites = [];
  const result = await recleanLibrary({
    libraryStore: {
      getLibrary: () => [...entries.values()], getEntry: id => entries.get(id),
      updateMeta: (id, partial) => { entries.set(id, { ...entries.get(id), ...partial }); updates.push(id); },
      isLyricsLocked: entry => entry.id === 'still-cached' || entry.id === 'provider-picked' || entry.lyricsSource === 'manual',
    },
    parse, manual: { list: () => [cached, picked], replace: id => { rewrites.push(id); return true; } },
  });
  assert.deepEqual(result, ['provider', 'provider-picked']);
  assert.deepEqual(updates, result); assert.deepEqual(rewrites, ['provider-picked']);
  for (const id of ['old-pasted', 'still-cached', 'edited']) assert.deepEqual(entries.get(id).parsedLyrics, stored);
  assert.equal(entries.get('provider').parsedLyrics.length, 3);
});

test('啟動流程有接上重洗，播放清單副本也會同步', () => {
  const index = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  assert.match(index, /lyrics-reclean'\)\.recleanLibrary\(/);
  assert.match(index, /onUpdated: \(id, lines, previous\) => socketApi\.replaceTrackParsedLyrics\(id, lines, previous\)/);
  const socket = fs.readFileSync(path.join(__dirname, '../server/routes/socket-handler.js'), 'utf8');
  assert.match(socket, /replaceTrackParsedLyrics\(trackId, parsedLyrics, previous\)/);
  // 歌詞選擇器選定的那份也要交給重洗（还痛吗：只洗歌曲庫，第一次播放就被選定的舊歌詞蓋回去）
  assert.match(index, /list: \(\) => socketApi\.listManualLyrics\(\)/);
  assert.match(index, /replace: \(id, lines, expected\) => socketApi\.replaceManualParsedLyrics\(id, lines, expected\)/);
  assert.match(socket, /listManualLyrics\(\)/);
  assert.match(socket, /replaceManualParsedLyrics\(trackId, parsedLyrics, expected\)/);
});

test('歌詞選擇器選定的歌詞也重洗；使用者自己貼上的、手動諧音的不碰', async () => {
  const krc = raw('作曲：x', '第一句', '第二句', '第三句');
  const stale = () => [line(0, '作曲：x'), line(1000, '第一句', { phonetic: 'p1' }), line(2000, '第二句'), line(3000, '第三句')];
  const cache = new Map([
    ['picked', { lyrics: krc, lyricsType: 'krc', source: 'kugou', parsedLyrics: stale() }],
    ['pasted', { lyrics: krc, lyricsType: 'krc', source: 'manual', parsedLyrics: stale() }],
    ['xieyin', { lyrics: krc, lyricsType: 'krc', source: 'qqmusic', parsedLyrics: stale().map((l) => ({ ...l, xieyinManual: true })) }],
  ]);
  const manual = {
    list: () => [...cache].map(([id, entry]) => ({ id, ...entry })),
    replace: (id, lines) => { cache.set(id, { ...cache.get(id), parsedLyrics: lines }); return true; },
  };
  const libraryStore = { getLibrary: () => [], getEntry: () => null, updateMeta() {} };
  const synced = [];
  const changed = await recleanLibrary({ libraryStore, parse, manual, onUpdated: (id) => synced.push(id) });
  assert.deepEqual(changed, ['picked']);
  assert.deepEqual(synced, ['picked'], '播放清單裡的副本也要一起換');
  assert.deepEqual(cache.get('picked').parsedLyrics.map((l) => l.text), ['第一句', '第二句', '第三句']);
  assert.equal(cache.get('picked').parsedLyrics[0].phonetic, 'p1', '留下的行沿用原本物件');
  assert.equal(cache.get('pasted').parsedLyrics.length, 4, '自己貼上的歌詞不碰');
  assert.equal(cache.get('xieyin').parsedLyrics.length, 4, '有手動諧音的不碰');
});

test('純音樂佔位歌詞：清成沒有歌詞並通知面板；鎖定、有正文、手動歌詞的不碰', async () => {
  const { LyricsEngine } = require('../server/services/lyrics-engine');
  const placeholder = '[00:00.00]此歌曲为没有填词的纯音乐，请您欣赏';
  const entries = {
    p: { id: 'p', title: 'P', lyricsType: 'lrc', lyrics: placeholder, parsedLyrics: [] },
    locked: { id: 'locked', title: 'L', lyricsType: 'lrc', lyrics: placeholder, parsedLyrics: [], lyricsLocked: true },
    text: { id: 'text', title: 'T', lyricsType: 'lrc', lyrics: placeholder, parsedLyrics: [line(0, '使用者自己補的一句')] },
    m: { id: 'm', title: 'M', lyricsType: 'lrc', lyrics: placeholder, parsedLyrics: [], manualLyrics: { lyrics: 'k' } },
  };
  const libraryStore = {
    getLibrary: () => Object.values(entries),
    getEntry: (id) => { const { lyricsLocked, ...rest } = entries[id]; return rest; }, // 原始 entry 沒有鎖定欄位
    updateMeta: (id, partial) => { entries[id] = { ...entries[id], ...partial }; },
  };
  const cleared = [];
  const changed = await recleanLibrary({
    libraryStore, parse: (r, t) => LyricsEngine.parseByType(r, t),
    isPlaceholder: (r, t) => LyricsEngine.isNoLyricsPlaceholder(r, t), onCleared: (id) => cleared.push(id),
  });
  assert.deepEqual(changed, ['p']);
  assert.deepEqual(cleared, ['p']);
  assert.equal(entries.p.lyrics, '');
  assert.equal(entries.locked.lyrics, placeholder);
  assert.equal(entries.text.lyrics, placeholder);
  assert.equal(entries.m.lyrics, placeholder);
});

test('啟動流程的重洗有接上純音樂佔位清理', () => {
  const index = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  assert.match(index, /isPlaceholder:\s*\(raw, type\) => LyricsEngine\.isNoLyricsPlaceholder/);
  assert.match(index, /onCleared:[^\n]*library:lyrics-updated[^\n]*hasLyrics: false/);
});

// Exercise the actual saved-list commands, startup callback, playback event and
// Library service; only disk persistence, Socket.IO transport and media are isolated.
const vm = require('node:vm');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { LyricsEngine } = require('../server/services/lyrics-engine');
const recleanSource = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const copy = x => JSON.parse(JSON.stringify(x));
function sliceSource(src, from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, from);
  return src.slice(a, b);
}
function load(p, deps = {}) {
  const mod = { exports: {} };
  vm.runInThisContext('(function(module,require,setTimeout,clearTimeout){' + recleanSource(p) + '\n})', { filename: p })(
    mod,
    n => { assert.ok(Object.hasOwn(deps,n), 'Unmodeled require '+p+' '+n); return deps[n]; },
    () => ({}), () => {});
  return mod.exports;
}
const logger = { createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }) };
const exits = { onExit() {} };
const trackSchema = require('../server/utils/track-schema');
const socketBody = sliceSource(recleanSource('server/routes/socket-handler.js'),'    replaceTrackParsedLyrics(', '    // 練唱音高分析用');
const getApi = vm.runInThisContext('(function(ctx,isDeepStrictEqual,sanitizeParsedLyrics){ return {' + socketBody + '}; })');
const serverSource = recleanSource('server/index.js');
const getRecleanArgs = vm.runInThisContext('(function(socketApi){return {'
   +sliceSource(serverSource,'      onUpdated: (id, lines','      isPlaceholder:')
   +sliceSource(serverSource,'      manual: {\n        list: () => socketApi.listManualLyrics(),','      log,\n      markerFile: path.join(dataDir, \'lyrics-reclean.json\')')
   +'};})');
const oldRaw = '[00:00]composer: synthetic credit\n[00:02]first old phrase\n[00:06]second old phrase\n[00:12]third old phrase';
const altRaw = '[00:04]new first phrase\n[00:09]new second phrase\n[00:15]new third phrase';
const parseReal = (raw, type = 'lrc') => LyricsEngine.parseByType(raw, type);
const oldLines = [{ time: 0, text: 'composer: synthetic credit' }, ...parseReal(oldRaw)];
const newLines = parseReal(altRaw);
const fresh = ()=>({id:'song_fixture',title:'Synthetic song',artist:'Synthetic',filename:'fixture.wav',source:'local',lyrics:oldRaw,lyricsSource:'lrclib',lyricsType:'lrc',parsedLyrics:copy(oldLines)});
const alt = (extra={})=>({...fresh(),lyrics:altRaw,lyricsSource:'lrcred',parsedLyrics:copy(newLines),...extra});
function fixture() {
  const disk = new Map([['/fixture/audio/fixture.wav','dummy media file']]);
  let libraryDisk = {[fresh().id]: fresh()};
  const errno = () => Object.assign(new Error('fixture missing'),{code:'ENOENT'});
  const loadStore = () => load('server/services/library-store.js',{
    fs:{existsSync:p=>disk.has(p)||disk.has(p.replaceAll('\\','/')),statSync:p=>{if(!disk.has(p))throw errno();return {isFile:()=>true,size:5};},mkdirSync(){},readdirSync:()=>['fixture.wav'],unlinkSync:p=>disk.delete(p),
      readFileSync(p){if(!disk.has(p)) throw errno(); return disk.get(p);}},
    path,crypto,'../utils/logger':logger,'../utils/exit-hooks':exits,
    './json-store':{createJsonStore:(schema)=>({load:()=>copy(libraryDisk),save:(records)=>{libraryDisk=copy(schema.serialize(records).entries);return true;}}),
      atomicWrite:(p,value)=>disk.set(p,JSON.stringify(value))},
    '../utils/track-schema':trackSchema,'../utils/japanese-song':load('server/utils/japanese-song.js'),
    '../utils/app-paths':{dataDir:'/fixture/data',downloadsDir:'/fixture/audio'},
  });
  const libraryStore = loadStore();
  const sent = [], handlers = new Map();
  const io = {emit() {},to(room){return {emit:(event,payload)=>sent.push({room,event,payload:copy(payload)})};}};
  const socket = {id:'fixture',clientType:'controller',on:(event,fn)=>handlers.set(event,fn),emit:(type,x)=>sent.push({event:type,payload:x})};
  const ctx = {
    playState:{playlist:[],currentTrack:null}, session:{songs:[]}, trackOffsets:new Map(), trackPitch:new Map(), trackSpeed:new Map(),
    manualLyricsCache:new Map(),
    getPublicPlaylist:()=>ctx.playState.playlist, getReadOnlyPlaylist:()=>[],
    getEffectiveLyrics:id=>ctx.manualLyricsCache.get(id)||null, redactTrackForReadOnly:t=>t,
    persistState() {}, emitSetlist(){}, recordSessionSong(){}, broadcastState(){},
  };
  libraryStore.setLyricsLockedProvider(id=>ctx.manualLyricsCache.has(id));
  const deps = {
    '../../utils/logger':logger,'../../utils/socket-broadcast':load('server/utils/socket-broadcast.js'),
    '../../services/library-store':libraryStore,'../../utils/track-schema':trackSchema,
  };
  const exportFiles = new Map();
  const playlist = load('server/routes/handlers/playlist.js',{...deps,'node:crypto':crypto,
    '../../services/playlist-export-store':{save(name,state){exportFiles.set(name,copy(state));return name;},load:name=>copy(exportFiles.get(name))},
    '../../services/lyric-offset-sync':{getSuggestedOffset:()=>assert.fail('outside query')},
  });
  const registerPlayback = load('server/routes/handlers/playback.js',{...deps,
    '../../services/romanizer':{needsRomanization:()=>false,needsFurigana:()=>false,addRomanization:()=>assert.fail('foreign worker')},
    '../../services/usage-telemetry':{recordIncident:()=>assert.fail('unexpected playback failure')},
    '../../../public/js/lyric-template-defaults':{TEMPLATE_IDS:[]},
    '../emergency-hide':{setEmergencyHide(){}},'../../../public/js/playback-sequence':load('public/js/playback-sequence.js'),
  });
  playlist(io, socket, ctx);
  registerPlayback(io, socket, ctx);
  const call = (event,...args)=>handlers.get(event)(...args);
  const api = getApi(ctx,isDeepStrictEqual,trackSchema.sanitizeParsedLyrics);
  return { ctx, restartLibrary: loadStore, libraryStore,
    async reclean() {
      return recleanLibrary({libraryStore,parse:parseReal,...getRecleanArgs(api)});
    },
    importSaved(...rows) {
      call('playlist:import',{playlist:rows},out=>assert.equal(out.ok,true));
      call('playlist:export-save','fixture',out=>assert.equal(out.ok,true));
      ctx.playState.playlist=[];
      call('playlist:import-saved','fixture',out=>assert.equal(out.ok,true));
      assert.equal(ctx.playState.playlist.length,rows.length);
    },
    play(i=0) {
      const t = ctx.playState.playlist[i];
      call('play:track',{id:t.id,title:t.title,entryId:t.entryId});
      return sent.find(r=>r.event==='play:track'&&r.room==='access:read-only')?.payload;
    },
  };
}

test('recleaning the Library cannot mix another imported lyric revision into playback and the saved lyrics shard', async () => {
  const f = fixture();
  f.importSaved(alt(), fresh());
  assert.notEqual(f.ctx.playState.playlist[0].entryId, f.ctx.playState.playlist[1].entryId);
  assert.equal(f.ctx.manualLyricsCache.size, 0);
  assert.equal(f.libraryStore.getEntry(fresh().id).lyrics, oldRaw);
  assert.deepEqual(await f.reclean(), [fresh().id]);
  const [imported, matching] = f.ctx.playState.playlist;
  assert.equal(imported.parsedLyrics[0].text, 'new first phrase');
  assert.equal(matching.parsedLyrics[0].text, 'first old phrase');
  assert.equal(matching.parsedLyrics.length, 3);
  const out = f.play();
  assert.equal(out.lyrics, altRaw);
  assert.equal(out.lyricsSource, 'lrcred');
  assert.equal(out.parsedLyrics[0].text, 'new first phrase');
  assert.equal(f.libraryStore.saveNow(), true);
  const loaded = f.restartLibrary().getEntry(fresh().id);
  assert.equal(loaded.lyrics, altRaw);
  assert.equal(loaded.parsedLyrics[0].text, 'new first phrase');
});

test('reclean preserves same-raw edits and same-ID other sources/formats while still cleaning the selected cache', async () => {
  const f = fixture();
  const edit = copy(oldLines);
  edit[1].xieyin = 'newly confirmed reading';
  edit[1].xieyinManual = true;
  f.importSaved(fresh(), { ...fresh(), parsedLyrics: edit },
    { ...fresh(), lyricsType: 'krc' }, { ...fresh(), lyricsSource: 'paxsenix' });
  f.ctx.playState.currentTrack = alt();
  await f.reclean();
  const [matching, edited, differentType, differentSource] = f.ctx.playState.playlist;
  assert.equal(matching.parsedLyrics.length, 3);
  assert.equal(edited.parsedLyrics.length, 4);
  assert.equal(edited.parsedLyrics[1].xieyin, 'newly confirmed reading');
  assert.equal(differentType.parsedLyrics.length, 4);
  assert.equal(differentSource.parsedLyrics.length, 4);
  assert.equal(f.ctx.playState.currentTrack.parsedLyrics[0].text, 'new first phrase');

  const chosen = fixture();
  const chosenRaw = oldRaw.replace(/old phrase/g, 'selected verse');
  const selected = { ...fresh(), lyrics: chosenRaw, lyricsSource: 'kugou', parsedLyrics: [oldLines[0], ...parseReal(chosenRaw)] };
  chosen.importSaved({ ...selected, manualLyrics: {
    lyrics: selected.lyrics, lyricsType: 'lrc', source: 'kugou', parsedLyrics: selected.parsedLyrics,
  } }, alt());
  await chosen.reclean();
  assert.equal(chosen.ctx.manualLyricsCache.get('song_fixture').parsedLyrics[0].text, 'first selected verse');
  assert.equal(chosen.ctx.playState.playlist[0].parsedLyrics[0].text, 'first selected verse');
  assert.equal(chosen.ctx.playState.playlist[1].parsedLyrics[0].text, 'new first phrase');
});
