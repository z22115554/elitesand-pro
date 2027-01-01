'use strict';
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function press(e,on){if(typeof e==='string')e=$(e);if(e.getAttribute('aria-pressed')!==String(on))e.setAttribute('aria-pressed',String(on))}
function print(id,v){
 const node=$(id);
 if(window.StageLocale)return StageLocale.write(node,v);
 if(node.textContent!==v)node.textContent=v
}
function on(id,fn){$(id).onclick=fn}
function fill(select,items){
 select.replaceChildren();for(const [k,v] of items)select.add(new Option(v,k))
}
let msgTimer;
function notice(text){
 clearTimeout(msgTimer);print('msg',text);$('msg').hidden=false;
 msgTimer=setTimeout(()=>$('msg').hidden=true,2600)
}
const fmt=t=>Math.floor(t/60).toString().padStart(2,'0')+':'+Math.floor(t%60).toString().padStart(2,'0');
const liveFieldKeys=['typeStyle','wall','light','showPalette','keyBlend','frequency','fx','roam','atmosphere'];
const paletteChoices=[['auto','依歌曲'],...ProShow.catalog.palette];
const fields=[
 ['style','演出風格',Object.entries(styles).map(([k,s])=>[k,s.title])],
 ['place','舞台場景',Object.entries(places)],
 ['frame','鏡頭偏好',[['auto','自動構圖'],['face','臉部特寫為主'],['bust','半身為主'],['body','全身為主'],['wide','舞台遠景為主']]],
 ['pace','運鏡速度',[[.45,'極慢'],[.72,'慢'],[1,'標準'],[1.36,'快']],true],
 ['rate','切鏡頻率',[[.26,'長鏡'],[.4,'少'],[.64,'標準'],[1,'多']],true],
 ['fx','演出效果',[[0,'簡約'],[1,'自然'],[2,'華麗']],true],
 ['typeStyle','文字 PV',typeChoices],
 ['wall','背景大螢幕',wallChoices],
 ['light','舞台燈光',lightChoices],
 ['showPalette','燈光色票',paletteChoices],
 ['roam','預設機位運鏡',[['auto','每鏡變換'],['fixed','固定路徑']]],
 ['keyBlend','疊影合成',blendChoices],
 ['autoCut','轉場偏好',[['style','依演出風格'],['cut','直接切換'],['mix','交叉淡化'],['wipe','柔邊擦拭'],['dip','經過黑場'],['dve','畫面伸展'],...Object.entries(cameraStingers)]],
 ['frequency','雙重曝光',[['off','關閉'],['rare','偶爾'],['normal','自然'],['often','經常']],true],
 ['atmosphere','舞台氣氛',[['auto','隨段落'],['off','關閉'],['mist','薄霧'],['dust','星塵'],['rays','光束'],['laser','雷射光網'],['laserBreak','暗場綠雷射'],['confetti','彩紙']]],
 ['surface','地板反射',[['venue','依場景'],['dry','霧面'],['soft','微光'],['glass','鏡面']]],
 ['bounce','人物跟隨節拍',[[0,'關閉'],[1,'開啟']],true],
 ['led','兩側小螢幕',[[false,'關閉'],[true,'開啟']],true],
 ['lyrics','歌詞',[[true,'顯示'],[false,'隱藏']],true]
];
const widgets={};
function initFields(){
 for(const [i,[key,title,list,seg]] of fields.entries()){
   const area=el('div',undefined,'field'),lab=el('span',title);
   area.append(lab);
   const input=el(seg?'div':'select');input.id='pref-'+key;input.setAttribute('aria-label',title);
   if(seg){
     input.className='seg';
     for(const [v,label] of list){
       const b=el('button',label);b.onclick=()=>pref(key,v);input.append(b)
     }
     widgets[key]=()=>Array.from(input.children).forEach((b,j)=>press(b,list[j][0]===opts[key]))
   }else{
     fill(input,list);input.onchange=()=>pref(key,input.value);
     widgets[key]=()=>input.value=opts[key]
   }
   area.append(input);$(i<8?'basics':'advanced').append(area)
   if(key==='wall'){
     const row=el('div',undefined,'wallFieldRow');
     const mb=el('button','媒體');mb.type='button';mb.id='basicWallMediaBtn';mb.title='載入大螢幕影片、圖片或攝影機';
     mb.onclick=()=>openWallMediaDialog();
     area.replaceChild(row,input);row.append(input,mb)
     const hint=el('small','目前白境錄音棚不顯示背景大螢幕，選項仍保留供其他舞台。');
     hint.id='pref-wall-hint';hint.hidden=true;area.append(hint);
     widgets[key]=()=>{
       input.value=opts[key];
       const studio=track.world.scene==='studio';
       if(hint.hidden===studio){
         hint.hidden=!studio;
         if(studio)input.setAttribute('aria-describedby',hint.id);
         else input.removeAttribute('aria-describedby')
       }
     }
   }
 }
 window.StagePalettes?.wire();
 const line=el('div',undefined,'slider'),lab=el('label','疊影濃度'),s=el('input'),out=el('output');
 s.type='range';s.min=0;s.max=100;s.id='basicAlpha';lab.htmlFor=s.id;
 s.oninput=()=>{opts.opacity=+s.value;dirty=true;syncControls(true)};
 line.append(lab,s,out);$('pref-frequency').parentElement.after(line);line.style.marginBottom='13px';
 widgets.opacity=()=>{s.value=opts.opacity;out.textContent=opts.opacity+'%'}
}
// Capture the last usable desk only once, even if several choices share
// the same cover. A failed style must not overwrite the old camera bank.
function captureVenue(){
 const before={track,plan,cues,sourceShots,showHasWall,editedStarts,showSeed,liveLook,
   opts:{...opts},rigs,layers,tweaks:{...quickTweaks},bus:{...bus},paths:[...busRig],
   planner:window.ShotPlanner?.snapshot?.(),edits:copy([...cuesByTime]),show:window.ProShow?.checkpoint?.(),
   wall:{...wallFocus},bust:{...rescueBust},pulse:pulseState,
   dispatch:{next:dispatch.next,due:dispatch.due,onAir:dispatch.onAir,returnBust:dispatch.returnBust,releaseLook:dispatch.releaseLook}};
 return ()=>{
   if(session.play){stopPass();if(!stageOutput.verifying)arrange();return}
   const {ftb,manualFtb,fade,blackRun}=bus;
   ({track,plan,cues,sourceShots,showHasWall,editedStarts,showSeed,liveLook,opts,rigs,layers}=before);
   Object.assign(quickTweaks,before.tweaks);Object.assign(dispatch,before.dispatch);
   Object.assign(wallFocus,before.wall);Object.assign(rescueBust,before.bust);pulseState=before.pulse;
   before.show?.();
   Object.assign(bus,before.bus,{ftb,manualFtb,fade,blackRun});
   if(before.planner)window.ShotPlanner?.restore?.(before.planner);
   busRig.clear();for(const [k,v] of before.paths)busRig.set(k,v);
   cuesByTime.clear();for(const [k,v] of before.edits)cuesByTime.set(k,v);
   reindexCameras();rebuildSources();syncMap();arrange();invalidate()
 }
}
function pref(key,v,staging=false){
 // Picking a venue is a live takeover. A later recorded cue must not
 // switch it back, even if the operator picked twice during the return.
 if(key==='place'&&!staging&&typeof session!=='undefined'&&session.play){
   stopPass();
   if(session.play?.stopping){
     session.play.afterStop=()=>{if(!session.play)pref('place',v)};
     return
   }
 }
 if(key==='place'&&!staging&&typeof stageOutput!=='undefined'&&stageOutput.requestVenue?.(v,id=>pref('place',id,true)))return;
 if(key==='place'&&opts.place!==v)window.ProShow?.release();
 if(key==='place'&&wallFocus.active&&v==='studio')toggleWallFocus(false);
 if(['light','wall','typeStyle'].includes(key))window.ProShow?.drop(key);
 if(key==='showPalette')window.ProShow?.drop('palette');
 const lastStyle=activeStylePersonality();
 opts[key]=v;
 // The palette is read on the song clock. Leave live macros and shot timing intact.
 if(key==='showPalette'){syncControls();invalidate();return}
 if(editedStarts&&['rate','style'].includes(key))notice('已保留手動切點，可在專業時間軸按「重排切點」');
 if(liveLook)setMacro(null);
 if(key==='style'){
    const sp=activeStylePersonality();
    const {pace,rate,fx,transition,seconds}=sp;
    Object.assign(opts,{pace,rate,fx,transition:transition==='cut'?'mix':transition,seconds,autoCut:'style',frequency:v==='minimal'?'off':'normal',led:v!=='auto'&&Boolean(sp.forceLed)})
 }
 if(key==='autoCut'&&transitions[v])opts.transition=v;
 if(key==='autoCut'&&v==='style'){
    const transition=styles[opts.style].transition;
    opts.transition=transition==='cut'?'mix':transition; // Cut stays a directing preference, not an AUTO transition type.
 }
 if(['place','rate','style'].includes(key)){
    // Score only the final camera list when a venue changes the auto style.
    const followVenue=key==='place'&&opts.style==='auto';
    makeShow(key==='place',followVenue);
    if(followVenue){
       const style=activeStylePersonality();
       if(style.key!==lastStyle.key){
         // Follow the new venue unless the operator has adjusted this parameter.
         for(const k of ['pace','rate','fx','seconds'])if(opts[k]===lastStyle[k])opts[k]=style[k];
         makeShow();
       }else plan=schedule()
    }
 }
 else {resolveShowWall();plan=schedule();track.options.surface=opts.surface;track.options.bounce=opts.bounce}
 if(key==='place'&&wallFocus.active&&track?.world?.scene!=='studio'){
   busRig.set(wallFocus.ch,buildWallFocusRig(audio.currentTime));invalidate()
 }
 if(bus.mode!=='auto')bus.transition=opts.transition;
 syncControls();invalidate()
}
// Factory styles can have a duration between the manual menu stops. Display
// that existing value without adding another selectable manual preference.
let styleDurationOption=null;
function syncDurationChoice(){
 const select=$('seconds'),value=String(opts.seconds);
 const extra=!switchTimes.includes(opts.seconds)&&Object.values(DEFAULT_DIRECTOR_RULES.profiles).some(p=>p.transitionSec===opts.seconds);
 if(styleDurationOption&&(!extra||styleDurationOption.value!==value)){
   styleDurationOption.remove();styleDurationOption=null
 }
 if(extra&&!styleDurationOption){
   styleDurationOption=el('option',value+' 秒');
   styleDurationOption.value=value;styleDurationOption.disabled=true;select.add(styleDurationOption)
 }
 select.value=value
}
function syncControls(reuseMarks=false){
 window.StagePalettes?.sync();window.StageQualityUI?.sync();
 Object.values(widgets).forEach(fn=>fn());
 for(const id of ['pref-atmosphere','live-atmosphere','q-atmosphere'])LiveLighting.setOptions($(id),track.world.scene);
 paintCues(reuseMarks===true);
 for(const k of liveFieldKeys)$('live-'+k).value=opts[k];
 const studio=track.world.scene==='studio';
 for(const id of ['pref-showPalette','live-showPalette']){
   const select=$(id);
   if(select.disabled!==studio){
     select.disabled=studio;
     select.options[0].text=studio?'白棚固定':paletteChoices[0][1];
   }
   if(studio)select.value='auto';
 }
 $('quickWall').value=opts.wall;
 syncWallControls();
 syncDurationChoice();
 for(const k of ['ledSrc','wallSrc','lyricLayout'])$(k).value=opts[k];
 // The quick KEY strip edits the selected key, not necessarily KEY 1.
 const key=layers.index<4?layers.index:0,layer=layers.fx[key];
 $('keySrc').value=key===0?(bus.mode==='auto'&&bus.autoKey>0?bus.autoSrc:opts.keySrc):layer.src;
 const alpha=key?layer.alpha:opts.opacity;
 $('opacity').value=alpha;print('alpha',Math.round(alpha)+'%');
 press('led',opts.led);press('dsk',opts.lyrics);
 print('stageText',track.stageName);print('shots',plan.length+' 鏡');
 print('bpm',track.audio.bpm+' BPM');
 if(typeof window.syncBasicOneClick==='function')window.syncBasicOneClick();
 if(initDone&&!params.has("demo")&&!session.play&&!window.VenueChange?.staging)return persist()
}
function changeView(name){
 const changedMode=view!==name;
 if(changedMode&&name==='basic')window.ShowConsole?.toggle(false);
 view=name;
 if(initDone){
    // KEY clearance and crossfade checks must use the same timing as playback.
    if(changedMode){
       if(session.capture)finishPass();
       // The same take and marks stay on air when switching control surfaces.
       paintCues(true)
    }
    const u=new URL(location);
    if(view==='basic')u.searchParams.delete('mode');else u.searchParams.set('mode','pro');
    for(const k of ['manual','mix','key','at','demo','score','edit','timeline'])u.searchParams.delete(k);
    try{history.replaceState(null,'',u)}catch{}
 }document.body.dataset.mode=view;
 press('basic',view==='basic');press('pro',view==='pro');
 print('tally',view==='basic'?'演出預覽':'PGM');
 invalidate()
}
function camLabel(i){return 'CAM '+(i+1)+'　'+rigs[i].name}
let lastReadout=-Infinity;
function updateReadout(t,urgent=false){
 if(program60){
   const now=nowSec();
   if(!urgent&&!bus.run&&!bus.level&&!layerMoving&&now-lastReadout<.045){
     countProgramFrame(now);timelineMonitor(t);return
   }
   lastReadout=now
 }
 window.ShowConsole?.refresh(t);window.StageQualityUI?.sync();
 scoreMonitor(t);
 timelineMonitor(t);
 if(bus.mode==='auto'&&layers.index===0&&layers.fx[0].src!=='media')$('keySrc').value=bus.autoKey>0?bus.autoSrc:opts.keySrc;
 const v=bus.direction===1?bus.level:1-bus.level;
 $('mode').value=bus.mode;
 const f= Math.round(bus.level*100)+'%';
 $('handle').style.top=(100-v*100)+'%';$('bar').value=Math.round(v*1000);
 $('bar').setAttribute('aria-valuetext',f);print('percent',f);
 const talk=window.TalkCamera?.active;
 if(wallFocus.restore&&!bus.run){
   const r=wallFocus.restore;wallFocus.restore=null;
   if(r.rig)busRig.set(r.ch,r.rig);else busRig.delete(r.ch)
 }
 if(wallFocus.active&&(bus.mode==='auto'||bus.locked||talk||rescueBust.active||(!bus.run&&bus.pg!==wallFocus.ch))){
   const prev=wallFocus.prev;
   wallFocus.active=false;wallFocus.prev=null;wallFocus.ch=-1;
   if(prev&&bus.mode!=='auto'){
     if(prev.rig)busRig.set(prev.targetCh,prev.rig);else busRig.delete(prev.targetCh)
   }
 }
 const special=bus.ftb?'黑場':bus.frozen?'定格':window.StageHost?.lyricsHidden?'歌詞已緊急隱藏':talk?(window.TalkCamera.away!=='off'?'角色已退場':'聊天模式'):wallFocus.active?'大螢幕特寫':rescueBust.active?'固定半身（救場）':bus.locked?'鎖定':bus.key||bus.autoKey>0?'雙重曝光':bus.level>0?(bus.transition==='glyph'?'字形轉場':transitions[bus.transition]||bus.transition.toUpperCase())+' '+f:'';
 const auto=bus.mode==='auto'&&!bus.locked;
 print('activity',special||(auto?(audio.paused?'自動導播':'自動導播中'):bus.mode==='assist'?'半自動':'手動控制'));
 print('pvName',camLabel(bus.pv));
 const s=plan[atShot(t)],info=view==='basic'&&auto;
 const pvLabel=opts.lyrics&&frameLook?.active?typeChoices.find(([k])=>k===frameLook.type)?.[1]:'';
 const summary=info?[sectionName[s.section],s.rig.take?moodLabels[s.feel.mood]:'',motionLabel(s.rig),pvLabel].filter(Boolean).join(' · '):'';
 print('cueName',view==='basic'&&special==='聊天模式'?(liveLook?.[0]||''):
   (liveLook?liveLook[0]+' · ':'')+(special||summary||(auto?'下一鏡　'+rigs[bus.pv].name:'手動切換')));
 print('resume',auto?(audio.paused?'開始自動演出':'暫停演出'):'恢復自動導播');
 print('tryKey',bus.key?'結束雙重曝光':'試看雙重曝光');
 press('key1',bus.key||bus.autoKey>0);press('macro',bus.key||bus.autoKey>0);press('tryKey',bus.key);
 press('freeze',bus.frozen);press('ftb',bus.ftb);press('lock',bus.locked);
 if($('wallFocusBtn'))press('wallFocusBtn',wallFocus.active);
 if($('wmFocusBtn'))press('wmFocusBtn',wallFocus.active);
 press('autoBack',auto);press('take',!!bus.run);
 $('cut').disabled=$('take').disabled=!!bus.run;
 for(const btn of $('fx').children)press(btn,btn.dataset.type===bus.transition);
 for(const id of channels){
    const tally=bus.pg===id&&bus.pv===id?'PGM/PVW':bus.pg===id?'PGM':bus.pv===id?'PVW':'';
    const cam=$('cam'+id);
    const color=bus.pg===id?'PGM':bus.pv===id?'PVW':'',badge=cam.lastChild.lastChild;
    if(cam.dataset.tally!==color)cam.dataset.tally=color;
    if(badge.textContent!==tally)badge.textContent=tally;
    press('pg'+id,bus.pg===id);press('pv'+id,bus.pv===id)
 }
 if(view==='pro')FlyDesk.update();
 if(seekPreview==null)paintPosition(audio.currentTime);
 updateDispatch(t);
 updateLayerTally();
 if(talk)print('pgName',window.TalkCamera.away!=='off'?'舞台空景':({waist:'腰上',chest:'胸上',close:'特寫',face:'臉部特寫'})[window.TalkCamera.settings.frame]);
 if(extMonitors.pvw||extMonitors.mv)syncMonitorNames();
 if(session.capture)takeTally();
 if((!program60||view==='basic')&&typeof window.syncBasicOneClick==='function')window.syncBasicOneClick()
}
function renameCameras(){
 for(const i of channels){
  const cam=$('cam'+i);cam.lastChild.children[1].textContent=rigs[i].name;
  cam.title='預備 '+camLabel(i);
  $('pg'+i).title='預覽 · Shift 直切 '+camLabel(i);$('pv'+i).title=cam.title
 }
 for(const id of ['editCam','keySrc','ledSrc','wallSrc'])fill($(id),channels.map(i=>[i,camLabel(i)]))
}
function rebuildSources(){
 smallFeeds.length=0;$('sources').replaceChildren();
 for(const b of document.querySelectorAll('#busPg button,#busPv button'))b.remove();
 for(const i of channels){
    const b=el('button',undefined,'cam'),name=el('span'),c=el('canvas');
    c.width=384;c.height=216;smallFeeds.push(c.getContext('2d'));
    b.id='cam'+i;const label=el('b','CAM '+(i+1));label.dataset.i=i+1;
    name.append(label,el('em'),el('i'));b.append(c,name);$('sources').append(b);
    b.onclick=e=>assignCamera(!e.shiftKey,i);
    for(const prev of [false,true]){
       const button=el('button',String(i+1));button.id=(prev?'pv':'pg')+i;
       button.onclick=e=>assignCamera(!e.shiftKey,i);
       $(prev?'busPv':'busPg').append(button)
    }
 }
 renameCameras();refreshCamBank();if(initDone){syncRigFields();readLayer();if(typeof rebuildExternalMultiview==='function')rebuildExternalMultiview()}
}
 const wallFocus={active:false,ch:-1,prev:null,restore:null};
 function remapWallFocus(i,move){
   const {prev,restore}=wallFocus;
   // A return dissolve can still own a temporary rig after the button is off.
   if(restore){
     if(restore.ch===i){
       if(bus.pg===i&&bus.run)[bus.pg,bus.pv]=[bus.pv,bus.pg];
       wallFocus.restore=null
     }else restore.ch=move(restore.ch)
   }
   if(!prev)return;
   if(wallFocus.ch===i){
     // Cancel the take into the deleted slot, or cut back to the surviving original.
     if(bus.pg===i){bus.pg=prev.pg;bus.pv=prev.pv}
     bus.run=null;bus.level=0;bus.mode=prev.mode;bus.transition=prev.transition;
     wallFocus.active=false;wallFocus.prev=null;wallFocus.ch=-1;
     return
   }
   wallFocus.ch=prev.targetCh=move(prev.targetCh);
   prev.pg=move(prev.pg,wallFocus.ch===0?1:0);
   prev.pv=move(prev.pv,prev.pg===0?1:0)
 }
 function buildWallFocusRig(t){
   const wp=typeof stageProfile==='function'?stageProfile().wallPos:{y:3.1,z:-4.6};
   const s=wp.s||1,ty=wp.y,tz=wp.z+.35,d=8.3,h=6.25*s;
   return {
     name:'大螢幕特寫',choice:'wallFocus',emptyStage:true,stationary:true,
     target:[0,ty,tz],seconds:18,curve:'smooth',after:'ping',
     clock:{u:0,dir:1,at:t},
     keys:[
       {at:0,v:[h,ty,-1.5,-.8,d,0,0]},
       {at:500,v:[h*.98,ty,0,-.5,d-.2,0,0]},
       {at:1000,v:[h,ty,1.5,-.8,d,0,0]}
     ],
     edited:false
   }
 }
 function toggleWallFocus(force){
   const next=typeof force==='boolean'?force:!wallFocus.active;
   if(next){
     if(track?.world?.scene==='studio'){notice('白棚場景沒有背景大螢幕');return false}
     if(bus.run){notice('混合中，請先完成轉場或退回 0%');return wallFocus.active}
     window.TalkCamera?.cancel();
     if(rescueBust.active)toggleRescueBust(false);
     const t=audio.currentTime||0;
     const targetCh=(bus.pg+1)%channels.length;
     wallFocus.prev={mode:bus.mode,pg:bus.pg,pv:bus.pv,transition:bus.transition,targetCh,rig:busRig.get(targetCh)||null};
     wallFocus.restore=null;
     takeover('manual',false);
     if(typeof layers!=='undefined'&&!layers.next[0]){layers.next.fill(false);layers.next[0]=true}
     busRig.set(targetCh,buildWallFocusRig(t));
     bus.pv=targetCh;bus.transition='mix';
     bus.run={start:nowSec(),from:0,duration:.55};
     wallFocus.active=true;wallFocus.ch=targetCh;
     dirty=true;syncWallControls();invalidate();return true
   }
   if(!wallFocus.active)return false;
   const prev=wallFocus.prev;
   wallFocus.active=false;wallFocus.prev=null;wallFocus.ch=-1;
   if(!prev||prev.mode==='auto'){
     if(prev){if(prev.rig)busRig.set(prev.targetCh,prev.rig);else busRig.delete(prev.targetCh)}
     release()
   }else{
     wallFocus.restore={ch:prev.targetCh,rig:prev.rig};
     if(!bus.run){
       if(typeof layers!=='undefined'&&!layers.next[0]){layers.next.fill(false);layers.next[0]=true}
       bus.pv=channels.includes(prev.pg)&&prev.pg!==bus.pg?prev.pg:(bus.pg===0?1:0);bus.transition='mix';
       bus.run={start:nowSec(),from:0,duration:.55}
     }
   }
   dirty=true;syncWallControls();invalidate();return false
 }
 function syncWallControls(){
   const studio=track?.world?.scene==='studio';
   for(const id of ['wallFocusBtn','wmFocusBtn']){
     const b=$(id);if(!b)continue;
     b.disabled=studio;press(b,wallFocus.active&&!studio)
   }
   const wm=$('wallMediaDialog');
   if(!wm)return;
   for(const b of $('wmModeSeg').children)press(b,b.dataset.wallMode===opts.wall);
   const wmState=window.StageWallMedia?.getState?.();
   const fit=wmState?.fit||'cover',pct=Math.round((wmState?.brightness??1)*100);
   for(const b of $('wmFitSeg').children)press(b,b.dataset.wallFit===fit);
   $('wmBrightness').value=pct;print('wmBrightnessOut',pct+'%');
   if($('wmMediaHint'))$('wmMediaHint').hidden=!!wmState?.ready;
   if($('wallMediaBtn'))press('wallMediaBtn',opts.wall==='media'||opts.wall==='imag'||!!wmState?.ready)
 }
 function openWallMediaDialog(){
   const dlg=$('wallMediaDialog');if(!dlg)return;
   window.DeskMedia?.mount($('wallMediaMount'),5);
   syncWallControls();
   if(!dlg.open)dlg.showModal()
 }
 function initWallMedia(){
   if($('wallFocusBtn'))on('wallFocusBtn',()=>toggleWallFocus());
   if($('wmFocusBtn'))on('wmFocusBtn',()=>toggleWallFocus());
   if($('wallMediaBtn'))on('wallMediaBtn',openWallMediaDialog);
   if($('wmModeSeg'))for(const b of $('wmModeSeg').children){
     b.onclick=()=>{pref('wall',b.dataset.wallMode);syncWallControls()}
   }
   if($('wmFitSeg'))for(const b of $('wmFitSeg').children){
     b.onclick=()=>{window.StageWallMedia?.setFit(b.dataset.wallFit);syncWallControls()}
   }
   if($('wmBrightness'))$('wmBrightness').oninput=e=>{
     window.StageWallMedia?.setBrightness(+e.target.value/100);
     print('wmBrightnessOut',Math.round(+e.target.value)+'%')
   };
   window.addEventListener('deskmediachange',e=>{
     if(e.detail?.index!==5)return;
     if(e.detail.ready&&opts.wall!=='media')pref('wall','media');
     else if(!e.detail.ready&&opts.wall==='media')pref('wall','auto');
     syncWallControls()
   });
   window.WallFocus={toggle:toggleWallFocus,get active(){return wallFocus.active}}
 }
 function initPanel(){
 rebuildSources();
 initWallMedia();
 fill($('quickWall'),wallChoices.map(([k,label])=>[k,'大螢幕 · '+label]));
 $('quickWall').onchange=e=>pref('wall',e.target.value);
 fill($('seconds'),switchTimes.map(s=>[s,s+' 秒']));
 const rack=$('fx'),bank=$('fxBank');
 const motionKeys={venueZoom:'ZOOM',venueBeam:'BEAM',venueLed:'LED',venueCrowd:'FANS',slash:'SLASH'};
 function showBank(value){
   bank.value=rack.dataset.bank=value;
   for(const b of rack.children)b.hidden=!!motionKeys[b.dataset.type] !== (value==='motion')
 }
 bank.onchange=()=>showBank(bank.value);
 for(const [k,v] of Object.entries({...transitions,glyph:'字形'})){
   const b=el('button',motionKeys[k]||v);b.dataset.type=k;
   if(motionKeys[k]){
     b.title=v;b.setAttribute('aria-label',v);
     b.onpointerenter=b.onfocus=()=>window.StageStinger?.prepare(k)
   }
   b.onclick=()=>{
     if(bus.run)return;
     showBank(motionKeys[k]?'motion':'basic');
     if(motionKeys[k])window.StageStinger?.prepare(k);
     // As with a glyph, arm the live switcher without rewriting every
     // automatic cut for the rest of the song.
     if(k==='glyph'||motionKeys[k]){
       if(bus.mode==='auto')takeover();
       bus.transition=k;invalidate();return
     }
     bus.transition=opts.transition=opts.autoCut=k;plan=schedule();syncControls();dirty=true
   };rack.append(b)
 }
 showBank(motionKeys[bus.transition]?'motion':'basic');
 $('seconds').onchange=()=>{opts.seconds=+$('seconds').value;plan=schedule();syncControls();dirty=true};
 $('mode').onchange=e=>{
    const mode=e.target.value;
    if(mode==='auto'){window.ProShow?.release();release()}
    else{takeover(mode);if(mode==='assist'&&bus.level===0)bus.pv=planNext(audio.currentTime)}
 };
 $('bar').oninput=e=>{const n=+e.target.value/1000;setManualLevel(bus.direction===1?n:1-n)};
 on('third',()=>setManualLevel(1/3));on('zero',()=>setManualLevel(0));
 on('cut',()=>take(false));on('take',()=>take(true));on('autoBack',returnControl);
 on('tryKey',()=>{if(bus.key)release();else keyMacro();plan=schedule();syncControls()});
 on('lock',()=>{
    if(bus.locked){release();return}
    takeover();bus.locked=true;dirty=true
 });
 on('ftb',()=>toggleBlack(true));on('freeze',()=>{bus.frozen=!bus.frozen;dirty=true});
 on('key1',()=>{
    const idx=layers.index<4?layers.index:0;
    const cur=opacityOf(idx);
    setLayer(idx,cur>=.5?0:1);readLayer()
 });
 // Observe the operator's choice after the FTB handler. Keep the last complete
 // program during recovery; a queued fade is not confirmation of a black frame.
 $('ftb').addEventListener('click',()=>{
   if(!bus.ftb||!stageOutput.holding())return;
   notice(gl.isContextLost()
     ?'舞台繪圖中斷，淡黑尚未送出。需要立即遮住畫面時，請在 OBS 手動切換場景。'
     :'舞台暫停更新，淡黑尚未送出。需要立即遮住畫面時，請在 OBS 手動切換場景。')
 });
 on('dsk',()=>pref('lyrics',!opts.lyrics));on('led',()=>pref('led',!opts.led));
 $('opacity').oninput=e=>{
    const v=+e.target.value,idx=layers.index<4?layers.index:0;
    if(idx===0){opts.opacity=v;layers.fx[0].alpha=v;syncControls(true)}
    else {layers.fx[idx].alpha=v;print('alpha',Math.round(v)+'%');if($('ly-alpha'))$('ly-alpha').value=v}
    dirty=true
 };
 for(const id of ['keySrc','ledSrc','lyricLayout'])$(id).onchange=e=>{
    if(id==='keySrc'){
      const idx=layers.index<4?layers.index:0,val=e.target.value;
      if(idx===0){opts.keySrc=+val;if(bus.autoKey>0){takeover('manual',false);bus.key=true}plan=schedule()}
      else {
        window.DeskMedia?.preferLayerSource?.(idx,val,channels,hasStill);
        layers.fx[idx].src=isNaN(+val)?val:+val
      }
      readLayer();dirty=true;return
    }
    opts[id]=id==='lyricLayout'?e.target.value:+e.target.value;
    syncControls();dirty=true
 };
 on('macro',()=>{keyMacro();plan=schedule();syncControls()});
 on('basic',()=>changeView('basic'));on('pro',()=>changeView('pro'));
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 on('reset',()=>{
   if(typeof stageOutput==='undefined'||!stageOutput.requestVenue?.(baseline.place,resetDesk,{force:true}))resetDesk()
 });
 function resetDesk(){
   window.ProShow?.release();
   setMacro(null);opts={...baseline};
   if(typeof quickTweaks!=='undefined'){quickTweaks.steady=false;quickTweaks.moreSinger=false;quickTweaks.lessFx=false}
   if(typeof rescueBust!=='undefined'){rescueBust.active=false;rescueBust.rig=null}
   wallFocus.active=false;wallFocus.prev=null;wallFocus.restore=null;wallFocus.ch=-1;
   if(typeof pulseState!=='undefined')pulseState=pulseChoice('auto');
   // Reset explicitly releases FTB after the venue curtain has closed.
   Object.assign(bus,{ftb:false,fade:0,blackRun:null,manualFtb:false});
   makeShow(true);release();syncControls()
 }
 on('resume',()=>{
   if(window.StageHost?.active){
     if(!deskHasSong()||bus.mode==='auto'&&!bus.locked)return playPause();
     setMacro(null);release();if(bus.ftb)toggleBlack();
     return
   }
   setMacro(null);
   if(bus.mode==='auto'&&!audio.paused&&!bus.locked)audio.pause();
   else {release();if(bus.ftb)toggleBlack();playSong()}
 });
}
function drawWave(){
 const wave=$('wave'),c=wave.getContext('2d');
 wave.width=1600;wave.height=76;
 const {energy}=track.audio;
 for(let i=0;i<400;i++){
   const u=i/400,j=Math.floor(u*energy.length),n=Math.max(1,Math.floor(energy.length/400));
   let v=0;for(let k=0;k<n;k++)v+=energy[j+k]||0;
   let h=3+v/n*.251;
   c.fillStyle=track.hooks.some(q=>u*track.meta.duration>=q.start&&u*track.meta.duration<q.end)?'#cca44a':'#87847a';
   c.fillRect(4*i,38-h*.5,2.8,h)
 }
}
function playSong(){audio.play().catch(e=>{if(e.name!=='AbortError')notice('無法播放音檔，請換一首歌曲')})}
// Only deliberate operator commands may cross into the main player. Local
// audition, replay and editor calls to playSong() must never start a live song.
let deskSending=false,seekPreview=null;
function paintPosition(t){
 print('now',fmt(t));
 if(seekPreview==null)$('seek').value=t;
 $('played').style.width=100*clamp(t/track.meta.duration)+'%'
}
function deskHasSong(){
 return window.StageHost?.hasTrack??(track?.meta?.id!=='standby')
}
function paintPlayer(){
 const hosted=window.StageHost?.active,hasSong=deskHasSong();
 const action=!hasSong?'選歌':audio.paused?'播放':'暫停';
 print('play',action);
 $('play').setAttribute('aria-label',action);
 if(hosted){
   const placeholder=hasSong?'已選歌':'尚未選歌';
   const song=(hasSong&&track?.meta?.title)||(window.StageLocale?.t(placeholder)??placeholder);
   print('hostSong',song);$('hostSong').title=song;
   $('hostSong').hidden=false;
   $('hostIdle').hidden=hasSong;
   $('openSong').hidden=!hasSong;
   $('play').title=hasSong?action+'目前歌曲':'前往聲嶼主控台選歌';
   for(const node of document.querySelectorAll('#transport .times,#transport .timeline,#bpm,#shots'))node.hidden=!hasSong;
   for(const id of ['play','openSong','basicPrimaryPlay','resume']){
     if($(id))$(id).disabled=deskSending
   }
 }
 window.syncBasicOneClick?.()
}
async function deskCommand(action,seconds){
 if(deskSending)return false;
 const host=window.StageHost;
 if(!host?.transport){notice('未連接聲嶼主控台，請重新啟動導播台。');return}
 deskSending=true;paintPlayer();
 try{
   const result=await host.transport(action,seconds);
   if(!result?.ok)notice(result?.error||'主控台未回應，請再試一次。')
   return !!result?.ok
 }catch{notice('無法連接聲嶼主控台，請重新開啟導播台。')}
 finally{deskSending=false;paintPlayer()}
}
function playPause(){
 if(window.StageHost?.active)return deskCommand(!deskHasSong()?'select':audio.paused?'play':'pause');
 if(!deskHasSong())return $('openSong').click();
 if(audio.paused)playSong();else audio.pause()
}
function fullscreen(){if(!document.fullscreenElement&&window.DeskMedia?.hasPage())return DeskMedia.fullscreen();if(document.fullscreenElement)document.exitFullscreen();else $('pg').requestFullscreen().catch(()=>notice('這個瀏覽器不支援全螢幕'))}
// Preview only the ruler during a drag. The main player remains the sole
// clock for the live programme until the operator releases the slider.
function bindHostSeek(slider){
 let dragging=false,pending=false,expiry;
 function reset(){
   dragging=pending=false;clearTimeout(expiry);seekPreview=null;
   paintPosition(audio.currentTime)
 }
 function preview(){
   seekPreview=+slider.value;
   paintPosition(seekPreview)
 }
 slider.onpointerdown=e=>{
   if(e.button!==0||deskSending||!deskHasSong()){e.preventDefault();return}
   clearTimeout(expiry);dragging=true;pending=false;preview()
 };
 slider.oninput=preview;
 slider.onchange=async()=>{
   dragging=false;
   if(!deskHasSong()||deskSending){reset();return}
   preview();pending=true;
   const ok=await deskCommand('seek',seekPreview);
   if(!pending)return;
   // A host acknowledgement can precede its next clock packet.
   if(!ok||Math.abs(audio.currentTime-seekPreview)<.4)reset();
   else expiry=setTimeout(reset,1200)
 };
 slider.onpointerup=()=>{if(dragging)setTimeout(()=>{if(dragging)reset()},0)};
 slider.onpointercancel=reset;
 addEventListener('blur',()=>{if(dragging)reset()});
 addEventListener('stage-track-change',reset);
 audio.onseeked=()=>{
   if(pending&&Math.abs(audio.currentTime-seekPreview)<.4)reset();
   window.TalkCamera?.clock('seeked');invalidate()
 }
}
function initPlayer(){
 const D=track.meta.duration;
 print('duration',fmt(D));$('seek').max=D;
 function seek(t){window.TalkCamera?.clock('seeking',t);audio.currentTime=t;invalidate()}
 $('seek').oninput=e=>seek(+e.target.value);
 audio.onseeking=()=>window.TalkCamera?.clock('seeking');
 audio.onseeked=()=>{window.TalkCamera?.clock('seeked');invalidate()};
 audio.onended=()=>{globalThis.ShotPlanner?.end();window.TalkCamera?.clock('ended');dirty=true};
 on('play',playPause);on('pg',playPause);on('restart',()=>seek(0));
 on('full',fullscreen);on('hook',()=>{
    const next=track.hooks.find(h=>h.start>audio.currentTime+.65)||track.hooks[0];
    if(next){seek(Math.max(0,next.start-.26));playSong()}
 });
 $('hook').disabled=!track.hooks.length;
 audio.onplay=audio.onpause=()=>{
   if(!audio.paused)globalThis.ShotPlanner?.replay(audio.currentTime);
   window.TalkCamera?.clock(audio.paused?'pause':'play');
   paintPlayer();dirty=true
 };
 audio.volume=.64;
 $('volume').oninput=e=>{audio.volume=+e.target.value/100;audio.muted=false};
 audio.onvolumechange=()=>{press('mute',audio.muted||!audio.volume);$('mute').title=audio.muted?'取消靜音':'靜音'};
 on('mute',()=>{if(audio.volume===0){audio.volume=.64;$('volume').value=64;audio.muted=false}else audio.muted=!audio.muted});
 audio.onerror=()=>fail('找不到本機音檔，請切換歌曲或載入新歌');
 audio.onloadedmetadata=()=>{if(+params.get('at')>0)audio.currentTime=clamp(+params.get('at'),0,D-.1)};
 if(!window.StageHost?.active){
   if(track.meta.url||track.meta.filename)audio.src=track.meta.url||'../../../downloads/'+encodeURIComponent(track.meta.filename);
   else paintPlayer()
 }else {
   for(const id of ['library','restart','mute','volume','hook','cuePlay','cueSeek'])$(id).hidden=true;
   bindHostSeek($('seek'));
   $('seek').title='點選或拖曳波形，放開後同步跳轉';
   window.addEventListener('stage-track-change',paintPlayer);
   window.addEventListener('stage-language-change',paintPlayer);
   paintPlayer();
   $('pg').onclick=null;
   $('pg').style.cursor='default';
   $('pg').title='播放進度由聲嶼控台同步'
 }
 drawWave();
 // Pointer-operated switches must not steal the next CUT shortcut.
 addEventListener('click',e=>{
   if(e.detail>0&&!document.querySelector('dialog[open]'))e.target.closest('button')?.blur()
 });
 initControl()
}
let lastTick=-1,lastPaused;
// Keep phase across refresh rates. Reset after an idle/background gap,
// never queue a burst of missed pictures or clear a pending input early.
function makeFrameGate(hz){
 let next=null;
 return ms=>{
   const period=1000/hz();
   if(next!==null&&ms+.65<next)return false;
   next=(next===null||ms-next>=period?ms:next)+period;
   return true
 }
}
const programDue=makeFrameGate(()=>globalThis.StageQuality?.state.fps||60);
function scheduleStageLoop(){
 if(program60&&window.ObsSync?.requestProgramFrame?.(loop))return;
 requestAnimationFrame(loop)
}
function loop(stamp=performance.now(),retry=false){
 if(program60&&(document.hidden||(!retry&&!programDue(stamp)))){
   scheduleStageLoop();return
 }
 const now=nowSec();
 if(!retry&&typeof window.PerformerSource!=='undefined')window.PerformerSource.tick(now);
 const change=window.VenueChange;
 if(stageOutput.holding()||change?.between){
   if(change?.active){
     try{
       if(change.hold(pg)){
         window.ObsSync?.recordPerfFrame((nowSec()-now)*1000);
         window.ObsSync?.broadcast(false)
       }
     }catch(error){stageOutput.failed('render-failed',error)}
   }
   scheduleStageLoop();return
 }
 if(!document.hidden&&(change?.active||dirty||bus.run||bus.blackRun||layerBusy()||(!audio.paused||window.DeskMedia?.busy(FlyDesk.state.interlude)||window.TalkCamera?.animating||window.StageCutaway?.moving||window.StageCutaway?.mixing)&&(program60||now-lastTick>=1/32))){
   if(program60&&globalThis.StageQuality?.busy(gl,now)){
     if(!retry&&window.ObsSync?.retryProgramFrame?.(loop,stamp))return;
     scheduleStageLoop();return
   }
   const urgent=program60&&(audio.paused!==lastPaused||monitors.ui||bus.run||bus.blackRun||layerMoving||thumbTime<0);
   if(program60){monitors.ui=false;if(view!=='pro')thumbTime=now}
   const previousPG=bus.pg,previousPV=bus.pv;
   lastPaused=audio.paused;
   dirty=false;lastTick=now;
   const t=audio.currentTime;
   if(window.StageHost?.active&&!window.StageHost.explicitEnded)window.TalkCamera?.sample(t);
   window.ProShow?.tick(t);
   const preview=audio.paused&&t===0&&!window.ProShow?.active&&!plan[0].cueEdit?.show?Math.min(2.6,track.meta.duration*.28,plan[0].end*.46):t;
   tickBus(now);tickLayers(now);follow(preview);dispatchTick(preview);setReplay(t);recordFrame(t);
   try{
     preflightNext(preview,now);
     if(redraw(preview,now)===false){
       // A pending GPU probe consumes its own frame. Keep sending only the
       // animated cover until the next full programme render succeeds.
       if(change?.hold(pg)){
         window.ObsSync?.recordPerfFrame((nowSec()-now)*1000);
         window.ObsSync?.broadcast(false)
       }
       scheduleStageLoop();return
     }
   }catch(error){
     stageOutput.failed('render-failed',error);scheduleStageLoop();return
   }
   if(program60)globalThis.StageQuality?.sent(gl,now);
   const renderMs=(nowSec()-now)*1000;
   dispatch.ms=renderMs;
   if(typeof window.ObsSync!=='undefined'){
     window.ObsSync.recordPerfFrame(renderMs);
     window.ObsSync.broadcast(false);
   }
   updateReadout(t,urgent||bus.pg!==previousPG||bus.pv!==previousPV);
   if(change?.active)change.presented()
 }else if(program60)idleMonitor(now);
 tickEditor(now);
 scheduleStageLoop()
}
(async()=>{
 if(params.get('host')==='1'&&!window.StageHost?.active)throw Error('請從聲嶼控台啟動導播台。');
 if(window.StageHost?.active){
   document.body.dataset.host='on';
   on('openSong',()=>deskCommand('select'));
 }else{
   print('openSong','載入新歌');$('openSong').title='載入本機音檔與歌詞';
   on('openSong',()=>{const u=new URL(location);u.searchParams.delete('id');u.searchParams.delete('at');u.searchParams.set('open','1');location.assign(u)});
 }
 await window.StageLibrary?.init();
 if(!params.has('demo'))restoreConfig();
 loadSignature();
 const requestedPlace=canonicalStagePlace(params.get('place'));
 if(requestedPlace)opts.place=requestedPlace;
 if(window.StageHost?.active){
    // Read only the selected model while awaiting the host. The initial
    // arrangement still owns retries, errors and any song-selected venue.
    if(StageMesh.pending(opts.place))StageMesh.load(opts.place).catch(()=>{});
    window.addEventListener('stage-reload',()=>StageMesh.hintNext(opts.place),{once:true});
    songSource=await window.StageHost.source();
    if(window.StageGpu?.manualBlackHandoff?.(true))Object.assign(bus,{manualFtb:true,ftb:true,fade:1,blackRun:null})
 }else if(params.has('open')){
    track=await loadLocal();songSource=track.source
 }else if(typeof input!=='undefined'&&input?.audio){
    songSource={meta:input.meta,lyrics:input.lyrics,beatmap:input.audio}
 }else songSource=stageStandbySource();
 // Let the host's opening wipe link while we build the venue. TalkCamera
 // still owns the transition, including its start time and any later edits.
 if(window.StageStinger&&(typeof quickTweaks==='undefined'||!quickTweaks.lessFx)){
   if(program60&&window.TalkCamera?.settings?.auto)window.StageStinger?.prepare(window.TalkCamera.settings.transition);
   window.StageStinger?.prepareVenues?.()
 }
 initPulseSource();
 globalThis.ShotPlanner?.open();
 makeShow(false,true);
 if(opts.style==='auto'&&typeof activeStylePersonality==='function'){
   const sp=activeStylePersonality();
   Object.assign(opts,{pace:sp.pace,rate:sp.rate,fx:sp.fx,seconds:sp.seconds});
   makeShow(false,true);
 }
 loadScore();restoreShots();plan=schedule();if(!track.musicOnly)await mountPV();await init();
 if(typeof window.PerformerSource!=='undefined')window.PerformerSource.initDefaultFromPlayer();
 document.title=track.meta.title+' · 聲嶼 Live Stage 導播台';
 initFields();initPanel();initEditor();initScore();initPlayer();initDispatch();initLayers();initTakes();FlyDesk.init();
 on('reroll',rerollShow);
 initPulseUI();
 initTimeline();
 window.ShowConsole?.init();
 if(typeof window.initBasicOneClick==='function')window.initBasicOneClick();
 changeView(view);syncControls();
 if(params.get('mix')==='33'){
    bus.transition='mix';setManualLevel(1/3)
 }
 if(params.has('key')){keyMacro();plan=schedule();syncControls()}
 if(view==='pro'&&params.get('manual')==='1')takeover();
 await window.StageControls?.settled?.();
 $('load').hidden=true;initDone=true;
 if(typeof window.ObsSync!=='undefined')window.ObsSync.init();
 window.TalkCamera?.start();
 loop();window.ready=true;window.dispatchEvent(new Event('stage-ready'));
 if(params.has('edit')&&view==='pro'){
   const id=Number(params.get('edit'))-1;
   setEditCam(channels.includes(id)?id:bus.pv);$('editor').showModal()
 }else if((params.has('score')||params.has('timeline'))&&view==='pro'){
   const show=()=>{if(params.has('timeline'))$('timeline').click();else{$('score').click();chooseCue(atShot(audio.currentTime),false)}};
   if(audio.readyState>=1)show();else audio.addEventListener('loadedmetadata',show,{once:true})
 }
})().catch(e=>{console.error(e);fail(e.message)})
