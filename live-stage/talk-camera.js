'use strict';
// A PGM-only override. The real cameras, PVW, song clock and light cues keep
// their state underneath it. No camera or bus snapshot needs to be restored.
window.TalkCamera=(()=>{
 const key='livepv.switcher.talk.1',demo=params.has('demo'),host=!!window.StageHost?.active;
 const native=typeof window.StageGpu?.control==='function'||window.StageControls?.getState?.().native===true;
 const defaults={frame:'waist',position:'center',size:100,lift:0,motion:true,light:'drift',hideLyrics:true,auto:!demo&&(native||host)};
 // [view height, centre] in metres. Hold the 2.01 m head anchor below
 // the upper edge for moving hair and accessories, even in a close-up.
 const framing={waist:[.94,1.62],chest:[.69,1.735],close:[.50,1.82],face:[.37,1.875]};
 // Unattended moves stay between the chosen framing (never wider) and this share of it.
 const tight={waist:.745,chest:.80,close:.91,face:.94};
 // Operator trims: performer size in percent, and height in percent of the picture.
 const trims={size:[80,120],lift:[-10,10]},lights=['drift','soft','off'];
 const offsets={left:-.38,center:0,right:.38};
 function clean(input){
   const out={};
   if(!input||typeof input!=='object'||Array.isArray(input))return out;
   if(typeof input.frame==='string'&&Object.hasOwn(framing,input.frame))out.frame=input.frame;
   if(typeof input.position==='string'&&Object.hasOwn(offsets,input.position))out.position=input.position;
   if(lights.includes(input.light))out.light=input.light;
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
 // Chat has its own clock: the song may be paused, finished or still running.
 let entered=0,dissolve=null;
 const clockNow=()=>performance.now()*.001;
 const seconds=()=>mode?Math.max(.001,clockNow()-entered):0;
 // Camera and lights are separate choices. The desk-wide quick tweaks win over both.
 const cameraClock=()=>settings.motion&&!quickTweaks.steady?seconds():0;
 const lightClock=()=>settings.light==='drift'&&!quickTweaks.lessFx?seconds():0;
 let mode='',idle=false,started=false,ran=false,seekToEnd=false;
 let prev=-1,advancing=false,stamp=0;
 function change(next,refresh=false,cut=false){
   if(mode!==next||refresh){
     if(!mode!==!next){
       if(next)entered=clockNow();
       // Going in or out of chat is a soft dissolve. An operator's TAKE stays a cut.
       dissolve=cut?null:{start:clockNow(),seconds:next?.9:.5}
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
   const before=settings.auto;
   settings=Object.freeze({...defaults,...saved});
   compose();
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
 // Going in or out dissolves from the last program picture, below the captions.
 let from=null,held=null;
 function hold(program){
   const job=fading();
   // That picture may carry a title on the LED wall. Never bring hidden lyrics back.
   if(!job||bus.frozen||window.StageHost?.lyricsHidden){dissolve=held=null;return null}
   if(held!==job){
     from??=paper(program.width,program.height);
     from.clearRect(0,0,program.width,program.height);
     from.drawImage(program,0,0);held=job
   }
   return {canvas:from.canvas,alpha:1-smooth(0,job.seconds,clockNow()-job.start)}
 }
 return {get active(){return !!mode},get settings(){return settings},
   get rig(){compose(cameraClock());return rig},
   // Drives the lights and the venue. Zero holds both exactly still.
   get lightClock(){return lightClock()},
   get dissolve(){return fading()},hold,
   get animating(){return cameraClock()>0||lightClock()>0||!!fading()},
   configure,set,toggle:()=>set(!mode),cancel,start,clock,sample}
})();
