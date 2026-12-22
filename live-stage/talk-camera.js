'use strict';
// A PGM-only override. The real cameras, PVW, song clock and light cues keep
// their state underneath it. No camera or bus snapshot needs to be restored.
window.TalkCamera=(()=>{
 const key='livepv.switcher.talk.1',demo=params.has('demo'),host=!!window.StageHost?.active;
 const native=typeof window.StageGpu?.control==='function'||window.StageControls?.getState?.().native===true;
 const defaults={frame:'waist',position:'center',hideLyrics:true,auto:!demo&&(native||host)};
 // [view height, centre] in metres. Hold the 2.01 m head anchor below
 // the upper edge for moving hair and accessories, even in a close-up.
 const framing={waist:[.94,1.62],chest:[.69,1.735],close:[.50,1.82]};
 const offsets={left:-.38,center:0,right:.38};
 function clean(input){
   const out={};
   if(!input||typeof input!=='object'||Array.isArray(input))return out;
   if(typeof input.frame==='string'&&Object.hasOwn(framing,input.frame))out.frame=input.frame;
   if(typeof input.position==='string'&&Object.hasOwn(offsets,input.position))out.position=input.position;
   for(const k of ['hideLyrics','auto'])if(typeof input[k]==='boolean')out[k]=input[k];
   return out
 }
 let saved={};
 if(!demo)try{saved=clean(JSON.parse(localStorage.getItem(key)))}catch{}
 let settings=Object.freeze({...defaults,...saved});
 const rig={
   name:'聊天模式',choice:'talk',stationary:true,studioPortrait:true,
   cueClock:{start:0,duration:1},keys:[{at:0,v:[]}]
 };
 function compose(){
   const [h,y]=framing[settings.frame];
   rig.keys[0].v=[h,y,0,0,3.6,offsets[settings.position],0]
 }
 compose();
 let mode='',idle=false,started=false,ran=false,seekToEnd=false;
 let prev=-1,advancing=false,stamp=0;
 function change(next,refresh=false){
   if(mode!==next||refresh){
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
 function cancel(){return change('')}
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
     if(mode==='auto'||settings.auto&&mode==='manual'&&!ran)cancel();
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
 return {get active(){return !!mode},get settings(){return settings},rig,
   configure,set,toggle:()=>set(!mode),cancel,start,clock,sample}
})();
