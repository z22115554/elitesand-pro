'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function read(file,from,to){
  const body=fs.readFileSync(path.join(__dirname,'../live-stage',file),'utf8');
  return from?body.slice(body.indexOf(from),body.indexOf(to))+'\n':body+'\n';
}
function stage(){
  const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
  const world={scene:'tidal',seed:234},c={rad:Math.PI/180,PI:Math.PI,clamp,world,track:{world},
    mix:(a,b,f)=>a+(b-a)*f,sin:Math.sin,cos:Math.cos,abs:Math.abs,
    smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)},
    sourceCapabilitiesFor:()=>({maxYawDeg:24}),rollCapFor:()=>4,quickTweaks:{},
    opts:{bounce:true},window:{},params:new URLSearchParams(),motionNames:{},compositions:{}};
  vm.runInNewContext(
    read('director.js','const bounds=','function shotTemplate(')+
    read('director.js','function interp(','// A 0.15 m')+
    read('director.js','function poseFor(','function exposureClass(')+
    read('curves.js','const cameraCurves=','function motionLabel(')+
    read('dispatch.js','function mountedFrame(','function cancelDispatch(')+
    read('engine/rig.js','function safeLens(','function targetMove(')+
    read('engine/theatre.js','const stageClearance=','// Trace the reflected')+
    read('concert-lenses.js')+read('solo-camera.js'),c);
  return c;
}

test('concert lenses respect body clearance, camera limits and a repeatable song clock',()=>{
  const c=stage(),l=c.ConcertLenses;
  assert.equal(l.choices.length,12);
  assert.equal(l.build('bogus',{},1),null);
  for(const scene of ['tidal','kagura','nocturne','shore']){
    c.world.scene=scene;
    for(const [id] of l.choices)for(const sign of [-1,1]){
      const dur=l.minSeconds[id],rig=l.build(id,{start:7,end:7+dur},sign,sign<0?.04:.97);
      assert.equal(rig.choice,id);assert.equal(rig.concertLens,id);
      const before=JSON.stringify(rig);
      for(let frame=0;frame<=36;frame++){
        const time=7+dur*frame/36;
        const a=c.cameraInVenue(c.poseFor(rig,time,{pulse:.8}),scene);
        assert.ok([a.h,a.y,a.d,a.x,a.yaw,a.roll,a.elev].every(Number.isFinite),id);
        assert.ok(a.y+a.d*Math.sin(a.elev)>=.139,id);
        assert.ok(Math.abs(a.yaw)<=24.0001*c.rad&&Math.abs(a.roll)<=4.0001*c.rad,id);
        if(id==='lockedArc'||id==='dollyZoom'||id==='stillHold'){
          assert.equal(a.h,rig.keys[0].v[0]);assert.equal(a.x,rig.keys[0].v[5]);
        }
      }
      assert.deepEqual(c.mountedFrame(rig,.31,0),c.mountedFrame(rig,.31,180));
      assert.equal(JSON.stringify(rig),before);
    }
  }
});

test('the lyric pass opens enough for installed screens and leaves side room for front type',()=>{
  const c=stage();
  c.stageProfile=()=>({wallPos:{y:3.12,z:-4.18},sides:{}});
  const mid=()=>c.interp(c.ConcertLenses.build('lyricPass',{start:0,end:5},1,.5),.47);
  const front=mid();
  assert.ok(front[0]<4&&front[5]>.4);
  c.opts.led=true;
  const wings=mid();
  assert.ok(wings[0]>6.4&&Math.abs(wings[5])<.1);
  c.showHasWall=true;
  const wall=mid();
  assert.ok(wall[0]>4.4&&wall[0]<6&&wall[1]>1.7&&Math.abs(wall[5])<.21);
  assert.ok(Math.abs(wall[2])<13);
});

test('moving lens attributes survive desk selection, save and reconstruction',()=>{
  const c=stage(),l=c.ConcertLenses;
  Object.assign(c,{STAGE_PROFILES:{tidal:{emptyViews:[]},studio:{emptyViews:[]}},
    LiveStageDefaults:{lighting:{automaticLaserVenues:['tidal']}},LiveLighting:{rig:{}},
    portraitFamilies:{},routeGroups:{settle:[],unfold:[],approach:[],scan:[]},
    arenaMotions:[],audienceMotions:[],headlineMotions:[],driveMotions:[]});
  Object.assign(c,{BASE_CAMS:6,MAX_CAMS:12,fields:[],baseline:{},DEFAULT_DIRECTOR_RULES:{profiles:{}},
    switchTimes:[.8],transitions:{mix:'Mix'},mounts:{free:1},shotTemplate:()=>({})});
  vm.runInNewContext(read('pro-camera.js')+read('editor.js','function validatePack(','function persist('),c);
  const pro=c.window.ProCamera;
  const opts={seconds:.8,transition:'mix',lyricLayout:'full',keySrc:1,ledSrc:1,wallSrc:1,opacity:35};
  const solos=c.SoloCamera.choices;
  assert.equal(solos.length,42);
  // Check the CAM editor itself, which displays only editable recipe groups.
  let menu;
  const select={dataset:{},querySelectorAll:()=>[],options:[{after(...g){menu=g}}]};
  Object.assign(c,{ProCamera:pro,$:()=>select,
    el:()=>({dataset:{},items:[],append(o){this.items.push(o.value)}}),
    Option:function(label,value){this.value=value}});
  vm.runInNewContext(read('editor.js','function editorRecipes(','function switchDraft('),c);
  c.editorRecipes();
  assert.equal(new Set(solos.map(([id])=>id)).size,solos.length);
  for(const label of ['單人近景',...c.SoloCamera.sections]){
    const group=menu.find(g=>g.label===label);
    assert.equal(group.items.length,label==='單人近景'?14:7);
    assert.deepEqual(group.items,Array.from(solos.filter(([id])=>pro.group(id)===label),([id])=>'recipe:'+id));
  }
  // The catalogue now exceeds one twelve-camera desk.
  const recalled=[];
  for(let i=0;i<solos.length;i+=7){
    const rigs=solos.slice(i,i+7).map(([id,name])=>({...pro.editable(id,6),name}));
    recalled.push(...c.validatePack(JSON.parse(JSON.stringify({version:2,opts,rigs}))).rigs);
  }
  for(const [i,[id]] of solos.entries()){
    const r=recalled[i];
    assert.equal(r.soloLens,id);assert.equal(r.stationary,true);
    assert.ok(pro.choices().some(([k])=>k===id));
    assert.ok(!pro.choices('studio').some(([k])=>k===id));
    const edits=({pulseDuo:1,pulseTrio:2,pulseQuartet:3})[id]||0;
    assert.equal(r.keys.filter(k=>k.cut).length,edits);
    for(let n=1;n<=edits;n++){
      const k=r.keys[n];
      assert.deepEqual(c.interp(r,(k.at-.1)/1000),r.keys[n-1].v);
      assert.deepEqual(c.interp(r,k.at/1000),k.v);
    }
  }
  const rigPack={version:2,opts,rigs:l.choices.map(([id,name])=>({...pro.editable(id,6),name}))};
  const restored=c.validatePack(JSON.parse(JSON.stringify(rigPack))).rigs;
  for(const [i,[id]] of l.choices.entries()){
    assert.ok(pro.choices().some(([k])=>k===id));
    assert.ok(!pro.choices('studio').some(([k])=>k===id));
    const rig=restored[i];
    assert.equal(rig.concertLens,id);assert.equal(rig.choice,'custom');
    assert.equal(rig.cueClock,undefined);assert.equal(rig.stationary,true);
    if(id==='pullFocus'){
      assert.equal(c.poseFor(rig,0,{},0).focusDist,1.14);
      const end=c.poseFor(rig,12,{},1);
      assert.equal(end.focusDist,end.d);
      rig.focusDist=2.75;
      assert.equal(c.poseFor(rig,0,{},0).focusDist,2.75);
    }
    if(id==='longHand'){
      assert.notDeepEqual(c.interp(rig,.4),c.mountedFrame(rig,.4,6));
      c.quickTweaks.steady=true;
      assert.deepEqual(c.interp(rig,.4),c.mountedFrame(rig,.4,6));
    }
  }
});

test('a longer held take never stretches a whip or blackout across the verse',()=>{
  const c=stage(),l=c.ConcertLenses;
  for(const id of ['whipPan','hiddenCut']){
    const rig=l.build(id,{start:0,end:2.9},-1,.1);
    for(const seconds of [3,6,10,20,60]){
      l.retime(rig,seconds);rig.seconds=seconds;
      const width=(rig.keys.at(-2).at-rig.keys[1].at)*.001*seconds;
      assert.ok(Math.abs(width-(id==='whipPan'?.43:.61))<.063);
      if(id==='hiddenCut'){
        assert.deepEqual(c.interp(rig,.4995),rig.keys[2].v);
        assert.ok(c.interp(rig,.5).every((v,i)=>v===rig.keys[3].v[i]));
      }
      if(id==='whipPan'){
        const at=dt=>c.poseFor(rig,0,{},.5+dt/seconds).shutter;
        assert.ok(at(0)>.02);
        assert.ok(at(.32)<.004&&at(-.32)<.004);
      }
    }
    const key=rig.keys[1];key.at=300;
    l.retime(rig,2);
    assert.equal(key.at,300);
  }
});
