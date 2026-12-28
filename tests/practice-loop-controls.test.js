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
    block('  let loopStart = null;', '  // 下一段：歌詞句之間空'),
    block("    ui.loop.addEventListener('click', onLoopClick);", "    document.addEventListener('keydown', (event) =>"),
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
function fixture({ playbackDuration = 6 } = {}){
 const els=new Map(),root=node(),UI={loop:node(),loopCancel:node(),nextSection:node()};
 const canvas={...node(),clientWidth:0,clientHeight:0,getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})};
 const doc={querySelector:()=>null,createElement:node,getElementById(k){if(!els.has(k))els.set(k,node());return els.get(k);}};
 root.querySelector=(s)=>{const p=/data-ps="([^"]+)"/.exec(s)[1];return p==='canvas'?canvas:doc.getElementById(p);};
 const scene={source:0,playing:true},seekOwners=[],seeks=[],calls=[],sent=[],toasts=[],ctx={currentTime:0};
 const s={track:{id:'synthetic-a',entryId:'row-A',title:'A'},confirmedEntryId:'row-A',valid:true,playing:true,pitchShift:0,playbackRate:1,durationSeconds:playbackDuration,sourceTime:0,contextTime:0,
   audioContext:ctx,generation:1,outputLatencySeconds:0};
 const c=vm.createContext({performance,document:doc,window:{devicePixelRatio:1},requestAnimationFrame:()=>0,cancelAnimationFrame:noop,getComputedStyle:()=>({getPropertyValue:()=>''}),
  ui:UI,scene,seeks,seekOwners,calls,sent,toasts,s,root,ctx,detector:{mode:'demo',ctx},snapshot:null,timeline:null,lastPlaying:false,trackId:'synthetic-a',
  cardMicStart:false,calibration:null,calibrationStartedPaused:false,guideState:{status:'ready'},syncLatencyProfile:noop,renderKey:noop,hideVerdict:noop,changeTrack:()=>assert.fail('different track left fixture'),
  attachCurrentDetector:()=>assert.fail('different input left fixture'), toast:(k)=>toasts.push(k),t:(k,p)=>p?k+':'+p.a:k,console});
 for(const key of ['clock','score','fx','engine','feedback'])vm.runInContext(prod[key],c);
 vm.runInContext(`
  const engine=PracticeEngine.createPracticeEngine({role:'panel',root,clock:()=>({t:scene.source,playing:scene.playing,tempo:1}),
   onFinish:take=>feedback.finish(take),onSync:message=>sent.push(message)});
  const feedback=PracticeFeedback.create({engine,document,getOptions:()=>({allowOctave:false}),getSnapshot:()=>snapshot,getSource:()=>detector.mode,
   getContext:()=>({}),makeId:()=> 'local-take',t,request:(...item)=>{calls.push(item); throw Error('halt request in offline demo');},
   seek:(value,options)=>{if(!snapshot.valid)return false;seeks.push([value,options.resume]);seekOwners.push(snapshot.track.entryId);return true;},send:message=>sent.push(message)});
  engine.setGuide(PracticeScoring.prepareGuide({guideId:'g',trackId:'synthetic-a',duration:6,tuning:0,
   lines:[{start:.3,end:5.6,text:'Synthetic',words:[{text:'Synthetic',start:.3,end:5.6}]}],
   notes:[{start:.3,end:5.6,midi:69,line:0,word:0}]}));
  feedback.reset('synthetic-a');
 `+prod.handlers+`
  globalThis.result={onPlayback,onBoundary,engine,feedback};
 `,c);
 const app=c.result;
 function step(t,playing=true,tick=true){
   ctx.currentTime=t;scene.source=t;scene.playing=playing;
   app.onPlayback({...s,sourceTime:t,contextTime:t,playing});
   if(tick)for(let at=Math.max(0, t-.1); at<=t;at+=.01) pitch(at);
 }
 function pitch(t){
   scene.source=t;ctx.currentTime=t;
   app.engine.pitch({f0:440,clarity:.99,localClarity:.99,rms:.08},{valid:true,t,audioTime:t,playing:true,generation:1,key:0,tempo:1});
   app.engine.syncFrame();
 }
 function end(){
   ctx.currentTime=6;scene.source=6;scene.playing=false;
   assert.equal(app.onBoundary({...s,boundary:'ended',wasPlaying:true,sourceTime:6,contextTime:6}),false);
   app.onPlayback({...s,confirmedEntryId:null,valid:false,playing:false,sourceTime:0,contextTime:null});
 }
 function generation(n){s.generation=n;}
 function switchEntry(entryId, invalid=true){
   s.track={...s.track,entryId};s.confirmedEntryId=entryId||null;
   if(invalid)app.onPlayback({...s,confirmedEntryId:null,valid:false,playing:false,sourceTime:0,contextTime:null});
 }
 function unconfirmedSelection(entryId){s.track={...s.track,entryId};s.confirmedEntryId=null;}
 return {app,UI,els,doc,scene,ctx,step,pitch,end,seeks,seekOwners,generation,switchEntry,unconfirmedSelection,calls,sent,toasts};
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
