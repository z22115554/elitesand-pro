'use strict';
const mounts={free:'自由雲台',tripod:'固定腳架',hand:'手持',rail:'Dolly 軌道',crane:'搖臂',gimbal:'穩定器',cable:'空中纜索',long:'觀眾席長焦'};
const dispatch={once:false,next:null,due:null,frame:0,fps:0,stamp:0,late:0};
function mountedFrame(rig,u,t){
 const v=interp(rig,u),base=rig.keys[0].v;
 const end=rig.keys.at(-1).v,m=rig.mount;
 const pan=rig.cutPan;
 if(pan){
   const offset=mix(pan.entry,pan.exit,smooth(pan.start,pan.end,t));
   v[2]=clamp(v[2]+offset,-pan.cap,pan.cap)
 }
 // Correlated operator motion in seconds, with an eased landing. No
 // incremental random walk, so seeking, PVW, PGM and replay agree.
 if(rig.handheld&&!quickTweaks.steady&&(!m||m==='free')){
   const phase=u*rig.seconds;
   const amount=rig.handheld*smooth(0,.42,phase)*smooth(0,.45,rig.seconds-phase);
   const yawLimit=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
   const drift=(.61*sin(phase*3.15)+.19*sin(phase*7.61))*amount;
   v[2]=clamp(v[2]+drift,-yawLimit,yawLimit);
   v[3]+=(.38*sin(phase*2.39)+.14*sin(phase*8.04))*amount;
   v[5]+=(.008*sin(phase*2.15)+.003*sin(phase*6.74))*amount;
   v[1]+=v[0]*(.006*sin(phase*2.66)+.0018*sin(phase*9.15))*amount;
   const cap=rollCapFor();
   v[6]=clamp(v[6]+amount*(.46*sin(phase*3.31)+.24*sin(phase*5.21)),-cap,cap)
 }
 if(!m||m==='free')return v;
 const sweep=Math.sin(u*PI),travel=u*u*(3-2*u);
 const line=i=>mix(base[i],end[i],travel);
 const clock=rig.clock?.dir===0?rig.clock.at:t;
 if(m==='tripod'){v[2]=base[2];v[3]=base[3];v[4]=base[4];v[6]=0}
 if(m==='hand'){
    v[2]+=.65*sin(clock*2.42)+.21*sin(clock*6.3);v[1]+=.008*sin(clock*4.73);v[6]+=.42*sin(clock*3.57)
 }
 if(m==='rail'){
   const rail=railFrame(base,end,u,v);
   return rig.aimMode?rail.concat(v.slice(7)):rail
 }
 if(m==='crane'){
   // Aim follows the user's composition. A programmed move already contains
   // its own lift, so preserve those keys instead of laying another arc on top.
   if(!rig.edited){
     const rise=base[3]>end[3]?1-travel:travel;
     const strength=smooth(1.1,3.4,base[0]);
     const high=Math.min(6.45,v[1]+v[4]*.63);
     const target=mix(.27,high,rise);
     v[3]=mix(v[3],Math.asin(clamp((target-v[1])/v[4],-.46,.64))/rad,strength);
     v[2]+=9*sweep*strength;v[6]*=.28
   }
   v[0]=base[0]*v[4]/base[4];
   return v
 }
 if(m==='gimbal'){v[6]=0;v[2]=mix(v[2],line(2),.42);v[3]=mix(v[3],line(3),.45);v[4]=mix(v[4],line(4),.26)}
 if(m==='cable'){v[3]=20+9*sweep;v[4]=8+line(4)*.36;v[2]=line(2)*.6+30*(travel-.5);v[6]=0}
 if(m==='long'){v[4]=11.5+line(4)*.15;v[2]=line(2)*.38;v[3]=4+line(3)*.12;v[6]=0}
 return v.map((n,i)=>limitAxis(n,i,rig.headline))
}
function cancelDispatch(remapCamera){
 dispatch.next=dispatch.due=dispatch.releaseLook=dispatch.returnBust=null;
 // A take-triggered motion belongs to the physical PVW camera, not its slot number.
 if(remapCamera&&dispatch.onAir!=null)dispatch.onAir=remapCamera(dispatch.onAir,null);
}
function armCamera(i){
 if(rigs[i]?.trigger==='take'||rigs[i]?.trigger==='pre')drive(i,'home')
}
function onAirCamera(from,i,recalled=false){
 const r=rigs[i],before=busRig.get(i);
 if(!recalled&&dispatch.onAir!==i&&(r.trigger==='take'||r.trigger==='pre'&&!before?.clock?.dir))drive(i,'start');
 dispatch.onAir=null;
 if(from!==i&&rigs[from]?.park)drive(from,'home')
}
function runIn(i){
 const r=rigs[i];
 if(r.trigger==='pre')drive(i,'start')
}
function drive(i,action){
 if(!rigs[i])return;
 if(bus.mode==='auto')takeover();
 const t=audio.currentTime,r=busRig.get(i)||rigs[i],u=phase(r,t);
 const fresh=['home','start','park'].includes(action),motion=fresh?rigs[i]:r;
 let dir=action==='back'?-1:action==='hold'||action==='home'||action==='park'?0:1;
 const position=fresh?0:dir<0&&u<.001?1:dir>0&&u>.999?0:u;
 const next={...motion,take:null,clock:{u:position,dir,at:t}};
 // A scored rig may carry an ordinary clock too; only this drive takes ownership.
 if(motion.clock?.dir===0&&action==='hold'&&(!motion.cueClock||motion.clock.manualCue))next.clock=motion.clock;
 else if(motion.cueClock)next.clock.manualCue=true;
 busRig.set(i,next);invalidate()
}
function cueOnce(i){
 const at=atShot(audio.currentTime),target=plan[at+1];
 if(!target||bus.level>0||target.cueEdit?.locked||bus.pg===i){
   notice('請在轉場前選擇另一台機位，並確認下鏡未鎖定');return
 }
 dispatch.next={i,start:target.start,end:target.end,from:plan[at].start};
 invalidate()
}
// Use the same recognised meter as the automatic camera and stage plans.
function dispatchBarBeats(){return track.audio?.timeSignature==='3/4'?3:4}
function nextManualTime(how,t){
 const beat=track.beat*(how==='bar'?dispatchBarBeats():1);
 if(how==='phrase')return track.phrases.find(l=>l.start>t+.06)?.start??plan[atShot(t)].end;
 return track.zero+beat*Math.ceil((t+.055-track.zero)/beat)
}
function returnControl(){
 const how=$('returnAt').value;
 const rig=typeof rescueBust!=='undefined'&&rescueBust.active?rescueBust.rig:null;
 if(how==='now'||audio.paused||bus.mode==='auto'){if(rig)toggleRescueBust(false);setMacro(null);globalThis.ProShow?.release();release();return}
 dispatch.releaseLook=setMacro.activation;
 dispatch.due=Math.min(track.meta.duration-.01,nextManualTime(how,audio.currentTime));
 // Keep the actual rescue shot until the requested handoff; a later rescue is a new operator choice.
 dispatch.returnBust=rig&&Number.isFinite(dispatch.due)?{rig,source:songSource}:null;
 if(rig&&!dispatch.returnBust)toggleRescueBust(false);
 invalidate()
}
function dispatchTick(t){
 if(dispatch.due!=null&&t>=dispatch.due){
   const held=dispatch.returnBust;
   if(held&&rescueBust.active&&held.rig===rescueBust.rig&&held.source===songSource){
     // The paused standby renderer may sample a later pose than the real clock at zero.
     if(audio.paused&&audio.currentTime<dispatch.due)return;
     toggleRescueBust(false)
   }
   if(dispatch.releaseLook&&dispatch.releaseLook===setMacro.activation)setMacro(null);
   globalThis.ProShow?.release();release();return
 }
 const once=dispatch.next;
 if(!once)return;
 if(bus.mode!=='auto'||t<once.from||t>=once.end){dispatch.next=null;return}
 if(t<once.start){bus.pv=once.i;bus.level=0}
 else {bus.pg=once.i;bus.pv=planNext(t);bus.autoKey=0;bus.level=0}
}
function countProgramFrame(now){
 globalThis.StageQualityUI?.frame(now,!audio.paused&&!document.hidden,program60?globalThis.StageQuality?.state.fps||60:30);
 if(!audio.paused){
   if(dispatch.last&&now-dispatch.last>.058)dispatch.late++;
   dispatch.last=now;
   if(now-dispatch.stamp>=1){
     dispatch.fps=Math.round(dispatch.frame/(now-dispatch.stamp));
     dispatch.frame=0;dispatch.stamp=now
   }dispatch.frame++
 }else dispatch.last=0;
}
function updateDispatch(t){
 const now=nowSec(),s=plan[atShot(t)],r=programRig(bus.pg,t);
 countProgramFrame(now);
 const k=(t-track.zero)/track.beat,beat=Math.floor(k),beats=dispatchBarBeats(),bar=Math.floor(beat/beats)+1;
 const time=Math.max(0,(dispatch.due??(s.end-s.length))-t);
 const label=dispatch.due!=null?'交還':bus.mode!=='auto'?'手動':dispatch.next?'指定':'下鏡';
 const lyric=!track.musicOnly&&track.phrases.find(l=>l.start>t+.04);
 print('bars',Math.max(1,bar)+' 小節 · '+((beat%beats+beats)%beats+1)+' 拍');
 print('coming',lyric?'下一句　'+lyric.text:sectionName[s.section]||'演出');
 print('until',label+(bus.mode==='auto'||dispatch.due!=null?' '+time.toFixed(1)+'s · '+Math.ceil(time/track.beat)+' 拍':''));
 print('perf',audio.paused?'待機':(dispatch.fps||'—')+' FPS · '+Math.round(dispatch.ms||0)+' ms');
 $('perf').title='最近一幀繪製耗時，超過 58ms 的更新間隔累計 '+dispatch.late+' 次';
 const motion=globalThis.ProCamera?.current()?.label||(r.edited?r.name:motionNames[r.choice]||r.name);
 print('pgName',view==='pro'?camLabel(bus.pg):motion);
 const standby=programRig(bus.pv,t),title=standby.edited?standby.name:motionNames[standby.choice]||standby.name;
 if(view==='pro'){
   if($('pgName').title!==motion)$('pgName').title=motion;
   if($('pvName').title!==title)$('pvName').title=title;
   if(bus.mode==='auto'&&!bus.autoKey&&!bus.level&&!bus.ftb&&!bus.frozen&&!liveLook)print('cueName','下一鏡　'+rigs[bus.pv].name);
 }
 if(!$('camWork').hidden){
   const i=+$('operate').value,q=programRig(i,t);
   print('posNow',Math.round(phase(q,t)*100)+'% · '+(q.clock?.dir===0?'HOLD':q.clock?.dir<0?'REV':q.take?'AUTO':'RUN'));
   $('progressCam').value=phase(q,t)
 }
}
function syncRigFields(){
 const sel=$('operate'),i=rigs[+sel.value]?+sel.value:0;
 fill(sel,channels.map(j=>[j,camLabel(j)]));sel.value=i;
 const r=rigs[i];
 $('support').value=r.mount||'free';$('trigger').value=r.trigger||'song';
 $('preSeconds').value=r.preRoll||.5;$('parkOff').checked=!!r.park;
 $('preSeconds').disabled=r.trigger!=='pre'
}
function initDispatch(){
 fill($('support'),Object.entries(mounts));
 syncRigFields();
 $('operate').onchange=()=>{syncRigFields();invalidate()};
 for(const k of ['support','trigger','preSeconds','parkOff'])$(k).onchange=()=>{
    const i=+$('operate').value,change={mount:$('support').value,trigger:$('trigger').value,preRoll:clamp(+$('preSeconds').value||.5,.1,5),park:$('parkOff').checked};
    const replay=session.play;
    if(replay&&!replay.delta){
      // Original-time replay borrows the take's interned rigs. Detach just a
      // changed rig at the control, not every rig at every replay event.
      const active=busRig.get(i);
      for(const source of new Set([rigs[i],active])){
        if(!source)continue;
        const editBase=source===rigs[i]&&rigs!==replay.undo.rigs&&Object.keys(change).some(k=>source[k]!==change[k]);
        if(!editBase&&!(source===active&&source.mount!==change.mount))continue;
        if(!replay.take.data.some(row=>Array.isArray(row)&&row[i]===source))continue;
        const editable={...source};
        if(rigs[i]===source)rigs[i]=editable;
        if(busRig.get(i)===source)busRig.set(i,editable);
        if(replay.shot?.rig===source)replay.shot.rig=editable;
      }
    }
    const r=Object.assign(rigs[i],change);
    if(busRig.has(i))busRig.get(i).mount=r.mount;
    if(bus.mode!=='auto'&&i!==bus.pg&&k==='trigger'){
      if(r.trigger==='song')busRig.delete(i);else armCamera(i)
    }
    plan=schedule();syncRigFields();syncControls();invalidate()
 };
 for(const b of document.querySelectorAll('[data-drive]'))b.onclick=()=>{
   const i=+$('operate').value;
   if(b.dataset.drive==='preview')assignCamera(true,i);else drive(i,b.dataset.drive)
 };
 on('oneShot',()=>{dispatch.once=!dispatch.once;press('oneShot',dispatch.once);if(!dispatch.once)dispatch.next=null;invalidate()});
 const modes={camWork:'機位調度',layerWork:'M/E 1 合成與 M/E 2',memoryWork:'操作錄製與風格'};
 const floatEl=$('workFloat'),floatTitle=$('workFloatTitle');
 const closeWork=()=>{
   if(floatEl)floatEl.hidden=true;
   for(const tab of document.querySelectorAll('[data-work]')){
     $(tab.dataset.work).hidden=true;press(tab,false)
   }
   invalidate()
 };
 if($('workFloatClose'))on('workFloatClose',closeWork);
 // Allow dragging the floating control window anywhere so it never covers monitors
 if($('workDrag')&&floatEl){
   let drag=null;
   $('workDrag').onpointerdown=e=>{
     if(e.target.closest('button'))return;
     const r=floatEl.getBoundingClientRect();
     drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
     $('workDrag').setPointerCapture(e.pointerId);
   };
   $('workDrag').onpointermove=e=>{
     if(!drag||e.pointerId!==drag.id)return;
     const x=clamp(e.clientX-drag.dx,8,Math.max(8,window.innerWidth-floatEl.offsetWidth-8));
     const y=clamp(e.clientY-drag.dy,8,Math.max(8,window.innerHeight-floatEl.offsetHeight-8));
     floatEl.style.left=x+'px';floatEl.style.top=y+'px';floatEl.style.right='auto';floatEl.style.bottom='auto';
   };
   $('workDrag').onlostpointercapture=()=>{drag=null};
 }
 for(const b of document.querySelectorAll('[data-work]'))b.onclick=()=>{
   const id=b.dataset.work,target=$(id),open=target.hidden;
   for(const tab of document.querySelectorAll('[data-work]')){
      $(tab.dataset.work).hidden=!open||b!==tab;press(tab,open&&b===tab)
   }
   if(floatEl){
     floatEl.hidden=!open;
     if(open&&floatTitle)floatTitle.textContent=modes[id]||'設定面板';
   }
   if(open){syncRigFields();readLayer()}
   invalidate()
 };
}
