'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { fit, sampler, outline, clear } = require('../live-stage/integrations/host/full-body.cjs');
const { createLiveStage } = require('../electron/live-stage');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const host = name => read('live-stage/integrations/host/'+name);

test('A next-bar auto return and the desk tally follow the same explicit triple meter',()=>{
  const nodes=new Map(),printed={},audio={paused:false,currentTime:1.1},bus={mode:'manual',pg:0,pv:1};
  const track={zero:0,beat:.5,audio:{timeSignature:'3/4'},meta:{duration:90},musicOnly:true,phrases:[{start:2.7}]};
  const $=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true});return nodes.get(id)};
  let released=0,proRelease=0;
  const ctx={$,track,audio,bus,view:'basic',plan:[{start:0,end:8,length:0,section:'verse'}],
    ProShow:{release(){proRelease++;}},release(){released++;bus.mode='auto';},sectionName:{verse:'Verse'},
    print:(id,v)=>{printed[id]=v;},atShot:()=>0,programRig:()=>({name:'locked',edited:true}),
    nowSec:()=>1, setMacro(){},invalidate(){}};
  ctx.globalThis=ctx;
  vm.runInNewContext(read('live-stage/dispatch.js')+'\nglobalThis.probe={schedule:returnControl,tick:dispatchTick,read:updateDispatch,due:()=>dispatch.due,reset:cancelDispatch};',ctx);
  const api=ctx.probe;
  function arm(how,t,paused=false,mode='manual'){
    api.reset();bus.mode=mode;audio.paused=paused;audio.currentTime=t;$('returnAt').value=how;
    api.schedule();return api.due();
  }
  const shown=t=>{api.read(t);return printed.bars;};
  assert.equal(arm('bar',1.1),1.5);api.tick(1.49);assert.equal(released,0);api.tick(1.5);
  assert.equal(released,1);assert.equal(proRelease,1);
  assert.equal(shown(1),'1 小節 · 3 拍');assert.equal(shown(1.5),'2 小節 · 1 拍');
  assert.equal(arm('bar',1.43),1.5);assert.equal(arm('bar',1.46),3); // original 55 ms lead margin
  for(const sig of ['4/4','6/8','',undefined]){
    track.audio.timeSignature=sig;
    assert.equal(arm('bar',1.1),2);assert.equal(shown(1.5),'1 小節 · 4 拍');assert.equal(shown(2),'2 小節 · 1 拍');
  }
  track.audio.timeSignature='3/4';track.zero=.25;track.beat=.75;
  assert.equal(arm('bar',1.88),2.5);assert.equal(shown(2.5),'2 小節 · 1 拍');
  assert.equal(arm('beat',1.4),1.75);assert.equal(arm('phrase',1.4),2.7);
  assert.equal(arm('phrase',3),8);
  assert.equal(arm('now',1),null);assert.equal(arm('bar',1,true),null);assert.equal(arm('bar',1,false,'auto'),null);
  assert.equal(released,4);assert.equal(proRelease,4);
  track.meta.duration=2.2;assert.equal(arm('bar',1.88),2.2-.01);
  const lang={},guide={StageLocale:{add(data){Object.assign(lang,data);}}};
  vm.runInNewContext(read('live-stage/lang-guide.js'),{window:guide});
  const key=Object.keys(lang).find(k=>k.includes('3/4')&&k.includes('立即交還'));
  assert.ok(key&&read('live-stage/handbook.js').includes(key));assert.equal(lang[key].length,5);
  assert.ok(lang[key].every(line=>line.includes('3/4')));
});

const noop = () => {};
const wait = () => new Promise(resolve=>setImmediate(resolve));

test('recording picker selects the take used for editing, replay, segment range and JSON export',async()=>{
  const nodes=new Map(),files=[],snapshots=[];
  const node=()=>({value:'',disabled:false,options:[],click(){if(!this.disabled)this.onclick?.();},
    classList:{toggle(){}},append(){},showModal(){this.open=true;},close(){this.open=false;}});
  const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const ctx={window:{},$,el:tag=>tag==='a'?{click(){files.push(this.download);}}:node(),params:{has:k=>k==='demo'},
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
test('Timeline draws normalized host envelopes at song scale and keeps byte maps unchanged',()=>{
  const engine=vm.createContext({});
  for(const name of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('live-stage/engine/'+name+'.js'),engine);
  const plan=(energy,energyRate)=>engine.LivePV.plan({beatmap:{duration:12,bpm:120,energy,energyRate}});
  const fractions=Array.from({length:13},(_,i)=>.35+.55*Math.abs(Math.sin(i/14)));
  const track=plan(fractions);
  assert.equal(track.waveform.energyRate,13/12);
  assert.deepEqual(track.waveform.energy,fractions);
  assert.deepEqual(Array.from(track.audio.energy),fractions.map(Math.round));
  assert.equal(plan(fractions,2).waveform.energyRate,2);
  assert.equal(plan([0,1,0,1]).waveform,undefined);
  const bytes=plan(Array(600).fill(120),50);
  assert.equal(bytes.waveform,undefined);
  assert.equal(bytes.audio.energyRate,50);
});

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

test('Deleting the PVW camera only cancels its not-yet-started background AUTO, without taking its fallback',()=>{
  const part=(file,name)=>{
    const fn=read('live-stage/'+file).match(new RegExp('^function '+name+'\\([^]*?\\n\\}','m'));
    assert.ok(fn,name);return fn[0];
  };
  const code=['takeover','assignCamera','take','tickBus','swapBuses'].map(n=>part('director.js',n))
    .concat(part('layers.js','finishLayers'),part('bank.js','commitCameras'),part('bank.js','removeCamera')).join('\n');
  function setup({target=6,remove=6,accept=true,delay=0,bkg=true,aux='',frozen=false,pending=null,interlude=false}={}){
    const bus={pg:4,pv:target,mode:'manual',level:0,run:null,frozen,transition:'mix'};
    const rigs=Array.from({length:8},(_,i)=>({id:i+1,trigger:i>=6?'pre':'song',preRoll:5}));
    const layers={next:[bkg,true],auxPV:aux,auxPG:'',me:{src:[0,1,2,3]},fx:[{src:2,value:0}]};
    const opts={seconds:.8,keySrc:2,wallSrc:0,ledSrc:0,transition:'mix'},changes=[];
    let clock=0;
    const env={api:{},bus,rigs,layers,opts,baseline:{...opts},BASE_CAMS:6,editedIndex:remove,camLabel:i=>'CAM '+(i+1),
      FlyDesk:{state:{pending,interlude},chosen:noop,finish:noop,removedCamera:noop},window:{},dispatch:{},dirty:false,plan:[],
      cancelDispatch:noop,runIn:noop,armCamera:noop,onAirCamera:noop,reindexCameras:noop,rebuildSources:noop,
      remapShowCams:i=>changes.push(i),schedule:()=>[],syncControls:noop,invalidate:noop,$:()=>({close:noop}),notice:noop,
      nowSec:()=>clock,hasStill:false,keepClock:false,confirm:()=>{clock+=delay;return accept},clamp:v=>Math.max(0,Math.min(1,v)),mix:(a,b,f)=>a+(b-a)*f,
      setLayer:(i,value)=>{layers.fx[i].value=value}};
    vm.runInNewContext(code+'\nObject.assign(api,{take,assignCamera,tickBus,removeCamera});',env);
    return {bus,rigs,layers,changes,...env.api,tick:t=>{clock=t;env.api.tickBus(t)}};
  }
  // CAM 5 is live; CAM 7 is waiting in the five-second pre-roll. A modal
  // can remain open past its deadline without any render tick advancing it.
  for(const delay of [0,6]){
    const s=setup({delay});s.take(true);s.tick(.2);
    assert.equal(s.bus.run.start,5);assert.equal(s.bus.level,0);s.removeCamera();
    assert.deepEqual(s.changes,[6]);assert.equal(s.bus.run,null);s.tick(7);
    assert.equal(s.rigs[s.bus.pg].id,5);assert.equal(s.layers.fx[0].value,0);
    s.assignCamera(true,2);s.take(true);s.tick(8);assert.equal(s.rigs[s.bus.pg].id,3);
    s.assignCamera(true,1);s.take(false);assert.equal(s.rigs[s.bus.pg].id,2);
  }
  // Cancel keeps CAM 7; deleting an earlier slot keeps the same physical target CAM 8.
  for(const [cfg,id] of [[{accept:false},7],[{target:7},8]]){
    const s=setup(cfg);s.take(true);s.tick(.2);s.removeCamera();s.tick(6);
    assert.equal(s.rigs[s.bus.pg].id,id);assert.equal(s.layers.fx[0].value,1);
  }
  // A KEY-only take changes the KEY, not the PGM camera.
  const key=setup({bkg:false});key.take(true);key.removeCamera();key.tick(1);
  assert.equal(key.rigs[key.bus.pg].id,5);assert.equal(key.layers.fx[0].value,1);
  for(const cfg of [{aux:'me'},{aux:'still'},{frozen:true},{pending:{settings:{seconds:.8}}},{interlude:true}]){
    const s=setup(cfg);s.take(true);s.tick(.2);s.removeCamera();assert.ok(s.bus.run);
    s.tick(6);assert.equal(s.layers.auxPG,cfg.aux||'');assert.equal(s.layers.fx[0].value,1);
  }
  const started=setup();started.take(true);started.tick(5);assert.equal(started.bus.level,0);
  started.removeCamera();assert.ok(started.bus.run); // Deadline reached: not a pre-roll cancellation.
  const cut=setup();cut.take(false);assert.equal(cut.rigs[cut.bus.pg].id,7);assert.equal(cut.bus.run,null);
  cut.removeCamera();assert.equal(cut.rigs[cut.bus.pg].id,1); // Already on air: existing fallback.
  // Once the target is actually mixed in, keep the existing on-air removal behavior.
  const mid=setup();mid.take(true);mid.tick(5.4);assert.ok(mid.bus.level>0&&mid.bus.level<1);
  mid.removeCamera();assert.equal(mid.bus.level,0);assert.equal(mid.bus.run,null);mid.tick(6);
  assert.equal(mid.rigs[mid.bus.pg].id,5);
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
    names:[],portraitFamilies:{},families:{},routeGroups:{},tracks:{},BASE_CAMS:6,MAX_CAMS:12,bounds:Array(10).fill([0,1]),Option:class{},DEFAULT_DIRECTOR_RULES:{profiles:{}},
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
  for(const code of ['zh-TW','en','ja','ko','zh-CN','es']){
    dict.set(code);assert.equal(dict.t(label),dict.t('散景強度')+' · '+dict.t('恢復自動'));
    if(code!=='zh-TW'){assert.notEqual(dict.t(label),label);assert.notEqual(dict.t(short),short)}
  }
});

test('only explicit VTS refit can measure a small outline, and it must enlarge before returning',async()=>{
  const small=draw({height:.21,width:.08});
  assert.equal(outline(small),null);
  assert.equal(outline(draw({empty:true}),true),null);
  let box=outline(small,true);
  assert.ok(box);assert.equal(clear(box),false);
  const probe=sampler(),reading=probe.sample(true);
  for(let i=0;i<3;i++)probe.receive({width:1280,height:2560,grid:small});
  assert.deepEqual(await reading,box);
  let saved=false,moves=0;
  const opts={sample:async()=>box,guard:{capture:()=>{saved=true},withModel:fn=>fn({size:-97.8},(pos,check)=>{
    check();assert.ok(saved);assert.ok(pos.size>-97.8);moves++;box=outline(draw())
  })},cancelled:()=>false,status:noop,wait:noop};
  await assert.rejects(fit(opts),/角色大小異常/);
  assert.equal(saved,false);
  assert.equal(await fit({...opts,refit:true}),true);
  assert.equal(moves,1);assert.equal(clear(box),true)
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
      confirm:()=>ctx.answer,$:id=>nodes[id]??=(id==='editor'?{close:noop}:{addEventListener:noop}),on:(id,fn)=>{handlers[id]=fn},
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
test('Editing the M/E controls during replay does not rewrite interned takes or their saved macro',async()=>{
  const takes=read('live-stage/takes.js'),ly=read('live-stage/layers.js');
  const range=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  const opts={place:'studio'},rigs=[{id:0},{id:1}],original={mode:'split',src:[0,2,3,1],level:.5};
  const config={next:[true],me:original,fx:[{src:1,alpha:35}]};
  const event={opt:0,settings:1,rig:2,cue:3,look:-1,pg:0,pv:1,auxPG:'me',auxPV:'',values:[.2],level:0,src:0,transition:'cut',fade:0};
  const take={name:'Original',start:0,end:3,letters:[],seed:4,data:[opts,config,rigs,{start:0,end:3}],events:[{...event,t:0},{...event,t:1}]};
  const macro={...take,name:'Macro',macro:true},bank=[take,macro],session={bank,dbKey:'song',selected:0};
  const ui={},ops={},saved=[],downloads=[],json=JSON.stringify(take),originalState={me:{mode:'mix',src:[1,0,2,3],level:.65}};
  const input=id=>ui[id]??={};input('rangeFrom').value=.2;input('rangeTo').value=2;input('passLabel').value='sub-cut';
  session.db={transaction:()=>({objectStore:()=>({put:(v,key)=>saved.push([key,JSON.stringify(v)])})})};
  const ctx={window:{},session,opts,rigs,layers:originalState,bus:{},busRig:new Map(),macros:[],liveLook:null,showSeed:1,dirty:false,
    cueKey:'song',audio:{ended:false,currentTime:0},lineOverrides:new Map(),authored:[],preparedLevel:0,prepareLetters:noop,playSong:noop,reindexCameras:noop,rebuildSources:noop,makeShow:noop,
    cancelDispatch:noop,invalidate:noop,readLayer:noop,syncControls:noop,release:noop,takeTally:noop,notice:noop,print:noop,
    currentPass:()=>bank[session.selected],pickPass:i=>{session.selected=i},$:input,on:(k,fn)=>{ops[k]=fn},
    clamp:(n,a,b)=>Math.max(a,Math.min(n,b)),el:()=>({click:noop}),URL:{createObjectURL:b=>(downloads.push(b.parts[0]),'blob:test')},
    Blob:class{constructor(parts){this.parts=parts}},setTimeout:noop};
  const api=vm.runInNewContext(range(takes,'function loadLetters(','function takeTally(')+
    range(takes,'function saveSegment(','async function openTakes(')+range(takes,'function persistPass(','function intern(')+
    range(ly,"for(let i=0;i<4;i++)$('sub'+i)",'const send=mode=>')+
    range(takes,"on('exportPass',","audio.addEventListener('ended'")+';({playPass,setReplay,saveSegment,getLayers:()=>layers})',ctx);
  for(const [selection,delta] of [[0,0],[1,10]]){
    session.selected=selection;
    ctx.audio.currentTime=delta+.2;await api.playPass(!!delta);assert.equal(session.play.take,bank[selection]);
    input('sub1').onchange({target:{value:'1'}});input('subMix').oninput({target:{value:'22'}});
    input('subLayout').onchange({target:{value:'pip'}});
    assert.equal(JSON.stringify(api.getLayers().me),JSON.stringify({mode:'pip',src:[0,1,3,1],level:.22}));
    assert.equal(JSON.stringify(take),json,'editing the output must not rewrite the source take shared by the macro');
    assert.equal(macro.data,take.data);
    api.setReplay(delta+.25);assert.equal(api.getLayers().me.mode,'pip','live edit lasts while this operation point is active');
    api.setReplay(delta+1);
    assert.equal(JSON.stringify(api.getLayers().me),JSON.stringify(original));
    assert.equal(api.getLayers().fx[0].value,.2);assert.equal(config.fx[0].value,undefined);
    api.setReplay(delta+4);assert.equal(session.play,null);assert.equal(api.getLayers(),originalState);
    ops.exportPass();assert.equal(downloads.at(-1),JSON.stringify(bank[selection]));
  }
  session.selected=0;api.saveSegment();
  assert.equal(saved.length,1);assert.equal(saved[0][0],'song');
  const persisted=JSON.parse(saved[0][1]);
  assert.equal(JSON.stringify(persisted[1]),json);assert.deepEqual(persisted.map(t=>t.data[1].me),[original,original,original]);
});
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

test('Sending M/E or still to PVW supersedes a recalled memory before a later CUT or AUTO',()=>{
  const director=read('live-stage/director.js'),layer=read('live-stage/layers.js'),fly=read('live-stage/fly-desk.js');
  const fn=(s,n,indent='')=>{
    const m=s.match(new RegExp('^'+indent+'function '+n+'\\([^]*?\\n'+indent+'\\}','m'));
    assert.ok(m,n);return m[0];
  };
  const bind=layer.slice(layer.indexOf(' const send=mode=>{'),layer.indexOf(" on('stillStore'"));
  const monitor=layer.match(/^\s*\$\('pvMode'\)\.onchange=.*$/m)[0];
  const code=['takeover','assignCamera','take','tickBus','swapBuses'].map(n=>fn(director,n))
    .concat(['baseLayers','finishLayers','setLayer'].map(n=>fn(layer,n)),
      ['okCue','recall','chosen','finish','applyPosition'].map(n=>fn(fly,n,' ')),bind,monitor).join('\n');
  function setup(){
    const bus={mode:'manual',pg:4,pv:0,level:0,run:null,transition:'mix'},
      layers={next:[true,false,false,false,false,false,false],auxPG:'',auxPV:'',preview:'raw',
        fx:Array.from({length:6},()=>({src:0,value:0})),me:{mode:'split',src:[0,1,2,3]}},
      state={drafts:{},pending:null,preview:null,program:{dx:.67}},opts={seconds:.8,keySrc:0,transition:'mix'},
      copy=x=>JSON.parse(JSON.stringify(x)),memory=[{cam:2,rig:{name:'M1'},trim:{dx:.13},settings:{keySrc:1,seconds:.5,transition:'dip'},
        fx:copy(layers.fx),me:{mode:'pip',src:[3,2,1,0]},aux:''}];memory[0].fx[1]={src:1,value:1};
    const ui={},get=id=>ui[id]??=(id==='memoryMode'?{value:'pv'}:{}),notices=[],busRig=new Map(),api={};
    const env={api,bus,layers,opts,state,memory,busRig,layerNames:Array(6).fill(''),rigs:Array.from({length:6},()=>({trigger:'song'})),
      FlyDesk:{state},dispatch:{},copy,channels:[0,1,2,3,4,5],hasStill:true,window:{},session:{play:false},dirty:false,
      $:get,on:(id,f)=>{get(id).onclick=f},notice:m=>notices.push(m),update:noop,readLayer:noop,resolveShowWall:noop,syncControls:noop,
      invalidate:noop,armCamera:noop,onAirCamera:noop,cancelDispatch:noop,waiting:()=>!bus.level&&!bus.run,
      nowSec:()=>0,clamp:n=>Math.min(1,Math.max(0,n)),mix:(a,b,f)=>a+(b-a)*f};
    vm.runInNewContext(code+'\nObject.assign(FlyDesk,{chosen,finish,applyPosition});Object.assign(api,{take,tickBus,recall});',env);
    return {bus,layers,opts,state,memory,busRig,ui,notices,...api};
  }
  for(const [id,src] of [['subPV','me'],['stillPV','still']])for(const auto of [false,true]){
    const s=setup(),saved=JSON.stringify(s.memory[0]),fx=s.layers.fx,me=s.layers.me,pg=s.state.program;
    s.recall(0);assert.equal(s.state.pending.slot,0);assert.equal(s.state.preview.dx,.13);
    assert.equal(s.bus.transition,'dip');s.ui[id].onclick();assert.equal(s.layers.auxPV,src);
    assert.equal(s.bus.pg,4);assert.equal(s.layers.auxPG,'');assert.equal(s.state.program,pg);
    s.take(auto);s.tickBus(1);assert.equal(s.layers.auxPG,src);assert.equal(s.state.pending,null);
    assert.equal(s.bus.transition,'mix');assert.equal(s.busRig.size,0);assert.equal(s.state.program,null);
    assert.equal(s.layers.fx,fx);assert.equal(s.layers.me,me);assert.equal(s.opts.keySrc,0);
    assert.equal(JSON.stringify(s.memory[0]),saved);
    s.recall(0);s.take(false);assert.equal(s.layers.auxPG,'');assert.equal(s.busRig.get(s.bus.pg).name,'M1');
    assert.equal(s.state.program.dx,.13);assert.equal(s.layers.fx[1].value,1);assert.equal(s.layers.me.mode,'pip');
  }
  const refused=setup();refused.recall(0);refused.take(true);
  refused.ui.stillPV.onclick();assert.equal(refused.notices.at(-1),'請先完成轉場');assert.equal(refused.state.pending.slot,0);
  refused.tickBus(1);assert.equal(refused.busRig.get(refused.bus.pg).name,'M1');
  const monitorOnly=setup();monitorOnly.recall(0);
  monitorOnly.ui.pvMode.onchange({target:{value:'still'}});assert.equal(monitorOnly.state.pending.slot,0);
  monitorOnly.take(false);assert.equal(monitorOnly.busRig.get(monitorOnly.bus.pg).name,'M1');
  const keys=setup();keys.recall(0);keys.ui.stillPV.onclick();keys.layers.next=[false,false,true,false,false,false,false];
  keys.take(false);assert.equal(keys.bus.pg,4);assert.equal(keys.layers.auxPG,'');assert.equal(keys.layers.fx[1].value,1);
  assert.equal(keys.busRig.size,0);assert.equal(keys.opts.keySrc,0);
  const plain=setup(),independent={dx:.3};plain.state.preview=independent;
  plain.ui.subPV.onclick();assert.equal(plain.state.preview,independent);plain.take(false);
  assert.equal(plain.layers.auxPG,'me');assert.equal(plain.state.program,independent);
});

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
test('Timeline property edits keep separate timed Cues when a slower cut rate groups shots',()=>{
  const section=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const tl=read('live-stage/timeline.js'),src=read('live-stage/score.js'),rules=read('live-stage/rules.js'),show=read('live-stage/show.js');
  const nodes=new Map(),disk=new Map(),noop=()=>{},$=id=>{if(!nodes.has(id))nodes.set(id,{value:''});return nodes.get(id)};
  const ctx={$,track:{meta:{id:'test',title:'Fixture',duration:60,sections:[{start:0,end:60,label:'verse'}]},
    beat:.5,zero:0,musicOnly:true,phrases:[],world:{scene:'lumen'},audio:{energy:Array(600).fill(100),energyRate:10,
    visualPace:'mid',beats:Array.from({length:120},(_,i)=>i*.5)},cues:[[0,0,'test']]},
    DIRECTOR_RULES:require('../live-stage/schema/live-stage-defaults.js').rules,
    opts:{rate:1,fx:0,roam:'fixed'},clamp:(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),quickTweaks:{},locks:{},
    activeStylePersonality:()=>({key:'concert',holdScale:.96}),arenaEnabled:()=>false,
    channels:[0,1,2],VALID_LYRIC_TYPES:new Set(),params:{has:()=>false},localStorage:{getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)},
    audio:{currentTime:10,pause:noop},controls:{cam:true,light:true,wall:true},on:(id,fn)=>$(id).onclick=fn,
    timelineMonitor:{},info:noop,render:noop,seek:noop,center:noop,copyShot:noop,pasteShot:noop,copy:x=>JSON.parse(JSON.stringify(x))};
  const api=vm.runInNewContext(section(rules,'function directorRuleFor(','function hardCutMinFor(')+
    section(read('live-stage/direction.js'),'function arenaPickups(','// Choose one existing take')+
    section(show,'let showSeed=','// Only the lens can lead')+
    section(src,'const cuesByTime=','function remapShowCams(')+
    `let cues=[],plan=[],index=0,anchor='',views=[];const parts=showParts(),undo=[],redo=[];
    const distance=s=>s.end-s.start,shot=()=>plan[index],locked=i=>!!plan[i]?.cueEdit?.locked;
    const cutMap=xs=>xs.map(x=>[x]),round=x=>x,snapTime=x=>x,canMove=i=>!!plan[i]&&!locked(i);
    const atShot=t=>plan.findIndex(s=>s.start<=t&&t<s.end);
    function build(){plan=cues.map(([start],i)=>{const end=cues[i+1]?.[0]??track.meta.duration;
      return {start,end,cueEdit:editFor(start,end),rig:{name:'local'}}});views=plan.map(()=>({light:'warm'}))}
    function rebuildShots(){saveScore();build()}
    function rate(v){opts.rate=v;cues=cutMap(adaptiveCuts(parts));build()}
    function pick(t){index=plan.findIndex(s=>s.start===t);if(index<0)throw Error('missing cut '+t)}
    `+section(tl,' function capture(){',' function resolve(')+
    section(tl,' function captureShot(){',' function reflow(){')+
    section(tl,' for(const k of Object.keys(controls))',' on(\'tlSplit\'')+
    `loadScore();({rate,pick,split,join,readAt(t){pick(t);return JSON.stringify(shot().cueEdit??null)},
      reload(){cuesByTime.clear();loadScore();build()}})`,ctx);
  const set=(t,k,v)=>{api.pick(t);$('tl-'+k).onchange({target:{value:v}})};
  const get=t=>JSON.parse(api.readAt(t));
  api.rate(1);set(12,'cam','2');set(8,'light','blue');set(16,'light','warm');
  api.rate(.26);assert.deepEqual(get(8),{cam:2});
  set(8,'wall','silk');$('tlUndo').onclick();assert.deepEqual(get(8),{cam:2});
  $('tlRedo').onclick();api.reload();assert.deepEqual(get(8),{cam:2,wall:'silk'});
  api.rate(1);assert.deepEqual(get(8),{light:'blue'});assert.deepEqual(get(12),{cam:2,wall:'silk'});
  assert.deepEqual(get(16),{light:'warm'});
  api.rate(.26);api.pick(8);$('tlLock').onclick();assert.equal(get(8).locked,true);
  set(8,'wall','bars');assert.equal(get(8).wall,'silk');$('tlLock').onclick();api.reload();
  api.rate(1);assert.deepEqual(get(8),{light:'blue'});assert.deepEqual(get(12),{cam:2,wall:'silk'});
  // A real split/join still remaps the affected cuts; a full reset still clears the grouped shot.
  api.pick(8);api.split(true);assert.equal(get(10),null);api.pick(8);api.join();assert.deepEqual(get(8),{light:'blue'});
  api.rate(.26);api.pick(8);$('tlReset').onclick();api.reload();api.rate(1);
  assert.equal(get(8),null);assert.equal(get(12),null);assert.deepEqual(get(16),{light:'warm'});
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
  for(const locale of [-1,0,1,2,3,4]){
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
  assert.equal(copies.size,6);assert.equal(labels.size,6);
});

test('Desktop KEY 4 refuses an unsupported external page before replacing its live or pending media',async()=>{
  const location=new URL('http://127.0.0.1:17420/index.html?host=1&gpu=1');
  const warning='桌面導播台無法載入外部網頁。請在 OBS 加入「瀏覽器」來源；KEY 4 會保留原素材。';
  const hint='要顯示外部網頁，請在 OBS 加入「瀏覽器」來源。';
  async function run(desktop,pending=false,sameOrigin=false){
    const w=new EventTarget(),changes=[],revoked=[],frames=[];
    let decode;
    class Element{
      constructor(tag){Object.assign(this,{tag,children:[],style:{},dataset:{},classList:{toggle:noop}})}
      append(...xs){for(const x of xs){x.parentElement=this;this.children.push(x)}}
      add(x){this.append(x)} setAttribute(k,v){this[k]=v} removeAttribute(k){delete this[k]} focus(){} click(){return this.onclick?.()}
      getBoundingClientRect(){return {left:0,top:0,width:1920,height:1080}}
    }
    class Pic extends Element{decode(){return pending&&this.src.endsWith('new.png')?new Promise(ok=>{decode=ok}):Promise.resolve()}}
    class URLs extends URL{static createObjectURL(f){return 'blob:'+f.name}static revokeObjectURL(x){revoked.push(x)}}
    const area=new Element('div'),pg=Object.assign(new Element('canvas'),{width:1920,height:1080});area.append(pg);
    const document={addEventListener:noop,removeEventListener:noop,getElementById:()=>pg,createElement:t=>{
      const e=new Element(t);if(t==='iframe')frames.push(e);return e;
    }};
    if(desktop)vm.runInNewContext(host('gpu-preload.cjs'),{window:w,document,location,performance,
      require:()=>({sharedTexture:{setSharedTextureReceiver:noop},ipcRenderer:new EventEmitter(),contextBridge:{exposeInMainWorld(k,v){w[k]=v}}})});
    vm.runInNewContext(read('live-stage/desk-media.js'),{window:w,document,location,CustomEvent,Image:Pic,HTMLVideoElement:class{},
      URL:URLs,Option:class{},ResizeObserver:class{observe(){}disconnect(){}}});
    const media=w.DeskMedia,slot=media.mount(area,3),all=n=>[n,...(n.children||[]).flatMap(all)];
    const el=sel=>all(slot).find(sel),file=el(x=>x.type==='file'),url=el(x=>x.type==='url'),submit=el(x=>x.title==='載入隔離網頁');
    const load=name=>{file.files=[{name,type:'image/png'}];file.onchange()};
    w.addEventListener('deskmediachange',e=>changes.push(e.detail.ready));
    load('live.png');await wait();const live=media.get(3);assert.equal(live.src,'blob:live.png');
    if(pending){load('new.png');await wait();assert.equal(typeof decode,'function')}
    el(x=>x.textContent==='網頁').click();
    assert.equal(el(x=>x.className==='dm-hint').textContent,desktop?hint:'僅限可嵌入的網頁，不含於畫布擷取。');
    for(const raw of ['//overlay.invalid/path','/index.html','relative.html','not a URL','file:///local','https://name@overlay.invalid/']){
      url.value=raw;submit.click();assert.equal(el(x=>x.className==='dm-note').textContent,'請輸入完整的 HTTP 或 HTTPS 網址');
      assert.equal(media.get(3),live);assert.deepEqual(changes,[true]);assert.equal(frames.length,0);
    }
    if(!desktop||sameOrigin){
      // Existing admission is unchanged; the fixture does not claim that a page loaded or appeared in PGM.
      url.value=sameOrigin?' HTTP://127.0.0.1:17420/view ':'https://overlay.invalid/current';submit.click();
      assert.deepEqual(changes,[true,true]);assert.equal(media.hasPage(),true);assert.equal(frames.length,1);assert.deepEqual(revoked,['blob:live.png']);return;
    }
    for(const raw of ['https://overlay.invalid/current','http://127.0.0.1:17421/view','https://127.0.0.1:17420/view']){
      url.value=raw;submit.click(); // No iframe load event, remote access or real browser.
      assert.equal(media.get(3),live,'a blocked URL must not unseat the active KEY 4 picture');
      assert.equal(media.hasPage(),false);assert.deepEqual(changes,[true]);assert.deepEqual(revoked,[]);assert.equal(frames.length,0);
      assert.equal(el(x=>x.className==='dm-note').textContent,warning);
    }
    if(pending){decode();await wait();assert.equal(media.get(3).src,'blob:new.png');assert.deepEqual(changes,[true,true]);}
  }
  await run(true);await run(true,true);await run(false);await run(true,false,true);
  const lang={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:x=>Object.assign(lang,x)}}});
  for(const msg of [hint,warning])assert.equal(new Set([msg,...lang[msg]]).size,6);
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
      part(desk," const rack=$('fx'),bank=$('fxBank');"," $('seconds').onchange=")+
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
  fresh.$('fxBank').value='motion';fresh.$('fxBank').onchange();
  const motion=['venueZoom','venueBeam','venueLed','venueCrowd','slash'];
  const shown=()=>fresh.$('fx').children.filter(n=>!n.hidden).map(n=>n.dataset.type);
  assert.deepEqual(shown(),motion);
  const original=data.get(key);
  for(const v of motion){
    fresh.bus.mode='auto';fresh.button(v);
    assert.equal(fresh.bus.transition,v);assert.equal(fresh.bus.mode,'manual');
    assert.equal(data.get(key),original);
    const pack=plain(exported);pack.opts.autoCut=v;
    assert.equal(fresh.api.validatePack(pack).opts.autoCut,v);
  }
  fresh.button('mix');assert.deepEqual(shown(),['mix','flash','wipe','dip','dve','glyph']);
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
    'const fieldInputs=[];',section(editor,'function aimControls(){','function beginTest('),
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
 const locales=[['en',v=>v+' s'],['es',v=>v+' s'],['ja',v=>v+' 秒'],['ko',v=>v+'초'],['zh-CN',v=>v+' 秒'],['zh-TW',v=>v+' 秒']];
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
  for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
    const window={},ctx={window,URLSearchParams,location:{search:'?lang='+locale},document:{documentElement:{},addEventListener:noop},MutationObserver:class{}};
    vm.runInNewContext(read('live-stage/stage-locale.js'),ctx);vm.runInNewContext(read('live-stage/lang-desk.js'),ctx);
    copies.add(window.StageLocale.t(hint))
  }
  assert.equal(copies.size,6);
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
  ["crownFan","皇冠展扇","Crown fan","王冠ファン","왕관 부채꼴","皇冠展扇","Abanico de corona"],
  ["crossSlash","雙側光刃","Cross blades","交差ブレード","교차 광선","双侧光刃","Cuchillas cruzadas"],
  ["skySearch","巨蛋掃天","Dome scan","ドームスキャン","돔 스캔","巨蛋扫天","Barrido de cúpula"],
  ["heartbeatPulse","心跳脈動","Heartbeat","ハートビート","심장 박동","心跳脉动","Latido"],
  ["prismWave","極光掃色","Aurora wave","オーロラウェーブ","오로라 물결","极光扫色","Ola de aurora"],
  ["ballyhoo","軌道狂歡","Ballyhoo","旋回スイープ","궤도 회전","轨道狂欢","Fiesta orbital"],
  ["strobeCascade","流星瀑布","Meteor cascade","流星カスケード","유성 폭포","流星瀑布","Cascada de meteoros"],
  ["cathedralBeams","聖殿光柱","Cathedral beams","聖堂の光柱","성당 빛기둥","圣殿光柱","Haces de catedral"],
  ["budokanHalo","武道館聖環","Budokan halo","武道館の光輪","부도칸 빛고리","武道馆圣环","Halo del Budokan"],
  ["scissorSweep","雙翼剪刀斬","Scissor sweep","シザースイープ","가위 스윕","双翼剪刀斩","Barrido de tijera"],
  ["dominoDrop","骨牌連落","Domino cascade","ドミノ連鎖","도미노 연쇄","骨牌连落","Cascada de dominó"],
  ["helixTwirl","雙螺旋光柱","Double helix","二重らせん","이중 나선","双螺旋光柱","Doble hélice"],
  ["horizonBurst","地平線爆裂","Horizon burst","地平線バースト","수평선 버스트","地平线爆裂","Destello del horizonte"],
  ["vortexSpin","漩渦星雲","Nebula vortex","星雲の渦","성운 소용돌이","漩涡星云","Remolino de nebulosa"],
  ["lightningSplit","雷霆裂空","Lightning split","稲妻スプリット","번개 분열","雷霆裂空","Relámpago dividido"],
  ["pendulumSwing","巨擺鐘擺","Pendulum swing","大振り子","큰 진자","巨摆钟摆","Vaivén de péndulo"],
  ["starburstBloom","星爆放射","Starburst","スターバースト","별빛 방사","星爆放射","Estallido estelar"],
  ["laserCage","立體光牢","Laser cage","レーザーケージ","레이저 케이지","立体光牢","Jaula láser"],
  ["tidalSwell","潮汐湧浪","Tidal swell","潮のうねり","조수 물결","潮汐涌浪","Oleaje de marea"],
  ["mirrorPulse","鏡像爆衝","Mirror pulse","ミラーパルス","미러 펄스","镜像爆冲","Pulso de espejo"],
  ["phoenixRise","鳳凰展翼","Phoenix wings","鳳凰の翼","봉황의 날개","凤凰展翼","Alas de fénix"],
  ["cyberGrid","賽博光網","Cyber grid","サイバーグリッド","사이버 격자","赛博光网","Red digital"],
  ["spotlightDuel","雙光對決","Spot duel","スポット対決","스폿라이트 대결","双光对决","Duelo de focos"],
  ["fireflyDrift","星火漫舞","Firefly drift","蛍の舞","반딧불 춤","星火漫舞","Vuelo de luciérnagas"],
  ["thunderStomp","重鼓踏擊","Thunder stomp","雷鳴ストンプ","천둥 스톰프","重鼓踏击","Pisotón de trueno"],
  ["grandFinale","武道館終章","Budokan finale","武道館フィナーレ","부도칸 피날레","武道馆终章","Final del Budokan"]
 ];
 const expectedIds=Array.from(P.catalog.ld,x=>x[0]);
 const newIds=rows.map(row=>row[0]);
 const cards=()=>$('ldMain').querySelectorAll('[data-show-key]').filter(b=>b.dataset.showKey==='ld');
 function open(){
   $('showDesk').click();flush();
   assert.equal(body.dataset.mode,'pro');assert.equal($('showRack').hidden,false);
   assert.equal($('showDesk').getAttribute('aria-expanded'),'true');
   assert.deepEqual(cards().map(b=>b.dataset.value),expectedIds);
   assert.equal(cards().length,48);
   assert.equal(cards().filter(b=>newIds.includes(b.dataset.value)&&!b.disabled).length,26);
 }
 const codes=['zh-TW','en','ja','ko','zh-CN','es'];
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
   assert.equal(catalog.get('whiteMatrix').textContent,['白光矩陣','White matrix','白光マトリクス','백색 매트릭스','白光矩阵','Matriz blanca'][i]);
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

test('The timeline does not release a hosted live bus for a shot loop it cannot preview',()=>{
  const timeline=read('live-stage/timeline.js'),director=read('live-stage/director.js'),desk=read('live-stage/desk.js'),
    host=read('live-stage/integrations/host/client.js'),dictionary=read('live-stage/lang-desk.js');
  const slice=(s,a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start);assert.ok(start>=0&&end>start);return s.slice(start,end)};
  const setup=slice(timeline," on('tlSnap'"," on('tlPlay'");
  const release=slice(director,'function release(){','function setManualLevel');
  const seek=slice(timeline,' function seek(t){',' function center(');
  const play=slice(desk,'function playSong()','let deskSending');
  for(const hosted of [true,false]){
    const nop=()=>{}, button={disabled:false,title:'反覆試播選取的鏡頭',textContent:'循環'},handlers={},reset=[],playCalls=[];
    const bus={mode:'manual',frozen:true,locked:true,key:true,level:.5,direction:-1};
    const busBefore={...bus},window=hosted?{StageHost:{active:true}}:{};
    const ctx={window,EventTarget:class {},performance:{now:()=>1000},bus,FlyDesk:{reset:()=>reset.push('fly')},
      cancelDispatch:()=>reset.push('dispatch'),resetManualLayers:()=>reset.push('layers'),setMacro:()=>reset.push('macro'),
      dispatch:{},busRig:{clear:nop},follow:nop,invalidate:nop,liveLook:false,loop:false,on:(id,fn)=>{handlers[id]=fn},
      $:()=>button,press:(_id,value)=>{button.pressed=value},shot:()=>({start:9}),duration:50,
      clamp:(n,a,b)=>Math.min(b,Math.max(n,a)),notice:nop};
    const facade=hosted?slice(host,'  const audio = new EventTarget();','  function pause()')+
      '\nclock.time=30;clock.duration=50;':'';
    if(!hosted)ctx.audio={currentTime:30,play:async()=>{playCalls.push('play')}};
    const api=vm.runInNewContext(facade+release+seek+play+setup+'\n;({audio})',ctx);
    if(hosted){
      handlers.tlLoop?.();
      assert.equal(button.disabled,true);
      assert.equal(button.textContent,'循環試播（主控同步時不可用）');
      assert.equal(button.title,button.textContent);
      let table;vm.runInNewContext(dictionary,{window:{StageLocale:{add:s=>{table=s}}}});
      const row=table[button.textContent];assert.equal(row.length,5);
      for(const text of row)assert.ok(text.trim()&&text!==button.textContent);
      assert.equal(ctx.loop,false);assert.deepEqual(bus,busBefore);assert.deepEqual(reset,[]);
      assert.equal(api.audio.currentTime,30);assert.equal(api.audio.paused,true);
    }else{
      assert.equal(button.disabled,false);assert.equal(button.textContent,'循環');
      handlers.tlLoop();assert.equal(button.pressed,true);assert.equal(ctx.loop,true);
      assert.equal(api.audio.currentTime,9);assert.deepEqual(playCalls,['play']);
      handlers.tlLoop();assert.equal(button.pressed,false);assert.equal(ctx.loop,false);assert.deepEqual(playCalls,['play']);
    }
  }
});

test('Saving a populated Cue at a slower cut rate preserves hidden timed edits across a reload',()=>{
  const section=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const src=read('live-stage/score.js'),rules=read('live-stage/rules.js'),show=read('live-stage/show.js');
  const nodes=new Map(),disk=new Map(),noop=()=>{},$=id=>{if(!nodes.has(id))nodes.set(id,{value:''});return nodes.get(id)};
  const ctx={$,track:{meta:{id:'test',title:'Fixture',duration:60,sections:[{start:0,end:60,label:'verse'}]},
    beat:.5,zero:0,musicOnly:true,phrases:[],world:{scene:'lumen'},audio:{energy:Array(600).fill(100),energyRate:10,
    visualPace:'mid',beats:Array.from({length:120},(_,i)=>i*.5)},cues:[[0,0,'test']]},
    DIRECTOR_RULES:require('../live-stage/schema/live-stage-defaults.js').rules,
    opts:{rate:1,fx:0,roam:'fixed'},clamp:(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),quickTweaks:{},locks:{},
    activeStylePersonality:()=>({key:'concert',holdScale:.96}),arenaEnabled:()=>false,
    channels:[0,1,2],VALID_LYRIC_TYPES:new Set(),params:{has:()=>false},localStorage:{getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)},
    print:noop,paintCues:noop,listCues:noop,chooseCue:noop,invalidate:noop};
  const api=vm.runInNewContext(section(rules,'function directorRuleFor(','function hardCutMinFor(')+
    section(read('live-stage/direction.js'),'function arenaPickups(','// Choose one existing take')+
    section(show,'let showSeed=','// Only the lens can lead')+
    section(src,'const cuesByTime=','function remapShowCams(')+ section(src,'function commitCue(','function initScore(')+
    `let plan=[],selectedShot=0;const parts=showParts();
    function schedule(){const cuts=adaptiveCuts(parts);return cuts.map((start,i)=>{const end=cuts[i+1]??track.meta.duration;return {start,end,cueEdit:editFor(start,end)}})}
    function pick(t){selectedShot=plan.findIndex(s=>s.start===t);if(selectedShot<0)throw Error('missing cut '+t);
      for(const k of ['cam','typeStyle','light','wall','transition','key','atmosphere'])$('q-'+k).value=String(plan[selectedShot].cueEdit?.[k]??'')}
    loadScore();({rate(v){opts.rate=v;plan=schedule()},pick,commitCue,readAt(t){pick(t);return JSON.stringify(plan[selectedShot].cueEdit??null)},
      reload(){cuesByTime.clear();loadScore();plan=schedule()}})`,ctx);
  // Use the real rate controls' values and the computed shot boundaries.
  const write=(at,fields,clear=false)=>{api.pick(at);for(const [k,v] of Object.entries(fields))$('q-'+k).value=v;api.commitCue(clear)};
  const data=at=>JSON.parse(api.readAt(at));
  api.rate(1);write(12,{cam:'2',transition:'mix'});write(8,{light:'blue'});write(16,{key:'on'});
  api.rate(.26);assert.deepEqual(data(8),{cam:2,transition:'mix'});
  write(8,{wall:'rays'});api.reload();assert.deepEqual(data(8),{cam:2,wall:'rays',transition:'mix'});
  api.rate(1);assert.deepEqual(data(8),{light:'blue'});assert.deepEqual(data(12),{cam:2,wall:'rays',transition:'mix'});
  assert.deepEqual(data(16),{key:'on'});
  write(20,{light:'warm'});api.reload();assert.deepEqual(data(20),{light:'warm'});
  write(20,{light:'blue'});assert.deepEqual(data(20),{light:'blue'});
  // Both ways to explicitly restore an entire combined shot keep their old meaning.
  for(const clear of [false,true]){
    api.rate(1);write(8,{light:'blue'});write(12,{cam:'2',transition:'mix'});api.rate(.26);
    write(8,{cam:'',wall:'',transition:'',light:''},clear);api.reload();assert.equal(data(8),null);
    api.rate(1);assert.equal(data(8),null);assert.equal(data(12),null);assert.deepEqual(data(16),{key:'on'});
  }
});

test('Hosted lyric editing stays on the chosen line while the text preview follows the main player',()=>{
  const lines=read('live-stage/lines.js'),client=host('client.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  function setup(hosted){
    const nodes=new Map(),events=new Map(),writes=[],draws=[],jumps=[],disk=new Map(),nop=()=>{};
    const el=()=>({dataset:{},options:[{}],value:'',hidden:false,append:nop,set id(v){nodes.set(v,this)},
      getContext:()=>({canvas:{width:30,height:20},clearRect:nop})});
    const $=k=>{if(!nodes.has(k)){const n=el();n.hidden=k==='lineEditHint';nodes.set(k,n)}return nodes.get(k)};
    const authored=[0,10,20].map((start,line)=>({cut:{start,end:start+5,line,text:'ABC'[line]},
      defaults:{enter:'a'}}));
    const ctx={$,el,authored,window:{StageHost:hosted?{active:true}:undefined},on:(k,fn)=>events.set(k,fn),
      track:{lines:authored.map(r=>({time:r.cut.start*1000,text:r.cut.text}))},pvPartNames:{enter:['進場',['a','b'],'A|B']},
      PVVariety:{timedOK:()=>true},PVLabels:{},lineOverrides:new Map(),cueKey:'test',params:{has:()=>false},
      localStorage:{getItem:k=>disk.get(k),setItem:(k,v)=>{disk.set(k,v);writes.push(v)}},opts:{lyrics:true,fx:0},
      press:nop,print:nop,prepareLetters:nop,styleLetter:nop,fill:nop,fmt:String,
      invalidate:nop,atShot:()=>0,chooseCue:(...v)=>jumps.push(v),selectedShot:0,
      mix:(a,b,v)=>a+(b-a)*v,clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),playSong:()=>jumps.push('play'),
      pv:{debugLastDrawn:()=>({layout:'verse'})},pvCanvas:{},blit:()=>draws.push(1),
      EventTarget:class {},performance:{now:()=>1000}};
    if(!hosted)ctx.audio={currentTime:1,paused:false,pause(){this.paused=true}};
    const facade=hosted?part(client,'  const audio = new EventTarget();','  function pause()')+
      'clock={time:1,duration:30,rate:1,playing:true,stamp:1000};':'';
    const api=vm.runInNewContext(facade+part(lines,'let editingLine=','function applyTextEdit(')+
      'let preparedLevel=0;'+lines.slice(lines.indexOf('function switchSheet('))+
      ';setupLinePanel();switchSheet(true);({line:()=>editingLine,edit:key=>$(\'letter-enter\').onchange(key),'+
      'tick:()=>previewLine(audio.currentTime),at:()=>audio.currentTime,otherRefresh:()=>selectLineAt(audio.currentTime),'+
      'reopen:()=>{switchSheet(false);switchSheet(true)},running:()=>!audio.paused,'+
      (hosted?'position:t=>{clock.time=t}':'position:t=>{audio.currentTime=t}')+'})',ctx);
    return {api,$,events,writes,draws,jumps};
  }
  const a=setup(true);
  assert.equal(a.api.line(),0);assert.equal(a.$('lineEditHint').hidden,true);
  a.$('lineSelect').onchange({target:{value:'1'}});a.api.tick();a.api.otherRefresh();
  assert.equal(a.api.line(),1);assert.equal(a.$('lineEditHint').hidden,false);
  a.$('letter-enter').value='b';a.api.edit();assert.deepEqual(JSON.parse(a.writes.at(-1)),[['10000|B',{enter:'b'}]]);
  a.api.position(21);a.api.tick();assert.equal(a.api.line(),1);assert.equal(a.draws.length,2);
  a.events.get('findLine')();assert.equal(a.api.line(),2);assert.equal(a.$('lineEditHint').hidden,true);
  a.api.position(1);a.api.tick();assert.equal(a.api.line(),0);
  a.events.get('nextLine')();a.events.get('nextLine')();a.events.get('prevLine')();assert.equal(a.api.line(),1);
  a.events.get('resetLine')();assert.deepEqual(JSON.parse(a.writes.at(-1)),[]);assert.equal(a.api.line(),1);
  a.api.reopen();assert.equal(a.api.line(),0);assert.equal(a.api.running(),true);assert.equal(a.api.at(),1);
  assert.deepEqual(a.jumps,[]);assert.equal(a.$('lineEditHint').hidden,true);
  const b=setup(false);b.events.get('nextLine')();assert.equal(b.api.line(),1);assert.equal(b.api.running(),false);
  assert.equal(b.api.at(),12.4);assert.equal(b.$('lineEditHint').hidden,true);b.api.tick();assert.equal(b.api.line(),1);
  const html=read('live-stage/index.html'),key=html.match(/<small id="lineEditHint"[^>]*>([^<]+)<\/small>/)[1];
  const book={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:v=>Object.assign(book,v)}}});
  assert.ok(key.includes('主控台'));assert.equal(book[key].length,5);assert.ok(book[key].every(s=>s&&s!==key));
});

test('The hosted lyric audition shortcut gives a visible main-player instruction without local or host playback',async()=>{
  const lines=read('live-stage/lines.js'),client=host('client.js'),desk=read('live-stage/desk.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const html=read('live-stage/index.html');
  const hint='試聽請在主控台定位並播放；預覽會跟隨主控台。';
  function setup(hosted){
    const nodes=new Map(),commands=[],notices=[],jumps=[],writes=[],nop=()=>{};
    const el=()=>({dataset:{},options:[{}],value:'',hidden:false,disabled:false,append:nop,set id(v){nodes.set(v,this)},
      getContext:()=>({canvas:{width:30,height:20},clearRect:nop})});
    const $=k=>{if(!nodes.has(k)){const n=el(),tag=html.match(new RegExp('<[^>]+id="'+k+'"[^>]*>'))?.[0]||'';
      n.hidden=/\\shidden(?:\\s|=|>)/.test(tag);n.disabled=/\\sdisabled(?:\\s|=|>)/.test(tag);nodes.set(k,n)}return nodes.get(k)};
    const click=id=>{const n=$(id);if(!n.hidden&&!n.disabled)n.onclick?.()};
    const authored=[0,10,20].map((start,line)=>({cut:{start,end:start+5,line,text:'甲乙丙'[line]},defaults:{enter:'a'}}));
    const ctx={$,el,authored,window:{StageHost:hosted?{active:true,transport:(...args)=>{commands.push(args);return Promise.resolve({ok:true})}}:undefined},
      track:{lines:authored.map(r=>({time:r.cut.start*1000,text:r.cut.text}))},pvPartNames:{enter:['進場',['a','b'],'A|B']},
      PVVariety:{timedOK:()=>true},PVLabels:{},lineOverrides:new Map(),cueKey:'fixture',params:{has:()=>false},
      localStorage:{getItem:()=>null,setItem:(k,v)=>writes.push([k,v])},opts:{lyrics:true,fx:0},
      press:nop,print:(id,value)=>{$(id).textContent=value},prepareLetters:nop,styleLetter:nop,fill:nop,fmt:String,
      invalidate:nop,notice:s=>notices.push(s),atShot:()=>0,chooseCue:(...v)=>jumps.push(v),selectedShot:0,
      mix:(a,b,v)=>a+(b-a)*v,clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),
      pv:{debugLastDrawn:()=>({layout:'verse'})},pvCanvas:{},blit:nop,
      EventTarget,performance:{now:()=>1000}};
    if(!hosted)ctx.audio={currentTime:1,paused:true,play(){jumps.push('local-play');this.paused=false;return Promise.resolve()},pause(){this.paused=true}};
    const facade=hosted?part(client,'  const audio = new EventTarget();','  function pause()')+
      'clock={time:1,duration:30,rate:1,playing:false,stamp:1000};':'';
    const source=facade+part(desk,'function on(id,fn){','\n')+
      '\n'+part(desk,'function playSong(){','// Only deliberate operator commands')+
      part(lines,'let editingLine=','function applyTextEdit(')+'let preparedLevel=0;'+lines.slice(lines.indexOf('function switchSheet('))+
      ';setupLinePanel();switchSheet(true);({line:()=>editingLine,at:()=>audio.currentTime,running:()=>!audio.paused,'+
      (hosted?'setMain:t=>{clock.time=t;clock.playing=true}':'setMain:()=>{}')+'})';
    const api=vm.runInNewContext(source,ctx);
    return {api,$,click,commands,notices,jumps,writes};
  }
  const a=setup(true);
  a.click('nextLine');assert.equal(a.api.line(),1);
  // Main panel has paused at an earlier time. A local audition cannot move
  // or start it; this should be made explicit rather than a dead button.
  const visibleButton=!a.$('audition').hidden&&!a.$('audition').disabled;
  a.click('audition');await wait();
  assert.equal(a.api.at(),1);assert.equal(a.api.running(),false);
  assert.deepEqual(a.commands,[]);assert.deepEqual(a.notices,[]);assert.deepEqual(a.jumps,[]);
  assert.equal(visibleButton,false,'do not leave an enabled action that cannot work in a hosted document');
  assert.equal(a.$('lineAuditionHint').hidden,false,'show the way to preview the selected line without pretending to play it');
  assert.equal(a.$('lineEditHint').hidden,false,'existing selected-line guidance remains distinct');
  a.api.setMain(21);a.click('audition');assert.equal(a.api.at(),21);assert.equal(a.api.running(),true);
  assert.deepEqual(a.commands,[]);assert.deepEqual(a.writes,[]);
  const b=setup(false);b.click('nextLine');
  assert.equal(b.api.line(),1);assert.equal(b.api.at(),12.4);assert.equal(b.api.running(),false);
  assert.equal(b.$('audition').hidden,false);assert.equal(b.$('lineAuditionHint').hidden,true);
  b.click('audition');await wait();assert.equal(b.api.at(),10);assert.equal(b.api.running(),true);
  assert.deepEqual(b.jumps,['local-play']);assert.deepEqual(b.commands,[]);
  const expected=html.match(/<small id="lineAuditionHint"[^>]*>([^<]+)<\/small>/)?.[1];
  assert.equal(expected,hint);
  const copies=new Set();
  for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
    const window={},ctx={window,URLSearchParams,location:{search:'?lang='+locale},document:{documentElement:{},addEventListener:noop},MutationObserver:class{}};
    vm.runInNewContext(read('live-stage/stage-locale.js'),ctx);vm.runInNewContext(read('live-stage/lang-desk.js'),ctx);copies.add(window.StageLocale.t(hint))
  }
  assert.equal(copies.size,6);
});

test('A pinned hosted lyric edit refreshes one paused current artwork frame, bypassing the same-time template cache without transport',()=>{
 const lines=read('live-stage/lines.js'),desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),client=host('client.js');
 const lyrics=read('live-stage/engine/lyrics.js'),variety=read('live-stage/pv-variety.js'),caption=read('live-stage/engine/caption.js'),layers=read('live-stage/layers.js');
 const template=read('public/js/lyric-template-jizura.js'),engine=read('public/vendor/jizura/jizura-engine.js');
 const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
 const koma=Number(template.match(/const SMOOTH_KOMA = (\d+);/)[1]);
 assert.ok(koma>0);assert.match(read('live-stage/index.html'),/data-jizura-motion="smooth"/);
 function fixture(program60,{hosted=true,standby=false}={}){
   let wall=1000,queued=null,errors=[],mainCalls=[],writes=[],renders=[],pgm=[],swatch=[],hidden=false;
   const nodes=new Map(),nop=noop;
   const el=()=>({dataset:{},options:[{}],value:'',hidden:false,disabled:false,append:nop,set id(v){nodes.set(v,this)},
     getContext:()=>({canvas:{width:30,height:20,score:true},clearRect:nop})});
   const $=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)};
   const click=id=>$(id).onclick?.();
   const authored=(standby?[]:[0,10]).map((start,line)=>({cut:{start,end:start+5,dur:5,line,index:line,seed:31,text:'甲乙'[line],fx:{koma}},
     design:{},original:{layout:'mixed',params:{},treat:'none',treatP:{},decor:[],pulse:0}}));
   const track={musicOnly:standby,lines:authored.map(r=>({time:r.cut.start*1000,text:r.cut.text,duration:5000})),
     focal:['甲','乙'],words:['甲','乙'],meta:{title:'fixture',duration:20}};
   const worldPlan={cuts:authored.map(r=>r.cut),W:576,H:324,fps:60,fx:{koma}},canvas={width:576,height:324,marker:null};
   const J={LAYOUTS:{mixed:{}},TREAT:{},rng:()=>()=>.5};
   const ctx={$: $,el,authored,track,window:{ready:true,StageHost:hosted?{active:true,explicitEnded:true,transport:(...a)=>mainCalls.push(a)}:undefined},
     performance:{now:()=>wall},EventTarget,document:{hidden:false},J,opts:{lyrics:true,fx:0,lyricLayout:'full'},pvPartNames:{enter:['進場',['fadeStagger','wipe','riseMask'],'A|B|C']},
     PVLabels:{},lineOverrides:new Map(),cueKey:'fixture',params:{has:()=>false},quickTweaks:{lessFx:false},
     localStorage:{getItem:()=>null,setItem:(k,v)=>writes.push([k,v])},press:nop,print:nop,fill:nop,fmt:String,
     atShot:()=>0,chooseCue:()=>{throw Error('No hosted editor camera jump')},selectedShot:0,mix:(a,b,v)=>a+(b-a)*v,clamp:(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),
     blit:(c,p)=>{if(c.canvas.score)swatch.push(p.marker);else c.canvas.marker=p.marker},
     ctx:{canvas:{marker:null}},dskBuffer:{canvas:{marker:null}},preparedDSK:null,plainCaption:()=>true,artLevel:()=>1,
     stageLyricsHidden:()=>hidden,typeset:(_t,_a,c,_layout,look)=>{c.canvas.marker=look.art.marker},
     sceneIntent:()=>({type:'side',wc:'off',wall:'off',fc:'auto',active:true,i:0,shot:{}}),
     mixLevel:()=>0,smooth:()=>1,spatialLetters:new Set(),liveLook:null,session:{play:null},bus:{pg:0,pv:2,run:null,blackRun:null,level:0,mode:'manual',transition:'mix'},
     plan:[{start:0,end:20}],stageOutput:{holding:()=>false,failed:(...v)=>errors.push(v)},layerBusy:()=>false,layerMoving:false,monitors:{ui:false},view:'basic',
     tickBus:nop,tickLayers:nop,follow:nop,dispatchTick:nop,setReplay:nop,recordFrame:nop,preflightNext:nop,dispatch:{},
     idleMonitor:nop,tickEditor:nop,requestAnimationFrame:fn=>{assert.equal(queued,null,'one next loop');queued=fn},
     nowSec:()=>wall/1000,ctx2d:{canvas,clearRect:nop},canvas,avatarZone:()=>null,layerRole:()=>null,backLayerOn:()=>false,ensurePlan:()=>worldPlan,syncAudio:nop,
     frontSplit:()=>false,PROBE_ON:false,
     renderer:{frame(_c,p,t){const cut=J.cutAt(p,t);canvas.marker=cut?.text+':'+cut?.enter;renders.push({t,marker:canvas.marker})}},
     console:{warn:(...v)=>errors.push(v)}
   };
   if(!hosted)ctx.audio={currentTime:2,paused:true,pause(){this.paused=true}};
   const stageSrc=(hosted?part(client,'  const audio = new EventTarget();','  function pause()')+
     'clock={time:2,duration:20,rate:1,playing:false,stamp:1000};\n':'')+
     part(desk,'function on(id,fn){','\n')+'\n'+
     'const program60='+program60+';let dirty=true,thumbTime=-100;'+part(director,'function invalidate(){','\n')+'\n'+
     part(engine,'J.komaOf =','/* ---------------- lyric parsing')+part(engine,'J.cutAt =','/* Elitesand Pro: plans')+
     part(variety,' function motion(item,design,level,reduce){',' const flat=')+
     'const PVVariety={motion,timedOK:()=>true,compatible:()=>true};'+
     part(lyrics,'let pv,pvCanvas,cur=0','// Build the entire timed line')+
     part(lyrics,'function styleLetter(c,level){','async function mountPV(){')+
     lyrics.slice(lyrics.indexOf('function feed('))+
     'let lastStepKey="",avatarNow,lastDrawn,lastDrawnT,lastDrawnWall;'+
     part(template,'  function draw(timeMs, tctx, force) {','  LyricTemplates.register({')+
     'pv={'+part(template,'    onFrame(timeMs, tctx)','    // 除錯用')+'debugLastDrawn(){return lastDrawn}};pvCanvas=canvas;'+
     part(lines,'let editingLine=','function applyTextEdit(')+lines.slice(lines.indexOf('function applyTextEdit('))+
     part(caption,'function planFrame(t,a,keyed,keyPose,activeShot){','function sideShade(')+
     part(layers,'function drawDSK(out,t,a,f,look){','function makeAux(')+
     part(desk,'let lastTick=-1,lastPaused;','(async()=>{')+
     'setupLinePanel();'+(standby?'':'switchSheet(true);')+
     '({loop,feed,planFrame,drawDSK,previewLine,invalidate,get dirty(){return dirty},line:()=>editingLine,at:()=>audio.currentTime,running:()=>!audio.paused,'+
     (hosted?'setMain(t){clock.time=t}':'setMain(t){audio.currentTime=t}')+',cut:i=>authored[i].cut,options:()=>pvPartNames})';
   const api=vm.runInNewContext(stageSrc,ctx);
   // At the real compositing boundary, copy the current actual planFrame
   // artwork marker. The real lyric adapter and its renderer-frame cache ran.
   ctx.redraw=t=>{const pose={yaw:0,elev:0,h:3},look=api.planFrame(t,pose,0,null),out={canvas:{marker:null}};api.drawDSK(out,t,pose,0,look);pgm.push(out.canvas.marker);return true};
   ctx.updateReadout=t=>{if(!standby)api.previewLine(t)};
   function tick(){wall+=40;const fn=queued||api.loop;queued=null;fn(wall);assert.ok(queued);assert.deepEqual(errors,[])}
   function edit(id){$('letter-enter').value=id;$('letter-enter').onchange()}
   tick();tick();
   return {api,$,click,tick,edit,renders,pgm,swatch,mainCalls,writes,errors,setHidden:v=>{hidden=v;api.invalidate()}};
 }
 for(const hz of [false,true]){
   const f=fixture(hz);
   assert.equal(f.renders.length,1);assert.equal(f.pgm.at(-1),'甲:fadeStagger');assert.equal(f.swatch.at(-1),'甲:fadeStagger');
   assert.equal(f.api.dirty,false);assert.equal(f.api.at(),2);assert.equal(f.api.running(),false);
   f.edit('wipe');assert.equal(f.api.cut(0).enter,'wipe');
   assert.deepEqual(JSON.parse(f.writes.at(-1)[1]),[['0|甲',{enter:'wipe'}]]);
   const wasDirty=f.api.dirty;
   f.tick();const after=f.pgm.at(-1),swatch=f.swatch.at(-1),count=f.renders.length;
   // Explicitly test whether merely poking dirty (as a later unrelated
   // control could) is sufficient to display a mutated cut at the same time.
   f.api.invalidate();f.tick();const afterPlainInvalidate=f.pgm.at(-1);
   assert.equal(wasDirty,true,'an explicit hosted edit must make the next paused frame dirty');
   assert.equal(after,'甲:wipe');assert.equal(swatch,'甲:wipe');
   assert.equal(count,2);assert.equal(afterPlainInvalidate,'甲:wipe');
   assert.equal(f.renders.length,2,'normal same-time redraw still uses the template cache');
   const pgms=f.pgm.length;
   for(let i=0;i<6;i++)f.tick();
   assert.equal(f.pgm.length,pgms);assert.equal(f.renders.length,2,'no continuous rendering while paused');
   f.click('resetLine');f.tick();
   assert.equal(f.pgm.at(-1),'甲:fadeStagger');assert.equal(f.swatch.at(-1),'甲:fadeStagger');
   assert.equal(f.renders.length,3);
   f.click('nextLine');f.edit('wipe');assert.equal(f.api.line(),1);
   f.tick();assert.equal(f.pgm.at(-1),'甲:fadeStagger','editing future selected line does not put it on air');
   assert.equal(f.api.cut(1).enter,'wipe');assert.equal(f.api.at(),2);
   f.api.setMain(12);f.api.invalidate();f.tick();assert.equal(f.pgm.at(-1),'乙:wipe');
   assert.equal(f.api.line(),1);assert.equal(f.api.running(),false);assert.deepEqual(f.mainCalls,[]);
 }
 const solo=fixture(false,{hosted:false});
 solo.edit('wipe');solo.tick();assert.equal(solo.pgm.at(-1),'甲:wipe');
 assert.equal(solo.api.at(),2.4);assert.equal(solo.api.running(),false,'retain existing standalone preview seek');
 solo.edit('riseMask');solo.tick();assert.equal(solo.pgm.at(-1),'甲:riseMask');assert.equal(solo.api.at(),2.4);
 assert.deepEqual(solo.mainCalls,[]);
 const waiting=fixture(true,{standby:true});
 assert.equal(waiting.$('textTab').disabled,true);assert.equal(waiting.pgm.at(-1),null);assert.equal(waiting.renders.length,0);
 assert.deepEqual(waiting.writes,[]);assert.deepEqual(waiting.mainCalls,[]);
});

test('Removing an unrelated camera preserves the physical on-air hold and remaps surviving manual rigs',()=>{
  const readFn=(path,a,b)=>{
    const src=read('live-stage/'+path+'.js'),i=src.indexOf('function '+a+'('),
      j=b?src.indexOf(b,i):src.length;
    assert.ok(i>=0&&j>i);return src.slice(i,j);
  };
  function desk(){
    const ctx={noop};
    return vm.runInNewContext(`let rigs=Array.from({length:9},(_,id)=>({name:'camera'+id})),
      channels=rigs.map((_,i)=>i),bus={pg:7,pv:5,level:0,mode:'manual',key:true,run:{},locked:false},
      busRig=new Map(),audio={currentTime:12},opts={keySrc:8,ledSrc:6,wallSrc:4},
      baseline={keySrc:0,ledSrc:1,wallSrc:2},layers={fx:[{src:8}],me:{src:[6,7]}},
      cuesByTime=new Map([[2,{cam:8,lockedOriginal:{cam:6}}]]),editedIndex=6,BASE_CAMS=6,plan;
      let allow=true,warning='';const confirm=s=>(warning=s,allow),camLabel=id=>String(id),
        $=()=>({close:noop}),notice=noop,cancelDispatch=noop,saveScore=noop,
        rebuildSources=noop,schedule=noop,syncControls=noop,invalidate=noop,phase=()=>.63,nowSec=()=>12;
    `+readFn('bank','reindexCameras','function freshCamera(')+
      readFn('bank','commitCameras','function saveCamera(')+readFn('bank','removeCamera')+
      readFn('score','remapShowCams','const macros=')+readFn('director','programRig','function makeShow(')+
      readFn('dispatch','drive','function cueOnce(')+`
      ;({bus,rigs,busRig,opts,layers,cuesByTime,drive,programRig,
         del(i,yes=true){allow=yes;editedIndex=i;removeCamera();return warning},
         reset(){remapShowCams()}})`,ctx);
  }
  const s=desk();
  s.drive(7,'hold');s.drive(5,'back');s.drive(6,'start');s.drive(8,'home');
  const held=s.programRig(7,12),preview=s.programRig(5,12),last=s.programRig(8,12),removed=s.programRig(6,12);
  assert.equal(held.clock.dir,0);assert.equal(held.clock.u,.63);
  assert.equal(s.del(6,false).includes('此機正在播出'),false);assert.equal(s.rigs.length,9);
  assert.equal(s.bus.pg,7);assert.equal(s.programRig(7,24),held);
  s.del(6);
  assert.equal(s.bus.pg,6);assert.equal(s.bus.pv,5);assert.equal(s.rigs[6].name,'camera7');
  assert.equal(s.programRig(s.bus.pg,24),held);assert.equal(s.programRig(s.bus.pg,24).clock,held.clock);
  assert.equal(s.programRig(5,24),preview);assert.equal(s.programRig(7,24),last);
  assert.equal(s.busRig.has(8),false);assert.equal([...s.busRig.values()].includes(removed),false);
  assert.equal(s.opts.keySrc,7);assert.equal(s.opts.ledSrc,1);
  assert.equal(s.cuesByTime.get(2).cam,7);assert.equal(s.cuesByTime.get(2).lockedOriginal.cam,undefined);
  s.del(7);assert.equal(s.bus.pg,6);assert.equal(s.programRig(6,31),held);assert.equal(s.busRig.has(7),false);
  s.reset();assert.equal(s.busRig.size,0);assert.equal(s.programRig(6,24),s.rigs[6]);
  const standby=desk();standby.bus.pv=6;standby.drive(7,'hold');const keep=standby.programRig(7,12);
  assert.equal(standby.del(6).includes('此機正在播出'),false);assert.equal(standby.bus.pv,0);
  assert.equal(standby.bus.pg,6);assert.equal(standby.programRig(6,40),keep);
  // If the removed camera really was on air, retain the explicit warning and switch.
  for(const which of ['pg','pv']){
    const x=desk();x.bus[which]=6;x.bus.level=.4;x.drive(6,'hold');
    assert.ok(x.del(6).includes('此機正在播出'));assert.equal(x.bus.level,0);assert.equal(x.bus.run,null);
    assert.equal(x.bus[which],0);assert.equal([...x.busRig.values()].some(r=>r.name==='camera6'),false);
  }
});

test('KEY 4 on-air web layers explain the foreground lyric limit only for stage canvas capture',()=>{
  const readouts=[],nop=()=>{};
  class Node {
    constructor(tag){Object.assign(this,{tag,children:[],style:{},dataset:{},classList:{toggle:nop},hidden:false,writes:0})}
    set hidden(v){this._hidden=v;this.writes=(this.writes||0)+1}
    get hidden(){return this._hidden}
    append(...items){for(const c of items){c.parentElement=this;this.children.push(c)}}
    add(n){this.append(n)}
    setAttribute(k,v){this[k]=v}
    remove(){this.parentElement.children=this.parentElement.children.filter(n=>n!==this)}
    getBoundingClientRect(){return {width:1920,height:1080,left:0,top:0}}
    getContext(){return {id:this.className||'pg',canvas:this,setTransform:nop,clearRect:nop}}
  }
  const host=new Node('div'),pg=Object.assign(new Node('canvas'),{width:1920,height:1080});host.append(pg);
  const win={addEventListener:nop,dispatchEvent:nop},bucket={};
  const document={createElement:t=>new Node(t),getElementById:()=>pg,addEventListener:nop,removeEventListener:nop};
  vm.runInNewContext(read('live-stage/desk-media.js'),{document,window:win,HTMLVideoElement:class{},
    URL:class{constructor(){this.href='https://test.invalid/';this.host='test.invalid'}},CustomEvent:class{},
    Option:class{},ResizeObserver:class{observe(){}disconnect(){}}});
  const media=win.DeskMedia,slot=media.mount(host,3),other=media.mount(host,1);
  const children=n=>[n,...(n.children||[]).flatMap(children)];
  const key="KEY 4 網頁上播時，舞台畫布輸出不含網頁和前景歌詞。若要讓 OBS 舞台來源顯示前景歌詞，請關閉 KEY 4 或改用圖片／短片。",hint=children(slot).find(x=>x.textContent===key);assert.ok(hint);
  assert.equal(children(other).some(x=>x.textContent===key),false);assert.equal(hint.hidden,true);
  const url=children(slot).find(x=>x.type==='url'),load=children(slot).find(x=>x.title==='載入隔離網頁');
  url.value='https://test.invalid/';load.onclick();assert.equal(media.hasPage(),true);assert.equal(hint.hidden,true);
  const fly=read('live-stage/fly-desk.js'),fx=fly.slice(fly.indexOf(' function output('),fly.indexOf(' function pvEvents('));
  const layer={src:'media',value:1,alpha:100,x:0,y:0,scale:100,mask:'none'};
  const bus={fade:0};let strength=1;
  const render=vm.runInNewContext(fx+';output',{state:{pending:null,interlude:false},bus,opts:{lyrics:true},staged:()=>layer,
    artLevel:i=>i===3?strength:1,paint:nop,mix:(a,b,u)=>a+(b-a)*u,videos:()=>media,drawDSK:c=>readouts.push(c.id)});
  const draw=(preview=false)=>render(pg.getContext('2d'),0,[],{},null,0,preview);
  draw(true);assert.equal(hint.hidden,true);assert.equal(readouts.pop(),'pg');
  draw();assert.equal(hint.hidden,false);assert.equal(readouts.pop(),'dm-type');
  const writes=hint.writes;for(let i=0;i<60;i++)draw();assert.equal(hint.writes,writes);
  bus.fade=1;draw();assert.equal(hint.hidden,true);assert.equal(readouts.pop(),'pg');
  bus.fade=0;strength=0;draw();assert.equal(hint.hidden,true);
  strength=1;draw();assert.equal(hint.hidden,false);
  media.clear(3);assert.equal(hint.hidden,true);draw();assert.equal(readouts.pop(),'pg');
  vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:table=>Object.assign(bucket,table)}}});
  assert.equal(bucket[key].length,5);assert.equal(new Set([key,...bucket[key]]).size,6);
  for(const text of [key,...bucket[key]])assert.ok(text.includes('OBS')&&text.includes('KEY 4'));
});

test('Removing an unready first KEY file leaves the existing on-air camera or still alone',async()=>{
  class El {
    constructor(){this.children=[];this.dataset={};this.classList={toggle:noop}}
    append(...items){this.children.push(...items)} add(item){this.append(item)}
    setAttribute(){} removeAttribute(){} addEventListener(){}
  }
  const waiting=[],events=[],revoked=[],listeners={};let serial=0,takeovers=0;
  const deferred=()=>new Promise((resolve,reject)=>waiting.push({resolve,reject}));
  class Video extends El {play(){return deferred()} pause(){} load(){}}
  const window={addEventListener:(k,fn)=>listeners[k]=fn,dispatchEvent(e){events.push([e.detail.index,e.detail.ready]);listeners[e.type](e)}};
  const layers={fx:[0,1,2,3].map(()=>({value:1})),next:[false,true,true,false,true]},bus={mode:'auto',autoKey:1,key:true,level:0};
  const cover={disabled:true};
  const ctx={window,$:id=>id==='cover'?cover:null,document:{createElement:t=>t==='video'?new Video():new El()},Option:El,
    Image:class extends El {decode(){return deferred()}},HTMLVideoElement:Video,
    URL:{createObjectURL:()=>String(++serial),revokeObjectURL:u=>revoked.push(u)},
    CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail}},
    layers,bus,opts:{keySrc:2},state:{interlude:false},FlyDesk:{applyPosition:noop},
    dirty:false,loadedKeyInputs:new Set(),takeover(){bus.mode='manual';takeovers++},mix:(a,b,t)=>a+(b-a)*t,
    readLayer:noop,syncTools:noop,invalidate:noop};
  const fly=read('live-stage/fly-desk.js'),ls=read('live-stage/layers.js');
  const listen=fly.indexOf("window.addEventListener('deskmediachange'");
  vm.runInNewContext(ls.slice(ls.indexOf('function opacityOf('),ls.indexOf('function finishLayers('))+
    fly.slice(listen,fly.indexOf("   for(const prop of ['blend'",listen)),ctx);
  vm.runInNewContext(read('live-stage/desk-media.js'),ctx);
  const media=window.DeskMedia;
  function deck(i){
    const root=media.mount(new El(),i),buttons=root.children[0].children,file=buttons[1];
    const remove=buttons.find(el=>el.title==='停止並釋放這個來源');
    return {remove,load(kind='png'){file.files=[{name:'dummy.'+kind,type:kind==='mp4'?'video/mp4':'image/png'}];file.onchange();return waiting.shift()}}
  }
  const mounted=new Map();
  for(const [i,src,kind] of [[0,3,'png'],[1,4,'mp4'],[3,'still','png']]){
    const d=deck(i);mounted.set(i,d);layers.fx[i].src=src;
    assert.equal(d.remove.disabled,true);
    const pending=d.load(kind);assert.equal(d.remove.disabled,false);d.remove.onclick();
    assert.equal(d.remove.disabled,true);
    if(i===1)pending.reject(Error('cancelled'));else pending.resolve();await wait();
    assert.equal(layers.fx[i].src,src);assert.equal(layers.fx[i].value,1);
    assert.equal(layers.next[i+1],true);assert.equal(media.get(i),null);
  }
  assert.deepEqual(events,[]);assert.equal(takeovers,0);assert.equal(bus.key,true);
  assert.deepEqual(revoked,['1','2','3']);
  // The separate on-air switch still explicitly turns off the camera.
  const air=ls.indexOf('airBtn.onclick=()=>{');
  vm.runInNewContext('const i=0,airBtn={};'+ls.slice(air,ls.indexOf('     slot.append',air))+';airBtn.onclick()',ctx);
  assert.equal(layers.fx[0].value,0);assert.equal(bus.key,false);assert.equal(takeovers,1);
  // Clearing real external media still takes its layer off, including a pending replacement.
  for(const [i,replacing] of [[1,false],[3,true]]){
    const d=mounted.get(i);d.load().resolve();await wait();assert.ok(media.get(i));
    assert.equal(layers.fx[i].src,'media');const late=replacing?d.load():null;d.remove.onclick();
    late?.resolve();await wait();assert.equal(media.get(i),null);assert.equal(layers.fx[i].value,0);
    assert.equal(layers.fx[i].src,1);
  }
  assert.deepEqual(events,[[1,true],[1,false],[3,true],[3,false]]);
  // Clear/reset callers and the dedicated interlude source retain their existing notifications.
  const pending=mounted.get(0).load();media.clear(0);pending.resolve();await wait();
  const intro=deck(4),clip=intro.load('mp4');intro.remove.onclick();clip.reject(Error('cancelled'));await wait();
  assert.deepEqual(events.slice(-2),[[0,false],[4,false]]);assert.equal(cover.disabled,true);
  const last=mounted.get(3).load();window.DeskMedia.dispose();last.resolve();await wait();
  assert.deepEqual(events.at(-1),[3,false]);assert.equal(mounted.get(3).remove.disabled,true);
  assert.equal(revoked.length,serial);assert.equal(new Set(revoked).size,serial);
});

test('Quick song tempo writes the same grid as both pulse editors and supersedes any pending TAP',()=>{
  const meter=read('live-stage/engine/meter.js'),director=read('live-stage/director.js'),basic=read('live-stage/basic-ui.js');
  const choice=meter.slice(meter.indexOf('function pulseChoice('),meter.indexOf('function classifyVisualPace('));
  const method=director.slice(director.indexOf(' setBpmMultiplier(val){'),director.indexOf(' getBpmMultiplier(){'));
  const click=basic.match(/btn\.onclick = \(\) => \{\s*localState\.bpmMultiplier[\s\S]*?\n      \};/)[0];
  const storage=new Map();
  function session(demo=false, song='song-a'){
    const timers=new Map(),count={plan:0,wave:0,sync:0,write:0,remove:0};
    const audio={paused:true,currentTime:39.75,playbackRate:1};
    const track={musicOnly:true,audio:{rawBpm:120,bpm:120,pulse:{reason:'raw'}}};
    const roots=[0,1].map(()=>{
      const nodes=new Map(),buttons=[];
      return {classList:{add:noop},querySelector(k){
        if(!nodes.has(k))nodes.set(k,{dataset:{},toggleAttribute:noop,append:b=>buttons.push(b)});
        return nodes.get(k);
      },querySelectorAll:()=>buttons,buttons};
    });
    const ctx={document:{head:{append:noop}},window:{},track,audio,bus:{mode:'manual'},
      songSource:{meta:{id:song},beatmap:{energy:[1,2],duration:80,beats:[0,.5,1]}},
      params:new URLSearchParams(demo?'demo=1':''),localStorage:{getItem:k=>storage.get(k)??null,
        setItem(k,v){count.write++;storage.set(k,v)},removeItem(k){count.remove++;storage.delete(k)}},
      el:()=>({dataset:{}}),press:(n,v)=>{n.pressed=v},$:k=>k==='pulsePanel'?roots[0]:k==='proPulsePanel'?roots[1]:null,
      setTimeout(fn){timers.set(fn,fn);return fn},clearTimeout:id=>timers.delete(id),
      drawWave:()=>count.wave++,syncControls:()=>count.sync++,follow:noop,invalidate:noop};
    vm.runInNewContext(choice+read('live-stage/pulse.js')+
      '\nfunction makeShow(){const p=pulseSetting();track.audio.bpm=p.mode==="half"?60:p.mode==="double"?240:p.mode==="manual"?p.bpm:120;track.audio.pulse.reason=p.mode;countPlan()}'+
      '\nconst api={'+method+'};function quick(mult){const btn={},localState={},getApi=()=>api,syncBasicOneClick=()=>{};'+click+';btn.onclick()}',
      Object.assign(ctx,{countPlan:()=>count.plan++}));
    ctx.initPulseSource();
    return {ctx,roots,count,audio,track,timers,grid:()=>JSON.parse(JSON.stringify(ctx.pulseSetting())),
      mode:(root,id)=>root.buttons.find(b=>b.dataset.modeChoice===id).onclick(),
      input(root,key,value){const n=root.querySelector('[data-pulse='+key+']');n.valueAsNumber=value;n.onchange()},
      read:(root)=>[root.buttons.find(b=>b.pressed)?.dataset.modeChoice,root.querySelector('[data-pulse=bpm]').value]};
  }
  const u=session(),[basicPanel,proPanel]=u.roots;
  u.ctx.initPulseUI();
  u.mode(proPanel,'double');u.input(proPanel,'shift',117);
  for(const [mult,mode,bpm] of [[.5,'half',60],[1,'original',120],[2,'double',240],[null,'auto',120]]){
    const prev={...u.count};u.ctx.quick(mult);
    assert.deepEqual(u.grid(),{mode,bpm:0,shift:117});
    for(const p of [basicPanel,proPanel])assert.deepEqual(u.read(p),[mode,bpm]);
    assert.deepEqual(session().grid(),u.grid(),'reopening restores this song, not the older editor selection');
    assert.deepEqual(session(false,'song-b').grid(),{mode:'auto',bpm:0,shift:0});
    for(const k of ['plan','wave','sync','write'])assert.equal(u.count[k]-prev[k],1,'exactly one '+k);
  }
  u.input(proPanel,'bpm',96);assert.deepEqual(session().grid(),{mode:'manual',bpm:96,shift:117});
  for(const t of [1000,1600,2200])proPanel.querySelector('[data-pulse=tap]').onclick({timeStamp:t});
  assert.equal(u.timers.size,1);u.ctx.quick(.5);for(const fn of u.timers.values())fn();
  assert.equal(u.timers.size,0);assert.deepEqual(u.grid(),{mode:'half',bpm:0,shift:117});
  u.input(basicPanel,'shift',-73);
  for(const t of [4000,4600,5200])basicPanel.querySelector('[data-pulse=tap]').onclick({timeStamp:t});
  assert.equal(u.timers.size,1);for(const fn of u.timers.values())fn();
  assert.deepEqual(session().grid(),{mode:'manual',bpm:100,shift:-73});
  assert.deepEqual(u.audio,{paused:true,currentTime:39.75,playbackRate:1});
  u.input(basicPanel,'shift',0);u.ctx.quick(null);
  assert.equal(u.count.remove,1);assert.deepEqual(session().grid(),{mode:'auto',bpm:0,shift:0});
  const demo=session(true);demo.ctx.initPulseUI();demo.ctx.quick(2);
  assert.equal(demo.grid().mode,'double');assert.equal(demo.count.write+demo.count.remove,0);
  const early=session();early.ctx.quick(1);
  assert.equal(early.grid().mode,'original');assert.equal(early.count.plan,1);assert.equal(early.count.write+early.count.remove,0);
});

test('Basic quick tempo accurately reflects an active manual song BPM across professional editing and reopening',()=>{
 const storage=new Map(),attempts=[];
 function open(){
  function node(tag,text=''){
   const attrs=new Map();const n={tagName:tag.toUpperCase(),children:[],parentElement:null,dataset:{},classList:{add:noop},style:{},value:'',textContent:text,open:false,hidden:false,
    get firstChild(){return this.children[0]||null},get nextSibling(){const a=this.parentElement?.children||[];return a[a.indexOf(this)+1]||null},
    get valueAsNumber(){return +this.value},set valueAsNumber(v){this.value=String(v)},
    setAttribute(k,v){attrs.set(k,String(v));if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())]=String(v)},getAttribute:k=>attrs.get(k)??null,
    toggleAttribute(k,on){if(on)attrs.set(k,'');else attrs.delete(k)},
    append(...items){for(const x of items){if(x.tagName==='FRAGMENT'){this.append(...[...x.children]);continue}const p=x.parentElement;if(p)p.children.splice(p.children.indexOf(x),1);x.parentElement=this;this.children.push(x)}},
    insertBefore(x,b){if(x.tagName==='FRAGMENT'){for(const child of [...x.children])this.insertBefore(child,b);return}const at=b?this.children.indexOf(b):this.children.length;assert.ok(at>=0);const p=x.parentElement;if(p)p.children.splice(p.children.indexOf(x),1);x.parentElement=this;this.children.splice(at,0,x)},
    add(x){this.append(x)},showModal(){this.open=true},close(){this.open=false},addEventListener:noop,click(){this.onclick?.()},
    matches(sel){const a=/^(\w+)?\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/.exec(sel);if(a){const key=a[2],v=key.startsWith('data-')?this.dataset[key.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())]:key==='value'?this.value:this.getAttribute(key);return (!a[1]||this.tagName===a[1].toUpperCase())&&(a[3]===undefined?v!=null:v===a[3])}return sel[0]==='.'?(this.className||'').split(' ').includes(sel.slice(1)):this.tagName===sel.toUpperCase()},
    querySelectorAll(sel){const a=[];for(const x of this.children){if(x.matches(sel))a.push(x);a.push(...x.querySelectorAll(sel))}return a},querySelector(sel){return this.querySelectorAll(sel)[0]||null},
    set innerHTML(s){this.children=[];const stack=[this];for(const tok of s.match(/<[^>]+>|[^<]+/g)||[]){if(tok.startsWith('</')){stack.pop();continue}if(!tok.startsWith('<')){stack.at(-1).textContent+=tok;continue}const m=/^<([\w-]+)([^>]*)>/.exec(tok);if(!m)continue;const c=node(m[1]);for(const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)){c.setAttribute(a[1],a[2]??'');if(a[1]==='class')c.className=a[2];else if(['min','max','step','type','value'].includes(a[1]))c[a[1]]=a[2]}stack.at(-1).append(c);if(c.tagName!=='INPUT')stack.push(c)}}};return n
  }
  const body=node('body'),head=node('head'),find=(root,id)=>root.id===id?root:root.children.map(n=>find(n,id)).find(Boolean);
  const add=(id,tag='div',parent=body)=>{const n=node(tag);n.id=id;parent.append(n);return n},$=id=>find(body,id)||add(id);
  const settings=add('settings');settings.className='basicOnly';const heading=node('div');heading.className='heading';settings.append(heading);add('reset','button',heading);
  add('basics','div',settings);const more=add('more','details',settings);add('pulsePanel','div',more);const quick=node('div');quick.className='quick';settings.append(quick);
  for(const id of ['resume','reroll','tryKey'])add(id,'button',quick);
  const scoring=add('scoring','dialog');add('proPulsePanel','div',scoring);
  for(const id of ['basic','pro','score'])add(id,'button');add('audio','audio');
  const document={body,head,readyState:'loading',addEventListener:noop,getElementById:id=>find(body,id),createElement:t=>node(t),createDocumentFragment:()=>node('fragment')};
  function Option(label,value){const n=node('option',label);n.value=String(value);return n}
  const songSource={meta:{id:'pulse-fixture'},beatmap:{duration:20,bpm:120,energyRate:50,energy:Array(1000).fill(80),beats:Array.from({length:40},(_,i)=>i*.5)}};
  const audio={currentTime:0,paused:true,playbackRate:1},track={musicOnly:true,world:{scene:'tidal'},stageName:'Test',audio:null,meta:{duration:20},options:{}};
  const window={},localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>{attempts.push(k);storage.set(k,v)},removeItem:k=>{attempts.push(k);storage.delete(k)}};
  const ctx=vm.createContext({document,Option,window,localStorage,songSource,audio,track,$,places:{tidal:'Tidal'},routeGroups:{},style:1,opts:{style:'auto'},styles:{auto:{title:'自動（依歌曲）'}},
    bus:{mode:'auto',locked:false},rescueBust:{active:false},toggleRescueBust:noop,quickTweaks:{steady:false,moreSinger:false,lessFx:false},activeStylePersonality:()=>({key:'concert',title:'大型演唱會'}),
    params:new URLSearchParams(),J:{ES_PACK:true,register:noop},prepareShow:noop,arrange:noop,resolveShowWall:noop,schedule:()=>[],plan:[],world:null,setTimeout:noop,clearTimeout:noop,requestAnimationFrame:noop,queueMicrotask,paintCues:noop,follow:noop,invalidate:noop,drawWave:noop,
    view:'basic',initDone:false,session:{play:null},print:noop,on:(id,fn)=>$(id).onclick=fn,press:(n,v)=>{if(typeof n==='string')n=$(n);n.setAttribute('aria-pressed',String(v))},el:(tag,text)=>node(tag,text)});
  const director=read('live-stage/director.js'),desk=read('live-stage/desk.js'),score=read('live-stage/score.js');
  const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  for(const lib of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])vm.runInContext(read('live-stage/engine/'+lib+'.js'),ctx);
  vm.runInContext(read('live-stage/pulse.js')+director.slice(director.indexOf('window.LiveStageAPI={'))+
    '\n'+slice(director,'function makeShow(','function atShot(')+'function syncControls(){window.syncBasicOneClick?.()}'+
    slice(desk,'function changeView(','function camLabel(')+'\ninitPulseSource();makeShow();initPulseUI();',ctx);
  vm.runInContext(read('live-stage/basic-ui.js')+'\nwindow.initBasicOneClick();',ctx);
  vm.runInContext("on('basic',()=>changeView('basic'));on('pro',()=>changeView('pro'));",ctx);
  // Canonical score button opens the professional modal and its cue sheet; unrelated preview work is a no-op.
  const part=slice(score," on('score',()=>{"," on('clearLook',");
  Object.assign(ctx,{channels:[],fill:noop,switchSheet:noop,listCues:noop,chooseCue:noop,atShot:()=>0});vm.runInContext(part,ctx);
  $('basic').click();$('quickTweaks').open=true;
  return {ctx,get track(){return ctx.track},audio,$,body,grid:()=>JSON.parse(JSON.stringify(ctx.pulseSetting())),pressed:()=> $('quickTweaks').querySelectorAll('[data-mult]').filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.mult),
    label:()=> $('quickTweaks').querySelector('.basicTempoField').querySelector('.basicTempoLabel').textContent,
    aria:()=>{const field=$('quickTweaks').querySelector('.basicTempoField'),span=field.querySelector('.basicTempoLabel'),seg=field.querySelector('.basicTempoSeg');return [span.id,seg.getAttribute('aria-labelledby')]},
    preset:v=>$('quickTweaks').querySelectorAll('[data-mult]').find(b=>b.dataset.mult===v).click(),
    professionalBpm:v=>{$('pro').click();assert.equal(body.dataset.mode,'pro');$('score').click();assert.equal(scoring.open,true);const field=$('proPulsePanel').querySelector('[data-pulse=bpm]');field.valueAsNumber=v;field.onchange();scoring.close();$('basic').click();assert.equal(body.dataset.mode,'basic')}};
 }
 const d=open();assert.deepEqual(d.pressed(),['auto']);assert.equal(d.grid().mode,'auto');assert.equal(d.label(),'拍速感覺');
 d.professionalBpm(96.25);assert.equal(d.grid().mode,'manual');assert.equal(d.track.audio.pulse.mode,'manual');assert.equal(d.track.audio.bpm,96.25);assert.equal(d.ctx.window.LiveStageAPI.getBpmMultiplier(),null);
 assert.equal(JSON.parse([...storage.values()][0]).bpm,96.25);
 assert.deepEqual(d.pressed(),[],'manual mode is not the Auto preset');assert.equal(d.label(),'手動 BPM · 96.25');
 const writes=attempts.length;const reopened=open();assert.equal(attempts.length,writes);assert.equal(reopened.grid().mode,'manual');assert.equal(reopened.track.audio.bpm,96.25);assert.deepEqual(reopened.pressed(),[]);assert.equal(reopened.label(),'手動 BPM · 96.25');
 assert.deepEqual(reopened.aria(),['basicTempoLabel','basicTempoLabel']);
 // A manual BPM equal to the detector's BPM is still a manual setting.
 reopened.professionalBpm(120);assert.deepEqual(reopened.pressed(),[]);assert.equal(reopened.label(),'手動 BPM · 120');assert.equal(reopened.grid().mode,'manual');
 for(const [id,mode,bpm] of [['0.5','half',60],['1','original',120],['2','double',240],['auto','auto',120]]){
   reopened.professionalBpm(96.25);const before=attempts.length;reopened.preset(id);
   assert.deepEqual(reopened.pressed(),[id]);assert.equal(reopened.label(),'拍速感覺');assert.equal(reopened.grid().mode,mode);assert.equal(reopened.track.audio.bpm,bpm);
   assert.equal(attempts.length,before+1);assert.deepEqual(open().pressed(),[id]);
 }
 // Older/temporarily incomplete audio metadata keeps the existing null/auto fallback.
 const pulse=reopened.track.audio.pulse;delete reopened.track.audio.pulse;reopened.ctx.window.syncBasicOneClick();assert.deepEqual(reopened.pressed(),['auto']);assert.equal(reopened.label(),'拍速感覺');reopened.track.audio.pulse=pulse;
 assert.deepEqual(reopened.audio,{currentTime:0,paused:true,playbackRate:1});
 for(const [lang,label] of [['zh-TW','手動 BPM'],['en','Manual BPM'],['ja','手動 BPM'],['ko','수동 BPM'],['zh-CN','手动 BPM'],['es','BPM manuales']]){
   const win={};const loc=vm.createContext({window:win,location:{search:'?lang='+lang},URLSearchParams,document:{documentElement:{},addEventListener:noop},MutationObserver:class{}});
   for(const f of ['stage-locale','lang-desk','lang-guide'])vm.runInContext(read('live-stage/'+f+'.js'),loc);
   assert.equal(win.StageLocale.t('手動 BPM · 96.25'),label+' · 96.25');
 }

 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js');
 assert.match(html,/<aside id="settings" class="basicOnly">[\s\S]*id="pulsePanel"/);assert.match(html,/<dialog id="scoring">[\s\S]*id="proPulsePanel"/);assert.match(desk,/initPulseUI\(\);[\s\S]*window.initBasicOneClick\(\)/);
});

test('Split PV lines keep exact word and glyph clocks only at verified, in-range word cuts',()=>{
  const engine=vm.createContext({J:{ES_PACK:true,register(){}},window:{}});
  for(const n of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('live-stage/engine/'+n+'.js'),engine);
  vm.runInContext(read('public/js/lyric-template-jizura-original.js'),engine);
  const {timeline}=engine.window.JizuraOriginal, json=x=>JSON.parse(JSON.stringify(x));
  const beatmap={duration:15,bpm:120,energyRate:50,energy:Array(750).fill(125),beats:Array.from({length:30},(_,i)=>i/2)};
  const plan=(...lyrics)=>engine.LivePV.plan({meta:{title:'Fixture'},lyrics,beatmap});
  const phrase=(tokens,space='',time=1000,first=0)=>({time,text:tokens.join(space),words:tokens.map((text,i)=>({
    text,start:first+i*495,duration:[230,340,475][i%3]}))});
  const words='現在 有人 經過 這座 橋下 的街 角落 抬頭 看見 星河 還在 發光'.split(' ');
  for(const [row,groups] of [
    [phrase(words),[6,6]], [phrase(words,'',75),[6,6]],
    [phrase('echo echo near the window then echo when the city lights turn blue'.split(' '),' ',1100,110),[5,4,4]]
  ]){
    const track=plan(row),lines=Array.from(track.lines),p=track.phrases[0],base=Math.max(0,row.time-75);
    assert.deepEqual(lines.map(l=>l.words.length),groups);
    assert.equal(p.start,row.time/1000);assert.deepEqual(json(p.words),row.words);assert.equal(p.text,row.text);
    assert.deepEqual(lines.flatMap(l=>json(l.words).map(w=>({...w,start:l.time+w.start-base}))),row.words);
    const full=timeline({text:row.text,time:base,words:row.words}),parts=lines.map(l=>timeline(l));
    for(const key of ['chars','s','e'])assert.deepEqual(parts.flatMap(x=>Array.from(x[key])),Array.from(full[key]));
    const back=lines.slice().reverse().map(l=>timeline(l)).reverse();
    assert.deepEqual(json(back),json(parts));
  }
  const regular=plan(phrase(words));
  assert.deepEqual(Array.from(regular.lines,l=>[l.text,l.time,l.duration,l.src]),[
    ['現在有人經過這座橋下的街',925,2970,0],['角落抬頭看見星河還在發光',3895,2950,0]]);
  // A mismatched mark, a word extending across a cut, a clipped endpoint or a clamped lead
  // cannot be assigned without changing the source clock. Keep the existing line-only output.
  const overlap=phrase(words);overlap.words[5].duration=530;
  const mismatch=phrase(words);mismatch.text=mismatch.text.slice(0,5)+'！'+mismatch.text.slice(5);
  const negative=phrase(words);negative.words[1].start=-4;
  const clipped=phrase(words);const next={time:6750,text:'下一句'};
  for(const rows of [[overlap],[mismatch],[negative],[clipped,next],[phrase(words,'',0)],[phrase(words,'',74)],
    [{time:1000,text:words.join(''),duration:5920}]]){
    const lines=Array.from(plan(...rows).lines).filter(l=>l.src===0);assert.ok(lines.length>1);
    for(const l of lines){
      assert.deepEqual(json(l.words),[{text:l.text,start:0,duration:l.duration}]);assert.equal(timeline(l),null);
    }
  }
  const short=phrase(['今晚','出發'],'',0),unsplit=plan(short);
  assert.equal(unsplit.lines.length,1);assert.strictEqual(unsplit.lines[0].words,unsplit.phrases[0].words);
  assert.deepEqual(json(unsplit.lines[0].words),short.words);
  assert.equal(plan().musicOnly,true);
});

test('Timed handback holds the active performance Macro until the cue and never clears a newer selection',()=>{
  const source=read('live-stage/score.js'),director=read('live-stage/director.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  const track={beat:.5,zero:0,phrases:[{text:'x',start:0,end:10},{text:'y',start:11.25,end:20}],
    world:{seed:1,scene:'arena'},hooks:[],meta:{duration:120}};
  const nodes={looks:{children:[]},returnAt:{value:'bar'}},audio={currentTime:10.2,paused:false};
  const bus={mode:'manual'},shot={start:0,end:120,section:'verse',rig:{}};
  const opts={typeStyle:'side',wall:'off',light:'blue',keyBlend:'auto'};
  let releases=0,follows=0;
  const ctx={audio,bus,track,opts,plan:[shot],session:{},atShot:()=>0,roleAt:()=>'',
    $:id=>nodes[id],press:noop,invalidate:noop,storyLook:()=>({type:'side',wall:'off',light:'blue'}),
    showHasWall:true,spatialLetters:[],VALID_LYRIC_TYPES:new Set(['side','solo','mark','auto']),
    lightAtTime:()=>1,ProShow:{read:noop,release(){releases++;}},window:{},FlyDesk:{reset:noop},
    resetManualLayers:noop,busRig:new Map(),follow(){follows++;}};
  vm.runInNewContext('let liveLook=null;\n'+part(source,'const macros=','function paintCues(')+
    read('live-stage/dispatch.js')+part(director,'function release(){','function setManualLevel(')+
    '\nglobalThis.api={select:setMacro,request:returnControl,tick:dispatchTick,cancel:cancelDispatch,'+
    'due:()=>dispatch.due,view:()=>{const s=sceneIntent(audio.currentTime);return s.type+"/"+s.light}};',ctx);
  const api=ctx.api,A='solo/violet',B='mark/show',plain='side/blue';
  const arm=(how='bar')=>{bus.mode='manual';audio.paused=false;nodes.returnAt.value=how;api.select(3);api.request();};
  for(const [how,due] of [['beat',10.5],['bar',12],['phrase',11.25]]){
    const n=releases;arm(how);assert.equal(api.due(),due);
    assert.equal(api.view(),A);api.tick(due-.001);assert.equal(api.view(),A);assert.equal(bus.mode,'manual');
    assert.equal(releases,n);api.tick(due);assert.equal(api.view(),plain);assert.equal(bus.mode,'auto');
    assert.equal(releases,n+1);api.tick(due+1);assert.equal(releases,n+1);
  }
  arm();api.cancel();api.tick(12);assert.equal(api.view(),A);assert.equal(bus.mode,'manual');
  for(const [choices,expected] of [[[2],B],[[2,3],A],[[null,3],A],[[null],plain]]){
    arm();for(const k of choices)api.select(k);api.tick(12);
    assert.equal(api.view(),expected);assert.equal(bus.mode,'auto');
  }
  arm();api.select(2);api.request();api.tick(12);assert.equal(api.view(),plain);
  nodes.returnAt.value='bar';bus.mode='manual';api.select(null);api.request();api.select(3);
  api.tick(12);assert.equal(api.view(),A);
  for(const [how,paused,mode] of [['now',false,'manual'],['bar',true,'manual'],['phrase',false,'auto']]){
    const n=releases;nodes.returnAt.value=how;bus.mode=mode;audio.paused=paused;
    api.select(3);api.request();assert.equal(api.due(),null);assert.equal(api.view(),plain);assert.equal(releases,n+1);
  }
  assert.equal(follows,releases);
});

test('Applying a style during shot replay cannot erase saved camera cues from the restored bank',async()=>{
  const editor=read('live-stage/editor.js'),score=read('live-stage/score.js'),takes=read('live-stage/takes.js');
  const section=(src,a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
  const label='請先停止重播分鏡，再套用風格。';
  const dictionary={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:v=>Object.assign(dictionary,v)}}});
  const rig=()=>({name:'Cam',choice:'custom',curve:'linear',after:'hold',seconds:4,keys:[{at:0,v:[1,1,0,0,3,0,0]}]});
  const pack=JSON.stringify({version:2,opts:{seconds:1,transition:'mix',lyricLayout:'full',keySrc:0,ledSrc:0,wallSrc:0,opacity:100},
    rigs:Array.from({length:6},rig)});
  for(const imported of [false,true]){
    const nodes=new Map(),notices=[],writes=[],bytes=JSON.stringify([[2,{cam:6,lockedOriginal:{cam:6}}]]);
    const element=()=>({children:[],open:false,append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
      setAttribute:noop,click(){return this.onclick?.()},showModal(){this.open=true},close(){this.open=false}});
    const $=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)};
    const session={capture:null,play:null},stored=new Map([['desk.user.local',pack],['song',bytes]]);
    const ctx={$,el:element,on:(id,fn)=>$(id).onclick=fn,print:(id,v)=>$(id).textContent=v,window:{},session,
      localStorage:{get length(){return stored.size},key:i=>[...stored.keys()][i],getItem:k=>stored.get(k),
        setItem:(k,v)=>{writes.push(k);stored.set(k,v)}},storePrefix:'desk.',cueKey:'song',params:{has:()=>false},
      cuesByTime:new Map(JSON.parse(bytes)),channels:[0,1,2,3,4,5,6],busRig:new Map(),bus:{},seven:Array.from({length:7},rig),
      fields:[],baseline:{},switchTimes:[1],transitions:{mix:1},BASE_CAMS:6,MAX_CAMS:12,cameraCurves:{linear:1},mounts:{},
      limitAxis:v=>v,shotTemplate:()=>({keys:[]}),clamp:(x,min,max)=>Math.max(min,Math.min(max,x)),
      DEFAULT_DIRECTOR_RULES:require('../live-stage/schema/live-stage-defaults.js').rules,
      release:noop,makeShow:noop,rebuildSources:noop,syncControls:noop,loadLetters:noop,takeTally:noop,
      cancelPendingReplay:noop,notice:x=>notices.push(x)};
    const api=vm.runInNewContext(
      'let opts={},rigs=seven,layers={},liveLook=null,showSeed=0; function reindexCameras(){channels.splice(0,channels.length,...rigs.keys())}\n'
      +section(score,'function saveScore(){','function editFor(')+section(score,'function remapShowCams(','const macros=')
      +section(takes,'function stopPass(){','function takeTally(){')+editor.slice(editor.indexOf('function validatePack(data){'))
      +'\ninitPacks();({count:()=>rigs.length,stop:stopPass})',ctx);
    const replay={macro:imported,undo:{opts:{},rigs:ctx.seven,layers:{},look:null,letters:[],seed:0}};
    const open=()=>$('pack').click(),apply=(reader=async()=>pack)=>{
      if(!imported)return $('saved').children[0].children[0].click();
      const field=$('packFile');field.files=[{size:pack.length,text:reader}];return field.onchange({target:field});
    };
    open();
    if(imported){
      let finish;const importing=apply(()=>new Promise(resolve=>{finish=resolve}));
      session.play=replay;finish(pack);await importing;
    }else{session.play=replay;await apply()}
    assert.equal(api.count(),7);assert.equal(session.play,replay);assert.equal($('packs').open,true);
    assert.equal($('packMsg').textContent,label);assert.deepEqual(writes,[]);assert.equal(JSON.stringify([...ctx.cuesByTime]),bytes);
    assert.equal(stored.get('song'),bytes);assert.deepEqual(notices,[]);
    $('packs').close();api.stop();assert.equal(api.count(),7);assert.equal(stored.get('song'),bytes);
    session.capture={}; // Ordinary recording is not replay and does not prevent an explicit style change.
    open();await apply();assert.equal(api.count(),6);assert.equal($('packs').open,false);assert.deepEqual(writes,['song']);
    assert.equal(stored.get('song'),JSON.stringify([[2,{lockedOriginal:{}}]]));assert.deepEqual(notices,['已套用風格']);
  }
  assert.equal(dictionary[label]?.filter(s=>s.trim()).length,5);
});

test('Camera operations keep the selected physical camera after an earlier slot is removed',()=>{
  const bank=read('live-stage/bank.js'),desk=read('live-stage/desk.js'),dispatch=read('live-stage/dispatch.js');
  const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  const logic=section(bank,'function reindexCameras(){','function freshCamera(')+bank.slice(bank.indexOf('function commitCameras('))+
    section(desk,'function rebuildSources(){','function initPanel(){')+dispatch.slice(dispatch.indexOf('function syncRigFields(){'))+
    ';initDispatch();({removeCamera,saveCamera})';
  function setup(n,selected,edit,allow=true){
    const rigs=Array.from({length:n},(_,id)=>({id,name:'same name',trigger:'song',mount:'free'})),orig=rigs.slice(),nodes=new Map();
    const buttons=['hold','back','preview'].map(drive=>({dataset:{drive}})),calls=[];
    const el=()=>({dataset:{},style:{},append:noop,replaceChildren:noop,close:noop,getContext:()=>({})});
    const $=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)};
    let value='';const sel=$('operate');
    Object.defineProperty(sel,'value',{get:()=>value,set:v=>{value=sel.options?.includes(String(v))?String(v):''}});
    const fill=(node,opts)=>{node.options=opts.map(o=>String(o[0]));node.value=node.options[0]??''};
    const bus={pg:0,pv:1,mode:'manual',level:0},q={rigs,$,el,bus,fill,channels:orig.map(x=>x.id),editedIndex:edit,
      BASE_CAMS:6,session:{play:null,capture:null},document:{querySelectorAll:s=>s==='[data-drive]'?buttons:[]},camLabel:i=>'CAM '+(i+1)+' '+rigs[i].name,
      confirm:()=>allow,opts:{keySrc:0,ledSrc:0,wallSrc:0},baseline:{},layers:{fx:[],me:{src:[]}},smallFeeds:[],initDone:true,
      renameCameras:noop,refreshCamBank:noop,readLayer:noop,remapShowCams:noop,cancelDispatch:noop,schedule:()=>[],plan:[],
      syncControls:noop,invalidate:noop,notice:noop,on:noop,mounts:{free:'free'},endTest:noop,copy:o=>({...o}),busRig:new Map(),
      draft:{...(rigs[edit]||{id:edit}),name:'edited name'},clamp:(v,l,h)=>Math.max(l,Math.min(h,v)),
      drive:(i,cmd)=>calls.push([cmd,rigs[i].id]),assignCamera:(pv,i)=>calls.push([pv?'preview':'program',rigs[i].id])};
    const api=vm.runInNewContext(logic,q);sel.value=selected;sel.onchange();
    return {api,sel,bus,calls,buttons,rigs,orig,$};
  }
  for(const [n,selected,edit,allow,expect] of [[9,7,6,true,7],[8,7,6,true,7],[9,5,7,true,5],
    [9,6,6,true,7],[8,7,7,true,0],[9,7,6,false,7]]){
    const f=setup(n,selected,edit,allow);f.api.removeCamera();
    assert.equal(f.rigs.length,n-(allow?1:0));assert.equal(f.rigs[+f.sel.value],f.orig[expect]);
    assert.deepEqual([f.bus.pg,f.bus.pv,f.bus.level],[0,1,0]);assert.deepEqual(f.calls,[]);
    for(const b of f.buttons)b.onclick();
    assert.deepEqual(f.calls,[['hold',expect],['back',expect],['preview',expect]]);
    f.$('support').value='rail';f.$('support').onchange();
    assert.equal(f.orig[expect].mount,'rail');assert.equal(f.rigs.filter(r=>r.mount==='rail').length,1);
  }
  for(const edit of [6,7,9]){
    const f=setup(9,7,edit);f.api.saveCamera();
    assert.equal(f.rigs[+f.sel.value].id,7);assert.equal(f.rigs.length,edit===9?10:9);
    assert.deepEqual(f.calls,[]);f.buttons[0].onclick();assert.deepEqual(f.calls,[['hold',7]]);
  }
});

test('Saving an untouched camera keeps its manual clock and pose without skipping persistence',()=>{
  const d=read('live-stage/director.js'),e=read('live-stage/editor.js'),b=read('live-stage/bank.js'),f=read('live-stage/dispatch.js');
  const section=(s,a,end)=>{const i=s.indexOf(a),j=s.indexOf(end,i+a.length);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const source=[
    section(d,'function interp(','// The two endpoints'),section(d,'function baseMotion(','// A 0.15'),
    section(d,'function programRig(','function makeShow('),section(f,'function drive(','function cueOnce('),
    section(e,'function touchDraft(){','function insertFrame('),section(e,'function endTest(){','function tickEditor('),
    section(e,'function cameraTitle(){','window.addEventListener('),
    'const fieldInputs=[];',section(e,'function aimControls(){','function beginTest('),
    section(b,'function commitCameras(','function removeCamera('),
    section(e," $('camTitle').oninput="," $('position').oninput="),
    section(e," on('factory',"," on('still',"),
    section(e," $('editor').onclose="," $('editCam').onchange="),
  ].join('\n');
  for(const scenario of ['untouched','custom','reverse','offair','changedWithoutFlag','factory','renamed','new','cancel']){
    const r=JSON.parse(vm.runInNewContext(`(()=>{
      const BASE_CAMS=6,names=Array.from({length:8},(_,i)=>'CAM'+(i+1)),ui={},buttons={},writes=[],notice=()=>{};
      const $=id=>ui[id]??={},on=(id,fn)=>{buttons[id]=fn},copy=x=>JSON.parse(JSON.stringify(x)),window={};
      const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x)),mix=(a,b,x)=>a+(b-a)*x,cameraCurves={};
      const freshCamera=i=>({name:names[i],choice:'move',seconds:10,curve:'linear',after:'hold',edited:i>=6,
        keys:[{at:0,v:[2,1,0,0,4,0,0]},{at:1000,v:[2,1,20,0,4,0,0]}]});
      const rigs=names.slice(0,7).map((_,i)=>freshCamera(i)),busRig=new Map(),audio={currentTime:10},bus={mode:'manual',pg:0,pv:1},opts={pace:1};
      const selected=scenario==='new'?7:scenario==='custom'?6:scenario==='offair'?1:0;bus.pg=scenario==='custom'?6:0;
      const camLabel=i=>rigs[i].name,showCameraActions=()=>{},checkpoint=()=>{},reindexCameras=()=>{},rebuildSources=()=>{},
        schedule=()=>[],syncControls=()=>{writes.push(JSON.stringify(rigs));return true},invalidate=()=>{};
      let at=0,editedIndex=0,draft,recordAt=null,playAt=null,changed=false,edDirty=false,plan,closed=0;
      const setTime=u=>{at=u*1000};$('editor').close=()=>{closed++;$('editor').onclose()};
      ${source}
      const slot=scenario==='new'?0:selected;
      drive(slot,'home');drive(slot,'start');audio.currentTime=13;drive(slot,scenario==='reverse'?'back':'hold');
      const prev=busRig.get(slot),clock=prev.clock;
      const sample=t=>{const rig=programRig(slot,t),u=phase(rig,t);return [u,interp(rig,u)[2]];};
      audio.currentTime=15;
      const before=sample(15),later=sample(16);
      setEditCam(selected);
      if(scenario==='changedWithoutFlag')draft.aperture=0;
      if(scenario==='factory')buttons.factory(); // explicit reset, even when it equals the saved factory rig
      if(scenario==='renamed')$('camTitle').oninput({target:{value:'Updated'}});
      if(scenario==='cancel')$('editor').close();else saveCamera();
      return JSON.stringify({before,later,after:sample(15),next:sample(16),same:busRig.get(slot)===prev,
        clock:busRig.get(slot)?.clock===clock,closed,stored:writes.length,saved:writes[0]?JSON.parse(writes[0])[selected]:null})
    })()`,{scenario}));
    const replaced=['changedWithoutFlag','factory','renamed'].includes(scenario);
    assert.equal(r.stored,scenario==='cancel'?0:1);assert.equal(r.closed,1);
    assert.equal(r.same,!replaced);assert.equal(r.clock,!replaced);
    if(replaced){assert.deepEqual(r.after,[1,20]);assert.deepEqual(r.next,[1,20]);}
    else {assert.deepEqual(r.after,r.before);assert.deepEqual(r.next,r.later);}
    if(scenario==='untouched'){assert.deepEqual(r.before,[.3,6]);assert.deepEqual(r.later,[.3,6]);}
    if(scenario==='reverse')assert.ok(r.later[0]<r.before[0]);
    if(scenario==='renamed')assert.equal(r.saved.name,'Updated');
    if(scenario==='changedWithoutFlag')assert.equal(r.saved.aperture,0);
    if(scenario==='new')assert.equal(r.saved.edited,true);
  }
});

test('dispatch changes during replay do not rewrite the recorded rigs shared by a take and its macro',async()=>{
  const takes=read('live-stage/takes.js'),dispatch=read('live-stage/dispatch.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  for(const [different,offset] of [[false,0],[true,0],[true,4]]){
    const rig=(name,mount='free')=>({name,mount,trigger:'song',preRoll:.5,park:false,clock:{at:0,u:.2,dir:1},keys:[{t:0,v:[1]}]});
    const initial=[rig('desk')],table=[rig('recorded')],later=[rig('later','long')];
    if(different){table.push(rig('spare'));later.push(rig('later spare'))}
    const settings={next:[true],me:{mode:'mix',src:[0,0]},fx:[]};
    const first={t:2,pg:0,pv:0,opt:0,settings:1,rig:2,cue:3,look:-1,values:[],fade:0,level:0,transition:'mix'};
    const original={name:'Original',start:2,end:6,events:[first,{...first,t:4,rig:4}],data:[{place:'studio'},settings,table,{start:2,end:6},later],letters:[],seed:4};
    const session={bank:[original],selected:0,db:null,capture:null,play:null};
    const ctrls={},handlers={},$=k=>ctrls[k]??={value:'',checked:false},busRig=new Map();
    $('rangeFrom').value=2;$('rangeTo').value=6;$('passLabel').value='Shared';$('operate').value=0;
    const outputs=[],persisted=[];
    session.db={transaction:()=>({objectStore:()=>({put:rows=>persisted.push(JSON.stringify(rows))})})};
    const cx={window:{},session,busRig,rigs:initial,channels:[0],bus:{mode:'manual',pg:0},opts:{place:'studio'},layers:{},
      audio:{currentTime:2+offset,ended:false},lineOverrides:new Map(),authored:[],preparedLevel:-1,showSeed:0,liveLook:null,macros:[],plan:[],cueKey:'dummy',
      $,on:(k,fn)=>{handlers[k]=fn},fill:noop,camLabel:i=>String(i),document:{querySelectorAll:()=>[]},
      schedule:()=>[],print:noop,notice:noop,fmt:String,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),small:n=>n,
      pickPass:i=>{session.selected=i},makeShow:noop,prepareLetters:noop,release:()=>busRig.clear(),syncControls:noop,
      takeTally:noop,invalidate:noop,playSong:noop,cancelDispatch:noop,reindexCameras:noop,rebuildSources:noop,
      el:()=>({click:noop}),URL:{createObjectURL:()=>'',revokeObjectURL:noop},Blob:class{constructor(parts){outputs.push(parts[0])}},setTimeout:noop};
    const api=vm.runInNewContext(part(takes,'function saveSegment(','async function openTakes(')+
      part(takes,'function persistPass(','function intern(')+part(takes,'function currentPass(','function pickPass(')+
      part(takes,'function loadLetters(','function takeTally(')+dispatch+
      ';'+part(takes," on('exportPass',"," audio.addEventListener('ended'")+
      ';({saveSegment,playPass,setReplay,stopPass,persistPass,initDispatch,syncRigFields,table:()=>rigs})',cx);
    api.saveSegment();const macro=session.bank[0],before=JSON.stringify(session.bank);
    assert.equal(macro.data,original.data);api.initDispatch();await api.playPass(!!offset);assert.ok(session.play);
    if(different){assert.notEqual(api.table(),table);if(!offset)assert.equal(api.table()[1],table[1])}
    const active=busRig.get(0);if(!offset)assert.equal(active,table[0]);else assert.notEqual(active,table[0]);
    api.syncRigFields();$('support').onchange();assert.equal(busRig.get(0),active);
    $('support').value='rail';$('support').onchange();
    assert.equal(busRig.get(0).mount,'rail');assert.equal(session.play.shot.rig,busRig.get(0));assert.equal(busRig.get(0).clock,active.clock);
    assert.equal(table[0].mount,'free');assert.equal(api.table()[0].mount,'rail');
    for(const [id,key,value] of [['trigger','value','pre'],['preSeconds','value',2],['parkOff','checked',true]]){
      $(id)[key]=value;$(id).onchange();
    }
    assert.equal(api.table()[0].preRoll,2);assert.equal(api.table()[0].park,true);assert.equal(JSON.stringify(session.bank),before);
    api.setReplay(4+offset);assert.equal(busRig.get(0).mount,'long');
    $('support').value='crane';$('support').onchange();assert.equal(busRig.get(0).mount,'crane');
    assert.equal(table[0].mount,'free');assert.equal(later[0].mount,'long');assert.equal(session.play.shot.rig,busRig.get(0));
    handlers.exportPass();assert.equal(outputs.at(-1),JSON.stringify(macro));
    api.persistPass();assert.equal(persisted.at(-1),before);api.stopPass();assert.equal(api.table(),initial);
    assert.equal(initial[0].mount,different?'free':'crane');
    session.selected=1;cx.audio.currentTime=2;await api.playPass();assert.equal(busRig.get(0),table[0]);assert.equal(busRig.get(0).mount,'free');
    api.stopPass();handlers.exportPass();assert.equal(outputs.at(-1),JSON.stringify(original));assert.equal(JSON.stringify(session.bank),before);
    api.syncRigFields();$('support').value='tripod';$('support').onchange();assert.equal(initial[0].mount,'tripod');
  }
});

test('TAP saves beats in song time during variable-speed playback, not at the speed heard on the wall clock',()=>{
  const meter=read('live-stage/engine/meter.js').split('const directorDefaults=')[0];
  const pulse=read('live-stage/pulse.js'),storage=new Map();
  const source={meta:{id:'tap-fixture'},beatmap:{duration:6,bpm:120,energyRate:10,
    energy:Array(60).fill(48),beats:Array.from({length:12},(_,i)=>.1+i*.5)}};
  function panel(){
    const nodes=new Map();
    return {classList:{add:noop},querySelectorAll:()=>[],querySelector(k){
      if(!nodes.has(k))nodes.set(k,{dataset:{},toggleAttribute:noop,append:noop});
      return nodes.get(k);
    }};
  }
  function mount(){
    const audio={paused:false,currentTime:0,playbackRate:1},track={musicOnly:true,audio:{}};
    const roots=[panel(),panel()],timers=new Map();
    const ctx={audio,track,songSource:source,document:{head:{append:noop}},window:{},params:new URLSearchParams(),
      localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      el:()=>({dataset:{}}),press:noop,$:id=>id==='pulsePanel'?roots[0]:id==='proPulsePanel'?roots[1]:null,
      drawWave:noop,syncControls:noop,follow:noop,invalidate:noop,bus:{mode:'manual'},
      setTimeout:(fn,ms)=>(timers.set(fn,ms),fn),clearTimeout:fn=>timers.delete(fn)};
    vm.runInNewContext(meter+pulse+
      '\nfunction makeShow(){track.audio=choosePulse(songSource.beatmap,[],pulseSetting())}'+
      '\ninitPulseSource();makeShow();initPulseUI()',ctx);
    return {audio,track,timers,grid:()=>JSON.parse(JSON.stringify(ctx.pulseSetting())),
      click(wall,song,pro=false){audio.currentTime=song;roots[Number(pro)].querySelector('[data-pulse=tap]').onclick({timeStamp:wall})},
      flush(){for(const fn of [...timers.keys()]){timers.delete(fn);fn()}}};
  }
  for(const rate of [.5,1,1.5]){
    storage.clear();
    const u=mount();u.audio.playbackRate=rate;
    for(let i=0;i<5;i++)u.click(1000+500*i/rate,.225+.5*i,i%2===1);
    assert.equal(u.timers.size,1);
    assert.ok(Math.abs([...u.timers.values()][0]-Math.max(460,650/rate))<1e-6,'wall-clock debounce is unchanged');
    u.flush();assert.deepEqual(u.grid(),{mode:'manual',bpm:120,shift:125});
    const reopened=mount();assert.equal(reopened.audio.playbackRate,1);
    assert.equal(reopened.track.audio.pulse.period,.5);
    for(let i=0;i<5;i++)assert.ok(Math.abs(reopened.track.audio.beats[i]-(.225+.5*i))<1e-9);
    assert.equal(u.audio.currentTime,2.225);assert.equal(u.audio.playbackRate,rate);
  }
  storage.clear();
  const u=mount();
  u.audio.playbackRate=.5;u.click(1000,.225);u.click(2000,.725);u.click(3000,1.225);
  u.audio.playbackRate=1.5;u.click(3333,1.725);assert.equal(u.timers.size,0,'discard the old rate and its pending tap write');
  u.click(3666,2.225);assert.equal(u.timers.size,0);
  u.click(3999.6666666667,2.725);u.flush();assert.equal(u.grid().bpm,120);
  // Paused taps do not follow the persisted playback rate; keep the previously stored phase.
  u.audio.paused=true;for(let i=0;i<4;i++)u.click(5500+600*i,2.725);
  u.flush();assert.deepEqual(u.grid(),{mode:'manual',bpm:100,shift:125});
  for(const [rate,gap,expected] of [[.5,1000/3,360],[1.5,4000/3,30],[NaN,600,100]]){
    u.audio.paused=false;u.audio.playbackRate=rate;
    for(let i=0;i<4;i++)u.click(10000+i*gap,i*gap*(rate||1)/1000);
    u.flush();assert.equal(u.grid().bpm,expected);
  }
  const before=u.grid();
  for(const [rate,gap] of [[.5,200],[1.5,2000]]){
    u.audio.playbackRate=rate;for(let i=0;i<4;i++)u.click(16000+i*gap,i*gap*rate/1000);
    u.flush();assert.deepEqual(u.grid(),before,'out-of-range song BPM must not replace the valid grid');
  }
});

test('Removing a recalled KEY input before TAKE keeps a later preload off air without changing the saved memory',async()=>{
  const fly=read('live-stage/fly-desk.js'),director=read('live-stage/director.js'),layer=read('live-stage/layers.js');
  const part=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  function fixture(){
    class Node {
      constructor(){this.children=[];this.classList={toggle:noop};this.dataset={}}
      append(...xs){this.children.push(...xs)} add(n){this.append(n)} setAttribute(){} removeAttribute(){} addEventListener(){}
    }
    let resume;
    class Video extends Node {
      play(){return this.src==='pending.mp4'?new Promise(done=>{resume=done}):Promise.resolve()}
      pause(){} load(){}
    }
    const api={},events={},window={addEventListener:(k,f)=>events[k]=f,dispatchEvent:e=>events[e.type](e)};
    const scope={api,window,document:{createElement:t=>t==='video'?new Video():new Node()},HTMLVideoElement:Video,Option:Node,noop,
      URL:{createObjectURL:f=>f.name,revokeObjectURL:noop},CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail})}}};
    const fns=part(fly,' const slotsKey=',' const state=')+part(layer,'function baseLayers()','let layers=')+
      part(layer,'function setLayer(','function resetManualLayers()')+part(fly,' function recall(i){',' function update()')+
      part(fly,' function finish(change){',' function save(i){')+part(director,'function swapBuses(','function assignCamera(')+
      part(director,'function take(auto){','function keyMacro()')+part(director,'function tickBus(now){','// Public Live Stage API')+
      part(fly,"window.addEventListener('deskmediachange'","   for(const prop of ['blend'");
    vm.runInNewContext(read('live-stage/desk-media.js')+'\n'+`
      const layerNames=['K1','K2','K3','K4','D1','D2'],layers=baseLayers(),channels=[0,1,2,3],rigs=channels.map(()=>({}));
      const state={drafts:{},pending:null,preview:null,program:null},bus={pg:0,pv:1,level:0,run:null,mode:'manual'};
      const opts={keySrc:2,transition:'mix',seconds:.5},memory=[],session={},dispatch={},busRig=new Map(),hasStill=true;
      const videos=()=>window.DeskMedia,copy=x=>JSON.parse(JSON.stringify(x)),FlyDesk={state,finish,applyPosition:noop};
      const $=()=>({value:'pv'}),okCue=()=>true,assignCamera=(_,i)=>{bus.pv=i},notice=msg=>{throw Error(msg)};
      const update=noop,readLayer=noop,invalidate=noop,syncControls=noop,syncTools=noop,resolveShowWall=noop,applyPosition=noop;
      const onAirCamera=noop,takeover=noop,nowSec=()=>0,clamp=n=>Math.max(0,Math.min(1,n)),mix=(a,b,x)=>a+(b-a)*x;
      let dirty=false;
    `+fns+`
      Object.assign(api,{layers,state,bus,session,opts,recall,take,tickBus,memory,baseLayers});
    `,scope);
    function deck(i){
      const root=window.DeskMedia.mount(new Node(),i),bar=root.children[0].children,file=bar[1];
      return {remove:()=>bar.find(b=>b.title==='停止並釋放這個來源').onclick(),
        async load(name){file.files=[{name,type:'video/mp4'}];file.onchange();await wait();return window.DeskMedia.get(i)}};
    }
    return {a:api,deck,finishLoad:()=>resume(),get:i=>window.DeskMedia.get(i)};
  }
  function memory(a,i){
    const fx=a.baseLayers().fx;Object.assign(fx[i],{src:'media',value:1});
    const other=i===1?3:1;Object.assign(fx[other],{src:3,value:.4});
    return a.memory[0]={cam:2,rig:{name:'recalled'},trim:{zoom:1.25},aux:'still',me:a.baseLayers().me,
      settings:{keySrc:3,transition:'mix',seconds:.5},fx};
  }
  for(const [i,auto,fail] of [[0,false,false],[1,true,false],[3,false,true]]){
    const {a,deck,get}=fixture(),d=deck(i),old=await d.load('A.mp4'),m=memory(a,i),saved=JSON.stringify(m);
    a.recall(0);const held=a.state.pending,other=i===1?3:1,keep=JSON.stringify(held.fx[other]);
    if(fail)old.onerror();else d.remove();
    assert.equal(a.state.pending,held);assert.equal(held.fx[i].value,0);assert.equal(held.fx[i].src,i?1:3);
    assert.equal(JSON.stringify(held.fx[other]),keep);assert.equal(held.aux,'still');assert.equal(a.state.preview.zoom,1.25);
    a.take(auto);if(auto)a.tickBus(1);
    assert.equal(a.bus.pg,2);assert.equal(a.layers.auxPG,'still');assert.equal(a.layers.fx[i].value,0);
    assert.equal(a.state.program.zoom,1.25);assert.equal(JSON.stringify(m),saved);
    await d.load('B.mp4');assert.equal(get(i).src,'B.mp4');assert.equal(a.layers.fx[i].value,0,'preloading B does not turn the KEY on');
    a.recall(0);a.take(false);assert.equal(a.layers.fx[i].src,'media');assert.equal(a.layers.fx[i].value,1);
  }
  for(const mode of ['ready replacement','AUTO underway','T-bar underway','unrelated input','replay','pending-only cancel','missing then replacement']){
    const {a,deck,finishLoad}=fixture(),d=deck(1),other=deck(3);
    await d.load('A.mp4');const m=memory(a,1);a.recall(0);const stored=JSON.stringify(m);
    if(mode==='ready replacement')await d.load('B.mp4');
    if(mode==='AUTO underway'){a.take(true);d.remove()}
    if(mode==='T-bar underway'){a.bus.level=.25;d.remove();a.bus.level=0;d.remove()}
    if(mode==='unrelated input'){await other.load('Z.mp4');other.remove()}
    if(mode==='replay'){a.session.play={};d.remove()}
    if(mode==='pending-only cancel'){await other.load('pending.mp4');other.remove();finishLoad();await wait()}
    if(mode==='missing then replacement'){d.remove();await d.load('B.mp4');assert.equal(a.state.pending.fx[1].value,0);a.take(false);assert.equal(a.layers.fx[1].value,0)}
    else{assert.equal(a.state.pending.fx[1].src,'media',mode);assert.equal(a.state.pending.fx[1].value,1,mode)}
    assert.equal(JSON.stringify(m),stored,mode);
  }
});

test('same on-air camera keeps its explicit motion when AUTO transitions the armed KEY',()=>{
  const part=(f,a,b)=>{const s=read('live-stage/'+f),i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const D=(a,b)=>part('director.js',a,b),A=(a,b)=>part('dispatch.js',a,b);
  const code=D('function interp(', '// The two endpoints')+D('function baseMotion(', 'function phase(')+
    D('function snapshot(', 'function schedule(')+A('function mountedFrame(', 'function cancelDispatch(')+D('function phase(', '// A 0.15 m')+D('function programRig(', 'function makeShow(')+
    D('function takeover(', 'function release(')+D('function setManualLevel(', 'function assignCamera(')+
    D('function take(auto)', 'function keyMacro(')+D('function tickBus(now)', '// Public Live Stage API')+
    A('function cancelDispatch(', 'function cueOnce(')+part('layers.js','function setLayer(', 'function resetManualLayers(');
  function fixture(trigger,mode='hold',same=true){
    const noop=()=>{}, audio={currentTime:6.5},opts={pace:1,seconds:.8},channels=[0,1];
    const bus={mode:'manual',pg:0,pv:same?0:1,level:0,fade:0,autoKey:0,transition:'mix'};
    const rigs=channels.map(()=>({trigger,preRoll:5,seconds:10,after:'hold',park:false,curve:'linear',keys:[{at:0,v:[2,1.5,-12,1,5,0,0]},{at:1000,v:[2,1.5,28,1,5,0,0]}]}));
    const layers={preview:'raw',next:[true,true,false,false,false,false,false],auxPG:'',auxPV:'',
      fx:Array.from({length:6},()=>({value:0}))};
    const busRig=new Map(),fly={pending:null,preview:null,program:null,interlude:false};
    const ctx={hasStill:true,bus,rigs,busRig,layers,channels,opts,audio,dispatch:{},rescueBust:{active:false},session:{play:null},
      window:{},cameraCurves:{},rad:Math.PI/180,plan:[{}],atShot:()=>0,dirty:false,FlyDesk:{state:fly,finish:noop,applyPosition:noop},
      planNext:()=>1,nowSec:()=>20,clamp:(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x)),mix:(a,b,x)=>a+(b-a)*x,
      invalidate:noop,smooth:(a,b,x)=>(x-a)/(b-a)};
    Object.assign(ctx,vm.runInNewContext(code+'\n;({take,drive,tickBus,phase,snapshot,programRig,setManualLevel})',ctx));ctx.drive(0,mode);
    return {ctx,bus,rigs,busRig,layers,audio,fly,clock:busRig.get(0),phase:t=>ctx.phase(ctx.programRig(bus.pg,t),t)};
  }
  for(const trigger of ['pre','take'])for(const motion of ['hold','run','back']){
    const a=fixture(trigger,motion);assert.equal(a.phase(6.5),.65);
    const yaw=()=>a.ctx.snapshot(a.ctx.programRig(0,6.5),6.5).yaw;
    assert.equal(yaw(),14);a.ctx.take(true);assert.equal(yaw(),14);assert.equal(a.busRig.get(0),a.clock);assert.equal(a.bus.run.start,20);
    a.ctx.tickBus(20.4);assert.ok(Math.abs(a.bus.level-.5)<1e-8);assert.equal(a.bus.pg,0);
    const direction=motion==='hold'?0:motion==='back'?-1:1;
    assert.ok(Math.abs(a.phase(6.9)-(.65+.04*direction))<1e-8);
    a.ctx.tickBus(20.81);assert.equal(a.bus.run,null);assert.equal(a.bus.pg,0);assert.equal(a.layers.fx[0].value,1);
    assert.equal(a.busRig.get(0),a.clock);a.ctx.drive(0,'home');assert.equal(a.phase(6.9),0);
  }
  const b=fixture('pre','hold',false);b.ctx.take(true);assert.equal(b.bus.run.start,25);
  assert.equal(b.busRig.get(0),b.clock);assert.equal(b.busRig.get(1).clock.dir,1);
  b.ctx.tickBus(25.81);assert.equal(b.bus.pg,1);assert.equal(b.layers.fx[0].value,1);
  const k=fixture('pre');k.layers.next[0]=false;k.ctx.take(true);assert.equal(k.bus.run.start,20);assert.equal(k.busRig.get(0),k.clock);
  const cut=fixture('take');cut.ctx.take(false);assert.equal(cut.bus.run,null);assert.equal(cut.busRig.get(0),cut.clock);
  const bar=fixture('take');bar.ctx.setManualLevel(.25);assert.equal(bar.bus.level,.25);assert.equal(bar.busRig.get(0).clock.dir,1);
  for(const separate of [x=>x.layers.next[1]=false,x=>x.fly.preview={zoom:1.3},x=>x.fly.program={zoom:.9},
    x=>x.layers.auxPV='me',x=>x.layers.auxPG='still',x=>x.fly.pending={settings:{seconds:.5}},x=>x.fly.interlude=true,
    x=>x.bus.frozen=true,x=>x.bus.ftb=true,x=>x.ctx.rescueBust.active=true,x=>x.ctx.window.TalkCamera={active:true,cancel(){}},
    x=>x.ctx.session.play={},x=>x.ctx.window.ProCamera={current:()=>({motion:'studioBust'})},
    x=>x.ctx.window.ProShow={read:()=>({motion:'studioBust'})},x=>x.busRig.delete(0)]){
    const d=fixture('pre');separate(d);d.ctx.take(true);assert.equal(d.bus.run.start,25);
  }
});

test('Double Exposure never reveals an armed external KEY 1 file in place of the waist-up camera',()=>{
  const part=(file,from,to)=>{
    const src=read('live-stage/'+file),start=src.indexOf(from),end=src.indexOf(to,start);
    assert.ok(start>=0&&end>start,from);return src.slice(start,end);
  };
  const desk=read('live-stage/desk.js');
  const getHandler=id=>desk.split('\n').find(line=>line.includes("on('"+id+"',()=>")&&line.includes('keyMacro()'));
  const mixer=read('live-stage/mixer.js').split('\n'), nodes={}, notices=[], frames=[], assets=new Map();
  const window={addEventListener:(key,fn)=>{nodes[key]=fn},DeskMedia:{get:i=>assets.get(i)},ProCamera:{cut:noop}};
  const videos=()=>window.DeskMedia;
  const bus={mode:'manual',pg:3,pv:1,key:false,autoKey:0,level:0};
  const opts={keySrc:1,opacity:33,roam:'fixed'}, channels=[0,1,2,3],rigs=channels.map(cam=>({cam}));
  const ctx={window,bus,opts,channels,rigs,poses:rigs,videos,busRig:new Map(),layerNames:Array(6).fill(''),
    W:1920,H:1080,t:5,level:0,audio:{currentTime:5},state:{drafts:{},pending:null},
    notice:m=>notices.push(m),snapshot:r=>r,pairClear:(a,b)=>a.cam===0&&b.cam===2,
    on:(id,fn)=>{nodes[id]=fn},schedule:()=>[],plan:[],readLayer:noop,syncTools:noop,syncControls:noop,
    invalidate:noop,cancelDispatch:noop,loadedKeyInputs:new Set(),dirty:false,nowSec:()=>0,clamp:(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),
    composite:{save:noop,restore:noop,translate:noop,drawImage:im=>frames.push(im.id)}};
  const enter=vm.runInNewContext([
    part('layers.js','function baseLayers(){','let layers='),
    part('layers.js','function opacityOf(','function finishLayers('),
    part('layers.js','function artLevel(','function paintLayers('),
    part('director.js','function takeover(','function release('),
    part('director.js','function keyMacro(){','function toggleBlack('),
    part('fly-desk.js',' function staged(',' function stagePosition('),
    part('fly-desk.js',' function source(',' // Pack K1 and K2'),
    'const layers=baseLayers(), FlyDesk={state,paint,staged,applyPosition(){}};',
    part('fly-desk.js',"window.addEventListener('deskmediachange'","   for(const prop of ['blend'"),
    getHandler('macro'),getHandler('tryKey'),
    'function paintCustom(){const manual=bus.mode!=="auto";',
    mixer.find(s=>s.includes('const customKey=manual&&')),
    mixer.find(s=>s.includes('if(customKey)FlyDesk.paint(composite,0,')),'return customKey}',
    '({layers,paintCustom,setLayer})',
  ].join('\n'),ctx);
  const load=i=>{assets.set(i,{id:'file-'+i,readyState:4});nodes.deskmediachange({detail:{index:i,ready:true}})};
  load(0);load(1);
  for(const click of [nodes.macro,nodes.tryKey]){
    click();enter.paintCustom();
    assert.deepEqual(frames,[]);assert.deepEqual([bus.pg,opts.keySrc,bus.key,enter.layers.fx[0].value],[3,1,false,0]);
    assert.equal(enter.layers.fx[0].src,'media');assert.equal(assets.size,2);
  }
  const hint="KEY 1 已選用外部來源。若要疊上半身機位，請先在 KEY 1 移除該來源。",locales={};assert.deepEqual(notices,[hint,hint]);
  vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:dict=>Object.assign(locales,dict)}}});
  assert.equal(new Set([hint,...locales[hint]]).size,6);
  enter.setLayer(0,1);enter.paintCustom();assert.deepEqual(frames,['file-0']); // deliberate external ON
  nodes.macro();enter.paintCustom();assert.equal(bus.key,false);assert.deepEqual(frames,['file-0']); // original OFF
  assets.delete(0);nodes.deskmediachange({detail:{index:0,ready:false}});
  nodes.macro();assert.deepEqual([bus.pg,opts.keySrc,bus.key,enter.layers.fx[0].value],[0,2,true,1]);
  assert.equal(Boolean(enter.paintCustom()),false);assert.equal(enter.layers.fx[1].src,'media');assert.equal(assets.has(1),true);
  assert.deepEqual(notices,[hint,hint]);
});

function stageLocaleDataFixture(){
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
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this.value='';this.dataset={};this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
      if(text!=null)this.append(new TextNode(text))
    }
    get className(){return this.getAttribute('class')||''}set className(s){this.setAttribute('class',s)}
    get title(){return this.getAttribute('title')||''}set title(s){this.setAttribute('title',s)}
    get options(){return this.children.filter(n=>n.tagName==='OPTION')}
    get text(){return this.textContent}set text(s){this.textContent=s}
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){this.append(n)}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
    replaceChild(n,old){const i=this.childNodes.indexOf(old);assert.ok(i>=0);this.childNodes[i]=n;n.parentElement=this;old.parentElement=null;emit(this,'childList',{addedNodes:[n]});return old}
    after(...nodes){const p=this.parentElement;if(!p)return;const i=p.childNodes.indexOf(this)+1;p.childNodes.splice(i,0,...nodes);nodes.forEach(n=>n.parentElement=p);emit(p,'childList',{addedNodes:nodes})}
    prepend(...nodes){this.childNodes.unshift(...nodes);nodes.forEach(n=>n.parentElement=this);emit(this,'childList',{addedNodes:nodes})}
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
        for(const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)){child.setAttribute(a[1],a[2]??'');if(a[1]==='hidden')child.hidden=true;if(a[1]==='value')child.value=a[2]??''}
        stack.at(-1).append(child);if(!voids.has(child.tagName))stack.push(child)
      }
    }
    get isConnected(){return this===body||!!this.parentElement?.isConnected}
    get firstChild(){return this.childNodes[0]||null}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get children(){return this.childNodes.filter(n=>n.nodeType===1)}
    get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
    set textContent(s){this.replaceChildren(new TextNode(s))}
    append(...nodes){for(const n of nodes){n.parentElement=this;this.childNodes.push(n)}emit(this,'childList',{addedNodes:nodes})}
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
  const document={body,documentElement:new Element('html'),querySelector:s=>body.querySelector(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Saved Stage style names remain literal and distinguishable while the surrounding library UI changes language',()=>{
  const {Element,body,window,flush}=stageLocaleDataFixture();
  const nodes=new Map();const add=(id,tag,text,parent=body)=>{const n=new Element(tag,text);n.id=id;nodes.set(id,n);parent.append(n);return n};
  const $=id=>{assert.ok(nodes.has(id),id);return nodes.get(id)};
  const dialog=add('packs','dialog');add('pack','button','風格庫');add('packName','input',undefined,dialog);add('savePack','button','另存風格',dialog);
  add('saved','div',undefined,dialog);add('packMsg','p',undefined,dialog);add('export','button','匯出目前風格',dialog);add('import','button','匯入風格',dialog);add('packFile','input',undefined,dialog);
  const data=new Map(),attempts=[],applied=[];
  const localStorage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);attempts.push(k)},removeItem:k=>data.delete(k)};
  const director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),desk=read('live-stage/desk.js'),rules=read('live-stage/rules.js');
  const part=(source,a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
  const baseRig=i=>({name:'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',keys:[{at:0,v:[1,1,0,0,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  const plain=x=>JSON.parse(JSON.stringify(x));
  const context=vm.createContext({window,$,el:(tag,text)=>new Element(tag,text),on:(id,fn)=>$(id).onclick=fn,print:(id,t)=>$(id).textContent=t,
    localStorage,confirm:()=>true,notice:noop,copy:plain,baseRig,BASE_CAMS:6,shotTemplate:baseRig,clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),
    motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},places:{tidal:'tidal'},wallChoices:[['auto']],lightChoices:[['auto']],typeChoices:[['auto']],blendChoices:[['auto']],ProShow:{catalog:{palette:[]}},
    reindexCameras:noop,remapShowCams:noop,makeShow:noop,release:()=>applied.push(context.api.config().opts.opacity),rebuildSources:noop,syncControls:noop,
    deskReadBlocked:false});
  context.api=vm.runInContext(read('live-stage/schema/live-stage-defaults.js')+part(director,'const styles={','function shotTemplate(')+part(director,'const baseline=','let opts=')+
    'let opts={...baseline,pace:1,style:"concert"},rigs=Array.from({length:6},(_,i)=>baseRig(i));'+part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+
    part(desk,'const liveFieldKeys=','const widgets=')+editor.slice(editor.indexOf('const storePrefix='))+'initPacks();({config,opacity:v=>opts.opacity=v})',context);
  const prefix='livepv.switcher.demo.v1.user.';
  $('pack').click();flush();assert.equal(dialog.open,true);
  for(const [name,opacity] of [['自動',24],['Auto',73]]){
    context.api.opacity(opacity);$('packName').value=name;$('savePack').click();flush();
  }
  const names=()=>$('saved').children.map(row=>row.children[0].textContent);
  const labels=()=>[$('pack').textContent,$('savePack').textContent,$('saved').children[0].children[1].textContent];
  assert.equal(data.size,2);assert.equal(JSON.parse(data.get(prefix+'自動')).opts.opacity,24);assert.equal(JSON.parse(data.get(prefix+'Auto')).opts.opacity,73);
  assert.deepEqual(names(),['自動','Auto']);
  for(const lang of ['ja','ko','zh-CN','zh-TW','en']){
    window.StageLocale.set(lang);flush();assert.deepEqual(names(),['自動','Auto']);
    for(const [i,value] of [24,73].entries()){
      $('saved').children[i].children[0].click();assert.equal(context.api.config().opts.opacity,value);assert.equal(dialog.open,false);
      $('pack').click();flush();assert.deepEqual(names(),['自動','Auto']);
    }
    assert.deepEqual(labels(),['風格庫','另存風格','移除'].map(window.StageLocale.t));
  }
  assert.deepEqual(applied,[24,73,24,73,24,73,24,73,24,73]);assert.equal(attempts.length,2);
  // Existing opening and actual styles entry points remain the production path.
  assert.match(read('live-stage/index.html'),/<dialog id="packs">[\s\S]*id="savePack"[\s\S]*id="saved"/);
  assert.match(editor,/function initEditor\(\)[\s\S]*initPacks\(\)\s*\n}/);
  assert.match(desk,/initFields\(\);initPanel\(\);initEditor\(\);initScore\(\);initPlayer\(\)/);
});

test('Custom Stage palette names remain literal in both global selectors, the library, and lighting panel',()=>{
 const {Element,Option,body,document,window,flush,listen}=stageLocaleDataFixture();
 document.createElement=tag=>new Element(tag);document.createElementNS=(_ns,tag)=>new Element(tag);
 const add=(id,tag='div',parent=body)=>{const n=new Element(tag);n.id=id;parent.append(n);return n};
 const $=id=>document.getElementById(id)||add(id);
 const settings=add('settings');settings.className='basicOnly';add('basics','div',settings);add('advanced','div',settings);
 const scoring=add('scoring','dialog'),cueSheet=add('cueSheet','div',scoring);add('live-showPalette','select',cueSheet);
 for(const id of ['typeStyle','wall','fx','light','atmosphere','roam','frequency','keyBlend'])add('live-'+id,'select',cueSheet);
 add('basic','button');add('pro','button');add('showDesk','button').className='proOnly';const rack=add('showRack','section');rack.className='proOnly';rack.hidden=true;add('pg','canvas');add('score','button');
 const storageKey='livepv.switcher.palettes.1',data=new Map(),attempts=[];let serial=0;
 const localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);attempts.push(k)}};
 const LiveStageDefaults=require('../live-stage/schema/live-stage-defaults.js'),factory=LiveStageDefaults.lighting.palettes;
 const opts={showPalette:'auto',place:'tidal',style:'concert',pace:1,rate:.64,fx:1,frame:'auto',typeStyle:'auto',wall:'auto',light:'auto',roam:'auto',keyBlend:'auto',autoCut:'style',frequency:'normal',atmosphere:'auto',surface:'venue',bounce:0,led:false,lyrics:true,opacity:33,seconds:.8};
 const track={world:{scene:'tidal'},audio:{bpm:120},meta:{duration:20},stageName:'Test',options:{},musicOnly:false};
 const liveNode=$('live-showPalette');window.ready=true;
 class Evt{constructor(type){this.type=type}}
 const plan=[{start:0,end:10,index:0,section:'verse',cueEdit:null}];
 const ctx=vm.createContext({window,document,$,Option,opts,track,LiveStageDefaults,localStorage,
   crypto:{getRandomValues:a=>a.fill(++serial)},session:{play:null},singerLighting:{cue:{showPalette:'iceMono'}},
   stageBurstSeconds:()=>1,quickTweaks:{lessFx:false},downstagePorts:{},ArenaLD:{looks:[],accents:[],gobos:[],fans:[],banks:{},supports:()=>true},
   typeChoices:[['auto','Auto'],['stage','Stage']],wallChoices:[['auto','Auto'],['off','關閉']],lightChoices:[['auto','Auto'],['warm','Warm']],blendChoices:[['auto','Auto']],
   LiveLighting:{supports:(_scene,key,v)=>key!=='palette'||!!factory[v]||!!window.StagePalettes.custom(v),setOptions:noop},
   audio:{currentTime:0,paused:true},nowSec:()=>0,atShot:()=>0,plan,frameLook:{type:'stage'},activeStylePersonality:()=>({}),
   scenery:null,LiveVJ:{current:()=> 'off'},places:{tidal:'Tidal'},styles:{concert:{title:'Concert'}},view:'pro',params:new URLSearchParams(),
   performance:{now:()=>0},requestAnimationFrame:noop,cancelAnimationFrame:noop,Event:Evt,addEventListener:listen,confirm:()=>true,
   setTimeout:noop,clearTimeout:noop,invalidate:noop,paintCues:noop,editedStarts:false,liveLook:null,initDone:false,
   bus:{mode:'auto'},setMacro:noop,schedule:()=>plan,resolveShowWall:noop,makeShow:noop,
   setupLinePanel:noop,syncWallControls:noop,macros:[],channels:[0],camLabel:()=> 'CAM 1',listCues:noop,chooseCue:noop,selectedShot:0,playPause:noop,commitCue:noop,
   transitions:{mix:'MIX'},switchTimes:[1],layers:{index:0,fx:[{src:0,alpha:100}]},DEFAULT_DIRECTOR_RULES:LiveStageDefaults.rules,switchSheet:()=>{cueSheet.hidden=false},clamp:(x,l=0,h=1)=>Math.max(l,Math.min(h,x))});
 const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
 const desk=read('live-stage/desk.js'),score=read('live-stage/score.js'),lines=read('live-stage/lines.js');
 vm.runInContext(part(desk,'function el(','const liveFieldKeys='),ctx);ctx.StageLocale=window.StageLocale;
 vm.runInContext(read('live-stage/palettes.js'),ctx);ctx.StagePalettes=window.StagePalettes;
 vm.runInContext(read('live-stage/pro-show.js'),ctx);ctx.ProShow=window.ProShow;
 vm.runInContext(part(read('live-stage/director.js'),'const cameraStingers=','const transitions=')+
   part(desk,'const liveFieldKeys=','function camLabel(')+part(lines,'function switchSheet(','function populateLines(')+part(score,'function initScore()','function scoreMonitor(')+'initFields();initScore();syncControls()',ctx);
 vm.runInContext(read('live-stage/show-console.js')+'\nwindow.ShowConsole.init()',ctx);vm.runInContext("on('basic',()=>changeView('basic'));on('pro',()=>changeView('pro'));",ctx);flush();
 $('basic').click();assert.equal(body.dataset.mode,'basic');
 const P=window.StagePalettes,show=window.ProShow;
 const saved=new Map(),colors=new Map([['自動','#123456'],['Auto','#654321']]);
 for(const [name,hex] of colors){
   $('pref-showPalette-edit').click();assert.equal($('toneEditor').open,true);
   $('toneName').value=name;const c=$('tone-left');c.value=hex;c.oninput();$('toneCreate').click();flush();
   assert.equal($('toneEditor').open,false);const id=JSON.parse(data.get(storageKey))[0];assert.equal(P.custom(id).label,name);assert.equal(opts.showPalette,id);saved.set(name,id)
 }
 const ids=[...saved.values()],name=id=>P.custom(id).label;
 const left=id=>'#'+P.custom(id).left.map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('');
 const selectRows=sel=>ids.map(id=>{const option=sel.options.find(o=>o.value===id);assert.ok(option);return option.textContent});
 function libraryRows(){const list=$('toneList');return ids.map(id=>list.children.find(b=>b.dataset.tone===id))}
 function panelRows(){return ids.map(id=>rack.querySelectorAll('[data-show-key]').find(b=>b.dataset.showKey==='palette'&&b.dataset.value===id))}
 function capture(){
   $('basic').click();assert.equal(body.dataset.mode,'basic');const basic=selectRows($('pref-showPalette'));
   $('pref-showPalette-edit').click();flush();assert.equal($('toneEditor').open,true);
   const rows=libraryRows();assert.ok(rows.every(Boolean));const library=rows.map(b=>b.querySelector('.toneTitle').textContent),libraryTitles=rows.map(b=>b.title);
   const stock=$('toneList').children.find(b=>b.dataset.tone==='iceMono');assert.equal(stock.querySelector('.toneTitle').textContent,window.StageLocale.t(factory.iceMono.label));
   $('toneCancel').click();$('pro').click();assert.equal(body.dataset.mode,'pro');$('score').click();assert.equal(scoring.open,true);assert.equal(cueSheet.hidden,false);const pro=selectRows(liveNode);scoring.close();
   $('showDesk').click();flush();assert.equal(rack.hidden,false);
   const pads=panelRows();assert.ok(pads.every(Boolean));const panel=pads.map(b=>b.querySelector('.toneTitle').textContent),panelTitles=pads.map(b=>b.title);
   const stockPad=rack.querySelectorAll('[data-show-key]').find(b=>b.dataset.showKey==='palette'&&b.dataset.value==='iceMono');assert.equal(stockPad.querySelector('.toneTitle').textContent,window.StageLocale.t(factory.iceMono.label));
   $('ldExit').click();return [basic,pro,library,libraryTitles,panel,panelTitles]
 }
 assert.deepEqual(capture(),Array.from({length:6},()=>['自動','Auto']));
 for(const lang of ['zh-TW','ja','ko','zh-CN','en']){
   window.StageLocale.set(lang);flush();assert.deepEqual(capture(),Array.from({length:6},()=>['自動','Auto']));
   for(const id of ids){
     $('basic').click();assert.equal(body.dataset.mode,'basic');const basic=$('pref-showPalette');basic.value=id;basic.onchange();flush();assert.equal(opts.showPalette,id);assert.equal(left(opts.showPalette),colors.get(name(id)));
     $('pro').click();assert.equal(body.dataset.mode,'pro');$('score').click();assert.equal(scoring.open,true);assert.equal(cueSheet.hidden,false);
     liveNode.value=id;liveNode.onchange();flush();assert.equal(opts.showPalette,id);assert.equal(left(opts.showPalette),colors.get(name(id)));scoring.close();
     $('basic').click();$('pref-showPalette-edit').click();flush();const b=libraryRows().find(b=>b.dataset.tone===id);b.click();flush();assert.equal($('toneName').value,name(id));assert.equal($('tone-left').value.toLowerCase(),colors.get(name(id)));$('toneCancel').click();
     $('pro').click();$('showDesk').click();flush();const pad=panelRows().find(b=>b.dataset.value===id);pad.click();flush();assert.equal(show.snapshot().palette,id);assert.equal(left(show.snapshot().palette),colors.get(name(id)));show.drop('palette');$('ldExit').click();
   }
   assert.equal($('pref-showPalette').options[0].textContent,window.StageLocale.t('依歌曲'));
   assert.equal($('pref-showPalette').options.find(x=>x.value==='iceMono').textContent,window.StageLocale.t(factory.iceMono.label));
 }
 // A style may carry an exact palette snapshot independent of its library.
 const snapshot='uabcdefabcdef_ff000000ff000000ff_'+encodeURIComponent('自動');
 assert.equal(P.custom(snapshot).label,'自動');
 ctx.pref('showPalette',snapshot);
 for(const lang of ['en','zh-CN','ko','ja','zh-TW']){
   window.StageLocale.set(lang);flush();
   for(const select of [$('pref-showPalette'),liveNode]){
     const option=select.options.find(o=>o.value===snapshot);
     assert.equal(option.textContent,'自動 · 快照');
   }
   $('basic').click();$('pref-showPalette-edit').click();flush();
   assert.equal($('toneName').value,'自動');
   const row=$('toneList').children.find(b=>b.dataset.tone===snapshot);
   assert.equal(row.querySelector('.toneTitle').textContent,'自動');assert.equal(row.title,'自動');
   assert.ok($('toneList').children.some(b=>b.textContent===window.StageLocale.t('目前快照')));
   $('toneCancel').click();
 }
 assert.deepEqual(attempts,[storageKey,storageKey]);assert.deepEqual(JSON.parse(data.get(storageKey)),[ids[1],ids[0]]);
 const html=read('live-stage/index.html');assert.match(html,/<aside id="settings" class="basicOnly">/);assert.match(read('live-stage/desk.css'),/body\[data-mode=basic\] \.proOnly,body\[data-mode=pro\] \.basicOnly,\[hidden\]/);assert.match(html,/<section id="showRack"[^>]*hidden/);assert.match(html,/<dialog id="scoring">[\s\S]*id="cueSheet"[\s\S]*id="live-showPalette"/);
 assert.match(desk,/initFields\(\);initPanel\(\);initEditor\(\);initScore\(\)/);assert.match(desk,/window.ShowConsole\?\.init\(\)/);
});

function stageCameraMotionFixture(){
  const pending=[];let callback=null,observing=false,attributeFilter=[],body;
  const emit=(target,type,other={})=>{if(observing&&target.isConnected&&(type!=='attributes'||attributeFilter.includes(other.attributeName)))pending.push({type,target,...other})};
  class TextNode{
    constructor(s){this.nodeType=3;this._data=String(s);this.parentElement=null;this.writes=0}
    get data(){return this._data}set data(s){this._data=String(s);this.writes++;emit(this,'characterData')}
    get isConnected(){return !!this.parentElement?.isConnected}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get textContent(){return this.data}
  }
  class Element{
    constructor(tag,text){
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.clientWidth=360;this.clientHeight=240;this.dataset={};this.style={setProperty:noop};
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
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){this.append(n)}
    before(...nodes){const p=this.parentElement;if(!p)return;let i=p.childNodes.indexOf(this);for(const n of nodes){n.remove?.();n.parentElement=p;p.childNodes.splice(i++,0,n)}emit(p,'childList',{addedNodes:nodes})}
    remove(){const p=this.parentElement;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
    addEventListener(){} setPointerCapture(){}
    getBoundingClientRect(){return {left:0,right:200,bottom:200,top:20,width:200,height:50}}
    showPopover(){this.popOpen=true} hidePopover(){this.popOpen=false}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
    after(...nodes){const p=this.parentElement;if(!p)return;const i=p.childNodes.indexOf(this)+1;p.childNodes.splice(i,0,...nodes);nodes.forEach(n=>n.parentElement=p);emit(p,'childList',{addedNodes:nodes})}
    prepend(...nodes){for(const n of nodes)n.remove?.();this.childNodes.unshift(...nodes);nodes.forEach(n=>n.parentElement=this);emit(this,'childList',{addedNodes:nodes})}
    removeAttribute(k){this.attrs.delete(k);emit(this,'attributes',{attributeName:k})}
    getContext(){return new Proxy({canvas:{width:+this.getAttribute('width')||360,height:+this.getAttribute('height')||240}},{get:(o,k)=>k in o?o[k]:noop})}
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
  const document={body,createElement:tag=>new Element(tag),documentElement:new Element('html'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Local camera editor makes the preview-to-record handoff explicit without changing camera recording',()=>{
 const {Option,body,document,window,flush,listen}=stageCameraMotionFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),editor=read('live-stage/editor.js'),control=read('live-stage/control.js'),director=read('live-stage/director.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<dialog id="importer"');
 const $=id=>document.getElementById(id);
 const rig={name:'Test CAM',choice:'testMotion',seconds:4,curve:'linear',after:'hold',keys:[
  {at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1.2,1,12,1,3,0,0]}],edited:false};
 const rigs=Array.from({length:6},()=>JSON.parse(JSON.stringify(rig))),names=['Test CAM'];
 const opts={roam:'auto'},bus={pv:0};let now=0;
 const audio={currentTime:0,paused:true},bounds=[[.14,8],[.22,2.18],[-56,56],[-15,40],[1.98,14],[-.64,.64],[-10,10],[-14,14],[-1,12],[-14,10]];
 const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),copy=x=>JSON.parse(JSON.stringify(x));
 const ctx={cancelPendingReplay:noop,window,StageLocale:window.StageLocale,document,Option,$,view:'basic',initDone:false,opts,bus,rigs,names,channels:[0,1,2,3,4,5],
   MAX_CAMS:12,presets:Array(12).fill('testMotion'),shotTemplate:()=>copy(rig),audio,session:{},params:new URLSearchParams(),
   portraitFamilies:{example:'測試群組'},families:{},routeGroups:{example:['testMotion']},motionNames:{testMotion:'測試運鏡'},tracks:{testMotion:[]},
   clamp,copy,bounds,limitAxis:(x,i)=>clamp(x,...bounds[i]),mix:(a,b,k)=>a+(b-a)*k,PI:Math.PI,tau:2*Math.PI,sin:Math.sin,cos:Math.cos,rad:Math.PI/180,
   nowSec:()=>now,camera:()=>({}),poseFor:r=>({yaw:r.keys[0].v[2],d:r.keys[0].v[4],h:r.keys[0].v[0]}),viewer:{},feedCamera:noop,
   invalidate:noop,addEventListener:listen,queueMicrotask:fn=>fn(),localStorage:{getItem:()=>null},confirm:()=>true};
 const code=part(desk,'function el(','let msgTimer;')+part(desk,'function changeView(','function camLabel(')+
   part(director,'function interp(','// The two endpoints')+part(director,'function baseMotion(','function phase(')+
   read('live-stage/curves.js')+read('live-stage/bank.js')+control+editor+
   '\ninitEditor();initControl();changeView("pro");({tickEditor,refreshEditor,state:()=>({at,playAt,recordAt,keys:draft?.keys.map(k=>k.at),changed}),getDraft:()=>copy(draft)})';
 const api=vm.runInNewContext(code,ctx);window.StageLocale.set('zh-TW');flush();
 $('edit').click();api.tickEditor(now);flush();
 assert.equal($('editor').open,true);assert.equal(body.dataset.mode,'pro');
 assert.equal($('record').textContent,'錄製運鏡');
 const drag=(x,y)=>{
   $('viewer').onpointerdown({pointerId:1,clientX:40,clientY:40,target:$('viewer')});
   $('viewer').onpointermove({pointerId:1,clientX:x,clientY:y,target:$('viewer')});$('viewer').onlostpointercapture()
 };
 $('testCam').click();now=1.4;api.tickEditor(now);flush();
 const preview=api.state(),label=$('record').textContent;
 assert.equal(preview.playAt,0);assert.equal(preview.recordAt,null);assert.equal(preview.at,350);
 assert.equal($('testCam').textContent,'暫停');assert.equal($('record').disabled??false,false);
 const labels=[];
 for(const lang of ['en','ja','ko','zh-CN','zh-TW']){
   window.StageLocale.set(lang);flush();api.refreshEditor();flush();labels.push($('record').textContent);
   const text=$('record').firstChild,writes=text.writes;api.refreshEditor();api.refreshEditor();flush();
   assert.ok($('record').firstChild===text&&text.writes===writes,'unchanged label does not mutate the DOM');
   assert.equal(api.state().at,350);assert.equal(api.state().recordAt,null);
 }
 $('record').click();api.tickEditor(now);flush();
 const stopped=api.state();assert.equal(stopped.playAt,null);assert.equal(stopped.recordAt,null);
 assert.equal(stopped.changed,false);assert.deepEqual(Array.from(stopped.keys),[0,1000]);
 assert.equal($('record').textContent,'錄製運鏡');assert.equal($('record').getAttribute('aria-pressed'),'false');
 drag(65,45);now=1.8;api.tickEditor(now);drag(80,48);now=2.2;api.tickEditor(now);flush();
 const edited=api.state();assert.deepEqual(Array.from(edited.keys),[0,350,1000]);assert.equal(edited.at,350);assert.equal(edited.recordAt,null);
 console.log('Local motion editor mode proof',JSON.stringify({label,firstRecordButton:'only stopped preview',keyTimesAfterTwoDrags:edited.keys}));
 // Idle Record remains the existing separate second click. Actual local synthetic clock now advances keys.
 $('record').click();api.tickEditor(now);flush();assert.equal(api.state().recordAt,now);assert.equal($('record').textContent,'停止錄製');
 now=2.6;api.tickEditor(now);drag(70,48);now=3;api.tickEditor(now);drag(85,49);
 assert.deepEqual(Array.from(api.state().keys),[0,100,200]);
 $('record').click();api.tickEditor(now);flush();assert.equal(api.state().recordAt,null);assert.deepEqual(Array.from(api.state().keys),[0,100,200,1000]);
 assert.equal($('record').textContent,'錄製運鏡');
 // A naturally completed preview and a deliberate preview stop both restore idle Record.
 $('testCam').click();now=7.1;api.tickEditor(now);flush();assert.equal(api.state().playAt,null);assert.equal($('record').textContent,'錄製運鏡');
 $('testCam').click();api.tickEditor(now+.05);$('testCam').click();api.tickEditor(now+.1);flush();assert.equal(api.state().playAt,null);assert.equal($('record').textContent,'錄製運鏡');
 assert.equal(audio.currentTime,0,'standalone local camera editor does not change playback');
 assert.equal(label,'停止試播（再按錄製）');
 assert.deepEqual(labels,['Stop preview (then Record)','試し再生停止（次に記録）','미리 보기 정지(다시 눌러 기록)','停止试播（再按录制）','停止試播（再按錄製）']);
 assert.match(desk,/initPanel\(\);initEditor\(\);initScore\(\)/);
 assert.match(read('live-stage/desk.css'),/body\[data-mode=basic\] \.proOnly/);
});

function stageLightingPickerFixture(){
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
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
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
  const document={body,createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag),documentElement:new Element('html'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Lighting picker disables unsupported individual choices without changing saved or manually held settings',()=>{
 const {Element,Option,body,document,window,flush,listen}=stageLightingPickerFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),director=read('live-stage/director.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<dialog id="editor"');
 const $=id=>document.getElementById(id),opts={place:'tidal'},track={world:{scene:'tidal'},musicOnly:false,stageName:'Fixture'};
 const LiveStageDefaults=require('../live-stage/schema/live-stage-defaults.js');
 const quickTweaks={lessFx:false},plan=[{start:0,end:4,cueEdit:null}],audio={currentTime:0,paused:true};
 let invalidated=0;
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'basic',initDone:false,opts,track,quickTweaks,plan,audio,
  LiveStageDefaults,session:{play:null},singerLighting:{cue:{showPalette:'iceMono'}},stageBurstSeconds:()=>1,
  downstagePorts:{},ArenaLD:{looks:[],accents:[],gobos:[],fans:[],banks:{},supports:()=>true},
  typeChoices:[['auto','自動'],['stage','舞台']],wallChoices:[['auto','自動'],['off','關閉']],lightChoices:[['auto','依舞台'],['warm','暖光']],
  LiveLighting:{supports:()=>true},nowSec:()=>0,atShot:()=>0,frameLook:{type:'stage'},scenery:null,LiveVJ:{current:()=> 'off'},
  places:{tidal:'Fixture',studio:'白棚'},params:new URLSearchParams(),session:{play:null},addEventListener:listen,
  setTimeout:noop,clearTimeout:noop,invalidate:()=>invalidated++,prepareShow:noop,makeShow:noop,follow:noop,syncControls:noop,bus:{mode:'auto'},fmt:String,
  pref:noop,clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x))};
 const apiCode=part(director,' setQuickTweak(key,active){',' getQuickTweak:');
 vm.runInNewContext(part(desk,'function el(','const liveFieldKeys=')+part(desk,'function changeView(','function camLabel(')+
   '\nwindow.LiveStageAPI={'+apiCode+'};\n'+read('live-stage/pro-show.js')+read('live-stage/show-console.js')+
   '\nwindow.ShowConsole.init();changeView("pro");',ctx);
 const P=window.ProShow,SC=window.ShowConsole;
 window.StageLocale.set('zh-TW');flush();
 function openLaser(){
   if($('showRack').hidden)$('showDesk').click();
   $('ldTabs').children.find(b=>b.dataset.tab==='laser').click();SC.refresh(0);flush();
   assert.equal($('showRack').hidden,false);assert.equal(body.dataset.mode,'pro');return $('show-fog')
 }
 const effect=key=>$('show-'+key),option=(select,value)=>select.options.find(o=>o.value===value);
 function select(node,value){
   const o=option(node,value);assert.ok(o);assert.equal(node.disabled,false);
   if(o.disabled)return false;
   node.value=value;node.onchange();SC.refresh(0);flush();return true
 }
 // Normal supported explicit On, then value held while changing the local Less FX setting.
 let fog=openLaser();assert.equal(option(fog,'on').disabled??false,false);
 assert.ok(select(fog,'on'));assert.equal(P.snapshot().fog,'on');assert.equal(P.read(plan[0],0).fog,'on');
 window.LiveStageAPI.setQuickTweak('lessFx',true);SC.refresh(0);flush();fog=effect('fog');
 assert.equal(P.supported('fog','on'),false);assert.equal(P.supported('fog','off'),true);
 assert.equal(P.snapshot().fog,'on','preserve user intent in held setting');
 assert.equal(P.read(plan[0],0).fog,undefined,'unsupported held setting is not effective');
 assert.equal(fog.value,'');
 // Returning to normal restores the original held choice without a new command.
 window.LiveStageAPI.setQuickTweak('lessFx',false);SC.refresh(0);flush();fog=effect('fog');
 assert.equal(fog.value,'on');assert.equal(P.read(plan[0],0).fog,'on');assert.ok(select(fog,''));
 window.LiveStageAPI.setQuickTweak('lessFx',true);SC.refresh(0);flush();
 const rows=[];
 for(const key of ['fog','dust']){
   let picker=effect(key);assert.equal(picker.disabled,false);
   assert.equal(P.supported(key,'on'),false);assert.equal(P.supported(key,'off'),true);
   const startVersion=P.version,attempt=select(picker,'on');
   // Actual existing rejection must not change raw or effective data.
   assert.equal(P.version,startVersion);assert.equal(P.snapshot()[key],undefined);assert.equal(P.read(plan[0],0)[key],undefined);
   rows.push({key,attempt,selected:picker.value,disabled:option(picker,'on').disabled??false});
   assert.ok(select(picker,'off'));assert.equal(P.snapshot()[key],'off');assert.equal(picker.value,'off');
   assert.ok(select(picker,''));assert.equal(P.snapshot()[key],undefined);assert.equal(picker.value,'');
 }
 console.log('Lighting picker unsupported choice proof',JSON.stringify(rows));
 assert.deepEqual(rows,['fog','dust'].map(key=>({key,attempt:false,selected:'',disabled:true})));
 // Existing authored settings remain visible as desired but unavailable, never force or mislabel them as effective.
 const saved={show:{fog:'on',dust:'on'}};plan[0].cueEdit=saved;SC.refresh(0);flush();
 const original=JSON.stringify(saved),reason='已啟用「少一點特效」';
 for(const lang of ['en','ja','ko','zh-CN','zh-TW']){
   window.StageLocale.set(lang);flush();
   for(const key of ['fog','dust']){
     const picker=effect(key),on=option(picker,'on');
     assert.equal(picker.value,'on','retain stored desired selection');
     assert.equal(on.disabled,true);
     assert.equal(on.textContent,window.StageLocale.t('開啟')+' · '+window.StageLocale.t(reason));
     assert.equal(on.title,window.StageLocale.t(reason));
     assert.equal(option(picker,'off').disabled??false,false);assert.equal(option(picker,'').disabled??false,false);
     assert.equal(P.read(plan[0],0)[key],undefined);assert.equal(P.snapshot()[key],undefined);
   }
   assert.equal(JSON.stringify(saved),original);
 }
 // The light selector uses the same picker but keeps its supported options in this venue.
 const light=effect('light');assert.equal(light.disabled,false);assert.ok(light.options.every(o=>!o.disabled));
 assert.ok(select(light,'warm'));assert.equal(P.snapshot().light,'warm');assert.ok(select(light,''));
 window.LiveStageAPI.setQuickTweak('lessFx',false);SC.refresh(0);flush();
 for(const key of ['fog','dust']){
   const picker=effect(key),on=option(picker,'on');
   assert.equal(picker.value,'on');assert.equal(on.disabled??false,false);assert.equal(on.textContent,'開啟');assert.equal(on.title,'');
   assert.equal(P.read(plan[0],0)[key],'on');
 }
 assert.equal(JSON.stringify(saved),original);
 plan[0].cueEdit=null;SC.refresh(0);flush();
 for(const key of ['fog','dust']){const picker=effect(key);assert.ok(select(picker,'off'));assert.equal(P.read(plan[0],0)[key],'off');assert.ok(select(picker,'on'));assert.equal(P.read(plan[0],0)[key],'on');assert.ok(select(picker,''));}
 // Studio's existing fully disabled light picker remains fully disabled; no new source action.
 track.world.scene='studio';opts.place='studio';SC.refresh(0);flush();
 let studio=effect('light');assert.equal(studio.disabled,true);
 assert.equal(option(studio,'warm').disabled,true);assert.match(option(studio,'warm').textContent,/此舞台未配置對應設備/);
 assert.equal(option(studio,'warm').title,'此舞台未配置對應設備');
 // Studio lacks these controls independently of the Less FX preference.
 window.LiveStageAPI.setQuickTweak('lessFx',true);SC.refresh(0);flush();studio=effect('light');
 assert.equal(studio.disabled,true);assert.equal(option(studio,'warm').disabled,true);
 assert.match(option(studio,'warm').textContent,/此舞台未配置對應設備/);
 assert.equal(option(studio,'warm').title,'此舞台未配置對應設備');
 track.world.scene='tidal';opts.place='tidal';SC.refresh(0);flush();
 assert.equal(effect('light').disabled,false);assert.equal(option(effect('light'),'warm').disabled??false,false);
 assert.match(read('live-stage/handbook.js'),/少一點特效.*停用/);
});

function stageTimelineLiteralFixture(){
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
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.dataset={};this.events=new Map();this.offsetWidth=318;this.offsetHeight=400;this.clientWidth=600;this.clientHeight=180;this.offsetTop=0;this.scrollLeft=0;this.scrollWidth=600;this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),remove:(...v)=>{this.className=this.className.split(' ').filter(x=>!v.includes(x)).join(' ')},toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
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
    getContext(){return new Proxy({canvas:this},{get:(o,k)=>k in o?o[k]:noop})}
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
    get lastChild(){return this.childNodes.at(-1)||null}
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
  const window={dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)},addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen,listenerCount:name=>(events.get(name)||[]).length};

}

test('Timeline editor retains literal neutral text and labels when the interface language changes',()=>{
 const {body,document,window,Option,flush,listen,listenerCount}=stageTimelineLiteralFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),timeline=read('live-stage/timeline.js'),css=read('live-stage/timeline.css');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<script src="stage-locale.js"');
 const $=id=>document.getElementById(id);
 // Neutral interface labels are intentionally used as arbitrary editable
 // display text. These are not sampled/recreated lyrics or song timings.
 const track={meta:{title:'自動',duration:3},audio:{bpm:120,beats:[]},world:{scene:'tidal'},musicOnly:false,lines:[{text:'自動'},{text:'Auto'},{text:''}]};
 const authored=[{cut:{line:0,start:0,end:1}},{cut:{line:1,start:1,end:2}},{cut:{line:2,start:2,end:3}}],plan=[{start:0,end:3,id:0,length:0,section:'intro',rig:{choice:'custom',name:'Fixture'},key:false}];
 const sourceShots={parts:[{start:0,end:3,label:'intro'}]},opts={opacity:33};
 let invalidated=0,blits=0,queued=0;
 const audio={currentTime:0,paused:true,ended:false,pause(){throw Error('No actual audio operation')}};
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'basic',initDone:false,
  track,authored,plan,sourceShots,opts,audio,session:{play:null},bus:{mode:'auto'},showSeed:0,cues:[[0]],cuesByTime:new Map(),
  params:new URLSearchParams(),typeChoices:[['auto','自動'],['side','留白排版']],wallChoices:[['auto','跟隨演出'],['off','關閉']],lightChoices:[['auto','跟隨段落'],['venue','原舞台']],
  transitions:{mix:'MIX'},ArenaLD:{banks:{}},LiveLighting:{setOptions:noop,score:()=>({})},LiveVJ:{current:()=> 'off'},sectionName:{intro:'前奏'},
  sceneIntent:()=>({type:'side',light:'venue'}),resolvedAtmosphere:()=> 'off',channels:[0],camLabel:()=> 'CAM 1',
  motionNames:{custom:'自訂'},lineOverrides:new Map(),lineToken:cut=>String(cut.line),editedStarts:false,liveLook:null,atShot:()=>0,
  clamp:(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),setTimeout:noop,clearTimeout:noop,invalidate:()=>invalidated++,
  ResizeObserver:class{observe(){}},requestAnimationFrame:()=>++queued,devicePixelRatio:1,addEventListener:listen,
  pg:{canvas:{}},blit:()=>blits++};
 vm.runInNewContext(part(desk,'function el(','const liveFieldKeys=')+part(desk,'function changeView(','function camLabel(')+timeline+
  '\ninitTimeline();changeView("pro");',ctx);
 window.StageLocale.set('zh-TW');flush();
 assert.equal(body.dataset.mode,'pro');assert.ok($('timeline').classList.contains('proOnly'));$('timeline').click();flush();
 const panel=$('timelineDesk'),row=$('tlSheet').children.find(n=>n.dataset.track==='line'),header=$('tlSong');
 assert.ok(panel.open&&row&&!row.hidden);assert.equal(listenerCount('stage-language-change'),1);assert.equal(panel.dataset.tab,'tlTracks');assert.equal(row.children.length,3);
 assert.match(css,/#tlSheet \[data-track=line\] \.tlClip/);
 const dataBefore=JSON.stringify({lines:track.lines,title:track.meta.title,authored});
 const readLabels=()=>({header:header.textContent,labels:row.children.map(c=>c.firstChild.textContent),titles:row.children.map(c=>c.title)});
 const initial=readLabels();assert.equal(initial.header,'自動');assert.deepEqual(initial.labels,['自動','Auto','']);
 window.StageLocale.set('en');flush();const english=readLabels();
 console.log('timeline literal ordinary UI',JSON.stringify({initial,english}));
 assert.equal(JSON.stringify({lines:track.lines,title:track.meta.title,authored}),dataBefore);
 assert.equal(audio.currentTime,0);assert.equal(audio.paused,true);
 assert.equal(english.header,initial.header,'literal display header is user data, not a locale phrase');

 assert.deepEqual(english.labels,initial.labels,'distinct neutral line text must stay distinct');
 const suffix='　·　',languages=[
  ['en','Double-click to edit this line','Timeline'],
  ['ja','ダブルクリックしてこの行を編集','タイムライン'],
  ['ko','더블클릭하여 이 줄을 편집','타임라인'],
  ['zh-CN','双击编辑这句歌词','时间轴'],
  ['zh-TW','雙擊編輯這句歌詞','時間軸']
 ];
 const initialNodes=row.children.slice(),headerNode=header.firstChild;
 const camRow=$('tlSheet').children.find(n=>n.dataset.track==='cam'),selected=camRow.children[0];
 assert.ok(selected.classList.contains('tlSelected'));
 const handler=$('tlSheet').ondblclick,counts=[invalidated,blits,queued];
 for(const [locale,instruction,tab] of languages){
   window.StageLocale.set(locale);flush();const current=readLabels();
   assert.equal(current.header,'自動');assert.deepEqual(current.labels,['自動','Auto','']);
   assert.deepEqual(current.titles,['自動'+suffix+instruction,'Auto'+suffix+instruction,suffix+instruction]);
   assert.equal($('tlTracks').textContent,tab,'ordinary interface strings still localize');
   assert.ok(header.firstChild===headerNode);
   assert.ok(row.children.every((node,i)=>node===initialNodes[i]));
   assert.ok(camRow.children[0]===selected&&selected.classList.contains('tlSelected'));
   assert.ok($('tlSheet').ondblclick===handler,'existing edit gesture stays registered');
   assert.deepEqual([invalidated,blits,queued],counts,'locale-only text update does not render or re-plan');
   assert.equal(JSON.stringify({lines:track.lines,title:track.meta.title,authored}),dataBefore)
 }
 // Reopening performs normal existing render, with current locale and no
 // accumulation of new handlers or stale title text from a prior view.
 $('tlClose').click();flush();assert.equal(panel.open,false);
 window.StageLocale.set('en');flush();$('timeline').click();flush();assert.equal(panel.open,true);assert.equal(listenerCount('stage-language-change'),1);
 let current=readLabels();assert.deepEqual(current.labels,['自動','Auto','']);
 assert.deepEqual(current.titles,['自動'+suffix+languages[0][1],'Auto'+suffix+languages[0][1],suffix+languages[0][1]]);
 assert.equal(current.header,'自動');assert.ok(row.children[0]!==initialNodes[0]);
 assert.ok(camRow.children[0].classList.contains('tlSelected'));
 const reopenedCounts=[invalidated,blits,queued];
 window.StageLocale.set('ja');flush();assert.deepEqual([invalidated,blits,queued],reopenedCounts);
 assert.equal(readLabels().titles[0],'自動'+suffix+languages[1][1]);
 // A blank literal remains blank; no invented header or content in the
 // fallback local UI when the optional locale object is absent.
 $('tlClose').click();window.StageLocale.set('zh-TW');flush();
 const localeObject=window.StageLocale;window.StageLocale=undefined;track.meta.title='';
 $('timeline').click();flush();current=readLabels();assert.equal(current.header,'');
 assert.deepEqual(current.labels,['自動','Auto','']);assert.deepEqual(current.titles,['自動'+suffix+languages[4][1],'Auto'+suffix+languages[4][1],suffix+languages[4][1]]);
 window.StageLocale=localeObject;track.meta.title='自動';
 assert.equal(JSON.stringify({lines:track.lines,title:track.meta.title,authored}),dataBefore);
 assert.equal(audio.currentTime,0);assert.equal(audio.paused,true);

});

function stageKeySearchLocaleFixture(){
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
      this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();this.parentElement=null;this.open=false;this._value='';this.hidden=false;this.dataset={};this.events=new Map();this.offsetWidth=318;this.offsetHeight=400;this.clientWidth=600;this.clientHeight=180;this.offsetTop=0;this.scrollLeft=0;this.scrollWidth=600;this.style={setProperty:noop};
      this.classList={add:(...v)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...v])].join(' ')},contains:v=>this.className.split(' ').includes(v),remove:(...v)=>{this.className=this.className.split(' ').filter(x=>!v.includes(x)).join(' ')},toggle:(v,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));if(on??!a.has(v))a.add(v);else a.delete(v);this.className=[...a].join(' ')}};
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
    getContext(){return new Proxy({canvas:this},{get:(o,k)=>k in o?o[k]:noop})}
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
    get lastChild(){return this.childNodes.at(-1)||null}
    get nextSibling(){const nodes=this.parentElement?.childNodes||[];return nodes[nodes.indexOf(this)+1]||null}
    get children(){return this.childNodes.filter(n=>n.nodeType===1)}
    get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
    set textContent(s){this.replaceChildren(new TextNode(s))}
    append(...nodes){
      const added=[];
      for(let n of nodes){
        if(typeof n==='string')n=new TextNode(n);
        if(n.tagName==='#FRAGMENT'){const children=[...n.childNodes];this.append(...children);continue}
        n.remove?.();n.parentElement=this;this.childNodes.push(n);added.push(n)
      }
      emit(this,'childList',{addedNodes:added})
    }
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
    showModal(){this.open=true}close(){this.open=false;this.onclose?.();for(const fn of this.events.get('close')||[])fn({target:this})}click(){if(this.hidden||this.disabled)return;this.onclick?.();for(const fn of this.events.get('click')||[])fn({target:this})}
  }
  class Observer{
    constructor(fn){callback=fn}
    observe(_node,options){observing=true;attributeFilter=options.attributeFilter||[]}disconnect(){observing=false;pending.length=0}
  }
  const flush=()=>{let limit=30;while(pending.length){assert.ok(limit--,'locale observer is bounded');callback(pending.splice(0))}};
  body=new Element('body');const events=new Map();const listen=(name,fn)=>{const list=events.get(name)||[];list.push(fn);events.set(name,list)};
  const document={body,activeElement:body,createElement:tag=>new Element(tag),documentElement:new Element('html'),createDocumentFragment:()=>new Element('#fragment'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)},addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen};

}

test('Shortcut settings search matches its displayed localized action names and categories',()=>{
 const {body,document,window,Option,flush,listen}=stageKeySearchLocaleFixture();
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),guide=read('live-stage/guide.js'),keys=read('live-stage/hotkeys.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<script src="stage-locale.js"');
 const $=id=>document.getElementById(id),writes=[],executed=[];
 window.ready=true;
 window.ProShow={catalog:new Proxy({},{get:()=>[]}),titles:{},rate:{},arenaKeys:[],release:()=>executed.push('unexpected action')};
 const ctx={window,document,Option,$,StageLocale:window.StageLocale,view:'pro',initDone:false,
  ProCamera:{all:()=>[],group:()=>''},transitions:{mix:'MIX'},channels:[0],session:{play:null},
  localStorage:{getItem:k=>k==='livepv.switcher.bindings.2'?JSON.stringify({edit:'Alt+KeyE'}):null,setItem:(...args)=>writes.push(args)},
  MutationObserver:class{observe(){}},Event:class{constructor(type){this.type=type}},location:{protocol:'file:'},
  addEventListener:listen,setTimeout:noop,clearTimeout:noop,notice:()=>executed.push('unexpected notice'),
  LiveStageDefaults:require('../live-stage/schema/live-stage-defaults.js')};
 vm.runInNewContext(part(desk,'function el(','const liveFieldKeys=')+keys+read('live-stage/handbook.js')+guide+'\nwindow.StageKeys.init();',ctx);
 const open=()=>{if(!$('guide').open)$('help').click();assert.ok($('guide').open);const button=$('guideKeys');assert.ok(button&&!button.disabled);button.click();flush();assert.ok($('hotkeys').open)};
 const rows=()=> $('bindings').children.filter(n=>n.dataset.action);
 const search=value=>{const field=$('hkFind');field.value=value;field.oninput();flush();return rows().map(n=>n.dataset.action)};
 const observed=[];
 for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
   window.StageLocale.set(locale);flush();open();
   const edit=rows().find(n=>n.dataset.action==='edit');assert.ok(edit);
   const shown=edit.children[0].textContent,all=rows().length,groups=$('hkSections').children;
   const category=groups.find(b=>b.dataset.group==='機位與調度');assert.ok(category);
   const visibleGroup=category.textContent,keyButton=edit.querySelector('.hkBind');assert.ok(keyButton);
   const shownKey=keyButton.textContent;
   const space=rows().find(n=>n.dataset.action==='autoSpace');assert.ok(space);
   const shownSpace=space.querySelector('.hkBind').textContent;
   assert.equal(window.StageKeys.label('edit'),'Alt + E');
   const matched=search(shown);observed.push({locale,shown,matched:matched.includes('edit'),count:matched.length});
   assert.ok(matched.includes('edit'));
   // Same visible translated group and key labels, as well as every
   // original text, stable action ID and physical key, remain searchable.
   assert.ok(search(visibleGroup).includes('edit'));
   assert.ok(search(shownKey).includes('edit'));
   assert.ok(search(shownSpace).includes('autoSpace'));
   for(const raw of ['機位編輯','edit','Alt+KeyE','Alt + E'])assert.ok(search(raw).includes('edit'));
   assert.equal(search('qzxv_nonexistent_neutral_search').length,0);
   assert.match($('hkCount').textContent,/0/);
   assert.equal(search('').length,all);
   assert.equal(new Set(rows().map(n=>n.dataset.action)).size,all);
   category.click();flush();assert.equal($('hkFind').value,'');assert.ok(rows().some(n=>n.dataset.action==='edit'));assert.ok(rows().length<all);
   assert.equal(category.getAttribute('aria-pressed'),'true');
   const bound=groups.find(b=>b.dataset.group==='bound');bound.click();flush();
   assert.ok(rows().some(n=>n.dataset.action==='edit'));assert.ok(rows().length<all);
   assert.equal(bound.getAttribute('aria-pressed'),'true');
   assert.equal(search('').length,all,'normal search clears the group as before');
   assert.equal(window.StageKeys.label('edit'),'Alt + E');
   $('hkDone').click();flush();assert.equal($('hotkeys').open,false)
 }
 console.log('shortcut visible label search',JSON.stringify(observed));
 assert.deepEqual(writes,[]);assert.deepEqual(executed,[]);

 for(const row of observed)assert.equal(row.matched,true,'search from visible action label in '+row.locale);
 // If an interface language changes while the dialog remains open, the
 // next ordinary search uses that current dictionary, not a stale index.
 window.StageLocale.set('en');flush();open();assert.ok(search('Edit cam').includes('edit'));
 window.StageLocale.set('ja');flush();
 assert.ok(search('カメラ編集').includes('edit'));
 assert.ok(search('機位編輯').includes('edit'));
 $('hkDone').click();window.StageLocale.set('zh-TW');flush();
 // The optional locale facade is not required for existing literal search.
 const translation=window.StageLocale;window.StageLocale=undefined;
 open();assert.ok(search('機位編輯').includes('edit'));assert.ok(search('Alt+KeyE').includes('edit'));
 $('hkDone').click();window.StageLocale=translation;
 assert.deepEqual(writes,[]);assert.deepEqual(executed,[]);
 assert.equal(window.StageKeys.label('edit'),'Alt + E');

});

test('Local visual layout picker distinguishes the key-word insertion from the geometric wedge in six languages',()=>{
  function dom(){
    const ids=new Map(), handlers=new Map();
    class Text{
      constructor(data,parentElement){this.data=String(data);this.parentElement=parentElement;this.nodeType=3}
      get isConnected(){return true}
      get nextSibling(){const c=this.parentElement.childNodes;return c[c.indexOf(this)+1]||null}
      get textContent(){return this.data}
    }
    class Element{
      constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();
        this.dataset={};this.style={};this.hidden=false;this.events=new Map();this.className='';
        this.offsetLeft=0;this.offsetWidth=80;this.clientWidth=400;
        this.classList={contains:k=>this.className.split(' ').includes(k)};
      }
      get isConnected(){return true}
      get id(){return this.getAttribute('id')}
      set id(v){this.setAttribute('id',v);ids.set(v,this)}
      get firstChild(){return this.childNodes[0]||null}
      get nextSibling(){const c=this.parentElement?.childNodes||[];return c[c.indexOf(this)+1]||null}
      get children(){return this.childNodes.filter(n=>n.nodeType===1)}
      get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
      set textContent(s){this.replaceChildren(new Text(s,this))}
      get value(){if(this.tagName==='SELECT')return this.options.some(o=>o.value===this._value)?this._value:'';return this._value??this.getAttribute('value')??''}
      set value(v){this._value=String(v);if(this.tagName==='OPTION')this.setAttribute('value',v)}
      get options(){return this.children}
      get src(){return this.getAttribute('src')??''} set src(v){this.setAttribute('src',v)}
      get title(){return this.getAttribute('title')??''} set title(v){this.setAttribute('title',v)}
      get alt(){return this.getAttribute('alt')??''} set alt(v){this.setAttribute('alt',v)}
      getAttribute(k){return this.attrs.get(k)??null}
      setAttribute(k,v){this.attrs.set(k,String(v))}
      hasAttribute(k){return this.attrs.has(k)}
      removeAttribute(k){this.attrs.delete(k)}
      append(...nodes){for(let n of nodes){if(typeof n==='string')n=new Text(n,this);n.parentElement=this;this.childNodes.push(n)}}
      replaceChildren(...nodes){this.childNodes=[];this.append(...nodes)}
      after(n){const c=this.parentElement.childNodes;c.splice(c.indexOf(this)+1,0,n);n.parentElement=this.parentElement}
      add(n){this.append(n)}
      addEventListener(k,f){this.events.set(k,f)}
      click(){this.onclick?.({currentTarget:this});this.events.get('click')?.({currentTarget:this})}
      // These fixtures contain only the ordinary gallery/menu controls.
      matches(){return false}
      showModal(){this.open=true} close(){this.open=false}
      querySelectorAll(){return []}
      querySelector(s){if(s==='span')return this.children.find(n=>n.tagName==='SPAN');return get('fixture-'+s)}
    }
    const body=new Element('body');
    const get=id=>{if(!ids.has(id)){const e=new Element('div');e.id=id;body.append(e)}return ids.get(id)};
    const document={body,documentElement:{},hidden:false,getElementById:get,createElement:tag=>new Element(tag),
      querySelector:()=>null,addEventListener(){}};
    const Event=class{constructor(type,init={}){this.type=type;this.detail=init.detail}};
    const w={addEventListener:(k,f)=>handlers.set(k,f),dispatchEvent:e=>handlers.get(e.type)?.(e)};
    const MutationObserver=class{observe(){}disconnect(){}};
    const Option=function(name,id){const n=new Element('option');n.textContent=name;n.value=id;return n};
    return {get,document,w,MutationObserver,Event,Option};
  }

  const f=dom(),$=f.get,window=f.w;
  // Selectors, metadata and local in-memory preferences only; no lyric
  // rendering, playback, device, network or actual audio file.
  const texts=['NEUTRAL DEMO','ABCDEFGHIJKLMNOPQ','ABCDEFGHIJKLMNOPQRS'];
  const track={meta:{duration:12},lines:texts.map((text,i)=>({text,time:i*4000})),beat:.5,
    expression:{letters:texts.map(()=>({timing:'fastBoth'}))}};
  const opts={fx:1,lyrics:true},data=new Map(),audio={currentTime:0,paused:true,pause(){this.paused=true}};
  const J={LAYOUTS:{},TREAT:{none:{name:'none'}},ENTER:{},HOLD:{},EXIT:{},DECOR:{}};
  const registries={layout:J.LAYOUTS,treat:J.TREAT,enter:J.ENTER,hold:J.HOLD,exit:J.EXIT,decor:J.DECOR};
  J.registry=k=>registries[k];J.register=(k,id,definition)=>registries[k][id]=definition;
  const noPlay=()=>{throw Error('No real playback in this fixture')};
  const ctx=vm.createContext({window,document:f.document,location:{search:''},URLSearchParams,
    MutationObserver:f.MutationObserver,CustomEvent:f.Event,Option:f.Option,$,J,track,opts,audio,
    params:new URLSearchParams(),cueKey:'neutral-layout-settings',quickTweaks:{lessFx:false},
    spatialChoices:[],typeChoices:[],wallChoices:[],lightChoices:[],liveFieldKeys:[],fields:[['atmosphere','',[]]],
    transitions:{},macros:[],channels:[0,1],camLabel:i=>'CAM '+(i+1),selectedShot:0,
    clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix:(a,b,k)=>a+(b-a)*k,fmt:String,
    fontsOf:()=>['Fixture font'],fnt:()=> 'Fixture font',
    LAY:(id,definition)=>J.register('layout',id,definition),reg:(id,definition)=>J.register('layout',id,definition),
    localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},atShot:()=>0,
    chooseCue:noop,listCues:noop,playPause:noPlay,playSong:noPlay,commitCue:noop,setMacro:noop,invalidate:noop});
  vm.runInContext(read('live-stage/stage-locale.js'),ctx);ctx.StageLocale=window.StageLocale;
  for(const name of ['lang-desk','lang-live','lang-effects','lang-stage'])vm.runInContext(read('live-stage/'+name+'.js'),ctx);
  const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
  const vendor=read('public/vendor/jizura/jizura-engine.js'),desk=read('live-stage/desk.js');
  const engine=read('live-stage/engine/lyrics.js'),score=read('live-stage/score.js');
  const code=part(desk,'function el(','let msgTimer;')+
    part(engine,'const pvBank=','async function mountPV(')+
    '\nfor(const id of pvBank.layouts)J.LAYOUTS[id]={name:id};for(const k of ["enter","hold","exit","decor"])for(const id of pvBank[k])J.registry(k)[id]={name:id};'+
    part(vendor,'J.rng = seed','\n};')+'\n};\n'+
    // Exact two installed layout definitions through their planning metadata.
    // The render functions are deliberately not loaded.
    part(vendor,"LAY('kzWedge', {",'\n  render(env)')+'});\n'+
    part(vendor,"reg('xbWedge', {",'\n  render(env)')+'});\n'+
    read('public/js/jizura-part-tables.js')+'\n'+read('live-stage/pv-labels.js')+'\n'+read('live-stage/pv-variety.js')+'\n'+
    part(read('live-stage/expression.js'),'function phraseTiming(c,id,automatic){','\n}')+'\n}\n'+
    read('live-stage/lines.js')+'\n'+part(score,'function initScore(','function scoreMonitor(')+
    '\nauthored=track.lines.map((l,line)=>({cut:{line,text:l.text,start:line*4,end:line*4+4,dur:4,seed:31+line},design:{enter:"fadeStagger",hold:"still",exit:"wipe"},original:{layout:"center",params:{},treat:"none",treatP:{},decor:[],pulse:0}}));for(const row of authored)letterPlans.set(row.cut,{style:{},W:1920,H:1080});'+
    '\ninitScore();({parts:PVVariety.parts,labels:PVLabels.layout,cut:i=>authored[i].cut,patch:i=>lineOverrides.get(lineToken(authored[i].cut))})';
  // The real initScore's ordinary score and text-tab controls.
  const index=read('live-stage/index.html');
  for(const id of ['score','scoring','textSheet','cueSheet','textTab','shotTab','lineControls','lineSelect','prevLine','nextLine']){
    assert.ok(index.includes('id="'+id+'"'),id);$(id)
  }
  $('lineSelect').tagName='SELECT';$('scoring').tagName='DIALOG';
  const api=vm.runInContext(code,ctx),locale=window.StageLocale;
  $('score').onclick();$('textTab').onclick();
  const picker=$('letter-layout'),option=id=>picker.options.find(o=>o.value===id);
  assert.ok($('scoring').open&&!$('textSheet').hidden);
  assert.ok(api.parts.layout.includes('kzWedge')&&api.parts.layout.includes('xbWedge'));
  assert.equal(J.LAYOUTS.kzWedge.en,'Wedge In');assert.equal(J.LAYOUTS.xbWedge.en,'Wedge');
  assert.ok(option('kzWedge')&&option('xbWedge'));
  const errors=[];
  const choose=id=>{assert.ok(option(id));picker.value=id;picker.onchange();assert.equal(picker.value,id);assert.equal(api.cut(0).layout,id);assert.equal(api.patch(0).layout,id)};
  for(const lang of ['zh-TW','en','ja','ko','zh-CN','es','zh-TW']){
    locale.set(lang);
    const a=option('kzWedge').textContent,b=option('xbWedge').textContent;
    if(a!==locale.t(api.labels.kzWedge)||b!==locale.t(api.labels.xbWedge)||a===b)errors.push(lang+': '+a+' / '+b);
    choose('kzWedge');choose('xbWedge');
    assert.ok(data.has('neutral-layout-settings.letters'));
  }
  $('nextLine').onclick();assert.ok(option('kzWedge'));assert.equal(option('xbWedge'),undefined,'17 characters do not fit geometric wedge');
  $('nextLine').onclick();assert.equal(option('kzWedge'),undefined);assert.equal(option('xbWedge'),undefined);
  $('prevLine').onclick();$('prevLine').onclick();
  assert.equal(picker.value,'xbWedge','distinct selected ID survives returning to edited line');
  $('scoring').close();$('score').onclick();$('textTab').onclick();
  assert.equal(picker.value,'xbWedge','distinct selected ID survives reopening editor');
  assert.deepEqual(errors,[],'different layout IDs must not show the same name');
});

test('Automatic architecture inserts keep their pose and lamp focus at equal elapsed replay positions',()=>{
 const show=read('live-stage/show.js'),director=read('live-stage/director.js'),direction=read('live-stage/direction.js'),
   takes=read('live-stage/takes.js'),dispatch=read('live-stage/dispatch.js'),expression=read('live-stage/expression.js'),curves=read('live-stage/curves.js');
 const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
 const math=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),mix=(a,b,t)=>a+(b-a)*t;
 const smooth=(a,b,x)=>{const u=math((x-a)/(b-a));return u*u*(3-2*u)};
 const rules=require('../live-stage/schema/live-stage-defaults.js').rules;
 const ctx={
   window:{},world:{scene:'celestia'},track:{world:{scene:'celestia',seed:2},beat:.5},
   opts:{pace:1,fx:2,roam:'auto',frame:'auto',bounce:0,autoCut:'style'},quickTweaks:{lessFx:false,steady:false,moreSinger:false},
   clamp:math,mix,smooth,rad:Math.PI/180,PI:Math.PI,sin:Math.sin,cos:Math.cos,
   safeLens:p=>p, // same neutral optical-fit seam as the existing studio timing test
   bus:{mode:'auto',locked:false},dispatch:{next:null},plan:[],rigs:[],session:{memo:new Map()},busRig:new Map(),
   DIRECTOR_RULES:rules,directorRuleFor:label=>rules.sections[label],arenaEnabled:()=>true,
   sourceCapabilitiesFor:()=>({maxYawDeg:42}),activeStylePersonality:()=>({key:'concert'}),
   formationTakes:()=>new Map(),hardCutMinFor:()=>.78,showSeed:0,hasVocalDuring:()=>false
 };
 const profiles=part(read('live-stage/space.js'),'const STAGE_PROFILES=','// Decide once per song');
 const newPath=part(show,' const maxEmptyViews=',' const {hot,cold,beams}')+
   part(show,'   const pureInstrumental=','   const {min:beamMin')+
   part(show,'   const canEmptyDetail=','   if(canEmptyDetail&&!laser)')+
   part(show,'   if(canEmptyDetail&&!laser){','   }else if(!white&&!specialMove')+'\n   }';
 const build=`
   const usedEmptyViews=new Set();
   let emptyViewCount=0,lastEmptyShot=-4;
   function buildInsert(start,i){
     const profEmpty=stageProfile('celestia').emptyViews,white=false,lessFx=false,steady=false,moreSinger=false;
     const id=0,duration=6,end=start+duration,seed=2,arc={part:'interlude',partObj:{}};
     const specialMove='',previous=null,rule=DIRECTOR_RULES.sections.interlude,sp={allowVenueWide:true},canAutoRig=true;
     const beam=false,laser=false,cold=false,nextPart={label:'interlude'},cues=Array(12).fill(null),edit=null;
     const shot={start,end,id,section:arc.part,arc,length:0,transition:'cut',key:false,role:'vistas',rig:null};
     ${newPath}
     const feel={drive:.61,curve:'ease'};
     if(edit?.locked)shot.feel=feel;else fitShot(shot,feel);
     return shot
   }`;
 const src=profiles+
   part(director,'const bounds=','function shotTemplate(')+
   part(curves,'const cameraCurves=','function motionLabel(')+part(director,'function interp(','function railFrame(')+
   part(director,'function baseMotion(','// A 0.15')+part(dispatch,'function mountedFrame(','function cancelDispatch(')+
   part(director,'function poseFor(','const busRig=new Map();')+
   part(expression,'function fitShot(','function phraseTiming(')+part(show,'function emptyCutawayRig(','// Keep a constant field of view')+
   part(read('live-stage/engine/world.js'),'function dice(','function clean(')+
   part(direction,'function finishDirection(','\n}')+'\n}\n'+
   part(director,'function programRig(','function makeShow(')+
   part(director,'function atShot(','function planNext(')+
   part(takes,'function intern(','const small=')+part(takes,'function replayRig(','function setReplay(')+
   part(direction,'function studioTake(','function cutTo(')+build+
   '\n({buildInsert,finishDirection,programRig,intern,replayRig,phase,poseFor,studioTake})';
 const api=vm.runInNewContext(src,ctx);
 assert.match(takes,/rig:intern\(take,channels\.map\(c=>programRig\(c,t\)\)\)/);
 assert.match(takes,/take\.data\[e\.rig\]\.map\(r=>replayRig\(r,delta\)\)/);
 // The real two eligible automatic cutaways use a distinct architectural
 // view first and a lamp view second. No actual transport, capture or render.
 const architecture=api.buildInsert(10,3),lamp=api.buildInsert(30,7);
 const schedule=api.finishDirection([architecture,lamp]);
 assert.equal(schedule[0].emptyStage,true);assert.equal(schedule[1].emptyStage,true);
 assert.equal(architecture.rig.lampStart,undefined);
 assert.equal(lamp.rig.lampStart,30);assert.equal(lamp.rig.lampTilt,-42);
 const stored={data:[]};ctx.plan=schedule;
 for(const shot of schedule){
   assert.ok(shot.rig.clock&&shot.rig.take&&!shot.rig.cueClock);
   assert.equal(shot.rig.clock.at,shot.start);assert.equal(shot.rig.take.start,shot.start);
   assert.equal(api.programRig(0,shot.start+1),shot.rig);
 }
 const saved=schedule.map(shot=>api.intern(stored,[api.programRig(0,shot.start+1)]));
 const immutable=JSON.stringify(stored),problems=[];
 const fields=['h','yaw','elev','d','x','focusDist','aperture','bokehBoost'];
 function compare(before,after,a,b){
   const aPhase=api.phase(before,a),bPhase=api.phase(after,b);
   const aPose=api.poseFor(before,a,{}),bPose=api.poseFor(after,b,{});
   for(const [field,x,y] of [['phase',aPhase,bPhase],...fields.map(k=>[k,aPose[k],bPose[k]])]){
     if(x===undefined&&y===undefined)continue;
     if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)>1e-8)problems.push({name:before.name,field,original:x,replay:y,shift:b-a,elapsed:a-before.clock?.at})
   }
 }
 for(const i of saved){
   const original=stored.data[i][0];
   assert.equal(api.replayRig(original,0),original);
   for(const delta of [24,-5,0]){
     const shifted=stored.data[i].map(r=>api.replayRig(r,delta))[0];
     for(const elapsed of [0,.5,1,1.5,2.2,3.1,5.2])compare(original,shifted,original.clock.at+elapsed,original.clock.at+delta+elapsed);
   }
 }
 // Existing single-clock, take-only and cue-clock cases stay equivalent.
 const keys=[{at:0,v:[2,1,0,0,4,0,0]},{at:1000,v:[2,1,12,0,4,0,0]}];
 const clock={name:'Clock only',seconds:6,curve:'ease',after:'hold',keys,clock:{u:0,dir:1,at:10}};
 const take={name:'Take only',seconds:6,curve:'ease',after:'hold',keys,take:{start:10,duration:6,extent:1}};
 for(const rig of [clock,take])compare(rig,api.replayRig(rig,24),11,35);
 ctx.world.scene='studio';const studio=api.studioTake(0,'faces',10,4,0,true);
 const shiftedStudio=api.replayRig(studio,24);
 assert.equal(shiftedStudio.cueClock.start,34);
 for(const dt of [0,1,2,3])compare(studio,shiftedStudio,10+dt,34+dt);
 assert.equal(JSON.stringify(stored),immutable);
 console.log('Architecture replay equal-elapsed evidence',JSON.stringify({records:schedule.map(s=>({name:s.rig.name,clock:s.rig.clock.at,take:s.rig.take.start,lamp:s.rig.lampStart})),mismatchCount:problems.length,examples:problems.slice(0,6)}));
 assert.equal(problems.length,0,JSON.stringify(problems.slice(0,5)));
});

test('Timeline double-click edits the actual clicked fast line even when authored intervals overlap',()=>{
 const {loadJizura}=require('./helpers/jizura-vm.js');
 const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
 const math=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,x)=>a+(b-a)*x;
 // Neutral text and numeric fixture metadata. Execute the genuine retained
 // row intake and timing functions, not a real file, player or analyser.
 const intake={lexicon:{},Intl,bounded:math,preferences:()=>({rate:.64}),choosePulse:a=>a,motionAt:noop};
 vm.runInNewContext(read('live-stage/engine/timing.js')+
   read('live-stage/engine/intake.js').split('async function loadLocal(')[0]+'\nthis.direct=timing',intake);
 const rows=[0,100,180,280,360,460,540,640,720,820,900,1000]
   .map((v,i)=>({ms:1000+v,text:'Neutral '+String(i).padStart(2,'0')}));
 const track=intake.LivePV.plan({meta:{id:'fixture',title:''},lyrics:rows,
   beatmap:{duration:6,bpm:120,beats:Array.from({length:12},(_,i)=>i*.5),energy:Array(300).fill(100),energyRate:50}});
 assert.deepEqual(Array.from(track.lines,l=>l.text),['Neutral 00','Neutral 02','Neutral 04','Neutral 06','Neutral 08','Neutral 10']);
 // Register the real engine in the existing fake environment and run only
 // its deterministic planner plus the actual Stage annotate wrapper. Use
 // the neutral built-in center recipes proposed by timing; no mount/draw.
 const env=loadJizura({pack:true,expose:['buildPlan']});
 env.c.document.body.dataset={jizuraPlacement:'full',lyricIntensity:'normal'};
 Object.assign(env.c,{JizuraOriginal:env.c.window.JizuraOriginal,track:{...track,world:{seed:2}},opts:{fx:1},
   letterPlans:new WeakMap(),authored:[],preparedLevel:-1,prepareLetters:noop,
   PVVariety:{lineDesigns:s=>s.lines.map((_,i)=>({layout:s.layouts[i],treat:'none'})),timedOK:()=>true,compatible:()=>true}});
 vm.runInContext(part(read('live-stage/engine/lyrics.js'),' const planSong=J.plan,annotate=JizuraOriginal.annotate;'," pv=LyricTemplates.get('jizura');"),env.c);
 env.t.buildPlan(track.lines,track.meta);
 const authored=Array.from(env.c.authored);
 assert.equal(authored.length,6);
 const a=authored[0].cut,b=authored[1].cut,t=b.start+.025;
 assert.ok(a.start<b.start&&t<a.end&&t<b.end,'the actual fast-line cuts overlap');
 // A small DOM model preserves the real line clip object/parent identity.
 function node(tag,text,cls){
   const n={tag,children:[],style:{},dataset:{},textContent:text||'',className:cls||'',parent:null,hidden:false};
   const flags=new Set((cls||'').split(' ').filter(Boolean));
   n.classList={add:k=>flags.add(k),remove:k=>flags.delete(k),contains:k=>flags.has(k)};
   const attrs=new Map();n.setAttribute=(k,v)=>attrs.set(k,String(v));n.getAttribute=k=>attrs.get(k)??null;
   n.append=(...items)=>items.forEach(x=>{x.parent=n;n.children.push(x)});
   Object.defineProperty(n,'firstChild',{get:()=>n.children[0]});
   n.closest=s=>s==='.tlClip'&&flags.has('tlClip')?n:n.parent?.closest(s)||null;
   return n
 }
 const controls=new Map(),$=id=>{if(!controls.has(id))controls.set(id,node('div'));return controls.get(id)};
 const lineRow=node('div');lineRow.getBoundingClientRect=()=>({top:100,bottom:120});
 const sheet=node('div');sheet.getBoundingClientRect=()=>({left:40});
 let closes=0,opens=0,pauses=0,moves=0,at=0;
 const panel={open:true,close(){closes++;this.open=false}};
 $('score').click=()=>opens++;
 const audio={paused:true,pause(){pauses++},get currentTime(){return at},set currentTime(v){moves++;at=v}};
 const ctx={window:{addEventListener:noop},document:{},track,authored,row:{line:lineRow},sheet,panel,lines:[],duration:6,pps:100,
   el:node,clamp:math,mix,pct:x=>x*100+'%',lineOverrides:new Map(),editingLine:0,pvPartNames:{},
   $: $,print:noop,audio,selectedShot:0,atShot:()=>0,chooseCue:noop,press:noop,invalidate:noop,
   head:{style:{}},timelineMonitor:{},shot:()=>({start:0,end:6,length:0}),travel:s=>s.end-s.start,
   loop:false,action:null,blit:noop,preview:{},pg:{canvas:{}},ss:String,
   scroll:{scrollLeft:0,clientWidth:600},followTime:false};
 const timeline=read('live-stage/timeline.js'),editor=read('live-stage/lines.js');
 vm.runInNewContext(part(timeline,' function bounds(',' function scale(')+part(timeline,' function clip(',' function drawCurve(')+
   part(editor,'function lineToken(','\n')+'\n'+part(editor,'function switchSheet(','function populateLines(')+
   part(editor,'function selectLineAt(','function updateLine(')+
   part(timeline,'   lines.length=0;\n   for(const {cut} of authored){','   for(const [i,s] of plan.entries()){')+
   part(timeline,' function timeAt(',' function positionGuide(')+part(timeline,' sheet.ondblclick=',' const shape=')+
   timeline.slice(timeline.indexOf(' let currentLine;'),timeline.lastIndexOf('\n}')),ctx);
 assert.equal(ctx.lines[1].firstChild.textContent,'Neutral 02');
 ctx.timelineMonitor.paint(t);
 assert.equal(ctx.lines[0].classList.contains('tlSung'),false);
 assert.equal(ctx.lines[1].classList.contains('tlSung'),true);
 const cases=[];
 function click(label,target,when,y,want){
   panel.open=true;at=when;const prev=[closes,opens,pauses,moves];
   sheet.ondblclick({target,clientX:40+when*100,clientY:y});
   const events=[closes-prev[0],opens-prev[1],pauses-prev[2],moves-prev[3]];
   const got=events[0]?+$('lineSelect').value:-1;
   cases.push({label,want,got,events});
   assert.deepEqual(events,want===-1?[0,0,0,0]:[1,1,1,1],'preserve existing editor actions');
 }
 click('highlighted newer clip',ctx.lines[1],t,110,1);
 click('explicit earlier clip',ctx.lines[0],t,110,0);
 click('nested label',ctx.lines[1].firstChild,t,110,1);
 click('row fallback in overlap',lineRow,t,100,1);
 click('ordinary nonoverlap',ctx.lines.at(-1),3,110,5);
 click('outside line row',ctx.lines[1],t,99,-1);
 click('blank after final clip',lineRow,6,110,-1);
 console.log('Fast-line double-click evidence',JSON.stringify({overlap:[a.start,a.end,b.start,b.end],at:t,highlight:1,cases}));
 for(const c of cases)assert.equal(c.got,c.want,c.label);
});

test('An open KEY details popover stays inside the resized local desktop viewport',()=>{
 const source=read('live-stage/fly-desk.js'),css=read('live-stage/fly-desk.css');
 assert.match(css,/#keyTune\{position:fixed;inset:auto;[^}]*max-width:calc\(100vw - 18px\);width:381px;/);
 assert.match(css,/max-height:76vh;overflow:auto/);
 assert.match(read('live-stage/desk.css'),/\*\{box-sizing:border-box\}/);
 function fixture(code){
  const ids=new Map(),events=new Map(),obs=[];
  const ctx={innerWidth:1600,innerHeight:900,view:'pro',W:1920,H:1080};
  let open=false,popWrites=0;const documentEvents=new Map();
  function node(tag='div'){
    const n={tagName:tag.toUpperCase(),style:new Proxy({},{set(o,k,v){if(n.id==='keyTune'&&(k==='left'||k==='top'))popWrites++;o[k]=v;return true}}),dataset:{},attrs:{},children:[],classes:new Map(),handlers:new Map(),firstChild:{textContent:''},value:'',disabled:false,
      classList:{toggle(){},add(){},remove(){}},
      get id(){return this._id},set id(v){this._id=v;ids.set(v,this)},
      set innerHTML(html){this.html=html;for(const m of html.matchAll(/id="([^"]+)"/g))$(m[1])},get innerHTML(){return this.html},
      append(...nodes){this.children.push(...nodes)},prepend(...nodes){this.children.unshift(...nodes)},before(...nodes){},after(...nodes){},replaceChildren(...nodes){this.children=nodes},
      querySelector(sel){return this.query?.[sel]||((this.query??={})[sel]=node())},
      get parentElement(){return this.parent??=node()},
      setAttribute(k,v){this.attrs[k]=String(v)},getAttribute(k){return this.attrs[k]??null},
      addEventListener(k,f){(this.handlers.get(k)||this.handlers.set(k,[]).get(k)).push(f)},
      setPointerCapture(){},contains(){return false},matches(sel){return sel===':popover-open'&&this.isOpen===true},
      showPopover(){this.isOpen=true;open=true},hidePopover(){this.isOpen=false;open=false},
      get offsetWidth(){return this.id==='keyTune'?Math.min(381,ctx.innerWidth-18):100},
      get offsetHeight(){return this.id==='keyTune'?Math.min(310,ctx.innerHeight*.76):40},
      getBoundingClientRect(){
         if(this.id==='keyTune'){const left=parseFloat(this.style.left)||0,top=parseFloat(this.style.top)||0;return {left,top,right:left+this.offsetWidth,bottom:top+this.offsetHeight,width:this.offsetWidth,height:this.offsetHeight}}
         if(this.id==='kSlot1'){const right=ctx.innerWidth-150,top=Math.min(780,ctx.innerHeight-60);return {left:right-190,right,top,bottom:top+40,width:190,height:40}};
         if(this.id==='sources')return {bottom:500};
         if(this.id==='keys')return {left:ctx.innerWidth*.66,width:ctx.innerWidth*.34-10};
         return {left:0,top:0,right:100,bottom:40,width:100,height:40}
      }
    };return n
  }
  const $=id=>{if(!ids.has(id)){const n=node();n.id=id;}return ids.get(id)};
  Object.assign(ctx,{$,paper(){return {}},copy:x=>JSON.parse(JSON.stringify(x)),
   clamp:(v,x=0,y=1)=>Math.max(x,Math.min(y,v)),el:(tag,text)=>Object.assign(node(tag),{textContent:text}),mix:(a,b,t)=>a+(b-a)*t,
   on:(id,f)=>{$(id).onclick=f},print:(id,t)=>{$(id).textContent=t},press:(x,p)=>(typeof x==='string'?$(x):x).setAttribute('aria-pressed',p),
   document:{body:node(),activeElement:null,addEventListener(k,f){(documentEvents.get(k)||documentEvents.set(k,[]).get(k)).push(f)}},
   window:{addEventListener(k,f){(events.get(k)||events.set(k,[]).get(k)).push(f)}},
   ResizeObserver:class{constructor(fn){obs.push(fn)}observe(){}},
   localStorage:{getItem(){return null}},bus:{mode:'manual',level:0,run:null},session:{play:null},opts:{seconds:.5},layers:{index:0,preview:'raw',fx:Array.from({length:6},()=>({src:1,blend:'normal',crop:0,feather:0,pin:false}))},
   rescueBust:{active:false},selectKeyLayer(i){ctx.layers.index=i},opacityOf(){return 1},invalidate(){},notice(){},readLayer(){},
  });
  $('seconds').onchange=()=>{};
  $('workFloat').style.setProperty=function(k,v){this[k]=v};
  vm.createContext(ctx);vm.runInContext(code+'\nFlyDesk.init()',ctx);
  $('kPvw1').onclick();
  const pop=$('keyTune'),bar=pop.querySelector('.controlTitle');
  assert.equal(open,true);
  const take=()=>({...pop.getBoundingClientRect(),viewport:[ctx.innerWidth,ctx.innerHeight],open});
  const resize=(w,h)=>{ctx.innerWidth=w;ctx.innerHeight=h;for(const f of events.get('resize'))f();return take()};
  const initial=take(),oldWrite=popWrites;
  const inBounds=resize(1600,900);assert.deepEqual(inBounds,initial);assert.equal(popWrites,oldWrite);
  assert.equal($('workFloat').style['--work-width'],'532px');
  bar.onpointerdown({target:{closest:()=>null},clientX:0,clientY:0,pointerId:1});
  bar.onpointermove({clientX:1000,clientY:1000});bar.onlostpointercapture();
  const dragged=take(),small=resize(780,430),smallWrites=popWrites;
  assert.deepEqual(resize(780,430),small);assert.equal(popWrites,smallWrites);
  // ResizeObserver fires the same callback when the desk layout settles.
  for(const fn of obs)fn();assert.equal(popWrites,smallWrites);
  const smaller=resize(300,150),grown=resize(1600,900);
  const bounded=(r,label)=>{assert.ok(r.open,label+' should remain open');assert.ok(r.left>=-1e-8&&r.top>=-1e-8&&r.right<=r.viewport[0]+1e-8&&r.bottom<=r.viewport[1]+1e-8,label+' should remain wholly inside the viewport: '+JSON.stringify(r))};
  // Escape remains the existing close operation. Closed resize must not move the editor.
  for(const fn of documentEvents.get('keydown'))fn({code:'Escape'});
  assert.equal(open,false);
  const closedWrites=popWrites;resize(920,600);assert.equal(popWrites,closedWrites);
  $('kPvw1').onclick();const reopened=take();bounded(reopened,'reopen');
  // Open normally near the right edge, no dragging necessary to reproduce shrink.
  const noDrag=resize(640,420);
  const trace={initial,dragged,small,smaller,grown,reopened,noDrag,events:events.get('resize').length};

  bounded(initial,'initial');bounded(dragged,'dragged');
  bounded(small,'first shrink');bounded(smaller,'very small viewport');bounded(grown,'regrow');bounded(noDrag,'shrink without dragging');
  assert.equal(small.left,399);assert.equal(small.top,120);
  assert.equal(smaller.left,18);assert.ok(Math.abs(smaller.top-36)<1e-8);
  assert.equal(grown.left,smaller.left);assert.equal(grown.top,smaller.top);
  assert.equal(events.get('resize').length,1);
  return trace
 }
 fixture(source);
});

test('Timeline curve focus and no-op gestures do not pin automatic per-shot settings',()=>{
 const code=read('live-stage/timeline.js');
 function curveFixture(code){
  const ids=new Map();let captures=new Set(),rebuilds=0;
  const canvas=()=>new Proxy({},{get:(_,k)=>()=>{},set(){return true}});
  function node(tag='div',content='',cls=''){
    const flags=new Set((cls||'').split(' ').filter(Boolean));
    const n={tagName:tag.toUpperCase(),textContent:content||'',style:{},dataset:{},children:[],attrs:{},
      disabled:false,hidden:false,open:false,value:'',scrollLeft:0,scrollTop:0,parent:null,
      classList:{add(k){flags.add(k)},remove(k){flags.delete(k)},contains:k=>flags.has(k),toggle(k,on){if(on)flags.add(k);else flags.delete(k)}},
      get id(){return this._id},set id(v){this._id=v;ids.set(v,this)},
      set innerHTML(html){this.html=html;for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)){const e=node(m[1]);e.id=m[2];}
        $('tlTabs').append($('tlTracks'),$('tlShotTab'),$('tlKeyTab'))},get innerHTML(){return this.html},
      get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},
      get clientWidth(){return this.id==='tlSheet'?parseFloat(this.style.width)||1000:this.id==='tlShape'?400:900},
      get clientHeight(){return this.id==='tlShape'?200:36},get scrollWidth(){return this.clientWidth},
      getBoundingClientRect(){return {left:50,top:50,width:this.clientWidth,height:this.clientHeight,bottom:50+this.clientHeight}},
      setAttribute(k,v){this.attrs[k]=String(v)},getAttribute(k){return this.attrs[k]??null},
      getContext(){return canvas()},append(...args){for(const a of args){a.parent=n;n.children.push(a)}},prepend(...args){for(const a of args){a.parent=n;n.children.unshift(a)}},
      replaceChildren(...args){n.children=[];n.append(...args)},showModal(){this.open=true},close(){this.open=false;this.onclose?.()},
      hasPointerCapture(id){return captures.has(id)},setPointerCapture(id){captures.add(id)},
      focus(){},click(){if(!this.disabled)this.onclick?.({target:this,altKey:false})}
    };return n
  }
  const $=id=>{if(!ids.has(id)){const n=node();n.id=id}return ids.get(id)};
  const ctx={$,el:node,document:{body:node()},window:{addEventListener(){}},authored:[],lineOverrides:new Map(),track:{meta:{id:'neutral',title:'Neutral visual fixture',duration:20},audio:{beats:Array.from({length:40},(_,i)=>i*.5),bpm:120,energy:[],energyRate:50},world:{scene:'studio'},zero:0,beat:.5,musicOnly:true,hooks:[]},
     sourceShots:{parts:[{start:0,end:20,label:'verse'}]},cues:[[0],[10]],showSeed:0,cuesByTime:new Map(),channels:[0,1],motionNames:{neutral:'Neutral'},
     plan:[{start:0,end:10,id:0,length:0,key:true,src:1,section:'verse',rig:{choice:'neutral',name:'Neutral'}},{start:10,end:20,id:1,length:0,key:true,src:0,section:'verse',rig:{choice:'neutral',name:'Neutral'}}],
     opts:{opacity:33},bus:{mode:'auto'},session:{},audio:{currentTime:1,paused:true,pause(){}},
     typeChoices:[['auto','Automatic'],['sub','Text']],wallChoices:[['auto','Automatic'],['off','Off']],lightChoices:[['auto','Automatic'],['venue','Venue']],
     transitions:{mix:'MIX'},sectionName:{verse:'Neutral section'},camLabel:i=>'CAM '+(i+1),
     LiveLighting:{score:()=>({ld:{}}),setOptions(){}},ArenaLD:{banks:{}},LiveVJ:{current:()=> 'off'},sceneIntent:()=>({type:'sub',light:'venue'}),
     resolvedAtmosphere:()=> 'off',fmt:t=>String(Math.floor(t)),copy:v=>JSON.parse(JSON.stringify(v)),
     clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix:(a,b,f)=>a+(b-a)*f,
     on:(id,f)=>{$(id).onclick=f},press:(x,p)=>(typeof x==='string'?$(x):x).setAttribute('aria-pressed',p),
     print:(id,v)=>{$(id).textContent=v},fill:(n,list)=>{n.options=list},atShot:t=>t>=10?1:0,
     invalidate(){},requestAnimationFrame:()=>1,devicePixelRatio:1,ResizeObserver:class{observe(){}},blit(){},pg:{canvas:{}},liveLook:null,
     setMacro(){},release(){},notice(){},editedStarts:false
  };
  ctx.rebuildShots=()=>{
    rebuilds++;
    ctx.plan=ctx.plan.map(s=>({...s,cueEdit:ctx.cuesByTime.get(s.start)}))
  };
  vm.createContext(ctx);vm.runInContext(code+'\ninitTimeline()',ctx);
  $('timeline').click();
  const dots=$('tlShape').children.filter(n=>n.tagName==='BUTTON');
  assert.equal(dots.length,4);
  function pointer(i,motions=[]){
    const n=dots[i],rect=$('tlShape').getBoundingClientRect();
    n.onpointerdown({button:0,pointerId:8,preventDefault(){}});
    for(const [x,opacity] of motions)n.onpointermove({pointerId:8,clientX:rect.left+x*rect.width,clientY:rect.top+(1-opacity/100)*rect.height});
    n.onpointerup();captures.delete(8)
  }
  function key(i,key){dots[i].onkeydown({key,preventDefault(){},stopPropagation(){}})}
  function show(){return {manual:ctx.cuesByTime.has(0),cue:ctx.cuesByTime.get(0),undo:!$('tlUndo').disabled,reset:!$('tlReset').disabled,opacity:+$('tl-opacity').value,rebuilds}}
  function reopen(){ $('timelineDesk').close();$('timeline').click(); }
  return {ctx,$,pointer,key,show,reopen};
 }
 const c=curveFixture(code);
 const unedited=x=>assert.deepEqual(x.show(),{manual:false,cue:undefined,undo:false,reset:false,opacity:33,rebuilds:0});
 unedited(c);
 for(const i of [0,1,2,3]){c.pointer(i);unedited(c)}
 c.key(0,'ArrowUp');unedited(c);
 c.key(3,'ArrowDown');unedited(c);
 c.pointer(1,[[.42,61],[.27,33]]);unedited(c);
 // The operator has not authored this shot, so it still follows the global
 // opacity when next opening the scoring timeline.
 c.ctx.opts.opacity=77;c.reopen();
 assert.equal(c.show().opacity,77);assert.equal(c.show().manual,false);assert.equal(c.show().rebuilds,0);
 // Existing manual time envelope without opacity must not acquire one through
 // a mere click or a clamped left keypress.
 const prior=curveFixture(code),original={keyEnvelope:[0,.27,.66,.97],light:'venue'};
 prior.ctx.cuesByTime.set(0,original);prior.ctx.rebuildShots();prior.reopen();
 const old=prior.show();
 prior.pointer(0);prior.key(0,'ArrowLeft');
 assert.deepEqual(prior.show(),old);
 assert.equal(Object.hasOwn(prior.ctx.cuesByTime.get(0),'opacity'),false);
 // A manual curve at its opacity limit is also unchanged by a clamped key.
 const max=curveFixture(code);
 max.ctx.cuesByTime.set(0,{keyEnvelope:[.04,.27,.66,.97],opacity:100,light:'venue'});
 max.ctx.rebuildShots();max.reopen();
 const beforeLimit=max.show();max.key(1,'ArrowUp');assert.deepEqual(max.show(),beforeLimit);
 // Real drag, keyboard and direct numeric-slider intent remain authored.
 const real=curveFixture(code);
 real.pointer(1,[[.4,62]]);
 assert.deepEqual(Array.from(real.show().cue.keyEnvelope),[.04,.4,.66,.97]);
 assert.equal(real.show().cue.opacity,62);assert.equal(real.show().undo,true);assert.equal(real.show().reset,true);assert.equal(real.show().rebuilds,1);
 real.key(1,'ArrowRight');
 assert.deepEqual(Array.from(real.show().cue.keyEnvelope),[.04,.41,.66,.97]);assert.equal(real.show().rebuilds,2);
 real.key(1,'ArrowUp');assert.equal(real.show().cue.opacity,63);assert.equal(real.show().rebuilds,3);
 const saved=real.show();real.pointer(1,[[.45,80],[.41,63]]);assert.deepEqual(real.show(),saved);
 real.$('tlResetKey').click();assert.equal(real.show().manual,false);assert.equal(real.show().opacity,33);assert.equal(real.show().reset,false);
 assert.equal(real.show().rebuilds,4);
 real.$('tl-opacity').value=54;real.$('tl-opacity').oninput({target:real.$('tl-opacity')});
 real.$('tl-opacity').onchange({target:real.$('tl-opacity')});
 assert.equal(real.show().cue.opacity,54);assert.equal(real.show().rebuilds,5);
});

test('Live Stage keeps NFC grapheme clusters whole across long-line cuts and respects timed word starts',()=>{
 const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 const build=(intl=Intl)=>{
   const c=vm.createContext({Intl:intl});
   for(const n of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
     vm.runInContext(read('live-stage/engine/'+n+'.js'),c);
   return (text,words=[],duration=6500)=>c.LivePV.plan({
     meta:{id:'neutral',title:'Neutral fixture'},lyrics:[{time:500,duration,text,words}],
     beatmap:{duration:10,bpm:120,beats:Array.from({length:20},(_,i)=>i*.5),energyRate:50,energy:Array(500).fill(100)}
   })
 };
 const plan=build(),legacy=build({Segmenter:undefined}),prefix='仮'.repeat(12),suffix='表'.repeat(12);
 const lines=p=>Array.from(p.lines,l=>[l.text,l.time,l.duration]);
 function complete(p){
   const original=p.source.lyrics[0].text,parts=Array.from(p.lines);
   const valid=new Set(Array.from(segmenter.segment(original),s=>s.index).concat(original.length));
   assert.equal(parts.map(l=>l.text).join(''),original);
   assert.equal(parts[0].time,425);
   assert.equal(parts.at(-1).time+parts.at(-1).duration,6925);
   let pos=0,end=425;
   for(const l of parts){
     assert.ok(l.text&&l.duration>0);assert.equal(l.time,end);end=l.time+l.duration;
     pos+=l.text.length;assert.ok(valid.has(pos),'cut inside a grapheme at '+pos+' of '+original)
   }
 }
 // These clusters survive the actual NFC intake without composing to a
 // single code point; the old layout placed the split in the middle.
 for(const cluster of ['あ\u3099','कि','q\u0301','葛\ufe00','ｶﾞ','ᄓᅡ','กำ','ൎക']){
   const p=plan(prefix+cluster+suffix);complete(p);
   assert.deepEqual(lines(p),[[prefix+cluster,425,3500],[suffix,3925,3000]]);
   const oldIntl=legacy(prefix+cluster+suffix);complete(oldIntl);
   assert.deepEqual(lines(oldIntl),[[prefix+cluster+suffix,425,6500]]);
 }
 // Ordinary decomposed kana composes to ガ as before; supplementary Han
 // stays intact using the existing low-surrogate rule with or without Intl.
 const nfc=plan(prefix+'カ\u3099'+suffix);complete(nfc);
 assert.deepEqual(lines(nfc),[[prefix+'ガ',425,3380],[suffix,3805,3120]]);
 const rare=plan(prefix+'𠮷'+suffix);complete(rare);
 assert.deepEqual(lines(rare),[[prefix+'𠮷',425,3500],[suffix,3925,3000]]);
 assert.deepEqual(lines(legacy(prefix+'𠮷'+suffix)),lines(rare));
 assert.deepEqual(lines(legacy(prefix+'カ\u3099'+suffix)),lines(nfc));
 const ordinary=plan('仮'.repeat(13)+'表'.repeat(13));complete(ordinary);
 assert.deepEqual(lines(ordinary),[['仮'.repeat(13),425,3250],['表'.repeat(13),3675,3250]]);
 assert.deepEqual(lines(legacy('仮'.repeat(13)+'表'.repeat(13))),lines(ordinary));
 // A valid alternate timed word edge at 4000 ms must be selected over an
 // invalid 3000-ms split between the kana and its combining mark.
 const splitText=prefix+'あ\u3099'+suffix;
 const splitWords=[{text:prefix+'あ',start:0,duration:3000},{text:'\u3099',start:3000,duration:100},{text:suffix,start:4000,duration:2500}];
 const aligned=plan(splitText,splitWords);assert.equal(aligned.phrases[0].aligned,true);complete(aligned);
 assert.deepEqual(lines(aligned),[[prefix+'あ\u3099',425,4000],[suffix,4425,2500]]);
 assert.deepEqual(JSON.parse(JSON.stringify(aligned.phrases[0].words)),splitWords);
 // Only unsafe timed edge: leave the entire phrase and its original word
 // timings untouched rather than inventing a different time.
 const badWords=[{text:prefix+'あ',start:0,duration:3000},{text:'\u3099'+suffix,start:3000,duration:3500}];
 const whole=plan(splitText,badWords);assert.equal(whole.phrases[0].aligned,true);complete(whole);
 assert.deepEqual(lines(whole),[[splitText,425,6500]]);
 assert.deepEqual(JSON.parse(JSON.stringify(whole.lines[0].words)),badWords);
 const legacyTimed=legacy(splitText,splitWords);complete(legacyTimed);
 assert.deepEqual(lines(legacyTimed),[[splitText,425,6500]]);
 assert.deepEqual(JSON.parse(JSON.stringify(legacyTimed.lines[0].words)),splitWords);
 // More than two segments: all cuts remain adjacent, with exact input text.
 const many='仮'.repeat(10)+'あ\u3099'+'表'.repeat(10)+'कि'+'仮'.repeat(10)+'q\u0301'+'表'.repeat(8);
 const multi=plan(many);complete(multi);assert.ok(multi.lines.length>=3);
 // Preserve the existing 740 ms minimum: a genuine safe but too early cut
 // cannot be substituted with an invented placement.
 const earlyWords=[{text:prefix+'あ\u3099',start:0,duration:500},{text:suffix,start:500,duration:6000}];
 const early=plan(splitText,earlyWords);complete(early);
 assert.deepEqual(lines(early),[[splitText,425,6500]]);
 // Existing complete timed-word boundaries and timing stay unchanged.
 const safeWords=[{text:prefix,start:0,duration:2000},{text:'あ\u3099',start:2000,duration:2000},{text:suffix,start:4000,duration:2500}];
 const normalAligned=plan(splitText,safeWords);complete(normalAligned);assert.equal(normalAligned.phrases[0].aligned,true);
 assert.deepEqual(lines(normalAligned),lines(aligned));
 const plainWords=[{text:'仮'.repeat(13),start:0,duration:2900},{text:'表'.repeat(13),start:2900,duration:3600}];
 for(const runner of [plan,legacy]){
   const timed=runner('仮'.repeat(13)+'表'.repeat(13),plainWords);complete(timed);
   assert.deepEqual(lines(timed),[['仮'.repeat(13),425,2900],['表'.repeat(13),3325,3600]]);
 }
 // Normal short line and long ASCII text continue to follow existing rules.
 assert.deepEqual(lines(plan('中性介面文字',[],1500)),[['中性介面文字',425,1500]]);
 const ascii='neutral widget layout preview control test panel settings';
 const asciiPlan=plan(ascii),asciiLines=lines(asciiPlan);
 assert.deepEqual(asciiLines,lines(legacy(ascii)));assert.ok(asciiLines.length>1);
 assert.equal(asciiLines.map(l=>l[0]).join('').replace(/\s/g,''),ascii.replace(/\s/g,''));
 assert.equal(asciiLines.reduce((n,l)=>n+l[2],0),6500);
 for(const text of ['ニュートラルなプレビュー設定項目の表示欄','화면 구성 위치 편집 표시 설정 확인','neutral café widget menu settings and labels']){
   const p=plan(text);assert.deepEqual(lines(legacy(text)),lines(p));
 }
});

test('Live Stage fallback focus preserves complete selected glyphs without changing ranked words',()=>{
 const build=(intl=Intl)=>{
   const engine=vm.createContext({Intl:intl});
   for(const n of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
     vm.runInContext(read('live-stage/engine/'+n+'.js'),engine);
   return (text,title='Neutral fixture')=>engine.LivePV.plan({
     meta:{title,id:'neutral'},lyrics:[{time:500,duration:3000,text}],
     beatmap:{duration:8,bpm:120,beats:Array.from({length:16},(_,i)=>i*.5),energyRate:50,energy:Array(400).fill(100)}
   })
 };
 const plan=build(),legacy=build({Segmenter:undefined});
 const gs=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function check(p,text,focal,word=focal){
   assert.equal(p.source.lyrics[0].text,text.normalize('NFC'));
   assert.equal(p.phrases[0].text,text.normalize('NFC'));
   assert.equal(p.lines[0].text,text.normalize('NFC'));
   assert.deepEqual(Array.from(p.focal),[focal]);
   assert.deepEqual(Array.from(p.words),[word]);
   // The real director's cue label also receives the display word.
   assert.deepEqual(Array.from(p.cues,c=>c[2]),[word]);
 }
 const complex=[
   ['ﾐｷﾞｶﾞﾜ','ﾐｷﾞ','ﾐｷ'],['บันทึก','บัน','บน'],['พื้นที่','พื้น','พน'],
   ['प्रदर्शन','प्र','पर'],['स्थिति','स्थि','सथ'],['முன்னோட்டம்','முன்','மன'],
   ['q\u0301q\u0301q\u0301','q\u0301q\u0301','qq']
 ];
 for(const [text,display,old] of complex){
   const p=plan(text);check(p,text,display);
   // The same old selected letters are present, extending only the last
   // selected grapheme rather than taking a new standalone letter.
   assert.ok(norm(display).startsWith(old));
   const bounds=Array.from(gs.segment(text.normalize('NFC')),x=>x.index).concat(text.length);
   assert.ok(bounds.includes(display.length));assert.ok(text.startsWith(display));
   check(legacy(text),text,old,/^[a-z]+$/i.test(old)?old.toUpperCase():old);
 }
 // Preserve the existing punctuation/case rules and ranked normal words.
 for(const [text,focal,word=focal] of [
   ['x—Y','xy','XY'],['-AB-','ab','AB'],['configuration','co','CO'],
   ['現在中文介面','現在'],['プレビュー','プレ'],['한국어','한국어'],
   ['café','café'],['ปุ่ม','ปุ่ม'],['ひらがなあ\u3099','なあ\u3099'],
   ['!ﾐｷﾞｶﾞﾜ!','ﾐｷﾞ'],['「บันทึก」','บัน']
 ])check(plan(text),text,focal,word);
 // If the line contains only punctuation, use the existing title fallback
 // (not the separate intro selection); the generic empty fallback remains.
 check(plan('！！！','ﾐｷﾞｶﾞﾜ'),'！！！','ﾐｷﾞ');
 check(plan('！！！',''),'！！！','光');
});

test('Camera bank tallies follow both buses independently without restamping identical badges',()=>{
  const ids=[0,1,2,3],nodes=new Map(),bus={pg:0,pv:1,mode:'manual',level:0,direction:1,locked:false};
  const $=id=>{
    if(!nodes.has(id)){
      let text='',color;
      const node={value:'',style:{},children:[],setAttribute:noop,labelWrites:0,colorWrites:0};
      node.lastChild={lastChild:{get textContent(){return text},set textContent(v){node.labelWrites++;text=v}}};
      node.dataset={get tally(){return color},set tally(v){node.colorWrites++;color=v}};
      nodes.set(id,node);
    }
    return nodes.get(id);
  };
  const ctx={bus,channels:ids,rigs:ids.map(i=>({name:'CAM'+i})),$,program60:false,view:'pro',
    opts:{lyrics:false,transition:'cut'},layers:{index:0,fx:[{src:0}]},track:{},audio:{currentTime:0},plan:[{rig:{},section:'intro'}],
    liveLook:null,seekPreview:null,rescueBust:{active:false},wallFocus:{active:false,ch:-1,prev:null,restore:null},extMonitors:{},session:{},dispatch:{},frameLook:null,
    window:{},FlyDesk:{update:noop,chosen:noop},atShot:()=>0,camLabel:String};
  for(const name of ['scoreMonitor','timelineMonitor','updateDispatch','updateLayerTally','press','print','paintPosition',
    'takeover','armCamera','onAirCamera','invalidate'])ctx[name]=noop;
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js');
  vm.runInNewContext(director.slice(director.indexOf('function assignCamera('),director.indexOf('function take(auto)'))+
    desk.slice(desk.indexOf('function updateReadout('),desk.indexOf('function renameCameras(')),ctx);
  const snapshot=()=>ids.map(i=>{const n=$('cam'+i);return [n.dataset.tally,n.lastChild.lastChild.textContent]});
  const count=()=>ids.map(i=>{const n=$('cam'+i);return [n.colorWrites,n.labelWrites]});
  const repeats=[];
  const assertFrame=(pg,pv,colors,labels)=>{
    ctx.updateReadout(0);
    assert.deepEqual([bus.pg,bus.pv],[pg,pv]);
    assert.deepEqual(snapshot(),colors.map((color,i)=>[color,labels[i]]));
    const before=count();
    for(let n=0;n<30;n++)ctx.updateReadout(0);
    repeats.push([before,count()]);
  };
  assertFrame(0,1,['PGM','PVW','',''],['PGM','PVW','','']);
  const idle=count()[3];
  ctx.assignCamera(true,0);
  assertFrame(0,0,['PGM','','',''],['PGM/PVW','','','']);
  ctx.assignCamera(true,2);
  assertFrame(0,2,['PGM','','PVW',''],['PGM','','PVW','']);
  ctx.assignCamera(false,2);
  assertFrame(2,2,['','','PGM',''],['','','PGM/PVW','']);
  ctx.assignCamera(false,1);
  assertFrame(1,2,['','PGM','PVW',''],['','PGM','PVW','']);
  assert.deepEqual(count()[3],idle,'unrelated camera stays untouched');
  for(const [before,after] of repeats)assert.deepEqual(after,before,'unchanged camera lamps and text do not need rewriting');
});

test('editing one lyric preference during replay saves only that change onto the restored live style',async()=>{
  const lyrics=read('live-stage/lyric-controls.js'),takes=read('live-stage/takes.js'),editor=read('live-stage/editor.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
  // These are the actual range, replay, style serializer and restore implementations.
  const lyricApi='(()=>{'+part(lyrics,' const families='," document.addEventListener('DOMContentLoaded'")+
    ';return {field,refresh,commit,normalize,get:()=>state}})()';
  const fixture={name:'CAM',choice:'custom',curve:'linear',after:'loop',seconds:4,keys:[{at:0,v:[1,1,1,1,1,1,1]}]};
  const baseline={seconds:4,transition:'mix',lyricLayout:'full',keySrc:0,ledSrc:0,wallSrc:0,opacity:100,place:'stage'};
  const a={text:'#ab4321',font:'sans',spacing:12,strokeWidth:0,align:'left',follow:'off',bottom:8};
  const b={text:'#ff0044',font:'kai',spacing:-3,strokeWidth:7,align:'right',follow:'on',bottom:19};
  for(const [mode,liveStyle,reset] of [['take',a,false],['macro',a,false],['take',null,false],['live',a,false],['take',a,true],['switch',a,false],['switch',a,true]]){
    const dom=()=>({kids:[],classList:{add:noop},append(...nodes){this.kids.push(...nodes)},addEventListener:noop,setAttribute:noop});
    const controls={rangeFrom:{value:2},rangeTo:{value:6}},session={selected:0,bank:[],capture:null,play:null},store=new Map(),broadcasts=[];
    const row={next:[true],me:{mode:'mix',src:[0,0]},fx:[]};
    const take={name:'recorded',start:2,end:6,letters:[],seed:9,
      data:[{...baseline,lyricDetails:b},row,[fixture],{start:2,end:6}],
      events:[{t:2,pg:0,pv:0,level:0,fade:0,values:[],opt:0,settings:1,rig:2,cue:3,look:-1}]};
    if(mode==='switch')take.data[0].place='glacier';
    const original=JSON.stringify(take);session.bank.push(take);
    const cx={window:{ObsSync:{broadcast:flag=>broadcasts.push(flag)}},document:{createElement:dom},J:{metrics:{clear:noop},glyphs:{clear:noop}},
      session,bus:{mode:'manual'},busRig:new Map(),opts:{...baseline,...(liveStyle?{lyricDetails:liveStyle}:{})},baseline,rigs:[fixture],layers:{},
      authored:[],showSeed:0,liveLook:null,macros:[],lineOverrides:new Map(),preparedLevel:-1,audio:{currentTime:mode==='macro'?12:2,ended:false},
      places:{stage:[]},place:'stage',params:{has:()=>false},$:id=>controls[id],BASE_CAMS:1,MAX_CAMS:12,styles:{},DEFAULT_DIRECTOR_RULES:require('../live-stage/schema/live-stage-defaults.js').rules,switchTimes:[4],transitions:{mix:1},fields:[],
      motionNames:{},cameraCurves:{linear:1},mounts:{free:1},limitAxis:v=>v,shotTemplate:()=>fixture,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),
      localStorage:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)},copy:v=>JSON.parse(JSON.stringify(v)),
      notice:noop,playSong:noop,makeShow:noop,reindexCameras:noop,rebuildSources:noop,prepareLetters:noop,syncControls:noop,
      invalidate:noop,release:noop,takeTally:noop,cancelDispatch:noop};
    const control=vm.runInNewContext(lyricApi,cx);
    const api=vm.runInNewContext(part(takes,'function currentPass(','function pickPass(')+part(takes,'function loadLetters(','function takeTally(')+
      part(editor,'const storePrefix=','function applyPack(')+';({playPass,stopPass,persist,restoreConfig,get:()=>opts})',cx);
    cx.window.LiveLyrics={normalize:control.normalize};cx.stopPass=api.stopPass;cx.persist=api.persist;
    const box=dom();control.field(box,'bottom');const slider=box.kids[0].kids[1];
    control.refresh();
    if(mode!=='live'){await api.playPass(mode==='macro');control.refresh();assert.equal(control.get().font,'kai');assert.ok(session.play)}
    let restore;
    if(mode==='switch'){
      cx.stageOutput={requestVenue(to,apply){assert.equal(to,'stage');restore=apply;return true}};
      slider.value=10;slider.oninput();
    }
    if(reset)control.commit(null);else {slider.value=13;slider.oninput()}
    if(mode==='switch'){
      assert.ok(session.play.stopping);assert.equal(store.size,0);
      assert.equal(api.get().lyricDetails.bottom,b.bottom);assert.deepEqual(broadcasts,[]);
      // The verified desk sync persists the restored options, never the outgoing take.
      restore();control.refresh();api.persist();
    }
    assert.equal(session.play,null);assert.equal(JSON.stringify(take),original);
    const expected=control.normalize(reset?null:{...liveStyle,bottom:13});
    assert.equal(JSON.stringify(api.get().lyricDetails),JSON.stringify(expected));assert.deepEqual(broadcasts,mode==='switch'?[]:[true]);
    const saved=JSON.parse(store.get('livepv.switcher.demo.v1.desk'));assert.equal(JSON.stringify(saved.opts.lyricDetails),JSON.stringify(expected));
    delete api.get().lyricDetails;api.restoreConfig();assert.equal(JSON.stringify(api.get().lyricDetails),JSON.stringify(expected));
  }
});

test('Recheck the live native output before entering OBS, without blocking a return',async()=>{
  async function sidecar() {
    let ready,callbacks={},live='chat',duringScan=noop,frames=0,errors=0,stopped=false,quits=0;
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
    const native={sendPGM:()=>errors>3?0:++frames,getStatus:()=>({framesSent:frames,errors,stopped,sourceCopyCompletedSequence:frames})};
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
    return {call,desk,output,paint,gone,events,writes,quits:()=>quits,nativeErrors:(n,stop=true)=>{errors=n;stopped=stop},whenScanned:f=>{duringScan=f}};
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
  // The sidecar can stay alive while the native sender starts reporting errors.
  // Use the same readiness rule at the final write as at the operator's click.
  // One recovered copy error is not a lost output: the sender keeps publishing.
  const blip=await sidecar();await blip.call('startOutput');blip.paint();
  blip.whenScanned(()=>blip.nativeErrors(1,false));
  assert.equal((await blip.call('enter')).error||'','');assert.deepEqual(blip.writes,['stage']);
  for(const errors of [1,4]){
    const n=await sidecar();await n.call('startOutput');n.paint();
    assert.equal((await n.call('state')).obs.output,true);
    n.whenScanned(()=>n.nativeErrors(errors));
    const result=await n.call('enter');
    assert.deepEqual(n.writes,[],'New native errors during scan must not switch PGM');
    assert.equal(result.obs.output,false);assert.match(result.error,/舞台輸出/);
    const r=await sidecar();await r.call('startOutput');r.paint();await r.call('enter');
    assert.deepEqual(r.writes,['stage']);
    r.whenScanned(()=>r.nativeErrors(errors));
    await r.call('return');assert.deepEqual(r.writes,['stage','chat']);
  }
});

test('Live Stage gallery and actual venue menu use the same built-in names in all six languages',()=>{
  // A closed-stage gallery with no application bridge. Image URLs are inert
  // strings in this DOM fixture, and no scene change or playback is possible.
  function dom(){
    const ids=new Map(), handlers=new Map();
    class Text{
      constructor(data,parentElement){this.data=String(data);this.parentElement=parentElement;this.nodeType=3}
      get isConnected(){return true}
      get nextSibling(){const c=this.parentElement.childNodes;return c[c.indexOf(this)+1]||null}
      get textContent(){return this.data}
    }
    class Element{
      constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.attrs=new Map();
        this.dataset={};this.style={};this.hidden=false;this.events=new Map();this.className='';
        this.offsetLeft=0;this.offsetWidth=80;this.clientWidth=400;
        this.classList={contains:k=>this.className.split(' ').includes(k)};
      }
      get isConnected(){return true}
      get id(){return this.getAttribute('id')}
      set id(v){this.setAttribute('id',v);ids.set(v,this)}
      get firstChild(){return this.childNodes[0]||null}
      get nextSibling(){const c=this.parentElement?.childNodes||[];return c[c.indexOf(this)+1]||null}
      get children(){return this.childNodes.filter(n=>n.nodeType===1)}
      get textContent(){return this.childNodes.map(n=>n.textContent).join('')}
      set textContent(s){this.replaceChildren(new Text(s,this))}
      get value(){return this._value??this.getAttribute('value')??''}
      set value(v){this._value=String(v);if(this.tagName==='OPTION')this.setAttribute('value',v)}
      get options(){return this.children}
      get src(){return this.getAttribute('src')??''} set src(v){this.setAttribute('src',v)}
      get title(){return this.getAttribute('title')??''} set title(v){this.setAttribute('title',v)}
      get alt(){return this.getAttribute('alt')??''} set alt(v){this.setAttribute('alt',v)}
      getAttribute(k){return this.attrs.get(k)??null}
      setAttribute(k,v){this.attrs.set(k,String(v))}
      hasAttribute(k){return this.attrs.has(k)}
      removeAttribute(k){this.attrs.delete(k)}
      append(...nodes){for(let n of nodes){if(typeof n==='string')n=new Text(n,this);n.parentElement=this;this.childNodes.push(n)}}
      replaceChildren(...nodes){this.childNodes=[];this.append(...nodes)}
      replaceChild(n,old){const c=this.childNodes;c[c.indexOf(old)]=n;n.parentElement=this;return old}
      after(n){const c=this.parentElement.childNodes;c.splice(c.indexOf(this)+1,0,n);n.parentElement=this.parentElement}
      add(n){this.append(n)}
      addEventListener(k,f){this.events.set(k,f)}
      click(){this.events.get('click')?.({currentTarget:this})}
      // These fixtures contain only the ordinary gallery/menu controls.
      matches(){return false}
      querySelectorAll(){return []}
      querySelector(s){if(s==='span')return this.children.find(n=>n.tagName==='SPAN');return get('fixture-'+s)}
    }
    const body=new Element('body');
    const get=id=>{if(!ids.has(id)){const e=new Element('div');e.id=id;body.append(e)}return ids.get(id)};
    const document={body,documentElement:{},hidden:false,getElementById:get,createElement:tag=>new Element(tag),
      querySelector:()=>null,addEventListener(){}};
    const Event=class{constructor(type,init={}){this.type=type;this.detail=init.detail}};
    const w={addEventListener:(k,f)=>handlers.set(k,f),dispatchEvent:e=>handlers.get(e.type)?.(e)};
    const MutationObserver=class{observe(){}disconnect(){}};
    const Option=function(name,id){const n=new Element('option');n.textContent=name;n.value=id;return n};
    return {get,document,w,MutationObserver,Event,Option};
  }
  const main=dom(),outer=main.get;
  for(const id of ['live-stage-open','stage-page-open'])outer(id).append(main.document.createElement('span'));
  outer('view-live-stage').className='is-active';
  for(const id of ['live-stage-guide','live-stage-stop','stage-intro'])outer(id).hidden=true;
  // The real public I18n API dispatches the same locale event as the full UI.
  vm.runInNewContext(read('public/js/i18n.js'),{window:main.w,CustomEvent:main.Event});
  vm.runInNewContext(read('public/js/live-stage-ui.js'),{window:main.w,document:main.document,MutationObserver:main.MutationObserver});
  const i18n=main.w.I18n,rail=outer('stage-gallery');
  assert.equal(rail.hidden,false);
  const stage=dom(),pick=stage.get;
  const ctx=vm.createContext({window:stage.w,document:stage.document,Option:stage.Option,
    MutationObserver:stage.MutationObserver,location:{search:''},URLSearchParams,CustomEvent:stage.Event,
    $:pick,opts:{place:'tidal'},styles:{auto:{title:'自動'}},ProShow:{catalog:{palette:[]}},
    typeChoices:[],wallChoices:[],lightChoices:[],blendChoices:[]});
  vm.runInContext(read('live-stage/stage-locale.js'),ctx);
  for(const name of ['lang-desk','lang-live','lang-effects','lang-stage'])vm.runInContext(read('live-stage/'+name+'.js'),ctx);
  vm.runInContext(read('live-stage/engine/sets.js'),ctx);
  const desk=read('live-stage/desk.js');
  // Actual field construction (including its real places array); no pref()
  // or other scene-changing handler is executed by the fixture.
  const stingers=read('live-stage/director.js').match(/const cameraStingers=.*?;/)[0];
  const fieldSource=stingers+desk.slice(desk.indexOf('function el('),desk.indexOf('let msgTimer;'))+
    desk.slice(desk.indexOf('const liveFieldKeys='),desk.indexOf('function pref('));
  const controls=vm.runInContext(fieldSource+'\ninitFields();({places,widgets,opts})',ctx);
  const venue=pick('pref-place'), locale=stage.w.StageLocale;
  const expectedIds=Object.keys(controls.places).filter(id=>id!=='tour');
  const galleryIds=()=>rail.children.map(button=>button.children[0].src.match(/\/([^/]+)\.jpg$/)[1]);
  const ids=galleryIds();
  assert.deepEqual(ids.slice().sort(),expectedIds.slice().sort());
  assert.equal(venue.options.length,ids.length+1);
  const select=()=>rail.children.findIndex(b=>b.getAttribute('aria-pressed')==='true');
  const errors=[];
  for(const language of ['zh-TW','en','ja','ko','zh-CN','es','zh-TW']){
    const previous=select();
    locale.set(language);
    i18n.setLocale(language,{persist:false,updateQuery:false});
    assert.equal(select(),previous,'locale change keeps chosen gallery position');
    assert.deepEqual(galleryIds(),ids,'locale does not change IDs/order');
    for(const [index,id] of ids.entries()){
      const button=rail.children[index],menu=venue.options.find(o=>o.value===id);
      assert.ok(menu,id);
      button.click();
      controls.opts.place=id;controls.widgets.place();
      assert.equal(venue.value,id,'the menu still uses the stable ID');
      assert.equal(select(),index);
      assert.equal(outer('stage-monitor-count').textContent,String(index+1).padStart(2,'0')+' / '+ids.length);
      const label=button.children[1].textContent;
      assert.equal(button.title,label);
      assert.equal(outer('stage-scene-name').textContent,label);
      assert.equal(outer('stage-preview').alt,label);
      assert.equal(outer('stage-preview').src,button.children[0].src);
      if(label!==menu.textContent)errors.push(language+' '+id+': '+label+' != '+menu.textContent);
    }
    outer('stage-following').click();assert.equal(select(),0);
    outer('stage-previous').click();assert.equal(select(),ids.length-1);
    assert.equal(i18n.t('stage.scene.unknown-fixture'),'stage.scene.unknown-fixture');
    assert.equal(locale.t('Original name fixture'),'Original name fixture');
  }
  assert.deepEqual(errors,[],'gallery names must match actual venue options');
});

test('Removing a camera keeps the transition motion trigger on its physical camera, never on a shifted PGM',()=>{
  const bank=read('live-stage/bank.js'),dispatchSource=read('live-stage/dispatch.js'),director=read('live-stage/director.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),b?s.indexOf(b,s.indexOf(a)+a.length):undefined);
  const source=[part(dispatchSource,'function cancelDispatch(','function cueOnce('),
    part(director,'function takeover(','function release('),part(director,'function setManualLevel(','function assignCamera('),
    part(bank,'function removeCamera('),';({setManualLevel,removeCamera,cancelDispatch})'].join('\n');
  function setup(pg=8,pv=7) {
    const rigs=Array.from({length:9},(_,i)=>({name:'CAM'+(i+1),trigger:'take'}));
    const bus={mode:'manual',pg,pv,level:0};
    const dispatch={},drives=[],busRig=new Map();
    const q={rigs,bus,dispatch,busRig,editedIndex:6,BASE_CAMS:6,
      layers:{next:[true],fx:[],me:{src:[]}},opts:{keySrc:0,ledSrc:0,wallSrc:0},
      baseline:{keySrc:0,ledSrc:0,wallSrc:0},window:{},FlyDesk:{finish:noop,removedCamera:noop},
      audio:{currentTime:2},dirty:false,clamp:x=>x,invalidate:noop,confirm:()=>true,camLabel:i=>rigs[i].name,notice:noop,
      phase:r=>{drives.push(r.name);return .55;},finishLayers:()=>true,$:()=>({value:'0'}),
      // The canonical full camera-bank refresh clears temporary rigs. This test tracks issued drives, not a claim of motion continuity.
      commitCameras:()=>busRig.clear()};
    const app=vm.runInNewContext(source,q);
    return {app,bus,dispatch,drives,busRig,rigs,set:n=>app.setManualLevel(n),
      del(i,ok=true){q.editedIndex=i;q.confirm=()=>ok;app.removeCamera();}};
  }
  for(const finish of [0,1]){
    const v=setup(),pg=v.rigs[8],pv=v.rigs[7];
    v.set(1/3);assert.deepEqual(v.drives,['CAM8']);assert.equal(v.dispatch.onAir,7);
    v.del(6);assert.equal(v.rigs[v.bus.pg],pg);assert.equal(v.rigs[v.bus.pv],pv);
    const pendingRig=v.rigs[v.dispatch.onAir];assert.deepEqual(v.drives,['CAM8']);
    v.set(finish);assert.equal(v.dispatch.onAir,null);
    if(finish){
      assert.deepEqual(v.drives,['CAM8']);assert.equal(v.rigs[v.bus.pg],pv);
    }else{
      assert.deepEqual(v.drives,['CAM8','CAM8']);assert.equal(v.rigs[v.bus.pg],pg);
      assert.equal(v.busRig.get(v.bus.pv).clock.dir,0);assert.equal(v.busRig.has(v.bus.pg),false);
    }
    assert.equal(pendingRig,pv);
  }
  const exact=setup();exact.set(.4);exact.del(7);assert.equal(exact.dispatch.onAir,null);
  assert.equal(exact.bus.level,0);exact.set(0);assert.deepEqual(exact.drives,['CAM8']);
  const later=setup(0,7);later.set(.4);later.del(8);assert.equal(later.dispatch.onAir,7);
  later.set(0);assert.deepEqual(later.drives,['CAM8','CAM8']);
  const cancel=setup();cancel.set(.4);cancel.del(6,false);
  assert.equal(cancel.rigs.length,9);assert.equal(cancel.dispatch.onAir,7);assert.equal(cancel.bus.level,.4);
  cancel.app.cancelDispatch();assert.equal(cancel.dispatch.onAir,7);cancel.set(0);assert.deepEqual(cancel.drives,['CAM8','CAM8']);
  const idle=setup();idle.del(6);assert.equal(idle.dispatch.onAir,undefined);assert.deepEqual(idle.drives,[]);
});

test('A scheduled Auto return keeps the same rescue half-shot on PGM until the real handoff',()=>{
  const d=read('live-stage/dispatch.js'), f=read('live-stage/fly-desk.js'), m=read('live-stage/mixer.js');
  const dr=read('live-stage/director.js'), desk=read('live-stage/desk.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const pgm=part(m,' const talk=!still',' const index=atShot')+part(m,' const primary=rescue?',' const manual=');
  const ready=part(desk,"on('autoBack',returnControl)",";\n")+';'+f.split('\n').find(l=>l.includes("$('autoBack').textContent="));
  const code=part(d,'function cancelDispatch(','function armCamera(')+part(d,'function dispatchBarBeats','function countProgramFrame')+
    part(dr,'function toggleRescueBust','const program60')+part(dr,'function release(){','function setManualLevel(');
  function setup(how='bar'){
    const els={returnAt:{value:how},autoBack:{}}, api={}, bus={pg:0,mode:'manual'},audio={paused:false,currentTime:.2};
    const dispatch={next:null,due:null},rescueBust={active:false,rig:null},rigs=[{name:'manual CAM 5'},{name:'auto CAM 2'}];
    const scene={meta:{duration:12},beat:.5,zero:0,phrases:[{start:1.75}]},busRig=new Map();
    const fly={state:{},adjust:x=>x,preview:x=>x,reset:noop};
    vm.runInNewContext(`let songSource=scene,track=scene;
      function pose(t){const still=null,view='pro',pgPose=rigs[bus.pg],pvPose=pgPose,base={};${pgm}return pgm.name}
      ${code}
      ${ready}
      Object.assign(api,{pose,after:dispatchTick,cancel:cancelDispatch,rescue:toggleRescueBust,replaceSong(){songSource={};track={...scene}}});
    `,{$:k=>els[k],on:(id,fn)=>els[id].onclick=fn,window:{},audio,bus,dispatch,rescueBust,scene,rigs,busRig,
      FlyDesk:fly,poseFor:r=>r,api,follow:()=>{bus.pg=1},invalidate:noop,resetManualLayers:noop,setMacro:noop,
      rescueBustRig:()=>({name:'fixed rescue'}),notice:noop,atShot:()=>0});
    api.rescue(true);
    return {api,bus,audio,dispatch,rescueBust,els,click:()=>els.autoBack.onclick(),tick:t=>{audio.currentTime=t;api.after(t)}};
  }
  for(const [when,due] of [['beat',.5],['bar',2],['phrase',1.75]]){
    const h=setup(when);h.click();assert.equal(h.dispatch.due,due);assert.equal(h.api.pose(.201),'fixed rescue');
    h.tick(due-.02);assert.equal(h.bus.mode,'manual');assert.equal(h.api.pose(due-.02),'fixed rescue');
    h.tick(due);assert.equal(h.bus.mode,'auto');assert.equal(h.api.pose(due),'auto CAM 2');assert.equal(h.dispatch.due,null);
  }
  for(const type of ['now','paused','alreadyAuto']){
    const h=setup(type==='now'?'now':'bar');if(type==='paused')h.audio.paused=true;if(type==='alreadyAuto')h.bus.mode='auto';
    h.click();assert.equal(h.dispatch.due,null);assert.equal(h.rescueBust.active,false);assert.equal(h.bus.mode,'auto');
  }
  const h=setup();h.click();h.api.cancel();h.tick(3);assert.equal(h.api.pose(3),'fixed rescue');assert.equal(h.bus.mode,'manual');
  const newer=setup();newer.click();const first=newer.rescueBust.rig;newer.api.rescue(false);
  assert.equal(newer.api.pose(.3),'manual CAM 5');newer.api.rescue(true);assert.ok(first!==newer.rescueBust.rig);
  newer.tick(2);assert.equal(newer.rescueBust.active,true);assert.equal(newer.api.pose(2),'fixed rescue');
  const stopped=setup();stopped.click();stopped.audio.paused=true;stopped.audio.currentTime=0;
  stopped.api.after(2.6);assert.equal(stopped.bus.mode,'manual');assert.equal(stopped.rescueBust.active,true);
  stopped.click();assert.equal(stopped.bus.mode,'auto');assert.equal(stopped.rescueBust.active,false);
  const changed=setup();changed.click();changed.api.replaceSong();changed.tick(2);assert.equal(changed.rescueBust.active,true);
  const pauseResume=setup();pauseResume.click();pauseResume.audio.paused=true;pauseResume.tick(1);
  assert.equal(pauseResume.api.pose(1),'fixed rescue');pauseResume.audio.paused=false;pauseResume.tick(2);
  assert.equal(pauseResume.api.pose(2),'auto CAM 2');
  const replaced=setup();replaced.click();replaced.api.rescue(false);replaced.api.rescue(true);
  replaced.els.returnAt.value='beat';replaced.click();replaced.tick(.5);assert.equal(replaced.rescueBust.active,false);
  const plain=setup();plain.api.rescue(false);plain.click();plain.tick(2);assert.equal(plain.bus.mode,'auto');
});

test('AUTO to a captured STILL does not wait for the unrelated preview camera pre-roll',()=>{
  const part=(file,a,b)=>{
    const src=read('live-stage/'+file),i=src.indexOf(a),j=src.indexOf(b,i);
    assert.ok(i>=0&&j>i);return src.slice(i,j);
  };
  const d=(a,b)=>part('director.js',a,b),l=(a,b)=>part('layers.js',a,b);
  const source=d('function takeover(','function release()')+d('function swapBuses(','function assignCamera(')+
    d('function take(auto)','function keyMacro()')+d('function tickBus(now)','// Public Live Stage API')+
    part('dispatch.js','function onAirCamera(','function cueOnce(')+l('function finishLayers(','function resetManualLayers(')+
    l('function routeSubmix(','let snapPreview')+l(' const send=mode=>'," readLayer()\n}");
  function desk({capture=true,interlude=false,frozen=false,trigger='pre'}={}){
    const actions={},bus={mode:'manual',pg:0,pv:1,level:0,frozen},nextRig={trigger,preRoll:5};
    const layers={auxPV:'',auxPG:'',next:[true],preview:'raw',fx:[]},busRig=new Map();
    const stillBus={canvas:{mark:''}},pg={canvas:{mark:'captured A'}},A={canvas:{}},B={canvas:{}};
    const deps={session:{},bus,layers,cacheTallyDom:noop,rigs:[{},nextRig],busRig,dispatch:{},window:{},dirty:false,opts:{seconds:.8},
      audio:{currentTime:10},nowSec:()=>10,phase:()=>.7,invalidate:noop,cancelDispatch:noop,
      FlyDesk:{state:{pending:null,interlude},finish:noop},makeAux:noop,readLayer:noop,notice:noop,
      pg,stillBus,A,B,auxBus:{canvas:{mark:'M/E'}},hasStill:false,
      blit:(out,img)=>{out.canvas.mark=img.mark},on:(key,run)=>{actions[key]=run},
      clamp:n=>Math.max(0,Math.min(1,n)),mix:(a,b,t)=>a+(b-a)*t};
    const api=vm.runInNewContext(source+'\n;({take,tickBus,routeSubmix})',deps);
    if(capture)actions.stillStore();
    function sources(){
      A.canvas.mark='camera '+bus.pg;B.canvas.mark='camera '+bus.pv;
      api.routeSubmix(10,[],true,true);return [A.canvas.mark,B.canvas.mark];
    }
    return {bus,layers,busRig,api,actions,sources,state:deps.FlyDesk.state};
  }
  const a=desk();a.actions.stillPV();assert.deepEqual(a.sources(),['camera 0','captured A']);
  a.api.take(true);
  assert.equal(a.bus.run.start,10);assert.equal(a.busRig.has(1),false,'do not start an unused camera at the button press');
  a.api.tickBus(10.4);assert.ok(a.bus.level>.49&&a.bus.level<.51);
  a.api.tickBus(10.801);assert.equal(a.bus.run,null);assert.equal(a.sources()[0],'captured A');
  for(const mode of ['camera','me','missing','memory','interlude','frozen']){
    const d=desk({capture:mode!=='missing',interlude:mode==='interlude',frozen:mode==='frozen'});
    if(mode==='me')d.actions.subPV();else if(mode!=='camera')d.actions.stillPV();
    // An independently recalled cue is not a plain manual STILL transfer.
    if(mode==='memory')d.state.pending={settings:{seconds:.8}};
    d.api.take(true);assert.equal(d.bus.run.start,15,mode);assert.equal(d.busRig.get(1).clock.dir,1,mode);
  }
  const c=desk();c.actions.stillPV();c.api.take(false);
  assert.equal(c.bus.run,null);assert.equal(c.sources()[0],'captured A','explicit CUT stays immediate');
  const normal=desk({trigger:'song'});normal.actions.stillPV();normal.api.take(true);assert.equal(normal.bus.run.start,10);
});

test('opening lights from a hosted score cannot silently target a different on-air shot',()=>{
  const warning='請先在聲嶼主控台定位到所選鏡頭，再開啟燈控。要調整正在播出的鏡頭，請用導播台的「燈控與演出」。';
  function desk(hosted) {
    const nodes=new Map(),handlers={},marks=new Map(),effects={pauses:0,seeks:0,closes:0,saves:0};
    class Node {
      constructor(){Object.assign(this,{children:[],dataset:{},style:{setProperty(){}},classList:{add(){},toggle(){}}});}
      append(...items){this.children.push(...items);} prepend(...items){this.children.unshift(...items);} get firstChild(){return this.children[0];}
      get options(){return this.children;} replaceChildren(...items){this.children=items;} setAttribute(k,v){this[k]=v;}
      querySelectorAll(){return [];} addEventListener(){} close(){effects.closes++;}
    }
    const $=key=>{if(!nodes.has(key))nodes.set(key,new Node());return nodes.get(key);};
    const plan=[0,5,10].map((start,i)=>({start,end:start+5,id:i}));
    let time=1;
    const audio={paused:true,get currentTime(){return time;},set currentTime(t){effects.seeks++;if(!hosted)time=t;},
      pause(){effects.pauses++;}};
    const ctx={window:{StageHost:{active:hosted}},$,el:()=>new Node(),document:{body:new Node(),addEventListener(){},createElementNS:()=>new Node()},
      on:(id,fn)=>{handlers[id]=fn;},print:(id,value)=>{$(id).textContent=value;},press:noop,fill:noop,
      track:{world:{scene:'arena'},beat:.5,stageName:'Arena'},session:{play:null},plan,audio,view:'pro',
      params:{get:()=>''},places:{},opts:{place:'tour'},quickTweaks:{lessFx:false},
      ArenaLD:{looks:[],accents:[],gobos:[],fans:[],banks:{},supports:()=>true},LiveStageDefaults:{lighting:{palettes:{}}},
      lightChoices:[['auto','Auto']],wallChoices:[['auto','Auto']],typeChoices:[['auto','Auto']],
      VALID_LYRIC_TYPES:new Set(),LiveLighting:{supports:()=>true},LiveVJ:{current:()=> 'off'},
      stageBurstSeconds:()=>1,downstagePorts:{arena:{}},singerLighting:{cue:{}},frameLook:{},fmt:String,
      cuesByTime:marks,schedule:()=>plan,saveScore:()=>{effects.saves++;},paintCues:noop,invalidate:noop,
      nowSec:()=>0,notice:noop,clamp:(v,min,max)=>Math.min(max,Math.max(min,v)),
      atShot:t=>Math.max(0,plan.findLastIndex(s=>s.start<=t)),selectedShot:2};
    vm.runInNewContext(read('live-stage/pro-show.js'),ctx);
    vm.runInNewContext(read('live-stage/show-console.js'),ctx);
    // This fixture uses the normal desk buttons and ProShow.store. The main transport is record-only.
    ctx.window.ShowConsole.init();
    return {ctx,$,handlers,marks,effects,clock:t=>{time=t;},write:()=>{
      ctx.window.ProShow.set('haze',1.25);handlers.ldWrite();
    }};
  }
  const h=desk(true);
  h.handlers.showCue();
  assert.equal(h.effects.closes,0);
  assert.equal(h.$('result').textContent,warning);
  assert.deepEqual(h.effects,{pauses:0,seeks:0,closes:0,saves:0});
  assert.notEqual(h.$('showDesk')['aria-expanded'],'true');
  assert.equal(h.marks.size,0);assert.equal(h.ctx.window.ProShow.active,false);
  // The clock can move after the operator selected a matching row, even without another selection.
  h.ctx.selectedShot=0;h.clock(5);h.handlers.showCue();assert.equal(h.effects.closes,0);
  h.clock(4.99);h.handlers.showCue();assert.equal(h.effects.closes,1);
  assert.equal(h.effects.seeks+h.effects.pauses,0);assert.equal(h.$('showDesk')['aria-expanded'],'true');
  h.write();assert.equal(h.marks.get(0).show.haze,1.25);assert.deepEqual([...h.marks.keys()],[0]);
  // The live console deliberately follows subsequent shot changes; it is not a pinned offline editor.
  h.clock(10);h.write();assert.equal(h.marks.get(10).show.haze,1.25);
  const live=desk(true);live.handlers.showDesk();live.write();assert.equal(live.marks.get(0).show.haze,1.25);
  assert.equal(live.effects.closes+live.effects.pauses+live.effects.seeks,0);
  const standalone=desk(false);standalone.handlers.showCue();standalone.write();
  assert.equal(standalone.effects.pauses,1);assert.equal(standalone.effects.seeks,1);
  assert.equal(standalone.effects.closes,1);assert.equal(standalone.marks.get(10).show.haze,1.25);
  const table={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:x=>Object.assign(table,x)}}});
  assert.equal(table[warning].length,5);
  for(const translated of table[warning]) assert.ok(translated.trim() && translated!==warning);
});

test('Camera denial explains the desktop restriction only for the hosted desk; the slot retains its local image', async () => {
  class Element {
    constructor(tag) { Object.assign(this,{tag,children:[],dataset:{},style:{},classList:{toggle(){}}}); }
    addEventListener() {}
    setAttribute(k,v) { this[k]=v; }
    append(...nodes) { this.children.push(...nodes); for (const node of nodes) node.parentElement=this; }
    add(option) { this.append(option); }
    replaceChildren(...nodes) { this.children=[]; this.append(...nodes); }
  }
  class Video extends Element {}
  class Picture { async decode() {} }
  class Option { constructor(label,value) { this.label=label; this.value=value; } }
  const find=(node,pred)=>pred(node)?node:node.children?.map(child=>find(child,pred)).find(Boolean);
  const simulate=async (active,bridge,error) => {
    const window={StageHost:{active},StageGpu:bridge?{onPlayback(){}}:null,addEventListener(){},dispatchEvent(){}};
    const document={createElement:tag=>tag==='video'?new Video(tag):new Element(tag)};
    let captures=0;
    const navigator={mediaDevices:{
      enumerateDevices:async()=>[],
      getUserMedia:async arg=>{captures++; assert.equal(arg.audio,false); throw Object.assign(new Error('synthetic'),{name:error});},
    }};
    vm.runInNewContext(read('live-stage/desk-media.js'),{window,document,navigator,Option,HTMLVideoElement:Video,
      Image:Picture,CustomEvent:class {},addEventListener(){},URL:{createObjectURL:()=>'blob:synthetic'}});
    const panel=window.DeskMedia.mount(new Element('div'),0);
    const file=find(panel,n=>n.type==='file');
    file.files=[{name:'slide.png',type:'image/png'}]; file.onchange();
    await wait();
    const original=window.DeskMedia.get(0);
    assert.ok(original instanceof Picture);
    const connect=find(panel,n=>n.textContent==='連接');
    find(panel,n=>n.textContent==='攝影機').onclick();
    await connect.onclick();
    assert.equal(captures,1);
    assert.equal(window.DeskMedia.get(0),original);
    assert.equal(connect.disabled,false);
    return find(panel,n=>n.role==='status').textContent;
  };
  const desktop='桌面導播台不開放攝影機權限。可改載入本機圖片或短片。';
  assert.equal(await simulate(true,true,'NotAllowedError'),desktop);
  for (const [active,bridge] of [[false,false],[true,false],[false,true]]) {
    assert.equal(await simulate(active,bridge,'NotAllowedError'),'未取得攝影機授權');
  }
  assert.equal(await simulate(true,true,'NotFoundError'),'找不到攝影機');
  assert.equal(await simulate(true,true,'NotReadableError'),'攝影機無法連接，請檢查裝置');
  const dict={};
  vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:table=>Object.assign(dict,table)}}});
  assert.equal(dict[desktop].length,5);
  assert.ok(dict[desktop].every(s=>typeof s==='string'&&s.trim()&&s!==desktop));
});

test('Replay follows the same last timed event without rescanning a long ordered take every frame',()=>{
  const takes=read('live-stage/takes.js');
  const a=takes.indexOf('function replayRig('),b=takes.indexOf('function stopPass(',a);
  assert.ok(a>=0&&b>a);
  const ctx={session:{},audio:{ended:false},bus:{},macros:[],busRig:new Map(),cancelDispatch:noop,
    reindexCameras:noop,rebuildSources:noop,makeShow:noop};
  const api=vm.runInNewContext('let opts={},layers={},liveLook=null,rigs=[{},{}];'+takes.slice(a,b)+
    'function stopPass(){session.play=null} ;({setReplay})',ctx);
  let reads=0;
  const row=(time,i)=>({get t(){reads++;return time},pg:i%2,pv:(i+1)%2,level:i/9000,look:-1,
    opt:0,settings:1,rig:2,cue:3,values:[0],fade:i%3/2});
  const make=times=>({events:times.map(row),data:[{}, {me:{},next:[true],fx:[{}]}, [{},{}], {start:0,end:999}]});
  const start=(take,delta=0)=>{ctx.session.play={take,from:-10,to:1000,index:-1,delta}};
  function check(t,times){
    api.setReplay(t);
    const expected=Math.max(0,times.findLastIndex(v=>v<=t-ctx.session.play.delta+.0005));
    assert.equal(ctx.session.play.index,expected);
    assert.equal(ctx.bus.pg,expected%2);assert.equal(ctx.bus.level,expected/9000);
  }
  const dense=Array.from({length:3600},(_,i)=>i/30),take=make(dense);
  start(take);reads=0;
  for(let i=0;i<180;i++)check(i/60,dense);
  assert.ok(reads<dense.length*4,'ordered timestamps should be checked once, not once per frame');
  for(const t of [40,2,96,119.9665,-1,0])check(t,dense);
  assert.equal(Object.hasOwn(take,'eventLookup'),false);
  // Stored versions can contain ties or a slightly backwards timestamp.
  // Choosing/branching creates a new version; never normalize a stored event.
  let times=[1,2,2,3];const old=make(times);start(old,5);
  for(const t of [5,6,6.9994,6.9996,7,8,6,7])check(t,times);
  times=[1,3,2,4];old.events=make(times).events;
  for(const t of [9,8,8.5,6,7])check(t,times);
  times.push(1.5);old.events.push(row(1.5,4));check(7,times);
  const appended=[1,2,3,4],grew=make(appended);start(grew);check(3,appended);
  appended.push(1.5);grew.events.push(row(1.5,4));check(2,appended);
  const legacy=[1,NaN,3],legacyTake=make(legacy);start(legacyTake);
  for(const t of [-1,2,5,NaN])check(t,legacy);
  // A fresh run of the same take and a natural end do not share a playback index.
  start(take);check(3,dense);api.setReplay(1002);assert.equal(ctx.session.play,null);
});

test('Sing-along captions measure only the active word boundaries without moving the highlight',()=>{
  const row={text:'AV あAV!!字',start:1,end:3,words:[
    {text:'AV',start:0,duration:400},{text:'あ',start:300,duration:400},{text:'AV',start:650,duration:150},
    {text:'?',start:760,duration:0},{text:'字',start:840,duration:140}
  ]};
  const words=row.words, bounds=[[0,2],[3,4],[4,6],[6,7],[8,9]]; // '?' falls back to the preceding end.
  const style={follow:'on',align:'center',bottom:8,subSize:100,spacing:0,shade:0};
  const track={phrases:[row],meta:{duration:10}},world={scene:'arena'};
  const clamp=n=>Math.max(0,Math.min(1,n));
  const box=vm.createContext({W:1920,H:1080,track,world,clamp,smooth:()=>1,pv:{debugLastDrawn:()=>null},
    J:{contrast:()=>5},LiveLyrics:{state:style,font:(_weight,size)=>size+'px sans-serif',colour:k=>k,
      outlineWidth:()=>2,outlineColour:()=> 'edge'}});
  vm.runInContext(read('live-stage/engine/caption.js'),box);
  let measured,rects,fills;
  // Include a kerning pair, mixed glyph widths, changed font/spacing and the maximum-width squeeze.
  const width=(s,font,spacing)=>(Array.from(s).reduce((n,c)=>n+(c.charCodeAt(0)>127?1.2:.65),0)
    -.13*(s.match(/AV/g)||[]).length)*parseFloat(font)+Array.from(s).length*parseFloat(spacing);
  const ctx=new Proxy({measureText(s){measured.push(s);return {width:width(s,this.font,this.letterSpacing)}},
    rect(...args){rects.push(args)},fillText(...args){fills.push([this.fillStyle,...args])}},
    {get:(o,k)=>k in o?o[k]:noop});
  function frame(t,follow){
    measured=[];rects=[];fills=[];box.typeset(t,{side:1},ctx,'single',{type:'sub'});
    const white=world.scene==='studio',px=(white?43:47)*style.subSize/100,pad=7,y=white?1003:998;
    const metric=s=>width(s,px+'px',((white?2:3)+px*style.spacing/100)+'px');
    const full=metric(row.text),w=Math.min(full,white?1590:1630),ms=(t-row.start)*1000;
    const left=style.align==='left'?145:style.align==='right'?1775-w:(1920-w)/2;
    const i=words.findLastIndex(s=>ms>s.start);
    let count=0;
    if(!row.words.length)count=full*clamp((t-row.start)/(row.end-row.start));
    else if(i>=0){const [a,b]=bounds[i].map(n=>metric(row.text.slice(0,n)));
      count=a+(b-a)*clamp((ms-words[i].start)/Math.max(1,words[i].duration))}
    const frac=clamp(count/Math.max(1,full)),show=follow&&count>0;
    assert.deepEqual(rects,show?[[left-pad,y-1.25*px-pad,pad+w*frac+(frac===1?pad:0),px*1.9+2*pad]]:[]);
    assert.deepEqual(fills.map(a=>a[0]),show?['text','progress']:['text']);
    for(const fill of fills)assert.deepEqual(fill.slice(1),[row.text,left,y,w]);
    assert.deepEqual(measured,[row.text,...(follow&&row.words.length&&i>=0?bounds[i].map(n=>row.text.slice(0,n)):[])]);
  }
  for(const [scene,align,size,spacing] of [['arena','center',100,0],['studio','right',180,11],['arena','left',700,14]]){
    Object.assign(style,{align,subSize:size,spacing});world.scene=scene;
    for(const t of [1,1.1,1.375,1.7,1.8,2.2,1.03,.97,1.84,2.8])frame(t,true);
  }
  row.words=[];frame(1.75,true);row.words=words;
  style.follow='off';frame(2,false);style.follow='auto';world.scene='studio';frame(2,false);
  style.progress='highlight';frame(2,true);
});

test('Deleting numbered cameras cannot make timeline undo, redo or paste target a different physical camera',()=>{
  function source(file,a,b){
    const s=read('live-stage/'+file+'.js'),i=s.indexOf(a),j=b?s.indexOf(b,i):-1;
    assert.ok(i>=0&&(!b||j>i));return s.slice(i,j<0?undefined:j);
  }
  function desk(){
    const store=new Map(),buttons=new Map(),ui=new Map();
    const c={store,buttons,ui,camLabel:i=>c.rigs[i].name,rigs:'123456789'.split('').map(name=>({name})),channels:[0,1,2,3,4,5,6,7,8],
      bus:{pg:0,pv:1,autoSrc:0},opts:{keySrc:0,ledSrc:0,wallSrc:0},baseline:{keySrc:0,ledSrc:0,wallSrc:0},
      layers:{fx:[],me:{src:[]}},busRig:new Map(),BASE_CAMS:6,sourceShots:{starts:[0,3]},
      audio:{currentTime:1,pause:noop},track:{meta:{title:'A'}},params:{has:()=>false},cueKey:'test-song',
      session:{},duration:6,controls:{},panel:{showModal:noop},atShot:()=>0,cam:7,allow:true,
      on:(k,fn)=>buttons.set(k,fn),$:(k)=>{if(!ui.has(k))ui.set(k,{close:noop});return ui.get(k)},
      localStorage:{setItem:(k,v)=>store.set(k,v)},confirm:()=>c.allow,copy:v=>JSON.parse(JSON.stringify(v)),
      reindexCameras:()=>c.channels.splice(0,c.channels.length,...c.rigs.map((_,i)=>i)),
      schedule:()=>[{start:0,end:3},{start:3,end:6}],clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),fmt:String};
    for(const k of ['notice','rebuildSources','cancelDispatch','syncControls','invalidate','syncMap','saveCuts','release','render',
      'seek','center','info','tab','scale','press','print','timelineMonitor'])c[k]=()=>{};
    vm.runInNewContext(
      'let cuesByTime=new Map(),cues=[[0,"first"],[3,"next"]],showSeed=1,index=0,undo=[],redo=[],clipboard=null,anchor=null,'+
      'editedIndex=6,editedStarts,plan=schedule(),followTime,loop=false,snap=true,zoom;'+
      'const shot=()=>({...plan[index],cueEdit:cuesByTime.get(0)}),captureShot=()=>({cam}),locked=()=>false,distance=s=>s.end-s.start;'+
      source('timeline',' function capture(){',' // Read the effective')+source('timeline',' function copyShot()',' // The waveform')+source('timeline',' function update(change',' function assign(')+
      source('timeline'," on('timeline',",' new ResizeObserver')+
      source('score','function remapShowCams(','const macros=')+source('score','function saveScore()','function editFor(')+
      source('show','function rebuildShots(){','function rerollShow(')+source('bank','function commitCameras(','function saveCamera()')+
      source('bank','function removeCamera(){')+
      '\nfunction mark(edit){const before=capture();if(edit)cuesByTime.set(0,edit);else cuesByTime.delete(0);rebuildShots();record(before)}'+
      '\nfunction back(){history(undo,redo)} function forward(){history(redo,undo)}'+
      '\nfunction remove(i){editedIndex=i;removeCamera()} function saveWithoutRemoval(){commitCameras()}'+
      '\nfunction copied(){return clipboard?.cam??null}',c);
    const open=()=>buttons.get('timeline')(),stored=()=>JSON.parse(store.get('test-song')||'[]');
    open();return {c,open,stored};
  }
  // The original CAM8 is index 7; after CAM7 is removed, index 7 is physically CAM9.
  for(const cam of [6,7]){
    const {c,open,stored}=desk();c.mark({cam});c.back();c.cam=cam;c.copyShot();
    c.remove(6);open();assert.equal(c.rigs[7].name,'9');
    c.forward();assert.deepEqual(stored(),[],'redo must not write the deleted/reassigned camera number');
    c.pasteShot();assert.deepEqual(stored(),[]);assert.equal(c.copied(),null);
    c.mark({cam:7});c.back();c.forward();assert.equal(stored()[0][1].cam,7,'a new CAM9 edit remains valid');
  }
  // A locked shot can hide the stale reference in the settings restored by Unlock.
  const nested=desk();nested.c.mark({cam:1,locked:true,lockedOriginal:{cam:7}});nested.c.back();
  nested.c.cam=1;nested.c.copyShot();nested.c.remove(6);nested.open();nested.c.forward();
  assert.deepEqual(nested.stored(),[]);assert.equal(nested.c.copied(),1,'unrelated clipboard survives');
  // Keep the most recent contiguous safe undo steps after an older affected entry.
  const hist=desk();hist.c.mark({cam:7});hist.c.mark({cam:2});hist.c.mark({cam:3});hist.c.remove(6);hist.open();
  hist.c.back();assert.equal(hist.stored()[0][1].cam,2);hist.c.back();assert.equal(hist.stored()[0][1].cam,2);
  for(const mode of ['unrelated','cancel','save']){
    const {c,open,stored}=desk();const cam=mode==='unrelated'?1:7;
    c.cam=cam;c.mark({cam});c.back();c.copyShot();
    if(mode==='save')c.saveWithoutRemoval();else{c.allow=mode!=='cancel';c.remove(6)}
    open();c.forward();assert.equal(stored()[0][1].cam,cam);assert.equal(c.copied(),cam);
    c.mark(null);c.pasteShot();assert.equal(stored()[0][1].cam,cam);
  }
});

test('A fresh full-body fit socket must still belong to the VTS window that owns the saved pose',async t=>{
  const {create}=require('../live-stage/integrations/host/recovery.cjs');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'es-framing-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  // The real fit, capture, protected move and durable journal; the VTS
  // process, window identities and fresh authenticated sockets are inert.
  const original={size:-78,positionX:.5,positionY:-1,rotation:0};
  async function run(kind){
    const filename=path.join(dir,kind);let instance='A',known=true,model='same-model',position={...original},connections=0,checks=0,samples=0;
    const writes=[],trace=[];
    const guard=create({filename,seal:s=>Buffer.from(s),unseal:b=>b.toString(),canBegin:()=>true,
      instance(){
        checks++;trace.push('identity:'+instance+':'+known);
        if(!known&&kind==='unknown-error')throw Error('無法識別原本的 VTS 視窗。');
        return known?instance:null;
      },
      resetWindow(){throw Error('fit does not own a restore request')},pause:noop,
      withApi:async fn=>{
        const conn=++connections;
        if(conn===2){
          if(kind==='restart')instance='B';
          if(kind.startsWith('unknown'))known=false;
          if(kind==='other-model')model='different-model';
        }
        // Like the real adapter, every withApi connects once and all
        // requests inside it use that same socket, with no auto-reconnect.
        const socket=instance;trace.push('socket:'+socket);
        return fn(async(type,data)=>{
          trace.push(type+':'+socket);
          if(type==='CurrentModelRequest'){
            const result={modelLoaded:true,modelID:model,modelPosition:position};
            if(conn===2&&kind==='restart-during-read'){
              await Promise.resolve();
              instance='B'; // the last reply can already be queued
            }
            return result
          }
          assert.equal(type,'MoveModelRequest');
          writes.push({socket,data});position={...position,...data};
        })
      }
    });
    let result,error;
    try{
      result=await fit({guard,sample:async()=>++samples<=2
        ?{left:.4,right:.6,top:0,bottom:1}:{left:.4,right:.6,top:.07,bottom:.94},
        cancelled:()=>false,status:noop,wait:noop,refit:true});
    }catch(e){error=e}
    assert.equal(guard.pending(),true);
    const saved=JSON.parse(fs.readFileSync(filename,'utf8'));
    assert.deepEqual(saved,{id:'same-model',position:{positionX:.5,positionY:-1,size:-78,rotation:0},instance:'A'});
    return {result,error,writes,trace,checks,connections,samples};
  }
  // Both fresh authentication on a new process (same model ID) and a
  // delayed first CurrentModel response must not authorize any movement.
  for(const kind of ['restart','restart-during-read','unknown-null','unknown-error']){
    const result=await run(kind);
    assert.deepEqual(result.writes,[],kind);
    assert.match(result.error?.message||'',/VTS/,kind);
    assert.equal(result.samples,1);assert.equal(result.connections,2);
    assert.equal(result.checks,4,'only one added identity check per fit');
    assert.ok(result.trace.at(-1).startsWith('identity:'));
  }
  const other=await run('other-model');
  assert.deepEqual(other.writes,[]);assert.match(other.error.message,/模型已切換/);
  const normal=await run('same-process');
  assert.equal(normal.result,true);assert.equal(normal.error,undefined);
  assert.equal(normal.writes.length,2);assert.ok(normal.writes.every(v=>v.socket==='A'));
  assert.equal(normal.checks,4);assert.equal(normal.connections,2);assert.equal(normal.samples,3);
});

test('Fixed Stage quality change rechecks an existing saved VTS window after opening the pose API',async t=>{
  const {create}=require('../live-stage/integrations/host/recovery.cjs');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'es-framing-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const original={positionX:.5,positionY:-1,size:-78,rotation:0};
  async function fixture(kind){
    const filename=path.join(dir,kind);let instance='A',known=true,model='same-model',
      connections=0,checks=0,nativeOwner='',resizes=[],restores=0;
    const trace=[],nodes=new Map(),handlers=new Map();
    const guard=create({filename,seal:s=>Buffer.from(s),unseal:b=>b.toString(),canBegin:()=>!nativeOwner,
      instance(){
        checks++;trace.push('identity:'+instance+':'+known);
        if(!known&&kind==='unknown-error')throw Error('無法識別原本的 VTS 視窗。');
        return known?instance:null
      },
      resetWindow(){restores++;throw Error('No automatic restore in a rejected preset capture')},pause:noop,
      withApi:async fn=>{
        const conn=++connections;
        if(conn===2){
          if(kind==='restart')instance='B';
          if(kind.startsWith('unknown'))known=false;
          if(kind==='other-model')model='different-model';
        }
        const socket=instance;trace.push('socket:'+socket);
        const result=await fn(async(type)=>{
          assert.equal(type,'CurrentModelRequest');trace.push(type+':'+socket);
          return {modelLoaded:true,modelID:model,modelPosition:{...original}}
        });
        if(conn===2&&kind==='restart-after-read'){
          // The read returned from the original connection; a process
          // replacement before the wrapper resolves still retires its use.
          await Promise.resolve();instance='B';
        }
        return result
      }
    });
    const desktop=Object.assign(new EventEmitter(),{isDestroyed:()=>false,close:noop});
    const frame={url:'http://localhost:17420/index.html?host=1'};
    desktop.webContents=Object.assign(new EventEmitter(),{mainFrame:frame,getURL:()=>frame.url,isDestroyed:()=>false,send:noop});
    const emitter=Object.assign(new EventEmitter(),{handle:(channel,fn)=>handlers.set(channel,fn),removeHandler:noop});
    const event={sender:desktop.webContents,senderFrame:frame};
    class Role{
      constructor(){this.enabled=true;this.authorized=true;this.view={mode:'show'};this.revision=0}
      state(){return {enabled:true,authorized:true,naturalChat:true}}
      live(){return true}
      receive(){} release(){} stop(){this.closed=true}
    }
    const deps={
      electron:{utilityProcess:{fork:()=>{
        const child=Object.assign(new EventEmitter(),{postMessage:data=>queueMicrotask(()=>{
          // Real control-main invokes its resize worker after capture; this
          // inert worker observes which current instance it would receive.
          assert.notEqual(data.choice,'original');resizes.push({choice:data.choice,instance});
          nativeOwner=instance;trace.push('adjust:'+instance+':'+data.choice);
          child.emit('message',{ok:true});child.emit('exit',0)
        })});return child
      }}},
      'node:fs':{existsSync:()=>!!nativeOwner},'node:path':path,
      '../spout/paths.cjs':{stateDir:'synthetic'},'../spout/quality.cjs':{
        hasBackup:()=>nativeOwner===instance,readAuto:()=>false,saveAuto:noop,presets:['1440','2160','original'],backup:'synthetic',
      },
      './role-stability.cjs':{RoleStability:Role,settings:noop},'./recovery.cjs':{desktop:()=>guard},
      '../obs/desk.cjs':{ObsDesk:class{state(){return {scenes:[]}} disconnect(){}}},
      './full-body.cjs':{sampler:()=>({receive:noop}),fit:async()=>{throw Error('Fixed preset should not move the model')}}
    };
    const req=Object.assign(n=>deps[n],{resolve:n=>n}),mod={exports:{}};
    vm.runInNewContext(host('control-main.cjs'),{module:mod,process:{env:{}},require:req,URL,setTimeout,clearTimeout,console});
    mod.exports({ipcMain:emitter,app:{isPackaged:false},desk:desktop,site:'http://localhost:17420',output:()=>null});
    const call=(key,value)=>handlers.get('stage-controls')(event,key,value);
    const by=id=>{if(!nodes.has(id))nodes.set(id,{id,hidden:true,open:false,dataset:{},options:[],textContent:'',
      classList:{toggle:noop},setAttribute:noop,showModal(){this.open=true},close(){this.open=false;this.onclose?.()}});
      return nodes.get(id)};
    by('vtsQuality').options=['original','1440','2160'].map(x=>({value:x,textContent:x}));
    const window=Object.assign(new EventTarget(),{ready:true,StageHost:{active:true,audio:{paused:false}},
      StageGpu:{control:call},PerformerSource:{getState:()=>({mode:'spout',ready:true,received:10,frameAgeMs:0,srcW:1280,srcH:1920}),setStageStability:noop}});
    const ctx={window,document:{body:{dataset:{}},getElementById:by},location:{origin:'http://127.0.0.1:17420'},
      sessionStorage:{getItem:k=>k==='live-stage.setup-in-window'?'done':null,setItem:noop},localStorage:{getItem:()=>null},
      setInterval:noop,clearInterval:noop,console};
    vm.runInNewContext(host('stage-controls.js'),ctx);await wait();
    await window.StageControls.allowVtsChanges();
    vm.runInNewContext(read('live-stage/live-settings.js'),ctx);
    by('liveSettings').onclick();
    async function select(choice){
      by('vtsQuality').onchange({target:{value:choice}});
      assert.ok(by('liveConsent').open);
      assert.match(by('liveConsentTitle').textContent,new RegExp(choice));
      by('liveConsentApply').onclick();await wait();await wait()
    }
    await select('1440');assert.deepEqual(resizes,[{choice:'1440',instance:'A'}]);
    const before=fs.readFileSync(filename,'utf8');
    assert.deepEqual(JSON.parse(before),{id:'same-model',position:original,instance:'A'});
    await select('2160');
    return {resizes,trace,checks:()=>checks,connections:()=>connections,error:()=>by('liveError').textContent,
      pose:()=>fs.readFileSync(filename,'utf8'),before,restores:()=>restores,
      recoverRead(){known=true;model='same-model'},select};
  }
  for(const kind of ['restart','restart-after-read','unknown-null','unknown-error','other-model']){
    const f=await fixture(kind);
    assert.deepEqual(f.resizes,[{choice:'1440',instance:'A'}],kind+' may not authorize a second fixed resize');
    assert.match(f.error(),kind==='other-model'?/模型|角色已切換/:/VTS/,kind);
    assert.equal(f.connections(),2);assert.equal(f.restores(),0);
    assert.equal(f.pose(),f.before,'original journal bytes must remain intact');
    if(kind.startsWith('unknown')||kind==='other-model'){
      f.recoverRead();await f.select('2160');
      assert.deepEqual(f.resizes,[{choice:'1440',instance:'A'},{choice:'2160',instance:'A'}]);
      assert.equal(f.pose(),f.before);assert.equal(f.error(),'');
    }
  }
  const same=await fixture('same-process');
  assert.deepEqual(same.resizes,[{choice:'1440',instance:'A'},{choice:'2160',instance:'A'}]);
  assert.equal(same.checks(),4,'one identity before and after each connected capture only');
  assert.equal(same.connections(),2);assert.equal(same.restores(),0);assert.equal(same.pose(),same.before);assert.equal(same.error(),'');
});

test('Stage vertical projection keeps complete visible text clusters and accents the matching Unicode cells',()=>{
  function fixture(segment=true){
  const source=read('live-stage/space.js'),walls=read('live-stage/wall.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const draw=[],brushes=[],maps=[],groups=[],shared=[];
  let atlasPaints=0,weatherCalls=0,segments=0,constructs=0;
  const vector=()=>({x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z});return this},applyQuaternion(){return this}});
  class Group{constructor(){this.visible=true;this.children=[];groups.push(this)}add(node){this.children.push(node)}}
  class Mesh{constructor(_g,material){this.material=material;this.visible=true;this.position=vector();this.scale=vector();this.quaternion={copy:noop}}rotateY(){}}
  const T={Group,Mesh,PlaneGeometry:class{},MeshBasicMaterial:class{constructor(opts){Object.assign(this,opts)}}};
  const root=new Group(),style={accent:'#aabbcc',text:'#112233',spacing:0};
  const paper=(w,h)=>{
    const brush={canvas:{width:w,height:h},clearRect(){atlasPaints++},
      save:noop,restore:noop,beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop,translate:noop,rotate:noop,fillRect:noop,
      fillText(text,x,y,maxWidth){draw.push({text,x,y,maxWidth,font:this.font,fill:this.fillStyle})}};
    brushes.push(brush);return brush
  };
  const texture=canvas=>{const m={canvas,needsUpdate:false};maps.push(m);return m};
  const state={hidden:false};
  const lettering={round:{visible:false},tail:{visible:false}},headline={mark:{visible:false}};
  const IntlStub=segment?{Segmenter:class{constructor(...args){constructs++;this.native=new Intl.Segmenter(...args)}segment(text){segments++;return this.native.segment(text)}}}:{};
  const ctx={Intl:IntlStub,T,root,lettering,headline,frameLook:null,LiveLyrics:{state:style,revision:1,font:(weight,size,face)=>weight+' '+size+'px '+face},
    paper,texture,reusable:shared,stageWeather:()=>()=>{weatherCalls++},lens:{quaternion:{}},
    resolveSafeBillboard:()=>({x:0,baseY:0,depth:1,size:1,w:.45,h:1,side:1}),PI:Math.PI,smooth:()=>1,
    stageLyricsHidden:()=>state.hidden};
  const src=part(source,'const spatialChoices=','// Shared stage spatial geometry')+
    part(source,'function stageProjection(','// Coordinates were measured')+
    part(walls,'function stageTypography(a,t){',' if(spatialLetters.has(look.type))return;')+
    ' if(spatialLetters.has(look.type))return;throw Error("unexpected non-spatial fixture");}\nlettering.project=stageProjection(root);stageTypography';
  const render=vm.runInNewContext(src,ctx);
  const drawLine=(text,focus='',patch={})=>{
    draw.length=0;
    ctx.frameLook={type:'columnText',active:true,spatial:true,line:{text},focus,alpha:1,u:.5,mixing:0,...patch};
    render({y:1},0);return draw.map(row=>({...row}))
  };
  return {drawLine,style,state,ctx,ink:()=>groups[1],stats:()=>({atlasPaints,weatherCalls,segments,constructs,textures:maps.length})}
  }
  const live=fixture(),{drawLine,style}=live;
  const labels=rows=>rows.map(row=>row.text);
  const accent=rows=>rows.filter(row=>row.fill===style.accent).map(row=>row.text);
  const kana=drawLine('舞台からキャラ登場','キャラ');
  const smallIndex=kana.findIndex(row=>row.text==='ャ');
  const prefix=kana.findIndex(row=>row.text==='キ');
  const voiced=drawLine('海ガラス','ガ');
  const emoji=drawLine('海🌊灯る','灯る');
  assert.deepEqual(labels(voiced),['海','ガ','ラ','ス'],'the base and its combining dakuten must use the same cell');
  assert.deepEqual(accent(voiced),['ガ']);
  assert.deepEqual(labels(emoji),['海','🌊','灯','る']);
  assert.deepEqual(accent(emoji),['灯','る'],'focus after a surrogate pair must emphasize both intended characters only');
  // Small kana are distinct Japanese typesetting cells, rather than one
  // glyph cluster. Adjacent columns may still be a line-breaking design
  // decision; the case is recorded above, separate from actual corruption.
  assert.equal(prefix>=0&&smallIndex===prefix+1,true);
  // Small kana remain distinct cells in reading order, rather than being
  // collapsed to a single Unicode glyph. Column-break policy can evolve
  // independently of this regression.
  assert.deepEqual(labels(kana),Array.from('舞台からキャラ登場'));
  assert.deepEqual(accent(kana),['キ','ャ','ラ']);
  assert.ok(kana[0].x>kana.at(-1).x);
  const ordinary=drawLine('甲乙 丙 丁','乙丙');
  assert.deepEqual(labels(ordinary),['甲','乙','丙','丁']);
  assert.deepEqual(ordinary.map(r=>[r.x,r.y,r.maxWidth]),[[288,213.86,286],[288,499.86,286],[288,785.8599999999999,286],[288,1071.86,286]]);
  assert.deepEqual(accent(ordinary),['乙','丙']);
  assert.deepEqual(labels(drawLine('ABC DEF','DEF')),['D','E','F']);
  assert.deepEqual(accent(drawLine('ABC DEF','DEF',{unused:true})),[],'same cached projection requires no extra Canvas draw');
  assert.deepEqual(accent(drawLine('海 海灯海灯','海灯')),['海','灯'],'existing first exact match over retained non-space text');
  assert.deepEqual(accent(drawLine('海灯海灯','')),[]);
  assert.deepEqual(accent(drawLine('海灯海灯','不存在')),[]);
  const unicode=drawLine('海👩🏽‍💻灯る','👩🏽‍💻灯');
  assert.deepEqual(labels(unicode),['海','👩🏽‍💻','灯','る']);
  assert.deepEqual(accent(unicode),['👩🏽‍💻','灯']);
  const variant=drawLine('葛󠄀海🇯🇵','葛󠄀');
  assert.deepEqual(labels(variant),['葛󠄀','海','🇯🇵']);
  assert.deepEqual(accent(variant),['葛󠄀']);
  // A focus that touches only part of a display grapheme still styles
  // that entire visible cell; it must not style its neighbour.
  assert.deepEqual(accent(drawLine('海ガラス','゙')),['ガ']);
  const caches=fixture();
  caches.drawLine('海🌊灯る','灯る');const initial=caches.stats();
  assert.equal(initial.segments,1);assert.equal(initial.constructs,1);assert.equal(initial.textures,1);
  for(let n=0;n<60;n++)assert.deepEqual(caches.drawLine('海🌊灯る','灯る',{u:n/60}),[]);
  assert.equal(caches.stats().atlasPaints,initial.atlasPaints);assert.equal(caches.stats().segments,1);
  assert.deepEqual(accent(caches.drawLine('海🌊灯る','海')),['海']);
  assert.equal(caches.stats().segments,1);assert.equal(caches.stats().atlasPaints,initial.atlasPaints+1);
  caches.ctx.LiveLyrics.revision++;caches.drawLine('海🌊灯る','海');
  assert.equal(caches.stats().segments,1);assert.equal(caches.stats().atlasPaints,initial.atlasPaints+2);
  caches.drawLine('海🌊灯る','海',{active:false});assert.equal(caches.ink().visible,false);
  assert.equal(caches.stats().segments,1);
  assert.deepEqual(labels(caches.drawLine('海|灯','灯')),['海','|','灯']);
  assert.deepEqual(labels(caches.drawLine('海','灯|灯')),['海'],'different text/focus pairs with old concatenated key are not the same sheet');
  assert.equal(caches.stats().segments,3);assert.equal(caches.stats().textures,1);
  // Older engines with no Segmenter retain original code-point layout
  // while sharing UTF-16 focus coordinates. No grapheme guarantee there.
  const old=fixture(false);
  assert.deepEqual(labels(old.drawLine('海ガラス','ガ')),['海','カ','゙','ラ','ス']);
  const oldEmoji=old.drawLine('海🌊灯る','灯る');
  assert.deepEqual(labels(oldEmoji),['海','🌊','灯','る']);
  assert.deepEqual(accent(oldEmoji),['灯','る']);assert.equal(old.stats().segments,0);
});

test('Hosted shortcut rows and blocked key presses explain their restriction without changing the recording or player commands',()=>{
 const desk=read('live-stage/desk.js'),html=read('live-stage/index.html'),control=read('live-stage/control.js'),hotkeys=read('live-stage/hotkeys.js');
 const dispatch=read('live-stage/dispatch.js'),takes=read('live-stage/takes.js'),client=host('client.js');
 const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
 const unavailable='主控同步時不可用',hint='主控同步模式下，此快捷鍵不可用。請使用導播台或主控台上的對應操作。';
 assert.match(desk,/initScore\(\);initPlayer\(\);initDispatch\(\);initLayers\(\);initTakes\(\)/);
 function setup(hosted){
   const nodes=new Map(),windowEvents=new Map(),calls=[],notices=[],writes=[],attributes=new Map();
   const make=(tag,text='',cls='')=>{
     let content=text||'';const events=new Map(),children=[];
     const n={tag,className:cls,value:'',dataset:{},style:{},children,classList:{add:noop,remove:noop,toggle:noop},hidden:false,disabled:false,open:false,
       get textContent(){return content+children.map(x=>x.textContent??String(x)).join('')},
       set textContent(v){content=String(v);children.length=0},
       get childElementCount(){return children.length},setAttribute(k,v){attributes.set(n.id+':'+k,v)},focus:noop,
       append(...items){for(const x of items)children.push(...(x.tag==='#fragment'?x.children:[x]))},
       replaceChildren(...items){children.length=0;content='';n.append(...items)},
       addEventListener(k,fn){events.set(k,fn)},dispatch(k,e){events.get(k)?.(e)},
       showModal(){n.open=true},close(){n.open=false;n.dispatch('close')},
       querySelector(sel){return children.find(c=>c.className===sel.slice(1))},
       click(){if(!n.disabled&&!n.hidden)n.onclick?.()}};
       let id;Object.defineProperty(n,'id',{get(){return id},set(v){id=v;nodes.set(v,n)}});
     return n
   };
   const $=id=>{if(!nodes.has(id)){const node=make('div');node.id=id;const tag=html.match(new RegExp('<[^>]+id="'+id+'"[^>]*>'))?.[0]||'';
      node.hidden=/\shidden(?:\s|=|>)/.test(tag);node.disabled=/\sdisabled(?:\s|=|>)/.test(tag)}return nodes.get(id)};
   $('recordTab').dataset.work='memoryWork';
   const window={ready:true,innerWidth:1200,innerHeight:800,StageHost:hosted?{active:true}:undefined,
       addEventListener:(k,fn)=>windowEvents.set(k,fn),
       ProShow:{catalog:new Proxy({},{get:()=>[]}),titles:{},rate:{},arenaKeys:[]}};
   const document={body:make('body'),addEventListener:noop,dispatchEvent:noop,
     createDocumentFragment:()=>make('#fragment'),
     querySelector:sel=>sel==='dialog[open]'?[...nodes.values()].find(n=>n.tag==='dialog'&&n.open):null,
     querySelectorAll:sel=>sel==='[data-work]'?[$('recordTab')]:[]};
   const ctx={cancelPendingReplay:noop,window,document,$,el:make,on:(id,fn)=>{$(id).onclick=fn},print:(id,v)=>{$(id).textContent=v},press:noop,
     localStorage:{getItem:k=>k==='livepv.switcher.bindings.2'?JSON.stringify({mute:'F8'}):null,setItem:(...v)=>writes.push(v)},
     transitions:{},ProCamera:{all:()=>[]},view:'pro',Event,EventTarget,performance:{now:()=>1000},MutationObserver:class{observe(){}},
     track:{meta:{duration:20,filename:'silent-fixture'},hooks:[]},params:{get:()=>null},fmt:String,
     addEventListener:noop,playPause:()=>calls.push('play'),fullscreen:()=>calls.push('fullscreen'),playSong:noop,
     bindHostSeek:noop,paintPlayer:noop,drawWave:noop,fail:noop,invalidate:noop,notice:s=>notices.push(s),
     mounts:{},syncRigFields:noop,fill:noop,readLayer:noop,dispatch:{},session:{play:null,capture:{start:0,end:2,events:[{}]}},
     stopPass:()=>calls.push('stopPass'),
     startPass:()=>calls.push('record-button'),playPass:()=>calls.push('replay-button'),editEvents:noop,saveSegment:noop,learnPass:noop,setSignature:noop,
     currentPass:()=>null,pickPass:noop,showSignature:noop,openTakes:noop,recordFrame:noop,finishPass:noop};
   if(!hosted)ctx.audio=Object.assign(new EventTarget(),{currentTime:2,paused:true,muted:false});
   const facade=hosted?part(client,'  const audio = new EventTarget();','  function pause()'):'';
   const src=hotkeys+'\n'+facade+part(desk,'function initPlayer(){','let lastTick=')+
     control.slice(control.indexOf('function initControl(){'))+
     dispatch.slice(dispatch.indexOf('function initDispatch(){'))+
     part(takes,'function takeTally(){','function editEvents(){')+takes.slice(takes.indexOf('function initTakes(){'))+
     '\ninitPlayer();initDispatch();initTakes();takeTally();';
   vm.runInNewContext(src,ctx);
   assert.equal($('memoryWork').hidden,true);$('recordTab').click();assert.equal($('memoryWork').hidden,false);
   assert.match($('memoryWork').innerHTML,/id="recPass"/);
   assert.equal($('recPass').hidden,false);assert.equal($('recPass').disabled,false);assert.equal($('recPass').textContent,'停止錄製');
   const pressKey=(code,{repeat=false,shiftKey=false,typing=false,composing=false}={})=>{
     let prevented=false;const target={closest:sel=>typing&&sel.includes('input,textarea,select')?{}:null};
     windowEvents.get('keydown')({code,repeat,shiftKey,isComposing:composing,keyCode:0,
       getModifierState:()=>false,composedPath:()=>[target],preventDefault:()=>{prevented=true}});
     return prevented
   };
   return {$,calls,notices,writes,session:ctx.session,pressKey,label:window.StageKeys.label}
 }
 const deskMode=setup(true);
 assert.equal(deskMode.label('record'),'O');
 deskMode.pressKey('KeyK',{shiftKey:true});
 const row=deskMode.$('bindings').children.find(n=>n.dataset.action==='record');
 assert.ok(row);assert.ok(row.children[0].textContent.includes(unavailable),'hosted row must say this shortcut cannot be used while synced');
 const playRow=deskMode.$('bindings').children.find(n=>n.dataset.action==='play');
 assert.ok(playRow.children[0].textContent.includes('主控同步'));assert.ok(!playRow.children[0].textContent.includes(unavailable));
 assert.equal(row.querySelector('.hkBind').textContent,'O','standalone configuration remains visible and editable');
 deskMode.$('hkDone').click();
 const before=deskMode.notices.length;
 assert.equal(deskMode.pressKey('KeyO'),true);
 assert.deepEqual(deskMode.calls,[]);assert.equal(deskMode.session.capture.end,2);
 assert.deepEqual(deskMode.notices.slice(before),[hint]);
 deskMode.pressKey('KeyO',{repeat:true});deskMode.pressKey('KeyO',{typing:true});deskMode.pressKey('KeyO',{composing:true});
 assert.deepEqual(deskMode.notices.slice(before),[hint],'held or text-composition keys remain ignored');
 deskMode.pressKey('F8');assert.deepEqual(deskMode.notices.slice(before),[hint,hint]);
 deskMode.pressKey('KeyP');assert.deepEqual(deskMode.calls,['play']);
 deskMode.$('recPass').click();assert.deepEqual(deskMode.calls,['play','record-button'],'explicit configured panel button remains available; this is not a real recording');
 assert.deepEqual(deskMode.writes,[]);
 const local=setup(false);local.pressKey('KeyK',{shiftKey:true});
 const localRow=local.$('bindings').children.find(n=>n.dataset.action==='record');
 assert.ok(!localRow.children[0].textContent.includes(unavailable));local.$('hkDone').click();
 local.pressKey('KeyO');assert.deepEqual(local.calls,['record-button']);assert.deepEqual(local.notices,[]);
 const labels=new Set(),hints=new Set();
 for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
   const window={},ctx={window,URLSearchParams,location:{search:'?lang='+locale},document:{documentElement:{},addEventListener:noop},MutationObserver:class{}};
   vm.runInNewContext(read('live-stage/stage-locale.js'),ctx);vm.runInNewContext(read('live-stage/lang-desk.js'),ctx);
   labels.add(window.StageLocale.t(unavailable));hints.add(window.StageLocale.t(hint))
 }
 assert.equal(labels.size,6);assert.equal(hints.size,6);
});

function stageLayoutReuseFixture(){
  const ops={adds:0,rebuilds:0};const pending=[];let callback=null,observing=false,attributeFilter=[],body;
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
    get selectedOptions(){return this.options.filter(n=>n.value===this._value)}
    get valueAsNumber(){return +this.value}
    get childElementCount(){return this.children.length}
    get previousElementSibling(){const nodes=this.parentElement?.children||[];return nodes[nodes.indexOf(this)-1]||null}
    add(n){if(this.id==='letter-layout')ops.adds++;this.append(n)}
    before(...nodes){const p=this.parentElement;if(!p)return;let i=p.childNodes.indexOf(this);for(const n of nodes){n.remove?.();n.parentElement=p;p.childNodes.splice(i++,0,n)}emit(p,'childList',{addedNodes:nodes})}
    remove(){const p=this.parentElement;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
    addEventListener(){}
    getBoundingClientRect(){return {left:0,right:200,bottom:200,top:20,width:200,height:50}}
    showPopover(){this.popOpen=true} hidePopover(){this.popOpen=false}
    insertBefore(n,b){const i=this.childNodes.indexOf(b);assert.ok(i>=0);this.childNodes.splice(i,0,n);n.parentElement=this;emit(this,'childList',{addedNodes:[n]})}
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
    replaceChildren(...nodes){if(this.id==='letter-layout')ops.rebuilds++;for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];this.append(...nodes)}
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
  const document={body,createElement:tag=>new Element(tag),documentElement:new Element('html'),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),addEventListener:listen,dispatchEvent:e=>{for(const f of events.get(e.type)||[])f(e)}};
  function Option(text,value){const n=new Element('option',text);n.value=String(value);n.setAttribute('value',value);return n}
  const window={dispatchEvent:noop,addEventListener:listen},location={search:'?lang=en'};
  const locale=vm.createContext({window,document,location,URLSearchParams,CustomEvent:class{},MutationObserver:Observer});
  for(const file of ['stage-locale','lang-desk','lang-live','lang-effects','lang-stage','lang-guide'])vm.runInContext(read('live-stage/'+file+'.js'),locale);
  window.StageLocale.apply();
  return {Element,Option,body,document,window,flush,listen,ops};

}

test('Manual line navigation reuses the exact same compatible layout option list',()=>{
 const {body,document,window,Option,flush,ops}=stageLayoutReuseFixture();
 const {loadJizura}=require('./helpers/jizura-vm');
 // Registration-only use of the project's fake DOM/canvas fixture; do not
 // mount, render, start playback, or read any audio or other assets.
 const {J}=loadJizura({pack:true});
 const html=read('live-stage/index.html'),desk=read('live-stage/desk.js'),engine=read('live-stage/engine/lyrics.js'),score=read('live-stage/score.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<dialog id="editor"');
 const $=id=>document.getElementById(id),opts={fx:1,lyrics:true};
 const texts=['ABCDEFG','ABCDEFGH','ABCDEFGHI','ABCD','ABCDE','ABCDEF','ABCDEFGHIJKLMNOPQ','ABCDEFGHIJKLMNOPQR'];
 const track={meta:{duration:texts.length*4},lines:texts.map((text,i)=>({time:i*4000,text})),beat:.5,expression:{letters:texts.map(()=>({timing:'fastBoth'}))}};
 const data=new Map(),audio={paused:true,currentTime:0,pause(){this.paused=true}};
 const ctx={window,StageLocale:window.StageLocale,document,$,Option,J,track,opts,audio,selectedShot:0,
  quickTweaks:{lessFx:false},spatialChoices:[],typeChoices:[],wallChoices:[],lightChoices:[],liveFieldKeys:[],fields:[['atmosphere','',[]]],transitions:{},macros:[],channels:[0,1],camLabel:i=>'CAM '+(i+1),
  cueKey:'neutral-UI-test',localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},params:new URLSearchParams(),clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix:(a,b,k)=>a+(b-a)*k,fmt:String,
  atShot:()=>0,chooseCue:noop,listCues:noop,playPause:()=>{throw Error('no playback')},playSong:()=>{throw Error('no playback')},
  commitCue:noop,setMacro:noop,invalidate:noop};
 const code=part(desk,'function el(','let msgTimer;')+
  part(engine,'const pvBank=','async function mountPV(')+
  '\n'+read('public/js/jizura-part-tables.js')+'\n'+read('live-stage/pv-labels.js')+'\n'+read('live-stage/pv-variety.js')+'\n'+
  part(read('live-stage/expression.js'),'function phraseTiming(c,id,automatic){','\n}')+'\n}\n'+
  read('live-stage/lines.js')+'\n'+part(score,'function initScore(','function scoreMonitor(')+
  '\nauthored=track.lines.map((l,line)=>({cut:{line,text:l.text,start:line*4,end:line*4+4,dur:4,seed:31+line},design:{enter:"fadeStagger",hold:"still",exit:"wipe"},original:{layout:line===1?"mixed":"center",params:{},treat:"none",treatP:{},decor:[],pulse:0}}));for(const row of authored)letterPlans.set(row.cut,{style:{fonts:{display:["gothic_black"],serif:["gothic_black"],body:["gothic_black"]}},W:1920,H:1080});'+
  '\ninitScore();({parts:PVVariety.parts,cut:i=>authored[i].cut,order:pvPartNames.layout[1],labels:pvPartNames.layout[2].split("|"),timedOK:PVVariety.timedOK,patch:i=>lineOverrides.get(lineToken(authored[i].cut))})';
 const api=vm.runInNewContext(code,ctx);
 window.StageLocale.set('zh-TW');flush();
 $('score').click();$('textTab').click();flush();
 assert.equal($('scoring').open,true);assert.equal($('textSheet').hidden,false);
 const layout=$('letter-layout');
 const expected=i=>['',...Array.from(api.order).filter(id=>(!J.LAYOUTS[id].fits||J.LAYOUTS[id].fits(texts[i].length))&&api.timedOK(id,api.cut(i).__esTl))];
 const values=()=>layout.options.map(o=>o.value);
 const check=i=>assert.deepEqual(values(),expected(i),'exact ordered layout list for '+texts[i].length+' characters');
 const choose=id=>{layout.value=id;layout.onchange();flush();assert.equal(api.patch(Number($('lineSelect').value)).layout,id);assert.equal(api.cut(Number($('lineSelect').value)).layout,id);assert.equal(layout.value,id)};
 assert.equal(api.parts.layout.length>=300,true,'actual installed catalog, not a two-item stub');
 check(0);assert.deepEqual(expected(0),expected(1));assert.notDeepEqual(expected(1),expected(2));
 assert.deepEqual(expected(3),expected(4));assert.deepEqual(expected(4),expected(5));assert.deepEqual(expected(6),expected(7));
 choose('kzWedge');
 const sample0=layout.options.slice(),auto0=sample0[0].textContent,add0=ops.adds,rebuild0=ops.rebuilds;
 $('nextLine').click();flush();check(1);assert.equal(layout.value,'');
 const auto1=layout.options[0].textContent;
 assert.notEqual(auto0,auto1,'automatic resolved layout label still follows selected line');
 const first={options:expected(1).length,adds:ops.adds-add0,rebuilds:ops.rebuilds-rebuild0,reused:sample0.every((n,i)=>layout.options[i]===n)};
 choose('xbWedge');
 const before={...ops};const start=process.hrtime.bigint();
 for(let i=0;i<10;i++){
   $('prevLine').click();flush();check(0);assert.equal(layout.value,'kzWedge');
   $('nextLine').click();flush();check(1);assert.equal(layout.value,'xbWedge')
 }
 const navigation={actions:20,adds:ops.adds-before.adds,rebuilds:ops.rebuilds-before.rebuilds,ms:Number(process.hrtime.bigint()-start)/1e6};
 const n=layout.options.slice(),a=ops.adds,b=ops.rebuilds;
 $('nextLine').click();flush();check(2);assert.equal(layout.value,'');
 assert.ok(n.some((node,i)=>layout.options[i]!==node));assert.equal(ops.adds-a,expected(2).length);assert.equal(ops.rebuilds-b,1);
 const changes=[];
 for(const [i,next] of [[3,true],[4,true],[5,true],[6,true],[7,true]]){
   const old=layout.options.slice(),count=ops.adds,rebuilds=ops.rebuilds;
   $('nextLine').click();flush();check(i);
   changes.push({len:texts[i].length,adds:ops.adds-count,rebuilds:ops.rebuilds-rebuilds,reused:old.length===layout.options.length&&old.every((o,j)=>o===layout.options[j]),expected:expected(i).length})
 }
 // Locale changes keep the current rendered names. A subsequent actual
 // compatibility change may rebuild, but labels localize through the same observer.
 const line=$('lineSelect'),goto=i=>{line.value=String(i);line.onchange({target:line});flush();check(i)};
 goto(0);
 for(const lang of ['en','ja','ko','zh-CN','zh-TW']){
   window.StageLocale.set(lang);flush();
   const labels=id=>layout.options.find(o=>o.value===id).textContent;
   const old=layout.options.slice();
   assert.equal(labels('kzWedge'),window.StageLocale.t(api.labels[api.order.indexOf('kzWedge')]));
   goto(1);assert.equal(layout.value,'xbWedge');assert.equal(labels('xbWedge'),window.StageLocale.t(api.labels[api.order.indexOf('xbWedge')]));
   assert.equal(layout.options[0].textContent,window.StageLocale.t('自動 · '+ '大小混排'));
   goto(2);goto(0);assert.equal(layout.value,'kzWedge');assert.equal(labels('kzWedge'),window.StageLocale.t(api.labels[api.order.indexOf('kzWedge')]));
 }
 assert.ok(data.has('neutral-UI-test.letters'));
 console.log('layout list reuse manual neutral fixture',JSON.stringify({first,navigation,changes}));
 assert.deepEqual(first,{options:expected(1).length,adds:0,rebuilds:0,reused:true});
 assert.equal(navigation.adds,0);assert.equal(navigation.rebuilds,0);
 for(const row of changes)if([5,6,18].includes(row.len)){assert.equal(row.adds,0);assert.equal(row.rebuilds,0);assert.equal(row.reused,true)}
 else{assert.equal(row.adds,row.expected);assert.equal(row.rebuilds,1)}
});

test('Deleting the camera of a pending camera-only memory cannot put its old rig on the replacement',()=>{
  const stage=name=>read('live-stage/'+name+'.js'),d=stage('director'),x=stage('dispatch'),ly=stage('layers');
  const def=(s,n)=>{const i=s.indexOf('function '+n+'(');assert.notEqual(i,-1);return s.slice(i,s.indexOf('\n}',i)+2)};
  const source=[...['assignCamera','programRig','takeover','take','swapBuses','tickBus','phase','snapshot','interp','baseMotion'].map(n=>def(d,n)),
    ...['drive','armCamera','onAirCamera','runIn','cancelDispatch','mountedFrame'].map(n=>def(x,n)),def(ly,'finishLayers'),
    'const poseFor=(r,t)=>snapshot(r,t);',stage('fly-desk').replace('return {init,state,','return {save,recall,pvEvents,init,state,'),
    stage('bank'),def(stage('score'),'remapShowCams'),ly.slice(ly.lastIndexOf(' const send=mode=>'),ly.indexOf(" on('subPV',")),
    '({desk:FlyDesk,send,removeCamera,assignCamera,take,tickBus,programRig,snapshot})'].join('\n');
  function setup(cam=6){
    const rigs=Array.from({length:9},(_,i)=>({trigger:'song',seconds:10,after:'hold',curve:'linear',
      keys:[{at:0,v:[2,1,i===cam?37:i*3,0,4,0,0]},{at:1000,v:[2,1,i===cam?37:i*3,0,4,0,0]}]}));
    const audio={currentTime:3},bus={pg:cam,pv:0,mode:'manual',level:0,transition:'dip'},saved=[],events={};
    const baseLayers=()=>({fx:Array.from({length:6},()=>({value:0,src:0})),me:{src:[0,1]},next:[true],auxPG:'',auxPV:''});
    const layers=baseLayers(),q={audio,bus,rigs,layers,baseLayers,busRig:new Map(),opts:{transition:'dip',seconds:1,pace:1},
      channels:rigs.map((_,i)=>i),editedIndex:cam,camLabel:i=>'C'+i,confirm:()=>true,rebuildSources:noop,schedule:()=>[],plan:[],
      cuesByTime:new Map(),saveScore:noop,baseline:{keySrc:0,ledSrc:0,wallSrc:0},window:{},session:{},hasStill:false,dispatch:{},
      cameraCurves:{},dirty:false,rad:Math.PI/180,mix:(a,b,t)=>a+(b-a)*t,clamp:(v,l=0,h=1)=>Math.max(l,Math.min(h,v)),
      nowSec:()=>audio.currentTime,$:id=>id==='memPads'?null:{value:'pv',close(){},addEventListener:(k,fn)=>events[k]=fn},
      on:noop,localStorage:{setItem:(_k,v)=>saved.push(v)},opacityOf:()=>0,paper:noop,W:10,H:10,
      copy:v=>JSON.parse(JSON.stringify(v)),notice:noop,invalidate:noop,syncControls:noop,readLayer:noop,resolveShowWall:noop};
    const p=vm.runInNewContext(source,q);
    p.desk.save(0);q.opts.transition='mix';p.assignCamera(false,0);p.desk.recall(0);
    p.desk.pvEvents();
    const pose=i=>p.snapshot(p.programRig(i,3),3);
    return {...p,q,bus,layers,rigs,saved,pose,pvw:()=>p.desk.preview(pose(bus.pv),3,{}),
      zoom:()=>events.wheel({deltaY:60,preventDefault:noop})};
  }
  for(const auto of [false,true]){
    const c=setup();assert.equal(c.pvw().yaw,37);c.removeCamera();
    assert.equal(c.bus.pv,1);assert.equal(c.pvw().yaw,3);assert.equal(c.desk.state.pending,null);
    assert.equal(c.bus.pg,0);assert.equal(c.pose(0).yaw,0);assert.equal(c.bus.transition,'mix');
    c.take(auto);if(auto)c.tickBus(5);
    assert.equal(c.bus.pg,1);assert.equal(c.pose(1).yaw,3);assert.equal(c.saved.length,1);
    assert.equal(JSON.parse(c.saved[0])[0].rig.keys[0].v[2],37);
  }
  const edit=setup();edit.send('me');edit.zoom();edit.layers.preview='quad';edit.bus.transition='glyph';
  const trim=edit.desk.state.preview;assert.ok(trim.zoom>1);edit.removeCamera();
  assert.equal(edit.desk.state.pending,null);assert.equal(edit.desk.state.preview,trim);
  assert.equal(edit.layers.preview,'quad');assert.equal(edit.bus.transition,'glyph');assert.equal(edit.layers.auxPV,'me');
  edit.layers.next[0]=false;edit.take(false);assert.equal(edit.bus.pg,0);assert.equal(edit.layers.auxPV,'me');
  edit.layers.next[0]=true;edit.take(false);assert.equal(edit.pose(1).yaw,3);
  assert.equal(edit.layers.auxPG,'me');assert.equal(edit.desk.state.program,trim);
  const shift=setup(7),pending=shift.desk.state.pending,original=shift.rigs[7];
  shift.q.editedIndex=6;shift.removeCamera();assert.equal(shift.bus.pv,6);assert.equal(shift.rigs[6],original);
  assert.equal(shift.desk.state.pending,pending);shift.q.confirm=()=>false;shift.removeCamera();
  assert.equal(shift.desk.state.pending,pending);assert.equal(shift.pvw().yaw,37);
  shift.q.confirm=()=>true;shift.removeCamera();assert.equal(shift.desk.state.pending,null);
  assert.equal(shift.pvw().yaw,3);shift.take(false);assert.equal(shift.pose(1).yaw,3);
  const normal=setup();normal.q.editedIndex=8;normal.removeCamera();normal.take(false);
  assert.equal(normal.bus.pg,6);assert.equal(normal.pose(6).yaw,37);
  const selection=setup();selection.assignCamera(true,3);selection.removeCamera();selection.take(false);
  assert.equal(selection.bus.pg,3);assert.equal(selection.pose(3).yaw,9);
});

test('Removing a source of the program M/E mix names its CAM 1 replacement without changing the confirmation contract',()=>{
  const bank=read('live-stage/bank.js'),ly=read('live-stage/layers.js');
  const aux=ly.slice(ly.indexOf('function makeAux('),ly.indexOf('function routeSubmix('));
  const warning='目前的 PGM 合成使用這個機位，移除後會改用 CAM 1。';
  const direct='此機正在播出，移除後會改切其他機位。', question='確定移除「{0}」？其後的機位會依序遞補。';
  const table={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:v=>Object.assign(table,v)}}});
  function fixture(mode='split',level=.5,route='me',lng=-1){
    const rigs=Array.from({length:10},(_,camera)=>({camera,x:0}));
    const bus={pg:0,pv:1,level:.27,run:{pending:true}};
    const layers={me:{mode,level,src:[2,6,7,8]},auxPG:route,auxPV:'me',preview:'raw',fx:[]};
    const ops=[],auxFeed={canvas:{}},auxBus={fillRect:noop,strokeRect:noop,
      fillText:noop,save:noop,restore:noop,drawImage(img){ops.push(img.camera)}};
    let answer=false,prompt='',commits=0,cancels=0;
    const t=s=>(lng<0?s:table[s]?.[lng])??s;
    const ctx={$:()=>null,nowSec:()=>0,rigs,bus,layers,opts:{},baseline:{},BASE_CAMS:6,editedIndex:6,
      StageLocale:{t},confirm:s=>(prompt=s,answer),camLabel:i=>'camera-$&-'+i,
      commitCameras:()=>commits++,cancelDispatch:()=>cancels++,notice:noop,
      W:1920,H:1080,program60:true,auxBus,auxFeed,clamp:(n,lo,hi)=>Math.min(hi,Math.max(n,lo)),
      feedCamera:(_t,p,out)=>{out.canvas.camera=p.camera}};
    const api=vm.runInNewContext(aux+bank.slice(bank.indexOf('function removeCamera('))+';({removeCamera,makeAux})',ctx);
    return {rigs,bus,layers,remove(yes){answer=yes;api.removeCamera();return prompt},
      draw(){ops.length=0;api.makeAux(0,rigs);return ops.slice()},writes:()=>[commits,cancels],t};
  }
  for(const code of [-1,0,1,2,3]){
    const f=fixture('split',.5,'me',code),before=JSON.stringify(f.layers),run=f.bus.run;
    assert.deepEqual(f.draw(),[2,6]);
    assert.equal(f.remove(false),f.t(warning)+'\n'+f.t(question).replace('{0}',()=>'camera-$&-6'));
    assert.deepEqual(f.writes(),[0,0]);assert.equal(JSON.stringify(f.layers),before);assert.equal(f.rigs.length,10);
    f.remove(true);assert.deepEqual(f.writes(),[1,1]);assert.deepEqual(f.draw(),[2,0]);
    assert.equal(f.bus.level,.27);assert.equal(f.bus.run,run);assert.equal(f.bus.pg,0);assert.equal(f.bus.pv,1);
  }
  for(const [mode,src,level,warn] of [
    ['pip',[2,6,7,8],0,true],['split',[2,3,6,8],.5,false],
    ['quad',[2,3,6,8],.5,true],['quad',[2,3,7,8],.5,false],
    ['mix',[6,3,7,8],0,true],['mix',[6,3,7,8],1,false],
    ['mix',[2,6,7,8],0,false],['mix',[2,6,7,8],1,true],['mix',[2,6,7,8],.01,true]
  ]){
    const f=fixture(mode,level);f.layers.me.src=src;
    assert.equal(f.remove(false).includes(warning),warn);
  }
  const standby=fixture('split',.5,'');standby.layers.preview='quad';
  assert.equal(standby.remove(false).includes(warning),false,'M/E on PVW alone is not PGM');
  for(const side of ['pg','pv']){
    const f=fixture();f.bus[side]=6;
    assert.ok(f.remove(true).startsWith(direct));assert.equal(f.bus.level,0);assert.equal(f.bus.run,null);
  }
  assert.equal(new Set([warning,...table[warning]]).size,6);
});

test('Only the chosen performer file replaces the stage source and clears hosted input',async()=>{
  for (const hosted of [true,false]) {
    const urls=new Map(), freed=[], videos=[], sockets=[], notices=[], cleared=[], results=[];
    let seq=0;
    const URLStub=class {
      constructor(text){this.href=text+'/';this.protocol='ws:';this.hostname='127.0.0.1';}
      static createObjectURL(file){const url='blob:synthetic-'+(++seq);urls.set(url,file);return url;}
      static revokeObjectURL(url){freed.push(url);}
    };
    class FakeImage { decode(){return urls.get(this.src).promise;} }
    class FakeSocket { constructor(){sockets.push(this);} close(){this.closed=true;} }
    const g={clearRect:noop,drawImage(){throw Error('synthetic texture, no GPU');}};
    function element(type){
      if(type==='canvas')return {getContext:()=>g};
      if(type!=='video')return {};
      const v={play(){return urls.get(this.src).play || Promise.resolve();},pause(){this.paused=true;},
        removeAttribute(k){if(k==='src')this.src='';}};
      videos.push(v);return v;
    }
    const window={StageHost:{active:hosted},clearStageInput(){cleared.push(window.PerformerSource.getState().label);}};
    const ctx={window,document:{createElement:element},Image:FakeImage,URL:URLStub,WebSocket:FakeSocket,
      location:{protocol:'file:'},THREE:{VideoTexture:class {},CanvasTexture:class {}},clearTimeout:noop,
      setTimeout:noop,performance,notice:s=>notices.push(s),obsBtn:{textContent:'initial'}};
    vm.runInNewContext(read('live-stage/performer.js'),ctx);
    const source=window.PerformerSource;
    const use=source.useFile.bind(source);
    source.useFile=async(...args)=>{const result=await use(...args);results.push(result);return result;};
    const ui=read('live-stage/basic-ui.js');
    const start=ui.indexOf('const performerFileInput = '),end=ui.indexOf('const spoutBtn',start);
    vm.runInNewContext(ui.slice(start,end)+'\nwindow.testInput=performerFileInput;',ctx);
    const input=window.testInput, state=()=>source.getState().label;
    const pick=(name,type='image/png',play)=>{
      let ok,err;const promise=new Promise((a,b)=>{ok=a;err=b;});
      const f={name,type,promise,play};input.files=[f];input.value=name;
      const done=input.onchange();return {done,ok,err};
    };
    const expectSuccess=count=>{
      assert.equal(cleared.length,hosted?count:0);
      assert.equal(notices.filter(s=>s.includes('已套用')).length,count);
    };
    // Selection order is authoritative in both decode orders, including identical filenames.
    const a=pick('A'),b=pick('B');a.ok();await a.done;
    assert.equal(source.getState().mode,'default');expectSuccess(0);
    b.ok();await b.done;assert.equal(state(),'B');expectSuccess(1);
    const c=pick('same'),d=pick('same');d.ok();await d.done;c.ok();await c.done;
    assert.equal(state(),'same');assert.deepEqual(results.slice(-2).map(r=>r.applied),[true,false]);expectSuccess(2);
    const e=pick('E'),f=pick('F');e.err(Error('old failed'));await e.done;f.err(Error('current failed'));await f.done;
    assert.equal(state(),'same');assert.equal(notices.filter(s=>s.includes('old failed')).length,0);
    assert.equal(notices.filter(s=>s.includes('current failed')).length,1);expectSuccess(2);
    const h=pick('H');source.connectSpout();h.ok();await h.done;
    assert.equal(source.getState().mode,'spout');assert.equal(sockets.at(-1).closed,undefined);expectSuccess(2);
    const i=pick('I');source.useDefault();i.ok();await i.done;
    assert.equal(source.getState().mode,'default');expectSuccess(2);
    const clip=pick('clip','video/webm'),v=videos.at(-1);v.onloadeddata();await clip.done;
    assert.equal(state(),'clip');assert.equal(v.muted,true);assert.equal(v.loop,true);expectSuccess(3);
    source.connectSpout();
    const invalid=pick('broken','video/webm'),bad=videos.at(-1);bad.onerror();await invalid.done;
    assert.equal(source.getState().mode,'spout');assert.equal(sockets.at(-1).closed,undefined);
    let rejectPlay;const refused=new Promise((_,reject)=>{rejectPlay=reject;});
    const cannotPlay=pick('not playable','video/webm',refused);videos.at(-1).onloadeddata();
    await Promise.resolve();rejectPlay(Error('playback declined'));await cannotPlay.done;
    assert.equal(notices.filter(s=>s.includes('playback declined')).length,1);
    assert.equal(source.getState().mode,'spout');assert.equal(sockets.at(-1).closed,undefined);expectSuccess(3);
    const n=pick('obsolete','video/webm'),late=videos.at(-1),m=pick('newest');
    m.ok();await m.done;late.onloadeddata();await n.done;
    assert.equal(state(),'newest');assert.equal(late.src,'');assert.equal(late.paused,true);expectSuccess(4);
    assert.equal(input.value,'');
    assert.deepEqual([...freed].sort(),[...urls.keys()].sort());
  }
});

test('The external multiview copies only changed 60 Hz thumbnail surfaces, without delaying large views',()=>{
  const mixer=read('live-stage/mixer.js'), layersJs=read('live-stage/layers.js');
  const code=mixer.slice(mixer.indexOf('function thumbnailVisible()'),mixer.indexOf('function redraw('))+
    layersJs.slice(layersJs.indexOf('function syncMonitorNames()'),layersJs.indexOf('function selectKeyLayer('));
  function exercise(n){
    let clock=0, colour=0, copies=0, pgCopies=0, pvCopies=0;
    function surface(kind){
      const handlers={}, canvas={width:384,height:216,pixels:0,
        addEventListener:(name,fn)=>(handlers[name]??=[]).push(fn),
        reset(name){this.pixels=0;for(const fn of handlers[name]||[])fn()}};
      return {canvas,kind};
    }
    const makeTile=()=>({ctx:surface('tile'),box:{},name:{},tag:{style:{}}});
    const channels=Array.from({length:n},(_,i)=>i), poses=channels.map(()=>({}));
    const smallFeeds=channels.map(()=>surface()), rigs=channels.map(i=>({name:'CAM '+i}));
    const A=surface(), B=surface(), pg=surface(), pvw=surface();
    const mv={count:n,win:{closed:false},cams:channels.map(makeTile),pg:surface('pg'),pv:surface('pv')};
    const extMonitors={mv,pvw:null}, bus={pg:0,pv:1,level:0,run:null};
    const ctx={activeMonitor:k=>extMonitors[k],failedMonitor:noop,rebuildMonitorLayout:noop,channels,poses,smallFeeds,rigs,A,B,pg,pvw,bus,extMonitors,window:{},program60:true,view:'pro',
      document:{hidden:false,body:{classList:{contains:()=>false}}},singerLighting:{},nowSec:()=>clock,
      openEd:()=>false,drawPreview:noop,monitorCamera:noop,layerMoving:false,thumbTime:-1,
      monitors:{stamp:'',due:0,thumb:0,queue:[],frame:null,ui:true},
      blit:(target,src)=>{
        if(target.kind==='tile')copies++;if(target.kind==='pg')pgCopies++;if(target.kind==='pv')pvCopies++;
        target.canvas.pixels=src.pixels;
      },
      feedCamera:(t,pose,out)=>{out.canvas.pixels=++colour},noop};
    const {refreshMonitors,oneThumbnail,idleMonitor,syncExternalMonitors}=vm.runInNewContext(code+
      ';({refreshMonitors,oneThumbnail,idleMonitor,syncExternalMonitors})',ctx);
    const verify=()=>mv.cams.forEach((tile,i)=>assert.equal(tile.ctx.canvas.pixels,smallFeeds[i].canvas.pixels));
    for(let i=0;i<3600;i++){
      clock=i/60;
      pg.canvas.pixels=A.canvas.pixels=++colour;pvw.canvas.pixels=B.canvas.pixels=++colour;
      refreshMonitors(clock,clock,poses,poses[0],poses[1],i%4===0,true);
      if(i%4===0){
        verify();assert.equal(mv.pg.canvas.pixels,pg.canvas.pixels);assert.equal(mv.pv.canvas.pixels,pvw.canvas.pixels);
      }
    }
    assert.equal(pgCopies,900);assert.equal(pvCopies,900);
    const timedCopies=copies;
    // Snapshot a settled display before changing a single source / display surface.
    syncExternalMonitors();verify();
    const countAfter=fn=>{const was=copies;fn();syncExternalMonitors();verify();return copies-was};
    assert.equal(countAfter(()=>{}),0);
    assert.equal(countAfter(()=>{mv.cams[3]=makeTile()}),1);
    assert.equal(countAfter(()=>{smallFeeds[3].canvas.reset('contextlost')}),1);
    assert.equal(countAfter(()=>{smallFeeds[3].canvas.reset('contextrestored')}),1);
    assert.equal(countAfter(()=>{mv.cams[3].ctx.canvas.reset('contextrestored')}),1);
    assert.equal(countAfter(()=>{smallFeeds[3].canvas.width++;smallFeeds[3].canvas.pixels=0}),1);
    assert.equal(countAfter(()=>{mv.cams[4].ctx.canvas.height++;mv.cams[4].ctx.canvas.pixels=0}),1);
    // New source has not been painted in the 60 Hz path: retain the full-copy fallback.
    const oldFeed=smallFeeds[3],legacy=surface();smallFeeds[3]=legacy;legacy.canvas.pixels=++colour;
    assert.equal(countAfter(()=>{}),1);
    assert.equal(countAfter(()=>{smallFeeds[3].canvas.pixels=++colour}),1);
    assert.equal(countAfter(()=>{smallFeeds[3]=oldFeed}),1);
    smallFeeds[3]=legacy;ctx.monitors.queue=[3];oneThumbnail(clock,true);syncExternalMonitors();verify();
    assert.equal(countAfter(()=>{}),0);
    const beforeB=smallFeeds[1].canvas.pixels;
    refreshMonitors(clock,clock,poses,poses[0],poses[1],true,false);verify();
    assert.equal(smallFeeds[1].canvas.pixels,beforeB);
    ctx.monitors.queue=[4,5];idleMonitor(clock);verify();
    mv.cams=channels.map(makeTile);assert.equal(countAfter(()=>{}),n);
    const saved=mv.cams;mv.cams=[];const was=copies,wasPG=pgCopies;
    syncExternalMonitors();assert.equal(was,copies);assert.equal(pgCopies,wasPG+1);
    mv.cams=saved;
    return timedCopies;
  }
  assert.ok(exercise(6)<2500);assert.ok(exercise(12)<2700);
});

test('Opacity inputs retain valid cue marks without hiding pending changes to the timeline',()=>{
  const desk=read('live-stage/desk.js'),score=read('live-stage/score.js');
  const section=(s,from,to)=>s.slice(s.indexOf(from),s.indexOf(to,s.indexOf(from)+from.length));
  class N {
    constructor(){this.children=[];this.style={};this.dataset={};this.className='';this.options=[{}];}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    setAttribute(k,v){this[k]=v;}
    getAttribute(k){return this[k];}
    addEventListener(){}
  }
  const pool=new Map(),get=id=>{if(!pool.has(id))pool.set(id,new N());return pool.get(id);};
  const source={meta:{duration:300},world:{scene:'tidal'},audio:{bpm:130},stageName:'fixture'};
  const model=Array.from({length:70},(_,i)=>({start:i*3,key:i%7===0,cueEdit:null}));
  const opts={opacity:37,seconds:.8,lyricLayout:'full'},layers={index:0,fx:[{alpha:37},{alpha:58}]};
  let created=0,saved=[];
  const context={syncWallControls:noop,syncDurationChoice:noop,initWallMedia:noop,window:{},document:{querySelectorAll:()=>[]},$:get,track:source,plan:model,opts,layers,
    bus:{mode:'manual'},widgets:{},liveFieldKeys:[],initDone:true,params:{has:()=>false},session:{play:false},
    fields:[],wallChoices:[],switchTimes:[],transitions:{},rebuildSources:noop,fill:noop,returnControl:noop,
    toggleBlack:noop,paletteChoices:[['auto','auto']],LiveLighting:{setOptions:noop},dirty:false,
    press:noop,el:tag=>{if(tag==='span')created++;return new N();},
    on:(id,cb)=>{get(id).onclick=cb;},print:(id,v)=>{get(id).textContent=v;},persist:()=>saved.push(opts.opacity)};
  get('pref-frequency').parentElement={after:line=>{pool.set('basicAlpha',line.children[1]);}};
  vm.runInNewContext([section(score,'function paintCues(', 'let selectedShot='),
    section(desk,'function syncControls(', 'function changeView('),
    section(desk,'function initFields(', 'function pref('),section(desk,'function initPanel(', 'function drawWave('),
    'initFields();initPanel();'].join('\n'),context);
  const marks=()=>get('marks').children,shape=()=>marks().map(n=>[n.style.left,n.className]);
  const expected=()=>context.plan.map(s=>[100*s.start/source.meta.duration+'%',s.cueEdit?'set':s.key?'key':'']);
  const move=(id,v)=>{const s=get(id);s.value=v;s.oninput({target:s});};
  move('basicAlpha',37);const first=marks()[0];assert.equal(created,70);assert.deepEqual(shape(),expected());
  for(let i=0;i<60;i++)move(i%2?'opacity':'basicAlpha',i);
  assert.equal(created,70);assert.equal(marks()[0],first);assert.deepEqual(shape(),expected());
  assert.equal(opts.opacity,59);assert.equal(layers.fx[0].alpha,59);assert.equal(get('basicAlpha').value,59);
  assert.equal(get('opacity').value,59);assert.equal(get('alpha').textContent,'59%');
  assert.equal(saved.length,61);assert.equal(context.dirty,true);
  // Mutate in place (including later cue flags) before a requested partial refresh.
  model[37].start+=.375;model[38].cueEdit={};model[39].key=true;
  move('basicAlpha',60);assert.deepEqual(shape(),expected());assert.equal(created,140);
  source.meta.duration=240;move('opacity',61);assert.deepEqual(shape(),expected());assert.equal(created,210);
  context.plan=[{start:120,key:true},{start:180,cueEdit:{}}];
  move('opacity',62);assert.deepEqual(shape(),expected());assert.equal(created,212);
  // Restore/import or a new strip with the same number of children cannot leave ghost markers.
  get('marks').replaceChildren(new N(),new N());move('basicAlpha',63);assert.deepEqual(shape(),expected());assert.equal(created,214);
  context.plan=[{start:0,key:false},{start:90,key:true}];move('opacity',64);
  assert.deepEqual(shape(),expected());assert.equal(created,216);
  get('marks').children[0].className='set';move('basicAlpha',63);assert.deepEqual(shape(),expected());assert.equal(created,218);
  const prev=marks()[0];context.syncControls();assert.notEqual(marks()[0],prev);assert.equal(created,220);
  layers.index=1;move('opacity',73);assert.equal(layers.fx[1].alpha,73);assert.equal(opts.opacity,63);
  assert.equal(created,220);assert.equal(saved.at(-1),63);
});

test('Camera bank keeps the export warning when storage rejects an explicit save or removal',()=>{
  const readStage=n=>read('live-stage/'+n+'.js');
  const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+start.length));
  const desk=readStage('desk'), editor=readStage('editor');
  const sources=[
    readStage('bank'), section(editor,'const storePrefix=','function validatePack('),
    section(editor,'function persist()','function restoreConfig()'),
    section(desk,'function notice(','const fmt='),section(desk,'function syncControls(','function changeView('),
  ].join('\n');
  const warning='瀏覽器無法記住設定，可從風格庫匯出';
  const old=Array.from({length:6},(_,i)=>({name:'CAM'+i}));
  function fixture(){
    let stored=JSON.stringify({rigs:old}),writes=0,closes=0;
    const messages=[], editorNode={close(){closes++;}};
    const q={syncWallControls:noop,syncDurationChoice:noop,draft:{name:'Custom'},editedIndex:6,rigs:old.map(r=>({...r})),channels:old.map((_,i)=>i),
      $:id=>id==='editor'?editorNode:{options:[{}],disabled:false},msgTimer:0,setTimeout:noop,clearTimeout:noop,
      print:(id,msg)=>{if(id==='msg')messages.push(msg);},copy:o=>JSON.parse(JSON.stringify(o)),
      endTest:noop,camLabel:i=>q.rigs[i].name,busRig:new Map(),remapShowCams:noop,rebuildSources:noop,
      schedule:()=>[],plan:[],invalidate:noop,opts:{keySrc:0,ledSrc:0,wallSrc:0},baseline:{},
      widgets:{},window:{},LiveLighting:{setOptions:noop},paintCues:noop,liveFieldKeys:[],press:noop,
      track:{world:{scene:'tidal'},audio:{bpm:120}},bus:{pg:0,pv:1,level:0},layers:{fx:[],me:{src:[]}},
      cancelDispatch:noop,confirm:()=>q.confirmRemoval,confirmRemoval:true,fail:false,initDone:true,params:new Set(),session:{},
      localStorage:{setItem(_key,value){writes++;if(q.fail)throw Error('storage unavailable');stored=value;}},
    };
    vm.runInNewContext(sources,q);
    return {q,messages,state:()=>[q.rigs.length,JSON.parse(stored).rigs.length,writes,closes]};
  }
  const {q,messages,state}=fixture();
  q.fail=true;q.saveCamera();
  assert.deepEqual(state(),[7,6,1,1]);assert.deepEqual(messages,[warning]);
  q.fail=false;q.saveCamera();assert.deepEqual(state(),[7,7,2,2]);assert.equal(messages.at(-1),'已儲存 Custom');
  q.confirmRemoval=false;q.removeCamera();assert.deepEqual(state(),[7,7,2,2]);assert.equal(messages.length,2);
  q.confirmRemoval=true;q.fail=true;q.removeCamera();
  assert.deepEqual(state(),[6,7,3,3]);assert.deepEqual(messages.slice(2),[warning]);
  const ok=fixture();ok.q.saveCamera();ok.q.removeCamera();
  assert.deepEqual(ok.state(),[6,6,2,2]);assert.equal(ok.messages.at(-1),'已移除 Custom');
  for(const skip of [v=>{v.initDone=false;},v=>{v.params.add('demo');},v=>{v.session.play=true;}]){
    const f=fixture();skip(f.q);f.q.fail=true;f.q.saveCamera();f.q.removeCamera();
    assert.deepEqual(f.state(),[6,6,0,2]);assert.deepEqual(f.messages,['已儲存 Custom','已移除 Custom']);
  }
});

test('PGM still recapture updates the live still and warns only if this take already recorded its still',async()=>{
  const layersSrc=read('live-stage/layers.js'),takes=read('live-stage/takes.js');
  const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  const messages=[],frames=[],decoded=[],api={},shot={start:0,end:10,section:'verse'};
  const pg={canvas:{frame:'unrecorded'}},stillBus={canvas:{frame:'',toDataURL(type,q){
    assert.equal(type,'image/jpeg');assert.equal(q,.93);frames.push(this.frame);return this.frame;
  }}};
  const layers={fx:[{src:0}],me:{},next:[true],auxPG:'',auxPV:''};
  const session={bank:[],capture:null,play:null,memo:new Map()},bus={pg:0,pv:1,level:0,mode:'manual',transition:'cut',fade:0};
  const ctx={cacheTallyDom:noop,window:{},api,pg,stillBus,session,bus,layers,opts:{},rigs:[],liveLook:null,cueKey:'demo-song',
    audio:{currentTime:0,ended:false},plan:[shot],channels:[0,1],lineOverrides:new Map(),
    on:(id,fn)=>{api[id]=fn;},notice:s=>messages.push(s),readLayer:noop,opacityOf:()=>0,atShot:()=>0,
    roleAt:()=>'wide',programRig:()=>({}),playSong:noop,takeTally:noop,setReplay:noop,invalidate:noop,
    persistPass:noop,pickPass:noop,authored:[],prepareLetters:noop,copy:x=>JSON.parse(JSON.stringify(x)),
    clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),currentPass:()=>session.bank[0],
    $:id=>({value:{passLabel:'test cut',rangeFrom:0,rangeTo:2}[id]}),
    blit:(dst,img)=>{dst.canvas.frame=img.frame??img.src;},Image:class{async decode(){decoded.push(this.src);}}};
  vm.runInNewContext('let hasStill=false,showSeed=0,preparedLevel=0;\n'+
    part(layersSrc," on('stillStore'"," readLayer()\n}")+
    part(takes,'function intern(','function currentPass()')+
    part(takes,'function loadLetters(','function replayRig(')+
    '\napi.start=startPass;api.finish=finishPass;api.record=recordFrame;api.play=playPass;',ctx);
  const plain='已擷取 PGM 至定格庫', warning='定格已更新；本段重播仍用先前的定格。要錄下新定格，請另錄一段。';
  api.stillStore();assert.equal(messages.at(-1),plain);api.start();
  pg.canvas.frame='A';api.stillStore();assert.equal(messages.at(-1),plain);
  assert.deepEqual(frames,[]);layers.auxPG='still';api.record(1);assert.deepEqual(frames,['A']);
  const take=session.capture;pg.canvas.frame='B';api.stillStore();
  assert.equal(stillBus.canvas.frame,'B');assert.equal(session.capture,take);assert.equal(messages.at(-1),warning);
  bus.pg=1;api.record(2);assert.deepEqual(frames,['A']);api.finish();assert.equal(session.bank[0],take);
  await api.play();assert.deepEqual(decoded,['A']);assert.equal(stillBus.canvas.frame,'A');
  pg.canvas.frame='C';api.stillStore();assert.equal(stillBus.canvas.frame,'C');assert.equal(messages.at(-1),plain);
  let localized;vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:m=>localized=m[warning]}}});
  assert.equal(localized?.length,5);assert.ok(localized.every(s=>typeof s==='string'&&s.trim()));
});

test('a zero-energy VJ feed stays opaque black without repainting on each advancing clock',()=>{
  const wall=read('live-stage/wall.js'), source=wall.slice(wall.indexOf('window.LiveVJ='),wall.indexOf('const wallFill='));
  function rig(){
    const controls={gain:0,speed:1,palette:'ice'}, writes=[], log=[], clouds=[];
    let trace=false;
    const norm=v=>v?.width&&v?.height?[v.width,v.height]:v?.stops??v;
    function paper(width,height){
      const canvas={width,height,black:false}, stack=[];
      if(width===768&&height===768)clouds.push(canvas);
      let alpha=1,blend='source-over',matrix=false,colour='#000';
      const audit=(op,args=[])=>{if(trace)log.push([op,...args.map(norm)]);};
      const gradient=(kind,args)=>{audit(kind,args);const stops=[];return {stops,addColorStop(i,c){audit('addColorStop',[i,c]);stops.push(i,c);}};};
      return new Proxy({canvas,save(){audit('save');stack.push([alpha,blend,matrix,colour]);},
        restore(){audit('restore');[alpha,blend,matrix,colour]=stack.pop();},
        get globalAlpha(){return alpha;},set globalAlpha(v){alpha=v;},
        get globalCompositeOperation(){return blend;},set globalCompositeOperation(v){blend=v;},
        get fillStyle(){return colour;},set fillStyle(v){colour=v;},
        measureText(s){audit('measureText',[s]);return {width:s.length*12};},
        createLinearGradient:(...args)=>gradient('linearGradient',args),createRadialGradient:(...args)=>gradient('radialGradient',args),
        fillRect(x,y,w,h){
          audit('fillRect',[x,y,w,h,colour,alpha,blend]);
          // Only a full, untransformed opaque fill on the default composite
          // proves that the preceding artwork no longer contributes pixels.
          canvas.black=!matrix&&alpha===1&&blend==='source-over'&&x===0&&y===0&&w===width&&h===height
            &&(colour==='#000'||colour==='rgba(0,0,0,1)');
        }},{
          get(o,k){return k in o?o[k]:(...args)=>{
            audit(k,args);
            if(['translate','rotate','scale'].includes(k))matrix=true;
            if(['stroke','fill','fillText','strokeText','drawImage'].includes(k))canvas.black=false;
          };},set(o,k,v){audit(k,[v]);o[k]=v;return true;}
        });
    }
    const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
    const c={window:{ProShow:{read:()=>({vjEnergy:controls.gain,vjSpeed:controls.speed})}},
      scenery:{},track:{world:{scene:'lumen',seed:5},zero:0,meta:{title:'Live'},audio:{energy:[190],energyRate:50}},
      frameLook:{shot:{}},opts:{fx:2},quickTweaks:{lessFx:false},session:{play:null},
      sourceShots:{parts:[{label:'verse',start:0,end:240}]},T:{LinearFilter:1},reusable:[],paper,
      texture:image=>({image,set needsUpdate(v){if(v)writes.push(image);}}),
      sin:Math.sin,cos:Math.cos,abs:Math.abs,pow:Math.pow,PI:Math.PI,tau:2*Math.PI,clamp,
      smooth:(a,b,v)=>clamp((v-a)/(b-a)),blend:(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u)};
    vm.runInNewContext(source,c);
    const tick=(t,m)=>c.window.LiveVJ.feed(t,{beat:.5,sec:'verse',energy:.6,hit:.25,ld:{
      plan:{style:'rock',events:[]},palette:controls.palette,left:[.2,.3,.9],right:[.8,.5,.2],back:[.1,.2,.3]}},m);
    return {c,controls,writes,clouds,tick,capture(fn){log.length=0;trace=true;try{fn();return JSON.stringify(log);}finally{trace=false;}}};
  }
  const a=rig(), cold=rig(), modes=Array.from(a.c.window.LiveVJ.allModes);
  assert.equal(modes.length,9);
  for(const [i,mode] of modes.entries()){
    const t=i*8+1, before=a.writes.length, oldClouds=a.clouds.length;
    const original=a.tick(t,mode);cold.tick(t,mode);
    assert.ok(original.image.black);
    for(const dt of [.01,.02,1.75,-.12]){assert.equal(a.tick(t+dt,mode),original);assert.ok(original.image.black);}
    assert.equal(a.writes.length,before+1,mode);
    if(mode==='eclipseVortex')assert.equal(a.clouds.length,oldClouds+2);
    // Palette and scene changes must still initialise the right canvas and per-look cache.
    a.controls.palette=cold.controls.palette='next'+i;
    a.tick(t+.7,mode);cold.tick(t+.7,mode);assert.equal(a.writes.length,before+2);
    if(mode==='eclipseVortex')assert.equal(a.clouds.length,oldClouds+4);
    a.c.scenery={};cold.c.scenery={};
    const replaced=a.tick(t+.8,mode);cold.tick(t+.8,mode);assert.notEqual(replaced,original);
    assert.ok(replaced.image.black);assert.equal(a.writes.length,before+3);
    // Not an epsilon cutoff: compare every captured Canvas command at the first positive frame
    // against the same feed in a fresh scene, then check later ticks and returning to zero.
    a.controls.gain=cold.controls.gain=.0001;
    cold.c.scenery={};
    assert.equal(a.capture(()=>a.tick(t+.9,mode)),cold.capture(()=>cold.tick(t+.9,mode)));
    assert.equal(replaced.image.black,false);assert.equal(a.writes.length,before+4);
    a.tick(t+1,mode);assert.equal(a.writes.length,before+5);
    a.controls.gain=cold.controls.gain=0;
    assert.equal(a.tick(t+2,mode),replaced);assert.ok(replaced.image.black);
    a.tick(t+3,mode);assert.equal(a.writes.length,before+6);
    a.c.quickTweaks.lessFx=true;assert.equal(a.tick(t+4,mode),null);a.c.quickTweaks.lessFx=false;
  }
});

test('A later explicit KEY 2/4 camera or still choice wins over a pending local image or clip',async()=>{
  class Node{
    constructor(){this.children=[];this.dataset={};this.classList={toggle:noop}}
    append(...v){this.children.push(...v)}add(v){this.append(v)}
    setAttribute(){}removeAttribute(){}addEventListener(){}
  }
  const pending=new Map(),released=[],events=[],drawn=[];
  const decode=file=>file.startsWith('wait')?new Promise((ok,no)=>pending.set(file,{ok,no})):Promise.resolve();
  class Vid extends Node{play(){return decode(this.src)}pause(){}load(){}}
  class Img extends Node{decode(){return decode(this.src)}}
  const listeners={},window={addEventListener:(n,f)=>listeners[n]=f,dispatchEvent:e=>{events.push(e.detail);listeners[e.type]?.(e)}};
  const nodes={},$=id=>nodes[id]??={},api={},opts={keySrc:0};
  const layers={index:1,fx:[0,1,2,3].map(()=>({src:0,value:1,pin:true})),next:[true,false,true,false,true]};
  const scope={api,window,$,layers,opts,document:{createElement:n=>n==='video'?new Vid():new Node()},Option:Node,
    URL:{createObjectURL:f=>f.name,revokeObjectURL:n=>released.push(n)},Image:Img,HTMLVideoElement:Vid,
    CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail})}},channels:[0,1,2,3],hasStill:true,
    bus:{autoKey:0},state:{interlude:false,pending:null},setLayer:noop,syncControls:noop,readLayer:noop,
    syncTools:noop,invalidate:noop,schedule:noop,dirty:false,plan:[],inset:{canvas:{}},stillBus:{canvas:{tag:'still'}},
    videos:()=>window.DeskMedia,feedCamera:(_,p,c)=>{c.canvas.tag=p.name},overlay:(_,img)=>drawn.push(img?.tag||img?.src)};
  const fly=read('live-stage/fly-desk.js'),desk=read('live-stage/desk.js'),lay=read('live-stage/layers.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  vm.runInNewContext(read('live-stage/desk-media.js')+'\n'+part(fly,' const slotsKey=',' const state=')+
    part(fly,' function source(i,l)',' function overlay(')+part(fly,' function paint(c,i,l',' // Pack K1')+
    part(fly,"window.addEventListener('deskmediachange'","   for(const prop of ['blend'")+
    part(desk,"for(const id of ['keySrc','ledSrc','lyricLayout'])"," on('macro'")+
    part(lay,"$('layerSrc').onchange="," for(const prop of ['alpha'")+'api.paint=paint;',scope);
  const media=window.DeskMedia,rows=new Map([0,1,3].map(i=>[i,media.mount(new Node(),i)]));
  const pick=(i,name)=>{const input=rows.get(i).children[0].children[1];input.files=name?[{name,type:name.endsWith('.png')?'image/png':'video/mp4'}]:[];input.onchange()};
  const select=(id,i,v)=>{layers.index=i;$(id).onchange({target:{value:v}})};
  const paint=i=>{api.paint({},i,layers.fx[i],0,[0,1,2,3].map(n=>({name:'CAM'+(n+1)})),layers.fx[i].value);return drawn.at(-1)};
  for(const [i,id,file,v,expected] of [[1,'keySrc','wait-1.mp4','3','CAM4'],[3,'layerSrc','wait-2.png','still','still'],
      [1,'layerSrc','wait-3.png','3','CAM4'],[3,'keySrc','wait-4.mp4','still','still']]){
    pick(i,'old.mp4');await wait();const old=media.get(i),other=i===3?1:3,elsewhere=layers.fx[other].src;
    const sent=events.length;pick(i,file);select(id,i,v);assert.equal(paint(i),expected);
    if(file==='wait-3.png'||file==='wait-4.mp4')pending.get(file).no(Error('late decode'));else pending.get(file).ok();
    await wait();assert.equal(paint(i),expected);assert.equal(media.get(i),old);
    assert.equal(released.filter(n=>n===file).length,1);assert.equal(events.length,sent);
    assert.equal(layers.fx[i].value,1);assert.equal(layers.next[i+1],true);assert.equal(layers.fx[other].src,elsewhere);
    pick(i,'again.mp4');await wait();assert.equal(paint(i),'again.mp4');
  }
  // Other slots, invalid signal choices and a canceled file picker cannot cancel a good request.
  pick(3,'wait-independent.mp4');select('layerSrc',1,'2');select('layerSrc',3,'missing');pick(3,null);
  pending.get('wait-independent.mp4').ok();await wait();assert.equal(paint(3),'wait-independent.mp4');
  pick(3,'wait-error.png');pending.get('wait-error.png').no(Error('current decode'));await wait();
  assert.equal(rows.get(3).children.find(n=>n.textContent==='無法解碼這張圖片')?.textContent,'無法解碼這張圖片');assert.equal(paint(3),'wait-independent.mp4');
  // Camera 1's selector updates the fallback only. Its pending media must still bind.
  pick(0,'wait-key1.mp4');select('keySrc',0,'2');pending.get('wait-key1.mp4').ok();await wait();
  assert.equal(opts.keySrc,2);assert.equal(paint(0),'wait-key1.mp4');
});

test('a delayed replay still only applies to the current take, song and operator action',async()=>{
  function desk(){
    const els=new Map(),pending=[],starts=[],paint=[],notices=[],handlers={},audioEvents={};
    const init=()=>{},node=id=>({id,value:'',disabled:false,classList:{toggle(){}},addEventListener(){},
      closest:s=>s.split(',').includes('#'+id)?{}:null,append(){},close(){}});
    const $=id=>{if(!els.has(id))els.set(id,node(id));return els.get(id)};
    const take=(name,still)=>({name,still,seed:1,start:2,end:8,letters:[],events:[{}],data:[]});
    const ctx={$,el:node,on:(id,f)=>{$(id).onclick=f},fill:init,fmt:String,print:(id,v)=>{$(id).textContent=v},
      clamp:(v,l,h)=>Math.max(l,Math.min(v,h)),params:{has:k=>k==='demo'},signature:null,press:init,
      audio:{currentTime:3,ended:false,addEventListener:(k,f)=>{audioEvents[k]=f}},cueKey:'song-A',hasStill:false,
      stillBus:{},opts:{},rigs:[],layers:{},liveLook:null,lineOverrides:new Map(),showSeed:1,copy:v=>v,
      blit:(_,image)=>paint.push(image.src),notice:m=>notices.push(m),invalidate:init,playSong:()=>starts.push(api.session.play?.take.name||'record'),
      addEventListener:(k,f)=>{handlers[k]=f},window:{},document:{body:{append(){}}},
      Image:class{decode(){return new Promise((ok,fail)=>pending.push({ok,fail}))}}};
    const api=vm.runInNewContext(read('live-stage/takes.js')+'\n'+read('live-stage/control.js')+
      '\n;recordFrame=()=>{};loadLetters=()=>{};setReplay=()=>{};({session,initTakes,initControl,pickPass,playPass,startPass,stopPass,cancelPendingReplay:typeof cancelPendingReplay==="function"?cancelPendingReplay:undefined})',ctx);
    api.initTakes();api.initControl();api.session.bank.push(take('A','image-A'),take('B','image-B'),take('C',null));api.pickPass(0);
    const event=(type,id)=>handlers[type]?.({target:$(id)});
    function host(){
      let message,reloads=0;
      const w={StageGpu:{onPlayback(fn){message=fn}},dispatchEvent:init,cancelPendingReplay:api.cancelPendingReplay};
      vm.runInNewContext(read('live-stage/integrations/host/client.js'),{window:w,EventTarget:class{},
        CustomEvent:class{},Event:class{},location:{reload(){reloads++}},performance:{now:()=>0},setInterval:init});
      return {message,version:v=>message({type:'track',version:v,source:{beatmap:{duration:60}}}),reloads:()=>reloads};
    }
    return {api,ctx,$,pending,paint,starts,notices,event,ended:()=>audioEvents.ended(),host};
  }
  const f=desk(),a=f.api.playPass();
  const loadingLabel=f.$('playPass').textContent,recordDisabled=f.$('recPass').disabled;
  f.api.pickPass(2);await f.api.playPass();f.pending[0].ok();await a;
  assert.deepEqual(f.paint,[]);assert.deepEqual(f.starts,['C']);assert.equal(f.api.session.play.take.name,'C');
  assert.equal(loadingLabel,'取消載入重播');assert.equal(recordDisabled,false);
  for(const reverse of [false,true]){
    const g=desk(),first=g.api.playPass();g.api.pickPass(1);const second=g.api.playPass();g.api.pickPass(0);const last=g.api.playPass(true);
    if(reverse){g.pending[2].ok();await last}
    g.pending[1].fail(Error('old'));g.pending[0].ok();await Promise.all([first,second]);
    if(!reverse){g.pending[2].ok();await last}
    assert.deepEqual(g.paint,['image-A']);assert.deepEqual(g.starts,['A']);assert.deepEqual(g.notices,[]);
    assert.equal(g.api.session.play.macro,true);assert.equal(g.ctx.audio.currentTime,3);
  }
  const bad=desk(),broken=bad.api.playPass();bad.pending[0].fail(Error('fixture bad image'));await broken;
  assert.equal(bad.notices.length,1);assert.deepEqual(bad.paint,[]);assert.deepEqual(bad.starts,[]);
  const labels={};vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:o=>Object.assign(labels,o)}}});
  for(const k of [bad.notices[0],'取消載入重播']){assert.equal(labels[k].length,5);assert.ok(labels[k].every(Boolean))}
  const retry=bad.api.playPass();bad.pending[1].ok();await retry;assert.deepEqual(bad.paint,['image-A']);
  assert.deepEqual(bad.starts,['A']);assert.equal(bad.ctx.audio.currentTime,2);
  for(const action of ['cancel','stop','record','pickAwayBack','songKey','ended','pagehide','ftb','deskRescue','resume','seek','wait','reload']){
    const g=desk(),h=g.host();h.version('A');const first=g.api.playPass();
    if(action==='cancel')await g.$('playPass').onclick();
    else if(action==='stop')g.api.stopPass();
    else if(action==='record')g.api.startPass();
    else if(action==='pickAwayBack'){g.api.pickPass(1);g.api.pickPass(0)}
    else if(action==='songKey')g.ctx.cueKey='B';
    else if(action==='ended')g.ended();
    else if(action==='wait')h.message({type:'wait',idle:false});
    else if(action==='reload'){h.version('A');assert.equal(g.$('playPass').textContent,'取消載入重播');h.version('B');assert.equal(h.reloads(),1)}
    else g.event(action==='pagehide'?'pagehide':action==='seek'?'input':'click',action);
    g.pending[0].ok();await first;
    assert.deepEqual(g.paint,[],action);assert.deepEqual(g.starts,action==='record'?['record']:[],action);
    assert.equal(g.api.session.play,null,action);assert.equal(!!g.api.session.capture,action==='record',action);
    assert.equal(g.ctx.audio.currentTime,3,action);
  }
});

test('A preloaded break clip drives full program frames only while the break is on air',async()=>{
  const nop=()=>{},state={interlude:false,pending:null};
  let now=0,frames=0,sends=0,pg=0,pv=0;
  class El {
    constructor(){this.children=[];this.dataset={};this.classList={toggle:nop}}
    append(...nodes){this.children.push(...nodes)}
    add(n){this.append(n)}
    setAttribute(){} addEventListener(){} removeAttribute(){}
  }
  class Video extends El {
    constructor(){super();this.paused=true}
    async play(){this.paused=false}
    pause(){this.paused=true}
    load(){}
  }
  let onMediaChange=null;
  const window={addEventListener:nop,dispatchEvent:e=>onMediaChange?.(e)};
  const document={hidden:false,createElement:t=>t==='video'?new Video():new El()};
  vm.runInNewContext(read('live-stage/desk-media.js'),{window,document,HTMLVideoElement:Video,Option:El,
    CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail}},URL:{createObjectURL:()=>'blob:fixture',revokeObjectURL:nop}});
  const media=window.DeskMedia;
  async function loadClip(i){
    const deck=media.mount(new El(),i),file=deck.children[0].children[1];
    const ready=new Promise(resolve=>{onMediaChange=e=>{
      if(e.type==='deskmediachange'&&e.detail.index===i&&e.detail.ready){onMediaChange=null;resolve()}
    }});
    file.files=[{name:'break.mp4',type:'video/mp4'}];file.onchange();
    await ready;
    return media.get(i)
  }
  const fly=read('live-stage/fly-desk.js');
  const output=vm.runInNewContext('('+fly.slice(fly.indexOf('function output('),fly.indexOf('function pvEvents(')).trim()+')',{
    state,window,bus:{fade:0},opts:{lyrics:false},rescueBust:{active:false},videos:()=>media,
    artLevel:()=>0,paint:nop,mix:()=>0,staged:()=>({}),overlay:(preview,img)=>{if(img){if(preview)pv++;else pg++}}
  });
  const ctx={window,document,program60:true,programDue:()=>true,stageOutput:{holding:()=>false},
    nowSec:()=>now,FlyDesk:{state},dirty:false,bus:{},layerBusy:()=>false,audio:{paused:true,currentTime:1},
    monitors:{},layerMoving:false,thumbTime:1,view:'pro',lastPaused:true,lastTick:-1,
    tickBus:nop,tickLayers:nop,follow:nop,dispatchTick:nop,setReplay:nop,recordFrame:nop,preflightNext:nop,
    redraw(){frames++;output(false,1,[],0,{},0,false);output(true,1,[],0,{},0,true)},
    dispatch:{},updateReadout:nop,idleMonitor:nop,tickEditor:nop,scheduleStageLoop:nop};
  window.ObsSync={recordPerfFrame:nop,broadcast:()=>sends++};
  const desk=read('live-stage/desk.js');
  const tick=vm.runInNewContext('('+desk.slice(desk.indexOf('function loop('),desk.indexOf('\n(async()=>',desk.indexOf('function loop('))).trim()+')',ctx);
  function step(n){const before=frames;for(let i=0;i<n;i++){now+=1/60;tick(now*1000)}assert.equal(frames,sends);return frames-before}
  assert.equal(step(4),0);
  const first=await loadClip(4);assert.equal(first.muted,true);assert.equal(first.loop,true);assert.equal(first.paused,false);
  assert.equal(step(60),0);
  state.interlude=true;assert.equal(step(60),60);assert.equal(pg,60);assert.equal(pv,0);
  state.interlude=false;ctx.dirty=true;assert.equal(step(8),1);assert.equal(first.paused,false);
  ctx.bus.run={};assert.equal(step(4),4);ctx.bus.run=null;
  ctx.audio.paused=false;assert.equal(step(4),4);ctx.audio.paused=true;
  let other=await loadClip(1);assert.equal(step(8),8);other.pause();assert.equal(step(8),0);
  ctx.program60=false;state.interlude=true;ctx.lastTick=-1;assert.equal(step(60),30);
  state.interlude=false;assert.equal(step(60),0);assert.equal(pg,90);assert.equal(pv,0);
  const replacement=await loadClip(4);assert.equal(first.paused,true);assert.equal(replacement.paused,false);
  state.interlude=true;replacement.onerror();assert.equal(media.get(4),null);assert.equal(step(8),0);
});

test('Hosted track reload carries only an operator-held FTB through the first newly received PGM frame',async()=>{
  const site='http://127.0.0.1:17420', href=site+'/index.html?host=1&gpu=1';
  const dir=read('live-stage/director.js'),desk=read('live-stage/desk.js'),mixer=read('live-stage/mixer.js'),gpu=host('stage-gpu.cjs');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const song=(version,id)=>({type:'track',version,source:{meta:{id},beatmap:{duration:20}}});
  class Bitmap {constructor(label){this.label=label;this.width=1920;this.height=1080}close(){}}
  function session(initial=song('v1','A')){
    const sink=[],raf=[],notices=[],screen=new EventTarget(),ipcMain=new EventEmitter(),process=new EventEmitter();
    const handlers=new Map();ipcMain.handle=(k,f)=>handlers.set(k,f);process.connected=true;
    let n=0,view,breakReload=false;
    const frame=()=>({url:href});
    const wc={mainFrame:frame(),send:(chan,packet)=>view.emit(chan,{},packet),reload:()=>{
      if(breakReload)throw Error('synthetic unavailable');n++;navigate({isMainFrame:true,isSameDocument:false});
    }};
    const native=vm.createContext({ipcMain,process,desk:{webContents:wc,isDestroyed:()=>false},site});
    vm.runInContext("let listening=false,quitting=false,enabled=false,pending=0;"+
      part(gpu,'let generation=0,trimInputAt','let metrics=')+
      part(gpu,'let largeInput=false','function controlsInput(')+
      part(gpu,'let source,clock,ending,waiting','function reserve()')+part(gpu,'function send(packet){',"ipcMain.on('stage-preview'")+
      (gpu.includes("ipcMain.handle('stage-track-reload-black'")?part(gpu,"ipcMain.handle('stage-track-reload-black'",'function closeStage(){'):'')+
      part(gpu,"process.on('message',msg=>{",'let outputRequested='),native);
    const navigate=vm.runInContext('e=>{'+part(gpu,'   if(!e.isMainFrame||e.isSameDocument)return;','\n });')+'}',native);
    const update=p=>process.emit('message',p);
    update(initial);
    vm.runInNewContext(read('live-stage/integrations/obs/pgm.js'),{window:screen,
      document:{documentElement:{style:{}},querySelector:()=>({getContext:()=>({transferFromImageBitmap:b=>sink.push(b.label)})})},
      URLSearchParams,location:new URL(site+'/obs.html?native=1'),ImageBitmap:Bitmap,requestAnimationFrame:cb=>raf.push(cb)});
    function port(w,p){const e=new Event('message');Object.assign(e,{source:w,origin:site,data:'stage-port',ports:[p]});w.dispatchEvent(e)}
    function doc(){
      const w=new EventTarget(),buttons=new Map(),renderer=view=new EventEmitter(),clock={now:0};
      wc.mainFrame=frame();const e={sender:wc,senderFrame:wc.mainFrame};
      renderer.send=(k,...v)=>ipcMain.emit(k,e,...v);
      renderer.invoke=async(k,...v)=>handlers.get(k)?.(e,...v);
      const loc=new URL(href);loc.reload=()=>wc.reload();
      let pixel='unset',id;
      const pg={save:noop,restore:noop,canvas:{width:1920,height:1080},fillRect(){if(this.globalAlpha===1)pixel='BLACK'}};
      const document={body:{dataset:{},style:{}},addEventListener:noop,getElementById:()=>pg.canvas};
      vm.runInNewContext(host('gpu-preload.cjs'),{window:w,document,location:loc,require:()=>({ipcRenderer:renderer,
        sharedTexture:{setSharedTextureReceiver:noop},contextBridge:{exposeInMainWorld:(k,v)=>{w[k]=v}}})});
      const ctx=vm.createContext({window:w,document,location:loc,performance:{now:()=>clock.now},nowSec:()=>clock.now/1000,
        URLSearchParams,CustomEvent,Event,EventTarget,setTimeout:noop,clearTimeout:noop,setInterval:noop,addEventListener:w.addEventListener.bind(w),
        createImageBitmap:async()=>new Bitmap(pixel),notice:text=>notices.push(text),on:(k,fn)=>buttons.set(k,fn),
        mix:(a,b,r)=>a+(b-a)*r,smooth:(a,b,r)=>Math.min(1,Math.max(0,(r-a)/(b-a))),W:1920,H:1080,pg,
        wallFocus:{active:false},holdLyrics:false,covered:false,refreeze:false,FlyDesk:{output:noop},frameLook:{},talk:false,poses:[],t:0,pgm:{},level:0,still:null,
        cleanFeed:{canvas:{}},black:0,setMacro:noop,makeShow:noop,release:noop,syncControls:noop,baseline:{},opts:{lyrics:false},blit(){pixel='VISIBLE '+id}});ctx.composite=ctx.cleanFeed;
      vm.runInContext(host('client.js'),ctx);
      const bus=vm.runInContext(part(dir,'const bus={','const rescueBust=')+'let dirty;'+part(dir,'function toggleBlack(','// Public Live Stage API')+
        part(desk,"on('ftb'","on('key1'")+part(desk,"on('reset'","on('resume'")+';bus',ctx);
      vm.runInContext(read('live-stage/obs-sync.js'),ctx);
      return {bus,click:()=>buttons.get('ftb')(),reset:()=>buttons.get('reset')(),dip:()=>{ctx.black=1},transport:action=>w.StageHost.transport(action),
        retireWith:retireInput=>{w.PerformerSource={retireInput}},
        async boot(){
          id=await vm.runInContext('(async()=>{let songSource;'+part(desk,'songSource=await window.StageHost.source()',"}else if(params.has('open'))")+
            ';return songSource.meta.id})()',ctx);
        },
        link(){const tx={close:noop,postMessage:b=>rx.onmessage({data:b})},rx={close:noop,postMessage:ack=>tx.onmessage?.({data:ack})};port(screen,rx);port(w,tx)},
        async paint(ms){
          clock.now=ms;
          vm.runInContext('tickBus(nowSec());(()=>{'+part(mixer,'const fadeOutput=',' if(still){')+
            part(mixer,' if((!bus.frozen||refreeze||covered)&&composite!==cleanFeed)',' fadeOutput(pg,Math.max(bus.fade,black));')+
            ' fadeOutput(pg,Math.max(bus.fade,black));})()',ctx);
          w.ObsSync.recordPerfFrame(1);await wait();while(raf.length)raf.shift()();return {desk:pixel,pgm:sink.at(-1),frames:sink.length};
        }};
    }
    return {doc,update,sink,notices,count:()=>n,fail:on=>{breakReload=on}};
  }
  for(const [mode,next,initial] of [['manual','B'],['fading','C'],['reset','B'],['manual','A'],['manual','B',{type:'wait',idle:true}],['preboot','B'],['none','B'],['replay','B'],['dip','B'],['released','B']]){
    const h=session(initial),a=h.doc();await a.boot();a.link();
    const first=await a.paint(0);assert.equal(first.pgm,'VISIBLE '+(initial?'standby':'A'));
    const held=mode==='manual'||mode==='preboot'||mode==='fading';
    if(held||mode==='released'||mode==='reset')a.click();
    if(mode==='replay')Object.assign(a.bus,{fade:1,ftb:true});
    if(mode==='dip')a.dip();
    const prior=await a.paint(mode==='fading'?20:800);
    if(mode==='reset')a.reset();
    if(mode==='released')a.click(); // The explicit fade-up has started; it is not a request to hold black.
    h.update(song('v2',next));await wait();assert.equal(h.count(),1);
    let b=h.doc(),id=next;
    if(mode==='preboot'){id='C';h.update(song('v3',id));await wait();assert.equal(h.count(),2);b=h.doc()}
    await b.boot();
    const wanted=held?'BLACK':'VISIBLE '+id;
    assert.deepEqual(await b.paint(0),{desk:wanted,pgm:prior.pgm,frames:prior.frames},mode+' while unlinked');
    b.link();const delivered=await b.paint(20);assert.deepEqual(delivered,{desk:wanted,pgm:wanted,frames:prior.frames+1},mode+' first frame');
    assert.equal((await b.paint(1200)).pgm,wanted);
    if(held){b.click();assert.equal((await b.paint(2200)).pgm,'VISIBLE '+id)}
  }
  for(const reject of [false,true]){
    const h=session(),a=h.doc();await a.boot();a.link();a.click();await a.paint(900);
    let release,calls=0;
    a.retireWith(()=>{calls++;return new Promise((ok,fail)=>{release=reject?fail:ok})});
    h.update(song('v2','B'));h.update(song('v3','C'));await wait();
    assert.equal(calls,1);assert.equal(h.count(),0,'keep the renderer alive for pending texture releases');
    release();await wait();assert.equal(h.count(),1);
    const b=h.doc();await b.boot();b.link();assert.equal((await b.paint(0)).pgm,'BLACK');
    b.click();assert.equal((await b.paint(1200)).pgm,'VISIBLE C','use the latest song after retirement');
  }
  const h=session(),a=h.doc();await a.boot();a.link();a.click();await a.paint(900);h.fail(true);
  h.update(song('v2','B'));await wait();assert.equal(h.count(),0);assert.equal((await a.paint(1000)).pgm,'BLACK');
  assert.ok(h.notices.some(s=>s.includes('OBS')));assert.equal((await a.transport('play')).ok,false);
  const count=h.notices.length;h.update(song('v2','B'));await wait();assert.equal(h.notices.length,count,'no retries on the same failure');
  h.fail(false);h.update(song('v3','C'));await wait();assert.equal(h.count(),1);
  const b=h.doc();await b.boot();b.link();assert.equal((await b.paint(0)).pgm,'BLACK');
  const fresh=session(song('v1','New')),c=fresh.doc();await c.boot();c.link();assert.equal((await c.paint(0)).pgm,'VISIBLE New');
  b.reset();assert.equal((await b.paint(1000)).pgm,'VISIBLE C');
  h.update(song('v4','D'));await wait();const d=h.doc();await d.boot();d.link();assert.equal((await d.paint(0)).pgm,'VISIBLE D');
});

test('a desk FTB holds program black across recorded cue changes and replay end until the operator fades back',async()=>{
  const take=read('live-stage/takes.js'),desk=read('live-stage/desk.js'),dir=read('live-stage/director.js'),mixSrc=read('live-stage/mixer.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const fade=part(mixSrc,' const fadeOutput=',' if(still){');
  const program=mixSrc.match(/fadeOutput\(pg,Math\.max\(bus\.fade,black\)\)/);assert.ok(program);
  function board(){
    const handlers={},bus={level:0,pg:0,pv:0,fade:0,ftb:false,blackRun:null},session={bank:[],selected:0};
    const entry=(t,pg,opacity)=>({t,pg,pv:1-pg,level:0,transition:'mix',fade:opacity,frozen:pg===1,values:[],opt:0,settings:1,rig:2,cue:3});
    const data=[{place:'studio'},{me:{},next:[true],fx:[]},[{},{}],{start:0,end:4}];
    session.bank.push({start:0,end:4,seed:0,letters:[],data,events:[entry(0,0,0),entry(1,1,0),entry(2,0,.25),entry(3,1,1),entry(3.75,0,0)]});
    const nop=()=>{},audio={currentTime:0,ended:false},steps=[];
    const ctx={wallFocus:{active:false},bus,session,audio,window:{},baseline:{place:'studio'},W:10,H:10,setMacro:nop,
      on:(id,fn)=>{handlers[id]=fn},$:(id)=>({value:id==='rangeTo'?'4':'0'}),clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),
      smooth:(a,b,x)=>Math.min(1,Math.max(0,(x-a)/(b-a))),mix:(a,b,x)=>a+(b-a)*x,nowSec:()=>audio.currentTime,
      currentPass:()=>session.bank[0],prepareLetters:nop,resolveShowWall:nop,reindexCameras:nop,rebuildSources:nop,makeShow:nop,
      cancelDispatch:nop,resetManualLayers:nop,follow:nop,syncControls:nop,takeTally:nop,invalidate:nop,playSong:()=>steps.push('play')};
    const api=vm.runInNewContext(`
      let opts={...baseline},rigs=[{},{}],layers={},liveLook=null,showSeed=0,preparedLevel,dirty;
      const busRig=new Map(),macros=[],lineOverrides=new Map(),authored=[],dispatch={},FlyDesk={reset(){}};
    `+part(dir,'function release()','function setManualLevel(')+part(dir,'function toggleBlack(','// Public Live Stage')+
      part(take,'function loadLetters(','function takeTally(')+
      part(desk," on('ftb',"," on('key1',")+part(desk," on('reset',"," on('resume',")+fade+`
      ;({play:playPass,stop:stopPass,step(t){audio.currentTime=t;tickBus(t);setReplay(t)},
        remote:()=>toggleBlack(),opacity(){const pg={save(){},restore(){},fillRect(){}},black=0;
        `+program[0]+`;return pg.globalAlpha||0}})
    `,ctx);
    return {api,bus,session,steps,click:()=>handlers.ftb(),reset:()=>handlers.reset()};
  }

  // A configured FTB key uses the same button as the mouse. Other replay
  // controls, typing, open dialogs, held keys and Basic mode stay protected.
  const keyed=board(),ui=new EventTarget(),buttons={ftb:0,cut:0};
  let dialog=false;
  const deps={window:ui,session:keyed.session,view:'pro',transitions:{},ProCamera:{all:()=>[]},
    localStorage:{getItem:()=>JSON.stringify({ftb:'Shift+KeyB'})},
    document:{body:{},querySelector:()=>dialog?{}:null,addEventListener:noop},MutationObserver:class{observe(){}},
    $:id=>({click(){if(id==='ftb'){buttons.ftb++;keyed.click()}else if(id==='cut')buttons.cut++}})};
  ui.ProShow={release:noop,arenaKeys:[],rate:{},catalog:Object.fromEntries(
    ['ld','section','sweep','palette','light','laser','wall','typeStyle'].map(id=>[id,[]])),titles:{}};
  vm.runInNewContext(read('live-stage/hotkeys.js'),deps);ui.StageKeys.init();
  function key(code='KeyB',opt={},typing=false){
    const event=new Event('keydown',{cancelable:true});
    Object.assign(event,{code,shiftKey:code==='KeyB',getModifierState:()=>false,composedPath:()=>[{closest:()=>typing}]},opt);
    ui.dispatchEvent(event);
  }
  assert.equal(ui.StageKeys.label('ftb','pro'),'Shift + B');
  await keyed.api.play();dialog=true;key();dialog=false;
  key('KeyB',{repeat:true});key('KeyB',{isComposing:true});key('KeyB',{},true);
  deps.view='basic';key();deps.view='pro';key('Enter');
  assert.deepEqual(buttons,{ftb:0,cut:0});
  key();keyed.api.step(1);keyed.api.step(2);keyed.api.step(4.1);
  assert.deepEqual(buttons,{ftb:1,cut:0});assert.equal(keyed.session.play,null);assert.equal(keyed.api.opacity(),1);
  await keyed.api.play();key();keyed.api.step(1);assert.equal(keyed.api.opacity(),0);
  for(const before of [false,true])for(const finish of ['manual','end']){
    const h=board();if(before)h.click();
    await h.api.play();if(!before)h.click();h.api.step(.35);
    assert.ok(h.api.opacity()>0&&h.api.opacity()<1);assert.equal(h.session.play.take,h.session.bank[0]);
    h.api.step(1);assert.equal(h.api.opacity(),1);assert.equal(h.bus.ftb,true);
    assert.equal(h.bus.pg,1);assert.equal(h.bus.frozen,true); // Other recorded actions continue.
    h.api.step(2);assert.equal(h.api.opacity(),1);assert.equal(h.bus.pg,0);
    if(finish==='end')h.api.step(4.1);else h.api.stop();
    assert.equal(h.session.play,null);assert.equal(h.api.opacity(),1);assert.equal(h.bus.ftb,true);
    await h.api.play();assert.equal(h.api.opacity(),1); // Replaying again does not lift the manual black.
    h.click();h.api.step(.3);assert.equal(h.bus.ftb,false);assert.ok(h.api.opacity()>0&&h.api.opacity()<1);
    h.api.stop();h.api.step(1);assert.equal(h.api.opacity(),0);assert.equal(h.steps.length,2);
  }
  const fading=board();await fading.api.play();fading.click();fading.api.step(1.75);fading.click();fading.api.step(2);
  assert.ok(fading.api.opacity()>.5&&fading.api.opacity()<1);assert.equal(fading.bus.pg,0);
  fading.api.step(2.6);assert.equal(fading.api.opacity(),0);fading.api.step(3);assert.equal(fading.api.opacity(),1);
  const ordinary=board();await ordinary.api.play();ordinary.api.step(2);assert.equal(ordinary.api.opacity(),.25);
  ordinary.api.step(3);assert.equal(ordinary.api.opacity(),1);ordinary.api.step(3.75);assert.equal(ordinary.api.opacity(),0);
  ordinary.api.stop();ordinary.api.remote();await ordinary.api.play();assert.equal(ordinary.api.opacity(),0); // A sync toggle is not a desk gesture.
  const rapid=board();await rapid.api.play();rapid.click();rapid.api.step(.2);rapid.click();rapid.api.step(.4);
  assert.ok(rapid.api.opacity()>0&&rapid.api.opacity()<1);rapid.api.step(1);assert.equal(rapid.api.opacity(),0);
  rapid.api.step(2);assert.equal(rapid.api.opacity(),.25); // A later recorded cue owns black again after a completed fade back.
  rapid.click();rapid.reset();rapid.api.step(3);assert.equal(rapid.api.opacity(),1);rapid.api.step(3.75);assert.equal(rapid.api.opacity(),0);
});

test('Hosted song unload and idle retries cannot silently replace the fixed rescue camera with chat',async()=>{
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
    const window=new EventTarget(),buttons={};let receive,reloads=0,invalidated=0;
    window.StageGpu={onPlayback(fn){receive=fn}};
    window.ready=false;
    const blit=(out,img)=>{out.canvas.ops=img.ops.slice()};
    let settled=0;const captions=[],walls=[],light=[];
    const panel={fillRect:nop,save:nop,restore:nop,drawImage:image=>{if(image.lyric)walls.push(image.lyric)}};
    const wallMap={},wallGroup={};
    const deps={HazeWall:{set:noop},quickTweaks:{},smooth:(a,b,x)=>Math.min(1,Math.max(0,(x-a)/(b-a))),paper:()=>Object.assign(surface(),{clearRect:noop}),buildLedOverlay:()=>({fillRect:noop,clearRect:noop,canvas:{}}),stageProfile:()=>({}),scenery:{userData:{}},window,W,H,bus,layers,program60:fast,view:'pro',world:{scene:'studio'},dispatch:{},
      params:new URLSearchParams(),EventTarget,Event,CustomEvent,URLSearchParams,performance:{now:()=>performance.now()+settled*1000},nowSec:()=>performance.now()/1000+settled,setInterval:nop,location:{reload(){reloads++}},atShot:()=>0,plan:[{rig:{},end:10}],opts:{keySrc:0,opacity:0,lyrics:true},player:{material:{}},
      camera:()=>({}),channels,programRig:i=>rigs[i],limitAxis:v=>v,
      poseFor:r=>r.choice==='rescueBust'?{x:0,camera:'half-body'}:r.choice==='talk'?{x:0,camera:'talk'}:r,
      FlyDesk:{state:{program:{},pending:null},adjust:p=>p,preview:p=>p,memoryFeed:nop},
      mixLevel:()=>0,opacityOf:()=>0,previewDue:()=>true,thumbnailVisible:()=>false,previewShot:null,
      A,B,pg,auxBus:surface(),auxFeed:surface(),stillBus,hasStill:true,cleanFeed:surface(),mixScratch:surface(),stageOutput:{accept:()=>true},
      blit,clamp:(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),smallFeeds:rigs.map(surface),thumbTime:1,
      stageShow:nop,updateScreens:nop,track:{world:{scene:'arena'}},backdrop:{group:wallGroup},buildWall:()=>({group:wallGroup,panel,map:wallMap,screen:{clock:{},mesh:{}}}),
      LiveLighting:{score:(_t,_p,look)=>{light.push(look.light);return {}}},LiveVJ:{integrated:()=>false,feed:()=>null},
      drawWallType:(_c,look)=>walls.push(look.line.text),feedCamera:(_t,p,out)=>{out.canvas.ops=[p.camera]},
      mixCameras:out=>blit(out,A.canvas),drawPreview:nop,refreshMonitors:nop,syncExternalMonitors:nop,
      paintLayers:nop,prepareDSK:nop,planFrame:()=>({wall:'text',light:'fixture',active:true,art:{lyric:'old'},line:{text:'old'},shot:{}}),
      state:{pending:null},staged:()=>({src:0,scale:100,x:0,y:0,feather:0,crop:0,mask:'none'}),
      artLevel:i=>i===2?1:0,paint:nop,videos:()=>null,drawDSK:()=>captions.push('old'),mix:(a,b,r)=>a+(b-a)*r,invalidate:()=>invalidated++,frameLook:{},notice:nop,update:nop,on:(id,fn)=>{buttons[id]=fn}};
    const ctx=vm.createContext(deps);
    vm.runInContext(host('client.js'),ctx);
    deps.audio=window.StageHost.audio;
    const dir=read('live-stage/director.js');
    const button=readPart('fly-desk.js',"on('deskRescue'","\n");
    vm.runInContext(functions+dir.slice(dir.indexOf('window.LiveStageAPI={'))+button+
      readPart('wall.js','function updateWall(','function stageTypography(')+
      readPart('fly-desk.js','function output(','function pvEvents()'),ctx);
    deps.FlyDesk.output=ctx.output;
    vm.runInContext(read('live-stage/talk-camera.js'),ctx);
    const camera=window.TalkCamera;
    deps.audio.onplay=deps.audio.onpause=()=>camera.clock(deps.audio.paused?'pause':'play');
    deps.audio.onended=()=>camera.clock('ended');
    // Use the real player panel's source/clock/unload packets and the private parent validation.
    const owner=new EventTarget(),packets=[];let observe,scheduled,playing=true;
    const source=id=>({id,entryId:id+'-row',title:id,duration:20,parsedLyrics:[{time:1000,text:'old'}]});
    let current=source('A');
    const child=Object.assign(new EventEmitter(),{connected:true,pid:732,send:(p,cb)=>{packets.push(p);receive(p);cb()}});
    const parent=createLiveStage({app:{isPackaged:true},platform:'win32',start:()=>child,notify:p=>observe(p)});
    const AppShared={state:{currentOffsetMs:0},isPlaying:()=>playing,getPlaybackRate:()=>1,getPlaybackPositionMs:()=>4000};
    owner.ElitesandShell={liveStageSupported:true,liveStage:async()=>parent.state(),onLiveStageStatus(fn){observe=fn;return nop},sendStageClock:p=>parent.forward(p)};
    Object.assign(owner,{AppShared,VKState:{getCurrentTrack:()=>current}});
    const beatmap={ok:true,bpm:120,beats:[0,.5],energy:[32,40],energyRate:10};
    vm.runInNewContext(read('public/js/app-live-stage.js'),{window:owner,AppShared,document:{readyState:'loading'},
      AbortController,PinAuth:{fetchWithPin:async path=>{assert.ok(path.startsWith('/beatmap/'));return {ok:true,json:async()=>beatmap}}},
      setInterval:nop,clearInterval:nop,clearTimeout:nop,setTimeout:fn=>{scheduled=fn;return 1},console});
    const changeSong=async(next,event)=>{current=next;owner.dispatchEvent(new Event(event));assert.equal(typeof scheduled,'function');
      const run=scheduled;scheduled=null;run();await wait()};
    parent.open();child.emit('message',{type:'ready'});await wait();
    const packetA=packets.find(p=>p.type==='track'),version=packetA.version;
    assert.equal(packetA.source.meta.id,'A');assert.equal(window.StageHost.hasTrack,true);
    camera.start();window.ready=true;
    const frame=()=>{
      // This test is about which camera is held, so let the short dissolve finish first.
      ctx.redraw(deps.audio.currentTime,1);settled+=10;
      captions.length=0;walls.length=0;ctx.redraw(deps.audio.currentTime,1);
      return {image:pg.canvas.ops.slice(),lyrics:captions.includes('old')}};
    layers.auxPG='';
    assert.deepEqual(frame(),{image:['cam0'],lyrics:true});
    buttons.deskRescue();
    assert.deepEqual(frame(),{image:['half-body'],lyrics:true});
    // An intentional chat click still overrides rescue during the song.
    camera.set(true);assert.deepEqual(frame(),{image:['talk'],lyrics:false});
    camera.configure({hideLyrics:false});assert.deepEqual(frame(),{image:['talk'],lyrics:true});
    camera.configure({hideLyrics:true});camera.set(false);
    receive({type:'clock',version,playing:false,time:4,rate:1,sentAt:Date.now()});
    assert.deepEqual(frame(),{image:['half-body'],lyrics:true},'ordinary pause still keeps lyrics');
    assert.deepEqual(walls,['old']);
    const before=invalidated;
    playing=false;await changeSong(null,'track:unloaded');
    assert.equal(packets.at(-1).type,'wait');assert.equal(packets.at(-1).idle,true);assert.equal(window.StageHost.hasTrack,false);
    assert.deepEqual({held:window.LiveStageAPI.isRescueBust(),...frame()},
      {held:true,image:['half-body'],lyrics:false},'unloaded song cannot replace fixed rescue or retain its prior lyric');
    assert.ok(invalidated>before,'paused input must repaint when the track unloads');
    assert.deepEqual(walls,[]);assert.equal(light.at(-1),'fixture');
    assert.equal(deps.opts.lyrics,true,'the configured lyric preference is not changed');
    // Resubscribe to an already accepted version without moving its paused clock:
    // the loop must repaint again, but duplicate track notifications stay cheap.
    const idleTime=deps.audio.currentTime,idleDirty=invalidated;
    receive(packetA);
    assert.equal(deps.audio.currentTime,idleTime);assert.equal(deps.audio.paused,true);
    assert.equal(invalidated,idleDirty+1);
    assert.deepEqual(frame(),{image:['half-body'],lyrics:true});
    receive(packetA);assert.equal(invalidated,idleDirty+1);
    receive({type:'wait',idle:true,failed:true});
    assert.deepEqual(frame(),{image:['half-body'],lyrics:false});
    camera.configure({auto:false});receive({type:'wait',idle:true});
    assert.deepEqual(frame(),{image:['half-body'],lyrics:false},'same safety even with automatic chat disabled');
    camera.configure({auto:true});
    receive({type:'track',version,source:{beatmap:{duration:20}}});
    receive({type:'clock',version,playing:true,time:17,rate:1,sentAt:Date.now()});
    receive({type:'ended',version});receive({type:'wait',idle:true});
    assert.deepEqual(frame(),{image:['half-body'],lyrics:false},'naturally ended while held also remains fixed');
    buttons.deskRescue();assert.equal(window.LiveStageAPI.isRescueBust(),false);
    assert.deepEqual(frame(),{image:['cam0'],lyrics:false},'release on idle cannot resurrect retired lyrics');
    assert.deepEqual(walls,[]);assert.equal(light.at(-1),'fixture');
    camera.configure({hideLyrics:false});camera.set(true);
    assert.deepEqual(frame(),{image:['talk'],lyrics:false},'manual chat cannot show an unloaded song');
    camera.configure({hideLyrics:true});
    camera.set(true);assert.deepEqual(frame(),{image:['talk'],lyrics:false});
    camera.set(false);
    receive({type:'track',version,source:{beatmap:{duration:20}}});
    receive({type:'clock',version,playing:true,time:18,rate:1,sentAt:Date.now()});
    receive({type:'ended',version});assert.deepEqual(frame(),{image:['talk'],lyrics:false},'ordinary natural end enters chat');
    receive({type:'clock',version,playing:true,time:12,rate:1,sentAt:Date.now()});
    assert.deepEqual(frame(),{image:['cam0'],lyrics:true},'normal next play leaves automatic chat');
    receive({type:'wait',idle:true});assert.deepEqual(frame(),{image:['talk'],lyrics:false},'ordinary explicit unload enters chat');
    buttons.deskRescue();
    assert.deepEqual(frame(),{image:['half-body'],lyrics:false});
    const n=reloads;
    await changeSong(source('B'),'track:loaded');
    assert.equal(reloads,n+1);
    const packetB=packets.filter(p=>p.type==='track').at(-1);assert.equal(packetB.source.meta.id,'B');
    // Navigation is asynchronous: exercise one old-document paint before the new document takes over.
    assert.deepEqual({current:window.StageHost.hasTrack,...frame(),wall: walls.slice()},
      {current:false,image:['half-body'],lyrics:false,wall:[]},'the old document cannot accept the next song before reload');
    const nextDoc=new EventTarget();
    nextDoc.StageGpu={onPlayback:fn=>fn(packetB)};
    vm.runInNewContext(host('client.js'),{window:nextDoc,EventTarget,CustomEvent,Event,performance,setInterval:nop});
    assert.equal(nextDoc.StageHost.hasTrack,true);assert.equal((await nextDoc.StageHost.source()).meta.id,'B');
    // Independent desktop-free rehearsal has no StageHost. The same render path keeps its ordinary lyric.
    delete window.StageHost;deps.audio={currentTime:4,duration:20,paused:true};
    vm.runInContext(read('live-stage/talk-camera.js'),ctx);
    window.LiveStageAPI.toggleRescueBust(false);
    buttons.deskRescue();assert.deepEqual(frame(),{image:['half-body'],lyrics:true});assert.deepEqual(walls,['old']);
    const close=parent.close();child.emit('exit',0);await close;
  }
});

test('A VTS GPU frame at a new resolution needs a matching measured grid before replacing the accepted performer',async()=>{
  // Real GPU-sidecar pump, renderer queue, calibration and player geometry.
  // The GPU imports, frames and shapes are inert synthetic fixtures.
  const worker=host('stage-gpu.cjs');
  const start=worker.indexOf('let largeInput=false,'),end=worker.indexOf('// Sample at three phases',start);
  assert.ok(start>=0&&end>start);
  const gridA=draw({y:.525,height:.45,logo:false}),gridB=draw({y:.5,height:.89,logo:false});
  const fullHeight=.89;
  async function fixture(failIds=[]){
    const frames=new Map(),samples=[],frees=[],sent=[],failures=[],timers=new Map(),handlers=new Map(),items=[];
    let now=1000,serial=0;
    class Frame{
      constructor(seq,w,h){Object.assign(this,{seq,displayWidth:w,displayHeight:h,closed:0})}
      close(){this.closed++}
    }
    class Texture{
      constructor(image){this.image=image;this.userData={};this.events={}}
      addEventListener(n,fn){this.events[n]=fn}
      dispose(){this.events.dispose?.()}
    }
    const surface={addEventListener:noop,removeEventListener:noop},perf={now:()=>now};
    const ui={StageGpu:{receive:noop}};
    const vector=()=>({set(x,y,z){Object.assign(this,{x,y,z})}});
    const player={material:{map:{image:{width:720,height:1280},userData:{}}},scale:vector(),position:vector()};
    const ctx={window:ui,performance:perf,document:{createElement:()=>({getContext:()=>({
      clearRect:noop,drawImage:noop,getImageData:()=>({data:gridA})})}),getElementById:()=>surface},
      location:{origin:'http://127.0.0.1:17420'},URL,VideoFrame:Frame,THREE:{Texture,NoColorSpace:'none',LinearFilter:'linear'},player,
      WebSocket:{OPEN:1},queueMicrotask,dirty:false,invalidate:noop,
      addEventListener:(k,fn)=>handlers.set(k,fn),removeEventListener:k=>handlers.delete(k),
      setTimeout(fn,ms){const id=++serial;timers.set(id,{fn,at:now+ms});return id},clearTimeout:id=>timers.delete(id)};
    vm.runInNewContext(read('live-stage/performer.js'),ctx);
    const source=ui.PerformerSource;
    source.initDefaultFromPlayer();source.connectSpout();await Promise.resolve();
    const pump={matched:true,views:new Map(),metrics:{attempts:0,busy:0,reads:0,skips:0,rxMs:0,sent:0,cancelled:0,released:0},pending:0,enabled:true,quitting:false,generation:1,
      desk:{isDestroyed:()=>false,webContents:{mainFrame:{}}},performance:perf,rx:{frame:()=>items.shift(),release:id=>frees.push(id)},
      maxReadMs:0,maxTransferMs:0,rxStall:false,lastRx:0,inputW:0,inputH:0,report:noop,failure:(_,event)=>failures.push(event),
      sharedTexture:{importSharedTexture({textureInfo,allReferencesReleased}){
        const frame=textureInfo.handle.ntHandle;
        if(failIds.includes(frame.seq))throw Error('synthetic shared-texture import error');
        return {frame,release:allReferencesReleased};
      },sendSharedTexture({importedSharedTexture:tex},meta){
        sent.push([meta.seq,!!meta.grid]);
        handlers.get('message')({source:ui,origin:ctx.location.origin,data:{type:'elitesand-gpu-frame',frame:tex.frame,...meta}});
        return Promise.resolve();
      }}};
    vm.runInNewContext(worker.slice(start,end)+'\nthis.run=pump;hostControls={sampleFrame:it=>this.samples.push(it.seq)}',Object.assign(pump,{samples}));
    function advance(ms){
      now+=ms;
      for(const [id,timer] of [...timers])if(timer.at<=now&&timers.delete(id))timer.fn();
    }
    async function deliver(seq,w,h,grid,ms=100){
      advance(ms);
      const frame=new Frame(seq,w,h);frames.set(seq,frame);items.push({ntHandle:frame,width:w,height:h,seq,grid,matte:0});
      pump.run();await Promise.resolve();await Promise.resolve();source.tick(now/1000);
      return frame;
    }
    return {source,player,frames,samples,sent,frees,failures,deliver,advance,state:()=>source.getState()};
  }
  const f=await fixture([3]);
  await f.deliver(1,720,1280,gridA);
  f.source.setSpoutCalibration({locked:true,topV:.30,footV:.75,centerU:.50});
  const previous=await f.deliver(2,720,1280,undefined);
  assert.equal(f.state().gpuSeq,2);assert.equal(f.state().calibration.locked,true);
  const planeY=f.player.scale.y;
  // Native marks the first resized output as sampled. Loss of that single
  // import is possible; ordinary later frames omit the grid until a sample.
  await f.deliver(3,1080,2048,gridB);
  assert.deepEqual(f.failures,['import-error']);assert.deepEqual(f.samples,[1,3]);
  assert.equal(f.frees.filter(id=>id===3).length,1);
  for(const [seq,w,h,grid] of [[4,1080,2048,undefined],[5,1080,2048,new Uint8Array(3)],[6,1440,2560,undefined]]){
    const frame=await f.deliver(seq,w,h,grid),s=f.state();
    assert.deepEqual([s.srcW,s.srcH,s.gpuSeq,s.sourceWidth],[720,1280,2,720]);
    assert.equal(s.ready,true);assert.equal(s.calibration.locked,true);assert.equal(s.bounds.heightFrac,.45);
    assert.equal(f.player.material.map.image,previous);assert.equal(f.player.scale.y,planeY);
    assert.equal(frame.closed,1);assert.equal(previous.closed,0);
    assert.ok(s.frameAgeMs>=100*(seq-3));
  }
  // Returning to the last measured size before any new grid preserves
  // the legitimate sparse-sample path and existing calibration.
  const returned=await f.deliver(7,720,1280,undefined);
  assert.equal(f.state().gpuSeq,7);assert.equal(f.state().calibration.locked,true);
  assert.equal(previous.closed,1);assert.equal(returned.closed,0);
  const accepted=await f.deliver(8,1080,2048,gridB);
  const fresh=f.state();
  assert.deepEqual([fresh.srcW,fresh.srcH,fresh.gpuSeq],[1080,2048,8]);
  assert.equal(fresh.ready,true);assert.equal(fresh.calibration.locked,false);
  // The old .45 silhouette would scale this .89 figure to 3.98 m.
  // Matching grid drives the true player transform back near 2.01 m.
  assert.ok(fullHeight*2.06*planeY>3.9);
  assert.ok(Math.abs(fullHeight*2.06*f.player.scale.y-2.01)<.05);
  assert.equal(returned.closed,1);
  await f.deliver(9,1080,2048,new Uint8Array(3));
  assert.equal(f.state().gpuSeq,9);assert.equal(accepted.closed,1);
  const back=await f.deliver(10,720,1280,undefined);
  assert.equal(back.closed,1);assert.equal(f.state().gpuSeq,9);
  await f.deliver(11,720,1280,gridA);assert.equal(f.state().gpuSeq,11);
  assert.equal(f.state().srcW,720);

  const waiting=await fixture();
  const missing=await waiting.deliver(1,720,1280,undefined);
  assert.equal(missing.closed,1);assert.equal(waiting.state().spoutStatus,'waiting');
  const transparent=await waiting.deliver(2,720,1280,new Uint8Array(96*96*4));
  assert.equal(transparent.closed,1);assert.equal(waiting.state().spoutStatus,'empty');
  const last=await waiting.deliver(3,720,1280,gridA);
  assert.equal(waiting.state().ready,true);
  for(let i=4;i<=21;i++){
    const rejected=await waiting.deliver(i,1080,2048,undefined);
    assert.equal(rejected.closed,1);
  }
  assert.equal(waiting.state().ready,false);assert.equal(waiting.state().spoutStatus,'stalled');assert.equal(last.closed,1);
  await waiting.deliver(22,1080,2048,gridB);
  assert.equal(waiting.state().gpuSeq,22);assert.equal(waiting.state().ready,true);assert.equal(waiting.state().spoutStatus,'live');
});

test('Personal directing style never releases the recorded camera or freeze mid-replay',()=>{
  const src=n=>read('live-stage/'+n+'.js'),takes=src('takes'),director=src('director');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
  const code=[src('engine/theatre').split('\n').find(l=>l.startsWith('const clamp=')),
    src('engine/theatre').split('\n').find(l=>l.startsWith('function smooth(')),
    part(takes,'function setSignature(','function showSignature('),
    part(takes,'function replayRig(','function takeTally('),
    part(director,'function atShot(','function takeover('),part(director,'function release(){','function setManualLevel('),
    part(takes," on('closeEdit',"," on('exportPass',")].join('\n');
  const message='請先停止重播分鏡，再切換個人導播風格。',copies={};
  const plan=[{id:0,start:0,end:16,length:0},{id:2,start:16,end:30,length:0}];
  for(const macro of [false,true])for(const id of ['signature','ownLook']){
    const handlers={},notices=[],writes=[];let releaseCount=0,plans=0;
    const opts={place:'stage',keySrc:0},rigs=[0,1,2].map(c=>({name:'CAM'+c})),layers={},bus={},marks=new Map();
    const record={pg:1,pv:2,level:0,key:0,src:0,look:-1,transition:'mix',frozen:true,fade:0,
      t:0,opt:0,settings:1,rig:2,cue:3,values:[]};
    const take={events:[record],data:[opts,{next:[true],me:{},fx:[]},rigs,{start:0,end:16}]};
    const q={take,delta:macro?3:0,from:0,to:12,macro,index:-1,undo:{opts,rigs,layers,letters:[],seed:4,look:null}};
    const session={play:q},signature={samples:4,selected:macro},audio={currentTime:macro?7:4};
    const ctx={$:()=>({}),window:{},signature,session,opts,rigs,layers,bus,audio,plan,track:{musicOnly:true},channels:[0,1,2],
      FlyDesk:{reset(){releaseCount++;}},busRig:marks,dispatch:{},params:{has:()=>false},profileKey:'signature',
      localStorage:{setItem:(k,v)=>writes.push([k,v])},notice:msg=>notices.push(msg),
      makeShow:()=>{plans++;},on:(k,f)=>{handlers[k]=f;},showSignature:noop,syncControls:noop,
      reindexCameras:noop,rebuildSources:noop,resetManualLayers:noop,cancelDispatch:noop,invalidate:noop,
      cancelPendingReplay:()=>assert.equal(session.loadingReplay,undefined),loadLetters:noop,takeTally:noop,startPass:noop,playPass:noop,editEvents:noop,saveSegment:noop,learnPass:noop,
      liveLook:null,showSeed:4};
    vm.runInNewContext(code+'\nthis.replay=setReplay;this.stop=stopPass',ctx);
    ctx.replay(audio.currentTime);const camera=marks.get(1),cue=q.shot;
    assert.equal(bus.pg,1);assert.equal(bus.frozen,true);assert.equal(q.index,0);
    handlers[id]();ctx.replay(audio.currentTime+.25);ctx.replay(audio.currentTime+.5);
    assert.equal(bus.pg,1);assert.equal(bus.frozen,true);assert.equal(bus.mode,'manual');
    assert.equal(session.play,q);assert.equal(q.shot,cue);assert.equal(marks.get(1),camera);
    assert.equal(plans,0);assert.equal(releaseCount,0);assert.deepEqual(notices,[message]);
    assert.equal(signature.selected,macro);assert.deepEqual(writes,[]);
    ctx.stop();assert.equal(session.play,null);assert.equal(bus.mode,'auto');
    assert.equal(signature.selected,macro);assert.equal(writes.length,0);
    handlers[id]();assert.equal(signature.selected,!macro);assert.equal(writes.length,1);
    assert.equal(plans,2);assert.equal(releaseCount,2);
    session.capture={};handlers[id]();assert.equal(signature.selected,macro);assert.equal(writes.length,2);
  }
  vm.runInNewContext(src('lang-desk'),{window:{StageLocale:{add:rows=>Object.assign(copies,rows)}}});
  assert.equal(new Set([message,...copies[message]]).size,6);
});

test('operator FTB reports when recovery holds the last program, without changing it or its return path',()=>{
  const file=name=>read('live-stage/'+name);
  function part(s,start,end){const a=s.indexOf(start),b=s.indexOf(end,a+1);assert.ok(a>=0&&b>a);return s.slice(a,b)}
  const desk=file('desk.js'), dir=file('director.js'), stage=file('engine/theatre.js');
  class Button extends EventTarget {
    constructor(){super();this.dataset={};this.children=[]}
    set onclick(fn){if(this.cb)this.removeEventListener('click',this.cb);this.cb=fn;if(fn)this.addEventListener('click',fn)}
    click(){this.dispatchEvent(new Event('click'))}
    append(){}
  }
  function run(why,fast){
    let lost=false,actorReady=true,time=0,scheduled=0;
    const bus={ftb:false,fade:0,pg:0,pv:1},notes=[],sent=[],nodes=new Map(),surface=new EventTarget();
    const lookup=id=>{if(!nodes.has(id))nodes.set(id,new Button());return nodes.get(id)};
    const res={dispose:noop}, actor={material:{...res,map:{userData:{stageGPU:why==='actor'}}},geometry:res};
    const env={initWallMedia:noop,bus,$:lookup,nowSec:()=>time,gl:{isContextLost:()=>lost},canvas:surface,renderer:{resetState:noop},player:actor,
      mirror:res,image:res,bloom:res,blur:res,bloomWideA:res,bloomWideB:res,enlargePass:res,sharpenPass:res,lowPicture:res,fullPicture:res,blackTex:res,water:res,filterGlow:res,grade:res,lampBokeh:res,HUD:res,
      track:{meta:{duration:180}},document:{hidden:false,querySelectorAll:()=>[]},audio:{paused:true,currentTime:9},
      window:{PerformerSource:{tick:noop,getState:()=>({mode:'spout',ready:actorReady})},
        ObsSync:{recordPerfFrame:()=>sent.push(bus.fade),broadcast:noop}},
      clamp:x=>Math.max(0,Math.min(1,x)),smooth:(a,b,x)=>Math.min(1,Math.max(0,(x-a)/(b-a))),mix:(x,y,a)=>x+(y-x)*a,
      scheduleStageLoop:()=>scheduled++,notice:s=>notes.push(s),lastPaused:true,monitors:{},view:'pro',thumbTime:0,layerMoving:false,
      plan:[{end:180}],dirty:true,layerBusy:()=>false,dispatch:{},updateReadout:noop,tickEditor:noop,preflightNext:noop,redraw:()=>true,
      follow:noop,dispatchTick:noop,setReplay:noop,recordFrame:noop,tickLayers:noop,program60:fast,programDue:()=>true,lastTick:0,
      setTimeout:()=>1,clearTimeout:noop,releaseScenery:noop,arrange:noop,rebuildSources:noop,fill:noop,
      wallChoices:[],switchTimes:[],transitions:{},el:()=>new Button(),returnControl:noop,idleMonitor:noop};
    const api=vm.runInNewContext(part(stage,'const stageOutput=','function arrange()')+
      part(dir,'function toggleBlack(','// Public Live Stage API')+
      part(desk,'function on(id,fn)','function fill(')+part(desk,'function initPanel(){','function drawWave()')+
      part(desk,'function loop(stamp=','(async()=>')+
      '\nfunction invalidate(){dirty=true} initPanel(); ({frame:()=>loop(0),holding:()=>stageOutput.holding(),remote:()=>toggleBlack()})',env);
    api.frame();assert.deepEqual(sent,[0]);
    if(why!=='healthy'){
      lost=true;surface.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
      if(why==='actor'){actorReady=false;lost=false;surface.dispatchEvent(new Event('webglcontextrestored'))}
      assert.equal(api.holding(),true);assert.deepEqual(notes,[]);
      if(why==='actor')assert.equal(lost,false); // The context is healthy; only the Spout performer is pending.
    }
    lookup('ftb').click();assert.equal(bus.ftb,true);
    for(const t of [.25,.5,.75,1,3.5]){time=t;api.frame()}
    if(why==='healthy'){assert.deepEqual(notes,[]);assert.equal(sent.at(-1),1);return}
    assert.equal(notes.length,1);assert.match(notes[0],/淡黑尚未送出/);assert.match(notes[0],/OBS 手動切換/);
    assert.match(notes[0],why==='lost'?/繪圖中斷/:/暫停更新/);
    assert.deepEqual(sent,[0]);assert.equal(bus.fade,0); // No fabricated output and no repeated warnings while waiting.
    lookup('ftb').click();assert.equal(bus.ftb,false);assert.equal(notes.length,1);
    api.remote();assert.equal(notes.length,1); // Remote state sync is not another operator action.
    if(why==='lost'){lost=false;surface.dispatchEvent(new Event('webglcontextrestored'))}else actorReady=true;
    time=5;api.frame();assert.equal(api.holding(),false);assert.deepEqual(sent,[0,1]);
    lookup('ftb').click();time=6;api.frame();assert.equal(sent.at(-1),0);assert.equal(notes.length,1);assert.ok(scheduled>0);
    return notes[0];
  }
  const table={};vm.runInNewContext(file('lang-desk.js'),{window:{StageLocale:{add:v=>Object.assign(table,v)}},StageLocale:{add:v=>Object.assign(table,v)}});
  for(const fast of [false,true]){
    run('healthy',fast);
    for(const reason of ['lost','actor'])assert.ok(table[run(reason,fast)]?.length===5);
  }
});

test('Documented legacy stage aliases restore complete saved style packs and bookmarks',()=>{
  const desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),editor=read('live-stage/editor.js'),rules=read('live-stage/rules.js');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
  const data=new Map(),key='livepv.switcher.demo.v1.desk',rig=i=>({name:i===6?'自訂側機':'CAM'+(i+1),choice:'custom',seconds:14,curve:'smooth',after:'ping',
    keys:[{at:0,v:[1,1,0,0,3,0,0]},{at:1000,v:[1,1,i,2,3,0,0]}],edited:true,mount:'free',trigger:'song',park:false,preRoll:.5});
  const plain=x=>JSON.parse(JSON.stringify(x));
  function open(search=''){
    const nodes=new Map(),all=[],messages=[];
    function el(tag,text){const n={tag,textContent:text,children:[],options:[{}],value:'',disabled:false,style:{},after:noop,setAttribute:noop,
      add(x){this.options.push(x)},append(...v){v.forEach(x=>{if(x&&typeof x==='object')x.parentElement=this;this.children.push(x)})},replaceChild(a,b){const i=this.children.indexOf(b);this.children[i]=a;a.parentElement=this},close:noop};all.push(n);return n}
    const $=id=>all.find(n=>n.id===id)||(nodes.has(id)?nodes.get(id):(nodes.set(id,el('div')),nodes.get(id)));
    const env={wallFocus:{active:false},layers:{fx:[],me:{src:[]}},syncWallControls:noop,syncDurationChoice:noop,window:{},track:{audio:{bpm:120},world:{scene:'tidal'},options:{}},
      typeChoices:[['auto']],wallChoices:[['auto']],lightChoices:[['auto']],blendChoices:[['auto']],ProShow:{catalog:{palette:[]}},
      editedStarts:false,liveLook:null,bus:{mode:'manual'},makeShow:noop,schedule:()=>[],rebuildSources:noop,resolveShowWall:noop,paintCues:noop,
      LiveLighting:{setOptions:noop},setMacro:noop,shotTemplate:rig,BASE_CAMS:6,copy:plain,rig,
      clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),motionNames:{},mounts:{free:1},cameraCurves:{smooth:true},
      localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},notice:s=>messages.push(s),
      reindexCameras:noop,remapShowCams:noop,release:noop,$,el,print:(id,s)=>{$(id).textContent=s},press:noop,fill:noop,
      on:(id,fn)=>{$(id).onclick=fn},invalidate:noop,session:{play:null},params:new URLSearchParams(search),dirty:false,confirm:()=>false,
      loadSignature:noop,dice:()=>()=>.5,bounded:n=>Math.max(0,Math.min(1,n))};
    const src=read('live-stage/engine/sets.js')+read('live-stage/schema/live-stage-defaults.js')+
      part(director,'const styles={','function shotTemplate(')+
      part(director,'const baseline=','let opts=')+'let opts={...baseline},rigs=Array.from({length:6},(_,i)=>rig(i)),plan=[],initDone=false;'+
      part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
      part(desk,'const liveFieldKeys=','function changeView(')+part(editor,'const storePrefix=','function initPacks(')+
      part(desk," if(!params.has('demo'))restoreConfig();"," if(window.StageHost?.active){")+
      'initFields();syncControls();initDone=true;({config,validatePack,persist,applyPack,addRig(){rigs.push(rig(6))},aliases:()=>LEGACY_STAGE_ALIAS,interpret})';
    const api=vm.runInNewContext(src,env);
    return {api,messages,$,pace:()=>$( 'pref-pace').children[1].onclick(),
      opacity:v=>{const node=$('basicAlpha');node.value=String(v);node.oninput()},
      place:v=>{const node=$('pref-place');node.value=v;node.onchange()}};
  }
  const first=open();first.pace();first.api.addRig();first.opacity(61);first.place('aurora');
  const canonical=JSON.parse(data.get(key));assert.equal(canonical.opts.pace,.72);
  assert.equal(canonical.opts.opacity,61);assert.equal(canonical.rigs.length,7);
  assert.equal(open().api.config().rigs[6].name,'自訂側機','same known current-format data already round-trips');
  // This is the product's own declared old-name map, not a guessed name.
  const old=plain(canonical);old.version=1;delete old.defaultPlace;
  old.opts.place='arena';delete old.opts.wall;delete old.opts.typeStyle;delete old.opts.atmosphere;delete old.opts.showPalette;
  data.set(key,JSON.stringify(old));
  const legacy=open();
  assert.equal(legacy.api.config().opts.place,'aurora','documented old arena must not reject the entire saved desk');
  assert.equal(legacy.api.config().opts.opacity,61);assert.equal(legacy.api.config().rigs[6].name,'自訂側機');
  assert.ok(!legacy.messages.some(s=>s.includes('未能讀取')||s.includes('無法完整讀取')));
  assert.equal(data.get(key),JSON.stringify(old),'startup must not rewrite the historical record');
  const aliases=plain(legacy.api.aliases());
  const features=Object.fromEntries([...read('live-stage/engine/sets.js').matchAll(/F\.([a-z]+)/g)].map(m=>[m[1],0]));
  const world={features,seed:1,pulse:.5,night:.5,parts:[],heat:.5,wet:.2,span:1};
  const input={lyrics:[{text:'fixture'}],meta:{title:'fixture'}};
  for(const [name,place] of Object.entries(aliases)){
    assert.equal(legacy.api.interpret(world,input,name).scene,legacy.api.interpret(world,input,place).scene,'engine and import resolve the same venue');
    for(const version of [1,2]){
      const pack={...plain(canonical),version,opts:{...canonical.opts,place:name}};
      assert.equal(legacy.api.validatePack(pack).opts.place,place);
      legacy.api.applyPack(pack);assert.equal(legacy.api.config().opts.place,place);
      assert.equal(legacy.api.config().opts.opacity,61);assert.equal(legacy.api.config().rigs.length,7);
      assert.equal(pack.opts.place,name,'validation and import must not modify the input object');
    }
    data.set(key,JSON.stringify(canonical));
    const bookmarked=open('?place='+encodeURIComponent(name));
    assert.equal(bookmarked.api.config().opts.place,place,'old bookmark uses the same documented alias');
    assert.equal(bookmarked.api.config().opts.opacity,61);assert.equal(bookmarked.api.config().rigs.length,7);
  }
  for(const name of ['does-not-exist','constructor','toString','__proto__',null,7]){
    assert.throws(()=>legacy.api.validatePack({...plain(canonical),opts:{...canonical.opts,place:name}}),/風格檔格式或機位數值有誤/);
  }
  assert.throws(()=>legacy.api.validatePack({...plain(canonical),opts:{...canonical.opts,place:'arena',opacity:101}}),/風格檔格式或機位數值有誤/);
  const invalid=plain(canonical);invalid.opts.place='unknown';data.set(key,JSON.stringify(invalid));const invalidDesk=open();
  assert.equal(invalidDesk.api.config().opts.place,'tidal');assert.ok(invalidDesk.messages.length);assert.equal(data.get(key),JSON.stringify(invalid));
  data.set(key,JSON.stringify(canonical));assert.equal(open('?place=does-not-exist').api.config().opts.place,'aurora');
  // Retain existing special startup migration for prior unmarked tour.
  const originalTour={...plain(canonical),opts:{...canonical.opts,place:'tour'}};delete originalTour.defaultPlace;
  data.set(key,JSON.stringify(originalTour));assert.equal(open().api.config().opts.place,'tidal');
  const marked={...originalTour,defaultPlace:'tidal'};data.set(key,JSON.stringify(marked));assert.equal(open().api.config().opts.place,'tour');
  const legacyAuto={...marked,opts:{...marked.opts,place:'auto'}};
  data.set(key,JSON.stringify(legacyAuto));assert.equal(open().api.config().opts.place,'tour');
  const oldUnmarkedAuto=plain(legacyAuto);delete oldUnmarkedAuto.defaultPlace;
  data.set(key,JSON.stringify(oldUnmarkedAuto));assert.equal(open().api.config().opts.place,'tidal','preserve existing unmarked auto/tour migration behavior');
  assert.equal(open().api.config().rigs.length,7);
});

test('recalling a saved KEY still waits for a new capture before changing preview or starting AUTO',()=>{
  const fly=read('live-stage/fly-desk.js'),layersFile=read('live-stage/layers.js');
  const part=(src,a,b)=>{
    const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);
    return src.slice(start,end);
  };
  const base=part(layersFile,'function baseLayers(){','let layers=baseLayers()');
  const save=part(fly,' function save(i){',' function recall(i){');
  const recall=part(fly,' function recall(i){',' function update(){');
  const hydrate=part(fly,"   try{\n     const saved=JSON.parse(localStorage.getItem(slotsKey));","   $('pvMode').before");
  const capture=part(layersFile," on('stillStore',","\n readLayer()\n}");
  const constants=`
    const layerNames=['KEY 1','KEY 2','KEY 3','KEY 4','DSK 1','DSK 2'];
    ${base}
    const layers=baseLayers(), slotsKey='live-stage.memories.v2', memory=Array(8).fill(null);
    const bus={pg:0,transition:'unchanged'}, opts={keySrc:2,transition:'mix',seconds:.5};
    const optsForMemory=['keySrc','transition','seconds'],state={program:null,drafts:{prior:1}};
    const programRig=()=>({keys:[{v:[1,2,3,4,5,6,7]}]}),copy=x=>JSON.parse(JSON.stringify(x)),audio={currentTime:0};
    const okCue=()=>true,update=()=>{},opacityOf=i=>layers.fx[i].value,channels=[0,1,2,3],videos=()=>({get:()=>null,hasPage:()=>false});
    const dispatch={once:true},assignCamera=()=>actions.push('preview'),readLayer=()=>{},invalidate=()=>{};
    const $=()=>({value:mode}),take=()=>actions.push('auto'),notice=m=>notes.push(m);
    const stillBus={},pg={canvas:{}},on=(n,f)=>{handlers[n]=f;},blit=()=>{};
    const recalledCameras=new WeakMap(),rigs=[];const cacheTallyDom=()=>{},session={};let hasStill=false;
  `;
  const missing='這個記憶格用到定格畫面，請先按「擷取 PGM」再叫用。';
  for(const key of [1,3]) for(const mode of ['pv','auto']) {
    const data=new Map(),actions=[],notes=[],handlers={};
    const ctx={actions,notes,handlers,key,mode,localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}};
    vm.runInNewContext(constants+save+"layers.fx[key].src='still';layers.fx[key].value=1;save(0)",{...ctx});
    const serialized=[...data.values()][0];
    const desk=vm.runInNewContext(constants+hydrate+recall+capture+
      ';({go:()=>recall(0),state,dispatch,bus,slot:memory[0]})',{...ctx});
    actions.length=notes.length=0; desk.go();
    assert.deepEqual(actions,[]);assert.deepEqual(notes,[missing]);
    assert.equal(desk.dispatch.once,true);assert.equal(desk.bus.transition,'unchanged');assert.equal(desk.state.drafts.prior,1);
    assert.equal([...data.values()][0],serialized);
    handlers.stillStore();desk.go();
    assert.deepEqual(actions,mode==='auto'?['preview','auto']:['preview']);
    assert.equal(desk.state.pending.slot,0);
    // Same restored slot, different visibility/source: do not block valid memories.
    for(const [value,alpha,src,aux,expected] of [
      [0,100,'still','','allowed'],[1,0,'still','','allowed'],[1,100,1,'','allowed'],
      [0,100,'still','still','generic'],[1,100,'media','','generic']
    ]) {
      const clean=vm.runInNewContext(constants+hydrate+recall+';({go:()=>recall(0),slot:memory[0]})',{...ctx});
      Object.assign(clean.slot.fx[key],{value,alpha,src});clean.slot.aux=aux;
      actions.length=notes.length=0;clean.go();
      if(expected==='allowed') assert.ok(actions.includes('preview'));
      else { assert.deepEqual(actions,[]);assert.deepEqual(notes,['記憶來源尚未就緒，請先補齊機位或外部素材']); }
    }
  }
  const phrases={};
  vm.runInNewContext(read('live-stage/lang-desk.js'),{window:{StageLocale:{add:table=>Object.assign(phrases,table)}}});
  for(const [i,label] of Array.from(phrases['擷取 PGM']).entries()) assert.ok(phrases[missing][i].includes(label));
});

test('Hosted recorded-shot replay cannot silently release the live switches when the host clock is outside the selected range',async()=>{
  const src=n=>read('live-stage/'+n+'.js'),takes=src('takes'),director=src('director'),deskCode=src('desk'),layerCode=src('layers');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
  const code=[src('engine/theatre').split('\n').find(l=>l.startsWith('const clamp=')),
    src('engine/theatre').split('\n').find(l=>l.startsWith('function smooth(')),
    part(deskCode,'function el(','const liveFieldKeys='),
    part(deskCode,'function playSong(){','// Only deliberate'),
    part(deskCode,'let lastTick=-1','(async()=>{'),
    part(director,'function atShot(','function takeover('),part(director,'function release(){','function setManualLevel('),
    part(layerCode,'const layerNames=', 'let layers='),
    part(layerCode,'function resetManualLayers(){','function mixLevel('),
    part(src('dispatch'),'function cancelDispatch(','function armCamera('),takes].join('\n');
  const message='請先在主控台將歌曲定位至錄製片段範圍，再重播分鏡。';
  async function fixture({time=26,hosted=true,still=false,ended=false,unloaded=false,program60=true}={}){
    const ui=new EventTarget(),nodes=new Map(),calls=[],frames=[],images=[];let receive,resolveImage,reloadCalls=0;
    let now=1000,seekCalls=0,playCalls=0,releases=0;
    class Node{
      constructor(){this.value='';this.textContent='';this.classList={toggle:noop};this.attrs={}}
      getAttribute(k){return this.attrs[k]}setAttribute(k,v){this.attrs[k]=v}
      replaceChildren(){}add(){}append(){}
    }
    const $=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
    const perf={now:()=>now};
    const ctx={window:ui,CustomEvent,EventTarget,Event,document:{hidden:false,body:{append:noop},createElement:()=>new Node()},performance:perf,
      Date,location:{reload(){reloadCalls++}},setInterval:noop,setTimeout:noop,clearTimeout:noop,requestAnimationFrame:noop,
      Option:class{},Image:class{decode(){return new Promise(done=>resolveImage=done)}},$,
      params:{has:k=>k==='demo'},program60,nowSec:()=>now/1000,track:{meta:{duration:60},musicOnly:true},style:{},
      signature:null,cueKey:'song',liveLook:null,showSeed:1,opts:{place:'stage',keySrc:0},rigs:[0,1,2].map(i=>({name:'CAM'+i})),channels:[0,1,2],
      plan:[{id:0,start:0,end:60,length:0,transition:'mix',key:false}],bus:{pg:2,pv:1,mode:'manual',locked:true,level:.3,key:true,frozen:true,run:null,ftb:false,fade:0},
      busRig:new Map([[2,{name:'confirmed camera'}]]),dispatch:{},FlyDesk:{reset(){releases++}},
      lineOverrides:new Map(),authored:[],preparedLevel:0,prepareLetters:noop,macros:[],
      initDone:true,readLayer:noop,layerMoving:false,layerBusy:()=>false,tickLayers:noop,tickBus:noop,dispatchTick:noop,
      lastPaused:false,monitors:{ui:false},thumbTime:0,view:'pro',thumbs:[],stageOutput:{holding:()=>false,failed:(_,e)=>{throw e}},
      dirty:true,invalidate(){ctx.dirty=true},preflightNext:noop,updateReadout:noop,idleMonitor:noop,tickEditor:noop,
      reindexCameras:noop,rebuildSources:noop,makeShow:noop,syncControls:noop,
      stillBus:{canvas:{}},hasStill:true,blit:(_,im)=>images.push(im),
      redraw(){frames.push([ctx.bus.pg,ctx.bus.mode,ctx.bus.frozen,ctx.bus.locked]);return true}
    };
    if(hosted){
      ui.StageGpu={onPlayback(fn){receive=fn},transport:async (...args)=>{calls.push(args);return {ok:true}}};
      vm.runInNewContext(host('client.js'),ctx);
      receive({type:'track',version:'song',source:{beatmap:{duration:60}}});
      const clock=t=>receive({type:'clock',version:'song',time:t,rate:1,playing:false,sentAt:Date.now()});
      clock(time);
      if(ended)receive({type:'ended',version:'song'});
      if(unloaded)receive({type:'wait',idle:true});
      ui.ready=true;
      ctx.audio=ui.StageHost.audio;
      ctx.clock=clock;
      ctx.source=version=>receive({type:'track',version,source:{beatmap:{duration:60}}});
      ctx.unload=()=>receive({type:'wait',idle:true});
    }else{
      const audio=new EventTarget();let t=time;
      Object.defineProperty(audio,'currentTime',{get:()=>t,set(v){seekCalls++;t=v}});
      Object.assign(audio,{paused:true,ended:false,play:async()=>{playCalls++}});
      ctx.audio=audio;ctx.clock=value=>{t=value};
    }
    vm.runInNewContext(code+`
      this.layers=baseLayers();layers.fx[0].value=1;layers.fx[1].value=1;
      this.initFixture=take=>{initTakes();session.bank=[take];pickPass(0)};
      this.isReplaying=()=>!!session.play;this.replayState=()=>session.play;this.manualLayers=()=>layers.fx.map(l=>l.value);
      this.step=()=>loop(performance.now());`,ctx);
    // Two recorded cameras, so starting at the real mid-range time must
    // choose the correct camera without briefly applying the first shot.
    const opts={place:'stage',keySrc:0},paths=ctx.rigs,base={pv:2,level:0,key:0,src:0,look:-1,transition:'mix',frozen:false,fade:0,
      opt:0,settings:1,rig:2,cue:3,values:ctx.layers.fx.map(l=>l.value),auto:false};
    ctx.initFixture({name:'take',start:10,end:20,seed:1,letters:[],
      events:[{...base,pg:0,t:10},{...base,pg:1,t:15}],
      data:[opts,{next:[true],me:{mode:'pip'},fx:ctx.layers.fx},paths,{start:10,end:20}],
      ...(still?{still:'synthetic-bitmap'}:{})});
    return {ctx,$,frames,calls,images,get releaseCount(){return releases},get seekCalls(){return seekCalls},get playCalls(){return playCalls},
      get reloadCalls(){return reloadCalls},get text(){return $('msg').textContent},click:(id='playPass')=>$(id).onclick(),step(){now+=40;ctx.step()},finishImage(){resolveImage()}};
  }
  // Measure the actual click and following canonical loop. No actual
  // Electron, WebGL, camera, OBS or audio hardware is used.
  for(const program60 of [false,true])for(const options of [{time:3},{time:9.92},{time:20.02},{time:26},{time:17,ended:true},{time:17,unloaded:true}]){
    const f=await fixture({...options,program60});
    await f.click();f.step();
    assert.deepEqual(f.frames.at(-1),[2,'manual',true,true]);
    assert.deepEqual([f.ctx.bus.pg,f.ctx.bus.mode,f.ctx.bus.frozen,f.ctx.bus.locked],[2,'manual',true,true]);
    assert.equal(f.releaseCount,0);assert.equal(f.ctx.isReplaying(),false);
    assert.equal(f.text,message);assert.deepEqual(f.calls,[]);
    assert.equal(f.ctx.manualLayers()[0],1);assert.equal(f.ctx.manualLayers()[1],1);
  }
  for(const time of [9.95,10,17,20]){
    const f=await fixture({time});await f.click();
    assert.equal(f.ctx.bus.pg,time<15?0:1);
    assert.equal(f.ctx.audio.currentTime,time);assert.equal(f.ctx.replayState().delta,0);assert.equal(f.ctx.isReplaying(),true);
    assert.deepEqual(f.calls,[]);f.step();assert.equal(f.ctx.isReplaying(),true);
    await f.click();assert.equal(f.ctx.isReplaying(),false);assert.equal(f.releaseCount,1);
  }
  const delayed=await fixture({time:17,still:true});
  const pending=delayed.click();delayed.ctx.clock(26);delayed.finishImage();await pending;delayed.step();
  assert.equal(delayed.ctx.bus.pg,2);assert.equal(delayed.ctx.bus.frozen,true);assert.equal(delayed.releaseCount,0);
  assert.deepEqual(delayed.images,[]);assert.equal(delayed.text,message);assert.deepEqual(delayed.calls,[]);
  const removed=await fixture({time:17,still:true});
  const reading=removed.click();removed.ctx.unload();removed.finishImage();await reading;removed.step();
  assert.equal(removed.ctx.bus.pg,2);assert.equal(removed.ctx.bus.frozen,true);assert.equal(removed.releaseCount,0);
  assert.deepEqual(removed.images,[]);assert.equal(removed.text,message);
  const old=await fixture({time:17,still:true});
  const loading=old.click();old.ctx.source('new-song');assert.equal(old.reloadCalls,1);old.finishImage();await loading;old.step();
  assert.equal(old.ctx.window.StageHost.hasCurrentSource,false);
  assert.equal(old.ctx.bus.pg,2);assert.equal(old.releaseCount,0);assert.deepEqual(old.images,[]);assert.equal(old.text,message);
  const inside=await fixture({time:17,still:true});
  const loaded=inside.click();inside.ctx.source('song');inside.ctx.clock(18);inside.finishImage();await loaded;inside.step();
  assert.equal(inside.ctx.bus.pg,1);assert.equal(inside.ctx.audio.currentTime,18);assert.equal(inside.ctx.isReplaying(),true);
  assert.equal(inside.images.length,1);assert.equal(inside.releaseCount,0);
  assert.equal(inside.reloadCalls,0);assert.equal(inside.ctx.window.StageHost.hasCurrentSource,true);
  const resumed=await fixture({time:17});
  resumed.ctx.unload();assert.equal(resumed.ctx.window.StageHost.hasCurrentSource,false);
  resumed.ctx.source('song');resumed.ctx.clock(17);await resumed.click();resumed.step();
  assert.equal(resumed.reloadCalls,0);assert.equal(resumed.ctx.window.StageHost.hasCurrentSource,true);
  assert.equal(resumed.ctx.bus.pg,1);assert.equal(resumed.ctx.isReplaying(),true);
  const macro=await fixture({time:26});
  await macro.click('macroPass');macro.step();
  assert.equal(macro.ctx.replayState().delta,16);assert.equal(macro.ctx.bus.pg,0);
  assert.equal(macro.ctx.audio.currentTime,26);assert.equal(macro.ctx.isReplaying(),true);assert.deepEqual(macro.calls,[]);
  const independent=await fixture({time:26,hosted:false});await independent.click();independent.step();
  assert.equal(independent.ctx.audio.currentTime,10);assert.equal(independent.ctx.isReplaying(),true);
  assert.equal(independent.ctx.bus.pg,0);assert.equal(independent.seekCalls,1);assert.equal(independent.playCalls,1);
  const copies={};
  vm.runInNewContext(src('lang-desk'),{window:{StageLocale:{add:rows=>Object.assign(copies,rows)}}});
  assert.equal(new Set([message,...copies[message]]).size,6);
});

function stageBackdropPreferenceFixture(){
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
    replaceChild(next,old){old.before(next);old.remove();return old}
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

test('Basic backdrop preference explains studio unavailability while preserving the selected option',()=>{
 const {Element,Option,body,document,window,flush}=stageBackdropPreferenceFixture();
 const html=read('live-stage/index.html'),css=read('live-stage/desk.css'),desk=read('live-stage/desk.js'),director=read('live-stage/director.js'),rules=read('live-stage/rules.js'),score=read('live-stage/score.js'),space=read('live-stage/space.js');
 const part=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return s.slice(x,y)};
 body.innerHTML=part(html,'<header','<script src="stage-locale.js"');
 document.readyState='complete';window.ready=true;
 const $=id=>document.getElementById(id),track={world:{scene:'tidal',seed:42},audio:{bpm:120},options:{},stageName:'Fixture',meta:{duration:48},hooks:[],phrases:[]};
 assert.match(css,/body\[data-mode=basic\] \.proOnly,body\[data-mode=pro\] \.basicOnly,\[hidden\]\{display:none!important\}/);
 const LiveStageDefaults=require('../live-stage/schema/live-stage-defaults.js'),location=new URL('file:///synthetic/index.html');
 let persistCalls=0,showCalls=0,scheduleCalls=0,model,tourScene='studio';
 const ctx={layers:{fx:[],me:{src:[]}},initWallMedia:noop,openWallMediaDialog:noop,wallFocus:{active:false},syncWallControls:noop,syncDurationChoice:noop,window,document,Option,$,StageLocale:window.StageLocale,location,URL,URLSearchParams,history:{replaceState:noop},view:'basic',initDone:false,
  track,world:track.world,LiveStageDefaults,ProShow:{catalog:{palette:[['iceMono','冰白 × 冷青']]},read:()=>({})},places:{tidal:'月蝕潮汐',studio:'白境錄音棚',tour:'隨曲選舞台'},
  typeChoices:[['auto','自動']],lightChoices:[['auto','跟隨段落']],blendChoices:[['auto','依段落合成']],
  songSource:{},pulseSetting:()=>null,prepareShow:noop,LivePV:{plan:({settings})=>{showCalls++;return {...track,world:{scene:settings.place==='tour'?tourScene:settings.place,seed:42}}}},arrange:()=>{ctx.world=ctx.track.world},
  stageProfile:()=>({wallDefault:true}),schedule:()=>{scheduleCalls++;return[]},paintCues:noop,LiveLighting:{setOptions:noop},
  rebuildSources:noop,setMacro:noop,editedStarts:false,liveLook:null,plan:[],bus:{mode:'auto'},audio:{paused:true,currentTime:0},
  session:{play:null},params:new URLSearchParams(),invalidate:noop,persist:()=>persistCalls++,dirty:false,notice:noop,
  returnControl:noop,toggleBlack:noop,setManualLevel:noop,take:noop,release:noop,takeover:noop,keyMacro:noop,
  VALID_LYRIC_TYPES:new Set(['auto','side']),spatialLetters:[],roleAt:()=> 'halves',storyLook:()=>({wall:'silk',type:'side',light:'blue'}),lightAtTime:()=>1,
  requestAnimationFrame:()=>{throw Error('unexpected animation request')},queueMicrotask:noop,setTimeout:noop,clearTimeout:noop};
 const api=vm.runInNewContext(
  part(director,'const styles={','function shotTemplate(')+part(director,'const baseline=','let opts=')+'let opts={...baseline};'+
  part(rules,'const DEFAULT_DIRECTOR_RULES','const quickTweaks')+part(rules,'function directorProfileFor','function hardCutMinFor')+
  part(score,'const wallChoices=','const lightChoices=')+
  part(space,'let showHasWall=','function boxHitsObstacles(')+part(score,'function sceneIntent(','function paintCues(')+part(director,'function makeShow(','function atShot(')+
  part(desk,'function el(','function camLabel(')+part(desk,'function initPanel(','function drawWave(')+
  '\nwindow.LiveStageAPI={'+part(director,' setStyle(key){',' getState(){')+'};'+
  '\ninitFields();initPanel();for(const k of liveFieldKeys){const list=fields.find(f=>f[0]===k)[2];fill($("live-"+k),list)}\n'+
  read('live-stage/basic-ui.js')+'\nchangeView(view);syncControls();initDone=true;({get:()=>({...opts}),scene:()=>track.world.scene,sync:syncControls,replan:()=>{makeShow(true);syncControls()},effective:()=>({mounted:showHasWall,wall:sceneIntent(1,{section:"verse",start:0,end:4,rig:{}},0,null).wall})})',ctx);
 model=api;window.StageLocale.set('zh-TW');flush();
 const wall=$('pref-wall'),place=$('pref-place');
 $('basic').click();$('fullBasicDetails').open=true;flush();
 assert.equal(body.dataset.mode,'basic');assert.ok(wall.closest('.basicOnly'));assert.equal(wall.closest('details').open,true);
 assert.ok(wall.options.some(o=>o.value==='tunnel'));assert.ok(wall.options.some(o=>o.value==='silk'));
 const normalOptions=wall.options.slice(),observed=[];
 function switchPlace(v){place.value=v;place.onchange();flush()}
 function choose(v){wall.value=v;wall.onchange();flush();assert.equal(wall.value,v);assert.equal(api.get().wall,v);assert.equal(wall.disabled??false,false)}
 function snapshot(){const hint=$('pref-wall-hint');return {scene:api.scene(),selected:wall.value,effect:JSON.stringify(api.effective()),
   hint:hint&&!hint.hidden?hint.textContent:'',description:wall.getAttribute('aria-describedby')}}
 switchPlace('tidal');choose('tunnel');
 assert.equal(api.effective().wall,'tunnel');assert.equal(api.effective().mounted,true);observed.push(snapshot());
 switchPlace('studio');
 choose('silk');assert.equal(api.effective().wall,'off');assert.equal(api.effective().mounted,false);observed.push(snapshot());
 choose('tunnel');assert.equal(api.effective().wall,'off');assert.equal(api.effective().mounted,false);observed.push(snapshot());
 switchPlace('tidal');assert.equal(api.get().wall,'tunnel');assert.equal(wall.value,'tunnel');assert.equal(api.effective().wall,'tunnel');assert.equal(api.effective().mounted,true);observed.push(snapshot());
 // Auto choice can resolve to a studio. The effective venue, not the request
 // value, determines what is mounted and which explanatory note applies.
 switchPlace('tour');assert.equal(api.get().place,'tour');assert.equal(api.scene(),'studio');assert.equal(api.effective().wall,'off');observed.push(snapshot());
 tourScene='tidal';api.replan();flush();assert.equal(api.get().place,'tour');assert.equal(api.effective().wall,'tunnel');observed.push(snapshot());
 console.log('basic backdrop actual preference and pure policy',JSON.stringify(observed));
 const hint=$('pref-wall-hint');assert.ok(hint,'a local explanation must be present');assert.equal(hint.parentElement,wall.parentElement.parentElement);
 const msg='目前白境錄音棚不顯示背景大螢幕，選項仍保留供其他舞台。';
 for(const row of observed){assert.equal(row.hint,row.scene==='studio'?msg:'');assert.equal(row.description,row.scene==='studio'?hint.id:null)}
 assert.ok(normalOptions.every((o,i)=>wall.options[i]===o));assert.equal(wall.options.length,normalOptions.length);
 switchPlace('studio');
 for(const [lang,text] of Object.entries({"en":"White Studio does not show a backdrop screen. Your choice is kept for other stages.","ja":"白のスタジオでは背景スクリーンを表示しません。選択は他の舞台用に保持されます。","ko":"화이트 스튜디오에서는 배경 스크린을 표시하지 않습니다. 선택은 다른 무대용으로 유지됩니다.","zh-CN":"目前白境录音棚不显示背景大屏幕，选项仍保留供其他舞台。","zh-TW":"目前白境錄音棚不顯示背景大螢幕，選項仍保留供其他舞台。"})){
   window.StageLocale.set(lang);flush();assert.equal(hint.hidden,false);assert.equal(hint.textContent,text);assert.equal(hint.textContent,window.StageLocale.t(msg));
   assert.equal(wall.value,'tunnel');assert.equal(api.get().wall,'tunnel');assert.equal(wall.getAttribute('aria-describedby'),hint.id);
   switchPlace('tidal');assert.equal(hint.hidden,true);assert.equal(wall.getAttribute('aria-describedby'),null);assert.equal(wall.value,'tunnel');
   switchPlace('studio')
 }
 const before=JSON.stringify(api.get()),shown=showCalls,scheduled=scheduleCalls;
 api.sync();api.sync();flush();assert.equal(JSON.stringify(api.get()),before);assert.equal(showCalls,shown);assert.equal(scheduleCalls,scheduled);assert.ok(persistCalls>0);
 $('pro').click();$('basic').click();$('fullBasicDetails').open=true;flush();assert.equal(hint.hidden,false);assert.equal(wall.value,'tunnel');
});

test('shortcut import confirms only the current file and editor action',async()=>{
  const nodes=new Map(),writes=[],make=(tag,text='',cls='')=>{
    const events=new Map(),children=[];
    const n={tag,textContent:text,className:cls,value:'',dataset:{},children,classList:{add:noop,remove:noop,toggle:noop},
      get childElementCount(){return children.length;},setAttribute:noop,focus:noop,
      append(...items){for(const item of items)children.push(...(item.tag==='#fragment'?item.children:[item]));},
      replaceChildren(...items){children.length=0;n.append(...items);},
      addEventListener(k,fn){events.set(k,fn);},dispatch(k,e){events.get(k)?.(e);},
      showModal(){n.open=true;},close(){n.open=false;n.dispatch('close');},
      querySelector(sel){return children.find(child=>child.className===sel.slice(1));}};
    Object.defineProperty(n,'id',{set(v){nodes.set(v,n);}});
    return n;
  };
  const $=id=>{if(!nodes.has(id))nodes.set(id,make('div'));return nodes.get(id);};
  const window={addEventListener:noop,ProShow:{catalog:new Proxy({},{get:()=>[]}),titles:{},rate:{},arenaKeys:[]}};
  const document={body:make('body'),addEventListener:noop,dispatchEvent:noop,createDocumentFragment:()=>make('#fragment')};
  vm.runInNewContext(read('live-stage/hotkeys.js'),{window,document,$,el:make,press:noop,transitions:{},
    ProCamera:{all:()=>[]},view:'pro',Event,MutationObserver:class{observe(){}},
    localStorage:{getItem:()=>null,setItem:(key,text)=>writes.push(JSON.parse(text))}});
  window.StageKeys.init();window.StageKeys.open();
  const file=key=>{let done,fail;const value=new Promise((resolve,reject)=>{done=resolve;fail=reject;});
    return {size:100,text:()=>value,finish(){done(JSON.stringify({format:'livepv.switcher.bindings',version:2,bindings:{ftb:key}}));},fail};};
  const choose=f=>{const input=$('hkFile');input.value='same-file.json';input.onchange({target:Object.assign(input,{files:[f]})});assert.equal(input.value,'');};
  const confirm=()=>$('hkConfirm').onclick();
  const stale=file('F8'),latest=file('F9');choose(stale);choose(latest);latest.finish();await wait();
  assert.equal($('hkConfirm').hidden,false);stale.finish();await wait();assert.equal(writes.length,0);
  confirm();assert.equal(writes.at(-1).ftb,'F9');assert.equal(writes.at(-1).cut,'Enter');
  const error=file('F7'),next=file('F8');choose(error);choose(next);next.finish();await wait();
  error.fail(Error('old disk'));await wait();assert.equal($('hkConfirm').hidden,false);
  $('hkCancel').onclick();confirm();assert.equal(writes.length,1);
  // Closing and reopening or explicitly restoring must invalidate the old read.
  const prior=file('F7');choose(prior);$('hkDone').onclick();window.StageKeys.open();
  prior.finish();await wait();assert.equal($('hkConfirm').hidden,true);confirm();assert.equal(writes.length,1);
  const restore=file('F7');choose(restore);$('factoryKeys').onclick();restore.finish();await wait();
  assert.equal($('hkConfirm').textContent,'確認還原');confirm();assert.equal(writes.at(-1).ftb,'');
  const manual=file('F8');choose(manual);
  const row=$('bindings').children.find(n=>n.dataset?.action==='ftb');row.querySelector('.hkBind').onclick();
  $('hotkeys').dispatch('keydown',{code:'F7',preventDefault:noop,stopPropagation:noop,getModifierState:()=>false});
  manual.finish();await wait();assert.equal(writes.at(-1).ftb,'F7');assert.equal($('hkConfirm').hidden,true);
  // A current invalid/reserved combination still fails, and the same valid file is selectable again.
  const invalid=file('F5');choose(invalid);invalid.finish();await wait();
  assert.match($('hkNote').textContent,/匯入失敗/);assert.equal(writes.length,3);
  const conflict=file('Enter');choose(conflict);conflict.finish();await wait();
  assert.match($('hkNote').textContent,/衝突/);assert.equal($('hkConfirm').hidden,true);assert.equal(writes.length,3);
  choose(latest);await wait();assert.equal(writes.length,3);confirm();assert.equal(writes.at(-1).ftb,'F9');
});
