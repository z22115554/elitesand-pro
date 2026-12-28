'use strict';
const axes=[['景框高度',.01,'m'],['瞄準高度',.01,'m'],['水平角',1,'°'],['俯仰',1,'°'],['推軌距離',.01,'m'],['人物偏移',.01,''],['傾斜角',.1,'°']];
const fieldInputs=[];
let dollyLockFocal=true;
let draft,at=0,editedIndex=0,lastEd=-1,changed=false,edDirty=false,playAt=null,recordAt=null;
const openEd=()=>$('editor').open;
function touchDraft(){changed=true;draft.edited=true;edDirty=true}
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
 for(const [i,x] of Object.entries(values))v[i]=limitAxis(x,+i);
 if(recordAt===null)playAt=null;
 insertFrame(v)
}
function refreshEditor(){
 const v=interp(draft,at/1000),t=audio.currentTime||2.6;
 const pose=poseFor(draft,t,camera(t),at/1000);
 feedCamera(t,pose,viewer);
 plotMotion(draft,at/1000);
 print('pathMode',draft.edited||editedIndex>=BASE_CAMS||opts.roam==='fixed'?'儲存後固定此機運鏡':'自動導播時跟隨音樂');
 for(let j=0;j<axes.length;j++){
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
 print('edTime',(draft.seconds*at/1000).toFixed(1)+' / '+draft.seconds+' s');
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
 for(let d=3;d<=14;d+=3){c.beginPath();c.arc(180,18,d*11,0,PI);c.stroke()}
 c.beginPath();c.moveTo(180,18);c.lineTo(180,180);c.stroke();
 c.fillStyle='#edebe4';c.beginPath();c.arc(180,18,5,0,tau);c.fill();
 const x=180+sin(pose.yaw)*pose.d*11,y=18+cos(pose.yaw)*pose.d*11;
 c.strokeStyle='#e9b949';c.lineWidth=2;c.beginPath();c.moveTo(x,y);c.lineTo(180,18);c.stroke();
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
function switchDraft(rig){
 endTest();draft=copy(rig);
 $('camTitle').value=cameraTitle();$('preset').value=draft.choice;$('length').value=draft.seconds;
 $('curve').value=draft.curve;$('after').value=draft.after;
 setTime(0)
}
function setEditCam(i){
 editedIndex=i;$('editCam').value=i;showCameraActions(i);
 switchDraft(rigs[i]||freshCamera(i));changed=false;checkpoint(true)
}
function beginTest(record=false){
 if(recordAt!==null||playAt!==null){endTest();return}
 if(record){
    const v=interp(draft,at/1000);draft.keys=[];setTime(0);insertFrame(v);
    recordAt=nowSec()
 }else if(at===1000)setTime(0);
 playAt=nowSec()-at*draft.seconds/1000;
 edDirty=true
}
function dragSurface(node,update){
 let anchor;
 node.onpointerdown=e=>{
   node.setPointerCapture(e.pointerId);
   anchor={id:e.pointerId,x:e.clientX,y:e.clientY,v:interp(draft,at/1000)};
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
      if(i===4&&dollyLockFocal){
        // True physical Dolly: move camera distance while keeping focal length constant so parallax changes naturally.
        const cur=interp(draft,at/1000);
        const ratioH=cur[0]/Math.max(.5,cur[4]);
        editPose({4:nv,0:limitAxis(nv*ratioH,0)})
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
     editPose({0:limitAxis(18*cur[4]/mm,0)})
   });
   addOpt('edFocus','對焦距離',0,15,.1,d=>{
     draft.focusDist=d>0?d:null;touchDraft()
   });
   addOpt('edAperture','散景強度',0,10,.2,ap=>{
     draft.aperture=ap;touchDraft()
   });
   on('edApertureAuto',()=>{if(draft?.aperture!=null){draft.aperture=null;changed=edDirty=true}});
 }
 on('edit',()=>{setEditCam(bus.pv);$('editor').showModal()});
 $('editor').onclose=()=>{endTest();draft=null;invalidate()};
 $('editCam').onchange=e=>{
   if(changed&&!confirm('放棄尚未儲存的構圖並換機？')){e.target.value=editedIndex;return}
   setEditCam(+e.target.value)
 };
 preset.onchange=()=>{switchDraft({...shotTemplate(editedIndex,preset.value),name:draft.name,customName:draft.customName,mount:draft.mount,trigger:draft.trigger,preRoll:draft.preRoll,park:draft.park});touchDraft()};
 $('camTitle').oninput=e=>{draft.name=e.target.value;draft.customName=!!draft.name.trim();changed=edDirty=true};
 $('position').oninput=e=>{endTest();setTime(+e.target.value/1000)};
 for(const [id,prop] of [['curve','curve'],['after','after'],['length','seconds']]){
    $(id).onchange=e=>{endTest();draft[prop]=id==='length'?clamp(+e.target.value||2,2,60):e.target.value;e.target.value=draft[prop];pathCache.delete(draft);touchDraft()}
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
 on('still',()=>{endTest();const v=interp(draft,at/1000);draft.keys=[];setTime(0);insertFrame(v)});
 on('saveCam',saveCamera);
 dragSurface($('viewer'),(e,o)=>{
    let w=e.target.clientWidth;
    if(e.clientX===o.x&&e.clientY===o.y)return;
    editPose({2:o.v[2]-(e.clientX-o.x)*105/w,3:o.v[3]+(e.clientY-o.y)*65/w})
 });
 $('viewer').onwheel=e=>{e.preventDefault();editPose({0:interp(draft,at/1000)[0]*Math.exp(clamp(e.deltaY,-140,140)*.0012)})};
 dragSurface($('map'),e=>{
   const b=e.target.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*360-180,z=(e.clientY-b.top)/b.height*185-18;
   editPose({2:Math.atan2(x,Math.max(.5,z))/rad,4:Math.hypot(x,z)/11})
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
   if(place)values.place=place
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
    valid(Number.isFinite(rig.seconds)&&rig.seconds>=2&&rig.seconds<=60&&Array.isArray(rig.keys)&&rig.keys.length>0&&rig.keys.length<=1001);
    let prev=-1;
    for(const k of rig.keys){
       valid(Number.isInteger(k.at)&&k.at>prev&&k.at<=1000);prev=k.at;
       if(k.handles!==undefined)valid(k!==rig.keys.at(-1)&&validHandles(k.handles));
       valid(Array.isArray(k.v)&&k.v.length===7&&k.v.every((v,i)=>Number.isFinite(v)&&limitAxis(v,i)===v))
    }
    const {name,choice,curve,after,seconds}=rig;
    const keys=rig.keys.map(({at,v,handles})=>handles?{at,v:v.slice(),handles:handles.slice()}:{at,v:v.slice()});
    // Version 1 did not flag custom rigs. Infer edits before enabling any
    // automatic re-framing, so an imported operator's path is respected.
    const factory=shotTemplate(i);
    const edited=rig.edited===true||i>=BASE_CAMS||choice!==factory.choice||seconds!==factory.seconds||
      curve!==factory.curve||after!==factory.after||JSON.stringify(keys)!==JSON.stringify(factory.keys);
    const mount=Object.hasOwn(mounts,rig.mount)?rig.mount:'free';
    const trigger=['song','take','pre'].includes(rig.trigger)?rig.trigger:'song';
    const focusDist=Number.isFinite(rig.focusDist)&&rig.focusDist>0&&rig.focusDist<=20?rig.focusDist:null;
    const aperture=Number.isFinite(rig.aperture)&&rig.aperture>=0&&rig.aperture<=12?rig.aperture:null;
    return {name,choice,seconds,curve,after,keys,edited,mount,trigger,park:!!rig.park,preRoll:clamp(+rig.preRoll||.5,.1,5),...(rig.customName===true?{customName:true}:{}),...(focusDist?{focusDist}:{}),...(aperture!=null?{aperture}:{})}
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
 opts=parsed.opts;rigs=parsed.rigs;
 window.ProShow?.drop('palette');
 reindexCameras();remapShowCams();
 makeShow(true);release();rebuildSources();syncControls();$('packs').close();notice('已套用風格')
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
