'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const EventEmitter=require('node:events');
const gpu=require('../electron/gpu-preference'),journal=require('../server/utils/live-stage-log');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),noop=()=>{};
const RTX='luid:0:e6bf',UHD='0:fab4';

test('The switcher starts on the card VTS uses, unless the streamer picked one',()=>{
  const vts={found:true,adapter:{luid:UHD}},plan=(mode,sender,native=RTX)=>{
    const {switch:s,...rest}=gpu.stagePlan({applied:{mode,native},sender});return {...rest,switch:s&&s.join('=')};
  };
  assert.deepEqual(plan('auto',vts),{auto:true,followed:true,switch:'use-adapter-luid=0,64180'});
  assert.deepEqual(plan('auto',{found:true,adapter:{luid:'0:e6bf'}}),{auto:true,followed:false,switch:'use-adapter-luid=0,59071'});
  assert.deepEqual(plan('auto',{found:false}),{auto:true,followed:false,switch:'use-adapter-luid=0,59071'});
  assert.deepEqual(plan('auto',{found:true,adapter:null}),{auto:true,followed:false,switch:'use-adapter-luid=0,59071'});
  assert.deepEqual(plan('adapter',vts),{auto:false,followed:false,switch:'use-adapter-luid=0,59071'});
  assert.deepEqual(plan('system',vts,''),{auto:false,followed:false,switch:null});
  assert.equal(plan('auto',null,'high-performance').switch,'force_high_performance_gpu');
  assert.equal(plan('forced',vts,'low-power').switch,'force_low_power_gpu');
  assert.deepEqual(gpu.stagePlan({applied:{}}),{auto:true,followed:false,switch:null});
  for(const saved of ['auto','system'])assert.equal(gpu.plan({saved:{mode:saved},adapters:null}).mode,saved);
  assert.match(read('electron/main.js'),/mode: plan\.mode/);
});

function sidecar({sender={found:false},applied={mode:'auto',native:RTX},matches=()=>({luid:'0:e6bf'})}={}){
  let now=0,ready,timers=[],frame=null;const log=[],calls=[],switches=[],windows=[],handlers={};
  const status={framesSent:0,errors:0,stopped:0,sourceCopyCompletedSequence:0};
  const native={findSender(last){calls.push('find');return typeof sender==='function'?sender(last):sender},
    matchAdapter(){calls.push('match');return matches()},frame(){calls.push('frame');return frame},release:noop,
    sendPGM(){if(status.stopped)return 0;return ++status.framesSent},getStatus:()=>({...status})};
  class Window extends EventEmitter{
    constructor(){super();windows.push(this);this.webContents=Object.assign(new EventEmitter(),{mainFrame:{url:''},getURL:()=>this.webContents.mainFrame.url,
      postMessage:noop,setFrameRate:noop,startPainting:noop,setWindowOpenHandler:noop,isDestroyed:()=>false,send:noop})}
    setPosition(){} setContentSize(){} isDestroyed(){return false}
    async loadURL(url){this.webContents.mainFrame.url=url}
  }
  const app=Object.assign(new EventEmitter(),{commandLine:{appendSwitch:(...a)=>switches.push(a.join('='))},getGPUFeatureStatus:()=>({}),quit:noop,exit:noop,
    whenReady:()=>{calls.push('ready');return {then(fn){ready=fn;return {catch:noop}}}}});
  const ipc=Object.assign(new EventEmitter(),{handle:noop});let controls;
  const deps={electron:{app,BrowserWindow:Window,ipcMain:ipc,session:{defaultSession:{setPermissionRequestHandler:noop}},MessageChannelMain:class{},
      sharedTexture:{importSharedTexture:()=>({release:noop}),sendSharedTexture:()=>Promise.resolve()}},
    'node:path':path,'node:net':{createServer:()=>({once:noop,listen:(_p,_h,cb)=>cb()})},'./assets.cjs':{site:'http://127.0.0.1:17420',install:noop},
    '../spout/quality.cjs':{ownerTime:()=>0,owned:()=>false},'../spout/paths.cjs':{nativeFile:()=>'native'},native,
    './role-stability.cjs':{configureProfile:noop},'./monitor-windows.cjs':{install:noop},'../../../electron/gpu-preference':gpu,
    './control-main.cjs':options=>(controls=options,{})};
  vm.runInNewContext(read('live-stage/integrations/host/stage-gpu.cjs'),{URL,console,__dirname:'.',performance:{now:()=>now},
    process:Object.assign(new EventEmitter(),{connected:true,env:{ELITESAND_APPLIED_GPU:JSON.stringify(applied)},send:m=>m.type==='stage-log'&&log.push([m.event,m.data])}),
    require:k=>{if(!(k in deps))throw Error('Unexpected fixture import: '+k);return deps[k]},
    setTimeout:fn=>timers.push(['tick',fn]),clearTimeout:noop,setInterval:(fn,ms)=>timers.push([ms,fn]),clearInterval:noop});
  const run=kind=>{const due=timers.filter(t=>t[0]===kind);if(kind==='tick')timers=timers.filter(t=>t[0]!==kind);due.forEach(t=>t[1]())};
  return {log,calls,switches,status,handlers,app,start:()=>ready(),controls:()=>controls,
    at(t){now=t;run('tick');run(500)},frame(v){frame=v},set sender(v){sender=v},
    enable(){const {webContents:w}=windows[0];ipc.emit('stage-gpu-enable',{sender:w,senderFrame:w.mainFrame},true)},
    paint(){let freed=0;windows[1].webContents.emit('paint',{texture:{textureInfo:{codedSize:{width:1920,height:1080},handle:{ntHandle:Buffer.alloc(8)}},release:()=>freed++}});return freed}};
}
const issues=s=>s.log.filter(([e])=>e==='input-source').map(([,d])=>d.source);

test('The card is chosen before Chromium starts, and the first real texture settles it once',async()=>{
  const s=sidecar({sender:{found:true,share:9,adapter:{luid:UHD}}});
  assert.ok(s.switches.includes('use-adapter-luid=0,64180'));
  assert.deepEqual(s.calls,['find','ready']);
  assert.ok(!s.switches.some(x=>/force-high-performance/.test(x)),'the hyphenated switch does nothing');
  await s.start();s.enable();
  // The receiver must not open before the card is known.
  s.at(500);assert.ok(!s.calls.includes('frame'));
  // Matching needs no output request, and one answer is enough.
  s.paint();s.paint();assert.equal(s.calls.filter(c=>c==='match').length,1);
  s.at(520);assert.ok(s.calls.includes('frame'));
  assert.deepEqual({...s.log.find(([e])=>e==='gpu-adapter')[1]},{matched:true,followed:true});
});

test('A texture that never matches is tried three times, then the old behaviour takes over',async()=>{
  const s=sidecar({matches:()=>null});await s.start();s.enable();
  for(let t=0;t<12000;t+=16){s.at(t);s.paint()}
  assert.equal(s.calls.filter(c=>c==='match').length,3);
  assert.ok(s.calls.includes('frame'));assert.deepEqual(issues(s),[]);
});

test('Without a performer the panel says which of the known reasons it is',async()=>{
  const s=sidecar();await s.start();s.paint();s.enable();
  const go=async(from,to)=>{for(let t=from;t<=to;t+=500){s.at(t);await new Promise(setImmediate)}};
  await go(0,2500);assert.equal(s.controls().inputIssue(),'none');
  const vts=(share,adapter)=>last=>last===share?{found:true,unchanged:true}:{found:true,share,adapter};
  s.sender=vts(5,{luid:UHD,current:false});await go(3000,9000);assert.equal(s.controls().inputIssue(),'gpu');
  s.sender=vts(6,null);await go(9500,14000);assert.equal(s.controls().inputIssue(),'blocked');
  s.sender=vts(7,{luid:RTX,current:true});await go(14500,20000);assert.equal(s.controls().inputIssue(),'quiet');
  s.frame({ntHandle:1,width:1080,height:1920,seq:1});await go(20500,21000);assert.equal(s.controls().inputIssue(),'');
  assert.deepEqual(issues(s),['none','gpu','blocked','quiet','ready']);
  // Once frames arrive nothing is searched, so a show never pays for it.
  const before=s.calls.filter(c=>c==='find').length;await go(21500,40000);
  assert.equal(s.calls.filter(c=>c==='find').length,before);
  const fixed=sidecar({applied:{mode:'adapter',native:RTX},sender:{found:true,share:5,adapter:{luid:UHD,current:false}}});
  await fixed.start();fixed.paint();fixed.enable();for(let t=0;t<=2500;t+=500)fixed.at(t);
  assert.equal(fixed.controls().inputIssue(),'gpu-fixed');
});

test('A few busy moments never end the output; only a broken sender is reported',async()=>{
  const s=sidecar();await s.start();s.controls().startOutput();
  s.status.errors=9;for(let i=0;i<20;i++)s.paint();
  assert.ok(!s.log.some(([e])=>e==='pgm-error'));
  s.status.stopped=1;s.paint();assert.ok(s.log.some(([e])=>e==='pgm-error'));
  const h=read('live-stage/integrations/spout/pgm-output.h');
  assert.match(h,/streak=0;/);assert.match(h,/quit\|\|stopped\|\|/);assert.doesNotMatch(h,/errors>3/);
  assert.match(read('live-stage/integrations/host/control-main.cjs'),/framesSent&&!status\.stopped/);
});

test('Every hint is translated, and reports carry the reason without naming hardware',()=>{
  const ui=read('live-stage/live-settings.js'),block=ui.slice(ui.indexOf('const inputIssues={'),ui.indexOf('let state={}'));
  const hints=[...block.matchAll(/^\s+'?([\w-]+)'?:'(.+)',?$/gm)];
  assert.deepEqual(hints.map(h=>h[1]).sort(),['blocked','followed','gpu','gpu-fixed','none','quiet']);
  const lang=read('live-stage/lang-live.js'),stopped=read('live-stage/integrations/host/control-main.cjs').match(/outputIssue='(舞台畫面[^']+)'/)[1];
  for(const text of [...hints.map(h=>h[2]),stopped]){
    const line=lang.split('\n').find(l=>l.startsWith('  '+JSON.stringify(text)+': '));
    assert.ok(line,text);assert.equal(JSON.parse(line.slice(line.indexOf(': ')+2).replace(/,\s*$/,'')).length,4);
  }
  for(const [source] of hints.map(h=>[h[1]]))assert.deepEqual(journal.clean('input-source',{source}),{event:'input-source',source});
  assert.deepEqual(journal.clean('gpu-adapter',{matched:true,followed:false,name:'RTX',vendorId:4318,luid:'0:1'}),{event:'gpu-adapter',matched:true,followed:false});
  assert.deepEqual(journal.clean('io-stats',{openFails:4,formatFails:0,lockFails:1}),{event:'io-stats',openFails:4,formatFails:0,lockFails:1});
});
