'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createLiveStage}=require('../electron/live-stage');
const source=name=>fs.readFileSync(path.join(__dirname,'../live-stage',name),'utf8');
const part=(file,start,end)=>{
  const text=source(file),a=text.indexOf(start),b=text.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,file+' '+start);
  return text.slice(a,b);
};
const noop=()=>{},flush=()=>new Promise(resolve=>setImmediate(resolve));
const site='http://127.0.0.1:17420';

// Exercise the actual Electron sidecar handlers without starting Chromium,
// opening a port, or making a GPU or VTube Studio connection.
async function sidecar(){
  const windows=[],log=[],events=[],timers=new Map();
  let ready,controls,frames=0,completed=0,stopped=0;
  class Window extends EventEmitter{
    constructor(){
      super();windows.push(this);this.ports=[];
      this.webContents=Object.assign(new EventEmitter(),{
        setFrameRate:noop,setWindowOpenHandler:noop,startPainting:noop,stopPainting:()=>log.push('stop'),
        postMessage:(name,_,ports=[])=>this.ports.push([name,ports.length]),getURL:()=>this.url,
        isDestroyed:()=>this.isDestroyed(),
      });
    }
    setPosition(){} setContentSize(){} setAspectRatio(){}
    isDestroyed(){return !!this.closed}
    close(){this.destroy()}
    destroy(){if(!this.closed){this.closed=true;this.emit('closed')}}
    async loadURL(url){this.url=url;this.webContents.emit('did-finish-load')}
  }
  const app=Object.assign(new EventEmitter(),{commandLine:{appendSwitch:noop},getGPUFeatureStatus:()=>({}),
    quit:noop,whenReady:()=>({then(fn){ready=fn;return {catch:noop}}})});
  const native={
    sendPGM(){log.push('send');return stopped?0:++frames},
    getStatus:()=>({framesSent:frames,stopped,sourceCopyCompletedSequence:completed}),
    closePGM:()=>log.push('join'),
  };
  const deps={
    electron:{app,BrowserWindow:Window,MessageChannelMain:class{},session:{defaultSession:{setPermissionRequestHandler:noop}},
      ipcMain:Object.assign(new EventEmitter(),{handle:noop})},
    'node:net':{createServer:()=>({once:noop,listen:(_port,_host,cb)=>cb()})},'node:path':path,
    './assets.cjs':{site,install:noop},'./role-stability.cjs':{configureProfile:noop},'./monitor-windows.cjs':{install:noop},
    '../spout/quality.cjs':{ownerTime:()=>0,owned:()=>false},'../spout/paths.cjs':{nativeFile:()=> 'gpu'},gpu:native,
    './control-main.cjs':opts=>{controls=opts;return {disconnect:noop}},
  };
  vm.runInNewContext(source('integrations/host/stage-gpu.cjs'),{
    process:Object.assign(new EventEmitter(),{env:{},connected:true,send:m=>events.push(m)}),
    require:key=>{assert.ok(key in deps,key);return deps[key]},__dirname:'.',URL,performance,
    setTimeout:noop,clearTimeout:noop,setInterval:(fn,ms)=>{timers.set(ms,fn);return ms},clearInterval:ms=>timers.delete(ms),
  });
  await ready();
  const [desk,screen]=windows;
  const paint=label=>screen.webContents.emit('paint',{texture:{
    textureInfo:{codedSize:{width:1920,height:1080},handle:{ntHandle:1}},release:()=>log.push(label)}});
  const crash=win=>win.webContents.emit('render-process-gone',{}, {reason:'crashed',exitCode:1});
  return {app,controls,desk,screen,paint,crash,windows,events,log,timers,complete:id=>{completed=id},stop:()=>{stopped=1}};
}

test('Spout stop joins once before freeing outstanding handles, even without another paint',async()=>{
  for(const mode of ['timer','paint','crash']){
    const s=await sidecar();
    s.controls.startOutput();s.paint('done');s.paint('held');
    const tick=s.timers.get(4);
    s.complete(1);tick();assert.deepEqual(s.log,['send','send','done']);
    if(mode==='crash')s.crash(s.screen);
    else {s.stop();if(mode==='timer')tick();else s.paint('late')}
    assert.equal(s.timers.has(4),false);
    if(mode==='crash')assert.equal(s.controls.outputGone(),true);
    else assert.equal(s.controls.output().stopped,1);
    assert.deepEqual(s.desk.ports.at(-1),['stage-port',0]);
    s.controls.startOutput();tick();s.paint('cancelled');s.app.emit('before-quit');
    assert.deepEqual(s.log,['send','send','done','stop','join','held',...(mode==='paint'?['late']:[]),'cancelled']);
  }
});

test('capture close, renderer crash and reopening disconnect only the old capture sink',async()=>{
  const s=await sidecar();
  s.controls.startOutput();s.paint('pgm');
  for(const mode of ['close','crash','close']){
    await s.controls.openCaptureWindow();assert.equal(s.controls.captureOpen(),true);
    assert.deepEqual(s.desk.ports.at(-1),['stage-capture-port',1]);
    if(mode==='close')s.controls.closeCaptureWindow();else s.crash(s.windows.at(-1));
    assert.equal(s.controls.captureOpen(),false);
    assert.deepEqual(s.desk.ports.at(-1),['stage-capture-port',0]);
    assert.equal(s.controls.output().framesSent,1);
  }
  assert.ok(s.events.some(e=>e.event==='renderer-gone'&&e.data.target==='capture'));
});

test('host VTS recovery clears only the stale GPU failure, keeping independent errors',async()=>{
  for(const mode of ['success','fail','offline']){
    const child=Object.assign(new EventEmitter(),{pid:12,connected:true,send:(_msg,cb)=>cb()});
    const desk=createLiveStage({app:{isPackaged:true},platform:'win32',notify:noop,start:()=>child,
      recover:async()=>{if(mode==='fail')throw Error('pending')}});
    desk.open();
    for(const type of ['ready','stage-placement-owned'])child.emit('message',{type});
    if(mode==='offline')child.emit('error',Error('offline'));
    const closed=desk.close();
    child.emit('message',{type:'restoreFailed'});child.emit('exit',0);
    const state=await closed;
    if(mode==='success')assert.equal(state.phase,'idle');
    else assert.match(state.message,mode==='fail'?/VTS 設定尚未還原/:/導播台連線失敗/);
  }
});

test('closing the desk while parking neither rejects the completed return nor hides the OBS failure',async()=>{
  for(const action of ['goHome','goStage']){
    let parked=0,ready;
    const file='integrations/host/control-main.cjs';
    const ctx={
      desk:{isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send:(_event,mode,token)=>{
        if(mode==='parked'){parked++;throw Error('renderer gone')}
        queueMicrotask(()=>ready({},token,true));
      }}},
      ipcMain:{on:(_event,listener)=>{ready=listener}},trusted:()=>true,setTimeout:noop,clearTimeout:noop,
      obs:{refresh:noop,state:()=>({canReturn:true}),client:{isOpen:()=>true},onAir:false},
      consent:true,guard:{pending:()=>false},role:{enabled:true,pause:noop,quiet:noop},vtsInput:()=>true,
      preset:'',latched:false,steady:noop,leave:()=>true,arrive:()=>{throw Error('OBS failed')},
    };
    const run=vm.runInNewContext(part(file,'let wipe=false','// Wait for the picture')+
      part(file,'async function goHome()','// Put Stage')+
      part(file,'async function goStage()','// A hotkey')+
      'parked={};'+action,ctx);
    if(action==='goHome')await run();else await assert.rejects(run(),/OBS failed/);
    await flush();assert.equal(parked,1);
  }
});

function renderer(native,extra={}){
  const window=Object.assign(new EventTarget(),{ready:true,StageGpu:native,createImageBitmap:extra.createImageBitmap});
  const location=new URL(site+'/index.html'+(native?'?gpu=1':''));
  const ctx={window,location,URLSearchParams,performance,document:{body:{dataset:{}},getElementById:()=>({width:1920})},
    setInterval:noop,clearTimeout:noop,addEventListener:window.addEventListener.bind(window),...extra};
  vm.runInNewContext(source('obs-sync.js'),ctx);
  window.ObsSync.init();
  return {window,ctx,draw:()=>window.ObsSync.recordPerfFrame(1)};
}

test('a capture closing mid-copy drops its bitmap and stale ACKs cannot unblock its replacement',async()=>{
  const pending=[],closed=[],frames=[];
  const {window,ctx,draw}=renderer(true,{createImageBitmap:()=>new Promise(resolve=>pending.push(resolve))});
  const ipcRenderer=Object.assign(new EventEmitter(),{send:noop});
  window.postMessage=(data,origin,ports)=>window.dispatchEvent(Object.assign(new Event('message'),{source:window,origin,data,ports}));
  vm.runInNewContext(source('integrations/host/gpu-preload.cjs'),{
    window,location:ctx.location,document:new EventTarget(),require:()=>({ipcRenderer,contextBridge:{exposeInMainWorld:noop}})
  });
  const link=(...ports)=>ipcRenderer.emit('stage-capture-port',{ports});
  const port=id=>({postMessage:()=>frames.push(id),close:()=>closed.push(id)});
  const first=port('old'),next=port('new');
  link(first);const ack=first.onmessage;
  draw();link();link(next);pending.shift()({close:()=>closed.push('bitmap')});await flush();
  assert.deepEqual(closed,['old','bitmap']);
  for(let i=0;i<2;i++){draw();pending.shift()({});await flush()}
  ack();draw();assert.equal(pending.length,0);assert.deepEqual(frames,['new','new']);
  next.onmessage();link();draw();assert.equal(pending.length,0);
  assert.deepEqual(closed,['old','bitmap','new']);
});

test('JPEG worker closes a failed draw and terminates on errors or page exit during copy',async()=>{
  for(const reason of ['worker','draw','transfer','exit']){
    let worker,socket,resolve,terminated=0,released=0;
    const {window}=renderer(false,{
      WebSocket:class{constructor(){socket=this;this.readyState=1}close(){}},
      createImageBitmap:()=>new Promise(yes=>{resolve=yes}),OffscreenCanvas:class{},
      Blob:class{constructor(parts){this.text=parts.join('')}},URL:{createObjectURL:blob=>blob.text,revokeObjectURL:noop},
      Worker:class{
        constructor(code){
          worker=this;
          vm.runInNewContext(code,{self:this,postMessage:data=>this.onmessage({data}),
            OffscreenCanvas:class{getContext(){return {drawImage(){throw Error('draw')}}}}});
          this.run=this.onmessage;
        }
        postMessage(data){if(reason==='transfer')throw Error('transfer');this.run({data})}
        terminate(){terminated++}
      }
    });
    socket.onmessage({data:'watch'});
    if(reason==='worker')worker.onerror();
    if(reason==='exit')window.dispatchEvent(new Event('pagehide'));
    resolve({width:1920,height:1080,close:()=>released++});await flush();
    assert.equal(released,1,reason);assert.equal(terminated,1,reason);
  }
});

test('one late OBS status poll retries with a fresh ID, never retries a scene change or loops',async()=>{
  const timers=new Map(),requests=[],mod={exports:{}};
  let ws;
  class Socket extends EventEmitter{
    constructor(){super();ws=this;this.readyState=1}
    send(raw){requests.push(JSON.parse(raw).d)}
    terminate(){this.readyState=3}
    reply(request,responseData){
      this.emit('message',JSON.stringify({op:7,d:{requestId:request.requestId,requestStatus:{result:true},responseData}}));
    }
  }
  vm.runInNewContext(source('integrations/obs/desk.cjs'),{
    require:key=>key==='ws'?{WebSocket:Socket}:require(key),module:mod,
    setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout:fn=>timers.delete(fn)
  });
  function timeout(){
    const [fn,ms]=[...timers][0];assert.equal(ms,3500);timers.delete(fn);fn();
  }
  const list=name=>({scenes:[{sceneName:name}],currentProgramSceneName:name});
  for(const mutate of [false,true]){
    const obs=new mod.exports.ObsDesk(),opening=obs.connect({});
    ws.emit('message',JSON.stringify({op:2}));await flush();
    ws.reply(requests.at(-1),list('Home'));await flush();
    ws.reply(requests.at(-1),{inputs:[]});await opening;
    const poll=obs.refresh(false,true),old=requests.at(-1);
    timeout();const fresh=requests.at(-1);
    assert.notEqual(old.requestId,fresh.requestId);
    ws.reply(old,list('Late'));ws.reply(fresh,list('Home'));await poll;
    assert.equal(obs.state().scene,'Home');assert.equal(obs.state().connected,true);
    const failure=mutate?obs.client.request('SetCurrentProgramScene'):obs.refresh(false,true);
    const before=requests.length;
    timeout();if(!mutate)timeout();
    await assert.rejects(failure,/逾時/);
    assert.equal(requests.length,before+(mutate?0:1));assert.equal(obs.state().connected,false);
  }
});

test('replacing a live renderer drains the actor before disposal, holding PGM until a new frame',async()=>{
  for(const lost of [false,true]){
    const log=[],window=new EventTarget(),gl={isContextLost:()=>false};
    let surface;
    class Canvas extends EventTarget{
      cloneNode(){return new Canvas()}
      replaceWith(next){surface=next}
    }
    class VideoFrame{
      constructor(){this.displayWidth=1280;this.displayHeight=720}
      close(){log.push('drain')}
    }
    const old=surface=new Canvas();
    const state={mode:'spout',ready:true,liveTex:{userData:{stageGPU:true},dispose:()=>log.push('texture')}};
    const player={material:{map:state.liveTex,dispose:noop},geometry:{dispose:noop}};
    window.StageGpu={receive:on=>{log.push(on?'start':'stop');return 1}};
    window.PerformerSource={getState:()=>state};
    const timers=new Map();
    const ctx={player,state,gl,window,Event,VideoFrame,canvas:surface,track:{},location:{origin:site},document:{getElementById:()=>surface},
      addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window),
      queueMicrotask,staleTimer:0,spoutStatus:'',gpuBounds:null,requestLiveRepaint:noop,
      defaultSender:'VTubeStudioSpout',external:false,validGpuSize:()=>true,gpuDropped:0,
      swapPlayerTexture:tex=>{if(state.liveTex&&state.liveTex!==tex)state.liveTex.dispose();state.liveTex=tex;player.material.map=tex},
      renderer:{dispose:()=>log.push('renderer')},stageRenderer:()=>({getContext:()=>gl}),
      setTimeout:(fn,ms)=>{timers.set(ms,fn);return ms},clearTimeout:ms=>timers.delete(ms),
      releaseScenery:noop,arrange:noop,invalidate:noop,notice:noop};
    for(const name of 'mirror image bloom blur bloomWideA bloomWideB water filterGlow grade lampBokeh enlargePass sharpenPass lowPicture fullPicture blackTex'.split(' '))ctx[name]=null;
    const {pipe,stage}=vm.runInNewContext(
      part('engine/theatre.js','const stageOutput=','function arrange()')+
      part('performer.js','let acceptGpuFrame;','let gpuBounds=')+
      '({pipe:openGpuTransport({name:defaultSender}),stage:stageOutput})',ctx);
    pipe.onopen=pipe.onmessage=noop;await flush();
    window.dispatchEvent(Object.assign(new Event('message'),{origin:site,source:window,data:{type:'elitesand-gpu-frame',streamId:1,seq:1,frame:new VideoFrame()}}));
    if(lost)old.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
    else stage.failed('empty-frame');
    timers.get(lost?1800:0)();
    old.dispatchEvent(new Event('webglcontextrestored'));
    window.dispatchEvent(new Event('stage-surface-replaced'));
    assert.deepEqual(log,['start','stop','drain','texture','renderer','start']);
    assert.equal(stage.holding(),true);
    state.ready=true;assert.equal(stage.holding(),false);
    pipe.close();surface.dispatchEvent(new Event('webglcontextlost'));
    assert.equal(log.length,7);
  }
});

test('stingers resume with fresh programs and uniform locations, never using a stale warmup',()=>{
  const window={},sheet=new EventTarget(),timers=[],drawn=[],shaders=new Set();
  let program=0,lost=false;
  const gl={
    getExtension:()=>null,isContextLost:()=>lost,
    createShader(){const s={};shaders.add(s);return s},deleteShader:s=>shaders.delete(s),
    createProgram:()=>++program,deleteProgram:noop,attachShader:noop,detachShader:noop,shaderSource:noop,compileShader:noop,linkProgram:noop,
    getProgramParameter:()=>true,getUniformLocation:id=>id,useProgram:id=>drawn.push(id),
    uniform1f:noop,uniform2f:id=>assert.equal(id,program),uniform1fv:noop,viewport:noop,drawArrays:noop,
  };
  sheet.getContext=()=>gl;
  vm.runInNewContext(source('stinger.js'),{window,document:{createElement:()=>sheet},setTimeout:fn=>timers.push(fn)});
  const wipe=window.StageStinger,ctx={canvas:{width:1920,height:1080},save:noop,setTransform:noop,drawImage:noop,restore:noop};
  wipe.prepare('tide');lost=true;
  assert.equal(wipe.draw(ctx,'tide',.4,0,1),false,'loss can precede the DOM event');
  const event=new Event('webglcontextlost',{cancelable:true});sheet.dispatchEvent(event);
  assert.equal(event.defaultPrevented,true);assert.equal(wipe.has('tide'),false);
  wipe.draw(ctx,'tide',.4,0,2);lost=false;sheet.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(wipe.has('tide'),true);
  timers.forEach(fn=>fn());wipe.draw(ctx,'tide',.4,0,3);
  assert.deepEqual(drawn,[1,2,2]);assert.equal(shaders.size,0);
});

test('IMAG releases its raw pixel canvas when the wall is hidden and repaints on return',()=>{
  let uploads=0;
  const map={version:2,id:1,image:{data:new Uint8Array(4),width:1,height:1}};
  const ctx={backdrop:{group:{}},player:{material:{map}},ImageData:class{},Uint8Array,Uint8ClampedArray,
    paper:(width,height)=>({canvas:{width,height},putImageData:()=>uploads++}),
    scenery:{userData:{}},frameLook:{wall:'off'},LiveVJ:{integrated:()=>false},HazeWall:{set:noop}};
  const api=vm.runInNewContext(part('wall.js','function releaseImagRaw()','function drawImagFeed(')+
    part('wall.js','function updateWall(','function stageTypography(')+'({getPerformerDrawable,updateWall})',ctx);
  const first=api.getPerformerDrawable().source;
  assert.equal(api.getPerformerDrawable().source,first);assert.equal(uploads,1);
  api.updateWall(0,[]);assert.equal(first.width,0);assert.equal(first.height,0);
  assert.notEqual(api.getPerformerDrawable().source,first);assert.equal(uploads,2);
});
