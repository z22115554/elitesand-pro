'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const app = read('app-practice.js');
function block(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first + 1);
  assert.ok(first >= 0 && last > first, 'missing Practice handler: ' + start);
  return app.slice(first, last);
}
const prod = {
  engine: read('practice/practice-engine.js'),
  clock: read('practice-clock.js'),
  feedback: read('practice/practice-feedback-controller.js'),
  score: read('practice/practice-scoring.js'),
  fx: read('practice/practice-fx.js'),
  handlers: [
    block('  function currentClock(', '  // ── OBS 同步'),
    block('  function onPlayback(', '  // 整首唱完'),
    block('  function onBoundary(', '  function changeTrack('),
    block('  function onPitch(', '  async function refreshDevices('),
    block('  let loopStart = null;', '  // 下一段：歌詞句之間空'),
    block("    ui.loop.addEventListener('click', onLoopClick);", "    document.addEventListener('keydown', (event) =>"),
    block('    if (window.AppShared && window.AppShared.subscribePracticePlayback) {', "    visible = root.classList.contains('is-active');"),
  ].join('\n'),
};

const noop=()=>{};
function node() {
 const handlers={},classes=new Set();
 return {handlers,hidden:false,disabled:false,value:'',checked:false,textContent:'',innerHTML:'',children:[],offsetWidth:0,
  style:{setProperty(){}},querySelector(){return null;},addEventListener(k,h){handlers[k]=h;},
  click(){if(!this.disabled)handlers.click?.({target:this});},
  classList:{add(...c){c.forEach(x=>classes.add(x));},remove(...c){c.forEach(x=>classes.delete(x));},toggle(k,on){if(on)classes.add(k);else classes.delete(k);},contains:k=>classes.has(k)},
  appendChild(value){this.children.push(value);},setAttribute(){},getBoundingClientRect:()=>({top:0,left:0,width:100,height:50,right:100})};
}
function fixture({ playbackDuration = 6, throughInput = false, source = 'demo', historyStore = null } = {}){
 const listeners=new Map();
 const bgmCalls=[],mixerCalls=[],unloaded=[],issued=[],stopHandlers=new Map(); let nextTake=0;
 const els=new Map(),root=node(),UI={loop:node(),loopCancel:node(),nextSection:node(),latency:{value:0}};
 const canvas={...node(),clientWidth:0,clientHeight:0,getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})};
 const doc={querySelector:()=>null,createElement:node,getElementById(k){if(!els.has(k))els.set(k,node());return els.get(k);}};
 root.querySelector=(s)=>{const p=/data-ps="([^"]+)"/.exec(s)[1];return p==='canvas'?canvas:doc.getElementById(p);};
 let audioEpoch=0,lastAck=-Infinity;
 const scene={source:0,playing:true},seekOwners=[],seeks=[],calls=[],sent=[],toasts=[],ctx={currentTime:0};
 const s={track:{id:'synthetic-a',entryId:'row-A',title:'A'},confirmedEntryId:'row-A',valid:true,playing:true,pitchShift:0,playbackRate:1,durationSeconds:playbackDuration,sourceTime:0,contextTime:0,
   audioContext:ctx,generation:1,outputLatencySeconds:0};
 function request(route,options){
   calls.push([route,options]);
   if(!historyStore)throw Error('halt request in offline demo');
   if(route==='/takes'&&options?.method==='POST'){
     const take={...JSON.parse(options.body),id:'record-'+(historyStore.length+1),createdAt:new Date(2026,0,1,0,historyStore.length).toISOString(),contextFingerprint:'fixture'};
     historyStore.push(take);return Promise.resolve({take,comparison:{comparable:false,improvedLines:[]}});
   }
   if(route.startsWith('/takes?'))return Promise.resolve({takes:historyStore.slice()});
   if(route.startsWith('/takes/')&&options?.method!=='DELETE')return Promise.resolve({take:historyStore.find(x=>x.id===route.slice(7))});
   if(route.startsWith('/challenges?'))return Promise.resolve({challenge:null});
   if(route==='/challenge-settings')return Promise.resolve({viewerRequestsEnabled:false});
   throw Error('unexpected practice request: '+route);
 }
 const window={devicePixelRatio:1,PracticeCards:{playbackStarted:noop,issue:(take,owner)=>issued.push({take,owner})},AppBgm:{syncWithPlayback:(...args)=>bgmCalls.push(args)},
   addEventListener(type,fn){listeners.set(type,fn)},
   dispatchEvent(evt){unloaded.push(evt);listeners.get(evt.type)?.(evt)}};
 const c=vm.createContext({performance,document:doc,window,requestAnimationFrame:()=>0,cancelAnimationFrame:noop,getComputedStyle:()=>({getPropertyValue:()=>''}),
  visible:true,ui:UI,scene,seeks,seekOwners,calls,sent,toasts,s,root,ctx,throughInput,detector:{mode:source,ctx},request,makeId:()=> 'local-take-'+(++nextTake),snapshot:null,timeline:null,lastPlaying:false,trackId:'synthetic-a',scoringEntryId:null,scoringPassAbandoned:false,
  cardMicStart:false,calibration:null,calibrationStartedPaused:false,guideState:{status:'ready'},syncLatencyProfile:noop,renderKey:noop,hideVerdict:noop,changeTrack:()=>assert.fail('different track left fixture'),
  attachCurrentDetector:()=>assert.fail('different input left fixture'), toast:(k)=>toasts.push(k),t:(k,p)=>p?k+':'+p.a:k,console});
 for(const key of ['clock','score','fx','engine','feedback'])vm.runInContext(prod[key],c);
 vm.runInContext(`
  const engine=PracticeEngine.createPracticeEngine({role:'panel',root,clock:()=>throughInput ? currentClock(true) : ({t:scene.source,playing:scene.playing,tempo:s.playbackRate}),
   onFinish:take=>feedback.finish(take),onSync:message=>sent.push(message)});
  const feedback=PracticeFeedback.create({engine,document,getOptions:()=>({allowOctave:false}),getSnapshot:()=>snapshot,getSource:()=>detector.mode,
   getContext:()=>({}),makeId,t,request,
   seek:(value,options)=>{if(!snapshot.valid)return false;seeks.push([value,options.resume]);seekOwners.push(snapshot.track.entryId);return true;},send:message=>sent.push(message)});
  engine.setGuide(PracticeScoring.prepareGuide({guideId:'g',trackId:'synthetic-a',duration:6,tuning:0,
   lines:[{start:.3,end:5.6,text:'Synthetic',words:[{text:'Synthetic',start:.3,end:5.6}]}],
   notes:[{start:.3,end:5.6,midi:69,line:0,word:0}]}));
  feedback.reset('synthetic-a');
 `+prod.handlers+`
  globalThis.result={onPlayback,onBoundary,onPitch,engine,feedback};
 `,c);
 const app=c.result;
 const panelSource=read('app-playback.js');
 const stopBegin=panelSource.indexOf("  SocketClient.on('play:stop', (payload) => {");
 const stopEnd=panelSource.indexOf("  audioPlayer.addEventListener('timeupdate'",stopBegin);
 assert.ok(stopBegin>=0&&stopEnd>stopBegin);
 const panelState={currentTrackIndex:0};
 vm.runInNewContext(panelSource.slice(stopBegin,stopEnd),{
   SocketClient:{on:(event,fn)=>stopHandlers.set(event,fn)},state:panelState,window,
   AppShared:{renderPlaylist:noop},VocalScenes:{syncWithPlayback:(...args)=>mixerCalls.push(args)},
   CustomEvent:class{constructor(type,init){this.type=type;this.detail=init?.detail}},
   // Actual stopPlayback disposes the source; feed its authoritative invalid snapshot.
   stopPlayback(){scene.playing=false;app.onPlayback({...s,confirmedEntryId:null,valid:false,playing:false,sourceTime:0,contextTime:null});},
 });
 function stopPanel(payload){stopHandlers.get('play:stop')(payload);}
 function markUnplayed(entry='row-A'){
   const a={...s.track,entryId:'row-A'},b={...s.track,entryId:'row-B'};
   const playState={playlist:[a,b],currentTrack:a,isPlaying:true,currentTrackStarted:true,currentTime:scene.source,
      playedEntryIds:new Set(['row-A','row-B']),lastPlayedEntryId:'row-A'};
   const session={songs:[{entryId:'history-B',playlistEntryId:'row-B'},{entryId:'history-A',playlistEntryId:'row-A'}]};
   const handlers=new Map(),events=[];
   const serverSource=fs.readFileSync(path.join(__dirname,'../server/routes/handlers/playback.js'),'utf8');
   const setlistSource=fs.readFileSync(path.join(__dirname,'../server/routes/handlers/setlist.js'),'utf8');
   const stopAt=serverSource.indexOf('function stopLiveTrack('),stopTo=serverSource.indexOf('\n/**',stopAt);
   const markAt=setlistSource.indexOf('  function clearPlayedRow(');
   const markTo=setlistSource.indexOf('  // 已唱歌單單獨刪一筆',markAt);
   assert.ok(stopAt>=0&&stopTo>stopAt&&markAt>=0&&markTo>markAt);
   const ctx={playState},io={emit(event,payload){events.push([event,payload]);if(event==='play:stop')stopPanel(payload);}};
   vm.runInNewContext(serverSource.slice(stopAt,stopTo)+'\n'+setlistSource.slice(markAt,markTo),{
     socket:{on:(event,fn)=>handlers.set(event,fn)},playState,session,io,ctx,log:{info:noop},
     emitSetlist:noop,broadcastState:noop,persistState:noop,Set,
   });
   const handler=handlers.get('playlist:mark-unplayed');
   const send=(confirm)=>{let result;handler({entryId:entry,trackId:a.id,confirm},r=>result=r);return result};
   let result=send();
   if(entry==='row-A'){
     assert.equal(result.code,'CONFIRM');assert.equal(events.length,0);
     result=send(result.confirm);
     assert.equal(playState.currentTrack,null);assert.equal(playState.isPlaying,false);
     assert.deepEqual(events.map(x=>x[0]),['play:stop']);
   }else{
     assert.equal(playState.currentTrack,a);assert.equal(events.length,0);
   }
   assert.equal(result.ok,true);assert.equal(playState.playedEntryIds.has(entry),false);
   assert.equal(session.songs.some(row=>row.playlistEntryId===entry),false);
   return {playState,session,events};
 }
 function step(t,playing=true,tick=true){
   const at=audioEpoch+t/s.playbackRate;
   ctx.currentTime=at;scene.source=t;scene.playing=playing;
   app.onPlayback({...s,sourceTime:t,contextTime:at,playing});lastAck=at;
   if(tick)for(let at=Math.max(0, t-.1); at<=t;at+=.01) pitch(at);
 }
 function pitch(t){
   scene.source=t;ctx.currentTime=audioEpoch+t/s.playbackRate;
   const sample={f0:440*Math.pow(2,s.pitchShift/12),clarity:.99,localClarity:.99,rms:.08,time:ctx.currentTime};
   if(throughInput){
     if(ctx.currentTime-lastAck>=.023-1e-9){
       app.onPlayback({...s,sourceTime:t,contextTime:ctx.currentTime,playing:true});lastAck=ctx.currentTime;
     }
     app.onPitch(sample);
   } else {
     app.engine.pitch(sample,{valid:true,t,audioTime:ctx.currentTime,playing:true,generation:s.generation,key:s.pitchShift,tempo:s.playbackRate});
   }
   app.engine.syncFrame();
 }
 function end(){
   ctx.currentTime=audioEpoch+6/s.playbackRate;scene.source=6;scene.playing=false;
   assert.equal(app.onBoundary({...s,boundary:'ended',wasPlaying:true,sourceTime:6,contextTime:ctx.currentTime}),false);
   app.onPlayback({...s,confirmedEntryId:null,valid:false,playing:false,sourceTime:0,contextTime:null});
 }
 function generation(n){s.generation=n;}
 function setPlaybackContext(key, tempo, epoch){s.pitchShift=key;s.playbackRate=tempo;audioEpoch=epoch;}
 function switchEntry(entryId, invalid=true){
   s.track={...s.track,entryId};s.confirmedEntryId=entryId||null;
   if(invalid)app.onPlayback({...s,confirmedEntryId:null,valid:false,playing:false,sourceTime:0,contextTime:null});
 }
 function unconfirmedSelection(entryId){s.track={...s.track,entryId};s.confirmedEntryId=null;}
 return {app,UI,els,doc,scene,ctx,step,pitch,end,seeks,seekOwners,generation,setPlaybackContext,switchEntry,unconfirmedSelection,calls,sent,toasts,markUnplayed,stopPanel,bgmCalls,mixerCalls,unloaded,issued};
}
test('ordinary A–B on paused valid source keeps the working range and one seek', async()=>{
 const f=fixture();f.step(1,false,false);await Promise.resolve();f.UI.loop.click();
 assert.equal(f.UI.loop.textContent,'practice.loop.setB:0:01');
 f.step(3,false,false);await Promise.resolve();f.UI.loop.click();
 assert.deepEqual(structuredClone(f.seeks),[[1,false]]);assert.equal(f.app.feedback.isLooping(),true);
 assert.equal(f.app.engine.getRange().start,1);assert.equal(f.app.engine.getRange().end,3);
 assert.equal(f.UI.loop.textContent,'practice.loop.stop');f.UI.loop.click();assert.equal(f.app.feedback.isLooping(),false);
});
test('A before EOF remains cancellable and a stale B click preserves the finished result and trace',async()=>{
 const f=fixture();
 f.step(0,true,false);await Promise.resolve();
 for(let t=0;t<2;t+=.01)f.pitch(t);
 f.step(2,true,false);f.UI.loop.click();
 for(let t=2;t<5.9;t+=.01)f.pitch(t);
 f.end();const e=f.app.engine,card=f.doc.getElementById('result'),take=e._state.take;
 assert.equal(f.UI.loop.disabled,false);assert.match(f.UI.loop.textContent,/setB/);
 assert.equal(card.hidden,false);assert.equal(take.score,100);assert.ok(e._state.pitchTrace.length>100);
 const before=f.sent.length, trace=e._state.pitchTrace.length;
 f.UI.loop.click();
 await Promise.resolve();assert.equal(card.hidden,false);assert.equal(e._state.result,take);assert.equal(e._state.pitchTrace.length,trace);
 assert.equal(f.UI.loop.disabled,true);assert.match(f.UI.loop.textContent,/setB/);assert.equal(f.UI.loopCancel.hidden,false);
 assert.equal(f.app.feedback.isLooping(),false);assert.deepEqual(f.seeks,[]);
 assert.equal(f.sent.slice(before).filter(x=>x.type==='seek').length,0);
 assert.equal(f.calls.length,0);
});
test('explicit cancel of waiting A after natural terminal preserves the result on the same guide',async()=>{
 const f=fixture();f.step(0,true,false);await Promise.resolve();for(let t=0;t<2;t+=.01)f.pitch(t);
 f.step(2,true,false);f.UI.loop.click();for(let t=2;t<5.9;t+=.01)f.pitch(t);
 f.end();await Promise.resolve();assert.equal(f.doc.getElementById('result').hidden,false);
 f.UI.loopCancel.click();assert.equal(f.doc.getElementById('result').hidden,false);assert.equal(f.app.engine._state.take.score,100);
 assert.deepEqual(f.seeks,[]);
});

test('explicit setup A at zero remains allowed without ready playback; valid paused B then works',async()=>{
 const f=fixture();f.app.onPlayback({valid:false,playing:false,sourceTime:0});await Promise.resolve();
 assert.equal(f.UI.loop.disabled,false);f.UI.loop.click();
 assert.equal(f.UI.loop.textContent,'practice.loop.setB:0:00');assert.equal(f.UI.loop.disabled,true);
 f.step(2,false,false);await Promise.resolve();
 assert.equal(f.UI.loop.disabled,false);f.UI.loop.click();
 assert.equal(f.app.engine.getRange().start,0);assert.equal(f.app.engine.getRange().end,2);
 assert.deepEqual(structuredClone(f.seeks),[[0,false]]);
});
test('stop an existing loop even when its previous playback snapshot just became invalid',async()=>{
 const f=fixture();f.step(1,false,false);await Promise.resolve();f.UI.loop.click();f.step(3,false,false);await Promise.resolve();f.UI.loop.click();
 f.app.onPlayback({valid:false,playing:false,sourceTime:0});await Promise.resolve();
 assert.equal(f.UI.loop.disabled,false);assert.equal(f.UI.loop.textContent,'practice.loop.stop');f.UI.loop.click();
 assert.equal(f.app.feedback.isLooping(),false);assert.equal(f.app.engine.getRange(),null);
});

test('A and B beyond a shorter vocal guide cannot start an inverted loop',async()=>{
 const f=fixture({playbackDuration:8});
 f.step(6.25,false,false);await Promise.resolve();f.UI.loop.click();
 f.step(7.5,false,false);await Promise.resolve();f.UI.loop.click();
 assert.equal(f.app.feedback.isLooping(),false);
 assert.equal(f.app.engine.getRange(),null);
 assert.deepEqual(f.seeks,[]);
 assert.equal(f.toasts.at(-1),'practice.loop.tooShort');
 assert.equal(f.UI.loop.textContent,'practice.loop.setB:0:06');
 // The original A is still there; the singer can pick B back inside the guide.
 f.step(4.5,false,false);await Promise.resolve();f.UI.loop.click();
 assert.equal(f.app.feedback.isLooping(),true);
 assert.equal(f.app.engine.getRange().start,4.5);
 assert.equal(f.app.engine.getRange().end,6);
 assert.deepEqual(structuredClone(f.seeks),[[4.5,false]]);
});

test('a span that becomes shorter than half a second after clipping does not start playback or scoring',async()=>{
 const f=fixture({playbackDuration:8});
 f.step(5.75,false,false);await Promise.resolve();f.UI.loop.click();
 f.step(6.5,false,false);await Promise.resolve();f.UI.loop.click();
 assert.equal(f.app.feedback.isLooping(),false);
 assert.equal(f.app.engine.getRange(),null);
 assert.deepEqual(f.seeks,[]);
 assert.equal(f.toasts.at(-1),'practice.loop.tooShort');
 assert.equal(f.UI.loopCancel.hidden,false);
 f.UI.loopCancel.click();
 assert.equal(f.UI.loop.textContent,'practice.loop.start');
});

async function enterFirstLoop(f,confirm=true){
 f.step(0,false,false);await Promise.resolve();f.UI.loop.click();
 f.step(2,false,false);await Promise.resolve();f.UI.loop.click();
 assert.deepEqual(structuredClone(f.seeks),[[0,false]]);
 assert.equal(f.app.feedback.isLooping(),true);
 if(confirm){f.generation(2);f.step(0,true,false);await Promise.resolve();f.step(1,true,false);}
}

test('a confirmed different duplicate playlist entry retires the old active or pending A–B without seeking',async()=>{
 for(const confirm of [true,false]){
   const f=fixture();await enterFirstLoop(f,confirm);
   f.switchEntry('row-B');await Promise.resolve();
   assert.equal(f.app.feedback.isLooping(),true,'invalid loading snapshot alone is not authority');
   f.generation(3);f.step(0,true,false);await Promise.resolve();
   f.step(2,true,false);await Promise.resolve();
   assert.deepEqual(structuredClone(f.seekOwners),['row-A'],'the previous row cannot seek the newly selected row');
   assert.equal(f.app.feedback.isLooping(),false);
   assert.equal(f.app.engine.getRange(),null);
   assert.equal(f.app.engine.getGuide().guideId,'g','same song guide remains available');
   assert.equal(f.UI.loop.textContent,'practice.loop.start');
   // This row can still start a fresh deliberate loop.
   f.UI.loop.click();f.step(4,false,false);await Promise.resolve();f.UI.loop.click();
   assert.deepEqual(structuredClone(f.seekOwners),['row-A','row-B']);
   assert.equal(f.app.feedback.isLooping(),true);
 }
});

test('the first A marker belongs to its confirmed row, but invalid snapshots and same-row reload do not discard it',async()=>{
 const f=fixture();f.step(1,false,false);await Promise.resolve();f.UI.loop.click();
 f.switchEntry('row-B');await Promise.resolve();
 assert.match(f.UI.loop.textContent,/setB/);
 assert.equal(f.UI.loop.disabled,true);
 f.generation(2);f.step(0,false,false);await Promise.resolve();
 assert.equal(f.UI.loop.textContent,'practice.loop.start');
 assert.equal(f.UI.loopCancel.hidden,true);assert.deepEqual(f.seeks,[]);
 const same=fixture();same.step(1,false,false);await Promise.resolve();same.UI.loop.click();
 same.switchEntry('row-A');same.generation(2);same.step(3,false,false);await Promise.resolve();
 assert.match(same.UI.loop.textContent,/setB/);same.UI.loop.click();
 assert.deepEqual(structuredClone(same.seeks),[[1,false]]);
 // An intentionally new A clicked during the new row's load was never owned by the old row.
 const fresh=fixture();fresh.step(1,false,false);await Promise.resolve();
 fresh.switchEntry('row-B');await Promise.resolve();fresh.UI.loop.click();
 assert.match(fresh.UI.loop.textContent,/setB/);
 fresh.generation(2);fresh.step(3,false,false);await Promise.resolve();
 assert.match(fresh.UI.loop.textContent,/setB/);fresh.UI.loop.click();
 assert.deepEqual(structuredClone(fresh.seekOwners),['row-B']);
 assert.equal(fresh.app.engine.getRange().start,0);
 const adopt=fixture();adopt.step(1,false,false);await Promise.resolve();
 adopt.switchEntry('row-B');await Promise.resolve();adopt.UI.loop.click();
 adopt.generation(2);adopt.step(0,false,false);await Promise.resolve();
 assert.match(adopt.UI.loop.textContent,/setB/);
 adopt.switchEntry('row-C');adopt.generation(3);adopt.step(0,false,false);await Promise.resolve();
 assert.equal(adopt.UI.loop.textContent,'practice.loop.start','the newly adopted B marker must not be inherited by C');
});

test('same confirmed entry resume and unknown entry identity keep the existing loop contract',async()=>{
 for(const entry of ['row-A',undefined,'']){
  const f=fixture();await enterFirstLoop(f,true);
  f.switchEntry(entry);f.generation(3);f.step(0,true,false);await Promise.resolve();
  assert.equal(f.app.feedback.isLooping(),true);
  f.step(2,true,false);await Promise.resolve();
  assert.deepEqual(structuredClone(f.seeks),[[0,false],[0,true]],'same or unknown ownership is not a reason to cancel');
 }
 const oldUnknown=fixture();oldUnknown.switchEntry(undefined,false);await enterFirstLoop(oldUnknown,true);
 oldUnknown.switchEntry('row-B');oldUnknown.generation(3);oldUnknown.step(0,true,false);
 assert.equal(oldUnknown.app.feedback.isLooping(),true);
 // A displayed duplicate row is not a confirmed audio source; retain A until B actually becomes authoritative.
 const gap=fixture();await enterFirstLoop(gap,true);gap.unconfirmedSelection('row-B');gap.step(0,true,false);
 assert.equal(gap.app.feedback.isLooping(),true);
 gap.switchEntry('row-B',false);gap.generation(3);gap.step(0,true,false);
 assert.equal(gap.app.feedback.isLooping(),false);
 gap.step(2,true,false);assert.deepEqual(structuredClone(gap.seekOwners),['row-A']);
});

test('only the physically loaded practice source can confirm the playlist entry',()=>{
 const {reconcilePlaylist}=require('../public/js/playlist-state');
 const a={id:'song',entryId:'row-A'},b={id:a.id,entryId:'row-B'};
 const playbackSource=read('app-playback.js'),start=playbackSource.indexOf('  function getPracticePlaybackSnapshot()'),end=playbackSource.indexOf('  function notifyPracticePlayback()',start);
 assert.ok(start>=0&&end>start);
 const state={playlist:[a,b],currentTrackIndex:0},applied={valid:true,playing:true,generation:2,sourceTime:1,contextTime:4,pitchShift:0,playbackRate:1};
 const scope={state,SoundTouchEngine:{getPlaybackSnapshot:()=>applied,getDuration:()=>6},loadedTrackEntryId:a.entryId,practiceSourceEntryId:a.entryId,
   stReady:true,stCtx:{sampleRate:48000},dualRoutingWired:false,dualAudioModeEnabled:false,dualHeadphoneDeviceId:'',dualStreamDeviceId:'',separationCompLatencySec:0};
 const get=vm.runInNewContext(playbackSource.slice(start,end)+'\ngetPracticePlaybackSnapshot',scope);
 assert.equal(get().valid,true);assert.equal(get().confirmedEntryId,'row-A');
 Object.assign(state,reconcilePlaylist([b],a.id,a.entryId));
 assert.equal(get().track.entryId,'row-B','existing same-song fallback changes only the displayed row');
 assert.equal(get().valid,true,'preserve the existing validity contract');
 assert.equal(get().confirmedEntryId,null,'a displayed duplicate is not the loaded audio owner');
 assert.equal(get().sourceTime,1);
 scope.loadedTrackEntryId=b.entryId;scope.practiceSourceEntryId=null;
 assert.equal(get().valid,false);assert.equal(get().confirmedEntryId,null);
 scope.practiceSourceEntryId=b.entryId;
 assert.equal(get().valid,true);assert.equal(get().confirmedEntryId,'row-B');
 applied.valid=false;assert.equal(get().confirmedEntryId,null);
 applied.valid=true;state.playlist=[{id:a.id}];state.currentTrackIndex=0;
 scope.loadedTrackEntryId=scope.practiceSourceEntryId=a.id;
 assert.equal(get().valid,true);assert.equal(get().confirmedEntryId,null,'legacy no entry identity remains unconfirmed');
});

test('a confirmed duplicate occurrence starts a new full scoring pass with its own key and tempo',async()=>{
 for(const invalid of [true,false]){
   const f=fixture({throughInput:true});f.setPlaybackContext(2,1.25,0);
   f.step(0,true,false);await Promise.resolve();
   for(let i=0;i<200;i++) f.pitch(i/100);
   f.step(2,true,false);
   assert.ok(f.app.engine._state.pitchTrace.length>50);
   assert.equal(f.app.engine._state.context.key,2);
   f.switchEntry('row-B',invalid);f.generation(2);f.setPlaybackContext(-3,.75,2.5);
   f.step(0,!invalid,false);await Promise.resolve();
   assert.equal(f.app.engine._state.pitchTrace.length,0,'different verified audio owner must clear the previous phrase');
   assert.equal(f.app.engine._state.context,null,'new song occurrence must not be compared using the earlier pitch and tempo');
   f.step(0,true,false);
   for(let i=0;i<598;i++) f.pitch(i/100);
   f.end();const take=f.app.engine.getTake();
   assert.equal(take.scope.type,'full');assert.equal(take.scope.start,0);assert.equal(take.scope.end,6);
   assert.equal(take.score,100);
   assert.equal(take.key,-3);assert.equal(take.tempo,.75);assert.equal(take.mixedContext,false);
   assert.equal(f.app.engine.getGuide().guideId,'g');assert.deepEqual(f.seeks,[]);
 }
});

test('same confirmed playback row and unknown source identity do not create a scoring restart', async()=>{
 for(const type of ['same','unknown']){
   const f=fixture();f.step(0,true,false);await Promise.resolve();
   for(let i=0;i<200;i++) f.pitch(i/100);
   f.step(2,true,false);const trace=f.app.engine._state.pitchTrace.length;
   if(type==='same'){
     f.switchEntry('row-A');f.generation(2);f.setPlaybackContext(0,1,2.5);
   }else{
     f.unconfirmedSelection('row-B');
   }
   f.step(2,true,false);await Promise.resolve();
   assert.equal(f.app.engine._state.pitchTrace.length,trace, 'reloading same row or uncertain identity must not discard already sung notes');
   assert.equal(f.app.engine._state.context.key,0);
   assert.deepEqual(f.seeks,[]);
 }
});

test('manually rewinding the same confirmed row still gives a partial rather than full take', async()=>{
 const f=fixture();f.step(0,true,false);await Promise.resolve();
 for(let i=0;i<200;i++) f.pitch(i/100);
 f.step(2,true,false);f.generation(2);f.setPlaybackContext(0,1,2.5);
 f.step(0,true,false);
 for(let i=0;i<598;i++) f.pitch(i/100);
 f.end();
 assert.equal(f.app.engine.getTake().scope.type,'partial');
 assert.equal(f.app.engine.getTake().scope.end,6);
});

test('marking the playing row unplayed retires the abandoned scoring pass but preserves the same guide', async()=>{
 const f=fixture({throughInput:true});f.setPlaybackContext(2,1.25,0);f.step(0,true,false);
 for(let i=0;i<200;i++)f.pitch(i/100);
 f.step(2,true,false);assert.ok(f.app.engine._state.pitchTrace.length>50);
 const before=f.app.engine._state.pitchTrace.length;
 const {session}=f.markUnplayed();await Promise.resolve();
 assert.equal(f.app.engine._state.pitchTrace.length,before,'ordinary prior scoring display stays until the next confirmed source');
 assert.equal(session.songs.length,1);assert.equal(session.songs[0].playlistEntryId,'row-B');
 assert.deepEqual(f.bgmCalls,[[false,'end']]);assert.deepEqual(f.mixerCalls,[[false,'end']]);
 f.generation(2);f.setPlaybackContext(-3,.75,2.5);f.step(0,false,false);
 await Promise.resolve();f.step(0,true,false);
 for(let i=0;i<598;i++)f.pitch(i/100);
 f.end();const take=f.app.engine.getTake();
 assert.equal(take.scope.type,'full');assert.equal(take.score,100);assert.equal(take.key,-3);
 assert.equal(take.tempo,.75);assert.equal(take.mixedContext,false);
 assert.equal(f.app.engine.getGuide().guideId,'g');assert.deepEqual(f.seeks,[]);
});
test('an explicit mark-unplayed clears an old waiting A and cancels an active A–B without another seek',async()=>{
 const marker=fixture();marker.step(1,false,false);await Promise.resolve();marker.UI.loop.click();
 assert.equal(marker.UI.loopCancel.hidden,false);marker.markUnplayed();await Promise.resolve();
 assert.equal(marker.UI.loop.textContent,'practice.loop.start');assert.equal(marker.UI.loopCancel.hidden,true);
 const loop=fixture();await enterFirstLoop(loop,true);
 const seekCount=loop.seeks.length;loop.markUnplayed();await Promise.resolve();
 assert.equal(loop.app.feedback.isLooping(),false);assert.equal(loop.app.engine.getRange(),null);
 loop.generation(3);loop.step(0,true,false);loop.step(2,true,false);
 assert.equal(loop.seeks.length,seekCount);
});
test('mark-unplayed during a pending loop seek ignores its late acknowledgement',async()=>{
 const f=fixture();await enterFirstLoop(f,false);
 f.markUnplayed();await Promise.resolve();
 f.generation(2);f.step(0,false,false);
 f.generation(3);f.step(0,true,false);f.step(2,true,false);await Promise.resolve();
 assert.equal(f.app.feedback.isLooping(),false);
 assert.equal(f.seeks.length,1);
 assert.equal(f.issued.length,0);
});
test('a deliberately set new A after mark-unplayed can be adopted by the next confirmed row',async()=>{
 const f=fixture();f.step(1,false,false);await Promise.resolve();f.UI.loop.click();
 f.markUnplayed();await Promise.resolve();f.UI.loop.click();
 assert.equal(f.UI.loop.textContent,'practice.loop.setB:0:00');
 f.generation(2);f.step(3,false,false);await Promise.resolve();f.UI.loop.click();
 assert.deepEqual(structuredClone(f.seeks),[[0,false]]);
 assert.equal(f.app.feedback.isLooping(),true);
});
test('marking a different encore row unplayed leaves the current scoring pass and loop intact',async()=>{
 const f=fixture();await enterFirstLoop(f,true);const old=f.app.engine.getRange();
 f.markUnplayed('row-B');await Promise.resolve();
 assert.equal(f.app.feedback.isLooping(),true);assert.deepEqual(f.app.engine.getRange(),old);
 assert.deepEqual(f.bgmCalls,[]);assert.deepEqual(f.mixerCalls,[]);assert.deepEqual(f.unloaded,[]);
});
test('a naturally completed performance keeps its result through the ordinary stop notice',async()=>{
 const f=fixture();f.step(0,true,false);
 for(let i=0;i<598;i++)f.pitch(i/100);
 f.end();const result=f.app.engine.getTake();assert.equal(result.scope.type,'full');
 f.stopPanel({reason:'ended',playedEntryIds:['row-A'],lastPlayedEntryId:'row-A'});await Promise.resolve();
 assert.equal(f.app.engine.getTake(),result);assert.equal(f.app.engine._state.result,result);
 assert.equal(f.doc.getElementById('result').hidden,false);
});

test('mark-unplayed abandons only the current attempt, keeping an earlier completed mic take in history',async()=>{
 const history=[];
 const f=fixture({throughInput:true,source:'mic',historyStore:history});f.step(0,true,false);
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 for(let i=0;i<598;i++)f.pitch(i/100);
 f.end();await settle();await settle();
 assert.equal(history.length,1);assert.equal(history[0].scope.type,'full');assert.equal(f.issued.length,1);
 const first=structuredClone(history[0]);
 f.generation(2);f.setPlaybackContext(0,1,7);f.step(0,true,false);
 for(let i=0;i<200;i++)f.pitch(i/100);
 f.step(2,true,false);
 f.markUnplayed();await settle();
 assert.equal(history.length,1);
 f.generation(3);f.setPlaybackContext(-3,.75,10);f.step(0,true,false);
 for(let i=0;i<598;i++)f.pitch(i/100);
 f.end();await settle();await settle();
 assert.equal(history.length,2);assert.deepEqual(history[0],first);
 assert.equal(history[1].scope.type,'full');assert.equal(history[1].key,-3);
 assert.equal(history[1].tempo,.75);assert.equal(history[1].mixedContext,false);
 assert.equal(f.issued.length,2);assert.equal(f.issued[1].take.scope.type,'full');
 assert.ok(f.calls.every(([,options])=>options?.method!=='DELETE'));
});
