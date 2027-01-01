'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {pickView}=require('../live-stage/view-cameras.js');
const clone=x=>JSON.parse(JSON.stringify(x));
function read(file,from,to){
  const text=fs.readFileSync(path.join(__dirname,'../live-stage',file),'utf8');
  const a=from?text.indexOf(from):0,b=to?text.indexOf(to,a):text.length;
  assert.ok(a>=0&&b>a,file+' '+from);
  return text.slice(a,b)+'\n';
}
function stage(scene='tidal'){
  const world={scene,seed:11},profile={emptyViews:[]};
  const opts={seconds:.8,transition:'mix',lyricLayout:'full',keySrc:1,ledSrc:1,wallSrc:1,opacity:35,pace:1};
  const ctx={track:{world,beat:.5},opts,rad:Math.PI/180,world,copy:clone,
    mix:(a,b,u)=>a+(b-a)*u,clamp:(n,l=0,h=1)=>Math.min(h,Math.max(l,n)),
    sourceCapabilitiesFor:()=>({maxYawDeg:36}),rollCapFor:()=>6,
    STAGE_PROFILES:{tidal:profile,studio:profile,kagura:profile},
    LiveStageDefaults:{lighting:{automaticLaserVenues:['tidal']}},
    LiveLighting:{rig:{tidal:{truss:[0,6]}}},ConcertLenses:{choices:[],has:()=>false},
    portraitFamilies:{},routeGroups:{settle:[],unfold:[],approach:[],scan:[]},headlineMotions:[],
    motionNames:{},compositions:{},DIRECTOR_RULES:{sections:{pre_chorus:{preChorusPushSeconds:3}},constraints:{}},
    directorRuleFor:()=>({crashPush:{min:1,max:3,rack:.8}}),
    BASE_CAMS:6,MAX_CAMS:12,fields:[],baseline:{},DEFAULT_DIRECTOR_RULES:{profiles:{}},
    switchTimes:[.8],transitions:{mix:'Mix'},mounts:{free:1},
    shotTemplate:()=>({choice:'vistasHall',keys:[{at:0,v:[3,1,12,1,4,.1,0]},{at:1000,v:[3,1,15,1,4,.1,0]}],
      curve:'ease',seconds:6,after:'hold'}),bus:{mode:'auto',pv:1,pg:0},dispatch:{},session:{},audio:{currentTime:0},
    ProShow:{read(s){return s.cueEdit?.show&&{...s.cueEdit.show,motionStart:s.start,motionEnd:s.end}}}};
  ctx.window=ctx;
  vm.runInNewContext(
    read('director.js','const bounds=','function shotTemplate(')+
    read('director.js','function validShotRig(','function schedule(')+
    read('curves.js','const cameraCurves=','function motionLabel(')+
    read('direction.js','function studioTake(','function cutTo(')+
    read('direction.js','const driveMotions=','function arenaEnabled(')+
    read('direction.js','function formationRail(','function releaseTake(')+
    read('show.js','function eyeRail(','const phraseViews=')+
    read('engine/crowd.js','function house(kind,','function direct(list,')+'const HouseCrowd={house};\n'+
    read('pro-camera.js')+read('editor.js','function validatePack(','function persist('),ctx);
  return ctx;
}
function roundTrip(c,rig){
  const pack={version:2,opts:c.opts,rigs:Array(6).fill({...rig,name:'Rig'})};
  return c.validatePack(clone(pack)).rigs[0];
}
test('camera variants are distinct in the same venue, with optical and extended stops preserved',()=>{
  const c=stage(),pro=c.ProCamera;
  for(const ids of [['prePush','preLift','preSlant','preCompress'],['chorusRelease','chorusArc','chorusDive'],
                     ['houseView','houseOpen','houseFarewell']]){
    const keys=ids.map(id=>JSON.stringify(roundTrip(c,pro.editable(id,6)).keys));
    assert.equal(new Set(keys).size,ids.length);
  }
  assert.equal(roundTrip(c,pro.editable('arenaStands',6)).keys[0].v[0],12.1*.91);
  assert.ok(roundTrip(c,pro.editable('arenaBalcony',6)).keys.at(-1).v[4]>15);
  assert.ok(roundTrip(c,pro.editable('standsRail',6)).keys[0].v[1]>2.18);
  const eye=roundTrip(c,pro.editable('eyePush',6));
  assert.ok(eye.eyes&&eye.dolly&&eye.keys.at(-1).v[4]<1);
  const k=stage('kagura').ProCamera;
  assert.equal(k.editable('standsRail',6),null);
  assert.equal(k.editable('arenaRise',6),null);
  assert.ok(k.editable('diagonal',6).approach);
  const studio=stage('studio');
  const face=roundTrip(studio,studio.ProCamera.editable('studioRackOut',6));
  assert.ok(face.studioRack&&face.studioPortrait&&face.keys[1].v[0]>face.keys[0].v[0]);
  assert.equal(studio.ProCamera.editable('split1x3',6),null);
});
test('offline capture ignores the live bus and preserves a full rapid sequence on retime, PVW and PGM',()=>{
  const c=stage(),pro=c.ProCamera;
  const shot={id:1,start:10,end:14,rig:c.shotTemplate()};
  c.bus.mode='manual';c.ProShow.read=()=>{throw Error('read live state')};
  for(const count of [2,3,4]){
    const step=4/count;
    shot.inserts=Array.from({length:count},(_,i)=>({rapid:true,start:10+i*step,end:10+(i+1)*step,
      rig:{...c.shotTemplate(),choice:'child'+i,cueClock:{start:10+i*step,duration:step}}}));
    const take=pro.capture(shot,10,true);
    shot.inserts[0].rig.keys[0].v[2]=37;
    assert.equal(take.inserts[0].rig.keys[0].v[2],12);
    const group=roundTrip(c,pro.asDraft(take));
    const moved=pro.retime(take,20,28);
    assert.equal(moved.inserts.at(-1).end,28);
    assert.equal(moved.inserts[0].rig.cueClock.duration,step*2);
    c.programRig=()=>group;
    c.phase=(r,t)=>t/4;
    c.ProShow.read=()=>null;
    for(let i=0;i<count;i++){
      const t=step*(i+.5);
      assert.equal(pro.incoming(shot,t).shot.rig.choice,'child'+i);
      assert.equal(pro.begin(shot,t,false,true).shot.rig.choice,'child'+i);
    }
    c.ProShow.read=()=>{throw Error('read live state')};
    const malformed=clone(group);
    malformed.cameraTake.inserts[0].rig.keys[0].v[2]=null;
    assert.throws(()=>roundTrip(c,malformed));
  }
});
test('split, paired and studio transitions retain every secondary rig and their clocks',()=>{
  for(const [scene,motion] of [['tidal','split1x3'],['tidal','linkedMotion'],['studio','studioWipe']]){
    const c=stage(scene),pro=c.ProCamera;
    const shot={start:10,end:15,id:1,rig:c.shotTemplate(),cueEdit:{show:{motion}}};
    const take=pro.capture(shot,10,true),restored=roundTrip(c,pro.asDraft(take));
    assert.deepEqual(clone(restored.cameraTake),clone(take));
    const moved=pro.retime(take,30,40);
    if(take.splitRigs){
      assert.equal(moved.splitRigs.length,3);
      assert.deepEqual(new Set(pro.warm(shot,10).map(pickView)),new Set(['left','right',null]));
      assert.ok(moved.splitRigs.every(r=>r.cueClock.start===30&&r.cueClock.duration===10));
    }else{
      assert.ok(Math.abs(moved.pair.to-(30+2*(take.pair.to-10)))<1e-8);
      assert.equal(!!take.pair.wipe,motion==='studioWipe');
      assert.equal(pro.bank(restored,0,null,.99).shot.rig.choice,take.pair.rig.choice);
    }
    const bad=clone(take);
    if(bad.pair)bad.pair.to=bad.pair.from;else bad.splitRigs.pop();
    assert.equal(pro.validTake(bad),false);
  }
});
test('a second captured cue with identical timing still uses its own lens and key',()=>{
  const c=stage(),pro=c.ProCamera;
  const shot={start:2,end:6,id:1,rig:c.shotTemplate(),key:true,keyRig:c.shotTemplate(),src:3};
  const take=pro.capture(shot,2,true);
  const read=source=>pro.incoming({...shot,cueEdit:{show:{motion:'captured',cameraTake:source}}});
  const first=read(take);
  const second=clone(take);second.rig.keys[0].v[2]=-30;
  assert.equal(read(second).shot.rig.keys[0].v[2],-30);
  assert.equal(first.shot.rig.keys[0].v[2],12);
  assert.equal(first.keyRig.choice,shot.keyRig.choice);
  assert.equal(first.opacity,35);
});
