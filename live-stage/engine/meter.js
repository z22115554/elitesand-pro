'use strict';
// Recover pulse groupings from attacks, independently of the detector's downbeat.
// A strong hit on every other detected beat can be a backbeat. Require support
// across the song (and the vocal, when present) before halving a tempo.
function pulseSpectrum(audio,period){
 const {energy,energyRate:hz,duration}=audio;
 const points=[],base=60/period,tau=2*Math.PI;
 const weak={half:0,whole:0,sub:0,offset:0,fitted:base,locked:false};
 if(duration<8||hz<12||!(base>0))return weak;
 // Positive RMS changes only. Limit the effect of isolated loud transients.
 const r=Math.max(1,Math.round(.04*hz));
 let mass=0;
 for(let i=r;i<energy.length-r;i++){
   let a=0,b=0;
   for(let j=0;j<r;j++){a+=energy[i-1-j];b+=energy[i+j]}
   const rise=(b-a)/r;
   if(rise<3.5)continue;
   const weight=Math.min(2.2,2*rise/Math.sqrt(1250+10*b/r));
   points.push(i/hz,weight);mass+=weight
 }
 if(points.length<20||mass<12)return weak;
 // Test a narrow band around the detector. At a 50 Hz analysis rate, small
 // lag errors can otherwise drift an entire beat by the final chorus.
 function measure(bpm){
   const freq=tau*bpm/120;
   let x=0,y=0,p=0,q=0,g=0,h=0;
   for(let i=0;i<points.length;i+=2){
     const f=freq*points[i],w=points[i+1],a=Math.cos(f),b=Math.sin(f);
     const c=a*a-b*b,d=2*a*b;
     x+=w*a;y+=w*b;p+=w*c;q+=w*d;g+=w*(c*c-d*d);h+=w*2*c*d
   }
   const half=Math.hypot(x,y)/mass,whole=Math.hypot(p,q)/mass,sub=Math.hypot(g,h)/mass;
   const score=whole+.68*half+.44*sub;
   return {half,whole,sub,score,fitted:bpm,offset:Math.atan2(q,p)/(2*freq),halfOffset:Math.atan2(y,x)/freq}
 }
 const raw=measure(base);
 let best=raw;
 if(duration>=22){
   const step=Math.max(.018,Math.min(.08,10/duration));
   for(let f=base-1;f<=base+1;f+=step){
     const m=measure(f);if(m.score>best.score)best=m
   }
   const peak=best.fitted;
   for(let j=-4;j<=4;j++){
     const m=measure(peak+step*j/5);if(m.score>best.score)best=m
   }
 }
 const locked=best.score>.32&&best.score>raw.score*1.2+.035&&
   Math.abs(best.fitted-base)*duration/60>.14&&(best.whole>.09||best.half>.09);
 return {...(locked?best:raw),locked}
}
function pulseReport(audio,lyrics=[]){
 const {beats,energy,energyRate:hz,bpm}=audio;
 const mean=list=>list.reduce((s,x)=>s+x,0)/Math.max(1,list.length);
 const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)]||0;
 const estimated=(beats.at(-1)-beats[0])/(beats.length-1);
 const rawPeriod=Number.isFinite(estimated)&&estimated>.05?estimated:60/bpm;
 const spectrum=pulseSpectrum(audio,rawPeriod);
 const period=60/spectrum.fitted;
 const off=(beats[0]||0)-spectrum.offset;
 // Inspect corrected peaks when the original grid lands on the wrong
 // subdivision. Preserve the input phase on weak or ambiguous onsets.
 const nudge=spectrum.whole>.45&&Math.abs(off-period*Math.round(off/period))>.045;
 const first=spectrum.locked||nudge?(spectrum.whole>.09?spectrum.offset:spectrum.halfOffset):(beats[0]||0);
 const origin=first-period*Math.floor(first/period);
 const samples=beats.map((t,i)=>{
   if(spectrum.locked||nudge)t=origin+i*period;
   const c=Math.round(t*hz),r=Math.max(1,Math.round(.072*hz));
   const cut=(x,y)=>energy.slice(Math.max(0,x),Math.max(0,y));
   const before=mean(cut(c-r*2,c-1));
   const at=mean(cut(c,c+r+2));
   const peak=Math.max(0,...cut(c-2,c+r+1));
   return .48*at+.22*peak+.63*Math.max(0,peak-before)
 });
 const classes=Array.from({length:4},(_,k)=>mean(samples.filter((_,i)=>i%4===k)));
 const even=(classes[0]+classes[2])*.5,odd=(classes[1]+classes[3])*.5;
 const contrast=Math.abs(even-odd)/Math.max(1,(even+odd)/2);
 const parity=even>=odd?0:1;
 // Compare 4/4 (mod 4) vs 3/4 waltz / 6/8 triple-feel (mod 3) accent concentration
 const classes3=Array.from({length:3},(_,k)=>mean(samples.filter((_,i)=>i%3===k)));
 const mean3=Math.max(1,mean(classes3)),mean4=Math.max(1,mean(classes));
 const spread3=(Math.max(...classes3)-Math.min(...classes3))/mean3;
 const spread4=(Math.max(...classes)-Math.min(...classes))/mean4;
 const timeSignature=(samples.length>=24&&spread3>=.082&&spread3>spread4*2.1)?'3/4':'4/4';
 // Percussive onset attack density (strong transients/sec) and chorus hot-zone RMS wall (top 30% energy mean)
 let onsetCount=0,lastOnset=-1;
 const rWin=Math.max(1,Math.round(.04*hz));
 for(let i=rWin;i<energy.length-rWin;i++){
   let a=0,b=0;for(let j=0;j<rWin;j++){a+=energy[i-1-j];b+=energy[i+j]}
   const rise=(b-a)/rWin;
   if(rise>=30&&(i/hz-lastOnset)>=.14){onsetCount++;lastOnset=i/hz}
 }
 const onsetRate=onsetCount/Math.max(1,audio.duration||1);
 const meanE=energy.length?energy.reduce((s,x)=>s+x,0)/energy.length:135;
 const sortedE=Array.from(energy).sort((a,b)=>b-a);
 const topN=Math.max(1,Math.floor(sortedE.length*.3));
 let topSum=0;for(let i=0;i<topN;i++)topSum+=sortedE[i];
 const hotRms=(topSum/topN)/255;
 let wins=0,total=0;
 for(let i=0;i+16<=samples.length;i+=16){
  const group=samples.slice(i,i+16);
  const dif=group.reduce((s,x,k)=>s+(k%2===parity?x:-x),0);
  if(Math.abs(dif)>8){wins+=dif>0;total++}
 }
 const ds=[],chars=[],intervals=[];
 for(let i=0;i<lyrics.length-1;i++){
   const l=lyrics[i],span=(lyrics[i+1].ms-l.ms)/1000;
   if(span<.5||span>10)continue;
   let n=l.text.replace(/[\p{P}\s]/gu,'').length;
   if(!n)continue;
   if(/^[\x00-\x7F\s]+$/.test(l.text)) n=l.text.trim().split(/\s+/).length*1.45;
   ds.push(span);chars.push(n/Math.min(span,l.d>600?l.d*.001:span));
   intervals.push(span/period)
 }
 const meter=mean(intervals.map(t=>Math.cos(Math.PI*t/4)));
 const beat8=mean(intervals.map(t=>Math.cos(Math.PI*t/2)));
 return {period,rawPeriod,origin,nudge,spectrum,contrast,parity,wins:wins/Math.max(total,1),meter,beat8,span:median(ds),speed:median(chars),n:ds.length,timeSignature,onsetRate,hotRms,meanE}
}

// Do not overwrite or re-time the original analysis. Evidence for half-time must come from
// the audio itself, or the combination of a sparse vocal and longer grouped beats.
function pulseChoice(setting){
 const id=typeof setting==='string'?setting:setting?.mode;
 const manual=id==='manual'&&Number.isFinite(setting.bpm)&&setting.bpm>=30&&setting.bpm<=360;
 const mode=manual?'manual':['original','half','double'].includes(id)?id:'auto';
 const shift=Number.isFinite(setting?.shift)?Math.max(-2000,Math.min(2000,Math.round(setting.shift))):0;
 return {mode,bpm:manual?Math.round(setting.bpm*100)/100:0,shift}
}
function classifyVisualPace(r,bpm){
 const hasLyrics=r.n>=4&&r.span>0&&r.speed>0;
 const fastVocal=r.n>=6&&(r.speed>=4.3||(r.speed>=3.4&&r.span<=2.75&&r.onsetRate>=3.2));
 const fastAudio=(r.onsetRate>=3.45&&(r.meanE>=150||r.hotRms>=.86))||(r.onsetRate>=3.85);
 if(fastVocal||fastAudio)return 'fast';
 const slowVocal=hasLyrics&&r.speed<=2.48&&r.span>=4.6&&r.onsetRate<=2.35&&r.meanE<152;
 const slowAudio=r.onsetRate<=2.15&&r.meanE<142&&r.hotRms<.86;
 const slowBpm=bpm>0&&bpm<88&&r.onsetRate<=2.55&&(!hasLyrics||r.speed<3.2);
 if(slowVocal||slowAudio||slowBpm)return 'slow';
 return 'mid'
}
function choosePulse(audio,lyrics,setting='auto'){
 const {mode,bpm,shift}=pulseChoice(setting);
 const r=pulseReport(audio,lyrics),b=audio.bpm;
 const {half:halfPower,whole,locked,fitted}=r.spectrum;
 const repeatedAccent=r.wins>.68&&r.contrast>.108;
 const sparse=r.n>=5&&r.span>=3.2&&r.speed<3.22;
 const long=r.span>4.15&&r.speed<2.8;
 const grouped=r.meter>.37&&r.span/r.period>=7;
 const steady=whole>.46&&halfPower<.04&&r.contrast<.12;
 const meanE=r.meanE;
 // Octave Dueler: combine audio energy wall, onset density, and LRC syllable speed/line span
 const fastVeto=(r.onsetRate>=3.35)||(r.n>=6&&r.speed>=4.2)||(r.n>=6&&r.span>0&&r.span<=2.85)||(meanE>=162&&r.contrast<.24);
 const softBallad=b>=128&&!fastVeto&&meanE<=148&&r.onsetRate<=2.25&&(r.n>=3&&r.span>=4.5&&r.speed>0&&r.speed<2.55);
 const vocalHalf=sparse&&!steady&&!fastVeto&&(
   repeatedAccent&&(long||grouped)||
   b>=133&&long&&r.meter>.28||
   halfPower>.105&&(grouped||long||halfPower>whole*.76)||
   b>=136&&grouped&&r.speed<2.95&&halfPower>.058&&r.wins>.62);
 const distinct=halfPower>.28&&halfPower>whole*.3;
 const audioHalf=!fastVeto&&(r.n<4||r.speed<3.8)&&(
   r.contrast>.61&&r.wins>.82&&(r.contrast>.9||halfPower>.06)||distinct&&whole>.18&&audio.duration>=12);
 const slow=b<=196&&(b>=116&&(vocalHalf||softBallad)||b>=108&&audioHalf);
 // Half-time rescue for fast songs misdetected at ~62-98 BPM (e.g. Inferno / fast rock / rap)
 const autoDouble=mode==='auto'&&b>=62&&b<=98&&r.onsetRate>=3.4&&meanE>=168&&(r.n<4||r.speed>=3.0||r.span<=2.8);
 const half=mode==='half'||(mode==='auto'&&slow),double=mode==='double'||autoDouble;
 const manual=mode==='manual',refine=mode==='auto'&&(locked||r.nudge);
 const ratio=half?.5:double?2:1;
 const period=manual?60/bpm:(refine?r.period:r.rawPeriod)/ratio;
 let first=audio.beats[0]||0;
 if(refine)first=r.origin;
 if(half)first+=r.parity*period/2;
 // Offsets are stored as integer milliseconds. Snapping within half a
 // millisecond keeps "align at zero" from jumping a full beat at the wrap.
 const wrap=(x,p)=>{
   const y=x-p*Math.floor(x/p);
   return y<=.0005001||p-y<=.0005001?0:y
 };
 const origin=wrap(first,period),start=wrap(first+shift/1000,period);
 let beats=[];
 if(!shift&&!refine&&!manual&&!double){
   beats=half?audio.beats.filter((_,i)=>i%2===r.parity):audio.beats.slice()
 }else{
    if(period>0&&Number.isFinite(period))for(let t=start;t<audio.duration;t+=period)beats.push(t)
 }
 if(!beats.length)beats.push(start<audio.duration?start:0);
 const chosen=manual?bpm:Math.round((refine&&locked?fitted:b)*ratio*100)/100;
 const visualPace=classifyVisualPace(r,chosen);
 return {...audio,beats,bpm:chosen,rawBpm:b,corrected:mode==='auto'&&(slow||autoDouble),phase:r.parity,
   timeSignature:r.timeSignature,visualPace,
   pulse:{mode,shift,origin,period,refine,half,double,multiplier:ratio,timeSignature:r.timeSignature,visualPace,
     onsetRate:+r.onsetRate.toFixed(2),hotRms:+r.hotRms.toFixed(2),vocalSpeed:+r.speed.toFixed(2),lineSpan:+r.span.toFixed(2),
     reason:manual?'manual':mode!=='auto'?mode:autoDouble?'fastVocal':slow?(vocalHalf||softBallad)?'phrasing':'accents':refine?'drift':'raw'}}
}
const directorDefaults={pace:1,rate:.64,bounce:0,surface:'venue',amount:1,frame:'auto',family:'auto',route:'auto',meter:'auto',place:'tour',detail:'fine'};
const prefsAllowed={pace:[.45,.72,1,1.36,1.75],rate:[.26,.4,.64,1,1.48,2],bounce:[0,1],surface:['venue','dry','soft','glass'],amount:[.54,1,1.28],frame:['auto','bust','body','wide','face'],family:['auto','calm','travel','orbit','lift','pulse','faces','halves','figures','vistas','settle','unfold','approach','scan'],route:['auto'],meter:['auto','original','half','double'],place:Object.keys(places),detail:['fine','light']};
function preferences(input={}){
 const v={...directorDefaults};
 for(let k in v){let x=typeof v[k]==='number'?+input[k]:input[k];if(prefsAllowed[k].includes(x))v[k]=x}
 if(input.meter&&typeof input.meter==='object')v.meter=pulseChoice(input.meter);
 if(routeGroups[v.family]?.includes(input.route))v.route=input.route;
 return v
}
function settingsFromPage(){
 return preferences(typeof params==='undefined'?{}:Object.fromEntries(params))
}
if(typeof module!=='undefined')module.exports={pulseReport,choosePulse};
