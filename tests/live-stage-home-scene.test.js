'use strict';
// The promise to a streamer: going back to their own OBS scene, or returning to
// Stage, never shows the avatar being resized or moved. Run the real host, OBS
// desk, stability and recovery code against a model of what viewers can see.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),os=require('node:os');
const {EventEmitter}=require('node:events');
const root=path.join(__dirname,'../live-stage/integrations');
const HOME='1920x1080',STAGE='1280x2560',homePose={positionX:.3,positionY:-.4,size:-20,rotation:0},stagePose={positionX:0,positionY:0,size:-60,rotation:0};
const same=(a,b)=>a.positionX===b.positionX&&a.positionY===b.positionY&&a.size===b.size;
const RATE=12;

async function rig({consent=true,chat=true,transition=300,fail={},untouched=false,poseOnly=false,safe=true,framing,curtain=false,obsKind='fade_transition',composite=4}={}){
  const t0=Date.now(),now=()=>1e6+(Date.now()-t0)*RATE,timers=new Set();
  const later=(fn,ms=0,...a)=>{const t=setTimeout(()=>{timers.delete(t);fn(...a)},ms/RATE);timers.add(t);return t};
  const every=(fn,ms)=>{const t=setInterval(fn,ms/RATE);timers.add(t);return t};
  const stop=t=>{clearTimeout(t);clearInterval(t);timers.delete(t)};
  class Clock extends Date{static now(){return now()}}
  const pause=ms=>new Promise(r=>later(r,ms));

  // What is on air.
  const air={scene:'stage',from:null,until:0,performer:'on',mode:'off',cuts:[],veil:'open',kinds:[]};
  const seen=name=>air.scene===name||air.from===name&&now()<air.until;
  const vts={size:HOME,pose:{...homePose},injected:0,model:'A',manual:false},broken=[],writes=[];
  // Captured pictures trail VTS, so viewers and the size detector both see the past.
  const LAG=300,window=poseOnly?HOME:STAGE,past=[{at:-1e9,size:HOME,pose:{...homePose}}];
  const record=()=>past.push({at:now(),size:vts.size,pose:{...vts.pose}});
  const shown=()=>past.findLast(p=>p.at<=now()-LAG);
  const viewers=kind=>{
    writes.push(kind);
    if(seen('home')||seen('bridge')&&air.veil!=='closed')broken.push(kind+' while the own scene was visible');
    if(seen('stage')&&air.performer!=='hidden')broken.push(kind+' while the performer was visible on Stage');
  };
  const overrides={},program={kind:obsKind},under=()=>items.bridge?.[0]?.sourceName==='home'&&items.bridge[1]?.sourceName==='capture'&&items.bridge.length===2&&input.compositemode===4?'home':'wrong scene';
  const items={},input={spoutsenders:'Elitesand Live Stage PGM',compositemode:composite};
  const arrived=()=>{
      if(vts.size!==HOME||!same(vts.pose,homePose))broken.push('home scene got the Stage framing');
      const p=shown();if(p.size!==HOME||!same(p.pose,homePose))broken.push('home scene still showed old frames');
  };
  const cut=(to,byHost=false)=>{
    if(byHost&&!curtain&&air.mode!=='cover')broken.push('OBS switched while the stage picture was open');
    // With the curtain, no scene change may be visible at all: both pictures are the same.
    const look=s=>s==='home'?'home':s==='bridge'?air.veil==='clear'?under():air.veil:air.veil==='clear'?'nothing':air.veil;
    if(byHost&&curtain&&(look(air.scene)!==look(to)||!['home','closed'].includes(look(to))))broken.push('visible change: '+look(air.scene)+' to '+look(to));
    if(byHost)air.kinds.push(overrides[to]?'override':program.kind);
    air.from=air.scene;air.scene=to;air.until=now()+transition;air.cuts.push(to);
    if(to==='home'){
      if(vts.size!==HOME||!same(vts.pose,homePose))broken.push('home scene got the Stage framing');
      if(vts.injected>now())broken.push('home scene got a held camera distance');
      const p=shown();if(p.size!==HOME||!same(p.pose,homePose))broken.push('home scene still showed old frames');
    }
    if(fail.lateEvents){obs.changed('SceneTransitionEnded');obs.changed('CurrentProgramSceneChanged');return later(()=>obs.changed('SceneTransitionStarted'),30)}
    obs.changed('SceneTransitionStarted');obs.changed('CurrentProgramSceneChanged');
    later(()=>obs.changed('SceneTransitionEnded'),transition);
  };

  const load=(file,deps)=>{
    const mod={exports:{}};
    vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),{module:mod,exports:mod.exports,process:{env:{},platform:'win32',connected:false,send(){}},
      Buffer,URL,performance,console,Date:Clock,setTimeout:later,clearTimeout:stop,setInterval:every,clearInterval:stop,__dirname:path.join(root,path.dirname(file)),
      require:Object.assign(k=>{if(k in deps)return deps[k];if(k.startsWith('node:')||k==='ws')return require(k);throw Error('unexpected '+k)},{resolve:k=>k})});
    return mod.exports;
  };

  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'es-home-'));
  const api=async(type,data={})=>{
    await pause(4);
    if(fail.api?.(type,vts))throw Error('offline');
    if(type==='CurrentModelRequest')return {modelLoaded:true,modelID:vts.model,modelPosition:{...vts.pose}};
    if(type==='FaceFoundRequest')return {found:true};
    if(type==='ParameterValueRequest')return {value:.1};
    if(type==='AuthenticationRequest')return {authenticated:true};
    if(type==='MoveModelRequest'){
      if(!same(vts.pose,{...vts.pose,...data}))viewers('move');
      for(const k of ['positionX','positionY','size'])vts.pose[k]=data[k];
      record();
      return {};
    }
    if(type==='InjectParameterDataRequest'){
      if(seen('home'))broken.push('camera distance held on the own scene');
      vts.injected=now()+1000;return {};
    }
    throw Error(type);
  };
  const resize=size=>{if(vts.size!==size){viewers('resize');vts.size=size;record()}};
  let backup=false;
  const quality={presets:['2560','auto'],backup:path.join(dir,'none'),readAuto:()=>false,saveAuto(){},readPreset:()=>'2560',savePreset(){},
    hasBackup:()=>backup,owned:()=>backup,maxFitWidth:()=>1,identity:()=>'vts-1',restore(){resize(HOME);backup=false}};
  const roles=load('host/role-stability.cjs',{});
  const recovery=load('host/recovery.cjs',{});
  const fullBody={sampler:()=>({receive(){},sample:async()=>{await pause(200);return {ok:same(vts.pose,stagePose)&&vts.size===window}}}),
    clear:b=>b.ok,async fit({guard,status}){status('checking');await guard.capture();status('adjusting');
      await guard.withModel(async(_,move)=>{await move(stagePose,()=>{})});return true}};
  const fork=()=>{
    const child=Object.assign(new EventEmitter(),{kill(){},postMessage({choice}){
      later(()=>{
        const ok=!fail.resize?.(choice);
        if(ok){if(choice==='original')quality.restore();else{resize(STAGE);backup=true}}
        child.emit('message',{ok,message:'無法調整視窗，請確認 VTS 已開啟。'});child.emit('exit',0);
      },500);
    }});
    return child;
  };
  const {ObsDesk}=load('obs/desk.cjs',{});
  const ipc=Object.assign(new EventEmitter(),{handle(k,fn){this[k]=fn},removeHandler(){}});
  const site='http://127.0.0.1:17420',frame={url:site+'/index.html?host=1'};
  const wc=Object.assign(new EventEmitter(),{mainFrame:frame,getURL:()=>frame.url,isDestroyed:()=>false,send(channel,mode,token){
    if(channel!=='stage-away')return;
    if(fail.page)return;
    air.mode=mode;
    const answer=(ms,veil,then)=>later(()=>{air.veil=veil;then?.();ipc.emit('stage-away-ready',e,token,curtain)},ms);
    if(['reveal','clear','shut'].includes(mode)){
      if(mode==='reveal'&&seen('bridge')&&consent)arrived();
      if(mode==='clear'&&seen('stage'))broken.push('Stage turned see-through on air');
      if(mode!=='clear')air.veil='moving';
      air.performer='hidden';
      return void answer({reveal:900,clear:120,shut:800}[mode],mode==='shut'?'closed':'clear');
    }
    if(mode==='off'){
      if(air.performer!=='on'){
        air.performer='fading';
        if(seen('stage')&&!fail.api&&!fail.resize&&!untouched&&consent&&(shown().size!==window||!same(shown().pose,framing||stagePose)))broken.push('performer returned before the framing was ready');
        if(seen('home')&&air.scene!=='home')broken.push('performer returned during the transition');
      }
      air.veil='moving';answer(900,'open',()=>{air.performer='on'});
    }else{
      const wait=air.performer==='hidden'?120:820;
      if(air.performer!=='hidden')air.performer='fading';
      if(air.veil!=='closed')air.veil='moving';answer(wait,'closed',()=>{air.performer='hidden'});
    }
  }});
  const desk=Object.assign(new EventEmitter(),{webContents:wc,isDestroyed:()=>false,close(){}}),e={sender:wc,senderFrame:frame};
  const create=load('host/control-main.cjs',{electron:{utilityProcess:{fork}},'../spout/paths.cjs':{stateDir:dir},'../spout/quality.cjs':quality,
    './role-stability.cjs':{settings:()=>({enabled:true,naturalChat:true,set(){},readToken:()=>'t',saveToken(){}}),
      RoleStability:class extends roles.RoleStability{constructor(o){super({...o,now,open:()=>({ready:Promise.resolve(),ask:api,close(){}})})}}},
    './full-body.cjs':fullBody,'../obs/desk.cjs':{ObsDesk},
    './recovery.cjs':{desktop:()=>recovery.create({filename:path.join(dir,'pose'),seal:Buffer.from,unseal:String,instance:quality.identity,
      canBegin:()=>!backup,pause,withApi:fn=>fn(api),resetWindow:async()=>{if(backup)quality.restore()}})}});
  const obs=create({ipcMain:ipc,desk,site,app:{isPackaged:false},safeStorage:{},output:()=>({framesSent:9,errors:0}),outputRequested:()=>true,startOutput(){}});
  const scenes=['home','stage','brb','layout'].map(id=>({sceneUuid:id,sceneName:id==='stage'?'聲嶼 Live Stage':id}));
  let made=0;
  const connect=()=>obs.client={isOpen:()=>true,close(){},request:async(cmd,q={})=>{
    await new Promise(setImmediate);
    switch(cmd){
      case 'GetSceneList':return {scenes,currentProgramSceneUuid:air.scene};
      case 'GetInputList':return {inputs:[{inputKind:'spout_capture',inputName:'capture'}]};
      case 'GetInputSettings':return {inputSettings:{...input}};
      case 'SetInputSettings':assert.equal(q.overlay,true);assert.deepEqual(Object.keys(q.inputSettings),['compositemode']);
        if(seen('stage')||seen('bridge'))broken.push('the live source was reconnected');Object.assign(input,q.inputSettings);return {};
      case 'GetVideoSettings':return {baseWidth:1920,baseHeight:1080};
      case 'CreateScene':if(fail.create)throw Error('refused');scenes.push({sceneUuid:'bridge',sceneName:q.sceneName});items.bridge=[];return {sceneUuid:'bridge'};
      case 'CreateSceneItem':{assert.equal(q.sceneUuid,'bridge');const scene=scenes.some(s=>s.sceneName===q.sourceName),sceneItemId=++made;
        items.bridge.push({sceneItemId,sourceName:q.sourceName,sceneItemEnabled:true,...(scene?{sourceType:'OBS_SOURCE_TYPE_SCENE'}:{inputKind:'spout_capture'})});return {sceneItemId}}
      case 'SetSceneItemIndex':{const l=items.bridge,i=l.findIndex(x=>x.sceneItemId===q.sceneItemId);if(seen('bridge'))broken.push('the visible curtain was rearranged');l.splice(q.sceneItemIndex,0,...l.splice(i,1));return {}}
      case 'RemoveSceneItem':assert.equal(q.sceneUuid,'bridge');items.bridge=items.bridge.filter(x=>x.sceneItemId!==q.sceneItemId);return {};
      case 'SetSceneItemTransform':assert.equal(q.sceneUuid,'bridge');return {};
      case 'GetSceneSceneTransitionOverride':return overrides[q.sceneUuid]||{transitionName:null,transitionDuration:null};
      case 'SetSceneSceneTransitionOverride':if(q.transitionName)overrides[q.sceneUuid]={transitionName:q.transitionName,transitionDuration:q.transitionDuration};else delete overrides[q.sceneUuid];return {};
      case 'GetSceneTransitionList':return {transitions:[{transitionName:'Cut',transitionKind:'cut_transition'},{transitionName:'Mine',transitionKind:obsKind}]};
      case 'SetCurrentSceneTransition':program.kind=q.transitionName==='Cut'?'cut_transition':obsKind;return {};
      case 'GetSceneItemList':return {sceneItems:items[q.sceneUuid]?items[q.sceneUuid].map(i=>({...i})):q.sceneUuid==='stage'?[{inputKind:'spout_capture',sourceName:'capture',sceneItemEnabled:true}]:
        q.sceneUuid==='layout'?[{sourceType:'OBS_SOURCE_TYPE_SCENE',sourceName:'聲嶼 Live Stage',sceneItemEnabled:true}]:[]};
      case 'SetCurrentProgramScene':if(fail.obs?.(q.sceneUuid))throw Error('OBS 未完成');cut(q.sceneUuid,true);return {};
      case 'GetCurrentProgramScene':return {currentProgramSceneUuid:air.scene};
      case 'GetCurrentSceneTransition':return {transitionName:program.kind==='cut_transition'?'Cut':'Mine',transitionKind:program.kind,transitionDuration:fail.stinger?null:transition};
      case 'GetCurrentSceneTransitionCursor':return {transitionCursor:fail.stinger||now()>=air.until?1:.4};
    }
    throw Error(cmd);
  }};
  // The page heartbeat and the frames that keep arriving from VTS.
  let planted=0;
  if(curtain)every(()=>ipc.emit('stage-away-ready',e,-1,true),330);
  every(()=>{planted=obs.role.active?planted+1:0;const [w,h]=vts.size.split('x').map(Number);
    ipc.emit('stage-role-view',e,chat?'chat':'show',w,h,safe,vts.manual,planted>2)},330);
  every(()=>{const [width,height]=shown().size.split('x').map(Number);obs.sampleFrame({width,height,grid:1})},100);
  const call=(key,value)=>ipc['stage-controls'](e,key,value);
  const until=async(fn,label,ms=30000)=>{const end=now()+ms;while(!fn()){if(now()>end)throw Error('timeout: '+label);await pause(30)}};

  // Before the show: seen on the own scene, then set up on Stage off air.
  air.scene='home';connect();await obs.refresh(true);air.scene='stage';await obs.refresh(true);
  if(consent){
  await call('allowVtsChanges');await until(()=>obs.role.authorized,'authorized');
  if(!untouched){
    if(!poseOnly){assert.ok(!(await call('quality','2560')).error);assert.equal(vts.size,STAGE)}
    await call('fitFullBody');assert.ok(same(vts.pose,stagePose));
    if(framing){Object.assign(vts.pose,framing);record();vts.manual=true;await until(()=>obs.role.view.manual,'manual')}
  }
  if(!chat&&safe)await until(()=>obs.role.active,'stability');
  }
  broken.length=writes.length=0;
  return {now,overrides,items,input,program,scenes,air,vts,obs,call,cut,broken,writes,until,pause,fail,connect,close(){for(const t of timers){clearTimeout(t);clearInterval(t)}obs.role.stop();fs.rmSync(dir,{recursive:true})}};
}

for(const [name,options] of [['chat',{}],['show with a held distance',{chat:false}],['a long stinger that reports no progress',{transition:2600,obsKind:'obs_stinger_transition',fail:{stinger:true}}]]){
  test('No VTS change is ever visible going home and back: '+name,async()=>{
    const x=await rig(options);
    try{
      for(let round=0;round<2;round++){
        const out=await x.call('return');
        assert.ok(!out.error,out.error);assert.equal(x.air.scene,'home');assert.equal(x.vts.size,HOME);assert.ok(same(x.vts.pose,homePose));
        assert.equal(out.away,'parked');assert.equal(out.obs.canEnter,true);
        // The streamer may retouch their own framing. It is theirs, and it is what comes back.
        assert.match((await x.call('quality','2560')).error,/先切到舞台/);
        await x.pause(2500);assert.equal(x.obs.role.active,false,'the avatar is left alone at home');
        const back=await x.call('enter');
        assert.ok(!back.error,back.error);assert.equal(x.air.scene,'stage');assert.equal(x.vts.size,STAGE);assert.ok(same(x.vts.pose,stagePose));
        assert.equal(back.away,'off');assert.equal(x.air.performer,'on');
      }
      assert.deepEqual(x.broken,[]);assert.ok(x.writes.length>=8,'the test really moved VTS');
    }finally{x.close()}
  });
}

test('With only the camera distance held, the own scene waits until it is released',async()=>{
  const x=await rig({chat:false,untouched:true});
  try{
    const out=await x.call('return');
    assert.ok(!out.error,out.error);assert.equal(x.air.scene,'home');
    const back=await x.call('enter');
    assert.ok(!back.error,back.error);assert.equal(x.air.performer,'on');
    assert.deepEqual([x.broken,x.writes],[[],[]]);
  }finally{x.close()}
});

test('An avatar kept to one side is centred before the window turns portrait',async()=>{
  const x=await rig();
  try{
    // Outside the portrait window there is nobody to measure, so the real resize refuses.
    x.fail.resize=choice=>choice!=='original'&&!same(x.vts.pose,stagePose);
    for(let round=0;round<2;round++){
      assert.ok(!(await x.call('return')).error);assert.ok(same(x.vts.pose,homePose));
      const back=await x.call('enter');
      assert.ok(!back.error,back.error);assert.equal(x.vts.size,STAGE);assert.ok(same(x.vts.pose,stagePose));
    }
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

for(const chat of [true,false])test('A half-body framing does not hold the show: '+(chat?'chat':'show'),async()=>{
  const x=await rig({chat,untouched:true,safe:false});
  try{
    assert.ok(!(await x.call('return')).error);await x.pause(1500);
    const from=x.now(),back=await x.call('enter');
    assert.ok(!back.error,back.error);assert.equal(x.air.performer,'on');
    assert.ok(x.now()-from<6000,'took '+(x.now()-from)+' ms');
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('Without any VTS change the picture still closes before OBS switches, and opens again for the next visit',async()=>{
  const x=await rig({consent:false});
  try{
    assert.ok(!(await x.call('return')).error);assert.equal(x.air.scene,'home');
    await x.until(()=>x.air.performer==='on','performer ready for the next visit');
    assert.deepEqual([x.broken,x.writes],[[],[]]);
    const y=await rig({consent:false});
    try{
      y.fail.obs=()=>true;assert.ok((await y.call('return')).error);
      await y.until(()=>y.air.performer==='on','performer back after a refusal');assert.equal(y.air.scene,'stage');
    }finally{y.close()}
  }finally{x.close()}
});

test('When only the avatar was moved, the last old frames never reach the own scene',async()=>{
  const x=await rig({poseOnly:true});
  try{
    assert.ok(!(await x.call('return')).error);assert.ok(same(x.vts.pose,homePose));
    const back=await x.call('enter');
    assert.ok(!back.error,back.error);assert.ok(same(x.vts.pose,stagePose));assert.equal(x.vts.size,HOME);
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('A framing the streamer set by hand on Stage comes back exactly',async()=>{
  const framing={positionX:.12,positionY:-.2,size:-48},x=await rig({framing});
  try{
    assert.ok(!(await x.call('return')).error);assert.ok(same(x.vts.pose,homePose));
    const back=await x.call('enter');
    assert.ok(!back.error,back.error);assert.ok(same(x.vts.pose,framing),JSON.stringify(x.vts.pose));
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('Coming back from OBS itself, directly or through a nested layout, still brings the performer on last',async()=>{
  const x=await rig();
  try{
    for(const scene of ['stage','layout']){
      assert.ok(!(await x.call('return')).error);
      x.cut('brb');await x.pause(1500);
      assert.equal(x.vts.size,HOME,'another scene without Stage changes nothing');
      x.cut(scene);await x.until(()=>x.air.performer==='on'&&x.vts.size===STAGE,'performer back');
      await x.pause(400);
      const state=await x.call('state');
      assert.equal(state.away,'off');assert.equal(state.obs.canReturn,true);assert.equal(state.obs.previous,'brb');
    }
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('A failure at any step never cuts to a broken scene and never strands viewers on an empty stage',async()=>{
  const cases={
    'window restore':f=>{f.resize=c=>c==='original'},
    'OBS refuses':f=>{f.obs=()=>true},
    'pose restore':f=>{f.api=(type,v)=>type==='MoveModelRequest'&&v.size===HOME},
  };
  await Promise.all(Object.entries(cases).map(async([label,arm])=>{
    const x=await rig();
    try{
      arm(x.fail);
      const out=await x.call('return');
      assert.ok(out.error,label);assert.deepEqual(x.air.cuts,[],label+' must not switch OBS');
      assert.equal(out.away,'off',label);assert.equal(x.air.performer,'on',label);assert.deepEqual(x.broken,[],label);
      for(const k of Object.keys(x.fail))delete x.fail[k];
      const again=await x.call('return');
      assert.ok(!again.error,label+' retry: '+again.error);assert.equal(x.air.scene,'home');assert.deepEqual(x.broken,[],label);
    }finally{x.close()}
  }));
  const dead=await rig();
  try{
    dead.fail.page=true;
    assert.match((await dead.call('return')).error,/沒有回應/);
    assert.deepEqual([dead.air.cuts.length,dead.writes.length],[0,0],'no picture confirmation, no change');
  }finally{dead.close()}
  const back=await rig();
  try{
    assert.ok(!(await back.call('return')).error);
    back.fail.resize=c=>c!=='original';
    const out=await back.call('enter');
    assert.ok(out.error);assert.equal(out.away,'off');assert.equal(back.air.performer,'on','the performer still comes on');
    assert.equal(back.air.scene,'stage');
  }finally{back.close()}
});

test('Losing OBS control at home still lets the performer return, and reconnecting on Stage does it unasked',async()=>{
  const x=await rig();
  try{
    assert.ok(!(await x.call('return')).error);
    x.obs.disconnect();x.cut('stage');await x.pause(600);
    const out=await x.call('enter');
    assert.ok(!out.error,out.error);assert.equal(out.away,'off');assert.equal(x.vts.size,STAGE);assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

for(const [name,options,kinds] of [['chat',{}],['nothing changed in VTS',{consent:false}],
  ['a streamer who uses their own stinger',{obsKind:'obs_stinger_transition',transition:900},'cut_transition']]){
  test('With an animated wipe the curtain opens on the live own scene, and no scene change can be seen: '+name,async()=>{
    const x=await rig({curtain:true,...options});
    try{
      for(let round=0;round<2;round++){
        const out=await x.call('return');
        assert.ok(!out.error,out.error);assert.equal(x.air.scene,'home');
        assert.deepEqual(x.air.cuts.splice(0),['bridge','home']);
        assert.ok(!out.obs.scenes.some(s=>s.name==='聲嶼 轉場'),'its own scene is never offered as a target');
        await x.pause(1500);
        const back=await x.call('enter');
        assert.ok(!back.error,back.error);assert.equal(x.air.scene,'stage');assert.equal(back.obs.previous,'home');
        assert.deepEqual(x.air.cuts.splice(0),['bridge','stage']);
        await x.until(()=>x.air.performer==='on','performer');
      }
      assert.deepEqual(x.broken,[]);
      assert.equal(x.scenes.filter(s=>/轉場/.test(s.sceneName)).length,1,'one scene is reused');
      if(kinds)assert.deepEqual([...new Set(x.air.kinds)],[kinds],'every change, in both directions');
      assert.equal(x.program.kind,options.obsKind||'fade_transition','the streamer keeps their transition');
    }finally{x.close()}
  });
}

test('A transition whose end is reported before its start does not hold the show',async()=>{
  const x=await rig({curtain:true,consent:false,fail:{lateEvents:true}});
  try{
    for(const way of ['return','enter']){
      const from=x.now();
      assert.ok(!(await x.call(way)).error);
      assert.ok(x.now()-from<6000,way+' took '+(x.now()-from)+' ms');
    }
    assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('A scene with its own OBS transition does not show it, and keeps it',async()=>{
  const x=await rig({curtain:true,consent:false});
  try{
    const mine={transitionName:'Mine',transitionDuration:900};
    x.overrides.home=mine;x.overrides.stage={...mine};
    for(const way of ['return','enter'])assert.ok(!(await x.call(way)).error);
    assert.deepEqual([...new Set(x.air.kinds)],['fade_transition']);assert.equal(x.air.cuts.length,4);
    assert.equal(JSON.stringify(x.overrides),JSON.stringify({home:mine,stage:mine}));assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('An older Spout source is made see-through off air only, and the trip before that still closes first',async()=>{
  const x=await rig({curtain:true,composite:1});
  try{
    assert.ok(!(await x.call('return')).error);assert.deepEqual(x.air.cuts.splice(0),['home']);assert.equal(x.input.compositemode,1);
    // The plain change is a visible one, by design, but only ever from a closed stage.
    assert.deepEqual(x.broken.splice(0),['visible change: closed to home']);
    await x.pause(800);assert.ok(!(await x.call('enter')).error);
    assert.deepEqual(x.air.cuts.splice(0),['bridge','stage']);assert.equal(x.input.compositemode,4);
    assert.ok(!(await x.call('return')).error);assert.deepEqual(x.air.cuts,['bridge','home']);assert.deepEqual(x.broken,[]);
  }finally{x.close()}
});

test('When OBS refuses part of the curtain, the streamer still gets where they asked, with VTS intact',async()=>{
  const none=await rig({curtain:true});
  try{
    none.fail.create=true;
    assert.ok(!(await none.call('return')).error);assert.equal(none.air.scene,'home');assert.equal(none.vts.size,HOME);
  }finally{none.close()}
  // Their own scene is already visible through the curtain. The last change failing must not touch VTS.
  const last=await rig({curtain:true});
  try{
    last.fail.obs=id=>id==='home';
    const out=await last.call('return');
    assert.ok(out.error);assert.equal(last.air.scene,'bridge');assert.equal(last.air.veil,'clear');assert.equal(out.away,'reveal');
    assert.equal(last.vts.size,HOME);assert.deepEqual(last.broken,[]);
    // From there Stage is one wipe away, without another scene change in front of it.
    last.air.cuts.length=0;delete last.fail.obs;
    assert.ok(!(await last.call('enter')).error);assert.deepEqual(last.air.cuts,['stage']);assert.equal(last.vts.size,STAGE);assert.deepEqual(last.broken,[]);
  }finally{last.close()}
  // The same without any VTS change, then the streamer picks Stage in OBS. It must not be see-through.
  const plain=await rig({curtain:true,consent:false});
  try{
    plain.fail.obs=id=>id==='home';assert.ok((await plain.call('return')).error);assert.equal(plain.air.veil,'clear');
    plain.cut('stage');await plain.until(()=>plain.air.performer==='on'&&plain.air.veil==='open','solid stage');
  }finally{plain.close()}
  const enter=await rig({curtain:true});
  try{
    assert.ok(!(await enter.call('return')).error);
    enter.fail.obs=id=>id==='stage';
    const out=await enter.call('enter');
    assert.ok(out.error);assert.equal(enter.air.scene,'home');assert.equal(out.away,'parked');assert.equal(enter.vts.size,HOME);
    delete enter.fail.obs;assert.ok(!(await enter.call('enter')).error);assert.equal(enter.air.scene,'stage');assert.deepEqual(enter.broken,[]);
  }finally{enter.close()}
});

// Real renderer request/paint handlers. The monotonic clock advances while the
 // PGM render gate deliberately supplies no frames; no OBS instance is involved.
async function awayPaintFixture({transition='tide',frozen=false}={}){
  let now=1000,serial=0,receiveAway;
  const timers=new Map(),acks=[],painted=[];
  const snooze=(fn,ms)=>{const id=++serial;timers.set(id,{fn,at:now+ms});return id};
  function advance(ms){
    const limit=now+ms;
    for(;;){
      const due=[...timers].filter(([,t])=>t.at<=limit).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
      if(!due)break;
      timers.delete(due[0]);now=due[1].at;due[1].fn();
    }
    now=limit;
  }
  const noop=()=>{},window={ready:true,dispatchEvent:noop,addEventListener:noop};
  window.StageGpu={control:async()=>({}),onAway:fn=>receiveAway=fn,
    awayReady:(token,wipe)=>acks.push({token,wipe,at:now})};
  window.StageStinger={has:id=>['tide','drape','star','slash'].includes(id),prepare:noop,
    draw:(ctx,kind,closing,opening)=>ctx.log.push(['wipe',kind,closing,opening])};
  const picture=()=>({canvas:{width:1920,height:1080},log:[],save:noop,restore:noop,
    setTransform:noop,clearRect(){this.log.push(['clear'])},drawImage:noop,fillRect:noop});
  const bus={frozen},ctx={
    window,params:new URLSearchParams(),performance:{now:()=>now},Event:class{},invalidate:noop,
    localStorage:{getItem:()=>JSON.stringify({transition,auto:false,motion:false,light:'off'}),setItem:noop},
    rescueBust:{active:false},bus,audio:{paused:true,currentTime:0,duration:100},
    track:{world:{scene:'aurora'}},quickTweaks:{steady:true,lessFx:false},
    mix:(a,b,u)=>a+(b-a)*u,smooth:(a,b,v)=>{const u=Math.max(0,Math.min(1,(v-a)/(b-a)));return u*u*(3-2*u)},
    paper:picture,setTimeout:snooze,clearTimeout:id=>timers.delete(id),setInterval:()=>++serial,clearInterval:noop,
  };
  vm.runInNewContext(fs.readFileSync(path.join(root,'../talk-camera.js'),'utf8'),ctx);
  vm.runInNewContext(fs.readFileSync(path.join(root,'host/stage-controls.js'),'utf8'),ctx);
  await Promise.resolve();
  const talk=window.TalkCamera;
  function paint(){
    const program=picture();talk.hold(program.canvas);talk.paint(program);
    painted.push({at:now,away:talk.away,log:program.log});
    return program.log;
  }
  return {talk,bus,quickTweaks:ctx.quickTweaks,paint,painted,acks,advance,request:(mode,token)=>receiveAway(mode,token)};
}

test('away readiness requires a final renderer paint even after an unrendered quiet change expires',async()=>{
  const x=await awayPaintFixture({transition:'focus'});
  x.request('cover',1);x.advance(1800);
  assert.deepEqual(x.acks,[],'no PGM callback could have completed the transition');
  assert.equal(x.talk.animating,true,'a static scene still needs its final paint');
  x.paint();x.advance(200);
  assert.equal(x.acks.length,1);assert.equal(x.acks[0].token,1);
  assert.ok(x.acks[0].at>x.painted.at(-1).at);
  assert.equal(x.talk.animating,false);
});

test('away readiness does not mistake a partially painted wipe for the closed picture',async()=>{
  const x=await awayPaintFixture();
  x.request('shut',2);x.paint();x.advance(300);
  const partial=x.paint().at(-1);
  assert.equal(partial[0],'wipe');assert.ok(partial[2]>0&&partial[2]<1);
  x.advance(1100);
  assert.deepEqual(x.acks,[],'the last on-air renderer picture is still only partially closed');
  assert.deepEqual(x.paint().at(-1),['wipe','tide',1,0]);
  x.advance(200);assert.deepEqual(x.acks.map(a=>a.token),[2]);
  assert.ok(x.acks[0].at>x.painted.at(-1).at);
});

test('away readiness still acknowledges normal animation and a deliberately frozen output',async()=>{
  const normal=await awayPaintFixture();normal.request('empty',3);
  for(let i=0;i<60;i++){normal.paint();normal.advance(30);}
  assert.deepEqual(normal.acks.map(a=>a.token),[3]);
  assert.ok(normal.painted.some(p=>p.at<normal.acks[0].at&&p.log.some(l=>l[0]==='wipe'&&l[2]===1&&l[3]===0)));
  const frozen=await awayPaintFixture({frozen:true});
  frozen.request('cover',4);frozen.advance(130);
  assert.deepEqual(frozen.acks.map(a=>a.token),[4]);
  const unfrozen=await awayPaintFixture({frozen:true});
  unfrozen.request('cover',5);unfrozen.advance(50);unfrozen.bus.frozen=false;
  unfrozen.advance(1300);assert.deepEqual(unfrozen.acks,[]);
  unfrozen.paint();unfrozen.advance(200);assert.deepEqual(unfrozen.acks.map(a=>a.token),[5]);
});

test('away readiness keeps the renderer deadline rather than inventing a late acknowledgement',async()=>{
  const x=await awayPaintFixture();x.request('empty',6);x.advance(5100);
  assert.deepEqual(x.acks,[]);
  x.paint();x.advance(500);assert.deepEqual(x.acks,[]);
});

test('a new away command supersedes the old poll and any already scheduled acknowledgement',async()=>{
  const quick=await awayPaintFixture();
  quick.request('cover',7);quick.paint();quick.advance(150);
  quick.request('off',8);quick.advance(1100);
  assert.equal(quick.talk.away,'off');assert.deepEqual(quick.acks,[]);
  quick.paint();quick.advance(200);assert.deepEqual(quick.acks.map(a=>a.token),[8]);
  const queued=await awayPaintFixture();
  queued.request('clear',9);queued.paint();queued.advance(60); // 120 ms delayed ack was queued
  queued.request('shut',10);
  for(let i=0;i<60;i++){queued.paint();queued.advance(30);}
  assert.deepEqual(queued.acks.map(a=>a.token),[10]);
  assert.equal(queued.talk.away,'shut');
  const same=await awayPaintFixture();same.request('cover',11);same.paint();same.advance(200);
  same.request('cover',12); // identical mode is not a reason to reset the wipe
  for(let i=0;i<45;i++){same.paint();same.advance(30);}
  assert.deepEqual(same.acks.map(a=>a.token),[12]);
});

test('a manual take can cancel chat without falsely completing a pending away paint',async()=>{
  const x=await awayPaintFixture();
  x.talk.set(true);x.talk.cancel();
  assert.equal(x.talk.chatting,false);
  x.request('cover',13);
  x.talk.set(true);x.talk.cancel();
  assert.equal(x.talk.chatting,false);assert.equal(x.talk.away,'cover');
  x.advance(1500);assert.deepEqual(x.acks,[]);
  x.paint();x.advance(200);assert.deepEqual(x.acks.map(a=>a.token),[13]);
});

test('away acknowledgement tracks the actually painted wipe style without delaying unrelated edits',async()=>{
  for(const next of ['drape','focus']){
    const x=await awayPaintFixture({transition:next==='focus'?'tide':'focus'});
    x.request('cover',14);x.advance(1400);x.paint();x.advance(60);
    x.talk.configure({transition:next});
    x.advance(250);
    assert.deepEqual(x.acks,[],'a changed cover needs its own final renderer picture');
    x.paint();x.advance(200);
    assert.deepEqual(x.acks.map(a=>[a.token,a.wipe]),[[14,next!=='focus']]);
  }
  const less=await awayPaintFixture();less.request('cover',18);less.advance(1400);less.paint();less.advance(60);
  less.quickTweaks.lessFx=true;less.advance(250);assert.deepEqual(less.acks,[]);
  less.paint();less.advance(200);assert.deepEqual(less.acks.map(a=>[a.token,a.wipe]),[[18,false]]);
  const other=await awayPaintFixture();
  other.request('cover',15);other.advance(1400);other.paint();other.advance(60);
  other.talk.configure({frame:'face'});other.advance(200);
  assert.deepEqual(other.acks.map(a=>a.token),[15],'chat framing does not change the covered picture');
  const off=await awayPaintFixture();
  off.request('cover',16);off.advance(1400);off.paint();off.advance(200);
  off.request('off',17);off.advance(1400);off.paint();off.advance(60);
  off.talk.configure({transition:'drape'});off.advance(200);
  assert.deepEqual(off.acks.map(a=>a.token),[16,17],'the fully uncovered picture has no wipe style');
});

test('An OBS return cannot apply the previous performer pose to a replacement model',async()=>{
 const x=await rig({});
 try{
  assert.ok(!(await x.call('return')).error);
  x.vts.model='replacement';
  const before={...x.vts.pose};
  const back=await x.call('enter');
  assert.match(back.error,/模型已切換/);
  assert.ok(same(x.vts.pose,before));
  assert.equal(x.vts.size,HOME);
 }finally{x.close()}
});
