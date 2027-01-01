'use strict';
// Only the director consumes these anchors. Never change the actor, texture or chat camera.
(()=>{
 if(document.body.dataset.obs==='1')return;
 const prefix='livepv.switcher.landmarks.1.', names=['leftEye','rightEye','mouth','head','shoulders','waist'];
 const read=key=>{try{return JSON.parse(localStorage.getItem(prefix+key))}catch{return null}};
 const write=(key,data)=>{try{localStorage.setItem(prefix+key,JSON.stringify(data));return true}catch{return false}};
 const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<4&&Math.abs(p.y)<4;
 const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
 const input=()=>window.PerformerSource?.getState?.();
 const external=()=>window.PerformerSource?.prefersExternalSpout;
 function space(s=input()){
   if(external())return null;
   if(s?.mode!=='spout'||!s.ready||!s.smooth?.valid||!(s.srcW>0&&s.srcH>0))return null;
   const {footU,footV,faceU,topV}=s.smooth;
   const h=2.01/Math.max(.16,footV-topV), w=h*s.srcW/s.srcH;
   // performer.js quantizes the silhouette to 96 rows. One row of hair
   // crossing the threshold can otherwise move an eye insert by 15% of
   // the picture. Ignore that first row, then ease into actual head motion.
   const raw=s.bounds?.topV,delta=raw-topV;
   const nod=Number.isFinite(delta)&&!s.calibration?.locked&&!s.calibration?.uncertain?
     Math.sign(delta)*Math.max(0,Math.abs(delta)-1.05/96):0;
   const crown=topV+Math.max(-.10,Math.min(.10,nod*h))/h;
   const source=s.sourceWidth||s.srcW;
   const left=source===s.srcW?0:s.sourceLeft;
   return {w,h,footU,footV,faceU:Number.isFinite(faceU)?faceU:footU,topV:crown,
     srcW:s.srcW,srcH:s.srcH,source,left,sender:s.sender||'Spout',
     key:[s.sender,s.srcW,s.srcH,source,left].join('/'),
     mapped:Number.isInteger(left)&&left>=0&&left+s.srcW<=source}
 }
 // Profile offsets are in metres relative to the measured face and crown.
 // This keeps a manual calibration usable across different Spout resolutions.
 const fromUV=(p,s)=>({x:(p.u-s.faceU)*s.w,y:(p.v-s.topV)*s.h});
 const toUV=(p,s)=>({u:s.faceU+p.x/s.w,v:s.topV+p.y/s.h});
 function estimate(shot){
   const result=window.estimateStageEyes?.(shot.canvas,shot.space);
   if(!result)return null;
   const leftEye=fromUV(result.leftEye,shot.space),rightEye=fromUV(result.rightEye,shot.space);
   const dx=rightEye.x-leftEye.x;
   if(!valid(leftEye)||!valid(rightEye)||dx<.012||dx>.85||Math.abs(leftEye.y-rightEye.y)>dx)return null;
   return {points:{leftEye,rightEye},confidence:result.confidence}
 }
 function mapApi(p,s,mirror){
   if(!s?.mapped||!unit(p.u)||!unit(p.v)||p.visible===false)return null;
   const u=((mirror?1-p.u:p.u)*s.source-s.left)/s.srcW;
   return unit(u)?{u,v:p.v}:null
 }
 const matches=(frame,s)=>!frame.width||!frame.height||
   Math.abs(frame.width/frame.height-s.source/s.srcH)<.015;
 let api={port:read('port')||8001,status:'未連線',modelId:'',modelName:''};
 let key='',profile,model='',modelName='',lastFrame=null,lastSeen=null,filtered=null;
 let automatic=null,probe='',sampled=false;
 let receiver=null;
 const listeners=new Set();
 const notify=()=>listeners.forEach(fn=>fn());
 function load(id){
   const data=read(id);
   const points={},pins={};
   for(const name of names){
     if(!valid(data?.points?.[name]))continue;
     points[name]=data.points[name];
     if(model&&data.pins?.[name]?.modelID?.toLowerCase?.()===model)pins[name]=data.pins[name]
   }
   return {mode:data?.mode==='manual'?'manual':'auto',mirror:!!data?.mirror,points,pins}
 }
 function resetFilter(){lastFrame=lastSeen=filtered=null}
 function bind(){
   const ok=api.authorized&&api.supported&&api.modelId&&profile?.mode==='auto'&&profile.pins.leftEye&&profile.pins.rightEye;
   client.track(ok?profile.pins:{})
 }
 function select(s){
   const id=model?'model.'+model:'offline.'+(s?.sender||'Spout');
   if(key===id)return;
   key=id;profile=load(id);automatic=null;probe='';resetFilter();bind()
 }
 const client=window.createVtsPointClient({
   onState(next){
     const was=api;api=next;
     // A dropped socket can still use the current model's manual offsets.
     // An explicit unload or switch must never inherit the previous eye pair.
     if(next.modelId||next.authorized&&was.modelId){
       model=next.modelId.toLowerCase();modelName=next.modelName;select(input());
     }
     if(!api.authorized)lastFrame=null;
     if(was.supported!==api.supported||was.modelId!==api.modelId)bind();
     notify()
   },
   onFrame(frame){
     if(frame.modelId.toLowerCase()!==model||!api.authorized||!api.supported||profile?.mode!=='auto')return;
     lastFrame={...frame,time:performance.now()}
   },
   onClick(click){receiver?.(click)}
 });
 function get(){
   const s=space();select(s);
   return {api:{...api},key,modelName,profile:JSON.parse(JSON.stringify(profile)),
     automatic:automatic&&JSON.parse(JSON.stringify(automatic)),space:s}
 }
 function save(draft,expected){
   select(space());
   if(key!==expected)throw Error('模型已切換，請重新定位');
   const {points,pins}=draft;
   if(!valid(points.leftEye)||!valid(points.rightEye))throw Error('請先標出雙眼');
   const dx=points.rightEye.x-points.leftEye.x,dy=points.rightEye.y-points.leftEye.y;
   if(dx<.012||dx>.85||Math.abs(dy)>dx)throw Error('請依畫面左右重新標出雙眼');
   if(!write(key,{mode:draft.mode,mirror:!!draft.mirror,points,pins}))throw Error('無法儲存，請確認本機儲存權限');
   profile=load(key);automatic=null;resetFilter();bind();notify();window.invalidate?.()
 }
 function clear(expected){
   select(space());
   if(key!==expected)return;
   if(!write(key,null))throw Error('無法清除校準');
   profile=load(key);automatic=null;resetFilter();bind();notify();window.invalidate?.()
 }
 function sample(s,now){
   const points=automatic?.points||profile.points;
   if(!points.leftEye||!points.rightEye)return null;
   const frame=lastFrame;
   const recent=frame&&now-frame.time<230&&matches(frame,s);
   const result={};
   if(recent){
     for(const name of names){
       const p=frame.points[name],uv=p&&mapApi(p,s,profile.mirror);
       if(uv)result[name]={x:(uv.u-s.footU)*s.w,y:(s.footV-uv.v)*s.h}
     }
   }
   const a=result.leftEye,b=result.rightEye;
   let live=!!(a&&b&&b.x-a.x>.009&&b.x-a.x<.9&&Math.abs(a.y-b.y)<.45);
   // Never mix a live eye with a saved one during blinks or packet loss.
   if(live)lastSeen={time:frame.time,a,b};
   else if(lastSeen&&now-lastSeen.time<230){
     result.leftEye=lastSeen.a;result.rightEye=lastSeen.b;live=true
   }
   for(const name of names){
     if(!points[name]||result[name]&&(live||!name.endsWith('Eye')))continue;
     const p=points[name];
     result[name]={x:p.x+(s.faceU-s.footU)*s.w,y:(s.footV-s.topV)*s.h-p.y}
   }
   const l=result.leftEye,r=result.rightEye;
   const x=(l.x+r.x)/2,y=(l.y+r.y)/2;
   const height=Math.max(.15,Math.abs(l.x-r.x)/.89,Math.abs(l.y-r.y)/.50);
   return {x,y,height,time:now,live,source:s.key,points:result}
 }
 function focus(state=input(),now=performance.now()){
   const s=space(state);
   if(!s||api.authorized&&!api.modelId){resetFilter();return null}
   select(s);
   if(filtered?.source!==s.key){filtered=null;lastSeen=null}
   if(filtered&&now-filtered.time<4)return filtered;
   const next=sample(s,now);
   if(next&&filtered&&now-filtered.time<450){
     const a=1-Math.exp(-(now-filtered.time)/(next.live?52:115));
     for(const k of ['x','y','height']){
       const d=next[k]-filtered[k];
       next[k]=filtered[k]+(Math.abs(d)>.0006?a*d:0)
     }
     for(const name of ['head','mouth','waist','shoulders']){
       const p=next.points[name],prev=filtered.points[name];
       if(p&&prev)p.y=prev.y+(p.y-prev.y)*a
     }
   }
   return filtered=next
 }
 // Read a bounded copy on demand. No second renderer or continuous
 // readback. Restore the active PGM render target before yielding.
 let copy;
 async function capture(limit=1536){
   const s=space(),tex=typeof player!=='undefined'&&player?.material?.map;
   if(!s||!tex)throw Error('等待 Spout2 角色畫面');
   const scale=Math.min(1,Math.min(1280,limit)/s.srcW,Math.min(1536,limit)/s.srcH);
   const w=Math.max(1,Math.round(s.srcW*scale)),h=Math.max(1,Math.round(s.srcH*scale));
   const target=new T.WebGLRenderTarget(w,h,{depthBuffer:false});
   const buffer=new Uint8Array(w*h*4),prev=renderer.getRenderTarget();
   try{
     copy??=pass('in vec2 uv;out vec4 frag;void main(){frag=texture(singer,vec2(uv.x,1.-uv.y));}');
     try{copy(target,{singer:tex})}finally{renderer.setRenderTarget(prev)}
     await renderer.readRenderTargetPixelsAsync(target,0,0,w,h,buffer);
     if(space()?.key!==s.key)throw Error('角色來源已變更，請重新擷取');
     const ctx=paper(w,h);
     ctx.putImageData(new ImageData(new Uint8ClampedArray(buffer.buffer),w,h),0,0);
     return {canvas:ctx.canvas,space:s}
   }finally{target.dispose()}
 }
 // Called by the existing low-frequency source monitor, never the render
 // loop. Wait for two settled readings. Only use a strong match on air.
 async function prime(state){
   const s=space(state);
   if(!s){
     probe='';automatic=null;resetFilter();return
   }
   select(s);
   const id=[key,s.sender,s.source,s.srcH].join('/');
   if(probe!==id){probe=id;sampled=false;automatic=null;return}
   if(sampled||profile.points.leftEye||state.calibration?.uncertain||
      api.authorized&&!api.modelId||document.getElementById('eyePanel')?.open)return;
   sampled=true;
   const current=profile;
   try{
     const frame=await window.StagePoints.capture();
     if(current!==profile||probe!==id||frame.space.key!==s.key)return;
     const guess=estimate(frame);
     if(guess?.confidence!=='high')return;
     automatic=guess;filtered=null;window.invalidate?.()
   }catch{ /* Keep the original composition if a source is changing. */ }
 }
 async function connect(port,prompt=true){
   if(external())return;
   const state=await client.connect(port,prompt);
   if(state.authorized){
     write('port',state.port);
     try{
       if(window.StageGpu?.eyeResume&&state.port===8001)sessionStorage.setItem(prefix+'resume','1');
       else sessionStorage.removeItem(prefix+'resume')
     }catch{}
   }
   return state
 }
 function disconnect(){
   try{sessionStorage.removeItem(prefix+'resume')}catch{}
   write('port',null);client.disconnect()
 }
 function listen(fn){receiver=fn;return client.listen(!!fn)}
 window.StagePoints={get,save,clear,connect,disconnect,listen,space,focus,capture,estimate,prime,fromUV,toUV,mapApi,matches,
   subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}};
 // A song reload may reattach to an already active host subscription only.
 try{if(!external()&&window.StageGpu?.eyeResume&&sessionStorage.getItem(prefix+'resume')==='1')connect(8001,false)}catch{}
})();
