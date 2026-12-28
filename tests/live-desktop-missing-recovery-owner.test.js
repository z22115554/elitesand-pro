'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = (file) => readFileSync(join(__dirname, '..', file), 'utf8');
const src = {
  play: read('public/js/app-playback.js'),
  app: read('public/js/app.js'),
  prep: read('public/js/live-prep.js'),
  recover: read('public/js/missing-audio-recovery.js'),
  core: read('public/js/missing-audio-core.js'),
  server: read('server/routes/handlers/playback.js'),
  schema: read('server/utils/track-schema.js'),
};

// An inert desktop with the actual prepare click, playback owner, server,
// client rejection handler and recovery queue. The audio backend, provider,
// timers, and transport are controlled here, not connected to a real service.
async function reproduce(src,{standby=true,dup=true,missingAlready=false,selectLater=false,removeWhilePending=false,serverInitiallyHasCurrent=false,dual=false,disconnect=false,stop=false,sameRowReselect=false,removeBeforeReply=false,newerAfterReply=false,legacyController=false,role='controller',playThenStandby=false,wrongAttempt=false,deliverSecond=false,duplicateError=false,existingReady=false,stopAfterReply=false,genericError=false,confirmRestoredOnServer=false}={}){
  const remote = role !== 'controller';
  const cut=(s,a,b)=>{const l=s.indexOf(a),r=s.indexOf(b,l+a.length);if(l<0||r<=l)throw Error(a);return s.slice(l,r);};
  const evalModule=(code,imports)=>{
    const module={exports:{}};
    new Function('require','module',code)((id)=>{if(!Object.hasOwn(imports,id))throw Error(id);return imports[id];},module);
    return module.exports;
  };
  const schema=evalModule(src.schema,{path:{win32:{basename:s=>String(s).split('/').at(-1)},posix:{basename:s=>String(s).split('/').at(-1)}},crypto:{}});
  const DummyAbort=class{constructor(){this.signal={aborted:false};}abort(){this.signal.aborted=true;}};
  const core=new Function('module','AbortController',src.core+'\nreturn module.exports;')({exports:{}},DummyAbort);
  const missing={id:'abcdefghijk',title:'Synthetic B',source:'youtube',url:'https://www.youtube.com/watch?v=abcdefghijk',filename:'b.wav',duration:50};
  const A={...missing,entryId:'first'};
  const B={...missing,entryId:'second',...(missingAlready?{audioMissing:true,audioRecovery:'redownload'}:{})};
  const C={id:'unrelated',entryId:'third',title:'synthetic C',filename:'c.wav',duration:25};
  const playlist=dup?[A,B,C]:[B,C];
  const serverTracks=playlist.map(x=>({...x}));
  const state={playlist,currentTrackIndex:-1},playState={playlist:serverTracks,currentTrack:serverInitiallyHasCurrent?C:null,isPlaying:false};
  const trace={sent:[],replies:[],imports:[],native:[],notes:[],serverMarks:[],scene:[],published:[],stored:[],logs:[],recoveryRelays:[]};
  let idNext=0;
  const ready=new Map();
  const dualAudio=[];
  let downloadReplaced=false;
  const noop=()=>{};
  const provider=(_url,job)=>{trace.imports.push([job.restoreTrackId,job.sourceKey]);return new Promise(resolve=>ready.set(job.restoreTrackId,resolve));};
  const incoming=new Map(), outgoing=new Map();
  const serverSocket={id:'controller-fixture',clientType:role,on:(name,fn)=>outgoing.set(name,fn),emit:(e,d)=>trace.replies.push([e,d])};
  const register=evalModule(src.server,{
    '../../utils/logger':{createLogger:()=>({info:(line)=>trace.logs.push(line),warn:(line)=>trace.logs.push(line)})},
    '../../utils/socket-broadcast':{emitToAccessRooms:(_io,...args)=>trace.published.push(args),emitToControlClients:(_io,...args)=>trace.recoveryRelays.push(args)},
    '../../services/library-store':{audioExists:filename=>filename==='c.wav'||existingReady||(downloadReplaced&&filename==='restored.wav'),recordPlay:(t)=>trace.stored.push({...t})},
    '../../services/romanizer':{},'../../utils/track-schema':schema,
    '../../services/usage-telemetry':{recordIncident:noop},'../../../public/js/lyric-template-defaults':{TEMPLATE_IDS:[]},
    '../emergency-hide':{setEmergencyHide(){}},'../../../public/js/playback-sequence':{},
  });
  register({emit:noop},serverSocket,{ playState,trackOffsets:new Map(),trackPitch:new Map(),trackSpeed:new Map(),manualLyricsCache:new Map(),persistState:noop,emitSetlist:noop,recordSessionSong:noop,broadcastState:noop,getEffectiveLyrics:()=>null, markTrackPlayed:t=>trace.serverMarks.push(t.entryId)});
  const audioPlayer={currentTime:0,load:noop,pause:noop,playbackRate:1};
  const dom={albumArt:{style:{},classList:{add:noop}}};const window={MissingAudioCore:core,PlayerMode:{isActive:()=>false},dispatchEvent:noop};
  const appShared={state,queueYouTubeImport:provider,setMarqueeText:noop,renderLyricsPreview:noop,renderPlaylist:noop,showToast:(...v)=>trace.notes.push(v)};
  const ctx={
    AppShared:appShared,window,Core:core,dom,state,playlist,audioPlayer,
    lastPlayTimeMs:0,currentPitchShift:0,loadedTrackEntryId:null,lastRecoverySignature:null,stLoadToken:0,stDesiredStartTime:0,currentOffsetMs:0,currentPlaybackRate:1,
    isPlaying:false,stReady:dual,useSoundTouch:dual,desktopRouting:dual,dualAudioModeEnabled:dual,outputFault:null,
    singleOutputEntry:null,practiceSourceEntryId:null,separationActive:false,dualAudioActive:false,batch:null,vocalsSTEngine:null,vocalsLoadPromise:null,
    audioErrorSkipTimer:null,audioErrorSkipAllowed:false,audioErrorCount:0,christmasVolume:null,audioProcessorReady:false,
    SocketClient:{on:(name,fn)=>incoming.set(name,fn),send:(event,data)=>trace.sent.push([event,data])},
    doStop:null,forwardedPlayGesture:false,cancelOutroPauseFinish:noop,setAudioErrorSkipIntent:noop,cancelPendingAudioMetadataSeek:noop,
    currentEntryUsesSingleOutput:()=>false,clearOutputIssue:noop,notifyPracticePlayback:noop,markLocalTrackPlayed:noop,
    updateMiniPlayerInfo:noop,safeHttpUrl:()=>'',updateOffsetDisplay:noop,applyTrackPitchSpeed:noop,
    applyTrackLoudness:track=>({hasStems:false,masterFilename:track.filename}),
    applyTrackVolume:noop,wireDualRouting:noop,ensureVocalsChain:noop,updateSeparationUiForTrack:noop,
    updatePlayButton:noop,seekLoadedTrack:noop,initAudioProcessorOnce:noop,applyPitchAndSpeed:noop,
    playNativeAfterGain:()=>{trace.native.push(audioPlayer.src);return Promise.resolve();},
    ensureDualAudioReady:async()=>true,currentSinksMatch:()=>true,reportOutputFault(){throw Error('unexpected decode failure');},
    stLoadCurrent:async(filename)=>filename==='b.wav'&&!existingReady?'stale':'ok',stStandbySeekToken:null,SoundTouchEngine:{stop:noop,dispose:noop,setPitch:noop,setTempo:noop,play:(t)=>dualAudio.push([audioPlayer.src,t])},
    retireVocalsChain:noop,stopDualAudioClickTest:noop,instrumentalReady:null,
    CustomEvent:class{},navigator:{onLine:true},setTimeout:()=>++idNext,clearTimeout:noop,
    scheduleRender:noop,schedulePrefetch:noop,trackSupportsSeparation:()=>false,
    t:(key)=>key,tr:String,toast:(...v)=>trace.notes.push(v),document:{querySelectorAll:()=>[],dispatchEvent:noop},
    renderPlaylist:noop,
  };
  const prepClicks=new Map();ctx.els={load:{addEventListener:(event,fn)=>prepClicks.set(event,fn)}};
  ctx.targetIndex=()=>state.playlist.indexOf(B);
  const code=[
    src.play.includes("  AppShared.desktopMissingAudioOwner =") ? cut(src.play,"  AppShared.desktopMissingAudioOwner =","  function getPracticePlaybackSnapshot(") : "",
    cut(src.play,"  function playTrack(","  function restorePlaybackState("),
    cut(src.play,"  function currentLoadedTrack(","  function defaultVolumePercent("),
    cut(src.play,"  function restorePlaybackState(","  function updatePlayButton("),
    cut(src.recover,"  async function runJob(","  let renderTimer"),
    cut(src.recover,"  let lastStatus = new Map();","  // ─── 預抓："),
    cut(src.app,"  SocketClient.on('audio:error'","  SocketClient.on('audio:skip'"),
    cut(src.prep,"  els.load?.addEventListener","  els.aiMake?.addEventListener"),
    "AppShared.playTrack=playTrack; doStop=stopPlayback; AppShared.restorePlaybackState=restorePlaybackState; window.MissingAudio={onPlayMissing,onTrackLoaded}; AppShared.isPlaying=()=>isPlaying;",
  ].join("\n");
  new Function('ctx','with(ctx){'+code+'}')(ctx);
  if(playThenStandby){appShared.playTrack(state.playlist.indexOf(B),true);appShared.playTrack(state.playlist.indexOf(C),false,{restoreInStandby:true});prepClicks.get('click')();}
  else if(standby)prepClicks.get('click')();
  else appShared.playTrack(state.playlist.indexOf(B),true);
  const initial=trace.sent.find(row=>row[0]==='play:track');
  if(genericError)await incoming.get('audio:error')({code:'OTHER',message:'inert fixture diagnostic'});
  if(!missingAlready){
    if(!initial)throw Error('initial standby not sent');
    if(legacyController) delete initial[1].desktopMissingAudioAttempt;
    outgoing.get('play:track')(initial[1]);
    const failed=trace.replies.find(row=>row[0]==='audio:error');
    if(existingReady) {
      return {...trace, actualRequests:trace.sent.filter(x=>x[0]==='play:track').map(x=>x[1]),serverTrack:playState.currentTrack};
    }
    if(!failed)throw Error('server missing rejection absent');
    if(selectLater)appShared.playTrack(state.playlist.indexOf(C),false,{restoreInStandby:true});
    if(sameRowReselect)appShared.playTrack(state.playlist.indexOf(B),false,{restoreInStandby:true});
    if(disconnect)incoming.get('connection-change')?.(false);
    if(removeBeforeReply)state.playlist.splice(state.playlist.indexOf(B),1);
    if(stop)ctx.doStop();
    if(wrongAttempt)failed[1].desktopMissingAudioAttempt+=10;
    if(!remote)await incoming.get(failed[0])(failed[1]);
    if(duplicateError)await incoming.get(failed[0])(failed[1]);
    if(stopAfterReply)ctx.doStop();
    if(newerAfterReply) {
      B.audioMissing=false;
      appShared.playTrack(state.playlist.indexOf(B),false,{restoreInStandby:true});
    }
    if (standby) {
      outgoing.get('play:toggle')(false);
      state.currentTrackIndex=state.playlist.findIndex(row=>row.entryId===playState.currentTrack?.entryId);
      appShared.restorePlaybackState(playState.currentTrack,playState.currentTime,false);
    }
    if(deliverSecond){
      const latest=trace.sent.filter(x=>x[0]==='play:track').at(-1);
      outgoing.get(latest[0])(latest[1]);
      const error=trace.replies.at(-1);
      await incoming.get(error[0])(error[1]);
    }
  }
  if(removeWhilePending)state.playlist.splice(state.playlist.indexOf(B),1);
  const ticks=async()=>{for(let i=0;i<45;i++)await Promise.resolve();};
  await ticks();
  if(ready.has(B.id)) {
    downloadReplaced=true;
    for(const row of serverTracks)if(row.id===B.id)row.filename='restored.wav';
    ready.get(B.id)({id:B.id,filename:'restored.wav',duration:50});
  }
  await ticks();
  if(confirmRestoredOnServer) {
    const last=trace.sent.findLastIndex(([e])=>e==='play:track');
    outgoing.get('play:track')(trace.sent[last][1]);
    for(const [e,d] of trace.sent.slice(last+1))if(e==='play:toggle')outgoing.get(e)(d);
  }
  return {...trace,dualAudio,serverPlaying:playState.isPlaying,actualRequests:trace.sent.filter(x=>x[0]==='play:track').map(x=>x[1]),sent:trace.sent.map(([e,p])=>e==='play:track'?[e,p.entryId,p.autoplay]:[e,p]),current:state.playlist[state.currentTrackIndex]?.entryId,
    recoveryRows:state.playlist.map(x=>[x.entryId,x.filename,x.audioMissing??false]),serverCurrent:playState.currentTrack?.entryId??null};
}

const plays = trace => trace.sent.filter(([event]) => event === 'play:track').map(([, entry, autoplay]) => [entry, autoplay]);
test('an idle explicit standby with stale audio status recovers the selected encore without starting it', async () => {
  const x=await reproduce(src,{confirmRestoredOnServer:true});
  assert.deepEqual(plays(x), [['second',false],['second',false]]);
  assert.deepEqual(x.native,[]);
  assert.deepEqual(x.dualAudio,[]);
  assert.equal(x.current,'second');
  assert.equal(x.serverCurrent,'second');
  assert.equal(x.serverPlaying,false);
  assert.deepEqual(x.serverMarks,[]);
  assert.equal(x.imports.length,1);
  assert.equal(x.replies[0][1].entryId,'second');
  assert.equal(x.replies[0][1].desktopMissingAudioAttempt,x.actualRequests[0].desktopMissingAudioAttempt);
  assert.deepEqual(x.recoveryRows.slice(0,2).map(r=>r[1]),['restored.wav','restored.wav']);
});

test('a unique idle standby follows the same non-playing route; already-known missing stays unchanged', async () => {
  const x=await reproduce(src,{dup:false});
  assert.deepEqual(plays(x),[['second',false],['second',false]]);
  assert.deepEqual(x.native,[]);
  const known=await reproduce(src,{missingAlready:true});
  assert.deepEqual(plays(known),[['second',false]]);
  assert.deepEqual(known.replies,[]);
  assert.deepEqual(known.native,[]);
});

test('explicit Play uses the right identity and still plays after recovery; a dual guard false is not standby', async () => {
  const normal=await reproduce(src,{standby:false});
  assert.deepEqual(plays(normal),[['second',true],['second',true]]);
  assert.equal(normal.native.at(-1),'/audio/restored.wav');
  const dual=await reproduce(src,{standby:false,dual:true,confirmRestoredOnServer:true});
  assert.deepEqual(plays(dual),[['second',false],['second',false]]);
  assert.deepEqual(dual.dualAudio,[['/audio/restored.wav',0]]);
  assert.deepEqual(dual.sent.at(-1),['play:toggle',true]);
  assert.equal(dual.serverCurrent,'second');
  assert.equal(dual.serverPlaying,true);
});

test('old same-row rejection cannot take over; newest still recovers after an idle cursor sync', async () => {
  const stale=await reproduce(src,{sameRowReselect:true});
  assert.equal(stale.imports.length,0);
  assert.deepEqual(stale.native,[]);
  const latest=await reproduce(src,{sameRowReselect:true,deliverSecond:true});
  assert.deepEqual(plays(latest),[['second',false],['second',false],['second',false]]);
  assert.ok(latest.replies[0][1].desktopMissingAudioAttempt < latest.replies[1][1].desktopMissingAudioAttempt);
  assert.equal(latest.imports.length,1);
  assert.equal(latest.current,'second');
  assert.deepEqual(latest.native,[]);
});

test('old explicit Play followed by a different row and then the original row in standby cannot auto-resume', async () => {
  const x=await reproduce(src,{playThenStandby:true,deliverSecond:true});
  assert.deepEqual(plays(x),[['second',true],['third',false],['second',false],['second',false]]);
  assert.deepEqual(x.native,['/audio/b.wav']); // the original intentional local attempt only
  assert.equal(x.imports.length,1);
  assert.equal(x.current,'second');
});

test('different selection, removal, stop, disconnect, and a mismatched token retire an unhandled desktop failure', async () => {
  for (const opts of [{selectLater:true},{removeBeforeReply:true},{stop:true},{disconnect:true},{wrongAttempt:true}]) {
    const x=await reproduce(src,opts);
    assert.equal(x.imports.length,0,JSON.stringify(opts));
    assert.deepEqual(x.native,[],JSON.stringify(opts));
  }
});

test('a newer same-row load, stop or removal during download keeps the recovered file but never retakes playback', async () => {
  for (const opts of [{newerAfterReply:true,standby:false},{stopAfterReply:true},{removeWhilePending:true}]) {
    const x=await reproduce(src,opts);
    assert.equal(x.imports.length,1);
    assert.ok(x.recoveryRows.some(r=>r[1]==='restored.wav'));
    assert.ok(!x.native.includes('/audio/restored.wav'),JSON.stringify(opts));
    assert.equal(plays(x).length,opts.newerAfterReply?2:1);
  }
});

test('an existing authoritative other track cancels the handoff, and duplicate rejection only joins once', async () => {
  const existing=await reproduce(src,{serverInitiallyHasCurrent:true});
  assert.equal(existing.current,'third');
  assert.equal(existing.imports.length,1);
  assert.deepEqual(existing.native,[]);
  const once=await reproduce(src,{duplicateError:true});
  assert.equal(once.imports.length,1);
  assert.equal(once.notes.filter(([key])=>key==='missingAudio.redownloadStarted').length,1);
  assert.deepEqual(plays(once),[['second',false],['second',false]]);
});

test('legacy desktop fallback and phone/prompter recovery relay retain the original payload and action', async () => {
  const old=await reproduce(src,{legacyController:true,genericError:true});
  assert.deepEqual(plays(old),[['second',false],['first',true]]);
  assert.ok(old.notes.some(([message])=>message==='inert fixture diagnostic'));
  assert.ok(!Object.hasOwn(old.replies[0][1],'desktopMissingAudioAttempt'));
  for (const role of ['remote','prompter']) {
    const mobile=await reproduce(src,{role});
    assert.ok(!Object.hasOwn(mobile.replies[0][1],'desktopMissingAudioAttempt'));
    assert.ok(!Object.hasOwn(mobile.replies[0][1],'entryId'));
    assert.deepEqual(mobile.recoveryRelays,[['audio:recovery-requested',{trackId:'abcdefghijk',entryId:'second',autoplay:false}]]);
  }
});

test('an eligible desktop request keeps the optional correlation out of server state, store, logs and broadcasts', async () => {
  const valid=await reproduce(src,{existingReady:true});
  assert.ok(valid.actualRequests[0].desktopMissingAudioAttempt>0);
  assert.deepEqual(valid.replies,[]);
  assert.equal(valid.serverTrack.entryId,'second');
  assert.equal(valid.serverTrack.autoplay,false);
  assert.ok(valid.published.some(([event])=>event==='play:track'));
  for (const value of [valid.serverTrack,valid.published,valid.stored,valid.logs]) {
    assert.ok(!JSON.stringify(value).includes('desktopMissingAudioAttempt'));
  }
  const rejected=await reproduce(src);
  assert.equal(rejected.replies[0][1].desktopMissingAudioAttempt,1);
  assert.deepEqual(rejected.published,[]);
  assert.deepEqual(rejected.recoveryRelays,[]);
  assert.deepEqual(rejected.stored,[]);
});
