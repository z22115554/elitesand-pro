'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { fit, sampler, outline, clear } = require('../live-stage/integrations/host/full-body.cjs');
const { createLiveStage } = require('../electron/live-stage');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const host = name => read('live-stage/integrations/host/'+name);
const noop = () => {};
const wait = () => new Promise(resolve=>setImmediate(resolve));

function draw({x=.5,y=.5,width=.19,height=.88,logo=true,empty=false}={}) {
  const data = new Uint8Array(96*96*4);
  for (let row=0;row<96;row++) for (let col=0;col<96;col++) {
    const body = !empty && Math.abs((row+.5)/96-y)<height/2 && Math.abs((col+.5)/96-x)<width/2;
    if (body || (logo && col<14 && row>74)) data[(row*96+col)*4+3]=255;
  }
  return data;
}
test('Alpha grid ignores a lower corner logo, blank and opaque senders, and old resolutions',async()=>{
  const clean=outline(draw({logo:false}));
  assert.deepEqual(outline(draw()),clean);
  assert.equal(outline(draw({empty:true})),null);
  assert.equal(outline(draw({height:1,width:1})),null);
  const probe=sampler(), p=probe.sample();
  const give=(w,grid)=>probe.receive({width:w,height:2560,grid});
  for(let i=0;i<2;i++)give(720,draw({height:2}));
  for(let i=0;i<3;i++)give(1280,draw());
  assert.deepEqual(await p,clean);
});
test('Standby half-body fit centres off-axis poses, keeps margins and leaves already complete bodies alone',async()=>{
  for (const x of [-.54,.54,0]) {
    let position={positionX:x,positionY:-1.35,size:-73}, captures=0, moves=0;
    const sample=async()=>outline(draw({x:.5+position.positionX/2,y:.5-position.positionY/2,
      height:(position.size+100)*.072,width:(position.size+100)*.014}));
    const guard={capture(){captures++},withModel:fn=>fn(position,(next,check)=>{
      check();assert.equal(captures,1);moves++;position=next;
    })};
    const options={guard,sample,wait:noop,cancelled:()=>false,status:noop};
    assert.equal(await fit(options),true);
    assert.equal(clear(await sample()),true);
    assert.ok(moves>=1&&moves<=9);
    const n=moves;
    assert.equal(await fit(options),false);
    assert.equal(moves,n);
    assert.equal(captures,1);
  }
});
test('Cancellation before VTS write and an irreducible crop stop safely',async()=>{
  const sample=async()=>outline(draw({height:2}));
  let count=0, stop=false;
  const guard={capture:noop,withModel:fn=>fn({size:-31},(next,check)=>{check();count++})};
  await assert.rejects(fit({guard,sample,cancelled:()=>stop,status:s=>{if(s==='adjusting')stop=true},wait:noop}),/停止/);
  assert.equal(count,0);
  await assert.rejects(fit({guard,sample,cancelled:()=>false,status:noop,wait:noop}),/未完整/);
  assert.equal(count,8);
});
test('Transport crosses only the active child; replies are one-shot. Empty play selects library, playback stays on main',async()=>{
  const ui=new EventTarget(), wire=[], calls=[];
  let panel,track=null,playing=false,raised=0;
  const child=Object.assign(new EventEmitter(),{connected:true,pid:923,
    send(data,cb){wire.push(data);cb()},kill(){throw Error('unnecessary')}});
  const desk=createLiveStage({app:{isPackaged:true},platform:'win32',start:()=>child,
    notify:msg=>panel(msg),focusPanel:()=>raised++});
  const shell={liveStageSupported:true,liveStage:()=>Promise.resolve(desk.state()),
    onLiveStageStatus(fn){panel=fn;return noop},sendStageClock:p=>desk.forward(p)};
  const AppShared={state:{currentOffsetMs:0},isPlaying:()=>playing,requestPlayback(on,options){
    assert.equal(options.localPlay,true);playing=on;calls.push(on);
  }};
  const VKState={getCurrentTrack:()=>track};
  Object.assign(ui,{ElitesandShell:shell,AppShared,VKState});
  const document={readyState:'loading',hidden:false,querySelector:s=>s.includes('library')?{click:()=>calls.push('select')}:null};
  vm.runInNewContext(read('public/js/app-live-stage.js'),{window:ui,document,AppShared,VKState,
    setInterval:noop,clearInterval:noop,setTimeout:noop,clearTimeout:noop,console});
  desk.open();
  const ask=(action,request)=>child.emit('message',{type:'transport',action,request});
  ask('play',1);assert.deepEqual(calls,[]);
  child.emit('message',{type:'ready'});
  ask('play',1);assert.equal(wire.at(-1).action,'select');assert.equal(raised,1);
  desk.forward(wire.at(-1));assert.equal(raised,1);
  track={id:'song'};ask('play',2);ask('play',2);ask('pause',3);ask('close',4);
  assert.deepEqual(calls,['select',true,false]);assert.equal(playing,false);
  assert.equal(wire.at(-1).ok,true);
  ask('select',5);assert.equal(raised,2);
  const close=desk.close();child.emit('exit',0);await close;
});
test('Desk playback has no audio player; it publishes standby/track changes and forwards explicit gestures',async()=>{
  const ui = new EventTarget(), calls=[], events=[];
  let receive;
  ui.StageGpu={onPlayback(fn){receive=fn},transport:async action=>{calls.push(action);return {action,ok:true}}};
  ui.addEventListener('stage-track-change',e=>events.push(e.detail.hasTrack));
  vm.runInNewContext(host('client.js'),{window:ui,location:{reload:noop},performance,CustomEvent,EventTarget,setInterval:noop});
  const api=ui.StageHost;
  assert.equal(api.hasTrack,false);
  receive({type:'track',version:'first',source:{beatmap:{duration:60}}});
  assert.equal(api.hasTrack,true);assert.equal(api.audio.muted,true);
  assert.equal((await api.transport('play')).ok,true);
  assert.equal((await api.transport('launch')).ok,false);
  receive({type:'wait',idle:true});assert.equal(api.hasTrack,false);
  assert.deepEqual(events,[true,false]);assert.deepEqual(calls,['play']);
  const gpu=host('stage-gpu.cjs');
  assert.match(gpu,/const mode='basic'/);
  assert.match(gpu,/assets\/elitesand-pro\.ico/);
  assert.ok(gpu.includes("process.env.ELITESAND_STAGE_STATS==='1'?'&stats=1':''"));
});

// Exercise the same control state machine a standby GPU window runs.
// No real Electron, VTS credentials, native receivers, or OBS connection.
async function controller({fail=false,manual=false,initiallyAllowed=true,initiallyEnabled=true,consent=false,backup=false}={}) {
  const desktop=Object.assign(new EventEmitter(),{isDestroyed:()=>false});
  const frame={url:'http://localhost:17420/index.html?host=1'};
  desktop.webContents=Object.assign(new EventEmitter(),{mainFrame:frame,getURL:()=>frame.url,isDestroyed:()=>false,send:noop});
  let ipc;
  const emitter=Object.assign(new EventEmitter(),{handle:(channel,fn)=>{ipc=fn},removeHandler:noop});
  const event={sender:desktop.webContents,senderFrame:frame};
  let pending=backup,pose='cut',moves=0,resets=0,resizes=0,allowed=initiallyAllowed,views=0;
  class Role {
    constructor(){this.enabled=initiallyEnabled;this.authorized=allowed;this.view={};this.revision=0;}
    state(){return {enabled:this.enabled,authorized:this.authorized}}
    set(key,value){this[key]=value}
    live(){return this.enabled&&this.view.mode!=='off'}
    receive(view){views++;this.view=view;this.authorized=allowed}
    release(){} stop(){this.closed=true}
  }
  const guard={
    pending:()=>pending,capture:async()=>{pending=true},
    restore:async()=>{resets++;pending=false;pose='cut'},
    withModel:fn=>fn({size:-73},async(next,check)=>{
      check();if(!pending)throw Error('no backup');moves++;if(!fail)pose='full';
    }),
  };
  const utilityProcess={fork:()=>{
    const child=Object.assign(new EventEmitter(),{postMessage:()=>queueMicrotask(()=>{
      resizes++;child.emit('message',{ok:true});child.emit('exit',0);
    })});return child;
  }};
  const deps={
    electron:{utilityProcess}, 'node:fs':{existsSync:()=>false},'node:path':path,
    '../spout/paths.cjs':{stateDir:'ignore'},'../spout/quality.cjs':{hasBackup:()=>false,readAuto:()=>true,saveAuto:noop,presets:['auto']},
    './role-stability.cjs':{RoleStability:Role,settings:noop},'./recovery.cjs':{desktop:()=>guard},
    '../obs/desk.cjs':{ObsDesk:class{ state(){return {}} disconnect(){} }},
    './full-body.cjs':{clear,fit:options=>fit({...options,wait:noop}),
      sampler:()=>({sample:async()=>outline(draw({height:pose==='cut'?1.3:.86}))})},
  };
  const req=Object.assign(n=>deps[n],{resolve:n=>n});
  const mod={exports:{}};
  vm.runInNewContext(host('control-main.cjs'),{module:mod,process:{env:{}},require:req,URL,setTimeout,clearTimeout,console});
  mod.exports({ipcMain:emitter,app:{isPackaged:false},desk:desktop,site:'http://localhost:17420',output:()=>null});
  const pulse=()=>emitter.emit('stage-role-view',event,'chat',1920,1017,false,manual,false);
  const state=()=>ipc(event,'state');
  const ready=async()=>{await wait();for(let i=0;i<20;i++){if(!(await state()).resizing)return;await wait()}throw Error('busy')};
  if(consent)await ipc(event,'allowVtsChanges');
  return {pulse,ready,state,allow(){allowed=true},views:()=>views,
    close(){desktop.close=noop;desktop.emit('close',{preventDefault:noop})},
    reload(){desktop.webContents.emit('did-start-navigation',{isMainFrame:true,isSameDocument:false})},
    call:(key,value)=>ipc(event,key,value),counts:()=>({moves,resets,resizes,pending})};
}
test('Saved preferences and authorization never grant permission to change VTS. Reload retains it, reopening resets it', async()=>{
  for(let n=0;n<3;n++){
    const c=await controller();
    assert.equal((await c.state()).consent.vts,false);
    for(let i=0;i<8;i++)c.pulse();
    for(const [key,value] of [['stability',true],['fitFullBody'],['auto',true],['quality','auto'],['retryStability'],['naturalChat',false]]){
      assert.match((await c.call(key,value)).error,/確認/);
    }
    assert.equal(c.views(),0);
    assert.deepEqual(c.counts(),{moves:0,resets:0,resizes:0,pending:false});
    assert.equal((await c.call('allowVtsChanges')).consent.vts,true);
    c.pulse();await c.ready();c.reload();c.pulse();await c.ready();
    assert.equal((await c.state()).consent.vts,true);
    assert.equal(c.counts().moves,1);
    c.close();await wait();assert.equal(c.counts().resets,1);
  }
});
test('Opening and closing with a prior backup never moves the model; explicit restore is always accessible',async()=>{
  const c=await controller({backup:true});
  assert.equal((await c.state()).vts.canRestore,true);
  assert.match((await c.call('allowVtsChanges')).error,/還原/);
  c.pulse();c.close();await wait();
  assert.deepEqual(c.counts(),{moves:0,resets:0,resizes:0,pending:true});
  const d=await controller({backup:true});
  assert.equal((await d.call('restore')).consent.vts,false);
  d.pulse();await d.ready();
  assert.deepEqual(d.counts(),{moves:0,resets:1,resizes:0,pending:false});
});
test('Standby waits for permission, fits once, allows explicit retry and keeps restore manual',async()=>{
  const c=await controller({initiallyAllowed:false,consent:true});
  c.pulse();await c.ready();assert.equal(c.counts().moves,0);
  c.allow();c.pulse();await c.ready();
  assert.equal((await c.state()).framing.phase,'ready');
  for(let i=0;i<10;i++)c.pulse();await c.ready();
  assert.deepEqual(c.counts(),{moves:1,resets:0,resizes:1,pending:true});
  await c.call('restore');c.pulse();await c.ready();
  assert.deepEqual(c.counts(),{moves:1,resets:1,resizes:1,pending:false});
  await c.call('fitFullBody');await c.ready();
  assert.deepEqual(c.counts(),{moves:2,resets:1,resizes:2,pending:true});
});
test('Unfit models roll back once and a manual lock vetoes automatic model movement',async()=>{
  const c=await controller({fail:true,consent:true});c.pulse();await c.ready();
  c.pulse();await c.ready();
  assert.equal((await c.state()).framing.phase,'retry');
  assert.equal((await c.state()).framing.canRetry,true);
  assert.deepEqual(c.counts(),{moves:8,resets:1,resizes:0,pending:false});
  const m=await controller({manual:true,consent:true});m.pulse();await m.ready();
  assert.equal(m.counts().moves,0);
  assert.equal((await m.state()).framing.phase,'off');
});

test('Model change between a fitted sample and a move cancels the VTS write and preserves the original',async t=>{
  const {create}=require('../live-stage/integrations/host/recovery.cjs');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'es-frame-'));
  const filename=path.join(dir,'snap');
  t.after(()=>{if(fs.existsSync(filename))fs.unlinkSync(filename);fs.rmdirSync(dir)});
  let id='a',writes=0;
  const guard=create({filename,seal:s=>Buffer.from(s),unseal:b=>b.toString(),instance:()=>1,canBegin:()=>true,
    withApi:fn=>fn(async type=>{
      if(type!=='CurrentModelRequest'){writes++;return {}}
      return {modelID:id,modelLoaded:true,modelPosition:{size:-78,positionX:.5,positionY:-1,rotation:0}};
    }),resetWindow:noop,pause:noop});
  await guard.capture();
  await assert.rejects(guard.withModel(async(p,move)=>{
    id='b';
    await move({positionX:0,positionY:0,size:-88},noop);
  }),/模型已切換/);
  assert.equal(writes,0);assert.equal(guard.pending(),true);
  id='a';await guard.restore();assert.equal(guard.pending(),false);
});

test('Auto before Spout, the stability switch and permission waits without resizing and consumes the request once',async()=>{
  for (const checkAuto of [false,true]) {
    const c=await controller({initiallyAllowed:false,initiallyEnabled:false,consent:true});
    await c.call('auto',false);
    const res=await c.call('quality','auto');
    assert.equal(res.vts.auto,true);
    assert.equal(res.error,undefined);
    if(checkAuto)await c.call('auto',true);
    await c.call('stability',true);
    c.pulse();await c.ready();
    assert.deepEqual(c.counts(),{moves:0,resets:0,resizes:0,pending:false});
    c.allow();c.pulse();await c.ready();c.pulse();await c.ready();
    assert.deepEqual(c.counts(),{moves:1,resets:0,resizes:1,pending:true});
    assert.equal((await c.state()).framing.phase,'ready');
  }
  const c=await controller({initiallyAllowed:false});
  await c.call('quality','auto');await c.call('auto',false);
  c.allow();c.pulse();await c.ready();
  assert.equal(c.counts().moves,0);
  assert.equal(c.counts().resizes,0);
});
