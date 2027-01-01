'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),EventEmitter=require('node:events');
const host=file=>fs.readFileSync(path.join(__dirname,'../live-stage/integrations/host',file),'utf8');
const site='http://127.0.0.1:17420',vts='VTubeStudioSpout',avatar='Warudo 舞台';
const invalid=['','  ','a\\b','a\0b','a\x85b','\ud800','字'.repeat(80),'elitesand live stage pgm_1'];
const noop=()=>{};

// Run the actual host, desk controls and sandbox bridge together. Only the
// Electron, VTS and native calls are inert; no window, GPU or profile needed.
async function fixture(hint){
  const windows=[],handlers={},events=[],transfers=[],posts=[],releases=[],selections=[],finds=[],resets=[],switches=[];
  const samples=[],eyes=[],views=[],writes=[];
  let now=0,ready,tick,watch,frame,receive,controls;
  const disk={existsSync:()=>false,readFileSync:()=>JSON.stringify(hint),writeFileSync:(_,s)=>writes.push(JSON.parse(s))};
  const native={
    listSenders:()=>[vts,...invalid,avatar,avatar,'VSeeFace'],
    selectSender(name,mode){selections.push([name,mode]);return true},
    findSender(last,name){
      finds.push([last,name]);
      return name===avatar?{found:true,share:5,adapter:{luid:'0:fab4',current:false}}:{found:false};
    },
    matchAdapter:()=>true,resetInput:trim=>resets.push(trim),frame:()=>frame,release:id=>releases.push(id)
  };
  class Window extends EventEmitter{
    constructor(){
      super();windows.push(this);
      this.webContents=Object.assign(new EventEmitter(),{mainFrame:{url:''},getURL:()=>this.webContents.mainFrame.url,
        postMessage:noop,setFrameRate:noop,startPainting:noop,setWindowOpenHandler:noop,isDestroyed:()=>false,send:noop});
    }
    setPosition(){} setContentSize(){} isDestroyed(){return false}
    async loadURL(url){this.webContents.mainFrame.url=url}
  }
  class Role{
    constructor(){
      this.view={};this.enabled=this.authorized=true;
      this.eyes={open:()=>{eyes.push('open');return true},close:()=>eyes.push('close')};
    }
    state(){return {enabled:this.enabled}}
    live(){return this.view.mode!=='off'}
    receive(view){this.view=view;views.push(view.mode)}
  }
  const ipcMain=Object.assign(new EventEmitter(),{handle:(name,fn)=>handlers[name]=fn});
  const app=Object.assign(new EventEmitter(),{commandLine:{appendSwitch:(...args)=>switches.push(args.join('='))},
    whenReady:()=>({then(fn){ready=fn;return {catch:noop}}})});
  const sharedTexture={
    setSharedTextureReceiver(fn){receive=fn},
    importSharedTexture:({allReferencesReleased})=>({release:allReferencesReleased}),
    sendSharedTexture(_,meta){
      const job=Promise.withResolvers();
      transfers.push({meta,async deliver(){
        await receive({importedSharedTexture:{
          getVideoFrame:()=>meta.seq,release:()=>job.resolve()
        }},meta);
        await new Promise(setImmediate);
      }});
      return job.promise;
    }
  };
  const deps={
    electron:{app,ipcMain,BrowserWindow:Window,session:{defaultSession:{setPermissionRequestHandler:noop}},sharedTexture},
    'node:path':path,'node:fs':disk,'node:net':{createServer:()=>({once:noop,listen:(_p,_h,cb)=>cb()})},
    './assets.cjs':{site,install:noop},'./monitor-windows.cjs':{install:noop},
    '../../../electron/gpu-preference':require('../electron/gpu-preference'),
    '../spout/paths.cjs':{stateDir:'local',nativeFile:()=>'native'},native,
    '../spout/quality.cjs':{ownerTime:noop,hasBackup:()=>false,readAuto:()=>false,presets:['auto','1080']},
    './role-stability.cjs':{RoleStability:Role,settings:noop,configureProfile:noop},
    './recovery.cjs':{desktop:()=>({capture:noop,restore:noop,pending:()=>false})},
    './full-body.cjs':{sampler:()=>({receive:it=>samples.push(it.seq)})},
    '../obs/desk.cjs':{ObsDesk:class{state(){return {}}}}
  };
  const ctx={__dirname:'.',Buffer,URL,performance:{now:()=>now},module:{},
    process:Object.assign(new EventEmitter(),{connected:true,env:{ELITESAND_APPLIED_GPU:'{"mode":"auto","native":"luid:0:e6bf"}'},send:m=>events.push(m)}),
    require:key=>{if(!(key in deps))throw Error(key);return deps[key]},
    setTimeout:fn=>tick=fn,clearTimeout:noop,setInterval:(fn,ms)=>{if(ms===500)watch=fn},clearInterval:noop};
  vm.runInNewContext(host('control-main.cjs'),ctx);
  deps['./control-main.cjs']=opts=>(controls=ctx.module.exports(opts));
  vm.runInNewContext(host('stage-gpu.cjs'),{...ctx});
  await ready();
  const [desk,output]=windows.map(w=>w.webContents);
  const event={sender:desk,senderFrame:desk.mainFrame};
  const ipcRenderer=Object.assign(new EventEmitter(),{
    send:(key,...args)=>ipcMain.emit(key,event,...args),
    invoke:async(key,...args)=>handlers[key](event,...args)
  });
  const window={addEventListener:noop,postMessage:m=>posts.push(m.frame)};
  const contextBridge={exposeInMainWorld:(key,api)=>window[key]=api};
  vm.runInNewContext(host('gpu-preload.cjs'),{window,document:window,location:new URL(desk.mainFrame.url),
    navigator:{userActivation:{isActive:true}},require:()=>({contextBridge,ipcRenderer,sharedTexture})});
  output.emit('paint',{texture:{textureInfo:{handle:{ntHandle:1}},release:noop}});
  return {api:window.StageGpu,events,transfers,posts,releases,selections,finds,resets,switches,samples,eyes,views,writes,
    native,handlers,ipcMain,event,output,controls,at(time,seq){
      now=time;frame=seq&&{seq,ntHandle:seq,width:4096,height:8192,grid:[],edge:true};tick();watch();
    }};
}

test('Spout discovery stays on the desk, excludes program feedback and never switches the source',async()=>{
  const s=await fixture();
  assert.deepEqual(Array.from(await s.api.listSenders()),[vts,avatar,'VSeeFace']);
  assert.deepEqual(s.selections,[]);
  const wrong={sender:s.output,senderFrame:s.output.mainFrame};
  for(const e of [wrong,{...s.event,senderFrame:{...s.event.senderFrame}}]){
    assert.equal(s.handlers['stage-gpu-senders'](e).length,0);
    s.ipcMain.emit('stage-gpu-enable',e,true,5,avatar);
  }
  assert.equal(s.selections.length,0);
  s.api.receive(true);
  for(const name of invalid)s.api.receive(true,name);
  s.api.receive(true,vts,'unknown');
  s.at(100,1);
  assert.deepEqual(s.selections,[[vts,'auto']]);
  assert.equal(s.transfers.length,0);
  assert.equal((await s.api.control('state')).vts.inputIssue,'blocked');
  delete s.native.listSenders;delete s.native.selectSender;
  assert.equal((await s.api.listSenders()).length,0);
  s.api.receive(true,avatar);s.at(200,2);
  assert.equal(s.transfers.length,0);
  s.api.receive(true);s.at(300,3);
  await s.transfers[0].deliver();
  assert.deepEqual(s.posts,[3]);
});

test('Source changes and same-name reconnects release late GPU imports without displaying them or stalling the new source',async()=>{
  const s=await fixture();
  const initial=s.api.receive(true);s.at(100,1);
  const held=s.api.holdInput(true);
  const next=s.api.receive(true,avatar,'premultiplied');s.at(200,2);
  assert.equal(s.api.receive(false),next);
  const again=s.api.receive(true,avatar,'straight');s.at(300,3);
  const last=s.api.receive(true,avatar,'straight');s.at(400,4);
  assert.equal(last,initial+3);
  assert.deepEqual(s.transfers.map(t=>t.meta.streamId),[initial,next,again,last]);
  assert.deepEqual(s.selections,[[vts,'auto'],[avatar,'premultiplied'],[avatar,'straight'],[avatar,'straight']]);
  assert.deepEqual(s.resets,[false,false,false,false]);
  assert.deepEqual(s.samples,[1]);
  assert.deepEqual(s.releases,[]);
  for(const i of [3,0,2,1])await s.transfers[i].deliver();
  assert.equal(await held,false);
  assert.deepEqual(s.posts,[4]);
  assert.deepEqual(s.releases,[4,1,3,2]);
  s.api.receive(true);s.at(500,5);await s.transfers[4].deliver();
  assert.deepEqual(s.samples,[1,5]);
  assert.deepEqual(s.writes,[avatar,vts]);
  assert.ok(!JSON.stringify(s.events).includes(avatar));
});

test('The cached adapter hint and no-frame diagnostics follow only the named sender',async()=>{
  const s=await fixture(avatar);
  assert.deepEqual(s.finds,[[0,avatar]]);
  assert.ok(s.switches.includes('use-adapter-luid=0,64180'));
  s.api.receive(true,avatar);s.at(2500);
  assert.equal((await s.api.control('state')).vts.inputIssue,'gpu');
  s.api.receive(true,'VSeeFace');s.at(2550);
  assert.equal((await s.api.control('state')).vts.inputIssue,'');
  s.at(4500);
  assert.deepEqual(s.finds,[[0,avatar],[0,avatar],[0,'VSeeFace']]);
  assert.equal((await s.api.control('state')).vts.inputIssue,'none');
  const fallback=await fixture(invalid.at(-1));
  assert.deepEqual(fallback.finds,[[0,vts]]);
});

test('Leaving VTS disconnects its controls, while switching back preserves the original consent',async()=>{
  const {api,views,eyes}=await fixture();
  api.receive(true);
  await api.control('allowVtsChanges');
  api.roleView('show',1280,720);assert.equal(await api.eyeOpen(),true);
  api.receive(true,'VSeeFace');
  api.roleView('show',1280,720);
  for(const command of ['allowVtsChanges','quality','preferredQuality','stability','fitFullBody','auto','naturalChat','retryStability']){
    const state=await api.control(command,true);
    assert.equal(state.error,'請先確認本次 VTS 調整。');
    assert.equal(state.consent.vts,false);
  }
  assert.equal(await api.eyeOpen(),false);
  assert.equal((await api.eyeRequest('CurrentModelRequest')).ok,false);
  assert.deepEqual(eyes,['open','close']);
  assert.deepEqual(views,['show','off']);
  api.receive(true);api.roleView('show',1280,720);
  assert.equal((await api.control('state')).consent.vts,true);
  assert.deepEqual(views,['show','off','show']);
});

test('A VTS resize awaiting its placement backup is cancelled even after switching away and back',async()=>{
  const {api,events}=await fixture();
  api.receive(true);
  await api.control('allowVtsChanges');
  const resize=api.control('quality','1080');
  api.receive(true,avatar);
  api.receive(true);
  const result=await resize;
  assert.equal(result.error,'已停止全身取景。');
  assert.equal(result.vts.preset,'original');
  assert.ok(events.some(item=>item.event==='backup'));
  assert.ok(!events.some(item=>item.event==='resize-ready'));
});
