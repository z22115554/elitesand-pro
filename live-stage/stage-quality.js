'use strict';
// Picture quality for venues that cost far more than the rest. This belongs to
// the computer, not to the show: it is never written to a saved style or cue.
globalThis.StageQuality=(()=>{
 const key='livepv.stage.quality.1',heavy=new Set(['celestia']);
 const demo=typeof params!=='undefined'&&params.has('demo');
 const state={mode:'full',mirror:true,crystals:true,auto:false,seen:false};
 const clean=data=>{
   if(!data||typeof data!=='object')return;
   if(['full','performance'].includes(data.mode))state.mode=data.mode;
   for(const id of ['mirror','crystals','auto','seen'])if(typeof data[id]==='boolean')state[id]=data[id]
 };
 if(!demo)try{clean(JSON.parse(localStorage.getItem(key)))}catch{}
 // Immutable per change. The scenery reads it on every rendered camera.
 let sample;
 const settle=()=>{const full=state.mode==='full';sample=Object.freeze({full,mirror:full&&state.mirror,crystals:full&&state.crystals})};
 settle();
 const listeners=new Set();
 function set(change){
   clean({...change});settle();
   if(!demo)try{localStorage.setItem(key,JSON.stringify(state))}catch{}
   for(const fn of listeners)fn(state)
 }
 const scene=()=>typeof track!=='undefined'?track?.world?.scene:null;
 // Judge delivered frames, since a busy GPU never shows up in script time.
 // Two readings a second, and nothing is judged right after a change or a stall.
 const watch={from:0,frames:0,slow:0,rest:0,rate:0,scene:null};
 function frame(now,playing,target){
   const venue=scene();
   if(!playing||!heavy.has(venue)||state.mode!=='full'){watch.from=0;watch.slow=0;watch.scene=null;return null}
   if(watch.scene!==venue){watch.scene=venue;watch.rest=now+3;watch.from=0;watch.slow=0}
   if(now<watch.rest)return null;
   if(!watch.from||now-watch.last>1){watch.from=watch.last=now;watch.frames=0;return null}
   watch.last=now;watch.frames++;
   const span=now-watch.from;
   if(span<.5)return null;
   watch.rate=watch.frames/span;watch.from=now;watch.frames=0;
   watch.slow=watch.rate<target*.75?watch.slow+1:Math.max(0,watch.slow-1);
   if(watch.slow<6)return null;
   watch.slow=0;watch.rest=now+45;
   return Math.round(watch.rate)
 }
 return {heavy,state,set,frame,sample:()=>sample,isHeavy:()=>heavy.has(scene()),
   watch(fn){listeners.add(fn);return()=>listeners.delete(fn)}}
})();
if(typeof module!=='undefined')module.exports=globalThis.StageQuality;
