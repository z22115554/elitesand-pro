'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const site='http://127.0.0.1:17420';
const read=file=>fs.readFileSync(path.join(__dirname,'..','live-stage',file),'utf8');

test('leaving an inherited blackout waits for VTS, then plays the entire fade back',()=>{
  const theatre=read('engine/theatre.js'), director=read('director.js');
  const bus={ftb:true,fade:1,manualFtb:true};
  let now=0,waiting=true;
  const ctx={bus,dirty:false,canvas:new EventTarget(),gl:{isContextLost:()=>false},
    window:{PerformerSource:{holdingFirstFrame:()=>waiting}},nowSec:()=>now,
    smooth:(a,b,x)=>Math.max(0,Math.min(1,(x-a)/(b-a))),mix:(a,b,t)=>a+(b-a)*t};
  const api=vm.runInNewContext(
    theatre.slice(theatre.indexOf('const stageOutput='),theatre.indexOf('function arrange()'))+
    director.slice(director.indexOf('function toggleBlack('),director.indexOf('// Public Live Stage API'))+
    '({holding:stageOutput.holding,toggle:()=>toggleBlack(true),tick:()=>tickBus(nowSec())})',ctx);
  assert.equal(api.holding(),false,'a fully black program can still be sent');
  api.toggle();
  for(now of [.1,.55,.9])assert.equal(api.holding(),true,'never reveal an empty stage');
  waiting=false;
  assert.equal(api.holding(),false);api.tick();assert.equal(bus.fade,1);
  now+=.375;api.tick();assert.ok(Math.abs(bus.fade-.5)<1e-9);
  now+=.38;api.tick();assert.equal(bus.fade,0);
  waiting=true;api.toggle();
  assert.equal(api.holding(),false,'an operator can still close the program immediately');
});

test('a cold venue can link behind the programme without polling a retired, lost or stalled program',()=>{
  const theatre=read('engine/theatre.js'),desk=theatre.slice(theatre.indexOf('const stageOutput='),theatre.indexOf('function arrange()'));
  let now=100,ready=false,checks=0,compiled=0,lost=false,parallel=true,cleaned=0;
  const program={program:{},isReady(){checks++;return ready}};
  class Mesh {constructor(geometry,material){this.geometry=geometry;this.material=material}}
  const env={program60:true,canvas:new EventTarget(),window:{},bus:{blackRun:{to:0,start:0}},
    performance:{now:()=>now},nowSec:()=>now/1000,gl:{isContextLost:()=>lost,flush(){}},lens:{},environment:{},
    renderer:{extensions:{has:()=>parallel},properties:{get:m=>({currentProgram:m==='batch'?program:null})},
      compile(group,lens,target){
        assert.equal(lens,env.lens);assert.equal(target,env.environment);compiled++;
        assert.equal(group.items[0].coloured,true);
        assert.equal(group.items.map(x=>x.material).join(','),'batch,deck,sky');
        return new Set(group.items.map(x=>x.material));
      }},
    T:{Group:class{add(...items){this.items=items}},Mesh,Color:class{},
      BufferGeometry:class{dispose(){cleaned++}},
      InstancedMesh:class extends Mesh{setColorAt(i){assert.equal(i,0);this.coloured=true} dispose(){cleaned++}}}};
  const api=vm.runInNewContext(desk+'\nstageOutput',env);
  const prime=()=>api.primeSurfaces('batch','deck','sky');
  prime();assert.equal(compiled,0);
  api.begin();prime();assert.equal(cleaned,2);
  assert.equal(api.holding(),true);assert.equal(env.bus.blackRun.start,.1);
  lost=true;assert.equal(api.holding(),true);assert.equal(checks,1);lost=false;
  ready=true;assert.equal(api.holding(),false);assert.equal(api.holding(),false);assert.equal(checks,2);
  ready=false;api.begin();prime();api.begin();assert.equal(api.holding(),false);assert.equal(checks,2);
  prime();now+=5000;assert.equal(api.holding(),false);assert.equal(checks,2);
  prime();program.program=null;assert.equal(api.holding(),false);assert.equal(checks,2);
  parallel=false;prime();env.program60=false;parallel=true;prime();assert.equal(compiled,4);
});

class Bitmap {
  constructor(id,width=1920){this.id=id;this.width=width;this.height=1080;this.closed=0}
  close(){this.closed++}
}
function link(window,name='stage-port'){
  const port={posted:[],closed:false,postMessage(value){this.posted.push(value)},close(){this.closed=true},
    receive(data){this.onmessage?.({data})}};
  const event=new Event('message');
  Object.assign(event,{source:window,origin:site,data:name,ports:[port]});
  window.dispatchEvent(event);
  return port;
}
function output(){
  const window=new EventTarget(),raf=[],style={},screen=[];
  const context={transferFromImageBitmap:b=>screen.push(b.id)};
  const document={documentElement:{style},querySelector:()=>({getContext:()=>context})};
  vm.runInNewContext(read('integrations/obs/pgm.js'),{window,document,URLSearchParams,
    location:new URL(site+'/obs.html?native=1'),ImageBitmap:Bitmap,requestAnimationFrame:f=>raf.push(f)});
  return {next:()=>link(window),paint:()=>raf.splice(0).forEach(f=>f()),style,screen};
}

test('a wipe changes the PGM backdrop only with its first valid picture, including across a song reload',()=>{
  const {next,paint,style,screen}=output();
  const a=next();
  a.receive(new Bitmap(1));paint();
  a.receive({glass:true});paint();
  assert.equal(style.background,'#000','the control packet is not an image');
  a.receive(new Bitmap(2,480));paint();
  assert.equal(style.background,'#000');assert.equal(a.posted.at(-1),false);
  a.receive(new Bitmap(3));paint();
  assert.equal(style.background,'transparent');
  const b=next();
  assert.equal(style.background,'transparent','keep the last complete composition during reload');
  b.receive(new Bitmap(4));paint();
  assert.equal(style.background,'#000','a new desk starts solid');
  b.receive({glass:true});b.receive(new Bitmap(5));b.receive({glass:false});b.receive(new Bitmap(6));
  paint();assert.equal(style.background,'transparent');assert.equal(screen.at(-1),5);
  paint();assert.equal(style.background,'#000');
  assert.deepEqual(screen,[1,3,4,5,6]);
});

test('a replaced port releases every old bitmap without changing the next stage or sending an ACK',()=>{
  const {next,paint,style,screen}=output();
  const old=next(),frames=[1,2,3].map(n=>new Bitmap(n));
  old.receive({glass:true});old.receive(frames[0]);old.receive(frames[1]);
  const active=next();
  assert.equal(old.closed,true);
  old.receive(frames[2]);
  paint();
  assert.equal(style.background,'#000');
  assert.deepEqual(screen,[]);
  assert.deepEqual(frames.map(b=>b.closed),[1,1,1]);
  active.receive(new Bitmap(4));paint();
  assert.deepEqual(screen,[4]);
  assert.deepEqual(old.posted,[]);assert.deepEqual(active.posted,[true]);
});

test('a hosted key shot warms its backdrop off air and releases the scratch bitmap',async()=>{
  for(const [host,key,expected] of [[true,true,1],[true,false,0],[false,true,0]]){
    const window=new EventTarget(),scratch={canvas:{},fillRect(){}},pg={};
    const document={body:{dataset:{}},getElementById:()=>pg};
    const cues=[{key}],backdrops=[],bitmaps=[];
    Object.assign(window,{StageGpu:{},StageHost:{active:host}});
    vm.runInNewContext(read('obs-sync.js'),{window,document,location:new URL(site+'/index.html?host=1&gpu=1'),
      URLSearchParams,performance,plan:cues,paper:()=>scratch,easeKeyBackdrop:ctx=>backdrops.push(ctx),
      addEventListener:window.addEventListener.bind(window),setInterval:()=>{},
      createImageBitmap:async image=>{const b=new Bitmap(1);bitmaps.push({image,b});return b}});
    const port=link(window);
    window.ObsSync.init();await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(backdrops,expected?[scratch]:[]);
    assert.equal(bitmaps.length,expected);
    if(expected){
      assert.equal(bitmaps[0].image,scratch.canvas);
      assert.equal(bitmaps[0].b.closed,1);
    }
    assert.equal(port.posted.length,0);
    assert.deepEqual(cues,[{key}]);
  }
});

test('a late GPU fence can recover within its slot without consuming the next pose',()=>{
  const window=new EventTarget(),timers=new Map(),noop=()=>{};
  let now=100,serial=0,inputs=0,draws=0,gates=0,held=false;
  const document={hidden:false,body:{dataset:{}},getElementById:()=>({})};
  window.StageGpu={};window.PerformerSource={tick:()=>inputs++};
  const env={window,document,location:new URL(site+'/index.html?host=1&gpu=1'),
    URLSearchParams,performance:{now:()=>now},addEventListener:window.addEventListener.bind(window),
    setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial},
    clearTimeout:id=>timers.delete(id),setInterval:noop,nowSec:()=>now/1000,
    gl:{},program60:true,programDue:()=>{gates++;return true},StageQuality:{state:{fps:60},busy:()=>held,sent:noop},
    stageOutput:{holding:()=>false},audio:{currentTime:1,paused:false},view:'basic',lastTick:-1,lastPaused:false,
    monitors:{ui:false},thumbTime:1,bus:{},dirty:true,layerBusy:()=>false,layerMoving:false,dispatch:{},
    tickBus:noop,tickLayers:noop,follow:noop,dispatchTick:noop,setReplay:noop,recordFrame:noop,preflightNext:noop,
    redraw(){draws++},updateReadout:noop,tickEditor:noop};
  vm.createContext(env);vm.runInContext(read('obs-sync.js'),env);
  const desk=read('desk.js');
  vm.runInContext(desk.slice(desk.indexOf('function scheduleStageLoop()'),desk.indexOf('\n(async()=>',desk.indexOf('function loop(')))+'\nscheduleStageLoop()',env);
  const step=(busy,late=0)=>{
    assert.equal(timers.size,1);const [id,{fn,ms}]=timers.entries().next().value;
    timers.delete(id);held=busy;now+=ms+late;fn();return ms;
  };
  step(false);step(true);
  assert.equal(draws,1);
  assert.equal(step(false),2);
  assert.deepEqual([draws,gates,inputs],[2,2,2]);
  step(true);assert.ok(step(true)>8,'a busy GPU must not be polled repeatedly');
  step(false);step(true);assert.ok(step(false)>8,'sustained pressure suspends retries');
  const settle=()=>{for(let i=0;i<30;i++)step(false)};
  settle();step(true);
  assert.equal(step(true),2);
  assert.ok(step(false)>8,'still pending after the retry, leave the slot empty');
  assert.equal(gates,inputs,'no extra tick for a blocked slot');
  settle();step(true,8);
  assert.ok(step(false)>2,'a late tick has no retry budget');
  settle();step(true);
  const before=draws;
  assert.equal(step(false,17),2);
  assert.equal(draws,before,'an expired timer must not present the old pose');
  step(false);
  assert.equal(draws,before+1);
  assert.equal(gates,inputs);
  settle();step(true);
  assert.equal(timers.values().next().value.ms,2);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(timers.size,0);
});

test('an ACK already queued on the old PGM or capture port cannot free a new port slot',async()=>{
  const window=new EventTarget(),pg={width:1920,height:1080};
  window.StageGpu={};
  const document={body:{dataset:{}},getElementById:()=>pg};
  vm.runInNewContext(read('obs-sync.js'),{window,document,location:new URL(site+'/index.html?host=1&gpu=1'),
    URLSearchParams,performance,setInterval:()=>{},addEventListener:window.addEventListener.bind(window),createImageBitmap:async()=>new Bitmap(1)});
  const a=link(window),first=link(window,'stage-capture-port');
  const b=link(window),second=link(window,'stage-capture-port');
  const submit=async()=>{window.ObsSync.recordPerfFrame(1);await new Promise(resolve=>setImmediate(resolve))};
  await submit();await submit();
  a.receive(true);first.receive(true);
  assert.equal(window.ObsSync.getPgmStats().outstanding,2);
  await submit();
  assert.equal(b.posted.length,2);assert.equal(second.posted.length,2);
  b.receive(true);second.receive(true);await submit();
  assert.equal(b.posted.length,3);assert.equal(second.posted.length,3);
});
