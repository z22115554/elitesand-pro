'use strict';
// Another camera on a 3D performer is another Spout2 sender. Each gets its own
// copy of the native receiver, so the main performer input keeps its state,
// its slots and its timing whatever happens to this one.
//
// Until the desk asks for the picture, a frame now and then keeps the texture
// current at almost no cost.
// A 60 fps source needs the next look a little before its next frame is due.
const afterFrame=9,lookEvery=3,lookFor=80,liveEvery=1000/120,idleEvery=250,probeFor=90,maxErrors=6;

module.exports=function viewCamera({view,sharedTexture,load,target,transfers,paused,report,
    clock=performance,later=setTimeout,cancel=clearTimeout}){
 let rx=null,on=false,live=false,streamId,timer=null,generation=0,pending=0,probeAt=0,errors=0;
 let matched=false,tries=0,matchAt=0,matchBy=0,sentAt=0;
 function fail(reason){
   report('receiver-error',{target:view,reason});
   // The shot falls back to the main picture. Never retry against the programme.
   if(++errors>=maxErrors)stop();
 }
 function stop(){
   on=live=false;generation++;pending=0;
   if(timer!==null){cancel(timer);timer=null}
   // Borrowed textures stay valid until Electron returns them.
   try{rx?.resetInput?.(true)}catch{}
 }
 function start(id,name,alpha){
   stop();
   streamId=id;errors=probeAt=sentAt=0;matchBy=clock.now()+3000;
   try{
     rx||=load();
     if(!rx.selectSender?.(name,alpha))throw Error('Unavailable source');
     on=true;
     tick();
     return true
   }catch{report('receiver-error',{target:view,reason:'unavailable'});on=false;return false}
 }
 // Open on the adapter Chromium draws with, known from one of its textures. Paints
 // arrive 60 times a second and trying every adapter is slow. The receiver has to
 // reopen after a match and waits for every slot first, one of them on stage, so
 // nothing is read before the match or a short wait for it.
 function match(handle){
   if(!rx||matched||tries>=3||clock.now()<matchAt)return;
   tries++;matchAt=clock.now()+2000;
   try{matched=!!rx.matchAdapter?.(handle)}catch{}
 }
 function unmatch(){matched=false;tries=matchAt=0}
 function pace(value){
   if(!on||live===value)return;
   live=value;probeAt=0;
   if(live){cancel(timer);tick()}
 }
 function pump(now){
   if(pending>=2)return 'busy';
   let item,tex,sending=false;
   try{
     item=rx.frame();
     if(item===false)return 'writing';
     if(!item)return 'none';
     const {ntHandle,width,height,seq,grid}=item,epoch=generation;
     tex=sharedTexture.importSharedTexture({
       textureInfo:{pixelFormat:'rgba',codedSize:{width,height},visibleRect:{x:0,y:0,width,height},
         timestamp:Math.round(now*1000),handle:{ntHandle}},
       allReferencesReleased:()=>rx.release(seq)
     });
     pending++;sending=true;
     const job=sharedTexture.sendSharedTexture({frame:target(),importedSharedTexture:tex},{view,seq,grid,streamId})
       .then(()=>{if(epoch===generation)errors=0},()=>{if(epoch===generation)fail('transfer')})
       .finally(()=>{
         transfers.delete(job);
         if(epoch===generation)pending--;
         tex.release();
       });
     transfers.add(job);
     return 'sent'
   }catch{
     if(sending)pending--;
     if(tex)tex.release();
     else if(item)rx.release(item.seq);
     fail(item?'import':'input');
     return 'none'
   }
 }
 function tick(){
   timer=null;
   if(!on)return;
   const now=clock.now();
   let wait=idleEvery;
   if(paused()||!matched&&now<matchBy)wait=20;
   else{
     const got=pump(now);
     if(got==='sent')sentAt=now;
     if(got==='writing')wait=1;
     else if(live)wait=got==='sent'?afterFrame:now-sentAt<lookFor?lookEvery:liveEvery;
     else if(got!=='sent'){
       // One capture takes a few calls to come back. Ask in a short burst.
       probeAt||=now;
       if(now-probeAt<probeFor)wait=4;
       else probeAt=0
     }else probeAt=0
   }
   if(on)timer=later(tick,wait)
 }
 return {start,stop,pace,match,unmatch,get active(){return on},get live(){return live}}
};
