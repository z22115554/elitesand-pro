'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test');
const read=name=>fs.readFileSync(path.join(__dirname,'../../../live-stage',name),'utf8');
const desk=read('desk.js');
function timeline(platform='darwin',fps=60){
  const events={},noop=()=>{},frames=[];
  let ms=0,timer,ticks=0;
  const env={
    URLSearchParams,StageGpu:{platform},location:{search:'?gpu=1'},document:{hidden:false},
    addEventListener:(id,fn)=>{events[id]=fn;},setInterval:noop,performance:{now:()=>ms},
    setTimeout(fn,delay){assert(!timer);timer={fn,at:ms+delay};return timer;},
    clearTimeout(handle){if(handle===timer)timer=null;},
    program60:true,nowSec:()=>ms/1000,gl:{},StageQuality:{state:{fps},busy:()=>env.blocked,sent:noop},
    stageOutput:{holding:()=>false},PerformerSource:{tick:()=>ticks++},dirty:true,bus:{},layerBusy:()=>false,
    audio:{paused:false,get currentTime(){return ms/1000;}},monitors:{},layerMoving:false,
    thumbTime:1,view:'basic',lastPaused:false,lastTick:-1,dispatch:{},preflightNext:noop,tickEditor:noop,
    tickBus:noop,tickLayers:noop,follow:noop,dispatchTick:noop,setReplay:noop,recordFrame:noop,updateReadout:noop,
    redraw(t){frames.push(t);},blocked:true
  };
  env.window=env;
  vm.createContext(env);
  vm.runInContext(read('obs-sync.js'),env);
  Object.assign(env.ObsSync,{broadcast:noop,recordPerfFrame:noop});
  vm.runInContext(desk.slice(desk.indexOf('function makeFrameGate('),desk.indexOf('(async()=>',desk.indexOf('function loop(stamp=')))+'\nscheduleStageLoop()',env);
  return {env,frames,ticks:()=>ticks,close:events.pagehide,next:()=>timer?.at,
    step(late=0){const t=timer;timer=null;ms=t.at+late;t.fn();}};
}
test('Mac can use a slightly late fence once, with fresh song time and one input tick',()=>{
  const s=timeline();
  s.step();assert.equal(s.next(),22);
  s.env.blocked=false;s.step();
  assert.deepEqual(s.frames,[.022]);assert.equal(s.ticks(),1);
  assert.equal(s.next(),33);
  s.step();assert.deepEqual(s.frames,[.022,.033]);
});
test('a still-busy Mac drops the frame without growing the GPU queue',()=>{
  const s=timeline();
  s.step();s.step();assert.equal(s.next(),33);assert.deepEqual(s.frames,[]);
  s.env.blocked=false;s.step();assert.deepEqual(s.frames,[.033]);
  const late=timeline();late.step(6);assert.equal(late.next(),33);
  const closed=timeline();closed.step();closed.close();assert.equal(closed.next(),undefined);
});
test('Windows and deliberate 30 fps retain the original cadence',()=>{
  for(const [platform,hz] of [['win32',60],['darwin',30]]){
    const s=timeline(platform,hz);s.step();assert.equal(s.next(),Math.round(2000/hz));
    s.env.blocked=false;s.step();assert.equal(s.frames.length,1);
  }
});
