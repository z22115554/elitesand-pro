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
function fixture(){
 const els=new Map(),root=node(),UI={loop:node(),loopCancel:node(),nextSection:node()};
 const canvas={...node(),clientWidth:0,clientHeight:0,getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})};
 const doc={querySelector:()=>null,createElement:node,getElementById(k){if(!els.has(k))els.set(k,node());return els.get(k);}};
 root.querySelector=(s)=>{const p=/data-ps="([^"]+)"/.exec(s)[1];return p==='canvas'?canvas:doc.getElementById(p);};
 const scene={source:0,playing:true},seeks=[],calls=[],sent=[],toasts=[],ctx={currentTime:0};
 const s={track:{id:'synthetic-a',title:'A'},valid:true,playing:true,pitchShift:0,playbackRate:1,durationSeconds:6,sourceTime:0,contextTime:0,
   audioContext:ctx,generation:1,outputLatencySeconds:0};
 const c=vm.createContext({performance,document:doc,window:{devicePixelRatio:1},requestAnimationFrame:()=>0,cancelAnimationFrame:noop,getComputedStyle:()=>({getPropertyValue:()=>''}),
  ui:UI,scene,seeks,calls,sent,toasts,s,root,ctx,detector:{mode:'demo',ctx},snapshot:null,timeline:null,lastPlaying:false,trackId:'synthetic-a',
  cardMicStart:false,guideState:{status:'ready'},syncLatencyProfile:noop,renderKey:noop,hideVerdict:noop,changeTrack:()=>assert.fail('different track left fixture'),
  attachCurrentDetector:()=>assert.fail('different input left fixture'), toast:(k)=>toasts.push(k),t:(k,p)=>p?k+':'+p.a:k,console});
 for(const key of ['clock','score','fx','engine','feedback'])vm.runInContext(prod[key],c);
 vm.runInContext(`
  const engine=PracticeEngine.createPracticeEngine({role:'panel',root,clock:()=>({t:scene.source,playing:scene.playing,tempo:1}),
   onFinish:take=>feedback.finish(take),onSync:message=>sent.push(message)});
  const feedback=PracticeFeedback.create({engine,document,getOptions:()=>({allowOctave:false}),getSnapshot:()=>snapshot,getSource:()=>detector.mode,
   getContext:()=>({}),makeId:()=> 'local-take',t,request:(...item)=>{calls.push(item); throw Error('halt request in offline demo');},
   seek:(value,options)=>{if(!snapshot.valid)return false;seeks.push([value,options.resume]);return true;},send:message=>sent.push(message)});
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
   app.onPlayback({...s,valid:false,playing:false,sourceTime:0,contextTime:null});
 }
 return {app,UI,els,doc,scene,ctx,step,pitch,end,seeks,calls,sent,toasts};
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
