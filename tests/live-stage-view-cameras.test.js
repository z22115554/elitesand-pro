'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),EventEmitter=require('node:events');
const root=path.join(__dirname,'..','live-stage');
const {measureView,fitView,nextLevel,pickView,holdView,fixedLens,cameraSample,matchesFrame,selectTake}=require('../live-stage/view-cameras.js');
const viewCamera=require('../live-stage/integrations/host/view-camera.cjs');
const fitBack=(seen,front,aspect)=>fitView(seen,front,aspect,true);
const vts='VTubeStudioSpout',warudo='Warudo',rear='直播設定';

// A 96 x 96 alpha sample with a plain body and, if asked, one raised arm.
function grid({x=48,top=10,floor=90,arm=0,solid=false}={}){
  const g=new Uint8Array(96*96*4);
  for(let j=0;j<96;j++)for(let i=0;i<96;i++){
    const body=j>=top&&j<floor&&Math.abs(i+.5-x)<6;
    const hand=arm&&j>=top-6&&j<top+20&&Math.abs(i+.5-x-arm)<2;
    g[4*(j*96+i)+3]=solid||body||hand?255:0;
  }
  return g;
}

test('The back picture lands on the same spot of the stage as the front one',()=>{
  const seen=measureView(grid());
  assert.deepEqual([seen.topV,seen.footV,seen.headU,seen.opaque],[10/96,90/96,.5,false]);
  assert.equal(measureView(new Uint8Array(96*96*4)),null);
  assert.equal(measureView(grid({solid:true})).opaque,true);
  const aspect=16/9;
  // 0.4 m to stage right is left of centre for a camera behind.
  const height=fitBack(seen,null,aspect).height,step=.4/(height*aspect);
  const moved=measureView(grid({x:48-96*step}));
  const fit=fitBack(moved,{tall:2.01,headX:.4},aspect);
  assert.ok(Math.abs(fit.centreU-.5)<.01,'two level cameras need no correction');
  // The camera behind may stand a little off the axis.
  const off=measureView(grid({x:48-96*step+9}));
  assert.ok(Math.abs(fitBack(off,{tall:2.01,headX:.4},aspect).centreU-(.5+9/96))<.01);
});

test('A raised arm changes neither the size nor the floor line of the back picture',()=>{
  const plain=fitBack(measureView(grid()),{tall:2.01,headX:0},16/9);
  const lifted=measureView(grid({arm:8})),front=2.01*(90-4)/(90-10);
  const raised=fitBack(lifted,{tall:front,headX:0},16/9);
  assert.ok(Math.abs(raised.height-plain.height)<.02);
  assert.equal(lifted.footV,90/96);
  // A broken front measurement can never blow the performer up.
  assert.ok(fitBack(measureView(grid()),{tall:40,headX:0},16/9).height<4.2);
});

test('A fixed camera constrains the lens, never a step, head turn, or the framing controls',()=>{
  const pose={yaw:.54,elev:.3,d:6,h:2,roll:-.07,x:.4,target:[-.6,.83,1.1]};
  for(const [view,heading] of [[null,0],['left',-25],['right',25]]){
    const a=fixedLens(pose,view);
    assert.equal(a.yaw,heading*Math.PI/180);
    assert.equal(a.elev,0);
    for(const k of ['roll','target','d','h','x'])assert.equal(a[k],pose[k]);
  }
  assert.equal(fixedLens({...pose,house:true},null).emptyStage,true);
  assert.equal(fixedLens({...pose,house:true},'back').house,true);
  assert.equal(fixedLens({...pose,emptyStage:true},'left').yaw,.54);
  const feet=measureView(grid({x:64,arm:8}));
  assert.notEqual(feet.footU,feet.headU);
  assert.ok(Math.abs(feet.footU-2/3)<1e-6);
});

test('A fixed view never borrows a front, late, restarted or resized frame during the same take',()=>{
  const late=selectTake({},'left',false,4);
  assert.equal(selectTake(late,'left',true,4).view,null);
  const live=selectTake({},'left',true,4);
  assert.equal(live.view,'left');
  assert.equal(selectTake(live,'left',false,4).lost,true);
  assert.equal(selectTake(live,'left',true,4).lost,true);
  const changed=selectTake({},'right',true,4);
  assert.equal(selectTake(changed,'right',true,5).lost,true);
  assert.equal(selectTake({},'right',true,5).view,'right');
});

test('A paired frame must match the actual pass time, direction and pitch even across the rear seam',()=>{
  const a={yaw:Math.PI/6,elev:Math.PI/12,target:[.2,1,-.4],d:5,h:2,x:.4,roll:.1};
  const front=cameraSample(a,34.4),back=cameraSample({...a,house:true},34.4);
  assert.ok(Math.abs(front.yaw-30)<1e-8&&Math.abs(back.yaw+150)<1e-8);
  assert.ok(Math.abs(back.elevation-15)<1e-8);
  assert.ok(Math.abs(front.position[0]+back.position[0]-.4)<1e-8);
  assert.ok(Math.abs(front.position[2]+back.position[2]+.8)<1e-8);
  assert.equal(front.position[1],back.position[1]);
  const frame={time:34.4,yaw:210,elevation:15,footV:.91,planeHeight:2.5,position:[.7,.3,-1]};
  assert.ok(matchesFrame(back,frame));
  assert.ok(!matchesFrame(front,frame));
  for(const bad of [{yaw:-155},{elevation:-15},{time:34.4+1/60},{position:[.1,NaN,0]},
    {position:[.1,.3]},{footV:1.01},{planeHeight:Infinity},{footU:NaN},{time:NaN}]){
    assert.equal(matchesFrame(back,{...frame,...bad}),false)
  }
  assert.equal(matchesFrame(back,null),false)
});

test('Program locks survive a dissolve but not a cut, preview, resize or bad calibration',()=>{
  const handlers={},c={performance:{now:()=>clock},setInterval:()=>0,Event,localStorage:{getItem(){},setItem(){}},
    document:{getElementById:()=>null},location:{origin:'http://localhost'},
    addEventListener:(event,fn)=>{handlers[event]=fn},dispatchEvent(){},
    illuminateSinger(){},StageGpu:{receiveView:()=>7,paceView(){}},
    VideoFrame:class{displayWidth=1600;displayHeight=900;close(){this.closed=true}},
    PerformerSource:{externalSpout:true,getSpoutInput:()=>({name:warudo}),
      getState:()=>({ready:false,sender:c.PerformerSource.externalSpout?warudo:vts}),getBounds:()=>({footU:.64})}};
  let clock=10;
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(root,'engine/three.js'),'utf8'),c);
  const T=c.THREE,cast=new T.Group();
  c.player=new T.Mesh(new T.PlaneGeometry(4,2),new T.MeshBasicMaterial({map:new T.Texture({width:4,height:2})}));
  vm.runInNewContext(fs.readFileSync(path.join(root,'view-cameras.js'),'utf8'),c);
  const v=c.ViewCameras,a={view:'right',take:{},yaw:.22,elev:.09,d:34,y:1,h:2,x:0,roll:0};
  v.setSender('right','Warudo Side');
  function send(seq,sample){
    const frame=new c.VideoFrame();
    handlers.message({source:vm.runInNewContext('window',c),origin:c.location.origin,data:{
      type:'elitesand-view-frame',view:'right',frame,grid:grid(sample),seq,streamId:7}});
    return frame
  }
  function live(p=a,cap){v.programPass(true,true);return v.select(p,false,cap)}
  v.programPass(false);
  assert.equal(v.select(a).pose.view,null);
  send(1);
  const side=live();
  assert.equal(side.pose.view,'right');
  assert.ok(Math.abs(v.project(side,cast,side.pose).userData.floorX-.56)<1e-8);
  send(2,{arm:9});
  assert.equal(live().pose.view,'right');
  assert.equal(send(3,{top:0,floor:96}).closed,true);
  assert.equal(v.getState('right').ready,false);
  assert.equal(live().pose.emptyStage,true);
  send(4);
  v.programPass(false);
  assert.equal(v.select(a).pose.view,'right');
  assert.equal(live().pose.emptyStage,true);
  live({...a,view:null});
  v.programPass(false);
  v.select(a);
  assert.equal(live().pose.view,'right');
  clock+=650;
  assert.equal(live().pose.emptyStage,true);
  send(5);
  live({...a,view:null});
  const limited=live(a,p=>({...p,yaw:Math.min(.2,p.yaw)}));
  assert.equal(limited.pose.view,null);
  live({...a,view:null});
  const short=live(a,p=>p.d>24?{...p,elev:.1}:p);
  assert.ok(short.pose.d<=24&&short.pose.d>23.9);
  assert.equal(short.pose.elev,0);
  assert.equal(short.pose.view,'right');
  const frame={footU:.2,footV:.86,planeHeight:2.5,texture:null,position:[-.6,.3,1.1]};
  v.setSynchronizedSource(sample=>({...sample,...frame}));
  assert.equal(v.pair(a,2),null);
  assert.equal(v.project({paired:true,frame},cast,a),null);
  frame.texture=c.player.material.map;
  for(const yaw of [-179,-25,0,25,179])for(const house of [true,false]){
    const p={...a,yaw:yaw*Math.PI/180,house};
    frame.position[0]+=.17;
    const mesh=v.project({paired:true,frame:v.pair(p,2)},cast,p);
    const foot=mesh.localToWorld(new T.Vector3(frame.footU-.5,.5-frame.footV,0));
    assert.ok(foot.distanceTo(new T.Vector3(...frame.position))<1e-8);
    assert.equal(mesh.userData.floorX,frame.position[0]);
    assert.ok(mesh.scale.x>0);
  }
  c.PerformerSource.externalSpout=false;
  assert.equal(live(),null);
});

function receiver(){
  let now=0,job=null,delay=null;
  const calls={frame:0,sent:[],released:[],selected:[],resets:0,matched:0},reports=[],queue=[],transfers=new Set(),waits=[];
  const state={paused:false,failing:false,hold:false,adapter:true};
  const rx={
    selectSender(...args){calls.selected.push(args);return true},
    resetInput(){calls.resets++},matchAdapter(){calls.matched++;return state.adapter?{}:null},
    frame(){calls.frame++;if(state.failing)throw Error('lost');return queue.shift()},
    release:seq=>calls.released.push(seq)
  };
  const sharedTexture={
    importSharedTexture:({allReferencesReleased})=>({release:allReferencesReleased}),
    sendSharedTexture(to,meta){
      calls.sent.push(meta);
      if(state.hold)return new Promise(()=>{});
      return state.reject?Promise.reject(Error('gone')):Promise.resolve()
    }
  };
  const cam=viewCamera({view:'back',sharedTexture,transfers,load:()=>rx,target:()=>'desk',paused:()=>state.paused,report:(e,d)=>reports.push([e,d]),
    clock:{now:()=>now},later(fn,ms){job=fn;delay=ms;waits.push(ms);return 1},cancel(){job=null}});
  return {cam,calls,reports,queue,transfers,state,waits,
    get delay(){return delay},get idle(){return !job},
    async step(){const fn=job;job=null;now+=delay;fn?.();await new Promise(setImmediate)},
    async run(ms){const end=now+ms;while(job&&now<end)await this.step()}};
}
const item=seq=>({seq,width:1920,height:1080,ntHandle:Buffer.alloc(8),grid:null});

test('A side picture lands on the same spot without being turned over',()=>{
  const aspect=16/9,seen=measureView(grid()),height=fitView(seen,null,aspect,false).height,step=.4/(height*aspect);
  // 0.4 m to the right is right of centre for a camera at the front, too.
  const moved=fitView(measureView(grid({x:48+96*step})),{tall:2.01,headX:.4},aspect,false);
  assert.ok(Math.abs(moved.centreU-.5)<.01);
  // Off the axis by 9 samples: the flat moves back by as much.
  const off=fitView(measureView(grid({x:48+96*step+9})),{tall:2.01,headX:.4},aspect,false);
  assert.ok(Math.abs(off.centreU-(.5-9/96))<.01);
  // Where the head ends up on stage, from the flat's place and the head inside it.
  const head=(measureView(grid({x:48+96*step+9})).headU-.5+off.centreU-.5)*off.height*aspect;
  assert.ok(Math.abs(head-.4)<.02);
});

const rail=(...yaws)=>({keys:yaws.map((yaw,i)=>({at:i,v:[2,1,yaw,3,5,0,0]}))});
test('Each shot keeps one camera, chosen by the whole path of its lens',()=>{
  assert.equal(pickView({house:true,keys:[]}),'back');
  assert.equal(pickView({house:true,emptyStage:true,keys:[]}),null);
  // The three panels of a split: opposite sides around the front.
  assert.deepEqual([[-27,-18],[-4,4],[20,31]].map(p=>pickView(rail(...p))),['left',null,'right']);
  assert.deepEqual([[27,18],[-31,-20]].map(p=>pickView(rail(...p))),['right','left']);
  // Crossing or skirting the centre stays with the front picture.
  assert.deepEqual([[-30,30],[2,34],[8,12],[0,0]].map(p=>pickView(rail(...p))),[null,null,null,null]);
  assert.equal(pickView({...rail(20,30),extent:rail(-20,30).keys}),null,'the full path counts');
  // Framed on the points of the front picture.
  assert.equal(pickView({...rail(20,30),eyes:true}),null);
  assert.equal(pickView({...rail(20,30),choice:'facesTight'}),null);
  assert.equal(pickView(null),null);
});

test('A side picture never swaps in the middle of a shot',()=>{
  const cut=()=>({on:false,at:-1e9});
  let take=cut();
  assert.equal(holdView(take,true,1000,false),true,'there at the cut');
  assert.equal(holdView(take,true,1016,false),true);
  assert.equal(holdView(take,false,1033,false),false,'lost: back to the front');
  assert.equal(holdView(take,true,1050,false),false,'returning during the shot changes nothing');
  assert.equal(holdView(take,true,1066,true),true,'unless the song stands still');
  take=cut();
  assert.equal(holdView(take,false,2000,false),false);
  assert.equal(holdView(take,true,2016,false),false,'late');
  assert.equal(holdView(take,true,2400,false),true,'the same shot opened again');
});

test('A late picture lights up out of the outline and a stalled one darkens back into it',()=>{
  assert.equal(nextLevel(0,40,0,true),1,'a cut into the shot shows it at once');
  assert.equal(nextLevel(1,900,0,true),0);
  let v=0,frames=0;
  while(v<1){const next=nextLevel(v,30,1/60,false);assert.ok(next>v&&next-v<.05);v=next;frames++}
  assert.ok(frames>=25&&frames<=35,'about half a second');
  // The picture is dropped after a second and a half. By then it must be dark.
  let age=0;for(;age<1500;age+=1000/60)v=nextLevel(v,age,1/60,false);
  assert.equal(v,0);
  assert.ok(nextLevel(0,30,60,false)<=.5,'a long hitch does not skip the fade');
});

test('The second receiver idles at a few frames per second and runs at full rate only for its own shot',async()=>{
  const r=receiver();
  assert.equal(r.cam.start(7,rear,'premultiplied'),true);
  r.queue.push(item(1));
  await r.run(400);
  assert.equal(r.calls.frame,0,'reads nothing before the adapter is known');
  r.cam.match('paint');r.queue.length=0;
  assert.deepEqual(r.calls.selected,[[rear,'premultiplied']]);
  let seq=1;
  const feed=ms=>{r.calls.frame=0;r.calls.sent.length=0;for(let i=0;i<400;i++)r.queue.push(item(++seq));return r.run(ms)};
  await feed(2000);
  assert.ok(r.calls.sent.length>=7&&r.calls.sent.length<=9,'idle '+r.calls.sent.length);
  assert.ok(r.calls.sent.every(m=>m.view==='back'&&m.streamId===7));
  r.cam.pace(true);
  await feed(1000);
  assert.ok(r.calls.sent.length>=110&&r.calls.sent.length<=125,'live '+r.calls.sent.length);
  r.cam.pace(false);
  await feed(1000);
  assert.ok(r.calls.sent.length<=6);
  assert.equal(r.transfers.size,0);
  assert.equal(r.calls.released.length,seq-1-r.queue.length,'every slot goes back');
  // Nothing to receive must not turn into a busy loop.
  r.queue.length=0;r.calls.frame=0;
  await r.run(1000);
  assert.ok(r.calls.frame<=80,'probes '+r.calls.frame);
  r.cam.pace(true);r.calls.frame=0;
  await r.run(1000);
  assert.ok(r.calls.frame<=150,'looks '+r.calls.frame);
});

test('The second receiver waits for scene changes, stays bounded and gives up quietly',async()=>{
  const r=receiver();
  r.cam.start(1,rear,'auto');r.cam.match('paint');r.cam.pace(true);
  r.state.paused=true;r.calls.frame=0;
  await r.run(200);
  assert.equal(r.calls.frame,0,'no transfer while a venue compiles');
  r.state.paused=false;
  // Writing: the same frame is asked for again right away.
  r.queue.push(false,item(1));
  await r.step();
  assert.equal(r.delay,1);
  await r.step();
  assert.equal(r.calls.sent.length,1);
  // A blocked desk never collects more than two textures.
  r.state.hold=true;
  for(let i=2;i<12;i++)r.queue.push(item(i));
  await r.run(200);
  assert.equal(r.calls.sent.length,3);
  r.cam.stop();
  assert.ok(r.idle&&!r.cam.active);
  r.state.hold=false;r.state.failing=true;r.reports.length=0;
  r.cam.start(2,rear,'auto');r.cam.pace(true);
  await r.run(2000);
  assert.ok(r.idle,'no endless retries');
  assert.equal(r.reports.length,6);
  assert.ok(r.reports.every(([event,data])=>event==='receiver-error'&&data.target==='back'));
  assert.ok(!JSON.stringify(r.reports).includes(rear),'sender names stay out of the log');
});

test('The second receiver follows the adapter that draws the desk',async()=>{
  const r=receiver();
  r.cam.match('early');
  assert.equal(r.calls.matched,0,'nothing is loaded before a source is chosen');
  r.state.adapter=false;
  r.cam.start(1,rear,'auto');
  for(let i=0;i<60;i++)r.cam.match('paint');
  assert.equal(r.calls.matched,1,'paints arrive far faster than adapters can be tried');
  await r.run(9000);
  for(let i=0;i<5;i++){r.cam.match('paint');await r.run(2500)}
  assert.equal(r.calls.matched,3,'three tries');
  // A driver reset may bring the desk back on another adapter.
  r.state.adapter=true;r.cam.unmatch();
  r.cam.match('paint');r.cam.match('paint');await r.run(2500);r.cam.match('paint');
  assert.equal(r.calls.matched,4);
  // An idle output never paints. The picture still arrives after a short wait.
  const idle=receiver();
  idle.cam.start(1,rear,'auto');idle.queue.push(item(1),item(2));
  await idle.run(2900);assert.equal(idle.calls.sent.length,0);
  await idle.run(400);assert.ok(idle.calls.sent.length>0);
});

test('The desk bridge keeps all pictures apart and closes the off ones',async()=>{
  const sent=[],posts=[];let receive;
  const ipcRenderer=Object.assign(new EventEmitter(),{send:(...a)=>sent.push(a),invoke:async()=>{}});
  const window={addEventListener(){},postMessage:m=>posts.push(m)};
  vm.runInNewContext(fs.readFileSync(path.join(root,'integrations/host/gpu-preload.cjs'),'utf8'),{window,document:window,
    location:new URL('http://127.0.0.1:17420/index.html?host=1'),performance,navigator:{},
    require:()=>({ipcRenderer,contextBridge:{exposeInMainWorld:(k,v)=>window[k]=v},sharedTexture:{setSharedTextureReceiver:fn=>receive=fn}})});
  const api=window.StageGpu;
  const deliver=async meta=>{let frames=0,freed=0;await receive({importedSharedTexture:{getVideoFrame:()=>(frames++,'f'),release:()=>freed++}},meta);assert.equal(freed,1);return frames};
  const front=api.receive(true,warudo,'auto'),back=api.receiveView('back',rear,'premultiplied'),left=api.receiveView('left','Warudo Camera 3');
  assert.deepEqual(sent.slice(-2),[['stage-view-enable','back',back,rear,'premultiplied'],['stage-view-enable','left',left,'Warudo Camera 3','auto']]);
  assert.equal(new Set([front,back,left]).size,3);
  await deliver({seq:1,streamId:front});
  await deliver({seq:9,streamId:back,view:'back'});
  await deliver({seq:5,streamId:left,view:'left'});
  assert.deepEqual(posts.map(m=>[m.type,m.view,m.seq]),[['elitesand-gpu-frame',undefined,1],['elitesand-view-frame','back',9],['elitesand-view-frame','left',5]]);
  assert.equal(await deliver({seq:2,streamId:front,view:'back'}),0);
  assert.equal(await deliver({seq:2,streamId:back,view:'left'}),0);
  assert.equal(await deliver({seq:2,streamId:back,view:'programme'}),0);
  assert.equal(await deliver({seq:2,view:'right'}),0,'nobody asked for that side');
  assert.equal(await deliver({seq:3,streamId:back}),0);
  api.receiveView('back');
  assert.deepEqual(sent.at(-1).slice(0,3),['stage-view-enable','back',null]);
  assert.equal(await deliver({seq:10,streamId:back,view:'back'}),0);
  assert.equal(await deliver({seq:11,streamId:left,view:'left'}),1,'the other angle keeps coming');
  assert.equal(await deliver({seq:4,streamId:front}),1,'the performer keeps coming');
  api.paceView('left',1);assert.deepEqual(sent.at(-1),['stage-view-pace','left',false]);
  const count=sent.length;api.paceView('top',true);assert.equal(api.receiveView('top','x'),null);
  assert.equal(sent.length,count);
});

test('The settings offer other angles for 3D apps only, without touching the performer',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:45000
},async()=>{
  const browser=await require('playwright').chromium.launch({
    executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,args:['--disable-gpu','--disable-dev-shm-usage']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    page.setDefaultTimeout(5000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,
      tag=>/src="(?:stage-locale|lang-[\w-]+|performer|view-cameras|live-settings)\.js"/.test(tag)?tag:'');
    await page.route('**/*',route=>{
      const file=new URL(route.request().url()).pathname;
      if(file==='/index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if(/^\/[\w-]+\.(css|js)$/.test(file))return route.fulfill({path:path.join(root,file)});
      if(file==='/public/css/font-picker.css')return route.fulfill({path:path.join(root,'..',file)});
      return route.abort();
    });
    await page.addInitScript(({vts,warudo,rear})=>{
      const state={native:true,busy:false,consent:{vts:false},vts:{},stability:{},obs:{scenes:[]}};
      window.ready=true;window.StageHost={active:true};window.front=[];window.back=[];let id=0;
      window.StageGpu={listSenders:async()=>[vts,warudo,'VSeeFace',rear],receive(on,...a){if(on)window.front.push(a);return ++id},
        receiveView(...a){window.back.push(a);return ++id},paceView(){}};
      window.StageControls={getState:()=>state,subscribe(fn){fn(state);return ()=>{}}};
    },{vts,warudo,rear});
    await page.goto('http://127.0.0.1:17420/index.html?host=1&gpu=1');
    const at=id=>page.locator('#'+id);
    await page.locator('#livePanel[open] #spoutSender:enabled').waitFor();
    assert.ok(await at('spoutViews').isHidden(),'VTube Studio has one side');
    await at('spoutSender').selectOption(warudo);
    assert.ok(await at('spoutViews').isHidden(),'a draft changes nothing');
    await at('trialLink').click();
    assert.ok(await at('spoutViews').isVisible());
    assert.equal(await at('spoutFixed').isChecked(),true);
    await at('spoutFixed').uncheck();
    assert.equal(await page.evaluate(()=>window.ViewCameras.fixedFor('Warudo')),false);
    await at('spoutFixed').check();
    assert.equal(await page.evaluate(()=>window.ViewCameras.fixedFor('VSeeFace')),false);
    assert.equal(await page.evaluate(()=>window.ViewCameras.fixedFor('Warudo')),true);
    for(const id of ['spoutLeft','spoutRight','spoutBack'])assert.deepEqual(await at(id).locator('option').evaluateAll(o=>o.map(x=>x.value)),['','VSeeFace',rear]);
    assert.deepEqual(await page.evaluate(()=>window.back),[]);
    await at('spoutBack').selectOption(rear);
    assert.deepEqual(await page.evaluate(()=>window.back),[['back',rear,'premultiplied']]);
    assert.deepEqual(await page.locator('#spoutViews select').evaluateAll(l=>l.map(e=>e.getAttribute('aria-invalid'))),['false','false','true'],'marks the one it waits for');
    const seen=new Set();
    for(const language of ['en','ja','ko','zh-CN','es','zh-TW']){
      await page.evaluate(lang=>window.StageLocale.set(lang),language);
      const row=await page.locator('#spoutViews label,#spoutBack option:first-child,#spoutViewsHint').allTextContents();
      seen.add(row.join('/'));
      assert.equal(await at('spoutBack').locator('option').last().textContent(),rear);
      assert.ok(await at('livePanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1),language);
      assert.equal(await at('spoutViews').getAttribute('aria-label'),await page.evaluate(()=>window.StageLocale.t?.('其他角度')??document.getElementById('spoutViews').getAttribute('aria-label')));
      if(process.env.ELITESAND_STAGE_SPOUT_SHOTS)await page.screenshot({path:path.join(process.env.ELITESAND_STAGE_SPOUT_SHOTS,'angles-'+language+'.png')});
    }
    assert.equal(seen.size,6);
    const connected=await page.evaluate(()=>window.front.length);
    await at('spoutBack').selectOption('');
    assert.deepEqual((await page.evaluate(()=>window.back)).at(-1),['back']);
    assert.equal(await page.evaluate(()=>window.ViewCameras.getState('back').status),'off');
    assert.equal(await page.evaluate(()=>window.front.length),connected,'the performer never reconnects');
    assert.equal(await page.evaluate(()=>localStorage.getItem('live-stage.back-sender')),null);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});
