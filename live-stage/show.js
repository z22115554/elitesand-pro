'use strict';
// Musical boundaries and operator cues live on the song clock. No song IDs or
// hard-coded offsets. The engine's lighting metadata stays tied to its own map.
let showSeed=0,sourceShots,editedStarts=null,signature=null;
const SCALE_LEVEL={vistas:0,figures:1,halves:2,faces:3};
const atSection=t=>track.meta.sections.findLast(s=>s.start<=t+.001)||track.meta.sections[0];

function showParts(){
 const parts=track.meta.sections.map(s=>({...s,isOchisabi:false}));
 // Short turnarounds within a refrain are not a new chorus.
 for(let i=1;i<parts.length-1;){
   const a=parts[i-1],b=parts[i],c=parts[i+1];
   if(a.label==='chorus'&&c.label==='chorus'&&b.label==='pre_chorus'&&b.end-b.start<8){
     a.end=c.end;parts.splice(i,2)
   }else i++
 }
 const {energy,energyRate:hz}=track.audio;
 const mean=(a,b)=>{
   const i0=Math.max(0,Math.floor(a*hz)),i1=Math.min(energy.length,Math.ceil(b*hz));
   if(i1<=i0)return 0;
   let s=0;for(let i=i0;i<i1;i++)s+=energy[i];
   return s/(i1-i0)
 };
 // Bridge detection: quiet non-repeating passage in the 55-85% zone ahead of the final refrain.
 const hooks=parts.filter(s=>s.label==='chorus'),last=hooks.at(-1);
 if(hooks.length>1&&!parts.some(s=>s.label==='bridge')){
   const gap=parts.filter(s=>s.start>=hooks.at(-2).end&&s.end<=last.start);
   const drop=gap.filter(s=>s.label==='verse'&&s.end-s.start>=6&&last.start-s.end<14).at(-1);
   if(drop){
     const tail=Math.max(drop.start,drop.end-clamp(track.beat*24,9,17));
     if(mean(tail,drop.end)<mean(last.start,last.end)*.87){
       if(tail-drop.start<6)drop.label='bridge';
       else{
         const boundary=track.phrases.find(p=>p.start>=tail-1&&p.start<tail+2)?.start??tail;
         parts.splice(parts.indexOf(drop)+1,0,{start:boundary,end:drop.end,label:'bridge',isOchisabi:false});
         drop.end=boundary
       }
     }
   }
 }
 // Dual-signal Ochisabi (落副歌 / 弱起副歌) detection:
 // Repeated chorus lyrics + sharp RMS energy drop (<74% of peak chorus energy).
 const chorusList=parts.filter(s=>s.label==='chorus');
 if(chorusList.length>=2){
   const chorusMeans=chorusList.map(c=>mean(c.start,c.end));
   const peakChorusE=Math.max(...chorusMeans,1);
   for(let ci=1;ci<chorusList.length;ci++){
     const c=chorusList[ci],dur=c.end-c.start,cMean=chorusMeans[ci];
     // Case 1: entire repeated chorus is markedly quiet before a fuller final chorus
     if(ci<chorusList.length-1&&dur>=6&&dur<=18&&cMean<peakChorusE*.75){
       c.label='ochisabi';c.isOchisabi=true;continue
     }
     // Case 2: chorus opens with a stripped-back 5.5..12s vocal drop, then explodes back in (e.g. 晩餐歌 / 悪魔の子 / 因為愛)
     if(dur>=14){
       const probeEnd=Math.min(c.end-6,c.start+clamp(dur*.38,6,11.5));
       const openE=mean(c.start,probeEnd),restE=mean(probeEnd,c.end);
       if((openE<peakChorusE*.80&&restE>openE*1.24)||(openE<peakChorusE*.74&&restE>openE*1.16)){
         // Find exact beat/energy surge boundary within [c.start+5.5, c.start+13]
         let bestT=probeEnd,bestJump=0;
         for(let tt=c.start+5.5;tt<=Math.min(c.end-5.5,c.start+13);tt+=.25){
           const jump=mean(tt,tt+2.0)-mean(Math.max(c.start,tt-2.5),tt);
           if(jump>bestJump){bestJump=jump;bestT=tt}
         }
         const snapPhrase=track.phrases.find(p=>Math.abs(p.start-bestT)<1.1)?.start;
         const splitT=snapPhrase??bestT;
         if(splitT-c.start>=5.5&&c.end-splitT>=5.5){
           const idx=parts.indexOf(c);
           parts.splice(idx,1,
             {start:c.start,end:splitT,label:'ochisabi',isOchisabi:true},
             {start:splitT,end:c.end,label:'chorus',isOchisabi:false}
           );
           break
         }
       }
     }
   }
 }
 for(const s of parts){
   const kind=parts.filter(p=>p.label===s.label);
   s.index=kind.indexOf(s);s.last=kind.at(-1)===s;
   s.energy=mean(s.start,s.end)/255;
   s.isOchisabi=s.label==='ochisabi'
 }
 return parts
}

// These accents belong to the automatic show only. A saved cut map, mounted
// camera, restrained style or operator framing takes precedence over the hook.
function concertAccents(){
 const sp=activeStylePersonality(),pace=track.audio.visualPace||'mid';
 const enabled=track.world.scene!=='studio'&&!quickTweaks.steady&&!quickTweaks.lessFx&&
   opts.roam!=='fixed'&&!locks[opts.frame]&&opts.fx>0&&!['ballad','cinema','minimal'].includes(sp.key);
 const hot=enabled&&pace!=='slow'&&(sp.key==='rock'||pace==='fast');
 const first=track.phrases[0]?.start??Infinity;
 const cold=DIRECTOR_RULES.sections.intro.coldOpen;
 return {hot,cold:hot&&!track.musicOnly&&first<=cold.introMax&&globalThis.ShotPlanner?.feature('coldOpen',0,0)!==false?cold:null,
   beams:enabled&&pace!=='slow'&&(hot||sp.key==='concert')&&!quickTweaks.moreSinger&&
     sp.allowVenueWide!==false&&sp.maxVenueWide>0&&opts.atmosphere!=='off'}
}
// Only borrow a real break between sung lines. Sample the *original* musical
// section first, so inserting a shot never manufactures its own lighting peak.
function beamWindow(parts,buckets){
 const rule=directorRuleFor('interlude'),{min,max}=rule.beamOnly;
 if(!rule.allowVenueWide||!rule.shotPool.includes('vistas')||typeof LiveLighting==='undefined')return;
 let best=0,pick;
 for(let i=1;i<track.phrases.length;i++){
   const start=track.phrases[i-1].end,end=track.phrases[i].start,duration=end-start;
   if(duration<min||duration>max||start<7||track.meta.duration-end<4||
      track.phrases.some(p=>p.start<end&&p.end>start))continue;
   const part=parts.findLast(p=>p.start<=start+.01);
   if(!part||!['interlude','verse','chorus'].includes(part.label)||end>part.end+.15||
     part.label==='chorus'&&start-part.start<2.45||part.label==='verse'&&part.end-end<2.45)continue;
   const shot={start,end,section:part.label,arc:{part:part.label,partObj:part}};
   let strength=0;
   for(const f of [.25,.5,.75]){
     const c=LiveLighting.score(start+duration*f,{emptyStage:true},{shot});
     if(c&&(c.laser>.16||c.drive>.62&&c.spread>1.15&&c.energy>.46))strength+=1+c.laser+c.drive
   }
   if(strength<3||strength<=best)continue;
   pick={start,end,label:'interlude',index:0,last:false,beamOnly:true};best=strength
 }
 if(!pick)return;
 for(let j=buckets.length-1;j>0;j--)if(buckets[j]>pick.start-2.45&&buckets[j]<pick.end+2.45)buckets.splice(j,1);
 buckets.push(pick.start,pick.end);
 return pick
}
function adaptiveCuts(parts){
 const D=track.meta.duration,beat=track.beat,buckets=[];
 const steady=typeof quickTweaks!=='undefined'&&quickTweaks.steady;
 const visualPace=track.audio.visualPace||'mid';
 const beatsPerBar=track.audio.timeSignature==='3/4'?3:4;
 const snapWin=typeof DIRECTOR_RULES!=='undefined'?DIRECTOR_RULES.bpmPolicy.beatSnapWindowSec:.15;
 // Visual Pace is decoupled from raw BPM: hold length comes from (visualPace, section, RMS, LRC phrase).
 // BPM only snaps candidate cut points within ±0.15s to downbeats / beats.
 const paceMin=visualPace==='slow'?4.8:visualPace==='fast'?2.45:3.55;
 const rateMin=opts.rate>=1?2.45:opts.rate>=.64?3.55:opts.rate>=.4?5.1:7.5;
 const minimum=Math.max(2.35,(paceMin*.55+rateMin*.45)*(steady?1.28:1));
 const candidates=new Map();
 const pitch=(t,v)=>{
   const x=Math.round(t*100)/100;
   if(x>=2.2&&D-x>=2.2)candidates.set(x,Math.max(v,candidates.get(x)||0))
 };
 const nearest=t=>track.zero+Math.round((t-track.zero)/beat)*beat;
 const {energy,energyRate:hz}=track.audio;
 function avg(t,span=beat){
   let a=0,b=0;for(let i=Math.max(0,Math.round(t*hz));i<Math.min(energy.length,Math.round((t+span)*hz));i++){a+=energy[i];b++}
   return a/Math.max(1,b)
 }
 // High-priority section boundaries (snapped to beat only within ±0.15s)
 for(let si=0;si<parts.length;si++){
   const s=parts[si];
   if(s.start>0){
     const n=nearest(s.start);
     const weight=s.label==='chorus'||s.label==='ochisabi'?7:s.label==='bridge'?6:4.5;
     pitch(Math.abs(n-s.start)<=snapWin?n:s.start,weight)
   }
   if(s.label==='chorus'&&s.climax&&s.climax.start-s.start>=2.45&&s.end-s.climax.start>=2.45){
     const n=nearest(s.climax.start);
     pitch(Math.abs(n-s.climax.start)<=snapWin?n:s.climax.start,s.climax.isFinal?6.4:5.6)
   }
   // Pre-chorus final ~3.2s forced push-in compression cut leading into chorus beat 1
   const nextS=parts[si+1];
   if(s.label==='pre_chorus'&&nextS?.label==='chorus'&&s.end-s.start>=5.4){
     const pushSec=typeof directorRuleFor==='function'?(directorRuleFor('pre_chorus').preChorusPushSeconds||3.0):3.0;
     const pushT=s.end-Math.max(3.0,pushSec+.15);
     if(pushT-s.start>=2.35){
       const n=nearest(pushT);
       pitch(Math.abs(n-pushT)<=snapWin?n:pushT,7.2)
     }
   }
 }
 if(!track.musicOnly)for(const p of track.phrases){
   const n=nearest(p.start);
   pitch(Math.abs(n-p.start)<=snapWin?n:Math.max(0,p.start-.08),1.35)
 }
 // Beat grid points respect 3/4 waltz vs 4/4 meter
 for(let i=0;i<track.audio.beats.length;i+=beatsPerBar===3?1:2){
   const t=track.audio.beats[i];
   const downbeat=i%beatsPerBar===0;
   pitch(t,(downbeat?.56:.12)+clamp((avg(t)-avg(t-beat))/93)*.92)
 }
 for(const c of track.cues)pitch(c[0],.75);
 const points=[...candidates].sort((a,b)=>a[0]-b[0]);
 const paceBaseSec=visualPace==='slow'?{chorus:5.2,pre_chorus:4.6,verse:6.4,calm:8.8}:
   visualPace==='fast'?{chorus:2.9,pre_chorus:3.0,verse:3.8,calm:6.8}:
   {chorus:4.0,pre_chorus:3.7,verse:5.1,calm:7.8};
 let t=0,k=0;
 while(t<D){
   buckets.push(t);
   const p=parts.findLast(s=>s.start<=t+.16)||parts[0];
   const secRule=typeof directorRuleFor==='function'?directorRuleFor(p.label):null;
   // Ochisabi lock: hold one unbroken close-up for at least 6s (or the entire ochisabi section if <=10s)
   if(p.label==='ochisabi'){
     const lockSec=secRule?.ochisabiLockSeconds||6.0;
     const rem=p.end-t;
     if(rem<=Math.max(10.5,lockSec+3.5)){
       const nextT=p.end;
       if(nextT>t+.5&&D-nextT>=2.2){t=nextT;continue}
       break
     }
   }
   // Bridge cool-down: long 6-12s breathing shot
   if(p.label==='bridge'){
     const rem=p.end-t;
     if(rem<=12.2&&p.end<D-2.2){t=p.end;continue}
   }
   const calm=['bridge','outro','intro','interlude'].includes(p.label),hook=p.label==='chorus';
   const feel=clamp((avg(t,1.2)+avg(t+1.2,1.2))/400);
   const secBase=hook?paceBaseSec.chorus*(p.last?.88:1):p.label==='pre_chorus'?paceBaseSec.pre_chorus:calm?paceBaseSec.calm:paceBaseSec.verse;
   const sp=typeof activeStylePersonality==='function'?activeStylePersonality():{holdScale:1};
   const profile=directorProfileFor(sp.key),white=track.world.scene==='studio';
   const hold=secRule.holdSeconds;
   const breathing=white||steady||opts.rate<.6;
   const lessFx=typeof quickTweaks!=='undefined'&&quickTweaks.lessFx;
   const inClimax=hook&&!!(p.climax&&t>=p.climax.start&&t<=p.climax.end);
   const peakPace=!white&&!steady&&!lessFx&&opts.fx>=2&&hook?(inClimax?.82:(feel>.52||p.last)?.88:1):1;
   const secMin=Math.max(hold.min,minimum,profile.holdRangeSec.min,white?5:0);
   const secMax=Math.max(secMin,breathing?Math.max(hold.max,profile.holdRangeSec.max):Math.min(hold.max,profile.holdRangeSec.max));
   const phraseFirst=!track.musicOnly&&!hook&&p.label!=='interlude';
   const phrasing=globalThis.ShotPlanner?.hold(t,p,breathing)??1;
   const target=clamp(
     secBase*peakPace*phrasing*(.64/opts.rate)**.68*(1.14-.22*feel)*
     (sp.holdScale||1)*
     (steady?1.35:1)*(signature?.selected?signature.durationScale:1),
     secMin,
     white?8:secMax
   );
   const localMin=!breathing&&p.label==='pre_chorus'?Math.min(secMin,hold.min):secMin;
   while(k<points.length&&points[k][0]<t+localMin-.001)k++;
   let best=-Infinity,next=D;
   for(let j=k;j<points.length;j++){
      const [x,value]=points[j],len=x-t;if(len>target*1.68)break;
      if(value<4&&len<target*.60||len<localMin-.001)continue;
      if(value<4&&parts.some(s=>s.start>x+.23&&s.start-x<localMin&&s.start-t>=localMin))continue;
      if(D-t<target*1.35&&value<4)continue;
      // Don't cut away from a word held across the beat.
      const sustained=!track.musicOnly&&track.phrases.some(l=>l.start+.45<x&&x<l.end-.45&&l.words.some(w=>w.duration>800&&x>l.start+w.start/1000&&x<l.start+(w.start+w.duration)/1000));
      if(phraseFirst&&sustained&&value<4)continue;
      const phrasePriority=phraseFirst&&value===1.35?1.65:0;
      const musical=globalThis.ShotPlanner?.boundary(x,target,len,value)??0;
      const score=value+phrasePriority+musical-4.8*Math.abs(len/target-1)-(sustained?2.4:0)-Math.max(0,len-secMax)*.72;
      if(score>best){best=score;next=x}
   }
   if(next===D&&D-t>target*1.75){
     const want=t+target,beatTime=nearest(want);
     next=clamp(Math.abs(beatTime-want)<=snapWin?beatTime:want,t+localMin,D-localMin)
   }
   if(next<=t+.01)break;
   t=next
 }
 // A musical boundary can otherwise lose to a dense phrase cluster just before it.
 // Pin the release and remove only automatically generated cuts in its breathing space.
 const events=parts.filter(p=>p.label==='chorus'||p.label==='ochisabi');
 for(const p of events){
   const grid=nearest(p.start);
   const at=Math.abs(grid-p.start)<=snapWin?grid:p.start;
   const clearance=track.world.scene==='studio'?5:2.42;
   if(at<clearance||D-at<clearance)continue;
   const prev=parts[parts.indexOf(p)-1];
   const push=prev?.label==='pre_chorus'&&track.world.scene!=='studio'&&!steady;
   const seconds=directorRuleFor('pre_chorus').preChorusPushSeconds||3;
   const lead=push&&p.start-prev.start>seconds+clearance?at-seconds:null;
   const minBefore=prev?.label==='ochisabi'?Math.min(6,p.start-prev.start-.16):clearance;
   for(let j=buckets.length-1;j>0;j--){
     const delta=buckets[j]-at;
     if(delta> -minBefore&&delta<(p.label==='ochisabi'?Math.min(6,p.end-p.start-.16):clearance))buckets.splice(j,1);
   }
   buckets.push(at);
   if(lead!==null&&!buckets.some(x=>Math.abs(x-lead)<clearance))buckets.push(lead);
 }
 const {cold,beams}=concertAccents();
 if(!editedStarts&&cold&&D>8&&directorRuleFor(parts[0].label).shotPool.includes('faces')){
   const within=x=>x>=cold.min&&x<=cold.max;
   const at=parts.find(p=>within(p.start))?.start??track.phrases.find(p=>within(p.start))?.start??
     clamp(nearest((cold.min+cold.max)*.5),cold.min,cold.max);
   const next=parts.findLast(p=>p.start<=at+.16);
   if(directorRuleFor(next.label).shotPool.some(g=>g==='figures'||g==='vistas')){
     for(let j=buckets.length-1;j>0;j--)if(buckets[j]<at+2.45)buckets.splice(j,1);
     buckets.push(at)
   }
 }
 if(!editedStarts&&beams)sourceShots.beamGap=beamWindow(parts,buckets);
 return arenaPickups(parts,buckets.sort((a,b)=>a-b))
}
// Only the lens can lead the music. Keep the original section boundaries
// for the score, audio, lyrics, LEDs and stage effects.
function cameraPartAt(t){
 return sourceShots.pickups?.get(t)||sourceShots.parts.findLast(s=>s.start<=t+.16)||sourceShots.parts[0]
}
function cutMap(starts){
 const orig=sourceShots;
 return starts.map(t=>{
    const row=orig.cues.findLast(c=>c[0]<=t+.16)||orig.cues[0],cue=[...row];
    cue[0]=t;cue[6]=cameraPartAt(t).label;
    return cue
 })
}
function syncMap(){
 track.cues=cues;
 track.moves=cues.map(c=>sourceShots.moves[Math.max(0,sourceShots.cues.findLastIndex(v=>v[0]<=c[0]+.16))]);
 track.words=cues.map(c=>c[2]);track.expression=expressionMap(track)
}
function prepareShow(){
 const parts=showParts();
 sourceShots={parts,cues:track.cues,moves:track.moves};
 sourceShots.starts=adaptiveCuts(parts);
 cues=cutMap(editedStarts||sourceShots.starts);syncMap()
}
function restoreShots(){
 if(params.has('demo'))return;
 try{
   const data=JSON.parse(localStorage.getItem(cueKey+'.cutmap')||'{}');
   if(Number.isSafeInteger(data.seed))showSeed=data.seed;
   globalThis.ShotPlanner?.restore?.(data.planner);
   const a=data.starts;
   if(Array.isArray(a)&&a.length&&a.length<5000&&a[0]===0&&a.every((t,i)=>Number.isFinite(t)&&t<track.meta.duration&&(!i||t>a[i-1]+.05))){
     // A saved automatic clock is also used to reopen individual pins.
     // Marking it as hand-cut would disable all unedited rapid sequences.
     editedStarts=JSON.stringify(a)===JSON.stringify(sourceShots.starts)?null:a;
     cues=cutMap(a);syncMap()
   }
 }catch{}
}
function saveCuts(overrides){
 if(params.has('demo'))return true;
 const key=cueKey+'.cutmap';
 const all=overrides||cuesByTime;
 // Save the song clock along with a converted show. Lowering the auto rate
 // later must not merge separate, already authored inserts on reload.
 const starts=editedStarts||([...all.values()].some(q=>q.direction)?cues.map(c=>c[0]):null);
 let old;
 try{
   old=localStorage.getItem(key);
   const next=JSON.stringify({seed:showSeed,starts,planner:globalThis.ShotPlanner?.snapshot?.()});
   localStorage.setItem(key,next);
   if(overrides){
     try{localStorage.setItem(cueKey,JSON.stringify([...overrides]))}
     catch(error){
       if(old==null)localStorage.removeItem(key);else localStorage.setItem(key,old);
       throw error
     }
   }
   return true
 }catch{notice('本機無法保存時間軸');return false}
}
function rebuildShots(){
 const ts=cues.map(c=>c[0]);editedStarts=JSON.stringify(ts)===JSON.stringify(sourceShots.starts)?null:ts;
 syncMap();saveCuts();saveScore();plan=schedule();release();syncControls();invalidate()
}
function rerollShow(){
 showSeed++;rebuildShots();notice('已重新安排未鎖定的鏡頭 · 版本 '+(showSeed+1))
}
function arcAt(i){
 const t=cues[i][0],end=cues[i+1]?.[0]??track.meta.duration;
 const gap=sourceShots.beamGap;
 const p=gap&&t===gap.start&&end===gap.end?gap:cameraPartAt(t);
 const {index,last,label:part}=p,feel=track.expression.shots[i],lead=i===0||cues[i-1][0]<p.start-.17&&sourceShots.pickups?.get(cues[i-1][0])!==p;
 const progress=clamp((t-p.start)/Math.max(1,p.end-p.start));
 const hook=part==='chorus',quiet=['bridge','outro','intro','ochisabi'].includes(part);
 const strength=clamp(feel.drive*.46+(hook?(last?.43:.23)+index*.045:part==='pre_chorus'?.19:quiet?-.13:.06)+.08*progress);
 const emphasis=hook&&(lead||last&&progress>.54&&progress<.82)||!quiet&&feel.mood==='accent'&&strength>.6;
 return {index,last,part,lead,progress,strength,emphasis,hook,quiet,end,partObj:p}
}
function storyGoal(arc,feel,rng){
 const {part,index,last,progress,lead}=arc;
 const moreSinger=typeof quickTweaks!=='undefined'&&quickTweaks.moreSinger;
 if(locks[opts.frame])return locks[opts.frame];
 if(part==='ochisabi')return 'faces';
 if(part==='intro')return moreSinger?(lead?'figures':'halves'):(lead?'vistas':'figures');
 if(part==='outro')return progress<.42&&arc.end<track.meta.duration-.5?'halves':(moreSinger?'figures':'vistas');
 if(part==='interlude')return moreSinger?'figures':(lead?'vistas':rng()<.5?'figures':'halves');
 if(part==='bridge')return lead?'faces':'halves';
 if(part==='pre_chorus')return progress>.32?'faces':'halves';
 if(part==='verse')return lead?(index%2?'figures':'halves'):feel.mood==='soft'||rng()<.37?'faces':'halves';
 // Chorus beat-1 release: high-angle WS / pull-out release!
 if(part==='chorus'&&lead)return moreSinger&&!last?'figures':'vistas';
 if(moreSinger)return rng()<.38?'faces':rng()<.75?'halves':'figures';
 return rng()<.27?'faces':progress>.6?'figures':'halves'
}
// Score physical framing, recent moves AND pairs of preceding shots. A repeat
// can echo the title treatment without repeating the entire camera sequence.
function emptyCutawayRig(ch,start,duration,seed,shot,preferLamp=false,selectedView=null){
 const prof=stageProfile(track?.world?.scene||world?.scene);
 const views=prof.emptyViews?.length?prof.emptyViews:DEFAULT_PROFILE.emptyViews;
 const laser=!selectedView&&shot&&typeof LiveLighting!=='undefined'&&LiveLighting.hasLaserPass(shot);
 const direction=seed%2?1:-1;
 const detail=preferLamp&&!laser?views.find(v=>v.lampTilt!=null):null;
 const regular=views.filter(v=>v.lampTilt==null);
 const beams=shot?.specialMove==='beamOnly';
 // Include the Foundry fly bars as well as the deck projectors. Move the
 // framing plane downstage so the fixed-focal dolly still clears the truss.
 const showGrid=beams&&track.world.scene==='foundry';
 const pick=laser||beams?{
   name:laser?'雷射全景':'光束過門',v:[7.92,2.05,-direction*10,showGrid?2:6,13.75,0,0],
   target:showGrid?[0,4.03,2.42]:[0,2.98,track.world.scene==='tidal'?-1.48:-2.54]
 }:selectedView||detail||regular[Math.abs(seed)%regular.length]||views[0];
 const v0=pick.v.slice();
 // Gentle physical dolly/pan sweep across the stage detail (piano, harp, pipe organ, or floor LED lamps)
 const v1=v0.slice();
 v1[2]=clamp(v0[2]+(seed%2?9:-9),-42,42);
 v1[4]=limitAxis(v0[4]*.92,4);
 v1[0]=limitAxis(v0[0]*.92,0); // Constant focal length Dolly!
 if(laser||beams){v1[2]=direction*7;v1[3]=1.5}
 return {
   name:pick.name,
   choice:'emptyStage',
   emptyStage:true,
   target:pick.target,
   focusDist:pick.focus||v0[4],
   bokehRack:!!pick.bokeh,
   ...(pick.lampTilt!=null?{lampTilt:pick.lampTilt,lampStart:start}:{}),
   seconds:Math.max(5,duration/Math.max(.45,opts.pace)),
   curve:'ease',
   after:'hold',
   clock:{u:0,dir:1,at:start},
   keys:[{at:0,v:v0.map(limitAxis)},{at:1000,v:v1.map(limitAxis)}],
   edited:false
 }
}
// Keep a constant field of view down the rail. Land before the cut so the
// audience gets to see the eyes, even at the end of a short musical cue.
function eyeRail(id,name,start,duration,from){
 const height=.15,distance=height*from[4]/from[0];
 const rig=accentRail(id,name,start,duration,from,[height,1.82,0,0,distance,0,0]);
 rig.eyes=true;
 rig.cueClock.duration*=.84;
 return rig
}
function preChorusPushRig(start,duration,side,variant=0,fx=1){
 const sgn=side>=0?1:-1;
 const span=Math.min(duration,DIRECTOR_RULES.sections.pre_chorus.preChorusPushSeconds||3);
 const mode=Math.abs(variant)%4;
 if(mode===0)return eyeRail('prePush','副歌前推近',start+duration-span,span,[1.36,1.48,sgn*8,1,5.1,sgn*.22,0]);
 const bold=fx>=2;
 const curve=bold?(mode===2?'reveal':'gather'):'ease';
 const defs=[
   null,
   {name:'副歌前仰升蓄力',from:[1.95,1.18,sgn*14,-8,4.6,sgn*.28,0],to:[.66,1.72,-sgn*4,4,2.85,-sgn*.12,0]},
   {name:'副歌前斜切收臉',from:[1.62,1.42,sgn*32,8,4.4,sgn*.36,bold?sgn*4:0],to:[.62,1.73,-sgn*6,1,2.65,sgn*.18,0]},
   {name:'副歌前壓縮蓄力',from:[1.42,1.48,sgn*10,3,2.55,sgn*.24,0],to:[.72,1.70,-sgn*3,1,6.4,sgn*.14,0]}
 ];
 const pick=defs[mode];
 if(typeof motionNames!=='undefined'&&!motionNames.prePush)motionNames.prePush='副歌前推近';
 return {
   name:pick.name,choice:'prePush',
   seconds:Math.max(2.2,span/(bold?1.12:1)),
   curve,after:'hold',
   clock:{u:0,dir:1,at:start+duration-span},
   keys:[
     {at:0,v:pick.from.map(limitAxis)},
     {at:1000,v:pick.to.map(limitAxis)}
   ],
   edited:false
 }
}
// Dedicated Ochisabi front backlit CU lock rig (6s+ unbroken breathing push, roll=0)
function ochisabiLockRig(start,duration){
 if(typeof motionNames!=='undefined'&&!motionNames.ochisabiLock)motionNames.ochisabiLock='落副歌鎖定';
 return {
   name:'落副歌鎖定',
   choice:'ochisabiLock',
   seconds:Math.max(6.0,duration/Math.max(.45,opts.pace)),
   curve:'smooth',
   after:'hold',
   clock:{u:0,dir:1,at:start},
   keys:[
     {at:0,v:[.94,1.65,-3,2,3.8,.12,0].map(limitAxis)},
     {at:1000,v:[.76,1.70,2,2,3.2,-.08,0].map(limitAxis)}
   ],
   edited:false
 }
}
// Dedicated Chorus Beat-1 release rig (rotates across 3 distinct concert releases)
function chorusReleaseRig(start,duration,seed,fx=1){
 if(typeof motionNames!=='undefined'&&!motionNames.chorusRelease)motionNames.chorusRelease='高角廣角釋放';
 const sgn=seed%2?1:-1,bold=fx>=2,mode=Math.abs(seed)%3;
 const curve=bold?'brake':'ease';
 const defs=[
   {name:'高角廣角釋放',from:[4.9,1.24,sgn*14,17,8.4,0,0],to:[5.85,1.38,-sgn*10,22,10.4,0,0]},
   {name:'低角大弧展開',from:[3.4,1.08,sgn*34,-4,5.6,sgn*.22,bold?sgn*4:0],to:[5.6,1.45,-sgn*26,12,9.8,-sgn*.18,0]},
   {name:'高空俯衝展開',from:[6.8,1.82,-sgn*20,34,11.2,0,0],to:[4.4,1.34,sgn*14,8,7.6,0,0]}
 ];
 const pick=defs[mode];
 return {
   name:pick.name,
   choice:'chorusRelease',
   seconds:Math.max(bold?3.4:4.5,duration/Math.max(.45,opts.pace)),
   curve,
   after:'hold',
   clock:{u:0,dir:1,at:start},
   keys:[
     {at:0,v:pick.from.map(limitAxis)},
     {at:1000,v:pick.to.map(limitAxis)}
   ],
   edited:false
 }
}
// Dedicated Bridge 6-12s slow cool-down push-in rig
function bridgeCooldownRig(start,duration,seed){
 if(typeof motionNames!=='undefined'&&!motionNames.bridgePush)motionNames.bridgePush='橋段降溫推鏡';
 const sgn=seed%2?1:-1;
 return {
   name:'橋段降溫推鏡',
   choice:'bridgePush',
   seconds:Math.max(7.0,duration/Math.max(.45,opts.pace)),
   curve:'smooth',
   after:'hold',
   clock:{u:0,dir:1,at:start},
   keys:[
     {at:0,v:[1.24,1.52,sgn*18,4,4.8,sgn*.34,0].map(limitAxis)},
     {at:1000,v:[.86,1.67,sgn*4,2,3.6,sgn*.26,0].map(limitAxis)}
   ],
   edited:false
 }
}
// Each panel crops the middle third of a full 16:9 render. Keep the singer
// on the optical axis, and change distance and elevation between panels.
function buildSplit1x3Rigs(start,duration,seed){
 const side=seed%2?1:-1;
 const wide=accentRail('splitWide','三分割全身',start,duration,
   [3.15,1.12,-27,9,6.93,0,0],[2.8,1.1,-18,6,6.16,0,0]);
 const bust=accentRail('splitCenter','三分割半身',start,duration,
   [1.08,1.59,-4,2,4.32,0,0],[.91,1.635,4,2,3.64,0,0]);
 const knee=accentRail('splitKnee','三分割側拍',start,duration,
   [1.82,1.32,20,-4,4.55,0,0],[2.16,1.22,31,0,5.4,0,0]);
 if(side<0){
   for(const rig of [wide,knee])for(const k of rig.keys)k.v[2]*=-1;
   return [knee,bust,wide]
 }
 return [wide,bust,knee]
}
// Aim at the performer's plane for an instrumental cut. Detail shots with
// a displaced target remain available only through explicit manual selection.
function singerWideRig(start,duration,side,beams){
 return beams?accentRail('beamWide','雷射全景',start,duration,
   [5.9,1.90,side*12,6,11.8,0,0],[5.1,1.74,-side*6,2,10.2,0,0]):
   accentRail('venueWide','帶人舞台全景',start,duration,
   [4.32,1.37,side*26,11,8.64,0,0],[4.9,1.55,side*14,7,9.8,0,0])
}
function rmsSurgeAt(t){
 const {energy,energyRate:hz}=track.audio;
 const avgWin=(a,b)=>{
   const i0=Math.max(0,Math.floor(a*hz)),i1=Math.min(energy.length,Math.ceil(b*hz));
   if(i1<=i0)return 0;
   let s=0;for(let i=i0;i<i1;i++)s+=energy[i];
   return s/((i1-i0)*255)
 };
 return avgWin(t,t+.5)-avgWin(Math.max(0,t-.6),t)
}
function hasVocalDuring(start,end){
 if(track.musicOnly)return false;
 return track.phrases.some(p=>p.end>start+.35&&p.start<end-.35)
}
// Shared by musical cues and the live camera controls. A crash racks focus
// on the way into the cut, so its clock is relative to the end of the take.
function accentTake(name,start,end){
 if(name==='coldOpen')return accentRail(name,'貼臉開場',start,end-start,[.68,1.746,0,0,2.72,0,0],[.64,1.746,0,0,2.56,0,0]);
 if(name==='coldReveal')return accentRail(name,'全身揭幕',start,end-start,[3.27,1.02,21,13,6.54,0,0],[3.65,1.02,14,15,7.3,0,0]);
 const {min,max,rack}=directorRuleFor('outro').crashPush;
 const span=Math.min(end-start,clamp(track.beat*4,min,max));
 if(name==='eyePush')return eyeRail(name,'推近眼神',end-span,span,[3.18,1.05,0,5,9.54,0,0]);
 const rig=accentRail('crashPush','衝鏡失焦',end-span,span,[3.18,1.05,0,5,9.54,0,0],[.66,1.748,0,0,1.98,0,0]);
 rig.defocus={end,rack:Math.min(rack,span)};
 return rig
}
function linkMotion(a,b,dir){
 const aSpan=Math.max(4,a.end-a.start),bSpan=Math.max(4,b.end-b.start);
 a.rig={...copy(a.rig),clock:{u:0,dir:1,at:a.start},after:'hold',seconds:Math.max(5,aSpan/Math.max(.45,opts.pace))};
 b.rig={...copy(b.rig),clock:{u:0,dir:1,at:b.start},after:'hold',seconds:Math.max(5,bSpan/Math.max(.45,opts.pace))};
 for(const k of a.rig.keys){const u=k.at/1000;k.v[5]=limitAxis(dir*mix(.28,.56,u),5)}
 for(const k of b.rig.keys){const u=k.at/1000;k.v[5]=limitAxis(-dir*mix(.56,.38,u),5)}
 a.transition='mix';
 a.length=Math.min(1.55,(a.end-a.start)*.26,(b.end-b.start)*.30);
 a.linkedMotion=true
}
// Four characteristic views per phrase, plus a rotating fifth from the
// remainder of that family. Avoid repeating even a favourite opening shot.
const phraseViews={
 intro:{vistas:['Rise','Crane','Slide','Sweep'],figures:['Reveal','Front','Rail','Low']},
 verse:{figures:['Front','Side','Space','Rail'],halves:['Breathe','Shoulder','Pedestal','Pan'],
   faces:['Drift','Roll','Shift','Sway']},
 pre_chorus:{halves:['Fan','High','Zoom','Shoulder'],faces:['Frame','Up','Arc','Tight']},
 chorus:{vistas:['Sweep','Rise','Drop','Slide'],figures:['Jib','Reveal','Rail','Low'],
   halves:['Fan','High','Pan','Pedestal'],faces:['Sway','Arc','Down','Slide']},
 bridge:{vistas:['Zoom','Crane','Back','Hall'],halves:['Breathe','Ease','Pedestal','Zoom'],
   faces:['Still','Focus','Drift','Shift']},
 interlude:{vistas:['Crane','Sweep','Slide','Zoom'],figures:['Jib','Rail','Side','Open'],
   halves:['Shoulder','Pan','Fan','High']},
 outro:{vistas:['Back','Crane','Hall','Zoom'],halves:['Ease','Breathe','Zoom','Pan']}
};
// Match rig.js dramatic trajectory routes to their natural shot scale, section & flair (fx 0/1/2).
const rigRoutesFor=(part,group,fx=1)=>{
 if(typeof routes==='undefined'||typeof routeGroups==='undefined'||fx<=0)return [];
 const calm=['bridge','ochisabi','outro'].includes(part);
 const hot=['chorus','pre_chorus','interlude'].includes(part);
 const bold=fx>=2;
 if(group==='halves'){
   const base=[...(routeGroups.settle||[])];
   if(hot)base.push('inWaist','inProfile','scanBreath','scanBow');
   else if(calm)base.push('inProfile','scanBow');
   if(bold&&hot)base.push('scanTurn','inShoulderL','inShoulderR');
   return base.filter(id=>routes[id]);
 }
 if(group==='figures'){
   const base=[...(routeGroups.unfold||[])];
   if(hot)base.push('inLow','inHigh','scanFall','scanCrown');
   if(bold&&hot)base.push('scanToe','scanHem','inFoot');
   return base.filter(id=>routes[id]);
 }
 if(group==='faces'){
   const base=['inHead','inShoulderL','inShoulderR'];
   if(hot)base.push('scanRise','scanTurn');
   else if(!calm)base.push('scanRise');
   if(bold&&hot)base.push('inHigh','inLow');
   return base.filter(id=>routes[id]);
 }
 return [];
};
// Musical speed-curve palette scaled by flair (opts.fx: 0 calm, 1 standard, 2 bold/aggressive).
function curveForShot(part,group,styleKey,fx,random){
 if(typeof cameraCurves==='undefined')return 'smooth';
 if(fx<=0)return ['smooth','ease','glide'][Math.floor(random()*3)];
 const bold=fx>=2;
 const slow=['ballad','cinema','minimal'].includes(styleKey)||['bridge','ochisabi','outro'].includes(part);
 const high=['rock','fast'].includes(styleKey)||part==='chorus';
 const pool=part==='pre_chorus'
   ? (bold?['gather','reveal','brake','rush']:['gather','reveal','brake','ease'])
   : slow
   ? (bold?['glide','coast','ease','double']:['glide','ease','smooth','coast'])
   : high
   ? (bold
     ? (group==='faces'?['brake','rush','coast','reveal','double']:['brake','rush','double','reveal','coast'])
     : (group==='faces'?['brake','coast','ease','smooth']:['brake','coast','rush','double','smooth']))
   : (bold?['coast','brake','double','gather','ease']:['smooth','ease','coast','glide','double']);
 const pick=pool[Math.floor(random()*pool.length)];
 return cameraCurves[pick]?pick:'smooth';
}
function phraseView(part,group,history,random,fx=1){
 const preferred=phraseViews[part]?.[group]||[];
 const rigList=rigRoutesFor(part,group,fx);
 const rigSet=new Set(rigList);
 const combined=[...(routeGroups[group]||[]),...rigList];
 const seen=new Set();
 const unique=combined.filter(name=>!seen.has(name)&&seen.add(name));
 const boldBoost=fx>=2&&['chorus','pre_chorus','interlude'].includes(part)?.38:0;
 const pool=unique.map(name=>{
   const recent=history.lastIndexOf(name);
   const age=recent<0?Infinity:history.length-recent;
   const uses=history.filter(id=>id===name).length;
   const local=preferred.includes(name.slice(group.length));
   return {name,
     score:random()+(local?.25:0)+(rigSet.has(name)?boldBoost:0)-uses*.68-(age<=10?3.2+(10-age)*.32:0)}
 }).sort((a,b)=>b.score-a.score);
 return pool[0]?.name||routeGroups[group][0];
}
function storyCameras(pins){
 if(typeof motionNames!=='undefined'&&!motionNames.emptyStage)motionNames.emptyStage='舞台空景';
 const seed=track.world.seed^0x3163^Math.imul(7919,showSeed)^(globalThis.ShotPlanner?.salt()||0);
 const sp=typeof activeStylePersonality==='function'?activeStylePersonality():styles[opts.style]||styles.studio;
 const style=sp,list=[],history=[],paths=[],bigrams=new Map(),openers=new Map();
 const steady=typeof quickTweaks!=='undefined'&&quickTweaks.steady;
 const moreSinger=typeof quickTweaks!=='undefined'&&quickTweaks.moreSinger;
 const lessFx=typeof quickTweaks!=='undefined'&&quickTweaks.lessFx;
 const caps=typeof sourceCapabilitiesFor==='function'?sourceCapabilitiesFor():{maxYawDeg:42,dutchTiltRangeDeg:{min:-15,max:15}};
 const rollCap=typeof rollCapFor==='function'?rollCapFor():15;
 const white=track.world.scene==='studio';
 const mixMinJump=typeof DIRECTOR_RULES!=='undefined'?DIRECTOR_RULES.constraints.mixMinScaleJump:2;
 const specialCooldown=sp.flashCooldown??(typeof DIRECTOR_RULES!=='undefined'?DIRECTOR_RULES.constraints.specialMoveCooldownShots:4);
 let venueCount=0,linkedCount=0,splitCount=0,emptyViewCount=0,lastSpecialShot=-specialCooldown,lastSplitShot=-6,lastEmptyShot=-4;
 let usedGlyph=false,dips=0,wipes=0,mirrorUsed=false,lastHit='';
 const usedEmptyViews=new Set();
 const profEmpty=(typeof stageProfile==='function'?stageProfile(track?.world?.scene||world?.scene):null)?.emptyViews||
   (typeof DEFAULT_PROFILE!=='undefined'?DEFAULT_PROFILE.emptyViews:[]);
 const maxEmptyViews=!white&&!lessFx&&!steady&&!moreSinger&&opts.fx>=2&&profEmpty.length?Math.min(2,profEmpty.length):0;
 const {hot,cold,beams}=concertAccents();
 const lyrical=track.audio.visualPace!=='fast'&&sp.key!=='rock';
 const mirrored=['philharmonic','lumen','glacier','tidal','noel','celestia'].includes(track.world.scene);
 const maxVenue=sp.maxVenueWide??2;

 for(const [i,c] of cues.entries()){
   const random=dice(seed^Math.imul(i+1,1622597));
   const start=c[0],arc=arcAt(i),{end}=arc,duration=end-start,feel=track.expression.shots[i];
   const nextStart=cues[i+1]?.[0];
   const nextPart=nextStart!=null?cameraPartAt(nextStart):null;
   const rule=directorRuleFor(arc.part),last=history.at(-1);
   let edit=editFor(start,end);
   const pinned=edit?.direction;
   if(pins&&pinned&&pinned.seed===showSeed&&pinned.start===start&&pinned.end===end&&
      pinned.scene===track.world.scene&&(edit.locked||pinned.onlyMove)){
     pins.set(i,edit);
     const original=edit.lockedOriginal;
     // A lock on a varied shot still occupies the original automatic slot.
     edit=original&&!original.direction?.onlyMove&&Object.keys(original).length?original:null
   }
   // Intro faces and outro figures are reserved for the two timed accents.
   const reserved=arc.part==='intro'?'faces':arc.part==='outro'?'figures':null;
   const pool=rule.shotPool.filter(g=>g!==reserved&&!(arc.part==='verse'&&g==='vistas'&&(moreSinger||white||steady||!opts.fx||!sp.allowVenueWide)));
   const ordinary=pool.some(g=>g!=='emptyStage')?pool:rule.shotPool;
   const goal=groupForShot({shotPool:ordinary},storyGoal(arc,feel,random),list.at(-1)?.role,random);
   const previous=list.at(-1),opener=openers.get(arc.part);
   let best=-Infinity,id=0;
   for(const ch of channels){
     // Off-centre inserts are opt-in. A selected Cue below can still use them.
     if(ch===last||rigs[ch].aimMode||rigs[ch].emptyStage)continue;
     const role=roleAt(rigs[ch],start+duration*.5);
     let w=style.weights[ch]??style.weights[['figures','halves','faces','vistas'].indexOf(role)];
     if(!w)continue;
     const trend=signature?.selected?signature.bias[arc.part]?.[role]??signature.bias.all[role]??0:0;
     const hits=bigrams.get(last+'-'+ch)||0;
     const allowed=locks[opts.frame]?role===goal:ordinary.includes(role);
     const score=(allowed?0:-18)+.38*w+random()*2.4+trend*4+(goal===role?(locks[opts.frame]?11:arc.lead?6.5:2.35):0)
       -(role===previous?.role?2:0)-(history.slice(-3).includes(ch)?1:0)-hits*.61
       -(arc.lead&&opener===ch?3:0)-(arc.quiet&&ch===4?2:0);
     if(score>best){best=score;id=ch}
   }
   if(best===-Infinity)id=channels.find(c=>!rigs[c].aimMode&&!rigs[c].emptyStage)??0;
   if(edit?.cam!=null&&rigs[edit.cam])id=edit.cam;
   const pair=last+'-'+id;bigrams.set(pair,(bigrams.get(pair)||0)+1);
   if(arc.lead)openers.set(arc.part,id);
   const base=rigs[id],nativeGroup=compositions[base.choice]?.group;
   // Frame selection is independent of the available switching bus.
   const group=locks[opts.frame]||(!ordinary.includes(nativeGroup)||nativeGroup===previous?.role&&goal!==nativeGroup?goal:nativeGroup);
   let rig=base,specialMove='';
   const canAutoRig=!edit?.locked&&!base.edited&&edit?.cam==null&&!edit?.show?.motion&&opts.roam!=='fixed';
   const automatic=canAutoRig&&!white&&!steady&&!locks[opts.frame]&&(!base.mount||base.mount==='free');
   const mirror=automatic&&mirrored&&!mirrorUsed&&!moreSinger&&duration>=3.5&&rule.shotPool.includes('vistas')&&
     (arc.part==='bridge'||arc.hook&&!arc.lead&&lyrical)&&previous&&
     (previous.length||['halves','faces'].includes(roleOf([snapshot(previous.rig,start).h])));
   const isPreChorusFinalPush=arc.part==='pre_chorus'&&nextPart?.label==='chorus'&&rule.shotPool.includes('faces');

   if(edit?.locked&&edit.lockedRig?.keys?.length){
     rig=copy(edit.lockedRig);
     if(rig.take){rig.take.start=start;rig.take.duration=duration}
   }else if(automatic&&i===0&&cold&&duration>=cold.min&&duration<=cold.max&&rule.shotPool.includes('faces')&&
       nextPart&&directorRuleFor(nextPart.label).shotPool.some(g=>g==='figures'||g==='vistas')){
     specialMove='coldOpen';
     rig=accentTake(specialMove,start,end)
   }else if(automatic&&previous?.specialMove==='coldOpen'){
     specialMove='coldReveal';
     rig=rule.shotPool.includes('vistas')?chorusReleaseRig(start,duration,seed):
       accentTake(specialMove,start,end)
   }else if(automatic&&hot&&arc.part==='outro'&&i===cues.length-1&&duration>=2.2&&rule.shotPool.includes('figures')&&
       globalThis.ShotPlanner?.feature('eyePush',i,start)!==false){
     specialMove='eyePush';
     rig=accentTake(specialMove,start,end)
   }else if(mirror&&globalThis.ShotPlanner?.feature('mirrorFloor',i,start)!==false){
     specialMove='mirrorFloor';mirrorUsed=true;
     rig=mirrorFloorRig(start,duration)
   }else if(!white&&canAutoRig&&!locks[opts.frame]&&arc.part==='ochisabi'&&rule.shotPool.includes('faces')){
     // On a long quiet refrain a second identical lock would jump back
     // to the start of the same close-up. Keep the singer in the light.
     const stepBack=automatic&&!moreSinger&&opts.fx&&previous?.specialMove==='ochisabiLock'&&
       previous.arc.partObj===arc.partObj&&rule.shotPool.includes('vistas');
     rig=stepBack?singerWideRig(start,duration,(seed+i)%2?1:-1,false):ochisabiLockRig(start,duration);
     specialMove=rig.choice
   }else if(!white&&canAutoRig&&!locks[opts.frame]&&isPreChorusFinalPush){
     const prevX=previous?.rig.keys.at(-1).v[5]||.3;
     const fxLevel=lessFx?0:(opts.fx??sp.fx??1);
     rig=preChorusPushRig(start,duration,-Math.sign(prevX||1),(seed>>>3)+arc.index,fxLevel);specialMove='prePush'
   }else if(!white&&canAutoRig&&!locks[opts.frame]&&arc.part==='chorus'&&arc.lead&&rule.beat1Release&&rule.shotPool.includes('vistas')){
     const fxLevel=lessFx?0:(opts.fx??sp.fx??1);
     rig=chorusReleaseRig(start,duration,(seed>>>7)+i,fxLevel);specialMove='chorusRelease'
   }else if(!white&&canAutoRig&&!locks[opts.frame]&&rule.shotPool.includes('halves')&&arc.part==='bridge'&&arc.lead&&duration>=5.5){
     rig=bridgeCooldownRig(start,duration,(seed>>>11)+i);specialMove='bridgePush'
   }else if(canAutoRig&&group){
     const fxLevel=lessFx?0:(opts.fx??sp.fx??1);
     const shotRng=dice(seed^Math.imul(i+1,197347));
     const name=phraseView(arc.part,group,paths,shotRng,fxLevel);
     rig=shotTemplate(id,name);rig.name=base.name;
     if(!steady)rig.curve=curveForShot(arc.part,group,sp.key,fxLevel,shotRng);
     if(!steady&&fxLevel>=2&&['chorus','pre_chorus','interlude'].includes(arc.part)){
       const inClimax=arc.part==='chorus'&&!!(arc.partObj?.climax&&start>=arc.partObj.climax.start&&start<=arc.partObj.climax.end);
       const snappyPeak=arc.part==='chorus'&&(arc.emphasis||feel.drive>.62||inClimax);
       rig.seconds=snappyPeak?Math.max(3.6,(rig.seconds||12)*.74):Math.max(4.5,(rig.seconds||12)*.82);
     }
     const pos=previous?.rig.keys.at(-1).v[5]||.4;
     const side=Math.sign(pos)*(random()<.59?-1:1);
     for(const k of rig.keys){
       const v=k.v;
       v[5]=group==='vistas'&&['vistasHall','vistasRise','vistasBack'].includes(name)?0:side*Math.abs(v[5]);
       if(group==='faces'&&name!=='facesTight'){v[0]=Math.max(.63,v[0]);v[5]=side*clamp(Math.abs(v[5]),.32,.48)}
     }
   }
   if(steady&&canAutoRig&&rig!==base){
     rig={...copy(rig),seconds:Math.max(rig.seconds||10,(rig.seconds||10)*1.45)}
   }
   if(!edit?.locked&&base.mount)rig={...rig,mount:base.mount};
   if(!edit?.locked&&base.trigger&&base.trigger!=='song'){
     rig={...rig,clock:{u:0,dir:1,at:start-(base.trigger==='pre'?base.preRoll||.5:0)},edited:true};
   }

   // Studio replaces this route with a frontal lens. Its family must not
   // depend on the unsynchronised CAM's opening key (e.g. a wide reveal).
   const role=white&&canAutoRig?group:roleAt(rig,start+duration*.5);
   // Close-up Roll 0° reset & 2D cutout Dutch-tilt cap (±15°)
   if(canAutoRig&&rig.keys?.length){
     if(rig===base)rig=copy(rig);
     for(const k of rig.keys){
       if((role==='faces'||k.v[0]<1.12)&&DIRECTOR_RULES.constraints.closeupRollReset)k.v[6]=0;
       else k.v[6]=clamp(k.v[6],-rollCap,rollCap);
       // Respect source maxYawDeg for 2D cutout
       k.v[2]=clamp(k.v[2],-caps.maxYawDeg,caps.maxYawDeg)
     }
   }

   // Check both actual lenses after fitting, linking and timing the shots.
   // MIX reserved for Bridge entry, Outro, Intro, Linked-Motion (and validated for >=2 scale jump below).
   // Big accents can also mark a refrain pickup or a scored phrase change.
   let transition=opts.transition,length=0;
   const intentional=edit?.transition;
   const seconds=edit?.seconds??opts.seconds;
   if(intentional){
     transition=intentional==='cut'?'mix':intentional;
     length=intentional==='cut'?0:Math.min(seconds,duration*.4)
   }else if(opts.autoCut==='style'){
     const enteringOchisabiRelease=arc.part==='ochisabi'&&nextPart?.label==='chorus';
     const rmsJump=nextStart!=null?rmsSurgeAt(nextStart):0;
     const canSpecial=!steady&&!lessFx&&opts.fx>0&&(i-lastSpecialShot)>=specialCooldown;
     const allowFlash=sp.allowFlash!==false&&!lessFx&&opts.fx>0;
     const flashThr=sp.flashThreshold??0.22;
     const lift=arc.part!=='chorus'&&nextPart?.label==='chorus';
     const returnToSinger=arc.part==='interlude'&&nextPart&&nextPart.label!=='interlude';
     const breath=arc.part==='intro'&&nextPart?.label==='verse'||arc.part!=='bridge'&&nextPart?.label==='bridge';
     const dipTime=clamp(track.beat,.45,.75);
     const peak=arc.hook&&nextPart?.label==='chorus'&&
       (arc.emphasis||rmsJump>=flashThr||nextPart.last&&arc.progress<.56&&end>=nextPart.start+.56*(nextPart.end-nextPart.start));
     const stageHit=automatic&&canSpecial&&['concert','rock','fast'].includes(sp.key)&&
       (lift||returnToSinger||peak||arc.hook&&nextPart?.label==='interlude');
     const candidates=stageHit?['flash','wipe','dve'].filter(id=>rule.transitions.includes(id)&&
       (id!=='flash'||allowFlash)&&(id!=='dve'||!arc.lead)):[];
     if(specialMove==='coldOpen'||arc.partObj.beamOnly||sourceShots.beamGap&&nextStart===sourceShots.beamGap.start){
       transition='cut'
     }else if(automatic&&canSpecial&&lyrical&&dips<2&&breath&&rule.transitions.includes('dip')&&
         duration>=dipTime*2&&!track.phrases.some(p=>p.start<end-.035&&p.end>end-dipTime)){
       transition='dip';length=dipTime;lastSpecialShot=i;dips++
     }else if(enteringOchisabiRelease&&rule.highAngleBurstOnRelease&&allowFlash&&canSpecial){
       transition='flash';length=Math.min(.42,duration*.25);lastSpecialShot=i
     }else if(candidates.length){
       const others=candidates.filter(id=>id!==lastHit);
       const pool=others.length?others:candidates;
       transition=rmsJump>=flashThr&&pool.includes('flash')?'flash':pool[Math.floor(random()*pool.length)];
       length=Math.min(duration*.28,transition==='flash'?.34:clamp(track.beat*(transition==='dve'?1.25:1),.34,.66));
       lastSpecialShot=i;lastHit=transition
     }else if(canSpecial&&allowFlash&&nextPart?.label==='chorus'&&rmsJump>=flashThr){
       transition='flash';length=Math.min(.38,duration*.25);lastSpecialShot=i
     }else if(automatic&&hot&&canSpecial&&wipes<1&&(lift||returnToSinger)&&rule.transitions.includes('wipe')){
       transition='wipe';length=clamp(track.beat,.34,.56);lastSpecialShot=i;wipes++
     }else if(sp.key==='lyricpv'&&!usedGlyph&&canSpecial&&canAutoRig&&!white&&!locks[opts.frame]&&
         opts.fx===2&&opts.lyrics&&opts.lyricLayout!=='single'&&(edit?.typeStyle||opts.typeStyle)==='auto'&&
         arc.hook&&arc.lead&&nextPart?.label==='chorus'&&rule.transitions.includes('glyph')&&
         duration>=3.2&&hasVocalDuring(end-.92,end+.28)){
       // One sung glyph can lead out of the opening chorus shot. The usual
       // transition budget and same-camera rejection are applied downstream.
       transition='glyph';length=Math.min(seconds,.75,duration*.22);lastSpecialShot=i;usedGlyph=true
     }else if(nextPart?.label==='bridge'||arc.part==='bridge'||arc.part==='outro'){
       transition='mix';length=Math.min(Math.max(1.2,seconds),duration*.32)
     }else if((sp.key==='ballad'||sp.key==='cinema')&&!arc.hook&&random()<.24){
       transition='mix';length=Math.min(Math.max(1.2,seconds),duration*.30)
     }else{
       transition='cut';length=0
     }
   }else if(opts.autoCut!=='cut'){
     length=Math.min(seconds,duration*.4)
   }

   const shot={
     cueId:'cue-'+String(i+1).padStart(3,'0'),
     start,end,id,rig,role,length,transition,arc,key:false,
     section:arc.part,cueEdit:edit,specialMove,split1x3:false,overrideBy:'auto'
   };
   if(rig.emptyStage){shot.emptyStage=true;shot.specialMove='emptyStage'}
   // Keep the instrumental slots and their lighting cues, but always show the singer.
   const pureInstrumental=!hasVocalDuring(start,end)&&['interlude','intro','outro'].includes(arc.part);
   const {min:beamMin,max:beamMax}=DIRECTOR_RULES.sections.interlude.beamOnly;
   const laser=pureInstrumental&&LiveLighting.hasLaserPass(shot);
   const beam=beams&&arc.part==='interlude'&&duration>=beamMin&&duration<=beamMax&&!previous?.venueShot&&
     !track.phrases.some(p=>p.end>start&&p.start<end)&&(arc.partObj.beamOnly||laser);
   const reserve=sourceShots.beamGap?.start>start?1:0;
   const regular=duration>=3.8&&(arc.part==='interlude'||(arc.part==='intro'&&duration>=5.2)||
     (arc.part==='outro'&&i===cues.length-1&&duration>=7.5));
   // Tasteful architectural detail cutaways (max 1-2 per song, fx>=2, pure instrumental only).
   const canEmptyDetail=!white&&!specialMove&&!previous?.emptyStage&&!previous?.venueShot&&
     globalThis.ShotPlanner?.feature('emptyStage',i,start)!==false&&
     rule.allowVenueWide!==false&&sp.allowVenueWide!==false&&canAutoRig&&!locks[opts.frame]&&
     pureInstrumental&&emptyViewCount<maxEmptyViews&&(i-lastEmptyShot)>=3&&
     !beam&&!arc.partObj.beamOnly&&duration>=3.2&&duration<=9.5&&
     (arc.part==='interlude'||
       (arc.part==='intro'&&!cold&&(nextPart?.label==='intro'||i>0))||
       (arc.part==='outro'&&i<cues.length-1));
   if(canEmptyDetail&&!laser){
     const fresh=profEmpty.filter(v=>!usedEmptyViews.has(v.name));
     const arch=fresh.filter(v=>v.lampTilt==null);
     const detailPool=(emptyViewCount===0&&arch.length)?arch:(fresh.length?fresh:profEmpty);
     const picked=detailPool[Math.abs(seed+i*3)%detailPool.length];
     if(picked){
       shot.rig=emptyCutawayRig(id,start,duration,seed+i,shot,false,picked);
       shot.emptyStage=true;shot.role='vistas';shot.specialMove='emptyStage';
       shot.split1x3=false;shot.key=false;
       if(!edit?.transition){shot.transition='cut';shot.length=0}
       usedEmptyViews.add(picked.name);
       emptyViewCount++;lastEmptyShot=i
     }
   }else if(!white&&!specialMove&&!(arc.part==='intro'&&nextPart?.label!=='intro')&&
      rule.allowVenueWide&&rule.shotPool.includes('vistas')&&sp.allowVenueWide!==false&&opts.fx>0&&
      venueCount<maxVenue-reserve&&!moreSinger&&pureInstrumental&&canAutoRig&&!locks[opts.frame]&&
      !previous?.venueShot&&(regular&&globalThis.ShotPlanner?.feature('venueWide',i,start)!==false||beam||laser&&duration>=2.35)){
     shot.rig=singerWideRig(start,duration,(seed+i)%2?1:-1,laser||beam);
     shot.specialMove=shot.rig.choice;
     shot.venueShot=true;shot.role='vistas';
     venueCount++
   }
   // The profile only grants permission. A single frame remains a valid choice.
   const maxSplits=sp.maxSplits??2;
   const eligible1x3=canAutoRig&&!white&&rule.allowSplit1x3&&Boolean(sp.allowSplit1x3)&&!lessFx&&!steady&&opts.fx>0&&!shot.emptyStage&&!edit?.locked&&!locks[opts.frame]&&
     duration>=3.0&&splitCount<maxSplits&&(i-lastSplitShot)>=5&&
     arc.part==='chorus'&&arc.index>=(rule.split1x3MinChorusIndex??1)&&!arc.lead&&!specialMove;
   if(eligible1x3&&globalThis.ShotPlanner?.split(shot,i,splitCount)){
     shot.split1x3=true;
     shot.splitRigs=buildSplit1x3Rigs(start,duration,(seed>>>5)+i*3);
     splitCount++;lastSplitShot=i
   }
   if(edit?.locked)shot.feel=feel;
   else fitShot(shot,feel);
   if(canAutoRig&&shot.rig.choice==='facesTight'&&!shot.rig.edited&&!shot.rig.clock){
     shot.rig.cueClock={start,duration:(duration-length)*.86}
   }
   list.push(shot);history.push(id);paths.push(shot.rig.choice)
 }

 // Match motion first, then apply the transition budget to the final shot order.
 if(!white&&sp.allowLinked!==false&&opts.autoCut==='style'&&opts.roam!=='fixed'&&!locks[opts.frame]&&!steady){
   const maxLinked=sp.maxLinked??1;
   for(let i=0;i<list.length-1&&linkedCount<maxLinked;i++){
     const a=list[i],b=list[i+1];
     if(a.emptyStage||b.emptyStage||a.split1x3||b.split1x3||a.cueEdit?.locked||b.cueEdit?.locked||a.cueEdit?.cam!=null||b.cueEdit?.cam!=null||a.cueEdit?.show?.motion||b.cueEdit?.show?.motion)continue;
     if(a.length&&a.transition!=='mix'||a.cueEdit?.transition||a.id===b.id||a.rig.edited||b.rig.edited||a.specialMove||b.specialMove)continue;
     // Enforce >= 2 scale levels (vistas -> halves/faces, or figures -> faces)
     const jump=Math.abs((SCALE_LEVEL[a.role]??1)-(SCALE_LEVEL[b.role]??1));
     if(jump<mixMinJump||!['figures','vistas'].includes(a.role)||!['faces','halves'].includes(b.role))continue;
     if(['intro','outro','ochisabi'].includes(a.arc.part)||a.end-a.start<4.5||b.end-b.start<4.0)continue;
     if(i>0&&list[i-1].linkedMotion)continue;
     const dir=linkedCount%2===0?-1:1;
     linkMotion(a,b,dir);
     linkedCount++
   }
 }
 return finishDirection(list)
}
function storyLook(s,i){
 const less=typeof quickTweaks!=='undefined'&&quickTweaks.lessFx;
 // Keep template rotation tied to the score, even when PGM borrows another
 // lens. The actual pose is still used for clearance and caption placement.
 return PVVariety.shot(s.proSource||s,i,activeStylePersonality(),less)
}
