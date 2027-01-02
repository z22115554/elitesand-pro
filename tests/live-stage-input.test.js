'use strict';

// Exercise the actual preload and performer with controlled delivery/tick order.
// A frame is either owned by the live texture or closed exactly once.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'live-stage', file), 'utf8');
const performer = read('performer.js');
const preload = read('integrations/host/gpu-preload.cjs');
const noop = () => {};
const origin = 'http://127.0.0.1:17420';

function silhouette({head=0, feet=0, floor=88}={}) {
  const grid = new Uint8Array(96*96*4);
  const paint = (l,t,r,b) => {
    for (let y=t;y<b;y++) for (let x=l;x<r;x++) grid[4*(96*y+x)+3]=255;
  };
  paint(39+head,8,57+head,30);
  paint(34+feet,30,62+feet,65);
  paint(38+feet,65,46+feet,floor);
  paint(50+feet,65,58+feet,floor);
  return grid;
}
const full = silhouette();
function setup({hosted=false,storage,discover=!!storage,guard=false,bridge}={}) {
  let now=1000, stream=0, stale;
  const frames=[], handlers=new Map(), tasks=[],routes=[];
  const listen = (name,fn) => handlers.set(name,fn);
  const remove = name => handlers.delete(name);
  const surface={addEventListener:listen,removeEventListener:remove};
  class Frame {
    constructor(seq,displayWidth,displayHeight) {
      Object.assign(this,{seq,displayWidth,displayHeight,closed:0});
      frames.push(this);
    }
    close(){ this.closed++; }
  }
  class Texture {
    constructor(image){ this.image=image;this.userData={}; }
    addEventListener(type,fn){ if(type==='dispose')this.disposer=fn; }
    dispose(){ this.disposer?.(); }
  }
  const vector = () => ({set(x,y,z){ Object.assign(this,{x,y,z}); }});
  const player={position:vector(),scale:vector(),material:{map:{image:{width:720,height:1280},userData:{}}}};
  const portrait=player.material.map, face={value:portrait};
  const scenery={traverse(fn){fn({material:{uniforms:{face}}});fn({});}};
  const window={StageHost:{active:hosted},StageGpu:{receive(on,...args){ if(on){routes.push(args);return ++stream;} }}};
  // Simulate both optional capabilities for the dormant source unit tests.
  if(discover)window.ViewCameras={setSender:noop};
  if(discover)window.StageGpu.listSenders=async()=>['VTubeStudioSpout','Warudo 舞台','VSeeFace'];
  const localStorage=storage&&{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  const context={window,localStorage,TextEncoder,location:{origin},performance:{now:()=>now},URL,VideoFrame:Frame,THREE:{Texture},player,scenery,
    document:{createElement:()=>({getContext:()=>({clearRect:noop,drawImage:noop,getImageData:()=>({data:full})})}),getElementById:()=>surface},
    setTimeout(fn){ stale=fn;return 1; },clearTimeout(){ stale=null; },queueMicrotask:fn=>tasks.push(fn),
    addEventListener:listen,removeEventListener:remove};
  if(bridge){
    delete window.StageGpu;
    context.WebSocket=class { constructor(){return bridge} };
  }
  if(guard){
    Object.assign(context,{URLSearchParams,sessionStorage:localStorage,CustomEvent,track:{beat:.5,zero:0},
      audio:{paused:true,currentTime:0},invalidate:noop});
    Object.assign(window,{dispatchEvent:noop,ready:true});
    vm.runInNewContext(read('broadcast-safety.js'),context)
  }
  vm.runInNewContext(performer,context);
  const source=window.PerformerSource;
  source.initDefaultFromPlayer();
  function connect(){ source.connectSpout();tasks.splice(0).forEach(fn=>fn()); }
  connect();
  function send(seq,grid=full,w=720,h=1280,streamId=stream,portraitU){
    const frame=new Frame(seq,w,h);
    handlers.get('message')({source:window,origin,data:{type:'elitesand-gpu-frame',frame,seq,streamId,grid,portraitU}});
    return frame;
  }
  function tick(ms=1000/60){
    now+=ms;
    source.tick(now/1000);
    const shown=player.material.map?.image;
    if(shown instanceof Frame)assert.equal(shown.closed,0,'displayed texture is still owned');
    return shown?.seq;
  }
  function finish(){
    source.disconnect();
    for (const f of frames) assert.equal(f.closed,1,'release frame '+f.seq);
  }
  return {source,player,portrait,face,send,tick,connect,finish,routes,window,gpu:window.StageGpu,state:()=>source.getState(),expire:()=>stale?.(),
    safety:window.StageSafety,flush:()=>tasks.splice(0).forEach(fn=>fn()),
    hide:persisted=>handlers.get('pagehide')({persisted}),
    lose:()=>handlers.get('webglcontextlost')({preventDefault:noop}),
    restore:()=>handlers.get('webglcontextrestored')()};
}

test('a guarded desk quarantines a cropped GPU texture before the stage, LED and floor can sample it',()=>{
  const f=setup({hosted:true,guard:true});
  const hidden=()=>{
    assert.equal(f.player.visible,false);
    assert.equal(f.player.material.map,null);
    assert.equal(f.face.value,null);
  };
  let seq=0;
  function sample(grid=full,n=1){
    for(let i=0;i<n;i++){f.send(++seq,grid);f.tick(110)}
  }
  hidden();sample(full,7);
  assert.equal(f.safety.getState().phase,'live');assert.equal(f.player.visible,true);
  sample(silhouette({floor:96}));hidden();
  assert.equal(f.state().ready,true,'the private framing probe still works');
  f.tick(1650);f.expire();hidden();
  assert.equal(f.safety.getState().locked,true);
  sample(full,10);hidden();
  assert.equal(f.safety.reconnect(),true);f.flush();
  sample(silhouette({floor:96}),36);hidden();
  assert.equal(f.safety.getState().locked,true);
  f.safety.configure({manual:true});f.safety.reconnect();f.flush();
  sample(full,10);hidden();
  assert.equal(f.safety.getState().phase,'ready');
  assert.equal(f.safety.take(),true);sample();
  assert.equal(f.player.material.map.image.seq,seq);
  assert.equal(f.face.value,f.player.material.map);
  f.lose();hidden();f.restore();sample(full,8);hidden();
  f.safety.disconnect();hidden();
  f.safety.demo();assert.equal(f.player.material.map,f.portrait);
  f.finish()
});

test('a new song, rebuilt floor, stall or lost context cannot put the demo portrait on VTS output',()=>{
  const f=setup();
  function waiting(){
    assert.equal(f.state().mode,'spout');
    assert.equal(f.state().ready,false);
    assert.equal(f.player.visible,false);
    assert.equal(f.player.material.map,null,'wall and side feeds cannot sample the demo');
    assert.equal(f.face.value,null,'no demo on the reflective floor');
  }
  function live(seq){
    const next=f.send(seq);
    assert.equal(f.tick(),seq);
    assert.equal(f.player.visible,true);
    assert.equal(f.face.value.image,next);
    assert.equal(f.player.material.map,f.face.value);
  }
  waiting();
  f.send(1,null);f.tick();waiting();
  f.send(2,new Uint8Array(full.length));f.tick();waiting();
  live(3);
  f.lose();waiting();f.restore();waiting();live(4);
  f.tick(1510);f.expire();waiting();
  f.face.value=f.player.material.map; // New scene binds the current map.
  live(5);
  f.connect();waiting();live(6);
  f.finish();
  assert.equal(f.player.visible,true);
  assert.equal(f.player.material.map,f.portrait,'explicit disconnect restores the demo');
  assert.equal(f.face.value,f.portrait);
});

test('a slow venue handoff keeps the actor until the first verified scene, then real silence expires',async()=>{
  const f=setup({hosted:true}),holds=[];
  let release;
  f.gpu.holdInput=on=>{
    holds.push(on);
    return on?new Promise(ok=>{release=ok}):Promise.resolve();
  };
  const actor=f.send(1);f.tick();
  assert.equal(f.source.prepareScene(),true);
  f.tick(1900);f.expire();
  assert.equal(f.state().ready,true,'a paused receiver is not a missing sender');
  assert.equal(f.player.visible,true);
  assert.equal(f.player.material.map.image,actor);
  assert.equal(f.face.value.image,actor,'the reflective floor keeps the same actor');
  assert.equal(f.source.prepareScene(),true);
  release(true);
  await new Promise(ok=>setImmediate(ok));
  assert.equal(f.source.prepareScene(),false);
  f.tick(100);f.expire();
  assert.equal(f.player.visible,true,'preserve the pose until the scene is verified');
  f.source.finishScene();
  assert.deepEqual(holds,[true,false]);
  f.send(2);assert.equal(f.tick(),2);
  f.tick(1501);f.expire();
  assert.equal(f.state().spoutStatus,'stalled');
  assert.equal(f.player.visible,false);
  assert.equal(f.face.value,null);
  f.finish();
});

test('an abandoned venue hold cannot pin a stale texture or a later connection',()=>{
  const f=setup({hosted:true});
  f.gpu.holdInput=()=>new Promise(()=>{});
  f.send(1);f.tick();f.source.prepareScene();
  f.tick(5500);f.expire();
  assert.equal(f.state().spoutStatus,'stalled');
  assert.equal(f.player.visible,false);
  f.connect();f.send(2);f.tick();
  f.tick(1501);f.expire();
  assert.equal(f.state().spoutStatus,'stalled');
  f.finish();
});

test('navigation releases the live texture and queue before the previous desk disappears',()=>{
  const f=setup();
  const current=f.send(1);f.tick();
  const queued=f.send(2);
  f.hide(true);assert.equal(current.closed,0);
  f.hide(false);
  assert.equal(current.closed,1);assert.equal(queued.closed,1);
  assert.equal(f.player.material.map,null);
  assert.equal(f.state().ready,false);
  f.finish();
});

test('close VideoFrames already posted to a retiring or disconnected desk',async()=>{
  const f=setup({hosted:true});
  let retire=0;
  f.gpu.retireInput=async()=>++retire;
  const displayed=f.send(1);f.tick();
  const queued=f.send(2);
  assert.equal(await f.source.retireInput(),1);
  assert.equal(f.source.holdingFirstFrame(),true);
  assert.equal(displayed.closed,1);assert.equal(queued.closed,1);
  assert.equal(f.send(3).closed,1);
  f.lose();f.restore();
  assert.equal(f.state().ready,false);
  f.finish();
  assert.equal(f.send(4).closed,1,'a transfer already posted before disconnect needs an owner');
  f.connect();
  assert.equal(f.send(5,full,720,1280,1).closed,1);
  f.send(1,full,720,1280,2);assert.equal(f.tick(),1);
  f.finish();
});

test('VTS never presents a late pose or renews freshness with a replay',()=>{
  const f=setup();
  const poses=[91,93,92,94].map(seq=>{ f.send(seq);return f.tick(); });
  assert.deepEqual(poses,[91,93,93,94]);
  const {received,packets}=f.state();
  for(const seq of [94,90,93])assert.equal(f.send(seq).closed,1);
  assert.equal(f.tick(1550),94);
  assert.equal(f.state().received,received);
  assert.equal(f.state().packets,packets);
  assert.equal(f.state().gpuDropped,4);
  f.expire();
  assert.equal(f.state().spoutStatus,'stalled');
  f.send(95);assert.equal(f.tick(),95);
  f.finish();
});

test('repeated empty silhouettes cannot reuse a previous actor or renew the live timeout',()=>{
  const f=setup(),clear=new Uint8Array(full.length);
  f.send(1);f.tick();
  for(let n=2;n<10;n++){
    const blank=f.send(n,n%3===0?null:clear);
    assert.equal(f.tick(200),1);
    assert.equal(blank.closed,1);
  }
  assert.equal(f.state().received,1);
  f.expire();
  assert.equal(f.state().spoutStatus,'stalled');
  f.send(10,clear);f.tick();assert.equal(f.player.visible,false);
  f.send(11);assert.equal(f.tick(),11);
  assert.equal(f.player.visible,true);
  f.finish();
});

test('hosted handoff holds the previous output only until the first valid pose or the source timeout',()=>{
  const f=setup({hosted:true});
  assert.equal(f.source.holdingFirstFrame(),true);
  f.send(1,null);f.tick(500);
  assert.equal(f.source.holdingFirstFrame(),true);
  f.send(2);f.tick();
  assert.equal(f.source.holdingFirstFrame(),false);
  f.connect();
  assert.equal(f.source.holdingFirstFrame(),true);
  f.tick(1501);
  assert.equal(f.source.holdingFirstFrame(),false);
  assert.equal(f.player.visible,false);
  f.send(1);assert.equal(f.tick(),1);
  f.finish();
  const regular=setup();
  assert.equal(regular.source.holdingFirstFrame(),false);
  regular.finish();
});

test('pending VTS poses keep all useful motion in order without an extra tick',()=>{
  const f=setup();
  f.send(7);assert.equal(f.tick(),7);
  f.send(10);f.send(8);f.send(9);
  assert.equal(f.send(9).closed,1);
  assert.deepEqual([f.tick(),f.tick(),f.tick()],[8,9,10]);
  assert.equal(f.state().gpuDropped,1);
  f.finish();
});

test('automatic centring lets a sway pass and follows a settled move only on fresh silhouettes',()=>{
  for(const cropped of [false,true]){
    const f=setup(), pose=dx=>silhouette({head:dx,feet:cropped?0:dx,floor:cropped?96:88});
    let seq=0;
    const move=(offset,ms=100)=>{
      const delivered=f.send(++seq,offset===null?null:pose(offset));
      assert.equal(f.tick(ms),seq);
      assert.equal(f.player.material.map.image,delivered,'the actor moves immediately');
    };
    move(0);
    assert.equal(f.state().calibration.usingHead,cropped);
    for(const dx of [6,6,6,6,6,6,0,-6,6,-6,0]){
      move(dx);
      assert.equal(f.player.position.x,0,'do not counter a short shift');
    }
    move(6);
    assert.ok(f.state().smooth.faceU>.5,'facial tracking continues');
    for(let i=0;i<9;i++)move(null);
    assert.equal(f.player.position.x,0,'repainting one sample cannot confirm a new position');
    for(let i=0;i<12;i++)move(6);
    assert.ok(f.state().smooth.footU>.54,'a stable move can recenter');
    f.finish();
  }
});

test('automatic centring keeps small movements continuous and requires a stable destination',()=>{
  const f=setup();
  const step=(seq,dx)=>{f.send(seq,silhouette({feet:dx}));f.tick(100);return f.player.position.x};
  assert.equal(step(1,0),0);
  for(const [i,dx] of [3,5,7,9,11,13,15].entries())assert.equal(step(i+2,dx),0);
  assert.equal(step(9,0),0);
  const first=step(10,1);
  assert.ok(first<0);
  assert.ok(step(11,2)<first,'small changes must not accumulate into one large move');
  f.finish();
});

test('a one-sample change in the shoes does not snap the stage floor, a body translation still plants',()=>{
  const f=setup();
  let seq=0;
  const step=grid=>{f.send(++seq,grid);f.tick(100);return f.player.position.y};
  const y=step(full);
  f.source.setStageStability(true,1);
  for(let i=0;i<12;i++)step(full);
  assert.equal(f.state().calibration.planted,true);
  const spur=silhouette({floor:91});
  assert.equal(step(spur),y);
  assert.equal(step(null),y);
  assert.equal(step(full),y);
  const lift=full.slice().copyWithin(0,4*96*4).fill(0,92*96*4);
  assert.ok(step(lift)<y);
  assert.ok(Math.abs(f.state().smooth.footV-84/96)<1e-8);
  assert.equal(step(full),y);
  assert.equal(step(spur),y);
  assert.ok(step(spur)>y,'a second measurement confirms the new floor');
  f.finish();
});

test('an explicit anchor, calibration lock or dimension change overrides pending automatic movement',()=>{
  const f=setup();
  f.send(1);f.tick();
  f.send(2,silhouette({feet:6,head:-6}));f.tick();
  assert.equal(f.player.position.x,0);
  f.source.setSpoutCalibration({anchor:'feet'});
  assert.ok(f.player.position.x<0);
  f.source.setSpoutCalibration({anchor:'head'});
  assert.ok(f.player.position.x>0);
  f.source.setSpoutCalibration({locked:true,centerU:.42});
  f.send(3);f.tick(900);
  assert.equal(f.state().smooth.footU,.42);
  f.source.setSpoutCalibration(null);
  f.send(4,silhouette({feet:5}));f.tick();
  f.send(5,silhouette({feet:-6}),1080,1920);f.tick();
  assert.ok(f.player.position.x>0);
  f.finish();
});

test('manual anchor response is independent of render refresh rate',()=>{
  const at=hz=>{
    const f=setup();f.send(1);f.tick();
    f.source.setSpoutCalibration({anchor:'feet'});
    f.send(2,silhouette({feet:6}));
    for(let i=0;i<hz/5;i++)f.tick(1000/hz);
    const x=f.player.position.x;
    f.finish();return x;
  };
  const reference=at(60);
  assert.ok(reference<0);
  for(const hz of [30,120,165])assert.ok(Math.abs(reference-at(hz))<1e-8);
});

test('a late old size cannot drain the next measured GPU texture or reset a lock',()=>{
  const f=setup();
  f.send(1);f.tick();
  f.send(4,null,1080,2048);
  f.send(3,full,1080,2048);
  assert.equal(f.send(2).closed,1);
  assert.equal(f.tick(),3);
  f.source.setSpoutCalibration({locked:true});
  assert.equal(f.tick(),4);
  assert.equal(f.send(2).closed,1);
  assert.equal(f.tick(),4);
  assert.equal(f.state().srcW,1080);
  assert.equal(f.state().calibration.locked,true);
  f.finish();
});

test('VTS overload carries the most recent silhouette into the retained frames',()=>{
  for(const [width,height,limit] of [[720,1280,3],[2048,4096,2]]){
    const f=setup();
    const first=f.send(1,full,width,height);
    for(let i=2;i<=limit+1;i++)f.send(i,null,width,height);
    assert.equal(first.closed,1);
    assert.equal(f.tick(),2);
    assert.equal(f.state().ready,true);
    assert.equal(f.state().gpuDropped,1);
    assert.equal(f.send(1,full,width,height).closed,1);
    f.finish();
  }
});

test('VTS uint32 wrap keeps order and invalid deliveries cannot advance the sequence',()=>{
  const f=setup();
  f.send(0xfffffffe);assert.equal(f.tick(),0xfffffffe);
  for(const seq of [NaN,Infinity,-1,1.5,2**32,'1',null,0x7ffffffe])assert.equal(f.send(seq).closed,1);
  assert.equal(f.send(20,full,9000,9000).closed,1);
  f.send(0);f.send(0xffffffff);f.send(1);
  assert.deepEqual([f.tick(),f.tick(),f.tick()],[0xffffffff,0,1]);
  assert.equal(f.send(0xffffffff).closed,1);
  f.finish();
});

test('context recovery and reconnect start a new stream and release old in-flight frames',()=>{
  const f=setup();
  f.send(501);f.tick();
  const old=f.send(502);
  f.lose();assert.equal(old.closed,1);
  assert.equal(f.send(503).closed,1);
  f.restore();
  assert.equal(f.send(505,full,720,1280,1).closed,1);
  f.send(1);assert.equal(f.tick(),1);
  f.send(2);f.connect();
  assert.equal(f.send(511,full,720,1280,2).closed,1);
  f.send(1);assert.equal(f.tick(),1);
  f.finish();
});

test('preload rejects late imports from both a previous song document and a disconnected stream',async()=>{
  let accept,api;
  const sent=[],posted=[];
  const electron={contextBridge:{exposeInMainWorld(k,v){if(k==='StageGpu')api=v;}},
    ipcRenderer:{on:noop,send:(...args)=>sent.push(args)},
    sharedTexture:{setSharedTextureReceiver(fn){accept=fn;}}};
  function loadSong(seed){
    vm.runInNewContext(preload,{require:()=>electron,location:{origin,pathname:'/index.html'},
      Math:Object.assign(Object.create(Math),{random:()=>seed}),
      document:{addEventListener:noop},window:{addEventListener:noop,postMessage:data=>posted.push(data)}});
    return api.receive(true);
  }
  const previous=loadSong(.25);
  const a=loadSong(.5);
  assert.notEqual(previous,a);
  assert.ok(Number.isSafeInteger(a));
  let gets=0,releases=0;
  const importedSharedTexture={getVideoFrame(){gets++;return {};},release(){releases++;}};
  await accept({importedSharedTexture},{seq:30,streamId:previous});
  assert.equal(gets,0);
  api.receive(false);const b=api.receive(true);
  assert.notEqual(a,b);
  assert.deepEqual(sent.at(-1),['stage-gpu-enable',true,b]);
  for(const streamId of [a,b])await accept({importedSharedTexture},{seq:1,streamId});
  api.receive(false);await accept({importedSharedTexture},{seq:2,streamId:b});
  assert.equal(releases,4);assert.equal(gets,1);
  assert.equal(posted.length,1);assert.equal(posted[0].streamId,b);
});

test('The desk remembers the exact Spout name and alpha across songs and context loss, without mixing streams',()=>{
  const storage=new Map(),name='Warudo 舞台';
  const first=setup({storage});
  assert.deepEqual(first.routes,[[]],'VTS still uses the original receive(true)');
  const vts=first.send(100);first.tick();
  const waiting=first.send(101);
  assert.equal(first.source.setSpoutInput(name,'premultiplied'),true);
  first.connect();
  assert.equal(vts.closed,1);assert.equal(waiting.closed,1);
  assert.deepEqual(first.routes.at(-1),[name,'premultiplied']);
  assert.equal(first.state().sender,name);
  assert.equal(first.send(102,full,720,1280,1).closed,1);
  assert.equal(first.state().ready,false);
  assert.equal(first.player.material.map,null);
  first.send(1);assert.equal(first.tick(),1);
  first.lose();first.restore();
  assert.deepEqual(first.routes.at(-1),[name,'premultiplied']);
  assert.equal(first.send(2,full,720,1280,2).closed,1);
  first.send(1);assert.equal(first.tick(),1);
  first.finish();

  const second=setup({storage,hosted:true});
  assert.deepEqual(second.routes,[[name,'premultiplied']]);
  assert.equal(second.source.holdingFirstFrame(),true);
  second.send(9);assert.equal(second.tick(),9);
  assert.equal(second.source.holdingFirstFrame(),false);
  assert.equal(second.source.setSpoutInput('VSeeFace','straight'),true);
  second.connect();
  assert.deepEqual(second.routes.at(-1),['VSeeFace','straight']);
  assert.equal(second.send(10,full,720,1280,1).closed,1);
  second.send(1);assert.equal(second.tick(),1);
  assert.equal(second.source.setSpoutInput('VTubeStudioSpout'),true);
  second.connect();
  assert.deepEqual(second.routes.at(-1),[]);
  assert.equal(second.send(11,full,720,1280,2).closed,1);
  second.send(1);assert.equal(second.tick(),1);
  second.finish();
  const third=setup({storage});
  assert.deepEqual(third.routes,[[]]);
  assert.deepEqual({...third.source.getSpoutInput()},{name:'VTubeStudioSpout',alpha:'auto'});
  third.finish();
});

test('External performers can walk and stay off-centre, while manual calibration and VTS still follow the selected anchor',()=>{
  const f=setup({storage:new Map()});
  f.source.setSpoutInput('Warudo 舞台');f.connect();
  let seq=0;
  function move(dx){
    const frame=f.send(++seq,silhouette({feet:dx,head:dx}),1920,1080);
    assert.equal(f.tick(100),seq);
    assert.equal(f.player.material.map.image,frame);
  }
  move(0);
  f.source.setStageStability(true,7); // a final VTS status may arrive after switching
  const scale=f.player.scale.x;
  for(const dx of [-10,10]){
    for(let i=0;i<15;i++){
      move(dx);
      assert.equal(f.player.position.x,0,'the plane must not counteract walking');
      assert.equal(f.player.scale.x,scale);
      assert.equal(f.state().calibration.stabilizing,false);
    }
    assert.ok((f.state().bounds.footU-.5)*dx>0,'the silhouette itself moved');
  }
  f.source.setSpoutCalibration({anchor:'feet'});
  assert.ok(f.player.position.x<0);
  f.source.setSpoutCalibration(null);
  assert.equal(f.player.position.x,0);
  f.source.setSpoutInput('VTubeStudioSpout');f.connect();
  assert.equal(f.source.holdingFirstFrame(),true);
  move(0);
  assert.equal(f.source.holdingFirstFrame(),false);
  for(let i=0;i<15;i++)move(10);
  assert.ok(f.player.position.x<0,'VTS still recentres once the new stance settles');
  f.finish();
});

test('A 3D performer can jump, approach, hold a low pose and return without moving the calibrated frame',()=>{
  const f=setup({storage:new Map()});
  f.window.ViewCameras={setSender:noop,isFixed:()=>true};
  f.source.setSpoutInput('Warudo');f.connect();
  f.send(1,full);f.tick();
  const base=[f.player.position.x,f.player.position.y,f.player.scale.y];
  const moved=silhouette({head:8,feet:8});
  // Lift feet and keep the smaller silhouette for longer than the zoom detector.
  moved.fill(0,4*96*71);
  for(let i=2;i<=26;i++){
    f.send(i,i<=20?moved:full);f.tick(100);
    assert.deepEqual([f.player.position.x,f.player.position.y,f.player.scale.y],base);
    if(i<=20)assert.ok(f.state().bounds.footV<.8&&f.state().bounds.footU>.5);
  }
  f.finish()
});

test('A guarded fixed 3D feed allows crouches with planted feet and rejects actual shrinkage',()=>{
  const f=setup({hosted:true,guard:true,storage:new Map()});
  f.window.ViewCameras={setSender:noop,isFixed:()=>true};
  f.source.setSpoutInput('Warudo');f.connect();
  let seq=0;
  const hold=grid=>{for(let i=0;i<14;i++){f.send(++seq,grid);f.tick(100)}};
  hold(full);
  const low=silhouette();
  low.fill(0,0,4*96*36);
  hold(low);
  assert.equal(f.safety.getState().phase,'live');
  hold(full);
  for(let y=0;y<96;y++)for(let x=0;x<96;x++)if(Math.abs(x-48)>6)low[4*(96*y+x)+3]=0;
  hold(low);
  assert.equal(f.safety.getState().locked,true);
  f.finish()
});

test('External pan tracks the displayed frame between sparse scans without moving on a repeated paint',()=>{
  const f=setup({storage:new Map()});
  f.source.setSpoutInput('Warudo');f.connect();
  const send=(i,u,grid=null)=>f.send(i,grid,1920,1080,undefined,u);
  send(1,.5,full);f.tick();
  const floor=f.player.position.y;
  send(3,.504);send(2,.502);
  for(let i=2;i<=19;i++){
    const u=.5+(i-1)*.002;
    if(i>3)send(i,u,i%6===1?silhouette({floor:i===13?88:87,head:3,feet:3}):null);
    assert.equal(f.tick(),i);
    assert.equal(f.state().smooth.faceU,u);
    if(i!==2){
      f.tick();
      assert.equal(f.state().smooth.faceU,u);
    }
    assert.equal(f.player.position.y,floor);
  }
  send(20,NaN);f.tick();
  assert.ok(Number.isFinite(f.state().smooth.faceU));
  f.source.setSpoutCalibration({anchor:'feet'});
  send(21,.88,full);f.tick();
  assert.notEqual(f.state().smooth.faceU,.88);
  f.source.setSpoutInput('VTubeStudioSpout');f.connect();
  send(22,.88,full);f.tick();
  assert.equal(f.state().smooth.faceU,.5);
  f.finish();
});

test('A one-cell sampling gap at the tips of outstretched arms does not interrupt external tracking',()=>{
  const f=setup({storage:new Map()});
  f.source.setSpoutInput('VSeeFace');f.connect();
  const pose=(fragments=[])=>{
    const grid=silhouette();
    for(let x=23;x<=72;x++)grid[4*(96*24+x)+3]=255;
    for(const [x,y] of fragments)grid[4*(96*y+x)+3]=255;
    return grid;
  };
  const send=(i,grid,u)=>{
    f.send(i,grid,1280,720,undefined,u);
    f.tick();
    return f.state();
  };
  const original=send(1,pose(),.5);
  for(let i=2;i<=14;i++){
    const u=.5+(i-1)*.002;
    const s=send(i,i===2?pose([[21,24],[74,24]]):i===8?pose():null,u);
    assert.equal(s.smooth.faceU,u,'follow the same texture at frame '+i);
    assert.equal(s.smooth.footV,original.smooth.footV);
    assert.equal(s.calibration.ignoredCorners,0);
  }
  // Even a small, genuinely detached graphic must stay out of the pan.
  const logo=send(15,pose([[2,2]]),.15);
  assert.equal(logo.calibration.ignoredCorners,1);
  assert.ok(logo.smooth.faceU>.48);
  assert.ok(send(16,null,.15).smooth.faceU>.48);
  f.source.setSpoutInput('VTubeStudioSpout');f.connect();
  const vts=send(17,pose([[21,24]]),.1);
  assert.equal(vts.calibration.ignoredCorners,1);
  assert.equal(vts.smooth.faceU,.5);
  f.finish();
});

test('Stock close shots follow a walking source without moving the actor or panning wide and locked shots',()=>{
  const src=read('director.js');
  const input={external:true,ready:true,mode:'spout',srcW:1280,srcH:720,
    smooth:{valid:true,footU:.5,faceU:.6,footV:.95,topV:.05},calibration:{locked:false}};
  const ctx={window:{PerformerSource:{getState:()=>input,get externalSpout(){return input.external}}},
    compositions:{face:{group:'faces'},half:{group:'halves'},wide:{group:'vistas'}},ratio:16/9,H:1080,
    clamp:(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),smooth:()=>1};
  vm.runInNewContext(src.slice(src.indexOf('function eyeTravelHeight('),src.indexOf('function poseFor(')),ctx);
  const shot=()=>({x:0,y:1.72,yaw:0,elev:0,h:.62,d:4});
  const pan=choice=>{const lens=shot();ctx.framePortrait(lens,{choice});return lens.x};
  const eye=()=>{const lens=shot();ctx.frameEyes(lens);return lens.x};
  assert.equal(pan('wide'),0);
  const shift=pan('face');
  assert.ok(shift<-.6&&shift>-.8);
  Object.assign(ctx,{rad:Math.PI/180,world:{},opts:{},safeLens:x=>x,mountedFrame:r=>r.keys[0].v});
  ctx.window.StagePoints={focus:()=>null};
  vm.runInNewContext(src.slice(src.indexOf('function poseFor('),src.indexOf('// Default cameras may')),ctx);
  const auto={choice:'half',keys:[{v:[.62,1.72,0,0,4,0,0]}],take:{start:0,duration:6}};
  assert.equal(ctx.poseFor(auto,0,{},0).x,shift);
  assert.equal(ctx.poseFor({...auto,edited:true},0,{},0).x,0);
  assert.equal(ctx.poseFor({...auto,emptyStage:true},0,{},0).x,0);
  assert.equal(pan('half'),shift);
  // Every column of a three-way split, or a walking performer leaves the middle one.
  for(const column of ['splitWide','splitCenter','splitKnee'])assert.equal(pan(column),shift,column);
  assert.ok(eye()<-.5);
  input.smooth.faceU=.4;
  assert.ok(Math.abs(pan('face')+shift)<1e-6);
  input.calibration.locked=true;
  assert.equal(pan('face'),0);
  assert.equal(eye(),0);
  input.calibration.locked=false;input.external=false;
  assert.equal(ctx.poseFor(auto,0,{},0).x,0);
  assert.equal(pan('face'),0);assert.equal(pan('splitCenter'),0);
  assert.ok(eye()>0&&eye()<.2,'legacy VTS eye insert remains bounded');
});

test('Invalid names, failed persistence and legacy desks cannot silently replace the selected source',()=>{
  const storage=new Map(),f=setup({storage});
  const name='VSeeFace';
  assert.equal(f.source.setSpoutInput(name,'straight'),true);
  for(const input of [null,0,'',' ','bad\0name','bad\\name','bad\x85name','\ud800','聲'.repeat(80),
      'Elitesand Live Stage PGM','elitesand live stage pgm_2']){
    assert.equal(f.source.setSpoutInput(input),false,JSON.stringify(input));
  }
  const before=[...storage];
  storage.set=(key,value)=>{
    if(value==='Warudo 舞台')throw Error('storage full');
    return Map.prototype.set.call(storage,key,value);
  };
  assert.equal(f.source.setSpoutInput('Warudo 舞台','premultiplied'),false);
  assert.deepEqual([...storage],before);
  assert.deepEqual({...f.source.getSpoutInput()},{name,alpha:'straight'});
  f.connect();assert.deepEqual(f.routes.at(-1),[name,'straight']);
  f.finish();
  const legacy=setup({storage,discover:false});
  assert.deepEqual(legacy.routes,[[]]);
  assert.equal(legacy.source.setSpoutInput(name),false);
  assert.deepEqual([...storage],before);
  legacy.finish();
});

test('Desktop profiles without discovery cannot reuse an old input or connect to a custom bridge',()=>{
  const storage=new Map([['live-stage.spout-sender','Studio A'],['live-stage.receive-vts-on-open','1']]);
  const f=setup({storage,discover:false,hosted:true});
  assert.equal(f.source.canResumeInput(),false);
  assert.deepEqual(f.routes,[[]]);
  assert.equal(f.source.getSpoutInput().name,'VTubeStudioSpout');
  assert.equal(f.source.setSpoutInput('Studio A'),false);
  assert.throws(()=>f.source.connectSpout('ws://127.0.0.1:17421/'));
  assert.throws(()=>f.source.connectSpout('ws://127.0.0.1:17420/?sender=studio'));
  assert.deepEqual(f.routes,[[]]);
  f.finish();
});

test('The legacy bridge rejects renamed inputs and drops VTS authorization on a sender change',()=>{
  const bridge={close:noop},f=setup({bridge});
  bridge.onopen();
  const meta=sender=>bridge.onmessage({data:JSON.stringify({sender})});
  meta('VTubeStudioSpout');
  assert.equal(f.state().sender,'VTubeStudioSpout');
  for(const name of ['Studio A','VTubeStudioSpout2',null,'vtubestudiospout']){
    meta(name);
    assert.equal(f.state().sender,'');
    assert.equal(f.state().ready,false);
  }
  f.finish();
});
