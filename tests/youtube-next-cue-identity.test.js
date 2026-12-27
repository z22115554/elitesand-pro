'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const file=p=>path.join(__dirname,'..',p),read=p=>fs.readFileSync(file(p),'utf8');
const src=read('public/js/app-youtube-import.js');
function slice(from,to){const i=src.indexOf(from),j=src.indexOf(to,i);assert.ok(i>=0&&j>i);return src.slice(i,j);}
const client=slice('  function youtubeRequestBody(', '  async function inspectWithAuthFallback(')+slice('  function queueYouTubeImport(', '  function fetchYouTube(');
const handlerFile='server/routes/handlers/playlist.js';
const handler=read(handlerFile);
const SONG={ id:'same-song', title:'Import me' };

function fixture(){
 const old=[{id:SONG.id,entryId:'duplicate-before',title:'Existing copy'},{id:'other',entryId:'other-entry',title:'Other'}];
 const playState={playlist:old.slice()},state={playlist:old.slice(),currentTrackIndex:-1},calls=[],steps=[],routes=new Map(),server={exports:{}};
 let pending,playing=false;
 const requireReal=createRequire(file(handlerFile));
 vm.runInNewContext(handler,{module:server,require(n){
  if(n.endsWith('/logger'))return{createLogger:()=>({info(){},warn(){}})};
  if(n.endsWith('/socket-broadcast'))return{emitToAccessRooms(_io,event,control){steps.push(event);state.playlist=Array.from(control);}};
  if(n.includes('/services/'))return{};
  return requireReal(n);
 }});
 // Isolate community lookups while using the real insertion controller and schema.
 const trackOffsets=new Map([[SONG.id,10]]);
 server.exports({}, {on:(e,fn)=>routes.set(e,fn)}, {playState,trackOffsets,getPublicPlaylist:()=>playState.playlist,emitSetlist(){},broadcastState(){},persistState(){}});
 const ctx=vm.createContext({
  state,t:key=>key,tr:value=>value,window:{},AbortController,setTimeout,
  PinAuth:{async fetchWithPin(){return {ok:true,async json(){return {success:true,track:SONG};}};}},
  SocketClient:{sendWithCallback(event,data,callback){
    routes.get(event)(data,result=>{steps.push('server-ack');pending={result,callback};});
  }},
  AppShared:{renderPlaylist(){},showToast(){},isPlaying:()=>playing,
    playTrack(index,autoplay){calls.push({index,autoplay,entryId:state.playlist[index]?.entryId});}},
  ytImportJobs:[],ytImportQueue:[],ytImportActive:false,ytImportDoneCount:0,
  activeRequestIds:new Set(),activeImportJob:null,updateJob:(job,patch)=>Object.assign(job,patch),
  renderWorkCenter(){},notifyFfmpegInvalidated(){},riskWarningsDisabled:()=>true,
  inspectWithAuthFallback:async()=>({}),confirmRiskAssessment:async()=>true,
  setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
 });
 vm.runInContext(client,ctx);
 return {state,old,calls,steps,start:(placement='next')=>ctx.queueYouTubeImport('https://example.org/fixture',{placement}),
  async pending(){
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(pending?.result.ok);
    return pending.result;
  },reply:result=>pending.callback(result),playing:()=>{playing=true;}};
}

test('normal import cues once after the server assigns the final row, even when reordered',async()=>{
 for(const mode of ['reordered','deleted','playing','rejected','unknown']){
  const f=fixture(),job=f.start('end'),ack=await f.pending();
  assert.deepEqual(f.calls,[]);
  const [added]=ack.tracks;
  assert.ok(added.entryId);
  f.state.playlist=mode==='deleted' ? f.old : [added,...f.old];
  if(mode==='playing') f.playing();
  if(mode==='rejected'||mode==='unknown'){
   f.reply(mode==='rejected'?{ok:false}:null);
   await assert.rejects(job,{code:mode==='rejected'?'PLAYLIST_INSERT_FAILED':'PLAYLIST_INSERT_UNCONFIRMED'});
  }else{
   f.reply(ack);await job;
  }
  assert.deepEqual(f.calls,mode==='reordered'?[{index:0,autoplay:false,entryId:added.entryId}]:[]);
 }
});

test('library admission waits for its own row and cannot roll back a newer playlist',async()=>{
 const app=read('public/js/app.js');
 const body=app.slice(app.indexOf('addLibraryTrack: (track)'),app.indexOf('// 媒體庫用來判斷'));
 for (const mode of ['moved','rejected','deleted','selected']){
  const plays=[],ctx=vm.createContext({
   playlist:[],currentTrackIndex:-1,
   SocketClient:{sendWithCallback(event,tracks,cb){assert.equal(event,'playlist:add');ctx.reply=cb;}},
   AppShared:{playTrack(...args){plays.push(args);}},
  });
  const added={...SONG,entryId:'added'},other={...SONG,entryId:'same-id'};
  const action=vm.runInContext('({'+body+'})',ctx).addLibraryTrack(SONG);
  assert.equal(ctx.playlist.length,0);
  const newer=mode==='deleted'?[other]:[added,other];
  ctx.playlist=newer;
  if(mode==='selected')ctx.currentTrackIndex=1;
  ctx.reply({ok:mode!=='rejected',tracks:[added]});
  const result=await action;
  assert.equal(result.ok,mode!=='rejected');
  assert.equal(ctx.playlist,newer);
  assert.deepEqual(plays,mode==='moved'?[[0,false]]:[]);
 }
});

test('acknowledgement for an inserted duplicate cues its live row instead of stale insertion index',async()=>{
 const f=fixture(),job=f.start(),ack=await f.pending();
 assert.deepEqual(f.steps,['playlist:update','server-ack']);
 assert.equal(ack.insertAt,2);
 const added=f.state.playlist[ack.insertAt];
 assert.equal(added.entryId,ack.track.entryId);
 assert.notEqual(added.entryId,f.old[0].entryId);
 f.state.playlist=[added,f.old[1],f.old[0]]; // another controller reordered before this reply
 f.reply(ack);await job;
 assert.deepEqual(f.calls,[{index:0,autoplay:false,entryId:added.entryId}]);
});

test('if the confirmed inserted row vanished or its identity is unavailable, leave playback alone',async()=>{
 for(const mode of ['newer-remove','clear','legacy']){
  const f=fixture(),job=f.start(),ack=await f.pending();
  if(mode==='newer-remove'){f.state.playlist=[...f.old,{id:'new',entryId:'recent-other'}];}
  if(mode==='clear'){f.state.playlist=[];}
  if(mode==='legacy'){f.reply({ok:true,insertAt:ack.insertAt,placement:'end'});}
  else f.reply(ack);
  await job;assert.deepEqual(f.calls,[]);
 }
});

test('an already active or newly selected track is never interrupted',async()=>{
 for(const mode of ['playing-outside-list','selected']){
  const f=fixture(),job=f.start(),ack=await f.pending();
  if(mode==='playing-outside-list')f.playing();
  else f.state.currentTrackIndex=0;
  f.reply(ack);await job;assert.deepEqual(f.calls,[]);
 }
});

test('unchanged idle playlist cues the confirmed row without autoplay',async()=>{
 const f=fixture(),job=f.start(),ack=await f.pending();
 f.reply(ack);await job;
 assert.deepEqual(f.calls,[{index:ack.insertAt,autoplay:false,entryId:ack.track.entryId}]);
});


test('queued YouTube cue follows the accepted row across reordered or deleted duplicate songs', async () => {
  let seed = 0x1417bb4b;
  const random = (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % bound;
  };
  for (let trial = 0; trial < 80; trial++) {
    const view = fixture();
    const job = view.start();
    const ack = await view.pending();
    const added = view.state.playlist.find(({ entryId }) => entryId === ack.track.entryId);
    const rows = [...view.old, ...Array.from({ length: random(12) }, (_, index) => ({
      id: SONG.id, entryId: 'unrelated-copy-' + index, title: 'Other copy',
    }))];
    const finalIndex = random(rows.length + 1);
    const removed = trial % 3 === 0;
    if (!removed) rows.splice(finalIndex, 0, added);
    view.state.playlist = rows;
    const occupied = trial % 5 === 0;
    if (occupied) view.playing();
    view.reply(ack);
    await job;
    assert.deepEqual(view.calls, removed || occupied ? [] : [{
      index: finalIndex, autoplay: false, entryId: added.entryId,
    }]);
  }
});
