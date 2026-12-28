'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const stateSource=read('server/services/state-store.js');
const atomicSource=read('server/services/atomic-store-file.js');
const app=read('server/state/app-state.js');
const librarySource=read('server/services/library-store.js');
const handlers=read('server/routes/handlers/library.js');
function cut(source,start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
  assert.ok(i>=0&&j>i,start);return source.slice(i,j);
}
const clearPath=cut(app,'  function persistedPlaylistSnapshot()', '  // 一次性設定修正')
 +cut(app,'  function persistState(callback)', '  // ═══════════════════════════════════════════\n  // Setlist payload')
 +cut(librarySource,'function clear()','/**\n * 清理已下載音檔')
 +cut(handlers,"  socket.on('library:clear',","  // 從媒體庫即時還原一首歌");

function fixture(rows=35,{failFirst=false}={}){
  const dir='/synthetic-state-store',primary=path.join(dir,'state.json'),backup=primary+'.last-good';
  let now=1000,nextId=0,sequence=0,exit,failed=false;
  const clock=class extends Date{static now(){return now}};
  const timers=new Map(),writes=[],acks=[],changes=[];
  const timerApi={
    setTimeout(fn,ms){const id=++nextId;timers.set(id,{fn,due:now+ms});return id},
    clearTimeout(id){timers.delete(id)},
  };
  function advance(to){
    for(;;){
      const next=[...timers].filter(([,a])=>a.due<=to).sort((a,b)=>a[1].due-b[1].due||a[0]-b[0])[0];
      if(!next)break;
      timers.delete(next[0]);now=next[1].due;next[1].fn();
    }
    now=to;
  }
  const playlist=Array.from({length:rows},(_,i)=>({
    id:'song'+i,entryId:'row'+i,filename:'audio'+i+'.wav',title:'Synthetic title',duration:240,lyricsType:'lrc',
    lyrics:'[00:01.00]Synthetic lyrics',
    parsedLyrics:[{time:1000,text:'Synthetic lyrics'}],
  }));
  const metadata=({lyrics,parsedLyrics,...track})=>track;
  const newest=()=>JSON.parse(disk.get(primary));
  const initial={schemaVersion:999,savedAt:100,style:'original',playlist:playlist.map(metadata)};
  const disk=new Map([[primary,JSON.stringify(initial)],[backup,JSON.stringify({...initial,savedAt:50})]]);
  const missing=()=>Object.assign(Error('fixture missing'),{code:'ENOENT'});
  // Real atomic-store-file logic uses only this isolated in-memory disk adapter.
  // No OS writes, user files or providers.
  const virtualFs={
    readFileSync(file){if(!disk.has(file))throw missing();return disk.get(file)},
    existsSync:file=>disk.has(file),
    mkdirSync(){},
    writeFileSync(file,raw){
      if(failFirst&&!failed&&file.startsWith(primary+'.tmp-')){
        failed=true;
        throw Object.assign(Error('fixture write failure'),{code:'EIO'});
      }
      disk.set(file,String(raw));
    },
    openSync(){return ++sequence},fsyncSync(){},closeSync(){},
    renameSync(from,to){if(!disk.has(from))throw missing();disk.set(to,disk.get(from));disk.delete(from)},
    unlinkSync(file){if(!disk.delete(file))throw missing()},
  };
  const a={exports:{}};
  vm.compileFunction(atomicSource,['module','require','process'])(
    a,name=>name==='fs'?virtualFs:name==='crypto'?{randomUUID:()=>String(++sequence)}:require(name),{pid:1}
  );
  const atomics={
    ...a.exports,
    saveWithBackup(file,raw,options){
      a.exports.saveWithBackup(file,raw,options);
      writes.push({at:now,bytes:Buffer.byteLength(raw),raw});
    },
  };
  const m={exports:{}};
  const imports={
    'fs':virtualFs,'path':path,'./atomic-store-file':atomics,
    '../utils/logger':{createLogger:()=>({info(){},warn(){}})},
    './state-migrations':{CURRENT_STATE_SCHEMA_VERSION:999,StateSchemaError:class extends Error{},UnsupportedStateSchemaError:class extends Error{},migrateState:state=>({state,migrated:false})},
    '../utils/app-paths':{dataDir:dir},'../utils/exit-hooks':{onExit(fn){exit=fn}},
  };
  vm.runInNewContext(stateSource,{module:m,require:name=>imports[name],process:{env:{}},Date:clock,...timerApi});
  const store=m.exports;
  assert.equal(store.loadState().savedAt,100);

  // Execute the real clear handler, real library clear and real app-state
  // fallback snapshot path. Unrelated library persistence/collection UI are
  // inert and intentionally not part of this state-store timer regression.
  let beforeRemoval;
  const library=Object.fromEntries(playlist.map(t=>[t.id,t]));
  const dirty=new Set(),empty=new Map();
  const playState={playlist,currentTrack:playlist[0],playedEntryIds:new Set(),style:'before',bgmSettings:{}};
  const libraryStore={
    setLyricsLockedProvider(){},setProtectedEntryIdsProvider(){},setDurabilityListener(){},
    setBeforeRemovalListener(fn){beforeRemoval=fn},getLibrarySummary:()=>[],
  };
  const ctx=vm.createContext({
    inheritedRestoreLyrics:Symbol('inheritedRestoreLyrics'),KNOWN_LYRIC_SOURCES:[],LYRICS_TYPES:new Set(['lrc']),
    stateStore:store,playState,trackMetadata:metadata,libraryStore,Date:clock,
    trackOffsets:empty,trackSyncConfirmed:new Set(),manualLyricsCache:empty,trackPitch:empty,trackSpeed:empty,trackVolume:empty,trackTemplate:empty,trackJizuraSalt:empty,
    playlistEntryId:t=>t?.entryId||null,session:{songs:[]},bgmSettingsSchema:{clampSettings:()=>({})},oneTimeFixes:{},
    library,_dirtyEntryIds:dirty,_entryCount:rows,forgetLyricsState(){},scheduleSave(){},
    _beforeRemovalListener:ids=>beforeRemoval(ids),savedPlaylists:{pruneTrackIds:()=>false},bgmPlaylist:{pruneTrackIds:()=>false},
    onLibraryChanged(){changes.push('library')},emitToControlClients(){},io:{},socket:{on(n,fn){assert.equal(n,'library:clear');ctx.clearHandler=fn}},
  });
  libraryStore.isEntryDurable=id=>!!ctx.library[id]&&!dirty.has(id);
  vm.runInContext(clearPath,ctx);libraryStore.clear=ctx.clear;
  return {
    store,ctx,advance,writes,playState,newest,disk,primary,backup,initial,timers,changes,
    clear(){ctx.clearHandler({},reply=>acks.push(reply));return acks.at(-1)},
    libraryCount:()=>Object.keys(ctx.library).length,
    backupState:()=>JSON.parse(disk.get(backup)),
    exit:()=>exit(),
    snapshot:(style)=>()=>({savedAt:now,playlist:[{id:'one'}],style}),
  };
}

test('successful live library clear preserves playlist fallback, avoids only the obsolete timer and retains legal post-clear save',()=>{
  const f=fixture();
  assert.equal(f.clear().ok,true);
  assert.equal(f.libraryCount(),0);assert.equal(f.changes.length,1);
  assert.equal(f.writes.length,1);
  assert.equal(f.newest().playlist.length,35);assert.equal(f.newest().playlist[0].lyrics,'[00:01.00]Synthetic lyrics');
  const forced=f.disk.get(f.primary);
  f.advance(1800);
  assert.equal(f.writes.length,2,'forced save plus post-clear legal save; no duplicate debounce');
  assert.equal(f.disk.get(f.backup),forced,'last-good is the prior actual generation');
  assert.deepEqual(f.newest().playlist,JSON.parse(forced).playlist);
});

test('forced flush cannot cause an older timer to save a later edit before its own debounce',()=>{
  const f=fixture();assert.equal(f.clear().ok,true);
  f.advance(1400);f.playState.style='latest';f.ctx.persistState();
  f.advance(1800);assert.equal(f.writes.length,1);
  assert.equal(f.newest().style,'before');
  f.advance(2200);assert.equal(f.writes.length,2);assert.equal(f.newest().style,'latest');
});

test('failed synchronous durability confirmation still prevents clear, retains original files and existing retry',()=>{
  const f=fixture(35,{failFirst:true});
  assert.equal(f.clear().ok,false);assert.equal(f.changes.length,0);
  assert.equal(f.libraryCount(),35);assert.equal(f.writes.length,0);
  assert.equal(f.newest().savedAt,100);assert.equal(f.backupState().savedAt,50);
  f.advance(1800);
  assert.equal(f.writes.length,1,'do not cancel the existing retry-on-pending-timer behavior on failure');
  assert.equal(f.libraryCount(),35);assert.equal(f.newest().playlist.length,35);
  assert.equal(Object.hasOwn(f.newest().playlist[0],'lyrics'),false);
});

test('callbacks may reenter scheduleSave after success; cancelling completed timer does not touch fresh one',()=>{
  const f=fixture();const replies=[];
  f.store.scheduleSave(f.snapshot('old'),result=>{
    replies.push(result.ok);
    f.store.scheduleSave(f.snapshot('new'),next=>replies.push(next.ok));
  });
  f.store.saveNow();
  assert.deepEqual(replies,[true]);assert.equal(f.writes.length,1);
  f.advance(1800);
  assert.deepEqual(replies,[true,true]);assert.equal(f.writes.length,2);assert.equal(f.newest().style,'new');
});

test('ordinary debounce, 5-second max wait, final exit hook, repeated direct shutdown flush stay intact',()=>{
  const f=fixture();let acks=0;
  f.store.scheduleSave(f.snapshot('first'),()=>acks++);
  for(let i=1;i<=7;i++){f.advance(1000+i*700);f.store.scheduleSave(f.snapshot('edit'+i),()=>acks++)}
  f.advance(5999);assert.equal(f.writes.length,0);
  f.advance(6000);assert.equal(f.writes.length,1);assert.equal(acks,8);assert.equal(f.newest().style,'edit7');
  f.advance(6100);f.store.scheduleSave(f.snapshot('on exit'));f.exit();
  assert.equal(f.writes.length,2);assert.equal(f.newest().style,'on exit');
  f.advance(7000);assert.equal(f.writes.length,2);
  f.store.saveNow();assert.equal(f.writes.length,3,'explicit subsequent saveNow retains original shutdown contract');
});
