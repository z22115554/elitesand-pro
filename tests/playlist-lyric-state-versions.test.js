'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function cut(s,a,b){
 const x=s.indexOf(a),y=s.indexOf(b,x+a.length);
 assert.ok(x>=0&&y>x,a);
 return s.slice(x,y);
}
const stateSource = read('server/state/app-state.js');
const stateSlices = cut(stateSource, 'const LYRIC_FIELDS =', '// OBS / setlist renderers')
  + cut(stateSource, '  // 狀態還原與持久化', '  // 一次性設定修正')
  + cut(stateSource, '  function persistState(callback) {', '  // library.json 的 debounce');
const plain=x=>JSON.parse(JSON.stringify(x));
function moduleOf(p,dependencies={}){
 const mod={exports:{}};
 vm.runInThisContext('(function(module,require,setTimeout,clearTimeout){'+read(p)+'\n})',{filename:p})(mod,n=>{
   assert.ok(Object.hasOwn(dependencies,n),p+':'+n); return dependencies[n];
 },()=>({}),()=>{});
 return mod.exports;
}
const dir='/synthetic',data=dir+'/data',downloads=dir+'/downloads';
const schema=moduleOf('server/utils/track-schema.js',{path,crypto});
const logger={createLogger:()=>({info(){},warn(){},error(){},debug(){}})};
const slim={id:'fixture_song',title:'synthetic',filename:'fixture.wav',source:'local',lyricsType:'lrc',lyricsSource:'lrclib'};
const known={...slim,lyrics:'[00:02]library A',parsedLyrics:[{time:2000,duration:900,text:'library A'}]};
const doc=JSON.stringify({id:known.id,lyrics:known.lyrics,parsedLyrics:known.parsedLyrics});
const B={...slim,lyricsType:'krc',lyricsSource:'kugou',lyrics:'[4000,900]<0,900,0>saved B',parsedLyrics:[{time:4000,duration:900,text:'saved B',words:[{text:'saved B',start:0,duration:900}]}]};
const h=crypto.createHash('sha256').update(slim.id).digest('hex').slice(0,40);
const j=moduleOf('server/utils/japanese-song.js'), br=moduleOf('server/utils/socket-broadcast.js'), seq=moduleOf('public/js/playback-sequence.js');
const appHelpers=vm.runInThisContext('(function({libraryStore,MAX_PLAYLIST_SIZE,sanitizeTrack,sanitizeParsedLyrics,KNOWN_LYRIC_SOURCES,LYRICS_TYPES,stateStore,playState,trackOffsets,trackPitch,trackVolume,trackTemplate,trackJizuraSalt,trackSpeed,trackSyncConfirmed,manualLyricsCache,session,bgmSettingsSchema,oneTimeFixes,playlistEntryId}){'+stateSlices+'\nreturn { restorePersistedPlaylist, persistState, recoverUnreadableRestoredLyrics: typeof recoverUnreadableRestoredLyrics === "function" ? recoverUnreadableRestoredLyrics : undefined };})');
function lab({manual=false,overlay={},legacyCompact=false,explicitClear=false}={}){let stateBytes,readCount=0;const files=new Map(),events=[], routes=new Map(),exits={onExit(){}};
 const lib=()=>moduleOf('server/services/library-store.js',{path,crypto,'../utils/logger':logger,'../utils/track-schema':schema,'../utils/japanese-song':j,'../utils/exit-hooks':exits,
 '../utils/app-paths':{dataDir:data,downloadsDir:downloads},fs:{readFileSync(p){assert.equal(p,path.join(data,'library-lyrics',h+'.json'));readCount++;return doc;},
 existsSync:p=>p===path.join(downloads,slim.filename),statSync:p=>({isFile:()=>true,size:1024})},
 './json-store':{createJsonStore:()=>({load:()=>({[slim.id]:{...slim}})})}});
 let libraryStore=lib(), ctx, helpers;
 const io={emit(){},to(room){return {emit(event,packet){
  if(event==='play:track') assert.equal(Object.getOwnPropertySymbols(packet).length,0,'provenance is not a playback field');
  events.push({room,event,packet:plain(packet)});
 }};}};

 const socket={id:'fixture',clientType:'controller',on(event,fn){routes.set(event,fn);},emit(){assert.fail('unexpected audio failure');}};
 function instance(previous) {
   ctx={...Object.fromEntries(['trackOffsets','trackPitch','trackVolume','trackTemplate','trackJizuraSalt','trackSpeed','manualLyricsCache'].map(k=>[k,new Map()])),trackSyncConfirmed:new Set(),
    playState:{playlist:[],playedEntryIds:new Set(),bgmSettings:{}},session:{songs:[]},oneTimeFixes:{},
    getPublicPlaylist:()=>ctx.playState.playlist,getReadOnlyPlaylist:()=>[],emitSetlist(){},broadcastState(){},recordSessionSong(){},
    getEffectiveLyrics:id=>ctx.manualLyricsCache.get(id)||null,
    playlistEntryId:t=>t?.entryId||null,bgmSettingsSchema:{clampSettings:()=>({})},
    stateStore:{CURRENT_STATE_SCHEMA_VERSION:3,scheduleSave(fn){
     const snapshot=fn();
     for(const row of snapshot.playlist){
      if (libraryStore.isEntryDurable(row.id)) assert.equal(Object.getOwnPropertySymbols(row).length,0,'no provenance in compact state');
     }
     stateBytes=JSON.stringify(snapshot);
    }}};
   helpers=appHelpers({...ctx,...schema,libraryStore});
   ctx.persistState=helpers.persistState;
   ctx.recoverUnreadableRestoredLyrics=helpers.recoverUnreadableRestoredLyrics;
   if(previous){ctx.playState.playlist=helpers.restorePersistedPlaylist(previous.playlist);
      for(const t of Object.entries(previous.manualLyrics))ctx.manualLyricsCache.set(...t);}
   const regular={'../../utils/logger':logger,'../../utils/socket-broadcast':br,'../../utils/track-schema':schema,'../../services/library-store':libraryStore};
   moduleOf('server/routes/handlers/playlist.js',{...regular,'node:crypto':crypto,
    '../../services/playlist-export-store':{save(name,s){files.set(name,plain(s));return name;},load:n=>files.get(n)},
    '../../services/lyric-offset-sync':{getSuggestedOffset(){assert.fail('unexpected provider IO');}}})(io,socket,ctx);
   moduleOf('server/routes/handlers/playback.js',{...regular,
    '../../services/romanizer':{needsRomanization:()=>false,needsFurigana:()=>false,addRomanization:()=>assert.fail('worker')},
    '../../services/usage-telemetry':{recordIncident:()=>assert.fail('telemetry')},
    '../emergency-hide':{setEmergencyHide(){}},'../../../public/js/playback-sequence':seq,'../../../public/js/lyric-template-defaults':{TEMPLATE_IDS:[]}})(io,socket,ctx);
 }
 instance();
 const call=(evt,arg)=>{let out;routes.get(evt)(arg,x=>out=x);assert.equal(out?.ok,true,evt);return out;};
 const baseLyrics=overlay.lyricsType==='lrc'?'[00:04]saved B':B.lyrics;
 const row={...B,lyrics:baseLyrics,...overlay,...(explicitClear?{lyrics:null,parsedLyrics:null}:{}),...(manual?{manualLyrics:{lyrics:'[00:04]confirmed manual B',lyricsType:'lrc',parsedLyrics:[{time:4000,text:'confirmed manual B'}],source:'manual',timestamp:4}}:{})};
 assert.equal(libraryStore.isEntryDurable(B.id),true);
 call('playlist:import',{playlist:[row]});
 call('playlist:export-save','fixture');
 call('playlist:import-saved','fixture');
 assert.equal(ctx.playState.playlist[0].parsedLyrics?.[0]?.text,explicitClear?undefined:'saved B');
 assert.equal(files.get('fixture').playlist[0].lyrics,row.lyrics);
 const state=JSON.parse(stateBytes);
 const containedBeforeRestart=Object.hasOwn(state.playlist[0],'lyrics');
 const originalBytes=files.get('fixture').playlist[0].lyrics;
 if(legacyCompact){delete state.playlist[0].lyrics;delete state.playlist[0].parsedLyrics;}
 libraryStore=lib();instance(state);
 const rowAfter=ctx.playState.playlist[0];

 const restored=rowAfter.parsedLyrics[0].text;
 const internalSymbols=Object.getOwnPropertySymbols(rowAfter);
 assert.ok(internalSymbols.every(key=>!Object.getOwnPropertyDescriptor(rowAfter,key).enumerable));
 call('playlist:update',[{id:rowAfter.id,title:rowAfter.title,entryId:rowAfter.entryId,artist:rowAfter.artist,performer:rowAfter.performer}]);
 assert.deepEqual(Object.getOwnPropertySymbols(ctx.playState.playlist[0]),internalSymbols,
  'summary reorder retains row provenance without serializing it');
 const resaved=JSON.parse(stateBytes);
 routes.get('play:track')({id:rowAfter.id,entryId:rowAfter.entryId,title:rowAfter.title,autoplay:false});
 const published=events.find(e=>e.room==='access:read-only'&&e.event==='play:track').packet;
 return {containedBeforeRestart, resaved:Object.hasOwn(resaved.playlist[0],'lyrics'), originalBytes, before:B.parsedLyrics[0].text, restored,
    published:[published.lyricsType,published.lyricsSource,published.parsedLyrics[0]?.text], reads:readCount, libraryNow:libraryStore.getEntry(slim.id).parsedLyrics[0].text};
}

for (const [label, overlay] of [
 ['different source and format', {}],
 ['different source, same format', {lyricsType:'lrc'}],
 ['same source, different format', {lyricsSource:'lrclib'}],
]) {
 test(`a saved playlist's own lyrics survive restart: ${label}`, () => {
  const result=lab({overlay});
  assert.equal(result.originalBytes,overlay.lyricsType==='lrc'?'[00:04]saved B':B.lyrics,'the original export is unchanged');
  assert.equal(result.containedBeforeRestart,true);
  assert.equal(result.resaved,true,'the subsequent reordered state keeps the explicit fallback');
  assert.equal(result.restored,'saved B');
  assert.equal(result.published[2],'saved B');
 });
}

test('same known source and format stay compact, with no new version claim', () => {
 const result=lab({overlay:{lyricsType:'lrc',lyricsSource:'lrclib'}});
 assert.equal(result.containedBeforeRestart,false);
 assert.equal(result.restored,'library A');
});

test('legacy unknown source and a cleared lyric payload keep the existing compaction policy', () => {
 const legacy=lab({overlay:{lyricsType:'lrc',lyricsSource:null}});
 const cleared=lab({explicitClear:true});
 const whitespace=lab({overlay:{lyrics:'   '}});
 assert.equal(legacy.containedBeforeRestart,false);
 assert.equal(cleared.containedBeforeRestart,false);
 assert.equal(cleared.originalBytes,null);
 assert.equal(whitespace.containedBeforeRestart,false);
});

test('the existing manually chosen lyric authority still wins', () => {
 const result=lab({manual:true});
 assert.equal(result.containedBeforeRestart,false);
 assert.equal(result.published[2],'confirmed manual B');
});

test('reordering a legacy compact row never promotes its inherited library lyrics', () => {
 const result=lab({legacyCompact:true});
 assert.equal(result.restored,'library A');
 assert.equal(result.resaved,false);
});

test('2,000 ordinary same-version rows remain compact without full lyric reads', () => {
 const rows=Array.from({length:2000},(_,i)=>({
  ...known,id:`synthetic-${i}`,entryId:`entry-${i}`,filename:`synthetic-${i}.wav`,
 }));
 const byId=new Map(rows.map(t=>[t.id,t]));
 let fullReads=0, snapshot;
 const libraryStore={
  isEntryDurable:id=>byId.has(id),
  peekEntry:id=>byId.get(id),
  getEntry(){fullReads++; throw Error('save must not read a lyric sidecar');},
 };
 const defaults=Object.fromEntries([
  'trackOffsets','trackPitch','trackVolume','trackTemplate','trackJizuraSalt','trackSpeed','manualLyricsCache',
 ].map(key=>[key,new Map()]));
 const {persistState}=appHelpers({...defaults,...schema,libraryStore,session:{songs:[]},
  playState:{playlist:rows,playedEntryIds:new Set(),bgmSettings:{}},
  trackSyncConfirmed:new Set(),oneTimeFixes:{},playlistEntryId:()=>null,bgmSettingsSchema:{clampSettings:()=>({})},
  stateStore:{CURRENT_STATE_SCHEMA_VERSION:3,scheduleSave(fn){snapshot=fn().playlist;}},
 });
 persistState();
 const compact=rows.map(({lyrics,parsedLyrics,...metadata})=>metadata);
 assert.equal(JSON.stringify(snapshot),JSON.stringify(compact));
 assert.equal(fullReads,0);
});
