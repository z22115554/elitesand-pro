'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), path = require('node:path'), fs = require('node:fs');
const read = name => fs.readFileSync(path.join(__dirname, '../live-stage', name + '.js'), 'utf8');
const looks = ["rearColumns","irisBloom","splitCross","rimDuet","goldSteps","sideAisle","houseRelay","silverRise","screenFrame","poolWaltz"];
const noop = () => {};
const parts = ['intro','verse','pre_chorus','chorus','interlude','verse','bridge','chorus','outro']
  .map((label,i) => ({label,start:i*24,end:i*24+24,energy:label==='verse'?.37:.79}));
class Vec {
  constructor(...v) { this.set(...v); }
  set(x=0,y=0,z=0) { Object.assign(this,{x,y,z});return this; }
}
function rig() {
  const plan = [{start:0,end:8}], captures = new Map();
  const context = vm.createContext({
    console, THREE:{Vector3:Vec, Vector4:Vec}, quickTweaks:{},
    opts:{style:'fast',fx:2,atmosphere:'auto',light:'auto',showPalette:'auto'},
    track:{zero:0,beat:.5,world:{scene:'tidal',seed:19},meta:{},phrases:[],audio:{energyRate:20,energy:Array(4400).fill(146)}},
    sourceShots:{parts},resolveEffectiveStyle:s=>s,sectionBoundsFor:()=>parts[0],ShotPlanner:{salt:()=>0},
    lightChoices:[],wallChoices:[],typeChoices:[],plan,audio:{currentTime:0,paused:false},session:{play:null},
    nowSec:()=>0,atShot:()=>0,notice:noop,saveScore:noop,invalidate:noop,paintCues:noop,
    cuesByTime:captures,schedule:()=>{plan[0].cueEdit=captures.get(0);return plan}
  });
  context.window=context;
  const source=read('engine/stages/lighting').replace(' return {dressed,',' return {patchRows,dressed,');
  vm.runInContext(read('schema/live-stage-defaults')+'\n'+read('engine/stages/arena')+'\n'+source+
    '\nthis.ld=LiveLighting;\n'+read('pro-show'),context);
  const points=[.28,6.52].flatMap(y=>[-1,1].flatMap(s=>[1,2,3,4,5,6].map(x=>new Vec(s*x,y,y>2?.3:-1.8))));
  context.ld.patchRows(points.map(pivot=>({pivot})),new Set());
  function cue(t) {return context.ld.score(t,{h:3},{shot:plan[0],light:'venue'});}
  function sample(id,t) {
    const p=context.ProShow;
    p.release();p.set('ld',id,0);
    const c=cue(t);
    return points.map(point=>{
      const aim=c.choreo.aim(new Vec(),point,new Vec(),point.y<2);
      return {aim,level:c.ld.level(1,point)};
    });
  }
  return {context,desk:context.ProShow,ld:context.ld,sample,cue,points,shot:plan[0]};
}

test('automatic arena cues are seekable, bounded by the song budget and appropriate for their venue',()=>{
  const {context,ld,cue}=rig(),all=new Set();
  for (const venue of ['tidal','aurora','shore','pocket']) {
    context.track.world.scene=venue;
    for(let k=0;k<16;k++) {
      context.ShotPlanner.salt=()=>k;
      const plan=ld.timeline();
      assert.ok(plan.moves.length<=24);
      for(const [j,e] of plan.events.entries()) {
        if(j)assert.ok(plan.events[j-1].end<=e.start);
        if(!looks.includes(e.effect))continue;
        assert.ok(ld.supports(venue,'ld',e.effect),venue+' '+e.effect);
        const t=(e.start+e.end)/2;
        const actual=cue(t);
        assert.equal(actual.ld.effect,e.effect);
        assert.ok(actual.ld.formation);
        assert.equal(actual.laser,0);
        if(e.effect==='silverRise')assert.ok(e.start>=parts.at(-2).start);
        if(e.effect==='houseRelay')assert.equal(actual.houseSweep.relay,true);
        all.add(e.effect);
      }
    }
  }
  assert.deepEqual([...all].sort(),[...looks].sort());
  context.opts.style='ballad';
  assert.ok(ld.timeline().moves.length<=3);
  context.quickTweaks.lessFx=true;
  assert.ok(!ld.timeline().moves.some(k=>looks.includes(k)));
  context.track.world.scene='studio';
  assert.equal(ld.timeline(),null);
  for (const id of looks)assert.equal(ld.supports('studio','ld',id),false);
});

test('each look survives live-memory recall and a saved professional timeline entry',()=>{
  const {context,desk,shot,cue}=rig();
  for(const id of looks) {
    assert.ok(desk.catalog.ld.some(([k])=>k===id));
    desk.set('ld',id,0);
    const mem=JSON.parse(JSON.stringify(desk.memory()));
    desk.release();desk.recall(mem);
    assert.equal(cue(1).ld.effect,id);
    desk.store();
    const saved=JSON.parse(JSON.stringify(shot.cueEdit));
    shot.cueEdit=null;
    desk.release();shot.cueEdit=saved;
    assert.equal(cue(1).ld.effect,id);
    assert.equal(shot.cueEdit.show.ld,id);
  }
  context.quickTweaks.lessFx=true;
  assert.equal(cue(2).ld.formation,null);
  context.quickTweaks.lessFx=false;
  context.opts.atmosphere='off';
  assert.equal(cue(2).ld.formation,null);
});

test('physical banks, not the shot or a colour swap, distinguish the ten arrangements',()=>{
  const {sample,points,cue,desk}=rig();
  const signatures=new Set();
  for(const id of looks) {
    const a=sample(id,1.1),b=sample(id,4.7);
    assert.deepEqual(sample(id,1.1),a);
    for(const h of [...a,...b]) {
      assert.ok(Number.isFinite(h.level)&&h.level>=0);
      assert.ok(Object.values(h.aim).every(Number.isFinite));
    }
    signatures.add(JSON.stringify([a,b]));
  }
  assert.equal(signatures.size,10);
  const count=(id,t)=>sample(id,t).filter((h,i)=>h.level>.2&&points[i].y<2).length;
  assert.ok(count('rearColumns',1)<count('rearColumns',6));
  assert.equal(sample('rimDuet',.3).filter(h=>h.level>0).length,2);
  assert.ok(cue(.3).choreo.follow>.6);
  assert.ok(sample('splitCross',2).every((h,i)=>Math.sign(h.aim.x)===Math.sign(points[i].x)));
  assert.ok(sample('screenFrame',3).every(h=>h.level===0||Math.abs(h.aim.x)>4));
  assert.equal(sample('poolWaltz',3).filter(h=>h.level>0).length,2);
  assert.ok(sample('silverRise',1)[0].aim.y<sample('silverRise',6)[0].aim.y);
  assert.ok(sample('goldSteps',1)[0].aim.z>sample('goldSteps',6)[0].aim.z);
  sample('houseRelay',1);
  assert.equal(cue(1).houseSweep.relay,true);
  desk.set('crowd',0,0);
  assert.equal(cue(1).arena.crowd,0);
  desk.set('master',0,0);
  assert.equal(cue(1).houseSweep,undefined);
  assert.equal(cue(1).master,0);
});
