'use strict';
// One real camera on the current set. Its clock survives a pause and all
// transport changes within an incident. No time is taken from the song.
window.StageCutaway=(()=>{
 const tau=2*Math.PI;
 let last=null,serial=0,previous=null,dissolve=null,studio=null,soft=null;
 let softening=0,sampled=0;
 const blocked=()=>bus.frozen||bus.ftb||bus.fade>0||window.TalkCamera?.away&&window.TalkCamera.away!=='off'||window.VenueChange?.active;
 const damp=(x)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
 const clock=()=>performance.now()/1000;
 function context(){
   const chat=!!window.TalkCamera?.chatting,scene=track.world.scene;
   const quiet=chat||audio.paused;
   const wall=scene!=='studio'&&!chat&&opts.wall!=='off';
   const still=quickTweaks.steady||chat&&!window.TalkCamera.settings.motion;
   const house=!!scenery?.userData?.house&&(chat||!quickTweaks.lessFx&&opts.fx>0&&opts.style!=='minimal'&&opts.atmosphere!=='off');
   const views=stageProfile(scene).emptyViews;
   return {scene,quiet,chat,wall,house,still,views}
 }
 // Use the venue's measured focus marks. In the cyclorama the microphone
 // and suspension are the set. A wide view would just be a white wall.
 function setup(c,choice,index){
   let id=choice;
   const studio=c.scene==='studio',marks=c.views.filter(v=>v.lampTilt==null);
   const led=c.wall&&(choice==='led'||showHasWall||window.LiveVJ?.integrated());
   if(id==='auto'){
     const cuts=c.quiet?['detail','gallery','stage']:
       ['detail',c.house?'emptyHouse':'stage','gallery',led?'led':'beamOnly','stage',c.house?'emptyHouse':'beamOnly'];
     id=cuts[index%cuts.length]
   }
   if(id==='emptyHouse'&&!c.house)id='stage';
   if(id==='led'&&!led)id='gallery';
   if(studio)id='detail';
   let mark;
   if(id==='emptyHouse'){
     // A long lens from the stage lip, eyes just over the heads of the front rows.
     mark={v:[3.35,1.89,8,10,4.3,0,0],target:[0,1.8,2.75],house:true}
   }else if(id==='led'){
     const wp=stageProfile(c.scene).wallPos;
     mark={v:[5.4*(wp.s||1),wp.y,-7,1,8,0,0],target:[0,wp.y,wp.z+.25]}
   }else if(id==='beamOnly'||id==='stage'){
     mark={v:[8.45,2.7,-12,6.5,14.5,0,0],target:[0,3,c.scene==='tidal'?-1.48:-2.35]}
   }else{
     const other=id==='gallery'||studio&&choice!=='auto'&&choice!=='emptyTour';
     const i=other?1+Math.floor(index/6):Math.floor(index/6);
     mark=marks[i%marks.length]||c.views[0];
     // The moving wash crosses the fan at eye level. Frame the chandelier
     // against the strings instead, clear of the downstage truss.
     if(c.scene==='vermilion'&&mark===marks[0]){
       mark={v:[1.91,1,15,-2,5.4,0,0],target:[6.1,5.28,-1.15]}
     }
   }
   const sign=(index&1)?-1:1;
   return {id,mark,sign,index}
 }
 function lens(c,shot,seconds){
   const {id,mark,sign}=shot,v=mark.v.slice(),studio=c.scene==='studio';
   const d=v[4],chat=c.quiet;
   if(c.scene==='tidal'&&id==='detail'&&v[0]>8){
     v[0]=7.8;v[2]=-14;v[3]=4
   }
   const h=v[0];
   const speed=chat?.028:.078;
   const pan=c.still?0:Math.sin(tau*(seconds*speed*.5-.13));
   const travel=c.still?0:Math.sin(tau*(seconds*speed*.57-.055));
   const proximity=id==='detail'||id==='gallery'||id==='led';
   const arc=studio?8.5:proximity?3.4:id==='emptyTour'?18:7.6;
   v[2]+=pan*sign*arc;
   v[3]+=travel*(studio?3:proximity?1.1:2.65);
   v[4]*=1-travel*(studio?.09:proximity?.06:.105);
   v[0]=h*v[4]/d;
   const focus=studio?d:mark.focus||d;
   const pull=quickTweaks.lessFx||c.still?0:1-damp(seconds/(chat?1.12:.62));
   // Set focus in camera space, so a dolly never loses the subject.
   const rig={choice:'emptyStage',stationary:true,emptyStage:true,house:!!mark.house,
     target:mark.target,keys:[{at:0,v}],cueClock:{start:0,duration:1},
     focusDist:(focus+v[4]-d)*(1-pull*(studio?.38:.62)),
     aperture:(studio?4.1:mark.house?1.7:proximity?2.9:1.3)+pull*5.2,
     bokehBoost:.18+pull*.73};
   return rig
 }
 function select(choice){
   const now=clock(),c=context();
   if(window.TalkCamera?.away&&window.TalkCamera.away!=='off'){
     reset();return null
   }
   if(!last||last.scene!==c.scene||last.choice!==choice||last.chat!==c.chat||last.still!==c.still){
     last={start:now,choice,scene:c.scene,chat:c.chat,still:c.still,index:0,serial:++serial};
   }
   const span=Math.min(12,Math.max(6,(track.beat||.5)*16));
   // One unbroken drift in chat. Reacquiring the VTS API, waiting for a
   // confirmation or seeking the song must never cause a second camera cut.
   if(!c.quiet&&choice==='auto'&&!c.still&&now-last.start>=span){
     last.index++;last.start=now;last.serial=++serial
   }
   const shot=setup(c,choice,last.index);
   last.id=shot.id;
   return lens(c,shot,now-last.start)
 }
 function reset(){
   last=previous=dissolve=studio=null;softening=0
 }
 function look(original,id){
   const led=id==='led',chat=original.talk;
   const native=window.LiveVJ?.integrated();
   const cabinet=led||(!chat&&(native||showHasWall&&id!=='detail'&&id!=='gallery'));
   const feed=led?'eclipseVortex':'silk';
   const out={...original,emptyStage:true,wall:cabinet?feed:'off',wc:cabinet?feed:'off',
     type:'sub',hasKey:false,wings:null,spatial:false,glyph:false};
   return out
 }
 // On a white set a dissolve produces two microphones. Move the actual
 // perspective camera along the boom instead, racking from face to capsule.
 // Interpolate only numeric lens parameters, never retain a source or rig.
 const lensKeys=['h','d','yaw','elev','roll','x','y','aperture','focusDist','bokehBoost'];
 function match(p,covered){
   if(track.world.scene!=='studio'||!window.TalkCamera?.chatting||blocked()||
      quickTweaks.steady||!window.TalkCamera.settings.motion){
     studio=null;return p
   }
   const now=clock(),goal={target:p.target||[0,p.y,0]};
   for(const k of lensKeys)goal[k]=p[k]??(k==='focusDist'?p.d:0);
   if(!studio)studio={pose:goal,covered};
   if(studio.covered!==covered){
     studio={from:studio.pose,covered,start:now}
   }
   let pose=goal,reveal;
   if(studio.from){
     const f=(now-studio.start)/(covered?.95:1.18);
     if(f<1){
       const u=damp(f),a=studio.from;
       const move=(x,y)=>x+(y-x)*u;
       pose={target:a.target.map((n,i)=>move(n,goal.target[i]))};
       for(const k of lensKeys)pose[k]=move(a[k],goal[k]);
       if(!covered)reveal=damp((f-.15)/.65)
     }else studio.from=null
   }
   studio.pose=pose;
   return {...p,...pose,reveal}
 }
 // Rack out of focus in the last verified frame's grace period. The scratch
 // surface is overwritten on every use and never read after an input change.
 function soften(out,amount){
   if(amount<.01)return;
   const c=soft??=paper(128,72);
   c.save();c.globalCompositeOperation='copy';c.filter='blur(2.4px)';
   c.drawImage(out.canvas,-6,-4,140,80);c.restore();
   out.save();out.globalAlpha=Math.min(1,amount);
   out.drawImage(c.canvas,0,0,out.canvas.width,out.canvas.height);out.restore()
 }
 // Only the previous clean EMPTY feed is eligible for the outgoing side
 // of a return. Resolve the change of lens inside the shallow focus window.
 function mixFeed(out,clean,covered){
   const now=clock(),chat=!!window.TalkCamera?.chatting;
   if(blocked()){
     previous=dissolve=null;softening=0;return
   }
   if(covered&&!last){reset();return}
   const next=covered?last.serial:0;
   if(previous&&previous.serial!==next&&previous.scene===track.world.scene&&!studio){
     const from=paper(clean.width,clean.height);
     from.drawImage(clean,0,0);
     dissolve={from,start:now,duration:quickTweaks.lessFx?.24:chat?.7:covered?.38:.45,serial:next}
   }
   let blur=0;
   if(dissolve){
     const u=(now-dissolve.start)/dissolve.duration;
     if(u>=1||next!==dissolve.serial)dissolve=null;
     else{
       const k=quickTweaks.lessFx?damp(u):damp((u-.27)/.39);
       out.save();out.globalAlpha=1-k;out.drawImage(dissolve.from.canvas,0,0);out.restore();
       blur=damp(u/.33)*damp((1-u)/.45)
     }
   }
   if(!quickTweaks.lessFx){
     const age=window.StageSafety?.silence?.()||0;
     softening=covered?0:Math.max(damp((age-330)/205),softening-Math.max(0,now-sampled)*5);
     if(covered&&!dissolve)blur=Math.max(blur,1-damp((now-last.start)/(chat?.42:.27)));
     soften(out,Math.max(blur,softening))
   }else softening=0;
   sampled=now;
   previous=covered&&!studio?{serial:next,scene:track.world.scene}:null;
   if(!covered)last=null
 }
 return Object.freeze({select,reset,look,match,mixFeed,get id(){return last?.id},
   get mixing(){return !!dissolve||!!studio?.from||softening>0||window.StageSafety?.silence?.()>310},get needsCopy(){return !!previous},get moving(){return !!(last&&!last.still)}})
})();
