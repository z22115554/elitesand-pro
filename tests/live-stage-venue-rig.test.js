'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx=vm.createContext({console,atob,quickTweaks:{}});
ctx.window=ctx;
for(const file of ['engine/three','engine/stages/room-map','engine/stages/surfaces','engine/stages/lighting','venue/fixture-rig','venue/fixture-light','venue/fitting']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../live-stage',file+'.js'),'utf8'),ctx)
}
const {THREE:T,StageFixtures:F,StageFixtureLight:L,StageFitting:A}=ctx;
function create(spec){
  const scene=new T.Group(),marker=new T.Group();marker.userData.esPart='singer';scene.add(marker);
  const floor=new T.Mesh(new T.BoxGeometry(20,.1,10));floor.position.y=-.05;scene.add(floor);
  for(const [x,id,type='moving'] of spec){
    const holder=new T.Group(),pan=new T.Group(),tilt=new T.Group(),spot=new T.SpotLight(0xffffff,120);
    holder.name='identical';holder.position.set(x,5,-4);scene.add(holder);
    holder.userData={esPart:'fixture',esId:id,esRole:'back',esPan:30,esTilt:40};
    holder.add(pan);pan.add(tilt);
    if(type==='moving'){pan.userData.esPart='pan';tilt.userData.esPart='tilt'}
    if(type!=='shell')tilt.add(spot)
  }
  return F.inspect(scene)
}
test('Re-export preserves identified dimmers by ID, never by file order or name',()=>{
  const first=create([[-2,'B'],[2,'A'],[3,'dup'],[4,'dup']]);
  const rig=L.create(first),links=F.slots(rig.control.lampKeys);
  const second=create([[9,'A'],[-7,'B'],[3,'C'],[0,undefined]]);
  const rig2=L.create(second);
  assert.deepEqual([...F.slots(rig2.control.lampKeys,links,true).slots],[0,2,1,5,6]);
  assert.deepEqual([...F.slots(rig.control.lampKeys,links,false).slots],[0,1,2,3,4]);
  assert.deepEqual(Array.from(second.lamps,l=>l.lane),[3,0,2,1]);
  rig.release();rig2.release()
});
test('A single-lamp test cannot select the bank. Tagged empty housings opt into stationary illumination',()=>{
  const m=create([[-5,'L'],[5,'R','fixed'],[2,'S','shell']]);
  assert.equal(m.missing.length,1);assert.equal(m.lamps.length,2);
  F.align(m,{...m.defaults,fill:true});assert.equal(m.lamps.length,3);
  const rig=L.create(m),fixed=m.lamps[1].light.quaternion.clone();
  assert.equal(m.lamps[2].pan,null);
  for(const l of m.lamps){
    rig.draw(2,null,1,l.channel,true);
    assert.equal(m.lamps.filter(v=>v.power>0).length,1);
    assert.ok(l.power>0)
  }
  assert.equal(fixed.angleTo(m.lamps[1].light.quaternion),0);
  assert.ok(m.lamps[0].pan.quaternion.angleTo(m.lamps[0].panHome)<=Math.PI/6+.00001);
  rig.draw(1,null,0,-1,true);
  assert.ok(m.lamps.every(l=>!l.power));
  rig.release();F.align(m,m.defaults);assert.equal(m.lamps.length,2)
});
test('No marked lights needed. A blocked singer position cannot be committed',()=>{
  const m=create([]);assert.ok(A.check(m).reach>3);
  const wall=new T.Mesh(new T.BoxGeometry(4,4,.2));wall.position.z=1;wall.updateMatrixWorld();
  m.actors.push(wall);assert.throws(()=>A.check(m),/遮擋/);
  const rig=L.create(m);rig.draw(2,null,1,-1,true);rig.release()
});

test('a staged copy preserves PBR channels, screens and artist lighting across rig rebuilds',()=>{
  const m=create([[-2,'left'],[3,'right']]),map=new T.Texture();
  const lacquer=new T.MeshStandardMaterial({roughness:.33,metalness:.72,emissive:0x021024,
    map,normalMap:map,roughnessMap:map,metalnessMap:map,aoMap:map});
  const originals=[lacquer,new T.MeshBasicMaterial(),new T.MeshStandardMaterial({transparent:true}),
    new T.MeshStandardMaterial({emissive:0xff5b02}),new T.MeshStandardMaterial({envMap:map}),
    new T.MeshPhysicalMaterial({transmission:.73}),new T.MeshStandardMaterial({emissiveMap:map})];
  const panel=new T.Mesh(new T.BoxGeometry(),originals),screen=new T.Mesh(new T.PlaneGeometry(),lacquer);
  const step=new T.Mesh(new T.BoxGeometry(),lacquer);
  m.scene.add(panel,screen,step);m.activeScreens=[screen];
  const rig=L.create(m),copy=step.material;
  assert.notEqual(copy,lacquer);
  assert.equal(copy,panel.material[0]);
  assert.equal(screen.material,lacquer);
  for(let i=1;i<originals.length;i++)assert.equal(panel.material[i],originals[i]);
  for(const key of ['roughness','metalness','map','normalMap','roughnessMap','metalnessMap','aoMap'])
    assert.equal(copy[key],lacquer[key],key);
  assert.equal(copy.envMap.mapping,T.CubeUVReflectionMapping);
  assert.equal(copy.envMap.image.width,336);
  assert.ok(copy.envMap.image.data.some((n,i)=>i%4!==3&&n>0));
  const shader={uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader};
  copy.onBeforeCompile(shader);
  const u=shader.uniforms;
  assert.match(shader.fragmentShader,/esFootprint\(esP\)/);
  assert.match(shader.fragmentShader,/#include <aomap_fragment>/);
  let freed=0,assetDisposed=0;
  for(const x of [u.esContact.value,copy])x.addEventListener('dispose',()=>freed++);
  for(const x of [map,lacquer,u.esRoom.value])x.addEventListener('dispose',()=>assetDisposed++);
  rig.draw(1,null,1,-1,true,0);
  assert.equal(u.esSheen.value,0);
  assert.ok(u.esColour.value.every(c=>c.lengthSq()>0));
  rig.draw(1,null,1,rig.control.lampKeys.indexOf('id:left'),true,1.66);
  assert.ok(u.esColour.value[0].lengthSq()>0);
  assert.equal(u.esColour.value[1].lengthSq(),0);
  assert.equal(u.esSheen.value,1.66);
  rig.draw(1,null,0,-1,true);
  assert.equal(u.esMaster.value,0);
  assert.ok(u.esColour.value.every(c=>c.lengthSq()===0));
  rig.release();
  assert.equal(freed,2);
  assert.equal(assetDisposed,0);
  assert.equal(lacquer.envMap,null);
  assert.equal(panel.material,originals);
  assert.equal(step.material,lacquer);
  const second=L.create(m),again={uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader};
  step.material.onBeforeCompile(again);
  assert.equal(step.material.envMap,copy.envMap);
  assert.notEqual(again.uniforms.esContact.value,u.esContact.value);
  second.release()
});
test('baked contacts follow aligned equipment, ignore suspended boxes and remain still between cues',()=>{
  const group=new T.Group(),field=ctx.StageSurfaces.create();
  const solid=new T.MeshStandardMaterial();
  const boxes=new T.InstancedMesh(new T.BoxGeometry(1,1,1),solid,2);
  boxes.setMatrixAt(0,new T.Matrix4().makeTranslation(1,.5,0));
  boxes.setMatrixAt(1,new T.Matrix4().makeTranslation(-1,4,0));
  group.add(boxes);group.position.x=1;
  const strip=new T.Mesh(new T.BoxGeometry(2,.05,.04),new T.MeshStandardMaterial({emissive:0x00ffff}));
  strip.position.set(-3,.1,-2);group.add(strip);
  field.bake(group);
  const image=field.uniforms.esContact.value.image;
  const at=(x,z,c=3)=>image.data[4*(Math.floor(z*9+image.height*.69)*image.width+Math.floor(x*9+image.width*.5))+c];
  assert.ok(at(2,0)>130);
  assert.equal(at(0,0),0);
  assert.ok(at(-2,-2,1)>80);
  assert.equal(at(-2,-2,0),0);
  const before=image.data.slice();
  field.reset();field.add(new T.Vector3(2,4,0),1,.6,.3,1);field.finish();
  assert.deepEqual(image.data,before);field.dispose()
});
function aimedRig(scale){
  const m=create([[-1,'narrow'],[1,'wide','fixed']]);
  const [head,fixed]=m.lamps;
  for(const l of m.lamps){
    l.fixture.position.z=3;
    l.light.angle=l===head ? .09 : .21;
    l.light.rotation.x=-Math.PI/4
  }
  const lens=head.lens=new T.Mesh(new T.CircleGeometry(.08),new T.MeshBasicMaterial());
  head.tilt.add(lens);
  F.align(m,{...m.defaults,scale,yaw:12});
  const original=lens.material,rig=L.create(m);
  const room=new T.Group();room.add(rig.root);
  return {head,fixed,rig,lens,original}
}
test('The volume follows the lamp axis and widens with the aperture and throw',()=>{
  const sizes=[];
  for(const scale of [.75,1.25]){
    const {head,fixed,rig}=aimedRig(scale);
    rig.draw(0,null);
    // Find the beam by its world-space direction, independent of draw order.
    const matrix=new T.Matrix4();
    const batch=rig.root.children.find(obj=>{
      if(!obj.isInstancedMesh)return false;
      obj.getMatrixAt(head.index,matrix);
      return new T.Vector3(0,1,0).transformDirection(matrix).dot(head.dir)>.999
    });
    assert.ok(batch,'No instanced beam aligned to the head');
    const size=l=>{
      batch.getMatrixAt(l.index,matrix);
      assert.ok(new T.Vector3(0,1,0).transformDirection(matrix).dot(l.dir)>.999);
      return new T.Vector3().setFromMatrixScale(matrix)
    };
    const a=size(head),b=size(fixed);
    assert.ok(a.x>0&&a.y>0&&a.x<b.x);
    sizes.push(a);rig.release()
  }
  assert.ok(sizes[1].y>sizes[0].y&&sizes[1].x>sizes[0].x)
});
test('A cue survives seeking, solo and blackout. Release restores the source rig',()=>{
  const {head,fixed,rig,lens,original}=aimedRig(1);
  const cue=t=>({phase:t,energy:.8,group:()=>.7,color:rgb=>{rgb[0]=.6},
    choreo:{aim:(v,p)=>v.set(p.x+Math.sin(t),0,-2+Math.cos(t))}});
  const batches=rig.root.children.filter(o=>o.isInstancedMesh);
  const frame=t=>{
    rig.draw(t,cue(t));
    return {head:head.dir.toArray(),fixed:fixed.dir.toArray(),power:[head.power,fixed.power],
      volumes:batches.map(o=>[...o.instanceMatrix.array,...(o.instanceColor?.array||[])])}
  };
  const initial=frame(.4),other=frame(4);
  assert.notDeepEqual(other.head,initial.head);
  assert.deepEqual(other.fixed,initial.fixed);
  assert.ok(initial.power.every(n=>n>0));
  rig.draw(4,cue(4),1,fixed.channel);
  assert.ok(head.power===0&&fixed.power>0);
  rig.draw(4,cue(4),0,fixed.channel);
  for(const l of [head,fixed]){
    assert.equal(l.power,0);if(l.fill)assert.equal(l.fill.intensity,0)
  }
  assert.deepEqual(frame(.4),initial);
  const freed=new Set();
  for(const o of batches)o.addEventListener('dispose',()=>freed.add(o));
  rig.release();
  assert.equal(freed.size,batches.length);
  assert.equal(rig.root.parent,null);assert.equal(lens.material,original);
  assert.ok(head.pan.quaternion.equals(head.panHome)&&head.tilt.quaternion.equals(head.tiltHome))
});
test('the rig can preheat all optical layers before the first cue, with a private rehearsal clock',()=>{
  const {rig}=aimedRig(1);
  const parts=rig.root.children.filter(o=>o.isInstancedMesh);
  assert.equal(parts.length,3);
  for(const layer of parts){
    assert.equal(layer.instanceColor.count,2);
    assert.ok(layer.instanceColor.array.every(v=>v===0));
    assert.equal(layer.material.depthWrite,false)
  }
  const cone=parts.find(o=>o.material.uniforms.hazeWall),haze=vm.runInContext('HazeWall',ctx);
  const u=cone.material.uniforms;
  haze.set({y:2,z:-2,s:1},true,true);
  rig.draw(18,null);
  assert.equal(u.hazeWall.value.w,2);assert.equal(u.hazeClock.value,18);
  rig.draw(8,null,1,-1,true);
  assert.equal(u.hazeClock.value,8);assert.equal(u.hazeWall.value.w,0);
  assert.equal(haze.uniform.value.w,2);assert.notEqual(haze.clock.value,8);
  rig.draw(7,{master:0});
  for(const o of parts)assert.ok(o.instanceColor.array.every(v=>v===0));
  haze.set(null,false);
  rig.release()
});
