'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../live-stage/broadcast-safety.js');
function rig(memory=new Map(),scaleChanged){
 let ms=100,time=.1,playing=true,fit='ready';
 const states=[];
 const safety=create({
   now:()=>ms,notify:s=>states.push(s),write:(k,v)=>memory.set(k,v),read:k=>memory.get(k),
   clock:()=>({time,playing,beat:.5,zero:0}),controls:()=>fit,scaleChanged
 });
 safety.begin();
 function pass(n){ms+=n;if(playing)time+=n/1000;safety.tick()}
 function pose(extra={},n=1,period=100){
   for(let i=0;i<n;i++){
     pass(period);
     safety.frame({found:true,h:.81,top:.09,foot:.9,x:.48,face:.5,size:'720x1280',...extra})
   }
 }
 return {safety,states,pass,pose,state:safety.getState,at:()=>ms,seek:v=>time=v,
   fit:p=>fit=p,pause:()=>playing=false,full:()=>pose({},15)}
}
// Pair real host decisions with the programme guard. Clock, tracking and
// silhouettes are simulated. The single wheel step uses recorded VTS values.
function managedVts(){
 const {RoleStability}=require('../live-stage/integrations/host/role-stability.cjs');
 const r=rig(new Map(),()=>role.state().scaleChanged);
 const role=new RoleStability({auto:false,now:r.at,prefs:{enabled:true,naturalChat:true,readToken:()=>'ok'}});
 let size=-81.4746322631836,found=false,z=0;
 const writes=[];
 role.authorized=true;
 role.socket={close(){},async ask(type,data){
   if(type==='CurrentModelRequest')return {modelID:'A',modelPosition:{size}};
   if(type==='FaceFoundRequest')return {found};
   if(type==='ParameterValueRequest')return {value:z};
   assert.equal(type,'InjectParameterDataRequest');
   writes.push(data);z=data.parameterValues[0].value;return {}
 }};
 role.watchBase(true);
 async function sample({base=size,mode='show',face=false,distance=z,h=.81,period=220}={}){
   size=base;found=face;z=distance;
   r.pass(period);
   role.view={mode,at:r.at(),safe:true};
   await role.tick();
   r.pose({h,top:(1-h)/2,foot:(1+h)/2},1,0)
 }
 return {...r,role,writes,sample}
}
test('Foreground wheel easing and normal tracking do not cut away, even after the zoom settles',async t=>{
 const r=managedVts();t.after(()=>r.role.stop());
 r.full();await r.sample();
 const start=r.states.length;
 await r.sample({base:-82.696044921875,h:.76,period:340});
 for(let i=0;i<16;i++)await r.sample({base:-82.72306823730469,h:.75});
 assert.equal(r.role.state().phase,'face','tracking disabled');
 assert.equal(r.writes.length,0);
 for(let i=0;i<20;i++)await r.sample({mode:'chat',h:i%2?.68:.91});
 assert.equal(r.writes.length,0,'natural chat stays read-only');
 for(let i=0;i<9;i++)await r.sample({face:true,h:.72+i*.02});
 assert.equal(r.role.state().active,true);
 for(let i=0;i<12;i++)await r.sample({face:false,h:.64});
 assert.equal(r.role.state().phase,'face');
 assert.equal(r.states.length,start,'no temporary rescue, lock or recut');
 assert.equal(r.safety.canPublish(),true)
});
test('Visible collapse with unchanged base is covered on the first frame and cannot self-reconnect',async t=>{
 const r=managedVts();t.after(()=>r.role.stop());
 r.full();
 for(let i=0;i<5;i++)await r.sample({face:true});
 await r.sample({face:false,h:.16});
 assert.equal(r.role.state().scaleChanged,false);
 assert.equal(r.safety.canPublish(),false);assert.equal(r.state().reason,'size');
 for(let i=0;i<6;i++)await r.sample({h:.16});
 assert.equal(r.state().locked,true);
 r.full();assert.equal(r.safety.canPublish(),false)
});
test('Only sustained cumulative drift cuts an intact silhouette, independent of chat or show',async t=>{
 for(const mode of ['chat','show']){
   const r=managedVts();t.after(()=>r.role.stop());
   r.full();
   const step=ratio=>r.sample({base:-100+20*ratio,h:.81*ratio,mode,period:420});
   await step(1);
   const start=r.states.length;
   for(const ratio of [.94,.88,.82,.77,.76,.75,.89,.78,.77,.76])await step(ratio);
   assert.equal(r.states.length,start,'a short zoom resets once back inside the band');
   await step(.75);
   assert.equal(r.state().reason,'zoom');assert.equal(r.state().locked,true);
   await step(1);r.full();assert.equal(r.safety.canPublish(),false);
   r.safety.begin(false,true);r.full();assert.equal(r.safety.canPublish(),true)
 }
});
test('Confirmed managed base zoom blocks even a valid silhouette until verified and explicitly reconnected',()=>{
 let drift=false;
 const r=rig(new Map(),()=>drift);
 r.full();assert.equal(r.state().phase,'live');
 drift=true;r.pose({h:.77});
 assert.equal(r.state().reason,'zoom');assert.equal(r.state().locked,true);
 r.safety.begin(false,true);r.full();assert.equal(r.safety.canPublish(),false);
 drift=false;r.full();assert.equal(r.safety.canPublish(),false);
 r.safety.begin(false,true);r.full();assert.equal(r.state().phase,'live');
 drift=true;r.safety.begin(true,true);r.full();assert.equal(r.state().phase,'live','other Spout sources never inherit a VTS latch')
});
test('Only independent fresh frames count, not desk ticks or VTS window notifications',()=>{
 const r=rig();
 r.pose();r.pass(700);assert.equal(r.safety.covering(),true);
 r.full();assert.equal(r.safety.canPublish(),true);
 r.pose({face:.62,x:.51,h:.78},12);
 assert.equal(r.state().phase,'live');
 r.pass(250);assert.equal(r.state().phase,'live');
 r.pass(220);assert.equal(r.state().phase,'live');
 r.pass(100);assert.equal(r.state().phase,'brief');
 r.full();assert.equal(r.state().phase,'live');
 assert.ok(r.states.some(s=>s.phase==='returning'));
 r.pass(1501);assert.equal(r.state().locked,true)
});
test('VTS restarting, transport reconnect, song reload and mode changes cannot bypass the incident lock',()=>{
 const memory=new Map(),a=rig(memory);
 a.full();a.safety.lost();a.full();assert.ok(a.state().locked);
 a.safety.begin();a.full();assert.ok(a.safety.covering());
 const b=rig(memory);b.full();assert.ok(b.state().locked);
 b.safety.configure({manual:true,shot:'led'});
 assert.equal(b.safety.take(),false);
 b.safety.begin(false,true);
 b.pose({foot:1,top:.35,h:.65},42);
 assert.equal(b.state().reason,'clipped');assert.ok(b.state().locked);
 b.full();assert.equal(b.safety.take(),false);
 b.safety.begin(false,true);b.full();assert.equal(b.state().phase,'ready');
 assert.ok(b.safety.covering());
 const c=rig(memory);c.full();assert.ok(c.state().locked);assert.equal(c.state().shot,'led');
 c.safety.begin(false,true);c.full();assert.equal(c.safety.take(),true);
 c.pose({empty:true});assert.ok(c.safety.covering());
 c.full();assert.equal(c.state().phase,'ready');
 c.pause();assert.equal(c.safety.take(),true);c.pose();assert.equal(c.state().phase,'live');
 const d=rig(memory);d.full();assert.equal(d.state().phase,'live')
});
for(const [why,b] of [
 ['opaque',{opaque:true}],['empty',{empty:true}],['size',{h:.48}],['clipped',{foot:1}],
 ['clipped',{top:0}],['unstable',{uncertain:true}],['position',{face:.98,x:.98}],['unstable',{face:NaN}]
])test('Unsafe silhouette never reaches programme: '+JSON.stringify(b),()=>{
 const r=rig();r.full();r.pose(b);
 assert.equal(r.safety.canPublish(),false);
 r.pose(b,19);assert.equal(r.state().locked,true);assert.equal(r.state().reason,why);
 r.full();assert.equal(r.safety.canPublish(),false);
 r.safety.begin(false,true);r.full();assert.equal(r.safety.canPublish(),true)
});
test('A new resolution is revalidated, an unpaired API failure is not a lost video frame',()=>{
 const r=rig();r.full();r.fit('off');r.pose();assert.equal(r.state().phase,'live');
 r.pose({size:'1920x1080'});assert.ok(r.safety.covering());
 r.pose({size:'1920x1080'},16);assert.equal(r.state().phase,'live');
 r.safety.lost();r.safety.begin(false,true);r.fit('retry');r.pose({},42);
 assert.ok(r.state().locked);assert.equal(r.state().reason,'unavailable');
 r.fit('ready');r.full();assert.ok(r.state().locked)
});
test('A blocked desk can consume the queued full frame without an extra camera cut',()=>{
 const r=rig();r.full();r.pass(410);r.pose({},1,25);assert.equal(r.state().phase,'live');
 r.pass(430);r.pose({foot:1},1,25);assert.ok(r.safety.covering());
 r.pass(1500);assert.equal(r.state().locked,true)
});
test('A scene hold survives queued poses but cannot suppress an outage forever',()=>{
 const r=rig();r.full();r.safety.hold(r.at()+9500);
 r.pose();r.pass(5300);assert.equal(r.state().phase,'live');
 r.safety.resume();r.pose();assert.equal(r.state().phase,'live');
 r.safety.hold(r.at()+9500);r.pass(9700);assert.ok(r.state().locked)
});
test('No sender, a stalled manual take and a perpetually unstable image each need attention',()=>{
 const r=rig();r.pass(5600);assert.equal(r.state().reason,'lost');assert.ok(r.state().locked);
 r.safety.configure({manual:true});r.safety.begin(false,true);r.full();
 r.pass(200);r.pass(200);assert.equal(r.safety.take(),false);
 for(let i=0;i<110;i++)r.pose({x:i%2?.4:.6});
 assert.ok(r.state().locked);assert.equal(r.state().reason,'unstable');
 r.safety.stop();r.full();assert.equal(r.state().phase,'off')
});

test('An intentional OBS round trip tolerates a cropped home pose but checks fresh frames before publishing',()=>{
 for(const manual of [false,true]){
  const r=rig();
  r.full();r.safety.configure({manual});r.safety.parkFraming();
  r.pose({foot:1,size:'1920x1080'},120);
  assert.equal(r.state().locked,false);
  assert.equal(r.safety.canPublish(),false);
  r.full();
  assert.equal(r.safety.canPublish(),false,'off-air samples cannot bring the model back');
  r.safety.finishFraming(true);r.pose({},3);
  assert.equal(r.safety.canPublish(),false);
  r.full();
  if(manual){assert.equal(r.state().phase,'ready');assert.ok(r.safety.take());r.full()}
  assert.equal(r.state().phase,'live');
 }
});

test('A planned scene change cannot dismiss existing incidents, replace lost signals, or admit an unsafe return',()=>{
 for(const fault of ['existing','missing','blank','opaque','failed','restart','cropped','tiny']){
  const r=rig();
  r.full();
  if(fault==='existing')r.safety.lost();
  r.safety.parkFraming();
  r.pose({foot:1},24);
  if(fault==='missing')r.pass(1600);
  if(fault==='blank')r.pose({empty:true},20);
  if(fault==='opaque')r.pose({opaque:true});
  if(fault==='restart')r.safety.begin();
  r.safety.finishFraming(fault!=='failed');
  if(fault==='cropped')r.pose({foot:1},20);
  if(fault==='tiny')r.pose({h:.25},20);
  r.full();
  assert.equal(r.state().locked,true,fault);
  assert.equal(r.safety.canPublish(),false,fault);
 }
});
