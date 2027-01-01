'use strict';
const audio=globalThis.StageHost?.audio||$('audio'),copy=x=>JSON.parse(JSON.stringify(x)),nowSec=()=>performance.now()/1000;
const styles={
 auto:{title:'自動（依歌曲）',pace:.88,rate:.64,fx:1,transition:'cut',seconds:.8,weights:[4,4,3,3,2,2]},
 concert:{title:'大型演唱會',pace:1,rate:.64,fx:2,transition:'cut',seconds:.8,weights:[4,3,2,4,3,3]},
 studio:{title:'電視音番',pace:.88,rate:.64,fx:1,transition:'cut',seconds:.8,weights:[3,6,4,2,1,1]},
 ballad:{title:'抒情 MV',pace:.72,rate:.64,fx:1,transition:'mix',seconds:1.6,weights:[4,4,4,1,1,1]},
 cinema:{title:'電影長鏡',pace:.45,rate:.4,fx:1,transition:'mix',seconds:2.0,weights:[3,4,4,3,3,1]},
 rock:{title:'搖滾／偶像現場',pace:1.36,rate:1,fx:2,transition:'cut',seconds:.45,weights:[3,4,3,3,5,3]},
 lyricpv:{title:'文字 PV 敘事',pace:.86,rate:.64,fx:2,transition:'cut',seconds:1.0,weights:[5,2,1,5,2,2]},
 minimal:{title:'純淨清唱',pace:.45,rate:.4,fx:0,transition:'cut',seconds:1.4,weights:[6,6,2,1,0,0]}
};
const presets=['figuresFront','halvesShoulder','facesTight','vistasHall','figuresJib','vistasBack','halvesZoom','figuresRail','facesArc','halvesHigh','figuresLow','vistasSweep'];
const MAX_CAMS=presets.length;
const names=['全身主機','半身側移','眼神特寫','舞台全景','升降環繞','後拉揭幕','半身變焦','全身軌道','繞肩特寫','高位半身','低角全身','觀眾席'];
const channels=[0,1,2,3,4,5];
const cameraStingers={venueZoom:'虛化變焦',venueBeam:'燈光掃場',venueLed:'LED 接管',venueCrowd:'觀眾過場',slash:'斜向擦拭'};
const transitions={mix:'MIX',flash:'FLASH',wipe:'WIPE',dip:'DIP',dve:'DVE',...cameraStingers};
const switchTimes=[.15,.45,.5,.8,1.2,1.5,1.6,2.4,4,6,8];
const bounds=[[.14,8],[.22,2.18],[-56,56],[-15,40],[1.98,14],[-.64,.64],[-10,10],
 // Independent stage target (metres). Original seven-axis CAMs stay unchanged.
 [-14,14],[-1,12],[-14,10]];
// The long concert moves travel beyond the original editor stops.
// High spectator rails also aim above the ordinary portrait range. Eye
// dollies finish inside the usual 1.98 m stop at a constant focal length.
const longBounds=[[.1,26],[.1,6],[-56,56],[-30,60],[.25,36],[-1,1],[-15,15],...bounds.slice(7)];
const limitAxis=(x,i,long)=>clamp(x,...(long===true?longBounds:bounds)[i]);
function shotTemplate(i,choice=presets[i]){
 let points=compositions[choice]?.knots;
 if(routes[choice]){
   const {start,end,curve}=routes[choice];
   points=[0,.25,.5,.75,1].map(u=>{
     const [y,h,d,elev,yaw,offset,roll]=start.map((v,j)=>mix(v,end[j],u)+curve[j]*Math.sin(u*PI));
     return [h,y,yaw,elev,d,.42+offset,roll]
   })
 }
 if(tracks[choice])points=tracks[choice].map(([yaw,elev,h,d,roll])=>[h,h>2.62?1.06+.14*(h-2.62):1.984-h*.361,yaw,elev,d,.43,roll]);
 return {name:names[i],choice,seconds:[14,11,10,18,16,13,12,13,15,12,16,18][i],curve:'smooth',after:'ping',
   keys:points.map((a,k)=>({at:Math.round(1000*k/(points.length-1)),v:a.map((n,j)=>j===5?(i===3?0:[1,-1,-1,0,1,1,1,-1,1,-1,1,-1][i]*n):n).map(limitAxis)})),edited:false}
}
const defaultRigs=()=>channels.map(i=>shotTemplate(i));
const baseline={style:'auto',pace:.88,rate:.64,place:'tidal',frame:'auto',fx:1,surface:'venue',bounce:0,
 opacity:33,frequency:'normal',transition:'mix',seconds:.8,lyricLayout:'full',lyrics:true,keySrc:2,led:false,ledSrc:2,autoCut:'style',typeStyle:'auto',wall:'auto',wallSrc:2,light:'auto',showPalette:'auto',keyBlend:'auto',roam:'auto',atmosphere:'auto'};
let opts={...baseline},rigs=defaultRigs(),plan=[],songSource;
const bus={pg:0,pv:2,level:0,direction:1,transition:'mix',mode:'auto',key:false,autoKey:0,autoSrc:1,fade:0,ftb:false,locked:false,frozen:false,run:null,blackRun:null};
const rescueBust={active:false,rig:null,at:0};
function rescueBustRig(t){
 if(typeof motionNames!=='undefined'&&!motionNames.rescueBust)motionNames.rescueBust='固定半身救場';
 return {
   name:'固定半身（救場）',
   choice:'rescueBust',
   seconds:14,
   curve:'smooth',
   after:'ping',
   clock:{u:0,dir:1,at:t},
   keys:[
     {at:0,v:[.94,1.63,-2,2,3.6,0,0].map(limitAxis)},
     {at:1000,v:[.88,1.65,2,2,3.5,0,0].map(limitAxis)}
   ],
   edited:false
 }
}
function toggleRescueBust(force){
 const next=typeof force==='boolean'?force:!rescueBust.active;
 rescueBust.active=next;
 if(next){
   window.TalkCamera?.cancel();
   const t=audio?.currentTime||0;
   rescueBust.at=t;
   rescueBust.rig=rescueBustRig(t);
   if(typeof notice==='function')notice('已固定半身（救場模式），音訊與歌詞持續播放');
 }else{
   rescueBust.rig=null;
   if(bus.mode==='auto'&&typeof follow==='function')follow(audio?.currentTime||0);
   if(typeof notice==='function')notice('已恢復自動導播');
 }
 invalidate();
 if(typeof window.syncBasicOneClick==='function')window.syncBasicOneClick();
 return rescueBust.active
}
const program60=params.get('fps')==='60';
let view=params.get('mode')==='pro'?'pro':'basic',dirty=true,thumbTime=-100,initDone=false;
function invalidate(){dirty=true;thumbTime=-100}
function interp(rig,u){
 const keys=rig.keys,k=clamp(u,0,1)*1000;
 if(rig.dolly&&keys.length===2&&!rig.aimMode&&!keys[0].handles)return railFrame(keys[0].v,keys.at(-1).v,k*.001,null,rig.eyes);
 const i=keys.findLastIndex(frame=>frame.at<=k);
 if(i<0)return keys[0].v.slice();
 if(i>=keys.length-1)return keys[i].v.slice();
 if(keys[i+1].cut&&globalThis.SoloCamera?.pulseCount(rig.soloLens))return keys[i].v.slice();
 if(rig.concertLens==='hiddenCut'&&keys[i].at===499&&keys[i+1].at===500)return keys[i].v.slice();
 if(keys[i].handles)return customMotion(rig,i,k);
 return baseMotion(rig,i,k)
}
// The two endpoints are spherical coordinates around the singer. Convert
// to stage space before interpolating, so a dolly travels on a straight rail.
function railFrame(a,b,f,aim,eyes=false){
 let u=f*f*(3-2*f);
 // Constant rail speed would magnify most of the face in the last few
 // frames. Ease the apparent size, not the focal length, on the eye push.
 if(eyes&&b[4]>0&&a[4]>b[4]){
   const r=b[4]/a[4];
   u=(1-Math.pow(r,u))/(1-r)
 }
 // Fit the entire rail inside the soft clipping zone before travel starts.
 // Correcting individual frames as the lens approaches a side wall would
 // make a straight dolly curve outwards on compact stages.
 const [top,side,depth]=stageClearance[track?.world?.scene]||[Infinity,Infinity,Infinity];
 const eye=([,y,yaw,tilt,d])=>{
   const angle=clamp(yaw,-42,42)*rad;
   const height=clamp(y+d*Math.sin(tilt*rad),.14,top-venueMargin);
   const run=Math.min(d*Math.cos(tilt*rad),
     (side-venueMargin*Math.sin(42*rad))/Math.max(.01,Math.abs(Math.sin(angle))),
     Math.sqrt(Math.max(0,(depth-venueMargin)**2-(height-y)**2)));
   return [run*Math.sin(angle),height,run*Math.cos(angle)]
 };
 const p=eye(a),q=eye(b);
 const x=mix(p[0],q[0],u),z=mix(p[2],q[2],u),target=aim?.[1]??mix(a[1],b[1],u);
 const dy=mix(p[1],q[1],u)-target,run=Math.hypot(x,z),d=Math.hypot(run,dy);
 return [d*a[0]/a[4],target,Math.atan2(x,z)/rad,Math.atan2(dy,run)/rad,d,aim?.[5]??mix(a[5],b[5],u),0]
}
function baseMotion(rig,i,k){
 const keys=rig.keys;
 const a=keys[i],b=keys[i+1];
 if(b.at<=a.at)return (k>=b.at?b:a).v.slice();
 const f=(k-a.at)/(b.at-a.at);
 const long=rig.headline||rig.longLens;
 if(rig.take||rig.drivePath)return retimeKeys(keys,i,k,u=>u,long);
 const speed=cameraCurves[rig.curve]?.warp;
 if(speed)return retimeKeys(keys,i,k,speed,long);
 return a.v.map((av,j)=>{
    const bv=b.v[j];
    if(rig.curve==='smooth'){
       const pre=keys[Math.max(0,i-1)],next=keys[Math.min(i+2,keys.length-1)];
       const m0=i===0?0:(bv-pre.v[j])*(b.at-a.at)/(b.at-pre.at);
       const m1=i+2===keys.length?0:(next.v[j]-av)*(b.at-a.at)/(next.at-a.at);
       const value=mix(av,bv,f*f*(3-2*f))+f*(1-f)*(m0*(1-f)-m1*f);
       // The automatic arena crane extends beyond the desk sliders. Clamp
       // inside each pair of authored stops so it never jumps at the last key.
       if((rig.arenaSweep||rig.headline||rig.soloLens)&&!rig.edited)return clamp(value,Math.min(av,bv),Math.max(av,bv));
       return limitAxis(value,j,long)
    }
    return mix(av,bv,rig.curve==='ease'?f*f*(3-2*f):f)
 })
}
function phase(rig,t){
 if(rig.cueClock&&!rig.clock?.manualCue)return clamp((t-rig.cueClock.start)/rig.cueClock.duration);
 if(rig.clock){
   const {u,dir,at}=rig.clock;
   const pos=u+Math.max(0,t-at)*opts.pace/rig.seconds*dir;
   if(!dir||rig.after==='hold')return clamp(pos);
   if(rig.after==='ping')return 1-Math.abs(((pos%2+2)%2)-1);
   return (pos%1+1)%1
 }
 if(rig.take)return takePhase(rig,t);
 const a=Math.max(0,t*opts.pace/rig.seconds);
 return rig.after==='ping'?1-Math.abs(a%2-1):rig.after==='hold'?clamp(a):a%1
}
// A 0.15 m eye insert sees only ~7% of a full-body Spout frame. Budget
// from actual subject pixels, including any top/bottom transparent padding.
function eyeTravelHeight(h,input,outputHeight){
 if(input?.mode!=='spout'||!input.ready||!input.smooth?.valid||h>=.8)return h;
 const pixels=input.srcH*Math.max(.16,input.smooth.footV-input.smooth.topV);
 if(!(pixels>0))return h;
 // Aim for at most 2x enlargement. With tiny sources keep a face shot
 // rather than pulling all the way back to a bust. Ease into the new end
 // point along the rail so the last beats still have forward movement.
 const end=clamp(2.01*outputHeight/(2*pixels),.15,.46);
 const progress=clamp((.8-h)/(.8-.15));
 return h+(end-.15)*progress*progress
}
// With a moving Spout subject, pan only the built-in close shots. Preserve
// the operator's planned framing and the subject's actual stage position.
function followSpoutPortrait(out,input){
 if(!input?.external||!input.ready||!input.smooth?.valid||input.calibration?.locked)return;
 const {footU,faceU,footV,topV}=input.smooth;
 const dx=(faceU-footU)*2.01*input.srcW/(Math.max(.16,footV-topV)*input.srcH);
 if(!Number.isFinite(dx))return;
 const depth=out.d-dx*Math.sin(out.yaw)*Math.cos(out.elev);
 const shift=dx*Math.cos(out.yaw)*out.d/Math.max(.5*out.d,depth);
 out.x-=2*shift/(ratio*out.h)
}
// The demo portrait leans to one side. Live sources are aligned to the
// performer's feet or head instead. Only correct the eye insert, never
// reposition the actor, a saved custom shot, the chat lens or a split panel.
function frameEyes(out){
 const weight=smooth(.8,.18,out.h);
 out.eyeDetail=true;
 if(!weight)return;
 const input=window.PerformerSource?.getState?.();
 const demo=!input||input.mode==='default';
 let x=demo?-.068:0;
 let y=demo?1.841:1.782;
 const pair=input?.mode==='spout'&&window.StagePoints?.focus(input);
 if(pair){
   x=pair.x;y=pair.y;
   out.eyeAnchor=true
 }else if(!demo&&input.smooth?.valid){
   const {footU,faceU,footV,topV}=input.smooth;
   const scale=2.01/Math.max(.16,footV-topV);
   if(!input.external&&!input.calibration?.locked&&Number.isFinite(faceU-footU)){
     x=clamp((faceU-footU)*scale*input.srcW/Math.max(1,input.srcH),-.07,.07)
   }
 }
 // Wide-set eyes may require more room still. Scale the distance with
 // framing to preserve the focal length in program and preview.
 const stop=Math.max(eyeTravelHeight(out.h,input,H),pair?.height||0);
 out.d*=stop/out.h;
 out.h=stop;
 followSpoutPortrait(out,input);
 out.x-=weight*2*x/(ratio*out.h);
 out.y+=weight*(y-1.82);
 // Leave a little air above the hair when the fallback includes the head.
 if(input?.mode==='spout')out.y+=.019*weight*smooth(.4,.46,out.h);
 out.side=Math.abs(out.x)<.18?0:Math.sign(out.x);
 out.focusDist=out.d;
 out.roll=0
}
// Optional marks trim only the stock portrait lenses. Leave custom camera
// paths, split panels, venue inserts and the chat composition untouched. An
// external performer who walks is followed in the split panels as well.
function framePortrait(out,rig){
 const group=compositions[rig.choice]?.group;
 // A split column is a third as wide. One step to the side would leave it empty.
 const column=/^split[A-Z]/.test(rig.choice);
 if(!column&&group!=='faces'&&group!=='halves')return;
 if(window.PerformerSource?.externalSpout){
   followSpoutPortrait(out,window.PerformerSource.getState());
   return
 }
 if(column)return;
 const target=window.StagePoints?.focus();
 if(!target)return;
 const {head,mouth,shoulders,waist}=target.points;
 const top=head?.y??2.01;
 const bottom=group==='faces'?mouth?.y:(waist?.y??shoulders?.y);
 if(bottom===undefined||bottom>=top)return;
 const ref=group==='faces'?1.70:waist?1.03:1.53;
 const dy=(top-2.01+bottom-ref)*.5;
 out.y+=clamp(dy,-.16,.16);
}
// Translate the point of interest along the current screen plane. A pan
// follows the pointer even from a banked, oblique or rear-facing camera.
function panTarget(target,a,dx,dy){
 const dir=a.house?-1:1,side=dx*cos(a.roll)-dy*sin(a.roll),up=dx*sin(a.roll)+dy*cos(a.roll);
 return [
   target[0]+dir*(side*cos(a.yaw)-up*sin(a.elev)*sin(a.yaw)),
   target[1]+up*cos(a.elev),
   target[2]-dir*(side*sin(a.yaw)+up*sin(a.elev)*cos(a.yaw))
 ].map((v,i)=>limitAxis(v,i+7))
}
function poseFor(rig,t,base,u=phase(rig,t)){
 const frame=mountedFrame(rig,u,t);
 const [h,y,yaw,tilt,d,x,roll]=frame;
 const crane=!!rig.crane||rig.mount==='crane',dolly=!!rig.dolly||rig.mount==='rail';
 const out=safeLens({...base,name:rig.name,yaw:yaw*rad,elev:tilt*rad,d,x,roll:roll*rad,y,crane,dolly,
   h:h*(opts.bounce&&!rig.stationary&&!dolly&&!crane?1-.012*base.pulse:1),side:Math.abs(x)<.18?0:Math.sign(x)},world);
 if(dolly||crane){
   const [h0,,,,d0]=rig.keys[0].v;
   out.fixedFocal=true;
   out.h=h0*out.d/d0;
 }
 if(rig.aimMode){
   out.target=frame.slice(7,10);
   out.y=out.target[1];out.elev=tilt*rad;
   out.freeAim=true
 }else if(!rig.edited&&(rig.eyes||rig.choice==='facesTight'))frameEyes(out);
 // Automatic song cues also carry a take clock. They still need to pan
 // with external actors. Keep the existing VTS timing and edited paths.
 else if(!rig.edited&&!rig.emptyStage&&!rig.house&&rig.choice&&window.StagePoints&&
   (!rig.take||window.PerformerSource?.externalSpout))framePortrait(out,rig);
 // Use the whole path to choose a single caption margin, including pushes that
 // start wide. Crossing the centre of the screen must not flip the text mid-line.
 const extent=rig.extent||rig.keys;
 if(!rig.emptyStage&&extent.some(({v})=>v[0]<3.9)){
   let left=1920,right=1920;
   for(const {v} of extent){
     const radius=285/Math.max(.4,v[0])+52;
     left=Math.min(left,960*(1+v[5])-radius);
     right=Math.min(right,960*(1-v[5])-radius)
   }
   out.inkSide=left>=right?1:-1;
   out.inkMargin=Math.max(left,right);
 }
 if(rig.defocus){
   const {end,rack}=rig.defocus;
   const f=smooth(end-rack,end-.12,rig.edited&&!rig.cueClock?u*rig.seconds:t);
   out.focusDist=mix(out.d,.55,f);
   out.aperture=mix(1.2,11.5,f);
   out.bokehBoost=.95*f;
 }
 if(rig.studioPortrait&&world.scene==='studio'){
   const elapsed=!rig.cueClock||rig.clock?.manualCue?u*(rig.cueClock?.duration||rig.seconds):t-rig.cueClock.start;
   const blend=rig.studioRack?smooth(1.52,2.72,elapsed):1;
   const eye=out.d-(1.819-out.y)*Math.sin(out.elev);
   const shield=out.d-(1.790-out.y)*Math.sin(out.elev)-.755*Math.cos(out.elev);
   out.focusDist=mix(shield,eye,blend);
   out.h=h*out.d/d;
   out.aperture=mix(5.65,out.h>2.3?2.3:3.25,blend);
   out.bokehBoost=.018;
 }
 if(rig.house)out.house=true;
 // A camera that really stands on that side of a 3D performer, if there is one.
 out.view=window.ViewCameras?.pick(rig)||null;out.take=rig;
 if(rig.emptyStage){
   out.emptyStage=true;
   if(!rig.aimMode&&rig.target)out.target=rig.target;
 }
 if(rig.lampTilt!=null)out.elev=rig.lampTilt*rad;
 if(rig.bokehRack&&rig.lampTilt!=null){
   // Fixed seconds, independent of song tempo, retiming and camera speed.
   // The target is the emitter, not the singer's waist. A ceiling fixture
   // may need a much steeper vertical sight line than a portrait.
   const elapsed=rig.aimMode?u*rig.seconds:Math.max(0,t-rig.lampStart);
   const rack=smooth(.14,1.45,elapsed)*(1-smooth(1.96,3.24,elapsed));
   out.focusDist=mix(d,Math.max(.5,d*.16),rack);
   out.aperture=mix(1.1,11.7,rack);
   out.bokehBoost=1.+.5*rack;
 }else if(rig.bokehRack){
   const rack=smooth(.14,1.45,rig.aimMode?u*rig.seconds:t-(rig.clock?.at??rig.take?.start??0));
   const sharpD=rig.focusDist||d;
   out.focusDist=mix(sharpD,Math.max(.55,sharpD*.28),rack);
   out.aperture=mix(1.2,9.2,rack);
   out.bokehBoost=mix(.4,.95,rack);
 }else{
   if(rig.focusDist>0)out.focusDist=rig.focusDist;
   if(rig.aperture!=null&&rig.aperture>=0)out.aperture=rig.aperture;
 }
 if(rig.soloLens)globalThis.SoloCamera?.pose(out,rig,u);
 globalThis.ConcertLenses?.pose(out,rig,u,t,frame);
 return out
}
// Default cameras may be re-framed between takes. User recordings keep their paths.
const roleOf=v=>v[0]>=4.36?'vistas':v[0]>=2.53?'figures':v[0]>=1.12?'halves':'faces';
const roleAt=(rig,t)=>roleOf(interp(rig,phase(rig,t)));
const locks={face:'faces',bust:'halves',wide:'vistas',body:'figures'};
const busRig=new Map();
// A pose must really show a crisp full body (both feet planted) or a true
// chest/waist-up bust (frame bottom cleanly at waist or chest, never legs/hips).
function exposureClass(p){
 const top=p.y+p.h*.5,bottom=p.y-p.h*.5;
 if(top<2.0||Math.abs(p.roll)>.12||Math.abs(p.elev)>.45||Math.abs(p.x)>.62||Math.abs(p.x)<.24)return '';
 if(p.h>=2.55&&p.h<=4.35&&bottom<=-.05&&bottom>=-1.10)return 'full';
 if(p.h>=.64&&p.h<=1.08&&bottom>=1.08&&bottom<=1.44&&top<=2.22&&Math.abs(p.elev)<=.32&&Math.abs(p.x)>=.28&&Math.abs(p.x)<=.58)return 'half';
 return ''
}
function pairClear(a,b){
 const ca=exposureClass(a),cb=exposureClass(b);
 if(ca!=='full'||cb!=='half')return false;
 if(a.h/b.h<DIRECTOR_RULES.constraints.doubleExposureRule.minScaleRatio)return false;
 if(a.x*b.x>=0)return false;
 return Math.abs(a.x-b.x)>=.48/a.h+.34/b.h+.14
}
function bustKeyRig(ch,s,seed){
 const mid=s.start+(s.end-s.length-s.start)*.5;
 const pgm=snapshot(s.rig,mid);
 const side=pgm.x>=0?-1:1;
 const span=Math.max(4,s.end-s.length-s.start);
 // Four genuine chest/upper-waist bust moves (frame bottom ~1.16..1.32m, never pulling out to hips/legs).
 const moves=[
   [[.92,1.65,-5,2,3.6,.46,0],[.82,1.68,2,3,3.4,.44,0]],
   [[.86,1.67,-14,2,3.3,.49,0],[.88,1.66,8,3,3.4,.43,0]],
   [[.94,1.64,6,-3,3.2,.45,0],[.80,1.69,-2,4,3.4,.47,0]],
   [[.84,1.67,3,2,4.3,.45,0],[.79,1.69,-2,2,4.2,.45,0]]
 ];
 const pts=moves[Math.abs(seed)%moves.length];
 if(typeof motionNames!=='undefined'&&!motionNames.bustKey)motionNames.bustKey='胸上特寫';
 return {
   name:rigs[ch]?.name||names[ch]||'半身特寫',
   choice:'bustKey',
   seconds:Math.max(6,span/Math.max(.45,opts.pace)),
   curve:'ease',
   after:'hold',
   clock:{u:0,dir:1,at:s.start},
   keys:pts.map((a,k)=>({at:k*1000,v:a.map((n,j)=>j===5?side*n:n).map(limitAxis)})),
   edited:false
 }
}
function snapshot(rig,t){
 const [h,y,yaw,elev,d,x,roll]=mountedFrame(rig,phase(rig,t),t);return {h,y,x,yaw,roll:roll*rad,elev:elev*rad}
}
// Recorded paths can travel beyond the CAM sliders. Validate the transport
// and the complete optical path without re-clamping a working, long lens.
function validShotRig(r){
 const finite=Number.isFinite;
 if(!Array.isArray(r?.keys)||!r.keys.length||r.keys.length>1024||!finite(r.seconds)||r.seconds<=0||
    typeof r.choice!=='string'||r.choice.length>128||r.dolly&&r.keys.length<2)return false;
 const axes=r.keys[0]?.v?.length;
 if(axes!==7&&axes!==10||r.aimMode&&axes!==10)return false;
 let last=-1;
 for(const k of r.keys){
   if(!finite(k?.at)||k.at<0||k.at>1000||k.at<=last||!Array.isArray(k.v)||k.v.length!==axes||
      !k.v.every(v=>finite(v)&&Math.abs(v)<=1000)||k.v[0]<=0||k.v[4]<=0||
      k.handles&&!(typeof validHandles==='function'&&validHandles(k.handles)))return false;
   last=k.at
 }
 for(const c of [r.cueClock,r.take])if(c&&(!finite(c.start)||!finite(c.duration)||c.duration<=0))return false;
 if(r.take&&!finite(r.take.extent))return false;
 if(r.clock&&![r.clock.at,r.clock.u,r.clock.dir].every(finite))return false;
 const p=r.cutPan;
 return !p||[p.start,p.end,p.entry,p.exit,p.cap].every(finite)&&p.end>p.start
}
function rebaseRig(rig,from,to,newStart,newEnd){
 if(!validShotRig(rig)||![from,to,newStart,newEnd].every(Number.isFinite)||to<=from||newEnd<=newStart)return null;
 const r=copy(rig);
 if(from===newStart&&to===newEnd)return r;
 const scale=(newEnd-newStart)/(to-from),at=t=>newStart+(t-from)*scale;
 for(const c of [r.cueClock,r.take])if(c){c.start=at(c.start);c.duration*=scale}
 if(r.clock)r.clock.at=at(r.clock.at);
 if(r.defocus){r.defocus.end=at(r.defocus.end);r.defocus.rack*=scale}
 if(Number.isFinite(r.lampStart))r.lampStart=at(r.lampStart);
 if(r.cutPan){r.cutPan.start=at(r.cutPan.start);r.cutPan.end=at(r.cutPan.end)}
 // Free-running bank cameras have no cue-relative start. Keep the same
 // phase when the programmed take is pasted later in the song.
 if(!r.clock&&!r.take&&!r.cueClock)r.clock={at:newStart-from*scale,dir:1,u:0};
 r.seconds*=scale;
 return r
}
// A stored direction is a self-contained camera take. Keep transient operator
// overrides separate so editing a light or a subtitle never re-rolls the camera.
function captureDirection(s){
 const take=globalThis.ProCamera?.capture?.({...s,cueEdit:null},s.start,true);
 if(!take)return null;
 // Each side of a native linked move is already its own editable Cue.
 if(!s.rig.cameraTake)delete take.pair;
 const {role,light,focus,venueShot,linkedMotion,emptyStage,specialMove,framePattern,framing}=s;
 return {...take,role,light,focus,venueShot,linkedMotion,emptyStage,specialMove,framePattern,framing}
}
function restoreCueDirection(s,prev){
 const d=s.cueEdit?.direction;
 if(!d||d.scene!==track.world.scene||!globalThis.ProCamera?.validTake?.(d))return;
 const take=d.start===s.start&&d.end===s.end?copy(d):ProCamera.retime(d,s.start,s.end);
 if(!take)return;
 s.rig=take.rig;
 for(const k of ['role','light','focus','venueShot','linkedMotion','emptyStage','specialMove','framePattern','framing'])
   if(d[k]!=null)s[k]=d[k];
 s.split1x3=!!take.splitRigs;
 if(take.splitRigs)s.splitRigs=take.splitRigs;
 if(take.pair)s.pair=take.pair;
 if(take.inserts){
   s.inserts=take.inserts;
   // One rapid ending can straddle the downbeat. Preserve object identity
   // across that boundary so the switcher does not take a second cut.
   if(prev?.inserts&&prev.inserts.at(-1).end>s.start&&JSON.stringify(prev.inserts)===JSON.stringify(s.inserts))
     s.inserts=prev.inserts
 }
 if(take.key&&s.cueEdit.key==='on'&&channels.includes(take.src)&&take.src!==s.id&&
    sourceCapabilitiesFor().allowDoubleExposure&&track.world.scene!=='studio'){
   s.key=true;s.src=take.src;s.keyRig=take.keyRig
 }
}
function schedule(){
 // Score a new lock against the same neighbours as it had immediately
 // before locking. Pinning it must not consume different candidate slots,
 // alter the other cameras, or shift the subsequent lyric rotation.
 const pins=new Map(),list=storyCameras(pins);
 let sinceKey=-2;
 for(const [i,s] of list.entries()){
   const next=list[i+1],edit=s.cueEdit;
   if(edit?.direction)restoreCueDirection(s,list[i-1]);
   if(edit?.emptyStage){
     s.rig=emptyCutawayRig(s.id,s.start,s.end-s.start,i+7);
     s.emptyStage=true;s.key=false;s.split1x3=false
   }else if(typeof edit?.split1x3==='boolean'){
     s.split1x3=edit.split1x3&&!s.emptyStage;
     if(s.split1x3)s.splitRigs=buildSplit1x3Rigs(s.start,s.end-s.start,i)
   }
   if((edit?.typeStyle||opts.typeStyle)==='mask'&&!edit?.transition&&opts.autoCut!=='cut'){
       s.transition='glyph';s.length=Math.min(opts.seconds,(s.end-s.start)*.34)
   }
   // A single CAM can be the source of two independently cued lenses.
   // Only an explicit transition should dissolve between those two takes.
   if(!next||next.id===s.id&&(!edit?.transition||!window.ProCamera?.distinct(s,next)))s.length=0;
   if(s.key){sinceKey=i;continue}
   if(!sourceCapabilitiesFor().allowDoubleExposure||track.world.scene==='studio')continue;
   if(!directorRuleFor(s.section).allowDoubleExposure&&edit?.key!=='on')continue;
   if(s.emptyStage||s.rig.headline||s.venueShot||s.split1x3||s.section==='ochisabi'||s.rig.defocus||s.specialMove==='coldOpen'||s.specialMove==='mirrorFloor')continue;
   const span=s.end-s.length-s.start;
   if(edit?.key!=='on'&&spatialLetters.has(edit?.typeStyle||opts.typeStyle))continue;
   const sp=typeof activeStylePersonality==='function'?activeStylePersonality():{allowDoubleExposure:true,keyGap:6};
   if(!sp.allowDoubleExposure&&edit?.key!=='on')continue;
   const lessFx=typeof quickTweaks!=='undefined'&&quickTweaks.lessFx;
   const habit=signature?.selected?signature.keys?.[s.section]??signature.keys?.all:null;
   const baseGap=sp.keyGap||6;
   const gap=(lessFx?Math.max(11,baseGap):opts.frequency==='often'?2:opts.frequency==='rare'?Math.max(9,baseGap):habit==null?baseGap:clamp(Math.round(1/Math.max(.025,habit)),3,16));
   if(habit===0&&opts.frequency==='normal'&&edit?.key!=='on')continue;
   if(edit?.key!=='on'&&(s.arc.quiet||s.arc.hook&&s.arc.lead||s.feel.dense&&opts.frequency!=='often'))continue;
   if(span<DIRECTOR_RULES.constraints.doubleExposureRule.minDurationSec||s.section==='outro'||s.section==='intro'||edit?.key==='off'||(edit?.key!=='on'&&(!opts.fx||opts.frequency==='off'||i-sinceKey<gap)))continue;
   if(edit?.key!=='on'&&globalThis.ShotPlanner&&!ShotPlanner.exposure(s,i))continue;
   // Prefer an authored source, still checking clearance over the entire shot.
   const order=[...new Set([edit?.keySrc,2,1,...channels])].filter(c=>channels.includes(c)&&c!==s.id);
   const spanClear=(other)=>{
      const count=Math.max(24,Math.ceil(span*12));
      for(let j=0;j<=count;j++){
         const t=s.start+span*j/count;
         if(!pairClear(snapshot(s.rig,t),snapshot(other,t)))return false
      }
      return true
   };
   let paired=false;
   for(const c of order){
      const other=c===next?.id?next.rig:rigs[c];
      if(other.emptyStage||other.aimMode)continue;
      // The base stays opaque. Never put a full/three-quarter figure on KEY.
      if(!spanClear(other))continue;
      s.key=true;s.src=c;s.keyRig=other;sinceKey=i;paired=true;break
   }
   if(!paired&&opts.roam!=='fixed'){
      const ch=order.find(c=>c!==next?.id&&!rigs[c].edited&&(c===2||c===1));
      if(ch!==undefined){
         const candidate=bustKeyRig(ch,s,(track.world.seed>>>0)+showSeed*17+i);
         if(spanClear(candidate)){
            s.key=true;s.src=ch;s.keyRig=candidate;sinceKey=i
         }
      }
   }
 }
 if(globalThis.SoloCamera&&globalThis.ShotPlanner)SoloCamera.assign(list,activeStylePersonality(),ShotPlanner);
 for(const [i,q] of pins){
   const s=list[i];
   s.cueEdit=q;s.keepDesign=true;
   if(channels.includes(q.cam))s.id=q.cam;
   restoreCueDirection(s,list[i-1])
 }
 return list
}
function programRig(c,t){
 if(bus.mode!=='auto'||bus.locked)return busRig.get(c)||rigs[c];
 if(dispatch.next?.i===c&&t<dispatch.next.end)return rigs[c];
 const i=atShot(t),s=plan[i],next=plan[i+1];
 if(s.id===c)return globalThis.SoloCamera?.at(s,t)?.rig||s.rig;
 if(s.key&&s.src===c)return s.keyRig;
 return next?.id===c?(globalThis.SoloCamera?.at(next,next.start)?.rig||next.rig):rigs[c]
}
function makeShow(rebuild=false,defer=false){
 const previous=track;
 track=LivePV.plan({...songSource,settings:{...opts,meter:pulseSetting()}});
 prepareShow();
 if(previous?.meta.url){track.meta.url=previous.meta.url;track.meta.title=previous.meta.title}
 if(rebuild)arrange();else world=track.world;
 resolveShowWall();
 if(!defer)plan=schedule();
 invalidate()
}
function atShot(t){return Math.max(0,plan.findLastIndex(p=>p.start<=t))}
function planNext(t){
 const i=atShot(t);
 for(let j=1;j<=plan.length;j++){
   const p=plan[(i+j)%plan.length];
   if(p.id!==bus.pg)return p.id
 }
 return (bus.pg+1)%channels.length
}
function follow(t){
 if(bus.mode!=='auto'||bus.locked||bus.run)return;
 const i=atShot(t),s=plan[i],next=plan[i+1];
 if(globalThis.ShotPlanner&&window.ready&&!audio.paused&&!bus.ftb&&!window.TalkCamera?.active&&!window.ProShow?.active)
   ShotPlanner.broadcast(s,i,t);
 bus.pg=s.id;bus.pv=s.length&&next?.id===s.id?s.id:planNext(t);
 bus.level=next&&s.length?smooth(s.end-s.length,s.end,t):0;
 if(bus.level){
   // Live PGM moves span song cuts. Keep both the T-bar and recorded
   // transition state on A so a hidden automatic dissolve cannot block CUT.
   const live=window.ProShow?.read(s,t);
   if(live?.motion&&live.motionEnd==null)bus.level=0
 }
 bus.transition=s.transition;
 bus.autoSrc=s.src??opts.keySrc;
 const inSong=track.musicOnly||t>=track.phrases[0].start&&t<track.phrases.at(-1).end;
 const span=s.end-s.length-s.start,x=(t-s.start)/span;
 const env=s.cueEdit?.keyEnvelope||[.04,.27,.66,.97];
 const level=(env[1]>env[0]?smooth(env[0],env[1],x):+(x>=env[0]))*
   (env[3]>env[2]?1-smooth(env[2],env[3],x):+(x<env[3]));
 bus.autoKey=inSong&&s.key&&pairClear(snapshot(s.rig,t),snapshot(s.keyRig,t))?level:0
}
function takeover(mode='manual',keepKey=true){
 if(bus.mode==='auto'){
   if(bus.transition==='glyph'&&!bus.level)bus.transition=opts.transition;
   busRig.clear();
   for(const c of channels)busRig.set(c,programRig(c,audio.currentTime));
   if(bus.autoKey>.01&&keepKey){bus.key=true;opts.keySrc=bus.autoSrc;$('keySrc').value=opts.keySrc}
   layers.fx[0].value=+bus.key;
 }
 cancelDispatch();bus.autoKey=0;bus.mode=mode;bus.locked=false;bus.run=null;dirty=true
}
function release(){
 window.TalkCamera?.cancel();
 window.ProCamera?.restore();
 FlyDesk.reset();
 cancelDispatch();dispatch.onAir=null;resetManualLayers();
 busRig.clear();
 Object.assign(bus,{mode:'auto',locked:false,key:false,run:null,level:0,direction:1,frozen:false});
 follow(audio.currentTime);invalidate()
}
function setManualLevel(n){
 if(n>0&&layers.next[0])window.TalkCamera?.cancel();
 if(!bus.level&&n>0&&layers.next[0]&&rigs[bus.pv].trigger==='take'){drive(bus.pv,'start');dispatch.onAir=bus.pv}
 takeover(bus.mode==='assist'?'assist':'manual');bus.level=clamp(n);
 if(!bus.level&&dispatch.onAir!=null){armCamera(dispatch.onAir);dispatch.onAir=null}
 if(bus.level>=1)swapBuses(true)
}
function swapBuses(reverse=false){
 const old=bus.pg;
 const change=finishLayers();
 if(change){
   [bus.pg,bus.pv]=[bus.pv,bus.pg];
   window.ProCamera?.cut()
 }
 const recalled=FlyDesk.finish(change);
 if(old!==bus.pg)onAirCamera(old,bus.pg,recalled);
 bus.level=0;bus.run=null;bus.autoKey=0;bus.locked=false;
 if(reverse)bus.direction*=-1;
 if(bus.mode==='assist')bus.pv=planNext(audio.currentTime);
 dirty=true
}
function assignCamera(preview,id){
 if(preview&&dispatch.once&&bus.mode==='auto'){cueOnce(id);return}
 // A dissolve on the hidden automatic camera cannot block a direct PGM cut.
 if(!preview&&window.TalkCamera?.active&&bus.mode==='auto'&&!bus.run)bus.level=0;
 if(bus.run||bus.level>0){notice('混合中，請先完成轉場或退回 0%');return}
 // Real broadcast crosspoint behavior: PVW and PGM are independent buses;
 // PVW may match PGM (e.g. to preview or transition KEY layers on the same BKGD).
 takeover(preview?'manual':bus.mode==='assist'?'assist':'manual');
 FlyDesk.chosen(preview);
 const side=preview?'pv':'pg';
 if(preview)layers.auxPV='';else layers.auxPG='';
 const old=bus[side];bus[side]=id;
 if(!preview){window.ProCamera?.cut();onAirCamera(old,id)}
 // Both buses can use one camera. Preparing it for KEY must not home the on-air motion.
 else if(id!==bus.pg)armCamera(id);
 if(bus.transition!=='glyph'&&!window.VenueChange?.isMotion?.(bus.transition))bus.transition=opts.transition;
 invalidate()
}
function take(auto){
 if(bus.run)return;
 // A background+KEY AUTO can keep the same live camera. Its explicit RUN/HOLD/REV
 // is already on air; there is no incoming camera to home or wait for.
 const keepClock=auto&&bus.mode!=='auto'&&bus.pg===bus.pv&&!bus.level&&layers.next[0]&&layers.next.slice(1).some(Boolean)&&
   layers.preview==='raw'&&!layers.auxPG&&!layers.auxPV&&!bus.frozen&&!bus.ftb&&!bus.fade&&
   !FlyDesk.state.pending&&!FlyDesk.state.preview&&!FlyDesk.state.program&&!FlyDesk.state.interlude&&
   !window.TalkCamera?.active&&!rescueBust.active&&!session.play&&
   busRig.get(bus.pg)?.clock&&!busRig.get(bus.pg).cueClock&&!window.ProCamera?.current?.()&&
   !window.ProShow?.read(plan[atShot(audio.currentTime)],audio.currentTime)?.motion;
 if(layers.next[0])window.TalkCamera?.cancel();
 takeover(bus.mode==='assist'?'assist':'manual');
 if(!auto){swapBuses();return}
 // A captured STILL is the incoming background; its unused camera index is not a pre-roll target.
 const stillOnly=layers.auxPV==='still'&&hasStill&&!bus.frozen&&!FlyDesk.state.pending&&!FlyDesk.state.interlude;
 const pre=!keepClock&&!stillOnly&&layers.next[0]&&rigs[bus.pv].trigger==='pre'&&!bus.level?rigs[bus.pv].preRoll||.5:0;
 if(pre)runIn(bus.pv);
 if(!keepClock&&layers.next[0]&&rigs[bus.pv].trigger==='take'&&!bus.level){drive(bus.pv,'start');dispatch.onAir=bus.pv}
 bus.run={start:nowSec()+pre,from:bus.level,duration:Math.max(.04,(FlyDesk.state.pending?.settings.seconds??opts.seconds)*(1-bus.level))};
 dirty=true
}
function keyMacro(){
 if(bus.key||bus.autoKey>0){takeover('manual',false);setLayer(0,0);invalidate();return}
 if(layers.fx[0].src==='media'&&window.DeskMedia?.get(0)){notice('KEY 1 已選用外部來源。若要疊上半身機位，請先在 KEY 1 移除該來源。');return}
 const t=audio.currentTime;
 const order=[2,1,...channels.filter(c=>c!==2&&c!==1)].filter(c=>channels.includes(c));
 let pair=channels.map(c=>[c,order.find(k=>k!==c&&pairClear(snapshot(rigs[c],t),snapshot(rigs[k],t)))])
    .find(([,src])=>src!==undefined);
 let autoBust=null;
 if(!pair&&opts.roam!=='fixed'){
    const pgFull=channels.find(c=>exposureClass(snapshot(rigs[c],t))==='full');
    const bustCh=order.find(c=>c!==pgFull&&!rigs[c].edited&&(c===2||c===1));
    if(pgFull!==undefined&&bustCh!==undefined){
       const cand=bustKeyRig(bustCh,{rig:rigs[pgFull],start:t,end:t+10,length:0},Math.floor(t));
       if(pairClear(snapshot(rigs[pgFull],t),snapshot(cand,t))){pair=[pgFull,bustCh];autoBust=cand}
    }
 }
 if(!pair){notice('此刻沒有合適的全身主鏡與半身疊影，可用 KEY 手動選機');return}
 const [pg,pv]=pair;
 window.ProCamera?.cut();
 takeover('manual',false);busRig.clear();
 if(autoBust)busRig.set(pv,autoBust);
 Object.assign(bus,{pg,pv,level:0,key:true,frozen:false});
 opts.keySrc=pv;opts.opacity=33;setLayer(0,1);invalidate()
}
function toggleBlack(operator=false){
 bus.manualFtb=operator===true;
 bus.ftb=!bus.ftb;bus.blackRun={from:bus.fade,start:nowSec(),to:bus.ftb?1:0};dirty=true
}
function tickBus(now){
 if(bus.run){
   const k=clamp((now-bus.run.start)/bus.run.duration);
   bus.level=mix(bus.run.from,1,k);
   if(k>=1)swapBuses()
 }
 if(bus.blackRun){
   const k=smooth(0,.75,now-bus.blackRun.start);bus.fade=mix(bus.blackRun.from,bus.blackRun.to,k);
   if(k>=1){bus.blackRun=null;if(!bus.ftb)bus.manualFtb=false}
 }
}

// Public Live Stage API consumed by Basic One-Click UI and future local MCP AI bridge
window.LiveStageAPI={
 toggleRescueBust,
 isRescueBust:()=>rescueBust.active,
 isRescueBustActive:()=>rescueBust.active,
 setQuickTweak(key,active){
   if(typeof quickTweaks==='undefined'||!(key in quickTweaks))return false;
   quickTweaks[key]=Boolean(active);
   if(typeof prepareShow==='function'&&track){
     makeShow();
     if(bus.mode==='auto')follow(audio.currentTime);
     if(typeof syncControls==='function')syncControls();
     invalidate()
   }
   if(typeof window.syncBasicOneClick==='function')window.syncBasicOneClick();
   return quickTweaks[key]
 },
 getQuickTweak:(key)=>Boolean(typeof quickTweaks!=='undefined'&&quickTweaks[key]),
 setBpmMultiplier(val){
   const mode=val===0.5?'half':val===1?'original':val===2?'double':'auto';
   if(typeof setSongPulseMode==='function')setSongPulseMode(mode);
   else if(typeof pulseState!=='undefined'){
     pulseState=pulseChoice({mode,shift:pulseState.shift||0});
     makeShow();
     if(typeof refreshPulseLetters==='function')refreshPulseLetters();
     if(typeof drawWave==='function')drawWave();
     if(typeof syncControls==='function')syncControls();
     if(bus.mode==='auto')follow(audio.currentTime);
     invalidate()
   }
   if(typeof window.syncBasicOneClick==='function')window.syncBasicOneClick();
   return val??null
 },
 getBpmMultiplier(){
   const mode=typeof pulseState!=='undefined'?pulseState.mode:'auto';
   return mode==='half'?0.5:mode==='original'?1:mode==='double'?2:null
 },
 getPaceLabel(){
   const pace=track?.audio?.visualPace||'mid';
   const base=pace==='slow'?'慢節奏':pace==='fast'?'快節奏':'中節奏';
   return track?.audio?.timeSignature==='3/4'?base+' · 3/4':base
 },
 setStyle(key){
   if(!(key in styles))return opts.style;
   if(typeof pref==='function')pref('style',key);
   else {opts.style=key;makeShow()}
   if(typeof window.syncBasicOneClick==='function')window.syncBasicOneClick();
   return opts.style
 },
 getStyle:()=>opts.style,
 getResolvedStyle:()=>typeof activeStylePersonality==='function'?activeStylePersonality():{key:'studio',title:'電視音番'},
 getStyleList:()=>Object.entries(styles).map(([k,v])=>[k,v.title]),
 getState(){
   const sp=this.getResolvedStyle();
   return {
     rescueBust:rescueBust.active,
     style:opts.style,
     resolvedStyle:sp.key,
     resolvedStyleTitle:sp.title,
     tweaks:typeof quickTweaks!=='undefined'?{...quickTweaks}:{steady:false,moreSinger:false,lessFx:false},
     bpmMultiplier:this.getBpmMultiplier(),
     visualPace:track?.audio?.visualPace||'mid',
     timeSignature:track?.audio?.timeSignature||'4/4',
     rawBpm:track?.audio?.rawBpm||track?.audio?.bpm||0,
     resolvedBpm:track?.audio?.bpm||0,
     stageName:track?.stageName||''
   }
 },
 getRules:()=>typeof DIRECTOR_RULES!=='undefined'?JSON.parse(JSON.stringify(DIRECTOR_RULES)):null,
 loadRules(obj){
   const result=loadDirectorRules(obj);
   if(result.valid&&track){
     makeShow();
     if(bus.mode==='auto')follow(audio.currentTime);
     if(initDone)syncControls();
   }
   return result
 },
 getSongTimelineJSON:()=>typeof exportSongTimeline==='function'?exportSongTimeline():null,
 exportTimelineJSON:()=>typeof exportSongTimeline==='function'?exportSongTimeline():null,
 applyTimelinePatch:(patch)=>typeof applyTimelinePatch==='function'?applyTimelinePatch(patch):{valid:false}
};
