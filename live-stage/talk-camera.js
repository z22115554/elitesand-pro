'use strict';
// A PGM-only override. The real cameras, PVW, song clock and light cues keep
// their state underneath it. No camera or bus snapshot needs to be restored.
window.TalkCamera=(()=>{
 const key='livepv.switcher.talk.1',demo=params.has('demo'),host=!!window.StageHost?.active;
 const native=typeof window.StageGpu?.control==='function'||window.StageControls?.getState?.().native===true;
 const defaults={frame:'waist',position:'center',size:100,lift:0,motion:true,light:'drift',transition:'tide',hideLyrics:true,auto:!demo&&(native||host)};
 // [view height, centre] in metres. Hold the 2.01 m head anchor below
 // the upper edge for moving hair and accessories, even in a close-up.
 const framing={waist:[.94,1.62],chest:[.69,1.735],close:[.50,1.82],face:[.37,1.875]};
 // Unattended moves stay between the chosen framing (never wider) and this share of it.
 const tight={waist:.745,chest:.80,close:.91,face:.94};
 // Operator trims: performer size in percent, and height in percent of the picture.
 const trims={size:[80,120],lift:[-10,10]},lights=['drift','soft','off'],transitions=['tide','drape','star','slash','focus'];
 const offsets={left:-.38,center:0,right:.38};
 function clean(input){
   const out={};
   if(!input||typeof input!=='object'||Array.isArray(input))return out;
   if(typeof input.frame==='string'&&Object.hasOwn(framing,input.frame))out.frame=input.frame;
   if(typeof input.position==='string'&&Object.hasOwn(offsets,input.position))out.position=input.position;
   if(lights.includes(input.light))out.light=input.light;
   if(transitions.includes(input.transition))out.transition=input.transition;
   for(const [k,[lo,hi]] of Object.entries(trims))
     if(Number.isFinite(input[k]))out[k]=Math.round(Math.min(hi,Math.max(lo,input[k])));
   for(const k of ['motion','hideLyrics','auto'])if(typeof input[k]==='boolean')out[k]=input[k];
   return out
 }
 let saved={};
 if(!demo)try{saved=clean(JSON.parse(localStorage.getItem(key)))}catch{}
 let settings=Object.freeze({...defaults,...saved});
 const rig={
   name:'聊天模式',choice:'talk',stationary:true,studioPortrait:true,
   cueClock:{start:0,duration:1},keys:[{at:0,v:[]}],extent:[]
 };
 // One unhurried crane operator: [yaw from, to, tilt from, to, push-in from, to, seconds].
 // Every other lap mirrors left and right. There is no cut and no beat in here.
 const setups=[
   [0,3,0,1,0,.24,17],[-13,-9,2.4,1.6,.10,.32,16],[5,1,-.8,0,.76,.93,14],
   [14,9,2.8,1.2,.26,.08,17],[-6,-2,-1.8,-.6,.34,.56,15]
 ];
 const glide=5.2,lap=setups.reduce((sum,row)=>sum+row[6],0);
 function lens(index,u){
   const row=setups[index%setups.length],side=Math.floor(index/setups.length)%2?-1:1;
   return [side*mix(row[0],row[1],u),mix(row[2],row[3],u),mix(row[4],row[5],u)]
 }
 function move(seconds){
   const round=Math.floor(seconds/lap);
   let at=seconds-round*lap,k=0;
   while(k<setups.length-1&&at>=setups[k][6])at-=setups[k++][6];
   const index=round*setups.length+k,now=lens(index,at/setups[k][6]);
   if(!index||at>=glide)return now;
   // Let the previous move run on underneath, so the glide starts and lands at rest.
   const x=at/glide,w=x*x*x*(x*(x*6-15)+10);
   const before=lens(index-1,1+at/setups[(index-1)%setups.length][6]);
   return now.map((v,i)=>mix(before[i],v,w))
 }
 function frameAt(push){
   const [preset,y]=framing[settings.frame],h=preset*100/settings.size;
   const height=h*mix(1,tight[settings.frame],push);
   // Pin the air above the hair. Size and push only give up picture at the bottom.
   return [height,y+(preset-height)*.5-h*settings.lift*.01]
 }
 function compose(seconds=0){
   let [yaw,tilt,push]=seconds?move(seconds):[0,0,0];
   // The studio microphone would close in on the face from its own side.
   if(yaw>0&&track?.world?.scene==='studio')yaw*=.3;
   const [h,y]=frameAt(push),x=offsets[settings.position];
   rig.keys[0].v=[h,y,yaw,tilt,3.6*(1-.14*push),x,0];
   // Caption margins follow the whole path, not the frame of the moment.
   rig.extent=settings.motion?[0,1].map(p=>({v:[...frameAt(p),0,0,3.6,x,0]})):rig.keys
 }
 compose();
 // The performer steps off while the VTS window changes hands. A slow venue shot
 // stays on air, so no viewer sees the avatar being resized or moved.
 const vacant={name:'舞台空景',choice:'emptyStage',emptyStage:true,stationary:true,
   cueClock:{start:0,duration:1},keys:[{at:0,v:[]}]};
 let away='off',leftAt=0,paintedAway='off',paintedStyle='';
 function roam(s){
   const u=quickTweaks.steady?0:s;
   vacant.keys[0].v=[4.9,2.15,7*Math.sin(u*.055),2.5,9.4,0,0];
   return vacant
 }
 // 'empty' is on air, 'cover' closes the picture around an OBS scene change, 'parked'
 // waits off air without drawing, 'off' brings the performer back. An animated wipe
 // stays closed through all three, so one wipe spans the whole visit.
 // The next three draw the wipe over nothing at all. OBS shows the streamer's own live
 // scene through it: 'reveal' uncovers that scene, 'clear' leaves it alone, 'shut' covers it.
 const glass=()=>away==='reveal'||away==='clear'||away==='shut';
 function vacate(next){
   if(!['off','empty','cover','parked','reveal','clear','shut'].includes(next)||next===away)return;
   if((next==='off')!==(away==='off')&&next!=='off')leftAt=mode?entered:clockNow();
   // Before the first picture there is nothing to leave. A page that reloads for
   // a new song must open on the empty stage. Off air, a change needs no picture.
   const sheer=away==='reveal'||away==='clear';
   dissolve=!window.ready||next==='parked'||next==='clear'?null:
     next==='reveal'?job('open',.9,veil()):next==='shut'?job('close',.8,veil()):
     sheer||away==='shut'&&next!=='off'||away==='parked'&&next!=='off'?null:
     wiping()?next==='off'?job('open'):away==='off'?job('close'):null:
       next==='cover'?job('close',.55):away==='cover'&&next==='empty'?job('open',.7):job('full',next==='off'?1.1:.9);
   away=next;paintedAway=null;
   if(!window.ready)return;
   invalidate();
   window.dispatchEvent(new Event('talk-camera-change'))
 }
 // Chat has its own clock: the song may be paused, finished or still running.
 let entered=0,dissolve=null;
 // Fewer effects means the quiet change, whatever the operator picked. So does a
 // graphics driver that cannot draw the wipe.
 const style=()=>quickTweaks.lessFx||!window.StageStinger?.has(settings.transition)?'focus':settings.transition;
 const wiping=()=>style()!=='focus';
 const finalAway=()=>paintedAway===away&&(away==='off'||paintedStyle===style());
 // Only an animated wipe can hide a scene it has no picture of.
 const veil=()=>wiping()?style():'tide';
 // Seconds to close and to open. Cloth is heavier than water or paper.
 const beats={tide:[.78,.9],drape:[.95,1.15],star:[.85,.95],slash:[.8,.85]};
 function job(part,seconds,kind=style()){
   const [close,open]=beats[kind]||[seconds,seconds];
   return {start:clockNow(),kind,part,turn:part==='full'&&beats[kind]?close/(close+open):0,
     seconds:!beats[kind]?seconds:part==='full'?close+open:part==='close'?close:open}
 }
 const clockNow=()=>performance.now()*.001;
 const seconds=()=>away!=='off'?Math.max(.001,clockNow()-leftAt):mode?Math.max(.001,clockNow()-entered):0;
 // Camera and lights are separate choices. The desk-wide quick tweaks win over both.
 const cameraClock=()=>settings.motion&&!quickTweaks.steady?seconds():0;
 const lightClock=()=>settings.light==='drift'&&!quickTweaks.lessFx?seconds():0;
 let mode='',idle=false,started=false,ran=false,seekToEnd=false;
 let prev=-1,advancing=false,stamp=0;
 function change(next,refresh=false,cut=false){
   if(mode!==next||refresh){
     if(!mode!==!next){
       if(next)entered=clockNow();
       // Going in or out of chat uses the chosen transition. An operator's TAKE stays a cut.
       // Behind an absent performer the picture stays the same.
       if(cut||away==='off')dissolve=cut?null:job('full',next?1.1:.75)
     }
     mode=next;
     invalidate();
     window.dispatchEvent(new Event('talk-camera-change'))
   }
   return !!mode
 }
 function automatic(refresh=false){
   const enter=started&&settings.auto&&idle&&!rescueBust.active;
   return change(mode==='manual'?mode:enter?'auto':'',refresh)
 }
 function configure(input){
   const patch=clean(input);
   if(!Object.keys(patch).length)return settings;
   // Save explicit preferences only. A position change on the web must not
   // silently turn off native auto mode when both use the localhost origin.
   Object.assign(saved,patch);
   if(!demo)try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
   const before=settings.auto,{frame,position}=settings;
   settings=Object.freeze({...defaults,...saved});
   if(started)window.StageStinger?.prepare(settings.transition);
   compose();
   if(window.ready&&mode&&away==='off'&&!dissolve&&(frame!==settings.frame||position!==settings.position))dissolve=job('full',.45,'mix');
   if(before!==settings.auto)automatic(true);
   else change(mode,true);
   return settings
 }
 // A cut or explicit exit wins for this idle period. Re-enter only on a new
 // end event or an explicit change to the auto preference.
 function cancel(){return change('',false,true)}
 function set(on){
   if(!window.ready)return !!mode;
   return change(on?'manual':'')
 }
 function finish(){
   if(!ran||seekToEnd&&!(host&&window.StageHost.explicitEnded))return;
   ran=false;idle=true;automatic()
 }
 function start(){
   if(started)return;
   started=true;
   window.StageStinger?.prepare(settings.transition);
   ran=!audio.paused;
   idle=!ran&&audio.currentTime===0&&!(+params.get('at')>0);
   automatic()
 }
 // Older hosts expose time/paused only. Track two adjacent advancing samples
 // near the end. Never infer an end from a paused seek or a clock timeout.
 function sample(t){
   if(!host||window.StageHost.explicitEnded||audio.paused||t===prev)return;
   const now=performance.now();
   advancing=prev>=0&&t>prev&&t-prev<.16+(now-stamp)*.001*(audio.playbackRate||1);
   prev=t;stamp=now
 }
 function clock(event,t=audio.currentTime){
   if(!started)return;
   const atEnd=audio.duration>0&&t>=audio.duration-.001;
   if(event==='play'){
     // Respect a manual chat during a pause. A fresh song can still take
     // over from idle chat, including after an explicit manual selection.
     if(mode==='auto'||settings.auto&&mode==='manual'&&!ran)change('');
     ran=true;idle=seekToEnd=false;prev=-1;
     sample(t)
   }else if(event==='ended'){
     if(audio.paused&&(host&&window.StageHost.explicitEnded||atEnd))finish()
   }else if(event==='pause'){
     if(host&&!window.StageHost.explicitEnded&&atEnd&&advancing&&prev>=audio.duration-.35&&prev<=t&&performance.now()-stamp<480)finish();
     advancing=false
   }else if(event==='seeking'||event==='seeked'){
     // Legacy client.js calls onseeked after onpause for the same end packet.
     if(host&&idle&&atEnd&&event==='seeked')return;
     // Moving the playhead is never a TAKE, in either direction.
     seekToEnd=atEnd;advancing=false;prev=-1
   }
 }
 function fading(){
   if(dissolve&&clockNow()-dissolve.start>=dissolve.seconds)dissolve=null;
   return dissolve
 }
 // Every change starts from the last program picture, captions included, and is
 // painted over the finished new one. Two performers never overlap.
 let from=null,held=null,heldHidden=false,shownHidden=false,scratch=null,small=null;
 const hiding=()=>!!window.StageHost?.lyricsHidden;
 function hold(program){
   const now=fading(),hidden=hiding();
   if(glass()&&!bus.frozen){held=now;return !!now}
   // An opening wipe uncovers the new picture only. There is no old one to keep.
   if(window.StageSafety?.covering()&&away==='off'){dissolve=held=null;return false}
   if(now&&!bus.frozen&&beats[now.kind]&&now.part==='open'){held=now;return true}
   // Never bring hidden lyrics back, neither on screen nor on the LED wall.
   if(!now||bus.frozen||hidden&&!(held===now?heldHidden:shownHidden)){dissolve=held=null;return false}
   if(held!==now){
     from??=paper(program.width,program.height);
     from.clearRect(0,0,program.width,program.height);
     from.drawImage(program,0,0);held=now;heldHidden=hidden
   }
   return true
 }
 function shade(ctx,dark){
   if(dark<=0)return;
   ctx.save();ctx.globalAlpha=Math.min(1,dark);ctx.fillStyle='#000';
   ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);ctx.restore()
 }
 // A lens racked out of focus. Blur a quarter-size copy, a little oversized so
 // the picture edges do not darken.
 function soften(ctx,image,amount){
   if(amount<=.01)return;
   const {width:w,height:h}=ctx.canvas,sw=w>>2,sh=h>>2;
   small??=paper(sw,sh);
   small.save();small.filter='blur('+(amount*13).toFixed(2)+'px)';
   small.drawImage(image,-sw*.04,-sh*.04,sw*1.08,sh*1.08);small.restore();
   ctx.save();ctx.globalAlpha=Math.min(1,amount*5);ctx.imageSmoothingQuality='high';
   ctx.drawImage(small.canvas,0,0,w,h);ctx.restore()
 }
 // What an absent performer leaves on screen: a closed wipe, or a defocused stage.
 function dress(ctx){
   if(away==='off')return;
   if(wiping())return window.StageStinger.draw(ctx,style(),1,0,clockNow());
   if(away==='cover'){soften(ctx,ctx.canvas,1);shade(ctx,.35)}
 }
 function paint(ctx){
   shownHidden=hiding();
   if(bus.frozen)return;
   // The operator may switch from focus to a wipe (or back) during a pending
   // host request. Confirm the style actually rendered, not one selected later.
   const paintStyle=style();
   if(glass()){
     ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);ctx.restore();
     const run=held&&held===fading()?held:null;
     if(run&&!run.shown){run.shown=true;run.start=clockNow()}
     const p=run?Math.min(1,(clockNow()-run.start)/run.seconds):1,shut=away==='shut';
     if(run||shut)window.StageStinger?.draw(ctx,run?run.kind:veil(),shut?p:1,shut?0:p,clockNow());
     if(!run){paintedAway=away;paintedStyle=paintStyle}
     return
   }
   dress(ctx);
   // Only a completed programme paint confirms the new away mode. Wall-clock
   // expiry alone is not evidence when the renderer is holding or GPU-bound.
   if(!held||held!==fading()){paintedAway=away;paintedStyle=paintStyle;return}
   // The first new picture may take a moment to prepare. It must not eat the opening.
   if(!held.shown){held.shown=true;held.start=clockNow()}
   const p=Math.min(1,(clockNow()-held.start)/held.seconds),old=from?.canvas;
   const over=alpha=>{ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(old,0,0);ctx.restore()};
   if(held.kind==='mix')over(1-smooth(0,1,p));
   else if(beats[held.kind]){
     const closing=held.part==='open'?1:held.part==='close'?p:Math.min(1,p/held.turn);
     const opening=held.part==='open'?p:held.part==='close'?0:Math.max(0,(p-held.turn)/(1-held.turn));
     // The pictures change places only behind a fully closed wipe.
     if(closing<1)over(1);
     window.StageStinger.draw(ctx,held.kind,closing,opening,clockNow())
   }else{
     // Change over inside the deepest blur, where no outline can be told apart.
     const amount=p<.5?smooth(0,.42,p):1-smooth(.58,1,p);
     const next=1-smooth(.4,.6,p);
     soften(ctx,ctx.canvas,amount);
     if(next>0){
       scratch??=paper(ctx.canvas.width,ctx.canvas.height);
       scratch.save();scratch.globalCompositeOperation='copy';scratch.drawImage(old,0,0);scratch.restore();
       soften(scratch,old,amount);
       ctx.save();ctx.globalAlpha=next;ctx.drawImage(scratch.canvas,0,0);ctx.restore()
     }
   }
 }
 return {get active(){return !!mode||away!=='off'},get settings(){return settings},
   // What the operator chose, underneath an empty stage.
   get chatting(){return !!mode},get away(){return away},get awayPainted(){return finalAway()},get glass(){return glass()&&!bus.frozen},get wipe(){return wiping()},vacate,
   get rig(){if(away!=='off')return roam(seconds());compose(cameraClock());return rig},
   // Drives the lights and the venue. Zero holds both exactly still.
   get lightClock(){return lightClock()},
   get dissolve(){return fading()},hold,paint,
   get animating(){return !!fading()||(!bus.frozen&&away!=='parked'&&!finalAway())||away!=='parked'&&(away!=='off'&&wiping()||away==='empty'&&!quickTweaks.steady||cameraClock()>0||lightClock()>0)},
   configure,set,toggle:()=>set(!mode),cancel,start,clock,sample}
})();
