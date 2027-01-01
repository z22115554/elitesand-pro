'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../live-stage',file+'.js'),'utf8');
function part(file,from,to){
  const src=read(file),a=src.indexOf(from),b=src.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,from);
  return src.slice(a,b)+'\n'
}
const noop=()=>{},copy=x=>JSON.parse(JSON.stringify(x));
const rig=choice=>({choice,keys:[{at:0,v:[1,2,3]}],clock:{at:0,u:0,dir:1}});
const saved={offset:-421,prior:[['shoeRise',1.25],['double',.6]]};
const live={offset:512,prior:[['pullFocus',2]]};
function desk(){
  const buttons={},storage=new Map(),sheets=new Map();
  const $=id=>buttons[id]??={value:'',classList:{toggle:noop}};
  const env={
    $,window:{},params:new URLSearchParams(),clamp:(v,a=0,b=1)=>Math.min(b,Math.max(v,a)),
    fill:noop,print:noop,fmt:String,playSong:noop,prepareLetters:noop,invalidate:noop,copy,
    notice:msg=>assert.fail(msg),rebuildSources:noop,syncControls:noop,release:noop,
    sessionStorage:{setItem:(k,v)=>storage.set(k,v)},storage,
    audio:{currentTime:0,ended:false},authored:[],preparedLevel:0,lineArtworkDirty:false,
    bus:{mode:'auto',pg:0,pv:1,autoSrc:1,level:0,transition:'mix',fade:0,locked:false},
    busRig:new Map(),dispatch:{next:null},cancelDispatch(){env.dispatch.next=null},
    opts:{place:'tidal',fx:2,opacity:45},layers:{fx:[{src:0}],next:[true],me:{src:[0,1]}},
    lineOverrides:new Map([['line',{layout:'center'}]]),macros:[],liveLook:null,
    quickTweaks:{steady:false,lessFx:false},showSeed:4,showHasWall:true,editedStarts:[0,3],
    world:{scene:'tidal',seed:47},songSource:{},channels:[0,1],rigs:[rig('one'),rig('two')],
    audioLog:[],refreshPulseLetters(){env.audioLog.push(env.track.options.meter)},
    arrange(){env.world=env.track.world},
    LivePV:{plan({settings}){return {...env.track,world:{scene:settings.place},options:settings}}},
    LiveLighting:{timeline(run=env.ShotPlanner.salt()){
      if(env.track.world.scene==='studio')return null;
      if(!sheets.has(run))sheets.set(run,{scene:'tidal',run,events:[{effect:'sweep'+run}]});
      return sheets.get(run)
    }},
    ProShow:{read:s=>s.cueEdit?.show,snapshot:()=>({haze:1.15})},
    SoloCamera:{at:(s,t)=>s.inserts?.find(v=>v.start<=t&&t<v.end)},
    opacityOf:()=>env.bus.autoKey||0,roleAt:r=>r.choice,expressionMap:()=>({}),
    makeShow(){env.rebuilt++},rebuilt:0
  };
  env.cues=[[0,'intro'],[3,'chorus']];
  env.track={meta:{duration:8,url:'blob:local',title:'private'},world:env.world,
    options:{place:'tidal',meter:'half'},audio:{energy:'omit-this-envelope'},lyrics:['omit-this-line']};
  const parts=[{start:0,label:'intro'},{start:3.1,label:'chorus'}];
  env.sourceShots={parts,pickups:new Map([[3,parts[1]]]),starts:[0,3.1],cues:[[0],[3]],moves:[{x:1},{x:2}]};
  env.plan=[
    {id:0,start:0,end:3,section:'intro',rig:rig('far'),length:.3,transition:'mix',
      inserts:[{start:1,end:1.5,rig:rig('shoeRise')}]},
    {id:1,start:3,end:8,section:'chorus',rig:rig('near'),length:0,transition:'cut',
      split1x3:true,splitRigs:[rig('left'),rig('centre'),rig('right')],
      cueEdit:{show:{ldTrack:{scene:'tidal',run:7,origin:3}}}}
  ];
  const api=vm.runInNewContext(read('shot-planner')+'\n'+
    part('director','function programRig(','function makeShow(')+
    part('director','function atShot(','function planNext(')+
    part('bank','function reindexCameras(','function freshCamera(')+
    part('show','function syncMap(','function prepareShow(')+read('takes')+
    '\n;({session,startPass,recordFrame,finishPass,pickPass,playPass,setReplay,stopPass,programRig})',env);
  return Object.assign(env,api)
}
function capture(){
  const d=desk();
  d.ShotPlanner.restore(saved);d.startPass();
  for(let f=1;f<=120;f++){
    const t=f/30;
    if(t>=3)Object.assign(d.bus,{pg:1,pv:0});
    if(t===2)d.lineOverrides.set('line',{layout:'changed'});
    d.recordFrame(t)
  }
  d.showSeed++;d.ShotPlanner.restore({offset:923,prior:[]});
  d.quickTweaks.lessFx=true;
  d.plan=[{...d.plan[0],end:4.5},{...d.plan[1],start:4.5,rig:rig('other'),cueEdit:null}];
  d.editedStarts=[0,4.5];d.cues=[[0,'intro'],[4.5,'chorus']];
  d.recordFrame(5);d.recordFrame(7.5);d.finishPass();
  return copy(d.session.bank[0])
}
function reopen(take){
  const d=desk();d.session.bank=[take];d.pickPass(0);
  d.ShotPlanner.restore(live);d.showSeed=12;d.showHasWall=false;
  d.plan=[{...d.plan[0],rig:rig('live'),end:8}];d.cues=[[0]];d.editedStarts=null;
  d.sourceShots.moves=[{x:90}];d.lineOverrides.clear();
  d.track.options={place:'studio',meter:'double'};d.world.scene='studio';
  d.rigs=[rig('live'),rig('spare')];d.busRig.set(0,d.rigs[0]);
  d.bus.mode='manual';d.dispatch.next={i:1};d.opts.place='studio';
  return d
}
test('reopened takes use the original camera positions, cue times, PV order and per-cue lighting run after seeks',async()=>{
  const take=capture(),raw=JSON.stringify(take),d=reopen(take);
  assert.doesNotMatch(raw,/omit-this|blob:local/);
  assert.equal(new Set(take.events.map(x=>x.score)).size,2);
  assert.equal(new Set(take.events.map(x=>x.lightSheet)).size,3);
  const keys=['track','world','plan','cues','sourceShots','rigs','layers','opts','editedStarts','showSeed','showHasWall'];
  const before=keys.map(k=>d[k]);
  await d.playPass();
  assert.equal(d.session.play.auto,true);assert.equal(d.showSeed,4);
  assert.deepEqual(copy(d.ShotPlanner.snapshot()),saved);
  assert.equal(d.track.meta.url,'blob:local');assert.equal(d.world.scene,'tidal');
  assert.deepEqual(copy(d.track.moves),[{x:1},{x:2}]);
  assert.equal(d.sourceShots.pickups.get(3),d.sourceShots.parts[1]);
  assert.equal(d.session.play.lightSheet.run,-421);
  assert.equal(d.lineOverrides.get('line').layout,'center');
  d.setReplay(1.2);assert.equal(d.programRig(0,1.2).choice,'shoeRise');
  d.setReplay(1.6);assert.equal(d.programRig(0,1.6).choice,'far');
  d.setReplay(3.1);assert.equal(d.session.play.shot,d.plan[1]);
  assert.equal(d.session.play.shot.split1x3,true);
  assert.equal(d.session.play.lightSheet.run,7);
  assert.equal(d.lineOverrides.get('line').layout,'changed');
  assert.equal(d.session.play.shot.splitRigs[2].choice,'right');
  d.setReplay(6);assert.equal(d.plan[1].start,4.5);
  assert.equal(d.ShotPlanner.salt(),923);assert.equal(d.showSeed,5);
  assert.equal(d.quickTweaks.lessFx,true);assert.equal(d.session.play.lightSheet.run,923);
  d.setReplay(.3);assert.equal(d.plan[1].start,3);
  assert.equal(d.quickTweaks.lessFx,false);assert.deepEqual(copy(d.ShotPlanner.snapshot()),saved);
  d.plan[0].rig.choice='temporary';d.rigs[0].choice='edited';
  d.setReplay(8);
  assert.equal(d.session.play,null);keys.forEach((k,i)=>assert.equal(d[k],before[i],k));
  assert.equal(d.bus.mode,'manual');assert.equal(d.busRig.get(0),d.rigs[0]);
  assert.equal(d.dispatch.next.i,1);assert.equal(d.lineOverrides.size,0);
  assert.deepEqual(copy(d.ShotPlanner.snapshot()),live);assert.equal(d.storage.size,0);
  assert.deepEqual(d.audioLog,['half','double']);assert.equal(d.rebuilt,0);
  assert.equal(JSON.stringify(take),raw)
});
test('manual blackout survives a new-format replay, including a release while replaying',async()=>{
  for(const held of [true,false]){
    const d=reopen(capture());
    Object.assign(d.bus,{manualFtb:!held,fade:+!held,ftb:!held});
    await d.playPass();
    Object.assign(d.bus,{manualFtb:held,fade:+held,ftb:held,blackRun:null});
    d.stopPass();assert.equal(d.bus.manualFtb,held);assert.equal(d.bus.fade,+held);assert.equal(d.bus.ftb,held)
  }
});
test('replay restores the original still bank and keeps the last rapid insert shared across cues',async()=>{
  const f=desk();
  f.plan[0].inserts[0].end=3.1;f.plan[1].inserts=f.plan[0].inserts;
  f.startPass();f.recordFrame(2);f.finishPass();
  const d=reopen({...copy(f.session.bank[0]),still:'recorded'});
  Object.assign(d,{cueKey:'fixture',hasStill:true,stillBus:{canvas:{frame:'original'}},W:32,H:18,
    Image:class{async decode(){this.frame=this.src}},
    paper:()=>({canvas:{}}),blit:(out,image)=>out.canvas.frame=image.frame});
  await d.playPass();
  assert.equal(d.plan[0].inserts,d.plan[1].inserts);
  assert.equal(d.stillBus.canvas.frame,'recorded');
  d.stopPass();assert.equal(d.stillBus.canvas.frame,'original')
});
test('a displaced Macro keeps the current song clock and older takes still use their own paths',async()=>{
  for(const macro of [true,false]){
    const take=capture();
    if(!macro)for(const ev of take.events)for(const key of ['score','slot','lightSheet','directed','letters','tweaks'])delete ev[key];
    const d=reopen(take),delta=macro?11:0;
    d.audio.currentTime=delta;
    await d.playPass(macro);d.setReplay(1.2+delta);
    assert.equal(d.programRig(0,1.2+delta).choice,'shoeRise');
    assert.equal(d.programRig(0,1.2+delta).clock.at,delta);
    assert.equal(d.ShotPlanner.salt(),live.offset);assert.ok(!d.session.play.auto);
    assert.equal(d.showSeed,macro?12:4);d.stopPass();assert.equal(d.showSeed,12)
  }
});
test('automatic replay keeps the whole-shot spatial clearance decision even though the live bus is parked',()=>{
  const d={bus:{mode:'auto'},session:{},track:{world:{scene:'tidal'}},LiveLyrics:{state:{}},
    camera:noop,poseFor:(_r,t)=>({t}),spatialCanRender:(_id,pose)=>pose.t<3};
  const check=vm.runInNewContext(part('space','const spatialShotCache=','// Section-level atmosphere')+'spatialCanRenderForShot',d);
  const look=()=>({shot:{start:0,end:4,length:0,rig:{}}});
  assert.equal(check('floor',{t:1},look()),false);
  d.bus.mode='manual';d.session.play={auto:true};
  assert.equal(check('floor',{t:1},look()),false);
  d.session.play.auto=false;assert.equal(check('floor',{t:1},look()),true)
});
test('PGM replay renders a same-channel preview dissolve and the recorded three-panel shot',async()=>{
  const f=desk();f.plan[1].id=0;f.bus.pv=0;
  f.startPass();f.bus.level=.00004;f.recordFrame(2.7);
  f.bus.level=0;f.recordFrame(3.2);f.recordFrame(7);f.finishPass();
  const d=reopen(copy(f.session.bank[0]));
  await d.playPass();d.setReplay(2.7);
  const drawn=[],canvas={canvas:{}};
  const redraw=vm.runInNewContext(part('mixer','function redraw(','const maskFill=')+'redraw',{
    ...d,program60:false,view:'basic',player:{material:{}},camera:noop,poseFor:r=>r,
    FlyDesk:{state:{},adjust:r=>r,preview:r=>r,output:noop,memoryFeed:noop},
    mixLevel:()=>d.bus.level,frameLook:null,planFrame:()=>({}),stageShow:noop,
    updateWall:noop,updateScreens:noop,mixScratch:canvas,A:canvas,B:canvas,
    pg:canvas,cleanFeed:canvas,stageOutput:{accept:()=>true},refreeze:false,
    drawSplit1x3:(_t,s)=>drawn.push(s.splitRigs.map(r=>r.choice).join('+')),
    feedCamera:(_t,p)=>drawn.push(p.choice),mixCameras:noop,paintLayers:noop,blit:noop
  });
  redraw(2.7,0);assert.equal(d.bus.level,.00004);
  assert.deepEqual(drawn,['far','left+centre+right']);
  d.setReplay(3.2);drawn.length=0;redraw(3.2,0);
  assert.deepEqual(drawn,['left+centre+right'])
});
test('a saved studio cut can replay the stand wipe across pinned cameras without enabling unmarked boundaries',()=>{
  const left={section:'verse',start:0,rig:{studioPortrait:true},cueEdit:{locked:true,cam:0,transition:'cut'}};
  const right={section:'chorus',start:4,rig:{studioPortrait:true},cueEdit:{locked:true,cam:1}};
  const views=[];
  const d={plan:[left,right],atShot:t=>+(t>=4),bus:{},dispatch:{},opts:{autoCut:'style'},quickTweaks:{},
    poseFor:x=>x,drawStandWipe:(_t,_pg,r)=>views.push(r)};
  const draw=vm.runInNewContext(part('mixer','function studioObjectWipe(','function drawStandWipe(')+'studioObjectWipe',d);
  assert.equal(draw(3.92),false);
  left.cueEdit.direction={studioWipe:true};
  assert.ok(draw(3.92));assert.ok(draw(4.1));assert.deepEqual(views,[right.rig,left.rig]);
  assert.equal(draw(4.6),false);
  d.quickTweaks.lessFx=true;assert.equal(draw(3.92),false);d.quickTweaks.lessFx=false;
  right.rig.studioPortrait=false;assert.equal(draw(3.92),false)
});
