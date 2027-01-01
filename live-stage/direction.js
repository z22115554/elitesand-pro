'use strict';
// The active shot, lighting envelope and motion all derive from the song clock.
// Rendering another camera or seeking never advances a separate simulation.
function lightAtTime(t,shot,i,look){
 if(track.world.scene==='studio')return 1;
 const {looks,sections,venues}=LiveStageDefaults.lighting;
 const preset=looks[look]||looks.venue;
 const previous=plan[i-1];
 const before=previous?.cueEdit?.light||previous?.light;
 const level=p=>sections[p?.section]??1;
 const from=previous?(looks[before]||preset).gain*level(previous):preset.gain*level(shot);
 const envelope=mix(from,preset.gain*level(shot),smooth(0,preset.rise,t-shot.start));
 const beat=Math.max(.24,track.beat||.5);
 const accent=Math.exp(-6*(((t-track.zero)%beat+beat)%beat)/beat);
 const {floor=.43,ceiling=1.32}=venues[track.world.scene]||{};
 const gain=quickTweaks.lessFx||!opts.fx?1:envelope*(1+preset.pulse*accent);
 return clamp(gain,floor,ceiling)
}
function groupForShot(rule,goal,last,random){
 const pool=rule.shotPool.filter(group=>group!=='emptyStage');
 if(locks[opts.frame])return locks[opts.frame];
 if(pool.includes(goal)&&goal!==last)return goal;
 const fresh=pool.filter(group=>group!==last);
 const groups=fresh.length?fresh:pool;
 return groups[Math.floor(random()*groups.length)]
}
function studioTake(ch,role,start,duration,index,rack){
 // Preserve an upright frontal portrait. At a fixed focal length the near
 // shield grows faster than the performer's face during a dolly.
 const [height,y,d,side,elev]=({
   faces:[.802,1.662,2.69,-.245,3.8],halves:[1.28,1.46,3.24,-.084,4.7],
   figures:[2.81,.995,5.01,-.06,4.5],vistas:[4.85,1.22,6.65,-.096,2.7]
 })[role];
 const endScale=index%3===1?1.103:.91;
 const v=[height,y,0,elev,d,side,0];
 const end=[height*endScale,y+(1-endScale)*.20,0,elev,d*endScale,side+.018,0];
 return {name:rack?'防噴網轉焦':endScale>1?'無影棚微退':'無影棚微推',choice:role+'Studio',
   studioPortrait:true,studioRack:rack,seconds:duration,curve:'ease',after:'hold',
   cueClock:{start,duration},keys:[{at:0,v},{at:1000,v:end}],edited:false}
}
function cutTo(s){
 s.length=0;s.transition='cut';s.linkedMotion=false
}
function legalMix(a,b){
 if(a.emptyStage||b.emptyStage)return true;
 const minJump=DIRECTOR_RULES.constraints.mixMinScaleJump;
 for(let step=0;step<=12;step++){
   const time=a.end-a.length*step/12;
   const p=snapshot(a.rig,time),q=snapshot(b.rig,time);
   const gap=Math.abs(SCALE_LEVEL[roleOf([p.h])]-SCALE_LEVEL[roleOf([q.h])]);
   if(gap<minJump||Math.abs(p.x-q.x)<.12+.21/p.h+.21/q.h)return false;
 }
 return true
}
// Fixed-focal camera paths. A key stores the look-at height, but our design
// points are lens height above the deck, range and azimuth in stage metres.
function concertMove(s,kind,sign,variant=0){
 const crane=kind==='crane',scene=track.world.scene;
 const duration=s.end-s.start;
 const range=clamp((duration*opts.pace)/3.8,.42,1);
 // Preserve the programmed travel on the desk. Automatic rails vary the
 // starting radius and landing size instead of saturating at the same stops.
 const depth=!crane&&s.arc?dice(track.world.seed^Math.round(s.start*100)^variant)():.5;
 const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
 const keys=[];
 const frame=(at,d,y,eye,angle,x)=>{
   const tilt=Math.asin(clamp((eye-y)/d,-.64,.64))/rad;
   keys.push({at,v:[d*focal,y,clamp(sign*angle,-cap,cap),tilt,d,sign*x,0]});
 };
 const broad=s.role==='vistas'||s.specialMove==='chorusRelease';
 // The angle of view remains constant throughout the track. A shorter take
 // changes the *length of the rail*, not the zoom or the song clock.
 const focal=crane?.818:broad?.69:.555;
 if(crane){
   const maxEye=({celestia:6.78,tidal:5.98,lumen:5.15,vermilion:6.44,glacier:6.92,kagura:3.67,
     nocturne:5.52,pocket:5.98,noel:5.9})[scene]||6.53;
   const top=2.81+range*(maxEye-2.81);
   const wide=variant%2===1;
   const lo=wide?5.6:4.66;
   const peak=wide?9.48:8.27;
   const turn=(wide?38:30)*range;
   frame(0,lo,1.10,.24+(1-range)*.72,turn,.12);
   frame(430,mix(lo,peak,.43),1.31,top*.44,turn*.38,.04);
   frame(1000,peak,1.63,top,-turn*.71,0);
 }else{
   const near=(broad?4.7:3.05)+(depth-.5)*1.38;
   const far=near+(broad?5.16:4.27)*range*(1.4-.8*depth);
   const wide=variant%2===0;
   const scale=scene==='kagura'?.64:1;
   const entry=scale*(wide?36:28),exit=scale*(wide?17:33);
   const low=wide?.32:.68;
   frame(0,far,broad?1.56:1.20,low,entry,broad?-.11:-.22);
   frame(1000,near,broad?1.15:1.405,wide?1.10:1.47,exit,broad?-.18:-.29);
 }
 const name=crane?'貼地搖臂升景':'定焦推軌';
 const choice=crane?'stageCrane':'stageDolly';
 motionNames[choice]=name;
 return {name,choice,[kind]:true,aperture:crane?4.5:5.1,seconds:duration,curve:crane?'smooth':'ease',
   after:'hold',cueClock:{start:s.start,duration},keys,edited:false}
}
// Both the director and the desk get the same physical keys. Use the scored
// take's full time range, not a small slice of the idle CAM's ping-pong loop.
const driveMotions=['snap','dive','boom','skim','swing','pendulum','rail','reveal'];
function driveRig(choice,s,sign,close=false){
 const rig=shotTemplate(0,choice);
 const duration=s.end-s.start,cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
 const roll=Math.min(15,rollCapFor());
 // In the build-up keep the entire path inside the bust / face lane.
 // Preserve the push rather than holding a clipped height until mid-shot.
 const peak=Math.max(...rig.keys.map(k=>k.v[0]));
 for(const {v} of rig.keys){
   if(close&&peak>2.4){
     const ratio=(2.4-1)/(peak-1),h=1+(v[0]-1)*ratio;
     v[4]=Math.max(2.02,v[4]*h/v[0]);v[0]=h;v[1]=1.984-h*.361;
   }
   v[2]=clamp(sign*v[2],-cap,cap);
   v[5]=sign*clamp(.43-(v[0]-1.5)*.06,.10,.44);
   v[6]=clamp(sign*v[6],-roll,roll);
 }
 // Level the camera *before* the close-up, including interpolated frames.
 for(const [i,{v}] of rig.keys.entries()){
   if(v[0]<1.12){
     v[6]=0;
     if(i)rig.keys[i-1].v[6]=0;
     if(i+1<rig.keys.length)rig.keys[i+1].v[6]=0
   }
 }
 if(choice==='snap')rig.keys[1].at=Math.round(clamp(2*track.beat/duration,.18,.43)*1000);
 return {...rig,name:motionNames[choice],seconds:duration,after:'hold',
   cueClock:{start:s.start,duration},curve:'linear',drivePath:true}
}
function accentRail(choice,name,start,duration,from,to){
 motionNames[choice]=name;
 return {name,choice,dolly:true,seconds:duration,curve:'smooth',after:'hold',
   cueClock:{start,duration},keys:[{at:0,v:from},{at:1000,v:to}],edited:false}
}
function mirrorFloorRig(start,duration){
 // Keep the horizon high and feet above frame centre. Solve pitch from
 // physical eye height instead of equating the look-at point with the camera.
 const mark=(eye,d)=>{
   const y=.42;
   return [d*.64,y,0,Math.asin((eye-y)/d)/rad,d,0,0]
 };
 return accentRail('mirrorFloor','高俯鏡面',start,duration,mark(4.51,7.50),mark(4.29,8.08))
}
const arenaMotions=[['arenaRise','側向搖臂揭幕'],['arenaBalcony','看台拉遠升景'],['arenaApron','台口低軌掠景']]
 .flatMap(([id,label])=>[[id,label+' · 左'],[id+'R',label+' · 右']]);
const audienceMotions=[['arenaStands','看台高位橫移 · 左'],['arenaStandsR','看台高位橫移 · 右']];
// The lens starts above the thrust, looking past the deck to the back truss.
// Keep a fixed focal length. Pull the later refrain further into the stands.
function arenaRig(s,choice,sweep=false){
 const side=choice.endsWith('R')?1:-1;
 const balcony=choice.startsWith('arenaBalcony'),stands=choice.startsWith('arenaStands');
 const rail=choice.startsWith('arenaApron')||stands;
 const tidal=track.world.scene==='tidal';
 const duration=s.end-s.start;
 const span=clamp(duration*opts.pace/4,.43,1);
 const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
 const name=(stands?audienceMotions:arenaMotions).find(([id])=>id===choice)[1];
 const slope=stands?.91:rail?.70:tidal?.733:.812;
 function mark(at,d,y,eye,yaw,shift){
   return {at,v:[slope*d,y,side*clamp(yaw,-cap,cap),Math.asin((eye-y)/d)/rad,d,side*shift,0]}
 }
 // For both cranes, move across frame while rising, leaving the central
 // visual axis clear. The low pass follows an actual straight track.
 let keys=stands?[
   mark(0,12.1,1.02,5.34,27,-.038),
   mark(1000,11.33,1.16,5.25,27-39*span,.024)
 ]:rail?[
   mark(0,7.8,1.69,.38,35,-.13),
   mark(1000,6.62,1.51,.84,35-34*span,-.02)
 ]:balcony?[
   mark(0,tidal?10.9:9.55,tidal?2.18:2.75,1.36,20,-.08),
   mark(1000,tidal?15.85:13.35,tidal?1.59:2.98,tidal?5.93:5.19,20-37*span,.035)
 ]:[
   mark(0,8.27,tidal?1.92:2.18,.63,26,-.12),
   mark(1000,tidal?12.24:11.84,tidal?2.33:2.78,4.68,26-36*span,.02)
 ];
 // Use the early cut to cross the apron. The first strong beat opens the
 // frame, then the jib clears the rows and drifts to the other side. Keep
 // the lens fixed even on the dive, and take the bank out over the audience.
 const release=sweep&&!rail&&duration>=3.6;
 if(release){
   const beat=clamp(track.beat||.5,.3,.8);
   const pickup=Math.max(0,(s.arc?.partObj?.start??s.start)-s.start);
   const hit=clamp((pickup+beat*.64)/duration,.18,.36);
   const bank=Math.min(rollCapFor(),balcony?5:7);
   const entry=balcony?mark(0,6.35,1.38,3.48,32,-.13):mark(0,4.86,1.22,.26,34,-.16);
   const open=mark(Math.round(1000*hit),tidal?8.56:8.08,1.84,balcony?.78:1.16,9,-.035);
   entry.v[6]=side*bank;open.v[6]=-side*bank*.26;
   const mid=mark(Math.round(1000*(hit+.38*(1-hit))),balcony?11.86:10.16,
     tidal?2.04:2.31,balcony?3.85:2.91,-9,.035);
   const end=keys[1];
   end.v[2]=-side*Math.min(cap,balcony?22:19);
   keys=[entry,open,mid,end];
   for(const {v} of keys)v[5]=0
 }
 motionNames[choice]=name;
 return {choice,name,keys,seconds:duration,curve:release?'smooth':'ease',after:'hold',cueClock:{start:s.start,duration},
   aperture:stands?.85:rail?3.4:1.45,edited:false,arenaSweep:release,arena:true,crane:!rail,dolly:rail}
}
function arenaEnabled(){
 return LiveStageDefaults.lighting.automaticLaserVenues.includes(track.world.scene)&&
   !quickTweaks.steady&&!quickTweaks.moreSinger&&!quickTweaks.lessFx&&opts.fx>0&&
   opts.roam!=='fixed'&&!locks[opts.frame]&&directorRuleFor('chorus').beat1Release&&
   directorRuleFor('chorus').shotPool.includes('vistas')
}
// Move an existing camera cut onto the pickup, never the musical event.
// Protect any manually edited times, drop-chorus holds and instrumental cues.
function arenaPickups(parts,starts){
 // Always derive the automatic map. cutMap uses editedStarts verbatim when
 // the operator moves a cue, preserving every unchanged pickup on reload.
 if(!arenaEnabled())return starts;
 const beat=track.beat,grid=track.audio.beats||[],min=2.43;
 const atBeat=t=>{
   const nearest=grid.findLast(b=>b<=t+.15);
   return Math.abs(nearest-t)<=.15?nearest:t
 };
 for(const [i,part] of parts.entries()){
   if(part.label!=='chorus'||!i||!['verse','pre_chorus','bridge'].includes(parts[i-1].label))continue;
   const j=starts.findIndex(t=>Math.abs(t-part.start)<=.16);
   if(j<2||starts[j-1]<parts[i-1].start-.16||part.end-part.start<beat*6)continue;
   const cut=starts[j],prev=starts[j-1],prior=starts[j-2],next=starts[j+1]??track.meta.duration;
   if(next-part.start<3*beat||sourceShots.beamGap?.end>=prior&&sourceShots.beamGap.start<next)continue;
   // Leave a full beat to read the darkness even after a fast wipe.
   const target=atBeat(cut-beat*(beat<=.5?2:1));
   const earliest=Math.max(prior+min,parts[i-1].start);
   const adjusted=Math.min(prev,target-min);
   if(adjusted<earliest-.001||target>=cut-.16)continue;
   if(adjusted<prev&&Math.abs(prev-parts[i-1].start)<.16)continue;
   starts[j-1]=adjusted;
   starts[j]=target;
   (sourceShots.pickups??=new Map()).set(target,part)
 }
 return starts
}
// Choose one existing take per light formation. A short white hit belongs to
// the camera already on air at its peak, never to a newly inserted cut.
function formationTakes(list,isAuto){
 const takes=new Map();
 if(track.world.scene==='studio'||quickTweaks.steady||quickTweaks.moreSinger||quickTweaks.lessFx||
    locks[opts.frame]||!opts.fx||typeof LiveLighting==='undefined')return takes;
 const events=LiveLighting.timeline?.()?.events||[];
 for(const event of events){
   if(!['whiteMatrix','eclipsePillars','strobeFreeze','iceLattice'].includes(event.effect))continue;
   let best=null,score=0;
   for(const [i,s] of list.entries()){
     const overlap=Math.min(s.end-s.length,event.end)-Math.max(s.start,event.start);
     if(overlap<Math.min(.42,(event.end-event.start)*.25)||takes.has(s)||s.emptyStage||
        s.split1x3||s.linkedMotion||list[i-1]?.linkedMotion||
        s.specialMove&&s.specialMove!=='chorusRelease'||!isAuto(s)||s.rig.mount&&s.rig.mount!=='free'||
        s.cueEdit?.key||s.cueEdit?.transition||(s.cueEdit?.atmosphere||opts.atmosphere||'auto')!=='auto'||
        !directorRuleFor(s.section).shotPool.includes('vistas'))continue;
     const weight=overlap*(s.role==='figures'||s.role==='vistas'?1.5:1);
     if(weight>score){best=s;score=weight}
   }
   if(best)takes.set(best,event.effect)
 }
 return takes
}
// A low lateral track gives the upper and lower banks different parallax.
// Design the rail in deck coordinates, then use the existing fixed-FOV dolly.
function formationRail(s,sign,effect,reverse,diagonal=false){
 const duration=s.end-s.start;
 const extent=clamp(duration*opts.pace/4,.36,1);
 // A close low rail sees only the floor haze under an overhead lattice.
 // Back up to the stalls so the physical scanner pair stays in the shot.
 const lattice=effect==='iceLattice';
 const z=lattice?12.35:reverse?6.55:7.1,outer=track.world.scene==='kagura'?3.64:4.32;
 const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
 const mark=(x,eye,depth=z)=>{
   const y=lattice?LiveLighting.rig[track.world.scene].truss[1]*.486:reverse?1.43:1.56;
   if(lattice){x=(x-2.92)*.87;eye=y+.34+(eye-.55)*.54}
   const d=Math.hypot(x,depth,y-eye);
   return [d*(lattice?Math.max(.58,y*.171):.71),y,sign*Math.min(cap,Math.atan2(x,depth)/rad),
     Math.asin((eye-y)/d)/rad,d,lattice?0:-sign*.09,0]
 };
 // Break up consecutive sideways passes. Approach on a diagonal through
 // the lower beams, without cropping the overhead lattice or moving a cue.
 const ends=diagonal&&!lattice?[mark(outer,2.62,z+1.4*extent),mark(outer-4.94*extent,.38,z-1.72*extent)]:
   reverse?[mark(outer-2.81*extent,.94),mark(outer,.39)]:
   [mark(outer,.45),mark(outer-2.81*extent,.64)];
 const rail=accentRail('formationRail',lattice?'看台橫移':'低角橫移',s.start,duration,...ends);
 rail.aperture=2.8;rail.formation=effect;rail.approach=diagonal&&!lattice;
 return rail
}
// Two of the designed openings move enough to stand in for the crane: the low
// arc that opens out and the dive. The low ceilings pull a high lens in until
// the wide becomes a body shot, so only offer one that the venue leaves intact.
function releaseTake(s,used){
 const seed=track.world.seed,duration=s.end-s.start;
 const yawCap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),rollCap=rollCapFor();
 for(let k=0;k<2;k++){
   const rig=chorusReleaseRig(s.start,duration,1+(seed+k)%2+(seed>>>7)%2*3,opts.fx);
   if(used.has(rig.name))continue;
   rig.cueClock={start:s.start,duration};
   for(const {v} of rig.keys){v[2]=clamp(v[2],-yawCap,yawCap);v[6]=clamp(v[6],-rollCap,rollCap)}
   const open=[0,.25,.5,.75,1].every(f=>{
     const t=s.start+duration*f,pose={...snapshot(rig,t),d:interp(rig,phase(rig,t))[4]};
     return cameraInVenue(pose,track.world.scene).d>=pose.d*.94
   });
   if(open){used.add(rig.name);return rig}
 }
}
// A real advance through the room combined with a focal-length change.
// Keep the optical axis on a mark just below the chin. Travel and banking
// belong to the camera, never to the performer's world transform.
const headlineMotions=[['surgeIn','全場急推'],['surgeOut','人像大拉遠'],['sweepIn','弧線俯衝'],
 ['spiralOut','旋升拉遠'],['skimIn','貼地突進'],['liveHand','手持跟拍']];
function headlineRig(id,span,sign,finale=false){
 const {start,end}=span,duration=end-start;
 const name=headlineMotions.find(([key])=>key===id)[1];
 const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),bank=Math.min(8,rollCapFor());
 const hand=id==='liveHand',out=id==='surgeOut'||id==='spiralOut';
 const spiral=id==='spiralOut',dive=id==='sweepIn',low=id==='skimIn';
 const [top,side,back]=(typeof stageClearance!=='undefined'&&stageClearance[track.world.scene])||[11,14,19];
 const far=Math.min(back-1.12,finale?18:14.1),wide=Math.min(finale?14.4:10.25,far*.86);
 const near=low?2.86:2.45,close=low?1.73:1.29;
 const keys=[],beat=clamp(track.beat||.5,.28,.82);
 const pickup=Math.max(0,(span.arc?.partObj?.start??start)-start);
 // With a pickup, open on the downbeat. Without it, give the move time
 // to read, then coast into the next phrase without a frozen last frame.
 const hit=pickup>0?clamp((pickup+beat*.88)/duration,.28,.70):clamp(beat*4/duration,.46,.74);
 for(let i=0;i<=12;i++){
   const u=i/12,k=u*u*(3-2*u),v=Math.min(1,u/hit);
   const travel=.72*v*v*(3-2*v)+.28*k;
   const f=out?travel:1-travel;
   const d=hand?3.5-.72*k:near+(far-near)*f;
   const h=hand?1.84-.46*k:close*Math.pow(wide/close,f);
   const yaw=hand?-13+22*k:dive?-6+38*f:spiral?-12+44*f:low?6-25*f:4*f;
   const safeYaw=Math.asin(Math.min(1,(side-1.12)/d))/rad;
   const maxYaw=Math.min(cap,safeYaw);
   const y=hand?1.45+.09*k:1.55;
   const high=Math.min(top-1.12,finale?7.6:5.9);
   const eye=hand?1.58-.32*k:low?.86+(Math.min(high,3.31)-.86)*f*f:
     dive||spiral?1.48+(high-1.48)*f*f:1.4+(Math.min(high,4.3)-1.4)*f;
   const tilt=Math.asin((eye-y)/d)/rad;
   const roll=(dive||spiral||low)?sign*bank*Math.sin(Math.PI*f)*(low?-.52:.87):0;
   keys.push({at:Math.round(1000*u),v:[h,y,sign*clamp(yaw,-maxYaw,maxYaw),tilt,d,0,roll]})
 }
 return {choice:id,name,keys,seconds:duration,curve:'smooth',after:'hold',cueClock:{start,duration},
   headline:true,stationary:true,handheld:hand?1:out?0:.43,arenaSweep:out&&span.specialMove==='chorusRelease',edited:false}
}
// Reserve a handful of phrase-length moves before matching the remaining
// cuts. Use a separate random stream so changing a transition or a lyric
// does not reshuffle all the camera choices in the following sections.
function scoreHeadlines(list,isAuto){
 const seed=track.world.seed^Math.imul(showSeed+1,0x5f356495)^(globalThis.ShotPlanner?.salt()||0);
 const random=dice(seed),used=new Map(),reserved=[];
 const poolFor=s=>directorRuleFor(s.section).shotPool;
 const available=(s,i)=>s.arc&&isAuto(s)&&!s.emptyStage&&!s.split1x3&&!s.linkedMotion&&!list[i-1]?.linkedMotion&&
   !s.cueEdit?.key&&!s.cueEdit?.transition&&!s.venueShot&&(!s.rig.mount||s.rig.mount==='free')&&
   !s.rig.clock&&!s.rig.defocus&&s.end-s.start-(s.length||0)>=2.52;
 const spaced=(i,j)=>Math.abs(i-j)>1&&Math.abs(list[j].start-list[i].start)>=6;
 const clear=i=>reserved.every(j=>spaced(i,j));
 const energy=s=>s.arc.partObj?.energy??s.feel?.drive??.5;
 const inward=['surgeIn','sweepIn','skimIn'],outward=['surgeOut','spiralOut'];
 const select=(i,options,finale=false,avoid)=>{
   const s=list[i],pool=poolFor(s),prev=list[i-1];
   const sign=prev?snapshot(prev.rig,s.start).yaw>0?-1:1:random()<.5?-1:1;
   const candidates=options.map(id=>{
     const rig=headlineRig(id,s,sign,finale);
     const role=roleAt(rig,(s.start+s.end)/2);
     if(!pool.includes(role))return null;
     const accent=id==='skimIn'&&s.feel?.mood==='accent'?.28:0;
     return {rig,role,score:random()+accent-2*(used.get(id)||0)}
   }).filter(Boolean).sort((a,b)=>b.score-a.score);
   if(!candidates.length)return;
   const {rig,role}=candidates.find(c=>c.rig.choice!==avoid)||candidates[0];
   if(s.rig.formation)rig.formation=s.rig.formation;
   used.set(rig.choice,(used.get(rig.choice)||0)+1);
   s.rig=rig;s.role=role;reserved.push(i);return rig.choice
 };
 const releases=[];
 for(const [i,s] of list.entries()){
   if(s.specialMove==='chorusRelease'&&available(s,i)&&poolFor(s).includes('vistas')&&
      poolFor(s).includes('halves')&&directorRuleFor(s.section).beat1Release)releases.push(i)
 }
 // Preserve some established crane openings. Let the last full refrain own
 // the longest run, even if a much quieter reprise follows it.
 const peak=Math.max(0,...releases.map(i=>energy(list[i])));
 const climax=releases.filter(i=>energy(list[i])>=Math.max(.46,peak*.78)).at(-1);
 let lastPush=null,lastRelease;
 for(const i of releases){
   const s=list[i],finale=i===climax,hot=energy(s)>=.46;
   if(!hot||!clear(i)||!finale&&climax!=null&&!spaced(i,climax))continue;
   if(!finale&&random()<.31)continue;
   const previous=list[i-1];
   const fromWide=previous&&snapshot(previous.rig,s.start).h>3;
   // A singer close-up should cut to the full room, or hold the mark and
   // reveal it. A lighting tableau needs a wide lens on the actual hit.
   const push=s.rig.formation?false:lastPush!=null?!lastPush:random()<(fromWide?.31:finale?.39:.66);
   lastRelease=select(i,push?inward:outward,finale,lastRelease);
   if(lastRelease)lastPush=push
 }
 const sections=new Map();
 for(const [i,s] of list.entries()){
   if(!available(s,i)||s.specialMove||s.rig.formation||s.rig.arena||!clear(i))continue;
   const part=s.arc.partObj;
   if(!part||!['verse','pre_chorus','chorus','interlude','intro'].includes(s.section))continue;
   if(!sections.has(part))sections.set(part,[]);
   sections.get(part).push({i,score:random()+(s.arc.emphasis?.38:0)+(s.feel?.mood==='accent'?.28:0)})
 }
 let lastHand=-Infinity,lastRun=-Infinity;
 for(const [part,slots] of sections){
   const slot=slots.sort((a,b)=>b.score-a.score).find(({i})=>clear(i));
   if(!slot)continue;
   const {i}=slot,s=list[i],pool=poolFor(s);
   const vocal=['verse','pre_chorus'].includes(s.section);
   if(vocal&&pool.includes('halves')&&s.start-lastHand>=32&&random()<.58){
     select(i,['liveHand']);lastHand=s.start
   }else if(!vocal&&pool.includes('vistas')&&pool.includes('halves')&&
       s.start-lastRun>16&&(part.energy??.5)>=.42&&part.end-part.start>=8){
     const prev=reserved.filter(j=>j<i&&list[j].rig.choice!=='liveHand').sort((a,b)=>b-a)[0];
     const push=prev==null?random()<.5:outward.includes(list[prev].rig.choice);
     select(i,push?inward:outward,s.arc.hook&&s.arc.last&&s.arc.emphasis);
     lastRun=s.start
   }
 }
}
function finishDirection(list){
 const refrains=list.filter(s=>s.specialMove==='chorusRelease'),releaseNames=new Set();
 let rises=0,tracksUsed=0,lastTrack=-5,formationSide=0;
 const arena=arenaEnabled(),aprons=new Set();
 let audienceUsed=false;
 const caps=sourceCapabilitiesFor(),limits=DIRECTOR_RULES.constraints;
 const white=track.world.scene==='studio';
 const style=activeStylePersonality();
 const isAuto=s=>!s.cueEdit?.locked&&s.cueEdit?.cam==null&&!s.cueEdit?.show?.motion&&!s.rig.edited&&opts.roam!=='fixed';
 const energetic=!white&&!quickTweaks.steady&&!quickTweaks.lessFx&&!quickTweaks.moreSinger&&
   !locks[opts.frame]&&opts.fx>0&&['rock','concert','fast'].includes(style.key);
 const recent=[],random=dice(track.world.seed^Math.imul(showSeed+1,0xb9db5)^(globalThis.ShotPlanner?.salt()||0));
 let lastDrive=-3;
 function chooseDrive(s,rule,sign){
   const build=s.section==='pre_chorus';
   const pool=(build?['snap','swing','pendulum','skim']:driveMotions)
     .map(id=>({id,score:random()-(recent.slice(-4).includes(id)?3:0)-
       .5*recent.filter(name=>name===id).length+(id==='snap'&&s.feel.mood==='accent'?.7:0)}))
     .sort((a,b)=>b.score-a.score);
   for(const {id} of pool){
     if((id==='boom'||id==='dive')&&s.end-s.start<3)continue;
     const rig=driveRig(id,s,sign,build);
     if(!rule.shotPool.includes(roleAt(rig,(s.start+s.end)/2)))continue;
     recent.push(id);return rig
   }
 }
 const formations=formationTakes(list,isAuto);
 for(const [i,s] of list.entries()){
   const rule=directorRuleFor(s.section);
   s.light=white?'venue':rule.lighting;
   if(s.emptyStage||!isAuto(s))continue;
   const duration=s.end-s.start;
   if(white){
     const portrait=s.role==='halves'||s.role==='faces';
     const rack=portrait&&duration>3.12&&(!i||list[i-1].section!==s.section||!list.some((p,j)=>j<i&&p.rig.studioRack));
     s.rig=studioTake(s.id,s.role,s.start,duration,i,rack);
     s.specialMove='';s.split1x3=false;s.linkedMotion=false;
   }else if(s.specialMove){
     // A pre-chorus push must arrive at its last key before the release, even at slow pace.
     const push=s.specialMove==='prePush';
     const span=push?Math.min(duration,rule.preChorusPushSeconds||3):duration;
     s.rig.cueClock??={start:s.end-span,duration:span};
     if(s.specialMove==='chorusRelease'&&!quickTweaks.steady&&(!s.rig.mount||s.rig.mount==='free')){
       const sign=s.rig.keys[0].v[2]<0?-1:1;
       // Alternate the base shots even on gentle songs. Reserve a broad
       // lens for lighting formations, arches and rings.
       const turn=!arena&&(refrains.length-refrains.indexOf(s))%2===0&&!formations.has(s);
       const release=turn&&releaseTake(s,releaseNames);
       if(release)s.rig=release;
       else if(arena){
         const choice=s.arc.index%2?'arenaBalcony':'arenaRise';
         const right=((track.world.seed^s.arc.index)&1)!==0;
         s.rig=arenaRig(s,choice+(right?'R':''),energetic&&!s.cueEdit?.key&&!s.split1x3)
       }else{
         const alternate=rises%2&&rule.shotPool.includes('vistas');
         s.rig=alternate?formationRail(s,sign,formations.get(s),true):concertMove(s,'crane',sign,Math.floor(rises/2));
         rises++
       }
       if(formations.has(s))s.rig.formation=formations.get(s);
       lastTrack=i
     }
   }else if(arena&&!audienceUsed&&s.arc.hook&&s.arc.last&&s.arc.progress>.55&&
       (s.role==='vistas'||s.role==='figures')&&!s.split1x3&&!s.linkedMotion&&!list[i-1]?.linkedMotion&&
       !s.cueEdit?.key&&(!s.rig.mount||s.rig.mount==='free')&&duration>=2.4&&i-lastTrack>=2){
     const yaw=snapshot(list[i-1].rig,s.start).yaw;
     s.rig=arenaRig(s,yaw<0?'arenaStandsR':'arenaStands');
     if(formations.has(s))s.rig.formation=formations.get(s);
     audienceUsed=true;
     lastTrack=i
   }else if(formations.has(s)){
     const before=snapshot(list[i-1]?.rig||s.rig,s.start);
     // A portrait-to-wide jump lets us trade sides. Between wider frames
     // prefer the side opposite the outgoing camera to protect the cut.
     const sign=formationSide&&before.h<2.53?-formationSide:before.yaw>=0?-1:1;
     const prior=list[i-1]?.rig,rail=prior?.choice==='formationRail';
     const lattice=formations.get(s)==='iceLattice';
     const vary=energetic&&!lattice&&duration>=3.6&&rail;
     // A mirrored lateral pan reads as the same shot on a flat performer.
     // Keep the overhead scanners in frame with the long balcony pull.
     // Short low tracks have room for a cut in height but not a full dive.
     if(arena&&rail&&duration>=2.4&&(lattice?prior.formation==='iceLattice':duration<3.6&&prior.formation!=='iceLattice')){
       s.rig=arenaRig(s,(lattice?'arenaBalcony':'arenaStands')+(sign>0?'R':''));
       s.rig.formation=formations.get(s)
     }else if(vary&&(prior.approach||((track.world.seed+i)&1))){
       s.rig=concertMove(s,'crane',sign,s.arc.index);
       s.rig.formation=formations.get(s)
     }else s.rig=formationRail(s,sign,formations.get(s),formationSide!==0&&s.arc.index%2===1,vary);
     formationSide=sign;
     lastTrack=i
   }else if(!quickTweaks.steady&&!locks[opts.frame]&&!s.split1x3&&!s.linkedMotion&&
       !list[i-1]?.linkedMotion&&!s.cueEdit?.key&&duration>=2.4&&
       (!s.rig.mount||s.rig.mount==='free')&&i-lastTrack>=2){
     const sign=snapshot(list[i-1]?.rig||s.rig,s.start).yaw>=0?-1:1;
     const wide=s.role==='figures'||s.role==='vistas';
     const drive=energetic&&i-lastDrive>=3&&['chorus','interlude','pre_chorus'].includes(s.section);
     let move;
     if(arena&&s.arc.hook&&wide&&!aprons.has(s.arc.index)&&s.arc.progress>=.32&&s.arc.progress<=.8){
       move=arenaRig(s,sign>0?'arenaApronR':'arenaApron');
       aprons.add(s.arc.index)
     }else if(drive&&random()<(s.arc.emphasis?.92:.74)){
       move=chooseDrive(s,rule,sign);
       if(move)lastDrive=i
     }
     const reserved=quickTweaks.lessFx||!opts.fx||style.key==='minimal';
     if(!move&&wide&&rule.shotPool.includes('figures')&&
         (reserved?duration>=3.45&&i-lastTrack>=4:random()<(energetic?.57:.38))){
       const rail=concertMove(s,'dolly',sign,tracksUsed);
       if(rule.shotPool.includes(roleAt(rail,s.start+duration*.5))){move=rail;tracksUsed++}
     }
     if(move){s.alternate=s.rig;s.rig=move;lastTrack=i}
   }
   const family=compositions[s.rig.choice]?.group;
   if(family==='figures'&&!rule.shotPool.includes('vistas')){
     for(const {v} of s.rig.keys){
       v[0]=Math.min(4.30,v[0]);
       v[1]=Math.min(v[1],v[0]*.36)
     }
   }
   s.role=roleAt(s.rig,s.start+duration*.5);
 }
 if(energetic&&opts.roam!=='fixed'&&list.some(s=>s.arc&&!s.emptyStage))scoreHeadlines(list,isAuto);
 // Score the actual candidates after all special venue and stage assignments.
 if(!white){
   globalThis.HouseCrowd?.direct(list,isAuto);
   globalThis.ShotPlanner?.arrange(list,isAuto,style);
 }
 const allowed=[];
 for(let i=0;i<list.length-1;i++){
   const a=list[i],b=list[i+1];
   if(a.cueEdit?.transition||a.cueEdit?.locked||!a.length||opts.autoCut!=='style')continue;
   const rule=directorRuleFor(a.section);
   if(white||a.id===b.id||!rule.transitions.includes(a.transition)||
     a.transition==='mix'&&!legalMix(a,b))cutTo(a);
   else allowed.push(a)
 }
 const hardRate=hardCutMinFor(style);
 const boundaries=list.length-1;
 const budget=Math.max(0,Math.floor(boundaries*(1-hardRate)+1e-6));
 const importance=s=>s.transition==='dip'||s.transition==='wipe'||s.transition==='dve'?5:s.transition==='flash'?4:s.linkedMotion?3:s.section==='bridge'?2:1;
 for(const s of allowed.sort((a,b)=>importance(b)-importance(a)).slice(budget))cutTo(s);
 if(white)return list;
 // Compare both lenses at the output cut, not at template endpoints. Keep the
 // direction of travel intact by translating the yaw curve, never the performer.
 for(let i=1;i<list.length;i++){
   const a=list[i-1],b=list[i];
   if(a.length||a.emptyStage||b.emptyStage||a.split1x3||b.split1x3||a.rig.house||b.rig.house||
     a.rig.concertLens||b.rig.concertLens||a.rig.soloLens||b.rig.soloLens||
     !isAuto(b)||b.specialMove&&b.specialMove!=='crashPush'||b.rig.mount&&b.rig.mount!=='free')continue;
   const p=snapshot(a.rig,b.start),q=snapshot(b.rig,b.start);
   if(Math.abs(SCALE_LEVEL[roleOf([p.h])]-SCALE_LEVEL[roleOf([q.h])])>=2)continue;
   // Two obviously different compositions need no forced turn. Keep the
   // fallback for similar framings without distorting the chosen trajectory.
   if(Math.abs(Math.log2(p.h/q.h))+.85*Math.abs(p.x-q.x)+Math.abs(p.elev-q.elev)>.96)continue;
   // An earlier cut can move the outgoing camera to the opposite side.
   // Mirror the whole rail before fitting this join, so the light hit is
   // still viewed obliquely and the dolly doesn't race across centre.
   if(b.rig.formation&&b.rig.dolly&&p.yaw*q.yaw>0){
     for(const {v} of b.rig.keys){v[2]*=-1;v[5]*=-1}
     q.yaw*=-1
   }
   const required=limits.minHardCutAngleDeg;
   if(Math.abs(p.yaw-q.yaw)>=required)continue;
   // Let the outgoing camera share the adjustment. A flat source never has
   // to exceed its safe angle, even when the next camera starts dead centre.
   const protectExit=a.specialMove||a.rig.formation||a.rig.arena||a.rig.headline;
   const sign=protectExit?(p.yaw>=0?-1:1):(q.yaw>p.yaw?1:-1);
   const cap=Math.min(42,caps.maxYawDeg);
   const spread=Math.min(required,cap*2);
   const canShift=isAuto(a)&&(!a.rig.mount||a.rig.mount==='free');
   const need=spread-Math.abs(q.yaw-p.yaw);
   const leave=canShift?clamp(sign*p.yaw-need*(protectExit?0:.42),-cap,cap-spread):sign*p.yaw;
   const enter=clamp(leave+spread,-cap,cap);
   const pan=s=>s.rig.cutPan??={start:s.start,end:s.end,entry:0,exit:0,cap};
   // p.yaw may already be clamped by the incoming pan. Compute the exit
   // from the original curve so a saturated swing cannot hide the correction.
   if(canShift)pan(a).exit=sign*leave-interp(a.rig,phase(a.rig,b.start))[2];
   const turn=pan(b);
   turn.entry=sign*enter-q.yaw;
   // The final rail can enter obliquely but must land on a frontal pair of eyes.
   turn.exit=b.specialMove==='crashPush'?0:turn.entry;
 }
 // Fold cut corrections into the rail's two physical endpoints. Adding
 // a pan after interpolating the dolly would bend it around the singer.
 for(const {rig} of list){
   if(!rig.dolly||!rig.cutPan)continue;
   const {entry,exit,cap}=rig.cutPan;
   rig.keys[0].v[2]=clamp(rig.keys[0].v[2]+entry,-cap,cap);
   rig.keys[1].v[2]=clamp(rig.keys[1].v[2]+exit,-cap,cap);
   delete rig.cutPan
 }
 globalThis.ShotPlanner?.finish(list);
 return list
}
