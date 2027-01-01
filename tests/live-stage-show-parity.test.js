'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=id=>fs.readFileSync(path.join(__dirname,'../live-stage',id+'.js'),'utf8').replaceAll('\r\n','\n');
const part=(id,a,b)=>{
  const s=read(id),i=s.indexOf(a),end=s.indexOf(b,i);
  assert.ok(i>=0&&end>i,id+' missing '+a+' or '+b);
  return s.slice(i,end);
};
const json=x=>JSON.parse(JSON.stringify(x)),nothing=()=>{};
class Vec {
  constructor(x,y,z){this.set(x,y,z)}
  set(x,y,z){this.x=x;this.y=y;this.z=z;return this}
}
function fixture() {
  const shot={start:0,end:4,section:'intro',rig:{}},cuesByTime=new Map();
  const parts=['intro','verse','pre_chorus','chorus','interlude','verse','bridge','chorus','outro']
    .map((label,i)=>({label,start:i*24,end:i*24+24,energy:label==='verse'?.37:.79}));
  const C=vm.createContext({
    THREE:{Vector3:Vec,Vector4:Vec},plan:[shot],sourceShots:{parts},quickTweaks:{},
    track:{zero:0,beat:.5,world:{scene:'tidal',seed:19},phrases:[],hooks:[],meta:{},audio:{energyRate:20,energy:Array(4400).fill(146)}},
    opts:{fx:2,style:'fast',light:'auto',atmosphere:'auto',showPalette:'auto',typeStyle:'auto',wall:'auto'},
    atShot:()=>0,audio:{currentTime:0,paused:false},session:{play:null},nowSec:()=>0,
    sectionBoundsFor:()=>parts[0],resolveEffectiveStyle:s=>s,ShotPlanner:{salt:()=>0},
    lightAtTime:()=>1,roleAt:()=> 'vistas',storyLook:()=>({type:'side',wall:'silk',insetY:695,light:'venue'}),
    liveLook:null,showHasWall:true,notice:nothing,saveScore:nothing,invalidate:nothing,paintCues:nothing,
    cuesByTime,schedule:()=>{shot.cueEdit=cuesByTime.get(shot.start);return [shot]},
    frameLook:{shot,wc:'auto',fc:'auto',type:'side'},singerLighting:{},LiveVJ:{current:()=> 'silk'},$:()=>({}),fmt:String,
    ProCamera:{choices:()=>[['plain','Plain']],validTake:o=>o?.camera===2,capture:()=>({scene:'tidal',camera:2})},
    clamp:(n,min=0,max=1)=>Math.max(min,Math.min(max,n)),mix:(a,b,t)=>a+(b-a)*t
  });
  C.window=C;
  vm.runInContext([
    read('schema/live-stage-defaults'),read('engine/stages/arena'),
    read('engine/stages/lighting').replace(' return {dressed,',' return {patchRows,dressed,'),
    'this.ld=LiveLighting;',read('engine/crowd'),
    part('space','const spatialChoices=','const spatialLetters=')+'const spatialLetters=new Set(spatialChoices.map(a=>a[0]));',
    part('space','function stageBurstSeconds','function effectScore('),
    part('rules','const VALID_LYRIC_TYPES','function directorRuleFor'),part('score','const typeChoices=','const blendChoices'),
    part('score','function sceneIntent','function paintCues'),read('pro-show'),
    read('show-console').replace('return {init,refresh,toggle}','return {copy(){takeLook();return clipboard}}')
  ].join('\n'),C);
  const points=[.28,6.52].flatMap(y=>[-1,1].flatMap(s=>[1,2,3,4,5,6].map(x=>new Vec(s*x,y,y>2?.3:-1.8))));
  C.ld.patchRows(points.map(pivot=>({pivot})),new Set());
  const cue=t=>C.ld.score(t,{h:3},{shot,light:'venue'});
  return {C,p:C.ProShow,shot,cue,points};
}

test('a locked look keeps its original LD clock across a new run, including the cuts inside one formation',()=>{
  const {C,p,shot,cue}=fixture();
  const plan=C.ld.timeline(),seen=new Set();
  assert.equal(plan,C.ld.timeline());
  assert.equal(plan.scene,'tidal');
  C.session.play={lightSheet:json(plan)};
  assert.equal(C.ld.timeline(),C.session.play.lightSheet);
  C.session.play=null;
  for(const event of plan.events){
    const t=(event.start+event.end)/2;
    Object.assign(shot,{start:t-.25,end:t+.25,cueEdit:null});
    const original=cue(t);
    if(!original.ld.formation)continue;
    seen.add(event.effect);
    shot.cueEdit={...json(p.capture(shot,0)),locked:true};
    C.ShotPlanner.salt=()=>1369603525;
    const replay=cue(t);
    assert.equal(replay.ld.effect,event.effect);
    assert.equal(replay.ld.formation.clock,original.ld.formation.clock);
    assert.deepEqual(json(replay.houseSweep||null),json(original.houseSweep||null));
    assert.equal(C.ld.timeline().run,1369603525);
    C.ShotPlanner.salt=()=>0;
  }
  assert.ok(seen.has('houseRelay')&&seen.has('silverRise'));
  C.quickTweaks.lessFx=true;
  assert.ok(!cue(shot.start+.2).ld.formation);
});

test('copying an audience formation carries the real beam sweep and a validated camera, not implicit blackout controls',()=>{
  for(const id of ['houseRelay','silverRise']){
    const {C,p,shot,cue}=fixture(),t=3.65;
    p.set('ld',id);C.singerLighting.cue=cue(t);
    assert.ok(C.singerLighting.cue.houseSweep);
    const copy=json(C.ShowConsole.copy());
    p.release();p.recall(copy);
    assert.ok(cue(t).houseSweep);
    assert.equal(p.read(shot,t).cameraTake.camera,2);
    p.store();shot.cueEdit=json(shot.cueEdit);
    assert.ok(cue(t).houseSweep);
    assert.equal(p.read(shot,t).motion,'captured');
    p.set('motion','plain');p.store();
    assert.equal(shot.cueEdit.show.cameraTake,undefined);
    p.recall({motion:'captured',cameraTake:{scene:'tidal',camera:1}});
    assert.equal(p.read(shot,t).motion,'plain');
    assert.equal(p.supported('cameraTake',{scene:'studio',camera:2}),false);
    p.set('master',0);assert.ok(!cue(t).houseSweep);
  }
});

test('the rate fader survives a four-second cue and safe atmosphere overrides, while blackout still wins',()=>{
  const {C,p,shot,cue,points}=fixture();
  function signature(){
    return JSON.stringify([.38,1.27,2.79].map(t=>{
      const c=cue(t);
      return points.map(point=>[c.ld.level(1,point),c.choreo.aim(new Vec(),point,new Vec(),point.y<2)]);
    }));
  }
  for(const id of ['rearColumns','irisBloom','goldSteps','silverRise','screenFrame','sideAisle']){
    const values=new Set();
    for(const v of [.5,1,2]){
      p.release();C.cuesByTime.clear();shot.cueEdit=null;
      p.set('ld',id);p.set('speed',v);
      const before=signature();p.store();shot.cueEdit=json(shot.cueEdit);
      assert.equal(signature(),before,id);
      values.add(before);
    }
    assert.equal(values.size,3,id);
    for(const air of ['mist','rays','dust','confetti']){
      shot.cueEdit.atmosphere=air;
      assert.equal(cue(1).ld.effect,id);
    }
    shot.cueEdit.atmosphere='off';assert.ok(!cue(1).ld.formation);
  }
});

test('the finale and audience reactions run from the cue, with talk and studio guards',()=>{
  const {C,p,cue,shot}=fixture();
  C.track.world.scene='celestia';
  p.set('section','finale');p.store();
  const c=cue(1);assert.equal(c.choreo.finale,true);
  assert.equal(C.HouseCrowd.sample(1,.5,false,c).jump,1);
  p.set('crowdAct','wave');p.store();shot.cueEdit=json(shot.cueEdit);
  const wave=cue(1);
  assert.equal(C.HouseCrowd.sample(1,.5,false,wave).wave,1);
  assert.equal(C.HouseCrowd.sample(1,.5,true,wave).wave,0);
  p.set('crowdAct','hold');assert.equal(C.HouseCrowd.sample(1,.5,false,cue(1)).hold,1);
  C.track.world.scene='studio';
  assert.equal(p.supported('crowdAct','wave'),false);
  assert.equal(p.supported('section','finale'),false);
});

test('PV capture preserves an automatic layout, and both inset positions and timed routing remain editable',()=>{
  const {C,p,shot}=fixture();
  shot.rig.concertLens='lyricPass';
  shot.cueEdit=json(p.capture(shot,0));
  C.storyLook=()=>({type:'gleam',wall:'text'});
  assert.equal(C.sceneIntent(1).insetY,695);
  assert.equal(p.read(shot,1).screenLyrics,'lyricPass');
  for(const [id,y] of [['sideStrong',435],['sideWide',695]]){
    p.set('typeStyle',id);p.set('passIn',.2);p.set('passOut',.8);p.store();
    shot.cueEdit=json(shot.cueEdit);
    assert.equal(C.sceneIntent(1).insetY,y);
    assert.equal(p.read(shot,1).passOut,.8);
  }
  shot.cueEdit=null;shot.rig={arenaSweep:true};shot.specialMove='chorusRelease';
  assert.equal(p.capture(shot,0).show.screenLyrics,'chorusPass');
  C.track.musicOnly=true;
  assert.equal(p.supported('screenLyrics','chorusPass'),false);
});

test('a twelve-second confetti cue crosses cuts and seeks, but copy never re-fires it',()=>{
  const {C,p,shot}=fixture();
  assert.equal(C.stageBurstSeconds('confetti'),8);
  assert.equal(p.supported('dropSeconds','13'),false);
  p.set('dropSeconds','12');p.set('confetti','on');
  const recipe=json(p.memory());
  assert.equal(recipe.dropSeconds,'12');
  assert.ok(!recipe.confetti);
  assert.equal(p.read(shot,10).confetti,'on');
  p.store();shot.cueEdit=json(shot.cueEdit);
  const next={start:4,end:20};
  C.plan.push(next);
  const sample=t=>C.carryBursts(next,t,p.read(next,t));
  assert.equal(sample(10).confettiStart,0);assert.equal(sample(10).dropSeconds,12);
  assert.equal(sample(12).confetti,undefined);
  next.cueEdit={show:{confetti:'off'}};
  assert.equal(sample(9).confetti,'off');
  p.recall(recipe);
  assert.equal(p.snapshot().confetti,undefined);
});

test('the professional screen route hits the same opening, phrase and tail, and hands back on the chosen frame',()=>{
  const {C,p,shot}=fixture();
  Object.assign(C.opts,{lyrics:true,lyricLayout:'full',led:true});
  Object.assign(C,{plainCaption:()=>true,artLevel:()=>1,bus:{level:0},stageLyricsHidden:()=>false,
    stageProfile:()=>({sides:true}),directed:true,pgm:{h:3,yaw:0}});
  vm.runInContext(part('side-screens',' function sungFraction(l)',' function paintWings(')+
    '\nthis.SideScreens={direct};this.routeFrame=(frameLook,t)=>{const shot=frameLook.shot;'+
    part('mixer','   const patch=globalThis.ProShow?.read?.(shot,t),route=','\n }\n if(program60&&!still&&!holdLyrics)')+
    '\nreturn frameLook.route}',C);
  function render(t){
    return C.routeFrame({shot,active:true,type:'side',wall:'silk',fc:'auto',wc:'auto',
      u:.5,art:{},line:{time:t*1000,text:'珠光'}},t);
  }
  shot.rig.arenaSweep=true;shot.specialMove='chorusRelease';
  assert.deepEqual([.2,2,3.8].map(render),['strike','centre','tail']);
  shot.cueEdit={...json(p.capture(shot,0)),locked:true};
  shot.rig={};shot.specialMove=null;
  assert.deepEqual([.2,2,3.8].map(render),['strike','centre','tail']);
  p.set('passIn',.2);p.set('passOut',.75);
  assert.deepEqual([.6,1,3.01].map(render),['front','centre','front']);
  C.showHasWall=false;assert.equal(render(1),'wings');
  C.pgm.h=2;assert.equal(render(1),'front');
  C.stageLyricsHidden=()=>true;assert.equal(render(1),undefined);
});
