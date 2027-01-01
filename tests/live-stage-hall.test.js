'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

function stage(storage=new Map(),withMesh=false){
  const ctx=vm.createContext({
    console,track:{world:{scene:'tidal',seed:4}},HouseCrowd:{halls:{tidal:{edge:4},glacier:{edge:5}}},
    directorRuleFor:()=>({shotPool:['vistas','figures','halves']}),
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  });
  ctx.window=ctx;
  for(const file of withMesh?['three','hall']:['hall'])
    vm.runInContext(readFileSync(join(__dirname,'../live-stage/engine',file+'.js'),'utf8'),ctx);
  return ctx;
}

test('the saved house switch affects tidal only, imported seating is explicit and reversible',()=>{
  const storage=new Map(),ctx=stage(storage),hall=ctx.LiveHall;
  assert.equal(hall.enabled('tidal'),true);
  assert.equal(hall.enabled('glacier'),false);
  for(const name of ['__proto__','constructor','tidal','glacier','studio',''])
    assert.equal(hall.register(name,{edge:3}),false,name);
  assert.equal(hall.register('custom-5',{edge:8,head:.3,bow:NaN}),true);
  assert.deepEqual({...ctx.HouseCrowd.halls['custom-5']},{edge:8,head:.3,bow:.006});
  hall.setEnabled(false);
  assert.equal(hall.enabled('custom-5'),true);
  assert.equal(stage(storage).LiveHall.enabled('tidal'),false);
  assert.equal(stage(storage).LiveHall.enabled('custom-5'),false);
  hall.register('custom-5',null);
  assert.equal(hall.enabled('custom-5'),false);
  assert.equal(Object.hasOwn(ctx.HouseCrowd.halls,'custom-5'),false);
});

test('the venue is a single static 360 degree batch with existing crowd and stage lighting',()=>{
  const {THREE:T,LiveHall:hall}=stage(undefined,true),root=new T.Group();
  const controls={toA:{value:new T.Vector3()},toB:{value:new T.Vector3()}};
  for(const key of ['wave','beat','lit','level','pump'])controls[key]={value:.8};
  assert.equal(hall.build(root,'glacier',controls,T),null);
  const stageHall=hall.build(root,'tidal',controls,T);
  assert.equal(root.children.length,1);
  const {geometry:g,material,visible}=stageHall.group;
  assert.equal(visible,true);
  assert.ok(g.index.count<120000);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(g.attributes.detail.array.every(Number.isFinite));
  g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  assert.ok(min.x< -21&&max.x>21&&min.z< -10&&max.z>35&&min.y<0&&max.y>18);
  const u=material.uniforms;
  assert.equal(u.beat,controls.beat);
  assert.equal(u.houseB,controls.toB);
  root.userData.houseRig={crowd:1};
  root.userData.lampGains=[1,.8];
  const cue={master:.6,dark:.25,arena:{crowd:.25,hall:'echo',wave:.48},rimLeft:[1,.5,.25]};
  stageHall.update(cue,true,false);
  assert.equal(u.bowl.value,.4);
  assert.equal(u.response.value,2);
  assert.equal(u.houseCycle.value,.48);
  assert.equal(u.master.value,.6*.75);
  assert.equal(u.leftGel.value.y,.5);
  const vertices=g.attributes.position.array;
  stageHall.update(cue,false,false);
  assert.equal(u.bowl.value,0);
  assert.equal(u.level.value,0);
  assert.equal(g.attributes.position.array,vertices);
  const second=hall.build(new T.Group(),'tidal',controls,T);
  const clone=second.group.geometry;
  assert.notEqual(clone,g);
  assert.notEqual(clone.attributes.position,g.attributes.position);
  assert.equal(clone.attributes.position.array,vertices);
  assert.equal(clone.index.array,g.index.array);
  assert.notEqual(second.group.material.uniforms.leftGel,u.leftGel);
  second.dispose();
  hall.setEnabled(false);
  assert.equal(stageHall.group.visible,false);
  stageHall.dispose();
  hall.setEnabled(true);
  assert.equal(stageHall.group.visible,false);
});

test('auto chooses only available venue cues, preserves edited shots, and reuses the professional tracks',()=>{
  const ctx=stage(),hall=ctx.LiveHall;
  const make=(extra={})=>({arc:{},section:'verse',start:5,end:12,role:'vistas',rig:{choice:'vanilla'},...extra});
  const ids=new Set();
  for(let seed=0;seed<16;seed++){
    ctx.track.world.seed=seed;
    const s=make(),locked=make({start:12,end:16,linkedMotion:true});
    hall.direct([s,locked],()=>true);
    ids.add(s.rig.choice);
    assert.equal(s.alternate.choice,'vanilla');
    assert.equal(locked.rig.choice,'vanilla');
    assert.deepEqual(s.rig.keys,hall.rig(s.rig.choice,s,seed&1?-1:1).keys);
  }
  assert.deepEqual(ids,new Set(['hallFlight','hallReveal','hallReverse']));
  for(const flags of [{end:6},{key:'saved'},{cueEdit:{key:'saved'}},{split1x3:true},
    {rig:{edited:true}},{specialMove:'doubleExposure'},{emptyStage:true}]){
    const s=make(flags);
    hall.direct([s],()=>true);
    assert.equal(s.venueShot,undefined);
  }
  hall.setEnabled(false);
  const s=make();
  hall.direct([s],()=>true);
  assert.equal(s.venueShot,undefined);
});

test('the gallery flight reverses exactly and camera bodies stay inside the envelope',()=>{
  const {LiveHall:hall}=stage(),s={start:0,end:6};
  const forward=hall.rig('hallFlight',s),back=hall.rig('hallReveal',s);
  for(const [i,key] of forward.keys.entries()){
    assert.deepEqual(key.v,back.keys.at(-1-i).v);
    assert.equal(key.at+back.keys.at(-1-i).at,1000);
  }
  for(const [id] of hall.moves){
    const rig=hall.rig(id,s);
    for(const {v:[h,y,yaw,elev,d]} of rig.keys){
      const p={h,y,yaw:yaw*Math.PI/180,elev:elev*Math.PI/180,d,house:rig.house};
      assert.equal(hall.confine(p,'tidal'),p);
    }
  }
  for(const house of [true,false])for(const freeAim of [true,false])for(const tilt of [-.6,.2,1]){
    const p={d:80,y:1,h:4,yaw:.52,elev:tilt,house,freeAim,target:[0,1,0]};
    assert.equal(hall.confine(p,'glacier'),p);
    const q=hall.confine(p,'tidal'),[x,y,z]=q.target,run=(house?-1:1)*q.d*Math.cos(q.elev);
    const X=x+run*Math.sin(q.yaw),Y=y+q.d*Math.sin(q.elev),Z=z+run*Math.cos(q.yaw);
    assert.ok(Math.abs(X)<16.51&&Y>.11&&Y<12.61&&Z> -4.07&&Z<35.93);
  }
});
