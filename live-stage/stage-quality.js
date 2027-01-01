'use strict';
// Picture quality and frame rate of the show. Both belong to the computer, not to
// the show: they are never written to a saved style or cue.
globalThis.StageQuality=(()=>{
 // Venues in `heavy` carry extra layers of their own that can be switched off.
 const key='livepv.stage.quality.1',heavy=new Set(['celestia']);
 const demo=typeof params!=='undefined'&&params.has('demo');
 // Nothing here changes by itself unless `adapt` was ticked. A choice saved by 1.4.0 was
 // offered for the heavy venues only, so it stays there until a mode is picked again.
 let chosen='full',everywhere=true;
 const scene=()=>typeof track!=='undefined'?track?.world?.scene:null;
 const state={get mode(){return everywhere||heavy.has(scene())?chosen:'full'},fps:60,mirror:true,crystals:true,adapt:false,seen:false};
 // With `adapt`, an even smaller and visibly softer raster is the last resort.
 // The desk reloads for every song, so it is remembered until the desk closes.
 const leanKey='livepv.stage.quality.lean';
 let lean=false;
 try{lean=!demo&&sessionStorage.getItem(leanKey)==='1'}catch{}
 function setLean(on){lean=on;if(!demo)try{sessionStorage.setItem(leanKey,on?'1':'0')}catch{}}
 const clean=data=>{
   if(!data||typeof data!=='object')return;
   if(['full','performance'].includes(data.mode))chosen=data.mode;
   if([30,60].includes(data.fps))state.fps=data.fps;
   for(const id of ['mirror','crystals','adapt','seen'])if(typeof data[id]==='boolean')state[id]=data[id]
 };
 if(!demo)try{const saved=JSON.parse(localStorage.getItem(key));clean(saved);if(saved)everywhere=saved.everywhere===true}catch{}
 if(!state.adapt)lean=false;
 // Immutable per change. The scenery reads it on every rendered camera.
 let samples;
 const settle=()=>{samples={
   full:Object.freeze({full:true,scale:1,mirror:state.mirror,crystals:state.crystals}),
   performance:Object.freeze({full:false,scale:lean?1/2:2/3,mirror:false,crystals:false})}};
 settle();
 const listeners=new Set();
 function set(change){
   if(change.mode)everywhere=true;
   if(change.mode||change.adapt===false)setLean(false);
   clean({...change});settle();
   if(!demo)try{localStorage.setItem(key,JSON.stringify({...state,mode:chosen,everywhere}))}catch{}
   for(const fn of listeners)fn(state)
 }
 // What is left to give up when the picture cannot keep up.
 const relief=()=>state.mode==='full'?'performance':state.fps===60?'rate':state.adapt&&!lean?'lean':null;
 const save=()=>{setLean(true);settle()};
 // Judge delivered frames, since a busy GPU never shows up in script time.
 // Two readings a second, and nothing is judged right after a change or a stall.
 const watch={from:0,frames:0,slow:0,rest:0,rate:0,on:null};
 function frame(now,playing,target){
   const on=playing&&scene()&&relief()?[scene(),state.mode,lean,target].join():null;
   if(!on){watch.from=0;watch.slow=0;watch.on=null;return null}
   if(watch.on!==on){watch.on=on;watch.rest=now+3;watch.from=0;watch.slow=0}
   if(now<watch.rest)return null;
   // A hidden or held picture may deliver no samples for a while. Do not
   // carry pre-gap slow readings into a new continuous measurement.
   if(!watch.from||now-watch.last>1){watch.from=watch.last=now;watch.frames=watch.slow=0;return null}
   watch.last=now;watch.frames++;
   const span=now-watch.from;
   if(span<.5)return null;
   watch.rate=watch.frames/span;watch.from=now;watch.frames=0;
   watch.slow=watch.rate<target*.75?watch.slow+1:Math.max(0,watch.slow-1);
   if(watch.slow<6)return null;
   watch.slow=0;watch.rest=now+45;
   return Math.round(watch.rate)
 }
 // A saturated graphics card keeps accepting pictures and shows them later and
 // later behind the music. Hold back while two are unfinished: the next one is then
 // drawn for the song position of that moment, so the delay cannot build up. One
 // would leave the card idle between pictures; three arrive in uneven bursts.
 const flight={gl:null,list:[]};
 // While the programme holds the last picture, busy() may never observe
 // the loss. The same WebGL object can return with all its old syncs invalid.
 function forgetFlight(){flight.list.length=0}
 function drop(gl){for(const {sync} of flight.list)gl.deleteSync(sync);flight.list.length=0}
 function busy(gl,now){
   if(flight.gl!==gl){
     flight.gl?.canvas?.removeEventListener?.('webglcontextlost',forgetFlight);
     flight.gl=gl;forgetFlight();
     gl.canvas?.addEventListener?.('webglcontextlost',forgetFlight)
   }
   if(!flight.list.length)return false;
   if(gl.isContextLost()){forgetFlight();return false}
   while(flight.list.length&&gl.getSyncParameter(flight.list[0].sync,gl.SYNC_STATUS)===gl.SIGNALED)gl.deleteSync(flight.list.shift().sync);
   // Never wait for a driver that stopped answering.
   if(flight.list.length&&now-flight.list[0].at>1)drop(gl);
   return flight.list.length>=2
 }
 function sent(gl,now){
   if(flight.gl!==gl||gl.isContextLost())return;
   const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
   if(sync){flight.list.push({sync,at:now});gl.flush()}
 }
 return {heavy,state,set,frame,relief,save,busy,sent,sample:()=>samples[state.mode],isHeavy:()=>heavy.has(scene()),
   watch(fn){listeners.add(fn);return()=>listeners.delete(fn)}}
})();
if(typeof module!=='undefined')module.exports=globalThis.StageQuality;
