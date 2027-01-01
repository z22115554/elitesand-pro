'use strict';
// Venue changes and camera cuts have separate clocks. Keep playing the old
// stage live until the bridge closes, then keep it intact until the new
// model is ready for the GPU. Never capture a frozen singer.
window.VenueChange=(()=>{
 const key='livepv.switcher.venueTransition.1';
 const styles=new Set(['auto','black','zoom','beam','led','crowd','wipe','cut']);
 let style='auto',job=null,timeout,cover=false,fault=false,zoom,signal=null;
 const motion={zoom:'venueZoom',led:'venueLed',beam:'venueBeam',crowd:'venueCrowd',wipe:'slash'};
 const animated=new Set(Object.values(motion));
 const recent=[];
 function report(error){
   if(fault===error)return;
   fault=error;
   if(window.dispatchEvent)window.dispatchEvent(new CustomEvent('stage-venue-error',{detail:{error}}))
 }
 try{const old=localStorage.getItem(key);if(styles.has(old))style=old}catch{}
 const setStyle=value=>{
   if(!styles.has(value))return;
   style=value;
   try{localStorage.setItem(key,style)}catch{}
 };
 // A partial fade is still live video. Keep the curtain underneath it.
 const override=()=>window.TalkCamera?.glass||bus.frozen;
 const fadingToBlack=()=>bus.ftb&&bus.fade<1&&bus.blackRun;
 function choose(place){
   if(bus.ftb||bus.fade>0)return 'black';
   if(style==='cut')return 'cut';
   if(override()||quickTweaks.lessFx)return 'black';
   if(style!=='auto')return style;
   const bpm=track.audio?.bpm||100;
   const quiet=window.TalkCamera?.chatting||place==='studio'||bpm<85;
   const peak=frameLook?.shot?.chorus||frameLook?.intensity>1.15;
   // A run of changes within the same song should not always repeat the
   // same cutaway. Favour an optical move for chat and a sweep at a peak.
   const choices=quiet?['zoom','beam']:peak?['beam','led','crowd','zoom']:
     bpm>=148?['led','wipe','beam','zoom']:['zoom','crowd','led','beam'];
   const kind=choices.find(k=>!recent.includes(k))||choices.find(k=>k!==recent.at(-1));
   recent.push(kind);if(recent.length>2)recent.shift();
   return kind
 }
 function sync(){
   for(const id of ['pref-place','ldStage']){
     const menu=document.getElementById(id);
     if(!menu)continue;
     const name=job?.next?.place??job?.place??opts.place;
     if(menu.value!==name)menu.value=name;
     if(!job)menu.removeAttribute('aria-busy');
     else if(menu.getAttribute('aria-busy')!=='true')menu.setAttribute('aria-busy','true')
   }
 }
 function cancel(j){
   // A superseded replay must release its pending seek or stop as well.
   if(!j?.applied&&j?.options?.cancel)queueMicrotask(j.options.cancel)
 }
 function finish(){
   cancel(job);cancel(job?.next);
   clearTimeout(timeout);StageMesh.cancel();window.StageLibrary?.abort();job=null;cover=false;
   signal=null;
   if(zoom){zoom.canvas.width=0;zoom=null}
   sync();invalidate()
 }
 function watch(ms){
   clearTimeout(timeout);
   timeout=setTimeout(()=>{
     if(job?.phase==='building'||job?.phase==='restoring')stageOutput.failed('build-failed');
     else failed()
   },ms)
 }
 function unavailable(){
   if(job)finish();
   report(true)
 }
 function select(place,apply,options={}){
   if(!window.ready)return false;
   if(!Object.hasOwn(places,place)){
     notice('換場失敗，已返回原舞台。');cancel({options});return true
   }
   if(job){
     if(job.phase!=='loading'){
       // A build already owns the surface. Only the final request can
       // follow it; never release the curtain for a superseded scene.
       cancel(job.next);job.next={place,apply,options};return true
     }
     finish()
   }
   if(place===opts.place&&!options.force)return true;
   begin(place,apply,null,options);return true
 }
 function advance(j){
   const next=j.next;
   if(!next||next.place===j.place&&!next.options.force)return false;
   cancel(j);begin(next.place,next.apply,j,next.options);return true
 }
 function begin(place,apply,previous,options){
   const kind=previous?.kind??choose(place);
   const j=job={place,apply,kind,options,undo:previous?.undo,from:previous?.from??options.from??opts.place,phase:previous?'closed':'loading',
     start:previous?.start,clock:previous?.clock,
     duration:kind==='zoom'?510:kind==='wipe'?530:kind==='black'?380:Math.max(340,Math.min(490,49000/(track.audio?.bpm||100)))};
   queueMicrotask(sync);
   if(previous||kind==='cut')return prepare(j);
   watch(9000);
   const fx=motion[kind],until=performance.now()+800;
   try{if(fx)window.StageStinger?.prepare(fx)}
   catch(error){console.warn('Stage transition warmup',error)}
   // Keep playing the old set. A cold link must not consume the intro.
   function start(){
     if(job!==j)return;
     const now=performance.now();
     if(fx&&now<until&&window.StageStinger?.pending?.(fx))return requestAnimationFrame(start);
     j.phase='closing';j.start=now;j.ticket={};
     const rate=quickTweaks.steady?.48:1;
     if(fx)j.clock={kind:fx,at:(performance.timeOrigin||0)+now,rate,fps:window.StageQuality?.state.fps||60};
     invalidate()
   }
   queueMicrotask(start)
 }
 // Model scripts, GLB decoding and shader submission can each block on a
 // cold machine. Start them under the confirmed cover, before teardown.
 async function prepare(j){
   if(advance(j))return;
   j.ticket=null;j.acked=false;
   watch(9000);
   const phase=j.phase;
   try{stageOutput.warmBackdrop?.(j.place)}
   catch(error){console.warn('Stage backdrop warmup',error)}
   try{
     await StageMesh.load(j.place);
     if(job!==j||j.phase!==phase)return;
     await StageMesh.prepare(j.place);
     if(job!==j||j.phase!==phase)return;
     if(advance(j))return;
     build(j)
   }catch(error){if(job===j&&j.phase===phase)failed(error)}
 }
 function afterBuild(fn){
   if(job?.phase!=='building')return false;
   (job.commits??=[]).push(fn);return true
 }
 function build(j,restore=false){
   if(job!==j)return;
   if(restore)j.commits=null;
   j.phase=restore?'restoring':'building';
   j.ticket=null;j.acked=false;j.count=0;
   watch(9500);
   if(!restore)j.applied=true;
   try{j.apply(restore?j.from:j.place,restore,j)}
   catch(error){if(!failed(error))stageOutput.failed('build-failed',error)}
 }
 function failed(error){
   const j=job;if(!j)return false;
   if(error)console.warn('Live Stage venue',error);
   if(j.phase==='restoring'||j.phase==='rollback'){
     unavailable();notice('換場失敗，請重新開啟導播台。');return false
   }
   if(!j.undo&&j.phase==='closed'&&!j.ticket&&j.kind!=='cut'&&opts.place===j.from){
     // The old set is intact on a model load error. Warm it again and
     // reveal through the normal exit instead of snapping off the wipe.
     StageMesh.cancel();window.StageLibrary?.abort();
     j.phase='restoring';j.place=j.from;j.count=0;watch(9500);return true
   }
   if(!j.undo&&j.phase!=='building'&&opts.place===j.from){
     finish();notice('換場失敗，已返回原舞台。');return true
   }
   // Defer rollback out of the failing scene's call stack.
   clearTimeout(timeout);j.phase='rollback';j.place=j.from;
   setTimeout(()=>build(j,true),0);
   return true
 }
 // Wait for the actual opaque bitmap at the native programme receiver.
 // A rejected frame, a stale port or an ACK for a previous venue cannot
 // authorize taking down the live set. Local output also gets a paint.
 function acceptCover(ticket){
   const j=job;
   if(!ticket||j?.ticket!==ticket||j.acked)return;
   j.acked=true;
   if(j.phase==='closed')requestAnimationFrame(()=>{
     if(j===job&&j.phase==='closed'&&j.ticket===ticket)prepare(j)
   })
 }
 // An opaque camera probe alone says nothing about the next frame. Warm
 // the full programme (keys, wall, captions and all) behind the animation.
 // A missed cadence resets the run, without changing quality or frame rate.
 function settled(j){
   if(j.kind==='cut')return true;
   const now=performance.now(),step=1000/(window.StageQuality?.state.fps||60);
   const gap=now-j.last;
   // Steady low frame rates are valid. A single long stall must not set
   // the threshold for the next whole transition.
   const limit=Math.max(55,step*2.5,Math.min(160,(j.interval||0)*1.5));
   if(!cover||!j.count||gap>limit){
     j.count=0;j.since=now;j.ticket=null;j.acked=false
   }
   j.interval=gap;j.last=now;
   if(!cover||++j.count<4||now-j.since<60)return false;
   if(override())return true;
   if(!window.ObsSync?.needsCoverAck)return true;
   // Request a fresh receipt after warmup, not one from the initial wipe.
   j.ticket??={};
   return j.acked
 }
 function presented(){
   const j=job;if(!j)return;
   if(j.phase==='loading'){sync();return}
   if(j.phase==='closing'&&cover){
     j.phase='closed';
     if(override()||!window.ObsSync?.needsCoverAck)acceptCover(j.ticket);
   }else if((j.phase==='building'||j.phase==='restoring')&&!stageOutput.verifying){
     if(advance(j))return;
     if(!settled(j))return;
     clearTimeout(timeout);
     if(j.phase==='restoring')notice('換場失敗，已返回原舞台。');
     j.ticket=null;j.phase='opening';j.start=j.last=performance.now();
     syncControls();
     for(const fn of j.commits||[])fn();
     j.next=null;
     if(j.kind==='cut')return finish()
   }else if(j.phase==='opening'&&j.complete){
     const next=j.next;j.next=null;finish();
     if(next)select(next.place,next.apply,next.options);
     return
   }
   sync()
 }
 // The lens is sampled anew from *this* programme frame only. The
 // intermediate is never read during the hold, even if a build stalls.
 function defocus(c,u){
   if(u<=.012||u>=.99||quickTweaks.steady)return;
   const {width:w,height:h}=c.canvas;
   const small=zoom??=paper(384,216);
   const z=u*u*(3-2*u),width=Math.round(384-304*z),height=Math.round(width*9/16);
   small.globalCompositeOperation='copy';
   small.drawImage(c.canvas,0,0,width,height);
   c.save();c.resetTransform();
   // Grow the circle of confusion and streak the live highlights in the
   // direction of travel. Taps share one downsampled image for this frame.
   for(let i=0;i<3;i++){
     const scale=1+z*(.19+.18*i);
     c.globalAlpha=i===0?Math.min(1,z*2.4):z/(i+1);
     c.drawImage(small.canvas,1,1,width-2,height-2,w*(1-scale)*.5,h*(1-scale)*.45,w*scale,h*scale)
   }
   c.restore()
 }
 // A camera move is fully seekable. Scrubbing back through 50% swaps
 // the underlying camera only inside a short, completely opaque interval.
 function paintSwitch(c,kind,u){
   const stinger=window.StageStinger;
   if(quickTweaks.lessFx||!stinger?.has(kind))return false;
   const close=Math.min(1,u/.44),open=Math.max(0,(u-.56)/.44);
   if(kind==='venueZoom'||kind==='venueLed')defocus(c,close-open);
   return stinger.draw(c,kind,close,open,u*(quickTweaks.steady?.65:1.45))
 }
 function paint(c){
   cover=false;signal=null;
   const j=job;if(!j||j.phase==='loading'||j.kind==='cut')return;
   const now=performance.now();
   // A late first post-warmup frame must not skip straight past the reveal.
   if(j.phase==='opening'){
     j.start+=Math.max(0,now-j.last-50);j.last=now
   }
   const p=Math.min(1,Math.max(0,(now-j.start)/j.duration));
   const closing=j.phase==='closing',opening=j.phase==='opening';
   const strength=closing?p:opening?1-p:1;
   if(opening&&p===1)j.complete=true;
   // FTB is applied downstream of this pass. A pressed button alone
   // says nothing about the opacity of the outgoing programme.
   if(!strength||closing&&fadingToBlack())return;
   cover=strength>=1;
   if(override())return;
   const k=strength*strength*(3-2*strength);
   const clock=j.clock,stinger=window.StageStinger;
   if(clock&&stinger?.has(clock.kind)){
     if(j.kind==='zoom'||j.kind==='led')defocus(c,k);
     const secs=((performance.timeOrigin||0)-clock.at+now)*.001*clock.rate;
     if(stinger.draw(c,clock.kind,closing?p:1,opening?p:0,secs)){
       signal=clock;
       caption(c,k);
       return
     }
   }
   // Intentional quiet fade, or the graphics context is unavailable.
   c.save();c.resetTransform();c.globalAlpha=k;
   c.fillStyle='#000';c.fillRect(0,0,c.canvas.width,c.canvas.height);c.restore();
   caption(c,k)
 }
 // One subtitle layer for closing, loading and opening. No stale foreground
 // art or downstream video can pop back on the first frame of a new set.
 function caption(c,k){
   if(opts.lyrics&&!track.musicOnly&&opts.lyricLayout!=='art'&&!stageLyricsHidden()&&!window.TalkCamera?.active&&
      !audio.ended&&window.StageHost?.hasTrack!==false&&window.StageHost?.hasCurrentSource!==false&&
      artLevel(2,0)&&artLevel(5,0)){
     typeset(audio.currentTime,{side:false},dskBuffer,'single',{type:'sub'});
     pasteLayer(c,dskBuffer.canvas,layers.fx[5],k*artLevel(5,0)*artLevel(2,0))
   }
 }
 function hold(c){
   if(!job||!['closed','building','rollback','restoring'].includes(job.phase))return false;
   signal=null;
   if(window.TalkCamera?.glass||bus.frozen)return false;
   if(bus.fade>=1){
     c.save();c.fillStyle='#000';c.fillRect(0,0,c.canvas.width,c.canvas.height);c.restore();return true
   }
   if(job.kind==='cut')return false;
   paint(c);
   return true
 }
 return Object.freeze({get style(){return style},setStyle,select,afterBuild,failed,paint,hold,presented,acceptCover,unavailable,recovered:()=>report(false),
   isMotion:id=>animated.has(id),paintSwitch,
   get coverTicket(){return cover&&!override()?job?.ticket:null},
   get active(){return !!job},
   get between(){return job?.phase==='closed'||job?.phase==='rollback'},
   get staging(){return job?.phase==='building'||job?.phase==='restoring'},
   get coveredBuild(){return cover&&job?.kind!=='cut'&&!override()&&
     (job?.phase==='building'||job?.phase==='restoring')},
   // Never composite an independent motion over downstream black.
   get motion(){return !override()&&!bus.fade&&!bus.ftb?signal:null},
   get opaque(){return cover&&!!signal&&!override()&&!bus.fade&&!bus.ftb}})
})();
