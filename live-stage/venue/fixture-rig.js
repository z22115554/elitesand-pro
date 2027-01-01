'use strict';
// Common stage coordinates: floor Y=0, singer at the origin, house toward +Z.
// glTF nodes are instances. Shared textures, mesh names and lamp definitions
// must never couple their controls. Markers describe only the optional rigging.
window.StageFixtures=(()=>{
 const T=window.THREE,V=(x,y,z)=>new T.Vector3(x,y,z),up=V(0,1,0);
 const xyz=o=>o.getWorldPosition(V()),deg=Math.PI/180;
 const finite=(n,d,min,max)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):d;
 const tag=o=>o?.userData?.esPart;
 const roles={front:'前方',back:'後方',side:'側台',audience:'觀眾',follow:'追光',floor:'地燈',wash:'染色',strip:'燈條',laser:'光線',gobo:'投影',fixed:'固定'};
 const localName=o=>String(o.name||'').replace(/[\u0000-\u001f<>]/g,'').slice(0,36);
 function child(root,part){
   let found=null;root.traverse(o=>{if(!found&&tag(o)===part)found=o});return found
 }
 function ancestor(node,part){
   for(let o=node;o;o=o.parent)if(tag(o)===part)return o;
   return null
 }
 function inspect(scene){
   scene.updateMatrixWorld(true);
   const lamps=[],screens=[],candidates=[],actors=[],shells=[];
   const singer=child(scene,'singer'),audience=child(scene,'audience'),detail=child(scene,'detail');
   const seed=singer?xyz(singer):V(),front=audience?xyz(audience).sub(seed):V(0,0,1);
   const yaw=-Math.atan2(front.x,front.z);
   const bounds=new T.Box3().setFromObject(scene),size=bounds.getSize(V());
   if(bounds.isEmpty()||!Number.isFinite(size.length())||size.length()<.001)throw Error('舞台缺少可顯示的模型');
   const centre=bounds.getCenter(V()),width=Math.max(size.x,size.z);
   const scale=singer||width>=6&&width<=65?1:20/Math.max(.001,width);
   if(!singer)seed.set(centre.x,bounds.min.y,centre.z);
   const floor=seed.toArray();
   scene.traverse(o=>{
     if(o.isLight){
       const fixture=ancestor(o,'fixture'),pan=ancestor(o,'pan'),tilt=ancestor(o,'tilt');
       const moving=!!(fixture&&pan&&tilt&&ancestor(tilt,'pan')===pan&&ancestor(pan,'fixture')===fixture&&o.isSpotLight);
       lamps.push({fixture,light:o,pan:moving?pan:null,tilt:moving?tilt:null,lens:fixture&&child(fixture,'lens')});
       // A lamp is evaluated by the stage compositor. Never pass an unbounded
       // number of Three lights or their shadow maps to the live renderer.
       o.visible=false
     }
     if(tag(o)==='fixture')shells.push(o);
     if(o.isMesh){
       if(tag(o)==='screen'&&o.geometry.attributes.uv)screens.push(o);
       if(o.geometry.attributes.uv&&!ancestor(o,'fixture'))candidates.push(o);
       if(!ancestor(o,'fixture')&&tag(o)!=='screen'&&!o.isSkinnedMesh)actors.push(o)
     }
   });
   if(!singer){
     const cast=new T.Raycaster(centre,V(0,-1,0));
     const h=cast.intersectObjects(actors,false).find(h=>h.face&&h.face.normal.clone().transformDirection(h.object.matrixWorld).y>.6);
     if(h)floor[1]=h.point.y
   }
   const missing=shells.filter(o=>!lamps.some(l=>l.fixture===o));
   const idCounts=new Map();
   for(const l of lamps){
     const id=l.fixture?.userData?.esId;
     if(typeof id==='string'&&id.length<=64)idCounts.set(id,(idCounts.get(id)||0)+1)
   }
   for(const [i,l] of lamps.entries()){
     const id=l.fixture?.userData?.esId;
     l.id=idCounts.get(id)===1&&id?'id:'+id:'node:'+i;
     l.index=i;
   }
   const offset=new T.Group(),root=new T.Group();offset.add(scene);root.add(offset);
   const defaults={floor,yaw:yaw/deg,scale,hall:false,screen:screens.length?'auto':'off',detail:null,lights:'auto',groups:{}};
   const model={root,offset,scene,defaults,lamps,missing,candidates,screens,actors,detail,singer,scale,bounds,baseCount:lamps.length};
   align(model,defaults);return model
 }
 function align(m,config){
   const {root,offset}=m;
   // A tagged housing can opt into a fixed spotlight at its local -Z port.
   // Never infer mechanical axes or a beam from an arbitrary mesh.
   const fill=config.fill&&m.baseCount+m.missing.length<=256;
   if(!fill)for(const l of m.lamps.splice(m.baseCount))l.light.removeFromParent();
   if(fill&&m.lamps.length===m.baseCount)for(const fixture of m.missing){
     const lens=child(fixture,'lens'),light=new T.SpotLight(0xffffff,90,20,.14);
     light.visible=false;(lens||fixture).add(light);
     const index=m.lamps.length;
     m.lamps.push({index,id:'node:'+index,fixture,lens,light,pan:null,tilt:null})
   }
   const floor=config.floor?.length===3&&config.floor.every(Number.isFinite)?config.floor:m.defaults.floor;
   offset.position.fromArray(floor).negate();
   root.rotation.y=finite(config.yaw,0,-360,360)*deg;
   root.scale.setScalar(finite(config.scale,1,.00001,100000));root.updateMatrixWorld(true);
   m.activeScreens=config.screen==='auto'?m.screens:typeof config.screen==='number'&&m.candidates[config.screen]?[m.candidates[config.screen]]:[];
   if(m.activeScreens.length>1){
     const offset=s=>Math.abs(new T.Box3().setFromObject(s).getCenter(V()).x);
     m.activeScreens=m.activeScreens.slice().sort((a,b)=>offset(a)-offset(b))
   }
   m.config=config;
 }
 function role(l){
   const hint=l.fixture?.userData?.esRole;
   if(Object.hasOwn(roles,hint))return hint;
   if(l.light.isDirectionalLight||l.light.isPointLight)return 'fixed';
   const p=l.pivot;
   return p.y<1.7?'floor':l.dir.z>.72?'audience':Math.abs(p.x)>5?'side':p.z>0?'front':'back'
 }
 function prepare(m){
   const V3=new T.Vector3(),q=new T.Quaternion();
   for(const l of m.lamps){
     const d=l.fixture?.userData||{},light=l.light;
     l.dir=V(0,0,-1).transformDirection(light.matrixWorld);
     l.origin=xyz(light);l.pivot=l.pan?xyz(l.pan):l.origin.clone();
     l.axis=l.dir.clone();l.baseAim=l.pivot.clone().addScaledVector(l.axis,10);
     l.role=role(l);l.floor=l.role==='floor'||l.pivot.y<1.5;
     l.name=localName(l.fixture||light)||roles[l.role]+' '+(l.index+1);
     l.power=0;l.base=light.color.toArray();l.color=l.base.slice();
     l.radius=light.isSpotLight?finite(Math.tan(light.angle),.11,.018,.55):.5;
     l.strength=finite(Math.sqrt(Math.max(0,light.intensity)/100),1,.15,1.5);
     if(light.intensity===0)l.strength=0;
     if(l.pan){
       const pq=l.pan.getWorldQuaternion(q);
       l.panHome=l.pan.quaternion.clone();l.tiltHome=l.tilt.quaternion.clone();
       l.inverse=pq.clone().invert();
       const d0=V3.copy(l.dir).applyQuaternion(l.inverse);
       l.t0=Math.asin(T.MathUtils.clamp(d0.y,-1,1));
       l.p0=Math.atan2(-d0.x,-d0.z);
       l.range=[finite(d.esPan,140,0,360)*deg,finite(d.esTilt,80,0,180)*deg]
     }
   }
   // Keep exact duplicates independent. Re-export ordering is not a wiring plan.
   const order=m.lamps.slice().sort((a,b)=>a.pivot.x-b.pivot.x||a.pivot.z-b.pivot.z||b.pivot.y-a.pivot.y);
   const rank=new Map();
   for(const l of order){l.lane=rank.get(l.role)||0;rank.set(l.role,l.lane+1)}
   return m
 }
 // Upload maps while the old stage is still on air. Yield between uploads
 // and stop promptly if another venue supersedes this request.
 async function upload(m,device,signal){
   const seen=new Set();
   m.scene.traverse(o=>{
     if(o.isMesh)for(const mat of [].concat(o.material)){
       for(const value of Object.values(mat))if(value?.isTexture)seen.add(value)
     }
   });
   let start=performance.now();
   for(const tex of seen){
     if(performance.now()-start>3){
       await new Promise(r=>setTimeout(r,12));start=performance.now()
     }
     signal.throwIfAborted();device.initTexture(tex)
   }
 }
 const pitch=new T.Quaternion(),axisX=V(1,0,0),local=V();
 function turn(l,goal){
   if(!l.pan)return;
   local.copy(goal).sub(l.pivot).normalize().applyQuaternion(l.inverse);
   const az=Math.atan2(-local.x,-local.z)-l.p0;
   const el=Math.asin(T.MathUtils.clamp(local.y,-1,1))-l.t0;
   const clamp=(n,x)=>Math.max(-x,Math.min(n,x));
   const yaw=clamp(Math.atan2(Math.sin(az),Math.cos(az)),l.range[0]);
   l.pan.quaternion.copy(l.panHome).multiply(pitch.setFromAxisAngle(up,yaw));
   l.tilt.quaternion.copy(l.tiltHome).multiply(pitch.setFromAxisAngle(axisX,clamp(el,l.range[1])));
   l.light.updateWorldMatrix(true,false);l.origin.setFromMatrixPosition(l.light.matrixWorld);
   l.dir.set(0,0,-1).transformDirection(l.light.matrixWorld)
 }
 function restore(m){
   for(const l of m.lamps)if(l.pan){l.pan.quaternion.copy(l.panHome);l.tilt.quaternion.copy(l.tiltHome)}
   m.root.updateMatrixWorld(true)
 }
 // Both Tidal and a GLB sample the same cue, in world coordinates. Power
 // stays separate from aperture colour and the operator's trim.
 function sample(l,c,goal){
   const score=c.choreo;
   score.aim(goal,l.pivot,l.baseAim,l.floor);
   const level=c.group(l.lane,l.floor);
   return c.ld?c.ld.level(level,l.pivot):level
 }
 function detailPoint(m){
   if(Array.isArray(m.config.detail))return V().fromArray(m.config.detail).applyMatrix4(m.offset.matrixWorld);
   if(m.detail)return xyz(m.detail);
   const screen=m.activeScreens[0];
   if(screen)return new T.Box3().setFromObject(screen).getCenter(V());
   return V(0,1.4,-1)
 }
 function profile(m){
   const p=detailPoint(m),selected=m.activeScreens[0];
   const a=selected?new T.Box3().setFromObject(selected).getCenter(V()):V(0,3,-4);
   const high=!!(m.config.detail||m.detail||selected);
   const views=[{name:'舞台全景',v:[5.2,2,0,3,8,0,0],target:[0,1.8,0],focus:8}];
   if(high)views.unshift({name:'布景特寫',v:[2.65,2,-6,3,4.9,0,0],target:p.toArray(),focus:4.9});
   return {wallDefault:!!selected,wallPos:{y:a.y,z:a.z},emptyViews:views}
 }
 // Save stable numeric channel slots. A replacement may reorder nodes, and
 // anonymous lamps may be entirely different fixtures. Never recycle old slots.
 function slots(labels,previous,replace){
   const old=new Map((previous?.labels||[]).map((k,i)=>[k,previous.slots[i]]));
   let next=previous?.next||0;
   const slots=labels.map(k=>old.has(k)&&!(replace&&k.startsWith('node:'))?old.get(k):next++);
   return {labels,slots,next}
 }
 return {inspect,align,prepare,roles,sample,turn,restore,profile,detailPoint,slots,upload}
})();
