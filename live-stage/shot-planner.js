'use strict';
// Plan on the song clock. The only state carried across host document reloads
// is a bounded list of framing/move descriptions. Never store titles or lyrics.
globalThis.ShotPlanner=(()=>{
 const key='live-stage.aired.v1';
 let previous=[],current,ended=false,offset=0,lastIndex=-1;
 const prior=new Map();
 const hard=new Set(['trussReveal','pullFocus','hiddenCut','whipPan','lampVeil','trussWindow']);
 const big=new Set(['floorRush','skyJib','whipPan','hiddenCut','surgeIn','surgeOut','sweepIn','spiralOut','skimIn','pitLift','gestureOpen','skyExit','vaultDrop','stepRelease','swellBack','delayedBurst','crowdSink']);
 // Retain the bounded input to a particular performance. Restoring it must
 // not replace this session's list of songs or write synthetic airtime.
 const snapshot=()=>({offset,prior:[...prior]});
 function restore(data){
   if(!Number.isInteger(data?.offset)||data.offset!==(data.offset|0)||!Array.isArray(data.prior)||data.prior.length>1920||
      !data.prior.every(row=>Array.isArray(row)&&typeof row[0]==='string'&&row[0].length<=160&&
        Number.isFinite(row[1])&&row[1]>=0&&row[1]<=5))return false;
   offset=data.offset;prior.clear();
   for(const [word,weight] of data.prior)prior.set(word,weight);
   return true
 }
 function open(){
   let history;
   try{history=JSON.parse(sessionStorage.getItem(key))}catch{}
   previous=Array.isArray(history)?history.filter(row=>Number.isInteger(row?.n)&&Array.isArray(row.moves)).slice(-5):[];
   const n=previous.at(-1)?.n||0;
   // Saved cues were authored against a specific timeline. Do not retime that
   // timeline according to songs performed before this one.
   const meta=songSource.meta||{};
   let saved=false,version;
   if(!params.has('demo'))try{
     const id='livepv.switcher.show.'+encodeURIComponent((meta.id||'local-track')+'-'+meta.title+'-'+songSource.beatmap.duration);
     const cuts=localStorage.getItem(id+'.cutmap');
     saved=!!(JSON.parse(localStorage.getItem(id))?.length||cuts);
     if(cuts)version=JSON.parse(cuts)?.planner
   }catch{}

   offset=saved?0:Math.imul(n,0x51a27dc5);
   current={n:(n+1)>>>0,moves:[]};ended=false;lastIndex=-1;
   prior.clear();
   if(saved){restore(version);return}
   previous.forEach(({moves},i)=>{
     const weight=.68**(previous.length-i-1);
     for(const word of new Set(moves.slice(-384)))prior.set(word,(prior.get(word)||0)+weight)
   })
 }
 function broadcast(s,i,t){
   if(!current||!s||s.cueEdit?.locked)return;
   const insert=globalThis.SoloCamera?.at(s,t);
   const index=insert||i,live=insert||s;
   if(index===lastIndex||t-live.start<Math.min(.55,(live.end-live.start)*.35))return;
   lastIndex=index;
   const words=current.moves;
   words.push(live.rig.choice);
   if(!insert&&s.framePattern)words.push(s.framePattern);
   if(!insert&&s.framing)words.push(s.framing);
   if(i===0)words.push('open/'+s.rig.choice);
   if(s.key||s.split1x3)words.push(s.key?'double':'split');
   if(words.length>384)words.splice(0,words.length-384);
   try{sessionStorage.setItem(key,JSON.stringify([...previous.slice(-4),current]))}catch{}
 }
 function replay(t){
   if(!ended)return;
   ended=false;
   // A normal scrub, pause, stage rebuild or cue edit never changes the take.
   if(t>.6||bus.mode!=='auto'||bus.locked||editedStarts||plan.some(s=>s.cueEdit)||session.play)return;
   open();makeShow();syncControls()
 }
 const lastUse=id=>prior.get(id)||0;
 function feature(id,index,time){
   const f=read(time);
   const taste=unit(index,0x357b63^id.charCodeAt(0)*701);
   const recent=lastUse(id)*.24+(!index?lastUse('open/'+id)*.46:0);
   const fit=id==='eyePush'?.37+.19*f.sustain:id==='mirrorFloor'?.39+.2*f.sustain:
     id==='emptyStage'?.48+.24*f.pause:id==='coldOpen'?.62+.21*f.attack:.54+.15*f.lift;
   return taste+recent<fit
 }
 const none={density:0,rap:0,change:0,pause:0,returnHit:0,sustain:0,repeat:0,peak:0,energy:0,attack:0,lift:0};
 const read=t=>track.flowAt?.(t)||none;
 const unit=(i,salt)=>dice(track.world.seed^offset^Math.imul(showSeed+1,49451)^Math.imul(i+1,salt))();
 // Prefer an unbroken take across sustained notes and dense continuous bars.
 // Metered changes, breath gaps and returns are candidate cut points.
 function hold(t,p,breathing){
   if(breathing||p.label!=='verse'||opts.roam==='fixed'||editedStarts)return 1;
   const f=read(t),u=dice(track.world.seed^offset^Math.round(t*50))();
   // Leave room for the same shot through a continuous run. The section
   // hold cap, the musical boundaries and the operator's rate still win.
   if(u>.65&&Math.max(f.sustain,f.rap)>.65&&f.change<.28)return 1.9;
   return clamp(1+.41*f.sustain+.19*f.rap-.36*f.change-.25*f.returnHit+(u-.5)*.52,.74,1.63)
 }
 function boundary(t,target,len,priority){
   if(priority>=4||len<target*.66||opts.roam==='fixed'||quickTweaks.steady||track.world.scene==='studio')return 0;
   const f=read(t);
   return 1.45*f.returnHit+1.26*f.change+.4*f.attack-.86*f.sustain
 }
 function phrase(s){
   const a=read(s.start),b=read(s.start+(s.end-s.start)*.46),c=read(s.end-.28);
   const moments=[a,b,c],f={};
   for(const k in none)f[k]=Math.max(...moments.map(point=>point[k]));
   f.rap=.5*a.rap+.35*b.rap+.15*c.rap;
   f.returnHit=a.returnHit;f.change=Math.max(a.change,b.change*.65);
   f.pause=Math.min(a.pause,b.pause);
   if(track.musicOnly)f.rap=f.sustain=f.density=f.repeat=0;
   return f
 }
 // Score clean single-camera coverage against optional effects. A matching
 // phrase is evidence, never an obligation, even at the last refrain.
 function split(s,i,count){
   const f=phrase(s);
   if(f.pause>.45||f.sustain>.74||f.rap>.82)return false;
   const sync=f.repeat*.31+f.change*.28+f.attack*.14+f.peak*.18;
   const cost=1.045+lastUse('split')*.23+count*.18;
   return sync+unit(i,310513)*.44+unit(0,733021)*.25>cost
 }
 function exposure(s,i){
   if(s.rig.soloLens||s.rig.concertLens||s.rig.house||s.rig.formation||s.rig.edited||s.cueEdit?.locked||s.cueEdit?.cam!=null||s.cueEdit?.show?.motion)return false;
   if(opts.frequency==='often')return true;
   const f=phrase(s);
   const echo=f.sustain*.37+f.repeat*.27+.22*(1-f.attack)+.14*(1-f.energy)-.42*f.rap;
   const cost=.875+lastUse('double')*.2+(opts.frequency==='rare'?.18:0);
   return echo+unit(i,301489)*.44+unit(0,432989)*.21>cost
 }

 // Project the same rail, crop, flat-source limits and stage clearance as PGM.
 // Deliberately freeze performer tracking: no live VTS noise in a saved score.
 function sample(rig,t){
   const u=phase(rig,t),v=mountedFrame(rig,u,t);
   const [h,y,yaw,tilt,d,x,roll]=v;
   const p=safeLens({h,y,d,x,yaw:yaw*rad,elev:tilt*rad,roll:roll*rad,
     dolly:rig.dolly,crane:rig.crane,fixedFocal:!!(rig.dolly||rig.crane),house:rig.house,emptyStage:rig.emptyStage},track.world);
   if(p.fixedFocal)p.h=rig.keys[0].v[0]*d/rig.keys[0].v[4];
   if(rig.concertLens)ConcertLenses.pose(p,rig,u,t,v);
   const a=cameraInVenue(p,track.world.scene);
   const region=crop(a.h,a.y);
   return {crop:region,detail:region==='feet'||region==='hand'||region==='shoulder',z:Math.log2(a.h),x:a.x,eye:(1.76-a.y)/a.h,el:a.elev,pan:a.yaw,roll:a.roll,
     background:Math.log2(a.d/a.h),view:a.house?2:rig.emptyStage?1:0}
 }
 const abs=Math.abs;
 // Live2D stays parallel to the image plane. A change of yaw, roll or
 // backdrop can create parallax without changing the view of the singer.
 // Compare the vertical crop at the actual splice before rewarding motion.
 function crop(h,y){
   if(h<1.35&&y+h*.5<1.92)return y<.7?'feet':y<1.31?'hand':'shoulder';
   return h<.46?'eyes':h<1.12?'face':h<2.53?'bust':h<4.36?'full':h<7.5?'wide':'hall'
 }
 function distinct(a,b){
   if(a.view||b.view)return a.view!==b.view;
   if(a.detail||b.detail)return a.crop!==b.crop;
   const size=abs(a.z-b.z);
   return size>=.58&&(a.crop!==b.crop||size>=.88)
 }
 function distance(a,b){
   if(a.view!==b.view)return 2;
   return abs(a.z-b.z)*.89+abs(a.x-b.x)*.82+abs(a.eye-b.eye)*.85+
     abs(a.pan-b.pan)*.34+abs(a.el-b.el)*.74+abs(a.roll-b.roll)*.5+abs(a.background-b.background)*.26
 }
 // Travel is chosen once on the song clock. Keep taps, prop occlusion,
 // precise stop frames and the ends of the shot on their original marks.
 const hits={doublePress:[1,3],stepRelease:[1,3,5],snapRecoil:[1],catchDown:[2],
   delayedBurst:[3],kneelRise:[2],shoeRise:[3],waistRise:[2],armFollow:[2],
   shoulderTurn:[2],gestureOpen:[2],snap:[1]};
 const opticalLocks=new Set(['craneLock','tunnelPortrait','dollyZoom','lockedArc']);
 function canVary(r,s){
   if(!r||r.edited||r.clock||r.dolly||r.crane||r.aimMode||r.house||r.emptyStage||
      r.mount&&r.mount!=='free'||r.keys.length<2||r.keys.some(k=>k.cut||k.handles)||
      s.cueEdit?.locked||track.world.scene==='studio'||quickTweaks.steady||opts.roam==='fixed'||
      locks[opts.frame]||!opts.fx)return false;
   return !!(r.soloLens||r.concertLens||r.headline||r.take||r.drivePath)&&
     !['hiddenCut','whipPan','stillHold','lyricPass'].includes(r.choice)
 }
 function variation(r,s,f=phrase(s),version=0){
   if(!canVary(r,s))return r;
   const id=r.choice,m=globalThis.SoloCamera?.move(id);
   const keys=r.keys,last=keys.length-1;
   let seed=track.world.seed^offset^Math.imul(1+showSeed,7717)^Math.imul(Math.round(s.start*1000)+1,160831);
   for(let i=0;i<id.length;i++)seed=Math.imul(seed^id.charCodeAt(i),31);
   const rnd=dice(seed^Math.imul(version+1,0x1c4d5));
   const rise=(f.attack||0)*.43+(f.lift||0)*.24+(f.returnHit||0)*.33;
   const wait=(f.sustain||0)*.48+(f.pause||0)*.32;
   const late=clamp((rnd()-.5)*1.32+wait*.52-rise*.68,-.76,.76);
   const strength=r.soloLens?1:r.headline?.64:.48;
   const width=(rnd()-.5)*.54*strength;
   const pan=(rnd()-.5)*12*strength,slope=(rnd()-.5)*8.4*strength;
   const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),bank=rollCapFor();
   const hold=opticalLocks.has(id),prop=id==='lampVeil'||id==='trussWindow'||id==='trussReveal';
   const anchors=hits[id]||(m?.group===0&&m.feel!=='hold'?[2]:[]);
   const stops=[0,...anchors.filter(i=>i<last),last];
   const [top,side]=typeof stageClearance!=='undefined'&&stageClearance[track.world.scene]||[12,16];
   const moved=keys.map(({at,v:old,...props},i)=>{
     const v=old.slice(),u=at/1000;
     if(!stops.includes(i)){
       const a=keys[stops.findLast(j=>j<i)].at,b=keys[stops.find(j=>j>i)].at;
       const q=(at-a)/(b-a);
       at=Math.round(at+(b-a)*late*strength*q*(1-q))
     }
     if(!prop||i){
       const detail=old[1]+old[0]*.5<1.93;
       const fixed=id==='catchDown'&&i>=2||id==='dollyZoom';
       const range=Math.min(cap,Math.asin(clamp((side-.98)/v[4]))/rad);
       v[2]=clamp(v[2]*(1+width)+pan*(fixed?.58:.85-.42*u),-range,range);
       const down=Math.asin(clamp((.16-v[1])/v[4],-1,1))/rad;
       const up=Math.asin(clamp((top-.98-v[1])/v[4],-1,1))/rad;
       v[3]=limitAxis(clamp(v[3]*(1+width*.63)+slope*(detail?.33:1),down,up),3);
       if(!detail&&!hold&&!r.headline){
         v[5]=limitAxis(v[5]*(1+width*.85),5);
         // A height change at a splice can turn a clean full-to-half
         // edit into a jump cut. Keep both tails and all detail marks.
         if(i&&i<last&&r.soloLens&&v[0]>1.18&&v[0]<6.9&&m?.group!==0&&id!=='catchDown')
           v[0]=limitAxis(v[0]*(1+width*.36),0)
       }
       v[6]=clamp(v[6]*(1+width),-bank,bank)
     }
     return {...props,at,v}
   });
   if(moved.some((k,i)=>i&&k.at<=moved[i-1].at))return r;
   const out={...r,keys:moved};
   if(r.handheld)out.handheld=clamp(r.handheld*(.72+.55*rnd()),0,1);
   // Two-key moves have no intermediate time to shift. Insert one sampled
   // optical stop on the same path, leaving static and held lenses alone.
   if(last===1&&r.cueClock&&!r.take&&!anchors.length&&id!=='sideSnap'){
     const v=interp(out,.5);
     moved.splice(1,0,{at:Math.round(500+220*late),v})
   }
   return out
 }
 // Remember the resulting composition even when the next preset has a
 // different name. Live2D cannot turn a pan into a new face angle.
 function framing(a,mid,b,way){
   const slot=v=>v.x<-.2?'L':v.x>.2?'R':'C';
   const angle=mid.el>.3?'high':mid.el<-.09?'low':'level';
   return ['frame',a.crop,mid.crop,b.crop,slot(mid),angle,way].join('/')
 }
 function describe(s,r){
   const time=s.end-s.start;
   const a=sample(r,s.start),mid=sample(r,s.start+time*.5),b=sample(r,s.end);
   const zoom=b.z-a.z,travel=b.pan-a.pan,height=b.el-a.el;
   const side=mid.x>.17?'R':mid.x<-.17?'L':'C';
   const role=roleOf([2**mid.z]);
   const way=abs(zoom)>.42?(zoom>0?'pull':'push'):abs(height)>.19?'lift':
     abs(travel)>.32?'arc':abs(b.x-a.x)>.24?'slide':'hold';
   const ink=r.emptyStage||r.house?'room':side==='C'?'screen':side==='R'?'left':'right';
   const pattern=[r.soloLens||role,ink,way].join('/');
   const energy=(distance(a,mid)+distance(mid,b))/Math.max(time,1);
   return {rig:r,id:r.choice,role,a,b,mid,zoom,way,travel,ink,energy,pattern,framing:framing(a,mid,b,way),large:big.has(r.choice)}
 }
 function likeness(x,y){
   const path=.32*distance(x.a,y.a)+.38*distance(x.mid,y.mid)+.30*distance(x.b,y.b);
   return clamp(1-path*.94-abs(x.zoom-y.zoom)*.27-abs(x.travel-y.travel)*.2-abs(x.energy-y.energy)*.48)
 }

 function phraseLens(s,role,rnd,side){
   const family=routeGroups[role],options=rigRoutesFor(s.section,role,opts.fx);
   const pool=options.length&&rnd()<.31?options:family;
   const id=pool[Math.floor(rnd()*pool.length)],r=shotTemplate(s.id,id);
   const move=side*(.76+rnd()*.33),cap=sourceCapabilitiesFor().maxYawDeg;
   const span=s.end-s.start,bank=rollCapFor();
   const yaw=side*(.76+rnd()*.30);
   for(const {v} of r.keys){
     v[2]=clamp(v[2]*yaw,-cap,cap);
     v[5]=clamp(v[5]*move,-.49,.49);
     v[6]=v[0]<1.12?0:clamp(v[6]*side,-bank,bank)
   }
   r.curve=curveForShot(s.section,role,activeStylePersonality().key,opts.fx,rnd);
   r.take={start:s.start,duration:span,extent:clamp(span*opts.pace/r.seconds*(1.05+.66*rnd()),.26,1)};
   return r
 }
 function eligible(s,prev,isAuto){
   const r=s.rig;
   return isAuto(s)&&!s.cueEdit&&!s.emptyStage&&!s.venueShot&&!s.specialMove&&!s.linkedMotion&&!prev?.linkedMotion&&
     !s.split1x3&&!r.clock&&!r.formation&&!r.arena&&!r.house&&!r.defocus&&(!r.mount||r.mount==='free')
 }
 function candidates(s,i,list,isAuto,style,rnd,direction){
   const first=describe(s,s.rig),prev=list[i-1],next=list[i+1],f=phrase(s);
   const fixed=()=>[{...first,score:0,f}];
   if(!eligible(s,prev,isAuto)||prev?.cueEdit?.transition||s.end-s.start<1.5)return fixed();
   const roles=directorRuleFor(s.section).shotPool.filter(id=>id!=='emptyStage'&&
     !(id==='vistas'&&(quickTweaks.moreSinger||style.allowVenueWide===false)));
   const choices=[],seen=new Set(),side=rnd()<.5?1:-1;
   const accent=Math.max(f.returnHit,f.lift*.76,f.change*.72,s.arc.emphasis?.72:0);
   const punch=Math.max(f.peak,accent),quiet=1-f.energy;
   const active=opts.fx>1&&!quickTweaks.lessFx&&!quickTweaks.moreSinger&&style.key!=='minimal';
   const width=f.pause*.52+punch*.54+(s.arc.lead?.25:0)+(direction===0?.28:0);
   const offer=(x,w)=>{
     if(seen.has(x.id)||!roles.includes(x.role))return;
     seen.add(x.id);
     const isWide=x.role==='vistas',portrait=x.role==='faces'||x.role==='halves';
     const fast=clamp(x.energy*1.6);
     const aim=signature?.selected?signature.bias[s.section]?.[x.role]??signature.bias.all[x.role]??0:0;
     x.f=f;
     x.score=w+aim*2.8+rnd()*.67+(x.role===s.role?.2:0)+
       (isWide?width-.82:portrait?.28*quiet+.15*f.rap:.05)+
       fast*(.5*accent-.38*f.sustain-.4*f.pause)-.26*lastUse(x.id)-.12*lastUse(x.pattern)-.38*lastUse(x.framing);
     if(!i)x.score-=1.3*lastUse('open/'+x.id);
     if(x.large)x.score+=punch*.45-.38;
     if((direction===1&&portrait||direction===2&&x.way==='arc'||direction===3&&fast<.27))x.score+=.22;
     choices.push(x)
   };
   offer(describe(s,variation(s.rig,s,f)),s.rig.headline?.78:.46);
   if(s.alternate)offer(describe(s,variation(s.alternate,s,f)),.4);
   for(const role of roles){
     for(let pass=0;pass<(role===s.role?2:1);pass++){
       const sign=pass?-side:side;
       offer(describe(s,variation(phraseLens(s,role,rnd,sign),s,f)),.32)
     }
   }
   // A small, song-specific shortlist. A wide lens, steady frame and the
   // original shot can all beat the moving effects in the same search.
   const hasLine=!track.musicOnly&&opts.lyrics&&opts.typeStyle==='auto'&&opts.lyricLayout!=='single'&&hasVocalDuring(s.start,s.end);
   const insert=!prev?.length&&!s.length&&!prev?.cueEdit&&!next?.cueEdit;
   const scores={
     stillHold:.21+.44*f.pause+.31*f.sustain+.27*f.rap,
     longLens:.25+.34*quiet+.16*f.sustain,
     longHand:.17+.27*f.rap+.25*f.density,
     lockedArc:.2+.32*f.sustain+.17*f.peak,
     lyricPass:hasLine?.24+.27*f.density+.15*f.repeat:-1,
     skyJib:.06+.44*width+.14*f.lift,
     floorRush:.05+.43*accent+.25*f.rap,
     trussReveal:.09+.4*f.pause+.35*f.lift,
     dollyZoom:.11+.35*f.sustain+.23*f.peak,
     pullFocus:.04+.49*quiet+.21*f.pause,
     whipPan:.03+.48*f.change+.38*f.returnHit,
     hiddenCut:.05+.41*f.change+.24*f.rap
   };
   const rank=[];
   for(const [id,w] of Object.entries(scores)){
     if(w<0||s.end-s.start<ConcertLenses.minSeconds[id]||hard.has(id)&&!insert)continue;
     if(!active&&(big.has(id)||hard.has(id)||id==='dollyZoom'))continue;
     if((id==='whipPan'||id==='hiddenCut')&&w<.28)continue;
     rank.push({id,w,priority:w+rnd()*.77-.23*lastUse(id)})
   }
   for(const {id,w} of rank.sort((a,b)=>b.priority-a.priority).slice(0,3)){
     const r=ConcertLenses.build(id,s,rnd()<.5?1:-1,rnd());
     offer(describe(s,variation(r,s,f)),w-.12)
   }
   if(globalThis.SoloCamera&&track.world.scene!=='studio'&&!quickTweaks.lessFx&&!quickTweaks.moreSinger&&
      !next?.cueEdit&&!prev?.cueEdit&&s.section!=='outro'&&s.section!=='ochisabi'){
     // Rank independently from the rest of the director. Expanding the
     // catalogue must not perturb every earlier random decision or make a
     // particular effect inevitable. Audition one path per kind of movement.
     const r=dice(track.world.seed^offset^Math.imul(showSeed+1,7717)^Math.imul(i+1,160831));
     const span=s.end-s.start-(s.length||0);
     const styles={
       hold:.29+.41*f.sustain+.18*quiet-.19*f.rap,
       rest:.25+.35*f.pause+.17*quiet+.16*f.change,
       flow:.25+.35*f.rap+.16*f.density+.21*f.attack-.19*f.sustain,
       lift:.24+.32*f.lift+.19*f.change+.16*f.repeat,
       answer:.31+.25*f.change+.22*f.returnHit+.12*f.pause,
       return:.18+.37*f.returnHit+.24*f.attack+.15*f.rap,
       peak:.16+.37*punch+.26*f.lift+.14*f.peak
     };
     const byGroup=new Map();
     for(const id of SoloCamera.paths){
       const m=SoloCamera.move(id),group=m?.group??-1;
       const feel=m?.feel||(id==='sideSnap'?'return':id==='pitLift'||id==='gestureOpen'?'lift':'answer');
       const min=m?.min??(feel==='lift'?3.8:2.5);
       if(span<min||!SoloCamera.available(id))continue;
       const bold=feel==='return'||feel==='peak'||group===3;
       if(bold&&(!active||f.sustain>.78||Math.max(punch,f.attack,f.rap)<.38))continue;
       if(hard.has(id)&&(!insert||!active))continue;
       if(SoloCamera.wide(id)&&(!roles.includes('vistas')||style.allowVenueWide===false))continue;
       if(!m&&(!roles.includes('halves')||!roles.includes('faces')))continue;
       // Long travel and accented runs have fewer eligible phrases.
       // Score them while the music and room allow it.
       const scarce=(SoloCamera.wide(id)?.15:0)+(bold?.13:0)+Math.max(0,min-3)*.07;
       const w=styles[feel]+scarce,priority=w+r()*.72-.36*lastUse(id);
       if(!byGroup.has(group)||priority>byGroup.get(group).priority)byGroup.set(group,{id,w,priority})
     }
     for(const {id,w} of [...byGroup.values()].sort((a,b)=>b.priority-a.priority).slice(0,4)){
       const candidate=SoloCamera.build(id,s,r()<.5?1:-1,r());
       offer(describe(s,variation(candidate,s,f)),w)
     }
   }
   if(active&&roles.includes('vistas')&&roles.includes('halves')&&s.end-s.start>=3&&punch>.55){
     const pool=['sweepIn','surgeIn','spiralOut','surgeOut','skimIn'];
     const id=pool[Math.floor(rnd()*pool.length)];
     offer(describe(s,variation(headlineRig(id,s,side,false),s,f)),.05+.36*accent)
   }
   return choices.length?choices:fixed()
 }

 // Future candidates for this phrase share the same precomputed projections.
 // Look four cuts ahead, commit the first two and rescore the overlap.
 function grade(x,past){
   let cost=0;
   const tail=past.at(-1);
   if(tail){
     const gap=distance(tail.b,x.a);
     // The listener's eye can stay on the same side across a strong scale
     // change. Crossing a full screen without changing scale costs attention.
     const detail=abs(tail.b.z-x.a.z);
     if(!distinct(tail.b,x.a))cost+=3.6;
     cost+=Math.max(0,.92-gap)*2.35+Math.max(0,.56-detail)*.48;
     if(detail<.35&&abs(tail.b.x-x.a.x)>.71)cost+=.58;
     if(tail.role===x.role)cost+=.38;
     if(tail.ink===x.ink)cost+=.26;
     if(tail.way===x.way)cost+=.19;
     if(tail.large&&x.large)cost+=2.2;
     if(tail.rig.soloLens&&x.rig.soloLens)cost+=3.4;
     // Portraits of the same face can be repetitive even with a new pan.
     if(!x.rig.soloLens&&x.role==='faces'&&tail.role==='faces')cost+=1.15;
     if(tail.energy>.64&&x.energy>.64)cost+=.64;
     if(x.f.change>.45&&x.way!==tail.way)cost-=.23;
     if(x.f.returnHit>.38&&detail>.72)cost-=.34
   }
   for(let j=past.length-1;j>=0;j--){
     const p=past[j],age=past.length-j;
     if(x.rig.soloLens&&p.rig.soloLens&&age<=4){
       const same=SoloCamera.group(p.id)===SoloCamera.group(x.id);
       cost+=same?(age===2?1.72:.72):age===2?.56:.16
     }
     if(p.id===x.id)cost+=age<6?2.9:age<13?1.4:.47;
     if(x.large&&p.large&&age<4)cost+=1.3/age;
     if(age>12)continue;
     if(x.framing===p.framing)cost+=age<=5?1.35:.6;
     if(x.pattern===p.pattern)cost+=.86;
     if(age<=7)cost+=likeness(x,p)**2*(age<=3?1.85:.85);
     if(j>0&&tail&&p.way===x.way&&past[j-1].way===tail.way&&p.role===x.role)cost+=.52;
     if(j>1&&p.role===x.role&&past[j-1].role===tail.role&&past[j-2].role===past.at(-2).role)cost+=.42
   }
   return x.score-cost
 }
 function search(options){
   const chosen=[];
   for(let i=0;i<options.length;i+=2){
     let paths=[{score:0,tail:chosen.slice(-24)}];
     const n=Math.min(4,options.length-i),start=paths[0].tail.length;
     for(let j=0;j<n;j++){
       const next=[];
       for(const path of paths)for(const x of options[i+j]){
         next.push({score:path.score+grade(x,path.tail),tail:path.tail.concat(x)})
       }
       next.sort((a,b)=>b.score-a.score);
       paths=next.slice(0,6)
     }
     chosen.push(...paths[0].tail.slice(start,start+2))
   }
   return chosen
 }
 // Some detail rails begin at the shoes and only reach the head at their
 // last key. A short take plays the middle of the template, so an entire
 // vocal line can otherwise go by below the shoulders. Fit only the portion
 // actually on air. Leave the full recipe on the desk for manual inserts.
 function frameVocal(s){
   const r=s.rig;
   if(!r.take||!routes[r.choice]||!hasVocalDuring(s.start,s.end))return;
   const span=s.end-s.start;
   const frame=f=>interp(r,phase(r,s.start+span*f));
   const low=v=>v[1]+v[0]*.5<1.98;
   if(![.08,.25,.5,.75,.92].some(f=>low(frame(f))))return;
   const rising=frame(.95)[1]>=frame(.05)[1];
   const keys=[];
   for(let j=0;j<=16;j++){
     const f=j/16,v=frame(f);
     // A brief detail can lead into or follow a portrait. Open the frame
     // before lifting the optical axis, keeping the singer planted.
     const lead=clamp(((rising?f:1-f)*span+.04)/.52);
     const fit=lead*lead*(3-2*lead);
     const extra=Math.max(0,2.075-v[1]-.5*v[0]);
     v[0]+=extra*fit*.83;
     v[1]+=extra*fit*.585;
     keys.push({at:Math.round(f*1000),v})
   }
   s.rig={...r,keys,curve:'smooth',cueClock:{start:s.start,duration:span},seconds:span,after:'hold'};
   delete s.rig.take;
   s.role=roleAt(s.rig,s.start+.5*span)
 }
 function arrange(list,isAuto,style){
   if(opts.roam==='fixed'||locks[opts.frame]||quickTweaks.steady||!opts.fx||style.key==='minimal'||!list.length)return;
   const seed=track.world.seed^offset^Math.imul(showSeed+3,0xf14653);
   const direction=(seed>>>16)%4;
   const options=list.map((s,i)=>candidates(s,i,list,isAuto,style,dice(seed^Math.imul(i+1,0x1c4d5)),direction));
   const picks=search(options);
   for(const [i,x] of picks.entries()){
     const s=list[i];delete s.alternate;
     if(options[i].length===1&&s.rig===x.rig)continue;
     s.rig=x.rig;s.role=x.role;
     frameVocal(s);
     // Light follows an energy return even in a verse with no refrain.
     if(!quickTweaks.lessFx){
       if(x.f.returnHit>.53||x.f.peak>.66&&x.f.lift>.4)s.light='show';
       else if(x.f.pause>.45||x.f.sustain>.55&&x.f.energy<.48)s.light=x.f.energy<.4?'blue':'warm';
       else if(x.f.change>.58&&x.f.rap>.32)s.light='violet'
     }
     if(x.id==='lyricPass')s.focus='lyrics';
     else if(x.f.rap>.44||x.f.density>.8)s.focus='flow';
     else if(x.role==='vistas'&&x.f.peak>.53)s.focus='room'
   }
 }
 function finish(list){
   for(const s of list){
     delete s.alternate;
     const frame=describe(s,s.rig);
     s.framePattern=frame.pattern;s.framing=frame.framing
   }
 }
 return {open,snapshot,restore,canVary,variation,lastUse,sample,distinct,salt:()=>offset,feature,hold,boundary,broadcast,end:()=>ended=true,replay,split,exposure,arrange,finish}
})();
