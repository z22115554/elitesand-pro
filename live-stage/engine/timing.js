'use strict';
// Keep samples off the exported song data. The planner spreads the song into
// a fresh object but shares its phrase array, even when rebuilding cues.
const deliveryByPhrases=new WeakMap();
function phraseFlowAt(t){
 const series=deliveryByPhrases.get(this.phrases);
 if(!series)return;
 const {step,cues}=series;
 return cues[Math.max(0,Math.min(cues.length-1,Math.round(t/step)))]
}
function timing({meta,lyrics,audio,options}){
 const {energy,energyRate:hz,beats,duration:D}=audio;
 const bpm=Number.isFinite(audio.bpm)&&audio.bpm>=1&&audio.bpm<1200?audio.bpm:110;
 const limit=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v)),round=x=>Math.round(1000*x)/1000;
 const estimated=beats.length>1?(beats.at(-1)-beats[0])/(beats.length-1):0;
 const beat=Number.isFinite(estimated)&&estimated>.05?estimated:60/bpm,zero=Number.isFinite(beats[0])?beats[0]:0;
 const pulse=t=>zero+beat*Math.round((t-zero)/beat);
 const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const sig=s=>[...s].reduce((n,x)=>Math.imul(n^x.charCodeAt(0),16777619)>>>0,2166136261);
 const avg=(v)=>v.reduce((a,b)=>a+b,0)/Math.max(v.length,1);
 const sum=[0];for(let x of energy)sum.push(sum.at(-1)+x);
 function rms(t,d=3){
   let a=limit(Math.round((t-d/2)*hz),0,energy.length),b=limit(Math.round((t+d/2)*hz),0,energy.length);
   return (sum[b]-sum[a])/Math.max(1,b-a)
 }
 const levels=Array.from({length:Math.ceil(D)},(_,i)=>rms(i)).sort((a,b)=>a-b);
 const quant=q=>levels[Math.floor(q*levels.length)];
 const power=t=>limit((rms(t,4)-quant(.12))/Math.max(14,quant(.94)-quant(.12)));
 const all=lyrics.map(l=>l.text).join(' '),title=meta.title,h=sig(all); const drive=limit((bpm-72)/92)*.6+quant(.65)/255*.4;
 const canSegment=typeof Intl.Segmenter==='function';
 let graphemes;
 const inspect=s=>Object.values(lexicon).map(rx=>s.match(rx)||[]);
 const phrases=[],lines=[];
 for(let [i,l] of lyrics.entries()){
   const start=l.ms/1000, bound=(lyrics[i+1]?.ms??D*1000)/1000, len=l.text.length;
   if(!len||bound-start<.12)continue;
   const aligned=l.w.length>1&&l.w.every(([w,x,d],k)=>x>=0&&(!k||x>=l.w[k-1][1])&&d>0)&&norm(l.w.map(w=>w[0]).join(''))===norm(l.text);
   const real=aligned?(l.w.at(-1)[1]+l.w.at(-1)[2])/1000:0;
   const span=limit(real||l.d/1000||Math.min(6.5,1.2+len*.29),.28,bound-start);
   const end=Math.min(bound,start+span);
   const words=aligned?l.w.map(([text,x,d])=>({text,start:x,duration:d})):[{text:l.text,start:0,duration:Math.round(span*1000)}];
   const src=phrases.length;
   phrases.push({start,end,text:l.text,words,aligned});
   // Divide long lines at timed word boundaries, or at spaces for line-timed sources.
   let cuts=[0];const latin=/^[\x00-\x7f ]+$/.test(l.text);
   let cursor=0;
   const wordTimes=new Map();
   if(aligned)for(const w of words){
     if(!w.text)continue;
     const x=l.text.indexOf(w.text,cursor);
     if(x<0){wordTimes.clear();break}
     wordTimes.set(x,w.start);cursor=x+w.text.length;
   }
   // NFC still permits combining sequences (e.g. expressive kana or Indic
   // vowels). On old engines only split known simple-script text; an uncertain
   // grapheme is safer as a complete line than as two broken glyphs.
   const simple=canSegment||(
     /^[\x20-\x7e\p{Script=Latin}\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\uac00-\ud7a3\p{P}\p{N}\p{Zs}]+$/u.test(l.text)&&
     !/[\p{M}\p{Cf}\p{Grapheme_Extend}]/u.test(l.text));
   const parts=simple?limit(Math.ceil(len/(latin?31:13)),1,Math.max(1,Math.floor(span/1.55))):1;
   if(parts>1&&canSegment&&!graphemes)graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
   const boundaries=parts>1&&graphemes?new Set(Array.from(graphemes.segment(l.text),s=>s.index)):null;
   const wordStarts=parts>1&&wordTimes.size?[...wordTimes.keys()].filter(n=>
     boundaries?boundaries.has(n):!/[\udc00-\udfff]/.test(l.text[n])):[];
   for(let k=1;k<parts;k++){
     let pos=Math.round(len*k/parts);
     if(/[\udc00-\udfff]/.test(l.text[pos]))pos++; // Never cut a rare kanji in half.
     if(latin){let sp=l.text.indexOf(' ',pos-2);if(sp>0&&sp<pos+7)pos=sp+1}
     if(wordTimes.size){
       // Only use genuine timed word starts that are also grapheme boundaries.
       if(!wordStarts.length)continue;
       pos=wordStarts.reduce((a,b)=>Math.abs(a-pos)<Math.abs(b-pos)?a:b)
     }else if(boundaries){
       while(pos<len&&!boundaries.has(pos))pos++
     }
     if(/[a-zA-Z]/.test(l.text[pos-1])&&/[a-zA-Z]/.test(l.text[pos]))continue;
     if(pos-cuts.at(-1)>=3&&len-pos>=3)cuts.push(pos)
   }
   cuts.push(len);
   const at=n=>n<=0?0:n>=len?Math.round(span*1000):wordTimes.get(n)??Math.round(span*1000*n/len);
   let tm=cuts.map(at);
   if(tm.some((x,j)=>j&&x-tm[j-1]<740)){cuts=[0,len];tm=[0,at(len)]}
   const lineTime=x=>Math.max(0,l.ms+x-75);
   let partsWords;
   if(cuts.length>2&&wordTimes.size===words.length){
     // Reuse only an exact partition. Never split a sung word, guess a time or move it for the 75 ms lead.
     const indices=new Map(Array.from(wordTimes.keys(),(pos,k)=>[pos,k]));
     const ranges=cuts.map((pos,k)=>k===0?0:pos===len?words.length:indices.get(pos));
     const compact=s=>s.replace(/\s/g,'');
     if(ranges.every(Number.isInteger))partsWords=ranges.slice(1).map((b,k)=>{
       const group=words.slice(ranges[k],b),shift=lineTime(tm[k])-lineTime(0);
       const room=Math.min(tm[k+1]-tm[k],lineTime(tm[k+1])-lineTime(tm[k]));
       if(!group.length||compact(group.map(w=>w.text).join(''))!==compact(l.text.slice(cuts[k],cuts[k+1]))
         ||!group.every(w=>typeof w.text==='string'&&compact(w.text)&&Number.isFinite(w.start)&&Number.isFinite(w.duration)&&w.start>=shift&&w.start+w.duration<=shift+room))return null;
       return group.map(w=>({...w,start:w.start-shift}))
     });
     if(partsWords?.some(part=>!part))partsWords=null;
   }
   for(let j=1;j<cuts.length;j++){
     const text=l.text.slice(cuts[j-1],cuts[j]).trim(),time=lineTime(tm[j-1]),duration=tm[j]-tm[j-1];
     if(text)lines.push({text,time,duration,words:cuts.length===2?words:partsWords?.[j-1]??[{text,start:0,duration}],src})
   }
 }
 if(!phrases.length)throw Error('找不到有效的歌詞時間');
 // Compare nonadjacent lyric n-grams. A repeated passage needs musical support.
 const tokens=phrases.map(l=>norm(l.text)),grams=tokens.map(x=>{
   const chars=[...x];return new Set(chars.slice(1).map((c,i)=>chars[i]+c))
 });
 const recur=phrases.map((p,i)=>{
   let max=0;
   for(let j=0;j<phrases.length;j++){
     if(Math.abs(p.start-phrases[j].start)<16||!grams[j].size||tokens[i].length<3)continue;
     let n=0;for(let x of grams[i])if(grams[j].has(x))n++;
     max=Math.max(max,2*n/(grams[j].size+grams[i].size))
   }
   return max>.57?max:0
 });
 const blocks=[];
 let inferred=false;
 const sections=[];

 // Advanced pure-JS phrase features: energy lift, percussive attack density, title motif hit & vocal sustain.
 const force=phrases.map(l=>power((l.start+l.end)*.5));
 const onsetAt=(a,b)=>{
   const i0=limit(Math.round(a*hz),2,Math.max(2,energy.length-2));
   const i1=limit(Math.round(b*hz),i0,Math.max(i0,energy.length-2));
   if(i1-i0<4)return 0;
   let hits=0;
   for(let i=i0;i<i1;i++){
     const rise=(energy[i]+energy[i+1]-energy[i-1]-energy[i-2])*.5;
     if(rise>=20)hits++;
   }
   return limit((hits/Math.max(.5,(i1-i0)/hz))/6.5);
 };
 const cleanTitle=norm(String(title||'').replace(/[（(【\[].*?[）)】\]]/g,''));
 const titleHit=phrases.map((p,i)=>cleanTitle.length>=2&&tokens[i].includes(cleanTitle)?1:0);
 const lift=phrases.map(p=>limit((power((p.start+p.end)*.5)-power(Math.max(0,p.start-4)))*1.8));
 const attack=phrases.map(p=>onsetAt(p.start,p.end));
 // Approximate delivery in spoken units per second. A Latin word should not
 // count as a burst of individual letters in the middle of a CJK line.
 const units=text=>(text.match(/[\p{Script=Latin}]+|[\p{L}\p{N}]/gu)||[]).reduce((n,w)=>
   n+Math.max(1,w.match(/[aeiouyà-öø-ÿ]+/gi)?.length||0),0);
 // A run is two to four different pictures. Find attacks on the audio
 // clock first. A word supplies an exact cut time, a line only a window.
 function findAccents(){
   if(hz<20||!Number.isFinite(beat)||beat<=0||!tokens.some(Boolean))return [];
   const out=[],rise=new Float32Array(energy.length),hist=new Uint32Array(256);
   const half=beat/2,miss=t=>Math.abs(t-Math.round(t/half)*half);
   const fit=t=>limit(1-miss(t)/Math.min(.135,beat*.32));
   const rows=new Map(lyrics.map(l=>[l.ms,l]));
   // A quiet master and a compressed mix can have very different rises.
   // Estimate a strong attack once per song, with a floor for background noise.
   let total=0;
   for(let j=2;j<energy.length-1;j++){
     const v=(energy[j]+energy[j+1]-energy[j-1]-energy[j-2])*.5;
     if(v<6)continue;
     rise[j]=v;hist[Math.floor(v)]++;total++
   }
   if(!total)return [];
   let n=0,k=0;
   while(n<total*.9)n+=hist[k++];
   const scale=Math.max(48,quant(.9)*.29,k-1);
   function onset(t){
     let best=0;
     const a=Math.max(2,Math.ceil((t-.09)*hz)),b=Math.min(rise.length-2,Math.floor((t+.09)*hz));
     for(let j=a;j<=b;j++)best=Math.max(best,rise[j]*(1-3*Math.abs(j/hz-t)));
     return limit(best/scale)
   }
   function inspect(points,start,stop,source,whole){
     const size=points.length;
     if(size<2||size>4)return;
     const first=points[0],last=points.at(-1),times=points.map(w=>w.at);
     const gaps=times.slice(1).map((t,j)=>t-times[j]),short=Math.min(...gaps),long=Math.max(...gaps);
     if(short<.25||long>.84||long>short*2.15||last.at-first.at>2.18)return;
     const music=source==='beats';
     const repeated=!music&&points.some((w,i)=>i&&w.text===points[i-1].text);
     const strength=points.map(w=>w.hit),weakest=Math.min(...strength),mean=avg(strength);
     const meter=avg(gaps.map(fit)),phase=avg(times.map(t=>fit(t-zero)));
     const even=short/long,edge=first.at-start<.18||stop-last.end<.18;
     // A pair has no third attack to corroborate the rhythm. Ask for
     // stronger peaks, or the very clear repeated call of a short hook.
     if(music){
       if(!edge||mean<.79||weakest<.58||meter<.53||phase<.48||even<.62)return;
       if(size===2&&(mean<.88||meter<.64||phase<.60))return;
       // A constant drum loop continues at the same strength on both
       // sides. Without word times require a distinct entrance or release.
       const before=onset(first.at-gaps[0]),after=onset(last.at+gaps.at(-1));
       if(mean-(before+after)/2<.19||Math.min(before,after)>.71)return
     }else{
       if(weakest<(repeated?.24:.42)||mean<(repeated?.56:.65))return;
       if(meter<.38&&!(size>=3&&even>.84&&mean>.77))return;
       if(size===2&&!repeated&&(!edge||mean<.78||meter<.54))return;
       if(!edge&&!repeated&&(mean<.76||meter<.55||size<3))return
     }
     const score=.29*mean+.16*weakest+.16*meter+.09*phase+.11*even+
       (edge?.045:0)+(whole?.055:0)+(repeated?.08:0)+(size-2)*.032;
     if(score<(music?.744:whole?.64:.68))return;
     out.push({times,end:round(last.end),score:round(limit(score)),source:repeated&&source==='onsets'?'words':source})
   }
   function scan(points,start,stop,source,whole=false){
     if(whole){inspect(points,start,stop,source,true);return}
     // Coalesce closely spaced consonants before comparing groups. A
     // sixteenth-note flurry must not create two-frame flashes.
     const distinct=[];
     for(const p of points){
       const prev=distinct.at(-1);
       if(!prev||p.at-prev.at>=.25)distinct.push(p);
       else if(p.hit>prev.hit+.06)distinct[distinct.length-1]=p
     }
     for(let j=0;j<distinct.length-1;j++){
       for(let m=2;m<=4&&j+m<=distinct.length;m++)
         inspect(distinct.slice(j,j+m),start,stop,source,false)
     }
   }
   const calls=[];
   const flush=()=>{
     if(calls.length>=2)scan(calls,calls[0].at,calls.at(-1).end,'lines',calls.length<=4);
     calls.length=0
   };
   for(const [i,p] of phrases.entries()){
     const raw=rows.get(Math.round(p.start*1000)),count=units(p.text),duration=p.end-p.start;
     const call=raw&&!raw.w.length&&raw.d>=135&&raw.d<=820&&tokens[i]&&count<=2&&
       raw.d===Math.round(duration*1000);
     if(!call||calls.length&&(p.start-calls.at(-1).end>.15||p.start-calls.at(-1).at>.84))flush();
     if(call){
       calls.push({at:p.start,end:p.end,text:norm(p.text),hit:onset(p.start)});
       continue
     }
     if(!tokens[i]||!raw)continue;
     const words=p.words.filter(w=>norm(w.text));
     if(raw.w.length&&(!p.aligned||words.length<2||words.at(-1).start+words.at(-1).duration>1000*duration+5))continue;
     // One gap is not proof of interpolation. On a uniform longer grid
     // ignore the word clock and look for independent audio evidence.
     const step=words[0]?.duration;
     const uniform=words.length>=3&&words.every((w,j)=>Math.abs(w.duration-step)<4&&Math.abs(w.start-words[0].start-j*step)<4);
     if(p.aligned&&!uniform){
       const whole=words.length<=4;
       let run=[];
       for(const w of words){
         const at=round(p.start+w.start/1000),end=round(at+w.duration/1000);
         if(w.duration>890||units(w.text)>4){
           if(!whole)scan(run,p.start,at,'onsets');
           run=[];if(whole)break;
           continue
         }
         const hit=onset(at);
         if(whole||w.duration>=75&&hit>=.4)run.push({at,end,hit,text:norm(w.text)})
       }
       if(!whole||run.length===words.length)scan(run,p.start,p.end,'onsets',whole);
       continue
     }
     // Do not reinterpret invalid word data, isolated notes or instrumental
     // filler as rhythmic lyrics. Never divide line text into equal syllables.
     if(count<4||duration<.95||speeds[i]<1.55||sustain[i]>.57)continue;
     const points=[],stop=Math.min(p.end,p.start+Math.min(6,count*.53));
     for(let j=Math.max(2,Math.ceil(p.start*hz));j<Math.min(rise.length-1,(stop-.13)*hz);j++){
       const at=round(j/hz),hit=limit(rise[j]/scale);
       if(hit<.58||rise[j]<rise[j-1]||rise[j]<=rise[j+1]||fit(at-zero)<.24)continue;
       points.push({at,hit,end:Math.min(stop,at+Math.min(beat,.56))})
     }
     scan(points,p.start,stop,'beats')
   }
   flush();
   // Competing pairs inside a longer run describe the same musical idea.
   const chosen=[];
   for(const item of out.sort((a,b)=>b.score-a.score||b.times.length-a.times.length)){
     if(!chosen.some(c=>c.end>item.times[0]&&item.end>c.times[0]))chosen.push(item)
   }
   return chosen.sort((a,b)=>a.times[0]-b.times[0])
 }
 const speeds=phrases.map(p=>units(p.text)/Math.max(.4,p.end-p.start));
 const medSpeed=speeds.slice().sort((a,b)=>a-b)[Math.floor(speeds.length/2)]||3;
 const sustain=phrases.map((p,i)=>{
   const dur=p.end-p.start;
   return speeds[i]&&dur>=2.2&&speeds[i]<medSpeed*.82?limit((dur-1.8)/3.2):0;
 });
 const peakScores=phrases.map((p,i)=>round(limit(
   .42*force[i]+.20*lift[i]+.15*attack[i]+.13*sustain[i]+.10*Math.max(titleHit[i],recur[i])
 )));
 phrases.forEach((p,i)=>{p.peakScore=peakScores[i]});

 // Register musical peaks on their own clock, including instrumental builds
 // and non-repeating verses. No section or lyric timestamp is changed here.
 const cutAccents=findAccents();
 const musicPeaks=delivery();
 function delivery(){
   const step=limit(beat/4,.08,.18),count=Math.ceil(D/step);
   const bins=new Float32Array(count+1),voice=new Float32Array(count+1);
   const held=new Float32Array(count),repeat=new Float32Array(count);
   const sample=t=>limit(Math.round(t/step),0,count);
   for(const [i,p] of phrases.entries()){
     if(!tokens[i])continue; // The music-only schedule is made of punctuation.
     const a=sample(p.start),b=sample(p.end);
     repeat.fill(recur[i],a,b);
     for(const w of p.words){
       const n=units(w.text);
       if(!n)continue;
       const from=limit(sample(p.start+w.start/1000),a,b);
       const to=limit(sample(p.start+(w.start+w.duration)/1000),from,b);
       const seconds=(to-from)*step;
       // Only a timed word supports a strong sustained-note estimate.
       const hold=p.aligned?limit((seconds/n-.45)/.85):sustain[i]*.6;
       for(let j=from;j<Math.max(from+1,to)&&j<b;j++){
         bins[j+1]+=n/Math.max(1,to-from);voice[j+1]=1;held[j]=hold
       }
     }
   }
   for(let i=1;i<=count;i++){bins[i]+=bins[i-1];voice[i]+=voice[i-1]}
   const windowed=(arr,i,left,right)=>{
     const a=Math.max(0,i-left),b=Math.min(count,i+right);
     return (arr[b]-arr[a])/Math.max(1,b-a)
   };
   const short=Math.ceil(.9/step),long=Math.ceil(limit(beat*5,2,3.5)/step);
   const floor=quant(.12),range=Math.max(20,quant(.94)-floor),vocal=tokens.some(Boolean);
   const hitSpan=limit(beat*2,.75,1.35),hits=new Float32Array(count);
   // Count a percussion attack once, even when it spans several RMS samples.
   const strikes=new Uint32Array(count+1);
   let last=-Infinity;
   for(let j=2;j<energy.length-1;j++){
     if(j-last<hz*.12)continue;
     const rise=(energy[j]+energy[j+1]-energy[j-1]-energy[j-2])*.5;
     if(rise>=30){strikes[Math.min(count,sample(j/hz)+1)]++;last=j}
   }
   for(let i=1;i<=count;i++)strikes[i]+=strikes[i-1];
   for(let j=0;j<count;j++){
     const t=j*step;
     if(t<hitSpan||D-t<hitSpan)continue;
     const before=rms(t-hitSpan*.5,hitSpan),after=rms(t+hitSpan*.5,hitSpan);
     const rise=(after-before)/Math.max(50,range,after*.5);
     hits[j]=limit((rise-.32)*1.6)*limit((after-floor)/range)*limit(1-(before-floor)/range)
   }
   const cues=[],musicPeaks=[];
   let run;
   for(let i=0;i<count;i++){
     const t=i*step,energy=power(t),attack=limit(windowed(strikes,i,short,short)/step/6.5);
     const lift=limit((energy-power(t-3))*1.7);
     const contrast=limit((energy-(power(t-7)+power(t+7))*.5)*2.1);
     const peak=limit((energy-.69)/.29)*(.38+.32*contrast+.18*lift+.12*attack);
     if(peak>=.5){
       if(!run||t-run.end>beat*3){
         run={start:round(t),end:0,score:0};musicPeaks.push(run)
       }
       run.end=round(Math.min(D,t+step));run.score=Math.max(run.score,round(peak))
     }
     let returnHit=0;
     for(let j=Math.max(0,i-4);j<=Math.min(count-1,i+1);j++)returnHit=Math.max(returnHit,hits[j]);
     const prev=windowed(bins,i,long,0)/step,next=windowed(bins,i,0,long)/step;
     const busy=windowed(voice,i,long,long),local=windowed(voice,i,4,4);
     const density=limit((windowed(bins,i,short,short)/step-1)/5.5);
     const rap=limit(((prev+next)*.5-3.45)/2.65)*limit((busy-.35)/.5)*(1-.65*held[i]);
     const change=limit((Math.abs(next-prev)-.85)/3.5);
     const level=rms(t,hitSpan);
     const pause=Math.max(vocal?(1-local)*(1-.55*energy):0,limit((floor-level)/range),limit(1-level/20));
     cues.push({density,rap,change,pause,returnHit,sustain:held[i],repeat:repeat[i],peak,energy,attack,lift})
   }
   deliveryByPhrases.set(phrases,{step,cues});
   return musicPeaks.filter(p=>p.end-p.start>=beat)
 }

 // A hot stretch alone is not a refrain. Require a returning title,
 // multiple matching lines or a clear repeated line inside a short hook.
 const firstTitle=titleHit.indexOf(1),lastTitle=titleHit.lastIndexOf(1);
 const motifTitle=titleHit.map((hit,i)=>hit&&Math.max(phrases[i].start-phrases[firstTitle].start,
   phrases[lastTitle].start-phrases[i].start)>=16);
 function hasMotif(a,b){
   let hits=0;
   for(let i=a;i<=b;i++){
     if(motifTitle[i]||recur[i]>.9&&b-a<=3)return true;
     if(recur[i]&&++hits>=2)return true
   }
   return false
 }
 const density=phrases.map((l,i)=>avg(recur.slice(Math.max(0,i-1),i+2)));
 const impact=phrases.map((l,i)=>.38*density[i]+.11*recur[i]+.39*force[i]+.07*lift[i]+.05*Math.max(attack[i],titleHit[i]));
 const hot=impact.map((s,i)=>s>.61&&force[i]>.28||force[i]>.90&&s>.44||force[i]>.76&&titleHit[i]>0);
 for(let i=1;i<hot.length;i++)if(hot[i-1]&&force[i]>=.74&&phrases[i].start-phrases[i-1].end<5)hot[i]=true;
 for(let i=1;i<hot.length-1;i++)if(hot[i-1]&&hot[i+1]&&force[i]>.34)hot[i]=true;
 for(let i=0;i<hot.length;i++){
   if(!hot[i])continue;
   let j=i;
   while(hot[j+1]&&phrases[j+1].start-phrases[j].end<5)j++;
   let head=i,tail=j;
   // Repeated verses and pre-choruses often share words with the hook.
   // Keep the strongest run inside a long repeated passage.
   if(phrases[j].end-phrases[i].start>30){
     let best=-Infinity;
     for(let k=i;k<=j;k++){
       const t=phrases[k].start;
       if(phrases[j].end-t<13)continue;
       // A loud tail must not advance the start past the returning motif.
       let last=k;while(last<j&&phrases[last+1].start-t<=32)last++;
       if(!hasMotif(k,last))continue;
       const e=avg([2,5,8,12].map(d=>power(t+d)));
       const jump=e-avg([2,5].map(d=>power(t-d)));
       const quality=e+.45*jump+.15*recur[k]+.12*titleHit[k];
       if(quality>best){best=quality;head=k}
     }
     while(tail>head&&phrases[tail].start-phrases[head].start>32)tail--;
   }
   if(tail>head&&phrases[tail].end-phrases[head].start>=5&&hasMotif(head,tail))blocks.push([head,tail]);i=j;
 }
 // Quieter refrains need not be the loudest passage in a song. Recover
 // returns made of substantial lines, allowing one intervening variation.
 if(!blocks.length){
   const echo=i=>recur[i]>=.7&&tokens[i].length>=5&&force[i]>=.4;
   for(let i=0;i<phrases.length;i++){
     if(!echo(i))continue;
     let j=i;
     while(j+1<phrases.length){
       const k=echo(j+1)?j+1:j+2;
       if(!echo(k)||phrases[k].end-phrases[i].start>34||
         phrases[j+1].start-phrases[j].end>6.2||phrases[k].start-phrases[k-1].end>6.2)break;
       j=k
     }
     if(j>i&&phrases[j].end-phrases[i].start>=5)blocks.push([i,j]);
     i=j
   }
 }
 // Catch modulated / varied-lyric final chorus in the last 35% of the song when literal lyrics change.
 const lateStart=D*.65;
 const hasLateChorus=blocks.some(([l,r])=>phrases[r].end>lateStart+8);
 if(blocks.length&&!hasLateChorus&&phrases.length>=6){
   let runHead=-1,bestRun=null,bestRunScore=0;
   for(let i=0;i<phrases.length;i++){
     const high=phrases[i].start>=lateStart-6&&(force[i]>=.72||(force[i]>=.62&&(attack[i]>=.45||titleHit[i]>0)));
     if(high){if(runHead<0)runHead=i}
     else if(runHead>=0){
       const dur=phrases[i-1].end-phrases[runHead].start;
       if(i-1>runHead&&dur>=6&&dur<=34){
         const sc=avg(force.slice(runHead,i))+.2*avg(attack.slice(runHead,i));
         if(sc>bestRunScore){bestRunScore=sc;bestRun=[runHead,i-1]}
       }
       runHead=-1;
     }
   }
   if(runHead>=0){
     const dur=phrases.at(-1).end-phrases[runHead].start;
     if(phrases.length-1>runHead&&dur>=6&&dur<=34){
       const sc=avg(force.slice(runHead))+.2*avg(attack.slice(runHead));
       if(sc>bestRunScore)bestRun=[runHead,phrases.length-1];
     }
   }
   // A completely reworded final return still needs a comparable earlier
   // refrain. Otherwise the ending may just be a loud, unrelated coda.
   const length=([l,r])=>phrases[r].end-phrases[l].start;
   if(bestRun&&!blocks.some(([l,r])=>bestRun[0]<=r&&bestRun[1]>=l)&&
      (hasMotif(...bestRun)||blocks.some(block=>{
        const ratio=length(bestRun)/length(block);
        return ratio>.68&&ratio<1.46&&phrases[bestRun[0]].start-phrases[block[1]].end>=8
      }))){
     inferred=!hasMotif(...bestRun);
     blocks.push(bestRun);
     blocks.sort((a,b)=>a[0]-b[0]);
   }
 }
 // BPM-aware pre-chorus lead-in aligned to phrase gaps or rising energy instead of a fixed 10s window.
 const preLeadSpan=limit(beat*24,8.5,16.5);
 const preStartByChorus=new Map();
 for(const [k] of blocks){
   const chorusStart=phrases[k].start;
   const minT=Math.max(0,chorusStart-preLeadSpan),maxT=chorusStart-2.5;
   let bestIdx=-1,bestScore=-Infinity;
   for(let i=k-1;i>=0;i--){
     const p=phrases[i];
     if(p.start<minT-.1)break;
     if(p.start>maxT)continue;
     if(blocks.some(([l,r])=>i>=l&&i<=r))break;
     const gap=i?p.start-phrases[i-1].end:0;
     const rise=avg(force.slice(i,k))-power(Math.max(0,p.start-4));
     const ideal=Math.abs((chorusStart-p.start)-preLeadSpan*.65)/preLeadSpan;
     const sc=(gap>=1.0?.7:0)+limit(rise*1.4,-.4,.9)-ideal*.55;
     if(sc>bestScore){bestScore=sc;bestIdx=i}
   }
   if(bestIdx>=0)preStartByChorus.set(k,phrases[bestIdx].start);
 }
 const mark=(start,label)=>{
   if(sections.at(-1)?.label===label)return;
   if(sections.length&&start-sections.at(-1).start<.15)sections.pop();
   sections.push({start:round(start),label});
 };
 const isHook=i=>blocks.findIndex(([l,r])=>i>=l&&i<=r);
 if(phrases[0].start>1.75)mark(0,'intro');
 phrases.forEach((p,i)=>{
   if(i&&p.start-phrases[i-1].end>6.2)mark(phrases[i-1].end+.45,'interlude');
   let near=false;
   for(const [k] of blocks){
     const ps=preStartByChorus.get(k);
     if(ps!=null&&i<k&&p.start>=ps-.05){near=true;break}
   }
   mark(!i&&!sections.length?0:p.start,isHook(i)>=0?'chorus':near?'pre_chorus':'verse');
 });
 if(D-phrases.at(-1).end>3.7)mark(phrases.at(-1).end+.36,'outro');
 sections.forEach((s,i)=>s.end=sections[i+1]?.start??D);
 // Identify the golden climax phrase inside each chorus.
 const climaxes=[];
 const chorusSections=sections.filter(s=>s.label==='chorus');
 chorusSections.forEach((s,ci)=>{
   let best=null;
   for(const p of phrases){
     const mid=(p.start+p.end)*.5;
     if(mid<s.start-.1||mid>s.end+.1)continue;
     if(!best||p.peakScore>best.peakScore)best=p;
   }
   if(best&&best.peakScore>=.45){
     const climax={start:round(best.start),end:round(best.end),score:best.peakScore,isFinal:ci===chorusSections.length-1};
     s.climax=climax;
     climaxes.push(climax);
   }
 });
 const hook=i=>blocks.findIndex(([l,r])=>i>=l&&i<=r);
 // Rank short pieces of the actual line: motifs, noun-like words, repeated phrases.
 const freq=new Map();
 for(const g of grams)for(let w of g)freq.set(w,1+(freq.get(w)||0));
 const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(/[ぁ-ヿ]/.test(all)?'ja':'zh-TW',{granularity:'word'}):null;
 let focusGraphemes;
 function displayPrefix(text){
   const prefix=[...norm(text)].slice(0,2).join('');
   // Keep the legacy fallback when Intl cannot establish glyph boundaries.
   if(!prefix||!segmenter||/^[\x00-\x7f]*$/.test(text))return prefix;
   // Keep the existing two-letter fallback selection, extending only to the
   // end of its glyph clusters. Analysis tokens and ranked words stay intact.
   focusGraphemes??=new Intl.Segmenter(undefined,{granularity:'grapheme'});
   let result='',count=0;
   for(const {segment} of focusGraphemes.segment(text.toLowerCase())){
     const letters=norm(segment);
     if(!letters)continue;
     result+=segment.replace(/[^\p{L}\p{N}\p{M}\p{Grapheme_Extend}\u200c\u200d]/gu,'');
     count+=[...letters].length;
     if(count>=2)break
   }
   return result||prefix
 }
 function headline(text,last){
   const terms=inspect(text).flat(),opts=[];
   const add=(s,v)=>{if(!s||s===last||!norm(s))return;
    if(s.length>4&&!/^[a-z\d]+$/i.test(s))return;
    if(s.length<=7)opts.push([s,v+Math.min(2,(freq.get(s)||0)*.32)])
   };
   for(let w of terms)add(w,4+w.length*.12);
   if(segmenter)for(let {segment:s,isWordLike} of segmenter.segment(text)){
     if(!isWordLike||/^(?:我們|你們|他們|沒有|可以|自己|一直|已經|什麼|如果|這樣|那個|還是|只是|不是|不會|我會|根本|你會|幾句|確定|只有|それ|ここ|いる|これ|から|して|ない|the|and|for|with|you|your|just|that|know|have|this)$/i.test(s))continue;
     if(/^[a-z]{3,7}$/i.test(s))add(s.toUpperCase(),1+s.length*.16);
     else if(/^[\p{Script=Han}一-龥가-힣]{2,4}$/u.test(s))add(s,2.35);
     else if(/^\p{Script=Han}$/u.test(s)&&!/[一二三上下的你我是有了會能把說他它個就她那些來也不想要在過去無嗎又再和還都很這被讓]/.test(s))add(s,1.38);
     else if(s.length>=2&&!/^[a-z]+$/i.test(s)&&!/^\p{Script=Hiragana}+$/u.test(s))add(s,1)
   }
   if(opts.length)return opts.sort((a,b)=>b[1]-a[1])[0][0];
   const kanji=text.match(/\p{Script=Han}{1,3}/u);
   if(kanji)return kanji[0];
   return displayPrefix(text)||displayPrefix(title)||'光'
 }
 const anchors=[];
 const pace=beat;
 function snap(t){
   const u=t-.13,b=pulse(u);
   if(Math.abs(b-u)<.16)return b;
   let mx=0,when=u;for(let k=-6;k<=5;k++){let q=u+k/hz,g=rms(q+.055,.11)-rms(q-.08,.14)-Math.abs(k)*2;
     if(g>mx){mx=g;when=q}}
   return mx>24?when:u
 }
 for(let s of sections){
   const a=Math.max(0,s.start>0?snap(s.start):0),b=s.end===D?D:snap(s.end);
   let t=a,seq=0;
   const rows=phrases.map((p,i)=>[p,i]).filter(([p])=>p.start>=s.start-.03&&p.start<s.end-.03);
   while(t<b-.1&&t<D){
     const pow=power(t+1.6),high=s.label==='chorus';
     const target=limit(pace*(high?7:10)*(.99-.235*pow),high?2.22:3.1,high?4.55:6.4);
     const row=rows.find(([p])=>p.end>t+.38)??rows.at(-1);
     if(!anchors.length||t-anchors.at(-1).t>=1.9||seq===0&&t-anchors.at(-1).t>=1.45)
      anchors.push({t:round(t),label:s.label,j:row?.[1]??-1,pow,seq:seq++});
     if(b-t<target+1.66)break;
     let choices=rows.map(([p])=>snap(p.start)).filter(x=>x>=t+target*.58&&x<=Math.min(b-1.95,t+target*1.51));
     let merit=x=>Math.abs(x-t-target)-.65*Math.max(0,power(x+.84)-power(x-.84))-.2*rms(x+.04,.15)/255;
     const next=choices.sort((x,y)=>merit(x)-merit(y))[0]??pulse(t+target);
     // On sparse grids, snapping can pick the current beat again.
     t=Number.isFinite(next)&&next>t?next:t+target;
     if(b-t<1.85)break;
   }
 }
 if(anchors.length>1&&D-anchors.at(-1).t<1.5)anchors.pop();

 // Lower cut rates retain section edges where possible. Higher rates add cuts
 // on the nearest beat or line start without changing the lyrics.
 const rate=options.rate;
 if(rate<1){
   let last=anchors[0],out=[last];
   for(let i=1;i<anchors.length;i++){
     const a=anchors[i],boundary=a.label!==last.label;
     const target=(a.label==='chorus'?2.85:4.07)/rate;
     if(a.t-last.t>=target*(boundary?.62:.93)&&D-a.t>2.65){out.push(a);last=a}
   }
   anchors.splice(0,anchors.length,...out)
 }else if(rate>1){
   const out=[];
   for(let k=0;k<anchors.length;k++){
     let a=anchors[k],b=anchors[k+1]?.t??D,span=b-a.t;
     out.push(a);
     let count=Math.min(Math.floor(span/1.32),Math.max(1,Math.round(span*rate/(a.label==='chorus'?3.03:4.13))));
     if(rate===2&&span>=2.95)count=Math.max(2,count);
     for(let j=1;j<count;j++){
       let target=a.t+span*j/count;
       const l=phrases.find(l=>Math.abs(l.start-.13-target)<.21);
       let t=round(l?l.start-.13:pulse(target));
       if(t-out.at(-1).t<1.22||b-t<1.22)t=round(target);
       if(t-out.at(-1).t<1.15||b-t<1.15)continue;
       const row=phrases.findLastIndex(p=>p.start<=t+.26);
       out.push({...a,t,pow:power(t+.76),j:a.j===-1?-1:Math.max(0,row),seq:a.seq+j/count})
     }
   }
   anchors.splice(0,anchors.length,...out)
 }
 const words=[]; for(const {t,j,seq,label} of anchors){const p=phrases[j],text=(p&&(p.end-p.start>7?lines.filter(l=>l.src===j&&l.time/1000<t+1).at(-1)?.text:null))||p?.text||(!seq?title:phrases[Math.max(0,Math.floor(seq)-1)%phrases.length].text);let word=(!seq&&label==='intro'&&norm(title).length<=4)?norm(title):headline(text,words.at(-1));words.push(/^[a-z]+$/i.test(word)?word.toUpperCase():word||'光')}
 const hooks=sections.filter(s=>s.label==='chorus');
 const layouts=lines.map(({text,duration,src})=>{
   let short=text.length<10,wide=/[a-z]{2,}/i.test(text),r=sig(text)%4;
   if(duration<1350||wide||text.length>16)return 'center';
   if(text.length>=9&&hook(src)>=0)return ['mixed','tyLineFocus','center','tyBaseline'][r];
   if(hook(src)>=0)return (short?['center','mixed','dropCap','xaSplitBaseline']:['mixed','tyLineFocus','xaSplitBaseline','tyBaseline'])[r];
   return (short?['center','vcols','tyLineFocus','columnsBig']:['tyLineFocus','mixed','xaSplitBaseline','tyBaseline'])[r];
 });
 const focal=lines.map(l=>headline(l.text,''));
 return {zero,beat,lines,phrases,anchors,words,layouts,focal,drive,hooks,inferred,cutAccents,flowAt:phraseFlowAt,
   meta:{...meta,sections,climaxes,musicPeaks,jizuraSalt:h%9999},audio}
}
