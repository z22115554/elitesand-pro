'use strict';
// The stage and clock are shared. Each camera is rendered through its own perspective.
// A key pass renders just the alpha-bearing subject into a transparent framebuffer.
function screen(id,w=W,h=H){
 const node=$(id);node.width=w;node.height=h;return node.getContext('2d')
}
const pg=screen('pg'),pvw=screen('pv'),viewer=screen('viewer'),A=paper(W,H),B=paper(W,H),matte=paper(W,H),keyFill=paper(W,H),cleanFeed=paper(W,H),mixScratch=paper(W,H);
const smallFeeds=[];
// Soften only the scenery behind a second face. Never crop the performer.
const softStage=paper(48,27),faceBackdrop=paper(W,H);
function easeKeyBackdrop(composite,x,y,h,opacity){
 const c=faceBackdrop,r=H*clamp(.38/h,.29,.68);
 blit(softStage,composite.canvas);blit(c,softStage.canvas);
 c.save();c.globalAlpha=world.scene==='lumen'?.48:.2;
 c.fillStyle='#0a1021';c.fillRect(0,0,W,H);c.globalAlpha=1;
 c.globalCompositeOperation='destination-in';
 const g=c.createRadialGradient(x,y,r*.12,x,y,r);
 g.addColorStop(0,'#000');g.addColorStop(.5,'#000c');g.addColorStop(1,'#0000');
 c.fillStyle=g;c.fillRect(0,0,W,H);c.restore();
 composite.save();composite.globalAlpha=clamp(opacity/100/.28)*.93;
 composite.drawImage(c.canvas,0,0);composite.restore();
 const pool=composite.createRadialGradient(x,y,H*.04,x,y,H*.56);
 pool.addColorStop(0,'#0406147a');pool.addColorStop(.55,'#0607183c');pool.addColorStop(1,'#09081f00');
 composite.globalAlpha=clamp(opacity/42)*(h>2.3?.42:.82);composite.fillStyle=pool;
 composite.fillRect(0,0,W,H)
}
let thumbsNext=0;
function blit(out,el,clear=true){
 const {width,height}=out.canvas;
 if(clear)out.clearRect(0,0,width,height);
 out.drawImage(el,0,0,width,height)
}
let previewWidth=Infinity;
if(typeof ResizeObserver==='function'){
 new ResizeObserver(entries=>{previewWidth=entries[0].contentRect.width||Infinity}).observe(pvw.canvas)
}
function feedCamera(t,p,out,key=false,span=null,monitorOnly=false){
 const small=monitorOnly&&!key&&!span&&W>=1280&&typeof stageOutput?.monitorSurface==='function'&&
   (out!==B||previewWidth*(window.devicePixelRatio||1)<=W/2)&&!isLite?stageOutput.monitorSurface():null;
 if(p.reveal!=null&&!key){
   const level=player.material.opacity;
   try{player.material.opacity=p.reveal;render(t,p,key,span,small)}finally{player.material.opacity=level}
 }else render(t,p,key,span,small);
 if(small){
   const {width,height}=out.canvas;
   out.clearRect(0,0,width,height);
   out.drawImage(canvas,0,0,small.width,small.height,0,0,width,height)
 }else blit(out,canvas);
 if(!key)wash(out,p,t)
}
const wipeSkew=H*Math.tan(22*rad);
function wipePose(p,f,incoming){
 // Move the optical centre just far enough to clear the diagonal. This
 // keeps a close-up and a full shot from splicing into a single body.
 if(p.emptyStage)return p;
 const edge=wipeEdge(f)+(incoming?0:wipeSkew);
 const sign=incoming?-1:1;
 const margin=Math.min(.34,.282/p.h+.017);
 const delta=margin+sign*(edge/W-(1+p.x)*.5);
 const shift=delta<-.08?0:delta>.08?delta:(delta+.08)**2/.32;
 return {...p,x:p.x+sign*2*shift}
}
function mixCameras(c,effect,f,postDip=false){
 c.save();
 const motion=f>0&&globalThis.VenueChange?.isMotion?.(effect);
 blit(c,(motion?f>=.5:cutToNext(effect,f))?B.canvas:A.canvas);
 if(motion&&f<1){
   if(!window.VenueChange.paintSwitch(c,effect,f)){
     // A reduced-effects desk or unavailable WebGL still dissolves to B.
     blit(c,A.canvas);c.globalAlpha=f;blit(c,B.canvas,false)
   }
 }else if(f>0){
   if(effect==='glyph'){
     blit(matte,B.canvas);
     matte.save();matte.globalCompositeOperation='destination-in';
     glyphMask(f);matte.drawImage(maskFill.canvas,0,0);
     matte.restore();blit(c,matte.canvas,false)
   }
   if(effect==='mix'){c.globalAlpha=f;blit(c,B.canvas,false)}
   if(effect==='dip'&&!postDip){
     c.globalAlpha=1-Math.abs(2*f-1);c.fillStyle='#000';c.fillRect(0,0,W,H)
   }
   if(effect==='wipe'){
     const skew=wipeSkew,x=wipeEdge(f);
     c.save();
     c.beginPath();c.moveTo(0,0);c.lineTo(x+skew,0);c.lineTo(x,H);c.lineTo(0,H);c.closePath();
     c.clip();blit(c,B.canvas,false);c.restore();
     c.beginPath();c.moveTo(x+skew,0);c.lineTo(x,H);
     c.lineWidth=3;c.strokeStyle='#fff';c.stroke()
   }
   if(effect==='dve'){
     const w=W*f,h=H*f;
     c.fillStyle='#efebe0';c.fillRect(W-w-2,(H-h)*.5-2,w+4,h+4);
     c.drawImage(B.canvas,W-w,(H-h)*.5,w,h)
   }
 }
 c.restore()
}
// The flash changes cameras at its peak, the dip just after its midpoint.
function cutToNext(effect,f){
 return effect==='flash'&&f>=.45||effect==='dip'&&f>.5
}
function wipeEdge(f){return mix(-wipeSkew-3,W+3,f)}
function drawSplit1x3(t,shot,out,base,clock=t){
 const colW=Math.floor(W/3),sx=Math.floor((W-colW)/2);
 const splitRigs=shot.splitRigs;
 if(!Array.isArray(splitRigs)||splitRigs.length<3)return false;
 out.save();
 out.fillStyle='#10100e';
 out.fillRect(0,0,W,H);
 try{
   for(let col=0;col<3;col++){
     const rig=splitRigs[col];
     const p=poseFor(rig,clock,base);
     // Same live input and timestamp in all three cameras, including the wings.
     render(t,p,false,[sx,sx+colW]);
     const dx=col===2?colW*2:col*colW;
     const dw=col===2?W-colW*2:colW;
     out.drawImage(canvas,sx,0,colW,H,dx,0,dw,H);
   }
 }finally{
   out.restore()
 }
 // Broadcast 1x3 hairline dividers (warm-black + subtle amber end ticks)
 out.save();
 out.fillStyle='#141412';
 out.fillRect(colW-2,0,4,H);
 out.fillRect(colW*2-2,0,4,H);
 out.fillStyle='rgba(233,185,73,0.42)';
 out.fillRect(colW-1,14,2,28);
 out.fillRect(colW-1,H-42,2,28);
 out.fillRect(colW*2-1,14,2,28);
 out.fillRect(colW*2-1,H-42,2,28);
 out.restore();
 return true
}
// The two real lenses see the same out-of-focus grip stand. Swap the
// picture behind its opaque centre, upstream of the on-air lyrics and keys.
function studioObjectWipe(t,base,program){
 if(opts.autoCut!=='style'||quickTweaks.lessFx||bus.locked||dispatch.next||bus.run)return false;
 const index=atShot(t);
 const incoming=t-plan[index].start<.33;
 const j=incoming?index:index+1;
 const prev=plan[j-1],next=plan[j];
 if(!prev||!next||prev.section===next.section||prev.length||Math.abs(t-next.start)>=.33)return false;
 if(!prev.rig.studioPortrait||!next.rig.studioPortrait)return false;
 // A saved automatic boundary carries its own wipe through the two CAM pins.
 if(!prev.cueEdit?.direction?.studioWipe&&(prev.cueEdit?.transition||prev.cueEdit?.locked||
    next.cueEdit?.locked||prev.cueEdit?.cam!=null||next.cueEdit?.cam!=null))return false;
 const alternative=poseFor(incoming?prev.rig:next.rig,t,base);
 const p=(t-next.start+.33)/.66;
 const forward=j%2===1;
 const x=.5+(forward?1:-1)*(p-.5)*1.64;
 drawStandWipe(t,program,alternative,x,incoming===forward);
 return true
}
function drawStandWipe(t,program,alternative,x,right,out=A,other=B){
 const split=Math.round(W*clamp(x));
 const leftPart=[0,split],rightPart=[split,W];
 feedCamera(t,{...program,studioWipeX:x},out,false,right?leftPart:rightPart);
 feedCamera(t,{...alternative,studioWipeX:x},other,false,right?rightPart:leftPart);
 out.save();out.beginPath();
 if(right)out.rect(split,0,W-split,H);
 else out.rect(0,0,split,H);
 out.clip();out.drawImage(other.canvas,0,0);out.restore()
}
// Build a paired motion upstream of the ordinary buses. B is free until
// the preview pass below and the two images share one set of lyrics.
function drawCameraPair(t,base,pgm,pair,clock=t,out=A,other=B){
 if(!pair||clock<pair.from||clock>=pair.to)return false;
 const pose=poseFor(pair.rig,clock,base);
 const next=out===viewer?pose:FlyDesk.adjust(pose,out===A?FlyDesk.state.program:FlyDesk.state.preview);
 if(pair.wipe)drawStandWipe(t,pgm,next,.5+((clock-pair.from)/(pair.to-pair.from)-.5)*1.64,false,out,other);
 else{
   feedCamera(t,pgm,out);feedCamera(t,next,other);
   out.save();out.globalAlpha=smooth(pair.from,pair.to,clock);blit(out,other.canvas,false);out.restore()
 }
 return true
}
// The auxiliary surface is reused by the final mix only after preview has
// finished. Keep the program image intact when previewing a whole sequence.
function previewTake(t,move,base,out,pose=poseFor(move.shot.rig,move.time,base)){
 if(move.splitRigs)return drawSplit1x3(t,move.shot,out,base,move.time);
 if(drawCameraPair(t,base,pose,move.pair,move.time,out,matte))return;
 feedCamera(t,pose,out);
 if(move.key&&move.keyRig){
   const p=poseFor(move.keyRig,move.time,base);
   if(!pairClear(pose,p))return;
   feedCamera(t,p,matte,true);
   out.save();out.globalAlpha=(move.opacity??opts.opacity)/100;
   if(move.blend==='screen')out.globalCompositeOperation='screen';
   blit(out,matte.canvas,false);out.restore()
 }
}
// Only the confidence monitors are sampled at a slower rate. Never cache
// B across frames as a source for the programme, including same-camera cuts.
const monitors={stamp:'',due:0,thumb:0,queue:[],frame:null,ui:true};
if(program60)for(const name of ['input','change','click','keydown']){
 document.addEventListener(name,()=>{monitors.due=0;monitors.ui=true},true)
}
function previewDue(now,index,t){
 const {pending,preview,program}=FlyDesk.state;
 const stamp=[index,bus.mode,bus.pg,bus.pv,bus.key,bus.autoKey>0,bus.level>0,!!bus.run,
   bus.frozen,bus.locked,layers.auxPG,layers.auxPV,layers.preview,layers.lever,layers.me.level,
   layers.fx.map(f=>f.value>0).join(''),pending?.slot,!!preview,!!program,audio.paused,
   rescueBust.active,document.body.classList.contains('ldOpen')].join('/');
 const last=monitors.frame;
 const changed=stamp!==monitors.stamp;
 // The loop clears ui before redraw. A zero deadline still identifies an
 // operator request. Leave the old stamp intact until PVW actually runs.
 if(program60&&last&&thumbTime>=0&&!bus.run&&!bus.level&&!layerMoving&&!audio.paused&&
    !monitors.ui&&monitors.due>0&&window.ObsSync?.deferPreview?.(now,index,changed))return false;
 const urgent=thumbTime<0||changed||!last||Math.abs(t-last.t)>.16;
 monitors.stamp=stamp;
 if(!urgent&&now<monitors.due&&bus.level===0&&!bus.run&&!layerMoving)return false;
 monitors.due=now+1/16;
 return true
}
function thumbnailVisible(){
 return !document.body.classList.contains('ldOpen')||!!extMonitors.mv?.cams.length
}
function oneThumbnail(now,idle=false){
 if(program60&&window.ObsSync?.deferThumbnail?.(now))return;
 const frame=monitors.frame;
 if(!frame||view!=='pro'||!thumbnailVisible()||bus.run||bus.level||layerMoving||document.hidden)return;
 if(!idle&&nowSec()-now>.009&&now-monitors.thumb<.25)return;
 if(!monitors.queue.length){
   if(idle||now<monitors.thumb)return;
   monitors.queue=channels.filter(i=>i!==bus.pg&&i!==bus.pv)
 }
 const i=monitors.queue.shift();
 if(i==null||!frame.poses[i]||!smallFeeds[i]||i===bus.pg||i===bus.pv)return;
 const cue=singerLighting.cue;
 feedCamera(frame.t,frame.poses[i],smallFeeds[i],false,null,true);markMonitorThumb(smallFeeds[i]);
 singerLighting.cue=cue;
 monitors.thumb=now+.18
}
function idleMonitor(now){
 if(monitors.queue.length&&view==='pro'&&!openEd()&&!bus.level&&!bus.run&&!layerMoving){
   oneThumbnail(now,true);
   if(extMonitors.mv)syncExternalMonitors()
 }
}
function refreshMonitors(t,now,poses,pgm,next,preview,gotB){
 const reset=thumbTime<0||!monitors.frame;
 const visible=thumbnailVisible();
 monitors.frame={t,poses};
 if(reset||!visible)monitors.queue=visible?channels.filter(i=>i!==bus.pg&&i!==bus.pv):[];
 thumbTime=now;
 if(preview){
   drawPreview(t,poses,pgm,next);
   if(visible){
     blit(smallFeeds[bus.pg],A.canvas);markMonitorThumb(smallFeeds[bus.pg]);
     if(gotB&&bus.pg!==bus.pv){blit(smallFeeds[bus.pv],B.canvas);markMonitorThumb(smallFeeds[bus.pv])}
   }
   syncExternalMonitors()
 }else if(reset||now>=monitors.thumb)oneThumbnail(now)
}
// A frozen picture may carry a title on the LED wall. Take one new frame when
// the lyrics are hidden, then hold that one.
let refreeze=false;
window.addEventListener?.('stage-lyrics',()=>{
 refreeze=bus.frozen&&window.StageHost.lyricsHidden;invalidate()
});
function redraw(t,now,still=null){
 // Only replace PGM. A preflight render must still show the upcoming real shot.
 const talk=!still&&window.TalkCamera?.active;
 if(!still)window.TalkCamera?.hold?.(pg.canvas);
 // A safety insert overrides the final camera without editing AUTO, a replay,
 // the operator's camera bank or its timing. A deliberate away wipe still wins.
 const safety=!still&&window.StageSafety?.rig(t);
 const covered=!!safety&&window.StageSafety.covering();
 const rescue=safety||(talk?window.TalkCamera.rig:typeof rescueBust!=='undefined'&&rescueBust.active&&rescueBust.rig);
 // A recorded AUTO mix owns its recorded bus instead of running follow()
 // again. It still needs the original split, dip and preview-camera rules.
 const replay=typeof session!=='undefined'?session.play:null,replayAuto=!still&&replay?.auto;
 const index=atShot(t),slot=replayAuto?replay.slot:index,shot=plan[slot];
 const move=window.ProCamera?.begin(shot,t,rescue,still);
 const following=plan[slot+1];
 const incoming=window.ProCamera?.incoming(following,t);
 const sameCam=(bus.mode==='auto'||replayAuto)&&!bus.locked&&!dispatch.next&&shot.length&&following?.id===shot.id;
 const pvShot=incoming?.shot||(sameCam?following:null);
 const activeShot=move?.shot||shot;
 // Intro lighting opens on the performer. Never fade the subject out separately.
 player.material.opacity=1;
 const base=camera(t),poses=channels.map(i=>poseFor(programRig(i,t),t,base));
 const pgPose=move?poseFor(activeShot.rig,move.time??t,base):poses[bus.pg];
 const pvPose=pvShot?poseFor(pvShot.rig,incoming?.time??t,base):poses[bus.pv];
 const primary=rescue?poseFor(rescue,t,base):FlyDesk.adjust(pgPose,FlyDesk.state.program);
 const pgm=still?primary:window.StageCutaway?.match(primary,covered)??primary,next=FlyDesk.preview(pvPose,t,base),pro=view==='pro'&&!still;
 const manual=bus.mode!=='auto'&&!replayAuto,level=rescue||move?.live&&!manual?0:mixLevel(),source=manual?opts.keySrc:bus.autoSrc;
 const monitor=pro&&(!program60||previewDue(now,index,t));
 const auxOnly=layers.auxPV==='me'||layers.auxPV==='still'&&hasStill;
 const standby=layers.preview==='raw'||layers.preview==='full'||layers.preview==='rehearse'||
   layers.preview==='still'&&!hasStill||layers.preview==='next'&&(bus.mode!=='auto'||!previewShot||dispatch.next);
 const composite=program60&&!still&&!bus.frozen&&!window.StageCutaway?.needsCopy?cleanFeed:mixScratch;
 const customKey=manual&&(layers.fx[0].src==='media'||layers.fx[0].pin);
 const keyPose=move?.key&&move.keyRig?poseFor(move.keyRig,move.time,base):poses[source];
 const keyed=rescue||customKey||pgm.emptyStage||move&&(activeShot.emptyStage||activeShot.split1x3||move.pair||activeShot.rig.defocus)?0:
   move?.key&&move.keyRig?+pairClear(pgm,keyPose):!poses[source]||poses[source].emptyStage?0:
   (manual?opacityOf(0):bus.autoKey&&pairClear(pgm,keyPose)?bus.autoKey:0);
 const keyAlpha=move?.opacity??(manual?opts.opacity:activeShot?.cueEdit?.opacity??opts.opacity);
 const muteTalk=talk&&(window.TalkCamera.settings.hideLyrics||window.TalkCamera.away!=='off');
 const muteUnloaded=!still&&window.StageHost?.active&&window.StageHost.hasTrack===false;
 // Don't submit the lyric animation or build full-frame artwork for a silent chat.
 frameLook=muteTalk?{shot:activeShot,i:index,active:false,time:t}:
   planFrame(t,level>.5?next:pgm,keyAlpha?keyed:0,keyPose,move?.shot);
 const useSplit1x3=!pgm.emptyStage&&!rescue&&(!manual||move)&&!keyed&&activeShot?.split1x3&&Array.isArray(activeShot.splitRigs);
 // Keep singer's face completely unobstructed by kinetic lyrics during Rescue Bust and 1x3 Tri-Split (clean bottom subtitle only).
 const directed=(!manual&&!bus.locked||move)&&!rescue&&!bus.frozen;
 const wipe=level>0&&bus.transition==='wipe';
 const dip=level>0&&bus.transition==='dip';
 const stinger=level>0&&window.VenueChange?.isMotion?.(bus.transition);
 if(talk)frameLook={...frameLook,talk:true,chat:window.TalkCamera.lightClock||0,unlit:window.TalkCamera.settings.light==='off',type:opts.lyricLayout==='art'?'side':'sub',
   spatial:false,glyph:false,light:'venue',intensity:1,wall:'off',wc:'off',atmosphere:'off',manualAir:false};
 else if(pgm.bodyDetail&&opts.lyricLayout!=='art'&&!frameLook.editedLine&&!talk)
   frameLook={...frameLook,type:'sub',spatial:false,glyph:false};
 else if(rescue||useSplit1x3||wipe||stinger||pgm.eyeDetail||level>0&&next.eyeDetail||directed&&['mirrorFloor','coldOpen','crashPush','eyePush','beamOnly','linkedMotion','houseView'].includes(activeShot?.specialMove))
   frameLook={...frameLook,type:'sub',spatial:false,glyph:false};
 // Keep the scene's camera and lighting intent but omit the departed song
 // from the foreground and any stage surfaces carrying the same lyrics.
 if(muteUnloaded)frameLook={...frameLook,active:false,spatial:false,glyph:false};
 if(covered)frameLook=window.StageCutaway.look(frameLook,window.StageSafety.currentShot());
 // A flash or a dip shows one whole camera at a time. In the basic automatic
 // view no monitor or M/E bus needs the hidden side. Keep the original level
 // for the light veil, lyrics and downstream keys, even at the cut itself.
 const simpleTransition=program60&&level>0&&!pro&&!manual&&!still&&
   !move&&!useSplit1x3&&!pvShot?.split1x3&&!frameLook.glyph&&!FlyDesk.state.pending;
 const oneSide=simpleTransition&&(dip||bus.transition==='flash');
 // Scene recovery probes A before compositing. It must see a full frame
 // even if the last sliver of this wipe misses every probe location.
 const edge=simpleTransition&&wipe&&!stageOutput.verifying?wipeEdge(level):null;
 const stripA=edge!==null&&edge>0?[Math.min(W,Math.floor(edge)),W]:null;
 const stripB=edge!==null&&edge+wipeSkew<W?[0,Math.max(0,Math.ceil(edge+wipeSkew))]:null;
 const needsB=program60?(!oneSide&&level>0)||monitor&&(standby||thumbnailVisible()):pro||(!rescue&&bus.level>0);
 const holdLyrics=muteTalk||muteUnloaded||directed&&(activeShot?.specialMove==='beamOnly'||
   wipe&&track.phrases.some(p=>p.start>t&&p.start<=t+.16));
 if(!rescue&&!holdLyrics&&!talk&&!wipe&&!stinger&&!useSplit1x3){
   const shot=replay?.shot||frameLook.shot;
   const patch=globalThis.ProShow?.read?.(shot,t),route=patch?.screenLyrics;
   const lensPass=pgm.take?.concertLens==='lyricPass';
   const follow=lensPass&&frameLook.fc==='auto'&&frameLook.wc==='auto'&&!shot?.cueEdit?.locked;
   if(route==='lyricPass'||!route&&follow){
     // The automatic lens uses its fitted clock. Other cameras can hand a
     // bounded interval of their shot to the screens from the same desk.
     if(!frameLook.hasKey&&!frameLook.glyph&&!frameLook.editedLine&&!quickTweaks.lessFx&&opts.fx&&!stageLyricsHidden()){
       const u=lensPass?phase(pgm.take,t):clamp((t-shot.start)/Math.max(.01,shot.end-shot.start));
       const open=u>=(patch?.passIn??.26)&&u<(patch?.passOut??.71)&&pgm.h>=2.55&&Math.abs(pgm.yaw)<.59;
       const screen=showHasWall?'centre':opts.led&&stageProfile().sides?'wings':'front';
       SideScreens.direct(frameLook,open?screen:'front')
     }
   }else if(route||directed&&shot?.rig?.arenaSweep)SideScreens.direct(frameLook,route);
 }
 if(program60&&!still&&!holdLyrics){
   // A fully covered verification frame is never aired. The bridge paints
   // its own subtitle and the next live frame prepares the current artwork.
   if(!(stageOutput.verifying&&window.VenueChange?.coveredBuild))prepareDSK(t,level>.5?next:pgm,frameLook)
 }
 updateWall(t,poses);
 updateScreens(t,poses,Math.max(keyed*clamp(keyAlpha/24),['live','feed'].includes(frameLook.wall)?1:0),
   (directed||frameLook.emptyStage)&&!holdLyrics&&!talk?(level>.5?next:pgm):null);
 stageShow(t,poses,pgm,keyed);
 globalThis.ViewCameras?.programPass?.(!still,!still);
 if(oneSide){
   feedCamera(t,cutToNext(bus.transition,level)?next:pgm,A)
 }else if(useSplit1x3){
   drawSplit1x3(t,activeShot,A,base,move?.time??t);
 }else if(move){
   if(!drawCameraPair(t,base,pgm,move.pair,move.time??t))feedCamera(t,wipe?wipePose(pgm,level,false):pgm,A)
 }else if(world.scene!=='studio'||incoming||manual||rescue||level||keyed||!studioObjectWipe(t,base,pgm)){
   feedCamera(t,wipe?wipePose(pgm,level,false):pgm,A,false,stripA);
 }
 globalThis.ViewCameras?.programPass?.(false);
 if(!still&&!stageOutput.accept(A.canvas))return false;
 if(needsB&&(!program60||!auxOnly||!pro&&!manual)){
   globalThis.ViewCameras?.programPass?.(!still&&level>0);
   const original=frameLook,pending=FlyDesk.state.pending;
   if(pending&&!talk){
     const light=pending.settings.light==='auto'?original.light:pending.settings.light;
     frameLook={...original,light,intensity:lightAtTime(t,activeShot,atShot(t),light)}
   }
   if(program60&&manual&&pgm===next&&!pending&&!wipe&&!move&&!useSplit1x3)blit(B,A.canvas);
   else if(!pending&&incoming&&(incoming.pair||incoming.key||incoming.splitRigs))previewTake(t,incoming,base,B,next);
   else if(!pending&&pvShot?.split1x3)drawSplit1x3(t,pvShot,B,base);
   else{
     // Only the local raw preview at rest can use the small raster. Re-render
     // B at programme size from the first transition frame, even on a cut.
     const localPV=program60&&pro&&!still&&monitor&&!level&&!bus.run&&!bus.level&&!layerMoving&&
       !pending&&!move&&!incoming&&!auxOnly&&!layers.auxPG&&layers.preview==='raw'&&
       !extMonitors.pvw&&!extMonitors.mv&&!stageOutput.verifying;
     feedCamera(t,wipe?wipePose(next,level,true):next,B,false,stripB,localPV)
   }
   frameLook=original;
   globalThis.ViewCameras?.programPass?.(false)
 }
 // Keep a requested rescue shot on air over M/E without changing the selected bus.
 if(pro||manual)routeSubmix(t,poses,monitor,needsB,talk||(!still&&rescue&&layers.auxPG==='me'));
 if(needsB)FlyDesk.memoryFeed(t,poses);
 mixCameras(composite,frameLook.glyph?'glyph':bus.transition,oneSide?0:level,dip);
 if(keyed>0&&keyAlpha>0){
   const p=move?.key?keyPose:poses[source];
   globalThis.ViewCameras?.programPass?.(!still);
   feedCamera(t,p,keyFill,true);
   globalThis.ViewCameras?.programPass?.(false);
   composite.save();
   // Subtle contrast vignette behind the bust so bright stage lamps don't wash out the face.
   if(bus.pg!==source && Math.abs(pgm.x-p.x)>.53){
     const x=(1+p.x)*W*.5, y=H*clamp(.5-(1.78-p.y)/p.h,.19,.61);
     easeKeyBackdrop(composite,x,y,p.h,keyed*keyAlpha);
   }
   shadeKey(p,frameLook.blend);
   // Half-body framing comes from true camera optics, never a leg-erasing gradient mask.
   if(frameLook.blend==='screen')composite.globalCompositeOperation='screen';
   FlyDesk.overlay(composite,keyFill.canvas,manual?FlyDesk.staged(0,bus.level):{x:0,y:0,scale:100},keyed*keyAlpha/100*(FlyDesk.state.pending?1-level:1));
   composite.restore()
 }
 if(!rescue){
   if(customKey)FlyDesk.paint(composite,0,FlyDesk.staged(0,bus.level),t,poses,artLevel(0,bus.level)*(FlyDesk.state.pending?1-level:1));
   if(FlyDesk.state.pending)FlyDesk.paint(composite,1,layers.fx[1],t,poses,artLevel(1,bus.level)*(1-level));
   else paintLayers(composite,t,poses,bus.level)
 }
 // The last fraction of the rack falls to black after captions, on both
 // program and offline output. Leave manual FTB and the clean feed untouched.
 const tailEnd=move?.end??activeShot.end;
 const tail=directed&&activeShot?.rig.defocus?smooth(tailEnd-.29,tailEnd-.035,move?.time??t):0;
 // In auto, dip to a readable silhouette. Explicit dips and FTB stay full black.
 const autoTransition=directed&&!manual&&!move&&!shot.cueEdit?.transition&&opts.autoCut==='style';
 const black=dip?smooth(0,.4,Math.min(level,1-level))*(autoTransition?.56:1):tail;
 const fadeOutput=(ctx,opacity)=>{
   if(!opacity)return;
   ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);ctx.restore()
 };
 if(still){
    blit(still,composite.canvas);
    if(!holdLyrics)drawDSK(still,t,pgm,0,frameLook);
    fadeOutput(still,black);return
 }
 window.StageCutaway?.mixFeed(composite,cleanFeed.canvas,covered);
 if((!bus.frozen||refreeze||covered)&&composite!==cleanFeed)blit(cleanFeed,composite.canvas);
 refreeze=false;
 blit(pg,cleanFeed.canvas);
 // Keep the lyrics above the optical flash and the insert bus.
 if(bus.transition==='flash'&&level>0){
   const peak=level<.45?smooth(0,.45,level):1-smooth(.45,1,level);
   pg.save();
   const glow=pg.createRadialGradient(W*.5,H*.42,H*.04,W*.5,H*.42,W*.82);
   glow.addColorStop(0,'rgba(255,253,244,0.98)');
   glow.addColorStop(.55,'rgba(255,245,222,0.88)');
   glow.addColorStop(1,'rgba(246,232,202,0.72)');
   pg.globalAlpha=clamp(peak*(autoTransition?.55:.92));
   pg.fillStyle=glow;
   pg.fillRect(0,0,W,H);
   pg.restore()
 }
 const lyrics=opts.lyrics;
 try{
   if(holdLyrics)opts.lyrics=false;
   if(covered){if(!holdLyrics)drawDSK(pg,t,pgm,0,frameLook)}
   else FlyDesk.output(pg,t,poses,level>.5?next:pgm,frameLook,talk?0:bus.level)
 }finally{if(holdLyrics)opts.lyrics=lyrics}
 window.VenueChange?.paint(pg);
 // Chat and scene changes take the captions with them. Emergency black stays on top.
 window.TalkCamera?.paint?.(pg);
 fadeOutput(pg,Math.max(bus.fade,black));
 if(program60){
   if(pro)refreshMonitors(t,now,poses,pgm,next,monitor,needsB);
   else monitors.frame=null
 }else if(pro){
   drawPreview(t,poses,pgm,next);
   blit(smallFeeds[bus.pg],A.canvas);
   if(bus.pv!==bus.pg)blit(smallFeeds[bus.pv],B.canvas);
   if(thumbTime<0){
     for(const c of channels)if(c!==bus.pg&&c!==bus.pv)feedCamera(t,poses[c],smallFeeds[c]);
     thumbTime=now
   }else if(now-thumbTime>Math.max(dispatch.fps&&dispatch.fps<20?.23:.046,.56/channels.length)){
     let c=thumbsNext++%channels.length;
     while(c===bus.pg||c===bus.pv)c=thumbsNext++%channels.length;
     feedCamera(t,poses[c],smallFeeds[c]);thumbTime=now
   }
   syncExternalMonitors()
 }
}
const maskFill=paper(W,H);
function glyphMask(f){
 const c=maskFill,g=frameLook.focus||'光';
 c.clearRect(0,0,W,H);c.save();c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
 c.font='900 '+H+'px "Noto Serif CJK TC",serif';
 c.translate(W*.5,H*.5);const size=.04+f*f*6.7;c.scale(size,size);
 c.fillText(g,0,.04*H,1.5*W);c.restore();
 c.save();c.globalAlpha=smooth(.32,.95,f);c.fillStyle='white';c.fillRect(0,0,W,H);c.restore()
}
function shadeKey(p,blend){
 const c=keyFill,x=(.5+p.x*.5)*W;
 c.save();
 if(blend==='mist'){
    c.globalCompositeOperation='destination-in';
    const g=c.createRadialGradient(x,H*.34,.18*H,x,H*.34,H*.64);
    g.addColorStop(0,'white');g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(0,0,W,H)
 }else if(blend==='duo'){
    c.globalCompositeOperation='source-atop';c.globalAlpha=.47;
    const g=c.createLinearGradient(x-H*.34,0,x+H*.34,H);
    g.addColorStop(0,'#72e2ff');g.addColorStop(1,'#bc74ff');c.fillStyle=g;c.fillRect(0,0,W,H)
 }
 c.restore()
}
