'use strict';
// Store the decisions, not rendered frames. Motion paths / layer configurations
// are interned independently of the sampled fader positions.
const session={bank:[],capture:null,play:null,db:null,selected:0,memo:new Map()};
const profileKey='livepv.switcher.profile.v1';
function loadSignature(){
 if(params.has('demo'))return;
 try{
   const x=JSON.parse(localStorage.getItem(profileKey));
   if(x?.bias?.all&&Number.isFinite(x.cutRate)&&Number.isFinite(x.durationScale))signature=x
 }catch{}
}
function setSignature(on){
 if(!signature)return;
 signature.selected=on;
 if(!params.has('demo'))try{localStorage.setItem(profileKey,JSON.stringify(signature))}catch{notice('風格僅本次有效')}
 makeShow();release();syncControls();showSignature()
}
function showSignature(){
 const n=signature?.samples||0;
 $('signature').disabled=!n;press('signature',!!signature?.selected);
 print('signature',signature?.selected?'使用我的導播風格中':'套用我的導播風格');
 print('sigStats',n?Object.keys(signature.library||{}).length+' 曲 · '+n+' 鏡 · 平均 '+signature.seconds+' 秒 · CUT '+Math.round(100*signature.cutRate)+'%':'尚未分析');
 const b=$('ownLook');b.hidden=!n;press(b,!!signature?.selected)
}
function learnPass(){
 if(session.play||session.capture)return;
 // Only add performances deliberately chosen by the operator. Re-analysing
 // this song replaces its old contribution rather than counting it twice.
 const sample={roles:[],transitions:[],seconds:0};
 for(const take of session.bank){
   if(take.macro)continue;
   let last=-1,transition=null,item=null;
   for(const e of take.events){
     if(e.pg!==last){
        if(last>=0)sample.transitions.push(transition||'cut');
        item={part:e.part,role:e.role,key:false};sample.roles.push(item);
        transition=null;last=e.pg
     }
     if(e.level>.02)transition=e.transition;
     if(e.key>.1)item.key=true
   }
   sample.seconds+=take.end-take.start
 }
 const library={...signature?.library,[cueKey]:sample};
 const songs=Object.values(library),rows=songs.flatMap(x=>x.roles),total=rows.length;
 if(total<3){notice('累積至少三鏡後才能分析');return}
 const counts={all:{}},keys={},fx={},transitions=songs.flatMap(x=>x.transitions);
 for(const row of rows)for(const section of ['all',row.part]){
   const stats=counts[section]??={};stats[row.role]=(stats[row.role]||0)+1;
   keys[section]=(keys[section]||0)+Number(row.key)
 }
 for(const [section,stats] of Object.entries(counts)){
   const m=Object.values(stats).reduce((a,b)=>a+b,0);
   for(const k in stats)stats[k]/=m;
   keys[section]/=m
 }
 for(const tr of transitions)if(tr!=='cut')fx[tr]=(fx[tr]||0)+1;
 const cutRate=transitions.filter(k=>k==='cut').length/Math.max(1,transitions.length);
 const seconds=songs.reduce((n,x)=>n+x.seconds,0)/total;
 signature={samples:total,seconds:seconds.toFixed(1),cutRate:clamp(cutRate,.06,.94),library,
   durationScale:clamp(seconds/7,.58,1.8),bias:counts,keys,fx};
 setSignature(true);notice('已將本曲錄製納入個人導播風格')
}
function saveSegment(){
 const take=currentPass();
 if(!take||session.capture||session.play)return;
 const from=clamp(+$('rangeFrom').value,take.start,take.end),to=clamp(+$('rangeTo').value,take.start,take.end);
 if(from+.05>=to){notice('片段終點必須晚於起點');return}
 const first=take.events.findLast(x=>x.t<=from)||take.events[0];
 const segment={...take,start:from,end:to,macro:true,name:'Macro · '+($('passLabel').value.trim()||fmt(from)+' – '+fmt(to)),
   events:[{...first,t:from},...take.events.filter(x=>x.t>from&&x.t<=to)]};
 session.bank.unshift(segment);persistPass();pickPass(0);notice('已將片段另存至本曲錄製庫')
}
async function openTakes(){
 if(params.has('demo'))return;
 try{
   const req=indexedDB.open('livepv.switcher.takes',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('shows');
   const db=await new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=no});
   session.db=db;
   const read=key=>new Promise((ok,no)=>{
     const query=db.transaction('shows').objectStore('shows').get(key);
     query.onsuccess=()=>ok(query.result);query.onerror=no
   });
   const saved=await read(cueKey);
   if(saved?.length&&!session.bank.length){session.bank=saved;pickPass(0)}
 }catch{print('takeMsg','無法讀取錄製庫，僅本次有效')}
}
function persistPass(){
 if(!session.db){print('takeMsg','本次工作階段有效');return}
 const tx=session.db.transaction('shows','readwrite');
 tx.objectStore('shows').put(session.bank,cueKey);
 tx.oncomplete=()=>print('takeMsg','已存在這個瀏覽器');
 tx.onabort=()=>print('takeMsg','儲存失敗，請匯出錄製檔')
}
function intern(take,value){
 const json=JSON.stringify(value);
 if(!session.memo.has(json)){
   session.memo.set(json,take.data.length);take.data.push(JSON.parse(json))
 }
 return session.memo.get(json)
}
const small=x=>Math.round(1000*x)/1000;
// A re-roll or an edit can replace the schedule in the middle of a pass.
// Keep the actual decisions, not a recipe that consults the next session's
// camera history. Do not copy lyrics, decoded audio or the energy envelope.
function recordDirection(take,i,t){
 if(typeof sourceShots==='undefined'||!sourceShots)return;
 const m=session.direction??={},planner=globalThis.ShotPlanner,salt=planner?.salt?.()||0;
 if(m.plan!==plan||m.track!==track||m.seed!==showSeed||m.salt!==salt){
   const {parts,pickups,starts,beamGap}=sourceShots;
   const source={parts,starts,beamGap,pickups:Array.from(pickups||[],([at,p])=>[at,parts.indexOf(p)])};
   const original=intern(take,{cues:sourceShots.cues,moves:sourceShots.moves});
   const joined=plan.flatMap((s,j)=>s.inserts&&s.inserts===plan[j-1]?.inserts?[j]:[]);
   m.score=intern(take,{plan,joined,rigs,cues,editedStarts,source,original,options:track.options,scene:track.world.scene,
     showHasWall,seed:showSeed,planner:planner?.snapshot?.()});
   Object.assign(m,{plan,track,seed:showSeed,salt})
 }
 const ld=globalThis.ProShow?.read?.(plan[i],t)?.ldTrack;
 const sheet=LiveLighting.timeline(ld?.run);
 if(m.sheet!==sheet){m.sheet=sheet;m.light=sheet?intern(take,sheet):null}
 if(m.rows?.length!==lineOverrides.size||m.rows.some(([k,v])=>lineOverrides.get(k)!==v)){
   m.rows=[...lineOverrides];m.letters=intern(take,m.rows)
 }
 return {score:m.score,slot:i,lightSheet:m.light,letters:m.letters,tweaks:intern(take,quickTweaks),
   directed:bus.mode==='auto'&&!bus.locked&&!dispatch.next}
}
function recordFrame(t){
 const take=session.capture;
 if(!take)return;
 if(t<take.end-.08){finishPass();notice('已保存錄製，回跳後可另錄一版');return}
 const l=layers,i=atShot(t),s=plan[i],pg=programRig(bus.pg,t),auto=bus.mode==='auto';
 // AUTO may reach a very small nonzero mix/key at the edge of a cut.
 // Rounding that to zero changes which side and which caption are drawn.
 const state={
   ...recordDirection(take,i,t),
   pg:bus.pg,pv:bus.pv,level:auto?bus.level:small(bus.level),transition:bus.transition,auto,
   key:auto?opacityOf(0):small(opacityOf(0)),src:auto?bus.autoSrc:opts.keySrc,
   frozen:bus.frozen,fade:small(bus.fade),auxPG:l.auxPG,auxPV:l.auxPV,
   opt:intern(take,opts),look:liveLook?macros.indexOf(liveLook):-1,
   show:intern(take,globalThis.ProShow?.snapshot()||{}),
   manualCamera:globalThis.ProCamera?.isManual?.()||false,
   settings:intern(take,{next:l.next,me:l.me,fx:l.fx.map(({value,fade,...x})=>x)}),
   values:l.fx.map((_,j)=>auto?opacityOf(j):small(opacityOf(j))),rig:intern(take,channels.map(c=>programRig(c,t))),
   role:roleAt(pg,t),part:s.section,cue:intern(take,{arc:s.arc,section:s.section,cueEdit:s.cueEdit,start:s.start,end:s.end,key:s.key,feel:s.feel,role:s.role,transition:s.transition,length:s.length})
 };
 if((state.auxPG==='still'||state.auxPV==='still'||l.fx.some(o=>o.src==='still'))&&hasStill){
    if(!take.still)take.still=stillBus.canvas.toDataURL('image/jpeg',.93)
 }
 const hash=JSON.stringify(state);
 take.end=Math.max(take.end,t);
 if(hash===session.prev)return;
 session.prev=hash;
 const event={...state,t:small(t)};
 if(take.events.at(-1)?.t>=event.t)take.events.pop();
 take.events.push(event)
}
function startPass(){
 cancelPendingReplay();
 if(session.capture){finishPass();return}
 if(session.play)stopPass();
 if(audio.ended)audio.currentTime=0;
 const t=audio.currentTime;
 session.prev='';session.memo.clear();
 session.capture={name:$('passLabel').value.trim()||'演出 '+(session.bank.length+1),start:t,end:t,events:[],data:[],letters:copy([...lineOverrides]),seed:showSeed};
 recordFrame(t);playSong();takeTally()
}
function finishPass(){
 const take=session.capture;if(!take)return;
 session.capture=null;session.direction=null;session.memo.clear();session.prev='';
 if(take.events.length&&take.end-take.start>.1){
   session.bank.unshift(take);persistPass();pickPass(0)
 }else notice('錄製太短，請播放後再停止');
 takeTally()
}
function currentPass(){return session.bank[session.selected]}
function pickPass(i){
 session.selected=clamp(i,0,Math.max(0,session.bank.length-1));
 const take=currentPass();
 fill($('passPick'),session.bank.map((v,k)=>[k,v.name+' · '+fmt(v.start)+' – '+fmt(v.end)]));
 $('passPick').value=session.selected;
 for(const k of ['playPass','macroPass','saveSegment','editPass','exportPass','passPick','learnPass'])$(k).disabled=!take;
 if(take){
   $('rangeFrom').value=small(take.start);$('rangeTo').value=small(take.end);
   $('rangeFrom').max=$('rangeTo').max=take.end;
   print('takeMsg',take.events.length+' 個操作點')
 }
 if(session.loadingReplay&&session.loadingReplay.take!==take)cancelPendingReplay()
}
function loadLetters(rows){
 lineOverrides.clear();
 for(const [k,v] of rows)lineOverrides.set(k,v);
 for(const r of authored)r.modeLevel=null;
 preparedLevel=-1;prepareLetters(opts.fx)
}
// The decoded still and the undo snapshot must belong to the same operator request.
function cancelPendingReplay(){
 if(!session.loadingReplay)return;
 session.loadingReplay=null;takeTally()
}
async function playPass(macro=false){
 if(session.play){stopPass();return}
 const take=currentPass();
 if(!take||session.capture)return;
 if(session.loadingReplay){
   const cancel=!macro&&session.loadingReplay.take===take;
   cancelPendingReplay();if(cancel)return
 }
 const from=clamp(+$('rangeFrom').value,take.start,take.end),to=clamp(+$('rangeTo').value,take.start,take.end);
 if(from+.05>=to){notice('請檢查錄製的起訖秒數');return}
 const start=macro?audio.currentTime:from;
 const hosted=window.StageHost?.active;
 // A hosted replay follows the real song time. Its audio facade cannot
 // seek, so applying a different time would immediately exit via release().
 function replayPosition(){
   if(!hosted||macro)return start;
   const t=audio.currentTime;
   if(window.StageHost.hasCurrentSource&&!audio.ended&&t>=from-.07&&t<=to+.01)return t;
   notice('請先在主控台將歌曲定位至錄製片段範圍，再重播分鏡。');return null
 }
 const scored=!macro&&take.events[0]?.score!=null;
 let position=replayPosition(),previousStill;
 if(position===null)return;
 if(take.still){
   const owner={take,key:cueKey};
   session.loadingReplay=owner;takeTally();
   let image;
   try{image=new Image();image.src=take.still;await image.decode()}
   catch{image=null}
   if(session.loadingReplay!==owner)return;
   session.loadingReplay=null;
   if(currentPass()!==take||session.capture||session.play||cueKey!==owner.key){takeTally();return}
   if(!image){takeTally();notice('無法載入這份錄製的定格圖，請重試或選擇其他錄製版本');return}
   position=replayPosition();
   if(position===null){takeTally();return}
   if(scored){
     previousStill=hasStill?paper(W,H):null;
     if(previousStill)blit(previousStill,stillBus.canvas)
   }
   blit(stillBus,image);hasStill=true
 }
 const undo={opts,rigs,layers,look:liveLook,letters:[...lineOverrides],seed:showSeed};
 if(scored){
   const {next,due,releaseLook,returnBust}=dispatch;
   undo.direction={track,world,plan,cues,sourceShots,editedStarts,showHasWall,previousStill,tweaks:{...quickTweaks},
     planner:globalThis.ShotPlanner?.snapshot?.(),bus:{...bus},paths:[...busRig],dispatch:{next,due,releaseLook,returnBust}}
 }
 session.play={take,undo,delta:start-from,from,to,macro,index:-1};
 if(!macro&&!undo.direction){showSeed=take.seed;loadLetters(take.letters)}
 if(!hosted)audio.currentTime=start;
 setReplay(position);invalidate();if(!hosted)playSong();takeTally()
}
function replayRig(r,delta){
 if(!delta)return r;
 const out={...r};
 // Directed rigs measure their path (and studio focus) against the song cue.
 if(r.cueClock)out.cueClock={...r.cueClock,start:r.cueClock.start+delta};
 if(r.take)out.take={...r.take,start:r.take.start+delta};
 // A fitted architectural insert keeps both a take and its own active clock.
 if(r.clock)out.clock={...r.clock,at:r.clock.at+delta};
 else if(!r.take)out.clock={at:delta,dir:1,u:0};
 if(r.cutPan)out.cutPan={...r.cutPan,start:r.cutPan.start+delta,end:r.cutPan.end+delta};
 if(r.defocus)out.defocus={...r.defocus,end:r.defocus.end+delta};
 if(Number.isFinite(r.lampStart))out.lampStart=r.lampStart+delta;
 return out
}
// A published take's events are read-only during replay: editing creates a
// separate array/version. Keep this index on the replay only, never in a saved take.
function replayEventAt(q,events,t){
 let check=q.eventLookup;
 if(!check||check.events!==events||check.length!==events.length){
   check=q.eventLookup={events,length:events.length,ordered:events.every((r,i)=>
     Number.isFinite(r.t)&&(!i||events[i-1].t<=r.t))}
 }
 // Keep the original last-match order for old/non-monotonic recordings.
 if(!check.ordered||!Number.isFinite(t))return Math.max(0,events.findLastIndex(r=>r.t<=t));
 const i=q.index;
 if(i>=0&&i<events.length&&events[i].t<=t&&(i+1===events.length||events[i+1].t>t))return i;
 let lo=0,hi=events.length;
 while(lo<hi){
   const mid=lo+Math.floor((hi-lo)/2);
   if(events[mid].t<=t)lo=mid+1;else hi=mid
 }
 return Math.max(0,lo-1)
}
function replayDirection(q,e){
 const data=q.take.data,changed=q.score!==e.score;
 const tweaks=data[e.tweaks],refresh=quickTweaks.lessFx!==tweaks.lessFx;
 Object.assign(quickTweaks,tweaks);
 q.lightSheet=e.lightSheet==null?null:data[e.lightSheet];
 let meter=false;
 if(changed){
   // Work on a private copy. Timeline and bank controls may edit in place,
   // and a saved Macro can share its parent's interned data.
   const score=copy(data[e.score]),previous=track;
   showSeed=score.seed;
   if(score.planner)globalThis.ShotPlanner?.restore?.(score.planner);
   plan=score.plan;rigs=score.rigs;editedStarts=score.editedStarts;cues=score.cues;
   // The landing lens of a rapid sequence can continue into the next Cue.
   for(const j of score.joined)plan[j].inserts=plan[j-1].inserts;
   showHasWall=score.showHasWall;
   meter=JSON.stringify(previous.options.meter)!==JSON.stringify(score.options.meter);
   const venue=score.scene!==previous.world.scene;
   if(venue||JSON.stringify(previous.options)!==JSON.stringify(score.options)){
     // Recreate the song-clock helpers only. No adaptive cut selection,
     // style history or caller's edited cue list participates in replay.
     track=LivePV.plan({...songSource,settings:{...score.options,place:score.scene}});
     track.options=score.options;
     if(previous.meta.url){track.meta.url=previous.meta.url;track.meta.title=previous.meta.title}
   }else track={...previous,options:score.options};
   sourceShots={...score.source,...copy(data[score.original])};
   sourceShots.pickups=new Map(score.source.pickups.map(([at,j])=>[at,sourceShots.parts[j]]));
   syncMap();
   if(venue)arrange();else world=track.world;
   reindexCameras();rebuildSources();
   q.score=e.score
 }
 if(changed||refresh||q.letters!==e.letters){
   q.letters=e.letters;loadLetters(data[e.letters]);lineArtworkDirty=true;
   if(meter)refreshPulseLetters()
 }
 q.slot=e.slot;
 q.auto=e.directed&&plan[e.slot]?.id===e.pg
}
function restoreDirection(un){
 const d=un.direction,venue=track.world.scene!==d.track.world.scene;
 const meter=JSON.stringify(track.options.meter)!==JSON.stringify(d.track.options.meter);
 if(d.planner)globalThis.ShotPlanner?.restore?.(d.planner);
 Object.assign(quickTweaks,d.tweaks);
 track=d.track;world=d.world;plan=d.plan;cues=d.cues;sourceShots=d.sourceShots;
 editedStarts=d.editedStarts;showHasWall=d.showHasWall;
 // Never release a manual blackout just because the recorded song ended.
 const hold=bus.manualFtb?{manualFtb:true,ftb:bus.ftb,fade:bus.fade,blackRun:bus.blackRun}:
   d.bus.manualFtb?{manualFtb:false,ftb:false,fade:0,blackRun:null}:null;
 Object.assign(bus,d.bus,hold);Object.assign(dispatch,d.dispatch);
 busRig.clear();for(const [id,r] of d.paths)busRig.set(id,r);
 if(d.previousStill!==undefined){
   hasStill=!!d.previousStill;
   if(hasStill)blit(stillBus,d.previousStill.canvas)
 }
 if(venue)arrange();
 reindexCameras();rebuildSources();loadLetters(un.letters);lineArtworkDirty=true;
 if(meter)refreshPulseLetters();
 invalidate()
}
function setReplay(t){
 const q=session.play;if(!q||q.stopping)return;
 const now=t-q.delta,{take,delta}=q;
 if(now<q.from-.07||now>q.to+.01||audio.ended){stopPass();return}
 const index=replayEventAt(q,take.events,now+.0005);
 if(q.index===index){q.pending=null;return}
 const e=take.events[index],config=take.data[e.opt],worldChange=opts.place!==config.place;
 // A scored take stores the resolved scene (including a tour stop).
 // Keep the outgoing shot intact and take the latest song time once covered.
 const to=q.undo?.direction?take.data[e.score]?.scene:config.place;
 if((q.undo?.direction?to!==track.world.scene:worldChange)&&typeof stageOutput!=='undefined'&&!q.applying){
   if(q.pending?.to===to){q.pending.t=t;return}
   const pending=q.pending={to,t};
   if(stageOutput.requestVenue?.(to,()=>{
     if(session.play!==q||q.pending!==pending||q.stopping)return;
     q.applying=true;
     try{setReplay(pending.t)}finally{q.applying=false}
   },{force:true,cancel:()=>{
     if(session.play===q&&q.pending===pending){q.pending=null;stopPass()}
   }}))return
 }
 q.pending=null;q.index=index;
 opts={...config};liveLook=e.look>=0?macros[e.look]:null;
 q.show=e.show==null?{}:take.data[e.show];
 q.manualCamera=!!e.manualCamera;
 if(q.undo?.direction)replayDirection(q,e);
 else if(worldChange){makeShow(true)}
 const row=take.data[e.settings];
 // M/E controls edit the live mix in place, not the saved take or its shared macros.
 layers={...layers,auxPG:e.auxPG,auxPV:e.auxPV,next:[true,false,false,false,false,false,false],
   me:row.me&&{...row.me,src:row.me.src?.slice()},fx:row.fx.map((x,i)=>({...x,value:e.values[i]}))};
 const paths=take.data[e.rig].map(r=>replayRig(r,delta));
 if(rigs.length!==paths.length){rigs=paths;reindexCameras();rebuildSources()}
 busRig.clear();paths.forEach((r,i)=>busRig.set(i,r));
 Object.assign(bus,{pg:e.pg,pv:e.pv,key:!!e.key,level:e.level,mode:'manual',autoKey:0,
  transition:e.transition,frozen:e.frozen,run:null});
 if(q.auto)Object.assign(bus,{autoKey:e.key,autoSrc:e.src,locked:false});
 // Replay may change shots while the operator holds or is fading out of black.
 if(!bus.manualFtb)Object.assign(bus,{fade:e.fade,ftb:e.fade===1,blackRun:null});
 if(!row.next[0]&&!e.auto)bus.level=0;
 opts.keySrc=e.src;cancelDispatch();
 // PV and lighting use the complete list (including neighbouring shots).
 // Keep object identity so a recorded verse isn't re-scored as shot zero.
 const shot=take.data[e.cue];
 q.shot=q.undo?.direction?plan[e.slot]:{...shot,start:shot.start+delta,end:shot.end+delta,rig:paths[e.pg],emptyStage:!!paths[e.pg]?.emptyStage,id:e.pg};
 if(e.auto)opts.opacity=shot.cueEdit?.opacity??opts.opacity
}
function stopPass(){
 cancelPendingReplay();
 const q=session.play;if(!q||q.stopping)return;
 const un=q.undo,changed=opts.place!==un.opts.place;
 q.pending=null;
 const to=un.direction?.track.world.scene??un.opts.place;
 if((un.direction?track.world.scene!==to:changed)&&typeof stageOutput!=='undefined'){
   q.stopping=true;
   if(stageOutput.requestVenue?.(to,restore,{force:true,cancel:()=>{q.stopping=false}}))return
 }
 restore();
 function restore(){
   if(session.play!==q)return;
   session.play=null;
   opts=un.opts;rigs=un.rigs;layers=un.layers;liveLook=un.look;showSeed=un.seed;
   if(un.direction)restoreDirection(un);
   else{
     reindexCameras();rebuildSources();makeShow(changed);loadLetters(un.letters);
     if(!bus.manualFtb)Object.assign(bus,{fade:0,ftb:false,blackRun:null});
     release()
   }
   syncControls();takeTally();
   if(q.afterStop)queueMicrotask(q.afterStop)
 }
}
function takeTally(){
 const rec=session.capture,replay=session.play;
 $('recPass').classList.toggle('hot',!!rec);
 print('recPass',rec?'停止錄製':'錄製操作');
 print('playPass',replay?'停止重播':session.loadingReplay?'取消載入重播':'重播分鏡');
 print('recordTab',rec?'REC · '+fmt(rec.end-rec.start):replay?'重播中':'錄製');
 if(rec)print('takeMsg',rec.events.length+' 個操作點');
 $('recPass').disabled=!!replay;$('playPass').disabled=!!rec||!currentPass();
 for(const k of ['macroPass','saveSegment','editPass','passPick','learnPass'])$(k).disabled=!!replay||!!rec||!currentPass()
}
function editEvents(){
 const take=currentPass(),picker=$('eventPick');
 if(!take||session.play||session.capture)return;
 const list=() => {
   fill(picker,take.events.map((e,i)=>[i,e.t.toFixed(3)+'s · CAM '+(e.pg+1)+' · '+e.transition.toUpperCase()+' '+Math.round(e.level*100)+'%']));
   picker.value=Math.max(0,take.events.findLastIndex(e=>e.t<=audio.currentTime));picker.onchange()
 };
 picker.onchange=()=>{
   const i=+picker.value,e=take.events[i];
   fill($('eventCam'),take.data[e.rig].map((v,k)=>[k,camLabelSafe(k,v)]));
   $('eventCam').value=e.pg;$('eventTime').value=e.t;$('eventTime').disabled=!i;
   $('eventFader').value=Math.round(e.level*1000);
   $('dropEvent').disabled=!i
 };
 function camLabelSafe(i,r){return 'CAM '+(i+1)+'　'+r.name}
 function branch(remove){
   const i=+picker.value,e=take.events[i];
   let edited={...take,events:take.events.slice(),name:take.name+' · 修改'};
   if(remove){if(!i)return;edited.events.splice(i,1)}
   else{
     const when=+$('eventTime').value;
     if(!Number.isFinite(when)||when>take.end||i&&(when<=take.events[i-1].t||when>=(take.events[i+1]?.t??Infinity))){notice('操作時間需介於相鄰兩點之間');return}
     const id=+$('eventCam').value;
     edited.events[i]={...e,t:i?when:e.t,pg:id,pv:id===e.pv?e.pg:e.pv,level:+$('eventFader').value/1000,role:roleAt(take.data[e.rig][id],when)}
   }
   session.bank.unshift(edited);persistPass();pickPass(0);$('passEditor').close()
 }
 on('keepEvent',()=>branch(false));on('dropEvent',()=>branch(true));
 list();$('passEditor').showModal()
}
function initTakes(){
 $('memoryWork').innerHTML=`
 <div><input id="passLabel" maxlength="30" placeholder="演出名稱" aria-label="演出名稱"><button id="recPass">錄製操作</button><select id="passPick" aria-label="錄製版本"></select>
 <button id="playPass">重播分鏡</button><button id="editPass">編輯操作</button><button id="exportPass">匯出分鏡</button><small id="takeMsg"></small></div>
 <div><b>Macro</b><label>起點 <input id="rangeFrom" type="number" min="0" step=".01"> s</label><label>終點 <input type="number" id="rangeTo" min="0" step=".01"> s</label>
 <button id="saveSegment">另存片段</button><button id="macroPass">從此刻套用片段</button><button id="learnPass">分析本曲錄製</button><button id="signature">套用我的導播風格</button><small id="sigStats"></small></div>`;
 const edit=el('dialog');edit.id='passEditor';document.body.append(edit);
 edit.innerHTML=`<div class="heading"><h2>編輯操作</h2><button id="closeEdit">取消</button></div>
 <label>操作點<select id="eventPick"></select></label>
 <label>歌曲秒數<input id="eventTime" type="number" step=".001"></label>
 <label>播出機位<select id="eventCam"></select></label>
 <label>T-BAR<input type="range" id="eventFader" min="0" max="1000"></label>
 <footer><button id="dropEvent">移除並另存</button><button class="primary" id="keepEvent">另存修改版</button></footer>`;
 on('closeEdit',()=>edit.close());
 $('passPick').onchange=e=>{
   const i=e.target.selectedIndex;
   if(!session.capture&&!session.play&&session.bank[i])pickPass(i)
 };
 on('recPass',startPass);on('playPass',()=>playPass());on('macroPass',()=>playPass(true));on('editPass',editEvents);
 function toggleSignature(){
   if(session.play){notice('請先停止重播分鏡，再切換個人導播風格。');return}
   setSignature(!signature?.selected)
 }
 on('saveSegment',saveSegment);on('learnPass',learnPass);on('signature',toggleSignature);on('ownLook',toggleSignature);
 on('exportPass',()=>{
   const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(currentPass())],{type:'application/json'}));
   a.download='LivePV-'+currentPass().name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 });
 audio.addEventListener('ended',()=>{cancelPendingReplay();if(session.capture){recordFrame(track.meta.duration);finishPass()}if(session.play)stopPass()});
 pickPass(0);showSignature();openTakes()
}
