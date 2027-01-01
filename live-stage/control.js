'use strict';
// Snapshot complete edits, not every pointermove in a long drag.
let cameraHistory=[],historyCursor=0;
function checkpoint(initial=false){
 if(!draft||recordAt!=null)return;
 const blob=JSON.stringify(draft);
 if(initial){cameraHistory=[];historyCursor=-1}
 if(cameraHistory[historyCursor]?.blob!==blob){
   cameraHistory.splice(historyCursor+1);cameraHistory.push({blob,at});
   if(cameraHistory.length>60)cameraHistory.shift();
   historyCursor=cameraHistory.length-1
 }
 $('undoCam').disabled=historyCursor<=0;$('redoCam').disabled=historyCursor>=cameraHistory.length-1
}
function rewindDraft(direction){
 checkpoint();
 const next=cameraHistory[historyCursor+direction];if(!next)return;
 historyCursor+=direction;switchDraft(JSON.parse(next.blob));setTime(next.at/1000);changed=historyCursor!==0;checkpoint()
}
function initControl(){
 const editor=$('editor');
 for(const e of ['change','click','pointerup','keyup','lostpointercapture','wheel']){
   editor.addEventListener(e,()=>queueMicrotask(()=>checkpoint()))
 }
 on('undoCam',()=>rewindDraft(-1));on('redoCam',()=>rewindDraft(1));
 editor.addEventListener('keydown',e=>{
    if(e.target.matches('input:not([type=range])')||!e.ctrlKey&&!e.metaKey)return;
    if(e.code==='KeyZ'||e.code==='KeyY'){
      e.preventDefault();rewindDraft(e.shiftKey||e.code==='KeyY'?1:-1)
    }
 });
 window.StageKeys?.init();
 // Stop a replay before changing its paths; the original desk will be restored.
 addEventListener('click',e=>{
   if(!session.play&&!session.loadingReplay)return;
   const button=e.target.closest('#score,#edit,#addCam,#pack,#basic,#reset,#reroll,#autoBack,#resume');
   if(button){
     stopPass();
     // A cross-venue stop restores the original desk asynchronously.
     if(session.play?.stopping){
       e.preventDefault();e.stopImmediatePropagation();
       session.play.afterStop=()=>{if(button.isConnected&&!session.play)button.click()}
     }
   }
   else if(session.loadingReplay&&e.target.closest('#deskRescue,#ftb,#freeze,#talkCamera,#openSong,#play,#basicPrimaryPlay,#restart,#hook,#cuePlay,#cueSeek'))cancelPendingReplay()
 },true);
 addEventListener('input',e=>{if(session.loadingReplay&&e.target.id==='seek')cancelPendingReplay()},true);
 addEventListener('pagehide',cancelPendingReplay)
}
