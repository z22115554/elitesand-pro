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

test('recording picker selects the take used for editing, replay, segment range and JSON export',async()=>{
  const nodes=new Map(),files=[],snapshots=[];
  const node=()=>({value:'',disabled:false,options:[],click(){if(!this.disabled)this.onclick?.();},
    classList:{toggle(){}},append(){},showModal(){this.open=true;},close(){this.open=false;}});
  const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const ctx={$,el:tag=>tag==='a'?{click(){files.push(this.download);}}:node(),params:{has:k=>k==='demo'},
    document:{body:{append(){}}},audio:{currentTime:0,addEventListener(){}},on:(id,fn)=>{$(id).onclick=fn;},
    fill:(n,items)=>{n.options=items;},fmt:String,print:(id,v)=>{$(id).textContent=v;},press:()=>{},signature:null,
    clamp:(n,a,b)=>Math.max(a,Math.min(n,b)),Blob:class {constructor(parts){this.data=parts.join('');}},
    URL:{createObjectURL(blob){snapshots.push(JSON.parse(blob.data));return 'blob:fixture';},revokeObjectURL(){}},
    setTimeout(){},opts:{},rigs:[],layers:{},liveLook:null,lineOverrides:new Map(),showSeed:0,
    invalidate(){},playSong(){},notice(){},roleAt(){return 'fixture';}};
  const api=vm.runInNewContext(read('live-stage/takes.js')+
    '\n;setReplay=()=>{};loadLetters=()=>{};({session,initTakes,pickPass,currentPass,takeTally})',{...ctx});
  api.initTakes();
  const pick=i=>{const n=$('passPick');n.selectedIndex=i;n.value=String(i);n.onchange?.({target:n});};
  pick(-1);
  assert.equal(api.currentPass(),undefined);
  const take=(name,start,end,marker)=>({name,start,end,marker,data:[[{name:'CAM'}]],letters:[],seed:1,
    events:[{t:start,pg:0,pv:0,rig:0,transition:'cut',level:0},{t:end,pg:0,pv:0,rig:0,transition:'cut',level:0}]});
  const newer=take('Version',21,32,'new'),older=take('Version',3,13,'old'),third=take('Third',40,50,'third');
  api.session.bank.push(newer,older);api.pickPass(0);
  const range=()=>[$('rangeFrom').value,$('rangeTo').value];
  pick(1);
  assert.equal(api.currentPass(),older);assert.deepEqual(range(),[3,13]);
  $('exportPass').click();
  assert.equal(files[0],'LivePV-Version.json');assert.equal(snapshots[0].marker,'old');
  $('editPass').click();assert.equal($('eventTime').value,3);
  $('closeEdit').click();
  await $('playPass').onclick();
  assert.equal(api.session.play.take,older);assert.equal(api.session.play.from,3);assert.equal(api.session.play.to,13);
  assert.equal($('passPick').disabled,true);
  pick(0);assert.equal(api.currentPass(),older);
  api.session.play=null;api.session.capture={events:[],start:0,end:0};api.takeTally();
  pick(0);assert.equal(api.currentPass(),older);
  api.session.capture=null;api.takeTally();
  $('rangeFrom').value=5;$('rangeTo').value=9;$('saveSegment').click();
  assert.equal(api.currentPass().macro,true);assert.equal(api.currentPass().marker,'old');
  assert.deepEqual(range(),[5,9]);
  api.session.bank.unshift(third);api.pickPass(0);
  pick(3);assert.equal(api.currentPass(),older);
  pick(2);assert.equal(api.currentPass(),newer);
  pick(0);assert.deepEqual(range(),[40,50]);$('exportPass').click();
  assert.equal(files[1],'LivePV-Third.json');assert.equal(snapshots[1].marker,'third');
  api.session.bank.splice(1);api.pickPass(0);pick(-1);pick(3);assert.equal(api.currentPass(),third);
});

function draw({x=.5,y=.5,width=.19,height=.88,logo=true,empty=false}={}) {
  const data = new Uint8Array(96*96*4);
  for (let row=0;row<96;row++) for (let col=0;col<96;col++) {
    const body = !empty && Math.abs((row+.5)/96-y)<height/2 && Math.abs((col+.5)/96-x)<width/2;
    if (body || (logo && col<14 && row>74)) data[(row*96+col)*4+3]=255;
  }
  return data;
}
test('Live Stage spaces lyric starts against retained rows, not discarded rows',()=>{
  const engine=vm.createContext({});
  for(const name of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('live-stage/engine/'+name+'.js'),engine);
  const beatmap={duration:12,bpm:120,energyRate:50,energy:Array(600).fill(140),beats:Array.from({length:24},(_,i)=>i/2)};
  const plan=lyrics=>engine.LivePV.plan({lyrics,beatmap});
  const row=(time,text)=>({time,text});
  const kept=[row(1000,'第一拍'),{time:1150,text:'保留',duration:100,words:[
    {text:'保',start:0,duration:50},{text:'留',start:50,duration:50}]},row(1300,'第三拍'),row(2500,'尾句')];
  const dirty=[kept[3],row(999,' '),kept[0],row(1000,'同刻'),row(1149,'過近'),
    kept[1],row(1299,'也過近'),kept[2],row(-1,'負數'),row(11850,'超出有效範圍')];
  const result=plan(dirty);
  assert.deepEqual(Array.from(result.source.lyrics,r=>r.ms),[1000,1150,1300,2500]);
  assert.deepEqual(Array.from(result.lines,l=>l.text),kept.map(r=>r.text));
  assert.deepEqual(Array.from(result.phrases[1].words,w=>[w.text,w.start,w.duration]),[['保',0,50],['留',50,50]]);
  assert.equal(result.source.lyrics[1].d,100);
  assert.deepEqual(result,plan(kept));
  const fast=Array.from({length:25},(_,i)=>row(1000+i*125,'拍'+i));
  assert.deepEqual(Array.from(plan(fast).lines,l=>l.text),fast.filter((_,i)=>i%2===0).map(r=>r.text));
  const plain=plan([row(1000,'一'),row(2000,'二')]), music=plan([]);
  assert.deepEqual(Array.from(plain.source.lyrics,r=>r.ms),[1000,2000]);
  assert.equal(music.musicOnly,true);assert.equal(music.source.lyrics.length,0);
});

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
test('Fixed half-body rescue keeps its PGM camera over an on-air M/E and restores the same M/E on release',()=>{
  const readPart=(file,a,b)=>{
    const src=read('live-stage/'+file), start=src.indexOf(a), end=src.indexOf(b,start);
    assert.ok(start>=0 && end>start);
    return src.slice(start,end);
  };
  const functions=readPart('director.js','const rescueBust=','const program60=')+
    readPart('layers.js','function makeAux(','let snapPreview')+
    readPart('mixer.js','function redraw(','const maskFill=');
  for(const fast of [false,true]){
    const nop=()=>{},W=1920,H=1080;
    function surface(){
      return {canvas:{ops:[]},save:nop,restore:nop,strokeRect:nop,fillText:nop,drawImage(img){this.canvas.ops.push(...img.ops)},
        fillRect(x,y,w,h){if(x===0 && y===0 && w===W && h===H)this.canvas.ops=this.fillStyle==='#000'?['black']:[]}};
    }
    const A=surface(),B=surface(),pg=surface(),stillBus=surface();
    const channels=[0,1,2,3], rigs=channels.map(i=>({x:0,camera:'cam'+i}));
    const bus={mode:'manual',pg:0,pv:1,level:0,fade:0,frozen:false};
    const layers={preview:'raw',me:{mode:'split',src:channels.slice(),level:.6},auxPG:'me',auxPV:'still',fx:[{}],next:[]};
    const talk={active:false,rig:{camera:'talk'},settings:{hideLyrics:false},cancel(){this.active=false}};
    const blit=(out,img)=>{out.canvas.ops=img.ops.slice()};
    const captions=[];
    const deps={window:{TalkCamera:talk},W,H,bus,layers,program60:fast,view:'pro',world:{scene:'studio'},dispatch:{},
      audio:{currentTime:1},atShot:()=>0,plan:[{rig:{},end:10}],opts:{keySrc:0,opacity:0,lyrics:true},player:{material:{}},
      camera:()=>({}),channels,programRig:i=>rigs[i],limitAxis:v=>v,
      poseFor:r=>r.choice==='rescueBust'?{x:0,camera:'half-body'}:r,
      FlyDesk:{state:{program:{},pending:null},adjust:p=>p,preview:p=>p,output:(_pg,_t,_p,_pos,look)=>captions.push(look.type),memoryFeed:nop},
      mixLevel:()=>0,opacityOf:()=>0,previewDue:()=>true,thumbnailVisible:()=>false,previewShot:null,
      A,B,pg,auxBus:surface(),auxFeed:surface(),stillBus,hasStill:true,cleanFeed:surface(),mixScratch:surface(),stageOutput:{accept:()=>true},
      blit,clamp:(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),smallFeeds:rigs.map(surface),thumbTime:1,
      stageShow:nop,updateWall:nop,updateScreens:nop,feedCamera:(_t,p,out)=>{out.canvas.ops=[p.camera]},
      mixCameras:out=>blit(out,A.canvas),drawPreview:nop,refreshMonitors:nop,syncExternalMonitors:nop,
      paintLayers:nop,prepareDSK:nop,planFrame:()=>({wall:'off'}),invalidate:nop,frameLook:{},notice:nop};
    const api=vm.runInNewContext(functions+'\n;({redraw,toggleRescueBust})',deps);
    const frame=()=>{api.redraw(1,1);return pg.canvas.ops.slice()};
    const duo=['cam0','cam1'];
    stillBus.canvas.ops=['still'];
    assert.deepEqual(frame(),duo);
    bus.frozen=true;assert.equal(api.toggleRescueBust(true),true);
    assert.deepEqual(frame(),duo,'rescue must not release freeze');
    bus.frozen=false;
    assert.deepEqual(frame(),['half-body']);
    assert.equal(captions.at(-1),'sub');
    assert.deepEqual(B.canvas.ops,['still'],'preview bus still receives its own source');
    assert.equal(layers.auxPG,'me');
    bus.fade=1;assert.deepEqual(frame(),['black']);
    bus.fade=0;assert.deepEqual(frame(),['half-body']);
    layers.auxPG='still';assert.deepEqual(frame(),['still'],'the explicit still bus is not M/E');
    layers.auxPG='';assert.deepEqual(frame(),['half-body']);
    layers.auxPG='me';assert.equal(api.toggleRescueBust(false),false);assert.deepEqual(frame(),duo);
    talk.active=true;assert.deepEqual(frame(),['talk']);
    api.toggleRescueBust(true);assert.equal(talk.active,false);assert.deepEqual(frame(),['half-body']);
    api.toggleRescueBust(false);assert.deepEqual(frame(),duo);
  }
});

test('A PVW canvas click does not take the next scheduled PGM shot away from the automatic director',()=>{
  const part=(path,first,last)=>{
    const s=read('live-stage/'+path), a=s.indexOf(first), b=s.indexOf(last,a);
    assert.ok(a>=0&&b>a); return s.slice(a,b);
  };
  const code=part('fly-desk.js',' const waiting=',' function adjust(')+
    part('director.js','function follow(t)','function release()')+
    part('fly-desk.js',' function pvEvents(){',' function syncTools(){');
  function setup(){
    const bus={mode:'auto',pg:0,pv:1,level:0,run:null,key:false,locked:false,transition:'mix',autoKey:0};
    const state={editKey:false,preview:null,pending:null}, layers={index:0,auxPV:'cam',preview:'full',fx:[{value:0}]};
    const song={musicOnly:true},audio={paused:false,currentTime:2},session={play:null},api={},handlers={},controls={};
    const events=[],pos={x:0,y:0,scale:100};
    const pv={getBoundingClientRect:()=>({width:640,height:360}),setPointerCapture:id=>events.push(id),addEventListener:(k,f)=>handlers[k]=f};
    const plan=[{id:0,start:0,end:10,length:0,transition:'mix'},{id:1,start:10,end:20,length:0,transition:'mix'}];
    const opts={keySrc:0,transition:'mix'},rigs=[{},{}],channels=[0,1],busRig=new Map();
    vm.runInNewContext('let track=song,dirty=false;'+code+';pvEvents();Object.assign(api,{follow,switchSong(){track={musicOnly:true}}})',{
      bus,state,layers,audio,session,api,opts,rigs,channels,busRig,plan,song,window:{},
      atShot:t=>Number(t>=10),planNext:t=>1-Number(t>=10),programRig:c=>rigs[c],
      copy:x=>JSON.parse(JSON.stringify(x)),staged:()=>pos,stagePosition:()=>pos,snapshot:()=>({h:1}),
      cancelDispatch:noop,readLayer:noop,notice:noop,invalidate:noop,smooth:()=>0,clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),
      $:id=>id==='pv'?pv:controls,on:(id,f)=>handlers[id]=f,
    });
    const down=(button=0,id=1)=>pv.onpointerdown({button,clientX:20,clientY:20,pointerId:id,preventDefault:noop});
    const move=(x,y,id=1)=>pv.onpointermove({clientX:20+x,clientY:20+y,pointerId:id});
    const up=(id=1)=>pv.onlostpointercapture({pointerId:id});
    api.follow(2);
    return {bus,state,layers,audio,session,api,handlers,controls,pos,down,move,up,events};
  }
  // Click, incidental jitter, double-click (two pointer sequences), and right click leave the next cut live.
  for(const button of [0,2]){
    const q=setup();
    for(let i=0;i<2;i++){q.down(button);q.move(1,1);q.up()}
    q.api.follow(12);
    assert.equal(q.bus.mode,'auto');assert.equal(q.bus.pg,1);assert.equal(q.state.preview,null);assert.equal(q.layers.preview,'full');
  }
  // Real drag still uses the full delta from the initial press; only its pointer may drive/release it.
  const p=setup();p.down();p.down(0,2);p.move(64,0,2);p.up(2);assert.equal(p.bus.mode,'auto');
  p.move(64,0);assert.equal(p.bus.mode,'manual');assert.equal(p.state.preview.dx,.2);assert.equal(p.events.join(','),'1');
  p.up();p.move(128,0);assert.equal(p.state.preview.dx,.2);
  const r=setup();r.down(2);r.move(64,0);assert.ok(Math.abs(r.state.preview.roll-.091)<1e-9);
  const k=setup();k.state.editKey=true;k.down();k.move(64,0);assert.equal(k.pos.x,10);assert.equal(k.state.preview,null);
  const wheel=setup();wheel.handlers.wheel({deltaY:45,preventDefault:noop});assert.ok(wheel.state.preview.zoom>1);
  const level=setup();level.handlers.zeroRoll();assert.equal(level.state.preview.level,true);
  const cut=setup();cut.down();cut.api.follow(12);cut.move(64,0);assert.equal(cut.bus.mode,'auto');assert.equal(cut.bus.pg,1);
  for(const invalidate of [q=>q.bus.pv=0,q=>q.state.pending={},q=>q.layers.auxPV='still',
    q=>q.api.switchSong(),q=>q.audio.paused=true,q=>q.session.play={},q=>q.bus.run={}]){
    const q=setup();q.down();invalidate(q);q.move(64,0);assert.equal(q.bus.mode,'auto');assert.equal(q.state.preview,null);
  }
  const cancel=setup();cancel.down();cancel.up();cancel.move(64,0);assert.equal(cancel.bus.mode,'auto');
  const manual=setup();manual.bus.mode='manual';manual.down();manual.move(64,0);assert.equal(manual.state.preview.dx,.2);
});
test('Missing camera feeds in memories do not interrupt PGM or select a replacement for screens or KEY1',()=>{
  const part=(file,start,stop)=>{
    const s=read('live-stage/'+file+'.js'),a=s.indexOf(start),b=stop?s.indexOf(stop,a+1):s.length;
    assert.ok(a>=0&&b>a,start);return s.slice(a,b);
  };
  const code=[
    part('fly-desk',' const slotsKey=',' const buffer='),
    part('fly-desk',' const waiting=',' function adjust('),part('fly-desk',' function chosen(',' function reset('),
    part('fly-desk',' function finish(',' function update('),
    part('layers','function baseLayers(','let layers=baseLayers()'),part('layers','function opacityOf(','function resetManualLayers('),
    part('director','function takeover(','function release('),part('director','function swapBuses(','function keyMacro('),
    part('bank','function reindexCameras(','function freshCamera('),part('bank','function commitCameras(','function saveCamera('),part('bank','function removeCamera('),
    part('mixer','function feedCamera(','const wipeSkew='),
    'const CW=512,CH=720,rig={c:side,map};',part('side-screens',' function portraitPose(',' // Scenic cutaways'),part('side-screens',' function paintFeed(',' const tintA='),
    'function updateScreens(t,poses,keyed){if(!opts.led)return;group.visible=true;paintFeed(t,portraitPose(poses[opts.ledSrc],t),keyed,null)}',
    part('wall','function updateWall(','function stageTypography('),part('mixer','function redraw(','const maskFill='),
    'const layers=baseLayers();Object.assign(FlyDesk,{state,chosen,finish});',
    "function directKey(){const i=0,airBtn={};"+part('layers','     airBtn.onclick=','     slot.append')+"airBtn.onclick()}\n;({save,recall,removeCamera,redraw,take,memory,state,layers,directKey})"
  ].join('\n');
  const missing='記憶中的螢幕機位已不存在，請重新選擇螢幕來源。';
  for(const kind of ['led','wall','key'])for(const fast of [false,true])for(const timing of ['before','pending','dormant','valid']){
    const nop=()=>{},surface=()=>({canvas:{},drawImage:nop,fillRect:nop,save:nop,restore:nop,beginPath:nop,
      moveTo:nop,bezierCurveTo:nop,stroke:nop,setTransform:nop,createLinearGradient:()=>({addColorStop:nop}),createRadialGradient:()=>({addColorStop:nop})});
    const side=surface(),wall=surface(),wallFill=surface(),A=surface(),B=surface(),pg=surface(),canvas={},ops=[],notices=[];
    const map={},group={children:[]},wallMap={},wallGroup={},db=[];
    const rigs=Array.from({length:7},(_,id)=>({id,x:0,y:1.5,h:1,keys:[]})),channels=rigs.map(r=>r.id);
    const bus={pg:0,pv:1,key:false,mode:'manual',level:0,run:null,fade:0,frozen:false},opts={led:kind==='led'&&timing!=='dormant',
      wall:kind==='wall'&&timing!=='dormant'?'feed':'off',ledSrc:kind==='led'?6:1,wallSrc:kind==='wall'?6:2,keySrc:2,opacity:0,transition:'mix',seconds:.5};
    const srcKey=kind==='key'?'keySrc':kind==='led'?'ledSrc':'wallSrc';
    const panelFeeding=()=>ops.filter(o=>o[0]===kind).map(o=>o[1]);
    side.fillRect=(x,y,w,h)=>{if(x===0&&y===0&&w===512&&h===720)ops.push(['led-background'])};
    wall.fillRect=(x,y,w,h)=>{if(x===0&&y===0&&w===1200&&h===500)ops.push(['wall-background'])};
    side.drawImage=img=>ops.push(['led',img.id]);
    wall.drawImage=img=>ops.push([img===wallFill.canvas?'wall':'wall-vj',img.id]);
    const blit=(out,img)=>{out.canvas.id=img.id};
    const d={window:{},session:{play:null},BASE_CAMS:6,editedIndex:6,baseline:{ledSrc:1,wallSrc:2,keySrc:2},
      camLabel:i=>'CAM'+(i+1),confirm:()=>true,layerNames:Array(6).fill(''),copy:v=>v==null?v:JSON.parse(JSON.stringify(v)),
      localStorage:{setItem:(_k,v)=>db.push(v)},audio:{currentTime:1},rigs,channels,bus,opts,busRig:new Map(),dirty:false,
      $:id=>({value:id==='memoryMode'?'preview':'',close:nop}),notice:m=>notices.push(m),applyPosition:nop,update:nop,
      videos:()=>({}),hasStill:false,dispatch:{},cancelDispatch:nop,armCamera:nop,onAirCamera:nop,readLayer:nop,rebuildSources:nop,
      remapShowCams:nop,schedule:()=>[{rig:{},end:10}],plan:[{rig:{},end:10}],syncControls:nop,invalidate:nop,resolveShowWall:nop,layerMoving:false,
      FlyDesk:{applyPosition:nop,staged:()=>({}),overlay:(_out,im)=>ops.push(['key',im.id]),adjust:p=>p,preview:p=>p,output:()=>ops.push(['output',pg.canvas.id])},programRig:i=>rigs[i],poseFor:p=>p,
      player:{material:{}},atShot:()=>0,view:'program',program60:fast,world:{scene:'concert'},track:{world:{scene:'concert'}},
      camera:()=>({}),frameLook:{},planFrame:()=>({wall:opts.wall,wc:'off'}),mixLevel:()=>0,clamp:n=>Math.max(0,Math.min(n,1)),
      W:1920,H:1080,ratio:16/9,canvas,render:(_t,p)=>{canvas.id=p?.id},blit,wash:nop,buildScreens:nop,
      side,map,group,backdrop:{group:wallGroup},buildWall:()=>({group:wallGroup,panel:wall,map:wallMap,screen:{clock:{},mesh:{}}}),wallFill,
      scenery:{userData:{}},stageProfile:()=>({}),HazeWall:{set:nop},buildLedOverlay:()=>({id:'overlay'}),mix:(a,b,f)=>a+(b-a)*f,
      LiveVJ:{integrated:()=>false,feed:()=>({image:{id:'vj'}}),allModes:[]},LiveLighting:{score:()=>({})},
      A,B,pg,cleanFeed:surface(),mixScratch:surface(),mixCameras:o=>blit(o,A.canvas),stageShow:nop,prepareDSK:nop,paintLayers:nop,
      routeSubmix:nop,stageOutput:{accept:()=>true},monitors:{},shotTemplate:()=>({id:'live',x:0,y:1.5,h:1})};
    Object.assign(d,{keyFill:surface(),shadeKey:nop,easeKeyBackdrop:nop});
    const api=vm.runInNewContext(code,d);
    if(kind==='key'){opts.keySrc=6;opts.opacity=33;api.layers.fx[0].src=6;if(timing!=='dormant')api.directKey()}
    api.save(0);const saved=db[0];assert.equal(api.memory[0].settings[srcKey],6);
    if(timing==='pending')api.recall(0);
    if(timing!=='valid')api.removeCamera();
    if(timing!=='pending')api.recall(0);
    if(kind==='key'&&timing==='before'){
      assert.equal(api.state.pending,null,'an already-active missing KEY1 still rejects recall');continue;
    }
    assert.ok(api.state.pending);api.take(false);
    assert.equal(opts[srcKey],6);assert.equal(api.state.pending,null);
    const renderFrame=()=>{ops.length=0;api.redraw(1,1);assert.deepEqual(ops.at(-1),['output',0])};
    renderFrame();
    if(timing==='dormant'){assert.deepEqual(panelFeeding(),[]);if(kind==='led')opts.led=true;else if(kind==='key')api.directKey();else opts.wall='feed'}
    for(let i=0;i<2;i++){
      renderFrame();// Side screens fall back to the fixed bust; the centre wall and KEY1 leave the feed out.
      assert.deepEqual(panelFeeding(),timing==='valid'?[6]:kind==='led'?['live']:[]);
      if(kind!=='key')assert.ok(ops.some(o=>o[0]===kind+'-background'));
      if(kind==='led')assert.ok(group.visible&&map.needsUpdate);
      else if(kind==='key')assert.equal(api.layers.fx[0].value,1,'do not modify operator level');
      else{assert.ok(wallGroup.visible&&wallMap.needsUpdate);assert.ok(ops.some(o=>o[0]==='wall-vj'&&o[1]==='vj'))}
    }
    assert.equal(notices.filter(n=>n===missing).length,kind!=='key'&&['before','pending'].includes(timing)?1:0);
    opts[srcKey]=3;renderFrame();assert.deepEqual(panelFeeding(),[3]);
    if(kind==='wall'){opts[srcKey]=90;opts.wall='live';renderFrame();assert.ok(ops.some(o=>o[0]==='wall'&&o[1]==='live'))}
    assert.equal(d.audio.currentTime,1);assert.equal(bus.level,0);assert.equal(bus.run,null);
    assert.equal(db.length,1);assert.equal(JSON.stringify(api.memory),saved);
  }
});

test('Composited and rehearsal PVW keep drawing lyrics with a retired KEY1 camera',()=>{
  const section=(f,start,stop)=>{const s=read('live-stage/'+f+'.js');return s.slice(s.indexOf(start),s.indexOf(stop,s.indexOf(start)))};
  const draw=section('engine/caption','function drawArtwork(','// Song cards keep');
  const preview=section('layers','function drawPreview(','// External pop-out');
  for(const mode of ['full','rehearse'])for(const route of ['manual','auto']){
    const nop=()=>{},wrote=[],ink=[],pvw={},matte={save:nop,restore:nop,canvas:{}},opts={keySrc:6,lyricLayout:'full'};
    const d={layers:{preview:mode,lever:.25,next:[true]},bus:{mode:route,transition:'mix',autoSrc:6},opts,pvw,switchMatte:matte,
      frameLook:{type:'side',u:.5,alpha:1,strength:1,wall:'off'},spatialLetters:new Set(),LiveLyrics:{state:{pvSize:100}},
      blit:(out,img)=>wrote.push(out===pvw&&img===matte.canvas),opacityOf:()=>1,mixCameras:nop,paintLayers:nop,
      sideShade:nop,drawInk:(_c,look)=>ink.push(look.hasKey?look.keyPose.id:null)};
    const shoot=vm.runInNewContext(draw+'\n'+preview+
      '\nconst FlyDesk={output:(canvas,t,poses,pose,look)=>drawArtwork(canvas,pose,look,{layout:"ordinary"})};drawPreview',d);
    const poses=Array.from({length:6},(_,id)=>({id,x:0,h:1}));
    shoot(2,poses,poses[0],poses[1]);assert.deepEqual(ink,[null]);assert.deepEqual(wrote,[true]);
    opts.keySrc=d.bus.autoSrc=4;
    shoot(2,poses,poses[0],poses[1]);assert.deepEqual(ink,[null,4]);assert.deepEqual(wrote,[true,true]);assert.equal(d.layers.lever,.25);
  }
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
test('Camera editor can return only bokeh to Auto after reopening a saved rig; zero, cancel and undo stay distinct',()=>{
  const editor=read('live-stage/editor.js'), bank=read('live-stage/bank.js'), control=read('live-stage/control.js');
  const nodes=new Map(),handlers={},persisted=new Map();
  const el=()=>({options:[{}],append:noop,add:noop,classList:{toggle:noop},querySelector:()=>({}),open:false,disabled:false,
    set id(value){this.nodeId=value;nodes.set(value,this)},get id(){return this.nodeId}});
  const $=id=>nodes.get(id)??(nodes.set(id,el()),nodes.get(id));
  const original={name:'Custom',choice:'custom',curve:'smooth',after:'ping',seconds:10,edited:false,focusDist:2.8,aperture:0,
    keys:[{at:0,v:[1,1,0,0,4,0,0]},{at:1000,v:[1,2,0,0,4,0,0]}]};
  const copy=o=>JSON.parse(JSON.stringify(o));
  const baseline={seconds:.8,transition:'mix',lyricLayout:'full',opacity:33,keySrc:0,ledSrc:0,wallSrc:0};
  const ctx={window:{addEventListener:noop},document:{},$,el,on:(name,fn)=>handlers[name]=fn,copy,rigs:Array.from({length:6},()=>copy(original)),opts:{...baseline},baseline,
    cameraCurves:{smooth:{}},transitions:{mix:'Mix'},switchTimes:[.8],mounts:{},fields:[],motionNames:{},limitAxis:v=>v,
    names:[],portraitFamilies:{},families:{},routeGroups:{},tracks:{},BASE_CAMS:6,MAX_CAMS:12,bounds:Array(7).fill([0,1]),Option:class{},DEFAULT_DIRECTOR_RULES:{profiles:{}},
    plan:null,schedule:()=>[],rebuildSources:noop,
    clamp:(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),busRig:new Map(),shotTemplate:()=>copy(original),camLabel:()=>'CAM 1',
    initCameraBank:noop,setupGraph:noop,fill:noop,showCameraActions:noop,notice:noop,invalidate:noop,reindexCameras:noop,
    localStorage:{getItem:k=>persisted.get(k)??null,setItem:(k,v)=>persisted.set(k,v)}};
  // Keep only the device-free editor lifecycle, not a synthetic approximation of its save/undo handlers.
  const save=bank.slice(bank.indexOf('function commitCameras('),bank.indexOf('function removeCamera()'));
  $('editor').close=()=>$('editor').onclose();
  const history=control.slice(0,control.indexOf('function initControl()'));
  const display=editor.slice(editor.indexOf(" if($('edAperture'))"),editor.indexOf(" print('edTime'"));
  vm.runInNewContext(editor+'\n'+save+'\n'+history+`
    function syncControls(){return persist()}
    initEditor();
    this.api={open(){setEditCam(0)},undo(){rewindDraft(-1)},redo(){rewindDraft(1)},checkpoint,restoreConfig,
      show(){`+display+`},rig(){return JSON.stringify(rigs[0])},draft(){return JSON.stringify(draft)}};
  `,ctx);
  const a=ctx.api,rig=()=>JSON.parse(a.rig()),draft=()=>JSON.parse(a.draft());
  a.open();a.show();
  assert.equal($('edApertureOut').textContent,'0.0');
  assert.equal(typeof handlers.edApertureAuto,'function');
  assert.equal($('edApertureAuto').disabled,false);
  handlers.edApertureAuto();a.checkpoint();a.show();
  assert.equal(draft().aperture,null);assert.equal($('edApertureOut').textContent,'自動');
  assert.equal($('edApertureAuto').disabled,true);assert.deepEqual(draft(),{...original,aperture:null});
  a.undo();assert.deepEqual(draft(),original);a.redo();assert.equal(draft().aperture,null);
  $('editor').onclose();assert.deepEqual(rig(),original);assert.equal(persisted.size,0);
  a.open();handlers.edApertureAuto();handlers.saveCam();a.restoreConfig();a.open();a.show();
  assert.equal(draft().aperture,undefined);assert.equal(draft().focusDist,2.8);
  assert.deepEqual(draft().keys,original.keys);assert.equal($('edApertureOut').textContent,'自動');
  const slider=$('edAperture');slider.value='0';slider.oninput();handlers.saveCam();a.restoreConfig();a.open();a.show();
  assert.equal(draft().aperture,0);assert.equal($('edApertureOut').textContent,'0.0');assert.equal($('edApertureAuto').disabled,false);
  const [,label,short]=read('live-stage/index.html').match(/<button[^>]*id="edApertureAuto"[^>]*title="([^"]+)"[^>]*>([^<]+)<\/button>/);
  assert.equal(label,'散景強度 · 恢復自動');assert.equal(short,'散景自動');
  const locale={window:{dispatchEvent:noop},location:{search:''},URLSearchParams,CustomEvent:class{},
    document:{documentElement:{},body:{nodeType:0},querySelector:()=>null,addEventListener:noop},MutationObserver:class{disconnect(){}observe(){}}};
  for(const file of ['stage-locale','lang-desk','lang-live'])vm.runInNewContext(read('live-stage/'+file+'.js'),locale);
  const dict=locale.window.StageLocale;
  for(const code of ['zh-TW','en','ja','ko','zh-CN']){
    dict.set(code);assert.equal(dict.t(label),dict.t('散景強度')+' · '+dict.t('恢復自動'));
    if(code!=='zh-TW'){assert.notEqual(dict.t(label),label);assert.notEqual(dict.t(short),short)}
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
test('Live Stage removes an opening title header, not a lyric containing a later separator',()=>{
  const engine=vm.createContext({});
  for(const name of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('live-stage/engine/'+name+'.js'),engine);
  const api=engine.LivePV, beatmap={duration:16,bpm:120,energyRate:50,energy:Array(800).fill(110),beats:Array.from({length:32},(_,i)=>i/2)};
  function plan(title,rows){
    const lrc=rows.map(([stamp,text])=>'[00:'+stamp+']'+text).join('\n');
    return api.plan({meta:{title},lyrics:lrc?api.parseText(lrc):[],beatmap});
  }
  const texts=p=>Array.from(p.phrases,r=>r.text);
  const opening=[['00.00','Stay with me, oh-oh'],['01.80','Side-by-side we go'],['03.60','Re-write our ending'],
    ['05.40','Hold on now'],['07.20','Home at last']];
  for(const title of ['', '   ', 'Stay']){
    const result=plan(title,opening);
    assert.deepEqual(texts(result),opening.map(r=>r[1]));
    assert.deepEqual(Array.from(result.lines,r=>r.text),opening.map(r=>r[1]));
    assert.deepEqual(Array.from(result.source.lyrics,r=>r.ms),[0,1800,3600,5400,7200]);
  }
  const header=[['00.00','CAFÉ　／　歌手'],['01.20','作詞：筆名'],['02.40','Café 的街口 / 再見'],
    ['04.00','下一站'],['06.00','最後一站']];
  assert.deepEqual(texts(plan('Cafe\u0301',header)),['Café 的街口 / 再見','下一站','最後一站']);
  for(const sep of ['-','/','／','—','•','|']){
    assert.deepEqual(texts(plan('Stay',[['00','Stay '+sep+' Artist'],...opening.slice(2)])),opening.slice(2).map(r=>r[1]));
  }
  assert.deepEqual(texts(plan('Stay',[['00','Stay'],['05','下一句'],['07','下一站']])),['下一句','下一站']);
  assert.deepEqual(texts(plan('Stay',[['00','Stay / Artist'],['05','唯一一句']])),['Stay / Artist','唯一一句']);
  const edges=[['00','甲'],['03','乙'],['08.499','Stay / Artist'],['08.700','Stay / Artist 2'],['10','丙']];
  assert.deepEqual(texts(plan('Stay',edges)),['甲','乙','Stay / Artist 2','丙']);
  edges[2][0]='08.500';
  assert.deepEqual(texts(plan('Stay',edges)),edges.map(r=>r[1]));
  assert.equal(plan('Stay',[]).musicOnly,true);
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
test('CUT and AUTO to a previewed memory keep its rig without restarting the current camera preset over it',()=>{
  const readStage=name=>read('live-stage/'+name+'.js');
  const d=readStage('director'),x=readStage('dispatch'),f=readStage('fly-desk');
  const def=(s,name)=>{const i=s.indexOf('function '+name+'(');assert.notEqual(i,-1);return s.slice(i,s.indexOf('\n}',i)+2);};
  const source=[...['assignCamera','programRig','takeover','take','swapBuses','tickBus','phase','snapshot','interp','baseMotion'].map(n=>def(d,n)),
    ...['drive','armCamera','onAirCamera','runIn','cancelDispatch','mountedFrame'].map(n=>def(x,n)),
    'const poseFor=(rig,t)=>snapshot(rig,t);',f.slice(0,f.indexOf(' function pvEvents(){'))+'return {state,save,recall,chosen,preview,finish,cancelPending};})();',
    '({desk:FlyDesk,assignCamera,take,swapBuses,tickBus,programRig,snapshot})'].join('\n');
  function fixture(trigger,moving=false){
    const make=(yaw,to=yaw)=>({name:'CAM 2',trigger,seconds:10,after:'hold',curve:'linear',preRoll:.5,
      keys:[{at:0,v:[2,1,yaw,0,4,0,0]},{at:1000,v:[2,1,to,0,4,0,0]}]});
    const rigs=[{...make(0),trigger:'song',park:true},make(12,moving?22:12),{...make(4),trigger:'take'}],busRig=new Map();
    if(moving)busRig.set(1,{...rigs[1],clock:{u:.25,dir:1,at:3}});
    const audio={currentTime:3},bus={pg:1,pv:0,mode:'manual',level:0,direction:1,transition:'mix'};
    const baseLayers=()=>({fx:Array.from({length:6},()=>({value:0,src:0})),me:{src:[0,1]},next:[true],auxPG:'',auxPV:''});
    const layers=baseLayers(),copy=o=>JSON.parse(JSON.stringify(o));
    const q={audio,bus,busRig,rigs,layers,baseLayers,copy,opts:{pace:1,transition:'mix',seconds:1},channels:[0,1,2],
      window:{},session:{},hasStill:false,dispatch:{once:false},cameraCurves:{},dirty:false,rad:Math.PI/180,mix:(a,b,t)=>a+(b-a)*t,
      clamp:(v,l=0,h=1)=>Math.max(l,Math.min(h,v)),nowSec:()=>audio.currentTime,finishLayers:()=>layers.next[0],
      $:id=>id==='memPads'?null:{value:'pv'},localStorage:{setItem:noop},opacityOf:()=>0,paper:noop,W:10,H:10};
    for(const key of ['notice','invalidate','readLayer','syncControls','resolveShowWall'])q[key]=noop;
    const p=vm.runInNewContext(source,q);
    p.desk.save(0);rigs[1]=make(-9);p.assignCamera(false,0);
    p.desk.recall(0);
    return {...p,audio,bus,busRig,layers,angle:(i,t)=>p.snapshot(p.programRig(i,t),t).yaw,
      preview:t=>p.desk.preview({yaw:0},t,{}).yaw};
  }
  for(const trigger of ['pre','take','song'])for(const auto of [false,true])for(const moving of [false,true]){
    const p=fixture(trigger,moving),cutAt=auto?6:3;
    const confirmed=p.preview(cutAt),later=p.preview(cutAt+1);
    assert.ok(confirmed>=12);assert.equal(p.bus.pg,0);
    p.take(auto);if(auto){p.audio.currentTime=cutAt;p.tickBus(cutAt);}
    assert.equal(p.bus.pg,1);assert.equal(p.angle(1,cutAt),confirmed);
    assert.equal(p.angle(1,cutAt+1),later,'use the previewed motion, do not invent a different clock');
    assert.equal(p.busRig.get(0).clock.dir,0);assert.equal(p.desk.state.pending,null);
  }
  const keyOnly=fixture('take');keyOnly.layers.next[0]=false;keyOnly.take(false);
  assert.equal(keyOnly.bus.pg,0);assert.equal(keyOnly.desk.state.pending.slot,0);
  keyOnly.layers.next[0]=true;keyOnly.swapBuses(true);assert.equal(keyOnly.angle(1,3),12);
  for(const replace of [false,true]){
    const p=fixture('take');if(replace)p.assignCamera(true,2);else p.desk.cancelPending();
    p.take(false);assert.equal(p.bus.pg,replace?2:1);
    assert.equal(p.angle(p.bus.pg,3),replace?4:-9);
    assert.equal(p.busRig.get(p.bus.pg).clock.dir,1,'ordinary incoming trigger still starts');
    assert.equal(p.busRig.get(0).clock.dir,0,'outgoing park is independent');
  }
});
test('Removing the selected manual KEY 1 camera also takes its layer off the program mix',()=>{
  const bank=read('live-stage/bank.js'),ly=read('live-stage/layers.js'),desk=read('live-stage/desk.js'),mix=read('live-stage/mixer.js');
  const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  function setup(mode='manual',src=2){
    const rigs=Array.from({length:9},(_,i)=>({id:i,x:0})),handlers={},nodes={},draws=[];
    const layers={index:0,next:[true,false,false],me:{src:[0,1,2,3]},fx:[{src,value:0,duration:1,ease:'linear'},{src:1,value:1}]};
    const bus={mode,pg:0,pv:1,level:0,key:false,autoKey:0},opts={keySrc:2,opacity:33};
    const ctx={rigs,layers,bus,opts,handlers,draws,BASE_CAMS:6,editedIndex:6,baseline:{keySrc:2,ledSrc:0,wallSrc:0},
      dirty:false,layerMoving:false,answer:true,readLayer:noop,rebuildSources:noop,reindexCameras:noop,remapShowCams:noop,
      plan:[],schedule:()=>[],syncControls:noop,invalidate:noop,cancelDispatch:noop,notice:noop,camLabel:i=>'CAM '+(i+1),
      confirm:()=>ctx.answer,$:id=>nodes[id]??=(id==='editor'?{close:noop}:{}),on:(id,fn)=>{handlers[id]=fn},
      nowSec:()=>0,cameraCurves:{},clamp:n=>Math.max(0,Math.min(1,n)),mix:(a,b,p)=>a+(b-a)*p,
      FlyDesk:{applyPosition:noop,staged:()=>({}),state:{},overlay:(_out,image,_layer,amount)=>draws.push([image.id,amount])},
      shadeKey:noop,keyFill:{canvas:{}},feedCamera:(_t,pose,out)=>{out.canvas.id=pose.id},frameLook:{},composite:{save:noop,restore:noop}};
    const api=vm.runInNewContext(section(ly,'function tickLayers(','function finishLayers(')+
      section(bank,'function commitCameras(','function saveCamera(')+bank.slice(bank.indexOf('function removeCamera('))+
      section(desk,"on('key1',","on('dsk',")+section(desk,"for(const id of ['keySrc','ledSrc','lyricLayout'])","on('macro',")+
      ';({removeCamera,setLayer,tickLayers,draw(){const t=0,level=bus.level,pgm=rigs[bus.pg],poses=rigs,source=opts.keySrc,'+
      'manual=true,rescue=null,move=null,customKey=false;'+section(mix,'const keyed=','const muteTalk=')+
      section(mix,'if(keyed>0&&keyAlpha>0){','if(!rescue){')+'}})',ctx);
    const choose=i=>nodes.keySrc.onchange({target:{value:String(i)}});
    return {api,rigs,layers,bus,opts,ctx,choose,toggle:handlers.key1,draw(){draws.length=0;api.draw();return draws.slice()}};
  }
  for(const mode of ['manual','assist']){
    const f=setup(mode);f.choose(6);f.toggle();assert.deepEqual(f.draw(),[[6,.33]]);
    const old=f.rigs[6],other=JSON.stringify(f.layers.fx[1]),run={};f.bus.run=run;
    f.ctx.answer=false;f.api.removeCamera();assert.equal(f.rigs[6],old);assert.deepEqual(f.draw(),[[6,.33]]);
    f.ctx.answer=true;f.api.removeCamera();assert.equal(f.bus.key,false);
    assert.deepEqual(f.draw(),[],'fallback CAM 3 must not appear while KEY 1 reports off');
    assert.equal(f.opts.keySrc,2);assert.deepEqual([f.bus.pg,f.bus.pv],[0,1]);assert.equal(f.bus.run,run);
    assert.equal(JSON.stringify(f.layers.fx[1]),other);
    f.choose(3);f.toggle();assert.deepEqual(f.draw(),[[3,.33]]);
  }
  const pending=setup();pending.choose(6);pending.api.setLayer(0,1,true);
  pending.layers.next=[false,true,true];pending.bus.level=.25;pending.api.removeCamera();pending.api.tickLayers(2);
  assert.deepEqual(pending.draw(),[]);assert.equal(pending.layers.fx[0].fade,undefined);
  assert.deepEqual(pending.layers.next,[false,false,true],'leave the adjacent layer armed');
  const armed=setup();armed.choose(6);armed.layers.next=[false,true,false];armed.api.removeCamera();
  assert.deepEqual(armed.layers.next,[true,false,false]);armed.bus.level=.75;assert.deepEqual(armed.draw(),[]);
  const unrelated=setup();unrelated.choose(7);unrelated.toggle();unrelated.api.removeCamera();
  assert.equal(unrelated.bus.key,true);assert.deepEqual(unrelated.draw(),[[7,.33]],'same physical camera after renumbering');
  for(const [mode,src] of [['manual','media'],['auto',2]]){
    const f=setup(mode,src);f.opts.keySrc=6;f.bus.key=true;f.layers.fx[0].value=1;f.layers.next[1]=true;
    f.api.removeCamera();assert.equal(f.layers.fx[0].value,1);assert.equal(f.layers.next[1],true);assert.equal(f.bus.mode,mode);
  }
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

test('Refreshing the director desk keeps source and opacity owned by the selected quick KEY',()=>{
  const desk=read('live-stage/desk.js'),layersSrc=read('live-stage/layers.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  for(const hosted of [false,true]){
    const nodes=new Map(),$=id=>{
      if(!nodes.has(id)){
        let value='';nodes.set(id,{options:[{}],querySelector:()=>({}),allowed:null,
          set value(v){const s=String(v);value=!this.allowed||this.allowed.has(s)?s:''},
          get value(){return value}});
      }
      return nodes.get(id);
    };
    const values=[30,78,100,64,90,80],src=[2,3,'lyrics','still',0,0];
    const layers={index:0,fx:values.map((alpha,i)=>({alpha,src:src[i]})),next:[true],preview:'raw',lever:.5,
      me:{src:[0,1,2,3],mode:'quad',level:.5}};
    const opts={keySrc:2,opacity:30,lyrics:true,seconds:.5},bus={mode:'manual',autoSrc:1,autoKey:0};
    const ctx={$,opts,bus,layers,window:hosted?{StageHost:{active:true}}:{},channels:[0,1,2,3],camLabel:String,
      hasStill:true,layerNames:values,clamp:(v,l,h)=>Math.min(h,Math.max(l,v)),press:noop,invalidate:noop,updateLayerTally:noop,
      print:(k,t)=>$(k).textContent=t,fill:(n,items)=>{n.allowed=new Set(items.map(([v])=>String(v)))},
      LiveLighting:{setOptions:noop},widgets:{},paintCues:noop,switchTimes:[.5,1],DEFAULT_DIRECTOR_RULES:{profiles:{}},syncWallControls:noop,track:{world:{scene:'tidal'},audio:{bpm:100}},
      liveFieldKeys:[],paletteChoices:[['auto','依歌曲']],plan:[],schedule:()=>[],initDone:false};
    const api=vm.runInNewContext('let dirty=false;'+part(layersSrc,'function selectKeyLayer(','function updateLayerTally(')+
      part(desk,'let styleDurationOption=null;','function changeView(')+part(desk," $('seconds').onchange="," $('mode').onchange=")+
      part(desk," $('opacity').oninput="," on('macro',")+';({select:i=>selectKeyLayer(i),refresh:syncControls})',ctx);
    const label=()=>[$('keyEditBadge').textContent,$('keySrc').value,$('opacity').value,$('alpha').textContent];
    for(const [idx,want] of [[1,['KEY 2','3','78','78%']],[3,['KEY 4','still','64','64%']],[2,['KEY 3','','100','100%']]]){
      api.select(idx);assert.deepEqual(label(),want);
      $('seconds').value='1';$('seconds').onchange();assert.deepEqual(label(),want);
    }
    api.select(1);api.refresh();
    $('opacity').value=+$('opacity').value+1;$('opacity').oninput({target:$('opacity')});
    assert.equal(layers.fx[1].alpha,79);assert.equal($('ly-alpha').value,'79');
    assert.equal(opts.opacity,30);assert.equal(layers.fx[3].alpha,64);
    $('keySrc').value='still';$('keySrc').onchange({target:$('keySrc')});api.refresh();
    assert.deepEqual(label(),['KEY 2','still','79','79%']);assert.equal(layers.fx[1].src,'still');assert.equal(opts.keySrc,2);
    for(const idx of [0,4,5]){
      api.select(idx);api.refresh();assert.deepEqual(label(),['KEY 1','2','30','30%']);
      bus.mode='auto';bus.autoKey=1;api.refresh();assert.deepEqual(label(),['KEY 1','1','30','30%']);
      api.select(3);api.refresh();assert.deepEqual(label(),['KEY 4','still','64','64%']);
      bus.mode='manual';bus.autoKey=0;
    }
  }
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
test('Hosted timeline content picks keep the manual program; only explicit navigation seeks',()=>{
  const timeline=read('live-stage/timeline.js'),director=read('live-stage/director.js'),hostClient=read('live-stage/integrations/host/client.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  function setup(hosted){
    const bus={mode:'manual',locked:true,frozen:true,key:true,level:.5,direction:-1},calls=[],resets=[],selected=[];
    const window=hosted?{StageHost:{active:true}}:{},nop=()=>{},scroll={focus:nop,clientWidth:100};
    const sheet={getBoundingClientRect:()=>({left:0}),clientWidth:300,setPointerCapture:nop,hasPointerCapture:()=>true};
    const ctx={bus,window,EventTarget:class {},performance:{now:()=>1000},FlyDesk:{reset:nop},
      cancelDispatch:nop,dispatch:{},busRig:new Map(),resetManualLayers:()=>resets.push('layers'),follow:nop,
      setMacro:nop,liveLook:false,invalidate:nop,sheet,scroll,pps:1,panel:{},
      plan:[{start:0,end:20,length:1},{start:20,end:40,length:1},{start:40,end:60,length:1}],
      duration:60,clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),atShot:t=>t>=40?2:t>=20?1:0,
      guide:{hidden:true,style:{},classList:{toggle:nop},dataset:{}},pct:n=>100*n+'%',ss:String,
      round:n=>Math.round(n*1000)/1000,deskHasSong:()=>true,deskSending:false,deskCommand:(...v)=>calls.push(v),
      onSelection:i=>selected.push(i)};
    const facade=hosted?part(hostClient,'  const audio = new EventTarget();','  function pause()')+'\nclock.time=3;clock.duration=60;':'';
    if(!hosted)ctx.audio={currentTime:3};
    const api=vm.runInNewContext(facade+part(director,'function release(){','function setManualLevel')+
      '\nlet index=0,action=null;const shot=()=>plan[index],updateSelection=()=>onSelection(index);'+
      part(timeline,' function seek(t){',' function capture(){')+
      part(timeline,' function timeAt(e){',' sheet.ondblclick')+
      part(timeline,' panel.onkeydown=e=>{'," on('timeline',")+ '\n;({sheet,panel,getTime:()=>audio.currentTime})',ctx);
    function click(x,type='mouse',row='content',extra={},end=x){
      const evt=pos=>({button:0,pointerType:type,pointerId:1,clientX:pos,target:{dataset:extra,
        closest:s=>s.includes('[data-track="'+row+'"]')},altKey:false});
      api.sheet.onpointerdown(evt(x));
      if(end!==x)api.sheet.onpointermove(evt(end));
      api.sheet.onpointerup();
    }
    return {bus,calls,resets,selected,api,click};
  }
  const a=setup(true);
  a.click(24);a.click(27,'mouse','content',{},31);a.click(25,'mouse','content',{},45);
  a.click(5,'touch');a.click(20,'mouse','content',{cut:'1'});a.click(39,'mouse','content',{fade:'1'});
  assert.deepEqual(a.selected,[1,1,1,2,0,1,1]);assert.deepEqual(a.calls,[]);assert.deepEqual(a.resets,[]);
  assert.equal(a.api.getTime(),3);assert.equal(a.bus.mode,'manual');assert.equal(a.bus.locked,true);
  assert.equal(a.bus.frozen,true);assert.equal(a.bus.key,true);assert.equal(a.bus.level,.5);
  for(const row of ['ruler','wave']){
    const b=setup(true);b.click(6,'mouse',row,{},26);
    assert.deepEqual(b.calls,[['seek',26]]);assert.deepEqual(b.selected,[1]);assert.equal(b.api.getTime(),3);
  }
  const k=setup(true);k.api.panel.onkeydown({target:{matches:()=>false},shiftKey:true,code:'ArrowRight',preventDefault(){}});
  assert.deepEqual(k.calls,[['seek',20]]);assert.deepEqual(k.selected,[1]);
  const b=setup(false);b.click(24);assert.equal(b.api.getTime(),24);assert.equal(b.bus.mode,'auto');
  b.click(27,'mouse','content',{},31);assert.equal(b.api.getTime(),31);b.click(6,'touch');assert.equal(b.api.getTime(),6);
  assert.deepEqual(b.calls,[]);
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
test('Selecting or writing a score Cue is not a TAKE or a hosted player command',()=>{
  function setup(hosted){
    const noop=()=>{},nodes=new Map(),calls=[],resets=[],storage=new Map();
    const el=()=>({children:[],value:'',dataset:{},style:{},classList:{add:noop},showModal(){this.open=true},
      append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},scrollIntoView:noop});
    const $=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)};
    $('textSheet').hidden=true;
    const rows=[{start:0,end:20,id:0,rig:{choice:'a'}},{start:20,end:40,id:1,rig:{choice:'b'}}];
    const bus={mode:'manual',locked:true,frozen:true,key:true,ftb:true,fade:1,level:.5,direction:-1};
    const ctx={window:hosted?{StageHost:{active:true}}:{},EventTarget:class{},performance:{now:()=>0},
      $,el,clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),fmt:String,print:(id,v)=>{$(id).textContent=v},press:noop,
      rows,bus,FlyDesk:{reset:()=>resets.push('fly')},cancelDispatch:noop,dispatch:{},resetManualLayers:()=>resets.push('layers'),
      busRig:new Map(),follow:noop,invalidate:noop,fields:[['atmosphere','',[]]],transitions:{},spatialChoices:[],
      liveFieldKeys:[],track:{meta:{duration:40}},params:{has:()=>false},localStorage:{setItem:(k,v)=>storage.set(k,v)},
      fill:noop,on:(id,fn)=>{$(id).onclick=fn},setupLinePanel:noop,switchSheet:noop,channels:[0,1],camLabel:String,
      motionNames:{a:'A',b:'B'},motionLabel:()=>'',atShot:t=>t<20?0:1,playPause:()=>calls.push('play'),selectLineAt:noop};
    const source=read('live-stage/score.js'),director=read('live-stage/director.js'),client=host('client.js');
    const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
    const clock=hosted?part(client,'  const audio = new EventTarget();','  function pause()')+
      '\nclock.time=3;clock.duration=40;':'const audio={currentTime:3}';
    const api=vm.runInNewContext(clock+';\n'+part(director,'function release(){','function setManualLevel')+source+
      '\nlet plan=rows;cueKey="score";function schedule(){return rows.map(r=>({...r,cueEdit:cuesByTime.get(r.start)}))}'+
      '\ninitScore();setMacro(2);({now:()=>audio.currentTime,selected:()=>selectedShot,macro:()=>liveLook===macros[2]})',ctx);
    return {$,bus,calls,resets,storage,api};
  }
  const s=setup(true),{bus,api}=s;
  const check=()=>{
    assert.equal(api.now(),3);assert.equal(api.macro(),true);assert.equal(bus.mode,'manual');
    assert.equal(bus.locked,true);assert.equal(bus.frozen,true);assert.equal(bus.key,true);
    assert.equal(bus.ftb,true);assert.equal(bus.fade,1);assert.equal(bus.level,.5);
    assert.deepEqual(s.resets,[]);assert.deepEqual(s.calls,[]);
  };
  s.$('score').onclick();check();
  s.$('shotList').children[1].onclick();assert.equal(api.selected(),1);check();
  s.$('prevCue').onclick();assert.equal(api.selected(),0);check();
  s.$('nextCue').onclick();assert.equal(api.selected(),1);check();
  s.$('q-typeStyle').value='mark';s.$('saveCue').onclick();
  assert.deepEqual(JSON.parse(s.storage.get('score')),[[20,{typeStyle:'mark'}]]);assert.equal(api.selected(),1);check();
  s.$('removeCue').onclick();assert.deepEqual(JSON.parse(s.storage.get('score')),[]);check();
  s.$('cueCurrent').onclick();assert.equal(api.selected(),0);check();
  s.$('cuePlay').onclick();assert.deepEqual(s.calls,['play']);
  const local=setup(false);local.$('score').onclick();assert.equal(local.api.macro(),true);
  local.$('shotList').children[1].onclick();assert.equal(local.api.selected(),1);
  assert.equal(local.api.now(),20.9);assert.equal(local.api.macro(),false);assert.equal(local.bus.mode,'auto');
  assert.deepEqual(local.resets,['fly','layers']);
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

test('manual camera drive holds and reverses a scored studio shot, then hands its clock back to the song',()=>{
  const d=read('live-stage/director.js'),f=read('live-stage/dispatch.js'),s=read('live-stage/direction.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  const bus={pg:0,pv:1,mode:'auto',level:0,autoKey:0},busRig=new Map(),opts={pace:1,bounce:false},audio={currentTime:10};
  const plan=[],rigs=[],buttons=['hold','back','go','start','home'].map(drive=>({dataset:{drive}}));
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,k)=>a+(b-a)*k;
  const ctx={audio,bus,busRig,opts,plan,rigs,channels:[0,1],dispatch:{},layers:{fx:[{}]},
    window:{},FlyDesk:{reset:noop},resetManualLayers:noop,follow:noop,invalidate:noop,atShot:()=>0,
    smooth:(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)},clamp,mix,safeLens:v=>v,
    world:{scene:'studio'},rad:Math.PI/180,cameraCurves:{},document:{querySelectorAll:()=>buttons},$:()=>({value:'0'})};
  const api=vm.runInNewContext('let dirty=false;'+part(s,'function studioTake(','function cutTo(')+
    part(d,'function interp(','function railFrame(')+part(d,'function baseMotion(','// A 0.15')+
    part(f,'function mountedFrame(','function armCamera(')+part(f,'function drive(','function cueOnce(')+
    part(d,'function poseFor(','const locks=')+part(d,'function programRig(','function makeShow(')+
    part(d,'function takeover(','function setManualLevel(')+part(read('live-stage/takes.js'),'function replayRig(','function setReplay(')+part(f," for(const b of document.querySelectorAll('[data-drive]'))"," on('oneShot'")+
    ';({studioTake,phase,poseFor,programRig,release,replayRig})',ctx);
  const studio=api.studioTake(0,'faces',10,4,0,true),other=api.studioTake(1,'figures',10,4,1,false);
  // Some generated rigs have two clocks. Neither an old run nor a stale park takes precedence without a desk drive.
  studio.clock={at:2,u:0,dir:0};other.clock={at:3,u:0,dir:1};
  const base={...studio,cueClock:undefined,studioPortrait:false,clock:undefined,name:'Custom',after:'ping'};
  rigs.push(base,other);plan.push({id:0,rig:studio,start:10},{id:1,rig:other,start:14});
  const saved=JSON.stringify([studio,other,base]);
  const click=(action,t)=>{audio.currentTime=t;buttons.find(b=>b.dataset.drive===action).onclick()};
  const check=(when,expected)=>{
    const active=api.programRig(0,when),src=api.poseFor(studio,10+4*expected,{}),p=api.poseFor(active,when,{});
    assert.equal(api.phase(active,when),expected);
    for(const key of ['h','x','d','focusDist','aperture'])assert.equal(p[key],src[key]);
  };
  check(12,.5);click('hold',12);check(12,.5);check(13,.5);check(18,.5);
  const hold=busRig.get(0).clock;click('hold',18);assert.equal(busRig.get(0).clock,hold);
  click('back',18);check(18,.5);check(19,.25);check(20,0);
  click('go',20);check(21,.25);check(22,.5);
  click('hold',22);opts.pace=.5;const u=api.phase(busRig.get(0),22);
  click('go',23);check(24,u+.125);
  const recorded=JSON.parse(JSON.stringify(busRig.get(0))),json=JSON.stringify(recorded);
  for(const delta of [-5,0,11]){
    const shifted=api.replayRig(recorded,delta),a=api.poseFor(shifted,24+delta,{}),b=api.poseFor(busRig.get(0),24,{});
    assert.equal(api.phase(shifted,24+delta),u+.125);
    for(const key of ['h','x','d','focusDist','aperture'])assert.equal(a[key],b[key]);
  }
  assert.equal(JSON.stringify(recorded),json);
  assert.equal(api.phase(api.programRig(1,12),12),.5);
  assert.equal(JSON.stringify([studio,other,base]),saved);
  api.release();assert.equal(busRig.size,0);assert.equal(bus.mode,'auto');check(13,.75);
  click('home',13);assert.equal(api.programRig(0,13).name,'Custom');assert.equal(api.phase(busRig.get(0),15),0);
  click('start',15);assert.equal(api.phase(busRig.get(0),17),.25);
  assert.equal(JSON.stringify([studio,other,base]),saved);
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

test('PVW-only quad is independent of the M/E sent to air or cued for CUT/AUTO',()=>{
  const src=read('live-stage/layers.js'),director=read('live-stage/director.js'),mixer=read('live-stage/mixer.js');
  const cut=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  const bindings=src.split('\n').filter(l=>l.includes("on('subQuadPV'")||l.includes("$('pvMode').onchange=")||
    l.includes("$('subLayout').onchange=")).join('\n');
  function fixture(program60){
    const nodes={},handlers={},nop=()=>{},W=1920,H=1080;
    const $=id=>nodes[id]||={};
    function ctx2(initial){
      return {canvas:{ops:initial.slice(),labels:[]},fillRect(x,y,w,h){
        if(x===0&&y===0&&w===W&&h===H){this.canvas.ops=[];this.canvas.labels=[];if(this.fillStyle==='#000')this.canvas.ops.push('black')}
      },strokeRect:nop,save:nop,restore:nop,drawImage(input){this.canvas.ops.push(input.camera)},fillText(word){this.canvas.labels.push(word)}};
    }
    const a=ctx2(['normal-PGM']),b=ctx2(['normal-PVW']),pv=ctx2([]),scratch=ctx2([]),auxFeed=ctx2([]),stillBus=ctx2(['still']);
    const layers={preview:'me',auxPG:'me',auxPV:'',me:{mode:'pip',src:[1,2,3,4],level:.4},fx:[],next:[true]};
    const bus={mode:'manual',pg:0,pv:1,level:0,run:null,fade:0};let feeds=0;
    const poses=Array.from({length:6},(_,camera)=>({x:0,camera}));
    const blit=(out,img)=>{out.canvas.ops=img.ops.slice();out.canvas.labels=img.labels.slice()};
    const opts={seconds:.5};
    const ctx={A:a,B:b,pvw:pv,auxBus:scratch,auxFeed,stillBus,hasStill:true,bus,opts,layers,W,H,program60,
      $,on:(id,f)=>{handlers[id]=f},readLayer:nop,invalidate:nop,notice:nop,feedCamera:(_t,p,out)=>{feeds++;out.canvas.camera=p.camera},blit,
      clamp:(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),mix:(a,b,k)=>a+(b-a)*k,window:{},dirty:false,rigs:[{},{}],
      FlyDesk:{finish:nop,state:{pending:null}},onAirCamera:nop,takeover:nop,nowSec:()=>0,smooth:(_a,_b,v)=>v};
    const api=vm.runInNewContext(cut(src,'function makeAux(','let snapPreview')+
      cut(src,'function drawPreview(','// External pop-out')+cut(src,'function finishLayers(','function resetManualLayers(')+
      cut(director,'function swapBuses(','function assignCamera(')+cut(director,'function take(auto)','function keyMacro(')+
      cut(director,'function tickBus(','// Public Live Stage API')+
      cut(mixer,'const fadeOutput=','if(still){')+bindings+"\n;({routeSubmix,drawPreview,take,tickBus,fadeOutput})",ctx);
    const frame=(monitor=true,needsB=true,keep=false)=>{
      const before=feeds;api.routeSubmix(1,poses,monitor,needsB,keep);
      if(monitor)api.drawPreview(1,poses,{},{});
      return feeds-before;
    };
    return {a:a.canvas,b:b.canvas,pv:pv.canvas,frame,layers,bus,api,handlers,$,aCtx:a};
  }
  const duo=[1,2],quad=[1,2,3,4],labels=['CAM 2','CAM 3','CAM 4','CAM 5'];
  for(const fast of [false,true])for(const mode of ['pip','split','mix','quad']){
    const f=fixture(fast);f.layers.me.mode=mode;f.frame();
    const routed=mode==='quad'?quad:duo;
    assert.deepEqual(f.a.ops,routed);assert.deepEqual(f.pv.ops,routed);
    f.$('pvMode').onchange({target:{value:'quad'}});
    const rendered=f.frame();
    assert.deepEqual(f.a.ops,routed);assert.deepEqual(f.pv.ops,quad);assert.deepEqual(f.pv.labels,labels);
    assert.equal(rendered,mode==='quad'?4:6);assert.deepEqual(f.a.labels,mode==='quad'?labels:[]);assert.equal(f.layers.me.mode,mode);
    f.handlers.subQuadPV();assert.equal(f.layers.me.mode,mode);f.frame();
    assert.deepEqual(f.a.ops,routed);
    assert.equal(f.frame(false,false),routed.length,'no separate quad preview on a skipped monitor frame');
    f.a.ops=['talk'];f.frame(true,true,true);assert.deepEqual(f.a.ops,['talk']);
    f.api.fadeOutput(f.aCtx,1);assert.deepEqual(f.a.ops,['black']);
    f.$('subLayout').onchange({target:{value:'quad'}});assert.equal(f.frame(),4);
    assert.deepEqual(f.a.ops,quad,'an explicitly selected quad mix still goes to air');
  }
  for(const auto of [false,true]){
    const f=fixture(true);f.layers.auxPG='';f.layers.auxPV='me';f.handlers.subQuadPV();
    assert.equal(f.frame(),6);assert.deepEqual(f.a.ops,['normal-PGM']);assert.deepEqual(f.b.ops,duo);assert.deepEqual(f.pv.ops,quad);
    f.api.take(auto);
    if(auto){assert.equal(f.layers.auxPG,'');f.api.tickBus(1)}
    assert.equal(f.layers.auxPG,'me');f.frame();assert.deepEqual(f.a.ops,duo);assert.deepEqual(f.a.labels,[]);
  }
  const f=fixture(true);f.layers.auxPG='';f.handlers.subQuadPV();
  assert.equal(f.frame(false,false),0);assert.equal(f.frame(),4);assert.deepEqual(f.a.ops,['normal-PGM']);
  f.layers.auxPG='still';f.frame();assert.deepEqual(f.a.ops,['still']);assert.deepEqual(f.pv.ops,quad);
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

test('Returning to Follow Style preserves the live desk and saved style pack across a fresh Stage open',async()=>{
  const data=new Map(),store={get length(){return data.size},key:i=>[...data.keys()][i],
    getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),rules=read('live-stage/rules.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  const baseRig=i=>({name:i===6?'側面手持':'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',
    keys:[{at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1,1,i,2,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  function open(){
    const nodes=new Map(),all=[],messages=[];let exported;
    function el(tag,text){const n={tag,textContent:text,children:[],options:[{}],value:'',disabled:false,style:{},after:noop,click:noop,add(x){this.options.push(x)},
      setAttribute:noop,replaceChildren(...v){this.children=v},replaceChild(x,o){this.children[this.children.indexOf(o)]=x;x.parentElement=this},append(...v){for(const x of v)if(x&&typeof x==='object')x.parentElement=this;this.children.push(...v)},close:noop,showModal:noop};all.push(n);return n}
    const $=id=>all.find(n=>n.id===id)||(nodes.has(id)?nodes.get(id):(nodes.set(id,el('div')),nodes.get(id)));
    const track={audio:{bpm:120},world:{scene:'tidal'},options:{}};
    const env={window:{},track,places:{tidal:'tidal'},typeChoices:[['auto']],wallChoices:[['auto']],lightChoices:[['auto']],blendChoices:[['auto']],
      Blob,setTimeout:noop,URL:{createObjectURL(b){exported=b;return 'blob:test'},revokeObjectURL:noop},
      ProShow:{catalog:{palette:[]}},editedStarts:false,liveLook:null,bus:{mode:'manual'},makeShow:noop,schedule:()=>[],layers:{index:0,fx:[{}]},syncWallControls:noop,resolveShowWall:noop,paintCues:noop,
      LiveLighting:{setOptions:noop},setMacro:noop,shotTemplate:baseRig,BASE_CAMS:6,copy:x=>JSON.parse(JSON.stringify(x)),baseRig,
      clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},localStorage:store,notice:s=>messages.push(s),
      reindexCameras:noop,remapShowCams:noop,release:noop,rebuildSources:noop,$,el,print:(id,s)=>{$(id).textContent=s},press:noop,fill:noop,
      on:(id,fn)=>{$(id).onclick=fn},invalidate:noop,session:{},params:new URLSearchParams(),confirm:()=>true};
    const src=read('live-stage/schema/live-stage-defaults.js')+part(director,'const styles={','function shotTemplate(')+
      part(director,'const baseline=','let opts=')+'let opts={...baseline},rigs=Array.from({length:6},(_,i)=>baseRig(i)),plan=[],initDone=true;'+
      part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
      part(desk,'const liveFieldKeys=','function changeView(')+editor.slice(editor.indexOf('const storePrefix='))+
      part(desk,"if(!params.has('demo'))restoreConfig();",' loadSignature();')+
      'initFields();initPacks();({config})';
    const api=vm.runInNewContext(src,env);
    const choose=(id,v)=>{const field=$('pref-'+id);field.value=v;field.onchange()};
    const load=async data=>{const file={size:1000,text:async()=>JSON.stringify(data)};await $('packFile').onchange({target:{files:[file],value:'x'}})};
    return {api,$,choose,load,messages,export:async()=>{$('export').onclick();return JSON.parse(await exported.text())}};
  }
  const first=open();
  first.choose('style','concert'); // An ordinary, already valid factory pace and time, independent of #1395.
  const authored=JSON.parse(JSON.stringify(first.api.config()));authored.rigs.push(baseRig(6));authored.opts.lyrics=false;
  await first.load(authored);assert.equal(first.api.config().rigs.length,7);
  first.choose('autoCut','wipe');assert.equal(first.api.config().opts.transition,'wipe');
  const witness=open();assert.equal(witness.api.config().rigs[6].name,'側面手持');assert.equal(witness.api.config().opts.lyrics,false);
  first.choose('autoCut','style');
  first.$('packName').value='場次';first.$('savePack').onclick();
  const reopened=open(),config=reopened.api.config();
  assert.deepEqual([config.rigs.length,config.rigs[6]?.name||null,config.opts.lyrics,config.opts.style],
    [7,'側面手持',false,'concert'],'fresh launch must use the saved desk, not factory cameras / visible lyrics');
  assert.equal(config.rigs[6].name,'側面手持');assert.equal(config.opts.lyrics,false);assert.equal(config.opts.style,'concert');
  assert.equal(config.opts.autoCut,'style');assert.equal(config.opts.transition,'mix');
  const saved=JSON.parse(data.get('livepv.switcher.demo.v1.user.場次'));
  assert.equal(saved.opts.transition,'mix');
  const exported=await first.export();assert.deepEqual(exported,saved);
  await reopened.load(exported);assert.equal(reopened.messages.at(-1),'已套用風格');
  // The director's real cold open remains a zero-length hard cut; mix is only its valid manual AUTO fallback.
  const planTransition=part(read('live-stage/show.js'),'let transition=opts.transition,length=0;','   const shot={');
  const cold=vm.runInNewContext(planTransition+';[transition,length]',{opts:config.opts,edit:null,arc:{part:'intro',partObj:{}},
    nextPart:null,nextStart:null,automatic:true,steady:false,lessFx:false,i:0,lastSpecialShot:0,specialCooldown:8,sp:{key:'concert'},
    track:{beat:.5},clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),specialMove:'coldOpen',sourceShots:{}});
  assert.deepEqual(Array.from(cold),['cut',0]);
  const legacy=JSON.parse(JSON.stringify(saved));legacy.opts.transition='cut';
  data.set('livepv.switcher.demo.v1.desk',JSON.stringify(legacy));
  const old=open();assert.equal(old.api.config().rigs[6].name,'側面手持');assert.equal(old.api.config().opts.transition,'mix');
  await old.load(legacy);assert.equal(old.api.config().opts.transition,'mix');assert.equal(old.api.config().opts.lyrics,false);
  // Genuine manual choices survive unchanged, including a hard-cut preference with an independently valid AUTO type.
  const manual=JSON.parse(JSON.stringify(saved));manual.opts.autoCut='cut';manual.opts.transition='wipe';
  await old.load(manual);assert.equal(old.api.config().opts.autoCut,'cut');assert.equal(old.api.config().opts.transition,'wipe');
  for(const mutate of [s=>{s.opts.autoCut='cut'},s=>{s.opts.style='ballad'},s=>{s.opts.style='not-a-style'},
    s=>{s.opts.transition='other'},s=>{s.version=1},s=>{s.rigs[6].keys[0].v[0]=50}]){
    const bad=JSON.parse(JSON.stringify(legacy));mutate(bad);const kept=JSON.stringify(old.api.config());
    await old.load(bad);assert.match(old.$('packMsg').textContent,/無法匯入/);assert.equal(JSON.stringify(old.api.config()),kept);
  }
  old.choose('style','ballad');old.choose('autoCut','wipe');old.choose('autoCut','style');
  assert.equal(old.api.config().opts.autoCut,'style');assert.equal(old.api.config().opts.transition,'mix');
  assert.equal(open().api.config().rigs[6].name,'側面手持');
});

test('Only confirmed loss of the native output renderer vetoes OBS entry, including a loss during the scene scan',async()=>{
  async function sidecar() {
    let ready,callbacks={},live='chat',duringScan=noop,frames=0,quits=0;
    const site='http://127.0.0.1:17420',windows=[],writes=[],events=[];
    class Window extends EventEmitter {
      constructor(){super();windows.push(this);
        this.webContents=Object.assign(new EventEmitter(),{mainFrame:{url:''},getURL:()=>this.webContents.mainFrame.url,
          postMessage:noop,setFrameRate:noop,startPainting:noop,setWindowOpenHandler:noop,isDestroyed:()=>false});
      }
      setPosition(){} setContentSize(){} isDestroyed(){return false}
      async loadURL(url){this.webContents.mainFrame.url=url;this.webContents.emit('did-finish-load')}
    }
    const app=Object.assign(new EventEmitter(),{commandLine:{appendSwitch:noop},getGPUFeatureStatus:()=>({}),quit:()=>quits++,
      whenReady:()=>({then(fn){ready=fn;return {catch:noop}}})});
    const ipc=Object.assign(new EventEmitter(),{handle:(k,fn)=>{callbacks[k]=fn},removeHandler:noop});
    const proc=Object.assign(new EventEmitter(),{env:{},connected:true,send:m=>events.push(m)});
    const session={defaultSession:{setPermissionRequestHandler:noop}};
    const native={sendPGM:()=>++frames,getStatus:()=>({framesSent:frames,errors:0,sourceCopyCompletedSequence:frames})};
    const quality={readAuto:()=>false,ownerTime:()=>0,hasBackup:()=>false};
    const deps={electron:{app,BrowserWindow:Window,ipcMain:ipc,session,MessageChannelMain:class{}},'node:path':path,
      'node:fs':{existsSync:()=>false},'node:net':{createServer:()=>({once:noop,listen:(_p,_h,cb)=>cb()})},
      './assets.cjs':{site,install:noop},'../spout/quality.cjs':quality,'../spout/paths.cjs':{nativeFile:()=> 'fixture'},fixture:native,
      './role-stability.cjs':{configureProfile:noop,settings:noop,RoleStability:class{state(){return {}}stop(){}}},
      './full-body.cjs':{sampler:()=>({})},'./recovery.cjs':{desktop:()=>({capture:noop,restore:noop,pending:()=>false})},
      './monitor-windows.cjs':{install:noop},'../obs/desk.cjs':require('../live-stage/integrations/obs/desk.cjs')};
    const mod={exports:{}};
    const ctx={process:proc,require:k=>{if(!(k in deps))throw Error('Unexpected fixture import: '+k);return deps[k]},
      module:mod,__dirname:'.',URL,performance,console,setTimeout:noop,clearTimeout:noop,setInterval:noop,clearInterval:noop};
    vm.runInNewContext(host('control-main.cjs'),ctx);
    deps['./control-main.cjs']=args=>{
      const obs=mod.exports(args);obs.last=Date.now();
      obs.client={isOpen:()=>true,request:async(cmd,q={})=>{
        if(cmd==='GetSceneList')return {scenes:['chat','stage'].map(id=>({sceneUuid:id,sceneName:id==='stage'?'聲嶼 Live Stage':'Chat'})),currentProgramSceneUuid:live};
        if(cmd==='GetInputList')return {inputs:[{inputKind:'spout_capture',inputName:'capture'}]};
        if(cmd==='GetInputSettings')return {inputSettings:{spoutsenders:'Elitesand Live Stage PGM'}};
        if(cmd==='GetSceneItemList'){const f=duringScan;duringScan=noop;f();return {sceneItems:q.sceneUuid==='stage'?[{inputKind:'spout_capture',sourceName:'capture',sceneItemEnabled:true}]:[]}}
        if(cmd==='SetCurrentProgramScene'){writes.push(q.sceneUuid);live=q.sceneUuid;return {}}
        if(cmd==='GetCurrentProgramScene')return {currentProgramSceneUuid:live};
        throw Error('Unexpected fixture request: '+cmd);
      }};return obs;
    };
    vm.runInNewContext(host('stage-gpu.cjs'),{...ctx});await ready();
    const [desk,output]=windows;
    const call=key=>callbacks['stage-controls']({sender:desk.webContents,senderFrame:desk.webContents.mainFrame},key);
    function paint(){output.webContents.emit('paint',{texture:{textureInfo:{codedSize:{width:1920,height:1080},handle:{ntHandle:1}},release:noop}})}
    function gone(win){win.webContents.emit('render-process-gone',{}, {reason:'crashed',exitCode:1})}
    return {call,desk,output,paint,gone,events,writes,quits:()=>quits,whenScanned:f=>{duringScan=f}};
  }
  const a=await sidecar();
  assert.match((await a.call('enter')).error,/開始輸出/);
  await a.call('startOutput');assert.match((await a.call('enter')).error,/第一幀/);
  a.paint();a.output.webContents.emit('unresponsive');
  assert.equal((await a.call('state')).obs.output,true);
  a.gone(a.output);assert.equal(a.quits(),0);
  const lost=(await a.call('state')).obs;
  assert.equal(lost.output,false);assert.match(lost.outputIssue,/輸出視窗已中斷/);
  assert.equal((await a.call('enter')).error,lost.outputIssue);assert.deepEqual(a.writes,[]);
  assert.ok(a.events.some(e=>e.event==='renderer-gone'&&e.data.target==='output'));
  const b=await sidecar();await b.call('startOutput');b.paint();
  b.whenScanned(()=>b.gone(b.output));
  assert.match((await b.call('enter')).error,/輸出視窗已中斷/);assert.deepEqual(b.writes,[]);
  const c=await sidecar();await c.call('startOutput');c.paint();await c.call('enter');
  c.gone(c.output);await c.call('return');assert.deepEqual(c.writes,['stage','chat']);
  c.gone(c.desk);assert.equal(c.quits(),1);
});

test('A lost Stage output has actionable translated guidance without sending a new scene or hiding Return',()=>{
  const hint='舞台輸出視窗已中斷。請先保留原場景，在不影響直播時重開導播台。',copies=new Set(),labels=new Set();
  for(const locale of [-1,0,1,2,3]){
    const nodes=new Map(),phrases={},actions=[];let update;
    const state={native:true,vts:{},obs:{connected:true,exists:true,stage:'stage',scene:'chat',canReturn:true}};
    const el=id=>{
      if(!nodes.has(id))nodes.set(id,{id,dataset:{},options:[],textContent:'',setAttribute:noop,
        classList:{toggle:noop},showModal(){this.open=true}});
      return nodes.get(id);
    };
    const document={body:{dataset:{}},getElementById:el};
    const t=s=>locale<0?s:(phrases[s]?.[locale]??s);
    const window={addEventListener:noop,StageHost:{active:true},StageLocale:{add:dict=>Object.assign(phrases,dict),write:(node,s)=>{node.textContent=t(s)}},
      StageControls:{getState:()=>state,subscribe:fn=>{update=fn;return noop},startOutput:()=>actions.push('start'),
        enterStage:()=>actions.push('enter'),returnScene:()=>actions.push('return')}};
    vm.runInNewContext(read('live-stage/lang-live.js'),{window});
    vm.runInNewContext(read('live-stage/live-settings.js'),{document,window,sessionStorage:{getItem:()=>null},localStorage:{getItem:()=>null}});
    Object.assign(state.obs,{outputRequested:true,output:false,outputIssue:hint,outputError:true});update(state);update(state);
    for(const id of ['liveWelcome','obsOutputHelp','obsEnterHint'])assert.equal(el(id).textContent,t(hint));
    assert.equal(el('obsOutput').textContent,t('輸出已中斷'));assert.equal(el('trialSend').textContent,t('輸出已中斷'));
    assert.equal(el('obsEnter').disabled,true);assert.equal(el('obsReturn').disabled,false);assert.deepEqual(actions,[]);
    copies.add(t(hint));labels.add(el('obsOutput').textContent);
  }
  assert.equal(copies.size,5);assert.equal(labels.size,5);
});

test('host offset at an exact lyric boundary keeps the real opening cue ahead of clipped earlier rows',async()=>{
  const ctx=vm.createContext({J:{ES_PACK:true,register(){}},window:{}});
  for(const lib of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('live-stage/engine/'+lib+'.js'),ctx);
  const plan=source=>ctx.LivePV.plan(source), plain=x=>JSON.parse(JSON.stringify(x));
  const beatmap={duration:18,bpm:120,energyRate:50,energy:Array(900).fill(130),beats:Array.from({length:36},(_,k)=>k/2)};
  const words=[{text:'現',start:0,duration:180},{text:'在',start:220,duration:450}];
  const old={time:0,text:'前句'},exact={time:400,text:'現在',duration:900,words},
    duet={time:400,text:'和聲'},later={time:3000,text:'下一句'};
  async function hostPacket(parsedLyrics,offset){
    const before=plain(parsedLyrics),wire=[],ui=new EventTarget();
    const track={id:'fixture',entryId:'entry',title:'測試曲',duration:18,parsedLyrics};
    const AppShared={state:{currentOffsetMs:offset},isPlaying:()=>true,getPlaybackRate:()=>.85,getPlaybackPositionMs:()=>5125};
    let status;
    const shell={liveStageSupported:true,liveStage:async()=>({phase:'waiting'}),sendStageClock:p=>wire.push(p),
      onLiveStageStatus:fn=>{status=fn;return noop;}};
    Object.assign(ui,{ElitesandShell:shell,AppShared,VKState:{getCurrentTrack:()=>track}});
    vm.runInNewContext(read('public/js/app-live-stage.js'),{window:ui,AppShared,document:{readyState:'loading'},
      AbortController,PinAuth:{fetchWithPin:async()=>({ok:true,json:async()=>({...beatmap,ok:true})})},
      SharedUtils:{parseLrcLyrics:()=>[]},setInterval:noop,clearInterval:noop,clearTimeout:noop,setTimeout:noop,console});
    status({phase:'waiting'});await wait();
    const packet=wire.find(p=>p.type==='track'),clock=wire.find(p=>p.type==='clock');
    assert.ok(packet);assert.equal(clock.time,5.125);assert.equal(clock.rate,.85);assert.equal(clock.playing,true);
    assert.deepEqual(plain(packet.source.beatmap),beatmap);assert.deepEqual(plain(parsedLyrics),before);
    return {rows:packet.source.lyrics,show:plan(packet.source)};
  }
  const base=[old,exact,duet,later];
  const p=await hostPacket(base,400);
  assert.deepEqual(plain(p.show.phrases.map(r=>[r.start,r.text])),[[0,'現在'],[2.6,'下一句']]);
  assert.deepEqual(plain(p.rows.map(r=>r.text)),['現在','和聲','前句','下一句']);
  assert.deepEqual(plain(p.show.phrases[0].words),words);assert.equal(p.show.phrases[0].aligned,true);
  const shuffled=await hostPacket([later,duet,old,exact],400);
  assert.deepEqual(plain(shuffled.show.phrases.map(r=>r.text)),['和聲','下一句']);
  assert.deepEqual(plain(shuffled.rows.map(r=>r.text)),['下一句','和聲','現在','前句']);
  for(const rows of [[old,{time:400,text:'   '},later],[old,{time:400,text:''},later]]){
    const x=await hostPacket(rows,400);
    assert.deepEqual(plain(x.show.phrases.map(r=>r.text)),['前句','下一句']);
  }
  for(const offset of [0,-400,500]){
    const x=await hostPacket(base,offset);
    assert.deepEqual(plain(x.rows.map(r=>r.text)),base.map(r=>r.text));
    assert.deepEqual(plain(x.rows.map(r=>r.time)),base.map(r=>Math.max(0,r.time-offset)));
  }
  const single=await hostPacket([old,later],400);
  assert.deepEqual(plain(single.show.phrases.map(r=>r.text)),['前句','下一句']);
  assert.equal((await hostPacket([],400)).show.musicOnly,true);
});

test('Selecting the real FLASH transition can round-trip the existing desk and exported style without losing cameras',async()=>{
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),rules=read('live-stage/rules.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const data=new Map(),key='livepv.switcher.demo.v1.desk',plain=x=>JSON.parse(JSON.stringify(x));
  const rig=i=>({name:i===6?'側面手持':'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',
    keys:[{at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1,1,i,2,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  function open(){
    const nodes=new Map(),all=[],notices=[];let exported;
    function el(tag,text){const n={tag,textContent:text,children:[],dataset:{},options:[{}],value:'',disabled:false,style:{},after:noop,click:noop,add(x){this.options.push(x)},
      setAttribute:noop,replaceChildren(...v){this.children=v},replaceChild(x,o){this.children[this.children.indexOf(o)]=x;x.parentElement=this},append(...v){for(const x of v)if(x&&typeof x==='object')x.parentElement=this;this.children.push(...v)},
      close:noop,showModal:noop};all.push(n);return n}
    const $=id=>all.find(n=>n.id===id)||(nodes.has(id)?nodes.get(id):(nodes.set(id,el('div')),nodes.get(id)));
    const track={audio:{bpm:120},world:{scene:'tidal'},options:{}},bus={mode:'manual',run:null};
    const env={window:{},track,bus,places:{tidal:'tidal'},typeChoices:[['auto']],wallChoices:[['auto']],lightChoices:[['auto']],blendChoices:[['auto']],
      Blob,setTimeout:noop,URL:{createObjectURL(b){exported=b;return 'blob:test'},revokeObjectURL:noop},
      ProShow:{catalog:{palette:[]}},editedStarts:false,liveLook:null,makeShow:noop,schedule:()=>[],layers:{index:0,fx:[{}]},syncWallControls:noop,resolveShowWall:noop,paintCues:noop,
      LiveLighting:{setOptions:noop},setMacro:noop,shotTemplate:rig,BASE_CAMS:6,copy:plain,rig,
      clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},
      localStorage:{get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
      notice:s=>notices.push(s),reindexCameras:noop,remapShowCams:noop,release:noop,rebuildSources:noop,$,el,print:(id,s)=>{$(id).textContent=s},press:noop,
      fill:(node,list)=>{node.options=list.map(([value,text])=>({value,text}))},
      on:(id,fn)=>{$(id).onclick=fn},invalidate:noop,takeover:()=>{bus.mode='manual'},session:{play:null},params:new URLSearchParams(),dirty:false,confirm:()=>true};
    const src=read('live-stage/schema/live-stage-defaults.js')+part(director,'const styles={','function shotTemplate(')+
      part(director,'const baseline=','let opts=')+'let opts={...baseline},rigs=Array.from({length:6},(_,i)=>rig(i)),plan=[],initDone=false;'+
      part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
      part(desk,'const liveFieldKeys=','function changeView(')+editor.slice(editor.indexOf('const storePrefix='))+
      'restoreConfig();initFields();initPacks();'+
      part(desk,' for(const [k,v] of Object.entries({...transitions,glyph:'," $('seconds').onchange=")+
      'syncControls();initDone=true;({config,validatePack,addRig(){rigs.push(rig(6))}})';
    const api=vm.runInNewContext(src,env);
    return {api,$,bus,notices,style:v=>{const field=$('pref-style');field.value=v;field.onchange()},
      button:k=>$('fx').children.find(b=>b.dataset.type===k).onclick(),
      opacity:v=>{const field=$('basicAlpha');field.value=String(v);field.oninput()},
      export:async()=>{$('export').onclick();return JSON.parse(await exported.text())},
      load:async pack=>{$('pack').onclick();await $('packFile').onchange({target:{files:[{size:1000,text:async()=>JSON.stringify(pack)}],value:'x'}})}};
  }
  const first=open();first.style('concert');first.api.addRig();first.opacity(61);
  first.button('flash');
  const saved=JSON.parse(data.get(key)),exported=await first.export();
  assert.deepEqual([saved.opts.autoCut,saved.opts.transition,first.bus.transition],['flash','flash','flash']);
  assert.deepEqual([saved.rigs.length,saved.opts.opacity],[7,61]);
  assert.deepEqual(exported,{version:saved.version,opts:saved.opts,rigs:saved.rigs});
  const fresh=open();
  assert.deepEqual([fresh.api.config().opts.autoCut,fresh.api.config().opts.transition,fresh.api.config().opts.opacity,fresh.api.config().rigs[6]?.name],
    ['flash','flash',61,'側面手持']);
  assert.ok(!fresh.notices.some(s=>s.includes('未能讀取')||s.includes('無法完整讀取')));
  assert.equal(first.api.validatePack({...plain(exported),version:1}).opts.autoCut,'flash');
  fresh.button('wipe');assert.equal(fresh.api.config().opts.autoCut,'wipe');
  await fresh.load(exported);
  assert.deepEqual(plain(fresh.api.config()),exported);
  // Each actual manual transition button already writes a supported style.
  for(const v of ['mix','flash','wipe','dip','dve']){
    fresh.button(v);const next=open();
    assert.equal(next.api.config().opts.autoCut,v);
    assert.equal(next.api.config().opts.transition,v);
    assert.equal(next.api.config().rigs.length,7);
  }
  // Glyph is a temporary bus-only transition. Do not permit it as a stored
  // autoCut or cast arbitrary values into a valid mode during import.
  fresh.button('mix');const before=data.get(key);fresh.bus.run={};fresh.button('flash');assert.equal(data.get(key),before);fresh.bus.run=null;fresh.button('glyph');
  assert.equal(fresh.bus.transition,'glyph');assert.equal(data.get(key),before);
  assert.equal(fresh.api.config().opts.autoCut,'mix');
  for(const invalid of [{autoCut:'glyph'},{autoCut:'other'},{transition:'glyph'},{transition:'cut'},{rate:.633},{opacity:101}]){
    const pack={...plain(exported),opts:{...exported.opts,...invalid}};
    assert.throws(()=>fresh.api.validatePack(pack),/風格檔格式或機位數值有誤/);
  }
  // The stored manual FLASH preference already routes through the real
  // schedule's explicit transition path, not through factory random choice.
  const formula=part(read('live-stage/show.js'),'let transition=opts.transition,length=0;','   const shot={');
  const real=vm.runInNewContext(formula+';[transition,length]',{opts:exported.opts,edit:null,duration:10});
  assert.deepEqual(Array.from(real),['flash',exported.opts.seconds]);
});
test('A recorded studio camera move keeps its phase and focus when a macro replays earlier or later',async()=>{
  const takes=read('live-stage/takes.js'),director=read('live-stage/director.js'),direction=read('live-stage/direction.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  const controls={rangeFrom:{value:10},rangeTo:{value:14},passLabel:{value:'Studio'}};
  const session={bank:[],capture:null,play:null,memo:new Map(),selected:0}, busRig=new Map(), bus={mode:'auto',pg:0,pv:0,level:0,transition:'mix',autoSrc:0,fade:0};
  const plan=[], layers={auxPG:'',auxPV:'',next:[true],me:{mode:'mix',src:[0,0]},fx:[]};
  const opts={place:'studio',pace:1,bounce:false},rigs=[{}],audio={ended:false,currentTime:10};
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,u)=>a+(b-a)*u;
  const ctx={session,bus,busRig,opts,rigs,layers,plan,audio,channels:[0],dispatch:{},world:{scene:'studio'},rad:Math.PI/180,
    clamp,mix,smooth:(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)},safeLens:p=>p,cameraCurves:{},
    window:{},atShot:()=>0,opacityOf:()=>0,macros:[],liveLook:null,showSeed:7,preparedLevel:-1,authored:[],
    lineOverrides:new Map(),copy:x=>JSON.parse(JSON.stringify(x)),rebuildSources:noop,reindexCameras:noop,
    makeShow:noop,release:noop,syncControls:noop,prepareLetters:noop,playSong:noop,invalidate:noop,
    cancelDispatch:noop,persistPass:noop,notice:noop,print:noop,takeTally:noop,
    pickPass:id=>{session.selected=id},$:id=>controls[id]};
  const api=vm.runInNewContext(part(direction,'function studioTake(','function cutTo(')+
    part(director,'function interp(','function railFrame(')+part(director,'function baseMotion(','// A 0.15')+
    part(read('live-stage/dispatch.js'),'function mountedFrame(','function cancelDispatch(')+
    part(director,'function poseFor(','const locks=')+part(director,'function programRig(','function makeShow(')+
    part(takes,'function saveSegment(','async function openTakes(')+part(takes,'function intern(','function pickPass(')+
    part(takes,'function loadLetters(','function takeTally(')+
    ';({studioTake,startPass,recordFrame,finishPass,saveSegment,playPass,setReplay,replayRig,phase,poseFor})',ctx);
  const studio=api.studioTake(0,'faces',10,4,2,true);
  plan.push({id:0,rig:studio,start:10,end:14,section:'verse',length:0});
  api.startPass();api.recordFrame(14);api.finishPass();
  assert.equal(session.bank.length,1);
  const original=session.bank[0];api.saveSegment();const macro=session.bank[0];
  assert.equal(macro.macro,true);assert.equal(macro.data,original.data);
  const source=original.data[original.events[0].rig][0],json=JSON.stringify(original);
  for(const [when,asMacro,from,to] of [[40,true,10,14],[2,true,10,14],[10,true,10,14],[10,false,10,14],[44,true,11,13]]){
    controls.rangeFrom.value=from;controls.rangeTo.value=to;
    session.selected=asMacro?0:1;audio.currentTime=when;
    await api.playPass(asMacro);
    const delta=when-from, active=busRig.get(0);
    assert.equal(session.play.take,asMacro?macro:original);
    assert.equal(active.cueClock.start,10+delta);
    assert.equal(active.cueClock.duration,4);
    if(delta)assert.ok(active.cueClock!==source.cueClock);
    else assert.equal(active,source);
    for(const dt of [0,.5,1,2,3,4].filter(d=>d<=to-from)){
      api.setReplay(when+dt);assert.equal(api.phase(active,when+dt),(from-10+dt)/4);
      const a=api.poseFor(active,when+dt,{}),b=api.poseFor(studio,from+dt,{});
      assert.equal(a.h,b.h);assert.equal(a.x,b.x);assert.equal(a.focusDist,b.focusDist);assert.equal(a.aperture,b.aperture);
    }
    api.setReplay(when+5);assert.equal(session.play,null);assert.equal(source.cueClock.start,10);assert.equal(JSON.stringify(original),json);
  }
  const spare={keys:[],seconds:4},clock={u:.1,dir:-1,at:12},take={start:10,end:14};
  assert.equal(api.replayRig(spare,0),spare);
  assert.equal(api.replayRig({...spare,clock},5).clock.at,17);assert.equal(clock.at,12);
  assert.equal(api.replayRig({...spare,take},5).take.start,15);assert.equal(take.start,10);
});
test('Putting the on-air camera on PVW preserves its running, reversed or held pose',()=>{
  const director=read('live-stage/director.js'),dispatchJs=read('live-stage/dispatch.js'),desk=read('live-stage/desk.js');
  function def(src,name){
    const start=src.indexOf('function '+name+'(');
    assert.notEqual(start,-1);const end=src.indexOf('\n}',start);
    assert.notEqual(end,-1);return src.slice(start,end+2);
  }
  const src=[...['interp','baseMotion','phase','snapshot','programRig','takeover','assignCamera','take','swapBuses','tickBus','release'].map(n=>def(director,n)),
    ...['mountedFrame','cancelDispatch','armCamera','onAirCamera','runIn','drive'].map(n=>def(dispatchJs,n)),def(desk,'rebuildSources')].join('\n');
  function fixture(trigger,dir=1,mode='manual'){
    const audio={currentTime:6},bus={pg:0,pv:1,mode,level:0,transition:'mix'},busRig=new Map(),ids=new Map();
    const node=()=>({dataset:{},children:[],append(...nodes){this.children.push(...nodes);for(const n of nodes)if(n.id)ids.set(n.id,n);},
      replaceChildren(){this.children=[];},getContext(){return {};},remove:noop});
    const $=id=>{if(!ids.has(id))ids.set(id,node());return ids.get(id);};
    const keys=[{at:0,v:[2,1,0,0,4,0,0]},{at:1000,v:[2,1,10,0,4,0,0]}];
    const rigs=[0,1,2].map(()=>({seconds:10,after:'hold',curve:'linear',trigger,preRoll:.5,keys}));
    const active={...rigs[0],clock:{u:.6,at:6,dir}};
    busRig.set(0,active);
    const layers={next:[true],fx:[{}],auxPG:'',auxPV:''};
    const q={audio,bus,busRig,rigs,layers,dispatch:{once:false},channels:[0,1,2],opts:{pace:1,transition:'mix',seconds:1},
      $: $,el:node,document:{querySelectorAll:()=>[]},smallFeeds:[],initDone:false,renameCameras:noop,refreshCamBank:noop,
      window:{},FlyDesk:{chosen:noop,finish:noop,reset:noop,state:{}},cameraCurves:{},nowSec:()=>audio.currentTime,
      finishLayers:()=>layers.next[0],follow:noop,resetManualLayers:noop,atShot:()=>0,plan:[{id:0,rig:active},{id:1,rig:rigs[1]}],
      clamp:(v,l=0,h=1)=>Math.max(l,Math.min(h,v)),mix:(a,b,t)=>a+(b-a)*t,rad:Math.PI/180,dirty:false,invalidate:noop};
    vm.runInNewContext(src,q);q.rebuildSources();
    return {q,active,click:(id,shiftKey=false)=>$(id).onclick({shiftKey}),angle:(i,t)=>q.snapshot(q.programRig(i,t),t).yaw};
  }
  for(const tr of ['pre','take','song'])for(const motion of [1,0,-1]){
    const {q,click,active,angle}=fixture(tr,motion);
    assert.equal(angle(0,6),6);click('pv0');
    assert.deepEqual([q.bus.pg,q.bus.pv],[0,0]);assert.equal(q.programRig(0,6),active);
    assert.equal(angle(0,6),6);assert.equal(angle(0,7),6+motion);
    click('cam2');assert.deepEqual([q.bus.pg,q.bus.pv],[0,2]);
    assert.equal(q.programRig(0,6),active);
    if(tr!=='song')assert.equal(q.programRig(2,6).clock.dir,0);
    q.drive(0,'home');assert.equal(angle(0,6),0,'explicit HOME remains available');
  }
  const auto=fixture('pre',1,'auto');auto.click('cam0');
  assert.equal(auto.q.bus.mode,'manual');assert.equal(auto.q.programRig(0,6),auto.active);
  auto.q.layers.next[0]=false;auto.q.take(false);assert.equal(auto.q.programRig(0,6),auto.active,'KEY-only CUT preserves the background');
  auto.q.release();assert.equal(auto.q.bus.mode,'auto');assert.equal(auto.q.busRig.size,0);
  for(const tr of ['pre','take']){
    const {q,click}=fixture(tr);q.rigs[0].park=true;click('pv2');q.take(true);
    assert.equal(q.bus.pg,0);assert.equal(q.busRig.get(2).clock.dir,1,'selected off-air camera rolls for AUTO');
    q.audio.currentTime=8;q.tickBus(8);
    assert.deepEqual([q.bus.pg,q.bus.pv],[2,0]);assert.equal(q.busRig.get(0).clock.dir,0,'outgoing camera parks');
    click('pg1',true);assert.equal(q.bus.pg,1,'explicit PGM cut still works');
  }
});
test('Timeline to single-shot editor preserves hosted manual output without seeking the main clock',()=>{
  const timeline=read('live-stage/timeline.js'),score=read('live-stage/score.js'),director=read('live-stage/director.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  const actions=[part(timeline,' function seek(t){',' function center('),
    part(timeline,' function locateTime(t,locate=false){',' function capture('),
    part(score,'function setMacro(k){','function sceneIntent('),
    part(director,'function release(){','function setManualLevel('),
    part(timeline," on('tlToScore',"," on('tlClose',"),
    ';({locateTime})'].join('\n');
  for(const hosted of [true,false])for(const manual of [true,false])for(const same of [false,true]){
    const shots=[{start:0,end:5},{start:5,end:10}],index=0;
    let time=same?2:7,closes=0,opens=0,resets=0,command;
    const seeks=[],picks=[],audio={get currentTime(){return time;},set currentTime(v){seeks.push(v);if(!hosted)time=v;}};
    const bus={mode:manual?'manual':'auto',locked:manual,frozen:manual,key:manual,level:manual ? .33 : 0};
    const macro=manual?{}:null,rigs=new Map([[0,{}]]);
    const q={window:hosted?{StageHost:{active:true}}:{},index,shot:()=>shots[index],distance:s=>s.end-s.start,
      atShot:t=>t<5?0:1,duration:10,clamp:(x,lo,hi)=>Math.max(lo,Math.min(hi,x)),audio,bus,liveLook:macro,
      panel:{close(){closes++;}},$:k=>k==='score'?{click(){opens++;}}:{children:[]},
      on:(id,fn)=>{if(id==='tlToScore')q.toScore=fn;},chooseCue:(n,jump)=>picks.push([n,jump]),invalidate:noop,
      FlyDesk:{reset(){resets++;}},dispatch:{},cancelDispatch:noop,resetManualLayers:noop,busRig:rigs,follow:noop,
      deskHasSong:()=>true,deskSending:false,selectShot:noop,deskCommand:(cmd,t)=>{command=[cmd,t];}};
    const api=vm.runInNewContext(actions,q);
    q.toScore();
    assert.equal(closes,1);assert.equal(opens,1);assert.deepEqual(picks,[[0,false]]);
    assert.equal(command,undefined,'editor navigation is not a main-panel command');
    const audition=!hosted&&!same,release=audition&&manual;
    assert.deepEqual(seeks,audition?[1.9]:[]);
    assert.equal(time,audition?1.9:same?2:7);
    assert.equal(resets,release?1:0);assert.equal(rigs.size,release?0:1);
    assert.equal(bus.mode,manual&&!release?'manual':'auto');
    assert.equal(bus.locked,manual&&!release);assert.equal(bus.frozen,manual&&!release);assert.equal(bus.key,manual&&!release);
    assert.equal(bus.level,manual&&!release ? .33 : 0);assert.equal(q.liveLook,release?null:macro);
    if(hosted){api.locateTime(3);assert.deepEqual(command,['seek',3]);}
  }
});
test('Renaming a built-in camera preserves automatic direction after saving and reopening its settings',()=>{
  const editor=read('live-stage/editor.js'), bank=read('live-stage/bank.js'), direction=read('live-stage/direction.js');
  const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  const logic=[
    section(editor,'function touchDraft(){','function insertFrame('),
    section(editor,'function cameraTitle(){','window.addEventListener('),
    section(editor,'function switchDraft(rig){','function beginTest('),
    section(editor," $('camTitle').oninput="," $('position').oninput="),
    section(editor," for(const [id,prop] of [['curve'"," on('testCam',"),
    section(editor,'function config(includeLive=false){','function persist(){'),
    section(bank,'function saveCamera(){','function removeCamera(){'),
    direction.slice(direction.indexOf('function finishDirection(list){')),
  ].join('\n');
  for(const check of ['label','blank','edited','extra','curve']){
    const r=JSON.parse(vm.runInNewContext(`(()=>{
      const ui={},$=id=>ui[id]??={},copy=x=>JSON.parse(JSON.stringify(x)),pathCache=new WeakMap(),busRig=new Map();
      const names=Array.from({length:7},(_,i)=>'CAM'+(i+1)),BASE_CAMS=6,MAX_CAMS=12,DEFAULT_DIRECTOR_RULES={profiles:{}};
      const shotTemplate=i=>({name:names[i],choice:'base',curve:'smooth',after:'ping',seconds:5,edited:false,keys:[{at:0,v:[1,1,1,1,1,1,1]}]});
      let rigs=names.map((_,i)=>shotTemplate(i)),editedIndex=check==='extra'?6:0,draft,changed=false,edDirty=false;
      if(check==='edited')rigs[editedIndex].edited=true;
      const endTest=()=>{},setTime=()=>{},showCameraActions=()=>{},checkpoint=()=>{},commitCameras=()=>{},notice=()=>{},camLabel=()=>'';
      const freshCamera=shotTemplate,fields=[],motionNames={base:'base'},cameraCurves={smooth:1,linear:1},mounts={free:1};
      const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),limitAxis=x=>x,switchTimes=[.8],transitions={mix:'Mix'};
      const baseline={seconds:.8,transition:'mix',lyricLayout:'full',keySrc:0,ledSrc:0,wallSrc:0,opacity:33,roam:'auto'},opts={...baseline};
      const track={world:{scene:'studio',seed:1}},showSeed=0,arenaEnabled=()=>false,sourceCapabilitiesFor=()=>({});
      const DIRECTOR_RULES={constraints:{}},quickTweaks={},activeStylePersonality=()=>({key:'minimal'}),dice=()=>()=>.5;
      const formationTakes=()=>new Set(),directorRuleFor=()=>({}),studioTake=()=>({...shotTemplate(0),choice:'studioAuto'}),compositions={};
      const roleAt=()=>'halves',hardCutMinFor=()=>0,window={};
      ${logic}
      const pass=()=>finishDirection([{id:editedIndex,start:0,end:5,role:'halves',rig:copy(rigs[editedIndex])}])[0].rig.choice;
      const label=value=>$('camTitle').oninput({target:{value}});
      setEditCam(editedIndex);label('discard');setEditCam(editedIndex);const cancelled=draft.name;
      edDirty=false;label(check==='blank'?'   ':'Close');
      if(check==='curve')$('curve').onchange({target:{value:'linear'}});
      const dirty=[changed,edDirty];saveCamera();
      const first=pass();
      rigs=validatePack(JSON.parse(JSON.stringify(config()))).rigs;
      setEditCam(editedIndex);
      return JSON.stringify({first,next:pass(),dirty,name:draft.name,custom:!!draft.customName,edited:draft.edited,cancelled,curve:draft.curve})
    })()`,{check}));
    const fixed=['edited','extra','curve'].includes(check), physical=check==='extra'?'CAM7':'CAM1';
    assert.equal(r.first,fixed?'base':'studioAuto');assert.equal(r.next,r.first);
    assert.equal(r.name,check==='blank'?physical:'Close');assert.equal(r.custom,check!=='blank');
    assert.equal(r.edited,fixed);assert.equal(r.cancelled,physical);assert.deepEqual(r.dirty,[true,true]);
    assert.equal(r.curve,check==='curve'?'linear':'smooth');
  }
});
test('Space on a focused timeline button does not issue a second command to live playback',async()=>{
  const timeline=read('live-stage/timeline.js'),desk=read('live-stage/desk.js'),hostUI=new EventTarget(),stage=new EventTarget();
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  let playing=true,selected=false,receive,observe,wire=[],changes=[],request=0;
  const child=Object.assign(new EventEmitter(),{connected:true,pid:511,send:(p,cb)=>{wire.push(p);cb()},kill:noop});
  const ctl=createLiveStage({app:{isPackaged:true},platform:'win32',start:()=>child,notify:p=>observe(p),focusPanel:noop});
  const AppShared={state:{},isPlaying:()=>playing,requestPlayback:v=>{changes.push(v);playing=v}};
  const VKState={getCurrentTrack:()=>selected?{id:'A'}:null};
  hostUI.ElitesandShell={liveStageSupported:true,liveStage:async()=>ctl.state(),onLiveStageStatus(fn){observe=fn;return noop},sendStageClock:p=>ctl.forward(p)};
  Object.assign(hostUI,{AppShared,VKState});
  vm.runInNewContext(read('public/js/app-live-stage.js'),{window:hostUI,AppShared,VKState,setInterval:noop,clearInterval:noop,
    setTimeout:noop,clearTimeout:noop,document:{readyState:'loading',querySelector:()=>({click:()=>changes.push('select')})}});
  ctl.open();child.emit('message',{type:'ready'});selected=true;
  stage.StageGpu={onPlayback(fn){receive=fn},transport:async action=>{
    child.emit('message',{type:'transport',action,request:++request});return wire.at(-1);
  }};
  vm.runInNewContext(host('client.js'),{window:stage,setInterval:noop,location:{reload:noop},performance,CustomEvent,EventTarget});
  receive({type:'track',version:'V',source:{beatmap:{duration:100}}});
  const panel={close(){this.closed=true}},nodes=new Map(),node=(id,tag='button')=>{
    if(!nodes.has(id))nodes.set(id,{id,matches:s=>s.split(',').includes(tag),closest:s=>s.split(',').includes(tag)?nodes.get(id):null,
      click(){this.onclick?.()}});
    return nodes.get(id);
  };
  const env={window:stage,panel,audio:stage.StageHost.audio,notice:noop,paintPlayer:noop,$:node,on:(id,fn)=>{node(id).onclick=fn},press:(id,v)=>{node(id).pressed=v}};
  vm.runInNewContext('let followTime=false,snap=true,deskSending=false;'+part(desk,'function deskHasSong(){','function paintPlayer(){')+
    part(desk,'async function deskCommand(','function fullscreen(){')+
    ['tlPlay','tlClose','tlSnap'].map(id=>part(timeline,"on('"+id+"'",'\n')).join('\n')+
    part(timeline,'panel.onkeydown=e=>{'," on('timeline'"),env);
  async function space(target,repeat=false){
    const e={target,code:'Space',repeat,preventDefault(){this.defaultPrevented=true}};
    panel.onkeydown(e);
    // A real button gets its native activation on keyup only when keydown was not consumed.
    if(!repeat&&!e.defaultPrevented&&target.closest('button'))target.click();await wait();return !!e.defaultPrevented;
  }
  const sync=()=>receive({type:'clock',version:'V',playing,time:5,rate:1,sentAt:Date.now()});
  async function enter(target){
    const e={target,code:'Enter',preventDefault(){this.defaultPrevented=true}};
    panel.onkeydown(e);assert.ok(!e.defaultPrevented);target.click();await wait();
  }
  sync();const consumed=await space(node('tlClose'));
  assert.deepEqual({consumed,closed:!!panel.closed,mainPlayback:changes.slice()},{consumed:false,closed:true,mainPlayback:[]});
  assert.equal(await space(node('tlSnap')),false);assert.equal(node('tlSnap').pressed,false);assert.deepEqual(changes,[]);
  await enter(node('tlSnap'));assert.equal(node('tlSnap').pressed,true);assert.deepEqual(changes,[]);
  assert.equal(await space(node('tlPlay')),false);assert.deepEqual(changes,[false]);sync();
  assert.equal(await space(node('sheet','div')),true);assert.deepEqual(changes,[false,true]);sync();
  assert.equal(await space(node('sheet','div'),true),true);assert.equal(await space(node('input','input')),false);assert.deepEqual(changes,[false,true]);
  selected=false;receive({type:'wait',idle:true});assert.equal(await space(node('tlSnap')),false);assert.deepEqual(changes,[false,true]);
  assert.equal(await space(node('sheet','div')),true);assert.deepEqual(changes,[false,true,'select']);
  const close=ctl.close();child.emit('exit',0);await close;
});
test('Desk transition seconds recompile the automatic programme and survive restart without committing PVW memories',()=>{
  const src=name=>read('live-stage/'+name+'.js');
  const section=(text,a,b)=>{const i=text.indexOf(a),j=text.indexOf(b,i);assert.ok(i>=0&&j>i);return text.slice(i,j);};
  const fly=src('fly-desk'),desk=src('desk'),dir=src('director'),edit=src('editor'),theatre=src('engine/theatre');
  assert.ok(desk.indexOf('initPanel();')<desk.indexOf('FlyDesk.init();'));
  const storage=new Map(),ui=new Map(),buttons=[];
  const $=id=>{if(!ui.has(id))ui.set(id,{options:[{}],append:b=>buttons.push(b)});return ui.get(id);};
  const data={window:{},$,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    params:new URLSearchParams(),
    el:(tag,text)=>({textContent:text,dataset:{}}),print:noop,press:noop,update:noop,invalidate:noop,
    sourceCapabilitiesFor:()=>({allowDoubleExposure:false}),LiveLighting:{setOptions:noop},paintCues:noop,syncWallControls:noop,DEFAULT_DIRECTOR_RULES:{profiles:{}},
    opts:{seconds:.5,transition:'mix',typeStyle:'mask',autoCut:'mix',lyricLayout:'full',ledSrc:0,wallSrc:0,keySrc:0,opacity:100},
    track:{musicOnly:true,world:{scene:'shore'},audio:{bpm:120}},bus:{mode:'auto',level:0,pg:0,pv:1},state:{pending:null},
    session:{play:null},fields:[],widgets:{},liveFieldKeys:[],paletteChoices:[['auto','auto']],initDone:true,
    channels:[0,1],dirty:false,BASE_CAMS:6,MAX_CAMS:12,transitions:{mix:'MIX'},switchTimes:[.15,.5,1.5,2.4,4,6,8],
    motionNames:{wide:'wide'},cameraCurves:{ease:1},mounts:{},limitAxis:x=>x,reindexCameras:noop,
    copy:x=>JSON.parse(JSON.stringify(x)),notices:[],notice:msg=>data.notices.push(msg)};
  data.baseline={...data.opts};data.FlyDesk={state:data.state};data.layers={next:[false],index:0,fx:[{}]};
  data.nowSec=()=>7;data.takeover=noop;let cuts=0;data.swapBuses=()=>{cuts++;};
  data.rigs=Array.from({length:6},(_,i)=>({name:'CAM'+i,choice:'wide',curve:'ease',after:'hold',seconds:6,keys:[{at:0,v:[1,1,0,0,3,0,0]}]}));
  data.shotTemplate=i=>data.copy(data.rigs[i]);
  let schedules=0;
  data.storyCameras=()=>{schedules++;return [{id:0,start:0,end:16},{id:1,start:16,end:32}];};
  data.waiting=()=>!data.bus.level&&!data.bus.run;
  const ctx=vm.createContext(data),run=s=>vm.runInContext(s,ctx);
  run(theatre.split('\n').find(l=>l.startsWith('const clamp='))+'\n'+theatre.split('\n').find(l=>l.startsWith('function smooth(')));
  run(section(dir,'function schedule()','function programRig(')+section(dir,'function atShot(','function takeover('));
  run(section(edit,'const storePrefix=','function applyPack(')+section(desk,'let styleDurationOption=null;','function changeView('));
  run(section(dir,'function take(auto)','function keyMacro()'));
  run('let plan=schedule();');
  run(desk.split('\n').find(l=>l.includes("$('seconds').onchange=")));
  run(section(fly,"   $('fx').after", '   const keys=').split('\n').slice(1).join('\n')+
    section(fly,"   $('buses').querySelector","   $('play').title").split('\n').slice(1).join('\n'));
  const duration=v=>{$('seconds').value=String(v);$('seconds').onchange();};
  const saved=()=>JSON.parse(storage.get('livepv.switcher.demo.v1.desk')).opts.seconds;
  const length=()=>run('plan[0].length');
  run('persist();');duration(4);
  assert.equal(length(),4);assert.equal(saved(),4);assert.equal(schedules,2);
  run('follow(15)');assert.equal(data.bus.level,.84375);data.bus.level=0;
  run('opts.seconds=.5;restoreConfig()');assert.equal(data.opts.seconds,4);assert.deepEqual(data.notices,[]);
  for(const [i,n] of [.15,.5,1.5].entries()){buttons[i].onclick();assert.equal(length(),n);assert.equal(saved(),n);}
  const count=schedules,stored=storage.get('livepv.switcher.demo.v1.desk');
  data.state.pending={settings:{seconds:.5}};duration(4);assert.equal(data.state.pending.settings.seconds,4);
  buttons[0].onclick();assert.equal(data.state.pending.settings.seconds,.15);assert.equal(data.opts.seconds,1.5);
  assert.equal(length(),1.5);assert.equal(schedules,count);assert.equal(storage.get('livepv.switcher.demo.v1.desk'),stored);
  run('take(true)');assert.equal(data.bus.run.duration,.15);data.bus.run=null;
  data.state.pending=null;run('take(false)');assert.equal(cuts,1);
  run('take(true)');const active=data.bus.run;assert.equal(active.duration,1.5);
  buttons[0].onclick();assert.equal(schedules,count);
  duration(2.4);assert.equal(data.bus.run,active);assert.equal(active.duration,1.5);assert.equal(length(),2.4);assert.equal(saved(),2.4);
});

test('Factory director styles round-trip with custom cameras through desk storage and style packs',()=>{
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),rules=read('live-stage/rules.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  const nop=()=>{},data=new Map(),messages=[];
  const baseRig=i=>({name:i===6?'自訂側機':'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',
    keys:[{at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1,1,i,2,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  const seed=()=>Array.from({length:7},(_,i)=>baseRig(i)),track={audio:{bpm:100},world:{scene:'tidal'}};
  const ctx={window:{},track,places:{tidal:'tidal'},typeChoices:[['auto']],wallChoices:[['auto']],lightChoices:[['auto']],
    blendChoices:[['auto']],ProShow:{catalog:{palette:[]}},editedStarts:false,liveLook:null,bus:{mode:'auto'},makeShow:nop,
    syncControls:nop,invalidate:nop,shotTemplate:baseRig,BASE_CAMS:6,copy:x=>JSON.parse(JSON.stringify(x)),seed,
    clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},notice:s=>messages.push(s),
    reindexCameras:nop,remapShowCams:nop,release:nop,rebuildSources:nop,$:()=>({close:nop})};
  const src=read('live-stage/schema/live-stage-defaults.js')+part(director,'const styles={','function shotTemplate(')+
    part(director,'const baseline=','let opts=')+'let opts={...baseline},rigs=seed();'+
    part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
    part(desk,'const paletteChoices=','const widgets=')+part(desk,'function pref(','function syncControls(')+
    part(editor,'const storePrefix=','function initPacks()')+
    ';({pref,config,persist,restoreConfig,applyPack,validatePack,styles:Object.keys(styles),reset(){opts={...baseline};rigs=seed().slice(0,6)}})';
  const api=vm.runInNewContext(src,ctx);
  for(const style of [...api.styles,'auto']){
    track.world.scene=style==='auto'&&data.size?'studio':'tidal';
    api.pref('style',style);api.persist();
    const exported=JSON.stringify(api.config(true)),expected=JSON.parse(exported);
    api.reset();api.restoreConfig();
    assert.equal(api.config().rigs.length,7,style+' desk restore');
    assert.deepEqual(JSON.parse(JSON.stringify(api.config())),expected);
    api.reset();api.applyPack(JSON.parse(exported));
    assert.deepEqual(JSON.parse(JSON.stringify(api.config())),expected);
    assert.equal(expected.rigs[6].name,'自訂側機');
  }
  assert.ok(!messages.some(s=>s.includes('未能讀取')));
  const before=JSON.stringify(api.config()),reject=alter=>{
    const bad=JSON.parse(before);alter(bad);let failed=false;
    try{api.applyPack(bad)}catch{failed=true}
    assert.equal(failed,true);assert.equal(JSON.stringify(api.config()),before);
  };
  for(const [k,v] of [['pace',.861],['pace','.86'],['seconds',1.41],['seconds','1.4'],['rate',.633],['transition','other']])
    reject(bad=>{bad.opts[k]=v});
  reject(bad=>{bad.rigs[6].keys[0].v[2]=100;});
});

test('The desk reset can persist its own baseline motion speed and restore every camera on reopen',()=>{
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),rules=read('live-stage/rules.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const data=new Map(),key='livepv.switcher.demo.v1.desk',rig=i=>({name:i===6?'自訂側機':'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',
    keys:[{at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1,1,i,2,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  const plain=x=>JSON.parse(JSON.stringify(x));
  function open(){
    const nodes=new Map(),all=[],messages=[];
    function el(tag,text){const n={tag,textContent:text,children:[],options:[{}],value:'',disabled:false,style:{},after:noop,setAttribute:noop,
      replaceChild(x,o){this.children[this.children.indexOf(o)]=x;x.parentElement=this},add(x){this.options.push(x)},append(...v){v.forEach(x=>{if(x&&typeof x==='object')x.parentElement=this;this.children.push(x)})},close:noop};all.push(n);return n}
    const $=id=>all.find(n=>n.id===id)||(nodes.has(id)?nodes.get(id):(nodes.set(id,el('div')),nodes.get(id)));
    const env={window:{},track:{audio:{bpm:120},world:{scene:'tidal'},options:{}},places:{tidal:'tidal'},
      typeChoices:[['auto']],wallChoices:[['auto']],lightChoices:[['auto']],blendChoices:[['auto']],ProShow:{catalog:{palette:[]}},
      editedStarts:false,liveLook:null,bus:{mode:'manual'},makeShow:noop,schedule:()=>[],rebuildSources:noop,layers:{index:0,fx:[{}]},wallFocus:{active:false},syncWallControls:noop,resolveShowWall:noop,paintCues:noop,
      LiveLighting:{setOptions:noop},setMacro:noop,shotTemplate:rig,BASE_CAMS:6,copy:plain,rig,
      clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},
      localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},notice:s=>messages.push(s),
      reindexCameras:noop,remapShowCams:noop,release:noop,$,el,print:(id,s)=>{$(id).textContent=s},press:noop,fill:noop,
      on:(id,fn)=>{$(id).onclick=fn},invalidate:noop,session:{play:null},params:new URLSearchParams(),dirty:false,confirm:()=>false};
    const src=read('live-stage/schema/live-stage-defaults.js')+part(director,'const styles={','function shotTemplate(')+
      part(director,'const baseline=','let opts=')+'let opts={...baseline},rigs=Array.from({length:6},(_,i)=>rig(i)),plan=[],initDone=false;'+
      part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
      part(desk,'const liveFieldKeys=','function changeView(')+part(editor,'const storePrefix=','function initPacks(')+
      part(desk," on('reset',()=>{"," on('resume',")+
      'restoreConfig();initFields();syncControls();initDone=true;({config,validatePack,persist,applyPack,addRig(){rigs.push(rig(6))},pace:()=>baseline.pace})';
    const api=vm.runInNewContext(src,env);
    return {api,messages,$,reset:()=>$('reset').onclick(),style:v=>{const node=$('pref-style');node.value=v;node.onchange()},opacity:v=>{const node=$('basicAlpha');node.value=String(v);node.oninput()}};
  }
  const first=open();first.style('concert');first.api.addRig();first.opacity(72);
  // Actual reset button (not an artificial variable reset to prepare a restore).
  first.reset();first.opacity(61);
  const baselinePack=JSON.parse(data.get(key));assert.equal(baselinePack.opts.pace,first.api.pace());
  assert.equal(baselinePack.opts.pace,.88);assert.equal(baselinePack.opts.opacity,61);assert.equal(baselinePack.rigs.length,7);
  const reopened=open();
  assert.equal(reopened.api.config().opts.pace,.88);
  assert.equal(reopened.api.config().opts.opacity,61);
  assert.equal(reopened.api.config().rigs[6].name,'自訂側機');
  assert.deepEqual(plain(reopened.api.config()),{version:baselinePack.version,opts:baselinePack.opts,rigs:baselinePack.rigs});
  assert.ok(!reopened.messages.some(s=>s.includes('未能讀取')||s.includes('無法完整讀取')));
  // The same legitimate factory speed is valid in explicitly exported/imported
  // v1/v2 profiles. No general numeric range is added by the validation change.
  for(const version of [1,2]){
    const pack={...plain(baselinePack),version};
    assert.equal(reopened.api.validatePack(pack).opts.pace,.88);
    reopened.api.applyPack(pack);assert.equal(reopened.api.config().opts.opacity,61);
  }
  for(const [i,v] of [.45,.72,1,1.36].entries()){
    // Existing visible manual speed controls are still valid.
    reopened.$('pref-pace').children[i].onclick();
    const visible=JSON.parse(data.get(key));assert.equal(visible.opts.pace,v);
    assert.equal(open().api.config().opts.pace,v);
  }
  reopened.style('lyricpv');reopened.opacity(66);
  const lyric=JSON.parse(data.get(key));assert.equal(lyric.opts.pace,.86);
  const lyricReload=open();assert.deepEqual([lyricReload.api.config().opts.pace,lyricReload.api.config().opts.opacity,lyricReload.api.config().rigs.length],[.86,66,7]);
  assert.equal(lyricReload.api.config().opts.seconds,1);
  assert.equal(lyricReload.$('seconds').value,'1');
  assert.equal(lyricReload.$('seconds').options.find(o=>o.value==='1')?.disabled,true);
  for(const invalid of [.89,.881,.861,0,4,Infinity,NaN,'.88',null]){
    assert.throws(()=>reopened.api.validatePack({...plain(baselinePack),opts:{...baselinePack.opts,pace:invalid}}),/風格檔格式或機位數值有誤/);
  }
  for(const invalid of [{rate:.63},{seconds:.89},{transition:'other'},{opacity:101}]){
    assert.throws(()=>reopened.api.validatePack({...plain(baselinePack),opts:{...baselinePack.opts,...invalid}}),/風格檔格式或機位數值有誤/);
  }
});

function stageDurationFixture(){
  const pending=[];let callback=null,observing=false,attributeFilter=[],body;
  const emit=(target,type,other={})=>{if(observing&&target.isConnected&&(type!=='attributes'||attributeFilter.includes(other.attributeName)))pending.push({type,target,...other})};
  class TextNode{
    constructor(s){this.nodeType=3;this._data=String(s);this.parentElement=null}
    get data(){return this._data}set data(s){this._data=String(s);emit(this,'characterData')}
    get isConnected(){return !!this.parentElement?.isConnected}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get textContent(){return this.data}
  }
  class Element{
    constructor(tag,text){
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.dataset={};this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
      if(text!=null)this.append(new TextNode(text))
    }
    get className(){return this.getAttribute('class')||''}set className(s){this.setAttribute('class',s)}
    get title(){return this.getAttribute('title')||''}set title(s){this.setAttribute('title',s)}
    get options(){return this.children.filter(n=>n.tagName==='OPTION')}
    get text(){return this.textContent}set text(s){this.textContent=s}
    get value(){return this.tagName==='SELECT'?this.options.find(o=>o.value===this._value)?.value||'':this._value}
    set value(s){this._value=String(s)}
    get selectedOptions(){return this.options.filter(n=>n.value===this.value)}
    get previousSibling(){return this.parentElement?.childNodes[this.parentElement.childNodes.indexOf(this)-1]||null}
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){this.append(n)}
    before(...nodes){const p=this.parentElement;if(!p)return;let i=p.childNodes.indexOf(this);for(const n of nodes){n.remove?.();n.parentElement=p;p.childNodes.splice(i++,0,n)}emit(p,'childList',{addedNodes:nodes})}
    remove(){const p=this.parentElement;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
    addEventListener(){}
    getBoundingClientRect(){return {left:0,right:200,bottom:200,top:20,width:200,height:50}}
    showPopover(){this.popOpen=true} hidePopover(){this.popOpen=false}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);const nodes=n.tagName==='#FRAGMENT'?[...n.children]:[n];for(const child of nodes)child.remove();this.childNodes.splice(i,0,...nodes);for(const child of nodes)child.parentElement=this;emit(this,'childList',{addedNodes:nodes})}
    after(...nodes){const p=this.parentElement;if(!p)return;const i=p.childNodes.indexOf(this)+1;p.childNodes.splice(i,0,...nodes);nodes.forEach(n=>n.parentElement=p);emit(p,'childList',{addedNodes:nodes})}
    prepend(...nodes){for(const n of nodes)n.remove?.();this.childNodes.unshift(...nodes);nodes.forEach(n=>n.parentElement=this);emit(this,'childList',{addedNodes:nodes})}
    removeAttribute(k){this.attrs.delete(k);emit(this,'attributes',{attributeName:k})}
    getContext(){return {drawImage:noop}}
    scrollIntoView(){} focus(){} select(){}
    querySelectorAll(selector){const out=[];for(const n of this.children){if(n.matches(selector))out.push(n);out.push(...n.querySelectorAll(selector))}return out}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null}
    set innerHTML(markup){
      // The two trusted production panels use plain static HTML. Represent their
      // element tree, text and attributes; this is not a browser parsing test.
      this.replaceChildren();const stack=[this],voids=new Set(['INPUT','BR','HR','IMG','META','LINK']);
      for(const token of markup.match(/<[^>]+>|[^<]+/g)||[]){
        if(token.startsWith('</')){stack.pop();continue}
        if(!token.startsWith('<')){stack.at(-1).append(new TextNode(token));continue}
        const m=/^<([\w-]+)([^>]*)>/.exec(token);if(!m)continue;
        const child=new Element(m[1]);
        for(const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)){child.setAttribute(a[1],a[2]??'');if(a[1]==='hidden')child.hidden=true;if(a[1]==='disabled')child.disabled=true;if(a[1].startsWith('data-'))child.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=a[2]??'';if(a[1]==='value')child.value=a[2]??''}
        stack.at(-1).append(child);if(!voids.has(child.tagName))stack.push(child)
      }
    }
    get isConnected(){return this===body||!!this.parentElement?.isConnected}
    get firstChild(){return this.childNodes[0]||null}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get children(){return this.childNodes.filter(n=>n.nodeType===1)}
    get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
    set textContent(s){this.replaceChildren(new TextNode(s))}
    append(...nodes){for(const n of nodes){n.remove?.();n.parentElement=this;this.childNodes.push(n)}emit(this,'childList',{addedNodes:nodes})}
    replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];this.append(...nodes)}
    replaceChild(x,o){const i=this.childNodes.indexOf(o);x.remove?.();o.parentElement=null;x.parentElement=this;this.childNodes[i]=x;return o}
    setAttribute(k,v){this.attrs.set(k,String(v));emit(this,'attributes',{attributeName:k})}
    getAttribute(k){return this.attrs.get(k)??null}
    hasAttribute(k){return this.attrs.has(k)}
    get id(){return this.getAttribute('id')||''}set id(v){this.setAttribute('id',v)}
    matches(selector){
      // Relevant actual selector semantics for this synthetic ordinary HTML tree;
      // there are no :is(...) option descendants or editing/script/svg nodes here.
      return selector.replace(/:is\([^)]*\) option/g,'').split(',').some(s=>{
        s=s.trim();if(!s)return false;
        if(s===':popover-open')return !!this.popOpen;
        if(s.startsWith('#'))return this.id===s.slice(1);
        if(s.startsWith('.'))return (this.getAttribute('class')||'').split(' ').includes(s.slice(1));
        const a=/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/.exec(s);
        if(a){const v=a[1].startsWith('data-')?this.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:this.getAttribute(a[1]);return a[2]===undefined?v!=null:v===a[2]}
        return this.tagName===s.toUpperCase()
      })
    }
    closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null}
    showModal(){this.open=true}close(){this.open=false;this.onclose?.()}click(){this.onclick?.()}
  }
  class Observer{
    constructor(fn){callback=fn}
    observe(_node,options){observing=true;attributeFilter=options.attributeFilter||[]}disconnect(){observing=false;pending.length=0}
  }
  const flush=()=>{let limit=30;while(pending.length){assert.ok(limit--,'locale observer is bounded');callback(pending.splice(0))}};
  body=new Element('body');const events=new Map();const listen=(name,fn)=>{const list=events.get(name)||[];list.push(fn);events.set(name,list)};
  const document={body,createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag),documentElement:new Element('html'),createDocumentFragment:()=>new Element('#fragment'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Factory style durations remain visible in the ordinary pro preference selector',()=>{
 const {Element,Option,body,document,window,flush}=stageDurationFixture();
 const html=read('live-stage/index.html'),css=read('live-stage/desk.css'),desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),rules=read('live-stage/rules.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<script src="stage-locale.js"');
 document.readyState='complete';window.ready=true;
 const $=id=>document.getElementById(id),track={world:{scene:'tidal'},audio:{bpm:120},options:{},stageName:'Fixture'};
 assert.match(css,/body\[data-mode=basic\] \.proOnly,body\[data-mode=pro\] \.basicOnly,\[hidden\]\{display:none!important\}/);
 assert.ok($('seconds').closest('.proOnly'));assert.equal($('seconds').hidden,false);
 const LiveStageDefaults=require('../live-stage/schema/live-stage-defaults.js'),location=new URL('file:///synthetic/index.html');
 let persistCalls=0,showCalls=0,scheduleCalls=0,model;
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,location,URL,URLSearchParams,history:{replaceState:noop},view:'basic',initDone:false,
  track,LiveStageDefaults,ProShow:{catalog:{palette:[['iceMono','冰白 × 冷青']]}},places:{tidal:'潮汐',studio:'白棚'},
  typeChoices:[['auto','自動']],wallChoices:[['auto','跟隨演出']],lightChoices:[['auto','跟隨段落']],blendChoices:[['auto','依段落合成']],
  makeShow:rebuild=>{showCalls++;if(rebuild&&model)track.world.scene=model.get().place},resolveShowWall:noop,schedule:()=>{scheduleCalls++;return[]},paintCues:noop,LiveLighting:{setOptions:noop},
  initWallMedia:noop,syncWallControls:noop,wallFocus:{active:false},layers:{index:0,fx:[{}]},rebuildSources:noop,setMacro:noop,editedStarts:false,liveLook:null,plan:[],bus:{mode:'auto'},audio:{paused:true,currentTime:0},
  session:{play:null},params:new URLSearchParams(),invalidate:noop,persist:()=>persistCalls++,dirty:false,notice:noop,
  returnControl:noop,toggleBlack:noop,setManualLevel:noop,take:noop,release:noop,takeover:noop,keyMacro:noop,
  requestAnimationFrame:()=>{throw Error('unexpected animation request')},queueMicrotask:noop,setTimeout:noop,clearTimeout:noop};
 const api=vm.runInNewContext(
  part(director,'const styles={','function shotTemplate(')+part(director,'const baseline=','let opts=')+'let opts={...baseline};'+
  part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
  part(desk,'function el(','function camLabel(')+part(desk,'function initPanel(','function drawWave(')+
  '\nwindow.LiveStageAPI={'+part(director,' setStyle(key){',' getState(){')+'};'+
  '\ninitFields();initPanel(); for(const k of liveFieldKeys){const list=fields.find(f=>f[0]===k)[2];fill($("live-"+k),list)}\n'+
  read('live-stage/basic-ui.js')+'\nchangeView(view);syncControls();initDone=true;({get:()=>({...opts}),sync:syncControls})',ctx);
 model=api;
 window.StageLocale.set('zh-TW');flush();
 const style=$('basicStyleSelect'),seconds=$('seconds'),observed=[];
 function switchStyle(value){
   $('basic').click();$('quickTweaks').open=true;
   assert.equal(body.dataset.mode,'basic');assert.equal(style.closest('details').open,true);
   style.value=value;style.onchange();flush();
   assert.equal(style.value,value);assert.equal(api.get().style,value);
   $('pro').click();flush();assert.equal(body.dataset.mode,'pro');
   assert.equal(seconds.hidden,false);assert.equal(seconds.disabled??false,false)
 }
 const normal=seconds.options.map(x=>x.value);
 assert.ok(normal.includes('0.8'));assert.ok(!normal.includes('1'));assert.ok(!normal.includes('1.4'));
 const original=seconds.options.slice();
 for(const [name,want] of [['lyricpv',1],['minimal',1.4]]){
   switchStyle(name);assert.equal(api.get().seconds,want);
   observed.push({style:name,seconds:want,selected:seconds.value,count:seconds.options.length})
 }
 console.log('factory duration ordinary UI',JSON.stringify(observed));

 for(const row of observed)assert.equal(row.selected,String(row.seconds),'display the actual legal style duration');
 assert.equal(observed[0].count,normal.length+1);assert.equal(observed[1].count,normal.length+1);
 const current=(want)=>{
   assert.equal(seconds.value,String(want));assert.equal(api.get().seconds,want);
   const options=seconds.options,extra=options.filter(o=>!normal.includes(o.value));
   assert.equal(extra.length,1);assert.equal(extra[0].value,String(want));assert.equal(extra[0].disabled,true);
   assert.equal(seconds.selectedOptions.length,1);assert.ok(seconds.selectedOptions[0]===extra[0]);
   for(const [j,o] of original.entries()){assert.ok(options[j]===o);assert.equal(o.disabled??false,false)}
   return extra[0]
 };
 // Normal manual choices retain their original values and identity, while
 // the reported nonmanual setting is selected but not an added manual stop.
 const locales=[['en',v=>v+' s'],['ja',v=>v+' 秒'],['ko',v=>v+'초'],['zh-CN',v=>v+' 秒'],['zh-TW',v=>v+' 秒']];
 const before=current(1.4);
 for(const [lang,label] of locales){
   window.StageLocale.set(lang);flush();
   assert.ok(current(1.4)===before);assert.equal(before.textContent,label(1.4))
 }
 const allBefore=JSON.stringify(api.get()),showBefore=showCalls,planBefore=scheduleCalls;
 api.sync();api.sync();flush();
 assert.ok(current(1.4)===before,'ordinary sync reuses current-only option');
 assert.equal(JSON.stringify(api.get()),allBefore);assert.equal(showCalls,showBefore);assert.equal(scheduleCalls,planBefore);
 assert.ok(persistCalls>0,'normal editor sync continues to persist as before');
 // Select another ordinary stage using the actual existing local field.
 $('basic').click();$('fullBasicDetails').open=true;
 assert.equal($('pref-place').closest('details').open,true);
 $('pref-place').value='studio';$('pref-place').onchange();$('pro').click();flush();
 assert.equal(track.world.scene,'studio');assert.ok(current(1.4)===before);
 // Switch back to a standard style; no stale disabled menu entry.
 switchStyle('concert');assert.equal(api.get().seconds,.8);assert.equal(seconds.value,'0.8');
 assert.deepEqual(seconds.options.map(o=>o.value),normal);assert.ok(!before.isConnected);
 // A second factory-only value replaces, rather than accumulating with, the first.
 switchStyle('lyricpv');const newer=current(1);
 for(const [lang,label] of locales){window.StageLocale.set(lang);flush();assert.ok(current(1)===newer);assert.equal(newer.textContent,label(1))}
 switchStyle('minimal');const newest=current(1.4);assert.ok(newest!==newer);assert.ok(!newer.isConnected);
 // All existing native manual choices remain selectable through the same
 // onchange handler; the transient option disappears immediately, not after re-open.
 seconds.value='0.5';assert.ok(!seconds.selectedOptions[0].disabled);
 const manualBefore=api.get();seconds.onchange();flush();
 assert.equal(seconds.value,'0.5');assert.equal(api.get().seconds,.5);assert.ok(!newest.isConnected);
 assert.deepEqual(seconds.options.map(o=>o.value),normal);assert.equal(JSON.stringify({...api.get(),seconds:manualBefore.seconds}),JSON.stringify(manualBefore));
 for(const value of normal){
   seconds.value=value;seconds.onchange();flush();assert.equal(api.get().seconds,+value);assert.equal(seconds.value,value);
   assert.deepEqual(seconds.options.map(o=>o.value),normal)
 }
 switchStyle('auto');current(1.4); // Auto in a studio resolves the actual minimal profile.
 $('basic').click();$('pref-place').value='tidal';$('pref-place').onchange();$('pro').click();flush();
 assert.equal(track.world.scene,'tidal');assert.equal(api.get().style,'auto');assert.equal(api.get().seconds,.8);
 assert.equal(seconds.value,'0.8');assert.deepEqual(seconds.options.map(o=>o.value),normal);
});

test('A failed detached Multiview canvas rebuild cannot stop the director programme loop',()=>{
  const part=(file,a,b)=>{const s=read('live-stage/'+file),i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  // Real detached window handlers, monitor updates, canonical redraw, and the
  // native-frequency director loop. The only faulty platform result is a
  // null Canvas2D context at a real monitor layout rebuild.
  const source=part('layers.js','const extMonitors=','function selectKeyLayer(')+
    part('mixer.js','function blit(','function feedCamera(')+
    part('mixer.js','function mixCameras(','function drawSplit1x3(')+
    part('mixer.js','const monitors=','const maskFill=')+
    part('desk.js','let lastTick=-1','(async()=>{');
  function fixture(paused){
    const W=1920,H=1080,nop=()=>{};
    let now=0,drawn=0,failures=0,layoutFault='',lastFault,drawFault='',rebuilds=0;
    const scheduled=[],notices=[],children=[],pressed=new Map(),logs=[];
    function surface(name=''){
      const canvas={name,width:W,height:H,ops:[],addEventListener:nop};
      const ctx={canvas,save:nop,restore:nop,clearRect(){canvas.ops=[]},drawImage(img){
        if(drawFault&&name===drawFault){drawFault='';throw Error('fixture monitor context unavailable')}
        canvas.ops.push(...img.ops)
      },fillRect:nop};
      return ctx
    }
    function monitorWin(type){
      const nodes=new Map();
      const node=id=>{
        const ctx=surface(id),el={id,textContent:'',style:{},className:'',getContext:k=>{
          assert.equal(k,'2d');if(layoutFault&&id===layoutFault){layoutFault='';return null}return ctx
        }};
        nodes.set(id,el);return el
      };
      const body={},doc={head:{},body,documentElement:{},getElementById:id=>nodes.get(id)||null,querySelector:()=>nodes.get('bar')};
      Object.defineProperty(body,'innerHTML',{set(html){
        rebuilds++;nodes.clear();node('bar');
        for(const m of html.matchAll(/id="([^"]+)"/g))node(m[1])
      }});
      const w=Object.assign(new EventTarget(),{document:doc,type,closed:false,focus:nop,close(){
        if(this.closed)return;this.closed=true;this.dispatchEvent(new Event('pagehide'))
      }});
      children.push(w);return w
    }
    const window=Object.assign(new EventTarget(),{StageHost:{active:true,explicitEnded:true},
      TalkCamera:{active:false},StageDiagnostics:{report:(event,data)=>logs.push({event,...data})},
      ObsSync:{recordPerfFrame(){drawn++},broadcast:nop},open:(_,key)=>monitorWin(key)});
    const channels=[0,1,2,3],rigs=channels.map(i=>({x:0,camera:'cam'+i,name:'Cam '+i}));
    const B=surface('B'),A=surface('A'),pg=surface('pg'),pvw=surface('pvw');
    const bus={mode:'manual',pg:0,pv:1,level:0,fade:0,frozen:false,transition:'mix',run:null};
    const layers={preview:'raw',me:{mode:'split',src:channels.slice(),level:.6},auxPG:'',auxPV:'',fx:[{}],next:[true]};
    const audio={paused,currentTime:1};
    const deps={W,H,window,document:{hidden:false,body:{classList:{contains:()=>false}},addEventListener:nop},
      addEventListener:window.addEventListener.bind(window),requestAnimationFrame:fn=>scheduled.push(fn),
      performance:{now:()=>now},nowSec:()=>now/1000,program60:true,view:'pro',thumbTime:-1,dirty:true,
      bus,layers,audio,channels,rigs,dispatch:{},rescueBust:{active:false},preflightNext:nop,
      stageOutput:{holding:()=>false,accept:()=>true,failed(why,error){failures++;lastFault=error?.message}},openEd:()=>false,
      layerBusy:()=>false,layerMoving:false,tickLayers:nop,tickBus:nop,follow:nop,dispatchTick:nop,setReplay:nop,recordFrame:nop,
      updateReadout:nop,tickEditor:nop,previewShot:null,world:{scene:'studio'},opts:{keySrc:0,opacity:0,lyrics:true},
      atShot:()=>0,plan:[{rig:{},end:10}],camera:()=>({}),player:{material:{}},
      programRig:i=>rigs[i],poseFor:r=>r};
    Object.assign(deps,{A,B,pg,pvw,FlyDesk:{state:{program:{},pending:null},adjust:p=>p,preview:p=>p,output(out){out.canvas.ops.push('captions')},memoryFeed:nop},
      mixLevel:()=>0,opacityOf:()=>0,hasStill:false,cleanFeed:surface(),mixScratch:surface(),smallFeeds:rigs.map((_,i)=>surface('small'+i)),
      clamp:(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),stageShow:nop,updateWall:nop,updateScreens:nop,studioObjectWipe:()=>false,
      feedCamera:(_t,p,out)=>{out.canvas.ops=[p.camera]},routeSubmix:nop,drawPreview(){pvw.canvas.ops=B.canvas.ops.slice()},
      paintLayers:nop,prepareDSK:nop,planFrame:()=>({wall:'off'}),frameLook:{},singerLighting:{cue:null},
      notice:v=>notices.push(v),press:(id,v)=>pressed.set(id,v),invalidate:()=>{deps.dirty=true},
      $:id=>({textContent:id,selectedOptions:[{textContent:'raw'}]})});
    const api=vm.runInNewContext(source+'\n;({openPopoutPVW,openPopoutMultiview,rebuildExternalMultiview,extMonitors,monitors,loop,syncExternalMonitors})',deps);
    api.openPopoutPVW();api.openPopoutMultiview();
    const good=api.extMonitors.pvw.win,original=api.extMonitors.mv.win;
    assert.equal(good.closed,false);assert.equal(original.closed,false);
    api.loop(0);assert.equal(drawn,1);assert.deepEqual(pg.canvas.ops,['cam0','captions']);
    const step=()=>{now+=20;const fn=scheduled.shift();assert.ok(fn,'director must keep scheduling');fn(now)};
    const change=layout=>original.document.getElementById('mvMode'+layout).onclick();
    // Start on a healthy two-picture layout, then allocate new camera tiles.
    change('Cams');assert.equal(api.extMonitors.mv.mode,'cams');
    assert.equal(api.extMonitors.mv.pg,null);assert.equal(api.extMonitors.mv.pv,null);
    change('Big');assert.equal(api.extMonitors.mv.mode,'big');
    const staleLayoutClick=original.document.getElementById('mvModeStd').onclick;
    layoutFault='mvC2';
    let clickError='',frameError='';
    try{change('Std')}catch(e){clickError=e.message}
    deps.dirty=!paused;api.monitors.due=0;api.monitors.ui=true;
    try{step()}catch(e){frameError=e.message}
    return {window,deps,api,good,original,children,pressed,notices,logs,pg,pvw,audio,step,
      clickError,frameError,staleLayoutClick,drawn:()=>drawn,failed:()=>failures,lastFault:()=>lastFault,scheduled,
      allocFail:id=>{layoutFault=id},drawFail:id=>{drawFault=id},rebuilds:()=>rebuilds,
      addCamera(){const i=channels.length;channels.push(i);rigs.push({x:0,camera:'cam'+i,name:'Cam '+i});deps.smallFeeds.push(surface('small'+i))}}
  }
  for(const paused of [true,false]){
    const f=fixture(paused);
    assert.equal(f.clickError,'','layout click must isolate monitor allocation failure');
    assert.equal(f.frameError,'','optional paused thumbnail must not end the director frame loop');
    assert.equal(f.failed(),0,'a detached monitor failure is not a programme WebGL failure');
    assert.equal(f.drawn(),paused?1:2,'running programme sends the next complete frame; pause keeps the current picture');
    assert.deepEqual(f.pg.canvas.ops,['cam0','captions']);assert.deepEqual(f.pvw.canvas.ops,['cam1']);
    assert.deepEqual(f.api.extMonitors.pvw.ctx.canvas.ops,['cam1']);
    assert.ok(f.scheduled.length,'next director frame must remain scheduled');
    assert.equal(f.api.extMonitors.mv,null);
    assert.equal(f.original.closed,true);assert.equal(f.good.closed,false);
    assert.equal(f.pressed.get('popMultiview'),false);
    assert.match(f.notices.at(-1),/監看.*重新開啟/);
    assert.deepEqual(f.logs,[{event:'monitor-error',target:'multiview',reason:'unavailable'}]);
    f.audio.paused=false;f.deps.dirty=true;f.step();
    assert.deepEqual(f.pg.canvas.ops,['cam0','captions']);
    assert.ok(f.drawn()>=2,'main programme sends subsequent complete frames');
    assert.equal(f.api.extMonitors.pvw.win,f.good);
    // Explicit reopen recovers only the failed monitor.
    f.api.openPopoutMultiview();
    assert.ok(f.api.extMonitors.mv);assert.notEqual(f.api.extMonitors.mv.win,f.original);
    assert.equal(f.pressed.get('popMultiview'),true);
    const replacement=f.api.extMonitors.mv.win;
    f.staleLayoutClick();f.original.dispatchEvent(new Event('pagehide'));
    assert.equal(f.api.extMonitors.mv.win,replacement,'stale layout and close cannot retire the new monitor');
    assert.equal(f.pressed.get('popMultiview'),true);
    // Adding/removing a camera uses this separate production rebuild entry.
    f.addCamera();f.allocFail('mvC4');f.api.rebuildExternalMultiview();
    assert.equal(f.api.extMonitors.mv,null);assert.equal(f.api.extMonitors.pvw.win,f.good);
    f.api.openPopoutMultiview();assert.ok(f.api.extMonitors.mv);
    f.addCamera();f.allocFail('mvC5');f.api.syncExternalMonitors();
    assert.equal(f.api.extMonitors.mv,null);assert.equal(f.api.extMonitors.pvw.win,f.good);
    f.api.openPopoutMultiview();assert.ok(f.api.extMonitors.mv);
    // A later explicit initial allocation failure must not publish a broken
    // monitor or disturb the healthy remaining monitor.
    f.api.extMonitors.mv.win.close();f.allocFail('mvC1');f.api.openPopoutMultiview();
    assert.equal(f.api.extMonitors.mv,null);assert.equal(f.api.extMonitors.pvw.win,f.good);
    f.api.openPopoutMultiview();assert.ok(f.api.extMonitors.mv);
    // A copy failing later also affects only that external window.
    f.drawFail('mvPg');f.api.syncExternalMonitors();
    assert.equal(f.api.extMonitors.mv,null);assert.equal(f.api.extMonitors.pvw.win,f.good);
    assert.equal(f.failed(),0);f.step();
    // Both optional windows are independent: initial and later PVW failures
    // cannot stop a healthy Multiview, and explicit reopen recovers PVW.
    f.api.openPopoutMultiview();const mv=f.api.extMonitors.mv.win;
    f.drawFail('c');f.api.syncExternalMonitors();
    assert.equal(f.api.extMonitors.pvw,null);assert.equal(f.api.extMonitors.mv.win,mv);
    f.allocFail('c');f.api.openPopoutPVW();assert.equal(f.api.extMonitors.pvw,null);
    assert.equal(f.api.extMonitors.mv.win,mv);f.api.openPopoutPVW();assert.ok(f.api.extMonitors.pvw);
    assert.deepEqual(f.logs.map(r=>[r.target,r.reason]),[
      ['multiview','unavailable'],['multiview','unavailable'],['multiview','unavailable'],['multiview','unavailable'],['multiview','render-failed'],['pvw','render-failed'],['pvw','unavailable']]);
    // A genuine primary-render failure must still use the existing game
    // surface recovery rather than being dismissed as a monitor fault.
    f.deps.feedCamera=()=>{throw Error('fixture primary rendering failure')};
    f.deps.dirty=true;f.step();assert.equal(f.failed(),1);
    assert.equal(f.lastFault(),'fixture primary rendering failure')
  }
  const hint='獨立監看無法更新，請重新開啟監看視窗。',copies=new Set();
  for(const locale of ['zh-TW','en','ja','ko','zh-CN']){
    const window={},ctx={window,URLSearchParams,location:{search:'?lang='+locale},document:{documentElement:{},addEventListener:noop},MutationObserver:class{}};
    vm.runInNewContext(read('live-stage/stage-locale.js'),ctx);vm.runInNewContext(read('live-stage/lang-desk.js'),ctx);
    copies.add(window.StageLocale.t(hint))
  }
  assert.equal(copies.size,5);
});

test('Detached monitor diagnostics carry only a known monitor target and failure reason through the desk bridge',()=>{
  const {clean}=require('../server/utils/live-stage-log');
  const ipcMain=new EventEmitter(),ipcRenderer=new EventEmitter(),records=[],wire=[];
  const site='http://127.0.0.1:17420';
  const mk=pathname=>{const mainFrame={url:site+pathname};return {isDestroyed:()=>false,webContents:{mainFrame}}};
  const desk=mk('/index.html?host=1'),screenWin=mk('/obs.html?native=1');
  const event={sender:desk.webContents,senderFrame:desk.webContents.mainFrame};
  const gpu=host('stage-gpu.cjs'),i=gpu.indexOf('const allowed=new Set('),j=gpu.indexOf('function observe(',i);assert.ok(i>=0&&j>i);
  vm.runInNewContext(gpu.slice(i,j),{ipcMain,desk,screenWin,site,quitting:false,report:(name,data)=>records.push(clean(name,data))});
  const window=new EventEmitter(),document=new EventEmitter();
  window.addEventListener=window.on;document.addEventListener=document.on;
  ipcRenderer.send=(channel,name,data)=>{wire.push({channel,name,data});ipcMain.emit(channel,event,name,data)};
  const electron={contextBridge:{exposeInMainWorld(k,v){window[k]=v}},ipcRenderer,sharedTexture:{setSharedTextureReceiver(){}}};
  vm.runInNewContext(host('gpu-preload.cjs'),{require:()=>electron,window,document,
    location:{origin:site,pathname:'/index.html'}});
  for(const [target,reason] of [['multiview','unavailable'],['pvw','render-failed']])
    window.StageDiagnostics.report('monitor-error',{target,reason,scene:'secret',password:'secret',line:999});
  const expected=[{event:'monitor-error',target:'multiview',reason:'unavailable'},{event:'monitor-error',target:'pvw',reason:'render-failed'}];
  assert.deepEqual(records,expected);
  assert.deepEqual(wire.map(x=>JSON.parse(JSON.stringify(x.data))),expected.map(({event,...data})=>data));
  window.StageDiagnostics.report('monitor-error',{target:'secret',reason:'unavailable'});
  window.StageDiagnostics.report('monitor-error',{target:'pvw',reason:'secret'});
  ipcMain.emit('stage-diagnostic',event,'monitor-error',{target:'secret',reason:'unavailable'});
  ipcMain.emit('stage-diagnostic',event,'monitor-error',{target:'pvw',reason:'secret'});
  ipcMain.emit('stage-diagnostic',{sender:screenWin.webContents,senderFrame:screenWin.webContents.mainFrame},'monitor-error',{target:'pvw',reason:'unavailable'});
  ipcMain.emit('stage-diagnostic',{sender:desk.webContents,senderFrame:{url:site+'/index.html?host=1'}},'monitor-error',{target:'pvw',reason:'unavailable'});
  assert.deepEqual(records,expected);assert.equal(wire.length,2);
});
function stageStrokeWidthFixture(){
  const pending=[];let callback=null,observing=false,attributeFilter=[],body;
  const emit=(target,type,other={})=>{if(observing&&target.isConnected&&(type!=='attributes'||attributeFilter.includes(other.attributeName)))pending.push({type,target,...other})};
  class TextNode{
    constructor(s){this.nodeType=3;this._data=String(s);this.parentElement=null}
    get data(){return this._data}set data(s){this._data=String(s);emit(this,'characterData')}
    get isConnected(){return !!this.parentElement?.isConnected}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get textContent(){return this.data}
  }
  class Element{
    constructor(tag,text){
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.dataset={};this.events=new Map();this.offsetWidth=318;this.offsetHeight=400;this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
      if(text!=null)this.append(new TextNode(text))
    }
    get className(){return this.getAttribute('class')||''}set className(s){this.setAttribute('class',s)}
    get title(){return this.getAttribute('title')||''}set title(s){this.setAttribute('title',s)}
    get options(){return this.children.filter(n=>n.tagName==='OPTION')}
    get text(){return this.textContent}set text(s){this.textContent=s}
    get value(){return this.tagName==='OUTPUT'?this.textContent:this.tagName==='SELECT'?this.options.find(o=>o.value===this._value)?.value||'':this._value}
    set value(s){if(this.tagName==='OUTPUT')this.textContent=s;else this._value=String(s)}
    get selectedOptions(){return this.options.filter(n=>n.value===this.value)}
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get nextElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)+1]||null}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){this.append(n)}
    before(...nodes){const p=this.parentElement;if(!p)return;let i=p.childNodes.indexOf(this);for(const n of nodes){n.remove?.();n.parentElement=p;p.childNodes.splice(i++,0,n)}emit(p,'childList',{addedNodes:nodes})}
    remove(){const p=this.parentElement;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
    addEventListener(name,fn){const list=this.events.get(name)||[];list.push(fn);this.events.set(name,list)}
    getBoundingClientRect(){return {x:10,y:20,left:10,right:328,bottom:420,top:20,width:318,height:400}}
    showPopover(){this.popOpen=true} hidePopover(){this.popOpen=false}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
    after(...nodes){const p=this.parentElement;if(!p)return;const i=p.childNodes.indexOf(this)+1;p.childNodes.splice(i,0,...nodes);nodes.forEach(n=>n.parentElement=p);emit(p,'childList',{addedNodes:nodes})}
    prepend(...nodes){for(const n of nodes)n.remove?.();this.childNodes.unshift(...nodes);nodes.forEach(n=>n.parentElement=this);emit(this,'childList',{addedNodes:nodes})}
    removeAttribute(k){this.attrs.delete(k);emit(this,'attributes',{attributeName:k})}
    getContext(){return {drawImage:noop}}
    scrollIntoView(){} focus(){} select(){}
    querySelectorAll(selector){if(selector==='.font-picker-toolbar button')return this.querySelectorAll('.font-picker-toolbar').flatMap(n=>n.querySelectorAll('button'));const out=[];for(const n of this.children){if(n.matches(selector))out.push(n);out.push(...n.querySelectorAll(selector))}return out}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null}
    set innerHTML(markup){
      // The two trusted production panels use plain static HTML. Represent their
      // element tree, text and attributes; this is not a browser parsing test.
      this.replaceChildren();const stack=[this],voids=new Set(['INPUT','BR','HR','IMG','META','LINK']);
      for(const token of markup.match(/<[^>]+>|[^<]+/g)||[]){
        if(token.startsWith('</')){stack.pop();continue}
        if(!token.startsWith('<')){stack.at(-1).append(new TextNode(token));continue}
        const m=/^<([\w-]+)([^>]*)>/.exec(token);if(!m)continue;
        const child=new Element(m[1]);
        for(const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)){child.setAttribute(a[1],a[2]??'');if(a[1]==='hidden')child.hidden=true;if(a[1]==='disabled')child.disabled=true;if(a[1].startsWith('data-'))child.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=a[2]??'';if(a[1]==='value')child.value=a[2]??''}
        stack.at(-1).append(child);if(!voids.has(child.tagName))stack.push(child)
      }
    }
    get isConnected(){return this===body||!!this.parentElement?.isConnected}
    get firstChild(){return this.childNodes[0]||null}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get children(){return this.childNodes.filter(n=>n.nodeType===1)}
    get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
    set textContent(s){this.replaceChildren(new TextNode(s))}
    append(...nodes){for(const n of nodes){n.remove?.();n.parentElement=this;this.childNodes.push(n)}emit(this,'childList',{addedNodes:nodes})}
    replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];this.append(...nodes)}
    setAttribute(k,v){this.attrs.set(k,String(v));emit(this,'attributes',{attributeName:k})}
    getAttribute(k){return this.attrs.get(k)??null}
    hasAttribute(k){return this.attrs.has(k)}
    get id(){return this.getAttribute('id')||''}set id(v){this.setAttribute('id',v)}
    matches(selector){
      // Relevant actual selector semantics for this synthetic ordinary HTML tree;
      // there are no :is(...) option descendants or editing/script/svg nodes here.
      return selector.replace(/:is\([^)]*\) option/g,'').split(',').some(s=>{
        s=s.trim();if(!s)return false;
        if(s===':popover-open')return !!this.popOpen;
        if(s.startsWith('#'))return this.id===s.slice(1);
        if(s.startsWith('.'))return (this.getAttribute('class')||'').split(' ').includes(s.slice(1));
        const a=/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/.exec(s);
        if(a){const v=a[1].startsWith('data-')?this.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:this.getAttribute(a[1]);return a[2]===undefined?v!=null:v===a[2]}
        return this.tagName===s.toUpperCase()
      })
    }
    closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null}
    showModal(){this.open=true}close(){this.open=false;this.onclose?.()}click(){this.onclick?.();for(const fn of this.events.get('click')||[])fn({target:this})}
  }
  class Observer{
    constructor(fn){callback=fn}
    observe(_node,options){observing=true;attributeFilter=options.attributeFilter||[]}disconnect(){observing=false;pending.length=0}
  }
  const flush=()=>{let limit=30;while(pending.length){assert.ok(limit--,'locale observer is bounded');callback(pending.splice(0))}};
  body=new Element('body');const events=new Map();const listen=(name,fn)=>{const list=events.get(name)||[];list.push(fn);events.set(name,list)};
  const document={body,createElement:tag=>new Element(tag),documentElement:new Element('html'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}


test('Local lyric inspector distinguishes automatic stroke width from explicit Off across venues and reopening',()=>{
 const {body,document,window,Option,flush,listen}=stageStrokeWidthFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),src=read('live-stage/lyric-controls.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<div id="msg"');
 const $=id=>document.getElementById(id),opts={},track={world:{scene:'tidal'}};
 const J={faceOf:()=>({}),layoutText:noop,metrics:new Map(),glyphs:new Map()};
 let writes=0,invalidated=0;
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'basic',initDone:false,opts,track,J,authored:[],
  session:{},params:new URLSearchParams(),letterPlans:new WeakMap(),innerWidth:1100,innerHeight:760,
  addEventListener:listen,persist:()=>writes++,invalidate:()=>invalidated++,fetch:()=>{throw Error('No network allowed')},
  localStorage:{getItem:()=>null,setItem:()=>{throw Error('No real persistence')}},requestAnimationFrame:()=>{throw Error('No real renderer')}};
 // Exact vendor colour math only; no font probe, graphics asset, rendering or song data.
 const engine=read('public/vendor/jizura/jizura-engine.js');
 const fn=k=>{const i=engine.indexOf(k),j=engine.indexOf('\n};',i);assert.ok(i>=0&&j>i);return engine.slice(i,j+3)};
 const script=part(desk,'function el(','let msgTimer;')+part(desk,'function changeView(','function camLabel(')+fn('J.hex =')+'\n'+fn('J.contrast =')+
  '\n'+read('public/js/font-picker.js')+'\n'+src+'\nchangeView("basic");';
 vm.runInNewContext(script,ctx);
 document.dispatchEvent({type:'DOMContentLoaded'});
 const api=window.LiveLyrics;api.prepare();window.StageLocale.set('zh-TW');flush();
 const launcher=$('openLyricControls'),panel=$('lyricControls'),slider=$('lc-strokeWidth'),out=slider.nextElementSibling;
 assert.ok(launcher&&panel&&slider&&out?.tagName==='OUTPUT');
 assert.equal(panel.hidden,true);assert.equal(body.dataset.mode,'basic');
 launcher.click();flush();assert.equal(panel.hidden,false);assert.equal(launcher.getAttribute('aria-expanded'),'true');
 const state=()=>({preference:api.state.strokeWidth,resolved:api.outlineWidth(),slider:+slider.value,label:out.value});
 const auto=state();assert.equal(auto.preference,null);assert.equal(auto.resolved,0);assert.equal(auto.slider,0);
 const change=n=>{slider.value=n;slider.oninput();flush()};
 change(2);assert.equal(api.state.strokeWidth,2);assert.equal(out.value,'2 px');
 change(0);assert.equal(api.state.strokeWidth,0);assert.equal(opts.lyricDetails.strokeWidth,0);
 $('lc-close').click();assert.equal(panel.hidden,true);
 launcher.click();flush();assert.equal(panel.hidden,false);const off=state();
 assert.equal(off.preference,0);assert.equal(off.resolved,0);assert.equal(off.slider,0);assert.equal(off.label,'關閉');
 // The production preference resolves from the current venue; use a synthetic local state marker, no actual stage render.
 track.world.scene='studio';api.prepare();flush();const studioOff=state();
 assert.equal(studioOff.preference,0);assert.equal(studioOff.resolved,0);assert.equal(studioOff.label,'關閉');
 slider.ondblclick();flush();const studioAuto=state();
 assert.equal(studioAuto.preference,null);assert.equal(opts.lyricDetails.strokeWidth,null);assert.equal(studioAuto.resolved,3);assert.equal(studioAuto.slider,3);
 $('lc-close').click();launcher.click();flush();assert.equal(api.state.strokeWidth,null);assert.equal(api.outlineWidth(),3);
 track.world.scene='tidal';api.prepare();flush();const darkAuto=state();
 assert.equal(darkAuto.preference,null);assert.equal(darkAuto.resolved,0);
 assert.equal(writes,3,'existing slider gestures and reset are the only persisted settings actions');
 console.log('Stroke setting UI proof',JSON.stringify({auto,off,studioOff,studioAuto,darkAuto}));
 for(const s of [auto,studioAuto,darkAuto])assert.equal(s.label,'自動','automatic stays a single line whatever it resolves to');
 assert.equal(out.htmlFor,'lc-strokeWidth','preserve the existing control association');
 const localized=[['en','Auto'],['ja','自動'],['ko','자동'],['zh-CN','自动'],['zh-TW','自動']];
 for(const [lang,label] of localized){
   window.StageLocale.set(lang);flush();
   assert.equal(out.value,label);assert.equal(+slider.value,0);
   const same=out.firstChild,revision=api.revision,n=writes;
   api.prepare();api.prepare();$('lc-close').click();launcher.click();flush();
   assert.ok(out.firstChild===same,'unchanged localized automatic status must not rebuild text when reopened');
   assert.equal(api.revision,revision);assert.equal(writes,n);
   track.world.scene='studio';api.prepare();flush();assert.equal(out.value,label);assert.equal(+slider.value,3);
   track.world.scene='tidal';api.prepare();flush();assert.equal(out.value,label);assert.equal(+slider.value,0);
 }
 change(0);assert.equal(out.value,'關閉');assert.equal(api.state.strokeWidth,0);
 window.StageLocale.set('en');flush();assert.equal(out.value,'Off');assert.equal(+slider.value,0);assert.equal(api.state.strokeWidth,0);
 assert.equal($('lc-subSize').nextElementSibling.value,'100%','other range labels remain unchanged');
 slider.ondblclick();flush();assert.equal(out.value,'Auto');assert.equal(api.state.strokeWidth,null);
 assert.match(read('live-stage/lyric-controls.css'),/\.lc-slider\{grid-template-columns:66px minmax\(0,1fr\) 42px\}/);
});


test('New stage light formations keep their IDs and localized labels in the ordinary pro console',()=>{
 const {Option,body,document,window,flush,listen}=stageDurationFixture();
 const readPart=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),lighting=read('live-stage/engine/stages/lighting.js');
 // Actual static mounting table and support predicate only; never instantiate
 // stage geometry, sample effects, trigger a pad or create an output canvas.
 const LiveStageDefaults=require('../live-stage/schema/live-stage-defaults.js');
 const LiveLighting=vm.runInNewContext(
   readPart(lighting,' const rig={','\n };')+'\n };'+
   readPart(lighting,' const concertShows=new Set([','\n ]);')+'\n ]);'+
   readPart(lighting,' const sections=[',' const trim=')+'\n({supports})',
   {LiveStageDefaults,swatch:key=>LiveStageDefaults.lighting.palettes[key],hasBlinder:()=>false});
 body.innerHTML=readPart(html,'<header','<dialog id="editor"');
 const $=id=>document.getElementById(id),opts={place:'celestia'},track={world:{scene:'celestia'},musicOnly:false,stageName:'星穹歌劇院'};
 const plan=[{start:0,end:4,cueEdit:null}],audio={currentTime:0,paused:true},singerLighting={cue:{showPalette:'iceMono'}};
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'basic',initDone:false,opts,track,quickTweaks:{lessFx:false},plan,audio,
  LiveStageDefaults,session:{play:null},singerLighting,stageBurstSeconds:()=>1,
  downstagePorts:{},ArenaLD:{looks:[],accents:[],gobos:[],fans:[],banks:{},supports:()=>true},
  typeChoices:[['auto','自動'],['stage','舞台']],wallChoices:[['auto','自動'],['off','關閉']],lightChoices:[['auto','依舞台'],['warm','暖光']],
  LiveLighting,nowSec:()=>0,atShot:()=>0,frameLook:{type:'stage'},scenery:null,LiveVJ:{current:()=> 'off'},
  places:{celestia:'星穹歌劇院'},params:new URLSearchParams(),addEventListener:listen,
  setTimeout:noop,clearTimeout:noop,invalidate:noop,pref:noop,clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x))};
 vm.runInNewContext(readPart(desk,'function el(','const liveFieldKeys=')+
   readPart(desk,'function changeView(','function camLabel(')+
   read('live-stage/pro-show.js')+read('live-stage/show-console.js')+
   '\nwindow.ShowConsole.init();changeView("pro");',ctx);
 const P=window.ProShow,consoleUI=window.ShowConsole;
 const rows=[
  ["crownFan","皇冠展扇","Crown fan","王冠ファン","왕관 부채꼴","皇冠展扇"],
  ["crossSlash","雙側光刃","Cross blades","交差ブレード","교차 광선","双侧光刃"],
  ["skySearch","巨蛋掃天","Dome scan","ドームスキャン","돔 스캔","巨蛋扫天"],
  ["heartbeatPulse","心跳脈動","Heartbeat","ハートビート","심장 박동","心跳脉动"],
  ["prismWave","極光掃色","Aurora wave","オーロラウェーブ","오로라 물결","极光扫色"],
  ["ballyhoo","軌道狂歡","Ballyhoo","旋回スイープ","궤도 회전","轨道狂欢"],
  ["strobeCascade","流星瀑布","Meteor cascade","流星カスケード","유성 폭포","流星瀑布"],
  ["cathedralBeams","聖殿光柱","Cathedral beams","聖堂の光柱","성당 빛기둥","圣殿光柱"],
  ["budokanHalo","武道館聖環","Budokan halo","武道館の光輪","부도칸 빛고리","武道馆圣环"],
  ["scissorSweep","雙翼剪刀斬","Scissor sweep","シザースイープ","가위 스윕","双翼剪刀斩"],
  ["dominoDrop","骨牌連落","Domino cascade","ドミノ連鎖","도미노 연쇄","骨牌连落"],
  ["helixTwirl","雙螺旋光柱","Double helix","二重らせん","이중 나선","双螺旋光柱"],
  ["horizonBurst","地平線爆裂","Horizon burst","地平線バースト","수평선 버스트","地平线爆裂"],
  ["vortexSpin","漩渦星雲","Nebula vortex","星雲の渦","성운 소용돌이","漩涡星云"],
  ["lightningSplit","雷霆裂空","Lightning split","稲妻スプリット","번개 분열","雷霆裂空"],
  ["pendulumSwing","巨擺鐘擺","Pendulum swing","大振り子","큰 진자","巨摆钟摆"],
  ["starburstBloom","星爆放射","Starburst","スターバースト","별빛 방사","星爆放射"],
  ["laserCage","立體光牢","Laser cage","レーザーケージ","레이저 케이지","立体光牢"],
  ["tidalSwell","潮汐湧浪","Tidal swell","潮のうねり","조수 물결","潮汐涌浪"],
  ["mirrorPulse","鏡像爆衝","Mirror pulse","ミラーパルス","미러 펄스","镜像爆冲"],
  ["phoenixRise","鳳凰展翼","Phoenix wings","鳳凰の翼","봉황의 날개","凤凰展翼"],
  ["cyberGrid","賽博光網","Cyber grid","サイバーグリッド","사이버 격자","赛博光网"],
  ["spotlightDuel","雙光對決","Spot duel","スポット対決","스폿라이트 대결","双光对决"],
  ["fireflyDrift","星火漫舞","Firefly drift","蛍の舞","반딧불 춤","星火漫舞"],
  ["thunderStomp","重鼓踏擊","Thunder stomp","雷鳴ストンプ","천둥 스톰프","重鼓踏击"],
  ["grandFinale","武道館終章","Budokan finale","武道館フィナーレ","부도칸 피날레","武道馆终章"]
 ];
 const expectedIds=Array.from(P.catalog.ld,x=>x[0]);
 const newIds=rows.map(row=>row[0]);
 const cards=()=>$('ldMain').querySelectorAll('[data-show-key]').filter(b=>b.dataset.showKey==='ld');
 function open(){
   $('showDesk').click();flush();
   assert.equal(body.dataset.mode,'pro');assert.equal($('showRack').hidden,false);
   assert.equal($('showDesk').getAttribute('aria-expanded'),'true');
   assert.deepEqual(cards().map(b=>b.dataset.value),expectedIds);
   assert.equal(cards().length,38);
   assert.equal(cards().filter(b=>newIds.includes(b.dataset.value)&&!b.disabled).length,26);
 }
 const codes=['zh-TW','en','ja','ko','zh-CN'];
 window.StageLocale.set('zh-TW');flush();open();
 const original=cards(),problems=[];
 for(let i=0;i<codes.length;i++){
   const locale=codes[i];window.StageLocale.set(locale);flush();
   assert.ok(cards().every((b,n)=>b===original[n]),'language change keeps the actual controls');
   const catalog=new Map(Array.from(cards(),b=>[b.dataset.value,b]));
   for(const [id,...labels] of rows){
     const card=catalog.get(id);
     if(card.textContent!==labels[i])problems.push({locale,id,shown:card.textContent});
   }
   assert.equal(catalog.get('whiteMatrix').textContent,['白光矩陣','White matrix','白光マトリクス','백색 매트릭스','白光矩阵'][i]);
   assert.equal(catalog.get('off').textContent,window.StageLocale.t('略過陣型'));
   // Pure display of an already-known formation, not issuing lighting commands.
   singerLighting.cue.ld={effect:'crownFan'};consoleUI.refresh(0);flush();
   assert.equal(catalog.get('crownFan').classList.contains('lit'),true);
   const current=$('ldMeter').textContent;
   if(!current.includes(rows[0][i+1]))problems.push({locale,id:'meter',shown:current});
 }
 // Reopening a dynamic menu in English also passes through the actual observer.
 window.StageLocale.set('en');flush();
 $('showDesk').click();flush();assert.equal($('showRack').hidden,true);open();
 const rebuilt=new Map(Array.from(cards(),b=>[b.dataset.value,b]));
 for(const [id,,label] of rows)if(rebuilt.get(id).textContent!==label)problems.push({locale:'en-reopen',id,shown:rebuilt.get(id).textContent});
 assert.equal(P.version,0,'opening, translating and reading do not take over a light');
 assert.equal(Object.keys(P.snapshot()).length,0);
 assert.deepEqual(Array.from(P.catalog.ld,x=>x[0]),expectedIds);
 console.log('New light formation locale evidence',JSON.stringify({visible:expectedIds.length,newItems:newIds.length,mismatchCount:problems.length,examples:problems.slice(0,5)}));
 assert.deepEqual(problems,[]);
});
function stageLyricHexFixture(){
  const pending=[];let callback=null,observing=false,attributeFilter=[],body;
  const emit=(target,type,other={})=>{if(observing&&target.isConnected&&(type!=='attributes'||attributeFilter.includes(other.attributeName)))pending.push({type,target,...other})};
  class TextNode{
    constructor(s){this.nodeType=3;this._data=String(s);this.parentElement=null}
    get data(){return this._data}set data(s){this._data=String(s);emit(this,'characterData')}
    get isConnected(){return !!this.parentElement?.isConnected}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get textContent(){return this.data}
  }
  class Element{
    constructor(tag,text){
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.dataset={};this.events=new Map();this.offsetWidth=318;this.offsetHeight=400;this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
      if(text!=null)this.append(new TextNode(text))
    }
    get className(){return this.getAttribute('class')||''}set className(s){this.setAttribute('class',s)}
    get title(){return this.getAttribute('title')||''}set title(s){this.setAttribute('title',s)}
    get options(){return this.children.filter(n=>n.tagName==='OPTION')}
    get text(){return this.textContent}set text(s){this.textContent=s}
    get value(){return this.tagName==='OUTPUT'?this.textContent:this.tagName==='SELECT'?this.options.find(o=>o.value===this._value)?.value||'':this._value}
    set value(s){if(this.tagName==='OUTPUT')this.textContent=s;else this._value=String(s)}
    get selectedOptions(){return this.options.filter(n=>n.value===this.value)}
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get nextElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)+1]||null}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){this.append(n)}
    before(...nodes){const p=this.parentElement;if(!p)return;let i=p.childNodes.indexOf(this);for(const n of nodes){n.remove?.();n.parentElement=p;p.childNodes.splice(i++,0,n)}emit(p,'childList',{addedNodes:nodes})}
    remove(){const p=this.parentElement;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
    addEventListener(name,fn){const list=this.events.get(name)||[];list.push(fn);this.events.set(name,list)}
    getBoundingClientRect(){return {x:10,y:20,left:10,right:328,bottom:420,top:20,width:318,height:400}}
    showPopover(){this.popOpen=true} hidePopover(){this.popOpen=false}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
    after(...nodes){const p=this.parentElement;if(!p)return;const i=p.childNodes.indexOf(this)+1;p.childNodes.splice(i,0,...nodes);nodes.forEach(n=>n.parentElement=p);emit(p,'childList',{addedNodes:nodes})}
    prepend(...nodes){for(const n of nodes)n.remove?.();this.childNodes.unshift(...nodes);nodes.forEach(n=>n.parentElement=this);emit(this,'childList',{addedNodes:nodes})}
    removeAttribute(k){this.attrs.delete(k);emit(this,'attributes',{attributeName:k})}
    getContext(){return {drawImage:noop}}
    scrollIntoView(){}
    focus(){const before=document.activeElement;if(before===this)return;document.activeElement=this;before?.onblur?.();this.onfocus?.()}
    blur(){if(document.activeElement===this){document.activeElement=body;this.onblur?.()}}
    select(){this.selections=(this.selections||0)+1}
    querySelectorAll(selector){if(selector==='.font-picker-toolbar button')return this.querySelectorAll('.font-picker-toolbar').flatMap(n=>n.querySelectorAll('button'));const out=[];for(const n of this.children){if(n.matches(selector))out.push(n);out.push(...n.querySelectorAll(selector))}return out}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null}
    set innerHTML(markup){
      // The two trusted production panels use plain static HTML. Represent their
      // element tree, text and attributes; this is not a browser parsing test.
      this.replaceChildren();const stack=[this],voids=new Set(['INPUT','BR','HR','IMG','META','LINK']);
      for(const token of markup.match(/<[^>]+>|[^<]+/g)||[]){
        if(token.startsWith('</')){stack.pop();continue}
        if(!token.startsWith('<')){stack.at(-1).append(new TextNode(token));continue}
        const m=/^<([\w-]+)([^>]*)>/.exec(token);if(!m)continue;
        const child=new Element(m[1]);
        for(const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)){child.setAttribute(a[1],a[2]??'');if(a[1]==='hidden')child.hidden=true;if(a[1]==='disabled')child.disabled=true;if(a[1].startsWith('data-'))child.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=a[2]??'';if(a[1]==='value')child.value=a[2]??''}
        stack.at(-1).append(child);if(!voids.has(child.tagName))stack.push(child)
      }
    }
    get isConnected(){return this===body||!!this.parentElement?.isConnected}
    get firstChild(){return this.childNodes[0]||null}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get children(){return this.childNodes.filter(n=>n.nodeType===1)}
    get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
    set textContent(s){this.replaceChildren(new TextNode(s))}
    append(...nodes){for(const n of nodes){n.remove?.();n.parentElement=this;this.childNodes.push(n)}emit(this,'childList',{addedNodes:nodes})}
    replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];this.append(...nodes)}
    setAttribute(k,v){this.attrs.set(k,String(v));emit(this,'attributes',{attributeName:k})}
    getAttribute(k){return this.attrs.get(k)??null}
    hasAttribute(k){return this.attrs.has(k)}
    get id(){return this.getAttribute('id')||''}set id(v){this.setAttribute('id',v)}
    matches(selector){
      // Relevant actual selector semantics for this synthetic ordinary HTML tree;
      // there are no :is(...) option descendants or editing/script/svg nodes here.
      return selector.replace(/:is\([^)]*\) option/g,'').split(',').some(s=>{
        s=s.trim();if(!s)return false;
        if(s===':popover-open')return !!this.popOpen;
        if(s.startsWith('#'))return this.id===s.slice(1);
        if(s.startsWith('.'))return (this.getAttribute('class')||'').split(' ').includes(s.slice(1));
        const a=/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/.exec(s);
        if(a){const v=a[1].startsWith('data-')?this.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:this.getAttribute(a[1]);return a[2]===undefined?v!=null:v===a[2]}
        return this.tagName===s.toUpperCase()
      })
    }
    closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null}
    showModal(){this.open=true}close(){this.open=false;this.onclose?.()}click(){this.onclick?.();for(const fn of this.events.get('click')||[])fn({target:this})}
  }
  class Observer{
    constructor(fn){callback=fn}
    observe(_node,options){observing=true;attributeFilter=options.attributeFilter||[]}disconnect(){observing=false;pending.length=0}
  }
  const flush=()=>{let limit=30;while(pending.length){assert.ok(limit--,'locale observer is bounded');callback(pending.splice(0))}};
  body=new Element('body');const events=new Map();const listen=(name,fn)=>{const list=events.get(name)||[];list.push(fn);events.set(name,list)};
  const document={body,activeElement:body,createElement:tag=>new Element(tag),documentElement:new Element('html'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Local lyric inspector explains an invalid submitted hex colour without changing the preference',()=>{
 const {body,document,window,Option,flush,listen}=stageLyricHexFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),src=read('live-stage/lyric-controls.js'),css=read('live-stage/lyric-controls.css');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<div id="msg"');
 const $=id=>document.getElementById(id),opts={},track={world:{scene:'tidal'}};
 const J={faceOf:()=>({}),layoutText:noop,metrics:new Map(),glyphs:new Map()};
 let writes=0,invalidated=0;
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'basic',initDone:false,opts,track,J,authored:[],
  session:{},params:new URLSearchParams(),letterPlans:new WeakMap(),innerWidth:1100,innerHeight:760,
  addEventListener:listen,persist:()=>writes++,invalidate:()=>invalidated++,fetch:()=>{throw Error('No network allowed')},
  localStorage:{getItem:()=>null,setItem:()=>{throw Error('No real persistence')}},requestAnimationFrame:()=>{throw Error('No real renderer')}};
 // Exact vendor colour math; no rendering, font scan or song data.
 const engine=read('public/vendor/jizura/jizura-engine.js');
 const fn=k=>{const i=engine.indexOf(k),j=engine.indexOf('\n};',i);assert.ok(i>=0&&j>i);return engine.slice(i,j+3)};
 const script=part(desk,'function el(','let msgTimer;')+part(desk,'function changeView(','function camLabel(')+fn('J.hex =')+'\n'+fn('J.contrast =')+
  '\n'+read('public/js/font-picker.js')+'\n'+src+'\nchangeView("basic");';
 vm.runInNewContext(script,ctx);document.dispatchEvent({type:'DOMContentLoaded'});
 const api=window.LiveLyrics;api.prepare();window.StageLocale.set('zh-TW');flush();
 const launcher=$('openLyricControls'),panel=$('lyricControls');
 launcher.focus();launcher.click();flush();assert.equal(panel.hidden,false);assert.equal(body.dataset.mode,'basic');
 const getColour=k=>{const input=$('lc-'+k),row=input.parentElement,hex=row.querySelector('.lc-hex');assert.ok(hex);return {input,row,hex}};
 const {hex,row}=getColour('text'),before=JSON.stringify(api.state),initialColour=hex.value,startWrites=writes,startInvalid=invalidated;
 hex.focus();hex.value='#FFF';assert.equal(hex.oninput(),false);
 assert.equal(writes,startWrites);assert.equal(JSON.stringify(api.state),before);
 hex.onkeydown({key:'Enter',stopPropagation:noop,preventDefault:noop});flush();
 const shown=row.querySelector('[role=status]');
 const observed={entered:hex.value,selectCalls:hex.selections,ariaInvalid:hex.getAttribute('aria-invalid'),shown:!shown?.hidden&&!!shown,actual:api.colour('text'),writes:writes-startWrites,label:row.textContent};
 hex.blur();flush();assert.equal(hex.value,initialColour);
 assert.equal(invalidated,startInvalid);assert.equal(JSON.stringify(api.state),before);
 console.log('lyric hex invalid submit',JSON.stringify(observed));
 assert.ok(observed.shown,'an explicitly submitted invalid six-digit colour has visible format guidance');
 assert.equal(observed.ariaInvalid,'true');

 assert.match(observed.label,/請輸入六位色碼/);
 assert.match(css,/#lyricControls \.lc-hex-error\{grid-column:1\/-1;/);
 const submit=field=>{field.onkeydown({key:'Enter',stopPropagation:noop,preventDefault:noop});flush()};
 function fieldError(k){const f=getColour(k);const hint=f.row.querySelector('[role=status]');assert.ok(hint);return {...f,hint}}
 function assertClear({hex,hint}){
   assert.equal(hint.hidden,true);assert.equal(hint.textContent,'');
   assert.equal(hex.getAttribute('aria-invalid'),null);assert.equal(hex.getAttribute('aria-describedby'),null)
 }
 function assertVisible({hex,hint},message){
   assert.equal(hint.hidden,false);assert.equal(hex.getAttribute('aria-invalid'),'true');
   assert.equal(hex.getAttribute('aria-describedby'),hint.id);assert.ok(hint.id);assert.equal(hint.textContent,message);
   assert.equal(document.activeElement,hex);
 }
 const canonical='請輸入六位色碼，例如 #F4B855',languages=[
   ['en','Enter six hex digits, e.g. #F4B855.'],
   ['ja','6桁の色コードを入力してください（例 #F4B855）。'],
   ['ko','6자리 색상 코드를 입력하세요(예 #F4B855).'],
   ['zh-CN','请输入六位色码，例如 #F4B855'],['zh-TW',canonical]
 ];
 // All four actual rows, unsupported partial input does not distract while
 // typing, explicit Enter gives an explanation without preference writes.
 for(const key of ['text','accent','progress','stroke']){
   const field=fieldError(key);const current=JSON.stringify(api.state),currentRevision=api.revision,swatch=field.input.value,prior=field.hex.value,w=writes,d=invalidated;
   assertClear(field);field.hex.focus();field.hex.value='G12345';
   assert.equal(field.hex.oninput(),false);assertClear(field);
   submit(field.hex);assertVisible(field,canonical);
   const node=field.hint.firstChild,selectionCount=field.hex.selections;
   submit(field.hex);assertVisible(field,canonical);
   assert.ok(field.hint.firstChild===node,'repeat invalid Enter reuses the visible explanation');
   assert.equal(field.hex.selections,selectionCount+1);
   for(const [locale,message] of languages){
     window.StageLocale.set(locale);flush();assertVisible(field,message);
     assert.ok(field.hint.firstChild===node)
   }
   assert.equal(field.hex.value,'G12345');assert.equal(field.input.value,swatch);
   assert.equal(JSON.stringify(api.state),current);assert.equal(api.revision,currentRevision);assert.equal(writes,w);assert.equal(invalidated,d);
   assert.equal(api.state[key],null,'an invalid manual value never disables the automatic colour');
   field.hex.blur();flush();assertClear(field);assert.equal(field.hex.value,prior);assert.equal(writes,w)
 }
 const text=fieldError('text'),accent=fieldError('accent'),progress=fieldError('progress'),stroke=fieldError('stroke');
 // Correcting invalid input to the existing valid format applies exactly
 // through the original input/Enter handlers. No new storage or validation semantics.
 text.hex.focus();text.hex.value='#xyzxyz';assert.equal(text.hex.oninput(),false);submit(text.hex);
 assertVisible(text,canonical);const w=writes;
 text.hex.value='#A1b2C3';assert.equal(text.hex.oninput(),true);flush();assertClear(text);
 assert.equal(api.state.text,'#a1b2c3');assert.equal(opts.lyricDetails.text,'#a1b2c3');assert.equal(writes,w+1);
 assert.equal(text.input.value,'#a1b2c3');
 submit(text.hex);assertClear(text);assert.equal(text.hex.value,'#A1B2C3');assert.equal(document.activeElement,body);
 // Manual six digits without # remain valid, blur is still just the original
 // resolved-value display; invalid cancelled input must never become a manual value.
 accent.hex.focus();accent.hex.value='012345';assert.equal(accent.hex.oninput(),true);flush();accent.hex.blur();assertClear(accent);
 assert.equal(api.state.accent,'#012345');assert.equal(accent.hex.value,'#012345');
 accent.hex.focus();accent.hex.value='#ABC';accent.hex.oninput();submit(accent.hex);assertVisible(accent,canonical);
 const beforeCancel=JSON.stringify(api.state),cancelWrites=writes;
 progress.hex.focus();flush();assertClear(accent);assert.equal(accent.hex.value,'#012345');assertClear(progress);
 assert.equal(JSON.stringify(api.state),beforeCancel);assert.equal(writes,cancelWrites);
 // Keyboard Escape retains the original stopPropagation + blur cancellation.
 progress.hex.value='#FFF';progress.hex.oninput();submit(progress.hex);assertVisible(progress,canonical);
 let stopped=0;progress.hex.onkeydown({key:'Escape',stopPropagation:()=>stopped++});flush();
 assert.equal(stopped,1);assertClear(progress);assert.equal(progress.hex.value,api.colour('progress').toUpperCase());assert.equal(writes,cancelWrites);
 // Incomplete typing then ordinary blur without explicit Enter remains the old quiet reset.
 stroke.hex.focus();stroke.hex.value='#1';assert.equal(stroke.hex.oninput(),false);assertClear(stroke);
 stroke.hex.blur();assertClear(stroke);assert.equal(stroke.hex.value,api.colour('stroke').toUpperCase());assert.equal(writes,cancelWrites);
 // Close while an error is showing and reopen; no stale invalid guidance.
 stroke.hex.focus();stroke.hex.value='#F';stroke.hex.oninput();submit(stroke.hex);assertVisible(stroke,canonical);
 $('lc-close').click();flush();assert.equal(panel.hidden,true);assertClear(stroke);
 launcher.focus();launcher.click();flush();assert.equal(panel.hidden,false);assertClear(stroke);
 assert.equal(stroke.hex.value,api.colour('stroke').toUpperCase());assert.equal(JSON.stringify(api.state),beforeCancel);assert.equal(writes,cancelWrites);
 // Existing color picker and Auto reset still operate unaffected.
 stroke.input.focus();stroke.input.value='#112233';stroke.input.oninput();flush();
 assert.equal(api.state.stroke,'#112233');assertClear(stroke);
 stroke.row.querySelector('button').click();flush();assert.equal(api.state.stroke,null);assertClear(stroke);

});

test('Chat drifts slowly inside the chosen framing, holds still on request, and dissolves except on a TAKE',()=>{
  function boot(saved){
    let now=1000;
    const store={value:saved?JSON.stringify(saved):null};
    const window={ready:true,StageHost:null,dispatchEvent(){}};
    const drawn=[];
    const context={window,params:new URLSearchParams(),performance:{now:()=>now},Event:class{},invalidate(){},
      localStorage:{getItem:()=>store.value,setItem:(_k,v)=>{store.value=v}},rescueBust:{active:false},bus:{frozen:false},
      audio:{paused:true,currentTime:0,duration:100},track:{world:{scene:'aurora'}},quickTweaks:{steady:false,lessFx:false},
      mix:(a,b,u)=>a+(b-a)*u,smooth:(a,b,v)=>{const u=Math.max(0,Math.min(1,(v-a)/(b-a)));return u*u*(3-2*u)},
      paper:()=>({canvas:{},save(){},restore(){},clearRect(){},drawImage:img=>drawn.push(img)})};
    vm.runInNewContext(read('live-stage/stinger.js'),{window});
    const {has}=window.StageStinger;
    window.StageStinger={has,prepare(){},draw:(ctx,kind,closing,opening)=>ctx.log.push(['wipe',+closing.toFixed(2),+opening.toFixed(2),kind])};
    vm.runInNewContext(read('live-stage/talk-camera.js'),context);
    return {talk:window.TalkCamera,context,window,store,drawn,wait:s=>{now+=s*1000}};
  }
  const presets=[['waist',.94,2.09],['chest',.69,2.08],['close',.50,2.07],['face',.37,2.06]];
  for(const [frame,preset,air] of presets)for(const [position,size,lift] of [['left',80,-10],['center',100,0],['right',120,10]]){
    const {talk,wait}=boot({frame,position,size,lift}),home=preset*100/size,top=air-home*lift/100;
    talk.set(true);
    const x={left:-.38,center:0,right:.38}[position];
    let before,yaw=[0,0];
    for(let i=0;i<200*30;i++){
      wait(1/30);
      const v=[...talk.rig.keys[0].v];
      assert.ok(v[0]<=home+1e-9,'never wider than the operator chose');
      assert.ok(Math.abs(v[1]+v[0]/2-top)<1e-9,'the air above the hair is fixed');
      assert.equal(v[5],x,'the space kept for overlays does not move');
      if(before)assert.ok(Math.abs(v[2]-before[2])*30<8&&Math.abs(v[0]-before[0])*30<.12,'no jump between setups');
      yaw=[Math.min(yaw[0],v[2]),Math.max(yaw[1],v[2])];before=v
    }
    assert.ok(yaw[0]<-8&&yaw[1]>8&&yaw[0]>-16&&yaw[1]<16);
    assert.ok(talk.rig.extent.every(({v})=>v[0]<=home+1e-9&&v[5]===x),'captions clear the trimmed framing');
    talk.configure({motion:false});
    const still=JSON.stringify(talk.rig.keys[0].v);
    wait(20);assert.equal(JSON.stringify(talk.rig.keys[0].v),still);
    assert.ok(talk.lightClock>0&&talk.animating,'the lights do not need a moving camera');
    talk.configure({light:'soft'});assert.equal(talk.lightClock,0);assert.equal(talk.animating,false,'nothing moves, nothing redraws');
    talk.configure({motion:true});wait(5);const a=talk.rig.keys[0].v[2];wait(5);
    assert.notEqual(talk.rig.keys[0].v[2],a,'the camera does not need moving lights');
    assert.equal(talk.lightClock,0);
    talk.configure({light:'off'});assert.equal(talk.lightClock,0)
  }
  const desk=boot();desk.talk.set(true);desk.wait(2);
  desk.context.quickTweaks.steady=true;assert.ok(desk.talk.lightClock>0&&desk.talk.rig.keys[0].v[2]===0);
  desk.context.quickTweaks.lessFx=true;assert.equal(desk.talk.lightClock,0);assert.equal(desk.talk.animating,false);
  assert.equal(desk.talk.settings.motion,true,'quick tweaks never rewrite the saved choice');
  const odd=boot({frame:'toString',size:'110',lift:null,light:'strobe',motion:1}).talk.settings;
  assert.deepEqual([odd.frame,odd.size,odd.lift,odd.light,odd.motion],['waist',100,0,'drift',true]);
  const far=boot({size:900,lift:-99.4}).talk;
  assert.deepEqual([far.settings.size,far.settings.lift],[120,-10]);
  far.configure({size:NaN,lift:Infinity});assert.deepEqual([far.settings.size,far.settings.lift],[120,-10]);
  const f=boot(),program={width:1920,height:1080};
  f.talk.set(true);
  assert.equal(f.talk.hold(program),true);
  f.wait(.5);assert.equal(f.talk.hold(program),true);
  assert.equal(f.drawn.length,1,'one held picture for the whole transition');
  f.wait(1.3);assert.equal(f.talk.hold(program),false);
  f.talk.cancel();assert.equal(f.talk.hold(program),false,'a TAKE is a cut');
  f.talk.set(true);f.window.StageHost={lyricsHidden:true};
  assert.equal(f.talk.hold(program),false,'an old picture cannot bring hidden lyrics back');
  f.window.StageHost=null;assert.equal(f.talk.hold(program),false);
  // Hiding lyrics halfway drops the old picture. One drawn while hidden is safe.
  const ink=()=>{const log=[];return {log,canvas:program,save(){},restore(){},fillRect(){log.push(['fill',this.globalAlpha])},drawImage(image){log.push(['old',this.globalAlpha,image])}}};
  f.talk.set(false);assert.equal(f.talk.hold(program),true);
  f.window.StageHost={lyricsHidden:true};assert.equal(f.talk.hold(program),false);
  f.talk.paint(ink());f.talk.set(true);assert.equal(f.talk.hold(program),true,'lyrics stay hidden, the transition still plays');
  // An animated wipe closes over the old picture and opens on the new one. Never both.
  for(const kind of ['tide','drape','star','slash']){
    const d=boot({transition:kind}),shot=()=>{const c=ink();d.talk.hold(program);d.talk.paint(c);return c.log};
    d.talk.set(true);assert.deepEqual(shot().map(x=>x[0]),['old','wipe']);
    const seen=[];for(let i=0;i<80;i++){d.wait(.03);seen.push(shot())}
    assert.deepEqual(seen.at(-1),[]);
    for(const log of seen.filter(x=>x.length)){
      const [,closing,opening,name]=log.at(-1);
      assert.equal(name,kind);assert.equal(log.length,closing<1?2:1);assert.ok(closing===1||opening===0)
    }
    // Leaving for the streamer's scene is one wipe: it closes, waits, and opens at the very end.
    d.talk.vacate('empty');shot();d.wait(1.3);assert.deepEqual(shot(),[['wipe',1,0,kind]]);assert.equal(d.talk.dissolve,null);
    assert.equal(d.talk.animating,true,'a closed wipe keeps moving while VTS changes');
    for(const next of ['cover','parked','cover','empty']){
      d.talk.vacate(next);assert.equal(d.talk.dissolve,null,'already closed, so the host may go on at once');
      assert.deepEqual(shot(),[['wipe',1,0,kind]])
    }
    d.talk.set(false);assert.equal(d.talk.dissolve,null,'show or chat makes no difference behind a closed wipe');
    d.talk.vacate('off');assert.deepEqual(shot(),[['wipe',1,0,kind]]);d.wait(.5);
    const [part]=shot();assert.ok(part[1]===1&&part[2]>0&&part[2]<1);d.wait(1);assert.deepEqual(shot(),[])
  }
  const calm=boot({transition:'star'});calm.context.quickTweaks.lessFx=true;calm.talk.set(true);
  assert.equal(calm.talk.dissolve.kind,'focus','fewer effects also means the quiet change');
  const old=boot({transition:'star'});old.window.StageStinger.has=()=>false;old.talk.set(true);
  assert.equal(old.talk.dissolve.kind,'focus','a lost graphics context falls back as well');old.talk.vacate('empty');
  assert.equal(old.talk.dissolve.kind,'focus');
  const reload=boot();reload.window.ready=false;reload.talk.vacate('empty');assert.equal(reload.talk.dissolve,null);
  assert.equal(boot({transition:'spin'}).talk.settings.transition,'tide');
  const off=boot({motion:false});
  off.talk.configure({position:'left'});
  assert.equal(JSON.parse(off.store.value).motion,false)
});
