'use strict';
const axes=[['景框高度',.01,'m'],['瞄準高度',.01,'m'],['水平角',1,'°'],['俯仰',1,'°'],['推軌距離',.01,'m'],['人物偏移',.01,''],['傾斜角',.1,'°'],
 ['取景水平',.01,'m'],['取景高度',.01,'m'],['取景深度',.01,'m']];
const fieldInputs=[];
let dollyLockFocal=true;
let draft,at=0,editedIndex=0,lastEd=-1,changed=false,edDirty=false,playAt=null,recordAt=null;
const openEd=()=>$('editor').open;
// Keep a reference path for consecutive variations and for Undo/Redo. The
// history is local to this editing session and is never saved in a pack.
const variations=new Map();
function varyDraft(apply=false){
 const button=$('varyCamera');
 if(!button||!draft||!globalThis.ShotPlanner?.variation)return;
 const take=draft.cameraTake;
 const r=take?.rig||draft;
 const choice=r.soloLens||r.concertLens||r.lensChoice||r.choice;
 const ok=!take?.pair&&!take?.splitRigs&&!take?.inserts?.length&&!take?.key&&
   (r.soloLens||r.concertLens||r.headline||r.drivePath||r.take)&&
   !r.clock&&!r.dolly&&!r.crane&&!r.aimMode&&!r.house&&!r.emptyStage&&r.keys.length>1&&
   (!r.mount||r.mount==='free')&&!r.keys.some(k=>k.cut||k.handles)&&
   !['hiddenCut','whipPan','stillHold','lyricPass'].includes(choice)&&
   track?.world?.scene!=='studio'&&!quickTweaks.steady&&opts.roam!=='fixed'&&!locks[opts.frame]&&opts.fx;
 button.hidden=!ok;
 if(!ok||!apply)return;
 endTest();checkpoint();
 const mark=()=>JSON.stringify([choice,draft.keys,draft.handheld]);
 const previous=variations.get(mark());
 const source=previous?.source||{...copy(r),choice,edited:false};
 const version=(previous?.version||0)+1;
 const start=audio.currentTime,span={start,end:start+draft.seconds};
 const path={...source,cueClock:source.cueClock||{start,duration:draft.seconds}};
 const next=ShotPlanner.variation(path,span,undefined,version);
 if(next===path)return;
 draft.keys=copy(next.keys);
 if(next.handheld!=null)draft.handheld=next.handheld;
 if(draft.keys.some(k=>k.v.some((v,i)=>limitAxis(v,i,draft.headline)!==v)))draft.longLens=true;
 pathCache.delete(draft);touchDraft();aimControls();
 if(variations.size>=60)variations.delete(variations.keys().next().value);
 variations.set(mark(),{source,version});checkpoint()
}
function touchDraft(){
 changed=true;draft.edited=true;edDirty=true;
 // The desk wrapper owns transport, name and trigger. Patch the selected
 // optical path only, leaving the other lenses and their clocks untouched.
 if(draft.dolly&&(draft.aimMode||draft.keys.length!==2||draft.keys[0].handles))delete draft.dolly;
 if(!draft.cameraTake)return;
 const r=ProCamera.components(draft.cameraTake)[draft.cameraPart];
 pathCache.delete(r);
 r.keys=copy(draft.keys);r.curve=draft.curve;r.edited=true;
 delete r.extent;
 for(const k of ['aimMode','emptyStage','house','longLens','soloLens','concertLens','handheld','stationary',
   'bokehRack','lampTilt','focusDist','aperture','dolly','crane','drivePath','eyes','studioRack','studioPortrait']){
   if(draft[k]!=null)r[k]=draft[k];else delete r[k]
 }
 if(draft.cameraTake.splitRigs&&draft.cameraPart===1)draft.cameraTake.rig=r
}
function insertFrame(v=interp(draft,at/1000)){
 const keys=draft.keys,found=keys.find(f=>f.at===at);
 if(found)found.v=v;else{
   const previous=keys.findLast(k=>k.at<at);
   if(previous)delete previous.handles;
   keys.push({at,v});keys.sort((a,b)=>a.at-b.at)
 }
 pathCache.delete(draft);
 draft.choice='custom';$('preset').value='custom';touchDraft()
}
function setTime(u){
 at=Math.round(clamp(u)*1000);$('position').value=at;edDirty=true
}
function editPose(values){
 const v=interp(draft,at/1000);
 for(const [i,x] of Object.entries(values))v[i]=limitAxis(x,+i,draft.headline||draft.longLens);
 if(recordAt===null)playAt=null;
 insertFrame(v)
}
function refreshEditor(){
 varyDraft();
 const v=interp(draft,at/1000),t=audio.currentTime||2.6;
 const pose=poseFor(draft,t,camera(t),at/1000);
 if(draft.cameraTake&&playAt!==null){
   const move=ProCamera.bank(draft,t,null,at/1000);
   previewTake(t,move,camera(t),viewer)
 }else feedCamera(t,pose,viewer);
 plotMotion(draft,at/1000);
 print('pathMode',draft.edited||editedIndex>=BASE_CAMS||opts.roam==='fixed'?'儲存後固定此機運鏡':'自動導播時跟隨音樂');
 for(let j=0;j<v.length;j++){
   const [,step,unit]=axes[j];
   fieldInputs[j].value=v[j];fieldInputs[j].nextSibling.textContent=v[j].toFixed(step===1?0:2)+unit
 }
 const focalMm=clamp(18*v[4]/Math.max(.3,v[0]),16,160);
 if($('edFocal')){$('edFocal').value=focalMm.toFixed(0);$('edFocalOut').textContent=focalMm.toFixed(0)+'mm'}
 if($('edFocus')){
   const fd=draft.focusDist>0?draft.focusDist:0;
   $('edFocus').value=fd;$('edFocusOut').textContent=fd>0?fd.toFixed(1)+'m':'自動';
 }
 if($('edAperture')){
   const ap=draft.aperture!=null?draft.aperture:-1;
   $('edAperture').value=ap<0?2.4:ap;$('edApertureOut').textContent=ap<0?'自動':ap.toFixed(1);
   const reset=$('edApertureAuto');if(reset.disabled!==(ap<0))reset.disabled=ap<0;
 }
 print('edTime',(draft.seconds*at/1000).toFixed(1)+' / '+(+draft.seconds.toFixed(3))+' s');
 print('testCam',playAt===null?'試播':'暫停');
 print('record',recordAt!==null?'停止錄製':playAt!==null?'停止試播（再按錄製）':'錄製運鏡');
 press('record',recordAt!==null);
 const dots=$('dots'),key=draft.keys.find(k=>k.at===at);
 $('remove').disabled=!key||draft.keys.length<2;
 $('insert').disabled=!!key;
 if(dots.dataset.keys!==draft.keys.map(k=>k.at).join(',')){
    dots.dataset.keys=draft.keys.map(k=>k.at).join(',');dots.replaceChildren();
    for(const k of draft.keys){
       const dot=el('button');dot.dataset.t=k.at;dot.style.left=(k.at/10)+'%';
       dot.title='前往 '+(k.at*draft.seconds/1000).toFixed(1)+' 秒';dot.onclick=()=>{endTest();setTime(k.at/1000)};dots.append(dot)
    }
 }
 for(const b of dots.children)press(b,+b.dataset.t===at);
 const c=$('map').getContext('2d');c.fillStyle='#0b0b0a';c.fillRect(0,0,360,185);
 c.strokeStyle='#35352f';c.lineWidth=1;
 const tx=pose.target?.[0]||0,tz=pose.target?.[2]||0;
 const direction=pose.house?-1:1;
 const px=tx+sin(pose.yaw)*pose.d*direction,pz=tz+cos(pose.yaw)*pose.d*direction;
 const free=pose.freeAim||pose.house,cy=free?92:18;
 const scale=free?Math.min(6,83/Math.max(1,Math.abs(pz)),164/Math.max(1,Math.abs(px))):11;
 $('map').projection={scale,cy};
 for(let d=3;d<=14;d+=3){c.beginPath();c.arc(180,cy,d*scale,0,free?tau:PI);c.stroke()}
 c.beginPath();c.moveTo(180,free?0:cy);c.lineTo(180,180);c.stroke();
 c.fillStyle='#edebe4';c.beginPath();c.arc(180,cy,5,0,tau);c.fill();
 const ox=180+tx*scale,oy=cy+tz*scale,x=180+px*scale,y=cy+pz*scale;
 if(free){c.fillStyle='#e9b949';c.fillRect(ox-3,oy-3,6,6)}
 c.strokeStyle='#e9b949';c.lineWidth=2;c.beginPath();c.moveTo(x,y);c.lineTo(ox,oy);c.stroke();
 c.fillStyle='#e9b949';c.fillRect(x-8,y-5,16,10);
 c.fillStyle='#bbb7ab';c.font='17px Mono';c.fillText((18*pose.d/pose.h).toFixed(1)+' mm',12,169);
 c.fillText('TOP',12,25);
}
function endTest(){
 if(recordAt!==null){
    const last=draft.keys.at(-1);
    if(last.at<1000)draft.keys.push({at:1000,v:last.v.slice()});
    pathCache.delete(draft);
    touchDraft()
 }
 recordAt=playAt=null;edDirty=true
}
function tickEditor(now){
 if(!openEd()||!draft)return;
 if(playAt!==null&&now-lastEd>1/30){
   setTime((now-playAt)/draft.seconds);
   if(at===1000)endTest()
 }
 if(edDirty){lastEd=now;edDirty=false;refreshEditor()}
}
// Keep the stored camera name language-independent unless the operator edits it.
function cameraTitle(){
 return !draft.customName&&names.includes(draft.name)?(window.StageLocale?.t(draft.name)??draft.name):draft.name
}
window.addEventListener('stage-language-change',()=>{
 if(draft&&openEd()&&!draft.customName)$('camTitle').value=cameraTitle()
});
function aimControls(){
 const mode=$('aimMode');
 if(!mode||!draft)return;
 mode.value=draft.aimMode||'actor';
 const free=!!draft.aimMode;
 for(const [i,field] of fieldInputs.entries()){
   [field.min,field.max]=(draft.headline||draft.longLens?longBounds:bounds)[i];
   if(field.parentElement)field.parentElement.hidden=i===1?free:i>=7&&!free
 }
 const title=free?'拖曳移動取景點，滾輪推拉':'拖曳調整機位，滾輪推拉';
 $('viewer').title=window.StageLocale?.t(title)??title;
 const label=fieldInputs[5]?.previousElementSibling;
 if(label)label.textContent=free?'水平移框':'人物偏移'
}
function chooseAim(mode){
 endTest();
 // Start a new free CAM on a still. A default portrait path must not
 // pan back on its own after a drag. Preserve edits and saved rigs.
 if(mode!=='actor'&&editedIndex===rigs.length&&!draft.edited&&!draft.aimMode){
   draft.keys=[{at:0,v:interp(draft,at/1000)}];setTime(0);
   draft.trigger='take';
   if(!draft.customName){
     draft.name=mode==='empty'?'舞台空景':'自由取景';
     $('camTitle').value=window.StageLocale?.t(draft.name)??draft.name
   }
 }
 for(const k of draft.keys){
   if(mode==='actor')k.v=k.v.slice(0,7);
   else if(k.v.length===7)k.v.push(0,k.v[1],0)
 }
 if(mode==='actor'){delete draft.aimMode;delete draft.emptyStage;delete draft.house;delete draft.bokehRack;delete draft.lampTilt}
 else{draft.aimMode=mode;draft.emptyStage=mode==='empty'}
 pathCache.delete(draft);draft.choice='custom';$('preset').value='custom';
 touchDraft();aimControls()
}
function editorRecipes(){
 const preset=$('preset');
 if(!globalThis.ProCamera?.editable||!track||preset.dataset.scene===track.world.scene)return;
 preset.dataset.scene=track.world.scene;
 for(const old of preset.querySelectorAll('[data-recipes]'))old.remove();
 const order=['舞台空景','演唱會運鏡','單人近景',...(globalThis.SoloCamera?.sections||[]),'場館運鏡'];
 const groups=new Map();
 for(const [id,title] of ProCamera.choices()){
   const name=ProCamera.group(id);
   if(!order.includes(name))order.push(name);
   if(!groups.has(name)){
     const group=el('optgroup');group.label=name;group.dataset.recipes=name;
     groups.set(name,group)
   }
   groups.get(name).append(new Option(title,'recipe:'+id))
 }
 // Routes which also have a directed version must use that version. Keep
 // the original custom-CAM options for old packs and for other stages.
 const active=new Set(ProCamera.choices().map(([id])=>id));
 for(const option of Array.from(preset.options))if(option.value)option.hidden=active.has(option.value);
 for(const group of preset.querySelectorAll('optgroup'))group.hidden=Array.from(group.children).every(o=>o.hidden);
 preset.options[0].after(...order.map(name=>groups.get(name)).filter(Boolean))
}
function switchDraft(rig){
 endTest();draft=copy(rig);editorRecipes();aimControls();
 $('camTitle').value=cameraTitle();$('preset').value=draft.choice;
 $('length').value=+draft.seconds.toFixed(3);
 $('length').min=draft.cameraTake?.05:2;$('length').step=draft.cameraTake?.001:.5;
 const part=$('cameraPart');
 if(part?.parentElement){
   const paths=draft.cameraTake?ProCamera.components(draft.cameraTake):[];
   part.parentElement.hidden=paths.length<2;
   part.replaceChildren(...paths.map((p,i)=>new Option((i+1)+' · '+p.name,i)));
   part.value=draft.cameraPart??0
 }
 $('curve').value=draft.curve;$('after').value=draft.after;
 setTime(0)
}
function setEditCam(i){
 if(typeof variations!=='undefined')variations.clear();
 editedIndex=i;$('editCam').value=i;showCameraActions(i);
 switchDraft(rigs[i]||freshCamera(i));changed=false;checkpoint(true)
}
function beginTest(record=false){
 if(recordAt!==null||playAt!==null){endTest();return}
 if(record){
    const v=interp(draft,at/1000);
    delete draft.soloLens;delete draft.concertLens;delete draft.handheld;
    draft.keys=[];setTime(0);insertFrame(v);
    recordAt=nowSec()
 }else if(at===1000)setTime(0);
 playAt=nowSec()-at*draft.seconds/1000;
 edDirty=true
}
function dragSurface(node,update){
 let anchor;
 node.onpointerdown=e=>{
   node.setPointerCapture(e.pointerId);
   anchor={id:e.pointerId,x:e.clientX,y:e.clientY,projection:node.projection,v:interp(draft,at/1000)};
   update(e,anchor)
 };
 node.onpointermove=e=>{if(e.pointerId===anchor?.id)update(e,anchor)};
 node.onlostpointercapture=()=>{anchor=null}
}
function initEditor(){
 setupGraph();
 fill($('curve'),Object.entries(cameraCurves).map(([id,d])=>[id,d.title]));
 initCameraBank();
 const preset=$('preset');preset.add(new Option('自訂關鍵影格','custom'));preset.options[0].disabled=true;
 for(const [id,name] of Object.entries({...portraitFamilies,...families,more:"其他運鏡"})){
   const group=el('optgroup');group.label=name;
   for(const k of routeGroups[id]||Object.keys(tracks))group.append(new Option(motionNames[k],k));
   preset.append(group)
 }
 axes.forEach(([label,step],i)=>{
    const row=el('div',undefined,'slider'),field=el('input'),tag=el('label',label);
    field.id='axis'+i;tag.htmlFor=field.id;
    field.type='range';[field.min,field.max]=bounds[i];field.step=step;
    field.oninput=()=>{
      const nv=+field.value;
      if(i===3)delete draft.lampTilt;
      if(i===4&&dollyLockFocal){
        // True physical Dolly: move camera distance while keeping focal length constant so parallax changes naturally.
        const cur=interp(draft,at/1000);
        const ratioH=cur[0]/Math.max(.5,cur[4]);
        editPose({4:nv,0:limitAxis(nv*ratioH,0,draft.headline||draft.longLens)})
      }else editPose({[i]:nv})
    };
    row.append(tag,field,el('output'));
    fieldInputs.push(field);$('sliders').append(row)
 });
 // Dedicated optical controls: Focal Length (Zoom), Dolly Lock, Focus Distance, and Bokeh Aperture.
 {
   const lockRow=el('div',undefined,'optCheck');
   const cb=el('input');cb.type='checkbox';cb.checked=dollyLockFocal;cb.id='edDollyLock';
   cb.onchange=()=>{dollyLockFocal=cb.checked};
   const txt=el('label','推軌鎖定焦距（真 Dolly 視差）');txt.htmlFor='edDollyLock';
   lockRow.append(cb,txt);
   $('sliders').append(lockRow);
   const addOpt=(id,label,min,max,step,onChange)=>{
     const row=el('div',undefined,'slider'),f=el('input'),tag=el('label',label),o=el('output');
     f.id=id;o.id=id+'Out';tag.htmlFor=id;f.type='range';f.min=min;f.max=max;f.step=step;
     f.oninput=()=>onChange(+f.value);row.append(tag,f,o);$('sliders').append(row)
   };
   addOpt('edFocal','焦距變焦',18,150,1,mm=>{
     const cur=interp(draft,at/1000);
     editPose({0:limitAxis(18*cur[4]/mm,0,draft.headline||draft.longLens)})
   });
   addOpt('edFocus','對焦距離',0,15,.1,d=>{
     delete draft.bokehRack;draft.focusDist=d>0?d:null;touchDraft()
   });
   addOpt('edAperture','散景強度',0,10,.2,ap=>{
     delete draft.bokehRack;draft.aperture=ap;touchDraft()
   });
   on('edApertureAuto',()=>{if(draft?.aperture!=null){
     draft.aperture=null;changed=edDirty=true;
     if(draft.cameraTake)touchDraft()
   }});
 }
 on('edit',()=>{setEditCam(bus.pv);$('editor').showModal()});
 $('editor').onclose=()=>{endTest();draft=null;invalidate()};
 $('editCam').onchange=e=>{
   if(changed&&!confirm('放棄尚未儲存的構圖並換機？')){e.target.value=editedIndex;return}
   setEditCam(+e.target.value)
 };
 if($('aimMode'))$('aimMode').onchange=e=>chooseAim(e.target.value);
 const part=el('select'),partLabel=el('label','編輯分鏡');
 part.id='cameraPart';partLabel.hidden=true;partLabel.append(part);
 preset.parentElement?.after(partLabel);
 const vary=el('button','換個走法');vary.type='button';vary.id='varyCamera';vary.hidden=true;
 vary.onclick=()=>varyDraft(true);preset.parentElement?.after(vary);
 part.onchange=()=>{
   if(!draft?.cameraTake)return;
   endTest();
   const {cameraTake,name,customName,seconds,after,mount,trigger,preRoll,park}=draft;
   switchDraft({...ProCamera.asDraft(cameraTake,+part.value),name,customName,seconds,after,mount,trigger,preRoll,park})
 };
 preset.onchange=()=>{
   const value=preset.value,recipe=value.startsWith('recipe:');
   const next=recipe?ProCamera.editable(value.slice(7),draft.seconds):shotTemplate(editedIndex,value);
   if(!next)return;
   const {customName,mount,trigger,preRoll,park}=draft;
   const name=recipe&&!customName?preset.selectedOptions[0].text.slice(0,10):draft.name;
   switchDraft({...next,name,customName,mount:recipe?'free':mount,
     trigger:recipe&&editedIndex===rigs.length?'take':trigger,preRoll,park});
   if(recipe)preset.value=value;
   if(next.cameraTake)changed=edDirty=true;else touchDraft()
 };
 $('camTitle').oninput=e=>{draft.name=e.target.value;draft.customName=!!draft.name.trim();changed=edDirty=true};
 $('position').oninput=e=>{endTest();setTime(+e.target.value/1000)};
 for(const [id,prop] of [['curve','curve'],['after','after'],['length','seconds']]){
    $(id).onchange=e=>{
      endTest();
      const value=id==='length'?clamp(+e.target.value||2,draft.cameraTake?.05:2,60):e.target.value;
      if(id==='length'&&draft.cameraTake){
        const take=draft.cameraTake;
        draft.cameraTake=ProCamera.retime(take,take.start,take.start+value)
      }
      if(id==='length'&&draft.soloLens)globalThis.SoloCamera?.retime(draft,value);
      if(id==='length'&&draft.concertLens)globalThis.ConcertLenses?.retime(draft,value);
      draft[prop]=value;e.target.value=value;pathCache.delete(draft);touchDraft()
    }
 }
 on('testCam',()=>beginTest());on('record',()=>beginTest(true));
 on('insert',()=>{endTest();insertFrame()});
 on('remove',()=>{endTest();if(draft.keys.length>1){
   const previous=draft.keys.findLast(k=>k.at<at);
   if(previous)delete previous.handles;
   draft.keys=draft.keys.filter(k=>k.at!==at);pathCache.delete(draft);
   draft.choice='custom';preset.value='custom';touchDraft()
 }});
 on('factory',()=>{switchDraft(freshCamera(editedIndex));changed=true});
 on('still',()=>{endTest();const v=interp(draft,at/1000);delete draft.soloLens;delete draft.concertLens;delete draft.handheld;draft.stationary=true;draft.keys=[];setTime(0);insertFrame(v)});
 on('saveCam',saveCamera);
 dragSurface($('viewer'),(e,o)=>{
    let w=e.target.clientWidth;
    if(e.clientX===o.x&&e.clientY===o.y)return;
    if(draft.aimMode){
      const [, ,yaw,elev,,,roll]=o.v;
      const scale=o.v[0]*ratio/Math.max(1,w);
      const [x,y,z]=panTarget(o.v.slice(7),{yaw:yaw*rad,elev:elev*rad,roll:roll*rad,house:draft.house},
        (o.x-e.clientX)*scale,(e.clientY-o.y)*scale);
      editPose({7:x,8:y,9:z})
    }else editPose({2:o.v[2]-(e.clientX-o.x)*105/w,3:o.v[3]+(e.clientY-o.y)*65/w})
 });
 $('viewer').onwheel=e=>{e.preventDefault();editPose({0:interp(draft,at/1000)[0]*Math.exp(clamp(e.deltaY,-140,140)*.0012)})};
 dragSurface($('map'),(e,o)=>{
   const {scale,cy}=o.projection||{scale:11,cy:18};
   const b=e.target.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*360-180,z=(e.clientY-b.top)/b.height*185-cy;
   const v=o.v,sign=draft.house?-1:1;
   const dx=sign*(x-(v[7]||0)*scale),dz=sign*(z-(v[9]||0)*scale);
   editPose({2:Math.atan2(dx,Math.max(.5,dz))/rad,4:Math.hypot(dx,dz)/scale})
 });
 initPacks()
}

const storePrefix='livepv.switcher.demo.v1.';
function config(includeLive=false){
 const settings=copy(opts);
 const held=includeLive&&window.ProShow?.snapshot().palette;
 if(held)settings.showPalette=held;
 return {version:2,opts:settings,rigs:copy(rigs)}
}
function validatePack(data){
 const valid=(ok)=>{if(!ok)throw Error('風格檔格式或機位數值有誤')};
 valid([1,2].includes(data?.version)&&data.opts&&typeof data.opts==='object'&&Array.isArray(data.rigs));
 const count=data.rigs.length;
 valid(count>=BASE_CAMS&&count<=MAX_CAMS);
 // Prior packs have no wall or typography fields. Keep existing source choices.
 const values=data.version===1?{...baseline,...data.opts}:{atmosphere:'auto',showPalette:'auto',...data.opts};
 // Accept only the catalog's documented legacy venue names. Normalize
 // before field validation, so the rest of a saved setup can survive.
 if(typeof values.place==='string'&&!Object.hasOwn(places,values.place)){
   const place=canonicalStagePlace(values.place);
   if(place)values.place=place;
   else if(window.StageLibrary?.missing(values.place))values.place=baseline.place
 }
 if(['windowText','riseText','tunnelText'].includes(values.typeStyle))values.typeStyle='auto';
 // Earlier v2 desks saved a factory hard cut as the manual AUTO transition when returning to Follow Style.
 if(data.version===2&&values.transition==='cut'&&values.autoCut==='style'&&Object.hasOwn(styles,values.style)&&styles[values.style].transition==='cut')
   values.transition='mix';
 const cfg={...baseline};
 // Factory styles and the reset baseline can emit values between manual button stops.
 const factoryProfiles=Object.values(DEFAULT_DIRECTOR_RULES.profiles);
 for(const [key,,list] of fields){
   // The switcher's FLASH button already sets this persisted transition.
   valid(list.some(([v])=>v===values[key])||key==='autoCut'&&values[key]==='flash'||
     key==='pace'&&(values[key]===baseline.pace||factoryProfiles.some(p=>p.motionSpeed===values[key]))||
     key==='showPalette'&&window.StagePalettes?.custom(values[key]));cfg[key]=values[key]
 }
 for(const [id,allowed] of Object.entries({seconds:switchTimes,transition:Object.keys(transitions),lyricLayout:['full','art','single']})){
    valid(allowed.includes(values[id])||id==='seconds'&&factoryProfiles.some(p=>p.transitionSec===values[id]));cfg[id]=values[id]
 }
 for(const id of ['keySrc','ledSrc','wallSrc']){
    valid(Number.isInteger(values[id])&&values[id]>=0&&values[id]<count);cfg[id]=values[id]
 }
 valid(Number.isFinite(values.opacity)&&values.opacity>=0&&values.opacity<=100);
 cfg.opacity=values.opacity;
 if(values.lyricDetails)cfg.lyricDetails=window.LiveLyrics?.normalize(values.lyricDetails);
 const imported=data.rigs.map((rig,i)=>{
    valid(typeof rig?.name==='string'&&rig.name.length<=10&&rig.name.trim().length>0&&
      typeof rig.choice==='string'&&(rig.choice==='custom'||Object.hasOwn(motionNames,rig.choice))&&typeof rig.curve==='string'&&Object.hasOwn(cameraCurves,rig.curve)&&['ping','hold','loop'].includes(rig.after));
    if(rig.cameraTake){
      valid(globalThis.ProCamera?.validTake?.(rig.cameraTake)&&Number.isInteger(rig.cameraPart)&&rig.cameraPart>=0&&
        rig.cameraPart<ProCamera.components(rig.cameraTake).length)
    }
    valid(Number.isFinite(rig.seconds)&&rig.seconds>=(rig.cameraTake?.05:2)&&rig.seconds<=60&&Array.isArray(rig.keys)&&rig.keys.length>0&&rig.keys.length<=1001);
    const aimed=rig.aimMode==='free'||rig.aimMode==='empty';
    valid(rig.aimMode==null||aimed);
    let prev=-1;
    for(const k of rig.keys){
       valid((Number.isInteger(k.at)||rig.cameraTake&&Number.isFinite(k.at))&&k.at>=0&&k.at>prev&&k.at<=1000);prev=k.at;
       if(k.handles!==undefined)valid(k!==rig.keys.at(-1)&&validHandles(k.handles));
       valid(Array.isArray(k.v)&&k.v.length===(aimed?10:7)&&k.v.every((v,i)=>Number.isFinite(v)&&limitAxis(v,i,rig.headline||rig.longLens)===v))
    }
    const {name,choice,curve,after,seconds}=rig;
    const solo=globalThis.SoloCamera?.has(rig.soloLens);
    const keys=rig.keys.map(({at,v,handles,cut})=>({at,v:v.slice(),...(handles?{handles:handles.slice()}:{}),
      ...(solo&&cut===true&&SoloCamera.pulseCount(rig.soloLens)?{cut:true}:{})}));
    // Version 1 did not flag custom rigs. Infer edits before enabling any
    // automatic re-framing, so an imported operator's path is respected.
    const factory=shotTemplate(i);
    const edited=aimed||rig.house===true||rig.edited===true||i>=BASE_CAMS||choice!==factory.choice||seconds!==factory.seconds||
      curve!==factory.curve||after!==factory.after||JSON.stringify(keys)!==JSON.stringify(factory.keys);
    const mount=Object.hasOwn(mounts,rig.mount)?rig.mount:'free';
    const trigger=['song','take','pre'].includes(rig.trigger)?rig.trigger:'song';
    const focusDist=Number.isFinite(rig.focusDist)&&rig.focusDist>0&&rig.focusDist<=20?rig.focusDist:null;
    const aperture=Number.isFinite(rig.aperture)&&rig.aperture>=0&&rig.aperture<=12?rig.aperture:null;
    const optics={};
    for(const k of ['stationary','longLens','crane','eyes','drivePath','studioPortrait','studioRack','arena','arenaSweep','approach'])
      if(rig[k]===true)optics[k]=true;
    if(rig.dolly===true&&keys.length===2&&!aimed)optics.dolly=true;
    if((optics.drivePath||rig.headline===true)&&typeof rig.lensChoice==='string'&&Object.hasOwn(motionNames,rig.lensChoice))
      optics.lensChoice=rig.lensChoice;
    if(Number.isFinite(rig.handheld))optics.handheld=clamp(rig.handheld);
    if(['iceLattice','whiteMatrix','eclipsePillars','strobeFreeze'].includes(rig.formation))optics.formation=rig.formation;
    if(rig.defocus&&Number.isFinite(rig.defocus.end)&&Number.isFinite(rig.defocus.rack)&&rig.defocus.rack>0)
      optics.defocus={end:rig.defocus.end,rack:rig.defocus.rack};
    if(rig.cameraTake)Object.assign(optics,{cameraTake:copy(rig.cameraTake),cameraPart:rig.cameraPart});
    return {name,choice,seconds,curve,after,keys,edited,mount,trigger,...optics,
      ...(solo?{soloLens:rig.soloLens,stationary:true}:{}),
      ...(globalThis.ConcertLenses?.has(rig.concertLens)?{concertLens:rig.concertLens,stationary:true,
         handheld:Number.isFinite(rig.handheld)?clamp(rig.handheld):0}:{}),
      ...(rig.headline===true?{headline:true,stationary:true,handheld:Number.isFinite(rig.handheld)?clamp(rig.handheld):0}:{}),
      ...(aimed?{aimMode:rig.aimMode,emptyStage:rig.aimMode==='empty'}:{}),
      ...(aimed&&rig.bokehRack===true?{bokehRack:true}:{}),
      ...(aimed&&Number.isFinite(rig.lampTilt)&&Math.abs(rig.lampTilt)<=60?{lampTilt:rig.lampTilt}:{}),
      ...(rig.house===true?{house:true}:{}),park:!!rig.park,preRoll:clamp(+rig.preRoll||.5,.1,5),...(rig.customName===true?{customName:true}:{}),...(focusDist?{focusDist}:{}),...(aperture!=null?{aperture}:{})}
 });
 return {opts:cfg,rigs:imported}
}
function persist(){
 try{localStorage.setItem(storePrefix+'desk',JSON.stringify({...config(),defaultPlace:'tidal'}))}
 catch{notice('瀏覽器無法記住設定，可從風格庫匯出');return false}
}
function restoreConfig(){
 try{
   const data=localStorage.getItem(storePrefix+'desk');
   if(data){
     const saved=JSON.parse(data);
     ({opts,rigs}=validatePack(saved));
     // Older desks persisted "tour" even on the first untouched launch.
     if(!saved.defaultPlace&&opts.place==='tour')opts.place=baseline.place;
     reindexCameras()
   }
 }catch{notice('未能讀取試作設定，已載入預設值')}
}
function applyPack(data){
 const parsed=validatePack(data);
 // Replay restores its camera bank on stop, but a style remap writes song cues immediately.
 if(typeof session!=='undefined'&&session.play){print('packMsg','請先停止重播分鏡，再套用風格。');return}
 function apply(){
   opts=parsed.opts;rigs=parsed.rigs;
   window.ProShow?.drop('palette');
   reindexCameras();remapShowCams();
   makeShow(true);release();rebuildSources();syncControls();
   const done=()=>notice('已套用風格');
   if(!window.VenueChange?.afterBuild?.(done))done()
 }
 if(typeof stageOutput==='undefined'||!stageOutput.requestVenue?.(parsed.opts.place,apply,{force:true}))apply();
 $('packs').close()
}
function initPacks(){
 const list=$('saved');
 function savedItems(){
   list.replaceChildren();print('packMsg','');
   try{
     for(let i=0;i<localStorage.length;i++){
       const id=localStorage.key(i);if(!id.startsWith(storePrefix+'user.'))continue;
       const name=id.slice((storePrefix+'user.').length);
       const row=el('div'),use=el('button',name),del=el('button','移除');
       use.setAttribute('translate','no'); // The user-authored style name is data, not UI copy.
       use.onclick=()=>{try{applyPack(JSON.parse(localStorage.getItem(id)))}catch{print('packMsg','無法讀取這份風格')}};
       del.onclick=()=>{if(confirm('從這個瀏覽器移除「'+name+'」？')){localStorage.removeItem(id);savedItems()}};
       row.append(use,del);list.append(row)
     }
   }catch{print('packMsg','無法存取本機風格庫')}
 }
 on('pack',()=>{savedItems();$('packs').showModal()});
 on('savePack',()=>{
   const id=$('packName').value.trim();
   if(!id){print('packMsg','請輸入風格名稱');return}
   try{
      const k=storePrefix+'user.'+id;
      if(localStorage.getItem(k)&&!confirm('覆寫同名風格？'))return;
      localStorage.setItem(k,JSON.stringify(config(true)));savedItems();print('packMsg','已儲存在這個瀏覽器')
   }catch{print('packMsg','儲存失敗，可改用匯出')}
 });
 on('export',()=>{
   const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(config(true),null,2)],{type:'application/json'}));
   a.download='LivePV-'+($('packName').value.trim()||opts.style)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 });
 on('import',()=>$('packFile').click());
 $('packFile').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{if(f.size>6000000)throw Error();applyPack(JSON.parse(await f.text()))}
    catch{print('packMsg','無法匯入，請選擇本導播台匯出的 JSON 風格檔')}
    finally{e.target.value=''}
 }
}
