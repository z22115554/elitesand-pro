'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{test}=require('node:test');
const file=p=>path.join(__dirname,'..',p),read=p=>fs.readFileSync(file(p),'utf8');
const p='public/js/app-public-requests.js',rh='server/routes/handlers/public-request.js',pl='server/routes/handlers/playlist.js',svc='server/services/song-request-relay-service.js';
const relaySource=read(svc),start=relaySource.indexOf('  approve(requestId)'),end=relaySource.indexOf('  reject(requestId)',start);
const RelayMock=new Function('MAX_PENDING_REQUESTS','return class {\n'+relaySource.slice(start,end)+'\n}')(20);
const item={requestId:'req-a',catalogTrackId:'track-a',title:'fixture',displayName:'viewer',note:'note',artist:'artist'};
const track={id:item.catalogTrackId,title:item.title,artist:item.artist,filename:'fixture.mp3'};

function fixture({connected=true,dropAck=false,refusal='',full=false,media={}}={}){
 const send=[],notices=[],warnings=[],postcards=[],events={},handlers=new Map(),actions=new Map(),reports=[],timers=new Map();
 let timer=0, incoming;
 const list={innerHTML:'',addEventListener:(e,f)=>actions.set(e,f)};
 const relay=new RelayMock(),playState={playlist:full?Array.from({length:2000},(_,i)=>({id:'old'+i,entryId:'old-entry-'+i})):[],currentTrack:null};
 Object.assign(relay,{pendingRequests:refusal==='notPending'?[]:[item],libraryStore:{
   getEntry:()=>refusal==='trackMissing'?null:track,getAudioExistsLookup:()=>()=>refusal!=='audioMissing',
   audioExists:()=>refusal!=='audioMissing',...media,
 }, buildTrackFromEntry:x=>x,_persistPending(){},onPendingRequestsChanged(){incoming('public-request:list',relay.pendingRequests.slice());}});
 const context={playState,trackOffsets:new Map([[track.id,10]]),getPublicPlaylist:()=>playState.playlist,getReadOnlyPlaylist:()=>[],emitSetlist(){},
  broadcastState(){},persistState(){},overlayShow:{armPostcard:(...args)=>postcards.push(args)}};
 const fakeLog={createLogger:()=>({info(){},warn(){}})};
 const load=(p,stubs)=>{
  const m={exports:{}},requireReal=createRequire(file(p));
  vm.runInNewContext(read(p),{module:m,require:n=>n in stubs?stubs[n]:requireReal(n)});
  return m.exports;
 };
 const playlist=load(pl,{'../../utils/logger':fakeLog,'../../utils/socket-broadcast':{emitToAccessRooms(){}},
  '../../services/playlist-export-store':{},'../../services/library-store':{},'../../services/lyric-offset-sync':{}});
 const register=load(rh,{'../../utils/logger':fakeLog,'./playlist':playlist});
 register({}, {clientType:'controller',on:(e,f)=>handlers.set(e,f)},context,{getRelayService:()=>refusal==='noService'?null:relay});
 const ctx=vm.createContext({
  SharedUtils:{escapeHtml:String},AppShared:{showToast:(...a)=>notices.push(a)},queueMicrotask,
  document:{getElementById:id=>id==='public-request-pending-list'?list:null},
  window:{I18n:{t:k=>k},addEventListener(){}},
  console:{warn:(...a)=>warnings.push(a),log(){}},report:x=>reports.push(x),
  io:()=>({on:(e,f)=>events[e]=f,onAny:f=>{incoming=f;},emit(e,data,ack){
    if(e==='savedPlaylists:get'){ack([]);return;}
    if(e==='public-request:approve'){
      const record={data};send.push(record);
      handlers.get(e)(data,result=>{record.result=result;if(!dropAck)ack(result);});
    }
  }}),
  setTimeout(fn){timers.set(++timer,fn);return timer;},clearTimeout(n){timers.delete(n);},
 });
 vm.runInContext(read('public/js/socket-client.js')+"\nSocketClient.init('controller');SocketClient.on('operation:error', report);",ctx);
 vm.runInContext(read(p),ctx);
 if(connected)events.connect();
 incoming('public-request:list',relay.pendingRequests.slice());
 const from=(e,selector,obj)=>actions.get(e)({target:{closest:q=>q==='[data-request-id]'?{dataset:{requestId:item.requestId}}:q===selector?obj:null}});
 return {send,notices,warnings,reports,list,relay,playState,postcards,approves:placement=>from('click','[data-action]',{dataset:{action:'approve-'+placement}}),
  check:()=>from('change','[data-postcard-toggle]',{checked:true}),
  timeout(){const [k,f]=timers.entries().next().value;timers.delete(k);f();}};
}

test('approval may have inserted its song before losing the ACK; it is not called rejected or resent',()=>{
 const f=fixture({dropAck:true});
 f.check();f.approves('next');f.approves('next');
 assert.equal(f.send.length,1);assert.equal(f.playState.playlist.length,1);
 assert.equal(f.postcards.length,1);assert.equal(f.relay.pendingRequests.length,0);
 f.timeout();
 assert.deepEqual(f.notices,[['publicRequest.approveUnconfirmed','warning']]);
 assert.deepEqual(f.reports,[]);
 assert.equal(f.send.length,1);assert.equal(f.playState.playlist[0].id,track.id);
});

test('offline approval leaves pending and postcard choices intact and sends nothing',()=>{
 const f=fixture({connected:false});f.check();f.approves('end');
 assert.deepEqual(f.notices,[['publicRequest.approveNotSent','warning']]);
 assert.deepEqual(f.reports,[]);assert.equal(f.send.length,0);
 assert.match(f.list.innerHTML,/data-postcard-toggle checked/);
 assert.equal(f.relay.pendingRequests.length,1);assert.equal(f.playState.playlist.length,0);
});

test('known failures use distinct fixed reply codes without arming a postcard or adding a song',()=>{
 for(const [refusal,key,code] of [
  ['noService','approveServiceUnavailable','PUBLIC_REQUEST_SERVICE_UNAVAILABLE'],
  ['notPending','approveNotPending','PUBLIC_REQUEST_NOT_PENDING'],
  ['trackMissing','approveTrackMissing','PUBLIC_REQUEST_TRACK_MISSING'],
  ['audioMissing','approveAudioMissing','PUBLIC_REQUEST_AUDIO_MISSING'],
 ]){
   const f=fixture({refusal});f.approves('end');
   assert.equal(f.send[0].result.code,code);
   assert.deepEqual(f.notices,[['publicRequest.'+key,'warning']]);
   assert.deepEqual(f.warnings,[['[PublicRequest] Approve:',code]]);
   assert.equal(f.playState.playlist.length,0);assert.equal(f.postcards.length,0);
 }
});

test('capacity refusal restores pending and selected postcard; success still arms once and confirms',()=>{
 const full=fixture({full:true});full.check();full.approves('end');
 assert.equal(full.send[0].result.code,'PUBLIC_REQUEST_INSERT_REJECTED');
 assert.equal(full.playState.playlist.length,2000);
 assert.equal(full.relay.pendingRequests[0].requestId,item.requestId);
 assert.match(full.list.innerHTML,/data-postcard-toggle checked/);
 assert.deepEqual(full.notices,[['播放清單已達 2000 首上限','error']]); // the server's specific reason is shown, not a generic message
 assert.equal(full.postcards.length,0);
 const ok=fixture();ok.check();ok.approves('next');assert.deepEqual(ok.notices,[['publicRequest.approved','success']]);
 assert.equal(ok.postcards.length,1);
});

// Run the real one-second overview snapshot and the real synchronous playback check
// against inert files and time. No relay, network, audio or personal files are involved.
function mediaFixture(initiallyPresent){
 const source=read('server/services/library-store.js');
 const constants=['const AUDIO_SNAPSHOT_TTL_MS','let _audioSnapshot'].map(prefix=>source.split('\n').find(line=>line.startsWith(prefix)));
 const begin=source.indexOf('function getAudioExistsLookup(');
 const finish=source.indexOf('/**\n * 音檔遺失時能怎麼補回',begin);
 assert.ok(constants.every(Boolean)&&begin>=0&&finish>begin);
 let present=initiallyPresent, fault=null, scans=0, checks=0, now=1000;
 const inertFs={
  readdirSync(){scans++;return present?[track.filename]:[];},
  existsSync(filename){
   checks++;
   assert.equal(path.basename(filename),track.filename);
   if(fault) throw Object.assign(new Error('inert exists fault'),{code:fault});
   return present;
  },
 };
 const media=new Function('fs','path','DOWNLOADS_DIR','Date',
  constants.join('\n')+'\n'+source.slice(begin,finish)+'\nreturn {getAudioExistsLookup,audioExists};'
 )(inertFs,path,'fixture',{now:()=>now});
 assert.equal(media.getAudioExistsLookup()(track.filename),initiallyPresent);
 now+=200; // Still inside the overview snapshot's TTL.
 return {media,change(value,code=null){present=value;fault=code;},counts:()=>[scans,checks]};
}

test('explicit approval does not consume the request for a file removed within the overview cache TTL',()=>{
 const m=mediaFixture(true), f=fixture({media:m.media});
 m.change(false);
 f.check();f.approves('next');
 assert.equal(f.send[0].result.code,'PUBLIC_REQUEST_AUDIO_MISSING');
 assert.equal(f.relay.pendingRequests.length,1);
 assert.equal(f.playState.playlist.length,0);
 assert.equal(f.postcards.length,0);
 assert.match(f.list.innerHTML,/data-postcard-toggle checked/);
 assert.deepEqual(m.counts(),[1,1]); // warm snapshot + one direct filename check, no new scan
});

test('a newly restored file can be explicitly approved even if the overview snapshot still says missing',()=>{
 const m=mediaFixture(false), f=fixture({media:m.media});
 m.change(true);
 f.approves('end');
 assert.equal(f.send[0].result.ok,true);
 assert.equal(f.relay.pendingRequests.length,0);
 assert.equal(f.playState.playlist[0].id,track.id);
 assert.equal(f.postcards.length,0);
 assert.deepEqual(m.counts(),[1,1]);
});

test('existing immediate audio lookup failures retain the request and allow explicit retry',()=>{
 const m=mediaFixture(true), f=fixture({media:m.media});
 for(const code of ['EIO','EACCES','EBUSY']){
  m.change(true,code);
  f.approves('end');
  assert.equal(f.send.at(-1).result.code,'PUBLIC_REQUEST_AUDIO_MISSING');
  assert.equal(f.relay.pendingRequests.length,1);
  assert.equal(f.playState.playlist.length,0);
 }
 m.change(true);
 f.approves('end');
 assert.equal(f.send.at(-1).result.ok,true);
 assert.equal(f.relay.pendingRequests.length,0);
 assert.equal(f.playState.playlist.length,1);
 assert.deepEqual(m.counts(),[1,4]);
});

test('known approval notices have all five locales',()=>{
 const i18n=read('public/js/i18n.js');
 for(const k of ['approveNotSent','approveUnconfirmed','approveNotPending','approveServiceUnavailable','approveTrackMissing','approveAudioMissing']){
  const l=i18n.split('\n').find(s=>s.includes("'publicRequest."+k+"':"));
  assert.ok(l);assert.equal(JSON.parse(l.slice(l.indexOf('['),l.lastIndexOf(']')+1)).length,5);
 }
});
