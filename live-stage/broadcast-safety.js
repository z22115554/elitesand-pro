'use strict';
// Input health is independent of transport readiness. A live receiver may keep
// measuring an off-air model so that fitting and diagnostics still work.
(function(){
 const incidentKey='live-stage.recovery.v1', optionsKey='live-stage.safety.v1';
 const shots=['auto','emptyHouse','beamOnly','emptyTour','led'];
 function create({now,notify,read,write,clock,controls,scaleChanged}){
   const saved=read(optionsKey)||{};
   let shot=shots.includes(saved.shot)?saved.shot:'auto',manual=saved.manual===true;
   let phase='idle',reason='',external=false,locked=false,incident=!!read(incidentKey);
   let armed=false,baseline=null,candidate=null,stable=0,start=0,seen=null,lastGood=null;
   let suspect=null,due=0,deadline=0,readyAt=0,lastSize='',retry=false,restoring=false;
   let parked=false;
   let sceneUntil=0,checkFrom=0,unsettled=null,lastPoll=0,resumedUntil=0;
   const state=()=>({phase,reason,external,locked,shot,manual});
   function setIncident(on){
     if(on!==incident){incident=on;write(incidentKey,on?true:null)}
   }
   function set(p,r='',lock=false){
     if(lock){parked=false;setIncident(true);retry=false}
     if(phase===p&&reason===r&&locked===lock)return;
     phase=p;reason=r;locked=lock;notify(state())
   }
   function clearSamples(){candidate=null;stable=0;due=0;deadline=0}
   function begin(other=false,explicit=false){
     parked=false;external=!!other;armed=true;start=now();seen=lastGood=suspect=null;
     sceneUntil=0;checkFrom=lastPoll=start;unsettled=null;resumedUntil=0;lastSize='';clearSamples();baseline=null;
     restoring=incident||explicit;retry=explicit;
     if(incident&&!explicit)set('missing','lost',true);
     else set('checking','starting')
   }
   function stop(p='off'){
     if(p==='off')setIncident(true);
     parked=false;armed=false;retry=restoring=false;clearSamples();baseline=null;
     set(p,p==='off'?'manual':'',p==='off')
   }
   function lost(why='lost'){
     if(!armed)return;
     clearSamples();suspect=null;
     if(locked&&phase==='missing'&&reason===why)return;
     set('missing',why,true)
   }
   function wait(why,t,instant=false){
     clearSamples();
     if(suspect===null)suspect=t;
     // Suppress the bad image immediately. A brief gesture may clear itself.
     const limit=restoring&&retry?3600:!baseline&&!restoring?5200:950;
     if(locked||instant||t-suspect>=limit)set('framing',why,true);
     else set('checking',why)
   }
   function schedule(t){
     const {time,beat,zero,playing}=clock();
     const delta=playing&&beat>0?Math.max(0,zero+Math.ceil((time-zero)/beat)*beat-time):0;
     due=time+Math.min(.8,delta);deadline=t+850;
     set('returning')
   }
   function air(b,t){
     baseline=b;lastGood=t;unsettled=null;retry=restoring=false;
     clearSamples();suspect=null;setIncident(false);set('live')
   }
   function expired(t){
     if(t<sceneUntil)return false;
     const age=t-Math.max(seen??start,checkFrom);
     return age>=(seen===null?5500:1450)
   }
   function tick(t=now()){
     if(!armed||t<sceneUntil)return;
     // After a busy compositor resumes, a fresh transfer can be waiting
     // immediately behind the first animation callback. Give it one short
     // delivery window. Never extend the hard loss deadline or admit bad frames.
     if(t-lastPoll>=300)resumedUntil=t+120;
     lastPoll=t;
     if(expired(t)){lost();return}
     // Saving a GPU preview can interrupt delivery for almost half a
     // second despite a healthy sender. Only the previous verified picture
     // is eligible for this grace period, never an incoming bad silhouette.
     const limit=phase==='live'?550:320;
     if(seen===null||t<resumedUntil||t-Math.max(seen,checkFrom)<limit)return;
     if(phase==='live'||phase==='returning'||phase==='ready'){
       clearSamples();set('brief','lost')
     }
   }
   function assess(b){
     if(b.empty||!b.found)return 'empty';
     if(b.opaque)return 'opaque';
     if(b.uncertain||b.placeholder||![b.h,b.top,b.foot,b.x,b.face].every(Number.isFinite))return 'unstable';
     if(b.top<=0||b.foot>=1)return 'clipped';
     if(b.h<.30||b.h>1)return 'size';
     if(b.face<.06||b.face>.94||b.x<.025||b.x>.975)return 'position';
     if(baseline){
       // A fixed 3D performer can crouch on the same floor. A zoom-out
       // shrinks both dimensions. Keep the original limits for VTS.
       const crouch=external&&baseline.stanceWidth>0&&b.stanceWidth>=baseline.stanceWidth*.82&&
         Math.abs(b.foot-baseline.foot)<=.05&&b.size===baseline.size;
       if(b.h<baseline.h*(crouch?.50:.70)||b.h>baseline.h*1.34)return 'size';
       if(!external&&Math.abs(b.x-baseline.x)>.34&&Math.abs(b.face-baseline.face)>.30)return 'position'
     }
     return ''
   }
   function matches(b){
     return candidate&&candidate.size===b.size&&Math.abs(candidate.h-b.h)<=.075&&
       Math.abs(candidate.x-b.x)<=.12&&Math.abs(candidate.foot-b.foot)<=.085&&
       Math.abs(candidate.face-b.face)<=.17
   }
   // Only a previously live, managed VTS feed may leave for an OBS home
   // scene. A lost feed, reload or other incident cancels this permission.
   function parkFraming(){
     if(!armed||external||phase!=='live'||locked)return;
     parked=true;setIncident(true)
   }
   function finishFraming(ok){
     if(!parked)return;
     parked=false;
     tick();
     if(locked)return;
     if(!ok){lost();return}
     clearSamples();suspect=unsettled=null;readyAt=now();
     set('checking','starting')
   }
   function frame(b){
     if(!armed)return;
     const t=now();
     tick(t);
     const prev=seen;seen=t;
     if(!b.empty&&b.found)lastGood=t;
     if(parked){
       // Cropping and scale changes are expected at home. Keep monitoring
       // actual loss and opacity, and require fresh samples after the return.
       if(t-lastGood>=1450||b.opaque){lost(b.opaque?'opaque':'empty');return}
       if(phase!=='live'||b.size!==lastSize||assess(b))set('checking','starting');
       return
     }
     if(phase!=='live'&&phase!=='ready'&&phase!=='returning'&&!locked){
       unsettled??=t;
       if(t-unsettled>8500){wait('unstable',t,true);return}
     }
     // A wheel change can leave a seemingly valid, complete silhouette.
     // The host checks the base scale independently of breathing and Z tracking.
     if(!external&&scaleChanged?.()){wait('zoom',t,true);return}
     const why=assess(b);
     if(why){
       if(why==='empty'&&t-(lastGood??start)>=1450){lost('empty');return}
       wait(why,t);return
     }
     // A new sender, a reloaded song, an API notification or an automatic
     // transport retry is never permission to end an incident.
     if(locked){
       // The source can become healthy behind the warning. Do not keep
       // describing it as blank once a fresh full-length image arrives.
       if(!matches(b)||prev===null||t-prev>=320){
         candidate={...b,at:t};stable=1;return
       }
       if(++stable>=5&&t-candidate.at>=480&&reason!=='available'){
         const fit=external?null:controls();
         if(fit==='retry')set('framing','unavailable',true);
         else if(fit!=='checking'&&fit!=='adjusting')set('missing','available',true)
       }
       return
     }
     const resized=lastSize!==''&&lastSize!==b.size;
     lastSize=b.size;
     if(phase==='live'&&!resized)return;
     const fit=external?null:controls();
     if(fit==='adjusting'||fit==='checking'||fit==='retry'){
       wait(fit==='retry'?'unavailable':'starting',t);return
     }
     if(resized||prev===null||t-prev>=320||!matches(b)){
       if(!candidate||resized){suspect=null;readyAt=t}
       if(t-readyAt>6000){wait('unstable',t,true);return}
       clearSamples();candidate={...b,at:t};stable=1;set('checking',resized?'changed':'starting');return
     }
     if(++stable<5||t-readyAt<520||t-candidate.at<480)return;
     if(phase==='returning'){
       const c=clock();
       if(!c.playing||c.time>=due-.006||t>=deadline)air(b,t);
       return
     }
     if(manual&&(restoring||baseline)){unsettled=null;setIncident(true);set('ready');return}
     if(!baseline&&!restoring)air(b,t);
     else schedule(t)
   }
   function take(){
     tick();
     if(phase!=='ready'||locked)return false;
     schedule(now());return true
   }
   function configure(p){
     if(shots.includes(p.shot))shot=p.shot;
     if(typeof p.manual==='boolean')manual=p.manual;
     write(optionsKey,{shot,manual});notify(state());
     if(phase==='ready'&&!manual)take()
   }
   return {getState:state,begin,frame,lost,tick,stop,take,configure,parkFraming,finishFraming,
     hold:until=>{if(armed)sceneUntil=until},
     resume:()=>{if(sceneUntil){sceneUntil=0;checkFrom=now()}},
     // Only an already approved picture can start a rack before a loss.
     silence:()=>!armed||phase!=='live'||sceneUntil||seen===null?0:Math.max(0,now()-Math.max(seen,checkFrom)),
     covering:()=>phase!=='live'&&phase!=='demo',
     canPublish:()=>phase==='live'||phase==='demo'};
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={create};return}
 // Keep the incident latch across desktop renderer restarts, scoped to the
 // local desk profile. A browser preview cannot dismiss the desktop latch.
 const storage=key=>key===incidentKey&&!window.StageGpu?sessionStorage:localStorage;
 let requested=false,started=false,previous=null;
 const controller=create({
   now:()=>performance.now(),
   read:key=>{try{return JSON.parse(storage(key).getItem(key))}catch{return null}},
   write:(key,v)=>{try{if(v===null)storage(key).removeItem(key);else storage(key).setItem(key,JSON.stringify(v))}catch{}},
   clock:()=>({playing:!audio.paused,time:audio.currentTime,beat:track?.beat,zero:track?.zero||0}),
   controls:()=>window.StageControls?.getState?.().framing?.phase,
   scaleChanged:()=>window.StageControls?.scaleChanged?.(),
   notify:state=>{
     if(state.phase==='live'&&previous!=='live')window.PerformerSource?.settleForAir?.();
     previous=state.phase;
     window.dispatchEvent(new CustomEvent('stage-safety',{detail:state}));
     if(typeof invalidate==='function')invalidate()
   }
 });
 function reconnect(){
   if(!window.PerformerSource||!window.ready)return false;
   requested=true;
   try{
     if(window.connectTrialInput)window.connectTrialInput();
     else window.PerformerSource.connectSpout();
     return true
   }catch{controller.begin(false,true);controller.lost('unavailable');return false}
   finally{requested=false}
 }
 function disconnect(){
   window.clearStageInput?.();controller.stop();
   window.PerformerSource?.stopInput?.()
 }
 function demo(){
   window.clearStageInput?.();controller.stop('demo');
   window.PerformerSource?.useDefault()
 }
 function init(){
   started=true;
   const q=new URLSearchParams(location.search);
   const broadcast=window.StageHost?.active||window.StageGpu||q.get('obs')==='1'||q.get('gpu')==='1'||
     (location.hostname==='127.0.0.1'&&location.protocol==='http:')||
     document.body?.dataset.obs==='1'||q.has('spout')&&q.get('spout')!=='0';
   if(!broadcast){controller.stop('demo');return}
   try{if(storage(incidentKey).getItem(incidentKey))controller.stop()}catch{}
 }
 function rig(){
   if(!started||!controller.covering())return null;
   return window.StageCutaway?.select(controller.getState().shot)
 }
 window.StageSafety=Object.freeze({...controller,init,rig,reconnect,disconnect,demo,
   currentShot:()=>window.StageCutaway?.id,
   begin:external=>controller.begin(external,requested),
   local:()=>controller.stop('live')
 })
})();
