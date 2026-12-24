'use strict';
// CAM 1–6 are the original permanent slots. A draft never participates in
// auto direction, is never saved to disk, and has no thumbnail until accepted.
const BASE_CAMS=6;
function reindexCameras(){
 channels.splice(0,channels.length,...rigs.map((_,i)=>i))
}
function freshCamera(i){
 // A deletion in the middle shifts slot numbers. Reuse the vacant default
 // instead of giving the operator another copy of a still-active camera.
 if(i<BASE_CAMS)return shotTemplate(i);
 const occupied=rigs.filter((_,index)=>index!==i);
 const free=presets.findIndex((key,j)=>j>=BASE_CAMS&&!occupied.some(r=>r.choice===key||r.name===names[j]));
 return shotTemplate(free<0?i:free)
}
function refreshCamBank(){
 const count=channels.length,full=count>=MAX_CAMS;
 document.body.style.setProperty('--cam-count',count);
 document.body.dataset.cams=count;
 $('addCam').disabled=full;
 print('addCam',full?'CAM '+count+'/'+MAX_CAMS:'＋ CAM');
 $('addCam').title=full?'已達上限，可在機位編輯移除新增的機位':'新增機位（'+count+' / '+MAX_CAMS+'）'
}
function initCameraBank(){
 const del=el('button','移除機位');del.id='deleteCam';del.hidden=true;
 $('editCam').after(del);
 on('deleteCam',removeCamera);
 on('addCam',()=>{
    if(rigs.length>=MAX_CAMS)return;
    setEditCam(rigs.length);$('editor').showModal();$('camTitle').select()
 });
 refreshCamBank()
}
function showCameraActions(i){
 const adding=i===rigs.length;
 $('editCam').hidden=adding;
 $('deleteCam').hidden=adding||i<BASE_CAMS;
 $('editor').querySelector('h2').textContent=adding?'新增 CAM '+(i+1):'機位編輯';
 $('editor').classList.toggle('adding',adding);
 print('saveCam',adding?'加入機位':'儲存機位')
}
function commitCameras(removed=null){
 reindexCameras();
 if(removed!==null)remapShowCams(removed);
 rebuildSources();
 plan=schedule();syncControls();invalidate();
 $('editor').close()
}
function saveCamera(){
 endTest();
 draft.name=draft.name.trim()||freshCamera(editedIndex).name;
 draft.edited=draft.edited||editedIndex>=BASE_CAMS;
 rigs[editedIndex]=copy(draft);
 // Manual takeover freezes each camera's auto path. Replace just this one.
 busRig.delete(editedIndex);
 commitCameras();
 notice('已儲存 '+camLabel(editedIndex))
}
function removeCamera(){
 const i=editedIndex;
 if(i<BASE_CAMS||i>=rigs.length)return;
 const label=camLabel(i);
 const onAir=i===bus.pg||i===bus.pv&&bus.level>0;
 const warning=onAir?'此機正在播出，移除後會改切其他機位。':'';
 if(!confirm(warning+'確定移除「'+label+'」？其後的機位會依序遞補。'))return;
 const move=(id,fallback)=>id===i?fallback:id>i?id-1:id;
 bus.pg=move(bus.pg,bus.pv===0?1:0);
 bus.pv=move(bus.pv,bus.pg===0?1:0);
 if(onAir){bus.level=0;bus.run=null}
 if(opts.keySrc===i){
   // Disarm the removed manual camera layer, not just its panel indicator.
   const key=layers.fx[0];
   if((bus.mode==='manual'||bus.mode==='assist')&&Number.isInteger(key?.src)&&
      (key.value||key.fade||layers.next?.[1]))setLayer(0,0);
   else bus.key=false
 }
 for(const k of ['keySrc','ledSrc','wallSrc'])opts[k]=move(opts[k],baseline[k]);
 for(const entry of layers.fx)if(Number.isInteger(entry.src))entry.src=move(entry.src,0);
 layers.me.src=layers.me.src.map(id=>move(id,0));
 cancelDispatch();rigs.splice(i,1);
 commitCameras(i);
 notice('已移除 '+label)
}
