'use strict';
// Stock one-person lenses. Heights are measured up from the same, stationary
// shoe plane as the performer. The camera moves, never the source plane.
globalThis.SoloCamera=(()=>{
 // These are continuous moves. Each row is a point on the existing seven
 // axis camera, with time in thousandths. Hold a detail only for the first
 // fraction of a second. Extra time belongs to the resulting composition.
 const sections=['細節與留白','高低機位','舞台縱深','節奏變焦'];
 const moves=new Map();
 function path(group,id,name,feel,min,keys){
   moves.set(id,{group,id,name,feel,min,keys})
 }
 // Hands, costume and silhouette. Use negative space for a whole line.
 path(0,'cuffArc','袖口繞至胸前','flow',2.7,[
   [0,.65,1.01,-26,5,3.5,-.59,3],[150,.87,1.32,-17,3,3.76,-.45,2],
   [320,1.48,1.39,-5,1,4.02,-.28],[1000,1.61,1.35,27,-5,4.17,-.24,-2]
 ]);
 path(0,'necklineDip','領口下探回望','answer',2.8,[
   [0,.85,1.68,18,5,3.52,.31],[185,.65,1.37,13,6,3.28,.14,2],
   [330,.91,1.61,8,3,3.38,.04],[1000,2.23,1.12,-8,-4,4.31,-.32]
 ]);
 path(0,'portraitCross','近景換邊留白','hold',3.6,[
   [0,1.24,1.51,-19,1,4.7,-.47],[420,.81,1.7,-8,2,4.28,-.18],
   [775,.9,1.68,4,4,4.37,.35],[1000,1.04,1.64,6,5,4.65,.45]
 ]);
 path(0,'profileSpace','肩後留光','rest',2.6,[
   [0,.55,1.54,30,3,3.12,.54,-3],[220,.94,1.65,27,1,3.44,.39,-2],
   [660,1.89,1.29,18,-6,4.33,.43],[1000,1.96,1.25,6,-7,4.69,.49]
 ]);
 path(0,'hemSwing','衣襬擺向全身','flow',2.9,[
   [0,.93,.73,-12,3,3.56,.4,-4],[175,1.55,1.07,-3,-4,3.99,-.08,-1],
   [355,2.41,1.1,13,-6,4.55,-.36,3],[1000,2.75,1.13,22,3,5.33,-.17]
 ]);
 path(0,'tightBreathe','眼神微退再靠近','hold',3.8,[
   [0,.57,1.773,-6,2,4.55,-.15],[530,1.16,1.57,-4,0,4.95,-.32],
   [780,1.1,1.6,0,1,4.91,-.28],[1000,.81,1.699,5,2,4.63,-.09]
 ]);
 path(0,'edgeGlide','邊緣入畫定身','rest',3,[
   [0,2.95,1.24,30,4,5.82,-.6,1],[310,1.92,1.28,22,2,5.12,-.44],
   [675,1.45,1.43,5,0,4.49,.04],[1000,1.42,1.45,-2,-2,4.44,.08]
 ]);
 // Jib and pedestal movement. A steep starting angle also exposes the floor.
 path(1,'floorCompass','俯看地紋回正','rest',3.5,[
   [0,5.24,.82,-32,38,7.38,.02,5],[390,4.73,.88,0,36,7.02,0,2],
   [720,3.54,.99,21,22,6.2,-.14,-2],[1000,2.73,1.08,26,6,5.15,-.29]
 ]);
 path(1,'vaultDrop','高台急降緩收','return',3.3,[
   [0,6.84,1.45,24,33,10.42,.39,-5],[165,4.69,1.12,16,17,7.6,.18,-3],
   [390,1.84,1.31,5,-5,4.59,.04,1],[610,1.51,1.46,0,-7,3.83,.01,2],
   [1000,1.25,1.54,-7,1,3.62,-.15]
 ]);
 path(1,'kneelRise','貼地抬向頂光','lift',3.3,[
   [0,.85,.33,18,-3,3.39,-.2,2],[170,1.99,1.06,13,-11,4.1,-.12],
   [360,2.89,1.34,2,-12,5.14,0,-1],[1000,4.66,2.08,-12,-7,8.8,.08]
 ]);
 path(1,'pivotBank','斜軸反擺收正','flow',3.3,[
   [0,2.36,1.16,-31,-6,4.25,-.31,-6],[375,1.61,1.36,-3,2,3.68,.12,1],
   [735,1.07,1.64,19,6,3.32,.28,6],[1000,1.18,1.57,24,4,3.64,.33]
 ]);
 path(1,'craneLock','定身升降換景','hold',3.8,[
   [0,2.73,1.05,9,-7,5.14,.24],[290,2.73,1.05,6,1,5.42,.24],
   [770,2.73,1.05,-7,24,5.86,.24],[1000,2.73,1.05,-9,27,5.98,.24]
 ]);
 path(1,'balconyHook','上層繞角下探','lift',4.2,[
   [0,3.62,1.15,32,27,6.42,.51,4],[330,3.87,1.18,6,22,6.79,.28,2],
   [570,3.17,1.14,-24,15,5.99,-.09,-3],[1000,1.01,1.63,-19,2,3.75,-.29]
 ]);
 path(1,'skyExit','近身拔高俯瞰','peak',3.7,[
   [0,1.47,1.43,-17,0,3.85,-.27],[340,1.81,1.27,-12,11,4.38,-.25],
   [635,3.78,1.08,-3,27,6.55,-.12],[1000,7.77,.92,5,39,10.23,.02]
 ]);
 // Depth, lighting and screens. Keep the subject in the opposite third
 // when a wall is revealed. In the tunnel move the head stays the same
 // size while the camera walks almost twice the focal distance.
 path(2,'screenHandoff','主唱讓出側幕','rest',3.4,[
   [0,1.13,1.57,2,1,3.86,0],[410,2.72,1.11,-7,3,5.36,.28],
   [725,4.34,1.32,-19,4,7.53,.5],[1000,4.51,1.36,-28,4,7.84,.55]
 ]);
 path(2,'wingCorridor','穿過側翼光廊','return',3.7,[
   [0,5.47,1.67,-31,-4,10.91,-.49,-3],[355,3.3,1.26,-28,-5,7.53,-.36,-1],
   [700,2.69,1.12,-11,-2,4.99,-.18,1],[1000,2.67,1.11,9,2,4.04,.04]
 ]);
 path(2,'tunnelPortrait','定幅壓縮背景','hold',3.6,[
   [0,1.53,1.4,18,1,3.04,.27],[530,1.53,1.4,13,1,5.03,.27],
   [1000,1.53,1.4,7,1,7.42,.27]
 ]);
 path(2,'lampVeil','燈影掠過肩頭','rest',3.1,[
   [0,1.41,1.44,17,4,4.86,-.37],[290,1.32,1.49,13,4,4.67,-.28],
   [675,1,1.63,-6,2,4.19,.01],[1000,.81,1.69,-16,1,3.96,.18]
 ]);
 path(2,'trussWindow','桁架探出全台','lift',3.6,[
   [0,3.15,1.11,26,7,6.9,.3],[275,3.49,1.18,17,10,7.68,.24],
   [675,5.64,1.44,2,14,9.96,-.16],[1000,6.16,1.56,-13,12,10.31,-.39]
 ]);
 path(2,'crowdSink','回落人海','peak',4.1,[
   [0,2.89,1.1,19,17,6.18,.22],[350,4.52,1.05,11,22,8.76,.13],
   [770,7.07,1.47,-2,5,12.64,0],[1000,7.61,1.65,-4,-1,13.66,0]
 ]);
 path(2,'horizonSlide','全場平移急停','flow',3.7,[
   [0,5.91,1.32,-28,8,10.45,-.53],[220,5.4,1.26,-20,8,10.03,-.37],
   [580,5.11,1.19,12,8,9.66,.32],[745,4.86,1.17,22,8,9.03,.52],
   [1000,4.73,1.17,23,8,8.97,.52]
 ]);
 // Match the inflection, not the entire duration, to a beat. Keep the
 // last key free to continue across the rest of a sustained phrase.
 path(3,'doublePress','兩段進逼','flow',2.8,[
   [0,3.84,1.15,9,4,6.37,-.29],[238,1.92,1.25,8,2,4.56,-.2],
   [315,1.89,1.26,8,2,4.52,-.2],[475,.81,1.7,6,1,3.66,-.11],
   [1000,.94,1.65,1,0,3.74,.06]
 ]);
 path(3,'stepRelease','三級拉開','peak',3.6,[
   [0,.91,1.67,-10,2,3.11,.11],[207,1.75,1.3,-7,2,4.13,.16],
   [273,1.8,1.29,-6,2,4.15,.16],[413,3.23,1.11,-2,3,5.78,.18],
   [479,3.3,1.1,0,3,5.84,.18],[620,5.95,1.42,8,8,9.59,.25],
   [1000,6.78,1.68,15,13,11.68,.36]
 ]);
 path(3,'snapRecoil','急推回彈','return',2.5,[
   [0,2.91,1.13,-13,-4,5.71,.27,-3],[185,.71,1.71,-6,0,3.33,.05],
   [360,1.35,1.44,0,2,3.89,-.08,1],[1000,1.16,1.6,9,4,3.82,-.31]
 ]);
 path(3,'delayedBurst','停頓後大拉','lift',3.1,[
   [0,1.24,1.53,15,4,3.64,.26],[455,1.02,1.61,12,3,3.33,.24],
   [565,1.05,1.6,11,3,3.35,.23],[810,5.42,1.16,-7,4,9.45,.04,-3],
   [1000,6.14,1.34,-14,6,10.88,-.13,-2]
 ]);
 path(3,'brushReturn','橫甩回扣','flow',3.3,[
   [0,1.71,1.34,27,4,4.31,.45,4],[245,3.51,1.12,10,6,6.78,.03,1],
   [450,3.75,1.13,-18,5,6.94,-.46,-4],[700,2.67,1.08,-23,1,5.35,-.26,-2],
   [1000,1.63,1.36,-8,-3,4.17,.03]
 ]);
 path(3,'catchDown','俯衝定格','return',2.7,[
   [0,3.42,1.12,21,29,5.88,-.19,5],[315,1.11,1.61,1,1,3.53,-.03],
   [450,.85,1.67,-3,-2,3.35,0],[1000,.84,1.68,-3,-2,3.35,0]
 ]);
 path(3,'swellBack','先退後衝','peak',3.6,[
   [0,2.31,1.08,-21,2,4.64,-.28],[315,5.47,1.62,-7,14,9.22,-.11],
   [525,5.94,1.69,0,16,9.86,0],[815,1.93,1.25,16,-4,4.51,.19,-2],
   [1000,1.12,1.59,18,-3,3.55,.31]
 ]);
 const choices=[
   ['shoeRise','腳步帶到眼神'],['waistRise','腰際仰收'],['armFollow','手邊橫移'],
   ['shoulderTurn','側肩回望'],['sideSnap','側面急收'],['pitLift','越過前排'],
   ['lowTraverse','低位斜移歸中'],['gestureOpen','手邊帶出舞台'],['handInsert','手部特寫'],
   ['shoulderInsert','肩線特寫'],['shoeInsert','腳步特寫'],
   ['pulseDuo','重音兩連切'],['pulseTrio','重音三連切'],['pulseQuartet','重音四連切'],
   ...Array.from(moves.values(),m=>[m.id,m.name])
 ];
 const labels=new Map(choices);
 const pulseCount=id=>id==='pulseDuo'?2:id==='pulseTrio'?3:id==='pulseQuartet'?4:0;
 const details=['handInsert','shoulderInsert','shoeInsert'];
 const paths=['shoeRise','waistRise','armFollow','shoulderTurn','sideSnap','pitLift','lowTraverse','gestureOpen',...moves.keys()];
 const wides=new Set(['pitLift','gestureOpen',...Array.from(moves.values()).filter(m=>m.keys.some(k=>k[1]>=4.36)).map(m=>m.id)]);
 const wide=id=>wides.has(id);
 const lower=new Set(['shoeRise','armFollow','waistRise','gestureOpen','cuffArc','hemSwing','kneelRise']);
 const available=id=>!lower.has(id)||!partial(globalThis.window?.PerformerSource?.getState?.());
 const isDetail=id=>details.includes(id);
 const isPath=id=>paths.includes(id);
 const partial=input=>input&&input.mode!=='default'&&(input.mode==='camera'||input.bottomEdge||
   input.calibration?.usingHead||input.calibration?.uncertain||input.calibration?.heldFeet||!input.ready);
 function retime(rig,seconds){
   const keys=rig.keys,n=pulseCount(rig.soloLens);
   if(!n||keys.length!==n+1||keys[0].at||keys[n].at!==1000||keys.slice(1,n).some(k=>!k.cut))return;
   // Retain the opening beat spacing when extending the last hold.
   // Shorten the earlier holds only if they no longer fit.
   const scale=Math.min(rig.seconds/seconds,(n===4?790:690)/keys[n-1].at);
   for(let j=1;j<n;j++)keys[j].at=Math.max(keys[j-1].at+1,Math.round(keys[j].at*scale))
 }
 // The professional preset has real edit points too. Preserve a cut on a
 // key when the operator moves that key, and through a save / restore.
 function build(id,span,sign,variation=.5){
   if(!labels.has(id))return null;
   const side=sign<0?-1:1,amount=clamp(variation),keys=[];
   const seconds=Math.max(.01,span.end-span.start);
   const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),bank=Math.min(6,rollCapFor());
   const key=(at,h,y,yaw,elev,d,x,roll=0,cut=false)=>{
     const v=[h,y,side*clamp(yaw,-cap,cap),elev,d,side*x,side*clamp(roll,-bank,bank)];
     keys.push({at,v:v.map((z,i)=>limitAxis(z,i)),...(cut?{cut:true}:{})})
   };
   const rig={choice:id,soloLens:id,name:labels.get(id),keys,seconds,curve:'smooth',
     stationary:true,after:'hold',cueClock:{start:span.start,duration:seconds}};
   // Time the reveal in seconds. A long line adds a hold after the tilt,
   // not several extra seconds looking down at the floor.
   const reach=t=>Math.round(1000*clamp(t/seconds,.04,.78));
   const move=moves.get(id);
   if(move){
     // The small variation is a camera move in depth. Do not offset a hand
     // or a shoe relative to its mark, or turn a real stop into a drift.
     const depth=.94+.12*amount;
     const beat=clamp(track.beat||.5,.29,.84);
     const timed=id==='doublePress'?[475,beat*2]:id==='stepRelease'?[620,beat*3]:
       id==='snapRecoil'?[185,beat]:id==='catchDown'?[450,beat*2]:
       id==='delayedBurst'?[810,seconds-beat]:move.group===0&&move.feel!=='hold'?[330,1.14]:
       id==='kneelRise'?[360,1.39]:null;
     const clock=at=>{
       if(!timed)return at;
       const [anchor,time]=timed;
       const hit=clamp(time/seconds,.005,id==='delayedBurst'?.9:Math.min(.76,anchor*.0012))*1000;
       return Math.round(at<=anchor?at*hit/anchor:hit+(at-anchor)*(1000-hit)/(1000-anchor))
     };
     for(const [at,h,y,yaw,elev,d,x,roll] of move.keys)key(clock(at),h,y,yaw,elev,d*depth,x,roll);
     if(move.group===3)rig.curve='ease';
     return rig
   }
   switch(id){
     case 'shoeRise':{
       const n=reach(1.54+.35*amount);
       key(0,.69,.265,-14,-1,2.88,-.13,-2);
       key(Math.round(n*.24),.91,.444,-10,-3,3.06,-.07,-1);
       key(Math.round(n*.58),1.37,1.155,4,-7,3.6,.14,1);
       key(n,1.1,1.58,16,-3,3.22,.3);
       key(1000,.79+.25*amount,1.71,24,1,3.08,.36);
       break
     }
     case 'waistRise':{
       const n=reach(1.05+.4*amount);
       key(0,.96,1.037,31,-10,2.76,.2,-3);
       key(Math.round(n*.36),1.16,1.22,23,-9,2.91,.24,-2);
       key(n,1.34,1.47,9,-5,3.19,.21);
       key(1000,.93+.22*amount,1.64,-13,3,3.55,.32);
       break
     }
     case 'armFollow':{
       const n=reach(1.25);
       key(0,.81,.983,14,4,3.01,-.45,3);
       key(Math.round(n*.33),.96,1.09,21,3,3.22,-.31,2);
       key(n,1.69,1.31,28,2,4.37,.21);
       key(1000,1.46+.38*amount,1.41,6,1,4.71,.38);
       break
     }
     case 'shoulderTurn':{
       const n=reach(1.02);
       key(0,.54,1.445,36,8,3.61,-.42,-2);
       key(Math.round(n*.28),.56,1.468,34,7,3.51,-.38,-1);
       key(n,.93,1.654,22,5,3.22,-.18);
       key(1000,1.24+.23*amount,1.505,-10,1,3.94,.28);
       break
     }
     case 'sideSnap':{
       const n=reach(.31+.19*amount);
       key(0,2.35,1.12,-28,-3,4.5,.08);
       key(n,.86,1.687,-23,2,2.63,.33);
       key(1000,1.14,1.58,-6,4,3.04,.43);
       rig.curve='ease';break
     }
     case 'pitLift':
       // Rise above the front rows before approaching the stage along an arc.
       key(0,6.62,1.36,-18,-1.4,13.45,-.24);
       key(245,7.23,1.76,-13,13,11.78,-.19);
       key(528,5.24,1.43,-4,22,9.37,-.08);
       key(831,3.12,1.13,9,10,6.12,.18);
       key(1000,2.73,1.09,12,5,5.64,.23);break;
     case 'lowTraverse':
       // Track sideways below the eye line and let the diagonal settle.
       key(0,3.62,1.17,-33,-7,6.96,-.47,-4);
       key(283,3.06,1.12,-22,-7.4,5.66,-.32,-3);
       key(635,2.15,1.29,4,-8,4.23,.15,1);
       key(836,1.57,1.44,15,-4,3.65,.19,.6);
       key(1000,1.27,1.55,21,-1,3.35,.04);break;
     case 'gestureOpen':{
       // Start at the outside hand, clear the shoulders promptly, then
       // open up negative space for the stage and side screen.
       const n=reach(.95);
       key(0,.61,1.055,21,1,3.5,-.62,2);
       key(Math.round(n*.43),.95,1.36,19,2,3.58,-.41,1);
       key(n,1.14,1.585,14,4,3.74,-.2);
       key(n+Math.round((1000-n)*.46),2.86,1.14,-4,11,6.04,.14);
       key(1000,5.28+.78*amount,1.55,-24,15,9.85,.42);break
     }
     case 'handInsert':
       key(0,.55,1.039,16+amount*8,6,3.25,-.64,3);
       key(1000,.50,1.075,26,3,3.04,-.59,1);break;
     case 'shoulderInsert':
       key(0,.43,1.544,36,-3,3.3,-.64,-3);
       key(1000,.47,1.592,28,0,3.14,-.51,-1);break;
     case 'shoeInsert':
       key(0,.68,.278,-24,-1,3.08,-.16,2);
       key(1000,.56,.236,-12,-1,2.74,.11);break;
     case 'pulseDuo':case 'pulseTrio':case 'pulseQuartet':{
       // The operator chooses a count. Follow measured attacks where the
       // cue fits them, otherwise advance one beat at a time on a live TAKE.
       const n=pulseCount(id);
       const hits=track.cutAccents?.find(p=>p.times.length===n&&Math.abs(p.times[0]-span.start)<.13&&
         p.times[1]-span.start>=.23&&p.times.at(-1)<span.end-.21);
       const step=Math.min(clamp(track.beat||.48,.3,.67),seconds/n);
       const at=i=>Math.round(1000*(hits?hits.times[i]-span.start:step*i)/seconds);
       key(0,2.89,1.08,-26,6,6.15,-.31);
       if(n>=3)key(at(1),.61,1.033,24,5,3.58,-.61,3,true);
       key(at(n===2?1:2),.84,1.69,-12,1,3.16,.3,0,true);
       if(n===4){
         key(at(3),5.68,1.63,16,12,10.4,-.06,0,true);
         key(1000,4.32,1.34,4,7,8.72,0)
       }else key(1000,1.18,1.57,11,2,4.12,.38);
       rig.curve='ease';break
     }
   }
   return rig
 }
 function pose(out,rig,u=0){
   const id=rig.soloLens;
   if(!id||rig.aimMode||rig.house||track.world.scene==='studio')return;
   // Use the existing world-space prop pool. The key light stays on the
   // performer as the foreground drifts through the edge of the picture.
   if(id==='lampVeil'||id==='trussWindow'){
     out.foreground=id==='lampVeil'?'pullFocus':'trussReveal';
     out.frontPhase=u;
     if(id==='lampVeil'&&rig.aperture==null){
       out.aperture=mix(4.2,1.4,smooth(.05,.55,u));
       out.bokehBoost=.55;
     }
   }
   const detail=out.y+out.h*.5<1.91;
   out.bodyDetail=detail||isDetail(id)||!!pulseCount(id);
   if(rig.edited)return;
   const input=window.PerformerSource?.getState?.();
   if(!input||input.mode==='default')return;
   const anchor=input.mode==='spout'&&window.StagePoints?.focus(input);
   const points=anchor?.points,shoulder=points?.shoulders,waist=points?.waist;
   const leg=id==='shoeRise'||id==='shoeInsert'||id==='kneelRise';
   const cropped=partial(input);
   // A cut off at the bottom of the input isn't a pair of feet. Take a
   // useful shoulder / waist framing on partial sources. Never reposition
   // the actor or invent a tracked fingertip.
   const weight=1-smooth(1.18,1.68,out.y);
   if(cropped&&(detail||weight>0)){
     out.y=mix(out.y,shoulder?.y??1.28,weight);
     out.h=Math.max(out.h,1.52*weight+.36);
     out.x*=1-.6*weight
   }else if(!leg){
     const dy=shoulder?clamp(shoulder.y-1.51,-.26,.21):0;
     out.y+=mix(waist?clamp(waist.y-1.04,-.24,.2):0,dy,smooth(1,1.48,out.y));
     if(detail&&!shoulder&&!waist)out.h=Math.max(out.h,.96)
   }
   // Apply the same lateral correction used by portrait cameras, tapering
   // to zero at the planted foot. Normal shoulder marks have metric units.
   if(input.external){
     const x=out.x;
     followSpoutPortrait(out,input);
     out.x=mix(x,out.x,smooth(.25,1.49,out.y))
   }else if(shoulder||waist){
     const x=mix(waist?.x||0,shoulder?.x||0,smooth(1,1.48,out.y));
     out.x-=clamp(2*x*Math.cos(out.yaw)/(ratio*out.h),-.38,.38)*smooth(.26,.94,out.y)
   }
   out.side=Math.abs(out.x)<.18?0:Math.sign(out.x)
 }
 // Keep each run an indivisible set of PGM cuts inside the existing
 // musical cues. Cue indices and lighting clocks must not move with the film
 // edit, especially where an upbeat straddles a chorus downbeat.
 const at=(s,t)=>s?.inserts?.find(c=>c.start<=t&&t<c.end);
 function assign(list,style,history){
   if(!list.length||track.world.scene==='studio'||track.musicOnly||!opts.fx||style.key==='cinema'||
      opts.roam==='fixed'||locks[opts.frame]||quickTweaks.steady||quickTweaks.lessFx||
      quickTweaks.moreSinger||editedStarts||style.key==='minimal'||
      opts.autoCut!=='style'&&opts.autoCut!=='cut')return;
   const seed=track.world.seed^Math.imul(showSeed+1,7919)^history.salt();
   const pick=dice(seed^0x62ba713);
   const blocked=(s,i)=>!s||s.cueEdit||s.split1x3||s.linkedMotion||list[i-1]?.linkedMotion||
      s.emptyStage||s.venueShot||s.key||s.rig.soloLens||s.rig.concertLens||s.rig.defocus||
      (s.rig.clock&&s.specialMove!=='bridgePush')||s.rig.formation||s.rig.edited||s.rig.house||
      s.rig.mount&&s.rig.mount!=='free'||s.section==='ochisabi'||s.specialMove&&
      !['prePush','chorusRelease','bridgePush'].includes(s.specialMove);
   // On a partial feed a detail is reframed to a bust, which would
   // otherwise put two virtually identical portraits on consecutive hits.
   const partialFeed=partial(globalThis.window?.PerformerSource?.getState?.());
   const active=[];
   const forbidden=(t,sep)=>active.some(a=>Math.abs(a-t)<sep);
   // Keep a strong change of scale between pictures. A detail is a
   // short cutaway, never the frame that holds at the end of the run.
   const groups={
     2:[
       ['figuresLow','facesArc'],['handInsert','halvesShoulder'],['facesDown','vistasHall'],
       ['halvesHigh','figuresSide'],['shoulderInsert','halvesFan'],['shoeInsert','figuresJib'],
       ['vistasCrane','halvesHigh'],['halvesShoulder','facesDrift'],['figuresSide','vistasCrane']
     ],
     3:[
       ['figuresLow','handInsert','facesArc'],['halvesShoulder','facesTight','vistasHall'],
       ['shoulderInsert','figuresJib','facesDown'],['shoeInsert','halvesHigh','facesSlide'],
       ['vistasCrane','facesStill','figuresSide'],['facesArc','figuresLow','halvesFan'],
       ['handInsert','facesSlide','vistasCrane'],['figuresSide','halvesShoulder','facesUp']
     ],
     4:[
       ['figuresLow','handInsert','halvesHigh','facesSlide'],['halvesFan','facesDown','figuresJib','vistasHall'],
       ['shoulderInsert','figuresSide','facesStill','halvesHigh'],['shoeInsert','halvesHigh','facesArc','vistasCrane'],
       ['facesSlide','halvesShoulder','handInsert','facesDown'],
       ['vistasHall','handInsert','figuresLow','facesArc'],['halvesHigh','vistasHall','facesSlide','figuresSide']
     ]
   };
   const getTake=(id,start,end,side,rapid,accent)=>{
     const rig=labels.has(id)?build(id,{start,end},side,pick()):shotTemplate(0,id);
     if(!rig.soloLens){
       for(const {v} of rig.keys){
         v[2]=side*clamp(v[2],-sourceCapabilitiesFor().maxYawDeg,sourceCapabilitiesFor().maxYawDeg);
         v[5]=side*clamp(v[5],-.43,.43);
         v[6]=side*clamp(v[6],-rollCapFor(),rollCapFor())
       }
       // Short pictures have to settle at once. The final picture owns the
       // rest of the cue and follows its rail on the original song clock.
       const landing=rapid===accent?.times.length;
       if(landing){
         const duration=end-start;
         const travel=clamp(duration/5,.36,1);
         const from=.42*(1-travel);
         const keys=[0,.25,.5,.75,1].map(u=>({at:u*1000,v:interp(rig,from+u*travel)}));
         rig.keys=keys;rig.seconds=duration;rig.after='hold';rig.curve='smooth'
       }else rig.keys=[{at:0,v:interp(rig,.46)}];
       rig.stationary=true;rig.name=motionNames[id];rig.cueClock={start,duration:end-start}
     }
     return {rig,start,end,rapid,rapidCount:accent?.times.length||0,rapidSource:accent?.source}
   };
   const usedGroups=new Set(),usedLeads=new Set(),usage=[0,0,0,0,0];
   const gentle=style.key==='ballad';
   const duration=list.at(-1).end;
   const runBudget=gentle?1:clamp(Math.ceil(duration/56),1,5);
   const bursts=[];
   for(const accent of track.cutAccents||[]){
     const times=accent.times,n=times?.length;
     if(!Array.isArray(times)||!groups[n]||!times.every(Number.isFinite)||!Number.isFinite(accent.end)||!Number.isFinite(accent.score))continue;
     const a=times[0],c=times.at(-1);
     if(a<.55||c>duration-.43||accent.end<c||c-a>2.18||
       times.some((t,j)=>j&&(t-times[j-1]<.25||t-times[j-1]>.86)))continue;
     const f=track.flowAt?.(a);
     const drums=accent.source==='beats';
     const relief=f?Math.max(f.change||0,f.returnHit||0,f.lift||0,f.peak||0,.65*(f.rap||0)):0;
     const lift=f?.energy||0;
     if(f&&(lift<.16&&relief<.45||times.some(t=>track.flowAt(t)?.sustain>.63)))continue;
     if(gentle&&(n!==2||drums||accent.score<.8||relief<.42))continue;
     // Beat-only runs need more contrast than exact words. Vary picture
     // choices, not the timing of the selected musical attacks.
     const rank=accent.score+.075*relief+.038*lift+(accent.source==='words'?.055:0);
     if(rank<(drums?.865:.774)||drums&&relief<.26&&lift<.58)continue;
     bursts.push({accent,rank})
   }
   const splitRole=id=>isDetail(id)?'halves':compositions[id].group;
   for(const {accent,rank} of bursts.sort((a,b)=>b.rank-a.rank||a.accent.times[0]-b.accent.times[0])){
     const times=accent.times,n=times.length,a=times[0],c=times.at(-1);
     const gap=clamp(track.beat*68,23,39)+(n===4?5:0);
     if(active.length>=runBudget||forbidden(a,gap)||rank<.77+.013*active.length+.025*usage[n])continue;
     const i=list.findLastIndex(s=>s.start<=a),j=list.findLastIndex(s=>s.start<=c);
     if(i<0||j<i||j-i>1)continue;
     const first=list[i];
     let start=a;
     // Join a coincident cue, or leave enough time for the preceding picture.
     if(first.start>a-.38){
       if(a-first.start>.1)continue;
       start=first.start
     }
     if(start===first.start&&list[i-1]?.cueEdit)continue;
     if(blocked(first,i)||blocked(list[j],j)||first.inserts||list[j].inserts)continue;
     // End on a real cue boundary, never on the release of the last word.
     // An ordinary cut immediately after the accent can be absorbed. A new
     // section, authored cue or special camera always wins over the run.
     const settle=clamp(Math.max(3*track.beat,2.2*(c-times[n-2])),1.45,2.2);
     let last=j;
     if(list[j].end-c<settle){
       const next=list[j+1];
       if(blocked(next,j+1)||next.inserts||next.specialMove||next.rig.headline||
          next.section!==list[j].section||list[j].specialMove||next.end-c<settle)continue;
       last++
     }
     const final=list[last],end=final.end;
     if(end-c-final.length<settle&&list[last+1]?.cueEdit)continue;
     const before=start===first.start?list[i-1]:first,after=list[last+1];
     const initial=before&&history.sample(at(before,start-.001)?.rig||before.rig,start-.001);
     const exit=after&&history.sample(at(after,end)?.rig||after.rig,end);
     const allowed=(id,k)=>{
       const cue=times[k]<first.end?first:list[j],role=splitRole(id);
       return !(partialFeed&&isDetail(id))&&directorRuleFor(cue.section).shotPool.includes(role)&&
         (role!=='vistas'||style.allowVenueWide!==false)
     };
     const options=[];
     const side=pick()<.5?-1:1;
     for(const ids of groups[n]){
       if(!ids.every(allowed)||before?.rig.choice===ids[0]||after?.rig.choice===ids.at(-1))continue;
       const cuts=ids.map((id,k)=>getTake(id,k?times[k]:start,times[k+1]??end,k%2?-side:side,k+1,accent));
       // Compare both ends of each shot. A pan or mirror of a Live2D
       // portrait alone does not make a second picture.
       let prev=initial,clear=true;
       for(const cut of cuts){
         if(prev&&!history.distinct(prev,history.sample(cut.rig,cut.start))){clear=false;break}
         prev=history.sample(cut.rig,cut.end)
       }
       if(!clear||exit&&!history.distinct(prev,exit))continue;
       const head=splitRole(ids[0]),tail=splitRole(ids.at(-1));
       const cost=(usedGroups.has(ids)?2:0)+(usedLeads.has(ids[0])?1.45:0)+
         .21*ids.reduce((s,id)=>s+history.lastUse(id),0)+
         (before?.role===head&&!isDetail(ids[0])?.47:0)+(after?.role===tail?.64:0)+pick()*.43-
         (first.specialMove==='chorusRelease'&&head==='figures'?.52:0)-
         (final!==first&&final.specialMove==='chorusRelease'&&tail==='vistas'?.61:0);
       options.push({ids,cost,cuts})
     }
     if(!options.length)continue;
     const {ids,cuts}=options.sort((x,y)=>x.cost-y.cost)[0];
     for(let k=i;k<=last;k++){
       const s=list[k];s.inserts=cuts;
       if(k<last||end-c-s.length<settle){s.length=0;s.transition='cut'}
     }
     if(start===first.start&&i&&list[i-1].length){
       list[i-1].length=0;list[i-1].transition='cut'
     }
     active.push(a);usage[n]++;usedGroups.add(ids);usedLeads.add(ids[0])
   }
   if(gentle||partialFeed)return;
   // A single cutaway starts on a line or a beat and lasts about one to
   // two beats. Protect deliberately held notes and any manual transition.
   const singles=[];
   for(let i=1;i<list.length;i++){
     const s=list[i],f=track.flowAt?.(s.start);
     if(!f||blocked(s,i)||s.inserts||s.specialMove||s.rig.headline||
       s.end-s.start-s.length<2.75||list[i-1].length||list[i-1].cueEdit||s.start<5||
       s.section==='outro'||f.sustain>.67||forbidden(s.start,8)||
       !directorRuleFor(s.section).shotPool.includes('halves'))continue;
     const duration=clamp(track.beat*(f.attack>.52?1.5:2),.45,1.04);
     const score=.37*f.attack+.35*f.change+.23*f.pause+.15*f.lift+.11*f.rap+pick()*.28;
     if(score>.49)singles.push({s,duration,score,f})
   }
   const used=new Set(list.flatMap(s=>s.inserts?.map(x=>x.rig.choice)||[]));
   // This is an upper limit, not a list to complete. Once a cutaway has
   // aired it takes a stronger musical reason to interrupt another shot.
   const budget=Math.min(3,Math.ceil(list.at(-1).end/90),5-active.length);
   const threshold=.49+.035*active.length;
   const paths=list.filter(s=>isPath(s.rig.choice));
   let number=0;
   for(const {s,duration,score,f} of singles.sort((a,b)=>b.score-a.score)){
     if(number>=budget||score<threshold+.095*number)break;
     if(forbidden(s.start,27)||paths.some(p=>Math.abs(p.start-s.start)<5))continue;
     const affinity={handInsert:.23*f.rap+.22*f.attack,shoulderInsert:.27*f.pause+.21*f.change,
       shoeInsert:.26*f.lift+.18*f.energy};
     const best=details.filter(id=>!used.has(id))
       .map(id=>({id,rank:affinity[id]+pick()*.46-.19*history.lastUse(id)})).sort((a,b)=>b.rank-a.rank)[0];
     if(!best)break;
     const id=best.id;used.add(id);number++;
     s.inserts=[getTake(id,s.start,s.start+duration,pick()<.5?1:-1,0)];
     active.push(s.start)
   }
 }
 const group=id=>sections[moves.get(id)?.group]||'單人近景';
 return {choices,sections,group,available,wide,move:id=>moves.get(id),pulseCount,has:id=>labels.has(id),isDetail,isPath,paths,build,retime,pose,assign,at}
})();
