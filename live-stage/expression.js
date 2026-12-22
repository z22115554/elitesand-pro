'use strict';
// Use the same energy reference for each shot and lyric, regardless of cut rate.
// Short averages follow accents, long averages give the song its own dynamic range.
function expressionMap(song){
 const {energy,energyRate:hz,bpm}=song.audio;
 const beat=clamp(song.beat,.26,1.35),tempo=clamp((bpm-76)/88);
 const sum=new Float64Array(energy.length+1);
 for(let i=0;i<energy.length;i++)sum[i+1]=sum[i]+energy[i];
 const index=t=>clamp(Math.round(t*hz),0,energy.length);
 function mean(start,end){
   const a=index(start),b=index(end);
   return (sum[b]-sum[a])/Math.max(1,b-a)
 }
 const levels=Array.from({length:Math.max(1,Math.ceil(song.meta.duration))},(_,i)=>mean(i,i+1)).sort((a,b)=>a-b);
 const lo=levels[Math.floor(levels.length*.12)],range=Math.max(20,levels[Math.floor(levels.length*.92)]-lo);
 const power=(a,b)=>clamp((mean(a,b)-lo)/range);
 function read(a,b,section,lines){
   const span=b-a,win=Math.min(beat*2,span*.42);
   const level=power(a,b),head=power(a,a+win),tail=power(b-win,b);
   const rise=tail-head,attack=head-power(a-beat*1.5,a);
   let soft=0,hot=0,density=0;
   if(!song.musicOnly)for(const l of lines){
     const m=song.world.section[l.src]||{};
     soft+=Number(!!(m.wet||m.lost||m.frost||m.dream||m.love));
     hot+=Number(!!(m.fire||m.pulse||m.road));
     // Count sung units per second. A romanized word need not be one beat per letter.
     const n=l.text.match(/[a-zA-Z]+|[\p{L}\p{N}]/gu)?.length||0;
     density=Math.max(density,n*1000/Math.max(300,l.duration))
   }
   const dense=density>6.8,hook=section==='chorus';
   const drive=clamp(.6*level+.19*tempo+.12*clamp((density-2)/6)+(hook?.12:0)+.12*Math.sign(hot-soft));
   const calm=section==='outro'||drive<.31||soft>hot&&drive<.54;
   const lift=section==='pre_chorus'||rise>.25&&tail>.5;
   const hit=attack>.27&&head>.47;
   let mood='flow';
   if(section==='outro'||rise<-.32&&tail<.36)mood='fade';
   else if(hit)mood='accent';
   else if(lift)mood='build';
   else if(calm)mood='soft';
   else if(drive>=.7||dense&&drive>=.47)mood='drive';
   const curve={soft:'glide',fade:'coast',accent:drive>.76&&attack>.52?'brake':'coast',
     build:rise>.55&&tail>.72?'reveal':'gather',drive:dense||tempo>.66?'rush':'double',flow:'smooth'}[mood];
   const timing=dense||span<1.32?'fastBoth':{soft:'slowBoth',fade:'fastStart',accent:'fastStart',
      build:'fastEnd',drive:'fastBoth',flow:span>=beat*7?'slowBoth':'natural'}[mood];
   return {mood,curve,timing,drive,dense}
 }
 const letters=song.lines.map(l=>{
    const a=l.time/1000,b=a+l.duration/1000;
    const section=song.meta.sections.findLast(s=>s.start<=a+.09)?.label;
    return read(a,b,section,[l])
 });
 const shots=song.cues.map(([a,,,,,,section],i)=>{
   const b=song.cues[i+1]?.[0]??song.meta.duration;
   return read(a,b,section,song.lines.filter(l=>l.time/1000<b&&(l.time+l.duration)/1000>a))
 });
 return {letters,shots}
}
const moodLabels={soft:'輕柔',fade:'收束',accent:'重拍',build:'漸強',drive:'強拍密集',flow:'平穩'};
function fitShot(s,feel){
 const r=s.rig;
 s.feel=feel;
 if(r.edited||s.cueEdit?.cam!=null||opts.roam==='fixed')return;
 let curve=feel.curve;
 // Keep the pace control and restrained styles authoritative. Do not whip a close-up.
 if(opts.fx===0)curve=feel.drive<.45?'glide':'smooth';
 else if(roleOf(interp(r,.5))==='faces'||opts.pace<.6||s.end-s.start<2.6)
    curve=({brake:'coast',reveal:'gather',rush:'smooth',double:'smooth'})[curve]||curve;
 const duration=s.end-s.start;
 const extent=Math.min(1,duration*opts.pace/r.seconds*(.82+.36*feel.drive));
 s.rig={...r,curve,take:{start:s.start,duration,extent}}
}
// Warp the visible part of a shot once, independent of the song's absolute time.
// Let the same rig continue through pre-roll and manual takeovers.
function takePhase(rig,t){
 const {start,duration,extent}=rig.take;
 const u=(t-start)/duration;
 const warp=cameraCurves[rig.curve].warp||((x)=>x*x*(3-2*x));
 const progress=u<0||u>1?u:warp(u);
 return 1-Math.abs(((.5+(progress-.5)*extent)%2+2)%2-1)
}
function phraseTiming(c,id,automatic){
 if(!id||id==='natural')return;
 const rapidIn=id==='fastBoth'||id==='fastStart',rapidOut=id==='fastBoth'||id==='fastEnd';
 const beat=clamp(track.beat,.28,1.15);
 const fast=automatic?clamp(beat*.38,.13,.24):.19;
 const slow=automatic?clamp(beat*1.28,.41,.93):1.02;
 if(!automatic||c.enter!=='esSungLand')c.inDur=Math.min(c.dur*(rapidIn?.14:.39),rapidIn?fast:slow);
 c.outDur=Math.min(c.dur*(rapidOut?.12:.34),rapidOut?fast*.79:slow*.83);
 if(automatic)c.outDur=Math.min(c.outDur,Math.max(.04,c.dur-c.inDur))
}
