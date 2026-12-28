'use strict';
// Keep user line choices separate from the shared show profile. Time and text
// identify the line even if a new pacing setting re-cuts the camera track.
const lineOverrides=new Map();
const pvPartNames={
 inkStyle:['合成手法',['side','gleam','peel','slats','print','relay','tide',...spatialChoices.map(x=>x[0])],'原排版|光筆掃字|立體翻頁|交錯百葉|雙色套印|上下句接唱|波紋字浪|'+spatialChoices.map(x=>x[1]).join('|')],
 layout:['排版',pvBank.layouts,'混合排版|單行聚焦|折頁|階梯放大|置中|大字直排|弧線|直排|首字放大|錯行|階梯|換行推進|橫直交錯|主角詞特寫|斜向|詞級分鏡|插隊排字|漢字聚焦|基線變化'],
 enter:['進場',pvBank.enter,'逐字淡入|上升揭幕|收字距|提前聚攏|擦入|左移|縮放|波浪|墨染顯影|右移|描邊填滿|下落揭幕|拉開字距|逐詞砸入|分割合攏|斜擦|翻面|斜切|彈入|快門|落印|展開|骨牌橫翻|百葉開啟|彈簧定位|滾入|虹膜展開|隨機逐字|折入|縱軸翻面'],
 hold:['停留',pvBank.hold,'呼吸|浮動|字距呼吸|漂移|搖曳|緩推|靜止|脈動|波浪|長音放大|心跳|傾斜|橫向波動|慢旋|流動色彩|節拍伸縮'],
 exit:['退場',pvBank.exit,'擦去|下沉|升起|縮小|字距散開|句尾定格|漂散|右移|斜擦|拉遠|摺疊|分離|百葉閉合|虹膜收束|翻轉離場|波浪退出'],
 timing:['進退速度',['fastBoth','fastStart','fastEnd','slowBoth'],'快進快出|快進慢出|慢進快出|慢進慢出'],
 decor:['裝飾',['none'],'無裝飾'],
 treat:['字面效果',['none','underline','italic','bracketsQuote','outline','hardShadow','gradientV'],'純色|底線|斜體|引號|輪廓|硬陰影|漸層']
};
PVVariety.extendLineChoices(pvPartNames);
let editingLine=0,pinnedEditLine=false,lineArtworkDirty=false;
function lineToken(c){const l=track.lines[c.line];return l.time+'|'+l.text}
function applyTextEdit(rec){
 const c=rec.cut,patch=lineOverrides.get(lineToken(c));
 c.inkStyle='auto';c.timing='auto';c.layout=rec.original.layout;c.params=rec.original.params;
 rec.defaults=Object.fromEntries(Object.keys(pvPartNames).map(k=>[k,c[k]]));
 rec.defaults.decor=c.decor?.[0]?.id||'none';
 if(rec.modeLevel!==0){
   const {timing}=track.expression.letters[c.line];
   phraseTiming(c,timing,true);
   rec.defaults.timing=timing
 }
 if(!patch)return;
 for(const [k,[,ids]] of Object.entries(pvPartNames)){
   const id=patch[k];if(!id||!ids.includes(id)||!PVVariety.timedOK(id,c.__esTl))continue;
   if(k==='decor'){
     // Ask the same template for all parameters used by this ornament.
     c.decor=id==='none'?[]:J.previewPlan({...J.defaultProject(),seed:c.seed},'decor',id).cuts[0].decor;
     continue
   }
   const rng=J.rng(c.seed||31);
   if(k==='timing')phraseTiming(c,id,false);
   if(k==='layout'){
     const def=J.LAYOUTS[id],n=Array.from(c.text).length;
     if(!def||def.fits&&!def.fits(n))continue;
     const ctx=letterPlans.get(c);
     if(!ctx?.style)continue;
     try{c.params=def.plan?.(rng,{n,text:c.text,dur:c.dur,W:ctx.W,H:ctx.H},ctx.style)||{}}
     catch(error){console.warn('排版不適用',id,error);continue}
   }
   if(k==='treat'){
     if(!PVVariety.compatible(J.LAYOUTS[c.layout],id))continue;
     c.treatP=J.TREAT[id]?.plan?.(rng,letterPlans.get(c)?.style)||{}
   }
   c[k]=id
 }
 if(!PVVariety.compatible(J.LAYOUTS[c.layout],c.treat)){c.treat='none';c.treatP={}}
}
function switchSheet(text){
 $('cueSheet').hidden=text;$('textSheet').hidden=!text;
 press('shotTab',!text);press('textTab',text);
 if(text)selectLineAt(audio.currentTime,true);
 invalidate()
}
function populateLines(){
 fill($('lineSelect'),authored.map(({cut:c},i)=>[i,(lineOverrides.has(lineToken(c))?'• ':'')+fmt(c.start)+'　'+track.lines[c.line].text]));
 $('lineSelect').value=editingLine
}
function selectLineAt(t,follow=false){
 if(follow)pinnedEditLine=false;
 if(pinnedEditLine)return;
 selectLine(Math.max(0,authored.findLastIndex(r=>r.cut.start<=t+.001)),false)
}
function selectLine(i,jump=true){
 // The hosted clock is read-only. Picking a line pins its editor, not the live picture.
 if(jump&&window.StageHost?.active)pinnedEditLine=true;
 $('lineEditHint').hidden=!pinnedEditLine;
 editingLine=clamp(i,0,authored.length-1);
 const {cut:c,defaults}=authored[editingLine],patch=lineOverrides.get(lineToken(c));
 $('lineSelect').value=editingLine;
 $('prevLine').disabled=!editingLine;$('nextLine').disabled=editingLine===authored.length-1;
 $('resetLine').disabled=!patch;
 print('lineStatus',patch?'本曲已記住':'自動編排');
 for(const [k,[,ids,labels]] of Object.entries(pvPartNames)){
   const picker=$('letter-'+k);
   // Reuse the large lists during playback. Only the fit-dependent groups
   // need a new set of options when advancing to another lyric.
   const n=Array.from(c.text).length;
   const key=k==='layout'?String(n):k==='treat'?String(J.LAYOUTS[c.layout].treat)+'/'+!!c.__esTl:String(!!c.__esTl);
   if(picker.dataset.availability!==key){
     const names=labels.split('|');
     const entries=ids.map((id,j)=>[id,names[j]]).filter(([id])=>{
       if(k==='layout')return !J.LAYOUTS[id].fits||J.LAYOUTS[id].fits(n);
       if(k==='treat'&&!PVVariety.compatible(J.LAYOUTS[c.layout],id))return false;
       return PVVariety.timedOK(id,c.__esTl)
     });
     // A new line length can have exactly the same compatible layouts.
     // Keep the live option nodes (and their localized names) in that case.
     const current=picker.options;
     if(k!=='layout'||current.length!==entries.length+1||current[0].value!==''||
       entries.some(([id],i)=>current[i+1].value!==id))fill(picker,[['','自動'],...entries]);
     picker.dataset.availability=key
   }
   const name=PVLabels[k]?.[defaults[k]]||labels.split('|')[ids.indexOf(defaults[k])];
   picker.options[0].text='自動 · '+(name||'隨段落');
   picker.value=patch?.[k]||''
 }
 if(jump&&!window.StageHost?.active){
   audio.pause();audio.currentTime=mix(c.start,c.end,.48);
   const shot=atShot(audio.currentTime);
   if(shot!==selectedShot)chooseCue(shot,false);
   invalidate()
 }
}
function updateLine(clear=false){
 const r=authored[editingLine],key=lineToken(r.cut),patch={};
 if(!clear)for(const k of Object.keys(pvPartNames)){
    const v=$('letter-'+k).value;if(v)patch[k]=v
 }
 if(Object.keys(patch).length)lineOverrides.set(key,patch);else lineOverrides.delete(key);
 r.modeLevel=null;styleLetter(r,preparedLevel);
 populateLines();selectLine(editingLine,!window.StageHost?.active);
 // Hosted editing never moves the read-only song clock. Refresh the
 // current artwork once, even while playback is paused at the same time.
 lineArtworkDirty=true;invalidate();
 if(!params.has('demo'))try{
   localStorage.setItem(cueKey+'.letters',JSON.stringify([...lineOverrides]))
 }catch{print('lineStatus','僅本次有效')}
}
function previewLine(t){
 const c=$('textSwatch').getContext('2d');
 c.clearRect(0,0,c.canvas.width,c.canvas.height);
 if(!audio.paused&&!pinnedEditLine){
   const i=authored.findLastIndex(r=>r.cut.start<=t);
   if(i>=0&&editingLine!==i)selectLine(i,false)
 }
 if(!opts.lyrics){print('lineStatus','DSK 已關閉');return}
 if(pv.debugLastDrawn()?.layout!=='interlude')blit(c,pvCanvas)
}
function setupLinePanel(){
 if(!authored.length){$('textTab').disabled=true;return}
 if(!params.has('demo'))try{
   for(const [k,v] of JSON.parse(localStorage.getItem(cueKey+'.letters')||'[]'))
     if(v&&typeof v==='object')lineOverrides.set(k,v)
 }catch{lineOverrides.clear()}
 for(const row of authored)row.modeLevel=null;
 preparedLevel=-1;prepareLetters(opts.fx);
 for(const [k,[label]] of Object.entries(pvPartNames)){
    const item=el('label',label),picker=el('select');picker.id='letter-'+k;
    item.append(picker);$('lineControls').append(item);picker.onchange=()=>updateLine()
 }
 populateLines();
 on('textTab',()=>switchSheet(true));on('shotTab',()=>switchSheet(false));
 on('prevLine',()=>selectLine(editingLine-1));on('nextLine',()=>selectLine(editingLine+1));
 on('findLine',()=>selectLineAt(audio.currentTime,true));
 $('lineSelect').onchange=e=>selectLine(+e.target.value);
 on('resetLine',()=>updateLine(true));
 // Audition uses the local audio player, not the read-only hosted clock.
 const hosted=!!window.StageHost?.active;
 $('audition').hidden=hosted;
 $('lineAuditionHint').hidden=!hosted;
 if(!hosted)on('audition',()=>{audio.currentTime=authored[editingLine].cut.start;playSong()})
}
