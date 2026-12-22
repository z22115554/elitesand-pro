'use strict';
function timing({meta,lyrics,audio,sections:externalSections,options}){
 const {bpm,energy,energyRate:hz,beats,duration:D}=audio;
 const limit=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v)),round=x=>Math.round(1000*x)/1000;
 const beat=beats.length>1?(beats.at(-1)-beats[0])/(beats.length-1):60/bpm,zero=beats[0]||0;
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
   const parts=limit(Math.ceil(len/(latin?31:13)),1,Math.max(1,Math.floor(span/1.55)));
   for(let k=1;k<parts;k++){
     let pos=Math.round(len*k/parts);
     if(latin){let sp=l.text.indexOf(' ',pos-2);if(sp>0&&sp<pos+7)pos=sp+1}
     if(wordTimes.size)pos=[...wordTimes.keys()].reduce((a,b)=>Math.abs(a-pos)<Math.abs(b-pos)?a:b);
     if(/[a-zA-Z]/.test(l.text[pos-1])&&/[a-zA-Z]/.test(l.text[pos]))continue;
     if(pos-cuts.at(-1)>=3&&len-pos>=3)cuts.push(pos)
   }
   cuts.push(len);
   const at=n=>n<=0?0:n>=len?Math.round(span*1000):wordTimes.get(n)??Math.round(span*1000*n/len);
   let tm=cuts.map(at);
   if(tm.some((x,j)=>j&&x-tm[j-1]<740)){cuts=[0,len];tm=[0,at(len)]}
   for(let j=1;j<cuts.length;j++){
     const text=l.text.slice(cuts[j-1],cuts[j]).trim(),time=Math.max(0,l.ms+tm[j-1]-75),duration=tm[j]-tm[j-1];
     if(text)lines.push({text,time,duration,words:cuts.length===2?words:[{text,start:0,duration}],src})
   }
 }
 if(!phrases.length)throw Error('找不到有效的歌詞時間');
 // Compare nonadjacent lyric n-grams. A repeated passage needs musical support.
 const tokens=phrases.map(l=>norm(l.text)),grams=tokens.map(x=>new Set([...x].slice(1).map((c,i)=>x[i]+c)));
 const recur=phrases.map((p,i)=>{
   let max=0;
   for(let j=0;j<phrases.length;j++){
     if(Math.abs(p.start-phrases[j].start)<16||!grams[j].size||tokens[i].length<3)continue;
     let n=0;for(let x of grams[i])if(grams[j].has(x))n++;
     max=Math.max(max,2*n/(grams[j].size+grams[i].size))
   }
   return max>.57?max:0
 });
 function mapSectionLabel(raw,start,end){
   const key=String(raw||'').trim().toLowerCase().replace(/[\s-]+/g,'_');
   if(key==='intro'||key==='opening')return 'intro';
   if(key==='pre_chorus'||key==='prechorus'||key==='build'||key==='buildup'||key==='build_up')return 'pre_chorus';
   if(key==='ochisabi'||key==='drop_chorus')return 'ochisabi';
   if(key==='chorus'||key==='hook'||key==='refrain'||key==='drop'||key==='post_chorus'||key==='postchorus'||key.startsWith('chorus_'))return 'chorus';
   if(key==='bridge'||key==='c_part'||key==='middle_eight')return 'bridge';
   if(key==='outro'||key==='coda'||key==='ending'||key==='end')return 'outro';
   if(key==='inst'||key==='instrumental'||key==='interlude'||key==='solo'||key==='break'||key==='breakdown'||key==='transition'||key.endsWith('_solo'))return 'interlude';
   if(key==='verse'||key.startsWith('verse_'))return 'verse';
   if(start<5)return 'intro';
   if(end>D-5)return 'outro';
   return phrases.some(p=>p.end>start+.2&&p.start<end-.2)?'verse':'interlude';
 }
 function normalizeExternalSections(rawList){
   if(!Array.isArray(rawList)||!rawList.length)return null;
   const sorted=rawList
     .map(s=>({start:limit(Number(s?.start),0,D),end:limit(Number(s?.end),0,D),raw:s?.label}))
     .filter(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.end-s.start>=.25&&s.raw)
     .sort((a,b)=>a.start-b.start);
   if(!sorted.length)return null;
   const out=[];
   let covered=0;
   for(const item of sorted){
     const prev=out.at(-1);
     const start=prev?Math.max(prev.end,item.start):item.start;
     const end=item.end;
     if(end-start<.25)continue;
     const label=mapSectionLabel(item.raw,start,end);
     covered+=end-start;
     if(prev&&prev.label===label&&start-prev.end<=1.2){
       prev.end=round(end);
     }else{
       if(prev&&start-prev.end>0&&start-prev.end<=1.5)prev.end=round(start);
       out.push({start:round(start),end:round(end),label});
     }
   }
   if(!out.length||covered<D*.5)return null;
   if(out[0].start>0&&out[0].start<=1.5)out[0].start=0;
   else if(out[0].start>1.5)out.unshift({start:0,end:out[0].start,label:'intro'});
   if(out.at(-1).end<D&&D-out.at(-1).end<=1.5)out.at(-1).end=round(D);
   else if(out.at(-1).end<D-1.5)out.push({start:out.at(-1).end,end:round(D),label:'outro'});
   for(let i=0;i<out.length-1;i++)out[i].end=out[i+1].start;
   return out;
 }

 const external=normalizeExternalSections(externalSections);
 const blocks=[];
 let inferred=false;
 let sections=[];
 let sectionsSource='heuristic';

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
 const speeds=phrases.map(p=>norm(p.text).length/Math.max(.4,p.end-p.start));
 const medSpeed=speeds.slice().sort((a,b)=>a-b)[Math.floor(speeds.length/2)]||3;
 const sustain=phrases.map((p,i)=>{
   const dur=p.end-p.start;
   return dur>=2.2&&speeds[i]<medSpeed*.82?limit((dur-1.8)/3.2):0;
 });
 const peakScores=phrases.map((p,i)=>round(limit(
   .42*force[i]+.20*lift[i]+.15*attack[i]+.13*sustain[i]+.10*Math.max(titleHit[i],recur[i])
 )));
 phrases.forEach((p,i)=>{p.peakScore=peakScores[i]});

 if(external){
   sections=external;
   sectionsSource='songformer';
   for(const s of sections){
     if(s.label!=='chorus'&&s.label!=='ochisabi')continue;
     let head=-1,tail=-1;
     for(let i=0;i<phrases.length;i++){
       const mid=(phrases[i].start+phrases[i].end)*.5;
       if(mid>=s.start-.1&&mid<=s.end+.1){if(head<0)head=i;tail=i}
     }
     if(head>=0&&tail>=head)blocks.push([head,tail]);
   }
 }else{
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
         const e=avg([2,5,8,12].map(d=>power(t+d)));
         const jump=e-avg([2,5].map(d=>power(t-d)));
         const quality=e+.45*jump+.15*recur[k]+.12*titleHit[k];
         if(quality>best){best=quality;head=k}
       }
       while(tail>head&&phrases[tail].start-phrases[head].start>32)tail--;
     }
     if(tail>head&&phrases[tail].end-phrases[head].start>=5)blocks.push([head,tail]);i=j;
   }
   // Catch modulated / varied-lyric final chorus in the last 35% of the song when literal lyrics change.
   const lateStart=D*.65;
   const hasLateChorus=blocks.some(([l,r])=>phrases[r].end>lateStart+8);
   if(!hasLateChorus&&phrases.length>=6){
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
     if(bestRun&&!blocks.some(([l,r])=>bestRun[0]<=r&&bestRun[1]>=l)){
       blocks.push(bestRun);
       blocks.sort((a,b)=>a[0]-b[0]);
     }
   }
   // No literal hook? Choose the strongest sustained musical/vocal peak, mark it as an estimate.
   if(!blocks.length&&phrases.length>=6){
     inferred=true;
     let best=-1,bestRange=null;
     const win=Math.min(6,Math.max(4,Math.floor(phrases.length*.22)));
     for(let i=0;i<=phrases.length-win;i++){
       const s=avg(force.slice(i,i+win))+.22*avg(density.slice(i,i+win))+.18*avg(attack.slice(i,i+win))+.15*avg(titleHit.slice(i,i+win));
       if(s>best){best=s;bestRange=[i,i+win-1]}
     }
     if(best>.45&&bestRange)blocks.push(bestRange);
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
 }
 // Identify the golden climax phrase inside each chorus (used by both SongFormer and pure-JS paths).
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
   return norm(text).slice(0,2)||norm(title).slice(0,2)||'光'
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
     t=choices.sort((x,y)=>merit(x)-merit(y))[0]??pulse(t+target);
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
 return {zero,beat,lines,phrases,anchors,words,layouts,focal,drive,hooks,inferred,
   meta:{...meta,sections,sectionsSource,climaxes,jizuraSalt:h%9999},audio}
}
