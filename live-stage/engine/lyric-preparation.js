'use strict';
// Native desk only. Never advance the song clock or draw into the on-air canvas.
// The worker receives the exact pixels shaped by the document, including local
// fonts and fallback glyphs. Only connected-component labelling runs off thread.
function prepareLiveType(){
 if(typeof Worker!=='function'||typeof OffscreenCanvas!=='function'||!J.glyphs?.buildMasks)return;
 const glyphs=J.glyphs;
 function run(buildMasks){
   self.onmessage=({data})=>{
     if(data.fonts){
       const c=new OffscreenCanvas(128,96).getContext('2d',{willReadFrequently:true});
       for(const [font,text] of data.fonts){
         c.font=font;c.measureText(text);c.fillText(text,0,72)
       }
       return
     }
     const {id,image,res}=data;
     const parts=buildMasks(image,res);
     self.postMessage({id,parts},parts.map(p=>p.cv.data.buffer))
   }
 }
 let worker,idle,timer,disabled=false,cut,revision,area=0,serial=0;
 let score,nextCut,lookedAhead=false;
 const following=new WeakMap();
 const jobs=new Map();
 function clear(){
   jobs.clear();area=0;
   if(idle!=null)cancelIdleCallback(idle);
   idle=null
 }
 function retire(){
   clearTimeout(timer);worker?.terminate();worker=null
 }
 function stop(){
   disabled=true;clear();retire()
 }
 function accept({data:{id,parts}}){
   const job=jobs.get(id);
   if(!job)return;
   try{
     for(const p of parts){
       const c=document.createElement('canvas');
       c.width=p.cv.width;c.height=p.cv.height;
       c.getContext('2d').putImageData(p.cv,0,0);p.cv=c
     }
     job.parts=parts
   }catch{stop()}
 }
 function send(data,transfers=[]){
   if(!worker){
     const url=URL.createObjectURL(new Blob(['(',run.toString(),')(',glyphs.buildMasks.toString(),')'],{type:'text/javascript'}));
     try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
     worker.onmessage=accept;worker.onerror=e=>{e.preventDefault();stop()};
     worker.onmessageerror=stop
   }
   worker.postMessage(data,transfers);
   clearTimeout(timer);timer=setTimeout(retire,3000)
 }
 // A busy GPU can starve idle work for seconds. Give at most one raster
 // per slice a deadline. A miss always draws normally, without waiting.
 function schedule(){
   if(idle==null)idle=requestIdleCallback(pump,{timeout:50})
 }
 function pump(){
   idle=null;
   for(const [id,job] of jobs){
     if(job.sent)continue;
     try{
       job.sent=true;
       const image=glyphs.raster(job.font,job.ch,job.res);
       send({id,image,res:job.res},[image.data.buffer]);
       schedule()
     }catch{stop()}
     break
   }
 }
 function queue(target,font,text,res){
   for(const ch of text){
     if(jobs.size>=16||area+res*res>12*256*256)break;
     const key=font+'|'+ch+'|'+res;
     if(/\s/.test(ch)||glyphs.map.has(key))continue;
     let known=false;
     for(const job of jobs.values())if(job.key===key){known=true;break}
     if(known)continue;
     jobs.set(++serial,{target,key,ch,font,res,css:J.fontCSS(font,res)});
     area+=res*res;
     schedule()
   }
 }
 function prepare(env,item){
   if(cut!==env.cut||revision!==LiveLyrics.revision||score!==authored){
     // Carry only finished masks for this exact next cue. A seek or a
     // changed score drops the speculative batch, including late replies.
     const ready=env.cut===nextCut&&score===authored&&revision===LiveLyrics.revision?
       [...jobs].filter(([,job])=>job.target===env.cut&&job.parts):[];
     clear();cut=env.cut;revision=LiveLyrics.revision;
     for(const [id,job] of ready){jobs.set(id,job);area+=job.res*job.res}
     if(score!==authored){
       score=authored;
       for(let i=0;i<score.length;i++)following.set(score[i].cut,score[i+1]?.cut)
     }
     nextCut=following.get(cut);lookedAhead=false
   }
   // Karaoke starts with an outline and adds the filled copy word by word.
   // Its first pass already has the exact font, text and size for the exit.
   if(J.EXIT[item.exit||cut.exit]?.pieces){
     if(env.lt+.24>=cut.dur-cut.outDur||!item.text||item.pieceFn||
        (item.fill===false&&cut.layout!=='xdKaraoke'))return;
     const res=glyphs.bucket(item.size*Math.max(item.sx||1,item.sy||1)*(env.scale||1));
     if(res>=128)queue(cut,item.font,item.text,res);
   }else if(!lookedAhead&&nextCut&&env.lt>=cut.dur-1&&env.lt<cut.dur-.24){
     lookedAhead=true;
     const font=nextCut.params?.font;
     if(!font||!nextCut.text||!J.ENTER[nextCut.enter]?.pieces)return;
     // Entrance effects need the masks on frame one. Only prepare the two
     // common sizes within the same quota. The renderer chooses the actual
     // size as usual and ignores a prediction that did not match.
     for(const ch of nextCut.text){
       if(jobs.size>=16)break;
       queue(nextCut,font,ch,256);queue(nextCut,font,ch,128)
     }
   }
 }
 try{
   // Let the system resolve the subtitle, title and artwork faces alongside
   // the venue. Only a ring uses the extra fallback star.
   const sample=Array.from(track.lines.find(l=>l.text?.trim())?.text||'歌')[0];
   const fonts=new Map([750,800,650,600,550].map(weight=>[LiveLyrics.font(weight,47),sample]));
   fonts.set(J.fontCSS('gothic_bold',100),sample);
   for(const {cut} of authored)if(cut.layout==='circleWords'&&cut.params.fr)
     fonts.set(J.fontCSS(cut.params.fr,100),sample+'✦');
   send({fonts:[...fonts]});
   window.addEventListener('pagehide',stop,{once:true});
   document.fonts?.addEventListener?.('loadingdone',clear);
 }catch{stop();return}
 if(typeof requestIdleCallback!=='function')return;
 const draw=J.drawFx;
 J.drawFx=function(env,item){
   if(!disabled&&env.pass==='main'&&env.cut){
     try{prepare(env,item)}catch{stop()}
   }
   return draw(env,item)
 };
 glyphs.takeMasks=(font,ch,res)=>{
   if(disabled||revision!==LiveLyrics.revision)return;
   for(const [id,job] of jobs){
     if(job.target!==cut||job.font!==font||job.ch!==ch||job.res!==res)continue;
     jobs.delete(id);
     if(job.css===J.fontCSS(font,res))return job.parts;
     break
   }
 }
}
